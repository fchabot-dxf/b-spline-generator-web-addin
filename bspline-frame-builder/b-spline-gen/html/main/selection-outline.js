/**
 * main/selection-outline.js -- the SELECTION OUTLINE (owner 2026-12-27, "A: blue outline"): the selected row's footprint
 * outlined in the selection blue, in the 2D editor AND on the main 3D surface. Display only: nothing is saved, carved,
 * exported or sent (the 2D group is a sibling of the sketch layer -- every reader walks the sketch only --, the 3D one an
 * overlay mesh never in a snapshot).
 *
 * The selection: main/layer-stack.js outlineSelection (the editor list's row while the editor is up, else the sidebar's
 * row once picked). What it covers: layer-stack.js SELECTION_FOOTPRINT through selectionFootprint -- ONE table both views
 * read. Nothing selected (or the Wood frame / Thicken line) = no outline.
 *
 *   2D  a 2 px screen ring + a soft glow round the footprint's own shapes (clones of the sketch's data-layer nodes; a Pixel
 *       layer's non-zero pixels as one path), drawn by an SVG filter in the editor's non-interactive overlay stratum (above
 *       the drawing and the Pixel patches, under the transient previews and the handles); a brick region's mortar joints
 *       closed (one outline per region); clipped to the panel outline; a HIDDEN part dashed. Follows a pick, an edit
 *       (SELECTION_OUTLINE_EVENTS content) and the zoom (its widths re-set in place: no rebuild).
 *   3D  core/preview/selection-outline.js: the footprint on the build grid -> a signed distance field -> the overlay
 *       shader. The grid comes from the stamp masks' own copy (core/stamp/footprint-store.js: never a remask just for the
 *       outline), a Pixel layer's non-zero pixels, a Mesh's covered points; clipped to the panel trim loop. Hidden = none.
 * Timings: performance measures 'selection-outline-2d' / 'selection-outline-3d', and selectionOutlineTimings().
 */
import { P } from '../core/state.js';
import { isEditorOpen } from '../core/history.js';
import { APP_HANDLE_STROKE } from '../editor/editor-transform-handles.js';
import { outlineSelection, selectionFootprint, onStackSelectionShown } from './layer-stack.js';
import { layerFootprint, footprintRevision, onFootprintsChanged } from '../core/stamp/footprint-store.js';
import { outlineField, trimInside, closeMask } from '../core/preview/selection-outline.js';
import { patchGrid, layerHeights } from '../core/height/compose.js';
import { ensureRasterDecoded } from '../core/height/raster.js';
import { patchMapper, sampleRaster, normaliseHeightLayer } from '../core/height/layer.js';
import { stlPass } from '../core/stl/layer.js';
import { panelTrimOutline } from './stamp-mask-manager.js';
import { frameContext } from '../editor/editor-frame-profile.js';

/** The look, both views (the mock's A, owner 2026-12-27). colour: the editor's transform-handle blue, its one constant. */
export const SELECTION_OUTLINE = Object.freeze({
  colour: APP_HANDLE_STROKE,
  ringPx: 2, glowPx: 4, glowAlpha: 0.75, // screen px
  trimCellIn: 0.02, // the 2D clip's sampling of the panel outline's curves (in)
  brickCloseIn: 0.04, // closes the mortar joints (~0.034 in) so a brick region outlines as ONE region
  dash: Object.freeze({ onPx: 5, periodPx: 9 }), // a hidden part's dashes (2D)
  groupId: 'selectionOutline2d',
});
/** What redraws it: `content` an edit / a load / a tab (the 2D clones and the 3D grid again), `zoom` the 2D widths only. */
export const SELECTION_OUTLINE_EVENTS = Object.freeze({
  content: Object.freeze(['editorCommit', 'editorLayersChanged', 'layerStackStale', 'bricksGenerated', 'brickRegionChanged',
    'stlLayersChanged', 'editorBoardResized', 'frameRecordChanged', 'editorTabChanged', 'stockSizeChanged', 'editorModeChanged']),
  zoom: Object.freeze(['editorViewChanged']),
});

const SVGNS = 'http://www.w3.org/2000/svg';
const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const editorUp = () => { try { return !!isEditorOpen(); } catch (_) { return false; } };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const measure = (name, t0) => { try { performance.measure(name, { start: t0, end: now() }); } catch (_) { /* no measure */ } };
const _timings = { ms2d: null, ms3d: null, parts2d: 0 };
/** The last redraw's costs (ms; null = not drawn yet): the probes read them. */
export const selectionOutlineTimings = () => ({ ..._timings });

// ── the Pixel parts ───────────────────────────────────────────────────────────────────────────────────────────────────
const LRU = 8;
const lruSet = (map, k, v) => { map.set(k, v); while (map.size > LRU) map.delete(map.keys().next().value); return v; };
const _heights = new Map();
/** A paint layer's heights (its raster decoded once; an Image layer mapped), or null. */
async function paintHeights(layer) {
  const r = layer && layer.raster;
  if (!r || !r.h) return null;
  const k = JSON.stringify([r.h, layer.kind, layer.kind === 'image' ? layer.mapping : null]);
  if (_heights.has(k)) return _heights.get(k);
  const d = await ensureRasterDecoded(r);
  return lruSet(_heights, k, layerHeights(layer, d));
}
const _paths = new Map();
/** A paint layer's non-zero pixels as ONE path in raster pixels (x = column, y = rows-1-row: row 0 is the patch's bottom),
 *  runs merged down the rows: crisp at any zoom, no canvas. */
export function pixelRunsPath(h, cols, rows) {
  const parts = [];
  let open = new Map(); // "c0,c1" -> top y of the run still growing
  const flush = (key, y0, y1) => { const [c0, c1] = key.split(',').map(Number); parts.push(`M${c0} ${y0}h${c1 - c0}v${y1 - y0}h${c0 - c1}z`); };
  for (let y = 0; y < rows; y++) {
    const r = rows - 1 - y, o = r * cols, next = new Map();
    for (let c = 0; c < cols;) {
      if (!h[o + c]) { c++; continue; }
      let e = c;
      while (e < cols && h[o + e]) e++;
      const key = `${c},${e}`;
      next.set(key, open.has(key) ? open.get(key) : y);
      c = e;
    }
    for (const [key, y0] of open) if (!next.has(key)) flush(key, y0, y);
    open = next;
  }
  for (const [key, y0] of open) flush(key, y0, rows);
  return parts.join('');
}
async function pixelPath(layer, g) {
  const k = JSON.stringify([layer.raster && layer.raster.h, layer.kind, layer.mapping || null, g.cols, g.rows]);
  if (_paths.has(k)) return _paths.get(k);
  const h = await paintHeights(layer);
  return lruSet(_paths, k, h ? pixelRunsPath(h, g.cols, g.rows) : '');
}
const placedOf = (rec) => ({ ...normaliseHeightLayer(rec), sizeIn: rec.sizeIn || { w: P.widthIn, h: P.heightIn } });
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
const _grids = new Map();
/** A paint layer's non-zero pixels on the build grid (nx x nz, row j = y -H/2 + j*dy), as 1 / 0. */
async function pixelGrid(rec, layer, nx, nz, W, H) {
  const g = patchGrid(rec);
  if (!g) return null;
  const p = placedOf(rec);
  const k = JSON.stringify([layer.raster && layer.raster.h, layer.kind, layer.mapping || null, g.cols, g.rows, p.sizeIn, p.position, p.rotation, nx, nz, W, H]);
  if (_grids.has(k)) return _grids.get(k);
  const h = await paintHeights(layer);
  if (!h) return null;
  const m = new Uint8Array(nx * nz), map = patchMapper(p, { widthIn: W, heightIn: H });
  const dx = W / (nx - 1), dy = H / (nz - 1);
  for (let j = 0; j < nz; j++) {
    const y = -H / 2 + j * dy;
    for (let i = 0; i < nx; i++) {
      const q = map(-W / 2 + i * dx, y);
      if (!q.inside) continue;
      const v = sampleRaster(h, g.cols, g.rows, q.c, q.r);
      if (v && Number.isFinite(v)) m[j * nx + i] = 1;
    }
  }
  return lruSet(_grids, k, m);
}

// ── 2D ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const STATE_CLASSES = ['layer-hidden', 'inactive-layer', 'layer-no-color', 'selected', 'is-selected'];
/** A sketch node as filter input: its shape only (no id, no state class / opacity; every paint black). */
function shapeClone(n) {
  const c = n.cloneNode(true);
  for (const x of [c, ...c.querySelectorAll('*')]) {
    x.removeAttribute('id');
    for (const a of ['opacity', 'display', 'visibility', 'filter', 'mask']) x.removeAttribute(a);
    if (x.classList) for (const s of STATE_CLASSES) x.classList.remove(s);
    if (x.style) { x.style.removeProperty('display'); x.style.removeProperty('opacity'); x.style.removeProperty('visibility'); }
    const fl = x.getAttribute('fill'); if (fl && fl !== 'none') x.setAttribute('fill', '#000');
    const st = x.getAttribute('stroke'); if (st && st !== 'none') x.setAttribute('stroke', '#000');
  }
  return c;
}
const el = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
};
/** User units per screen px (the editor's own transform). */
function unitsPerPx(svg) {
  const m = svg && typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
  return m && m.a ? 1 / Math.abs(m.a) : 0.01;
}
/** A width in screen px written as user units, re-set on every zoom (data-sel-px: "attr:px[;attr:px]"). */
const pxAttr = (e, spec) => { e.setAttribute('data-sel-px', spec); return e; };
function applyPx(group, k) {
  for (const e of group.querySelectorAll('[data-sel-px]')) {
    for (const part of e.getAttribute('data-sel-px').split(';')) {
      const [a, px] = part.split(':');
      e.setAttribute(a, fmt(Number(px) * k));
    }
  }
  // the filter / mask regions: the board plus room for the ring and its glow
  const L = SELECTION_OUTLINE, pad = (L.ringPx + 1 + L.glowPx * 3) * k;
  for (const e of group.querySelectorAll('filter, mask')) {
    for (const [a, v] of [['x', -pad], ['y', -pad], ['width', P.widthIn + 2 * pad], ['height', P.heightIn + 2 * pad]]) e.setAttribute(a, fmt(v));
  }
}
/** The ring filter (in user units: data-sel-px): closed (a brick region's joints), a ring OUTSIDE the shape, a glow. */
function ringFilter(defs, id, { close, glow }) {
  const L = SELECTION_OUTLINE;
  const f = el('filter', { id, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, defs);
  const ct = el('feComponentTransfer', { in: 'SourceAlpha', result: 'solid' }, f); // any partial alpha counts as shape
  el('feFuncA', { type: 'linear', slope: 40, intercept: 0 }, ct);
  let shape = 'solid';
  if (close) {
    el('feMorphology', { in: 'solid', operator: 'dilate', radius: close, result: 'd1' }, f);
    el('feMorphology', { in: 'd1', operator: 'erode', radius: close, result: 'closed' }, f);
    shape = 'closed';
  }
  pxAttr(el('feMorphology', { in: shape, operator: 'dilate', result: 'outer' }, f), `radius:${L.ringPx}`);
  el('feComposite', { in: 'outer', in2: shape, operator: 'out', result: 'ring' }, f);
  el('feFlood', { 'flood-color': L.colour }, f);
  el('feComposite', { in2: 'ring', operator: 'in', result: 'blue' }, f);
  const merge = [];
  if (glow) {
    pxAttr(el('feMorphology', { in: shape, operator: 'dilate', result: 'outer2' }, f), `radius:${L.ringPx + 1}`);
    el('feComposite', { in: 'outer2', in2: shape, operator: 'out', result: 'ring2' }, f);
    el('feFlood', { 'flood-color': L.colour, 'flood-opacity': L.glowAlpha }, f);
    el('feComposite', { in2: 'ring2', operator: 'in', result: 'b2' }, f);
    pxAttr(el('feGaussianBlur', { in: 'b2', result: 'glow' }, f), `stdDeviation:${L.glowPx}`);
    merge.push('glow', 'glow');
  }
  merge.push('blue');
  const m = el('feMerge', {}, f);
  for (const n of merge) el('feMergeNode', { in: n }, m);
  return f;
}
/** The panel's outline as a clip (none = the board rectangle). */
/** The panel's outline as the 2D clip, sampled at SELECTION_OUTLINE.trimCellIn (panelTrimOutline's own sampling, the one the 3D
 *  trim reads): a 2 x 2 grid made its cell the whole board, so every arc came out as one chord (a frame's arch cut off flat). */
export function selectionTrimLoop(ctx) {
  const n = Math.ceil(Math.max(P.widthIn, P.heightIn) / SELECTION_OUTLINE.trimCellIn) + 1;
  return panelTrimOutline(ctx, n, n, P.widthIn, P.heightIn);
}
function trimClip(defs, id, ed) {
  let loop = null;
  try { loop = selectionTrimLoop(frameContext(ed)); } catch (_) { loop = null; }
  const cp = el('clipPath', { id, clipPathUnits: 'userSpaceOnUse' }, defs);
  if (loop) el('polygon', { points: loop.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ') }, cp);
  else el('rect', { x: 0, y: 0, width: P.widthIn, height: P.heightIn }, cp);
}
/** A hidden part's dashes: a mask of 45-degree stripes (period / on in screen px). */
function dashMask(defs, id) {
  const L = SELECTION_OUTLINE.dash;
  const pat = pxAttr(el('pattern', { id: `${id}Pat`, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs), `width:${L.periodPx};height:${L.periodPx}`);
  pxAttr(el('rect', { x: 0, y: 0, fill: '#fff' }, pat), `width:${L.onPx};height:${L.periodPx}`);
  const mk = el('mask', { id, maskUnits: 'userSpaceOnUse' }, defs);
  el('rect', { x: -1e3, y: -1e3, width: 2e3, height: 2e3, fill: `url(#${id}Pat)` }, mk);
}

let _group = null;
/** The 2D outline off the canvas. */
export function clearOutline2D() { if (_group) _group.remove(); _group = null; }
/** Where the outline goes: the overlay stratum -- after the drawing and the Pixel patches, before the transient previews
 *  (editor/init.js outlinePreview) and the handles; a sibling of the sketch layer, so no reader of the sketch sees it. */
function placeGroup(ed, svg, g) {
  const before = ed._outlinePreviewLayer && ed._outlinePreviewLayer.node;
  if (before && before.parentNode === svg) svg.insertBefore(g, before);
  else { const hl = svg.querySelector(':scope > #handle-layer'); svg.insertBefore(g, hl || null); }
}
/** Draw the 2D outline for footprint `fp` (selectionFootprint) on the editor `ed`; returns its group, or null (nothing).
 *  Built in full first (a Pixel path may wait on its decode), then swapped in at once; `stale()` true by then = dropped. */
export async function drawOutline2D(ed, fp, stale = () => false) {
  const sk = ed && ed._sketchLayer && ed._sketchLayer.node, svg = sk && sk.ownerSVGElement;
  if (!svg || !fp) { clearOutline2D(); return null; }
  const show = new Set(fp.layers.filter((l) => !l.hidden).map((l) => l.id)), hid = new Set(fp.layers.filter((l) => l.hidden).map((l) => l.id));
  const solid = [], dashed = [];
  for (const n of sk.children) {
    const id = n.getAttribute('data-layer') || '0';
    if (show.has(id)) solid.push(shapeClone(n)); else if (hid.has(id)) dashed.push(shapeClone(n));
  }
  for (const { rec, layer, hidden } of fp.pixels) {
    const g = patchGrid(rec);
    const d = g ? await pixelPath(layer, g) : '';
    if (!d) continue;
    const p = placedOf(rec);
    const path = el('path', { d, fill: '#000', 'data-sel-pixel': layer.id,
      transform: `translate(${fmt(P.widthIn / 2 + p.position.x)} ${fmt(P.heightIn / 2 - p.position.y)}) rotate(${fmt(-p.rotation)}) translate(${fmt(-p.sizeIn.w / 2)} ${fmt(-p.sizeIn.h / 2)}) scale(${fmt(p.sizeIn.w / g.cols)} ${fmt(p.sizeIn.h / g.rows)})` });
    (hidden ? dashed : solid).push(path);
  }
  if (stale()) return null;
  clearOutline2D();
  if (!solid.length && !dashed.length) return null;
  const L = SELECTION_OUTLINE, close = fp.closeGaps ? L.brickCloseIn : 0;
  const group = el('g', { id: L.groupId, 'pointer-events': 'none', 'data-sel-kind': fp.kind });
  const defs = el('defs', {}, group);
  trimClip(defs, 'selOutlineClip', ed);
  const part = (nodes, filterId, extra = {}) => {
    if (!nodes.length) return;
    ringFilter(defs, filterId, { close, glow: !extra.mask });
    const outer = el('g', { filter: `url(#${filterId})`, ...(extra.mask ? { mask: `url(#${extra.mask})`, 'data-sel-dashed': 'true' } : { 'data-sel-solid': 'true' }) }, group);
    const src = el('g', { 'clip-path': 'url(#selOutlineClip)' }, outer);
    for (const n of nodes) src.appendChild(n);
  };
  part(solid, 'selOutlineRing');
  if (dashed.length) { dashMask(defs, 'selOutlineDash'); part(dashed, 'selOutlineRingHidden', { mask: 'selOutlineDash' }); }
  placeGroup(ed, svg, group);
  applyPx(group, unitsPerPx(svg));
  _group = group;
  _timings.parts2d = solid.length + dashed.length;
  return group;
}
/** The zoom moved: the widths re-set in place (no rebuild). */
export function rezoomOutline2D() {
  if (_group && _group.isConnected) applyPx(_group, unitsPerPx(_group.ownerSVGElement));
}

// ── 3D ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
let _trim = { poly: undefined, nx: 0, nz: 0, m: null };
/** Footprint `fp` on the nx x nz build grid (board W x H) -- the 3D outline's input, 1 / 0, clipped to `trimPoly`. */
export async function footprintGrid(fp, nx, nz, W, H, trimPoly = null) {
  const n = nx * nz, m = new Uint8Array(n);
  const or = (a) => { if (a && a.length === n) for (let k = 0; k < n; k++) if (a[k]) m[k] = 1; };
  for (const l of fp.layers) if (!l.hidden) for (const a of layerFootprint(l.id, nx, nz)) or(a);
  for (const p of fp.pixels) if (!p.hidden) or(await pixelGrid(p.rec, p.layer, nx, nz, W, H));
  if (fp.stl) { try { const pass = stlPass(fp.stl, { nx, nz, widthIn: W, heightIn: H }); if (pass) or(pass.mask.isStamped); } catch (_) { /* its error shows in its card */ } }
  const dx = W / (nx - 1), dy = H / (nz - 1);
  const closed = fp.closeGaps ? closeMask(m, nx, nz, dx, dy, SELECTION_OUTLINE.brickCloseIn) : m;
  if (trimPoly) {
    if (_trim.poly !== trimPoly || _trim.nx !== nx || _trim.nz !== nz) _trim = { poly: trimPoly, nx, nz, m: trimInside(trimPoly, nx, nz, W, H) };
    for (let k = 0; k < n; k++) if (!_trim.m[k]) closed[k] = 0;
  }
  return closed;
}
/** The 3D outline of footprint `fp` on `preview` (null fp = none). */
export async function drawOutline3D(preview, fp, stale = () => false) {
  if (!preview || typeof preview.setSelectionOutline !== 'function') return;
  const nx = preview._lastNx, nz = preview._lastNz, W = preview._lastWidth, H = preview._lastHeight;
  if (!fp || !(nx > 1 && nz > 1 && W > 0 && H > 0)) { preview.setSelectionOutline(null); return; }
  const m = await footprintGrid(fp, nx, nz, W, H, preview._trimPoly || null);
  if (stale()) return;
  const f = outlineField(m, nx, nz, W / (nx - 1), H / (nz - 1));
  preview.setSelectionOutline(f.any ? { ...f, nx, nz, colour: SELECTION_OUTLINE.colour, ringPx: SELECTION_OUTLINE.ringPx, glowPx: SELECTION_OUTLINE.glowPx, glowAlpha: SELECTION_OUTLINE.glowAlpha } : null);
}

// ── the controller ─────────────────────────────────────────────────────────────────────────────────────────────────
let _preview = null, _rev = 0, _sig2d = null, _sig3d = null, _epoch = 0, _queued = false, _wired = false, _running = null, _again = false;
const hiddenSig = (fp) => (fp ? JSON.stringify([fp.layers.map((l) => [l.id, l.hidden]), fp.pixels.map((p) => [p.layer.id, p.hidden, p.layer.raster && p.layer.raster.h]), fp.stl && fp.stl.id]) : 'none');
/** One redraw: each view only when what it shows changed (the selection, its parts, an edit -- content events --, the 3D
 *  grid / footprints / geometry). */
async function redrawOnce() {
  const epoch = _epoch, stale = () => epoch !== _epoch;
  const sel = outlineSelection();
  const fp = sel ? selectionFootprint(sel.key, sel.sub) : null;
  const ed = editor(), up = editorUp() && !!(ed && ed._sketchLayer), p = _preview;
  const base = `${sel ? `${sel.key}|${sel.sub}` : '-'}|${hiddenSig(fp)}`;
  const s2 = `${base}|${up}|${_rev}|${ed && ed._sketchLayer && ed._sketchLayer.node ? 1 : 0}`;
  if (s2 !== _sig2d || (_group && !_group.isConnected)) {
    const t0 = now();
    if (up && fp) await drawOutline2D(ed, fp, stale); else clearOutline2D();
    if (stale()) return;
    _sig2d = s2;
    _timings.ms2d = +(now() - t0).toFixed(2);
    measure('selection-outline-2d', t0);
  }
  // the 3D waits while the editor is up (Fred's "no 3D while editing", core/in-editor-3d.js: the view is not on screen);
  // its signature is left as it was, so the editor's close redraws it
  const s3 = p ? `${base}|${footprintRevision()}|${p._geometryRev || 0}|${p._lastNx}x${p._lastNz}|${_rev}` : null;
  if (p && !up && s3 !== _sig3d) {
    const t0 = now();
    await drawOutline3D(p, fp, stale);
    if (stale()) return;
    _sig3d = s3;
    _timings.ms3d = +(now() - t0).toFixed(2);
    measure('selection-outline-3d', t0);
  }
}
/** Redraw both views now (the scheduled frame runs this; tests await it). One redraw at a time: a call while one runs
 *  makes it go round once more with what is current then (never two drawing over each other). */
export function refreshSelectionOutline() {
  if (_running) { _again = true; return _running; }
  _running = (async () => { do { _again = false; await redrawOnce(); } while (_again); })().finally(() => { _running = null; });
  return _running;
}
/** One redraw at the next frame, however many changes asked for it. */
export function scheduleSelectionOutline() {
  if (_queued) return;
  _queued = true;
  const epoch = _epoch;
  const run = () => { if (epoch !== _epoch) return; _queued = false; refreshSelectionOutline().catch((e) => console.error('selection outline:', e)); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else Promise.resolve().then(run);
}
/** Wire it once (main/main.js, after the layer stack): the lists' redraws, the masks' refresh, the 3D's rebuilds, the
 *  editor's edits and zoom. */
export function initSelectionOutline(preview) {
  _preview = preview || null;
  if (preview && typeof preview.addGeometryListener === 'function') preview.addGeometryListener(scheduleSelectionOutline);
  if (_wired) return;
  _wired = true;
  onStackSelectionShown(scheduleSelectionOutline);
  onFootprintsChanged(scheduleSelectionOutline);
  if (typeof document !== 'undefined') {
    for (const ev of SELECTION_OUTLINE_EVENTS.content) document.addEventListener(ev, () => { _rev++; scheduleSelectionOutline(); });
    for (const ev of SELECTION_OUTLINE_EVENTS.zoom) document.addEventListener(ev, rezoomOutline2D);
  }
  scheduleSelectionOutline();
}

export function _resetSelectionOutlineForTests() {
  clearOutline2D(); _preview = null; _rev = 0; _sig2d = null; _sig3d = null; _epoch++; _queued = false; _running = null; _again = false; // an in-flight redraw ends
  _trim = { poly: undefined, nx: 0, nz: 0, m: null }; _heights.clear(); _paths.clear(); _grids.clear();
  _timings.ms2d = null; _timings.ms3d = null; _timings.parts2d = 0;
}
