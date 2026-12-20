package nodes

import (
	"context"
	"fmt"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// semanticCacheNode sits in front of an expensive LLM call and answers from
// a prior near-identical question instead of paying for a fresh one, using
// cosine similarity rather than exact string match so "What's the capital of
// France?" and "capital of france?" hit the same entry. It has two modes,
// set by config["mode"] the same way Chunker's "strategy" picks a behavior,
// because a real semantic cache needs both a read step (before the LLM call)
// and a write step (after it) and those are genuinely different operations,
// not something worth inferring from which fields happen to be present:
//
//   - "check" (default): embeds the query, looks up the nearest cached
//     answer, and reports a "hit" or "miss" branch so a decision-style edge
//     routes the flow either straight to an answer or on to the LLM.
//   - "store": embeds the query again and records the answer the LLM just
//     produced, so the next similar question is a hit.
type semanticCacheNode struct {
	chat  llm.Client
	store *pgvector.Store
}

// defaultSimilarityThreshold is how close (by cosine similarity, 1.0 =
// identical) a cached query must be to count as a hit. pgvector reports
// cosine *distance* (0 = identical, 2 = opposite); for the normalized
// normalized embeddings, distance = 1 - similarity, so this
// converts directly into a distance threshold.
const defaultSimilarityThreshold = 0.92

func (n semanticCacheNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query := resolveCacheQuery(input)
	if query == "" {
		return nil, fmt.Errorf("semanticCache: no input query")
	}

	tagsStr, _ := input["tags"].(string)
	if tagsStr == "" {
		tagsStr, _ = config["tags"].(string)
	}
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	embedded, err := n.chat.Embed(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("semanticCache: embed query: %w", err)
	}

	if cacheModeFromConfig(config) == "store" {
		answer := resolveCacheAnswer(input)
		if answer == "" {
			return nil, fmt.Errorf("semanticCache: no answer to store")
		}
		if err := n.store.StoreCachedAnswer(ctx, query, answer, embedded.Vector, tags, ownerEmail); err != nil {
			return nil, fmt.Errorf("semanticCache: store: %w", err)
		}
		// Deliberately not "query"/"answer": this node's output can end up
		// feeding another semanticCache node downstream purely to force run
		// order (see buildSemanticCacheFlow's store -> check ordering edge),
		// and those are the exact keys a check-mode node reads as the
		// question to look up. Reusing them here would let a stale echoed
		// question silently win over the real one the ordering edge's
		// target is actually supposed to check.
		return engine.Value{
			"storedQuery":  query,
			"storedAnswer": answer,
			"stored":       true,
		}, nil
	}

	nearest, err := n.store.NearestCachedAnswer(ctx, embedded.Vector, tags, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("semanticCache: lookup: %w", err)
	}

	threshold := distanceThreshold(config)
	if nearest != nil && nearest.Distance <= threshold {
		return engine.Value{
			"branch":      "hit",
			"query":       query,
			"answer":      nearest.Answer,
			"cachedQuery": nearest.Query,
			"distance":    nearest.Distance,
			"text":        nearest.Answer,
		}, nil
	}

	out := engine.Value{
		"branch": "miss",
		"query":  query,
		"text":   query,
	}
	if nearest != nil {
		out["distance"] = nearest.Distance
	}
	return out, nil
}

// resolveCacheQuery prefers an explicit "query" (how Retriever/Hybrid
// Retriever already label it) but falls back to "text" (what a bare Input
// node or an upstream Decision node is more likely to carry), so this node
// slots in wherever a question is already flowing without requiring it to
// be relabeled first.
func resolveCacheQuery(input engine.Value) string {
	if q, _ := input["query"].(string); q != "" {
		return q
	}
	q, _ := input["text"].(string)
	return q
}

// resolveCacheAnswer prefers an explicit "answer" but falls back to "text",
// since llm.chat's own output key for its reply is "text", not "answer".
func resolveCacheAnswer(input engine.Value) string {
	if a, _ := input["answer"].(string); a != "" {
		return a
	}
	a, _ := input["text"].(string)
	return a
}

func cacheModeFromConfig(config map[string]any) string {
	if m, ok := config["mode"].(string); ok && m == "store" {
		return "store"
	}
	return "check"
}

// distanceThreshold converts config["similarityThreshold"] (0-1, higher =
// stricter, the unit a user thinks in) into the cosine-distance threshold
// NearestCachedAnswer's result is actually measured in.
func distanceThreshold(config map[string]any) float64 {
	similarity := defaultSimilarityThreshold
	if v, ok := config["similarityThreshold"].(float64); ok && v > 0 && v <= 1 {
		similarity = v
	}
	return 1 - similarity
}
