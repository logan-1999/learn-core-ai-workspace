import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Waypoints, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface GraphRetrieverNodeData {
  hops: number;
  limit: number;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function GraphRetrieverNode({ data, selected }: NodeProps) {
  const d = data as GraphRetrieverNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Waypoints size={9} />
          <span>Graph Retriever</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          hops
          <input
            className="fb-node__number nodrag"
            type="number"
            min={1}
            max={3}
            value={d.hops ?? 1}
            onChange={(e) => d.onChange('hops', Number(e.target.value))}
          />
        </label>
        <label className="fb-node__inline-label">
          fact limit
          <input
            className="fb-node__number nodrag"
            type="number"
            min={1}
            max={50}
            value={d.limit ?? 10}
            onChange={(e) => d.onChange('limit', Number(e.target.value))}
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
