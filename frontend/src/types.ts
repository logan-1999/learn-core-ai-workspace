export interface FlowNodeSpec {
  id: string;
  type: string;
  config: Record<string, unknown>;
}

export interface FlowEdgeSpec {
  from: string;
  to: string;
  // Only set for an edge leaving a decision node's labeled output handle;
  // the engine only activates it if the decision chose this exact branch.
  when?: string;
}

export interface FlowSpec {
  restartFrom?: string;
  previousRunId?: string;
  nodes: FlowNodeSpec[];
  edges: FlowEdgeSpec[];
}

export interface NodeResult {
  reused?: boolean;
  nodeId: string;
  type: string;
  output?: Record<string, unknown>;
  error?: string;
  latencyMs: number;
  // True when every incoming edge was inactive: the node sat on a decision
  // branch that wasn't taken, so it never ran at all.
  skipped?: boolean;
}

export interface RunRecord {
  runId?: string;
  startedAt: string;
  totalMs: number;
  stepDelayMs?: number;
  pacingMs?: number;
  nodes: NodeResult[];
}
