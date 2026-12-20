import { Handle, Position, type NodeProps } from '@xyflow/react';
import { MessageSquare, AlertTriangle, BookOpen, X, Pencil } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface ChatNodeData {
  system: string;
  maxTokens: number;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function ChatNode({ data, selected }: NodeProps) {
  const d = data as ChatNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node fb-node--chat">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <MessageSquare size={10} />
          <span>LLM Chat</span>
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
            value={d.system ?? ''}
            placeholder="System prompt (optional)…"
            onChange={(e) => d.onChange('system', e.target.value)}
          />
          <Pencil size={9} className="fb-node__field-icon" />
        </div>
        <label className="fb-node__inline-label">
          max tokens
          <input
            className="fb-node__number nodrag"
            type="number"
            min={1}
            value={d.maxTokens ?? 200}
            onChange={(e) => d.onChange('maxTokens', Number(e.target.value))}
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
