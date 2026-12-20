package nodes

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// hybridRetrieverNode answers one question two independent ways against the
// same stored chunks — vector similarity (pgvector cosine distance, the
// same search Retriever does) and keyword relevance (BM25, implemented from
// scratch in Go, not a Postgres full-text extension) — then fuses the two
// rankings with Reciprocal Rank Fusion (RRF) rather than trying to combine
// their scores directly. Vector distance and a BM25 score live on
// incomparable scales (bounded cosine distance vs. an unbounded,
// corpus-dependent BM25 score), so blending by rank position, not score
// value, is what makes fusion well-defined without hand-tuned weights.
//
// Output is drop-in compatible with Retriever's own shape (query, matches,
// text), so Hybrid Retriever slots into the same place in a flow — into
// Reranker or straight into LLM Chat — plus an extra "fusion" field
// exposing the full candidate pool's vector rank, keyword rank, and RRF
// score, so the audit panel can show *why* hybrid search reordered things,
// not just the final list.
type hybridRetrieverNode struct {
	chat  llm.Client
	store *pgvector.Store
}

// rrfK is the standard Reciprocal Rank Fusion damping constant (Cormack et
// al., 2009's original paper settled on 60 after finding fusion quality is
// insensitive to it across a wide range): it keeps a rank-1 vs. rank-2
// difference meaningful while preventing a document ranked far down one
// list from swinging the combined score much.
const rrfK = 60

// hybridCandidateDepth is how many results each method contributes to the
// fusion pool, independent of the final topK the caller asked for: fusing
// over a shallow pool (e.g. only the final topK from each side) would miss
// a document that, say, ranks 15th by vector similarity but 1st by keyword
// match — exactly the case hybrid search exists to catch.
const hybridCandidateDepth = 20

type hybridFusionEntry struct {
	id          string  // the chunk's pgvector row id; not serialized, see Run
	DocumentID  string  `json:"documentId"`
	Content     string  `json:"content"`
	VectorRank  int     `json:"vectorRank,omitempty"`
	KeywordRank int     `json:"keywordRank,omitempty"`
	RRFScore    float64 `json:"rrfScore"`
}

func (n hybridRetrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("hybridRetriever: no input text")
	}
	// Same embedQuery override as Retriever, for a HyDE node upstream: only
	// the vector half embeds it. BM25 keeps matching query's own literal
	// terms, since a hypothetical answer's wording isn't what the user
	// actually typed, and keyword matching exists specifically to catch
	// exact terms the user chose.
	embedQuery := query
	if override, ok := input["embedQuery"].(string); ok && override != "" {
		embedQuery = override
	}

	topK := 3
	if v, ok := config["topK"].(float64); ok && v > 0 {
		topK = int(v)
	}
	// Same "query's own tags win, falling back to this node's own tags
	// field" precedence as Retriever, for the same reason: a tag typed on
	// the query Input only does anything once something downstream reads
	// it.
	tagsStr, _ := input["tags"].(string)
	if tagsStr == "" {
		tagsStr, _ = config["tags"].(string)
	}
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	embedded, err := n.chat.Embed(ctx, embedQuery)
	if err != nil {
		return nil, fmt.Errorf("hybridRetriever: embed query: %w", err)
	}
	vectorMatches, err := n.store.Search(ctx, embedded.Vector, hybridCandidateDepth, tags, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("hybridRetriever: vector search: %w", err)
	}

	allChunks, err := n.store.ContentForUser(ctx, tags, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("hybridRetriever: content for user: %w", err)
	}
	keywordOrder := bm25Rank(allChunks, query, hybridCandidateDepth)

	byID := make(map[string]pgvector.Match, len(allChunks))
	for _, c := range allChunks {
		byID[c.ID] = c
	}
	vectorRank := make(map[string]int, len(vectorMatches))
	for i, m := range vectorMatches {
		vectorRank[m.ID] = i + 1
		// allChunks and vectorMatches are scoped identically (same tags,
		// same owner), so this is normally a no-op; it only matters if a
		// chunk was deleted between the two queries, in which case the
		// fusion step below still needs its content to build a Match.
		if _, ok := byID[m.ID]; !ok {
			byID[m.ID] = m
		}
	}
	keywordRank := make(map[string]int, len(keywordOrder))
	for i, idx := range keywordOrder {
		keywordRank[allChunks[idx].ID] = i + 1
	}

	fusion := fuseRankings(byID, vectorRank, keywordRank)

	finalCount := topK
	if finalCount > len(fusion) {
		finalCount = len(fusion)
	}
	matches := make([]pgvector.Match, 0, finalCount)
	for i := 0; i < finalCount; i++ {
		matches = append(matches, byID[fusion[i].id])
	}

	if len(matches) == 0 {
		return engine.Value{
			"query":   query,
			"matches": []pgvector.Match{},
			"fusion":  []hybridFusionEntry{},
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
		"fusion":  fusion,
		"text":    prompt,
	}, nil
}

// fuseRankings combines two independent rankings of the same candidate pool
// (by chunk id) via Reciprocal Rank Fusion: score(doc) = sum, over every
// ranking the doc appears in, of 1/(rrfK + rank). A doc missing from a
// ranking contributes nothing from that side rather than some assumed worst
// rank, so being found by only one method still lets it compete on the
// strength of that one hit. Returns every id present in either ranking,
// sorted by descending fused score — the caller decides how many to keep.
func fuseRankings(byID map[string]pgvector.Match, vectorRank, keywordRank map[string]int) []hybridFusionEntry {
	seen := make(map[string]bool, len(vectorRank)+len(keywordRank))
	ids := make([]string, 0, len(vectorRank)+len(keywordRank))
	for id := range vectorRank {
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	for id := range keywordRank {
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	// Map iteration order is randomized; without this, two runs over the
	// same identical input could fuse ties in a different order, breaking
	// the "same chunks always produce the same answer" guarantee this app
	// holds everywhere else (k-means, HNSW, PCA, BPE all seed or tie-break
	// deterministically for the same reason).
	sort.Strings(ids)

	fusion := make([]hybridFusionEntry, 0, len(ids))
	for _, id := range ids {
		c := byID[id]
		var score float64
		vr, inVector := vectorRank[id]
		if inVector {
			score += 1.0 / float64(rrfK+vr)
		}
		kr, inKeyword := keywordRank[id]
		if inKeyword {
			score += 1.0 / float64(rrfK+kr)
		}
		fusion = append(fusion, hybridFusionEntry{
			id:          id,
			DocumentID:  c.DocumentID,
			Content:     c.Content,
			VectorRank:  vr,
			KeywordRank: kr,
			RRFScore:    score,
		})
	}
	sort.SliceStable(fusion, func(a, b int) bool { return fusion[a].RRFScore > fusion[b].RRFScore })
	return fusion
}

const (
	bm25K1 = 1.5  // term-frequency saturation: higher lets repeated terms keep adding score for longer
	bm25B  = 0.75 // length normalization: 0 ignores document length entirely, 1 fully normalizes by it
)

// bm25Rank scores every doc in docs against query's terms using BM25
// (Robertson/Spärck Jones), implemented from scratch rather than delegated
// to Postgres's full-text search — consistent with this app's own
// from-scratch implementations of HNSW, IVF-Flat, k-means, and BPE — and
// returns the indices of the topN highest-scoring docs, best first. Docs
// that share no term at all with the query are dropped rather than ranked
// by a zero/near-zero score, so an unrelated chunk never crowds out a
// genuine (if weak) vector-only match during fusion.
func bm25Rank(docs []pgvector.Match, query string, topN int) []int {
	scores := bm25RankScored(docs, query, topN)
	if len(scores) == 0 {
		return nil
	}
	ranked := make([]int, len(scores))
	for i, s := range scores {
		ranked[i] = s.idx
	}
	return ranked
}

type bm25Score struct {
	idx   int
	score float64
}

// bm25RankScored is bm25Rank's underlying implementation, kept separate so
// a caller that needs the actual score (Sparse Retriever, for display) isn't
// forced to recompute it from scratch after bm25Rank already discarded it.
func bm25RankScored(docs []pgvector.Match, query string, topN int) []bm25Score {
	queryTerms := tokenizeForBM25(query)
	if len(docs) == 0 || len(queryTerms) == 0 {
		return nil
	}

	docTerms := make([]map[string]int, len(docs))
	docLen := make([]int, len(docs))
	df := make(map[string]int)
	totalLen := 0
	for i, d := range docs {
		terms := tokenizeForBM25(d.Content)
		tf := make(map[string]int, len(terms))
		for _, t := range terms {
			tf[t]++
		}
		docTerms[i] = tf
		docLen[i] = len(terms)
		totalLen += len(terms)
		for t := range tf {
			df[t]++
		}
	}
	avgdl := float64(totalLen) / float64(len(docs))
	n := float64(len(docs))

	scores := make([]bm25Score, 0, len(docs))
	for i, tf := range docTerms {
		var score float64
		for _, qt := range queryTerms {
			f := float64(tf[qt])
			if f == 0 {
				continue
			}
			docFreq := float64(df[qt])
			idf := math.Log((n-docFreq+0.5)/(docFreq+0.5) + 1)
			score += idf * (f * (bm25K1 + 1)) / (f + bm25K1*(1-bm25B+bm25B*float64(docLen[i])/avgdl))
		}
		if score > 0 {
			scores = append(scores, bm25Score{idx: i, score: score})
		}
	}
	sort.SliceStable(scores, func(a, b int) bool { return scores[a].score > scores[b].score })

	if len(scores) > topN {
		scores = scores[:topN]
	}
	return scores
}

// bm25TermPattern extracts runs of letters/digits, deliberately not
// wordPattern's \S+ (which keeps attached punctuation): a query ending in
// "?" would otherwise tokenize "ZX9000?" as one term that can never match
// the plain "ZX9000" sitting in a stored chunk, silently losing the exact
// keyword hit BM25 exists to catch. Good enough to let "Coal" and "coal."
// both reduce to "coal" without needing real stemming or stopword removal,
// which would just be extra moving parts for a from-scratch teaching
// implementation to get subtly wrong.
var bm25TermPattern = regexp.MustCompile(`[a-z0-9]+`)

// tokenizeForBM25 lowercases and extracts alphanumeric terms, stripping
// punctuation so a query's own punctuation never prevents it from matching
// a term inside a stored chunk.
func tokenizeForBM25(s string) []string {
	return bm25TermPattern.FindAllString(strings.ToLower(s), -1)
}
