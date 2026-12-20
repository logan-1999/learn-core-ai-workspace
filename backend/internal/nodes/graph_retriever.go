package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/graph"
)

// graphRetrieverNode answers a question from the knowledge graph instead of
// (or alongside) vector search: it asks the LLM which entities the question
// is about, looks up every fact directly connected to any of them, and
// builds a prompt from those facts. This is the query half of GraphRAG,
// matching Retriever's own output shape (query, a result list, text) so it
// slots into the same place in a flow.
type graphRetrieverNode struct {
	chat  llm.Client
	graph *graph.Store
}

const extractEntitiesPrompt = `List the key entities (people, organizations, places, or products) mentioned in the question below, one per line, using short, specific names. Output nothing else: no headers, no numbering, no commentary.

Question:
%s`

func (n graphRetrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("graphRetriever: no input text")
	}

	limit := 10
	if v, ok := config["limit"].(float64); ok && v > 0 {
		limit = int(v)
	}
	// Clamped, not just parsed: hops becomes a literal integer interpolated
	// directly into the Cypher query (see graph.Store.Neighborhood), so an
	// out-of-range value here would be a real query-cost risk, not just a
	// cosmetic one. 3 hops is already a large neighborhood for a demo-sized
	// graph; there's no reason a flow would ever need more.
	hops := 1
	if v, ok := config["hops"].(float64); ok && v >= 1 && v <= 3 {
		hops = int(v)
	}
	ownerEmail := engine.UserEmailFromContext(ctx)

	reply, err := n.chat.Chat(ctx, []llm.Message{
		{Role: "user", Content: fmt.Sprintf(extractEntitiesPrompt, query)},
	}, llm.ChatOptions{})
	if err != nil {
		return nil, fmt.Errorf("graphRetriever: extract entities: %w", err)
	}
	entities := parseEntityList(reply.Content)

	triples, err := n.graph.Neighborhood(ctx, entities, ownerEmail, hops, limit)
	if err != nil {
		return nil, fmt.Errorf("graphRetriever: neighborhood: %w", err)
	}

	if len(triples) == 0 {
		return engine.Value{
			"query":    query,
			"entities": entities,
			"triples":  []graph.Triple{},
			"text":     query,
		}, nil
	}

	var facts strings.Builder
	for i, t := range triples {
		fmt.Fprintf(&facts, "[%d] %s %s %s\n\n", i+1, t.Subject, t.Relation, t.Object)
	}

	prompt := fmt.Sprintf(
		"Answer the question using only the facts below. If the facts don't contain the answer, say so.\n\nFacts:\n%s\nQuestion: %s",
		facts.String(), query,
	)

	return engine.Value{
		"query":    query,
		"entities": entities,
		"triples":  triples,
		"text":     prompt,
	}, nil
}

// parseEntityList reads the LLM's one-entity-per-line reply into a clean
// slice, trimming whitespace and dropping empty lines, the same
// degrade-gracefully approach parseTriples takes toward its own reply.
func parseEntityList(reply string) []string {
	var entities []string
	for _, line := range strings.Split(reply, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		entities = append(entities, line)
	}
	return entities
}
