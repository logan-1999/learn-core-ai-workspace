package nodes

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// embedderStoreNode embeds each incoming chunk via the configured embedding model and
// writes it to pgvector under a document id: the "ingest" half of RAG.
type embedderStoreNode struct {
	chat  llm.Client
	store *pgvector.Store
}

func (n embedderStoreNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	chunks, ok := input["chunks"].([]string)
	if !ok || len(chunks) == 0 {
		return nil, fmt.Errorf("embedder.store: no chunks in input")
	}

	documentID, _ := config["documentId"].(string)
	if documentID == "" {
		documentID = "doc-" + randomHex(4)
	}
	tagsStr, _ := input["tags"].(string)
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	dimensions := 0
	vectors := make([][]float32, 0, len(chunks))
	for _, chunk := range chunks {
		embedded, err := n.chat.Embed(ctx, chunk)
		if err != nil {
			return nil, fmt.Errorf("embedder.store: embed chunk: %w", err)
		}
		dimensions = len(embedded.Vector)
		if err := n.store.InsertChunk(ctx, documentID, chunk, embedded.Vector, tags, ownerEmail); err != nil {
			return nil, err
		}
		vectors = append(vectors, embedded.Vector)
	}
	statistics, err := statisticsFromVectors(vectors, "document-chunks")
	if err != nil {
		return nil, err
	}

	return engine.Value{
		"embeddingStats": map[string]engine.Value{"document-chunks": statistics},
		"documentId":     documentID,
		"chunksStored":   len(chunks),
		"dimensions":     dimensions,
		"tags":           tags,
	}, nil
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// parseTags splits a user-typed comma-separated tag list into a clean
// slice, trimming whitespace and dropping empties, so "a, ,b" and "a,b"
// behave the same instead of storing a blank tag.
func parseTags(s string) []string {
	if s == "" {
		return nil
	}
	var tags []string
	for _, t := range strings.Split(s, ",") {
		t = strings.TrimSpace(t)
		if t != "" {
			tags = append(tags, t)
		}
	}
	return tags
}
