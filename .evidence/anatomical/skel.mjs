// usage: node skel.mjs out.json <gauntModuleFileURL> seed[,seed...] [symmetry]   -> skeleton grids (side 0, and side 1 when not mirrored)
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const [,, outPath, mod, seeds, sym] = process.argv;
const { buildAnatomy, seedFit } = await import(mod);
const out = {};
for (const seed of seeds.split(',').map(Number)) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: sym || 'x' };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const fit = seedFit(p, refs, 7 / 9, { cMultiplier: NoiseMetadata[p.noiseType].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) });
  const t0 = performance.now();
  const A = buildAnatomy(p, refs, 7 / 9, 0, fit), A1 = buildAnatomy(p, refs, 7 / 9, 1, fit);
  console.log(seed, 'build ms (2 sides)', (performance.now() - t0).toFixed(0));
  out[seed] = { W: A.W, H: A.H, R: Array.from(A.skel), L: Array.from(A1.skel), Rs: Array.from(A.skin) };
}
fs.writeFileSync(outPath, JSON.stringify(out));
