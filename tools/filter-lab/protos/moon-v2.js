/**
 * Moon v2 (Filter Lab prototype, 2026-12-26) -- Fred marked "Moon crater" for a rework and sent two reference photos
 * (shots/filter-moon-v2/ref/, never shipped): craters at every size, peppered with tiny ones (also on the big craters'
 * flat floors), slightly polygonal outlines, doublets, soft worn rims, craters cutting older ones, small central peaks
 * on the big floors, knobbly rough ground between them -- and NO wide smooth maria.
 *
 * Why not the current 'moon' (core/noise/moon.js; measured in the lab, seed 42, 4x6 in):
 *  - its default mariaAmount 0.55 floods most of the board into smooth plains;
 *  - its values are mostly negative inside craters and the flat-board view keeps max(0, value): floors are sliced flat;
 *  - the straight seam where two craters' aprons meet, and the cell clip (both in crater-model-v2.js's header).
 *
 * v2 = knobbly ground + crater-model-v2.js (the separable seam-free crater model, to be shared with Mars), mapped into
 * the filter's 0..1 range around a ground level of GROUND so the whole relief stays above 0 in every view.
 */
import { craterModelV2 } from './crater-model-v2.js';

export const id = 'moonV2';
export const label = 'Moon v2';
export const cMultiplier = 3.0;
// MEASURED in the lab (2026-12-26): default tweaks, seeds 1-8 x 4x6 / 7x9 / 9x12 / 12x9 boards, the 0.5 / 99.5 percentiles
// (min 0.05, max 1.00; every tweak at its max: min 0.05, max 1.05 -- never below 0, so no view cuts a floor off)
export const nominalRange = [0.18, 0.80];

export const tweaks = [
  { key: 'craterDensity', label: 'Crater Density',   default: 1.0, min: 0.2, max: 2.0, step: 0.05, desc: 'How crowded the big and medium craters are (high = craters cut into craters)' },
  { key: 'smallCraters',  label: 'Small Craters',    default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'The peppering of small craters everywhere, crater floors included' },
  { key: 'roughness',     label: 'Ground Roughness', default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'Knobbly ground between the craters (0 = smooth dust)' },
];

const GROUND = 0.66; // the filter value of untouched ground
const GAIN = 0.62;   // crater model height -> filter value
const FLOOR = 0.16;  // below this the value is eased toward 0.04 (craters stacked in craters never reach the flat cut)

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const density = t.craterDensity ?? 1.0;
  const small = t.smallCraters ?? 1.0;
  const rough = t.roughness ?? 1.0;

  // ── organic outlines: the app's Warp bends the whole field a little (big craters most, tiny ones stay round) ──
  const wf = scale * 1.6;
  const wx = noiseWarp.noise2(su * wf * aspect + 3.1, sv * wf + 8.7) * warpIntensity * 0.045 / scale;
  const wy = noiseWarp.noise2(su * wf * aspect + 11.9, sv * wf + 1.3) * warpIntensity * 0.045 / scale;
  const u = su + wx / aspect, v = sv + wy;
  const X = u * scale * aspect, Y = v * scale;

  // ── ground: a soft swell + knobbly hummocks (billow noise with rounded creases: round tops, dips between), each octave
  //    turned so no direction lines up, and stronger in some patches of the board than in others ──
  const n0 = noiseFine.noise2(X * 2.2 + 31.7, Y * 2.2 + 12.1);
  let knob = 0, amp = 1, px = X * 4.2, py = Y * 4.2;
  for (let o = 0; o < 3; o++) {
    const n = noiseFine.noise2(px + o * 17.3, py + o * 9.1);
    knob += (Math.sqrt(n * n + 0.006) - 0.25) * amp; amp *= 0.55;
    const qx = (px * 0.8 - py * 0.6) * 2.0; py = (px * 0.6 + py * 0.8) * 2.0; px = qx;
  }
  const patch = 0.45 + 0.55 * smooth01(noiseWarp.noise2(X * 0.75 + 7.7, Y * 0.75 + 3.3) * 1.3 + 0.5);
  const ground = (n0 * 0.08 + knob * 0.36) * rough * patch;
  const rimNoise = 2 * n0 / (1 + Math.abs(2 * n0)); // smooth, inside -1..1

  const h = craterModelV2(noiseFine, u, v, aspect, scale, ground, { classDensity: [density, density, density, small, small], rimNoise });
  let val = GROUND + h * GAIN;
  if (val < FLOOR) val = 0.04 + (FLOOR - 0.04) * Math.exp((val - FLOOR) / (FLOOR - 0.04)); // C1 ease, always > 0.04
  return val;
};

function smooth01(x) { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }
