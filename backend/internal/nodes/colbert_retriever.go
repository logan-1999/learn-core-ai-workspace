package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/llm"
	"learn-core-ai/internal/store/pgvector"
)

// colbertMaxTokens caps how many tokens of a query or a candidate chunk get
// their own embedding call. Real ColBERT encodes every token in one forward
// pass through a shared model, so its cost barely depends on token count;
// this node calls the embedding API once per token (see colbertRetrieverNode
// doc comment), so cost scales directly with it. Without a cap, one long
// stored chunk could mean hundreds of embedding calls for a single query.
const colbertMaxTokens = 16

// colbertRetrieverNode is a from-scratch approximation of ColBERT's late
// interaction retrieval: instead of reducing a query and a document to one
// vector each and comparing those two vectors (what Retriever does), it
// keeps one vector per token on both sides and scores a query/document pair
// by MaxSim, summed over query tokens. This is the one real gap identified
// when auditing this app against standard IR concepts: every other node
// here pools a whole chunk into a single embedding before comparing it.
//
// The honest limitation: real ColBERT's per-token vectors are
// contextualized, produced by one BERT forward pass over the whole
// sequence, so a token's vector already reflects the words around it. This
// node instead calls the embedding API once per token in isolation (the
// only embedding primitive available here), so a token's vector carries no
// context from its neighbors at all. It reproduces the scoring mechanism
// (MaxSim over token vectors) faithfully; it does not reproduce what makes
// those token vectors good in the first place.
type colbertRetrieverNode struct {
	chat  llm.Client
	store *pgvector.Store
}

// tokenMatch is one query token's own contribution to MaxSim: which
// document token it matched best, and how similar they were. Surfacing
// this, not just the final summed score, is the actual point of exposing
// late interaction as its own node: it shows a semantic match ("widget"
// best-matching "gadget") that an exact-term method like BM25 could never
// find, token by token rather than as one opaque number.
type tokenMatch struct {
	QueryToken   string  `json:"queryToken"`
	BestDocToken string  `json:"bestDocToken"`
	Similarity   float64 `json:"similarity"`
}

type colbertMatch struct {
	ID           string       `json:"id"`
	DocumentID   string       `json:"documentId"`
	Content      string       `json:"content"`
	Score        float64      `json:"score"`
	TokenMatches []tokenMatch `json:"tokenMatches"`
}

func (n colbertRetrieverNode) Run(ctx context.Context, input engine.Value, config map[string]any) (engine.Value, error) {
	query, _ := input["text"].(string)
	if query == "" {
		return nil, fmt.Errorf("colbertRetriever: no input text")
	}

	topK := 3
	if v, ok := config["topK"].(float64); ok && v > 0 {
		topK = int(v)
	}
	tagsStr, _ := input["tags"].(string)
	if tagsStr == "" {
		tagsStr, _ = config["tags"].(string)
	}
	tags := parseTags(tagsStr)
	ownerEmail := engine.UserEmailFromContext(ctx)

	allChunks, err := n.store.ContentForUser(ctx, tags, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("colbertRetriever: content for user: %w", err)
	}
	if len(allChunks) == 0 {
		return nil, fmt.Errorf("colbertRetriever: no stored chunks to search")
	}

	queryTokens := truncateTokens(tokenizeForBM25(query), colbertMaxTokens)
	if len(queryTokens) == 0 {
		return nil, fmt.Errorf("colbertRetriever: query has no tokens to embed")
	}
	queryVectors, err := embedTokens(ctx, n.chat, queryTokens)
	if err != nil {
		return nil, fmt.Errorf("colbertRetriever: embed query tokens: %w", err)
	}

	scored := make([]colbertMatch, 0, len(allChunks))
	for _, chunk := range allChunks {
		docTokens := truncateTokens(tokenizeForBM25(chunk.Content), colbertMaxTokens)
		if len(docTokens) == 0 {
			continue
		}
		docVectors, err := embedTokens(ctx, n.chat, docTokens)
		if err != nil {
			return nil, fmt.Errorf("colbertRetriever: embed chunk tokens: %w", err)
		}
		score, breakdown := maxSim(queryTokens, queryVectors, docTokens, docVectors)
		scored = append(scored, colbertMatch{
			ID:           chunk.ID,
			DocumentID:   chunk.DocumentID,
			Content:      chunk.Content,
			Score:        score,
			TokenMatches: breakdown,
		})
	}

	sortColbertMatchesByScoreDesc(scored)
	if topK < len(scored) {
		scored = scored[:topK]
	}

	matches := make([]pgvector.Match, len(scored))
	for i, s := range scored {
		matches[i] = pgvector.Match{ID: s.ID, DocumentID: s.DocumentID, Content: s.Content, Score: s.Score}
	}

	if len(matches) == 0 {
		return engine.Value{"query": query, "matches": []pgvector.Match{}, "breakdown": []colbertMatch{}, "text": query}, nil
	}

	var contextBuilder strings.Builder
	for i, m := range matches {
		fmt.Fprintf(&contextBuilder, "[%d] %s\n\n", i+1, m.Content)
	}
	prompt := fmt.Sprintf(
		"Answer the question using only the context below. If the context doesn't contain the answer, say so.\n\nContext:\n%s\nQuestion: %s",
		contextBuilder.String(), query,
	)

	return engine.Value{
		"query": query,
		// matches is drop-in compatible with every other retriever (query,
		// matches, text), so this still slots into Reranker or Combine
		// Context; breakdown is the extra, ColBERT-specific view showing
		// each match's actual token-by-token MaxSim contributions.
		"matches":   matches,
		"breakdown": scored,
		"text":      prompt,
	}, nil
}

// truncateTokens keeps only the first n tokens, same "bound the cost, keep
// the beginning" tradeoff this app already makes elsewhere (ANN Benchmark's
// corpus size, Tokenizer's numMerges).
func truncateTokens(tokens []string, n int) []string {
	if len(tokens) > n {
		return tokens[:n]
	}
	return tokens
}

// embedTokens embeds each token with its own call, since the only embedding
// primitive available (llm.Client.Embed) takes one string at a time: there
// is no batch endpoint to amortize this over.
func embedTokens(ctx context.Context, chat llm.Client, tokens []string) ([][]float32, error) {
	vectors := make([][]float32, len(tokens))
	for i, t := range tokens {
		embedded, err := chat.Embed(ctx, t)
		if err != nil {
			return nil, err
		}
		vectors[i] = embedded.Vector
	}
	return vectors, nil
}

// maxSim is ColBERT's own scoring function: for every query token vector,
// find its single best-matching document token vector (MaxSim), then sum
// those best-matches across all query tokens. Summing (not averaging) means
// a document matching every query token well scores higher than one
// matching only some of them, even if the unmatched tokens drag no score
// down themselves. Alongside the total, it returns which document token won
// each query token's MaxSim, the breakdown that makes the score legible.
func maxSim(queryTokens []string, queryVectors [][]float32, docTokens []string, docVectors [][]float32) (float64, []tokenMatch) {
	var total float64
	breakdown := make([]tokenMatch, len(queryVectors))
	for i, q := range queryVectors {
		best := -1.0 // cosine similarity is always >= -1, so this is a safe starting floor
		bestIdx := 0
		for j, d := range docVectors {
			if sim := cosineSimilarity(q, d); sim > best {
				best = sim
				bestIdx = j
			}
		}
		total += best
		breakdown[i] = tokenMatch{QueryToken: queryTokens[i], BestDocToken: docTokens[bestIdx], Similarity: best}
	}
	return total, breakdown
}

// sortColbertMatchesByScoreDesc is a small stable insertion sort rather than
// pulling in sort.Slice: scored is always small (bounded by the user's own
// stored chunk count in a teaching demo), and a stable sort keeps tied
// scores in their original corpus order, the same determinism guarantee
// bm25Rank and fuseRankings both already provide.
func sortColbertMatchesByScoreDesc(matches []colbertMatch) {
	for i := 1; i < len(matches); i++ {
		for j := i; j > 0 && matches[j].Score > matches[j-1].Score; j-- {
			matches[j], matches[j-1] = matches[j-1], matches[j]
		}
	}
}
