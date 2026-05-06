// HTML deck → editable PPTX
// Source: ~/.claude/skills/html-deck-to-pptx
// Pipeline: Puppeteer (headless 1920x1080) + dom-to-pptx (DOM walker → PptxGenJS)
//
// Configure the three constants below for your deck, OR pass via env:
//   HTML_FILE=/path/to/index.html node convert.mjs
//   HTML_FILE=... SLIDE_SELECTOR='.page' node convert.mjs
//
// CLI: node convert.mjs           → all slides
//      node convert.mjs 5         → only slide 5 (1-based, for testing)

import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ───── CONFIG ─────────────────────────────────────────────────────────────────
const HTML_FILE = process.env.HTML_FILE || path.resolve(__dirname, 'index.html');
const SLIDE_SELECTOR = process.env.SLIDE_SELECTOR || '.slide';
const DECK_SELECTOR  = process.env.DECK_SELECTOR  || '#deck';
const OUTPUT_DIR     = process.env.OUTPUT_DIR     || __dirname;
const VIEWPORT_W     = parseInt(process.env.VIEWPORT_W || '1920', 10);
const VIEWPORT_H     = parseInt(process.env.VIEWPORT_H || '1080', 10);
// ──────────────────────────────────────────────────────────────────────────────

if (!fs.existsSync(HTML_FILE)) {
  console.error(`ERROR: HTML_FILE not found: ${HTML_FILE}`);
  console.error('Set HTML_FILE env var or edit the constant at the top of this script.');
  process.exit(1);
}

const BUNDLE = path.resolve(__dirname, 'node_modules/dom-to-pptx/dist/dom-to-pptx.bundle.js');
if (!fs.existsSync(BUNDLE)) {
  console.error(`ERROR: dom-to-pptx bundle not found at ${BUNDLE}`);
  console.error('Run: npm install puppeteer dom-to-pptx');
  process.exit(1);
}

const slideArg = process.argv[2];
const onlySlide = slideArg ? parseInt(slideArg, 10) : null;
const deckBase = path.basename(HTML_FILE, path.extname(HTML_FILE));
const OUTPUT = path.join(
  OUTPUT_DIR,
  onlySlide ? `${deckBase}_test_slide${onlySlide}.pptx` : `${deckBase}_editable.pptx`,
);

console.log(`==> HTML:     ${HTML_FILE}`);
console.log(`==> Slides:   ${SLIDE_SELECTOR}  (deck: ${DECK_SELECTOR})`);
console.log(`==> Viewport: ${VIEWPORT_W}x${VIEWPORT_H}`);
console.log(`==> Output:   ${OUTPUT}`);

console.log('==> Launching puppeteer...');
const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-web-security'],
});

const page = await browser.newPage();
page.on('console', (msg) => {
  const t = msg.type();
  if (t === 'error' || t === 'warning') {
    console.log(`[browser:${t}]`, msg.text());
  }
});

await page.setViewport({ width: VIEWPORT_W, height: VIEWPORT_H, deviceScaleFactor: 1 });

console.log('==> Loading HTML...');
await page.goto('file://' + HTML_FILE, { waitUntil: 'networkidle0', timeout: 60000 });

console.log('==> Patching DOM (kill canvas bg, freeze animations, stack slides)...');
await page.evaluate(
  ({ slideSel, deckSel, only, vw, vh }) => {
    // Hide canvas-based backgrounds (WebGL / particles / fluid) — PPTX can't reproduce GLSL.
    document.querySelectorAll('canvas').forEach((c) => {
      // Keep canvases that are content (e.g. charts) — only hide ones that look like backgrounds.
      const cls = (c.className || '').toString().toLowerCase();
      const id = (c.id || '').toLowerCase();
      if (cls.includes('bg') || id.includes('bg') || cls.includes('background')) {
        c.style.display = 'none';
      }
    });

    // Freeze entrance animations: force final visible state.
    document.body.classList.remove('motion-ready');
    const animAttrs = ['data-animate', 'data-anim', 'data-aos', 'data-fade'];
    animAttrs.forEach((attr) => {
      document.querySelectorAll(`[${attr}]`).forEach((el) => {
        el.removeAttribute(attr);
        el.style.opacity = '1';
        el.style.transform = 'none';
        el.style.transition = 'none';
        el.style.animation = 'none';
      });
    });

    // Common animation classes — neutralize.
    ['fade-in', 'slide-in', 'animate', 'animated'].forEach((cls) => {
      document.querySelectorAll('.' + cls).forEach((el) => {
        el.style.opacity = '1';
        el.style.transform = 'none';
        el.style.animation = 'none';
        el.style.transition = 'none';
      });
    });

    // If slides live inside a horizontal-strip deck, switch it to vertical stack
    // so every slide actually paints into the layout box dom-to-pptx will read.
    const deck = deckSel ? document.querySelector(deckSel) : null;
    if (deck) {
      deck.style.position = 'static';
      deck.style.transform = 'none';
      deck.style.transition = 'none';
      deck.style.width = vw + 'px';
      deck.style.height = 'auto';
      deck.style.flexDirection = 'column';
      deck.style.flexWrap = 'nowrap';
      deck.style.display = 'flex';
    }

    // Pin every slide to absolute pixels (overrides 100vw/100vh under our giant document).
    const slides = Array.from(document.querySelectorAll(slideSel));
    slides.forEach((slide, i) => {
      slide.style.width = vw + 'px';
      slide.style.height = vh + 'px';
      slide.style.flex = `0 0 ${vh}px`;
      slide.style.position = 'relative';
      if (only && i + 1 !== only) {
        slide.style.display = 'none';
      }
    });

    // Allow document to grow tall.
    document.documentElement.style.width = vw + 'px';
    document.documentElement.style.height = 'auto';
    document.documentElement.style.overflow = 'visible';
    document.body.style.width = vw + 'px';
    document.body.style.height = 'auto';
    document.body.style.overflow = 'visible';

    // Hide nav UI — not part of slide content.
    ['#nav', '.nav', '.hint', '.progress', '.dots', '.controls'].forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        el.style.display = 'none';
      });
    });
  },
  {
    slideSel: SLIDE_SELECTOR,
    deckSel: DECK_SELECTOR,
    only: onlySlide,
    vw: VIEWPORT_W,
    vh: VIEWPORT_H,
  },
);

console.log('==> Waiting for fonts...');
await page.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 1500));

console.log('==> Injecting dom-to-pptx bundle...');
await page.addScriptTag({ path: BUNDLE });

console.log('==> Running exportToPptx...');
const t0 = Date.now();
const base64 = await page.evaluate(
  async ({ slideSel, only }) => {
    const allSlides = Array.from(document.querySelectorAll(slideSel));
    const targets = only ? [allSlides[only - 1]] : allSlides;

    if (!targets.length || targets.some((t) => !t)) {
      throw new Error(`Slide(s) not found. only=${only}, total=${allSlides.length}, selector=${slideSel}`);
    }

    const blob = await window.domToPptx.exportToPptx(targets, {
      fileName: 'output.pptx',
      skipDownload: true,
      svgAsVector: true,
    });

    const ab = await blob.arrayBuffer();
    const u8 = new Uint8Array(ab);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return btoa(binary);
  },
  { slideSel: SLIDE_SELECTOR, only: onlySlide },
);

const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
fs.writeFileSync(OUTPUT, Buffer.from(base64, 'base64'));
const size = fs.statSync(OUTPUT).size;
console.log(`==> Done in ${elapsed}s. Wrote ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log(`==> Output: ${OUTPUT}`);

await browser.close();
