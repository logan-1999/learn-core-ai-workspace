import { Handle, Position, type NodeProps } from '@xyflow/react';
import { ScatterChart, BookOpen, X, AlertTriangle } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface OutlierNodeData {
  threshold: number;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function OutlierNode({ data, selected }: NodeProps) {
  const d = data as OutlierNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <ScatterChart size={9} />
          <span>Outlier Detector</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          z-score threshold
          <input
            className="fb-node__number nodrag"
            type="number"
            step={0.1}
            min={0.1}
            value={d.threshold ?? 1.5}
            onChange={(e) => d.onChange('threshold', Number(e.target.value))}
          />
        </label>
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && (
          <div className="fb-node__error">
            <AlertTriangle size={9} />
            {d.error}
          </div>
        )}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
