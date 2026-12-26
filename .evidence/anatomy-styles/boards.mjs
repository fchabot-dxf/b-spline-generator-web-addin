// usage: node boards.mjs out.json spec,spec,...   spec = <noiseType>@<anatomy id>@<amount>@<seed>[@<abdo>]   (7 x 10 in board, default settings;
// abdo: the Anatomical filter's Abdomen tweak, absStrength)
import fs from 'node:fs';
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const [,, outPath, specs, nxA, nzA] = process.argv;
const nx = +(nxA || 280), nz = +(nzA || 400);
const out = { nx, nz, maps: {} };
for (const spec of specs.split(',')) {
  const [nt, anat, amount, seed, abdo] = spec.split('@');
  const p = { ...DEFAULT, noiseType: nt, seed: +seed, widthIn: 7, heightIn: 10, nx, nz, ...(abdo ? { filterTweaks: { [nt]: { absStrength: +abdo } } } : {}), ...(anat !== 'none' ? { anatomy: anat, anatomyAmount: +amount } : {}) };
  const t0 = performance.now();
  const r = generateHeightmap(p);
  const ms = performance.now() - t0;
  let lo = Infinity, hi = -Infinity; for (const v of r.heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  out.maps[spec] = { seed: +seed, ms, carveZ: p.carveZ, lo, hi, h: Array.from(r.heights, (v) => Math.round(v * 10000) / 10000) };
  process.stdout.write(`${spec} ${ms.toFixed(0)}ms range ${lo.toFixed(3)}..${hi.toFixed(3)} carveZ ${p.carveZ}\n`);
}
fs.writeFileSync(outPath, JSON.stringify(out));
