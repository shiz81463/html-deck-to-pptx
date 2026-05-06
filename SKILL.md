---
name: html-deck-to-pptx
description: Convert a custom-designed HTML deck (or its exported PDF) into a truly editable PPTX with real text layers, embedded images, and font preservation — not flattened-image slides. Use when the user has an HTML presentation with bespoke CSS / WebGL backgrounds / custom fonts / italic accents and wants to hand it off to non-technical reviewers as PowerPoint, OR when WPS / Acrobat / Smallpdf / online PDF→PPT converters returned image-only slides where text isn't selectable.
version: 1.0
author: hzc
license: MIT
category: conversion
tags:
  - html
  - pdf
  - pptx
  - presentation
  - puppeteer
  - dom-to-pptx
languages:
  - en
  - zh
---

# HTML Deck → Editable PPTX

## When to trigger this skill

User intent matches any of:

- Has an HTML presentation (one big file with multiple `<section class="slide">` or similar) and wants a PPTX
- Tried `WPS PDF→PPT` / Acrobat / Smallpdf / iLovePDF / online converters and got slides where **text is not selectable** (a sign each page is rasterized to one big image)
- Wants the PPTX recipient to be able to **edit the text, swap a logo, change a number** rather than just view
- Built the deck in HTML/CSS/JS for design freedom but the final consumer needs `.pptx`

Do NOT trigger this skill when:
- Source is plain Markdown → use `html-to-ppt` (Marp) skill instead
- Source is PDF *without* original HTML AND user accepts AI re-generation → consider `ai-slides`
- Source is PDF *without* original HTML AND user wants direct conversion → see REFERENCES.md "PDF-only fallback"

## Why other tools fail

WPS / Acrobat / Smallpdf and most CLI tools (e.g. `ashafaei/pdf2pptx`) take the PDF, rasterize each page to PNG, and put one PNG per PPTX slide. Text is not selectable, fonts are gone, layout is locked. This is fundamentally the wrong path for a design-heavy deck.

The right path: **load the original HTML in a real browser, walk the DOM, map each visible node (text / image / shape) to a PptxGenJS object**. That preserves layers.

## Decision tree

```
Has the original HTML?
├── YES → Path A: Puppeteer + dom-to-pptx (this skill)   ← BEST RESULT
└── NO
    └── Has only PDF?
        ├── ACCEPTABLE: AI re-layout → AI-slides skill / Gamma / ChatPPT
        └── WANT direct: NBLM2PPTX (see REFERENCES.md)   ← LOWER FIDELITY
```

## Path A workflow (this skill)

The pipeline runs entirely locally — no API keys, no cloud upload.

```
HTML + assets folder
       │
       ▼
Puppeteer launches headless Chrome at exactly 1920×1080
       │
       ▼
Page DOM gets patched in-page:
  • Hide WebGL / animated <canvas> backgrounds (PPTX cannot reproduce GLSL)
  • Freeze entrance animations to final state (opacity:1, transform:none)
  • Stack horizontal-strip decks vertically so all slides render
  • Pin every .slide to absolute pixel size (overrides 100vw/100vh)
  • Hide nav UI (dots, progress bar, hints)
       │
       ▼
dom-to-pptx walks each <section class="slide">,
reads getBoundingClientRect + getComputedStyle on every node,
emits PptxGenJS text frames / images / shapes
       │
       ▼
Output: .pptx with real <a:t> text runs and embedded media
```

What survives as editable: all text, italics, bold, color, font, alignment, lists, tables, images (logos / screenshots / SVGs), card backgrounds (as shape fills), borders, opacity.

What degrades: WebGL fluid backgrounds → nearest CSS background-color; `backdrop-filter: blur` → semi-transparent fill; embedded `<video>` → poster frame; CSS animations → final-state snapshot.

## How to use

### Quick start (single command)

```bash
# After cloning the repo:
bash scripts/setup.sh "/path/to/deck-folder"

# Or directly with npm after npm install:
HTML_FILE="/path/to/index.html" node scripts/convert.mjs
```

`setup.sh` will:

1. Create a workspace at `~/Antigravity Vibe-Coding/<deck-name>-PPTX/`
2. Run `npm init -y` and install `puppeteer` + `dom-to-pptx`
3. Drop in a configured `convert.mjs` pointing at the HTML
4. Run a single-slide test (`node convert.mjs 1`) to confirm the toolchain works
5. Print the command to convert all slides

### Manual invocation

If you already have the workspace:

```bash
node convert.mjs           # all slides → <deckname>_editable.pptx
node convert.mjs 5         # only slide 5 → <deckname>_test_slide5.pptx
```

`convert.mjs` reads three inputs from environment or top-of-file constants:

```
HTML_FILE       absolute path to the index.html
SLIDE_SELECTOR  CSS selector matching each slide (default: .slide)
OUTPUT_DIR      where to write the .pptx
```

### Verifying the output is truly editable

```bash
unzip -p <output>.pptx ppt/slides/slide2.xml | grep -c '<a:t>'
```

Should return a number much greater than 0 (typically 20–60 per slide). If it returns 0, every slide is one image — the DOM patch isn't working and you need to debug (see REFERENCES.md "Debugging").

### Counting embedded media

```bash
unzip -l <output>.pptx | grep -c 'ppt/media/'
```

A 17-slide design-heavy deck typically embeds 80–150 media files (icons, screenshots, logos extracted as separate images, not flattened).

## Adapting to a new deck

The DOM patch in `convert.mjs` is built around common patterns (`<section class="slide">`, `#deck` flex strip, `data-animate` attributes, `canvas.bg`). For a new deck, inspect the HTML first:

```bash
grep -c '<section' /path/to/index.html         # how many slides
grep -E 'class=|id=' /path/to/index.html | head -40  # find slide / deck selectors
```

Then update three constants at the top of `convert.mjs`:

```javascript
const HTML_FILE = '...';
const SLIDE_SELECTOR = '.slide';   // or 'section.slide', '.page', etc.
const DECK_SELECTOR  = '#deck';    // or null if slides are not inside a strip
```

If the deck uses different animation attributes (e.g. `data-aos`, `[data-animate]`, `.fade-in`), add them to the patch's `querySelectorAll` call.

## Required environment

- Node.js 18+ (`brew install node` if missing)
- ~600 MB disk for `puppeteer` Chromium download (one-time)
- macOS / Linux / Windows all work

## Real result reference (KiX deck, May 2026)

| Metric | Before (WPS PDF→PPT) | After (this skill) |
|---|---|---|
| Slides | 17 | 17 |
| Text selectable | ❌ | ✅ |
| Font preserved | ❌ (rasterized) | ✅ (Inter / IBM Plex Mono) |
| Embedded media | 17 (whole-page PNGs) | 113 (individual layers) |
| File size | varies | 8.2 MB |
| Edit logo / change number | ❌ | ✅ |
| Time to convert | ~30s online | ~10s local |

## See also

- `REFERENCES.md` — GitHub repos, PDF-only fallback (NBLM2PPTX), Codia AI NoteSlide, debugging tips
- `scripts/convert.mjs` — the conversion script
- `scripts/setup.sh` — workspace bootstrap
