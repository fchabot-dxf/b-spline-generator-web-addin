#!/usr/bin/env node
// FILTER TERRAIN design probe (dev tool): the bit-exactness and the cost of the Shape / Filter Terrain proto
// (protos/with-terrain.js), measured through the lab's own path (lab-core evaluate -> core/terrain.js generateHeightmap).
//   node tools/filter-lab/terrain-probe.mjs            (run it through tools/heavy-run.sh: it is a timing probe)
// Board: the lab's default 4 x 6 in at 40 samples/in (161 x 241 = 38 801 points), hills view (Terrain Fit 'fill', so
// each build also samples the 321 x 321 fit reference grid), seed 42.
import * as lab from './lab-core.js';
import { lab as wt, filterFine } from './protos/with-terrain.js';
import { PROTOS } from './protos/index.js';
import { PerlinNoise } from '../../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { DEFAULT } from '../../bspline-frame-builder/b-spline-gen/html/core/state.js';

const STATE = { ...lab.DEFAULT_STATE, view: 'hills', seed: 42 };
const terr = PROTOS.filter((p) => p.base);
const bits = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length);
const sameBits = (a, b) => { const x = bits(a), y = bits(b); let n = 0; for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) n++; return n; };
const maxDiff = (a, b) => { let m = 0; for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] - b[k])); return m; };
const run = (mode, tweaks = {}) => lab.evaluate({ ...STATE, mode, tweaks });
const median = (f, n = 5) => { const t = []; for (let k = 0; k < n; k++) t.push(f().ms); t.sort((a, b) => a - b); return t[n >> 1]; };

console.log('== 1. the wrapper at its defaults = the app filter (heights, Float32 bits) ==');
for (const p of terr) {
  const a = run(p.base.id).heights, b = run(`proto:${p.id}`).heights;
  console.log(`${p.id.padEnd(14)} default filterTerrain ${p.decl.default}: ${sameBits(a, b)} of ${a.length} heights differ`);
}

console.log('\n== 2. the lab\'s solve (coarseOf recomputed) at shape 1 vs the app (max |dh|, inches; carveZ 1.5) ==');
for (const p of terr) {
  const a = run(p.base.id).heights;
  wt.forceSolve = true; const b = run(`proto:${p.id}`).heights; wt.forceSolve = false;
  console.log(`${p.id.padEnd(14)} ${maxDiff(a, b).toExponential(2)}`);
}

console.log('\n== 3. EMBEDDED filters WITHOUT the "amount === 1 -> fn alone" branch: detail + 1 * (fn - detail) vs fn (raw filter values) ==');
{
  const refs = { noiseFine: new PerlinNoise(42), noiseWarp: new PerlinNoise(42 ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(42 ^ 0x5f3759df), rawU: 0, rawV: 0 };
  for (const p of terr.filter((q) => q.decl.detail)) {
    const params = { ...DEFAULT, tweaks: {} };
    let n = 0, bad = 0, worst = 0;
    for (let j = 0; j <= 240; j++) for (let i = 0; i <= 160; i++) {
      const su = i / 160, sv = j / 240;
      const f = p.base.fn(su, sv, 4 / 6, params, refs), d = p.decl.detail(su, sv, 4 / 6, params, refs);
      const g = d + 1 * (f - d);
      n++; if (g !== f) { bad++; worst = Math.max(worst, Math.abs(g - f)); }
      if (filterFine(p.base.fn, p.decl, 1, su, sv, 4 / 6, params, refs) !== f) throw new Error('branch not exact');
    }
    console.log(`${p.id.padEnd(14)} ${bad} of ${n} values differ (max ${worst.toExponential(2)}); with the branch: 0`);
  }
}

// The app modes hit terrainFitRange's memo on a repeat build (same params), a proto never does (a fresh key per run), so
// "today" is timed as the proto at its defaults: the same heights bit for bit (section 1), the fit rebuilt like the others.
// A build = 38 801 grid samples + the fit's 103 041 reference samples + its refinements. Fastest of 9 (a shared machine).
console.log('\n== 4. cost: generateHeightmap, 4 x 6 in @ 40/in, hills + fill, fit rebuilt every time (fastest of 9, ms) ==');
const fastest = (f, n = 9) => { let m = Infinity; for (let k = 0; k < n; k++) m = Math.min(m, f().ms); return m; };
const rows = [];
for (const p of terr) {
  const P = `proto:${p.id}`;
  const row = { filter: p.base.id, kind: p.decl.detail ? 'embedded' : p.decl.kind === 'generic' ? 'generic' : 'crafted' };
  row.today = fastest(() => run(P)).toFixed(0);
  row['FT 0'] = fastest(() => run(P, { filterTerrain: 0 })).toFixed(0);
  row['FT 0.5 declared'] = fastest(() => run(P, { filterTerrain: 0.5 })).toFixed(0);
  row['FT 1 declared'] = fastest(() => run(P, { filterTerrain: 1 })).toFixed(0);
  for (const m of [1, 2, 3]) row[`FT 0.5 generic ${m}`] = fastest(() => run(P, { filterTerrain: 0.5, method: m })).toFixed(0);
  rows.push(row);
}
console.table(rows);
