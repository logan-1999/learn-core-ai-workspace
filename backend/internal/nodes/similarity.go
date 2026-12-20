package nodes

import (
	"context"
	"fmt"
	"math"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// similarityNode embeds two real sentences and compares them by three
// distance metrics at once, so the difference between them is visible on
// the same pair of real 1536-dim vectors rather than three disconnected
// toy examples.
type similarityNode struct {
	chat llm.Client
}

func (n similarityNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	textA, _ := input["text"].(string)
	if textA == "" {
		return nil, fmt.Errorf("similarity: no input text")
	}
	textB, _ := config["compareTo"].(string)
	if textB == "" {
		return nil, fmt.Errorf("similarity: compareTo is empty")
	}

	ea, err := n.chat.Embed(ctx, textA)
	if err != nil {
		return nil, fmt.Errorf("similarity: embed text: %w", err)
	}
	eb, err := n.chat.Embed(ctx, textB)
	if err != nil {
		return nil, fmt.Errorf("similarity: embed compareTo: %w", err)
	}

	return engine.Value{
		"textA":             textA,
		"textB":             textB,
		"cosineSimilarity":  cosineSimilarity(ea.Vector, eb.Vector),
		"euclideanDistance": euclideanDistance(ea.Vector, eb.Vector),
		"manhattanDistance": manhattanDistance(ea.Vector, eb.Vector),
	}, nil
}

func cosineSimilarity(a, b []float32) float64 {
	var dot, na, nb float64
	for i := range a {
		dot += float64(a[i]) * float64(b[i])
		na += float64(a[i]) * float64(a[i])
		nb += float64(b[i]) * float64(b[i])
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

func euclideanDistance(a, b []float32) float64 {
	var sum float64
	for i := range a {
		d := float64(a[i]) - float64(b[i])
		sum += d * d
	}
	return math.Sqrt(sum)
}

func manhattanDistance(a, b []float32) float64 {
	var sum float64
	for i := range a {
		d := float64(a[i]) - float64(b[i])
		if d < 0 {
			d = -d
		}
		sum += d
	}
	return sum
}
