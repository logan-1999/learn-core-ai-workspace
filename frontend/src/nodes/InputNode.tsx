import { useRef, useState } from 'react';
import { Handle, Position, useNodeConnections, useNodesData, type NodeProps } from '@xyflow/react';
import { Type, BookOpen, X, Pencil, Paperclip, Loader2, FileText } from 'lucide-react';
import { NodeFrame } from './NodeFrame';
import { TagEditor } from './TagEditor';
import './nodes.css';

export interface InputNodeData {
  text: string;
  fileName?: string;
  fileData?: string;
  tags?: string;
  description?: string;
  output?: string;
  latencyMs?: number;
  error?: string;
  onChange: (key: string, value: unknown) => void;
  onDelete: () => void;
  onLearn: () => void;
  [key: string]: unknown;
}

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.bmp,.tiff,.tif,.webp,.txt,.md,.markdown,.py';

const INPUT_PURPOSES: Record<string, string> = {
  extractor: 'Document for text extraction and ingestion.',
  chunker: 'Document text to split into searchable chunks.',
  decision: 'Document to route by content type.',
  'embedder.store': 'Text to embed and store for retrieval.',
  retriever: 'Question used to search stored documents.',
  sparseRetriever: 'Question used for keyword search.',
  hybridRetriever: 'Question used for keyword and vector search.',
  graphRetriever: 'Question used to search the knowledge graph.',
  graphExtractor: 'Document used to extract entities and relationships.',
  semanticCache: 'Question checked against cached answers.',
  'llm.chat': 'Prompt sent directly to the language model.',
  similarity: 'Sentence used for embedding similarity comparison.',
  statistics: 'Text whose embedding distribution will be measured.',
  outlier: 'One item per line for outlier detection.',
  clustering: 'One item per line to group into clusters.',
  ann: 'Corpus to benchmark nearest-neighbor search.',
  tokenizer: 'Text used to learn and inspect BPE tokens.',
};

// Reads the file into base64 entirely client-side: no server round trip at
// attach time, since the file isn't being read yet, just carried. An
// Extract Text node downstream does the actual reading, when the flow runs.
export function readFileAsBase64(file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    reader.onload = () => {
      const result = reader.result as string;
      // readAsDataURL yields "data:<mime>;base64,<data>"; the backend only
      // wants the raw base64 payload after the comma.
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function InputNode({ data, selected }: NodeProps) {
  const d = data as InputNodeData;
  const connections = useNodeConnections({ handleType: 'source' });
  const targets = useNodesData(connections.map((connection) => connection.target));
  const purposes = [...new Set(targets.map((target) => INPUT_PURPOSES[target.type ?? '']).filter(Boolean))];
  const description = purposes.join(' ') || d.description || (d.fileName
    ? 'Document for text extraction and ingestion.'
    : 'Source text or a question for the connected workflow.');
  const fileRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const reading = progress !== null;

  const handleFile = async (file: File) => {
    setProgress(0);
    try {
      const base64 = await readFileAsBase64(file, setProgress);
      d.onChange('fileName', file.name);
      d.onChange('fileData', base64);
    } finally {
      setProgress(null);
    }
  };

  const clearFile = () => {
    d.onChange('fileName', undefined);
    d.onChange('fileData', undefined);
  };

  return (
    <>
      <NodeFrame selected={selected} />
      <div className="fb-node">
        <div className="fb-node__header">
          <Type size={10} />
          <span>Input</span>
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleFile(file);
            }}
          />
          <button
            className="fb-node__learn fb-node__upload"
            onClick={() => fileRef.current?.click()}
            title="Attach a PDF, image, or text file"
            disabled={reading}
          >
            {reading ? <Loader2 size={9} className="fb-spin" /> : <Paperclip size={9} />}
          </button>
          <button className="fb-node__learn" onClick={d.onLearn} title="Learn about this node">
            <BookOpen size={9} />
          </button>
          <button className="fb-node__delete" onClick={d.onDelete} title="Delete node">
            <X size={9} />
          </button>
        </div>
        <p className="fb-node__description">{description}</p>
        {reading && (
          <div className="fb-node__upload-progress" title={`Reading file: ${progress}%`}>
            <div className="fb-node__upload-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        )}
        {d.fileName && (
          <div className="fb-node__attachment">
            <FileText size={10} />
            <span className="fb-node__attachment-name" title={d.fileName}>
              {d.fileName}
            </span>
            <button className="fb-node__attachment-remove" onClick={clearFile} title="Remove attachment">
              <X size={9} />
            </button>
          </div>
        )}
        <div className="fb-node__field-wrap">
          <textarea
            className="fb-node__field nodrag"
            value={d.text ?? ''}
            placeholder={
              d.fileName ? 'Connect an Extract Text node downstream to read the attached file…' : 'Text to send downstream, or attach a file…'
            }
            onChange={(e) => d.onChange('text', e.target.value)}
          />
          <Pencil size={9} className="fb-node__field-icon" />
        </div>
        <TagEditor label="tags" value={d.tags} onChange={(v) => d.onChange('tags', v)} defaultRow />
        {d.output !== undefined && <div className="fb-node__output">{d.output}</div>}
        <Handle type="source" position={Position.Right} />
      </div>
    </>
  );
}
