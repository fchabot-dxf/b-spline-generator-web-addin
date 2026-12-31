/**
 * SE11 — pure filter that decides which vector elements drape onto the
 * 3D relief. No Three.js, no canvas, no editor object: takes the layer
 * roster + an already-serialized sketch SVG string (editor.save()'s
 * output — a full `<svg viewBox="0 0 mW mH">` document, board-sized,
 * `data-layer` on every child) and returns a new SVG string of just the
 * qualifying elements, same viewBox. Rendering that string to a canvas
 * texture is the caller's job (core/preview/index.js) — this module only
 * decides WHAT gets drawn.
 *
 * Rule (Fred, SE11f final): draping is now INDEPENDENT of carving — a
 * layer's vectors drape when `visible && showColor` (T27's `showsColor`,
 * editor/layers.js), not `isCarved(l) && showColor` (SE11c/SE11e's rule).
 * Carving (`isCarved`) and painting (`showsColor`) are two separate
 * gates Fred can toggle independently: 3D off + palette on now paints
 * the drape flat on the un-carved relief instead of showing nothing.
 * Reads the rule through T27's own `showsColor` instead of re-stating
 * visible+showColor here — the one place the compound rule lives, per
 * that file's own header ("every gate... reads a layer through these,
 * never a raw check of its own, so the rule can't drift").
 */
import { showsColor } from '../../editor/layers.js';
import { BACK_VIEW } from '../stamp/placement.js';
import { BRICK_GEN_ATTR } from '../../editor/editor-brick-tool.js';

/** The drape's two SIDES (Fred 2026-12-28): the top's paint (every layer but the back features) and the back's (the back
 *  features only: carved in the back, drawn as the back is seen -- core/preview/index.js setBackDrape mirrors it on). */
export const DRAPE_SIDES = Object.freeze(['top', 'back']);
const isBackLayer = (layer) => !!layer && layer.placement === BACK_VIEW.placement;
function layerQualifies(layer, side = 'top') {
  return showsColor(layer) && isBackLayer(layer) === (side === 'back');
}
/** The board has back features (any layer carved in the back, coloured or not): the top's paint then stays off the back. */
export const hasBackLayers = (editorLayers) => (editorLayers || []).some(isBackLayer);

/** An element's SE9 color: whichever of stroke/fill is real, stroke
 *  preferred — same read order as properties-shape.js's
 *  _currentElementColor, since it's the same "one color per element"
 *  fact being read back here. */
function elementColor(el) {
  const stroke = el.getAttribute('stroke');
  if (stroke && stroke !== 'none') return stroke.toLowerCase();
  const fill = el.getAttribute('fill');
  if (fill && fill !== 'none') return fill.toLowerCase();
  return null;
}

/**
 * @param {Array<{id:*, visible?:boolean, carve?:boolean, showColor?:boolean}>} editorLayers
 * @param {string} sketchSvg - editor.save()'s full SVG document string.
 * @param {object} [opts] - css: the brick palette's rules; side: 'top' | 'back'; cover: where the bricks still show
 *   ({ shown, nx, nz }, coverMasks below; absent / nothing hidden = the drape exactly as before).
 * @returns {string} a board-sized SVG string of only the qualifying,
 *   coloured elements, or "" when nothing qualifies (caller treats that
 *   as "no drape" — the model looks exactly as today).
 */
export function buildDrapeSvg(editorLayers, sketchSvg, { css = '', side = 'top', cover = null } = {}) {
  if (!sketchSvg) return '';

  let doc;
  try {
    doc = new DOMParser().parseFromString(sketchSvg, 'image/svg+xml');
  } catch {
    return '';
  }
  const root = doc.documentElement;
  if (!root || root.nodeName === 'parsererror') return '';

  const qualifyingIds = new Set(
    (editorLayers || []).filter((l) => layerQualifies(l, side)).map(l => String(l.id))
  );
  // A colour-off layer draws NOTHING here (main app 3D/2D drape and the Fusion decal alike; Fred 2026-12-26). Its outline is the EDITOR's own
  // (styles/editor.css .layer-no-color), not this drape's.
  if (qualifyingIds.size === 0) return '';

  const kept = [];
  for (const ch of Array.from(root.children)) {
    const lid = ch.getAttribute('data-layer');
    if (lid == null) continue;
    if (!qualifyingIds.has(String(lid))) continue;
    const color = elementColor(ch);
    if (!color) continue;
    kept.push(ch);
  }
  if (kept.length === 0) return '';

  const viewBox = root.getAttribute('viewBox') || '0 0 1 1';
  const width = root.getAttribute('width') || '1';
  const height = root.getAttribute('height') || '1';
  const serializer = new XMLSerializer();
  // BRICK COLOUR ONLY WHERE THE BRICKS ARE REAL: a layer's brick + joint nodes drawn through its `cover` mask (coverMasks)
  const masks = coverMasks(cover, viewBox, kept);
  const maskOf = (el) => (masks && el.getAttribute(BRICK_GEN_ATTR) === '1' ? masks.idOf.get(String(el.getAttribute('data-layer'))) || null : null);
  let body = '';
  for (let i = 0; i < kept.length;) { // a run of one layer's masked nodes in one group: the drawing order is kept
    const id = maskOf(kept[i]);
    let j = i + 1;
    while (j < kept.length && maskOf(kept[j]) === id) j++;
    const run = kept.slice(i, j).map(el => serializer.serializeToString(el)).join('');
    body += id ? `<g mask="url(#${id})">${run}</g>` : run;
    i = j;
  }
  // the brick palette (core/bricks/palette.js paletteCss, the Colour look): the same rules as the 2D view's, in this SVG
  const inner = (css ? `<style>${css}</style>` : '') + (masks ? masks.defs : '') + body;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" preserveAspectRatio="none">${inner}</svg>`;
}

/**
 * BRICK COLOUR ONLY WHERE THE BRICKS ARE REAL (Fred 2026-12-31: "joints painted only when they're real, same with the actual
 * bricks too"). `cover` = { shown: { [layerId]: Float32Array(nx * nz) }, nx, nz } -- the rebuild's lastResult.brickShown
 * (core/engine/rebuild.js brickShownOf: per layer, how much of its bricks still shows past the later Cover features, the Cover
 * rule's own weight) and its grid. Each such layer that has brick nodes in the drape gets a luminance <mask>: its grid as an
 * nx x nz grey image (255 = shown, 0 = covered), each pixel centred on its grid point's board position (column i -> x, row j
 * -> y flipped: row 0 = the board's bottom, core/coords.js gridRowToRasterPx), smoothed between them by the renderer -- so a
 * covered point shows what is under the bricks in the drape (the terrain's own colour where nothing is), blended by the
 * weight at a soft edge. -> { defs, idOf: Map(layerId -> mask id) }, or null (nothing hidden: the drape exactly as before).
 */
/** The `cover` a build's result gives the drape (main/app-init.js refreshDrape, core/stamp/decal-png.js decalDrapeSvg): its
 *  brickShown and grid, or null (no build yet / a result without the field). */
export const drapeCoverOf = (result) => (result && result.brickShown ? { shown: result.brickShown, nx: result.nx, nz: result.nz } : null);

function coverMasks(cover, viewBox, kept) {
  if (!cover || !cover.shown || !(cover.nx > 1) || !(cover.nz > 1)) return null;
  const { nx, nz } = cover;
  const withBricks = new Set(kept.filter((el) => el.getAttribute(BRICK_GEN_ATTR) === '1').map((el) => String(el.getAttribute('data-layer'))));
  const [vx, vy, vw, vh] = viewBox.split(/[\s,]+/).map(Number);
  if (![vx, vy, vw, vh].every(Number.isFinite)) return null;
  const dx = vw / (nx - 1), dy = vh / (nz - 1);
  const idOf = new Map();
  let defs = '';
  for (const [lid, grid] of Object.entries(cover.shown)) {
    if (!withBricks.has(String(lid)) || !grid || grid.length !== nx * nz) continue;
    const id = `drape-cover-${idOf.size}`;
    idOf.set(String(lid), id);
    // the region: the board and a board's width / height around it all shown (white), the image over the board
    defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="${vx - vw}" y="${vy - vh}" width="${3 * vw}" height="${3 * vh}" color-interpolation="sRGB">`
      + `<rect x="${vx - vw}" y="${vy - vh}" width="${3 * vw}" height="${3 * vh}" fill="#fff"/>`
      + `<image data-drape-cover="1" x="${vx - dx / 2}" y="${vy - dy / 2}" width="${vw + dx}" height="${vh + dy}" preserveAspectRatio="none" href="data:image/bmp;base64,${greyBmpBase64(grid, nx, nz)}"/></mask>`;
  }
  return idOf.size ? { defs: `<defs>${defs}</defs>`, idOf } : null;
}

/** An nx x nz 8-bit grey BMP of `grid` (0..1 -> 0..255), base64. BMP rows are stored bottom-up: stored row j = grid row j
 *  (row 0 = the board's bottom, the image's last row). */
function greyBmpBase64(grid, nx, nz) {
  const stride = Math.ceil(nx / 4) * 4, pal = 256 * 4, off = 14 + 40 + pal, size = off + stride * nz;
  const b = new Uint8Array(size), v = new DataView(b.buffer);
  b[0] = 0x42; b[1] = 0x4d; v.setUint32(2, size, true); v.setUint32(10, off, true);
  v.setUint32(14, 40, true); v.setInt32(18, nx, true); v.setInt32(22, nz, true); v.setUint16(26, 1, true); v.setUint16(28, 8, true);
  v.setUint32(34, stride * nz, true); v.setUint32(46, 256, true);
  for (let i = 0; i < 256; i++) { b[54 + i * 4] = i; b[55 + i * 4] = i; b[56 + i * 4] = i; }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) b[off + j * stride + i] = Math.round(grid[j * nx + i] * 255);
  let s = '';
  for (let k = 0; k < size; k += 0x8000) s += String.fromCharCode.apply(null, b.subarray(k, k + 0x8000));
  return btoa(s);
}

/**
 * SE11c: the drape appeared mirrored front↔back relative to the carve —
 * SE11's `texture.flipY = false` was set by reasoning about WebGL's UV
 * convention, not checked against anything, and got it backwards.
 * SE11c's FIRST attempt (also by reasoning, flipping the guess to `true`)
 * couldn't be trusted either — two wrong reasoning passes on the same
 * question is a sign to stop reasoning and go measure. Settled
 * EMPIRICALLY instead, with data, because Fusion itself was
 * session-suspended (an Autodesk account conflict, external to this
 * repo) and unavailable for a live screenshot: `scripts/smoke-editor.mjs`'s
 * `drape-align` mode draws the same asymmetric L (top + left strokes),
 * diffs the height field before/after to find the REAL carved vertices
 * (grounded in what the carve pipeline actually did, not a guess at
 * which cells the L "should" cover), and for each one reads the drape
 * texture colour at the pixel `sampleRowForV` below predicts — for BOTH
 * flipY values, plus each vertex's Y-mirrored counterpart as a control.
 * Result (isolating the confident carve core from the stamp's own edge
 * falloff, threshold 0.1 of 25521 cells): flipY=true → 100% of carved
 * vertices read red, only 66% of their mirrors do; flipY=false is the
 * exact inverse (66% real, 100% mirror — matching the mirror BETTER than
 * the real position, i.e. provably flipped). `true` is the one that
 * matches the real carve.
 *
 * Note for whoever next assumes "top-left SVG (y=0) must land at the
 * heightfield's j=0 row" (the earlier, plausible-sounding but apparently
 * incomplete reasoning behind the original `false`): this measurement
 * says otherwise — see sampleRowForV's own doc below. Something earlier
 * in the height-field pipeline (outside this module, not re-traced here)
 * evidently already flips j relative to SVG y; this constant just makes
 * the DRAPE agree with whatever that pipeline actually does, verified
 * against its real output rather than re-derived from its source.
 */
export const DRAPE_TEXTURE_FLIPY = true;

/**
 * Pure model of "given UV v, texture height texH, and flipY, which
 * texture row does the GPU sample" — NOT called by production code (the
 * GPU does the real sampling); exists so DRAPE_TEXTURE_FLIPY's
 * correctness is a checkable fact instead of a comment. The formula
 * itself is the one validated by the drape-align measurement above
 * (v=1 samples row 0 when flipY=true — the empirically-confirmed
 * mapping, not an independently re-derived WebGL spec reading).
 */
export function sampleRowForV(v, texH, flipY) {
  const rowFrac = flipY ? (1 - v) : v;
  return Math.round(rowFrac * (texH - 1));
}

/**
 * SE11e amend (Fred): the drape showed pale/white banding on steep
 * groove walls — a non-power-of-two drape canvas (the original
 * `nx * 4` / `nz * 4` sizing landed on ordinary numbers like 564×724)
 * silently disables WebGL mipmap generation for that texture, so a
 * steeply-angled wall (many texels compressed into one screen pixel)
 * falls back to a single, aliased sample instead of a properly
 * mip-filtered average — the exact "half-painted texel" symptom
 * reported. Rounding UP to the next power of two guarantees mipmaps
 * actually generate, in both WebGL1 and WebGL2, regardless of the
 * board's own grid resolution.
 */
export function nextPow2(n) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(1, n))));
}

/**
 * H23 item 67: the ONE shared colour source for "what does the artwork look
 * like at this point on the board" — the top surface (via the drape overlay
 * mesh's own texture map, GPU-sampled) and the new side-wall/rim colouring
 * both need this same answer, and this is the single place that computes it
 * in JS rather than on the GPU, so there is one sampler, not two pipelines.
 *
 * `canvas` is duck-typed (`width`/`height`/`getContext('2d')`) so this is
 * testable with a plain fake, no real `<canvas>` needed (`getContext('2d')`
 * returns null in vitest/happy-dom — see drape-mesh.test.js's own note).
 * `u`/`v` follow the SAME convention the terrain mesh's own uv attribute
 * uses (buildHeightField, terrain-mesh.js) — `sampleRowForV` is the same,
 * already-measured v->row mapping the GPU itself uses (DRAPE_TEXTURE_FLIPY
 * above); u->column has no such flip (never measured otherwise).
 *
 * Returns `{ r, g, b }` in 0..1 (matching the vertex-colour convention
 * elsewhere in this codebase, e.g. the thinness heat-map's own `col.fill`)
 * or `null` when there's no canvas, or the sampled pixel is fully
 * transparent (no artwork at that point — the caller's cue to fall back to
 * the plain wood/heat-map colour it would have used before this item).
 */
export function sampleDrapeUV(canvas, u, v) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const w = canvas.width, h = canvas.height;
  if (!(w > 0) || !(h > 0)) return null;
  const col = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
  const row = Math.min(h - 1, Math.max(0, sampleRowForV(v, h, DRAPE_TEXTURE_FLIPY)));
  const px = ctx.getImageData(col, row, 1, 1).data;
  if (px[3] === 0) return null;
  return { r: px[0] / 255, g: px[1] / 255, b: px[2] / 255 };
}
