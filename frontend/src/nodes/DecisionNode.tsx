import { Handle, Position, type NodeProps } from '@xyflow/react';
import { GitBranch, BookOpen, X, AlertTriangle } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface DecisionNodeData {
  branch?: string;
  skipped?: boolean;
  latencyMs?: number;
  error?: string;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

// Handle ids double as the branch label the engine matches against (see
// backend/internal/nodes/decision.go's classifyContent). top is a percentage
// of the node's current height so the three handles stay evenly spaced as
// the node is resized, rather than fixed pixel offsets.
const BRANCHES = [
  { id: 'markdown', label: 'markdown', top: '38%' },
  { id: 'python', label: 'python', top: '62%' },
  { id: 'default', label: 'default (else)', top: '86%' },
];

export function DecisionNode({ data, selected }: NodeProps) {
  const d = data as DecisionNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <GitBranch size={9} />
          <span>Decision</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <div className="fb-node__branches">
          {BRANCHES.map((b) => (
            <div key={b.id} className={`fb-node__branch${d.branch === b.id ? ' fb-node__branch--active' : ''}`}>
              {b.label}
              <Handle type="source" position={Position.Right} id={b.id} style={{ top: b.top }} />
            </div>
          ))}
        </div>
        {d.skipped && <div className="fb-node__skipped">skipped, no input reached this node</div>}
        {d.error && (
          <div className="fb-node__error">
            <AlertTriangle size={9} />
            {d.error}
          </div>
        )}
      </div>
    </>
  );
}
