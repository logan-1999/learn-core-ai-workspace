package pca

import (
	"math/rand"
	"testing"
)

func TestProject2DEmptyReturnsNil(t *testing.T) {
	if got := Project2D(nil); got != nil {
		t.Errorf("got %v, want nil for no input vectors", got)
	}
}

func TestProject2DSinglePointIsOrigin(t *testing.T) {
	got := Project2D([][]float32{{1, 2, 3, 4}})
	if len(got) != 1 || got[0] != (Point{X: 0, Y: 0}) {
		t.Errorf("got %v, want a single point at the origin", got)
	}
}

func TestProject2DIdenticalPointsCollapseToOrigin(t *testing.T) {
	vectors := [][]float32{{1, 2, 3}, {1, 2, 3}, {1, 2, 3}}
	got := Project2D(vectors)
	for i, p := range got {
		if p.X != 0 || p.Y != 0 {
			t.Errorf("point %d: got %+v, want (0,0): identical vectors have zero variance to spread out along", i, p)
		}
	}
}

// Two obviously separated clusters along one axis of a higher-dimensional
// space should come out separated along the plot's X axis too: that
// direction explains far more variance than anything else in this data, so
// it should dominate the first principal component.
func TestProject2DSeparatesTwoClustersAlongOneAxis(t *testing.T) {
	vectors := [][]float32{
		{-10, 0.1, -0.2, 0.05},
		{-10.2, -0.1, 0.1, -0.05},
		{-9.8, 0.05, -0.1, 0.1},
		{10, 0.1, -0.2, 0.05},
		{10.2, -0.1, 0.1, -0.05},
		{9.8, 0.05, -0.1, 0.1},
	}
	points := Project2D(vectors)

	groupA := points[:3]
	groupB := points[3:]

	maxA := groupA[0].X
	for _, p := range groupA {
		if p.X > maxA {
			maxA = p.X
		}
	}
	minB := groupB[0].X
	for _, p := range groupB {
		if p.X < minB {
			minB = p.X
		}
	}

	// The two clusters should not overlap along X, regardless of which side
	// (negative or positive) the component happened to land on: PCA doesn't
	// fix a sign.
	separated := maxA < minB
	if !separated {
		maxB := groupB[0].X
		for _, p := range groupB {
			if p.X > maxB {
				maxB = p.X
			}
		}
		minA := groupA[0].X
		for _, p := range groupA {
			if p.X < minA {
				minA = p.X
			}
		}
		separated = maxB < minA
	}
	if !separated {
		t.Errorf("expected the two clusters to separate cleanly along X, got group A %v, group B %v", groupA, groupB)
	}
}

// With exactly two points, the centered data is rank 1 (centered[1] is
// always exactly -centered[0]): every bit of variance is explained by the
// first principal component, leaving none for the second. Y should come
// out as exactly 0 for both points, not some spurious nonzero value.
//
// This catches a real bug: deflate's subtraction leaves tiny floating-point
// residue instead of an exact zero vector (think 1e-17), and normalize used
// to blow that residue up into a full-length, meaningless "second
// component" instead of recognizing it as noise.
func TestProject2DTwoPointsHaveNoSecondComponent(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	dims := 1536
	v0 := make([]float32, dims)
	v1 := make([]float32, dims)
	for i := range v0 {
		v0[i] = float32(rng.NormFloat64())
		v1[i] = float32(rng.NormFloat64())
	}

	points := Project2D([][]float32{v0, v1})
	for i, p := range points {
		if p.Y != 0 {
			t.Errorf("point %d: got Y=%v, want exactly 0 (two points have no real second direction of variance)", i, p.Y)
		}
	}
}

func TestProject2DDeterministicAcrossRuns(t *testing.T) {
	vectors := [][]float32{{1, 2, 3, 4}, {4, 3, 2, 1}, {0, 5, -2, 1}, {-3, 1, 4, 2}}
	first := Project2D(vectors)
	second := Project2D(vectors)

	for i := range first {
		if first[i] != second[i] {
			t.Errorf("point %d: got %v then %v, expected identical results on repeated calls with the same input", i, first[i], second[i])
		}
	}
}
