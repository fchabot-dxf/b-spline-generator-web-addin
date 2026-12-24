// a board on the legacy fit: the highest carved point / carve depth (must stay <= 1)
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
let worst = 0, worstAt = '';
for (const anatomy of [0, 0.3, 0.6, 1]) for (const seed of [42, 7, 1234, 3, 99, 5, 11, 77]) for (const [w, h] of [[7, 9], [12, 9], [9, 12]]) for (const symmetry of ['x', 'none']) {
  const p = { ...DEFAULT, terrainFit: 'legacy', noiseType: 'anat-accent', seed, widthIn: w, heightIn: h, symmetry, nx: 70, nz: 90, filterTweaks: { 'anat-accent': { anatomy } } };
  const r = generateHeightmap(p); let mx = 0; for (const v of r.heights) mx = Math.max(mx, v);
  if (mx / p.carveZ > worst) { worst = mx / p.carveZ; worstAt = `anatomy ${anatomy} seed ${seed} ${w}x${h} ${symmetry}`; }
}
console.log('legacy fit: highest / carve depth =', worst.toFixed(3), 'at', worstAt);
