const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const run = (id, tw) => { const ts = [];
  for (const seed of [42, 7, 1234, 3, 99, 5]) { const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx: 280, nz: 360, filterTweaks: tw ? { [id]: tw } : {} };
    const t0 = performance.now(); generateHeightmap(p); ts.push(performance.now() - t0); }
  const s = [...ts].sort((a, b) => a - b); return `median ${s[3].toFixed(0)} ms  max ${s[5].toFixed(0)} ms`; };
run('simplex'); // warm-up
console.log('simplex (plain Smooth Hills)'.padEnd(30), run('simplex'));
console.log('chest (today)'.padEnd(30), run('chest'));
for (const a of [0, 0.3, 0.6, 1]) console.log(`anat-accent anatomy ${a}`.padEnd(30), run('anat-accent', { anatomy: a }));
