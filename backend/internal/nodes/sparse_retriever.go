package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/store/pgvector"
)

// sparseRetrieverNode answers a query with keyword relevance alone (BM25,
// the same from-scratch implementation Hybrid Retriever uses), with no
// embedding call and no vector search involved at all. It exists so BM25
// can be seen, learned, and audited on its own terms, both what it ranks
// highly and what it misses, rather than only ever appearing pre-blended
// inside Hybrid Retriever's fused ranking.
type sparseRetrieverNode struct {
	store *pgvector.Store
}

func (n sparseRetrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("sparseRetriever: no input text")
	}

	topK := 3
	if v, ok := config["topK"].(float64); ok && v > 0 {
		topK = int(v)
	}
	tagsStr, _ := input["tags"].(string)
	if tagsStr == "" {
		tagsStr, _ = config["tags"].(string)
	}
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	allChunks, err := n.store.ContentForUser(ctx, tags, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("sparseRetriever: content for user: %w", err)
	}

	ranked := bm25RankScored(allChunks, query, topK)
	matches := make([]pgvector.Match, 0, len(ranked))
	for _, r := range ranked {
		m := allChunks[r.idx]
		m.Score = r.score
		matches = append(matches, m)
	}

	if len(matches) == 0 {
		return engine.Value{
			"query":   query,
			"matches": []pgvector.Match{},
			"text":    query,
		}, nil
	}

	var contextBuilder strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&contextBuilder, "[%d] %s\n\n", i+1, m.Content)
	}
	prompt := fmt.Sprintf(
		"Answer the question using only the context below. If the context doesn't contain the answer, say so.\n\nContext:\n%s\nQuestion: %s",
		contextBuilder.String(), query,
	)

	return engine.Value{
		"query":   query,
		"matches": matches,
		"text":    prompt,
	}, nil
}
