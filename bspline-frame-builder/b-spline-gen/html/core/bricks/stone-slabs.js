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
import { FAN_MIN_TIP_OF_HEIGHT } from './fan-centre.js'; // (curve-end-wider: an S-bend's shared curve stone, abutPairsOf)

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
  // scale / lead: the curve-end stone's stretch of the outer edge, `scale` x the depth, `lead` of it on the STRAIGHT side
  // (absent lead = centred) -- under mitre two stones, each about the band's depth (Fred 2026-12-31, his red outline on
  // claude 64: 2 x the depth, half each side)
  // mitre (Fred 2026-12-31, "2 mitred stones" -- "this allows a concave shape that isn't fragile"; every bar-to-bar joint
  // mitred): that stretch is two stones, one on the straight and one on the curve, their shared face the MITRE where the
  // straight band meets the curved one -- 'radial' (Fred 2026-12-31, his red lines: "l'onglet entre deux pierres doit etre
  // en ligne avec le centre de la courbe"): on the curve's radius through the curve end, from the outer edge across the band
  // (curveEndMitreOf) -- a joint between them (splitAtMitre); the straight one's far face a course joint, the curve one's a
  // ring joint (radial: the contour's normal). pairSize 'area' (Fred: "les deux pierres devraient etre de meme forme, ou
  // presque" -- not twins, one curved and one straight, but about the same size): the straight one the depth long, the
  // curve one as long as makes it about the straight one's area (mitredSidesOf); curveMinShare: the curve one shortened
  // down to this share of the depth (its inner side flares on a waist: MEASURED claude 64 4.5, 0.5 left no brick between
  // the waist's two, they met and each was twice the straight's). Both take an outline face, never a square motif
  // (IRREGULAR_STONE_FACE). mitreMinShare: each at least this share of the depth along the outer edge when a neighbour
  // shortens it (never slid: the mitre stays where the bands meet); two curve ends whose curve is too short for both curve
  // stones at that and a whole brick between (claude 13's S-bend) have their curve stones meet at one joint: where the curve
  // turns the other way (its two arcs' meeting point: a radius of both, so neither stone's inner end runs to a point on the
  // tight one -- MEASURED claude 13, midway left the convex stone's inner end 0.08 in), else midway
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
  // fillet: 'bisector' -- a curve end whose first arc is a fillet (a rounding tighter than the band is deep: its centre inside
  // the band, as template_10's waist) has its mitre on that fillet's own radius at its mid-angle, through the fillet's centre
  // (Fred 2026-12-31, drawn on the three_band 10x14 waist: MEASURED 36.3 deg, 0.002 in off the fillet centre; the fillet's
  // mid-angle radius 36.3 deg) -- the curve-end pair is the fillet's bend, the ring bricks the curve's; no fillet (claude
  // 13): 'radial'
  band: Object.freeze({ ref: 'depth', scale: 2, lead: 0.5, fullDepth: true, joinClear: true, motifUp: 'inward', noMerge: true, minAlongL: 0.25, snap: true, mitre: 'radial', fillet: 'bisector', pairSize: 'area', mitreMinShare: 0.5, curveMinShare: 0.4 }),
});
/** The face an irregular stone (a mitred curve-end stone: not a rectangle) takes for its Corners pick's face -- one that
 *  follows any outline (height-profile.js quoinTopHeight: tooled, rock, pillow and diamond read the distance to the stone's
 *  edge); a square ornament tile (motif: rosette, palmette ...) is not laid on one (Fred 2026-12-31: "irregular stones need
 *  their own set of patterns that are easier to adapt to any shape" -- that set plugs in here). Read once (engine.js). */
export const IRREGULAR_STONE_FACE = Object.freeze({ plain: 'plain', tooled: 'tooled', rock: 'rock', pillow: 'pillow', diamond: 'diamond', motif: 'plain' });
export const irregularFaceOf = (face) => IRREGULAR_STONE_FACE[face] || 'plain';
/** `rule`'s least mitred-stone length as a share of the depth (CURVE_END_STONE_RULES mitreMinShare; 0: none). */
export const curveEndMitreMin = (rule) => (curveEndMitres(rule) && CURVE_END_STONE_RULES[rule].mitreMinShare) || 0;
/** Whether `rule` lays each curve end as two mitred stones (CURVE_END_STONE_RULES mitre). */
export const curveEndMitres = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].mitre);
/** Pure (curve-end-wider, the rule's mitre): the mitre of the curve end `jt` (contourJoints) of the band `archOuter` (its
 *  outer edge Po, `openingEdge` its inner edge, `depth` deep) -- { I (on the inner edge), M (on the outer), d (unit, I -> M),
 *  ref (a point on the straight's side) } -- 'radial' (Fred 2026-12-31, his red lines): from the band's inner corner at the
 *  curve end (the inner edge's point across the band from it) on the line through the curve's centre (of `jt.arcs`, the
 *  nearest one curving away from the band -- its centre off the band's side, as claude 64's waist and claude 13's S-bend:
 *  the fillets into it, or the S's other arc, are not the curve; none such: the widest), across the band to the outer edge;
 *  null: no mitre. */
export function curveEndMitreOf(rule, jt, Po, archOuter, openingEdge, depth) {
  if (!curveEndMitres(rule) || !jt || !jt.into || !jt.arcs || !jt.arcs.length || !openingEdge || openingEdge.length < 3) return null;
  const p = jt.p; let n = { x: -jt.into.y, y: jt.into.x };
  if (!pointInPolygon(p.x + n.x * 1e-3, p.y + n.y * 1e-3, archOuter)) n = { x: -n.x, y: -n.y };
  const q = { x: p.x + n.x * depth, y: p.y + n.y * depth }, E = openingEdge;
  let I = null, dI = Infinity;
  for (let i = 0; i < E.length; i++) {
    const a = E[i], b = E[(i + 1) % E.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    if (!(l2 > 0)) continue;
    const u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)), pt = { x: a.x + u * dx, y: a.y + u * dy }, d = Math.hypot(pt.x - q.x, pt.y - q.y);
    if (d < dI) { dI = d; I = pt; }
  }
  if (!I) return null;
  const fm = CURVE_END_STONE_RULES[rule].fillet === 'bisector' && filletMitreOf(jt, p, n, archOuter, E, depth);
  if (fm) return fm;
  const c = jt.arcs.find((a) => !pointInPolygon(a.x, a.y, archOuter)) || jt.arcs.reduce((a, b) => (b.r > a.r ? b : a)), l = Math.hypot(c.x - I.x, c.y - I.y);
  if (!(l > 1e-9)) return null;
  // the outer point: where the line from I through the centre (or away from it: a centre on the opening's side) first meets
  // the outer edge round the curve end
  const sp = Po.nearest(p), path = Po.sub(Po.wrap(sp - 3 * depth), sp + 3 * depth);
  const hit = (u) => {
    let M = null, tM = Infinity;
    for (let i = 0; i + 1 < path.length; i++) {
      const X = segmentCross(I, { x: I.x + u.x * 4 * depth, y: I.y + u.y * 4 * depth }, path[i], path[i + 1]);
      if (X) { const t = (X.x - I.x) * u.x + (X.y - I.y) * u.y; if (t > 1e-6 && t < tM) { tM = t; M = X; } }
    }
    return M;
  };
  const u = { x: (c.x - I.x) / l, y: (c.y - I.y) / l }, M = hit(u) || hit({ x: -u.x, y: -u.y });
  if (!M) return null;
  const lm = Math.hypot(M.x - I.x, M.y - I.y) || 1;
  return { I, M, P: p, d: { x: (M.x - I.x) / lm, y: (M.y - I.y) / lm }, ref: { x: p.x - jt.into.x * depth * 0.5 + n.x * depth * 0.5, y: p.y - jt.into.y * depth * 0.5 + n.y * depth * 0.5 } };
}
/** Pure (curve-end-wider, the rule's fillet 'bisector'): the mitre of the curve end `jt` (at `p`, `n` its normal into the band
 *  `archOuter`, `E` its inner edge, `depth` deep) on its fillet's radius at the fillet's mid-angle -- from the fillet's arc,
 *  through its centre, to the inner edge; null: its first arc is no fillet or the line misses. */
function filletMitreOf(jt, p, n, archOuter, E, depth) {
  const f = jt.arcs[0];
  // (a fillet: its centre inside the band -- a rounding tighter than the band is deep; claude 13's S-bend arc, and a rounding
  // as wide as the band (template_11 9x12 dentil_cornice: r 0.935 on a 0.933 band, its centre just in the opening), are curves)
  if (!f || !f.ends || !(f.r > 0) || jt.arcs.length < 2 || !pointInPolygon(f.x, f.y, archOuter) || pointInPolygon(f.x, f.y, E)) return null;
  const [e0, e1] = f.ends, q = Math.hypot(e0.x - p.x, e0.y - p.y) > Math.hypot(e1.x - p.x, e1.y - p.y) ? e0 : e1;
  const bx = (p.x - f.x) + (q.x - f.x), by = (p.y - f.y) + (q.y - f.y), bl = Math.hypot(bx, by);
  if (!(bl > 1e-9)) return null;
  const u = { x: bx / bl, y: by / bl }, M = { x: f.x + u.x * f.r, y: f.y + u.y * f.r }, far = { x: f.x - u.x * 4 * depth, y: f.y - u.y * 4 * depth };
  let I = null, tI = Infinity;
  for (let i = 0; i < E.length; i++) {
    const X = segmentCross(M, far, E[i], E[(i + 1) % E.length]); // (the inner-edge crossing nearest the centre: it may sit just past it)
    if (X) { const t = Math.hypot(X.x - f.x, X.y - f.y); if (t < tI) { tI = t; I = X; } }
  }
  if (!I) return null;
  const lm = Math.hypot(M.x - I.x, M.y - I.y) || 1;
  return { I, M, P: p, c: { x: f.x, y: f.y }, fillet: true, d: { x: (M.x - I.x) / lm, y: (M.y - I.y) / lm }, ref: { x: p.x - jt.into.x * depth + n.x * depth * 0.5, y: p.y - jt.into.y * depth + n.y * depth * 0.5 } };
}
/** Pure (curve-end-wider, the rule's pairSize 'area'): a mitred pair's stretch [r0, r1] round its mitre at `r` (an edge
 *  parametrised by r, `toS` its point's s on Po; `curveHi`: the curve on the higher r) -- the straight's side `depth` long,
 *  the curve's as long as makes its stone (fanSlabOf, splitAtMitre) about the straight one's area, between 3/4 of the depth
 *  and 3 x it (Fred: "about the same size"; a curve tighter than the band takes more of it, so its stone clears the fold). */
export function mitredSidesOf(rule, { mitre, Po, outer, openingEdge, depth, J, r, toS, curveHi, ls: lsAt = null }) {
  // (the straight's side: from the mitre's outer point to the curve end, then half the depth on along the straight -- and
  // its inner side at least half the depth, the mitre leaning along it)
  const tS = Po.at(Po.nearest(mitre.P)).t, lean = Math.abs((mitre.M.x - mitre.I.x) * tS.x + (mitre.M.y - mitre.I.y) * tS.y);
  let toP = Po.nearest(mitre.P) - Po.nearest(mitre.M); while (toP > Po.per / 2) toP -= Po.per; while (toP <= -Po.per / 2) toP += Po.per;
  const ls = lsAt != null ? lsAt : Math.max(depth, Math.abs(toP) + depth / 2, lean + depth / 2), A = (q) => Math.abs(signedArea(q)), span = (lc) => (curveHi ? [r - ls, r + lc] : [r - lc, r + ls]);
  const gap = (lc) => { const [a, b] = span(lc), sl = fanSlabOf(Po, outer, openingEdge, depth, toS((a + b) / 2), b - a), h = sl && splitAtMitre(sl.polygon, mitre, J, depth); return h ? A(h[1]) - A(h[0]) : null; };
  let a = 0.75 * depth, b = 3 * depth;
  const gb = gap(b);
  if (gb == null || gb < 0) return span(gb == null ? ls : b);
  const ga = gap(a);
  if (ga != null && ga >= 0) return span(a);
  for (let k = 0; k < 16; k++) { const m = (a + b) / 2, g = gap(m); if (g != null && g >= 0) b = m; else a = m; }
  return span(b);
}
/** Pure (curve-end-wider, an S-bend's shared curve stone -- fitStones shareTurn): the stretch its two straights' stones take
 *  to be about its size (pairSize 'area', Fred 2026-12-31 "same size as their partner") -- [the lower pair's r0, the higher
 *  pair's r1]: the curve stone cut from one slab at both mitres (`ma` at r `ra`, `mb` at `rb`), each straight's side as
 *  long as makes its stone that stone's area, up to 4 x the depth; null: a cut misses. Only ever grown from (fitStones). */
export function shareSizesOf({ ma, mb, ra, rb, Po, outer, openingEdge, depth, J, toS }) {
  const A = (q) => Math.abs(signedArea(q)), slab = (r0, r1) => { const sl = fanSlabOf(Po, outer, openingEdge, depth, toS((r0 + r1) / 2), r1 - r0); return sl && sl.polygon; };
  const w = slab(ra - depth, rb + depth), x = w && splitAtMitre(w, ma, J, depth), y = x && splitAtMitre(x[1], mb, J, depth);
  if (!y) return null;
  const T = A(y[1]);
  const len = (m, r, hi) => { // (hi: the straight on the higher r)
    const at = (ls) => { const q = slab(hi ? r - depth : r - ls, hi ? r + ls : r + depth), h = q && splitAtMitre(q, m, J, depth); return h ? A(h[0]) : null; };
    let lo = depth / 4, up = 4 * depth;
    const top = at(up);
    if (top == null || top < T) return up;
    for (let k = 0; k < 16; k++) { const mid = (lo + up) / 2, v = at(mid); if (v != null && v >= T) up = mid; else lo = mid; }
    return up;
  };
  return [ra - len(ma, ra, false), rb + len(mb, rb, true)];
}
/** Pure: where the contour `primitives` turns the other way -- each point two arcs meet, one bending toward the band
 *  `archOuter` and the other away (an S-bend's inflection) -- as Po parameters (fitStones noMerge.turns, through `toR`). */
export function contourTurnsOf(primitives, Po, archOuter) {
  const out = [], conv = (arc, p) => { const dx = arc.cx - p.x, dy = arc.cy - p.y, l = Math.hypot(dx, dy) || 1; return pointInPolygon(p.x + (dx / l) * 1e-3, p.y + (dy / l) * 1e-3, archOuter); };
  for (let k = 0; k < primitives.length; k++) {
    const a = primitives[k], b = primitives[(k + 1) % primitives.length];
    if (a.type !== 'arc' || b.type !== 'arc') continue;
    const p = endsOf(a)[1];
    if (conv(a, p) !== conv(b, p)) out.push(Po.nearest(p));
  }
  return out;
}
/** Pure: how far along the outer edge Po (its own direction, signed) the mitre's outer point M stands from the curve end
 *  at `sp` -- the two stones are each about the depth either side of M, not of the curve end (a curve tighter than the band
 *  puts M well down it: measured from the curve end, the curve's stone was a wedge to the inner corner). 0: no mitre. */
export function mitreShiftOf(mitre, Po, sp) {
  if (!mitre) return 0;
  let d = Po.nearest(mitre.M) - sp;
  while (d > Po.per / 2) d -= Po.per;
  while (d <= -Po.per / 2) d += Po.per;
  return d;
}
/** Pure: `polygon` (a curve-end stone) cut at its `mitre` (curveEndMitreOf) a joint wide -- [the straight's stone, the
 *  curve's stone], or null (the mitre misses it, or leaves either side under a tenth of the depth squared: one stone). */
export function splitAtMitre(polygon, mitre, J, depth) {
  if (!mitre || !polygon || polygon.length < 3) return null;
  const { I, d, ref } = mitre, nn = { x: -d.y, y: d.x }, sg = (ref.x - I.x) * nn.x + (ref.y - I.y) * nn.y >= 0 ? 1 : -1;
  const clip = (poly, s) => { // keep s * (nn . (x - I)) >= J / 2 (Sutherland-Hodgman, one half-plane)
    const f = (v) => s * ((v.x - I.x) * nn.x + (v.y - I.y) * nn.y) - J / 2, out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
    }
    return out;
  };
  const halves = [clip(polygon, sg), clip(polygon, -sg)];
  if (halves.some((h) => h.length < 3 || Math.abs(signedArea(h)) < 0.1 * depth * depth)) return null;
  return halves;
}
/** Pure (curve-end-wider, fitStones' join): a slab `polygon` cut at the joint `joinAt` (r; `toS` r -> s on the outer edge
 *  Po) square to the edge -- [the pair's side (pairHi: the higher r), the joined stone's side]; null: a miss or a sliver. */
export function splitAtJoin(polygon, { Po, toS, joinAt, pairHi, J, depth }) {
  const s = toS(joinAt), p = Po.at(s).p, t = Po.trueTan ? Po.tan(s) : Po.at(s).t, ref = Po.at(toS(joinAt + (pairHi ? 1 : -1) * depth / 2)).p;
  return splitAtMitre(polygon, { I: p, d: { x: -t.y, y: t.x }, ref }, J, depth);
}
/** Pure (curve-end-wider, fitStones' join): a slab `polygon` over a mitred pair and the stone it meets (joinAt: the joint's
 *  r, `toS` r -> s on the outer edge Po; pairHi: the pair on the higher r) cut at that joint, square to the edge, and the
 *  pair's part at its `mitre` -- [{ polygon, corner: true }, { polygon, mitre: 'straight' }, { polygon, mitre: 'curve' }];
 *  null: a cut misses or leaves a sliver (splitAtMitre). */
export function splitJoined(polygon, { Po, toS, joinAt, pairHi, mitre, J, depth }) {
  const cut = splitAtJoin(polygon, { Po, toS, joinAt, pairHi, J, depth });
  const two = cut && splitAtMitre(cut[0], mitre, J, depth);
  return two ? [{ polygon: cut[1], corner: true }, { polygon: two[0], mitre: 'straight' }, { polygon: two[1], mitre: 'curve' }] : null;
}
/** Pure (curve-end-wider): a mitred pair's least lengths along the outer edge from its mitre r, each side ({ mmLo, mmHi };
 *  `cs` +1: the curve on the higher r) -- the curve's `mc` (curveEndCurveMin), the straight's mitreMin `mm`, and the straight's stone at least as long as its mitre leans along
 *  the straight (|(M - I) . t|, t the straight's direction at the curve end `jt`) plus `minEnd` (Fred's short grain): its
 *  inner side never shrinks to a point (MEASURED template_1 9x12 1 in, Arch keystone all around: a snapped straight's stone
 *  a triangle to the inner corner). */
export function mitreSidesOf(mitre, Po, jt, cs, mm, minEnd, mc = mm) {
  const t = Po.at(Po.nearest(jt.p)).t, lean = mitre ? Math.abs((mitre.M.x - mitre.I.x) * t.x + (mitre.M.y - mitre.I.y) * t.y) : 0;
  // (a fillet's mitre, the rule's fillet 'bisector': measured exactly -- the outer edge round the fillet from M to the curve
  // end, then on until the straight's inner side is half the band's depth past the mitre's inner point (MEASURED claude 64
  // 10x14 bead: lean + minEnd left the inner side 0.17 in, a wedge))
  let s = Math.max(mm, lean + minEnd);
  if (mitre && mitre.fillet) {
    let a = Po.nearest(mitre.P) - Po.nearest(mitre.M); while (a > Po.per / 2) a -= Po.per; while (a <= -Po.per / 2) a += Po.per;
    const past = Math.max(0, -((mitre.I.x - mitre.P.x) * jt.into.x + (mitre.I.y - mitre.P.y) * jt.into.y)), across = Math.abs((mitre.M.x - mitre.I.x) * t.y - (mitre.M.y - mitre.I.y) * t.x);
    s = Math.max(mm, Math.abs(a) + past + Math.max(minEnd, across / 2));
  }
  return { ...(cs === 1 ? { mmLo: s, mmHi: mc } : { mmLo: mc, mmHi: s }), ...(mitre && mitre.fillet ? { fillet: true } : {}) };
}
/** `rule`'s least curve stone of a mitred pair as a share of the depth (curveMinShare; else mitreMinShare). */
export const curveEndCurveMin = (rule) => (curveEndMitres(rule) && (CURVE_END_STONE_RULES[rule].curveMinShare || CURVE_END_STONE_RULES[rule].mitreMinShare)) || 0;
/** Pure (curve-end-wider, an S-bend's two curve stones that meet at one joint): the joint as a mitre -- from the outer edge
 *  Po's turn at `sTurn` to the nearest point of the inner edge Pi, `ref` the outer edge at `sRef` (the first stone's side).
 *  The normal there can miss the band's inner side where it is tighter than the band's depth (MEASURED T2 9x12 1 in: a
 *  needle down the jamb); the nearest point of the inner edge never does. */
export function turnMitreOf(Po, Pi, sTurn, sRef) {
  const T = Po.at(sTurn).p, I = Pi.at(Pi.nearest(T)).p, l = Math.hypot(T.x - I.x, T.y - I.y) || 1;
  return { I, M: T, d: { x: (T.x - I.x) / l, y: (T.y - I.y) / l }, ref: Po.at(sRef).p };
}
/** Pure (curve-end-wider): the fitted stones (fitStones) two curve stones of which meet at one joint (abutHi / abutLo, an
 *  S-bend too short for both and a brick) -- each such pair cut from ONE slab over both (`slabOf(r0, r1)`: a polygon or
 *  null): at each pair's own mitre (`mitreOf(g)`) and between the two curve stones along the joint at the turn (`turnOf(r,
 *  rRef)`: turnMitreOf). Where that joint would meet the inner edge nearer a mitre's inner corner than Fred's short grain
 *  (FAN_MIN_TIP_OF_HEIGHT x `brickH`: the curve stone a wedge to it -- MEASURED T2 9x12 1 in, 0.06 in) the two curve ends
 *  share ONE curve stone between their straights' stones instead. A Map: group -> { polygon (the pair's stretch, for
 *  clearing), pieces: [{ polygon, mitre: 'straight' | 'curve' }] }; a pair whose slab or cuts fail is absent (as before). */
export function abutPairsOf(groups, { slabOf, turnOf, mitreOf, joinOf = null, J, depth, brickH }) {
  const out = new Map(), minEnd = FAN_MIN_TIP_OF_HEIGHT * brickH, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // (a group joined to a corner or fixed stone at one joint -- fitStones' join, `joinAt` -- is that stone's piece cut off
  // first, square at the joint: `joinOf(group, polygon)` -> [the pair's side, the joined stone's]; Fred 2026-12-31, advisor:
  // the S-bend's shared curve stone and a straight joined to its corner stone at once, template_2)
  const lone = (x) => x.parts.length === 1 || (x.joinAt != null && !!joinOf);
  const peel = (x, q) => { if (!q || x.joinAt == null) return q && { rest: q, corner: [] }; const c = joinOf(x, q); return c && { rest: c[0], corner: [{ polygon: c[1], corner: true }] }; };
  for (let i = 0; i + 1 < groups.length; i++) {
    const g = groups[i], h = groups[i + 1];
    if (!(g.abutHi && h.abutLo) || !lone(g) || !lone(h)) continue;
    const whole = slabOf(g.r0, h.r1), mg = mitreOf(g), mh = mitreOf(h), t = turnOf((g.r1 + h.r0) / 2, (g.r0 + g.r1) / 2);
    if (!whole || !mg || !mh) continue;
    const share = () => { // one curve stone for both
      const pg = peel(g, whole), ph = pg && peel(h, pg.rest);
      const x = ph && splitAtMitre(ph.rest, mg, J, depth), y = x && splitAtMitre(x[1], mh, J, depth);
      if (!y) return false;
      out.set(g, { polygon: whole, pieces: [...pg.corner, { polygon: x[0], mitre: 'straight' }, { polygon: y[1], mitre: 'curve' }] });
      out.set(h, { polygon: whole, pieces: [{ polygon: y[0], mitre: 'straight' }, ...ph.corner] });
      return true;
    };
    const meet = () => { // two curve stones meeting at the turn
      const cut = splitAtMitre(whole, t, J, depth), pg = cut && peel(g, cut[0]), ph = cut && peel(h, cut[1]);
      const hg = pg && splitAtMitre(pg.rest, mg, J, depth), hh = ph && splitAtMitre(ph.rest, mh, J, depth);
      if (!hg || !hh) return false;
      for (const [x, q, two, pc] of [[g, cut[0], hg, pg.corner], [h, cut[1], hh, ph.corner]]) out.set(x, { polygon: q, pieces: [...pc, { polygon: two[0], mitre: 'straight' }, { polygon: two[1], mitre: 'curve' }] });
      return true;
    };
    // (the turn's joint near a mitre's inner corner: shared; else meeting -- or shared, when a curve stone would be lost to
    // its neighbour's: a mitre that reaches the outer edge near the turn, claude 13's S-bend)
    // (fitStones' shareTurn: too short for two curve stones their straights' size -- shared)
    if (g.shareTurn || h.shareTurn) { if (!share()) meet(); } else if (far(t.I, mg.I) < minEnd || far(t.I, mh.I) < minEnd) share(); else if (!meet()) share();
  }
  return out;
}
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
    // (a mitred pair: each stone kept mitreMin long from its mitre, `mm`; an end abutting the next pair's is not moved)
    const cm = c.mt != null ? c.mt : ce, m0 = c.mt != null ? c.mm || 2 * J : 2 * J;
    const mLo = c.mmLo != null ? c.mmLo : m0, mHi = c.mmHi != null ? c.mmHi : m0; // (each side's least: mitreSidesOf)
    const e0 = c.abutLo || c.joinCurve === 'hi' ? [] : [o0 !== c.r0 && o0 >= lo - 1e-9 ? o0 : null, i0 !== c.r0 && i0 <= cm - mLo ? i0 : null].filter((v) => v != null);
    const e1 = c.abutHi || c.joinCurve === 'lo' ? [] : [o1 !== c.r1 && o1 <= hi + 1e-9 ? o1 : null, i1 !== c.r1 && i1 >= cm + mHi ? i1 : null].filter((v) => v != null);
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
export const TANGENT_BLEND_DEG = 15; // polyParam tan: two chords turning less than this sample one curve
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
  /** The edge's tangent at sv, true to the curve it samples (curve-end-wider: a stone's side square to the contour): between
   *  two chords' middles turning under TANGENT_BLEND_DEG it turns with them (a sampled arc: its true tangent, where the chord
   *  is up to half a step off -- MEASURED claude 64 4.5x6.5, a stone's radial face 4.2 deg off, its closer tapered); a sharper
   *  turn is a corner: the chord's own. */
  const tan = (sv) => {
    sv = wrap(sv);
    let i = 0;
    while (i < M.length - 1 && cum[i + 1] < sv) i++;
    const l = cum[i + 1] - cum[i];
    if (!(l > 0)) return at(sv).t;
    const mid = cum[i] + l / 2, j = sv < mid ? (i - 1 + M.length) % M.length : (i + 1) % M.length;
    const lj = cum[j + 1] - cum[j];
    if (!(lj > 0)) return at(sv).t;
    const ti = at(mid).t, tj = at(cum[j] + lj / 2).t, dot = ti.x * tj.x + ti.y * tj.y;
    if (dot < Math.cos((TANGENT_BLEND_DEG * Math.PI) / 180)) return ti;
    // (within half the shorter chord of their shared vertex: halfway to the other's at the vertex -- a long straight beside
    // a sampled curve keeps its own tangent all along but that bit)
    const h = Math.min(l, lj) / 2, dv = sv < mid ? sv - cum[i] : cum[i + 1] - sv;
    if (!(dv < h)) return ti;
    const u = 0.5 * (1 - dv / h), x = ti.x * (1 - u) + tj.x * u, y = ti.y * (1 - u) + tj.y * u, n = Math.hypot(x, y) || 1;
    return { x: x / n, y: y / n };
  };
  return { per, wrap, at, nearest, sub, tan };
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
  const { p } = Po.at(sv), t = Po.trueTan ? Po.tan(sv) : Po.at(sv).t; let n = { x: -t.y, y: t.x }; // (trueTan: under the mitre rule)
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
export function curveEndStoneSpan(rule, { r, len, t, into, toS, Po, archOuter, depth, J, mitre = null, openingEdge = null }) {
  // (curve-end-wider, the rule's mitre and pairSize 'area': the pair about its mitre, each stone about the same size)
  if (mitre && openingEdge && into && curveEndMitres(rule) && CURVE_END_STONE_RULES[rule].pairSize === 'area') return mitredSidesOf(rule, { mitre, Po, outer: archOuter, openingEdge, depth, J, r, toS, curveHi: t.x * into.x + t.y * into.y >= 0 });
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
// (curve-end-wider: the arcs of the curve that starts at arc `k`, walking `step` to the next straight -- curveEndMitreOf picks
// its centre among them)
function curveArcsOf(primitives, k, step) {
  const out = [];
  for (let n = 0, i = k; n < primitives.length && primitives[i].type === 'arc'; n++, i = (i + step + primitives.length) % primitives.length) out.push({ x: primitives[i].cx, y: primitives[i].cy, r: primitives[i].r, ends: endsOf(primitives[i]) });
  return out;
}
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
    else if ((a.type === 'arc') !== (b.type === 'arc')) out.push({ p, kind: 'curveEnd', into: b.type === 'arc' ? tb : { x: -ta.x, y: -ta.y }, arcs: curveArcsOf(primitives, b.type === 'arc' ? (k + 1) % primitives.length : k, b.type === 'arc' ? 1 : -1) });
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
    const keep = Math.max(noMerge.minAlong, 0), fits = noMerge.fits || (() => true), mm = noMerge.mitreMin || 0;
    // (mitred pairs, curve-end-wider: `mt` the mitre's r, `cs` the curve's side, +1 = higher r) two curve ends whose curves
    // face each other: each curve stone shortened to leave a whole brick between, down to mitreMin; shorter still, the two
    // meet at one joint midway (abutHi / abutLo: kept so, never snapped apart)
    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1];
      if (a.side !== b.side || a.mt == null || b.mt == null || a.cs !== 1 || b.cs !== -1 || b.r0 - a.r1 >= fit) continue;
      const room = b.mt - a.mt;
      const ma = a.mmHi != null ? a.mmHi : mm, mb = b.mmLo != null ? b.mmLo : mm; // (each curve stone's least, mitreSidesOf)
      // (Fred 2026-12-31, "same size as their partner" -- advisor, on claude 13's precedent: a short S-bend whose two curve
      // stones, a whole brick between them, would each get under half the length that makes it its straight's size
      // (noMerge.balance) is ONE curve stone shared by both ends -- abutPairsOf share)
      const sa = noMerge.balance && noMerge.balance(a), sb = noMerge.balance && noMerge.balance(b);
      if (sa && sb && (room - fit) / Math.max(1e-9, (sa[1] - a.mt) + (b.mt - sb[0])) < 0.5) {
        const turn = (noMerge.turns || []).filter((t) => t > a.mt + J && t < b.mt - J).sort((u, v) => Math.abs(u - (a.mt + b.mt) / 2) - Math.abs(v - (a.mt + b.mt) / 2))[0];
        const mid = turn != null ? turn : (a.mt + b.mt) / 2;
        Object.assign(a, { r1: mid - J / 2, abutHi: true, shareTurn: true }); Object.assign(b, { r0: mid + J / 2, abutLo: true, shareTurn: true });
        // (each straight's stone grown to the shared curve stone's size -- room taken from its neighbours below, the corner's leg
        // down to its least or one joint with it, as any pair's; template_2 9x12: 1.25 / 2.69 and 1.04 / 2.69 before)
        const gz = noMerge.shareSizes && noMerge.shareSizes(a, b);
        if (gz) { a.r0 = Math.min(a.r0, gz[0]); b.r1 = Math.max(b.r1, gz[1]); }
        continue;
      }
      if (room - fit >= ma + mb) { const h = (room - fit - ma - mb) / 2; a.r1 = Math.min(a.r1, a.mt + ma + h); b.r0 = Math.max(b.r0, b.mt - mb - h); }
      else if (room - fit >= 2 * mm) { const h = (room - fit) / 2; a.r1 = Math.min(a.r1, a.mt + h); b.r0 = Math.max(b.r0, b.mt - h); } // (no room for that: mitreMin)
      else {
        const turn = (noMerge.turns || []).filter((t) => t > a.mt + J && t < b.mt - J).sort((u, v) => Math.abs(u - (a.mt + b.mt) / 2) - Math.abs(v - (a.mt + b.mt) / 2))[0];
        const mid = turn != null ? turn : (a.mt + b.mt) / 2;
        Object.assign(a, { r1: mid - J / 2, abutHi: true }); Object.assign(b, { r0: mid + J / 2, abutLo: true });
      }
    }
    const leg = (c, hiEnd) => (c.at != null && !c.ce ? Math.max(0, hiEnd ? c.r1 - (c.at + minLeg) : c.at - minLeg - c.r0) : 0);
    // (c's end facing its neighbour moved t off it -- hiEnd: its r1 down -- within [lo, hi], the other neighbours' room)
    const move = (c, hiEnd, t, lo, hi) => {
      if (!c.ce || !(t > 0)) return 0;
      if (c.mt != null) { // (a mitred pair: shortened at that end, never slid -- down to mitreMin from its mitre)
        // (each side's least, mitreSidesOf -- with too little room for it, down to mitreMin, as before)
        let end = hiEnd ? Math.max(c.r1 - t, c.mt + (c.mmHi != null ? c.mmHi : mm)) : Math.min(c.r0 + t, c.mt - (c.mmLo != null ? c.mmLo : mm));
        if (hiEnd ? end > c.r1 - t + 1e-9 : end < c.r0 + t - 1e-9) end = hiEnd ? Math.max(c.r1 - t, Math.min(end, c.mt + mm)) : Math.min(c.r0 + t, Math.max(end, c.mt - mm));
        const taken = hiEnd ? c.r1 - end : end - c.r0;
        if (!(taken > 1e-9)) return 0;
        if (hiEnd) c.r1 = end; else c.r0 = end;
        return taken;
      }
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
      if (a.side !== b.side || !(need > 0) || !(a.ce || b.ce) || (a.abutHi && b.abutLo)) continue;
      // (curve-end-wider, noMerge.join -- Fred 2026-12-31, "same size as their partner": a mitred pair's
      // straight stone facing a corner or fixed stone, too close for its least with a whole brick between even the corner's leg
      // at its least, takes the room and meets that stone at one joint -- the corner's leg giving down to its least for it --
      // and its curve stone is sized to match (noMerge.balance); one group, joinAt the joint)
      if (noMerge.join) {
        const pair = a.ce && a.mt != null && a.cs === -1 && !b.ce && !b.polygon && (b.fixed || b.at != null) ? a : b.ce && b.mt != null && b.cs === 1 && !a.ce && !a.polygon && (a.fixed || a.at != null) ? b : null;
        if (pair) {
          const other = pair === a ? b : a, hiEnd = pair === a, lg = leg(other, !hiEnd);
          const want = hiEnd ? Math.max(pair.r1, pair.mt + (pair.mmHi != null ? pair.mmHi : mm)) : Math.min(pair.r0, pair.mt - (pair.mmLo != null ? pair.mmLo : mm));
          const reach = hiEnd ? other.r0 + lg - fit : other.r1 - lg + fit;
          if (hiEnd ? reach < want - 1e-9 : reach > want + 1e-9) {
            if (hiEnd) { if (want + J > other.r0) other.r0 = Math.min(want + J, other.r0 + lg); pair.r1 = other.r0 - J; }
            else { if (want - J < other.r1) other.r1 = Math.max(want - J, other.r1 - lg); pair.r0 = other.r1 + J; }
            Object.assign(pair, { joinTo: other, joinAt: hiEnd ? pair.r1 + J / 2 : pair.r0 - J / 2 });
            const sp = noMerge.balance && noMerge.balance(pair), p = st[i - 1], n = st[i + 2];
            // (grown up to a whole brick off its neighbour; against a curve-end pair whose curve then snaps in a course, the two
            // share the room -- MEASURED three_band 10x14: 2.73 / 3.13 and 1.60 / 2.01, where held off for the upper's snap the
            // lower stayed 2.15 / 3.13)
            const lo = p && p.side === pair.side ? p.r1 + fit : -Infinity, hi = n && n.side === pair.side ? n.r0 - fit : Infinity;
            if (sp && hiEnd) pair.r0 = Math.min(pair.r0, Math.max(sp[0], lo));
            if (sp && !hiEnd) pair.r1 = Math.max(pair.r1, Math.min(sp[1], hi));
            continue;
          }
        }
      }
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
    if (m && m.side === c.side && (m.joinTo === c || c.joinTo === m)) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts], joinAt: (m.joinTo === c ? m : c).joinAt, joinCurve: m.joinTo === c ? 'lo' : 'hi', ...(c.joinTo === m ? { abutHi: c.abutHi, shareTurn: c.shareTurn } : {}) }); // (curve-end-wider: a joined pair, one group)
    else if (m && m.side === c.side && c.r0 - m.r1 < fit - 1e-9 && !(noMerge && (m.ce || c.ce))) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts] });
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
export function planCurveEndStones({ primitives, outer, openingEdge, depth, fixed = [], L, J, len = CURVE_END_STONE_IN, rule = null, runs = null, brickH = L / 3 }) {
  const joints = contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd');
  if (!joints.length || !outer || outer.length < 3) return [];
  const Po = { ...polyParam(outer), trueTan: curveEndMitres(rule) }, h = len / 2; // (the mitre rule's stones: sides square to the true curve, polyParam tan)
  const spans = fixed.map((poly) => edgeSpanOf(Po, poly, J / 2)).filter(Boolean).map((sp) => ({ ...sp, fixed: true }));
  const ends = joints.map((jt) => {
    const s0 = Po.nearest(jt.p), mitre = curveEndMitreOf(rule, jt, Po, outer, openingEdge, depth), s = Po.wrap(s0 + mitreShiftOf(mitre, Po, s0)), [a, b] = curveEndStoneSpan(rule, { r: s, len, t: Po.at(s).t, into: jt.into, toS: Po.wrap, Po, archOuter: outer, depth, J, mitre, openingEdge });
    return { s0: Po.wrap(a), len: b - a, p: jt.p, at: s, jt };
  });
  // (curve-end-wider, the rule's mitre: the pair's mitre at r `mt`, its curve on the side `cs`, each side's least, mitreSidesOf)
  const mitredCand = (mt, cs, jt) => { const mm = curveEndMitreMin(rule) * depth; return { mt, cs, mm, ...mitreSidesOf(curveEndMitreOf(rule, jt, Po, outer, openingEdge, depth), Po, jt, cs, mm, FAN_MIN_TIP_OF_HEIGHT * brickH, curveEndCurveMin(rule) * depth) }; };
  // measured from the middle of the widest gap between the stones (no stretch runs over the origin)
  const mids = [...spans, ...ends].map((x) => Po.wrap(x.s0 + x.len / 2)).sort((a, b) => a - b);
  let origin = 0, wide = -1;
  mids.forEach((m, i) => { const n = i + 1 < mids.length ? mids[i + 1] : mids[0] + Po.per, g = n - m; if (g > wide) { wide = g; origin = Po.wrap(m + g / 2); } });
  const rel = (s) => Po.wrap(s - origin);
  const cands = [...spans.map((x) => ({ r0: rel(x.s0), r1: rel(x.s0) + x.len, at: null, side: 0, fixed: true })),
    ...ends.map((x) => {
      if (curveEndLeadOf(rule) == null) { const r = rel(x.s0) + h; return { r0: r - h, r1: r + h, at: r, side: 0, p: x.p }; } // centred (as before)
      const r0 = rel(x.s0), at = r0 + loopSpan(x.s0, Po.wrap(x.at), Po.per), t = Po.at(x.at).t;
      return { r0, r1: r0 + x.len, at, side: 0, p: x.p, ce: true, ceAt: at, jt: x.jt, ...(curveEndMitres(rule) ? mitredCand(at, t.x * x.jt.into.x + t.y * x.jt.into.y >= 0 ? 1 : -1, x.jt) : {}) };
    })];
  // curve-end-wider (the band rule's noMerge / snap): never one stone with a neighbour (moved off it or shortened instead), then
  // the stone's ends on the outer course's joints (`runs`: its pieces; snapStones); absent = as before
  const noMerge = curveEndNoMerge(rule) ? { minAlong: curveEndMinAlongL(rule) * L, fits: curveEndFits(Po, outer, (x) => Po.wrap(origin + x), depth, J), mitreMin: curveEndMitreMin(rule) * depth, turns: contourTurnsOf(primitives, Po, outer).map(rel),
    join: true, balance: (c) => { const mitre = c.jt && curveEndMitreOf(rule, c.jt, Po, outer, openingEdge, depth); return mitre ? mitredSidesOf(rule, { mitre, Po, outer, openingEdge, depth, J, r: c.mt, toS: (x) => Po.wrap(origin + x), curveHi: c.cs === 1, ls: c.cs === 1 ? c.mt - c.r0 : c.r1 - c.mt }) : null; },
    shareSizes: (a, b) => { const ma = a.jt && curveEndMitreOf(rule, a.jt, Po, outer, openingEdge, depth), mb = b.jt && curveEndMitreOf(rule, b.jt, Po, outer, openingEdge, depth); return ma && mb ? shareSizesOf({ ma, mb, ra: a.mt, rb: b.mt, Po, outer, openingEdge, depth, J, toS: (x) => Po.wrap(origin + x) }) : null; } } : null; // (join / balance / shareSizes: fitStones, a fillet pair meeting a fixed stone)
  const jr = curveEndSnaps(rule) && runs && runs.length ? edgeJointsOf(Po, runs, J).map((s) => rel(s)) : null;
  let fitted = fitStones(cands, STONE_FIT, L, J, noMerge);
  if (jr) fitted = snapStones(fitted, jr, (STONE_FIT.fitL || 0) * L + 2 * J, L / 2, J, noMerge && noMerge.fits);
  const out = [], Pi = curveEndMitres(rule) && openingEdge && openingEdge.length >= 3 ? polyParam(openingEdge) : null;
  // (curve-end-wider: an S-bend's two curve stones that meet -- one slab cut at the turn, abutPairsOf)
  const abut = Pi ? abutPairsOf(fitted, { slabOf: (a, b) => { const sl = fanSlabOf(Po, outer, openingEdge, depth, Po.wrap(origin + (a + b) / 2), b - a); return sl && sl.polygon; },
    turnOf: (r, rRef) => turnMitreOf(Po, Pi, Po.wrap(origin + r), Po.wrap(origin + rRef)), mitreOf: (g) => { const jp = g.parts.find((c) => c.jt); return jp ? curveEndMitreOf(rule, jp.jt, Po, outer, openingEdge, depth) : null; },
    joinOf: (g, q) => { const jp = g.parts.find((c) => c.jt); return jp ? splitAtJoin(q, { Po, toS: (x) => Po.wrap(origin + x), joinAt: g.joinAt, pairHi: jp.r0 > g.joinAt, J, depth }) : null; }, J, depth, brickH }) : new Map();
  for (const g of fitted) {
    const own = g.parts.filter((c) => !c.fixed);
    if (!own.length) continue;
    const ab = abut.get(g);
    if (ab) { for (const { polygon, mitre, corner } of ab.pieces) if (!corner) out.push({ polygon, p: own[0].p, merged: false, mitre }); continue; } // (a joined fixed stone's piece: that stone lays itself)
    // the group's stretch less every fixed stone in it and a joint each side: what is left is curve-end stone
    let free = [[g.r0, g.r1]];
    for (const f of g.parts.filter((c) => c.fixed)) {
      free = free.flatMap(([a, b]) => [[a, Math.min(b, f.r0 - J)], [Math.max(a, f.r1 + J), b]]).filter(([a, b]) => b - a > 1e-9);
    }
    for (const [a, b] of free) {
      if (b - a < J) continue; // the fixed stones abut there: nothing left to lay
      const sl = fanSlabOf(Po, outer, openingEdge, depth, Po.wrap(origin + (a + b) / 2), b - a);
      if (!sl) continue;
      // (curve-end-wider, the rule's mitre: a lone curve-end stone is two, the straight's and the curve's)
      const two = own.length === 1 && own[0].jt && (g.parts.length === 1 || g.joinAt != null) ? splitAtMitre(sl.polygon, curveEndMitreOf(rule, own[0].jt, Po, outer, openingEdge, depth), J, depth) : null;
      if (two) two.forEach((polygon, k) => out.push({ polygon, p: own[0].p, merged: false, mitre: k ? 'curve' : 'straight' }));
      else out.push({ polygon: sl.polygon, p: own[0].p, merged: g.parts.length > 1 });
    }
  }
  return out;
}
