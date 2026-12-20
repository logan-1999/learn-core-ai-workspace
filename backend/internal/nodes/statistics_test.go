package nodes

import (
	"context"
	"math"
	"testing"

	"learn-core-ai/internal/engine"
)

func TestStatisticsReusesUpstreamVectors(t *testing.T) {
	summary, err := statisticsFromVectors([][]float32{{1, 2}, {3, 4}}, "document-chunks")
	if err != nil {
		t.Fatal(err)
	}
	node := statisticsNode{}
	input := engine.Value{"embeddingStats": map[string]engine.Value{"document-chunks": summary}}
	for _, source := range []string{"auto", "document-chunks"} {
		result, err := node.Run(context.Background(), input, map[string]any{"source": source})
		if err != nil {
			t.Fatal(err)
		}
		if result["mean"] != 2.5 || result["vectorCount"] != 2 || result["dimensions"] != 2 || result["sampleCount"] != 4 {
			t.Fatalf("unexpected pooled statistics: %+v", result)
		}
		if _, mutated := summary["text"]; mutated {
			t.Fatal("Statistics mutated the upstream summary")
		}
	}
}

func TestStatisticsSourcesAndEmptyRetrieval(t *testing.T) {
	query, _ := statisticsFromVectors([][]float32{{2, 4}}, "query")
	documents, _ := statisticsFromVectors([][]float32{{10, 20}}, "document-chunks")
	empty, _ := statisticsFromVectors(nil, "retrieved-chunks")
	input := engine.Value{"embeddingStats": map[string]engine.Value{"query": query, "document-chunks": documents, "retrieved-chunks": empty}}
	node := statisticsNode{}
	result, err := node.Run(context.Background(), input, nil)
	if err != nil || result["statisticsSource"] != "query" || result["mean"] != 3.0 {
		t.Fatalf("auto should choose query statistics: result=%v err=%v", result, err)
	}
	for _, source := range []string{"retrieved-chunks", "missing"} {
		if _, err := node.Run(context.Background(), input, map[string]any{"source": source}); err == nil {
			t.Fatalf("expected an error for %s, not a new embedding call", source)
		}
	}
}

func TestStatisticsRejectsInvalidVectors(t *testing.T) {
	for _, vectors := range [][][]float32{{{}}, {{1}, {1, 2}}, {{float32(math.NaN())}}, {{float32(math.Inf(1))}}} {
		if _, err := statisticsFromVectors(vectors, "query"); err == nil {
			t.Fatalf("expected invalid vector error for %v", vectors)
		}
	}
}

func approxEqual(a, b, tol float64) bool {
	d := a - b
	if d < 0 {
		d = -d
	}
	return d <= tol
}

func TestDescribeUniformValuesHaveZeroVariance(t *testing.T) {
	mean, variance, stdDev, skew, kurt := describe([]float64{5, 5, 5, 5})
	if mean != 5 || variance != 0 || stdDev != 0 || skew != 0 || kurt != 0 {
		t.Errorf("got mean=%v variance=%v stdDev=%v skew=%v kurt=%v", mean, variance, stdDev, skew, kurt)
	}
}

func TestDescribeKnownDistribution(t *testing.T) {
	// 2, 4, 4, 4, 5, 5, 7, 9: textbook example, population variance = 4.
	mean, variance, stdDev, _, _ := describe([]float64{2, 4, 4, 4, 5, 5, 7, 9})
	if !approxEqual(mean, 5, 1e-9) {
		t.Errorf("mean = %v, want 5", mean)
	}
	if !approxEqual(variance, 4, 1e-9) {
		t.Errorf("variance = %v, want 4", variance)
	}
	if !approxEqual(stdDev, 2, 1e-9) {
		t.Errorf("stdDev = %v, want 2", stdDev)
	}
}

func TestDescribeSymmetricDistributionHasZeroSkew(t *testing.T) {
	_, _, _, skew, _ := describe([]float64{1, 2, 3, 4, 5})
	if !approxEqual(skew, 0, 1e-9) {
		t.Errorf("skew = %v, want ~0 for a symmetric distribution", skew)
	}
}

func TestDescribeEmptyInput(t *testing.T) {
	mean, variance, stdDev, skew, kurt := describe(nil)
	if mean != 0 || variance != 0 || stdDev != 0 || skew != 0 || kurt != 0 {
		t.Errorf("expected all zeros for empty input, got mean=%v variance=%v stdDev=%v skew=%v kurt=%v", mean, variance, stdDev, skew, kurt)
	}
}

func TestEmbeddingHistogram(t *testing.T) {
	tests := []struct {
		name    string
		values  []float64
		minimum float64
		maximum float64
	}{
		{name: "empty"},
		{name: "constant", values: []float64{5, 5, 5}, minimum: 5, maximum: 5},
		{name: "symmetric", values: []float64{-2, -1, 0, 1, 2}, minimum: -2, maximum: 2},
		{name: "positive tail", values: []float64{0, 0, 0, 0.1, 0.2, 4}, minimum: 0, maximum: 4},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			counts, minimum, maximum := embeddingHistogram(test.values)
			if len(counts) != 16 || minimum != test.minimum || maximum != test.maximum {
				t.Fatalf("unexpected histogram: counts=%v min=%v max=%v", counts, minimum, maximum)
			}
			total := 0
			for _, count := range counts {
				total += count
			}
			if total != len(test.values) {
				t.Fatalf("histogram counted %d values, want %d", total, len(test.values))
			}
			if len(test.values) > 0 && minimum == maximum && counts[8] != len(test.values) {
				t.Errorf("constant values should occupy the middle bin: %v", counts)
			}
			if minimum < maximum && (counts[0] == 0 || counts[15] == 0) {
				t.Errorf("histogram must include both endpoints: %v", counts)
			}
			if test.name == "positive tail" && (counts[0] != 5 || counts[15] != 1) {
				t.Errorf("histogram lost the skewed distribution: %v", counts)
			}
		})
	}
}
