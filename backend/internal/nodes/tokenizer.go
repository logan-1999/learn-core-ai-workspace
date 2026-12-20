package nodes

import (
	"context"
	"fmt"
	"regexp"
	"unicode/utf8"

	"learn-core-ai/internal/engine"
)

// tokenizerNode is the only "Explore embeddings" node that never calls the
// configured LLM/embedding API: Byte Pair Encoding is a pure, local text algorithm, computed
// entirely from the input text itself, with no embedding involved.
type tokenizerNode struct{}

type mergeStep struct {
	Pair   [2]string `json:"pair"`
	Merged string    `json:"merged"`
	Count  int       `json:"count"`
}

type wordTokens struct {
	Word   string   `json:"word"`
	Tokens []string `json:"tokens"`
}

var wordPattern = regexp.MustCompile(`\S+`)

const defaultNumMerges = 20

func (n tokenizerNode) Run(_ context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	if text == "" {
		return nil, fmt.Errorf("tokenizer: no input text")
	}

	numMerges := defaultNumMerges
	if v, ok := config["numMerges"].(float64); ok && v >= 0 {
		numMerges = int(v)
	}

	orderedWords := wordPattern.FindAllString(text, -1)
	if len(orderedWords) == 0 {
		return nil, fmt.Errorf("tokenizer: no words found in input text")
	}

	wordFreq := make(map[string]int)
	for _, w := range orderedWords {
		wordFreq[w]++
	}

	// Each unique word starts as a sequence of its individual Unicode
	// characters (not raw bytes, the simplification real production
	// tokenizers like GPT-2's skip, see the Learn panel): BPE training
	// repeatedly merges the most frequent adjacent pair into one new
	// symbol, learned once per unique word and reused everywhere that word
	// occurs, same as real BPE training operates on word frequency rather
	// than every occurrence individually.
	symbols := make(map[string][]string, len(wordFreq))
	for w := range wordFreq {
		symbols[w] = toSymbols(w)
	}

	merges := trainBPE(symbols, wordFreq, numMerges)

	vocab := make(map[string]bool)
	for _, syms := range symbols {
		for _, s := range syms {
			vocab[s] = true
		}
	}

	words := make([]wordTokens, len(orderedWords))
	tokenCount := 0
	for i, w := range orderedWords {
		words[i] = wordTokens{Word: w, Tokens: symbols[w]}
		tokenCount += len(symbols[w])
	}

	return engine.Value{
		"words":      words,
		"merges":     merges,
		"tokenCount": tokenCount,
		"vocabSize":  len(vocab),
		"charCount":  utf8.RuneCountInString(text),
	}, nil
}

func toSymbols(word string) []string {
	runes := []rune(word)
	symbols := make([]string, len(runes))
	for i, r := range runes {
		symbols[i] = string(r)
	}
	return symbols
}

// trainBPE repeatedly finds the most frequent adjacent symbol pair across
// every word (weighted by how often that word occurs in the text) and
// merges it into a single new symbol, the same assign/recompute shape as
// k-means: one global pass to find what to do, then apply it everywhere.
// Stops early once the most frequent remaining pair occurs only once: a
// merge that doesn't compress anything shared isn't worth making.
func trainBPE(symbols map[string][]string, wordFreq map[string]int, numMerges int) []mergeStep {
	var merges []mergeStep

	for i := 0; i < numMerges; i++ {
		pairCounts := make(map[[2]string]int)
		for w, syms := range symbols {
			freq := wordFreq[w]
			for j := 0; j+1 < len(syms); j++ {
				pairCounts[[2]string{syms[j], syms[j+1]}] += freq
			}
		}
		if len(pairCounts) == 0 {
			break
		}

		bestPair, bestCount := mostFrequentPair(pairCounts)
		if bestCount < 2 {
			break
		}

		merged := bestPair[0] + bestPair[1]
		for w, syms := range symbols {
			symbols[w] = applyMerge(syms, bestPair, merged)
		}
		merges = append(merges, mergeStep{Pair: bestPair, Merged: merged, Count: bestCount})
	}

	return merges
}

// mostFrequentPair breaks ties deterministically (lexicographically on the
// pair itself) so the same input always trains the same merges, the same
// determinism policy as k-means' seeding and HNSW's level assignment.
func mostFrequentPair(counts map[[2]string]int) ([2]string, int) {
	var best [2]string
	bestCount := -1
	for pair, count := range counts {
		if count > bestCount || (count == bestCount && pairLess(pair, best)) {
			best = pair
			bestCount = count
		}
	}
	return best, bestCount
}

func pairLess(a, b [2]string) bool {
	if a[0] != b[0] {
		return a[0] < b[0]
	}
	return a[1] < b[1]
}

func applyMerge(syms []string, pair [2]string, merged string) []string {
	out := make([]string, 0, len(syms))
	for i := 0; i < len(syms); i++ {
		if i+1 < len(syms) && syms[i] == pair[0] && syms[i+1] == pair[1] {
			out = append(out, merged)
			i++
			continue
		}
		out = append(out, syms[i])
	}
	return out
}
