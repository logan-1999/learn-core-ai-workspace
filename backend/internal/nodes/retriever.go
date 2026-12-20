package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// retrieverNode embeds the incoming query, finds its nearest chunks in
// pgvector, and hands back a ready-to-send RAG prompt as "text", so
// whatever's wired downstream (an llm.chat node) doesn't need to know
// anything about retrieval; it just sees a prompt to answer.
type retrieverNode struct {
	chat  llm.Client
	store *pgvector.Store
}

func (n retrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("retriever: no input text")
	}
	// A HyDE node upstream sets embedQuery to a hypothetical answer it wrote,
	// meant to be embedded in place of the real question; query itself stays
	// the real question throughout, since that's still what belongs in the
	// final "Question: ..." prompt and in embeddingStats' own query/answer
	// framing. Absent an override, embedding the plain question is unchanged
	// from before this existed.
	embedQuery := query
	if override, ok := input["embedQuery"].(string); ok && override != "" {
		embedQuery = override
	}

	topK := 3
	if v, ok := config["topK"].(float64); ok && v > 0 {
		topK = int(v)
	}
	// Prefer tags carried on the query's own Input (set there to scope this
	// particular question), falling back to Retriever's own tags field if
	// the query didn't specify any. Checking input first, not just config,
	// matters because otherwise a tag typed on the query Input silently
	// does nothing: Input's "tags" field on its own has no effect, it's
	// only meaningful once something downstream (here) actually reads it.
	tagsStr, _ := input["tags"].(string)
	if tagsStr == "" {
		tagsStr, _ = config["tags"].(string)
	}
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	embedded, err := n.chat.Embed(ctx, embedQuery)
	if err != nil {
		return nil, fmt.Errorf("retriever: embed query: %w", err)
	}

	matches, err := n.store.Search(ctx, embedded.Vector, topK, tags, ownerEmail)
	if err != nil {
		return nil, err
	}
	queryStatistics, err := statisticsFromVectors([][]float32{embedded.Vector}, "query")
	if err != nil {
		return nil, err
	}
	vectors := make([][]float32, 0, len(matches))
	for _, match := range matches {
		vectors = append(vectors, match.Embedding)
	}
	retrievedStatistics, err := statisticsFromVectors(vectors, "retrieved-chunks")
	if err != nil {
		return nil, err
	}
	statistics := map[string]engine.Value{"query": queryStatistics, "retrieved-chunks": retrievedStatistics}
	if len(matches) == 0 {
		return engine.Value{
			"embeddingStats": statistics,
			"query":          query,
			"matches":        []pgvector.Match{},
			"text":           query,
		}, nil
	}

	var context strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&context, "[%d] %s\n\n", i+1, m.Content)
	}

	prompt := fmt.Sprintf(
		"Answer the question using only the context below. If the context doesn't contain the answer, say so.\n\nContext:\n%s\nQuestion: %s",
		context.String(), query,
	)

	return engine.Value{
		"embeddingStats": statistics,
		"query":          query,
		"matches":        matches,
		"text":           prompt,
	}, nil
}
