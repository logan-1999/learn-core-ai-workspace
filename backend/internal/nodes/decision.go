package nodes

import (
	"context"
	"fmt"
	"strings"

	"learn-core-ai/internal/engine"
)

// decision classifies input["text"] into one of a few built-in content
// types and reports which one it chose as output["branch"], passing the
// original input through unchanged alongside it. A downstream edge whose
// When matches the chosen branch runs normally; every other downstream edge
// out of this node goes inactive, and the engine skips whatever is only
// reachable through it (see engine.Execute). This is what makes it an
// actual runtime decision rather than just a choice made once at build time
// (like picking a Chunker variant from the palette).
type decisionNode struct{}

func (decisionNode) Run(_ context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	text, _ := input["text"].(string)
	if text == "" {
		return nil, fmt.Errorf("decision: no input text")
	}

	out := engine.Value{"branch": classifyContent(text)}
	for k, v := range input {
		out[k] = v
	}
	return out, nil
}

// classifyContent is a deliberately simple, from-scratch heuristic: real
// language/format detection is its own field, but a few telltale substrings
// go a long way for routing "which chunker should handle this document".
func classifyContent(text string) string {
	for _, hint := range []string{"\ndef ", "\nclass ", "    def ", "import "} {
		if strings.Contains(text, hint) {
			return "python"
		}
	}
	if strings.HasPrefix(strings.TrimSpace(text), "#") {
		return "markdown"
	}
	for _, hint := range []string{"\n## ", "\n### ", "\n#### ", "```"} {
		if strings.Contains(text, hint) {
			return "markdown"
		}
	}
	return "default"
}
