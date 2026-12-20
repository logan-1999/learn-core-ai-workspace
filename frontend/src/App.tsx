import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Panel,
  MarkerType,
  PanOnScrollMode,
  addEdge,
  reconnectEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useViewport,
  useNodesInitialized,
  type Node,
  type Edge,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Play,
  Square,
  Workflow,
  GraduationCap,
  Trash2,
  LogOut,
  ShieldCheck,
  Sparkles,
  GripVertical,
  Database,
  ScatterChart,
  RotateCcw,
} from 'lucide-react';

import { Palette } from './Palette';
import { separateOverlappingNodes } from './layout';
import { RunPanel } from './RunPanel';
import { SheetTabs } from './SheetTabs';
import { InputNode, readFileAsBase64 } from './nodes/InputNode';
import { ChatNode } from './nodes/ChatNode';
import { ChunkerNode } from './nodes/ChunkerNode';
import { EmbedderNode } from './nodes/EmbedderNode';
import { RetrieverNode } from './nodes/RetrieverNode';
import { HybridRetrieverNode } from './nodes/HybridRetrieverNode';
import { SparseRetrieverNode } from './nodes/SparseRetrieverNode';
import { ColbertRetrieverNode } from './nodes/ColbertRetrieverNode';
import { HydeNode } from './nodes/HydeNode';
import { QueryExpanderNode } from './nodes/QueryExpanderNode';
import { MultiQueryRetrieverNode } from './nodes/MultiQueryRetrieverNode';
import { SemanticCacheNode } from './nodes/SemanticCacheNode';
import { GraphExtractorNode } from './nodes/GraphExtractorNode';
import { GraphRetrieverNode } from './nodes/GraphRetrieverNode';
import { ContextMergerNode } from './nodes/ContextMergerNode';
import { NoteNode } from './nodes/NoteNode';
import { DeletableEdge } from './edges/DeletableEdge';
import { RerankerNode } from './nodes/RerankerNode';
import { RelevanceScorerNode } from './nodes/RelevanceScorerNode';
import { FaithfulnessCheckerNode } from './nodes/FaithfulnessCheckerNode';
import { SimilarityNode } from './nodes/SimilarityNode';
import { StatisticsNode } from './nodes/StatisticsNode';
import { RestartContext } from './nodes/RestartContext';
import { OutlierNode } from './nodes/OutlierNode';
import { EmbedLinesNode } from './nodes/EmbedLinesNode';
import { CentroidNode } from './nodes/CentroidNode';
import { VectorDistanceNode } from './nodes/VectorDistanceNode';
import { ZscoreFlagNode } from './nodes/ZscoreFlagNode';
import { DescribeNumbersNode } from './nodes/DescribeNumbersNode';
import { HistogramNode } from './nodes/HistogramNode';
import { ClusteringNode } from './nodes/ClusteringNode';
import { TokenizerNode } from './nodes/TokenizerNode';
import { AnnNode } from './nodes/AnnNode';
import { DecisionNode } from './nodes/DecisionNode';
import { ExtractorNode } from './nodes/ExtractorNode';
import { LearnModal } from './learn/LearnModal';
import { ConfirmDialog } from './ConfirmDialog';
import { DataPage } from './DataPage';
import { LoginPage } from './auth/LoginPage';
import { AdminPanel } from './auth/AdminPanel';
import { runFlowStream, checkHealth, me, logout, clearMyVectors, clearMyCache, recordActivity, type AuthUser } from './api';
import type { FlowSpec, NodeResult, RunRecord } from './types';
import './App.css';

// Note: "input" is a reserved React Flow node type (it ships its own default
// box styling in the base stylesheet, which rendered underneath our custom
// card). Use a type string that can't collide with React Flow's built-ins
// ('input' | 'output' | 'default' | 'group') for the canvas node type, and
// map it to the backend's own "input" node type only when building a run.
const nodeTypes = {
  'input.text': InputNode,
  'llm.chat': ChatNode,
  chunker: ChunkerNode,
  'embedder.store': EmbedderNode,
  retriever: RetrieverNode,
  sparseRetriever: SparseRetrieverNode,
  colbertRetriever: ColbertRetrieverNode,
  hyde: HydeNode,
  queryExpander: QueryExpanderNode,
  multiQueryRetriever: MultiQueryRetrieverNode,
  hybridRetriever: HybridRetrieverNode,
  semanticCache: SemanticCacheNode,
  graphExtractor: GraphExtractorNode,
  graphRetriever: GraphRetrieverNode,
  contextMerger: ContextMergerNode,
  reranker: RerankerNode,
  relevanceScorer: RelevanceScorerNode,
  faithfulnessChecker: FaithfulnessCheckerNode,
  similarity: SimilarityNode,
  statistics: StatisticsNode,
  outlier: OutlierNode,
  embedLines: EmbedLinesNode,
  centroid: CentroidNode,
  vectorDistance: VectorDistanceNode,
  zscoreFlag: ZscoreFlagNode,
  describeNumbers: DescribeNumbersNode,
  histogram: HistogramNode,
  clustering: ClusteringNode,
  ann: AnnNode,
  tokenizer: TokenizerNode,
  decision: DecisionNode,
  extractor: ExtractorNode,
  note: NoteNode,
};

// Every edge uses this one custom type (there's no "kind" of edge to
// distinguish, unlike nodes), so it doesn't need a lookup keyed by edge
// type the way nodeTypes is: just a single component standing in for React
// Flow's own default bezier edge, adding a delete button and reconnection.
const edgeTypes = { default: DeletableEdge };

const BACKEND_NODE_TYPE: Record<string, string> = {
  'input.text': 'input',
  'llm.chat': 'llm.chat',
  chunker: 'chunker',
  'embedder.store': 'embedder.store',
  retriever: 'retriever',
  sparseRetriever: 'sparseRetriever',
  colbertRetriever: 'colbertRetriever',
  hyde: 'hyde',
  queryExpander: 'queryExpander',
  multiQueryRetriever: 'multiQueryRetriever',
  hybridRetriever: 'hybridRetriever',
  semanticCache: 'semanticCache',
  graphExtractor: 'graphExtractor',
  graphRetriever: 'graphRetriever',
  contextMerger: 'contextMerger',
  reranker: 'reranker',
  relevanceScorer: 'relevanceScorer',
  faithfulnessChecker: 'faithfulnessChecker',
  similarity: 'similarity',
  statistics: 'statistics',
  outlier: 'outlier',
  embedLines: 'embedLines',
  centroid: 'centroid',
  vectorDistance: 'vectorDistance',
  zscoreFlag: 'zscoreFlag',
  describeNumbers: 'describeNumbers',
  histogram: 'histogram',
  clustering: 'clustering',
  ann: 'ann',
  tokenizer: 'tokenizer',
  decision: 'decision',
  extractor: 'extractor',
  // 'note' is deliberately absent: it has no backend node type at all, see
  // handleRun's own filter below, which keeps it out of the spec entirely
  // rather than sending something the backend would have to reject.
};

// Initial box size for a freshly created node; NodeResizer then lets the
// user grow or shrink it from there (persisted per-node, see StoredNode).
const DEFAULT_NODE_SIZE = { width: 180, height: 150 };

// Semantic Cache's check mode stacks more rows than most node types (mode
// select, similarity cutoff, tags, an output block, and two branch rows),
// so the generic default height isn't tall enough: the output and branch
// rows end up taller than the card itself and visually spill past its own
// background instead of fitting inside it. Caught live, not guessed at.
// Note needs more of both dimensions than any functional node, since its
// whole purpose is holding a paragraph of explanatory prose, not a few
// config fields.
const NODE_SIZE_OVERRIDES: Record<string, { width?: number; height?: number }> = {
  'input.text': { width: 300, height: 200 },
  'llm.chat': { width: 300, height: 200 },
  semanticCache: { height: 260 },
  note: { width: 280, height: 180 },
};

function nodeSizeFor(type: string): { width: number; height: number } {
  const override = NODE_SIZE_OVERRIDES[type];
  return {
    width: override?.width ?? DEFAULT_NODE_SIZE.width,
    height: override?.height ?? DEFAULT_NODE_SIZE.height,
  };
}

const DEFAULT_VIEWPORT = { x: 24, y: 48, zoom: 0.9 };

const DEFAULT_DATA: Record<string, Record<string, unknown>> = {
  'input.text': { text: 'In one sentence, what is cosine similarity?' },
  'llm.chat': { system: 'You are concise.', maxTokens: 200 },
  chunker: { strategy: 'fixed', chunkSize: 500, overlap: 50, semanticThreshold: 0.75 },
  'embedder.store': { documentId: '' },
  retriever: { topK: 3 },
  sparseRetriever: { topK: 3 },
  colbertRetriever: { topK: 3 },
  hyde: {},
  queryExpander: { variantCount: 3 },
  multiQueryRetriever: { topK: 3 },
  hybridRetriever: { topK: 3 },
  semanticCache: { mode: 'check', similarityThreshold: 0.92 },
  graphExtractor: { documentId: '' },
  graphRetriever: { hops: 1, limit: 10 },
  contextMerger: {},
  reranker: { topN: 2 },
  relevanceScorer: {},
  faithfulnessChecker: {},
  similarity: { compareTo: 'A puppy is a baby dog.' },
  statistics: {},
  outlier: { threshold: 1.5 },
  embedLines: {},
  centroid: {},
  vectorDistance: {},
  zscoreFlag: { threshold: 1.5 },
  describeNumbers: {},
  histogram: {},
  clustering: { k: 2 },
  ann: { query: 'A small pet that meows', k: 3 },
  tokenizer: { numMerges: 20 },
  decision: {},
  extractor: {},
  note: { title: 'Note', description: '' },
};

// Legacy single-flow key: every user's canvas before sheets existed lived
// here. Still checked once on mount so an existing user's work is migrated
// into their first sheet instead of silently vanishing behind the new
// per-sheet keys below.
const STORAGE_KEY = 'flowbench.flow.v1';

// Sheets are Excel-like: a small index (order, names, which one is active)
// kept separate from each sheet's own (potentially large) flow content, so
// switching sheets or renaming one never has to rewrite every other sheet's
// payload.
const SHEETS_INDEX_KEY = 'flowbench.sheets.v1';
const MAX_SHEETS = 10;

function sheetStorageKey(id: string): string {
  return `flowbench.sheet.v1.${id}`;
}

interface SheetMeta {
  id: string;
  name: string;
  // Which seed template this sheet started from, if any: drives its tab
  // icon (SheetTabs.tsx). A migrated legacy sheet or a renamed one may have
  // no way to know, so this stays optional and falls back to a generic icon.
  template?: 'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation';
}

interface StoredNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  data: Record<string, unknown>;
}

interface StoredFlow {
  nodes: StoredNode[];
  edges: Edge[];
  record?: RunRecord | null;
}

// Attaches the live onChange/onDelete/onLearn callbacks (stripped before
// saving, since functions aren't serializable) back onto restored node data,
// bound to each node's own id. Shared by mount restore, sheet switching, and
// sheet closing so the re-hydration logic lives in exactly one place.
function hydrateStoredNodes(
  storedNodes: StoredNode[],
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string | null) => void,
): Node[] {
  return separateOverlappingNodes(storedNodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: n.position,
    width: n.type === 'input.text' || n.type === 'llm.chat'
      ? Math.max(n.width ?? 0, nodeSizeFor(n.type).width)
      : n.width ?? nodeSizeFor(n.type).width,
    height: n.type === 'input.text' || n.type === 'llm.chat'
      ? Math.max(n.height ?? 0, nodeSizeFor(n.type).height)
      : n.height ?? nodeSizeFor(n.type).height,
    data: {
      ...n.data,
      onChange: (key: string, value: unknown) => updateNodeData(n.id, key, value),
      onDelete: () => deleteNode(n.id),
      onLearn: () => setLearnOpen(n.type),
    },
  })));
}

// The exact inverse of hydrateStoredNodes: strips the non-serializable
// callbacks back off before writing to localStorage.
function serializeNodes(nodes: Node[]): StoredNode[] {
  return nodes.map((n) => {
    const {
      onChange: _onChange,
      onDelete: _onDelete,
      onLearn: _onLearn,
      ...rest
    } = n.data as Record<string, unknown> & { onChange: unknown; onDelete: unknown; onLearn: unknown };
    return { id: n.id, type: n.type ?? '', position: n.position, width: n.width, height: n.height, data: rest };
  });
}

function readSheetContent(id: string): StoredFlow | null {
  try {
    const raw = localStorage.getItem(sheetStorageKey(id));
    if (!raw) return null;
    return JSON.parse(raw) as StoredFlow;
  } catch {
    return null;
  }
}

function writeSheetContent(id: string, nodes: Node[], edges: Edge[], record: RunRecord | null): void {
  localStorage.setItem(sheetStorageKey(id), JSON.stringify({ nodes: serializeNodes(nodes), edges, record }));
}

function toNodeConfig(node: Node): Record<string, unknown> {
  const data = node.data as Record<string, unknown>;
  switch (node.type) {
    case 'input.text':
      return { text: data.text ?? '', fileName: data.fileName, fileData: data.fileData, tags: data.tags ?? '' };
    case 'llm.chat':
      return { system: data.system ?? '', maxTokens: data.maxTokens ?? 200 };
    case 'chunker':
      return {
        strategy: data.strategy ?? 'fixed',
        chunkSize: data.chunkSize ?? 500,
        overlap: data.overlap ?? 50,
        semanticThreshold: data.semanticThreshold ?? 0.75,
      };
    case 'embedder.store':
      return { documentId: data.documentId ?? '' };
    case 'graphExtractor':
      return { documentId: data.documentId ?? '' };
    case 'retriever':
    case 'sparseRetriever':
    case 'hybridRetriever':
    case 'colbertRetriever':
    case 'multiQueryRetriever':
      return { topK: data.topK ?? 3, tags: data.tags ?? '' };
    case 'queryExpander':
      return { variantCount: data.variantCount ?? 3 };
    case 'graphRetriever':
      return { hops: data.hops ?? 1, limit: data.limit ?? 10 };
    case 'semanticCache':
      return { mode: data.mode ?? 'check', similarityThreshold: data.similarityThreshold ?? 0.92, tags: data.tags ?? '' };
    case 'reranker':
      return { topN: data.topN ?? 2 };
    case 'similarity':
      return { compareTo: data.compareTo ?? '' };
    case 'statistics':
      return { source: data.source ?? 'auto' };
    case 'outlier':
    case 'zscoreFlag':
      return { threshold: data.threshold ?? 1.5 };
    case 'clustering':
      return { k: data.k ?? 2 };
    case 'ann':
      return { query: data.query ?? '', k: data.k ?? 3 };
    case 'tokenizer':
      return { numMerges: data.numMerges ?? 20 };
    default:
      return {};
  }
}

// Each node type gets a tailored on-canvas summary instead of raw JSON;
// the full JSON is always available in the audit panel on the right.
function summarizeOutput(type: string | undefined, output: Record<string, unknown> | undefined): string | undefined {
  if (!output) return undefined;
  switch (type) {
    case 'chunker': {
      const count = output.count as number;
      return `${count} chunk${count === 1 ? '' : 's'} (${output.strategy})`;
    }
    case 'embedder.store':
      return `stored ${output.chunksStored} chunk(s) as "${output.documentId}" (${output.dimensions}-dim)`;
    case 'graphExtractor': {
      const triples = output.triples as Array<{ subject: string; relation: string; object: string }> | undefined;
      if (!triples || triples.length === 0) return `stored 0 facts as "${output.documentId}"`;
      return (
        `stored ${triples.length} fact(s) as "${output.documentId}"\n` +
        triples.map((t) => `${t.subject} → ${t.relation} → ${t.object}`).join('\n')
      );
    }
    case 'extractor': {
      const text = output.text as string | undefined;
      const length = text?.length ?? 0;
      const fileName = output.fileName as string | undefined;
      return fileName ? `extracted ${length} chars from "${fileName}"` : `${length} chars (typed text passthrough)`;
    }
    case 'retriever':
    case 'reranker': {
      const matches = output.matches as Array<{ content: string; distance: number }> | undefined;
      if (!matches || matches.length === 0) return 'no matches found';
      return matches
        .map((m, i) => `[${i + 1}] (${m.distance.toFixed(3)}) ${m.content.slice(0, 70)}${m.content.length > 70 ? '…' : ''}`)
        .join('\n');
    }
    case 'relevanceScorer': {
      const items = output.items as Array<{ content: string; score: number }> | undefined;
      if (!items || items.length === 0) return 'no matches found';
      const avg = output.averageScore as number | undefined;
      const lines = items.map((it, i) => `[${i + 1}] (${it.score.toFixed(1)}/10) ${it.content.slice(0, 60)}${it.content.length > 60 ? '…' : ''}`);
      return [`average: ${avg?.toFixed(2) ?? '—'}/10`, ...lines].join('\n');
    }
    case 'faithfulnessChecker': {
      const faithful = output.faithful as boolean | undefined;
      const reasoning = output.reasoning as string | undefined;
      const verdict = faithful ? 'FAITHFUL' : 'UNFAITHFUL';
      return `${verdict}\n${reasoning ?? ''}`;
    }
    case 'sparseRetriever': {
      const matches = output.matches as Array<{ content: string; score: number }> | undefined;
      if (!matches || matches.length === 0) return 'no term overlap with the query';
      return matches
        .map((m, i) => `[${i + 1}] (bm25 ${m.score.toFixed(3)}) ${m.content.slice(0, 70)}${m.content.length > 70 ? '…' : ''}`)
        .join('\n');
    }
    case 'colbertRetriever': {
      const breakdown = output.breakdown as
        | Array<{
            content: string;
            score: number;
            tokenMatches: Array<{ queryToken: string; bestDocToken: string; similarity: number }>;
          }>
        | undefined;
      if (!breakdown || breakdown.length === 0) return 'no stored chunks to search';
      return breakdown
        .map((m, i) => {
          const header = `[${i + 1}] (maxsim ${m.score.toFixed(3)}) ${m.content.slice(0, 60)}${m.content.length > 60 ? '…' : ''}`;
          const lines = m.tokenMatches.map((t) => `    ${t.queryToken} → ${t.bestDocToken} (${t.similarity.toFixed(3)})`);
          return [header, ...lines].join('\n');
        })
        .join('\n');
    }
    case 'hyde': {
      const hypothetical = output.hypotheticalText as string | undefined;
      if (!hypothetical) return 'no hypothetical passage generated';
      return `embedding this instead of the question:\n"${hypothetical}"`;
    }
    case 'queryExpander': {
      const variants = output.queryVariants as string[] | undefined;
      if (!variants || variants.length === 0) return 'no variants generated';
      return variants.map((v, i) => `[${i === 0 ? 'original' : `variant ${i}`}] ${v}`).join('\n');
    }
    case 'multiQueryRetriever': {
      const fusion = output.fusion as
        | Array<{ content: string; rrfScore: number; foundByVariant: number[] }>
        | undefined;
      if (!fusion || fusion.length === 0) return 'no matches found';
      return fusion
        .map((f, i) => {
          const foundBy = f.foundByVariant.map((vi) => (vi === 0 ? 'orig' : `v${vi}`)).join(',');
          return `[${i + 1}] (rrf ${f.rrfScore.toFixed(4)}, found by ${foundBy}) ${f.content.slice(0, 55)}${f.content.length > 55 ? '…' : ''}`;
        })
        .join('\n');
    }
    case 'hybridRetriever': {
      const matches = output.matches as Array<{ content: string }> | undefined;
      const fusion = output.fusion as
        | Array<{ content: string; vectorRank?: number; keywordRank?: number; rrfScore: number }>
        | undefined;
      if (!matches || matches.length === 0) return 'no matches found';
      const byContent = new Map((fusion ?? []).map((f) => [f.content, f]));
      return matches
        .map((m, i) => {
          const f = byContent.get(m.content);
          const vr = f?.vectorRank ? `vec#${f.vectorRank}` : 'vec—';
          const kr = f?.keywordRank ? `kw#${f.keywordRank}` : 'kw—';
          const score = f ? ` rrf ${f.rrfScore.toFixed(4)}` : '';
          return `[${i + 1}] (${vr} ${kr}${score}) ${m.content.slice(0, 60)}${m.content.length > 60 ? '…' : ''}`;
        })
        .join('\n');
    }
    case 'graphRetriever': {
      const triples = output.triples as Array<{ subject: string; relation: string; object: string }> | undefined;
      const entities = output.entities as string[] | undefined;
      const entityList = entities && entities.length > 0 ? entities.join(', ') : 'none found';
      if (!triples || triples.length === 0) return `entities: ${entityList}\nno connected facts found`;
      return (
        `entities: ${entityList}\n` + triples.map((t) => `[${t.subject} → ${t.relation} → ${t.object}]`).join('\n')
      );
    }
    case 'contextMerger': {
      const matches = output.matches as Array<{ content: string }> | null | undefined;
      const triples = output.triples as Array<{ subject: string; relation: string; object: string }> | null | undefined;
      const parts: string[] = [];
      parts.push(`${matches?.length ?? 0} vector match(es)`);
      parts.push(`${triples?.length ?? 0} graph fact(s)`);
      return parts.join(', ');
    }
    case 'semanticCache': {
      if (output.stored) {
        const answer = output.storedAnswer as string;
        return `stored: "${answer.slice(0, 60)}${answer.length > 60 ? '…' : ''}"`;
      }
      const branch = output.branch as string | undefined;
      const distance = output.distance as number | undefined;
      const similarity = typeof distance === 'number' ? (1 - distance).toFixed(3) : undefined;
      if (branch === 'hit') {
        const answer = output.answer as string;
        return `HIT (similarity ${similarity}), cached: "${(output.cachedQuery as string)?.slice(0, 40)}"\n${answer.slice(0, 80)}${answer.length > 80 ? '…' : ''}`;
      }
      return similarity ? `MISS (nearest similarity ${similarity}), calling the LLM` : 'MISS (cache empty), calling the LLM';
    }
    case 'similarity': {
      const cos = output.cosineSimilarity as number;
      const euc = output.euclideanDistance as number;
      const man = output.manhattanDistance as number;
      return `cosine ${cos.toFixed(3)} · euclidean ${euc.toFixed(2)} · manhattan ${man.toFixed(1)}`;
    }
    case 'statistics': {
      const mean = output.mean as number;
      const stdDev = output.stdDev as number;
      const skew = output.skewness as number;
      const kurt = output.kurtosis as number;
      return `mean ${mean.toFixed(4)} · stdDev ${stdDev.toFixed(4)} · skew ${skew.toFixed(3)} · kurtosis ${kurt.toFixed(3)} (${output.vectorCount ?? 1} vector(s), ${output.dimensions} dims each)`;
    }
    case 'outlier': {
      const items = output.items as Array<{ text: string; zScore: number; outlier: boolean }> | undefined;
      if (!items || items.length === 0) return 'no items';
      return items
        .map((it) => `${it.outlier ? '⚠' : ' '} z=${it.zScore.toFixed(2)}  ${it.text.slice(0, 50)}${it.text.length > 50 ? '…' : ''}`)
        .join('\n');
    }
    case 'embedLines': {
      const texts = output.texts as string[] | undefined;
      const vectors = output.vectors as number[][] | undefined;
      if (!texts || texts.length === 0) return 'no lines';
      return texts
        .map((t, i) => `[${i + 1}] (${vectors?.[i]?.length ?? '?'}-dim) ${t.slice(0, 55)}${t.length > 55 ? '…' : ''}`)
        .join('\n');
    }
    case 'centroid': {
      const vectors = output.vectors as number[][] | undefined;
      const centroid = output.centroid as number[] | undefined;
      if (!centroid) return 'no centroid';
      return `centroid of ${vectors?.length ?? 0} vector(s), ${centroid.length} dims`;
    }
    case 'vectorDistance': {
      const labels = output.labels as string[] | undefined;
      const values = output.values as number[] | undefined;
      if (!values || values.length === 0) return 'no distances';
      return values
        .map((v, i) => `[${i + 1}] ${v.toFixed(4)}  ${(labels?.[i] ?? '').slice(0, 50)}`)
        .join('\n');
    }
    case 'zscoreFlag': {
      const items = output.items as Array<{ label: string; value: number; zScore: number; outlier: boolean }> | undefined;
      if (!items || items.length === 0) return 'no items';
      return items
        .map((it) => `${it.outlier ? '⚠' : ' '} z=${it.zScore.toFixed(2)} (value ${it.value.toFixed(4)})  ${it.label.slice(0, 45)}`)
        .join('\n');
    }
    case 'describeNumbers': {
      const mean = output.mean as number;
      const stdDev = output.stdDev as number;
      const skew = output.skewness as number;
      const kurt = output.kurtosis as number;
      return `mean ${mean.toFixed(4)} · stdDev ${stdDev.toFixed(4)} · skew ${skew.toFixed(3)} · kurtosis ${kurt.toFixed(3)} (${output.sampleCount} numbers)`;
    }
    case 'histogram': {
      const counts = output.counts as number[] | undefined;
      if (!counts) return 'no histogram';
      return `${output.sampleCount} numbers, range ${(output.min as number).toFixed(3)} to ${(output.max as number).toFixed(3)}, bins: [${counts.join(', ')}]`;
    }
    case 'clustering': {
      const items = output.items as Array<{ text: string; cluster: number }> | undefined;
      if (!items || items.length === 0) return 'no items';
      return items
        .map((it) => `[${it.cluster}] ${it.text.slice(0, 55)}${it.text.length > 55 ? '…' : ''}`)
        .join('\n');
    }
    case 'ann': {
      const results = output.results as
        | Array<{
          strategy: string;
          matches: Array<{ text: string; distance: number }>;
          buildMicros: number;
          searchMicros: number;
          recallAtK: number;
        }>
        | undefined;
      if (!results || results.length === 0) return 'no results';
      return results
        .map((r) => {
          const top = r.matches[0];
          const topText = top ? `${top.text.slice(0, 40)}${top.text.length > 40 ? '…' : ''}` : '(none)';
          const build = r.buildMicros > 0 ? `build ${r.buildMicros}µs, ` : '';
          return `${r.strategy.padEnd(11)} ${build}search ${r.searchMicros}µs, recall ${r.recallAtK.toFixed(2)} — top: ${topText}`;
        })
        .join('\n');
    }
    case 'tokenizer': {
      const words = output.words as Array<{ word: string; tokens: string[] }> | undefined;
      if (!words || words.length === 0) return 'no tokens';
      const preview = words
        .slice(0, 12)
        .map((w) => w.tokens.join('·'))
        .join('  ');
      const more = words.length > 12 ? ` … (+${words.length - 12} more words)` : '';
      const tokenCount = output.tokenCount as number;
      const charCount = output.charCount as number;
      const ratio = tokenCount > 0 ? (charCount / tokenCount).toFixed(2) : '0';
      return `${preview}${more}\n${tokenCount} tokens · ${output.vocabSize} vocab symbols · ${charCount} chars (${ratio} chars/token)`;
    }
    default:
      return typeof output.text === 'string' ? output.text : JSON.stringify(output);
  }
}

const RESULTS_WIDTH_KEY = 'flowbench.resultsWidth';
const MIN_RESULTS_WIDTH = 240;
const MAX_RESULTS_WIDTH = 640;

const DEFAULT_PDF_PATH = '/examples/Understanding_Climate_Change.pdf';
const DEFAULT_PDF_NAME = 'Understanding_Climate_Change.pdf';

// Fetches the real example PDF bundled with the frontend (served as a
// static asset, not an external URL, so "Load example" has no network
// dependency beyond this app's own server) and reads it into the same
// base64 shape the paperclip-attach flow produces, so the default flow's
// document Input node ends up indistinguishable from one a user attached
// by hand. Returns null on any failure so callers can fall back to the
// short typed description instead of leaving the flow half-built.
async function fetchDefaultPdfAttachment(): Promise<{ fileName: string; fileData: string } | null> {
  try {
    const res = await fetch(DEFAULT_PDF_PATH);
    if (!res.ok) return null;
    const blob = await res.blob();
    const file = new File([blob], DEFAULT_PDF_NAME, { type: 'application/pdf' });
    const fileData = await readFileAsBase64(file, () => { });
    return { fileName: DEFAULT_PDF_NAME, fileData };
  } catch {
    return null;
  }
}

// Shown the first time a browser has no saved flow at all (a fresh signup,
// or a fresh browser), and reloadable any time via "Load example". This is
// the full loop, not a toy pair: an Extract Text node reads the document
// (a real attached PDF when one could be fetched, see fetchDefaultPdfAttachment
// below; a short typed fallback otherwise), a Decision node routes it to
// whichever Chunker strategy matches its content (all three feed the same
// Embed+Store, so only the taken branch's output reaches it), then a query
// chain (query -> retriever -> reranker -> llm.chat), wired together by a
// real edge from embedder.store into retriever. The engine runs nodes in
// topological order, so that edge forces the document to finish embedding
// before the retriever searches for it, even though retriever only reads
// the query chain's "text" key (embedder.store's output has no "text" key
// to clash with it). One "Run flow" click runs extraction, the decision,
// ingest, retrieval, and reranking end to end. A Statistics node branches
// off the query Input too, outside the RAG pipeline proper, showing what
// the query's own embedding looks like as a set of numbers.
function buildDefaultFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
  pdfAttachment?: { fileName: string; fileData: string } | null,
): { nodes: Node[]; edges: Edge[] } {
  const docInputId = crypto.randomUUID();
  const extractorId = crypto.randomUUID();
  const decisionId = crypto.randomUUID();
  const mdChunkId = crypto.randomUUID();
  const pyChunkId = crypto.randomUUID();
  const defaultChunkId = crypto.randomUUID();
  const embedderId = crypto.randomUUID();
  const queryInputId = crypto.randomUUID();
  const retrieverId = crypto.randomUUID();
  const rerankerId = crypto.randomUUID();
  const chatId = crypto.randomUUID();
  const statsId = crypto.randomUUID();
  const documentStatsId = crypto.randomUUID();
  const retrievedStatsId = crypto.randomUUID();

  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  // Fallback for when the bundled example PDF couldn't be fetched (offline,
  // moved, etc.): short typed text covering the same topic as the query
  // below, so the demo stays coherent even without the real document.
  const docText =
    'Climate change refers to long-term shifts in temperatures and weather patterns, largely driven ' +
    'since the 1800s by burning fossil fuels, which releases greenhouse gases that trap heat in the ' +
    "atmosphere. Effects include rising sea levels, more extreme weather, and disruption to ecosystems. " +
    'Reducing emissions and adapting to unavoidable changes are the two main strategies for addressing it.';
  const queryText = 'What are the main causes of climate change?';

  const docData = pdfAttachment
    ? { text: '', fileName: pdfAttachment.fileName, fileData: pdfAttachment.fileData }
    : { text: docText };

  const noteId = crypto.randomUUID();

  return {
    nodes: separateOverlappingNodes([
      {
        id: noteId,
        type: 'note',
        position: { x: 40, y: -200 },
        width: 900,
        height: 170,
        data: makeData('note', noteId, {
          title: 'The full RAG pipeline, end to end',
          description:
            'Ingest a document, route it by content type (markdown, Python, or plain text) to a chunker suited to that structure, embed and store the chunks, then answer a question by retrieving the closest matches, reranking them, and asking the LLM to answer using only that context. Challenge: a single fixed-size chunker cuts through headers and function definitions as if they were plain prose, scattering related structure across chunk boundaries. Routing by content type first means each chunker only ever sees the kind of text it is actually built for.',
        }),
      },
      {
        id: docInputId,
        type: 'input.text',
        position: { x: 40, y: 40 },
        ...nodeSizeFor('input.text'),
        data: makeData('input.text', docInputId, docData),
      },
      {
        id: extractorId,
        type: 'extractor',
        position: { x: 280, y: 240 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('extractor', extractorId),
      },
      {
        id: decisionId,
        type: 'decision',
        position: { x: 600, y: 140 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('decision', decisionId),
      },
      {
        id: mdChunkId,
        type: 'chunker',
        position: { x: 900, y: 20 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('chunker', mdChunkId, { strategy: 'markdown' }),
      },
      {
        id: pyChunkId,
        type: 'chunker',
        position: { x: 900, y: 220 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('chunker', pyChunkId, { strategy: 'python' }),
      },
      {
        id: defaultChunkId,
        type: 'chunker',
        position: { x: 900, y: 420 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('chunker', defaultChunkId, { strategy: 'fixed' }),
      },
      {
        id: embedderId,
        type: 'embedder.store',
        position: { x: 1220, y: 220 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('embedder.store', embedderId, { documentId: 'rag-demo' }),
      },
      {
        id: queryInputId,
        type: 'input.text',
        position: { x: 40, y: 560 },
        ...nodeSizeFor('input.text'),
        data: makeData('input.text', queryInputId, { text: queryText }),
      },
      {
        id: retrieverId,
        type: 'retriever',
        position: { x: 600, y: 680 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('retriever', retrieverId, { topK: 2 }),
      },
      {
        id: rerankerId,
        type: 'reranker',
        position: { x: 900, y: 820 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('reranker', rerankerId),
      },
      {
        id: chatId,
        type: 'llm.chat',
        position: { x: 1220, y: 680 },
        ...nodeSizeFor('llm.chat'),
        data: makeData('llm.chat', chatId),
      },
      {
        id: statsId,
        type: 'statistics',
        position: { x: 600, y: 1100 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('statistics', statsId, { source: 'query' }),
      },
      {
        id: documentStatsId,
        type: 'statistics',
        position: { x: 1580, y: 220 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('statistics', documentStatsId, { source: 'document-chunks' }),
      },
      {
        id: retrievedStatsId,
        type: 'statistics',
        position: { x: 1050, y: 1100 },
        ...DEFAULT_NODE_SIZE,
        data: makeData('statistics', retrievedStatsId, { source: 'retrieved-chunks' }),
      },
    ]),
    edges: [
      { id: `${docInputId}-${extractorId}`, source: docInputId, target: extractorId },
      { id: `${extractorId}-${decisionId}`, source: extractorId, target: decisionId },
      { id: `${decisionId}-${mdChunkId}`, source: decisionId, target: mdChunkId, sourceHandle: 'markdown', label: 'markdown' },
      { id: `${decisionId}-${pyChunkId}`, source: decisionId, target: pyChunkId, sourceHandle: 'python', label: 'python' },
      { id: `${decisionId}-${defaultChunkId}`, source: decisionId, target: defaultChunkId, sourceHandle: 'default', label: 'default' },
      { id: `${mdChunkId}-${embedderId}`, source: mdChunkId, target: embedderId },
      { id: `${pyChunkId}-${embedderId}`, source: pyChunkId, target: embedderId },
      { id: `${defaultChunkId}-${embedderId}`, source: defaultChunkId, target: embedderId },
      { id: `${embedderId}-${retrieverId}`, source: embedderId, target: retrieverId },
      { id: `${queryInputId}-${retrieverId}`, source: queryInputId, target: retrieverId },
      { id: `${retrieverId}-${rerankerId}`, source: retrieverId, target: rerankerId },
      { id: `${rerankerId}-${chatId}`, source: rerankerId, target: chatId },
      { id: `${embedderId}-${documentStatsId}`, source: embedderId, target: documentStatsId, label: 'stored chunks' },
      { id: `${retrieverId}-${statsId}`, source: retrieverId, target: statsId, label: 'query embedding' },
      { id: `${retrieverId}-${retrievedStatsId}`, source: retrieverId, target: retrievedStatsId, label: 'retrieved chunks' },
    ],
  };
}

// A tour of every "Explore embeddings" node, each as its own independent
// Input-plus-concept pair rather than one pipeline: these tools don't
// naturally wire together (ANN Benchmark's own query field, for instance,
// isn't fed from an edge at all), so a grid of six self-contained demos is
// the honest shape, not a contrived chain between unrelated concepts.
function buildEmbeddingsTourFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const lines = (...ls: string[]) => ls.join('\n');
  const animalLines = lines('A puppy is a baby dog.', 'A kitten is a baby cat.', 'Paris is the capital of France.');
  const corpusLines = lines(
    'A puppy is a baby dog.',
    'A kitten is a baby cat.',
    'A foal is a baby horse.',
    'A calf is a baby cow.',
    'Paris is the capital of France.',
    'Tokyo is the capital of Japan.',
    'Berlin is the capital of Germany.',
    'Python is a popular programming language.',
    'JavaScript runs in every web browser.',
    'Go compiles to a single static binary.',
  );
  const repeatedWords = 'the cat sat on the mat the cat ran the dog sat on the mat the dog ran';

  const cols = [40, 400, 760];
  const rows = [940, 1380];
  const inputSize = nodeSizeFor('input.text');
  const pairs: { type: string; label: string; inputText: string; overrides?: Record<string, unknown> }[] = [
    { type: 'similarity', label: 'similarity', inputText: 'In one sentence, what is cosine similarity?' },
    { type: 'statistics', label: 'statistics', inputText: 'In one sentence, what is cosine similarity?' },
    { type: 'outlier', label: 'outlier', inputText: animalLines },
    { type: 'clustering', label: 'clustering', inputText: animalLines },
    { type: 'ann', label: 'ann', inputText: corpusLines },
    { type: 'tokenizer', label: 'tokenizer', inputText: repeatedWords },
  ];

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: 720 },
      width: 980,
      height: 190,
      data: makeData('note', noteId, {
        title: 'What an embedding actually looks like',
        description:
          "A RAG pipeline treats embeddings as a black box: text goes in, a vector comes back, and everything downstream just compares distances. Each pair here isolates one piece of that vector's behavior instead: Similarity shows how close two pieces of text land in vector space, Statistics describes the raw numbers a text produces, Outlier flags which line sits furthest from the rest, Clustering groups similar lines automatically, ANN benchmarks how fast an approximate search finds the same neighbors a brute-force scan would, and Tokenizer shows how raw text becomes the subword units a model actually sees. None of these six are wired to each other; each is a self-contained lens on the same underlying math.",
      }),
    },
  ];
  const edges: Edge[] = [];
  pairs.forEach((p, i) => {
    const col = cols[i % 3];
    const row = rows[Math.floor(i / 3)];
    const inputId = crypto.randomUUID();
    const conceptId = crypto.randomUUID();
    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: col, y: row },
      ...inputSize,
      data: makeData('input.text', inputId, { text: p.inputText }),
    });
    nodes.push({
      id: conceptId,
      type: p.type,
      position: { x: col + (inputSize.width - DEFAULT_NODE_SIZE.width) / 2, y: row + inputSize.height + 30 },
      ...DEFAULT_NODE_SIZE,
      data: makeData(p.type, conceptId, p.overrides),
    });
    edges.push({ id: `${inputId}-${conceptId}`, source: inputId, target: conceptId });
  });

  // Outlier Detector and Statistics (the "embedding distribution" feature,
  // both further down in the all-in-one tour below) are themselves each one
  // node doing several steps internally. These two chains, placed first so
  // they're seen before the shortcut they expand, reproduce that exact math
  // one step at a time, using the same from-scratch functions (centroidOf,
  // euclideanDistance, describe, embeddingHistogram) so the numbers match;
  // the all-in-one nodes below stay exactly as they were, this is an
  // additional view, not a replacement.
  const stepsRow = 40;
  const stepsCols = [40, 320, 600, 880, 1160];
  const stepsNoteId = crypto.randomUUID();
  nodes.push({
    id: stepsNoteId,
    type: 'note',
    position: { x: stepsCols[0], y: stepsRow - 180 },
    width: 1380,
    height: 150,
    data: makeData('note', stepsNoteId, {
      title: 'The same two calculations, one step at a time',
      description:
        "Outlier Detector and Statistics below each do several steps internally in one node, which is simple to use but leaves the actual calculation invisible. Above them, those exact same steps are split into separate nodes: Embed Lines, Centroid, Vector Distance, and Z-Score Flag together reproduce Outlier Detector exactly; Embed Lines feeding Describe Numbers and Histogram reproduces Statistics' embedding distribution exactly. Run this sheet and compare the numbers: they match, because it is the same Go code underneath, just one function per node instead of one node per feature.",
    }),
  });

  const outlierInputId = crypto.randomUUID();
  const outlierEmbedId = crypto.randomUUID();
  const outlierCentroidId = crypto.randomUUID();
  const outlierDistanceId = crypto.randomUUID();
  const outlierZscoreId = crypto.randomUUID();
  nodes.push(
    {
      id: outlierInputId,
      type: 'input.text',
      position: { x: stepsCols[0], y: stepsRow },
      ...inputSize,
      data: makeData('input.text', outlierInputId, { text: animalLines }),
    },
    {
      id: outlierEmbedId,
      type: 'embedLines',
      position: { x: stepsCols[1], y: stepsRow },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedLines', outlierEmbedId),
    },
    {
      id: outlierCentroidId,
      type: 'centroid',
      position: { x: stepsCols[2], y: stepsRow },
      ...DEFAULT_NODE_SIZE,
      data: makeData('centroid', outlierCentroidId),
    },
    {
      id: outlierDistanceId,
      type: 'vectorDistance',
      position: { x: stepsCols[3], y: stepsRow },
      ...DEFAULT_NODE_SIZE,
      data: makeData('vectorDistance', outlierDistanceId),
    },
    {
      id: outlierZscoreId,
      type: 'zscoreFlag',
      position: { x: stepsCols[4], y: stepsRow },
      ...DEFAULT_NODE_SIZE,
      data: makeData('zscoreFlag', outlierZscoreId, { threshold: 1.5 }),
    },
  );
  edges.push(
    { id: `${outlierInputId}-${outlierEmbedId}`, source: outlierInputId, target: outlierEmbedId },
    { id: `${outlierEmbedId}-${outlierCentroidId}`, source: outlierEmbedId, target: outlierCentroidId },
    { id: `${outlierCentroidId}-${outlierDistanceId}`, source: outlierCentroidId, target: outlierDistanceId },
    { id: `${outlierDistanceId}-${outlierZscoreId}`, source: outlierDistanceId, target: outlierZscoreId },
  );

  const statsRow = stepsRow + 260;
  const statsInputId = crypto.randomUUID();
  const statsEmbedId = crypto.randomUUID();
  const statsDescribeId = crypto.randomUUID();
  const statsHistogramId = crypto.randomUUID();
  nodes.push(
    {
      id: statsInputId,
      type: 'input.text',
      position: { x: stepsCols[0], y: statsRow },
      ...inputSize,
      data: makeData('input.text', statsInputId, { text: 'In one sentence, what is cosine similarity?' }),
    },
    {
      id: statsEmbedId,
      type: 'embedLines',
      position: { x: stepsCols[1], y: statsRow },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedLines', statsEmbedId),
    },
    {
      id: statsDescribeId,
      type: 'describeNumbers',
      position: { x: stepsCols[2], y: statsRow - 90 },
      ...DEFAULT_NODE_SIZE,
      data: makeData('describeNumbers', statsDescribeId),
    },
    {
      id: statsHistogramId,
      type: 'histogram',
      position: { x: stepsCols[2], y: statsRow + 170 },
      ...DEFAULT_NODE_SIZE,
      data: makeData('histogram', statsHistogramId),
    },
  );
  edges.push(
    { id: `${statsInputId}-${statsEmbedId}`, source: statsInputId, target: statsEmbedId },
    { id: `${statsEmbedId}-${statsDescribeId}`, source: statsEmbedId, target: statsDescribeId },
    { id: `${statsEmbedId}-${statsHistogramId}`, source: statsEmbedId, target: statsHistogramId },
  );

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// One shared Input feeding all seven Chunker strategies at once, so running
// the flow splits the exact same text seven different ways in a single
// click: the comparison is the point, not any one strategy's own output.
function buildChunkingComparisonFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const text =
    'Climate change refers to long-term shifts in temperatures and weather patterns. Climate change has been ' +
    'driven mainly by human activities since the 1800s, especially the burning of fossil fuels like coal, oil, ' +
    'and gas, which produces greenhouse gas emissions that trap heat in the atmosphere. These emissions are the ' +
    'primary cause of rising global temperatures. Effects of climate change include rising sea levels, more ' +
    'frequent extreme weather events, and disruption to ecosystems worldwide. Reducing emissions and adapting ' +
    'to unavoidable changes are the two main strategies for addressing climate change at a global scale.';

  const inputId = crypto.randomUUID();
  const noteId = crypto.randomUUID();
  const strategies: { strategy: string; col: number; row: number }[] = [
    { strategy: 'fixed', col: 400, row: 40 },
    { strategy: 'sentence', col: 400, row: 220 },
    { strategy: 'recursive', col: 400, row: 400 },
    { strategy: 'markdown', col: 400, row: 580 },
    { strategy: 'python', col: 760, row: 40 },
    { strategy: 'token', col: 760, row: 220 },
    { strategy: 'semantic', col: 760, row: 400 },
  ];

  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: -200 },
      width: 980,
      height: 190,
      data: makeData('note', noteId, {
        title: 'Seven ways to split the same text',
        description:
          "One shared paragraph feeds all seven chunking strategies at once, so a single run shows exactly how differently each one cuts the identical text: Fixed ignores structure entirely and can slice a sentence in half; Sentence never does that but ignores paragraph breaks; Recursive falls back through paragraph, then sentence, then fixed width; Markdown and Python split on structural markers first (headers, class/def); Token sizes by actual BPE token count rather than characters; Semantic cuts where the meaning itself shifts. Challenge: there is no universally correct chunk size or boundary, only trade-offs between preserving structure, staying inside a token budget, and not fragmenting context.",
      }),
    },
    {
      id: inputId,
      type: 'input.text',
      position: { x: 40, y: 300 },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text }),
    },
  ];
  const edges: Edge[] = [];
  for (const s of strategies) {
    const chunkerId = crypto.randomUUID();
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: s.col, y: s.row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: s.strategy }),
    });
    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
  }

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// Six short documents ingested independently, then one query that only a
// hybrid search answers well: two documents share a made-up rare term
// ("ZX9000") a vector-only Retriever has no special reason to weight
// heavily, while the rest are semantically adjacent decoys (embeddings,
// vector search, ANN) sharing meaning but not the literal term. This is the
// exact scenario verified live against the configured LLM provider while building
// Hybrid Retriever: both ZX9000 documents dominate once vector and keyword
// rankings are fused, which a plain Retriever alone wouldn't surface as
// clearly.
function buildHybridRetrieverFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  // Tagged and scoped by that same tag on the query side: without this, a
  // user who already has other documents stored (the RAG starter flow's own
  // chunks, anything else they've ingested) would see this example's fusion
  // list polluted with unrelated matches, muddying the exact comparison the
  // sheet exists to show.
  const demoTag = 'hybrid-demo-example';
  const docs = [
    { id: 'zx1', text: "The ZX9000 widget is Northwind's internal code name for the new embedding pipeline." },
    { id: 'vec1', text: 'Our vector database uses cosine similarity to find semantically related passages.' },
    { id: 'ann1', text: 'Approximate nearest neighbor search speeds up similarity lookups at scale.' },
    { id: 'zx2', text: 'The marketing team renamed the ZX9000 project twice before launch.' },
    { id: 'emb1', text: 'Embeddings capture meaning, not exact wording, which is why synonyms often match well.' },
    { id: 'redis1', text: 'Redis is commonly used to cache frequently repeated database queries.' },
  ];
  // Left to right, one row per document (Input -> Chunker -> Embed+Store),
  // rather than a grid: each row is self-contained, so row spacing only
  // ever has to clear one node's height, not a whole stacked column's.
  const rowHeight = 250;
  const cols = [40, 400, 660];

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: -200 },
      width: 1300,
      height: 160,
      data: makeData('note', noteId, {
        title: 'Where vector search alone falls short',
        description:
          'Six short documents are embedded and stored, then one query ("What is ZX9000?") runs against them. Two documents share a made-up rare term, ZX9000, that a vector-only search has no special reason to weight heavily, while three decoys are semantically adjacent (embeddings, vector search, ANN) without sharing that literal term. Hybrid Retriever runs a BM25 keyword search alongside the vector search and fuses both rankings by Reciprocal Rank Fusion, so the documents that actually mention ZX9000 surface clearly, which a vector-only Retriever would not reliably do.',
      }),
    },
  ];
  const edges: Edge[] = [];
  const embedderIds: string[] = [];
  docs.forEach((d, i) => {
    const row = 40 + i * rowHeight;
    const inputId = crypto.randomUUID();
    const chunkerId = crypto.randomUUID();
    const embedderId = crypto.randomUUID();
    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: cols[0], y: row },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text: d.text, tags: demoTag }),
    });
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    });
    nodes.push({
      id: embedderId,
      type: 'embedder.store',
      position: { x: cols[2], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedder.store', embedderId, { documentId: `hybrid-demo-${d.id}` }),
    });
    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
    edges.push({ id: `${chunkerId}-${embedderId}`, source: chunkerId, target: embedderId });
    embedderIds.push(embedderId);
  });

  // Query and Hybrid Retriever continue the same left-to-right flow,
  // further right, vertically centered against the 6 ingest rows so their
  // converging edges fan in evenly rather than all crossing toward one end.
  const centerY = 40 + ((docs.length - 1) * rowHeight) / 2;
  const queryInputId = crypto.randomUUID();
  const hybridId = crypto.randomUUID();
  nodes.push({
    id: queryInputId,
    type: 'input.text',
    position: { x: 920, y: centerY },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', queryInputId, { text: 'What is ZX9000?', tags: demoTag }),
  });
  nodes.push({
    id: hybridId,
    type: 'hybridRetriever',
    position: { x: 1280, y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('hybridRetriever', hybridId, { topK: 3 }),
  });
  // Ordering edges first (every document must finish embedding before the
  // query runs), the real data edge last — same "last edge's keys win the
  // merge" convention buildDefaultFlow uses, so the query's own text always
  // reaches Hybrid Retriever regardless of embedder.store's own output keys.
  embedderIds.forEach((id) => edges.push({ id: `${id}-${hybridId}`, source: id, target: hybridId }));
  edges.push({ id: `${queryInputId}-${hybridId}`, source: queryInputId, target: hybridId });

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// The exact scenario verified live while building Late Interaction: the
// query asks about a "gadget", a word that never appears in any stored
// document at all. BM25 would find nothing (zero term overlap, same
// "entirely different wording" blind spot the Sparse node's own Learn panel
// demo shows); a vector-only Retriever pools the whole sentence into one
// vector, diluting "widget" among a dozen other words. Late Interaction
// embeds each word on its own, so "gadget" gets compared directly against
// "widget" and nothing else, and finds the semantic match at the token
// level that both other methods would miss or dilute.
function buildLateInteractionFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const demoTag = 'late-interaction-demo';
  const docs = [
    { id: 'zx1', text: "The ZX9000 widget is Northwind's internal code name for the new embedding pipeline." },
    { id: 'vec1', text: 'Our vector database uses cosine similarity to find semantically related passages.' },
    { id: 'redis1', text: 'Redis can cache frequently repeated database queries to cut latency.' },
  ];
  const rowHeight = 250;
  const cols = [40, 400, 660];

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: -200 },
      width: 1300,
      height: 170,
      data: makeData('note', noteId, {
        title: 'A word that never appears in any stored document',
        description:
          'The query asks about a "gadget", a word that appears nowhere in any of the three stored documents at all. Sparse (BM25) would find zero term overlap and return nothing. A vector-only Retriever pools each whole sentence into one vector, so "widget" is just one of a dozen words diluting that sentence\'s overall meaning. Late Interaction embeds every word on its own, so "gadget" gets compared directly against "widget", and nothing else, finding a real token-level semantic match (similarity 0.83) that both other methods miss or dilute. Check the audit panel\'s breakdown field after running this: it shows exactly which stored word each query word matched best.',
      }),
    },
  ];
  const edges: Edge[] = [];
  const embedderIds: string[] = [];
  docs.forEach((d, i) => {
    const row = 40 + i * rowHeight;
    const inputId = crypto.randomUUID();
    const chunkerId = crypto.randomUUID();
    const embedderId = crypto.randomUUID();
    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: cols[0], y: row },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text: d.text, tags: demoTag }),
    });
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    });
    nodes.push({
      id: embedderId,
      type: 'embedder.store',
      position: { x: cols[2], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedder.store', embedderId, { documentId: `late-interaction-demo-${d.id}` }),
    });
    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
    edges.push({ id: `${chunkerId}-${embedderId}`, source: chunkerId, target: embedderId });
    embedderIds.push(embedderId);
  });

  const centerY = 40 + ((docs.length - 1) * rowHeight) / 2;
  const queryInputId = crypto.randomUUID();
  const colbertId = crypto.randomUUID();
  const chatId = crypto.randomUUID();
  nodes.push({
    id: queryInputId,
    type: 'input.text',
    position: { x: 920, y: centerY },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', queryInputId, { text: 'What is the ZX9000 gadget?', tags: demoTag }),
  });
  nodes.push({
    id: colbertId,
    type: 'colbertRetriever',
    position: { x: 1280, y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('colbertRetriever', colbertId, { topK: 2 }),
  });
  nodes.push({
    id: chatId,
    type: 'llm.chat',
    position: { x: 1560, y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('llm.chat', chatId, {
      // Without this, a literal-minded model answers "the context doesn't
      // say", technically correct (no sentence contains the word "gadget")
      // but undercutting the whole demo: the retriever already found the
      // right document by matching the words underneath, at the token
      // level; this just asks the model to carry that same connection
      // through to its final answer instead of getting stuck on wording.
      system:
        'The question may use a different word for something the context calls by another name (for example, it might ask about a "gadget" when the context only mentions a "widget"). Treat those as the same thing. Answer in one short sentence.',
    }),
  });
  embedderIds.forEach((id) => edges.push({ id: `${id}-${colbertId}`, source: id, target: colbertId }));
  edges.push({ id: `${queryInputId}-${colbertId}`, source: queryInputId, target: colbertId });
  edges.push({ id: `${colbertId}-${chatId}`, source: colbertId, target: chatId });

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// One real flow runs through Relevance Scorer then LLM Chat then a
// Faithfulness Checker fed the model's own real answer (expect FAITHFUL); a
// second Faithfulness Checker, fed the exact same retrieved context but a
// deliberately fabricated answer with the wrong year and a made-up dollar
// figure, runs alongside it (expect UNFAITHFUL). Both checkers share one
// retrieval, the exact live-verified scenario this flow is built from, so a
// single run shows both halves of what "faithful" actually means: it is a
// property of the answer against the context, not of the context alone.
function buildRagEvaluationFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const demoTag = 'rag-eval-demo';
  const docs = [
    { id: 'contoso', text: 'Northwind acquired Contoso in 2023. Contoso is headquartered in Munich, Germany.' },
    { id: 'redis', text: 'Redis can cache frequently repeated database queries to cut latency.' },
  ];
  const rowHeight = 250;
  const cols = [40, 300, 560];

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: -220 },
      width: 1600,
      height: 190,
      data: makeData('note', noteId, {
        title: 'Two different questions, checked two different ways',
        description:
          "Relevance Scorer rates each retrieved match against the question: the Contoso fact scores high, the unrelated Redis decoy scores low, and their average reflects how good this retrieval was overall. Two Faithfulness Checkers then run on the exact same retrieved context, side by side: one checks the LLM's own real answer (expect FAITHFUL), the other checks a deliberately fabricated answer with the wrong acquisition year and a made-up dollar figure (expect UNFAITHFUL). Same context both times; only the answer being checked differs. That is the actual point: faithfulness is a property of an answer against its context, not of the context by itself.",
      }),
    },
  ];
  const edges: Edge[] = [];
  const embedderIds: string[] = [];
  docs.forEach((d, i) => {
    const row = 40 + i * rowHeight;
    const inputId = crypto.randomUUID();
    const chunkerId = crypto.randomUUID();
    const embedderId = crypto.randomUUID();
    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: cols[0], y: row },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text: d.text, tags: demoTag }),
    });
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    });
    nodes.push({
      id: embedderId,
      type: 'embedder.store',
      position: { x: cols[2], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedder.store', embedderId, { documentId: `rag-eval-demo-${d.id}` }),
    });
    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
    edges.push({ id: `${chunkerId}-${embedderId}`, source: chunkerId, target: embedderId });
    embedderIds.push(embedderId);
  });

  const centerY = 40 + ((docs.length - 1) * rowHeight) / 2;
  const queryInputId = crypto.randomUUID();
  const retrieverId = crypto.randomUUID();
  const scorerId = crypto.randomUUID();
  const chatId = crypto.randomUUID();
  const faithRealId = crypto.randomUUID();
  const fakeAnswerId = crypto.randomUUID();
  const faithFakeId = crypto.randomUUID();

  nodes.push({
    id: queryInputId,
    type: 'input.text',
    position: { x: 920, y: centerY },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', queryInputId, { text: 'When did Northwind acquire Contoso?', tags: demoTag }),
  });
  nodes.push({
    id: retrieverId,
    type: 'retriever',
    position: { x: 1280, y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('retriever', retrieverId, { topK: 2 }),
  });
  nodes.push({
    id: scorerId,
    type: 'relevanceScorer',
    position: { x: 1560, y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('relevanceScorer', scorerId),
  });
  nodes.push({
    id: chatId,
    type: 'llm.chat',
    position: { x: 1840, y: centerY - 130 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('llm.chat', chatId, { system: 'Answer in one short sentence.' }),
  });
  nodes.push({
    id: faithRealId,
    type: 'faithfulnessChecker',
    position: { x: 2120, y: centerY - 130 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('faithfulnessChecker', faithRealId),
  });
  nodes.push({
    id: fakeAnswerId,
    type: 'input.text',
    position: { x: 1840, y: centerY + 170 },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', fakeAnswerId, {
      text: "Northwind acquired Contoso in 1995 for $10 billion, making it the largest acquisition in the industry's history.",
      tags: demoTag,
    }),
  });
  nodes.push({
    id: faithFakeId,
    type: 'faithfulnessChecker',
    position: { x: 2120, y: centerY + 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('faithfulnessChecker', faithFakeId),
  });

  embedderIds.forEach((id) => edges.push({ id: `${id}-${retrieverId}`, source: id, target: retrieverId }));
  edges.push({ id: `${queryInputId}-${retrieverId}`, source: queryInputId, target: retrieverId });
  edges.push({ id: `${retrieverId}-${scorerId}`, source: retrieverId, target: scorerId });
  edges.push({ id: `${scorerId}-${chatId}`, source: scorerId, target: chatId });
  // Ordering edge first (carries matches/query, plus a "text" that's really
  // the RAG prompt), the real data edge last (overwrites "text" with the
  // actual thing each checker should evaluate): the same "last edge's keys
  // win the merge" convention buildHybridRetrieverFlow and
  // buildSemanticCacheFlow both already use.
  edges.push({ id: `${scorerId}-${faithRealId}`, source: scorerId, target: faithRealId });
  edges.push({ id: `${chatId}-${faithRealId}`, source: chatId, target: faithRealId });
  edges.push({ id: `${scorerId}-${faithFakeId}`, source: scorerId, target: faithFakeId });
  edges.push({ id: `${fakeAnswerId}-${faithFakeId}`, source: fakeAnswerId, target: faithFakeId });

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// Two independent paths share the same three stored documents and the same
// question, verified live while building both nodes: HyDE guesses what the
// answer might look like and embeds that guess; Multi-Query doesn't guess
// the answer at all, it just asks the same question several different ways
// and combines whatever each phrasing finds. Both exist to bridge the same
// gap (a question and its answer are often worded quite differently), by
// two genuinely different mechanisms, which is the actual point of running
// them side by side on identical input.
function buildQueryTransformationFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const demoTag = 'query-transformation-demo';
  const docs = [
    { id: 'contoso', text: 'Northwind acquired Contoso in 2023. Contoso is headquartered in Munich, Germany.' },
    { id: 'vec', text: 'Our vector database uses cosine similarity to find semantically related passages.' },
    { id: 'redis', text: 'Redis can cache frequently repeated database queries to cut latency.' },
  ];
  const rowHeight = 250;
  const cols = [40, 300, 560];

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: 40, y: -220 },
      width: 1620,
      height: 190,
      data: makeData('note', noteId, {
        title: 'Two different ways to close the same gap',
        description:
          "The question asks when Northwind acquired Contoso; the only document that answers it is worded as a statement, not a question, the gap every retrieval method has to cross. HyDE (top path) closes it by guessing: it writes a fabricated passage that sounds like it could be the answer, then embeds that guess instead of the question. Multi-Query (bottom path) closes it without guessing at all: it just asks the same question several different ways and combines whatever each phrasing finds. Run this sheet and compare both final answers against the plain question alone; both correctly land on the Contoso fact, by two genuinely different mechanisms.",
      }),
    },
  ];
  const edges: Edge[] = [];
  const embedderIds: string[] = [];
  docs.forEach((d, i) => {
    const row = 40 + i * rowHeight;
    const inputId = crypto.randomUUID();
    const chunkerId = crypto.randomUUID();
    const embedderId = crypto.randomUUID();
    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: cols[0], y: row },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text: d.text, tags: demoTag }),
    });
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    });
    nodes.push({
      id: embedderId,
      type: 'embedder.store',
      position: { x: cols[2], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedder.store', embedderId, { documentId: `query-transformation-demo-${d.id}` }),
    });
    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
    edges.push({ id: `${chunkerId}-${embedderId}`, source: chunkerId, target: embedderId });
    embedderIds.push(embedderId);
  });

  const centerY = 40 + ((docs.length - 1) * rowHeight) / 2;
  const queryInputId = crypto.randomUUID();
  const hydeId = crypto.randomUUID();
  const retrieverId = crypto.randomUUID();
  const chatAId = crypto.randomUUID();
  const expanderId = crypto.randomUUID();
  const mqrId = crypto.randomUUID();
  const chatBId = crypto.randomUUID();

  nodes.push({
    id: queryInputId,
    type: 'input.text',
    position: { x: 920, y: centerY },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', queryInputId, { text: 'When did Northwind acquire Contoso?', tags: demoTag }),
  });
  nodes.push({
    id: hydeId,
    type: 'hyde',
    position: { x: 1280, y: centerY - 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('hyde', hydeId),
  });
  nodes.push({
    id: retrieverId,
    type: 'retriever',
    position: { x: 1560, y: centerY - 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('retriever', retrieverId, { topK: 2 }),
  });
  nodes.push({
    id: chatAId,
    type: 'llm.chat',
    position: { x: 1840, y: centerY - 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('llm.chat', chatAId, { system: 'Answer in one short sentence.' }),
  });
  nodes.push({
    id: expanderId,
    type: 'queryExpander',
    position: { x: 1280, y: centerY + 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('queryExpander', expanderId, { variantCount: 3 }),
  });
  nodes.push({
    id: mqrId,
    type: 'multiQueryRetriever',
    position: { x: 1560, y: centerY + 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('multiQueryRetriever', mqrId, { topK: 2 }),
  });
  nodes.push({
    id: chatBId,
    type: 'llm.chat',
    position: { x: 1840, y: centerY + 170 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('llm.chat', chatBId, { system: 'Answer in one short sentence.' }),
  });

  embedderIds.forEach((id) => {
    edges.push({ id: `${id}-${retrieverId}`, source: id, target: retrieverId });
    edges.push({ id: `${id}-${mqrId}`, source: id, target: mqrId });
  });
  edges.push({ id: `${queryInputId}-${hydeId}`, source: queryInputId, target: hydeId });
  edges.push({ id: `${hydeId}-${retrieverId}`, source: hydeId, target: retrieverId });
  edges.push({ id: `${retrieverId}-${chatAId}`, source: retrieverId, target: chatAId });
  edges.push({ id: `${queryInputId}-${expanderId}`, source: queryInputId, target: expanderId });
  edges.push({ id: `${expanderId}-${mqrId}`, source: expanderId, target: mqrId });
  edges.push({ id: `${mqrId}-${chatBId}`, source: mqrId, target: chatBId });

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// A single run demonstrates both halves of the cache in one pass: the first
// question is a guaranteed miss (nothing's cached yet), goes through the
// LLM, and gets stored; a second, differently-worded question then checks
// the cache again and finds that stored answer close enough to count as a
// hit, all before the run finishes. A plain ordering edge (no When) from the
// store node to the second check node forces that sequence, the same trick
// buildHybridRetrieverFlow uses to make every ingest chain finish before the
// query node runs.
function buildSemanticCacheFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  // Scoped to its own tag so a user's other cached Q&A pairs (from a prior
  // run of this very sheet, or anything else) can't change which cache
  // entry comes back nearest, the same reason buildHybridRetrieverFlow tags
  // its own documents.
  const demoTag = 'semantic-cache-demo';
  const cols = [40, 400, 660, 1020, 1280, 1640];
  const y = 40;

  const inputAId = crypto.randomUUID();
  const checkAId = crypto.randomUUID();
  const chatAId = crypto.randomUUID();
  const storeAId = crypto.randomUUID();
  const inputBId = crypto.randomUUID();
  const checkBId = crypto.randomUUID();
  const noteId = crypto.randomUUID();

  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: cols[0], y: y - 200 },
      width: 1560,
      height: 150,
      data: makeData('note', noteId, {
        title: 'Catching a paraphrased repeat question',
        description:
          'The same question is asked twice in different words: "What is the capital of France?" and then "what\'s the capital of france?". The first is a guaranteed cache miss, so it goes to the LLM and the answer gets stored; the second checks the cache again and, because it is compared by meaning (cosine similarity) rather than exact text, matches the first question closely enough to count as a hit, returning the stored answer without a second LLM call. Challenge: an exact-match cache only ever catches identical text, missing almost every real repeat, since people rarely type the same sentence twice.',
      }),
    },
    {
      id: inputAId,
      type: 'input.text',
      position: { x: cols[0], y },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputAId, { text: 'What is the capital of France?', tags: demoTag }),
    },
    {
      id: checkAId,
      type: 'semanticCache',
      position: { x: cols[1], y },
      ...nodeSizeFor('semanticCache'),
      data: makeData('semanticCache', checkAId, { mode: 'check' }),
    },
    {
      id: chatAId,
      type: 'llm.chat',
      position: { x: cols[2], y },
      ...nodeSizeFor('llm.chat'),
      data: makeData('llm.chat', chatAId, { system: 'Answer in one short sentence.' }),
    },
    {
      id: storeAId,
      type: 'semanticCache',
      position: { x: cols[3], y },
      ...nodeSizeFor('semanticCache'),
      data: makeData('semanticCache', storeAId, { mode: 'store', tags: demoTag }),
    },
    {
      id: inputBId,
      type: 'input.text',
      position: { x: cols[4], y },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputBId, { text: "what's the capital of france?", tags: demoTag }),
    },
    {
      id: checkBId,
      type: 'semanticCache',
      position: { x: cols[5], y },
      ...nodeSizeFor('semanticCache'),
      data: makeData('semanticCache', checkBId, { mode: 'check', similarityThreshold: 0.85 }),
    },
  ];

  const edges: Edge[] = [
    { id: `${inputAId}-${checkAId}`, source: inputAId, target: checkAId },
    { id: `${checkAId}-${chatAId}`, source: checkAId, target: chatAId, sourceHandle: 'miss', label: 'miss' },
    // Ordering edge first (forwards "query"), real edge last (overwrites
    // "text" with the LLM's actual answer): same "last edge's keys win the
    // merge" convention buildHybridRetrieverFlow uses, so storeA ends up
    // with both the original question and the fresh answer.
    { id: `${checkAId}-${storeAId}`, source: checkAId, target: storeAId, sourceHandle: 'miss', label: 'miss' },
    { id: `${chatAId}-${storeAId}`, source: chatAId, target: storeAId },
    // Ordering-only: guarantees checkB runs after storeA's write lands, so
    // the paraphrase asked later in this same run already finds it cached.
    { id: `${storeAId}-${checkBId}`, source: storeAId, target: checkBId },
    { id: `${inputBId}-${checkBId}`, source: inputBId, target: checkBId },
  ];

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// The exact scenario verified live against the configured LLM provider and a real
// Neo4j instance while building Graph Retriever: one short document states
// four facts, and the query asks a genuinely two-hop question ("what does
// the company that acquired Contoso make?") that no single stated fact answers
// on its own. "Contoso" and "Horizon" never co-occur in any one sentence, only
// through "Northwind" as the shared entity, so hops is set to 2 here
// specifically to make that connection reachable; at hops: 1 the LLM
// correctly reports it doesn't have enough information, which the Learn
// panel's own interactive demo shows directly.
function buildGraphRAGFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const cols = [40, 400, 660, 920, 1280, 1540];
  const y = 40;

  const docInputId = crypto.randomUUID();
  const chunkerId = crypto.randomUUID();
  const extractorId = crypto.randomUUID();
  const queryInputId = crypto.randomUUID();
  const graphRetrieverId = crypto.randomUUID();
  const chatId = crypto.randomUUID();
  const noteId = crypto.randomUUID();

  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: cols[0], y: y - 200 },
      width: 1560,
      height: 160,
      data: makeData('note', noteId, {
        title: 'Facts vector search alone cannot reach',
        description:
          'One short document states four facts about Northwind and Contoso. The query asks a genuinely two-hop question: what products does the company that acquired Contoso make? No single stated fact answers that directly. Contoso and Horizon never co-occur in the same sentence, only through Northwind as the shared entity two hops away. A vector search has nothing to match that connection against; the knowledge graph stores the facts as explicit entity relationships, and Graph Retriever traverses two hops to reach the answer a purely semantic search would miss entirely.',
      }),
    },
    {
      id: docInputId,
      type: 'input.text',
      position: { x: cols[0], y },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', docInputId, {
        text: 'Northwind acquired Contoso in 2023. Contoso is headquartered in Munich, Germany. Northwind is headquartered in Seattle, USA. Horizon is a product made by Northwind.',
      }),
    },
    {
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    },
    {
      id: extractorId,
      type: 'graphExtractor',
      position: { x: cols[2], y },
      ...DEFAULT_NODE_SIZE,
      data: makeData('graphExtractor', extractorId, { documentId: 'graphrag-demo' }),
    },
    {
      id: queryInputId,
      type: 'input.text',
      position: { x: cols[3], y },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', queryInputId, { text: 'What products does the company that acquired Contoso make?' }),
    },
    {
      id: graphRetrieverId,
      type: 'graphRetriever',
      position: { x: cols[4], y },
      ...DEFAULT_NODE_SIZE,
      data: makeData('graphRetriever', graphRetrieverId, { hops: 2, limit: 10 }),
    },
    {
      id: chatId,
      type: 'llm.chat',
      position: { x: cols[5], y },
      ...nodeSizeFor('llm.chat'),
      data: makeData('llm.chat', chatId, { system: 'Answer in one short sentence.' }),
    },
  ];

  const edges: Edge[] = [
    { id: `${docInputId}-${chunkerId}`, source: docInputId, target: chunkerId },
    { id: `${chunkerId}-${extractorId}`, source: chunkerId, target: extractorId },
    // Ordering-only: guarantees every fact is written to the graph before
    // the query's own lookup runs, the same trick buildHybridRetrieverFlow
    // and buildSemanticCacheFlow both use for their own ingest-before-query
    // dependencies.
    { id: `${extractorId}-${graphRetrieverId}`, source: extractorId, target: graphRetrieverId },
    { id: `${queryInputId}-${graphRetrieverId}`, source: queryInputId, target: graphRetrieverId },
    { id: `${graphRetrieverId}-${chatId}`, source: graphRetrieverId, target: chatId },
  ];

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// The concrete answer to "how do you combine Neo4j with vector search to
// improve enterprise RAG": three documents, each independently embedded
// into pgvector *and* extracted into the knowledge graph, then one question
// that only gets fully answered by combining both. The narrative sentence
// (what Northwind does) is squarely vector search's strength: no graph fact
// states it directly, it has to be matched by meaning. The acquirer's own
// product (Horizon) is squarely the graph's strength: it never co-occurs
// with "Contoso" in any one document, only through "Northwind" as the shared
// entity two hops away, the same gap buildGraphRAGFlow demonstrates alone.
// Combine Context is what lets one answer draw on both at once.
function buildEnterpriseRAGFlow(
  updateNodeData: (id: string, key: string, value: unknown) => void,
  deleteNode: (id: string) => void,
  setLearnOpen: (type: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const makeData = (type: string, id: string, overrides?: Record<string, unknown>) => ({
    ...DEFAULT_DATA[type],
    ...overrides,
    onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
    onDelete: () => deleteNode(id),
    onLearn: () => setLearnOpen(type),
  });

  const demoTag = 'enterprise-rag-demo';
  const docs = [
    {
      id: 'narrative',
      text: 'Northwind is a global leader in consumer intelligence and retail measurement, helping brands and retailers understand what shoppers buy and why.',
    },
    { id: 'acquisition', text: 'Northwind acquired Contoso in 2023. Contoso is headquartered in Munich, Germany.' },
    { id: 'product', text: 'Horizon is a retail analytics product made by Northwind.' },
  ];

  const cols = [40, 400, 660, 920, 1180, 1540, 1800];
  const rowHeight = 260;

  const noteId = crypto.randomUUID();
  const nodes: Node[] = [
    {
      id: noteId,
      type: 'note',
      position: { x: cols[0], y: -220 },
      width: 760,
      height: 160,
      data: makeData('note', noteId, {
        title: 'Combining a knowledge graph with vector search',
        description:
          'This flow answers one question two ways at once: "What does Northwind do, and what products does the company that acquired Contoso make?" Vector search finds the narrative sentence by meaning; no stored fact states that directly. The graph finds the Horizon product two hops from "Contoso", through the shared entity "Northwind"; it never co-occurs with "Contoso" in any one document, so vector search alone has nothing to match it against. Combine Context merges both kinds of evidence into one prompt, which is the actual enterprise pattern: let each retrieval method answer the part it is genuinely good at, rather than picking one for the whole system.',
      }),
    },
  ];
  const edges: Edge[] = [];
  const embedderIds: string[] = [];
  const extractorIds: string[] = [];

  docs.forEach((d, i) => {
    const row = i * rowHeight;
    const inputId = crypto.randomUUID();
    const chunkerId = crypto.randomUUID();
    const embedderId = crypto.randomUUID();
    const extractorId = crypto.randomUUID();

    nodes.push({
      id: inputId,
      type: 'input.text',
      position: { x: cols[0], y: row },
      ...nodeSizeFor('input.text'),
      data: makeData('input.text', inputId, { text: d.text, tags: demoTag }),
    });
    nodes.push({
      id: chunkerId,
      type: 'chunker',
      position: { x: cols[1], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('chunker', chunkerId, { strategy: 'fixed', chunkSize: 1000, overlap: 0 }),
    });
    nodes.push({
      id: embedderId,
      type: 'embedder.store',
      position: { x: cols[2], y: row },
      ...DEFAULT_NODE_SIZE,
      data: makeData('embedder.store', embedderId, { documentId: `enterprise-rag-${d.id}` }),
    });
    nodes.push({
      id: extractorId,
      type: 'graphExtractor',
      // Shifted up half a row from its own ingest row: it reads as its own
      // layer feeding the graph side, lined up with vectorRetriever and
      // graphRetriever's rows below rather than tied to the row it came from.
      position: { x: cols[3], y: row - rowHeight / 2 },
      ...DEFAULT_NODE_SIZE,
      data: makeData('graphExtractor', extractorId, { documentId: `enterprise-rag-${d.id}` }),
    });

    edges.push({ id: `${inputId}-${chunkerId}`, source: inputId, target: chunkerId });
    edges.push({ id: `${chunkerId}-${embedderId}`, source: chunkerId, target: embedderId });
    edges.push({ id: `${chunkerId}-${extractorId}`, source: chunkerId, target: extractorId });
    embedderIds.push(embedderId);
    extractorIds.push(extractorId);
  });

  // Query side, further right, vertically centered against the three ingest
  // rows so the fan-out into two retrievers and the fan-in into Combine
  // Context both read as a deliberate shape, not an accident of layout.
  const centerY = ((docs.length - 1) * rowHeight) / 2;
  const queryInputId = crypto.randomUUID();
  const vectorRetrieverId = crypto.randomUUID();
  const graphRetrieverId = crypto.randomUUID();
  const mergerId = crypto.randomUUID();
  const chatId = crypto.randomUUID();

  nodes.push({
    id: queryInputId,
    type: 'input.text',
    // Below all three ingest rows rather than centered among them: it reads
    // as the one thing the whole ingest side feeds into, not another row.
    position: { x: cols[4], y: docs.length * rowHeight },
    ...nodeSizeFor('input.text'),
    data: makeData('input.text', queryInputId, {
      text: 'What does Northwind do, and what products does the company that acquired Contoso make?',
      tags: demoTag,
    }),
  });
  nodes.push({
    id: vectorRetrieverId,
    type: 'retriever',
    position: { x: cols[5], y: centerY - rowHeight / 2 },
    ...DEFAULT_NODE_SIZE,
    data: makeData('retriever', vectorRetrieverId, { topK: 2 }),
  });
  nodes.push({
    id: graphRetrieverId,
    type: 'graphRetriever',
    position: { x: cols[5], y: centerY + rowHeight / 2 },
    ...DEFAULT_NODE_SIZE,
    // Higher than the usual default (10): this demo's graph extraction
    // surfaces 13 facts from just three short documents (the LLM finds
    // more structure in plain prose than you'd guess), and the Cypher
    // query's LIMIT has no relevance ordering before it truncates, caught
    // live when the "Horizon" fact needed to answer the question got cut
    // off at the default limit despite being in the graph the whole time.
    data: makeData('graphRetriever', graphRetrieverId, { hops: 2, limit: 20 }),
  });
  nodes.push({
    id: mergerId,
    type: 'contextMerger',
    position: { x: cols[6], y: centerY },
    ...DEFAULT_NODE_SIZE,
    data: makeData('contextMerger', mergerId),
  });
  nodes.push({
    id: chatId,
    type: 'llm.chat',
    position: { x: cols[6] + 260, y: centerY },
    ...nodeSizeFor('llm.chat'),
    data: makeData('llm.chat', chatId, { system: 'Answer both parts of the question in two short sentences.' }),
  });

  // Ordering edges first (every chunk must finish embedding/extracting
  // before the query runs), the real data edges last, same convention
  // buildHybridRetrieverFlow and buildGraphRAGFlow both use.
  embedderIds.forEach((id) => edges.push({ id: `${id}-${vectorRetrieverId}`, source: id, target: vectorRetrieverId }));
  extractorIds.forEach((id) => edges.push({ id: `${id}-${graphRetrieverId}`, source: id, target: graphRetrieverId }));
  edges.push({ id: `${queryInputId}-${vectorRetrieverId}`, source: queryInputId, target: vectorRetrieverId });
  edges.push({ id: `${queryInputId}-${graphRetrieverId}`, source: queryInputId, target: graphRetrieverId });
  edges.push({ id: `${vectorRetrieverId}-${mergerId}`, source: vectorRetrieverId, target: mergerId });
  edges.push({ id: `${graphRetrieverId}-${mergerId}`, source: graphRetrieverId, target: mergerId });
  edges.push({ id: `${mergerId}-${chatId}`, source: mergerId, target: chatId });

  return { nodes: separateOverlappingNodes(nodes), edges };
}

// Reads live viewport state, so it has to be a component rendered inside
// <ReactFlow>, not a value computed in Canvas (which would need its own
// subscription and re-render the whole canvas tree on every pan/zoom tick).
function InitialViewport() {
  const initialized = useNodesInitialized();
  const applied = useRef(false);
  const { getNodes, setViewport } = useReactFlow();

  useEffect(() => {
    if (!initialized || applied.current) return;
    const currentNodes = getNodes();
    const inputs = currentNodes.filter((node) => node.type === 'input.text');
    const anchor = (inputs.length ? inputs : currentNodes)
      .sort((first, second) => first.position.x - second.position.x || first.position.y - second.position.y)[0];
    if (!anchor) return;
    applied.current = true;
    void setViewport({
      x: DEFAULT_VIEWPORT.x - anchor.position.x * DEFAULT_VIEWPORT.zoom,
      y: DEFAULT_VIEWPORT.y - anchor.position.y * DEFAULT_VIEWPORT.zoom,
      zoom: DEFAULT_VIEWPORT.zoom,
    });
  }, [initialized, getNodes, setViewport]);

  return null;
}

function ZoomIndicator() {
  const { zoom } = useViewport();
  return (
    <Panel position="bottom-left" className="fb-zoom-indicator">
      {Math.round(zoom * 100)}%
    </Panel>
  );
}

interface CanvasProps {
  authUser: AuthUser;
  onLogout: () => void;
}

function Canvas({ authUser, onLogout }: CanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, deleteElements } = useReactFlow();

  const [resultsWidth, setResultsWidth] = useState(() => {
    const saved = Number(localStorage.getItem(RESULTS_WIDTH_KEY));
    return saved >= MIN_RESULTS_WIDTH && saved <= MAX_RESULTS_WIDTH ? saved : 400;
  });
  const resizing = useRef(false);
  // Mirrors resultsWidth synchronously so pointerup can read the just-set
  // value even if it fires before React re-renders with the new state (the
  // pointermove -> setState -> pointerup sequence can land in the same
  // event-loop turn, which would otherwise save a stale width).
  const latestWidthRef = useRef(resultsWidth);

  const onResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    resizing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);
  const onResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing.current) return;
    const next = Math.min(MAX_RESULTS_WIDTH, Math.max(MIN_RESULTS_WIDTH, window.innerWidth - e.clientX));
    latestWidthRef.current = next;
    setResultsWidth(next);
  }, []);
  const onResizePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    resizing.current = false;
    localStorage.setItem(RESULTS_WIDTH_KEY, String(latestWidthRef.current));
    e.currentTarget.releasePointerCapture(e.pointerId);
  }, []);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [record, setRecord] = useState<RunRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  // Not state: aborting doesn't need a re-render of its own, and a ref
  // survives across the run's own lifetime without this component needing
  // to track "is there a controller right now" as separate state.
  const runAbortRef = useRef<AbortController | null>(null);
  const [backendUp, setBackendUp] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [learnOpen, setLearnOpen] = useState<string | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string>('');

  useEffect(() => {
    const poll = () => checkHealth().then(setBackendUp);
    poll();
    const id = setInterval(poll, 8000);
    return () => clearInterval(id);
  }, []);

  const updateNodeData = useCallback(
    (id: string, key: string, value: unknown) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, [key]: value } } : n)),
      );
    },
    [setNodes],
  );

  // A named source handle (Decision's markdown/python/default, Semantic
  // Cache's hit/miss) is otherwise invisible on the edge itself: two edges
  // leaving the same node look identical once drawn, so there's no way to
  // tell which branch either one belongs to just by looking at the canvas.
  // Labeling the edge with its own handle name fixes that for a hand-drawn
  // connection the same way it's fixed for the prebuilt example flows below.
  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((eds) => addEdge(connection.sourceHandle ? { ...connection, label: connection.sourceHandle } : connection, eds)),
    [setEdges],
  );

  // Dragging an already-connected edge's endpoint onto a different handle
  // re-routes it there instead of leaving the original connection in place;
  // reconnectEdge removes the old edge and adds the new one in one step.
  // This is React Flow's own built-in interaction, not something driven by
  // DeletableEdge itself: it only needs onReconnect wired up to work at all.
  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => setEdges((eds) => reconnectEdge(oldEdge, newConnection, eds)),
    [setEdges],
  );

  const deleteNode = useCallback(
    (id: string) => {
      void deleteElements({ nodes: [{ id }] });
    },
    [deleteElements],
  );

  // Restore sheets from localStorage once on mount. Priority order: an
  // existing sheets index (the normal case after this feature's first run);
  // else a legacy single-flow save, migrated into one sheet rather than
  // silently lost; else a brand-new browser, seeded with three concept
  // sheets so a first-time visitor sees a tour of the app, not a blank grid.
  //
  // Guarded by a ref, not just the empty dep array: this body does
  // non-idempotent work (removing the legacy key, minting fresh sheet
  // UUIDs), and React 18 StrictMode replays every mount effect once extra
  // in development. Without the guard, that replay would run the
  // migration/seed branch twice, abandoning the first run's sheets as
  // orphaned localStorage entries and leaving whichever run's async work
  // (the PDF fetch) resolves last as the final state.
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    (async () => {
      try {
        const rawIndex = localStorage.getItem(SHEETS_INDEX_KEY);
        if (rawIndex) {
          const idx = JSON.parse(rawIndex) as { sheets: SheetMeta[]; activeSheetId: string };
          const active = idx.sheets.find((s) => s.id === idx.activeSheetId) ?? idx.sheets[0];
          const content = active ? readSheetContent(active.id) : null;
          setSheets(idx.sheets);
          setActiveSheetId(active?.id ?? '');
          if (content) {
            setNodes(hydrateStoredNodes(content.nodes, updateNodeData, deleteNode, setLearnOpen));
            setEdges(content.edges ?? []);
            setRecord(content.record ?? null);
          }
        } else {
          const legacyRaw = localStorage.getItem(STORAGE_KEY);
          if (legacyRaw) {
            const legacy = JSON.parse(legacyRaw) as StoredFlow;
            const id = crypto.randomUUID();
            localStorage.setItem(sheetStorageKey(id), legacyRaw);
            localStorage.removeItem(STORAGE_KEY);
            setSheets([{ id, name: 'RAG: Ingest + Query' }]);
            setActiveSheetId(id);
            setNodes(hydrateStoredNodes(legacy.nodes, updateNodeData, deleteNode, setLearnOpen));
            setEdges(legacy.edges ?? []);
            setRecord(legacy.record ?? null);
          } else {
            const pdfAttachment = await fetchDefaultPdfAttachment();
            // Ordered by learning priority, not creation order: the full
            // pipeline first (motivates everything else), then the core
            // building block (embeddings) and one ingest step in depth
            // (chunking), then a practical embedding-similarity use case
            // (caching), then retrieval methods simple to advanced (hybrid,
            // then token-level late interaction, then the non-vector graph
            // paradigm), then the capstone that combines vector and graph
            // retrieval, and finally evaluation, since assessing a RAG
            // system only makes sense once there's a system built to assess.
            const ragId = crypto.randomUUID();
            const embedId = crypto.randomUUID();
            const chunkId = crypto.randomUUID();
            const cacheId = crypto.randomUUID();
            const hybridId = crypto.randomUUID();
            const lateInteractionId = crypto.randomUUID();
            const queryTransformationId = crypto.randomUUID();
            const graphId = crypto.randomUUID();
            const enterpriseId = crypto.randomUUID();
            const ragEvaluationId = crypto.randomUUID();
            const rag = buildDefaultFlow(updateNodeData, deleteNode, setLearnOpen, pdfAttachment);
            const embeddings = buildEmbeddingsTourFlow(updateNodeData, deleteNode, setLearnOpen);
            const chunking = buildChunkingComparisonFlow(updateNodeData, deleteNode, setLearnOpen);
            const cache = buildSemanticCacheFlow(updateNodeData, deleteNode, setLearnOpen);
            const hybrid = buildHybridRetrieverFlow(updateNodeData, deleteNode, setLearnOpen);
            const lateInteraction = buildLateInteractionFlow(updateNodeData, deleteNode, setLearnOpen);
            const queryTransformation = buildQueryTransformationFlow(updateNodeData, deleteNode, setLearnOpen);
            const graphRAG = buildGraphRAGFlow(updateNodeData, deleteNode, setLearnOpen);
            const enterpriseRAG = buildEnterpriseRAGFlow(updateNodeData, deleteNode, setLearnOpen);
            const ragEvaluation = buildRagEvaluationFlow(updateNodeData, deleteNode, setLearnOpen);
            writeSheetContent(ragId, rag.nodes, rag.edges, null);
            writeSheetContent(embedId, embeddings.nodes, embeddings.edges, null);
            writeSheetContent(chunkId, chunking.nodes, chunking.edges, null);
            writeSheetContent(cacheId, cache.nodes, cache.edges, null);
            writeSheetContent(hybridId, hybrid.nodes, hybrid.edges, null);
            writeSheetContent(lateInteractionId, lateInteraction.nodes, lateInteraction.edges, null);
            writeSheetContent(queryTransformationId, queryTransformation.nodes, queryTransformation.edges, null);
            writeSheetContent(graphId, graphRAG.nodes, graphRAG.edges, null);
            writeSheetContent(enterpriseId, enterpriseRAG.nodes, enterpriseRAG.edges, null);
            writeSheetContent(ragEvaluationId, ragEvaluation.nodes, ragEvaluation.edges, null);
            setSheets([
              { id: ragId, name: 'RAG: Ingest + Query', template: 'rag' },
              { id: embedId, name: 'Explore Embeddings', template: 'embeddings' },
              { id: chunkId, name: 'Chunking Strategies', template: 'chunking' },
              { id: cacheId, name: 'Semantic Cache', template: 'semanticCache' },
              { id: hybridId, name: 'Hybrid Retriever', template: 'hybrid' },
              { id: lateInteractionId, name: 'Late Interaction (ColBERT)', template: 'lateInteraction' },
              { id: queryTransformationId, name: 'Query Transformation', template: 'queryTransformation' },
              { id: graphId, name: 'Knowledge Graph', template: 'graphRAG' },
              { id: enterpriseId, name: 'Enterprise RAG', template: 'enterpriseRAG' },
              { id: ragEvaluationId, name: 'RAG Evaluation', template: 'ragEvaluation' },
            ]);
            setActiveSheetId(ragId);
            setNodes(rag.nodes);
            setEdges(rag.edges);
          }
        }
      } catch {
        // corrupted or outdated saved state; start fresh rather than crash
      }
      setLoaded(true);
    })();
    // only ever runs once, right after mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the active sheet's content on every change, but only after the
  // initial load above has had a chance to run; otherwise this fires first
  // (with empty state) and wipes out the saved session before it's restored.
  useEffect(() => {
    if (!loaded || !activeSheetId) return;
    writeSheetContent(activeSheetId, nodes, edges, record);
  }, [nodes, edges, record, loaded, activeSheetId]);

  // The sheets index (ordering, names, which one is active) is tiny and
  // changes on its own rhythm (add/close/rename/switch), so it's persisted
  // separately from the per-sheet content above rather than bundled with it.
  useEffect(() => {
    if (!loaded || sheets.length === 0) return;
    localStorage.setItem(SHEETS_INDEX_KEY, JSON.stringify({ sheets, activeSheetId }));
  }, [sheets, activeSheetId, loaded]);

  const handleClear = useCallback(() => {
    setNodes([]);
    setEdges([]);
    setRecord(null);
    setError(null);
  }, [setNodes, setEdges]);

  // Rebuilds and replaces every sheet with the three starter examples, not
  // just the active one — "load example" now means "reset the whole tour,"
  // since that's the only reading of "load all the examples again" that
  // actually restores sheets a user has since edited, renamed, or added to.
  const handleLoadDefault = useCallback(async () => {
    const pdfAttachment = await fetchDefaultPdfAttachment();
    // Same learning-priority order as the mount-effect seed above.
    const ragId = crypto.randomUUID();
    const embedId = crypto.randomUUID();
    const chunkId = crypto.randomUUID();
    const cacheId = crypto.randomUUID();
    const hybridId = crypto.randomUUID();
    const lateInteractionId = crypto.randomUUID();
    const queryTransformationId = crypto.randomUUID();
    const graphId = crypto.randomUUID();
    const enterpriseId = crypto.randomUUID();
    const ragEvaluationId = crypto.randomUUID();
    const rag = buildDefaultFlow(updateNodeData, deleteNode, setLearnOpen, pdfAttachment);
    const embeddings = buildEmbeddingsTourFlow(updateNodeData, deleteNode, setLearnOpen);
    const chunking = buildChunkingComparisonFlow(updateNodeData, deleteNode, setLearnOpen);
    const cache = buildSemanticCacheFlow(updateNodeData, deleteNode, setLearnOpen);
    const hybrid = buildHybridRetrieverFlow(updateNodeData, deleteNode, setLearnOpen);
    const lateInteraction = buildLateInteractionFlow(updateNodeData, deleteNode, setLearnOpen);
    const queryTransformation = buildQueryTransformationFlow(updateNodeData, deleteNode, setLearnOpen);
    const graphRAG = buildGraphRAGFlow(updateNodeData, deleteNode, setLearnOpen);
    const enterpriseRAG = buildEnterpriseRAGFlow(updateNodeData, deleteNode, setLearnOpen);
    const ragEvaluation = buildRagEvaluationFlow(updateNodeData, deleteNode, setLearnOpen);
    writeSheetContent(ragId, rag.nodes, rag.edges, null);
    writeSheetContent(embedId, embeddings.nodes, embeddings.edges, null);
    writeSheetContent(chunkId, chunking.nodes, chunking.edges, null);
    writeSheetContent(cacheId, cache.nodes, cache.edges, null);
    writeSheetContent(hybridId, hybrid.nodes, hybrid.edges, null);
    writeSheetContent(lateInteractionId, lateInteraction.nodes, lateInteraction.edges, null);
    writeSheetContent(queryTransformationId, queryTransformation.nodes, queryTransformation.edges, null);
    writeSheetContent(graphId, graphRAG.nodes, graphRAG.edges, null);
    writeSheetContent(enterpriseId, enterpriseRAG.nodes, enterpriseRAG.edges, null);
    writeSheetContent(ragEvaluationId, ragEvaluation.nodes, ragEvaluation.edges, null);
    const nextSheets: SheetMeta[] = [
      { id: ragId, name: 'RAG: Ingest + Query', template: 'rag' },
      { id: embedId, name: 'Explore Embeddings', template: 'embeddings' },
      { id: chunkId, name: 'Chunking Strategies', template: 'chunking' },
      { id: cacheId, name: 'Semantic Cache', template: 'semanticCache' },
      { id: hybridId, name: 'Hybrid Retriever', template: 'hybrid' },
      { id: lateInteractionId, name: 'Late Interaction (ColBERT)', template: 'lateInteraction' },
      { id: queryTransformationId, name: 'Query Transformation', template: 'queryTransformation' },
      { id: graphId, name: 'Knowledge Graph', template: 'graphRAG' },
      { id: enterpriseId, name: 'Enterprise RAG', template: 'enterpriseRAG' },
      { id: ragEvaluationId, name: 'RAG Evaluation', template: 'ragEvaluation' },
    ];
    const contentById: Record<string, { nodes: Node[]; edges: Edge[] }> = {
      [ragId]: rag,
      [embedId]: embeddings,
      [chunkId]: chunking,
      [cacheId]: cache,
      [hybridId]: hybrid,
      [lateInteractionId]: lateInteraction,
      [queryTransformationId]: queryTransformation,
      [graphId]: graphRAG,
      [enterpriseId]: enterpriseRAG,
      [ragEvaluationId]: ragEvaluation,
    };
    // Reloading every sheet still shouldn't yank the user away from the one
    // they were looking at: land back on whichever new sheet replaced it (by
    // matching template), falling back to the RAG sheet only if the sheet
    // they were on has no equivalent in the fresh set (e.g. a blank sheet).
    const currentTemplate = sheets.find((s) => s.id === activeSheetId)?.template;
    const landingSheet = (currentTemplate && nextSheets.find((s) => s.template === currentTemplate)) || nextSheets[0];
    setSheets((prev) => {
      prev.forEach((s) => localStorage.removeItem(sheetStorageKey(s.id)));
      return nextSheets;
    });
    setActiveSheetId(landingSheet.id);
    const landingContent = contentById[landingSheet.id];
    setNodes(landingContent.nodes);
    setEdges(landingContent.edges);
    setRecord(null);
    setError(null);
  }, [sheets, activeSheetId, setNodes, setEdges, updateNodeData, deleteNode]);

  // Switching sheets never needs to flush the outgoing sheet's content first:
  // the persist effect above already wrote its latest state reactively, on
  // the very render that last changed it, well before this handler can fire.
  const switchToSheet = useCallback(
    (id: string) => {
      if (id === activeSheetId) return;
      const content = readSheetContent(id);
      setActiveSheetId(id);
      setNodes(content ? hydrateStoredNodes(content.nodes, updateNodeData, deleteNode, setLearnOpen) : []);
      setEdges(content?.edges ?? []);
      setRecord(content?.record ?? null);
      setError(null);
    },
    [activeSheetId, setNodes, setEdges, updateNodeData, deleteNode],
  );

  const handleAddSheet = useCallback(
    async (template: 'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation') => {
      if (sheets.length >= MAX_SHEETS) return;
      const id = crypto.randomUUID();
      let content: { nodes: Node[]; edges: Edge[] };
      let name: string;
      switch (template) {
        case 'rag': {
          const pdfAttachment = await fetchDefaultPdfAttachment();
          content = buildDefaultFlow(updateNodeData, deleteNode, setLearnOpen, pdfAttachment);
          name = 'RAG: Ingest + Query';
          break;
        }
        case 'embeddings':
          content = buildEmbeddingsTourFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Explore Embeddings';
          break;
        case 'chunking':
          content = buildChunkingComparisonFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Chunking Strategies';
          break;
        case 'hybrid':
          content = buildHybridRetrieverFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Hybrid Retriever';
          break;
        case 'semanticCache':
          content = buildSemanticCacheFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Semantic Cache';
          break;
        case 'graphRAG':
          content = buildGraphRAGFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Knowledge Graph';
          break;
        case 'enterpriseRAG':
          content = buildEnterpriseRAGFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Enterprise RAG';
          break;
        case 'lateInteraction':
          content = buildLateInteractionFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Late Interaction (ColBERT)';
          break;
        case 'queryTransformation':
          content = buildQueryTransformationFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'Query Transformation';
          break;
        case 'ragEvaluation':
          content = buildRagEvaluationFlow(updateNodeData, deleteNode, setLearnOpen);
          name = 'RAG Evaluation';
          break;
        default:
          content = { nodes: [], edges: [] };
          name = 'Blank canvas';
      }
      writeSheetContent(id, content.nodes, content.edges, null);
      setSheets((prev) => [...prev, { id, name, template }]);
      setActiveSheetId(id);
      setNodes(content.nodes);
      setEdges(content.edges);
      setRecord(null);
      setError(null);
    },
    [sheets.length, setNodes, setEdges, updateNodeData, deleteNode],
  );

  // Takes the id directly rather than reading from state, since it's called
  // from a ConfirmDialog's onConfirm after the id was captured at the moment
  // the close button was clicked.
  const handleCloseSheet = useCallback(
    (id: string) => {
      setSheets((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((s) => s.id !== id);
        localStorage.removeItem(sheetStorageKey(id));
        if (id === activeSheetId) {
          const fallback = next[0];
          const content = readSheetContent(fallback.id);
          setActiveSheetId(fallback.id);
          setNodes(content ? hydrateStoredNodes(content.nodes, updateNodeData, deleteNode, setLearnOpen) : []);
          setEdges(content?.edges ?? []);
          setRecord(content?.record ?? null);
        }
        return next;
      });
    },
    [activeSheetId, setNodes, setEdges, updateNodeData, deleteNode],
  );

  const handleRenameSheet = useCallback((id: string, name: string) => {
    setSheets((prev) => prev.map((s) => (s.id === id ? { ...s, name: name.trim() || s.name } : s)));
  }, []);

  const [closeSheetId, setCloseSheetId] = useState<string | null>(null);
  const [loadExampleConfirmOpen, setLoadExampleConfirmOpen] = useState(false);
  const [loadingExamples, setLoadingExamples] = useState(false);
  const [clearingVectors, setClearingVectors] = useState(false);
  const [clearVectorsConfirmOpen, setClearVectorsConfirmOpen] = useState(false);
  const [clearVectorsResult, setClearVectorsResult] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [clearCacheConfirmOpen, setClearCacheConfirmOpen] = useState(false);
  const [clearCacheResult, setClearCacheResult] = useState<string | null>(null);
  const [view, setView] = useState<'canvas' | 'data'>('canvas');
  const handleClearVectors = useCallback(async () => {
    setClearingVectors(true);
    try {
      const { chunksDeleted, entitiesDeleted, cachedAnswersDeleted } = await clearMyVectors();
      setClearVectorsResult(
        `Deleted ${chunksDeleted} chunk(s), ${entitiesDeleted} graph entities, and ${cachedAnswersDeleted} cached answer(s).`,
      );
    } catch (e) {
      setClearVectorsResult(e instanceof Error ? e.message : String(e));
    } finally {
      setClearingVectors(false);
      setClearVectorsConfirmOpen(false);
    }
  }, []);
  // A lighter-weight reset than Clear my data: only wipes Semantic Cache's
  // own stored answers, for re-testing a check/store flow (want the next
  // run to be a fresh miss again) without also wiping ingested chunks.
  const handleClearCache = useCallback(async () => {
    setClearingCache(true);
    try {
      const { cachedAnswersDeleted } = await clearMyCache();
      setClearCacheResult(`Deleted ${cachedAnswersDeleted} cached answer(s).`);
    } catch (e) {
      setClearCacheResult(e instanceof Error ? e.message : String(e));
    } finally {
      setClearingCache(false);
      setClearCacheConfirmOpen(false);
    }
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData('application/flowbench-node');
      if (!raw) return;

      // The palette sends { type, data? } as JSON so a single node type (e.g.
      // "chunker") can offer several preset variants (fixed/markdown/python…)
      // that differ only in their initial data, not in which component renders.
      let type = '';
      let overrides: Record<string, unknown> | undefined;
      try {
        const parsed = JSON.parse(raw) as { type: string; data?: Record<string, unknown> };
        type = parsed.type;
        overrides = parsed.data;
      } catch {
        type = raw;
      }
      if (!type) return;

      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const id = crypto.randomUUID();
      const newNode: Node = {
        id,
        type,
        position,
        ...nodeSizeFor(type),
        data: {
          ...DEFAULT_DATA[type],
          ...overrides,
          onChange: (key: string, value: unknown) => updateNodeData(id, key, value),
          onDelete: () => deleteNode(id),
          onLearn: () => setLearnOpen(type),
        },
      };
      setNodes((nds) => nds.concat(newNode));
    },
    [screenToFlowPosition, setNodes, updateNodeData, deleteNode],
  );

  // Marks a node as actively in progress the instant the backend reaches
  // it (runFlowStream's onNodeStart), before its own result exists, and
  // animates its incoming edge(s) in the same orange as the border so data
  // visibly flows into whatever's currently computing. Needs no cleanup of
  // its own: applyNodeResult below unconditionally overwrites both the
  // node's className and its incoming edges' style once the real result
  // arrives, keeping both the in-progress and completion animation orange.
  const applyNodeStart = useCallback(
    (nodeId: string) => {
      setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, className: 'fb-node-active' } : n)));
      setEdges((eds) =>
        eds.map((e) => (e.target === nodeId ? { ...e, animated: true, style: { ...e.style, stroke: 'var(--warning)' } } : e)),
      );
    },
    [setNodes, setEdges],
  );

  // Applies one node's real result the moment it arrives (mid-run, via
  // runFlowStream's onNode callback below) and pulses it + its incoming
  // edge(s) briefly in orange: real-time progress, not a replay after the fact. A
  // node skipped by Decision never lights up, which doubles as a second,
  // animated way to see which branch actually ran.
  const applyNodeResult = useCallback(
    (nodeResult: NodeResult) => {
      setNodes((nds) =>
        separateOverlappingNodes(nds.map((n) => {
          if (n.id !== nodeResult.nodeId) return n;
          const text = nodeResult.skipped ? undefined : summarizeOutput(n.type, nodeResult.output);
          const completedStatistics = n.type === 'statistics' && !nodeResult.error && !nodeResult.skipped && nodeResult.output !== undefined;
          const distribution = completedStatistics
            ? nodeResult.output?.distribution
            : undefined;
          return {
            ...n,
            ...(completedStatistics ? {
              width: Math.max(n.width ?? DEFAULT_NODE_SIZE.width, 360),
              height: Math.max(n.height ?? DEFAULT_NODE_SIZE.height, 400),
            } : {}),
            className: 'fb-node-pulse',
            data: {
              ...n.data,
              distribution,
              skewness: completedStatistics ? nodeResult.output?.skewness : undefined,
              mean: completedStatistics ? nodeResult.output?.mean : undefined,
              stdDev: completedStatistics ? nodeResult.output?.stdDev : undefined,
              statisticsSource: completedStatistics ? nodeResult.output?.statisticsSource : undefined,
              vectorCount: completedStatistics ? nodeResult.output?.vectorCount : undefined,
              output: text,
              latencyMs: nodeResult.latencyMs,
              error: nodeResult.error,
              skipped: nodeResult.skipped,
              branch: nodeResult.output?.branch as string | undefined,
            },
          };
        })),
      );
      setEdges((eds) =>
        eds.map((e) => (e.target === nodeResult.nodeId ? { ...e, animated: true, style: { ...e.style, stroke: 'var(--warning)' } } : e)),
      );
      setTimeout(() => {
        setNodes((nds) => nds.map((n) => (n.id === nodeResult.nodeId ? { ...n, className: undefined } : n)));
        setEdges((eds) =>
          eds.map((e) => (e.target === nodeResult.nodeId ? { ...e, animated: false, style: { ...e.style, stroke: '#8a93a8' } } : e)),
        );
      }, 500);
    },
    [setNodes, setEdges],
  );

  // Both the catch-block cleanup below (a dropped or stopped connection)
  // and handleStop need to clear the same "something's stuck mid-flight"
  // state: a node still marked active, or an edge still mid-flow, with no
  // "done" event ever going to arrive to clear them on its own.
  const clearInFlightAnimation = useCallback(() => {
    setNodes((nds) => nds.map((n) => (n.className === 'fb-node-active' ? { ...n, className: undefined } : n)));
    setEdges((eds) =>
      eds.map((e) => (e.style?.stroke === 'var(--warning)' ? { ...e, animated: false, style: { ...e.style, stroke: '#8a93a8' } } : e)),
    );
  }, [setNodes, setEdges]);

  const handleRun = useCallback(async (restartFrom?: string) => {
    if (runAbortRef.current) return;
    if (restartFrom && !record?.runId) {
      setError('Run the full flow first to cache upstream outputs.');
      return;
    }
    setRunning(true);
    setError(null);
    const controller = new AbortController();
    runAbortRef.current = controller;
    // A Note never joins the graph (no handles, so no edge could ever
    // attach to one anyway) and has no backend node type at all; leaving it
    // in would send the backend a node it has no way to run.
    const runnableNodes = nodes.filter((n) => n.type !== 'note');
    const spec: FlowSpec = {
      ...(restartFrom ? { restartFrom, previousRunId: record?.runId } : {}),
      nodes: runnableNodes.map((n) => ({
        id: n.id,
        type: BACKEND_NODE_TYPE[n.type ?? ''] ?? n.type ?? '',
        config: toNodeConfig(n),
      })),
      edges: edges.map((e) => ({ from: e.source, to: e.target, when: e.sourceHandle ?? undefined })),
    };
    try {
      const result = await runFlowStream(spec, applyNodeResult, applyNodeStart, controller.signal);
      setRecord(result);
    } catch (e) {
      // A user-initiated Stop is deliberate, not a failure: surfacing it as
      // a scary error (in red, next to a stack-trace-looking message) would
      // read as something having gone wrong rather than working as asked.
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setError(e instanceof Error ? e.message : String(e));
      }
      clearInFlightAnimation();
    } finally {
      runAbortRef.current = null;
      setRunning(false);
    }
  }, [nodes, edges, record?.runId, applyNodeResult, applyNodeStart, clearInFlightAnimation]);

  // Aborting the fetch also cancels the backend request's own context,
  // which Execute checks between nodes (see engine.Execute) to stop
  // starting any further one — a real stop, not just the canvas giving up
  // on listening.
  const handleStop = useCallback(() => {
    runAbortRef.current?.abort();
  }, []);

  const selectedNodeId = nodes.find((n) => n.selected)?.id ?? null;

  return (
    <div className="fb-app">
      <header className="fb-header">
        <button className="fb-header__title" onClick={() => setView('canvas')} title="Back to the canvas">
          <span className="fb-header__title-icon">
            <GraduationCap size={15} />
          </span>
          <span className="fb-header__title-word">learn-core-ai</span>
        </button>
        <button
          className="fb-clear-button"
          onClick={() => setView((v) => (v === 'canvas' ? 'data' : 'canvas'))}
          title="See every chunk you've stored, as a 2D map and raw rows"
        >
          {view === 'canvas' ? <ScatterChart size={12} /> : <Workflow size={12} />}
          {view === 'canvas' ? 'Visualize' : 'Canvas'}
        </button>
        <div className="fb-header__status">
          <span className={`fb-dot ${backendUp ? 'fb-dot--ok' : 'fb-dot--down'}`} />
          backend {backendUp === null ? 'checking…' : backendUp ? 'connected' : 'unreachable'}
        </div>
        <div className="fb-header__actions">
          {authUser.role === 'admin' && (
            <button className="fb-clear-button" onClick={() => setShowAdmin(true)}>
              <ShieldCheck size={12} />
              Admin
            </button>
          )}
          {view === 'canvas' && (
            <>
              <button
                className="fb-clear-button fb-clear-button--lavender"
                onClick={() => setLoadExampleConfirmOpen(true)}
                title="Reload all ten example sheets, discarding every sheet's current content"
              >
                <Sparkles size={12} />
                Reload Examples
              </button>
              <button
                className="fb-clear-button fb-clear-button--warning"
                onClick={handleClear}
                disabled={nodes.length === 0 && edges.length === 0}
              >
                <Trash2 size={12} />
                Clear canvas
              </button>
            </>
          )}
          <button
            className="fb-clear-button fb-clear-button--danger"
            onClick={() => setClearVectorsConfirmOpen(true)}
            disabled={clearingVectors}
            title="Delete every chunk you've stored in pgvector, every entity in your knowledge graph, and every cached Semantic Cache answer (never anyone else's)"
          >
            <Database size={12} />
            Clear my data
          </button>
          <button
            className="fb-clear-button"
            onClick={() => setClearCacheConfirmOpen(true)}
            disabled={clearingCache}
            title="Delete every answer you've cached in Semantic Cache, leaving your stored chunks untouched"
          >
            <RotateCcw size={12} />
            Reset Run
          </button>
          {view === 'canvas' && running && (
            <button className="fb-run-button fb-run-button--stop" onClick={handleStop} title="Stop this run">
              <Square size={13} />
              Stop
            </button>
          )}
          {view === 'canvas' && (
            <button className="fb-run-button" onClick={() => void handleRun()} disabled={running || nodes.length === 0}>
              <Play size={13} />
              {running ? 'Running…' : 'Run flow'}
            </button>
          )}
          <button className="fb-clear-button" onClick={onLogout} title={authUser.email}>
            <LogOut size={12} />
            Log out
          </button>
        </div>
      </header>
      {view === 'data' ? (
        <div className="fb-body">
          <DataPage />
        </div>
      ) : (
        <div className="fb-body">
          <Palette onLearn={setLearnOpen} />
          <div className="fb-canvas" ref={wrapperRef} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
            <RestartContext.Provider value={{ enabled: !running && !!record?.runId, disabledReason: running ? 'Wait for the current run to finish' : 'Run the full flow first to cache upstream outputs', restart: (nodeId) => { void handleRun(nodeId); } }}>
            <ReactFlow
              key={activeSheetId}
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onReconnect={onReconnect}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              defaultViewport={DEFAULT_VIEWPORT}
              panOnScroll
              panOnScrollMode={PanOnScrollMode.Free}
              zoomOnScroll={false}
              defaultEdgeOptions={{
                markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: '#8a93a8' },
                style: { stroke: '#8a93a8', strokeWidth: 1.5 },
              }}
            >
              <InitialViewport />
              <Background gap={20} size={1} color="#d5d5d9" />
              <Controls showInteractive={false} />
              <ZoomIndicator />
              <MiniMap pannable zoomable />
            </ReactFlow>
            </RestartContext.Provider>
          </div>
          <div
            className="fb-resizer"
            onPointerDown={onResizePointerDown}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            title="Drag to resize"
          >
            <GripVertical size={12} />
          </div>
          <div className="fb-results-wrap" style={{ width: resultsWidth }}>
            <RunPanel record={record} error={error} selectedNodeId={selectedNodeId} />
          </div>
        </div>
      )}
      {view === 'canvas' && (
        <SheetTabs
          sheets={sheets}
          activeSheetId={activeSheetId}
          maxSheets={MAX_SHEETS}
          onSwitch={switchToSheet}
          onRequestClose={setCloseSheetId}
          onRename={handleRenameSheet}
          onAdd={handleAddSheet}
        />
      )}
      {learnOpen && <LearnModal nodeType={learnOpen} onClose={() => setLearnOpen(null)} />}
      {closeSheetId && (
        <ConfirmDialog
          title="Close sheet"
          message={`Close "${sheets.find((s) => s.id === closeSheetId)?.name ?? ''}"? Its canvas content is deleted and can't be undone.`}
          confirmLabel="Close"
          danger
          onConfirm={() => {
            handleCloseSheet(closeSheetId);
            setCloseSheetId(null);
          }}
          onClose={() => setCloseSheetId(null)}
        />
      )}
      {loadExampleConfirmOpen && (
        <ConfirmDialog
          title="Reload Examples"
          message="Reload all ten example sheets? Every sheet, including ones you've added, edited, or renamed, is replaced. This can't be undone."
          confirmLabel="Reload"
          danger
          busy={loadingExamples}
          onConfirm={async () => {
            setLoadingExamples(true);
            try {
              await handleLoadDefault();
            } finally {
              setLoadingExamples(false);
              setLoadExampleConfirmOpen(false);
            }
          }}
          onClose={() => setLoadExampleConfirmOpen(false)}
        />
      )}
      {clearVectorsConfirmOpen && (
        <ConfirmDialog
          title="Clear my data"
          message="Delete every chunk you've stored in the vector store, every entity in your knowledge graph, and every answer you've cached in Semantic Cache? This can't be undone."
          confirmLabel="Delete"
          danger
          busy={clearingVectors}
          onConfirm={handleClearVectors}
          onClose={() => setClearVectorsConfirmOpen(false)}
        />
      )}
      {clearVectorsResult && <ConfirmDialog title="Clear my data" message={clearVectorsResult} onClose={() => setClearVectorsResult(null)} />}
      {clearCacheConfirmOpen && (
        <ConfirmDialog
          title="Reset Run"
          message="Delete every answer you've cached in Semantic Cache? Your stored chunks are untouched. This can't be undone."
          confirmLabel="Reset"
          danger
          busy={clearingCache}
          onConfirm={handleClearCache}
          onClose={() => setClearCacheConfirmOpen(false)}
        />
      )}
      {clearCacheResult && <ConfirmDialog title="Reset Run" message={clearCacheResult} onClose={() => setClearCacheResult(null)} />}
      {showAdmin && <AdminPanel onClose={() => setShowAdmin(false)} />}
    </div>
  );
}

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!authUser) return;
    const idleLimit = 5 * 60 * 1000;
    let lastInput = performance.now();
    let lastSample = lastInput;
    let pending = 0;
    let visible = document.visibilityState === 'visible';
    let disposed = false;

    const send = (milliseconds: number) => {
      void recordActivity(milliseconds).then((authenticated) => {
        if (!authenticated && !disposed) setAuthUser(null);
      }).catch(() => { });
    };
    const sample = () => {
      const now = performance.now();
      if (visible) pending += Math.max(0, Math.min(now, lastInput + idleLimit) - lastSample);
      lastSample = now;
    };
    const flush = () => {
      const milliseconds = Math.min(30000, Math.floor(pending));
      pending = 0;
      if (milliseconds > 0) send(milliseconds);
    };
    const onInput = () => {
      sample();
      lastInput = performance.now();
    };
    const onVisibility = () => {
      sample();
      flush();
      visible = document.visibilityState === 'visible';
      if (visible) lastInput = performance.now();
    };
    const onPageHide = () => {
      sample();
      flush();
      visible = false;
    };
    const inputEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    for (const event of inputEvents) window.addEventListener(event, onInput, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    const timer = window.setInterval(() => {
      sample();
      if (pending >= 15000) flush();
    }, 1000);
    send(0);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      for (const event of inputEvents) window.removeEventListener(event, onInput);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      sample();
      flush();
    };
  }, [authUser]);

  useEffect(() => {
    me()
      .then(setAuthUser)
      .finally(() => setChecking(false));
  }, []);

  const handleLogout = useCallback(async () => {
    await logout();
    setAuthUser(null);
  }, []);

  if (checking) return null;
  if (!authUser) return <LoginPage onAuthenticated={setAuthUser} />;

  return (
    <ReactFlowProvider>
      <Canvas authUser={authUser} onLogout={handleLogout} />
    </ReactFlowProvider>
  );
}
