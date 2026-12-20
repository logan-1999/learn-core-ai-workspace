package api

import (
	"crypto/rand"
	"encoding/hex"
	"sync"
	"time"

	"learn-core-ai/internal/engine"
)

type cachedRun struct {
	owner   string
	created time.Time
	flow    engine.FlowSpec
	results []engine.NodeResult
}

type runCache struct {
	mu      sync.Mutex
	entries map[string]cachedRun
}

func (cache *runCache) put(owner string, flow engine.FlowSpec, results []engine.NodeResult) (string, error) {
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", err
	}
	id := hex.EncodeToString(random[:])
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if cache.entries == nil {
		cache.entries = make(map[string]cachedRun)
	}
	for key, entry := range cache.entries {
		if time.Since(entry.created) > 30*time.Minute {
			delete(cache.entries, key)
		}
	}
	if len(cache.entries) >= 32 {
		oldest := ""
		for key, entry := range cache.entries {
			if oldest == "" || entry.created.Before(cache.entries[oldest].created) {
				oldest = key
			}
		}
		delete(cache.entries, oldest)
	}
	cache.entries[id] = cachedRun{owner: owner, created: time.Now(), flow: flow, results: results}
	return id, nil
}

func (cache *runCache) get(owner, id, startNode string) (*engine.Checkpoint, bool) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	entry, ok := cache.entries[id]
	if !ok || entry.owner != owner || time.Since(entry.created) > 30*time.Minute {
		return nil, false
	}
	return &engine.Checkpoint{StartNodeID: startNode, Flow: entry.flow, Results: entry.results}, true
}
