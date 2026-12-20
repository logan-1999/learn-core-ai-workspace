import type { NodeProps } from '@xyflow/react';
import { StickyNote, X } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface NoteNodeData {
  title: string;
  description: string;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  [key: string]: unknown;
}

// A Note never joins the flow graph: no Handle of either kind, so nothing
// can ever be wired into or out of it, and handleRun filters this node type
// out of the spec sent to the backend entirely (see App.tsx). It exists
// purely to document a canvas in place: what this flow is trying to show,
// what's hard about it, how the nodes around it solve that, the same way a
// sticky note on a whiteboard explains the diagram next to it rather than
// being part of it.
export function NoteNode({ data, selected }: NodeProps) {
  const d = data as NoteNodeData;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node fb-node--note">
        <div className="fb-node__header">
          <StickyNote size={9} />
          <input
            className="fb-node__note-title nodrag"
            value={d.title ?? ''}
            placeholder="Title"
            onChange={(e) => d.onChange('title', e.target.value)}
          />
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete note">
            <X size={9} />
          </button>
        </div>
        <textarea
          className="fb-node__note-body nodrag"
          value={d.description ?? ''}
          placeholder="What is this flow trying to show? What's hard about it, and how do the nodes here solve that?"
          onChange={(e) => d.onChange('description', e.target.value)}
        />
      </div>
    </>
  );
}
