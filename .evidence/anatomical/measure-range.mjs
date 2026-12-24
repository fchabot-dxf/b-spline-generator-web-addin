// the anatomy's own range: body + detail + skin at Hills 0, default tweaks, 8 seeds x 7x9 / 9x12 / 12x9, both symmetries
// (run while each mode's RANGE is [0, 1], so fn = 0.04 + A * 0.96)
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
const { PerlinNoise } = await import(B + 'core/noise.js');
const { NoiseModes } = await import(B + 'core/noise/index.js');
for (const id of ['anat-lean', 'anat-muscle', 'anat-back']) {
  const vals = [];
  for (const [w, hgt] of [[7, 9], [9, 12], [12, 9]]) for (const sym of ['x', 'none']) for (const seed of [42, 7, 1234, 3, 99, 5, 11, 77]) {
    const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
    const p = { scale: 3.7, warpIntensity: 1, symmetry: sym, tweaks: { hills: 0 } };
    for (let j = 0; j <= 90; j++) for (let i = 0; i <= 70; i++) vals.push((NoiseModes[id](i / 70, j / 90, w / hgt, p, refs) - 0.04) / 0.96);
  }
  vals.sort((a, b) => a - b);
  const q = (f) => vals[Math.floor(f * (vals.length - 1))].toFixed(3);
  console.log(id, 'p0.5', q(0.005), 'p99.5', q(0.995), 'min', q(0), 'max', q(1));
}
