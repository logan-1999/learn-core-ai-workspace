import { useMemo, useState } from 'react';

// A fixed, illustrative word list (not live text): four words sharing
// substrings, with repeats so some pairs clearly occur more often than
// others, the same shape as the classic BPE paper's own worked example.
const SAMPLE_WORDS = [
  'low',
  'lower',
  'lowest',
  'low',
  'lower',
  'newest',
  'newest',
  'newest',
  'newest',
  'widest',
  'widest',
  'widest',
];

function toSymbols(word: string): string[] {
  return Array.from(word);
}

function applyMerge(syms: string[], a: string, b: string, merged: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < syms.length; i++) {
    if (i + 1 < syms.length && syms[i] === a && syms[i + 1] === b) {
      out.push(merged);
      i++;
      continue;
    }
    out.push(syms[i]);
  }
  return out;
}

interface Step {
  pair: [string, string] | null;
  merged: string | null;
  count: number | null;
  words: Record<string, string[]>;
}

// Trains BPE on the fixed sample, snapshotting the full per-word token
// state after every merge so the slider below can jump straight to any
// step instead of re-running the algorithm each time it moves. Mirrors the
// backend's trainBPE exactly: same tie-break rule, same stopping condition.
function trainSteps(maxMerges: number): Step[] {
  const freq: Record<string, number> = {};
  for (const w of SAMPLE_WORDS) freq[w] = (freq[w] ?? 0) + 1;

  const words: Record<string, string[]> = {};
  for (const w of Object.keys(freq)) words[w] = toSymbols(w);

  const steps: Step[] = [{ pair: null, merged: null, count: null, words: { ...words } }];

  for (let iter = 0; iter < maxMerges; iter++) {
    const counts = new Map<string, number>();
    for (const w of Object.keys(words)) {
      const syms = words[w];
      const f = freq[w];
      for (let j = 0; j + 1 < syms.length; j++) {
        const key = `${syms[j]}${syms[j + 1]}`;
        counts.set(key, (counts.get(key) ?? 0) + f);
      }
    }
    if (counts.size === 0) break;

    let bestKey = '';
    let bestCount = -1;
    for (const [key, count] of counts) {
      if (count > bestCount || (count === bestCount && key < bestKey)) {
        bestKey = key;
        bestCount = count;
      }
    }
    if (bestCount < 2) break;

    const [a, b] = bestKey.split('');
    const merged = a + b;
    for (const w of Object.keys(words)) {
      words[w] = applyMerge(words[w], a, b, merged);
    }
    steps.push({ pair: [a, b], merged, count: bestCount, words: { ...words } });
  }

  return steps;
}

export function TokenizerDemo() {
  const steps = useMemo(() => trainSteps(15), []);
  const [step, setStep] = useState(0);
  const current = steps[Math.min(step, steps.length - 1)];
  const uniqueWords = ['low', 'lower', 'lowest', 'newest', 'widest'];

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          merge step
          <input type="range" min={0} max={steps.length - 1} value={step} onChange={(e) => setStep(Number(e.target.value))} />
          <span>{step}</span>
        </label>
      </div>
      <div className="learn-demo__text">
        {uniqueWords.map((w) => (
          <div key={w}>
            <b>{w}</b>: {current.words[w].join(' · ')}
          </div>
        ))}
      </div>
      <div className="learn-demo__stat">
        {current.pair ? (
          <>
            Step {step}: merged (<b>{current.pair[0]}</b>, <b>{current.pair[1]}</b>) → <b>{current.merged}</b>, seen{' '}
            <b>{current.count}</b> times across the word list.
          </>
        ) : (
          'Step 0: no merges yet, every word is still individual characters.'
        )}
        <br />
        Training stopped after {steps.length - 1} merge{steps.length - 1 === 1 ? '' : 's'} here: the next most frequent pair
        occurs only once, which isn't worth merging.
      </div>
    </div>
  );
}
