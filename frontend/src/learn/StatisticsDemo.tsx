import { useState } from 'react';

// Two fixed, illustrative 24-value samples standing in for a slice of a
// real 1536-dim embedding (same reasoning as EmbedderDemo): one roughly
// symmetric, one with a deliberate long positive tail, so skewness visibly
// swings from near 0 to clearly positive when you switch between them.
const SAMPLES: Record<string, number[]> = {
  symmetric: [
    0.42, -0.38, 0.07, -0.45, 0.51, -0.49, -0.04, 0.35, -0.41, 0.39, 0.58, -0.55, 0.14, -0.17, 0.46, -0.48, 0.02, 0.33,
    -0.35, 0.19, -0.21, -0.12, 0.37, -0.31,
  ],
  skewed: [
    -0.12, -0.08, -0.15, -0.05, -0.1, -0.07, -0.02, 0.05, 0.08, 0.1, 0.12, 0.15, 0.18, 0.22, 0.28, 0.35, 0.44, 0.55,
    0.68, 0.84, 1.02, 1.24, 1.5, 1.82,
  ],
};

// Same four-moments math as the backend's describe(), kept small and local
// rather than imported, since this demo's whole point is a fixed, frozen
// dataset rather than anything live.
function describe(values: number[]) {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const skewness = stdDev === 0 ? 0 : values.reduce((s, v) => s + (v - mean) ** 3, 0) / n / stdDev ** 3;
  const kurtosis = variance === 0 ? 0 : values.reduce((s, v) => s + (v - mean) ** 4, 0) / n / variance ** 2 - 3;
  return { mean, stdDev, skewness, kurtosis };
}

// A real frequency histogram of the actual sample (not an illustrative hand
// -drawn curve): this is what skewness and kurtosis are describing, made
// visible directly from the same 24 numbers the stats below are computed
// from, rather than only as formulas.
function histogram(values: number[], bins: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = (max - min) / bins || 1;
  const counts = new Array(bins).fill(0) as number[];
  for (const v of values) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - min) / width)));
    counts[idx]++;
  }
  return { counts, min, max, width };
}

const HIST_W = 280;
const HIST_H = 110;
const HIST_BINS = 8;

export function StatisticsDemo() {
  const [sample, setSample] = useState<'symmetric' | 'skewed'>('symmetric');
  const values = SAMPLES[sample];
  const stats = describe(values);
  const hist = histogram(values, HIST_BINS);
  const maxCount = Math.max(...hist.counts, 1);
  const barW = HIST_W / HIST_BINS;
  const meanX = ((stats.mean - hist.min) / (hist.max - hist.min || 1)) * HIST_W;

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          <select value={sample} onChange={(e) => setSample(e.target.value as 'symmetric' | 'skewed')}>
            <option value="symmetric">Symmetric sample</option>
            <option value="skewed">Skewed sample</option>
          </select>
        </label>
      </div>
      <div className="learn-vec">
        {values.map((v, i) => (
          <div key={i} className="learn-vec__bar" title={`dim ${i}: ${v.toFixed(2)}`}>
            <div className="learn-vec__half learn-vec__half--top">
              {v >= 0 && <div className="learn-vec__fill learn-vec__fill--pos" style={{ height: `${Math.min(v, 1) * 100}%` }} />}
            </div>
            <div className="learn-vec__half learn-vec__half--bottom">
              {v < 0 && <div className="learn-vec__fill learn-vec__fill--neg" style={{ height: `${Math.min(Math.abs(v), 1) * 100}%` }} />}
            </div>
          </div>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${HIST_W} ${HIST_H + 16}`}
        className="learn-scatter-svg"
        role="img"
        aria-label="Histogram of the sample's 24 values, with a dashed line marking the mean"
      >
        {hist.counts.map((c, i) => {
          const h = (c / maxCount) * (HIST_H - 10);
          return (
            <rect
              key={i}
              x={i * barW + 1}
              y={HIST_H - h}
              width={barW - 2}
              height={h}
              fill={stats.skewness > 0.3 ? '#b45309' : stats.skewness < -0.3 ? '#1e3a66' : '#2f855a'}
            />
          );
        })}
        <line x1={meanX} y1={0} x2={meanX} y2={HIST_H} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="3 2" />
        <text x={meanX} y={HIST_H + 13} fontSize="9" textAnchor="middle" fill="var(--ink-soft)">
          mean
        </text>
      </svg>

      <div className="learn-demo__stat">
        mean <b>{stats.mean.toFixed(3)}</b> · stdDev <b>{stats.stdDev.toFixed(3)}</b> · skewness{' '}
        <b>{stats.skewness.toFixed(3)}</b> · kurtosis <b>{stats.kurtosis.toFixed(3)}</b>
        <br />
        The symmetric sample's skewness sits near 0 and the histogram looks roughly balanced around the mean; the skewed
        one's long positive tail pulls skewness clearly positive, visible in the histogram as a cluster of bars to the
        left of the mean line and a thinning stretch of smaller bars to its right.
      </div>
    </div>
  );
}
