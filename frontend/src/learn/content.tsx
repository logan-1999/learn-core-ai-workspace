import type { ComponentType } from 'react';
import { ChunkerDemo } from './ChunkerDemo';
import { EmbedderDemo } from './EmbedderDemo';
import { RetrieverDemo } from './RetrieverDemo';
import { SparseRetrieverDemo } from './SparseRetrieverDemo';
import { HybridRetrieverDemo } from './HybridRetrieverDemo';
import { SemanticCacheDemo } from './SemanticCacheDemo';
import { GraphRetrieverDemo } from './GraphRetrieverDemo';
import { SimilarityDemo } from './SimilarityDemo';
import { StatisticsDemo } from './StatisticsDemo';
import { OutlierDemo } from './OutlierDemo';
import { ClusteringDemo } from './ClusteringDemo';
import { AnnDemo } from './AnnDemo';
import { TokenizerDemo } from './TokenizerDemo';
import type { FlowDiagramSpec } from './FlowDiagram';

export interface LearnSection {
  heading: string;
  body?: string | string[];
  formula?: string;
  formulaNote?: string;
  bullets?: string[];
  diagram?: FlowDiagramSpec;
  // Numbered implementation steps, for a section describing an actual
  // procedure (a loop, a fallback chain, an iterate-until-converged
  // algorithm) rather than a single formula evaluation. Describes what this
  // node's own Go code does, not a textbook version of the algorithm.
  pseudocode?: string[];
}

export interface LearnContent {
  title: string;
  tagline: string;
  sections: LearnSection[];
  Demo?: ComponentType;
}

// Every node follows the same opening order: What is this, Why is it
// needed, Where it fits in a flow, How is it done, then whatever
// node-specific detail follows.

export const LEARN_CONTENT: Record<string, LearnContent> = {
  'input.text': {
    title: 'Input',
    tagline: 'The starting value for a flow.',
    sections: [
      {
        heading: 'What',
        body: "A plain text box, or a file attached with the paperclip button. Either way it's a starting point; it doesn't process anything itself.",
      },
      {
        heading: 'Why',
        body: 'Every flow needs a starting point. The same **Input** node works for several very different jobs: a document to ingest, a question to ask, or now a PDF/image/text file to read.',
      },
      {
        heading: 'Where it fits',
        body: 'Always the very first node of whatever it starts: nothing ever feeds into an Input node. It appears in all three parts of this canvas, each time meaning something different: the document in **Ingest a document** (feeding Extract Text or a Chunker), the question in **Ask a question** (feeding Retriever), and a sentence or a few lines of text in **Explore embeddings** (feeding Similarity, Statistics, Outlier Detector, Clustering, or ANN Benchmark).',
        diagram: { current: 'Input', after: ['Extract Text / Chunker', 'Retriever', 'Similarity / Statistics / Outlier / Clustering / ANN'] },
      },
      {
        heading: 'How',
        body: [
          'Typed text is passed through exactly as typed, as the **text** output, with no processing.',
          'An attached file is passed through completely unread, as **fileName** and **fileData** (its raw bytes, base64-encoded so they can travel through the same JSON the rest of a flow run uses). Attaching a file does not read it: the file stays exactly what it is (a PDF stays a PDF) until something downstream actually opens it.',
        ],
      },
      {
        heading: 'Why not extract on attach',
        body: 'It would be simpler to just extract the text the moment you attach a file. This app deliberately does not, for the same reason Chunker and Embed+Store are separate nodes instead of one: "the file arrived" and "the file got read" are two different, inspectable steps. See the **Extract Text** node.',
      },
      {
        heading: 'Try changing it',
        body: 'Swap the text for your own document or question, or attach a file and connect it to an Extract Text node, then re-run the flow and watch how the downstream nodes react differently.',
      },
    ],
  },

  extractor: {
    title: 'Extract Text',
    tagline: 'Reads an attached file into plain text.',
    sections: [
      {
        heading: 'What',
        body: 'Turns an Input node\'s attached file into plain text, as a **separate** step from attaching it. If no file is attached, it passes through whatever typed **text** it received unchanged, so it is harmless to leave in a flow fed by pasted text.',
      },
      {
        heading: 'Why',
        body: "An attached PDF or image is just bytes until something reads it. Keeping that read as its own node means it shows up in the audit trail with its own latency, the same as every other step, instead of happening invisibly the instant a file is attached.",
      },
      {
        heading: 'Where it fits',
        body: "Right after an Input node that might have a file attached, and right before whatever reads its plain-text output next, typically a Decision node or a Chunker. It belongs only in the **Ingest a document** part of a flow: a question's Input in **Ask a question**, or a sentence/lines of text in **Explore embeddings**, never has a file attached, so Extract Text has nothing to do there.",
        diagram: { before: ['Input (file attached)'], current: 'Extract Text', after: ['Decision', 'Chunker'] },
      },
      {
        heading: 'How',
        bullets: [
          '**PDF**: parsed with a pure-Go PDF reader (no external process). Works for text-based PDFs; a scanned, image-only PDF comes back empty, the same limitation any non-OCR PDF extractor has.',
          '**Image** (png/jpg/gif/bmp/tiff/webp): run through the system Tesseract OCR binary. This is not implemented from scratch, the same way this app calls your configured LLM/embedding API instead of training a model: OCR is its own multi-year research field, not the lesson here.',
          '**Text-like** (.txt, .md, .py, or no extension): read verbatim. A markdown file\'s headers and a Python file\'s `def`/`class` lines are already exactly the plain text the **Decision** node\'s classifier and the Chunker\'s markdown/python strategies look for.',
        ],
      },
      {
        heading: 'What if you skip it',
        body: 'Connect an Input node with an attached file straight into a Chunker without an Extract Text node in between, and the Chunker will fail with "no input text": the file never got read, so there is no text to chunk.',
      },
    ],
  },

  decision: {
    title: 'Decision',
    tagline: 'Routes a flow down exactly one path, chosen at run time.',
    sections: [
      {
        heading: 'What',
        body: 'Looks at the incoming text, picks one of a few built-in **branches** (`markdown`, `python`, or `default`), and sends the flow down only the path connected to that branch. The other branches, and anything only reachable through them, never run at all.',
      },
      {
        heading: 'Why',
        body: [
          "Picking a Chunker variant from the left palette is a choice made once, when you *build* the flow. A **Decision** node makes that same kind of choice automatically, every time the flow *runs*, based on whatever document actually comes in.",
          'That matters once a flow needs to handle more than one kind of input: a markdown doc and a Python file should not be chunked the same way, but you may not know in advance which one a given run will get.',
        ],
      },
      {
        heading: 'Where it fits',
        body: 'Sits after Extract Text (or directly after Input, if nothing is attached) and before however many Chunker variants you want it routing between, in the **Ingest a document** part of a flow. Its three output handles each lead to a different downstream branch; it has no place in **Ask a question** or **Explore embeddings**, since both of those feed a single, already-known kind of text.',
        diagram: { before: ['Extract Text'], current: 'Decision', after: ['Chunker (markdown)', 'Chunker (python)', 'Chunker (default)'] },
      },
      {
        heading: 'How',
        body: "Each of the node's three output handles is labeled with a branch name. Draw an edge from the handle whose label matches the content you want it to catch (e.g. the `python` handle into a Chunker set to the **python** strategy). When the flow runs, the engine only takes the edge whose label matches the branch the Decision node actually picked; every other edge out of this node goes inactive for that run, and whatever sits only behind an inactive edge is skipped, shown on canvas with a muted \"skipped\" note instead of an error.",
      },
      {
        heading: 'How the branch is picked',
        bullets: [
          '**python**: the text contains a telltale like `def `, `class `, or an indented `def ` (a method inside a class).',
          '**markdown**: the text starts with `#`, or contains a `##`/`###` heading or a fenced code block.',
          "**default**: neither pattern matched, so it falls through to whatever the `default` handle leads to.",
        ],
      },
      {
        heading: 'Why this needs engine support',
        body: "Every other node in this app always runs once the flow reaches it. A Decision node is different: it needs the *engine itself* to understand that an edge can be conditionally active, and to skip a node when none of its incoming edges are active, cascading that skip to whatever comes after it too. That is a real change to how the flow executor works, not just a new node type.",
      },
    ],
  },

  chunker: {
    title: 'Chunker',
    tagline: 'Splits long text into pieces small enough to embed well.',
    sections: [
      {
        heading: 'What',
        body: '**Chunking** is the step that breaks a long piece of text into smaller pieces, called **chunks**, before anything gets embedded.',
      },
      {
        heading: 'Why',
        body: [
          'A RAG pipeline cannot embed or search a whole document efficiently. One embedding vector has to summarize the *entire* text into a single point in space, so a ten-page document and one sentence from it would get squeezed into equally blurry vectors, losing exactly the detail retrieval needs.',
          'Chunking fixes this by handing the **Embed + Store** node small, focused pieces instead, so the **Retriever** can later point at the specific chunk that answers a question, rather than the whole document.',
        ],
      },
      {
        heading: 'Where it fits',
        body: "Between Extract Text (or Input/Decision) and Embed + Store, in the **Ingest a document** part of a flow. It takes whole document text in and emits a list of chunk strings out; Embed + Store is the only node built to read that shape, so Chunker should feed it directly rather than Retriever or LLM Chat.",
        diagram: { before: ['Extract Text / Decision'], current: 'Chunker', after: ['Embed + Store'] },
      },
      {
        heading: 'How',
        body: 'Seven different strategies decide exactly where to cut, picked with the **strategy** dropdown on the node, or by dragging the specific variant you want straight from the **Chunker** group in the left palette:',
        bullets: [
          '**fixed**: slides a fixed-width window over the raw characters. Can cut a sentence, or a word, in half wherever the window happens to land. Simple and predictable, nothing more.',
          "**sentence**: never cuts mid-sentence. Packs whole sentences into a chunk until the next one would cross the size limit, but doesn't care about paragraph breaks.",
          '**recursive**: respects document structure first. A paragraph that already fits becomes one chunk, untouched. Only an oversized paragraph gets split further, by sentence, and only an oversized "sentence" falls back to fixed-width slicing. Same idea as LangChain\'s RecursiveCharacterTextSplitter: try the most structure-preserving cut first, fall back only when forced to.',
          "**markdown**: tries to cut on `## ` / `### ` header boundaries first, so a section's heading stays attached to its own content. Falls back to blank lines, then single lines, then plain word-width slicing only when a section is still too big. Mirrors LangChain's `RecursiveCharacterTextSplitter.from_language(Language.MARKDOWN)`.",
          '**python**: tries to cut on `class ` / `def ` boundaries first, so a function or class definition stays attached to its own body instead of getting split mid-function. Same fallback chain as markdown underneath. Mirrors `from_language(Language.PYTHON)`.',
          '**token**: the same sliding window as fixed, but sized in BPE tokens (trained on the text itself, same as the **Tokenizer** node) instead of raw characters. This is what real production chunkers actually size by, since token count, not character count, is what a context window or a per-token cost actually measures.',
          '**semantic**: embeds every sentence and cuts wherever consecutive sentences become dissimilar, a genuine topic shift, rather than cutting by size or structure at all.',
        ],
      },
      {
        heading: 'How the structure-preserving strategies actually fall back',
        body: "“Try the most structure-preserving cut first, fall back only when forced to” is a real two-step procedure, not just a one-line idea. **recursive** runs its own simple version:",
        pseudocode: [
          'Split the text on blank lines ("\\n\\n") into paragraphs.',
          'For each paragraph: if it already fits within chunk size, keep it as one chunk, untouched.',
          'Otherwise, split that paragraph by sentence instead.',
          'For each resulting piece: if it still fits, keep it; otherwise fall back to plain fixed-width slicing (zero overlap) as the last resort.',
        ],
      },
      {
        heading: 'How markdown and python share one fallback engine',
        body: [
          "markdown and python both run the same procedure, only the ordered list of separators differs: markdown tries `\\n## `, `\\n### `, `\\n#### `, blank lines, single lines, then plain spaces; python tries `\\nclass `, `\\ndef `, blank lines, single lines, then plain spaces.",
          'Unlike recursive\'s fixed two levels, this engine recurses through the *entire* separator list, always preferring the most structure-preserving option still available:',
        ],
        pseudocode: [
          'If the whole text already fits within chunk size, return it as one chunk.',
          'If no separators are left to try, fall back to plain fixed-width slicing.',
          'Otherwise take the first separator in the list and split the text on it, keeping the separator attached to the front of each piece after the first (so a heading stays with its own section).',
          'Pack consecutive pieces into a growing chunk until the next piece would overflow chunk size, then start a new chunk.',
          'Any single piece that is already too big on its own gets flushed immediately and recursively re-split, but only using the *remaining*, less-preferred separators, never jumping back to a separator already tried.',
        ],
      },
      {
        heading: 'How the fixed (and token) window slides',
        body: 'Both windowed strategies move forward by **step** units each time a new chunk starts, characters for fixed, tokens for token:',
        formula: '\\text{step} = \\text{chunk\\_size} - \\text{overlap}',
        formulaNote: 'a smaller step (more overlap) means more chunks, more redundancy, and less chance of losing a sentence (or a whole idea) at a boundary.',
      },
      {
        heading: 'How semantic chunking decides where to cut',
        body: "A boundary forms wherever a sentence's embedding stops resembling the one before it, by cosine similarity, same metric the **Retriever** itself ranks by:",
        formula: '\\text{cut after sentence } i \\iff \\cos(\\,\\text{embed}(s_{i-1}),\\ \\text{embed}(s_i)\\,) < \\text{threshold}',
        formulaNote: "chunk size still applies underneath as a safety cap, so one long semantically-coherent stretch can't grow without bound even if nothing ever drops below the threshold.",
      },
      {
        heading: 'Where overlap helps',
        body: 'A fixed-width (or token) cut can split a sentence, or an idea, so neither half makes sense alone, which genuinely hurts retrieval quality. Overlap is a cheaper partial fix for these two windowed strategies only: the sentence still gets cut, but at least a nearby chunk also contains the other half.',
      },
      {
        heading: 'What if you change it',
        bullets: [
          'Bigger **chunk size**: fewer, more context-rich chunks, but a retrieved chunk may mix irrelevant text in with the relevant sentence.',
          'Smaller **chunk size**: more precise retrieval, but a chunk may lack enough context to answer alone.',
          'Lower the **similarity cutoff** (semantic only): fewer, larger chunks, since it takes a bigger topic shift to trigger a cut. Raise it and even a small shift in wording can split a chunk.',
          "Switching strategy costs nothing extra, with one exception: **semantic** calls the embedding model once per sentence, so a long document costs proportionally more API calls than any of the other six, which are pure local computation.",
        ],
      },
    ],
    Demo: ChunkerDemo,
  },

  'embedder.store': {
    title: 'Embed + Store',
    tagline: 'Turns text into a vector, writes it to pgvector.',
    sections: [
      {
        heading: 'What',
        body: "Turns a chunk of text into an **embedding**, a list of numbers that stands in for its meaning, and saves it to the database alongside the original text.",
        formula: '\\text{embed}(\\text{text}) = v, \\quad v \\in \\mathbb{R}^{1536}',
      },
      {
        heading: 'Why',
        body: "Without this step there is nothing to search against. A **Retriever** can only find relevant chunks later if they were embedded and stored first; this node is what makes a document retrievable at all.",
      },
      {
        heading: 'Where it fits',
        body: "The last node of the **Ingest a document** part of a flow, fed directly by a Chunker (or several, behind a Decision node). Nothing downstream needs its output within the same run; an edge from it into Retriever, if one exists, is there only to force ordering so ingestion finishes before the query half runs, not because Retriever actually reads anything this node outputs.",
        diagram: { before: ['Chunker'], current: 'Embed + Store', after: ['pgvector'] },
      },
      {
        heading: 'How',
        body: "Sends each chunk to your configured embedding model (for example **text-embedding-3-small** with **1536** dimensions, or a local model like **nomic-embed-text** with **768** dimensions) and stores the returned vector in **pgvector**.",
      },
      {
        heading: 'Why dimension count matters',
        body: "This isn't a setting you usually pick yourself—it's fixed by the embedding model's architecture (though some models support truncating dimensions). For example, **text-embedding-3-small** outputs 1536 numbers, **nomic-embed-text** outputs 768, and **text-embedding-3-large** outputs 3072. More dimensions can capture more nuance, but cost more to store and make nearest-neighbor search slower, so model designers pick a size that balances fidelity against cost. This app stores vectors with dynamic dimensions in pgvector, so any model works—just clear your vector store when switching models with different dimensions.",
      },
      {
        heading: 'How storage works',
        body: 'Each dimension is a 32-bit float, 4 bytes. One vector costs:',
        formula: '1536 \\times 4\\text{ bytes} = 6{,}144\\text{ bytes}',
        formulaNote: 'pgvector stores this as a native column type, and can build an index (HNSW or IVFFlat) over it for fast approximate search instead of comparing against every row one by one.',
      },
      {
        heading: 'What if you change it',
        body: "Re-running the same ingest flow embeds and inserts again; nothing stops duplicates. That's intentionally simple for now. A real system would check whether the chunk already exists first (a later phase: **Document Lifecycle**).",
      },
    ],
    Demo: EmbedderDemo,
  },

  retriever: {
    title: 'Retriever',
    tagline: 'Finds the closest stored chunks to a query.',
    sections: [
      {
        heading: 'What',
        body: 'Takes a question and finds the most relevant previously-stored chunks that might answer it.',
      },
      {
        heading: 'Why',
        body: 'An LLM on its own only knows what it was trained on. Retrieval is what injects relevant facts from your own documents into the prompt before asking the model to answer, grounding the response in real stored content instead of the model\'s memory alone.',
      },
      {
        heading: 'Where it fits',
        body: 'The first node of the **Ask a question** part of a flow, fed by a question Input, feeding Reranker (optional) and then LLM Chat. It needs chunks already embedded and stored by an earlier Embed + Store run, either earlier in the same run via an ordering edge, or from a previous run entirely: pgvector persists what it stores across runs.',
        diagram: { before: ['Input (question)', 'pgvector'], current: 'Retriever', after: ['Reranker', 'LLM Chat'] },
      },
      {
        heading: 'How',
        body: 'Embeds your query the same way documents were embedded, then asks **pgvector** for the chunks whose vectors are closest to it.',
      },
      {
        heading: 'What is top K',
        body: '**K** is just how many of the closest matches to pull back. Top K = 3 means: give me the 3 best matches, ignore everything else, even if the 4th-best is also somewhat relevant.',
      },
      {
        heading: 'How ranking works',
        body: 'Closeness is measured by **cosine distance**. 0 means identical direction (very similar meaning); 2 means opposite:',
        formula: '\\text{cosine\\_distance}(A, B) = 1 - \\frac{A \\cdot B}{\\|A\\|\\,\\|B\\|}',
        formulaNote: "pgvector's <=> operator computes this against every stored vector and returns the smallest distances first.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'Too small a **K** risks missing the one chunk that actually has the answer.',
          'Too large a **K** drags in irrelevant chunks that dilute the context, cost more tokens, and can actively confuse the model into answering from the wrong passage.',
        ],
      },
    ],
    Demo: RetrieverDemo,
  },

  sparseRetriever: {
    title: 'Sparse (BM25)',
    tagline: 'Keyword relevance alone, no embedding, no vector search.',
    sections: [
      {
        heading: 'What',
        body: 'Scores every stored chunk by how much it actually shares in common with the query, term by term: the same BM25 ranking Hybrid Retriever uses on its keyword side, but standing alone instead of fused with a vector search.',
      },
      {
        heading: 'Why',
        body: "Vector search is built to catch meaning and paraphrase, which is usually what you want, but that same strength is a blind spot for an exact term it has no reason to weight heavily: a product code, an acronym, a rare proper noun, a specific number. A standalone BM25 node makes it possible to see what keyword search alone gets right and wrong, on its own terms, before ever blending it with anything else.",
      },
      {
        heading: 'Where it fits',
        body: 'Drop-in replacement for Retriever in the **Ask a question** part of a flow: same input (a question), same output shape (`query`, `matches`, `text`), so it feeds Reranker or LLM Chat exactly the way Retriever does. No embedding call happens at all: this node never calls the LLM gateway.',
        diagram: { before: ['Input (question)', 'pgvector'], current: 'Sparse (BM25)', after: ['Reranker', 'LLM Chat'] },
      },
      {
        heading: 'How',
        body: "Fetches every stored chunk the query is scoped to (by tag and owner), then scores each one by BM25: a term appearing often in a short chunk scores highly, weighted down the more chunks across the whole corpus that same term also appears in. A chunk that shares no term at all with the query is dropped entirely, not ranked last.",
        formula: '\\text{score}(q, d) = \\sum_{t \\,\\in\\, q} \\text{idf}(t) \\cdot \\frac{f(t, d)\\,(k_1+1)}{f(t,d) + k_1\\left(1 - b + b\\,\\frac{|d|}{\\text{avgdl}}\\right)}',
        formulaNote: 'k1 = 1.5 controls how quickly repeating a term stops adding score; b = 0.75 controls how much a chunk\'s own length counts against it.',
      },
      {
        heading: 'How it actually scores a chunk',
        pseudocode: [
          'Tokenize the query into lowercase terms.',
          'For every chunk: tokenize it, count how often each term appears (its term frequency), record its length, and track how many *different* chunks each term appears in at all (document frequency), across the whole corpus.',
          'Compute the corpus-wide average chunk length.',
          "For each chunk and each query term it actually contains: compute that term's IDF (rarer terms score higher, terms in nearly every chunk score near zero), then add idf × (f×(k1+1)) / (f + k1×(1 − b + b×chunkLength/avgLength)) to that chunk's running score.",
          'Drop any chunk whose total score comes out to zero or less (shares no query term at all) entirely, rather than ranking it last.',
          'Sort the remaining chunks by score, descending, and keep the top K; equal scores keep their original corpus order, so results are deterministic.',
        ],
      },
      {
        heading: 'What the score field shows',
        body: "Each match carries its own BM25 `score` instead of the `distance` Retriever's matches carry: higher means a stronger keyword match, the opposite direction from cosine distance, where lower is closer. The audit panel shows this score next to each match so you can see exactly how confidently (or weakly) it matched.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A **top k** of 3 keeps only the 3 highest-scoring chunks, same meaning as Retriever\'s top K.',
          'Tags scope the search the same way they scope Retriever and Hybrid Retriever.',
          "Costs one round-trip against the full stored corpus (BM25 needs the whole corpus's term statistics to compute IDF and average length correctly), unlike Retriever's single nearest-neighbor lookup.",
          'A query that paraphrases a chunk without sharing any of its actual words scores 0 against every chunk and returns nothing, even if a vector search would have found it instantly: this is the exact blind spot Hybrid Retriever exists to cover.',
        ],
      },
    ],
    Demo: SparseRetrieverDemo,
  },

  hybridRetriever: {
    title: 'Hybrid Retriever',
    tagline: 'Combines vector search with keyword search, fused by rank.',
    sections: [
      {
        heading: 'What',
        body: 'Answers one question two independent ways against the same stored chunks — vector similarity (the same search Retriever does) and keyword relevance (BM25, scored by actual term overlap) — then merges the two ranked lists into one.',
      },
      {
        heading: 'Why',
        body: "Vector search is excellent at matching meaning but can miss an exact term it was never trained to weight heavily (a product code, an acronym, a rare proper noun). Keyword search catches those exact hits but has no sense of meaning at all, so it misses paraphrases. Neither alone is reliably better than the other across every kind of question; combining them covers each one's blind spot with the other's strength.",
      },
      {
        heading: 'Where it fits',
        body: 'Drop-in replacement for Retriever in the **Ask a question** part of a flow — same input (a question), same output shape (`query`, `matches`, `text`) — so it feeds Reranker or LLM Chat exactly the way Retriever does.',
        diagram: { before: ['Input (question)', 'pgvector'], current: 'Hybrid Retriever', after: ['Reranker', 'LLM Chat'] },
      },
      {
        heading: 'How',
        body: [
          'Runs two searches over the same chunks: a vector search by cosine distance (identical to Retriever), and a **BM25** keyword search implemented from scratch in Go, scoring every chunk by how often the query\'s own terms appear in it, weighted down for terms so common they appear in almost every chunk.',
          "The two ranked lists are merged by **Reciprocal Rank Fusion (RRF)**: each chunk's position (not its raw score) in each list contributes 1/(k + rank) to a combined score, then everything is re-sorted by that combined score. Fusing by rank rather than raw score matters because cosine distance and a BM25 score live on completely different, incomparable scales; there's no principled way to average them directly without made-up weights.",
        ],
        formula: '\\text{RRF}(d) = \\sum_{\\text{method} \\,\\in\\, \\{\\text{vector},\\ \\text{keyword}\\}} \\frac{1}{k + \\text{rank}_{\\text{method}}(d)}',
        formulaNote: 'A chunk missing from one method\'s list simply contributes 0 from that side — being found by only one method still lets it compete on the strength of that one hit.',
      },
      {
        heading: 'How BM25 actually scores a chunk',
        body: 'k1 = 1.5 and b = 0.75 are the standard Okapi BM25 constants this implementation uses:',
        pseudocode: [
          "Tokenize the query into lowercase terms.",
          'For every chunk: tokenize it, count how often each term appears (its term frequency), record its length, and track how many *different* chunks each term appears in at all (document frequency), across the whole corpus.',
          'Compute the corpus-wide average chunk length.',
          "For each chunk and each query term it actually contains: compute that term's IDF (rarer terms score higher, terms in nearly every chunk score near zero), then add idf × (f×(k1+1)) / (f + k1×(1 − b + b×chunkLength/avgLength)) to that chunk's running score.",
          'Drop any chunk whose total score comes out to zero or less (shares no query term at all) entirely, rather than ranking it last.',
          'Sort the remaining chunks by score, descending; equal scores keep their original corpus order, so results are deterministic.',
        ],
      },
      {
        heading: 'How RRF actually fuses the two rankings',
        pseudocode: [
          'Collect every chunk ID that appears in *either* the vector ranking or the keyword ranking.',
          'Sort that id list alphabetically first, before scoring anything: Go maps iterate in random order, and without this step two runs over identical data could break a tie differently each time.',
          'For each id, in that sorted order: start its score at 0; if it has a vector rank, add 1/(60 + that rank); if it has a keyword rank, add 1/(60 + that rank).',
          "Sort every id by its combined score, descending. Because the sort is stable and the ids were already alphabetical, two chunks that end up tied always resolve the same way, run after run.",
        ],
      },
      {
        heading: 'What the fusion field shows',
        body: "Beyond the usual `matches`, this node's output also carries a `fusion` array: every candidate either method surfaced, with its vector rank, keyword rank, and final RRF score, so the audit panel shows *why* the final order came out the way it did, not just the result.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A **top k** of 3 keeps only the 3 highest-fused chunks, same meaning as Retriever\'s top K, applied after fusion rather than before it.',
          'Tags filter both searches identically before fusion even starts, the same scoping Retriever applies.',
          'Costs one extra round-trip against the full stored corpus (for the keyword side) compared to Retriever\'s single vector search, since BM25 needs the whole corpus\'s term statistics, not just a narrowed candidate set.',
        ],
      },
    ],
    Demo: HybridRetrieverDemo,
  },

  colbertRetriever: {
    title: 'Late Interaction (ColBERT)',
    tagline: 'One vector per token on both sides, matched token by token instead of pooled into one comparison.',
    sections: [
      {
        heading: 'What',
        body: "Embeds the query and every stored chunk one token at a time, instead of pooling each into a single vector the way Retriever does, then scores a chunk by how well each of the query's own tokens finds a match somewhere in it.",
      },
      {
        heading: 'Why',
        body: "Retriever, Hybrid Retriever, and Sparse all reduce a whole chunk to one thing before comparing it: either one pooled vector (losing which specific words mattered) or a bag of independent terms (losing meaning). Late interaction keeps every token's own vector, so a single important word, 'recall' in a mostly-unrelated paragraph, can still be found by matching that one token well, without needing the rest of the paragraph to also be relevant.",
      },
      {
        heading: 'Where it fits',
        body: 'Drop-in replacement for Retriever in the **Ask a question** part of a flow: same input (a question), same output shape (`query`, `matches`, `text`), so it feeds Reranker or LLM Chat exactly the way Retriever does. It also adds an extra `breakdown` field, the token-by-token detail the audit panel shows.',
        diagram: { before: ['Input (question)', 'pgvector'], current: 'Late Interaction', after: ['Reranker', 'LLM Chat'] },
      },
      {
        heading: 'How',
        pseudocode: [
          'Tokenize the query into lowercase words, same tokenizer BM25 uses, capped at 16 tokens.',
          'Embed each query token with its own call to the embedding model.',
          'For every stored chunk: tokenize it the same way (also capped at 16 tokens), and embed each of its tokens individually.',
          "For each query token, find whichever chunk token it is most similar to (by cosine similarity): this is that query token's MaxSim.",
          "Sum every query token's MaxSim together: that sum is the chunk's final score.",
          'Sort chunks by that score, descending, and keep the top K.',
        ],
      },
      {
        heading: 'MaxSim: the actual scoring formula',
        body: 'Every query token contributes its own best match from the chunk, and those best matches are summed, not averaged.',
        formula: '\\text{score}(Q, D) = \\sum_{i \\,\\in\\, Q} \\max_{j \\,\\in\\, D} \\;\\text{cosine\\_sim}(q_i, d_j)',
        formulaNote: 'Summing means a chunk matching every query token well scores higher than one matching only some of them, even though an unmatched query token never actively penalizes the score.',
      },
      {
        heading: 'What the breakdown field shows',
        body: "Beyond `matches`, this node's output carries a `breakdown` array: for every chunk, which of its own tokens won each query token's MaxSim, and how similar they were. This is the actual point of the audit panel here, seeing that 'widget' matched 'gadget' at 0.81, a real semantic match, not a shared substring, is what late interaction can show that a single pooled similarity score cannot.",
      },
      {
        heading: 'The honest limitation',
        body: "Real ColBERT's token vectors are contextualized: a single encoder reads the whole sentence in one pass, so a token's vector already reflects the words around it (\"bank\" near \"river\" embeds differently than \"bank\" near \"loan\"). This node has no such model available, only the same text-embedding endpoint every other node uses, which takes one string at a time. So each token here gets embedded completely on its own, with no sentence around it to shape its meaning. The MaxSim scoring mechanism is faithful to real ColBERT; the token vectors it scores are a meaningfully weaker version of what real ColBERT works with.",
      },
      {
        heading: 'Why 16 tokens and one embedding call per token',
        body: "There is no batch-embedding endpoint available here, only one call per piece of text, so embedding every token of every stored chunk on every query means one API round-trip per token. A 16-token cap bounds that cost (a few dozen calls for a small demo corpus) rather than letting one long chunk turn into hundreds of calls. Real ColBERT pays none of this cost: encoding a whole sequence's tokens is one forward pass through the model, not one call per token.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A **top k** of 3 keeps only the 3 highest-scoring chunks, same meaning as Retriever\'s top K.',
          'Tags scope the search the same way they scope every other retriever here.',
          "A query that shares no word at all with a chunk can still score positively here, unlike Sparse (BM25): MaxSim never requires an exact term, only the single most similar token, however weak that similarity is.",
        ],
      },
    ],
  },

  hyde: {
    title: 'HyDE',
    tagline: 'Embeds a hypothetical answer instead of the question itself.',
    sections: [
      {
        heading: 'What',
        body: 'Asks the LLM to write a short, made-up passage that would answer the question, as if it were an excerpt from a real document, then hands that fabricated passage downstream to be embedded instead of the question.',
      },
      {
        heading: 'Why',
        body: "A question and the document that answers it are often worded quite differently (\"When did Northwind acquire Contoso?\" versus a document that states \"Northwind acquired Contoso in 2023\"). Two documents about the same thing, even if one is fabricated, tend to be worded more alike than a question and its answer are. Embedding a plausible fake answer instead of the real question often lands closer, in vector space, to the real document that actually answers it, which is HyDE's whole premise: Hypothetical Document Embeddings.",
      },
      {
        heading: 'Where it fits',
        body: 'Sits between a question Input and Retriever or Hybrid Retriever (not Sparse or Late Interaction, see below). It never touches pgvector itself; it only sets an `embedQuery` field those two retrievers check for, so nothing about them needs to change to support it.',
        diagram: { before: ['Input (question)'], current: 'HyDE', after: ['Retriever', 'Hybrid Retriever'] },
      },
      {
        heading: 'How',
        body: "The question itself (`query`/`text`) passes through completely unchanged; only a new `embedQuery` field carries the hypothetical passage. Retriever and Hybrid Retriever both embed `embedQuery` when it's present, falling back to embedding the plain question when it's not, but still build their final prompt's \"Question: ...\" using the real question throughout. The model never sees its own fabrication as if it were real context; it only ever sees the real question and the real retrieved chunks.",
      },
      {
        heading: 'Why not Sparse or Late Interaction',
        body: "BM25 (Sparse) matches literal terms the user actually typed; matching against a fabricated passage's wording instead would defeat the entire reason keyword search exists. Hybrid Retriever still applies HyDE to only its vector half for the same reason, leaving its BM25 half matching the real question's own words. Late Interaction embeds individual words, not one whole-query vector, so there's no single embedding step for a hypothetical passage to usefully replace.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A hallucinated passage that happens to be wrong can still help: HyDE only needs the fabricated passage to be plausible enough to land near real documents in vector space, not factually correct.',
          "On a question the model already knows a good, specific answer to, HyDE tends to help most; on a question the model has no real basis to guess at, the hypothetical passage can be generic enough that it doesn't meaningfully outperform embedding the question directly.",
        ],
      },
    ],
  },

  queryExpander: {
    title: 'Query Expander',
    tagline: 'Generates several differently-worded versions of the same question.',
    sections: [
      {
        heading: 'What',
        body: 'Asks the LLM for a configurable number of alternate phrasings of the incoming question, each meant to capture the same intent in different words, and outputs the original question plus every variant as one list.',
      },
      {
        heading: 'Why',
        body: "A single embedding of a single phrasing can miss a document that would have matched a slightly different wording of the same question. Searching with several honestly different phrasings at once, then combining what each one finds, covers more of a stored document's possible wordings than any one phrasing alone, even a well-chosen one.",
      },
      {
        heading: 'Where it fits',
        body: 'Feeds Multi-Query Retriever specifically: this node only generates variants, it never touches pgvector itself. Fed to any other retriever instead, its `queryVariants` output is simply ignored, since nothing else here reads that field.',
        diagram: { before: ['Input (question)'], current: 'Query Expander', after: ['Multi-Query Retriever'] },
      },
      {
        heading: 'How',
        pseudocode: [
          'Ask the LLM for N rephrasings of the question, one per line, nothing else.',
          'Read up to N non-empty lines from the reply, stripping any numbering the model added despite being asked not to.',
          'Prepend the original, unmodified question to that list of rephrasings.',
          'Output the full list as queryVariants, with the original question also kept separately for building the final prompt later.',
        ],
      },
      {
        heading: 'Why the original question is always included',
        body: "The original phrasing is often the best match for at least some documents; a model that returns fewer usable rephrasings than asked for (or an oddly-phrased one) shouldn't leave Multi-Query Retriever searching with strictly worse coverage than not expanding the query at all would have.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'More **variants** means more coverage of possible wordings, at the cost of one additional embedding call and one additional vector search per extra variant downstream.',
          "A **variants** count of 1 still works: the output is just the original question by itself, since the original is always included regardless of how many paraphrases come back.",
        ],
      },
    ],
  },

  multiQueryRetriever: {
    title: 'Multi-Query Retriever',
    tagline: 'Searches once per query variant, then fuses the rankings by rank, not by raw score.',
    sections: [
      {
        heading: 'What',
        body: 'Runs a separate vector search for every query variant it receives, then combines however many ranked lists that produces into one final ranking, using the same Reciprocal Rank Fusion Hybrid Retriever uses, generalized from exactly two rankings to however many variants were given.',
      },
      {
        heading: 'Why',
        body: "Query Expander's whole point is only realized here: generating several phrasings is useless unless something actually searches with each of them and combines what they separately find. A chunk that several differently-worded variants all agree on is a much stronger signal than one that only a single phrasing happened to surface.",
      },
      {
        heading: 'Where it fits',
        body: 'Drop-in replacement for Retriever in the **Ask a question** part of a flow: same output shape (`query`, `matches`, `text`), so it feeds Reranker or LLM Chat exactly the way Retriever does. Fed by Query Expander for real multi-query behavior; fed directly by a question Input instead, it still works, degrading gracefully to a single search with no fusion at all.',
        diagram: { before: ['Input (question)', 'Query Expander'], current: 'Multi-Query Retriever', after: ['Reranker', 'LLM Chat'] },
      },
      {
        heading: 'How',
        pseudocode: [
          'For each query variant: embed it, then search pgvector for a deep candidate pool (the same depth Hybrid Retriever uses for its own fusion pool), recording that variant\'s own rank for every candidate it found.',
          'Collect every candidate id found by any variant at all, sorted alphabetically first for determinism.',
          'For each candidate: sum 1/(60 + rank) across every variant that found it; a variant that never found it contributes nothing.',
          'Sort every candidate by that summed score, descending, and keep the top K.',
        ],
        formula: '\\text{score}(d) = \\sum_{v \\,\\in\\, \\text{variants}} \\frac{1}{60 + \\text{rank}_v(d)}',
        formulaNote: 'A candidate missing from a given variant\'s results contributes 0 from that variant, the same "found by only one method still competes" property Hybrid Retriever\'s own fusion has.',
      },
      {
        heading: 'What the fusion field shows',
        body: "Beyond the usual `matches`, this node's output carries a `fusion` array: every candidate any variant surfaced, its fused score, and which variant indices actually found it. Seeing that a chunk was found by three of four variants, while another was found by only the original phrasing, is what makes the fused ranking legible rather than one opaque number.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A **top k** of 3 keeps only the 3 highest-fused chunks, same meaning as Retriever\'s top K, applied after fusion rather than before it.',
          'Tags scope the search the same way they scope every other retriever here.',
          'Costs one embedding call and one vector search per variant, so a Query Expander generating 4 variants means 4x the retrieval cost of a plain Retriever, before any downstream Reranker or LLM Chat call.',
        ],
      },
    ],
  },

  semanticCache: {
    title: 'Semantic Cache',
    tagline: 'Answers a near-duplicate question from memory instead of calling the LLM again.',
    sections: [
      {
        heading: 'What',
        body: 'Embeds an incoming question and compares it against every question already answered and cached, by cosine similarity. Close enough to one already asked, it hands back that stored answer; otherwise the question goes on to the LLM as usual, and the fresh answer gets cached for next time.',
      },
      {
        heading: 'Why',
        body: "The same question gets asked over and over in slightly different words: real users rarely type the exact same sentence twice. An exact-match cache (hash the question string, look it up) only ever catches identical text, so it misses almost every repeat. Matching by meaning instead of exact wording catches the paraphrases too, which is where most of the real cost and latency savings are.",
      },
      {
        heading: 'Where it fits',
        body: 'Wraps around an LLM Chat call rather than replacing anything: one instance in **check** mode sits before it and branches on hit/miss, and a second instance in **store** mode sits after it to record the answer the LLM just gave, only on the miss path.',
        diagram: { before: ['Input (question)'], current: 'Semantic Cache (check)', after: ['LLM Chat', 'Semantic Cache (store)'] },
      },
      {
        heading: 'How',
        body: [
          'In **check** mode: embeds the question, finds the single nearest cached question by cosine distance, and converts a configured similarity cutoff (e.g. 0.92) into that same distance scale to decide hit or miss. A hit sets `branch: "hit"` and returns the cached answer directly; a miss sets `branch: "miss"` and passes the question through unchanged, same as a Decision node routing by content type.',
          'In **store** mode: embeds the question again (its own cache entry needs its own embedding, independent of whatever upstream already computed) and inserts the question/answer pair, so the very next similar question becomes a hit.',
        ],
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A higher similarity cutoff makes the cache stricter: fewer false hits, but also fewer real hits, since more paraphrases fall just short of it.',
          'A lower cutoff catches more paraphrases but risks answering a genuinely different question with a stale cached one that merely sounds similar.',
          "Tags scope the cache the same way they scope Retriever and Hybrid Retriever: useful for keeping, say, two different documents' Q&A caches from answering each other's questions.",
        ],
      },
    ],
    Demo: SemanticCacheDemo,
  },

  graphExtractor: {
    title: 'Knowledge Graph',
    tagline: 'Reads facts out of text and writes them into a graph instead of a vector index.',
    sections: [
      {
        heading: 'What',
        body: 'Asks the LLM to pull out factual (subject, relation, object) triples stated in each incoming chunk, e.g. ("Northwind", "acquired", "Contoso"), then merges them into a knowledge graph in Neo4j: subjects and objects become graph nodes, the relation between them becomes an edge.',
      },
      {
        heading: 'Why',
        body: "A vector index answers 'what sounds like this question' by finding similar passages. A graph answers a different kind of question: 'what is connected to this thing, and what's connected to that.' Two facts stated in two completely different documents, in completely different words, still connect through a shared entity in a graph, something cosine similarity on either passage alone has no way to discover.",
      },
      {
        heading: 'Where it fits',
        body: 'Sits in the ingest half of a flow, in parallel with (not instead of) Embed + Store: Input → Chunker → Knowledge Graph, the graph equivalent of Input → Chunker → Embed + Store.',
        diagram: { before: ['Input (document)', 'Chunker'], current: 'Knowledge Graph', after: ['Neo4j'] },
      },
      {
        heading: 'How',
        body: [
          "Each chunk gets its own extraction call: the LLM is asked to output one fact per line, in exactly 'Subject | Relation | Object' format, and told to only include relationships the text actually states, not ones it already knows or is inferring.",
          'The reply is parsed line by line; any line that isn\'t exactly three non-empty "|"-separated parts is silently dropped rather than failing the whole extraction, the same tolerant-parsing approach Reranker\'s own LLM-reply parsing takes.',
          'Facts are written with MERGE, not CREATE, so ingesting the same fact twice (even from two different documents) converges onto one graph edge instead of piling up duplicates, and every node and edge is scoped by owner, exactly like a chunk in pgvector.',
        ],
      },
      {
        heading: 'What if you change it',
        bullets: [
          "A document id groups facts the same way it groups chunks, useful for later deleting one document's own contribution to the graph without touching anything else.",
          'Extraction quality is only as good as the LLM\'s read of the text: a short, factual sentence extracts cleanly, a long, hedging, or opinion-heavy paragraph often extracts nothing at all, correctly, since there may be no clean fact to state.',
          "Unlike pgvector's chunks, an entity isn't scoped to one document: an entity named \"Northwind\" in two unrelated documents merges into the very same graph node. That's intentional, it's what lets a fact from one document connect to a fact from another through a shared entity, but it also means two documents that happen to name the same thing differently (an entity typed two different ways) won't merge at all, and two unrelated things that happen to share a name will.",
        ],
      },
    ],
  },

  graphRetriever: {
    title: 'Graph Retriever',
    tagline: 'Answers from the knowledge graph by following connections, not similarity.',
    sections: [
      {
        heading: 'What',
        body: "Asks the LLM which entities a question is about, then looks up every fact within a configurable number of hops of any of them in the knowledge graph, and builds a prompt from those facts, the same role Retriever plays for pgvector.",
      },
      {
        heading: 'Why',
        body: "Some questions need a fact that was never stated anywhere near the words of the question itself. 'What does the company that acquired Contoso make?' never mentions the answer's own product by name, a vector search over passages about Contoso has nothing to match it against. Walking the graph two hops from 'Contoso' (Contoso → acquired by → Northwind → makes → the product) finds it anyway, because the connection is structural, not textual.",
      },
      {
        heading: 'Where it fits',
        body: 'Drop-in replacement for Retriever in the Ask a question part of a flow: same input (a question), a similar output shape (query, a result list, text), so it feeds Reranker or LLM Chat the way Retriever does.',
        diagram: { before: ['Input (question)', 'Neo4j'], current: 'Graph Retriever', after: ['LLM Chat'] },
      },
      {
        heading: 'How',
        body: [
          "The question itself is never embedded or matched against anything: the LLM is asked to list the entities the question names, one per line, and those names are looked up directly in the graph by exact match.",
          "hops controls how far the search spreads from those named entities: 1 hop finds every fact that directly names one of them; 2 hops also pulls in facts about whatever those facts connect to, which is what makes a two-step question like the Contoso one above answerable at all.",
          'A hop count has to be a literal number in the underlying Cypher query, not a bound parameter, so it\'s clamped server-side to 1-3 rather than trusted as free-form input the way most other config values are.',
          'See the interactive demo below: the exact fact needed to answer a two-step question only becomes reachable once hops is raised from 1 to 2.',
        ],
      },
      {
        heading: 'What if you change it',
        bullets: [
          'More hops finds more indirectly-connected facts, but also more that are only weakly relevant: a fact three hops away from the question\'s own entities is often true but beside the point.',
          'A higher fact limit gives the LLM more context to work with but costs more tokens; most questions are well served by the handful of facts directly or one step away from what they actually name.',
          "If the LLM's entity extraction misses an entity the question actually depends on (an indirect reference, a pronoun, an abbreviation it doesn't recognize), the whole lookup starts from the wrong place, the same failure mode retrieval-by-keyword has when a question doesn't use a document's own words.",
        ],
      },
    ],
    Demo: GraphRetrieverDemo,
  },

  contextMerger: {
    title: 'Combine Context',
    tagline: 'Answers one question using both vector matches and graph facts at once.',
    sections: [
      {
        heading: 'What',
        body: "Takes whatever a vector-style retriever (Retriever or Hybrid Retriever) and Graph Retriever each separately found for the same question, and builds one prompt containing both: the matched passages under one heading, the connected facts under another.",
      },
      {
        heading: 'Why',
        body: 'This is the concrete answer to "how do you combine a knowledge graph with vector search": run both retrieval methods against the same question, independently, then let the LLM draw on whichever kind of evidence actually answers each part. A compound question often has one part that only vector search is well suited to (something stated in passing, in its own words) and another part that only the graph can reach (a fact connected through an entity the question never directly names). Picking only one retrieval method means genuinely answering only half of a question like that.',
      },
      {
        heading: 'Where it fits',
        body: 'Sits after both retrievers have already run, converging their two separate paths back into one before LLM Chat: Retriever and Graph Retriever both feed it, it feeds LLM Chat alone.',
        diagram: { before: ['Retriever', 'Graph Retriever'], current: 'Combine Context', after: ['LLM Chat'] },
      },
      {
        heading: 'How',
        body: [
          "Reads \"matches\" (a vector-style retriever's own output key) and \"triples\" (Graph Retriever's own output key) straight off its input: two different key names, so there's nothing to resolve or prioritize between them the way a genuine key collision would need, they simply coexist in the same merged input.",
          'Builds the final prompt with each source under its own heading, "Relevant passages (vector search)" and "Related facts (knowledge graph)", omitting either heading entirely if that side found nothing, rather than presenting an empty section as if it were evidence.',
        ],
      },
      {
        heading: 'What if you change it',
        bullets: [
          "This node does no retrieval of its own and has nothing to configure: it's purely what happens to whatever the two nodes feeding it already found.",
          'If one side consistently finds nothing useful for a given kind of question, that is itself informative: it says this corpus or this graph does not cover that kind of fact, not that this node is doing anything wrong.',
        ],
      },
    ],
  },

  reranker: {
    title: 'Reranker',
    tagline: "Re-sorts a Retriever's matches by actual relevance.",
    sections: [
      {
        heading: 'What',
        body: "Takes a Retriever's matches and re-orders them, usually keeping fewer than it started with (**top N**). Plugs in right after Retriever, before LLM Chat: Retriever finds candidates, Reranker picks the best of them.",
      },
      {
        heading: 'Why',
        body: "Cosine distance measures how close two embeddings are in vector space, which is a proxy for relevance, not relevance itself. The chunk with the smallest distance isn't always the one that best answers the question; a reranker looks at the actual candidate text against the actual question and can reorder them, catching cases where embedding similarity and true relevance disagree.",
      },
      {
        heading: 'Where it fits',
        body: 'Always directly between Retriever and LLM Chat, in the **Ask a question** part of a flow, never anywhere else: it expects Retriever\'s own output shape (`matches`, `query`) as its input, which no other node produces.',
        diagram: { before: ['Retriever'], current: 'Reranker', after: ['LLM Chat'] },
      },
      {
        heading: 'How',
        body: [
          "This reranker is **LLM-scored**: it shows the model every candidate, numbered, next to the question, and asks for nothing but the numbers back in order of relevance. It is not a real cross-encoder (a small model trained specifically to score a query/passage pair), which would need a local ML runtime (Python/ONNX) this app otherwise avoids, the same reasoning that keeps embeddings and chat on your configured API provider instead of bundling a local model.",
          "If the model's reply doesn't clearly mention every candidate, whatever it left out keeps its original retrieval order at the end, so a short or malformed reply degrades to a no-op reorder rather than silently dropping a candidate.",
        ],
      },
      {
        heading: 'What if you skip it',
        body: 'Nothing breaks: Retriever already outputs a ready-to-use prompt on its own. Reranker is an optional quality step for when top-K retrieval alone is pulling in the right chunk but not ranking it first.',
      },
    ],
  },

  relevanceScorer: {
    title: 'Relevance Scorer',
    tagline: 'Scores each retrieved match against the query, 0 to 10.',
    sections: [
      {
        heading: 'What',
        body: 'Asks the LLM to rate how relevant every one of a Retriever\'s matches is to the actual question, from 0 (completely irrelevant) to 10 (directly and fully answers it), and reports every score alongside their average.',
      },
      {
        heading: 'Why',
        body: "Reranker already asks the LLM to judge relevance, but only to reorder candidates: it never reports what it actually thought of any of them. A retriever that returns five mediocre matches and a retriever that returns five excellent ones can both end up feeding the same prompt into LLM Chat, with nothing in the flow showing the difference. This is \"context relevance\", one of the two questions a RAG evaluation needs answered before ever looking at the final answer: was what got retrieved actually any good?",
      },
      {
        heading: 'Where it fits',
        body: "Drop-in after any retriever (Retriever, Sparse, Hybrid, Graph, Late Interaction): it reads the same `query`/`matches` shape every one of them produces, and passes `matches` and `text` through unchanged, so it never blocks the rest of the flow from running. It can sit right before LLM Chat, or as a side branch that only exists to audit retrieval quality.",
        diagram: { before: ['Retriever (any kind)'], current: 'Relevance Scorer', after: ['LLM Chat'] },
      },
      {
        heading: 'How',
        body: 'Shows the model every match, numbered, next to the question, and asks for a 0-10 score per match in one reply, the same single-call-for-every-candidate shape Reranker uses for ordering instead of scoring.',
      },
      {
        heading: 'What a missing score defaults to',
        body: "If the model's reply skips a candidate (a short or malformed reply), that candidate defaults to 5, a neutral midpoint, rather than 0 or 10. There's no real signal for it either way, and defaulting to an extreme would misrepresent a parsing gap as an actual judgment, the same reasoning Reranker uses when a reply doesn't mention every candidate.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'Scores it reports have no effect on the flow: this node never reorders or filters matches, it only measures and reports. Nothing downstream changes because of what it finds.',
          "A low average score with a high-quality final answer can still happen: the LLM sometimes answers well from a weak context by relying on its own training, which Faithfulness Checker, not this node, is what would catch.",
        ],
      },
    ],
  },

  faithfulnessChecker: {
    title: 'Faithfulness Checker',
    tagline: "Checks whether the LLM's answer actually sticks to the retrieved context.",
    sections: [
      {
        heading: 'What',
        body: "Compares an LLM-generated answer against the context it was supposedly grounded in, and asks the LLM itself whether every claim in that answer is actually supported by that context.",
      },
      {
        heading: 'Why',
        body: 'This is the second of the two questions a RAG evaluation needs answered, after Relevance Scorer\'s "was retrieval any good": "did the model actually use what it was given, or did it make something up anyway." An LLM can still hallucinate even with perfectly relevant context sitting right in front of it; retrieval working correctly says nothing about whether the model respected it.',
      },
      {
        heading: 'Where it fits',
        body: "Needs two different things merged into one input: a retriever's own `matches` (the context the answer was supposed to stick to) and LLM Chat's own `text` (the answer itself). Wire both into it, the retriever's edge first and LLM Chat's edge last, the same \"last edge's keys win the merge\" convention this app already uses for ingest-before-query dependencies, so the merged input ends up with the retriever's `matches` and the chat's `text` together.",
        diagram: { before: ['Retriever', 'LLM Chat'], current: 'Faithfulness Checker' },
      },
      {
        heading: 'How',
        pseudocode: [
          'Build a context block from the retriever\'s own matches, same numbered format every other node uses.',
          "Ask the LLM: is every factual claim in the Answer actually supported by this Context? List anything that isn't.",
          'Ask for a final line reading exactly FAITHFUL or UNFAITHFUL.',
          'Read the verdict off that last non-empty line specifically, not the whole reply: the explanation of what is unsupported will often contain the word "unfaithful" in passing even when the actual verdict is faithful.',
          'If no recognizable verdict line comes back at all, default to unfaithful, the more conservative read.',
        ],
      },
      {
        heading: 'Faithful is not the same as correct',
        body: "An answer can be faithful and still wrong, if the retrieved context itself was wrong or outdated. An answer can also be unfaithful while happening to be true, if the model said something factually correct that the context never actually stated, relying on its own training instead of what it was given. This node only checks the first kind of correctness: is the answer consistent with what was retrieved, not whether what was retrieved (or the answer) is true in the world.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          "There's nothing to configure: this node always checks the full answer against the full retrieved context.",
          "Pair it with Relevance Scorer for the fuller picture: a faithful answer built on irrelevant context and a relevant context that produced an unfaithful answer are two different failures, and only checking one of them would miss the other.",
        ],
      },
    ],
  },

  'llm.chat': {
    title: 'LLM Chat',
    tagline: 'Sends a prompt to your configured LLM and returns the answer.',
    sections: [
      {
        heading: 'What',
        body: 'Sends a prompt to the model and returns its answer in natural language.',
      },
      {
        heading: 'Why',
        body: 'This is the node that actually produces a readable answer, using whatever context the earlier nodes in the flow assembled, whether that\'s a raw question or a Retriever\'s constructed RAG prompt.',
      },
      {
        heading: 'Where it fits',
        body: 'The last node of the **Ask a question** part of a flow: fed by Reranker\'s or Retriever\'s constructed prompt for a grounded RAG answer, or directly by a plain question Input for an ungrounded one with no retrieval at all. Nothing needs to follow it; its output is the end of the chain.',
        diagram: { before: ['Reranker / Retriever / Input'], current: 'LLM Chat' },
      },
      {
        heading: 'How',
        body: 'Sends your **system** prompt (sets the model\'s behavior) plus the incoming **text** as a chat completion request to your configured LLM endpoint.',
      },
      {
        heading: 'Popular model families',
        body: 'Examples include **OpenAI GPT**, **Ollama** (local Llama/Qwen/Mistral/Gemma), **Azure OpenAI**, **Groq**, **OpenRouter**, **LM Studio**, and **vLLM**. This node uses whatever OpenAI-compatible or Azure OpenAI model is set via `LLM_MODEL` (and `LLM_BASE_URL` / `LLM_API_KEY`). Availability, context limits, and capabilities depend on the model and provider you configure.',
      },
      {
        heading: 'Why a system prompt',
        body: 'It carries instructions the model treats as higher priority than the user message: tone, format, constraints, without making them part of "the question" itself.',
      },
      {
        heading: 'What max tokens does',
        body: "Caps how many tokens the model is allowed to generate in its reply. Too low and the answer gets cut off mid-sentence; too high just raises a ceiling you're not using. It doesn't force a longer answer.",
      },
      {
        heading: 'What if you change it',
        bullets: [
          'A terser **system** prompt ("You are concise") shortens answers regardless of max tokens.',
          "Raising **max tokens** doesn't change the content of the answer, only whether a long one gets cut off.",
        ],
      },
    ],
  },

  similarity: {
    title: 'Similarity',
    tagline: 'Compares two real sentences by three different distance metrics at once.',
    sections: [
      {
        heading: 'What',
        body: 'Compares the incoming text against a second sentence you type in, using three different distance metrics at once.',
      },
      {
        heading: 'Why',
        body: 'Different metrics can disagree about how similar two things are. Knowing why matters for understanding a choice made elsewhere in this app: why the **Retriever** specifically ranks by cosine distance rather than a raw distance.',
      },
      {
        heading: 'Where it fits',
        body: "A self-contained stop in **Explore embeddings**: needs only an Input (a single sentence) feeding it, and needs nothing downstream. It is a dead end for exploring a concept, not a piece meant to feed back into an ingest or query chain.",
        diagram: { before: ['Input (sentence)'], current: 'Similarity' },
      },
      {
        heading: 'How',
        body: 'Embeds the incoming text and the **compare to** sentence, then computes cosine similarity, Euclidean distance, and Manhattan distance between the two resulting vectors.',
      },
      {
        heading: 'The three formulas',
        body: 'All three take the same two vectors, A and B. They disagree because each measures a different thing: angle, straight-line distance, or grid distance.',
      },
      {
        heading: 'Cosine similarity: the angle',
        body: 'Ignores length entirely. Only asks whether A and B point the same **direction**.',
        formula: '\\text{cosine\\_similarity}(A, B) = \\frac{A \\cdot B}{\\|A\\|\\,\\|B\\|}',
        formulaNote: '1 = same direction, 0 = unrelated, −1 = opposite. This is what retrieval uses.',
      },
      {
        heading: 'Euclidean distance: the straight line',
        body: 'The ordinary distance between the two points in space. Cares about **length**, not just direction.',
        formula: '\\text{euclidean}(A, B) = \\sqrt{\\sum_i (A_i - B_i)^2}',
      },
      {
        heading: 'Manhattan distance: the grid path',
        body: 'Sum of the differences along each dimension separately, as if you could only move in straight axis-aligned steps.',
        formula: '\\text{manhattan}(A, B) = \\sum_i |A_i - B_i|',
      },
      {
        heading: 'Why they can disagree',
        body: 'Two vectors that point in exactly the same **direction** but have different lengths get a cosine similarity of 1.0 (identical), while their Euclidean and Manhattan distances are large, because those two metrics care about length. This is exactly why RAG retrieval uses cosine: a long, detailed chunk and a short chunk that mean the same thing shouldn\'t be judged "far apart" just because one embedding vector happens to be longer.',
      },
      {
        heading: 'Beyond these three',
        body: 'A fourth real metric, **Mahalanobis distance**, asks a different question entirely: not how far A is from B, but how unusual a point is relative to a whole dataset, using that dataset\'s own spread (its covariance) to judge distance. It needs a full set of points, not just two, so it is not part of this node. It is the natural fit for a future **Outlier Detector**.',
      },
    ],
    Demo: SimilarityDemo,
  },

  statistics: {
    title: 'Statistics',
    tagline: 'Inspect query, stored-chunk, or retrieved-chunk embeddings without embedding them again.',
    sections: [
      {
        heading: 'What',
        body: 'Reports **mean**, **variance**, **standard deviation**, **skewness**, and **excess kurtosis**, with a measured histogram and a normal-reference bell curve. Reuses compact summaries of upstream vectors when available; direct Input text is embedded once as a fallback. For multiple vectors, coordinates are pooled into one distribution and the vector count is reported.',
      },
      {
        heading: 'Why',
        body: "A 1536-dimensional embedding already **is** a list of 1536 numbers; there's real data to describe here without needing a separate hand-typed dataset. Seeing that an embedding's components are roughly centered and symmetric (not wildly skewed toward one extreme) is a sanity check worth having: a badly behaved embedding would show up here first.",
      },
      {
        heading: 'Where it fits',
        body: 'Use the **Source** selector after **Embed + Store** for stored chunks, or after **Vector Retriever** for the query or retrieved chunks. **Auto** prefers the query when present, then stored chunks, then retrieved chunks; it embeds input text only when no upstream summary exists. The seeded RAG sheet includes all three comparisons. Empty retrieved sets have no distribution to plot. These diagnostics do not change ranking or measure answer quality.',
        diagram: { before: ['Input (sentence)', 'Embed + Store', 'Vector Retriever'], current: 'Statistics' },
      },
      {
        heading: 'How',
        body: 'Compute the mean across all selected coordinates, then accumulate deviations raised to the 2nd, 3rd, and 4th powers. Multiple vectors must have matching dimensions. Upstream nodes send only compact statistical summaries to the results panel, not full vectors.',
      },
      {
        heading: 'Mean, median, and mode: three ways to ask "what\'s typical"',
        body: [
          "These are the three classic measures of central tendency, and they can disagree. **Mean** is the arithmetic average, pulled toward extreme values since every point contributes to the sum. **Median** is the middle value once sorted, immune to how extreme the extremes are. **Mode** is whichever value occurs most often.",
          "This node reports **mean**, not median or mode, and that's a real choice, not an oversight: an embedding's 1536 components are continuous real numbers, so almost none of them repeat exactly, making **mode** meaningless here (every value would be its own mode). **Median** would be a legitimate alternative, more robust to the occasional extreme component, but mean is what feeds directly into variance, skewness, and kurtosis below, all three defined relative to the mean, so computing it first is what the other four numbers are built on top of.",
        ],
        formula: '\\text{mean} = \\frac{1}{n}\\sum_i x_i \\qquad \\text{median} = x_{\\left(\\frac{n+1}{2}\\right)} \\text{ (sorted)} \\qquad \\text{mode} = \\operatorname*{argmax}_v \\; \\text{count}(v)',
        formulaNote: 'mean uses every value; median only cares about the middle one once sorted; mode needs values to actually repeat to mean anything.',
      },
      {
        heading: 'Variance and standard deviation: how spread out',
        body: 'How far values typically sit from the mean. Variance is in squared units (hard to compare to the data itself); standard deviation is its square root, back in the original units, which is why the formulas below use stdDev, not variance, as the yardstick.',
        formula: '\\text{variance} = \\frac{1}{n}\\sum_i (x_i - \\text{mean})^2 \\qquad \\text{stdDev} = \\sqrt{\\text{variance}}',
      },
      {
        heading: 'Skewness: is it lopsided',
        body: '0 means symmetric around the mean. Positive means a longer tail toward large values; negative means a longer tail toward small ones.',
        formula: '\\text{skewness} = \\frac{\\frac{1}{n}\\sum_i (x_i - \\text{mean})^3}{\\text{stdDev}^3}',
      },
      {
        heading: 'Kurtosis: how heavy are the tails',
        body: "0 (this is **excess** kurtosis, subtracting 3) means tails about as heavy as a normal distribution's. Positive means more extreme outlier values than normal (a **leptokurtic**, sharply-peaked-with-fat-tails shape); negative means fewer, more clipped extremes (a **platykurtic**, flatter shape).",
        formula: '\\text{kurtosis} = \\frac{\\frac{1}{n}\\sum_i (x_i - \\text{mean})^4}{\\text{variance}^2} - 3',
      },
      {
        heading: 'What the shapes actually look like',
        body: "Skewness and kurtosis both describe the same thing a histogram of the values would show at a glance: skewness is which side the tail leans toward; kurtosis is how fat or thin that tail is compared to a normal (bell-curve) distribution. A normal distribution has skewness 0 and excess kurtosis 0, by definition, which is exactly the 0/0 baseline both formulas above are measuring distance from.",
      },
      {
        heading: 'Why this matters for LLMs and AI, not just this node',
        bullets: [
          "**Layer Normalization and Batch Normalization**, used in essentially every transformer, including the one behind this app's own embeddings and chat model, compute exactly the first two of these five numbers, mean and variance, per layer, then subtract the mean and divide by the standard deviation before the next layer sees the data. That is this node's own \"Mean and variance\" formula, running inside the model on every forward pass, not just here on the output.",
          "**Weight initialization** (Xavier/Glorot, He) picks the *variance* of a layer's random starting weights based on how many inputs and outputs it has, specifically to keep activations from exploding or vanishing as they pass through many layers. Get the variance wrong at initialization and a deep network can fail to train at all.",
          '**Outlier features**: research into quantizing large transformers for efficient deployment found that a small number of specific dimensions in large models\' internal activations develop extreme, persistent outlier values, dimensions with enormous excess kurtosis relative to the rest. Naive quantization that assumes a well-behaved (low-kurtosis) distribution breaks badly on exactly those dimensions, which is why modern quantization schemes handle outlier dimensions specially instead of treating every dimension the same.',
          '**Embedding anisotropy**: a well-documented issue where a language model\'s learned embeddings cluster tightly in a narrow cone of the vector space rather than spreading out evenly (isotropically), which can make cosine similarity, exactly what the Retriever ranks by, less discriminating than it should be. Checking the kind of per-dimension shape this node reports, across many embeddings rather than just one, is one real diagnostic for exactly that problem.',
        ],
      },
      {
        heading: 'What if you change the input',
        body: 'A very short, plain sentence and a long, information-dense paragraph produce embeddings with a similar overall shape (these statistics stay in a fairly narrow range across normal text), because the embedding model was trained to produce well-behaved vectors. A truly degenerate input (empty text, or text in a script the model handles poorly) is where this would actually show something unusual.',
      },
    ],
    Demo: StatisticsDemo,
  },

  outlier: {
    title: 'Outlier Detector',
    tagline: 'Flags whichever line of text sits unusually far from the rest.',
    sections: [
      {
        heading: 'What',
        body: 'Splits the incoming text into lines (one item per line), embeds each one, and flags whichever lines sit an unusual distance from the center of the whole group.',
      },
      {
        heading: 'Why',
        body: "This is the same check that would catch an irrelevant chunk slipping into an otherwise on-topic set of retrieved results, or one mislabeled example sitting in a pile of otherwise-similar documents. Knowing which item doesn't belong is often as useful as knowing which ones do.",
      },
      {
        heading: 'Where it fits',
        body: "A self-contained stop in **Explore embeddings**: fed by an Input with several lines of text, one item per line (at least 3). Needs nothing downstream; it's for inspecting a set of texts, not a step in an ingest or query chain.",
        diagram: { before: ['Input (lines)'], current: 'Outlier Detector' },
      },
      {
        heading: 'How',
        body: [
          'First, the **centroid**: the component-wise average of every embedded line, the "center of mass" of the group.',
          "Then, each line's **Euclidean distance** from that centroid. A line whose meaning is close to the group's average meaning sits close to the centroid; an unrelated line sits far from it.",
        ],
        pseudocode: [
          'Embed every line.',
          "Compute the centroid: the component-wise mean across every line's embedding.",
          "Compute each line's Euclidean distance to that centroid.",
          'Compute the mean and standard deviation of that whole list of distances, using the same four-moments math the Statistics node uses.',
          'For each line, convert its distance to a z-score: (distance - meanDistance) / stdDevDistance (or z = 0 if stdDevDistance is 0, to avoid dividing by zero when every line happens to sit the same distance away).',
          'Flag the line as an outlier when the absolute value of its z-score exceeds the threshold.',
        ],
      },
      {
        heading: 'Turning distance into a verdict',
        body: 'Raw distance alone does not say "unusual": it depends on how spread out the whole group already is. The fix is a **z-score**: how many standard deviations a distance is from the mean distance, using the same mean/stdDev math as the Statistics node.',
        formula: 'z_i = \\frac{\\text{distance}_i - \\text{meanDistance}}{\\text{stdDevDistance}}',
        formulaNote: 'A line is flagged when |z| exceeds the threshold (1.5 by default, lower is stricter).',
      },
      {
        heading: 'Why not Mahalanobis distance',
        body: "A more sophisticated version of this exact idea exists: **Mahalanobis distance**, which accounts for the group's full covariance structure (correlations between dimensions), not just a single stdDev number treated as if every dimension behaved identically. It is a genuinely better outlier metric, left out here specifically because it needs a full covariance matrix over 1536 dimensions, a meaningfully bigger piece of from-scratch linear algebra than the rest of this node.",
      },
      {
        heading: 'What if you change the threshold',
        bullets: [
          'Lower threshold (e.g. 1.0): flags more lines as outliers, including some that are only mildly different.',
          'Higher threshold (e.g. 3.0): only flags lines that are extremely different from the rest.',
        ],
      },
    ],
    Demo: OutlierDemo,
  },

  embedLines: {
    title: 'Embed Lines',
    tagline: 'Splits text into lines and embeds each one, nothing else.',
    sections: [
      {
        heading: 'What',
        body: 'Splits the incoming text into non-empty lines and embeds each one independently, outputting the lines and their vectors side by side.',
      },
      {
        heading: 'Why',
        body: "Outlier Detector and Statistics both start with exactly this step, buried inside a bigger node. Pulled out on its own, it's reusable as the first step of any multi-line embedding chain, not just these two.",
      },
      {
        heading: 'Where it fits',
        body: 'The first node of the decomposed Outlier chain (feeding **Centroid**) and the decomposed Statistics chain (feeding **Describe Numbers** and **Histogram**). Needs an Input with one item per line.',
        diagram: { before: ['Input (lines)'], current: 'Embed Lines', after: ['Centroid', 'Describe Numbers', 'Histogram'] },
      },
      {
        heading: 'How',
        pseudocode: ['Split the input text into lines, dropping any blank ones.', 'Embed each remaining line independently.', 'Output the lines and their vectors, in the same order.'],
      },
    ],
  },

  centroid: {
    title: 'Centroid',
    tagline: 'The component-wise mean of a set of vectors.',
    sections: [
      {
        heading: 'What',
        body: "Computes the centroid, the \"center of mass\", of a set of vectors: each output dimension is the average of that same dimension across every input vector.",
      },
      {
        heading: 'Why',
        body: "This is Outlier Detector's own first calculation step, the reference point everything else gets measured against. On its own it's also exactly what a single k-means cluster collapses to once every member is assigned, the same centroidOf function Clustering uses internally.",
      },
      {
        heading: 'Where it fits',
        body: 'Sits right after **Embed Lines** in the decomposed Outlier chain, feeding its centroid into **Vector Distance**.',
        diagram: { before: ['Embed Lines'], current: 'Centroid', after: ['Vector Distance'] },
      },
      {
        heading: 'How',
        formula: '\\text{centroid}_j = \\frac{1}{n}\\sum_{i=1}^{n} v_{i,j}',
        formulaNote: 'One average per dimension j, across all n input vectors.',
      },
    ],
  },

  vectorDistance: {
    title: 'Vector Distance',
    tagline: "Every vector's Euclidean distance to a single reference vector.",
    sections: [
      {
        heading: 'What',
        body: 'Computes the Euclidean distance from every input vector to one reference vector, usually a centroid, and carries each distance\'s original text label through.',
      },
      {
        heading: 'Why',
        body: "This is Outlier Detector's second step: a vector close to the group's average sits close to the centroid; an unrelated one sits far from it. Distance alone isn't yet a verdict, that's what Z-Score Flag is for.",
      },
      {
        heading: 'Where it fits',
        body: 'Sits between **Centroid** and **Z-Score Flag** in the decomposed Outlier chain.',
        diagram: { before: ['Centroid'], current: 'Vector Distance', after: ['Z-Score Flag'] },
      },
      {
        heading: 'How',
        formula: '\\text{distance}(v, \\text{ref}) = \\sqrt{\\sum_i (v_i - \\text{ref}_i)^2}',
        formulaNote: 'Same formula Similarity\'s "Euclidean distance" option uses, applied here to every vector against one shared reference rather than just two vectors against each other.',
      },
    ],
  },

  zscoreFlag: {
    title: 'Z-Score Flag',
    tagline: 'Flags whichever numbers sit unusually far from the mean.',
    sections: [
      {
        heading: 'What',
        body: "Scores a list of numbers by z-score, how many standard deviations each one sits from the mean, and flags whichever exceed a threshold.",
      },
      {
        heading: 'Why',
        body: "This is Outlier Detector's actual flagging logic, with the embedding and distance computation stripped away: it scores any numeric series, not specifically an embedding distance. Fed Vector Distance's output, it reproduces Outlier Detector exactly; fed anything else numeric (BM25 scores, chunk lengths, latencies), it's a general-purpose anomaly check.",
      },
      {
        heading: 'Where it fits',
        body: 'The last node of the decomposed Outlier chain, fed by **Vector Distance**. Nothing stops it from being fed by a different numeric source entirely.',
        diagram: { before: ['Vector Distance'], current: 'Z-Score Flag' },
      },
      {
        heading: 'How',
        formula: 'z_i = \\frac{v_i - \\text{mean}}{\\text{stdDev}}',
        formulaNote: 'z = 0 when stdDev is 0 (every value identical), to avoid dividing by zero. Flagged when |z| exceeds the threshold.',
        pseudocode: [
          'Compute the mean and standard deviation of the whole list of values.',
          'For each value, compute its z-score: (value - mean) / stdDev, or 0 if stdDev is 0.',
          'Flag the value as an outlier when the absolute value of its z-score exceeds the threshold.',
        ],
      },
      {
        heading: 'What if you change the threshold',
        bullets: [
          'Lower threshold (e.g. 1.0): flags more values, including some only mildly different.',
          'Higher threshold (e.g. 3.0): only flags values that are extremely different from the rest.',
        ],
      },
    ],
  },

  describeNumbers: {
    title: 'Describe Numbers',
    tagline: 'Mean, variance, standard deviation, skewness, and kurtosis of a list of numbers.',
    sections: [
      {
        heading: 'What',
        body: "Computes the same five numbers Statistics reports (mean, variance, stdDev, skewness, kurtosis), from either a set of vectors (flattened into one pooled sample, exactly like Statistics does) or a plain list of numbers.",
      },
      {
        heading: 'Why',
        body: "Statistics bundles this calculation with a histogram and a lot of source-selection logic (query vs. stored chunks vs. retrieved chunks). This node is just the moments calculation on its own, so it can sit after Embed Lines, or after anything else that produces numbers.",
      },
      {
        heading: 'Where it fits',
        body: 'Fed by **Embed Lines** in the decomposed Statistics chain, alongside **Histogram** reading the same vectors.',
        diagram: { before: ['Embed Lines'], current: 'Describe Numbers' },
      },
      {
        heading: 'How',
        body: 'See the **Statistics** node\'s Learn panel for the full mean/variance/skewness/kurtosis formulas: this node computes exactly those, on whatever numbers it\'s given.',
      },
    ],
  },

  histogram: {
    title: 'Histogram',
    tagline: 'Bins a list of numbers into 16 buckets.',
    sections: [
      {
        heading: 'What',
        body: "Sorts a list of numbers into 16 fixed-width bins spanning the data's own observed min to max, and counts how many values land in each bin.",
      },
      {
        heading: 'Why',
        body: "Statistics' own histogram chart is built from exactly this binning step. Pulled out here, it's the same calculation available on its own, for any list of numbers, not only embedding coordinates.",
      },
      {
        heading: 'Where it fits',
        body: 'Fed by **Embed Lines** in the decomposed Statistics chain, alongside **Describe Numbers** reading the same vectors.',
        diagram: { before: ['Embed Lines'], current: 'Histogram' },
      },
      {
        heading: 'How',
        pseudocode: [
          'Find the minimum and maximum value in the list.',
          'If every value is identical, put them all in the single middle bin.',
          'Otherwise, divide the min-to-max range into 16 equal-width bins.',
          'For each value, compute which bin it falls into and increment that bin\'s count.',
        ],
      },
    ],
  },

  clustering: {
    title: 'Clustering',
    tagline: 'Groups lines of text into k clusters by meaning, with k-means.',
    sections: [
      {
        heading: 'What',
        body: 'Splits the incoming text into lines, embeds each one, and groups them into **k** clusters, so lines with similar meaning end up in the same group without being told in advance what the groups are.',
      },
      {
        heading: 'Why',
        body: "This is **unsupervised**: nothing here is told what the right groups are, only how many to make. That matters for exploring a pile of documents with no existing labels, discovering topics by letting similar embeddings fall together on their own.",
      },
      {
        heading: 'Where it fits',
        body: 'A self-contained stop in **Explore embeddings**: fed by an Input with several lines of text, one item per line (at least k). Needs nothing downstream; same role as Outlier Detector, for inspecting a set of texts rather than feeding an ingest or query chain.',
        diagram: { before: ['Input (lines)'], current: 'Clustering' },
      },
      {
        heading: 'How: k-means',
        body: [
          'Start with k **centroids** (this implementation picks k evenly-spaced points from the input itself, so the same input always starts the same way, instead of a random pick that could give a different answer each run).',
          'Repeat two steps until nothing changes: assign every point to its nearest centroid (by Euclidean distance), then recompute each centroid as the mean of the points now assigned to it.',
        ],
        pseudocode: [
          'Seed centroid i (for i = 0 to k-1) as the point at index i×(n-1)/(k-1) in the input, where n is the number of points; this spans the *whole* index range, not just the first n/k points, so the seeds stay spread out even when k is close to n.',
          'Repeat, up to 50 times, an assign step and an update step:',
          'Assign step: for every point, compute its distance to every centroid and assign it to the nearest one (the first strictly-closer centroid found wins a tie, so the lowest-indexed centroid keeps any point exactly equidistant from two).',
          'Update step: for every cluster, recompute its centroid as the mean of its current members; a cluster that lost all its members keeps its previous centroid rather than resetting.',
          'Stop once a full pass changes no assignment at all, but never on the very first pass, so every run does at least one real assign-then-update cycle.',
        ],
      },
      {
        heading: 'The two-step formula',
        body: 'Assignment moves each point to whichever centroid it is currently closest to; update moves each centroid to the mean of whatever points it was just given:',
        formula:
          'c_i = \\operatorname*{argmin}_c \\lVert x_i - \\text{centroid}_c \\rVert \\qquad \\text{centroid}_c = \\frac{1}{|S_c|}\\sum_{i \\in S_c} x_i',
        formulaNote: 'S_c is the set of points currently assigned to cluster c. The two steps alternate until no point changes cluster.',
      },
      {
        heading: 'Why it can converge to a "wrong" answer',
        body: "k-means always converges, but not always to the best possible grouping: where the centroids start influences where they end up, since each step only ever moves a centroid toward its CURRENT members, never jumps to check a completely different grouping. This implementation's deterministic seeding avoids a different answer every run, but it does not avoid this phenomenon.",
      },
      {
        heading: 'What if you change k',
        bullets: [
          'Too small a **k**: genuinely different topics get forced into the same cluster.',
          'Too large a **k**: a single topic gets needlessly split across multiple clusters.',
          'There is no formula that picks the right k from the data alone here; it is a judgment call, same as choosing chunk size.',
        ],
      },
    ],
    Demo: ClusteringDemo,
  },

  ann: {
    title: 'ANN Benchmark',
    tagline: 'Brute force vs. IVF-Flat vs. HNSW, same corpus, same query.',
    sections: [
      {
        heading: 'What',
        body: 'Embeds every line of the corpus and a separate query, then answers "what are the k nearest lines to this query?" three different ways: an exact **brute-force** scan (the ground truth), and two **approximate nearest neighbor (ANN)** strategies, **IVF-Flat** and **HNSW**, both implemented from scratch rather than through a vector-search library.',
      },
      {
        heading: 'Why',
        body: "Retriever already does nearest-neighbor search, via pgvector, over however many chunks happen to be stored. At a handful of chunks, scanning all of them (brute force) is instant. At millions of chunks, a linear scan on every query stops being viable, which is exactly the problem ANN indexes exist to solve: trade a small, usually tiny, chance of missing a true nearest neighbor for search time that scales far better than brute force.",
      },
      {
        heading: 'Where it fits',
        body: "A self-contained stop in **Explore embeddings**: fed by an Input with a larger corpus, one item per line (at least 6). Unlike every other node here, the thing it searches for is typed directly into the node's own **query** field, not wired in from a separate Input. Needs nothing downstream; it's for comparing search strategies, not a step in an ingest or query chain.",
        diagram: { before: ['Input (corpus)'], current: 'ANN Benchmark' },
      },
      {
        heading: 'How: brute force',
        body: "Compare the query's embedding against every single corpus embedding by Euclidean distance, and keep the k closest. No indexing step, no approximation, no reason it could ever miss the true nearest neighbors: it checks all of them. This is the baseline every result here is measured against.",
        pseudocode: [
          "Compute the Euclidean distance from the query to every corpus vector.",
          'Sort every corpus index by that distance, ascending.',
          'Keep the first k.',
        ],
      },
      {
        heading: 'How: IVF-Flat (Inverted File, flat lists)',
        body: [
          "Build step: cluster the corpus into a handful of groups with k-means (the same from-scratch k-means the Clustering node uses), and remember which corpus lines fall into which group.",
          "Search step: compare the query only against the cluster centroids, pick the few closest clusters, and only scan the lines inside those clusters by brute force. Skipping every other cluster entirely is the whole speedup, and also the whole risk: a true nearest neighbor that happens to sit in a cluster that didn't get probed is simply missed.",
        ],
        pseudocode: [
          'Build: pick the number of clusters (nlist) as the square root of the corpus size, at least 2.',
          "Build: run k-means with k = nlist, storing each cluster's member indices and its own centroid (a cluster that ends up with no members gets no centroid at all).",
          'Search: pick how many clusters to probe (nprobe) as a quarter of nlist, at least 1.',
          'Search: rank every cluster that does have a centroid by distance to the query, and keep the nprobe closest clusters.',
          'Search: gather every corpus index belonging to those probed clusters into one candidate list.',
          'Search: sort that candidate list by distance to the query, and keep the first k.',
        ],
      },
      {
        heading: 'How: HNSW (Hierarchical Navigable Small World graph)',
        body: [
          'Build step: insert corpus vectors one at a time into a multi-layer graph. Each vector is randomly (but deterministically, here) assigned a top layer it will appear on; every vector appears on layer 0, but only a shrinking fraction also appear on layer 1, layer 2, and so on, the same shape as a highway system thinning out from local streets to a handful of interstates.',
          "Search step: start at the single entry point on the sparsest layer and greedily hop toward whatever neighbor is closest to the query, descending a layer each time progress stalls, until reaching layer 0 for a final, wider local search. Large hops happen early on the sparse layers; fine-grained correction happens late on the dense one.",
        ],
        pseudocode: [
          "Insert: pick the new vector's own top layer at random (fewer and fewer vectors reach each higher layer, by design), from a fixed, seeded random source so the same corpus always builds the same graph.",
          'Insert: if this is the very first vector, it becomes the graph\'s entry point and nothing else happens.',
          "Insert: starting from the current entry point, greedily walk down to the new vector's own top layer, taking only the single best step at each layer along the way.",
          'Insert: from that layer down through layer 0, find a small set of nearby neighbors at each layer, connect the new vector to them both ways, and, for any neighbor that now has too many connections, keep only its closest few, dropping the rest.',
          "Insert: if the new vector's own top layer is higher than any seen before, it becomes the graph's new entry point.",
          'Search: starting from the entry point, greedily walk down one layer at a time, each step jumping to whichever neighbor is closest to the query, taking only the single best step per layer until reaching layer 0.',
          'Search: at layer 0, do one wider greedy search (keeping several candidates at once, not just the single best) and return the closest k found.',
        ],
      },
      {
        heading: 'The recall formula',
        body: 'Recall@k is just an overlap fraction: how many of brute force\'s own top-k ids also showed up in the candidate strategy\'s top-k, divided by k.',
        formula: '\\text{recall@k} = \\frac{|\\,G \\cap C\\,|}{|G|}',
        formulaNote: 'G is brute force\'s top-k id set (the ground truth), C is the strategy being measured\'s own top-k id set. 1.0 means every true nearest neighbor was found.',
      },
      {
        heading: 'Reading the result',
        bullets: [
          '**recallAtK**: the fraction of brute force\'s own top-k that a strategy also found, 1.0 meaning a perfect match and anything lower meaning it missed at least one true nearest neighbor.',
          '**buildMicros / searchMicros**: approximate strategies spend extra time upfront building an index so each individual search can be faster; brute force has no build step at all, only a search.',
          "At this node's corpus size (tens of lines, not millions), brute force's own search is already fast enough that neither approximate strategy is likely to win on raw speed here; the number worth watching at this scale is recall, not latency. The latency gap is the whole reason these algorithms exist, and only shows up once the corpus is large enough that a linear scan actually hurts.",
        ],
      },
    ],
    Demo: AnnDemo,
  },

  tokenizer: {
    title: 'Tokenizer (BPE)',
    tagline: 'Learns how to split text into pieces, from the text itself.',
    sections: [
      {
        heading: 'What',
        body: 'Splits incoming text into **tokens** using Byte Pair Encoding (BPE): starting from individual characters, it repeatedly merges whichever adjacent pair occurs most often into a single new symbol, learning its own small vocabulary from the input text rather than using a pre-built one.',
      },
      {
        heading: 'Why',
        body: "Every node that calls your LLM or embedding model is secretly doing this first: a model never actually sees raw text, it sees a sequence of token ids. This node is the only one in **Explore embeddings** that never calls an external model at all; tokenization is a pure, local text algorithm, not something that needs an API call to compute.",
      },
      {
        heading: 'Where it fits',
        body: "A self-contained stop in **Explore embeddings**: fed by an Input with enough repeated words to make merging worthwhile. Needs nothing downstream; it's for seeing how tokenization works, not a step in an ingest or query chain (chunking already exists for splitting text before embedding; this is a different, smaller unit of splitting).",
        diagram: { before: ['Input (repeated words)'], current: 'Tokenizer' },
      },
      {
        heading: 'How',
        body: [
          'Every unique word starts as a sequence of its individual characters. Count how often each adjacent pair of symbols occurs, across every word, weighted by how often that word itself appears in the text.',
          'Merge the single most frequent pair into one new symbol, everywhere it occurs. Repeat for however many merges are configured, or until the most frequent remaining pair only occurs once, whichever comes first.',
        ],
        pseudocode: [
          "Start every unique word as a sequence of its own individual characters.",
          'Repeat, up to the configured number of merges:',
          "Count every adjacent symbol pair across every word's current symbol sequence, each occurrence weighted by how many times that whole word appears in the text.",
          'If no pair occurs at all, stop early.',
          "Pick the pair with the highest count; break a tie by comparing the pair's own two symbols alphabetically, so the result never depends on map iteration order.",
          'If even the winning pair only occurs once, stop early: a merge that compresses nothing shared is not worth making.',
          'Merge that pair into one new symbol everywhere it appears, scanning each word left to right so merges never overlap.',
          "Record the merge, then continue to the next round using each word's updated symbol sequence.",
        ],
      },
      {
        heading: 'The merge rule',
        body: 'At each step, the pair chosen is whichever maximizes total occurrences across the whole text, not just within one word:',
        formula: '\\text{merge} = \\operatorname*{argmax}_{(a,b)} \\sum_{w} \\text{freq}(w) \\cdot \\text{count}_w(a, b)',
        formulaNote: 'freq(w) is how many times word w appears in the text; count_w(a,b) is how many times the pair (a,b) occurs inside that one word.',
      },
      {
        heading: 'Why characters, not bytes',
        body: "Real production tokenizers (GPT-2 and onward) run BPE over raw **bytes**, not Unicode characters, so every possible input, any language, emoji, binary data, is representable with a small fixed base vocabulary (256 byte values) before any merging starts. This node uses characters instead, a simplification made specifically so the vocabulary stays human-readable on screen; byte-level BPE on non-ASCII text produces symbols that don't correspond to anything you can read directly.",
      },
      {
        heading: 'What if you change the merge count',
        bullets: [
          '**0 merges**: pure character-level tokenization, the starting point before any learning happens.',
          '**More merges**: common substrings and whole short words collapse into single tokens, shrinking the token count relative to the character count.',
          'Training stops early on its own once no pair repeats, so raising the merge count past that point does nothing further for a given piece of text.',
        ],
      },
    ],
    Demo: TokenizerDemo,
  },
};
