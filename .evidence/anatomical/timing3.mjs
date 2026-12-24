const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const run = (id, tw) => { const ts = [];
  for (const seed of [42, 7, 1234, 3, 99]) { const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx: 280, nz: 360, filterTweaks: { [id]: tw } };
    const t0 = performance.now(); generateHeightmap(p); ts.push(performance.now() - t0); }
  const s = [...ts].sort((a, b) => a - b); return `median ${s[2].toFixed(0)} max ${s[4].toFixed(0)}`; };
console.log('chest'.padEnd(34), run('chest', {}));
for (const id of ['anat-lean', 'anat-muscle', 'anat-back']) {
  console.log(`${id} hills 0`.padEnd(34), run(id, { hills: 0 }));
  for (const texture of ['simplex', 'hetero', 'sculptural', 'sandstone', 'silk']) for (const follow of [1, 0])
    console.log(`${id} 0.5 ${texture} follow ${follow}`.padEnd(34), run(id, { hills: 0.5, texture, follow }));
}
