package pgvector

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

// forbiddenKeywords catch the structural attacks the required "select * from
// chunks" prefix alone doesn't rule out: a query can still append a second
// statement after a valid-looking start (UNION SELECT ... FROM users), or
// reach into system catalogs. This is a narrow allowlist-by-blocklist, not a
// real SQL parser; it exists specifically to keep "type your own SQL" safe
// in a multi-tenant app, not to validate arbitrary SQL in general.
var forbiddenKeywords = []string{
	"insert", "update", "delete", "drop", "alter", "truncate", "grant", "revoke",
	"create", "copy", "call", "do", "execute", "union", "join",
	"pg_", "information_schema", "current_setting", "set", "lock", ";",
}

var selectStarFromChunks = regexp.MustCompile(`^select\s+\*\s+from\s+chunks\b`)

// ValidateSelectQuery only accepts "SELECT * FROM chunks ..." (optionally
// followed by WHERE/ORDER BY/GROUP BY/LIMIT/OFFSET), forcing a real row
// shape into view (not a custom projection, see the "see how it's actually
// stored" use case this exists for) and keeping a single table in play.
// RunScopedQuery wraps whatever passes here in an outer user_email filter,
// which only works because every column is guaranteed present via "*".
func ValidateSelectQuery(raw string) (string, error) {
	q := strings.TrimSpace(raw)
	q = strings.TrimSuffix(strings.TrimSpace(q), ";")
	lower := strings.ToLower(q)

	if q == "" {
		return "", fmt.Errorf("query is empty")
	}
	if !selectStarFromChunks.MatchString(lower) {
		return "", fmt.Errorf(`query must start with "SELECT * FROM chunks"`)
	}
	for _, kw := range forbiddenKeywords {
		if strings.Contains(lower, kw) {
			return "", fmt.Errorf("query contains a disallowed keyword: %q", kw)
		}
	}
	return q, nil
}

// RunScopedQuery executes a query already validated by ValidateSelectQuery,
// wrapped so only ownerEmail's own rows ever come back regardless of what
// the inner query's own WHERE/ORDER BY/LIMIT does, plus a hard 200-row cap
// as a safety ceiling against an unbounded result set.
func (s *Store) RunScopedQuery(ctx context.Context, validatedQuery, ownerEmail string) (columns []string, rows [][]string, err error) {
	wrapped := fmt.Sprintf(
		`SELECT * FROM (%s) AS scoped_query WHERE scoped_query.user_email = $1 LIMIT 200`,
		validatedQuery,
	)
	result, err := s.pool.Query(ctx, wrapped, ownerEmail)
	if err != nil {
		return nil, nil, fmt.Errorf("pgvector: run scoped query: %w", err)
	}
	defer result.Close()

	fields := result.FieldDescriptions()
	columns = make([]string, len(fields))
	for i, f := range fields {
		columns[i] = string(f.Name)
	}

	for result.Next() {
		values, err := result.Values()
		if err != nil {
			return nil, nil, fmt.Errorf("pgvector: scan query row: %w", err)
		}
		row := make([]string, len(values))
		for i, v := range values {
			row[i] = stringifyValue(v)
		}
		rows = append(rows, row)
	}
	return columns, rows, result.Err()
}

func stringifyValue(v any) string {
	if v == nil {
		return ""
	}
	if b, ok := v.([16]byte); ok {
		return formatUUID(b)
	}
	if b, ok := v.([]byte); ok {
		return string(b)
	}
	if s, ok := v.(fmt.Stringer); ok {
		return s.String()
	}
	// jsonb columns (metadata) decode generically into a Go map/slice; %v
	// would print Go's own "map[key:value]" syntax instead of the JSON text
	// actually stored, so re-encode it back to JSON for display.
	switch v.(type) {
	case map[string]any, []any:
		if encoded, err := json.Marshal(v); err == nil {
			return string(encoded)
		}
	}
	return fmt.Sprintf("%v", v)
}

// formatUUID renders pgx's generic [16]byte decoding of a uuid column (the
// chunks table's id) in the standard 8-4-4-4-12 hex form, instead of a raw
// Go byte-array literal like "[170 73 125 ...]".
func formatUUID(b [16]byte) string {
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}
