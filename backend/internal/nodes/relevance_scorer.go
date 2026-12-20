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

// relevanceScorerNode is the first half of a small RAG evaluation suite:
// how good is what got retrieved, independent of whatever the LLM later
// does with it. Reranker already judges relevance with the LLM, but only
// to reorder candidates; it never reports the actual scores it implicitly
// used to do that. This node asks for and keeps those scores, the standard
// "context relevance" metric used to evaluate a retriever on its own terms.
type relevanceScorerItem struct {
	Content string  `json:"content"`
	Score   float64 `json:"score"`
}

type relevanceScorerNode struct {
	chat llm.Client
}

func (n relevanceScorerNode) Run(ctx context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	query, _ := input["query"].(string)
	if query == "" {
		query, _ = input["text"].(string)
	}
	if query == "" {
		return nil, fmt.Errorf("relevanceScorer: no input query")
	}
	matches, ok := input["matches"].([]pgvector.Match)
	if !ok || len(matches) == 0 {
		return nil, fmt.Errorf("relevanceScorer: no input matches")
	}

	var candidates strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&candidates, "[%d] %s\n\n", i, m.Content)
	}
	scorePrompt := fmt.Sprintf(
		"Question: %s\n\nCandidates:\n%sRate how relevant each candidate is to answering the question, "+
			"from 0 (completely irrelevant) to 10 (directly and fully answers it). "+
			"Reply with ONLY one line per candidate, in the exact format \"index: score\", nothing else.",
		query, candidates.String(),
	)

	result, err := n.chat.Chat(ctx, []llm.Message{{Role: "user", Content: scorePrompt}}, llm.ChatOptions{MaxTokens: 200})
	if err != nil {
		return nil, fmt.Errorf("relevanceScorer: %w", err)
	}

	scores := parseRelevanceScores(result.Content, len(matches))
	items := make([]relevanceScorerItem, len(matches))
	var total float64
	for i, m := range matches {
		items[i] = relevanceScorerItem{Content: m.Content, Score: scores[i]}
		total += scores[i]
	}

	return engine.Value{
		"query":        query,
		"matches":      matches,
		"items":        items,
		"averageScore": total / float64(len(matches)),
		"text":         input["text"],
	}, nil
}

var relevanceLineRe = regexp.MustCompile(`(\d+)\s*:\s*(-?\d+(?:\.\d+)?)`)

// parseRelevanceScores extracts "index: score" pairs from the model's
// reply. An index the model never mentioned (a short or malformed reply)
// gets 5, a neutral midpoint, rather than 0 or 10: there is no real signal
// for it either way, and defaulting to an extreme would misrepresent a
// parsing gap as an actual judgment.
func parseRelevanceScores(reply string, n int) []float64 {
	scores := make([]float64, n)
	for i := range scores {
		scores[i] = 5
	}
	for _, line := range relevanceLineRe.FindAllStringSubmatch(reply, -1) {
		idx, err := strconv.Atoi(line[1])
		if err != nil || idx < 0 || idx >= n {
			continue
		}
		score, err := strconv.ParseFloat(line[2], 64)
		if err != nil {
			continue
		}
		if score < 0 {
			score = 0
		}
		if score > 10 {
			score = 10
		}
		scores[idx] = score
	}
	return scores
}
