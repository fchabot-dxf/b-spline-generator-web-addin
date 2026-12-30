/**
 * editor/editor-emoji-burn.js -- the owner (2026-12-26): "Emoji aren't the same from platform to platform, that's fine,
 * but then allow to burn them in the file." An emoji typed as text (<text>🕊️</text>) is drawn -- and carved -- with
 * whatever emoji font the device has (Apple on the iPad, Microsoft on Windows, Google on Android), so one project looks
 * and carves differently from device to device. BURNING turns that text into fixed geometry stored in the project.
 *
 * Two TARGETS (EMOJI_BURN_TARGETS, the canvas menu's two entries -- editor-context-menu.js CONTEXT_MENU_ITEMS):
 *   pixel   'Convert to Pixel'   a Pixel (height) patch where the glyph was, through the Pixel import's own image ->
 *                                image-layer step (main/height-panel.js addImagePatch; brightness -> height by the import's
 *                                default mapping, transparent = no height)
 *   vector  'Burn in as Vector'  editor shapes in the text's layer (the crisp outline), through the Expand commit
 *                                (editor-expand-commit.js commitExpandedPaths); Expand on an emoji text runs it too
 * Two LOOKS (EMOJI_LOOKS, the entries' two-choice submenu; the last pick remembered per device, localStorage):
 *   noto    Google's Noto emoji picture, fetched from the one asset site core/noto-emoji.js names (the same on every
 *           device). Its shapes (paths / circles / ellipses / rects / polygons, their fills; a gradient read as its stops'
 *           mean colour) become the Vector; the picture rasterised becomes the Pixel.
 *   device  'As shown on this device': the glyph this device draws, on a canvas (fillText, the text's own font family, so
 *           the emoji font is the one the editor shows). The Pixel takes that picture; the Vector traces its outline with
 *           Expand's own raster trace (editor-expand-trace.js traceMaskPathD). No network: works offline.
 *
 * Each burn is TWO steps kept apart: emojiArt (the source + the fit: where the art sits = the text's box, font-size, x/y,
 * text-anchor, transform) and the target's commit. ONE undo step each (the text removed in the same step); any failure
 * (offline, a missing picture, a mixed text) leaves the text untouched and says why (core/toast.js). Nothing burns on its
 * own: a loaded board is never changed (AGENTS.md rule 3) -- only the user's pick runs this.
 */
import { findEmoji, notoEmojiSrc, NOTO_EMOJI_BASE, NOTO_EMOJI_FLAG_BASE } from '../core/noto-emoji.js';
import { P } from '../core/state.js';
import { showToast } from '../core/toast.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { greyImage } from '../core/height/import.js';
import { localAnchor, transformPoint } from './editor-coords.js';
import { multiplyMatrix } from './handle-edit.js';
import { _parseD } from './editor-expand-path.js';
import { arcToCubics } from './path-layout.js';
import { commitExpandedPaths } from './editor-expand-commit.js';
import { alphaMask, traceMaskPathD } from './editor-expand-trace.js';
import { commitEdit } from './editor-commit.js';

/** The looks, in menu order. */
export const EMOJI_LOOKS = Object.freeze([
  Object.freeze({ id: 'noto', label: 'Noto (the same on every device)' }),
  Object.freeze({ id: 'device', label: 'As shown on this device' }),
]);
/** The targets, in menu order (`icon`: the menu row's glyph; `fail`: the notice's opening when it can't be done). */
export const EMOJI_BURN_TARGETS = Object.freeze([
  Object.freeze({ id: 'pixel', label: 'Convert to Pixel', icon: '▩', fail: 'Could not convert the emoji to Pixel' }),
  Object.freeze({ id: 'vector', label: 'Burn in as Vector', icon: '🖋️', fail: 'Could not burn in the emoji as Vector' }),
]);
/** The last look picked on this device (a per-device preference, never in a project). */
export const EMOJI_LOOK_KEY = 'bspline.emojiBurn.look';
export const DEFAULT_EMOJI_LOOK = 'noto';

/**
 * Where a Noto picture sits in the text's em box (font-size F, one cell per emoji along the line): each cell `advanceEm` x F
 * wide with the square art (`sizeEm` x F) centred in it, its top `ascentEm` x F above the baseline. MEASURED 2026-12-26
 * (Chrome, Windows, 'Arial' falling back to Segoe UI Emoji, 🕊️ at 100 px): ink 1.01 em wide from 0.18 em after the anchor,
 * 0.87 em above the baseline to 0.15 em below; Noto Color Emoji's advance is 1.275 em round a 1 em picture.
 */
export const EMOJI_FIT = Object.freeze({ advanceEm: 1.2, sizeEm: 1, ascentEm: 0.86 });
/** The device glyph's canvas: its font size in px (the picture's detail; Apple's emoji bitmaps stop at 160 px). */
export const DEVICE_GLYPH_PX = 512;
/** A vector picture's raster for a Pixel (the Noto burn, and a vectorSource layer's re-raster at its new size, main/height-panel.js):
 *  `oversample` px per patch pixel -- the resample's area mean smooths it back; at most `maxPx` along its longest side, at least
 *  `minPx`. */
export const PIXEL_VECTOR_RASTER = Object.freeze({ oversample: 4, maxPx: 2048, minPx: 16 });
const PIXEL_OVERSAMPLE = PIXEL_VECTOR_RASTER.oversample;
const RASTER_MAX_PX = PIXEL_VECTOR_RASTER.maxPx;
/** The canvas size { w, h } (px) a vector picture of board size `sizeIn` = { w, h } is drawn at for a grid of `pxPerIn` px per inch
 *  (PIXEL_VECTOR_RASTER): the burn's rule (artPicture) and the re-raster's. */
export function vectorRasterSize(sizeIn, pxPerIn) {
  const big = Math.max(sizeIn.w, sizeIn.h), k = Math.min(RASTER_MAX_PX / big, pxPerIn * PIXEL_OVERSAMPLE);
  return { w: Math.max(PIXEL_VECTOR_RASTER.minPx, Math.round(sizeIn.w * k)), h: Math.max(PIXEL_VECTOR_RASTER.minPx, Math.round(sizeIn.h * k)) };
}

// ── the remembered look ─────────────────────────────────────────────────────────────────────────────────────────────
export function lastEmojiLook() {
  try {
    const v = localStorage.getItem(EMOJI_LOOK_KEY);
    return EMOJI_LOOKS.some((l) => l.id === v) ? v : DEFAULT_EMOJI_LOOK;
  } catch (_) { return DEFAULT_EMOJI_LOOK; }
}
export function rememberEmojiLook(id) {
  if (!EMOJI_LOOKS.some((l) => l.id === id)) return;
  try { localStorage.setItem(EMOJI_LOOK_KEY, id); } catch (_) { /* private mode: the pick just isn't kept */ }
}

// ── what the text holds ─────────────────────────────────────────────────────────────────────────────────────────────
/** A <text>'s content (its line tspans, the editing caret left out): { text, lines, emoji: [...sequences], other: the
 *  characters that are not emoji, spaces dropped }. */
export function emojiContent(el) {
  const node = el && el.node;
  if (!node) return { text: '', lines: 0, emoji: [], other: '' };
  const tspans = Array.from(node.querySelectorAll ? node.querySelectorAll('tspan') : []).filter((t) => !(t.classList && t.classList.contains('editor-caret')));
  const lineTexts = tspans.length ? tspans.map((t) => t.textContent || '') : [node.textContent || ''];
  const lines = lineTexts.filter((t) => t.trim()).length;
  const text = lineTexts.join('');
  const emoji = findEmoji(text);
  let other = text;
  for (const e of emoji) other = other.replace(e, '');
  return { text, lines, emoji, other: other.replace(/[\s\uFE0F\u200D]/gu, '') };
}
/** Does the canvas menu offer the burn on `el`? A text holding at least one emoji. */
export function isEmojiText(el) {
  return !!el && el.type === 'text' && emojiContent(el).emoji.length > 0;
}
/** The reason `el` can't be burned, or null (it can): only a one-line text of emoji alone. */
function refusal(c) {
  if (!c.emoji.length) return 'This text holds no emoji.';
  if (c.other) return 'Burn in works on a text of emoji only: put the words in a text of their own first.';
  if (c.lines > 1) return 'Burn in works on one line of emoji: split the lines into their own texts first.';
  return null;
}

// ── the fit: the text's box ─────────────────────────────────────────────────────────────────────────────────────────
const IDENTITY = Object.freeze({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
const textMatrix = (el) => { try { return (el.matrix && el.matrix()) || IDENTITY; } catch (_) { return IDENTITY; } };
const fontSizeOf = (el) => parseFloat(el.attr('font-size')) || 3;

/** The Noto cells of a text holding `n` emoji, in its LOCAL frame (before its transform): [{ x, y, size }] (EMOJI_FIT). */
export function notoCells(el, n) {
  const F = fontSizeOf(el);
  const { x, y } = localAnchor(el);
  const adv = EMOJI_FIT.advanceEm * F, size = EMOJI_FIT.sizeEm * F;
  const anchor = el.attr('text-anchor') || 'start';
  const left = anchor === 'middle' ? x - (n * adv) / 2 : anchor === 'end' ? x - n * adv : x;
  // a legacy text placed by its top (dominant-baseline hanging): y is the top already
  const top = el.attr('dominant-baseline') === 'hanging' ? y : y - EMOJI_FIT.ascentEm * F;
  return Array.from({ length: n }, (_, i) => ({ x: left + i * adv + (adv - size) / 2, y: top, size }));
}
const cellsBox = (cells) => {
  const x0 = Math.min(...cells.map((c) => c.x)), y0 = Math.min(...cells.map((c) => c.y));
  const x1 = Math.max(...cells.map((c) => c.x + c.size)), y1 = Math.max(...cells.map((c) => c.y + c.size));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** A LOCAL box under the text's matrix `m`, as a Pixel patch's placement on the board (core/height/layer.js: inches from
 *  the board centre, +Y up, rotation counter-clockwise; the editor draws a patch at translate(W/2 + x, H/2 - y)
 *  rotate(-rotation), main/height-panel.js syncHeightOverlay). */
export function boxPlacement(box, m, board = { widthIn: P.widthIn, heightIn: P.heightIn }) {
  const c = transformPoint(m, { x: box.x + box.w / 2, y: box.y + box.h / 2 });
  const sx = Math.hypot(m.a, m.b), sy = Math.hypot(m.c, m.d);
  const rot = -(Math.atan2(m.b, m.a) * 180) / Math.PI;
  return { position: { x: c.x - board.widthIn / 2, y: board.heightIn / 2 - c.y }, rotation: rot || 0, sizeIn: { w: box.w * sx, h: box.h * sy } };
}

// ── the sources ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The browser's pieces (a test passes stand-ins with the same shapes). */
export const EMOJI_BURN_DEPS = Object.freeze({
  fetch: (...a) => globalThis.fetch(...a),
  paintSvgCells,
  paintRasterUrl,
  paintDeviceGlyphs,
  heightPanel: () => import('../main/height-panel.js'),
  base: NOTO_EMOJI_BASE,
  flagBase: NOTO_EMOJI_FLAG_BASE,
});

/** Each emoji's Noto picture (its SVG text). Throws when one can't be had (offline, a name the site lacks). */
async function fetchNoto(emoji, deps) {
  const out = [];
  for (const seq of emoji) {
    const url = notoEmojiSrc(seq, deps.base, deps.flagBase);
    if (!url) throw new Error('the Noto pictures are switched off');
    let res;
    try { res = await deps.fetch(url); } catch (_) { throw new Error(`no network to fetch the Noto ${seq}`); }
    if (!res || !res.ok) throw new Error(`the Noto ${seq} picture is missing (${res ? res.status : 'no answer'})`);
    out.push({ seq, url, svg: await res.text() });
  }
  return out;
}

/**
 * THE source + fit step, shared by both targets: the art and where it sits, in the text's LOCAL frame, plus the text's
 * matrix. noto: { look, emoji, cells: [{ seq, svg, x, y, size }], box, m }; device: { look, emoji, raster: { width, height,
 * rgba }, box, m } (the raster covers `box`). Throws (with the reason) when the art can't be had.
 */
export async function emojiArt(el, look, deps = EMOJI_BURN_DEPS) {
  const c = emojiContent(el);
  const why = refusal(c);
  if (why) throw new Error(why);
  const m = textMatrix(el);
  if (look === 'device') {
    const { x, y } = localAnchor(el);
    // the text's own font-family attribute: its ONLY font source in the editor (editor-text-session.js T42), so the canvas
    // falls back to the same emoji font the editor shows
    const family = el.attr('font-family') || (typeof getComputedStyle === 'function' && el.node && getComputedStyle(el.node).fontFamily) || 'sans-serif';
    const g = await deps.paintDeviceGlyphs({
      text: c.emoji.join(''), family, fontSize: fontSizeOf(el), anchor: el.attr('text-anchor') || 'start',
      hanging: el.attr('dominant-baseline') === 'hanging', px: DEVICE_GLYPH_PX,
    });
    if (!g || !g.width || !g.height) throw new Error('this device drew nothing for the emoji');
    return { look, emoji: c.emoji, raster: g, box: { x: x + g.box.x, y: y + g.box.y, w: g.box.w, h: g.box.h }, m };
  }
  const pics = await fetchNoto(c.emoji, deps);
  const cells = notoCells(el, pics.length).map((cell, i) => ({ ...cell, ...pics[i] }));
  return { look: 'noto', emoji: c.emoji, cells, box: cellsBox(cells), m };
}

// ── the browser painters (the device's glyph, a Noto picture) ───────────────────────────────────────────────────────
/** The device's own glyphs on a canvas: `text` in `family` at `px` px, aligned like the text (anchor / hanging), white
 *  where the font has no colour of its own. { width, height, rgba, box: { x, y, w, h } in the text's units, from its anchor }. */
export async function paintDeviceGlyphs({ text, family, fontSize, anchor, hanging, px, weight = null }) {
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas to draw the emoji on');
  const font = `${weight && weight !== 'normal' ? `${weight} ` : ''}${px}px ${family}`; // `weight`: the Pixel Text's (absent / normal = the font as before)
  const align = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
  const setUp = () => { ctx.font = font; ctx.textAlign = align; ctx.textBaseline = hanging ? 'hanging' : 'alphabetic'; ctx.fillStyle = '#ffffff'; };
  setUp();
  const tm = ctx.measureText(text);
  const pad = 2;
  const L = Math.ceil(tm.actualBoundingBoxLeft) + pad, R = Math.ceil(tm.actualBoundingBoxRight) + pad;
  const A = Math.ceil(tm.actualBoundingBoxAscent) + pad, D = Math.ceil(tm.actualBoundingBoxDescent) + pad;
  if (L + R <= 2 * pad || A + D <= 2 * pad) return null;
  c.width = L + R; c.height = A + D; // resets the context
  ctx = c.getContext('2d', { willReadFrequently: true });
  setUp();
  ctx.fillText(text, L, A);
  const k = fontSize / px; // text units per canvas px
  return { width: c.width, height: c.height, rgba: ctx.getImageData(0, 0, c.width, c.height).data, box: { x: -L * k, y: -A * k, w: c.width * k, h: c.height * k } };
}

/** The Noto pictures drawn on one transparent canvas `width` x `height` px covering `box`, each in its cell. */
export async function paintSvgCells(cells, box, width, height) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas to draw the emoji on');
  const kx = width / box.w, ky = height / box.h;
  for (const cell of cells) {
    // a cell is square (`size`, a Noto emoji) or `w` x `h` (a vectorSource picture of any aspect)
    const w = Math.max(1, Math.round((Number.isFinite(cell.w) ? cell.w : cell.size) * kx)), h = Math.max(1, Math.round((Number.isFinite(cell.h) ? cell.h : cell.size) * ky));
    const doc = new DOMParser().parseFromString(cell.svg, 'image/svg+xml');
    const root = doc.documentElement;
    root.setAttribute('width', String(w)); root.setAttribute('height', String(h));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      ctx.drawImage(img, Math.round((cell.x - box.x) * kx), Math.round((cell.y - box.y) * ky), w, h);
    } finally { URL.revokeObjectURL(url); }
  }
  return { width, height, rgba: ctx.getImageData(0, 0, width, height).data };
}

/** A raster picture (PNG / JPG at `url`, served with CORS) drawn whole, its aspect kept, centred on a transparent `px` x `px` canvas;
 *  `fit: 'picture'`: on a canvas of the picture's own aspect instead (its longest side `px`: a photo's layer has no bars). */
export async function paintRasterUrl(url, px, { fit = 'square' } = {}) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const k = Math.min(px / (img.naturalWidth || px), px / (img.naturalHeight || px));
  const w = Math.max(1, Math.round((img.naturalWidth || px) * k)), h = Math.max(1, Math.round((img.naturalHeight || px) * k));
  const cw = fit === 'picture' ? w : px, ch = fit === 'picture' ? h : px;
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas to draw the picture on');
  ctx.drawImage(img, Math.round((cw - w) / 2), Math.round((ch - h) / 2), w, h);
  return { width: cw, height: ch, rgba: ctx.getImageData(0, 0, cw, ch).data };
}

/** An RGBA picture over black (each colour x its alpha): transparent reads as black, so as no height. */
export function overBlack(img) {
  const src = img.rgba, rgba = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    rgba[i] = src[i] * a; rgba[i + 1] = src[i + 1] * a; rgba[i + 2] = src[i + 2] * a; rgba[i + 3] = 255;
  }
  return { width: img.width, height: img.height, rgba };
}

// ── a Noto picture's shapes ─────────────────────────────────────────────────────────────────────────────────────────
const SKIP_TAGS = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'lineargradient', 'radialgradient', 'style', 'title', 'desc', 'metadata', 'filter', 'marker']);
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

/** An SVG transform attribute as a matrix. */
export function parseTransform(str) {
  let m = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t;
  while ((t = re.exec(String(str || '')))) {
    const v = t[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    let n;
    if (t[1] === 'matrix') n = { a: v[0], b: v[1], c: v[2], d: v[3], e: v[4], f: v[5] };
    else if (t[1] === 'translate') n = { a: 1, b: 0, c: 0, d: 1, e: v[0] || 0, f: v[1] || 0 };
    else if (t[1] === 'scale') n = { a: v[0], b: 0, c: 0, d: v.length > 1 ? v[1] : v[0], e: 0, f: 0 };
    else if (t[1] === 'rotate') {
      const r = ((v[0] || 0) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), cx = v[1] || 0, cy = v[2] || 0;
      n = { a: cs, b: sn, c: -sn, d: cs, e: cx - cs * cx + sn * cy, f: cy - sn * cx - cs * cy };
    } else if (t[1] === 'skewX') n = { a: 1, b: 0, c: Math.tan(((v[0] || 0) * Math.PI) / 180), d: 1, e: 0, f: 0 };
    else n = { a: 1, b: Math.tan(((v[0] || 0) * Math.PI) / 180), c: 0, d: 1, e: 0, f: 0 };
    m = multiplyMatrix(m, n);
  }
  return m;
}

/** A shape element's outline as path data in its own frame, or null (not a filled shape). */
function shapeD(node) {
  const g = (k) => num(node.getAttribute(k));
  const tag = node.tagName.toLowerCase();
  if (tag === 'path') return node.getAttribute('d');
  if (tag === 'circle' || tag === 'ellipse') {
    const cx = g('cx'), cy = g('cy'), rx = tag === 'circle' ? g('r') : g('rx'), ry = tag === 'circle' ? g('r') : g('ry');
    if (!(rx > 0 && ry > 0)) return null;
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
  }
  if (tag === 'rect') {
    const x = g('x'), y = g('y'), w = g('width'), h = g('height');
    if (!(w > 0 && h > 0)) return null;
    let rx = num(node.getAttribute('rx'), NaN), ry = num(node.getAttribute('ry'), NaN);
    if (!Number.isFinite(rx)) rx = Number.isFinite(ry) ? ry : 0;
    if (!Number.isFinite(ry)) ry = rx;
    rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
    if (!(rx > 0 && ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}`
      + `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const p = String(node.getAttribute('points') || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length < 6) return null;
    let d = `M${p[0]} ${p[1]}`;
    for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
    return `${d}Z`; // a fill closes an open polyline too
  }
  return null;
}

/** The `<style>` block's simple class rules ('.st0{fill:#FFF}'): class -> { prop: value }. */
function classRules(doc) {
  const rules = {};
  for (const st of doc.getElementsByTagName('style')) {
    const re = /([^{}]+)\{([^}]*)\}/g;
    let r;
    while ((r = re.exec(st.textContent || ''))) {
      const props = declarations(r[2]);
      for (const sel of r[1].split(',')) { const s = sel.trim(); if (s.startsWith('.')) rules[s.slice(1)] = { ...(rules[s.slice(1)] || {}), ...props }; }
    }
  }
  return rules;
}
function declarations(css) {
  const out = {};
  for (const part of String(css || '').split(';')) { const i = part.indexOf(':'); if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
  return out;
}
/** One presentation property of `node`: its style attribute, then its classes' rules, then the attribute (null = unset). */
function propOf(node, prop, rules) {
  const st = declarations(node.getAttribute('style'));
  if (st[prop] != null) return st[prop];
  for (const cls of String(node.getAttribute('class') || '').split(/\s+/)) if (cls && rules[cls] && rules[cls][prop] != null) return rules[cls][prop];
  const a = node.getAttribute(prop);
  return a == null ? null : a.trim();
}

const hex2 = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
/** A colour string as [r, g, b] (#rgb, #rrggbb, rgb(...)), or null. */
function rgbOf(s) {
  const v = String(s || '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return m[1].split('').map((h) => parseInt(h + h, 16));
  m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgb\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(v);
  if (m) return [m[1], m[2], m[3]].map(Number);
  return null;
}
/** A gradient (by id) flattened to one solid fill: its stops' mean colour (following href for the stops). */
function gradientFill(doc, id, rules, depth = 0) {
  const grad = doc.getElementById(id);
  if (!grad || depth > 4) return '#808080';
  const stops = Array.from(grad.getElementsByTagName('stop'));
  if (!stops.length) {
    const ref = grad.getAttribute('href') || grad.getAttribute('xlink:href') || grad.getAttributeNS?.('http://www.w3.org/1999/xlink', 'href');
    return ref && ref.startsWith('#') ? gradientFill(doc, ref.slice(1), rules, depth + 1) : '#808080';
  }
  const cols = stops.map((s) => rgbOf(propOf(s, 'stop-color', rules) || '#000000')).filter(Boolean);
  if (!cols.length) return '#808080';
  const mean = [0, 1, 2].map((k) => cols.reduce((t, c) => t + c[k], 0) / cols.length);
  return `#${mean.map(hex2).join('')}`;
}

/**
 * A Noto SVG's filled shapes, in its own viewBox frame: { viewBox: { x, y, w, h }, shapes: [{ d, fill, matrix }] } in
 * paint order. `fill`: the shape's solid colour (a gradient as its stops' mean); a shape with no fill (fill none, opacity 0,
 * display none) is left out.
 */
export function notoShapes(svgText) {
  const doc = new DOMParser().parseFromString(String(svgText || ''), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') throw new Error('the Noto picture could not be read');
  const vb = String(root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const viewBox = vb.length === 4 && vb.every(Number.isFinite) ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : { x: 0, y: 0, w: num(root.getAttribute('width'), 128), h: num(root.getAttribute('height'), 128) };
  const rules = classRules(doc);
  const shapes = [];
  const walk = (node, m, inherited) => {
    for (const child of Array.from(node.children || [])) {
      const tag = child.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) continue;
      if (propOf(child, 'display', rules) === 'none' || propOf(child, 'visibility', rules) === 'hidden') continue;
      if (num(propOf(child, 'opacity', rules), 1) <= 0) continue;
      const cm = child.getAttribute('transform') ? multiplyMatrix(m, parseTransform(child.getAttribute('transform'))) : m;
      const own = propOf(child, 'fill', rules);
      const fill = own == null || own === 'inherit' ? inherited : own;
      if (tag === 'g' || tag === 'svg' || tag === 'a') { walk(child, cm, fill); continue; }
      const d = shapeD(child);
      if (!d || fill === 'none' || num(propOf(child, 'fill-opacity', rules), 1) <= 0) continue;
      const url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(fill);
      shapes.push({ d, fill: url ? gradientFill(doc, url[1], rules) : fill, matrix: cm });
    }
  };
  walk(root, IDENTITY, '#000000'); // SVG's initial fill is black
  return { viewBox, shapes };
}

const fmt = (n) => String(Math.round(n * 1e4) / 1e4);
/** Path data `d` with matrix `m` baked into every point (arcs as cubics first: a turned / stretched arc is no `A`). Only
 *  absolute M / L / C / Z come out. */
export function bakePathD(d, m) {
  const pt = (x, y) => { const p = transformPoint(m, { x, y }); return `${fmt(p.x)} ${fmt(p.y)}`; };
  const out = [];
  for (const sub of _parseD(d)) {
    if (!sub.segs.length) continue; // a lone moveto draws nothing
    out.push(`M${pt(sub.start.x, sub.start.y)}`);
    let cur = sub.start;
    for (const s of sub.segs) {
      if (s.cmd === 'L') out.push(`L${pt(s.x, s.y)}`);
      else if (s.cmd === 'C') out.push(`C${pt(s.x1, s.y1)} ${pt(s.x2, s.y2)} ${pt(s.x, s.y)}`);
      else if (s.cmd === 'A') {
        for (const c of arcToCubics(cur, ['A', s.rx, s.ry, s.rot, s.largeArc, s.sweep, s.x, s.y])) {
          out.push(c[0] === 'C' ? `C${pt(c[1], c[2])} ${pt(c[3], c[4])} ${pt(c[5], c[6])}` : `L${pt(c[1], c[2])}`);
        }
      }
      cur = { x: s.x, y: s.y };
    }
    if (sub.closed) out.push('Z');
  }
  return out.join('');
}

/** The Noto art as editor paths in the board's frame: [{ d, fill, fillRule }] in paint order. */
export function notoArtPaths(art) {
  const items = [];
  for (const cell of art.cells) {
    const { viewBox: vb, shapes } = notoShapes(cell.svg);
    // the viewBox onto the cell, then the text's own transform
    const toCell = { a: cell.size / vb.w, b: 0, c: 0, d: cell.size / vb.h, e: cell.x - (vb.x * cell.size) / vb.w, f: cell.y - (vb.y * cell.size) / vb.h };
    const toBoard = multiplyMatrix(art.m, toCell);
    for (const s of shapes) {
      const d = bakePathD(s.d, multiplyMatrix(toBoard, s.matrix));
      if (d) items.push({ d, fill: s.fill, fillRule: 'nonzero' });
    }
  }
  return items;
}

// ── the targets ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The art as one picture covering its box (row 0 = the top), over black: Noto rasterised, the device's glyph as drawn. */
async function artPicture(art, deps) {
  if (art.raster) return overBlack(art.raster);
  const place = boxPlacement(art.box, art.m);
  const k = Math.min(RASTER_MAX_PX / Math.max(art.box.w, art.box.h), (Math.max(place.sizeIn.w, place.sizeIn.h) / Math.max(art.box.w, art.box.h)) * 100 * PIXEL_OVERSAMPLE); // (vectorRasterSize, in the art's own units)
  const w = Math.max(16, Math.round(art.box.w * k)), h = Math.max(16, Math.round(art.box.h * k));
  return overBlack(await deps.paintSvgCells(art.cells, art.box, w, h));
}

const lookName = (art) => (art.look === 'device' ? 'this device' : 'Noto');

/** A Noto art's pictures as a layer's vectorSource (core/height/layer.js PIXEL_LAYER_PLACE_DEFAULTS): each by its asset URL (a
 *  stable public file: the project keeps only the reference), its cell as fractions of the art's box. The device look has none
 *  (a device glyph can't be fetched again: its baked raster is its source). */
export function notoVectorSource(art) {
  if (!art || !art.cells || !art.cells.length || !art.cells.every((c) => c.url)) return null;
  const b = art.box;
  return { kind: 'svg-url', cells: art.cells.map((c) => ({ url: c.url, x: (c.x - b.x) / b.w, y: (c.y - b.y) / b.h, w: c.size / b.w, h: c.size / b.h })) };
}

/** A layer's vectorSource as cells (fractions of its picture box), each with its markup (fetched once per URL this session). */
const _svgTexts = new Map();
async function vectorCells(vs, deps) {
  const list = Array.isArray(vs.cells) && vs.cells.length ? vs.cells : [{ url: vs.url, svg: vs.svg, x: 0, y: 0, w: 1, h: 1 }];
  const out = [];
  for (const c of list) {
    let svg = typeof c.svg === 'string' ? c.svg : null;
    if (!svg && c.url) {
      if (!_svgTexts.has(c.url)) {
        let res;
        try { res = await deps.fetch(c.url); } catch (_) { throw new Error('no network to fetch the picture again'); }
        if (!res || !res.ok) throw new Error(`the picture is missing (${res ? res.status : 'no answer'})`);
        _svgTexts.set(c.url, await res.text());
      }
      svg = _svgTexts.get(c.url);
    }
    if (!svg) throw new Error('the layer\'s picture has no source');
    out.push({ svg, x: c.x || 0, y: c.y || 0, w: Number.isFinite(c.w) ? c.w : 1, h: Number.isFinite(c.h) ? c.h : 1 });
  }
  return out;
}
/** A layer's vectorSource drawn `width` x `height` px, as the grey picture a Pixel layer takes (row 0 = the top; the burn's own
 *  steps: paintSvgCells, overBlack, greyImage). The re-raster of a scaled / turned layer (main/height-panel.js). */
export async function paintVectorSource(vs, width, height, deps = EMOJI_BURN_DEPS) {
  const cells = await vectorCells(vs, deps);
  return greyImage(overBlack(await deps.paintSvgCells(cells, { x: 0, y: 0, w: 1, h: 1 }, width, height)));
}

/** Pixel: the picture -> grey (the import's own rule) -> a new patch at the text's box; the text removed in the same step. */
async function burnToPixel(editor, el, art, deps) {
  const img = greyImage(await artPicture(art, deps));
  const hp = await deps.heightPanel();
  const place = boxPlacement(art.box, art.m);
  const vectorSource = notoVectorSource(art); // Noto: re-rasterised sharp at a new size (the layer box, height-panel.js)
  const rec = await hp.addImagePatch(`${art.emoji.join('')} (${lookName(art)})`, img, place, {
    ...(vectorSource ? { vectorSource } : {}),
    beforeCommit: () => {
      try { el.remove(); } catch (_) { /* gone already */ }
      try { if (typeof editor._deselect === 'function') editor._deselect(); } catch (_) { /* nothing selected */ }
    },
  });
  return { ok: true, target: 'pixel', patch: rec };
}

/** Vector: Noto's shapes with their fills, or the device glyph's traced outline in the text's colour; ONE step. */
async function burnToVector(editor, el, art) {
  let items;
  if (art.raster) {
    const mask = alphaMask(art.raster.rgba, art.raster.width, art.raster.height);
    const local = traceMaskPathD(editor, mask, art.raster.width, art.raster.height, art.box);
    if (!local) throw new Error('the glyph traced to nothing');
    items = [{ d: bakePathD(local, art.m), fill: el.attr('fill') || '#000000' }];
  } else items = notoArtPaths(art);
  if (!items.length) throw new Error('the picture holds no filled shape');
  const made = commitExpandedPaths(editor, el, items, { commit: false, isText: true, snapshot: false });
  if (!made) throw new Error('the shapes could not be added');
  commitEdit(editor);
  return { ok: true, target: 'vector', paths: made };
}

const TARGET_RUN = Object.freeze({ pixel: burnToPixel, vector: burnToVector });

// ── the icon library (Fred 2026-12-29, main/icon-library-sheet.js): a picked icon -> Pixel, as 'Convert to Pixel' does ─────────
/** A picked icon's placed size (the advisor 2026-12-29: "centred, about 1 in"): the square picture's side, in board inches. */
export const LIBRARY_ICON_IN = 1;
/**
 * A library icon (`url`: its SVG on the asset site, or an online drawing's / photo's SVG / PNG / JPG -- `raster` true for a PNG / JPG; `name`:
 * the layer's name) onto the board through the SAME steps as an emoji's
 * 'Convert to Pixel' (Noto look): the SVG rasterised on a canvas (paintSvgCells: no device font, so it looks the same on every
 * device), over black (transparent = no height), the import's grey (core/height/import.js greyImage: the mean of R, G and B), then
 * main/height-panel.js addImagePatch -- INTO the selected Pixel feature as a new layer, or a new feature left selected. Square,
 * `sizeIn` a side (a raster: its own aspect, the longest side `sizeIn`), centred on board point `at` (inches from the centre, +Y up). ONE undo step. Resolves { ok: true, patch } or
 * { ok: false, reason } (a notice says why; nothing is added). `source` ({ library, id, url, name }): stored on the new layer as
 * `iconSource`; an SVG icon also keeps `vectorSource` { kind: 'svg-url', url } so the layer box re-bakes it sharp (batch-1229c merge).
 */
export async function burnLibraryIcon({ url, name, source = null, raster = false }, { at = { x: 0, y: 0 }, sizeIn = LIBRARY_ICON_IN, deps = EMOJI_BURN_DEPS } = {}) {
  try {
    return await withLoadingStage('iconLibrary', async () => {
      if (!url) throw new Error('this icon has no picture');
      const px = Math.max(16, Math.min(RASTER_MAX_PX, Math.round(sizeIn * 100 * PIXEL_OVERSAMPLE)));
      let pic;
      if (raster) { // a photo / PNG / JPG (online): drawn whole at its own aspect, then resampled onto the Pixel grid like any picture
        try { pic = await deps.paintRasterUrl(url, px, { fit: 'picture' }); } catch (_) { throw new Error('the picture could not load'); }
      } else {
        let res;
        try { res = await deps.fetch(url); } catch (_) { throw new Error('no connection to fetch the picture'); }
        if (!res || !res.ok) throw new Error(`the picture is missing (${res ? res.status : 'no answer'})`);
        const svg = await res.text();
        pic = await deps.paintSvgCells([{ svg, x: 0, y: 0, size: 1 }], { x: 0, y: 0, w: 1, h: 1 }, px, px);
      }
      const img = greyImage(overBlack(pic));
      const hp = await deps.heightPanel();
      // the layer box: square for an SVG icon; a raster's own aspect, its longest side `sizeIn` (a photo has no bars)
      const long = Math.max(pic.width, pic.height) || 1;
      const box = raster ? { w: sizeIn * (pic.width / long), h: sizeIn * (pic.height / long) } : { w: sizeIn, h: sizeIn };
      const place = { position: { x: at.x, y: at.y }, rotation: 0, sizeIn: box };
      // iconSource = where it came from + its credit; vectorSource = how to redraw it sharp (an SVG only; a PNG resamples)
      const patch = await hp.addImagePatch(name || 'Icon', img, place, { what: 'icon', ...(source ? { iconSource: source } : {}),
        ...(raster ? {} : { vectorSource: { kind: 'svg-url', url } }) });
      if (!patch) throw new Error('the Pixel feature changed meanwhile');
      return { ok: true, patch };
    });
  } catch (e) {
    const reason = (e && e.message) || String(e);
    showToast(`Could not add the icon: ${reason}`, 'warn');
    return { ok: false, reason };
  }
}

/**
 * Burn the emoji text `el`: `target` 'pixel' | 'vector', `look` 'noto' | 'device' (the remembered pick when absent; a given
 * look is remembered). Resolves { ok: true, target, ... } or { ok: false, reason } -- on failure the text is untouched and the
 * reason shows as a toast.
 */
export async function burnEmojiText(editor, el, { target = 'vector', look = null, deps = EMOJI_BURN_DEPS } = {}) {
  const run = TARGET_RUN[target];
  if (!run || !editor || !el) return { ok: false, reason: 'nothing to burn' };
  if (look) rememberEmojiLook(look); else look = lastEmojiLook();
  try {
    return await withLoadingStage('emojiBurn', async () => {
      const art = await emojiArt(el, look, deps);
      if (el.node && el.node.isConnected === false) throw new Error('the text was removed meanwhile');
      return run(editor, el, art, deps);
    });
  } catch (e) {
    const reason = (e && e.message) || String(e);
    showToast(`${EMOJI_BURN_TARGETS.find((t) => t.id === target).fail}: ${reason}`, 'warn');
    return { ok: false, reason };
  }
}
