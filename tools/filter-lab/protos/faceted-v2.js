/**
 * Faceted Stone v2 (Filter Lab prototype, 2026-12-26) -- a stone WALL relief: many flat, angular stones of mixed sizes
 * with straight broken edges, thin dark joints, voids at the corners and small chink stones fitted into the gaps.
 * Fred's rework of 'faceted' (core/noise/faceted.js, which stays as it is: old boards keep their look).
 *
 * How it is built (all per sample, no other module; the only thing kept between samples is a table of the chink
 * stones already worked out, which gives the same values as working them out again):
 *   - a jittered point lattice, optionally COURSED (rows: stones wider than tall, small vertical jitter, each row slid
 *     sideways by its own amount, and vertical distance counting up to 3x: a stone then belongs to its row, the joints
 *     between rows run near level and step a little from stone to stone, as in a roughly coursed wall);
 *   - the stones are the cells of a POWER diagram of those points (a Voronoi diagram where each point has a weight):
 *     every edge is a straight line, and the weights give big and small stones (Size Mix);
 *   - the distance to a stone's edge lines is EXACT (not the usual f2 - f1 Worley gap, whose width changes along the
 *     joint). The points are searched 5 x 5 lattice cells around the sample, enough for every edge that can reach it
 *     (see SEARCH below): no joint ever stops at a lattice-cell border;
 *   - corners are rounded by combining the distances to all edge lines within the corner radius;
 *   - CHINK STONES (round 3): small stones fitted where the gap between the big stones is widest. Each is one more
 *     point of the SAME power diagram, placed at the meeting point of three big stones (the point at equal power
 *     distance from the three: worked out from their positions, so it is the same for every sample) with a weight
 *     that gives it a cell of a set size. Being a cell of the same diagram it is a convex polygon with straight
 *     edges, the big stones round it give way, and it gets a stone's own face, edges and joint. One, two or three to
 *     a meeting point (a cluster shares a wider pocket). Only at meeting points that lie well inside the triangle of
 *     their three stones, so the chink is closed in by them and stays small;
 *   - JOINTS (round 3): a thin dark line between stones (Edge Gap), whose width and depth vary along the edge and
 *     fade out in a few short stretches where two stones nearly touch; at the corners, where three or more stones
 *     meet, the rounded corners leave a void that goes to the full depth (Joint Width = how far the corners open).
 *     Every height is continuous: a stone's edge comes down to the joint's own floor level, which is the same from
 *     both sides (no step from one face to the next). Nothing is thinner than the board's own mesh can draw (thin
 *     deep slots were what drew ladders in round 2): the joint is at least 1.6 samples wide, a shoulder at least
 *     1.75, and a part of a stone too thin to carry a face (a sliver, the tip of a wedge) sinks to the joint's floor;
 *   - a stone's face is flat-broken (a plateau of two tilted planes that meet in a crease) or, with Face Dome, a
 *     pillow; each stone stands a bit prouder or lower than its neighbours; a fine grain on the faces;
 *   - the mirror lines (Symmetry Mirror X / Mirror Y / Radial: su = 0 / sv = 0) are built in, not blended: the point
 *     set itself is symmetric about them (the point of the lattice cell on a line sits ON the line, the points
 *     beyond it are the mirror images of the points on this side, chinks included), so the stones there straddle the
 *     line, whole and symmetric, and no joint runs along it. With Symmetry None the lattice is plain.
 *
 * Graduating it: no import to change (it uses none).
 */
export const id = 'facetedV2';
export const label = 'Faceted Stone v2';
export const cMultiplier = 2.5;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, the 0.5 / 99.5
// percentiles (0.004-0.007 / 0.945-0.959)
export const nominalRange = [0.0, 0.95];

const LATTICE = 3.0;      // lattice cells per filter unit at Stone Size 1 (about 3x the stones of 'faceted')
const ROW_STRETCH = 0.35; // a fully coursed stone is this much wider than tall
const WEIGHT_MAX = 1.0;   // power weight span at Size Mix 1, in lattice cells squared
const SHOULDER = 0.07;    // width of a stone's shoulder at the joint, in lattice cells (never under SHOULDER_SAMPLES samples)
const SHOULDER_SAMPLES = 1.75;
const DOME_REACH = 0.2;   // how far in from the joint a full dome's edge keeps rounding, in lattice cells
const TILT = 0.3;         // how much a face's two planes tilt at Stone Variety 1
const FLOOR = 0.72;       // the level a joint's floor is measured down from, as a share of the stone height
const TOUCH_DEPTH = 0.3;  // depth of the groove where two stones touch (no joint line), as a share of FLOOR
const EDGE_DEPTH = 0.85;  // depth of the joint line between two stones; a corner void goes to 1
const CHINK_DEPTH = 0.9;  // depth of the joint round a chink stone
const THIN_FADE = 0.1;    // a part of a stone this much wider than two shoulders and a joint stands at its full height
const EDGE_WOBBLE = 0.3;  // how much the joint's width wanders along an edge

export const tweaks = [
  { key: 'stoneSize',    label: 'Stone Size',     default: 1.0,  min: 0.4, max: 2.5,  step: 0.05, desc: 'Average size of the stones' },
  { key: 'sizeMix',      label: 'Size Mix',       default: 0.85, min: 0.0, max: 1.0,  step: 0.05, desc: 'Mix of big and small stones (0 = all about the same size)' },
  { key: 'coursing',     label: 'Coursing',       default: 0.2,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Lay the stones in rows (0 = random rubble, 1 = level courses)' },
  { key: 'edgeGap',      label: 'Edge Gap',       default: 0.07, min: 0.0, max: 0.25, step: 0.01, desc: 'Width of the dark joint line between two stones (0 = they touch: a hairline groove)' },
  { key: 'jointWidth',   label: 'Joint Width',    default: 0.12, min: 0.0, max: 0.5,  step: 0.01, desc: 'How far the gaps open at the corners, where stones meet: it rounds the corners of the stones (0 = sharp, no gaps)' },
  { key: 'faceDome',     label: 'Face Dome',      default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Stone faces: 0 = flat and broken, 1 = domed' },
  { key: 'stoneVariety', label: 'Stone Variety',  default: 0.5,  min: 0.0, max: 1.0,  step: 0.05, desc: 'How much each stone tilts and stands prouder or lower than its neighbours' },
  { key: 'chinkStones',  label: 'Chink Stones',   default: 0.5,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Small stones fitted where the big stones meet, one to three together (0 = none)' },
  { key: 'grain',        label: 'Grain',          default: 0.4,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Fine speckle on the stone faces' },
];

// integer hash of a lattice cell (no Math.sin): 32 bits, cut into fields by the callers
const hash = (cx, cy, s) => {
  let h = Math.imul(cx, 0x8da6b343) ^ Math.imul(cy, 0xd8163841) ^ Math.imul(s | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};

// SEARCH: 5 x 5 lattice cells. Why that is enough (q = dx^2 + (b dy)^2 - weight, b = the row weighting, ax = the
// lattice cell's width, v = the largest |dy| to the point of the sample's own lattice cell = 0.5 + jitY / 2):
// the stone that owns the sample, and any stone whose edge passes through it, has q <= ax^2 + (b v)^2; a point
// outside the block is 2 cells away sideways, q >= 4 ax^2 - WEIGHT_MAX, or 2 rows away, q >= (b (2.5 - jitY / 2))^2
// - WEIGHT_MAX. Worst cases of the declared ranges: Coursing 0 (ax 1, b 1, v 0.95): 1.90 < 3.00 and < 3.20;
// Coursing 0.5 (ax 1.175, b 2, v 0.77): 3.75 < 4.52; Coursing 1 (ax 1.35, b 3, v 0.59): 4.96 < 6.29. So no such
// point can own or border the sample. Near the mirror line the block is the lattice cells on this side of the line
// (up to 5 per row) plus the mirror images of the first 3 cells past it: 8 points a row at most.
// CHINK points: see chinkBlock below.
const R = 2, MIRRORED = 3, CHINKS = 4 * (6 + 3) * 2 * 3, N_BIG = (2 * R + 1) * (2 * R + 1 + MIRRORED), N = N_BIG + CHINKS;
const CHINK_REACH_X = 0.55, CHINK_REACH_Y = 0.35, CHINK_R = 0.17;
const PX = new Float64Array(N), PY = new Float64Array(N), PW = new Float64Array(N);
const CX = new Int32Array(N), CY = new Int32Array(N);
const NEAR = 12, ND = new Float64Array(NEAR), NX = new Float64Array(NEAR), NY = new Float64Array(NEAR); // the edges close to the sample

const ease = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t)); // steep at the start, level at the top
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t)); // level at both ends

// ── chink stones ────────────────────────────────────────────────────────────────────────────
// A meeting point's chinks depend only on the settings and on which meeting point it is, never on the sample, so
// they are worked out once and kept in a small table (KSZ slots, keyed by the meeting point, emptied when a setting
// they depend on changes). The values are the same whether they come from the table or are worked out again.
const KSZ = 2048;
const KC = new Int32Array(KSZ), KR = new Int32Array(KSZ), KG = new Int32Array(KSZ);
const KN = new Uint8Array(KSZ), KLINE = new Uint8Array(KSZ);
const KX = new Float64Array(KSZ * 3), KY = new Float64Array(KSZ * 3), KO = new Float64Array(KSZ * 3);
let gen = 1, mSalt = NaN, mCoursing = NaN, mWAmp = NaN, mChink = NaN, mMX = false, mMY = false;
let mAx = 1, mJitX = 0, mJitY = 0, mB2 = 1;

// one big stone's point (the same as the main loop makes it), into SX / SY / SW
let SX = 0, SY = 0, SW = 0;
function site(c, row) {
  let ys = 1, r = row;
  if (mMY && row < 0) { r = -row; ys = -1; }
  const slide = mCoursing * ((hash(0, r, mSalt + 101) & 0xffff) / 65536);
  const c0 = Math.floor(-slide);
  let xs = 1, cc = c;
  if (mMX && c < c0) { cc = 2 * c0 - c; xs = -1; }
  const h = hash(cc, r, mSalt), hw = (h >>> 20) / 4096;
  SX = mMX && cc === c0 ? 0 : xs * (cc + slide + 0.5 + (((h & 0x3ff) / 1024) - 0.5) * mJitX) * mAx;
  SY = mMY && r === 0 ? 0 : ys * (r + ((((h >>> 10) & 0x3ff) / 1024) - 0.5) * mJitY);
  SW = mWAmp * hw * hw;
}
// the power value of the big stone that owns a place (the 3 x 3 lattice cells round it)
function ownerPow(px, py) {
  let m = Infinity;
  const r0 = Math.round(py);
  for (let row = r0 - 1; row <= r0 + 1; row++) {
    const rr = mMY && row < 0 ? -row : row;
    const slide = mCoursing * ((hash(0, rr, mSalt + 101) & 0xffff) / 65536);
    const ix = Math.floor(px / mAx - slide);
    for (let c = ix - 1; c <= ix + 1; c++) {
      site(c, row);
      const dx = px - SX, dy = py - SY, pw = dx * dx + mB2 * dy * dy - SW;
      if (pw < m) m = pw;
    }
  }
  return m;
}
// the chinks of meeting point (c2, kc): vertical joint c = c2 >> 1 of row kc (c2 odd) or of row kc + 1 (c2 even), on
// the boundary between those rows.
// Returns the table slot: KN = how many (0 to 3), KX / KY = their points, KO = their power offsets, KLINE = on the
// Mirror X line.
function chinkSlot(c2, kc) {
  const s = (Math.imul(c2, 0x9e3779b1) ^ Math.imul(kc, 0x85ebca6b)) >>> 21;
  if (KG[s] === gen && KC[s] === c2 && KR[s] === kc) return s;
  KG[s] = gen; KC[s] = c2; KR[s] = kc; KN[s] = 0; KLINE[s] = 0;
  const c = c2 >> 1, h = hash(c2, kc, mSalt + 307);
  if ((h & 0x3ff) / 1024 >= Math.min(1, mChink * 1.2)) return s;
  const ax = mAx, b2 = mB2;
  const slideL = mCoursing * ((hash(0, kc, mSalt + 101) & 0xffff) / 65536);
  const slideU = mCoursing * ((hash(0, kc + 1, mSalt + 101) & 0xffff) / 65536);
  // the three big stones: the two either side of a vertical joint of one row, and the one across the boundary
  const xj = (c + slideL) * ax;
  let xa, ya, wa, xb, yb, wb, xc, yc;
  if (c2 & 1) {
    site(c - 1, kc); xa = SX; ya = SY; wa = SW;
    site(c, kc); xb = SX; yb = SY; wb = SW;
    site(Math.floor(xj / ax - slideU + 1e-9), kc + 1); xc = SX; yc = SY;
  } else {
    let cu = Math.round(xj / ax - slideU);
    if (mMX && cu < Math.floor(-slideU) + 1) cu = Math.floor(-slideU) + 1;
    site(cu - 1, kc + 1); xa = SX; ya = SY; wa = SW;
    site(cu, kc + 1); xb = SX; yb = SY; wb = SW;
    site(Math.floor((cu + slideU) - slideL + 1e-9), kc); xc = SX; yc = SY;
  }
  const wc = SW;
  // the meeting point (vx, vy): equal power distance from the three
  const a11 = 2 * (xb - xa), a12 = 2 * b2 * (yb - ya), a21 = 2 * (xc - xa), a22 = 2 * b2 * (yc - ya);
  const det = a11 * a22 - a12 * a21;
  if (det > -1e-6 && det < 1e-6) return s;
  const qa = xa * xa + b2 * ya * ya - wa, r1 = xb * xb + b2 * yb * yb - wb - qa, r2 = xc * xc + b2 * yc * yc - wc - qa;
  let vx = (r1 * a22 - a12 * r2) / det;
  const vy = (a11 * r2 - r1 * a21) / det;
  // only a meeting point near its nominal place counts, and only if the three really are the stones that meet
  // there (no other stone owns the place)
  if (vx < xj - CHINK_REACH_X * ax || vx > xj + CHINK_REACH_X * ax || vy < kc + 0.5 - CHINK_REACH_Y || vy > kc + 0.5 + CHINK_REACH_Y) return s;
  const ea = vx - xa, fa = vy - ya, eb = vx - xb, fb = vy - yb, ec = vx - xc, fc = vy - yc;
  if (ea * ea + b2 * fa * fa - wa > ownerPow(vx, vy) + 1e-6) return s;
  // and only where the three stand ROUND the meeting point (it lies well inside their triangle): then the chink's
  // cell is closed in by the three and stays small
  const l2 = ((vx - xa) * (yc - ya) - (xc - xa) * (vy - ya)) / ((xb - xa) * (yc - ya) - (xc - xa) * (yb - ya));
  const l3 = ((xb - xa) * (vy - ya) - (vx - xa) * (yb - ya)) / ((xb - xa) * (yc - ya) - (xc - xa) * (yb - ya));
  if (!(l2 > 0.12 && l3 > 0.12 && 1 - l2 - l3 > 0.12)) return s;
  // its weight: a cell reaching about r towards the three (true distance = power difference / gradient)
  const ga = Math.sqrt(ea * ea + b2 * b2 * fa * fa), gb = Math.sqrt(eb * eb + b2 * b2 * fb * fb), gc = Math.sqrt(ec * ec + b2 * b2 * fc * fc);
  const grad = Math.min(Math.max(ga, gb, gc), 1.3 * Math.min(ga, gb, gc));
  const r = CHINK_R + 0.04 * mChink + 0.06 * (((h >>> 11) & 0xff) / 256);
  let onLine = false;
  if (mMX && vx < 2.2 * r) { vx = 0; onLine = true; } // would reach the line: ON the line (one whole symmetric chink)
  if (mMY && vy < 2.2 * r + 0.15) return s;            // would reach the Mirror Y line: none (its image would cut across it)
  KLINE[s] = onLine ? 1 : 0;
  // one, two or three to a meeting point: a cluster shares a wider pocket, split between its points (a chink on
  // the mirror line stays single)
  const hk = (h >>> 19) & 0xff, count = onLine ? 1 : hk < 30 ? 3 : hk < 100 ? 2 : 1;
  const pocket = count === 3 ? 1.7 : count === 2 ? 1.45 : 1;
  const off = ownerPow(vx, vy) - 2 * r * pocket * grad;
  const ang = ((h >>> 27) / 32) * 6.2832, reach = count === 3 ? 0.62 * pocket * r : 0.5 * pocket * r, sb = Math.sqrt(b2);
  let n = 0;
  for (let q = 0; q < count; q++) {
    let px = vx, py = vy;
    if (count > 1) { const aq = ang + q * (6.2832 / count); px += Math.cos(aq) * reach; py += Math.sin(aq) * reach / sb; }
    if (mMX && !onLine && px < 0.3 * r) px = 0.3 * r;
    KX[s * 3 + n] = px; KY[s * 3 + n] = py; KO[s * 3 + n] = off;
    n++;
  }
  KN[s] = n;
  return s;
}

// The chink points that can matter to any sample of one block of the wall (lattice row iy, column bx: x from bx to
// bx + 1 lattice cells): those of the meeting points on the 4 row boundaries round the row and, on each, of the
// vertical joints from 2 before the block to 2 after it (plus, near the Mirror X line, the mirror images of the first
// 3). A chink point is within CHINK_REACH_X / _Y of its meeting point's nominal place and its cell is small (closed
// in by its three stones), so one left out is over a lattice cell away from every sample of the block. That this
// is far enough is CHECKED, not proven: the jump probe (pairs of points 2e-6 apart, all symmetries, Coursing 0 / 0.4
// / 1, Chink Stones 0 / 0.35 / 1) finds no step. Kept in a table like the chinks themselves; returns the block's slot.
const BSZ = 256;
const BI = new Int32Array(BSZ), BB = new Int32Array(BSZ), BG = new Int32Array(BSZ), BN = new Int32Array(BSZ);
const BX = new Float64Array(BSZ * CHINKS), BY = new Float64Array(BSZ * CHINKS), BO = new Float64Array(BSZ * CHINKS);
const BCX = new Int32Array(BSZ * CHINKS), BCY = new Int32Array(BSZ * CHINKS);
function chinkBlock(iy, bx) {
  const blk = (Math.imul(iy, 0x9e3779b1) ^ Math.imul(bx, 0x85ebca6b)) >>> 24;
  if (BG[blk] === gen && BI[blk] === iy && BB[blk] === bx) return blk;
  BG[blk] = gen; BI[blk] = iy; BB[blk] = bx;
  const base = blk * CHINKS, nearLine = mMX && bx <= 3;
  let n = 0;
  for (let jb = -2; jb <= 1; jb++) {
    // boundary kb lies between rows kb and kb + 1 (y = kb + 0.5); past the Mirror Y line it is the mirror image of
    // boundary -kb - 1, worked out there and flipped
    const kb = iy + jb, flip = mMY && kb < 0, kc = flip ? -kb - 1 : kb;
    const slideL = mCoursing * ((hash(0, kc, mSalt + 101) & 0xffff) / 65536);
    const c1 = Math.floor(-slideL) + 1; // the first vertical joint on this side of the Mirror X line
    const lo = Math.round(bx - slideL) - 2, hi = Math.round(bx + 1 - slideL) + 2;
    for (let pass = 0; pass < (nearLine ? 2 : 1); pass++) {
      const a = pass ? c1 : (mMX ? Math.max(c1, lo) : lo), b = pass ? c1 + 2 : hi;
      for (let c2 = 2 * a; c2 <= 2 * b + 1; c2++) {
        const s = chinkSlot(c2, kc), count = KN[s];
        if (count === 0 || (pass && KLINE[s])) continue;
        for (let q = 0; q < count; q++) {
          BX[base + n] = pass ? -KX[s * 3 + q] : KX[s * 3 + q];
          BY[base + n] = flip ? -KY[s * 3 + q] : KY[s * 3 + q];
          BO[base + n] = KO[s * 3 + q]; BCX[base + n] = c2 * 4 + q; BCY[base + n] = kc;
          n++;
        }
      }
    }
  }
  BN[blk] = n;
  return blk;
}

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const stoneSize = t.stoneSize ?? 1.0;
  const sizeMix = t.sizeMix ?? 0.85;
  const coursing = t.coursing ?? 0.2;
  const gapHalf = (t.edgeGap ?? 0.07) * 0.5;
  const roundBig = t.jointWidth ?? 0.12; // the corners' radius: what opens the voids
  const dome = t.faceDome ?? 0.0;
  const variety = t.stoneVariety ?? 0.5;
  const chink = t.chinkStones ?? 0.5;
  const grain = t.grain ?? 0.4;
  const salt = Number.isFinite(params.seed) ? params.seed : 42;
  const ax = 1 + ROW_STRETCH * coursing;           // lattice cell width (height = 1)
  const jitY = 0.9 * (1 - 0.8 * coursing);         // courses keep their points near the row's middle
  const jitX = 0.9 * (1 - 0.25 * coursing);        // and a bit more evenly spaced along it (fewer wedge slivers)
  const b2 = (1 + 2 * coursing) * (1 + 2 * coursing); // row weighting: vertical distance counts (1 + 2 x Coursing) times
  const wAmp = WEIGHT_MAX * sizeMix;
  const k = (scale * 0.9 * LATTICE) / stoneSize;

  const mirrorX = params.symmetry === 'x' || params.symmetry === 'radial'; // core/terrain.js foldUV: su = distance from the line
  const mirrorY = params.symmetry === 'y' || params.symmetry === 'radial';
  // one sample of the board's own mesh, in lattice cells (foldUV: su steps (2 if mirrored) / (mapZoom (nx - 1)))
  const sampleW = (k * aspect * (mirrorX ? 2 : 1)) / ((params.mapZoom || 1) * Math.max(1, (params.nx ?? 141) - 1));
  const shoulderW = Math.max(SHOULDER, SHOULDER_SAMPLES * sampleW);

  let x = su * k * aspect, y = sv * k;
  // a slight low-frequency bend, so long joints are not ruler-straight (Warp); none at a mirror line
  const w = 0.07 * warpIntensity * (mirrorX ? smooth(x / 0.8) : 1) * (mirrorY ? smooth(y / 0.8) : 1);
  if (w > 0) {
    const bx = noiseWarp.noise2(x * 0.35 + 5, y * 0.35 + 1), by = noiseWarp.noise2(x * 0.35 + 2, y * 0.35 + 8);
    x += bx * w; y += by * w;
  }
  // ── the points around the sample, and the stone that owns it ───────────────────────────────
  // rows are centred on whole numbers (row r spans r - 0.5 .. r + 0.5), so row 0 lies on the Mirror Y line
  const iy = Math.round(y), nearLine = mirrorX && x < (MIRRORED + 1) * ax;
  let own = 0, best = Infinity, n = 0;
  for (let j = -R; j <= R; j++) {
    const cy = iy + j, below = mirrorY && cy < 0, row = below ? -cy : cy; // a row past the Mirror Y line = its mirror image
    const slide = coursing * ((hash(0, row, salt + 101) & 0xffff) / 65536); // each row slides sideways by its own amount
    const c0 = Math.floor(-slide);                 // the lattice cell on the Mirror X line
    const ix = Math.floor(x / ax - slide);
    for (let pass = 0; pass < (nearLine ? 2 : 1); pass++) {
      // pass 0: the cells around the sample (Mirror X: on this side of the line); pass 1: the mirror images of the
      // first MIRRORED cells past the line
      const a = pass ? c0 + 1 : (mirrorX ? Math.max(c0, ix - R) : ix - R), b = pass ? c0 + MIRRORED : ix + R;
      for (let cx = a; cx <= b; cx++) {
        const h = hash(cx, row, salt);
        let px = mirrorX && cx === c0 ? 0 : (cx + slide + 0.5 + (((h & 0x3ff) / 1024) - 0.5) * jitX) * ax;
        if (pass) px = -px;
        let py = mirrorY && row === 0 ? 0 : row + ((((h >>> 10) & 0x3ff) / 1024) - 0.5) * jitY;
        if (below) py = -py;
        const hw = (h >>> 20) / 4096;
        const dx = x - px, dy = y - py, pw = dx * dx + b2 * dy * dy - wAmp * hw * hw;
        PX[n] = px; PY[n] = py; PW[n] = pw; CX[n] = cx; CY[n] = row;
        if (pw < best) { best = pw; own = n; }
        n++;
      }
    }
  }
  // ── chink stones: more points of the same diagram, each at a meeting point of three big stones ─────────────
  const nBig = n;
  if (chink > 0) {
    if (salt !== mSalt || coursing !== mCoursing || wAmp !== mWAmp || chink !== mChink || mirrorX !== mMX || mirrorY !== mMY) {
      gen++; mSalt = salt; mCoursing = coursing; mWAmp = wAmp; mChink = chink; mMX = mirrorX; mMY = mirrorY;
      mAx = ax; mJitX = jitX; mJitY = jitY; mB2 = b2;
    }
    const bx = Math.floor(x / ax), blk = chinkBlock(iy, bx), base = blk * CHINKS, count = BN[blk];
    for (let i = 0; i < count; i++) {
      const px = BX[base + i], py = BY[base + i], dx = x - px, dy = y - py, pw = dx * dx + b2 * dy * dy + BO[base + i];
      PX[n] = px; PY[n] = py; PW[n] = pw; CX[n] = BCX[base + i]; CY[n] = BCY[base + i];
      if (pw < best) { best = pw; own = n; }
      n++;
    }
  }
  const isChink = own >= nBig;
  // ── exact distance to the stone's edge lines, corners rounded ────────────────────────────
  const round = isChink ? roundBig * 0.4 : roundBig; // a chink is small: a big stone's corner radius would round it away
  const ox = PX[own], oy = PY[own];
  // s2, s3: the 2nd and 3rd nearest stones (by PW); dChink: the distance to the nearest edge shared with a chink
  let dMin = Infinity, acc = 0, s2 = Infinity, s3 = Infinity, dChink = Infinity, near = 0;
  const faceShoulder = isChink ? Math.max(0.6 * SHOULDER, SHOULDER_SAMPLES * sampleW) : shoulderW;
  const thin0 = 1.2 * faceShoulder + 2 * gapHalf, thinLim = thin0 + THIN_FADE;
  for (let m = 0; m < n; m++) {
    if (m === own) continue;
    const pw = PW[m];
    if (pw < s2) { s3 = s2; s2 = pw; } else if (pw < s3) s3 = pw;
    const ex = PX[m] - ox, ey = PY[m] - oy;
    const el = Math.sqrt(ex * ex + b2 * b2 * ey * ey);
    const d = (pw - best) / (2 * el); // true distance to that edge line
    if (d < thinLim && near < NEAR) { ND[near] = d; NX[near] = ex / el; NY[near] = b2 * ey / el; near++; }
    if (d < dMin) dMin = d;
    if (d < round) acc += (round - d) * (round - d);
    if (m >= nBig && pw - best < dChink) dChink = pw - best;
  }
  // dChink: how near a chink is, as a power difference (the same from both sides of any edge); 0 on a chink's edge
  if (isChink) dChink = dMin; // inside a chink: its distance to its own edge
  let d = dMin >= round ? dMin : round - Math.sqrt(acc);
  // ── the joint here: all of it from values that are the same on both sides of an edge ───────────────────────
  // how OPEN the wall is: 0 along an edge between two stones, 1 where a third stone is within the corner radius (a
  // meeting point: that is where the rounded corners leave a void). From the sorted PW values.
  const open = roundBig > 0 ? 1 - smooth((s3 - best) / (3.2 * roundBig)) : 0;
  // the joint line fades out in a few short stretches (two stones nearly touching), never beside a chink
  const byChink = 1 - smooth(dChink / (0.16 * (isChink ? 1 : Math.sqrt(b2)))); // (a power difference grows faster across the rows)
  const line = Math.max(byChink, smooth((noiseWarp.noise2(x * 1.3 + 31, y * 1.3 + 17) + 0.34) / 0.15));
  // its width wanders a little along the edge
  const wander = 1 + EDGE_WOBBLE * 1.6 * noiseFine.noise2(x * 3.1 + 11, y * 3.1 + 5);
  // never under 1.6 samples of the mesh: a groove thinner than that is drawn as a row of dots
  const e = d - Math.max(gapHalf * line * wander, 0.8 * sampleW); // > 0 on a stone, <= 0 in the joint line or a corner void
  // a part of a stone too THIN to carry a face (between two edges that face each other, closer together than two
  // shoulders and a joint: a sliver, or the tip of a wedge) sinks to the joint's floor instead of standing as a ridge
  let thin = 0;
  for (let i = 1; i < near; i++) for (let j = 0; j < i; j++) {
    const facing = -(NX[i] * NX[j] + NY[i] * NY[j]); // 1 = the two edges face each other squarely
    if (facing <= 0.2) continue;
    const v = smooth((facing - 0.2) / 0.5) * (1 - smooth((ND[i] + ND[j] - thin0) / THIN_FADE));
    if (v > thin) thin = v;
  }
  // its depth: a shallow groove where the stones touch, the joint line's depth elsewhere, full depth in a void
  // (the depth comes back sooner than the width: a joint is never both wide and shallow)
  const along = TOUCH_DEPTH + (EDGE_DEPTH - TOUCH_DEPTH) * smooth(line / 0.35);
  const depth = Math.max(along + (1 - along) * open, CHINK_DEPTH * byChink);
  const floor = FLOOR * (1 - depth); // the joint's floor: the level every stone's edge comes down to
  if (e <= 0) return floor;

  // ── the stone's face ─────────────────────────────────────────────────────────────────────
  const h2 = hash(CX[own], CY[own], salt + (isChink ? 419 : 211));
  const rise = (h2 & 0x3ff) / 1024, a1 = ((h2 >>> 10) & 0x3ff) / 1024 * 6.2832, a2 = a1 + 1.6 + (h2 >>> 20) / 4096 * 3.0;
  const rx = x - ox, ry = y - oy;
  const tilt = variety * TILT * (1 - 0.6 * dome);
  // a stone on a mirror line does not tilt across it, so it has no crease on the line
  const tx = mirrorX && ox === 0 ? 0 : 1, ty = mirrorY && oy === 0 ? 0 : 1;
  const p1 = (rx * Math.cos(a1) * tx + ry * Math.sin(a1) * ty) * tilt;
  const p2 = (rx * Math.cos(a2) * tx + ry * Math.sin(a2) * ty) * tilt + 0.03 * variety;
  let top = 1 - variety * 0.3 * rise - 0.12 * variety + Math.min(p1, p2); // two planes meeting in a crease
  if (isChink) top = top * 0.5 + 0.38;             // a chink: level with or a little below its neighbours, and flatter
  // the shoulder: mostly a straight chamfer that turns level at the top (an angular, broken edge), a little rounded
  // where it leaves the joint's floor
  const ts = e / faceShoulder;
  const shoulder = 0.75 * ease(ts) + 0.25 * smooth(ts);
  // dome = a pillow: the edge rounds over a short reach and the whole face bulges round its middle
  const crown = ease(e / (shoulderW + dome * DOME_REACH));
  const bulge = 1 - Math.min(1, (rx * rx + ry * ry) / 0.6);
  const wall = 1 - 0.45 * dome; // a domed stone still keeps a crisp shoulder
  const prof = (wall * shoulder + (1 - wall) * crown) * (1 - thin); // 0 at the joint, 1 on the face
  let hgt = floor + (top - dome * 0.22 * (1 - bulge) - floor) * prof;
  if (grain > 0) hgt += grain * prof * (noiseFine.fbm(x * 9, y * 9, 2) * 0.035 + noiseFine.noise2(x * 23 + 3, y * 23 + 7) * 0.02);
  return hgt;
};
