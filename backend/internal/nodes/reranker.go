package nodes

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// reranker re-scores a Retriever's candidate matches for relevance to the
// query, using the LLM itself as the scorer ("LLM-scored reranking")
// instead of a real cross-encoder model. A cross-encoder would need a local
// ML runtime (Python/ONNX), the same reasoning that already keeps this
// app's embeddings and chat on the configured LLM provider instead of a locally run
// model. Drop-in compatible with Retriever's own output shape (query,
// matches, text), so it slots in as Retriever -> Reranker -> LLM Chat.
type rerankerNode struct {
	chat llm.Client
}

func (n rerankerNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["query"].(string)
	if query == "" {
		return nil, fmt.Errorf("reranker: no input query")
	}
	matches, ok := input["matches"].([]pgvector.Match)
	if !ok || len(matches) == 0 {
		return nil, fmt.Errorf("reranker: no input matches")
	}

	topN := 2
	if v, ok := config["topN"].(float64); ok && v > 0 {
		topN = int(v)
	}

	var candidates strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&candidates, "[%d] %s\n\n", i, m.Content)
	}
	rankPrompt := fmt.Sprintf(
		"Question: %s\n\nCandidates:\n%sList the candidate numbers in order from MOST to LEAST relevant "+
			"to answering the question. Reply with ONLY a comma-separated list of numbers, nothing else.",
		query, candidates.String(),
	)

	result, err := n.chat.Chat(ctx, []llm.Message{{Role: "user", Content: rankPrompt}}, llm.ChatOptions{MaxTokens: 50})
	if err != nil {
		return nil, fmt.Errorf("reranker: %w", err)
	}

	order := parseRanking(result.Content, len(matches))
	ranked := make([]pgvector.Match, 0, len(order))
	for _, idx := range order {
		ranked = append(ranked, matches[idx])
	}
	if len(ranked) > topN {
		ranked = ranked[:topN]
	}

	var context strings.Builder
	for i, m := range ranked {
		fmt.Fprintf(&context, "[%d] %s\n\n", i+1, m.Content)
	}
	prompt := fmt.Sprintf(
		"Answer the question using only the context below. If the context doesn't contain the answer, say so.\n\nContext:\n%s\nQuestion: %s",
		context.String(), query,
	)

	return engine.Value{
		"query":   query,
		"matches": ranked,
		"text":    prompt,
	}, nil
}

var rankNumRe = regexp.MustCompile(`\d+`)

// parseRanking extracts candidate indices from the model's reply, in the
// order given. Any index the model didn't mention (a short or malformed
// reply) is appended in its original order at the end, so a bad reply
// degrades to a no-op reorder rather than silently dropping candidates.
func parseRanking(reply string, n int) []int {
	seen := make(map[int]bool, n)
	order := make([]int, 0, n)
	for _, s := range rankNumRe.FindAllString(reply, -1) {
		idx, err := strconv.Atoi(s)
		if err != nil || idx < 0 || idx >= n || seen[idx] {
			continue
		}
		seen[idx] = true
		order = append(order, idx)
	}
	for i := 0; i < n; i++ {
		if !seen[i] {
			order = append(order, i)
		}
	}
	return order
}
