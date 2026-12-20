package nodes

import (
	"testing"

	"learn-core-ai/internal/store/pgvector"
)

func TestParseQueryVariantsStripsNumberingAndTrims(t *testing.T) {
	reply := "1. What causes climate change?\n2) Why does the climate change?\n  3 - What drives global warming?  "
	got := parseQueryVariants(reply, 3)
	want := []string{"What causes climate change?", "Why does the climate change?", "What drives global warming?"}
	if len(got) != len(want) {
		t.Fatalf("expected %d variants, got %d: %v", len(want), len(got), got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("index %d: got %q, want %q", i, got[i], want[i])
		}
	}
}

func TestParseQueryVariantsSkipsBlankLines(t *testing.T) {
	reply := "First variant\n\n\nSecond variant\n"
	got := parseQueryVariants(reply, 5)
	if len(got) != 2 {
		t.Fatalf("expected 2 variants (blank lines skipped), got %d: %v", len(got), got)
	}
}

func TestParseQueryVariantsCapsAtN(t *testing.T) {
	reply := "a\nb\nc\nd\ne"
	got := parseQueryVariants(reply, 2)
	if len(got) != 2 {
		t.Fatalf("expected exactly 2 variants, got %d: %v", len(got), got)
	}
}

func TestFuseRankingsNCombinesMultipleVariantRankings(t *testing.T) {
	byID := map[string]pgvector.Match{
		"a": {ID: "a", Content: "doc a"},
		"b": {ID: "b", Content: "doc b"},
		"c": {ID: "c", Content: "doc c"},
	}
	// "a" found by all three variants (strongest signal); "b" found by one;
	// "c" found by two.
	rankings := []map[string]int{
		{"a": 1, "c": 2},
		{"a": 1, "b": 3},
		{"a": 2, "c": 1},
	}
	fusion := fuseRankingsN(byID, rankings)
	if len(fusion) != 3 {
		t.Fatalf("expected 3 fused entries, got %d", len(fusion))
	}
	if fusion[0].id != "a" {
		t.Errorf("expected 'a' (found by all 3 variants) to rank first, got %q", fusion[0].id)
	}
	if len(fusion[0].FoundByVariant) != 3 {
		t.Errorf("expected 'a' to be found by 3 variants, got %v", fusion[0].FoundByVariant)
	}
}

func TestFuseRankingsNIsDeterministicAcrossRuns(t *testing.T) {
	byID := map[string]pgvector.Match{
		"x": {ID: "x", Content: "doc x"},
		"y": {ID: "y", Content: "doc y"},
	}
	rankings := []map[string]int{{"x": 1, "y": 1}}
	first := fuseRankingsN(byID, rankings)
	for i := 0; i < 20; i++ {
		next := fuseRankingsN(byID, rankings)
		if next[0].id != first[0].id || next[1].id != first[1].id {
			t.Fatalf("expected deterministic tie-break order across runs, got %v then %v", first, next)
		}
	}
}

func TestFuseRankingsNHandlesASingleRanking(t *testing.T) {
	// A Multi-Query Retriever fed no queryVariants degrades to one ranking;
	// fusion should still work, equivalent to no fusion at all.
	byID := map[string]pgvector.Match{
		"a": {ID: "a", Content: "doc a"},
		"b": {ID: "b", Content: "doc b"},
	}
	rankings := []map[string]int{{"a": 1, "b": 2}}
	fusion := fuseRankingsN(byID, rankings)
	if len(fusion) != 2 || fusion[0].id != "a" || fusion[1].id != "b" {
		t.Errorf("expected [a, b] in rank order, got %v", fusion)
	}
}
