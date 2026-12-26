/**
 * LEAF VEINS (Fred 2026-12-25, "Érable, chêne: wow"): a family of Noise Types, one per leaf species. The look of his
 * macro photos (.evidence/leaf): thick main vein(s), branching secondary veins, a network of polygon cells (areoles)
 * between them and a finer mesh inside each cell. Veins RAISED.
 *
 * DECLARED: every species is one row of LEAF_SPECIES (its layout recipe, how straight / broken / curved its veins
 * grow, its default tweaks); LEAF_MODES turns each row into a noise mode (id, label, cMultiplier, nominalRange, tweaks,
 * fn) and core/noise/index.js lists them after the existing filters. A new species = one new row.
 *
 * HOW A VEIN GROWS (Fred: "irregular but still straight overall"; the growth idea is ported from his T5 Palace plant
 * generator's KIND_PROFILES + seedMix, not imported): a vein has a fixed start and end. It walks there in small steps,
 * each step turning by a random amount and then pulled back toward its end point (`pull`), harder near the end, so it
 * always lands on its end: irregular, never drifting. A vein takes one LINE FAMILY, drawn by the species' shares:
 * 'droite' (small turns), 'cassee' (a few sharp kinks) or 'courbe' (leaves at an angle and bends back: a gentle arc).
 * Vein Randomness scales the turns, the kinks, the spacing and the branch angles. Its width tapers along the vein
 * with a little noise. Everything is drawn from the board's seed (seedMix), so every device grows the same leaf.
 *
 * SPEED: the veins are built ONCE per (species, seed, tweaks, board shape, symmetry) into a raster (heights, max of
 * every vein's rounded cross-section) and the per-point fn reads it bilinearly; the cells (cells.js cellGap, Worley f2 - f1)
 * are computed per point. Never reads the grid size (terrain.js terrainFitRange's memo relies on it).
 *
 * SYMMETRY: core/terrain.js folds su / sv before calling a filter (su = |zu - mirror| * 2). A leaf is laid out with
 * its main vein at the board's centre, so the fold is undone here (x = 0.5 + su / 2): the main vein sits ON the
 * mirror line and the mirrored half is the leaf's own other half. On a mirrored board the main vein grows without
 * sideways wobble (its width still varies), so the two halves meet on it without a crease.
 *
 * FOLLOW FRAME (Fred 2026-12-25, "a filter that takes the frame's contour into account"): a species' Follow Frame tweak
 * (off by default, so a board's look never changes with its frame unless asked). On, the frame's outline (params.leafOutline:
 * line / arc primitives in board inches, editor frame -- the same outline the Flatten Band follows, handed in by the
 * heightmap's callers through core/flatten-band-outline.js leafOutlineOf only while it is on) becomes the leaf's: the main
 * vein runs along the outline's long axis through its middle (Main Vein Position / Angle still move it), the veins taper
 * out at the contour, a thin marginal vein runs just inside it, and the cells shrink toward it.
 */
import { cellGap } from './cells.js';
import { outlineField } from '../flatten-band.js';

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

// ── the tweaks every species can show (a row lists the ones it uses; its defaults override `default`) ───────────────
export const LEAF_TWEAKS = Object.freeze({
  midribPos:    { key: 'midribPos',    label: 'Main Vein Position', default: 0,    min: -0.45, max: 0.45, step: 0.01, desc: 'Sideways shift of the main vein, a share of the board width (0 = centred)' },
  midribAngle:  { key: 'midribAngle',  label: 'Main Vein Angle',    default: 0,    min: -45,   max: 45,   step: 1,    desc: 'Tilt of the main vein, degrees (0 = along the board)' },
  veinHeight:   { key: 'veinHeight',   label: 'Vein Height',        default: 1,    min: 0,     max: 1.5,  step: 0.05, desc: 'How high the veins stand' },
  veinWidth:    { key: 'veinWidth',    label: 'Vein Width',         default: 1,    min: 0.5,   max: 2,    step: 0.05, desc: 'Thickness of every vein' },
  veinDensity:  { key: 'veinDensity',  label: 'Vein Density',       default: 1,    min: 0.5,   max: 2,    step: 0.05, desc: 'More / fewer side veins' },
  randomness:   { key: 'randomness',   label: 'Vein Randomness',    default: 0.5,  min: 0,     max: 1,    step: 0.05, desc: 'Wobble along each vein, uneven gaps and branch angles (0 = regular)' },
  cellSize:     { key: 'cellSize',     label: 'Cell Size',          default: 1,    min: 0.4,   max: 2.5,  step: 0.05, desc: 'Size of the polygon cells between the veins' },
  cellStrength: { key: 'cellStrength', label: 'Cell Walls',         default: 0.4,  min: 0,     max: 1,    step: 0.05, desc: 'Height of the cell walls' },
  meshStrength: { key: 'meshStrength', label: 'Fine Mesh',          default: 0.3,  min: 0,     max: 1,    step: 0.05, desc: 'The finer mesh inside each cell' },
  followFrame:  { key: 'followFrame',  label: 'Follow Frame',       default: 0,    min: 0,     max: 1,    step: 1,    desc: '1 = the board\'s cut outline becomes the leaf\'s: veins stop at it, cells shrink near it (0 = off)' },
});
const VEIN_KEYS = ['midribPos', 'midribAngle', 'veinHeight', 'veinWidth', 'veinDensity', 'randomness'];
const CELL_KEYS = ['cellSize', 'cellStrength', 'meshStrength'];
const FRAME_KEYS = ['followFrame'];

/**
 * The species. layout: one of LAYOUTS (below) with its recipe `at`; widths / heights per vein order (main, side,
 * small) -- half-widths in board heights (they scale with the board, never under MIN_HALF_IN); lines: per order the random turn
 * per step (radians, at Randomness 0.5) and the pull back toward the end (share of the heading error per step), the
 * line-family shares and the 'courbe' start angle; midrib: true when the species has a main vein down its middle
 * (the tests check it sits at the centre); range: the mode's nominalRange, MEASURED 2026-12-25 like the other filters'
 * (default tweaks, 8 seeds x 7x9 / 9x12 / 12x9 boards, the 0.5 / 99.5 percentiles).
 */
export const LEAF_SPECIES = [
  { id: 'leaf-maple', label: 'Leaf: Maple', range: [0.065, 0.562], salt: 11, midrib: true, layout: 'palmate',
    at: { base: 0.13, petiole: 0.2, primaries: [[0, 1.0], [-36, 0.95], [36, 0.95], [-72, 0.75], [72, 0.75]], sideGap: 0.085, sideAngle: 50, sideLen: 0.2, small: 1 },
    widths: [0.013, 0.006, 0.0032], heights: [1, 0.7, 0.45],
    lines: { turn: [0.018, 0.05, 0.08], pull: [0.10, 0.12, 0.14], families: { droite: 0.45, cassee: 0.25, courbe: 0.30 }, bend: 0.2 },
    defaults: { cellStrength: 0.3, meshStrength: 0.3 } },
  { id: 'leaf-oak', label: 'Leaf: Oak', range: [0.065, 0.551], salt: 23, midrib: true, layout: 'pinnate',
    at: { gap: 0.15, angle: 57, angleTip: 42, reach: 1.15, alternate: 0.5, shortEvery: 0.4, small: 3, smallAngle: 55, smallLen: 0.075, links: 2 },
    widths: [0.014, 0.0065, 0.0032], heights: [1, 0.74, 0.5],
    lines: { turn: [0.02, 0.075, 0.09], pull: [0.10, 0.09, 0.14], families: { droite: 0.2, cassee: 0.35, courbe: 0.45 }, bend: 0.24 },
    defaults: { cellStrength: 0.3, meshStrength: 0.3 } },
  { id: 'leaf-beech', label: 'Leaf: Beech', range: [0.067, 0.483], salt: 37, midrib: true, layout: 'pinnate',
    at: { gap: 0.072, angle: 50, angleTip: 43, reach: 1.3, alternate: 0.2, shortEvery: 0, small: 0, smallAngle: 50, smallLen: 0.04, links: 4 },
    widths: [0.012, 0.0055, 0.0025], heights: [1, 0.72, 0.42],
    lines: { turn: [0.012, 0.025, 0.07], pull: [0.12, 0.16, 0.14], families: { droite: 0.8, cassee: 0.05, courbe: 0.15 }, bend: 0.1 },
    defaults: { cellStrength: 0.35, meshStrength: 0.1, cellSize: 0.85 } },
  { id: 'leaf-fig', label: 'Leaf: Fig', range: [0.069, 0.551], salt: 41, midrib: true, layout: 'pinnate',
    at: { gap: 0.23, angle: 63, angleTip: 50, reach: 1.3, alternate: 0.4, shortEvery: 0, small: 3, smallAngle: 58, smallLen: 0.11, links: 4 },
    widths: [0.02, 0.0105, 0.0045], heights: [1, 0.8, 0.55],
    lines: { turn: [0.015, 0.04, 0.09], pull: [0.10, 0.10, 0.12], families: { droite: 0.35, cassee: 0.25, courbe: 0.40 }, bend: 0.16 },
    defaults: { cellStrength: 0.55, meshStrength: 0.45, cellSize: 1.1 } },
  { id: 'leaf-ginkgo', label: 'Leaf: Ginkgo', range: [0.06, 0.494], salt: 53, midrib: false, layout: 'fork',
    at: { base: -0.06, roots: 3, depth: 4, fan: 66, r0: 0.075, reach: 1.8 },
    widths: [0.008, 0.0055, 0.0045], heights: [1, 0.85, 0.75],
    lines: { turn: [0.015, 0.025, 0.03], pull: [0.12, 0.12, 0.12], families: { droite: 0.7, cassee: 0.1, courbe: 0.2 }, bend: 0.08 },
    defaults: { cellStrength: 0, meshStrength: 0 } },
  { id: 'leaf-fern', label: 'Leaf: Fern', range: [0.06, 0.512], salt: 67, midrib: true, layout: 'frond',
    at: { gap: 0.1, angle: 62, angleTip: 44, lenBase: 1.0, lenTip: 0.14, pinnuleGap: 0.055, pinnuleAngle: 52, pinnuleLen: 0.34 },
    widths: [0.012, 0.0055, 0.003], heights: [1, 0.78, 0.55],
    lines: { turn: [0.012, 0.035, 0.06], pull: [0.12, 0.12, 0.16], families: { droite: 0.5, cassee: 0.15, courbe: 0.35 }, bend: 0.14 },
    defaults: { cellStrength: 0, meshStrength: 0 } },
  { id: 'leaf-bamboo', label: 'Leaf: Bamboo', range: [0.06, 0.447], salt: 79, midrib: true, layout: 'parallel',
    at: { gap: 0.05, converge: 0.1, majorEvery: 3, links: 6 },
    widths: [0.011, 0.006, 0.003], heights: [1, 0.7, 0.35],
    lines: { turn: [0.006, 0.01, 0.04], pull: [0.14, 0.14, 0.2], families: { droite: 0.9, cassee: 0.05, courbe: 0.05 }, bend: 0.05 },
    defaults: { cellStrength: 0, meshStrength: 0.25, cellSize: 0.8 } },
  { id: 'leaf-cells', label: 'Leaf: Cells', range: [0.076, 0.417], salt: 97, midrib: false, layout: 'none', keys: ['randomness', ...CELL_KEYS, ...FRAME_KEYS],
    at: {}, widths: [0, 0, 0], heights: [0, 0, 0],
    lines: { turn: [0, 0, 0], pull: [1, 1, 1], families: { droite: 1 }, bend: 0 },
    defaults: { cellStrength: 0.9, meshStrength: 0.6 } },
];

// ── constants ──────────────────────────────────────────────────────────────────────────────────────────────────
// a vein / cell wall is never thinner than this half-width (inches): about 2.5 cells of the default 0.05" mesh wide, or
// the mesh catches it only where it crosses a vertex and draws it dotted / serrated (seen in the app, 4 x 6 board: at
// 0.028" the cell walls were spikes, at 0.045" the veins running against the mesh's diagonals were serrated)
const MIN_HALF_IN = 0.06;
const MIN_MESH_HALF_IN = 0.04; // the fine mesh's walls
const ORDER_FLOOR = [1.8, 1.15, 1]; // the floor per vein order (main, side, small): the main veins stay the thickest
const STEP = 0.01;            // vein walk step, board heights
const CELL_IN = 0.85;         // areole size at Cell Size 1, inches (Fine Scale 3.7)
const MESH_DIV = 2.5;         // the fine mesh: cells this many times smaller
// Follow Frame: the veins fade out over this much inside the outline (inches); the marginal vein runs this far inside it;
// the cells reach their full size this far inside it (half size at the outline)
const EDGE_FADE_IN = 0.3, MARGIN_IN = 0.16, CELL_EDGE_IN = 1.0;
const BASE = 0.06, GAIN = 0.6; // fn output = BASE + GAIN * relief (relief: veins 0..~1.5, cells 0..~0.6)

// ── vein growth ─────────────────────────────────────────────────────────────────────────────────────────────────
function pickFamily(fam, rnd) {
  let tot = 0;
  for (const k in fam) tot += fam[k];
  let r = rnd() * tot;
  for (const k in fam) { r -= fam[k]; if (r <= 0) return k; }
  return 'droite';
}
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** A vein from (ax, ay) to (bx, by), local frame, board heights: the points of its walk (lands exactly on b). */
function walk(ax, ay, bx, by, order, ctx, straight = false) {
  const { rnd, R, sp } = ctx;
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
  let h = Math.atan2(by - ay, bx - ax);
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
    vein(ctx, walk(p.x, p.y, p.x + Math.cos(a) * l, p.y + Math.sin(a) * l, order, ctx), order);
    side = -side;
  }
}

/** Thin cross links between two neighbouring veins (percurrent veins): `count` of them along the pair. */
function links(ctx, a, b, count, order = 2) {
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
      const main = walk(0, at.base, bx, by, 0, ctx, deg === 0 && ctx.straightMain);
      vein(ctx, main, 0, deg === 0 ? 1 : 0.9, deg === 0 ? 1 : 0.9); // the middle one is the main vein: the highest
      // side veins: alternating, uneven spacing, shorter toward the vein's end
      const sp = at.sideGap / D / l;
      let side = ctx.rnd() < 0.5 ? -1 : 1;
      for (let t = 0.12 + ctx.rnd() * sp; t < 0.97; t += sp * (1 + jit(ctx, 0.35))) {
        const p = along(main, t);
        const sa = p.h + side * (at.sideAngle + jit(ctx, 9)) * Math.PI / 180;
        const sl = at.sideLen * (1.15 - 0.7 * t) * (1 + jit(ctx, 0.25));
        const s = walk(p.x, p.y, p.x + Math.cos(sa) * sl, p.y + Math.sin(sa) * sl, 1, ctx);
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
    const main = walk(0, -0.35, 0, 1.35, 0, ctx, ctx.straightMain);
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
        const s = walk(p.x, p.y, p.x + Math.cos(a) * len, p.y + Math.sin(a) * len, 1, ctx);
        vein(ctx, s, 1);
        smallVeins(ctx, s, at.small, at.smallAngle, at.smallLen);
        if (prev && at.links > 0) links(ctx, prev, s, Math.round(at.links * len / 0.6) || 1);
        prev = s;
      }
    }
  },
  /** Repeated forks in a fan from the base (ginkgo). A few roots leave the base, each owning a slice of the fan; every
   *  vein forks in two each time the distance from the base doubles, the two branches taking half its slice each. So
   *  the veins stay evenly spaced as the fan widens and neighbours never cross. */
  fork(ctx) {
    const { at } = ctx;
    const fan = at.fan * Math.PI / 180;
    const polar = (r, th) => [Math.sin(th) * r, at.base + Math.cos(th) * r];
    let tips = [];
    const d0 = 2 * fan / at.roots;
    for (let k = 0; k < at.roots; k++) {
      const th = -fan + (k + 0.5) * d0 + jit(ctx, d0 * 0.1), r = at.r0 * (1 + jit(ctx, 0.15));
      const [x, y] = polar(r, th);
      vein(ctx, walk(0, at.base, x, y, 0, ctx), 0);
      tips.push({ x, y, th, d: d0, r });
    }
    for (let level = 1; level <= at.depth; level++) {
      const next = [];
      const order = Math.min(2, level);
      for (const t of tips) {
        for (const s of [-1, 1]) {
          const th = t.th + s * t.d / 4 + jit(ctx, t.d * 0.08);
          const r = level === at.depth ? at.reach : t.r * 2 * (1 + jit(ctx, 0.15));
          const [x, y] = polar(r, th);
          vein(ctx, walk(t.x, t.y, x, y, order, ctx), order);
          next.push({ x, y, th, d: t.d / 2, r });
        }
      }
      tips = next;
    }
  },
  /** A frond (fern): rachis, alternating pinnae shorter toward the top, pinnules along each pinna. */
  frond(ctx) {
    const { at, D, hw } = ctx;
    const main = walk(0, -0.35, 0, 1.35, 0, ctx, ctx.straightMain);
    vein(ctx, main, 0);
    for (const side of [-1, 1]) {
      let ly = -0.3 + (side > 0 ? 0.5 : 0) * at.gap / D;
      while (ly < 1.3) {
        const f = Math.max(0, Math.min(1, ly));
        const p = along(main, (ly + 0.35) / 1.7);
        const ang = (at.angle + (at.angleTip - at.angle) * f + jit(ctx, 6)) * Math.PI / 180;
        const len = hw * (at.lenBase + (at.lenTip - at.lenBase) * f) / Math.sin(ang) * (1 + jit(ctx, 0.1));
        const a = Math.PI / 2 - side * ang;
        const pin = walk(p.x, p.y, p.x + Math.cos(a) * len, p.y + Math.sin(a) * len, 1, ctx);
        vein(ctx, pin, 1);
        // pinnules both sides, alternating, toward the pinna's tip
        const n = Math.max(1, Math.round(len / (at.pinnuleGap / D)));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.6 + jit(ctx, 0.2)) / (n + 0.5);
          const q = along(pin, t);
          const s = k % 2 ? 1 : -1;
          const pa = q.h + s * (at.pinnuleAngle + jit(ctx, 8)) * Math.PI / 180;
          // never past half way to the next pinna: neighbouring pinnae's pinnules do not cross
          const pl = Math.min(len * at.pinnuleLen * (1 - 0.6 * t), 0.5 * at.gap / D) * (1 + jit(ctx, 0.2));
          vein(ctx, walk(q.x, q.y, q.x + Math.cos(pa) * pl, q.y + Math.sin(pa) * pl, 2, ctx), 2);
        }
        ly += at.gap / D * (1 - 0.35 * f) * (1 + jit(ctx, 0.2));
      }
    }
  },
  /** Parallel veins along the leaf (bamboo / grass), a thicker one in the middle and every few, short cross links. */
  parallel(ctx) {
    const { at, D, hw } = ctx;
    const xs = [0];
    const sp = at.gap / D;
    for (const side of [-1, 1]) for (let x = sp; x < hw * 1.9 + 0.35; x += sp * (1 + jit(ctx, 0.35))) xs.push(side * x);
    xs.sort((a, b) => a - b);
    const all = xs.map((x) => {
      const centre = x === 0;
      const major = !centre && Math.abs(Math.round(x / sp)) % at.majorEvery === 0;
      const pts = walk(x, -0.35, x * (1 - at.converge), 1.35, centre ? 0 : 1, ctx, centre && ctx.straightMain);
      vein(ctx, pts, centre ? 0 : major ? 1 : 2, centre ? 1 : major ? 1 : 1.3);
      return pts;
    });
    for (let k = 0; k + 1 < all.length; k++) links(ctx, all[k], all[k + 1], Math.round(at.links * D * (1 + jit(ctx, 0.4))), 2);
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
  const { seed = 42, aspect = 7 / 9, heightIn = 9, tw, straightMain = false, axis = null } = opts;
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
  LAYOUTS[sp.layout](ctx);
  // local -> world (board heights): the main vein through (cx, cy), tilted by the angle (axis: Follow Frame's outline axis)
  const cx = A * ((axis ? axis.cx : 0.5) + tw.midribPos), cy = axis ? axis.cy : 0.5;
  const th = tw.midribAngle * Math.PI / 180 + (axis ? axis.angle : 0), c = Math.cos(th), s = Math.sin(th);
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
    const h0 = sp.heights[v.order] * v.hm * tw.veinHeight, h1 = h0 * 0.8;
    const wn = Array.from({ length: 7 }, () => wrnd() * 2 - 1);
    drawVein(ras, out, w0, w1, h0, h1, wn, R);
  }
  return ras;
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

function tweaksOf(sp, params) {
  const t = params.tweaks ?? {};
  const out = {};
  for (const k of [...VEIN_KEYS, ...CELL_KEYS, ...FRAME_KEYS]) {
    const d = sp.defaults[k] ?? LEAF_TWEAKS[k].default;
    out[k] = Number.isFinite(t[k]) ? t[k] : d;
  }
  return out;
}

function stateFor(sp, params, aspect) {
  const hit = _byParams.get(params);
  if (hit && hit.aspect === aspect) return hit;
  const tw = tweaksOf(sp, params);
  const sym = params.symmetry;
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const heightIn = Number(params.heightIn) > 0 ? Number(params.heightIn) : 9;
  const widthIn = heightIn * aspect;
  const seed = Number.isFinite(params.seed) ? params.seed : 42;
  const outline = tw.followFrame >= 0.5 && Array.isArray(params.leafOutline) && params.leafOutline.length ? params.leafOutline : null;
  const key = JSON.stringify([sp.id, seed, aspect, heightIn, fx, fy, VEIN_KEYS.map((k) => tw[k]), outline]);
  let st = null;
  for (const r of _recent) if (r.key === key) st = r.st;
  if (!st) {
    const edge = outline ? buildOutline(outline, widthIn, heightIn, fx) : null;
    st = { edge, ras: buildVeinField(sp, { seed, aspect, heightIn, tw, straightMain: fx, axis: edge && edge.axis }) };
    _recent.unshift({ key, st });
    if (_recent.length > 4) _recent.pop();
  }
  const fineScale = Number(params.scale) > 0 ? Number(params.scale) : 3.7;
  const cs = CELL_IN * tw.cellSize * (3.7 / fineScale);
  const full = { ...st, aspect, fx, fy, widthIn, heightIn, cs, marginH: sp.layout === 'none' ? 0 : 0.55 * tw.veinHeight,
    marginW: Math.max(MIN_HALF_IN, 0.004 * heightIn * tw.veinWidth), cellK: tw.cellStrength, meshK: tw.meshStrength, R: tw.randomness,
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

/** The species' noise fn: veins from the raster, cells per point, max of the two. */
function makeFn(sp) {
  return (su, sv, aspect, params, noiseRefs) => {
    const st = stateFor(sp, params, aspect);
    const x = reflect(st.fx ? 0.5 + su * 0.5 : su);
    const y = reflect(st.fy ? 0.5 + sv * 0.5 : sv);
    let v = st.ras ? bilinear(st.ras, x, y) : 0;
    let g = 1; // Follow Frame: 1 = full-size cells, 0 = half size (at the outline)
    if (st.edge) {
      // Follow Frame: the veins fade out at the outline, a marginal vein just inside it, smaller cells toward it
      const inside = -bilinear(st.edge, x, y);
      const f = Math.max(0, Math.min(1, inside / EDGE_FADE_IN));
      v *= f * f * (3 - 2 * f);
      const q = Math.abs(inside - MARGIN_IN) / st.marginW;
      if (q < 1 && st.marginH > 0) { const m = st.marginH * profile(q); if (m > v) v = m; }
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
    return BASE + GAIN * (v > c ? v : c);
  };
}

const _byId = Object.fromEntries(LEAF_SPECIES.map((sp) => [sp.id, sp]));
/** True when board params `p` show a leaf species with Follow Frame on: its heightmap needs the frame's outline
 *  (core/flatten-band-outline.js leafOutlineOf). */
export function followsFrame(p) {
  if (!p || !_byId[p.noiseType]) return false;
  const t = p.filterTweaks && p.filterTweaks[p.noiseType];
  return !!t && Number(t.followFrame) >= 0.5;
}

/** The noise modes, one per species, in LEAF_SPECIES order (core/noise/index.js lists them after the others). */
export const LEAF_MODES = LEAF_SPECIES.map((sp) => {
  const keys = sp.keys ?? [...VEIN_KEYS, ...CELL_KEYS, ...FRAME_KEYS];
  return Object.freeze({
    id: sp.id,
    label: sp.label,
    cMultiplier: 2.0,
    nominalRange: sp.range,
    tweaks: keys.map((k) => ({ ...LEAF_TWEAKS[k], default: sp.defaults[k] ?? LEAF_TWEAKS[k].default })),
    fn: makeFn(sp),
  });
});
