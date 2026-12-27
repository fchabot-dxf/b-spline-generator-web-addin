/**
 * core/stamp/soften.js -- the ONE footprint softening ("Soften edges", inches): a Gaussian blur of a stamp's body, its
 * coverage grown to where the blur reaches. Born as the STL's edge softness (core/stl/layer.js passBody, rec.softness);
 * shared since Fred 2026-11-27 with the height patches (rec.softness) and the bricks (P.brickSettings.softness), so every
 * soften is this function. A Draw / Lattice layer's card row edits its own Edge fillet (the rasterizer's edge roll-off), not this.
 */
import { gaussianSmooth } from '../gaussian.js';

/** `body` blurred by `softnessIn` (sigma in inches; the grid spacing = widthIn / (nx - 1)) and `covered` grown to where the
 *  blurred body is above 1e-4. softnessIn <= 0: the SAME arrays back (nothing is computed). Inputs are never written. */
export function softenBody(body, covered, softnessIn, { nx, nz, widthIn }) {
  if (!(softnessIn > 0)) return { body, covered };
  const sigma = softnessIn / (widthIn / (nx - 1));
  const out = gaussianSmooth(body, nx, nz, sigma);
  return { body: out, covered: Uint8Array.from(covered, (c, k) => (c || out[k] > 1e-4 ? 1 : 0)) };
}

/** How wide a gap between brick footprints COVER closes (inches): the joints (grout) of a brick region on Cover are part of
 *  what it covers, so nothing below shows through them (core/engine/apply-stamp-layers.js; owner 2026-12-27). */
export const COVER_JOINT_GAP_IN = 0.5;
const _closed = new WeakMap(); // isStamped array -> { r, out }: a mask is rebuilt only on a re-mask, the rebuilds reuse it
/** `covered` (0/1 per grid point) with every gap narrower than `gapIn` closed (a morphological closing: grown by half the gap,
 *  then shrunk back; the grid's border never shrinks it). Cached per input array. gapIn or cellIn not usable: null. */
export function closeFootprint(covered, nx, nz, cellIn, gapIn = COVER_JOINT_GAP_IN) {
  if (!covered || !(cellIn > 0) || !(gapIn > 0)) return null;
  const r = Math.max(1, Math.round(gapIn / 2 / cellIn));
  const hit = _closed.get(covered);
  if (hit && hit.r === r) return hit.out;
  const pass = (src, dilate) => { // separable square max (dilate) / min (erode) of radius r
    const tmp = new Uint8Array(nx * nz), out = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let v = dilate ? 0 : 1;
      for (let d = -r; d <= r; d++) { const ii = i + d; if (ii < 0 || ii >= nx) continue; const s = src[j * nx + ii] ? 1 : 0; v = dilate ? (v | s) : (v & s); }
      tmp[j * nx + i] = v;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let v = dilate ? 0 : 1;
      for (let d = -r; d <= r; d++) { const jj = j + d; if (jj < 0 || jj >= nz) continue; v = dilate ? (v | tmp[jj * nx + i]) : (v & tmp[jj * nx + i]); }
      out[j * nx + i] = v;
    }
    return out;
  };
  const out = pass(pass(covered, true), false);
  _closed.set(covered, { r, out });
  return out;
}

/** The same blur over the footprint itself: how much of each point a softened stamp COVERS, 0..1 (a Pixel feature on Cover
 *  hides the features below it by this, core/engine/apply-stamp-layers.js). `covered` is the footprint BEFORE softenBody grew
 *  it. softnessIn <= 0: null (the binary footprint is the coverage). The input is never written. */
export function softCoverage(covered, softnessIn, { nx, nz, widthIn }) {
  if (!(softnessIn > 0)) return null;
  const sigma = softnessIn / (widthIn / (nx - 1));
  const out = gaussianSmooth(Float32Array.from(covered), nx, nz, sigma);
  for (let k = 0; k < out.length; k++) out[k] = Math.min(1, Math.max(0, out[k]));
  return out;
}
