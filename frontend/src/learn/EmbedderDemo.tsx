// A real embedding has 1536 numbers. These 24 are illustrative values
// standing in for a slice of one, since 1536 bars can't fit (or mean
// anything visually) on screen.
const SAMPLE_VECTOR = [
  0.42, -0.18, 0.07, 0.63, -0.51, 0.29, -0.04, 0.35, -0.22, 0.11, 0.58, -0.39, 0.14, -0.07, 0.46, -0.28, 0.02, 0.33,
  -0.45, 0.19, 0.08, -0.12, 0.37, -0.31,
];

export function EmbedderDemo() {
  return (
    <div className="learn-demo">
      <div className="learn-vec">
        {SAMPLE_VECTOR.map((v, i) => (
          <div key={i} className="learn-vec__bar" title={`dim ${i}: ${v}`}>
            <div className="learn-vec__half learn-vec__half--top">
              {v >= 0 && <div className="learn-vec__fill learn-vec__fill--pos" style={{ height: `${v * 100}%` }} />}
            </div>
            <div className="learn-vec__half learn-vec__half--bottom">
              {v < 0 && <div className="learn-vec__fill learn-vec__fill--neg" style={{ height: `${Math.abs(v) * 100}%` }} />}
            </div>
          </div>
        ))}
        <div className="learn-vec__ellipsis">⋯ 1,512 more</div>
      </div>
      <div className="learn-demo__stat">
        1536 dims × 4 bytes (float32) = <b>6,144 bytes</b> per vector. A 50-chunk document costs ≈{' '}
        <b>300 KB</b> of vectors, before any index overhead.
      </div>
    </div>
  );
}
