# learn-core-ai

An interactive visual playground for learning core AI concepts and building retrieval-augmented generation (RAG) workflows — bring your own LLM and embedding models, and run it on your laptop with Docker Compose or on Kubernetes with Helm.

## What this repository is for

Modern AI pipelines are often hidden behind opaque SDK calls. **learn-core-ai** lets you wire up every stage on a drag-and-drop canvas, execute flows live with real-time streaming node status, inspect intermediate outputs and vector/graph storage, and read interactive explanations of how each algorithm works under the hood.

It runs completely standalone with **no vendor lock-in**: plug in any OpenAI-compatible API (OpenAI, Ollama, LM Studio, vLLM, Groq, OpenRouter, LiteLLM, etc.) or Azure OpenAI — and optionally use separate providers for chat and embeddings.

## Screenshots

### Visual flow canvas & live execution
Run multi-node pipelines with real-time streaming output, per-node latency badges, and side-by-side comparisons (shown here: all seven chunking strategies running on the same input).

![Visual flow canvas showing live execution of all seven chunking strategies](docs/screenshots/chunking-execution.png)

### Ready-to-run workflow templates
Built-in sheet templates cover RAG ingestion and query, embeddings exploration, chunking, semantic caching, hybrid retrieval (Vector + BM25 fused with RRF), late interaction (ColBERT), query transformation, knowledge graphs, and evaluation.

![Hybrid Retriever workflow template on the canvas](docs/screenshots/hybrid-retriever.png)

### Interactive Learn guides & live demos
Every node includes a **Learn** modal explaining the intuition, algorithm, and trade-offs — complete with interactive client-side demos (such as adjusting RRF `k` below) and an **Open in Jupyter** shortcut.

![Hybrid Retriever interactive Learn modal with live RRF slider demo](docs/screenshots/learn-modal-demo.png)

### Vector & data explorer
Inspect stored `pgvector` chunks projected to 2D with PCA, explore Neo4j knowledge graph entities, and run scoped SQL queries right from the **Visualize** view.

![Visualize page showing 2D PCA map of stored embeddings and knowledge graph section](docs/screenshots/visualize-data.png)

## What this provides

### Visual flow canvas & live execution
- Drag-and-drop workflow builder with multiple sheet tabs, notes, and live SSE streaming execution (`node-start` / `node` / `done` events) with checkpoint restart.
- Per-user data isolation: each user's vector chunks, semantic cache, and knowledge graph are scoped to their account.
- Built-in **Data** page with:
  - Scoped SQL explorer (`SELECT * FROM chunks ...`)
  - 2D PCA scatter visualization of stored embeddings
  - Interactive knowledge graph node-link view
  - One-click clear buttons for vector store and semantic cache

### Built-in nodes
- **Inputs:** Document, Question, Sentence, Text list, Search corpus, Tokenization text
- **Document ingestion:** Text extraction (PDF, plain text, images via Tesseract OCR when installed), Decision routing, **7 Chunking strategies** (Fixed, Sentence, Recursive, Markdown, Python, Token, Semantic), Embed + Store (`pgvector`), Knowledge Graph extractor (`Neo4j`)
- **Retrieval & response:** **6 Retrievers** (Vector, Sparse BM25, Hybrid RRF, Graph multi-hop, ColBERT late interaction, Multi-Query), Query transforms (HyDE, Query Expander), LLM-scored Reranker, Combine Context, Semantic Cache (Check / Store), LLM Chat
- **RAG evaluation:** Relevance Scorer (0–10), Faithfulness Checker
- **Embedding & math lab:** Similarity (Cosine / Euclidean / Manhattan), Embedding Statistics, Outlier Detector, K-Means Clustering, ANN Benchmark (brute force vs IVF-Flat vs HNSW), BPE Tokenizer (pure local, no API required), plus step-by-step math nodes (Embed Lines, Centroid, Vector Distance, Z-Score Flag, Describe Numbers, Histogram)

### Interactive learning guides
Each concept includes an interactive **Learn** modal with formula explanations and client-side live demos (chunking, embeddings, similarity, retrieval, hybrid fusion, graph hops, semantic caching, clustering, outliers, ANN, statistics, and BPE tokenization).

## Architecture

| Component | Tech | Purpose |
|---|---|---|
| Frontend | React, TypeScript, Vite, Nginx | Visual flow canvas, learning demos, Data explorer; Nginx proxies `/api/` to backend |
| Backend | Go | Flow engine, SSE streaming, auth, provider-agnostic LLM/embedding client, PCA, BM25, HNSW, BPE |
| Vector & user store | PostgreSQL 16 + `pgvector` | Dynamic-dimension `vector` columns for chunks & semantic cache, plus user accounts |
| Graph store | Neo4j 5 Community | Per-user entity/relation knowledge graph |
| Cache service | Redis 7 | Included in local Compose and optional in Helm |

## How to run it

### Option 1: Docker Compose (easiest on a laptop)

No Go or Node installation required.

1. Copy `.env.example` to `.env` and set your LLM and embedding models:
   ```sh
   cp .env.example .env
   ```
   For example, with OpenAI:
   ```env
   LLM_PROVIDER=openai
   LLM_BASE_URL=https://api.openai.com/v1
   LLM_API_KEY=sk-...
   LLM_MODEL=gpt-4o-mini
   EMBEDDING_MODEL=text-embedding-3-small
   ```
   Or with local **Ollama** (no API key needed):
   ```env
   LLM_PROVIDER=openai
   LLM_BASE_URL=http://host.docker.internal:11434/v1
   LLM_API_KEY=
   LLM_MODEL=llama3.2
   EMBEDDING_MODEL=nomic-embed-text
   ```
   *(The backend automatically connects to the `postgres`, `neo4j`, and `redis` Compose services.)*

2. Start the full stack:
   ```sh
   docker compose up -d --build
   ```

3. Open **http://localhost:3000** and log in with `admin` / `admin` (or sign up for a new local account).

To stop services without deleting data:
```sh
docker compose down
```

*(Use `docker compose down -v` only if you want to wipe local Postgres and Neo4j volumes.)*

---

### Option 2: Local development (hot reload)

1. Start only the datastores:
   ```sh
   docker compose up -d postgres neo4j redis
   ```

2. Configure `.env` at the repo root (using `localhost` URLs for datastores and Ollama if running locally).

3. Run the Go backend:
   ```sh
   cd backend
   go run ./cmd/server
   ```

4. Run the Vite frontend dev server in a second terminal:
   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

5. Open **http://localhost:5173** (talks to the backend at `http://localhost:8080`).

---

### Option 3: Kubernetes with Helm

A self-contained Helm chart lives at [k8s/charts/learn-core-ai](k8s/charts/learn-core-ai).

#### Install directly into any cluster

```sh
helm install learn-core-ai ./k8s/charts/learn-core-ai \
  --namespace learn-core-ai --create-namespace \
  --set llm.baseUrl="https://api.openai.com/v1" \
  --set llm.model="gpt-4o-mini" \
  --set llm.apiKey="sk-..." \
  --set embedding.model="text-embedding-3-small"
```

If you prefer not to pass secrets via `--set`, create a Kubernetes Secret and pass `--set existingSecret=my-secret` containing any of:
`POSTGRES_PASSWORD`, `NEO4J_PASSWORD`, `AUTH_JWT_SECRET`, `ADMIN_PASSWORD`, `LLM_API_KEY`, `EMBEDDING_API_KEY`.

When `existingSecret` is not set, the chart automatically generates random passwords for Postgres, Neo4j, and `AUTH_JWT_SECRET` and preserves them across `helm upgrade`.

#### Test locally with k3d

```sh
# 1. Create a small local k3d cluster
k3d cluster create learn-core-ai

# 2. Build local images and import them into k3d
docker build -f docker/backend.Dockerfile -t learn-core-ai-backend:local .
docker build -f docker/frontend.Dockerfile -t learn-core-ai-frontend:local .
k3d image import learn-core-ai-backend:local learn-core-ai-frontend:local -c learn-core-ai

# 3. Install the Helm chart using the local images
helm install learn-core-ai ./k8s/charts/learn-core-ai \
  --namespace learn-core-ai --create-namespace \
  --set backend.image.repository=learn-core-ai-backend \
  --set backend.image.tag=local \
  --set frontend.image.repository=learn-core-ai-frontend \
  --set frontend.image.tag=local \
  --set llm.baseUrl="http://host.k3d.internal:11434/v1" \
  --set llm.model="llama3.2" \
  --set embedding.model="nomic-embed-text"

# 4. Port-forward and open the UI
kubectl port-forward -n learn-core-ai svc/learn-core-ai-frontend 3000:80
```

Open **http://localhost:3000** in your browser. To clean up:
```sh
k3d cluster delete learn-core-ai
```

See [k8s/charts/learn-core-ai/values.yaml](k8s/charts/learn-core-ai/values.yaml) for all configurable Helm values (ingress, resource limits, storage classes, disabling Redis, separate chat/embedding endpoints, etc.).

## Configuring your own LLM & embedding models

The backend uses dynamic-dimension `pgvector` columns (`vector`, not `vector(1536)`), so **any embedding model dimension works** out of the box (384, 768, 1024, 1536, 3072, etc.). If you switch to an embedding model with a different dimension size, clear your stored vectors and semantic cache from the **Data** page before re-ingesting.

### Examples

| Setup | Variables |
|---|---|
| **OpenAI** | `LLM_BASE_URL=https://api.openai.com/v1`, `LLM_API_KEY=sk-...`, `LLM_MODEL=gpt-4o-mini`, `EMBEDDING_MODEL=text-embedding-3-small` |
| **Ollama (local)** | `LLM_BASE_URL=http://localhost:11434/v1`, `LLM_MODEL=llama3.2`, `EMBEDDING_MODEL=nomic-embed-text` (no API key needed) |
| **Azure OpenAI** | `LLM_PROVIDER=azure`, `LLM_BASE_URL=https://<res>.openai.azure.com`, `LLM_API_KEY=...`, `LLM_API_VERSION=2024-10-21`, `LLM_MODEL=<chat-deployment>`, `EMBEDDING_MODEL=<embed-deployment>` |
| **Mixed (e.g. Groq chat + local Ollama embeddings)** | `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_API_KEY=gsk_...`, `LLM_MODEL=llama-3.3-70b-versatile`, `EMBEDDING_BASE_URL=http://localhost:11434/v1`, `EMBEDDING_MODEL=nomic-embed-text` |

> **Security note:** When `EMBEDDING_BASE_URL` points to a different host than `LLM_BASE_URL`, `LLM_API_KEY` is intentionally **not** inherited as `EMBEDDING_API_KEY`, so your chat provider's key is never sent to a different endpoint.

If `LLM_MODEL` or `EMBEDDING_MODEL` is left empty, the backend still starts normally so you can explore the UI and pure-local nodes (like the BPE Tokenizer and Sparse BM25 retriever); nodes that call an unconfigured model will return a clear configuration error.

## Acceptable `.env` variables

All variables can be set in `.env` (for local runs and Docker Compose) or as process environment variables (which take precedence over `.env`).

### Chat / LLM

| Variable | Required | Default | Description / Acceptable values |
|---|---|---|---|
| `LLM_PROVIDER` | No | `openai` | `openai` (any OpenAI-compatible API) or `azure` (Azure OpenAI) |
| `LLM_BASE_URL` | No* | `https://api.openai.com/v1` (for `openai`) | Base URL including `/v1` for OpenAI-compatible servers, or resource endpoint for Azure. *Required for `azure`.* |
| `LLM_API_KEY` | No* | *(empty)* | API key for the chat provider. Omitted when empty (works with unauthenticated Ollama/LM Studio/vLLM). *Required for `azure`.* |
| `LLM_MODEL` | For chat nodes | *(empty)* | Chat model name (OpenAI-compatible) or deployment name (Azure), e.g. `gpt-4o-mini`, `llama3.2` |
| `LLM_API_VERSION` | Only for `azure` | *(empty)* | Azure OpenAI API version, e.g. `2024-10-21` |
| `LLM_TIMEOUT_SECONDS` | No | `60` | HTTP request timeout in seconds for chat and embedding calls |

### Embeddings

| Variable | Required | Default | Description / Acceptable values |
|---|---|---|---|
| `EMBEDDING_PROVIDER` | No | `LLM_PROVIDER` | `openai` or `azure` |
| `EMBEDDING_BASE_URL` | No | `LLM_BASE_URL` | Base URL for embeddings (overrides `LLM_BASE_URL`) |
| `EMBEDDING_API_KEY` | No | `LLM_API_KEY` (only if same base URL) | API key for the embedding provider |
| `EMBEDDING_MODEL` | For embedding nodes | *(empty)* | Embedding model name or Azure deployment name, e.g. `text-embedding-3-small`, `nomic-embed-text` |
| `EMBEDDING_API_VERSION` | Only for `azure` | `LLM_API_VERSION` | Azure OpenAI API version for embeddings |
| `EMBEDDING_DIMENSIONS` | No | `0` (model default) | Optional integer passed as `dimensions` in embedding requests when `> 0` |

### Datastores

| Variable | Required | Default | Description |
|---|---|---|---|
| `POSTGRES_USER` | No | `learn` | Used by `docker-compose.yml` |
| `POSTGRES_PASSWORD` | No | `learn` | Used by `docker-compose.yml` |
| `POSTGRES_DB` | No | `learn` | Used by `docker-compose.yml` |
| `POSTGRES_DSN` | No | `postgres://learn:learn@localhost:5432/learn?sslmode=disable` | PostgreSQL connection string (overridden automatically inside Docker Compose & Helm) |
| `NEO4J_URI` | No | `bolt://localhost:7687` | Neo4j Bolt URI (overridden automatically inside Docker Compose & Helm) |
| `NEO4J_USER` | No | `neo4j` | Neo4j username |
| `NEO4J_PASSWORD` | No | `learn-dev` | Neo4j password |
| `REDIS_ADDR` | No | `localhost:6379` | Redis address (reserved / optional in Helm) |
| `POSTGRES_VOLUME_NAME` | No | `learn-core-ai_pgdata` | Optional Docker Compose volume name override |
| `NEO4J_VOLUME_NAME` | No | `learn-core-ai_neo4jdata` | Optional Docker Compose volume name override |

### Authentication & server

| Variable | Required | Default | Description / Acceptable values |
|---|---|---|---|
| `PORT` | No | `8080` | Backend HTTP listen port |
| `AUTH_JWT_SECRET` | No (recommended for shared use) | Random per start | Secret used to sign HTTP-only session cookies (7-day expiry) |
| `AUTH_ALLOW_SIGNUP` | No | `true` | `true`/`false` — enable or disable self-service user sign-up |
| `ADMIN_EMAIL` | No | `admin` | Bootstrap admin username/email seeded on first startup |
| `ADMIN_PASSWORD` | No | `admin` | Bootstrap admin password seeded on first startup |
| `CORS_ALLOWED_ORIGINS` | No | *(empty — reflect origin)* | Comma-separated origin allowlist for cross-origin API requests |

### Frontend (build-time)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_BASE` | No | `http://localhost:8080` (dev) / `""` (Docker) | API base URL compiled into the frontend bundle; empty uses same-origin `/api/` proxy via Nginx |

## Security & Secrets

- Never commit `.env` files, API keys, or Kubernetes Secret manifests (`.gitignore` already excludes `.env` and `.env.*` except `.env.example`).
- The default `admin` / `admin` credentials and permissive CORS defaults are intended for local playgrounds only. Before exposing a shared instance, set a strong `ADMIN_PASSWORD`, a persistent `AUTH_JWT_SECRET`, and `CORS_ALLOWED_ORIGINS`, and optionally set `AUTH_ALLOW_SIGNUP=false`.
- In Kubernetes, prefer `existingSecret` in Helm rather than placing live API keys directly inside `values.yaml`.
