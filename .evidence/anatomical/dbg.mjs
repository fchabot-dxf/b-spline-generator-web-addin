const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { buildAnatomy, MUSCLES } = await import(B + 'core/noise/anat-gaunt.js');
const seed = 1234;
const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: 'x' };
const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
const A = buildAnatomy(p, refs, 7 / 9);
for (const ax of [0.1, 0.3]) { const i = Math.round(ax * 110); let o = `ax ${ax}:`;
  for (let j = 95; j < 125; j++) { const c = j * A.W + i; o += ` ${(j/256).toFixed(3)}:${A.muscles[c].toFixed(4)}/${A.labels[c] >= 0 ? MUSCLES[A.labels[c]].name.slice(0, 8) : '-'}`; }
  console.log(o); }
