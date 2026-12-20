package nodes

import "testing"

func TestResolveCacheQueryPrefersQueryOverText(t *testing.T) {
	q := resolveCacheQuery(map[string]any{"query": "from query", "text": "from text"})
	if q != "from query" {
		t.Fatalf("got %q, want %q", q, "from query")
	}
}

func TestResolveCacheQueryFallsBackToText(t *testing.T) {
	q := resolveCacheQuery(map[string]any{"text": "from text"})
	if q != "from text" {
		t.Fatalf("got %q, want %q", q, "from text")
	}
}

func TestResolveCacheQueryEmptyWhenNeitherPresent(t *testing.T) {
	if q := resolveCacheQuery(map[string]any{}); q != "" {
		t.Fatalf("got %q, want empty", q)
	}
}

func TestResolveCacheAnswerPrefersAnswerOverText(t *testing.T) {
	a := resolveCacheAnswer(map[string]any{"answer": "from answer", "text": "from text"})
	if a != "from answer" {
		t.Fatalf("got %q, want %q", a, "from answer")
	}
}

func TestResolveCacheAnswerFallsBackToText(t *testing.T) {
	a := resolveCacheAnswer(map[string]any{"text": "the llm's reply"})
	if a != "the llm's reply" {
		t.Fatalf("got %q, want %q", a, "the llm's reply")
	}
}

func TestCacheModeFromConfigDefaultsToCheck(t *testing.T) {
	if m := cacheModeFromConfig(map[string]any{}); m != "check" {
		t.Fatalf("got %q, want %q", m, "check")
	}
	if m := cacheModeFromConfig(map[string]any{"mode": "bogus"}); m != "check" {
		t.Fatalf("got %q, want %q", m, "check")
	}
}

func TestCacheModeFromConfigRecognizesStore(t *testing.T) {
	if m := cacheModeFromConfig(map[string]any{"mode": "store"}); m != "store" {
		t.Fatalf("got %q, want %q", m, "store")
	}
}

func TestDistanceThresholdDefaultsWhenUnset(t *testing.T) {
	got := distanceThreshold(map[string]any{})
	want := 1 - defaultSimilarityThreshold
	if !approxEqual(got, want, 1e-9) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestDistanceThresholdConvertsSimilarityToDistance(t *testing.T) {
	got := distanceThreshold(map[string]any{"similarityThreshold": 0.8})
	if !approxEqual(got, 0.2, 1e-9) {
		t.Fatalf("got %v, want 0.2", got)
	}
}

func TestDistanceThresholdIgnoresOutOfRangeValues(t *testing.T) {
	want := 1 - defaultSimilarityThreshold
	for _, v := range []float64{0, -0.5, 1.5} {
		if got := distanceThreshold(map[string]any{"similarityThreshold": v}); !approxEqual(got, want, 1e-9) {
			t.Fatalf("similarityThreshold=%v: got %v, want %v", v, got, want)
		}
	}
}
