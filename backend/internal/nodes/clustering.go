package nodes

import (
	"context"
	"fmt"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

type clusterItem struct {
	Text    string `json:"text"`
	Cluster int    `json:"cluster"`
}

// clusteringNode splits input text into lines, embeds each one, and groups
// them into k clusters with k-means, implemented from scratch: assign each
// point to its nearest centroid, recompute centroids as the mean of their
// assigned points, repeat until assignments stop changing.
type clusteringNode struct {
	chat llm.Client
}

func (n clusteringNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	lines := splitNonEmptyLines(text)

	k := 2
	if v, ok := config["k"].(float64); ok && v > 0 {
		k = int(v)
	}
	if len(lines) < k {
		return nil, fmt.Errorf("clustering: need at least k=%d lines of text, got %d", k, len(lines))
	}

	vectors := make([][]float32, len(lines))
	for i, line := range lines {
		embedded, err := n.chat.Embed(ctx, line)
		if err != nil {
			return nil, fmt.Errorf("clustering: embed line %d: %w", i+1, err)
		}
		vectors[i] = embedded.Vector
	}

	assignments, iterations := kMeans(vectors, k)

	items := make([]clusterItem, len(lines))
	for i, line := range lines {
		items[i] = clusterItem{Text: line, Cluster: assignments[i]}
	}

	return engine.Value{"items": items, "k": k, "iterations": iterations}, nil
}

const maxKMeansIterations = 50

// kMeans assigns each vector to one of k clusters, from scratch: seed
// centroids from k evenly-spaced points in the input (simple and
// deterministic, unlike random init), then alternate between assigning
// points to their nearest centroid and recomputing centroids as the mean of
// their assigned points, until assignments stop changing.
func kMeans(vectors [][]float32, k int) (assignments []int, iterations int) {
	n := len(vectors)
	centroids := make([][]float32, k)
	for i := 0; i < k; i++ {
		// Spread seeds across the full range [0, n-1], not just [0, n/k): for
		// small n relative to k (e.g. n=3, k=2), n/k truncates to 1, which
		// would seed from adjacent items (0, 1) instead of spanning the set
		// (0, 2), biasing the initial clusters before the first assignment
		// even happens.
		idx := 0
		if k > 1 {
			idx = i * (n - 1) / (k - 1)
		}
		centroids[i] = vectors[idx]
	}

	assignments = make([]int, n)
	for iterations = 0; iterations < maxKMeansIterations; iterations++ {
		changed := false
		for i, v := range vectors {
			best, bestDist := 0, euclideanDistance(v, centroids[0])
			for c := 1; c < k; c++ {
				d := euclideanDistance(v, centroids[c])
				if d < bestDist {
					best, bestDist = c, d
				}
			}
			if assignments[i] != best {
				assignments[i] = best
				changed = true
			}
		}

		for c := 0; c < k; c++ {
			var members [][]float32
			for i, a := range assignments {
				if a == c {
					members = append(members, vectors[i])
				}
			}
			if len(members) > 0 {
				centroids[c] = centroidOf(members)
			}
		}

		if !changed && iterations > 0 {
			break
		}
	}
	return assignments, iterations + 1
}
