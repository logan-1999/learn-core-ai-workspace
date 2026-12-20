package nodes

import "testing"

func TestParseFaithfulnessVerdictReadsFaithful(t *testing.T) {
	reply := "The answer's claims all appear in the context.\nnone\nFAITHFUL"
	faithful, reasoning := parseFaithfulnessVerdict(reply)
	if !faithful {
		t.Error("expected faithful to be true")
	}
	if reasoning == "" {
		t.Error("expected non-empty reasoning")
	}
}

func TestParseFaithfulnessVerdictReadsUnfaithful(t *testing.T) {
	reply := "The answer claims the company was founded in 1990, but the context never states a founding year.\nUNFAITHFUL"
	faithful, _ := parseFaithfulnessVerdict(reply)
	if faithful {
		t.Error("expected faithful to be false")
	}
}

func TestParseFaithfulnessVerdictIgnoresTheWordInsideReasoning(t *testing.T) {
	// The explanation mentions "unfaithful" in passing, but the actual
	// verdict line is FAITHFUL: only the last line should decide this.
	reply := "There are no unfaithful claims in this answer.\nFAITHFUL"
	faithful, _ := parseFaithfulnessVerdict(reply)
	if !faithful {
		t.Error("expected the verdict line alone to decide, not the reasoning text")
	}
}

func TestParseFaithfulnessVerdictDefaultsToUnfaithfulWithNoRecognizableVerdict(t *testing.T) {
	reply := "I'm not sure how to evaluate this."
	faithful, _ := parseFaithfulnessVerdict(reply)
	if faithful {
		t.Error("expected an unrecognizable reply to default to unfaithful, the conservative read")
	}
}

func TestParseFaithfulnessVerdictHandlesTrailingWhitespace(t *testing.T) {
	reply := "none\nFAITHFUL\n\n   \n"
	faithful, _ := parseFaithfulnessVerdict(reply)
	if !faithful {
		t.Error("expected trailing blank lines to be skipped when finding the verdict line")
	}
}
