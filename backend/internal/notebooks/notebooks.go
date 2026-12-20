// Package notebooks generates complete, runnable, step-by-step Jupyter
// notebooks (.ipynb, nbformat 4.5) for EVERY learn-core-ai node type —
// including full helper functions using the exact same configured LLM /
// Embedding API (OpenAI, Azure OpenAI, Ollama, Groq, LM Studio, etc.) from
// environment variables, sample data, and from-scratch algorithm internals.
package notebooks

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

type notebook struct {
	Cells         []cell         `json:"cells"`
	Metadata      map[string]any `json:"metadata"`
	NbFormat      int            `json:"nbformat"`
	NbFormatMinor int            `json:"nbformat_minor"`
}

type cell struct {
	CellType       string         `json:"cell_type"`
	ExecutionCount any            `json:"execution_count,omitempty"`
	Metadata       map[string]any `json:"metadata"`
	Outputs        []any          `json:"outputs,omitempty"`
	Source         []string       `json:"source"`
}

func splitLines(text string) []string {
	t := strings.Trim(text, "\n") + "\n"
	parts := strings.Split(t, "\n")
	lines := make([]string, 0, len(parts))
	for i, p := range parts {
		if i == len(parts)-1 && p == "" {
			continue
		}
		if i < len(parts)-1 {
			lines = append(lines, p+"\n")
		} else {
			lines = append(lines, p)
		}
	}
	return lines
}

func md(text string) cell {
	return cell{CellType: "markdown", Metadata: map[string]any{}, Source: splitLines(text)}
}

func code(text string) cell {
	return cell{CellType: "code", ExecutionCount: nil, Metadata: map[string]any{}, Outputs: []any{}, Source: splitLines(text)}
}

var nonSlug = regexp.MustCompile(`[^a-zA-Z0-9_-]`)

func userFolder(userEmail string) string {
	email := strings.ToLower(strings.TrimSpace(userEmail))
	if email == "" {
		email = "guest"
	}
	safe := nonSlug.ReplaceAllString(email, "_")
	if len(safe) > 32 {
		safe = safe[:32]
	}
	sum := sha256.Sum256([]byte(email))
	return fmt.Sprintf("%s_%s", safe, hex.EncodeToString(sum[:4]))
}

type Result struct {
	Path     string `json:"path"`
	Filename string `json:"filename"`
}

// Write generates and saves a complete prefilled .ipynb file for the given node type and config.
func Write(notebooksDir, userEmail, nodeType string, cfg map[string]any, nodeLabel string) (Result, error) {
	if cfg == nil {
		cfg = map[string]any{}
	}
	label := strings.TrimSpace(nodeLabel)
	if label == "" {
		label = nodeType
	}
	cfgBytes, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return Result{}, fmt.Errorf("marshal config: %w", err)
	}
	cfgHash := sha256.Sum256(cfgBytes)
	safeType := nonSlug.ReplaceAllString(nodeType, "_")
	filename := fmt.Sprintf("%s_%s.ipynb", safeType, hex.EncodeToString(cfgHash[:3]))

	folder := userFolder(userEmail)
	targetDir := filepath.Join(notebooksDir, folder)
	if err := os.MkdirAll(targetDir, 0o777); err != nil {
		return Result{}, fmt.Errorf("create notebook dir: %w", err)
	}
	_ = os.Chmod(targetDir, 0o777)

	nb := notebook{
		Cells: buildCells(nodeType, string(cfgBytes), label),
		Metadata: map[string]any{
			"kernelspec": map[string]any{"display_name": "Python 3 (ipykernel)", "language": "python", "name": "python3"},
			"language_info": map[string]any{"name": "python", "version": "3.12", "mimetype": "text/x-python", "file_extension": ".py"},
		},
		NbFormat:      4,
		NbFormatMinor: 5,
	}

	data, err := json.MarshalIndent(nb, "", "  ")
	if err != nil {
		return Result{}, fmt.Errorf("marshal notebook: %w", err)
	}
	targetPath := filepath.Join(targetDir, filename)
	if err := os.WriteFile(targetPath, data, 0o666); err != nil {
		return Result{}, fmt.Errorf("write notebook: %w", err)
	}
	_ = os.Chmod(targetPath, 0o666)
	return Result{Path: folder + "/" + filename, Filename: filename}, nil
}

// llmHelperCell gives EVERY notebook live access to the exact same configured
// LLM & Embedding endpoint (OpenAI-compatible or Azure OpenAI) from .env,
// without duplicating boilerplate or requiring third-party SDKs.
func llmHelperCell() cell {
	return code(strings.Join([]string{
		"import os, json, math, requests",
		"import numpy as np",
		"",
		"def _env(key, default=''):",
		"    return os.getenv(key, default).strip()",
		"",
		"def chat_completion(prompt, system='You are a helpful AI assistant.', temperature=0.2):",
		"    \"\"\"Calls the exact same LLM configured in learn-core-ai's .env (OpenAI-compatible or Azure).\"\"\"",
		"    provider = _env('LLM_PROVIDER', 'openai').lower()",
		"    base = _env('LLM_BASE_URL', 'https://api.openai.com/v1').rstrip('/')",
		"    api_key = _env('LLM_API_KEY')",
		"    model = _env('LLM_MODEL')",
		"    if not model:",
		"        raise RuntimeError('LLM_MODEL is not set in .env — set it and restart learn-core-ai-jupyter to run live LLM calls.')",
		"    headers = {'Content-Type': 'application/json'}",
		"    if provider == 'azure':",
		"        ver = _env('LLM_API_VERSION', '2024-10-21')",
		"        url = f'{base}/openai/deployments/{model}/chat/completions?api-version={ver}'",
		"        headers['api-key'] = api_key",
		"    else:",
		"        url = f'{base}/chat/completions'",
		"        if api_key: headers['Authorization'] = f'Bearer {api_key}'",
		"    payload = {'model': model, 'temperature': temperature, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': prompt}]}",
		"    r = requests.post(url, headers=headers, json=payload, timeout=60)",
		"    r.raise_for_status()",
		"    return r.json()['choices'][0]['message']['content']",
		"",
		"def embed_texts(texts):",
		"    \"\"\"Embeds a list of strings using the EXACT same embedding model configured in .env.",
		"    Returns (embeddings_matrix [N, D], used_live_model_bool). Falls back to local SVD embeddings if unset.\"\"\"",
		"    provider = _env('EMBEDDING_PROVIDER', _env('LLM_PROVIDER', 'openai')).lower()",
		"    llm_base = _env('LLM_BASE_URL', 'https://api.openai.com/v1').rstrip('/')",
		"    base = _env('EMBEDDING_BASE_URL', llm_base).rstrip('/')",
		"    api_key = _env('EMBEDDING_API_KEY') or (_env('LLM_API_KEY') if base == llm_base else '')",
		"    model = _env('EMBEDDING_MODEL')",
		"    dims = int(_env('EMBEDDING_DIMENSIONS', '0') or 0)",
		"    if model:",
		"        headers = {'Content-Type': 'application/json'}",
		"        payload = {'model': model, 'input': texts}",
		"        if dims > 0: payload['dimensions'] = dims",
		"        if provider == 'azure':",
		"            ver = _env('EMBEDDING_API_VERSION', _env('LLM_API_VERSION', '2024-10-21'))",
		"            url = f'{base}/openai/deployments/{model}/embeddings?api-version={ver}'",
		"            headers['api-key'] = api_key",
		"        else:",
		"            url = f'{base}/embeddings'",
		"            if api_key: headers['Authorization'] = f'Bearer {api_key}'",
		"        r = requests.post(url, headers=headers, json=payload, timeout=60)",
		"        r.raise_for_status()",
		"        vecs = [d['embedding'] for d in sorted(r.json()['data'], key=lambda x: x['index'])]",
		"        arr = np.array(vecs, dtype=float)",
		"        print(f'[LIVE EMBEDDING] model={model} | shape={arr.shape}')",
		"        return arr, True",
		"    # Transparent local fallback so every line of vector math still runs:",
		"    from sklearn.feature_extraction.text import TfidfVectorizer",
		"    from sklearn.decomposition import TruncatedSVD",
		"    tfidf = TfidfVectorizer(ngram_range=(1, 2)).fit_transform(texts)",
		"    k = max(2, min(8, tfidf.shape[0] - 1, tfidf.shape[1] - 1))",
		"    arr = TruncatedSVD(n_components=k, random_state=42).fit_transform(tfidf)",
		"    arr /= (np.linalg.norm(arr, axis=1, keepdims=True) + 1e-12)",
		"    print(f'[LOCAL TF-IDF+SVD FALLBACK — set EMBEDDING_MODEL in .env for live API vectors] shape={arr.shape}')",
		"    return arr, False",
		"",
		"def cosine_similarity(a, b):",
		"    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))",
		"",
		"print('LLM_MODEL:', _env('LLM_MODEL') or '(not set)', '| EMBEDDING_MODEL:', _env('EMBEDDING_MODEL') or '(not set)')",
	}, "\n"))
}

func buildCells(nodeType, cfgJSON, label string) []cell {
	header := md(fmt.Sprintf(
		"# %s (`%s`)\n\n"+
			"> Full runnable script with sample data, algorithm internals, and live integration with the **exact same LLM / Embedding API** configured in `.env`.\n\n"+
			"Run cells top-to-bottom (`Shift + Enter`).",
		label, nodeType,
	))

	switch nodeType {
	case "embedder.store", "embedLines":
		return []cell{
			header,
			md("## How Embeddings Work Under the Hood\n" +
				"An embedding model maps text into a dense vector $v \\in \\mathbb{R}^D$ where **semantic similarity = geometric closeness**:\n\n" +
				"1. **Tokenize** text into subword IDs `[t_1, t_2, ..., t_n]`.\n" +
				"2. **Encode** through Transformer layers producing a contextual vector per token $H \\in \\mathbb{R}^{n \\times d}$.\n" +
				"3. **Pool** token vectors into one sentence vector (mean pooling or `[CLS]` token).\n" +
				"4. **L2-Normalize** $\\hat{v} = v / \\|v\\|_2$ so dot product equals cosine similarity.\n\n" +
				"Below, we run **both**: your configured live embedding model (`EMBEDDING_MODEL` from `.env`) **and** inspect the exact normalization, cosine similarity matrix, and 2D PCA projection!"),
			llmHelperCell(),
			md("### Step 1: Sample sentences & live embedding call"),
			code(fmt.Sprintf(
				"CONFIG = %s\n\n" +
					"sentences = [\n" +
					"    'A puppy is a young dog that loves to play.',\n" +
					"    'A kitten is a baby cat that likes chasing toys.',\n" +
					"    'Dogs and cats are common household pets.',\n" +
					"    'Paris is the capital city of France.',\n" +
					"    'Tokyo is the capital city of Japan.',\n" +
					"    'PostgreSQL with pgvector stores and searches high-dimensional vectors.',\n" +
					"]\n\n" +
					"E, is_live = embed_texts(sentences)\n" +
					"norms = np.linalg.norm(E, axis=1)\n" +
					"print('First vector (first 8 dims):', np.round(E[0, :8], 5))\n" +
					"print('Vector L2 norms (≈1.0 if normalized):', np.round(norms, 4))", cfgJSON)),
			md("### Step 2: Explicit L2-normalization & Cosine Similarity Matrix"),
			code(
				"E_norm = E / (np.linalg.norm(E, axis=1, keepdims=True) + 1e-12)\n" +
					"sim_matrix = E_norm @ E_norm.T  # Equivalent to cosine_similarity for every pair!\n\n" +
					"import matplotlib.pyplot as plt\n" +
					"short = [f'S{i}: {s[:20]}…' for i, s in enumerate(sentences)]\n" +
					"plt.figure(figsize=(7, 5))\n" +
					"plt.imshow(sim_matrix, cmap='Blues', vmin=-0.1, vmax=1.0)\n" +
					"plt.xticks(range(len(sentences)), [f'S{i}' for i in range(len(sentences))])\n" +
					"plt.yticks(range(len(sentences)), short)\n" +
					"for r in range(len(sentences)):\n" +
					"    for c in range(len(sentences)):\n" +
					"        plt.text(c, r, f'{sim_matrix[r,c]:.2f}', ha='center', va='center', fontsize=8, color='white' if sim_matrix[r,c]>0.55 else 'black')\n" +
					"plt.colorbar(label='Cosine similarity'); plt.title('Embedding Similarity Matrix'); plt.tight_layout(); plt.show()"),
			md("### Step 3: Project high-dimensional vectors to 2D with PCA (via SVD)"),
			code(
				"Xc = E_norm - E_norm.mean(axis=0)\n" +
					"U, S, Vt = np.linalg.svd(Xc, full_matrices=False)\n" +
					"Z = Xc @ Vt[:2].T\n" +
					"evr = (S**2) / (S**2).sum()\n" +
					"plt.figure(figsize=(7, 4.5))\n" +
					"plt.scatter(Z[:, 0], Z[:, 1], s=90, color='#007aff')\n" +
					"for i, s in enumerate(sentences):\n" +
					"    plt.annotate(f'S{i}: {s[:24]}…', (Z[i, 0], Z[i, 1]), textcoords='offset points', xytext=(6, 4), fontsize=8)\n" +
					"plt.xlabel(f'PC1 ({evr[0]*100:.1f}% var)'); plt.ylabel(f'PC2 ({evr[1]*100:.1f}% var)')\n" +
					"plt.title('2D PCA Projection of Embeddings'); plt.grid(alpha=0.3); plt.show()"),
		}

	case "chunker":
		return []cell{
			header,
			md("## Document Chunking — 4 Complete Implementations from Scratch\nFixed window, Sentence-aware, Recursive separator fallback, and Token-budget chunking."),
			code(fmt.Sprintf(
				"import re\n\nCONFIG = %s\n" +
					"document = \"\"\"Retrieval-Augmented Generation (RAG) grounds LLM answers in external knowledge.\n\n" +
					"First, documents are extracted and split into overlapping chunks so meaning stays local and focused. " +
					"If chunks are too large, embeddings blur multiple topics together. If too small, crucial context is lost.\n\n" +
					"Next, each chunk is embedded into a dense vector and stored in PostgreSQL with pgvector. " +
					"At query time, hybrid retrieval fuses dense vector similarity with sparse BM25 keyword scores using RRF.\"\"\"\n\n" +
					"def chunk_fixed(text, size=140, overlap=30):\n" +
					"    step = max(1, size - overlap)\n" +
					"    return [text[i:i+size] for i in range(0, len(text), step)]\n\n" +
					"def chunk_sentence(text, max_chars=180):\n" +
					"    chunks, cur = [], ''\n" +
					"    for s in re.split(r'(?<=[.!?])\\s+', text.strip()):\n" +
					"        if cur and len(cur) + len(s) + 1 > max_chars:\n" +
					"            chunks.append(cur); cur = s\n" +
					"        else:\n" +
					"            cur = (cur + ' ' + s).strip()\n" +
					"    if cur: chunks.append(cur)\n" +
					"    return chunks\n\n" +
					"def chunk_recursive(text, size=160, seps=('\\n\\n', '\\n', '. ', ' ')):\n" +
					"    if len(text) <= size: return [text.strip()]\n" +
					"    for sep in seps:\n" +
					"        if sep in text:\n" +
					"            out, cur = [], ''\n" +
					"            for part in text.split(sep):\n" +
					"                cand = (cur + sep + part) if cur else part\n" +
					"                if len(cand) <= size: cur = cand\n" +
					"                else:\n" +
					"                    if cur: out.append(cur.strip())\n" +
					"                    cur = part\n" +
					"            if cur: out.append(cur.strip())\n" +
					"            return out\n" +
					"    return chunk_fixed(text, size, 0)\n\n" +
					"def chunk_tokens(text, max_tokens=25, overlap=5):\n" +
					"    words = text.split()\n" +
					"    step = max(1, max_tokens - overlap)\n" +
					"    return [' '.join(words[i:i+max_tokens]) for i in range(0, len(words), step)]\n\n" +
					"size = int(CONFIG.get('chunkSize', 160))\n" +
					"overlap = int(CONFIG.get('overlap', 25))\n" +
					"for name, fn in [('fixed', lambda: chunk_fixed(document, size, overlap)), ('sentence', lambda: chunk_sentence(document, size)), ('recursive', lambda: chunk_recursive(document, size)), ('token', lambda: chunk_tokens(document, 25, 5))]:\n" +
					"    res = fn()\n" +
					"    print(f'\\n=== {name.upper()} ({len(res)} chunks) ===')\n" +
					"    for i, c in enumerate(res): print(f'  [{i}] ({len(c)}c): {c!r}')", cfgJSON)),
		}

	case "retriever", "hybridRetriever", "sparseRetriever", "multiQueryRetriever":
		return []cell{
			header,
			md("## Dense Vector Search + Sparse BM25 + Hybrid Reciprocal Rank Fusion (RRF)\n$$\\text{RRF}(d) = \\sum_{r \\in \\text{rankers}} \\frac{1}{k + \\text{rank}_r(d)}$$"),
			llmHelperCell(),
			code(fmt.Sprintf(
				"import re\nfrom collections import Counter\n\nCONFIG = %s\n" +
					"corpus = [\n" +
					"    'Cosine similarity measures the angle between two embedding vectors.',\n" +
					"    'BM25 scores exact keyword overlap with term-frequency saturation (k1) and length norm (b).',\n" +
					"    'Hybrid retrieval fuses dense vector search and sparse BM25 using Reciprocal Rank Fusion (RRF).',\n" +
					"    'HNSW builds a multi-layer navigable small world graph for fast approximate nearest neighbor search.',\n" +
					"    'Semantic caching skips calling the LLM when a near-duplicate question was already answered.',\n" +
					"]\n" +
					"query = 'How does hybrid search combine BM25 keywords with vector similarity?'\n\n" +
					"# --- 1. Sparse BM25 from scratch ---\n" +
					"tok = lambda s: re.findall(r'[a-z0-9]+', s.lower())\n" +
					"t_docs = [tok(d) for d in corpus]\n" +
					"N = len(t_docs); avgdl = sum(len(d) for d in t_docs) / N\n" +
					"df = Counter(w for d in t_docs for w in set(d))\n" +
					"def bm25_score(q, d, k1=1.5, b=0.75):\n" +
					"    tf = Counter(d); s = 0.0\n" +
					"    for w in tok(q):\n" +
					"        if w in tf:\n" +
					"            idf = math.log((N - df[w] + 0.5) / (df[w] + 0.5) + 1)\n" +
					"            s += idf * tf[w]*(k1+1) / (tf[w] + k1*(1 - b + b*len(d)/avgdl))\n" +
					"    return s\n\n" +
					"# --- 2. Dense vector search (uses live EMBEDDING_MODEL if set) ---\n" +
					"E, _ = embed_texts(corpus + [query])\n" +
					"D, qv = E[:-1], E[-1]\n" +
					"dense_scores = [cosine_similarity(qv, dv) for dv in D]\n" +
					"bm25_scores = [bm25_score(query, d) for d in t_docs]\n\n" +
					"# --- 3. Reciprocal Rank Fusion (RRF) ---\n" +
					"k_rrf = int(CONFIG.get('rrfK', 60))\n" +
					"dense_rank = sorted(range(N), key=lambda i: dense_scores[i], reverse=True)\n" +
					"bm25_rank = sorted(range(N), key=lambda i: bm25_scores[i], reverse=True)\n" +
					"rrf = {}\n" +
					"for r, i in enumerate(dense_rank, 1): rrf[i] = rrf.get(i, 0.0) + 1.0 / (k_rrf + r)\n" +
					"for r, i in enumerate(bm25_rank, 1): rrf[i] = rrf.get(i, 0.0) + 1.0 / (k_rrf + r)\n\n" +
					"print(f'Query: {query!r}\\n')\n" +
					"for i, sc in sorted(rrf.items(), key=lambda x: x[1], reverse=True):\n" +
					"    print(f'RRF={sc:.5f} | Dense={dense_scores[i]:.3f} | BM25={bm25_scores[i]:.3f} | {corpus[i]}')", cfgJSON)),
		}

	case "similarity", "vectorDistance":
		return []cell{
			header,
			md("## Vector Similarity & Distance Metrics (Live Embeddings + Math)\n$$\\cos(a,b)=\\frac{a\\cdot b}{\\|a\\|_2\\|b\\|_2}, \\quad d_{L2}=\\|a-b\\|_2, \\quad d_{L1}=\\|a-b\\|_1$$"),
			llmHelperCell(),
			code(fmt.Sprintf(
				"CONFIG = %s\n" +
					"a_txt = 'A puppy is a baby dog.'\n" +
					"b_txt = 'A young canine is called a puppy.'\n" +
					"c_txt = 'Quarterly revenue grew by 12 percent.'\n" +
					"E, _ = embed_texts([a_txt, b_txt, c_txt])\n\n" +
					"def compare(label, u, v):\n" +
					"    cos = cosine_similarity(u, v)\n" +
					"    l2 = float(np.linalg.norm(u - v))\n" +
					"    l1 = float(np.sum(np.abs(u - v)))\n" +
					"    print(f'{label:24s} | cos={cos:.4f} | L2={l2:.4f} | L1={l1:.4f}')\n\n" +
					"compare('Similar pair (A, B)', E[0], E[1])\n" +
					"compare('Unrelated pair (A, C)', E[0], E[2])\n" +
					"compare('Scaled vector (A, 5*B)', E[0], 5 * E[1])", cfgJSON)),
		}

	case "llm.chat", "hyde", "queryExpander", "reranker", "relevanceScorer", "faithfulnessChecker", "graphExtractor":
		return []cell{
			header,
			md(fmt.Sprintf("## Live LLM Call for `%s`\nUses the exact same `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` configured in `.env`.", nodeType)),
			llmHelperCell(),
			code(fmt.Sprintf(
				"CONFIG = %s\nNODE_TYPE = %q\n\n" +
					"question = 'Why does hybrid search often outperform pure vector search?'\n" +
					"context = 'Hybrid search combines dense embeddings (semantic meaning) with BM25 (exact keywords, IDs, rare terms) via Reciprocal Rank Fusion.'\n" +
					"answer = 'Hybrid search combines semantic embeddings with exact BM25 keyword matching using RRF.'\n\n" +
					"prompts = {\n" +
					"    'hyde': f'Write a concise hypothetical paragraph that answers: {question}',\n" +
					"    'queryExpander': f'Generate 3 diverse search rewrites (bullet list) for: {question}',\n" +
					"    'reranker': f'Score relevance 0-10 of this chunk to the query and explain briefly.\\nQuery: {question}\\nChunk: {context}',\n" +
					"    'relevanceScorer': f'Rate relevance 0-10 of Context for Question as JSON {{\"score\": int, \"reason\": str}}.\\nQuestion: {question}\\nContext: {context}',\n" +
					"    'faithfulnessChecker': f'Check if every claim in Answer is supported by Context. Return JSON {{\"faithful\": bool, \"unsupported\": list}}.\\nContext: {context}\\nAnswer: {answer}',\n" +
					"    'graphExtractor': f'Extract (subject, relation, object) knowledge graph triples as JSON from: {context}',\n" +
					"    'llm.chat': question,\n" +
					"}\n" +
					"prompt = prompts.get(NODE_TYPE, question)\n" +
					"print('--- PROMPT ---\\n', prompt)\n" +
					"try:\n" +
					"    reply = chat_completion(prompt)\n" +
					"    print('\\n--- LIVE LLM OUTPUT ---\\n', reply)\n" +
					"except RuntimeError as e:\n" +
					"    print('\\n[INFO]', e)", cfgJSON, nodeType)),
		}

	case "colbertRetriever":
		return []cell{
			header,
			md("## ColBERT Late Interaction (MaxSim)\n$$\\text{Score}(Q, D) = \\sum_{i \\in Q} \\max_{j \\in D} \\cos(q_i, d_j)$$"),
			llmHelperCell(),
			code(fmt.Sprintf(
				"import matplotlib.pyplot as plt\nCONFIG = %s\n" +
					"q_tokens = ['capital', 'of', 'France']\n" +
					"d_tokens = ['Paris', 'is', 'the', 'capital', 'city', 'of', 'France']\n" +
					"E, _ = embed_texts(q_tokens + d_tokens)\n" +
					"Q = E[:len(q_tokens)]; D = E[len(q_tokens):]\n" +
					"Q /= (np.linalg.norm(Q, axis=1, keepdims=True) + 1e-12)\n" +
					"D /= (np.linalg.norm(D, axis=1, keepdims=True) + 1e-12)\n" +
					"S = Q @ D.T\n" +
					"print('MaxSim per query token:', dict(zip(q_tokens, np.round(S.max(axis=1), 3))))\n" +
					"print('Total ColBERT score:', round(float(S.max(axis=1).sum()), 4))\n" +
					"plt.imshow(S, cmap='Blues'); plt.xticks(range(len(d_tokens)), d_tokens, rotation=25); plt.yticks(range(len(q_tokens)), q_tokens)\n" +
					"plt.colorbar(label='Cosine sim'); plt.title('ColBERT Token×Token MaxSim'); plt.show()", cfgJSON)),
		}

	case "clustering":
		return []cell{
			header,
			md("## K-Means Clustering on Live Embeddings (from Scratch)"),
			llmHelperCell(),
			code(fmt.Sprintf(
				"import matplotlib.pyplot as plt\nCONFIG = %s\n" +
					"texts = [\n" +
					"    'A puppy is a baby dog.', 'A kitten is a baby cat.', 'Dogs bark and cats meow.',\n" +
					"    'Paris is the capital of France.', 'Tokyo is the capital of Japan.', 'Berlin is the capital of Germany.',\n" +
					"    'Python is a programming language.', 'Go compiles to static binaries.',\n" +
					"]\n" +
					"E, _ = embed_texts(texts)\n" +
					"k = int(CONFIG.get('k', 3))\n" +
					"C = E[np.linspace(0, len(E)-1, k, dtype=int)].copy()\n" +
					"for it in range(25):\n" +
					"    labels = np.linalg.norm(E[:, None, :] - C[None, :, :], axis=2).argmin(axis=1)\n" +
					"    new_C = np.array([E[labels==c].mean(0) if np.any(labels==c) else C[c] for c in range(k)])\n" +
					"    if np.allclose(new_C, C): print(f'Converged at iteration {it+1}'); break\n" +
					"    C = new_C\n" +
					"for lbl, t in sorted(zip(labels, texts)): print(f'Cluster {lbl}: {t}')", cfgJSON)),
		}

	case "semanticCache":
		return []cell{
			header,
			md("## Semantic Cache (Skip Expensive LLM Calls on Near-Duplicates)"),
			llmHelperCell(),
			code(fmt.Sprintf(
				"CONFIG = %s\n" +
					"threshold = float(CONFIG.get('threshold', 0.85))\n" +
					"cached_q = ['What is cosine similarity in vector search?', 'How does BM25 work?']\n" +
					"cached_a = ['Cosine measures the angle between normalized vectors.', 'BM25 ranks keyword overlap with TF saturation and length norm.']\n" +
					"new_q = ['Can you explain cosine similarity?', 'What is the weather in Tokyo?']\n" +
					"E, _ = embed_texts(cached_q + new_q)\n" +
					"C_emb, N_emb = E[:len(cached_q)], E[len(cached_q):]\n" +
					"for q, qv in zip(new_q, N_emb):\n" +
					"    sims = [cosine_similarity(qv, cv) for cv in C_emb]\n" +
					"    best = int(np.argmax(sims))\n" +
					"    print(f'Query: {q!r} | best_sim={sims[best]:.3f} ->', 'HIT: '+cached_a[best] if sims[best]>=threshold else 'MISS (call LLM)')", cfgJSON)),
		}

	case "tokenizer":
		return []cell{
			header,
			md("## Byte Pair Encoding (BPE) Tokenizer from Scratch"),
			code(fmt.Sprintf(
				"from collections import Counter\nCONFIG = %s\n" +
					"text = str(CONFIG.get('text', 'the cat sat on the mat the cat ran the dog sat on the mat'))\n" +
					"merges = int(CONFIG.get('merges', 12))\n" +
					"words = [list(w) + ['</w>'] for w in text.split()]\n" +
					"for step in range(1, merges + 1):\n" +
					"    pairs = Counter(p for w in words for p in zip(w, w[1:]))\n" +
					"    if not pairs: break\n" +
					"    (a, b), freq = pairs.most_common(1)[0]\n" +
					"    nw = []\n" +
					"    for w in words:\n" +
					"        row, i = [], 0\n" +
					"        while i < len(w):\n" +
					"            if i < len(w)-1 and w[i]==a and w[i+1]==b: row.append(a+b); i += 2\n" +
					"            else: row.append(w[i]); i += 1\n" +
					"        nw.append(row)\n" +
					"    words = nw\n" +
					"    print(f'Step {step:2d}: merge ({a!r}, {b!r}) -> {a+b!r} (freq={freq})')\n" +
					"print('\\nTokenized sample:', [' '.join(w) for w in words[:8]])", cfgJSON)),
		}

	case "ann":
		return []cell{
			header,
			md("## Approximate Nearest Neighbor (ANN) — Brute Force vs IVF-Flat Recall & Latency"),
			code(fmt.Sprintf(
				"import time, numpy as np\nCONFIG = %s\n" +
					"rng = np.random.default_rng(42)\n" +
					"N, D, K, n_lists = 2000, 32, 5, 16\n" +
					"X = rng.normal(0, 1, (N, D)); X /= np.linalg.norm(X, axis=1, keepdims=True)\n" +
					"q = rng.normal(0, 1, (D,)); q /= np.linalg.norm(q)\n\n" +
					"# Brute force exact\n" +
					"t0 = time.perf_counter(); exact = set(np.argsort(-(X @ q))[:K]); bf_ms = (time.perf_counter()-t0)*1000\n\n" +
					"# Simple IVF-Flat (k-means coarse buckets)\n" +
					"centroids = X[:n_lists].copy()\n" +
					"for _ in range(8):\n" +
					"    assign = np.argmax(X @ centroids.T, axis=1)\n" +
					"    centroids = np.array([X[assign==i].mean(0) if np.any(assign==i) else centroids[i] for i in range(n_lists)])\n" +
					"    centroids /= (np.linalg.norm(centroids, axis=1, keepdims=True) + 1e-12)\n" +
					"for nprobe in [1, 2, 4, 8]:\n" +
					"    probes = np.argsort(-(centroids @ q))[:nprobe]\n" +
					"    cand = np.where(np.isin(assign, probes))[0]\n" +
					"    top = set(cand[np.argsort(-(X[cand] @ q))[:K]])\n" +
					"    print(f'nprobe={nprobe:2d} | scanned={len(cand):4d}/{N} | recall@{K}={len(top & exact)/K*100:5.1f}%')\n" +
					"print(f'Exact brute-force time: {bf_ms:.3f} ms')", cfgJSON)),
		}

	default:
		return []cell{
			header,
			md(fmt.Sprintf("## Complete Local + Live Embedding Lab for `%s`\nRuns vector math, statistics, centroid/outlier checks, and live LLM/Embedding calls.", nodeType)),
			llmHelperCell(),
			code(fmt.Sprintf(
				"CONFIG = %s\n" +
					"samples = [\n" +
					"    'A puppy is a baby dog.', 'A kitten is a baby cat.',\n" +
					"    'Paris is the capital of France.', 'Mars is the fourth planet from the Sun.',\n" +
					"]\n" +
					"E, _ = embed_texts(samples)\n" +
					"centroid = E.mean(axis=0)\n" +
					"dists = [float(np.linalg.norm(v - centroid)) for v in E]\n" +
					"mean_d, std_d = float(np.mean(dists)), float(np.std(dists, ddof=1))\n" +
					"for s, d in zip(samples, dists):\n" +
					"    z = (d - mean_d) / (std_d + 1e-12)\n" +
					"    print(f'dist={d:.4f} | z={z:+.2f} | {s}')\n" +
					"print('\\nNode CONFIG:', CONFIG)", cfgJSON)),
		}
	}
}
