import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import './nodes.css';

interface TagPair {
  key: string;
  value: string;
}

// The backend only ever sees one comma-separated string (parsed into a flat
// tag list, "env:dev" and "env" both just opaque tags to it); key/value is
// purely a UI convenience for building that string without hand-typing
// commas, so parsing/stringifying lives here rather than changing what's
// actually sent.
function parseTagString(s: string | undefined): TagPair[] {
  if (!s) return [];
  return s
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => {
      const colon = part.indexOf(':');
      if (colon === -1) return { key: part, value: '' };
      return { key: part.slice(0, colon).trim(), value: part.slice(colon + 1).trim() };
    });
}

function stringifyTagPairs(pairs: TagPair[]): string {
  return pairs
    .filter((p) => p.key.trim() !== '')
    .map((p) => (p.value.trim() ? `${p.key.trim()}:${p.value.trim()}` : p.key.trim()))
    .join(',');
}

export function TagEditor({ value, onChange, label, defaultRow = false }: {
  value: string | undefined;
  onChange: (v: string) => void;
  label: string;
  defaultRow?: boolean;
}) {
  // Pairs live in their own state rather than being re-derived from `value`
  // on every render: stringifyTagPairs drops any row with an empty key (a
  // tag needs at least a key to mean anything), so a freshly-added blank
  // row would otherwise vanish the instant it round-tripped back through
  // the parsed string, before there was ever a chance to type into it.
  const [pairs, setPairs] = useState<TagPair[]>(() => {
    const parsed = parseTagString(value);
    return parsed.length || !defaultRow ? parsed : [{ key: '', value: '' }];
  });

  const commit = (next: TagPair[]) => {
    setPairs(next);
    onChange(stringifyTagPairs(next));
  };
  const updatePair = (i: number, field: 'key' | 'value', v: string) => {
    commit(pairs.map((p, idx) => (idx === i ? { ...p, [field]: v } : p)));
  };
  const addRow = () => commit([...pairs, { key: '', value: '' }]);
  const removeRow = (i: number) => commit(pairs.filter((_, idx) => idx !== i));

  return (
    <div className="fb-node__tags">
      <div className="fb-node__tags-header">
        <span>{label}</span>
        <button type="button" className="fb-node__tags-add" onClick={addRow} title="Add a tag">
          <Plus size={9} />
        </button>
      </div>
      {pairs.map((p, i) => (
        <div className="fb-node__tags-row" key={i}>
          <input
            className="fb-node__tags-key nodrag"
            placeholder="key"
            aria-label={`${label} key ${i + 1}`}
            value={p.key}
            onChange={(e) => updatePair(i, 'key', e.target.value)}
          />
          <span className="fb-node__tags-sep">:</span>
          <input
            className="fb-node__tags-value nodrag"
            placeholder="value"
            aria-label={`${label} value ${i + 1}`}
            value={p.value}
            onChange={(e) => updatePair(i, 'value', e.target.value)}
          />
          <button type="button" className="fb-node__tags-remove" onClick={() => removeRow(i)} title="Remove this tag">
            <X size={8} />
          </button>
        </div>
      ))}
    </div>
  );
}
