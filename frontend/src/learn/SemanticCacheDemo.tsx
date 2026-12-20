import { useState } from 'react';

// Illustrative, fixed similarity scores between a handful of incoming
// questions and the one question already sitting in the cache: not a live
// embedding call, same spirit as HybridRetrieverDemo's fixed candidate pool.
// Paraphrases score high without being identical strings; an unrelated
// question scores low, which is the whole point of matching by meaning
// rather than exact text.
interface Scenario {
  label: string;
  similarity: number;
}

const CACHED_QUESTION = 'What is the capital of France?';

const SCENARIOS: Scenario[] = [
  { label: 'What is the capital of France?', similarity: 1.0 },
  { label: "what's france's capital city", similarity: 0.95 },
  { label: 'Capital city of France, please', similarity: 0.89 },
  { label: 'What is the capital of Germany?', similarity: 0.74 },
  { label: 'How do I reset my password?', similarity: 0.18 },
];

export function SemanticCacheDemo() {
  const [scenarioIdx, setScenarioIdx] = useState(1);
  const [threshold, setThreshold] = useState(0.92);
  const scenario = SCENARIOS[scenarioIdx];
  const hit = scenario.similarity >= threshold;

  return (
    <div className="learn-demo">
      <div className="learn-demo__controls">
        <label>
          incoming question
          <select value={scenarioIdx} onChange={(e) => setScenarioIdx(Number(e.target.value))}>
            {SCENARIOS.map((s, i) => (
              <option key={s.label} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          similarity cutoff
          <input type="range" min={0.5} max={0.99} step={0.01} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
          <span>{threshold.toFixed(2)}</span>
        </label>
      </div>
      <div className="learn-bars">
        <div className="learn-bar-row learn-bar-row--in">
          <div className="learn-bar-row__label">cached: "{CACHED_QUESTION}"</div>
          <div className="learn-bar-row__track" style={{ position: 'relative' }}>
            <div className="learn-bar-row__fill" style={{ width: `${scenario.similarity * 100}%` }} />
            <div
              style={{
                position: 'absolute',
                left: `${threshold * 100}%`,
                top: 0,
                bottom: 0,
                width: 2,
                background: 'var(--warning)',
              }}
            />
          </div>
          <div className="learn-bar-row__dist">{scenario.similarity.toFixed(2)}</div>
        </div>
      </div>
      <div className="learn-demo__stat">
        {hit ? (
          <>
            <b>HIT</b>: similarity {scenario.similarity.toFixed(2)} clears the {threshold.toFixed(2)} cutoff (orange line), so the
            cached answer is returned straight away. The LLM is never called for this question.
          </>
        ) : (
          <>
            <b>MISS</b>: similarity {scenario.similarity.toFixed(2)} falls short of the {threshold.toFixed(2)} cutoff, so the flow
            continues to the LLM as normal, and a <b>store</b> node afterwards records the new answer for next time.
          </>
        )}{' '}
        Raising the cutoff makes the cache stricter (fewer, safer hits, more LLM calls); lowering it makes the cache looser (more
        hits, but a bigger risk of returning an answer to a question that wasn't quite the one asked).
      </div>
    </div>
  );
}
