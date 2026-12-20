package api

import (
	"testing"
	"time"

	"learn-core-ai/internal/engine"
)

func TestRunCacheOwnerExpiryAndNativeTypes(t *testing.T) {
	var cache runCache
	results := []engine.NodeResult{{NodeID: "chunks", Output: engine.Value{"chunks": []string{"one", "two"}}}}
	id, err := cache.put("owner", engine.FlowSpec{}, results)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := cache.get("other", id, "next"); ok {
		t.Fatal("cross-user checkpoint access")
	}
	checkpoint, ok := cache.get("owner", id, "next")
	if !ok || checkpoint.StartNodeID != "next" {
		t.Fatal("missing checkpoint")
	}
	if _, ok := checkpoint.Results[0].Output["chunks"].([]string); !ok {
		t.Fatal("native output types were lost")
	}
	entry := cache.entries[id]
	entry.created = time.Now().Add(-31 * time.Minute)
	cache.entries[id] = entry
	if _, ok := cache.get("owner", id, "next"); ok {
		t.Fatal("expired checkpoint accepted")
	}
}

func TestRunCacheBounded(t *testing.T) {
	var cache runCache
	for index := 0; index < 40; index++ {
		if _, err := cache.put("owner", engine.FlowSpec{}, nil); err != nil {
			t.Fatal(err)
		}
	}
	if len(cache.entries) != 32 {
		t.Fatalf("unbounded run cache: %d", len(cache.entries))
	}
}
