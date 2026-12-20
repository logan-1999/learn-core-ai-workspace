package nodes

import (
	"math"
	"math/rand"
)

// hnswGraph is a from-scratch, simplified HNSW (Hierarchical Navigable
// Small World graph, Malkov & Yashunin 2016): a multi-layer proximity graph
// where higher layers are sparser, so a search starts with a few large hops
// toward roughly the right neighborhood before descending into denser lower
// layers to refine, instead of brute force's linear scan over everything.
//
// Every node exists on layer 0; whether it also exists on higher layers is
// decided once, at insert time, so earlier nodes tend to form the long-range
// "highway" connections later nodes navigate through.
type hnswGraph struct {
	vectors   [][]float32
	neighbors []map[int][]int // neighbors[nodeID][layer] -> connected node ids
	levels    []int           // levels[nodeID] = highest layer that node sits on

	entryPoint int
	maxLevel   int

	m              int // max neighbors kept per node per layer (doubled at layer 0)
	efConstruction int
	levelMult      float64
	rng            *rand.Rand
}

// newHNSWGraph seeds its own random source deterministically, same reasoning
// as k-means' deterministic seeding: the same corpus should build the same
// graph and return the same answer every run, not a different one depending
// on where Go's global random state happened to be.
func newHNSWGraph(m, efConstruction int) *hnswGraph {
	return &hnswGraph{
		m:              m,
		efConstruction: efConstruction,
		levelMult:      1 / math.Log(float64(m)),
		entryPoint:     -1,
		maxLevel:       -1,
		rng:            rand.New(rand.NewSource(42)),
	}
}

func (h *hnswGraph) randomLevel() int {
	return int(math.Floor(-math.Log(h.rng.Float64()) * h.levelMult))
}

func (h *hnswGraph) distanceToQuery(id int, query []float32) float64 {
	return euclideanDistance(h.vectors[id], query)
}

// searchLayer is greedy best-first search within a single layer: starting
// from entry, repeatedly explore the closest unvisited candidate's
// neighbors, keeping only the ef closest nodes seen so far, until the best
// remaining candidate can no longer improve on the worst kept result.
func (h *hnswGraph) searchLayer(entry int, query []float32, ef int, layer int) []int {
	visited := map[int]bool{entry: true}
	candidates := []int{entry}
	result := []int{entry}

	for len(candidates) > 0 {
		ci := nearestIndex(candidates, query, h.vectors)
		c := candidates[ci]
		cDist := h.distanceToQuery(c, query)
		candidates = append(candidates[:ci], candidates[ci+1:]...)

		if len(result) >= ef && cDist > h.distanceToQuery(farthest(result, query, h.vectors), query) {
			break
		}

		for _, nb := range h.neighbors[c][layer] {
			if visited[nb] {
				continue
			}
			visited[nb] = true
			candidates = append(candidates, nb)
			result = append(result, nb)
			if len(result) > ef {
				wi := farthestIndex(result, query, h.vectors)
				result = append(result[:wi], result[wi+1:]...)
			}
		}
	}

	sortByDistanceToQuery(result, query, h.vectors)
	return result
}

// insert adds one vector to the graph: descend greedily from the current
// entry point down to this node's own top layer, then at each layer from
// there down to 0, find nearby candidates and connect to the closest few
// (capped at m, or 2m at layer 0, pruning whichever existing connections of
// an over-full neighbor sit farthest away).
func (h *hnswGraph) insert(vector []float32) int {
	id := len(h.vectors)
	h.vectors = append(h.vectors, vector)
	h.neighbors = append(h.neighbors, map[int][]int{})
	level := h.randomLevel()
	h.levels = append(h.levels, level)

	if h.entryPoint == -1 {
		h.entryPoint = id
		h.maxLevel = level
		h.neighbors[id][0] = []int{}
		return id
	}

	curr := h.entryPoint
	for l := h.maxLevel; l > level; l-- {
		nearest := h.searchLayer(curr, vector, 1, l)
		if len(nearest) > 0 {
			curr = nearest[0]
		}
	}

	for l := min(level, h.maxLevel); l >= 0; l-- {
		candidates := h.searchLayer(curr, vector, h.efConstruction, l)
		maxNeighbors := h.m
		if l == 0 {
			maxNeighbors = h.m * 2
		}
		if len(candidates) > 0 {
			curr = candidates[0]
		}
		if len(candidates) > maxNeighbors {
			candidates = candidates[:maxNeighbors]
		}
		h.neighbors[id][l] = append([]int{}, candidates...)

		for _, nb := range candidates {
			h.neighbors[nb][l] = append(h.neighbors[nb][l], id)
			if len(h.neighbors[nb][l]) > maxNeighbors {
				sortByDistanceToVector(h.neighbors[nb][l], h.vectors[nb], h.vectors)
				h.neighbors[nb][l] = h.neighbors[nb][l][:maxNeighbors]
			}
		}
	}

	if level > h.maxLevel {
		h.entryPoint = id
		h.maxLevel = level
	}
	return id
}

// search answers a top-k query: descend layer by layer with a single-best
// greedy search down to layer 0 (same as insert's descent), then do one
// wider, ef-bounded search at layer 0 and keep the k closest.
func (h *hnswGraph) search(query []float32, k, ef int) []int {
	if h.entryPoint == -1 {
		return nil
	}
	curr := h.entryPoint
	for l := h.maxLevel; l > 0; l-- {
		nearest := h.searchLayer(curr, query, 1, l)
		if len(nearest) > 0 {
			curr = nearest[0]
		}
	}
	candidates := h.searchLayer(curr, query, ef, 0)
	if len(candidates) > k {
		candidates = candidates[:k]
	}
	return candidates
}

func nearestIndex(ids []int, query []float32, vectors [][]float32) int {
	best, bestDist := 0, euclideanDistance(vectors[ids[0]], query)
	for i := 1; i < len(ids); i++ {
		d := euclideanDistance(vectors[ids[i]], query)
		if d < bestDist {
			best, bestDist = i, d
		}
	}
	return best
}

func farthestIndex(ids []int, query []float32, vectors [][]float32) int {
	worst, worstDist := 0, euclideanDistance(vectors[ids[0]], query)
	for i := 1; i < len(ids); i++ {
		d := euclideanDistance(vectors[ids[i]], query)
		if d > worstDist {
			worst, worstDist = i, d
		}
	}
	return worst
}

func farthest(ids []int, query []float32, vectors [][]float32) int {
	return ids[farthestIndex(ids, query, vectors)]
}
