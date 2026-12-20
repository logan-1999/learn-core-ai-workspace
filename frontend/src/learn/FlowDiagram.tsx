import './learn.css';

export interface FlowDiagramSpec {
  // Node(s) that typically feed this one, left to right / top to bottom.
  // Omit (or leave empty) for a node that never has anything upstream.
  before?: string[];
  // This node's own label, drawn highlighted in the middle.
  current: string;
  // Node(s) this one typically feeds. Omit for a dead end (nothing needs
  // to consume this node's output within the same flow).
  after?: string[];
}

// A small box-and-arrow diagram answering, at a glance, the same question
// a "Where it fits" section answers in words: what feeds this node, and
// what it feeds. Multiple boxes on one side mean several different things
// can occupy that spot (not that they all happen in the same flow at once).
export function FlowDiagram({ before = [], current, after = [] }: FlowDiagramSpec) {
  return (
    <div className="flow-diagram">
      {before.length > 0 && (
        <>
          <div className="flow-diagram__column">
            {before.map((label) => (
              <div key={label} className="flow-diagram__box flow-diagram__box--context">
                {label}
              </div>
            ))}
          </div>
          <div className="flow-diagram__arrow">→</div>
        </>
      )}
      <div className="flow-diagram__box flow-diagram__box--current">{current}</div>
      {after.length > 0 && (
        <>
          <div className="flow-diagram__arrow">→</div>
          <div className="flow-diagram__column">
            {after.map((label) => (
              <div key={label} className="flow-diagram__box flow-diagram__box--context">
                {label}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
