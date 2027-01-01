/**
 * core/bricks/arch-surround.js — PORTABLE (see rng.js). 2026-10-11 (Fred approved the "Rowlock arch + keystone" frame;
 * then: "the arch must ALWAYS CONFORM to the wood frame's shape" -- "If I want a semicircle I'll form the frame into
 * one" -- and "no inward offset"): a BLIND arch, laid as an INNER BAND STACK on the frame's own contour, directly inside the
 * frame's bands (one joint off, no wall between them). So it follows the frame by construction: a flat top gives a flat (jack) arch, an arched top curved voussoirs, a
 * pointed top a pointed arch; the jambs follow the sides (waists included) and the sill the bottom.
 *
 *   the stack: [the frame's bands] + the hood (one thin row, raised, all round: with no wall outside the arch, a hood
 *   over the top only would leave a hood-deep strip down the sides) + two rowlock rings (soldier rows, half a brick deep). Stones are SLABS of the hood + rings
 *   band between two lines normal to the contour, measured along it: the keystone at the top centre, a springer at each
 *   end of the top span (where the top meets the sides), a sill block at each end of the bottom span.
 *
 * The top (bottom) span is the frame primitive the centre line meets first from above (below); its two ends are the
 * springing points (the sill's corners). Every size is declared in ARCH_SPECS. A frame too narrow for the stack (its
 * opening splits into lobes, the rings collide, the stones meet) is fitted by Fred's ladder -- the full stack, then no
 * hood, then one ring -- and skipped (fit note 'archTooNarrow') when even that does not fit. The wall fills the opening.
 */
import { mulberry32, seedFor } from './rng.js';
import { scaledSet, brickSetById, RELIEF_LEVELS, MIN_PIECE_FRACTION, ALL_AROUND_ARCHES } from './library.js';
import { bricksContourBands, bottomEdgeOf } from './contour-bands.js';
import { pickSample, MIN_CLOSER_FRACTION } from './piece-plan.js';
import { FAN_MIN_TIP_OF_HEIGHT } from './fan-centre.js'; // (curve-end-wider: a mitred stone's short grain, mitreSidesOf)
import { quoinBlock, springerQuoinOf, slotQuoinOf, quoinLookOf, quoinParamsOf } from './quoin-types.js';
import { motifReliefs } from './band-motif.js';
// the stones across the band (curve-end-stones, 2026-12-30): shared with the Corners pick's curve-end stones (contour-bands.js)
import { narrowEndOf, NEEDLE_END, OVERLAP_SQIN, KEYSTONE_HALF_IN, WAIST_STONE, STONE_FIT, waistAlongOf, curveEndAlongOf, curveEndJoinClear, curveEndStoneSpan, curveEndNoMerge, curveEndMinAlongL, curveEndSnaps, curveEndFits, curveEndMitreOf, curveEndKey, pairSettleOf, settlePiecesOf, turnMitreOf, abutPairsOf, mitreSidesOf, mitredSidesOf, splitJoined, splitAtJoin, curveEndLays, curveEndFallbackOf, pairHalvesOf, curveEndPairOf, fanStretchOf, relayFanStretch, curveEndSliverW, discFits, meetPlanOf, curveEndCurveMin, splitAtMitre, mitreShiftOf, curveEndMitreMin, curveEndMitres, contourTurnsOf, edgeJointsOf, snapStones, polyParam, endsOf, segmentCross, fanSlabOf, contourJoints, fitStones } from './stone-slabs.js';
export { contourJoints, waistAlongOf } from './stone-slabs.js';
import { hullOf, polygonIntersection, polygonIntersectionParts, polygonDifference, lobesOf, signedArea, offsetPathInward, inwardSignFor, dedupePolygon, loopSpan, sameParam, PARAM_TIE_IN, pointInPolygon } from './geometry.js';

/** The arches a frame preset can carry (library.js FRAME_PRESETS `arch`). Lengths in inches unless named by brick
 *  unit (L = length, H = height of the frame's scaled set). */
/** A stone outline's edges shorter than this many joints are dropped before it is grown into the hole the courses are
 *  cleared off (a sub-joint edge is no side, and its normal throws the mitre out). */
export const STONE_EDGE_MIN_JOINTS = 0.5;
// Fred 2026-12-28 ("C Arch head"): the same arch -- hood, two rowlock rings, the stone keystone -- over the HEAD only (the
// contour above the jambs: the longest straight vertical side on each side), ONE plain course down the jambs and along
// the sill. Each ring ends on a SPRINGER standing on its jamb: a corner slot holding a quoin (Fred: "Use a quoin there";
// springerQuoin names its type, quoin-types.js -- 'plain' = one square block, the head's full depth), the rings ending on
// its top a joint off (cut level), the side course starting a joint under its foot (cut level). The rings, the
// hood and the side course are laid as OPEN runs ending on those level cuts (contour-bands.js opts.openRun), and on the
// keystone's two faces -- whole planned pieces, never a stone cleared out of a course. No straight jambs: not laid
// (fit 'archNoJambs', detection only). ARCH_SPECS.arch_head; the round-2 types build on it (headVariant).
const ARCH_HEAD_BASE = Object.freeze({
  hoodDepthH: 0.5,
  rings: 2,
  ringDepthL: 0.5,
  hoodRelief: 'raised',
  keystoneRelief: 'raised',
  keystoneHalfIn: KEYSTONE_HALF_IN,
  springerQuoin: 'plain', // the springer slot's quoin type (quoin-types.js QUOIN_TYPES): the one field the quoin table sets
  // (the quoin system, Fred 2026-12-28: a board's Corners pick -- layArch opts.quoin -- replaces it: its look and relief)
  stoneSetId: 6,
  // sideRowH: the side course, one stretcher row this x H deep; jambRunL: the head's rows run this x L (+ a joint) down the
  // jamb past the deepest row's turn onto it (two quarter closers' worth: their last pieces on the jamb, never a sliver)
  head: Object.freeze({ sideRowH: 1, jambRunL: 0.5 }),
  ladder: Object.freeze([Object.freeze({ hood: true, rings: 2 }), Object.freeze({ hood: false, rings: 2 }), Object.freeze({ hood: false, rings: 1 })]),
});
const ARCH_SPECS_OWN = {
  rowlock_keystone: Object.freeze({
    hoodDepthH: 0.5, // the hood: one row this x H deep, all round, directly inside the frame's bands
    rings: 2, // rowlock rings: soldier rows (pitch H along the contour), each ringDepthL x L deep
    ringDepthL: 0.5,
    // the frame motifs' RELIEF tags (library.js RELIEF_LEVELS): the hood row names the fill motif (band-motif.js tags its
    // pieces), the keystone takes the same tag (Fred, 2026-10-11: raised like the hood)
    hoodRelief: 'raised',
    keystoneRelief: 'raised',
    keystoneHalfIn: 0.32, // the keystone: this far each way along the contour from the top centre
    springerTopIn: 0.6, // a springer: this far along the top span from its end ...
    springerSideIn: 0.3, // ... and this far down the side
    sillBlockHalfIn: 0.5, // a sill block: this far each way along the contour from the bottom span's end
    stoneSetId: 6, // the keystone, springers and sill blocks: Grey ashlar
    // Fred's "shrink to fit, skip with a hint": the stacks tried in order, the first that fits is laid
    ladder: Object.freeze([Object.freeze({ hood: true, rings: 2 }), Object.freeze({ hood: false, rings: 2 }), Object.freeze({ hood: false, rings: 1 })]),
  }),
  arch_head: ARCH_HEAD_BASE,
  // Fred 2026-12-28 (arch types round 2, "all of them"): variants of C Arch head -- the same jambs, plain-quoin springers,
  // keystone and side course; only the rows over the head change. Each rung DECLARES its rows outer -> inner (rungRows):
  // pattern, depth in L and/or H, role (the piece's `part`), optional fill `motif` and pitch `tileFactor`.
  // E: hood + ONE full-depth ring, its voussoirs stone and brick in turn from the keystone (spec.voussoirs, styleVoussoirs)
  arch_alt: headVariant({
    voussoirs: Object.freeze({ style: 'alternate', setId: 6, relief: 'raised' }),
    ladder: rungs([[['stretcher', 0, 0.5, 'hood', 'raised'], ['soldier', 0.75, 0, 'ring']], [['soldier', 0.75, 0, 'ring']], [['soldier', 0.5, 0, 'ring']]]),
  }),
  // F: one deep ring of THIN voussoirs (0.6 x the soldier pitch), the whole ring raised, a slim keystone. cornerFan: where
  // voussoirs would run to ONE point, the whole ring is widened and the wall's inner corner rounded (CORNER_FAN_RULES; Fred
  // 2026-12-28, "Both", after turning down the fan re-cut: "These are ugly")
  arch_gauged: headVariant({
    keystoneHalfIn: 0.22,
    cornerFan: 'widenThenRound',
    ladder: rungs([0.75, 0.6, 0.5].map((d) => [['soldier', d, 0, 'ring', 'raised', 0.6]])),
  }),
  // G: rowlock ring + a raised HEADER course + rowlock ring (bullseye), the keystone through all three; shrinks, then one ring
  arch_banded: headVariant({
    ladder: rungs([
      ...[[0.5, 0.5], [0.4, 0.5], [0.3, 0.4]].map(([r, c]) => [['soldier', r, 0, 'ring'], ['header', 0, c, 'band', 'raised'], ['soldier', r, 0, 'ring']]),
      [['soldier', 0.5, 0, 'ring']]]),
  }),
  // H: one ring, LONG and SHORT voussoirs in turn: the long ones raised, each short one cut stepFrac of the depth from the
  // outer edge with a flush step block over it (a stepped extrados in relief, the conforming version)
  arch_stepped: headVariant({
    voussoirs: Object.freeze({ style: 'longShort', stepFrac: 0.35, longRelief: 'raised' }),
    ladder: rungs([0.9, 0.75, 0.6].map((d) => [['soldier', d, 0, 'ring']])),
  }),
  // Bead arch (Fred 2026-12-28, "A bead?" -> "all of them actually"): C with its hood a BEAD -- one stretcher course of the
  // bullnose motif (library.js BAND_MOTIFS.bullnose: raised, a half-round top along the course) round the extrados,
  // the rowlock rings inside it; shrinks as C does (rings 2, 1), the bead kept on every rung
  arch_bead: headVariant({
    ladder: rungs([[0.6, 0.5, 2], [0.6, 0.5, 1], [0.5, 0.4, 1]].map(([b, r, n]) => [['stretcher', 0, b, 'bead', 'bullnose'], ...Array.from({ length: n }, () => ['soldier', r, 0, 'ring'])])),
  }),
};
/** Fred 2026-12-29 (all-around frames): each arch of library.js ALL_AROUND_ARCHES also as `<id>_all` -- the same spec plus
 *  surround 'all_around' (SURROUND_MODES), never a copy of its rows. */
export const ARCH_SPECS = Object.freeze({
  ...ARCH_SPECS_OWN,
  ...Object.fromEntries(ALL_AROUND_ARCHES.map(([, , , id]) => [`${id}_all`, Object.freeze({ ...ARCH_SPECS_OWN[id], surround: 'all_around' })])),
});

/** Board size Scale to fit (library.js presetScaleOf): the arch table's INCH keys -- the stones it sizes in inches, not in
 *  brick units (every other depth / pitch here is a multiple of the brick, L or H, and follows the brick size by itself).
 *  tests/board-scale-audit.test.js checks every *In key of every ARCH_SPECS entry is named here. */
export const ARCH_INCH_KEYS = Object.freeze(['keystoneHalfIn', 'springerTopIn', 'springerSideIn', 'sillBlockHalfIn']);
/** An arch spec with its ARCH_INCH_KEYS at factor `k` (a new frozen spec); k = 1 / absent = the spec itself. */
export function archSpecAt(spec, k = 1) {
  if (!spec || !(k > 0) || k === 1) return spec;
  const out = { ...spec };
  for (const key of ARCH_INCH_KEYS) if (Number.isFinite(spec[key])) out[key] = spec[key] * k;
  return Object.freeze(out);
}

/** frame-accent-lift: the relief levels an arch `spec` lays, from its declared data (layArch's own reads): every rung's
 *  rows (a row's fill motif; a rung without rows: its hood, spec.hoodRelief), the keystone (spec.keystoneRelief), the
 *  voussoirs (spec.voussoirs relief / longRelief), the springers (the board's Corners pick `frameQuoin`, else the spec's
 *  springerQuoin type) and, on a surround with a corner slot (SURROUND_MODES corners: all around), the corner stones the
 *  Corners pick dresses (that slot's bundle: its relief, as layArch's tryStack / tryHeadStack read it). tests/frame-accent-lift.test.js
 *  holds it to the engine's laid tags. */
export function archReliefLevels(spec, frameQuoin = null) {
  const out = new Set();
  if (!spec) return out;
  for (const rung of spec.ladder || []) {
    if (rung.rows) for (const r of rung.rows) for (const lv of motifReliefs(r.motif)) out.add(lv);
    else if (rung.hood && spec.hoodRelief) for (const lv of motifReliefs(spec.hoodRelief)) out.add(lv);
  }
  if (spec.keystoneRelief) out.add(spec.keystoneRelief);
  if (spec.voussoirs) for (const lv of [spec.voussoirs.relief, spec.voussoirs.longRelief]) if (lv) out.add(lv);
  if (spec.springerQuoin) {
    const q = quoinParamsOf(springerQuoinOf(spec.springerQuoin, frameQuoin));
    if (q && q.relief) out.add(q.relief);
  }
  const slot = SURROUND_MODES[spec.surround || 'head'].corners;
  if (slot && frameQuoin) {
    const q = slotQuoinOf(slot, frameQuoin);
    if (q && q.relief) out.add(q.relief);
  }
  return out;
}
/**
 * SURROUND MODES (Fred 2026-12-29, all-around frames: "arch bricks on every curve, a corner stone at every corner (top and
 * bottom, look set by Corners), plain bricks at full width on the straight parts, down the sides and along the bottom. With
 * Bottom edge Off, the sides run to the edge."). How an arch treats the frame round its head; a spec names one by `surround`
 * (absent = 'head': every arch before, byte-identical).
 *   sideFull -- an arch over the head (spec.head): the band below the springers as deep as the head's rows, in plain
 *               stretcher courses about a brick high each (false: one course sideRowH x H, the "thin row");
 *   corners  -- the QUOIN_SLOTS slot (quoin-types.js) the frame's corner stones stand: the head arch's bottom corners are stones
 *               (the band's corner a block, the inner courses cut square on it), the full arch's springers and sill blocks
 *               carry it; the board's Corners pick's look and relief (slotQuoinOf), None = the plain stone (null: no corner
 *               stones -- the head's bottom corners mitred, the full arch's stones as they always were).
 *   everyCorner -- Fred 2026-12-29 round 2 ("a stone at every corner"): every corner of the contour along the head (the top
 *               corners; the bottom ones are the side band's blocks) a square stone the head's full depth, the Corners look
 *               (the full arch's springers already stand at its top corners);
 *   springers -- where the springers stand: 'jamb' (the head arch's two, on the jambs below the curves, as always; the full
 *               arch none but its top-corner ones) or 'curveEnds' (Fred's marks on the Banded all-around shot: one at BOTH
 *               ends of every curve, centred on the joint where the curve meets the straight -- the upper where it leaves
 *               the short straight below the top, the lower where the outer side starts), across the band's full depth;
 *   springerAlongL -- a curve-end springer's length along the band, in brick lengths (Fred round 3, "too much stone": about
 *               half a brick); absent = the band's depth;
 *   waistAlong -- a WAIST curve's end stone (a curve end outside the head, past the jambs' tops: the Hourglass's side curves,
 *               waistEndOf) along the band: { ref: 'keystone', scale } = `scale` x the arch's keystone width (2 x the spec's
 *               keystoneHalfIn; Fred 2026-12-30: "as wide as the grey stone in the middle of the top band", then "a bit
 *               more", "not as big as" the corner stones); absent = springerAlongL;
 *   fitL -- Fred round 4 ("make corner stone smaller so at least 1 brick fits"): the straight between two stones holds at
 *               least this many whole bricks at full length and their two joints: the corner stones beside it shrink along
 *               it (never across the band) to make room, and only when even at cornerMinL there is none are the two ONE
 *               stone over that straight (round 3's merge) -- never brick bits between them;
 *   cornerMinL -- a corner stone's leg along such a straight shrinks to no less than this many brick lengths;
 *   absorbUnder -- Fred round 3, no orphan fragments: a brick cut by a stone to under this share of its row's own piece is
 *               taken into that stone (the stone's outline grows over it and its joint).
 * With the Bottom edge off the side band runs to the board's edge (the open runs, as before).
 */
export const SURROUND_MODES = Object.freeze({
  head: Object.freeze({ sideFull: false, corners: null, everyCorner: false, springers: 'jamb' }),
  all_around: Object.freeze({ sideFull: true, corners: 'springer', everyCorner: true, springers: 'curveEnds', springerAlongL: 0.5, ...STONE_FIT, absorbUnder: MIN_PIECE_FRACTION,
    waistAlong: WAIST_STONE }), // Fred 2026-12-30: a bit more than the keystone, less than the corner stones (stone-slabs.js)
});
/** Pure: the side band's rows for a mode -- full: the head's depth `d` in stretcher courses about H each (at least one). */
function sideRowsOf(mode, spec, d, H) {
  if (!mode.sideFull) return [row('stretcher', spec.head.sideRowH * H)];
  const n = Math.max(1, Math.round(d / H));
  return Array.from({ length: n }, () => row('stretcher', d / n));
}

/** Pure: a declared C variant -- arch_head's fields (springer quoin, keystone, side course, stone set) and the overrides. */
function headVariant(over) {
  const { ladder: _l, ...base } = ARCH_HEAD_BASE;
  return Object.freeze({ ...base, ...over });
}
/** Pure: ladder rungs from [pattern, L, H, role, motif?, tileFactor?] rows (outer -> inner), frozen. */
function rungs(list) {
  return Object.freeze(list.map((rs) => Object.freeze({ rows: Object.freeze(rs.map(([pattern, l, h, role, motif, tileFactor]) => Object.freeze({
    pattern, L: l, H: h, role, ...(motif ? { motif } : {}), ...(tileFactor ? { tileFactor } : {}) }))) })));
}

/**
 * Pure: a ladder rung's rows, outer -> inner, as one-row bands of declared depth (`bands`) and each row's `part` (`roles`).
 * A rung that declares `rows` lays them; one that does not (every rung before the round-2 types) is the hood (if any) +
 * `rings` rowlock rings, the very bands it laid before.
 */
export function rungRows(spec, rung, L, H) {
  if (rung.rows) {
    return {
      bands: rung.rows.map((r) => ({ ...row(r.pattern, (r.L || 0) * L + (r.H || 0) * H), ...(r.motif ? { motif: r.motif } : {}), ...(r.tileFactor ? { tileFactor: r.tileFactor } : {}) })),
      roles: rung.rows.map((r) => r.role),
    };
  }
  const hood = { ...row('stretcher', spec.hoodDepthH * H), motif: spec.hoodRelief }, ring = row('soldier', spec.ringDepthL * L);
  return {
    bands: [...(rung.hood ? [hood] : []), ...Array.from({ length: rung.rings }, () => ring)],
    roles: [...(rung.hood ? ['hood'] : []), ...Array.from({ length: rung.rings }, () => 'ring')],
  };
}

/**
 * CORNER FAN rules (a spec names one by `cornerFan`; Fred 2026-12-28 "Both", picked on the F mock sheet). A FAN runs to ONE
 * point: two or more ring voussoirs whose joints meet (narrow end under pointIn), each under maxTipDeg (a parallel-sided
 * piece, under minTipDeg, is a closer, not a fan), their points within apexIn of each other. Where one is laid:
 *   1. WIDEN -- the whole ring re-laid with its rows' pitch (tileFactor) raised widenStepTf at a time (at most widenMaxTf),
 *      until no voussoir running to a point is under minPointDeg (MEASURED, template_2: 4x6 at 1 in 0.6 -> 0.9, 9x12 at
 *      1.25 in 0.6 -> 0.8; 9x12 at 1 in has no fan and lays as before, byte for byte);
 *   2. ROUND -- at each fan left, the wall's inner corner (the opening's corner there) rounded: an arc tangent to both of
 *      its edges (on the edges as laid, curved or straight), the smallest radius (roundStepIn steps) at which every voussoir
 *      of the fan ends on an edge of at least minEndIn (9x12 at 1 in's smallest inner end, MEASURED 0.0171 in). The joints
 *      that met at the point (and any course joint that ran into the cut-away corner) aim at the arc's centre, bending
 *      where they leave the joints as laid, the bend mitred; the other course joints run on straight; every joint keeps
 *      its full width, and the ring stops a joint off the arc as it does off the rest of the opening. The wall is laid in
 *      the rounded opening (engine.js). MEASURED, template_2: radii 0.19/0.20 (4x6 at 1 in), 0.235/0.205 (9x12 at 1.25 in).
 */
export const CORNER_FAN_RULES = Object.freeze({
  widenThenRound: Object.freeze({ pointIn: 0.002, apexIn: 0.125, maxTipDeg: 30, minTipDeg: 1, minPointDeg: 15, widenStepTf: 0.05, widenMaxTf: 1.5, roundStepIn: 0.005, minEndIn: 0.017 }),
});

/** A one-row band of exactly `d` inches (contour-bands.js's own one-row-of-a-declared-depth band, `narrowedTo`). */
const row = (pattern, d) => ({ pattern, widthIn: d, narrowedTo: d });

/** Pure: the frame's top and bottom primitives -- the ones the vertical centre line (x = cx) crosses first from above and
 *  from below -- as the two ends of each span (spanEnds) and the top crossing point (each primitive sampled densely; a
 *  crossing interpolated between samples). */
export function topAndBottom(primitives, cx) {
  const hits = [];
  primitives.forEach((pr, k) => {
    const pts = Array.from({ length: 65 }, (_, j) => {
      const f = j / 64;
      if (pr.type === 'line') return { x: pr.p0.x + (pr.p1.x - pr.p0.x) * f, y: pr.p0.y + (pr.p1.y - pr.p0.y) * f };
      const th = pr.theta1 + (pr.theta2 - pr.theta1) * f;
      return { x: pr.cx + pr.r * Math.cos(th), y: pr.cy + pr.r * Math.sin(th) };
    });
    for (let j = 0; j < pts.length; j++) {
      // a sample ON the centre line (a pointed top's apex: cx is the opening's mid x, the apex's x built another way) is a
      // hit whichever side its last bit falls (sameParam) -- MEASURED: T22's apex a hair off cx on both of its arcs gave no
      // top hit at all, the keystone and springers laid over the sill blocks and the ladder fell a rung (V8 vs a nudged libm)
      const a = pts[j], b = pts[j + 1];
      if (sameParam(a.x, cx)) { hits.push({ x: cx, y: a.y, k }); continue; }
      if (!b || sameParam(b.x, cx) || (a.x - cx) * (b.x - cx) > 0 || a.x === b.x) continue;
      hits.push({ x: cx, y: a.y + ((cx - a.x) / (b.x - a.x)) * (b.y - a.y), k });
    }
  });
  if (!hits.length) return null;
  // the highest / lowest hit; a tie (the apex, hit from both its primitives) goes to the first primitive
  const beats = (p, a, sign) => (sameParam(p.y, a.y) ? p.k < a.k : sign * (p.y - a.y) < 0);
  const top = hits.reduce((a, p) => (beats(p, a, 1) ? p : a)), bot = hits.reduce((a, p) => (beats(p, a, -1) ? p : a));
  return { topEnds: spanEnds(primitives, top), bottomEnds: spanEnds(primitives, bot), topPoint: top };
}
/** Pure: the two ends of the span the centre line crosses at `hit` -- its primitive's ends; when it crosses at a vertex
 *  (a pointed top: two primitives meet on the centre line), the far ends of the two primitives meeting there. */
function spanEnds(primitives, hit) {
  const EPS = 1e-6, same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;
  const ends = endsOf(primitives[hit.k]);
  const at = ends.findIndex((e) => same(e, hit));
  if (at < 0) return ends;
  const other = primitives.findIndex((pr, k) => k !== hit.k && endsOf(pr).some((e) => same(e, hit)));
  if (other < 0) return ends;
  return [ends[1 - at], endsOf(primitives[other]).find((e) => !same(e, hit))];
}

/** Pure: an open arch's two sill blocks (portal sills) -- the arch band (`outer` less the opening's joint-off edge `openingEdge`)
 *  below the level `tall` above the board's bottom edge (the band's lowest point), one per side of the centre line. */
function portalSills(outer, openingEdge, tall) {
  const xs = outer.map((p) => p.x), bottom = Math.max(...outer.map((p) => p.y)), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = bottom - tall, y1 = bottom + 1;
  const band = polygonDifference(outer, openingEdge).filter((q) => q && q.length >= 3);
  const out = [];
  for (const [a, b] of [[x0, cx], [cx, x1]]) {
    const box = [{ x: a, y: y0 }, { x: b, y: y0 }, { x: b, y: y1 }, { x: a, y: y1 }];
    const parts = band.map((q) => polygonIntersection(q, box)).filter((q) => q.length >= 3 && Math.abs(signedArea(q)) > OVERLAP_SQIN);
    if (parts.length === 1) out.push({ polygon: parts[0], part: 'sillBlock' });
  }
  return out;
}

/** Does any pair of `polys` overlap (more than OVERLAP_SQIN)? Bounding boxes first. */
function anyOverlap(polys) {
  const boxes = polys.map((p) => { const xs = p.map((q) => q.x), ys = p.map((q) => q.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]) continue;
    const inter = polygonIntersection(polys[i], polys[j]);
    if (inter.length >= 3 && Math.abs(signedArea(inter)) > OVERLAP_SQIN) return true;
  }
  return false;
}

/**
 * Lay the arch of `specOrId` (an ARCH_SPECS id, or a spec) on the frame contour `primitives` inside the frame's
 * `frameBands`. opts: { set (the frame's set, unscaled), scale, seed }.
 * Returns { pieces, region, opening, step } or { fit: 'archTooNarrow', pieces: [] }:
 *   pieces -- the hood / ring / stone pieces, each tagged `part` (hood, ring, keystone, springer, sillBlock); a stone
 *             carries its own `setId`; the hood and keystone their RELIEF tag (relief + its level in heightOffset);
 *   region -- the arch's footprint as grout region entries [{ outer, holes }] (the frame's inner edge, the opening its hole);
 *   opening -- the wall laid again inside it; step -- the ladder step laid (0 = the full stack).
 */
export function layArch(specOrId, primitives, frameBands, opts) {
  // the spec's inch stones at the board's preset factor (opts.presetScale; absent = 1, the arch as before)
  const spec = archSpecAt(typeof specOrId === 'string' ? ARCH_SPECS[specOrId] : specOrId, opts && opts.presetScale);
  if (!spec || !primitives || !primitives.length) return null;
  const s = scaledSet(opts.set, opts.scale || 1);
  // Fred 2026-12-27 (portal look, "open the arch too"): opts.openBottom -- the hood and rings run down both sides to the
  // board's bottom edge, open there (contour-bands.js opts.openBottom), no sill blocks; absent = the arch as before
  // corners-row-curve-ends (Fred 2026-12-31, "see how sills have the brick band show through"): opts.sills -- the arch's own
  // sill stones (portalSills, tryStack), nothing under them: the hood and rings run to the edge and are cleared off the stones.
  // The band lay laid a frame sill block of its own too (contour-bands.js sillBlocksOf: the 1.1 in quoin unit, deeper than
  // the arch's band), cut by the stone into a band piece beside it -- the joint and edge across the sill Fred saw. Every board
  // lays the stone alone (Fred 2026-12-31: saved boards take the fix too)
  const sills = !!(opts.openBottom && opts.sills);
  const layOpts = { set: opts.set, seed: opts.seed, scale: opts.scale, bandFit: false, ...(opts.presetScale > 0 && opts.presetScale !== 1 ? { presetScale: opts.presetScale } : {}), ...(opts.openBottom ? { openBottom: true } : {}),
    // curve-end-wider: opts.curveEndStones -- how long a curve-end stone runs along the band (stone-slabs.js CURVE_END_STONE_RULES;
    // the all-around stones below and the side course's Corners pick read it); absent = as before
    ...(opts.curveEndStones ? { curveEndStones: opts.curveEndStones } : {}) };
  const plan = (bands) => bricksContourBands(primitives, bands, { ...layOpts, planOnly: true }).innerPath;
  const fb = [...(frameBands || [])];
  const interior = plan(fb);
  if (!interior || interior.length < 3) return { fit: 'archTooNarrow', pieces: [] };
  const xs = interior.map((p) => p.x), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const tb = topAndBottom(primitives, cx);
  if (!tb) return { fit: 'archTooNarrow', pieces: [] };
  // an arch over the head only (spec.head) stands on the jambs: none, nothing to stand on (detection: the option says why)
  // (all around, the full arch too: its waist curve ends are those past the jambs' tops -- waistEndOf; none without jambs)
  const jambs = spec.head || SURROUND_MODES[spec.surround || 'head'].waistAlong ? jambsOf(primitives, plan([]), cx) : null;
  if (spec.head && !jambs) return { fit: 'archNoJambs', pieces: [] };
  const layOnce = (sp) => {
    for (let step = 0; step < sp.ladder.length; step++) {
      const res = sp.head
        ? tryHeadStack(sp, sp.ladder[step], { primitives, fb, plan, layOpts, s, tb, jambs, seed: opts.seed, springerPick: springerQuoinOf(sp.springerQuoin, opts.quoin || null) })
        : tryStack(sp, sp.ladder[step], { primitives, fb, plan, layOpts, s, tb, jambs, seed: opts.seed, quoin: opts.quoin || null, sills, sillTallIn: opts.sillSizeIn > 0 ? opts.sillSizeIn : null });
      if (res) return { ...res, step };
    }
    return { fit: 'archTooNarrow', pieces: [] };
  };
  let laid = layOnce(spec);
  // (curve-end-wider: no rung laying with the rule's curve-end stones, its fallback rule, then none -- as before; a board the
  // lay before laid still lays: stone-slabs.js CURVE_END_STONE_RULES fallback)
  for (let fb = curveEndFallbackOf(layOpts.curveEndStones); laid.fit && layOpts.curveEndStones; fb = curveEndFallbackOf(fb)) {
    if (fb) layOpts.curveEndStones = fb; else delete layOpts.curveEndStones;
    laid = layOnce(spec);
  }
  const rule = spec.cornerFan ? CORNER_FAN_RULES[spec.cornerFan] : null;
  return rule && !laid.fit ? cornerFan(laid, spec, rule, layOnce, s.grout.widthIn) : laid;
}

/** CORNER FAN (CORNER_FAN_RULES): widen the whole ring until no voussoir running to a point is under minPointDeg, then round
 *  the wall's inner corner at each fan left. No fan: the lay as it was, untouched. */
function cornerFan(laid, spec, rule, layOnce, J) {
  const thin = (res) => pointFans(res.pieces, rule, J).some((f) => f.m.some((r) => r.e.ang < rule.minPointDeg));
  let res = laid;
  for (let k = 1; thin(res); k++) {
    const sp = widenRings(spec, k * rule.widenStepTf, rule.widenMaxTf);
    if (!sp) break;
    const next = layOnce(sp);
    if (next.fit) break;
    res = next;
  }
  const fans = pointFans(res.pieces, rule, J);
  return fans.length ? roundFanCorners(res, fans, rule, J) : res;
}
/** Pure: the spec with every ring row's pitch (tileFactor) raised by `by` (null past maxTf). */
function widenRings(spec, by, maxTf) {
  let over = false;
  const ladder = spec.ladder.map((r) => (r.rows ? { ...r, rows: r.rows.map((x) => {
    if (x.role !== 'ring') return x;
    const tf = Math.round(((x.tileFactor || 1) + by) * 1000) / 1000;
    if (tf > maxTf + 1e-9) over = true;
    return { ...x, tileFactor: tf };
  }) } : r));
  return over ? null : { ...spec, ladder };
}

function tryStack(spec, rung, { primitives, fb, plan, layOpts, s, tb, jambs = null, seed, quoin = null, sills = false, sillTallIn = null, plainEnds = null }) {
  const L = s.brickLengthIn, H = s.brickHeightIn, J = s.grout.widthIn;
  const hood = { ...row('stretcher', spec.hoodDepthH * H), motif: spec.hoodRelief }, ring = row('soldier', spec.ringDepthL * L);
  const head = [...fb, ...(rung.hood ? [hood] : [])];
  const stack = [...head, ...Array.from({ length: rung.rings }, () => ring)];
  const archOuter = plan(fb), opening = plan(stack); // the arch starts at the frame's inner edge
  // too narrow: the opening split into lobes (a neck the stack closes) or next to nothing left of it
  if (!opening || opening.length < 3 || lobesOf(opening, 1e-4).length !== 1 || Math.abs(signedArea(opening)) < L * L) return null;
  const laid = bricksContourBands(primitives, stack, layOpts).bricks;
  const nf = fb.length;
  let hoodPieces = rung.hood ? laid.filter((b) => b.bandIndex === nf) : [];
  let ringPieces = laid.filter((b) => b.bandIndex >= nf + (rung.hood ? 1 : 0));
  if (!ringPieces.length) return null;
  // the rings' mid line: every slab is measured along it
  const M = plan([...head, row('soldier', (spec.ringDepthL * L * rung.rings) / 2)]);
  const P = polyParam(M);
  const band = archOuter; // the stones span the hood + rings ...
  const openingEdge = offsetPathInward(opening, J, -inwardSignFor(opening)); // ... to a joint off the opening, as the rings stop
  // a stone is the stretch of the band between two points of its mid line: the matching stretches of its outer and inner
  // edges (their corners included), joined -- robust on concave curves, where normals would cross inside the band
  const Po = { ...polyParam(band), trueTan: curveEndMitres(layOpts.curveEndStones) }, Pi = polyParam(openingEdge); // (trueTan: stone-slabs.js fanEndOf)
  // the edge's stretch between the points nearest the span's two ends: of its two ways round, the one about as long as
  // the span (a stone is short; the other way is the rest of the edge)
  const lenOf = (pts) => pts.reduce((acc, p, i) => (i ? acc + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
  const stretch = (Q, s0, s1) => {
    const a = Q.nearest(P.at(s0).p), b = Q.nearest(P.at(s1).p), want = Math.abs(s1 - s0);
    const fwd = Q.sub(a, b), back = Q.sub(b, a).reverse();
    return Math.abs(lenOf(fwd) - want) <= Math.abs(lenOf(back) - want) ? fwd : back;
  };
  const depth = spec.ringDepthL * L * rung.rings + (rung.hood ? spec.hoodDepthH * H : 0);
  const slab = (s0, s1) => {
    const outer = stretch(Po, s0, s1), inner = stretch(Pi, s0, s1);
    const q = [...outer, ...inner.reverse()], a = Math.abs(signedArea(q));
    // a stone in the band only: not larger than its span, not into the opening (otherwise none: the rung fails below)
    const intoOpening = polygonIntersection(q, opening);
    if (intoOpening.length >= 3 && Math.abs(signedArea(intoOpening)) > OVERLAP_SQIN) return [];
    return q.length >= 3 && a > OVERLAP_SQIN && a < 3 * depth * (Math.abs(s1 - s0) + 2 * depth) ? [q] : [];
  };
  const sTop = P.nearest(tb.topPoint);
  const [ta, tz] = tb.topEnds.map((e) => P.nearest(e));
  // the top span: from one end to the other, the way through the top centre (loopSpan: an end on the top centre, or two
  // ends that meet, measure 0 -- never the whole loop by the last bit)
  const [spanA, spanLen] = loopSpan(ta, sTop, P.per) <= loopSpan(ta, tz, P.per) ? [ta, loopSpan(ta, tz, P.per)] : [tz, loopSpan(tz, ta, P.per)];
  const stones = [], fans = []; // (fans: curve-end-wider, fanStretchOf)
  for (const q of slab(sTop - spec.keystoneHalfIn, sTop + spec.keystoneHalfIn)) stones.push({ polygon: q, part: 'keystone' });
  // a springer at each end of the top span: springerTopIn along the top, springerSideIn down the side
  for (const [a, b] of [[spanA - spec.springerSideIn, spanA + spec.springerTopIn], [spanA + spanLen - spec.springerTopIn, spanA + spanLen + spec.springerSideIn]]) {
    for (const q of slab(a, b)) stones.push({ polygon: q, part: 'springer', s0: a, s1: b });
  }
  for (const e of layOpts.openBottom ? [] : tb.bottomEnds) { // open at the bottom (portal): no sill, no sill blocks
    const sJ = P.nearest(e);
    for (const q of slab(sJ - spec.sillBlockHalfIn, sJ + spec.sillBlockHalfIn)) stones.push({ polygon: q, part: 'sillBlock', s0: sJ - spec.sillBlockHalfIn, s1: sJ + spec.sillBlockHalfIn });
  }
  // Fred 2026-12-27 ("Add sills as checkbox to portal", opts.sills): an open arch's two sides each stand on a sill block -- the
  // band (hood + rings, a joint off the opening) cut level, as tall as a sill block is long, at the board's bottom edge
  // (sill-size, Fred 2026-12-31: the Sill size is the stone's height -- it spans the arch's band across, as ever; none = the spec's)
  if (sills) stones.push(...portalSills(band, openingEdge, sillTallIn || 2 * spec.sillBlockHalfIn));
  // every stone or none: a keystone, two springers, two sill blocks -- a stack that cannot place them all (a top too short,
  // a corner its band cannot turn) is not laid; the ladder tries the next
  const count = (part) => stones.filter((x) => x.part === part).length;
  if (count('keystone') !== 1 || count('springer') !== 2 || count('sillBlock') !== (layOpts.openBottom && !sills ? 0 : 2) || anyOverlap(stones.map((x) => x.polygon))) return null;
  // all around (SURROUND_MODES springers 'curveEnds', everyCorner): a springer at both ends of every curve, centred on its
  // joint, and a stone on every corner (its top corners' springers and the sill blocks already stand on template_2's), each
  // the band's depth long; one a stone already covers (or that cannot stand in the band) is not laid twice
  // (all around: planned on the band's OUTER edge as the head arches' are -- from the keystone's far face round to its near
  // one, r -- a square stone the band's depth on every corner (the top ones in place of the springers), a springer
  // springerAlongL long on every curve end, the sill blocks as they are; fitted (fitStones: room for a whole brick between
  // two, the corner stones shrinking along it to make it, or one stone) and cut with the contour's normals for sides)
  const aMode = SURROUND_MODES[spec.surround || 'head'];
  if (aMode.springers === 'curveEnds' || aMode.everyCorner) {
    const oK0 = Po.nearest(P.at(sTop - spec.keystoneHalfIn).p), oK1 = Po.nearest(P.at(sTop + spec.keystoneHalfIn).p);
    const [oS, oE] = loopSpan(oK0, oK1, Po.per) < Po.per / 2 ? [oK1, oK0] : [oK0, oK1]; // the keystone: oE -> oS forward
    // (curve-end-wider, layOpts.curveEndStones 'band': every curve-end stone the band's depth along it -- stone-slabs.js curveEndAlongOf)
    const rel = (o) => loopSpan(oS, Po.wrap(o), Po.per), total = rel(oE), hsBefore = ((aMode.springerAlongL || 1) * L) / 2;
    const hs = curveEndAlongOf(layOpts.curveEndStones, depth, 2 * hsBefore) / 2;
    const isWaist = waistEndOf(Po, jambs, tb.topPoint, J), hw = curveEndAlongOf(layOpts.curveEndStones, depth, waistAlongOf(aMode, spec, 2 * hsBefore)) / 2;
    const kept = stones.filter((x) => x.part === 'sillBlock').map((x) => {
      const ra = rel(Po.nearest(P.at(x.s0).p)), rb = rel(Po.nearest(P.at(x.s1).p));
      return { r0: Math.min(ra, rb), r1: Math.max(ra, rb), at: null, side: 0, part: 'sillBlock', polygon: x.polygon };
    });
    const cands = [...kept];
    // (curve-end-wider, the rule's mitre: the pair's mitre at r, its curve on the side `into` points along r)
    const mitreOf = (r, t, jt) => { // (each side's least: stone-slabs.js mitreSidesOf)
      if (!curveEndMitres(layOpts.curveEndStones)) return {};
      const cs = t.x * jt.into.x + t.y * jt.into.y >= 0 ? 1 : -1, mm = curveEndMitreMin(layOpts.curveEndStones) * depth;
      return { mt: r, cs, mm, ...mitreSidesOf(curveEndMitreOf(layOpts.curveEndStones, jt, Po, band, openingEdge, depth), Po, jt, cs, mm, FAN_MIN_TIP_OF_HEIGHT * H, curveEndCurveMin(layOpts.curveEndStones) * depth) };
    };
    for (const jt of contourJoints(primitives)) {
      if (jt.kind === 'corner' ? !aMode.everyCorner : aMode.springers !== 'curveEnds' || !curveEndLays(layOpts.curveEndStones, jt, depth, band)) continue; // (a gentle curve: its ring bricks fan -- tightMax)
      const so0 = Po.nearest(jt.p), so = jt.kind === 'corner' ? so0 : Po.wrap(so0 + mitreShiftOf(curveEndMitreOf(layOpts.curveEndStones, jt, Po, band, openingEdge, depth), Po, so0)); // (the mitre's outer point: curve-end-wider)
      const r = rel(so), h = jt.kind === 'corner' ? depth : isWaist(jt.p) ? hw : hs;
      // (a curve end's stone: centred on it, or -- curve-end-wider, the band rule -- from it into the curve; stone-slabs.js curveEndSpanOf)
      const [r0, r1] = jt.kind === 'corner' ? [r - h, r + h]
        : curveEndStoneSpan(layOpts.curveEndStones, { r, len: 2 * h, t: Po.at(so).t, into: jt.into, toS: (x) => Po.wrap(oS + x), Po, archOuter: band, depth, J, mitre: curveEndMitreOf(layOpts.curveEndStones, jt, Po, band, openingEdge, depth), openingEdge });
      // (curve-end-wider, a tight curve end always lays its pair where its straight has room -- Fred 2026-12-31, "it grows along
      // the straight and may meet the corner stone at one joint": over the keystone's end of the run or a sill block it is cut
      // back to a joint off it (`fixLo` / `fixHi`: that end is not moved again, fitStones / snapStones) while each stone keeps
      // its least; with no room for that, the stone of the lay before -- plain, centred on the curve end -- as main did,
      // MEASURED template_4 / template_11 keystone all around: the pair dropped for the sill block under it)
      const pm = jt.kind === 'corner' ? null : mitreOf(r, Po.at(so0).t, jt);
      let [c0, c1] = [r0, r1], fix = {};
      if (pm && pm.mt != null) {
        if (c0 < J) { c0 = J; fix.fixLo = true; }
        if (c1 > total - J) { c1 = total - J; fix.fixHi = true; }
        for (const v of kept) if (c1 > v.r0 - J && c0 < v.r1 + J) { if (pm.mt < v.r0) { c1 = v.r0 - J; fix.fixHi = true; } else if (pm.mt > v.r1) { c0 = v.r1 + J; fix.fixLo = true; } }
        const least = c1 - pm.mt >= (pm.mmHi != null ? pm.mmHi : pm.mm) - 1e-9 && pm.mt - c0 >= (pm.mmLo != null ? pm.mmLo : pm.mm) - 1e-9;
        if (!least || (plainEnds && plainEnds.has(curveEndKey(jt)))) { // (plainEnds: a pair laid out of the same-size rule -- settle, below)
          const re = rel(so0), hb = isWaist(jt.p) ? waistAlongOf(aMode, spec, 2 * hsBefore) / 2 : hsBefore, [p0, p1] = [re - hb, re + hb];
          if (!(p0 < J || p1 > total - J || kept.some((v) => p1 > v.r0 - J && p0 < v.r1 + J))) cands.push({ r0: p0, r1: p1, at: null, side: 0, part: 'springer', ce: true, ceAt: re });
          continue;
        }
      }
      if (c0 < J || c1 > total - J) continue; // over the keystone
      if (kept.some((v) => c1 > v.r0 - J && c0 < v.r1 + J)) continue; // a sill block there
      cands.push({ r0: c0, r1: c1, ...fix, ...(fix.fixLo || fix.fixHi ? { lim: [c0, c1] } : {}), at: jt.kind === 'corner' ? r : null, side: 0, part: jt.kind === 'corner' ? 'cornerStone' : 'springer', ...(jt.kind === 'corner' ? {} : { ce: true, ceAt: r, jt, ...pm }) });
    }
    const partOf = (m) => (m.some((v) => v.part === 'sillBlock') ? 'sillBlock' : m.some((v) => v.part === 'cornerStone') ? 'cornerStone' : 'springer');
    const laid = [];
    // curve-end-wider (the band rule's noMerge / snap, stone-slabs.js CURVE_END_STONE_RULES): never one stone with its neighbour
    // (moved off it or shortened instead, its faces still spanning the band), then each curve-end stone's ends on the outer
    // course's own joints (snapStones: its faces the joints, not cuts); absent = as before
    const ceRule = layOpts.curveEndStones, noMerge = curveEndNoMerge(ceRule) ? { rule: ceRule, depth, outer: band, ...pairHalvesOf(ceRule, (a, b) => { const sl = fanSlabOf(Po, band, openingEdge, depth, Po.wrap(oS + (a + b) / 2), b - a); return sl && sl.polygon; }, (jt) => curveEndMitreOf(ceRule, jt, Po, band, openingEdge, depth), J, depth), minAlong: curveEndMinAlongL(ceRule) * L, fits: curveEndFits(Po, band, (x) => Po.wrap(oS + x), depth, J), mitreMin: curveEndMitreMin(ceRule) * depth, turns: contourTurnsOf(primitives, Po, band).map(rel),
      join: true, balance: (c) => { const mitre = c.jt && curveEndMitreOf(ceRule, c.jt, Po, band, openingEdge, depth); return mitre ? mitredSidesOf(ceRule, { mitre, Po, outer: band, openingEdge, depth, J, r: c.mt, toS: (x) => Po.wrap(oS + x), curveHi: c.cs === 1, ls: c.cs === 1 ? c.mt - c.r0 : c.r1 - c.mt }) : null; },
      meetPlan: (a, b, turns, lsMin) => { const ma = a.jt && curveEndMitreOf(ceRule, a.jt, Po, band, openingEdge, depth), mb = b.jt && curveEndMitreOf(ceRule, b.jt, Po, band, openingEdge, depth); return ma && mb ? meetPlanOf({ ma, mb, ra: a.mt, rb: b.mt, turns, lsMin, Po, outer: band, openingEdge, depth, J, toS: (x) => Po.wrap(oS + x) }) : null; } } : null; // (join / balance / meetPlan: fitStones)
    const jr = curveEndSnaps(ceRule) ? edgeJointsOf(Po, [...hoodPieces, ...ringPieces].map((b) => b.polygon), J).map((s) => rel(s)) : null;
    let fitted = fitStones(cands, aMode, L, J, noMerge);
    if (jr) fitted = snapStones(fitted, jr, (aMode.fitL || 0) * L + 2 * J, L / 2, J, noMerge && noMerge.fits, noMerge);
    // (curve-end-wider: an S-bend's two curve stones that meet -- one slab cut at the turn, stone-slabs.js abutPairsOf)
    const abut = abutPairsOf(fitted, { slabOf: (a, b) => { const sl = fanSlabOf(Po, band, openingEdge, depth, Po.wrap(oS + (a + b) / 2), b - a); return sl && sl.polygon; },
      turnOf: (r, rRef) => turnMitreOf(Po, Pi, Po.wrap(oS + r), Po.wrap(oS + rRef)), mitreOf: (g) => { const jp = g.parts.find((c) => c.jt); return jp ? curveEndMitreOf(ceRule, jp.jt, Po, band, openingEdge, depth) : null; },
      joinOf: (g, q) => { const jp = g.parts.find((c) => c.jt); return jp ? splitAtJoin(q, { Po, toS: (x) => Po.wrap(oS + x), joinAt: g.joinAt, pairHi: (jp.mt != null ? jp.mt : jp.r0) > g.joinAt, J, depth }) : null; }, J, depth });
    // (curve-end-wider, the same-size rule's last resort -- stone-slabs.js pairSettleOf: a straight over pairMax x its curve
    // stone is cut in two, square; one under 1 / pairMax, or with no room for the cut, sends its end back to the lay before:
    // the plain stone above, `plainEnds`, this rung laid again)
    const unfit = [], settle = (straight, curves, jt) => {
      const v = pairSettleOf(ceRule, straight, curves, jt, { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * H, minAlong: curveEndMinAlongL(ceRule) * L });
      if (v && v.fallback) unfit.push(curveEndKey(jt));
      return v && v.near ? [{ polygon: v.far, part: 'springer' }, { polygon: v.near, part: 'springer', mitre: 'straight' }] : [{ polygon: straight, part: 'springer', mitre: 'straight' }];
    };
    for (const g of fitted) {
      if (g.parts.length === 1 && g.polygon) { laid.push({ polygon: g.polygon, part: g.part }); continue; }
      const ab = abut.get(g);
      if (ab) {
        const jp0 = g.parts.find((c) => c.jt), sv = jp0 ? settlePiecesOf(ceRule, ab.pieces, jp0.jt, { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * H, minAlong: curveEndMinAlongL(ceRule) * L }) : ab;
        if (sv.fallback) unfit.push(curveEndKey(jp0.jt));
        for (const { polygon, mitre, corner } of sv.pieces) laid.push({ polygon, part: corner ? partOf(g.parts.filter((c) => !c.jt)) : 'springer', ...(mitre ? { mitre } : {}) });
        continue;
      }
      const sl = fanSlabOf(Po, band, openingEdge, depth, Po.wrap(oS + (g.r0 + g.r1) / 2), g.r1 - g.r0);
      if (!sl) return null; // a stone that cannot stand in the band: not this rung
      // (curve-end-wider, fitStones' join: a fillet pair and the stone it meets -- cut at their joint, the pair at its mitre)
      const jp = g.joinAt != null && g.parts.find((c) => c.jt), jn = jp && splitJoined(sl.polygon, { Po, toS: (x) => Po.wrap(oS + x), joinAt: g.joinAt, pairHi: (jp.mt != null ? jp.mt : jp.r0) > g.joinAt, mitre: curveEndMitreOf(ceRule, jp.jt, Po, band, openingEdge, depth), J, depth });
      if (jn) { for (const { polygon, mitre, corner } of jn) laid.push(...(mitre === 'straight' ? settle(polygon, [jn[2].polygon], jp.jt) : [{ polygon, part: corner ? partOf(g.parts.filter((c) => c !== jp)) : 'springer', ...(mitre ? { mitre } : {}) }])); continue; }
      // (curve-end-wider, the rule's mitre: a lone curve-end stone is two, the straight's and the curve's)
      const gm = g.parts.length === 1 && g.parts[0].jt ? curveEndMitreOf(ceRule, g.parts[0].jt, Po, band, openingEdge, depth) : null, two = gm ? curveEndPairOf(ceRule, sl.polygon, gm, J, depth) : null;
      if (two && gm.E) fans.push(fanStretchOf(gm, g.parts[0].jt, Po)); // (the gentle arc beyond: relaid below, relayFanStretch)
      // (a pair ending a joint off a sill block -- fixLo / fixHi -- has its straight cut by that block's own face: the block's end
      // is not square to the outer edge where the inner one is nearer the curve, MEASURED template_4 9x12 keystone all around,
      // 1.35 bricks: the two overlapped and the rung was dropped)
      if (two && (g.parts[0].fixLo || g.parts[0].fixHi)) for (const v of kept) { const d = polygonDifference(two[0], grownBy(v.polygon, J)); if (!d.holeIgnored && d.length && !(d.length === 1 && d[0] === two[0])) two[0] = d.reduce((m, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(m)) ? q : m)); }
      if (two) two.forEach((polygon, k) => laid.push(...(k ? [{ polygon, part: 'springer', mitre: 'curve' }] : settle(polygon, two.slice(1), g.parts[0].jt))));
      else laid.push({ polygon: sl.polygon, part: partOf(g.parts) });
    }
    if (unfit.length) return tryStack(spec, rung, { primitives, fb, plan, layOpts, s, tb, jambs, seed, quoin, sills, sillTallIn, plainEnds: new Set([...(plainEnds || []), ...unfit]) });
    stones.splice(0, stones.length, ...stones.filter((x) => x.s0 == null), ...laid);
    if (anyOverlap(stones.map((x) => x.polygon))) return null;
  }
  // the bricks are cleared off the stones, a joint off -- every cut piece kept (fill-shape.js bricksClearOf's rule). A
  // stone's outline first loses its sub-joint edges (STONE_EDGE_MIN_JOINTS): a mitred grow throws the vertex of a
  // degenerate edge up to 5 joints out (MEASURED: a sill block's zero-length edge and a springer's 0.009 in one cut
  // a wedge out of the course beside them -- the gap sweep's arch_keystone rows, bare 0.07 - 0.19 of a brick face)
  const holes = stones.map((st) => { if (aMode.absorbUnder) return grownBy(st.polygon, J); const q = dedupePolygon(st.polygon, J * STONE_EDGE_MIN_JOINTS); return offsetPathInward(q, J, -inwardSignFor(q)); });
  const clear = (pieces) => pieces.flatMap((b) => {
    let parts = [b.polygon];
    for (const h of holes) parts = parts.flatMap((q) => { const d = polygonDifference(q, h); return d.holeIgnored ? [q] : d; });
    parts = parts.filter((q) => q.length >= 3);
    return parts.length === 1 && parts[0] === b.polygon ? [b] : parts.map((polygon, k) => ({ ...b, id: `${b.id}~${k}`, polygon }));
  });
  ringPieces = clear(ringPieces);
  hoodPieces = clear(hoodPieces);
  // (curve-end-wider: the fan beside a curve stone that ends at its tight arc's end -- even pieces over the gentle arc)
  for (const st of fans.filter(Boolean)) { const sp = stones.map((x) => x.polygon), o = { Po, outer: band, inner: openingEdge, depth, J };
    ringPieces = relayFanStretch(ringPieces, sp, st, { ...o, others: hoodPieces.map((b) => b.polygon) }); hoodPieces = relayFanStretch(hoodPieces, sp, st, { ...o, others: ringPieces.map((b) => b.polygon) }); }
  // all around (absorbUnder): a sliver the clearing left beside a stone -- under that share of its row's piece -- is the
  // stone's (no orphan brick bits)
  if (aMode.absorbUnder) {
    // (its row's piece: the nominal one or the row's median as laid, the larger)
    const med = rowMedians([...ringPieces, ...hoodPieces]), floorOf = (nominal) => (b) => aMode.absorbUnder * Math.max(nominal, med.get(b.bandIndex) || 0);
    // (curve-end-wider, the band rule: each join kept a joint off the other list's pieces too -- curveEndJoinClear)
    const jc = curveEndJoinClear(layOpts.curveEndStones);
    const sw = curveEndSliverW(layOpts.curveEndStones, H); // (curve-end-wider: a sliver, too narrow for short grain anywhere, is absorbed too)
    ringPieces = absorbFragments(ringPieces, stones, floorOf(H * (spec.ringDepthL * L - J)), J, jc ? hoodPieces.map((b) => b.polygon) : null, sw);
    hoodPieces = absorbFragments(hoodPieces, stones, floorOf(L * (spec.hoodDepthH * H - J)), J, jc ? ringPieces.map((b) => b.polygon) : null, sw);
  }
  const stone = scaledSet(brickSetById(spec.stoneSetId), 1);
  const jitter = (id) => (s.heightJitterIn ? (mulberry32(seedFor(seed, 'arch-jitter', id))() * 2 - 1) * s.heightJitterIn : 0);
  // all around (SURROUND_MODES corners): the corner stones -- the springers and sill blocks -- carry the Corners pick's look
  // and relief (none: as they were)
  const slot = SURROUND_MODES[spec.surround || 'head'].corners;
  const cq = slot && quoin ? slotQuoinOf(slot, quoin) : null;
  const cornerLook = cq ? quoinLookOf(cq) : null, cornerRelief = cq && cq.relief !== 'flush' ? cq.relief : null;
  const isCorner = (part) => part === 'springer' || part === 'sillBlock' || part === 'cornerStone';
  const pieces = [
    ...hoodPieces.map((b) => ({ ...b, id: `arch-${b.id}`, part: 'hood' })), // tagged by its motif (relief + level)
    ...ringPieces.map((b) => ({ ...b, id: `arch-${b.id}`, part: 'ring' })),
    ...stones.map((st, id) => {
      const { sampleId, flip } = pickSample(stone, seed, 'arch-stone', id);
      return { id: `arch-stone-${id}`, polygon: st.polygon, pieceId: 'arch', sampleId, flip, part: st.part, setId: spec.stoneSetId,
        ...(st.part === 'keystone' ? { relief: spec.keystoneRelief } : {}),
        ...(isCorner(st.part) && cornerLook ? { quoinLook: cornerLook } : {}), ...(isCorner(st.part) && cornerRelief ? { relief: cornerRelief } : {}),
        ...(st.mitre ? { mitreStone: st.mitre } : {}),
        heightOffset: jitter(id) + (st.part === 'keystone' ? RELIEF_LEVELS[spec.keystoneRelief] || 0 : isCorner(st.part) && cornerRelief ? RELIEF_LEVELS[cornerRelief] || 0 : 0) };
    }),
  ];
  return {
    pieces,
    region: [{ outer: archOuter, holes: [opening] }],
    opening,
  };
}

// ---------------------------------------------------------------- the arch over the head only (ARCH_SPECS arch_head)

const VERTICAL_EPS_IN = 1e-6; // a line primitive this close to vertical is a jamb candidate
const ON_LINE_EPS_IN = 1e-5; // a plan vertex this close to a jamb's offset line lies on it

/** Pure: the frame's two JAMBS -- on each side of the centre x `cx`, its longest straight vertical line whose inside (the
 *  closed contour `contour`) faces the centre -- as { k, x, yTop, yBot, n } (n: +1 when the inside is towards +x), the
 *  jamb on the left first; null when either side has none. */
export function jambsOf(primitives, contour, cx) {
  if (!contour || contour.length < 3) return null;
  const pick = (side) => {
    let best = null;
    primitives.forEach((pr, k) => {
      if (pr.type !== 'line' || Math.abs(pr.p0.x - pr.p1.x) > VERTICAL_EPS_IN || side * (pr.p0.x - cx) <= 0) return;
      const x = pr.p0.x, yTop = Math.min(pr.p0.y, pr.p1.y), yBot = Math.max(pr.p0.y, pr.p1.y), len = yBot - yTop;
      const n = -side; // the inside faces the centre
      if (len <= 0 || !pointInPolygon(x + n * 1e-3, (yTop + yBot) / 2, contour)) return;
      if (!best || len > best.yBot - best.yTop + 1e-9) best = { k, x, yTop, yBot, n };
    });
    return best;
  };
  const a = pick(-1), z = pick(1);
  return a && z ? [a, z] : null;
}

/** Pure (SURROUND_MODES waistAlong): whether a contour point `p` is a WAIST curve end -- on the band's outer edge `Po`,
 *  outside the head: the stretch from one jamb's top over the top (`topPoint`) to the other's, a joint `J` of slack (a curve
 *  end on a jamb's top is the head's) -- the head arch's own split (tryHeadStack: a curve end at 0 < r < total is the
 *  head's). No jambs: none is. */
export function waistEndOf(Po, jambs, topPoint, J) {
  if (!jambs) return () => false;
  const pA = Po.nearest({ x: jambs[0].x, y: jambs[0].yTop }), pZ = Po.nearest({ x: jambs[1].x, y: jambs[1].yTop }), pT = Po.nearest(topPoint);
  const dir = loopSpan(pA, pT, Po.per) <= loopSpan(pA, pZ, Po.per) ? 1 : -1;
  const rel = (sv) => (dir > 0 ? loopSpan(pA, sv, Po.per) : loopSpan(sv, pA, Po.per)), total = rel(pZ);
  return (p) => { const r = rel(Po.nearest(p)); return r > total + J && r < Po.per - J; };
}

/** Pure: where the level line at `y` crosses polygon `poly` nearest to x = `nearX` on the inside of a jamb facing `n`
 *  (the first crossing at or past nearX going inward), or null. */
function levelCrossing(poly, y, nearX, n) {
  let best = null;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if ((a.y > y) === (b.y > y)) return;
    const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
    if (n * (x - nearX) < -1e-6) return;
    if (best == null || n * (x - best) < 0) best = x;
  });
  return best;
}

/** Pure: the topmost point of plan `poly`'s straight run on the vertical line x = `x` through the level `yMid` (a jamb's
 *  offset at the plan's depth): where the run leaves the line going up. null when the plan does not run on the line there. */
function jambRunTop(poly, x, yMid) {
  const m = poly.length, on = (p) => Math.abs(p.x - x) < ON_LINE_EPS_IN;
  const e = poly.findIndex((a, i) => { const b = poly[(i + 1) % m]; return on(a) && on(b) && (a.y - yMid) * (b.y - yMid) <= 0; });
  if (e < 0) return null;
  const a = poly[e], b = poly[(e + 1) % m];
  const step = a.y < b.y ? -1 : 1; // walk the way the y falls
  let i = a.y < b.y ? e : (e + 1) % m, top = poly[i].y;
  for (let k = 0; k < m; k++) { const j = (i + step + m) % m; if (!on(poly[j]) || poly[j].y > top + 1e-12) break; i = j; top = poly[j].y; }
  return top;
}

/** Pure: primitive `pr`'s own parameter (0 at its start, 1 at its end) of a point `p` on it (an arc: its angle, on its sweep). */
function paramOn(pr, p) {
  if (pr.type === 'line') {
    const dx = pr.p1.x - pr.p0.x, dy = pr.p1.y - pr.p0.y;
    return ((p.x - pr.p0.x) * dx + (p.y - pr.p0.y) * dy) / (dx * dx + dy * dy || 1);
  }
  const sw = pr.theta2 - pr.theta1, TAU = 2 * Math.PI, th = Math.atan2(p.y - pr.cy, p.x - pr.cx);
  const d = sw >= 0 ? (((th - pr.theta1) % TAU) + TAU) % TAU : -((((pr.theta1 - th) % TAU) + TAU) % TAU);
  return sw ? d / sw : 0;
}
/** Pure: the stretch of primitive `pr` between its parameters t0 and t1. */
const pieceOf = (pr, t0, t1) => (pr.type === 'line'
  ? { ...pr, p0: { x: pr.p0.x + (pr.p1.x - pr.p0.x) * t0, y: pr.p0.y + (pr.p1.y - pr.p0.y) * t0 }, p1: { x: pr.p0.x + (pr.p1.x - pr.p0.x) * t1, y: pr.p0.y + (pr.p1.y - pr.p0.y) * t1 } }
  : { ...pr, theta1: pr.theta1 + (pr.theta2 - pr.theta1) * t0, theta2: pr.theta1 + (pr.theta2 - pr.theta1) * t1 });
const SPLIT_EPS = 1e-9;
/** Pure: `primitives` split at `cuts` ([{ k, point }]: a point on primitive k) -- the same contour, a vertex added at each
 *  cut. Returns { prims, at }: at[c] is the index of the piece that STARTS at cut c (a cut on a primitive's end: the next's). */
export function splitContour(primitives, cuts) {
  const prims = [], at = new Array(cuts.length).fill(-1), first = [], onNext = [];
  primitives.forEach((pr, k) => {
    first[k] = prims.length;
    const ts = cuts.map((c, ci) => ({ c, ci })).filter(({ c }) => c.k === k)
      .map(({ c, ci }) => ({ ci, t: Math.max(0, Math.min(1, paramOn(pr, c.point))) })).sort((u, v) => u.t - v.t);
    let t0 = 0;
    for (const { ci, t } of ts) {
      if (t >= 1 - SPLIT_EPS) { onNext.push([ci, (k + 1) % primitives.length]); continue; }
      if (t > t0 + SPLIT_EPS) { prims.push(pieceOf(pr, t0, t)); t0 = t; }
      at[ci] = prims.length;
    }
    prims.push(pieceOf(pr, t0, 1));
  });
  for (const [ci, k] of onNext) at[ci] = first[k];
  return { prims, at };
}

/** Pure: is `p` a corner of the contour -- two primitives meeting there at more than POINTED_TURN_DEG (a pointed top's apex)? */
const POINTED_TURN_DEG = 10;
/** A keystone face under a flat or round top within this of square to the contour (else its inner corner was dragged). */
const FACE_SKEW_DEG = 10;
function pointedAt(primitives, p) {
  const tangentAt = (pr, atStart) => {
    if (pr.type === 'line') { const l = Math.hypot(pr.p1.x - pr.p0.x, pr.p1.y - pr.p0.y) || 1; return { x: (pr.p1.x - pr.p0.x) / l, y: (pr.p1.y - pr.p0.y) / l }; }
    const th = atStart ? pr.theta1 : pr.theta2, sg = Math.sign(pr.theta2 - pr.theta1) || 1;
    return { x: -Math.sin(th) * sg, y: Math.cos(th) * sg };
  };
  const near = (q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6;
  const ending = primitives.find((pr) => near(endsOf(pr)[1])), starting = primitives.find((pr) => near(endsOf(pr)[0]));
  if (!ending || !starting) return false;
  const a = tangentAt(ending, false), b = tangentAt(starting, true);
  return Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) > (POINTED_TURN_DEG * Math.PI) / 180;
}

/** Pure: the nearest point of primitive `pr` to `p`, and its distance. */
function nearestOnPrimitive(pr, p) {
  if (pr.type === 'line') {
    const dx = pr.p1.x - pr.p0.x, dy = pr.p1.y - pr.p0.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - pr.p0.x) * dx + (p.y - pr.p0.y) * dy) / l2)), q = { x: pr.p0.x + dx * t, y: pr.p0.y + dy * t };
    return { q, d: Math.hypot(q.x - p.x, q.y - p.y) };
  }
  const th = Math.atan2(p.y - pr.cy, p.x - pr.cx), q0 = { x: pr.cx + pr.r * Math.cos(th), y: pr.cy + pr.r * Math.sin(th) }, t = paramOn(pr, q0);
  const cands = t >= 0 && t <= 1 ? [q0, ...endsOf(pr)] : endsOf(pr);
  return cands.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) })).reduce((a, b) => (b.d < a.d ? b : a));
}

/**
 * One rung of the arch over the head (ARCH_SPECS arch_head): the head's rows (hood + rings) as two open runs, from each
 * jamb's level cut to the keystone's face; the side course as one open run (two with the bottom edge open) between the
 * springers' feet; the keystone and the two springers. null when this rung does not fit (the ladder tries the next).
 */
function tryHeadStack(spec, rung, { primitives, fb, plan, layOpts, s, tb, jambs, seed, springerPick = spec.springerQuoin, plainEnds = null }) {
  // (curve-end-wider, the same-size rule's last resort -- stone-slabs.js pairSettleOf, as tryStack's: a straight over pairMax x
  // its curve stone is cut in two, square; an end it cannot settle lays as the lay before did, `plainEnds`, this rung laid again)
  const unfit = [], isPlain = (jt) => !!(plainEnds && jt && plainEnds.has(curveEndKey(jt)));
  const again = () => tryHeadStack(spec, rung, { primitives, fb, plan, layOpts, s, tb, jambs, seed, springerPick, plainEnds: new Set([...(plainEnds || []), ...unfit]) });
  const L = s.brickLengthIn, H = s.brickHeightIn, J = s.grout.widthIn;
  // the head's rows, outer -> inner (rungRows: a rung's declared rows, or the hood + rings it always laid)
  const { bands: rows, roles } = rungRows(spec, rung, L, H);
  const stack = [...fb, ...rows];
  const mode = SURROUND_MODES[spec.surround || 'head'];
  const sideRows = sideRowsOf(mode, spec, rows.reduce((a, r) => a + r.widthIn, 0), H);
  const sideStack = [...fb, ...sideRows];
  const archOuter = plan(fb), full = plan(stack), sideOpen = plan(sideStack);
  if (!archOuter || !full || !sideOpen || full.length < 3 || sideOpen.length < 3 || lobesOf(full, 1e-4).length !== 1) return null;
  const nf = fb.length;
  // each jamb, read off the plans at its mid height: the arch's outer edge, the head's and the side course's wall edges
  const sides = [];
  for (const jb of jambs) {
    const yMid = (jb.yTop + jb.yBot) / 2;
    const xo = levelCrossing(archOuter, yMid, jb.x, jb.n), xFull = levelCrossing(full, yMid, jb.x, jb.n), xSide = levelCrossing(sideOpen, yMid, jb.x, jb.n);
    if (xo == null || xFull == null || xSide == null) return null;
    const Dw = Math.abs(xFull - xo), Sw = Math.abs(xSide - xo); // wall depths: a joint past the rows' inner edges
    if (mode.sideFull ? Math.abs(Dw - Sw) > J : !(Dw > Sw + J)) return null;
    // all around: the springer stands on the curve's end (below, once the mid line is known)
    if (mode.springers === 'curveEnds') { sides.push({ jb, xo, Dw, Sw }); continue; }
    const turn = jambRunTop(full, xFull, yMid); // where the head's deepest row turns onto the jamb
    if (turn == null) return null;
    const yCut = Math.max(jb.yTop, turn) + spec.head.jambRunL * L + J; // the head's rows end here, level
    // the springer: a corner slot holding a quoin of the spec's type (quoin-types.js), standing on the jamb a joint below
    // the head's cut -- the rings end on its top, the side course starts under its foot
    const n = jb.n;
    // (the quoin system: the board's Corners pick when it has one -- the same stone, its look and relief on it)
    const { polygon: springer, clear, yFoot, look: springerLook, relief: springerRelief } = quoinBlock(springerPick, { xo, n, y1: yCut + J, Dw, Sw, J });
    if (yFoot + 2 * MIN_CLOSER_FRACTION * L + J > jb.yBot) return null; // the jamb too short for the springer and a course below it
    sides.push({ jb, xo, Dw, Sw, yCut, yFoot, springer, clear, springerLook, springerRelief });
  }
  // the keystone: the slab of the hood + rings at the top centre (as the full arch's), measured along the rings' mid line
  // (declared rows: measured along the whole stack's mid line; the hood + rings along the rings' own, as always)
  const rowsDepth = rows.reduce((a, r) => a + r.widthIn, 0);
  const M = rung.rows ? plan([...fb, row('soldier', rowsDepth / 2)])
    : plan([...fb, ...(rung.hood ? [rows[0]] : []), row('soldier', (spec.ringDepthL * L * rung.rings) / 2)]);
  if (!M || M.length < 3) return null;
  const P = polyParam(M);
  const openingEdge = offsetPathInward(full, J, -inwardSignFor(full));
  const Po = { ...polyParam(archOuter), trueTan: curveEndMitres(layOpts.curveEndStones) }, Pi = polyParam(openingEdge); // (trueTan: stone-slabs.js fanEndOf)
  const lenOf = (pts) => pts.reduce((acc, p, i) => (i ? acc + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
  const stretch = (Q, s0, s1) => {
    const a = Q.nearest(P.at(s0).p), b = Q.nearest(P.at(s1).p), want = Math.abs(s1 - s0);
    const fwd = Q.sub(a, b), back = Q.sub(b, a).reverse();
    return Math.abs(lenOf(fwd) - want) <= Math.abs(lenOf(back) - want) ? fwd : back;
  };
  const sTop = P.nearest(tb.topPoint);
  const ks = [sTop - spec.keystoneHalfIn, sTop + spec.keystoneHalfIn];
  const kInner = stretch(Pi, ks[0], ks[1]), keystone = [...stretch(Po, ks[0], ks[1]), ...[...kInner].reverse()];
  if (keystone.length < 3) return null;
  // a neck the rows all but close pinches the keystone's inner face to a point (a wedge, not a slab): not this rung -- a
  // pointed top's own keystone narrows to its apex, as the frame does (the top point a corner of the contour)
  const kIn0 = kInner[0], kIn1 = kInner[kInner.length - 1];
  if (Math.hypot(kIn1.x - kIn0.x, kIn1.y - kIn0.y) < spec.keystoneHalfIn && !pointedAt(primitives, tb.topPoint)) return null;
  const depth = rung.rows ? rowsDepth : spec.ringDepthL * L * rung.rings + (rung.hood ? spec.hoodDepthH * H : 0);
  const kArea = Math.abs(signedArea(keystone));
  if (!(kArea > OVERLAP_SQIN && kArea < 3 * depth * (2 * spec.keystoneHalfIn + 2 * depth))) return null;
  const intoOpening = polygonIntersection(keystone, full);
  if (intoOpening.length >= 3 && Math.abs(signedArea(intoOpening)) > OVERLAP_SQIN) return null;
  // the cuts the runs end on: level at each jamb (the head's foot, the side course's top), along each keystone face a joint off
  // each keystone face: from its outer corner to its inner one (the slab's own ends); on a flat or round top it stands
  // square to the contour (a face the inner edge's corner drags askew -- a neck the rows nearly close -- is not this rung)
  const kOuter = stretch(Po, ks[0], ks[1]), pointed = pointedAt(primitives, tb.topPoint);
  const kc = keystone.reduce((a, q) => ({ x: a.x + q.x / keystone.length, y: a.y + q.y / keystone.length }), { x: 0, y: 0 });
  const faceOf = (o, i) => {
    const l = Math.hypot(i.x - o.x, i.y - o.y) || 1, d = { x: (i.x - o.x) / l, y: (i.y - o.y) / l };
    const t = Po.at(Po.nearest(o)).t;
    if (!pointed && Math.abs(d.x * t.x + d.y * t.y) > Math.sin((FACE_SKEW_DEG * Math.PI) / 180)) return null;
    // the run's cut: the face moved a joint off the keystone, parallel (a joint all along it, to the inner corner)
    let px = -d.y, py = d.x;
    if ((kc.x - o.x) * px + (kc.y - o.y) * py > 0) { px = -px; py = -py; }
    return { o: { x: o.x + px * J, y: o.y + py * J }, dirX: d.x, dirY: d.y };
  };
  const faces = [faceOf(kOuter[0], kInner[0]), faceOf(kOuter[kOuter.length - 1], kInner[kInner.length - 1])];
  if (!faces[0] || !faces[1]) return null;
  const onContour = (p) => primitives.map((pr, k) => ({ k, ...nearestOnPrimitive(pr, p) })).reduce((a, b) => (b.d < a.d - 1e-12 ? b : a));
  // all around (SURROUND_MODES): the stones round the head, each centred on its joint; the head's rows laid as runs BETWEEN
  // them (their faces the runs' cuts), so every brick is a planned one -- whole, or a closer of at least MIN_CLOSER_FRACTION
  const allAround = mode.springers === 'curveEnds';
  // a springer's length along the band, and a waist curve end's (below the head) -- curve-end-wider, layOpts.curveEndStones
  // 'band': each the band's depth (stone-slabs.js curveEndAlongOf); absent = as before
  const springerBefore = mode.springerAlongL ? mode.springerAlongL * L : rowsDepth;
  const springerLen = curveEndAlongOf(layOpts.curveEndStones, depth, springerBefore);
  const waistLen = curveEndAlongOf(layOpts.curveEndStones, depth, waistAlongOf(mode, spec, springerBefore));
  const fanSlab = (so, len) => fanSlabOf(Po, archOuter, openingEdge, depth, so, len); // (a stone's sides: the contour's normals)
  // every stone round the head as a stretch of the outer edge, measured from the left jamb's top end over the top (r): the
  // springer on each jamb's end, a stone on every corner (the depth along each leg) and a springer on every other curve end
  // (not over the keystone); fitted along each side of the keystone (fitStones: room for a whole brick between two, the
  // corner stones shrinking to make it, or one stone)
  let aStones = null, aCut = null, aParam = null, sStones = [];
  const sHalves = new Map(), sFar = new Map(); // (a waist springer's mitred halves, curve-end-wider; sFar: its straight's far stone, pairSettleOf)
  if (allAround) {
    const pA = Po.nearest({ x: sides[0].jb.x, y: sides[0].jb.yTop }), pZ = Po.nearest({ x: sides[1].jb.x, y: sides[1].jb.yTop }), pT = Po.nearest(tb.topPoint);
    const dir = loopSpan(pA, pT, Po.per) <= loopSpan(pA, pZ, Po.per) ? 1 : -1;
    const rel = (sv) => (dir > 0 ? loopSpan(pA, sv, Po.per) : loopSpan(sv, pA, Po.per));
    aParam = (r) => Po.wrap(pA + dir * r);
    const total = rel(pZ), rT = rel(pT), hs = springerLen / 2, kh = spec.keystoneHalfIn + J;
    // (a jamb whose top end is a CORNER of the contour -- template_1's straight top sides: its stone is that corner's,
    // square, the band's depth along each leg, so the head's level cut under it clears the band's inner corner; a half-brick
    // springer there left the corner square to both the head and the side course -- MEASURED T1 9x12 1 in, every rung
    // overlapping, no arch)
    const joints = contourJoints(primitives);
    const cornerAt = (jb) => mode.everyCorner && joints.some((jt) => jt.kind === 'corner' && Math.hypot(jt.p.x - jb.x, jt.p.y - jb.yTop) < J);
    // (a jamb's springer: centred on its top end, or -- curve-end-wider, the band rule -- from it up into the head's curve)
    const mitreAt = (jt) => (jt ? dir * mitreShiftOf(curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth), Po, Po.nearest(jt.p)) : 0); // (r from the curve end to its mitre: curve-end-wider)
    const hMitreOf = (mt, cs, jt) => { // (each side's least: stone-slabs.js mitreSidesOf)
      if (!jt || !curveEndMitres(layOpts.curveEndStones)) return {};
      const mm = curveEndMitreMin(layOpts.curveEndStones) * depth;
      return { mt, cs, mm, ...mitreSidesOf(curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth), Po, jt, cs, mm, FAN_MIN_TIP_OF_HEIGHT * H, curveEndCurveMin(layOpts.curveEndStones) * depth) };
    };
    const lowSpan = (r0, id, jt) => { const r = r0 + mitreAt(jt); return curveEndStoneSpan(layOpts.curveEndStones, { r, len: 2 * hs, t: { x: 1, y: 0 }, into: { x: id === 'A' ? 1 : -1, y: 0 }, toS: aParam, Po, archOuter, depth, J, mitre: jt ? curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth) : null, openingEdge }); };
    const jtAt = (jb) => joints.find((j) => j.kind === 'curveEnd' && Math.hypot(j.p.x - jb.x, j.p.y - jb.yTop) < 2 * J) || null;
    const lowOf = (sd, r, id) => (cornerAt(sd.jb) ? { r0: r - rowsDepth, r1: r + rowsDepth, at: r, low: id, side: id } : isPlain(jtAt(sd.jb)) ? { r0: r - springerBefore / 2, r1: r + springerBefore / 2, at: null, low: id, side: id } : { r0: lowSpan(r, id, jtAt(sd.jb))[0], r1: lowSpan(r, id, jtAt(sd.jb))[1], at: null, low: id, side: id, ce: true, ceAt: r, jt: jtAt(sd.jb), ...hMitreOf(r + mitreAt(jtAt(sd.jb)), id === 'A' ? 1 : -1, jtAt(sd.jb)) });
    const cands = [lowOf(sides[0], 0, 'A'), lowOf(sides[1], total, 'Z')];
    const noMergeJoin = curveEndNoMerge(layOpts.curveEndStones) && curveEndMitres(layOpts.curveEndStones); // (fitStones' join: below)
    for (const jt of joints) {
      if (jt.kind === 'corner' ? !mode.everyCorner : mode.springers !== 'curveEnds' || !curveEndLays(layOpts.curveEndStones, jt, depth, archOuter)) continue; // (a gentle curve: its ring bricks fan -- tightMax)
      const so = Po.nearest(jt.p), r = rel(so) + (jt.kind === 'corner' ? 0 : mitreAt(jt)), h = jt.kind === 'corner' ? rowsDepth : hs;
      if (!(r > 0 && r < total)) continue; // not on the head (the side course's)
      // (a curve end's stone: centred on it, or -- curve-end-wider, the band rule -- from it into the curve; r runs dir-wards)
      const t = Po.at(so).t, [r0, r1] = jt.kind === 'corner' ? [r - h, r + h]
        : curveEndStoneSpan(layOpts.curveEndStones, { r, len: 2 * h, t: { x: dir * t.x, y: dir * t.y }, into: jt.into, toS: aParam, Po, archOuter, depth, J, mitre: curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth), openingEdge });
      // (a jamb's -- but two mitred pairs, curve-end-wider, are fitted apart, fitStones: shortened, or meeting at the turn --
      // the keystone's)
      const mtHere = jt.kind === 'corner' ? null : r, mmHere = curveEndMitres(layOpts.curveEndStones) ? curveEndMitreMin(layOpts.curveEndStones) * depth : 0;
      const hm = jt.kind === 'corner' ? null : hMitreOf(r, dir * t.x * jt.into.x + dir * t.y * jt.into.y >= 0 ? 1 : -1, jt);
      // (curve-end-wider, a tight curve end always lays its pair -- Fred 2026-12-31 on template_8, where the arch springs from the
      // top: its stone reached the keystone's zone by 0.01 in, or the corner stone's leg, and was dropped: beside the keystone
      // it is shortened clear of it, its mitre keeping its least each side; beside a jamb's corner stone fitStones joins the two
      // at one joint, or shortens them, as on the sides -- noMerge join)
      let [c0, c1] = [r0, r1];
      if (hm && hm.mt != null && noMergeJoin && c1 > rT - kh && c0 < rT + kh) { if (hm.mt < rT) c1 = Math.min(c1, rT - kh - J); else c0 = Math.max(c0, rT + kh + J); }
      // (`least`: a mitred pair's only -- a stone of the lay before, no rule and no mitre, is never dropped for it: MEASURED claude 64
      // 4.5x6.5 bare, its curve-end springers gone and the head on its next rung)
      const least = !hm || hm.mt == null || c1 - hm.mt >= (hm.mmHi != null ? hm.mmHi : 0) && hm.mt - c0 >= (hm.mmLo != null ? hm.mmLo : 0);
      const lowHit = (a0, a1, pair) => cands.slice(0, 2).some((c) => a1 > c.r0 - J && a0 < c.r1 + J && !(pair && mtHere != null && ((c.mt == null && c.at != null && noMergeJoin) || (c.mt != null && Math.abs(mtHere - c.mt) >= 2 * mmHere + J))));
      if ((hm && !least) || (hm && hm.mt != null && isPlain(jt)) || lowHit(c0, c1, true) || (c1 > rT - kh && c0 < rT + kh)) {
        // (a tight curve end whose pair has no room -- its curve stone under its least beside the keystone, MEASURED template_8
        // 4.5x6.5 head all around, 0.216 of 0.25 in -- keeps the stone of the lay before: plain, centred on the curve end, as main)
        if (hm && hm.mt != null) {
          const re = rel(so), [p0, p1] = [re - springerBefore / 2, re + springerBefore / 2];
          if (p0 > 0 && p1 < total && !lowHit(p0, p1, false) && !(p1 > rT - kh && p0 < rT + kh)) cands.push({ r0: p0, r1: p1, at: null, low: null, side: re < rT ? 'A' : 'Z', ce: true, ceAt: re });
        }
        continue;
      }
      cands.push({ r0: c0, r1: c1, at: jt.kind === 'corner' ? r : null, low: null, side: r < rT ? 'A' : 'Z', ...(jt.kind === 'corner' ? {} : { ce: true, ceAt: r, jt, ...hm }) });
    }
    // (curve-end-wider, the band rule's noMerge: a curve-end stone too near its neighbour is shortened, never joined to it --
    // the head's runs are laid between the stones' faces, so its faces are the runs' joints)
    const noMerge = curveEndNoMerge(layOpts.curveEndStones) ? { rule: layOpts.curveEndStones, depth, outer: archOuter, ...pairHalvesOf(layOpts.curveEndStones, (a, b) => { const sl = fanSlab(aParam((a + b) / 2), b - a); return sl && sl.polygon; }, (jt) => curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth), J, depth), minAlong: curveEndMinAlongL(layOpts.curveEndStones) * L, fits: curveEndFits(Po, archOuter, aParam, depth, J), mitreMin: curveEndMitreMin(layOpts.curveEndStones) * depth, turns: contourTurnsOf(primitives, Po, archOuter).map(rel),
      join: true, balance: (c) => { const mitre = c.jt && curveEndMitreOf(layOpts.curveEndStones, c.jt, Po, archOuter, openingEdge, depth); return mitre ? mitredSidesOf(layOpts.curveEndStones, { mitre, Po, outer: archOuter, openingEdge, depth, J, r: c.mt, toS: aParam, curveHi: c.cs === 1, ls: c.cs === 1 ? c.mt - c.r0 : c.r1 - c.mt }) : null; },
      meetPlan: (a, b, turns, lsMin) => { const ma = a.jt && curveEndMitreOf(layOpts.curveEndStones, a.jt, Po, archOuter, openingEdge, depth), mb = b.jt && curveEndMitreOf(layOpts.curveEndStones, b.jt, Po, archOuter, openingEdge, depth); return ma && mb ? meetPlanOf({ ma, mb, ra: a.mt, rb: b.mt, turns, lsMin, Po, outer: archOuter, openingEdge, depth, J, toS: aParam }) : null; } } : null; // (join / balance / meetPlan: fitStones)
    const merged = fitStones(cands, mode, L, J, noMerge).map((m) => ({ ...m, corner: m.parts.some((c) => c.at != null), low: (m.parts.find((c) => c.low) || {}).low || null }));
    // (curve-end-wider, the rule's mitre: a lone curve-end stone is two, the straight's and the curve's -- `halves`; the runs
    // are cut at, and cleared off, the pair's outer faces as one stone's)
    const halvesOf = (m, polygon) => (m.parts.length === 1 && m.parts[0].jt ? curveEndPairOf(layOpts.curveEndStones, polygon, curveEndMitreOf(layOpts.curveEndStones, m.parts[0].jt, Po, archOuter, openingEdge, depth), J, depth) : null);
    // (curve-end-wider: an S-bend's two curve stones that meet -- one slab cut at the turn, stone-slabs.js abutPairsOf)
    const abut = abutPairsOf(merged, { slabOf: (a, b) => { const sl = fanSlab(aParam((a + b) / 2), b - a); return sl && sl.polygon; },
      turnOf: (r, rRef) => turnMitreOf(Po, Pi, aParam(r), aParam(rRef)), mitreOf: (m) => { const jp = m.parts.find((c) => c.jt); return jp ? curveEndMitreOf(layOpts.curveEndStones, jp.jt, Po, archOuter, openingEdge, depth) : null; },
      joinOf: (m, q) => { const jp = m.parts.find((c) => c.jt); return jp ? splitAtJoin(q, { Po, toS: aParam, joinAt: m.joinAt, pairHi: (jp.mt != null ? jp.mt : jp.r0) > m.joinAt, J, depth }) : null; }, J, depth });
    // (curve-end-wider, fitStones' join: a fillet pair and the corner stone it meets -- one slab, cut at their joint and the mitre)
    const joinedOf = (m, polygon) => { const jp = m.joinAt != null && m.parts.find((c) => c.jt); return jp ? splitJoined(polygon, { Po, toS: aParam, joinAt: m.joinAt, pairHi: (jp.mt != null ? jp.mt : jp.r0) > m.joinAt, mitre: curveEndMitreOf(layOpts.curveEndStones, jp.jt, Po, archOuter, openingEdge, depth), J, depth }) : null; };
    aStones = merged.map((m) => { if (abut.has(m)) return { ...m, ...abut.get(m) }; const sl = fanSlab(aParam((m.r0 + m.r1) / 2), m.r1 - m.r0); if (!sl) return null; const jn = joinedOf(m, sl.polygon); return jn ? { ...m, polygon: sl.polygon, pieces: jn } : { ...m, polygon: sl.polygon, halves: halvesOf(m, sl.polygon) }; });
    if (aStones.some((x) => !x)) return null;
    const settle = (straight, curves, jt) => { const v = pairSettleOf(layOpts.curveEndStones, straight, curves, jt, { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * H, minAlong: curveEndMinAlongL(layOpts.curveEndStones) * L }); if (v && v.fallback) unfit.push(curveEndKey(jt)); return v && v.near ? v : null; };
    for (const st of aStones) {
      const jps = st.parts.filter((c) => c.jt);
      if (jps.length !== 1) continue; // (an S-bend's met pairs: abutPairsOf's)
      if (st.pieces) {
        const sv = settlePiecesOf(layOpts.curveEndStones, st.pieces, jps[0].jt, { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * H, minAlong: curveEndMinAlongL(layOpts.curveEndStones) * L });
        if (sv.fallback) unfit.push(curveEndKey(jps[0].jt));
        st.pieces = sv.pieces;
      } else if (st.halves) { const v = settle(st.halves[0], st.halves.slice(1), jps[0].jt); if (v) { st.halves = [v.near, ...st.halves.slice(1)]; st.far = v.far; } }
    }
    if (unfit.length) return again();
    // a run's cut: a stone's face (the outer edge's normal at r) moved a joint off it, parallel (away = -1: the run on the
    // lower-r side, +1 the higher) -- a joint all along it however tight the curve, as the keystone's faces
    aCut = (name, r, away) => {
      const { p } = Po.at(aParam(r)), t = Po.trueTan ? Po.tan(aParam(r)) : Po.at(aParam(r)).t, q = { x: p.x + t.x * dir * away * J, y: p.y + t.y * dir * away * J }, c = onContour(q); // (its stone's side: fanSlabOf)
      return { name, k: c.k, point: c.q, line: { point: q, dirX: -t.y, dirY: t.x } };
    };
    // the springer on each jamb's end: the head's runs come down THROUGH it and end level just under it (cleared off it
    // below) -- a run starting at its upper face leaves the band's inner rows short where the curve folds them (MEASURED
    // T2 9x12 1 in: bare band beside it, up to 0.75 sq in); the side course starts a joint under it
    for (const [sd, lowId] of [[sides[0], 'A'], [sides[1], 'Z']]) {
      const st = aStones.find((x) => x.low === lowId);
      if (!st) return null;
      const yLow = Math.max(...st.polygon.map((p) => p.y)), yCut = yLow + J / 2, yFoot = yLow + J;
      if (yFoot + 2 * MIN_CLOSER_FRACTION * L + J > sd.jb.yBot) return null; // the jamb too short for a course below it
      Object.assign(sd, { springer: st.polygon, yCut, yFoot, low: st });
    }
    // (springers 'curveEnds' is every curve's: Fred 2026-12-29, the Hourglass waist -- a curve end in the side course takes
    // its springer too, springerAlongL long, the side course cleared off it below as the head's runs are off theirs)
    if (mode.springers === 'curveEnds') {
      const sideEdge = offsetPathInward(sideOpen, J, -inwardSignFor(sideOpen));
      for (const jt of joints) {
        if (jt.kind !== 'curveEnd') continue;
        const so0 = Po.nearest(jt.p), r = rel(so0);
        if (r > 0 && r < total) continue; // the head's (above)
        if (isPlain(jt)) { // (its pair out of the same-size rule: the springer of the lay before, centred on the curve end, where it stands clear)
          const pl = fanSlabOf(Po, archOuter, sideEdge, depth, so0, waistAlongOf(mode, spec, springerBefore));
          if (pl && !anyOverlap([pl.polygon, ...aStones.map((x) => x.polygon), ...sStones])) sStones.push(pl.polygon);
          continue;
        }
        const so = Po.wrap(so0 + mitreShiftOf(curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, sideEdge, depth), Po, so0)); // (its mitre's outer point: curve-end-wider)
        // (centred on the curve end, or -- curve-end-wider, the band rule -- from it into the curve)
        const [w0, w1] = curveEndStoneSpan(layOpts.curveEndStones, { r: so, len: waistLen, t: Po.at(so).t, into: jt.into, toS: Po.wrap, Po, archOuter, depth, J, mitre: curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, sideEdge, depth), openingEdge: sideEdge });
        const wLen = w1 - w0, wc = !curveEndMitres(layOpts.curveEndStones) && w0 === so - waistLen / 2 ? so : Po.wrap(w0 + wLen / 2); // (centred, as before -- never a mitred pair: one whose straight is waistLen / 2 long read as centred, MEASURED template_3 9x12 head all around, its slab 0.32 in off its stretch)
        const sl = fanSlabOf(Po, archOuter, sideEdge, depth, wc, wLen);
        if (!sl) return null; // a curve end its band cannot hold a springer at: not this rung
        if (anyOverlap([sl.polygon, ...aStones.map((x) => x.polygon), ...sStones])) {
          // (curve-end-wider, a tight curve end whose pair cannot be laid -- template_11, Fred 2026-12-31: the curve's centre
          // inside the band (R under the depth), its normals crossing in the band, so the curve stone's slab folds across the
          // opening into the far jamb's stones: it keeps a plain springer on its straight instead, as main did, ending at the
          // curve end, as long as the straight has room for (a joint clear of the stone above), at least the mitred least)
          const mm = curveEndMitreMin(layOpts.curveEndStones) * depth;
          if (!(mm > 0) || !curveEndLays(layOpts.curveEndStones, jt, depth, archOuter)) continue;
          const t0 = Po.at(so0).t, back = t0.x * jt.into.x + t0.y * jt.into.y >= 0 ? -1 : 1, others = [...aStones.map((x) => grownBy(x.polygon, J)), ...sStones.map((q) => grownBy(q, J))];
          let plain = null;
          for (let len = waistLen / 2; len >= mm - 1e-9 && !plain; len -= depth / 16) {
            const ps = fanSlabOf(Po, archOuter, sideEdge, depth, Po.wrap(so0 + back * len / 2), len);
            if (ps && !others.some((q) => anyOverlap([ps.polygon, q]))) plain = ps.polygon;
          }
          if (plain) sStones.push(plain);
          continue;
        }
        sStones.push(sl.polygon);
        const sh = splitAtMitre(sl.polygon, curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, sideEdge, depth), J, depth), sv = sh && pairSettleOf(layOpts.curveEndStones, sh[0], sh.slice(1), jt, { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * H, minAlong: curveEndMinAlongL(layOpts.curveEndStones) * L });
        if (sv && sv.fallback) unfit.push(curveEndKey(jt));
        sHalves.set(sl.polygon, sv && sv.near ? [sv.near, ...sh.slice(1)] : sh);
        if (sv && sv.near) sFar.set(sl.polygon, sv.far);
      }
      if (unfit.length) return again();
    }
  }
  // which face is the left jamb's: the nearer one along the contour's own reach (Euclidean, from the jamb's cut)
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const [fA, fZ] = dist(faces[0].o, { x: sides[0].xo, y: sides[0].yCut }) <= dist(faces[1].o, { x: sides[0].xo, y: sides[0].yCut }) ? faces : [faces[1], faces[0]];
  const level = (x, y) => ({ point: { x, y }, dirX: 1, dirY: 0 });
  const keyCuts = [['keyA', fA], ['keyZ', fZ]].map(([name, f]) => { const c = onContour(f.o); return { name, k: c.k, point: c.q, line: { point: c.q, dirX: f.dirX, dirY: f.dirY } }; });
  // (all around: each stone's two faces, the head's runs between them; in contour order from the left jamb's foot)
  const mids = allAround ? aStones.filter((x) => !x.low) : [];
  const midCuts = (side) => mids.flatMap((st, i) => (st.side === side ? [aCut(`m${i}s`, st.r0, -1), aCut(`m${i}e`, st.r1, 1)] : []));
  const levelCut = (name, sd, y) => ({ name, k: sd.jb.k, point: { x: sd.jb.x, y }, line: level(sd.jb.x, y) });
  const cuts = allAround ? [levelCut('footA', sides[0], sides[0].yFoot), levelCut('headA', sides[0], sides[0].yCut), ...midCuts('A'), ...keyCuts,
    ...midCuts('Z'), levelCut('headZ', sides[1], sides[1].yCut), levelCut('footZ', sides[1], sides[1].yFoot)] : [
    { name: 'footA', k: sides[0].jb.k, point: { x: sides[0].jb.x, y: sides[0].yFoot }, line: level(sides[0].jb.x, sides[0].yFoot) },
    { name: 'headA', k: sides[0].jb.k, point: { x: sides[0].jb.x, y: sides[0].yCut }, line: level(sides[0].jb.x, sides[0].yCut) },
    ...keyCuts,
    { name: 'headZ', k: sides[1].jb.k, point: { x: sides[1].jb.x, y: sides[1].yCut }, line: level(sides[1].jb.x, sides[1].yCut) },
    { name: 'footZ', k: sides[1].jb.k, point: { x: sides[1].jb.x, y: sides[1].yFoot }, line: level(sides[1].jb.x, sides[1].yFoot) },
  ];
  const { prims, at } = splitContour(primitives, cuts);
  const N = prims.length, pos = Object.fromEntries(cuts.map((c, i) => [c.name, at[i]]));
  if (new Set(Object.values(pos)).size !== cuts.length || Object.values(pos).some((v) => v < 0)) return null;
  // the cuts in contour order (either way round): footA headA keyA keyZ headZ footZ (all around: each stone's faces between)
  const order = cuts.map((c) => c.name).sort((a, b) => pos[a] - pos[b]);
  const want = cuts.map((c) => c.name);
  const rot = (arr, i) => [...arr.slice(i), ...arr.slice(0, i)];
  const i0 = order.indexOf('footA'), fwd = rot(order, i0), back = [fwd[0], ...fwd.slice(1).reverse()];
  const forward = fwd.join() === want.join();
  if (!forward && back.join() !== want.join()) return null;
  const lineOf = Object.fromEntries(cuts.map((c) => [c.name, c.line]));
  // the run from cut a to cut b, the way that passes no other cut (contour order: its start at a)
  const run = (a, b) => { const [p, q] = forward ? [a, b] : [b, a]; const out = []; for (let k = pos[p]; k !== pos[q]; k = (k + 1) % N) out.push(k); return { idx: out, start: p, end: q }; };
  const layRun = (bands, r, tag, extra = {}) => {
    if (!r.idx.length) return null;
    const keep = new Set(r.idx), gap = prims.map((_, k) => k).filter((k) => !keep.has(k));
    const res = bricksContourBands(prims, bands, { set: layOpts.set, scale: layOpts.scale, bandFit: false, seed: seedFor(seed, 'arch-head', tag),
      openRun: { gap, cutEnds: { start: lineOf[r.start], end: lineOf[r.end] } }, ...extra });
    return res.bricks.filter((b) => b.bandIndex >= nf).map((b) => ({ ...b, id: `arch-${tag}-${b.id}` }));
  };
  // the head's runs: between the springer and the keystone on each side (all around: between each pair of stones' faces)
  const headCuts = want.slice(1, -1), headRuns = [];
  for (let i = 0; i + 1 < headCuts.length; i += 2) headRuns.push([headCuts[i], headCuts[i + 1]]);
  const tagOf = (i) => (allAround ? 10 + i : i + 1), nA = headRuns.findIndex(([, b]) => b === 'keyA') + 1; // the left side's runs
  const headLaid = headRuns.map(([a, b], i) => layRun(stack, run(a, b), tagOf(i)));
  if (headLaid.some((x) => !x)) return null;
  const headA = headLaid.slice(0, nA).flat(), headZ = headLaid.slice(nA).flat();
  // each side's runs (styleVoussoirs counts each side's voussoirs out from the keystone)
  const runIx = headRuns.map((_, i) => i), runSides = [runIx.slice(0, nA), runIx.slice(nA)].map((is) => is.map((i) => `arch-${tagOf(i)}-`));
  // the side course: from one springer's foot round the sill to the other's (open at the bottom edge: two runs, cut on it)
  const sideRun = run('footZ', 'footA'), sidePieces = [];
  // all around (SURROUND_MODES corners): the side band's corners are stones -- the outer row's corner a block of the slot's
  // size x the band (the springer's: its full depth, square), the inner rows cut square on it (one stone, wrap none); the
  // slot's bundle of the springer's pick (the Corners look and relief, or the plain block) -- contour-bands.js opts.quoin
  const cornerQ = mode.corners ? slotQuoinOf(mode.corners, springerPick) : null;
  const sideBands = cornerQ ? sideStack.map((b, i) => (i === nf ? { ...b, cornerStyle: 'block', quoinScale: cornerQ.size } : b)) : sideStack;
  const sideExtra = cornerQ ? { quoin: cornerQ } : {};
  if (layOpts.openBottom) {
    const edge = new Set(bottomEdgeOf(prims));
    const parts = []; let cur = [];
    for (const k of sideRun.idx) { if (edge.has(k)) { if (cur.length) parts.push(cur); cur = []; } else cur.push(k); }
    if (cur.length) parts.push(cur);
    if (parts.length !== 2) return null;
    const edgeCut = (k, atEnd) => { const e = prims[k], l = Math.hypot(e.p1.x - e.p0.x, e.p1.y - e.p0.y) || 1; return { point: atEnd ? e.p1 : e.p0, dirX: (e.p1.x - e.p0.x) / l, dirY: (e.p1.y - e.p0.y) / l }; };
    const before = (k) => (k - 1 + N) % N, after = (k) => (k + 1) % N;
    parts.forEach((idx, j) => {
      const first = idx[0], last = idx[idx.length - 1];
      lineOf[`edge${j}s`] = j === 0 ? lineOf[sideRun.start] : edgeCut(before(first), true);
      lineOf[`edge${j}e`] = j === 1 ? lineOf[sideRun.end] : edgeCut(after(last), false);
      sidePieces.push(...(layRun(sideBands, { idx, start: `edge${j}s`, end: `edge${j}e` }, 3 + j, sideExtra) || []));
    });
  } else sidePieces.push(...(layRun(sideBands, sideRun, 3, sideExtra) || []));
  if (!sidePieces.length) return null;
  // the wall: the side course's opening less the head's band, the springers (and the keystone in it), a joint off each
  const sAt = (Q, p) => Q.nearest(p);
  const cutPt = (sd, d) => ({ x: sd.xo + sd.jb.n * d, y: sd.yCut });
  const oA = sAt(Po, cutPt(sides[0], 0)), oZ = sAt(Po, cutPt(sides[1], 0)), oTop = Po.nearest(tb.topPoint);
  const outerRun = loopSpan(oA, oTop, Po.per) <= loopSpan(oA, oZ, Po.per) ? Po.sub(oA, oZ) : Po.sub(oZ, oA).reverse();
  const iA = sAt(Pi, cutPt(sides[0], sides[0].Dw - J)), iZ = sAt(Pi, cutPt(sides[1], sides[1].Dw - J)), iTop = Pi.nearest(tb.topPoint);
  const innerRun = loopSpan(iA, iTop, Pi.per) <= loopSpan(iA, iZ, Pi.per) ? Pi.sub(iA, iZ) : Pi.sub(iZ, iA).reverse();
  const headBand = [...outerRun, ...innerRun.reverse()];
  const grow = (q) => { const d = dedupePolygon(q, J * STONE_EDGE_MIN_JOINTS); return offsetPathInward(d, J, -inwardSignFor(d)); };
  let opening = sideOpen;
  for (const q of [grow(headBand), ...sides.map((sd) => sd.clear || (allAround ? grownBy(sd.springer, J) : grow(sd.springer)))]) {
    const d = polygonDifference(opening, q).filter((p) => p && p.length >= 3);
    if (!d.length) return null;
    opening = d.reduce((a, p) => (Math.abs(signedArea(p)) > Math.abs(signedArea(a)) ? p : a));
  }
  if (Math.abs(signedArea(opening)) < L * L) return null;
  // the head must stay open under the keystone (a neck the rows close is no arch -- its keystone would fill the neck): from
  // the top point through the rings' mid line, twice as deep and two joints on is the wall (a pointed top's apex included)
  const mTop = P.at(sTop).p, tp = tb.topPoint, mv = Math.hypot(mTop.x - tp.x, mTop.y - tp.y);
  if (!(mv > 0) || mv > depth) return null;
  const under = { x: tp.x + (mTop.x - tp.x) * (2 + (2 * J) / mv), y: tp.y + (mTop.y - tp.y) * (2 + (2 * J) / mv) };
  if (!pointInPolygon(under.x, under.y, full) || !pointInPolygon(under.x, under.y, opening)) return null;
  // all around: the springers and every other stone round the head carry the Corners look (the slot's bundle, cornerQ)
  const aLook = allAround && cornerQ ? quoinLookOf(cornerQ) : null, aRelief = allAround && cornerQ ? cornerQ.relief : null;
  // (all around: every stone round the head -- the springers on the jambs' ends, a corner's stone, a curve end's springer,
  // the merged ones over a short straight -- a cornerStone when it holds a corner)
  const stones = [{ polygon: keystone, part: 'keystone' }, ...(allAround
    ? [...aStones.flatMap((st) => (st.pieces ? st.pieces.map(({ polygon, mitre, corner }) => ({ polygon, part: corner ? 'cornerStone' : 'springer', look: aLook, relief: aRelief, mitre })) : st.halves ? [...st.halves.map((polygon, k) => ({ polygon, part: 'springer', look: aLook, relief: aRelief, mitre: k ? 'curve' : 'straight' })), ...(st.far ? [{ polygon: st.far, part: 'springer', look: aLook, relief: aRelief }] : [])]
        : [{ polygon: st.polygon, part: st.corner ? 'cornerStone' : 'springer', look: aLook, relief: aRelief }])),
      ...sStones.flatMap((polygon) => (sHalves.get(polygon) ? [...sHalves.get(polygon).map((q, k) => ({ polygon: q, part: 'springer', look: aLook, relief: aRelief, mitre: k ? 'curve' : 'straight' })), ...(sFar.get(polygon) ? [{ polygon: sFar.get(polygon), part: 'springer', look: aLook, relief: aRelief }] : [])]
        : [{ polygon, part: 'springer', look: aLook, relief: aRelief }]))]
    : sides.map((sd) => ({ polygon: sd.springer, part: 'springer', look: sd.springerLook, relief: sd.springerRelief })))];
  // (a safety net: a run's inner rows can reach past its cut where the curve's inner edge folds -- a convex curve tighter
  // than the band: MEASURED T2 9x12 1 in, a ring 0.002 sq in into the springer -- so the runs are cleared off every stone)
  // (grownBy: a tight curve's springer is a wedge -- its normals meet -- and a mitred grow throws its tip out: MEASURED T2
  // 9x12 1 in, a band brick cut 0.26 in off the stone)
  const holes = allAround ? [...aStones.map((st) => st.polygon), ...sStones].map((q) => grownBy(q, J)) : [];
  // every piece the clearing cut is kept, however small (the full arch's rule: the floor rule dropping one left a hole
  // beside the stone -- MEASURED T2 9x12 1 in, up to 0.2 sq in bare next to a corner stone or springer)
  const cutIds = new Set();
  const clearOff = (list) => (holes.length ? list.flatMap((b) => {
    let parts = [b.polygon];
    for (const h of holes) parts = parts.flatMap((q) => { const d = polygonDifference(q, h); return d.holeIgnored ? [q] : d; });
    parts = parts.filter((q) => q.length >= 3);
    if (parts.length === 1 && parts[0] === b.polygon) return [b];
    const cutFrom = b.quoinPart ? Math.abs(signedArea(b.polygon)) : undefined; // (a Corners-pick stone's pieces: absorbFragments, below)
    return parts.map((polygon, k) => { cutIds.add(`${b.id}~${k}`); return { ...b, id: `${b.id}~${k}`, polygon, ...(cutFrom ? { cutFrom } : {}) }; });
  }) : list);
  // a run's end piece a cut left under the run floor (MIN_PIECE_FRACTION of its row's own piece: a keystone face landing
  // just past a corner of the contour) is not laid -- it reads as a slightly wider joint beside the stone, the floor rule.
  // The row's piece: its pitch x its LAID depth (the row less a joint), so a planned closer (piece-plan.js: at least
  // MIN_CLOSER_FRACTION of the pitch) always stays -- MEASURED: on the nominal depth a 0.254-pitch closer under the
  // springer (T12 7x9 1.25 in) fell under it and left a hole (the gap sweep, 0.25 of a face)
  const faceOfPart = { hood: L * (spec.hoodDepthH * H - J), ring: H * (spec.ringDepthL * L - J), side: L * (sideRows[sideRows.length - 1].widthIn - J) };
  const nearStone = (q) => stones0.some((st) => polygonIntersection(q, grow(grow(st))).length >= 3);
  const stones0 = stones.map((st) => st.polygon);
  const floorKeep = (part) => (b) => Math.abs(signedArea(b.polygon)) >= MIN_PIECE_FRACTION * faceOfPart[part] || !nearStone(b.polygon);
  // a declared row's piece: its own pitch (soldier / header: H, stretcher: L; x its tileFactor) x its laid depth
  const faceOfRow = (r) => (r.pattern === 'stretcher' ? L : H) * (r.tileFactor || 1) * (r.widthIn - J);
  const keepHead = rung.rows
    ? (b) => Math.abs(signedArea(b.polygon)) >= MIN_PIECE_FRACTION * faceOfRow(rows[b.bandIndex - nf]) || !nearStone(b.polygon)
    : (b) => floorKeep(rung.hood && b.bandIndex === nf ? 'hood' : 'ring')(b);
  let headPieces = clearOff([...headA, ...headZ]).filter((b) => cutIds.has(b.id) || keepHead(b));
  sidePieces.splice(0, sidePieces.length, ...clearOff(sidePieces).filter((b) => cutIds.has(b.id) || floorKeep('side')(b)));
  // (curve-end-wider: the fan beside a curve stone that ends at its tight arc's end -- even pieces over the gentle arc)
  if (allAround) for (const st of aStones) {
    const jt = st.halves && st.parts.length === 1 && st.parts[0].jt, m = jt && curveEndMitreOf(layOpts.curveEndStones, jt, Po, archOuter, openingEdge, depth), fan = m && m.E && fanStretchOf(m, jt, Po);
    if (!fan) continue;
    const sp = stones.map((x) => x.polygon), o = { Po, outer: archOuter, inner: openingEdge, depth, J };
    headPieces = relayFanStretch(headPieces, sp, fan, { ...o, others: sidePieces.map((b) => b.polygon) });
    sidePieces.splice(0, sidePieces.length, ...relayFanStretch(sidePieces, sp, fan, { ...o, others: headPieces.map((b) => b.polygon) }));
  }
  // all around (absorbUnder): a bit under that share of its row's piece beside a stone is the stone's (no orphan brick bits)
  if (allAround && mode.absorbUnder) {
    // (its row's piece: the nominal one or the row's median as laid, the larger)
    const rowFace = (b) => (rung.rows ? faceOfRow(rows[b.bandIndex - nf]) : faceOfPart[rung.hood && b.bandIndex === nf ? 'hood' : 'ring']);
    const medH = rowMedians(headPieces), medS = rowMedians(sidePieces.filter((b) => !b.quoinPart));
    // (curve-end-wider, the band rule: each join kept a joint off the other list's pieces too -- curveEndJoinClear)
    const jc = curveEndJoinClear(layOpts.curveEndStones);
    const sw = curveEndSliverW(layOpts.curveEndStones, H); // (curve-end-wider: a sliver is absorbed too)
    headPieces = absorbFragments(headPieces, stones, (b) => mode.absorbUnder * Math.max(rowFace(b), medH.get(b.bandIndex) || 0), J, jc ? sidePieces.map((b) => b.polygon) : null, sw);
    // (curve-end-wider: a Corners-pick stone the springers cut to under absorbUnder of itself -- template_11, a tight curve
    // end's springer over the corner stone below it, leaving a 0.09 and a 0.54 sq in strip of a 2.3 stone -- is taken into
    // the springer, as any fragment; a whole one never is)
    sidePieces.splice(0, sidePieces.length, ...absorbFragments(sidePieces, stones, (b) => (b.quoinPart ? (b.cutFrom && curveEndMitres(layOpts.curveEndStones) ? mode.absorbUnder * b.cutFrom : 0) : mode.absorbUnder * Math.max(faceOfPart.side, medS.get(b.bandIndex) || 0)), J, jc ? headPieces.map((b) => b.polygon) : null, sw).map(({ cutFrom, ...b }) => b));
  }
  // all around: the side course follows what fits where a tight concave curve folds its full-depth band (template_1's
  // waist, 7x9: the inner rows' pieces lapping each other, up to 0.04 sq in) -- each lapped piece trimmed a joint off the
  // one it laps (a lay with no fold is untouched)
  if (allAround) sidePieces.splice(0, sidePieces.length, ...unfoldPieces(sidePieces, J));
  if (rung.rows) {
    // each piece's part is its row's declared role, the rows in order outer -> inner (stable within a row)
    headPieces = headPieces.map((b, i) => ({ b, i })).sort((u, v) => u.b.bandIndex - v.b.bandIndex || u.i - v.i).map(({ b }) => ({ ...b, part: roles[b.bandIndex - nf] }));
    const along = (b) => { const sv = P.nearest(centroidOf(b.polygon)); return Math.min(loopSpan(sTop, sv, P.per), loopSpan(sv, sTop, P.per)); };
    if (spec.voussoirs) headPieces = styleVoussoirs(spec.voussoirs, headPieces, along, { plan, fb, rowsDepth, J, seed, runSides });
  }
  // never colliding pieces: a stone in a run (a face its inner rows cannot reach square), the two runs meeting in a neck
  if (anyOverlap([...stones.map((x) => x.polygon), ...headPieces.map((b) => b.polygon), ...sidePieces.map((b) => b.polygon)])) return null;
  const stone = scaledSet(brickSetById(spec.stoneSetId), 1);
  const jitter = (id) => (s.heightJitterIn ? (mulberry32(seedFor(seed, 'arch-jitter', id))() * 2 - 1) * s.heightJitterIn : 0);
  const pieces = [
    ...(rung.rows ? headPieces : [
      ...headPieces.filter((b) => rung.hood && b.bandIndex === nf).map((b) => ({ ...b, part: 'hood' })),
      ...headPieces.filter((b) => !(rung.hood && b.bandIndex === nf)).map((b) => ({ ...b, part: 'ring' }))]),
    // all around: a side corner stone (contour-bands.js quoinPart) is stone, as the springers are (spec.stoneSetId)
    ...sidePieces.map((b, k) => (b.quoinPart ? { ...b, ...pickSample(stone, seed, 'arch-corner', k), pieceId: 'arch', setId: spec.stoneSetId, part: 'cornerStone' } : { ...b, part: 'side' })),
    ...stones.map((st, id) => {
      const { sampleId, flip } = pickSample(stone, seed, 'arch-stone', id);
      return { id: `arch-stone-${id}`, polygon: st.polygon, pieceId: 'arch', sampleId, flip, part: st.part, setId: spec.stoneSetId,
        ...(st.part === 'keystone' ? { relief: spec.keystoneRelief } : {}),
        // a springer carrying a Corners pick's look / relief (quoin-types.js quoinBlock); the plain springer as before
        ...(st.look ? { quoinLook: st.look } : {}), ...(st.relief && st.relief !== 'flush' ? { relief: st.relief } : {}), ...(st.mitre ? { mitreStone: st.mitre } : {}),
        heightOffset: jitter(id) + (st.part === 'keystone' ? RELIEF_LEVELS[spec.keystoneRelief] || 0 : st.relief && st.relief !== 'flush' ? RELIEF_LEVELS[st.relief] || 0 : 0) };
    }),
  ];
  return { pieces, region: [{ outer: archOuter, holes: [opening] }], opening };
}

/** Pure: the pieces with every one that laps an earlier one (over OVERLAP_SQIN) cut a joint off it -- its biggest part
 *  left (none: dropped). Unlapped pieces are returned as they were. */
function unfoldPieces(pieces, J) {
  const out = pieces.slice(), box = (q) => q.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), y0: Math.min(a.y0, p.y), x1: Math.max(a.x1, p.x), y1: Math.max(a.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  for (let j = 1; j < out.length; j++) {
    for (let i = 0; i < j && out[j]; i++) {
      if (!out[i]) continue;
      const a = box(out[i].polygon), b = box(out[j].polygon);
      if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      const x = polygonIntersection(out[i].polygon, out[j].polygon);
      if (x.length < 3 || Math.abs(signedArea(x)) <= OVERLAP_SQIN) continue;
      const q = biggestOf(polygonDifference(out[j].polygon, grownBy(out[i].polygon, J)));
      out[j] = q && Math.abs(signedArea(q)) > OVERLAP_SQIN ? { ...out[j], polygon: q } : null;
    }
  }
  return out.filter(Boolean);
}
/** Pure: each row's (bandIndex's) median piece area -- its whole brick as laid (a curve's outer row lays wider than nominal). */
function rowMedians(pieces) {
  const by = new Map();
  for (const b of pieces) { if (!by.has(b.bandIndex)) by.set(b.bandIndex, []); by.get(b.bandIndex).push(Math.abs(signedArea(b.polygon))); }
  return new Map([...by].map(([k, v]) => [k, v.sort((x, y) => x - y)[v.length >> 1]]));
}
/** The pieces with each one under `floor` (sq in; or floor(piece)) -- a bit a cut left -- taken into its row's whole
 *  neighbour across the joint (that brick a little longer: the stones keep their size), or with none, into the nearest
 *  stone within two joints (the stones' polygons replaced in place); a bit with neither stays. Each is joined by the hull of
 *  the bit and the points of the other nearest it (the joint between filled). SURROUND_MODES absorbUnder: no orphan bits. */
function absorbFragments(pieces, stones, floor, J, clear = null, sliverW = 0) {
  const ring = (q) => [...q, q[0]], floorOf = typeof floor === 'function' ? floor : () => floor;
  // (`sliverW`, curve-end-wider -- CURVE_END_STONE_RULES absorbSlivers: a piece with no room anywhere for a disc that wide --
  // Fred's short grain -- is a bit too, whatever its area: MEASURED the sweep, ring slivers beside the stones)
  // (a row thinner than that by design -- the Banded arch's band course, MEASURED 0.10 in on template_1 at 1 in bricks, claude
  // 13's hood 0.063 -- keeps its whole pieces: there a piece is a sliver when it has no room for 0.6 x the row's own thickness
  // (its largest piece read as a rectangle from its area and perimeter), or no room for the disc and under half that piece)
  const rowW = new Map();
  if (sliverW > 0) for (const b of pieces) { const a = Math.abs(signedArea(b.polygon)), t = rowW.get(b.bandIndex); if (!t || a > t.a) rowW.set(b.bandIndex, { a, q: b.polygon }); }
  for (const [k, { a, q }] of rowW) { const hp = q.reduce((m, p, i) => m + Math.hypot(q[(i + 1) % q.length].x - p.x, q[(i + 1) % q.length].y - p.y), 0) / 2; rowW.set(k, { a, w: Math.min(sliverW, 0.6 * (hp - Math.sqrt(Math.max(0, hp * hp - 4 * a))) / 2) }); }
  const sliverOf = (b) => { const r = rowW.get(b.bandIndex); return !discFits(b.polygon, r.w) || (r.w < sliverW && Math.abs(signedArea(b.polygon)) < 0.5 * r.a && !discFits(b.polygon, sliverW)); };
  // (and a piece a cut left under half its row's whole brick with a narrow end -- a wedge over NEEDLE_END x the short grain long
  // past the last place the disc fits: MEASURED the sweep, template_8's head, ring pieces of 0.06 - 0.1 sq in beside the stones,
  // 1.5 - 3.2 x -- is a bit too: Fred's rule, no needle under the short grain)
  const needleOf = (b) => { const r = rowW.get(b.bandIndex), a = Math.abs(signedArea(b.polygon)); return a < 0.5 * r.a && narrowEndOf(b.polygon, sliverW) > NEEDLE_END; };
  const list = pieces.slice(), small = (b) => Math.abs(signedArea(b.polygon)) < floorOf(b) || (sliverW > 0 && !b.quoinPart && (sliverOf(b) || needleOf(b)));
  // `clear` (curve-end-wider, CURVE_END_STONE_RULES joinClear: the other list's polygons; null = as before): a join kept a
  // joint off every other piece and stone -- what it laps is cut off it (the lapped one grown a joint), the largest part
  // kept; a join that still laps one is not made (the bit stays)
  const lapOf = (q, o) => { const x = polygonIntersection(q, o); return x.length >= 3 ? Math.abs(signedArea(x)) : 0; };
  const clearOf = (u, keep, bit) => {
    if (!clear || !u) return u;
    const others = [...list.filter((n) => n && n.polygon !== keep && n.polygon !== bit).map((n) => n.polygon), ...stones.map((st) => st.polygon).filter((q) => q !== keep), ...clear];
    let q = u;
    for (const o of others) {
      if (lapOf(q, o) <= OVERLAP_SQIN) continue;
      const d = polygonDifference(q, grownBy(o, J)), parts = d.holeIgnored ? [] : d.filter((p) => p && p.length >= 3);
      if (!parts.length) return null;
      q = parts.reduce((m, p) => (Math.abs(signedArea(p)) > Math.abs(signedArea(m)) ? p : m));
    }
    return others.some((o) => lapOf(q, o) > OVERLAP_SQIN) ? null : q;
  };
  const joined = (q, bit) => { const c = ring(q), u = unionOf([q, hullOf([...bit, ...bit.map((p) => nearestOnChain(p, c).q)])]); return clearOf(u && u.length >= 3 ? u : null, q, bit); };
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (!small(b)) continue;
    const ni = b.quoinPart ? -1 : list.findIndex((n, j) => n && j !== i && n.bandIndex === b.bandIndex && !small(n) && neighbours(b.polygon, n.polygon, J)); // (a stone's bit: a stone's, never a brick's)
    const u = ni >= 0 ? joined(list[ni].polygon, b.polygon) : null;
    if (u) { list[ni] = { ...list[ni], polygon: u }; list[i] = null; continue; }
    let best = null, bd = Infinity;
    for (const st of stones) {
      const c = ring(st.polygon), d = Math.min(...b.polygon.map((p) => nearestOnChain(p, c).d));
      if (d < bd) { bd = d; best = st; }
    }
    const v = best && bd <= 2 * J ? joined(best.polygon, b.polygon) : null;
    if (v) { best.polygon = v; list[i] = null; }
  }
  return list.filter(Boolean);
}
/** Pure: a polygon's vertex centroid. */
const centroidOf = (q) => q.reduce((a, p) => ({ x: a.x + p.x / q.length, y: a.y + p.y / q.length }), { x: 0, y: 0 });

/**
 * The head's 'ring' pieces restyled by `v` (ARCH_SPECS voussoirs), counted out from the keystone along each run (k = 0 the
 * piece next to it; `along` = a piece's distance from the top centre along the mid line). New objects; the rest as they were.
 *   alternate -- odd k are STONE voussoirs (set v.setId, relief v.relief): stone, brick, stone... with the stone keystone
 *   longShort -- odd k are LONG (the whole ring, relief v.longRelief); even k are SHORT: the ring cut v.stepFrac of its depth
 *                from the outer edge, a joint between -- the short voussoir below, a flush STEP block above. A cut that
 *                would leave the short part under MIN_PIECE_FRACTION of the piece, or a step under half that, is not made
 *                (the piece stays whole, short).
 */
function styleVoussoirs(v, pieces, along, { plan, fb, rowsDepth, J, seed, runSides = [['arch-1-'], ['arch-2-']] }) {
  const out = pieces.filter((b) => b.part !== 'ring');
  let stepIn = null, stepEdge = null;
  if (v.style === 'longShort') {
    stepIn = plan([...fb, row('soldier', v.stepFrac * rowsDepth)]);
    if (!stepIn || stepIn.length < 3) return pieces;
    stepEdge = offsetPathInward(stepIn, J, -inwardSignFor(stepIn));
  }
  const stone = v.setId != null ? scaledSet(brickSetById(v.setId), 1) : null;
  const relieved = (b, relief, part) => ({ ...b, relief, heightOffset: (b.heightOffset || 0) + (RELIEF_LEVELS[relief] || 0), part });
  for (const runs of runSides) {
    const ring = chainFromKeystone(pieces.filter((b) => b.part === 'ring' && runs.some((run) => b.id.startsWith(run))), along, J);
    ring.forEach((b, k) => {
      const odd = k % 2 === 1;
      if (v.style === 'alternate') {
        if (!odd) { out.push(b); return; }
        const { sampleId, flip } = pickSample(stone, seed, 'arch-vstone', b.id);
        out.push({ ...relieved(b, v.relief, 'voussoirStone'), pieceId: 'arch', sampleId, flip, setId: v.setId });
        return;
      }
      if (odd) { out.push(relieved(b, v.longRelief, 'voussoirLong')); return; }
      const a0 = Math.abs(signedArea(b.polygon));
      const shortQ = polygonIntersection(b.polygon, stepIn);
      const steps = polygonDifference(b.polygon, stepEdge).filter((q) => q.length >= 3 && Math.abs(signedArea(q)) > OVERLAP_SQIN);
      if (shortQ.length < 3 || Math.abs(signedArea(shortQ)) < MIN_PIECE_FRACTION * a0 || !steps.length || steps.some((q) => Math.abs(signedArea(q)) < MIN_PIECE_FRACTION * a0 * 0.5)) {
        out.push({ ...b, part: 'voussoirShort' });
        return;
      }
      out.push({ ...b, id: `${b.id}~s`, polygon: shortQ, part: 'voussoirShort' });
      steps.forEach((q, j) => out.push({ ...b, id: `${b.id}~t${j}`, polygon: q, part: 'step' }));
    });
  }
  return out;
}

/** Pure: two pieces of one row are NEIGHBOURS when they face each other across a joint -- at least two vertices of one
 *  within 1.5 joints of the other's outline. */
function neighbours(p, q, J) {
  const segD = (v, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.y - a.y) * dy) / l2)); return Math.hypot(a.x + dx * t - v.x, a.y + dy * t - v.y); };
  const near = (v, Q) => Q.some((a, i) => segD(v, a, Q[(i + 1) % Q.length]) < 1.5 * J);
  return p.filter((v) => near(v, q)).length >= 2 || q.filter((v) => near(v, p)).length >= 2;
}
/** Pure: a run's pieces of one row in LAYING order out from the keystone: the nearest to it first (`along`: the distance
 *  from the top centre along the mid line), then each time the next neighbour (the nearest along of the pieces facing the
 *  last one across a joint; none: the nearest along left) -- so a mitred corner's pieces count one after the other, as laid. */
function chainFromKeystone(pieces, along, J) {
  const rows = new Map();
  for (const b of pieces) { if (!rows.has(b.bandIndex)) rows.set(b.bandIndex, []); rows.get(b.bandIndex).push(b); }
  const out = [];
  for (const row of rows.values()) {
    const left = row.map((b) => ({ b, d: along(b) })).sort((x, y) => x.d - y.d), seq = [];
    while (left.length) {
      const last = seq[seq.length - 1];
      let k = last ? left.findIndex((x) => neighbours(last.polygon, x.b.polygon, J)) : 0;
      if (k < 0) k = 0;
      seq.push(left.splice(k, 1)[0].b);
    }
    out.push(...seq);
  }
  return out;
}

/** Pure: a piece's NARROW END -- its two longest edges (the joints either side of a voussoir): how close they come (w),
 *  the angle between them (ang, deg) and where they come closest (pt). */
function narrowEnd(poly, J) {
  const q = dedupePolygon(poly, J * 0.5), n = q.length;
  if (n < 3) return { w: Infinity, ang: 90, pt: null };
  const proj = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return { x: a.x + dx * t, y: a.y + dy * t }; };
  const [e1, e2] = q.map((a, k) => ({ a, b: q[(k + 1) % n] })).map((e) => ({ ...e, len: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) })).sort((u, v) => v.len - u.len);
  let w = Infinity, pt = null;
  for (const [p, e] of [[e1.a, e2], [e1.b, e2], [e2.a, e1], [e2.b, e1]]) {
    const f = proj(p, e.a, e.b), d = Math.hypot(f.x - p.x, f.y - p.y);
    if (d < w) { w = d; pt = { x: (p.x + f.x) / 2, y: (p.y + f.y) / 2 }; }
  }
  let d = Math.abs(Math.atan2(e1.b.y - e1.a.y, e1.b.x - e1.a.x) - Math.atan2(e2.b.y - e2.a.y, e2.b.x - e2.a.x)) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return { w, ang: (d * 180) / Math.PI, pt };
}

/** Pure: the FANS run to one point (CORNER_FAN_RULES): ring voussoirs whose joints meet (narrow end under pointIn), each
 *  minTipDeg .. maxTipDeg, grouped while within apexIn of the group's mean point; two or more make a fan. */
function pointFans(pieces, rule, J) {
  const fans = [];
  for (const b of pieces) {
    if (b.part !== 'ring') continue;
    const e = narrowEnd(b.polygon, J);
    if (!e.pt || e.w > rule.pointIn || e.ang < rule.minTipDeg || e.ang >= rule.maxTipDeg) continue;
    const f = fans.find((g) => Math.hypot(g.O.x - e.pt.x, g.O.y - e.pt.y) <= rule.apexIn);
    if (!f) { fans.push({ O: { ...e.pt }, m: [{ b, e }] }); continue; }
    f.m.push({ b, e });
    f.O = { x: f.m.reduce((a, r) => a + r.e.pt.x, 0) / f.m.length, y: f.m.reduce((a, r) => a + r.e.pt.y, 0) / f.m.length };
  }
  return fans.filter((f) => f.m.length >= 2);
}
/** Pure: the lay with each fan's wall corner rounded (roundOneCorner); the opening (the wall's region) and the region's hole follow. */
function roundFanCorners(res, fans, rule, J) {
  let pieces = res.pieces, opening = res.opening;
  for (const f of fans) {
    const out = roundOneCorner(pieces, opening, res.region[0].outer, f, rule, J);
    if (out) ({ pieces, opening } = out);
  }
  if (opening === res.opening) return res;
  return { ...res, pieces, opening, region: res.region.map((g) => ({ ...g, holes: g.holes.map((h) => (h === res.opening ? opening : h)) })) };
}
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const plus = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });
const unit = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
/** Pure: the nearest point of a polyline (open) to p, its distance and segment index. */
function nearestOnChain(p, c) {
  let best = { d: Infinity, q: c[0], i: 0 };
  for (let i = 0; i + 1 < c.length; i++) {
    const a = c[i], b = c[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)), q = { x: a.x + dx * t, y: a.y + dy * t }, d = dist2(p, q);
    if (d < best.d) best = { d, q, i };
  }
  return best;
}
const discOf = (O, r, n = 192) => Array.from({ length: n }, (_, k) => ({ x: O.x + r * Math.cos((2 * Math.PI * k) / n), y: O.y + r * Math.sin((2 * Math.PI * k) / n) }));
const stripOf = (A, B, hw) => { const u = unit({ x: B.x - A.x, y: B.y - A.y }), nx = -u.y * hw, ny = u.x * hw; return [{ x: A.x + nx, y: A.y + ny }, { x: B.x + nx, y: B.y + ny }, { x: B.x - nx, y: B.y - ny }, { x: A.x - nx, y: A.y - ny }]; };
/** Pure: the union of polygons that meet along shared edges (a piece's part outside the re-cut disc and its parts inside):
 *  their hull less whatever of it lies in none of them; the biggest piece of it. */
function unionOf(polys) {
  const hull = hullOf(polys.flat());
  let rest = [hull];
  for (const q of polys) rest = rest.flatMap((x) => polygonDifference(x, q)).filter((x) => x.length >= 3);
  let out = [hull];
  for (const x of rest) if (Math.abs(signedArea(x)) > 1e-7) out = out.flatMap((y) => polygonDifference(y, x)).filter((y) => y.length >= 3);
  return biggestOf(out);
}
/** Pure: q grown outward by d (its edges under half a joint merged first, so none flips past itself): mitred, except a
 *  sharp outer corner (over 60 deg of turn), which is bevelled -- a mitre there would run out to a spike up to 5 d long and
 *  cut into whatever lies beyond the tip. */
function grownBy(q, d) {
  const e = dedupePolygon(q, d * STONE_EDGE_MIN_JOINTS), n = e.length, sin = inwardSignFor(e), out = [];
  for (let i = 0; i < n; i++) {
    const a = e[(i + n - 1) % n], p = e[i], c = e[(i + 1) % n];
    const t1 = unit({ x: p.x - a.x, y: p.y - a.y }), t2 = unit({ x: c.x - p.x, y: c.y - p.y });
    const n1 = { x: t1.y * sin, y: -t1.x * sin }, n2 = { x: t2.y * sin, y: -t2.x * sin }; // outward: against the left normal's inward sign
    const b = unit({ x: n1.x + n2.x, y: n1.y + n2.y }), convex = (t1.x * t2.y - t1.y * t2.x) * sin > 0;
    if (convex && n1.x * n2.x + n1.y * n2.y < 0.5) out.push(plus(p, n1, d), plus(p, b, d), plus(p, n2, d));
    else out.push(plus(p, b, d / Math.max(0.2, b.x * n1.x + b.y * n1.y)));
  }
  return out;
}
/** Pure: q without the hairline spikes a cut leaves: a vertex closer than 0.001 in to the last, or a tip sharper than 20 deg
 *  whose two edges are both shorter than 1.5 joints (a sliver where two joints cross, not a voussoir's end). */
function unspiked(q, J) {
  let p = dedupePolygon(q, 1e-3);
  for (let again = true; again && p.length > 3;) {
    again = false;
    for (let i = 0; i < p.length && p.length > 3; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], la = dist2(a, b), lc = dist2(b, c);
      const cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / ((la * lc) || 1);
      if (cos > Math.cos((20 * Math.PI) / 180) && Math.max(la, lc) < 1.5 * J) { p = p.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return p;
}
/** Pure: how close two polygons come -- 0 when a vertex of one lies inside the other, else the least vertex-to-edge distance. */
function gapOf(a, b) {
  if (a.some((v) => pointInPolygon(v.x, v.y, b)) || b.some((v) => pointInPolygon(v.x, v.y, a))) return 0;
  const toEdges = (v, q) => Math.min(...q.map((p, k) => nearestOnChain(v, [p, q[(k + 1) % q.length]]).d));
  return Math.min(...a.map((v) => toEdges(v, b)), ...b.map((v) => toEdges(v, a)));
}
const biggestOf = (qs) => qs.filter((q) => q.length >= 3).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0] || null;

/**
 * Pure: one fan's corner rounded (CORNER_FAN_RULES step 2). O = the opening's vertex at the fan; its two edges, followed as
 * laid (chains A, B), take a circle of radius r tangent to both (centre C: as far from each chain as r, solved on the chains,
 * so a curved edge is met where it really runs). The opening loses the corner beyond the arc; near O (the disc whose rim the
 * joints were found on, short of the extrados and the stones) the ring is re-cut to a joint off the arc: joints that met at O
 * aim at C from where they cross the rim, the course joints beside them run on straight, each a full joint wide. r: the smallest (roundStepIn steps) whose narrowest end is at least minEndIn. Null:
 * no corner there, or no radius fits.
 */
function roundOneCorner(pieces, opening, archOuter, f, rule, J) {
  const n = opening.length;
  let oi = 0;
  opening.forEach((v, i) => { if (dist2(v, f.O) < dist2(opening[oi], f.O)) oi = i; });
  const O = opening[oi];
  if (dist2(O, f.O) > 4 * rule.apexIn) return null;
  const chain = (dir) => { const c = [O]; let len = 0; for (let k = 1; k < n / 2 && len < 2; k++) { const v = opening[(((oi + dir * k) % n) + n) % n]; len += dist2(v, c[c.length - 1]); c.push(v); } return c; };
  const A = chain(1), B = chain(-1);
  const dirAt = (c) => { let len = 0; for (let i = 1; i < c.length; i++) { len += dist2(c[i], c[i - 1]); if (len >= 0.08) return unit({ x: c[i].x - O.x, y: c[i].y - O.y }); } return unit({ x: c[c.length - 1].x - O.x, y: c[c.length - 1].y - O.y }); };
  const u0 = dirAt(A), u1 = dirAt(B), alpha = Math.acos(Math.max(-1, Math.min(1, u0.x * u1.x + u0.y * u1.y)));
  if (alpha > Math.PI - 0.05 || alpha < 0.05) return null;
  const ub = unit({ x: u0.x + u1.x, y: u0.y + u1.y });
  const probe = plus(O, ub, 0.01);
  if (!pointInPolygon(probe.x, probe.y, opening)) return null; // a reflex corner of the wall: nothing to round
  const members = new Set(f.m.map((r) => r.b.id));
  const ring = pieces.filter((b) => b.part === 'ring');
  const ext = Math.min(...ring.filter((b) => members.has(b.id)).map((b) => Math.max(...b.polygon.map((v) => dist2(v, O)))));
  const others = pieces.filter((b) => b.part !== 'ring');
  const stoneGap = others.filter((b) => b.polygon.some((v) => dist2(v, O) < 2 * ext)).map((b) => offsetPathInward(b.polygon, J, -inwardSignFor(b.polygon)));
  const Rz = 0.9 * ext; // the stones near it are kept out of the re-cut (below), a joint off
  if (!(Rz > 4 * J)) return null;
  // the joints crossing the circle 0.97 Rz round O: each short uncovered run of it (the wall's corner is the long one)
  const nearPieces = pieces.filter((b) => b.polygon.some((v) => dist2(v, O) < Rz + 1));
  const pieceAt = (p) => nearPieces.find((b) => pointInPolygon(p.x, p.y, b.polygon));
  const Rs = 0.97 * Rz, N = 1440, at = (k) => plus(O, { x: Math.cos((2 * Math.PI * k) / N), y: Math.sin((2 * Math.PI * k) / N) }, Rs);
  const cov = Array.from({ length: N }, (_, k) => !!pieceAt(at(k)));
  const k0 = cov.indexOf(true);
  if (k0 < 0) return null;
  const runs = [];
  for (let i = 0; i < N; i++) { const k = (k0 + i) % N; if (!cov[k]) { const last = runs[runs.length - 1]; if (last && last.end === i - 1) last.end = i; else runs.push({ start: i, end: i }); } }
  const joints = [];
  for (const r of runs) {
    if ((r.end - r.start + 1) / N > 1 / 8) continue;
    // the run's two ends found exactly (halving between the last sample on a piece and the first off it), G halfway
    const onRim = (a) => plus(O, { x: Math.cos(a), y: Math.sin(a) }, Rs), step2 = (2 * Math.PI) / N;
    const edgeAt = (aIn, aOut) => { for (let it = 0; it < 24; it++) { const m = (aIn + aOut) / 2; if (pieceAt(onRim(m))) aIn = m; else aOut = m; } return (aIn + aOut) / 2; };
    const a0 = edgeAt(step2 * (k0 + r.start - 1), step2 * (k0 + r.start)), a1 = edgeAt(step2 * (k0 + r.end + 1), step2 * (k0 + r.end));
    const ang = (a0 + a1) / 2, G = onRim(ang), dA = (1.5 * J) / Rs;
    const pa = pieceAt(plus(O, { x: Math.cos(ang - dA), y: Math.sin(ang - dA) }, Rs)), pb = pieceAt(plus(O, { x: Math.cos(ang + dA), y: Math.sin(ang + dA) }, Rs));
    if (!pa || !pb) continue;
    const viaO = members.has(pa.id) || members.has(pb.id); // a joint of the fan (its side pieces' too) met at the point
    const e = pa.polygon.map((v, i) => [v, pa.polygon[(i + 1) % pa.polygon.length]]).reduce((m, s2) => { const d = nearestOnChain(G, s2).d; return d < m.d ? { d, s: s2 } : m; }, { d: Infinity, s: null }).s;
    joints.push({ G, viaO, dir: unit({ x: e[1].x - e[0].x, y: e[1].y - e[0].y }) });
  }
  // the circle tangent to both chains, radius r: its centre solved on the chains (Newton)
  const solveC = (r) => {
    let c = plus(O, ub, r / Math.sin(alpha / 2));
    const F = (p) => [nearestOnChain(p, A).d - r, nearestOnChain(p, B).d - r];
    for (let it = 0; it < 40; it++) {
      const f0 = F(c);
      if (Math.abs(f0[0]) + Math.abs(f0[1]) < 1e-9) break;
      const h = 1e-6, fx = F({ x: c.x + h, y: c.y }), fy = F({ x: c.x, y: c.y + h });
      const a = (fx[0] - f0[0]) / h, b = (fy[0] - f0[0]) / h, cc = (fx[1] - f0[1]) / h, dd = (fy[1] - f0[1]) / h, det = a * dd - b * cc;
      if (Math.abs(det) < 1e-12) return null;
      c = { x: c.x - (dd * f0[0] - b * f0[1]) / det, y: c.y - (-cc * f0[0] + a * f0[1]) / det };
    }
    const tA = nearestOnChain(c, A), tB = nearestOnChain(c, B);
    if (Math.abs(tA.d - r) > 1e-6 || Math.abs(tB.d - r) > 1e-6 || !pointInPolygon(c.x, c.y, opening)) return null;
    // the circle must fit the opening (no other edge within r) and touch both edges inside the re-cut disc
    const whole = nearestOnChain(c, [...opening, opening[0]]).d;
    if (whole < r - 1e-6 || dist2(tA.q, O) > 0.95 * Rz || dist2(tB.q, O) > 0.95 * Rz) return null;
    return { C: c, tA, tB };
  };
  // the corner rounded at radius r: the opening and the pieces (null: no circle of radius r fits the corner)
  const build = (r) => {
    const sol = solveC(r);
    if (!sol) return null;
    const { C, tA, tB } = sol;
    // a course joint meeting the wall edge inside the corner cut away (O .. the tangent point) aims at C too
    const cutSpan = (c, t) => { const segs2 = []; for (let i = 0; i < t.i; i++) segs2.push([c[i], c[i + 1]]); segs2.push([c[t.i], t.q]); return segs2; };
    const meets = (j, seg) => { const [p, q] = seg, ex = q.x - p.x, ey = q.y - p.y, den = j.dir.x * ey - j.dir.y * ex; if (Math.abs(den) < 1e-12) return false;
      const t = ((p.x - j.G.x) * ey - (p.y - j.G.y) * ex) / den, u = ((p.x - j.G.x) * j.dir.y - (p.y - j.G.y) * j.dir.x) / den; return u >= -1e-9 && u <= 1 + 1e-9 && Math.abs(t) < 3; };
    const cornerSegs = [...cutSpan(A, tA), ...cutSpan(B, tB)];
    const aimed = (j) => j.viaO || cornerSegs.some((sg) => meets(j, sg));
    // the rounded opening: chain A from T_A on, round the polygon to chain B up to T_B, the arc back to T_A
    const ia = tA.i, ib = tB.i, arc = [];
    let a1 = Math.atan2(tB.q.y - C.y, tB.q.x - C.x), a2 = Math.atan2(tA.q.y - C.y, tA.q.x - C.x), dl = a2 - a1;
    while (dl > Math.PI) dl -= 2 * Math.PI;
    while (dl < -Math.PI) dl += 2 * Math.PI;
    const mid = plus(C, { x: Math.cos(a1 + dl / 2), y: Math.sin(a1 + dl / 2) }, r);
    if (dist2(mid, O) > dist2(C, O)) dl = dl > 0 ? dl - 2 * Math.PI : dl + 2 * Math.PI; // the side facing O
    const segs = Math.max(4, Math.ceil(Math.abs(dl) / (Math.PI / 60)));
    for (let k = 1; k < segs; k++) arc.push(plus(C, { x: Math.cos(a1 + (dl * k) / segs), y: Math.sin(a1 + (dl * k) / segs) }, r));
    const kept = [];
    for (let k = ia + 1; k <= n - ib - 1; k++) kept.push(opening[(oi + k) % n]);
    const roundedOpening = [...kept, tB.q, ...arc, tA.q];
    // the ring near O: the disc minus the rounded opening, cut by the joints (each a full joint wide)
    const disc = discOf(O, Rs); // the joints were found on its rim: past it every joint stays exactly as laid
    // (an aimed joint bends where it crosses the rim, at G: on from there straight to C; both legs run just past G to the
    // bend's mitre, J/2 tan(bend/2), the outside of the bend rounded)
    const strips = joints.map((j) => {
      if (!aimed(j)) return [stripOf(plus(j.G, j.dir, -3), plus(j.G, j.dir, 3), J / 2)];
      const uC = unit({ x: C.x - j.G.x, y: C.y - j.G.y }), uO = (j.dir.x * uC.x + j.dir.y * uC.y) > 0 ? plus({ x: 0, y: 0 }, j.dir, -1) : j.dir;
      const bend = Math.acos(Math.max(-1, Math.min(1, -(uC.x * uO.x + uC.y * uO.y)))), m = (J / 2) * Math.tan(Math.min(bend, 2) / 2) + 1e-4;
      return [stripOf(plus(j.G, uC, -m), C, J / 2), stripOf(plus(j.G, uO, -m), plus(j.G, uO, m), J / 2), discOf(j.G, J / 2, 24)];
    });
    const cutStrips = strips.map((st, k) => (aimed(joints[k]) ? st : st.flatMap((q) => polygonIntersectionParts(q, disc)))).flat().filter((q) => q.length >= 3);
    const openEdge = grownBy(roundedOpening, J); // the ring stops a joint off the opening, as it does everywhere else
    let parts = polygonDifference(disc, openEdge).flatMap((q) => polygonIntersectionParts(q, archOuter)).filter((q) => q.length >= 3);
    for (const g of stoneGap) parts = parts.flatMap((q) => polygonDifference(q, g)).filter((q) => q.length >= 3);
    for (const st of strips.flat()) parts = parts.flatMap((q) => polygonDifference(q, st)).filter((q) => q.length >= 3 && Math.abs(signedArea(q)) > OVERLAP_SQIN / 10);
    // each part belongs to the piece met going out from C through it
    const owner = new Map();
    for (const q of parts) {
      const c = centroidOf(q), u = unit({ x: c.x - C.x, y: c.y - C.y });
      let hit = null;
      for (let t = 0; t < 1.5 && !hit; t += J / 2) { const p = plus(c, u, t); hit = nearPieces.find((b) => pointInPolygon(p.x, p.y, b.polygon)); }
      if (hit && hit.part === 'ring') { if (!owner.has(hit)) owner.set(hit, []); owner.get(hit).push(q); }
    }
    if (!owner.size) return null;
    const remainder = new Map([...owner.keys()].map((b) => [b, polygonDifference(b.polygon, disc).filter((q) => q.length >= 3)]));
    // a difference never adds area: a step that would (polygonDifference on a clip far bigger than the piece, e.g. the whole
    // opening, can hand back the clip's own outline) is taken on the clip cut to the piece's box instead
    const areaOf = (qs) => qs.reduce((t, q) => t + Math.abs(signedArea(q)), 0);
    const cutAway = (poly, others2) => others2.reduce((acc, o) => {
      const before = areaOf(acc);
      let nx = acc.flatMap((q) => polygonDifference(q, o)).filter((q) => q.length >= 3);
      if (areaOf(nx) > before + 1e-9) {
        const xs = acc.flat().map((v) => v.x), ys = acc.flat().map((v) => v.y), m = 2 * J;
        const box = [{ x: Math.min(...xs) - m, y: Math.min(...ys) - m }, { x: Math.max(...xs) + m, y: Math.min(...ys) - m }, { x: Math.max(...xs) + m, y: Math.max(...ys) + m }, { x: Math.min(...xs) - m, y: Math.max(...ys) + m }];
        nx = acc;
        for (const o2 of polygonIntersectionParts(o, box).filter((q) => q.length >= 3)) nx = nx.flatMap((q) => polygonDifference(q, o2)).filter((q) => q.length >= 3);
      }
      return nx;
    }, [poly]);
    const out = pieces.map((b) => {
      if (!owner.has(b)) return b;
      const hull = unionOf([...remainder.get(b), ...owner.get(b)]);
      if (!hull) return b;
      // a joint off every neighbour: half of it each from another re-cut piece (both give way), all of it from one kept as laid
      const rivals = [...owner.keys()].filter((o) => o !== b).flatMap((o) => [...remainder.get(o), ...owner.get(o)]).map((o) => grownBy(o, J / 2));
      const kept2 = pieces.filter((o) => !owner.has(o) && o !== b && o.polygon.some((v) => dist2(v, O) < Rz + 1)).map((o) => grownBy(o.polygon, J));
      const q = biggestOf(cutAway(hull, [...rivals, ...cutStrips, openEdge, ...stoneGap, ...kept2]).map((p2) => unspiked(p2, J)));
      return q ? { ...b, polygon: q } : b;
    });
    // and a full joint between any two that still come closer (a part the joint scan missed): the later one gives way
    const recut = out.map((b, i) => (owner.has(pieces[i]) ? i : -1)).filter((i) => i >= 0);
    const near = out.map((b, i) => i).filter((i) => !owner.has(pieces[i]) && out[i].polygon.some((v) => dist2(v, O) < Rz + 1));
    for (const j of recut) {
      for (const i of [...near, ...recut.filter((k) => k < j)]) {
        if (gapOf(out[i].polygon, out[j].polygon) >= 0.9 * J) continue;
        const q = biggestOf(cutAway(out[j].polygon, [grownBy(out[i].polygon, J)]).map((p2) => unspiked(p2, J)));
        if (q) out[j] = { ...out[j], polygon: q };
      }
    }
    // every re-cut voussoir that tapers ends on an edge of at least minEndIn
    const ends = out.filter((b) => owner.has(pieces.find((o) => o.id === b.id))).map((b) => narrowEnd(b.polygon, J)).filter((e) => e.ang >= rule.minTipDeg && e.ang < rule.maxTipDeg);
    return { pieces: out, opening: roundedOpening, narrowest: ends.length ? Math.min(...ends.map((e) => e.w)) : Infinity };
  };
  // the smallest radius in roundStepIn steps: found 10 steps at a time, then step by step inside the first span that fits
  const ok = (r) => { const got = build(r); return got && got.narrowest >= rule.minEndIn ? got : null; };
  const step = rule.roundStepIn, coarse = 10 * step, rMax = Math.min(Rz, ((0.95 * Rz) * Math.tan(alpha / 2)) + step);
  for (let rc = coarse; rc < rMax + coarse; rc = Math.round((rc + coarse) * 1e6) / 1e6) {
    if (!ok(Math.min(rc, rMax))) continue;
    for (let r = Math.max(step, Math.round((rc - coarse + step) * 1e6) / 1e6); r <= rc + 1e-9; r = Math.round((r + step) * 1e6) / 1e6) {
      const got = ok(r);
      if (got) return { pieces: got.pieces, opening: got.opening };
    }
  }
  return null;
}
