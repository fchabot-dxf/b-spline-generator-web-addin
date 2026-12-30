// Ornament motif previews (the wall photo of 2026-12-30): per motif, two PPM renders for a comparison sheet --
//   <id>_preview.ppm  the shaded height render, ornamentIconSvg's own shading (its 7 terracotta levels, light from the top
//                     left), at `cells` x `cells` instead of the icon's 24 (the slope term scaled to match);
//   <id>_carved.ppm   the motif on a 1.25 in square piece through the app's height rule (ornamentCutIn, the quoin's up),
//                     sampled at the app grid pitch (Masonry max 0.011 in, bilinear between samples = the mesh), then the
//                     1/16 in ball's closing (ornament_min_sizes.mjs's tool): what the bit leaves. Hill-shaded; RED where the
//                     ball leaves more than 0.033 in standing (a detail it cannot reach).
// and <outdir>/facts.json (per motif: the lost share at 1.25 in). No browser, no photo: the sheet is composed elsewhere.
// Usage: node tools/repro/ornament_photo_sheet.mjs <ornaments.js> <outdir> id,id,... [sizeIn=1.25] [gridIn=0.011]
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const O = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const OUT = path.resolve(process.argv[3]), IDS = process.argv[4].split(','), SIZE = Number(process.argv[5] || 1.25), GRID = Number(process.argv[6] || 0.011);
mkdirSync(OUT, { recursive: true });

const ppm = (file, w, h, rgb) => writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), Buffer.from(rgb)]));
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

// ---------------------------------------------------------------- the preview (ornamentIconSvg's shading)
const LEVELS = ['#5f3424', '#7d4630', '#9c5a3e', '#b86d4c', '#cf8560', '#e09e78', '#eebb98'].map(hex);
function preview(id, cells) {
  const depth = O.ornamentDepthOf(id), p = O.ornamentProfileOf(id), r = O.ornamentReliefOf(id);
  const h = [];
  for (let j = 0; j < cells; j++) { const row = []; for (let i = 0; i < cells; i++) row.push(O.reliefHeightIn(O.motifField(id, (i + 0.5) / cells - 0.5, 0.5 - (j + 0.5) / cells, p, 1, r), depth, r) / depth); h.push(row); }
  const at = (i, j) => h[Math.min(cells - 1, Math.max(0, j))][Math.min(cells - 1, Math.max(0, i))], k = cells / 24;
  const rgb = new Uint8Array(cells * cells * 3);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const gx = (at(i + 1, j) - at(i - 1, j)) * 0.5 * k, gy = (at(i, j + 1) - at(i, j - 1)) * 0.5 * k;
    const lvl = Math.max(0, Math.min(6, Math.round((0.12 + 0.78 * (1 + at(i, j)) - 0.35 * (gx + gy)) * 6)));
    rgb.set(LEVELS[lvl], (j * cells + i) * 3);
  }

  return rgb;
}

// ---------------------------------------------------------------- the carve (ornament_min_sizes.mjs's tool)
const TIP_R = 1 / 32, HALF_ANGLE = (3.6 * Math.PI) / 180;
const rhoT = TIP_R * Math.cos(HALF_ANGLE), zT = TIP_R - Math.sqrt(TIP_R * TIP_R - rhoT * rhoT);
const toolZ = (rho) => (rho <= rhoT ? TIP_R - Math.sqrt(Math.max(0, TIP_R * TIP_R - rho * rho)) : zT + (rho - rhoT) / Math.tan(HALF_ANGLE));
function kernel(p, maxDepth) {
  const out = [], R = Math.ceil((rhoT + maxDepth * Math.tan(HALF_ANGLE) + p) / p);
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const t = toolZ(Math.hypot(di, dj) * p); if (t <= maxDepth + 1e-9) out.push(di, dj, t); }
  return out;
}
function toolClose(H, w, h, K) {
  const Z = new Float32Array(w * h), G = new Float32Array(w * h), n = K.length;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let m = -Infinity;
    for (let q = 0; q < n; q += 3) { const ii = Math.min(w - 1, Math.max(0, i + K[q])), jj = Math.min(h - 1, Math.max(0, j + K[q + 1])); const v = H[jj * w + ii] - K[q + 2]; if (v > m) m = v; }
    Z[j * w + i] = m;
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let m = Infinity;
    for (let q = 0; q < n; q += 3) { const ii = Math.min(w - 1, Math.max(0, i - K[q])), jj = Math.min(h - 1, Math.max(0, j - K[q + 1])); const v = Z[jj * w + ii] + K[q + 2]; if (v < m) m = v; }
    G[j * w + i] = m;
  }
  return G;
}
const LOST_IN = 0.033, P = 0.005;
function carved(id) {
  const depth = O.ornamentDepthOf(id), piece = [{ x: 0, y: 0 }, { x: SIZE, y: 0 }, { x: SIZE, y: SIZE }, { x: 0, y: SIZE }];
  const cut = (x, y) => O.ornamentCutIn({ id, up: { x: 0, y: -1 } }, piece, x, y);
  // the app grid: samples every GRID in, bilinear between them (the mesh)
  const ns = Math.round(SIZE / GRID) + 1, S = new Float32Array(ns * ns), q = SIZE / (ns - 1);
  for (let j = 0; j < ns; j++) for (let i = 0; i < ns; i++) S[j * ns + i] = cut(Math.min(SIZE - 1e-6, Math.max(1e-6, i * q)), Math.min(SIZE - 1e-6, Math.max(1e-6, j * q)));
  const w = Math.round(SIZE / P), H = new Float32Array(w * w), s = (a, b) => S[Math.min(ns - 1, b) * ns + Math.min(ns - 1, a)];
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) * P) / q, y = ((j + 0.5) * P) / q, i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0;
    H[j * w + i] = (s(i0, j0) * (1 - fx) + s(i0 + 1, j0) * fx) * (1 - fy) + (s(i0, j0 + 1) * (1 - fx) + s(i0 + 1, j0 + 1) * fx) * fy;
  }
  const T = toolClose(H, w, w, kernel(P, depth));
  let carvedPx = 0, lostPx = 0;
  const rgb = new Uint8Array(w * w * 3), at = (i, j) => T[Math.min(w - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))];
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, lost = T[k] - H[k] > LOST_IN;
    if (H[k] < -LOST_IN) carvedPx++;
    if (lost) lostPx++;
    // hill shade, light from the top left, plus the height (the face light, the ground darker)
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * P), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * P);
    const nx = -gx, ny = gy, nz = 1, L = Math.hypot(nx, ny, nz), lam = Math.max(0, (nx * -0.55 + ny * 0.55 + nz * 0.63) / L);
    const v = Math.max(0, Math.min(1, 0.35 + 0.55 * lam + 0.25 * (1 + T[k] / depth) - 0.12));
    rgb.set(lost ? [Math.round(200 + 55 * v), Math.round(60 * v), Math.round(50 * v)] : [Math.round(232 * v), Math.round(205 * v), Math.round(170 * v)], k * 3);
  }
  return { rgb, w, lostShare: carvedPx ? +(lostPx / carvedPx).toFixed(4) : 0 };
}

const facts = {};
for (const id of IDS) {
  const cells = 240;
  ppm(path.join(OUT, `${id}_preview.ppm`), cells, cells, preview(id, cells));
  const c = carved(id);
  ppm(path.join(OUT, `${id}_carved.ppm`), c.w, c.w, c.rgb);
  facts[id] = { label: O.ORNAMENT_MOTIFS[id].label, sizeIn: SIZE, gridIn: GRID, lostShareAtSize: c.lostShare };
  console.log(id.padEnd(18), JSON.stringify(facts[id]));
}
writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(facts, null, 1) + '\n');
