package config

import "testing"

func TestEmbeddingAPIKeyInheritance(t *testing.T) {
	t.Setenv("LLM_BASE_URL", "https://api.openai.com/v1")
	t.Setenv("LLM_API_KEY", "sk-openai")
	t.Setenv("EMBEDDING_BASE_URL", "http://localhost:11434/v1")
	t.Setenv("EMBEDDING_API_KEY", "")

	cfg := Load()
	if cfg.EmbeddingAPIKey != "" {
		t.Fatalf("expected empty EmbeddingAPIKey for different host, got %q", cfg.EmbeddingAPIKey)
	}

	t.Setenv("EMBEDDING_BASE_URL", "")
	cfg = Load()
	if cfg.EmbeddingAPIKey != "sk-openai" {
		t.Fatalf("expected EmbeddingAPIKey to inherit LLM_API_KEY when sharing endpoint, got %q", cfg.EmbeddingAPIKey)
	}
	if cfg.EmbeddingBaseURL != "https://api.openai.com/v1" {
		t.Fatalf("expected EmbeddingBaseURL to inherit LLM_BASE_URL, got %q", cfg.EmbeddingBaseURL)
	}
}
