/**
 * core/flatten-band-outline.js -- the FLATTEN BAND's loop (core/flatten-band.js): the wood frame's OUTLINE, read from the one
 * outline source every frame consumer reads (editor/editor-frame-profile.js frameCutProfile: the template's outer cut
 * profile, the same primitives the 3D trim, the 2D profile and the Fusion build use), or the board rectangle when the board
 * has no frame (or its outline fails the frame guard: nothing is trimmed then either). Kept apart from core/flatten-band.js
 * so the heightmap's own module closure stays free of the frame code.
 *
 * The callers that build a heightmap (core/engine/rebuild.js buildHeights, core/render-topview.js) hand the result to
 * generateHeightmap as params.bandOutline; the heights cache's digest (rebuild.js heightsInputDigest) carries
 * bandOutlineDigest, so the frame -- otherwise not a heights input -- reaches the heights only while the band is on.
 * LEAF VEINS' Follow Frame (core/noise/leaf-veins.js) reads the same outline the same way (leafOutlineOf -> params.leafOutline,
 * leafOutlineDigest): only while a leaf species with Follow Frame on is the board's Noise Type.
 * Back = Rim (Fred 2026-12-28, the Thicken line) follows the same outline (frameOutlineOf): the rim band runs inward from it.
 */
import FRAME_DEFS from '../data/frame-defs.js';
import { normalizeFrameRecord } from './frame-record.js';
import { frameCutProfile } from '../editor/editor-frame-profile.js';
import { rectOutline } from './flatten-band.js';
import { followsFrame } from './noise/leaf-veins.js';

let _memo = null; // { key, outline }
/** The band's outline primitives (board inches, editor frame) for board params `p`, or null while the band is off. */
export function bandOutlineOf(p) {
  if (!p || p.bandEnabled !== true) return null;
  return frameOutlineOf(p);
}

/** LEAF VEINS' Follow Frame (core/noise/leaf-veins.js): the same outline for a leaf species with Follow Frame on, else
 *  undefined -- absent from the heightmap's params then, so every other board's params (and the terrain fit's memo key)
 *  are exactly as before. */
export function leafOutlineOf(p) {
  return followsFrame(p) ? frameOutlineOf(p) || undefined : undefined;
}

/** The heights cache's term for the leaf outline: '' while no leaf follows the frame (the digest is then as before). */
export function leafOutlineDigest(p) {
  const o = leafOutlineOf(p);
  return o ? `|leaf ${JSON.stringify(o)}` : '';
}

/** The frame's outline primitives (board inches, editor frame) for board params `p`: the template's outer cut profile, or
 *  the board rectangle (no frame, or a profile the frame guard rejects); null for a board with no size. Memoised. Also the
 *  Thicken back's RIM loop (Back = Rim, core/engine/rebuild.js -> buildThickenData opts.rimOutline). */
export function frameOutlineOf(p) {
  const W = Number(p.widthIn), H = Number(p.heightIn);
  if (!(W > 0) || !(H > 0)) return null;
  const key = JSON.stringify([p.frame ?? null, W, H]);
  if (_memo && _memo.key === key) return _memo.outline;
  const rec = normalizeFrameRecord(p.frame);
  const prof = rec && rec.templateId ? frameCutProfile(FRAME_DEFS, rec, { widthIn: W, heightIn: H }) : null;
  const outline = prof && !prof.defects.length && prof.primitives.length ? prof.primitives : rectOutline(W, H);
  _memo = { key, outline };
  return outline;
}

/** The heights cache's term for the band's loop: '-' while the band is off (the frame is then no heights input at all). */
export function bandOutlineDigest(p) {
  const o = bandOutlineOf(p);
  return o ? JSON.stringify(o) : '-';
}
