/**
 * editor/editor-pixel-text.js -- the Pixel TEXT tool's bake (owner 2026-12-26: "keep vector editable and bake pixel"; "a text
 * tool in the Pixel editor ... type text or emoji, and it's drawn straight into a Pixel patch in your device's font").
 * The user taps the board (main/height-panel.js, the 'text' HEIGHT_TOOLS row), types in a real focused input, and on commit
 * the text is drawn on a canvas with the device's own fonts and becomes a new Pixel patch -- through the SAME two steps the
 * emoji burn's 'As shown on this device' > 'Convert to Pixel' uses (editor/editor-emoji-burn.js paintDeviceGlyphs, overBlack;
 * main/height-panel.js addImagePatch), not a second rasteriser. Baked, it is pixels: it is not editable text any more, and
 * ONE undo removes the patch. Vector text is untouched (it stays text; its emoji burn only from the right-click menu).
 */
import { showToast } from '../core/toast.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { greyImage } from '../core/height/import.js';
import { paintDeviceGlyphs, overBlack, DEVICE_GLYPH_PX } from './editor-emoji-burn.js';

/** The font the text is drawn in: the device's sans, then whatever emoji font it has (the same fallback the editor shows). */
export const PIXEL_TEXT_FAMILY = 'Arial, "Helvetica Neue", sans-serif';

/** The browser's pieces (a test passes stand-ins with the same shapes). */
export const PIXEL_TEXT_DEPS = Object.freeze({
  paintDeviceGlyphs,
  heightPanel: () => import('../main/height-panel.js'),
});

/** A drawn glyph's box (text units = inches, from its anchor, y down) as a Pixel patch's placement when the anchor sits at
 *  board point [X, Y] (inches from the centre, +Y up) and the patch is turned `rotation` degrees counter-clockwise ABOUT the
 *  anchor (the tap point stays where it was tapped). */
export function pixelTextPlacement(box, [X, Y], rotation = 0) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const a = (rotation * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  // the box centre from the anchor on the board is (cx, -cy) (+Y up), turned counter-clockwise
  return { position: { x: X + cx * cs + cy * sn, y: Y + cx * sn - cy * cs }, rotation: rotation || 0, sizeIn: { w: box.w, h: box.h } };
}

/**
 * `text` (words and / or emoji, one line) as a NEW Pixel patch centred on board point `at` = [X, Y]; `opts` = { sizeIn: the
 * font size in inches, rotation: degrees counter-clockwise }. Resolves { ok: true, patch } or { ok: false, reason } (a notice
 * says why; nothing is added).
 */
export async function bakePixelText(text, at, { sizeIn = 0.6, rotation = 0 } = {}, deps = PIXEL_TEXT_DEPS) {
  const t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ').trim();
  if (!t) return { ok: false, reason: 'nothing typed' };
  try {
    return await withLoadingStage('emojiBurn', async () => {
      const g = await deps.paintDeviceGlyphs({ text: t, family: PIXEL_TEXT_FAMILY, fontSize: sizeIn, anchor: 'middle', hanging: false, px: DEVICE_GLYPH_PX });
      if (!g || !g.width || !g.height) throw new Error('this device drew nothing for it');
      const img = greyImage(overBlack(g));
      const hp = await deps.heightPanel();
      const place = pixelTextPlacement(g.box, at, rotation);
      const patch = await hp.addImagePatch(t, img, place, { what: 'text' });
      return { ok: true, patch };
    });
  } catch (e) {
    const reason = (e && e.message) || String(e);
    showToast(`Could not bake the text into Pixel: ${reason}`, 'warn');
    return { ok: false, reason };
  }
}
