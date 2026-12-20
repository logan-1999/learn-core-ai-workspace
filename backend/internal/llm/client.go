// Package llm provides a provider-agnostic client for chat completions and
// embeddings. It supports any OpenAI-compatible API (OpenAI, Ollama, LM Studio,
// vLLM, Groq, OpenRouter, LiteLLM, etc.) as well as Azure OpenAI, and allows
// chat and embedding models to be configured independently.
package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	ProviderOpenAI = "openai"
	ProviderAzure  = "azure"

	defaultOpenAIBaseURL = "https://api.openai.com/v1"
	defaultTimeout       = 60 * time.Second
)

type Client interface {
	Chat(ctx context.Context, messages []Message, opts ChatOptions) (ChatResult, error)
	Embed(ctx context.Context, input string) (EmbedResult, error)
}

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ChatOptions struct {
	Temperature float64
	MaxTokens   int
}

type ChatResult struct {
	Content          string
	PromptTokens     int
	CompletionTokens int
}

type EmbedResult struct {
	Vector []float32
}

// EndpointConfig describes one OpenAI-compatible or Azure OpenAI endpoint.
type EndpointConfig struct {
	// Provider is "openai" (default, any OpenAI-compatible API) or "azure".
	Provider   string
	BaseURL    string
	APIKey     string
	Model      string
	APIVersion string
	// Dimensions is optional; when > 0 it is sent in embedding requests.
	Dimensions int
}

// Config configures chat and embedding endpoints independently.
type Config struct {
	Chat      EndpointConfig
	Embedding EndpointConfig
	Timeout   time.Duration
}

type client struct {
	chat      EndpointConfig
	embedding EndpointConfig
	hc        *http.Client
}

// NewClient constructs a provider-agnostic LLM and embedding client.
// Configuration errors are returned on Chat/Embed calls so the server can
// still boot and serve non-LLM nodes (e.g., BPE tokenizer, BM25, UI).
func NewClient(cfg Config) Client {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	return &client{
		chat:      cfg.Chat,
		embedding: cfg.Embedding,
		hc:        &http.Client{Timeout: timeout},
	}
}

func resolveEndpoint(cfg EndpointConfig, kind string) (EndpointConfig, error) {
	ep := cfg
	ep.Provider = strings.ToLower(strings.TrimSpace(ep.Provider))
	if ep.Provider == "" {
		ep.Provider = ProviderOpenAI
	}
	ep.BaseURL = strings.TrimRight(strings.TrimSpace(ep.BaseURL), "/")
	ep.APIKey = strings.TrimSpace(ep.APIKey)
	ep.Model = strings.TrimSpace(ep.Model)
	ep.APIVersion = strings.TrimSpace(ep.APIVersion)

	modelVar := "LLM_MODEL"
	baseVar := "LLM_BASE_URL"
	keyVar := "LLM_API_KEY"
	verVar := "LLM_API_VERSION"
	if kind == "embedding" {
		modelVar = "EMBEDDING_MODEL"
		baseVar = "EMBEDDING_BASE_URL"
		keyVar = "EMBEDDING_API_KEY"
		verVar = "EMBEDDING_API_VERSION"
	}

	switch ep.Provider {
	case ProviderOpenAI:
		if ep.BaseURL == "" {
			ep.BaseURL = defaultOpenAIBaseURL
		}
	case ProviderAzure:
		if ep.BaseURL == "" {
			return ep, fmt.Errorf("%s provider is azure but %s is not set", kind, baseVar)
		}
		if ep.APIVersion == "" {
			return ep, fmt.Errorf("%s provider is azure but %s is not set", kind, verVar)
		}
		if ep.APIKey == "" {
			return ep, fmt.Errorf("%s provider is azure but %s is not set", kind, keyVar)
		}
	default:
		return ep, fmt.Errorf("unsupported %s provider %q (expected %q or %q)", kind, ep.Provider, ProviderOpenAI, ProviderAzure)
	}

	if ep.Model == "" {
		return ep, fmt.Errorf("%s is not configured: set %s in your environment or .env file", kind, modelVar)
	}
	return ep, nil
}

func endpointURL(ep EndpointConfig, resource string) string {
	if ep.Provider == ProviderAzure {
		return fmt.Sprintf("%s/openai/deployments/%s/%s?api-version=%s", ep.BaseURL, ep.Model, resource, ep.APIVersion)
	}
	return fmt.Sprintf("%s/%s", ep.BaseURL, resource)
}

func newJSONRequest(ctx context.Context, ep EndpointConfig, resource string, body any) (*http.Request, error) {
	buf, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpointURL(ep, resource), bytes.NewReader(buf))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if ep.Provider == ProviderAzure {
		req.Header.Set("api-key", ep.APIKey)
	} else if ep.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+ep.APIKey)
	}
	return req, nil
}

func (c *client) Chat(ctx context.Context, messages []Message, opts ChatOptions) (ChatResult, error) {
	ep, err := resolveEndpoint(c.chat, "chat")
	if err != nil {
		return ChatResult{}, err
	}

	body := map[string]any{"messages": messages}
	if ep.Provider == ProviderOpenAI {
		body["model"] = ep.Model
	}
	if opts.MaxTokens > 0 {
		body["max_tokens"] = opts.MaxTokens
	}
	if opts.Temperature != 0 {
		body["temperature"] = opts.Temperature
	}

	req, err := newJSONRequest(ctx, ep, "chat/completions", body)
	if err != nil {
		return ChatResult{}, err
	}
	resp, err := c.hc.Do(req)
	if err != nil {
		return ChatResult{}, fmt.Errorf("llm chat request (%s): %w", ep.Model, err)
	}
	defer resp.Body.Close()

	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return ChatResult{}, fmt.Errorf("llm chat (%s): status %d: %s", ep.Model, resp.StatusCode, truncate(raw, 500))
	}

	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return ChatResult{}, fmt.Errorf("llm chat (%s): decode response: %w", ep.Model, err)
	}
	if len(parsed.Choices) == 0 {
		return ChatResult{}, fmt.Errorf("llm chat (%s): no choices in response", ep.Model)
	}
	return ChatResult{
		Content:          parsed.Choices[0].Message.Content,
		PromptTokens:     parsed.Usage.PromptTokens,
		CompletionTokens: parsed.Usage.CompletionTokens,
	}, nil
}

func (c *client) Embed(ctx context.Context, input string) (EmbedResult, error) {
	ep, err := resolveEndpoint(c.embedding, "embedding")
	if err != nil {
		return EmbedResult{}, err
	}

	body := map[string]any{"input": input}
	if ep.Provider == ProviderOpenAI {
		body["model"] = ep.Model
	}
	if ep.Dimensions > 0 {
		body["dimensions"] = ep.Dimensions
	}

	req, err := newJSONRequest(ctx, ep, "embeddings", body)
	if err != nil {
		return EmbedResult{}, err
	}
	resp, err := c.hc.Do(req)
	if err != nil {
		return EmbedResult{}, fmt.Errorf("llm embed request (%s): %w", ep.Model, err)
	}
	defer resp.Body.Close()

	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return EmbedResult{}, fmt.Errorf("llm embed (%s): status %d: %s", ep.Model, resp.StatusCode, truncate(raw, 500))
	}

	var parsed struct {
		Data []struct {
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return EmbedResult{}, fmt.Errorf("llm embed (%s): decode response: %w", ep.Model, err)
	}
	if len(parsed.Data) == 0 {
		return EmbedResult{}, fmt.Errorf("llm embed (%s): no data in response", ep.Model)
	}
	return EmbedResult{Vector: parsed.Data[0].Embedding}, nil
}

func truncate(b []byte, n int) string {
	if len(b) <= n {
		return string(b)
	}
	return string(b[:n]) + "…"
}
