package nodes

import (
	"reflect"
	"testing"

	"learn-core-ai/internal/store/pgvector"
)

func TestTokenizeForBM25LowercasesAndStripsPunctuation(t *testing.T) {
	got := tokenizeForBM25("Coal is the Most Carbon-Intensive fossil fuel.")
	want := []string{"coal", "is", "the", "most", "carbon", "intensive", "fossil", "fuel"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestTokenizeForBM25MatchesTermRegardlessOfQueryPunctuation(t *testing.T) {
	// A query ending in "?" must still match the plain term in a stored
	// chunk - the exact bug caught live before this test was written.
	queryTerms := tokenizeForBM25("What is ZX9000?")
	docTerms := tokenizeForBM25("The ZX9000 widget ships next quarter.")
	found := false
	for _, qt := range queryTerms {
		for _, dt := range docTerms {
			if qt == dt && qt == "zx9000" {
				found = true
			}
		}
	}
	if !found {
		t.Errorf("expected %q and %q to share the term 'zx9000', got query=%v doc=%v", "What is ZX9000?", "The ZX9000 widget ships next quarter.", queryTerms, docTerms)
	}
}

func TestBM25RankFindsTheExactTermMatchFirst(t *testing.T) {
	docs := []pgvector.Match{
		{ID: "a", Content: "cats are small domesticated mammals that purr"},
		{ID: "b", Content: "rockets use combustion to escape earth's gravity"},
		{ID: "c", Content: "the solar system has eight planets orbiting the sun"},
	}
	ranked := bm25Rank(docs, "rockets and gravity", 3)
	if len(ranked) == 0 || docs[ranked[0]].ID != "b" {
		t.Fatalf("expected doc b ranked first, got %v", ranked)
	}
}

func TestBM25RankDropsDocsWithNoTermOverlap(t *testing.T) {
	docs := []pgvector.Match{
		{ID: "a", Content: "cats are small domesticated mammals"},
		{ID: "b", Content: "completely unrelated text about weather patterns"},
	}
	ranked := bm25Rank(docs, "cats", 10)
	if len(ranked) != 1 || docs[ranked[0]].ID != "a" {
		t.Errorf("expected only doc a to survive, got %v", ranked)
	}
}

func TestBM25RankRespectsTopN(t *testing.T) {
	docs := []pgvector.Match{
		{ID: "a", Content: "python python python programming language"},
		{ID: "b", Content: "python programming"},
		{ID: "c", Content: "python"},
	}
	ranked := bm25Rank(docs, "python", 2)
	if len(ranked) != 2 {
		t.Fatalf("expected 2 results, got %d: %v", len(ranked), ranked)
	}
}

func TestBM25RankEmptyQueryReturnsNothing(t *testing.T) {
	docs := []pgvector.Match{{ID: "a", Content: "some text"}}
	if ranked := bm25Rank(docs, "   ", 5); ranked != nil {
		t.Errorf("expected nil for an empty query, got %v", ranked)
	}
}

func TestBM25RankEmptyCorpusReturnsNothing(t *testing.T) {
	if ranked := bm25Rank(nil, "query", 5); ranked != nil {
		t.Errorf("expected nil for an empty corpus, got %v", ranked)
	}
}

func TestFuseRankingsCombinesBothSides(t *testing.T) {
	byID := map[string]pgvector.Match{
		"a": {ID: "a", Content: "doc a"},
		"b": {ID: "b", Content: "doc b"},
		"c": {ID: "c", Content: "doc c"},
	}
	// a: vector rank 1, keyword rank 2 -> strongest on both sides
	// b: vector rank 2 only
	// c: keyword rank 1 only
	vectorRank := map[string]int{"a": 1, "b": 2}
	keywordRank := map[string]int{"a": 2, "c": 1}

	fusion := fuseRankings(byID, vectorRank, keywordRank)
	if len(fusion) != 3 {
		t.Fatalf("expected 3 fused entries, got %d", len(fusion))
	}
	if fusion[0].DocumentID != byID["a"].DocumentID || fusion[0].Content != "doc a" {
		t.Errorf("expected doc a ranked first (present in both rankings), got %+v", fusion[0])
	}
	if fusion[0].VectorRank != 1 || fusion[0].KeywordRank != 2 {
		t.Errorf("expected doc a's own ranks preserved, got vectorRank=%d keywordRank=%d", fusion[0].VectorRank, fusion[0].KeywordRank)
	}
}

func TestFuseRankingsScoreMatchesReciprocalRankFusionFormula(t *testing.T) {
	byID := map[string]pgvector.Match{"a": {ID: "a", Content: "doc a"}}
	fusion := fuseRankings(byID, map[string]int{"a": 1}, map[string]int{"a": 1})
	want := 1.0/float64(rrfK+1) + 1.0/float64(rrfK+1)
	if fusion[0].RRFScore != want {
		t.Errorf("got RRFScore %v, want %v", fusion[0].RRFScore, want)
	}
}

func TestFuseRankingsIsDeterministicOnTies(t *testing.T) {
	byID := map[string]pgvector.Match{
		"a": {ID: "a", Content: "doc a"},
		"b": {ID: "b", Content: "doc b"},
	}
	// Both present in neither ranking by rank order that ties their score:
	// only reachable if both get the same rank in different rankings.
	vectorRank := map[string]int{"a": 1}
	keywordRank := map[string]int{"b": 1}
	first := fuseRankings(byID, vectorRank, keywordRank)
	for i := 0; i < 20; i++ {
		got := fuseRankings(byID, vectorRank, keywordRank)
		if got[0].id != first[0].id || got[1].id != first[1].id {
			t.Fatalf("fusion order changed across runs with tied scores: %v vs %v", got, first)
		}
	}
}

func TestFuseRankingsDocMissingFromOneSideStillCompetes(t *testing.T) {
	byID := map[string]pgvector.Match{
		"a": {ID: "a", Content: "doc a"},
		"b": {ID: "b", Content: "doc b"},
	}
	// a: keyword rank 1 only. b: vector rank 1 only. Symmetric strength,
	// so neither should be dropped just for missing one side.
	fusion := fuseRankings(byID, map[string]int{"b": 1}, map[string]int{"a": 1})
	if len(fusion) != 2 {
		t.Fatalf("expected both docs to survive fusion, got %d", len(fusion))
	}
	if fusion[0].RRFScore != fusion[1].RRFScore {
		t.Errorf("expected a symmetric single-side hit to score equally, got %v vs %v", fusion[0].RRFScore, fusion[1].RRFScore)
	}
}

func TestBM25RankScoredReturnsTheSameOrderAndIndicesAsBM25Rank(t *testing.T) {
	docs := []pgvector.Match{
		{ID: "a", Content: "cats are small domesticated mammals that purr"},
		{ID: "b", Content: "rockets use combustion to escape earth's gravity"},
		{ID: "c", Content: "the solar system has eight planets orbiting the sun"},
	}
	scored := bm25RankScored(docs, "rockets and gravity", 3)
	ranked := bm25Rank(docs, "rockets and gravity", 3)
	if len(scored) != len(ranked) {
		t.Fatalf("expected matching lengths, got %d vs %d", len(scored), len(ranked))
	}
	for i, s := range scored {
		if s.idx != ranked[i] {
			t.Errorf("index %d: got idx %d, want %d", i, s.idx, ranked[i])
		}
		if s.score <= 0 {
			t.Errorf("index %d: expected a positive score, got %f", i, s.score)
		}
	}
}
