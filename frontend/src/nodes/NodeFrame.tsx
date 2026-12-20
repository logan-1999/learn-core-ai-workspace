import { useContext } from 'react';
import { NodeResizer, NodeToolbar, Position, useNodeId, useReactFlow } from '@xyflow/react';
import { RotateCcw } from 'lucide-react';
import { RestartContext } from './RestartContext';

// Resizing the whole node (not an inner textarea's own native resize handle)
// sidesteps a real bug: a plain CSS `resize` on content inside a React Flow
// node fights with the node's own drag handling, since React Flow only knows
// to exclude its built-in drag-ignore elements (input/textarea/select/button),
// not an arbitrary resizable div. NodeResizer is wired into React Flow's own
// pointer handling, so dragging a corner resizes the node without moving it.
export function NodeFrame({ selected }: { selected?: boolean }) {
  const restart = useContext(RestartContext);
  const nodeId = useNodeId();
  const { getNode } = useReactFlow();
  return (
    <>
      {restart && nodeId && getNode(nodeId)?.type !== 'note' && (
        <NodeToolbar isVisible={selected} position={Position.Top}>
          <button type="button" className="fb-node__restart nodrag" disabled={!restart.enabled}
            title={restart.enabled ? 'Reuse cached upstream outputs and rerun this node and its descendants' : restart.disabledReason}
            onClick={() => restart.restart(nodeId)}>
            <RotateCcw size={13} /> Restart from this node
          </button>
        </NodeToolbar>
      )}
    <NodeResizer
      minWidth={150}
      minHeight={90}
      maxWidth={480}
      maxHeight={520}
      isVisible={selected}
      color="var(--accent)"
    />
    </>
  );
}
