package nodes

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// queryExpanderNode asks the LLM for several differently-worded versions of
// the same question, then hands the original question plus every variant
// downstream as queryVariants. On its own it does no retrieval at all; it
// exists so the variant-generation step is visible and inspectable on its
// own, separate from Multi-Query Retriever's own search-and-fuse step.
type queryExpanderNode struct {
	chat llm.Client
}

func (n queryExpanderNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("queryExpander: no input text")
	}

	variantCount := 3
	if v, ok := config["variantCount"].(float64); ok && v > 0 {
		variantCount = int(v)
	}

	prompt := fmt.Sprintf(
		"Write %d different ways to phrase the question below, each capturing the same intent but using noticeably "+
			"different words. Reply with ONLY the %d rephrasings, one per line, no numbering, nothing else.\n\nQuestion: %s",
		variantCount, variantCount, query,
	)
	result, err := n.chat.Chat(ctx, []llm.Message{{Role: "user", Content: prompt}}, llm.ChatOptions{MaxTokens: 250})
	if err != nil {
		return nil, fmt.Errorf("queryExpander: %w", err)
	}

	paraphrases := parseQueryVariants(result.Content, variantCount)
	// The original question is always included as its own variant: it is
	// often the best match for some documents, and a model that doesn't
	// produce exactly variantCount usable lines shouldn't leave the search
	// with fewer candidates than running no expansion at all would have.
	variants := append([]string{query}, paraphrases...)

	return engine.Value{
		"query":         query,
		"text":          query,
		"queryVariants": variants,
	}, nil
}

var queryVariantNumberingRe = regexp.MustCompile(`^\s*\d+\s*[.):-]?\s*`)

// parseQueryVariants reads up to n non-empty lines from the model's reply,
// stripping any numbering it added despite being asked not to (e.g. "1. ",
// "2) "): tolerant of a model that doesn't follow formatting instructions
// exactly, the same reasoning behind every other from-scratch parser here.
func parseQueryVariants(reply string, n int) []string {
	var out []string
	for _, line := range strings.Split(reply, "\n") {
		line = strings.TrimSpace(queryVariantNumberingRe.ReplaceAllString(line, ""))
		if line == "" {
			continue
		}
		out = append(out, line)
		if len(out) >= n {
			break
		}
	}
	return out
}

// multiQueryRetrieverNode searches once per query variant and fuses the
// resulting rankings by Reciprocal Rank Fusion, the same mechanism Hybrid
// Retriever uses to combine its vector and keyword rankings, generalized
// here from exactly two rankings to however many variants were given.
type multiQueryRetrieverNode struct {
	chat  llm.Client
	store *pgvector.Store
}

// multiQueryFusionEntry is one candidate's fused result: which variants
// actually surfaced it (by index into queryVariants) is the detail that
// makes the fusion legible, the same role hybridFusionEntry's vectorRank/
// keywordRank pair plays for Hybrid Retriever.
type multiQueryFusionEntry struct {
	id             string
	DocumentID     string  `json:"documentId"`
	Content        string  `json:"content"`
	RRFScore       float64 `json:"rrfScore"`
	FoundByVariant []int   `json:"foundByVariant"`
}

func (n multiQueryRetrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["query"].(string)
	if query == "" {
		query, _ = input["text"].(string)
	}
	if query == "" {
		return nil, fmt.Errorf("multiQueryRetriever: no input query")
	}
	// Fed directly without a Query Expander upstream, this degrades to a
	// plain single-query retriever rather than failing: one "variant" (the
	// query itself) still fuses correctly through the exact same code path.
	variants, ok := input["queryVariants"].([]string)
	if !ok || len(variants) == 0 {
		variants = []string{query}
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

	byID := make(map[string]pgvector.Match)
	rankings := make([]map[string]int, len(variants))
	for i, v := range variants {
		embedded, err := n.chat.Embed(ctx, v)
		if err != nil {
			return nil, fmt.Errorf("multiQueryRetriever: embed variant %d: %w", i, err)
		}
		// Reuses hybridCandidateDepth: the same "contribute a deeper pool
		// than the final topK so fusion has real candidates to rank, not
		// just each method's own already-narrowed top few" reasoning Hybrid
		// Retriever's own fusion pool relies on.
		matches, err := n.store.Search(ctx, embedded.Vector, hybridCandidateDepth, tags, ownerEmail)
		if err != nil {
			return nil, fmt.Errorf("multiQueryRetriever: search variant %d: %w", i, err)
		}
		rank := make(map[string]int, len(matches))
		for j, m := range matches {
			byID[m.ID] = m
			rank[m.ID] = j + 1
		}
		rankings[i] = rank
	}

	fusion := fuseRankingsN(byID, rankings)
	finalCount := topK
	if finalCount > len(fusion) {
		finalCount = len(fusion)
	}
	fusion = fusion[:finalCount]

	matches := make([]pgvector.Match, 0, finalCount)
	for _, f := range fusion {
		matches = append(matches, byID[f.id])
	}

	if len(matches) == 0 {
		return engine.Value{
			"query":         query,
			"matches":       []pgvector.Match{},
			"queryVariants": variants,
			"fusion":        []multiQueryFusionEntry{},
			"text":          query,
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
		"query":         query,
		"matches":       matches,
		"queryVariants": variants,
		"fusion":        fusion,
		"text":          prompt,
	}, nil
}

// fuseRankingsN is fuseRankings generalized from exactly two named rankings
// (vector, keyword) to however many rankings are given, one per query
// variant. Kept separate from fuseRankings rather than replacing it: Hybrid
// Retriever's own two-ranking case is a distinct, already-tested path, and
// genuinely doesn't need N-way generality.
func fuseRankingsN(byID map[string]pgvector.Match, rankings []map[string]int) []multiQueryFusionEntry {
	seen := make(map[string]bool)
	ids := make([]string, 0)
	for _, r := range rankings {
		for id := range r {
			if !seen[id] {
				seen[id] = true
				ids = append(ids, id)
			}
		}
	}
	// Same determinism fix as fuseRankings: Go map iteration order is
	// randomized, so identical input could otherwise fuse ties differently
	// run to run.
	sort.Strings(ids)

	entries := make([]multiQueryFusionEntry, 0, len(ids))
	for _, id := range ids {
		var score float64
		var foundBy []int
		for vi, r := range rankings {
			if rank, ok := r[id]; ok {
				score += 1.0 / float64(rrfK+rank)
				foundBy = append(foundBy, vi)
			}
		}
		c := byID[id]
		entries = append(entries, multiQueryFusionEntry{
			id: id, DocumentID: c.DocumentID, Content: c.Content, RRFScore: score, FoundByVariant: foundBy,
		})
	}
	sort.SliceStable(entries, func(a, b int) bool { return entries[a].RRFScore > entries[b].RRFScore })
	return entries
}
