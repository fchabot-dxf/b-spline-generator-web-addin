/**
 * FILTER TERRAIN (Filter Lab design proto, never shipped) -- Fred 2026-12-26: "the shape is independent from texture, but I
 * want filters to have their own matching terrain too ... I could raise or lower the shape panel one depending on how much
 * of the texture terrain I want". Design note: shots/filter-terrain/DESIGN.md.
 *
 * withTerrain(base, decl) wraps a core/noise mode (or a proto) into a lab mode with two more sliders:
 *   shape          how much of the TERRAIN SHAPE panel's hills (the coarse field), 1 = today
 *   filterTerrain  how much of the filter's OWN terrain, decl.default = today
 * and three lab-only switches (method / combine / texSym, see TWEAKS below).
 *
 * THE ONE MECHANISM (what core/terrain.js would do, see filterFine below): a filter's terrain declaration resolves to a
 * pair of functions of the texture coordinates,
 *     detail(su, sv, ...)   the filter with its big landforms flat
 *     land(su, sv, ...)     the landforms, a signed offset in the filter's own value units
 * and the fine value handed to Pass 2 is   fine = detail + filterTerrain * land.
 *   - EMBEDDED (the filter's fn already holds a landscape: eroded, moon, mars, dunes): decl = { kind: 'own', default: 1,
 *     detail }. land = fn - detail. filterTerrain 1 calls fn alone: today's value, bit for bit.
 *   - CRAFTED (a new landform designed for the filter): decl = { kind: 'own', default: 0, land }. detail = fn.
 *   - GENERIC: decl = { kind: 'generic', default: 0 }. detail = fn, land = a smooth field derived from fn (below).
 *   - NONE: no decl. fine = fn, and the app shows no Filter Terrain slider.
 *   filterTerrain 0 never evaluates land (generic / crafted: today's value and today's cost).
 * The Shape slider multiplies the coarse field (after Peak Shape / Clustering / Density) before the valley / peak lerp.
 *
 * HOW THE LAB RENDERS IT WITHOUT TOUCHING core/terrain.js: the lab evaluates every mode through generateHeightmap, which
 * computes h = lerp(x * LOW, PEAK_BASE + x * PEAK_RNG, C) from the mode's value x and its own coarse value C. The design
 * wants h* = lerp(F * LOW, PEAK_BASE + F * PEAK_RNG, shape * C). This wrapper recomputes C (coarseOf: terrain.js's own
 * lines, same seed table) and returns the x that makes the app's formula give h*:
 *     x = (h* - C * PEAK_BASE) / (LOW + C * (PEAK_RNG - LOW)).
 * At shape 1 (and combine 0) it returns F itself: no algebra, exactly the value the real hook would hand to Pass 2. The
 * solve only holds on a hills board with Texture Strength 1, Detail Density 1 and no Flatten band (the lab's defaults).
 */
import { SeedTypes } from '../../../bspline-frame-builder/b-spline-gen/html/core/seed/index.js';

const LOW = 0.22, PEAK_BASE = 0.58, PEAK_RNG = 0.42; // core/terrain.js makeTerrainSampler
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** core/terrain.js applyContrast (not exported there). */
function applyContrast(h, strength) {
  if (Math.abs(strength - 1.0) < 1e-4) return h;
  const x = h * 2 - 1, k = strength - 1.0;
  return x * (1 + k) / (1 + k * x * x) * 0.5 + 0.5;
}
/** The coarse value core/terrain.js computes at shape coordinates (su, sv): its Pass 2 up to the lerp, line for line. */
export function coarseOf(su, sv, aspect, P, cMultiplier, noiseCoarse) {
  const cFreq = (P.macroScale || 0.65) * cMultiplier;
  let cx = su * cFreq * aspect, cz = sv * cFreq;
  const rot = (P.seedRotation || 0) * Math.PI / 180;
  if (rot !== 0) { const cs = Math.cos(rot), sn = Math.sin(rot); const rx = cx * cs - cz * sn; cz = cx * sn + cz * cs; cx = rx; }
  const seedFn = SeedTypes[P.seedType || 'perlin'] || SeedTypes.perlin;
  let coarse = applyContrast(seedFn(cx, cz, { noiseCoarse }), (P.peakShape != null) ? P.peakShape : 2.2);
  const clustering = P.clustering || 0;
  if (clustering > 0.001) {
    const clFreq = cFreq * 0.35;
    const cm = (noiseCoarse.fbm(su * clFreq * aspect + 17.7, sv * clFreq + 23.1, 2, 2.0, 0.55) + 1) * 0.5;
    coarse *= lerp(1, cm, clustering);
  }
  const density = (P.density != null) ? P.density : 1.0;
  if (density < 0.999) {
    const threshold = 1.0 - density, band = 0.10 + 0.20 * (1.0 - Math.abs(density - 0.5) * 2.0);
    coarse = smoothstep(threshold - band, threshold + band, coarse) * coarse;
  }
  return coarse;
}

// ── the GENERIC terrain: a smooth field derived from the filter itself ───────────────────────────────────────────────
// Built ONCE per heightmap (per params object) on a coarse lattice in the TEXTURE's own coordinates (so it zooms, pans and
// mirrors with the texture), stretched to 0..1 over the board, then read with a cubic B-spline (C2: no lattice print).
// The lattice does not depend on the grid being built, so the preview, the Send grid and the Terrain Fit reference
// sampling all read the same field.
export const GENERIC = Object.freeze({
  gain: 1.5,       // land = (T - mean T) * gain: at Filter Terrain 1 the landforms are about as tall as the shape's hills
  // method 1, MAGNIFIED: the filter itself, zoomed `zoom` x about the texture centre, sampled on `cells` lattice cells per
  // texture unit (the board height at Map Zoom 1) and softened with `blur` binomial passes: big stones -> boulder mounds
  magnified: Object.freeze({ zoom: 4, cells: 48, blur: 3 }),
  // methods 2 / 3, LOW-PASS / ACTIVITY: the filter at its own scale, `sub` x `sub` samples per lattice cell; 2 = their mean
  // (where the texture is high on average), 3 = their spread (where the texture is busy)
  lowpass: Object.freeze({ cells: 14, sub: 4 }),
});
export const METHODS = Object.freeze({ 0: 'declared (own / crafted)', 1: 'generic: magnified', 2: 'generic: low-pass', 3: 'generic: activity' });

/** The texture coordinates' span over the board (terrain.js foldUV's math): [u0, u1, v0, v1]. */
function textureBounds(P, folded) {
  const z = P.mapZoom || 1, ox = P.seedOffsetX || 0, oy = P.seedOffsetY || 0, sym = folded ? (P.symmetry || 'none') : 'none';
  const span = (off, fold, m) => {
    const a = 0.5 + (-0.5 + off) / z, b = 0.5 + (0.5 + off) / z;
    return fold ? [0, 2 * Math.max(Math.abs(a - m), Math.abs(b - m))] : [Math.min(a, b), Math.max(a, b)];
  };
  const [u0, u1] = span(ox, sym === 'x' || sym === 'radial', 0.5 + (P.symOffsetX || 0));
  const [v0, v1] = span(oy, sym === 'y' || sym === 'radial', 0.5 + (P.symOffsetY || 0));
  return [u0, u1, v0, v1];
}

function buildLattice(fn, aspect, params, refs, method, folded) {
  const [u0, u1, v0, v1] = textureBounds(params, folded);
  const mag = method === 1;
  const cells = mag ? GENERIC.magnified.cells : GENERIC.lowpass.cells;
  const dv = 1 / cells, du = dv / aspect; // square cells on the board
  const i0 = Math.floor(u0 / du) - 2, j0 = Math.floor(v0 / dv) - 2;
  const ni = Math.ceil(u1 / du) + 3 - i0, nj = Math.ceil(v1 / dv) + 3 - j0;
  let a = new Float64Array(ni * nj);
  if (mag) {
    const k = GENERIC.magnified.zoom;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      a[j * ni + i] = fn(0.5 + ((i0 + i) * du - 0.5) / k, 0.5 + ((j0 + j) * dv - 0.5) / k, aspect, params, refs);
    }
    const b = new Float64Array(ni * nj);
    for (let pass = 0; pass < GENERIC.magnified.blur; pass++) { // separable [1 2 1] / 4, edges clamped
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) b[j * ni + i] = (a[j * ni + Math.max(0, i - 1)] + 2 * a[j * ni + i] + a[j * ni + Math.min(ni - 1, i + 1)]) * 0.25;
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) a[j * ni + i] = (b[Math.max(0, j - 1) * ni + i] + 2 * b[j * ni + i] + b[Math.min(nj - 1, j + 1) * ni + i]) * 0.25;
    }
  } else {
    const q = GENERIC.lowpass.sub;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      let s = 0, s2 = 0;
      for (let b = 0; b < q; b++) for (let c = 0; c < q; c++) {
        const x = fn((i0 + i + (c + 0.5) / q - 0.5) * du, (j0 + j + (b + 0.5) / q - 0.5) * dv, aspect, params, refs);
        s += x; s2 += x * x;
      }
      const mean = s / (q * q);
      a[j * ni + i] = method === 3 ? Math.sqrt(Math.max(0, s2 / (q * q) - mean * mean)) : mean;
    }
    if (method === 3) { // the spread of 16 samples is noisy: one binomial pass
      const b = new Float64Array(ni * nj);
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) b[j * ni + i] = (a[j * ni + Math.max(0, i - 1)] + 2 * a[j * ni + i] + a[j * ni + Math.min(ni - 1, i + 1)]) * 0.25;
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) a[j * ni + i] = (b[Math.max(0, j - 1) * ni + i] + 2 * b[j * ni + i] + b[Math.min(nj - 1, j + 1) * ni + i]) * 0.25;
    }
  }
  // stretch to 0..1 and centre on the mean (the landforms raise and lower the board about its own level)
  let lo = Infinity, hi = -Infinity, sum = 0;
  for (let k = 0; k < a.length; k++) { if (a[k] < lo) lo = a[k]; if (a[k] > hi) hi = a[k]; sum += a[k]; }
  const span = hi - lo || 1, mean = (sum / a.length - lo) / span;
  for (let k = 0; k < a.length; k++) a[k] = ((a[k] - lo) / span - mean) * GENERIC.gain;
  return { a, ni, nj, i0, j0, invDu: 1 / du, invDv: 1 / dv };
}

/** Cubic B-spline read of a lattice at texture coordinates (clamped at its edge). */
function readLattice(L, su, sv) {
  const x = su * L.invDu - L.i0, y = sv * L.invDv - L.j0;
  let ix = Math.floor(x), iy = Math.floor(y);
  if (ix < 1) ix = 1; else if (ix > L.ni - 3) ix = L.ni - 3;
  if (iy < 1) iy = 1; else if (iy > L.nj - 3) iy = L.nj - 3;
  let fx = x - ix, fy = y - iy;
  fx = fx < 0 ? 0 : fx > 1 ? 1 : fx; fy = fy < 0 ? 0 : fy > 1 ? 1 : fy;
  const gx = 1 - fx, gy = 1 - fy;
  const wx0 = gx * gx * gx / 6, wx1 = (3 * fx * fx * fx - 6 * fx * fx + 4) / 6, wx3 = fx * fx * fx / 6, wx2 = 1 - wx0 - wx1 - wx3;
  const wy0 = gy * gy * gy / 6, wy1 = (3 * fy * fy * fy - 6 * fy * fy + 4) / 6, wy3 = fy * fy * fy / 6, wy2 = 1 - wy0 - wy1 - wy3;
  const a = L.a, ni = L.ni;
  let o = (iy - 1) * ni + ix - 1;
  const r0 = a[o] * wx0 + a[o + 1] * wx1 + a[o + 2] * wx2 + a[o + 3] * wx3; o += ni;
  const r1 = a[o] * wx0 + a[o + 1] * wx1 + a[o + 2] * wx2 + a[o + 3] * wx3; o += ni;
  const r2 = a[o] * wx0 + a[o + 1] * wx1 + a[o + 2] * wx2 + a[o + 3] * wx3; o += ni;
  const r3 = a[o] * wx0 + a[o + 1] * wx1 + a[o + 2] * wx2 + a[o + 3] * wx3;
  return r0 * wy0 + r1 * wy1 + r2 * wy2 + r3 * wy3;
}

const LATTICES = new WeakMap(); // params object (one per heightmap sampler) -> { key: lattice }
function genericLand(fn, su, sv, aspect, params, refs, method, folded) {
  let m = LATTICES.get(params);
  if (!m) { m = {}; LATTICES.set(params, m); }
  const key = method * 2 + (folded ? 1 : 0);
  const L = m[key] || (m[key] = buildLattice(fn, aspect, params, refs, method, folded));
  return readLattice(L, su, sv);
}

/**
 * THE MECHANISM: the fine value a filter hands to Pass 2. `fn` = the filter's own mode function, `decl` = its terrain
 * declaration (see the header; null = none), `amount` = the Filter Terrain slider, `method` 0 = as declared, 1..3 = force a
 * generic method (lab comparison only), `folded` = whether (su, sv) are symmetry-folded (the lattice's span).
 */
export function filterFine(fn, decl, amount, su, sv, aspect, params, refs, method = 0, folded = true) {
  const generic = method > 0 ? method : (decl && decl.kind === 'generic' ? 1 : 0);
  if (!decl && !generic) return fn(su, sv, aspect, params, refs);               // none
  if (!generic && decl.detail) {                                                 // embedded
    if (amount === 1) return fn(su, sv, aspect, params, refs);                   //   today, bit for bit
    const d = decl.detail(su, sv, aspect, params, refs);
    if (amount === 0) return d;
    return d + amount * (fn(su, sv, aspect, params, refs) - d);
  }
  const f = fn(su, sv, aspect, params, refs);                                    // crafted / generic
  if (amount === 0) return f;                                                    //   today, bit for bit, today's cost
  const land = generic ? genericLand(fn, su, sv, aspect, params, refs, generic, folded) : decl.land(su, sv, aspect, params, refs);
  return f + amount * land;
}

export const TWEAKS = Object.freeze([
  { key: 'shape', label: 'Shape (panel hills)', default: 1, min: 0, max: 2, step: 0.05, desc: 'How much of the Terrain Shape panel hills (1 = today)' },
  { key: 'filterTerrain', label: 'Filter Terrain', default: 0, min: 0, max: 2, step: 0.05, desc: "How much of the filter's own terrain" },
  { key: 'method', label: 'Terrain method (lab)', default: 0, min: 0, max: 3, step: 1, desc: '0 = as declared, 1 = generic magnified, 2 = generic low-pass, 3 = generic activity' },
  { key: 'combine', label: 'Combine (lab)', default: 0, min: 0, max: 1, step: 1, desc: '0 = add to the fine value before the valley / peak split (recommended), 1 = add to the coarse field' },
  { key: 'texSym', label: 'Texture symmetry (lab)', default: 0, min: 0, max: 1, step: 1, desc: '0 = same as the shape, 1 = None (texture + filter terrain unfolded)' },
]);

export const lab = { forceSolve: false }; // the probe sets it: run the solve at shape 1 too (checks coarseOf against the app)

/** Wrap `base` (a core/noise module or a proto) into a lab mode `id` with the Shape / Filter Terrain sliders. */
export function withTerrain(base, decl, { id, label }) {
  const def = decl ? decl.default : 0;
  const cMultiplier = base.cMultiplier;
  const baseFn = base.fn;
  const fn = function (su, sv, aspect, params, refs) {
    const t = params.tweaks ?? {};
    const shape = t.shape ?? 1, amount = t.filterTerrain ?? def, method = t.method ?? 0, combine = t.combine ?? 0;
    // texture coordinates: the shape's fold, or unfolded (texture symmetry None; branch texture-symmetry will hand the
    // filter its own fold -- here they are rebuilt from the raw board position)
    let tu = su, tv = sv, folded = true;
    if ((t.texSym ?? 0) === 1) {
      const z = params.mapZoom || 1;
      tu = 0.5 + (refs.rawU - 0.5 + (params.seedOffsetX || 0)) / z; tv = 0.5 + (refs.rawV - 0.5 + (params.seedOffsetY || 0)) / z; folded = false;
    }
    let F, cAdd = 0;
    if (combine === 0) F = filterFine(baseFn, decl, amount, tu, tv, aspect, params, refs, method, folded);
    else { // lab comparison: the landforms go to the COARSE field instead (fine = the detail alone)
      F = filterFine(baseFn, decl, 0, tu, tv, aspect, params, refs, method, folded);
      cAdd = amount === 0 ? 0 : filterFine(baseFn, decl, 1, tu, tv, aspect, params, refs, method, folded) - F;
      cAdd *= amount * 0.8;
    }
    if (shape === 1 && cAdd === 0 && !lab.forceSolve) return F;
    const C = coarseOf(su, sv, aspect, params, cMultiplier, refs.noiseCoarse);
    const hStar = lerp(F * LOW, PEAK_BASE + F * PEAK_RNG, shape * C + cAdd);
    return (hStar - C * PEAK_BASE) / (LOW + C * (PEAK_RNG - LOW));
  };
  return {
    id, label, cMultiplier, nominalRange: base.nominalRange || null,
    tweaks: [...(base.tweaks || []), ...TWEAKS.map((s) => (s.key === 'filterTerrain' ? { ...s, default: def } : s))],
    fn, base, decl,
  };
}
