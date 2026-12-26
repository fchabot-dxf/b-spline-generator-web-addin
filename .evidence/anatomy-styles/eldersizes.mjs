// usage: node eldersizes.mjs out.png.json seed[,seed...]  -> Old female body layer (both sides) + each side's drawn breast size
import fs from 'node:fs';
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const G = await import(B + 'core/noise/anatomy-gaunt.js');
const E = await import(B + 'core/noise/anatomy-elder.js');
const [,, outPath, seeds] = process.argv;
const out = {};
for (const seed of seeds.split(',').map(Number)) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: 'chest' };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const fit = G.seedFit(p, refs, 0.7, { cMultiplier: NoiseMetadata.chest.cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) }, E.ELDER_ANCHOR);
  const A = E.buildElder(p, refs, 0.7, 0, fit), A1 = E.buildElder(p, refs, 0.7, 1, fit);
  out[seed] = { W: A.W, H: A.H, Rs: Array.from(A.skin), Ls: Array.from(A1.skin), size: A.breast.size, sizeL: A1.breast.size };
  console.log(seed, 'size (mirrored board) %s, left side on a board not mirrored %s', A.breast.size.toFixed(2), A1.breast.size.toFixed(2));
}
fs.writeFileSync(outPath, JSON.stringify(out));
