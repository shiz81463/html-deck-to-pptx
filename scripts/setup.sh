#!/usr/bin/env bash
# Bootstrap an HTML-deck → editable-PPTX workspace.
#
# Usage:
#   bash setup.sh /path/to/deck-folder              # auto-detect index.html
#   bash setup.sh /path/to/deck-folder/index.html   # explicit file
#
# Creates ~/<deck-name>-PPTX/ (or $WORKSPACE_ROOT/<deck-name>-PPTX/) with:
#   - package.json
#   - node_modules/ (puppeteer, dom-to-pptx)
#   - convert.mjs (parametrized for the given HTML)
# Then runs a single-slide test and prints next-step commands.

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: bash setup.sh <html-file-or-folder>" >&2
  exit 1
fi

INPUT="$1"

# Resolve to absolute path of the HTML file.
if [[ -d "$INPUT" ]]; then
  if [[ -f "$INPUT/index.html" ]]; then
    HTML_FILE="$INPUT/index.html"
  else
    # First .html in the folder.
    HTML_FILE=$(find "$INPUT" -maxdepth 1 -type f -name '*.html' | head -1)
    if [[ -z "$HTML_FILE" ]]; then
      echo "ERROR: No .html found in $INPUT" >&2
      exit 1
    fi
  fi
elif [[ -f "$INPUT" ]]; then
  HTML_FILE="$INPUT"
else
  echo "ERROR: Not a file or directory: $INPUT" >&2
  exit 1
fi

# Absolutize.
HTML_FILE="$(cd "$(dirname "$HTML_FILE")" && pwd)/$(basename "$HTML_FILE")"
DECK_NAME="$(basename "$(dirname "$HTML_FILE")")"
# Write workspace next to the skill folder (or override with $WORKSPACE_ROOT env var).
WORKSPACE_ROOT="${WORKSPACE_ROOT:-$HOME}"
WORKSPACE="${WORKSPACE_ROOT}/${DECK_NAME}-PPTX"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> HTML:      $HTML_FILE"
echo "==> Workspace: $WORKSPACE"

mkdir -p "$WORKSPACE"
cd "$WORKSPACE"

# package.json
if [[ ! -f package.json ]]; then
  echo "==> npm init..."
  npm init -y >/dev/null
fi

# Install deps (idempotent — npm install is a no-op if up-to-date).
if [[ ! -d node_modules/puppeteer || ! -d node_modules/dom-to-pptx ]]; then
  echo "==> Installing puppeteer + dom-to-pptx (this downloads ~600MB Chromium on first run)..."
  npm install puppeteer dom-to-pptx
else
  echo "==> Dependencies already installed."
fi

# Copy convert.mjs into the workspace and prepend the HTML path so the user can re-run.
echo "==> Writing convert.mjs (HTML_FILE=$HTML_FILE)..."
cp "$SCRIPT_DIR/convert.mjs" "$WORKSPACE/convert.mjs"

# Inspect the HTML for likely slide selector.
SECTION_COUNT=$(grep -c '<section' "$HTML_FILE" 2>/dev/null || echo 0)
SLIDE_CLASS_COUNT=$(grep -c 'class="slide"' "$HTML_FILE" 2>/dev/null || echo 0)
PAGE_CLASS_COUNT=$(grep -c 'class="page"' "$HTML_FILE" 2>/dev/null || echo 0)

echo ""
echo "==> Quick HTML inspection:"
echo "    <section> tags:        $SECTION_COUNT"
echo "    class=\"slide\" matches: $SLIDE_CLASS_COUNT"
echo "    class=\"page\" matches:  $PAGE_CLASS_COUNT"
echo ""

# Run a single-slide test to validate the toolchain works.
echo "==> Testing slide 1 (single-slide validation run)..."
if HTML_FILE="$HTML_FILE" node convert.mjs 1; then
  TEST_OUT=$(ls -1 "$WORKSPACE"/*_test_slide1.pptx 2>/dev/null | head -1 || true)
  if [[ -n "$TEST_OUT" ]]; then
    # Verify it has real text (not just one image).
    TEXT_COUNT=$(unzip -p "$TEST_OUT" ppt/slides/slide1.xml 2>/dev/null | grep -c '<a:t>' || echo 0)
    MEDIA_COUNT=$(unzip -l "$TEST_OUT" 2>/dev/null | grep -c 'ppt/media/' || echo 0)
    echo ""
    echo "==> ✅ Test PPTX written: $TEST_OUT"
    echo "    Text runs in slide 1: $TEXT_COUNT  (should be > 0)"
    echo "    Embedded media:       $MEDIA_COUNT"
    if [[ "$TEXT_COUNT" -lt 3 ]]; then
      echo ""
      echo "==> ⚠️  Few text runs detected. The default DOM patch may not match this deck."
      echo "    Read the HTML and tune SLIDE_SELECTOR / DECK_SELECTOR at the top of convert.mjs."
      echo "    See ~/.claude/skills/html-deck-to-pptx/REFERENCES.md → Debugging."
    fi
  fi
else
  echo "==> ❌ Test run failed. Check the error above."
  exit 1
fi

echo ""
echo "==> Next steps:"
echo "    cd \"$WORKSPACE\""
echo "    HTML_FILE=\"$HTML_FILE\" node convert.mjs        # convert all slides"
echo "    HTML_FILE=\"$HTML_FILE\" node convert.mjs 5      # re-test slide 5"
echo ""
