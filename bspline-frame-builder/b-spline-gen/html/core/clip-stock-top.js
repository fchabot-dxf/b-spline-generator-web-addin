/**
 * core/clip-stock-top.js -- STOCK DIMENSIONS > "Flatten above the stock top" (Fred 2026-11-30: he engraves thin plates; "yes i
 * do [want to flatten everything past the limit height] ... make it a checkbox"). An owner-approved hard cutoff: with
 * P.clipToStockTop on, every FINAL top height above the stock top (P.carveZ, Carve Depth) is set to the stock top, the
 * points at or under it untouched. Off / absent on a saved board = nothing changes (the heights bit for bit as before).
 *
 * ONE function, applied where the final heights are ready (core/engine/rebuild.js buildHeights, after every stamp / layer
 * pass and before the thicken, the back and the stock reports; the sculpt stroke's fast path; the editor's top view), so
 * the preview, the 3D mesh, STEP / STL export and the Fusion send read the same cut heights (tests/clip-stock-top.test.js).
 */

/** The switch: only a real true clips (a saved board without the key, or false, never does). */
export const clipsToStockTop = (p) => !!p && p.clipToStockTop === true;

const _f32 = new Float32Array(1), _i32 = new Int32Array(_f32.buffer);
/** The cutoff a Float32 heights array can hold AT or UNDER the stock top: carveZ itself when it is a float32 value
 *  (0.25, 1.5), else the float32 just under it (0.2 rounds UP to 0.2000000030 in float32 -- that would read as over the
 *  top in core/stock.js's z > carveZ check). */
export function stockTopIn(carveZ) {
  _f32[0] = carveZ;
  if (_f32[0] > carveZ && _f32[0] > 0) _i32[0] -= 1; // one float32 step down (positive values: the bits order as the value)
  return _f32[0];
}

/** In place: every height above the stock top becomes the stock top. Returns `heights` (null / off: unchanged). */
export function clipToStockTop(heights, p) {
  if (!heights || !clipsToStockTop(p)) return heights;
  const top = stockTopIn(Number(p.carveZ));
  if (!Number.isFinite(top)) return heights;
  for (let k = 0, n = heights.length; k < n; k++) if (heights[k] > top) heights[k] = top;
  return heights;
}
