// HISTORIC (2026-12-25): the A/B/C prototype key params.backBlade is gone -- Fred picked B, now anatomy-back.js BACK_BLADE; this script made blade-variants.png
// usage: node bladevariants.mjs out.json seed[,seed...] variant[,variant...]  -> per seed x Back blade variant (BACK_BLADES row):
// the body layer (both sides) and the board's heights (Anatomical, Back, Amount 1, 7 x 10 in, default settings)
import fs from 'node:fs';
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV, generateHeightmap } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const G = await import(B + 'core/noise/anatomy-gaunt.js');
const Bk = await import(B + 'core/noise/anatomy-back.js');
const [,, outPath, seeds, variants] = process.argv;
const nx = 280, nz = 400, out = { nx, nz, layers: {}, maps: {} };
for (const seed of seeds.split(',').map(Number)) for (const backBlade of variants.split(',')) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: 'chest', backBlade };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const fit = G.seedFit(p, refs, 0.7, { cMultiplier: NoiseMetadata.chest.cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) }, Bk.BACK_ANCHOR);
  const A = Bk.buildBack(p, refs, 0.7, 0, fit), A1 = Bk.buildBack(p, refs, 0.7, 1, fit);
  out.layers[`back|${seed}|${backBlade}`] = { W: A.W, H: A.H, R: Array.from(A.skel), L: Array.from(A1.skel), Rs: Array.from(A.skin), Ls: Array.from(A1.skin) };
  const r = generateHeightmap({ ...p, nx, nz, anatomy: 'back', anatomyAmount: 1 });
  out.maps[`chest@back@1@${seed}|${backBlade}`] = { h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) };
  console.log(seed, backBlade);
}
fs.writeFileSync(outPath, JSON.stringify(out));
