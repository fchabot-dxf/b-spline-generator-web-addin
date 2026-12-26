/**
 * core/fold.js -- the board -> sample mapping the terrain reads (Map Zoom + Map Offset, then a Symmetry fold), and the
 * TWO symmetries it folds by (Fred 2026-12-26: "I want to make sure both texture and shape panels have their own symmetry
 * settings"):
 *   - the SHAPE's: P.symmetry (TERRAIN SHAPE > Symmetry): the coarse hills (core/terrain.js Pass 2), the Pass 3 smoothing
 *     centres, sculpt mirroring and the editor;
 *   - the TEXTURE's: P.textureSymmetry (TERRAIN TEXTURE > Symmetry, TEXTURE_SYMMETRY): the fine grain (Pass 1), its
 *     Detail Coverage mask and whatever the filter's post-processes read at the filter's coordinates. 'shape' -- the
 *     default, and absent on every board saved before -- is the shape's own, so such a board folds exactly as before
 *     (main/app-init.js MIGRATIONS 'texture-symmetry-shape', tests/texture-symmetry.test.js pins).
 * Both folds share the zoom, the pan and the mirror axes (symOffsetX / Y): ONE foldUV, asked for either side.
 *
 * SYMMETRY-FREE features (core/noise/tweaks-ui.js, tweak type 'symmetryFree'): a filter may declare a feature that ignores
 * the texture fold (its cracks crossing the mirror line). It reads symmetryFree(params, entry) -- the texture fold is on and
 * the feature's checkbox is on -- and unfoldedUV(params, noiseRefs) for the board's own (zoomed, panned, unfolded) point.
 *
 * No imports: core/terrain.js and the filters under core/noise/ both read it.
 */

/** TERRAIN TEXTURE > Symmetry's options, in order (the dropdown #textureSymmetry in bspline_gen_palette.html lists them). */
export const TEXTURE_SYMMETRY = Object.freeze([
  Object.freeze({ id: 'shape', label: 'Same as shape' }),
  Object.freeze({ id: 'none', label: 'None' }),
  Object.freeze({ id: 'x', label: 'Mirror X' }),
  Object.freeze({ id: 'y', label: 'Mirror Y' }),
  Object.freeze({ id: 'radial', label: 'Mirror X & Y' }),
]);
export const TEXTURE_SYMMETRY_DEFAULT = 'shape';

/** The texture's symmetry ('none' | 'x' | 'y' | 'radial', or the shape's own value as stored): THE one resolution point.
 *  'shape', absent or an id it does not know = the shape's (P.symmetry). */
export function textureSymmetryOf(p) {
  if (!p) return undefined;
  const t = p.textureSymmetry;
  return t && t !== 'shape' && TEXTURE_SYMMETRY.some((o) => o.id === t) ? t : p.symmetry;
}
const mirrorsX = (s) => s === 'x' || s === 'radial';
const mirrorsY = (s) => s === 'y' || s === 'radial';
/** The texture fold is on (its symmetry mirrors an axis): a filter's symmetry-free rows show only then. */
export const textureFoldActive = (p) => { const s = textureSymmetryOf(p); return mirrorsX(s) || mirrorsY(s); };
/** The finished surface's own symmetry: an axis both folds mirror (the top view's seam-aware shading reads it). */
export function surfaceSymmetryOf(p) {
  const s = p && p.symmetry, t = textureSymmetryOf(p);
  const fx = mirrorsX(s) && mirrorsX(t), fy = mirrorsY(s) && mirrorsY(t);
  return fx && fy ? 'radial' : fx ? 'x' : fy ? 'y' : 'none';
}

// The fold's constants, cached on the params object (a heightmap passes the same one throughout): one slot per side.
let _fold = null, _foldTex = null;
/** side 'shape' (default): P.symmetry; 'texture': textureSymmetryOf(params). */
export function foldSpecOf(params, side = 'shape') {
  const tex = side === 'texture';
  const hit = tex ? _foldTex : _fold;
  if (hit && hit.params === params) return hit;
  const { mapZoom = 1, seedOffsetX = 0, seedOffsetY = 0, symOffsetX = 0, symOffsetY = 0 } = params;
  const s = tex ? textureSymmetryOf(params) : params.symmetry;
  const symmetry = s === undefined ? 'none' : s;
  const f = { params, mapZoom, seedOffsetX, seedOffsetY, mx: 0.5 + symOffsetX, my: 0.5 + symOffsetY,
    fx: mirrorsX(symmetry), fy: mirrorsY(symmetry) };
  if (tex) _foldTex = f; else _fold = f;
  return f;
}
/** Board fraction (u, v) -> { zu, zv } (zoomed + panned) and { su, sv } (folded by the side's Symmetry): what the filters
 *  sample. `out` is filled and returned (the heightmap loop reuses one; omitted, a new object). */
export function foldUV(u, v, params, out = {}, side = 'shape') {
  const f = foldSpecOf(params, side);
  // H17 items 1-3: zoom about the board centre, the pan added BEFORE the zoom divide (see generateHeightmap's loop)
  const zu = 0.5 + (u - 0.5 + f.seedOffsetX) / f.mapZoom;
  const zv = 0.5 + (v - 0.5 + f.seedOffsetY) / f.mapZoom;
  out.zu = zu; out.zv = zv;
  // the mirror axis shifted by symOffsetX/Y; the fold scaled by 2 keeps the noise frequency of the un-offset case
  out.su = f.fx ? Math.abs(zu - f.mx) * 2 : zu;
  out.sv = f.fy ? Math.abs(zv - f.my) * 2 : zv;
  return out;
}

/** Whether a filter's declared symmetry-free feature (its tweaks entry { type: 'symmetryFree', key, default }) is free on
 *  this board: the texture fold is on and the feature's checkbox (params.tweaks[key], else its default) is on. */
export function symmetryFree(params, entry) {
  if (!textureFoldActive(params)) return false;
  const v = params.tweaks && params.tweaks[entry.key];
  if (v === true || v === 1) return true; // the checkbox stores a boolean; the Filter Lab's tweak table a number
  if (v === false || v === 0) return false;
  return !!entry.default;
}
/** The board's own point under the filter's sample (noiseRefs.rawU / rawV, the terrain hands it in), zoomed and panned like
 *  su / sv but never folded: out.zu / out.zv (out.su / out.sv: the texture fold, as the filter was called). */
export function unfoldedUV(params, noiseRefs, out = {}) {
  return foldUV(noiseRefs.rawU, noiseRefs.rawV, params, out, 'texture');
}
