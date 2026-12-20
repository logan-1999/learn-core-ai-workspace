package nodes

import (
	"context"
	"encoding/base64"
	"testing"

	"learn-core-ai/internal/engine"
)

func TestExtractorPassesThroughTypedText(t *testing.T) {
	out, err := extractorNode{}.Run(context.Background(), engine.Value{"text": "hello world"}, nil)
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if out["text"] != "hello world" {
		t.Errorf("expected passthrough text, got %v", out["text"])
	}
}

func TestExtractorDecodesPlainTextFile(t *testing.T) {
	data := base64.StdEncoding.EncodeToString([]byte("# heading\n\nsome content"))
	out, err := extractorNode{}.Run(context.Background(), engine.Value{
		"fileName": "notes.md",
		"fileData": data,
	}, nil)
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if out["text"] != "# heading\n\nsome content" {
		t.Errorf("unexpected text: %q", out["text"])
	}
}

func TestExtractorRejectsUnsupportedExtension(t *testing.T) {
	data := base64.StdEncoding.EncodeToString([]byte("binary junk"))
	_, err := extractorNode{}.Run(context.Background(), engine.Value{
		"fileName": "archive.zip",
		"fileData": data,
	}, nil)
	if err == nil {
		t.Fatal("expected an error for an unsupported file extension")
	}
}

func TestExtractorErrorsWithNeitherFileNorText(t *testing.T) {
	_, err := extractorNode{}.Run(context.Background(), engine.Value{}, nil)
	if err == nil {
		t.Fatal("expected an error when there is nothing to extract from")
	}
}
