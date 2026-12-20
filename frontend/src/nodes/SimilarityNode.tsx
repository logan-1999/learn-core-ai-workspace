import { Handle, Position, type NodeProps } from '@xyflow/react';
import { GitCompare, BookOpen, X, Pencil } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface SimilarityNodeData {
  compareTo: string;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function SimilarityNode({ data, selected }: NodeProps) {
  const d = data as SimilarityNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <GitCompare size={9} />
          <span>Similarity</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <div className="fb-node__field-wrap">
          <textarea
            className="fb-node__field nodrag"
            value={d.compareTo ?? ''}
            placeholder="Compare incoming text to…"
            onChange={(e) => d.onChange('compareTo', e.target.value)}
          />
          <Pencil size={9} className="fb-node__field-icon" />
        </div>
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
