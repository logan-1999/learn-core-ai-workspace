package nodes

import (
	"context"
	"fmt"
	"math"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// This file splits two otherwise-opaque nodes (Outlier Detector, Statistics)
// into the individual steps their own Run methods already perform
// internally, so each step becomes its own inspectable, wireable node
// instead of one black box. Every node here calls the exact same
// from-scratch functions the monolithic nodes do (centroidOf,
// euclideanDistance, describe, embeddingHistogram); nothing here is a
// different implementation, only a different seam. Outlier Detector and
// Statistics are left exactly as they were: this is an addition, not a
// replacement, since existing flows already depend on their one-node shape.

// embedLinesNode is the shared first step of both decomposed chains: split
// text into lines, embed each one independently, and hand back the vectors
// alongside the text they came from so every later node can still label its
// output ("Paris is the capital of France", not "item 3").
type embedLinesNode struct {
	chat llm.Client
}

func (n embedLinesNode) Run(ctx context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	lines := splitNonEmptyLines(text)
	if len(lines) == 0 {
		return nil, fmt.Errorf("embedLines: no input text")
	}

	vectors := make([][]float32, len(lines))
	for i, line := range lines {
		embedded, err := n.chat.Embed(ctx, line)
		if err != nil {
			return nil, fmt.Errorf("embedLines: embed line %d: %w", i+1, err)
		}
		vectors[i] = embedded.Vector
	}
	return engine.Value{"texts": lines, "vectors": vectors}, nil
}

// centroidNode takes a set of vectors and adds their centroid (component-
// wise mean) to the output, passing vectors and texts through unchanged so
// a node further downstream (Vector Distance) still has everything it needs.
type centroidNode struct{}

func (n centroidNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	vectors, ok := input["vectors"].([][]float32)
	if !ok || len(vectors) == 0 {
		return nil, fmt.Errorf("centroid: no input vectors")
	}
	out := engine.Value{"vectors": vectors, "centroid": centroidOf(vectors)}
	if texts, ok := input["texts"].([]string); ok {
		out["texts"] = texts
	}
	return out, nil
}

// vectorDistanceNode computes each vector's Euclidean distance to a single
// reference vector (normally a centroid, but nothing here requires that it
// came from the Centroid node specifically). Output keys (values, labels)
// deliberately match what Z-Score Flag reads, the same drop-in-compatible
// convention Retriever and Hybrid Retriever use for matches/query/text.
type vectorDistanceNode struct{}

func (n vectorDistanceNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	vectors, ok := input["vectors"].([][]float32)
	if !ok || len(vectors) == 0 {
		return nil, fmt.Errorf("vectorDistance: no input vectors")
	}
	reference, ok := input["centroid"].([]float32)
	if !ok || len(reference) == 0 {
		return nil, fmt.Errorf("vectorDistance: no reference vector (expected a centroid)")
	}

	values := make([]float64, len(vectors))
	for i, v := range vectors {
		values[i] = euclideanDistance(v, reference)
	}
	out := engine.Value{"values": values}
	if texts, ok := input["texts"].([]string); ok {
		out["labels"] = texts
	}
	return out, nil
}

// zscoreItem is one scored value: its own z-score node's equivalent of
// outlierItem, kept separate since this node scores any numeric series, not
// specifically an embedding distance.
type zscoreItem struct {
	Label   string  `json:"label"`
	Value   float64 `json:"value"`
	ZScore  float64 `json:"zScore"`
	Outlier bool    `json:"outlier"`
}

// zscoreFlagNode is Outlier Detector's actual flagging logic, generalized:
// it scores any list of numbers by z-score and flags whichever exceed the
// threshold, with no embedding or distance computation of its own. Fed
// Vector Distance's output, it reproduces Outlier Detector exactly; fed
// anything else numeric (BM25 scores, chunk lengths), it's a general-purpose
// anomaly check.
type zscoreFlagNode struct{}

func (n zscoreFlagNode) Run(_ context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	values, ok := input["values"].([]float64)
	if !ok || len(values) == 0 {
		return nil, fmt.Errorf("zscoreFlag: no input values")
	}
	labels, _ := input["labels"].([]string)

	threshold := 1.5
	if v, ok := config["threshold"].(float64); ok && v > 0 {
		threshold = v
	}

	mean, _, stdDev, _, _ := describe(values)
	items := make([]zscoreItem, len(values))
	for i, v := range values {
		z := 0.0
		if stdDev > 0 {
			z = (v - mean) / stdDev
		}
		label := fmt.Sprintf("item %d", i+1)
		if i < len(labels) {
			label = labels[i]
		}
		items[i] = zscoreItem{Label: label, Value: v, ZScore: z, Outlier: math.Abs(z) > threshold}
	}
	return engine.Value{"items": items, "threshold": threshold}, nil
}

// describeNumbersNode exposes describe() (mean, variance, stdDev, skewness,
// kurtosis) as its own node. It accepts either vectors (flattened the same
// way Statistics does, pooling every coordinate into one sample) or a plain
// values list, so it can sit right after Embed Lines or after any other
// node that produces numbers.
type describeNumbersNode struct{}

func (n describeNumbersNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	values, err := valuesFromInput(input, "describeNumbers")
	if err != nil {
		return nil, err
	}
	mean, variance, stdDev, skew, kurt := describe(values)
	return engine.Value{
		"sampleCount": len(values),
		"mean":        mean,
		"variance":    variance,
		"stdDev":      stdDev,
		"skewness":    skew,
		"kurtosis":    kurt,
	}, nil
}

// histogramNode exposes embeddingHistogram() as its own node, binning
// whatever numbers it's given (vectors, flattened the same way Statistics
// does, or a plain values list) into 16 fixed-width bins.
type histogramNode struct{}

func (n histogramNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	values, err := valuesFromInput(input, "histogram")
	if err != nil {
		return nil, err
	}
	counts, minimum, maximum := embeddingHistogram(values)
	return engine.Value{"counts": counts, "min": minimum, "max": maximum, "sampleCount": len(values)}, nil
}

// valuesFromInput is Describe Numbers' and Histogram's shared input
// resolution: prefer vectors (flattening them exactly like Statistics
// does), falling back to a plain values list for a node fed numbers that
// never were an embedding at all.
func valuesFromInput(input engine.Value, errPrefix string) ([]float64, error) {
	if vectors, ok := input["vectors"].([][]float32); ok && len(vectors) > 0 {
		return flattenVectors(vectors, errPrefix)
	}
	if values, ok := input["values"].([]float64); ok && len(values) > 0 {
		return values, nil
	}
	return nil, fmt.Errorf("%s: no input vectors or values", errPrefix)
}
