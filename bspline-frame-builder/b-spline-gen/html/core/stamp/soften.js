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
