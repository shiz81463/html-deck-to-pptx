# References — HTML Deck → Editable PPTX

Companion to SKILL.md. Tools, fallback paths, debugging tips, and source links.

## Toolchain (this skill uses)

| Tool | Role | Link |
|---|---|---|
| **Puppeteer** | Headless Chrome controller — loads HTML at exact viewport, runs DOM patches | https://pptr.dev |
| **dom-to-pptx** | DOM walker → PptxGenJS object emitter | https://github.com/lyhkop/dom-to-pptx (npm: `dom-to-pptx`) |
| **PptxGenJS** | Underlying PPTX generation library (used by dom-to-pptx) | https://github.com/gitbrent/PptxGenJS |

`dom-to-pptx` is the load-bearing piece. It walks each element, reads `getBoundingClientRect()` and `getComputedStyle()`, and emits text frames, image refs, and shape fills onto a PptxGenJS slide. Output: a real `.pptx` with `<a:t>` text runs — not a flattened image.

## When source is PDF only (no HTML)

If you don't have the original HTML and the user still wants direct conversion (not AI re-generation):

### Option 1: NBLM2PPTX — open source, ⭐306

- GitHub: https://github.com/lihongjie0902/NBLM2PPTX
- v2.3 (Jan 2026), Chinese-first README
- Architecture: dual-model OCR splits visual background from text layer, reconstructs editable PPTX
- Runs locally in browser, requires Gemini API key
- Cost: ~$0.20 per 17-page deck

### Option 2: Codia AI NoteSlide — paid SaaS

- https://codia.ai
- Cited (Zhihu, Jan 2026) as preserving editable text + transparent split images on heavy design decks
- Free: 5 pages/month
- Paid: $49/mo for 200 pages — convert and cancel works

## When source is plain Markdown

→ Use `html-to-ppt` skill (Marp-based). Different problem domain entirely.

## When user accepts AI re-generation

→ Use `ai-slides`, Gamma, or ChatPPT. These do not preserve original layout — they read content and re-design from scratch. Use only if user explicitly says "redo the design" or doesn't care about visual fidelity.

## Tools that DO NOT work (verified)

| Tool | Why it fails |
|---|---|
| Adobe Acrobat Pro PDF→PPT | Flattens complex pages to images |
| WPS PDF→PPT | Flattens complex pages to images |
| Smallpdf, iLovePDF, PDF2Go | Output is image sequence — text not selectable |
| Nitro, Foxit, PDFelement | Same flatten-to-image problem |
| `ashafaei/pdf2pptx` (GitHub ⭐451) | README explicitly states "one PNG per slide" path |
| Slidev `--format pptx` | Official docs: "all slides as images" |

These all fail the "text must be selectable" test. Don't recommend them.

## Debugging the toolchain

### Test PPTX has only images, no text

Symptom:
```bash
unzip -p output.pptx ppt/slides/slide1.xml | grep -c '<a:t>'
# returns 0
```

Likely causes (in order):

1. **`SLIDE_SELECTOR` doesn't match anything** — open the HTML and find the actual class. Common alternatives: `.page`, `section.slide`, `[data-slide]`, `.reveal-slide`.
2. **Slides are inside a transformed strip and only the active one is rendered** — the DOM patch should override `#deck` (or whatever the strip container is). Set `DECK_SELECTOR` correctly.
3. **Slides use `100vw/100vh` and the patch didn't pin pixel dimensions** — confirm the patch sets `width: 1920px; height: 1080px` on each slide.
4. **Entrance animation never fires** — slides start at `opacity: 0`. The patch's animation-attribute list must include the deck's actual attribute (`data-aos`, `data-fade`, `data-animate`, etc.).

### Slide count is wrong

```bash
grep -c '<section' /path/to/index.html
```
should match the number of slides in the output PPTX. If it doesn't, the selector is too broad or too narrow.

### Inspect what dom-to-pptx sees (on-page debugging)

Add inside the `page.evaluate` in `convert.mjs`:

```javascript
const slides = document.querySelectorAll(SLIDE_SELECTOR);
console.log('slides found:', slides.length);
slides.forEach((s, i) => {
  const r = s.getBoundingClientRect();
  console.log(`slide ${i+1}:`, r.width, 'x', r.height, 'at', r.left, r.top);
});
```

The `page.on('console', ...)` handler in `convert.mjs` will surface these to the Node terminal.

### Output is huge (>30 MB)

Likely each slide includes a giant raster background. Add to the DOM patch:

```javascript
document.querySelectorAll('.slide').forEach(s => {
  s.style.backgroundImage = 'none';
});
```

Set the slide's `background-color` to the design's intended fallback color (typically `#0b1422` for dark decks, `#f4f6f4` for light).

## Common deck patterns and their selectors

| Framework / pattern | Slide selector | Deck selector |
|---|---|---|
| Hand-rolled (KiX, vibe-coded decks) | `.slide` | `#deck` |
| Reveal.js | `.reveal section` | `.reveal .slides` |
| Impress.js | `.step` | `#impress` |
| Spectacle | `[data-spectacle-slide]` | none |
| Custom `data-slide` decks | `[data-slide]` | parent of first match |
| `<article>` decks | `article` | container `<main>` |

Inspect first, don't guess.

## Real result reference

Source: A 17-slide design-heavy partnership deck (dark theme, WebGL backgrounds, custom fonts, italic accents, phone screenshots)

| Metric | Value |
|---|---|
| HTML size | ~120 KB (single file) + assets folder |
| Slides | 17 |
| Convert time | 9 seconds |
| PPTX size | 8.2 MB |
| Embedded media | 113 |
| Text runs (total) | ~600 |
| Layout fidelity | High (dark theme, italic accents, cards, screenshots all preserved) |
| What degraded | WebGL fluid bg → flat fill; demo.mp4 → black box; backdrop-filter blur → semi-transparent fill |
