/**
 * height/compose.js -- HEIGHT-PAINTER slice 2 (HEIGHT-PAINTER-DESIGN.md section 3 "Layers"): a height patch's LAYERS and
 * their COMPOSITE (what the stamp pass and the shaded view read). Pure apart from the decode / composite caches.
 *
 * A layered patch record holds `layers`, BOTTOM FIRST (layers[0] is composited first; the panel lists them top first):
 *   { id, name, kind: 'paint' | 'image', visible, opacity 0..1, blend: PATCH_LAYER_BLENDS, raster, mapping? }
 *  - paint: `raster` = heights in inches (core/height/raster.js, Float16);
 *  - image: `raster` = the imported picture's NORMALISED grey 0..1 (RASTER_ENC_U16: the file's 16 bits kept), read
 *    through its LIVE `mapping` { zero: 'black' | 'mid', whiteIn, darkIn } (mapImageValue), so a new mapping re-composites
 *    and never re-imports.
 * Every layer of a patch has the patch's pixel grid (cols x rows).
 *
 * BACKWARD COMPATIBLE (AGENTS.md rule 3): a slice-1 record has ONE `raster` and no `layers`. It reads as ONE paint layer
 * (normal, opacity 1) -- patchLayers() makes that view on the fly and never writes it back -- and its composite IS its
 * decoded raster (the same array: byte-identical by construction, pinned in tests/height-patch-layers.test.js).
 * A record is only turned into the layered shape by a user action on its layers (layeredRecord).
 *
 * The blends, at a pixel where the layer's height L is not 0 (0 = transparent: no effect), a = opacity:
 *   normal   out (1 - a) + L a     add  out + L a      subtract  out - L a
 *   max      out + (max(out, L) - out) a               min       out + (min(out, L) - out) a
 */
import { decodedRaster, ensureRasterDecoded, rasterHash } from './raster.js';

export const PATCH_LAYER_KINDS = Object.freeze(['paint', 'image']);
export const PATCH_LAYER_BLENDS = Object.freeze(['normal', 'add', 'max', 'min', 'subtract']);
export const IMAGE_ZEROS = Object.freeze(['black', 'mid']);
/** The declared defaults of a layer (an absent field reads as these). */
export const PATCH_LAYER_DEFAULTS = Object.freeze({ kind: 'paint', visible: true, opacity: 1, blend: 'normal' });
/** An image layer's mapping when nothing else says: black = 0 (transparent), white = 0.25 in. */
export const IMAGE_MAPPING_DEFAULTS = Object.freeze({ zero: 'black', whiteIn: 0.25, darkIn: 0.25 });
/** The id of the one layer a slice-1 record reads as (kept when that record becomes layered). */
export const BASE_LAYER_ID = 'base';

/** True when the record holds its own layer list. */
export const isLayered = (rec) => !!(rec && Array.isArray(rec.layers) && rec.layers.length);

/** A layer with every absent field read as its declared default (a fresh object; the input is never touched). */
export function normalisePatchLayer(l) {
  const d = PATCH_LAYER_DEFAULTS;
  const r = l || {};
  const out = {
    ...d, ...r,
    kind: PATCH_LAYER_KINDS.includes(r.kind) ? r.kind : d.kind,
    blend: PATCH_LAYER_BLENDS.includes(r.blend) ? r.blend : d.blend,
    visible: r.visible !== false,
    opacity: Number.isFinite(r.opacity) ? r.opacity : d.opacity,
  };
  if (out.kind === 'image') out.mapping = normaliseMapping(r.mapping);
  return out;
}
export function normaliseMapping(m) {
  const d = IMAGE_MAPPING_DEFAULTS, r = m || {};
  return {
    zero: IMAGE_ZEROS.includes(r.zero) ? r.zero : d.zero,
    whiteIn: Number.isFinite(r.whiteIn) ? r.whiteIn : d.whiteIn,
    darkIn: Number.isFinite(r.darkIn) ? r.darkIn : d.darkIn,
  };
}

/**
 * The record's layers, bottom first. A slice-1 record (one `raster`) reads as ONE paint layer, made here and never
 * stored (the record is not touched).
 */
export function patchLayers(rec) {
  if (!rec) return [];
  if (isLayered(rec)) return rec.layers.map(normalisePatchLayer);
  if (rec.raster) return [{ ...PATCH_LAYER_DEFAULTS, id: BASE_LAYER_ID, name: 'Layer 1', raster: rec.raster }];
  return [];
}

/** The patch's pixel grid { cols, rows } (its raster's, or its first layer's), or null. */
export function patchGrid(rec) {
  if (!rec) return null;
  const r = rec.raster || (isLayered(rec) ? rec.layers[0] && rec.layers[0].raster : null);
  return r && r.cols && r.rows ? { cols: r.cols, rows: r.rows } : null;
}

/** The layered shape of a record (a user action on its layers): a slice-1 record's raster becomes its first layer. */
export function layeredRecord(rec) {
  if (isLayered(rec)) return rec;
  const { raster, ...rest } = rec;
  return { ...rest, layers: patchLayers(rec) };
}

/**
 * The Pixel TEXT tool's words on the image layer it baked (owner 2026-12-27, "save a copy to edit the text" -> "Keep words,
 * re-editable"): `layer.textSource`, these fields, read through textSourceOf. ABSENT on every layer baked before (and on every
 * other layer): such a layer has no source -- no Edit text -- and reads exactly as before (AGENTS.md rule 3).
 *   words     the typed text (one line)            family / weight  the canvas font it was drawn in
 *   sizeIn    the Text tool's size (in, one em)    rotation         the Text tool's turn (degrees ccw) when it was baked
 *   at        { x, y } the anchor = the glyphs' visual centre (the tap's aim point), board inches from the centre, +Y up
 *   box       { x, y, w, h } the drawn glyphs' box in text inches (x, y from the font's baseline middle, y down), before `scale`
 *   scale     { x, y } the glyphs' scale on the board (1 when baked; a re-bake keeps the user's resize here)
 *   frame     { position, rotation, sizeIn } the patch's placement when it was (re)baked: the patch moved / turned / resized
 *             since then is the user's own edit, carried into the next re-bake
 *   turn      degrees ccw the words stand turned IN the patch (owner 2026-12-29, "I create a feature and select it to add the
 *             text into it": a text laid into a feature keeps the Text tool's turn whatever the feature's). ABSENT = 0: the words
 *             run along the patch (every text baked before: its own patch, made at its turn)
 */
export const PIXEL_TEXT_SOURCE_FIELDS = Object.freeze(['words', 'family', 'weight', 'sizeIn', 'rotation', 'at', 'box', 'scale', 'frame', 'turn']);
const finite = (...v) => v.every(Number.isFinite);
/** The layer's text source (a fresh object, every field present), or null: no words, or a field missing / not a number. */
export function textSourceOf(layer) {
  const t = layer && layer.textSource;
  if (!t || typeof t.words !== 'string' || !t.words.trim()) return null;
  const { at, box, scale, frame } = t;
  if (!at || !box || !frame || !frame.position || !frame.sizeIn || !finite(t.sizeIn, at.x, at.y, box.x, box.y, box.w, box.h, frame.position.x, frame.position.y, frame.sizeIn.w, frame.sizeIn.h)) return null;
  if (!(box.w > 0 && box.h > 0 && frame.sizeIn.w > 0 && frame.sizeIn.h > 0 && t.sizeIn > 0)) return null;
  const sc = scale && finite(scale.x, scale.y) && scale.x > 0 && scale.y > 0 ? scale : { x: 1, y: 1 };
  return {
    words: t.words, family: String(t.family || ''), weight: String(t.weight || 'normal'), sizeIn: t.sizeIn, rotation: Number.isFinite(t.rotation) ? t.rotation : 0,
    at: { x: at.x, y: at.y }, box: { x: box.x, y: box.y, w: box.w, h: box.h }, scale: { x: sc.x, y: sc.y },
    frame: { position: { x: frame.position.x, y: frame.position.y }, rotation: Number.isFinite(frame.rotation) ? frame.rotation : 0, sizeIn: { w: frame.sizeIn.w, h: frame.sizeIn.h } },
    turn: Number.isFinite(t.turn) ? t.turn : 0,
  };
}
const turnOf = (deg) => { const a = (deg * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; };
/** Where the text of source `src` (textSourceOf) stands NOW in patch `rec` (the user may have moved / turned / resized the
 *  patch since the bake): { at: [X, Y] its anchor, scale: { x, y }, rotation: the patch's, sizeIn, position, local: the anchor
 *  from the patch centre, unturned (board inches, +Y up) }. Pure. */
export function textPlacementNow(rec, src) {
  const pos = (rec && rec.position) || { x: 0, y: 0 }, rot = rec && Number.isFinite(rec.rotation) ? rec.rotation : 0;
  const size = (rec && rec.sizeIn) || src.frame.sizeIn, f = src.frame;
  const [fc, fs] = turnOf(f.rotation);
  const dx = src.at.x - f.position.x, dy = src.at.y - f.position.y;
  const k = { x: size.w / f.sizeIn.w, y: size.h / f.sizeIn.h };
  const local = { x: k.x * (dx * fc + dy * fs), y: k.y * (-dx * fs + dy * fc) };
  const [cs, sn] = turnOf(rot);
  return {
    at: [pos.x + local.x * cs - local.y * sn, pos.y + local.x * sn + local.y * cs], local,
    scale: { x: src.scale.x * k.x, y: src.scale.y * k.y }, rotation: rot, sizeIn: { w: size.w, h: size.h }, position: { x: pos.x, y: pos.y },
  };
}
/** The top layer of patch `rec` that holds a text source (its id), or null. */
export function textLayerOfPatch(rec) {
  const ls = patchLayers(rec);
  for (let i = ls.length - 1; i >= 0; i--) if (textSourceOf(ls[i])) return ls[i];
  return null;
}

/** An image layer's grey `v` (0..1) as a height in inches through `mapping` (the live mapping; never stored). */
export function mapImageValue(v, mapping) {
  const m = mapping || IMAGE_MAPPING_DEFAULTS;
  if (m.zero === 'mid') return (v - 0.5) * 2 * (v >= 0.5 ? m.whiteIn : m.darkIn);
  return v * m.whiteIn;
}

/** mapImageValue backwards (slice 5, the grey palette and the greyscale view): the grey 0..1 of height `h` (inches) through
 *  `mapping` -- one mapping mechanism. Not kept in 0..1 (a height past the white end gives > 1): the caller clamps a colour. */
export function heightToGrey(h, mapping) {
  const m = normaliseMapping(mapping);
  if (m.zero === 'mid') return 0.5 + h / (2 * (h >= 0 ? m.whiteIn : m.darkIn));
  return h / m.whiteIn;
}

/** A layer's heights from its decoded raster `data`: a paint layer's are its data; an image layer's are mapped. */
export function layerHeights(layer, data) {
  if (!data) return null;
  if (layer.kind !== 'image') return data;
  const m = normaliseMapping(layer.mapping);
  const out = new Float32Array(data.length);
  for (let k = 0; k < data.length; k++) out[k] = mapImageValue(data[k], m);
  return out;
}

/**
 * The composite of `items` ([{ heights, visible, opacity, blend }], bottom first) over `n` pixels: a new Float32Array.
 * A pixel a layer leaves at 0 is untouched by that layer (0 = transparent).
 */
export function compositeLayers(items, n) {
  const out = new Float32Array(n);
  for (const it of items) {
    if (!it || it.visible === false || !it.heights) continue;
    const a = Number.isFinite(it.opacity) ? it.opacity : 1;
    const L = it.heights;
    const blend = it.blend || 'normal';
    for (let k = 0; k < n; k++) {
      const v = L[k];
      if (v === 0 || !Number.isFinite(v)) continue;
      const o = out[k];
      if (blend === 'normal') out[k] = o * (1 - a) + v * a;
      else if (blend === 'add') out[k] = o + v * a;
      else if (blend === 'subtract') out[k] = o - v * a;
      else if (blend === 'max') out[k] = o + (Math.max(o, v) - o) * a;
      else if (blend === 'min') out[k] = o + (Math.min(o, v) - o) * a;
    }
  }
  return out;
}

// ── the composite cache: key -> Float32Array (LRU; SHARED: never write into one) ───────────────────────────────────────
export const COMPOSITE_CACHE_CAP = 8;
const _composites = new Map();
function cGet(key) { const v = _composites.get(key); if (v !== undefined) { _composites.delete(key); _composites.set(key, v); } return v; }
function cSet(key, v) { _composites.set(key, v); while (_composites.size > COMPOSITE_CACHE_CAP) _composites.delete(_composites.keys().next().value); return v; }

/**
 * What the composite of `rec` depends on, as one key: a slice-1 record's raster hash (so its pass and its picture caches
 * keep their slice-1 keys); a layered record's layers (each raster by its hash, its visibility, opacity, blend, mapping).
 */
export function compositeKey(rec) {
  if (!rec) return '';
  if (!isLayered(rec)) return rec.raster && rec.raster.h ? rec.raster.h : '';
  const g = patchGrid(rec) || { cols: 0, rows: 0 };
  const parts = patchLayers(rec).map((l) => [l.kind, l.raster && l.raster.h, l.visible, l.opacity, l.blend, l.kind === 'image' ? l.mapping : null]);
  return `L${rasterHash('layers', g.cols, g.rows, JSON.stringify(parts))}`;
}

/**
 * The composite heights of `rec` (sync), or undefined while a layer is not decoded yet. A slice-1 record's composite IS its
 * decoded raster (the same array). `override` = { layerId, data }: that layer's heights replaced (the painter's live view).
 */
export function patchComposite(rec, override = null) {
  if (!rec) return undefined;
  if (!isLayered(rec)) {
    if (override && override.layerId === BASE_LAYER_ID) return override.data;
    return rec.raster ? decodedRaster(rec.raster) : undefined;
  }
  const key = override ? null : compositeKey(rec);
  if (key) { const hit = cGet(key); if (hit) return hit; }
  const g = patchGrid(rec);
  if (!g) return undefined;
  const items = [];
  for (const l of patchLayers(rec)) {
    if (!l.visible) continue;
    const data = override && override.layerId === l.id ? override.data : (l.raster ? decodedRaster(l.raster) : undefined);
    if (!data) return undefined;
    items.push({ heights: override && override.layerId === l.id && l.kind !== 'image' ? data : layerHeights(l, data), visible: true, opacity: l.opacity, blend: l.blend });
  }
  const out = compositeLayers(items, g.cols * g.rows);
  return key ? cSet(key, out) : out;
}

/** True when the composite of `rec` can be read now. */
export const patchReady = (rec) => !!patchComposite(rec);

/** Decode every layer raster of `rec` not in the cache yet, then build its composite (so it is cached as one array). */
export async function ensurePatchDecoded(rec) {
  if (!rec) return undefined;
  if (!isLayered(rec)) return rec.raster ? ensureRasterDecoded(rec.raster) : undefined;
  const hit = patchComposite(rec);
  if (hit) return hit;
  const layers = patchLayers(rec).filter((l) => l.visible && l.raster);
  const datas = await Promise.all(layers.map((l) => ensureRasterDecoded(l.raster)));
  const key = compositeKey(rec);
  const again = cGet(key);
  if (again) return again;
  const g = patchGrid(rec);
  const out = compositeLayers(layers.map((l, i) => ({ heights: layerHeights(l, datas[i]), visible: true, opacity: l.opacity, blend: l.blend })), g.cols * g.rows);
  return cSet(key, out);
}

/** Every stored raster of `rec` (the record's own, or each layer's): the history blob store and the size readout read it. */
export const patchRasters = (rec) => (rec ? (isLayered(rec) ? rec.layers.map((l) => l && l.raster).filter(Boolean) : rec.raster ? [rec.raster] : []) : []);

export function _resetCompositeCacheForTests() { _composites.clear(); }
