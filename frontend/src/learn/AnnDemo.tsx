import { useState } from 'react';

const W = 260;
const H = 200;
const SCALE = 16;
const CX = W / 2;
const CY = H / 2;

function toPx([x, y]: [number, number]) {
  return { x: CX + x * SCALE, y: CY - y * SCALE };
}

function dist(a: [number, number], b: [number, number]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

// The same fixed, illustrative 2D layout as the Clustering demo: three
// visually obvious groups, pre-assigned to clusters here (no live k-means
// needed to make the point) plus a fixed query point sitting clearly inside
// one of them.
const CLUSTERS: [number, number][][] = [
  [
    [-6, 5],
    [-5, 6],
    [-7, 4],
  ],
  [
    [5, -4],
    [6, -5],
    [4, -6],
  ],
  [
    [6, 5],
    [7, 6],
  ],
];
const QUERY: [number, number] = [5.5, -4.5];
const COLORS = ['#1e3a66', '#b3392c', '#2f855a'];

function centroidOf(points: [number, number][]): [number, number] {
  return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
}

const CENTROIDS = CLUSTERS.map(centroidOf);

function nearestClusterTo(point: [number, number]) {
  let best = 0;
  let bestDist = Infinity;
  CENTROIDS.forEach((c, i) => {
    const d = dist(point, c);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

export function AnnDemo() {
  const [strategy, setStrategy] = useState<'brute' | 'ivf'>('brute');

  const probedCluster = nearestClusterTo(QUERY);
  const checked: { point: [number, number]; cluster: number }[] = [];
  CLUSTERS.forEach((pts, c) => {
    pts.forEach((p) => {
      if (strategy === 'brute' || c === probedCluster) checked.push({ point: p, cluster: c });
    });
  });
  const total = CLUSTERS.reduce((s, c) => s + c.length, 0);
  const nearest = checked.reduce((best, cur) => (dist(cur.point, QUERY) < dist(best.point, QUERY) ? cur : best), checked[0]);

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          <select value={strategy} onChange={(e) => setStrategy(e.target.value as 'brute' | 'ivf')}>
            <option value="brute">Brute force</option>
            <option value="ivf">IVF-Flat (1 cluster probed)</option>
          </select>
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="learn-scatter-svg" role="img" aria-label="Points grouped into clusters, with a query point and only the checked points shown solid">
        {CENTROIDS.map((c, i) => {
          const p = toPx(c);
          return <circle key={`c${i}`} cx={p.x} cy={p.y} r={7} fill="none" stroke={COLORS[i]} strokeWidth={strategy === 'ivf' && i === probedCluster ? 2.5 : 1} strokeDasharray={strategy === 'ivf' && i !== probedCluster ? '3 2' : undefined} opacity={strategy === 'ivf' && i !== probedCluster ? 0.35 : 1} />;
        })}
        {CLUSTERS.flatMap((pts, c) =>
          pts.map((pt, i) => {
            const p = toPx(pt);
            const isChecked = strategy === 'brute' || c === probedCluster;
            const isNearest = nearest && pt[0] === nearest.point[0] && pt[1] === nearest.point[1];
            return (
              <circle
                key={`${c}-${i}`}
                cx={p.x}
                cy={p.y}
                r={isNearest ? 6 : 5}
                fill={COLORS[c]}
                opacity={isChecked ? 1 : 0.25}
                stroke={isNearest ? '#000' : 'none'}
                strokeWidth={isNearest ? 1.5 : 0}
              />
            );
          }),
        )}
        {(() => {
          const q = toPx(QUERY);
          return <rect x={q.x - 4} y={q.y - 4} width={8} height={8} fill="none" stroke="var(--ink)" strokeWidth={2} />;
        })()}
      </svg>
      <div className="learn-demo__stat">
        Checked <b>{checked.length}</b> of {total} points (square = query, faded = skipped). Nearest found:{' '}
        <b>{dist(nearest.point, QUERY).toFixed(2)}</b> away. IVF-Flat only compares the query against one cluster's worth of
        points here instead of all {total} — a query sitting near a cluster boundary could pick the wrong cluster to probe
        and miss the true nearest neighbor entirely, which brute force can never do.
      </div>
    </div>
  );
}
