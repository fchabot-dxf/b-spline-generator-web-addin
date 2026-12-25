// usage: node controls.mjs out.json spec,spec,...  spec = <filter>@<style>@<seed>@<control key>=<value>|default
// -> per spec: the body layer (both sides) and the board's heights (Amount 1, 7 x 10 in, default settings)
import fs from 'node:fs';
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV, generateHeightmap } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const G = await import(B + 'core/noise/anatomy-gaunt.js');
const Bk = await import(B + 'core/noise/anatomy-back.js');
const BUILD = { gaunt: [G.buildAnatomy, G.GAUNT_ANCHOR], back: [Bk.buildBack, Bk.BACK_ANCHOR] };
const [,, outPath, specs] = process.argv;
const nx = 280, nz = 400, out = { nx, nz, items: {} };
for (const spec of specs.split(',')) {
  const [nt, style, seedS, ctl] = spec.split('@'), seed = +seedS;
  const extra = {}; if (ctl !== 'default') { const [k, v] = ctl.split('='); extra[k] = +v; }
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: nt, ...extra };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const [build, anchor] = BUILD[style];
  const fit = G.seedFit(p, refs, 0.7, { cMultiplier: NoiseMetadata[nt].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) }, anchor);
  const A = build(p, refs, 0.7, 0, fit), A1 = build(p, refs, 0.7, 1, fit);
  const plain = generateHeightmap({ ...p, nx, nz }).heights;
  const r = generateHeightmap({ ...p, nx, nz, anatomy: style, anatomyAmount: 1 });
  out.items[spec] = { W: A.W, H: A.H, Rs: Array.from(A.skin), Ls: Array.from(A1.skin), h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000), plain: Array.from(plain, (v) => Math.round(v * 10000) / 10000) };
  console.log(spec);
}
fs.writeFileSync(outPath, JSON.stringify(out));
