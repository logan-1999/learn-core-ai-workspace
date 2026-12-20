import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Scissors, BookOpen, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export type ChunkStrategy = 'fixed' | 'sentence' | 'recursive' | 'markdown' | 'python' | 'token' | 'semantic';

export interface ChunkerNodeData {
  strategy: ChunkStrategy;
  chunkSize: number;
  overlap: number;
  semanticThreshold: number;
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function ChunkerNode({ data, selected }: NodeProps) {
  const d = data as ChunkerNodeData;
  const strategy = d.strategy ?? 'fixed';
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Scissors size={9} />
          <span>Chunker</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label">
          strategy
          <select className="fb-node__select nodrag" value={strategy} onChange={(e) => d.onChange('strategy', e.target.value)}>
            <option value="fixed">fixed</option>
            <option value="sentence">sentence</option>
            <option value="recursive">recursive</option>
            <option value="markdown">markdown</option>
            <option value="python">python</option>
            <option value="token">token</option>
            <option value="semantic">semantic</option>
          </select>
        </label>
        <label className="fb-node__inline-label">
          chunk size {strategy === 'token' ? '(tokens)' : ''}
          <input
            className="fb-node__number nodrag"
            type="number"
            min={20}
            value={d.chunkSize ?? 500}
            onChange={(e) => d.onChange('chunkSize', Number(e.target.value))}
          />
        </label>
        {(strategy === 'fixed' || strategy === 'token') && (
          <label className="fb-node__inline-label">
            overlap {strategy === 'token' ? '(tokens)' : ''}
            <input
              className="fb-node__number nodrag"
              type="number"
              min={0}
              value={d.overlap ?? 50}
              onChange={(e) => d.onChange('overlap', Number(e.target.value))}
            />
          </label>
        )}
        {strategy === 'semantic' && (
          <label className="fb-node__inline-label">
            similarity cutoff
            <input
              className="fb-node__number nodrag"
              type="number"
              step={0.05}
              min={0}
              max={1}
              value={d.semanticThreshold ?? 0.75}
              onChange={(e) => d.onChange('semanticThreshold', Number(e.target.value))}
            />
          </label>
        )}
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && <div className="fb-node__error">{d.error}</div>}
        {d.output !== undefined && !d.error && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
