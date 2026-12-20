package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/graph"
)

// graphExtractorNode reads each incoming chunk, asks the LLM to pull out
// factual (subject, relation, object) triples stated in it, and writes them
// into the Neo4j knowledge graph: the ingest half of GraphRAG, the graph
// equivalent of embedder.store writing chunks into pgvector. It shares
// embedder.store's input shape (chunks from a Chunker node) so it drops
// into the same place in a flow.
type graphExtractorNode struct {
	chat  llm.Client
	graph *graph.Store
}

const extractTriplesPrompt = `Extract factual relationships explicitly stated in the text below. Output one relationship per line, in exactly this format:

Subject | Relation | Object

Use short, specific names for Subject and Object (a person, organization, place, or product, not a full sentence). Only include relationships the text actually states, never ones you're inferring or already know. Output nothing else: no headers, no numbering, no commentary.

Text:
%s`

func (n graphExtractorNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	chunks, ok := input["chunks"].([]string)
	if !ok || len(chunks) == 0 {
		return nil, fmt.Errorf("graphExtractor: no chunks in input")
	}

	documentID, _ := config["documentId"].(string)
	if documentID == "" {
		documentID = "doc-" + randomHex(4)
	}
	ownerEmail := engine.UserEmailFromContext(ctx)

	var all []graph.Triple
	for _, chunk := range chunks {
		reply, err := n.chat.Chat(ctx, []llm.Message{
			{Role: "user", Content: fmt.Sprintf(extractTriplesPrompt, chunk)},
		}, llm.ChatOptions{})
		if err != nil {
			return nil, fmt.Errorf("graphExtractor: extract triples: %w", err)
		}
		all = append(all, parseTriples(reply.Content)...)
	}

	if err := n.graph.UpsertTriples(ctx, all, documentID, ownerEmail); err != nil {
		return nil, err
	}

	return engine.Value{
		"documentId":    documentID,
		"triplesStored": len(all),
		"triples":       all,
	}, nil
}

// parseTriples reads the LLM's "Subject | Relation | Object" lines, one
// fact per line, silently dropping anything that doesn't parse rather than
// failing the whole extraction over one malformed line, the same
// degrade-gracefully approach reranker.go's parseRanking takes toward a
// short or malformed model reply.
func parseTriples(reply string) []graph.Triple {
	var triples []graph.Triple
	for _, line := range strings.Split(reply, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.Split(line, "|")
		if len(parts) != 3 {
			continue
		}
		subject := strings.TrimSpace(parts[0])
		relation := strings.TrimSpace(parts[1])
		object := strings.TrimSpace(parts[2])
		if subject == "" || relation == "" || object == "" {
			continue
		}
		triples = append(triples, graph.Triple{Subject: subject, Relation: relation, Object: object})
	}
	return triples
}
