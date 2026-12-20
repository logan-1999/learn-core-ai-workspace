package nodes

import (
	"strings"
	"testing"

	"learn-core-ai/internal/store/graph"
	"learn-core-ai/internal/store/pgvector"
)

func TestBuildCombinedPromptIncludesBothSections(t *testing.T) {
	matches := []pgvector.Match{{Content: "Northwind is a global leader in retail analytics."}}
	triples := []graph.Triple{{Subject: "Northwind", Relation: "acquired", Object: "Contoso"}}
	prompt := buildCombinedPrompt("What does Northwind do?", matches, triples)

	if !strings.Contains(prompt, "Relevant passages (vector search):") {
		t.Fatalf("expected a vector search section, got %q", prompt)
	}
	if !strings.Contains(prompt, "Northwind is a global leader in retail analytics.") {
		t.Fatalf("expected the match's content, got %q", prompt)
	}
	if !strings.Contains(prompt, "Related facts (knowledge graph):") {
		t.Fatalf("expected a knowledge graph section, got %q", prompt)
	}
	if !strings.Contains(prompt, "Northwind acquired Contoso") {
		t.Fatalf("expected the triple rendered as a fact, got %q", prompt)
	}
	if !strings.Contains(prompt, "Question: What does Northwind do?") {
		t.Fatalf("expected the question at the end, got %q", prompt)
	}
}

func TestBuildCombinedPromptOmitsEmptyVectorSection(t *testing.T) {
	prompt := buildCombinedPrompt("q", nil, []graph.Triple{{Subject: "A", Relation: "rel", Object: "B"}})
	if strings.Contains(prompt, "Relevant passages") {
		t.Fatalf("did not expect a vector search section, got %q", prompt)
	}
	if !strings.Contains(prompt, "Related facts") {
		t.Fatalf("expected a knowledge graph section, got %q", prompt)
	}
}

func TestBuildCombinedPromptOmitsEmptyGraphSection(t *testing.T) {
	prompt := buildCombinedPrompt("q", []pgvector.Match{{Content: "some passage"}}, nil)
	if strings.Contains(prompt, "Related facts") {
		t.Fatalf("did not expect a knowledge graph section, got %q", prompt)
	}
	if !strings.Contains(prompt, "Relevant passages") {
		t.Fatalf("expected a vector search section, got %q", prompt)
	}
}

func TestBuildCombinedPromptHandlesNeitherSideFindingAnything(t *testing.T) {
	prompt := buildCombinedPrompt("q", nil, nil)
	if !strings.Contains(prompt, "neither vector search nor the knowledge graph found anything relevant") {
		t.Fatalf("expected the no-evidence fallback text, got %q", prompt)
	}
}
