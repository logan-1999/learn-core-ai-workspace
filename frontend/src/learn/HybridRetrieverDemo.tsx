import { useState } from 'react';

// Illustrative, fixed ranks from two independent searches over the same
// candidate pool (not a live query): some candidates rank well on both
// sides, some only show up on one, matching the real cases Hybrid Retriever
// is built to handle. undefined means "that method didn't surface this
// candidate at all," not "ranked last."
interface Candidate {
  label: string;
  vectorRank?: number;
  keywordRank?: number;
}

const CANDIDATES: Candidate[] = [
  { label: 'pgvector adds a native vector column and a cosine-distance search operator to Postgres…', vectorRank: 1, keywordRank: 1 },
  { label: 'The HNSW index speeds up approximate nearest-neighbor search in high dimensions…', vectorRank: 2, keywordRank: 5 },
  { label: 'Our search endpoint accepts a query string and returns matching document titles…', vectorRank: 6, keywordRank: 2 },
  { label: 'Embeddings place semantically similar text close together in vector space…', vectorRank: 3, keywordRank: undefined },
  { label: 'BM25 ranks documents by term frequency, weighted by how rare each term is…', vectorRank: undefined, keywordRank: 3 },
  { label: 'Redis can cache repeated queries to cut latency…', vectorRank: 5, keywordRank: 4 },
];

function rrfScore(rank: number | undefined, k: number): number {
  return rank ? 1 / (k + rank) : 0;
}

export function HybridRetrieverDemo() {
  const [k, setK] = useState(60);
  const fused = CANDIDATES.map((c) => ({ ...c, score: rrfScore(c.vectorRank, k) + rrfScore(c.keywordRank, k) })).sort(
    (a, b) => b.score - a.score,
  );
  const maxScore = fused[0].score;

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          RRF k
          <input type="range" min={1} max={100} value={k} onChange={(e) => setK(Number(e.target.value))} />
          <span>{k}</span>
        </label>
      </div>
      <div className="learn-bars">
        {fused.map((c, i) => {
          const vr = c.vectorRank ? `vec #${c.vectorRank}` : 'vec —';
          const kr = c.keywordRank ? `kw #${c.keywordRank}` : 'kw —';
          return (
            <div key={c.label} className={`learn-bar-row${i < 3 ? ' learn-bar-row--in' : ''}`}>
              <div className="learn-bar-row__label">
                [{vr} · {kr}] {c.label}
              </div>
              <div className="learn-bar-row__track">
                <div className="learn-bar-row__fill" style={{ width: `${(c.score / maxScore) * 100}%` }} />
              </div>
              <div className="learn-bar-row__dist">{c.score.toFixed(4)}</div>
            </div>
          );
        })}
      </div>
      <div className="learn-demo__stat">
        Row 3 ("our search endpoint…") ranks 6th by vector similarity alone, but climbs into the top 3 once its strong
        keyword rank (#2) is fused in — exactly the case a vector-only Retriever would miss. Lowering <b>k</b> sharpens
        the gap between rank 1 and rank 2 within each method; raising it flattens the fused scores toward each other, since
        every rank's contribution converges to roughly <b>1/k</b>.
      </div>
    </div>
  );
}
