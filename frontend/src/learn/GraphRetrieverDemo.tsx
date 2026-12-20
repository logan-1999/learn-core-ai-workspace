import { useState } from 'react';

// A small fixed knowledge graph, illustrative rather than a live query: five
// facts, deliberately including one ("Horizon made by Northwind") that only
// becomes reachable from "Contoso" at 2 hops, not 1, since that's the exact
// shape of question a vector search alone struggles with: "Contoso" and
// "Horizon" never appear together in any one fact.
interface Fact {
  subject: string;
  relation: string;
  object: string;
}

const FACTS: Fact[] = [
  { subject: 'Northwind', relation: 'acquired', object: 'Contoso' },
  { subject: 'Contoso', relation: 'headquartered in', object: 'Munich' },
  { subject: 'Northwind', relation: 'headquartered in', object: 'Seattle' },
  { subject: 'Horizon', relation: 'made by', object: 'Northwind' },
  { subject: 'Horizon', relation: 'competes with', object: 'MetricStream' },
];

const START_ENTITY = 'Contoso';

// Breadth-first search over the fixed fact list, the same traversal
// graph.Store.Neighborhood runs in Cypher: start from one entity, follow
// every fact touching the current reachable set, one hop at a time.
function reachableWithin(hops: number): Set<string> {
  let frontier = new Set([START_ENTITY]);
  const reached = new Set(frontier);
  for (let hop = 0; hop < hops; hop++) {
    const next = new Set<string>();
    for (const fact of FACTS) {
      if (frontier.has(fact.subject) && !reached.has(fact.object)) next.add(fact.object);
      if (frontier.has(fact.object) && !reached.has(fact.subject)) next.add(fact.subject);
    }
    next.forEach((e) => reached.add(e));
    frontier = next;
  }
  return reached;
}

function factIsReachable(fact: Fact, reached: Set<string>): boolean {
  return reached.has(fact.subject) && reached.has(fact.object);
}

export function GraphRetrieverDemo() {
  const [hops, setHops] = useState(1);
  const reached = reachableWithin(hops);
  const included = FACTS.filter((f) => factIsReachable(f, reached));

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          hops from "{START_ENTITY}"
          <input type="range" min={1} max={3} value={hops} onChange={(e) => setHops(Number(e.target.value))} />
          <span>{hops}</span>
        </label>
      </div>
      <div className="learn-bars">
        {FACTS.map((f) => {
          const inReach = factIsReachable(f, reached);
          return (
            <div key={`${f.subject}-${f.relation}-${f.object}`} className={`learn-bar-row${inReach ? ' learn-bar-row--in' : ''}`}>
              <div className="learn-bar-row__label">
                {f.subject} {f.relation} {f.object}
              </div>
              <div className="learn-bar-row__track">
                <div className="learn-bar-row__fill" style={{ width: inReach ? '100%' : '0%' }} />
              </div>
              <div className="learn-bar-row__dist">{inReach ? 'in reach' : '—'}</div>
            </div>
          );
        })}
      </div>
      <div className="learn-demo__stat">
        {hops === 1 ? (
          <>
            At 1 hop, only the {included.length} fact(s) directly naming "{START_ENTITY}" are in reach. "Horizon made by
            Northwind" is invisible from here: "{START_ENTITY}" and "Horizon" never appear together in any single fact.
          </>
        ) : (
          <>
            At {hops} hops, {included.length} facts are in reach, including "Horizon made by Northwind", pulled in through
            "Northwind" (reachable at hop 1). A question like "what does the company that acquired {START_ENTITY} make?" is
            only answerable once that fact is in reach, no single fact states it on its own.
          </>
        )}
      </div>
    </div>
  );
}
