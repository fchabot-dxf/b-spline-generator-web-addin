// a board on the legacy fit: the highest carved point / carve depth (must stay <= 1)
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
let worst = 0, worstAt = '';
for (const id of ['anat-lean', 'anat-muscle', 'anat-back']) for (const hills of [0, 0.25, 0.5, 0.75, 1]) for (const texture of ['simplex', 'hetero', 'sculptural', 'sandstone', 'silk']) for (const seed of [42, 7, 1234]) for (const [w, h] of [[7, 9], [12, 9]]) {
  if (hills === 0 && texture !== 'simplex') continue;
  const p = { ...DEFAULT, terrainFit: 'legacy', noiseType: id, seed, widthIn: w, heightIn: h, nx: 70, nz: 90, filterTweaks: { [id]: { hills, texture } } };
  const r = generateHeightmap(p); let mx = 0; for (const v of r.heights) mx = Math.max(mx, v);
  if (mx / p.carveZ > worst) { worst = mx / p.carveZ; worstAt = `${id} hills ${hills} ${texture} seed ${seed} ${w}x${h}`; }
}
console.log('legacy fit: highest / carve depth =', worst.toFixed(3), 'at', worstAt);
