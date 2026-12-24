// dump the features anat-accent finds on a board: node feats.mjs out.json seed,seed,...
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { detect } = await import(B + 'core/noise/anat-accent.js');
const out = {};
for (const seed of process.argv[3].split(',').map(Number)) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: 'x' };
  const f = detect(p, { noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) }, 7 / 9);
  out[seed] = { a2: f.a2, parts: f.parts, axis: Array.from(f.axis) };
  console.log(seed, f.parts.map((q) => `${q.kind}@(${(q.x / f.a2).toFixed(2)},${(1 - q.y).toFixed(2)}) r${q.rL.toFixed(2)}/${q.rR.toFixed(2)}/${q.rU.toFixed(2)}/${q.rD.toFixed(2)} p${q.prom.toFixed(2)}`).join('  '), ' axis', Math.min(...f.axis).toFixed(3), Math.max(...f.axis).toFixed(3));
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
