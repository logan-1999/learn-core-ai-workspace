// Package pca projects high-dimensional vectors down to two dimensions for
// plotting, using Principal Component Analysis computed from scratch via
// power iteration rather than a full eigendecomposition of the covariance
// matrix: forming and diagonalizing a 1536x1536 matrix (one embedding
// dimension squared) would be wasteful when only the top two components are
// ever needed for a 2D scatter plot.
package pca

import "math"

// Point is one input vector's position after projecting down to 2D.
type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

const powerIterations = 100

// Project2D reduces every vector to a 2D point along the two directions
// that explain the most variance in the set (the first two principal
// components), so vectors that are similar in the original high-dimensional
// space end up close together on the plot.
func Project2D(vectors [][]float32) []Point {
	n := len(vectors)
	if n == 0 {
		return nil
	}
	if n == 1 {
		return []Point{{X: 0, Y: 0}}
	}

	dims := len(vectors[0])
	centered := centerData(vectors, dims)

	pc1 := powerIteration(centered, dims)
	pc2 := powerIteration(deflate(centered, pc1), dims)

	points := make([]Point, n)
	for i, row := range centered {
		points[i] = Point{X: dot(row, pc1), Y: dot(row, pc2)}
	}
	return points
}

// centerData subtracts the component-wise mean from every vector: PCA finds
// directions of variance *around* the data's center, not around the origin.
func centerData(vectors [][]float32, dims int) [][]float64 {
	n := len(vectors)
	mean := make([]float64, dims)
	for _, v := range vectors {
		for i, x := range v {
			mean[i] += float64(x)
		}
	}
	for i := range mean {
		mean[i] /= float64(n)
	}

	centered := make([][]float64, n)
	for i, v := range vectors {
		row := make([]float64, dims)
		for j, x := range v {
			row[j] = float64(x) - mean[j]
		}
		centered[i] = row
	}
	return centered
}

// powerIteration finds the dominant eigenvector of the data's covariance
// matrix without ever forming that dims x dims matrix: repeatedly computing
// X^T(Xv)/n and renormalizing converges to the top eigenvector using only
// matrix-vector products against the original n x dims data, which is far
// cheaper when dims is large (1536) and n (the number of stored chunks) is
// comparatively small.
func powerIteration(data [][]float64, dims int) []float64 {
	v := seedVector(dims)
	n := float64(len(data))

	for iter := 0; iter < powerIterations; iter++ {
		xv := make([]float64, len(data))
		for i, row := range data {
			xv[i] = dot(row, v)
		}

		w := make([]float64, dims)
		for i, row := range data {
			coef := xv[i]
			if coef == 0 {
				continue
			}
			for j, x := range row {
				w[j] += x * coef
			}
		}
		for j := range w {
			w[j] /= n
		}

		normalize(w)
		v = w
	}
	return v
}

// deflate removes a principal component's contribution from every row, so a
// second call to powerIteration on the result finds the *next* principal
// component instead of converging to the same one again.
func deflate(data [][]float64, pc []float64) [][]float64 {
	out := make([][]float64, len(data))
	for i, row := range data {
		proj := dot(row, pc)
		newRow := make([]float64, len(row))
		for j, x := range row {
			newRow[j] = x - proj*pc[j]
		}
		out[i] = newRow
	}
	return out
}

// seedVector starts power iteration from a fixed, deterministic direction
// (every component equal) rather than a random one, so the same stored
// chunks always produce the same plot instead of a different layout each
// time the visualization is requested, the same reasoning behind every
// other deterministic seeding choice in this app (k-means, HNSW's level
// assignment).
func seedVector(dims int) []float64 {
	v := make([]float64, dims)
	for i := range v {
		v[i] = 1
	}
	normalize(v)
	return v
}

// noiseFloor treats a vector this close to zero as exactly zero. This
// matters for deflate's output specifically: subtracting a projection in
// float64 rarely lands on an exact 0 (think 1e-17, not 0), it leaves tiny
// rounding residue. Without this floor, normalize would blow that residue
// up into a full-length unit vector pointing in whatever direction the
// rounding noise happened to be biased toward, a meaningless but
// normal-looking "second principal component" for data that actually has
// no real variance left once the first component is removed (two stored
// chunks, for instance, have no genuine second direction at all).
const noiseFloor = 1e-9

func normalize(v []float64) {
	var sumSq float64
	for _, x := range v {
		sumSq += x * x
	}
	norm := math.Sqrt(sumSq)
	if norm < noiseFloor {
		for i := range v {
			v[i] = 0
		}
		return
	}
	for i := range v {
		v[i] /= norm
	}
}

func dot(a, b []float64) float64 {
	var sum float64
	for i := range a {
		sum += a[i] * b[i]
	}
	return sum
}
