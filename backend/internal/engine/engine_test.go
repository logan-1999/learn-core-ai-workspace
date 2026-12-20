package engine

import (
	"context"
	"testing"
	"time"
)

func TestRestartReusesUpstreamAndRunsOnlyDescendants(t *testing.T) {
	flow := FlowSpec{Nodes: []NodeSpec{{ID: "input", Type: "echo", Config: map[string]any{"text": "cached"}}, {ID: "embed", Type: "pass"}, {ID: "stats", Type: "pass"}, {ID: "other", Type: "pass"}}, Edges: []Edge{{From: "input", To: "embed"}, {From: "embed", To: "stats"}, {From: "embed", To: "other"}}}
	previous, err := Execute(context.Background(), newTestRegistry(), flow, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	var started []string
	record, err := ExecuteFromCheckpoint(context.Background(), newTestRegistry(), flow, func(id string) { started = append(started, id) }, nil, time.Second, &Checkpoint{StartNodeID: "stats", Flow: flow, Results: previous.Nodes})
	if err != nil {
		t.Fatal(err)
	}
	if len(started) != 1 || started[0] != "stats" || record.PacingMS != 0 {
		t.Fatalf("unexpected execution: %v %+v", started, record)
	}
	if len(record.Nodes) != 3 || !record.Nodes[0].Reused || !record.Nodes[1].Reused || record.Nodes[2].Output["text"] != "cached" {
		t.Fatalf("cached inputs were not reused: %+v", record.Nodes)
	}
	changed := flow
	changed.Nodes = append([]NodeSpec(nil), flow.Nodes...)
	changed.Nodes[0].Config = map[string]any{"text": "changed"}
	if _, err := ExecuteFromCheckpoint(context.Background(), newTestRegistry(), changed, nil, nil, 0, &Checkpoint{StartNodeID: "stats", Flow: flow, Results: previous.Nodes}); err == nil {
		t.Fatal("changed upstream input must invalidate the checkpoint")
	}
	if _, err := ExecuteFromCheckpoint(context.Background(), newTestRegistry(), flow, nil, nil, 0, &Checkpoint{StartNodeID: "stats", Flow: flow}); err == nil {
		t.Fatal("missing upstream results must fail before running")
	}
}

func TestRestartPreservesSkippedDecisionBranches(t *testing.T) {
	flow := FlowSpec{Nodes: []NodeSpec{{ID: "decision", Type: "branch-a"}, {ID: "active", Type: "pass"}, {ID: "inactive", Type: "pass"}, {ID: "merge", Type: "pass"}}, Edges: []Edge{{From: "decision", To: "active", When: "a"}, {From: "decision", To: "inactive", When: "b"}, {From: "active", To: "merge"}, {From: "inactive", To: "merge"}}}
	previous, err := Execute(context.Background(), newTestRegistry(), flow, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	record, err := ExecuteFromCheckpoint(context.Background(), newTestRegistry(), flow, nil, nil, 0, &Checkpoint{StartNodeID: "merge", Flow: flow, Results: previous.Nodes})
	if err != nil {
		t.Fatal(err)
	}
	if !resultByID(record, "inactive").Skipped || resultByID(record, "merge").Skipped {
		t.Fatal("restart changed decision routing")
	}
}

func TestUserEmailFromContextRoundTrips(t *testing.T) {
	ctx := WithUserEmail(context.Background(), "user@example.com")
	if got := UserEmailFromContext(ctx); got != "user@example.com" {
		t.Errorf("got %q, want user@example.com", got)
	}
}

func TestUserEmailFromContextEmptyWhenUnset(t *testing.T) {
	if got := UserEmailFromContext(context.Background()); got != "" {
		t.Errorf("got %q, want empty string for a context with no user email set", got)
	}
}

func TestExecuteStepDelaySeparatesExecutedNodes(t *testing.T) {
	flow := FlowSpec{
		Nodes: []NodeSpec{{ID: "first", Type: "echo"}, {ID: "second", Type: "pass"}},
		Edges: []Edge{{From: "first", To: "second"}},
	}
	const delay = 30 * time.Millisecond
	var firstDone, secondStart time.Time
	record, err := ExecuteWithStepDelay(context.Background(), newTestRegistry(), flow,
		func(id string) {
			if id == "second" {
				secondStart = time.Now()
			}
		},
		func(result NodeResult) {
			if result.NodeID == "first" {
				firstDone = time.Now()
			}
		}, delay)
	if err != nil || len(record.Nodes) != 2 {
		t.Fatalf("record=%+v err=%v", record, err)
	}
	if secondStart.Sub(firstDone) < delay {
		t.Errorf("step gap %v, want at least %v", secondStart.Sub(firstDone), delay)
	}
	if record.TotalMS < delay.Milliseconds() {
		t.Errorf("total duration must include pacing: %d", record.TotalMS)
	}
	if record.StepDelayMS != delay.Milliseconds() || record.PacingMS < delay.Milliseconds() || record.PacingMS > record.TotalMS {
		t.Errorf("invalid pacing metadata: %+v", record)
	}
}

func TestExecuteStepDelayCanBeCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	flow := FlowSpec{Nodes: []NodeSpec{{ID: "first", Type: "echo"}, {ID: "second", Type: "echo"}}}
	started := time.Now()
	record, err := ExecuteWithStepDelay(ctx, newTestRegistry(), flow, nil, func(result NodeResult) {
		if result.NodeID == "first" {
			time.AfterFunc(10*time.Millisecond, cancel)
		}
	}, time.Second)
	if err != nil || len(record.Nodes) != 1 {
		t.Fatalf("record=%+v err=%v", record, err)
	}
	if time.Since(started) >= time.Second {
		t.Error("cancellation waited for the step delay")
	}
	if record.PacingMS <= 0 || record.PacingMS >= record.StepDelayMS || record.PacingMS > record.TotalMS {
		t.Errorf("canceled run must report only elapsed pacing: %+v", record)
	}
}

func TestExecuteStepDelayDoesNotWaitForSkippedNodes(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	flow := FlowSpec{
		Nodes: []NodeSpec{{ID: "first", Type: "branch-a"}, {ID: "skipped", Type: "pass"}},
		Edges: []Edge{{From: "first", To: "skipped", When: "b"}},
	}
	record, err := ExecuteWithStepDelay(ctx, newTestRegistry(), flow, nil, nil, time.Second)
	if err != nil || len(record.Nodes) != 2 || !record.Nodes[1].Skipped {
		t.Fatalf("record=%+v err=%v", record, err)
	}
	if ctx.Err() != nil {
		t.Error("unexpected wait before the first node, skipped node, or after completion")
	}
	if record.PacingMS != 0 {
		t.Errorf("skipped steps must not add pacing: %d", record.PacingMS)
	}
}

func TestExecuteWithoutPacingMetadata(t *testing.T) {
	flow := FlowSpec{Nodes: []NodeSpec{{ID: "first", Type: "echo"}, {ID: "second", Type: "echo"}}}
	record, err := Execute(context.Background(), newTestRegistry(), flow, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if record.StepDelayMS != 0 || record.PacingMS != 0 {
		t.Errorf("unpaced execution must not report a delay: %+v", record)
	}
}

// echoRunner emits its config verbatim, same as the real "input" node type,
// which is all these tests need to seed a flow's starting values.
type echoRunner struct{ config map[string]any }

func (echoRunner) Run(_ context.Context, _ Value, config map[string]any) (Value, error) {
	out := Value{}
	for k, v := range config {
		out[k] = v
	}
	return out, nil
}

// branchRunner always reports the same branch, standing in for a decision
// node without needing the real classifier logic in this package's tests.
type branchRunner struct{ branch string }

func (b branchRunner) Run(_ context.Context, input Value, _ map[string]any) (Value, error) {
	out := Value{"branch": b.branch}
	for k, v := range input {
		out[k] = v
	}
	return out, nil
}

// passRunner just returns its input unchanged, so a test can tell whether a
// node ran at all by checking its output came through.
type passRunner struct{}

func (passRunner) Run(_ context.Context, input Value, _ map[string]any) (Value, error) {
	return input, nil
}

func newTestRegistry() *Registry {
	reg := NewRegistry()
	reg.Register("echo", func() Runner { return echoRunner{} })
	reg.Register("branch-a", func() Runner { return branchRunner{branch: "a"} })
	reg.Register("pass", func() Runner { return passRunner{} })
	return reg
}

func resultByID(record *RunRecord, id string) *NodeResult {
	for i := range record.Nodes {
		if record.Nodes[i].NodeID == id {
			return &record.Nodes[i]
		}
	}
	return nil
}

func TestExecuteTakesMatchingBranchOnly(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "decision", Type: "branch-a"},
			{ID: "onA", Type: "pass"},
			{ID: "onB", Type: "pass"},
		},
		Edges: []Edge{
			{From: "decision", To: "onA", When: "a"},
			{From: "decision", To: "onB", When: "b"},
		},
	}

	record, err := Execute(context.Background(), reg, flow, nil, nil)
	if err != nil {
		t.Fatalf("Execute: %v", err)
	}

	onA := resultByID(record, "onA")
	if onA == nil || onA.Skipped {
		t.Fatalf("expected onA (matching branch) to run, got %+v", onA)
	}
	onB := resultByID(record, "onB")
	if onB == nil || !onB.Skipped {
		t.Fatalf("expected onB (non-matching branch) to be skipped, got %+v", onB)
	}
}

func TestExecuteCallsOnNodeStartBeforeOnNodeDoneForEveryRunNode(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "a", Type: "echo", Config: map[string]any{"x": 1}},
			{ID: "b", Type: "pass"},
		},
		Edges: []Edge{{From: "a", To: "b"}},
	}

	var events []string
	onStart := func(nodeID string) { events = append(events, "start:"+nodeID) }
	onDone := func(result NodeResult) { events = append(events, "done:"+result.NodeID) }

	if _, err := Execute(context.Background(), reg, flow, onStart, onDone); err != nil {
		t.Fatalf("Execute: %v", err)
	}

	want := []string{"start:a", "done:a", "start:b", "done:b"}
	if len(events) != len(want) {
		t.Fatalf("got events %v, want %v", events, want)
	}
	for i := range want {
		if events[i] != want[i] {
			t.Errorf("event %d: got %q, want %q (full sequence: %v)", i, events[i], want[i], events)
		}
	}
}

func TestExecuteNeverCallsOnNodeStartForASkippedNode(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "decision", Type: "branch-a"},
			{ID: "onB", Type: "pass"},
		},
		Edges: []Edge{{From: "decision", To: "onB", When: "b"}},
	}

	started := make(map[string]bool)
	onStart := func(nodeID string) { started[nodeID] = true }

	if _, err := Execute(context.Background(), reg, flow, onStart, nil); err != nil {
		t.Fatalf("Execute: %v", err)
	}
	if started["onB"] {
		t.Error("expected onNodeStart not to fire for a skipped node")
	}
}

func TestExecuteStopsStartingFurtherNodesOnceContextIsCanceled(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "a", Type: "echo"},
			{ID: "b", Type: "echo"},
			{ID: "c", Type: "echo"},
		},
		Edges: []Edge{{From: "a", To: "b"}, {From: "b", To: "c"}},
	}

	ctx, cancel := context.WithCancel(context.Background())
	onStart := func(nodeID string) {
		if nodeID == "a" {
			// Simulates the caller stopping the run (or the streaming
			// client disconnecting) right after the first node starts.
			cancel()
		}
	}

	record, err := Execute(ctx, reg, flow, onStart, nil)
	if err != nil {
		t.Fatalf("Execute: %v", err)
	}
	if len(record.Nodes) != 1 || record.Nodes[0].NodeID != "a" {
		t.Fatalf("expected only node a to have run before the stop took effect, got %+v", record.Nodes)
	}
}

func TestExecuteSkipPropagatesDownstream(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "decision", Type: "branch-a"},
			{ID: "onB", Type: "pass"},
			{ID: "afterB", Type: "pass"},
		},
		Edges: []Edge{
			{From: "decision", To: "onB", When: "b"},
			{From: "onB", To: "afterB"},
		},
	}

	record, err := Execute(context.Background(), reg, flow, nil, nil)
	if err != nil {
		t.Fatalf("Execute: %v", err)
	}

	afterB := resultByID(record, "afterB")
	if afterB == nil || !afterB.Skipped {
		t.Fatalf("expected afterB to be skipped because its only upstream (onB) was skipped, got %+v", afterB)
	}
}

func TestExecuteUnconditionalEdgeStillActivatesAfterOtherBranchSkipped(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{
			{ID: "decision", Type: "branch-a"},
			{ID: "onA", Type: "pass"},
			{ID: "onB", Type: "pass"},
			{ID: "join", Type: "pass"},
		},
		Edges: []Edge{
			{From: "decision", To: "onA", When: "a"},
			{From: "decision", To: "onB", When: "b"},
			{From: "onA", To: "join"},
			{From: "onB", To: "join"},
		},
	}

	record, err := Execute(context.Background(), reg, flow, nil, nil)
	if err != nil {
		t.Fatalf("Execute: %v", err)
	}

	join := resultByID(record, "join")
	if join == nil || join.Skipped {
		t.Fatalf("expected join to run (fed by the taken branch onA), got %+v", join)
	}
	branch, _ := join.Output["branch"].(string)
	if branch != "a" {
		t.Errorf("expected join's merged input to carry onA's output only, got branch=%q", branch)
	}
}

func TestExecuteNodeWithNoIncomingEdgesNeverSkipped(t *testing.T) {
	reg := newTestRegistry()
	flow := FlowSpec{
		Nodes: []NodeSpec{{ID: "root", Type: "echo", Config: map[string]any{"text": "hi"}}},
	}

	record, err := Execute(context.Background(), reg, flow, nil, nil)
	if err != nil {
		t.Fatalf("Execute: %v", err)
	}
	root := resultByID(record, "root")
	if root == nil || root.Skipped {
		t.Fatalf("root node with no incoming edges should never be skipped, got %+v", root)
	}
}
