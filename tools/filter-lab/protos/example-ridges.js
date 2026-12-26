/**
 * Example Ridges (Filter Lab prototype) -- proves the lab pipeline: a ridged multi-octave noise on the app's own
 * noiseRefs, gently domain-warped. Same module shape as core/noise/*.js, so graduating it = copying the file there.
 */
export const id = 'exampleRidges';
export const label = 'Example Ridges';
export const cMultiplier = 2.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-25): default tweaks, seeds 1-4, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.29, 0.93]; // p0.5 0.288, p99.5 0.930

export const tweaks = [
  { key: 'sharpness', label: 'Sharpness', default: 2.0, min: 0.5, max: 6.0, step: 0.1, desc: 'Crest sharpness (higher = thinner ridges)' },
  { key: 'octaves',   label: 'Octaves',   default: 4,   min: 1,   max: 6,   step: 1,   desc: 'Ridge layers' },
  { key: 'warp',      label: 'Warp',      default: 0.3, min: 0.0, max: 1.0, step: 0.05, desc: 'Domain warp (organic bends)' },
];

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const sharpness = t.sharpness ?? 2.0;
  const octaves   = Math.max(1, Math.round(t.octaves ?? 4));
  const warp      = (t.warp ?? 0.3) * warpIntensity;

  const wx = noiseWarp.fbm(su * 1.2, sv * 1.2, 3) * warp;
  const wy = noiseWarp.fbm(su * 1.2 + 5.2, sv * 1.2 + 1.3, 3) * warp;
  const f = scale * 1.5;
  let sum = 0, norm = 0, amp = 1, freq = 1;
  for (let o = 0; o < octaves; o++) {
    const n = noiseFine.noise2((su + wx) * f * aspect * freq + o * 13.1, (sv + wy) * f * freq + o * 7.7);
    sum += Math.pow(1 - Math.abs(n), sharpness) * amp;
    norm += amp; amp *= 0.5; freq *= 2;
  }
  return sum / norm;
};
