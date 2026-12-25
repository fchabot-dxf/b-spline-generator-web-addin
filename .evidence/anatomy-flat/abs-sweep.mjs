// usage: node abs-sweep.mjs out.json  -- Fred 2026-12-25 ("had feature abdo too high"): the chest filter's Abdomen tweak
// (core/noise/chest.js tweaks absStrength, default 0.10, slider 0..0.30) on his board settings, 3 seeds: the floor share
// with today's cut ('clip') and the prototype ('fit'), and whether the prototype's heights are bit-identical to today's
import fs from 'node:fs';
import { board, stats } from './measure.mjs';
const out = process.argv[2];
const SEEDS = [90038, 7, 42];
const ABS = [0, 0.05, 0.10, 0.14, 0.18, 0.22, 0.26, 0.30];
const rows = [];
for (const [anatomy, textureStrength] of [['gaunt', 2.68], ['gaunt', 1]]) for (const seed of SEEDS) for (const absStrength of ABS) {
  const o = { seed, anatomy, textureStrength, filterTweaks: { chest: { absStrength } } };
  const a = board({ ...o, terrainBelowFloor: 'clip' }), b = board({ ...o, terrainBelowFloor: 'fit' });
  let same = a.h.length === b.h.length; for (let i = 0; same && i < a.h.length; i++) if (a.h[i] !== b.h[i]) same = false;
  const r = { anatomy, textureStrength, seed, absStrength, clipFloorPct: stats(a).atMinPct, fitFloorPct: stats(b).atMinPct, identical: same };
  rows.push(r); process.stdout.write(JSON.stringify(r) + '\n');
}
fs.writeFileSync(out, JSON.stringify(rows, null, 1));
