/**
 * Microscopic (Filter Lab prototype, 2026-12-26) -- Fred's four micrograph references (a Micrasterias desmid, a
 * bladderwort trap full of desmids, a pile of pollen grains, a mirrored ribbed shell form). Design only: not an app mode.
 *
 * A FIELD of small organisms carved in relief on a low background (a texture that tiles the board, not one picture):
 *   background  -- a faint polygonal cell mesh (raised walls) with a small 4-armed X hair in most cells (ref 2);
 *   organisms   -- one per occupied placement cell, each its own rotated, mirrored shape with a crisp wall and a rim:
 *                    star desmid   (Micrasterias: two semicells split by a seam, lobes cut by slits that fork 2-3 times,
 *                                   rounded-square rings round the centre),
 *                    round desmid  (Cosmarium: two domed semicells, a pinched seam, a scalloped margin),
 *                    triangle      (Staurastrum seen from the pole),
 *                    pollen grain  (a spindle, domed, covered by a raised honeycomb net, most with one long furrow),
 *                    ribbed form   (a slit and nested ribbed bands curving round it, ref 4; occasional: Ribbed Forms).
 *   Single Large -- an OPTION: one big star desmid at the board centre (ref 1), the field around it.
 *
 * Seam-free: an organism reaches at most 0.6 cell + its moat from its site, and a site sits 0.1 .. 0.9 inside its cell,
 * so the 3 x 3 cells round a sample hold every organism that can touch it (no clipping at a cell edge). Organisms never
 * cut each other in half: a site is dropped when a higher-priority (bigger) neighbour is closer than the two radii
 * allow (Overlap lets pollen grains pile up; the upper grain then hides part of the lower one, as in ref 3).
 *
 * Symmetry: terrain.js folds su / sv as |z - axis| * 2 (a mirrored half squeezed 2x) -- undone here, so shapes keep
 * their proportions. A site whose organism would cross the mirror line is moved ONTO the line and turned square to
 * it (every shape here is mirror-symmetric, so it stays one whole organism instead of a half glued to its reflection).
 * The fine detail (background mesh, hairs, each pollen grain's honeycomb) is laid on the UNFOLDED board from
 * noiseRefs.rawU / rawV + mapZoom / seedOffset (the Mars v2 fissures precedent): the big shapes mirror, the detail
 * does not. "Detail Follows Symmetry" mirrors it too.
 *
 * Carvable: every wall, slit, groove and hair is sized in U = 1/240 world unit = 1 sample at 40 samples/in on a 6 in
 * tall board at the default scale (walls and slits >= 2.5 U wide), and small organisms drop their finest level of detail (fewer slits, rings, ribs).
 *
 * Output: background ~0.3, organisms ~0.55 .. 1 (inside 0 .. 1, so 'Flat (no hills)' cuts nothing flat).
 */
export const id = 'microscopic';
export const label = 'Microscopic';
export const cMultiplier = 3.0;
// MEASURED in the lab (lab-core evaluate, 2026-12-26): default tweaks, seeds 1-8 + 42 x 4x6 / 7x9 / 9x12 boards, the mean
// 0.5 / 99.5 percentiles 0.279 / 0.884 (extremes over those boards: 0.249 / 0.937); pollen-only boards reach p99.5 0.93
export const nominalRange = [0.27, 0.89];

export const tweaks = [
  { key: 'organismMix',    label: 'Organism Mix',    default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: '0 = all desmids, 1 = all pollen grains' },
  { key: 'ribbedForms',    label: 'Ribbed Forms',    default: 0.1,  min: 0.0, max: 1.0, step: 0.05, desc: 'Share of mirrored ribbed forms (a slit with nested ribbed bands) among the organisms' },
  { key: 'size',           label: 'Size',            default: 1.0,  min: 0.5, max: 2.0, step: 0.05, desc: 'Organism size (the fine detail keeps its carvable width)' },
  { key: 'sizeMix',        label: 'Size Mix',        default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = all the same size, 1 = big and small together' },
  { key: 'density',        label: 'Density',         default: 0.85, min: 0.0, max: 1.0, step: 0.05, desc: 'How many organisms (0 = background only)' },
  { key: 'overlap',        label: 'Overlap',         default: 0.3,  min: 0.0, max: 0.7, step: 0.05, desc: 'Pollen grains pile up over each other (desmids never overlap)' },
  { key: 'lobeDepth',      label: 'Lobe Depth',      default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'How deep the slits cut the star desmids\' lobes' },
  { key: 'surfaceNet',     label: 'Surface Net',     default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Honeycomb net on the pollen grains' },
  { key: 'backgroundMesh', label: 'Background Mesh', default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Faint polygonal cell walls between the organisms' },
  { key: 'hairs',          label: 'Hairs',           default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'Small 4-armed hairs on the background' },
  // 0 / 1 switches (the filter tweaks are sliders today; a 'toggle' row type like the Plant layer's would suit them)
  { key: 'singleLarge',    label: 'Feature: Single Large', default: 0, min: 0, max: 1, step: 1, desc: 'One big star desmid at the board centre, the field around it' },
  { key: 'detailFollowsSymmetry', label: 'Detail Follows Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: mesh, hairs and honeycomb are not mirrored. On: mirrored with the organisms' },
];

// ── constants (world unit = one board height at the default scale) ───────────────────────────────────────────────────
const U = 1 / 240;          // 1 sample at 40 samples/in on a 6 in tall board
const CELLS = 4.5;          // placement cells per world unit at Size 1
const RMAX = 0.6;           // biggest organism radius, cells
const BG_FREQ = 13;         // background mesh cells per world unit
const NET_FREQ = 1 / (5.6 * U); // pollen honeycomb cells per world unit (a cell ~5.6 U across)
const BG = 0.30;            // background level
const T_STAR = 0, T_ROUND = 1, T_TRI = 2, T_POLLEN = 3, T_RIBBED = 4;

// ── hashing (the same as craterField.js / Mars v2, so placement is seeded the same way) ──────────────────────────────
function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}
function seedFingerprint(noiseFine) {
  const f = noiseFine.noise2(0.5173, 0.7291);
  return hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0);
}
function cellHash(fp, ix, iy, salt) {
  const h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 2246822519) + fp) | 0;
  return hashInt(h) / 4294967296;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const cellKey = (ix, iy) => (ix + 524288) * 1048576 + (iy + 524288);

// ── Voronoi cells (background mesh, pollen honeycomb): the 3 x 3 sites round a cell, memoised per cell ───────────────
// 4 numbers per site: x, y, a 0..1 hash, a second 0..1 hash
function sites9(map, fp, ix, iy, salt, jitter) {
  const key = cellKey(ix, iy);
  let a = map.get(key);
  if (a) return a;
  a = new Float64Array(36);
  let n = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    a[n++] = cx + 0.5 + (cellHash(fp, cx, cy, salt) - 0.5) * jitter;
    a[n++] = cy + 0.5 + (cellHash(fp, cx, cy, salt + 1) - 0.5) * jitter;
    a[n++] = cellHash(fp, cx, cy, salt + 2);
    a[n++] = cellHash(fp, cx, cy, salt + 3);
  }
  if (map.size > 80000) map.clear();
  map.set(key, a);
  return a;
}
/** distance (cell units) from (x, y) to the nearest Voronoi cell wall, among the 9 sites `a` */
function edgeDist(a, x, y) {
  let b = 0, bd = 1e9;
  for (let n = 0; n < 9; n++) { const dx = a[n * 4] - x, dy = a[n * 4 + 1] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; b = n; } }
  const sx = a[b * 4], sy = a[b * 4 + 1];
  let ed = 1e9;
  for (let n = 0; n < 9; n++) {
    if (n === b) continue;
    const ex = a[n * 4] - sx, ey = a[n * 4 + 1] - sy;
    const e = (((a[n * 4] + sx) * 0.5 - x) * ex + ((a[n * 4 + 1] + sy) * 0.5 - y) * ey) / Math.sqrt(ex * ex + ey * ey);
    if (e < ed) ed = e;
  }
  return ed;
}

// ── background: polygonal mesh + X hairs ─────────────────────────────────────────────────────────────────────────────
const HAIR_SIN = Math.sin(0.58), HAIR_COS = Math.cos(0.58);   // the X's arms, 33 deg off the vertical
function background(ctx, BX, BY) {
  let h = BG;
  if (ctx.mesh <= 0 && ctx.hairs <= 0) return h;
  const x = BX * BG_FREQ, y = BY * BG_FREQ;
  const a = sites9(ctx.bgMap, ctx.fp, Math.floor(x), Math.floor(y), 811, 0.8);
  if (ctx.mesh > 0) {
    const ed = edgeDist(a, x, y);
    const ww = 1.3 * U * BG_FREQ;                       // wall half-width
    h += ctx.mesh * (0.085 * smoothstep(ww, ww * 0.3, ed) + 0.02 * Math.min(1, ed * 3.5));
  }
  if (ctx.hairs > 0) {
    const L = 0.36, hw0 = 1.25 * U * BG_FREQ;
    let hair = 0;
    for (let n = 0; n < 9; n++) {
      if (a[n * 4 + 2] > 0.8) continue;                 // 4 cells in 5 carry a hair
      const dx = x - a[n * 4], dy = y - a[n * 4 + 1];
      if (dx * dx + dy * dy > L * L) continue;
      const ang = (a[n * 4 + 3] - 0.5) * 0.5, c = Math.cos(ang), s = Math.sin(ang);
      const ax = Math.abs(dx * c + dy * s), ay = Math.abs(-dx * s + dy * c);
      const t = ax * HAIR_SIN + ay * HAIR_COS, perp = Math.abs(ax * HAIR_COS - ay * HAIR_SIN);
      const hw = hw0 * (1 - 0.5 * t / L);
      const v = smoothstep(hw, hw * 0.3, perp) * smoothstep(L, L * 0.8, t);
      if (v > hair) hair = v;
    }
    h += ctx.hairs * 0.15 * hair;
  }
  return h;
}

// ── organisms ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The slits of a star desmid, one quadrant (phi = angle from the seam, 0 .. pi/2): angle, depth, half-width (radians).
 *  Fewer levels on a small cell (Rs = its radius in reference samples). */
function starSlits(Rs, lobeDepth, h1, h2, big) {
  const phi = [], dep = [], wid = [];
  const wMin = 2.5 / Rs;                                  // a slit's mouth at least ~5 samples wide
  const add = (p, d, w) => { phi.push(p); dep.push(d); wid.push(Math.max(w, wMin)); };
  const major = 0.15 + 0.6 * lobeDepth;
  const polarHalf = 0.34 + 0.12 * h1;
  const phiP = Math.PI / 2 - polarHalf;
  const nLat = big ? 2 : (Rs >= 26 && h2 > 0.45 ? 2 : 1);
  const levels = big ? 4 : Rs >= 44 ? 3 : Rs >= 19 ? 2 : 1;
  add(0, 0.78, 0.09);                                     // the seam's sinus
  for (let j = 1; j <= nLat; j++) add(phiP * j / nLat, major * (j === nLat ? 1 : 0.85), nLat === 1 ? 0.19 : 0.15);
  const span = phiP / nLat;
  if (levels >= 2) for (let j = 0; j < nLat; j++) add(span * (j + 0.5), major * 0.45, nLat === 1 ? 0.10 : 0.075);
  if (levels >= 3) for (let j = 0; j < nLat * 2; j++) add(span * (j + 0.5) / 2, major * 0.22, 0.045);
  if (levels >= 4) for (let j = 0; j < nLat * 4; j++) add(span * (j + 0.5) / 4, major * 0.11, 0.022);
  if (levels >= 2) add(Math.PI / 2, 0.10 + 0.08 * h2, 0.10);   // the polar lobe's notched tip
  if (levels >= 3) add(Math.PI / 2 - polarHalf * 0.5, major * 0.2, 0.045);
  return { phi, dep, wid, n: phi.length };
}

/** site `kk` (0 or 1) of placement cell (cx, cy): two sites per cell, the second one rarer and smaller (it fills gaps) */
function makeSite(ctx, cx, cy, kk) {
  const fp = ctx.fp, so = kk * 100;
  if (cellHash(fp, cx, cy, 401 + so) >= ctx.density * (kk ? 0.8 : 1)) return null;
  let x = cx + 0.1 + cellHash(fp, cx, cy, 402 + so) * 0.8, y = cy + 0.1 + cellHash(fp, cx, cy, 403 + so) * 0.8;
  const hs = cellHash(fp, cx, cy, 404 + so);
  let R = RMAX * (kk ? 0.72 : 1) * (1 - ctx.sizeMix * 0.68 * Math.pow(hs, 0.6));
  const ht = cellHash(fp, cx, cy, 405 + so), hd = cellHash(fp, cx, cy, 406 + so);
  let type;
  if (cellHash(fp, cx, cy, 407 + so) < ctx.ribbed) type = T_RIBBED;
  else if (ht < ctx.mix) type = T_POLLEN;
  else type = hd < 0.45 ? T_STAR : hd < 0.8 ? T_ROUND : T_TRI;
  if (type === T_ROUND || type === T_TRI) R *= 0.8;       // the plain desmids are the small ones (ref 2)
  let ang = cellHash(fp, cx, cy, 408 + so) * Math.PI * 2;
  const moat = ctx.moatC;
  // symmetry: beyond the mirror line = not there; crossing it = moved onto it, square to it
  let snapX = false, snapY = false;
  if (ctx.fx) { if (x < 0) return null; if (x < R + moat) { x = 0; snapX = true; } }
  if (ctx.fy) { if (y < 0) return null; if (y < R + moat) { y = 0; snapY = true; } }
  if (snapX && snapY && type === T_TRI) type = T_ROUND;
  if (snapX || snapY) {
    if (type === T_TRI) ang = snapX ? Math.PI / 2 : 0;    // a tip on the mirror line
    else ang = ang < Math.PI ? 0 : Math.PI / 2;
  }
  // the Single Large desmid owns its disc
  if (ctx.big) { const dx = x - ctx.bigX, dy = y - ctx.bigY, rr = ctx.bigR + R + moat; if (dx * dx + dy * dy < rr * rr) return null; }
  const s = { x, y, R, Rw: 0, Rs: 0, type, c: Math.cos(ang), s: Math.sin(ang), snapX, snapY,
    pr: R + 0.2 * cellHash(fp, cx, cy, 409 + so), cull: 0,
    h1: cellHash(fp, cx, cy, 410 + so), h2: cellHash(fp, cx, cy, 411 + so), h3: cellHash(fp, cx, cy, 412 + so),
    ox: Math.floor(cellHash(fp, cx, cy, 413 + so) * 4000) * 8, oy: Math.floor(cellHash(fp, cx, cy, 414 + so) * 4000) * 8, slits: null };
  return sized(ctx, s, R);
}
const CULL = [1, 1, 1, 0.78, 0.9];                        // an organism's packing radius / its radius, per type
/** set a site's radius (cells) and what follows from it */
function sized(ctx, s, R) {
  s.R = R; s.Rw = R / ctx.F; s.Rs = s.Rw / U; s.cull = R * CULL[s.type];
  if (s.type === T_STAR) s.slits = starSlits(s.Rs, ctx.lobeDepth, s.h1, s.h2, false);
  return s;
}
function rawSite(ctx, cx, cy, kk) {
  const key = cellKey(cx, cy) * 2 + kk;
  let s = ctx.rawMap.get(key);
  if (s === undefined) { s = makeSite(ctx, cx, cy, kk); ctx.rawMap.set(key, s); }
  return s;
}
/** A site next to higher-priority (bigger) neighbours shrinks until it clears them (Overlap lets pollen grains lap);
 *  null when it would get smaller than ~9 samples. The neighbours' own (unshrunk) radii are used: no chain to follow. */
function fitted(ctx, a, cx, cy, kk) {
  const key = cellKey(cx, cy) * 2 + kk;
  let f = ctx.fitMap.get(key);
  if (f !== undefined) return f;
  let R = a.R;
  const cr = CULL[a.type];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (let k2 = 0; k2 < 2; k2++) {
    const b = rawSite(ctx, cx + i, cy + j, k2);
    if (!b || b === a || b.pr <= a.pr) continue;
    const both = (a.type === T_POLLEN) + (b.type === T_POLLEN);
    const ov = both === 2 ? ctx.overlap : 0;             // only pollen laps pollen
    const dx = a.x - b.x, dy = a.y - b.y;
    const fit = ((Math.sqrt(dx * dx + dy * dy) - (ov > 0 ? 0 : ctx.moatC)) / (1 - ov) - b.cull) / cr;
    if (fit < R) R = fit;
  }
  if (R < 9 * ctx.F / 240) f = null;
  else f = R < a.R ? sized(ctx, { ...a }, R) : a;
  ctx.fitMap.set(key, f);
  return f;
}
/** the organisms of the 3 x 3 cells round (ix, iy), lowest first (the last one drawn is on top) */
function organismsAround(ctx, ix, iy) {
  const key = cellKey(ix, iy);
  let list = ctx.listMap.get(key);
  if (list) return list;
  list = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let kk = 0; kk < 2; kk++) {
    const s = rawSite(ctx, ix + i, iy + j, kk);
    const f = s && fitted(ctx, s, ix + i, iy + j, kk);
    if (f) list.push(f);
  }
  list.sort((p, q) => p.pr - q.pr);
  if (ctx.listMap.size > 60000) { ctx.listMap.clear(); }
  if (ctx.rawMap.size > 200000) { ctx.rawMap.clear(); ctx.fitMap.clear(); }
  ctx.listMap.set(key, list);
  return list;
}

// shape results (one sample at a time)
let _d = 0, _h = 0;
const RIM_W = 2.6 * U, RIM_H = 0.13, BODY = 0.60;
const rimOf = (d) => RIM_H * smoothstep(-RIM_W, -RIM_W * 0.25, d);

/** star desmid: p along the seam, q toward the poles (world units), R world */
function shapeStar(sl, p, q, R, Rs) {
  const pn = Math.abs(p) / R, qn = Math.abs(q) / R;
  const r = Math.sqrt(pn * pn + qn * qn);
  const phi = Math.atan2(qn, pn);
  if (r >= 1) {
    // outside the lobes' circle: in front of a slit's mouth the nearest wall is the slit's corner, not the circle
    let d = (r - 1) * R;
    for (let i = 0; i < sl.n; i++) {
      const da = Math.abs(phi - sl.phi[i]);
      if (da < sl.wid[i]) { const e = (sl.wid[i] - da) * R; d = Math.sqrt(d * d + e * e); break; }
    }
    _d = d; _h = 0; return;
  }
  let d = (r - 1) * R, prox = 0;
  const rr = Math.max(r, 0.05) * R;
  for (let i = 0; i < sl.n; i++) {
    const da = Math.abs(phi - sl.phi[i]), w = sl.wid[i];
    if (da > w * 3) continue;
    const o = 1 - (1 - r) / sl.dep[i];                  // 1 at the mouth, 0 at the slit's bottom, < 0 below it
    // > 0 inside the slit: flared at the mouth, open down to a blunt bottom
    const di = ((o > 0 ? w * (0.4 + 0.6 * o) * Math.min(1, o * 5) : w * o) - da) * rr;
    if (di > d) d = di;
    const g = Math.exp(-(da * da) / (w * w * 2.2)) * smoothstep(1 - sl.dep[i] * 1.5, 1 - sl.dep[i] * 0.6, r);
    if (g > prox) prox = g;
  }
  _d = d;
  if (d > 0) { _h = 0; return; }
  let h = BODY + rimOf(d);
  h += 0.07 * (0.5 - prox) * smoothstep(0.25, 0.6, r);                 // puffed lobes, creased along the slits
  // rounded-square rings round the centre
  const rq = Math.pow(pn * pn * pn + qn * qn * qn, 1 / 3);
  const sp = Math.max(0.15, 9 / Rs);                                   // a ring at least ~4.5 samples apart
  const nR = Math.min(4, Math.floor(0.5 / sp));
  if (nR >= 1 && rq < sp * (nR + 0.5)) h += 0.075 * Math.cos(rq / sp * Math.PI * 2) * smoothstep(sp * (nR + 0.5), sp * (nR - 0.25), rq);
  else if (nR < 1) h += 0.06 * smoothstep(0.35, 0.1, rq);
  // the seam
  h -= 0.17 * Math.exp(-(q * q) / (1.5 * U * 1.5 * U)) * smoothstep(0.1, 0.2, pn + (nR >= 1 ? 0.2 : 0));
  _h = h;
}
/** round desmid: two domed semicells, a pinched seam along p, a scalloped margin */
function shapeRound(p, q, R, Rs, h1) {
  const pn = Math.abs(p) / R, qn = Math.abs(q) / R;
  const r = Math.sqrt(pn * pn + qn * qn);
  if (r > 1.02) { _d = 1e9; _h = 0; return; }           // the outline never reaches past r = 1
  const phi = Math.atan2(qn, pn);
  const a = 0.86 + 0.1 * h1, cs = Math.cos(phi) / a, sn = Math.sin(phi);
  let ro = 1 / Math.sqrt(cs * cs + sn * sn);
  ro -= 0.42 * Math.max(0, 1 - phi / (0.16 + 3 / Rs));                 // the sinus
  if (Rs >= 15) { const n = Math.min(28, Math.floor(Rs * 0.7 / 4) * 4); ro -= 0.035 * (0.5 - 0.5 * Math.cos(phi * n)); }
  const d = (r - ro) * R * 0.85;
  _d = d;
  if (d > 0) { _h = 0; return; }
  let h = BODY + rimOf(d);
  const ex = pn / 0.8, ey = (qn - 0.45) / 0.5;
  h += 0.15 * Math.max(0, 1 - ex * ex - ey * ey);
  h -= 0.16 * Math.exp(-(q * q) / (1.5 * U * 1.5 * U));
  _h = h;
}
/** triangle desmid (pole view): three arms, concave sides */
function shapeTri(p, q, R, Rs) {
  const r = Math.sqrt(p * p + q * q) / R;
  if (r > 1.02) { _d = 1e9; _h = 0; return; }           // the outline never reaches past r = 1
  const th = Math.atan2(q, p);
  // a triangle (tips at 0 / 120 / 240 deg) with slightly hollow sides and rounded tips
  const T3 = Math.PI * 2 / 3;
  const dl = th - Math.round((th - Math.PI / 3) / T3) * T3 - Math.PI / 3;   // angle from the nearest side's normal
  const cd = Math.cos(1.5 * dl);
  const ro = Math.min(0.97, 0.47 / Math.cos(dl)) - 0.07 * cd * cd;
  const d = (r - ro) * R * 0.75;
  _d = d;
  if (d > 0) { _h = 0; return; }
  let h = BODY + rimOf(d);
  const f = r / ro;
  h += 0.10 * (1 - f * f);
  if (Rs >= 14) h -= 0.09 * Math.exp(-Math.pow((f - 0.42) * Rs * ro / 3.2, 2));   // a ring groove round the middle
  _h = h;
}
/** pollen grain: p along the grain; (np, nq) = where the honeycomb is read (world units) */
function shapePollen(ctx, st, p, q, R, np, nq) {
  const pn = Math.abs(p) / R;
  if (pn >= 1) { _d = Math.sqrt((pn - 1) * (pn - 1) * R * R + q * q) + 1e-6; _h = 0; return; }
  const bq = 0.42 + 0.1 * st.h1;
  const w = bq * Math.pow(1 - pn * pn, 0.62) * R, aq = Math.abs(q);
  const d = (aq - w) * 0.9;
  _d = d;
  if (d > 0) { _h = 0; return; }
  const e = aq / w;
  let h = 0.56 + 0.3 * Math.sqrt(1 - e * e) * Math.pow(1 - pn * pn, 0.25);
  const furrow = st.h2 < 0.65 ? smoothstep(0.92, 0.7, pn) : 0;
  const fq = aq / (1.7 * U);
  const fGroove = furrow * Math.exp(-fq * fq);
  if (ctx.net > 0) {
    const x = np * NET_FREQ + st.ox, y = nq * NET_FREQ + st.oy;
    const ed = edgeDist(sites9(ctx.netMap, ctx.fp, Math.floor(x), Math.floor(y), 911, 0.62), x, y);
    const ww = 1.05 * U * NET_FREQ;
    const wall = smoothstep(ww, ww * 0.35, ed);
    // walls up, pits down (a shallow bowl); no net in the furrow, weaker at the very edge
    h += ctx.net * (0.11 * wall - 0.07 * (1 - wall) * Math.min(1, ed * 4)) * (1 - fGroove) * (0.55 + 0.45 * smoothstep(0, -3 * U, d));
  }
  h -= 0.24 * fGroove;
  _h = h;
}
/** ribbed form: a slit along p, nested ribbed bands curving round it */
function shapeRibbed(p, q, R, Rs) {
  const pn = Math.abs(p) / R, qn = Math.abs(q) / R, b = 0.72;
  const e = Math.sqrt(pn * pn + (qn / b) * (qn / b));
  if (e > 1.03) { _d = (e - 1) * R * b; _h = 0; return; }
  const d = (e - 1) * R * b;
  _d = d;
  if (d > 0) { _h = 0; return; }
  let h = BODY - 0.04 + rimOf(d) + 0.12 * (1 - e * e);
  const lv = Math.sqrt(pn * pn * 0.85 + Math.pow((qn + 0.09) / (b + 0.09), 2));
  const nb = Math.max(2, Math.min(8, Math.floor(Rs * 0.62 / 4.5)));
  h += 0.075 * Math.cos(lv * nb * Math.PI * 2) * smoothstep(0.16, 0.3, lv) * smoothstep(1.0, 0.9, e);
  h -= 0.26 * Math.exp(-(q * q) / (1.6 * U * 1.6 * U)) * smoothstep(0.9, 0.7, pn);
  _h = h;
}

// ── per-heightmap context (the constants of one params object + seed; its caches are pure memos of the hashes) ────────
let _ctx = null;
function contextOf(params, noiseFine, aspect) {
  if (_ctx && _ctx.params === params && _ctx.noise === noiseFine && _ctx.aspect === aspect) return _ctx;
  const t = params.tweaks ?? {};
  const sym = params.symmetry;
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const k = (params.scale ?? 3.7) / 3.7;
  const F = CELLS / Math.max(0.05, t.size ?? 1.0);
  const big = (t.singleLarge ?? 0) >= 0.5;
  const zoom = params.mapZoom || 1;
  const ctx = {
    params, noise: noiseFine, aspect, fp: seedFingerprint(noiseFine), fx, fy, k, F, zoom,
    offX: params.seedOffsetX || 0, offY: params.seedOffsetY || 0,
    mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    mix: t.organismMix ?? 0.35, ribbed: t.ribbedForms ?? 0.1, sizeMix: t.sizeMix ?? 0.5, density: t.density ?? 0.85, overlap: t.overlap ?? 0.3,
    lobeDepth: t.lobeDepth ?? 0.5, net: t.surfaceNet ?? 0.7, mesh: t.backgroundMesh ?? 0.7, hairs: t.hairs ?? 0.6,
    detailFollows: (t.detailFollowsSymmetry ?? 0) >= 0.5,
    moatC: 2.4 * U * F, big,
    // the Single Large desmid: on the mirror line when there is one, else the (zoomed) board centre; world units
    bigRw: 0.44 * Math.min(aspect, 1) * k, bigCu: fx ? 0.5 + (params.symOffsetX || 0) : 0.5, bigCv: fy ? 0.5 + (params.symOffsetY || 0) : 0.5,
    bigX: 0, bigY: 0, bigR: 0, bigSlits: null,
    rawMap: new Map(), fitMap: new Map(), listMap: new Map(), bgMap: new Map(), netMap: new Map(),
  };
  ctx.bigR = ctx.bigRw * F;
  ctx.bigX = (fx ? 0 : 0.5 * aspect * k) * F;
  ctx.bigY = (fy ? 0 : 0.5 * k) * F;
  if (big) ctx.bigSlits = starSlits(ctx.bigRw / U, ctx.lobeDepth, 0.5, 0.9, true);
  _ctx = ctx;
  return ctx;
}

const EDGE = 1.0 * U, MOAT = 2.4 * U;

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { noiseFine, noiseWarp } = noiseRefs;
  const ctx = contextOf(params, noiseFine, aspect);
  const k = ctx.k, F = ctx.F;
  // undo the fold's 2x squeeze (see the header): shapes keep their proportions on a mirrored board
  const gu = ctx.fx ? su * 0.5 : su, gv = ctx.fy ? sv * 0.5 : sv;
  const X = gu * aspect * k, Y = gv * k;
  // the unfolded board (same pan + zoom as foldUV): where the unmirrored detail is read, and which side of the mirror
  let UX = X, UY = Y, sgx = 1, sgy = 1;
  if ((ctx.fx || ctx.fy || ctx.big) && typeof noiseRefs.rawU === 'number') {
    const zu = 0.5 + (noiseRefs.rawU - 0.5 + ctx.offX) / ctx.zoom;
    const zv = 0.5 + (noiseRefs.rawV - 0.5 + ctx.offY) / ctx.zoom;
    UX = zu * aspect * k; UY = zv * k;
    if (ctx.fx && zu < ctx.mx) sgx = -1;
    if (ctx.fy && zv < ctx.my) sgy = -1;
  }
  const unmirrored = !ctx.detailFollows;

  // ── organisms covering this sample, lowest first ──
  const x = X * F, y = Y * F;
  const list = ctx.density > 0 ? organismsAround(ctx, Math.floor(x), Math.floor(y)) : EMPTY;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    let dx = x - st.x, dy = y - st.y;
    const reach = st.R + ctx.moatC;
    if (dx * dx + dy * dy > reach * reach) continue;
    // a site on the mirror line: read its detail across the line, unmirrored
    let side = 0;
    if (unmirrored) {
      if (st.snapX) dx *= sgx; else if (sgx < 0) side += 1;
      if (st.snapY) dy *= sgy; else if (sgy < 0) side += 2;
    }
    dx /= F; dy /= F;
    const p = dx * st.c + dy * st.s, q = -dx * st.s + dy * st.c;
    switch (st.type) {
      case T_STAR: shapeStar(st.slits, p, q, st.Rw, st.Rs); break;
      case T_ROUND: shapeRound(p, q, st.Rw, st.Rs, st.h1); break;
      case T_TRI: shapeTri(p, q, st.Rw, st.Rs); break;
      case T_POLLEN: shapePollen(ctx, st, p, q, st.Rw, p + side * 23.0, q + side * 11.0); break;
      default: shapeRibbed(p, q, st.Rw, st.Rs);
    }
    if (_d >= MOAT) continue;
    _ds[n] = _d; _hs[n] = _h; n++;
  }
  // the Single Large desmid, on top of everything (read on the unfolded board)
  if (ctx.big) {
    const dx = UX - ctx.bigCu * aspect * k, dy = UY - ctx.bigCv * k;
    const reach = ctx.bigRw + MOAT;
    if (dx * dx + dy * dy < reach * reach) {
      const tall = aspect < 1;                             // the poles along the board's long side
      shapeStar(ctx.bigSlits, tall ? dx : dy, tall ? dy : dx, ctx.bigRw, ctx.bigRw / U);
      if (_d < MOAT) { _ds[n] = _d; _hs[n] = _h; n++; }
    }
  }

  // ── composite: start from the topmost organism that fully covers the sample, else from the background ──
  let first = 0, h = 0, covered = false;
  for (let i = n - 1; i >= 0; i--) if (_ds[i] <= 0) { first = i; covered = true; break; }
  if (covered) { h = _hs[first]; first++; }
  else {
    let BX = X, BY = Y;
    if (unmirrored) { BX = UX; BY = UY; }
    const wamp = 0.012 * (params.warpIntensity ?? 1);
    if (wamp > 0) {
      const wx = noiseWarp.fbm(BX * 2.3, BY * 2.3, 2) * wamp, wy = noiseWarp.fbm(BX * 2.3 + 5.2, BY * 2.3 + 9.4, 2) * wamp;
      BX += wx; BY += wy;
    }
    h = background(ctx, BX, BY);
  }
  for (let i = first; i < n; i++) {
    const d = _ds[i];
    if (d <= 0) { h = _hs[i]; continue; }
    // outside this organism's wall: a moat in whatever lies under it, then its steep wall
    const m = 1 - d / MOAT;
    h -= Math.min(0.10, Math.max(0, h - 0.2)) * m * m;
    if (d < EDGE) { const c = 1 - smoothstep(0, EDGE, d); h += (BODY - h) * c; }
  }
  return h;
};
const EMPTY = [];
const _ds = new Float64Array(24), _hs = new Float64Array(24);
