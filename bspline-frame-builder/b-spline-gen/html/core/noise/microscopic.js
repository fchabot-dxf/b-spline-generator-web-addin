/**
 * Microscopic (Fred 2026-12-26, designed in the Filter Lab; an app filter since 2026-12-28) -- Fred's micrograph references (a Micrasterias desmid, a bladderwort
 * trap full of desmids, a pile of pollen grains, a mirrored ribbed shell form).
 *
 * A FULL-BOARD texture (Fred, round 2: "full-screen textures, not a central object"): organisms packed edge to edge,
 * touching and partly overlapping, the gaps filled by smaller ones; the background only shows in the few gaps left.
 *   organisms   -- each its own rotated, mirrored shape with a crisp wall, a rim and a thin moat that parts it from
 *                  its neighbours:
 *                    star desmid   (Micrasterias: two semicells split by a seam, lobes cut by slits that fork 2-3 times,
 *                                   rounded-square rings round the centre),
 *                    round desmid  (Cosmarium: two domed semicells, a pinched seam, a scalloped margin),
 *                    triangle      (Staurastrum seen from the pole),
 *                    pollen grain  (a spindle, domed, covered by a raised honeycomb net, most with one long furrow),
 *                    ribbed form   (a slit and nested ribbed bands curving round it, ref 4; occasional: Ribbed Forms).
 *                    disc          (ref 5, a brittle star's tube feet: a round coin stack -- stepped edge -- with a
 *                                   notch in the middle; it fills its circle, so it packs tightly: Discs).
 *   background  -- what shows in the gaps (the refs' black): fine granular bumps, a faint polygonal cell mesh (raised
 *                  walls) and a small 4-armed X hair in most cells (ref 2). ONE slider, Background Detail (0 = smooth floor).
 *   Centre      -- an OPTION (refs 5, 6, 7): a polygonal disc of nested rings round a crumpled mound, and 5 to 8 arms
 *                  radiating from it past the board's edge, each two staggered rows of discs (tube feet) that get
 *                  smaller outward along a centre groove, on a granular membrane with a raised lobed rim and blunt
 *                  finger spines. The packed field fills everything between the arms, right up to the fringe.
 *
 * Packing: every placement cell proposes 14 sites -- one big, three medium, ten small. In priority order (big first) a
 * site takes the largest radius, up to its own cap, that clears the already-placed organisms round it (Overlap lets
 * them lap: pollen over pollen a lot, the others a little) and the Centre's arms, and is dropped when less than ~6.5 samples is left. So the
 * big ones are laid first and ever smaller ones fill what is left. An overlapped organism is partly hidden by the one
 * above it (ref 3's pile), never cut by a cell.
 *
 * Seam-free: an organism reaches at most 0.6 cell + its moat from its site, and a site sits 0.1 .. 0.9 inside its cell,
 * so the 3 x 3 cells round a sample hold every organism that can touch it (no clipping at a cell edge).
 *
 * Symmetry: terrain.js folds su / sv as |z - axis| * 2 (a mirrored half squeezed 2x) -- undone here, so shapes keep
 * their proportions. A site close to the mirror line is moved ONTO the line and turned square to it (every shape here
 * is mirror-symmetric, so it stays one whole organism); any other site grows no further than the line (it touches its
 * own reflection). The fine detail (background mesh, hairs, each pollen grain's honeycomb) is laid on the UNFOLDED
 * board from noiseRefs.rawU / rawV + mapZoom / seedOffset (the Mars v2 fissures precedent): the big shapes mirror, the
 * detail does not. "Detail Follows Symmetry" mirrors it too.
 *
 * Carvable: every wall, slit, groove and hair is sized in U = 1/240 world unit = 1 sample at 40 samples/in on a 6 in
 * tall board at the default scale (walls and slits >= 2.5 U wide), and small organisms drop their finest detail (fewer
 * slits, rings and ribs; a small pollen grain keeps its furrow and loses its net).
 *
 * Output: background ~0.3, organisms ~0.55 .. 1 (inside 0 .. 1, so 'Flat (no hills)' cuts nothing flat).
 */
export const id = 'microscopic';
export const label = 'Microscopic';
export const cMultiplier = 3.0;
// MEASURED in the lab (lab-core evaluate, 2026-12-26): default tweaks, seeds 1-8 + 42 x 4x6 / 7x9 / 9x12 boards, the mean
// 0.5 / 99.5 percentiles 0.272 / 0.889 (extremes over those boards: 0.236 / 0.937); pollen-only boards reach p99.5 0.93
export const nominalRange = [0.27, 0.90];

export const tweaks = [
  { key: 'organismMix',    label: 'Organism Mix',    default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: '0 = all desmids, 1 = all pollen grains' },
  { key: 'ribbedForms',    label: 'Ribbed Forms',    default: 0.1,  min: 0.0, max: 1.0, step: 0.05, desc: 'Share of mirrored ribbed forms (a slit with nested ribbed bands) among the organisms' },
  { key: 'discs',          label: 'Discs',           default: 0.25, min: 0.0, max: 1.0, step: 0.05, desc: 'Share of round notched discs (coin stacks) among the organisms' },
  { key: 'size',           label: 'Size',            default: 1.0,  min: 0.5, max: 2.0, step: 0.05, desc: 'Organism size (the fine detail keeps its carvable width)' },
  { key: 'sizeMix',        label: 'Size Mix',        default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = big organisms only (gaps stay open), 1 = many small ones fill the gaps' },
  { key: 'density',        label: 'Density',         default: 1.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'How tightly packed (1 = edge to edge, lower = gaps open and the background shows)' },
  { key: 'overlap',        label: 'Overlap',         default: 0.25, min: 0.0, max: 0.7, step: 0.05, desc: 'How far neighbours lap over each other (pollen grains pile up; desmids lap a little)' },
  { key: 'lobeDepth',      label: 'Lobe Depth',      default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'How deep the slits cut the star desmids\' lobes' },
  { key: 'surfaceNet',     label: 'Surface Net',     default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Honeycomb net on the pollen grains' },
  { key: 'backgroundDetail', label: 'Background Detail', default: 0.5, min: 0.0, max: 1.0, step: 0.05, desc: 'Texture of the gaps between organisms: granular bumps, cell mesh, small hairs (0 = smooth floor)' },
  // 0 / 1 switches (the filter tweaks are sliders today; a 'toggle' row type like the Plant layer's would suit them)
  { key: 'centre',         label: 'Centre',          default: 0, min: 0, max: 1, step: 1, desc: 'A central ringed disc with arms of packed discs radiating from it; the packed field fills the rest of the board' },
  { key: 'arms',           label: 'Centre Arms',     default: 5, min: 5, max: 8, step: 1, desc: 'How many arms the Centre has' },
  { key: 'detailFollowsSymmetry', label: 'Detail Follows Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: mesh, hairs and honeycomb are not mirrored. On: mirrored with the organisms' },
];

// ── constants (world unit = one board height at the default scale) ───────────────────────────────────────────────────
const U = 1 / 240;          // 1 sample at 40 samples/in on a 6 in tall board
const CELLS = 4.5;          // placement cells per world unit at Size 1
const RMAX = 0.6;           // biggest organism radius, cells
const BG_FREQ = 13;         // background mesh cells per world unit
const NET_FREQ = 1 / (5.6 * U); // pollen honeycomb cells per world unit (a cell ~5.6 U across)
const BG = 0.30;            // background level
const EDGE = 1.0 * U, MOAT = 2.4 * U;   // an organism's wall and the moat round it, world units
const T_STAR = 0, T_ROUND = 1, T_TRI = 2, T_POLLEN = 3, T_RIBBED = 4, T_DISC = 5;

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
  if (ctx.bgDetail <= 0) return h;
  // fine granular bumps (~4 samples apart)
  h += ctx.bgDetail * 0.05 * ctx.noise.noise2(BX / (3.2 * U) + 31.7, BY / (3.2 * U) + 12.9);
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

const K = 14;                                             // sites proposed per placement cell
// their biggest radius, cells: one big, three medium, ten small
const CAP = [RMAX, 0.42, 0.42, 0.36, 0.3, 0.3, 0.3, 0.3, 0.3, 0.26, 0.26, 0.26, 0.26, 0.26];
const CULL = [0.92, 0.9, 0.72, 0.62, 0.86, 0.98];             // an organism's packing radius / its radius, per type
/** site `kk` of placement cell (cx, cy), unfitted (its radius is still its cap); null = not there */
function makeSite(ctx, cx, cy, kk) {
  const fp = ctx.fp, so = 1000 + kk * 40;
  const small = kk >= 4;
  const prob = kk === 0 ? 0.35 + 0.65 * ctx.density : ctx.density * (0.25 + 0.75 * ctx.sizeMix);
  if (cellHash(fp, cx, cy, so + 1) >= prob) return null;
  let x = cx + 0.1 + cellHash(fp, cx, cy, so + 2) * 0.8, y = cy + 0.1 + cellHash(fp, cx, cy, so + 3) * 0.8;
  let cap = CAP[kk] * (1 - ctx.sizeMix * (kk === 0 ? 0.45 : 0.3) * Math.pow(cellHash(fp, cx, cy, so + 4), 0.7));
  const ht = cellHash(fp, cx, cy, so + 5), hd = cellHash(fp, cx, cy, so + 6);
  let type;
  if (!small && cellHash(fp, cx, cy, so + 7) < ctx.ribbed) type = T_RIBBED;
  else if (cellHash(fp, cx, cy, so + 12) < ctx.discs) type = T_DISC;
  else if (ht < ctx.mix) type = T_POLLEN;
  else type = hd < (small ? 0.22 : 0.66) ? T_STAR : hd < 0.88 ? T_ROUND : T_TRI;   // the small fillers are mostly plain cells
  let ang = cellHash(fp, cx, cy, so + 8) * Math.PI * 2;
  // symmetry: beyond the mirror line = not there; close to it = moved onto it, square to it; else it grows up to it
  let snapX = false, snapY = false;
  if (ctx.fx) { if (x < 0) return null; if (x < cap * 0.5) { x = 0; snapX = true; } else cap = Math.min(cap, x - ctx.moatC * 0.5); }
  if (ctx.fy) { if (y < 0) return null; if (y < cap * 0.5) { y = 0; snapY = true; } else cap = Math.min(cap, y - ctx.moatC * 0.5); }
  if (snapX && snapY && type === T_TRI) type = T_ROUND;
  // the Centre's disc and arms own their ground: a site grows no further than their fringe
  if (ctx.centre) {
    cap = Math.min(cap, (centreClear(ctx, x / ctx.F - ctx.cFX, y / ctx.F - ctx.cFY) * ctx.F - ctx.gap) / CULL[type]);
    if (cap < ctx.rMin) return null;
  }
  if (snapX || snapY) {
    if (type === T_TRI) ang = snapX ? Math.PI / 2 : 0;    // a tip on the mirror line
    else ang = ang < Math.PI ? 0 : Math.PI / 2;
  }
  return { x, y, cap, R: cap, Rw: 0, Rs: 0, cull: cap * CULL[type], type, c: Math.cos(ang), s: Math.sin(ang), snapX, snapY,
    pr: cap + 0.03 * cellHash(fp, cx, cy, so + 9), cx, cy, state: 0,
    h1: cellHash(fp, cx, cy, so + 10), h2: cellHash(fp, cx, cy, so + 11),
    ox: Math.floor(cellHash(fp, cx, cy, so + 13) * 4000) * 8, oy: Math.floor(cellHash(fp, cx, cy, so + 14) * 4000) * 8, slits: null };
}
function rawSite(ctx, cx, cy, kk) {
  const key = cellKey(cx, cy) * 16 + kk;
  let s = ctx.rawMap.get(key);
  if (s === undefined) { s = makeSite(ctx, cx, cy, kk); ctx.rawMap.set(key, s); }
  return s;
}
/**
 * Fit a site (once; state 1 = placed, 2 = dropped): the largest radius up to its cap that clears every PLACED
 * higher-priority organism round it. Pure: the answer depends only on the hashes (the recursion climbs strictly rising
 * priorities, so it ends), not on which sample asked first.
 */
function fitted(ctx, a) {
  if (a.state) return a.state === 1;
  let R = a.cap;
  const cr = CULL[a.type], gap = ctx.gap, rMin = ctx.rMin;
  search:
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (let k2 = 0; k2 < K; k2++) {
    const b = rawSite(ctx, a.cx + i, a.cy + j, k2);
    if (!b || b === a || b.pr <= a.pr) continue;
    const dx = a.x - b.x, dy = a.y - b.y, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > R * cr + b.cap * CULL[b.type] + gap) continue;          // too far to matter, whatever b's fitted radius
    if (!fitted(ctx, b)) continue;
    const ov = a.type === T_POLLEN && b.type === T_POLLEN ? ctx.overlap : ctx.overlap * 0.5;
    const fit = ((dist - gap) / (1 - ov) - b.cull) / cr;
    if (fit < R) { R = fit; if (R < rMin) break search; }
  }
  if (R < rMin) { a.state = 2; return false; }
  a.R = R; a.Rw = R / ctx.F; a.Rs = a.Rw / U; a.cull = R * cr;
  if (a.type === T_STAR) a.slits = starSlits(a.Rs, ctx.lobeDepth, a.h1, a.h2, false);
  a.state = 1;
  return true;
}
/** the placed organisms that can reach cell (ix, iy), lowest first (the last one is on top) */
function organismsAround(ctx, ix, iy) {
  const key = cellKey(ix, iy);
  let list = ctx.listMap.get(key);
  if (list) return list;
  list = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let kk = 0; kk < K; kk++) {
    const s = rawSite(ctx, ix + i, iy + j, kk);
    if (!s || !fitted(ctx, s)) continue;
    const ex = Math.max(ix - s.x, 0, s.x - ix - 1), ey = Math.max(iy - s.y, 0, s.y - iy - 1), reach = s.R + ctx.moatC;
    if (ex * ex + ey * ey < reach * reach) list.push(s);
  }
  list.sort((p, q) => p.pr - q.pr);
  if (ctx.listMap.size > 60000) ctx.listMap.clear();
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
  if (Rs >= 19) h += 0.07 * (0.5 - prox) * smoothstep(0.25, 0.6, r);   // puffed lobes, creased along the slits (big cells only)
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
  if (Rs >= 17) { const g = (r / ro - 0.6) * Rs * ro / 2.6; h -= 0.08 * Math.exp(-g * g); }   // a groove following the outline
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
  if (ctx.net > 0 && st.Rs >= 15) {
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

/** disc (a tube foot seen end-on): a coin stack -- two steps down to the edge -- with a notch in the middle */
function shapeDisc(p, q, R, Rs) {
  const r = Math.sqrt(p * p + q * q) / R;
  const d = (r - 1) * R;
  _d = d;
  if (d > 0) { _h = 0; return; }
  const e = Math.min(0.08, 1.3 / Rs);                     // a step's slope, ~1.3 samples
  let h = BODY + 0.05 + 0.08 * smoothstep(0.9, 0.9 - e, r);
  if (Rs >= 9) h += 0.08 * smoothstep(0.76, 0.76 - e, r);
  h += 0.03 * (1 - r * r);
  // the notch: a short slit with a pit at its middle
  const a = p / (0.34 * R), b = q / (1.2 * U + 0.07 * R);
  h -= 0.2 * Math.exp(-(a * a + b * b)) + 0.08 * Math.exp(-(r * r) / 0.03);
  _h = h;
}

// ── the Centre option (refs 5-7): a ringed polygonal disc, arms of discs, a granular fringe of lobes and finger spines ─
const ARM_G = 0.9;                                        // how fast an arm narrows outward (per world unit)
const FRINGE_P = 11 * U;                                  // one lobe + finger every 11 samples along an arm
const FINGER_W = 2.4 * U;                                 // a finger's half-width
/** (dx, dy) from the centre (world) -> arm coordinates: _au along the nearest arm, _av across it (>= 0), _aa the angle
 *  off that arm (>= 0), _aj its index, _as the side, _ar the radius */
let _au = 0, _av = 0, _aa = 0, _aj = 0, _as = 1, _ar = 0;
function armCoords(ctx, dx, dy) {
  const r = Math.sqrt(dx * dx + dy * dy), step = Math.PI * 2 / ctx.cN;
  const th = Math.atan2(dy, dx) - ctx.cTh, j = Math.round(th / step), a = th - j * step;
  const v = r * Math.sin(a);
  _ar = r; _aa = Math.abs(a); _au = r * Math.cos(a); _av = Math.abs(v); _as = v >= 0 ? 1 : -1; _aj = ((j % ctx.cN) + ctx.cN) % ctx.cN;
}
const armW = (ctx, u) => ctx.cW * Math.exp(-ARM_G * Math.max(0, u - ctx.cR));   // an arm's half-width = one disc's diameter
/** how far (world) a point is from the ground the Centre keeps: its disc, its arms and most of their fringe */
function centreClear(ctx, dx, dy) {
  armCoords(ctx, dx, dy);
  return Math.min(_ar - ctx.cR, _av - armW(ctx, _au) * 1.5);
}
/** fine granules (refs 6, 7: the membrane is densely beaded): 0 .. 1, ~4 samples apart */
const granules = (ctx, dx, dy) => Math.max(0, ctx.noise.noise2(dx / (3.2 * U) + 11.3, dy / (3.2 * U) + 4.9));
/** the Centre at (dx, dy): sets _d (< 0 inside) and _h */
function centreShape(ctx, dx, dy) {
  armCoords(ctx, dx, dy);
  const R = ctx.cR, r = _ar;
  if (r < R) {
    // a polygonal disc (a corner on each arm) of nested rings round a crumpled mound; granular membrane outside it
    _d = r - R;
    const half = Math.PI / ctx.cN;
    const rr = r / (R * Math.min(0.96, Math.cos(half) / Math.cos(half - _aa) * 1.04));
    if (rr >= 1) { _h = 0.50 + (0.05 + 0.10 * ctx.bgDetail) * granules(ctx, dx, dy); return; }
    const nR = Math.max(1, Math.min(3, Math.floor(R * 0.55 / (4.5 * U))));       // rings >= 4.5 samples apart
    const band = 0.6 / nR, t = (1 - rr) / band;
    if (t < nR) { _h = 0.60 + 0.085 * Math.cos((t - 0.5) * Math.PI * 2) + 0.06 * (1 - rr); return; }
    const n = ctx.noise.fbm(dx * 55 + 3.1, dy * 55 + 7.7, 3);
    _h = 0.50 + 0.36 * Math.max(0, 0.45 + 0.55 * (1 - Math.abs(n) * 2.2)) * smoothstep(0.4, 0.2, rr);
    return;
  }
  const u = _au, av = _av, W = armW(ctx, u);
  if (av < W * 1.03) {
    // two staggered rows of discs; disc i of a row sits where the arm is one disc wide: s(u) counts discs along the arm
    const gw = ARM_G * ctx.cW, off = _as > 0 ? 0 : 0.5;
    const sAt = (Math.exp(ARM_G * Math.max(0, u - R)) - 1) / gw - off;
    const i0 = Math.floor(sAt);
    let bd = 1e9, bh = 0;
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      if (i < 0) continue;
      const uc = R + Math.log(1 + gw * (i + 0.5 + off)) / ARM_G, rd = armW(ctx, uc) * 0.5;
      shapeDisc(u - uc, av - rd, rd * 0.95, rd * 0.95 / U);
      if (_d < bd) { bd = _d; bh = _h; }
    }
    let h = bh;
    if (bd > 0) {                                         // between the discs: the arm's floor (its groove), moated round each disc
      const m = Math.max(0, 1 - bd / MOAT);
      h = 0.45 - 0.09 * m * m + (0.03 + 0.06 * ctx.bgDetail) * granules(ctx, dx, dy);
      if (bd < EDGE) h += (BODY - h) * (1 - smoothstep(0, EDGE, bd));
    }
    _d = av - W * 1.03 - 1e-4; _h = h;
    return;
  }
  // the fringe: a granular membrane with a raised lobed rim, a blunt finger on each lobe
  const M = 0.42 * W, uu = (u - R) / FRINGE_P, fi = Math.round(uu), du = (uu - fi) * FRINGE_P;
  const dM = av - (W + M * (0.6 + 0.4 * Math.cos(uu * Math.PI * 2)));
  const L = W * (0.25 + 0.45 * cellHash(ctx.fp, fi, _aj * 2 + (_as > 0 ? 1 : 0), 977));
  const top = W + M + L - FINGER_W;                       // the centre of the finger's round tip
  const adu = Math.abs(du), fr = adu / FINGER_W;
  const dF = fi < 0 ? 1e9 : av > top ? Math.sqrt(adu * adu + (av - top) * (av - top)) - FINGER_W : adu - FINGER_W;
  if (dM <= 0) {
    _d = dM; _h = 0.50 + rimOf(dM) * 0.9 + (0.05 + 0.10 * ctx.bgDetail) * granules(ctx, dx, dy);
    if (dF < 0 && av > W + M * 0.4) _h = Math.max(_h, 0.56 + 0.1 * (1 - fr * fr));
    return;
  }
  if (dF <= 0) { _d = dF; _h = 0.56 + 0.1 * (1 - fr * fr); return; }
  _d = Math.min(dM, dF); _h = 0;
}

// ── per-heightmap context (the constants of one params object + seed; its caches are pure memos of the hashes) ────────
let _ctx = null;
function contextOf(params, noiseFine, aspect) {
  if (_ctx && _ctx.params === params && _ctx.noise === noiseFine && _ctx.aspect === aspect) return _ctx;
  const t = params.tweaks ?? {};
  const sym = params.symmetry;
  const F = CELLS / Math.max(0.05, t.size ?? 1.0);
  const density = Math.min(1, Math.max(0, t.density ?? 1.0));
  _ctx = {
    params, noise: noiseFine, aspect, fp: seedFingerprint(noiseFine),
    fx: sym === 'x' || sym === 'radial', fy: sym === 'y' || sym === 'radial', k: (params.scale ?? 3.7) / 3.7, F,
    zoom: params.mapZoom || 1, offX: params.seedOffsetX || 0, offY: params.seedOffsetY || 0,
    mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    mix: t.organismMix ?? 0.35, ribbed: t.ribbedForms ?? 0.1, discs: t.discs ?? 0.25, sizeMix: t.sizeMix ?? 0.7, density, overlap: t.overlap ?? 0.25,
    lobeDepth: t.lobeDepth ?? 0.6, net: t.surfaceNet ?? 0.7,
    detailFollows: (t.detailFollowsSymmetry ?? 0) >= 0.5,
    moatC: MOAT * F,                                      // the moat, cells
    gap: MOAT * F * 0.4 + (1 - density) * 0.3,            // clear space kept between two organisms, cells
    rMin: 6.5 * U * F,                                    // smallest organism: 6.5 samples
    rawMap: new Map(), listMap: new Map(), bgMap: new Map(), netMap: new Map(),
    // Background Detail drives the granules, the mesh walls and the hairs together (0.5 = the faint look of ref 2)
    bgDetail: 0, mesh: 0, hairs: 0,
    // the Centre: on the mirror line when there is one (else the zoomed board's centre), one arm along the mirror
    // line; an even arm count under a radial symmetry (an odd star has no two mirror lines at right angles). World units.
    centre: (t.centre ?? 0) >= 0.5, cN: 5, cTh: Math.PI / 2, cR: 0, cW: 0, cU: 0.5, cV: 0.5, cFX: 0, cFY: 0,
  };
  const c = _ctx, sz = Math.max(0.05, t.size ?? 1.0);
  c.bgDetail = Math.max(0, t.backgroundDetail ?? 0.5); c.mesh = c.bgDetail * 1.4; c.hairs = c.bgDetail * 1.3;
  c.cN = Math.max(3, Math.min(12, Math.round(t.arms ?? 5)));
  if (c.fx && c.fy) { c.cN += c.cN % 2; c.cTh = 0; } else if (c.fy) c.cTh = 0;
  c.cR = 0.125 * sz * (1 + 0.12 * (c.cN - 5));
  c.cW = Math.min(0.092 * sz, 1.05 * c.cR * Math.tan(Math.PI / c.cN));      // arms that fit side by side at the disc
  if (c.fx) c.cU = c.mx;
  if (c.fy) c.cV = c.my;
  c.cFX = c.fx ? 0 : 0.5 * aspect * c.k; c.cFY = c.fy ? 0 : 0.5 * c.k;     // the centre in the folded world
  return _ctx;
}

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { noiseFine, noiseWarp } = noiseRefs;
  const ctx = contextOf(params, noiseFine, aspect);
  const k = ctx.k, F = ctx.F;
  // undo the fold's 2x squeeze (see the header): shapes keep their proportions on a mirrored board
  const gu = ctx.fx ? su * 0.5 : su, gv = ctx.fy ? sv * 0.5 : sv;
  const X = gu * aspect * k, Y = gv * k;
  // the unfolded board (same pan + zoom as foldUV): where the unmirrored detail is read, and which side of the mirror
  let UX = X, UY = Y, sgx = 1, sgy = 1;
  if ((ctx.fx || ctx.fy || ctx.centre) && typeof noiseRefs.rawU === 'number') {
    const zu = 0.5 + (noiseRefs.rawU - 0.5 + ctx.offX) / ctx.zoom;
    const zv = 0.5 + (noiseRefs.rawV - 0.5 + ctx.offY) / ctx.zoom;
    UX = zu * aspect * k; UY = zv * k;
    if (ctx.fx && zu < ctx.mx) sgx = -1;
    if (ctx.fy && zv < ctx.my) sgy = -1;
  }
  const unmirrored = !ctx.detailFollows;

  // ── the Centre lies over everything (read on the unfolded board) ──
  let n = 0, covered = false;
  if (ctx.centre) {
    centreShape(ctx, UX - ctx.cU * aspect * k, UY - ctx.cV * k);
    if (_d <= 0) return _h;
    if (_d < MOAT) { _ds[0] = _d; _hs[0] = _h; n = 1; }
  }

  // ── the organisms at this sample, from the top one down to the first that covers it ──
  const x = X * F, y = Y * F;
  if (ctx.rawMap.size > 400000) { ctx.rawMap.clear(); ctx.listMap.clear(); }
  const list = organismsAround(ctx, Math.floor(x), Math.floor(y));
  for (let i = list.length - 1; i >= 0 && n < 32; i--) {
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
      case T_DISC: shapeDisc(p, q, st.Rw, st.Rs); break;
      default: shapeRibbed(p, q, st.Rw, st.Rs);
    }
    if (_d >= MOAT) continue;
    _ds[n] = _d; _hs[n] = _h; n++;
    if (_d <= 0) { covered = true; break; }
  }

  // ── composite upward: the covering organism (else the background), then the walls and moats of those above it ──
  let h;
  if (covered) { n--; h = _hs[n]; }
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
  for (let i = n - 1; i >= 0; i--) {
    // outside this organism's wall: a moat in whatever lies under it, then its steep wall
    const d = _ds[i], m = 1 - d / MOAT;
    h -= Math.min(0.10, Math.max(0, h - 0.2)) * m * m;
    if (d < EDGE) { const c = 1 - smoothstep(0, EDGE, d); h += (BODY - h) * c; }
  }
  return h;
};
const _ds = new Float64Array(32), _hs = new Float64Array(32);
