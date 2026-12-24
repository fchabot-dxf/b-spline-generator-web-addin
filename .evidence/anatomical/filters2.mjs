// Anatomy on several filters: high-band RMS ratio vs the plain filter (fill fit), legacy-fit peak / carve depth, timings
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const nx = 280, nz = 360, R = 3;
function hpRms(h) {
  const tmp = new Float64Array(h.length), lo = new Float64Array(h.length);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < nx) { s += h[j * nx + ii]; n++; } } tmp[j * nx + i] = s / n; }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < nz) { s += tmp[jj * nx + i]; n++; } } lo[j * nx + i] = s / n; }
  let q = 0, c = 0;
  for (let j = R; j < nz - R; j++) for (let i = R; i < nx - R; i++) { const v = h[j * nx + i] - lo[j * nx + i]; q += v * v; c++; }
  return Math.sqrt(q / c);
}
const ids = (process.argv[2] || 'simplex,sculptural,hetero,sandstone,moon,chest').split(',');
const seeds = [42, 7, 1234];
console.log('Anatomy Gaunt at 2 vs 1: grain ratio to the plain filter (mean of seeds ' + seeds.join(',') + ', min), legacy-fit peak / carve depth, timing (median, default grid)');
for (const id of ids) {
  const r = { 1: [], 2: [] }; let flat = 0;
  let peakOff = 0, peakOn = 0;
  for (const seed of seeds) {
    const base = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: 'x' };
    const p0 = hpRms(generateHeightmap(base).heights);
    for (const a of [1, 2]) r[a].push(hpRms(generateHeightmap({ ...base, anatomy: 'gaunt', anatomyAmount: a }).heights) / p0);
    const L = { ...base, terrainFit: 'legacy', nx: 90, nz: 116 };
    const mx = (h) => { let m = 0; for (const v of h) m = Math.max(m, v); return m / base.carveZ; };
    peakOff = Math.max(peakOff, mx(generateHeightmap(L).heights));
    { const hh = generateHeightmap({ ...L, anatomy: 'gaunt', anatomyAmount: 2 }).heights; peakOn = Math.max(peakOn, mx(hh)); let m = 0; for (const v of hh) m = Math.max(m, v); let n = 0; for (const v of hh) if (v === m) n++; flat = Math.max(flat, n); }
  }
  const t = (extra) => { const ms = []; for (const seed of [42, 7, 1234, 3, 99]) { const t0 = performance.now(); generateHeightmap({ ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, ...extra }); ms.push(performance.now() - t0); } ms.sort((a, b) => a - b); return ms[2].toFixed(0); };
  const f = (a) => `${(r[a].reduce((x, y) => x + y) / r[a].length).toFixed(3)} (${Math.min(...r[a]).toFixed(3)})`;
  console.log(`${id.padEnd(12)} grain at 1: ${f(1)}  at 2: ${f(2)}   legacy peak off ${peakOff.toFixed(3)} -> at 2 ${peakOn.toFixed(3)} (points at the top: ${flat})   ms 1 / 2: ${t({ anatomy: 'gaunt', anatomyAmount: 1 })} / ${t({ anatomy: 'gaunt', anatomyAmount: 2 })}`);
}
