package nodes

import (
	"context"
	"fmt"
	"math"
	"sort"
	"time"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// annMatch is one search result: the original line of text and its distance
// from the query, so a mismatch between strategies is visible as "which
// lines" differ, not just a recall percentage.
type annMatch struct {
	Text     string  `json:"text"`
	Distance float64 `json:"distance"`
}

// annStrategyResult is one search strategy's result against the same corpus
// and query: how it answered, how long building its index took (zero for
// brute force, which has no index), how long the search itself took, and
// how its top-k compares to brute force's exact top-k.
type annStrategyResult struct {
	Strategy     string     `json:"strategy"`
	Matches      []annMatch `json:"matches"`
	BuildMicros  int64      `json:"buildMicros"`
	SearchMicros int64      `json:"searchMicros"`
	RecallAtK    float64    `json:"recallAtK"`
}

// annNode embeds a corpus of lines and a separate query, then answers the
// same "top k nearest" question three ways: brute force (exact, the ground
// truth every other strategy is measured against), IVF-Flat, and HNSW, both
// implemented from scratch, so their speed/recall tradeoffs are visible on
// one real embedding set instead of described in the abstract.
type annNode struct {
	chat llm.Client
}

const annMinCorpus = 6

func (n annNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	lines := splitNonEmptyLines(text)
	if len(lines) < annMinCorpus {
		return nil, fmt.Errorf("ann: need at least %d lines of corpus text, got %d", annMinCorpus, len(lines))
	}

	query, _ := config["query"].(string)
	if query == "" {
		return nil, fmt.Errorf("ann: query is empty")
	}

	k := 3
	if v, ok := config["k"].(float64); ok && v > 0 {
		k = int(v)
	}
	if k > len(lines) {
		k = len(lines)
	}

	vectors := make([][]float32, len(lines))
	for i, line := range lines {
		embedded, err := n.chat.Embed(ctx, line)
		if err != nil {
			return nil, fmt.Errorf("ann: embed corpus line %d: %w", i+1, err)
		}
		vectors[i] = embedded.Vector
	}
	queryVec, err := n.chat.Embed(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("ann: embed query: %w", err)
	}

	toMatches := func(ids []int) []annMatch {
		matches := make([]annMatch, len(ids))
		for i, id := range ids {
			matches[i] = annMatch{Text: lines[id], Distance: euclideanDistance(vectors[id], queryVec.Vector)}
		}
		return matches
	}

	start := time.Now()
	bruteIDs := bruteForceTopK(vectors, queryVec.Vector, k)
	bruteSearch := time.Since(start)
	bruteResult := annStrategyResult{
		Strategy:     "brute-force",
		Matches:      toMatches(bruteIDs),
		SearchMicros: bruteSearch.Microseconds(),
		RecallAtK:    1.0,
	}

	nlist := int(math.Sqrt(float64(len(lines))))
	if nlist < 2 {
		nlist = 2
	}
	nprobe := nlist / 4
	if nprobe < 1 {
		nprobe = 1
	}
	start = time.Now()
	ivf := buildIVFFlat(vectors, nlist)
	ivfBuild := time.Since(start)
	start = time.Now()
	ivfIDs := ivf.search(queryVec.Vector, k, nprobe)
	ivfSearch := time.Since(start)
	ivfResult := annStrategyResult{
		Strategy:     "ivf-flat",
		Matches:      toMatches(ivfIDs),
		BuildMicros:  ivfBuild.Microseconds(),
		SearchMicros: ivfSearch.Microseconds(),
		RecallAtK:    recallAtK(bruteIDs, ivfIDs),
	}

	const (
		hnswM              = 4
		hnswEfConstruction = 24
		hnswEfSearch       = 16
	)
	start = time.Now()
	hnsw := newHNSWGraph(hnswM, hnswEfConstruction)
	for _, v := range vectors {
		hnsw.insert(v)
	}
	hnswBuild := time.Since(start)
	start = time.Now()
	hnswIDs := hnsw.search(queryVec.Vector, k, hnswEfSearch)
	hnswSearch := time.Since(start)
	hnswResult := annStrategyResult{
		Strategy:     "hnsw",
		Matches:      toMatches(hnswIDs),
		BuildMicros:  hnswBuild.Microseconds(),
		SearchMicros: hnswSearch.Microseconds(),
		RecallAtK:    recallAtK(bruteIDs, hnswIDs),
	}

	return engine.Value{
		"query":      query,
		"k":          k,
		"corpusSize": len(lines),
		"results":    []annStrategyResult{bruteResult, ivfResult, hnswResult},
	}, nil
}

// bruteForceTopK is the ground truth every approximate strategy is measured
// against: score every vector against the query and keep the k closest, no
// shortcuts.
func bruteForceTopK(vectors [][]float32, query []float32, k int) []int {
	ids := make([]int, len(vectors))
	for i := range vectors {
		ids[i] = i
	}
	sortByDistanceToQuery(ids, query, vectors)
	if len(ids) > k {
		ids = ids[:k]
	}
	return ids
}

// recallAtK measures how well an approximate result matches the exact
// ground truth: the fraction of the ground-truth top-k that the candidate
// result also found, regardless of order. 1.0 means it found everything
// brute force did; lower means it missed some true nearest neighbors in
// exchange for (usually) a faster search.
func recallAtK(groundTruth, candidate []int) float64 {
	if len(groundTruth) == 0 {
		return 1.0
	}
	inGroundTruth := make(map[int]bool, len(groundTruth))
	for _, id := range groundTruth {
		inGroundTruth[id] = true
	}
	hits := 0
	for _, id := range candidate {
		if inGroundTruth[id] {
			hits++
		}
	}
	return float64(hits) / float64(len(groundTruth))
}

func sortByDistanceToQuery(ids []int, query []float32, vectors [][]float32) {
	sort.Slice(ids, func(i, j int) bool {
		return euclideanDistance(vectors[ids[i]], query) < euclideanDistance(vectors[ids[j]], query)
	})
}

func sortByDistanceToVector(ids []int, target []float32, vectors [][]float32) {
	sort.Slice(ids, func(i, j int) bool {
		return euclideanDistance(vectors[ids[i]], target) < euclideanDistance(vectors[ids[j]], target)
	})
}

// ivfFlatIndex groups vectors into nlist clusters (k-means, reusing the same
// from-scratch implementation Clustering uses) and keeps an inverted list of
// member indices per cluster. A search only scans the vectors belonging to
// the few clusters whose centroid is closest to the query, trading a small
// chance of missing a true nearest neighbor (one that happens to sit in an
// unprobed cluster) for not having to compare against every vector.
type ivfFlatIndex struct {
	vectors   [][]float32
	centroids [][]float32
	lists     [][]int // lists[cluster] = vector indices assigned to it
}

func buildIVFFlat(vectors [][]float32, nlist int) *ivfFlatIndex {
	if nlist > len(vectors) {
		nlist = len(vectors)
	}
	assignments, _ := kMeans(vectors, nlist)

	lists := make([][]int, nlist)
	for i, c := range assignments {
		lists[c] = append(lists[c], i)
	}

	centroids := make([][]float32, nlist)
	for c, members := range lists {
		if len(members) == 0 {
			continue
		}
		memberVecs := make([][]float32, len(members))
		for i, idx := range members {
			memberVecs[i] = vectors[idx]
		}
		centroids[c] = centroidOf(memberVecs)
	}

	return &ivfFlatIndex{vectors: vectors, centroids: centroids, lists: lists}
}

func (idx *ivfFlatIndex) search(query []float32, k, nprobe int) []int {
	clusterIDs := make([]int, 0, len(idx.centroids))
	for c, centroid := range idx.centroids {
		if centroid != nil {
			clusterIDs = append(clusterIDs, c)
		}
	}
	sort.Slice(clusterIDs, func(i, j int) bool {
		return euclideanDistance(idx.centroids[clusterIDs[i]], query) < euclideanDistance(idx.centroids[clusterIDs[j]], query)
	})
	if len(clusterIDs) > nprobe {
		clusterIDs = clusterIDs[:nprobe]
	}

	var candidates []int
	for _, c := range clusterIDs {
		candidates = append(candidates, idx.lists[c]...)
	}

	sortByDistanceToQuery(candidates, query, idx.vectors)
	if len(candidates) > k {
		candidates = candidates[:k]
	}
	return candidates
}
