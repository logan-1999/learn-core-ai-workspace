import { useState } from 'react';

const W = 260;
const H = 200;
const SCALE = 16;
const CX = W / 2;
const CY = H / 2;

function toPx([x, y]: [number, number]) {
  return { x: CX + x * SCALE, y: CY - y * SCALE };
}

// Eight fixed, illustrative 2D points (not real embeddings) forming three
// visually obvious groups, so k-means' result is easy to eyeball against
// what you'd draw by hand.
const POINTS: [number, number][] = [
  [-6, 5],
  [-5, 6],
  [-7, 4],
  [5, -4],
  [6, -5],
  [4, -6],
  [6, 5],
  [7, 6],
];

const COLORS = ['#1e3a66', '#b3392c', '#2f855a', '#6b46c1'];

function dist(a: [number, number], b: [number, number]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

// Same deterministic-seeding, assign/recompute k-means as the backend's
// from-scratch implementation, just in 2D for a demo that's easy to draw.
function kMeans(points: [number, number][], k: number) {
  const n = points.length;
  const centroids: [number, number][] = [];
  for (let i = 0; i < k; i++) {
    const idx = k > 1 ? Math.round((i * (n - 1)) / (k - 1)) : 0;
    centroids.push(points[idx]);
  }
  const assignments = new Array(n).fill(0);
  for (let iter = 0; iter < 20; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist(points[i], centroids[c]);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (assignments[i] !== best) {
        assignments[i] = best;
        changed = true;
      }
    }
    for (let c = 0; c < k; c++) {
      const members = points.filter((_, i) => assignments[i] === c);
      if (members.length > 0) {
        centroids[c] = [
          members.reduce((s, p) => s + p[0], 0) / members.length,
          members.reduce((s, p) => s + p[1], 0) / members.length,
        ];
      }
    }
    if (!changed && iter > 0) break;
  }
  return { assignments, centroids };
}

export function ClusteringDemo() {
  const [k, setK] = useState(2);
  const { assignments, centroids } = kMeans(POINTS, k);

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          k<input type="range" min={1} max={4} value={k} onChange={(e) => setK(Number(e.target.value))} />
          <span>{k}</span>
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="learn-scatter-svg" role="img" aria-label="Eight points colored by their assigned cluster, with each cluster's centroid marked">
        {centroids.map((c, i) => {
          const p = toPx(c);
          return <circle key={`c${i}`} cx={p.x} cy={p.y} r={7} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth={2} />;
        })}
        {POINTS.map((pt, i) => {
          const p = toPx(pt);
          return <circle key={i} cx={p.x} cy={p.y} r={5} fill={COLORS[assignments[i] % COLORS.length]} />;
        })}
      </svg>
      <div className="learn-demo__stat">
        Rings mark each cluster's centroid. Try k=3 to match the three visually obvious groups, then k=1 or k=4 to see
        clusters get merged or needlessly split.
      </div>
    </div>
  );
}
