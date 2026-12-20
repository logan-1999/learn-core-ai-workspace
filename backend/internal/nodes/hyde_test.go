package nodes

import (
	"context"
	"testing"

	"learn-core-ai/internal/engine"
)

func TestHydeNodeRejectsEmptyInput(t *testing.T) {
	n := hydeNode{}
	if _, err := n.Run(context.Background(), engine.Value{}, nil); err == nil {
		t.Error("expected an error for missing input text")
	}
}
