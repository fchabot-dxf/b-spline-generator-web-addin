// usage: node gen5.mjs out.json symmetry spec,spec,...   spec = <id>@<anatomy amount>@<seed>[@<extra tweaks as k=v;k=v>]
import fs from 'node:fs';
const B = 'file:///D:/APPS/b-spline-generator-web-addin-wt/anatomical-variants/bspline-frame-builder/b-spline-gen/html/';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const [,, outPath, sym, specs, nxA, nzA] = process.argv;
const nx = +(nxA || 280), nz = +(nzA || 360);
const out = { nx, nz, sym, maps: {} };
for (const spec of specs.split(',')) {
  const [id, amount, seedS, extra] = spec.split('@');
  const tw = { anatomy: +amount };
  for (const kv of (extra || '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); tw[k] = isNaN(+v) ? v : +v; }
  const p = { ...DEFAULT, noiseType: id, seed: +seedS, widthIn: 7, heightIn: 9, nx, nz, symmetry: sym, ...(+amount > 0 ? { anatomy: 'gaunt', anatomyAmount: +amount } : {}) };
  const t0 = performance.now();
  const r = generateHeightmap(p);
  const ms = performance.now() - t0;
  out.maps[spec] = [{ seed: +seedS, ms, carveZ: p.carveZ, h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) }];
  process.stdout.write(`${spec} ${ms.toFixed(0)}ms\n`);
}
fs.writeFileSync(outPath, JSON.stringify(out));
