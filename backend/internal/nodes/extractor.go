package nodes

import (
	"context"
	"encoding/base64"
	"fmt"
	"path/filepath"

	"learn-core-ai/internal/engine"
	"learn-core-ai/internal/extract"
)

// extractor turns an attached file (base64-encoded, passed through from an
// Input node's upload) into plain text. This is deliberately its own node,
// not something Input does automatically on upload: "the file arrived" and
// "the file got read" are two distinct, inspectable pipeline steps here,
// the same way Chunker and Embed+Store are separate nodes rather than one
// node that does everything. A PDF stays a PDF until something downstream
// actually extracts it.
type extractorNode struct{}

func (extractorNode) Run(ctx context.Context, input engine.Value, _ map[string]any) (engine.Value, error) {
	// Tags are set upstream on Input, not here; pass them through untouched
	// so Embed+Store (further downstream) still sees them even though
	// extraction sits in between.
	tags, hasTags := input["tags"]

	fileData, _ := input["fileData"].(string)
	if fileData == "" {
		// No file attached: pass typed text through unchanged, so this node
		// is harmless to leave in a flow fed by pasted text instead of a file.
		text, _ := input["text"].(string)
		if text == "" {
			return nil, fmt.Errorf("extractor: no file or text to extract from")
		}
		out := engine.Value{"text": text}
		if hasTags {
			out["tags"] = tags
		}
		return out, nil
	}

	fileName, _ := input["fileName"].(string)
	data, err := base64.StdEncoding.DecodeString(fileData)
	if err != nil {
		return nil, fmt.Errorf("extractor: decode file data: %w", err)
	}

	ext := filepath.Ext(fileName)
	var text string
	switch {
	case extract.IsPDF(ext):
		text, err = extract.FromPDF(data)
	case extract.IsImage(ext):
		text, err = extract.FromImage(ctx, data, ext)
	case extract.IsPlainText(ext) || ext == "":
		text = string(data)
	default:
		return nil, fmt.Errorf("extractor: unsupported file type %q", ext)
	}
	if err != nil {
		return nil, err
	}
	out := engine.Value{"text": text, "fileName": fileName}
	if hasTags {
		out["tags"] = tags
	}
	return out, nil
}
