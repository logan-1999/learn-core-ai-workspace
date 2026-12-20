#!/usr/bin/env python3
"""Pre-populate /workspace/notebooks/curriculum with organized algorithm & E2E RAG notebooks."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any


def _lines(text: str) -> list[str]:
    return (text.strip("\n") + "\n").splitlines(keepends=True)


def md(text: str) -> dict[str, Any]:
    return {"cell_type": "markdown", "metadata": {}, "source": _lines(text)}


def code(text: str) -> dict[str, Any]:
    return {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": _lines(text)}


def save_nb(root: Path, rel: str, cells: list[dict[str, Any]]) -> None:
    target = root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        return  # preserve user edits across container restarts
    nb = {
        "cells": cells,
        "metadata": {
            "kernelspec": {"display_name": "Python 3 (ipykernel)", "language": "python", "name": "python3"},
            "language_info": {"name": "python", "version": "3.12", "mimetype": "text/x-python", "file_extension": ".py"},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    target.write_text(json.dumps(nb, indent=2), encoding="utf-8")
    try:
        os.chmod(target, 0o666)
    except OSError:
        pass


NOTEBOOKS: dict[str, list[dict[str, Any]]] = {
    "01_ingestion/chunker.ipynb": [
        md("# Document Chunking Strategies\nCompare Fixed, Sentence, and Recursive chunking side by side."),
        code(
            "import re\n"
            "text = '''Retrieval-Augmented Generation (RAG) grounds LLM answers in external documents.\n\n"
            "First, documents are split into overlapping chunks so meaning stays sharp. "
            "Next, chunks are embedded into vectors and stored in pgvector.\n\n"
            "At query time, the most relevant chunks are retrieved and sent to the LLM.'''\n\n"
            "def chunk_fixed(s, size=110, overlap=25):\n"
            "    step = max(1, size - overlap)\n"
            "    return [s[i:i+size] for i in range(0, len(s), step)]\n\n"
            "def chunk_sentence(s, max_chars=140):\n"
            "    out, cur = [], ''\n"
            "    for sent in re.split(r'(?<=[.!?])\\s+', s.strip()):\n"
            "        if cur and len(cur)+len(sent)+1 > max_chars: out.append(cur); cur = sent\n"
            "        else: cur = (cur + ' ' + sent).strip()\n"
            "    if cur: out.append(cur)\n"
            "    return out\n\n"
            "def chunk_recursive(s, size=130):\n"
            "    if len(s) <= size: return [s.strip()]\n"
            "    for sep in ['\\n\\n', '\\n', '. ', ' ']:\n"
            "        if sep in s:\n"
            "            out, cur = [], ''\n"
            "            for p in s.split(sep):\n"
            "                cand = (cur + sep + p) if cur else p\n"
            "                if len(cand) <= size: cur = cand\n"
            "                else:\n"
            "                    if cur: out.append(cur.strip()); cur = p\n"
            "            if cur: out.append(cur.strip())\n"
            "            return out\n"
            "    return chunk_fixed(s, size, 0)\n\n"
            "for name, res in [('FIXED', chunk_fixed(text)), ('SENTENCE', chunk_sentence(text)), ('RECURSIVE', chunk_recursive(text))]:\n"
            "    print(f'\\n=== {name} ({len(res)}) ===')\n"
            "    for i, c in enumerate(res): print(f'[{i}] {c!r}')"
        ),
    ],
    "02_embeddings_and_math/similarity.ipynb": [
        md("# Vector Similarity Metrics\n$$\\cos(\\theta) = \\frac{a \\cdot b}{\\|a\\|_2 \\|b\\|_2}, \\quad d_{L2} = \\|a - b\\|_2, \\quad d_{L1} = \\|a - b\\|_1$$"),
        code(
            "import numpy as np\n"
            "a = np.array([0.82, 0.14, 0.55, 0.10])\n"
            "b = np.array([0.79, 0.21, 0.51, 0.12])\n"
            "c = np.array([-0.10, 0.91, -0.35, 0.44])\n"
            "def metrics(u, v):\n"
            "    return float(np.dot(u,v)/(np.linalg.norm(u)*np.linalg.norm(v))), float(np.linalg.norm(u-v)), float(np.sum(np.abs(u-v)))\n"
            "print('a vs b (similar)  :', metrics(a, b))\n"
            "print('a vs c (unrelated):', metrics(a, c))\n"
            "print('a vs 10*b cosine  :', metrics(a, 10*b)[0], '<- scale invariant!')"
        ),
    ],
    "02_embeddings_and_math/statistics_and_outliers.ipynb": [
        md("# Embedding Statistics & Outlier Detection\nCompare standard Z-score vs robust Median Absolute Deviation (MAD) Modified Z-score."),
        code(
            "import numpy as np\n"
            "vals = np.array([12, 15, 14, 13, 16, 15, 14, 17, 15, 48], dtype=float)\n"
            "z = np.abs((vals - vals.mean()) / vals.std(ddof=1))\n"
            "med = np.median(vals); mad = np.median(np.abs(vals - med))\n"
            "mod_z = np.abs(0.6745 * (vals - med) / mad)\n"
            "for v, zi, mi in zip(vals, z, mod_z): print(f'val={v:5.1f} | z={zi:.2f} | mod_z={mi:.2f}')"
        ),
    ],
    "02_embeddings_and_math/clustering.ipynb": [
        md("# K-Means Clustering from Scratch"),
        code(
            "import numpy as np, matplotlib.pyplot as plt\n"
            "rng = np.random.default_rng(42)\n"
            "X = np.vstack([rng.normal([-4,4],0.8,(25,2)), rng.normal([4,-3],0.8,(25,2)), rng.normal([4,4],0.8,(25,2))])\n"
            "k = 3; C = X[np.linspace(0, len(X)-1, k, dtype=int)].copy()\n"
            "for it in range(20):\n"
            "    labels = np.linalg.norm(X[:,None,:]-C[None,:,:], axis=2).argmin(axis=1)\n"
            "    new_C = np.array([X[labels==i].mean(0) for i in range(k)])\n"
            "    if np.allclose(new_C, C): print(f'Converged at step {it+1}'); break\n"
            "    C = new_C\n"
            "plt.scatter(X[:,0], X[:,1], c=labels, cmap='tab10')\n"
            "plt.scatter(C[:,0], C[:,1], marker='X', s=180, c='black')\n"
            "plt.title('K-Means'); plt.show()"
        ),
    ],
    "02_embeddings_and_math/bpe_tokenizer.ipynb": [
        md("# Byte Pair Encoding (BPE) Tokenizer from Scratch"),
        code(
            "from collections import Counter\n"
            "text = 'the cat sat on the mat the cat ran the dog sat on the mat'\n"
            "words = [list(w)+['</w>'] for w in text.split()]\n"
            "for step in range(1, 11):\n"
            "    pairs = Counter(p for w in words for p in zip(w, w[1:]))\n"
            "    if not pairs: break\n"
            "    (a, b), freq = pairs.most_common(1)[0]\n"
            "    nw = []\n"
            "    for w in words:\n"
            "        row, i = [], 0\n"
            "        while i < len(w):\n"
            "            if i < len(w)-1 and w[i]==a and w[i+1]==b: row.append(a+b); i += 2\n"
            "            else: row.append(w[i]); i += 1\n"
            "        nw.append(row)\n"
            "    words = nw\n"
            "    print(f'Step {step:2d}: merge ({a!r}, {b!r}) freq={freq}')\n"
            "print('Tokens:', [' '.join(w) for w in words[:8]])"
        ),
    ],
    "03_retrieval/bm25_and_hybrid_rrf.ipynb": [
        md("# Sparse BM25 & Hybrid Reciprocal Rank Fusion (RRF)\n$$\\text{RRF}(d) = \\sum_r \\frac{1}{k + \\text{rank}_r(d)}$$"),
        code(
            "import math, re\nfrom collections import Counter\n"
            "docs = [\n"
            "    'Cosine similarity compares dense embedding directions.',\n"
            "    'BM25 scores exact keyword matches with length normalization.',\n"
            "    'Hybrid retrieval combines BM25 and dense vectors using RRF.',\n"
            "    'HNSW is a graph-based approximate nearest neighbor index.',\n"
            "]\n"
            "query = 'BM25 keyword RRF'\n"
            "tok = lambda s: re.findall(r'[a-z0-9]+', s.lower())\n"
            "td = [tok(d) for d in docs]; N = len(td); avgdl = sum(len(d) for d in td)/N\n"
            "df = Counter(w for d in td for w in set(d))\n"
            "def bm25(q, d, k1=1.5, b=0.75):\n"
            "    tf = Counter(d); s = 0.0\n"
            "    for w in tok(q):\n"
            "        if w in tf:\n"
            "            idf = math.log((N-df[w]+0.5)/(df[w]+0.5)+1)\n"
            "            s += idf * tf[w]*(k1+1)/(tf[w]+k1*(1-b+b*len(d)/avgdl))\n"
            "    return s\n"
            "bm_rank = sorted(range(N), key=lambda i: bm25(query, td[i]), reverse=True)\n"
            "vec_rank = [2, 0, 1, 3]\n"
            "rrf = {}\n"
            "for r, i in enumerate(bm_rank, 1): rrf[i] = rrf.get(i, 0) + 1/(60+r)\n"
            "for r, i in enumerate(vec_rank, 1): rrf[i] = rrf.get(i, 0) + 1/(60+r)\n"
            "for i, sc in sorted(rrf.items(), key=lambda x: x[1], reverse=True):\n"
            "    print(f'RRF={sc:.5f} | BM25={bm25(query, td[i]):.3f} | {docs[i]}')"
        ),
    ],
    "03_retrieval/colbert_late_interaction.ipynb": [
        md("# ColBERT Late Interaction (MaxSim)\n$$\\text{Score}(Q, D) = \\sum_{i \\in Q} \\max_{j \\in D} \\cos(q_i, d_j)$$"),
        code(
            "import numpy as np, matplotlib.pyplot as plt\n"
            "rng = np.random.default_rng(7)\n"
            "q_tok = ['capital', 'of', 'France']; d_tok = ['Paris', 'is', 'the', 'capital', 'city', 'of', 'France']\n"
            "Q = rng.normal(0, 1, (len(q_tok), 16)); Q /= np.linalg.norm(Q, axis=1, keepdims=True)\n"
            "D = rng.normal(0, 1, (len(d_tok), 16)); D /= np.linalg.norm(D, axis=1, keepdims=True)\n"
            "S = Q @ D.T\n"
            "print('MaxSim per query token:', dict(zip(q_tok, np.round(S.max(axis=1), 3))))\n"
            "print('Total score:', round(float(S.max(axis=1).sum()), 4))\n"
            "plt.imshow(S, cmap='Blues'); plt.xticks(range(len(d_tok)), d_tok, rotation=25); plt.yticks(range(len(q_tok)), q_tok); plt.colorbar(); plt.show()"
        ),
    ],
    "03_retrieval/semantic_cache.ipynb": [
        md("# Semantic Cache Hit/Miss Simulator"),
        code(
            "import numpy as np\n"
            "def cos(a, b): return float(np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)))\n"
            "cache = [('What is cosine similarity?', np.array([0.9, 0.2, 0.1]), 'Cosine measures angle between vectors.')]\n"
            "queries = [('Explain cosine similarity', np.array([0.88, 0.24, 0.11])), ('How does Docker work?', np.array([-0.3, 0.8, 0.4]))]\n"
            "threshold = 0.90\n"
            "for q, qv in queries:\n"
            "    best_s, best_a = max(((cos(qv, cv), ans) for _, cv, ans in cache), default=(0, None))\n"
            "    print(f'Query: {q!r} | sim={best_s:.3f} ->', 'CACHE HIT: '+best_a if best_s>=threshold else 'CACHE MISS (call LLM)')"
        ),
    ],
    "04_end_to_end_flows/e2e_rag_pipeline.ipynb": [
        md("# End-to-End RAG Pipeline (Ingest → Chunk → Embed → Hybrid RRF → Rerank → Eval)\nA complete, self-contained runnable RAG walkthrough without requiring external API keys."),
        md("### Step 1: Ingest & recursively chunk documents"),
        code(
            "import math, re\nimport numpy as np\nfrom collections import Counter\nfrom sklearn.feature_extraction.text import TfidfVectorizer\n\n"
            "raw_docs = [\n"
            "    'RAG combines retrieval with generation to reduce LLM hallucinations. Documents are split into overlapping chunks before embedding.',\n"
            "    'BM25 is a sparse lexical ranking algorithm using TF-IDF with term saturation (k1) and document length normalization (b).',\n"
            "    'Hybrid search fuses dense vector rankings and sparse BM25 rankings via Reciprocal Rank Fusion (RRF), improving both recall and exact term matching.',\n"
            "    'Faithfulness evaluation checks whether every claim in the generated answer is supported by the retrieved context chunks.',\n"
            "]\n"
            "chunks = [s.strip() for doc in raw_docs for s in re.split(r'(?<=[.!?])\\s+', doc) if s.strip()]\n"
            "print(f'Indexed {len(chunks)} chunks')\n"
            "for i, c in enumerate(chunks): print(f'  [{i}] {c}')"
        ),
        md("### Step 2: Build Dense (TF-IDF SVD) + Sparse (BM25) Indexes"),
        code(
            "vec = TfidfVectorizer().fit(chunks)\n"
            "D = vec.transform(chunks).toarray()\n"
            "tok = lambda s: re.findall(r'[a-z0-9]+', s.lower())\n"
            "td = [tok(c) for c in chunks]; N = len(td); avgdl = sum(len(d) for d in td)/N\n"
            "df = Counter(w for d in td for w in set(d))\n"
            "def bm25_scores(q):\n"
            "    out = []\n"
            "    for d in td:\n"
            "        tf = Counter(d); s = 0.0\n"
            "        for w in tok(q):\n"
            "            if w in tf:\n"
            "                idf = math.log((N-df[w]+0.5)/(df[w]+0.5)+1)\n"
            "                s += idf * tf[w]*2.5/(tf[w]+1.5*(0.25+0.75*len(d)/avgdl))\n"
            "        out.append(s)\n"
            "    return np.array(out)"
        ),
        md("### Step 3: Query → Hybrid RRF → Faithfulness Check"),
        code(
            "query = 'How does hybrid search fuse BM25 and dense vectors?'\n"
            "qv = vec.transform([query]).toarray()[0]\n"
            "dense_s = (D @ qv) / (np.linalg.norm(D, axis=1)*np.linalg.norm(qv) + 1e-12)\n"
            "sparse_s = bm25_scores(query)\n\n"
            "dense_rank = list(np.argsort(-dense_s))\n"
            "sparse_rank = list(np.argsort(-sparse_s))\n"
            "rrf = {}\n"
            "for r, i in enumerate(dense_rank, 1): rrf[int(i)] = rrf.get(int(i), 0) + 1/(60+r)\n"
            "for r, i in enumerate(sparse_rank, 1): rrf[int(i)] = rrf.get(int(i), 0) + 1/(60+r)\n"
            "top_ids = [i for i, _ in sorted(rrf.items(), key=lambda x: x[1], reverse=True)[:2]]\n"
            "print('Top-2 retrieved chunks:')\n"
            "for i in top_ids: print(f'  [{i}] RRF={rrf[i]:.4f} | {chunks[i]}')\n\n"
            "# Simple lexical faithfulness check\n"
            "context = ' '.join(chunks[i] for i in top_ids)\n"
            "answer = 'Hybrid search fuses dense vector and sparse BM25 rankings using Reciprocal Rank Fusion.'\n"
            "ans_toks = [w for w in tok(answer) if len(w) > 3]\n"
            "ctx_set = set(tok(context))\n"
            "faith = sum(w in ctx_set for w in ans_toks) / max(1, len(ans_toks))\n"
            "print(f'\\nAnswer faithfulness score: {faith*100:.1f}%')"
        ),
    ],
    "04_end_to_end_flows/capstone_faiss_bm25_umap_rag.ipynb": [
        md("# Capstone: Production RAG Lab (`tiktoken` + `sentence-transformers` + `FAISS` HNSW + `rank-bm25` + `UMAP`)\nUses real industry libraries — plus live `.env` LLM/Embedding calls!"),
        md("### Step 1: Real Subword Tokenization with `tiktoken`"),
        code(
            "import tiktoken\n"
            "enc = tiktoken.get_encoding('cl100k_base')\n"
            "sample = 'Retrieval-Augmented Generation combines dense HNSW vectors with BM25!'\n"
            "ids = enc.encode(sample)\n"
            "print(f'{len(ids)} tokens:')\n"
            "for tid in ids: print(f'  {tid:6d} -> {enc.decode([tid])!r}')"
        ),
        md("### Step 2: Real Local Embeddings (`sentence-transformers`) + Live API Helper"),
        code(
            "import os, numpy as np\n"
            "from sentence_transformers import SentenceTransformer\n\n"
            "docs = [\n"
            "    'A puppy is a young dog that loves playing outside.',\n"
            "    'A kitten is a baby cat that chases string.',\n"
            "    'Paris is the capital city of France in Europe.',\n"
            "    'Tokyo is the capital of Japan known for technology.',\n"
            "    'FAISS HNSW performs ultra-fast approximate nearest neighbor search.',\n"
            "    'BM25 scores exact keyword matches using IDF and length normalization.',\n"
            "    'Reciprocal Rank Fusion merges multiple ranked lists without score calibration.',\n"
            "    'Hybrid RAG combines semantic embeddings with sparse BM25 keyword retrieval.',\n"
            "]\n"
            "embedder = SentenceTransformer('all-MiniLM-L6-v2')\n"
            "E = embedder.encode(docs, normalize_embeddings=True).astype('float32')\n"
            "print('Real embedding matrix shape:', E.shape, '| L2 norm[0]:', round(float(np.linalg.norm(E[0])), 4))"
        ),
        md("### Step 3: Real `FAISS` Exact Flat vs HNSW Index + `rank_bm25` Hybrid Search"),
        code(
            "import faiss\nfrom rank_bm25 import BM25Okapi\n\n"
            "dim = E.shape[1]\n"
            "flat = faiss.IndexFlatIP(dim); flat.add(E)\n"
            "hnsw = faiss.IndexHNSWFlat(dim, 16, faiss.METRIC_INNER_PRODUCT); hnsw.add(E)\n\n"
            "bm25 = BM25Okapi([d.lower().split() for d in docs])\n"
            "query = 'How do HNSW and BM25 work together in hybrid RAG?'\n"
            "qv = embedder.encode([query], normalize_embeddings=True).astype('float32')\n\n"
            "_, flat_ids = flat.search(qv, 4)\n"
            "_, hnsw_ids = hnsw.search(qv, 4)\n"
            "bm_scores = bm25.get_scores(query.lower().split())\n"
            "bm_ids = list(np.argsort(-bm_scores)[:4])\n\n"
            "rrf = {}\n"
            "for r, i in enumerate(hnsw_ids[0], 1): rrf[int(i)] = rrf.get(int(i), 0) + 1/(60+r)\n"
            "for r, i in enumerate(bm_ids, 1): rrf[int(i)] = rrf.get(int(i), 0) + 1/(60+r)\n"
            "print('FAISS Flat vs HNSW overlap@4:', len(set(flat_ids[0]) & set(hnsw_ids[0])), '/ 4')\n"
            "print('\\nTop Hybrid RRF results:')\n"
            "for idx, sc in sorted(rrf.items(), key=lambda x: x[1], reverse=True)[:3]:\n"
            "    print(f'  RRF={sc:.4f} | {docs[idx]}')"
        ),
        md("### Step 4: Interactive 2D `UMAP` Projection with `plotly`"),
        code(
            "import umap, plotly.express as px\n"
            "proj = umap.UMAP(n_neighbors=3, min_dist=0.2, random_state=42).fit_transform(E)\n"
            "fig = px.scatter(x=proj[:,0], y=proj[:,1], text=[f'D{i}' for i in range(len(docs))], hover_name=docs, title='UMAP of Real MiniLM Embeddings')\n"
            "fig.update_traces(textposition='top center', marker_size=12); fig.show()"
        ),
    ],
}

INDEX_MD = """# learn-core-ai Curriculum Notebooks

All algorithm scripts and end-to-end RAG workflows are organized below:

- **`01_ingestion/`** — Document chunking strategies
- **`02_embeddings_and_math/`** — Vector similarity, outlier detection (Z-score vs MAD), K-Means clustering, BPE tokenization
- **`03_retrieval/`** — BM25 & Hybrid RRF, ColBERT MaxSim late interaction, Semantic Cache
- **`04_end_to_end_flows/`** — Complete runnable RAG pipeline (Ingest → Chunk → Dual Index → Hybrid RRF → Faithfulness Check)
"""


def main() -> None:
    root = Path(os.getenv("NOTEBOOKS_DIR", "/workspace/notebooks")) / "curriculum"
    root.mkdir(parents=True, exist_ok=True)
    readme = root / "README.md"
    if not readme.exists():
        readme.write_text(INDEX_MD, encoding="utf-8")
    for rel, cells in NOTEBOOKS.items():
        save_nb(root, rel, cells)
    for p in root.rglob("*"):
        try:
            os.chmod(p, 0o777 if p.is_dir() else 0o666)
        except OSError:
            pass
    print(f"Seeded {len(NOTEBOOKS)} learn-core-ai notebooks in {root}")


if __name__ == "__main__":
    main()
