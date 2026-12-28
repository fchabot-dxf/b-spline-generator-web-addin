/**
 * core/noise/filter-terrain.js -- FILTER TERRAIN (Fred 2026-12-26: "the shape is independent from texture, but I want
 * filters to have their own matching terrain too ... generalized, based on the texture, I could raise or lower the shape
 * panel one depending on how much of the texture terrain I want"; 2026-12-28: "Filters yes finish it").
 *
 * EVERY filter has a terrain of its own: broad landforms that match its texture. TERRAIN TEXTURE > Filter Terrain sets how
 * much of it; TERRAIN SHAPE > Shape Amount (P.shapeAmount, core/terrain.js) how much of the panel's hills. Both apply
 * together, the fine detail on top.
 *
 * THE ONE MECHANISM (withFilterTerrain, called once per heightmap by core/terrain.js where it picks the filter): a filter's
 * declaration resolves to
 *     detail(su, sv, ...)   the filter with its big landforms level
 *     land(su, sv, ...)     the landforms, a signed offset in the filter's own value units
 * and the fine value the terrain's Pass 1 gets is   fine = detail + amount * land.
 *
 * THE DECLARATIONS (FILTER_TERRAINS below, one row per filter id; a filter with no row gets GENERIC_TERRAIN):
 *   { kind: 'own', default: 1, detail }   EMBEDDED: the filter's fn already holds a landscape (Eroded Hills, Wind Dunes,
 *                                         Moon, Mars, Mountain Ridges). `detail` = the same filter with that landscape
 *                                         level; land = fn - detail. Amount 1 calls fn alone: the heights of every board
 *                                         saved before, to the bit.
 *   { kind: 'own', default, land }        CRAFTED: a landform designed for the filter (Reptile Scales' fold rolls); fn is
 *                                         the texture alone. Amount 0 calls fn alone.
 *   { kind: 'generic', default: 0 }       GENERIC: the landform is derived from the texture itself (genericLand below: the
 *                                         filter magnified, softened). Amount 0 calls fn alone: today's heights and cost.
 * The amount is the filter's own: P.filterTweaks[id].filterTerrain (absent = the declared default, so a saved board
 * builds as it did). Its sidebar row is drawn from filterTerrainRow(id) by core/noise/tweaks-ui.js.
 *
 * WHY A TABLE HERE and not an export of each filter module: Mars and Dunes are being re-tuned on another branch (their
 * files replaced whole), so their declarations must not live in those files. NOTE for that merge: `detail` below is the
 * filter's own fn with one term level -- when a filter's fn is rewritten, its `detail` here must be rewritten with it
 * (tests/filter-terrain.test.js pins each one at Filter Terrain 0.5 and fails until it is).
 */
import { foldSpecOf } from '../fold.js';
import { craterModel } from './crater-model.js';
import { craterField } from './craterField.js';
import { _duneCrossSection } from './dunes.js';
import * as ridges from './ridges.js';
import * as scales from './scales.js';

/** The tweak key the amount is stored under (P.filterTweaks[id][FILTER_TERRAIN_KEY]). */
export const FILTER_TERRAIN_KEY = 'filterTerrain';
/** The slider's travel (the row's min / max / step). */
export const FILTER_TERRAIN_RANGE = Object.freeze({ min: 0, max: 1, step: 0.05 });

const smooth01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ── EMBEDDED: Eroded Hills. Landscape = the warped FBM base hills; detail = the gullies on a level 0.5 ground (they keep
//    following the hidden hills' slopes, so the gully pattern does not move when the slider does). eroded.js's fn with
//    `base` level in the result ───────────────────────────────────────────────────────────────────────────────────────
const erodedDetail = (su, sv, aspect, params, noiseRefs) => {
  const { scale, roughness, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const gullyDepth = t.gullyDepth ?? 0.07, gullyDensity = t.gullyDensity ?? 5, slopeBias = t.slopeBias ?? 0.65;
  const f = scale * 1.5;
  const x = su * f * aspect, z = sv * f;
  const wa = 0.5 * warpIntensity;
  const wx = noiseWarp.noise2(x * 0.45 + 3.1, z * 0.45 + 7.4) * wa;
  const wz = noiseWarp.noise2(x * 0.45 + 8.6, z * 0.45 + 1.3) * wa;
  const base = (noiseFine.fbm(x + wx, z + wz, 3, 2.0, roughness) + 1) * 0.5;
  let g = 0, amp = 1, fr = 1.6;
  for (let o = 0; o < 3; o++) {
    const n = noiseWarp.noise2((x + wx * 2) * fr + o * 17, (z + wz * 2) * fr + o * 31);
    g += Math.pow(Math.max(0, 1 - Math.abs(n) * gullyDensity), 2.2) * amp;
    amp *= 0.5; fr *= 2.1;
  }
  const slope = Math.min(1, Math.max(0, (base - 0.25) * 2));
  return 0.5 - g * gullyDepth * ((1 - slopeBias) + slopeBias * slope);
};

// ── EMBEDDED: Moon Surface. Landscape = the two largest crater classes (basins with their rims, terraces and peaks);
//    detail = the knobbly ground and the three smaller classes. moon.js's fn with classDensity [0, 0, d, s, s] ─────────
const MOON_GROUND = 0.66, MOON_GAIN = 0.62, MOON_FLOOR = 0.16; // moon.js
const moonDetail = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const density = t.craterDensity ?? 1.0, small = t.smallCraters ?? 1.0, rough = t.roughness ?? 1.0;
  const wf = scale * 1.6;
  const wx = noiseWarp.noise2(su * wf * aspect + 3.1, sv * wf + 8.7) * warpIntensity * 0.045 / scale;
  const wy = noiseWarp.noise2(su * wf * aspect + 11.9, sv * wf + 1.3) * warpIntensity * 0.045 / scale;
  const u = su + wx / aspect, v = sv + wy;
  const X = u * scale * aspect, Y = v * scale;
  const n0 = noiseFine.noise2(X * 2.2 + 31.7, Y * 2.2 + 12.1);
  let knob = 0, amp = 1, px = X * 4.2, py = Y * 4.2;
  for (let o = 0; o < 3; o++) {
    const n = noiseFine.noise2(px + o * 17.3, py + o * 9.1);
    knob += (Math.sqrt(n * n + 0.006) - 0.25) * amp; amp *= 0.55;
    const qx = (px * 0.8 - py * 0.6) * 2.0; py = (px * 0.6 + py * 0.8) * 2.0; px = qx;
  }
  const patch = 0.45 + 0.55 * smooth01(noiseWarp.noise2(X * 0.75 + 7.7, Y * 0.75 + 3.3) * 1.3 + 0.5);
  const ground = (n0 * 0.08 + knob * 0.36) * rough * patch;
  const rimNoise = 2 * n0 / (1 + Math.abs(2 * n0));
  const h = craterModel(noiseFine, u, v, aspect, scale, ground, { classDensity: [0, 0, density, small, small], rimNoise });
  let val = MOON_GROUND + h * MOON_GAIN;
  if (val < MOON_FLOOR) val = 0.04 + (MOON_FLOOR - 0.04) * Math.exp((val - MOON_FLOOR) / (MOON_FLOOR - 0.04));
  return val;
};

// ── EMBEDDED: Wind Dunes. At the default scale one dune spans most of the board: the dune profile IS the landscape.
//    detail = the cross-ripples (still strongest toward the hidden crests) and the sand grain on a level 0.25 ground.
//    dunes.js's fn without its `dunes` term ───────────────────────────────────────────────────────────────────────────
const dunesDetail = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const crestSharpness = t.crestSharpness ?? 1.8, windCurve = t.windCurve ?? 0.6, rippleStrength = t.rippleStrength ?? 0.04;
  const ang = noiseWarp.fbm(su * 0.4, sv * 0.4, 2) * Math.PI * windCurve;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const wx = noiseWarp.fbm(su * 1.2, sv * 1.2, 3) * (warpIntensity * 1.5);
  const wy = noiseWarp.fbm(su * 1.2 + 5, sv * 1.2 + 9, 3) * (warpIntensity * 1.5);
  const u = ((su + wx) * ca - (sv + wy) * sa) * scale * 1.6;
  const v = ((su + wx) * sa + (sv + wy) * ca) * scale * 0.30;
  const phase = u + noiseFine.fbm(u * 0.3, v * 0.3, 3) * 1.6;
  const sharpened = _duneCrossSection(phase / (Math.PI * 2), crestSharpness);
  const ripples = Math.pow(Math.abs(Math.sin(v * scale * 24.0 + noiseFine.noise2(u, v) * 1.2)), 2.0) * rippleStrength * sharpened;
  const grain = (noiseFine.fbm(u * 8.0, v * 8.0, 3) + 1) * 0.5 * 0.04;
  return 0.25 + ripples + grain;
};

// ── EMBEDDED: Mars Surface. Landscape = the continental relief with its mesa terraces; detail = the dry channels (still
//    carved where the hidden highlands are), the craters, wind streaks, rust ridges and dust, on ground level at the
//    relief's mid value. mars.js's fn with `relief` level in the result ───────────────────────────────────────────────
const MARS_TERRACE_LEVELS = 5; // mars.js
const marsDetail = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const reliefHeight = t.reliefHeight ?? 0.55, riverDepth = t.riverDepth ?? 0.45, craterScale = t.craterScale ?? 0.18, ridgeAmount = t.ridgeAmount ?? 0.06;
  const cf = scale * 0.42;
  const wx = noiseWarp.fbm(su * 0.8, sv * 0.8, 2) * (warpIntensity * 1.0);
  const wy = noiseWarp.fbm(su * 0.8 + 5, sv * 0.8 + 9, 2) * (warpIntensity * 1.0);
  const reliefRaw = (noiseFine.fbm(su * cf * aspect + wx, sv * cf + wy, 5, 2.0, 0.5) + 1) * 0.5;
  const mesaMask = smooth01((reliefRaw - 0.50) / 0.20);
  const terracedRaw = Math.round(reliefRaw * MARS_TERRACE_LEVELS) / MARS_TERRACE_LEVELS;
  const relief = Math.pow(reliefRaw * (1 - mesaMask) + terracedRaw * mesaMask, 1.3) * reliefHeight * 1.7;
  const vf = scale * 2.2;
  const vwx = noiseWarp.fbm(su * 1.6, sv * 1.6, 3) * (warpIntensity * 1.6);
  const vwy = noiseWarp.fbm(su * 1.6 + 3, sv * 1.6 + 7, 3) * (warpIntensity * 1.6);
  const drainA = noiseFine.fractalRidge2((su + vwx) * vf * aspect, (sv + vwy) * vf, 5);
  const drainB = noiseFine.fractalRidge2((su + vwx) * vf * 1.7 * aspect + 4.4, (sv + vwy) * vf * 1.7 + 6.6, 4);
  const drainage = Math.max(drainA, drainB * 0.7);
  const valleys = -Math.pow(Math.max(0, drainage), 2.0) * riverDepth * 1.6 * Math.max(0, (relief - 0.08) / 0.45);
  const craters = craterField(noiseFine, su, sv, aspect, scale, { craterDensity: 0.22, craterDepth: (craterScale / 0.18) * 0.8, rimHeight: 0.35, saltOffset: 5000 });
  const windAngle = 0.4;
  const wsx = su * Math.cos(windAngle) + sv * Math.sin(windAngle), wsy = -su * Math.sin(windAngle) + sv * Math.cos(windAngle);
  const streaks = noiseFine.fbm(wsx * scale * 3.0, wsy * scale * 45.0, 2) * 0.012;
  const rust = noiseFine.fractalRidge2(su * scale * 1.4 * aspect + wx * 0.5, sv * scale * 1.4 + wy * 0.5, 4) * ridgeAmount;
  const dust = ((noiseFine.fbm(su * scale * 16.0 * aspect, sv * scale * 16.0, 3, 2.0, 0.45) + 1) * 0.5 - 0.5) * 0.04;
  const level = Math.pow(0.5, 1.3) * reliefHeight * 1.7; // the relief at its mid value
  return level + valleys + craters + streaks + rust + dust;
};

/** The declared terrains, by filter id (see the header). A filter with no row: GENERIC_TERRAIN. */
export const FILTER_TERRAINS = Object.freeze({
  eroded: Object.freeze({ kind: 'own', default: 1, detail: erodedDetail }),
  dunes:  Object.freeze({ kind: 'own', default: 1, detail: dunesDetail }),
  moon:   Object.freeze({ kind: 'own', default: 1, detail: moonDetail }),
  mars:   Object.freeze({ kind: 'own', default: 1, detail: marsDetail }),
  // Mountain Ridges: landscape = the massifs (the DEM's low-pass, the split its Mirror Detail uses); detail = the ridges
  // and channels on level ground (core/noise/ridges.js detail)
  ridges: Object.freeze({ kind: 'own', default: 1, detail: ridges.detail }),
  // CRAFTED: Reptile Scales (Fred: "reptile is an example of one that can benefit from its own terrain expression"). Its fn
  // is the texture alone (flat skin: scales, joints, creases, the wrinkles' small rolls); the landform is the big fold
  // rolls the scales ride on (core/noise/scales.js land), in the trough of which the creases sit at every amount
  scales: Object.freeze({ kind: 'own', default: 1, land: scales.land }),
});
export const GENERIC_TERRAIN = Object.freeze({ kind: 'generic', default: 0 });

/** A filter's terrain declaration (never null: every filter has a terrain). */
export function filterTerrainOf(id) {
  return Object.prototype.hasOwnProperty.call(FILTER_TERRAINS, id) ? FILTER_TERRAINS[id] : GENERIC_TERRAIN;
}
/** The amount a filter's tweaks hold: `tweaks[FILTER_TERRAIN_KEY]` when it is a number, else the declared default. */
export function filterTerrainAmount(id, tweaks) {
  const v = tweaks ? tweaks[FILTER_TERRAIN_KEY] : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : filterTerrainOf(id).default;
}
/** The Filter Terrain slider row of a filter, in the tweak-schema shape core/noise/tweaks-ui.js buildRow draws
 *  ({ key, label, default, min, max, step, desc, tier }): the declared default, FILTER_TERRAIN_RANGE's travel. */
export function filterTerrainRow(id) {
  const decl = filterTerrainOf(id);
  return Object.freeze({
    key: FILTER_TERRAIN_KEY, label: 'Filter Terrain', default: decl.default, ...FILTER_TERRAIN_RANGE, tier: 'easy',
    desc: decl.kind === 'own'
      ? "How much of this filter's own landscape (0 = its fine detail alone)"
      : 'Broad landforms made from this texture (0 = none)',
  });
}

// ── the GENERIC terrain: a smooth field derived from the filter itself ───────────────────────────────────────────────
// The filter magnified `zoom` x about the texture centre, sampled on `cells` lattice cells per texture unit (the board
// height at Map Zoom 1), softened with `blur` binomial passes (big stones -> boulder mounds), stretched to 0..1 over the
// board and centred on its mean, x `gain`.
// Built ONCE per heightmap (per params object) in the TEXTURE's own coordinates (so it zooms, pans and mirrors with the
// texture), then read with a cubic B-spline (C2: no lattice print). The lattice does not depend on the grid being built:
// the preview, the Send grid and the Terrain Fit's reference sampling read the same field.
// VALUES (measured 2026-12-28, hills view, seed 42, 4 x 6 in; .evidence/filters-terrain/generic-tuning.png): the design
// proto's zoom 4 / blur 3 / gain 1.5 made a field of the right height (Stone: +-0.6 filter units) that did not READ on a
// flat-faced texture -- Stone magnified 4 x is one block face, a board-wide tilt lost under the Shape hills. Zoom 3 with
// blur 20 (about 3 lattice cells: 0.07 of the board height) gives two or three rounded swells per board on every generic
// filter, and gain 2.5 makes them show beside the hills at Filter Terrain 1.
export const GENERIC = Object.freeze({ zoom: 3, cells: 48, blur: 20, gain: 2.5 });

/** The texture coordinates' span over the board (core/fold.js foldUV's math on the texture's fold): [u0, u1, v0, v1]. */
function textureBounds(params) {
  const f = foldSpecOf(params, 'texture');
  const span = (off, fold, m) => {
    const a = 0.5 + (-0.5 + off) / f.mapZoom, b = 0.5 + (0.5 + off) / f.mapZoom;
    return fold ? [0, 2 * Math.max(Math.abs(a - m), Math.abs(b - m))] : [Math.min(a, b), Math.max(a, b)];
  };
  const [u0, u1] = span(f.seedOffsetX, f.fx, f.mx);
  const [v0, v1] = span(f.seedOffsetY, f.fy, f.my);
  return [u0, u1, v0, v1];
}

function buildLattice(fn, aspect, params, refs) {
  const [u0, u1, v0, v1] = textureBounds(params);
  const dv = 1 / GENERIC.cells, du = dv / aspect; // square cells on the board
  const i0 = Math.floor(u0 / du) - 2, j0 = Math.floor(v0 / dv) - 2;
  const ni = Math.ceil(u1 / du) + 3 - i0, nj = Math.ceil(v1 / dv) + 3 - j0;
  const a = new Float64Array(ni * nj), b = new Float64Array(ni * nj);
  const k = GENERIC.zoom;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    a[j * ni + i] = fn(0.5 + ((i0 + i) * du - 0.5) / k, 0.5 + ((j0 + j) * dv - 0.5) / k, aspect, params, refs);
  }
  for (let pass = 0; pass < GENERIC.blur; pass++) { // separable [1 2 1] / 4, edges repeated
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) b[j * ni + i] = (a[j * ni + Math.max(0, i - 1)] + 2 * a[j * ni + i] + a[j * ni + Math.min(ni - 1, i + 1)]) * 0.25;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) a[j * ni + i] = (b[Math.max(0, j - 1) * ni + i] + 2 * b[j * ni + i] + b[Math.min(nj - 1, j + 1) * ni + i]) * 0.25;
  }
  // stretch to 0..1 and centre on the mean (the landforms raise and lower the board about its own level)
  let lo = Infinity, hi = -Infinity, sum = 0;
  for (let q = 0; q < a.length; q++) { if (a[q] < lo) lo = a[q]; if (a[q] > hi) hi = a[q]; sum += a[q]; }
  const span = hi - lo || 1, mean = (sum / a.length - lo) / span;
  for (let q = 0; q < a.length; q++) a[q] = ((a[q] - lo) / span - mean) * GENERIC.gain;
  return { a, ni, nj, i0, j0, invDu: 1 / du, invDv: 1 / dv };
}

/** Cubic B-spline read of a lattice at texture coordinates (held at its edge). */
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

/**
 * THE MECHANISM: the filter `fn` (id `id`) with its Filter Terrain at the amount its tweaks hold. Called once per
 * heightmap; -> a mode function (su, sv, aspect, params, noiseRefs) => fine. At the amount that needs no terrain work
 * (embedded 1, crafted / generic 0) it hands back `fn` ITSELF: the heights and the cost of the filter alone.
 */
export function withFilterTerrain(fn, id, tweaks) {
  const decl = filterTerrainOf(id);
  const amount = filterTerrainAmount(id, tweaks);
  if (decl.kind === 'own' && decl.detail) {                                   // embedded
    if (amount === 1) return fn;                                              //   the filter as built, to the bit
    const detail = decl.detail;
    if (amount === 0) return detail;
    return (su, sv, aspect, params, refs) => {
      const d = detail(su, sv, aspect, params, refs);
      return d + amount * (fn(su, sv, aspect, params, refs) - d);
    };
  }
  if (amount === 0) return fn;                                                // crafted / generic: the filter alone
  if (decl.kind === 'own') {                                                  // crafted (fn first: its land may reuse fn's work)
    const land = decl.land;
    return (su, sv, aspect, params, refs) => {
      const f = fn(su, sv, aspect, params, refs);
      return f + amount * land(su, sv, aspect, params, refs);
    };
  }
  let lattice = null, latticeFor = null;                                      // generic: one lattice per params object
  return (su, sv, aspect, params, refs) => {
    const f = fn(su, sv, aspect, params, refs);
    if (latticeFor !== params) { lattice = buildLattice(fn, aspect, params, refs); latticeFor = params; }
    return f + amount * readLattice(lattice, su, sv);
  };
}
