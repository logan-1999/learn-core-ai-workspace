package nodes

import "testing"

// linePoints builds n single-dimension vectors at positions 0..n-1, a
// simple, easy-to-reason-about distance space for testing search algorithms
// without needing a real embedding call.
func linePoints(n int) [][]float32 {
	points := make([][]float32, n)
	for i := range points {
		points[i] = []float32{float32(i)}
	}
	return points
}

func TestBruteForceTopKReturnsClosestByDistance(t *testing.T) {
	points := linePoints(20)
	got := bruteForceTopK(points, []float32{10}, 3)
	want := map[int]bool{10: true, 9: true, 11: true}
	if len(got) != 3 {
		t.Fatalf("expected 3 results, got %d", len(got))
	}
	for _, id := range got {
		if !want[id] {
			t.Errorf("unexpected id %d in top-3 nearest to 10, want one of {9,10,11}", id)
		}
	}
}

func TestRecallAtKFullOverlapIsOne(t *testing.T) {
	if got := recallAtK([]int{1, 2, 3}, []int{3, 2, 1}); got != 1.0 {
		t.Errorf("got %v, want 1.0 for the same set in a different order", got)
	}
}

func TestRecallAtKPartialOverlap(t *testing.T) {
	if got := recallAtK([]int{1, 2, 3}, []int{1, 2, 99}); got != 2.0/3.0 {
		t.Errorf("got %v, want 2/3", got)
	}
}

func TestRecallAtKEmptyGroundTruthIsOne(t *testing.T) {
	if got := recallAtK(nil, []int{1, 2}); got != 1.0 {
		t.Errorf("got %v, want 1.0 when there's no ground truth to miss", got)
	}
}

func TestIVFFlatMatchesBruteForceWhenProbingEveryCluster(t *testing.T) {
	points := linePoints(20)
	query := []float32{10}
	k := 3

	want := bruteForceTopK(points, query, k)
	idx := buildIVFFlat(points, len(points)) // one cluster per point
	got := idx.search(query, k, len(points)) // probe every cluster: no approximation left

	if recallAtK(want, got) != 1.0 {
		t.Errorf("probing every cluster should exactly match brute force; want %v got %v", want, got)
	}
}

func TestIVFFlatNarrowProbeStillFindsNearbyPoints(t *testing.T) {
	points := linePoints(20)
	query := []float32{10}
	idx := buildIVFFlat(points, 5)
	got := idx.search(query, 3, 1) // only the single closest cluster

	for _, id := range got {
		if abs(id-10) > 5 {
			t.Errorf("result %d is implausibly far from query point 10 even for an approximate search", id)
		}
	}
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}
