/**
 * PLANT (Fred 2026-12-25, "Érable, chêne: wow"; 2026-12-26: its own PLANT panel, stacking on an Anatomy body): the leaf
 * vein engine behind the Plant panel (main/plant-ui.js; P.plant, PLANT_TYPES). The look of his macro photos
 * (.evidence/leaf): thick main vein(s), branching secondary veins, a network of polygon cells (areoles) between them and
 * a finer mesh inside each cell. Veins RAISED, added ON TOP of the map (withPlant, core/terrain.js: filter -> Anatomy
 * body -> plant): the filter's hills and grain and the body's forms stay, the veins sit on them.
 *
 * DECLARED: every species is one row of LEAF_SPECIES (its layout recipe, how straight / broken / curved its veins
 * grow, its cell levels); PLANT_TYPES lists each after None. The sliders are PLANT_CONTROLS: plain P keys (one set
 * for every species: the cell rows are multipliers of the species' own levels, so 1 = the species as designed), shown by
 * main/plant-ui.js with the Anatomy panel's row builder (main/control-groups.js). A new species = one new row.
 *
 * HOW A VEIN GROWS (Fred: "irregular but still straight overall"; the growth idea is ported from his T5 Palace plant
 * generator's KIND_PROFILES + seedMix, not imported): a vein has a fixed start and end. It walks there in small steps,
 * each step turning by a random amount and then pulled back toward its end point (`pull`), harder near the end, so it
 * always lands on its end: irregular, never drifting. A vein takes one LINE FAMILY, drawn by the species' shares:
 * 'droite' (small turns), 'cassee' (a few sharp kinks) or 'courbe' (leaves at an angle and bends back: a gentle arc).
 * Vein Randomness scales the turns, the kinks, the spacing and the branch angles. Its width tapers along the vein
 * with a little noise. Everything is drawn from the board's seed (seedMix), so every device grows the same leaf.
 *
 * SPEED: the veins are built ONCE per (species, seed, sliders, board shape, symmetry) into a raster (heights, max of
 * every vein's rounded cross-section) and the per-point relief reads it bilinearly; the cells (cells.js cellGap, Worley
 * f2 - f1) are computed per point. Never reads the grid size (terrain.js terrainFitRange's memo relies on it).
 *
 * SYMMETRY: core/terrain.js folds su / sv before calling a filter (su = |zu - mirror| * 2) -- by the TEXTURE's symmetry
 * (core/fold.js textureSymmetryOf; Follow Hills' Macro field by the SHAPE's). A leaf is laid out with its main vein at
 * the board's centre, so the fold is undone here (x = 0.5 + su / 2): the main vein sits ON the mirror line and the
 * mirrored half is the leaf's own other half. On a mirrored board the main vein grows without sideways wobble (its
 * width still varies), so the two halves meet on it without a crease.
 *
 * FOLLOW FRAME (Fred 2026-12-25, "a filter that takes the frame's contour into account"): off by default. On, the
 * frame's outline (params.leafOutline: line / arc primitives in board inches, editor frame -- the same outline the
 * Flatten Band follows, handed in by the heightmap's callers through core/flatten-band-outline.js leafOutlineOf only
 * while it is on) becomes the leaf's: the main vein runs along the outline's long axis through its middle (Main Vein
 * Position / Angle still move it), the veins taper out before the contour, leaving a flat border strip where only the
 * cells + fine mesh show (Fred 2026-12-26: "flat border with the small detail showing" -- no marginal vein, no raised
 * rim), and the cells shrink toward it.
 *
 * FOLLOW HILLS (Fred 2026-12-26, "it should follow the hill"): off by default; nothing on a Flat board. On, the vein
 * layout reads the board's Macro field -- core/seed SeedTypes at the coordinates terrain.js's coarse pass reads, with
 * the filter's own Macro multiplier (the anatomy-fit.js detectHills precedent; before the contrast curve, which is
 * monotonic, so the same ridges). It BENDS the leaf, never re-lays it (Fred 2026-12-26: "it must keep the leaf's shape"):
 * the main vein shifts toward the crest and curves gently with it (on a mirrored board it stays on the mirror line), the
 * side and small veins keep their species' spacing, order and line family and only tilt down the slope by a limited
 * angle; Follow Hills Amount (0..1, shown while it is on) scales both -- 1 = the main vein on the crest.
 */
import { cellGap } from './cells.js';
import { outlineField } from '../flatten-band.js';
import { SeedTypes } from '../seed/index.js';
import { textureSymmetryOf } from '../fold.js';

// ── seeded randomness ────────────────────────────────────────────────────────────────────────────────────────
/** A well-mixed 32-bit number from an index and the seed: every bit depends on both (the T5 Palace seedMix idea). */
export function seedMix(index, spin) {
  let h = Math.imul((index + 11) ^ Math.imul(spin >>> 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── the sliders (P keys; main/plant-ui.js draws them, core/state.js holds their defaults) ───────────────────────────
// id: the engine's name for it; veins: only for a species with veins; mul: a multiplier of the species' own level
// (LEAF_SPECIES `cells`); type 'toggle': a checkbox (P holds true / false); when: shown only while that toggle is on
export const PLANT_CONTROLS = Object.freeze([
  { key: 'plantAmount',        id: 'amount', tier: 'easy',       label: 'Amount',             default: 0.6, min: 0,     max: 2,    step: 0.05, desc: 'How high the plant stands on the map (0 = not at all)' },
  { key: 'plantOffset',        id: 'offset', tier: 'easy',       label: 'Leaf Offset',        default: 0,   min: -0.25, max: 0.25, step: 0.01, desc: 'Moves the whole leaf up (+) or down (-), in board heights' },
  { key: 'plantMainVeinPos',   id: 'midribPos', tier: 'full',    label: 'Main Vein Position', default: 0,   min: -0.45, max: 0.45, step: 0.01, veins: true, desc: 'Sideways shift of the main vein, a share of the board width (0 = centred)' },
  { key: 'plantMainVeinAngle', id: 'midribAngle', tier: 'full',  label: 'Main Vein Angle',    default: 0,   min: -45,   max: 45,   step: 1,    veins: true, desc: 'Tilt of the main vein, degrees (0 = along the board)' },
  { key: 'plantVeinHeight',    id: 'veinHeight', tier: 'easy',   label: 'Vein Height',        default: 1,   min: 0,     max: 2,    step: 0.05, veins: true, desc: 'How high the veins stand' },
  { key: 'plantVeinWidth',     id: 'veinWidth', tier: 'full',    label: 'Vein Width',         default: 1,   min: 0.5,   max: 2,    step: 0.05, veins: true, desc: 'Thickness of every vein' },
  { key: 'plantVeinDensity',   id: 'veinDensity', tier: 'full',  label: 'Vein Density',       default: 1,   min: 0.5,   max: 2,    step: 0.05, veins: true, desc: 'More / fewer side veins' },
  { key: 'plantRandomness',    id: 'randomness', tier: 'full',   label: 'Randomness',         default: 0.5, min: 0,     max: 1,    step: 0.05, desc: 'Wobble along each vein, uneven gaps and branch angles, uneven cells (0 = regular)' },
  { key: 'plantCellSize',      id: 'cellSize', tier: 'full',     label: 'Cell Size',          default: 1,   min: 0.4,   max: 2.5,  step: 0.05, mul: true, desc: 'Size of the polygon cells (1 = the species\' own)' },
  { key: 'plantCellWalls',     id: 'cellStrength', tier: 'easy', label: 'Cell Walls',         default: 1,   min: 0,     max: 3,    step: 0.05, mul: true, desc: 'Height of the cell walls (1 = the species\' own)' },
  { key: 'plantFineMesh',      id: 'meshStrength', tier: 'full', label: 'Fine Mesh',          default: 1,   min: 0,     max: 3,    step: 0.05, mul: true, desc: 'The finer mesh inside each cell (1 = the species\' own)' },
  { key: 'plantFollowFrame',   id: 'followFrame', tier: 'full',  label: 'Follow Frame',       default: false, type: 'toggle', desc: 'The board\'s cut outline becomes the leaf\'s: the veins stop before it, small cells near it' },
  { key: 'plantFollowHills',   id: 'followHills', tier: 'full',  label: 'Follow Hills',       default: false, type: 'toggle', veins: true, desc: 'The leaf bends with the hills: the main vein moves toward their crest, the side veins tilt down their slopes (nothing when Flat)' },
  // shown only while Follow Hills is on (`when`: the toggle's key)
  { key: 'plantFollowHillsAmount', id: 'followAmount', tier: 'full', label: 'Follow Hills Amount', default: 0.5, min: 0, max: 1, step: 0.05, veins: true, when: 'plantFollowHills', desc: 'How far the leaf bends with the hills (0 = not at all, 1 = the main vein on the crest, the side veins tilted the most)' },
].map((r) => Object.freeze({ ...r, plant: true })));
// the raster's inputs (the cells and Follow Frame are read per point)
const VEIN_IDS = ['midribPos', 'midribAngle', 'veinHeight', 'veinWidth', 'veinDensity', 'randomness', 'followHills', 'followAmount'];

/**
 * The species (the Plant panel's dropdown after None, in this order). layout: one of LAYOUTS (below) with its recipe
 * `at`; widths / heights per vein order (main, side, small) -- half-widths in board heights (they scale with the board,
 * never under MIN_HALF_IN); lines: per order the random turn per step (radians, at Randomness 0.5) and the pull back
 * toward the end (share of the heading error per step), the line-family shares and the 'courbe' start angle; midrib:
 * true when the species has a main vein down its middle (the tests check it sits at the centre); cells: its cell
 * levels (the Cell Size / Cell Walls / Fine Mesh sliders multiply them).
 */
export const LEAF_SPECIES = [
  { id: 'leaf-maple', label: 'Maple', salt: 11, midrib: true, layout: 'palmate',
    at: { base: 0.13, petiole: 0.2, primaries: [[0, 1.0], [-36, 0.95], [36, 0.95], [-72, 0.75], [72, 0.75]], sideGap: 0.085, sideAngle: 50, sideLen: 0.2, small: 1 },
    widths: [0.013, 0.006, 0.0032], heights: [1, 0.7, 0.45],
    lines: { turn: [0.018, 0.05, 0.08], pull: [0.10, 0.12, 0.14], families: { droite: 0.45, cassee: 0.25, courbe: 0.30 }, bend: 0.2 },
    cells: { cellSize: 1, cellStrength: 0.3, meshStrength: 0.3 } },
  { id: 'leaf-oak', label: 'Oak', salt: 23, midrib: true, layout: 'pinnate',
    at: { gap: 0.15, angle: 57, angleTip: 42, reach: 1.15, alternate: 0.5, shortEvery: 0.4, small: 3, smallAngle: 55, smallLen: 0.075, links: 2 },
    widths: [0.014, 0.0065, 0.0032], heights: [1, 0.74, 0.5],
    lines: { turn: [0.02, 0.075, 0.09], pull: [0.10, 0.09, 0.14], families: { droite: 0.2, cassee: 0.35, courbe: 0.45 }, bend: 0.24 },
    cells: { cellSize: 1, cellStrength: 0.3, meshStrength: 0.3 } },
  { id: 'leaf-beech', label: 'Beech', salt: 37, midrib: true, layout: 'pinnate',
    at: { gap: 0.072, angle: 50, angleTip: 43, reach: 1.3, alternate: 0.2, shortEvery: 0, small: 0, smallAngle: 50, smallLen: 0.04, links: 4 },
    widths: [0.012, 0.0055, 0.0025], heights: [1, 0.72, 0.42],
    lines: { turn: [0.012, 0.025, 0.07], pull: [0.12, 0.16, 0.14], families: { droite: 0.8, cassee: 0.05, courbe: 0.15 }, bend: 0.1 },
    cells: { cellSize: 0.85, cellStrength: 0.35, meshStrength: 0.1 } },
  { id: 'leaf-fig', label: 'Fig', salt: 41, midrib: true, layout: 'pinnate',
    at: { gap: 0.23, angle: 63, angleTip: 50, reach: 1.3, alternate: 0.4, shortEvery: 0, small: 3, smallAngle: 58, smallLen: 0.11, links: 4 },
    widths: [0.02, 0.0105, 0.0045], heights: [1, 0.8, 0.55],
    lines: { turn: [0.015, 0.04, 0.09], pull: [0.10, 0.10, 0.12], families: { droite: 0.35, cassee: 0.25, courbe: 0.40 }, bend: 0.16 },
    cells: { cellSize: 1.1, cellStrength: 0.55, meshStrength: 0.45 } },
  { id: 'leaf-cells', label: 'Cells', salt: 97, midrib: false, layout: 'none',
    at: {}, widths: [0, 0, 0], heights: [0, 0, 0],
    lines: { turn: [0, 0, 0], pull: [1, 1, 1], families: { droite: 1 }, bend: 0 },
    cells: { cellSize: 1, cellStrength: 0.9, meshStrength: 0.6 } },
];

// ── constants ──────────────────────────────────────────────────────────────────────────────────────────────────
// a vein / cell wall is never thinner than this half-width (inches): about 2.5 cells of the default 0.05" mesh wide, or
// the mesh catches it only where it crosses a vertex and draws it dotted / serrated (seen in the app, 4 x 6 board: at
// 0.028" the cell walls were spikes, at 0.045" the veins running against the mesh's diagonals were serrated)
const MIN_HALF_IN = 0.06;
const MIN_MESH_HALF_IN = 0.04; // the fine mesh's walls
const ORDER_FLOOR = [1.8, 1.15, 1]; // the floor per vein order (main, side, small): the main veins stay the thickest
// a main vein stands at most this many times a side vein's height (Fred 2026-12-26: "veins less strong" -- the main vein
// made a tall ridge in 3D on the hills); still the highest vein
const MAIN_OVER_SIDE = 1.15;
const STEP = 0.01;            // vein walk step, board heights
const CELL_IN = 0.85;         // areole size at Cell Size 1, inches (Fine Scale 3.7)
const MESH_DIV = 2.5;         // the fine mesh: cells this many times smaller
// Follow Frame (inches inside the outline): no veins in the border strip BORDER_IN wide (only the cells + fine mesh, flat);
// the veins fade back in over the next EDGE_FADE_IN; the cells reach their full size CELL_EDGE_IN in (half size at the outline)
const BORDER_IN = 0.4, EDGE_FADE_IN = 0.4, CELL_EDGE_IN = 1.0;

// ── vein growth ─────────────────────────────────────────────────────────────────────────────────────────────────
function pickFamily(fam, rnd) {
  let tot = 0;
  for (const k in fam) tot += fam[k];
  let r = rnd() * tot;
  for (const k in fam) { r -= fam[k]; if (r <= 0) return k; }
  return 'droite';
}
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** A vein from (ax, ay) to (bx, by), local frame, board heights: the points of its walk (lands exactly on b).
 *  flow (0..1, Follow Hills: this vein's share of the tilt): its end swings down the slope by a limited angle (tiltDown)
 *  and it leaves in its own direction, arcing over to the new end -- the species' spacing, order and line family stay. */
function walk(ax, ay, bx, by, order, ctx, straight = false, flow = 0) {
  const { rnd, R, sp } = ctx;
  let bend = 0;
  if (flow > 0 && ctx.hillAt && !straight) {
    bend = tiltDown(ax, ay, bx, by, ctx, flow);
    const c = Math.cos(bend), s = Math.sin(bend), dx = bx - ax, dy = by - ay;
    bx = ax + dx * c - dy * s; by = ay + dx * s + dy * c;
  }
  const L = Math.hypot(bx - ax, by - ay);
  const n = Math.max(3, Math.ceil(L / STEP));
  const pts = [ax, ay];
  if (straight || L < 1e-6) {
    for (let i = 1; i <= n; i++) pts.push(ax + (bx - ax) * i / n, ay + (by - ay) * i / n);
    return pts;
  }
  const lines = sp.lines;
  // a main vein (order 0) stays 'droite': it wobbles, never arcs or kinks away from the centre
  const fam = order === 0 ? 'droite' : pickFamily(lines.families, rnd);
  const turn = lines.turn[order] * R * 2 * (fam === 'droite' ? 0.6 : 1);
  const pull = lines.pull[order];
  let h = Math.atan2(by - ay, bx - ax) - bend; // a tilted vein leaves in its own direction
  if (fam === 'courbe') h += (rnd() < 0.5 ? -1 : 1) * lines.bend * (0.6 + 0.8 * rnd()) * (0.3 + 1.4 * R);
  const kinks = new Map();
  if (fam === 'cassee') {
    const k = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < k; i++) kinks.set(1 + Math.floor(rnd() * (n - 2)), (rnd() < 0.5 ? -1 : 1) * (0.15 + 0.3 * rnd()) * (0.3 + 1.4 * R));
  }
  let x = ax, y = ay;
  const step = L / n;
  for (let i = 1; i < n; i++) {
    h += (rnd() * 2 - 1) * turn + (kinks.get(i) || 0);
    const f = i / n;
    const k = pull + (1 - pull) * Math.max(0, (f - 0.8) / 0.2) ** 2; // harder near the end: it lands on b
    h += wrapPi(Math.atan2(by - y, bx - x) - h) * k;
    x += Math.cos(h) * step; y += Math.sin(h) * step;
    pts.push(x, y);
  }
  pts.push(bx, by);
  return pts;
}

// Follow Hills (Fred 2026-12-26: "it must keep the leaf's shape" -- a blend: the hills bend the leaf, never re-lay it):
// a side vein's end swings down the slope by at most TILT_MAX (radians, at Follow Hills Amount 1); the main vein looks
// CREST_LOOK either side across its line for the highest ground, slides there at most CREST_SLOPE sideways per step,
// never more than CREST_MAX_OFF off its line (board heights), its path smoothed over CREST_SMOOTH steps either side
// (a gentle curve, no wiggle); the Amount scales how far it goes (1 = on the crest)
const CREST_MAX_DEG = 30; // the crest line's tilt at most (degrees, at Amount 1): the main vein stays straight-ish
const TILT_MAX = 25 * Math.PI / 180, CREST_LOOK = 0.25, CREST_SLOPE = 1.2 * STEP, CREST_MAX_OFF = 0.4, CREST_SMOOTH = 12;

/** How far a vein a -> b swings toward downhill (radians, signed): the slope's mean direction along its line, at most
 *  TILT_MAX x the Amount x flow, less where the ground is flatter; none for a vein already running down (or straight up). */
function tiltDown(ax, ay, bx, by, ctx, flow) {
  let gx = 0, gy = 0;
  for (let k = 1; k <= 4; k++) { const g = ctx.hillAt(ax + (bx - ax) * k / 4, ay + (by - ay) * k / 4); gx += g.gx / 4; gy += g.gy / 4; }
  const gm = Math.hypot(gx, gy);
  if (gm < 1e-9) return 0;
  const want = wrapPi(Math.atan2(-gy, -gx) - Math.atan2(by - ay, bx - ax));
  const t = TILT_MAX * Math.sin(want) * ctx.follow * flow * Math.min(1, gm / ctx.hillG);
  return Math.abs(t) > Math.abs(want) ? want : t;
}

/** The main vein with Follow Hills: from a to b, sliding sideways toward the crest -- each step it looks CREST_LOOK
 *  either side across its line for the highest ground and heads there (at most CREST_SLOPE per step forward); the path
 *  is then smoothed and scaled by the Amount squared (1 = on the crest; at the default 0.5 a gentle curve). */
function crestWalk(ax, ay, bx, by, ctx) {
  const L = Math.hypot(bx - ax, by - ay);
  const n = Math.max(3, Math.ceil(L / STEP));
  const px = -(by - ay) / L, py = (bx - ax) / L;
  let off = 0, vel = 0;
  const offs = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const t = i / n, qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
    let best = off, bv = -Infinity;
    for (let k = -16; k <= 16; k++) {
      const o = off + CREST_LOOK * k / 16, v = ctx.hillM(qx + px * o, qy + py * o) - 1e-6 * Math.abs(k); // ties: stay
      if (v > bv) { bv = v; best = o; }
    }
    const want = Math.max(-CREST_SLOPE, Math.min(CREST_SLOPE, best - off));
    // its wobble draws as many numbers as walk() does for a main vein (n - 1), so every other vein of the leaf draws the
    // same numbers as with Follow Hills off: the same veins, only bent
    vel = 0.6 * vel + 0.4 * (want + (i < n ? (ctx.rnd() * 2 - 1) * STEP * 0.15 * ctx.R : 0));
    off = Math.max(-CREST_MAX_OFF, Math.min(CREST_MAX_OFF, off + vel));
    offs[i] = off;
  }
  const pts = [ax, ay];
  for (let i = 1; i <= n; i++) {
    let sum = 0, cnt = 0;
    for (let j = Math.max(0, i - CREST_SMOOTH); j <= Math.min(n, i + CREST_SMOOTH); j++) { sum += offs[j]; cnt++; }
    // the curve grows with the Amount squared (the line itself shifts linearly, buildVeinField): straight-ish at the default
    const o = (sum / cnt) * ctx.follow * ctx.follow * Math.min(1, i / CREST_SMOOTH); // it leaves from its own start
    const t = i / n;
    pts.push(ax + (bx - ax) * t + px * o, ay + (by - ay) * t + py * o);
  }
  return pts;
}
/** The main vein's walk: on the crest with Follow Hills (never on a mirrored board: it stays on the mirror line). */
const mainWalk = (ax, ay, bx, by, ctx) =>
  ctx.hillAt && !ctx.straightMain ? crestWalk(ax, ay, bx, by, ctx) : walk(ax, ay, bx, by, 0, ctx, ctx.straightMain);

/** Point + heading at a share t (0..1) of a walk's points. */
function along(pts, t) {
  const n = pts.length / 2 - 1;
  const f = Math.max(0, Math.min(n - 1e-9, t * n)), i = Math.floor(f), r = f - i;
  const x0 = pts[2 * i], y0 = pts[2 * i + 1], x1 = pts[2 * i + 2], y1 = pts[2 * i + 3];
  return { x: x0 + (x1 - x0) * r, y: y0 + (y1 - y0) * r, h: Math.atan2(y1 - y0, x1 - x0) };
}
/** The walk point nearest (x, y): its share t. */
function nearestT(pts, x, y) {
  const n = pts.length / 2;
  let best = 0, bd = Infinity;
  for (let i = 0; i < n; i++) { const d = (pts[2 * i] - x) ** 2 + (pts[2 * i + 1] - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best / (n - 1);
}

// ── layouts: (ctx) -> pushes veins { pts, order } into ctx.veins, local frame (lx across, 0 = main vein; ly along,
//    0 = the board's bottom when centred and untilted, 1 = its top; hw = half the board width), board heights ────────
const vein = (ctx, pts, order, w = 1, hm = 1) => ctx.veins.push({ pts, order, w, hm }); // w, hm: width / height factors
const jit = (ctx, amt) => (ctx.rnd() * 2 - 1) * amt * ctx.R * 2; // +-amt at Randomness 0.5

/** Small side veins off a vein: `count` of them, alternating sides, `ang` degrees off it, `len` long. */
function smallVeins(ctx, pts, count, ang, len, order = 2) {
  if (count <= 0) return;
  let side = ctx.rnd() < 0.5 ? -1 : 1;
  for (let k = 0; k < count; k++) {
    const t = (k + 0.5 + jit(ctx, 0.25)) / count * 0.8 + 0.15;
    const p = along(pts, t);
    const a = p.h + side * (ang + jit(ctx, 12)) * Math.PI / 180;
    const l = len * (1 + jit(ctx, 0.3));
    vein(ctx, walk(p.x, p.y, p.x + Math.cos(a) * l, p.y + Math.sin(a) * l, order, ctx, false, 0.6), order);
    side = -side;
  }
}

/** Thin cross links between two neighbouring veins (percurrent veins): `count` of them along the pair. They draw from
 *  their own random stream (ctx.links): how many numbers a link takes depends on its length, so with Follow Hills the
 *  veins after it would otherwise come out different, not only bent. */
function links(ctx0, a, b, count, order = 2) {
  const ctx = ctx0.links;
  for (let k = 0; k < count; k++) {
    const t = (k + 0.5 + jit(ctx, 0.3)) / count * 0.85 + 0.08;
    const p = along(a, t);
    const tq = Math.max(0, Math.min(1, nearestT(b, p.x, p.y) + jit(ctx, 0.04)));
    const q = along(b, tq);
    if (Math.hypot(q.x - p.x, q.y - p.y) > 0.45) continue;
    vein(ctx, walk(p.x, p.y, q.x, q.y, order, ctx), order);
  }
}

export const LAYOUTS = {
  /** Several main veins fanning from one base point (maple): each with alternating side veins and small veins. */
  palmate(ctx) {
    const { at, D } = ctx;
    // the petiole: the stalk the main veins fan from, down off the board
    if (at.petiole > 0) vein(ctx, walk(0, at.base, 0, at.base - at.petiole - 0.2, 0, ctx, ctx.straightMain), 0, 1.25);
    for (const [deg, len] of at.primaries) {
      const a = Math.PI / 2 - (deg + (deg === 0 ? 0 : jit(ctx, 5))) * Math.PI / 180;
      const l = len * (1 + (deg === 0 ? 0 : jit(ctx, 0.08)));
      const bx = Math.cos(a) * l, by = at.base + Math.sin(a) * l;
      const main = deg === 0 ? mainWalk(0, at.base, bx, by, ctx) : walk(0, at.base, bx, by, 0, ctx, false, 0.5);
      vein(ctx, main, 0, deg === 0 ? 1 : 0.9, deg === 0 ? 1 : 0.9); // the middle one is the main vein: the highest
      // side veins: alternating, uneven spacing, shorter toward the vein's end
      const sp = at.sideGap / D / l;
      let side = ctx.rnd() < 0.5 ? -1 : 1;
      for (let t = 0.12 + ctx.rnd() * sp; t < 0.97; t += sp * (1 + jit(ctx, 0.35))) {
        const p = along(main, t);
        const sa = p.h + side * (at.sideAngle + jit(ctx, 9)) * Math.PI / 180;
        const sl = at.sideLen * (1.15 - 0.7 * t) * (1 + jit(ctx, 0.25));
        const s = walk(p.x, p.y, p.x + Math.cos(sa) * sl, p.y + Math.sin(sa) * sl, 1, ctx, false, 1);
        vein(ctx, s, 1);
        smallVeins(ctx, s, at.small, 50, sl * 0.4);
        side = -side;
      }
    }
  },
  /** One main vein, side veins to the margin (oak, beech, fig): uneven spacing, optional alternate sides, small veins,
   *  cross links between neighbouring side veins. */
  pinnate(ctx) {
    const { at, D, hw } = ctx;
    const main = mainWalk(0, -0.35, 0, 1.35, ctx);
    vein(ctx, main, 0);
    const mainT = (ly) => (ly + 0.35) / 1.7;
    for (const side of [-1, 1]) {
      const sp = at.gap / D;
      let prev = null;
      let i = 0;
      for (let ly = -0.3 + (side > 0 ? at.alternate * sp : 0) + ctx.rnd() * sp * 0.3; ly < 1.3; ly += sp * (1 + jit(ctx, 0.3)), i++) {
        const p = along(main, mainT(ly));
        const f = Math.max(0, Math.min(1, ly));
        const ang = (at.angle + (at.angleTip - at.angle) * f + jit(ctx, 7)) * Math.PI / 180;
        const short = at.shortEvery > 0 && i % 2 === 1 ? 1 - at.shortEvery : 1;
        const len = (hw + 0.3) * at.reach / Math.sin(ang) * short * (1 + jit(ctx, 0.12));
        const a = Math.PI / 2 - side * ang;
        const s = walk(p.x, p.y, p.x + Math.cos(a) * len, p.y + Math.sin(a) * len, 1, ctx, false, 1);
        vein(ctx, s, 1);
        smallVeins(ctx, s, at.small, at.smallAngle, at.smallLen);
        if (prev && at.links > 0) links(ctx, prev, s, Math.round(at.links * len / 0.6) || 1);
        prev = s;
      }
    }
  },
  none() {},
};

// ── raster ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Height profile across a vein: a rounded ridge (smoothstep: zero slope at its crest and its foot; soft flanks alias
 *  less on the mesh than a flat-topped ridge's steep ones). */
const profile = (q) => { const s = 1 - q; return s * s * (3 - 2 * s); };

/** Draw one vein (world points, board heights) into the raster by max. */
function drawVein(ras, pts, w0, w1, h0, h1, wn, R) {
  const { W, H, ppu, g } = ras;
  const n = pts.length / 2;
  let len = 0;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) { len += Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]); cum[i] = len; }
  if (len <= 0) return;
  const width = (t) => {
    const f = t * (wn.length - 1), i = Math.min(wn.length - 2, Math.floor(f)), r = f - i;
    const nz = wn[i] + (wn[i + 1] - wn[i]) * (r * r * (3 - 2 * r));
    return (w0 + (w1 - w0) * Math.pow(t, 0.8)) * (1 + 0.35 * R * nz);
  };
  for (let i = 0; i + 1 < n; i++) {
    const ax = pts[2 * i] * ppu, ay = pts[2 * i + 1] * ppu, bx = pts[2 * i + 2] * ppu, by = pts[2 * i + 3] * ppu;
    const ta = cum[i] / len, tb = cum[i + 1] / len;
    const ra = width(ta) * ppu, rb = width(tb) * ppu, rm = Math.max(ra, rb);
    const ha = h0 + (h1 - h0) * ta, hb = h0 + (h1 - h0) * tb;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - rm)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + rm));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - rm)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + rm));
    if (x0 > x1 || y0 > y1) continue;
    const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-12;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let t = ((x - ax) * dx + (y - ay) * dy) / dd;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + dx * t - x, ey = ay + dy * t - y;
        const r = ra + (rb - ra) * t;
        const d2 = ex * ex + ey * ey;
        if (d2 >= r * r) continue;
        const v = (ha + (hb - ha) * t) * profile(Math.sqrt(d2) / r);
        const k = y * W + x;
        if (v > g[k]) g[k] = v;
      }
    }
  }
}

/** The species' vein field over the board: { W, H, ppu, g } (g[y * W + x], y up from the board's bottom), or null. */
export function buildVeinField(sp, opts) {
  const { seed = 42, aspect = 7 / 9, heightIn = 9, tw, straightMain = false, axis = null, hill = null, foldY = false } = opts;
  if (sp.layout === 'none') return null;
  const A = aspect;
  const ppu = Math.min(1000 / Math.max(A, 1), 170 * heightIn);
  const W = Math.ceil(A * ppu) + 1, H = Math.ceil(ppu) + 1;
  const ras = { W, H, ppu, g: new Float32Array(W * H) };
  const R = Math.max(0, Math.min(1, tw.randomness));
  const ctx = {
    sp, at: sp.at, R, D: Math.max(0.25, tw.veinDensity), hw: A / 2, straightMain,
    rnd: mulberry32(seedMix(sp.salt, seed | 0)), veins: [],
  };
  ctx.links = Object.create(ctx, { rnd: { value: mulberry32(seedMix(sp.salt + 2000, seed | 0)) } }); // links(): its own stream
  // local -> world (board heights): the main vein through (cx, cy), tilted by the angle (axis: Follow Frame's outline axis;
  // else with Follow Hills the line toward the highest ground: the crest line's shift and tilt times the Amount)
  const hg = hill ? hillGrid(hill, A) : null;
  ctx.follow = hg ? Math.max(0, Math.min(1, tw.followAmount)) : 0;
  const crest = !axis && hg && !straightMain ? crestLine(hg, A, foldY) : null;
  const base = axis || (crest && { cx: 0.5 + (crest.cx - 0.5) * ctx.follow, cy: crest.cy, angle: crest.angle * ctx.follow });
  const cx = A * ((base ? base.cx : 0.5) + tw.midribPos), cy = base ? base.cy : 0.5;
  const th = tw.midribAngle * Math.PI / 180 + (base ? base.angle : 0), c = Math.cos(th), s = Math.sin(th);
  if (hg) {
    // the Macro field's gradient in the layout's local frame (lx across, ly along; ly 0.5 = cy)
    ctx.hillG = hg.gMean;
    ctx.hillM = (lx, ly) => sampleGrid(hg, hg.m, (cx + lx * c + (ly - 0.5) * s) / A, cy - lx * s + (ly - 0.5) * c);
    ctx.hillAt = (lx, ly) => {
      const X = cx + lx * c + (ly - 0.5) * s, Y = cy - lx * s + (ly - 0.5) * c;
      const gX = sampleGrid(hg, hg.gx, X / A, Y), gY = sampleGrid(hg, hg.gy, X / A, Y);
      return { gx: gX * c - gY * s, gy: gX * s + gY * c };
    };
  }
  LAYOUTS[sp.layout](ctx);
  const scaleW = tw.veinWidth; // the widths are board-relative (board heights), times Vein Width
  const minHalf = MIN_HALF_IN / heightIn; // board heights
  const wrnd = mulberry32(seedMix(sp.salt + 1000, seed | 0));
  for (const v of ctx.veins) {
    const p = v.pts, out = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 2) {
      const lx = p[i], ly = p[i + 1] - 0.5;
      out[i] = cx + lx * c + ly * s; out[i + 1] = cy - lx * s + ly * c;
    }
    const wBase = sp.widths[v.order] * v.w * scaleW;
    const floor = minHalf * ORDER_FLOOR[v.order];
    const w0 = Math.max(floor, wBase), w1 = Math.max(floor * 0.85, wBase * (v.order === 0 ? 0.75 : 0.45));
    // a main vein keeps its height to its tip (capped, it would sink under the side veins leaving it); the others taper
    const hs = v.order === 0 ? Math.min(sp.heights[0], MAIN_OVER_SIDE * sp.heights[1]) : sp.heights[v.order];
    const h0 = hs * v.hm * tw.veinHeight, h1 = v.order === 0 ? h0 : h0 * 0.8;
    const wn = Array.from({ length: 7 }, () => wrnd() * 2 - 1);
    drawVein(ras, out, w0, w1, h0, h1, wn, R);
  }
  ras.veins = ctx.veins; // the veins in the layout's own frame ({ pts, order }: the tests read their angles)
  return ras;
}

// ── Follow Hills: the Macro field over the board ───────────────────────────────────────────────────────────────
const HILL_N = 96; // grid cells across the board's longer side
/** The Macro field (hill.M(board fraction x, y up)) on a grid over the board + its gradient per board height. */
function hillGrid(hill, A) {
  const GW = Math.max(8, Math.round(HILL_N * Math.min(1, A))), GH = Math.max(8, Math.round(HILL_N * Math.min(1, 1 / A)));
  const W = GW + 1, H = GH + 1, m = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) m[j * W + i] = hill.M(i / GW, j / GH);
  const gx = new Float32Array(W * H), gy = new Float32Array(W * H);
  const dX = A / GW, dY = 1 / GH;
  let sum = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(GW, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(GH, j + 1);
    const a = (m[j * W + i1] - m[j * W + i0]) / ((i1 - i0) * dX), b = (m[j1 * W + i] - m[j0 * W + i]) / ((j1 - j0) * dY);
    gx[j * W + i] = a; gy[j * W + i] = b; sum += Math.hypot(a, b);
  }
  return { W, H, m, gx, gy, gMean: Math.max(1e-6, sum / (W * H)) };
}
function sampleGrid(hg, f, x, y) {
  x = Math.max(0, Math.min(1, x)); y = Math.max(0, Math.min(1, y));
  const fx = x * (hg.W - 1), fy = y * (hg.H - 1);
  const i = Math.min(hg.W - 2, Math.floor(fx)), j = Math.min(hg.H - 2, Math.floor(fy)), rx = fx - i, ry = fy - j, k = j * hg.W + i;
  return (f[k] * (1 - rx) + f[k + 1] * rx) * (1 - ry) + (f[k + hg.W] * (1 - rx) + f[k + hg.W + 1] * rx) * ry;
}
/** The main vein's line along the highest ground: the offset (share of the width) and tilt whose line through the
 *  board's middle height has the highest mean Macro value (a slight pull to the centre breaks ties). foldY (mirror Y):
 *  untilted -- a tilted line would mirror into a chevron. */
function crestLine(hg, A, foldY) {
  let best = null;
  const maxDeg = foldY ? 0 : CREST_MAX_DEG;
  for (let deg = -maxDeg; deg <= maxDeg; deg += 5) {
    const th = deg * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
    for (let k = -15; k <= 15; k++) {
      const o = k * 0.02;
      let sum = 0, n = 0;
      for (let ly = -0.45; ly <= 0.4501; ly += 0.03) {
        const X = A * (0.5 + o) + ly * s, Y = 0.5 + ly * c;
        if (X < 0 || X > A) continue;
        sum += sampleGrid(hg, hg.m, X / A, Y); n++;
      }
      if (n < 10) continue;
      const score = sum / n - 0.03 * Math.abs(o) - 0.0005 * Math.abs(deg);
      if (!best || score > best.score) best = { score, cx: 0.5 + o, cy: 0.5, angle: th };
    }
  }
  return best;
}

function bilinear(ras, x, y) {
  const fx = x * (ras.W - 1), fy = y * (ras.H - 1);
  const i = Math.min(ras.W - 2, Math.max(0, Math.floor(fx))), j = Math.min(ras.H - 2, Math.max(0, Math.floor(fy)));
  const rx = fx - i, ry = fy - j, g = ras.g, W = ras.W, k = j * W + i;
  return (g[k] * (1 - rx) + g[k + 1] * rx) * (1 - ry) + (g[k + W] * (1 - rx) + g[k + W + 1] * rx) * ry;
}
/** Into 0..1 by mirroring at the edges (a zoomed-out or mirror-shifted board reads past them). */
const reflect = (t) => { t = Math.abs(t) % 2; return t > 1 ? 2 - t : t; };

// ── Follow Frame: the outline's signed distance raster + its axis ───────────────────────────────────────────────
/** The outline (primitives, board inches, editor frame: y down) over the board: { W, H, g } (g inches, negative inside,
 *  g[j * W + i] at board fraction (i / (W - 1), j / (H - 1)), y up) and its axis { cx, cy (board fractions), angle
 *  (radians, 0 = along the board) }: through the inside's centroid along its principal axis. */
export function buildOutline(primitives, widthIn, heightIn, foldX) {
  const field = outlineField(primitives);
  const step = Math.max(0.03, Math.max(widthIn, heightIn) / 200);
  const W = Math.max(8, Math.round(widthIn / step) + 1), H = Math.max(8, Math.round(heightIn / step) + 1);
  const d = new Float32Array(W * H);
  let n = 0, mx = 0, my = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i / (W - 1), y = j / (H - 1);
    const v = field.at(x * widthIn, (1 - y) * heightIn);
    d[j * W + i] = v;
    if (v < 0) { n++; mx += x * widthIn; my += y * heightIn; }
  }
  if (!n) return null;
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (d[j * W + i] >= 0) continue;
    const ex = (i / (W - 1)) * widthIn - mx, ey = (j / (H - 1)) * heightIn - my;
    sxx += ex * ex; syy += ey * ey; sxy += ex * ey;
  }
  // the principal axis' angle from the board's long (vertical) direction, kept within +-45 deg of it
  // (a near-round inside -- a square frame -- has no long axis: along the board then)
  let angle = Math.hypot(2 * sxy, syy - sxx) < 0.08 * (sxx + syy) ? 0 : 0.5 * Math.atan2(2 * sxy, syy - sxx);
  if (angle > Math.PI / 4) angle -= Math.PI / 2; else if (angle < -Math.PI / 4) angle += Math.PI / 2;
  const axis = foldX ? { cx: 0.5, cy: my / heightIn, angle: 0 } : { cx: mx / widthIn, cy: my / heightIn, angle };
  return { W, H, g: d, axis };
}

// ── per board: the built state, cached ─────────────────────────────────────────────────────────────────────────
const _byParams = new WeakMap();
const _recent = []; // [{ key, st }], the last few boards (the fit range and the heightmap pass the same board twice)

/** The board's plant sliders as the engine reads them (absent / not a number = the default; the cell rows times the
 *  species' own levels). */
function tweaksOf(sp, params) {
  const out = {};
  for (const r of PLANT_CONTROLS) {
    const raw = params?.[r.key];
    if (r.type === 'toggle') { out[r.id] = raw === true || raw === 1 ? 1 : 0; continue; }
    const v = typeof raw === 'number' && Number.isFinite(raw) ? Math.min(r.max, Math.max(r.min, raw)) : r.default;
    out[r.id] = r.mul ? v * sp.cells[r.id] : v;
  }
  return out;
}

/** Follow Hills' Macro sampler for this board (terrain.js's coarse pass, before its contrast curve), at board fraction
 *  (x, y up) of the leaf's unfolded frame -- or null on a Flat board / with no coarse noise handed in. */
function hillOf(params, noiseRefs, aspect, cMultiplier) {
  // the Macro field is the SHAPE's: folded by P.symmetry (TEXTURE SYMMETRY, Fred 2026-12-26 -- the leaf itself folds by the
  // texture's, stateFor below; the same flags on a board whose texture is 'Same as shape')
  const sym = params.symmetry, fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  if (params.shapeFlat === true || !noiseRefs || !noiseRefs.noiseCoarse) return null;
  const ms = params.macroScale === undefined ? 0.35 : params.macroScale; // terrain.js makeTerrainSampler's default
  const cFreq = (ms || 0.65) * cMultiplier;
  const seedFn = SeedTypes[params.seedType || 'perlin'] || SeedTypes.perlin;
  const refs = { noiseCoarse: noiseRefs.noiseCoarse };
  const rot = ((params.seedRotation || 0) * Math.PI) / 180, rc = Math.cos(rot), rs = Math.sin(rot);
  return {
    key: [cFreq, params.seedType || 'perlin', params.seedRotation || 0, fx, fy],
    M: (x, y) => {
      const su = fx ? Math.abs(x - 0.5) * 2 : x, sv = fy ? Math.abs(y - 0.5) * 2 : y;
      let cx = su * cFreq * aspect, cz = sv * cFreq;
      if (rot !== 0) { const r = cx * rc - cz * rs; cz = cx * rs + cz * rc; cx = r; }
      return seedFn(cx, cz, refs);
    },
  };
}

function stateFor(sp, params, aspect, noiseRefs, cMultiplier) {
  const hit = _byParams.get(params);
  if (hit && hit.aspect === aspect) return hit;
  const tw = tweaksOf(sp, params);
  // the leaf is laid in the TEXTURE's fold (it undoes the su / sv fold terrain.js hands the filter: core/fold.js)
  const sym = textureSymmetryOf(params);
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const heightIn = Number(params.heightIn) > 0 ? Number(params.heightIn) : 9;
  const widthIn = heightIn * aspect;
  const seed = Number.isFinite(params.seed) ? params.seed : 42;
  const outline = tw.followFrame >= 0.5 && Array.isArray(params.leafOutline) && params.leafOutline.length ? params.leafOutline : null;
  const hill = tw.followHills >= 0.5 && tw.followAmount > 0 && sp.layout !== 'none' ? hillOf(params, noiseRefs, aspect, cMultiplier) : null;
  const key = JSON.stringify([sp.id, seed, aspect, heightIn, fx, fy, VEIN_IDS.map((k) => tw[k]), outline, hill && hill.key]);
  let st = null;
  for (const r of _recent) if (r.key === key) st = r.st;
  if (!st) {
    const edge = outline ? buildOutline(outline, widthIn, heightIn, fx) : null;
    st = { edge, ras: buildVeinField(sp, { seed, aspect, heightIn, tw, straightMain: fx, axis: edge && edge.axis, hill, foldY: fy }) };
    _recent.unshift({ key, st });
    if (_recent.length > 4) _recent.pop();
  }
  const fineScale = Number(params.scale) > 0 ? Number(params.scale) : 3.7;
  const cs = CELL_IN * tw.cellSize * (3.7 / fineScale);
  const full = { ...st, aspect, fx, fy, offset: tw.offset, widthIn, heightIn, cs, cellK: tw.cellStrength, meshK: tw.meshStrength, R: tw.randomness,
    salt: sp.salt * 7 + (seed % 9973), warp: (Number.isFinite(params.warpIntensity) ? params.warpIntensity : 1) };
  _byParams.set(params, full);
  return full;
}

/** The cell walls + fine mesh at board point (x, y) for cell size cs (inches). */
function cellField(st, x, y, cs, noiseRefs) {
  const X = x * st.widthIn / cs, Y = y * st.heightIn / cs;
  const nw = noiseRefs && noiseRefs.noiseWarp;
  const wa = 0.18 * st.warp * (0.4 + 1.2 * st.R);
  const wx = nw ? nw.noise2(X * 0.35, Y * 0.35) * wa : 0, wy = nw ? nw.noise2(X * 0.35 + 7.3, Y * 0.35 + 2.1) * wa : 0;
  const jitter = 0.55 + 0.45 * st.R;
  let c = 0;
  if (st.cellK > 0) {
    const e = cellGap(X + wx, Y + wy, st.salt, jitter);
    const ww = 2 * Math.max(MIN_HALF_IN * 0.8 / cs, 0.045);
    c += st.cellK * (0.5 * Math.exp(-((e / ww) ** 2)) + 0.05 * (1 - Math.exp(-((e / 0.3) ** 2))));
  }
  if (st.meshK > 0) {
    const e = cellGap((X + wx) * MESH_DIV + 17.3, (Y + wy) * MESH_DIV + 5.1, st.salt + 101, jitter);
    const ww = 2 * Math.max(MIN_MESH_HALF_IN / (cs / MESH_DIV), 0.06);
    c += st.meshK * 0.26 * Math.exp(-((e / ww) ** 2));
  }
  return c;
}

/** A plant species' relief at the filter's (su, sv): veins from the raster, cells per point, the max of the two
 *  (0 .. ~2; withPlant adds it on top of the map). cMultiplier: the filter's Macro multiplier (Follow Hills). */
export function plantRelief(sp, su, sv, aspect, params, noiseRefs, cMultiplier) {
  const st = stateFor(sp, params, aspect, noiseRefs, cMultiplier);
  const x = reflect(st.fx ? 0.5 + su * 0.5 : su);
  // Leaf Offset (+ = up, board heights): the whole pattern is sampled `offset` lower, after the texture's fold is undone
  const y = reflect((st.fy ? 0.5 + sv * 0.5 : sv) - st.offset);
  let v = st.ras ? bilinear(st.ras, x, y) : 0;
  let g = 1; // Follow Frame: 1 = full-size cells, 0 = half size (at the outline)
  if (st.edge) {
    // Follow Frame: the veins fade out before the outline (a flat border strip: cells + mesh only), smaller cells toward it
    const inside = -bilinear(st.edge, x, y);
    const f = Math.max(0, Math.min(1, (inside - BORDER_IN) / EDGE_FADE_IN));
    v *= f * f * (3 - 2 * f);
    g = Math.max(0, Math.min(1, inside / CELL_EDGE_IN));
    g = g * g * (3 - 2 * g);
  }
  let c = 0;
  if (st.cellK > 0 || st.meshK > 0) {
    // near the outline: a cross-fade to a lattice of half-size cells (scaling one lattice's coordinates would shear it)
    c = g >= 1 ? cellField(st, x, y, st.cs, noiseRefs)
      : g <= 0 ? cellField(st, x, y, st.cs * 0.5, noiseRefs)
        : g * cellField(st, x, y, st.cs, noiseRefs) + (1 - g) * cellField(st, x, y, st.cs * 0.5, noiseRefs);
  }
  return v > c ? v : c;
}

export const LEAF_BY_ID = Object.freeze(Object.fromEntries(LEAF_SPECIES.map((sp) => [sp.id, sp])));

// ── the Plant panel's styles + the post-process ─────────────────────────────────────────────────────────────────
/** The Plant dropdown's options, in order: None (the default; absent on every board saved before = None) + the species. */
export const PLANT_TYPES = Object.freeze([
  Object.freeze({ id: 'none', label: 'None', leaf: null }),
  ...LEAF_SPECIES.map((sp) => Object.freeze({ id: sp.id, label: sp.label, leaf: sp })),
]);
/** The board's plant style (absent / unknown = None). */
export const plantOf = (p) => PLANT_TYPES.find((t) => t.id === (p && p.plant)) || PLANT_TYPES[0];
/** Whether a PLANT_CONTROLS row applies to the board: a plant is picked, a vein row only for a species with veins, a
 *  `when` row only while its toggle is on. */
export function plantRowApplies(r, p) {
  const t = plantOf(p);
  if (!t.leaf) return false;
  if (r.veins && t.leaf.layout === 'none') return false;
  return !r.when || p[r.when] === true || p[r.when] === 1;
}

const PLANT_GAIN = 0.5;   // the relief (veins ~0.8, cells ~0.3 at the defaults) on top of the map at Amount 1 (MEASURED 2026-12-26: 0.35 was lost in Smooth Hills' grain; 0.8 made the veins tall ridges in 3D, Fred: "less strong")
const AMOUNT_CURVE = 0.6; // Amount -> effect: amount^this (the Anatomy Amount's curve: the middle of the slider already shows)

/** The plant post-process: modeFunc (the filter, after the Anatomy body) + the plant's relief. None / Amount 0 hands back
 *  modeFunc itself -- the heights exactly as without the plant code. ctx: { cMultiplier } (the filter's Macro multiplier:
 *  Follow Hills reads the Macro field). */
export function withPlant(modeFunc, params, ctx) {
  const sp = plantOf(params).leaf;
  const amount = typeof params.plantAmount === 'number' && Number.isFinite(params.plantAmount) ? Math.max(0, Math.min(2, params.plantAmount)) : 0.6;
  if (!sp || amount <= 0) return modeFunc;
  const k = PLANT_GAIN * Math.pow(amount, AMOUNT_CURVE);
  return (su, sv, aspect, mp, noiseRefs) => modeFunc(su, sv, aspect, mp, noiseRefs) + k * plantRelief(sp, su, sv, aspect, mp, noiseRefs, ctx.cMultiplier);
}

/** True when board params `p` show a plant with Follow Frame on: its heightmap needs the frame's outline
 *  (core/flatten-band-outline.js leafOutlineOf). */
export function followsFrame(p) {
  return !!p && !!plantOf(p).leaf && (p.plantFollowFrame === true || p.plantFollowFrame === 1);
}
