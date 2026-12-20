package nodes

import (
	"context"
	"fmt"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// hydeNode implements HyDE (Hypothetical Document Embeddings): instead of
// embedding the raw question, it asks the LLM to write a short, plausible
// passage that would answer it, as if it were an excerpt from a real
// document, and hands that hypothetical passage downstream for a retriever
// to embed instead. The intuition: a question and the document that answers
// it are often worded quite differently, while two documents about the same
// thing (a real one and a fabricated one) tend to be worded more alike, so
// embedding a hypothetical answer can land closer to the real match than
// embedding the question itself would.
//
// This node never touches pgvector itself; it only sets embedQuery, the
// override Retriever and Hybrid Retriever both check for. query/text stay
// the real question throughout, so the final prompt a retriever builds
// still asks the question the user actually typed, not the fabricated
// passage used only to search with.
type hydeNode struct {
	chat llm.Client
}

func (n hydeNode) Run(ctx context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("hyde: no input text")
	}

	prompt := fmt.Sprintf(
		"Write a short, plausible passage (2-4 sentences) that would answer the question below, as if it were an excerpt "+
			"from a real document. State things directly and confidently; do not mention that this is hypothetical, "+
			"and do not restate or refer to the question itself.\n\nQuestion: %s",
		query,
	)

	result, err := n.chat.Chat(ctx, []llm.Message{{Role: "user", Content: prompt}}, llm.ChatOptions{MaxTokens: 150})
	if err != nil {
		return nil, fmt.Errorf("hyde: %w", err)
	}

	return engine.Value{
		"query":            query,
		"text":             query,
		"embedQuery":       result.Content,
		"hypotheticalText": result.Content,
	}, nil
}
