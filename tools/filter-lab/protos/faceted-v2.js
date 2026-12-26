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
 *   - the joint is cut at an EXACT distance from the stone's edge lines (not the usual f2 - f1 Worley gap, whose width
 *     changes along the joint), so the joints are the same width everywhere. The points are searched 5 x 5 lattice
 *     cells around the sample, enough for every edge that can reach it (see SEARCH below): no joint ever stops at a
 *     lattice-cell border;
 *   - corners are rounded by combining the distances to all edge lines within the corner radius;
 *   - the edges can wobble a little (Edge Wobble: broken, not sawn);
 *   - a stone's face is a crisp shoulder at the joint, then either flat-broken (a plateau made of two tilted planes
 *     that meet in a crease) or a dome (a pillow), each stone standing a bit prouder or lower than its neighbours;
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
export const nominalRange = [0.0, 0.95]; // p0.5 0 (the joint floor), p99.5 0.936 .. 0.952

const LATTICE = 3.0;      // lattice cells per filter unit at Stone Size 1 (about 3x the stones of 'faceted')
const ROW_STRETCH = 0.35; // a fully coursed stone is this much wider than tall
const WEIGHT_MAX = 1.0;   // power weight span at Size Mix 1, in lattice cells squared
const SHOULDER = 0.10;    // width of the crisp shoulder at the joint, in lattice cells
const DOME_REACH = 0.2;   // how far in from the joint a full dome's edge keeps rounding, in lattice cells

export const tweaks = [
  { key: 'stoneSize',    label: 'Stone Size',     default: 1.0,  min: 0.4, max: 2.5,  step: 0.05, desc: 'Average size of the stones' },
  { key: 'sizeMix',      label: 'Size Mix',       default: 0.6,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Mix of big and small stones (0 = all about the same size)' },
  { key: 'coursing',     label: 'Coursing',       default: 0.4,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Lay the stones in rows (0 = random rubble, 1 = level courses)' },
  { key: 'jointWidth',   label: 'Joint Width',    default: 0.06, min: 0.04, max: 0.4, step: 0.01, desc: 'Width of the joints between the stones' },
  { key: 'faceDome',     label: 'Face Dome',      default: 0.15, min: 0.0, max: 1.0,  step: 0.05, desc: 'Stone faces: 0 = flat and broken, 1 = domed' },
  { key: 'cornerRound',  label: 'Corner Rounding', default: 0.2,  min: 0.0, max: 0.4, step: 0.01, desc: 'Rounds the corners of the stones (0 = sharp)' },
  { key: 'stoneVariety', label: 'Stone Variety',  default: 0.5,  min: 0.0, max: 1.0,  step: 0.05, desc: 'How much each stone tilts and stands prouder or lower than its neighbours' },
  { key: 'jointChips',   label: 'Joint Chips',    default: 0.0,  min: 0.0, max: 1.0,  step: 0.05, desc: 'Small pebbles packed in the joints (best with wide joints)' },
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
const PX = new Float64Array(N), PY = new Float64Array(N), PW = new Float64Array(N);
const CX = new Int32Array(N), CY = new Int32Array(N);

const ease = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t)); // steep at the start, level at the top
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t)); // level at both ends: the joint floor meets the stone without a crease

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const stoneSize = t.stoneSize ?? 1.0;
  const sizeMix = t.sizeMix ?? 0.6;
  const coursing = t.coursing ?? 0.4;
  const jointHalf = (t.jointWidth ?? 0.06) * 0.5;
  const dome = t.faceDome ?? 0.15;
  const round = t.cornerRound ?? 0.2;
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
  const ox = PX[own], oy = PY[own];
  let dMin = Infinity, acc = 0;
  for (let m = 0; m < n; m++) {
    if (m === own) continue;
    const ex = PX[m] - ox, ey = PY[m] - oy;
    const d = (PW[m] - best) / (2 * Math.sqrt(ex * ex + b2 * b2 * ey * ey)); // true distance to that edge line
    if (d < dMin) dMin = d;
    if (d < round) acc += (round - d) * (round - d);
  }
  let d = dMin >= round ? dMin : round - Math.sqrt(acc);
  if (edgeWobble > 0) d += noiseFine.noise2(x * 3.1 + 11, y * 3.1 + 5) * 0.035 * edgeWobble; // the broken edges are not ruler straight
  const e = d - jointHalf; // > 0 on a stone, <= 0 in a joint

  if (e <= 0) {
    // ── joint floor, with optional pebbles ─────────────────────────────────────────────────
    if (chips <= 0) return 0;
    const pf = 1 / Math.max(0.05, jointHalf * 1.7);      // one pebble about as wide as the joint
    const c = cells(x * pf, y * pf, salt + 57, 0.8);
    const peb = Math.max(0, 1 - (c.f1 / 0.5) * (c.f1 / 0.5)) * Math.min(1, (c.f2 - c.f1) / 0.25);
    const inJoint = Math.min(1, -e / (jointHalf * 0.45)); // a groove between a pebble and the stone beside it
    return chips * 0.55 * peb * inJoint * (0.6 + 0.4 * c.id);
  }

  // ── the stone's face ─────────────────────────────────────────────────────────────────────
  const h2 = hash(CX[own], CY[own], salt + 211);
  const rise = (h2 & 0x3ff) / 1024, a1 = ((h2 >>> 10) & 0x3ff) / 1024 * 6.2832, a2 = a1 + 1.6 + (h2 >>> 20) / 4096 * 3.0;
  const rx = x - ox, ry = y - oy;
  const tilt = variety * 0.5 * (1 - 0.6 * dome);
  // a stone on a mirror line does not tilt across it, so it has no crease on the line
  const tx = mirrorX && ox === 0 ? 0 : 1, ty = mirrorY && oy === 0 ? 0 : 1;
  const p1 = (rx * Math.cos(a1) * tx + ry * Math.sin(a1) * ty) * tilt;
  const p2 = (rx * Math.cos(a2) * tx + ry * Math.sin(a2) * ty) * tilt + 0.03 * variety;
  const top = 1 - variety * 0.3 * rise - 0.12 * variety + Math.min(p1, p2); // two planes meeting in a crease
  const shoulder = smooth(e / SHOULDER);
  // dome = a pillow: the edge rounds over a short reach and the whole face bulges round its middle. (Round 2 of the
  // scored design loop: a crown that kept rising with the distance from the edge drew pyramids, not domes.)
  const crown = ease(e / (SHOULDER + dome * DOME_REACH));
  const bulge = 1 - Math.min(1, (rx * rx + ry * ry) / 0.6);
  const wall = 1 - 0.45 * dome; // a domed stone still keeps a crisp shoulder
  let hgt = (top - dome * 0.22 * (1 - bulge)) * (wall * shoulder + (1 - wall) * crown);
  if (grain > 0) hgt += grain * shoulder * (noiseFine.fbm(x * 9, y * 9, 2) * 0.035 + noiseFine.noise2(x * 23 + 3, y * 23 + 7) * 0.02);
  return hgt;
};
