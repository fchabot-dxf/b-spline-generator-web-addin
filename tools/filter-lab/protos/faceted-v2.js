/**
 * Faceted Stone v2 (Filter Lab prototype, 2026-12-26) -- a stone WALL relief: many stones of mixed sizes with straight
 * broken edges, rounded corners and crisp, narrow, even joints. Fred's rework of 'faceted' (core/noise/faceted.js, which
 * stays as it is: old boards keep their look).
 *
 * How it is built (all per sample, no state):
 *   - a jittered point lattice, optionally COURSED (rows: stones wider than tall, small vertical jitter, each row slid
 *     sideways by its own amount, and vertical distance counting up to 3x: a stone then belongs to its row, the joints
 *     between rows run near level and step a little from stone to stone, as in a roughly coursed wall);
 *   - the stones are the cells of a POWER diagram of those points (a Voronoi diagram where each point has a weight):
 *     every edge is a straight line, and the weights give big and small stones (Size Mix);
 *   - the distance to a stone's edge lines is EXACT (not the usual f2 - f1 Worley gap, whose width changes along the
 *     joint). The points are searched 5 x 5 lattice cells around the sample, enough for every edge that can reach it
 *     (see SEARCH below): no joint ever stops at a lattice-cell border;
 *   - corners are rounded by combining the distances to all edge lines within the corner radius;
 *   - JOINTS (round 2, Fred: "sometimes the joint isn't even visible, and it's at corners that it shows"): along an
 *     edge two stones TOUCH -- a hairline (Edge Gap) in a shallow chamfer, mostly just the step from one face to the
 *     next. The visible gaps are the VOIDS the rounded corners leave where three or more stones meet: wedge shaped,
 *     shallow at their tips, full depth in the middle. Joint Width sets how far the corners open;
 *   - CHINK STONES (round 2, Fred: "little chips inserted"): small wedge stones fitted exactly where three stones
 *     meet. Around a meeting point the three nearest stones' power values are nearly equal; the chink is the
 *     triangle where they differ by less than a set amount -- its three edges cut the three stones' corners off
 *     (the big stones give way), so it sits flush in the wall with its own straight outline, a groove all round and
 *     a slightly lower face of its own. Which meeting points get one, and how big, comes from a hash of the three
 *     stones; some are split in two along one of the big stones' edges (a small cluster). Built from the sorted
 *     power values only, so it is the same from every side and mirrors with the wall;
 *   - optional pebbles in the joints, and a fine grain on the faces;
 *   - the mirror lines (Symmetry Mirror X / Mirror Y / Radial: su = 0 / sv = 0) are built in, not blended: the point
 *     set itself is symmetric about them (the point of the lattice cell on a line sits ON the line, the points
 *     beyond it are the mirror images of the points on this side), so the stones there straddle the line, whole
 *     and symmetric, and no joint runs along it. (mirror-seam.js blends a filter with its reflection: on a wall
 *     that draws ghost joints in the band.) With Symmetry None the lattice is plain.
 *
 * Graduating it: the import below becomes './cells.js' (used unchanged).
 */
import { cells } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/cells.js';

export const id = 'facetedV2';
export const label = 'Faceted Stone v2';
export const cMultiplier = 2.5;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, the 0.5 / 99.5 percentiles
export const nominalRange = [0.07, 0.95]; // p0.5 0.071 .. 0.080 (most gaps are shallow now), p99.5 0.940 .. 0.956

const LATTICE = 3.0;      // lattice cells per filter unit at Stone Size 1 (about 3x the stones of 'faceted')
const ROW_STRETCH = 0.35; // a fully coursed stone is this much wider than tall
const WEIGHT_MAX = 1.0;   // power weight span at Size Mix 1, in lattice cells squared
const SHOULDER = 0.10;    // width of the crisp shoulder at the joint, in lattice cells
const DOME_REACH = 0.2;   // how far in from the joint a full dome's edge keeps rounding, in lattice cells

export const tweaks = [
  { key: 'stoneSize',    label: 'Stone Size',     default: 1.0,  min: 0.4, max: 2.5,  step: 0.05, desc: 'Average size of the stones' },
  { key: 'sizeMix',      label: 'Size Mix',       default: 0.85, min: 0.0, max: 1.0,  step: 0.05, desc: 'Mix of big and small stones (0 = all about the same size)' },
  { key: 'coursing',     label: 'Coursing',       default: 0.4,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Lay the stones in rows (0 = random rubble, 1 = level courses)' },
  { key: 'jointWidth',   label: 'Joint Width',    default: 0.08, min: 0.0, max: 0.4,  step: 0.01, desc: 'How far the gaps open at the corners, where stones meet (along an edge the stones touch)' },
  { key: 'edgeGap',      label: 'Edge Gap',       default: 0.012, min: 0.0, max: 0.1, step: 0.002, desc: 'Hairline between two touching stones (0 = none: only the step from one face to the next)' },
  { key: 'faceDome',     label: 'Face Dome',      default: 0.15, min: 0.0, max: 1.0,  step: 0.05, desc: 'Stone faces: 0 = flat and broken, 1 = domed' },
  { key: 'cornerRound',  label: 'Corner Rounding', default: 0.14, min: 0.0, max: 0.4, step: 0.01, desc: 'Rounds the corners of the stones (0 = sharp)' },
  { key: 'stoneVariety', label: 'Stone Variety',  default: 0.5,  min: 0.0, max: 1.0,  step: 0.05, desc: 'How much each stone tilts and stands prouder or lower than its neighbours' },
  { key: 'chinkStones',  label: 'Chink Stones',   default: 0.35, min: 0.0, max: 1.0,  step: 0.05, desc: 'Small wedge stones fitted where the big stones meet, singly or in small clusters (0 = none)' },
  { key: 'jointChips',   label: 'Joint Chips',    default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Gravel: small pebbles in the open gaps (best with a wide Joint Width)' },
  { key: 'edgeWobble',   label: 'Edge Wobble',    default: 0.6,  min: 0.0, max: 1.0,  step: 0.05, desc: 'How irregular the broken edges are (0 = ruler straight)' },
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
const R = 2, MIRRORED = 3, N = (2 * R + 1) * (2 * R + 1 + MIRRORED);
const JOINT_OPEN = 1.0;   // corner radius added per unit of Joint Width
const CHINK_GROOVE = 0.65; // depth of the groove round a chink, as a share of the stone height
const ARRIS = 0.14;       // depth of the chamfer between two touching flat stones, as a share of the stone height
const PX = new Float64Array(N), PY = new Float64Array(N), PW = new Float64Array(N);
const CX = new Int32Array(N), CY = new Int32Array(N);

const ease = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t)); // steep at the start, level at the top
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t)); // level at both ends: the joint floor meets the stone without a crease

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const stoneSize = t.stoneSize ?? 1.0;
  const sizeMix = t.sizeMix ?? 0.85;
  const coursing = t.coursing ?? 0.4;
  const jointHalf = (t.jointWidth ?? 0.08) * 0.5;
  const hair = (t.edgeGap ?? 0.012) * 0.5;
  const chink = t.chinkStones ?? 0.35;
  const dome = t.faceDome ?? 0.15;
  const roundBig = (t.cornerRound ?? 0.14) + JOINT_OPEN * 2 * jointHalf; // the corners' radius: what opens the gaps
  const variety = t.stoneVariety ?? 0.5;
  const chips = t.jointChips ?? 0.0;
  const grain = t.grain ?? 0.4;
  const edgeWobble = t.edgeWobble ?? 0.6;
  const salt = Number.isFinite(params.seed) ? params.seed : 42;
  const ax = 1 + ROW_STRETCH * coursing;           // lattice cell width (height = 1)
  const jitY = 0.9 * (1 - 0.8 * coursing);         // courses keep their points near the row's middle
  const jitX = 0.9 * (1 - 0.25 * coursing);        // and a bit more evenly spaced along it (fewer wedge slivers)
  const b2 = (1 + 2 * coursing) * (1 + 2 * coursing); // row weighting: vertical distance counts (1 + 2 x Coursing) times
  const k = (scale * 0.9 * LATTICE) / stoneSize;

  const mirrorX = params.symmetry === 'x' || params.symmetry === 'radial'; // core/terrain.js foldUV: su = distance from the line
  const mirrorY = params.symmetry === 'y' || params.symmetry === 'radial';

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
        const dx = x - px, dy = y - py, pw = dx * dx + b2 * dy * dy - WEIGHT_MAX * sizeMix * hw * hw;
        PX[n] = px; PY[n] = py; PW[n] = pw; CX[n] = cx; CY[n] = row;
        if (pw < best) { best = pw; own = n; }
        n++;
      }
    }
  }
  // ── exact distance to the stone's edge lines, corners rounded ────────────────────────────
  const round = roundBig;
  const ox = PX[own], oy = PY[own];
  // s2, s3, s4: the 2nd, 3rd and 4th nearest stones (by PW); i2, i3: which they are
  let dMin = Infinity, acc = 0, s2 = Infinity, s3 = Infinity, s4 = Infinity, i2 = 0, i3 = 0;
  for (let m = 0; m < n; m++) {
    if (m === own) continue;
    const pw = PW[m];
    if (pw < s2) { s4 = s3; s3 = s2; i3 = i2; s2 = pw; i2 = m; }
    else if (pw < s3) { s4 = s3; s3 = pw; i3 = m; }
    else if (pw < s4) s4 = pw;
    const ex = PX[m] - ox, ey = PY[m] - oy;
    const d = (pw - best) / (2 * Math.sqrt(ex * ex + b2 * b2 * ey * ey)); // true distance to that edge line
    if (d < dMin) dMin = d;
    if (d < round) acc += (round - d) * (round - d);
  }
  // how OPEN the wall is here: 0 along an edge between two stones, 1 where a third stone is within the corner radius
  // (a meeting point: that is where the rounded corners leave a void). From the sorted PW values, so it is the same
  // on both sides of every edge.
  const open = roundBig > 0 ? 1 - smooth((s3 - best) / (3.2 * roundBig)) : 0;
  // how deep the edge of a stone goes: a shallow chamfer where it touches its neighbour, the full depth at a void
  const arris = Math.min(1, ARRIS + 0.3 * dome);
  let depth = arris + (1 - arris) * open;
  // ── chink stone at the meeting point of the three nearest stones (own, i2, i3) ─────────────
  // f = s2 + s3 - 2 best is 0 at the meeting point and grows away from it; the chink is f < size. In each of the
  // three stones that is one straight cut across its corner: together, a triangle.
  if (chink > 0) {
    const f = s2 + s3 - 2 * best;
    {
      const ha = hash(CX[own], CY[own], salt + 307), hb = hash(CX[i2], CY[i2], salt + 307), hc = hash(CX[i3], CY[i3], salt + 307);
      const hj = hash((ha + hb + hc) | 0, (ha ^ hb ^ hc) | 0, 7); // the meeting point's own hash: the same from all three stones
      if ((hj & 0x3ff) / 1024 < Math.min(1, chink * 2)) {
        const ax2 = PX[i2], ay2 = PY[i2], ax3 = PX[i3], ay3 = PY[i3];
        // |gradient| of each stone's cut line (true distance = value / gradient)
        const g = (ux, uy) => 2 * Math.sqrt(ux * ux + b2 * b2 * uy * uy);
        const g1 = g(2 * ox - ax2 - ax3, 2 * oy - ay2 - ay3), g2 = g(2 * ax2 - ox - ax3, 2 * ay2 - oy - ay3), g3 = g(2 * ax3 - ox - ax2, 2 * ay3 - oy - ay2);
        const r = 0.11 + 0.05 * chink + 0.07 * (((hj >>> 10) & 0xff) / 256); // from the meeting point to a cut, in lattice cells
        // no chink where a 4th stone is as near as the 3rd (two meeting points side by side): it shrinks to nothing there
        const size = r * ((g1 + g2 + g3) / 3) * smooth((s4 - s3) / 0.45);
        if (f < size) {
          // inside the chink: distance to its three edges (one per stone)
          const sum = best + s2 + s3;
          let dc = Math.min((size - (sum - 3 * best)) / g1, (size - (sum - 3 * s2)) / g2, (size - (sum - 3 * s3)) / g3);
          // the three stones in a fixed order (by their hashes), so the chink's own face is the same from every side
          let A = own, B = i2, C = i3, hA = ha, hB = hb, hC = hc, tI;
          if (hB < hA) { tI = A; A = B; B = tI; tI = hA; hA = hB; hB = tI; }
          if (hC < hA) { tI = A; A = C; C = tI; tI = hA; hA = hC; hC = tI; }
          if (hC < hB) { tI = B; B = C; C = tI; }
          let piece = 0;
          if (((hj >>> 18) & 0xff) / 256 < 0.4) {
            // a cluster of two: split along stone A's edges
            const oth = Math.min(PW[B], PW[C]), io = PW[B] < PW[C] ? B : C;
            const ex = PX[io] - PX[A], ey = PY[io] - PY[A];
            const ds = (oth - PW[A]) / (2 * Math.sqrt(ex * ex + b2 * b2 * ey * ey)); // > 0 in A's part
            piece = ds > 0 ? 1 : 2;
            dc = Math.min(dc, Math.abs(ds));
          }
          const ec = dc - hair;
          const depthC = Math.max(depth, CHINK_GROOVE); // a chink has a clear groove all round
          const hp = hash(hj | 0, piece, 11);
          const lean = ((PW[B] - PW[A]) * (((hp >>> 8) & 0xff) / 256 - 0.5) + (PW[C] - PW[A]) * (((hp >>> 16) & 0xff) / 256 - 0.5)) * 0.5 * variety;
          const topC = 0.8 - 0.2 * variety * ((hp & 0xff) / 256) + lean;
          const prof = 0.7 * smooth(ec / (SHOULDER * 0.45)) + 0.3 * ease(ec / (SHOULDER * 0.45 + 0.08 + dome * 0.1));
          if (ec <= 0) return topC * (1 - depthC);
          let hC2 = topC * (1 - (1 - prof) * depthC);
          if (grain > 0) hC2 += grain * prof * (noiseFine.fbm(x * 9, y * 9, 2) * 0.035 + noiseFine.noise2(x * 23 + 3, y * 23 + 7) * 0.02);
          return hC2;
        }
        // beside the chink: its edge is one more edge of this stone
        const dch = (f - size) / g1;
        if (dch < dMin) dMin = dch;
        if (dch < round) acc += (round - dch) * (round - dch);
        depth = Math.max(depth, CHINK_GROOVE * (1 - smooth(dch / 0.15))); // the same groove on the stone's side of it
      }
    }
  }
  let d = dMin >= round ? dMin : round - Math.sqrt(acc);
  if (edgeWobble > 0) d += noiseFine.noise2(x * 3.1 + 11, y * 3.1 + 5) * 0.035 * edgeWobble; // the broken edges are not ruler straight
  const e = d - hair; // > 0 on a stone, <= 0 in a hairline or a corner void
  // ── the stone's face ─────────────────────────────────────────────────────────────────────
  const h2 = hash(CX[own], CY[own], salt + 211);
  const rise = (h2 & 0x3ff) / 1024, a1 = ((h2 >>> 10) & 0x3ff) / 1024 * 6.2832, a2 = a1 + 1.6 + (h2 >>> 20) / 4096 * 3.0;
  const rx = x - ox, ry = y - oy;
  const tilt = variety * 0.5 * (1 - 0.6 * dome);
  // a stone on a mirror line does not tilt across it, so it has no crease on the line
  const tx = mirrorX && ox === 0 ? 0 : 1, ty = mirrorY && oy === 0 ? 0 : 1;
  const p1 = (rx * Math.cos(a1) * tx + ry * Math.sin(a1) * ty) * tilt;
  const p2 = (rx * Math.cos(a2) * tx + ry * Math.sin(a2) * ty) * tilt + 0.03 * variety;
  let top = 1 - variety * 0.3 * rise - 0.12 * variety + Math.min(p1, p2); // two planes meeting in a crease
  const shoulder = smooth(e / (SHOULDER * (0.5 + 0.5 * open)));
  // dome = a pillow: the edge rounds over a short reach and the whole face bulges round its middle. (Round 2 of the
  // scored design loop: a crown that kept rising with the distance from the edge drew pyramids, not domes.)
  const crown = ease(e / (SHOULDER + dome * DOME_REACH));
  // prof: 0 at the stone's edge (and in a hairline or void), 1 on its face
  const bulge = 1 - Math.min(1, (rx * rx + ry * ry) / 0.6);
  const wall = 1 - 0.45 * dome; // a domed stone still keeps a crisp shoulder
  const prof = e > 0 ? wall * shoulder + (1 - wall) * crown : 0;
  let hgt = (top - dome * 0.22 * (1 - bulge)) * (1 - (1 - prof) * depth);
  if (e <= 0) {
    // gravel in the open gaps (Joint Chips)
    if (chips <= 0 || open <= 0) return hgt;
    const pf = 1 / Math.max(0.05, jointHalf * 1.7);      // one pebble about as wide as the Joint Width
    const c = cells(x * pf, y * pf, salt + 57, 0.8);
    const peb = Math.max(0, 1 - (c.f1 / 0.5) * (c.f1 / 0.5)) * Math.min(1, (c.f2 - c.f1) / 0.25);
    const inJoint = Math.min(1, -e / 0.02);              // a groove between a pebble and the stone beside it
    return hgt + chips * 0.55 * peb * inJoint * open * (0.6 + 0.4 * c.id);
  }
  if (grain > 0) hgt += grain * (e > 0 ? shoulder : 0) * (noiseFine.fbm(x * 9, y * 9, 2) * 0.035 + noiseFine.noise2(x * 23 + 3, y * 23 + 7) * 0.02);
  return hgt;
};
