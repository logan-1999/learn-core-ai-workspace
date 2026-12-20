import { useEffect, useRef, useState } from 'react';
import { Clock, AlertCircle, ChevronUp, ChevronDown } from 'lucide-react';
import type { RunRecord } from './types';
import { JsonOutput } from './JsonOutput';
import './App.css';

interface RunPanelProps {
  record: RunRecord | null;
  error: string | null;
  selectedNodeId: string | null;
}

export function RunPanel({ record, error, selectedNodeId }: RunPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedNodeId) setExpanded(true);
  }, [selectedNodeId]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedNodeId]);

  if (!record && !error) {
    return (
      <div className="fb-results fb-results--empty">
        Run the flow to see per-node output, latency, and token usage here.
      </div>
    );
  }

  if (error) {
    return (
      <div className="fb-results fb-results--error">
        <AlertCircle size={14} />
        {error}
      </div>
    );
  }

  return (
    <div className="fb-results">
      <button className="fb-results__bar" onClick={() => setExpanded((v) => !v)}>
        <Clock size={13} />
        <span className="fb-results__summary">
          total <b>{record!.totalMs}ms</b> across {record!.nodes.length} node
          {record!.nodes.length === 1 ? '' : 's'}
          {record!.nodes.some((node) => node.reused) && (
            <span className="fb-results__timing">{record!.nodes.filter((node) => node.reused).length} upstream results reused; total covers this restart only.</span>
          )}
          {typeof record!.stepDelayMs === 'number' && record!.stepDelayMs > 0
            && typeof record!.pacingMs === 'number' && Number.isFinite(record!.pacingMs)
            && record!.pacingMs >= 0 && record!.pacingMs <= record!.totalMs && (
            <span className="fb-results__timing">
              {record!.stepDelayMs / 1000}s delay between executed steps.
              {' '}Effective completion time: <b>{record!.totalMs - record!.pacingMs}ms</b>
              {' '}(excludes {record!.pacingMs}ms of pauses).
            </span>
          )}
        </span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {expanded && (
        <div className="fb-results__nodes">
          {record!.nodes.map((n) => {
            const isActive = n.nodeId === selectedNodeId;
            return (
              <div
                key={n.nodeId}
                ref={isActive ? activeRef : undefined}
                className={`fb-results__node${isActive ? ' fb-results__node--active' : ''}`}
              >
                <div className="fb-results__node-meta">
                  <span className="fb-results__node-id" title={n.nodeId}>
                    {n.nodeId.slice(0, 8)}
                  </span>
                  <span className="fb-results__node-type">{n.type}</span>
                  <span className="fb-results__node-latency">{n.reused ? 'cached' : `${n.latencyMs}ms`}</span>
                </div>
                {n.error ? (
                  <div className="fb-results__node-error">{n.error}</div>
                ) : (
                  <JsonOutput key={record!.startedAt} value={n.output} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
