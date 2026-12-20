package nodes

import "testing"

func TestKMeansSeparatesTwoDistinctClumps(t *testing.T) {
	vectors := [][]float32{
		{0, 0}, {0.1, 0}, {0, 0.1}, // clump A near the origin
		{10, 10}, {10.1, 10}, {10, 10.1}, // clump B far away
	}
	assignments, _ := kMeans(vectors, 2)

	a := assignments[0]
	for i := 0; i < 3; i++ {
		if assignments[i] != a {
			t.Errorf("expected first clump to share one cluster, got %v", assignments[:3])
		}
	}
	b := assignments[3]
	for i := 3; i < 6; i++ {
		if assignments[i] != b {
			t.Errorf("expected second clump to share one cluster, got %v", assignments[3:])
		}
	}
	if a == b {
		t.Error("expected the two distinct clumps to land in different clusters")
	}
}

// Regression test: with n close to k, n/k truncates to a small step (e.g.
// 3/2 = 1), which used to seed centroids from adjacent items (indices 0, 1)
// instead of spanning the full set (0, 2), biasing results before the first
// assignment even ran.
func TestKMeansSeedsSpanFullRangeWhenNIsCloseToK(t *testing.T) {
	vectors := [][]float32{
		{0, 0},   // alone, far from the other two
		{10, 10}, // near neighbor of index 2
		{10, 11}, // near neighbor of index 1
	}
	assignments, _ := kMeans(vectors, 2)
	if assignments[1] != assignments[2] {
		t.Errorf("expected the two close points (index 1, 2) in the same cluster, got %v", assignments)
	}
	if assignments[0] == assignments[1] {
		t.Errorf("expected the lone far point (index 0) in its own cluster, got %v", assignments)
	}
}

func TestKMeansSingleClusterAssignsEveryPointToIt(t *testing.T) {
	vectors := [][]float32{{0, 0}, {5, 5}, {-3, 2}}
	assignments, _ := kMeans(vectors, 1)
	for _, a := range assignments {
		if a != 0 {
			t.Errorf("expected every point in cluster 0, got %v", assignments)
		}
	}
}

func TestCentroidOfIsComponentWiseMean(t *testing.T) {
	c := centroidOf([][]float32{{0, 0}, {2, 4}, {4, 8}})
	if c[0] != 2 || c[1] != 4 {
		t.Errorf("centroid = %v, want [2 4]", c)
	}
}

func TestSplitNonEmptyLinesTrimsAndDropsBlanks(t *testing.T) {
	lines := splitNonEmptyLines("  first line  \n\nsecond\n   \nthird")
	want := []string{"first line", "second", "third"}
	if len(lines) != len(want) {
		t.Fatalf("got %v, want %v", lines, want)
	}
	for i := range want {
		if lines[i] != want[i] {
			t.Errorf("line %d = %q, want %q", i, lines[i], want[i])
		}
	}
}
