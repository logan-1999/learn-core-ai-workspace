package llm

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOpenAICompatibleChatAndEmbed(t *testing.T) {
	var gotAuth, gotPath string
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Errorf("decode body: %v", err)
		}
		if r.URL.Path == "/v1/chat/completions" {
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"hello"}}],"usage":{"prompt_tokens":3,"completion_tokens":1}}`))
			return
		}
		_, _ = w.Write([]byte(`{"data":[{"embedding":[0.1,0.2,0.3]}]}`))
	}))
	defer srv.Close()

	c := NewClient(Config{
		Chat: EndpointConfig{
			Provider: "openai",
			BaseURL:  srv.URL + "/v1/",
			APIKey:   "sk-test",
			Model:    "gpt-4o-mini",
		},
		Embedding: EndpointConfig{
			Provider:   "openai",
			BaseURL:    srv.URL + "/v1",
			Model:      "nomic-embed-text",
			Dimensions: 3,
		},
	})

	chatRes, err := c.Chat(context.Background(), []Message{{Role: "user", Content: "hi"}}, ChatOptions{MaxTokens: 50, Temperature: 0.2})
	if err != nil {
		t.Fatalf("Chat() error = %v", err)
	}
	if gotPath != "/v1/chat/completions" || gotAuth != "Bearer sk-test" {
		t.Fatalf("unexpected chat request: path=%q auth=%q", gotPath, gotAuth)
	}
	if gotBody["model"] != "gpt-4o-mini" {
		t.Fatalf("chat model = %v, want gpt-4o-mini", gotBody["model"])
	}
	if chatRes.Content != "hello" || chatRes.PromptTokens != 3 || chatRes.CompletionTokens != 1 {
		t.Fatalf("unexpected chat result: %+v", chatRes)
	}

	gotBody = nil
	embedRes, err := c.Embed(context.Background(), "hello world")
	if err != nil {
		t.Fatalf("Embed() error = %v", err)
	}
	if gotPath != "/v1/embeddings" || gotAuth != "" {
		t.Fatalf("unexpected embed request (no API key should omit Authorization): path=%q auth=%q", gotPath, gotAuth)
	}
	if gotBody["model"] != "nomic-embed-text" || gotBody["dimensions"] != float64(3) {
		t.Fatalf("unexpected embed body: %+v", gotBody)
	}
	if len(embedRes.Vector) != 3 {
		t.Fatalf("embed vector length = %d, want 3", len(embedRes.Vector))
	}
}

func TestAzureOpenAIRequestShape(t *testing.T) {
	var gotKey, gotURI string
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotKey = r.Header.Get("api-key")
		gotURI = r.URL.RequestURI()
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Errorf("decode body: %v", err)
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"azure-ok"}}]}`))
	}))
	defer srv.Close()

	c := NewClient(Config{
		Chat: EndpointConfig{
			Provider:   "azure",
			BaseURL:    srv.URL,
			APIKey:     "azure-key",
			Model:      "my-deployment",
			APIVersion: "2024-10-21",
		},
	})

	res, err := c.Chat(context.Background(), []Message{{Role: "user", Content: "hi"}}, ChatOptions{})
	if err != nil {
		t.Fatalf("Chat() error = %v", err)
	}
	if gotKey != "azure-key" || gotURI != "/openai/deployments/my-deployment/chat/completions?api-version=2024-10-21" {
		t.Fatalf("unexpected azure request: key=%q uri=%q", gotKey, gotURI)
	}
	if _, hasModel := gotBody["model"]; hasModel {
		t.Fatalf("azure body should not include model field: %+v", gotBody)
	}
	if res.Content != "azure-ok" {
		t.Fatalf("content = %q, want azure-ok", res.Content)
	}
}

func TestMissingModelReturnsHelpfulError(t *testing.T) {
	c := NewClient(Config{})
	if _, err := c.Chat(context.Background(), []Message{{Role: "user", Content: "hi"}}, ChatOptions{}); err == nil || !strings.Contains(err.Error(), "LLM_MODEL") {
		t.Fatalf("expected error mentioning LLM_MODEL, got %v", err)
	}
	if _, err := c.Embed(context.Background(), "hi"); err == nil || !strings.Contains(err.Error(), "EMBEDDING_MODEL") {
		t.Fatalf("expected error mentioning EMBEDDING_MODEL, got %v", err)
	}
}
