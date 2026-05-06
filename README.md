# html-deck-to-pptx

Convert a custom-designed HTML presentation into a **truly editable PPTX** — real text layers, embedded images, preserved fonts. Not flattened-image slides.

## Why this exists

WPS / Acrobat / Smallpdf and most PDF→PPT tools rasterize each page into one big PNG. Text is not selectable, fonts are gone, nothing is editable. This tool takes the **original HTML source** instead, loads it in a headless browser, walks the DOM, and maps every visible element to a PptxGenJS text frame / image / shape.

## Requirements

- **Node.js 18+** — `brew install node` (macOS) or https://nodejs.org
- Internet access on first run (downloads ~600 MB Chromium via Puppeteer, cached after that)
- macOS / Linux / Windows all work

## Quick start

```bash
# 1. Clone this repo
git clone https://github.com/your-handle/html-deck-to-pptx.git
cd html-deck-to-pptx

# 2. Install dependencies
npm install

# 3. Convert your deck
HTML_FILE="/path/to/your/index.html" node scripts/convert.mjs

# Output: /path/to/your/index_editable.pptx
```

Or use the workspace bootstrap script:

```bash
bash scripts/setup.sh "/path/to/your/deck-folder"
```

`setup.sh` creates an isolated workspace, installs deps, runs a single-slide test to verify the output has real text layers, then prints the full-conversion command.

## Usage

```bash
# Convert all slides
HTML_FILE="/path/to/index.html" node scripts/convert.mjs

# Convert only slide 5 (for testing / iteration)
HTML_FILE="/path/to/index.html" node scripts/convert.mjs 5

# Override slide selector (default: .slide)
HTML_FILE="..." SLIDE_SELECTOR=".page" node scripts/convert.mjs

# Override deck strip container (default: #deck)
HTML_FILE="..." DECK_SELECTOR=".slides-wrapper" node scripts/convert.mjs

# Write output to a specific folder
HTML_FILE="..." OUTPUT_DIR="/path/to/output/" node scripts/convert.mjs
```

## Verify the output has real text (not images)

```bash
unzip -p output.pptx ppt/slides/slide2.xml | grep -c '<a:t>'
# Should return >> 0  (typically 20–60 per slide)
```

If it returns 0, the DOM patch selectors don't match your deck — see [REFERENCES.md](REFERENCES.md#debugging-the-toolchain).

## What survives as editable

| Element | Result |
|---|---|
| All text (titles, body, lists, tables) | ✅ Editable `<a:t>` runs |
| Italic / bold / color / font | ✅ Preserved |
| Images (logos, screenshots, SVGs) | ✅ Embedded as individual files |
| Card backgrounds and shape fills | ✅ Color-accurate shapes |
| WebGL / `<canvas>` backgrounds | ⚠️ Replaced by nearest CSS background-color |
| `backdrop-filter: blur` | ⚠️ Replaced by semi-transparent fill |
| `<video>` embeds | ⚠️ Replaced by poster frame / black box |
| CSS entrance animations | ⚠️ Frozen to final visible state |

## Adapting to your deck's HTML structure

Edit three constants at the top of `scripts/convert.mjs` (or pass as env vars):

```javascript
const HTML_FILE       = process.env.HTML_FILE       || 'index.html';
const SLIDE_SELECTOR  = process.env.SLIDE_SELECTOR  || '.slide';
const DECK_SELECTOR   = process.env.DECK_SELECTOR   || '#deck';
```

Common selectors by framework:

| Framework | SLIDE_SELECTOR | DECK_SELECTOR |
|---|---|---|
| Hand-rolled / vibe-coded | `.slide` | `#deck` |
| Reveal.js | `.reveal section` | `.reveal .slides` |
| Impress.js | `.step` | `#impress` |
| Custom `data-slide` | `[data-slide]` | parent container |

## PDF-only fallback (no HTML source)

If you don't have the original HTML, see [REFERENCES.md](REFERENCES.md#when-source-is-pdf-only-no-html) for:
- **NBLM2PPTX** (open source, ⭐306) — dual-model OCR approach
- **Codia AI NoteSlide** (paid SaaS, cited as best-in-class for design-heavy decks)

## License

MIT
