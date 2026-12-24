// high-band energy: RMS of (heights - box blur) for Gaunt vs plain Smooth Hills, per seed and Anatomy amount
// usage: node detail.mjs [id]   (default fill fit, 7x9 in, 280x360)
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const id = process.argv[2] || 'anat-gaunt';
const nx = 280, nz = 360, R = 3;
function hpRms(h) {
  const tmp = new Float64Array(h.length), lo = new Float64Array(h.length);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < nx) { s += h[j * nx + ii]; n++; } } tmp[j * nx + i] = s / n; }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < nz) { s += tmp[jj * nx + i]; n++; } } lo[j * nx + i] = s / n; }
  let q = 0, c = 0;
  for (let j = R; j < nz - R; j++) for (let i = R; i < nx - R; i++) { const v = h[j * nx + i] - lo[j * nx + i]; q += v * v; c++; }
  return Math.sqrt(q / c);
}
const rows = [];
let line = 'seed   plain-rms  ' + [0.3, 0.6, 1].map((a) => `a${a}`).join('    ');
console.log(line);
const ratios = { 0.3: [], 0.6: [], 1: [] };
for (const seed of [42, 7, 1234, 3, 99, 5]) {
  const base = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: 'x', ...(process.env.FIT ? { terrainFit: process.env.FIT } : {}) };
  const p0 = hpRms(generateHeightmap({ ...base, noiseType: 'simplex' }).heights);
  let o = `${String(seed).padEnd(6)} ${p0.toFixed(5)}   `;
  for (const a of [0.3, 0.6, 1]) {
    const r = hpRms(generateHeightmap({ ...base, noiseType: id, filterTweaks: { [id]: { anatomy: a } } }).heights) / p0;
    ratios[a].push(r); o += ` ${r.toFixed(3)}`;
  }
  console.log(o);
}
console.log('mean   ' + ' '.repeat(12) + [0.3, 0.6, 1].map((a) => (ratios[a].reduce((x, y) => x + y) / 6).toFixed(3)).join(' ') + `   (ratio to plain; ${id})`);
