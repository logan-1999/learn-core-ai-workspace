import type { FlowSpec, NodeResult, RunRecord } from './types';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8080';

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error ?? `request failed: ${res.status}`);
  }
  return body as T;
}

export async function runFlow(flow: FlowSpec): Promise<RunRecord> {
  return apiJson<RunRecord>('/api/flows/run', { method: 'POST', body: JSON.stringify(flow) });
}

// Real-time sibling of runFlow: calls onNodeStart the instant the backend
// reaches a node, and onNode once that node finishes, during the actual
// backend execution, not after it. Uses fetch's streaming response body
// rather than EventSource, since EventSource can't send a POST body (the
// flow spec) and encoding a whole flow into a URL query param risks
// hitting URL length limits for anything with an attached file.
// signal, if given, aborts the underlying fetch (and the backend's own
// in-flight request's context, letting Execute stop starting further
// nodes) the moment it fires — what a "Stop" button hooks into.
export async function runFlowStream(
  flow: FlowSpec,
  onNode: (result: NodeResult) => void,
  onNodeStart?: (nodeId: string) => void,
  signal?: AbortSignal,
): Promise<RunRecord> {
  const res = await fetch(`${API_BASE}/api/flows/run/stream`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(flow),
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `request failed: ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let record: RunRecord | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE frames are separated by a blank line; a frame may still be
    // incomplete at the end of a chunk, so only consume what's fully there.
    let sep: number;
    while ((sep = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);

      let event = 'message';
      let data = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue;
      const parsed = JSON.parse(data);

      if (event === 'node-start') onNodeStart?.((parsed as { nodeId: string }).nodeId);
      else if (event === 'node') onNode(parsed as NodeResult);
      else if (event === 'done') record = parsed as RunRecord;
      else if (event === 'error') throw new Error(parsed.error ?? 'flow run failed');
    }
  }

  if (!record) throw new Error('stream ended without a final result');
  return record;
}

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await apiFetch('/api/health');
    return res.ok;
  } catch {
    return false;
  }
}

export interface AuthUser {
  email: string;
  role: 'user' | 'admin';
}

export async function me(): Promise<AuthUser | null> {
  try {
    return await apiJson<AuthUser>('/api/auth/me');
  } catch {
    return null;
  }
}

export async function authConfig(): Promise<{ allowSignup: boolean }> {
  try {
    return await apiJson<{ allowSignup: boolean }>('/api/auth/config');
  } catch {
    return { allowSignup: true };
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  return apiJson<AuthUser>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function signup(email: string, password: string): Promise<AuthUser> {
  return apiJson<AuthUser>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function logout(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' });
}

export interface AdminUserRow {
  email: string;
  role: 'user' | 'admin';
  activeMilliseconds: number;
  lastActiveAt: string | null;
}

export async function recordActivity(milliseconds: number): Promise<boolean> {
  const response = await apiFetch('/api/activity', {
    method: 'POST',
    body: JSON.stringify({ milliseconds }),
    keepalive: true,
  });
  if (response.status === 401) return false;
  if (!response.ok) throw new Error('Could not record activity');
  return true;
}

export async function adminListUsers(): Promise<AdminUserRow[]> {
  return apiJson<AdminUserRow[]>('/api/admin/users');
}

// Deletes every chunk the calling user owns, every entity in their
// knowledge graph, and every Semantic Cache answer they've stored (never
// another user's data, every store is scoped by owner on every read and
// write). Available to any logged-in user, not just admins.
export async function clearMyVectors(): Promise<{
  chunksDeleted: number;
  entitiesDeleted: number;
  cachedAnswersDeleted: number;
}> {
  return apiJson<{ chunksDeleted: number; entitiesDeleted: number; cachedAnswersDeleted: number }>('/api/vectors/clear', {
    method: 'POST',
  });
}

// Deletes only the calling user's cached Semantic Cache answers, leaving
// their stored chunks and knowledge graph untouched: a lighter-weight reset
// for re-testing a check/store flow without wiping everything via
// clearMyVectors.
export async function clearMyCache(): Promise<{ cachedAnswersDeleted: number }> {
  return apiJson<{ cachedAnswersDeleted: number }>('/api/cache/clear', { method: 'POST' });
}

export interface VisualizationPoint {
  documentId: string;
  content: string;
  x: number;
  y: number;
}

// Every chunk the calling user owns, projected down to 2D (PCA, computed
// server-side) for plotting as a scatter chart.
export async function visualizeMyVectors(): Promise<{ points: VisualizationPoint[] }> {
  return apiJson<{ points: VisualizationPoint[] }>('/api/vectors/visualize');
}

export interface GraphTriple {
  subject: string;
  relation: string;
  object: string;
}

// Every fact in the calling user's whole knowledge graph, plus the
// deduplicated entity names involved, for drawing a node-link view the same
// way visualizeMyVectors feeds the 2D PCA scatter chart.
export async function visualizeMyGraph(): Promise<{ nodes: string[]; edges: GraphTriple[] }> {
  return apiJson<{ nodes: string[]; edges: GraphTriple[] }>('/api/graph/visualize');
}

export interface SqlQueryResult {
  columns: string[];
  rows: string[][];
}

// Runs a SELECT * FROM chunks query (optionally with your own WHERE/ORDER
// BY/LIMIT) against the vector store. The server only ever executes that
// exact shape, and always adds your own user_email filter on top of
// whatever you send, so this can never return another user's rows.
export async function runScopedQuery(query: string): Promise<SqlQueryResult> {
  return apiJson<SqlQueryResult>('/api/vectors/query', { method: 'POST', body: JSON.stringify({ query }) });
}

// Generates a prefilled step-by-step Jupyter notebook for the given node
// type/config on the shared notebooks volume and returns its JupyterLab URL.
export async function openNotebook(
  nodeType: string,
  config: Record<string, unknown>,
  nodeLabel?: string,
): Promise<{ url: string; path: string; filename: string }> {
  return apiJson<{ url: string; path: string; filename: string }>('/api/notebooks/open', {
    method: 'POST',
    body: JSON.stringify({ nodeType, config, nodeLabel: nodeLabel ?? '' }),
  });
}
