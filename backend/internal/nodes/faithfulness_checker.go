package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// faithfulnessCheckerNode is the second half of this app's small RAG
// evaluation suite: not "was retrieval any good" (relevanceScorerNode's
// job), but "did the model's answer actually stick to what was retrieved,
// or did it say something the context never supported." This is a
// hallucination check specifically against the retrieved context, not
// against general truth: an answer can be faithful and still wrong, if the
// context itself was wrong, and unfaithful while happening to be correct,
// if the model said something true that the context never actually stated.
//
// It needs two different upstream outputs merged into one input: the
// retriever's own matches (the context the answer was supposed to stick
// to) and llm.chat's own text (the answer itself, which also happens to
// share the "text" key every other node's prompt uses). Wiring both into
// this node, ordering edge from the retriever first and the real data edge
// from llm.chat last, is the same "last edge's keys win the merge"
// convention this app already uses for ingest-before-query dependencies.
type faithfulnessCheckerNode struct {
	chat llm.Client
}

func (n faithfulnessCheckerNode) Run(ctx context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	answer, _ := input["text"].(string)
	if answer == "" {
		return nil, fmt.Errorf("faithfulnessChecker: no input answer")
	}
	matches, ok := input["matches"].([]pgvector.Match)
	if !ok || len(matches) == 0 {
		return nil, fmt.Errorf("faithfulnessChecker: no input matches")
	}
	query, _ := input["query"].(string)

	var contextBuilder strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&contextBuilder, "[%d] %s\n\n", i+1, m.Content)
	}
	checkPrompt := fmt.Sprintf(
		"Context:\n%s\nAnswer: %s\n\n"+
			"Is every factual claim in the Answer actually supported by the Context above? "+
			"Briefly list any claims that are NOT supported by the Context (or write \"none\" if every claim is supported). "+
			"Then, on its own final line, write exactly FAITHFUL if every claim is supported, or UNFAITHFUL if at least one is not.",
		contextBuilder.String(), answer,
	)

	result, err := n.chat.Chat(ctx, []llm.Message{{Role: "user", Content: checkPrompt}}, llm.ChatOptions{MaxTokens: 300})
	if err != nil {
		return nil, fmt.Errorf("faithfulnessChecker: %w", err)
	}

	faithful, reasoning := parseFaithfulnessVerdict(result.Content)

	return engine.Value{
		"query":     query,
		"matches":   matches,
		"answer":    answer,
		"faithful":  faithful,
		"reasoning": reasoning,
		"text":      answer,
	}, nil
}

// parseFaithfulnessVerdict reads the model's verdict off its own final
// non-empty line, rather than searching the whole reply for either word:
// the reply's explanation of what's NOT supported is likely to contain the
// word "UNFAITHFUL" or similar even when the actual verdict is FAITHFUL
// (e.g. "there are no unfaithful claims"), so only the designated last line
// is authoritative. Defaults to unfaithful (the more conservative read) if
// the model's reply never produces a recognizable verdict line at all.
func parseFaithfulnessVerdict(reply string) (bool, string) {
	lines := strings.Split(strings.TrimSpace(reply), "\n")
	var verdictLine string
	var reasoningLines []string
	for i := len(lines) - 1; i >= 0; i-- {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "" {
			continue
		}
		verdictLine = trimmed
		reasoningLines = lines[:i]
		break
	}
	upper := strings.ToUpper(verdictLine)
	faithful := strings.Contains(upper, "FAITHFUL") && !strings.Contains(upper, "UNFAITHFUL")
	reasoning := strings.TrimSpace(strings.Join(reasoningLines, "\n"))
	if reasoning == "" {
		reasoning = reply
	}
	return faithful, reasoning
}
