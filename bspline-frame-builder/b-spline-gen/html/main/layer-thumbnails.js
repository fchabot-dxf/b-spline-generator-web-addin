/**
 * main/layer-thumbnails.js -- a LAYER's thumbnail for the layer list's Previews style (owner 2026-12-24: "these should be
 * either thumbnails or nothing"; "for lattice and brick can we also use thumbnails?"): a picture of the layer's OWN content,
 * in its own colours, or nothing (null) when it has none / cannot be previewed. Read by main/layer-stack.js LAYER_CHIPS.
 *
 *   drawingThumbnail(editor, layerIds, opts)  a drawing layer (Vector, a Lattice kind, a brick element layer): the 2D
 *       editor's own elements of that layer (the canvas's drawing, cloned), fitted by a viewBox. Cached per layer and
 *       reused until that layer's elements change (a MutationObserver on the editor's sketch layer marks the layer), so a
 *       list refresh does no work for an unchanged layer -- a board of many bricks clones them once.
 *   pixelThumbnail(layers, onReady)  a Pixel paint / image layer: its stored raster reduced to a small picture (paint: the
 *       painted area, darker = higher, blue = carved below the surface; image: its grey picture). Cached per raster hash;
 *       a raster not decoded yet is decoded once, aside from the painter's own cache, then onReady() redraws the list.
 *  A FEATURE's picture (owner 2026-12-24: "the preview of the whole feature should be additive of all") is the same call
 *  given several layers, bottom first: their pictures stacked into one (a drawing: every layer's elements in one svg, fitted
 *  over all of them; a raster: the layers' small pictures laid over each other), cached under its own key (opts.key) and
 *  rebuilt only when one of those layers changes or the set of layers does.
 * Nothing here changes the board: display only.
 */
import { decodedRaster, decodeRaster } from '../core/height/raster.js';

const NS = 'http://www.w3.org/2000/svg';
/** The classes the editor puts on its elements for its own display state (layers.js _applyLayerClasses, the selection,
 *  the hover): dropped from a thumbnail's copy, which shows the content itself. */
const STATE_CLASSES = Object.freeze(['inactive-layer', 'layer-hidden', 'layer-no-color', 'layer-locked', 'svg-selected', 'svg-hover']);
/** A thumbnail's edge room, a share of its larger side (a stroke on the box's edge stays whole). */
const PAD = 0.06;
/** The thumbnail's side on screen (CSS px: the Previews slot, styles/editor.css --ls-thumb) and the thinnest line it draws
 *  there: a stroke thinner than that once fitted is drawn that wide (its own width otherwise). */
export const THUMB_PX = 40;
export const THUMB_MIN_STROKE_PX = 1.5;
/** Past this many shapes a drawing thumbnail is kept as a PICTURE (an <img> of its svg, painted once) instead of a live svg
 *  in the list: a brick wall of thousands of shapes made every list refresh ~4x slower live (MEASURED, the layer chips
 *  probe, 2026-12-24). Its colours are the shapes' own attributes / inline styles, which the picture keeps. */
export const THUMB_PICTURE_OVER = 600;

// ── the drawing thumbnails ───────────────────────────────────────────────────────────────────────────────────────────
const _drawings = new Map(); // cache key (a layer id; a feature's opts.key) -> { rev, el, minStroke, base? }  (el: the thumbnail svg, or null = nothing to show; base: the layer picture a one-layer feature's el copies)
const _revs = new Map(); // layer id -> its elements' revision (bumped by the observer)
let _observed = null; // the sketch layer node the observer watches
let _observer = null;
let _measure = null; // an off-screen, laid-out svg the copies are measured in (getBBox needs a rendered element)

const layerOfNode = (n, root) => {
  let top = n;
  while (top && top.parentNode !== root) top = top.parentNode;
  return top && top.getAttribute ? (top.getAttribute('data-layer') ?? '0') : null;
};
function bump(id) { if (id != null) _revs.set(String(id), (_revs.get(String(id)) || 0) + 1); }
function onMutations(records, root) {
  for (const r of records) {
    if (r.type === 'attributes' && r.attributeName === 'class') continue; // display state only (STATE_CLASSES)
    if (r.type === 'childList' && r.target === root) {
      for (const n of [...r.addedNodes, ...r.removedNodes]) if (n.getAttribute) bump(n.getAttribute('data-layer') ?? '0');
      continue;
    }
    bump(layerOfNode(r.target, root));
    if (r.type === 'attributes' && r.attributeName === 'data-layer' && r.target.parentNode === root) bump(r.oldValue ?? '0'); // moved off a layer
  }
}
/** Watch `root` (the editor's sketch layer): a new board / a reopened editor replaces it, then every layer reads anew. */
function watch(root) {
  if (_observed === root) { if (_observer) onMutations(_observer.takeRecords(), root); return; }
  if (_observer) _observer.disconnect();
  _observed = root;
  for (const d of _drawings.values()) if (!d.base) freeThumb(d.el);
  _drawings.clear();
  _revs.clear();
  if (typeof MutationObserver === 'undefined') { _observer = null; return; }
  _observer = new MutationObserver((recs) => onMutations(recs, root));
  _observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true });
}
/** `node` (laid out in the measuring svg) fitted at `scale` px per unit: each stroke thinner than THUMB_MIN_STROKE_PX on
 *  screen gets that width (an inline style on the copy; the canvas's own element is never touched). */
function thickenThin(node, scale) {
  if (typeof getComputedStyle !== 'function' || !(scale > 0)) return;
  const min = THUMB_MIN_STROKE_PX / scale;
  for (const e of node.querySelectorAll('path, line, polyline, polygon, rect, circle, ellipse, text')) {
    const cs = getComputedStyle(e);
    if (!cs || cs.stroke === 'none' || !cs.stroke) continue;
    const w = parseFloat(cs.strokeWidth);
    if (!(w >= min)) e.style.strokeWidth = `${+min.toFixed(4)}`;
  }
}
function measureBox(node, fit = null) {
  if (typeof node.getBBox !== 'function' || typeof document === 'undefined') return null;
  if (!_measure || !_measure.isConnected) {
    _measure = document.createElementNS(NS, 'svg');
    _measure.setAttribute('aria-hidden', 'true');
    _measure.setAttribute('style', 'position:absolute; left:-10000px; top:0; width:10px; height:10px; overflow:hidden; visibility:hidden; pointer-events:none;');
    document.body.appendChild(_measure);
  }
  _measure.appendChild(node);
  let b = null;
  try { b = node.getBBox(); } catch (_) { b = null; }
  if (fit && b && b.width + b.height > 0) fit(b);
  node.remove();
  return b && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width + b.height > 0 ? b : null;
}
function buildDrawing(root, ids, { minStroke }) {
  // each layer's elements in the canvas's order, the layers bottom first (`ids`' order: a feature's top layer drawn last)
  const per = new Map(ids.map((id) => [id, []]));
  for (const n of root.children) { const b = per.get(n.getAttribute('data-layer') ?? '0'); if (b) b.push(n); }
  const nodes = ids.flatMap((id) => per.get(id));
  if (!nodes.length) return null;
  const wrap = document.createElementNS(NS, 'g'), inner = document.createElementNS(NS, 'g');
  const t = root.getAttribute('transform');
  if (t) inner.setAttribute('transform', t);
  for (const n of nodes) {
    const c = n.cloneNode(true);
    for (const e of [c, ...c.querySelectorAll('*')]) {
      e.removeAttribute('id');
      if (e.classList) for (const k of STATE_CLASSES) e.classList.remove(k);
      if (e.style) { e.style.removeProperty('display'); e.style.removeProperty('visibility'); }
    }
    inner.appendChild(c);
  }
  wrap.appendChild(inner);
  const b = measureBox(wrap, minStroke ? (box) => thickenThin(wrap, THUMB_PX / (Math.max(box.width, box.height) * (1 + 2 * PAD))) : null);
  if (!b) return null;
  const pad = Math.max(b.width, b.height) * PAD;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', `layer-thumb${minStroke ? ' layer-thumb-lines' : ''}`); // lines: thin ones thickened (thickenThin)
  svg.setAttribute('viewBox', [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad].map((v) => +v.toFixed(3)).join(' '));
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('data-thumb-layer', ids.join(' '));
  svg.appendChild(wrap);
  return wrap.querySelectorAll('*').length > THUMB_PICTURE_OVER ? asPicture(svg) : svg;
}
/** A big thumbnail svg as an <img> of itself (a blob URL, freed when the layer's thumbnail is replaced); the svg itself
 *  where the page cannot make one. */
function asPicture(svg) {
  if (typeof XMLSerializer === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return svg;
  svg.setAttribute('xmlns', NS);
  svg.setAttribute('width', String(THUMB_PX * 2));
  svg.setAttribute('height', String(THUMB_PX * 2));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  const img = document.createElement('img');
  img.className = 'layer-thumb';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.setAttribute('data-thumb-layer', svg.getAttribute('data-thumb-layer'));
  img.decoding = 'async';
  img.src = url;
  img._thumbUrl = url;
  return img;
}
const freeThumb = (el) => { if (el && el._thumbUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(el._thumbUrl); };
/**
 * The thumbnail of drawing layer `layerIds` (its elements on the editor's canvas, cloned and fitted), or null: no editor,
 * no element on the layer, or nothing measurable. `minStroke`: a stroke thinner than THUMB_MIN_STROKE_PX once fitted is drawn
 * that wide (a thin line still reads at 40 px; a thick band keeps its own width). The SAME element comes back while the layer is unchanged (the
 * list moves it into its new row; one list shows thumbnails).
 * Several layers (an array, bottom first): ONE picture of all of them (a feature's row), cached under `key` (its own: a
 * one-layer feature's picture is not its layer row's element, which that row holds) and rebuilt when one of them changes.
 */
export function drawingThumbnail(ed, layerIds, { minStroke = true, key = null } = {}) {
  const root = ed && ed._sketchLayer && ed._sketchLayer.node;
  const ids = (Array.isArray(layerIds) ? layerIds : [layerIds]).filter((v) => v != null).map(String);
  const slot = key != null ? String(key) : ids.join('|');
  if (!root || !ids.length) {
    if (key != null && _drawings.has(slot)) { const d = _drawings.get(slot); if (!d.base) freeThumb(d.el); _drawings.delete(slot); }
    return null;
  }
  watch(root);
  // a feature of ONE shown layer: that layer's own picture, copied (built once: a wall of thousands of bricks is not cloned,
  // measured and painted twice -- MEASURED, the chips probe's big brick board). An <img> copy shares the layer picture's
  // blob URL, which that picture frees when its layer changes; this copy is then remade from the new one (`base`)
  if (key != null && ids.length === 1) {
    const base = drawingThumbnail(ed, ids, { minStroke });
    const hit = _drawings.get(slot);
    if (hit && hit.base === base) return hit.el;
    if (hit && !hit.base) freeThumb(hit.el); // (it held several layers before)
    const el = base ? base.cloneNode(true) : null;
    _drawings.set(slot, { rev: null, el, minStroke, base });
    return el;
  }
  const rev = `${ids.join('|')}@${ids.map((id) => _revs.get(id) || 0).join(',')}`;
  const hit = _drawings.get(slot);
  if (hit && hit.rev === rev && hit.minStroke === minStroke) return hit.el;
  if (hit && !hit.base) freeThumb(hit.el); // (a copy's URL is its layer picture's: that one frees it)
  const el = buildDrawing(root, ids, { minStroke });
  _drawings.set(slot, { rev, el, minStroke });
  return el;
}

// ── the Pixel thumbnails ─────────────────────────────────────────────────────────────────────────────────────────────
/** A Pixel thumbnail's side, in canvas pixels (CSS shows it at the slot's size). */
export const PIXEL_THUMB_PX = 48;
const _pixels = new Map(); // `${hash}|${kind}` (several layers: their keys joined by '+') -> Uint8ClampedArray RGBA (PIXEL_THUMB_PX^2), or null = nothing painted
const _pending = new Set();
const PAINT_UP = [43, 52, 69], PAINT_DOWN = [30, 90, 200];

/**
 * A layer's raster reduced to `px` x `px` RGBA (each cell the strongest value of the pixels it covers, so a thin stroke
 * stays), or null when nothing is painted. 'paint': heights in inches, 0 = untouched (transparent), raised dark slate,
 * carved blue, its strength the opacity; 'image': a grey 0..1 picture, every pixel opaque.
 */
export function pixelThumbPixels(data, cols, rows, kind = 'paint', px = PIXEL_THUMB_PX) {
  if (!data || !cols || !rows) return null;
  const out = new Uint8ClampedArray(px * px * 4);
  const cell = new Float32Array(px * px), seen = new Uint8Array(px * px);
  let maxAbs = 0;
  const sx = px / cols, sy = px / rows;
  for (let j = 0; j < rows; j++) {
    const cy = Math.min(px - 1, Math.floor(j * sy)) * px;
    for (let i = 0; i < cols; i++) {
      const v = data[j * cols + i];
      if (!Number.isFinite(v)) continue;
      const k = cy + Math.min(px - 1, Math.floor(i * sx));
      if (kind === 'image') { cell[k] = seen[k] ? Math.max(cell[k], v) : v; seen[k] = 1; continue; }
      if (v === 0) continue;
      if (!seen[k] || Math.abs(v) > Math.abs(cell[k])) cell[k] = v;
      seen[k] = 1;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
  }
  if (kind !== 'image' && maxAbs === 0) return null;
  for (let k = 0; k < px * px; k++) {
    if (!seen[k]) continue;
    const o = k * 4, v = cell[k];
    if (kind === 'image') { const g = Math.round(Math.min(1, Math.max(0, v)) * 255); out[o] = out[o + 1] = out[o + 2] = g; out[o + 3] = 255; continue; }
    const c = v > 0 ? PAINT_UP : PAINT_DOWN;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2];
    out[o + 3] = Math.round(255 * (0.35 + 0.65 * (Math.abs(v) / maxAbs)));
  }
  return out;
}
function pixelCanvas(px, hash) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = PIXEL_THUMB_PX;
  let ctx = null;
  try { ctx = c.getContext && c.getContext('2d'); } catch (_) { ctx = null; }
  if (!ctx || typeof ImageData === 'undefined') return null;
  ctx.putImageData(new ImageData(px, PIXEL_THUMB_PX, PIXEL_THUMB_PX), 0, 0);
  c.className = 'layer-thumb';
  c.setAttribute('aria-hidden', 'true');
  c.setAttribute('data-thumb-raster', hash);
  return c;
}
/** Layer pictures (RGBA, PIXEL_THUMB_PX^2, bottom first) laid over each other into one (each pixel source-over), or null
 *  when none has anything. */
export function stackThumbPixels(parts) {
  const list = parts.filter(Boolean);
  if (list.length < 2) return list[0] || null;
  const out = new Uint8ClampedArray(list[0].length);
  for (const src of list) {
    for (let o = 0; o < out.length; o += 4) {
      const a = src[o + 3] / 255;
      if (!a) continue;
      const b = out[o + 3] / 255, oa = a + b * (1 - a);
      for (let c = 0; c < 3; c++) out[o + c] = Math.round((src[o + c] * a + out[o + c] * b * (1 - a)) / oa);
      out[o + 3] = Math.round(oa * 255);
    }
  }
  return out;
}
const hasRaster = (l) => !!(l && l.raster && l.raster.h && l.raster.cols && l.raster.rows);
const pixelKey = (l) => `${l.raster.h}|${l.kind === 'image' ? 'image' : 'paint'}`;
/** One layer's small picture: its RGBA, null (nothing painted), or undefined (not decoded yet: decoding, onReady after). */
function layerPixels(layer, onReady) {
  const r = layer.raster, kind = layer.kind === 'image' ? 'image' : 'paint', key = pixelKey(layer);
  if (_pixels.has(key)) return _pixels.get(key);
  const data = decodedRaster(r);
  if (data) { const px = pixelThumbPixels(data, r.cols, r.rows, kind); _pixels.set(key, px); return px; }
  if (!_pending.has(key)) {
    _pending.add(key);
    decodeRaster(r).then((d) => { _pixels.set(key, pixelThumbPixels(d, r.cols, r.rows, kind)); }, () => { _pixels.set(key, null); })
      .finally(() => { _pending.delete(key); if (onReady) onReady(); });
  }
  return undefined;
}
/**
 * The thumbnail of a Pixel layer record (`{ kind, raster }`): a canvas of its painted area / picture, or null (no raster,
 * nothing painted, not decoded yet). A raster read for the first time is decoded once (decodeRaster: never the painter's
 * shared cache, which it would crowd), then `onReady()` (the list's refresh) shows it.
 * Several records (an array, bottom first: a Pixel feature's row): their pictures stacked into one (stackThumbPixels),
 * cached under their keys together; nothing until every one is decoded.
 */
export function pixelThumbnail(layers, onReady = null) {
  const list = (Array.isArray(layers) ? layers : [layers]).filter(hasRaster);
  if (!list.length) return null;
  const key = list.map(pixelKey).join('+'), name = list.map((l) => l.raster.h).join(' ');
  if (_pixels.has(key)) { const px = _pixels.get(key); return px ? pixelCanvas(px, name) : null; }
  const parts = list.map((l) => layerPixels(l, onReady));
  if (parts.some((p) => p === undefined)) return null;
  const px = stackThumbPixels(parts);
  _pixels.set(key, px);
  return px ? pixelCanvas(px, name) : null;
}

/** Tests: forget every cached thumbnail. */
export function _resetLayerThumbnailsForTests() {
  if (_observer) _observer.disconnect();
  _observer = null; _observed = null; _drawings.clear(); _revs.clear(); _pixels.clear(); _pending.clear();
}
