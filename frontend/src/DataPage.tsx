import { useEffect, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Controls, Background, Handle, MarkerType, Position, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { RefreshCw, ListFilter } from 'lucide-react';
import { visualizeMyVectors, visualizeMyGraph, runScopedQuery, type VisualizationPoint, type GraphTriple, type SqlQueryResult } from './api';
import { graphNeighborhood } from './graph';
import './DataPage.css';

// A fixed, repeating palette rather than generated colors: a handful of
// documents stay visually distinct, and the same document always gets the
// same color across a session since it's assigned by first-seen order.
const PALETTE = ['#1e3a66', '#b3392c', '#b5651d', '#2f855a', '#6b46c1', '#0e7490', '#be185d', '#78716c', '#a16207', '#4338ca'];

function colorScale(documentIds: string[]): Map<string, string> {
  const scale = new Map<string, string>();
  for (const id of documentIds) {
    if (!scale.has(id)) {
      scale.set(id, PALETTE[scale.size % PALETTE.length]);
    }
  }
  return scale;
}

const PLOT_WIDTH = 760;
const PLOT_HEIGHT = 380;
const PADDING = 30;
const GRAPH_WIDTH = 760;
const GRAPH_HEIGHT = 380;
const GRAPH_CENTER = { x: GRAPH_WIDTH / 2, y: GRAPH_HEIGHT / 2 };
const GRAPH_DOT_SIZE = 16;

function EntityNode({ data }: NodeProps) {
  const entity = data as { label: string; selected: boolean };
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <div className="data-page__entity-node">
        <span className={`data-page__entity-dot${entity.selected ? ' data-page__entity-dot--selected' : ''}`} />
        <span className="data-page__entity-label">{entity.label}</span>
      </div>
      <Handle type="source" position={Position.Right} />
    </>
  );
}

const graphNodeTypes = { entity: EntityNode };

// A plain circular layout, not a force-directed one: every entity gets an
// equally-spaced spot around a circle, by first-seen order. No physics
// simulation needed for a graph this size, and a fixed, deterministic
// layout means the same data always draws the same picture.
function circleLayout(nodes: string[]): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const radius = nodes.length <= 1
    ? 0
    : Math.min(110, Math.max(80, nodes.length * 18));
  nodes.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / nodes.length - Math.PI / 2;
    positions.set(n, {
      x: GRAPH_CENTER.x + radius * Math.cos(angle),
      y: GRAPH_CENTER.y + radius * Math.sin(angle),
    });
  });
  return positions;
}

const DEFAULT_QUERY = 'SELECT * FROM chunks';

// A full-page sibling of the flow canvas (swapped in by the header's
// Visualize/Canvas toggle), not a cramped modal: there's real room here for
// both a 2D map of every stored embedding and the literal rows behind it,
// side by side with the flow-building work instead of blocking it.
export function DataPage() {
  const [points, setPoints] = useState<VisualizationPoint[] | null>(null);
  const [plotError, setPlotError] = useState<string | null>(null);

  const [graphNodes, setGraphNodes] = useState<string[] | null>(null);
  const [graphEdges, setGraphEdges] = useState<GraphTriple[]>([]);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [graphLoading, setGraphLoading] = useState(true);
  const [selectedEntities, setSelectedEntities] = useState<string[]>([]);
  const [manualGraphPositions, setManualGraphPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [entitySearch, setEntitySearch] = useState('');
  const [depth, setDepth] = useState(1);
  const graphRequest = useRef(0);

  const refreshGraph = async () => {
    const request = ++graphRequest.current;
    setGraphLoading(true);
    setGraphError(null);
    try {
      const graph = await visualizeMyGraph();
      if (request !== graphRequest.current) return;
      const entities = [...new Set([...graph.nodes, ...graph.edges.flatMap((edge) => [edge.subject, edge.object])])];
      setGraphNodes(entities);
      setGraphEdges(graph.edges);
      setSelectedEntities((current) => current.filter((entity) => entities.includes(entity)));
      setManualGraphPositions((current) => Object.fromEntries(Object.entries(current).filter(([entity]) => entities.includes(entity))));
    } catch (error) {
      if (request === graphRequest.current) setGraphError(error instanceof Error ? error.message : String(error));
    } finally {
      if (request === graphRequest.current) setGraphLoading(false);
    }
  };

  const [result, setResult] = useState<SqlQueryResult | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);

  const runQuery = (q: string) => {
    setQueryLoading(true);
    setQueryError(null);
    runScopedQuery(q)
      .then(setResult)
      .catch((e) => {
        setResult(null);
        setQueryError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setQueryLoading(false));
  };

  useEffect(() => {
    const requestRef = graphRequest;
    visualizeMyVectors()
      .then((res) => setPoints(res.points))
      .catch((e) => setPlotError(e instanceof Error ? e.message : String(e)));
    void refreshGraph();
    // Runs once on mount; fetches whatever's already stored, not something
    // that depends on component props. Raw rows are fetched on demand via
    // the "Get raw rows" button instead, not eagerly here.
    return () => { requestRef.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const colors = points ? colorScale(points.map((p) => p.documentId)) : new Map<string, string>();
  const xs = points?.map((p) => p.x) ?? [];
  const ys = points?.map((p) => p.y) ?? [];
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 1;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 1;
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const plotX = (x: number) => PADDING + ((x - minX) / spanX) * (PLOT_WIDTH - 2 * PADDING);
  const plotY = (y: number) => PADDING + ((maxY - y) / spanY) * (PLOT_HEIGHT - 2 * PADDING);

  const visibleGraph = graphNeighborhood(graphNodes ?? [], graphEdges, selectedEntities, depth);
  const defaultGraphPositions = circleLayout(visibleGraph.nodes);
  const entityOptions = (graphNodes ?? []).filter((entity) => entity.toLowerCase().includes(entitySearch.toLowerCase())).sort();
  const viewNodes = visibleGraph.nodes.map((entity) => ({
    id: entity,
    type: 'entity',
    position: manualGraphPositions[entity] ?? defaultGraphPositions.get(entity)!,
    data: { label: entity, selected: selectedEntities.includes(entity) },
    style: {
      width: GRAPH_DOT_SIZE,
      height: GRAPH_DOT_SIZE,
      padding: 0,
      overflow: 'visible',
      border: 'none',
      background: 'transparent',
      boxShadow: 'none',
    },
  }));
  const viewEdges = visibleGraph.edges.map((edge, index) => ({
    id: `fact-${index}`,
    source: edge.subject,
    target: edge.object,
    label: edge.relation,
    type: 'default',
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--ink-faint)' },
    style: { stroke: 'var(--ink-faint)', strokeWidth: 1.5 },
    labelStyle: { fill: 'var(--ink-soft)', fontSize: 11 },
    labelBgStyle: { fill: 'var(--surface)' },
    labelBgPadding: [5, 3] as [number, number],
    labelBgBorderRadius: 3,
  }));

  return (
    <div className="data-page">
      <section className="data-page__section">
        <h2>2D map</h2>
        <p className="data-page__hint">Every stored chunk, projected to 2D with PCA. Closer dots mean more similar meaning.</p>
        {plotError && <p className="data-page__error">{plotError}</p>}
        {!plotError && !points && <p>Loading…</p>}
        {!plotError && points && points.length === 0 && (
          <p>Nothing stored yet. Ingest a document on the canvas, then come back here.</p>
        )}
        {!plotError && points && points.length > 0 && (
          <>
            <svg className="data-page__plot" viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`} width="100%" height={PLOT_HEIGHT}>
              {points.map((p, i) => (
                <circle key={i} cx={plotX(p.x)} cy={plotY(p.y)} r={5} fill={colors.get(p.documentId)} fillOpacity={0.8}>
                  <title>
                    {p.documentId}
                    {'\n'}
                    {p.content.slice(0, 140)}
                    {p.content.length > 140 ? '…' : ''}
                  </title>
                </circle>
              ))}
            </svg>
            <div className="data-page__legend">
              {Array.from(colors.entries()).map(([documentId, color]) => (
                <div key={documentId} className="data-page__legend-item">
                  <span className="data-page__legend-dot" style={{ background: color }} />
                  {documentId} ({points.filter((p) => p.documentId === documentId).length})
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="data-page__section">
        <h2>Knowledge graph</h2>
        <div className="data-page__graph-toolbar">
          <details className="data-page__entity-picker">
            <summary>Entities: {selectedEntities.length ? `${selectedEntities.length} selected` : 'All'}</summary>
            <div className="data-page__entity-menu">
              <input type="search" aria-label="Search entities" placeholder="Search entities" value={entitySearch} onChange={(event) => setEntitySearch(event.target.value)} />
              <div className="data-page__entity-options">
                {entityOptions.map((entity) => (
                  <label key={entity}>
                    <input type="checkbox" checked={selectedEntities.includes(entity)} onChange={(event) => {
                      setSelectedEntities((current) => event.target.checked ? [...current, entity] : current.filter((name) => name !== entity));
                    }} />
                    <span>{entity}</span>
                  </label>
                ))}
                {entityOptions.length === 0 && <p>No matching entities.</p>}
              </div>
            </div>
          </details>
          <label className="data-page__graph-depth">
            Depth (hops)
            <select aria-label="Graph depth" value={depth} title={selectedEntities.length ? 'Show entities within this many relationship hops' : 'Choose entities to filter by relationship depth'} onChange={(event) => setDepth(Number(event.target.value))}>
              {[0, 1, 2, 3, 4, 5].map((hops) => <option key={hops} value={hops}>{hops}</option>)}
            </select>
          </label>
          <button type="button" className="data-page__graph-action" onClick={() => { setSelectedEntities([]); setEntitySearch(''); }} disabled={selectedEntities.length === 0}>
            <ListFilter size={14} /> All entities
          </button>
          <button type="button" className="data-page__graph-action" onClick={() => void refreshGraph()} disabled={graphLoading} title="Refresh knowledge graph" aria-label="Refresh knowledge graph">
            <RefreshCw size={14} className={graphLoading ? 'fb-spin' : undefined} />
          </button>
          {graphNodes && <span className="data-page__graph-count" role="status">{visibleGraph.nodes.length} of {graphNodes.length} entities · {visibleGraph.edges.length} relationships</span>}
        </div>
        {graphError && <p className="data-page__error">{graphError}</p>}
        {graphLoading && !graphNodes && <p>Loading…</p>}
        {!graphError && graphNodes && graphNodes.length === 0 && (
          <p>Nothing stored yet. Run a Knowledge Graph node on the canvas, then come back here.</p>
        )}
        {!graphError && graphNodes && graphNodes.length > 0 && (
          <div className="data-page__graph-view" aria-label="Knowledge graph visualization">
            <ReactFlowProvider key={JSON.stringify([selectedEntities, depth, graphNodes, graphEdges])}>
              <ReactFlow
                nodes={viewNodes}
                edges={viewEdges}
                nodeTypes={graphNodeTypes}
                nodesDraggable
                onNodeDragStop={(_, node) => setManualGraphPositions((current) => ({ ...current, [node.id]: node.position }))}
                nodesConnectable={false}
                edgesReconnectable={false}
                deleteKeyCode={null}
                fitView
                fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
                minZoom={0.05}
                maxZoom={2}
                panOnDrag
                zoomOnScroll
              >
                <Background gap={20} color="var(--border)" />
                <Controls showInteractive={false} />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
        )}
      </section>

      <section className="data-page__section">
        <h2>Raw Rows from PGVector</h2>
        <button className="data-page__run-button" onClick={() => runQuery(DEFAULT_QUERY)} disabled={queryLoading}>
          {queryLoading ? 'Loading…' : 'Get raw rows'}
        </button>
        {queryError && <p className="data-page__error">{queryError}</p>}
        {result && (
          <div className="data-page__table-wrap">
            <table className="data-page__table">
              <thead>
                <tr>
                  {result.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (
                      <td key={j} title={cell}>
                        {cell.length > 80 ? `${cell.slice(0, 80)}…` : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {result.rows.length === 0 && <p className="data-page__hint">No rows.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
