// Package engine is Flowbench's flow executor: a small DAG of typed nodes,
// run in topological order, with per-node timing captured into a RunRecord.
package engine

import (
	"context"
	"fmt"
	"reflect"
	"time"
)

// Value is the data passed between nodes: a plain string-keyed bag, kept
// loose on purpose since every node type needs a different shape.
type Value map[string]any

type contextKey string

const userEmailKey contextKey = "userEmail"

// WithUserEmail attaches the identity of whoever asked for this flow to run
// to its context, so a node that touches shared storage (pgvector, so far)
// can scope what it reads or writes to that one user, without the Runner
// interface itself needing a dedicated parameter that almost no node type
// actually cares about. The HTTP handlers set this once, from the session,
// before calling Execute; UserEmailFromContext reads it back out.
func WithUserEmail(ctx context.Context, email string) context.Context {
	return context.WithValue(ctx, userEmailKey, email)
}

// UserEmailFromContext returns the email set by WithUserEmail, or "" if
// none was set (e.g. a test calling Execute directly).
func UserEmailFromContext(ctx context.Context) string {
	email, _ := ctx.Value(userEmailKey).(string)
	return email
}

// Runner is what a node type implements. Config is the node's static
// settings from the flow definition; input is merged from every incoming edge.
type Runner interface {
	Run(ctx context.Context, input Value, config map[string]any) (Value, error)
}

type NodeSpec struct {
	ID     string         `json:"id"`
	Type   string         `json:"type"`
	Config map[string]any `json:"config"`
}

// Edge connects two nodes. When is optional: empty means the edge is always
// active. A non-empty When only activates the edge if its source node's own
// output carries a matching "branch" value, which is how a decision node
// routes a flow down exactly one of several paths instead of all of them.
type Edge struct {
	From string `json:"from"`
	To   string `json:"to"`
	When string `json:"when,omitempty"`
}

type FlowSpec struct {
	Nodes []NodeSpec `json:"nodes"`
	Edges []Edge     `json:"edges"`
}

type NodeResult struct {
	Reused    bool   `json:"reused,omitempty"`
	NodeID    string `json:"nodeId"`
	Type      string `json:"type"`
	Output    Value  `json:"output,omitempty"`
	Error     string `json:"error,omitempty"`
	LatencyMS int64  `json:"latencyMs"`
	// Skipped is true when every incoming edge was inactive: the node sat on
	// a decision branch that wasn't taken, so it never ran at all. This is
	// different from Error, which means it ran and failed.
	Skipped bool `json:"skipped,omitempty"`
}

type RunRecord struct {
	RunID       string       `json:"runId,omitempty"`
	StartedAt   time.Time    `json:"startedAt"`
	TotalMS     int64        `json:"totalMs"`
	StepDelayMS int64        `json:"stepDelayMs"`
	PacingMS    int64        `json:"pacingMs"`
	Nodes       []NodeResult `json:"nodes"`
}

type Registry struct {
	factories map[string]func() Runner
}

func NewRegistry() *Registry {
	return &Registry{factories: map[string]func() Runner{}}
}

func (r *Registry) Register(nodeType string, factory func() Runner) {
	r.factories[nodeType] = factory
}

func (r *Registry) new(nodeType string) (Runner, error) {
	factory, ok := r.factories[nodeType]
	if !ok {
		return nil, fmt.Errorf("unknown node type %q", nodeType)
	}
	return factory(), nil
}

// OnNodeDone, if non-nil, is called once per node immediately after it
// finishes (run, errored, or skipped), in execution order, before the next
// node starts. This is what lets a caller stream real-time progress (e.g.
// over Server-Sent Events) instead of only learning about every node at
// once when the whole flow finishes.
type OnNodeDone func(NodeResult)

// OnNodeStart, if non-nil, is called once per node immediately before its
// Run begins — never for a skipped node, since those never run at all.
// Execute runs nodes one at a time in topological order, so exactly one
// node is ever "started but not yet done" at any moment; this is what lets
// a caller show a live "in progress" state for that one node, not just a
// completion flash once OnNodeDone fires for it.
type OnNodeStart func(nodeID string)

// Execute runs every node in the flow in topological order, feeding each
// node the merged output of its upstream nodes. It stops and returns an
// error if the graph has a cycle or references an unregistered node type;
// a single node's own runtime error is recorded on that node and execution
// continues, since one failed node shouldn't hide the rest of the run.
//
// A node whose every incoming edge is inactive is skipped rather than run:
// an edge is inactive if its source was itself skipped, or if the edge has
// a non-empty When that doesn't match its source's own output["branch"].
// This is what lets a decision node route a flow down exactly one path
// instead of running every downstream node unconditionally. Skip status
// propagates automatically, since a skipped node's own outgoing edges are
// in turn inactive for lacking any output to match against.
func Execute(ctx context.Context, reg *Registry, flow FlowSpec, onNodeStart OnNodeStart, onNodeDone OnNodeDone) (*RunRecord, error) {
	return ExecuteWithStepDelay(ctx, reg, flow, onNodeStart, onNodeDone, 0)
}

func ExecuteWithStepDelay(ctx context.Context, reg *Registry, flow FlowSpec, onNodeStart OnNodeStart, onNodeDone OnNodeDone, stepDelay time.Duration) (*RunRecord, error) {
	return ExecuteFromCheckpoint(ctx, reg, flow, onNodeStart, onNodeDone, stepDelay, nil)
}

type Checkpoint struct {
	StartNodeID string
	Flow        FlowSpec
	Results     []NodeResult
}

func ExecuteFromCheckpoint(ctx context.Context, reg *Registry, flow FlowSpec, onNodeStart OnNodeStart, onNodeDone OnNodeDone, stepDelay time.Duration, checkpoint *Checkpoint) (*RunRecord, error) {
	order, err := topoSort(flow)
	if err != nil {
		return nil, err
	}

	byID := make(map[string]NodeSpec, len(flow.Nodes))
	for _, n := range flow.Nodes {
		byID[n.ID] = n
	}

	incoming := make(map[string][]Edge)
	for _, e := range flow.Edges {
		incoming[e.To] = append(incoming[e.To], e)
	}
	reused := map[string]NodeResult{}
	runNodes := map[string]bool{}
	if checkpoint != nil {
		if _, ok := byID[checkpoint.StartNodeID]; !ok {
			return nil, fmt.Errorf("restart node no longer exists")
		}
		runNodes[checkpoint.StartNodeID] = true
		for _, id := range order {
			for _, edge := range incoming[id] {
				if runNodes[edge.From] {
					runNodes[id] = true
				}
			}
		}
		previousNodes := map[string]NodeSpec{}
		previousEdges := map[string][]Edge{}
		previousResults := map[string]NodeResult{}
		for _, node := range checkpoint.Flow.Nodes {
			previousNodes[node.ID] = node
		}
		for _, edge := range checkpoint.Flow.Edges {
			previousEdges[edge.To] = append(previousEdges[edge.To], edge)
		}
		for _, result := range checkpoint.Results {
			previousResults[result.NodeID] = result
		}
		var requireCached func(string) error
		requireCached = func(id string) error {
			if runNodes[id] {
				return nil
			}
			if _, exists := reused[id]; exists {
				return nil
			}
			if !reflect.DeepEqual(byID[id], previousNodes[id]) || !reflect.DeepEqual(incoming[id], previousEdges[id]) {
				return fmt.Errorf("upstream node %s changed; restart from that node or run the full flow", id)
			}
			result, exists := previousResults[id]
			if !exists || result.Error != "" {
				return fmt.Errorf("upstream node %s has no successful cached result; run it first", id)
			}
			for _, edge := range incoming[id] {
				if err := requireCached(edge.From); err != nil {
					return err
				}
			}
			result.Reused = true
			result.LatencyMS = 0
			reused[id] = result
			return nil
		}
		for _, id := range order {
			if runNodes[id] {
				for _, edge := range incoming[id] {
					if err := requireCached(edge.From); err != nil {
						return nil, err
					}
				}
			}
		}
	}

	outputs := make(map[string]Value, len(flow.Nodes))
	skipped := make(map[string]bool, len(flow.Nodes))
	record := &RunRecord{StartedAt: time.Now(), StepDelayMS: max(0, stepDelay.Milliseconds())}
	var pacing time.Duration
	hasExecuted := false

execution:
	for _, id := range order {
		if checkpoint != nil && !runNodes[id] {
			if result, ok := reused[id]; ok {
				outputs[id] = result.Output
				skipped[id] = result.Skipped
				record.Nodes = append(record.Nodes, result)
			}
			continue
		}
		// A canceled context (the caller stopped the run, or the streaming
		// client disconnected) stops the engine from starting any further
		// node. The node already in flight, if any, isn't force-killed here
		// — it was already handed this same ctx, so an implementation that
		// threads it into its own outbound calls (e.g. an HTTP request to
		// the configured LLM provider) stops promptly on its own; one that doesn't just
		// finishes, same as it would without a Stop button at all.
		if ctx.Err() != nil {
			break
		}

		spec := byID[id]
		edges := incoming[id]

		input := Value{}
		active := 0
		for _, e := range edges {
			if skipped[e.From] {
				continue
			}
			if e.When != "" {
				branch, _ := outputs[e.From]["branch"].(string)
				if branch != e.When {
					continue
				}
			}
			active++
			for k, v := range outputs[e.From] {
				input[k] = v
			}
		}

		if len(edges) > 0 && active == 0 {
			skipped[id] = true
			result := NodeResult{NodeID: id, Type: spec.Type, Skipped: true}
			record.Nodes = append(record.Nodes, result)
			if onNodeDone != nil {
				onNodeDone(result)
			}
			continue
		}

		if hasExecuted && stepDelay > 0 {
			pauseStarted := time.Now()
			timer := time.NewTimer(stepDelay)
			select {
			case <-ctx.Done():
				timer.Stop()
			case <-timer.C:
			}
			pacing += time.Since(pauseStarted)
			if ctx.Err() != nil {
				break execution
			}
		}
		hasExecuted = true
		runner, err := reg.new(spec.Type)
		if onNodeStart != nil {
			onNodeStart(id)
		}
		start := time.Now()
		var out Value
		var runErr error
		if err != nil {
			runErr = err
		} else {
			out, runErr = runner.Run(ctx, input, spec.Config)
		}
		latency := time.Since(start)

		result := NodeResult{NodeID: id, Type: spec.Type, LatencyMS: latency.Milliseconds()}
		if runErr != nil {
			result.Error = runErr.Error()
		} else {
			result.Output = out
			outputs[id] = out
		}
		record.Nodes = append(record.Nodes, result)
		if onNodeDone != nil {
			onNodeDone(result)
		}
	}

	record.TotalMS = time.Since(record.StartedAt).Milliseconds()
	record.PacingMS = pacing.Milliseconds()
	return record, nil
}

// topoSort returns node IDs in dependency order via Kahn's algorithm.
func topoSort(flow FlowSpec) ([]string, error) {
	inDegree := make(map[string]int, len(flow.Nodes))
	adj := make(map[string][]string)
	for _, n := range flow.Nodes {
		inDegree[n.ID] = 0
	}
	for _, e := range flow.Edges {
		adj[e.From] = append(adj[e.From], e.To)
		inDegree[e.To]++
	}

	var queue []string
	for _, n := range flow.Nodes {
		if inDegree[n.ID] == 0 {
			queue = append(queue, n.ID)
		}
	}

	var order []string
	for len(queue) > 0 {
		id := queue[0]
		queue = queue[1:]
		order = append(order, id)
		for _, next := range adj[id] {
			inDegree[next]--
			if inDegree[next] == 0 {
				queue = append(queue, next)
			}
		}
	}

	if len(order) != len(flow.Nodes) {
		return nil, fmt.Errorf("flow has a cycle or a dangling edge")
	}
	return order, nil
}
