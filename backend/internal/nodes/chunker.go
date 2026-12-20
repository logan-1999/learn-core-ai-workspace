package nodes

import (
	"context"
	"fmt"
	"regexp"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
)

// chunker splits input["text"] by one of several strategies. Most are
// from-scratch on purpose: the mechanism is the lesson, not a library call.
// Two strategies (token, semantic) need the configured LLM client, the only reason
// this node holds an llm.Client at all; every other strategy is pure text
// processing with no model involved.
type chunkerNode struct {
	chat llm.Client
}

func (n chunkerNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	if text == "" {
		return nil, fmt.Errorf("chunker: no input text")
	}

	strategy, _ := config["strategy"].(string)
	if strategy == "" {
		strategy = "fixed"
	}

	size := 500
	if v, ok := config["chunkSize"].(float64); ok && v > 0 {
		size = int(v)
	}

	var chunks []string
	var err error
	switch strategy {
	case "sentence":
		chunks = chunkBySentence(text, size)
	case "recursive":
		chunks = chunkRecursive(text, size)
	case "markdown":
		chunks = splitRecursive(text, size, markdownSeparators)
	case "python":
		chunks = splitRecursive(text, size, pythonSeparators)
	case "token":
		overlap := 10
		if v, ok := config["overlap"].(float64); ok && v >= 0 {
			overlap = int(v)
		}
		chunks = chunkByTokens(text, size, overlap)
	case "semantic":
		threshold := 0.75
		if v, ok := config["semanticThreshold"].(float64); ok && v > 0 {
			threshold = v
		}
		chunks, err = n.chunkSemantic(ctx, text, size, threshold)
		if err != nil {
			return nil, err
		}
	default:
		strategy = "fixed"
		overlap := 50
		if v, ok := config["overlap"].(float64); ok && v >= 0 {
			overlap = int(v)
		}
		if overlap >= size {
			overlap = size / 5
		}
		chunks = chunkFixed(text, size, overlap)
	}

	out := engine.Value{
		"chunks":   chunks,
		"count":    len(chunks),
		"strategy": strategy,
	}
	// Tags are set upstream on Input, not here; pass them through untouched
	// so Embed+Store (further downstream) still sees them even though
	// chunking sits in between.
	if tags, ok := input["tags"]; ok {
		out["tags"] = tags
	}
	return out, nil
}

// chunkFixed slides a fixed-size window over the raw characters, independent
// of word or sentence boundaries. Simple and predictable, but will cut a
// word, or a sentence, in half wherever the window happens to land.
func chunkFixed(text string, size, overlap int) []string {
	runes := []rune(text)
	if len(runes) == 0 {
		return nil
	}
	step := size - overlap
	if step <= 0 {
		step = size
	}

	type bound struct{ start, end int }
	var bounds []bound
	for i := 0; i < len(runes); i += step {
		end := i + size
		if end > len(runes) {
			end = len(runes)
		}
		bounds = append(bounds, bound{i, end})
		if end == len(runes) {
			break
		}
	}

	// Avoid a tiny trailing fragment (e.g. a lone trailing period left over
	// when a slightly-oversized sentence falls back to this function from
	// chunkRecursive): fold a much-shorter-than-usual last window into the
	// one before it instead of returning it as its own near-empty chunk.
	if len(bounds) > 1 {
		last := bounds[len(bounds)-1]
		if last.end-last.start < size/3 {
			bounds[len(bounds)-2].end = last.end
			bounds = bounds[:len(bounds)-1]
		}
	}

	chunks := make([]string, len(bounds))
	for i, b := range bounds {
		chunks[i] = string(runes[b.start:b.end])
	}
	return chunks
}

// Simplified sentence boundary detector: splits after ./!/? followed by
// whitespace. It doesn't know "Dr." or "e.g." aren't sentence ends; real
// sentence segmentation needs more than a regex, but this is enough to
// demonstrate the difference from fixed-width slicing.
var sentenceEndRe = regexp.MustCompile(`[.!?]+\s+`)

func splitSentences(text string) []string {
	locs := sentenceEndRe.FindAllStringIndex(text, -1)
	var sentences []string
	start := 0
	for _, loc := range locs {
		sentences = append(sentences, strings.TrimSpace(text[start:loc[1]]))
		start = loc[1]
	}
	if rest := strings.TrimSpace(text[start:]); rest != "" {
		sentences = append(sentences, rest)
	}
	return sentences
}

// chunkBySentence never cuts a sentence in half: it greedily packs whole
// sentences into a chunk until the next one would cross the size limit.
func chunkBySentence(text string, maxSize int) []string {
	sentences := splitSentences(text)
	var chunks []string
	var current strings.Builder
	for _, s := range sentences {
		if current.Len() > 0 && current.Len()+1+len(s) > maxSize {
			chunks = append(chunks, current.String())
			current.Reset()
		}
		if current.Len() > 0 {
			current.WriteString(" ")
		}
		current.WriteString(s)
	}
	if current.Len() > 0 {
		chunks = append(chunks, current.String())
	}
	return chunks
}

// chunkRecursive respects document structure first: a paragraph that
// already fits becomes one chunk untouched. Only an oversized paragraph
// gets split further, by sentence; only an oversized "sentence" (no
// punctuation at all) falls all the way back to fixed-width slicing. This
// is the same idea as LangChain's RecursiveCharacterTextSplitter: try the
// most structure-preserving separator first, fall back only when forced to.
func chunkRecursive(text string, maxSize int) []string {
	paragraphs := strings.Split(text, "\n\n")
	var chunks []string
	for _, p := range paragraphs {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if len(p) <= maxSize {
			chunks = append(chunks, p)
			continue
		}
		chunks = append(chunks, chunkBySentence(p, maxSize)...)
	}

	var final []string
	for _, c := range chunks {
		if len(c) <= maxSize {
			final = append(final, c)
		} else {
			final = append(final, chunkFixed(c, maxSize, 0)...)
		}
	}
	return final
}

// markdownSeparators and pythonSeparators mirror LangChain's
// RecursiveCharacterTextSplitter.from_language(): structural boundaries a
// human would want kept intact, tried most-meaningful first, falling back to
// a less meaningful one only when a piece is still too big to keep whole.
var markdownSeparators = []string{"\n## ", "\n### ", "\n#### ", "\n\n", "\n", " "}
var pythonSeparators = []string{"\nclass ", "\ndef ", "\n\n", "\n", " "}

// splitRecursive generalizes chunkRecursive above: given an ordered list of
// separators (most structure-preserving first), split on the first one and
// greedily pack the resulting pieces back together up to maxSize; any piece
// that's still too big on its own recurses into the remaining separators
// instead of being forced through the current one. Markdown and Python
// chunking are both just this algorithm with a different separator list,
// the same way LangChain's per-language splitters are.
func splitRecursive(text string, maxSize int, separators []string) []string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if len(text) <= maxSize {
		return []string{text}
	}
	if len(separators) == 0 {
		return chunkFixed(text, maxSize, 0)
	}

	sep, rest := separators[0], separators[1:]
	pieces := splitKeepPrefix(text, sep)

	var chunks []string
	var current strings.Builder
	flush := func() {
		if current.Len() > 0 {
			chunks = append(chunks, strings.TrimSpace(current.String()))
			current.Reset()
		}
	}
	for _, p := range pieces {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if len(p) > maxSize {
			flush()
			chunks = append(chunks, splitRecursive(p, maxSize, rest)...)
			continue
		}
		grown := current.Len() + len(p)
		if current.Len() > 0 {
			grown++ // +1 for the joining space
		}
		if grown > maxSize {
			flush()
		}
		if current.Len() > 0 {
			current.WriteString(" ")
		}
		current.WriteString(p)
	}
	flush()
	return chunks
}

// splitKeepPrefix splits text on sep like strings.Split, but keeps sep
// attached to the front of each piece after the first. A plain Split would
// throw the separator away, which is fine for whitespace but loses
// information for something like "\n## " (a markdown heading) or "\ndef "
// (a Python function signature): the whole point of splitting on those
// boundaries is to keep the heading or signature attached to its own section.
func splitKeepPrefix(text, sep string) []string {
	parts := strings.Split(text, sep)
	pieces := make([]string, 0, len(parts))
	for i, p := range parts {
		if i == 0 {
			if p != "" {
				pieces = append(pieces, p)
			}
			continue
		}
		pieces = append(pieces, sep+p)
	}
	return pieces
}

// chunkByTokens slides a window over the text sized in BPE tokens rather
// than raw characters (the fixed strategy's unit): real production chunkers
// size by token count, not character count, since that's what actually
// determines context-window and cost limits, not how many characters
// happen to make up that many tokens. Trains a small BPE vocabulary on the
// whole text first (same trainBPE the Tokenizer node uses) purely to learn
// each word's own token count, then packs whole words into a window,
// stepping forward by chunkSize-overlap tokens' worth of words each time,
// the same shape as chunkFixed's character-based sliding window.
func chunkByTokens(text string, chunkSize, overlap int) []string {
	orderedWords := wordPattern.FindAllString(text, -1)
	if len(orderedWords) == 0 {
		return nil
	}
	if overlap >= chunkSize {
		overlap = chunkSize / 5
	}

	wordFreq := make(map[string]int, len(orderedWords))
	for _, w := range orderedWords {
		wordFreq[w]++
	}
	symbols := make(map[string][]string, len(wordFreq))
	for w := range wordFreq {
		symbols[w] = toSymbols(w)
	}
	trainBPE(symbols, wordFreq, defaultNumMerges)

	// cumulative[i] = total tokens across orderedWords[0:i], so the token
	// count of any word range is one subtraction away.
	cumulative := make([]int, len(orderedWords)+1)
	for i, w := range orderedWords {
		cumulative[i+1] = cumulative[i] + len(symbols[w])
	}

	step := chunkSize - overlap
	if step <= 0 {
		step = chunkSize
	}

	var chunks []string
	wordStart := 0
	for wordStart < len(orderedWords) {
		targetEnd := cumulative[wordStart] + chunkSize
		wordEnd := wordStart
		for wordEnd < len(orderedWords) && cumulative[wordEnd+1] <= targetEnd {
			wordEnd++
		}
		if wordEnd == wordStart {
			wordEnd = wordStart + 1 // one word alone exceeds chunkSize; take it anyway
		}
		chunks = append(chunks, strings.Join(orderedWords[wordStart:wordEnd], " "))
		if wordEnd >= len(orderedWords) {
			break
		}

		targetNextStart := cumulative[wordStart] + step
		newStart := wordStart
		for newStart < len(orderedWords) && cumulative[newStart+1] <= targetNextStart {
			newStart++
		}
		if newStart <= wordStart {
			newStart = wordStart + 1
		}
		wordStart = newStart
	}
	return chunks
}

// chunkSemantic embeds every sentence and cuts wherever consecutive
// sentences become dissimilar (a topic shift), instead of cutting by size
// or structure: a chunk boundary here means "the meaning actually changed,"
// not "this chunk reached some character limit." chunkSize still applies as
// a safety cap, not the primary signal, so one long semantically-coherent
// stretch can't grow without bound.
func (n chunkerNode) chunkSemantic(ctx context.Context, text string, chunkSize int, threshold float64) ([]string, error) {
	sentences := splitSentences(text)
	if len(sentences) <= 1 {
		return sentences, nil
	}

	embeddings := make([][]float32, len(sentences))
	for i, s := range sentences {
		embedded, err := n.chat.Embed(ctx, s)
		if err != nil {
			return nil, fmt.Errorf("chunker: embed sentence %d: %w", i+1, err)
		}
		embeddings[i] = embedded.Vector
	}

	var chunks []string
	var current strings.Builder
	for i, s := range sentences {
		topicShift := i > 0 && cosineSimilarity(embeddings[i-1], embeddings[i]) < threshold
		tooBig := current.Len() > 0 && current.Len()+1+len(s) > chunkSize
		if (topicShift || tooBig) && current.Len() > 0 {
			chunks = append(chunks, current.String())
			current.Reset()
		}
		if current.Len() > 0 {
			current.WriteString(" ")
		}
		current.WriteString(s)
	}
	if current.Len() > 0 {
		chunks = append(chunks, current.String())
	}
	return chunks, nil
}
