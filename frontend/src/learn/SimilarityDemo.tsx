import { useState } from 'react';

const W = 240;
const H = 240;
// Sliders go to ±8; scale so that fits inside the viewBox with margin to
// spare for the point label (8 * SCALE + margin must stay under W/2).
const SCALE = 12;
const CX = W / 2;
const CY = H / 2;

function toPx(x: number, y: number) {
  return { x: CX + x * SCALE, y: CY - y * SCALE };
}

export function SimilarityDemo() {
  // Defaults deliberately put B in the same direction as A, just farther
  // out. Cosine similarity reads 1.00 (identical direction) while
  // Euclidean/Manhattan are clearly nonzero. That contrast is the lesson.
  const [ax, setAx] = useState(4);
  const [ay, setAy] = useState(1);
  const [bx, setBx] = useState(8);
  const [by, setBy] = useState(2);

  const dot = ax * bx + ay * by;
  const na = Math.hypot(ax, ay);
  const nb = Math.hypot(bx, by);
  const cos = na && nb ? dot / (na * nb) : 0;
  const euclid = Math.hypot(ax - bx, ay - by);
  const manhattan = Math.abs(ax - bx) + Math.abs(ay - by);

  const pA = toPx(ax, ay);
  const pB = toPx(bx, by);
  const pO = toPx(0, 0);

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls learn-demo__controls--grid">
        <label>
          A x<input type="range" min={-8} max={8} step={0.5} value={ax} onChange={(e) => setAx(Number(e.target.value))} />
          <span>{ax}</span>
        </label>
        <label>
          A y<input type="range" min={-8} max={8} step={0.5} value={ay} onChange={(e) => setAy(Number(e.target.value))} />
          <span>{ay}</span>
        </label>
        <label>
          B x<input type="range" min={-8} max={8} step={0.5} value={bx} onChange={(e) => setBx(Number(e.target.value))} />
          <span>{bx}</span>
        </label>
        <label>
          B y<input type="range" min={-8} max={8} step={0.5} value={by} onChange={(e) => setBy(Number(e.target.value))} />
          <span>{by}</span>
        </label>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="learn-sim-svg" role="img" aria-label="Vectors A and B plotted from the origin, with their Euclidean and Manhattan paths">
        <defs>
          <marker id="simArrowA" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
            <polygon points="0,0 7,3.5 0,7" fill="#1e3a66" />
          </marker>
          <marker id="simArrowB" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
            <polygon points="0,0 7,3.5 0,7" fill="#7c3aed" />
          </marker>
        </defs>

        <line x1={0} y1={CY} x2={W} y2={CY} stroke="var(--border)" strokeWidth="1" />
        <line x1={CX} y1={0} x2={CX} y2={H} stroke="var(--border)" strokeWidth="1" />

        <path d={`M ${pA.x} ${pA.y} L ${pB.x} ${pA.y} L ${pB.x} ${pB.y}`} stroke="#b45309" strokeWidth="1.5" strokeDasharray="4 3" fill="none" />
        <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} stroke="#0f766e" strokeWidth="2" />

        <line x1={pO.x} y1={pO.y} x2={pA.x} y2={pA.y} stroke="#1e3a66" strokeWidth="2" markerEnd="url(#simArrowA)" />
        <line x1={pO.x} y1={pO.y} x2={pB.x} y2={pB.y} stroke="#7c3aed" strokeWidth="2" markerEnd="url(#simArrowB)" />

        <circle cx={pA.x} cy={pA.y} r="3" fill="#1e3a66" />
        <circle cx={pB.x} cy={pB.y} r="3" fill="#7c3aed" />
        <text x={pA.x + 7} y={pA.y - 6} fontSize="11" fill="#1e3a66" fontWeight="600">
          A
        </text>
        <text x={pB.x + 7} y={pB.y - 6} fontSize="11" fill="#7c3aed" fontWeight="600">
          B
        </text>
      </svg>

      <div className="learn-demo__stat">
        <span style={{ color: '#1e3a66', fontWeight: 600 }}>cosine similarity {cos.toFixed(2)}</span> (angle only, ignores
        length) · <span style={{ color: '#0f766e', fontWeight: 600 }}>euclidean {euclid.toFixed(2)}</span> (teal line) ·{' '}
        <span style={{ color: '#b45309', fontWeight: 600 }}>manhattan {manhattan.toFixed(2)}</span> (orange path)
        <br />
        Try scaling B away from the origin without changing its direction: cosine stays put, the other two don't.
      </div>
    </div>
  );
}
