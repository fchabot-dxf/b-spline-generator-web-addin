const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
for (const id of ['chest', 'anat-lean', 'anat-muscle', 'anat-back']) for (const hills of id === 'chest' ? [null] : [0, 0.5, 1]) {
  const ts = [];
  for (const seed of [42, 7, 1234, 3, 99, 5]) {
    const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx: 280, nz: 360, filterTweaks: hills == null ? {} : { [id]: { hills } } };
    const t0 = performance.now(); generateHeightmap(p); ts.push(performance.now() - t0);
  }
  const s = [...ts].sort((a, b) => a - b);
  console.log((id + (hills == null ? '' : ' hills ' + hills)).padEnd(22), 'median', s[3].toFixed(0), 'ms  min', s[0].toFixed(0), 'ms  max', s[5].toFixed(0), 'ms');
}
