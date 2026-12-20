import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Wand2, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface HydeNodeData {
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function HydeNode({ data, selected }: NodeProps) {
  const d = data as HydeNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Wand2 size={9} />
          <span>HyDE</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
