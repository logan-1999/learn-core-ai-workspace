package pgvector

import (
	"encoding/json"
	"testing"
)

func TestMatchJSONDoesNotExposeEmbedding(t *testing.T) {
	encoded, err := json.Marshal(Match{ID: "match", Embedding: []float32{1, 2, 3}})
	if err != nil {
		t.Fatal(err)
	}
	var result map[string]any
	if err := json.Unmarshal(encoded, &result); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"embedding", "Embedding"} {
		if _, exists := result[key]; exists {
			t.Fatal("raw match vectors must not be included in run JSON")
		}
	}
}

func TestValidateSelectQueryAcceptsSimpleSelect(t *testing.T) {
	got, err := ValidateSelectQuery("select * from chunks")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != "select * from chunks" {
		t.Errorf("got %q", got)
	}
}

func TestValidateSelectQueryAcceptsWhereOrderLimit(t *testing.T) {
	q := "SELECT * FROM chunks WHERE content LIKE '%cat%' ORDER BY id LIMIT 5"
	got, err := ValidateSelectQuery(q)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != q {
		t.Errorf("got %q, want the query unchanged (trailing semicolon aside)", got)
	}
}

func TestValidateSelectQueryStripsTrailingSemicolon(t *testing.T) {
	got, err := ValidateSelectQuery("select * from chunks;")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != "select * from chunks" {
		t.Errorf("got %q, want the trailing semicolon stripped", got)
	}
}

func TestValidateSelectQueryRejectsEmpty(t *testing.T) {
	if _, err := ValidateSelectQuery("   "); err == nil {
		t.Error("expected an error for an empty query")
	}
}

func TestValidateSelectQueryRejectsWrongTable(t *testing.T) {
	if _, err := ValidateSelectQuery("select * from users"); err == nil {
		t.Error("expected an error for a query against a table other than chunks")
	}
}

func TestValidateSelectQueryRejectsColumnProjection(t *testing.T) {
	if _, err := ValidateSelectQuery("select document_id, content from chunks"); err == nil {
		t.Error("expected an error for a query that doesn't select *")
	}
}

func TestValidateSelectQueryRejectsNonSelect(t *testing.T) {
	if _, err := ValidateSelectQuery("delete from chunks"); err == nil {
		t.Error("expected an error for a non-SELECT statement")
	}
}

func TestValidateSelectQueryRejectsSecondStatement(t *testing.T) {
	if _, err := ValidateSelectQuery("select * from chunks; drop table chunks"); err == nil {
		t.Error("expected an error for a query containing a second statement")
	}
}

func TestValidateSelectQueryRejectsUnionIntoAnotherTable(t *testing.T) {
	if _, err := ValidateSelectQuery("select * from chunks union select * from users"); err == nil {
		t.Error("expected an error for a query that unions in another table")
	}
}

func TestStringifyValueFormatsUUIDBytesAsStandardHex(t *testing.T) {
	b := [16]byte{0xaa, 0x49, 0x7d, 0xff, 0xd5, 0x46, 0x4a, 0x6a, 0x99, 0xde, 0x05, 0x9c, 0x8d, 0x06, 0x3d, 0xb9}
	got := stringifyValue(b)
	want := "aa497dff-d546-4a6a-99de-059c8d063db9"
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestStringifyValueRendersJSONBAsJSONNotGoSyntax(t *testing.T) {
	v := map[string]any{"tags": []any{"env:dev"}}
	got := stringifyValue(v)
	want := `{"tags":["env:dev"]}`
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestValidateSelectQueryRejectsSystemCatalogAccess(t *testing.T) {
	if _, err := ValidateSelectQuery("select * from chunks where exists (select 1 from information_schema.tables)"); err == nil {
		t.Error("expected an error for a query reaching into information_schema")
	}
}
