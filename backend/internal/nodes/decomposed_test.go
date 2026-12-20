package nodes

import (
	"context"
	"math"
	"testing"

	"learn-core-ai/internal/engine"
)

func TestCentroidNodePassesThroughTextsAndAddsCentroid(t *testing.T) {
	n := centroidNode{}
	out, err := n.Run(context.Background(), engine.Value{
		"texts":   []string{"a", "b"},
		"vectors": [][]float32{{0, 0}, {2, 2}},
	}, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	centroid := out["centroid"].([]float32)
	if centroid[0] != 1 || centroid[1] != 1 {
		t.Errorf("expected centroid [1,1], got %v", centroid)
	}
	if texts, ok := out["texts"].([]string); !ok || texts[0] != "a" {
		t.Errorf("expected texts to pass through, got %v", out["texts"])
	}
}

func TestCentroidNodeRejectsEmptyVectors(t *testing.T) {
	n := centroidNode{}
	if _, err := n.Run(context.Background(), engine.Value{}, nil); err == nil {
		t.Error("expected an error for missing vectors")
	}
}

func TestVectorDistanceNodeComputesEuclideanDistanceToReference(t *testing.T) {
	n := vectorDistanceNode{}
	out, err := n.Run(context.Background(), engine.Value{
		"texts":    []string{"near", "far"},
		"vectors":  [][]float32{{0, 1}, {0, 5}},
		"centroid": []float32{0, 0},
	}, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	values := out["values"].([]float64)
	if values[0] != 1 || values[1] != 5 {
		t.Errorf("expected distances [1,5], got %v", values)
	}
	labels := out["labels"].([]string)
	if labels[0] != "near" || labels[1] != "far" {
		t.Errorf("expected labels to carry texts through, got %v", labels)
	}
}

func TestVectorDistanceNodeRequiresAReference(t *testing.T) {
	n := vectorDistanceNode{}
	if _, err := n.Run(context.Background(), engine.Value{"vectors": [][]float32{{0, 0}}}, nil); err == nil {
		t.Error("expected an error for a missing reference vector")
	}
}

func TestZscoreFlagNodeMatchesOutlierNodesOwnMath(t *testing.T) {
	// Three values with one clear outlier, same shape outlier.go's own
	// z-score computation produces: the z-score node must flag the same one.
	n := zscoreFlagNode{}
	out, err := n.Run(context.Background(), engine.Value{
		"values": []float64{1, 1.1, 10},
		"labels": []string{"a", "b", "c"},
	}, map[string]any{"threshold": 1.0})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	items := out["items"].([]zscoreItem)
	if len(items) != 3 {
		t.Fatalf("expected 3 items, got %d", len(items))
	}
	if !items[2].Outlier {
		t.Errorf("expected the far value to be flagged as an outlier, got %+v", items[2])
	}
	if items[0].Outlier || items[1].Outlier {
		t.Errorf("expected the two close values not to be flagged, got %+v and %+v", items[0], items[1])
	}
	if items[2].Label != "c" {
		t.Errorf("expected label 'c', got %q", items[2].Label)
	}
}

func TestZscoreFlagNodeZeroStdDevGivesZeroScores(t *testing.T) {
	n := zscoreFlagNode{}
	out, err := n.Run(context.Background(), engine.Value{"values": []float64{5, 5, 5}}, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	for _, item := range out["items"].([]zscoreItem) {
		if item.ZScore != 0 || item.Outlier {
			t.Errorf("expected zero z-score and no outlier when stdDev is 0, got %+v", item)
		}
	}
}

func TestValuesFromInputPrefersVectorsAndFlattensThem(t *testing.T) {
	values, err := valuesFromInput(engine.Value{"vectors": [][]float32{{1, 2}, {3, 4}}}, "test")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(values) != 4 {
		t.Fatalf("expected 4 flattened values, got %d", len(values))
	}
}

func TestValuesFromInputFallsBackToValues(t *testing.T) {
	values, err := valuesFromInput(engine.Value{"values": []float64{1, 2, 3}}, "test")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(values) != 3 {
		t.Fatalf("expected 3 values, got %d", len(values))
	}
}

func TestValuesFromInputErrorsWithNeither(t *testing.T) {
	if _, err := valuesFromInput(engine.Value{}, "test"); err == nil {
		t.Error("expected an error when neither vectors nor values are present")
	}
}

func TestDescribeNumbersNodeMatchesStatisticsFromVectors(t *testing.T) {
	vectors := [][]float32{{1, 2, 3}, {4, 5, 6}}
	n := describeNumbersNode{}
	out, err := n.Run(context.Background(), engine.Value{"vectors": vectors}, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	full, err := statisticsFromVectors(vectors, "test")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if math.Abs(out["mean"].(float64)-full["mean"].(float64)) > 1e-9 {
		t.Errorf("expected mean to match statisticsFromVectors, got %v vs %v", out["mean"], full["mean"])
	}
	if math.Abs(out["skewness"].(float64)-full["skewness"].(float64)) > 1e-9 {
		t.Errorf("expected skewness to match statisticsFromVectors, got %v vs %v", out["skewness"], full["skewness"])
	}
}

func TestHistogramNodeMatchesStatisticsFromVectors(t *testing.T) {
	vectors := [][]float32{{1, 2, 3}, {4, 5, 6}}
	n := histogramNode{}
	out, err := n.Run(context.Background(), engine.Value{"vectors": vectors}, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	full, err := statisticsFromVectors(vectors, "test")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	dist := full["distribution"].(engine.Value)
	if out["min"].(float64) != dist["min"].(float64) || out["max"].(float64) != dist["max"].(float64) {
		t.Errorf("expected min/max to match statisticsFromVectors, got min=%v max=%v vs min=%v max=%v",
			out["min"], out["max"], dist["min"], dist["max"])
	}
}
