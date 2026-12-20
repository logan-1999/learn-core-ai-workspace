package nodes

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

func TestSplitRecursiveMarkdownKeepsHeaders(t *testing.T) {
	text := "# Title\n\nIntro paragraph here.\n\n## Section One\n\n" +
		"Some content about section one that is reasonably long to force " +
		"wrapping behavior in the splitter logic.\n\n## Section Two\n\n" +
		"More content here for section two, also fairly long so we can see " +
		"how it behaves under the size limit picked for this test."

	chunks := splitRecursive(text, 120, markdownSeparators)
	if len(chunks) < 2 {
		t.Fatalf("expected multiple chunks, got %d: %q", len(chunks), chunks)
	}
	for _, c := range chunks {
		if len(c) > 120 {
			t.Errorf("chunk exceeds maxSize 120 (%d): %q", len(c), c)
		}
	}
	joined := strings.Join(chunks, " ")
	if !strings.Contains(joined, "## Section One") || !strings.Contains(joined, "## Section Two") {
		t.Errorf("expected section headers to survive in output, got: %q", chunks)
	}
}

func TestSplitRecursivePythonKeepsDefWithBody(t *testing.T) {
	text := "import os\n\ndef foo():\n    return 1\n\n\ndef bar():\n    x = 1\n    y = 2\n    return x + y\n\n\nclass Baz:\n    def method(self):\n        pass\n"

	chunks := splitRecursive(text, 40, pythonSeparators)
	if len(chunks) == 0 {
		t.Fatal("expected at least one chunk")
	}
	foundFoo, foundClass := false, false
	for _, c := range chunks {
		if len(c) > 40 {
			t.Errorf("chunk exceeds maxSize 40 (%d): %q", len(c), c)
		}
		if strings.Contains(c, "def foo") && strings.Contains(c, "return 1") {
			foundFoo = true
		}
		if strings.Contains(c, "class Baz") {
			foundClass = true
		}
	}
	if !foundFoo {
		t.Errorf("expected def foo to stay attached to its body, got: %q", chunks)
	}
	if !foundClass {
		t.Errorf("expected class Baz boundary to survive, got: %q", chunks)
	}
}

func TestSplitRecursiveNoSeparatorsFallsBackToFixed(t *testing.T) {
	text := strings.Repeat("x", 100)
	chunks := splitRecursive(text, 30, nil)
	if len(chunks) == 0 {
		t.Fatal("expected fallback chunks from chunkFixed")
	}
	for _, c := range chunks {
		if len(c) > 30 {
			t.Errorf("fallback chunk exceeds maxSize 30 (%d)", len(c))
		}
	}
}

func TestChunkByTokensPacksWholeWordsByTokenCount(t *testing.T) {
	// "cat" and "dog" each repeat often enough that BPE fully merges each
	// into its own single token, making token counts exactly 1 per word:
	// a chunk size of 4 tokens should land exactly on word boundaries.
	text := "cat cat cat cat dog dog dog dog"
	chunks := chunkByTokens(text, 4, 0)

	want := []string{"cat cat cat cat", "dog dog dog dog"}
	if len(chunks) != len(want) {
		t.Fatalf("got %d chunks %v, want %d: %v", len(chunks), chunks, len(want), want)
	}
	for i := range want {
		if chunks[i] != want[i] {
			t.Errorf("chunk %d: got %q, want %q", i, chunks[i], want[i])
		}
	}
}

func TestChunkByTokensNeverLosesWords(t *testing.T) {
	text := "the quick brown fox jumps over the lazy dog near the river bank today"
	chunks := chunkByTokens(text, 10, 2)
	joined := strings.Join(chunks, " ")
	for _, w := range strings.Fields(text) {
		if !strings.Contains(joined, w) {
			t.Errorf("word %q missing from chunked output: %v", w, chunks)
		}
	}
}

// fakeEmbedClient returns a fixed, pre-assigned vector for each known input
// string, so a test can control exactly how similar two "sentences" are
// without a real embedding call.
type fakeEmbedClient struct {
	vectors map[string][]float32
}

func (f fakeEmbedClient) Chat(_ context.Context, _ []llm.Message, _ llm.ChatOptions) (llm.ChatResult, error) {
	return llm.ChatResult{}, nil
}

func (f fakeEmbedClient) Embed(_ context.Context, input string) (llm.EmbedResult, error) {
	v, ok := f.vectors[input]
	if !ok {
		return llm.EmbedResult{}, fmt.Errorf("fakeEmbedClient: no vector for %q", input)
	}
	return llm.EmbedResult{Vector: v}, nil
}

func TestChunkSemanticCutsOnTopicShift(t *testing.T) {
	s1 := "Cats are mammals."
	s2 := "Cats have fur."
	s3 := "Rockets reach orbit."
	chat := fakeEmbedClient{vectors: map[string][]float32{
		s1: {1, 0},
		s2: {0.9, 0.1}, // cosine with s1 is high: same topic
		s3: {0, 1},     // cosine with s2 is low: topic shift
	}}
	n := chunkerNode{chat: chat}

	chunks, err := n.chunkSemantic(context.Background(), s1+" "+s2+" "+s3, 1000, 0.75)
	if err != nil {
		t.Fatalf("chunkSemantic: %v", err)
	}
	if len(chunks) != 2 {
		t.Fatalf("got %d chunks %v, want 2 (one cut, at the topic shift)", len(chunks), chunks)
	}
	if !strings.Contains(chunks[0], s1) || !strings.Contains(chunks[0], s2) {
		t.Errorf("expected the first two (similar) sentences together in one chunk, got %q", chunks[0])
	}
	if !strings.Contains(chunks[1], s3) {
		t.Errorf("expected the third (dissimilar) sentence in its own chunk, got %q", chunks[1])
	}
}

func TestChunkSemanticRespectsSizeCapEvenWithoutTopicShift(t *testing.T) {
	s1 := "Cats are mammals."
	s2 := "Cats have fur."
	chat := fakeEmbedClient{vectors: map[string][]float32{
		s1: {1, 0},
		s2: {1, 0}, // identical: no topic shift at all
	}}
	n := chunkerNode{chat: chat}

	// A tiny size cap should still force a cut even though nothing ever
	// drops below the similarity threshold.
	chunks, err := n.chunkSemantic(context.Background(), s1+" "+s2, len(s1), 0.75)
	if err != nil {
		t.Fatalf("chunkSemantic: %v", err)
	}
	if len(chunks) != 2 {
		t.Fatalf("got %d chunks %v, want 2 (size cap should force a cut)", len(chunks), chunks)
	}
}

func TestChunkerRunTokenStrategy(t *testing.T) {
	n := chunkerNode{}
	out, err := n.Run(context.Background(), engine.Value{"text": "cat cat cat cat dog dog dog dog"}, map[string]any{
		"strategy":  "token",
		"chunkSize": float64(4),
		"overlap":   float64(0),
	})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if out["count"] != 2 {
		t.Errorf("got count %v, want 2", out["count"])
	}
}
