/**
 * Faceted Stone v3 (Filter Lab prototype, 2026-12-26) -- a stone WALL relief built as EXPLICIT GEOMETRY, baked once
 * per board: flat angular stones of mixed sizes, a thin dark joint everywhere, and small CHINK STONES wedged into
 * most of the corners where three stones meet (one, two or three to a pocket).
 * Fred, after three rounds of the per-sample technique (protos/faceted-v2.js): "hard to do right... change the
 * technique then", "more small stones in most corners".
 *
 * How it is built (bake(), once per board + settings, kept like core/noise/leaf-veins.js keeps its vein field):
 *   1. SITES: Poisson-disc points with a radius each (Size Mix), thrown tile by tile. A tile's points depend only on
 *      the tile's own number and on its neighbour tiles of an earlier phase (4 phases, a 2 x 2 colouring), so the
 *      wall is one fixed drawing of the whole plane: panning / zooming the map or resizing the board shows another
 *      part of the SAME wall (the padding below is what makes that hold; checked: the polygons of a panned, a
 *      zoomed and a wider board are the same numbers where the boards overlap). Then LLOYD_STEPS relaxation steps.
 *   2. STONES: the cells of the POWER diagram of those points (weight = radius squared), as real convex polygons.
 *      Coursing stretches the layout sideways and pulls the points towards rows.
 *      Symmetry (Mirror X / Y / Radial): the POINTS are mirrored before the diagram is built, and the line itself is
 *      covered by a chain of points ON it, so the polygons are mirror images: the chain's stones straddle the line,
 *      whole, and no joint runs along it. A mirrored axis is measured in true board proportions (the stones are not
 *      squeezed to half width, as su alone would make them).
 *   3. CHINK POCKETS: at a meeting point of three stones (Chink Stones = the share of them), the corners are cut
 *      back by a straight line each: the pocket is the triangle between the three cuts. Mostly ONE stone (the
 *      biggest) gives up its corner and the other two lose little, so the stones stay angular. Two meeting points
 *      joined by a short edge share ONE four-sided pocket. A pocket is split into 1 to 3 small convex polygons (a
 *      little Voronoi of points inside it). A pocket whose chink would be too small to carve is not cut at all.
 *   4. JOINTS: every polygon (stone or chink) is inset by half the joint width with rounded corners (an exact polygon
 *      offset: shrink by joint/2 + radius, grow back by the radius). The corners open into small voids.
 *   5. RASTER: a height grid at 2x the board's sample density. Each polygon: a face of two tilted planes meeting in
 *      a crease (or a pillow, Face Dome), brought down to the joint floor (0) by a chamfer measured with the EXACT
 *      distance to that polygon's own rounded outline. fn() reads the grid with bilinear interpolation, so the
 *      height is continuous everywhere, and nothing is thinner than the board's mesh can draw: the joint is at
 *      least 1.6 samples wide, a chamfer at least 1.5, and a chink narrower than about 4.5 samples is not made.
 *   The fine Grain is added per sample (not baked): moving the Grain slider does not re-bake.
 *
 * Graduating it: no import to change (it uses none).
 */
export const id = 'facetedV3';
export const label = 'Faceted Stone v3';
export const cMultiplier = 2.5;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, the 0.5 / 99.5
// percentiles (0.000 / 0.943-0.955)
export const nominalRange = [0.0, 0.95];

export const tweaks = [
  { key: 'stoneSize',    label: 'Stone Size',    default: 1.0,  min: 0.5, max: 2.5,  step: 0.05, desc: 'Average size of the stones' },
  { key: 'sizeMix',      label: 'Size Mix',      default: 0.8,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Mix of big and small stones (0 = all about the same size)' },
  { key: 'coursing',     label: 'Coursing',      default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Lay the stones in rows, wider than tall (0 = random rubble)' },
  { key: 'jointWidth',   label: 'Joint Width',   default: 0.05, min: 0.0, max: 0.3,  step: 0.01, desc: 'Width of the dark joint between stones (never thinner than the board can carve)' },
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
const R_MIN = 0.55, R_SPAN = 1.1; // a stone's size at Size Mix 1: R_MIN .. R_MIN + R_SPAN times the mean (skewed small)
const LLOYD_STEPS = 1, LLOYD_MOVE = 0.7;
const REACH = 4.5;         // a cell's first box and neighbour search, layout units
const PAD_FINAL = 4;       // cells are built for points this far round the baked rectangle
const PAD_STEP = 3.5;      // one relaxation step spreads this far
const PAD_TILES = 3;       // a tile's darts depend on tiles up to 3 away (the 4 phases)
const ROW_STRETCH = 1.2;   // a fully coursed stone is 1 + this times wider than tall
const ROW_PULL = 0.75;     // how far Coursing 1 pulls a point to its row
const CORNER_R = 0.035;    // a stone's corner radius, layout units
const CHINK_R = 0.025;     // a chink's, at least
const CHINK_ROUND = 0.3;   // ... and at least this share of its own half-width (a pebble: no sharp tips)
const CHINK_TOP = 0.4;     // a chink's face = half a stone's own height + this (level with or a little below its neighbours)
const CUT0 = 0.38, CUT1 = 0.3;  // how far a corner is cut back for a chink: CUT0 + CUT1 x Chink Stones, layout units
const CUT_VARY = 0.5;      // ... times 1 +- half of this, edge by edge
const CUT_BIGGEST = 0.7;   // how often it is the biggest of the three stones that gives up its corner (else any)
const CUT_OTHERS = 0.5;    // how far the edge between the other two is cut back, as a share
const CUT_SHARE = 0.85;    // the pockets at an edge's two ends take no more than this share of it between them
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
  const X = [], Y = [], Rr = [], Sid = [];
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
  const radius = (u) => 0.5 * (1 + C.mix * (R_MIN + R_SPAN * u * Math.sqrt(u) - 1));
  const put = (x, y, r, sid) => {
    const s = X.length; X.push(x); Y.push(y); Rr.push(r); Sid.push(sid);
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
        if (v >= lo && v < hi && !(k === 0 && (dir < 0 || (!alongY && C.mx)))) put(alongY ? 0 : v, alongY ? v : 0, rOf(k), hash(k, C.seed, salt + 1));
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
    for (let d = 0; d < radii.length; d++) {
      const r = radii[d];
      for (let t = 0; t < TRIES; t++) {
        let x = (i + rnd()) * TILE, y = (j + rnd()) * TILE;
        if (C.course > 0) y += (Math.round(y) - y) * ROW_PULL * C.course; // rows on whole numbers (row 0 on the Mirror Y line)
        // its whole circle stays on its own side of a mirror line
        if (C.mx && x < CLEAR * r) x = CLEAR * r;
        if (C.my && y < CLEAR * r) y = CLEAR * r;
        if (!free(x, y, r)) continue;
        put(x, y, r, hash(i, j, C.seed + 7919 * (d + 1)));
        break;
      }
    }
  }
  return { x: X, y: Y, r: Rr, sid: Sid };
}

/** The points and their mirror images near the lines, with a neighbour grid. Originals keep their index. */
function expand(S, C) {
  const n = S.x.length, x = S.x.slice(), y = S.y.slice(), w = S.r.map((r) => r * r), sid = S.sid.slice();
  const pX = new Int32Array(n * 4).fill(-1), pY = new Int32Array(n * 4).fill(-1);
  if (C.mx || C.my) {
    for (let i = 0; i < n; i++) {
      const idx = [[i, -1], [-1, -1]]; // idx[rx][ry]
      const nearX = C.mx && S.x[i] < REACH + 1.5, nearY = C.my && S.y[i] < REACH + 1.5;
      const add = (px, py) => { x.push(px); y.push(py); w.push(w[i]); sid.push(sid[i]); return x.length - 1; };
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
  return { n, x, y, w, sid, pX, pY, x0, y0, bw, bh, buckets, wMax };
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
      const P = cellOf(i, E);
      if (!P) continue;
      const c = centroid(P);
      if ((C.mx && S.x[i] === 0) || (C.my && S.y[i] === 0)) continue; // a mirror line's chain stays as it is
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
  // ── 3. meeting points, pockets, chinks ──
  const eps = 1e-9 * L, J = new Map();
  const canon = (ids, vx, vy) => { // a meeting point past a mirror line = its mirror image's
    let refl = 0;
    if (C.mx && vx < -eps) { ids[0] = E.pX[ids[0]]; ids[1] = E.pX[ids[1]]; ids[2] = E.pX[ids[2]]; refl |= 1; }
    if (C.my && vy < -eps) { ids[0] = E.pY[ids[0]]; ids[1] = E.pY[ids[1]]; ids[2] = E.pY[ids[2]]; refl |= 2; }
    return ids[0] < 0 || ids[1] < 0 || ids[2] < 0 ? -1 : refl;
  };
  if (C.chink > 0) for (let i = 0; i < E.n; i++) {
    const P = cells[i];
    if (!P) continue;
    const n = P.x.length;
    for (let k = 0; k < n; k++) {
      const km = k === 0 ? n - 1 : k - 1, kp = k + 1 === n ? 0 : k + 1, la = P.l[km], lb = P.l[k], vx = P.x[k], vy = P.y[k];
      if (la < 0 || lb < 0 || (C.mx && vx < -eps) || (C.my && vy < -eps)) continue;
      const key = jKey(i, la, lb);
      let j = J.get(key);
      if (!j) { j = { key, x: vx, y: vy, ids: [i, la, lb], rays: new Map(), pocket: -1 }; J.set(key, j); }
      const ray = (other, lab, k2, l2a, l2b) => {
        const ek = eKey(i, lab);
        if (j.rays.has(ek)) return;
        const dx = P.x[k2] - vx, dy = P.y[k2] - vy, len = Math.hypot(dx, dy);
        const there = l2a >= 0 && l2b >= 0 && !(C.mx && P.x[k2] < eps) && !(C.my && P.y[k2] < eps); // a plain meeting point at the far end
        j.rays.set(ek, { ek, a: i, b: lab, ux: len > 0 ? dx / len : 0, uy: len > 0 ? dy / len : 0, len, far: there ? jKey(i, l2a, l2b) : null, t: 0 });
      };
      ray(kp, lb, kp, lb, P.l[kp]);
      ray(km, la, km, P.l[km === 0 ? n - 1 : km - 1], la);
    }
  }
  const solids = [];
  const g = C.g, minCore = Math.max(CHINK_MIN * C.s, CHINK_MIN_L * L);
  const pockets = [];
  if (C.chink > 0) {
    const cut = L * (CUT0 + CUT1 * C.chink), mergeLen = MERGE_LEN * L;
    for (const j of J.values()) {
      // (no meeting point lies ON a mirror line: the line is inside the stones of its chain)
      j.ok = j.rays.size === 3 && !(C.mx && Math.abs(j.x) <= eps) && !(C.my && Math.abs(j.y) <= eps);
      if (!j.ok) continue;
      const s = [E.sid[j.ids[0]], E.sid[j.ids[1]], E.sid[j.ids[2]]].sort((p, q) => p - q);
      j.h = hash(s[0], s[1], hash(s[2], C.seed, 911));
      j.want = h01(j.h) < C.chink;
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
        // d: how far this meeting point would like to cut back along the edge
        r.d = cut * (0.7 + 0.6 * h01(hash(j.h, 3, 5))) * (1 - CUT_VARY / 2 + CUT_VARY * h01(hr)) * (r.a !== big && r.b !== big ? keep : 1);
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
        const d2 = fr ? (far.active ? fr.d : 0) : d, room = CUT_SHARE * r.len;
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
      let n = A > 5 * unit && u < 0.6 ? 3 : A > 2.4 * unit && u < 0.85 ? 2 : 1;
      // its long direction (the farthest pair of corners)
      let best = 0, ax = 1, ay = 0;
      for (let a = 0; a < P.x.length; a++) for (let b = a + 1; b < P.x.length; b++) { const dx = P.x[b] - P.x[a], dy = P.y[b] - P.y[a], d = dx * dx + dy * dy; if (d > best) { best = d; ax = dx; ay = dy; } }
      const len = Math.sqrt(best), ang = Math.atan2(ay, ax) + (h01(hash(h, 31, 37)) - 0.5) * 0.9;
      for (; n > 1; n--) {
        const seeds = [];
        for (let q = 0; q < n; q++) {
          const a = n === 2 ? ang + q * Math.PI : ang + q * 2.0944 + 0.5, d = (n === 2 ? 0.22 : 0.2) * len * (0.8 + 0.4 * h01(hash(h, 41 + q, 43)));
          seeds.push([c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]);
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
        j.done = o.done = true;
        const pts = [];
        for (const m of [j, o]) for (const r of m.rays.values()) if (r.ek !== j.short.ek) pts.push([m.x + r.ux * r.t, m.y + r.uy * r.t]);
        addPocket([j, o], pts, (j.x + o.x) / 2, (j.y + o.y) / 2, j.h ^ o.h);
        continue;
      }
      if (!j.want) continue;
      j.done = true;
      const pts = [];
      for (const r of j.rays.values()) pts.push([j.x + r.ux * r.t, j.y + r.uy * r.t]);
      addPocket([j], pts, j.x, j.y, j.h);
    }
  }
  // ── 4. the solids: every polygon inset by half the joint, corners rounded ──
  const solid = (P, r, kind, h, cx, cy, tx, ty) => {
    const A = area(P); let per = 0;
    for (let k = 0, n = P.x.length; k < n; k++) { const kb = k + 1 === n ? 0 : k + 1; per += Math.hypot(P.x[kb] - P.x[k], P.y[kb] - P.y[k]); }
    const inr = Math.max(0, (2 * A) / per - g); // about the solid's inradius
    if (kind === 1) r = Math.max(r, CHINK_ROUND * inr); // a chink is a pebble: its sharp tips are rounded off
    let Q = null, rr = r;
    for (const tryR of [r, r / 2, 0]) { Q = erode(P, g + tryR); rr = tryR; if (Q) break; }
    if (!Q) return;
    solids.push({ Q, r: rr, kind, h, cx, cy, tx, ty, inr });
  };
  for (let i = 0; i < E.n; i++) {
    let P = cells[i];
    if (!P) continue;
    const n = P.x.length;
    if (pockets.length) {
      // cut back the corners that belong to a pocket: a run of them is replaced by the cut line's two ends
      const pid = new Array(n), tIn = new Array(n), tOut = new Array(n);
      let any = false;
      for (let k = 0; k < n; k++) {
        const km = k === 0 ? n - 1 : k - 1, la = P.l[km], lb = P.l[k];
        pid[k] = -1;
        if (la < 0 || lb < 0) continue;
        const ids = [i, la, lb], refl = canon(ids, P.x[k], P.y[k]);
        if (refl < 0) continue;
        const j = J.get(jKey(ids[0], ids[1], ids[2]));
        if (!j || j.pocket < 0) continue;
        const rIn = j.rays.get(eKey(ids[0], ids[1])), rOut = j.rays.get(eKey(ids[0], ids[2]));
        if (!rIn || !rOut) continue;
        pid[k] = j.pocket * 4 + refl; tIn[k] = rIn.t; tOut[k] = rOut.t; any = true;
      }
      if (any) {
        let k0 = -1;
        for (let k = 0; k < n; k++) if (pid[k] < 0 || pid[k] !== pid[k === 0 ? n - 1 : k - 1]) { k0 = k; break; }
        if (k0 >= 0) {
          const X = [], Y = [], Lb = [];
          for (let c = 0; c < n;) {
            const k = (k0 + c) % n;
            if (pid[k] < 0) { X.push(P.x[k]); Y.push(P.y[k]); Lb.push(0); c++; continue; }
            let m = 1;
            while (c + m < n && pid[(k + m) % n] === pid[k]) m++;
            const kl = (k + m - 1) % n, kprev = (k + n - 1) % n, knext = (kl + 1) % n;
            let dx = P.x[kprev] - P.x[k], dy = P.y[kprev] - P.y[k], len = Math.hypot(dx, dy) || 1;
            X.push(P.x[k] + (dx / len) * tIn[k]); Y.push(P.y[k] + (dy / len) * tIn[k]); Lb.push(0);
            dx = P.x[knext] - P.x[kl]; dy = P.y[knext] - P.y[kl]; len = Math.hypot(dx, dy) || 1;
            X.push(P.x[kl] + (dx / len) * tOut[kl]); Y.push(P.y[kl] + (dy / len) * tOut[kl]); Lb.push(0);
            c += m;
          }
          P = { x: X, y: Y, l: Lb };
        }
      }
    }
    solid(P, CORNER_R * L, 0, hash(E.sid[i], C.seed, 211), E.x[i] * ux, E.y[i] * uy, !(C.mx && E.x[i] === 0), !(C.my && E.y[i] === 0));
  }
  for (const p of pockets) for (let q = 0; q < p.pieces.length; q++) {
    const c = centroid(p.pieces[q]);
    solid(p.pieces[q], CHINK_R * L, 1, hash(p.h, q, 419), c[0], c[1], true, true);
  }
  // ── 5. the raster ──
  const cs = C.cs, W = Math.max(2, Math.ceil((C.X1 - C.X0) / cs) + 1), H = Math.max(2, Math.ceil((C.Y1 - C.Y0) / cs) + 1);
  const hgt = new Float32Array(W * H), msk = new Float32Array(W * H);
  const dome = C.dome, variety = C.variety, tilt = (variety * TILT * (1 - 0.6 * dome)) / L, wall = 1 - 0.45 * dome;
  const ENX = new Float64Array(64), ENY = new Float64Array(64), ENC = new Float64Array(64);
  for (const s of solids) {
    const Q = s.Q, n = Math.min(64, Q.x.length), r = s.r;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const kb = k + 1 === n ? 0 : k + 1, ex = Q.x[kb] - Q.x[k], ey = Q.y[kb] - Q.y[k], len = Math.hypot(ex, ey) || 1;
      ENX[k] = ey / len; ENY[k] = -ex / len; ENC[k] = ENX[k] * Q.x[k] + ENY[k] * Q.y[k];
      if (Q.x[k] < x0) x0 = Q.x[k]; if (Q.x[k] > x1) x1 = Q.x[k]; if (Q.y[k] < y0) y0 = Q.y[k]; if (Q.y[k] > y1) y1 = Q.y[k];
    }
    const i0 = Math.max(0, Math.ceil((x0 - r - C.X0) / cs)), i1 = Math.min(W - 1, Math.floor((x1 + r - C.X0) / cs));
    const j0 = Math.max(0, Math.ceil((y0 - r - C.Y0) / cs)), j1 = Math.min(H - 1, Math.floor((y1 + r - C.Y0) / cs));
    if (i0 > i1 || j0 > j1) continue;
    // the face: two tilted planes meeting in a crease, each stone a bit prouder or lower
    const h2 = s.h, rise = (h2 & 0x3ff) / 1024, a1 = (((h2 >>> 10) & 0x3ff) / 1024) * 6.2832, a2 = a1 + 1.6 + ((h2 >>> 20) / 4096) * 3.0;
    const c1x = s.tx ? Math.cos(a1) * tilt : 0, c1y = s.ty ? Math.sin(a1) * tilt : 0, c2x = s.tx ? Math.cos(a2) * tilt : 0, c2y = s.ty ? Math.sin(a2) * tilt : 0;
    const base = 1 - variety * 0.3 * rise - 0.12 * variety, chink = s.kind === 1;
    // the chamfer: its set width, but never more than most of a small stone's own half-width
    const cw = Math.min(C.cw, Math.max(1.2 * C.s, 0.7 * (s.inr || 0)));
    const crownW = cw + dome * DOME_REACH * L, bulgeR2 = 0.6 * L * L;
    for (let gj = j0; gj <= j1; gj++) {
      const py = C.Y0 + gj * cs, row = gj * W;
      for (let gi = i0; gi <= i1; gi++) {
        const px = C.X0 + gi * cs;
        let m = -Infinity;
        for (let k = 0; k < n; k++) { const d = ENX[k] * px + ENY[k] * py - ENC[k]; if (d > m) m = d; }
        if (m >= r) continue;
        let e;
        if (m <= 0) e = r - m; // inside the core: exact
        else {
          // in the rounded band: the exact distance to the core polygon
          let d2 = Infinity;
          for (let k = 0; k < n; k++) {
            if (ENX[k] * px + ENY[k] * py - ENC[k] <= 0) continue;
            const kb = k + 1 === n ? 0 : k + 1, ex = Q.x[kb] - Q.x[k], ey = Q.y[kb] - Q.y[k], fx = px - Q.x[k], fy = py - Q.y[k];
            let t = (fx * ex + fy * ey) / (ex * ex + ey * ey || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = fx - ex * t, qy = fy - ey * t, q2 = qx * qx + qy * qy;
            if (q2 < d2) d2 = q2;
          }
          if (d2 >= r * r) continue;
          e = r - Math.sqrt(d2);
        }
        const rx = px - s.cx, ry = py - s.cy;
        const p1 = rx * c1x + ry * c1y, p2 = rx * c2x + ry * c2y + 0.03 * variety;
        let top = base + (p1 < p2 ? p1 : p2);
        if (chink) top = top * 0.5 + CHINK_TOP; // level with or a little below its neighbours, and flatter
        const ts = e / cw, shoulder = 0.75 * ease(ts) + 0.25 * smooth(ts);
        let prof = shoulder;
        if (dome > 0) {
          const bulge = 1 - Math.min(1, (rx * rx + ry * ry) / bulgeR2);
          prof = wall * shoulder + (1 - wall) * ease(e / crownW);
          top -= dome * 0.22 * (1 - bulge);
        }
        hgt[row + gi] = top * prof; msk[row + gi] = prof;
      }
    }
  }
  if (_stats.onBake) _stats.onBake(solids, C); // (lab probes only)
  let onBoard = 0, withChink = 0;
  for (const j of J.values()) if (j.x > C.X0 && j.x < C.X1 && j.y > C.Y0 && j.y < C.Y1) { onBoard++; if (j.pocket >= 0) withChink++; }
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
  const fx = params.symmetry === 'x' || params.symmetry === 'radial', fy = params.symmetry === 'y' || params.symmetry === 'radial';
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
    chink: t.chinkStones ?? 0.75, dome: t.faceDome ?? 0.0, variety: t.stoneVariety ?? 0.5,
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
