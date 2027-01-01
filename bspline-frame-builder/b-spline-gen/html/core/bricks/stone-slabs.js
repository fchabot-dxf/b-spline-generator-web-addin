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
export function fanSlabOf(Po, archOuter, openingEdge, depth, so, len) {
  const s0 = so - len / 2, s1 = so + len / 2, path = Po.sub(Po.wrap(s0), s1), R = 3 * depth;
  const end = (sv) => {
    const { p, t } = Po.at(sv); let n = { x: -t.y, y: t.x };
    if (!pointInPolygon(p.x + n.x * 1e-3, p.y + n.y * 1e-3, archOuter)) n = { x: -n.x, y: -n.y };
    return { p, f: { x: p.x + n.x * R, y: p.y + n.y * R } };
  };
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
export const CORNER_TURN_DEG = 20; // a joint of the contour turning more than this is a corner (template_2's are 90; T10's top 24)
/** Pure: the contour's joints that take a stone -- a 'corner' (the direction turns more than CORNER_TURN_DEG) or a 'curveEnd'
 *  (an arc meeting a straight, smoothly). Two arcs meeting smoothly are one curve (no joint). Unknown primitives: skipped.
 *  Each { p, kind, k }: k the primitive the joint ends (it meets primitive k + 1). */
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
    if (turn > CORNER_TURN_DEG) out.push({ p, kind: 'corner', k });
    else if ((a.type === 'arc') !== (b.type === 'arc')) out.push({ p, kind: 'curveEnd', k });
  }
  return out;
}

/** Pure: the stones round an all-around band fitted along its outer edge (SURROUND_MODES fitL / cornerMinL): each
 *  { r0, r1 } a stretch of the edge, `at` a corner's own place (null: not a corner), `side` a run of neighbours (two on
 *  different sides -- either side of the keystone -- are never fitted together). A straight between two neighbours that
 *  cannot hold fitL whole bricks and their two joints first takes room from the corner stones' legs along it (shared,
 *  each down to cornerMinL); with still too little, the two are one stone over it. Sorted, new objects; `parts` lists
 *  each one's members. */
export function fitStones(cands, mode, L, J) {
  const fit = (mode.fitL || 0) * L + 2 * J, minLeg = (mode.cornerMinL || 0) * L;
  const st = cands.map((c) => ({ ...c, parts: [c] })).sort((a, b) => a.r0 - b.r0);
  for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i], b = st[i + 1], need = fit - (b.r0 - a.r1);
    if (a.side !== b.side || !(need > 0)) continue;
    const capA = a.at != null ? Math.max(0, a.r1 - (a.at + minLeg)) : 0, capB = b.at != null ? Math.max(0, b.at - minLeg - b.r0) : 0;
    if (capA + capB < need) continue; // no room even so: one stone (below)
    const tb = Math.min(capB, need - Math.min(capA, need / 2)), ta = need - tb;
    a.r1 -= ta; b.r0 += tb;
  }
  const out = [];
  for (const c of st) {
    const m = out[out.length - 1];
    if (m && m.side === c.side && c.r0 - m.r1 < fit - 1e-9) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts] });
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
 * Returns [{ polygon, p (the join), merged }] -- a curve end a fixed stone already covers lays none.
 */
export function planCurveEndStones({ primitives, outer, openingEdge, depth, fixed = [], L, J, len = CURVE_END_STONE_IN }) {
  const joints = contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd');
  if (!joints.length || !outer || outer.length < 3) return [];
  const Po = polyParam(outer), h = len / 2;
  const spans = fixed.map((poly) => edgeSpanOf(Po, poly, J / 2)).filter(Boolean).map((sp) => ({ ...sp, fixed: true }));
  const ends = joints.map((jt) => ({ s0: Po.wrap(Po.nearest(jt.p) - h), len, p: jt.p }));
  // measured from the middle of the widest gap between the stones (no stretch runs over the origin)
  const mids = [...spans, ...ends].map((x) => Po.wrap(x.s0 + x.len / 2)).sort((a, b) => a - b);
  let origin = 0, wide = -1;
  mids.forEach((m, i) => { const n = i + 1 < mids.length ? mids[i + 1] : mids[0] + Po.per, g = n - m; if (g > wide) { wide = g; origin = Po.wrap(m + g / 2); } });
  const rel = (s) => Po.wrap(s - origin);
  const cands = [...spans.map((x) => ({ r0: rel(x.s0), r1: rel(x.s0) + x.len, at: null, side: 0, fixed: true })),
    ...ends.map((x) => { const r = rel(x.s0) + h; return { r0: r - h, r1: r + h, at: r, side: 0, p: x.p }; })];
  const out = [];
  for (const g of fitStones(cands, STONE_FIT, L, J)) {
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
