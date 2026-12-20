package nodes

import "testing"

func intsEqual(a, b []int) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestParseRankingWellFormedReply(t *testing.T) {
	got := parseRanking("2, 0, 1", 3)
	want := []int{2, 0, 1}
	if !intsEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestParseRankingAppendsUnmentionedIndices(t *testing.T) {
	got := parseRanking("1", 3)
	want := []int{1, 0, 2}
	if !intsEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestParseRankingIgnoresOutOfRangeAndDuplicates(t *testing.T) {
	got := parseRanking("5, 1, 1, -1, 1, 0", 2)
	want := []int{1, 0}
	if !intsEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestParseRankingEmptyReplyFallsBackToOriginalOrder(t *testing.T) {
	got := parseRanking("I cannot rank these.", 3)
	want := []int{0, 1, 2}
	if !intsEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}
