package nodes

import (
	"context"
	"testing"

	"learn-core-ai/internal/engine"
)

func TestToSymbolsSplitsIntoCharacters(t *testing.T) {
	got := toSymbols("cat")
	want := []string{"c", "a", "t"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("index %d: got %q, want %q", i, got[i], want[i])
		}
	}
}

func TestApplyMergeReplacesPairEverywhere(t *testing.T) {
	syms := []string{"a", "b", "a", "b", "a", "b"}
	got := applyMerge(syms, [2]string{"a", "b"}, "ab")
	want := []string{"ab", "ab", "ab"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("index %d: got %q, want %q", i, got[i], want[i])
		}
	}
}

func TestApplyMergeDoesNotTouchNonAdjacentOverlap(t *testing.T) {
	// "aaa" merging ('a','a') should greedily consume left to right: the
	// first two 'a's merge, leaving the third alone, not three overlapping
	// matches producing something nonsensical.
	got := applyMerge([]string{"a", "a", "a"}, [2]string{"a", "a"}, "aa")
	want := []string{"aa", "a"}
	if len(got) != len(want) || got[0] != want[0] || got[1] != want[1] {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestMostFrequentPairBreaksTiesDeterministically(t *testing.T) {
	counts := map[[2]string]int{
		{"z", "z"}: 5,
		{"a", "a"}: 5,
		{"m", "m"}: 3,
	}
	pair, count := mostFrequentPair(counts)
	if count != 5 {
		t.Fatalf("got count %d, want 5", count)
	}
	if pair != ([2]string{"a", "a"}) {
		t.Errorf("got %v, want the lexicographically smaller of the tied pairs, {a a}", pair)
	}
}

func TestTrainBPEMergesMostFrequentPairFirst(t *testing.T) {
	wordFreq := map[string]int{"ababab": 2}
	symbols := map[string][]string{"ababab": toSymbols("ababab")}

	merges := trainBPE(symbols, wordFreq, 1)
	if len(merges) != 1 {
		t.Fatalf("got %d merges, want 1", len(merges))
	}
	// Within one "ababab": (a,b) occurs at 3 positions, (b,a) at 2; times
	// frequency 2, that's 6 vs 4, so (a,b) must win.
	if merges[0].Pair != ([2]string{"a", "b"}) || merges[0].Count != 6 {
		t.Errorf("got %+v, want pair (a,b) with count 6", merges[0])
	}
	if symbols["ababab"][0] != "ab" {
		t.Errorf("expected the word's symbols to reflect the merge, got %v", symbols["ababab"])
	}
}

func TestTrainBPEStopsWhenNoPairRepeats(t *testing.T) {
	// Every adjacent pair in "abcdef" is distinct and occurs exactly once:
	// merging any of them wouldn't compress anything shared, so training
	// should stop immediately even though numMerges asks for more.
	wordFreq := map[string]int{"abcdef": 1}
	symbols := map[string][]string{"abcdef": toSymbols("abcdef")}

	merges := trainBPE(symbols, wordFreq, 10)
	if len(merges) != 0 {
		t.Errorf("got %d merges, want 0 (no pair repeats)", len(merges))
	}
}

func TestTokenizerRunZeroMergesIsCharacterLevel(t *testing.T) {
	n := tokenizerNode{}
	out, err := n.Run(context.Background(), engine.Value{"text": "cat dog"}, map[string]any{"numMerges": float64(0)})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if out["tokenCount"] != 6 {
		t.Errorf("got tokenCount %v, want 6 (no merges, one token per letter)", out["tokenCount"])
	}
	if out["vocabSize"] != 6 {
		t.Errorf("got vocabSize %v, want 6 (c,a,t,d,o,g all distinct)", out["vocabSize"])
	}
	if out["charCount"] != 7 {
		t.Errorf("got charCount %v, want 7", out["charCount"])
	}
}

func TestTokenizerRunErrorsOnEmptyText(t *testing.T) {
	n := tokenizerNode{}
	if _, err := n.Run(context.Background(), engine.Value{"text": ""}, map[string]any{}); err == nil {
		t.Error("expected an error for empty input text")
	}
}

func TestTokenizerRunDeterministicAcrossCalls(t *testing.T) {
	n := tokenizerNode{}
	text := "the cat sat on the mat the cat ran"
	first, err := n.Run(context.Background(), engine.Value{"text": text}, map[string]any{})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	second, err := n.Run(context.Background(), engine.Value{"text": text}, map[string]any{})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if first["tokenCount"] != second["tokenCount"] || first["vocabSize"] != second["vocabSize"] {
		t.Errorf("expected identical results on repeated calls with the same input, got %v vs %v", first, second)
	}
}
