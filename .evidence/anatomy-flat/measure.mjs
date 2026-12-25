// usage: node measure.mjs [json overrides]  -- Fred's board (2026-12-25 log) through generateHeightmap, flat-area stats
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const HTML = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '../../bspline-frame-builder/b-spline-gen/html/');
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const B = pathToFileURL(HTML + '/').href;
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap, terrainFitRange } = await import(B + 'core/terrain.js');
export const FRED = { widthIn: 7, heightIn: 10, carveZ: 1.4, spacing: 0.05, seed: 90038, noiseType: 'chest', anatomy: 'gaunt',
  anatomyAmount: 0.35, textureStrength: 2.68, textureRelief: 'raised', scale: 8.5, detailDensity: 1 };
export function board(over = {}, nx = 141, nz = 201) {
  const p = { ...structuredClone(DEFAULT), ...FRED, ...over, nx, nz };
  const r = generateHeightmap(p);
  return { p, h: r.heights ?? r, nx, nz };
}
export function stats({ p, h, nx, nz }) {
  let mn = Infinity, mx = -Infinity;
  for (const v of h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  const eps = 1e-4;
  let atMin = 0, atMax = 0, lMin = 0, rMin = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const v = h[j * nx + i];
    if (v <= mn + eps) { atMin++; if (i < nx / 2) lMin++; else rMin++; }
    if (v >= mx - eps) atMax++;
  }
  const N = nx * nz;
  return { min: +mn.toFixed(4), max: +mx.toFixed(4), carveZ: p.carveZ, atMinPct: +(100 * atMin / N).toFixed(1), atMaxPct: +(100 * atMax / N).toFixed(1),
    leftMinPct: +(200 * lMin / N).toFixed(1), rightMinPct: +(200 * rMin / N).toFixed(1) };
}
if (process.argv[1] && process.argv[1].endsWith('measure.mjs')) {
  const over = process.argv[2] ? JSON.parse(process.argv[2]) : {};
  const b = board(over);
  console.log(JSON.stringify({ over, ...stats(b), fit: terrainFitRange({ ...b.p }) }));
}
