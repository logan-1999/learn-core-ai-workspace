import { useMemo, useState } from 'react';

// A real, live BM25 computation (same k1/b constants and formula as the Go
// implementation), not fixed illustrative numbers: typing a query here
// recomputes actual scores against this fixed little corpus, the same way
// the node itself scores a query against whatever's been embedded.
const CORPUS = [
  'pgvector adds a native vector column and a cosine distance search operator to Postgres',
  'BM25 ranks documents by term frequency, weighted down for terms common across the whole corpus',
  'The HNSW index speeds up approximate nearest neighbor search in high dimensional spaces',
  'Our search endpoint accepts a query string and returns matching document titles',
  'Redis can cache repeated queries to cut latency on a second identical request',
  'The chunker splits long documents into overlapping windows before they are embedded',
];

const K1 = 1.5;
const B = 0.75;

function tokenize(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function bm25Scores(query: string): Array<{ doc: string; score: number }> {
  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) return CORPUS.map((doc) => ({ doc, score: 0 }));

  const docTerms = CORPUS.map(tokenize);
  const docLen = docTerms.map((t) => t.length);
  const avgdl = docLen.reduce((a, b) => a + b, 0) / CORPUS.length;
  const df = new Map<string, number>();
  docTerms.forEach((terms) => {
    new Set(terms).forEach((t) => df.set(t, (df.get(t) ?? 0) + 1));
  });
  const n = CORPUS.length;

  return CORPUS.map((doc, i) => {
    const tf = new Map<string, number>();
    docTerms[i].forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1));
    let score = 0;
    for (const qt of queryTerms) {
      const f = tf.get(qt) ?? 0;
      if (f === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log((n - docFreq + 0.5) / (docFreq + 0.5) + 1);
      score += (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * docLen[i]) / avgdl));
    }
    return { doc, score };
  });
}

export function SparseRetrieverDemo() {
  const [query, setQuery] = useState('vector search in Postgres');
  const scored = useMemo(() => bm25Scores(query), [query]);
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const maxScore = Math.max(...ranked.map((r) => r.score), 0.0001);

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label style={{ flex: 1 }}>
          query
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1, marginLeft: 8, font: 'inherit', padding: '3px 6px' }}
          />
        </label>
      </div>
      <div className="learn-bars">
        {ranked.map((r, i) => {
          const dropped = r.score <= 0;
          return (
            <div key={r.doc} className={`learn-bar-row${!dropped && i < 3 ? ' learn-bar-row--in' : ''}`}>
              <div className="learn-bar-row__label">{r.doc}</div>
              <div className="learn-bar-row__track">
                <div className="learn-bar-row__fill" style={{ width: `${(r.score / maxScore) * 100}%` }} />
              </div>
              <div className="learn-bar-row__dist">{dropped ? 'dropped' : r.score.toFixed(3)}</div>
            </div>
          );
        })}
      </div>
      <div className="learn-demo__stat">
        Scored by real term overlap, not meaning: try "Postgres BM25" vs. "a database that stores embeddings". The
        second means almost the same thing to a vector search, but shares no term with any doc here, so every score
        drops to 0 and the whole corpus gets dropped.
      </div>
    </div>
  );
}
