import { useMemo, useState } from 'react';
import { computeChunks, chunkBySentence, chunkRecursive, chunkMarkdown, chunkPython, type ChunkStrategy } from './chunk';

const SAMPLE_TEXT =
  'Retrieval-augmented generation lets a model answer using documents it was never trained on. The system finds relevant passages first.\n\nChunking strategy matters here. A fixed-size window can cut a sentence in half. A sentence-aware splitter never does that.';

const MARKDOWN_SAMPLE =
  '# RAG Pipeline\n\nShort intro paragraph before any heading.\n\n## Chunking\n\nSplits a document into pieces small enough to embed well, before anything gets stored.\n\n## Retrieval\n\nEmbeds the query and finds the nearest chunks by cosine distance in pgvector.\n\n### Reranking\n\nAn optional extra pass that re-scores the top matches for relevance.';

const PYTHON_SAMPLE =
  'import os\n\n\ndef load_document(path):\n    with open(path) as f:\n        return f.read()\n\n\ndef chunk_text(text, size):\n    return [text[i:i + size] for i in range(0, len(text), size)]\n\n\nclass Retriever:\n    def __init__(self, store):\n        self.store = store\n\n    def search(self, query):\n        return self.store.nearest(query)';

const CHUNK_COLORS = ['#1e3a66', '#0f766e', '#b45309', '#7c3aed'];

export function ChunkerDemo() {
  const [strategy, setStrategy] = useState<ChunkStrategy>('fixed');
  const [size, setSize] = useState(90);
  const [overlap, setOverlap] = useState(20);

  const fixedRanges = useMemo(
    () => (strategy === 'fixed' ? computeChunks(SAMPLE_TEXT, size, Math.min(overlap, size - 1)) : []),
    [strategy, size, overlap],
  );

  const coverage = useMemo(() => {
    const arr: number[][] = Array.from({ length: SAMPLE_TEXT.length }, () => []);
    fixedRanges.forEach((c) => {
      for (let i = c.start; i < c.end; i++) arr[i].push(c.index);
    });
    return arr;
  }, [fixedRanges]);

  const discreteChunks = useMemo(() => {
    if (strategy === 'sentence') return chunkBySentence(SAMPLE_TEXT, size);
    if (strategy === 'recursive') return chunkRecursive(SAMPLE_TEXT, size);
    if (strategy === 'markdown') return chunkMarkdown(MARKDOWN_SAMPLE, size);
    if (strategy === 'python') return chunkPython(PYTHON_SAMPLE, size);
    return [];
  }, [strategy, size]);

  const step = Math.max(1, size - overlap);
  const count = strategy === 'fixed' ? fixedRanges.length : discreteChunks.length;

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          strategy
          <select value={strategy} onChange={(e) => setStrategy(e.target.value as ChunkStrategy)}>
            <option value="fixed">fixed</option>
            <option value="sentence">sentence</option>
            <option value="recursive">recursive</option>
            <option value="markdown">markdown</option>
            <option value="python">python</option>
          </select>
        </label>
        <label>
          {strategy === 'fixed' ? 'chunk size' : 'max size'}
          <input type="range" min={30} max={200} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          <span>{size}</span>
        </label>
        {strategy === 'fixed' && (
          <label>
            overlap
            <input
              type="range"
              min={0}
              max={Math.max(0, size - 10)}
              value={Math.min(overlap, size - 10)}
              onChange={(e) => setOverlap(Number(e.target.value))}
            />
            <span>{overlap}</span>
          </label>
        )}
      </div>

      {strategy === 'fixed' ? (
        <div className="learn-demo__text">
          {SAMPLE_TEXT.split('').map((ch, i) => {
            const covers = coverage[i];
            const primary = covers[0] ?? 0;
            const isOverlap = covers.length > 1;
            return (
              <span
                key={i}
                style={{
                  background: `${CHUNK_COLORS[primary % CHUNK_COLORS.length]}${isOverlap ? '66' : '26'}`,
                  boxShadow: isOverlap ? `inset 0 -2px 0 ${CHUNK_COLORS[primary % CHUNK_COLORS.length]}` : 'none',
                }}
              >
                {ch === '\n' ? ' ¶ ' : ch}
              </span>
            );
          })}
        </div>
      ) : (
        <div className="learn-chunk-list">
          {discreteChunks.map((c, i) => (
            <div key={i} className="learn-chunk-card" style={{ borderLeftColor: CHUNK_COLORS[i % CHUNK_COLORS.length] }}>
              <div className="learn-chunk-card__label">chunk {i + 1}</div>
              {c}
            </div>
          ))}
        </div>
      )}

      <div className="learn-demo__stat">
        <b>{count}</b> chunk{count === 1 ? '' : 's'}
        {strategy === 'fixed' && (
          <>
            {' '}
            · step = size − overlap = <b>{step}</b> chars · darker underline = counted in two chunks
          </>
        )}
        {strategy === 'sentence' && ' · never cuts mid-sentence, but ignores paragraph breaks (¶ above)'}
        {strategy === 'recursive' && ' · a paragraph that fits stays whole; only an oversized one gets split by sentence'}
        {strategy === 'markdown' && ' · cuts on ## / ### headers first, so a heading stays attached to its section'}
        {strategy === 'python' && ' · cuts on class / def boundaries first, so a signature stays attached to its body'}
      </div>
    </div>
  );
}
