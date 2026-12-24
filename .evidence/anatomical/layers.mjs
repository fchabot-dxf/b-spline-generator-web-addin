// dump the anat-complex layers for one board: node layers.mjs out.json seed
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { buildAnatomy } = await import(B + 'core/noise/anat-gaunt.js');
const seed = +process.argv[3];
const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: 'x' };
const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
const t0 = performance.now();
const A = buildAnatomy(p, refs, 7 / 9);
console.log('build ms', (performance.now() - t0).toFixed(0), 'fit', JSON.stringify(A.fit.knots), 'sx', A.fit.sx.toFixed(2), 'parts', A.fit.parts.map((q) => q.kind).join(','));
const r = (a) => Array.from(a, (v) => Math.round(v * 1e5) / 1e5);
fs.writeFileSync(process.argv[2], JSON.stringify({ W: A.W, H: A.H, a2: A.a2, skel: r(A.skel), skelMus: r(A.body), skin: r(A.skin), fibres: A.fibres }));
