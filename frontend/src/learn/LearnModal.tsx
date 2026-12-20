import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { BlockMath } from 'react-katex';
import { LEARN_CONTENT } from './content';
import { FlowDiagram } from './FlowDiagram';
import './learn.css';

interface LearnModalProps {
  nodeType: string;
  onClose: () => void;
}

// Parses a lightweight **bold** markdown subset into real <strong> tags.
// content.tsx is plain data, not JSX, so this is how it gets emphasis
// without turning every piece of copy into hand-written markup.
function renderInline(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

export function LearnModal({ nodeType, onClose }: LearnModalProps) {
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

  return (
    <div className="learn-overlay" onClick={onClose}>
      <div className="learn-modal" onClick={(e) => e.stopPropagation()}>
        <div className="learn-modal__header">
          <div>
            <h2>{content.title}</h2>
            <p>{content.tagline}</p>
          </div>
          <button className="learn-modal__close" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>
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
