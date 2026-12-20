import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

function highlightJson(value: unknown): string {
  const json = JSON.stringify(value, null, 2) ?? 'null';
  const escaped = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    (match) => {
      let cls = 'fb-json__number';
      if (/^"/.test(match)) {
        cls = /:$/.test(match) ? 'fb-json__key' : 'fb-json__string';
      } else if (match === 'true' || match === 'false') {
        cls = 'fb-json__bool';
      } else if (match === 'null') {
        cls = 'fb-json__null';
      }
      return `<span class="${cls}">${match}</span>`;
    },
  );
}

function JsonParameter({ name, value, comma }: { name?: string; value: unknown; comma?: boolean }) {
  const contentRef = useRef<HTMLPreElement>(null);
  const contentId = useId();
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(content).lineHeight);
      setLong(content.getBoundingClientRect().height > lineHeight * 6 + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [value]);

  const action = expanded ? 'Collapse' : 'Expand';
  return (
    <div className="fb-json__parameter">
      <div className="fb-json__parameter-heading">
        {name !== undefined && <span className="fb-json__key">{JSON.stringify(name)}:</span>}
        {long && (
          <button type="button" className="fb-json__toggle" aria-expanded={expanded} aria-controls={contentId}
            aria-label={`${action} ${name ?? 'JSON value'}`} title={`${action} ${name ?? 'JSON value'}`}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        )}
      </div>
      <div id={contentId} className={`fb-json__clip${long && !expanded ? ' fb-json__clip--collapsed' : ''}`}>
        <pre ref={contentRef} className="fb-json__value" dangerouslySetInnerHTML={{ __html: highlightJson(value) }} />
      </div>
      {long && !expanded && <span className="fb-json__ellipsis" aria-hidden="true">...</span>}
      {comma && ','}
    </div>
  );
}

function JsonEntry({ name, value, comma }: { name?: string; value: unknown; comma?: boolean }) {
  const array = Array.isArray(value);
  const branch = value !== null && typeof value === 'object'
    && (!array || value.some((entry) => entry !== null && typeof entry === 'object'));
  if (!branch) {
    return <JsonParameter name={name} value={value} comma={comma} />;
  }
  const entries = Object.entries(value);
  return (
    <div className="fb-json__parameter">
      {name !== undefined && <span className="fb-json__key">{JSON.stringify(name)}: </span>}
      {array ? '[' : '{'}
      <div className="fb-json__parameters">
        {entries.map(([key, entry], index) => (
          <JsonEntry key={key} name={array ? undefined : key} value={entry} comma={index < entries.length - 1} />
        ))}
      </div>
      {array ? ']' : '}'}{comma && ','}
    </div>
  );
}

export function JsonOutput({ value }: { value: unknown }) {
  return <div className="fb-json"><JsonEntry value={value} /></div>;
}