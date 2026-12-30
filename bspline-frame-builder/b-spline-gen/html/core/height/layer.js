/**
 * height/layer.js -- HEIGHT-PAINTER (HEIGHT-PAINTER-DESIGN.md, Fred's answer 2: "a placeable patch, like an STL"): the
 * height patch RECORD (P.heightLayers[i]), its declared defaults, and the stamp PASS it becomes. Self-contained like the
 * STL record (core/stl/layer.js): every setting lives in the record. The pass joins the app at exactly one place:
 * core/engine/rebuild.js _collectStampPasses, AFTER the STL passes.
 *
 * A saved record stores its OWN values; a field it lacks reads as the declared default (normaliseHeightLayer never writes
 * back to a loaded board -- AGENTS.md rule 3).
 *
 * Frames. The board: x right, y UP, inches from the board centre (buildHeightField: column i at x = -W/2 + i*dx, row j at
 * y = -H/2 + j*dy). The patch: centred at `position`, turned `rotation` degrees counter-clockwise (+Y up), `sizeIn` w x h;
 * its raster pixel (c, r) has its centre at u = -w/2 + (c + 0.5) w / cols, v = -h/2 + (r + 0.5) h / rows -- row 0 is the
 * patch's BOTTOM edge. A changed `sizeIn` stretches the painting (the raster keeps its pixels, like a placed image).
 */
import { encodeRaster } from './raster.js';
import { patchComposite, compositeKey, patchGrid, patchReady, ensurePatchDecoded } from './compose.js';
import { STAMP_PLACEMENTS } from '../stamp/placement.js';
import { strengthOf } from '../stamp/strength.js';
import { recordGroundOf, surfaceFollowOf, surfaceFollowStored, SURFACE_FOLLOW_NEW } from '../stamp/pass-fields.js';
import { softenBody, softCoverage } from '../stamp/soften.js';

/** 'cover' (Fred 2026-12-27, "I want layers to follow terrain but not the other layer and features"): where the patch is painted
 *  it sits on the terrain -- the features BELOW it in the layer stack (any type) stop showing -- then it is added like 'add'
 *  (core/engine/apply-stamp-layers.js). */
export const HEIGHT_BLENDS = Object.freeze(['add', 'max', 'cover']);
export const HEIGHT_PLACEMENTS = STAMP_PLACEMENTS; // the one table: core/stamp/placement.js
// No `surface` / Level: a height patch ALWAYS follows the terrain -- its values are added on the terrain under each point,
// like an SVG layer's art (Fred 2026-11-22, "No rigid"; HEIGHT-PAINTER-DESIGN.md section 10 answer 5).
/** Fred's answer 1: 100 pixels per inch (0.01 in a pixel). */
export const HEIGHT_PX_PER_IN = 100;

/** The declared defaults. `sizeIn` null = not stored: a new patch is given the whole board (newHeightLayer). */
export const HEIGHT_LAYER_DEFAULTS = Object.freeze({
  v: 1,
  enabled: true,
  name: 'Height',
  position: Object.freeze({ x: 0, y: 0 }),
  rotation: 0,          // degrees about Z
  sizeIn: null,
  pxPerIn: HEIGHT_PX_PER_IN, // the density the raster was made at
  raise: true,          // false = Carved: the painted heights cut into the surface
  blend: 'add',         // 'add': heights[k] += the painted height; 'max': only what stands above the surface shows; 'cover': hides
                        // the features below (back to the terrain), then adds. ABSENT = 'add' (every board saved before Cover); a NEW patch: HEIGHT_NEW_FIELDS
  zOffset: 0,           // inches, added where the patch is painted
  placement: 'withSurface',
});

/**
 * The per-LAYER half of the defaults (Fred 2026-12-29, "transform the text layers with the cursor ... and all the Pixel layers"):
 * the fields a layer of a patch (rec.layers[i], core/height/compose.js) may hold so a Select-box move / scale / turn renders it
 * from its SOURCE, never from an already-resampled raster (main/height-panel.js, core/height/layer-place.js). Kept beside
 * HEIGHT_LAYER_DEFAULTS, not inside it: that table is spread into every normalised patch record. ABSENT = these = "no
 * transform": the layer reads, composites and carves exactly as before (AGENTS.md rule 3; no MIGRATIONS entry, nothing written
 * on load).
 *   xform         { at: {x, y} the source picture's centre (board inches, +Y up), sizeIn: {w, h} its size at scale 1, scale:
 *                 {x, y}, turn: degrees ccw IN the patch, frame: { position, rotation, sizeIn } the patch when it was rendered,
 *                 rasterH: the hash of the raster it rendered } -- read only while rasterH is the layer's raster's h (a brush
 *                 stroke, a fill, a selection move since then make it stale: the raster is the truth again)
 *   sourceRaster  a raster-only layer's ORIGINAL pixels (a stored raster, cropped to its content, the layer's own encoding)
 *   vectorSource  a layer baked from a vector picture, re-rasterised at its new size: { kind: 'svg-url', url } (a stable public
 *                 asset: the project keeps only the reference) | { kind: 'svg', svg } (the markup) | either with `cells`: [{ url
 *                 | svg, x, y, w, h }] (fractions of the picture box: several pictures in one, an emoji burn's line)
 * A Pixel TEXT keeps its words instead (layer.textSource, core/height/compose.js PIXEL_TEXT_SOURCE_FIELDS): it re-bakes.
 */
export const PIXEL_LAYER_PLACE_DEFAULTS = Object.freeze({ xform: null, sourceRaster: null, vectorSource: null });

/** What a NEW patch is made with over the absent-field defaults (Fred 2026-12-27: a new Pixel feature covers what is below;
 *  declared in main/app-init.js MIGRATIONS 'pixel-new-cover' -- a saved patch keeps its stored blend, absent = 'add'). Read by
 *  every maker of a new patch: newHeightLayer and the image import (main/height-panel.js imagePatchRecord). */
export const HEIGHT_NEW_FIELDS = Object.freeze({ blend: 'cover', ...SURFACE_FOLLOW_NEW }); // + Organic <-> Flat 0 %, Texture 0 % (pass-fields.js; MIGRATIONS 'layer-surface-follow-new')

/** A record with every absent field read as its declared default (a fresh object; the input is never touched). */
export function normaliseHeightLayer(rec) {
  const d = HEIGHT_LAYER_DEFAULTS;
  const r = rec || {};
  return {
    ...d, ...r,
    position: { ...d.position, ...(r.position || {}) },
    blend: HEIGHT_BLENDS.includes(r.blend) ? r.blend : d.blend,
    placement: HEIGHT_PLACEMENTS.includes(r.placement) ? r.placement : d.placement,
  };
}

let _idSeq = 0;
export const newHeightId = () => `hp${Date.now().toString(36)}${(_idSeq++).toString(36)}`;

/** A new, unpainted patch covering the whole board (`board` = { widthIn, heightIn }) at 100 px/in. Async (the encode). */
export async function newHeightLayer(board, name = 'Pixel') {
  const sizeIn = { w: board.widthIn, h: board.heightIn };
  const cols = Math.max(1, Math.round(sizeIn.w * HEIGHT_PX_PER_IN)), rows = Math.max(1, Math.round(sizeIn.h * HEIGHT_PX_PER_IN));
  const raster = await encodeRaster(new Float32Array(cols * rows), cols, rows);
  return { ...normaliseHeightLayer({}), ...HEIGHT_NEW_FIELDS, id: newHeightId(), name, sizeIn, raster };
}

/** The patch's size (its stored one, else the board's). */
const sizeOf = (rec, board) => rec.sizeIn || { w: board.widthIn, h: board.heightIn };

/**
 * Board point (X, Y) (inches from the board centre, +Y up) -> fractional raster pixel { c, r } of patch `rec`, `inside`
 * = within the patch rectangle (edges included). The ONE mapping: the pass samples through it, the painter's pointer too.
 */
export function boardToPatchPixel(rawRec, X, Y, board = null) {
  return patchMapper(rawRec, board)(X, Y);
}
/** The same mapping as a function of (X, Y), its constants worked out once (the pass calls it per grid point). */
export function patchMapper(rawRec, board = null) {
  const rec = normaliseHeightLayer(rawRec);
  const { w, h } = sizeOf(rec, board || { widthIn: 0, heightIn: 0 });
  const { cols, rows } = patchGrid(rec);
  const a = (rec.rotation * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const px = rec.position.x, py = rec.position.y;
  return (X, Y) => {
    const dx = X - px, dy = Y - py;
    const u = cs * dx + sn * dy, v = -sn * dx + cs * dy;
    return { c: ((u + w / 2) * cols) / w - 0.5, r: ((v + h / 2) * rows) / h - 0.5, inside: Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2, u, v };
  };
}

/** The four board corners [X, Y] of a picture centred on `centre` = { x, y } (board inches, +Y up), `w` x `h`, turned
 *  `rotation` degrees counter-clockwise: what a patch must hold to take it (main/height-panel.js grownPatchToFit). */
export function pictureCorners(centre, rotation, w, h) {
  const a = ((rotation || 0) * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = (i * w) / 2, v = (j * h) / 2; return [centre.x + u * cs - v * sn, centre.y + u * sn + v * cs]; });
}

/** Bilinear sample of `data` (cols x rows) at fractional pixel (c, r), clamped to the edge pixels. */
export function sampleRaster(data, cols, rows, c, r) {
  const cc = Math.min(Math.max(c, 0), cols - 1), rr = Math.min(Math.max(r, 0), rows - 1);
  const c0 = Math.floor(cc), r0 = Math.floor(rr);
  const c1 = Math.min(c0 + 1, cols - 1), r1 = Math.min(r0 + 1, rows - 1);
  const fc = cc - c0, fr = rr - r0;
  const top = data[r0 * cols + c0] * (1 - fc) + data[r0 * cols + c1] * fc;
  const bot = data[r1 * cols + c0] * (1 - fc) + data[r1 * cols + c1] * fc;
  return top * (1 - fr) + bot * fr;
}

// ── the pass ────────────────────────────────────────────────────────────────────────────────────────────────────────
// One LRU cache: (raster h, shape, size, position, rotation, grid) -> the pass's { body, covered }. raise, blend, zOffset
// and placement are applied at pass time / in applyStampLayers, so they never resample.
export const HEIGHT_CACHE_CAP = 8;
const _sampled = new Map();
function lruGet(key) { const v = _sampled.get(key); if (v !== undefined) { _sampled.delete(key); _sampled.set(key, v); } return v; }
function lruSet(key, v) { _sampled.set(key, v); while (_sampled.size > HEIGHT_CACHE_CAP) _sampled.delete(_sampled.keys().next().value); return v; }

/** The patch resampled onto the build grid: body = the signed painted height (inches) per point, covered = inside the
 *  patch AND painted (0 is transparent: an unpainted / erased pixel has no effect on the board). */
function sampled(rec, data, grid) {
  const { nx, nz, widthIn, heightIn } = grid;
  const size = sizeOf(rec, grid);
  const g = patchGrid(rec);
  // + the record's edge softness (Fred 2026-11-27, core/stamp/soften.js) -- only when set: an untouched patch keeps its key
  const soft = rec.softness > 0 ? rec.softness : 0;
  const key = JSON.stringify([compositeKey(rec), g.cols, g.rows, size.w, size.h, rec.position.x, rec.position.y, rec.rotation, nx, nz, widthIn, heightIn, ...(soft ? [soft] : [])]);
  const hit = lruGet(key);
  if (hit) return hit;
  const { cols, rows } = g;
  const body = new Float32Array(nx * nz);
  const covered = new Uint8Array(nx * nz);
  const dx = widthIn / (nx - 1), dy = heightIn / (nz - 1);
  const map = patchMapper({ ...rec, sizeIn: size });
  for (let j = 0; j < nz; j++) {
    const y = -heightIn / 2 + j * dy;
    for (let i = 0; i < nx; i++) {
      const q = map(-widthIn / 2 + i * dx, y);
      if (!q.inside) continue;
      const v = sampleRaster(data, cols, rows, q.c, q.r);
      if (v === 0 || !Number.isFinite(v)) continue;
      body[j * nx + i] = v;
      covered[j * nx + i] = 1;
    }
  }
  const out = softenBody(body, covered, soft, grid); // soft 0: the same arrays
  if (soft) out.coverage = () => (out._coverage || (out._coverage = softCoverage(covered, soft, grid))); // Cover's weights, made once on demand
  return lruSet(key, out);
}

/**
 * One height record as a stamp pass (core/engine/apply-stamp-layers.js), or null when it contributes nothing this build.
 * The pass carries the SIGNED height itself as its body with depth +1 (Raised) / -1 (Carved), so the STL Add / Max branches
 * it shares are exact: Add = heights[k] +/- (zOffset + height), on the terrain under each point (no `surface`: it never
 * reaches the STL's Level branch). The mask arrays are SHARED with the cache: never write them.
 * A raster that is not decoded yet gives null and an entry in the error map (the rebuild decodes before it builds).
 */
export function heightPass(rawRec, grid) {
  const rec = normaliseHeightLayer(rawRec);
  // a slice-1 record (one raster) or a layered one (core/height/compose.js): the pass reads the patch's COMPOSITE
  // `visible` false = hidden by its eye (owner 2026-12-24, "Hidden layers shouldn't be carved"): out of the heights like a
  // hidden paint layer (core/height/compose.js); absent = shown (every board saved before)
  if (rec.enabled === false || rec.visible === false || !patchGrid(rec) || !compositeKey(rec)) return null;
  const data = patchComposite(rec);
  if (!data) { recordHeightError(rec.id, 'The height patch is still being read.'); return null; }
  const entry = sampled(rec, data, grid);
  const { body, covered } = entry;
  // Cover with soft edges: the softened footprint's coverage 0..1 (core/stamp/soften.js softCoverage); hard edges: none (the
  // binary footprint is the coverage). Only a Cover pass carries it -- or one with its Organic <-> Flat fields (the weights its
  // surface is blended by, core/engine/apply-stamp-layers.js surfaceBase).
  const coverage = (rec.blend === 'cover' || surfaceFollowStored(rec)) && entry.coverage ? entry.coverage() : null;
  return {
    id: `height:${rec.id}`,
    kind: 'height',
    name: rec.name,
    enabled: true,
    svg: '1', // applyStampLayers' guard wants a non-empty marker; the mask is already built
    mask: { body, fillet: null, isStamped: covered, ...(coverage ? { coverage } : {}) },
    depth: rec.raise ? 1 : -1,
    carve: !rec.raise,
    blend: rec.blend,
    ...(rec.blend === 'cover' ? { cover: true } : {}), // COVER: core/engine/apply-stamp-layers.js
    placement: rec.placement,
    ...strengthOf(rec.strength), // the record's Strength (core/stamp/strength.js; absent = 100 %: no key)
    zOffset: rec.zOffset,
    profile: 'flat',
    ...recordGroundOf(rec.suppression), // "Ground under it" (core/stamp/pass-fields.js): absent = 0, as before
    ...surfaceFollowOf(rec), // Organic <-> Flat + Texture (core/stamp/pass-fields.js): absent = no key, as before
    edgeFilletRadius: 0,
    filletPower: 1,
  };
}

// ── errors (the STL error map's twin: record id -> message, refilled at each build) ──────────────────────────────────
const _errors = new Map();
export function recordHeightError(id, err) { _errors.set(String(id), String((err && err.message) || err)); }
export function getHeightErrors() { return Object.fromEntries(_errors); }

/** Every enabled height record as a pass, in list order. A record that throws is skipped and its message recorded. */
export function heightPasses(layers, grid) {
  _errors.clear();
  if (!Array.isArray(layers) || !layers.length) return [];
  const out = [];
  layers.forEach((l, i) => {
    try {
      const p = heightPass(l, grid);
      if (p) out.push(p);
    } catch (e) { recordHeightError(l && l.id != null ? l.id : `#${i}`, e); }
  });
  return out;
}

/** True when every enabled record's raster is decoded (the build digests read this, like the photo's readiness). */
export const heightRastersReady = (layers) => !Array.isArray(layers) || layers.every((l) => !l || l.enabled === false || !patchGrid(l) || !compositeKey(l) || patchReady(l));

/** Decode every enabled record's raster that is not in the cache yet (the rebuild awaits this before it builds). */
export async function decodeHeightLayers(layers) {
  if (!Array.isArray(layers)) return;
  await Promise.all(layers.filter((l) => l && l.enabled !== false && patchGrid(l) && compositeKey(l) && !patchReady(l))
    .map((l) => ensurePatchDecoded(l).catch((e) => recordHeightError(l.id, e))));
}

export function _resetHeightCachesForTests() { _sampled.clear(); _errors.clear(); }
