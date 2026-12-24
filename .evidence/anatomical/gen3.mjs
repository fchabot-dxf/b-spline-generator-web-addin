// usage: node gen3.mjs out.json symmetry seed spec,spec,...   spec = <id>@<hills>@<texture id>@<follow 0|1>
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const [,, outPath, sym, seedA, specs, nxA, nzA] = process.argv;
const nx = +(nxA || 280), nz = +(nzA || 360), seed = +seedA;
const out = { nx, nz, sym, maps: {} };
for (const spec of specs.split(',')) {
  const [id, hills, texture, follow] = spec.split('@');
  const tw = { hills: +hills, texture, follow: +follow };
  const p = { ...DEFAULT, noiseType: id, seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: sym, filterTweaks: { [id]: tw } };
  const t0 = performance.now();
  const r = generateHeightmap(p);
  const ms = performance.now() - t0;
  let mx = -1e9; for (const v of r.heights) mx = Math.max(mx, v);
  out.maps[spec] = [{ seed, ms, carveZ: p.carveZ, h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) }];
  process.stdout.write(`${spec} ${ms.toFixed(0)}ms\n`);
}
fs.writeFileSync(outPath, JSON.stringify(out));
