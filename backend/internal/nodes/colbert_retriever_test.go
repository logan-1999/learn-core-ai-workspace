package nodes

import "testing"

func TestMaxSimPicksTheBestMatchingTokenPerQueryToken(t *testing.T) {
	// "cat" is closer to [1,0] (exact match), "dog" is closer to [0,1].
	queryTokens := []string{"cat", "dog"}
	queryVectors := [][]float32{{1, 0}, {0, 1}}
	docTokens := []string{"feline", "canine", "unrelated"}
	docVectors := [][]float32{{0.9, 0.1}, {0.1, 0.9}, {-1, -1}}

	score, breakdown := maxSim(queryTokens, queryVectors, docTokens, docVectors)

	if len(breakdown) != 2 {
		t.Fatalf("expected 2 breakdown entries, got %d", len(breakdown))
	}
	if breakdown[0].BestDocToken != "feline" {
		t.Errorf("expected 'cat' to best-match 'feline', got %q", breakdown[0].BestDocToken)
	}
	if breakdown[1].BestDocToken != "canine" {
		t.Errorf("expected 'dog' to best-match 'canine', got %q", breakdown[1].BestDocToken)
	}
	if score <= 1.5 {
		t.Errorf("expected a high combined score from two strong matches, got %f", score)
	}
}

func TestMaxSimSumsNotAverages(t *testing.T) {
	// Two identical query tokens against one perfect-match doc token should
	// double the score of a single query token against the same doc token,
	// since MaxSim sums per query token rather than averaging.
	oneToken := []string{"a"}
	oneVec := [][]float32{{1, 0}}
	twoTokens := []string{"a", "a"}
	twoVecs := [][]float32{{1, 0}, {1, 0}}
	docTokens := []string{"a"}
	docVectors := [][]float32{{1, 0}}

	scoreOne, _ := maxSim(oneToken, oneVec, docTokens, docVectors)
	scoreTwo, _ := maxSim(twoTokens, twoVecs, docTokens, docVectors)

	if scoreTwo != 2*scoreOne {
		t.Errorf("expected summing behavior: scoreTwo (%f) should be 2x scoreOne (%f)", scoreTwo, scoreOne)
	}
}

func TestTruncateTokensKeepsFirstN(t *testing.T) {
	tokens := []string{"a", "b", "c", "d", "e"}
	got := truncateTokens(tokens, 3)
	want := []string{"a", "b", "c"}
	if len(got) != len(want) {
		t.Fatalf("expected %d tokens, got %d", len(want), len(got))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("index %d: got %q, want %q", i, got[i], want[i])
		}
	}
}

func TestTruncateTokensLeavesShortListUnchanged(t *testing.T) {
	tokens := []string{"a", "b"}
	got := truncateTokens(tokens, 5)
	if len(got) != 2 {
		t.Errorf("expected the original 2 tokens unchanged, got %d", len(got))
	}
}

func TestSortColbertMatchesByScoreDescIsStableOnTies(t *testing.T) {
	matches := []colbertMatch{
		{ID: "a", Score: 1.0},
		{ID: "b", Score: 3.0},
		{ID: "c", Score: 1.0},
		{ID: "d", Score: 2.0},
	}
	sortColbertMatchesByScoreDesc(matches)

	wantOrder := []string{"b", "d", "a", "c"}
	for i, id := range wantOrder {
		if matches[i].ID != id {
			t.Errorf("index %d: got id %q, want %q (full order: %v)", i, matches[i].ID, id, matches)
		}
	}
}
