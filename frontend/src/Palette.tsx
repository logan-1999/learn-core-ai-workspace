import { useState } from 'react';
import {
  Type,
  MessageSquare,
  Scissors,
  Database,
  Search,
  GitMerge,
  GitCompare,
  Zap,
  Save,
  GitBranch,
  FileSearch,
  FileText,
  ListOrdered,
  Sigma,
  ScatterChart,
  Shapes,
  Network,
  Share2,
  Waypoints,
  Combine,
  StickyNote,
  Hash,
  Rows3,
  Target,
  Ruler,
  Flag,
  Calculator,
  BarChart3,
  Layers3,
  Gauge,
  ShieldCheck,
  Wand2,
  GitFork,
  Merge,
  Sparkles,
  Layers,
  ChevronRight,
  BookOpen,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import './App.css';

interface PaletteLeaf {
  type: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  data?: Record<string, unknown>;
}

// A category never drags onto the canvas itself: clicking it opens a second
// pane listing its children instead, so a group that keeps growing (more
// chunking strategies, more embedding-exploration tools) never makes the
// main list taller, it just has more to pick from one click away.
interface PaletteCategory {
  label: string;
  hint: string;
  icon: LucideIcon;
  children: PaletteLeaf[];
}

type PaletteEntry = PaletteLeaf | PaletteCategory;

function isCategory(entry: PaletteEntry): entry is PaletteCategory {
  return 'children' in entry;
}

const GROUPS: { label: string; items: PaletteEntry[] }[] = [
  {
    label: 'Provide input',
    items: [{
      label: 'Inputs',
      hint: 'Documents, questions, and sample data',
      icon: Type,
      children: [
        { type: 'input.text', label: 'Document', hint: 'For extraction, chunking, and ingestion', icon: FileText,
          data: { text: '', description: 'Document for extraction, chunking, and ingestion.' } },
        { type: 'input.text', label: 'Question', hint: 'For retrieval, caching, or LLM Chat', icon: Search,
          data: { text: 'What is cosine similarity?', description: 'Question for retrieval, caching, or LLM Chat.' } },
        { type: 'input.text', label: 'Sentence', hint: 'For similarity and embedding statistics', icon: Type,
          data: { text: 'A puppy is a baby dog.', description: 'Sentence for similarity and embedding statistics.' } },
        { type: 'input.text', label: 'Text list', hint: 'One item per line for clustering and outliers', icon: ListOrdered,
          data: { text: 'A puppy is a baby dog.\nA kitten is a baby cat.\nParis is the capital of France.', description: 'One item per line for clustering and outlier detection.' } },
        { type: 'input.text', label: 'Search corpus', hint: 'A larger text list for ANN benchmarking', icon: Network,
          data: {
            description: 'Corpus to benchmark nearest-neighbor search.',
            text: [
              'A puppy is a baby dog.', 'A kitten is a baby cat.', 'A foal is a baby horse.', 'A calf is a baby cow.',
              'Paris is the capital of France.', 'Tokyo is the capital of Japan.', 'Berlin is the capital of Germany.',
              'Python is a popular programming language.', 'JavaScript runs in every web browser.', 'Go compiles to a single static binary.',
            ].join('\n'),
          } },
        { type: 'input.text', label: 'Tokenization text', hint: 'Repeated words for learning BPE merges', icon: Hash,
          data: { text: 'the cat sat on the mat the cat ran the dog sat on the mat the dog ran', description: 'Repeated words for learning and inspecting BPE token merges.' } },
      ],
    }],
  },
  {
    label: 'Ingest a document',
    items: [
      { type: 'extractor', label: 'Extract Text', hint: 'Reads an attached PDF/image/file', icon: FileSearch },
      { type: 'decision', label: 'Decision', hint: 'Routes by content type, at run time', icon: GitBranch },
      {
        label: 'Chunker',
        hint: '7 splitting strategies',
        icon: Scissors,
        children: [
          { type: 'chunker', label: 'Fixed', hint: 'Sliding window, fixed overlap', icon: Scissors, data: { strategy: 'fixed' } },
          { type: 'chunker', label: 'Sentence', hint: 'Never cuts a sentence in half', icon: Scissors, data: { strategy: 'sentence' } },
          {
            type: 'chunker',
            label: 'Recursive',
            hint: 'Paragraph, then sentence, then fixed',
            icon: Scissors,
            data: { strategy: 'recursive' },
          },
          {
            type: 'chunker',
            label: 'Markdown',
            hint: "LangChain-style: splits on headers first",
            icon: Scissors,
            data: { strategy: 'markdown' },
          },
          {
            type: 'chunker',
            label: 'Python',
            hint: "LangChain-style: splits on class/def first",
            icon: Scissors,
            data: { strategy: 'python' },
          },
          {
            type: 'chunker',
            label: 'Token',
            hint: 'Sized by BPE token count, not characters',
            icon: Hash,
            data: { strategy: 'token' },
          },
          {
            type: 'chunker',
            label: 'Semantic',
            hint: 'Cuts where meaning shifts, via embeddings',
            icon: Sparkles,
            data: { strategy: 'semantic' },
          },
        ],
      },
      { type: 'embedder.store', label: 'Embed + Store', hint: 'Writes to pgvector', icon: Database },
      { type: 'graphExtractor', label: 'Knowledge Graph', hint: 'LLM-extracted facts, written to Neo4j', icon: Share2 },
    ],
  },
  {
    label: 'Retrieve & Respond',
    items: [
      {
        label: 'Retriever',
        hint: '6 ways to find an answer',
        icon: Search,
        children: [
          { type: 'retriever', label: 'Vector', hint: 'Reads from pgvector', icon: Search },
          { type: 'sparseRetriever', label: 'Sparse (BM25)', hint: 'Keyword relevance alone, no embedding', icon: Hash },
          { type: 'hybridRetriever', label: 'Hybrid', hint: 'Vector + BM25 keyword search, fused by rank', icon: GitMerge },
          { type: 'graphRetriever', label: 'Graph', hint: 'Multi-hop facts from the knowledge graph', icon: Waypoints },
          { type: 'colbertRetriever', label: 'Late Interaction (ColBERT)', hint: 'One vector per token, matched token by token', icon: Layers3 },
          { type: 'multiQueryRetriever', label: 'Multi-Query', hint: 'Searches with several rephrasings, fused by rank', icon: Merge },
        ],
      },
      {
        label: 'Transform the query',
        hint: 'Change what gets embedded, before retrieval',
        icon: Wand2,
        children: [
          { type: 'hyde', label: 'HyDE', hint: 'Embeds a hypothetical answer instead of the question', icon: Wand2 },
          { type: 'queryExpander', label: 'Query Expander', hint: 'Generates rephrasings, feeds Multi-Query Retriever', icon: GitFork },
        ],
      },
      { type: 'reranker', label: 'Reranker', hint: 'LLM-scored re-sort of matches', icon: ListOrdered },
      { type: 'contextMerger', label: 'Combine Context', hint: 'Merges vector matches with graph facts into one prompt', icon: Combine },
      {
        label: 'Semantic Cache',
        hint: 'Skip the LLM on a near-duplicate question',
        icon: Zap,
        children: [
          {
            type: 'semanticCache',
            label: 'Check cache',
            hint: 'Before the LLM call: hit routes around it, miss continues',
            icon: Zap,
            data: { mode: 'check' },
          },
          {
            type: 'semanticCache',
            label: 'Store answer',
            hint: "After the LLM call: records the answer it just gave",
            icon: Save,
            data: { mode: 'store' },
          },
        ],
      },
      { type: 'llm.chat', label: 'LLM Chat', hint: 'Calls your configured LLM', icon: MessageSquare },
    ],
  },
  {
    label: 'Evaluate a RAG flow',
    items: [
      { type: 'relevanceScorer', label: 'Relevance Scorer', hint: 'Scores each retrieved match 0-10 against the query', icon: Gauge },
      { type: 'faithfulnessChecker', label: 'Faithfulness Checker', hint: "Checks the LLM's answer against the retrieved context", icon: ShieldCheck },
    ],
  },
  {
    label: 'Explore embeddings',
    items: [
      {
        label: 'Embedding tools',
        hint: 'Similarity, stats, outliers, clustering, ANN, BPE',
        icon: Layers,
        children: [
          { type: 'similarity', label: 'Similarity', hint: 'Cosine / Euclidean / Manhattan', icon: GitCompare },
          { type: 'statistics', label: 'Statistics', hint: "An embedding's own mean/variance/skew/kurtosis", icon: Sigma },
          { type: 'outlier', label: 'Outlier Detector', hint: 'Flags the line farthest from the rest, by z-score', icon: ScatterChart },
          { type: 'clustering', label: 'Clustering', hint: 'Groups lines into k clusters with k-means', icon: Shapes },
          { type: 'ann', label: 'ANN Benchmark', hint: 'Brute force vs IVF-Flat vs HNSW, same query', icon: Network },
          { type: 'tokenizer', label: 'Tokenizer (BPE)', hint: 'Learns merges from the text itself, no embedding call', icon: Hash },
        ],
      },
      {
        label: 'Step by step',
        hint: "Statistics and Outlier Detector's own math, as separate nodes",
        icon: Rows3,
        children: [
          { type: 'embedLines', label: 'Embed Lines', hint: 'Splits text into lines, embeds each one', icon: Rows3 },
          { type: 'centroid', label: 'Centroid', hint: 'Component-wise mean of a set of vectors', icon: Target },
          { type: 'vectorDistance', label: 'Vector Distance', hint: "Each vector's Euclidean distance to a reference", icon: Ruler },
          { type: 'zscoreFlag', label: 'Z-Score Flag', hint: 'Flags values far from the mean, by z-score', icon: Flag },
          { type: 'describeNumbers', label: 'Describe Numbers', hint: 'Mean, variance, stdDev, skewness, kurtosis', icon: Calculator },
          { type: 'histogram', label: 'Histogram', hint: 'Bins a list of numbers into 16 buckets', icon: BarChart3 },
        ],
      },
    ],
  },
  {
    label: 'Document this canvas',
    items: [
      { type: 'note', label: 'Note', hint: "Never runs, just explains what this flow shows", icon: StickyNote },
    ],
  },
];

function onLeafDragStart(e: React.DragEvent, item: PaletteLeaf) {
  e.dataTransfer.setData('application/flowbench-node', JSON.stringify({ type: item.type, data: item.data }));
  e.dataTransfer.effectAllowed = 'move';
}

function PaletteLeafRow({ item, onLearn }: { item: PaletteLeaf; onLearn: (type: string) => void }) {
  const Icon = item.icon;
  return (
    <div className="fb-palette__item" draggable onDragStart={(e) => onLeafDragStart(e, item)}>
      <Icon size={11} />
      <div className="fb-palette__item-text">
        <div className="fb-palette__item-label">{item.label}</div>
        <div className="fb-palette__item-hint">{item.hint}</div>
      </div>
      <button
        type="button"
        className="fb-palette__item-learn"
        title={`Learn about ${item.label}`}
        onClick={(e) => {
          e.stopPropagation();
          onLearn(item.type);
        }}
      >
        <BookOpen size={14} />
      </button>
    </div>
  );
}

function PaletteCategoryRow({ item, active, onToggle }: { item: PaletteCategory; active: boolean; onToggle: () => void }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      className={`fb-palette__item fb-palette__item--branch${active ? ' fb-palette__item--active' : ''}`}
      onClick={onToggle}
    >
      <Icon size={11} />
      <div className="fb-palette__item-text">
        <div className="fb-palette__item-label">{item.label}</div>
        <div className="fb-palette__item-hint">{item.hint}</div>
      </div>
      <ChevronRight size={10} className="fb-palette__item-chevron" />
    </button>
  );
}

interface PaletteProps {
  // Opens the Learn modal for a node type directly from the palette, so
  // reading about a node doesn't require dragging it onto the canvas first.
  onLearn: (type: string) => void;
}

export function Palette({ onLearn }: PaletteProps) {
  // Which category's children are showing in the second pane, if any. Only
  // one at a time: picking a different category swaps the pane's contents
  // rather than stacking several open panes.
  const [active, setActive] = useState<PaletteCategory | null>(null);

  const toggle = (category: PaletteCategory) => {
    setActive((curr) => (curr === category ? null : category));
  };

  return (
    <>
      <aside className="fb-palette">
        <h2 className="fb-palette__title">Components</h2>
        <p className="fb-palette__hint">Drag onto the canvas</p>
        {GROUPS.map((group) => (
          <div key={group.label} className="fb-palette__group">
            <h3 className="fb-palette__group-label">{group.label}</h3>
            {group.items.map((item, i) =>
              isCategory(item) ? (
                <PaletteCategoryRow
                  key={`${group.label}-${item.label}-${i}`}
                  item={item}
                  active={active === item}
                  onToggle={() => toggle(item)}
                />
              ) : (
                <PaletteLeafRow key={`${group.label}-${item.type}-${i}`} item={item} onLearn={onLearn} />
              ),
            )}
          </div>
        ))}
      </aside>
      {active && (
        <aside className="fb-palette fb-palette--secondary">
          <div className="fb-palette__secondary-header">
            <div>
              <h2 className="fb-palette__title">{active.label}</h2>
              <p className="fb-palette__hint">{active.hint}</p>
            </div>
            <button type="button" className="fb-palette__secondary-close" onClick={() => setActive(null)} title="Close">
              <X size={14} />
            </button>
          </div>
          {active.children.map((child, i) => (
            <PaletteLeafRow key={`${active.label}-${child.label}-${i}`} item={child} onLearn={onLearn} />
          ))}
        </aside>
      )}
    </>
  );
}
