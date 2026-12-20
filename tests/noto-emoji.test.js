/**
 * Noto emoji (Fred 2026-12-20, core/noto-emoji.js): every emoji the app shows drawn as Google's Noto picture. The
 * picture's file name is COMPUTED (no table); the config is Fred's shared asset site (an empty base = the page
 * unchanged). Run on the palette's own markup (bspline_gen_palette.html), not hand-built DOM.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  NOTO_EMOJI_BASE, NOTO_EMOJI_FLAG_BASE, notoEmojiFile, notoFlagFile, notoEmojiSrc, notoEmojify, emojiText, findEmoji, isEmojiPresented,
} from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { sectionItems, controlsIn } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { renderToolRegistry } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-tool-registry.js';
import { actionLog } from '../bspline-frame-builder/b-spline-gen/html/core/action-log.js';

const APP = 'bspline-frame-builder/b-spline-gen/html';
const HTML = readFileSync(`${APP}/bspline_gen_palette.html`, 'utf8');
// the page's body without its <script> tags (the test DOM loads no scripts)
const BODY = HTML.slice(HTML.indexOf('>', HTML.indexOf('<body')) + 1, HTML.lastIndexOf('</body>')).replace(/<script\b[\s\S]*?<\/script>/g, '');
const BASE = 'https://noto.example/svg/';

describe('the Noto file name is computed (googlefonts/noto-emoji svg/ names)', () => {
  // each name below is in the file list of noto-emoji tag v2026-09-24-unicode18_0, folder 2D/svg
  const KNOWN = [
    ['🧱', 'emoji_u1f9f1.svg'],
    ['📁', 'emoji_u1f4c1.svg'],
    ['⚙️', 'emoji_u2699.svg'], // FE0F dropped
    ['⛰️', 'emoji_u26f0.svg'],
    ['🏜️', 'emoji_u1f3dc.svg'],
    ['👁️', 'emoji_u1f441.svg'],
    ['🗑', 'emoji_u1f5d1.svg'],
    ['❤️', 'emoji_u2764.svg'],
    ['✨', 'emoji_u2728.svg'],
    ['#️⃣', 'emoji_u0023_20e3.svg'], // a keycap: 4 hex digits, FE0F dropped
    ['🧘‍♂️', 'emoji_u1f9d8_200d_2642.svg'], // a ZWJ sequence
    ['🏳️‍🌈', 'emoji_u1f3f3_200d_1f308.svg'], // ZWJ with an FE0F inside
    ['👨‍👩‍👧', 'emoji_u1f468_200d_1f469_200d_1f467.svg'],
    ['👍🏽', 'emoji_u1f44d_1f3fd.svg'], // a skin tone
  ];
  it.each(KNOWN)('%s -> %s', (emoji, file) => {
    expect(notoEmojiFile(emoji)).toBe(file);
    expect(findEmoji(`a ${emoji} b`)).toEqual([emoji]); // found whole, as one sequence
  });
  it('text symbols stay text unless written with FE0F; a pictograph from U+1F000 is always a picture', () => {
    for (const s of ['⚠', '✂', '↔', '✓', '☑', '✒', '▪', '⤵', '⛰']) expect(isEmojiPresented(s)).toBe(false);
    for (const s of ['⚠️', '✂️', '✏️', '⏫', '➰', '🖼', '🖌', '🏛', '👁']) expect(isEmojiPresented(s)).toBe(true);
    expect(findEmoji('Peak Shape (round ↔ spiky) ⚠ ✂ Apply crop')).toEqual([]);
  });
  it('a flag (two regional-indicator letters) is the site\'s flags/<CC>.svg', () => {
    expect(notoFlagFile('🇨🇦')).toBe('CA.svg');
    expect(notoFlagFile('🇺🇸')).toBe('US.svg');
    expect(notoFlagFile('🧱')).toBeNull();
    expect(findEmoji('Made in 🇨🇦!')).toEqual(['🇨🇦']);
    expect(notoEmojiSrc('🇨🇦')).toBe('https://fchabot-assets.pages.dev/noto-emoji/flags/CA.svg');
    expect(notoEmojiSrc('🇨🇦', BASE, 'https://flags.example/f')).toBe('https://flags.example/f/CA.svg');
    expect(notoEmojiSrc('🇨🇦', BASE, '')).toBe(''); // no flag folder: the flag stays a character
    document.body.innerHTML = '<p id="f">Made in 🇨🇦 with 🧱</p>';
    expect(notoEmojify(document.getElementById('f'))).toBe(2);
    expect([...document.querySelectorAll('#f img')].map((i) => i.getAttribute('src'))).toEqual([
      'https://fchabot-assets.pages.dev/noto-emoji/flags/CA.svg', 'https://fchabot-assets.pages.dev/noto-emoji/svg/emoji_u1f9f1.svg']);
    document.body.innerHTML = '';
  });
  it('the config: Fred\'s shared asset site', () => {
    expect(NOTO_EMOJI_BASE).toBe('https://fchabot-assets.pages.dev/noto-emoji/svg/');
    expect(NOTO_EMOJI_FLAG_BASE).toBe('https://fchabot-assets.pages.dev/noto-emoji/flags/');
    expect(notoEmojiSrc('🧱')).toBe('https://fchabot-assets.pages.dev/noto-emoji/svg/emoji_u1f9f1.svg');
  });
  it('the URL is base + file name, and nothing while the base is empty', () => {
    expect(notoEmojiSrc('🧱', BASE)).toBe(`${BASE}emoji_u1f9f1.svg`);
    expect(notoEmojiSrc('🧱', 'https://noto.example/svg')).toBe(`${BASE}emoji_u1f9f1.svg`);
    expect(notoEmojiSrc('🧱', '')).toBe('');
  });
});

describe('notoEmojify on the palette page', () => {
  beforeEach(() => { document.body.innerHTML = BODY; });
  afterEach(() => { document.body.innerHTML = ''; });

  it('an empty base (the off switch): the boot pass leaves the page exactly as it was', () => {
    const before = document.body.innerHTML;
    expect(notoEmojify(document.body, { base: '' })).toBe(0);
    expect(document.body.innerHTML).toBe(before);
    expect(document.querySelector('img.noto-emoji')).toBeNull();
  });

  it('a set base: each static emoji becomes <img class="noto-emoji" alt=emoji>, the words around it kept', () => {
    const n = notoEmojify(document.body, { base: BASE });
    expect(n).toBeGreaterThan(20);
    const projects = document.getElementById('btnOpenProjectManager');
    const img = projects.querySelector('img.noto-emoji');
    expect(img.getAttribute('alt')).toBe('📁');
    expect(img.dataset.emoji).toBe('📁');
    expect(img.getAttribute('src')).toBe(`${BASE}emoji_u1f4c1.svg`);
    expect(img.getAttribute('draggable')).toBe('false');
    expect(projects.querySelector('.cad-nav-label').textContent).toBe('Projects');
    // a section header: the picture, then its words
    const stock = [...document.querySelectorAll('.panel-header')].find((h) => /STOCK DIMENSIONS/.test(h.textContent));
    expect(stock.firstChild.className).toBe('noto-emoji-run'); // the picture and its words: one run
    expect(stock.firstChild.firstChild.tagName).toBe('IMG');
    expect(stock.firstChild.firstChild.alt).toBe('📐');
    expect(stock.textContent.trim()).toBe('STOCK DIMENSIONS');
    // the Generate button: text kept on both sides
    const gen = document.getElementById('btnRandomSeed');
    expect(gen.querySelector('img.noto-emoji').alt).toBe('🎲');
    expect(gen.textContent.replace(/\s+/g, ' ').trim()).toBe('Generate New Seed');
    // a flex button (.cad-btn is inline-flex): the picture and ' Generate New Seed' stay ONE child, so the space between
    // them is not an item edge the flex layout collapses (it was: '🎲Generate New Seed')
    const runs = [...gen.childNodes].filter((n) => n.nodeType === 1 || n.nodeValue.trim());
    expect(runs.map((n) => n.className)).toEqual(['noto-emoji-run']);
    expect(runs[0].childNodes[0].tagName).toBe('IMG');
    expect(runs[0].childNodes[1].nodeValue).toMatch(/^ Generate New\s+Seed$/);
    // an icon alone (a header button's span): the bare picture, no run
    expect(document.querySelector('#btnOpenProjectManager img.noto-emoji').parentElement.className).not.toBe('noto-emoji-run');
    // ⚙️ written with FE0F: the file without it
    expect(document.querySelector('#settings-btn img.noto-emoji').getAttribute('src')).toBe(`${BASE}emoji_u2699.svg`);
  });

  it('left alone: text symbols, <option> text, title / aria attributes, Material Symbols', () => {
    notoEmojify(document.body, { base: BASE });
    expect(document.body.textContent).toContain('round ↔ spiky'); // a text arrow
    for (const o of document.querySelectorAll('option')) expect(o.querySelector('img')).toBeNull();
    for (const ms of document.querySelectorAll('.material-symbols-outlined')) expect(ms.querySelector('img')).toBeNull();
    expect(document.querySelector('[title*="🖼"] img, [aria-label] > img[alt=""]')).toBeNull();
  });

  it('idempotent: a second pass swaps nothing more', () => {
    const first = notoEmojify(document.body, { base: BASE });
    const html = document.body.innerHTML;
    expect(first).toBeGreaterThan(0);
    expect(notoEmojify(document.body, { base: BASE })).toBe(0);
    expect(document.body.innerHTML).toBe(html);
  });
});

describe('a picture that does not load falls back to the plain character', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('onerror: the img becomes its emoji again, and that URL is not tried again', () => {
    document.body.innerHTML = '<button id="b">🗿 MESH SETTINGS</button>';
    const b = document.getElementById('b');
    notoEmojify(b, { base: 'https://broken.example/x/' });
    const img = b.querySelector('img.noto-emoji');
    expect(img).not.toBeNull();
    img.dispatchEvent(new Event('error'));
    expect(b.querySelector('img')).toBeNull();
    expect(b.textContent).toBe('🗿 MESH SETTINGS');
    expect(notoEmojify(b, { base: 'https://broken.example/x/' })).toBe(0); // failed once: stays the character
  });

  it('a copy made by innerHTML (the picker chip copies its tile) falls back too', () => {
    document.body.innerHTML = '<div id="tile">🧩</div><div id="chip"></div>';
    notoEmojify(document.getElementById('tile'), { base: 'https://broken2.example/' });
    const chip = document.getElementById('chip');
    chip.innerHTML = document.getElementById('tile').innerHTML; // as main/icon-select.js refresh() does
    const copy = chip.querySelector('img.noto-emoji');
    copy.dispatchEvent(new Event('error')); // no handler of its own: the document listener catches it
    expect(chip.querySelector('img')).toBeNull();
    expect(chip.textContent).toBe('🧩');
  });
});

describe('readers of a swapped label still get the emoji', () => {
  beforeEach(() => {
    document.body.innerHTML = BODY;
    initSidebarTabs(document);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('a label with an emoji in its words reads as before (one run of words + picture)', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="lab"><label class="cad-label" for="labIn">🧱 Wall height</label><input id="labIn" type="checkbox"></div>');
    const read = () => controlsIn(document.getElementById('lab'), { includeHidden: true }).map((c) => c.label);
    const before = read();
    expect(before).toEqual(['🧱 Wall height']);
    expect(notoEmojify(document.getElementById('lab'), { base: BASE })).toBe(1);
    expect(document.querySelector('#lab label > .noto-emoji-run > img')).not.toBeNull();
    expect(read()).toEqual(before);
  });

  it('emojiText reads a picture back as its character', () => {
    const gen = document.getElementById('btnRandomSeed');
    const before = gen.textContent;
    notoEmojify(gen, { base: BASE });
    expect(gen.textContent).not.toBe(before); // the img's alt is not in textContent
    expect(emojiText(gen)).toBe(before);
    expect(emojiText(gen.querySelector('img'))).toBe('🎲');
  });

  it('the ESP board adapters label every sidebar control exactly as before the swap', () => {
    const panels = [...document.querySelectorAll('.cad-sidebar .panel')];
    for (const p of panels) { // open each, as the palette's togglePanel does
      p.querySelector(':scope > .panel-header')?.classList.remove('collapsed');
      p.querySelector(':scope > .panel-body')?.classList.remove('hidden');
    }
    const labels = () => panels.map((p, i) => sectionItems(p, `k${i}`, null).map((it) => `${it.id}=${it.label}`));
    const before = labels();
    expect(before.flat().length).toBeGreaterThan(20);
    expect(notoEmojify(document.body, { base: BASE })).toBeGreaterThan(0);
    expect(labels()).toEqual(before);
  });

  it('an emoji tool button (editor-tool-registry: a character icon) keeps its emoji as its board label', () => {
    const bar = document.createElement('div');
    document.body.appendChild(bar);
    renderToolRegistry(bar, [{ id: 'wall', buttonId: 'notoTestWall', label: 'Wall', icon: '🧱' }, { id: 'stripe', buttonId: 'notoTestStripe', label: 'Stripe', icon: '📏' }], () => {});
    // drawn as pictures by the registry itself (the config's base), yet labelled with the emoji, as with the characters
    expect([...bar.querySelectorAll('img.noto-emoji')].map((i) => i.alt)).toEqual(['🧱', '📏']);
    expect(bar.textContent).toBe('');
    expect(controlsIn(bar, { includeHidden: true }).map((c) => `${c.key}=${c.label}`)).toEqual(['notoTestWall=🧱', 'notoTestStripe=📏']);
  });

  it('the action log names a clicked emoji button as before', () => {
    const b = document.getElementById('btnStampClear'); // '🗑', no title / aria-label: its words are its text
    expect(b.getAttribute('title')).toBeNull();
    notoEmojify(document.body, { base: BASE });
    expect(b.querySelector('img.noto-emoji')).not.toBeNull();
    b.click();
    const last = actionLog().filter((e) => e.a === 'click' && e.id === 'btnStampClear').at(-1);
    expect(last.label).toBe('🗑');
  });
});

describe('report: every emoji the app shows (not a gate: every emoji has a Noto file by the computed name)', () => {
  const ROOTS = [`${APP}/bspline_gen_palette.html`, `${APP}/main`, `${APP}/core`, `${APP}/editor`, 'bspline-frame-builder/styles'];
  const files = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((n) => (n === 'esp-panel-vendor' ? [] : files(join(p, n)))) : [p]);
  it('lists them with their file names', () => {
    const found = new Map();
    for (const f of ROOTS.flatMap(files).filter((f) => /\.(html|js|css)$/.test(f))) {
      for (const e of findEmoji(readFileSync(f, 'utf8'))) {
        if (!found.has(e)) found.set(e, new Set());
        found.get(e).add(relative(APP, f).replace(/\\/g, '/'));
      }
    }
    const report = [...found].map(([e, where]) => `${e} ${notoEmojiFile(e)} ${[...where].join(', ')}`).join('\n');
    console.log(`[noto-emoji] ${found.size} emoji in the app sources:\n${report}`);
    for (const e of found.keys()) expect(notoEmojiFile(e)).toMatch(/^emoji_u[0-9a-f]{4,}(_[0-9a-f]{4,})*\.svg$/);
    for (const e of ['🧱', '📁', '🗑', '⚙️', '🎲']) expect(found.has(e)).toBe(true); // the ones Fred named
  });
});
