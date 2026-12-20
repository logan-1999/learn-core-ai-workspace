// Mirrors the backend chunker (backend/internal/nodes/chunker.go) exactly,
// so the Learn demo shows the real mechanism, not an approximation of it.

export type ChunkStrategy = 'fixed' | 'sentence' | 'recursive' | 'markdown' | 'python';

export interface ChunkRange {
  start: number;
  end: number;
  index: number;
}

export function computeChunks(text: string, size: number, overlap: number): ChunkRange[] {
  if (text.length === 0) return [];
  const step = Math.max(1, size - overlap);
  const ranges: ChunkRange[] = [];
  for (let i = 0; i < text.length; i += step) {
    const end = Math.min(i + size, text.length);
    ranges.push({ start: i, end, index: ranges.length });
    if (end === text.length) break;
  }

  // Avoid a tiny trailing fragment (e.g. a lone trailing period left over
  // when a slightly-oversized sentence falls back to fixed slicing from
  // chunkRecursive): fold a much-shorter-than-usual last window into the
  // one before it instead of returning it as its own near-empty chunk.
  if (ranges.length > 1) {
    const last = ranges[ranges.length - 1];
    if (last.end - last.start < size / 3) {
      ranges[ranges.length - 2].end = last.end;
      ranges.pop();
    }
  }
  return ranges;
}

// Simplified sentence boundary detector: splits after ./!/? followed by
// whitespace. Doesn't know "Dr." isn't a sentence end; good enough to show
// the difference from fixed-width slicing.
const SENTENCE_END_RE = /[.!?]+\s+/g;

export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  let match: RegExpExecArray | null;
  SENTENCE_END_RE.lastIndex = 0;
  while ((match = SENTENCE_END_RE.exec(text))) {
    const end = match.index + match[0].length;
    sentences.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

export function chunkBySentence(text: string, maxSize: number): string[] {
  const sentences = splitSentences(text);
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (current.length > 0 && current.length + 1 + s.length > maxSize) {
      chunks.push(current);
      current = '';
    }
    current = current.length > 0 ? `${current} ${s}` : s;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function chunkFixedFlat(text: string, size: number, overlap: number): string[] {
  return computeChunks(text, size, overlap).map((r) => text.slice(r.start, r.end));
}

export function chunkRecursive(text: string, maxSize: number): string[] {
  const paragraphs = text.split('\n\n');
  const chunks: string[] = [];
  for (const raw of paragraphs) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length <= maxSize) {
      chunks.push(p);
    } else {
      chunks.push(...chunkBySentence(p, maxSize));
    }
  }
  const final: string[] = [];
  for (const c of chunks) {
    if (c.length <= maxSize) final.push(c);
    else final.push(...chunkFixedFlat(c, maxSize, 0));
  }
  return final;
}

// markdownSeparators and pythonSeparators mirror LangChain's
// RecursiveCharacterTextSplitter.from_language(): structural boundaries kept
// intact, tried most-meaningful first, falling back to a less meaningful one
// only when a piece is still too big to keep whole.
export const markdownSeparators = ['\n## ', '\n### ', '\n#### ', '\n\n', '\n', ' '];
export const pythonSeparators = ['\nclass ', '\ndef ', '\n\n', '\n', ' '];

// splitKeepPrefix splits text on sep like String.split, but keeps sep
// attached to the front of each piece after the first, so a boundary like
// "\n## " (a markdown heading) or "\ndef " (a Python signature) stays with
// its own section instead of being thrown away like a plain split would.
function splitKeepPrefix(text: string, sep: string): string[] {
  const parts = text.split(sep);
  const pieces: string[] = [];
  parts.forEach((p, i) => {
    if (i === 0) {
      if (p) pieces.push(p);
      return;
    }
    pieces.push(sep + p);
  });
  return pieces;
}

// splitRecursive mirrors backend/internal/nodes/chunker.go's splitRecursive:
// given an ordered list of separators (most structure-preserving first),
// split on the first one and greedily pack the resulting pieces back
// together up to maxSize; a piece still too big on its own recurses into the
// remaining separators instead of being forced through the current one.
export function splitRecursive(text: string, maxSize: number, separators: string[]): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxSize) return [trimmed];
  if (separators.length === 0) return chunkFixedFlat(trimmed, maxSize, 0);

  const [sep, ...rest] = separators;
  const pieces = splitKeepPrefix(trimmed, sep);

  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current.length > 0) {
      chunks.push(current.trim());
      current = '';
    }
  };
  for (const raw of pieces) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length > maxSize) {
      flush();
      chunks.push(...splitRecursive(p, maxSize, rest));
      continue;
    }
    const grown = current.length > 0 ? current.length + 1 + p.length : p.length;
    if (grown > maxSize) flush();
    current = current.length > 0 ? `${current} ${p}` : p;
  }
  flush();
  return chunks;
}

export function chunkMarkdown(text: string, maxSize: number): string[] {
  return splitRecursive(text, maxSize, markdownSeparators);
}

export function chunkPython(text: string, maxSize: number): string[] {
  return splitRecursive(text, maxSize, pythonSeparators);
}
