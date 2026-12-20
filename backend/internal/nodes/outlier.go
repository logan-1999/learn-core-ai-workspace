package nodes

import (
	"context"
	"fmt"
	"math"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// outlierItem is one line of input text alongside its distance from the
// centroid of every embedded line and whether that distance is unusual.
type outlierItem struct {
	Text     string  `json:"text"`
	Distance float64 `json:"distance"`
	ZScore   float64 `json:"zScore"`
	Outlier  bool    `json:"outlier"`
}

// outlierNode splits input text into lines, embeds each one, and flags
// whichever lines sit unusually far from the centroid of the whole set, by
// z-score on distance-from-centroid: exactly the kind of check that would
// flag an irrelevant chunk slipping into an otherwise on-topic retrieval.
type outlierNode struct {
	chat llm.Client
}

func (n outlierNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	lines := splitNonEmptyLines(text)
	if len(lines) < 3 {
		return nil, fmt.Errorf("outlier: need at least 3 lines of text, one per item")
	}

	threshold := 1.5
	if v, ok := config["threshold"].(float64); ok && v > 0 {
		threshold = v
	}

	vectors := make([][]float32, len(lines))
	for i, line := range lines {
		embedded, err := n.chat.Embed(ctx, line)
		if err != nil {
			return nil, fmt.Errorf("outlier: embed line %d: %w", i+1, err)
		}
		vectors[i] = embedded.Vector
	}

	centroid := centroidOf(vectors)
	distances := make([]float64, len(vectors))
	for i, v := range vectors {
		distances[i] = euclideanDistance(v, centroid)
	}

	meanDist, _, stdDevDist, _, _ := describe(distances)

	items := make([]outlierItem, len(lines))
	for i, line := range lines {
		z := 0.0
		if stdDevDist > 0 {
			z = (distances[i] - meanDist) / stdDevDist
		}
		items[i] = outlierItem{Text: line, Distance: distances[i], ZScore: z, Outlier: math.Abs(z) > threshold}
	}

	return engine.Value{"items": items, "threshold": threshold}, nil
}

// centroidOf returns the component-wise mean of a set of vectors: the point
// an outlier is measured against, and the point a k-means cluster collapses
// to once every member is assigned.
func centroidOf(vectors [][]float32) []float32 {
	dims := len(vectors[0])
	sum := make([]float64, dims)
	for _, v := range vectors {
		for i, x := range v {
			sum[i] += float64(x)
		}
	}
	centroid := make([]float32, dims)
	for i, s := range sum {
		centroid[i] = float32(s / float64(len(vectors)))
	}
	return centroid
}

func splitNonEmptyLines(text string) []string {
	var lines []string
	for _, l := range strings.Split(text, "\n") {
		l = strings.TrimSpace(l)
		if l != "" {
			lines = append(lines, l)
		}
	}
	return lines
}
