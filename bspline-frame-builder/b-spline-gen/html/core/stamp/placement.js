/**
 * core/stamp/placement.js -- the ONE "Thicken" placement table every stamp source reads (Fred 2026-11-23: vector layers and
 * bricks get the placement STLs and height patches already had -- "in case I want to carve instead of raise").
 *
 *   'withSurface' ("Before thicken", the default = every board saved before the field existed): the stamp is part of the
 *                 heights the back is thickened from -- the back follows it.
 *   'afterBack'   ("After thicken"): the stamp is added to the TOP only; the back is thickened from the heights without it
 *                 (core/engine/rebuild.js buildHeights backBase -> core/engine/build-thicken-data.js backFrom).
 *   'onBack'      ("Back", Fred 2026-12-28: "add a vector text or pixel on the back after thicken", to label the pieces): the
 *                 stamp is carved INTO THE BACK, never the top -- stamped alone on a zero plane (its own Relief / Strength /
 *                 Z offset), that delta mirrored side to side (BACK_VIEW: the feature is drawn as the back is seen, the piece
 *                 flipped over) and laid on the back points (core/engine/build-thicken-data.js backDelta), so the preview, the
 *                 STL and the Fusion STEP read it from the same offsetPts. Thicken off = no back = not stamped.
 *
 * Where it is stored: an STL / height patch record's `placement` (core/stl/layer.js, core/height/layer.js), an editor
 * layer's `placement` (its art pass; saved with the layer, editor/editor-io.js), P.brickSettings.placement (the brick
 * passes). An absent / unknown value reads as 'withSurface' (placementOf); nothing here writes a record (AGENTS.md rule 3).
 * The vector / brick choice has no panel control yet (the panel-card design comes separately).
 */
export const STAMP_PLACEMENTS = Object.freeze(['withSurface', 'afterBack', 'onBack']);
export const STAMP_PLACEMENT_DEFAULT = 'withSurface';

/** A stored placement value as the engine reads it: 'afterBack', 'onBack' or 'withSurface' (absent / unknown). */
export const placementOf = (v) => (STAMP_PLACEMENTS.includes(v) ? v : STAMP_PLACEMENT_DEFAULT);

/** How a back feature is drawn and carved (Fred 2026-12-28, "The canvas needs to be a preview of the back not the front"):
 *  its geometry is stored as the back is SEEN -- the piece flipped side to side (`axis` 'x': x -> W - x) -- so text reads
 *  right on the back; the engine mirrors it once into board coordinates before stamping. */
export const BACK_VIEW = Object.freeze({ placement: 'onBack', axis: 'x' });
/** Pure: a grid field (nx x nz, row-major, i = x) mirrored side to side (BACK_VIEW axis 'x'): a new array. */
export function mirrorGridX(a, nx, nz) {
  if (!a) return a;
  const out = new a.constructor(a.length);
  for (let j = 0; j < nz; j++) { const r = j * nx; for (let i = 0; i < nx; i++) out[r + i] = a[r + nx - 1 - i]; }
  return out;
}
