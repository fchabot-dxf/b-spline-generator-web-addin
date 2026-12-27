/**
 * editor/editor-pixel-text.js -- the Pixel TEXT tool's bake (owner 2026-12-26: "keep vector editable and bake pixel"; "a text
 * tool in the Pixel editor ... type text or emoji, and it's drawn straight into a Pixel patch in your device's font").
 * The user taps the board (main/height-panel.js, the 'text' HEIGHT_TOOLS row), types in a real focused input, and on commit
 * the text is drawn on a canvas with the device's own fonts and becomes a new Pixel patch -- through the SAME two steps the
 * emoji burn's 'As shown on this device' > 'Convert to Pixel' uses (editor/editor-emoji-burn.js paintDeviceGlyphs, overBlack;
 * main/height-panel.js addImagePatch), not a second rasteriser. ONE undo removes the patch. Vector text is untouched.
 *
 * Re-editable (owner 2026-12-27: "pixel text burning happens too fast, I still need time to adjust the image, at least save it
 * as large so I can resize, or save a copy to edit the text?" -> "Keep words, re-editable"):
 *  - SHARP: the patch is baked at PIXEL_TEXT_SHARP.factor x the Pixel density (300 px/in), so the patch resized up to 3x still
 *    has 100 px/in -- the carve's own density -- under it (the raster IS the large copy; a resize stretches the patch's grid).
 *    A very large text gets less (never under 100 px/in, as before): its grid stays under PIXEL_TEXT_SHARP.maxPx (phone memory).
 *  - its WORDS: the image layer keeps `textSource` (core/height/compose.js PIXEL_TEXT_SOURCE_FIELDS); the row menu's 'Edit text'
 *    or a double-tap with the Text tool reopens the input with them, and Enter re-bakes INTO THE SAME LAYER (rebakePixelText):
 *    the user's move / turn / resize of the patch since the bake is kept. ONE undo step puts the old words and pixels back.
 */
import { showToast } from '../core/toast.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { greyImage, resampleToGrid } from '../core/height/import.js';
import { HEIGHT_PX_PER_IN, normaliseHeightLayer } from '../core/height/layer.js';
import { patchLayers, patchGrid, textSourceOf } from '../core/height/compose.js';
import { paintDeviceGlyphs, overBlack, DEVICE_GLYPH_PX } from './editor-emoji-burn.js';

/** The font the text is drawn in: the device's sans, then whatever emoji font it has (the same fallback the editor shows). */
export const PIXEL_TEXT_FAMILY = 'Arial, "Helvetica Neue", sans-serif';
export const PIXEL_TEXT_WEIGHT = 'normal';
/** How sharp a bake is: `factor` x the Pixel density (HEIGHT_PX_PER_IN), so a 3x resize still has 100 px/in; `maxPx` = the most
 *  grid pixels one text patch gets (2 M: 4 MB stored at 16 bits, 8 MB decoded) -- a larger text gets a lower density, never
 *  under HEIGHT_PX_PER_IN (the bake before). Measured: tests/pixel-text-edit.test.js (edge width after a 3x resize). */
export const PIXEL_TEXT_SHARP = Object.freeze({ factor: 3, maxPx: 2000000 });

/** The browser's pieces (a test passes stand-ins with the same shapes). */
export const PIXEL_TEXT_DEPS = Object.freeze({
  paintDeviceGlyphs,
  heightPanel: () => import('../main/height-panel.js'),
});

/** The bake's density (px per board inch) for a patch of board size `sizeIn` = { w, h }. */
export function pixelTextDensity(sizeIn) {
  const base = HEIGHT_PX_PER_IN, area = Math.max(1e-9, sizeIn.w * sizeIn.h);
  return Math.max(base, Math.min(base * PIXEL_TEXT_SHARP.factor, Math.sqrt(PIXEL_TEXT_SHARP.maxPx / area)));
}

const turn = (deg) => { const a = (deg * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; };
/** THE anchor rule (owner 2026-12-27, "match what the user sees in the input box"): the drawn glyphs' VISUAL CENTRE (their
 *  box's centre) sits on the anchor -- the tap's aim point, where the input box was centred while typing (height-panel.js
 *  openTextBox). The bake and every re-bake place through it. `box` (text inches, y down) scaled `S` = { x, y }, anchor at
 *  board point A = [X, Y] (+Y up), turned `rotation` degrees counter-clockwise about it. (Was: the baseline's middle on the
 *  anchor, the patch ~0.2 in above it for 0.6 in text -- and on touch the anchor was the marker 40 px above the finger
 *  while the box sat at the finger: ~0.8 in off on the iPad.) */
function placeFromAnchor(box, [X, Y], rotation, S) {
  return { position: { x: X, y: Y }, rotation: rotation || 0, sizeIn: { w: S.x * box.w, h: S.y * box.h } };
}
/** A drawn glyph's box (text units = inches, y down) as a Pixel patch's placement, its visual centre on board point [X, Y]
 *  (inches from the centre, +Y up), turned `rotation` degrees counter-clockwise about it. */
export function pixelTextPlacement(box, at, rotation = 0) {
  return placeFromAnchor(box, at, rotation, { x: 1, y: 1 });
}

/** The text drawn by the device: `words` at `font` = { sizeIn, family, weight }, with at least `needPxPerIn(box)` canvas px per
 *  text inch (box = the glyph box in text inches). { g (paintDeviceGlyphs' shape), img (its grey) }. */
async function drawWords(words, font, needPxPerIn, deps) {
  const ask = (px) => deps.paintDeviceGlyphs({ text: words, family: font.family, weight: font.weight, fontSize: font.sizeIn, anchor: 'middle', hanging: false, px });
  let g = await ask(DEVICE_GLYPH_PX);
  if (!g || !g.width || !g.height) throw new Error('this device drew nothing for it');
  const need = needPxPerIn(g.box);
  if (DEVICE_GLYPH_PX / font.sizeIn < need) { // a large text: drawn again finer, so the grid never reads an upsampled canvas
    const g2 = await ask(Math.ceil(need * font.sizeIn));
    if (g2 && g2.width && g2.height) g = g2;
  }
  return { g, img: greyImage(overBlack(g)) };
}

/**
 * `text` (words and / or emoji, one line) as a NEW Pixel patch centred on board point `at` = [X, Y]; `opts` = { sizeIn: the
 * font size in inches, rotation: degrees counter-clockwise }. The image layer keeps its words (`textSource`). Resolves
 * { ok: true, patch } or { ok: false, reason } (a notice says why; nothing is added).
 */
export async function bakePixelText(text, at, { sizeIn = 0.6, rotation = 0 } = {}, deps = PIXEL_TEXT_DEPS) {
  const t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ').trim();
  if (!t) return { ok: false, reason: 'nothing typed' };
  try {
    return await withLoadingStage('emojiBurn', async () => {
      const font = { sizeIn, family: PIXEL_TEXT_FAMILY, weight: PIXEL_TEXT_WEIGHT };
      const { g, img } = await drawWords(t, font, (box) => pixelTextDensity(box), deps);
      const place = pixelTextPlacement(g.box, at, rotation);
      const density = pixelTextDensity(place.sizeIn);
      const textSource = {
        words: t, ...font, rotation: rotation || 0, at: { x: at[0], y: at[1] }, box: { ...g.box }, scale: { x: 1, y: 1 },
        frame: { position: { ...place.position }, rotation: place.rotation, sizeIn: { ...place.sizeIn } },
      };
      const hp = await deps.heightPanel();
      const patch = await hp.addImagePatch(t, img, place, { what: 'text', pxPerIn: density, textSource });
      return { ok: true, patch };
    });
  } catch (e) {
    const reason = (e && e.message) || String(e);
    showToast(`Could not bake the text into Pixel: ${reason}`, 'warn');
    return { ok: false, reason };
  }
}

/** Where the text of source `src` stands NOW in patch `rec` (the user may have moved / turned / resized the patch since the
 *  bake): { at: [X, Y] its anchor, scale: { x, y }, rotation: the patch's, sizeIn, position, local: the anchor from the patch
 *  centre, unturned (board inches, +Y up) }. */
export function textPlacementNow(rec, src) {
  const pr = normaliseHeightLayer(rec), size = rec.sizeIn || src.frame.sizeIn, f = src.frame;
  const [fc, fs] = turn(f.rotation);
  const dx = src.at.x - f.position.x, dy = src.at.y - f.position.y;
  const k = { x: size.w / f.sizeIn.w, y: size.h / f.sizeIn.h };
  const local = { x: k.x * (dx * fc + dy * fs), y: k.y * (-dx * fs + dy * fc) };
  const [cs, sn] = turn(pr.rotation);
  return {
    at: [pr.position.x + local.x * cs - local.y * sn, pr.position.y + local.x * sn + local.y * cs], local,
    scale: { x: src.scale.x * k.x, y: src.scale.y * k.y }, rotation: pr.rotation, sizeIn: { w: size.w, h: size.h }, position: { x: pr.position.x, y: pr.position.y },
  };
}

/** The grey `img` (covering glyph box `box`, text inches) laid into a patch grid cols x rows of board size `size`, its anchor
 *  at `local` from the patch centre (+Y up) and scaled `S`: area-resampled to the grid's density first, then placed
 *  (bilinear); outside the glyphs = 0 (transparent). Raster rows bottom first. */
function laidIntoGrid(img, box, local, S, size, cols, rows) {
  const dx = cols / size.w, dy = rows / size.h;
  const W = Math.max(1, Math.round(box.w * S.x * dx)), H = Math.max(1, Math.round(box.h * S.y * dy));
  const small = resampleToGrid(img.values, img.width, img.height, W, H); // raster order: row 0 = the box's bottom
  const out = new Float32Array(cols * rows);
  // the box's bottom-left corner in patch pixels (column, raster row): its centre on the anchor (placeFromAnchor's rule)
  const left = (local.x - (S.x * box.w) / 2 + size.w / 2) * dx, bottom = (local.y - (S.y * box.h) / 2 + size.h / 2) * dy;
  const kx = W / (box.w * S.x * dx), ky = H / (box.h * S.y * dy);
  const at = (q, r) => (q >= 0 && r >= 0 && q < W && r < H ? small[r * W + q] : 0);
  for (let r = 0; r < rows; r++) {
    const sy = (r + 0.5 - bottom) * ky - 0.5, r0 = Math.floor(sy), fy = sy - r0;
    if (r0 + 1 < 0 || r0 >= H) continue;
    for (let c = 0; c < cols; c++) {
      const sx = (c + 0.5 - left) * kx - 0.5, q0 = Math.floor(sx), fx = sx - q0;
      if (q0 + 1 < 0 || q0 >= W) continue;
      out[r * cols + c] = (at(q0, r0) * (1 - fx) + at(q0 + 1, r0) * fx) * (1 - fy) + (at(q0, r0 + 1) * (1 - fx) + at(q0 + 1, r0 + 1) * fx) * fy;
    }
  }
  return out;
}

/**
 * Re-bake layer `layerId` of patch `rec` (its `textSource`) with `text` at the Text tool's `opts` = { sizeIn, rotation }: INTO
 * THE SAME LAYER (same id), the patch's move / turn / resize since the bake kept (the anchor stays where it now is, the scale
 * too; the Text tool's turn changed since the bake turns it further). A patch of that one layer is refitted to the new words
 * at the sharp density; a patch holding other layers keeps its grid (their pixels never move) and the words are laid into it.
 * ONE step (height-panel.js replaceTextLayer). Resolves { ok, patch } or { ok: false, reason }.
 */
export async function rebakePixelText(rec, layerId, text, opts = {}, deps = PIXEL_TEXT_DEPS) {
  const t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ').trim();
  const layer = rec ? patchLayers(rec).find((l) => l.id === layerId) : null;
  const src = textSourceOf(layer);
  if (!src) return { ok: false, reason: 'this layer holds no words' };
  if (!t) return { ok: false, reason: 'nothing typed' };
  const sizeIn = Number.isFinite(opts.sizeIn) && opts.sizeIn > 0 ? opts.sizeIn : src.sizeIn;
  const turnTo = Number.isFinite(opts.rotation) ? opts.rotation : src.rotation;
  try {
    return await withLoadingStage('emojiBurn', async () => {
      const now = textPlacementNow(rec, src), S = now.scale;
      const alone = patchLayers(rec).length === 1;
      const font = { sizeIn, family: src.family || PIXEL_TEXT_FAMILY, weight: src.weight || PIXEL_TEXT_WEIGHT };
      const g0 = patchGrid(rec);
      const gridDensity = g0 ? Math.max(g0.cols / now.sizeIn.w, g0.rows / now.sizeIn.h) : HEIGHT_PX_PER_IN;
      const sMax = Math.max(S.x, S.y);
      const { g, img } = await drawWords(t, font, (box) => sMax * (alone ? pixelTextDensity({ w: box.w * S.x, h: box.h * S.y }) : gridDensity), deps);
      let values, cols, rows, place = null, frame;
      const rotation = alone ? now.rotation + (turnTo - src.rotation) : now.rotation;
      if (alone) {
        place = placeFromAnchor(g.box, now.at, rotation, S);
        const d = pixelTextDensity(place.sizeIn);
        cols = Math.max(1, Math.round(place.sizeIn.w * d)); rows = Math.max(1, Math.round(place.sizeIn.h * d));
        values = resampleToGrid(img.values, img.width, img.height, cols, rows);
        frame = { position: { ...place.position }, rotation: place.rotation, sizeIn: { ...place.sizeIn } };
      } else {
        ({ cols, rows } = g0);
        values = laidIntoGrid(img, g.box, now.local, S, now.sizeIn, cols, rows);
        frame = { position: now.position, rotation: now.rotation, sizeIn: now.sizeIn };
      }
      const textSource = {
        words: t, ...font, rotation: alone ? turnTo : src.rotation, at: { x: now.at[0], y: now.at[1] }, box: { ...g.box }, scale: { x: S.x, y: S.y }, frame,
      };
      // a name that still says the old words follows the new ones (a name the user gave stays)
      const names = { patch: rec.name === src.words ? t : null, layer: layer.name === src.words ? t : null };
      const hp = await deps.heightPanel();
      const patch = await hp.replaceTextLayer(rec.id, layerId, { values, cols, rows, place, textSource, names });
      return patch ? { ok: true, patch } : { ok: false, reason: 'the layer is gone' };
    });
  } catch (e) {
    const reason = (e && e.message) || String(e);
    showToast(`Could not bake the text into Pixel: ${reason}`, 'warn');
    return { ok: false, reason };
  }
}
