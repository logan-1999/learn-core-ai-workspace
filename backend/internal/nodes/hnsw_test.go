package nodes

import "testing"

func TestHNSWFindsExactMatchWhenQueryEqualsAPoint(t *testing.T) {
	points := linePoints(30)
	g := newHNSWGraph(4, 24)
	for _, v := range points {
		g.insert(v)
	}

	got := g.search([]float32{15}, 1, 16)
	if len(got) != 1 || got[0] != 15 {
		t.Fatalf("expected the exact point 15 back, got %v", got)
	}
}

func TestHNSWRecallIsHighOnSimpleData(t *testing.T) {
	points := linePoints(40)
	query := []float32{22}
	k := 5

	want := bruteForceTopK(points, query, k)

	g := newHNSWGraph(4, 24)
	for _, v := range points {
		g.insert(v)
	}
	got := g.search(query, k, 16)

	recall := recallAtK(want, got)
	if recall < 0.6 {
		t.Errorf("recall too low on simple 1-D data: got %v, want >= 0.6 (ground truth %v, got %v)", recall, want, got)
	}
}

func TestHNSWDeterministicAcrossRuns(t *testing.T) {
	points := linePoints(25)
	build := func() []int {
		g := newHNSWGraph(4, 24)
		for _, v := range points {
			g.insert(v)
		}
		return g.search([]float32{12}, 3, 16)
	}

	first := build()
	second := build()
	if len(first) != len(second) {
		t.Fatalf("expected deterministic results, got different lengths %v vs %v", first, second)
	}
	for i := range first {
		if first[i] != second[i] {
			t.Errorf("expected deterministic results on the same input, got %v vs %v", first, second)
		}
	}
}
