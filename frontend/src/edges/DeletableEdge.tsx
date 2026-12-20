import { BaseEdge, EdgeLabelRenderer, getBezierPath, useReactFlow, type EdgeProps } from '@xyflow/react';
import { X } from 'lucide-react';
import './edges.css';

// The default bezier edge React Flow ships has no way to delete or re-route
// an edge except an undiscoverable "select it, then press Backspace"
// keyboard shortcut, which doesn't exist anywhere else in this app: every
// node already has a visible "X" button rather than relying on a shortcut.
// This gives an edge the same affordance (once selected), plus keeps
// rendering the branch label (Decision's markdown/python/default, Semantic
// Cache's hit/miss) the default edge already showed. Re-routing itself
// needs no code here: it's React Flow's own built-in drag-the-endpoint
// interaction, enabled by passing onReconnect to <ReactFlow>, not something
// this component implements.
export function DeletableEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  label,
  selected,
}: EdgeProps) {
  const { deleteElements } = useReactFlow();
  const [edgePath, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} markerEnd={markerEnd} />
      {(label || selected) && (
        <EdgeLabelRenderer>
          <div className="fb-edge-label-wrap" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}>
            {label && <span className="fb-edge-label">{label}</span>}
            {selected && (
              <button
                className="fb-edge-delete"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteElements({ edges: [{ id }] });
                }}
                title="Delete this connection"
              >
                <X size={9} />
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
