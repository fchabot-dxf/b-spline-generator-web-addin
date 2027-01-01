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
import { hullOf, polygonIntersection, polygonDifference, signedArea, loopSpan, sameParam, PARAM_TIE_IN, pointInPolygon, offsetPathInward, inwardSignFor } from './geometry.js';
import { FAN_MIN_TIP_OF_HEIGHT } from './fan-centre.js'; // (curve-end-wider: a straight stone's short grain, mitreSidesOf)
import { CORNER_STONE_RULES } from './primitive-ribbon.js'; // corner-stones-full-size: the corner stones' sliver width (cornerStoneSliverW)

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
  // straight band meets the curved one -- 'turn' (Fred 2026-12-31, his red lines: "l'onglet entre deux pierres doit etre en
  // ligne avec le centre de la courbe"; then: no square butt joint on a curve, always mitred): on the radius of the curve
  // end's own arc at half its sweep, at most turnMaxDeg into it, through that arc's centre, across the band
  // (curveEndMitreOf, turnMitreAt) -- a joint between them (splitAtMitre); the straight one's far face a course joint, the curve one's a
  // ring joint (radial: the contour's normal). pairSize 'area' (Fred: "les deux pierres devraient etre de meme forme, ou
  // presque" -- not twins, one curved and one straight, but about the same size): the straight one the depth long, the
  // curve one as long as makes it about the straight one's area (mitredSidesOf); curveMinShare: the curve one shortened
  // down to this share of the depth (its inner side flares on a waist: MEASURED claude 64 4.5, 0.5 left no brick between
  // the waist's two, they met and each was twice the straight's). Each takes its Corners pick's face and its family's Ornaments
  // pick (ornament-families.js: the straight one Blocks, the curve one Curve stones). mitreMinShare: each at least this share of the depth along the outer edge when a neighbour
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
  // (a fillet -- a rounding tighter than the band is deep, its centre inside the band, as template_10's waist -- is the
  // turn's own case: Fred drew it on the three_band 10x14 waist, MEASURED 36.3 deg, the fillet's mid-angle radius; the
  // radius through the curve end itself, square to the straight, read as a butt joint: claude 13, template_2 gauged)
  // (a gentle curve end fans, always -- even in a short S beside a tight one: Fred 2026-12-31 on template_2 9x12 gauged's
  // upper curve, R/depth 1.35, "should the curve really have stone there" -- no; the tight end's curve stone ends on the
  // fan's radial joint)
  // endClear: a curve stone ending at its tight arc's end (curveEndMitreOf E) whose arc's centre is in the band has its face
  // there moved on, radial to the gentle arc, till it misses that centre by endClear x the depth (no pie slice to a point)
  // pairMax: a lone pair, or a met pair's straight, whose stones are over pairMax x each other's area has the larger one
  // shortened toward its mitre (fitStones balancePair) and no snap takes it back out (snapStones)
  // tightMax (Fred 2026-12-31, "add curve miter block only at a certain tightness of radius ... other than that the brick
  // fan"): a curve end takes its stones only where its curve is tight -- the band's tighter edge's radius (the inner edge,
  // R - depth, where the arc's centre is on the band's side; else the outer edge, R) under tightMax x the depth; at or over
  // it the ring bricks fan round the curve (curveEndLays). 0.5: a radial ring brick's narrow end is r / (r + 1) of its wide
  // one (r = that radius / depth), so under 0.5 it is under a third -- Fred's short grain (FAN_MIN_TIP_OF_HEIGHT), a needle
  band: Object.freeze({ ref: 'depth', scale: 2, lead: 0.5, fullDepth: true, joinClear: true, motifUp: 'inward', noMerge: true, minAlongL: 0.25, snap: true, mitre: 'turn', turnMaxDeg: 45, pairSize: 'area', mitreMinShare: 0.5, curveMinShare: 0.4, tightMax: 0.5, pairMax: 2, absorbSlivers: 1.1, endClear: 0.25, fallback: 'bandFan' }),
  // fallback (Fred 2026-12-31 via the advisor: a board the lay before laid must still lay): an arch none of whose rungs lays
  // with its rule's stones lays with its `fallback` rule -- 'bandFan': the band rule with no curve-end stone, every curve
  // end's ring bricks fanning (MEASURED template_19 9x12 / 10x14 all around: no rung laid with them); that failing too, as
  // before (no rule: arch-surround.js layArch)
  bandFan: Object.freeze({ ref: 'depth', scale: 2, lead: 0.5, fullDepth: true, joinClear: true, motifUp: 'inward', noMerge: true, minAlongL: 0.25, snap: true, mitre: 'turn', turnMaxDeg: 45, pairSize: 'area', mitreMinShare: 0.5, curveMinShare: 0.4, tightMax: -Infinity, pairMax: 2, absorbSlivers: 1.1, endClear: 0.25 }),
});
/** `rule`'s least mitred-stone length as a share of the depth (CURVE_END_STONE_RULES mitreMinShare; 0: none). */
export const curveEndMitreMin = (rule) => (curveEndMitres(rule) && CURVE_END_STONE_RULES[rule].mitreMinShare) || 0;
/** Whether `rule` lays each curve end as two mitred stones (CURVE_END_STONE_RULES mitre). */
export const curveEndMitres = (rule) => !!(CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].mitre);
/** Pure (curve-end-wider, the rule's mitre): the mitre of the curve end `jt` (contourJoints) of the band `archOuter` (its
 *  outer edge Po, `openingEdge` its inner edge, `depth` deep) -- { I (on the inner edge), M (on the outer), d (unit, I -> M),
 *  ref (a point on the straight's side), c (the arc's centre), turn: true } -- 'turn': turnMitreAt; null: no mitre. */
export function curveEndMitreOf(rule, jt, Po, archOuter, openingEdge, depth) {
  if (!curveEndMitres(rule) || !jt || !jt.into || !jt.arcs || !jt.arcs.length || !openingEdge || openingEdge.length < 3) return null;
  const p = jt.p; let n = { x: -jt.into.y, y: jt.into.x };
  if (!pointInPolygon(p.x + n.x * 1e-3, p.y + n.y * 1e-3, archOuter)) n = { x: -n.x, y: -n.y };
  const m = turnMitreAt(jt, p, n, archOuter, openingEdge, depth, CURVE_END_STONE_RULES[rule].turnMaxDeg || 45);
  // (`E`: the tight arc's far end where the curve goes on into a gentle arc -- the curve stone ends there, on the radial joint
  // the two arcs share, and the gentle arc fans: Fred 2026-12-31, template_2 9x12 gauged, "should the curve really have stone
  // there" -- mitredSidesOf, curveEndPairOf)
  const [a0, a1] = jt.arcs;
  if (m && a1 && a0.ends && !curveEndLays(rule, { arcs: [a1] }, depth, archOuter)) {
    const [e0, e1] = a0.ends; m.E = Math.hypot(e0.x - p.x, e0.y - p.y) > Math.hypot(e1.x - p.x, e1.y - p.y) ? e0 : e1;
    // (the tight arc's centre in the band -- tighter than the band is deep: a face at E runs through it, as the mitre does, and
    // the curve stone between them is a pie slice to a point -- MEASURED template_2 9x12 banded, a 1.7 x short-grain needle:
    // then the face moves on into the gentle arc, radial to it, till it misses that centre by endClear x the depth)
    const k = CURVE_END_STONE_RULES[rule].endClear || 0, c = { x: a0.x, y: a0.y };
    if (k > 0 && pointInPolygon(c.x, c.y, archOuter) && a0.r - depth < k * depth) { // (its centre in the band, or its inner edge tighter than endClear x the depth)
      const sE = Po.nearest(m.E), dir = (() => { let v = sE - Po.nearest(m.M); while (v > Po.per / 2) v -= Po.per; while (v <= -Po.per / 2) v += Po.per; return v >= 0 ? 1 : -1; })();
      const miss = (sv) => { const q = Po.at(sv), t = Po.trueTan && Po.tan ? Po.tan(sv) : q.t; return Math.abs((c.x - q.p.x) * t.x + (c.y - q.p.y) * t.y); };
      for (let x = 0, step = depth / 40; x <= 2 * depth; x += step) { const sv = Po.wrap(sE + dir * x); if (miss(sv) >= k * depth) { m.E = Po.at(sv).p; break; } }
    }
  }
  return m;
}
/** Pure (curve-end-wider): the stretch of fan beside a curve stone that ends at its tight arc's end (mitre.E; curveEndMitreOf)
 *  -- { s: E's s on Po, dir: +1 / -1, the way into the fan (away from the mitre), end: the gentle curve's far end, its
 *  length from E along Po } -- or null (no E). */
export function fanStretchOf(mitre, jt, Po) {
  if (!mitre || !mitre.E || !jt || !jt.arcs || jt.arcs.length < 2) return null;
  const sE = Po.nearest(mitre.E), d = (a, b) => { let v = a - b; while (v > Po.per / 2) v -= Po.per; while (v <= -Po.per / 2) v += Po.per; return v; };
  const dir = d(sE, Po.nearest(mitre.M)) >= 0 ? 1 : -1, last = jt.arcs[jt.arcs.length - 1], prev = jt.arcs[jt.arcs.length - 2];
  const [f0, f1] = last.ends, near = (v, a) => Math.min(...a.ends.map((u) => Math.hypot(u.x - v.x, u.y - v.y)));
  const F = near(f0, prev) > near(f1, prev) ? f0 : f1, end = d(Po.nearest(F), sE) * dir;
  return end > 0 ? { s: sE, dir, end } : null;
}
/** Pure (curve-end-wider; Fred 2026-12-31: where the fan meets a tight end's curve stone, "the fan's bricks are sized to fill
 *  the gentle arc exactly: even widths, no sliver, no needle"): `pieces` ({ polygon, bandIndex }) relaid over the stretch
 *  `st` (fanStretchOf) -- each row (bandIndex) from a joint past the stones' face to the gentle curve's far end (past it to
 *  the far face of the course piece that crosses it -- a joint on the straight; short of the next stone by a joint) cut into
 *  as many pieces as its own laid ones' pitch makes, even along Po, each face Po's normal (fanSlabOf: radial on the arc).
 *  `outer`: the band's outer edge polygon (the rows are its inward offsets); `others`: pieces of other lists; a row whose new
 *  pieces fail, or cross a piece or stone left, keeps its pieces. New array. */
export function relayFanStretch(pieces, stones, st, { Po, outer, inner, depth, J, others: more = [], onFace: faceToo = false }) {
  if (!st || !pieces.length || !inner || inner.length < 3) return pieces;
  const A = (q) => Math.abs(signedArea(q)), wr = (x) => { while (x > Po.per / 2) x -= Po.per; while (x <= -Po.per / 2) x += Po.per; return x; };
  // (a vertex is measured along the edge once a relay: its span, its offset and its distance all asked again)
  const sAt = new Map(), nr = (v) => { let r = sAt.get(v); if (r === undefined) { r = Po.nearest(v); sAt.set(v, r); } return r; };
  const off = (v) => wr(nr(v) - st.s) * st.dir, dist = (v) => { const q = Po.at(nr(v)).p; return Math.hypot(q.x - v.x, q.y - v.y); };
  // (a piece's span: its vertices unwrapped from its first -- one far round the loop, opposite E, never spans the whole loop)
  const reach = 2 * depth + st.end, sp = (q) => { const s0 = nr(q[0]), b = off(q[0]), o = q.map((v) => b + st.dir * wr(nr(v) - s0)); return [Math.min(...o), Math.max(...o)]; };
  const stoneSp = stones.map((q) => sp(q)).filter(([a, b]) => b > -depth && a < reach);
  const start = Math.max(0, ...stoneSp.filter(([a]) => a < J).map(([, b]) => b)) + J;
  const nextStone = Math.min(reach, ...stoneSp.filter(([a]) => a >= J).map(([a]) => a)) - J;
  const keyOf = (b) => (b.rowKey != null ? b.rowKey : b.bandIndex), rows = new Map(); // (rowKey: a band of several rows -- the Corners pick)
  const boxOf = (q) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const v of q) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; } return [x0, y0, x1, y1]; };
  const boxesApart = (a, b) => a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1];
  // (only the pieces by the stretch are measured along the contour -- a box round it, the depth and 3 joints wider: every
  // other piece of the frame is far off it, and Po.nearest per vertex of each was most of this relay's time)
  const fanBox = (() => { const b = [Infinity, Infinity, -Infinity, -Infinity], pad = depth + 3 * J; for (let t = -depth; t <= reach + depth / 4; t += depth / 4) { const p = Po.at(Po.wrap(st.s + st.dir * t)).p; b[0] = Math.min(b[0], p.x - pad); b[1] = Math.min(b[1], p.y - pad); b[2] = Math.max(b[2], p.x + pad); b[3] = Math.max(b[3], p.y + pad); } return b; })();
  const byFan = pieces.map((b) => !boxesApart(boxOf(b.polygon), fanBox));
  pieces.forEach((b, i) => {
    if (!byFan[i]) return;
    const [a, z] = sp(b.polygon);
    if (z <= start || a >= Math.min(st.end, nextStone) || z > nextStone + 1e-6 || Math.max(...b.polygon.map(dist)) > depth + 2 * J) return;
    if (!rows.has(keyOf(b))) rows.set(keyOf(b), []);
    rows.get(keyOf(b)).push(i);
  });
  const grow = (q) => offsetPathInward(q, J, -inwardSignFor(q)), inward = inwardSignFor(outer);
  // (a neighbour is grown -- and cut off a piece -- only where their boxes meet, the box a joint wider: MEASURED 77 presets on
  // template_10 9x12, 2.5 s of a 5.7 s total in this relay, every piece of the frame grown and cut off every new piece)
  const grownOf = new Map(), near = (q) => { const b = boxOf(q); return { box: [b[0] - 2 * J, b[1] - 2 * J, b[2] + 2 * J, b[3] + 2 * J], grown: () => { if (!grownOf.has(q)) grownOf.set(q, grow(q)); return grownOf.get(q); } }; };
  let out = pieces.map((b, i) => ({ b, i })); // (the pieces as they stand: a relaid row's new pieces in place of its old)
  for (const [key, idx] of rows) {
    const whole = Math.max(...idx.map((i) => A(pieces[i].polygon)));
    // (a short piece is short beside the row's whole bricks outside the stretch too: a stretch piece that took a cut
    // neighbour's remnant is larger than a whole brick, MEASURED template_2 4.5x6.5 three band, 0.75 bricks: 0.066 beside 0.045
    // bricks, and every whole course brick up the straight then read as short and joined the stretch)
    const beside = Math.max(0, ...pieces.filter((b, i) => keyOf(b) === key && !idx.includes(i)).map((b) => A(b.polygon))), shortUnder = 0.75 * (beside > 0 ? Math.min(whole, beside) : whole);
    // (the short course pieces just past the curve's end, on the straight, join the stretch: its last piece ends on a whole
    // course joint -- MEASURED claude 13: two half courses above the upper curve)
    for (let more2 = true; more2;) {
      const zEnd = Math.max(...idx.map((i) => sp(pieces[i].polygon)[1]));
      const k = pieces.findIndex((b, i) => { if (!byFan[i] || keyOf(b) !== key || idx.includes(i)) return false; const [a, z] = sp(b.polygon); return a >= zEnd - J && a <= zEnd + 3 * J && A(b.polygon) < shortUnder && z <= nextStone + 1e-6; });
      more2 = k >= 0; if (more2) idx.push(k);
    }
    const end = Math.min(nextStone, Math.max(...idx.map((i) => sp(pieces[i].polygon)[1])));
    if (!(end - start > J)) continue;
    const d0 = Math.min(...idx.flatMap((i) => pieces[i].polygon.map(dist))), d1 = Math.max(...idx.flatMap((i) => pieces[i].polygon.map(dist)));
    // (even along the row's own mid line -- Po's stretch is shorter than an inner row's on a curve bending away from the band
    // -- each cut mapped back to Po, whose normal there is the face: radial on the arc, square on the straight)
    const Pm = polyParam(offsetPathInward(outer, (d0 + d1) / 2, inward));
    const tA = Pm.nearest(Po.at(Po.wrap(st.s + st.dir * start)).p), tB = Pm.nearest(Po.at(Po.wrap(st.s + st.dir * end)).p), lenM = wr2(tB - tA, Pm.per), dm = Math.sign(lenM) || 1;
    const n = Math.max(1, Math.round((Math.abs(lenM) + J) / (whole / Math.max(1e-6, d1 - d0) + J))), w = (Math.abs(lenM) - (n - 1) * J) / n;
    const sOf = (t) => Po.nearest(Pm.at(Pm.wrap(tA + dm * t)).p);
    // (each piece: the band between its two faces, less every other piece and stone a joint round -- the row's own bounds, as
    // laid -- the part over the row's old pieces)
    const taken = idx.map((i) => pieces[i].polygon), nb = [...stones, ...more, ...out.filter(({ i }) => !idx.includes(i)).map(({ b }) => b.polygon)].map(near);
    // (each row as first built -- every piece from the edge's normal -- and, only where that is turned down and the caller asks
    // -- `onFace`, the Corners pick: the arch's own rows keep theirs, MEASURED 2 ends a strip 2 - 6 x short grain -- again with its first
    // piece starting on the curve stone's own face: that face is moved off the arc's centre -- endClear -- and the normal leaves
    // a wedge between them, MEASURED template_2 9x12 three band, 1 x bricks: a 0.09 sq in brick 1.1 in long, 0.01 in at its tip.
    // The first piece's stretch then reaches back under the stone, which is cut off it a joint round; a joint's worth more of
    // slack for that joint along the stone's face; a hairline the cuts leave is dropped)
    const was = taken.reduce((t, q) => t + A(q), 0), expect = was + (idx.length - n) * J * (d1 - d0);
    const over = (q) => taken.reduce((t, o) => { const x = polygonIntersection(q, o); return t + (x.length >= 3 ? A(x) : 0); }, 0);
    let made = null;
    for (const onFace of faceToo ? [false, true] : [false]) {
      const tryMade = [];
      for (let k = 0; k < n; k++) {
        const back = onFace && k === 0 ? depth / 2 : 0;
        const sa = sOf(k * (w + J)), sb = sOf(k * (w + J) + w), dl = wr(sb - sa), lo = Po.wrap((dl >= 0 ? sa : sb) - (dl >= 0 ? back : 0)), hi = lo + Math.abs(dl) + back, path = Po.sub(lo, hi);
        const e0 = fanEndOf(Po, outer, lo, 3 * depth), e1 = fanEndOf(Po, outer, hi, 3 * depth), X = segmentCross(e0.p, e0.f, e1.p, e1.f);
        let parts = polygonIntersection([...path, ...(X ? [X] : [e1.f, e0.f])], outer); parts = parts.length >= 3 ? polygonDifference(parts, inner) : [];
        for (const g of nb) parts = parts.flatMap((q) => (q.length < 3 ? [] : boxesApart(boxOf(q), g.box) ? [q] : polygonDifference(q, g.grown())));
        const best = parts.filter((q) => q && q.length >= 3).map((q) => [q, over(q)]).sort((u, v) => v[1] - u[1])[0];
        tryMade.push(best && best[1] > 0.5 * A(best[0]) ? (onFace ? dropHairlines(best[0], depth / 100) : best[0]) : null);
      }
      const now = tryMade.reduce((t, q) => t + (q ? A(q) : 0), 0);
      // (it covers what its old pieces covered -- their area, give or take a joint each for the count's change: no bare ground --
      // and evenly, or it keeps its pieces: a row past a tight arc's centre -- the Corners pick's inner bands -- maps unevenly)
      if (tryMade.some((q) => !q) || Math.abs(now - expect) > 0.02 * was + (onFace ? J * (d1 - d0) : 0) || Math.min(...tryMade.map(A)) < 0.75 * Math.max(...tryMade.map(A))) continue;
      // (and the on-face row has no pointed piece of its own -- two long sides closing under SHARP_DEG -- and its first piece is
      // about as compact as the row's others (a row of one: as its old pieces' best), no strip hanging off it: MEASURED 6 ends of the 1170 sweep where the reach under
      // the stone left a 2 - 6 x short-grain tip, template_2 4.5x6.5 dentil, template_3 9x12 keystone)
      // (nor is its least compact piece less so than the least of the pieces it replaces: a sound row turned down keeps its
      // pieces -- MEASURED template_12 10x14 three band, 1 x bricks, a 1.2 tip before and a 0.17 sq in strip 3.1 x after)
      if (onFace && Math.min(...tryMade.map(compact)) < Math.min(...taken.map(compact))) continue;
      if (onFace && (tryMade.some((q) => pointed(q, depth / 10)) || compact(tryMade[0]) < FACE_COMPACT * (n > 1 ? Math.min(...tryMade.slice(1).map(compact)) : Math.max(...taken.map(compact))))) continue;
      made = tryMade; break;
    }
    if (!made) continue;
    const first = pieces[idx[0]];
    out = [...out.filter(({ i }) => !idx.includes(i)), ...made.map((polygon, k) => ({ b: { ...first, id: `${first.id}~f${k}`, polygon }, i: -1 }))];
  }
  return out.map(({ b }) => b);
}
const SHARP_DEG = 35;
const FACE_COMPACT = 0.8;
/** Pure: how compact `q` is -- its area over its perimeter squared (a disc: 1). */
const compact = (q) => { let per = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; per += Math.hypot(b.x - a.x, b.y - a.y); } return (4 * Math.PI * Math.abs(signedArea(q))) / (per * per || 1); };
/** Pure: whether `q` has a pointed corner -- two sides each over `long` closing under SHARP_DEG. */
const pointed = (q, long) => q.some((v, i) => {
  const p = q[(i + q.length - 1) % q.length], n = q[(i + 1) % q.length], ax = p.x - v.x, ay = p.y - v.y, bx = n.x - v.x, by = n.y - v.y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  return la > long && lb > long && (ax * bx + ay * by) / (la * lb) > Math.cos((SHARP_DEG * Math.PI) / 180);
});
/** Pure: `polygon` less its hairlines -- a tip of one or two vertices (two: under `hair` apart) whose sides double back on
 *  each other, each over 4 x `hair` long: the crack two cuts leave along a face. */
export function dropHairlines(polygon, hair) {
  const un = (u, w) => { const l = Math.hypot(w.x - u.x, w.y - u.y); return l > 4 * hair ? { x: (w.x - u.x) / l, y: (w.y - u.y) / l } : null; };
  for (let pass = 0; pass < 6 && polygon.length > 4; pass++) {
    const n = polygon.length; let drop = null;
    for (let i = 0; i < n && !drop; i++) {
      const p0 = polygon[(i + n - 1) % n], va = polygon[i], vb = polygon[(i + 1) % n], p1 = polygon[(i + 2) % n], u = un(p0, va);
      const one = u && un(va, vb), two = u && Math.hypot(vb.x - va.x, vb.y - va.y) < hair && un(vb, p1);
      if (one && u.x * one.x + u.y * one.y < -0.9995) drop = [i];
      else if (two && u.x * two.x + u.y * two.y < -0.9995) drop = [i, (i + 1) % n];
    }
    if (!drop) break;
    polygon = polygon.filter((_, k) => !drop.includes(k));
  }
  return polygon;
}
const wr2 = (v, per) => { while (v > per / 2) v -= per; while (v <= -per / 2) v += per; return v; };
/** Pure (curve-end-wider): a lone mitred pair's slab `polygon` cut at its `mitre` (splitAtMitre) -- and, where its curve stone
 *  ends at the tight arc's end (mitre.E) and is over the rule's pairMax x the straight's area, that curve stone cut in two on
 *  the radius midway between the mitre and E, across the tight arc only (Fred 2026-12-31, his red line across template_2
 *  9x12 banded's long curve stone). [straight, curve, (curve)] or null. */
export function curveEndPairOf(rule, polygon, mitre, J, depth) {
  const two = splitAtMitre(polygon, mitre, J, depth), R = CURVE_END_STONE_RULES[rule];
  if (!two || !mitre.E || !(R && R.pairMax) || Math.abs(signedArea(two[1])) <= R.pairMax * Math.abs(signedArea(two[0]))) return two;
  const { c, M, E } = mitre, aM = Math.atan2(M.y - c.y, M.x - c.x); let dA = Math.atan2(E.y - c.y, E.x - c.x) - aM;
  while (dA > Math.PI) dA -= 2 * Math.PI; while (dA <= -Math.PI) dA += 2 * Math.PI;
  const th = aM + dA / 2, cut = splitAtMitre(two[1], { I: c, d: { x: Math.cos(th), y: Math.sin(th) }, ref: M }, J, depth);
  return cut ? [two[0], ...cut] : two;
}
/** A curve end's key (its point, to a thousandth): the ends a lay sends back to the lay before (pairSettleOf's fallback). */
export const curveEndKey = (jt) => `${jt.p.x.toFixed(3)},${jt.p.y.toFixed(3)}`;
/** Pure (curve-end-wider, Fred's same-size rule where the pair's own sizing could not reach it -- the advisor's round,
 *  2027-01-01, mirroring "a curve stone over 2x its straight is split by a mitre"): a laid pair's `straight` stone against its
 *  curve partner(s) `curves` (the largest counts) at the curve end `jt` --
 *   - within the rule's pairMax of each other: null, as laid;
 *   - the straight over pairMax x the curve: { near, far } -- the straight cut in two by a joint SQUARE to its run (jt.into),
 *     on the straight run (never across the turn), halving its area (the stone beside the curve never over pairMax x its
 *     partner), `near` the one on the mitre; each half
 *     at least `minAlong` along the run and wide enough for a disc `minW` (Fred's short grain: no sliver);
 *   - no such cut, or the straight under 1 / pairMax of the curve (no room to grow it): { fallback: true } -- that end lays
 *     as the lay before did (a plain stone or the fan: the caller's). */
export function pairSettleOf(rule, straight, curves, jt, { J, depth, minW = 0, minAlong = 0 }) {
  const R = CURVE_END_STONE_RULES[rule], A = (q) => Math.abs(signedArea(q));
  if (!R || !R.pairMax || !jt || !jt.into || !straight || !curves || !curves.length) return null;
  const a = A(straight), c = Math.max(...curves.map(A));
  if (a < c / R.pairMax) return { fallback: true };
  if (a <= R.pairMax * c) return null;
  const il = Math.hypot(jt.into.x, jt.into.y) || 1, u = { x: -jt.into.x / il, y: -jt.into.y / il }; // (along the straight, away from the curve)
  const ts = straight.map((v) => (v.x - jt.p.x) * u.x + (v.y - jt.p.y) * u.y), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const cutAt = (t) => splitAtMitre(straight, { I: { x: jt.p.x + u.x * t, y: jt.p.y + u.y * t }, d: { x: -u.y, y: u.x }, ref: { x: jt.p.x + u.x * (t0 - depth), y: jt.p.y + u.y * (t0 - depth) } }, J, depth);
  const want = Math.min((a - J * depth) / 2, R.pairMax * c * 0.75);
  // (on the straight run only -- from the curve end on: a square joint across the turn is no radius of it, MEASURED template_19
  // 10x14 three band's top, a wedge to a point at the inner edge)
  let lo = Math.max(t0, 0), hi = t1, two = null;
  for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2, h = cutAt(t); if (!h) { if (t - lo < hi - t) lo = t; else hi = t; continue; } two = h; if (A(h[0]) < want) lo = t; else hi = t; }
  const along = (q) => { const x = q.map((v) => (v.x - jt.p.x) * u.x + (v.y - jt.p.y) * u.y); return Math.max(...x) - Math.min(...x); };
  if (!two || A(two[0]) > R.pairMax * c || A(two[0]) < c / R.pairMax || two.some((q) => along(q) < minAlong - 1e-9 || !discFits(q, minW))) return { fallback: true };
  return { near: two[0], far: two[1] };
}
/** Pure: pairSettleOf over a pair's laid `pieces` ([{ polygon, mitre: 'straight' | 'curve', corner }], its curve stone right
 *  after its straight -- splitJoined, abutPairsOf): { pieces } as laid or with the straight cut in two (the far stone no
 *  mitre: a plain one), or { pieces, fallback: true }. */
export function settlePiecesOf(rule, pieces, jt, opts) {
  const i = pieces.findIndex((x) => x.mitre === 'straight');
  if (i < 0 || !pieces[i + 1] || pieces[i + 1].mitre !== 'curve') return { pieces };
  const v = pairSettleOf(rule, pieces[i].polygon, [pieces[i + 1].polygon], jt, opts);
  if (!v || v.fallback) return { pieces, fallback: !!v };
  return { pieces: [...pieces.slice(0, i), { polygon: v.far }, { polygon: v.near, mitre: 'straight' }, ...pieces.slice(i + 1)] };
}
/** Pure (curve-end-wider, the rule's mitre 'turn'): the mitre of the curve end `jt` (at `p`, `n` its normal into the band
 *  `archOuter`, `E` its inner edge, `depth` deep) across the turn: on the radius of its own arc (jt.arcs[0], the one meeting
 *  the straight) at half that arc's sweep, at most `maxDeg` into it, from the outer edge across the band to the inner edge --
 *  the straight's stone takes that much of the turn (Fred 2026-12-31: every joint on a curve mitred, never a square butt: the
 *  curve end's own radius is square to the straight, MEASURED claude 13's upper pair and template_2 9x12 gauged's lower end;
 *  the fillet of claude 64 / three_band 10x14: its mid-angle, 36.3 deg MEASURED on his redline). Its centre on the band's
 *  side: the line runs through it (a fillet's centre is inside the band: to the inner-edge crossing nearest the centre; in the
 *  opening: the first crossing); off it (the curve bending away from the band): outward from the centre. null: a miss. */
function turnMitreAt(jt, p, n, archOuter, E, depth, maxDeg) {
  const f = jt.arcs[0];
  if (!f || !f.ends || !(f.r > 0)) return null;
  const [e0, e1] = f.ends, q = Math.hypot(e0.x - p.x, e0.y - p.y) > Math.hypot(e1.x - p.x, e1.y - p.y) ? e0 : e1;
  const a0 = Math.atan2(p.y - f.y, p.x - f.x), sg = (p.x - f.x) * jt.into.y - (p.y - f.y) * jt.into.x >= 0 ? 1 : -1; // (the arc's turn from p, +1 ccw)
  let sw = sg * (Math.atan2(q.y - f.y, q.x - f.x) - a0); while (sw < 0) sw += 2 * Math.PI; while (sw >= 2 * Math.PI) sw -= 2 * Math.PI;
  const th = a0 + sg * Math.min(sw / 2, (maxDeg * Math.PI) / 180), u = { x: Math.cos(th), y: Math.sin(th) }, M = { x: f.x + u.x * f.r, y: f.y + u.y * f.r };
  const onSide = pointInPolygon(f.x, f.y, archOuter), inBand = onSide && !pointInPolygon(f.x, f.y, E);
  const far = onSide ? { x: f.x - u.x * 4 * depth, y: f.y - u.y * 4 * depth } : { x: M.x + u.x * 4 * depth, y: M.y + u.y * 4 * depth }, from = inBand ? f : M;
  let I = null, tI = Infinity;
  for (let i = 0; i < E.length; i++) {
    const X = segmentCross(M, far, E[i], E[(i + 1) % E.length], 1e-9);
    if (X) { const t = Math.hypot(X.x - from.x, X.y - from.y); if (t < tI) { tI = t; I = X; } }
  }
  if (!I) return null;
  const lm = Math.hypot(M.x - I.x, M.y - I.y) || 1;
  return { I, M, P: p, c: { x: f.x, y: f.y }, turn: true, d: { x: (M.x - I.x) / lm, y: (M.y - I.y) / lm }, ref: { x: p.x - jt.into.x * depth + n.x * depth * 0.5, y: p.y - jt.into.y * depth + n.y * depth * 0.5 } };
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
  // (a curve going on into a gentle arc: the curve stone ends at the tight arc's end, E -- curveEndMitreOf; one smaller there
  // than its straight -- a fillet, a tight arc too short for it -- has its face moved on into the gentle arc, radial to it,
  // till it is the straight's size, pairSize 'area': Fred's approved claude 64, 0.33 / 0.33 and 0.31 / 0.31 sq in -- MEASURED cut
  // at E 0.20 beside 0.33, and template_1 / template_4 head all around 0.15 beside 0.33)
  if (mitre.E) {
    let toE = Po.nearest(mitre.E) - Po.nearest(mitre.M); while (toE > Po.per / 2) toE -= Po.per; while (toE <= -Po.per / 2) toE += Po.per;
    const lcE = Math.abs(toE);
    const ratio = (lc) => { const [a, b] = span(lc), sl = fanSlabOf(Po, outer, openingEdge, depth, toS((a + b) / 2), b - a), h = sl && splitAtMitre(sl.polygon, mitre, J, depth); return h ? A(h[1]) / A(h[0]) : null; };
    const rE = ratio(lcE);
    if (rE == null || rE >= 1) return span(lcE);
    let lo = lcE, hi = lcE + 2 * depth, rHi = ratio(hi);
    if (rHi == null || rHi < 1) return span(lcE);
    for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2, q = ratio(m); if (q != null && q >= 1) hi = m; else lo = m; }
    // (a slab that jumps there -- its far face crossing onto the next arc of an S: MEASURED claude 13, 0.23 to 0.60 sq in beside
    // a 0.29 straight -- takes the side nearer the straight's size)
    const rl = ratio(lo), rh = ratio(hi);
    return span(rl != null && rh != null && Math.abs(Math.log(rl)) < Math.abs(Math.log(rh)) ? lo : hi);
  }
  const gap = (lc) => { const [a, b] = span(lc), sl = fanSlabOf(Po, outer, openingEdge, depth, toS((a + b) / 2), b - a), h = sl && splitAtMitre(sl.polygon, mitre, J, depth); return h ? A(h[1]) - A(h[0]) : null; };
  let a = 0.75 * depth, b = 3 * depth;
  const gb = gap(b);
  if (gb == null || gb < 0) return span(gb == null ? ls : b);
  const ga = gap(a);
  if (ga != null && ga >= 0) return span(a);
  for (let k = 0; k < 16; k++) { const m = (a + b) / 2, g = gap(m); if (g != null && g >= 0) b = m; else a = m; }
  return span(b);
}
/** Pure (curve-end-wider, a short S-bend -- fitStones; Fred 2026-12-31 "they should miter", "sometimes 2 curves follow each
 *  other and could warrant having 3 stones mitered with each other"): the curved run between two mitred pairs' mitres (`ma`
 *  at r `ra`, the lower pair's; `mb` at `rb`) cut into 2 or 3 curve stones of about equal area, each joint square to the band
 *  (a joint within a tenth of the run's area of an S's turn -- `turns`, r -- taken to the turn); each straight's stone as
 *  long as makes it about its own curve stone's area (3/4 to 3 x the depth, mitredSidesOf's bounds; at least `lsMin` [lower,
 *  higher]). The count whose stones are nearest their straights' size: the worst of each end's straight / curve and the
 *  middle stone / the straights' mean, as a log ratio. { joints: [r], r0: the lower straight's end, r1: the higher's } or
 *  null (a cut misses). */
export function meetPlanOf({ ma, mb, ra, rb, turns = [], lsMin = [0, 0], Po, outer, openingEdge, depth, J, toS }) {
  const A = (q) => Math.abs(signedArea(q)), slab = (r0, r1) => { const sl = fanSlabOf(Po, outer, openingEdge, depth, toS((r0 + r1) / 2), r1 - r0); return sl && sl.polygon; };
  const w = slab(ra - depth, rb + depth), x = w && splitAtMitre(w, ma, J, depth), y = x && splitAtMitre(x[1], mb, J, depth);
  if (!y) return null;
  const T = A(y[1]);
  const F = (r) => { const q = slab(ra - depth, r), h = q && splitAtMitre(q, ma, J, depth); return h ? A(h[1]) : 0; }; // (the run's area from a's mitre to r)
  const rAt = (v) => { let lo = ra, up = rb; for (let k = 0; k < 20; k++) { const m = (lo + up) / 2; if (F(m) >= v) up = m; else lo = m; } return up; };
  const sArea = (m, r, hi, ls) => { const q = slab(hi ? r - depth : r - ls, hi ? r + ls : r + depth), h = q && splitAtMitre(q, m, J, depth); return h ? A(h[0]) : null; }; // (hi: the straight on the higher r)
  const sLen = (m, r, hi, Tc, least) => {
    // (a slab that fails -- null: past a corner stone or the band's end -- is never read as too small: MEASURED claude 13,
    // the straight's stone then ran 3 x the depth, to the corner stone)
    let lo = Math.max(0.5 * depth, least), up = Math.max(3 * depth, lo);
    const bot = sArea(m, r, hi, lo);
    if (bot == null || bot >= Tc) return lo;
    const top = sArea(m, r, hi, up);
    if (top != null && top < Tc) return up;
    for (let k = 0; k < 16; k++) { const mid = (lo + up) / 2, v = sArea(m, r, hi, mid); if (v == null || v >= Tc) up = mid; else lo = mid; }
    return up;
  };
  const inRun = turns.filter((t) => t > ra + J && t < rb - J).map((t) => ({ t, v: F(t) }));
  // (the straights at their least: a run too short for curve stones as large as them shares it in their proportion -- each end
  // curve stone its straight's share, a middle one their mean's -- MEASURED claude 13's short S, equal shares left the curve
  // stones 0.4 x the straights)
  const la0 = sLen(ma, ra, false, 0, lsMin[0]), lb0 = sLen(mb, rb, true, 0, lsMin[1]), sA0 = sArea(ma, ra, false, la0), sB0 = sArea(mb, rb, true, lb0);
  let best = null;
  for (const n of [2, 3]) {
    const k = sA0 && sB0 ? T / ((sA0 + sB0) * (n / 2)) : 1, share = k < 1 ? [k * sA0, ...Array(n - 2).fill((k * (sA0 + sB0)) / 2), k * sB0] : Array(n).fill(T / n), js = [];
    for (let i = 1, acc = 0; i < n; i++) { acc += share[i - 1]; const near = inRun.find((u) => Math.abs(u.v - acc) < 0.1 * T); js.push(near ? near.t : rAt(acc)); }
    const vs = js.map(F), cA = vs[0], cB = T - vs[vs.length - 1], mids = vs.slice(1).map((v, i) => v - vs[i]);
    if (!(cA > 0 && cB > 0) || mids.some((v) => !(v > 0))) continue;
    const la = sLen(ma, ra, false, cA, lsMin[0]), lb = sLen(mb, rb, true, cB, lsMin[1]), sA = sArea(ma, ra, false, la), sB = sArea(mb, rb, true, lb);
    if (!sA || !sB) continue;
    const score = Math.max(Math.abs(Math.log(sA / cA)), Math.abs(Math.log(sB / cB)), ...mids.map((v) => Math.abs(Math.log(v / ((sA + sB) / 2)))));
    if (!best || score < best.score - 1e-9) best = { score, joints: js, r0: ra - la, r1: rb + lb };
  }
  return best && { joints: best.joints, r0: best.r0, r1: best.r1 };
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
  if (mitre && mitre.turn) {
    let a = Po.nearest(mitre.P) - Po.nearest(mitre.M); while (a > Po.per / 2) a -= Po.per; while (a <= -Po.per / 2) a += Po.per;
    const past = Math.max(0, -((mitre.I.x - mitre.P.x) * jt.into.x + (mitre.I.y - mitre.P.y) * jt.into.y)), across = Math.abs((mitre.M.x - mitre.I.x) * t.y - (mitre.M.y - mitre.I.y) * t.x);
    s = Math.max(mm, Math.abs(a) + past + minEnd);
  }
  return { ...(cs === 1 ? { mmLo: s, mmHi: mc } : { mmLo: mc, mmHi: s }), ...(mitre && mitre.turn ? { turn: true } : {}) };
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
/** Pure (curve-end-wider): the fitted stones (fitStones) two curve stones of which meet (abutHi / abutLo, an S-bend too short
 *  for both and a brick) -- each such pair cut from ONE slab over both (`slabOf(r0, r1)`: a polygon or null) at each pair's
 *  own mitre (`mitreOf(g)`) and into 2 or 3 curve stones mitred to each other at `g.meetAt` (fitStones meetPlan; none: one
 *  joint midway), each joint square to the band (`turnOf(r, rRef)`: turnMitreOf -- radial to a local arc). Fred 2026-12-31:
 *  "they should miter", "sometimes 2 curves follow each other and could warrant having 3 stones mitered with each other" --
 *  never one merged curve stone. A Map: group -> { polygon (the pair's stretch, for clearing), pieces: [{ polygon, mitre:
 *  'straight' | 'curve' }] } (a middle curve stone is the lower group's); a pair whose slab or cuts fail is absent. */
export function abutPairsOf(groups, { slabOf, turnOf, mitreOf, joinOf = null, J, depth }) {
  const out = new Map();
  // (a group joined to a corner or fixed stone at one joint -- fitStones' join, `joinAt` -- is that stone's piece cut off
  // first, square at the joint: `joinOf(group, polygon)` -> [the pair's side, the joined stone's]; template_2)
  const lone = (x) => x.parts.length === 1 || (x.joinAt != null && !!joinOf);
  const peel = (x, q) => { if (!q || x.joinAt == null) return q && { rest: q, corner: [] }; const c = joinOf(x, q); return c && { rest: c[0], corner: [{ polygon: c[1], corner: true }] }; };
  for (let i = 0; i + 1 < groups.length; i++) {
    const g = groups[i], h = groups[i + 1];
    if (!(g.abutHi && h.abutLo) || !lone(g) || !lone(h)) continue;
    const whole = slabOf(g.r0, h.r1), mg = mitreOf(g), mh = mitreOf(h);
    if (!whole || !mg || !mh) continue;
    const joints = g.meetAt && g.meetAt.length ? g.meetAt : [(g.r1 + h.r0) / 2];
    // (cut at each joint in turn, the lower side first: [g's, the middle ones..., h's])
    const parts = []; let rest = whole, prev = g.r0;
    for (const r of joints) { const c = rest && splitAtMitre(rest, turnOf(r, (prev + r) / 2), J, depth); if (!c) { rest = null; break; } parts.push(c[0]); rest = c[1]; prev = r; }
    if (!rest) continue;
    const pg = peel(g, parts[0]), ph = peel(h, rest);
    const hg = pg && splitAtMitre(pg.rest, mg, J, depth), hh = ph && splitAtMitre(ph.rest, mh, J, depth);
    if (!hg || !hh) continue;
    out.set(g, { polygon: parts[0], pieces: [...pg.corner, { polygon: hg[0], mitre: 'straight' }, { polygon: hg[1], mitre: 'curve' }, ...parts.slice(1).map((polygon) => ({ polygon, mitre: 'curve' }))] });
    out.set(h, { polygon: rest, pieces: [...ph.corner, { polygon: hh[0], mitre: 'straight' }, { polygon: hh[1], mitre: 'curve' }] });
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
/** `rule`'s fallback rule when no rung lays with it (CURVE_END_STONE_RULES fallback; undefined: none). */
export const curveEndFallbackOf = (rule) => CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].fallback;
/** Pure (curve-end-wider, the rule's pairMax): fitStones' noMerge.halves for a mitred pair -- [the straight stone's area, the
 *  curve one's] of its stretch r0..r1 (`slabOf(r0, r1)`: a polygon; `mitreOf(jt)`), null on a miss -- and the rule's pairMax. */
export const pairHalvesOf = (rule, slabOf, mitreOf, J, depth) => ({ pairMax: (CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].pairMax) || 0,
  halves: (g, r0, r1) => { const jp = g.parts.find((c) => c.jt), m = jp && mitreOf(jp.jt), q = m && slabOf(r0, r1), h = q && curveEndPairOf(rule, q, m, J, depth); return h ? [Math.abs(signedArea(h[0])), Math.max(...h.slice(1).map((x) => Math.abs(signedArea(x)))), !!m.E] : null; } }); // ([2]: the curve stone ends at E, never moved -- curveEndMitreOf)
/** corner-stones-full-size: the same width for a piece a full-size corner stone cuts (primitive-ribbon.js
 *  CORNER_STONE_RULES absorbSlivers x Fred's short grain, `H` the frame brick's height; 0: none). */
export const cornerStoneSliverW = (H) => (CORNER_STONE_RULES.absorbSlivers || 0) * FAN_MIN_TIP_OF_HEIGHT * H;
/** The width under which a piece beside a stone is a sliver, absorbed: CURVE_END_STONE_RULES absorbSlivers x Fred's short grain
 *  (1/3 of the brick height `H`, FAN_MIN_TIP_OF_HEIGHT; 1.1: a piece right at the minimum goes too -- MEASURED a ring course cut
 *  to 1.01 x short grain under a springer stone, template_1 10 x 14 keystone all around); 0: none, as before. */
export const curveEndSliverW = (rule, H) => ((CURVE_END_STONE_RULES[rule] && CURVE_END_STONE_RULES[rule].absorbSlivers) || 0) * FAN_MIN_TIP_OF_HEIGHT * H;
/** Pure: whether a disc `w` wide fits anywhere inside `poly` (a grid a quarter of `w` apart; false: a sliver). */
export function discFits(poly, w) {
  if (!poly || poly.length < 3 || !(w > 0)) return true;
  const xs = poly.map((v) => v.x), ys = poly.map((v) => v.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x1 - x0 < w || y1 - y0 < w) return false;
  const st = Math.max(w / 4, Math.sqrt(((x1 - x0) * (y1 - y0)) / 2500)), r2 = (w / 2) * (w / 2);
  for (let x = x0 + w / 2; x <= x1 - w / 2; x += st) for (let y = y0 + w / 2; y <= y1 - w / 2; y += st) {
    if (!pointInPolygon(x, y, poly)) continue;
    let ok = true;
    for (let i = 0; i < poly.length && ok; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)), ex = x - a.x - t * dx, ey = y - a.y - t * dy; if (ex * ex + ey * ey < r2) ok = false; }
    if (ok) return true;
  }
  return false;
}
/** A piece's narrow end over this many short grains (narrowEndOf) is a needle: the sweep's own flag (1.5). */
export const NEEDLE_END = 1.5;
/** Pure: how far `poly`'s farthest corner is from the nearest place a disc `w` wide fits inside it, in `w`s -- its narrowest
 *  end (1: a corner of a piece `w` wide; a wedge running to a point reads its tip's length); Infinity: the disc fits nowhere. */
export function narrowEndOf(poly, w) {
  if (!poly || poly.length < 3 || !(w > 0)) return 0;
  const xs = poly.map((v) => v.x), ys = poly.map((v) => v.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const st = Math.max(w / 8, Math.sqrt(((x1 - x0) * (y1 - y0)) / 30000)), centres = [];
  const edgeDist = (x, y) => { let d = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)); d = Math.min(d, Math.hypot(x - a.x - t * dx, y - a.y - t * dy)); } return d; };
  for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) if (pointInPolygon(x, y, poly) && edgeDist(x, y) >= w / 2) centres.push({ x, y });
  if (!centres.length) return Infinity;
  return Math.max(...poly.map((v) => Math.min(...centres.map((c) => Math.hypot(c.x - v.x, c.y - v.y))))) / w;
}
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
export function snapStones(st, jr, fit, reach, J, fits = () => true, noMerge = null) {
  // (curve-end-wider, the rule's pairMax: a lone mitred pair's snap that would take its two stones out of pairMax x each
  // other -- noMerge.halves -- is not taken while one that keeps them in is; none keeps them in: the fitted ends stay)
  // (a pair joined to a corner or fixed stone -- fitStones' join, one group -- is read over its own stretch, to the joint: its
  // curve end's snap took it to 0.31 sq in beside a 3.26 straight, MEASURED template_1 10x14 dentil cornice, large bricks)
  const own = (c, a, b) => (c.joinAt == null ? [a, b] : c.joinCurve === 'lo' ? [a, c.joinAt - J / 2] : [c.joinAt + J / 2, b]);
  const lonePair = (c) => c.mt != null && (c.parts.length === 1 || (c.joinAt != null && c.parts.length === 2 && c.parts.some((x) => x.jt)));
  const inPair = (c, a, b) => { if (!noMerge || !noMerge.halves || !noMerge.pairMax || !lonePair(c) || (c.abutHi && c.abutLo)) return true; const h = noMerge.halves(c, ...own(c, a, b)); return !h || Math.max(h[0] / h[1], h[1] / h[0]) <= noMerge.pairMax; };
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
    // (a curve stone that ends at its tight arc's end, E, or on from it at its straight's size -- mitredSidesOf -- keeps that face:
    // the fan beyond is relaid from it at even widths, relayFanStretch -- MEASURED claude 13, the snap took it a ring brick on
    // into the gentle arc, 0.60 sq in beside a 0.29 straight)
    const hE = noMerge && noMerge.halves && lonePair(c) && c.cs != null ? noMerge.halves(c, ...own(c, c.r0, c.r1)) : null, atE = hE && hE[2];
    const e0 = c.abutLo || c.fixLo || c.joinCurve === 'hi' || (atE && c.cs !== 1) ? [] : [o0 !== c.r0 && o0 >= lo - 1e-9 ? o0 : null, i0 !== c.r0 && i0 <= cm - mLo ? i0 : null].filter((v) => v != null);
    const e1 = c.abutHi || c.fixHi || c.joinCurve === 'lo' || (atE && c.cs === 1) ? [] : [o1 !== c.r1 && o1 <= hi + 1e-9 ? o1 : null, i1 !== c.r1 && i1 >= cm + mHi ? i1 : null].filter((v) => v != null);
    const pairs = [...e0.flatMap((a) => e1.map((b) => [a, b])), ...e0.map((a) => [a, c.r1]), ...e1.map((b) => [c.r0, b])];
    const pick = pairs.find(([a, b]) => b - a > 4 * J && fits(a, b) && inPair(c, a, b)) || (inPair(c, c.r0, c.r1) ? null : pairs.find(([a, b]) => b - a > 4 * J && fits(a, b)));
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
  // (speed only, the same answer: a segment whose box is further from `pt` than the best so far plus the tie slack can
  // neither win nor tie, so its point is not worked out -- MEASURED template_10 9x12, 77 presets: 0.85 s of a lay's 4.3 s)
  const sx0 = new Float64Array(M.length), sy0 = new Float64Array(M.length), sx1 = new Float64Array(M.length), sy1 = new Float64Array(M.length);
  for (let i = 0; i < M.length; i++) { const a = M[i], c = M[(i + 1) % M.length]; sx0[i] = Math.min(a.x, c.x); sx1[i] = Math.max(a.x, c.x); sy0[i] = Math.min(a.y, c.y); sy1[i] = Math.max(a.y, c.y); }
  const nearest = (pt) => {
    let best = Infinity, bs = 0, bp = null, lim = Infinity;
    for (let i = 0; i < M.length; i++) {
      const gx = pt.x < sx0[i] ? sx0[i] - pt.x : pt.x > sx1[i] ? pt.x - sx1[i] : 0, gy = pt.y < sy0[i] ? sy0[i] - pt.y : pt.y > sy1[i] ? pt.y - sy1[i] : 0;
      if (gx > lim || gy > lim) continue;
      const a = M[i], c = M[(i + 1) % M.length], dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1;
      const f = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2));
      const p = { x: a.x + dx * f, y: a.y + dy * f }, d = Math.hypot(p.x - pt.x, p.y - pt.y);
      const tie = sameParam(d, best), first = tie && (sameParam(p.x, bp.x) ? !sameParam(p.y, bp.y) && p.y < bp.y : p.x < bp.x);
      if ((!tie && d < best) || first) { best = d; bs = cum[i] + f * Math.sqrt(l2); bp = p; lim = best + 2 * PARAM_TIE_IN + 1e-9; }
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


/** Pure: where segments ab and cd cross (null: they do not; `eps`: cd's ends counted in, a line through a vertex of a
 *  polygon's edges crosses it -- curve-end-wider turnMitreAt, MEASURED template_2 9x12 gauged: none found on one side). */
export function segmentCross(a, b, c, d, eps = 0) {
  const r = { x: b.x - a.x, y: b.y - a.y }, q = { x: d.x - c.x, y: d.y - c.y }, den = r.x * q.y - r.y * q.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * q.y - (c.y - a.y) * q.x) / den, u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return t > 0 && t < 1 && u > -eps && u < 1 + eps ? { x: a.x + r.x * t, y: a.y + r.y * t } : null;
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
  // (the part on its own stretch of the edge -- curve-end-wider: across an opening narrower than the fan is long the far band's
  // part can be the larger, MEASURED template_11 / template_18 4.5x6.5 large bricks, a right-hand curve end's stone laid on
  // the left band; none on it: the largest, as before)
  const mid = Po.at(Po.wrap(so)).p, dEdge = (q) => { let d = Infinity; for (let i = 0; i < q.length; i++) { const u = q[i], w = q[(i + 1) % q.length], dx = w.x - u.x, dy = w.y - u.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((mid.x - u.x) * dx + (mid.y - u.y) * dy) / l2)); d = Math.min(d, Math.hypot(mid.x - u.x - t * dx, mid.y - u.y - t * dy)); } return d; };
  const own = parts.length > 1 ? parts.filter((q) => dEdge(q) < 1e-3) : parts;
  let polygon = (own.length ? own : parts).reduce((m, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(m)) ? q : m));
  // (curve-end-wider, under the mitre rule -- Po.trueTan: a stone is the band under its own stretch of the edge, no further from it
  // than the band is deep. A slab that runs on past that -- at a jamb's foot, between the opening and the sill, a strip a tenth of
  // an inch high and 1.5 in long: MEASURED template_4 4.5x6.5 head all around and template_18 9x12 three band -- is cut back to
  // the band's depth (and a hundredth) from its stretch; one that stays within 1.15 x the depth is left as it is)
  if (Po.trueTan) {
    const far = (v) => { let d = Infinity; for (let i = 0; i + 1 < path.length; i++) { const u = path[i], w = path[i + 1], dx = w.x - u.x, dy = w.y - u.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((v.x - u.x) * dx + (v.y - u.y) * dy) / l2)); d = Math.min(d, Math.hypot(v.x - u.x - t * dx, v.y - u.y - t * dy)); } return d; };
    if (path.length >= 2 && polygon.some((v) => far(v) > 1.15 * depth)) {
      const d = (1.01 * depth) / Math.cos(Math.PI / 32), step = Math.max(1, Math.ceil(path.length / 8));
      let rest = [polygon];
      for (let i = 0; i + 1 < path.length; i += step) {
        const reach = hullOf(path.slice(i, i + step + 1).flatMap((p) => Array.from({ length: 32 }, (_, k) => ({ x: p.x + d * Math.cos((k * Math.PI) / 16), y: p.y + d * Math.sin((k * Math.PI) / 16) }))));
        rest = rest.flatMap((q) => polygonDifference(q, reach)).filter((q) => q && q.length >= 3);
      }
      for (const r of rest) { const left = polygonDifference(polygon, r).filter((q) => q && q.length >= 3); if (left.length) polygon = left.reduce((m, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(m)) ? q : m)); }
    }
    // (and a hairline left along one of its faces -- the crack between two cuts of the opening, its two sides doubling back within
    // a hundredth of the depth: MEASURED template_4 10x14 alternating all around, large bricks, 1.2 in long and 0.006 in wide on the
    // curve stone -- is dropped: the tip's one or two vertices)
    polygon = dropHairlines(polygon, depth / 100);
  }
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
/** Pure (curve-end-wider, the rule's tightMax): whether curve end `jt` takes its stones -- its own arc (the one meeting the
 *  straight) tight: the band's tighter edge's radius over `depth` under tightMax (the outer edge `outer`: the arc's centre
 *  inside it, the inner edge is the tighter, R - depth); a gentle one fans, always (Fred 2026-12-31). No tightMax, or no
 *  arc: true (as before). */
export function curveEndLays(rule, jt, depth, outer) {
  const R = CURVE_END_STONE_RULES[rule], max = R && R.tightMax, arcs = jt && jt.arcs;
  if (max == null || !arcs || !arcs.length || !(depth > 0)) return true;
  const tight = (a) => ((pointInPolygon(a.x, a.y, outer) ? a.r - depth : a.r) / depth) < max;
  return tight(arcs[0]);
}
/** Pure: the contour's joints that take a stone -- a 'corner' (the direction turns more than CORNER_TURN_DEG) or a 'curveEnd'
 *  (an arc meeting a straight, smoothly; `into`: the unit tangent at p pointing into the arc -- curve-end-wider's stone runs
 *  that way). Two arcs meeting smoothly are one curve (no joint). Unknown primitives: skipped.
 *  Each { p, kind, k }: k the primitive the joint ends (it meets primitive k + 1). */
// (curve-end-wider: the arcs of the curve that starts at arc `k`, walking `step` to the next straight -- curveEndMitreOf picks
// its centre among them)
function curveArcsOf(primitives, k, step) {
  const out = [];
  for (let n = 0, i = k; n < primitives.length && primitives[i].type === 'arc'; n++, i = (i + step + primitives.length) % primitives.length) out.push({ x: primitives[i].cx, y: primitives[i].cy, r: primitives[i].r, sweep: Math.abs(primitives[i].theta2 - primitives[i].theta1), ends: endsOf(primitives[i]) });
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
    if (turn > CORNER_TURN_DEG) out.push({ p, kind: 'corner', k });
    else if ((a.type === 'arc') !== (b.type === 'arc')) out.push({ p, kind: 'curveEnd', k, into: b.type === 'arc' ? tb : { x: -ta.x, y: -ta.y }, arcs: curveArcsOf(primitives, b.type === 'arc' ? (k + 1) % primitives.length : k, b.type === 'arc' ? 1 : -1) });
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
  // (in order of where each stands -- a mitred pair's mitre, a corner's own place, else its middle: two overlapping pairs across a
  // short S, sorted by r0, came the wrong way round and never met -- MEASURED template_2 9x12 three_band, a straight stone
  // over the whole head)
  const key = (c) => (c.mt != null ? c.mt : c.at != null ? c.at : (c.r0 + c.r1) / 2);
  const st = cands.map((c) => ({ ...c, parts: [c] })).sort((a, b) => key(a) - key(b));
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
      // (Fred 2026-12-31, "same size as their partner", "they should miter", "sometimes 2 curves ... 3 stones mitered with each
      // other": a short S-bend whose two curve stones, a whole brick between them, would each get under half the length that
      // makes it its straight's size (noMerge.balance) -- and any too short for a brick at all -- is 2 or 3 curve stones mitred
      // to each other (noMerge.meetPlan: meetPlanOf; abutPairsOf cuts them), each straight about its own curve stone's size)
      const sa = noMerge.balance && noMerge.balance(a), sb = noMerge.balance && noMerge.balance(b);
      const meetAll = () => {
        const lsA = a.mmLo != null ? a.mmLo : mm, lsB = b.mmHi != null ? b.mmHi : mm;
        const plan = noMerge.meetPlan && noMerge.meetPlan(a, b, (noMerge.turns || []), [lsA, lsB]);
        const js = plan ? plan.joints : [(() => { const t = (noMerge.turns || []).filter((u) => u > a.mt + J && u < b.mt - J).sort((u, v) => Math.abs(u - (a.mt + b.mt) / 2) - Math.abs(v - (a.mt + b.mt) / 2))[0]; return t != null ? t : (a.mt + b.mt) / 2; })()];
        Object.assign(a, { r1: js[0] - J / 2, abutHi: true, meetAt: js }); Object.assign(b, { r0: js[js.length - 1] + J / 2, abutLo: true });
        if (plan) { a.r0 = Math.min(plan.r0, a.mt - lsA); b.r1 = Math.max(plan.r1, b.mt + lsB); }
      };
      if ((sa && sb && (room - fit) / Math.max(1e-9, (sa[1] - a.mt) + (b.mt - sb[0])) < 0.5)) { meetAll(); continue; }
      if (room - fit >= ma + mb) { const h = (room - fit - ma - mb) / 2; a.r1 = Math.min(a.r1, a.mt + ma + h); b.r0 = Math.max(b.r0, b.mt - mb - h); }
      else if (room - fit >= 2 * mm) { const h = (room - fit) / 2; a.r1 = Math.min(a.r1, a.mt + h); b.r0 = Math.max(b.r0, b.mt - h); } // (no room for that: mitreMin)
      else meetAll();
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
      if (a.side !== b.side || !(need > 0) || !(a.ce || b.ce) || (a.abutHi && b.abutLo) || a.fixHi || b.fixLo) continue; // (fixHi / fixLo: a pair cut back to a joint off a fixed stone -- it meets it there)
      // (curve-end-wider, noMerge.join -- Fred 2026-12-31, "same size as their partner": a mitred pair's
      // straight stone facing a corner or fixed stone, too close for its least with a whole brick between even the corner's leg
      // at its least, takes the room and meets that stone at one joint -- the corner's leg giving down to its least for it --
      // and its curve stone is sized to match (noMerge.balance); one group, joinAt the joint)
      if (noMerge.join) {
        const pair = a.ce && a.mt != null && a.cs === -1 && !b.ce && (b.fixed || b.at != null || b.polygon) ? a : b.ce && b.mt != null && b.cs === 1 && !a.ce && (a.fixed || a.at != null || a.polygon) ? b : null;
        if (pair) {
          const other = pair === a ? b : a, hiEnd = pair === a, lg = leg(other, !hiEnd);
          const want = hiEnd ? Math.max(pair.r1, pair.mt + (pair.mmHi != null ? pair.mmHi : mm)) : Math.min(pair.r0, pair.mt - (pair.mmLo != null ? pair.mmLo : mm));
          const reach = hiEnd ? other.r0 + lg - fit : other.r1 - lg + fit;
          // (a stone with its own outline -- a sill block, `polygon`: only where the pair, shortened for the whole brick, would be
          // out of the same-size rule -- or under its least; else it is shortened, below, as before)
          const solidShort = () => { const e0 = hiEnd ? pair.mt + (pair.mmHi != null ? pair.mmHi : mm) : pair.mt - (pair.mmLo != null ? pair.mmLo : mm); if (hiEnd ? reach < e0 - 1e-9 : reach > e0 + 1e-9) return false; const h = noMerge.halves && noMerge.pairMax ? noMerge.halves(pair, hiEnd ? pair.r0 : reach, hiEnd ? reach : pair.r1) : null; return !h || (h[0] >= h[1] / noMerge.pairMax && h[0] <= h[1] * noMerge.pairMax); };
          if ((hiEnd ? reach < want - 1e-9 : reach > want + 1e-9) && !(other.polygon && solidShort())) {
            if (hiEnd) { if (want + J > other.r0) other.r0 = Math.min(want + J, other.r0 + lg); pair.r1 = other.r0 - J; }
            else { if (want - J < other.r1) other.r1 = Math.max(want - J, other.r1 - lg); pair.r0 = other.r1 + J; }
            // (a stone with its own outline -- a sill block, `polygon` -- keeps it: the pair ends a joint off it, that end not moved
            // again, no slab over both -- MEASURED template_4 9x12 keystone all around, 1.35 bricks: the straight shortened for a
            // whole brick under it, 0.40 sq in beside a 1.15 curve stone, with 2.1 in of jamb down to the sill block)
            Object.assign(pair, other.polygon ? (hiEnd ? { fixHi: true } : { fixLo: true }) : { joinTo: other, joinAt: hiEnd ? pair.r1 + J / 2 : pair.r0 - J / 2 });
            if (other.polygon) continue; // (its curve stone stays as sized: the straight only grew to the block)
            const sp = noMerge.balance && noMerge.balance(pair), p = st[i - 1], n = st[i + 2];
            // (grown up to a whole brick off its neighbour; against a curve-end pair whose curve then snaps in a course, the two
            // share the room -- MEASURED three_band 10x14: 2.73 / 3.13 and 1.60 / 2.01, where held off for the upper's snap the
            // lower stayed 2.15 / 3.13)
            const lo = p && p.side === pair.side ? p.r1 + fit : -Infinity, hi = n && n.side === pair.side ? n.r0 - fit : Infinity;
            // (sized to the straight as joined -- grown with it, or, its straight cut shorter at the joint, cut back with it down to
            // its least: MEASURED template_10 9x12 dentil, 0.75 bricks, a 0.35 straight beside a 0.78 curve stone sized for the
            // straight before the joint, then split 0.13 / 0.64)
            // (cut back only where the pair as it stands is out of the same-size rule or near it -- its curve stone over 0.75 x
            // pairMax its straight, halves being the slabs' estimate: well in the rule, its curve stone keeps the end it
            // has, on its course's joint -- MEASURED template_1 10x14 Florentine, 1 x bricks: cut back to 1.00 x, 0.1 in off the
            // joint, it left a 0.12 sq in strip of the soldier course 1 in long and one short grain wide)
            const h0 = noMerge.halves && noMerge.pairMax ? noMerge.halves(pair, pair.r0, pair.r1) : null, inRule = !!h0 && h0[1] <= 0.75 * noMerge.pairMax * h0[0] && h0[0] <= h0[1] * noMerge.pairMax;
            if (sp && hiEnd && !(inRule && sp[0] > pair.r0)) pair.r0 = Math.min(Math.max(sp[0], lo), Math.max(pair.r0, pair.mt - (pair.mmLo != null ? pair.mmLo : mm)));
            if (sp && !hiEnd && !(inRule && sp[1] < pair.r1)) pair.r1 = Math.max(Math.min(sp[1], hi), Math.min(pair.r1, pair.mt + (pair.mmHi != null ? pair.mmHi : mm)));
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
  // (curve-end-wider, the rule's pairMax -- Fred: the straight stone about its curve partner's size, 0.5 - 2 x: two pairs whose
  // curves face each other, bricks between, one's curve stone under 1 / pairMax of its straight -- a waist too short for both
  // at their straights' size and a brick, the straights grown to meet their corner stones: MEASURED template_1 10x14 dentil
  // cornice, large bricks, 0.31 sq in beside 3.26 -- have their curve stones meet at one joint instead (the S's turn, else
  // midway; abutPairsOf cuts them), where that brings the worse pair nearer its straight's size)
  if (noMerge && noMerge.halves && noMerge.pairMax) for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i], b = st[i + 1];
    if (a.side !== b.side || a.mt == null || b.mt == null || a.cs !== 1 || b.cs !== -1 || a.abutHi || b.abutLo || a.fixHi || b.fixLo) continue;
    const dev = (c) => { const h = noMerge.halves(c, c.r0, c.r1); return h && h[0] > 0 && h[1] > 0 ? Math.log(h[0] / h[1]) : null; };
    const da = dev(a), db = dev(b), lim = Math.log(noMerge.pairMax);
    if (da == null || db == null || !(da > lim || db > lim)) continue;
    const was = [a.r1, b.r0], mid = (a.mt + b.mt) / 2, t = (noMerge.turns || []).filter((u) => u > a.mt + J && u < b.mt - J).sort((u, v) => Math.abs(u - mid) - Math.abs(v - mid))[0];
    // (the joints: the run shared by area -- meetPlanOf, 2 or 3 curve stones, the straights kept as they are -- or one at the S's
    // turn, or midway: the one that leaves the worse pair nearest its straight's size)
    const plan = noMerge.meetPlan && noMerge.meetPlan(a, b, noMerge.turns || [], [a.mt - a.r0, b.r1 - b.mt]);
    // (or all of the room to one of them, a joint off the other's face as it stands)
    // (and the two curve stones that meet within pairMax of each other: all the run to one of them is a stone round the whole
    // waist beside a small one -- MEASURED template_4 9x12 three band, 1.35 bricks, 5.86 sq in beside 0.63; its long straight is
    // cut in two instead, pairSettleOf)
    const devs = (js) => { a.r1 = js[0] - J / 2; b.r0 = js[js.length - 1] + J / 2; const na = dev(a), nb = dev(b), ha = noMerge.halves(a, a.r0, a.r1), hb = noMerge.halves(b, b.r0, b.r1); [a.r1, b.r0] = was; return na != null && nb != null && ha && hb && Math.max(ha[1], hb[1]) <= noMerge.pairMax * Math.min(ha[1], hb[1]) ? [Math.abs(na), Math.abs(nb)].sort((u, v) => v - u) : null; };
    const better = (d) => d && d[0] <= lim + 1e-9; // (both pairs inside the rule after it, or no meet: a stone round a whole waist is no gain)
    // (one joint only: both curve stones are read against their straights -- a third stone between them is not, and a long run
    // would go to it: MEASURED template_4 three band, large bricks, a C-shaped stone round the whole waist)
    const best = [plan && plan.joints.length === 1 ? plan.joints : null, t != null ? [t] : null, [mid], [was[1] - J / 2], [was[0] + J / 2]].filter((js) => js && js.length && js.every((u) => u > a.mt + J && u < b.mt - J)).map((js) => ({ js, d: devs(js) })).filter((x) => better(x.d)).sort((u, v) => u.d[0] - v.d[0] || u.d[1] - v.d[1])[0];
    if (best) { Object.assign(a, { r1: best.js[0] - J / 2, abutHi: true, meetAt: best.js }); Object.assign(b, { r0: best.js[best.js.length - 1] + J / 2, abutLo: true }); }
  }
  // (an end cut back to a joint off a fixed stone -- fixLo / fixHi, its `lim` -- never grows back over it: the join's balance)
  for (const c of st) if (c.lim) { if (c.fixLo) c.r0 = Math.max(c.r0, c.lim[0]); if (c.fixHi) c.r1 = Math.min(c.r1, c.lim[1]); }
  const out = [];
  for (const c of st) {
    const m = out[out.length - 1];
    if (m && m.side === c.side && (m.joinTo === c || c.joinTo === m)) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts], joinAt: (m.joinTo === c ? m : c).joinAt, joinCurve: m.joinTo === c ? 'lo' : 'hi', ...(c.joinTo === m ? { abutHi: c.abutHi, meetAt: c.meetAt } : {}) }); // (curve-end-wider: a joined pair, one group)
    else if (m && m.side === c.side && c.r0 - m.r1 < fit - 1e-9 && !(noMerge && (m.ce || c.ce))) Object.assign(m, { r1: Math.max(m.r1, c.r1), parts: [...m.parts, ...c.parts] });
    else out.push(c);
  }
  if (noMerge && noMerge.halves && noMerge.pairMax) for (const g of out) balancePair(g, noMerge.halves, noMerge.mitreMin || 0, noMerge.pairMax);
  return out;
}
/** Pure (curve-end-wider, the rule's pairMax -- Fred: "same size as their partner"; the advisor 2026-12-31: a pair in 0.5 -
 *  2 x): a lone fitted mitred pair `g` (fitStones) one of whose stones is over `max` x the other's area (`halves(g, r0, r1)`:
 *  [the straight's, the curve's] or null) has the larger one's far end moved in -- toward its mitre, down to its least
 *  (mmLo / mmHi, else `mm`) -- until it is 1.3 x the other's, or as near as its least lets it (MEASURED the sweep: a straight
 *  stone round a turn mitre, its curve stone held short by a neighbour, up to 3.4 x). In place. */
function balancePair(g, halves, mm, max) {
  if (g.parts.length !== 1 || g.mt == null || (g.abutHi && g.abutLo) || g.joinAt != null) return;
  const h = halves(g, g.r0, g.r1);
  if (!h || !(h[0] > 0 && h[1] > 0)) return;
  const big = h[0] > max * h[1] ? 0 : h[1] > max * h[0] ? 1 : -1;
  // (a pair whose curve stone meets the next one's -- fitStones meetPlan -- has only its straight's far end free)
  if (big < 0 || ((g.abutHi || g.abutLo) && big !== 0) || (big === 1 && h[2])) return;
  // (the moving end: the straight's is r0 when the curve is on the higher r -- cs 1 -- else r1; the curve's the other)
  if ((big === 0) === (g.cs !== 1) ? g.fixHi : g.fixLo) return; // (that end meets a fixed stone at one joint: tryStack)
  const hiEnd = (big === 0) === (g.cs !== 1), far0 = hiEnd ? g.r1 : g.r0, least = hiEnd ? g.mt + (g.mmHi != null ? g.mmHi : mm) : g.mt - (g.mmLo != null ? g.mmLo : mm);
  const at = (e) => (hiEnd ? halves(g, g.r0, e) : halves(g, e, g.r1)), ok = (e) => { const q = at(e); return !!q && q[big] <= 1.3 * q[1 - big]; };
  if ((hiEnd ? least >= far0 : least <= far0) || !at(least)) return;
  let good = least, bad = far0;
  if (ok(least)) for (let k = 0; k < 16; k++) { const m = (good + bad) / 2; if (ok(m)) good = m; else bad = m; }
  if (hiEnd) g.r1 = good; else g.r0 = good;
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
export function planCurveEndStones({ primitives, outer, openingEdge, depth, fixed = [], L, J, len = CURVE_END_STONE_IN, rule = null, runs = null, brickH = L / 3, lenBefore = len, plainEnds = null }) {
  const joints = contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd' && curveEndLays(rule, jt, depth, outer)); // (a gentle curve: its ring bricks fan, no stone -- tightMax)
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
      // (its pair out of the same-size rule -- pairSettleOf, below: the stone of the lay before, `lenBefore` long, centred on the curve end)
      if (plainEnds && plainEnds.has(curveEndKey(x.jt))) { const r = rel(Po.nearest(x.jt.p)); return { r0: r - lenBefore / 2, r1: r + lenBefore / 2, at: r, side: 0, p: x.p }; }
      const r0 = rel(x.s0), at = r0 + loopSpan(x.s0, Po.wrap(x.at), Po.per), t = Po.at(x.at).t;
      return { r0, r1: r0 + x.len, at, side: 0, p: x.p, ce: true, ceAt: at, jt: x.jt, ...(curveEndMitres(rule) ? mitredCand(at, t.x * x.jt.into.x + t.y * x.jt.into.y >= 0 ? 1 : -1, x.jt) : {}) };
    })];
  // curve-end-wider (the band rule's noMerge / snap): never one stone with a neighbour (moved off it or shortened instead), then
  // the stone's ends on the outer course's joints (`runs`: its pieces; snapStones); absent = as before
  const noMerge = curveEndNoMerge(rule) ? { rule, depth, outer, ...pairHalvesOf(rule, (a, b) => { const sl = fanSlabOf(Po, outer, openingEdge, depth, Po.wrap(origin + (a + b) / 2), b - a); return sl && sl.polygon; }, (jt) => curveEndMitreOf(rule, jt, Po, outer, openingEdge, depth), J, depth), minAlong: curveEndMinAlongL(rule) * L, fits: curveEndFits(Po, outer, (x) => Po.wrap(origin + x), depth, J), mitreMin: curveEndMitreMin(rule) * depth, turns: contourTurnsOf(primitives, Po, outer).map(rel),
    join: true, balance: (c) => { const mitre = c.jt && curveEndMitreOf(rule, c.jt, Po, outer, openingEdge, depth); return mitre ? mitredSidesOf(rule, { mitre, Po, outer, openingEdge, depth, J, r: c.mt, toS: (x) => Po.wrap(origin + x), curveHi: c.cs === 1, ls: c.cs === 1 ? c.mt - c.r0 : c.r1 - c.mt }) : null; },
    meetPlan: (a, b, turns, lsMin) => { const ma = a.jt && curveEndMitreOf(rule, a.jt, Po, outer, openingEdge, depth), mb = b.jt && curveEndMitreOf(rule, b.jt, Po, outer, openingEdge, depth); return ma && mb ? meetPlanOf({ ma, mb, ra: a.mt, rb: b.mt, turns, lsMin, Po, outer, openingEdge, depth, J, toS: (x) => Po.wrap(origin + x) }) : null; } } : null; // (join / balance / meetPlan: fitStones, a fillet pair meeting a fixed stone)
  const jr = curveEndSnaps(rule) && runs && runs.length ? edgeJointsOf(Po, runs, J).map((s) => rel(s)) : null;
  let fitted = fitStones(cands, STONE_FIT, L, J, noMerge);
  if (jr) fitted = snapStones(fitted, jr, (STONE_FIT.fitL || 0) * L + 2 * J, L / 2, J, noMerge && noMerge.fits, noMerge);
  const out = [], Pi = curveEndMitres(rule) && openingEdge && openingEdge.length >= 3 ? polyParam(openingEdge) : null;
  out.fans = []; // (curve-end-wider: the fan stretches beside curve stones ending at their tight arc's end, fanStretchOf)
  // (curve-end-wider: an S-bend's two curve stones that meet -- one slab cut at the turn, abutPairsOf)
  const abut = Pi ? abutPairsOf(fitted, { slabOf: (a, b) => { const sl = fanSlabOf(Po, outer, openingEdge, depth, Po.wrap(origin + (a + b) / 2), b - a); return sl && sl.polygon; },
    turnOf: (r, rRef) => turnMitreOf(Po, Pi, Po.wrap(origin + r), Po.wrap(origin + rRef)), mitreOf: (g) => { const jp = g.parts.find((c) => c.jt); return jp ? curveEndMitreOf(rule, jp.jt, Po, outer, openingEdge, depth) : null; },
    joinOf: (g, q) => { const jp = g.parts.find((c) => c.jt); return jp ? splitAtJoin(q, { Po, toS: (x) => Po.wrap(origin + x), joinAt: g.joinAt, pairHi: (jp.mt != null ? jp.mt : jp.r0) > g.joinAt, J, depth }) : null; }, J, depth }) : new Map();
  // (the same-size rule's last resort, pairSettleOf: a straight over pairMax x its curve stone is cut in two, square; an end it
  // cannot settle lays as the lay before did -- `plainEnds`, planned again)
  const unfit = [], sOpts = { J, depth, minW: FAN_MIN_TIP_OF_HEIGHT * brickH, minAlong: curveEndMinAlongL(rule) * L }, settle = (straight, curves, c) => {
    const v = pairSettleOf(rule, straight, curves, c.jt, sOpts);
    if (v && v.fallback) unfit.push(curveEndKey(c.jt));
    return v && v.near ? [{ polygon: v.far, p: c.p, merged: false }, { polygon: v.near, p: c.p, merged: false, mitre: 'straight' }] : [{ polygon: straight, p: c.p, merged: false, mitre: 'straight' }];
  };
  for (const g of fitted) {
    const own = g.parts.filter((c) => !c.fixed);
    if (!own.length) continue;
    const ab = abut.get(g);
    if (ab) { // (a joined fixed stone's piece: that stone lays itself)
      const sv = settlePiecesOf(rule, ab.pieces, own[0].jt, sOpts);
      if (sv.fallback) unfit.push(curveEndKey(own[0].jt));
      for (const { polygon, mitre, corner } of sv.pieces) if (!corner) out.push({ polygon, p: own[0].p, merged: false, ...(mitre ? { mitre } : {}) });
      continue;
    }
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
      const gm = own.length === 1 && own[0].jt && (g.parts.length === 1 || g.joinAt != null) ? curveEndMitreOf(rule, own[0].jt, Po, outer, openingEdge, depth) : null, two = gm ? curveEndPairOf(rule, sl.polygon, gm, J, depth) : null;
      if (two && gm.E) { const f = fanStretchOf(gm, own[0].jt, Po); if (f) out.fans.push(f); } // (the gentle arc beyond: the caller relays it, relayFanStretch)
      if (two) two.forEach((polygon, k) => out.push(...(k ? [{ polygon, p: own[0].p, merged: false, mitre: 'curve' }] : settle(polygon, two.slice(1), own[0]))));
      else out.push({ polygon: sl.polygon, p: own[0].p, merged: g.parts.length > 1 });
    }
  }
  if (unfit.length) return planCurveEndStones({ primitives, outer, openingEdge, depth, fixed, L, J, len, rule, runs, brickH, lenBefore, plainEnds: new Set([...(plainEnds || []), ...unfit]) });
  return out;
}
