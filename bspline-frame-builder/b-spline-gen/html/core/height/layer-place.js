/**
 * height/layer-place.js -- a Pixel LAYER's placement and its render from source (Fred 2026-12-29: "In Pixel I'd like to
 * transform the text layers with the cursor ... and all the Pixel layers"). Pure: no DOM, no stored record written here.
 * main/height-panel.js runs the Select tool's box (move / scale / turn) through it.
 *
 * A layer's PLACE = where its picture stands now: { kind, at: [X, Y] its centre (board inches, +Y up), sizeIn: { w, h } its
 * size at scale 1, scale: { x, y }, turn: degrees ccw IN the patch, rot: the patch's own turn }. Read from, in order:
 *  - a Pixel TEXT's words (layer.textSource, core/height/compose.js): kind 'text' -- a new place RE-BAKES the words;
 *  - its transform (layer.xform, core/height/layer.js PIXEL_LAYER_PLACE_DEFAULTS) while it is fresh: kind 'vector' (a
 *    layer.vectorSource: re-rasterised at the new size) or 'raster' (rendered from layer.sourceRaster);
 *  - else its CONTENT: the box of its pixels that are not its "no change" grey, turn 0, scale 1 (kind 'raster').
 * A new place is rendered from the SOURCE, never from the raster an earlier transform made: a transform never degrades with
 * repetition. Unscaled, unturned, at a whole-pixel offset, the render is an exact copy (no resampling): a move keeps every value,
 * and a turn and the turn back give the original raster bit for bit.
 */
import { textSourceOf, textPlacementNow } from './compose.js';
import { layImageIntoGrid } from './import.js';
import { pictureCorners } from './layer.js';

const EPS = 1e-9;
const finite = (...v) => v.every(Number.isFinite);
const rad = (deg) => (deg * Math.PI) / 180;
/** A turn in (-180, 180], a hair from 0 read as 0 (a turn and the turn back by hand land on exactly 0). */
export const normTurn = (deg) => { let t = ((deg % 360) + 540) % 360 - 180; if (t === -180) t = 180; return Math.abs(t) < 1e-7 ? 0 : t; };

/** The layer's transform (layer.xform) when it is FRESH (rasterH = its raster's h) and whole, else null (absent / stale). */
export function xformOf(layer) {
  const x = layer && layer.xform;
  if (!x || !layer.raster || x.rasterH !== layer.raster.h) return null;
  const { at, sizeIn, scale, frame } = x;
  if (!at || !sizeIn || !scale || !frame || !frame.position || !frame.sizeIn) return null;
  if (!finite(at.x, at.y, sizeIn.w, sizeIn.h, scale.x, scale.y, frame.position.x, frame.position.y, frame.sizeIn.w, frame.sizeIn.h)) return null;
  if (!(sizeIn.w > 0 && sizeIn.h > 0 && frame.sizeIn.w > 0 && frame.sizeIn.h > 0)) return null;
  return {
    at: { x: at.x, y: at.y }, sizeIn: { w: sizeIn.w, h: sizeIn.h }, scale: { x: scale.x, y: scale.y }, turn: Number.isFinite(x.turn) ? x.turn : 0,
    frame: { position: { x: frame.position.x, y: frame.position.y }, rotation: Number.isFinite(frame.rotation) ? frame.rotation : 0, sizeIn: { w: frame.sizeIn.w, h: frame.sizeIn.h } },
    rasterH: x.rasterH,
  };
}

/** True when `v` is not the layer's "no change" grey `zero` (0 on a paint layer / a Black = 0 image; mid-grey on a Mid-grey =
 *  0 image, whose u16 level is a hair off 0.5). */
export const isContent = (v, zero) => Number.isFinite(v) && (zero ? Math.abs(v - zero) > 1e-4 : v !== 0);

/** The box { c0, r0, c1, r1 } (inclusive, raster rows bottom first) of the pixels of `data` (cols x rows) that carry something,
 *  or null. */
export function contentExtent(data, cols, rows, zero = 0) {
  let c0 = cols, r0 = rows, c1 = -1, r1 = -1;
  for (let r = 0; r < rows; r++) {
    const o = r * cols;
    for (let c = 0; c < cols; c++) {
      if (!isContent(data[o + c], zero)) continue;
      if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r;
    }
  }
  return c1 < 0 ? null : { c0, r0, c1, r1 };
}

/** `data` (cols wide) cropped to `box`: { values, cols, rows } (raster order). */
export function cropGrid(data, cols, box) {
  const w = box.c1 - box.c0 + 1, h = box.r1 - box.r0 + 1, out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) out.set(data.subarray((r + box.r0) * cols + box.c0, (r + box.r0) * cols + box.c0 + w), r * w);
  return { values: out, cols: w, rows: h };
}

/** The patch `p` (a PLACED record: position, rotation, sizeIn) frame helpers: board <-> its own unturned frame. */
export function patchFrame(p) {
  const a = rad(p.rotation || 0), cs = Math.cos(a), sn = Math.sin(a);
  return {
    toLocal: (X, Y) => { const dx = X - p.position.x, dy = Y - p.position.y; return [cs * dx + sn * dy, -sn * dx + cs * dy]; },
    toBoard: (u, v) => [p.position.x + u * cs - v * sn, p.position.y + u * sn + v * cs],
  };
}

/**
 * The PLACE of layer `layer` of placed patch `p` (see the header), or null (no content). `grid` = { cols, rows } the patch's;
 * `extent(layer)` -> the layer's content box in patch pixels (the caller decodes and caches; null = unknown / empty).
 */
export function placeOf(p, layer, grid, extent) {
  if (!layer) return null;
  const src = textSourceOf(layer);
  if (src) {
    const now = textPlacementNow(p, src);
    return { kind: 'text', at: now.at, sizeIn: { w: src.box.w, h: src.box.h }, scale: now.scale, turn: src.turn, rot: p.rotation || 0 };
  }
  const xf = xformOf(layer);
  if (xf) {
    const now = textPlacementNow(p, xf); // the same "said against the frame it was made in" rule as the words'
    return { kind: layer.vectorSource ? 'vector' : 'raster', at: now.at, sizeIn: xf.sizeIn, scale: now.scale, turn: xf.turn, rot: p.rotation || 0, fromSource: true };
  }
  const box = grid && extent ? extent(layer) : null;
  if (!box) return null;
  const pu = p.sizeIn.w / grid.cols, pv = p.sizeIn.h / grid.rows;
  const u = -p.sizeIn.w / 2 + ((box.c0 + box.c1 + 1) / 2) * pu, v = -p.sizeIn.h / 2 + ((box.r0 + box.r1 + 1) / 2) * pv;
  return { kind: 'raster', at: patchFrame(p).toBoard(u, v), sizeIn: { w: (box.c1 - box.c0 + 1) * pu, h: (box.r1 - box.r0 + 1) * pv }, scale: { x: 1, y: 1 }, turn: 0, rot: p.rotation || 0, box };
}

/** The four board corners of place `q` (bottom-left, bottom-right, top-right, top-left of the picture). */
export const placeCorners = (q) => pictureCorners({ x: q.at[0], y: q.at[1] }, q.rot + q.turn, q.sizeIn.w * q.scale.x, q.sizeIn.h * q.scale.y);
/** Board point (X, Y) in place `q`'s picture frame: [u, v] from its centre along its own axes (board inches). */
export function inPicture(q, X, Y) {
  const a = rad(q.rot + q.turn), cs = Math.cos(a), sn = Math.sin(a), dx = X - q.at[0], dy = Y - q.at[1];
  return [cs * dx + sn * dy, -sn * dx + cs * dy];
}
/** Board point (X, Y) is on place `q`'s picture (edges included). */
export const insidePlace = (q, X, Y) => { const [u, v] = inPicture(q, X, Y); return Math.abs(u) <= (q.sizeIn.w * Math.abs(q.scale.x)) / 2 + EPS && Math.abs(v) <= (q.sizeIn.h * Math.abs(q.scale.y)) / 2 + EPS; };

/**
 * Place `q0` moved by the board vector [dX, dY], snapped to whole pixels of the patch (pitch { u, v }, along its own axes): a
 * move never resamples. -> a new place.
 */
export function movedPlace(q0, dX, dY, pitch) {
  const a = rad(q0.rot), cs = Math.cos(a), sn = Math.sin(a);
  const du = Math.round((cs * dX + sn * dY) / pitch.u) * pitch.u, dv = Math.round((-sn * dX + cs * dY) / pitch.v) * pitch.v;
  return { ...q0, at: [q0.at[0] + du * cs - dv * sn, q0.at[1] + du * sn + dv * cs] };
}
/**
 * Place `q0` scaled by { x, y } along its own axes with board point `anchor` = [X, Y] kept where it is (a corner handle's
 * opposite corner; the centre for a plain scale). -> a new place.
 */
export function scaledPlace(q0, f, anchor = q0.at) {
  const a = rad(q0.rot + q0.turn), cs = Math.cos(a), sn = Math.sin(a);
  const dx = q0.at[0] - anchor[0], dy = q0.at[1] - anchor[1];
  const cu = (cs * dx + sn * dy) * f.x, cv = (-sn * dx + cs * dy) * f.y;
  return { ...q0, scale: { x: q0.scale.x * f.x, y: q0.scale.y * f.y }, at: [anchor[0] + cu * cs - cv * sn, anchor[1] + cu * sn + cv * cs] };
}
/** Place `q0` turned `deg` degrees ccw about its centre. -> a new place. */
export const turnedPlace = (q0, deg) => ({ ...q0, turn: normTurn(q0.turn + deg) });

/** The transform record (layer.xform) that says place `q` against placed patch `p`, for a raster with hash `rasterH`. */
export const xformRecord = (q, p, rasterH) => ({
  at: { x: q.at[0], y: q.at[1] }, sizeIn: { w: q.sizeIn.w, h: q.sizeIn.h }, scale: { x: q.scale.x, y: q.scale.y }, turn: normTurn(q.turn),
  frame: { position: { x: p.position.x, y: p.position.y }, rotation: p.rotation || 0, sizeIn: { w: p.sizeIn.w, h: p.sizeIn.h } }, rasterH,
});

/**
 * THE render of a source picture into a patch grid at place `q`. `src` = { values, cols, rows } raster order (row 0 = the
 * bottom; `topFirst`: row 0 = the top, a freshly drawn picture -- never the exact path), the source's pixels covering q.sizeIn at scale 1; `p` the placed patch, `grid` = { cols, rows } its grid; `zero` the
 * layer's "no change" grey (filled where the picture is not). -> { values, lost } -- `lost`: on the exact path, how many
 * content pixels fell off the grid (else null).
 * Exact path (no resampling): scale 1 both ways, turn 0, the source's pitch = the grid's, a whole-pixel offset. Else the picture
 * is laid through core/height/import.js layImageIntoGrid (THE rule a picture joins a patch at its spot), from the source.
 */
export function renderPlace(src, q, p, grid, zero = 0) {
  const { cols, rows } = grid;
  const pu = p.sizeIn.w / cols, pv = p.sizeIn.h / rows;
  const [lu, lv] = patchFrame(p).toLocal(q.at[0], q.at[1]);
  const w = q.sizeIn.w * q.scale.x, h = q.sizeIn.h * q.scale.y;
  const out = new Float32Array(cols * rows);
  if (zero) out.fill(zero);
  const left = (lu - w / 2 + p.sizeIn.w / 2) / pu, bottom = (lv - h / 2 + p.sizeIn.h / 2) / pv;
  const L = Math.round(left), B = Math.round(bottom);
  const exact = !src.topFirst && normTurn(q.turn) === 0 && Math.abs(w - src.cols * pu) < 1e-7 && Math.abs(h - src.rows * pv) < 1e-7 && Math.abs(left - L) < 1e-6 && Math.abs(bottom - B) < 1e-6;
  if (exact) {
    let lost = 0;
    for (let r = 0; r < src.rows; r++) {
      const R = r + B, offR = R < 0 || R >= rows;
      for (let c = 0; c < src.cols; c++) {
        const v = src.values[r * src.cols + c], C = c + L;
        if (offR || C < 0 || C >= cols) { if (isContent(v, zero)) lost++; continue; }
        out[R * cols + C] = v;
      }
    }
    return { values: out, lost };
  }
  // the picture as an image (row 0 = the top), relative to the layer's zero (outside the picture lays 0 = no change)
  const img = { width: src.cols, height: src.rows, values: new Float32Array(src.cols * src.rows) };
  for (let r = 0; r < src.rows; r++) {
    const from = (src.topFirst ? r : src.rows - 1 - r) * src.cols;
    for (let c = 0; c < src.cols; c++) img.values[r * src.cols + c] = src.values[from + c] - zero;
  }
  const laid = layImageIntoGrid(img, { local: { x: lu, y: lv }, w, h, turn: normTurn(q.turn) }, { cols, rows, sizeIn: p.sizeIn });
  if (zero) for (let k = 0; k < laid.length; k++) laid[k] += zero;
  return { values: laid, lost: null };
}

/**
 * The live view of a gesture: `base` (the layer's pixels at its start, cols x rows of placed patch `p`) with its picture moved
 * from place `q0` to place `q1` -- each grid pixel inside q1 samples base where it was in q0 (bilinear), the rest is `zero`.
 * Written into `out`. A preview only: the commit renders from the source (renderPlace / a re-bake).
 */
export function previewPlace(base, p, grid, q0, q1, zero, out) {
  const { cols, rows } = grid;
  const pu = p.sizeIn.w / cols, pv = p.sizeIn.h / rows, F = patchFrame(p);
  out.fill(zero);
  const w0 = q0.sizeIn.w * q0.scale.x, h0 = q0.sizeIn.h * q0.scale.y, w1 = q1.sizeIn.w * q1.scale.x, h1 = q1.sizeIn.h * q1.scale.y;
  if (!(Math.abs(w1) > EPS && Math.abs(h1) > EPS)) return out;
  const a0 = rad(q0.rot + q0.turn), c0 = Math.cos(a0), s0 = Math.sin(a0);
  // grid pixel (c, r) -> its board point -> its fractions in q1 -> the board point at those fractions in q0 -> base pixel
  const map = (c, r) => {
    const [X, Y] = F.toBoard(-p.sizeIn.w / 2 + (c + 0.5) * pu, -p.sizeIn.h / 2 + (r + 0.5) * pv);
    const [u, v] = inPicture(q1, X, Y), fu = u / w1, fv = v / h1;
    const U = fu * w0, V = fv * h0, X0 = q0.at[0] + U * c0 - V * s0, Y0 = q0.at[1] + U * s0 + V * c0;
    const [lu, lv] = F.toLocal(X0, Y0);
    return [(lu + p.sizeIn.w / 2) / pu - 0.5, (lv + p.sizeIn.h / 2) / pv - 0.5, fu, fv];
  };
  // the map is affine: three points give it
  const o = map(0, 0), ex = map(1, 0), ey = map(0, 1);
  const d = (i) => [ex[i] - o[i], ey[i] - o[i]];
  const [dcx, dcy] = d(0), [drx, dry] = d(1), [dux, duy] = d(2), [dvx, dvy] = d(3);
  // only the grid box round q1's corners
  let cmin = cols, cmax = -1, rmin = rows, rmax = -1;
  for (const [X, Y] of placeCorners(q1)) {
    const [lu, lv] = F.toLocal(X, Y), c = (lu + p.sizeIn.w / 2) / pu, r = (lv + p.sizeIn.h / 2) / pv;
    cmin = Math.min(cmin, Math.floor(c) - 1); cmax = Math.max(cmax, Math.ceil(c) + 1); rmin = Math.min(rmin, Math.floor(r) - 1); rmax = Math.max(rmax, Math.ceil(r) + 1);
  }
  cmin = Math.max(0, cmin); rmin = Math.max(0, rmin); cmax = Math.min(cols - 1, cmax); rmax = Math.min(rows - 1, rmax);
  for (let r = rmin; r <= rmax; r++) {
    for (let c = cmin; c <= cmax; c++) {
      const fu = o[2] + dux * c + duy * r, fv = o[3] + dvx * c + dvy * r;
      if (Math.abs(fu) > 0.5 || Math.abs(fv) > 0.5) continue;
      const sc = o[0] + dcx * c + dcy * r, sr = o[1] + drx * c + dry * r;
      if (sc < -0.5 || sr < -0.5 || sc > cols - 0.5 || sr > rows - 0.5) continue;
      const cc = Math.min(Math.max(sc, 0), cols - 1), rr = Math.min(Math.max(sr, 0), rows - 1);
      const ca = Math.floor(cc), ra = Math.floor(rr), cb = Math.min(ca + 1, cols - 1), rb = Math.min(ra + 1, rows - 1), fc = cc - ca, fr = rr - ra;
      out[r * cols + c] = (base[ra * cols + ca] * (1 - fc) + base[ra * cols + cb] * fc) * (1 - fr) + (base[rb * cols + ca] * (1 - fc) + base[rb * cols + cb] * fc) * fr;
    }
  }
  return out;
}
