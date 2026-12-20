import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Merge, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import { TagEditor } from './TagEditor';
import './nodes.css';

export interface MultiQueryRetrieverNodeData {
  topK: number;
  tags?: string;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function MultiQueryRetrieverNode({ data, selected }: NodeProps) {
  const d = data as MultiQueryRetrieverNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Merge size={9} />
          <span>Multi-Query Retriever</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          top k
          <input
            className="fb-node__number nodrag"
            type="number"
            min={1}
            max={20}
            value={d.topK ?? 3}
            onChange={(e) => d.onChange('topK', Number(e.target.value))}
          />
        </label>
        <TagEditor label="tags (filter)" value={d.tags} onChange={(v) => d.onChange('tags', v)} />
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
