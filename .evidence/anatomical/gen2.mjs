// usage: node gen2.mjs out.json symmetry ids(comma) seeds(comma) hills(comma) [nx nz]  -> maps keyed "<id>@<hills>"
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const [,, outPath, sym = DEFAULT.symmetry, idsArg, seedsArg = '42', hillsArg = '0.5', nxA, nzA] = process.argv;
const nx = +(nxA || 280), nz = +(nzA || 360);
const out = { nx, nz, sym, maps: {} };
for (const id of idsArg.split(',')) for (const hills of hillsArg.split(',').map(Number)) {
  const key = `${id}@${hills}`;
  out.maps[key] = [];
  for (const seed of seedsArg.split(',').map(Number)) {
    const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: sym, filterTweaks: { [id]: { hills } } };
    const t0 = performance.now();
    const r = generateHeightmap(p);
    const ms = performance.now() - t0;
    out.maps[key].push({ seed, ms, carveZ: p.carveZ, h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) });
    process.stdout.write(`${key} s${seed} ${ms.toFixed(0)}ms\n`);
  }
}
fs.writeFileSync(outPath, JSON.stringify(out));
