/**
 * Wind Dunes v2 (Filter Lab prototype) -- a full SAND SEA, from Fred's two space photos (2026-12-26):
 *   ref 1 = a dense network of crescent / star dunes, slip faces all facing one way, three sizes
 *   ref 2 = long sinuous near-parallel LINEAR dunes that branch (Y-junctions), ripples in the corridors
 *
 * How it is built (every part is a HEIGHT, no shading tricks):
 *   1. Crest lines   -- the zero lines of a smooth noise: they wander, close into loops and meet = a linked network.
 *                       Two unrelated sets are laid over each other, which adds the branches (Y-junctions).
 *   2. Dune profile  -- the height falls away from the crest line on both sides: slowly on the side the wind comes
 *                       from (windward ramp), fast on the downwind side (slip face). Which side is downwind is read
 *                       from the noise's own slope along the wind, so every slip face looks the same way; a crest
 *                       that runs ALONG the wind gets two equal flanks (a linear dune / a star arm).
 *   3. Dune Type     -- only the noise's stretch: across the wind = crescent rows (0), none = star / honeycomb
 *                       network (0.3), along the wind = long linear dunes (1). One continuous slider.
 *   4. Hierarchy     -- the same dunes again 2.5x smaller, standing in the hollows and low on the flanks; they never
 *                       stretch along the wind, so under linear dunes they fill the corridors.
 *   5. Ripples       -- small asymmetric waves across the wind (their size follows Scale, not Dune Size).
 *   6. Interdune flats -- a slow noise drowns the dunes in a flat floor in places (small dunes and ripples stay).
 *
 * Crests are slope breaks (the height itself is continuous everywhere), rounded over `1 - Crest Sharpness`. Flank runs
 * are set in DISTANCE from the crest line (noise value / noise slope), not in noise value, so a slip face keeps its
 * width where the noise is steep: no beaded or broken crests. MEASURED 2026-12-26 on 4x6 at 40 samples/in: the
 * steepest slip faces span 2-3 samples.
 */
export const id = 'dunesV2';
export const label = 'Wind Dunes v2';
export const cMultiplier = 2.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): Dune Type 0 / 0.3 / 1, seeds 1-6 x 4x6 / 7x9 / 12x9 boards, the
// 0.5 / 99.5 percentiles (means 0.002-0.006 and 0.563-0.576)
export const nominalRange = [0.0, 0.58];

export const tweaks = [
  { key: 'windDirection',  label: 'Wind Direction',  default: 20,   min: 0,   max: 360, step: 5,    desc: 'Where the wind blows to (degrees); slip faces look that way' },
  { key: 'duneSize',       label: 'Dune Size',       default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the big dunes (the small dunes follow; ripples keep their size)' },
  { key: 'duneType',       label: 'Dune Type',       default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = crescent rows across the wind, 0.3 = star network, 1 = long linear dunes along the wind' },
  { key: 'crestSharpness', label: 'Crest Sharpness', default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Higher = knife-edge crests, lower = rounded' },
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

const W_LEE = 0.10;   // slip face run, in dune cells
const W_STOSS = 0.30; // windward ramp run: 3x gentler
const W_MID = 0.16;   // a crest running along the wind: two equal flanks

/**
 * The dune cross-section. d = signed distance from the crest line (cells), lee = -1 .. 1: +1 when the downwind side is
 * the d > 0 side, -1 when it is the d < 0 side, 0 for a crest running along the wind; wide = width multiplier.
 * Returns 1 on the crest, 0 on the floor. Exported for tests.
 */
export function _duneProfile(d, lee, round, wide = 1) {
  const k = Math.abs(lee);
  const wPos = (W_MID + k * ((lee > 0 ? W_LEE : W_STOSS) - W_MID)) * wide;
  const wNeg = (W_MID + k * ((lee > 0 ? W_STOSS : W_LEE) - W_MID)) * wide;
  const h = smin(1 + d / wNeg, 1 - d / wPos, round);
  return h > 0 ? h : 0;
}

/** One set of dunes. a = downwind, c = across (cells); fa / fc = the noise's frequency along / across the wind. */
function duneSet(noise, a, c, fa, fc, ox, oy, round, wide) {
  const E = 0.02;
  const f = (aa, cc) => noise.noise2(aa * fa + ox, cc * fc + oy) + 0.45 * noise.noise2(aa * fa * 2.15 + oy + 3.3, cc * fc * 2.09 + ox + 8.1);
  const n = f(a, c);
  const ga = (f(a + E, c) - n) / E, gc = (f(a, c + E) - n) / E; // the noise's slope along / across the wind
  // n / slope = the distance to the crest line, so a flank has the same run (in samples) wherever the noise is steep
  // or shallow -- a slip face can never get thinner than W_LEE cells. The (kk * n)^2 term keeps that true away from
  // the crest, where the noise flattens toward its own peak (for a sine wave it makes the estimate exact at the
  // crest and never steeper than 1 anywhere)
  const kk = Math.PI * Math.max(fa, fc);
  const d = n / Math.sqrt(ga * ga + gc * gc + kk * kk * n * n + 0.05);
  const lee = ga / Math.sqrt(ga * ga + gc * gc + 0.3); // -1 .. 1: how squarely the crest faces the wind, and which side is downwind
  return _duneProfile(d, lee, round, wide);
}

/** A dune layer: two unrelated sets, the second laid over the first (= branches and Y-junctions). */
function duneLayer(noise, a, c, fa, fc, off, round, wide) {
  const s1 = duneSet(noise, a, c, fa, fc, off + 11.3, off + 4.7, round, wide);
  const s2 = duneSet(noise, a, c, fa * 1.15, fc * 1.15, off + 37.9, off + 21.4, round, wide);
  return s1 + 0.8 * s2 * (1 - s1);
}

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp, noiseCoarse } = noiseRefs;
  const t = params.tweaks ?? {};
  const windDeg  = t.windDirection  ?? 20;
  const duneSize = t.duneSize       ?? 1.0;
  const duneType = t.duneType       ?? 0.0;
  const sharp    = t.crestSharpness ?? 0.7;
  const small    = t.smallDunes     ?? 0.5;
  const ripple   = t.rippleAmount   ?? 0.35;
  const flats    = t.interduneFlats ?? 0.3;

  const round = (1 - sharp) * 0.5 + 0.03; // crest rounding, in dune heights (never 0: no aliasing knife edge)

  // board coordinates in "mega-dune cells", turned so +a is downwind
  const f = scale * 1.55 / duneSize;
  const X = su * aspect * f, Y = sv * f;
  const wr = windDeg * Math.PI / 180;
  const cw = Math.cos(wr), sw = Math.sin(wr);
  // organic bends (the app's Warp slider)
  const wx = noiseWarp.fbm(X * 0.35, Y * 0.35, 2) * 0.55 * warpIntensity;
  const wy = noiseWarp.fbm(X * 0.35 + 5.2, Y * 0.35 + 1.3, 2) * 0.55 * warpIntensity;
  const a = (X + wx) * cw + (Y + wy) * sw;
  const c = -(X + wx) * sw + (Y + wy) * cw;

  // 3. Dune Type = the stretch: 0 across the wind (crescent rows), 0.3 none (star network), 1 along it (linear)
  const st = 0.5 * Math.pow(9, duneType); // 0.5 .. 4.5: how much longer along the wind than across
  const fa = 0.62 / Math.sqrt(st), fc = 0.62 * Math.sqrt(st);

  // 1-2, 4. mega-dunes + the smaller dunes
  const SUB = 2.5;
  const mega = duneLayer(noiseFine, a, c, fa, fc, 0, round, 1) * (0.75 + 0.5 * noiseCoarse.noise2(X * 0.4 + 2.2, Y * 0.4 + 9.9));
  // the small dunes never stretch along the wind: under linear dunes they stay short and fill the corridors (ref 2)
  const stS = Math.min(st, 1.2);
  const sub = small > 0 ? duneLayer(noiseFine, a * SUB, c * SUB, 0.62 / Math.sqrt(stS), 0.62 * Math.sqrt(stS), 60, round, 1.4) : 0;

  // 6. interdune flats: the dunes sink into a flat floor where the slow noise is low
  const fl = noiseCoarse.fbm(X * 0.3 + 7.1, Y * 0.3 + 3.3, 2) * 0.5 + 0.5; // mostly 0.25 .. 0.75
  const sink = flats * 1.1 * (1 - sstep(0.2 + flats * 0.25, 0.45 + flats * 0.4, fl));
  const big = Math.max(0, mega - sink);
  // small dunes ride on the windward flanks and stand in the hollows; lower on the flats
  const patch = sstep(-0.35, 0.25, noiseCoarse.noise2(X * 0.55 + 14.4, Y * 0.55 + 6.1)); // fields of small dunes
  const subAmp = small * 0.46 * (1 - 0.6 * sink) * (0.45 + 0.55 * patch);
  let h = big * 0.62 + sub * subAmp * (1 - 0.75 * big);

  // 5. ripples: small asymmetric waves across the wind
  if (ripple > 0) {
    // their size follows the app's Scale only, not Dune Size: about 7 samples a wave on the default board, so a
    // small Dune Size cannot push them under the sample grid
    const ra = a * duneSize, rc = c * duneSize;
    const ph = ra * 6.0 + noiseFine.noise2(ra * 1.3 + 9.1, rc * 2.2 + 4.4) * 1.3 + noiseFine.noise2(rc * 0.8, ra * 0.5) * 2.5;
    const fr = ph - Math.floor(ph);
    const tri = fr < 0.65 ? fr / 0.65 : (1 - fr) / 0.35;
    h += tri * ripple * 0.085 * (1 - 0.5 * big);
  }
  return h;
};
