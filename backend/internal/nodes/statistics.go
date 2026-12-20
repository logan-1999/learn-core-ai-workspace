package nodes

import (
	"context"
	"fmt"
	"math"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

type statisticsNode struct {
	chat llm.Client
}

func (n statisticsNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	source, _ := config["source"].(string)
	if source == "" {
		source = "auto"
	}
	if source != "input-text" {
		summaries, _ := input["embeddingStats"].(map[string]engine.Value)
		choices := []string{source}
		if source == "auto" {
			choices = []string{"query", "document-chunks", "retrieved-chunks"}
		}
		for _, choice := range choices {
			if summary, ok := summaries[choice]; ok {
				if count, _ := summary["vectorCount"].(int); count == 0 {
					return nil, fmt.Errorf("statistics: no vectors available for %s", choice)
				}
				result := engine.Value{}
				for key, value := range summary {
					result[key] = value
				}
				result["text"] = input["text"]
				return result, nil
			}
		}
		if source != "auto" {
			return nil, fmt.Errorf("statistics: upstream %s embeddings are unavailable", source)
		}
	}
	text, _ := input["text"].(string)
	if text == "" {
		return nil, fmt.Errorf("statistics: no input text")
	}

	embedded, err := n.chat.Embed(ctx, text)
	if err != nil {
		return nil, fmt.Errorf("statistics: embed text: %w", err)
	}

	result, err := statisticsFromVectors([][]float32{embedded.Vector}, "input-text")
	if err != nil {
		return nil, err
	}
	result["text"] = text
	return result, nil
}

// flattenVectors pools every vector's components into one flat list of
// numbers, the shared first step both Describe Numbers and Histogram need:
// a 1536-dim embedding is 1536 individual numbers to describe or bin, not
// one thing, and pooling multiple vectors (e.g. several retrieved chunks)
// treats all of their coordinates as one combined sample rather than
// comparing vector-to-vector.
func flattenVectors(vectors [][]float32, errPrefix string) ([]float64, error) {
	dimensions := 0
	if len(vectors) > 0 {
		dimensions = len(vectors[0])
	}
	values := make([]float64, 0, len(vectors)*dimensions)
	for _, vector := range vectors {
		if len(vector) != dimensions || dimensions == 0 {
			return nil, fmt.Errorf("%s: embeddings must have matching nonzero dimensions", errPrefix)
		}
		for _, value := range vector {
			if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
				return nil, fmt.Errorf("%s: embedding contains a non-finite value", errPrefix)
			}
			values = append(values, float64(value))
		}
	}
	return values, nil
}

func statisticsFromVectors(vectors [][]float32, source string) (engine.Value, error) {
	values, err := flattenVectors(vectors, "statistics")
	if err != nil {
		return nil, err
	}
	dimensions := 0
	if len(vectors) > 0 {
		dimensions = len(vectors[0])
	}
	mean, variance, stdDev, skew, kurt := describe(values)
	counts, minimum, maximum := embeddingHistogram(values)

	return engine.Value{
		"statisticsSource": source,
		"vectorCount":      len(vectors),
		"sampleCount":      len(values),
		"dimensions":       dimensions,
		"mean":             mean,
		"variance":         variance,
		"stdDev":           stdDev,
		"skewness":         skew,
		"kurtosis":         kurt,
		"distribution": engine.Value{
			"counts":   counts,
			"min":      minimum,
			"max":      maximum,
			"mean":     mean,
			"skewness": skew,
		},
	}, nil
}

func embeddingHistogram(values []float64) (counts []int, minimum, maximum float64) {
	const binCount = 16
	counts = make([]int, binCount)
	if len(values) == 0 {
		return counts, 0, 0
	}
	minimum, maximum = values[0], values[0]
	for _, value := range values {
		minimum = math.Min(minimum, value)
		maximum = math.Max(maximum, value)
	}
	if minimum == maximum {
		counts[binCount/2] = len(values)
		return counts, minimum, maximum
	}
	width := (maximum - minimum) / binCount
	for _, value := range values {
		index := min(binCount-1, max(0, int((value-minimum)/width)))
		counts[index]++
	}
	return counts, minimum, maximum
}

// describe computes the population mean, variance, standard deviation,
// skewness (Fisher-Pearson), and excess kurtosis of a set of values, all
// from scratch: these are exactly the first four moments of a distribution,
// accumulated in one pass each rather than via a stats library.
func describe(values []float64) (mean, variance, stdDev, skewness, kurtosis float64) {
	n := float64(len(values))
	if n == 0 {
		return 0, 0, 0, 0, 0
	}

	var sum float64
	for _, v := range values {
		sum += v
	}
	mean = sum / n

	var m2, m3, m4 float64
	for _, v := range values {
		d := v - mean
		d2 := d * d
		m2 += d2
		m3 += d2 * d
		m4 += d2 * d2
	}
	variance = m2 / n
	stdDev = math.Sqrt(variance)

	if stdDev == 0 {
		return mean, variance, stdDev, 0, 0
	}
	skewness = (m3 / n) / (stdDev * stdDev * stdDev)
	kurtosis = (m4/n)/(variance*variance) - 3
	return mean, variance, stdDev, skewness, kurtosis
}
