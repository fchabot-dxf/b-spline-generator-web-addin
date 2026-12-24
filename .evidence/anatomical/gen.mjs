// usage: node gen.mjs out.json symmetry ids(comma) seeds(comma) [nx nz]
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const { NoiseList } = await import(B + 'core/noise/index.js');
const [,, outPath, sym = DEFAULT.symmetry, idsArg = '', seedsArg = '42,7', nxA, nzA] = process.argv;
const ids = idsArg ? idsArg.split(',') : NoiseList.map((n) => n.id);
const seeds = seedsArg.split(',').map(Number);
const nx = +(nxA || 280), nz = +(nzA || 360);
const out = { nx, nz, sym, maps: {} };
for (const id of ids) {
  out.maps[id] = [];
  for (const seed of seeds) {
    const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: sym };
    // warm-up-free timing: first call per id includes JIT
    const t0 = performance.now();
    const r = generateHeightmap(p);
    const ms = performance.now() - t0;
    out.maps[id].push({ seed, ms, carveZ: p.carveZ, h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) });
    process.stdout.write(`${id} s${seed} ${ms.toFixed(0)}ms\n`);
  }
}
fs.writeFileSync(outPath, JSON.stringify(out));
