/**
 * Mycelial Web (v2, 2026-12-26) -- Fred: the old Mycelial Web read as swirly flow lines, not a
 * web. His references (microscopy of retinal vessels and glial networks) show a vessel tree -- thick vessels that
 * branch into thinner and thinner ones -- ending in a closed-loop capillary mesh, with or without star-shaped cells,
 * and small dots in the gaps.
 * Graduated 2026-12-28 from the Filter Lab proto tools/filter-lab/protos/mycelium-v2.js (branch origin/filter-mycelium-v2, d6ad2bc7): the code below is that
 * proto's, so the app gives the heights Fred approved in the lab (tests/noise-rework-pins.test.js). Changed on the way in:
 * id / label, and the symmetry reads -- the proto predates Texture Symmetry (core/fold.js): the filter now reads the
 * TEXTURE's fold (textureSymmetryOf), which is the shape's own on every board that leaves Texture Symmetry at 'Same as shape',
 * and its "Web Follows Symmetry" 0 / 1 slider is the declared symmetry-free checkbox row (tweaks-ui.js 'symmetryFree':
 * 'webFree', on = the proto's default, the fine web is not mirrored).
 * Owner override 2026-12-26: a reworked filter replaces its code in place with no old-look pin; the old tweak keys a saved
 * board may still carry (tendrilStrength, branchStrength, nodeStrength) are not read.
 * Hub Rim defaults to 0 = the plateau (Fred's pick).
 * Full screen (owner rule): every layer is an endless pattern, so the board is covered edge to edge; the radial layout
 * has one hub at the board centre whose vessels run out to every edge, with the finer orders and the web all around.
 *
 * Height map (highest -> lowest): thick tubes > finer vessels > star knots > filaments (the capillary loops) > dots >
 * the floor (0).
 *
 * Layers:
 *   1. Web     -- a jittered cell grid, one site per cell, joined to its neighbours by bowed, wiggling filaments
 *                 (`webAt`): closed polygonal loops. Star Cells adds the star character: knots at the sites, long arms
 *                 to sites 2 cells away and loose ends that sink into the floor -- and opens the web (fewer, larger
 *                 cells), so one slider goes from the dense vessel net (0) to the open star web (1). Every cell keeps the list of ALL the
 *                 filaments and knots that can reach it (built once per cell), so nothing is clipped at a cell edge
 *                 (checked against a brute-force 13 x 13 cell search: bit-identical).
 *   2. Tubes   -- the thick order. Tube Layout 0: long meandering lines (`meanderTubes`): one thick family and two
 *                 thinner families that cross it; a thinner tube runs between two thick tubes or stops at one (a
 *                 branch). Tube Layout 1: tubes radiating from one hub at the board centre (`radialTubes`), the web
 *                 combed radially around the hub. The hub is a CELL CLUSTER (`hubCells`, Hub Detail): a clump of
 *                 irregular domed cells, like a cell body under a microscope -- small and dense at the middle, larger
 *                 at the edge, some pitted, their walls noisy, the outline lobed (the outer cells). The cluster
 *                 stands on a raised base that falls to the web in one soft flank, as wide as the figure is high
 *                 (an even slope all around): no ridge, lip or crease along the outline (Hub Rim, off by default,
 *                 adds a domed, uneven ring there); the vessels run up the flank and blend into it. No ring, no rotational symmetry (Hub Detail 0 = a plain dome under the web).
 *                 Fine fibres run along the thick tubes; the web runs over them.
 *   3. Vessels -- the finer orders of the tree, all over the board in both layouts (`vesselAt`): the web's own net at
 *                 two coarser sizes, read as tubes (medium, then fine; Fine Vessels sets how many of the fine ones).
 *                 The fine net has twice the medium net's cells and every second fine site IS a medium site, so
 *                 fine vessels sprout from the medium vessels' junctions (elsewhere the orders still cross).
 *   4. Dots    -- one small low bump per fine cell (inside its own cell: nothing to clip).
 *
 * Symmetry: the tubes and the vessels are laid in the FOLDED coordinates (they mirror, the hub sits on the mirror
 * line); the web, the dots and the hub's cells are laid on the UNFOLDED board (noiseRefs.rawU / rawV + the same pan / zoom as
 * terrain.js foldUV), so the fine web is not mirrored -- unless Web Follows Symmetry is on. (The Mars v2 `marsFissures`
 * precedent.)
 *
 * Carving: all widths are in world units (board heights at Scale 3.7), not cell units: at 40 samples / in on the
 * default 4 x 6 board a filament's ridge is >= 2 samples wide at half height whatever the Cell Density, and no tube,
 * comb ridge or dot is narrower.
 *
 * No jumps: the height is continuous everywhere (probed on a grid 4 to 8 x finer than the carving grid: a step that
 * does not shrink with the grid spacing is a jump). A filament or a vessel is cut where its PROFILE ends, a joined end
 * gets a round cap, a ray ends at the hub in a round cap, and the dots fade (not switch) under the hub.
 */
import { textureSymmetryOf, symmetryFree, unfoldedUV } from '../fold.js';

export const id = 'mycelium';
export const label = 'Mycelial Web';
export const cMultiplier = 2.4;
// MEASURED in the lab (lab-core evaluate, 2026-12-26): default tweaks, both layouts, seeds 1-8 + 42 x 4x6 / 7x9 / 9x12
// boards: p0.5 = 0 on every board (the floor), p99.5 0.65 .. 0.72 (mean 0.69)
export const nominalRange = [0.0, 0.69];

export const tweaks = [
  { key: 'cellDensity',     label: 'Cell Density',      default: 1.0,  min: 0.3, max: 1.4, step: 0.05, desc: 'How fine the web is (more = smaller loops, more cells)' },
  { key: 'filamentCount',   label: 'Filament Count',    default: 10,   min: 2,   max: 12,  step: 0.5,  desc: 'Filaments per web cell (average): more = more closed loops' },
  { key: 'filamentWaviness', label: 'Filament Waviness', default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'How much the filaments bow and wiggle (0 = straight)' },
  { key: 'tubeAmount',      label: 'Tube Amount',       default: 1.0,  min: 0.0, max: 2.0, step: 0.05, desc: 'Thick tubes through the web (0 = web only)' },
  // a 0 / 1 switch (the filter tweaks are sliders today)
  { key: 'tubeLayout',      label: 'Tube Layout',       default: 1,    min: 0,   max: 1,   step: 1,    desc: '0 = long meandering vessels that branch and cross; 1 = vessels radiating from one hub at the board centre, out to every edge' },
  { key: 'hubDetail',       label: 'Hub Detail',        default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'The central hub as an irregular cluster of domed and pitted cells (0 = a plain dome). Tube Layout 1 only' },
  { key: 'hubRim',          label: 'Hub Rim',           default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'The hub\'s outline: 0 = no rim (the cells rise from the web in one soft flank), 1 = a domed, uneven ring around the cells. Tube Layout 1 only' },
  { key: 'hubSize',         label: 'Hub Size',          default: 1.0,  min: 0.7, max: 1.6, step: 0.05, desc: 'Size of the central hub. Tube Layout 1 only' },
  { key: 'tubeWidth',       label: 'Tube Width',        default: 1.0,  min: 0.5, max: 2.0, step: 0.05, desc: 'Width of the thick tubes' },
  { key: 'fineVessels',     label: 'Fine Vessels',      default: 1.0,  min: 0.0, max: 1.5, step: 0.05, desc: 'The thin vessels branching between the thick tubes (0 = none)' },
  { key: 'tubeFibres',      label: 'Tube Fibres',       default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine fibres along the tubes' },
  { key: 'starCells',       label: 'Star Cells',        default: 0.0,  min: 0.0, max: 1.5, step: 0.05, desc: '0 = a dense net of closed capillary loops, no star cells; 1 = an open web of star cells (knots with long arms and loose ends)' },
  { key: 'dots',            label: 'Dots',              default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Small low dots in the gaps of the web' },
  // a symmetry-free feature (core/noise/tweaks-ui.js: a checkbox, shown while the texture is mirrored)
  { type: 'symmetryFree', key: 'webFree', label: 'Web ignores symmetry', default: true, desc: 'On: only the tubes and the hub mirror, the fine web does not. Off: the web is mirrored too' },
];

// ── hashing (a copy of craterField.js's, so placement is seeded the same way) ─────────────────────────────────────────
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

// ── world sizes (world unit = one board height at Scale 3.7; 240 samples at 40 / in on the default 6 in board) ────────
const CELLS_PER_UNIT = 14.4;    // star cells per world unit at Cell Density 1
const FIL_W = 0.0062;          // a filament's width parameter; its ridge reaches FIL_REACH * width from its centre line
const FIL_REACH = 1.7;         //   -> width at half height = 1.84 * FIL_W * (0.8 at mid-length) = 0.0091 = 2.2 samples
const FIL_H = 0.30, KNOT_H = 0.42, DOT_H = 0.085, TUBE_H = 0.60, COMB_H = 0.36;
const WRAP = 0.5, HUB_WEB = 0.7; // how much of the web's height shows on a tube, and on the hub (of that)
const PATCHINESS = 0.5;         // how unevenly the filaments are spread (0 = even)
const TUBE_W = 0.034;          // a thick tube's half width at Tube Width 1
// the vessel tree's finer orders: cells per world unit, filaments per site, half width, height (of TUBE_H)
const V2_FREQ = 3.2, V2_COUNT = 1.7, V2_W = 0.0135, V2_H = 0.85;
const V3_FREQ = 6.4, V3_COUNT = 5.2, V3_W = 0.0085, V3_H = 0.7;
const HUB_R = 0.10;             // the hub's radius at Hub Size 1, Tube Width 1 (19 samples)
const HUB_CELL_MIN = 0.0150, HUB_CELL_MAX = 0.0290; // the hub's cells: radius at the middle (3.6 samples) and at the edge (7 samples)
const TUBE_MIN_W = 0.0054;     // no tube under 2 samples wide at half height (thin tubes at a small Tube Width)
const FIBRE_PERIOD = 0.0185;   // tube fibres: one every 4.4 samples
const DOT_CELL = 0.03, DOT_R = 0.0075; // dots: one per 7-sample cell, 3.6 samples across

// the filaments a site can start: (dx, dy) to the other site, and how likely (short ones more than long ones)
const OFFS = [[1, 0, 1.3], [0, 1, 1.3], [1, 1, 1.1], [1, -1, 1.1], [2, 1, 0.6], [1, 2, 0.6], [2, -1, 0.6], [1, -2, 0.6], [2, 0, 0.4], [0, 2, 0.4]];
const OFF_WEIGHT = 16;         // sum of the weights, both directions: a site's mean filament count = p * OFF_WEIGHT
const EDGE_STRIDE = 14;

function siteX(fp, cx, cy) { return cx + 0.15 + 0.7 * cellHash(fp, cx, cy, 11); }
function siteY(fp, cx, cy) { return cy + 0.15 + 0.7 * cellHash(fp, cx, cy, 12); }

/**
 * The filament from the site of cell (cx, cy) along OFFS[oi], or null (none there). All in cell units.
 * `w` = { fp, p (base probability per unit weight), wav (waviness 0..1), wcell (FIL_W in cells), noise (patches) }.
 * Fills `e` (an array) with EDGE_STRIDE numbers at `at`: ax, ay, ux, uy, len, bow, wig, n2pi, t0, t1, amp, wmul, stub,
 * band (the half width of the band it stays in around its chord).
 */
function laySX(w, cx, cy) { return w.parentFp !== null && !(cx & 1) && !(cy & 1) ? 2 * siteX(w.parentFp, cx >> 1, cy >> 1) : siteX(w.fp, cx, cy); }
function laySY(w, cx, cy) { return w.parentFp !== null && !(cx & 1) && !(cy & 1) ? 2 * siteY(w.parentFp, cx >> 1, cy >> 1) : siteY(w.fp, cx, cy); }
function edgeInto(w, cx, cy, oi, e, at) {
  const o = OFFS[oi], fp = w.fp;
  const bx = cx + o[0], by = cy + o[1];
  // (a layer with a parent -- the fine vessels under the medium ones, at twice their cells -- puts every second site ON
  // the parent's site, so its vessels sprout from the parent's junctions)
  const ax = laySX(w, cx, cy), ay = laySY(w, cx, cy);
  const ex = laySX(w, bx, by) - ax, ey = laySY(w, bx, by) - ay;
  // patches: the web is denser in places and sparser in others (a slow noise read at the filament's middle)
  const patch = 1 + w.patch * w.noise.noise2((ax + ex * 0.5) * 0.21 + 40.5, (ay + ey * 0.5) * 0.21 + 12.25);
  const salt = 100 + oi * 10;
  // (long filaments -- a star's arms past its neighbours -- and stubs come with the star cells: none at Star Cells 0)
  if (cellHash(fp, cx, cy, salt) >= w.p * o[2] * patch * (oi >= 4 ? w.star : 1)) return false;
  const len = Math.sqrt(ex * ex + ey * ey);
  if (len < 0.25) return false;
  const kind = cellHash(fp, cx, cy, salt + 5);
  let t0 = 0, t1 = 1, stub = 0;
  if (kind < 0.13 * w.star) { t1 = 0.45 + 0.35 * cellHash(fp, cx, cy, salt + 6); stub = 1; }         // a stub from this site
  else if (kind < 0.26 * w.star) { t0 = 0.55 - 0.35 * cellHash(fp, cx, cy, salt + 6); stub = -1; }   // a stub from the other site
  e[at] = ax; e[at + 1] = ay; e[at + 2] = ex / len; e[at + 3] = ey / len; e[at + 4] = len;
  e[at + 5] = (cellHash(fp, cx, cy, salt + 1) - 0.5) * 0.5 * len * w.wav;                    // bow
  e[at + 6] = (0.03 + 0.05 * cellHash(fp, cx, cy, salt + 2)) * len * w.wav;                  // wiggle
  e[at + 7] = 2 * Math.PI * (cellHash(fp, cx, cy, salt + 3) < 0.5 ? 1 : 2) * (cellHash(fp, cx, cy, salt + 7) < 0.5 ? 1 : -1);
  e[at + 8] = t0; e[at + 9] = t1;
  e[at + 10] = 0.62 + 0.38 * cellHash(fp, cx, cy, salt + 4);                                 // height
  e[at + 11] = 0.95 + 0.17 * cellHash(fp, cx, cy, salt + 8);                                 // width (0.95: 2.1 samples at mid-length)
  e[at + 12] = stub;
  e[at + 13] = Math.abs(e[at + 5]) + e[at + 6] + FIL_REACH * w.wcell * e[at + 11] * 1.3;   // its band's half width (bow + wiggle + ridge)
  return true;
}

/** The filaments that START at the site of cell (cx, cy): { e (EDGE_STRIDE numbers each), oi (their OFFS index) }, memoised. */
const _tmp = new Float64Array(EDGE_STRIDE);
function originEdges(w, cx, cy) {
  const _org = w.org;
  const key = (cx + 32768) * 65536 + (cy + 32768);
  let o = _org.get(key);
  if (o) return o;
  const e = [], ois = [];
  for (let oi = 0; oi < OFFS.length; oi++) {
    if (!edgeInto(w, cx, cy, oi, _tmp, 0)) continue;
    for (let k = 0; k < EDGE_STRIDE; k++) e.push(_tmp[k]);
    ois.push(oi);
  }
  o = { e, oi: ois };
  _org.set(key, o);
  return o;
}
/** How many filaments end at the site of cell (cx, cy) (a stub counts only at the site it starts from). */
function degreeOf(w, cx, cy) {
  let n = 0;
  const own = originEdges(w, cx, cy);
  for (let k = 0; k < own.oi.length; k++) if (own.e[k * EDGE_STRIDE + 12] >= 0) n++;
  for (let oi = 0; oi < OFFS.length; oi++) {
    const o = originEdges(w, cx - OFFS[oi][0], cy - OFFS[oi][1]);
    const k = o.oi.indexOf(oi);
    if (k >= 0 && o.e[k * EDGE_STRIDE + 12] <= 0) n++;
  }
  return n;
}

/**
 * A memo of "everything that can reach HALF-cell (hx, hy)" (a quarter of cell (ix, iy); the lists are about half as
 * long as a whole cell's): the filaments whose band (bow + wiggle + width) touches it and the knots of the 3 x 3 cells
 * around its cell. Pure cache (same inputs, same lists; no board state).
 */
function cellContent(w, hx, hy) {
  const _web = w;
  if (w.mapKey !== w.key || w.map.size > 120000) { w.mapKey = w.key; w.map.clear(); w.org.clear(); w.knotMap.clear(); w.last = null; }
  if (w.last !== null && w.lastIx === hx && w.lastIy === hy) return w.last;   // the grid is read in rows: mostly the same one again
  const ix = Math.floor(hx * 0.5), iy = Math.floor(hy * 0.5);
  const inRange = hx > -32000 && hx < 32000 && hy > -32000 && hy < 32000;
  const key = (hx + 32768) * 65536 + (hy + 32768);
  let c = inRange ? _web.map.get(key) : undefined;
  if (c) { w.last = c; w.lastIx = hx; w.lastIy = hy; return c; }
  const edges = [];
  // a filament starts at most 2 cells left of / 2 above or below its other end, and bows at most ~0.75 cell sideways
  // (a shared site sits up to 0.85 cell further right / down than a cell's own: one more column and row for such a layer)
  const more = w.parentFp !== null ? 1 : 0;
  for (let cy = iy - 3 - more; cy <= iy + 3; cy++) for (let cx = ix - 3 - more; cx <= ix + 1; cx++) {
    const oe = originEdges(w, cx, cy).e;
    for (let b = 0; b < oe.length; b += EDGE_STRIDE) {
      // the half-cell (a disc of radius 0.3536 around its centre covers it) against the filament's band around its chord
      const rx = (hx + 0.5) * 0.5 - oe[b], ry = (hy + 0.5) * 0.5 - oe[b + 1], len = oe[b + 4];
      const along = Math.min(len, Math.max(0, rx * oe[b + 2] + ry * oe[b + 3]));
      const px = rx - along * oe[b + 2], py = ry - along * oe[b + 3];
      const m = oe[b + 13] + 0.3536;
      if (px * px + py * py > m * m) continue;
      for (let k = 0; k < EDGE_STRIDE; k++) edges.push(oe[b + k]);
    }
  }
  const kkey = (ix + 32768) * 65536 + (iy + 32768);
  let knots = w.knotMap.get(kkey);
  if (!knots) {
  knots = [];
  if (!w.vessel && w.star > 0) for (let cy = iy - 1; cy <= iy + 1; cy++) for (let cx = ix - 1; cx <= ix + 1; cx++) {
    const deg = degreeOf(w, cx, cy);
    if (deg < 2) continue;                                   // a lone end is no star
    const r = Math.max(2.0 * w.wcell, (0.012 + 0.0011 * Math.min(deg, 9)) * w.freq) * (0.85 + 0.3 * cellHash(w.fp, cx, cy, 13));
    knots.push(siteX(w.fp, cx, cy), siteY(w.fp, cx, cy), r, (0.75 + 0.25 * Math.min(1, deg / 6)) * Math.min(1, w.star * 2));
  }
  knots = Float64Array.from(knots);
  w.knotMap.set(kkey, knots);
  }
  c = { edges: Float64Array.from(edges), knots };
  if (inRange) _web.map.set(key, c);
  w.last = c; w.lastIx = hx; w.lastIy = hy;
  return c;
}

/** WEB: the height (0..~KNOT_H) of the filaments and knots at world (X, Y). */
export function webAt(w, X, Y) {
  const x = X * w.freq, y = Y * w.freq;
  const c = cellContent(w, Math.floor(x * 2), Math.floor(y * 2));
  const E = c.edges, wcell = w.wcell, capMax = FIL_REACH * wcell * 1.24;   // (no cap reaches further past its end)
  let best = 0;
  for (let k = 0; k < E.length; k += EDGE_STRIDE) {
    const rx = x - E[k], ry = y - E[k + 1], ux = E[k + 2], uy = E[k + 3], len = E[k + 4];
    const s = rx * uy - ry * ux, band = E[k + 13];
    if (s > band || s < -band) continue;
    const t = (rx * ux + ry * uy) / len;
    const t0 = E[k + 8], t1 = E[k + 9];
    const stub = E[k + 12];
    if (t <= t0 || t >= t1) {
      // past a joined end: a round cap with the filament's own profile (a square-cut end is a cliff wherever no other
      // filament or knot covers it); past a stub's free end: nothing (it has sunk into the floor)
      if ((t <= t0 ? stub < 0 || -t * len > capMax : stub > 0 || (t - 1) * len > capMax)) continue;
      const ex = t <= t0 ? rx : rx - ux * len, ey = t <= t0 ? ry : ry - uy * len;
      const Rc = FIL_REACH * wcell * E[k + 11] * 1.1, qc = 1 - (ex * ex + ey * ey) / (Rc * Rc);
      if (qc <= 0) continue;
      const hc = qc * qc * E[k + 10];
      if (hc > best) best = hc;
      continue;
    }
    const bow = E[k + 5], wig = E[k + 6], n2pi = E[k + 7];
    let wd = wcell * E[k + 11] * (0.8 + 0.3 * (2 * t - 1) * (2 * t - 1));   // a little flared at its ends, thin at mid-length
    // a stub sinks into the floor at its free end (its height fades; its width stays carvable, never a needle)
    let fade = 1;
    if (stub !== 0) { fade = stub > 0 ? smoothstep(t1, t1 - 0.35, t) : smoothstep(t0, t0 + 0.35, t); wd *= 0.75 + 0.25 * fade; }
    const R = FIL_REACH * wd;
    if (Math.abs(s) > Math.abs(bow) + wig + R) continue;
    const a = n2pi * t;
    const dv = s - (4 * bow * t * (1 - t) + wig * Math.sin(a));
    if (dv > 2 * R || dv < -2 * R) continue;
    const slope = (4 * bow * (1 - 2 * t) + wig * n2pi * Math.cos(a)) / len;
    // (the slant's share fades out at a joined end, so the filament meets its round cap level)
    const ends = (stub < 0 ? 1 : smoothstep(0, 0.12, t)) * (stub > 0 ? 1 : smoothstep(1, 0.88, t));
    const d2 = dv * dv / (1 + slope * slope * ends);
    const q = 1 - d2 / (R * R);
    if (q <= 0) continue;
    const h = q * q * E[k + 10] * fade;
    if (h > best) best = h;
  }
  let hw = best * FIL_H;
  const K = c.knots;
  for (let k = 0; k < K.length; k += 4) {
    const dx = x - K[k], dy = y - K[k + 1], r = K[k + 2];
    const q = 1 - (dx * dx + dy * dy) / (r * r);
    if (q <= 0) continue;
    const h = KNOT_H * K[k + 3] * q * (2 - q) * 0.5 + KNOT_H * K[k + 3] * q * 0.5;
    if (h > hw) hw = h;
  }
  return hw;
}

/**
 * VESSELS: one order of the vessel tree -- the same net as the web's (sites joined by bowed, wiggling curves; some end
 * as a tapering twig), read as tubes of half width L.wcell (cells) with the tubes' cross-section. 0..1.
 */
function vesselAt(L, X, Y, fibres) {
  const x = X * L.freq, y = Y * L.freq;
  const E = cellContent(L, Math.floor(x * 2), Math.floor(y * 2)).edges, inv = 1 / L.freq, minW = TUBE_MIN_W * L.freq, capMax = Math.max(minW, L.wcell * 1.13);
  let best = 0;
  for (let k = 0; k < E.length; k += EDGE_STRIDE) {
    const rx = x - E[k], ry = y - E[k + 1], ux = E[k + 2], uy = E[k + 3], len = E[k + 4];
    const s = rx * uy - ry * ux, band = E[k + 13];
    if (s > band || s < -band) continue;
    const t = (rx * ux + ry * uy) / len;
    const t0 = E[k + 8], t1 = E[k + 9];
    const bow = E[k + 5], wig = E[k + 6], n2pi = E[k + 7], stub = E[k + 12];
    let wd = L.wcell * E[k + 11], fade = 1;
    if (t <= t0 || t >= t1) {
      // past a joined end: a round cap (vessels have no knot to hide a square-cut end); past a twig's free end: nothing
      if ((t <= t0 ? stub < 0 || -t * len > capMax : stub > 0 || (t - 1) * len > capMax)) continue;
      const ex = t <= t0 ? rx : rx - ux * len, ey = t <= t0 ? ry : ry - uy * len;
      const dc = Math.sqrt(ex * ex + ey * ey), wc = Math.max(minW, wd);
      if (dc >= wc) continue;
      const hc = tubeProfile(dc * inv, wc * inv, 0, 0, 0) * (0.8 + 0.2 * E[k + 10]);
      if (hc > best) best = hc;
      continue;
    }
    if (stub !== 0) { fade = stub > 0 ? smoothstep(t1, t1 - 0.4, t) : smoothstep(t0, t0 + 0.4, t); wd *= 0.6 + 0.4 * fade; }
    const a = n2pi * t;
    const dv = s - (4 * bow * t * (1 - t) + wig * Math.sin(a));
    // (the tube is cut where its PROFILE ends, not at |dv| = its half width: on a slanted stretch the profile is still
    // high there -- a cliff. The slant's share fades out at a joined end, so the tube meets its round cap level.)
    const we = Math.max(minW, wd);
    if (dv > 2.4 * we || dv < -2.4 * we) continue;
    const slope = (4 * bow * (1 - 2 * t) + wig * n2pi * Math.cos(a)) / len;
    const ends = (stub < 0 ? 1 : smoothstep(0, 0.12, t)) * (stub > 0 ? 1 : smoothstep(1, 0.88, t));
    const h = tubeProfile(Math.abs(dv) / Math.sqrt(1 + slope * slope * ends) * inv, we * inv, dv * inv, fibres * ends, 0) * (0.8 + 0.2 * E[k + 10]) * fade;   // (no fibres at a joined end: its cap has none)
    if (h > best) best = h;
  }
  return best;
}

/** DOTS: one small low bump in most fine cells, wholly inside its own cell. */
function dotsAt(fp, X, Y) {
  const x = X / DOT_CELL, y = Y / DOT_CELL;
  const ix = Math.floor(x), iy = Math.floor(y);
  const pr = cellHash(fp, ix, iy, 901);
  if (pr > 0.62) return 0;
  const r = (DOT_R / DOT_CELL) * (0.8 + 0.25 * cellHash(fp, ix, iy, 904));
  const dx = x - (ix + r + (1 - 2 * r) * cellHash(fp, ix, iy, 902)), dy = y - (iy + r + (1 - 2 * r) * cellHash(fp, ix, iy, 903));
  const q = 1 - (dx * dx + dy * dy) / (r * r);
  return q > 0 ? q * (2 - q) * (0.6 + 0.4 * pr / 0.62) : 0;
}

/** A tube's cross-section: 0..1 rounded ridge of half width w at distance d, grooved by the fibres at offset s.
 *  (A tube under ~5 samples wide carries no fibres: they would be finer than the cutter.) */
let _crest = 0.6;   // the tubes' crest: 0.6 = full (a broad top); lower = rounder (near the hub's cell cluster: no flat-topped strand)
function tubeProfile(d, w, s, fibres, wobble) {
  const z = d / w;
  if (z >= 1) return 0;
  const q = (1 - z * z) * (1 + _crest * z * z);   // rounded top, a finite slope at the foot (a vertical foot stair-steps on the grid)
  if (fibres <= 0 || w <= FIBRE_PERIOD * 0.6) return q;
  const g = 0.5 - 0.5 * Math.cos((s + wobble) * (2 * Math.PI / FIBRE_PERIOD));
  return q * (1 - 0.3 * fibres * g * smoothstep(0.95, 0.6, z) * smoothstep(FIBRE_PERIOD * 0.6, FIBRE_PERIOD * 1.3, w));
}

/**
 * RADIAL TUBES: about 8 * amount tubes from a hub at (0, 0), each gently bending, some thin; the hub a dome.
 * (PX, PY) = folded, centred world coordinates. `open` = no fold (angles spread at a random phase); under a fold the
 * tubes keep off the mirror lines. Returns the 0..1 tube height; `out.comb` = the radial comb (0..1) around the hub,
 * `out.hub` = the hub dome alone (0..1).
 */
const _rad = { fp: -1, n: 0, open: null, base: null, bend: null, wmul: null, hmul: null };
function radialTable(fp, n, open) {
  if (_rad.fp === fp && _rad.n === n && _rad.open === open) return _rad;
  const step = 2 * Math.PI / n;
  const phase = open ? cellHash(fp, 0, 0, 801) * step : step * 0.5;
  _rad.fp = fp; _rad.n = n; _rad.open = open;
  _rad.base = new Float64Array(n); _rad.bend = new Float64Array(n); _rad.wmul = new Float64Array(n); _rad.hmul = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    _rad.base[i] = phase + i * step + (cellHash(fp, i, 3, 802) - 0.5) * step * 0.42;
    _rad.bend[i] = (cellHash(fp, i, 3, 803) - 0.5) * 1.1;
    const thin = cellHash(fp, i, 3, 804) < 0.25;
    _rad.wmul[i] = thin ? 0.42 : 0.75 + 0.45 * cellHash(fp, i, 3, 805);
    _rad.hmul[i] = thin ? 0.8 : 1;
  }
  return _rad;
}
/**
 * The hub's CELLS: a fixed list of round cells for this seed and hub radius (dart throwing from the seed's hashes; a
 * list, not a grid, so nothing to clip). Small cells packed at the middle, larger ones toward a lobed outline (three
 * sine lobes at random phases: no symmetry). Each cell: x, y, radius, height, pit (0 = domed, > 0 = pitted).
 */
const HC = 5;
const HG = 12;   // the cells are also sorted into an HG x HG grid of buckets over the cluster (each lists the cells that reach it)
const _hc = { fp: -1, R: 0, n: 0, c: null, reach: 0, bucket: null };
function hubCellTable(fp, R) {
  if (_hc.fp === fp && _hc.R === R) return _hc;
  const max = 160, c = new Float64Array(max * HC);
  const p1 = cellHash(fp, 1, 7, 811) * 6.283, p2 = cellHash(fp, 2, 7, 811) * 6.283, p3 = cellHash(fp, 3, 7, 811) * 6.283;
  let n = 0, reach = 0;
  for (let a = 0; a < 900 && n < max; a++) {
    const th = cellHash(fp, a, 1, 812) * 6.283, edge = 1 + 0.17 * Math.sin(2 * th + p1) + 0.12 * Math.sin(3 * th + p2) + 0.08 * Math.sin(5 * th + p3);
    const u = Math.pow(cellHash(fp, a, 2, 812), 0.62) * edge;         // (denser toward the middle than an even spread)
    const x = R * u * Math.cos(th), y = R * u * Math.sin(th);
    const rad = (HUB_CELL_MIN + (HUB_CELL_MAX - HUB_CELL_MIN) * Math.min(1, u * u)) * (0.85 + 0.4 * cellHash(fp, a, 3, 812));
    let ok = true;
    for (let j = 0; j < n && ok; j++) { const dx = x - c[j * HC], dy = y - c[j * HC + 1], m = 0.6 * (rad + c[j * HC + 2]); ok = dx * dx + dy * dy > m * m; }
    if (!ok) continue;
    const o = n++ * HC;
    c[o] = x; c[o + 1] = y; c[o + 2] = rad;
    c[o + 3] = (0.72 + 0.28 * cellHash(fp, a, 4, 812)) * (1 - 0.22 * Math.min(1, u * u));   // lower toward the edge
    c[o + 4] = rad > 0.019 && cellHash(fp, a, 5, 812) < 0.36 ? 0.5 + 0.35 * cellHash(fp, a, 6, 812) : 0;   // a pit needs a 4.5-sample cell
    const far = Math.sqrt(x * x + y * y) + Math.max(rad * HUB_KERN, rad * HUB_CORE + HUB_FLANK);
    if (far > reach) reach = far;
  }
  const bucket = [], bw = 2 * reach / HG;
  for (let by = 0; by < HG; by++) for (let bx = 0; bx < HG; bx++) {
    const x0 = -reach + bx * bw, y0 = -reach + by * bw, list = [];
    for (let j = 0; j < n; j++) {
      const cx = c[j * HC], cy = c[j * HC + 1], rad = c[j * HC + 2];
      const dx = cx < x0 ? x0 - cx : cx > x0 + bw ? cx - x0 - bw : 0, dy = cy < y0 ? y0 - cy : cy > y0 + bw ? cy - y0 - bw : 0;
      const rr = Math.max(rad * HUB_KERN, rad * HUB_CORE + HUB_FLANK);   // (the cell's kernel, or its base's flank at its widest)
      if (dx * dx + dy * dy < rr * rr) list.push(j * HC);
    }
    bucket.push(Int32Array.from(list));
  }
  _hc.fp = fp; _hc.R = R; _hc.n = n; _hc.c = c; _hc.reach = reach; _hc.bucket = bucket;
  return _hc;
}
/**
 * The cell cluster's height (0..~1.3) at (x, y) from the hub's centre: the cells on a raised BASE, so the figure
 * stands above the web. Around every cell the base falls to the web in ONE smooth S-curve (the flank), which starts
 * under the dome (at HUB_CORE cell radii) and whose WIDTH follows the figure's height there (the base + the cell's own
 * height): a taller part gets a wider flank, so the slope is about the same all around. `stand` (0..1) = how much of
 * the base is there, `detail` = the cells' relief: the result is the hub's final 0..~1.2 height, not to be scaled.
 * A dome's own foot has no slope, so it grows out of the flank without a shelf, a lip or a crease -- no ridge along
 * the outline. A hole between cells INSIDE the cluster is filled to the base: there the cells lie all around (`ext`,
 * the length of the mean offset to the near cells, in cell radii, is ~0), at the outline they lie on one side (1).
 * `rim` (Hub Rim, 0 = none) puts a DOMED RING along the outline: a rounded ridge whose width follows the outer cells
 * and whose height is uneven (rimVar).
 * out.clear / out.root = where the web, the comb, the finer vessels / the thick tubes give way: only where the base
 * is already as high as they are, so no ditch is left along the outline.
 */
const HUB_KERN = 1.75, HUB_PLATEAU = 0.72, HUB_RELIEF = 0.5, HUB_DIP = 0.25, HUB_NECK = 0.5, HUB_GAP = 0.3, HUB_CREST = -0.5, HUB_APART = 0.45;
const HUB_CORE = 0.85, HUB_FLANK = 0.0235;  // the flank: from 0.85 cell radii outward, 5.6 samples wide under the tallest cells
function hubCells(T, x, y, out, rim, rimVar, detail, stand) {
  const c = T.c, g = HG / (2 * T.reach);
  const bx = Math.floor((x + T.reach) * g), by = Math.floor((y + T.reach) * g);
  out.clear = 0; out.root = 0; out.zmin = 9;
  if (bx < 0 || by < 0 || bx >= HG || by >= HG) return 0;   // (past every cell)
  const B = T.bucket[by * HG + bx], ik2 = 1 / (HUB_KERN * HUB_KERN), fw = HUB_FLANK / (HUB_PLATEAU + 0.5 * HUB_RELIEF);
  let h = 0, base = 0, W = 0, Vx = 0, Vy = 0, kmax = 0, zmin = 9;
  for (let i = 0; i < B.length; i++) {
    const o = B[i];
    const dx = x - c[o], dy = y - c[o + 1], rad = c[o + 2], d2 = dx * dx + dy * dy, z2 = d2 / (rad * rad);
    // the base under and around this cell: full to HUB_CORE radii, then its flank, as wide as the figure is high here
    const wi = fw * (HUB_PLATEAU + 0.5 * HUB_RELIEF * c[o + 3]), far = rad * HUB_CORE + wi;
    if (d2 < far * far) {
      const t = (far - Math.sqrt(d2)) / wi, bi = t >= 1 ? 1 : t * t * (3 - 2 * t);
      if (bi > base) base = bi;
    }
    if (z2 < zmin) { zmin = z2; out.cx = c[o]; out.cy = c[o + 1]; }
    const k = 1 - z2 * ik2;
    if (k <= 0) continue;
    const w = k * k / rad;                                   // (weight k^2, the offset in cell radii: smooth through a cell's centre)
    W += k * k; Vx += w * dx; Vy += w * dy;
    if (k > kmax) kmax = k;
    if (z2 >= 1) continue;
    const z8 = z2 * z2 * z2 * z2;
    let q = (1 - z2) * (1 + 0.6 * z2) * (1 - z8);            // a dome; flat at its foot (it grows out of the base without a crease)
    const pit = c[o + 4];
    if (pit > 0 && z2 < 0.36) { const e = 1 - z2 / 0.36; q -= pit * e * e; }   // a crater inside a raised wall
    q *= c[o + 3];
    if (q > h) h = q;
  }
  out.zmin = Math.sqrt(zmin);
  if (W > 0) {
    // (a hole inside the cluster counts as inside, fading in from the cells' far reach)
    const ext = Math.min(1, Math.sqrt(Vx * Vx + Vy * Vy) / W);
    const fill = smoothstep(0.85, 0.2, ext) * smoothstep(0.05, 0.4, kmax);
    if (fill > base) base = fill;
    out.ext = ext;
  } else out.ext = 1;
  out.clear = smoothstep(0.35, 0.95, base);
  out.root = out.clear;
  let v = stand * base * HUB_PLATEAU + detail * HUB_RELIEF * h * base;
  if (v > 0) out.inside = 1;
  if (rim > 0) {
    // the ring: from 1.62 cell radii to the outer cells' feet
    const m = 1 - zmin / 2.6244, e = (m - 0.31) / 0.31;
    if (m > 0 && e < 1) { const r = 1.25 * stand * (1 - e * e) * (1 - e * e) * rim * rimVar * smoothstep(0.4, 0.8, out.ext); if (r > v) { v = r; out.inside = 1; } }
  }
  return v;
}
/** The cluster at (HX, HY) from the hub's centre (0 outside its outline); its walls noisy: the sample strays ~1.5 samples. */
function hubClusterAt(noise, fp, hubR, HX, HY, rim, out, detail, stand) {
  const C = hubCellTable(fp, hubR);
  out.clear = 0; out.root = 0;
  if (HX * HX + HY * HY >= (C.reach + 0.008) * (C.reach + 0.008)) return 0;
  const jx = HX + 0.0055 * noise.noise2(HX * 46 + 3.7, HY * 46 + 11.3), jy = HY + 0.0055 * noise.noise2(HX * 46 + 27.1, HY * 46 + 5.9);
  const rimVar = rim > 0 ? 1.0 + 0.22 * noise.noise2(HX * 17 + 61.3, HY * 17 + 8.7) : 0;   // (the ring's height is uneven)
  return hubCells(C, jx, jy, out, rim, rimVar, detail, stand);
}
/** For the lab's probes: the cluster alone (0 past its flank) at world (HX, HY) from the hub's centre. */
export function hubClusterProbe(noiseFine, HX, HY, hubSize = 1, tubeWidth = 1, rim = 0, detail = 0.8) {
  const o = { clear: 0, root: 0, inside: 0, zmin: 9, cx: 0, cy: 0, ext: 1 };
  const v = hubClusterAt(noiseFine, seedFingerprint(noiseFine), HUB_R * hubSize * (0.75 + 0.25 * tubeWidth), HX, HY, rim, o, detail, smoothstep(0, 0.3, detail));
  // (the nearest cell: its distance in cell radii, its centre; ext: 1 = the cells lie on one side, the outer flank)
  hubClusterProbe.zmin = o.zmin; hubClusterProbe.cx = o.cx; hubClusterProbe.cy = o.cy; hubClusterProbe.ext = o.ext;
  return o.inside ? v : 0;
}
function radialTubes(noise, fp, PX, PY, amount, width, fibres, open, out, detail, hubSize, HX, HY, rim, foldX, foldY) {
  const r = Math.sqrt(PX * PX + PY * PY);
  const n = Math.max(1, Math.round(8 * amount));
  const T = radialTable(fp, n, open);
  const W = TUBE_W * width;
  const hubR = HUB_R * hubSize * (0.75 + 0.25 * width);
  const th = Math.atan2(PY, PX);
  let h = 0, clear = 0, root = 1;
  out.hub = 0;
  const standD = smoothstep(0, 0.3, detail);
  if (r < hubR) {
    // (the plain dome's steep edge is softened as the cells take over: under them it would show as a line)
    const u2 = r * r / (hubR * hubR), dome = Math.pow(1 - u2, 0.7) * (1 - standD * smoothstep(0.5, 1, u2));
    out.hub = dome * (1 - detail);
    h = dome * (1 - detail);
  }
  // Hub Detail: the cluster's BASE is there at its full height from Hub Detail 0.3 up (it fades in below), so the
  // figure stands above the tubes at every setting and its flank keeps one slope; the cells' relief grows with Hub Detail
  const stand = standD;
  if (detail > 0) {
    // the cell cluster, in the hub's own (unmirrored) coordinates; its walls noisy: the sample strays ~1.5 samples
    const v = hubClusterAt(noise, fp, hubR, HX, HY, rim, out, detail, stand);
    if (v > h) h = v;
    clear = stand * out.clear;                                // the web, the comb and the finer vessels stay out of the cluster
    root = 1 - stand * out.root;                              // the thick tubes run up its flank and blend into it
  }
  out.clear = clear;
  // around the cluster the thick tubes NARROW (a neck: they reach it as separate strands with the web between them,
  // not merged into a flat collar beside it) and run a little lower, as the finer vessels do: the figure stands above them
  const near = stand * smoothstep(hubR * 2.6, hubR * 1.2, r);
  const dip = 1 - HUB_DIP * near;
  out.dip = dip;
  // (no flaring root: from 4.5 hub radii in, a tube narrows steadily to HUB_NECK of its width, which it keeps from 2
  // radii in -- nowhere near the cluster is it wider than far from the hub. And no two tubes side by side as one band:
  // within 3 radii a tube takes at most HUB_GAP of the gap to its nearest neighbour, so the web's floor shows between.)
  const taper0 = 1 - 0.32 * smoothstep(0.05, 0.9, r), wig = 0.11 * smoothstep(0, 0.2, r);
  const taper = taper0 - stand * smoothstep(hubR * 4.5, hubR * 2, r) * (taper0 - HUB_NECK);
  const apart = stand * smoothstep(hubR * 3.6, hubR * 2.8, r);
  // near the cluster the tubes' and vessels' crests are round (a broad top there reads as a flat shelf beside the figure)
  _crest = 0.6 + (HUB_CREST - 0.6) * apart;
  fibres *= smoothstep(0.03, 0.065, r);   // (no fibres where the rays merge at the hub's middle: each ray's fibres would cut the next ray's)
  for (let i = 0; i < n; i++) {
    let da = th - T.base[i] - T.bend[i] * r;
    da -= 2 * Math.PI * Math.round(da / (2 * Math.PI));
    let wi = W * T.wmul[i] * taper;
    if (apart > 0) {
      // the gap to the nearer neighbour at this radius (the rays are listed in angle order; under a fold, also this
      // ray's own mirror image across each mirror line)
      const ai = T.base[i] + T.bend[i] * r, ip = i + 1 < n ? i + 1 : 0, im = i > 0 ? i - 1 : n - 1;
      // (and two tubes that run close together there are pushed apart to HUB_APART radians: side by side, with the
      // web between them, they read as one flat band)
      let gap = 2 * Math.PI, push = 0;
      if (n > 1) {
        let g = T.base[ip] + T.bend[ip] * r - ai; g -= 2 * Math.PI * Math.floor(g / (2 * Math.PI)); if (g < gap) gap = g;
        if (g < HUB_APART) push -= HUB_APART - g;
        g = ai - T.base[im] - T.bend[im] * r; g -= 2 * Math.PI * Math.floor(g / (2 * Math.PI)); if (g < gap) gap = g;
        if (g < HUB_APART) push += HUB_APART - g;
      }
      if (!open) {
        if (foldX) { let g = ai - Math.PI / 2; g -= Math.PI * Math.round(g / Math.PI); const ag = g < 0 ? -2 * g : 2 * g; if (ag < gap) gap = ag; if (ag < HUB_APART) push += (HUB_APART - ag) * g / (0.5 * ag + 0.03); }
        if (foldY) { let g = ai; g -= Math.PI * Math.round(g / Math.PI); const ag = g < 0 ? -2 * g : 2 * g; if (ag < gap) gap = ag; if (ag < HUB_APART) push += (HUB_APART - ag) * g / (0.5 * ag + 0.03); }
      }
      da -= 0.5 * apart * push;
      const lim = HUB_GAP * r * gap;
      if (wi > lim) wi -= apart * (wi - lim);
    }
    if (wi < TUBE_MIN_W) wi = TUBE_MIN_W;
    // out of this tube's reach whatever its wiggle (wig radians): skip before the noise
    const ada = da < 0 ? -da : da;
    // (sin x >= 0.775 x up to 1.2 rad; past it the tube's ray is at least 0.93 r away. No cut by angle alone: at the
    // hub's middle every ray is in reach, and a ray ends there in a round cap -- behind its start the distance is r)
    if (Math.min(ada - wig, 1.2) * r * 0.775 > wi) continue;
    da -= wig * noise.noise2(r * 3.2 + i * 7.31, i * 3.7 + 0.5);
    const s = Math.cos(da) > 0 ? r * Math.sin(da) : (da > 0 ? r : -r);
    if (s > wi || s < -wi) continue;
    const p = tubeProfile(Math.abs(s), wi, s, fibres, 0.006 * noise.noise2(r * 14 + i * 5.1, i * 2.3)) * T.hmul[i] * root * dip;
    if (p > h) h = p;
  }
  // the web combed radially around the hub: thin radial ridges, splitting in two further out (never under 2 samples wide)
  let comb = 0;
  const reach = 0.42 + 0.08 * amount;
  if (r > hubR * 0.7 && r < reach) {
    // (with the cell cluster the comb starts further out: a comb ridge beside a tube at the figure's foot reads as one band)
    const fade = smoothstep(hubR * (0.7 + 0.9 * stand), hubR * (1.25 + 1.35 * stand), r) * smoothstep(reach, reach * 0.5, r);
    const ca = PX / r, sa = PY / r;
    const wob = 2.4 * noise.noise2(ca * 2.2 + r * 7.0 + 3.3, sa * 2.2 + 9.1) + 0.7 * noise.noise2(ca * 5.5 + 1.7, sa * 5.5 + r * 15.0);
    // in tufts, not an even fan: some directions are combed, some are left to the web
    const tuft = 0.55 + 0.45 * smoothstep(-0.25, 0.2, noise.noise2(ca * 3.1 + 17.5 + r * 2.0, sa * 3.1 + 5.5));
    let c = 0;
    for (let b = 0; b < 3; b++) {
      const M = COMB_M[b], m = smoothstep(COMB_LO[b] * 0.85, COMB_LO[b] * 1.1, r) * smoothstep(COMB_HI[b] * 1.15, COMB_HI[b] * 0.9, r);
      if (m <= 0) continue;
      const a = M * th + wob * (M / 12), ca2 = Math.cos(a);
      if (ca2 <= 0.45) continue;
      let v = smoothstep(0.45, 0.95, ca2);
      if (apart > 0) {
        // (near the cluster a comb ridge is round-topped too, and slimmer: a parabola a quarter of the spacing wide,
        // not the flat-topped step)
        const ph = (a - 2 * Math.PI * Math.round(a / (2 * Math.PI))) / 0.8;
        v += apart * ((ph < 1 && ph > -1 ? 1 - ph * ph : 0) - v);
      }
      v *= m;
      if (v > c) c = v;
    }
    comb = fade * c * tuft * (1 - clear);
  }
  out.comb = comb;
  return h;
}
// each band starts where its ridges are 2 samples wide (a ridge = a quarter of the spacing 2 pi r / M)
const COMB_M = [12, 24, 48], COMB_LO = [0.068, 0.135, 0.27], COMB_HI = [0.15, 0.3, 1];

/**
 * MEANDERING TUBES: an endless pattern in world coordinates. Family A: thick lines, one direction, a wide period, each
 * meandering. Families B and C: thin lines across A; a thin line exists only in some of the gaps between two thick lines,
 * so it runs from one thick tube to the next (or on, across it) and ends ON a thick tube: a branch.
 * Every family reads the 3 lines around the sample, and a line strays under 1 period from its place (jitter + meander
 * + half width), so no tube is cut off at a period boundary.
 */
function meanderLine(noise, c, t, line, fam, amp, f) {
  const o = line * 31.7 + fam * 113.3;
  return c + amp * noise.noise2(t * f + o, line * 5.3 + fam * 17.9 + 0.37) + amp * 0.35 * noise.noise2(t * f * 2.7 + o + 50.5, line * 3.1 + 7.7);
}
const _mea = { fp: -1, fx: null, fy: null, nx: new Float64Array(3), ny: new Float64Array(3), ox: 0, oy: 0 };
function meanderTable(fp, fx, fy) {
  if (_mea.fp === fp && _mea.fx === fx && _mea.fy === fy) return _mea;
  _mea.fp = fp; _mea.fx = fx; _mea.fy = fy;
  // family A (angA = the direction ACROSS its lines). Under a fold the lines run across the mirror line (within 25 deg
  // of square to it; both folds: near the diagonal), so a tube crosses it as an X or an arch, never along it as a lens
  const hA = cellHash(fp, 1, 7, 811);
  const angA = fx && fy ? Math.PI * 0.25 + (hA - 0.5) * 0.5 : fx ? Math.PI * 0.5 + (hA - 0.5) * 0.87 : fy ? (hA - 0.5) * 0.87 : hA * Math.PI;
  _mea.nx[0] = Math.cos(angA); _mea.ny[0] = Math.sin(angA);
  for (let fam = 1; fam <= 2; fam++) {
    const ang = angA + (fam === 1 ? 1 : -1) * (fx || fy ? 0.6 + 0.35 * cellHash(fp, fam, 7, 816) : 0.75 + 0.6 * cellHash(fp, fam, 7, 816));
    _mea.nx[fam] = Math.cos(ang); _mea.ny[fam] = Math.sin(ang);
  }
  _mea.ox = cellHash(fp, 2, 7, 812) * 20; _mea.oy = cellHash(fp, 3, 7, 813) * 20;
  return _mea;
}
function meanderTubes(noise, fp, PX, PY, amount, width, fibres, fx, fy) {
  const W = TUBE_W * width, E = 0.004;
  const T = meanderTable(fp, fx, fy);
  const x = PX + T.ox, y = PY + T.oy;
  const crowd = 1 / Math.sqrt(Math.max(0.05, amount));
  // family A
  const perA = 0.62 * crowd;
  const nxA = T.nx[0], nyA = T.ny[0];
  const vA = x * nxA + y * nyA, tA = -x * nyA + y * nxA;
  const ampA = Math.min(0.2, 0.3 * perA), F_A = 1.7;
  const ic = Math.floor(vA / perA);
  let h = 0, gap = ic - 2;
  for (let i = ic - 1; i <= ic + 1; i++) {
    const c = (i + 0.5 + 0.34 * (cellHash(fp, i, 0, 814) - 0.5)) * perA;
    // clear of this line whatever its meander (|meander| <= 1.35 ampA) and width: only which side counts
    const off = vA - c, far = ampA * 1.36 + W * 2.2;
    if (off > far) { gap++; continue; }
    if (off < -far) continue;
    const m = meanderLine(noise, c, tA, i, 0, ampA, F_A);
    const s = vA - m;
    if (s > 0) gap++;
    if (s > W * 2.2 || s < -W * 2.2) continue;
    const wi = W * (0.8 + 0.4 * cellHash(fp, i, 0, 815)) * (1 + 0.18 * noise.noise2(tA * 2.3 + i * 9.9, 4.4));
    if (s > wi * 1.5 || s < -wi * 1.5) continue;
    const slope = (meanderLine(noise, c, tA + E, i, 0, ampA, F_A) - m) / E;
    const d = Math.abs(s) / Math.sqrt(1 + slope * slope);
    const p = tubeProfile(d, wi, s, fibres, 0.006 * noise.noise2(tA * 14 + i * 5.1, 2.3));
    if (p > h) h = p;
  }
  // families B and C
  const keep = 0.5 + 0.2 * Math.min(1.5, amount);
  for (let fam = 1; fam <= 2; fam++) {
    const nx = T.nx[fam], ny = T.ny[fam];
    const per = (fam === 1 ? 0.3 : 0.37) * crowd;
    const amp = Math.min(0.075, 0.24 * per), f = 2.4;
    const v = x * nx + y * ny, t = -x * ny + y * nx;
    const jc = Math.floor(v / per);
    for (let j = jc - 1; j <= jc + 1; j++) {
      const c = (j + 0.5 + 0.3 * (cellHash(fp, j, fam, 818) - 0.5)) * per;
      const off = v - c;
      if (off > amp * 1.4 + W * 0.75 || off < -(amp * 1.4 + W * 0.75)) continue;
      if (cellHash(fp, j * 7 + fam, gap, 817) >= keep) continue;
      const thin = cellHash(fp, j, fam, 819);
      const m = meanderLine(noise, c, t, j, fam, amp, f);
      const s = v - m;
      if (s > W * 0.75 || s < -W * 0.75) continue;
      const wi = Math.max(TUBE_MIN_W, W * (0.22 + 0.2 * thin) * (1 + 0.15 * noise.noise2(t * 3.1 + j * 4.7, fam * 8.8)));
      if (s > wi * 1.5 || s < -wi * 1.5) continue;
      const slope = (meanderLine(noise, c, t + E, j, fam, amp, f) - m) / E;
      const d = Math.abs(s) / Math.sqrt(1 + slope * slope);
      const p = tubeProfile(d, wi, s, fibres, 0.005 * noise.noise2(t * 14 + j * 5.1, fam * 2.3)) * (0.8 + 0.15 * thin);
      if (p > h) h = p;
    }
  }
  return h;
}

const _out = { comb: 0, hub: 0, clear: 0, root: 0, dip: 1, inside: 0, zmin: 9, cx: 0, cy: 0, ext: 1 };
let _wRun = 0;
let _fpOf = null, _fp = 0;   // the seed's fingerprint, read once per noise object
/** A net layer (the web, or one order of vessels): its settings + its own cell memo. */
function makeLayer(vessel) { return { vessel, parentFp: null, lastIx: NaN, lastIy: NaN, last: null, key: 0, mapKey: -1, map: new Map(), org: new Map(), knotMap: new Map(), fp: -1, p: 0, wav: 0, wcell: 0, freq: 0, noise: null, star: 1, patch: 0 }; }
function setLayer(L, fp, freq, p, wav, wcell, noise, star, patch) {
  if (L.fp === fp && L.freq === freq && L.p === p && L.wav === wav && L.wcell === wcell && L.noise === noise && L.star === star && L.patch === patch) return L;
  L.key = ++_wRun; L.fp = fp; L.freq = freq; L.p = p; L.wav = wav; L.wcell = wcell; L.noise = noise; L.star = star; L.patch = patch;
  return L;
}
const _w = makeLayer(false), _v2 = makeLayer(true), _v3 = makeLayer(true);

const _uf = {}; // unfoldedUV's out

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const cellDensity = t.cellDensity ?? 1.0;
  const filamentCount = t.filamentCount ?? 10;
  const waviness = t.filamentWaviness ?? 0.8;
  const tubeAmount = t.tubeAmount ?? 1.0;
  const radial = (t.tubeLayout ?? 1) >= 0.5;
  const tubeWidth = t.tubeWidth ?? 1.0;
  const tubeFibres = t.tubeFibres ?? 0.5;
  const dots = t.dots ?? 0.5;
  const fineVessels = t.fineVessels ?? 1.0;
  const starCells = t.starCells ?? 0.0;
  const hubDetail = t.hubDetail ?? 0.8, hubSize = t.hubSize ?? 1.0, hubRim = t.hubRim ?? 0.0;
  const webFree = symmetryFree(params, t.webFree ?? true); // (false whenever the texture is not folded)
  if (_fpOf !== noiseFine) { _fpOf = noiseFine; _fp = seedFingerprint(noiseFine); }
  const fp = _fp;

  // Symmetry: terrain.js folds su / sv as |z - axis| * 2 (a mirrored half is squeezed 2x along the folded axis); undo
  // the 2, so the shapes keep their proportions on a mirrored board.
  const sym = textureSymmetryOf(params); // the TEXTURE's fold: what su / sv were folded by
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const k = scale / 3.7;

  // ── tubes: centred, folded world coordinates (the hub at the board centre / on the mirror line) ──
  let tube = 0, comb = 0, hub = 0, clear = 0;
  if (tubeAmount > 0) {
    const cu = fx ? su * 0.5 : su - 0.5, cv = fy ? sv * 0.5 : sv - 0.5;
    const wamp = 0.02 * warpIntensity;
    const PX = (cu * aspect + noiseWarp.noise2(cu * 2.1 + 3.1, cv * 2.1 + 8.2) * wamp) * k;
    const PY = (cv + noiseWarp.noise2(cu * 2.1 + 15.2, cv * 2.1 + 1.4) * wamp) * k;
    if (radial) {
      // the hub's cells are not mirrored: its own coordinates come from the unfolded board (as the web's, below)
      let HX = PX, HY = PY;
      if ((fx || fy) && typeof noiseRefs.rawU === 'number') {
        const zoom = params.mapZoom || 1;
        if (fx) HX = (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom * aspect * k;
        if (fy) HY = (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom * k;
      }
      tube = radialTubes(noiseFine, fp, PX, PY, tubeAmount, tubeWidth, tubeFibres, !(fx || fy), _out, hubDetail, hubSize, HX, HY, hubRim, fx, fy); comb = _out.comb; hub = _out.hub; clear = _out.clear;
    } else { _crest = 0.6; tube = meanderTubes(noiseFine, fp, PX, PY, tubeAmount, tubeWidth, tubeFibres, fx, fy); }
    // the vessel tree's finer orders, all over the board: medium vessels, then fine ones (the web is the last order)
    const wv = Math.sqrt(tubeWidth);
    setLayer(_v2, hashInt(fp ^ 0x2f6b1d), V2_FREQ, V2_COUNT * tubeAmount / OFF_WEIGHT, 0.9, V2_W * wv * V2_FREQ, noiseWarp, 0.5, 0.3);
    setLayer(_v3, hashInt(fp ^ 0x71c3a5), V3_FREQ, V3_COUNT * fineVessels * tubeAmount / OFF_WEIGHT, 0.9, V3_W * wv * V3_FREQ, noiseWarp, 0.5, 0.5);
    _v3.parentFp = _v2.fp;   // (V3_FREQ = 2 V2_FREQ, same origin: every second fine site is a medium vessel's junction)
    const keep = (1 - clear) * (radial ? _out.dip : 1);
    const v2 = keep > 0 ? vesselAt(_v2, PX + 7.3, PY + 3.1, tubeFibres) * V2_H * keep : 0, v3 = keep > 0 ? vesselAt(_v3, PX + 7.3, PY + 3.1, 0) * V3_H * keep : 0;
    if (v2 > tube) tube = v2;
    if (v3 > tube) tube = v3;
  }

  // ── web + dots: the unfolded board while "Web ignores symmetry" is on (and a board position was handed in) ──
  let gu = fx ? su * 0.5 : su, gv = fy ? sv * 0.5 : sv;
  if (webFree && typeof noiseRefs.rawU === 'number') { const uf = unfoldedUV(params, noiseRefs, _uf); gu = uf.zu; gv = uf.zv; }
  const X0 = gu * aspect * k, Y0 = gv * k;
  const freq = CELLS_PER_UNIT * cellDensity * (1 - 0.2 * starCells);   // star cells come with a more open web
  // the whole web sways a little (a slow warp, so neighbouring filaments bend together)
  const sway = 0.012 * waviness * warpIntensity;
  const X = X0 + noiseWarp.noise2(X0 * 9 + 21.5, Y0 * 9 + 4.5) * sway;
  const Y = Y0 + noiseWarp.noise2(X0 * 9 + 7.25, Y0 * 9 + 33.5) * sway;
  const p = filamentCount / OFF_WEIGHT;
  setLayer(_w, fp, freq, p, waviness, FIL_W * freq, noiseWarp, starCells * 0.5, PATCHINESS);
  let web = clear < 1 ? webAt(_w, X, Y) * (1 - clear) : 0;
  if (comb > 0) web = Math.max(web, comb * COMB_H);
  if (dots > 0 && web < DOT_H && clear < 1) web = Math.max(web, dotsAt(fp, X0, Y0) * DOT_H * dots * 2 * (1 - clear));

  // the filaments run over the tubes (lower there: the tube stays the highest ridge)
  return tube > 0 ? Math.max(web, tube * TUBE_H + web * WRAP * Math.min(1, tube * 3) * (1 - hub * (1 - HUB_WEB))) : web;
};
