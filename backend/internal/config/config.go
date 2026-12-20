// Package config loads learn-core-ai's configuration from a .env file (if
// present) and the process environment, without pulling in a third-party
// dotenv dependency.
package config

import (
	"bufio"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	LLMProvider       string
	LLMBaseURL        string
	LLMAPIKey         string
	LLMModel          string
	LLMAPIVersion     string
	LLMTimeoutSeconds int

	EmbeddingProvider   string
	EmbeddingBaseURL    string
	EmbeddingAPIKey     string
	EmbeddingModel      string
	EmbeddingAPIVersion string
	EmbeddingDimensions int

	PostgresDSN   string
	Neo4jURI      string
	Neo4jUser     string
	Neo4jPassword string
	RedisAddr     string

	// AuthJWTSecret signs session tokens. Empty means "not set"; main.go
	// generates a random one for local dev and logs a warning, since a
	// missing secret shouldn't silently fall back to a known default.
	AuthJWTSecret   string
	AuthAllowSignup bool
	AdminEmail      string
	AdminPassword   string

	// CORSAllowedOrigins is a comma-separated allowlist. Empty allows any
	// request origin (convenient for local development).
	CORSAllowedOrigins string

	NotebooksDir     string
	JupyterPublicURL string
	JupyterToken     string

	Port string
}

// Load reads .env (searching upward from the working directory) into the
// process environment, then builds a Config from os.Getenv. Values already
// set in the environment take precedence over .env.
func Load() Config {
	loadDotEnv(findDotEnv())

	llmProvider := envOr("LLM_PROVIDER", "openai")
	llmBaseURL := os.Getenv("LLM_BASE_URL")
	llmAPIKey := os.Getenv("LLM_API_KEY")
	llmAPIVersion := os.Getenv("LLM_API_VERSION")

	embBaseURL := os.Getenv("EMBEDDING_BASE_URL")
	embAPIKey := os.Getenv("EMBEDDING_API_KEY")
	// Only inherit LLM_API_KEY when embeddings share the same endpoint, so we
	// never accidentally forward one provider's API key to another host.
	if embAPIKey == "" && (embBaseURL == "" || strings.TrimRight(embBaseURL, "/") == strings.TrimRight(llmBaseURL, "/")) {
		embAPIKey = llmAPIKey
	}
	if embBaseURL == "" {
		embBaseURL = llmBaseURL
	}

	return Config{
		LLMProvider:       llmProvider,
		LLMBaseURL:        llmBaseURL,
		LLMAPIKey:         llmAPIKey,
		LLMModel:          os.Getenv("LLM_MODEL"),
		LLMAPIVersion:     llmAPIVersion,
		LLMTimeoutSeconds: envInt("LLM_TIMEOUT_SECONDS", 60),

		EmbeddingProvider:   envOr("EMBEDDING_PROVIDER", llmProvider),
		EmbeddingBaseURL:    embBaseURL,
		EmbeddingAPIKey:     embAPIKey,
		EmbeddingModel:      os.Getenv("EMBEDDING_MODEL"),
		EmbeddingAPIVersion: envOr("EMBEDDING_API_VERSION", llmAPIVersion),
		EmbeddingDimensions: envInt("EMBEDDING_DIMENSIONS", 0),

		PostgresDSN:   envOr("POSTGRES_DSN", "postgres://learn:learn@localhost:5432/learn?sslmode=disable"),
		Neo4jURI:      envOr("NEO4J_URI", "bolt://localhost:7687"),
		Neo4jUser:     envOr("NEO4J_USER", "neo4j"),
		Neo4jPassword: envOr("NEO4J_PASSWORD", "learn-dev"),
		RedisAddr:     envOr("REDIS_ADDR", "localhost:6379"),

		AuthJWTSecret:   os.Getenv("AUTH_JWT_SECRET"),
		AuthAllowSignup: envBool("AUTH_ALLOW_SIGNUP", true),
		AdminEmail:      envOr("ADMIN_EMAIL", "admin"),
		AdminPassword:   envOr("ADMIN_PASSWORD", "admin"),

		CORSAllowedOrigins: os.Getenv("CORS_ALLOWED_ORIGINS"),

		NotebooksDir:     envOr("NOTEBOOKS_DIR", "/workspace/notebooks"),
		JupyterPublicURL: strings.TrimRight(envOr("JUPYTER_PUBLIC_URL", "/jupyter"), "/"),
		JupyterToken:     strings.TrimSpace(os.Getenv("JUPYTER_TOKEN")),

		Port: envOr("PORT", "8080"),
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return n
}

func envBool(key string, fallback bool) bool {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch raw {
	case "true", "1", "yes", "on":
		return true
	case "false", "0", "no", "off":
		return false
	default:
		return fallback
	}
}

// findDotEnv walks up from the working directory looking for a .env file,
// since `go run ./cmd/server` is typically invoked from backend/.
func findDotEnv() string {
	dir, err := os.Getwd()
	if err != nil {
		return ""
	}
	for i := 0; i < 6; i++ {
		candidate := filepath.Join(dir, ".env")
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return ""
}

func loadDotEnv(path string) {
	if path == "" {
		return
	}
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if _, exists := os.LookupEnv(key); !exists {
			os.Setenv(key, value)
		}
	}
}
