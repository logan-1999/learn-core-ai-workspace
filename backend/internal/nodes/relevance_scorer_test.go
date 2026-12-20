package nodes

import "testing"

func TestParseRelevanceScoresExtractsIndexScorePairs(t *testing.T) {
	reply := "0: 9\n1: 2\n2: 7.5"
	scores := parseRelevanceScores(reply, 3)
	want := []float64{9, 2, 7.5}
	for i, w := range want {
		if scores[i] != w {
			t.Errorf("index %d: got %v, want %v", i, scores[i], w)
		}
	}
}

func TestParseRelevanceScoresDefaultsMissingIndexToNeutral(t *testing.T) {
	reply := "0: 10"
	scores := parseRelevanceScores(reply, 3)
	if scores[0] != 10 {
		t.Errorf("expected index 0 to be 10, got %v", scores[0])
	}
	if scores[1] != 5 || scores[2] != 5 {
		t.Errorf("expected unmentioned indices to default to 5, got %v", scores)
	}
}

func TestParseRelevanceScoresClampsOutOfRangeValues(t *testing.T) {
	reply := "0: 15\n1: -3"
	scores := parseRelevanceScores(reply, 2)
	if scores[0] != 10 {
		t.Errorf("expected score above 10 to clamp to 10, got %v", scores[0])
	}
	if scores[1] != 0 {
		t.Errorf("expected negative score to clamp to 0, got %v", scores[1])
	}
}

func TestParseRelevanceScoresIgnoresOutOfBoundsIndices(t *testing.T) {
	reply := "5: 9\n0: 3"
	scores := parseRelevanceScores(reply, 2)
	if scores[0] != 3 {
		t.Errorf("expected index 0 to be 3, got %v", scores[0])
	}
}
