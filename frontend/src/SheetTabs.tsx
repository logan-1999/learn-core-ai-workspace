import { useState } from 'react';
import { Plus, X, Workflow, Layers, Scissors, LayoutGrid, GitMerge, Zap, Share2, Combine, Layers3, ShieldCheck, Wand2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface SheetMeta {
  id: string;
  name: string;
  template?: 'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation';
}

// Same icons the Palette already uses for these exact concepts (Layers for
// "Embedding tools", Scissors for "Chunker", GitMerge for Hybrid Retriever,
// Zap for Semantic Cache), so a sheet's tab reads as the same idea wherever
// it shows up, not a second icon vocabulary to learn.
const TEMPLATE_ICON: Record<'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation', LucideIcon> = {
  blank: LayoutGrid,
  rag: Workflow,
  embeddings: Layers,
  chunking: Scissors,
  hybrid: GitMerge,
  semanticCache: Zap,
  graphRAG: Share2,
  enterpriseRAG: Combine,
  lateInteraction: Layers3,
  ragEvaluation: ShieldCheck,
  queryTransformation: Wand2,
};

const TEMPLATES: {
  key: 'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation';
  label: string;
  hint: string;
  icon: LucideIcon;
}[] = [
  { key: 'blank', label: 'Blank canvas', hint: 'Start from nothing', icon: LayoutGrid },
  // Learning-priority order below, not alphabetical or creation order: the
  // full pipeline first, then the core building block and one ingest step
  // in depth, a practical embedding-similarity use case, retrieval methods
  // simple to advanced, the capstone combining two of them, then evaluation.
  { key: 'rag', label: 'RAG: Ingest + Query', hint: 'Chunk, embed, retrieve, rerank, chat', icon: Workflow },
  { key: 'embeddings', label: 'Explore Embeddings', hint: 'Similarity, stats, outliers, clustering, ANN, BPE', icon: Layers },
  { key: 'chunking', label: 'Chunking Strategies', hint: 'One input, all seven splitters side by side', icon: Scissors },
  { key: 'semanticCache', label: 'Semantic Cache', hint: 'Skip the LLM on a near-duplicate question', icon: Zap },
  { key: 'hybrid', label: 'Hybrid Retriever', hint: 'Vector + keyword search, fused by rank', icon: GitMerge },
  { key: 'lateInteraction', label: 'Late Interaction (ColBERT)', hint: 'Matches a query to a document token by token', icon: Layers3 },
  { key: 'queryTransformation', label: 'Query Transformation', hint: 'HyDE and Multi-Query, side by side', icon: Wand2 },
  { key: 'graphRAG', label: 'Knowledge Graph', hint: 'Multi-hop facts from Neo4j, not vector similarity', icon: Share2 },
  { key: 'enterpriseRAG', label: 'Enterprise RAG', hint: 'Combines vector search with the knowledge graph', icon: Combine },
  { key: 'ragEvaluation', label: 'RAG Evaluation', hint: 'Scores retrieval relevance and checks answer faithfulness', icon: ShieldCheck },
];

interface SheetTabsProps {
  sheets: SheetMeta[];
  activeSheetId: string;
  maxSheets: number;
  onSwitch: (id: string) => void;
  onRequestClose: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onAdd: (template: 'blank' | 'rag' | 'embeddings' | 'chunking' | 'hybrid' | 'semanticCache' | 'graphRAG' | 'enterpriseRAG' | 'lateInteraction' | 'ragEvaluation' | 'queryTransformation') => void;
}

// Bottom tab strip, Excel-style: click a tab to switch, double-click its
// name to rename in place, "x" to close (hidden once only one sheet is
// left — there must always be at least one canvas), "+" to pick a template
// for a new sheet, disabled once maxSheets is reached.
export function SheetTabs({ sheets, activeSheetId, maxSheets, onSwitch, onRequestClose, onRename, onAdd }: SheetTabsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const startEditing = (s: SheetMeta) => {
    setEditingId(s.id);
    setEditingValue(s.name);
  };
  const commitEditing = () => {
    if (editingId) onRename(editingId, editingValue);
    setEditingId(null);
  };

  return (
    <div className="sheet-tabs">
      <div className="sheet-tabs__list">
        {sheets.map((s) => {
          const Icon = TEMPLATE_ICON[s.template ?? 'blank'];
          return (
          <div
            key={s.id}
            className={`sheet-tabs__tab ${s.id === activeSheetId ? 'sheet-tabs__tab--active' : ''}`}
            onClick={() => onSwitch(s.id)}
          >
            <Icon size={12} className="sheet-tabs__icon" />
            {editingId === s.id ? (
              <input
                className="sheet-tabs__rename-input"
                value={editingValue}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setEditingValue(e.target.value)}
                onBlur={commitEditing}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEditing();
                  if (e.key === 'Escape') setEditingId(null);
                }}
              />
            ) : (
              <span className="sheet-tabs__name" onDoubleClick={() => startEditing(s)} title="Double-click to rename">
                {s.name}
              </span>
            )}
            {sheets.length > 1 && (
              <button
                className="sheet-tabs__close"
                title="Close sheet"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestClose(s.id);
                }}
              >
                <X size={11} />
              </button>
            )}
          </div>
          );
        })}
      </div>
      <div className="sheet-tabs__add-wrap">
        <button
          className="sheet-tabs__add"
          title={sheets.length >= maxSheets ? `Maximum ${maxSheets} sheets` : 'Add a sheet'}
          disabled={sheets.length >= maxSheets}
          onClick={() => setAddMenuOpen((v) => !v)}
        >
          <Plus size={13} />
        </button>
        {addMenuOpen && (
          <>
            <div className="sheet-tabs__backdrop" onClick={() => setAddMenuOpen(false)} />
            <div className="sheet-tabs__menu">
              {TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  className="sheet-tabs__menu-item"
                  onClick={() => {
                    onAdd(t.key);
                    setAddMenuOpen(false);
                  }}
                >
                  <t.icon size={13} className="sheet-tabs__menu-item-icon" />
                  <span className="sheet-tabs__menu-item-text">
                    <span className="sheet-tabs__menu-item-label">{t.label}</span>
                    <span className="sheet-tabs__menu-item-hint">{t.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
