// Package extract turns an uploaded PDF or image into plain text so it can
// feed the same Input node a pasted document would. PDF parsing and OCR
// aren't implemented from scratch like the rest of this app's node mechanics
// are: OCR in particular is its own multi-year research field, well outside
// the "learn the mechanics by building them" goal this project otherwise
// follows. A real library (PDF) and the system Tesseract binary (OCR) are
// used instead, same as calling a configured LLM API instead of training a model.
package extract

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"

	"github.com/ledongthuc/pdf"
)

var imageExts = map[string]bool{
	".png": true, ".jpg": true, ".jpeg": true, ".gif": true,
	".bmp": true, ".tiff": true, ".tif": true, ".webp": true,
}

// plainTextExts are read verbatim, no extraction needed: a markdown file's
// "##" headers and a Python file's "def "/"class " lines are already the
// plain text the Decision node's classifier and the Chunker's markdown/
// python strategies look for, unlike a PDF's extracted text which has
// neither (PDF extraction flattens structure to plain prose).
var plainTextExts = map[string]bool{
	".txt": true, ".md": true, ".markdown": true, ".py": true,
}

func IsImage(ext string) bool     { return imageExts[strings.ToLower(ext)] }
func IsPDF(ext string) bool       { return strings.ToLower(ext) == ".pdf" }
func IsPlainText(ext string) bool { return plainTextExts[strings.ToLower(ext)] }

// FromPDF extracts plain text from PDF bytes with a pure-Go parser (no cgo,
// no external binary). Good enough for text-based PDFs; a scanned/image-only
// PDF comes back empty, the same limitation any non-OCR PDF extractor has.
func FromPDF(data []byte) (string, error) {
	r, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", fmt.Errorf("parse pdf: %w", err)
	}
	reader, err := r.GetPlainText()
	if err != nil {
		return "", fmt.Errorf("read pdf text: %w", err)
	}
	var buf bytes.Buffer
	if _, err := buf.ReadFrom(reader); err != nil {
		return "", fmt.Errorf("read pdf text: %w", err)
	}
	return strings.TrimSpace(buf.String()), nil
}

// FromImage runs the uploaded image through the system Tesseract OCR binary.
// Tesseract must be installed separately (`brew install tesseract` locally;
// `apt-get install tesseract-ocr` in whatever image this is deployed in
// later) since it isn't vendored.
func FromImage(ctx context.Context, data []byte, ext string) (string, error) {
	if _, err := exec.LookPath("tesseract"); err != nil {
		return "", fmt.Errorf("tesseract is not installed on this machine (brew install tesseract): %w", err)
	}

	tmp, err := os.CreateTemp("", "upload-*"+ext)
	if err != nil {
		return "", fmt.Errorf("write temp image: %w", err)
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return "", fmt.Errorf("write temp image: %w", err)
	}
	tmp.Close()

	cmd := exec.CommandContext(ctx, "tesseract", tmp.Name(), "stdout")
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("tesseract: %w (%s)", err, strings.TrimSpace(stderr.String()))
	}
	return strings.TrimSpace(stdout.String()), nil
}
