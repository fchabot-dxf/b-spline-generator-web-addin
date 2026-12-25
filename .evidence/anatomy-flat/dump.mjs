// usage: node dump.mjs out.json name=<json overrides> ...  -- heights of Fred's board variants for the sheets
import fs from 'node:fs';
import { board, stats } from './measure.mjs';
const [,, out, ...specs] = process.argv;
const res = {};
for (const s of specs) { const k = s.indexOf('='); const name = s.slice(0, k), over = JSON.parse(s.slice(k + 1));
  const b = board(over); res[name] = { over, nx: b.nx, nz: b.nz, carveZ: b.p.carveZ, stats: stats(b), h: Array.from(b.h, v => Math.round(v * 1e4) / 1e4) };
  console.log(name, JSON.stringify(res[name].stats)); }
fs.writeFileSync(out, JSON.stringify(res));
