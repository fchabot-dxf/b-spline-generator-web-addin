/**
 * core/bricks/stone-slabs.js -- PORTABLE (see rng.js). The STONES cut across a frame band, shared by the two lays that stand
 * them (curve-end-stones, Fred 2026-12-30, "Stones at curve ends"; moved here unchanged from arch-surround.js so both read
 * ONE mechanism and neither imports the other):
 *   - the all-around arches (arch-surround.js SURROUND_MODES all_around): their corner stones and curve-end springers;
 *   - the Corners pick's "Stones at curve ends" (quoin-types.js QUOIN_PARAMS.curveEnds, contour-bands.js): a stone at every
 *     place a straight side flows into a curve, sized and fitted as the all-around waist springer (planCurveEndStones).
 * What lives here: the outer edge's arclength helpers (polyParam), the stone's slab (fanSlabOf: the contour's normals for
 * sides), the joints that take a stone (contourJoints), the fit along the edge (fitStones), and the declared sizes both
 * lays read (WAIST_STONE, KEYSTONE_HALF_IN, STONE_FIT, waistAlongOf).
 */
import { polygonIntersection, polygonDifference, signedArea, loopSpan, sameParam, PARAM_TIE_IN, pointInPolygon } from './geometry.js';

export const OVERLAP_SQIN = 1e-4; // two pieces sharing more than this are a collision (the rings meeting in a narrow neck)

/** The arch head's keystone: this far each way along the contour from the top centre (arch-surround.js ARCH_HEAD_BASE). */
export const KEYSTONE_HALF_IN = 0.32;
/** A WAIST curve end's stone along the band (Fred 2026-12-30: "as wide as the grey stone in the middle of the top band", then
 *  "a bit more", "not as big as" the corner stones): `scale` x the keystone's width -- SURROUND_MODES.all_around.waistAlong,
 *  and the Corners pick's curve-end stones (CURVE_END_STONE_IN). */
export const WAIST_STONE = Object.freeze({ ref: 'keystone', scale: 1.2 });
/** The fit along the edge (fitStones): at least `fitL` whole bricks (and their two joints) between two stones, a corner
 *  stone's leg shrinking to no less than `cornerMinL` brick lengths to make room, else the two are one stone (Fred round 4). */
export const STONE_FIT = Object.freeze({ fitL: 1, cornerMinL: 0.5 });
/** SURROUND_MODES waistAlong: a waist curve end's stone length along the band -- { ref: 'keystone', scale }: `scale` x the
 *  keystone's width (2 x spec.keystoneHalfIn, the head's own stone); absent: `springerLen`, as every curve end's. */
export const waistAlongOf = (mode, spec, springerLen) => {
  const w = mode.waistAlong;
  return w && w.ref === 'keystone' ? (w.scale || 1) * 2 * spec.keystoneHalfIn : springerLen;
};
/** The Corners pick's curve-end stone along the band: the waist rule on the arch head's keystone (0.768 in). */
export const CURVE_END_STONE_IN = waistAlongOf({ waistAlong: WAIST_STONE }, { keystoneHalfIn: KEYSTONE_HALF_IN }, 0);
/** curve-end-wider (Fred 2026-12-31, "stone at curve end, can we make stones wider", his red outline on claude 64: one stone
 *  across the band, about as long as the band is deep): how long a CURVE-END stone runs along the band -- every one alike, the
 *  all-around arches' curve-end springers and waist stones (arch-surround.js) and the Corners pick's stones at curve ends
 *  (contour-bands.js). A rule is { ref: 'depth', scale }: `scale` x the depth the stone spans there (the band's full depth),
 *  so it follows the band and the brick size. The app lays every board, saved ones too (Fred 2026-12-31: "saved boards, I
 *  don't care"), with CURVE_END_STONE_RULE (editor-brick-tool.js _layInput sends it as opts.curveEndStones); the engine
 *  called bare (no opts.curveEndStones) lays the lengths of before: a springer springerAlongL brick lengths (MEASURED claude 64
 *  all around: 0.5 L on the outer edge, 0.275 in at 4.5 x 6.5), a waist stone WAIST_STONE, the Corners pick's
 *  CURVE_END_STONE_IN. */
export const CURVE_END_STONE_RULES = Object.freeze({
  // joinClear: a bit the longer stone's face cuts off a course and the stone (or the bit's own brick) takes in
  // (arch-surround.js absorbFragments) is joined only as far as it stays a joint off every other piece -- the hull that joins
  // it reached across the face into the next bricks (MEASURED claude 64, Arch bead all around 10 x 14 and 4.5 x 6.5: the
  // full rung overlapping, the arch dropped to its narrower rung)
  // scale / lead (Fred 2026-12-31, option B, his red outline on claude 64): the stone runs onto the straight about 3/4 of the
  // band's depth (down to a course joint past where the old wedge stood) and about half the depth up the curve (2-3
  // voussoirs): 1.25 x the depth along the outer edge, `lead` of it on the STRAIGHT side; absent lead = centred
  // fullDepth: it always spans the band's full depth (stone-slabs.js curveEndStoneSpan): on a curve tighter than the band its
  // faces -- square to the contour, a course joint and a ring joint -- would meet inside it, so it moves onto the straight
  // until they no longer do
  // noMerge: two stones too close for a whole brick between them are never one stone (Fred: no S-stones, never with the corner
  // stone) -- a corner stone's leg gives first, then the curve-end stone moves off its neighbour along the curve while its faces
  // still span the band, else is shortened, down to minAlongL brick lengths (fitStones); still too tight: the brick between
  // is a closer
  // snap: on a lay whose courses are laid before its stones (all around on rowlock rings, the Corners pick) each end of a
  // curve-end stone moves to the course's own joint (fitStones' room kept), so its faces are the courses' joints, not cuts
  // motifUp: which way a stone's face motif points (Fred 2026-12-31, claude 13: "the ornements should face inward") --
  // 'inward': every corner and curve-end stone's motif turns, in quarter turns, to face the opening (motifUpOf); absent = up
  // the board, as every board laid before (height-profile.js QUOIN_MOTIF_UP)
  band: Object.freeze({ ref: 'depth', scale: 1.25, lead: 0.6, fullDepth: true, joinClear: true, motifUp: 'inward', noMerge: true, minAlongL: 0.25, snap: true }),
});
/** The rule the app lays every board with (editor-brick-tool.js _layInput). */
export const CURVE_END_STONE_RULE = 'band';
/** Whether `rule`'s stones are kept full depth (CURVE_END_STONE_RULES fullDepth; none: as before). */
export const curveEndFullDepth = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].fullDepth);
/** Whether `rule`'s absorbed bits are joined clear of the other pieces (CURVE_END_STONE_RULES joinClear; none: as before). */
export const curveEndJoinClear = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].joinClear);
/** Where a curve-end stone of length `len` stands under `rule` on an edge parametrised by r (r grows with the edge's own
 *  tangent `t` at the joint `r`; `into` = the joint's contourJoints into): [r0, r1] -- its rule's `lead` share on the straight
 *  side, the rest into the curve; no lead: centred on it (every lay before). */
export const curveEndLeadOf = (rule) => { const R = CURVE_END_STONE_RULES[rule]; return R && R.lead != null ? R.lead : null; };
export const curveEndSpanOf = (rule, r, len, t, into, leadIn = null) => {
  const lead = leadIn != null ? leadIn : curveEndLeadOf(rule);
  if (lead == null || !t || !into) return [r - len / 2, r + len / 2];
  return t.x * into.x + t.y * into.y >= 0 ? [r - lead * len, r + (1 - lead) * len] : [r - (1 - lead) * len, r + lead * len];
};
/** Whether `rule` never joins two stones (CURVE_END_STONE_RULES noMerge), and its curve-end stone's least length in brick lengths. */
export const curveEndNoMerge = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].noMerge);
export const curveEndMinAlongL = (rule) => (CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].minAlongL) || 0;
/** Whether `rule` snaps a curve-end stone's ends to the courses' joints (CURVE_END_STONE_RULES snap). */
export const curveEndSnaps = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].snap);
/** Pure (curve-end-wider snap): the JOINTS of a course along the outer edge Po -- the middle of every gap between two of
 *  `pieces`' (polygons) stretches of the edge (within `tol` of it), as Po params, sorted. */
export function edgeJointsOf(Po, pieces, tol) {
  const spans = pieces.map((q) => edgeSpanOf(Po, q, tol)).filter((sp) => sp && sp.len > 1e-6 && sp.len < Po.per / 4).map((sp) => [sp.s0, sp.s0 + sp.len]);
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (let i = 0; i < spans.length; i++) {
    const a = spans[i], b = spans[(i + 1) % spans.length], gap = Po.wrap(b[0] - a[1]);
    if (gap < 4 * tol + 1e-9 || spans.length === 1) out.push(Po.wrap(a[1] + gap / 2));
  }
  return out.sort((x, y) => x - y);
}
/** Pure (curve-end-wider snap): r moved to the nearest joint of `joints` (r values) within `reach`, the way `dir` (+1 / -1;
 *  0 = either); none there: r. */
export function snapToJoint(r, joints, reach, dir = 0) {
  let best = r, bd = Infinity;
  for (const j of joints) {
    const d = j - r;
    if ((dir > 0 && d < -1e-9) || (dir < 0 && d > 1e-9) || Math.abs(d) > reach) continue;
    if (Math.abs(d) < bd) { bd = Math.abs(d); best = j; }
  }
  return best;
}
/** Pure (curve-end-wider snap): fitted stones (fitStones' output, sorted) with each curve-end stone's (`ce`) two ends moved to
 *  the nearest joint of `jr` within `reach` -- outward while the neighbour keeps `fit` of room, else inward while the stone
 *  still covers its curve end (`ceAt`, two joints past it) -- so its faces are the course's joints; else the end as fitted.
 *  `fits(r0, r1)` (curveEndFits): a snap that would leave the stone short of the band's depth is not taken. */
export function snapStones(st, jr, fit, reach, J, fits = () => true) {
  const out = st.map((c) => ({ ...c }));
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (!c.ce) continue;
    const prev = out[i - 1], next = out[i + 1], ce = c.ceAt != null ? c.ceAt : (c.r0 + c.r1) / 2;
    const lo = prev && prev.side === c.side ? prev.r1 + fit : -Infinity, hi = next && next.side === c.side ? next.r0 - fit : Infinity;
    const o0 = snapToJoint(c.r0, jr, reach, -1), i0 = snapToJoint(c.r0, jr, reach, 1);
    const o1 = snapToJoint(c.r1, jr, reach, 1), i1 = snapToJoint(c.r1, jr, reach, -1);
    // each end's choices, best first: its outward joint, its inward one, where it was; both ends on joints first
    const e0 = [o0 !== c.r0 && o0 >= lo - 1e-9 ? o0 : null, i0 !== c.r0 && i0 <= ce - 2 * J ? i0 : null].filter((v) => v != null);
    const e1 = [o1 !== c.r1 && o1 <= hi + 1e-9 ? o1 : null, i1 !== c.r1 && i1 >= ce + 2 * J ? i1 : null].filter((v) => v != null);
    const pairs = [...e0.flatMap((a) => e1.map((b) => [a, b])), ...e0.map((a) => [a, c.r1]), ...e1.map((b) => [c.r0, b])];
    const pick = pairs.find(([a, b]) => b - a > 4 * J && fits(a, b));
    if (pick) [c.r0, c.r1] = pick;
  }
  return out;
}
/** Whether `rule` turns the stones' motifs to face the opening (CURVE_END_STONE_RULES motifUp 'inward'; none: up the board). */
export const motifFacesInward = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].motifUp === 'inward');
/** Pure: the 'up' a stone's motif takes facing the opening `inside` (a closed polyline, board inches, y down): the board axis
 *  nearest the direction from the stone's centroid to the nearest point of `inside` (quarter turns only, so a square stone's
 *  motif keeps its full size; a diagonal: the vertical axis). `corner` (a corner stone, advisor 2026-12-31: corners face on the
 *  vertical axis): always the vertical axis, toward the opening's centre (a portal's foot stone too, the opening beside it).
 *  Null without an opening. */
export function motifUpOf(polygon, inside, corner = false) {
  if (!polygon || polygon.length < 3 || !inside || inside.length < 3) return null;
  const c = polygon.reduce((a, p) => ({ x: a.x + p.x / polygon.length, y: a.y + p.y / polygon.length }), { x: 0, y: 0 });
  let best = null, bd = Infinity;
  for (let i = 0; i < inside.length; i++) {
    const a = inside[i], b = inside[(i + 1) % inside.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2)), q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(q.x - c.x, q.y - c.y);
    if (d < bd) { bd = d; best = q; }
  }
  if (corner) {
    const ys = inside.map((p) => p.y), my = (Math.min(...ys) + Math.max(...ys)) / 2;
    return Math.abs(my - c.y) < 1e-9 ? null : { x: 0, y: Math.sign(my - c.y) };
  }
  const dx = best.x - c.x, dy = best.y - c.y;
  if (Math.hypot(dx, dy) < 1e-9) return null;
  return Math.abs(dy) >= Math.abs(dx) - 1e-9 ? { x: 0, y: Math.sign(dy) } : { x: Math.sign(dx), y: 0 };
}
/** A curve-end stone's length along the band under `rule` (a CURVE_END_STONE_RULES id): `depth` = the depth the stone spans
 *  there; `legacyLen` = the lay before's length (an unknown or absent rule: that). */
export const curveEndAlongOf = (rule, depth, legacyLen) => {
  const r = CURVE_END_STONE_RULES[rule];
  return r && r.ref === 'depth' ? (r.scale || 1) * depth : legacyLen;
};

/** Pure: a closed polyline's arclength helpers -- the point + unit tangent at s, and the s of the nearest point. */
export function polyParam(M) {
  const cum = [0];
  for (let i = 1; i <= M.length; i++) { const a = M[i - 1], c = M[i % M.length]; cum.push(cum[i - 1] + Math.hypot(c.x - a.x, c.y - a.y)); }
  const per = cum[M.length];
  const wrap = (v) => ((v % per) + per) % per;
  const at = (sv) => {
    sv = wrap(sv);
    let i = 0;
    while (i < M.length - 1 && cum[i + 1] < sv) i++;
    const a = M[i], c = M[(i + 1) % M.length], l = cum[i + 1] - cum[i] || 1, f = (sv - cum[i]) / l;
    return { p: { x: a.x + (c.x - a.x) * f, y: a.y + (c.y - a.y) * f }, t: { x: (c.x - a.x) / l, y: (c.y - a.y) / l } };
  };
  /** The s of the point nearest `pt`. Two points equally near (sameParam: a symmetric board's top centre between two
   *  mirrored points of a dipping mid line -- MEASURED T5 10x14 1 in, the keystone 0.043 in left or right by the last
   *  bit; or one corner reached from both its segments) go to the leftmost, then the topmost, then the first found. */
  const nearest = (pt) => {
    let best = Infinity, bs = 0, bp = null;
    for (let i = 0; i < M.length; i++) {
      const a = M[i], c = M[(i + 1) % M.length], dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1;
      const f = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2));
      const p = { x: a.x + dx * f, y: a.y + dy * f }, d = Math.hypot(p.x - pt.x, p.y - pt.y);
      const tie = sameParam(d, best), first = tie && (sameParam(p.x, bp.x) ? !sameParam(p.y, bp.y) && p.y < bp.y : p.x < bp.x);
      if ((!tie && d < best) || first) { best = d; bs = cum[i] + f * Math.sqrt(l2); bp = p; }
    }
    return bs;
  };
  /** The polyline from arclength a to b (forward, wrapping), its vertices included. Ends that coincide (nearest clamps
   *  both to one corner) give an EMPTY piece, never the whole loop (geometry.js loopSpan). */
  const sub = (a, b) => {
    a = wrap(a); const len = loopSpan(a, b, per), pts = [at(a).p];
    for (let k = 0; k < M.length; k++) { const d = wrap(cum[k] - a); if (d > PARAM_TIE_IN && d < len - PARAM_TIE_IN) pts.push({ d, p: M[k] }); }
    const inner = pts.slice(1).sort((x, y) => x.d - y.d).map((x) => x.p);
    return [pts[0], ...inner, at(a + len).p];
  };
  return { per, wrap, at, nearest, sub };
}

/** Pure: a frame primitive's two end points (a line's, an arc's). */
export const endsOf = (pr) => (pr.type === 'line' ? [pr.p0, pr.p1]
  : [{ x: pr.cx + pr.r * Math.cos(pr.theta1), y: pr.cy + pr.r * Math.sin(pr.theta1) }, { x: pr.cx + pr.r * Math.cos(pr.theta2), y: pr.cy + pr.r * Math.sin(pr.theta2) }]);


/** Pure: where segments ab and cd cross (null: they do not). */
export function segmentCross(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y }, q = { x: d.x - c.x, y: d.y - c.y }, den = r.x * q.y - r.y * q.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * q.y - (c.y - a.y) * q.x) / den, u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? { x: a.x + r.x * t, y: a.y + r.y * t } : null;
}

/** Pure: a stone `len` long round the outer edge Po centred at `so`: its sides the contour's NORMALS at its two ends (a
 *  voussoir's faces -- the band's own bricks run square to the contour, so a stone cut any other way left a bare wedge
 *  beside it: MEASURED the matching-stretch slab, T2 9x12 1 in, 0.2 sq in), from the outer edge to the opening's edge
 *  (`openingEdge`, a joint off it); normals that meet inside close it at their meeting point. { polygon } or null. */
/** Pure: a fan slab's face at `sv` on the outer edge Po -- the point and the far end of its inward normal, R long. */
function fanEndOf(Po, archOuter, sv, R) {
  const { p, t } = Po.at(sv); let n = { x: -t.y, y: t.x };
  if (!pointInPolygon(p.x + n.x * 1e-3, p.y + n.y * 1e-3, archOuter)) n = { x: -n.x, y: -n.y };
  return { p, f: { x: p.x + n.x * R, y: p.y + n.y * R } };
}
export function fanSlabOf(Po, archOuter, openingEdge, depth, so, len) {
  const s0 = so - len / 2, s1 = so + len / 2, path = Po.sub(Po.wrap(s0), s1), R = 3 * depth;
  const end = (sv) => fanEndOf(Po, archOuter, sv, R);
  const e0 = end(s0), e1 = end(s1);
  const X = segmentCross(e0.p, e0.f, e1.p, e1.f);
  const q1 = polygonIntersection([...path, ...(X ? [X] : [e1.f, e0.f])], archOuter);
  if (q1.length < 3) return null;
  const parts = polygonDifference(q1, openingEdge).filter((q) => q && q.length >= 3);
  if (!parts.length) return null;
  const polygon = parts.reduce((m, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(m)) ? q : m));
  const a = Math.abs(signedArea(polygon));
  return a > OVERLAP_SQIN && a < 3 * depth * (len + 2 * depth) ? { polygon } : null;
}
/** Pure (curve-end-wider): where a curve-end stone `len` long stands on the outer edge Po under `rule`, as [r0, r1] in the
 *  caller's r (r at the joint, `t` the edge's direction of growing r there, `toS(r)` = Po's param; `into` the joint's
 *  contourJoints into). Legacy: centred, `len` long (every lay before). With the rule's fullDepth (CURVE_END_STONE_RULES) its
 *  two faces -- the contour's normals -- meet no nearer the outer edge than the band's `depth` and a joint, so it spans the
 *  band: on a curve tighter than the band (claude 64's fillets where the sides flow into the waist: radius 0.93 in under a
 *  1.4 in band at 10 x 14) the stone takes more of its length on the straight, its lead growing from the rule's up to half
 *  (centred), and only then is it shorter. */
/** Pure: (ra, rb) => whether a stone over [ra, rb] of the outer edge (`toS`: r -> its arclength on `Po`) has faces -- the
 *  edge's normals there -- that meet no nearer than the band's `depth` and a joint (they span it: a full-depth stone). */
export function curveEndFits(Po, archOuter, toS, depth, J) {
  const R = 3 * depth;
  return (ra, rb) => {
    const e0 = fanEndOf(Po, archOuter, toS(ra), R), e1 = fanEndOf(Po, archOuter, toS(rb), R), X = segmentCross(e0.p, e0.f, e1.p, e1.f);
    return !X || Math.min(Math.hypot(X.x - e0.p.x, X.y - e0.p.y), Math.hypot(X.x - e1.p.x, X.y - e1.p.y)) >= depth + J;
  };
}
export function curveEndStoneSpan(rule, { r, len, t, into, toS, Po, archOuter, depth, J }) {
  const lead0 = curveEndLeadOf(rule), span = (l, f) => curveEndSpanOf(rule, r, l, t, into, f);
  if (lead0 == null || !curveEndFullDepth(rule) || !into) return span(len, lead0);
  const fits = curveEndFits(Po, archOuter, toS, depth, J), spans = (l, f) => fits(...span(l, f));
  if (spans(len, lead0)) return span(len, lead0);
  const top = Math.max(lead0, 0.5) < 1 ? 1 : lead0; // more of it on the straight: all on it, the faces parallel
  if (lead0 < 0.5 && !spans(len, 0.5)) { // (a rule leading into the curve: centred, then shorter -- as first built)
    let lo = 0, hi = len;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (spans(m, 0.5)) lo = m; else hi = m; }
    return span(lo, 0.5);
  }
  let lo = lead0, hi = lead0 < 0.5 ? 0.5 : top; // the least lead that spans it
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (spans(len, m)) hi = m; else lo = m; }
  return span(len, hi);
}
export const CORNER_TURN_DEG = 20; // a joint of the contour turning more than this is a corner (template_2's are 90; T10's top 24)
/** Pure: the contour's joints that take a stone -- a 'corner' (the direction turns more than CORNER_TURN_DEG) or a 'curveEnd'
 *  (an arc meeting a straight, smoothly; `into`: the unit tangent at p pointing into the arc -- curve-end-wider's stone runs
 *  that way). Two arcs meeting smoothly are one curve (no joint). Unknown primitives: skipped. */
export function contourJoints(primitives) {
  const tan = (pr, end) => {
    if (pr.type === 'line') { const dx = pr.p1.x - pr.p0.x, dy = pr.p1.y - pr.p0.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; }
    if (pr.type !== 'arc') return null;
    const th = end ? pr.theta2 : pr.theta1, sg = Math.sign(pr.theta2 - pr.theta1) || 1;
    return { x: -Math.sin(th) * sg, y: Math.cos(th) * sg };
  };
  const out = [];
  for (let k = 0; k < primitives.length; k++) {
    const a = primitives[k], b = primitives[(k + 1) % primitives.length], ta = tan(a, true), tb = tan(b, false);
    if (!ta || !tb) continue;
    const p = endsOf(a)[1], q = endsOf(b)[0];
    if (Math.hypot(p.x - q.x, p.y - q.y) > 1e-6) continue;
    const turn = (Math.acos(Math.max(-1, Math.min(1, ta.x * tb.x + ta.y * tb.y))) * 180) / Math.PI;
    if (turn > CORNER_TURN_DEG) out.push({ p, kind: 'corner' });
    else if ((a.type === 'arc') !== (b.type === 'arc')) out.push({ p, kind: 'curveEnd', into: b.type === 'arc' ? tb : { x: -ta.x, y: -ta.y } });
  }
  return out;
}

/** Pure: the stones round an all-around band fitted along its outer edge (SURROUND_MODES fitL / cornerMinL): each
 *  { r0, r1 } a stretch of the edge, `at` a corner's own place (null: not a corner), `side` a run of neighbours (two on
 *  different sides -- either side of the keystone -- are never fitted together). A straight between two neighbours that
 *  cannot hold fitL whole bricks and their two joints first takes room from the corner stones' legs along it (shared,
 *  each down to cornerMinL); with still too little, the two are one stone over it. Sorted, new objects; `parts` lists
 *  each one's members. */
export function fitStones(cands, mode, L, J, noMerge = null) {
  const fit = (mode.fitL || 0) * L + 2 * J, minLeg = (mode.cornerMinL || 0) * L;
  const st = cands.map((c) => ({ ...c, parts: [c] })).sort((a, b) => a.r0 - b.r0);
  // curve-end-wider (`noMerge`: { minAlong, fits } -- CURVE_END_STONE_RULES noMerge; null = as before): never one stone with a
  // curve-end stone (`ce`). Too close to its neighbour, a corner stone's leg gives first (down to cornerMinL, as before); then
  // the curve-end stone moves off the neighbour -- slid whole along its edge while it stays over its own curve end (`ceAt`, two
  // joints past it), its other neighbour keeps fit and its faces span the band (`fits(r0, r1)`), else shortened (minAlong at
  // least); with still too little room the brick between is a closer
  if (noMerge) {
    const keep = Math.max(noMerge.minAlong, 0), fits = noMerge.fits || (() => true);
    const leg = (c, hiEnd) => (c.at != null && !c.ce ? Math.max(0, hiEnd ? c.r1 - (c.at + minLeg) : c.at - minLeg - c.r0) : 0);
    // (c's end facing its neighbour moved t off it -- hiEnd: its r1 down -- within [lo, hi], the other neighbours' room)
    const move = (c, hiEnd, t, lo, hi) => {
      if (!c.ce || !(t > 0)) return 0;
      const cov = c.ceAt == null ? null : hiEnd ? c.ceAt + 2 * J : c.ceAt - 2 * J;
      const end = hiEnd ? Math.max(c.r1 - t, cov == null ? -Infinity : cov) : Math.min(c.r0 + t, cov == null ? Infinity : cov);
      const taken = hiEnd ? c.r1 - end : end - c.r0;
      if (!(taken > 1e-9)) return 0;
      // the far end: slid by as much (far0, else where it was), the farthest that spans the band -- down to minAlong long
      const far1 = hiEnd ? Math.min(c.r0, end - keep) : Math.max(c.r1, end + keep), near = hiEnd ? end - keep : end + keep;
      const far0 = hiEnd ? Math.min(Math.max(c.r0 - taken, lo), far1) : Math.max(Math.min(c.r1 + taken, hi), far1);
      const span = (f) => (hiEnd ? fits(f, end) : fits(end, f));
      let far = far0;
      if (!span(far0)) { let a = far0, b = near; for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if (span(m)) b = m; else a = m; } far = b; }
      if (hiEnd) { c.r1 = end; c.r0 = far; } else { c.r0 = end; c.r1 = far; }
      return taken;
    };
    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1];
      let need = fit - (b.r0 - a.r1);
      if (a.side !== b.side || !(need > 0) || !(a.ce || b.ce)) continue;
      const la = leg(a, true), lb = leg(b, false); // a corner stone's leg
      const tb = Math.min(lb, need - Math.min(la, need / 2)), ta = Math.min(la, need - tb);
      a.r1 -= ta; b.r0 += tb; need -= ta + tb;
      if (!(need > 1e-9)) continue;
      const p = st[i - 1], n = st[i + 2];
      const lo = p && p.side === a.side ? p.r1 + fit : -Infinity, hi = n && n.side === b.side ? n.r0 - fit : Infinity;
      const half = a.ce && b.ce ? need / 2 : need;
      need -= move(a, true, half, lo, Infinity);
      if (need > 1e-9) need -= move(b, false, need, -Infinity, hi);
      if (need > 1e-9) move(a, true, need, lo, Infinity); // (one that cannot give its half: the other gives more)
    }
  }
  for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i], b = st[i + 1], need = fit - (b.r0 - a.r1);
    if (a.side !== b.side || !(need > 0) || (noMerge && (a.ce || b.ce))) continue;
    const capA = a.at != null ? Math.max(0, a.r1 - (a.at + minLeg)) : 0, capB = b.at != null ? Math.max(0, b.at - minLeg - b.r0) : 0;
    if (capA + capB < need) continue; // no room even so: one stone (below)
    const tb = Math.min(capB, need - Math.min(capA, need / 2)), ta = need - tb;
    a.r1 -= ta; b.r0 += tb;
  }
  const out = [];
  for (const c of st) {
    const m = out[out.length - 1];
    if (m && m.side === c.side && c.r0 - m.r1 < fit - 1e-9 && !(noMerge && (m.ce || c.ce))) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts] });
    else out.push(c);
  }
  return out;
}

/** Pure: the stretch of the outer edge `Po` a laid stone covers -- the arclength span of its vertices on the edge (within
 *  `tol`), the shorter way round: { s0, len } or null (a stone off the edge). */
function edgeSpanOf(Po, poly, tol) {
  const ss = [];
  for (const v of poly) { const s = Po.nearest(v), q = Po.at(s).p; if (Math.hypot(q.x - v.x, q.y - v.y) <= tol) ss.push(s); }
  if (ss.length < 2) return null;
  ss.sort((a, b) => a - b);
  let gi = ss.length - 1, gap = ss[0] + Po.per - ss[ss.length - 1]; // the widest gap between them: the span is the rest
  for (let i = 0; i + 1 < ss.length; i++) if (ss[i + 1] - ss[i] > gap) { gap = ss[i + 1] - ss[i]; gi = i; }
  const s0 = ss[(gi + 1) % ss.length];
  return { s0, len: Po.per - gap };
}
/**
 * The Corners pick's STONES AT CURVE ENDS (QUOIN_PARAMS.curveEnds; Fred 2026-12-30): at every curve end of the contour
 * (contourJoints 'curveEnd': a straight flowing into a curve) a stone `len` along the band's outer edge `outer`, centred on
 * the join, from the edge to `openingEdge` (fanSlabOf, the all-around springer's cut), FITTED among the stones already laid
 * (`fixed`: the corner and chain stones -- they keep their size, the user's) as the all-around stones are (fitStones,
 * STONE_FIT): a straight between two stones holds at least one whole brick `L` and its two joints -- the curve-end stone's
 * own legs shrink to make room (down to cornerMinL), and with still too little it is one stone with its neighbour: it runs
 * to a joint off a fixed stone (the strip between them its own), or over the straight to another curve end's.
 * `rule` (curve-end-wider, CURVE_END_STONE_RULES; absent = centred, as before): where the stone stands on its join.
 * Returns [{ polygon, p (the join), merged }] -- a curve end a fixed stone already covers lays none.
 */
export function planCurveEndStones({ primitives, outer, openingEdge, depth, fixed = [], L, J, len = CURVE_END_STONE_IN, rule = null, runs = null }) {
  const joints = contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd');
  if (!joints.length || !outer || outer.length < 3) return [];
  const Po = polyParam(outer), h = len / 2;
  const spans = fixed.map((poly) => edgeSpanOf(Po, poly, J / 2)).filter(Boolean).map((sp) => ({ ...sp, fixed: true }));
  const ends = joints.map((jt) => {
    const s = Po.nearest(jt.p), [a, b] = curveEndStoneSpan(rule, { r: s, len, t: Po.at(s).t, into: jt.into, toS: Po.wrap, Po, archOuter: outer, depth, J });
    return { s0: Po.wrap(a), len: b - a, p: jt.p, at: s };
  });
  // measured from the middle of the widest gap between the stones (no stretch runs over the origin)
  const mids = [...spans, ...ends].map((x) => Po.wrap(x.s0 + x.len / 2)).sort((a, b) => a - b);
  let origin = 0, wide = -1;
  mids.forEach((m, i) => { const n = i + 1 < mids.length ? mids[i + 1] : mids[0] + Po.per, g = n - m; if (g > wide) { wide = g; origin = Po.wrap(m + g / 2); } });
  const rel = (s) => Po.wrap(s - origin);
  const cands = [...spans.map((x) => ({ r0: rel(x.s0), r1: rel(x.s0) + x.len, at: null, side: 0, fixed: true })),
    ...ends.map((x) => {
      if (curveEndLeadOf(rule) == null) { const r = rel(x.s0) + h; return { r0: r - h, r1: r + h, at: r, side: 0, p: x.p }; } // centred (as before)
      const r0 = rel(x.s0), at = r0 + loopSpan(x.s0, Po.wrap(x.at), Po.per); return { r0, r1: r0 + x.len, at, side: 0, p: x.p, ce: true, ceAt: at };
    })];
  // curve-end-wider (the band rule's noMerge / snap): never one stone with a neighbour (moved off it or shortened instead), then
  // the stone's ends on the outer course's joints (`runs`: its pieces; snapStones); absent = as before
  const noMerge = curveEndNoMerge(rule) ? { minAlong: curveEndMinAlongL(rule) * L, fits: curveEndFits(Po, outer, (x) => Po.wrap(origin + x), depth, J) } : null;
  const jr = curveEndSnaps(rule) && runs && runs.length ? edgeJointsOf(Po, runs, J).map((s) => rel(s)) : null;
  let fitted = fitStones(cands, STONE_FIT, L, J, noMerge);
  if (jr) fitted = snapStones(fitted, jr, (STONE_FIT.fitL || 0) * L + 2 * J, L / 2, J, noMerge && noMerge.fits);
  const out = [];
  for (const g of fitted) {
    const own = g.parts.filter((c) => !c.fixed);
    if (!own.length) continue;
    // the group's stretch less every fixed stone in it and a joint each side: what is left is curve-end stone
    let free = [[g.r0, g.r1]];
    for (const f of g.parts.filter((c) => c.fixed)) {
      free = free.flatMap(([a, b]) => [[a, Math.min(b, f.r0 - J)], [Math.max(a, f.r1 + J), b]]).filter(([a, b]) => b - a > 1e-9);
    }
    for (const [a, b] of free) {
      if (b - a < J) continue; // the fixed stones abut there: nothing left to lay
      const sl = fanSlabOf(Po, outer, openingEdge, depth, Po.wrap(origin + (a + b) / 2), b - a);
      if (sl) out.push({ polygon: sl.polygon, p: own[0].p, merged: g.parts.length > 1 });
    }
  }
  return out;
}
