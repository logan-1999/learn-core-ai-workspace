// Package api exposes learn-core-ai's flow engine over HTTP for the React canvas.
package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"learn-core-ai/internal/auth"
	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/notebooks"
	"learn-core-ai/internal/pca"
	"learn-core-ai/internal/store/graph"
	"learn-core-ai/internal/store/pgvector"
	"learn-core-ai/internal/store/users"
)

type Server struct {
	runs           runCache
	reg            *engine.Registry
	auth           *auth.Manager
	users          userStore
	allowSignup    bool
	allowedOrigins map[string]bool
	vectors          *pgvector.Store
	graph            *graph.Store
	notebooksDir     string
	jupyterPublicURL string
	jupyterToken     string
}

type userStore interface {
	GetByEmail(context.Context, string) (*users.User, error)
	Create(context.Context, string, string, users.Role) (*users.User, error)
	List(context.Context) ([]users.User, error)
	RecordActivity(context.Context, string, int64) error
}

func (s *Server) SetAllowSignup(allow bool) {
	s.allowSignup = allow
}

func (s *Server) SetJupyter(notebooksDir, publicURL, token string) {
	if notebooksDir != "" {
		s.notebooksDir = notebooksDir
	}
	if publicURL != "" {
		s.jupyterPublicURL = strings.TrimRight(publicURL, "/")
	}
	s.jupyterToken = token
}

func (s *Server) SetCORSAllowedOrigins(raw string) {
	origins := make(map[string]bool)
	for _, part := range strings.Split(raw, ",") {
		o := strings.TrimSpace(part)
		if o != "" {
			origins[o] = true
		}
	}
	if len(origins) == 0 {
		s.allowedOrigins = nil
		return
	}
	s.allowedOrigins = origins
}

func NewServer(reg *engine.Registry, authMgr *auth.Manager, userStore *users.Store, vectors *pgvector.Store, graphStore *graph.Store) *Server {
	return &Server{reg: reg, auth: authMgr, users: userStore, allowSignup: true, vectors: vectors, graph: graphStore}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.handleHealth)

	mux.HandleFunc("GET /api/auth/config", s.handleAuthConfig)
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/signup", s.handleSignup)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/auth/me", s.requireAuth(s.handleMe))
	mux.HandleFunc("POST /api/activity", s.requireAuth(s.handleActivity))

	mux.HandleFunc("POST /api/flows/run", s.requireAuth(s.handleRunFlow))
	mux.HandleFunc("POST /api/flows/run/stream", s.requireAuth(s.handleRunFlowStream))

	mux.HandleFunc("POST /api/vectors/clear", s.requireAuth(s.handleClearMyVectors))
	mux.HandleFunc("POST /api/cache/clear", s.requireAuth(s.handleClearMyCache))
	mux.HandleFunc("GET /api/vectors/visualize", s.requireAuth(s.handleVisualizeVectors))
	mux.HandleFunc("GET /api/graph/visualize", s.requireAuth(s.handleVisualizeGraph))
	mux.HandleFunc("POST /api/vectors/query", s.requireAuth(s.handleQueryVectors))
	mux.HandleFunc("POST /api/notebooks/open", s.requireAuth(s.handleOpenNotebook))

	mux.HandleFunc("GET /api/admin/users", s.requireAdmin(s.handleAdminListUsers))

	return s.withCORS(mux)
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleRunFlow(w http.ResponseWriter, r *http.Request) {
	var flow engine.FlowSpec
	if err := json.NewDecoder(r.Body).Decode(&flow); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid flow JSON: " + err.Error()})
		return
	}

	ctx := engine.WithUserEmail(r.Context(), claimsFromContext(r.Context()).Email)
	record, err := engine.Execute(ctx, s.reg, flow, nil, nil)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, record)
}

// handleRunFlowStream is handleRunFlow's real-time sibling: instead of one
// response after the whole flow finishes, it streams a "node-start" event
// the instant the backend reaches each node, and a "node" event the moment
// that node completes, so the canvas can show a node as actively in
// progress while it runs, not just flash once it's already done. A final
// "done" event carries the same RunRecord handleRunFlow would have
// returned outright, for anything that still wants the whole result at
// once (the audit panel, total latency).
func (s *Server) handleRunFlowStream(w http.ResponseWriter, r *http.Request) {
	var request struct {
		engine.FlowSpec
		RestartFrom   string `json:"restartFrom"`
		PreviousRunID string `json:"previousRunId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid flow JSON: " + err.Error()})
		return
	}
	flow := request.FlowSpec
	owner := claimsFromContext(r.Context()).Email
	var checkpoint *engine.Checkpoint
	if request.RestartFrom != "" {
		var ok bool
		checkpoint, ok = s.runs.get(owner, request.PreviousRunID, request.RestartFrom)
		if !ok {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "Cached run unavailable or expired. Run the full flow first; restarting the backend clears cached outputs."})
			return
		}
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "streaming not supported"})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	writeEvent := func(event string, data any) {
		payload, err := json.Marshal(data)
		if err != nil {
			return
		}
		fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, payload)
		flusher.Flush()
	}

	ctx := engine.WithUserEmail(r.Context(), claimsFromContext(r.Context()).Email)
	record, err := engine.ExecuteFromCheckpoint(ctx, s.reg, flow,
		func(nodeID string) {
			writeEvent("node-start", map[string]string{"nodeId": nodeID})
		},
		func(result engine.NodeResult) {
			writeEvent("node", result)
		},
		2*time.Second,
		checkpoint,
	)
	if err != nil {
		writeEvent("error", map[string]string{"error": err.Error()})
		return
	}
	record.RunID, err = s.runs.put(owner, flow, record.Nodes)
	if err != nil {
		writeEvent("error", map[string]string{"error": "Could not cache this run for restart"})
		return
	}
	writeEvent("done", record)
}

// handleClearMyVectors deletes every chunk the calling user owns, across
// every document, every entity in their knowledge graph, and every cached
// Semantic Cache answer: the comprehensive "wipe everything" self-service
// cleanup of one's own ingested/test data. Available to any logged-in user,
// not just admins, since it can never touch another user's data (everything
// in pgvector, Neo4j, and the semantic cache is scoped by owner; see
// pgvector.Store.Search, InsertChunk, and graph.Store.UpsertTriples). A
// Semantic Cache row is deliberately sticky (that's the whole point of it),
// so this still needs to cover it here too, not just leave it to
// handleClearMyCache's own lighter-weight button, for whoever reaches for
// the one "clear everything" action without thinking about which store a
// given demo actually used.
func (s *Server) handleClearMyVectors(w http.ResponseWriter, r *http.Request) {
	email := claimsFromContext(r.Context()).Email
	deleted, err := s.vectors.DeleteAllForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not clear vector store"})
		return
	}
	entitiesDeleted, err := s.graph.DeleteAllForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not clear knowledge graph"})
		return
	}
	cachedDeleted, err := s.vectors.DeleteAllCachedAnswersForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not clear semantic cache"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{
		"chunksDeleted":        deleted,
		"entitiesDeleted":      int64(entitiesDeleted),
		"cachedAnswersDeleted": cachedDeleted,
	})
}

// handleClearMyCache deletes only the calling user's cached Semantic Cache
// answers, leaving their stored chunks and knowledge graph untouched: a
// lighter-weight reset for re-testing a check/store flow (want the next run
// to be a fresh miss again) without reaching for handleClearMyVectors's
// broader "wipe everything" action every time.
func (s *Server) handleClearMyCache(w http.ResponseWriter, r *http.Request) {
	email := claimsFromContext(r.Context()).Email
	deleted, err := s.vectors.DeleteAllCachedAnswersForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not clear semantic cache"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{"cachedAnswersDeleted": deleted})
}

type visualizationPoint struct {
	DocumentID string  `json:"documentId"`
	Content    string  `json:"content"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
}

// handleVisualizeVectors returns every chunk the calling user owns,
// projected down to 2D with PCA (see internal/pca), so the canvas can plot
// "what's actually in my vector store right now" as a scatter chart instead
// of asking someone to imagine a 1536-dimensional space. Scoped the same
// way every other vector-store endpoint is: only the caller's own chunks.
func (s *Server) handleVisualizeVectors(w http.ResponseWriter, r *http.Request) {
	email := claimsFromContext(r.Context()).Email
	chunks, err := s.vectors.AllForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load vector store"})
		return
	}

	vectors := make([][]float32, len(chunks))
	for i, c := range chunks {
		vectors[i] = c.Embedding
	}
	coords := pca.Project2D(vectors)

	points := make([]visualizationPoint, len(chunks))
	for i, c := range chunks {
		points[i] = visualizationPoint{DocumentID: c.DocumentID, Content: c.Content, X: coords[i].X, Y: coords[i].Y}
	}
	writeJSON(w, http.StatusOK, map[string]any{"points": points})
}

// handleVisualizeGraph returns every fact in the calling user's knowledge
// graph, plus the deduplicated list of entity names involved, so the canvas
// can draw a node-link view the same way handleVisualizeVectors feeds the 2D
// PCA scatter chart: "what's actually in my knowledge graph right now,"
// not just what one query's neighborhood happens to surface.
func (s *Server) handleVisualizeGraph(w http.ResponseWriter, r *http.Request) {
	email := claimsFromContext(r.Context()).Email
	triples, err := s.graph.AllForUser(r.Context(), email)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load knowledge graph"})
		return
	}

	seen := make(map[string]bool)
	nodes := make([]string, 0)
	for _, t := range triples {
		if !seen[t.Subject] {
			seen[t.Subject] = true
			nodes = append(nodes, t.Subject)
		}
		if !seen[t.Object] {
			seen[t.Object] = true
			nodes = append(nodes, t.Object)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"nodes": nodes, "edges": triples})
}

type sqlQueryRequest struct {
	Query string `json:"query"`
}

type sqlQueryResult struct {
	Columns []string   `json:"columns"`
	Rows    [][]string `json:"rows"`
}

// handleQueryVectors runs a caller-supplied query against the chunks table,
// for "show me what's actually stored" without a database client: see
// pgvector.ValidateSelectQuery for exactly what's allowed (only
// "SELECT * FROM chunks ..."), and RunScopedQuery for how it's still scoped
// to the caller's own rows regardless of what the query itself says.
// Reflecting the real Postgres error back (unlike every other handler,
// which returns a generic message) is deliberate here: the whole point is
// seeing why your own query didn't do what you expected.
func (s *Server) handleQueryVectors(w http.ResponseWriter, r *http.Request) {
	var req sqlQueryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}

	validated, err := pgvector.ValidateSelectQuery(req.Query)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	email := claimsFromContext(r.Context()).Email
	columns, rows, err := s.vectors.RunScopedQuery(r.Context(), validated, email)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	writeJSON(w, http.StatusOK, sqlQueryResult{Columns: columns, Rows: rows})
}

type openNotebookRequest struct {
	NodeType  string         `json:"nodeType"`
	Config    map[string]any `json:"config"`
	NodeLabel string         `json:"nodeLabel"`
}

func (s *Server) handleOpenNotebook(w http.ResponseWriter, r *http.Request) {
	var req openNotebookRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	nodeType := strings.TrimSpace(req.NodeType)
	if nodeType == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "nodeType is required"})
		return
	}
	dir := s.notebooksDir
	if dir == "" {
		dir = "/workspace/notebooks"
	}
	baseURL := s.jupyterPublicURL
	if baseURL == "" {
		baseURL = "/jupyter"
	}
	email := claimsFromContext(r.Context()).Email
	res, err := notebooks.Write(dir, email, nodeType, req.Config, req.NodeLabel)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not create notebook: " + err.Error()})
		return
	}
	parts := strings.Split(res.Path, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	nbURL := baseURL + "/lab/tree/" + strings.Join(parts, "/")
	if s.jupyterToken != "" {
		nbURL += "?token=" + url.QueryEscape(s.jupyterToken)
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"url":      nbURL,
		"path":     res.Path,
		"filename": res.Filename,
	})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// withCORS allows the local Vite dev server to call this API directly, with
// credentials (the session cookie) included. Set CORS_ALLOWED_ORIGINS to a
// comma-separated list to restrict origins in shared deployments.
func (s *Server) withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && (s.allowedOrigins == nil || s.allowedOrigins[origin]) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
