package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/store/graph"
	"learn-core-ai/internal/store/pgvector"
)

// contextMergerNode is the concrete answer to "how do you combine a
// knowledge graph with vector search to improve RAG": run both retrieval
// methods against the same question, then hand the LLM both kinds of
// evidence side by side in one prompt, instead of picking only one. Neither
// retrieval method is told about the other; this node is where they meet.
// It needs no LLM client or store of its own, purely combining whatever
// Retriever/Hybrid Retriever and Graph Retriever already found.
type contextMergerNode struct{}

func (contextMergerNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	query, _ := input["query"].(string)
	if query == "" {
		query, _ = input["text"].(string)
	}
	if query == "" {
		return nil, fmt.Errorf("contextMerger: no input query")
	}

	// Both a vector retriever and Graph Retriever set "query" to the same
	// question (since both are fed the same Input), so this key colliding
	// across the two incoming edges is harmless: whichever edge is merged
	// last just overwrites it with an identical value.
	matches, _ := input["matches"].([]pgvector.Match)
	triples, _ := input["triples"].([]graph.Triple)

	return engine.Value{
		"query":   query,
		"matches": matches,
		"triples": triples,
		"text":    buildCombinedPrompt(query, matches, triples),
	}, nil
}

// buildCombinedPrompt lays out whatever evidence either side actually
// found, each under its own heading so the LLM (and the audit panel) can
// see which method contributed what, rather than silently interleaving
// chunk text and graph facts into one undifferentiated blob.
func buildCombinedPrompt(query string, matches []pgvector.Match, triples []graph.Triple) string {
	var evidence strings.Builder
	if len(matches) > 0 {
		evidence.WriteString("Relevant passages (vector search):\n")
		for i, m := range matches {
			fmt.Fprintf(&evidence, "[%d] %s\n\n", i+1, m.Content)
		}
	}
	if len(triples) > 0 {
		evidence.WriteString("Related facts (knowledge graph):\n")
		for i, t := range triples {
			fmt.Fprintf(&evidence, "[%d] %s %s %s\n\n", i+1, t.Subject, t.Relation, t.Object)
		}
	}
	body := evidence.String()
	if body == "" {
		body = "(neither vector search nor the knowledge graph found anything relevant.)\n\n"
	}
	return fmt.Sprintf(
		"Answer the question using the evidence below. If neither the passages nor the facts contain the answer, say so.\n\n%sQuestion: %s",
		body, query,
	)
}
