// Package nodes holds learn-core-ai's node implementations (chunker,
// embedder, retriever, etc.).
package nodes

import (
	"context"
	"fmt"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/graph"
	"learn-core-ai/internal/store/pgvector"
)

// Register wires every known node type into the registry. Nodes that need
// the LLM client or a datastore take them as constructor arguments rather
// than reaching for a global, so swapping providers later is a one-line
// change here.
func Register(reg *engine.Registry, chat llm.Client, vectors *pgvector.Store, graphStore *graph.Store) {
	reg.Register("input", func() engine.Runner { return inputNode{} })
	reg.Register("llm.chat", func() engine.Runner { return llmChatNode{chat: chat} })
	reg.Register("chunker", func() engine.Runner { return chunkerNode{chat: chat} })
	reg.Register("embedder.store", func() engine.Runner { return embedderStoreNode{chat: chat, store: vectors} })
	reg.Register("retriever", func() engine.Runner { return retrieverNode{chat: chat, store: vectors} })
	reg.Register("hybridRetriever", func() engine.Runner { return hybridRetrieverNode{chat: chat, store: vectors} })
	reg.Register("sparseRetriever", func() engine.Runner { return sparseRetrieverNode{store: vectors} })
	reg.Register("colbertRetriever", func() engine.Runner { return colbertRetrieverNode{chat: chat, store: vectors} })
	reg.Register("hyde", func() engine.Runner { return hydeNode{chat: chat} })
	reg.Register("queryExpander", func() engine.Runner { return queryExpanderNode{chat: chat} })
	reg.Register("multiQueryRetriever", func() engine.Runner { return multiQueryRetrieverNode{chat: chat, store: vectors} })
	reg.Register("semanticCache", func() engine.Runner { return semanticCacheNode{chat: chat, store: vectors} })
	reg.Register("graphExtractor", func() engine.Runner { return graphExtractorNode{chat: chat, graph: graphStore} })
	reg.Register("graphRetriever", func() engine.Runner { return graphRetrieverNode{chat: chat, graph: graphStore} })
	reg.Register("contextMerger", func() engine.Runner { return contextMergerNode{} })
	reg.Register("reranker", func() engine.Runner { return rerankerNode{chat: chat} })
	reg.Register("relevanceScorer", func() engine.Runner { return relevanceScorerNode{chat: chat} })
	reg.Register("faithfulnessChecker", func() engine.Runner { return faithfulnessCheckerNode{chat: chat} })
	reg.Register("similarity", func() engine.Runner { return similarityNode{chat: chat} })
	reg.Register("decision", func() engine.Runner { return decisionNode{} })
	reg.Register("extractor", func() engine.Runner { return extractorNode{} })
	reg.Register("statistics", func() engine.Runner { return statisticsNode{chat: chat} })
	reg.Register("outlier", func() engine.Runner { return outlierNode{chat: chat} })
	reg.Register("embedLines", func() engine.Runner { return embedLinesNode{chat: chat} })
	reg.Register("centroid", func() engine.Runner { return centroidNode{} })
	reg.Register("vectorDistance", func() engine.Runner { return vectorDistanceNode{} })
	reg.Register("zscoreFlag", func() engine.Runner { return zscoreFlagNode{} })
	reg.Register("describeNumbers", func() engine.Runner { return describeNumbersNode{} })
	reg.Register("histogram", func() engine.Runner { return histogramNode{} })
	reg.Register("clustering", func() engine.Runner { return clusteringNode{chat: chat} })
	reg.Register("ann", func() engine.Runner { return annNode{chat: chat} })
	reg.Register("tokenizer", func() engine.Runner { return tokenizerNode{} })
}

// input emits its config verbatim as output: the flow's starting point.
type inputNode struct{}

func (inputNode) Run(_ context.Context, _ engine.Value, config map[string]any) (engine.Value, error) {
	out := engine.Value{}
	for k, v := range config {
		out[k] = v
	}
	return out, nil
}

// llm.chat sends input["text"] to the configured LLM endpoint as a user message, with
// an optional config["system"] prompt, and returns the model's reply.
type llmChatNode struct {
	chat llm.Client
}

func (n llmChatNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	if text == "" {
		return nil, fmt.Errorf("llm.chat: no input text")
	}

	messages := []llm.Message{}
	if system, ok := config["system"].(string); ok && system != "" {
		messages = append(messages, llm.Message{Role: "system", Content: system})
	}
	messages = append(messages, llm.Message{Role: "user", Content: text})

	opts := llm.ChatOptions{}
	if t, ok := config["temperature"].(float64); ok {
		opts.Temperature = t
	}
	if m, ok := config["maxTokens"].(float64); ok {
		opts.MaxTokens = int(m)
	}

	result, err := n.chat.Chat(ctx, messages, opts)
	if err != nil {
		return nil, err
	}
	return engine.Value{
		"text":             result.Content,
		"promptTokens":     result.PromptTokens,
		"completionTokens": result.CompletionTokens,
	}, nil
}
