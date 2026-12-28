/**
 * Wind Dunes (v2) -- a full SAND SEA, from Fred's two space photos (2026-12-26):
 *   ref 1 = a dense network of crescent / star dunes, slip faces all facing one way, three sizes
 *   ref 2 = long sinuous near-parallel LINEAR dunes that branch (Y-junctions), smaller dunes + ripples in the corridors
 *
 * How it is built (every part is a HEIGHT, no shading tricks):
 *   1. Crest lines   -- the zero lines of a smooth noise: they wander, close into loops and meet = a linked network.
 *                       A second set is laid over it: over the whole first set at the crescent end (crossings = ref
 *                       1's dense net); toward linear, and in patches of the small dunes, on ONE side of the first
 *                       set's crests only, so its crests end on a first-set crest = forks (Y / T junctions).
 *   2. Dune profile  -- the height falls away from the crest line on both sides: slowly on the side the wind comes
 *                       from (windward ramp), fast on the downwind side (slip face). Which side is downwind is read
 *                       from the noise's own slope along the wind, so every slip face looks the same way; a crest
 *                       that runs ALONG the wind gets two equal flanks (a linear dune / a star arm).
 *   3. Dune Type     -- the noise's stretch: across the wind = crescent rows (0), none = star / honeycomb network
 *                       (0.3), along the wind = long linear dunes (1). Toward 1 the big ridges also space out and
 *                       widen, so they stay the main relief with corridors between them (ref 2).
 *   4. Small dunes   -- the same construction 2.5x smaller, standing in the hollows / corridors and low on the flanks.
 *                       They are IRREGULAR (Fred 2026-12-26): their own domain warp bends them and changes their
 *                       spacing, a segment noise breaks them into pieces of varied length, a patch noise fades them
 *                       out in places, and some branch off -- from each other (forks in patches) and as side arms
 *                       that run up onto the big crests (in other patches).
 *                       Under linear dunes they turn transverse (across the wind), like the corridors of ref 2.
 *   5. Ripples       -- small asymmetric waves across the wind (their size follows Scale, not Dune Size), warped and
 *                       patchy; they fade where the warp would squeeze them under ~4 samples a wave (no beads).
 *   6. Interdune flats -- a slow noise lowers the big dunes onto a floor in places (small dunes and ripples stay).
 *
 * Symmetry: the big dunes mirror with the board; the small dunes and ripples are laid on the UNFOLDED board
 * (noiseRefs.rawU / rawV, the same zoom + pan as terrain.js foldUV -- the Mars v2 precedent), so no seam of mirrored fine
 * detail shows at the axis; the fold itself is rounded over a narrow band so the big dunes have no crease there.
 *
 * Crests are slope breaks rounded over a DISTANCE (Crest Sharpness), and flank runs are set in distance from the crest
 * line (noise value / noise slope), so a slip face keeps its width wherever the noise is steep. The noise slope is the
 * noise's own analytic derivative (one evaluation instead of three).
 *
 * Graduated 2026-12-28 from the Filter Lab proto tools/filter-lab/protos/dunes-v2.js (branch origin/filter-dunes-v2, 0d9ac341): the code below is that
 * proto's, so the app gives the heights Fred approved in the lab (tests/noise-rework-pins.test.js). Changed on the way in:
 * id / label, and the symmetry reads -- the proto predates Texture Symmetry (core/fold.js): the filter now reads the
 * TEXTURE's fold (textureSymmetryOf), which is the shape's own on every board that leaves Texture Symmetry at 'Same as shape';
 * and the proto's tweak key crestSharpness is crestSharp here (same label, range and default): the old filter had a
 * crestSharpness of its own, 0.8 .. 4, which a saved board may still carry.
 * Owner override 2026-12-26: a reworked filter replaces its code in place with no old-look pin; the old tweak keys a saved
 * board may still carry (crestSharpness, windCurve, rippleStrength) are not read.
 */
import { textureSymmetryOf, unfoldedUV } from '../fold.js';

export const id = 'dunes';
export const label = 'Wind Dunes';
export const cMultiplier = 2.0;
// MEASURED round 2 (2026-12-26, tools/filter-lab): Dune Type 0 / 0.3 / 1, seeds 1-6 x 4x6 / 7x9 / 12x9 boards, the
// 0.5 / 99.5 percentiles (means 0.000 and 0.579-0.605)
export const nominalRange = [0.0, 0.6];

export const tweaks = [
  { key: 'windDirection',  label: 'Wind Direction',  default: 20,   min: 0,   max: 360, step: 5,    desc: 'Where the wind blows to (degrees); slip faces look that way' },
  { key: 'duneSize',       label: 'Dune Size',       default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the big dunes (the small dunes follow; ripples keep their size)' },
  { key: 'duneType',       label: 'Dune Type',       default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = crescent rows across the wind, 0.3 = star network, 1 = long linear dunes along the wind' },
  // (key crestSharp, not the old filter's crestSharpness -- that one ran 0.8 .. 4: a saved board's old value is not read)
  { key: 'crestSharp',     label: 'Crest Sharpness', default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Higher = knife-edge crests, lower = rounded' },
  { key: 'smallDunes',     label: 'Small Dunes',     default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Amount of smaller dunes on and between the big ones' },
  { key: 'rippleAmount',   label: 'Ripples',         default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: 'Fine ripples on the flanks and in the hollows' },
  { key: 'interduneFlats', label: 'Interdune Flats', default: 0.3,  min: 0.0, max: 1.0, step: 0.05, desc: 'Share of flat floor between the dunes' },
];

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** min(a, b) rounded over k (k = 0: the plain min, a knife edge) */
function smin(a, b, k) {
  if (k <= 1e-6) return Math.min(a, b);
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// core/noise.js PerlinNoise.noise2 with its analytic gradient (same permutation table, same gradients, same value).
// out = [value, d/dx, d/dy]. It reads PerlinNoise's private _perm (kept here on graduation: core/noise.js is a shared engine file, left untouched).
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
function noiseD(noise, x, y, out) {
  const p = noise._perm;
  const fx = Math.floor(x), fy = Math.floor(y);
  const X = fx & 255, Y = fy & 255;
  const xf = x - fx, yf = y - fy;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const du = 30 * xf * xf * (xf * (xf - 2) + 1), dv = 30 * yf * yf * (yf * (yf - 2) + 1);
  const aa = p[p[X] + Y] & 11, ab = p[p[X] + Y + 1] & 11, ba = p[p[X + 1] + Y] & 11, bb = p[p[X + 1] + Y + 1] & 11;
  const n00 = GX[aa] * xf + GY[aa] * yf, n10 = GX[ba] * (xf - 1) + GY[ba] * yf;
  const n01 = GX[ab] * xf + GY[ab] * (yf - 1), n11 = GX[bb] * (xf - 1) + GY[bb] * (yf - 1);
  const x0 = n00 + u * (n10 - n00), x1 = n01 + u * (n11 - n01);
  out[0] = x0 + v * (x1 - x0);
  const dx0 = GX[aa] + u * (GX[ba] - GX[aa]) + du * (n10 - n00), dx1 = GX[ab] + u * (GX[bb] - GX[ab]) + du * (n11 - n01);
  const dy0 = GY[aa] + u * (GY[ba] - GY[aa]), dy1 = GY[ab] + u * (GY[bb] - GY[ab]);
  out[1] = dx0 + v * (dx1 - dx0);
  out[2] = dy0 + v * (dy1 - dy0) + dv * (x1 - x0);
  return out;
}
export const _noiseD = noiseD;

const W_LEE = 0.10;   // slip face run, in dune cells
const W_STOSS = 0.30; // windward ramp run: 3x gentler
const W_MID = 0.16;   // a crest running along the wind: two equal flanks

/**
 * The dune cross-section. d = signed distance from the crest line (cells), lee = -1 .. 1: +1 when the downwind side is
 * the d > 0 side, -1 when it is the d < 0 side, 0 for a crest running along the wind; wide = width multiplier;
 * round = the crest's rounding, as a DISTANCE (cells). Returns 1 on a knife crest, 0 on the floor. Exported for tests.
 */
export function _duneProfile(d, lee, round, wide = 1) {
  const k = Math.abs(lee);
  const wPos = (W_MID + k * ((lee > 0 ? W_LEE : W_STOSS) - W_MID)) * wide;
  const wNeg = (W_MID + k * ((lee > 0 ? W_STOSS : W_LEE) - W_MID)) * wide;
  const h = smin(1 + d / wNeg, 1 - d / wPos, round < 0 ? 0.03 + 0.15 : round * (1 / wNeg + 1 / wPos));
  return h > 0 ? h : 0;
}

const _n1 = [0, 0, 0], _n2 = [0, 0, 0];
const _set = { d: 0 }; // duneSet leaves the signed distance to its crest line here
/** One set of dunes at (a, c) (a = downwind, c = across, in cells); fa / fc = the noise's frequency along / across the wind. */
function duneSet(noise, a, c, fa, fc, ox, oy, round, wide, oct2 = 0.45) {
  noiseD(noise, a * fa + ox, c * fc + oy, _n1);
  if (oct2 > 0) noiseD(noise, a * fa * 2.15 + oy + 3.3, c * fc * 2.09 + ox + 8.1, _n2); else _n2[0] = _n2[1] = _n2[2] = 0;
  const n = _n1[0] + oct2 * _n2[0];
  const ga = fa * (_n1[1] + oct2 * 2.15 * _n2[1]), gc = fc * (_n1[2] + oct2 * 2.09 * _n2[2]); // the slope along / across the wind
  // n / slope = the distance to the crest line, so a flank has the same run (in samples) wherever the noise is steep
  // or shallow. The (kk * n)^2 term keeps that true away from the crest, where the noise flattens toward its own peak
  const kk = Math.PI * Math.max(fa, fc);
  const d = n / Math.sqrt(ga * ga + gc * gc + kk * kk * n * n + 0.05);
  _set.d = d;
  const lee = ga / Math.sqrt(ga * ga + gc * gc + 0.3); // -1 .. 1: how squarely the crest faces the wind, and which side is downwind
  return _duneProfile(d, lee, round, wide);
}

/**
 * A dune layer: a first set, then a second set whose crests live on ONE side of the first set's crests only (d1 > 0):
 * each second-set crest ends on a first-set crest = a fork (Y / T junction). `forks` 0..1 = how much of the second set
 * shows (a patch mask from the caller makes it occasional). Leaves the FIRST set's crest distance in _set.d.
 */
function duneLayer(noise, a, c, fa, fc, off, round, wide, forks, f2 = 1.15, cross = 0, oct2 = 0.45) {
  const s1 = duneSet(noise, a, c, fa, fc, off + 11.3, off + 4.7, round, wide, oct2);
  if (forks <= 0.001 && cross <= 0.001) return s1;
  const d1 = _set.d;
  const s2 = duneSet(noise, a, c, fa * f2, fc * f2, off + 37.9, off + 21.4, round, wide, oct2);
  _set.d = d1;
  const side = sstep(-0.04 * wide, 0.06 * wide, d1);
  const fork = Math.max(s1, s2 * side * forks);
  // cross = 1: the second set laid over the whole first one (crossings: the dense net of ref 1's crescent end)
  return cross > 0 ? fork + (s1 + 0.8 * s2 * (1 - s1) - fork) * cross : fork;
}

const _uf = {}; // unfoldedUV's out

/** Filter Terrain 0's level ground (core/noise/filter-terrain.js): the level that keeps the board's mean height when the
 *  slider moves -- MEASURED 2026-12-28 at the default tweaks, seeds 42 / 1 / 7 x aspects 7:9 / 4:6 / 12:9 (70 x 90
 *  samples): mean(fn) - mean(detail at 0) ran 0.13 .. 0.20, mean 0.16. */
export const DUNES_LEVEL = 0.16;
/**
 * The sand sea; `land` false = its LANDSCAPE level (Filter Terrain 0): the big dunes and the interdune flats are left out
 * -- the ground at DUNES_LEVEL, the small dunes and ripples laid on it as on open floor (no big crest to keep off). `land`
 * true = the filter, every expression as before (fn: the heights to the bit).
 */
function sandSea(su, sv, aspect, params, noiseRefs, land) {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp, noiseCoarse } = noiseRefs;
  const t = params.tweaks ?? {};
  const windDeg  = t.windDirection  ?? 20;
  const duneSize = t.duneSize       ?? 1.0;
  const duneType = t.duneType       ?? 0.0;
  const sharp    = t.crestSharp     ?? 0.7;
  const small    = t.smallDunes     ?? 0.5;
  const ripple   = t.rippleAmount   ?? 0.35;
  const flats    = t.interduneFlats ?? 0.3;

  // crest rounding as a DISTANCE from the crest line (cells): 0.006 (knife) .. 0.13 (round); squared, so the default
  // 0.7 stays crisp and the low end rounds the crests clearly
  const round = 0.006 + (1 - sharp) * (1 - sharp) * 0.125;

  // ── symmetry: the big dunes mirror (fold rounded over a narrow band: no crease on the axis); the fine detail reads
  //    the unfolded board ──
  const sym = textureSymmetryOf(params); // the TEXTURE's fold: what su / sv were folded by
  const fxs = sym === 'x' || sym === 'radial', fys = sym === 'y' || sym === 'radial';
  // (terrain.js folds as |z - axis| * 2, which squeezes a mirrored half 2x along the folded axis: undone here, as in Mars v2)
  let gu = fxs ? su * 0.5 : su, gv = fys ? sv * 0.5 : sv, fu = su, fv = sv;
  if ((fxs || fys) && typeof noiseRefs.rawU === 'number') {
    const { zu, zv } = unfoldedUV(params, noiseRefs, _uf);
    const E = 0.02; // the fold's rounding (board fraction)
    if (fxs) { const q = zu - 0.5 - (params.symOffsetX || 0); gu = Math.sqrt(q * q + E * E); }
    if (fys) { const q = zv - 0.5 - (params.symOffsetY || 0); gv = Math.sqrt(q * q + E * E); }
    fu = zu; fv = zv;
  }

  // board coordinates in "mega-dune cells", turned so +a is downwind
  const f = scale * 1.55 / duneSize;
  const wr = windDeg * Math.PI / 180;
  const cw = Math.cos(wr), sw = Math.sin(wr);
  const windFrame = (U, V) => {
    const X = U * aspect * f, Y = V * f;
    const wx = noiseWarp.fbm(X * 0.35, Y * 0.35, 2) * 0.55 * warpIntensity; // organic bends (the app's Warp slider)
    const wy = noiseWarp.fbm(X * 0.35 + 5.2, Y * 0.35 + 1.3, 2) * 0.55 * warpIntensity;
    return { X, Y, a: (X + wx) * cw + (Y + wy) * sw, c: -(X + wx) * sw + (Y + wy) * cw };
  };
  const B = windFrame(gu, gv);
  const Fd = (fxs || fys) ? windFrame(fu, fv) : B;
  const { X, Y, a, c } = B;

  // 3. Dune Type = the stretch: 0 across the wind (crescent rows), 0.3 none (star network), 1 along it (linear)
  const st = 0.5 * Math.pow(9, duneType); // 0.5 .. 4.5: how much longer along the wind than across
  const lin = sstep(0.35, 1.0, duneType); // 0 .. 1: how "linear" the field is
  // linear ridges space out across the wind and widen: ref 2's big distinct ridges with corridors between
  const space = 1 - 0.30 * lin;
  const fa = 0.62 / Math.sqrt(st), fc = 0.62 * Math.sqrt(st) * space;
  const wideBig = 1 + 0.5 * lin;

  // 1-2. mega-dunes: crossing sets at the crescent end (ref 1's net), forks toward linear (ref 2's Y-junctions)
  // one slow noise sets the big dunes' height AND where the flats are: the floor opens where the dunes run low
  const nC = noiseCoarse.noise2(X * 0.4 + 2.2, Y * 0.4 + 9.9);
  const mega = duneLayer(noiseFine, a, c, fa, fc, 0, round, wideBig, 0.85 - 0.35 * lin, 1.15, 1 - lin) * (0.75 + 0.5 * nC);

  // 6. interdune flats: the big dunes sink onto a floor where the slow noise is low (range rescaled: 1 still leaves dunes)
  const fl = nC * 0.5 + 0.5; // mostly 0.2 .. 0.8
  const fe = flats * 0.45;
  const sink = land ? fe * 0.9 * (1 - sstep(0.22 + fe * 0.25, 0.47 + fe * 0.4, fl)) : 0;
  const big = land ? Math.max(0, mega - sink) : 0;
  let h = land ? big * 0.62 : DUNES_LEVEL;

  // a medium patch noise shared by the small dunes and the ripples
  const pw = (small > 0 || ripple > 0) ? noiseWarp.noise2(Fd.X * 1.3 + 3.1, Fd.Y * 1.3 + 8.8) : 0;

  // 4. small dunes (unfolded board on a mirrored board), irregular
  if (small > 0) {
    const SUB = 2.5;
    // their own warp, at a few small-dune wavelengths: bends the crests 20-40 deg off the wind and stretches / squeezes
    // their spacing
    const sa = Fd.a * SUB, sc = Fd.c * SUB;
    const ww = 0.3, wf = 0.8; // MEASURED round 2: amp 0.3 @ 0.8 scored best vs ref 1; 1.0+ turned them into blobs
    const swa = sa + noiseWarp.noise2(sa * wf + 41.7, sc * wf + 13.9) * ww;
    const swc = sc + noiseWarp.noise2(sa * wf + 71.2, sc * wf + 55.1) * ww;
    // crescent rows at the crescent end; transverse (across the wind) under linear dunes
    const stS = Math.min(st, 1.2) * (1 - lin) + 0.5 * lin;
    const pS = 0.62 / Math.sqrt(stS), qS = 0.62 * Math.sqrt(stS);
    // some branch off each other: in fork patches the second set only forks off the first (no crossings); one noise
    // gives the fork patches where it is high and the side-arm patches (below) where it is low
    const nFA = noiseCoarse.noise2(Fd.X * 0.65 + 23.3, Fd.Y * 0.65 + 31.1);
    const forkPatch = sstep(0.05, 0.45, nFA), armPatch = sstep(0.05, 0.45, -nFA);
    let sub = duneLayer(noiseFine, swa, swc, pS, qS, 60, round, 1.1, 1, 1.15, 1 - forkPatch);
    // broken crests: a segment noise along the crests cuts them into pieces of varied length
    sub *= sstep(-0.45, 0.1, noiseFine.noise2(swa * 0.55 + 101.3, swc * 0.25 + 17.7));
    // fields of small dunes, fading out entirely in places
    const patch = sstep(-0.45, 0.35, noiseCoarse.noise2(Fd.X * 0.55 + 14.4, Fd.Y * 0.55 + 6.1) + 0.5 * pw);
    // they sit low in the corridors under linear dunes and keep off the big crests ... except in "arm" patches, where
    // they run up onto the big crest = side arms branching off it
    const keepOff = (1 - 0.75 * big) * (1 - lin * 0.85 * sstep(0, 0.45, big));
    const onBig = keepOff + (1 - keepOff) * armPatch * 0.8;
    const subAmp = small * (0.46 - 0.01 * lin) * (1 - 0.6 * sink) * (0.25 + 0.75 * patch);
    h += sub * subAmp * onBig;
  }

  // 5. ripples: small asymmetric waves across the wind, warped and patchy (unfolded board on a mirrored board)
  if (ripple > 0) {
    // their size follows the app's Scale only, not Dune Size: about 7 samples a wave on the default board
    const ra = Fd.a * duneSize, rc = Fd.c * duneSize;
    noiseD(noiseFine, ra * 1.3 + 9.1, rc * 2.2 + 4.4, _n1);
    noiseD(noiseFine, rc * 0.8, ra * 0.5, _n2);
    const ph = ra * 6.0 + _n1[0] * 1.3 + _n2[0] * 2.5;
    // the phase's slope = waves per cell; past ~9 (about 4 samples a wave) they would bead: fade them there
    const pa = 6.0 + 1.3 * 1.3 * _n1[1] + 2.5 * 0.5 * _n2[2], pc = 1.3 * 2.2 * _n1[2] + 2.5 * 0.8 * _n2[1];
    const dens = Math.sqrt(pa * pa + pc * pc);
    const fr = ph - Math.floor(ph);
    // a rounded asymmetric wave (no sawtooth corner: the corner aliased into stair steps)
    const tri = fr < 0.65 ? sstep(0, 0.65, fr) : 1 - sstep(0.65, 1, fr);
    const rpatch = 0.45 + 0.55 * sstep(-0.4, 0.3, -pw);
    h += tri * ripple * 0.085 * (1 - 0.5 * big - 0.3 * lin * sstep(0, 0.4, big)) * rpatch * (1 - sstep(8, 11, dens));
  }
  return h;
}
export const fn = (su, sv, aspect, params, noiseRefs) => sandSea(su, sv, aspect, params, noiseRefs, true);
/** Filter Terrain's `detail` (core/noise/filter-terrain.js FILTER_TERRAINS.dunes): the sand sea with its landscape level. */
export const detail = (su, sv, aspect, params, noiseRefs) => sandSea(su, sv, aspect, params, noiseRefs, false);
