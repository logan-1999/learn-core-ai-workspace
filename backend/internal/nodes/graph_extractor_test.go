package nodes

import (
	"reflect"
	"testing"

	"learn-core-ai/internal/store/graph"
)

func TestParseTriplesReadsWellFormedLines(t *testing.T) {
	reply := "Northwind | acquired | Contoso\nContoso | headquartered in | Munich"
	got := parseTriples(reply)
	want := []graph.Triple{
		{Subject: "Northwind", Relation: "acquired", Object: "Contoso"},
		{Subject: "Contoso", Relation: "headquartered in", Object: "Munich"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestParseTriplesTrimsWhitespace(t *testing.T) {
	reply := "  Northwind   |  acquired  |  Contoso  "
	got := parseTriples(reply)
	want := []graph.Triple{{Subject: "Northwind", Relation: "acquired", Object: "Contoso"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestParseTriplesSkipsMalformedLines(t *testing.T) {
	reply := "Here are the relationships:\nNorthwind | acquired | Contoso\nnot a triple at all\nContoso | too | many | parts"
	got := parseTriples(reply)
	want := []graph.Triple{{Subject: "Northwind", Relation: "acquired", Object: "Contoso"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestParseTriplesSkipsLinesWithAnEmptyField(t *testing.T) {
	reply := "Northwind |  | Contoso\n | acquired | Contoso\nNorthwind | acquired | "
	got := parseTriples(reply)
	if len(got) != 0 {
		t.Fatalf("got %+v, want none", got)
	}
}

func TestParseTriplesEmptyReplyReturnsNothing(t *testing.T) {
	if got := parseTriples(""); len(got) != 0 {
		t.Fatalf("got %+v, want none", got)
	}
}

func TestParseEntityListReadsOnePerLine(t *testing.T) {
	reply := "Northwind\nContoso\nMunich"
	got := parseEntityList(reply)
	want := []string{"Northwind", "Contoso", "Munich"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestParseEntityListSkipsBlankLines(t *testing.T) {
	reply := "Northwind\n\n   \nContoso"
	got := parseEntityList(reply)
	want := []string{"Northwind", "Contoso"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestParseEntityListEmptyReplyReturnsNothing(t *testing.T) {
	if got := parseEntityList(""); len(got) != 0 {
		t.Fatalf("got %v, want none", got)
	}
}
