/**
 * Faceted Stone (v3, 2026-12-26, round 2) -- a stone WALL relief built as EXPLICIT GEOMETRY,
 * baked once per board: flat broken stones of mixed sizes and shapes (some long slabs), a thin dark joint, and small
 * CHINK STONES (pebbles) wedged into most of the corners where three stones meet (one, two or three to a pocket).
 * Fred, after three rounds of the per-sample technique (protos/faceted-v2.js): "hard to do right... change the
 * technique then", "more small stones in most corners". Round 1 of this one: "Looks good but too regular,
 * polygonal"; "Joint evenness can be a slider".
 *
 * How it is built (bake(), once per board + settings, kept like core/noise/leaf-veins.js keeps its vein field):
 *   1. SITES: Poisson-disc points with a radius each (Size Mix), thrown tile by tile. A tile's points depend only on
 *      the tile's own number and on its neighbour tiles of an earlier phase (4 phases, a 2 x 2 colouring), so the
 *      wall is one fixed drawing of the whole plane: panning / zooming the map or resizing the board shows another
 *      part of the SAME wall. Some darts are a SLAB: 2 to 4 points in a row, close together, that become ONE long
 *      stone. No relaxation step now (LLOYD_STEPS = 0): the cells stay uneven.
 *   2. STONES: the cells of the POWER diagram of those points (weight = radius squared). The cells of one slab are
 *      one stone (no joint between them). Coursing stretches the layout sideways and pulls the points towards rows.
 *      Symmetry (Mirror X / Y / Radial): the POINTS are mirrored before the diagram is built, and the line itself is
 *      covered by a chain of points ON it, so the stones are mirror images: the chain's stones straddle the line,
 *      whole, and no joint runs along it.
 *   3. BROKEN EDGES: every edge between two stones is ONE shared line, cut into short straight pieces and pushed
 *      sideways by seeded noise at 3 scales (a bow, kinks, chips), nothing at its two ends. Both stones use the same
 *      line, so the joint keeps its width and the two outlines follow each other. A stone can be a little concave.
 *   4. CHINK POCKETS: at a meeting point of three stones (Chink Stones = the share of them), the corners are cut
 *      back by a straight line each, from a point ON the broken edge to the next: the pocket between the cuts.
 *      Mostly ONE stone (the biggest) gives up its corner. Two meeting points joined by a short edge share ONE
 *      pocket. A pocket is split into 1 to 3 pieces; each becomes a PEBBLE: the piece, shrunk by half a joint,
 *      its corners rounded off (corner cutting) and its outline pulled in unevenly (lumps). A pocket whose chink
 *      would be too small to carve is not cut at all.
 *   5. JOINTS: a stone's height falls to the joint floor at a set distance inside its own outline (half the joint).
 *      JOINT EVENNESS below 1 varies that along each edge, the same for both stones: stretches of a joint nearly
 *      close (the floor rises: a shallow hairline is left, never narrower than the board can carve); the joint
 *      stays open, and a little wider, at the corners. (Scored on the 6 photos: closing helps, widening the
 *      joint much does not, a wide flat floor reads as a mortar band; so the widening is slight.)
 *   6. RASTER: a height grid at 2x the board's sample density. Each stone: a face of 1 to 3 tilted planes (or a
 *      pillow, Face Dome), brought down to the joint by a chamfer measured with the EXACT distance to the stone's
 *      own outline pieces. fn() reads the grid with bilinear interpolation, so the height is continuous everywhere,
 *      and nothing is thinner than the board's mesh can draw: the joint is at least 1.6 samples wide, a chamfer at
 *      least 1.5, and a chink narrower than about 4.5 samples is not made.
 *   The fine Grain is added per sample (not baked): moving the Grain slider does not re-bake.
 *
 * Graduated 2026-12-28 from the Filter Lab proto tools/filter-lab/protos/faceted-v3.js (branch origin/filter-faceted-v2, 1f7ef95f): the code below is that
 * proto's, so the app gives the heights Fred approved in the lab (tests/noise-rework-pins.test.js). Changed on the way in:
 * id / label, and the symmetry reads -- the proto predates Texture Symmetry (core/fold.js): the filter now reads the
 * TEXTURE's fold (textureSymmetryOf), which is the shape's own on every board that leaves Texture Symmetry at 'Same as shape'.
 * Owner override 2026-12-26: a reworked filter replaces its code in place with no old-look pin; the old tweak keys a saved
 * board may still carry (facetSize, facetHeight, seamSoftness) are not read.
 */
import { textureSymmetryOf } from '../fold.js';

export const id = 'faceted';
export const label = 'Faceted Stone';
export const cMultiplier = 2.5;
// MEASURED in the lab (tools/filter-lab, 2026-12-26, round 2): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, the
// 0.5 / 99.5 percentiles (0.000 / 0.966-1.011)
export const nominalRange = [0.0, 0.99];

export const tweaks = [
  { key: 'stoneSize',    label: 'Stone Size',    default: 1.0,  min: 0.5, max: 2.5,  step: 0.05, desc: 'Average size of the stones' },
  { key: 'sizeMix',      label: 'Size Mix',      default: 0.8,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Mix of big and small stones (0 = all about the same size)' },
  { key: 'coursing',     label: 'Coursing',      default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Lay the stones in rows, wider than tall (0 = random rubble)' },
  { key: 'jointWidth',   label: 'Joint Width',   default: 0.05, min: 0.0, max: 0.3,  step: 0.01, desc: 'Width of the dark joint between stones (never thinner than the board can carve)' },
  { key: 'jointEven',    label: 'Joint Evenness', default: 0.5, min: 0.0, max: 1.0,  step: 0.05, desc: 'Is the joint the same width everywhere (1), or do stretches of it nearly close while it opens wider at the corners (0)' },
  { key: 'edgeChamfer',  label: 'Edge Chamfer',  default: 0.05, min: 0.0, max: 0.3,  step: 0.01, desc: 'Width of the slope from a stone\'s face down to the joint (0 = as crisp as the board can carve)' },
  { key: 'faceDome',     label: 'Face Dome',     default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Stone faces: 0 = flat and broken, 1 = domed' },
  { key: 'stoneVariety', label: 'Stone Variety', default: 0.5,  min: 0.0, max: 1.0,  step: 0.05, desc: 'How much each stone tilts and stands prouder or lower than its neighbours' },
  { key: 'chinkStones',  label: 'Chink Stones',  default: 0.75, min: 0.0, max: 1.0,  step: 0.05, desc: 'Small stones wedged into the corners where stones meet: the share of corners that get them, and how far the corners are cut back for them (0 = none)' },
  { key: 'grain',        label: 'Grain',         default: 0.4,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Fine speckle on the stone faces' },
];

// ── constants ───────────────────────────────────────────────────────────────────────────────
// LAYOUT units: 1 = the mean spacing of the stones. WORLD units: the board's height = 1 (x = su * aspect).
const SPACING = 1 / 2.7;   // mean stone spacing at Stone Size 1, in world units times the Filter Scale (0.1 at 3.7)
const TILE = 2.4;          // dart tile, layout units (>= the largest distance at which two darts can conflict)
const FILL = 1.5;          // darts tried per tile, as a share of the tile's area
const TRIES = 20;          // places tried per dart
const CHAIN = 0.97, CLEAR = 1.02; // on a mirror line: the chain's circles overlap a little; the others keep clear of the line
const SEP = 0.9;           // two points keep SEP x (their radii added) apart
const R_MIN = 0.5, R_SPAN = 1.45; // a stone's size at Size Mix 1: R_MIN .. R_MIN + R_SPAN times the mean (skewed small)
const SLAB0 = 0.1, SLAB1 = 0.22;  // the share of darts that are a slab: SLAB0 + SLAB1 x Size Mix
const SLAB_R = [0.82, 0.7, 0.62]; // a slab's points (2, 3 or 4): their radius, as a share of the dart's
const SLAB_GAP = 1.2;      // ... and how far apart they sit, in their own radii (close: the slab's sides stay nearly straight)
const SLAB_TURN = 2.2;     // a slab lies within +- half of this of level (radians; less with Coursing)
const LLOYD_STEPS = 0, LLOYD_MOVE = 0.45;
const REACH = 4.5;         // a cell's first box and neighbour search, layout units
const PAD_FINAL = 5;       // cells are built for points this far round the baked rectangle
const PAD_STEP = 3.5;      // one relaxation step spreads this far
const PAD_TILES = 3;       // a tile's darts depend on tiles up to 3 away (the 4 phases)
const ROW_STRETCH = 1.2;   // a fully coursed stone is 1 + this times wider than tall
const ROW_PULL = 0.75;     // how far Coursing 1 pulls a point to its row
const CORNER = 0.05, CORNER_LEN = 0.12; // a stone's corner is cut off this far along each edge (layout units; at most this share of the edge)
const ROUGH = 0.15, ROUGH_LEN = 0.25, ROUGH_R = 0.35; // a broken edge moves sideways by up to this (layout units; share of its length; of the smaller stone's radius)
const ROUGH_F = [1.3, 4, 9], ROUGH_A = [0.5, 0.85, 0.35]; // its 3 scales (per layout unit) and their strengths
const MIRROR_FLAT = 0.25, MIRROR_FADE = 0.5; // ... and none this near a mirror line, then growing to full over this much, layout units
const ENV = 0.3;           // an edge reaches its full roughness this far from its ends, layout units
const SEG = 0.11;          // the straight pieces of a broken edge, layout units
const ROUND = 0.2;         // a pebble's corners are cut off this far along each side, twice
const LUMP = 0.14;         // a pebble's outline is pulled in by up to this share
const EVEN_F = 0.8;        // Joint Evenness: the closed stretches' noise, per layout unit
const EVEN_OPEN = 0.3;     // ... a joint is open (never closed) within about this of its ends, layout units
const EVEN_CORNER = 0.15, EVEN_WIDE = 0; // ... how much wider it gets at its ends / here and there (x the joint, at Evenness 0)
const EVEN_LVL = 0.6;      // ... the floor of a closed stretch (a stone's face is about 0.8 to 0.95)
const CHINK_TOP = 0.4;     // a chink's face = half a stone's own height + this (level with or a little below its neighbours)
const CUT0 = 0.38, CUT1 = 0.3;  // how far a corner is cut back for a chink: CUT0 + CUT1 x Chink Stones, layout units
const WANT = 1.3;          // a corner asks for a chink this much more often than the Chink Stones share
const CUT_VARY = 0.8;      // ... times 1 +- half of this, edge by edge
const CUT_BIGGEST = 0.7;   // how often it is the biggest of the three stones that gives up its corner (else any)
const CUT_OTHERS = 0.5;    // how far the edge between the other two is cut back, as a share
const CUT_SHARE = 0.85;    // the pockets at an edge's two ends take no more than this share of it between them
const CUT_SHARE_MIRROR = 0.5; // ... of an edge that crosses a mirror line (its middle stays whole, square to the line)
const MERGE_LEN = 0.8;     // an edge shorter than this joins its two meeting points into one pocket
const JOINT_SAMPLES = 0.8; // half the joint is never under this many samples
const CHAMFER_SAMPLES = 1.5;
const CHINK_MIN = 2.2, CHINK_MIN_L = 0.07; // a chink keeps a core at least this far from its outline (samples; layout units), else it is not made
const TILT = 0.3;          // how much a face's two planes tilt at Stone Variety 1, per layout unit
const DOME_REACH = 0.2;    // how far in from the joint a full dome's edge keeps rounding, layout units
const WARP = 0.07;         // the Warp slider bends the wall by up to this, layout units
const MAX_CELLS = 6e6;     // the grid is 2x the sample density unless that is more cells than this

const hash = (a, b, c) => {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(c | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
const h01 = (h) => h / 4294967296;
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const ease = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t));
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t));

// ── convex polygons: { x: [], y: [], l: [] } counter-clockwise; l[k] = the label of the edge from vertex k to k + 1 ──
/** Keep the part with a x + b y <= c; the new edge gets `lab`. Returns P itself when nothing is cut. */
function clip(P, a, b, c, lab) {
  const x = P.x, y = P.y, l = P.l, n = x.length;
  let fa = a * x[0] + b * y[0] - c, cut = false;
  for (let k = 0, f = fa; k < n; k++) { if (k) f = a * x[k] + b * y[k] - c; if (f > 0) { cut = true; break; } }
  if (!cut) return P;
  const X = [], Y = [], Lb = [];
  for (let k = 0; k < n; k++) {
    const kb = k + 1 === n ? 0 : k + 1, fb = a * x[kb] + b * y[kb] - c;
    if (fa <= 0) {
      X.push(x[k]); Y.push(y[k]); Lb.push(l[k]);
      if (fb > 0) { const t = fa / (fa - fb); X.push(x[k] + (x[kb] - x[k]) * t); Y.push(y[k] + (y[kb] - y[k]) * t); Lb.push(lab); }
    } else if (fb <= 0) { const t = fa / (fa - fb); X.push(x[k] + (x[kb] - x[k]) * t); Y.push(y[k] + (y[kb] - y[k]) * t); Lb.push(l[k]); }
    fa = fb;
  }
  return { x: X, y: Y, l: Lb };
}
function area(P) { let a = 0; const n = P.x.length; for (let k = 0; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1; a += P.x[k] * P.y[kb] - P.x[kb] * P.y[k]; } return a / 2; }
function centroid(P) {
  let a = 0, cx = 0, cy = 0; const n = P.x.length;
  for (let k = 0; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1, w = P.x[k] * P.y[kb] - P.x[kb] * P.y[k]; a += w; cx += (P.x[k] + P.x[kb]) * w; cy += (P.y[k] + P.y[kb]) * w; }
  return a > 1e-300 ? [cx / (3 * a), cy / (3 * a)] : [P.x[0], P.y[0]];
}
/** The polygon shrunk by d (every edge moved in by d); null when nothing is left. */
function erode(P, d) {
  let Q = P; const n = P.x.length;
  for (let k = 0; k < n && Q.x.length >= 3; k++) {
    const kb = k + 1 === n ? 0 : k + 1, ex = P.x[kb] - P.x[k], ey = P.y[kb] - P.y[k], len = Math.hypot(ex, ey);
    if (len < 1e-12) continue;
    const nx = ey / len, ny = -ex / len; // outward
    Q = clip(Q, nx, ny, nx * P.x[k] + ny * P.y[k] - d, 0);
  }
  return Q.x.length >= 3 && area(Q) > 1e-14 ? Q : null;
}

// ── 1. the sites ────────────────────────────────────────────────────────────────────────────
/** The darts of tiles i0..i1 x j0..j1 (layout units): { x, y, r, sid } of the accepted points. */
function throwDarts(i0, i1, j0, j1, C) {
  const X = [], Y = [], Rr = [], Sid = [], Gid = [];
  const bw = (i1 - i0 + 1) * 3 + 2, bh = (j1 - j0 + 1) * 3 + 2, bs = TILE / 3, bx0 = i0 * TILE - bs, by0 = j0 * TILE - bs;
  const buckets = new Array(bw * bh);
  const rMax = 0.5 * (C.mix > 0 ? 1 + C.mix * (R_MIN + R_SPAN - 1) : 1);
  const span = Math.ceil((SEP * 2 * rMax) / bs);
  const free = (x, y, r) => {
    const cx = Math.floor((x - bx0) / bs), cy = Math.floor((y - by0) / bs);
    for (let by = Math.max(0, cy - span); by <= Math.min(bh - 1, cy + span); by++) for (let bx = Math.max(0, cx - span); bx <= Math.min(bw - 1, cx + span); bx++) {
      const b = buckets[by * bw + bx];
      if (!b) continue;
      for (let q = 0; q < b.length; q++) { const s = b[q], dx = x - X[s], dy = y - Y[s], m = SEP * (r + Rr[s]); if (dx * dx + dy * dy < m * m) return false; }
    }
    return true;
  };
  const radius = (u) => 0.5 * (1 + C.mix * (R_MIN + R_SPAN * u * u - 1));
  const put = (x, y, r, sid, gid) => {
    const s = X.length; X.push(x); Y.push(y); Rr.push(r); Sid.push(sid); Gid.push(gid);
    const bi = Math.floor((y - by0) / bs) * bw + Math.floor((x - bx0) / bs);
    (buckets[bi] || (buckets[bi] = [])).push(s);
  };
  // A MIRROR LINE is covered first by a chain of points ON it, each one's circle just overlapping the next. Every
  // other point keeps its whole circle on its own side (below), so each place on the line belongs to a stone of
  // the chain: those stones straddle the line, whole and symmetric, and no joint ever runs along it. The chain is
  // counted from the wall's origin, so it too is the same whatever part of the wall is baked.
  const chain = (alongY, salt) => {
    const lo = (alongY ? j0 : i0) * TILE, hi = ((alongY ? j1 : i1) + 1) * TILE, both = alongY ? !C.my : !C.mx;
    const rOf = (k) => radius(h01(hash(k, C.seed, salt)));
    for (let dir = 1; dir >= (both ? -1 : 1); dir -= 2) {
      let k = 0, v = both ? h01(hash(C.seed, salt, 3)) : 0;
      for (; dir * v < (dir > 0 ? hi : -lo); k += dir) {
        if (v >= lo && v < hi && !(k === 0 && (dir < 0 || (!alongY && C.mx)))) put(alongY ? 0 : v, alongY ? v : 0, rOf(k), hash(k, C.seed, salt + 1), X.length);
        v += dir * CHAIN * (rOf(k) + rOf(k + dir));
      }
    }
  };
  if (C.mx) chain(true, 7001);
  if (C.my) chain(false, 7003);
  for (let phase = 0; phase < 4; phase++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (((i & 1) | ((j & 1) << 1)) !== phase) continue;
    const rnd = rng(hash(i, j, C.seed)), radii = [];
    for (let a = 0; a < FILL * TILE * TILE;) { const r = radius(rnd()); radii.push(r); a += 4 * r * r * 0.85; }
    radii.sort((p, q) => q - p);
    const mxs = [0, 0, 0, 0], mys = [0, 0, 0, 0];
    for (let d = 0; d < radii.length; d++) {
      const r = radii[d], sid = hash(hash(i, j, C.seed), d, 7919);
      // a SLAB: 2 to 4 points in a row, close together: their cells are one long stone
      const us = rnd(), un = rnd(), ua = rnd();
      const m = us < SLAB0 + SLAB1 * C.mix ? (un < 0.5 ? 2 : un < 0.85 ? 3 : 4) : 1;
      const rm = m > 1 ? r * SLAB_R[m - 2] : r, ang = (ua - 0.5) * SLAB_TURN * (1 - 0.7 * C.course), dx = Math.cos(ang) * SLAB_GAP * rm, dy = Math.sin(ang) * SLAB_GAP * rm;
      for (let t = 0; t < TRIES; t++) {
        let x = (i + rnd()) * TILE, y = (j + rnd()) * TILE;
        if (C.course > 0) y += (Math.round(y) - y) * ROW_PULL * C.course; // rows on whole numbers (row 0 on the Mirror Y line)
        let ok = true, sx = 0, sy = 0;
        for (let q = 0; q < m; q++) {
          mxs[q] = x + (q - (m - 1) / 2) * dx; mys[q] = y + (q - (m - 1) / 2) * dy;
          // its whole circle stays on its own side of a mirror line (a slab moves as one)
          if (C.mx && CLEAR * rm - mxs[q] > sx) sx = CLEAR * rm - mxs[q];
          if (C.my && CLEAR * rm - mys[q] > sy) sy = CLEAR * rm - mys[q];
        }
        for (let q = 0; q < m && ok; q++) {
          mxs[q] += sx; mys[q] += sy;
          // a slab stays inside its own tile (a tile's darts then still depend on the nearest tiles only)
          if (m > 1 && (mxs[q] < i * TILE || mxs[q] >= (i + 1) * TILE || mys[q] < j * TILE || mys[q] >= (j + 1) * TILE)) ok = false;
          else if (!free(mxs[q], mys[q], rm)) ok = false;
        }
        if (!ok) continue;
        for (let q = 0, first = X.length; q < m; q++) put(mxs[q], mys[q], rm, q ? hash(sid, q, 77) : sid, first); // gid: the slab's first point (its number in this bake)
        break;
      }
    }
  }
  return { x: X, y: Y, r: Rr, sid: Sid, gid: Gid };
}

/** The points and their mirror images near the lines, with a neighbour grid. Originals keep their index. */
function expand(S, C) {
  const n = S.x.length, x = S.x.slice(), y = S.y.slice(), w = S.r.map((r) => r * r), sid = S.sid.slice(), gid = S.gid.slice();
  const pX = new Int32Array(n * 4).fill(-1), pY = new Int32Array(n * 4).fill(-1);
  if (C.mx || C.my) {
    for (let i = 0; i < n; i++) {
      const idx = [[i, -1], [-1, -1]]; // idx[rx][ry]
      const nearX = C.mx && S.x[i] < REACH + 1.5, nearY = C.my && S.y[i] < REACH + 1.5;
      const add = (px, py) => { x.push(px); y.push(py); w.push(w[i]); sid.push(sid[i]); gid.push(-1 - i); return x.length - 1; };
      if (nearX) idx[1][0] = S.x[i] === 0 ? i : add(-S.x[i], S.y[i]);
      if (nearY) idx[0][1] = S.y[i] === 0 ? i : add(S.x[i], -S.y[i]);
      if (nearX && nearY) idx[1][1] = S.x[i] === 0 ? idx[0][1] : S.y[i] === 0 ? idx[1][0] : add(-S.x[i], -S.y[i]);
      for (let rx = 0; rx < 2; rx++) for (let ry = 0; ry < 2; ry++) {
        const a = idx[rx][ry];
        if (a < 0) continue;
        if (C.mx) pX[a] = idx[1 - rx][ry];
        if (C.my) pY[a] = idx[rx][1 - ry];
      }
    }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < x.length; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
  const bw = Math.floor(x1 - x0) + 1, bh = Math.floor(y1 - y0) + 1, buckets = new Array(Math.max(1, bw * bh));
  for (let i = 0; i < x.length; i++) { const b = Math.floor(y[i] - y0) * bw + Math.floor(x[i] - x0); (buckets[b] || (buckets[b] = [])).push(i); }
  let wMax = 0; for (let i = 0; i < w.length; i++) if (w[i] > wMax) wMax = w[i];
  return { n, x, y, w, sid, gid, pX, pY, x0, y0, bw, bh, buckets, wMax };
}

const _near = [], _nd = [];
/** The power cell of point i (layout units); edges labelled with the neighbour's index, -1 = the first box. */
function cellOf(i, E) {
  const xi = E.x[i], yi = E.y[i], wi = E.w[i];
  let P = { x: [xi - REACH, xi + REACH, xi + REACH, xi - REACH], y: [yi - REACH, yi - REACH, yi + REACH, yi + REACH], l: [-1, -1, -1, -1] };
  const cx = Math.floor(xi - E.x0), cy = Math.floor(yi - E.y0), R = Math.ceil(REACH);
  _near.length = 0;
  for (let by = Math.max(0, cy - R); by <= Math.min(E.bh - 1, cy + R); by++) for (let bx = Math.max(0, cx - R); bx <= Math.min(E.bw - 1, cx + R); bx++) {
    const b = E.buckets[by * E.bw + bx];
    if (!b) continue;
    for (let q = 0; q < b.length; q++) { const j = b[q]; if (j === i) continue; const dx = E.x[j] - xi, dy = E.y[j] - yi; _nd[j] = dx * dx + dy * dy; _near.push(j); }
  }
  _near.sort((a, b) => _nd[a] - _nd[b]);
  let rho = REACH * 1.4143;
  for (let q = 0; q < _near.length; q++) {
    const j = _near[q], d2 = _nd[j], d = Math.sqrt(d2);
    if (d > rho + Math.sqrt(rho * rho + E.wMax - wi)) break; // no farther point can cut the cell
    const dx = E.x[j] - xi, dy = E.y[j] - yi;
    const Q = clip(P, dx, dy, dx * xi + dy * yi + (d2 - E.w[j] + wi) / 2, j);
    if (Q !== P) {
      P = Q;
      if (P.x.length < 3) return null;
      rho = 0; for (let k = 0; k < P.x.length; k++) { const ex = P.x[k] - xi, ey = P.y[k] - yi, e2 = ex * ex + ey * ey; if (e2 > rho) rho = e2; }
      rho = Math.sqrt(rho);
    }
  }
  return P;
}

// ── the bake ────────────────────────────────────────────────────────────────────────────────
const jKey = (a, b, c) => { if (a > b) { const t = a; a = b; b = t; } if (b > c) { const t = b; b = c; c = t; } if (a > b) { const t = a; a = b; b = t; } return a + ',' + b + ',' + c; };
const eKey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
/** Value noise, 0..1, straight between its lattice points (so a line through it has kinks). */
const vnoise = (x, y, salt, soft) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  if (soft) { fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); } // soft: no kinks (and flat across x = 0 / y = 0, a mirror line)
  const a = h01(hash(ix, iy, salt)), b = h01(hash(ix + 1, iy, salt)), c = h01(hash(ix, iy + 1, salt)), d = h01(hash(ix + 1, iy + 1, salt));
  const top = a + (b - a) * fx;
  return top + (c + (d - c) * fx - top) * fy;
};

function bake(C) {
  const L = C.L, ux = L * C.sx, uy = L * C.sy; // layout -> world
  // the baked rectangle in layout units, and the points needed for it
  const lx0 = C.X0 / ux, lx1 = C.X1 / ux, ly0 = C.Y0 / uy, ly1 = C.Y1 / uy;
  const padL = PAD_FINAL + REACH + LLOYD_STEPS * PAD_STEP;
  const ti = (v) => Math.floor(v / TILE);
  const S = throwDarts(C.mx ? 0 : ti(lx0 - padL) - PAD_TILES, ti(lx1 + padL) + PAD_TILES, C.my ? 0 : ti(ly0 - padL) - PAD_TILES, ti(ly1 + padL) + PAD_TILES, C);
  const inside = (i, pad) => S.x[i] >= lx0 - pad && S.x[i] <= lx1 + pad && S.y[i] >= ly0 - pad && S.y[i] <= ly1 + pad;
  let E = expand(S, C);
  for (let step = 0; step < LLOYD_STEPS; step++) {
    const pad = PAD_FINAL + REACH + (LLOYD_STEPS - 1 - step) * PAD_STEP, nx = S.x.slice(), ny = S.y.slice();
    for (let i = 0; i < E.n; i++) {
      if (!inside(i, pad)) continue;
      if ((C.mx && S.x[i] === 0) || (C.my && S.y[i] === 0)) continue; // a mirror line's chain stays as it is
      const P = cellOf(i, E);
      if (!P) continue;
      const c = centroid(P);
      nx[i] = S.x[i] + (c[0] - S.x[i]) * LLOYD_MOVE; ny[i] = S.y[i] + (c[1] - S.y[i]) * LLOYD_MOVE;
      if (C.mx && nx[i] < CLEAR * S.r[i]) nx[i] = CLEAR * S.r[i];
      if (C.my && ny[i] < CLEAR * S.r[i]) ny[i] = CLEAR * S.r[i];
    }
    S.x = nx; S.y = ny;
    E = expand(S, C);
  }
  // ── 2. the stones' cells, in world units ──
  const cells = new Array(E.n);
  for (let i = 0; i < E.n; i++) {
    if (!inside(i, PAD_FINAL)) continue;
    const P = cellOf(i, E);
    if (!P) continue;
    for (let k = 0; k < P.x.length; k++) { P.x[k] *= ux; P.y[k] *= uy; }
    cells[i] = P;
  }
  // ── 3. the edges: one shared, broken line each ──
  const g = C.g, uneven = 1 - C.even;
  const saltR = [hash(C.seed, 1301, 1), hash(C.seed, 1303, 2), hash(C.seed, 1307, 3)], saltE = hash(C.seed, 1319, 4), saltW = hash(C.seed, 1321, 5);
  const Ed = new Map();
  /** The record of cell i's edge from its corner k to the next. */
  const edgeOf = (i, k) => {
    const P = cells[i], lab = P.l[k], key = eKey(i, lab);
    let e = Ed.get(key);
    if (e) return e;
    const kb = k + 1 === P.x.length ? 0 : k + 1, x0 = P.x[k], y0 = P.y[k], x1 = P.x[kb], y1 = P.y[kb], len = Math.hypot(x1 - x0, y1 - y0);
    const internal = lab >= 0 && E.gid[lab] === E.gid[i];
    let nx = len > 0 ? (y1 - y0) / len : 0, ny = len > 0 ? -(x1 - x0) / len : 0, amp = 0; // out of cell i
    if (lab >= 0 && !internal) {
      // the same side for both stones, and for the edge's mirror image: from the lower point id to the higher
      if (E.sid[i] > E.sid[lab]) { nx = -nx; ny = -ny; }
      amp = Math.min(ROUGH * L, ROUGH_LEN * len, ROUGH_R * L * Math.sqrt(Math.min(E.w[i], E.w[lab])));
    }
    e = { x0, y0, x1, y1, len, nx, ny, amp, internal, from: i, line: null };
    Ed.set(key, e);
    return e;
  };
  // mirrored: the noise is read at the mirror image, and there is none within MIRROR_FLAT of the line (more than
  // one piece of an edge), so an edge crosses the line straight and square, its joint the plain width: no crease
  const lineFade = (lx, ly) => (C.mx ? smooth((lx - MIRROR_FLAT) / MIRROR_FADE) : 1) * (C.my ? smooth((ly - MIRROR_FLAT) / MIRROR_FADE) : 1);
  const _p = [0, 0];
  /** The point of an edge's broken line, d along it from its first end (into _p). */
  const pt = (e, d) => {
    const t = e.len > 0 ? d / e.len : 0, bx = e.x0 + (e.x1 - e.x0) * t, by = e.y0 + (e.y1 - e.y0) * t;
    _p[0] = bx; _p[1] = by;
    if (!(e.amp > 0)) return _p;
    const env = smooth(Math.min(d, e.len - d) / (ENV * L));
    if (env <= 0) return _p;
    let lx = bx / ux, ly = by / uy;
    if (C.mx && lx < 0) lx = -lx;
    if (C.my && ly < 0) ly = -ly;
    const fade = lineFade(lx, ly);
    if (fade <= 0) return _p;
    let f = 0;
    for (let o = 0; o < 3; o++) f += ROUGH_A[o] * (2 * vnoise(lx * ROUGH_F[o] + 3.7 * o, ly * ROUGH_F[o] + 1.3 * o, saltR[o]) - 1);
    f *= e.amp * env * fade;
    _p[0] = bx + e.nx * f; _p[1] = by + e.ny * f;
    return _p;
  };
  /** The broken line of an edge between its two cuts (a from its first end, b from its last): points, the joint's
   *  half-width at each (g) and how closed the joint is there (c, 0..1). Built once: both stones read the same. */
  const lineOf = (e, a, b) => {
    if (e.line) return e.line;
    const x = [], y = [], gg = [], cc = [];
    const add = (d) => {
      const p = pt(e, d);
      x.push(p[0]); y.push(p[1]);
      if (e.internal || uneven <= 0) { gg.push(g); cc.push(0); return; }
      const t = e.len > 0 ? d / e.len : 0;
      let lx = (e.x0 + (e.x1 - e.x0) * t) / ux, ly = (e.y0 + (e.y1 - e.y0) * t) / uy;
      if (C.mx && lx < 0) lx = -lx;
      if (C.my && ly < 0) ly = -ly;
      const de = Math.min(d - a, e.len - b - d), un = uneven * lineFade(lx, ly);
      const c = smooth((de - 0.25 * EVEN_OPEN * L) / (EVEN_OPEN * L)) * smooth((vnoise(lx * EVEN_F, ly * EVEN_F, saltE, true) - (1 - 0.8 * un)) / 0.2) * Math.min(1, 2 * un);
      const wide = un * (EVEN_CORNER * (1 - smooth(de / (1.3 * EVEN_OPEN * L))) + EVEN_WIDE * vnoise(lx * 1.7, ly * 1.7, saltW, true)) * (1 - c);
      gg.push(Math.max(C.gmin, g * (1 - 0.8 * c)) + g * wide); cc.push(c);
    };
    const end = e.len - b;
    add(a);
    if (end > a && !e.internal) {
      // the pieces' ends sit at set places of the whole edge (they do not move with the cuts)
      const n = Math.max(1, Math.round(e.len / (SEG * L))), step = e.len / n;
      for (let q = 1; q < n; q++) { const d = q * step; if (d > a + 0.3 * step && d < end - 0.3 * step) add(d); }
    }
    if (end > a) add(end);
    e.line = { x, y, g: gg, c: cc };
    return e.line;
  };
  // ── 4. meeting points, pockets, chinks ──
  const eps = 1e-9 * L, J = new Map();
  const canon = (ids, vx, vy) => { // a meeting point past a mirror line = its mirror image's
    let refl = 0;
    if (C.mx && vx < -eps) { ids[0] = E.pX[ids[0]]; ids[1] = E.pX[ids[1]]; ids[2] = E.pX[ids[2]]; refl |= 1; }
    if (C.my && vy < -eps) { ids[0] = E.pY[ids[0]]; ids[1] = E.pY[ids[1]]; ids[2] = E.pY[ids[2]]; refl |= 2; }
    return ids[0] < 0 || ids[1] < 0 || ids[2] < 0 ? -1 : refl;
  };
  for (let i = 0; i < E.n; i++) {
    const P = cells[i];
    if (!P) continue;
    const n = P.x.length;
    for (let k = 0; k < n; k++) {
      const km = k === 0 ? n - 1 : k - 1, kp = k + 1 === n ? 0 : k + 1, la = P.l[km], lb = P.l[k], vx = P.x[k], vy = P.y[k];
      if (la < 0 || lb < 0 || (C.mx && vx < -eps) || (C.my && vy < -eps)) continue;
      const key = jKey(i, la, lb);
      let j = J.get(key);
      if (!j) {
        const ga = E.gid[i], gb = E.gid[la], gc = E.gid[lb];
        j = { key, x: vx, y: vy, ids: [i, la, lb], rays: new Map(), pocket: -1, flat: ga === gb || ga === gc || gb === gc }; // flat: two of the three are one slab
        J.set(key, j);
      }
      const ray = (ke, k2, l2a, l2b) => {
        const lab = P.l[ke], ek = eKey(i, lab);
        if (j.rays.has(ek)) return;
        const e = edgeOf(i, ke);
        const end = Math.abs(e.x0 - vx) + Math.abs(e.y0 - vy) <= Math.abs(e.x1 - vx) + Math.abs(e.y1 - vy) ? 0 : 1;
        const mir = (C.mx && P.x[k2] < eps) || (C.my && P.y[k2] < eps); // the edge crosses a mirror line: its far end is this end's image
        const there = l2a >= 0 && l2b >= 0 && !mir; // a plain meeting point at the far end
        j.rays.set(ek, { ek, a: i, b: lab, e, end, len: e.len, far: there ? jKey(i, l2a, l2b) : null, mir, t: 0, d: 0, rho: j.flat ? 0 : Math.min(CORNER * L, CORNER_LEN * e.len) });
      };
      ray(k, kp, lb, P.l[kp]);
      ray(km, km, P.l[km === 0 ? n - 1 : km - 1], la);
    }
  }
  const rayPt = (r, t) => { const p = pt(r.e, r.end === 0 ? t : r.e.len - t); return [p[0], p[1]]; };
  const minCore = Math.max(CHINK_MIN * C.s, CHINK_MIN_L * L);
  const pockets = [];
  if (C.chink > 0) {
    const cut = L * (CUT0 + CUT1 * C.chink), mergeLen = MERGE_LEN * L, nearPad = 2.5 * L;
    const near = (j) => j.x > C.X0 - nearPad && j.x < C.X1 + nearPad && j.y > C.Y0 - nearPad && j.y < C.Y1 + nearPad;
    for (const j of J.values()) {
      // (no meeting point lies ON a mirror line: the line is inside the stones of its chain)
      j.ok = j.rays.size === 3 && !j.flat && !(C.mx && Math.abs(j.x) <= eps) && !(C.my && Math.abs(j.y) <= eps);
      if (!j.ok) continue;
      const s = [E.sid[j.ids[0]], E.sid[j.ids[1]], E.sid[j.ids[2]]].sort((p, q) => p - q);
      j.h = hash(s[0], s[1], hash(s[2], C.seed, 911));
      j.want = h01(j.h) < C.chink * WANT; // (asked for at more corners than the share: some pockets come out too small to carve)
      j.short = null;
      // ONE of the three stones gives up its corner for the chink (mostly the biggest): the edge between the other
      // two is cut back little or not at all, so they keep their corners and the stones stay angular
      let big = j.ids[0];
      const pick = h01(hash(j.h, 53, 59));
      if (pick < CUT_BIGGEST) { for (const q of j.ids) if (E.w[q] > E.w[big] || (E.w[q] === E.w[big] && E.sid[q] > E.sid[big])) big = q; }
      else big = j.ids.slice().sort((p, q) => E.sid[p] - E.sid[q])[Math.floor(h01(hash(j.h, 61, 67)) * 3)];
      const keep = CUT_OTHERS * (0.6 + 0.8 * h01(hash(j.h, 71, 73)));
      for (const r of j.rays.values()) {
        if (!j.short || r.len < j.short.len) j.short = r;
        const sa = E.sid[r.a], sb = E.sid[r.b], hr = hash(Math.min(sa, sb), Math.max(sa, sb), j.h);
        // d: how far this meeting point would like to cut back along the edge (pockets of very different sizes)
        r.d = cut * (0.75 + 0.75 * h01(hash(j.h, 3, 5))) * (1 - CUT_VARY / 2 + CUT_VARY * h01(hr)) * (r.a !== big && r.b !== big ? keep : 1);
      }
    }
    // two meeting points joined by a short edge, the shortest at both: one shared pocket
    for (const j of J.values()) {
      if (!j.ok || j.mate || !j.short.far || j.short.len >= mergeLen) continue;
      const o = J.get(j.short.far);
      if (o && o !== j && o.ok && !o.mate && o.short.ek === j.short.ek && h01(hash(j.h ^ o.h, 83, 89)) < C.chink) { j.mate = o; o.mate = j; }
    }
    // an edge is shared between the pockets at its two ends: each gets what it asks for when both fit in CUT_SHARE
    // of the edge, else its share of that
    for (const j of J.values()) {
      if (!j.ok) continue;
      j.active = j.want || !!j.mate;
      for (const r of j.rays.values()) if (j.mate && r.ek !== j.short.ek) r.d *= 0.9;
    }
    for (const j of J.values()) {
      if (!j.ok) continue;
      for (const r of j.rays.values()) {
        const d = j.active ? r.d : 0, far = r.far ? J.get(r.far) : null, fr = far && far.ok ? far.rays.get(r.ek) : null;
        const d2 = fr ? (far.active ? fr.d : 0) : d, room = (r.mir ? CUT_SHARE_MIRROR : CUT_SHARE) * r.len;
        r.t = d + d2 > room ? (d * room) / (d + d2) : d;
      }
    }
    const convex = (P) => { const n = P.x.length; for (let k = 0; k < n; k++) { const a = (k + 1) % n, b = (k + 2) % n; if ((P.x[a] - P.x[k]) * (P.y[b] - P.y[a]) - (P.y[a] - P.y[k]) * (P.x[b] - P.x[a]) <= 0) return false; } return true; };
    const ringOf = (pts, cx, cy) => { pts.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx)); return { x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), l: pts.map(() => 0) }; };
    // the chinks of one pocket: 1 to 3 convex pieces, each big enough to carve; [] when none fits
    const piecesOf = (P, h) => {
      const fits = (Q) => Q.x.length >= 3 && erode(Q, g + minCore) !== null;
      if (!fits(P)) return [];
      const A = area(P), c = centroid(P), unit = 1.5 * (2 * (g + minCore + 0.8 * C.s)) ** 2; // about the smallest chink's area
      const u = h01(hash(h, 17, 29));
      let n = A > 4 * unit && u < 0.65 ? 3 : A > 2 * unit && u < 0.9 ? 2 : 1;
      // its long direction (the farthest pair of corners)
      let best = 0, ax = 1, ay = 0;
      for (let a = 0; a < P.x.length; a++) for (let b = a + 1; b < P.x.length; b++) { const dx = P.x[b] - P.x[a], dy = P.y[b] - P.y[a], d = dx * dx + dy * dy; if (d > best) { best = d; ax = dx; ay = dy; } }
      const len = Math.sqrt(best), ang = Math.atan2(ay, ax) + (h01(hash(h, 31, 37)) - 0.5) * 0.9;
      // (the pieces are of unequal size: the middle of the split is off the pocket's centre)
      const ox = c[0] + Math.cos(ang) * len * 0.12 * (h01(hash(h, 47, 53)) - 0.5), oy = c[1] + Math.sin(ang) * len * 0.12 * (h01(hash(h, 47, 53)) - 0.5);
      for (; n > 1; n--) {
        const seeds = [];
        for (let q = 0; q < n; q++) {
          const a = n === 2 ? ang + q * Math.PI : ang + q * 2.0944 + 0.5, d = (n === 2 ? 0.22 : 0.2) * len * (0.7 + 0.6 * h01(hash(h, 41 + q, 43)));
          seeds.push([ox + Math.cos(a) * d, oy + Math.sin(a) * d]);
        }
        const out = [];
        for (let q = 0; q < n; q++) {
          let Q = P;
          for (let o = 0; o < n && Q.x.length >= 3; o++) {
            if (o === q) continue;
            const dx = seeds[o][0] - seeds[q][0], dy = seeds[o][1] - seeds[q][1];
            Q = clip(Q, dx, dy, dx * (seeds[o][0] + seeds[q][0]) / 2 + dy * (seeds[o][1] + seeds[q][1]) / 2, 0);
          }
          if (fits(Q)) out.push(Q);
        }
        if (out.length === n) return out;
      }
      return [P];
    };
    const addPocket = (members, pts, cx, cy, h) => {
      if (pts.length < 3) return;
      const P = ringOf(pts, cx, cy);
      if (!convex(P)) return;
      const pieces = piecesOf(P, h);
      if (!pieces.length) return;
      const pid = pockets.length;
      pockets.push({ pieces, h });
      for (const m of members) m.pocket = pid;
    };
    for (const j of J.values()) {
      if (!j.ok || j.pocket >= 0 || j.done) continue;
      if (j.mate) {
        const o = j.mate;
        if (!near(j) && !near(o)) continue;
        j.done = o.done = true;
        const pts = [];
        for (const m of [j, o]) for (const r of m.rays.values()) if (r.ek !== j.short.ek) pts.push(rayPt(r, r.t));
        addPocket([j, o], pts, (j.x + o.x) / 2, (j.y + o.y) / 2, j.h ^ o.h);
        continue;
      }
      if (!j.want || !near(j)) continue;
      j.done = true;
      const pts = [];
      for (const r of j.rays.values()) pts.push(rayPt(r, r.t));
      addPocket([j], pts, j.x, j.y, j.h);
    }
  }
  // ── 5. the solids: a stone = the outlines of its cells (a slab has several); a chink = one pebble outline ──
  // an outline: points X, Y; G = the joint's half-width at each; Cc = how closed the joint is; B[k] = 1 when the
  // piece from point k to the next is part of the stone's own outline (0: the seam inside a slab)
  const solids = [], byGroup = new Map();
  const touchPad = 0.6 * L;
  const touches = (P) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < P.x.length; k++) { if (P.x[k] < x0) x0 = P.x[k]; if (P.x[k] > x1) x1 = P.x[k]; if (P.y[k] < y0) y0 = P.y[k]; if (P.y[k] > y1) y1 = P.y[k]; }
    return x1 > C.X0 - touchPad && x0 < C.X1 + touchPad && y1 > C.Y0 - touchPad && y0 < C.Y1 + touchPad;
  };
  const loopOf = (i) => {
    const P = cells[i], n = P.x.length, pid = new Array(n), tin = new Array(n), tout = new Array(n);
    for (let k = 0; k < n; k++) {
      const km = k === 0 ? n - 1 : k - 1, la = P.l[km], lb = P.l[k];
      pid[k] = -1; tin[k] = 0; tout[k] = 0;
      if (la < 0 || lb < 0) continue;
      const ids = [i, la, lb], refl = canon(ids, P.x[k], P.y[k]);
      if (refl < 0) continue;
      const j = J.get(jKey(ids[0], ids[1], ids[2]));
      if (!j) continue;
      const rIn = j.rays.get(eKey(ids[0], ids[1])), rOut = j.rays.get(eKey(ids[0], ids[2]));
      if (!rIn || !rOut) continue;
      if (j.pocket >= 0) { pid[k] = j.pocket * 4 + refl; tin[k] = rIn.t; tout[k] = rOut.t; } // cut back for the pocket
      else { tin[k] = rIn.rho; tout[k] = rOut.rho; }                                        // a small corner cut
    }
    const X = [], Y = [], G = [], Cc = [], B = [];
    for (let k = 0; k < n; k++) {
      const kb = k + 1 === n ? 0 : k + 1;
      if (pid[k] >= 0 && pid[k] === pid[kb]) continue; // the short edge inside a shared pocket
      const e = edgeOf(i, k), fwd = e.from === i;
      const ln = lineOf(e, fwd ? tout[k] : tin[kb], fwd ? tin[kb] : tout[k]), m = ln.x.length;
      for (let q = 0; q < m; q++) {
        const o = fwd ? q : m - 1 - q;
        X.push(ln.x[o]); Y.push(ln.y[o]); G.push(ln.g[o]); Cc.push(ln.c[o]);
        B.push(q === m - 1 || !e.internal ? 1 : 0); // (after an edge's last point: the cut across the corner)
      }
    }
    return { X, Y, G, Cc, B };
  };
  const needed = new Set();
  for (let i = 0; i < E.n; i++) if (cells[i] && touches(cells[i])) needed.add(E.gid[i]);
  for (let i = 0; i < E.n; i++) {
    const P = cells[i];
    if (!P || !needed.has(E.gid[i])) continue;
    let s = byGroup.get(E.gid[i]);
    if (!s) {
      s = { loops: [], kind: 0, h: hash(E.sid[E.gid[i]], C.seed, 211), cx: 0, cy: 0, tx: !(C.mx && E.x[i] === 0), ty: !(C.my && E.y[i] === 0), inr: 0, A: 0, per: 0, n: 0 };
      byGroup.set(E.gid[i], s); solids.push(s);
    }
    s.cx += E.x[i] * ux; s.cy += E.y[i] * uy; s.n++; s.A += area(P);
    for (let k = 0, n = P.x.length; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1; if (!(P.l[k] >= 0 && E.gid[P.l[k]] === E.gid[i])) s.per += Math.hypot(P.x[kb] - P.x[k], P.y[kb] - P.y[k]); }
    if (touches(P)) s.loops.push(loopOf(i));
  }
  for (const s of solids) { s.cx /= s.n; s.cy /= s.n; s.inr = Math.max(0, (2 * s.A) / s.per - g); }
  for (const p of pockets) for (let q = 0; q < p.pieces.length; q++) {
    // a PEBBLE: the piece shrunk by half a joint, its corners cut off twice, its outline pulled in unevenly
    let Q = erode(p.pieces[q], g);
    if (!Q) continue;
    const h = hash(p.h, q, 419), c = centroid(Q);
    for (let it = 0; it < 2; it++) {
      const X = [], Y = [], n = Q.x.length;
      for (let k = 0; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1; X.push((1 - ROUND) * Q.x[k] + ROUND * Q.x[kb], ROUND * Q.x[k] + (1 - ROUND) * Q.x[kb]); Y.push((1 - ROUND) * Q.y[k] + ROUND * Q.y[kb], ROUND * Q.y[k] + (1 - ROUND) * Q.y[kb]); }
      Q = { x: X, y: Y, l: X };
    }
    const f1 = h01(hash(h, 1, 2)) * 6.2832, f2 = h01(hash(h, 3, 4)) * 6.2832, n = Q.x.length, G = new Array(n).fill(0), B = new Array(n).fill(1);
    for (let k = 0; k < n; k++) {
      const dx = Q.x[k] - c[0], dy = Q.y[k] - c[1], th = Math.atan2(dy, dx), f = 1 - LUMP * (0.5 + 0.3 * Math.sin(2 * th + f1) + 0.2 * Math.sin(3 * th + f2));
      Q.x[k] = c[0] + dx * f; Q.y[k] = c[1] + dy * f;
    }
    let per = 0;
    for (let k = 0; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1; per += Math.hypot(Q.x[kb] - Q.x[k], Q.y[kb] - Q.y[k]); }
    solids.push({ loops: [{ X: Q.x, Y: Q.y, G, Cc: G, B }], kind: 1, h, cx: c[0], cy: c[1], tx: true, ty: true, inr: (2 * area(Q)) / per });
  }
  // ── 6. the raster ──
  const cs = C.cs, W = Math.max(2, Math.ceil((C.X1 - C.X0) / cs) + 1), H = Math.max(2, Math.ceil((C.Y1 - C.Y0) / cs) + 1);
  const hgt = new Float32Array(W * H), msk = new Float32Array(W * H);
  const own = new Int32Array(W * H), dst = new Float32Array(W * H).fill(Infinity), lvl = new Float32Array(W * H);
  const dome = C.dome, variety = C.variety, tilt = (variety * TILT * (1 - 0.6 * dome)) / L, wall = 1 - 0.45 * dome;
  const band = C.cw + dome * DOME_REACH * L; // the chamfer reaches this far in from the joint, at most
  // (a) whose cell is it: each outline filled, row by row (a grid point on a shared line goes to one stone only:
  //     both read the same points, and a crossing is worked out from its lower end)
  const xs = [];
  for (let si = 0; si < solids.length; si++) {
    const s = solids[si];
    s.x0 = Infinity; s.y0 = Infinity; s.x1 = -Infinity; s.y1 = -Infinity;
    for (const lp of s.loops) {
      const X = lp.X, Y = lp.Y, n = X.length;
      let y0 = Infinity, y1 = -Infinity;
      for (let k = 0; k < n; k++) { if (Y[k] < y0) y0 = Y[k]; if (Y[k] > y1) y1 = Y[k]; if (X[k] < s.x0) s.x0 = X[k]; if (X[k] > s.x1) s.x1 = X[k]; }
      if (y0 < s.y0) s.y0 = y0; if (y1 > s.y1) s.y1 = y1;
      const j0 = Math.max(0, Math.ceil((y0 - C.Y0) / cs)), j1 = Math.min(H - 1, Math.floor((y1 - C.Y0) / cs));
      for (let gj = j0; gj <= j1; gj++) {
        const py = C.Y0 + gj * cs;
        xs.length = 0;
        for (let k = 0; k < n; k++) {
          const kb = k + 1 === n ? 0 : k + 1;
          let xa = X[k], ya = Y[k], xb = X[kb], yb = Y[kb];
          if (ya === yb) continue;
          if (ya > yb) { xa = X[kb]; ya = Y[kb]; xb = X[k]; yb = Y[k]; }
          if (py >= ya && py < yb) xs.push(xa + ((py - ya) * (xb - xa)) / (yb - ya));
        }
        xs.sort((a, b) => a - b);
        for (let q = 0; q + 1 < xs.length; q += 2) {
          const i0 = Math.max(0, Math.ceil((xs[q] - C.X0) / cs)), i1 = Math.min(W - 1, Math.ceil((xs[q + 1] - C.X0) / cs) - 1);
          for (let gi = i0, o = gj * W + i0; gi <= i1; gi++, o++) own[o] = si + 1;
        }
      }
    }
  }
  // (b) how far inside its stone's inset outline is each cell near it (dst), and the joint floor there (lvl)
  for (let si = 0; si < solids.length; si++) {
    const s = solids[si], id = si + 1;
    for (const lp of s.loops) {
      const X = lp.X, Y = lp.Y, G = lp.G, Cc = lp.Cc, B = lp.B, n = X.length;
      for (let k = 0; k < n; k++) {
        if (!B[k]) continue;
        const kb = k + 1 === n ? 0 : k + 1, ax = X[k], ay = Y[k], ex = X[kb] - ax, ey = Y[kb] - ay, l2 = ex * ex + ey * ey;
        if (l2 < 1e-24) continue;
        const ga = G[k], dg = G[kb] - ga, ca = Cc[k], dc = Cc[kb] - ca, R = (dg > 0 ? ga + dg : ga) + band;
        const i0 = Math.max(0, Math.ceil(((ex < 0 ? ax + ex : ax) - R - C.X0) / cs)), i1 = Math.min(W - 1, Math.floor(((ex > 0 ? ax + ex : ax) + R - C.X0) / cs));
        const j0 = Math.max(0, Math.ceil(((ey < 0 ? ay + ey : ay) - R - C.Y0) / cs)), j1 = Math.min(H - 1, Math.floor(((ey > 0 ? ay + ey : ay) + R - C.Y0) / cs));
        for (let gj = j0; gj <= j1; gj++) {
          const fy = C.Y0 + gj * cs - ay;
          for (let gi = i0, o = gj * W + i0; gi <= i1; gi++, o++) {
            if (own[o] !== id) continue;
            const fx = C.X0 + gi * cs - ax;
            let t = (fx * ex + fy * ey) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = fx - ex * t, qy = fy - ey * t, d = Math.sqrt(qx * qx + qy * qy) - (ga + dg * t);
            if (d < dst[o]) { dst[o] = d; lvl[o] = (ca + dc * t) * EVEN_LVL; }
          }
        }
      }
    }
  }
  // (c) the heights
  const PX = new Float64Array(3), PY = new Float64Array(3), PO = new Float64Array(3);
  for (let si = 0; si < solids.length; si++) {
    const s = solids[si], id = si + 1;
    const i0 = Math.max(0, Math.ceil((s.x0 - C.X0) / cs)), i1 = Math.min(W - 1, Math.floor((s.x1 - C.X0) / cs));
    const j0 = Math.max(0, Math.ceil((s.y0 - C.Y0) / cs)), j1 = Math.min(H - 1, Math.floor((s.y1 - C.Y0) / cs));
    if (i0 > i1 || j0 > j1) continue;
    // the face: 1 to 3 tilted planes (the lowest counts: creases between them, off the middle), each stone a bit
    // prouder or lower
    const h2 = s.h, rise = (h2 & 0x3ff) / 1024, chink = s.kind === 1, uf = ((h2 >>> 10) & 0x3ff) / 1024;
    const nf = chink ? 1 : uf < 0.3 ? 1 : uf < 0.8 ? 2 : 3, a0 = h01(hash(h2, 1, 7)) * 6.2832;
    for (let q = 0; q < 3; q++) {
      const a = a0 + q * (1.6 + 1.4 * h01(hash(h2, 3, q))), m = tilt * (0.55 + 0.6 * h01(hash(h2, 4, q)));
      PX[q] = s.tx ? Math.cos(a) * m : 0; PY[q] = s.ty ? Math.sin(a) * m : 0;
      PO[q] = q >= nf ? 1e9 : q === 0 ? 0 : variety * 0.07 * (h01(hash(h2, 5, q)) - 0.25);
    }
    const base = 1 - variety * 0.3 * rise - 0.12 * variety;
    // the chamfer: its set width, but never more than most of a small stone's own half-width
    const cw = Math.min(C.cw, Math.max(1.2 * C.s, 0.7 * (s.inr || 0))), cwTight = Math.min(cw, CHAMFER_SAMPLES * C.s) - cw;
    const crownW = cw + dome * DOME_REACH * L, bulgeR2 = 0.6 * L * L;
    for (let gj = j0; gj <= j1; gj++) {
      const ry = C.Y0 + gj * cs - s.cy;
      for (let gi = i0, o = gj * W + i0; gi <= i1; gi++, o++) {
        if (own[o] !== id) continue;
        const e = dst[o], fl = lvl[o];
        if (!(e > 0)) { hgt[o] = fl; continue; } // in the joint
        const rx = C.X0 + gi * cs - s.cx;
        let p = rx * PX[0] + ry * PY[0];
        if (nf > 1) { const p1 = rx * PX[1] + ry * PY[1] + PO[1]; if (p1 < p) p = p1; if (nf > 2) { const p2 = rx * PX[2] + ry * PY[2] + PO[2]; if (p2 < p) p = p2; } }
        let top = base + p;
        if (chink) top = top * 0.5 + CHINK_TOP; // level with or a little below its neighbours, and flatter
        // (along a nearly closed joint the chamfer is as narrow as the board can carve)
        const ts = e / (cw + cwTight * (fl / EVEN_LVL)), shoulder = 0.75 * ease(ts) + 0.25 * smooth(ts);
        let prof = shoulder;
        if (dome > 0) {
          const bulge = 1 - Math.min(1, (rx * rx + ry * ry) / bulgeR2);
          prof = wall * shoulder + (1 - wall) * ease(e / crownW);
          top -= dome * 0.22 * (1 - bulge);
        }
        hgt[o] = prof >= 1 ? top : fl + (top - fl) * prof; msk[o] = prof;
      }
    }
  }
  if (_stats.onBake) _stats.onBake(solids, C); // (lab probes only)
  let onBoard = 0, withChink = 0;
  for (const j of J.values()) if (!j.flat && j.x > C.X0 && j.x < C.X1 && j.y > C.Y0 && j.y < C.Y1) { onBoard++; if (j.pocket >= 0) withChink++; }
  return { X0: C.X0, Y0: C.Y0, inv: 1 / cs, W, H, hgt, msk, onBoard, withChink, solids: solids.length, pockets: pockets.length };
}

// ── per board: the baked wall, kept ─────────────────────────────────────────────────────────
const _byParams = new WeakMap();
const _recent = []; // [{ key, st }]: the last few boards (the fit range and the heightmap pass the same board twice)
export const _stats = { bakes: 0, lastMs: 0, last: null, onBake: null }; // read by the lab's probes (timing, counts)

function stateFor(params, aspect) {
  const hit = _byParams.get(params);
  if (hit && hit.aspect === aspect) return hit;
  const t = params.tweaks ?? {};
  const sym = textureSymmetryOf(params); // the TEXTURE's fold: what su / sv were folded by
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const zoom = params.mapZoom || 1, ox = params.seedOffsetX || 0, oy = params.seedOffsetY || 0;
  const mx = 0.5 + (params.symOffsetX || 0), my = 0.5 + (params.symOffsetY || 0);
  const scale = Number(params.scale) > 0 ? Number(params.scale) : 3.7;
  const L = ((t.stoneSize ?? 1.0) * SPACING) / scale;
  const course = t.coursing ?? 0.0, sx = Math.sqrt(1 + ROW_STRETCH * course);
  const s = aspect / (zoom * Math.max(1, (params.nx ?? 141) - 1)); // one sample of the board's own mesh, world units
  const warp = WARP * L * (Number.isFinite(params.warpIntensity) ? params.warpIntensity : 0);
  // the board in world units (core/terrain.js foldUV: zu = 0.5 + (u - 0.5 + offset) / zoom; a mirrored axis = the
  // distance from its line, in true board proportions)
  const za = 0.5 + (-0.5 + ox) / zoom, zb = 0.5 + (0.5 + ox) / zoom, wa = 0.5 + (-0.5 + oy) / zoom, wb = 0.5 + (0.5 + oy) / zoom;
  let pad = 4 * s + warp, cs = s / 2;
  const cellsAt = ((aspect / zoom + 2 * pad) / cs) * ((1 / zoom + 2 * pad) / cs);
  if (cellsAt > MAX_CELLS) cs *= Math.sqrt(cellsAt / MAX_CELLS);
  pad = Math.ceil(pad / cs) * cs; // whole grid cells: a mirror line then lies ON a row of grid points
  const X0 = (fx ? 0 : za * aspect) - pad, X1 = (fx ? Math.max(Math.abs(za - mx), Math.abs(zb - mx)) : zb) * aspect + pad;
  const Y0 = (fy ? 0 : wa) - pad, Y1 = (fy ? Math.max(Math.abs(wa - my), Math.abs(wb - my)) : wb) + pad;
  const C = {
    seed: Number.isFinite(params.seed) ? params.seed | 0 : 42, L, sx, sy: 1 / sx, mix: t.sizeMix ?? 0.8, course, mx: fx, my: fy,
    X0, X1, Y0, Y1, cs, s,
    g: Math.max((t.jointWidth ?? 0.05) * L * 0.5, JOINT_SAMPLES * s), cw: Math.max((t.edgeChamfer ?? 0.05) * L, CHAMFER_SAMPLES * s),
    gmin: JOINT_SAMPLES * s, even: t.jointEven ?? 0.5, chink: t.chinkStones ?? 0.75, dome: t.faceDome ?? 0.0, variety: t.stoneVariety ?? 0.5,
  };
  const key = JSON.stringify(C);
  let grid = null;
  for (const r of _recent) if (r.key === key) grid = r.grid;
  if (!grid) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    grid = bake(C);
    _stats.bakes++; _stats.lastMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    _stats.last = { onBoard: grid.onBoard, withChink: grid.withChink, solids: grid.solids, pockets: grid.pockets, W: grid.W, H: grid.H };
    _recent.unshift({ key, grid });
    if (_recent.length > 4) _recent.pop();
  }
  const st = { aspect, grid, kx: aspect / (fx ? 2 : 1), ky: 1 / (fy ? 2 : 1), fx, fy, L, warp, grain: t.grain ?? 0.4 };
  _byParams.set(params, st);
  return st;
}

let _lastParams = null, _lastAspect = NaN, _lastSt = null;

export const fn = (su, sv, aspect, params, noiseRefs) => {
  let st = _lastSt;
  if (params !== _lastParams || aspect !== _lastAspect) { st = _lastSt = stateFor(params, aspect); _lastParams = params; _lastAspect = aspect; }
  const G = st.grid, L = st.L;
  let x = su * st.kx, y = sv * st.ky;
  const lx = x / L, ly = y / L;
  // a slight low-frequency bend, so long joints are not ruler-straight (Warp); none at a mirror line
  if (st.warp > 0) {
    const w = st.warp * (st.fx ? smooth(lx / 0.8) : 1) * (st.fy ? smooth(ly / 0.8) : 1);
    if (w > 0) {
      const nw = noiseRefs.noiseWarp;
      x += nw.noise2(lx * 0.35 + 5, ly * 0.35 + 1) * w; y += nw.noise2(lx * 0.35 + 2, ly * 0.35 + 8) * w;
    }
  }
  let gx = (x - G.X0) * G.inv, gy = (y - G.Y0) * G.inv;
  const W = G.W, H = G.H;
  gx = gx < 0 ? 0 : gx > W - 1.000001 ? W - 1.000001 : gx; gy = gy < 0 ? 0 : gy > H - 1.000001 ? H - 1.000001 : gy;
  const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, o = j * W + i;
  const hg = G.hgt, a = hg[o], b = hg[o + 1], c = hg[o + W], d = hg[o + W + 1];
  let h = a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy;
  if (st.grain > 0) {
    const mk = G.msk, ma = mk[o], mb = mk[o + 1], mc = mk[o + W], md = mk[o + W + 1];
    const m = ma + (mb - ma) * fx + (mc + (md - mc) * fx - ma - (mb - ma) * fx) * fy;
    if (m > 0) { const nf = noiseRefs.noiseFine; h += st.grain * m * (nf.fbm(lx * 9, ly * 9, 2) * 0.035 + nf.noise2(lx * 23 + 3, ly * 23 + 7) * 0.02); }
  }
  return h;
};
