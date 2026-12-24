const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { PerlinNoise } = await import(B + 'core/noise.js');
const { foldUV } = await import(B + 'core/terrain.js');
const { NoiseMetadata } = await import(B + 'core/noise/index.js');
const { buildAnatomy, seedFit } = await import(process.argv[2]);
const ridge = (A, i0, j0) => { // follow the local max from column i0 near row j0, both ways
  const { W, H, skel } = A, at = (i, j) => skel[j * W + i];
  const peak = (i, j) => { let b = j; for (let d = -4; d <= 4; d++) if (at(i, j + d) > at(i, b)) b = j + d; return b; };
  const out = new Map(); let j = peak(i0, j0); out.set(i0, j);
  for (let i = i0 - 1, jj = j; i >= Math.round(0.2 * (W - 1)); i--) { jj = peak(i, jj); out.set(i, jj); }
  for (let i = i0 + 1, jj = j; i <= Math.round(0.85 * (W - 1)); i++) { jj = peak(i, jj); out.set(i, jj); }
  const pts = [...out].sort((a, b) => a[0] - b[0]);
  const [ia, ja] = pts[0], [ib, jb] = pts[pts.length - 1];
  let dev = 0; for (const [i, jv] of pts) dev = Math.max(dev, (ja + (jb - ja) * (i - ia) / (ib - ia)) - jv);
  return { dev: dev / (H - 1), path: pts.map((p) => p[1]) };
};
for (const seed of [7, 1234, 42, 5]) {
  const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: 'none' };
  const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
  const fit = seedFit(p, refs, 7 / 9, { cMultiplier: NoiseMetadata[p.noiseType].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) });
  const R = buildAnatomy(p, refs, 7 / 9, 0, fit), L = buildAnatomy(p, refs, 7 / 9, 1, fit);
  const i0 = Math.round(0.5 * (R.W - 1));
  // the ribs' ridges in the column at ax 0.5, rows yb 0.25..0.65
  const rows = []; for (let j = Math.round(0.25 * (R.H - 1)); j < Math.round(0.65 * (R.H - 1)); j++) { const a = R.skel[j * R.W + i0]; if (a > R.skel[(j - 1) * R.W + i0] && a >= R.skel[(j + 1) * R.W + i0]) rows.push(j); }
  const devR = rows.map((j) => ridge(R, i0, j).dev.toFixed(4)), devL = rows.map((j) => ridge(L, i0, j).dev.toFixed(4));
  console.log(seed, 'rows', rows.join(','), 'devR', devR.join(' '), 'devL', devL.join(' '));
}
