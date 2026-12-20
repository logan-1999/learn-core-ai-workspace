package notebooks

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestWriteCreatesValidNotebook(t *testing.T) {
	dir := t.TempDir()
	res, err := Write(dir, "alice@example.com", "chunker", map[string]any{
		"strategy":  "recursive",
		"chunkSize": 180,
		"overlap":   30,
	}, "Chunker")
	if err != nil {
		t.Fatalf("Write failed: %v", err)
	}
	full := filepath.Join(dir, filepath.FromSlash(res.Path))
	raw, err := os.ReadFile(full)
	if err != nil {
		t.Fatalf("read notebook: %v", err)
	}
	var parsed map[string]any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if int(parsed["nbformat"].(float64)) != 4 {
		t.Fatalf("expected nbformat 4, got %v", parsed["nbformat"])
	}
	cells := parsed["cells"].([]any)
	if len(cells) < 3 {
		t.Fatalf("expected at least 3 cells, got %d", len(cells))
	}
}
