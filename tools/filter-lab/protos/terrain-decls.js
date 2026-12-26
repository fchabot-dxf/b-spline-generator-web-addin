/**
 * FILTER TERRAIN declarations (Filter Lab design proto, never shipped): what each filter module would export as
 * `terrain` (see with-terrain.js for the mechanism and shots/filter-terrain/DESIGN.md for the design).
 *
 *   EMBEDDED  { kind: 'own', default: 1, detail }   the filter's fn already holds a landscape; `detail` = the same fn with
 *                                                   that landscape flat. Filter Terrain 1 = fn alone = today.
 *   CRAFTED   { kind: 'own', default: 0, land }     a landform designed for the filter (a signed offset in the filter's
 *                                                   value units); fn is untouched. Filter Terrain 0 = today.
 *   GENERIC   { kind: 'generic', default: 0 }       the derived field (with-terrain.js GENERIC).
 *
 * In the app the `detail` functions below would not be copies: the filter's own fn would take the landscape amount as one
 * more argument of a shared inner function (moon: the big craters' density x k; eroded: the base hills lerped to 0.5).
 */
import * as stone from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/stone.js';
import * as mycelium from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mycelium.js';
import * as moon from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/moon.js';
import * as eroded from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/eroded.js';
import * as reef from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/reef.js';
import * as dunes from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/dunes.js';
import { craterModel } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/crater-model.js';
import { withTerrain } from './with-terrain.js';

const smooth01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ── EMBEDDED: Eroded Hills. Landscape = the warped FBM base hills; detail = the gullies, on a level 0.5 ground (they
//    keep following the hidden hills' slopes, so the gully pattern does not move when the slider does) ──────────────────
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
export const erodedTerrain = Object.freeze({ kind: 'own', default: 1, detail: erodedDetail });

// ── EMBEDDED: Moon Surface. Landscape = the two largest crater classes (basins up to 0.30 / 0.14 of the board height,
//    with their rims, terraces and peaks); detail = the knobbly ground and the three smaller classes. moon.js's fn with
//    classDensity [0, 0, d, s, s] instead of [d, d, d, s, s] ─────────────────────────────────────────────────────────────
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
export const moonTerrain = Object.freeze({ kind: 'own', default: 1, detail: moonDetail });

// ── CRAFTED: Mycelial Web. Buried roots / fallen wood under the web: broad rounded swells that run with the main
//    tendrils (the same domain warp, 0.3 x their frequency, 2 octaves), on a soft forest-floor undulation. The web's
//    thick strands sit along the swells' crests, the hollows between stay thin ────────────────────────────────────────
const myceliumLand = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const wx = noiseWarp.fbm(su * 1.4, sv * 1.4, 3) * (warpIntensity * 1.2);
  const wy = noiseWarp.fbm(su * 1.4 + 3, sv * 1.4 + 8, 3) * (warpIntensity * 1.2);
  const f = scale * 2.2 * 0.3;
  const r = noiseFine.fractalRidge2((su + wx) * f * aspect, (sv + wy) * f, 2);
  const swell = smooth01((r - 0.30) / 0.60);
  const floor = (noiseFine.fbm(su * scale * 0.35 * aspect + 9.1, sv * scale * 0.35 + 4.7, 2, 2.0, 0.5) + 1) * 0.5;
  return (swell * 0.75 + floor * 0.25 - 0.45) * 0.42; // value units: the web itself spans about 0.05 .. 0.20
};
export const myceliumTerrain = Object.freeze({ kind: 'own', default: 0, land: myceliumLand });

// ── EMBEDDED: Wind Dunes. At the default scale one dune spans most of the board: the dune profile IS the landscape.
//    Landscape = the asymmetric dune cross-section; detail = the cross-ripples (still strongest toward the hidden crests)
//    and the sand grain on a level 0.25 ground. dunes.js's fn without its `dunes` term ────────────────────────────────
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
  const sharpened = dunes._duneCrossSection(phase / (Math.PI * 2), crestSharpness);
  const ripples = Math.pow(Math.abs(Math.sin(v * scale * 24.0 + noiseFine.noise2(u, v) * 1.2)), 2.0) * rippleStrength * sharpened;
  const grain = (noiseFine.fbm(u * 8.0, v * 8.0, 3) + 1) * 0.5 * 0.04;
  return 0.25 + ripples + grain;
};
export const dunesTerrain = Object.freeze({ kind: 'own', default: 1, detail: dunesDetail });

// ── CRAFTED: Coral Reef. Coral builds its own mound: each colony patch sits on a rounded reef dome (a bommie) and the
//    sand between sinks into channels. The dome is the filter's own colony field (same warp, same threshold tweak) read
//    as a wide soft step instead of the thin presence gate, so every dome is exactly under its colony ──────────────────
const reefLand = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const colonyThreshold = (params.tweaks ?? {}).colonyThreshold ?? 0.45;
  const colF = scale * 1.1;
  const colWx = noiseWarp.fbm(su * 1.6, sv * 1.6, 3) * (warpIntensity * 2.0);
  const colWy = noiseWarp.fbm(su * 1.6 + 4, sv * 1.6 + 9, 3) * (warpIntensity * 2.0);
  const colVal = (noiseFine.fbm(su * colF * aspect + colWx, sv * colF + colWy, 3) + 1) * 0.5;
  const dome = smooth01((colVal - (colonyThreshold - 0.16)) / 0.42);
  return (dome - 0.45) * 0.75; // value units: the reef spans about 0.06 .. 0.69
};
export const reefTerrain = Object.freeze({ kind: 'own', default: 0, land: reefLand });

export const stoneTerrain = Object.freeze({ kind: 'generic', default: 0 });

export const terrStone    = withTerrain(stone,    stoneTerrain,    { id: 'terrStone',    label: 'Stone + terrain (generic)' });
export const terrMycelium = withTerrain(mycelium, myceliumTerrain, { id: 'terrMycelium', label: 'Mycelial Web + terrain (crafted)' });
export const terrMoon     = withTerrain(moon,     moonTerrain,     { id: 'terrMoon',     label: 'Moon Surface + terrain (embedded)' });
export const terrEroded   = withTerrain(eroded,   erodedTerrain,   { id: 'terrEroded',   label: 'Eroded Hills + terrain (embedded)' });
export const terrDunes    = withTerrain(dunes,    dunesTerrain,    { id: 'terrDunes',    label: 'Wind Dunes + terrain (embedded)' });
export const terrReef     = withTerrain(reef,     reefTerrain,     { id: 'terrReef',     label: 'Coral Reef + terrain (crafted)' });
