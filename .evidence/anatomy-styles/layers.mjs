// usage: node layers.mjs out.json seed[,seed...] [noiseType]  -> each style's skeleton + skin grids (side 0 / 1), 7 x 10 board
import fs from 'node:fs';
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const G = await import(B + 'core/noise/anatomy-gaunt.js');
const Bk = await import(B + 'core/noise/anatomy-back.js');
const E = await import(B + 'core/noise/anatomy-elder.js');
const STYLES = { gaunt: [G.buildAnatomy, G.GAUNT_ANCHOR], back: [Bk.buildBack, Bk.BACK_ANCHOR], elder: [E.buildElder, E.ELDER_ANCHOR] };
const [,, outPath, seeds, nt] = process.argv;
const out = {};
for (const seed of seeds.split(',').map(Number)) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: nt || 'chest' };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const ctx = { cMultiplier: NoiseMetadata[p.noiseType].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) };
  for (const [id, [build, anchor]] of Object.entries(STYLES)) {
    const fit = G.seedFit(p, refs, 0.7, ctx, anchor);
    const t0 = performance.now();
    const A = build(p, refs, 0.7, 0, fit), A1 = build(p, refs, 0.7, 1, fit);
    console.log(seed, id, 'build ms (2 sides)', (performance.now() - t0).toFixed(0), 'knots', JSON.stringify(fit.knots), 'parts', fit.parts.map((q) => q.kind).join(','));
    out[`${id}|${seed}`] = { W: A.W, H: A.H, R: Array.from(A.skel), L: Array.from(A1.skel), Rs: Array.from(A.skin), Ls: Array.from(A1.skin) };
  }
}
fs.writeFileSync(outPath, JSON.stringify(out));
