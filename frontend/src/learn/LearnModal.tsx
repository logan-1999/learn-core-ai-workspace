import { useEffect, useState, type ReactNode } from 'react';
import { Code2, X } from 'lucide-react';
import { BlockMath } from 'react-katex';
import { openNotebook } from '../api';
import { LEARN_CONTENT } from './content';
import { FlowDiagram } from './FlowDiagram';
import './learn.css';

interface LearnModalProps {
  nodeType: string;
  nodeConfig?: Record<string, unknown>;
  onClose: () => void;
}

// Parses a lightweight **bold** markdown subset into real <strong> tags.
// content.tsx is plain data, not JSX, so this is how it gets emphasis
// without turning every piece of copy into hand-written markup.
function renderInline(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

export function LearnModal({ nodeType, nodeConfig, onClose }: LearnModalProps) {
  const [openingNb, setOpeningNb] = useState(false);
  const [nbError, setNbError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const content = LEARN_CONTENT[nodeType];
  if (!content) return null;
  const Demo = content.Demo;

  const handleOpenJupyter = async () => {
    setNbError(null);
    setOpeningNb(true);
    try {
      const res = await openNotebook(nodeType, nodeConfig ?? {}, content.title);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setNbError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpeningNb(false);
    }
  };

  return (
    <div className="learn-overlay" onClick={onClose}>
      <div className="learn-modal" onClick={(e) => e.stopPropagation()}>
        <div className="learn-modal__header">
          <div>
            <h2>{content.title}</h2>
            <p>{content.tagline}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="learn-modal__jupyter"
              onClick={() => void handleOpenJupyter()}
              disabled={openingNb}
              title="Open a prefilled step-by-step Jupyter notebook for this algorithm"
            >
              <Code2 size={13} /> {openingNb ? 'Opening…' : 'Open in Jupyter'}
            </button>
            <button className="learn-modal__close" onClick={onClose} title="Close">
              <X size={16} />
            </button>
          </div>
        </div>
        {nbError && (
          <div style={{ padding: '8px 20px', background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
            {nbError}
          </div>
        )}
        <div className="learn-modal__body">
          {content.sections.map((s) => {
            const paragraphs = Array.isArray(s.body) ? s.body : s.body ? [s.body] : [];
            return (
              <div key={s.heading} className="learn-section">
                <h3>{s.heading}</h3>
                {paragraphs.map((p, i) => (
                  <p key={i}>{renderInline(p)}</p>
                ))}
                {s.diagram && <FlowDiagram {...s.diagram} />}
                {s.pseudocode && s.pseudocode.length > 0 && (
                  <ol className="learn-pseudocode">
                    {s.pseudocode.map((step, i) => (
                      <li key={i}>{renderInline(step)}</li>
                    ))}
                  </ol>
                )}
                {s.formula && (
                  <div className="learn-formula">
                    <BlockMath math={s.formula} />
                    {s.formulaNote && <div className="learn-formula__note">{renderInline(s.formulaNote)}</div>}
                  </div>
                )}
                {s.bullets && s.bullets.length > 0 && (
                  <ul className="learn-bullets">
                    {s.bullets.map((b, i) => (
                      <li key={i}>{renderInline(b)}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {Demo && (
            <div className="learn-section">
              <h3>See it</h3>
              <Demo />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
