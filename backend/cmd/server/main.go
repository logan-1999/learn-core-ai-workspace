// Command server runs learn-core-ai's backend: the flow engine's HTTP API.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log"
	"net/http"
	"time"

	"learn-core-ai/internal/api"
	"learn-core-ai/internal/auth"
	"learn-core-ai/internal/config"
	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/nodes"
	"learn-core-ai/internal/store/graph"
	"learn-core-ai/internal/store/pgvector"
	"learn-core-ai/internal/store/users"
)

func main() {
	cfg := config.Load()

	if cfg.LLMModel == "" {
		log.Print("LLM_MODEL is not set. Chat-based nodes will return an error until you configure LLM_MODEL (and LLM_BASE_URL / LLM_API_KEY if needed).")
	}
	if cfg.EmbeddingModel == "" {
		log.Print("EMBEDDING_MODEL is not set. Embedding-based nodes will return an error until you configure EMBEDDING_MODEL (and EMBEDDING_BASE_URL / EMBEDDING_API_KEY if needed).")
	}

	llmClient := llm.NewClient(llm.Config{
		Chat: llm.EndpointConfig{
			Provider:   cfg.LLMProvider,
			BaseURL:    cfg.LLMBaseURL,
			APIKey:     cfg.LLMAPIKey,
			Model:      cfg.LLMModel,
			APIVersion: cfg.LLMAPIVersion,
		},
		Embedding: llm.EndpointConfig{
			Provider:   cfg.EmbeddingProvider,
			BaseURL:    cfg.EmbeddingBaseURL,
			APIKey:     cfg.EmbeddingAPIKey,
			Model:      cfg.EmbeddingModel,
			APIVersion: cfg.EmbeddingAPIVersion,
			Dimensions: cfg.EmbeddingDimensions,
		},
		Timeout: time.Duration(cfg.LLMTimeoutSeconds) * time.Second,
	})

	vectors, err := pgvector.New(context.Background(), cfg.PostgresDSN)
	if err != nil {
		log.Fatalf("pgvector: %v. Is Postgres running?", err)
	}
	defer vectors.Close()

	graphStore, err := graph.New(context.Background(), cfg.Neo4jURI, cfg.Neo4jUser, cfg.Neo4jPassword)
	if err != nil {
		log.Fatalf("neo4j: %v. Is Neo4j running?", err)
	}
	defer graphStore.Close(context.Background())

	userStore, err := users.New(context.Background(), cfg.PostgresDSN)
	if err != nil {
		log.Fatalf("users: %v", err)
	}
	defer userStore.Close()

	if err := seedBootstrapAdmin(context.Background(), userStore, cfg.AdminEmail, cfg.AdminPassword); err != nil {
		log.Fatalf("seed admin account: %v", err)
	}

	jwtSecret := cfg.AuthJWTSecret
	if jwtSecret == "" {
		jwtSecret = randomSecret()
		log.Printf("AUTH_JWT_SECRET not set; using a random secret for this process. Sessions will not survive a restart. Set AUTH_JWT_SECRET in .env to fix this.")
	}
	authMgr := auth.NewManager(jwtSecret)

	reg := engine.NewRegistry()
	nodes.Register(reg, llmClient, vectors, graphStore)

	server := api.NewServer(reg, authMgr, userStore, vectors, graphStore)
	server.SetAllowSignup(cfg.AuthAllowSignup)
	server.SetCORSAllowedOrigins(cfg.CORSAllowedOrigins)
	server.SetJupyter(cfg.NotebooksDir, cfg.JupyterPublicURL, cfg.JupyterToken)

	addr := ":" + cfg.Port
	log.Printf("learn-core-ai backend listening on %s", addr)
	if err := http.ListenAndServe(addr, server.Routes()); err != nil {
		log.Fatal(err)
	}
}

// seedBootstrapAdmin ensures the configured admin account (admin/admin by
// default) exists on a fresh database. Existing credentials are preserved
// rather than overwritten on each startup.
func seedBootstrapAdmin(ctx context.Context, store *users.Store, email, password string) error {
	if email == "" || password == "" {
		return nil
	}
	_, err := store.GetByEmail(ctx, email)
	if err == nil {
		return nil
	}
	if !errors.Is(err, users.ErrNotFound) {
		return err
	}

	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}
	_, err = store.Create(ctx, email, hash, users.RoleAdmin)
	if err != nil && !errors.Is(err, users.ErrAlreadyExists) {
		return err
	}
	if email == "admin" && password == "admin" {
		log.Printf("seeded default admin account (username: %q, password: %q). Change ADMIN_PASSWORD before any shared deployment.", email, password)
	} else {
		log.Printf("seeded bootstrap admin account (username: %q).", email)
	}
	return nil
}

func randomSecret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
