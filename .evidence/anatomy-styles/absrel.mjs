// usage: node absrel.mjs seed  -> per body slider at its end: how far the relief (0..1, the grid that moves the board) moves from
// the default, scaled by the body's own spread (relative, before) vs by the default body's spread (absolute, now)
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const G = await import(B + 'core/noise/anatomy-gaunt.js');
const { ANATOMY_CONTROLS } = await import(B + 'core/noise/anatomy.js');
const seed = +(process.argv[2] || 1234);
const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: 'simplex' };
const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
const fit = G.seedFit(p, refs, 0.7, { cMultiplier: NoiseMetadata.simplex.cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) });
const A0 = G.buildAnatomy(p, refs, 0.7, 0, fit), r0 = G.reliefGrids(A0).relief, ref = G.skinStats(A0.skin);
const rms = (a, b) => { let q = 0; for (let i = 0; i < a.length; i++) q += (a[i] - b[i]) ** 2; return Math.sqrt(q / a.length); };
for (const c of ANATOMY_CONTROLS) {
  const v = c.id === 'ribAngle' ? -30 : c.max, A = G.buildAnatomy({ ...p, [c.key]: v }, refs, 0.7, 0, fit);
  console.log(`${c.label.padEnd(15)} ${String(+v.toFixed(2)).padEnd(5)} relief moved: relative ${rms(G.reliefGrids(A).relief, r0).toFixed(4)}  absolute ${rms(G.reliefGrids(A, ref).relief, r0).toFixed(4)}`);
}
