import { Handle, Position, type NodeProps } from '@xyflow/react';
import { GitFork, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface QueryExpanderNodeData {
  variantCount: number;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function QueryExpanderNode({ data, selected }: NodeProps) {
  const d = data as QueryExpanderNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <GitFork size={9} />
          <span>Query Expander</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          variants
          <input
            className="fb-node__number nodrag"
            type="number"
            min={1}
            max={8}
            value={d.variantCount ?? 3}
            onChange={(e) => d.onChange('variantCount', Number(e.target.value))}
          />
        </label>
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
