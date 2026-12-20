import { useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Sigma, BookOpen, X, AlertTriangle } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import './nodes.css';

export interface StatisticsNodeData {
  source?: string;
  statisticsSource?: string;
  vectorCount?: number;
  mean?: number;
  stdDev?: number;
  skewness?: number;
  distribution?: {
    counts: number[];
    min: number;
    max: number;
    mean: number;
    skewness: number;
  };
  output?: string;
  latencyMs?: number;
  error?: string;
  skipped?: boolean;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

export function StatisticsNode({ data, selected }: NodeProps) {
  const d = data as StatisticsNodeData;
  const [chart, setChart] = useState<'bell' | 'histogram'>('histogram');
  const distribution = !d.error && !d.skipped ? d.distribution : undefined;
  const mean = distribution?.mean ?? d.mean;
  const stdDev = d.stdDev;
  const hasBellCurve = !d.error && !d.skipped && typeof mean === 'number' && Number.isFinite(mean)
    && typeof stdDev === 'number' && Number.isFinite(stdDev) && stdDev > 0;
  const showBellCurve = hasBellCurve && (chart === 'bell' || !distribution);
  const bellPoints = showBellCurve ? Array.from({ length: 61 }, (_, index) => {
    const standardized = -3 + index / 10;
    return `${12 + index * 4.6},${122 - Math.exp(-0.5 * standardized ** 2) * 110}`;
  }).join(' ') : '';
  const skewness = !d.error && !d.skipped ? distribution?.skewness ?? d.skewness : undefined;
  const hasSkewness = typeof skewness === 'number' && Number.isFinite(skewness);
  const skewRange = hasSkewness ? Math.max(2, Math.ceil(Math.abs(skewness))) : 2;
  const skewX = hasSkewness ? 150 + (skewness / skewRange) * 126 : 150;
  const skewLabel = distribution && distribution.min === distribution.max ? 'No variation'
    : hasSkewness && skewness < -0.5 ? 'Left-skewed'
    : hasSkewness && skewness > 0.5 ? 'Right-skewed' : 'Approximately symmetric';
  const maxCount = distribution ? Math.max(...distribution.counts, 1) : 1;
  const meanX = distribution && distribution.max !== distribution.min
    ? 12 + ((distribution.mean - distribution.min) / (distribution.max - distribution.min)) * 276
    : 150;
  return (
    <>
      <NodeFrame selected={selected} />
      <div className={`fb-node${distribution || hasSkewness || hasBellCurve ? ' fb-node--statistics-result' : ''}`}>
        <Handle type="target" position={Position.Left} />
        <div className="fb-node__header">
          <Sigma size={9} />
          <span>Statistics</span>
          {typeof d.latencyMs === 'number' && <span className="fb-node__badge">{d.latencyMs}ms</span>}
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <label className="fb-node__inline-label nodrag">
          Source
          <select className="fb-node__select nodrag" aria-label="Statistics source" value={d.source ?? 'auto'} onChange={(event) => d.onChange('source', event.target.value)}>
            <option value="auto">Auto</option>
            <option value="input-text">Input text</option>
            <option value="document-chunks">Stored chunks</option>
            <option value="query">Query embedding</option>
            <option value="retrieved-chunks">Retrieved chunks</option>
          </select>
        </label>
        {d.skipped && <div className="fb-node__skipped">skipped, branch not taken</div>}
        {d.error && (
          <div className="fb-node__error">
            <AlertTriangle size={9} />
            {d.error}
          </div>
        )}
        {hasBellCurve && distribution && (
          <div className="fb-node__chart-tabs nodrag" role="group" aria-label="Statistics chart">
            <button type="button" aria-pressed={chart === 'bell'} onClick={() => setChart('bell')}>Bell curve</button>
            <button type="button" aria-pressed={chart === 'histogram'} onClick={() => setChart('histogram')}>Histogram</button>
          </div>
        )}
        {showBellCurve && (
          <figure className="fb-node__distribution">
            <figcaption>Bell curve <span>Normal reference</span></figcaption>
            <svg viewBox="0 0 300 150" role="img" aria-label={`Normal reference bell curve with mean ${mean.toFixed(4)} and standard deviation ${stdDev.toFixed(4)}`}>
              <polygon points={`12,122 ${bellPoints} 288,122`} fill="var(--accent-soft)" />
              <polyline points={bellPoints} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
              <line x1="12" x2="288" y1="122" y2="122" stroke="var(--border)" />
              <line x1="150" x2="150" y1="8" y2="122" stroke="var(--ink)" strokeDasharray="4 3" />
              <text x="12" y="140" textAnchor="start">{(mean - 3 * stdDev).toFixed(3)}</text>
              <text x="150" y="140" textAnchor="middle">{mean.toFixed(3)}</text>
              <text x="288" y="140" textAnchor="end">{(mean + 3 * stdDev).toFixed(3)}</text>
            </svg>
            <div className="fb-node__distribution-mean">Mean {mean.toFixed(4)} · Std dev {stdDev.toFixed(4)}</div>
          </figure>
        )}
        {distribution && !showBellCurve && (
          <figure className="fb-node__distribution">
            <figcaption>Embedding distribution <span>skew {distribution.skewness.toFixed(3)}</span></figcaption>
            <svg viewBox="0 0 300 150" role="img" aria-label={`Embedding histogram with mean ${distribution.mean.toFixed(4)} and skewness ${distribution.skewness.toFixed(3)}`}>
              {distribution.counts.map((count, index) => {
                const barWidth = 276 / distribution.counts.length;
                const height = (count / maxCount) * 110;
                return <rect key={index} x={12 + index * barWidth} y={122 - height} width={Math.max(1, barWidth - 2)} height={height} fill="var(--accent)">
                  <title>{count} dimensions</title>
                </rect>;
              })}
              <line x1="12" x2="288" y1="122" y2="122" stroke="var(--border)" />
              <line x1={meanX} x2={meanX} y1="8" y2="122" stroke="var(--ink)" strokeDasharray="4 3" />
              <text x="12" y="140" textAnchor="start">{distribution.min.toFixed(3)}</text>
              <text x="288" y="140" textAnchor="end">{distribution.max.toFixed(3)}</text>
            </svg>
            <div className="fb-node__distribution-mean">Mean {distribution.mean.toFixed(4)}</div>
          </figure>
        )}
        {hasSkewness && (
          <figure className="fb-node__distribution fb-node__skew-chart">
            <figcaption>Skewness <span>{skewness.toFixed(3)} · {skewLabel}</span></figcaption>
            <svg viewBox="0 0 300 64" role="img" aria-label={`Skewness ${skewness.toFixed(3)}: ${skewLabel}`}>
              <rect x="24" y="17" width="252" height="8" rx="4" fill="var(--surface-2)" />
              <rect x={150 - 63 / skewRange} y="17" width={126 / skewRange} height="8" rx="4" fill="var(--accent-soft)" />
              <line x1="150" x2="150" y1="12" y2="30" stroke="var(--ink-faint)" />
              <line x1="150" x2={skewX} y1="21" y2="21" stroke="var(--accent)" strokeWidth="3" />
              <circle cx={skewX} cy="21" r="5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
              <text x="24" y="44" textAnchor="start">-{skewRange}</text>
              <text x="150" y="44" textAnchor="middle">0</text>
              <text x="276" y="44" textAnchor="end">+{skewRange}</text>
              <text x="24" y="59" textAnchor="start">Left tail</text>
              <text x="276" y="59" textAnchor="end">Right tail</text>
            </svg>
          </figure>
        )}
        {d.output !== undefined && !d.error && !d.skipped && (
          <div className="fb-node__output nodrag nowheel" tabIndex={0} aria-label="Statistics results and interpretation">
            {d.output}
            <div className="fb-node__statistics-note">
              <p><strong>Graph:</strong> Each value is an embedding coordinate, not a document.
                {typeof d.vectorCount === 'number' && d.vectorCount > 1
                  ? ` Coordinates are pooled across ${d.vectorCount} vectors; this is not a per-dimension comparison between documents.`
                  : ' This distribution describes one embedding vector.'}
                {showBellCurve
                  ? ' The bell curve is a normal reference fitted to its mean and standard deviation, not the measured distribution. The dashed line marks the mean.'
                  : distribution
                    ? ' Histogram bars count coordinates in each value range; the dashed line marks the mean.'
                    : ' The skewness marker shows the direction and strength of asymmetry.'}
              </p>
              <p><strong>Output:</strong> Mean is the average; stdDev measures spread. Positive skew indicates a longer right tail, negative skew a longer left tail.
                {' '}Kurtosis is excess kurtosis: above zero indicates heavier tails than a normal distribution, below zero lighter tails. Dimensions is the vector length.
              </p>
              <p><strong>Workflow:</strong> {d.statisticsSource === 'document-chunks'
                ? 'These are the chunk vectors produced by Embed + Store in this run.'
                : d.statisticsSource === 'query'
                  ? 'This is the query vector already used by Vector Retriever.'
                  : d.statisticsSource === 'retrieved-chunks'
                    ? 'These are the stored chunk vectors selected by Vector Retriever.'
                    : 'This node embeds the incoming text to inspect its numeric shape.'}
                {d.statisticsSource && d.statisticsSource !== 'input-text' && ' Existing vectors are reused without another embedding call.'}
                {' '}Compare runs using the same embedding model to spot unusual shifts or near-constant vectors before investigating retrieval.
                {' '}These statistics do not measure semantic similarity, retrieval accuracy, or answer quality, and do not change ranking.
              </p>
            </div>
          </div>
        )}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
