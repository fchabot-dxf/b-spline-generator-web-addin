// usage: node gaunt-hash.mjs <html dir file URL> [style id, default gaunt]  -> sha256 of the style's sides grids + heightmaps (byte-identity)
import { createHash } from 'node:crypto';
const B = process.argv[2];
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV, generateHeightmap } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const STYLE = process.argv[3] || 'gaunt';
const { anatomyOf } = await import(B + 'core/noise/anatomy.js');
const gauntSides = anatomyOf({ anatomy: STYLE }).sides;
const h = createHash('sha256');
for (const seed of [7, 1234, 90038, 42, 5]) for (const sym of ['x', 'none']) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, symmetry: sym, noiseType: 'chest' };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const S = gauntSides(p, refs, 0.7, { cMultiplier: NoiseMetadata[p.noiseType].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o), folded: sym === 'x' });
  for (const g of [S.R, S.L].filter(Boolean)) for (const k of ['relief', 'du', 'dv']) h.update(Buffer.from(g[k].buffer));
}
for (const [seed, nt, a] of [[7, 'chest', 1], [1234, 'simplex', 2], [90038, 'chest', 0.6]]) {
  const r = generateHeightmap({ ...DEFAULT, seed, widthIn: 7, heightIn: 10, nx: 120, nz: 170, noiseType: nt, anatomy: STYLE, anatomyAmount: a });
  h.update(Buffer.from(new Float64Array(Array.from(r.heights)).buffer));
}
console.log(h.digest('hex'));
