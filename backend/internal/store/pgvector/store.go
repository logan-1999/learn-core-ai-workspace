// Package pgvector wraps the chunks table: writing embedded chunks and
// running nearest-neighbor search against them via pgvector's cosine
// distance operator.
package pgvector

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pgvector/pgvector-go"
)

type Store struct {
	pool *pgxpool.Pool
}

func New(ctx context.Context, dsn string) (*Store, error) {
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, fmt.Errorf("pgvector: connect: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("pgvector: ping: %w", err)
	}
	if err := migrate(ctx, pool); err != nil {
		return nil, fmt.Errorf("pgvector: migrate: %w", err)
	}
	return &Store{pool: pool}, nil
}

// migrate applies schema changes made after init.sql first created the
// table, idempotently, so a database created before a given change (an
// existing docker volume, not a fresh one) picks it up on the next backend
// start instead of needing a manual psql session. init.sql itself still
// defines the from-scratch schema for a brand new volume; this just keeps
// an existing one caught up.
func migrate(ctx context.Context, pool *pgxpool.Pool) error {
	stmts := []string{
		`CREATE EXTENSION IF NOT EXISTS vector`,
		`CREATE TABLE IF NOT EXISTS chunks (
			id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
			document_id text NOT NULL,
			content     text NOT NULL,
			metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
			embedding   vector,
			user_email  text NOT NULL DEFAULT '',
			created_at  timestamptz NOT NULL DEFAULT now()
		)`,
		`CREATE INDEX IF NOT EXISTS chunks_document_id_idx ON chunks (document_id)`,
		`CREATE INDEX IF NOT EXISTS chunks_metadata_tags_idx ON chunks USING gin ((metadata -> 'tags'))`,
		`ALTER TABLE chunks ADD COLUMN IF NOT EXISTS user_email text NOT NULL DEFAULT ''`,
		`CREATE INDEX IF NOT EXISTS chunks_user_email_idx ON chunks (user_email)`,
		`CREATE TABLE IF NOT EXISTS semantic_cache (
			id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
			query       text NOT NULL,
			answer      text NOT NULL,
			embedding   vector NOT NULL,
			metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
			user_email  text NOT NULL DEFAULT '',
			created_at  timestamptz NOT NULL DEFAULT now()
		)`,
		`CREATE INDEX IF NOT EXISTS semantic_cache_metadata_tags_idx ON semantic_cache USING gin ((metadata -> 'tags'))`,
		`CREATE INDEX IF NOT EXISTS semantic_cache_user_email_idx ON semantic_cache (user_email)`,
		// Allow any embedding model dimension on existing databases that were
		// originally created with vector(1536).
		`DO $$
		BEGIN
			IF EXISTS (
				SELECT 1 FROM pg_attribute a
				JOIN pg_class c ON c.oid = a.attrelid
				JOIN pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = current_schema()
				  AND c.relname = 'chunks'
				  AND a.attname = 'embedding'
				  AND a.atttypmod <> -1
			) THEN
				ALTER TABLE chunks ALTER COLUMN embedding TYPE vector USING embedding::vector;
			END IF;
			IF EXISTS (
				SELECT 1 FROM pg_attribute a
				JOIN pg_class c ON c.oid = a.attrelid
				JOIN pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = current_schema()
				  AND c.relname = 'semantic_cache'
				  AND a.attname = 'embedding'
				  AND a.atttypmod <> -1
			) THEN
				ALTER TABLE semantic_cache ALTER COLUMN embedding TYPE vector USING embedding::vector;
			END IF;
		END $$`,
	}
	for _, stmt := range stmts {
		if _, err := pool.Exec(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) Close() {
	s.pool.Close()
}

type chunkMetadata struct {
	Tags []string `json:"tags,omitempty"`
}

// InsertChunk stores one embedded chunk, owned by ownerEmail: every chunk
// belongs to exactly one user, and Search only ever looks within one user's
// own chunks (see Search), so one person's ingested documents are never
// visible to another's queries. tags is optional (nil or empty is fine) and
// is stored in the chunks table's existing metadata jsonb column as
// {"tags": [...]}.
func (s *Store) InsertChunk(ctx context.Context, documentID, content string, embedding []float32, tags []string, ownerEmail string) error {
	metadata, err := json.Marshal(chunkMetadata{Tags: tags})
	if err != nil {
		return fmt.Errorf("pgvector: encode metadata: %w", err)
	}
	_, err = s.pool.Exec(ctx,
		`INSERT INTO chunks (document_id, content, embedding, metadata, user_email) VALUES ($1, $2, $3, $4, $5)`,
		documentID, content, pgvector.NewVector(embedding), metadata, ownerEmail,
	)
	if err != nil {
		return fmt.Errorf("pgvector: insert chunk: %w", err)
	}
	return nil
}

// DeleteDocument removes every chunk stored under a document id, owned by
// ownerEmail: scoped the same way Search is, so one user can't delete
// another's document by guessing its id. This is the Document Lifecycle
// node's job in a later phase, exposed here now so the store already
// supports it.
func (s *Store) DeleteDocument(ctx context.Context, documentID, ownerEmail string) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM chunks WHERE document_id = $1 AND user_email = $2`, documentID, ownerEmail)
	if err != nil {
		return 0, fmt.Errorf("pgvector: delete document: %w", err)
	}
	return tag.RowsAffected(), nil
}

// DeleteAllForUser removes every chunk owned by ownerEmail, across every
// document: the "clear vector store" action, for wiping out one user's own
// test/demo data without touching anyone else's.
func (s *Store) DeleteAllForUser(ctx context.Context, ownerEmail string) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM chunks WHERE user_email = $1`, ownerEmail)
	if err != nil {
		return 0, fmt.Errorf("pgvector: delete all for user: %w", err)
	}
	return tag.RowsAffected(), nil
}

// DeleteAllCachedAnswersForUser removes every semantic_cache row owned by
// ownerEmail: the Semantic Cache equivalent of DeleteAllForUser, needed
// because a cache is deliberately sticky (that's the whole point of it), so
// re-running a Semantic Cache flow a second time without this would keep
// hitting the first run's stored answer instead of demonstrating a fresh
// miss.
func (s *Store) DeleteAllCachedAnswersForUser(ctx context.Context, ownerEmail string) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM semantic_cache WHERE user_email = $1`, ownerEmail)
	if err != nil {
		return 0, fmt.Errorf("pgvector: delete all cached answers for user: %w", err)
	}
	return tag.RowsAffected(), nil
}

// StoredChunk is one chunk's full record, embedding included: unlike
// Search/Match, which only ever return chunks relevant to a query, this is
// used by the embedding-space visualization, which needs every one of a
// user's chunks regardless of relevance to anything in particular.
type StoredChunk struct {
	DocumentID string
	Content    string
	Embedding  []float32
}

// AllForUser returns every chunk owned by ownerEmail, across every
// document, with its full embedding: the data behind the "what's actually
// in my vector store" visualization, not a relevance search like Search.
func (s *Store) AllForUser(ctx context.Context, ownerEmail string) ([]StoredChunk, error) {
	rows, err := s.pool.Query(ctx, `SELECT document_id, content, embedding FROM chunks WHERE user_email = $1`, ownerEmail)
	if err != nil {
		return nil, fmt.Errorf("pgvector: all for user: %w", err)
	}
	defer rows.Close()

	var chunks []StoredChunk
	for rows.Next() {
		var c StoredChunk
		var embedding pgvector.Vector
		if err := rows.Scan(&c.DocumentID, &c.Content, &embedding); err != nil {
			return nil, fmt.Errorf("pgvector: scan stored chunk: %w", err)
		}
		c.Embedding = embedding.Slice()
		chunks = append(chunks, c)
	}
	return chunks, rows.Err()
}

type Match struct {
	Embedding  []float32 `json:"-"`
	ID         string    `json:"id"`
	DocumentID string    `json:"documentId"`
	Content    string    `json:"content"`
	Distance   float64   `json:"distance"`
	Tags       []string  `json:"tags,omitempty"`
	// Score is a keyword-relevance score (BM25: higher is better),
	// populated only by keyword-based retrieval (Sparse Retriever).
	// Distance (cosine: lower is better) and Score are never both
	// meaningful on the same Match, since they come from different search
	// methods, so Score is left zero everywhere else.
	Score float64 `json:"score,omitempty"`
}

// Search returns the topK chunks nearest the query vector by cosine
// distance (pgvector's <=> operator; 0 is identical, 2 is opposite),
// considering only chunks owned by ownerEmail: unlike tags (an optional,
// opt-in narrowing), user scoping is not optional, since the point is
// isolation between accounts, not a convenience filter. When tags is also
// non-empty, only chunks whose own tags overlap with it are considered
// (Postgres's jsonb "?|" operator: does the tags array contain any of
// these strings), narrowing further within that one user's own chunks.
func (s *Store) Search(ctx context.Context, queryVec []float32, topK int, tags []string, ownerEmail string) ([]Match, error) {
	query := `SELECT id::text, document_id, content, embedding <=> $1 AS distance, metadata, embedding
		 FROM chunks
		 WHERE user_email = $2`
	args := []any{pgvector.NewVector(queryVec), ownerEmail}
	if len(tags) > 0 {
		query += ` AND metadata -> 'tags' ?| $3`
		args = append(args, tags)
		query += ` ORDER BY distance ASC LIMIT $4`
		args = append(args, topK)
	} else {
		query += ` ORDER BY distance ASC LIMIT $3`
		args = append(args, topK)
	}

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		if strings.Contains(err.Error(), "different vector dimensions") {
			return nil, fmt.Errorf("pgvector: search: %w (clear your vector store in the Data page after switching embedding models)", err)
		}
		return nil, fmt.Errorf("pgvector: search: %w", err)
	}
	defer rows.Close()

	var matches []Match
	for rows.Next() {
		var m Match
		var metadataRaw []byte
		var embedding pgvector.Vector
		if err := rows.Scan(&m.ID, &m.DocumentID, &m.Content, &m.Distance, &metadataRaw, &embedding); err != nil {
			return nil, fmt.Errorf("pgvector: scan match: %w", err)
		}
		m.Embedding = embedding.Slice()
		var meta chunkMetadata
		if len(metadataRaw) > 0 {
			if err := json.Unmarshal(metadataRaw, &meta); err == nil {
				m.Tags = meta.Tags
			}
		}
		matches = append(matches, m)
	}
	return matches, rows.Err()
}

// CachedAnswer is one semantic_cache row along with how far its own query
// sits from the one just asked (same cosine distance semantics as Match).
type CachedAnswer struct {
	ID       string  `json:"id"`
	Query    string  `json:"query"`
	Answer   string  `json:"answer"`
	Distance float64 `json:"distance"`
}

// NearestCachedAnswer returns the single closest semantic_cache entry to
// queryVec, owned by ownerEmail (and narrowed by tags, same overlap
// semantics as Search), regardless of distance: it's the caller's job (the
// Semantic Cache node) to decide whether that distance counts as a hit. A
// nil result with no error means the cache is empty for this user/tags.
func (s *Store) NearestCachedAnswer(ctx context.Context, queryVec []float32, tags []string, ownerEmail string) (*CachedAnswer, error) {
	query := `SELECT id::text, query, answer, embedding <=> $1 AS distance
		 FROM semantic_cache
		 WHERE user_email = $2`
	args := []any{pgvector.NewVector(queryVec), ownerEmail}
	if len(tags) > 0 {
		query += ` AND metadata -> 'tags' ?| $3`
		args = append(args, tags)
	}
	query += ` ORDER BY distance ASC LIMIT 1`

	var a CachedAnswer
	err := s.pool.QueryRow(ctx, query, args...).Scan(&a.ID, &a.Query, &a.Answer, &a.Distance)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		if strings.Contains(err.Error(), "different vector dimensions") {
			return nil, fmt.Errorf("pgvector: nearest cached answer: %w (clear your semantic cache after switching embedding models)", err)
		}
		return nil, fmt.Errorf("pgvector: nearest cached answer: %w", err)
	}
	return &a, nil
}

// StoreCachedAnswer records one query/answer pair, owned by ownerEmail, so a
// later semantically-similar query can be answered from NearestCachedAnswer
// instead of paying for another LLM call.
func (s *Store) StoreCachedAnswer(ctx context.Context, query, answer string, embedding []float32, tags []string, ownerEmail string) error {
	metadata, err := json.Marshal(chunkMetadata{Tags: tags})
	if err != nil {
		return fmt.Errorf("pgvector: encode metadata: %w", err)
	}
	_, err = s.pool.Exec(ctx,
		`INSERT INTO semantic_cache (query, answer, embedding, metadata, user_email) VALUES ($1, $2, $3, $4, $5)`,
		query, answer, pgvector.NewVector(embedding), metadata, ownerEmail,
	)
	if err != nil {
		return fmt.Errorf("pgvector: store cached answer: %w", err)
	}
	return nil
}

// ContentForUser returns every chunk's id, document id, content, and tags
// for ownerEmail (optionally narrowed by tags, same overlap semantics as
// Search), with no embedding and no relevance ordering (Distance is left
// zero). It's the candidate pool for keyword-only scoring (BM25, computed
// in Go by the Hybrid Retriever node), which needs the user's whole corpus
// to compute document frequency and average document length correctly —
// unlike vector search, there's no index to narrow the candidates first.
func (s *Store) ContentForUser(ctx context.Context, tags []string, ownerEmail string) ([]Match, error) {
	query := `SELECT id::text, document_id, content, metadata FROM chunks WHERE user_email = $1`
	args := []any{ownerEmail}
	if len(tags) > 0 {
		query += ` AND metadata -> 'tags' ?| $2`
		args = append(args, tags)
	}

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("pgvector: content for user: %w", err)
	}
	defer rows.Close()

	var chunks []Match
	for rows.Next() {
		var m Match
		var metadataRaw []byte
		if err := rows.Scan(&m.ID, &m.DocumentID, &m.Content, &metadataRaw); err != nil {
			return nil, fmt.Errorf("pgvector: scan content: %w", err)
		}
		var meta chunkMetadata
		if len(metadataRaw) > 0 {
			if err := json.Unmarshal(metadataRaw, &meta); err == nil {
				m.Tags = meta.Tags
			}
		}
		chunks = append(chunks, m)
	}
	return chunks, rows.Err()
}
