import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Zap, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import { TagEditor } from './TagEditor';
import './nodes.css';

export type SemanticCacheMode = 'check' | 'store';

export interface SemanticCacheNodeData {
  mode: SemanticCacheMode;
  similarityThreshold: number;
  tags?: string;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  branch?: string;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

// Handle ids double as the branch label the engine matches against (see
// backend/internal/nodes/semantic_cache.go's Run), same convention
// DecisionNode uses: only relevant in check mode, since store mode never
// branches.
const BRANCHES = [
  { id: 'hit', label: 'hit', top: '40%' },
  { id: 'miss', label: 'miss', top: '70%' },
];

export function SemanticCacheNode({ data, selected }: NodeProps) {
  const d = data as SemanticCacheNodeData;
  const mode = d.mode ?? 'check';
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Zap size={9} />
          <span>Semantic Cache</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          mode
          <select className="fb-node__select nodrag" value={mode} onChange={(e) => d.onChange('mode', e.target.value)}>
            <option value="check">check (before LLM)</option>
            <option value="store">store (after LLM)</option>
          </select>
        </label>
        {mode === 'check' && (
          <label className="fb-node__inline-label">
            similarity cutoff
            <input
              className="fb-node__number nodrag"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={d.similarityThreshold ?? 0.92}
              onChange={(e) => d.onChange('similarityThreshold', Number(e.target.value))}
            />
          </label>
        )}
        <TagEditor label="tags (scope)" value={d.tags} onChange={(v) => d.onChange('tags', v)} />
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        {mode === 'check' ? (
          <div className="fb-node__branches">
            {BRANCHES.map((b) => (
              <div key={b.id} className={`fb-node__branch${d.branch === b.id ? ' fb-node__branch--active' : ''}`}>
                {b.label}
                <Handle type="source" position={Position.Right} id={b.id} style={{ top: b.top }} />
              </div>
            ))}
          </div>
        ) : (
          <Handle type="source" position={Position.Right} />
        )}
      </div>
    </>
  );
}
