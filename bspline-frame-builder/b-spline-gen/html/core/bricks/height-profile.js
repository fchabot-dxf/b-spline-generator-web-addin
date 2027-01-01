/**
 * core/bricks/height-profile.js — PORTABLE (see rng.js). H23 item 73(c): the 3D height PROFILE
 * within a single brick's own top face -- a rounded "shoulder" near the edge, a slight CROWN
 * (dome) toward the centre, and random chipped corners -- declared per set as
 * `set.heightProfile = {edgeRadiusIn, crown, chipRate, chipSizeIn, surfaceShare, edgeNoiseIn?,
 * edgeNoiseScaleIn?}` (advisor,
 * referencing shots/advisor/brick_3d_compare.png: "rounded worn edges + slight crown + chipped
 * corners + real photo surface"). All pure geometry (distance-to-edge, declared sine easing,
 * seeded chip placement) -- no image/raster dependency, so it stays inside the portable core.
 *
 * The "real photo surface" detail (a de-lit, high-pass version of the brick's own sample photo)
 * is EXPLICITLY NOT built here: it needs real pixel decoding (blur, luminance), which a zero-
 * dependency core can't do (core/bricks/ has no canvas -- the SAME split already approved for the
 * 'continuous' profile's own pixel blending, item 72). `brickTopHeight` instead takes an OPTIONAL
 * `sampleDetailAt(x, y, brick)` callback -- the adapter's own job to supply, returning a value in
 * [-1, 1] (above/below the sample's own mean), scaled here by `surfaceShare * reliefIn`. Omitted,
 * the shape-only height (shoulder + crown + chips) is still a complete, correct answer on its own.
 */
import { mulberry32, seedFor } from './rng.js';
import { valueNoise2 } from './noise2d.js';
import { ornamentCutIn, stoneFrameOf } from './ornaments.js';
import { STONE_FACE_FIELDS } from './stone-fills.js'; // stone-fills (2026-12-31): the outline faces // ornamental tiles: the ONE motif height rule (a band piece's and a quoin's face)
import { TOP_PROFILES } from './library.js';

/** Perpendicular distance from (x,y) to the nearest EDGE of a convex polygon (every brick this
 *  engine produces -- a plain quad, or a mitred triangle/pentagon -- is convex). */
function distanceToNearestEdge(x, y, polygon) {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 1e-12 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
    const px = a.x + t * dx, py = a.y + t * dy;
    const d = Math.hypot(x - px, y - py);
    if (d < best) best = d;
  }
  return best;
}

/** The polygon's own centroid's distance to its nearest edge -- an approximate "how far can you
 *  get from every edge" scale, good enough for the near-rectangular shapes here (never an exact
 *  inradius solve; a declared simplification, matching this file's own general precision level). */
function maxInteriorDistance(polygon) {
  const cx = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
  const cy = polygon.reduce((s, p) => s + p.y, 0) / polygon.length;
  return distanceToNearestEdge(cx, cy, polygon) || 1e-6;
}

// 2026-10-10 (seat A; the phone map, loaded board: distanceToNearestEdge 12.3 s of self time over 44 slow actions):
// brickTopHeight runs per SAMPLE POINT, but maxInteriorDistance and the chip draw are per-BRICK constants -- computed
// once per polygon / brick + seed now (polygons are never edited in place: a changed shape is a new array). Same
// arithmetic, same heights (tests/brick-height-cache-identical.test.js).
const _maxInteriorByPolygon = new WeakMap();
function maxInteriorDistanceOf(polygon) {
  let d = _maxInteriorByPolygon.get(polygon);
  if (d === undefined) { d = maxInteriorDistance(polygon); _maxInteriorByPolygon.set(polygon, d); }
  return d;
}
const _chipByBrick = new WeakMap(); // brick -> { seed, chipRate, polygon, corner (null = no chip) }
function chipCornerOf(brick, seed, chipRate) {
  const c = _chipByBrick.get(brick);
  if (c && c.seed === seed && c.chipRate === chipRate && c.polygon === brick.polygon && c.id === brick.id) return c.corner;
  const cellId = hashId(brick.id);
  const hasChip = mulberry32(seedFor(seed, 'chip', cellId))() < chipRate;
  const corner = hasChip ? brick.polygon[Math.floor(mulberry32(seedFor(seed, 'chip-corner', cellId))() * brick.polygon.length)] : null;
  _chipByBrick.set(brick, { seed, chipRate, polygon: brick.polygon, id: brick.id, corner });
  return corner;
}

/** Hash an id (brick ids are a mix of numbers and formatted strings, e.g. 'frame-12') to a plain
 *  integer, for seedFor's own cellId slot. */
function hashId(id) {
  if (typeof id === 'number') return id | 0;
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

const sineEase = (t) => Math.sin(Math.max(0, Math.min(1, t)) * Math.PI / 2);

/** A ROUND dome (heightProfile.crownRound): the stone's own ellipse (its vertices' centroid + spread) as a smooth cap,
 *  sqrt(1 - q / 2) for q the point's squared ellipse distance (q = 2 at the vertices), brought to 0 at the edge over the
 *  inner third -- no ridges (a dome over the plain nearest-edge distance shows the polygon's straight skeleton as a
 *  pyramid's ridges). [0, 1]; cached per polygon. */
const _ellipseByPolygon = new WeakMap();
function ellipseOf(polygon) {
  let e = _ellipseByPolygon.get(polygon);
  if (e) return e;
  const n = polygon.length, cx = polygon.reduce((s, q) => s + q.x, 0) / n, cy = polygon.reduce((s, q) => s + q.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const q of polygon) { const dx = q.x - cx, dy = q.y - cy; sxx += dx * dx / n; syy += dy * dy / n; sxy += dx * dy / n; }
  const det = sxx * syy - sxy * sxy || 1e-12;
  e = { cx, cy, ixx: syy / det, iyy: sxx / det, ixy: -sxy / det };
  _ellipseByPolygon.set(polygon, e);
  return e;
}
function roundDome(x, y, polygon, dist, maxDist) {
  const e = ellipseOf(polygon), dx = x - e.cx, dy = y - e.cy;
  const q = e.ixx * dx * dx + 2 * e.ixy * dx * dy + e.iyy * dy * dy;
  return Math.sqrt(Math.max(0, 1 - q / 2)) * sineEase(dist / (maxDist / 3));
}

/** The quoin system (Fred 2026-12-28, core/bricks/quoin-types.js): the declared quoin LOOK's inches -- the FACE (tooled: a
 *  drafted margin round a striated field; rock: a drafted margin round a rough boss; pillow: a cushion dome; diamond: a
 *  pyramid to a point or ridge; motif: an ORNAMENT_MOTIFS tile over the face inside the edge, ornaments.js ornamentCutIn -- the
 *  same rule a band's ornament piece reads) and the EDGE (square; chamfer,
 *  45 deg; bevel, a broad 1:2 slope; round, a quarter round; vjoint, down to the joint's floor so two stones meet in a V). */
export const QUOIN_FACE = Object.freeze({ marginIn: 0.07, toolPitchIn: 0.07, toolDepthIn: 0.012, rockIn: 0.05, rockScaleIn: 0.14, pillowIn: 0.07, diamondIn: 0.11 });
/** A quoin piece's height: the face and the edge cut DOWN from the stone's top -- its relief lift (heightOffset) over the
 *  set's relief, never above the board's clamp (reliefMaxIn: engine.js sampleHeight) -- so the clamp never flattens a motif
 *  or the tooling of a raised stone. A flat top otherwise (like a motif's topFlat plateau: no shoulder, crown or chips). */
/** The flat TOP a face look cuts down from: the piece's relief lift over the set's relief, never above the board's clamp
 *  (reliefMaxIn) -- a quoin's (quoinTopHeight) and a band ornament piece's (brickTopHeight). */
export const faceTopIn = (brick, set) => Math.min((set.reliefIn ?? 0.125) + (brick.heightOffset || 0), set.reliefMaxIn ?? 0.25);
/** A quoin stone's motif faces up the board (board inches grow down) -- the frame band's pieces face outward instead; a stone
 *  laid under a stone rule whose motifs face the opening carries its own (quoinLook.motifUp, engine.js / stone-slabs.js motifUpOf). */
export const QUOIN_MOTIF_UP = Object.freeze({ x: 0, y: -1 });
/** ORNAMENT WEAR (Fred 2026-12-31, "can ornament also get weathered"; then "more irregular, bite deeper while other places are
 *  left cleaner ... even the surface beside the ornament"): a piece with a face look (a band tile's ornament, a quoin's Plain /
 *  Tooled / Rock / Pillow / Diamond / Motif face; curve-end stones are quoins) is flat-faced, so the plain brick's shoulder /
 *  chips / photo texture never reached it. The Wear (the style's edgeNoiseIn, 0 at Wear 0 and on Clean: nothing changes) now takes
 *  inches OFF the finished piece, PATCHILY: one seeded low-frequency mask over the WHOLE piece (field, border, motif alike)
 *  decides where it bites -- Wear sets how much area is bitten and how deep (up to ~2.5x the even wear at Wear 1), the rest
 *  stays nearly clean. In a bitten patch the edge rounds wider and ragged, a seeded chip dips a corner, the brick photo texture
 *  pits the face and a finer noise erodes irregular bites. No bite goes below the ground (the piece's own height, `baseIn`).
 *  Returns inches <= 0 to ADD to the piece's height. */
export const ORNAMENT_WEAR_FULL_NOISE_IN = 0.04; // the style's edgeNoiseIn at Wear 1 (brick-surface-styles.js weathered.wear)
export const ORNAMENT_WEAR_PATCH_IN = 0.45; // the patch mask's feature size (inches)
const smooth01 = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
export function ornamentWearIn(x, y, brick, set, seed, sampleDetailAt, topIn, baseIn) {
  const hp = set.heightProfile || {};
  const edgeNoiseIn = hp.edgeNoiseIn ?? 0;
  if (!(edgeNoiseIn > 0)) return 0;
  const wear = Math.min(1, edgeNoiseIn / ORNAMENT_WEAR_FULL_NOISE_IN);
  const reliefIn = set.reliefIn ?? 0.125, depth = Math.max(0, topIn);
  const cap = Math.max(0, Number.isFinite(baseIn) ? baseIn : depth);
  const cell = hashId(brick.id);
  // the patch mask: where (and how hard) this piece is bitten; Wear widens the bitten area (thresh 0.9 -> 0.5) and deepens it
  const patch = valueNoise2(seedFor(seed, 'orn-wear-patch', cell), x / ORNAMENT_WEAR_PATCH_IN, y / ORNAMENT_WEAR_PATCH_IN);
  const bite = smooth01((patch - (0.9 - 0.4 * wear)) / 0.2);
  const k = wear * (0.12 + 2.4 * bite);
  const dist = distanceToNearestEdge(x, y, brick.polygon);
  let dip = 0;
  const radius = (hp.edgeRadiusIn ?? 0) * (1 + bite), scale = hp.edgeNoiseScaleIn ?? 0;
  if (radius > 1e-6) {
    const d = scale > 0 ? Math.max(0, dist + edgeNoiseIn * (valueNoise2(seedFor(seed, 'edge-wear', 0), x / scale, y / scale) * 2 - 1)) : dist;
    dip += k * Math.min(depth, reliefIn) * (1 - sineEase(d / radius));
  }
  const chipRate = hp.chipRate ?? 0, chipSizeIn = hp.chipSizeIn ?? 0;
  if (chipRate > 0 && chipSizeIn > 0) {
    const corner = chipCornerOf(brick, seed, chipRate);
    if (corner) {
      const dCorner = Math.hypot(x - corner.x, y - corner.y);
      if (dCorner < chipSizeIn * (1 + bite)) dip += k * depth * (1 - sineEase(dCorner / (chipSizeIn * (1 + bite))));
    }
  }
  const share = Math.max(0, Math.min(1, hp.surfaceShare ?? 0));
  if (sampleDetailAt && share > 0) dip += k * 0.6 * reliefIn * share * (1 - Math.max(-1, Math.min(1, sampleDetailAt(x, y, brick)))) / 2;
  if (bite > 0) { // irregular bites: a finer noise, only its high lobes, eating into the bitten patch
    const f = valueNoise2(seedFor(seed, 'orn-wear-pit', cell), x / (ORNAMENT_WEAR_PATCH_IN / 4), y / (ORNAMENT_WEAR_PATCH_IN / 4));
    dip += wear * bite * smooth01((f - 0.45) / 0.35) * 0.5 * reliefIn;
  }
  return -Math.min(dip, cap);
}

/**
 * THE FACES (stone-fills, Fred 2026-12-31: one declared table, was an if / else chain -- the existing faces' inches unchanged,
 * pinned in tests/stone-fills-pins.test.js): QUOIN_PARAMS.face -> (c) => inches added to the stone's flat top (<= 0), with
 * c = { x, y, brick, L (the look), P, top, d (to the nearest edge), m (the deepest inside distance), edged (the edge
 * treatment's width), seed }. plain: none. The OUTLINE faces (stepped, sunk_panel, pulvinated, boss) are defined by the
 * distance to the stone's edge (stone-fills.js STONE_FACE_FIELDS), over the stone's own frame (ornaments.js stoneFrameOf).
 */
const outlineFace = (id) => (c) => {
  const G = stoneFrameOf(c.P, QUOIN_MOTIF_UP, c.edged), d = c.d - c.edged;
  return STONE_FACE_FIELDS[id](c.x, c.y, G, { d, t: c.d - G.m });
};
export const STONE_FACES = Object.freeze({
  plain: null,
  tooled: (c) => (c.d > QUOIN_FACE.marginIn + c.edged ? -(QUOIN_FACE.toolDepthIn * 0.5 * (1 - Math.cos((2 * Math.PI * (c.x - c.y)) / (QUOIN_FACE.toolPitchIn * Math.SQRT2)))) : 0),
  rock: (c) => {
    const F = QUOIN_FACE;
    const n = valueNoise2(seedFor(c.seed, 'quoin-rock', hashId(c.brick.id)), c.x / F.rockScaleIn, c.y / F.rockScaleIn);
    const n2 = valueNoise2(seedFor(c.seed, 'quoin-rock2', hashId(c.brick.id)), c.x / (F.rockScaleIn / 3), c.y / (F.rockScaleIn / 3));
    const rise = sineEase((c.d - F.marginIn - c.edged) / 0.03); // the margin drafted down, the boss rising off it over ~a joint
    return -(F.rockIn * (1 - rise * (0.45 + 0.4 * n + 0.15 * n2)));
  },
  pillow: (c) => -(QUOIN_FACE.pillowIn * (1 - roundDome(c.x, c.y, c.P, c.d, c.m))),
  diamond: (c) => -(Math.min(QUOIN_FACE.diamondIn, 0.5 * c.m) * (1 - Math.min(1, c.d / c.m))),
  // ornamental tiles (Fred 2026-12-28): the Corners pick's motif (an ORNAMENT_MOTIFS tile, its profile / relief or the
  // motif's own) over the stone's face inside the edge -- the motif's own border is the stone's margin; a fill's scale and
  // border ride along (stone-fills: absent = 1 and the auto border)
  motif: (c) => ornamentCutIn({ id: c.L.motif, profile: c.L.motifProfile, relief: c.L.motifRelief, up: c.L.motifUp || QUOIN_MOTIF_UP, insetIn: c.edged,
    ...(c.L.motifScale != null ? { scale: c.L.motifScale } : {}), ...(c.L.motifBorder != null ? { borderIn: c.L.motifBorder } : {}) }, c.P, c.x, c.y),
  // stone-fills (Fred 2026-12-31, the sheet's outline rows)
  stepped: outlineFace('stepped'),
  sunk_panel: outlineFace('sunk_panel'),
  pulvinated: outlineFace('pulvinated'),
  boss: outlineFace('boss'),
});
export function quoinTopHeight(x, y, brick, set, seed, sampleDetailAt) {
  const L = brick.quoinLook, P = brick.polygon;
  const top = faceTopIn(brick, set);
  const d = distanceToNearestEdge(x, y, P), m = maxInteriorDistanceOf(P), w = L.edgeIn > 0 ? L.edgeIn : 0.04;
  const edged = L.edge === 'chamfer' || L.edge === 'bevel' || L.edge === 'round' || L.edge === 'vjoint' ? w : 0;
  const face = Object.hasOwn(STONE_FACES, L.face) ? STONE_FACES[L.face] : null; // an unknown face: the flat top
  const h = face ? top + face({ x, y, brick, L, P, top, d, m, edged, seed }) : top;
  // the edge, cut into whatever the face left
  let cut = 0;
  if (L.edge === 'chamfer') cut = Math.max(0, w - d);
  else if (L.edge === 'vjoint') cut = top * Math.max(0, 1 - d / w);
  else if (L.edge === 'bevel') cut = 0.5 * Math.max(0, 3 * w - d);
  else if (L.edge === 'round') { const t = Math.max(0, Math.min(1, d / w)); cut = w * (1 - Math.sqrt(1 - (1 - t) * (1 - t))); }
  const out = Math.min(h, top - cut);
  return out + ornamentWearIn(x, y, brick, set, seed, sampleDetailAt, top, out); // every face look weathers (Fred 2026-12-31)
}

/** A brick's own TILT (heightProfile.tiltIn, a split stone's face): a seeded direction and amount (0.5-1 x tiltIn), as
 *  { cx, cy, ux, uy, k } -- the height rises k inches per inch along (ux, uy) from the polygon's centroid, so the face
 *  drops / rises up to tiltIn / 2 at its farthest vertex. Per brick + seed (cached like the chip draw). */
const _tiltByBrick = new WeakMap();
function tiltOf(brick, seed, tiltIn) {
  const c = _tiltByBrick.get(brick);
  if (c && c.seed === seed && c.tiltIn === tiltIn && c.polygon === brick.polygon && c.id === brick.id) return c.t;
  const P = brick.polygon, cx = P.reduce((a, p) => a + p.x, 0) / P.length, cy = P.reduce((a, p) => a + p.y, 0) / P.length;
  const r = Math.max(...P.map((p) => Math.hypot(p.x - cx, p.y - cy))) || 1e-6;
  const rng = mulberry32(seedFor(seed, 'tilt', hashId(brick.id)));
  const a = rng() * 2 * Math.PI, amt = 0.5 + 0.5 * rng();
  const t = { cx, cy, ux: Math.cos(a), uy: Math.sin(a), k: (tiltIn * amt) / (2 * r) };
  _tiltByBrick.set(brick, { seed, tiltIn, polygon: brick.polygon, id: brick.id, t });
  return t;
}

/** brick-turned-units (library.js TOP_PROFILES): a top profile's SECTION -- the share [0, 1] of its rise at `t`, the
 *  point's distance from the axis over its reach on that side (0 on the axis, 1 at the piece's edge). */
const TOP_SECTIONS = Object.freeze({
  ridge: (t) => 1 - t, // two plane faces meeting at the arris
  round: (t) => Math.sqrt(Math.max(0, 1 - t * t)), // a half round (an ellipse when the rise is not the reach)
});
/** A piece's top AXIS (band-motif.js / layouts/bond.js lay it, in board inches): a LINE through (ax, ay) whose across-
 *  direction is the unit (ux, uy) -- signed distance d = (p - a) . u -- or a CIRCLE (cx, cy, r) -- d = |p - c| - r; `a` is
 *  the reach on the negative side, `b` on the positive one (a half unit's arris on its edge: one reach 0). */
export function topAxisDistance(axis, x, y) {
  return axis.kind === 'circle' ? Math.hypot(x - axis.cx, y - axis.cy) - axis.r : (x - axis.ax) * axis.ux + (y - axis.ay) * axis.uy;
}
/** The rise share [0, 1] of a piece's top profile at (x, y): 1 on the axis, 0 at its reach (and past it). */
export function topProfileShare(top, x, y) {
  const def = TOP_PROFILES[top.profile], section = def && TOP_SECTIONS[def.section];
  if (!section || !top.axis) return 1;
  const d = topAxisDistance(top.axis, x, y), reach = d < 0 ? top.axis.a : top.axis.b;
  if (!(reach > 1e-9)) return Math.abs(d) < 1e-9 ? 1 : 0;
  return Math.max(0, Math.min(1, section(Math.min(1, Math.abs(d) / reach))));
}
/** The axis written onto a drawn piece (one attribute, read back by the height mask): 'L ax ay ux uy a b' | 'C cx cy r a b'. */
export function encodeTopAxis(axis) {
  const f = (v) => +(+v).toFixed(6);
  return axis.kind === 'circle' ? ['C', axis.cx, axis.cy, axis.r, axis.a, axis.b].map((v, i) => (i ? f(v) : v)).join(' ')
    : ['L', axis.ax, axis.ay, axis.ux, axis.uy, axis.a, axis.b].map((v, i) => (i ? f(v) : v)).join(' ');
}
export function decodeTopAxis(text) {
  const [k, ...n] = String(text || '').trim().split(/\s+/);
  const v = n.map(Number);
  if (k === 'C' && v.length === 5 && v.every(Number.isFinite)) return { kind: 'circle', cx: v[0], cy: v[1], r: v[2], a: v[3], b: v[4] };
  if (k === 'L' && v.length === 6 && v.every(Number.isFinite)) return { kind: 'line', ax: v[0], ay: v[1], ux: v[2], uy: v[3], a: v[4], b: v[5] };
  return null;
}

/**
 * The height (inches) of a brick's own top face at board-inch point (x,y), shape-only plus an
 * optional surface-detail contribution. Does NOT clamp to reliefMaxIn (engine.js's sampleHeight
 * -- the one place every source of height variation funnels through -- does that).
 *
 * @param {number} x @param {number} y — board-inch point, assumed inside `brick.polygon`
 * @param {{polygon:{x:number,y:number}[], id:(number|string), heightOffset?:number}} brick
 * @param {object} set — a library.BRICK_SETS entry (reads set.heightProfile, set.reliefIn)
 * @param {number} seed
 * @param {(x:number,y:number,brick:object)=>number} [sampleDetailAt] — adapter-supplied, see header
 * @returns {number} height in inches (shape + detail + this brick's own existing heightOffset)
 */
export function brickTopHeight(x, y, brick, set, seed, sampleDetailAt) {
  // the quoin system (Fred 2026-12-28): a quoin piece of a Corners pick with a declared look (quoin-types.js quoinLookOf)
  if (brick.quoinLook) return quoinTopHeight(x, y, brick, set, seed, sampleDetailAt);
  // ornamental tiles (Fred 2026-12-28, core/bricks/ornaments.js): a band piece carrying an ornament is a flat face (no
  // shoulder, crown, photo detail or chips) with its motif cut DOWN from it -- the same rule as a quoin's motif face
  if (brick.ornament) {
    const top = faceTopIn(brick, set), base = top + ornamentCutIn(brick.ornament, brick.polygon, x, y);
    return base + ornamentWearIn(x, y, brick, set, seed, sampleDetailAt, top, base);
  }
  // 2026-10-11 (Fred: a motif's raised pieces read as plateaus): a `topFlat` piece is flat at the relief -- no shoulder,
  // crown, photo detail or chips; its heightOffset still lifts it (as every brick's, below)
  if (brick.topFlat) return (set.reliefIn ?? 0.125) + (brick.heightOffset || 0);
  // brick-turned-units (library.js TOP_PROFILES): a profiled top rises from its floor (`top.floorIn`, the joint floor the
  // height mask sets -- absent: the ground) at its edges to its top on the axis (reliefIn + its heightOffset, as a flat top's);
  // no shoulder, crown, photo detail or chips: the section is the shape
  if (brick.top) {
    const peak = (set.reliefIn ?? 0.125) + (brick.heightOffset || 0), floor = Number.isFinite(brick.top.floorIn) ? brick.top.floorIn : 0;
    return floor + (peak - floor) * topProfileShare(brick.top, x, y);
  }
  const hp = set.heightProfile || {};
  const edgeRadiusIn = hp.edgeRadiusIn ?? 0;
  const crown = hp.crown ?? 0;
  const chipRate = hp.chipRate ?? 0;
  const chipSizeIn = hp.chipSizeIn ?? 0;
  const surfaceShare = Math.max(0, Math.min(1, hp.surfaceShare ?? 0));
  const edgeNoiseIn = hp.edgeNoiseIn ?? 0;
  const edgeNoiseScaleIn = hp.edgeNoiseScaleIn ?? 0;
  const reliefIn = set.reliefIn ?? 0.125;

  const dist = distanceToNearestEdge(x, y, brick.polygon);
  // EDGE WEAR (F35 item 18, the Weathered surface style; seat B agreed): the shoulder's distance-to-edge
  // perturbed by a continuous board-space value noise, so the worn shoulder line wanders = ragged
  // edges. Optional, default 0 = exactly the plain shoulder. Shoulder only: chips and the crown read
  // the true geometry below.
  const shoulderDist = (edgeNoiseIn > 0 && edgeNoiseScaleIn > 0)
    ? Math.max(0, dist + edgeNoiseIn * (valueNoise2(seedFor(seed, 'edge-wear', 0), x / edgeNoiseScaleIn, y / edgeNoiseScaleIn) * 2 - 1))
    : dist;

  // SHOULDER: a sine ease from 0 (at the edge) to 1 (edgeRadiusIn or further inward). edgeRadiusIn
  // <= 0 (no declared profile) means full height everywhere -- the original flat-top behaviour.
  const shoulder = edgeRadiusIn > 1e-6 ? sineEase(shoulderDist / edgeRadiusIn) : 1;

  // CROWN: an additional small dome ON TOP of the shoulder (added, not min()-combined with it --
  // MEASURED: combining via min(1, shoulder+dome) silently swallowed the whole dome everywhere
  // shoulder was already at its own max, which is most of a brick's own interior once past
  // edgeRadiusIn, defeating "a slight dome" entirely). 0 at the edge, `crown` (a small fraction,
  // the advisor's own declared 0-0.2 range) extra at the brick's own centre.
  const maxDist = maxInteriorDistanceOf(brick.polygon);
  // heightProfile.crownReachIn (optional): the dome rises over this far in from the edge, then stays level (a slab's crisp
  // rim); absent = over the whole stone (the round dome every set had)
  // heightProfile.crownRound (optional): a ROUND dome -- the stone's own ellipse as a cap, no ridges (roundDome)
  const reach = hp.crownReachIn > 0 ? Math.min(maxDist, hp.crownReachIn) : maxDist;
  const dome = crown * (hp.crownRound ? roundDome(x, y, brick.polygon, dist, maxDist) : sineEase(dist / reach));

  let height = reliefIn * (1 - surfaceShare) * shoulder + reliefIn * dome;

  // SURFACE DETAIL (optional, adapter-supplied -- see header): a de-lit high-pass sample value in
  // [-1,1], normalised to a declared SHARE of the relief budget, added (not multiplied) on top of
  // the shape so it reads as fine texture riding on the shoulder/crown, not a separate layer.
  if (sampleDetailAt && surfaceShare > 0) {
    const detail = Math.max(-1, Math.min(1, sampleDetailAt(x, y, brick)));
    height += detail * reliefIn * surfaceShare;
  }
  // T86 item 23 (Fred: the Wear amount wears stones too): a stone's face is mostly photo detail (the Weathered style
  // multiplies surfaceShare; White rocks reach 0.875), so the worn shoulder above barely shows on it. A set declaring
  // `wearWholeFace` lets the WHOLE face follow the wear: where the edge noise pulls the shoulder line inward, the detail
  // share dips by the same amount. No wear (edgeNoiseIn 0) = the worn and plain shoulders agree = no change.
  if (hp.wearWholeFace && edgeNoiseIn > 0 && edgeRadiusIn > 1e-6) {
    height -= reliefIn * surfaceShare * Math.max(0, sineEase(dist / edgeRadiusIn) - shoulder);
  }

  // CHIPS: a declared per-brick chance of ONE small corner dip (Fred: "chipped corners" --
  // MEASURED off brick_3d_compare.png as an occasional, not universal, detail). Chip/no-chip and
  // which corner are both seeded per brick (deterministic for a given seed), independent of the
  // query point so repeated queries into the same brick agree.
  if (chipRate > 0 && chipSizeIn > 0) {
    const corner = chipCornerOf(brick, seed, chipRate);
    if (corner) {
      const dCorner = Math.hypot(x - corner.x, y - corner.y);
      if (dCorner < chipSizeIn) {
        // a sine-eased DIP: 0 height right at the corner tip, ramping back up to full height at chipSizeIn away
        height *= sineEase(dCorner / chipSizeIn);
      }
    }
  }

  // TILT (optional heightProfile.tiltIn, inches): a split stone's face leans its own seeded way
  if (hp.tiltIn > 0) { const t = tiltOf(brick, seed, hp.tiltIn); height += t.k * ((x - t.cx) * t.ux + (y - t.cy) * t.uy); }

  return height + (brick.heightOffset || 0);
}
