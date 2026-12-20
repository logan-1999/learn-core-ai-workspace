import { useState } from 'react';

// Fixed, illustrative distances from a centroid (not live embeddings): five
// closely-related items and one clear outlier, so the threshold slider has
// something obvious to catch.
const ITEMS = [
  { label: 'A puppy is a baby dog.', distance: 0.42 },
  { label: 'A kitten is a baby cat.', distance: 0.46 },
  { label: 'A foal is a baby horse.', distance: 0.51 },
  { label: 'A calf is a baby cow.', distance: 0.44 },
  { label: 'A chick is a baby chicken.', distance: 0.48 },
  { label: 'Quantum entanglement defies classical intuition.', distance: 2.1 },
];

function zScores(distances: number[]) {
  const mean = distances.reduce((s, d) => s + d, 0) / distances.length;
  const variance = distances.reduce((s, d) => s + (d - mean) ** 2, 0) / distances.length;
  const stdDev = Math.sqrt(variance);
  return distances.map((d) => (stdDev === 0 ? 0 : (d - mean) / stdDev));
}

export function OutlierDemo() {
  const [threshold, setThreshold] = useState(1.5);
  const distances = ITEMS.map((it) => it.distance);
  const scores = zScores(distances);
  const maxDist = Math.max(...distances);

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          z-score threshold
          <input type="range" min={0.5} max={3} step={0.1} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
          <span>{threshold.toFixed(1)}</span>
        </label>
      </div>
      <div className="learn-bars">
        {ITEMS.map((it, i) => {
          const flagged = Math.abs(scores[i]) > threshold;
          return (
            <div key={i} className={`learn-bar-row learn-bar-row--in${flagged ? ' learn-bar-row--flagged' : ''}`}>
              <div className="learn-bar-row__label">{it.label}</div>
              <div className="learn-bar-row__track">
                <div className="learn-bar-row__fill" style={{ width: `${(it.distance / maxDist) * 100}%` }} />
              </div>
              <div className="learn-bar-row__dist">z={scores[i].toFixed(2)}</div>
            </div>
          );
        })}
      </div>
      <div className="learn-demo__stat">
        Flagged when |z| exceeds the threshold. Lower the threshold and even mildly-different lines start getting caught;
        raise it and only the extreme one stays flagged.
      </div>
    </div>
  );
}
