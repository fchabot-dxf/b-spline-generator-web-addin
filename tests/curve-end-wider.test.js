/**
 * curve-end-wider (Fred 2026-12-31, claude 64 10x14, his red outline "2 mitred stones" -- "this allows a concave shape that
 * isn't fragile"; every bar-to-bar joint mitred): at every curve end two stones, one on the straight and one on the curve,
 * their shared face the MITRE where the straight band meets the curved one (through the band's inner corner along the
 * bisector of its angle, out to the outer edge), a joint between them; the straight one's far face a course joint, the curve
 * one's a ring joint (radial), both the band's full depth, about the depth along the outer edge each, never one stone with a
 * corner stone or another curve end's; no piece round the corner with a needle end or a sliver (the narrowest end at least
 * FAN_MIN_TIP_OF_HEIGHT of the brick height). Each takes its Corners pick's face; a motif is its family's
 * Ornaments pick (ornament-families.js: the straight one Blocks, the curve one Curve stones). The app lays EVERY board with it, saved
 * ones too (Fred 2026-12-31: "saved boards, I don't care, stop trying to save them"; editor-brick-tool.js _layInput).
 * SYNTHETIC boards shaped like claude 64 (its saved brickSettings written out below, never the owner's file): template_10,
 * arch_bead_all / three_band, Corners pick Rosette with Stones at curve ends on, at 4.5x6.5 (Scale to fit 0.45 from 10x14) and
 * 10x14; and like claude 13 (template_2, Arch keystone all around, Corners Square + Palmette). Laid through the app's own
 * path (frameBandsOf -> brickLayInput -> generateBricks); "before" = the same input without the rule (the lay of before).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { contourJoints, CURVE_END_STONE_RULES, pairSettleOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';
import { FAN_MIN_TIP_OF_HEIGHT } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/fan-centre.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea, pointInPolygon, polygonIntersection } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

/** claude 64's brickSettings as saved at 4.5x6.5 (Scale to fit 0.45 from 10x14), written out. */
const C64 = () => ({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, grout: {}, groutByElement: { wall: 0.0153, frame: 0.00855, brush: 0.0153 },
  groutPaint: { color: null }, groutPaintByElement: { wall: null, frame: null, brush: null }, reliefIn: 0.115567,
  invert: false, brickTopMode: 'flat', surfaceStyle: 'weathered', surfaceWear: 0.2, largeStones: 0.5, raisedLevelIn: 0.0625,
  raisedMode: 'bricks', elementLevelIn: { wall: 0, frame: 0 }, rusticByElement: { wall: 0, brush: 0 }, accent: { preset: 'none', clicks: [] },
  userPatterns: [], patternParams: {}, wallRotationDeg: 0, wallAreaWidthIn: 0.45, frameBandAccents: [], brushAccent: { preset: 'none', clicks: [] },
  suppression: 0, clumping: 0.3, seed: 677458, frameBandPreset: 'arch_bead_all', frameCorner: null, frameFanCentre: null, pattern: 'none',
  frameBandPatterns: [], orientation: 'stretcher', profile: 'bricks', brushBandPreset: 'stretcher_1',
  stripeStyles: ['red_bricks', 'white_continuous', 'red_continuous'], windowSurround: { preset: 'none' }, heights: [], frameBlocks: [],
  sizeByElement: { wall: 0.3375, frame: 0.55125, brush: 0.3375 }, groutDepthByElement: { wall: 0.05, frame: 0.05, brush: 0.05 },
  groutProfileByElement: { wall: 'recessed', frame: 'recessed', brush: 'recessed' }, lookMode: 'height', uniformBricks: true,
  reliefRule: 'ratio', frameBandRows: [], frameOffset: { on: true, distance: 0.0625 },
  edgeByElement: { frame: 0.01575, wall: 0.01575, brush: 0.01575 }, removals: [], heightModel: 'stand', setShapes: 1, wearIn: 0.008,
  accentLiftIn: 0.011, frameBandRidgeAngle: [], frameOrnamentProfile: null, frameOrnamentRelief: null,
  frameQuoin: { type: 'rosette', curveEnds: 'on' },
});
const S = 0.45;
/** claude 13 (Fred 2026-12-31, "corner stone at curve end are not very good" / "lets keep the blocks but remove the ornement" /
 *  "or make them bigger"): its brickSettings and frame record as saved at 4.5x6.5 (Scale to fit 0.643 from 7x10), written out --
 *  template_2 (Narrow Neck), Arch keystone all around, portal, Corners Square 1.25 + Palmette, curve ends off. */
const C13 = () => ({"setIds":{"wall":1,"frame":1,"brush":1,"raisedBrush":1},"grout":{},"groutByElement":{"wall":0.0218571,"frame":null,"brush":0.0218571},"groutPaint":{"color":null,},"groutPaintByElement":{"wall":null,"frame":null,"brush":null},"reliefIn":0.11,"invert":false,"brickTopMode":"flat","surfaceStyle":"weathered","surfaceWear":0.25,"largeStones":0.5,"raisedLevelIn":0.0625,"raisedMode":"bricks","elementLevelIn":{"wall":0,"frame":0.0625},"rusticByElement":{"wall":0,"brush":0},"accent":{"preset":"none","clicks":[]},"userPatterns":[],"patternParams":{},"wallRotationDeg":0,"wallAreaWidthIn":0.642857,"frameBandAccents":[],"brushAccent":{"preset":"none","clicks":[]},"suppression":0,"clumping":0.3,"seed":359611,"frameBandPreset":"arch_keystone_all","frameCorner":null,"frameFanCentre":null,"pattern":"stretcher","frameBandPatterns":[],"orientation":"stretcher","profile":"bricks","windowSurround":{"preset":"none"},"heights":[],"frameBlocks":[],"removals":[],"sizeByElement":{"wall":0.482143,"frame":0.6,"brush":0.482143},"groutDepthByElement":{"wall":0.05,"frame":0.01,"brush":0.05},"groutProfileByElement":{"wall":"recessed","frame":"recessed","brush":"recessed"},"lookMode":"height","uniformBricks":true,"reliefRule":"ratio","heightModel":"stand","setShapes":1,"edgeByElement":{"wall":0.0225,"frame":0.0321429,"brush":0.0225},"wearIn":0.01,"frameBottomEdge":false,"frameBandRows":[],"frameBandRidgeAngle":[],"frameOrnamentProfile":null,"frameOrnamentRelief":null,"frameQuoin":{"size":1.25,"shape":"square","longShare":2,"longArm":"alternate","stones":0,"course":1,"alternation":"none","ratio":2,"wrap":"none","curveEnds":"off","relief":"raised","edge":"chamfer","edgeIn":0.04,"face":"motif","motif":"palmette","motifProfile":"beveled","motifRelief":null,"type":"custom"},"frameSills":false});
const C13_RECORD = Object.freeze({"templateId":"template_2","params":{"boundingboxoffset":0.160714,"frame_thickness":0.482143},"seeds":{"skeletonX":0.955198,"neckLength":0.29203,"neckWidth":0.757423,"bodyRadius":0.385855}});
/** The two sizes: 4.5x6.5 as saved (the frame's own params scaled by Scale to fit), 10x14 (sizes and joints / 0.45). */
const SIZES = Object.freeze({
  '4.5x6.5': { W: 4.5, H: 6.5, record: { templateId: 'template_10', params: { boundingboxoffset: 0.1125, frame_thickness: 0.3375 } }, k: 1 },
  '10x14': { W: 10, H: 14, record: { templateId: 'template_10' }, k: 1 / S },
  'claude 13': { W: 4.5, H: 6.5, record: C13_RECORD, k: 1, base: C13 },
  // (the sweep's boards: a template at its own params, claude 64's bricks at `kb` x 0.1225 x the board's width)
  't11 4.5 large': { W: 4.5, H: 6.5, record: { templateId: 'template_11' }, k: (0.1225 * 4.5 * 1.35) / 0.55125 },
  't4 4.5 large': { W: 4.5, H: 6.5, record: { templateId: 'template_4' }, k: (0.1225 * 4.5 * 1.35) / 0.55125 },
  't8 4.5': { W: 4.5, H: 6.5, record: { templateId: 'template_8' }, k: (0.1225 * 4.5) / 0.55125 },
  't3 9 large': { W: 9, H: 12, record: { templateId: 'template_3' }, k: (0.1225 * 9 * 1.35) / 0.55125 },
  't1 10 large': { W: 10, H: 14, record: { templateId: 'template_1' }, k: (0.1225 * 10 * 1.35) / 0.55125 },
  't4 9 large': { W: 9, H: 12, record: { templateId: 'template_4' }, k: (0.1225 * 9 * 1.35) / 0.55125 },
  't4 10 large': { W: 10, H: 14, record: { templateId: 'template_4' }, k: (0.1225 * 10 * 1.35) / 0.55125 },
  't8 10 large': { W: 10, H: 14, record: { templateId: 'template_8' }, k: (0.1225 * 10 * 1.35) / 0.55125 },
  't19 10 large': { W: 10, H: 14, record: { templateId: 'template_19' }, k: (0.1225 * 10 * 1.35) / 0.55125 },
  't10 9 small': { W: 9, H: 12, record: { templateId: 'template_10' }, k: (0.1225 * 9 * 0.75) / 0.55125 },
  't2 9': { W: 9, H: 12, record: { templateId: 'template_2' }, k: (0.1225 * 9) / 0.55125 },
  't1 10': { W: 10, H: 14, record: { templateId: 'template_1' }, k: (0.1225 * 10) / 0.55125 },
  't4 10 large': { W: 10, H: 14, record: { templateId: 'template_4' }, k: (0.1225 * 10 * 1.35) / 0.55125 },
});
const C64_SIZES = Object.freeze(['4.5x6.5', '10x14']);
const settingsAt = (size, over = {}) => {
  const b = { ...(SIZES[size].base || C64)(), ...over }, k = SIZES[size].k;
  for (const g of ['sizeByElement', 'groutByElement']) b[g] = Object.fromEntries(Object.entries(b[g]).map(([e, v]) => [e, v == null ? v : v * k]));
  // general-size (Fred 2027-01-01): the board's ONE size and joint -- each board laid at its FRAME's, as these cases were found
  // (claude 13 lays a Wall, whose own 0.482 in / 0.022 in joint the saved-board fold would give every element)
  b.brickSizeIn = b.sizeByElement.frame;
  b.groutWidthIn = b.groutByElement.frame ?? brickSetById(b.setIds.frame).grout.widthIn;
  return b;
};
const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const primsOf = (size, off) => {
  const { W, H, record } = SIZES[size];
  return buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord(record), board: { widthIn: W, heightIn: H } }, off, 0).primitives);
};
/** The board laid as the app lays it; `before`: the same input without the curve-end rule (the lay of before). */
const lay = (size, settings, before = false) => {
  const { W, H } = SIZES[size], primitives = primsOf(size, (settings.frameOffset || {}).distance || 0);
  const input = brickLayInput(editorOf(W, H), settings, { primitives, bands: frameBandsOf(settings), templateId: SIZES[size].record.templateId });
  if (before) for (const k of ['frame', 'arch']) if (input[k]) delete input[k].curveEndStones;
  return { r: generateBricks(input), primitives };
};

// geometry read off the lay
const sampleLoop = (prims) => prims.flatMap((pr) => {
  if (pr.type === 'line') return [pr.p0];
  const n = 96, out = [];
  for (let i = 0; i < n; i++) { const t = pr.theta1 + ((pr.theta2 - pr.theta1) * i) / n; out.push({ x: pr.cx + pr.r * Math.cos(t), y: pr.cy + pr.r * Math.sin(t) }); }
  return out;
});
const distTo = (q, loop) => {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
  }
  return best;
};
const area = (poly) => Math.abs(signedArea(poly));
/** Each curve end of the outer edge: the frame piece over it, its length along the outer edge, how deep it reaches, and how
 *  deep the band is there (the deepest corner of the pieces round it: every band piece reaches the inner edge). */
function curveEnds(size, settings, before = false) {
  const { r, primitives } = lay(size, settings, before), J = settings.groutByElement.frame ?? 0.03; // (claude 13: the set's own joint; a tolerance)
  const outer = sampleLoop(primitives), pieces = [...r.frameBricks, ...(r.archBricks || [])];
  const inward = (p) => { const c = { x: SIZES[size].W / 2, y: SIZES[size].H / 2 }, l = Math.hypot(c.x - p.x, c.y - p.y); return { x: (c.x - p.x) / l, y: (c.y - p.y) / l }; };
  const ends = contourJoints(primitives).filter((j) => j.kind === 'curveEnd').map(({ p, arcs }) => {
    const n = inward(p), q = { x: p.x + n.x * 4 * J, y: p.y + n.y * 4 * J };
    const piece = pieces.find((b) => pointInPolygon(q.x, q.y, b.polygon));
    const eps = 2 * J + 0.005, on = (v) => distTo(v, outer) <= eps, poly = piece ? piece.polygon : [];
    let along = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (on(a) && on(b) && on({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) along += Math.hypot(b.x - a.x, b.y - a.y);
    }
    const reach = Math.max(0, ...poly.map((v) => distTo(v, outer))), R = 2 * reach;
    const near = pieces.filter((b) => b !== piece && b.polygon.some((v) => Math.hypot(v.x - p.x, v.y - p.y) <= R));
    const depth = Math.max(0, ...near.flatMap((b) => b.polygon.filter((v) => Math.hypot(v.x - p.x, v.y - p.y) <= R).map((v) => distTo(v, outer))));
    // (tight: its own arc's tighter edge under tightMax x the depth -- the band rule lays it its pair; a gentle one fans)
    const a = arcs[0], tight = (((pointInPolygon(a.x, a.y, outer) ? a.r - depth : a.r) / depth) < CURVE_END_STONE_RULES.band.tightMax);
    return { p, piece, along, reach, depth, tight };
  });
  return { r, J, ends, pieces, outer, primitives };
}
/** Bare ground round the curve ends (within 1.5 D of one), in the band's outer `D` (no piece within 1.5 joints in any of 8
 *  directions -- a joint is not bare): its area, and where (rounded to a quarter inch). */
function bareOf(x, size, D, at0) {
  const { W } = SIZES[size], st = W / 400, R = 1.5 * x.J, bb = x.pieces.map((b) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const v of b.polygon) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    return { b, x0, y0, x1, y1 };
  });
  const cov = (qx, qy) => bb.some((o) => qx >= o.x0 && qx <= o.x1 && qy >= o.y0 && qy <= o.y1 && pointInPolygon(qx, qy, o.b.polygon));
  const dirs = [...Array(8)].map((_, i) => [Math.cos((i * Math.PI) / 4) * R, Math.sin((i * Math.PI) / 4) * R]);
  let total = 0; const at = {}, seen = new Set();
  for (const c of at0) for (let qy = Math.floor((c.y - 1.5 * D) / st) * st + st / 2; qy < c.y + 1.5 * D; qy += st) for (let qx = Math.floor((c.x - 1.5 * D) / st) * st + st / 2; qx < c.x + 1.5 * D; qx += st) {
    const key = Math.round(qx / st) + ':' + Math.round(qy / st); if (seen.has(key)) continue; seen.add(key);
    if (!pointInPolygon(qx, qy, x.outer) || distTo({ x: qx, y: qy }, x.outer) > D) continue;
    if (cov(qx, qy) || dirs.some(([dx, dy]) => cov(qx + dx, qy + dy))) continue;
    total += st * st; const k = (Math.round(qx * 4) / 4) + ',' + (Math.round(qy * 4) / 4); at[k] = +((at[k] || 0) + st * st).toFixed(4);
  }
  return { total, at };
}
const overlaps = (pieces) => {
  const out = [];
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i].polygon, b = pieces[j].polygon;
    const lap = polygonIntersection(a, b);
    const s = lap && lap.length >= 3 ? area(lap) : 0;
    if (s > 1e-4) out.push([pieces[i].id, pieces[j].id, +s.toFixed(5)]);
  }
  return out;
};

/** A corner stone (not a curve end's): an all-around arch's, or the Corners pick's square / block (engine.js motif facing). */
const isCorner = (b) => (b.part === 'cornerStone' && !b.curveEnd) || (b.quoinPart === 'stone' && !b.curveEnd && !b.quoinChain);
/** Arclength along the outer loop: s of a point (and how far off the loop it is), the loop's tangent there, its perimeter. */
function loopParam(outer) {
  const cs = [0];
  for (let i = 1; i <= outer.length; i++) cs.push(cs[i - 1] + Math.hypot(outer[i % outer.length].x - outer[i - 1].x, outer[i % outer.length].y - outer[i - 1].y));
  const per = cs[outer.length];
  const at = (q) => {
    let best = Infinity, s = 0, t = null;
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i], b = outer[(i + 1) % outer.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)), d = Math.hypot(q.x - a.x - u * dx, q.y - a.y - u * dy);
      if (d < best) { best = d; s = cs[i] + u * Math.sqrt(l2); t = { x: dx / Math.sqrt(l2), y: dy / Math.sqrt(l2) }; }
    }
    return { d: best, s, t };
  };
  return { at, per };
}
/** A stone's stretch of the outer edge and its two faces: [s0, s1] (s0 at sAt - its share before), each face's skew off the
 *  edge's normal at its outer corner (degrees) and whether that corner stands on an arc (a ring joint) or a straight (a
 *  course joint); the along-edge gap to another piece. */
function stoneOf(x, piece, sAt) {
  const { at, per } = loopParam(x.outer), eps = 2 * x.J + 0.005, poly = piece.polygon;
  const rel = (s) => { let d = s - sAt; while (d > per / 2) d -= per; while (d < -per / 2) d += per; return d; };
  const on = poly.map((v) => { const a = at(v); return { v, ...a, r: rel(a.s), on: a.d <= eps }; });
  const outerOnes = on.filter((o) => o.on);
  const lo = outerOnes.reduce((m, o) => (o.r < m.r ? o : m)), hi = outerOnes.reduce((m, o) => (o.r > m.r ? o : m));
  // (a face: from its outer corner along the stone's side, over every vertex in line with it (within 2 deg), to its inner corner)
  const face = (o) => {
    const i = on.indexOf(o), n = on.length, sd = [1, -1].find((k) => !on[(i + k + n) % n].on);
    if (sd == null) return { o: o.v, q: null, skew: 90 };
    let q = on[(i + sd + n) % n].v;
    // (in line with its FIRST edge: a fine-tessellated arc after the face -- the tight arc's inner edge on a straight stone,
    // claude 13 -- turns under 2 deg a vertex and crept in as the face when each step was read against the last)
    const a = Math.atan2(q.y - o.v.y, q.x - o.v.x);
    for (let k = i + 2 * sd; Math.abs(k - i) < n; k += sd) {
      const w = on[((k % n) + n) % n].v, b = Math.atan2(w.y - o.v.y, w.x - o.v.x);
      if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > (2 * Math.PI) / 180 || Math.hypot(w.x - o.v.x, w.y - o.v.y) <= Math.hypot(q.x - o.v.x, q.y - o.v.y)) break;
      q = w;
    }
    // (skew off the contour's own normal there: the arc's radius, the line's normal -- not a sampled chord's)
    const pr = x.primitives.reduce((m, c) => { const d = distTo(o.v, c.type === 'line' ? [c.p0, c.p1] : sampleLoop([c])); return d < m.d ? { d, c } : m; }, { d: Infinity, c: null }).c;
    const t = pr && pr.type === 'arc' ? (() => { const rx = o.v.x - pr.cx, ry = o.v.y - pr.cy, l = Math.hypot(rx, ry) || 1; return { x: -ry / l, y: rx / l }; })()
      : pr ? (() => { const lx = pr.p1.x - pr.p0.x, ly = pr.p1.y - pr.p0.y, l = Math.hypot(lx, ly) || 1; return { x: lx / l, y: ly / l }; })() : o.t;
    const dx = q.x - o.v.x, dy = q.y - o.v.y, l = Math.hypot(dx, dy) || 1;
    return { o: o.v, q, skew: (Math.asin(Math.min(1, Math.abs((dx * t.x + dy * t.y) / l))) * 180) / Math.PI };
  };
  return { r0: lo.r, r1: hi.r, faces: [face(lo), face(hi)] };
}
const alongGap = (x, a, b) => {
  const { at, per } = loopParam(x.outer), eps = 2 * x.J + 0.005, sp = (p) => p.polygon.map(at).filter((o) => o.d <= eps).map((o) => o.s);
  let g = Infinity;
  for (const u of sp(a)) for (const v of sp(b)) { const d = Math.abs(u - v); g = Math.min(g, d, per - d); }
  return g;
};

/** A piece's narrowest end against the least width `w` (Fred's short grain: no needle tip, no sliver): from each corner, how
 *  far in (in w) before the piece is w wide -- the nearest point a disc w across fits in it (Infinity: nowhere, a sliver).
 *  A square or mitred corner of a whole piece is under 1.5; a needle end, or a flat end narrower than w, is more. */
function narrowEndOf(poly, w) {
  const xs = poly.map((v) => v.x), ys = poly.map((v) => v.y), st = w / 8, centres = [];
  const edgeDist = (q) => { let d = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)); d = Math.min(d, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy)); } return d; };
  for (let x = Math.min(...xs) + st / 2; x < Math.max(...xs); x += st) for (let y = Math.min(...ys) + st / 2; y < Math.max(...ys); y += st) {
    if (pointInPolygon(x, y, poly) && edgeDist({ x, y }) >= w / 2) centres.push({ x, y });
  }
  if (!centres.length) return Infinity;
  return Math.max(...poly.map((v) => Math.min(...centres.map((c) => Math.hypot(c.x - v.x, c.y - v.y))))) / w;
}

const CASES = Object.freeze([
  ['arch_bead_all + Rosette, curve ends on', {}],
  ['three_band + Rosette, curve ends on (the Corners pick)', { frameBandPreset: 'three_band' }],
]);
/** + at 4.5x6.5 the same board after board-scale-audit's Scale to fit (brickSettings.presetScale 0.45: the inch stones scaled). */
const casesAt = (size) => (size === '4.5x6.5' ? [...CASES, ...CASES.map(([n, o]) => [n + ', presetScale 0.45', { ...o, presetScale: S }])] : CASES);

const B_CASES = Object.freeze([
  ...C64_SIZES.flatMap((size) => casesAt(size).map(([name, over]) => [size, `claude 64 ${size}: ${name}`, over])),
  ['claude 13', 'claude 13 4.5x6.5: Arch keystone all around, portal, Square + Palmette, curve ends off', {}],
]);
describe('curve-end-wider (Fred 2026-12-31, "2 mitred stones"): every board lays every curve end two full-depth stones, mitred where the bands meet', () => {
  for (const [size, name, over] of B_CASES) {
    it(name, () => {
      const set = settingsAt(size, over), was = curveEnds(size, set, true), now = curveEnds(size, set), J = now.J, L = set.sizeByElement.frame; // the frame's brick
      const bs = brickSetById(set.setIds.frame), minW = (FAN_MIN_TIP_OF_HEIGHT * L * bs.brickHeightIn) / bs.brickLengthIn; // Fred's short grain: the least end
      expect(now.ends.length).toBe(4);
      // (Fred 2026-12-31, template_2 9x12 gauged: "should the curve really have stone there" -- only a tight curve end takes its
      // pair; a gentle one fans, always: claude 13's upper curves, R/depth 0.62)
      const tightEnds = now.ends.filter((e) => e.tight);
      const mitred = now.pieces.filter((b) => b.mitreStone), corners = now.pieces.filter(isCorner);
      // (claude 13's S-bends: Fred 2026-12-31 "I dont like that stone merge, they should miter" -- never one curve stone for two
      // curve ends: 2 or 3 curve stones mitred to each other between the two straights, stone-slabs.js meetPlanOf / abutPairsOf)
      const s13 = size === 'claude 13';
      if (s13) { expect(tightEnds.length).toBe(2); expect(mitred.length).toBeGreaterThanOrEqual(4); expect(mitred.length).toBeLessThanOrEqual(6); } else expect(mitred.length).toBe(8);
      const near = (e, kind) => mitred.filter((b) => b.mitreStone === kind).reduce((m, b) => { const d = Math.min(...b.polygon.map((v) => Math.hypot(v.x - e.p.x, v.y - e.p.y))); return d < m.d ? { d, b } : m; }, { d: Infinity, b: null }).b;
      const pairs = tightEnds.map((e) => ({ e, st: near(e, 'straight'), cv: near(e, 'curve') }));
      expect(new Set(pairs.map((x) => x.st)).size).toBe(tightEnds.length); // each tight curve end its own straight stone
      expect(new Set(pairs.map((x) => x.cv)).size).toBe(tightEnds.length); // and its own curve stone (never an S-bend's shared one)
      for (const cv of mitred.filter((b) => b.mitreStone === 'curve')) expect(mitred.filter((b) => b.mitreStone === 'straight' && Math.min(...b.polygon.flatMap((u) => cv.polygon.map((v) => Math.hypot(u.x - v.x, u.y - v.y)))) < 2 * J).length, `${cv.id}: straights it meets`).toBeLessThanOrEqual(1);
      const vdist = (a, b) => Math.min(...a.polygon.flatMap((u) => b.polygon.map((v) => Math.hypot(u.x - v.x, u.y - v.y))));
      for (const { e, st, cv } of pairs) {
        const at = `${name} @ (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)}) depth ${e.depth.toFixed(3)} ${st.id} + ${cv.id}`;
        const sAt = loopParam(now.outer).at(e.p).s;
        // (Fred's approved claude 64 all around, 2026-12-31: each curve stone its straight's size -- 0.33 / 0.33 and 0.31 / 0.31 sq in
        // at 4.5x6.5 -- running on past its fillet's end into the main arc for it; cut at the fillet's end it was 0.20 beside 0.33)
        if (!s13 && !over.frameBandPreset) { const q = Math.abs(signedArea(st.polygon)) / Math.abs(signedArea(cv.polygon)); expect(q, `${at} straight / curve area`).toBeGreaterThan(0.9); expect(q, `${at} straight / curve area`).toBeLessThan(1.1); }
        for (const b of [st, cv]) {
          expect(isCorner(b), at).toBe(false); // never with a corner stone
          expect(Math.max(...b.polygon.map((v) => distTo(v, now.outer))), `${at} ${b.id} reach`).toBeGreaterThanOrEqual(e.depth - 2 * J); // the band's whole depth
          expect(b.quoinLook ? b.quoinLook.face : 'plain', at).not.toBe('motif'); // no Ornaments pick on these boards: no motif
        }
        // the straight one's far face a course joint, the curve one's a ring joint: square to the outer edge (its normal: radial on the curve)
        const fs = stoneOf(now, st, sAt), fc = stoneOf(now, cv, sAt), faces = `${at} ${JSON.stringify({ fs, fc })}`;
        const far = (f, other) => (vdist({ polygon: [f.faces[0].o] }, other) > vdist({ polygon: [f.faces[1].o] }, other) ? [f.faces[0], f.faces[1]] : [f.faces[1], f.faces[0]]);
        const [sFar, sNear] = far(fs, cv), [cFar, cNear] = far(fc, st);
        // (within 5 deg: the stones' sides are the normals of the band's sampled outer edge -- up to 4.2 deg off the true radius
        // MEASURED on claude 64's 0.58 in arc at 4.5x6.5)
        // (an S-bend's two curve stones share their far face, at the curve's turn: no ring there to be square to)
        // (or a middle curve stone between them: claude 13 may take 3 -- its far face that stone's)
        const sBend = mitred.some((x) => x !== cv && x.mitreStone === 'curve' && alongGap(now, cv, x) < 2 * J);
        expect(sFar.skew, faces).toBeLessThan(5);
        if (!sBend) expect(cFar.skew, faces).toBeLessThan(5);
        // the mitre: the two near faces one line, a joint apart
        const ang = (f) => Math.atan2(f.q.y - f.o.y, f.q.x - f.o.x), dA = Math.abs(Math.atan2(Math.sin(ang(sNear) - ang(cNear)), Math.cos(ang(sNear) - ang(cNear))));
        expect(Math.min(dA, Math.PI - dA) * 180 / Math.PI, faces).toBeLessThan(3);
        const ux = Math.cos(ang(sNear)), uy = Math.sin(ang(sNear)), gapM = Math.abs((cNear.o.x - sNear.o.x) * -uy + (cNear.o.y - sNear.o.y) * ux);
        expect(gapM, faces).toBeGreaterThan(0.5 * J);
        expect(gapM, faces).toBeLessThan(2 * J + 1e-3);
        // each about the depth along the outer edge, at least half of it (mitreMinShare)
        // (an S-bend's curve stones are cut by area -- 2 or 3 mitred to each other, meetPlanOf -- so one on the outer side of
        // the turn can be short along the outer edge: instead about its straight's size, 0.5 - 2 x its area)
        for (const f of sBend ? [fs] : [fs, fc]) expect(f.r1 - f.r0, faces).toBeGreaterThanOrEqual(0.5 * e.depth - 2 * J);
        if (sBend) { const q = Math.abs(signedArea(st.polygon)) / Math.abs(signedArea(cv.polygon)); expect(q, `${at} straight / curve area`).toBeGreaterThan(0.5); expect(q, `${at} straight / curve area`).toBeLessThan(2); }
        // at least a brick along the edge from every other stone -- but two curve stones of an S-bend too short for both and a
        // brick, which meet at one joint
        // (an S-bend's other pair whose curve stone abuts this one's: no brick between them at all, so not measured)
        // (a fillet pair's straight stone too close to a corner stone for its size and a brick between meets it at one joint --
        // Fred 2026-12-31, "same size as their partner": fitStones join -- so a corner stone a joint off the straight one is too)
        const abutting = pairs.filter((x) => x.cv !== cv && alongGap(now, cv, x.cv) < 2 * J);
        const others = [...corners, ...pairs.filter((x) => x.cv !== cv && !abutting.includes(x)).flatMap((x) => [x.st, x.cv])];
        for (const o of others) {
          const g = Math.min(alongGap(now, st, o), alongGap(now, cv, o)), joined = corners.includes(o) && alongGap(now, st, o) < 2 * J && alongGap(now, cv, o) >= L - J;
          if (!joined) expect(g, `${at} gap to ${o.id} ${g.toFixed(3)} (L ${L})`).toBeGreaterThanOrEqual(L - J);
        }
      }
      // at every corner -- the two stones and every piece beside them within the band's depth of the curve end -- no needle
      // end and no sliver: its narrowest end at least minW (Fred: "a concave shape that isn't fragile", his short grain; the
      // lay before had up to 5.4 x minW there: the old wedge stones and the bits round them)
      const round = now.pieces.filter((b) => (mitred.includes(b) || mitred.some((m) => vdist(b, m) < 2 * J)) && pairs.some(({ e }) => b.polygon.some((v) => Math.hypot(v.x - e.p.x, v.y - e.p.y) < e.depth)));
      for (const b of round) {
        const n = narrowEndOf(b.polygon, minW);
        if (process.env.TIPS && n > 1.2) console.log('TIP', name, b.id, b.mitreStone || b.part || '', n.toFixed(2), JSON.stringify(b.polygon.map((v) => [+v.x.toFixed(3), +v.y.toFixed(3)])));
        expect(n, `${name} ${b.id} narrowest end (minW ${minW.toFixed(3)})`).toBeLessThanOrEqual(1.5);
      }
      expect(overlaps(now.pieces)).toEqual([]);
      expect(now.r.archStep || 0).toBe(was.r.archStep || 0); // the arch keeps its rung
      // no new bare ground in the band (wider than a joint)
      const D = 0.95 * Math.min(...now.ends.map((e) => e.depth)), pts = now.ends.map((e) => e.p), bareWas = bareOf(was, size, D, pts), bareNow = bareOf(now, size, D, pts);
      if (process.env.BARE) console.log('BARE', size, name, bareWas.total.toFixed(4), JSON.stringify(bareWas.at), '->', bareNow.total.toFixed(4), JSON.stringify(bareNow.at));
      expect(bareNow.total).toBeLessThanOrEqual(bareWas.total + 1e-3 * D * D);
    });
  }
});

const centreOf = (poly) => poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, y: a.y + p.y / poly.length }), { x: 0, y: 0 });
/** Every motif stone faces the opening (a board axis, toward the centre). Since ornament-families (main, Fred 2026-12-31) a
 *  stone's motif is the Ornaments pick of its family -- Blocks: corner stones and a mitred pair's straight stone; Curve stones:
 *  its curve stone -- so a Blocks pick leaves the mitred CURVE stones without a motif. */
function motifsAndMitres(r, c) {
  const pieces = [...r.frameBricks, ...(r.archBricks || [])], motifs = pieces.filter((b) => b.quoinLook && b.quoinLook.face === 'motif');
  for (const b of motifs) {
    const u = b.quoinLook.motifUp, at = `${b.id} ${JSON.stringify(u)}`, m = centreOf(b.polygon);
    expect(u, at).toBeTruthy();
    expect(Math.abs(u.x) + Math.abs(u.y), at).toBe(1); // a quarter turn: a board axis
    expect(u.x * (c.x - m.x) + u.y * (c.y - m.y), at).toBeGreaterThan(0); // toward the inside
    expect(b.mitreStone, at).not.toBe('curve'); // (a Blocks pick: never the curve stone)
  }
  return { motifs, mitred: pieces.filter((b) => b.mitreStone) };
}
describe('curve-end-wider: every motif faces the opening (Fred: "the ornements should face inward"); the Corners face stays on the mitred stones', () => {
  const ROSETTE = { frameOrnaments: { blocks: { motif: 'bold_rosette' } } }; // (the retired Rosette corner's motif: Ornaments > Blocks)
  for (const size of C64_SIZES) for (const [name, over] of CASES) {
    it(`claude 64 ${size}: ${name}`, () => {
      const c = { x: SIZES[size].W / 2, y: SIZES[size].H / 2 }, { motifs, mitred } = motifsAndMitres(lay(size, settingsAt(size, { ...over, ...ROSETTE })).r, c);
      expect(motifs.length).toBeGreaterThanOrEqual(2); // the corner stones take the Blocks pick
      expect(mitred.length).toBe(8);
      for (const b of mitred.filter((m) => m.mitreStone === 'curve')) expect(b.quoinLook && b.quoinLook.face, b.id).toBe('plain'); // no Curve stones pick: plain
      // with no pick at all no stone carries a motif (the Rosette corner type lays plain stones)
      expect(motifsAndMitres(lay(size, settingsAt(size, over)).r, c).motifs).toEqual([]);
      // the lay of before: up the board (no motifUp: height-profile.js QUOIN_MOTIF_UP)
      const was = lay(size, settingsAt(size, { ...over, ...ROSETTE }), true).r;
      expect([...was.frameBricks, ...(was.archBricks || [])].filter((b) => b.quoinLook && b.quoinLook.face === 'motif' && b.quoinLook.motifUp)).toEqual([]);
    });
  }
  for (const size of C64_SIZES) {
    it(`claude 64 ${size}: Corners Cushion -- both mitred stones of each curve end take the cushion's pillow face`, () => {
      const { mitred } = motifsAndMitres(lay(size, settingsAt(size, { frameQuoin: { type: 'cushion', curveEnds: 'on' } })).r, { x: SIZES[size].W / 2, y: SIZES[size].H / 2 });
      expect(mitred.length).toBe(8);
      for (const b of mitred) expect(b.quoinLook && b.quoinLook.face, b.id).toBe('pillow');
    });
  }
});

describe('curve-end-wider: claude 13 -- two mitred stones at each curve end; the Blocks motifs face in', () => {
  it('the mitred curve stones are plain (no Curve stones pick); every motif faces the opening, the corners on the vertical axis', () => {
    const { motifs, mitred } = motifsAndMitres(lay('claude 13', settingsAt('claude 13', { frameOrnaments: { blocks: { motif: 'palmette' } } })).r, { x: 2.25, y: 3.25 });
    expect(mitred.length).toBeGreaterThanOrEqual(4); // (each S-bend's tight end: its straight and curve stone; its gentle end fans -- Fred 2026-12-31)
    for (const b of mitred.filter((m) => m.mitreStone === 'curve')) expect(b.quoinLook && b.quoinLook.face, b.id).toBe('plain');
    expect(motifs.length).toBeGreaterThanOrEqual(2);
    for (const b of motifs) if (b.part === 'cornerStone') expect(b.quoinLook.motifUp.x, b.id).toBe(0); // corners face on the vertical axis
  });
});

describe('curve-end-wider: the app lays every board with the rule, saved ones too (Fred 2026-12-31: "saved boards, I don\'t care")', () => {
  it('brickLayInput sends the band rule to the frame and the arch, with no key on the board', () => {
    const s = settingsAt('10x14');
    expect(s.curveEndStone).toBeUndefined();
    const input = brickLayInput(editorOf(10, 14), s, { primitives: primsOf('10x14', 0.0625), bands: frameBandsOf(s), templateId: 'template_10' });
    expect(input.frame.curveEndStones).toBe('band');
    expect(input.arch && input.arch.curveEndStones).toBe('band');
  });
});

/** Fred 2026-12-31, the rules: a tight curve end gets its pair; the straight stone "may meet the corner stone at one joint"; if
 *  stones can't fit, "fall back to fan or main's lay". The sweep's boards where a tight end had lost the stone main had. */
describe('curve-end-wider: a tight curve end keeps a stone wherever main had one -- its pair where its straight has room, else main\'s stone', () => {
  const STONES = new Set(['keystone', 'springer', 'sillBlock', 'voussoirStone', 'cornerStone']);
  const dp = (q, p) => { if (pointInPolygon(p.x, p.y, q)) return 0; let d = Infinity; for (let i = 0; i < q.length; i++) { const u = q[i], w = q[(i + 1) % q.length], dx = w.x - u.x, dy = w.y - u.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2)); d = Math.min(d, Math.hypot(p.x - u.x - t * dx, p.y - u.y - t * dy)); } return d; };
  const gap = (a, b) => Math.min(...a.flatMap((u) => [dp(b, u)]), ...b.flatMap((u) => [dp(a, u)]));
  const laid = (size, preset) => {
    const set = settingsAt(size, { frameBandPreset: preset }), { r, primitives } = lay(size, set), pieces = [...r.frameBricks, ...(r.archBricks || [])];
    const bs = brickSetById(set.setIds.frame), J = set.groutByElement.frame, ends = contourJoints(primitives).filter((j) => j.kind === 'curveEnd');
    return { r, pieces, ends, J, stones: pieces.filter((b) => b.mitreStone || STONES.has(b.part)), W: SIZES[size].W, bs };
  };
  it('template_11 4.5x6.5, large bricks, Arch banded all around: all four tight ends their pair, each on its own side of the opening', () => {
    // (the upper right end's slab folded across the narrow opening onto the left band -- one 1.3 sq in stone there, none on the
    // right: stone-slabs.js fanSlabOf takes the part on its own stretch of the edge)
    const { r, ends, pieces, W } = laid('t11 4.5 large', 'arch_banded_all');
    expect(r.archFit).toBeUndefined();
    expect(ends.length).toBe(4);
    for (const e of ends) {
      const near = (kind) => pieces.filter((b) => b.mitreStone === kind).sort((a, b) => dp(a.polygon, e.p) - dp(b.polygon, e.p))[0];
      const st = near('straight'), cv = near('curve'), at = `end (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`;
      expect(st && dp(st.polygon, e.p), `${at} straight stone`).toBeLessThan(0.2);
      expect(cv && dp(cv.polygon, e.p), `${at} curve stone`).toBeLessThan(0.4);
      for (const b of [st, cv]) for (const v of b.polygon) expect((v.x - W / 2) * (e.p.x - W / 2), `${at} ${b.id} on its side`).toBeGreaterThan(0);
      const q = Math.abs(signedArea(st.polygon)) / Math.abs(signedArea(cv.polygon));
      expect(q, `${at} straight / curve area`).toBeGreaterThan(0.5); expect(q, `${at} straight / curve area`).toBeLessThan(2);
    }
  });
  it('template_4 4.5x6.5, large bricks, Arch keystone all around: the lowest tight end\'s pair meets the sill block at one joint', () => {
    // (the pair's straight reached the sill block under it and the pair was dropped: it is cut back to a joint off it)
    const { r, ends, pieces, J } = laid('t4 4.5 large', 'arch_keystone_all');
    expect(r.archFit).toBeUndefined();
    const sills = pieces.filter((b) => b.part === 'sillBlock'), low = ends.filter((e) => e.p.y > 4.5); // (the right side's lower end, at (4.19, 4.72): the template's sides differ)
    expect(sills.length).toBe(2); expect(low.length).toBe(1);
    for (const e of low) {
      const st = pieces.filter((b) => b.mitreStone === 'straight').sort((a, b) => dp(a.polygon, e.p) - dp(b.polygon, e.p))[0], at = `end (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`;
      expect(st && dp(st.polygon, e.p), `${at} straight stone`).toBeLessThan(0.2);
      const g = Math.min(...sills.map((b) => gap(st.polygon, b.polygon)));
      expect(g, `${at} joint to the sill block`).toBeGreaterThan(0.5 * J); expect(g, `${at} joint to the sill block`).toBeLessThan(2 * J);
    }
  });
  // (Fred: the straight stone about its curve partner's size, 0.5 - 2 x -- the Corners pick's pairs on a waist too short for
  // two curve stones at their straights' size and a brick between: the curve stones meet at one joint)
  it.each([['t1 10 large', 'template_1 10x14'], ['t3 9 large', 'template_3 9x12']])('%s, large bricks, Dentil cornice (the Corners pick): every pair within 0.5 - 2 x', (size) => {
    // (MEASURED before: template_1 0.31 sq in curve stones beside 3.26 straights -- the joined pair's curve end snapped in a
    // course; template_3 0.47 beside 2.60 -- a brick kept between the two curve stones of its short waist)
    const { ends, pieces } = laid(size, 'dentil_cornice');
    expect(ends.length).toBe(4);
    for (const e of ends) {
      const near = (kind) => pieces.filter((b) => b.mitreStone === kind).sort((a, b) => dp(a.polygon, e.p) - dp(b.polygon, e.p))[0];
      const st = near('straight'), cv = near('curve'), at = `end (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`;
      expect(st && cv, at).toBeTruthy();
      const q = Math.abs(signedArea(st.polygon)) / Math.abs(signedArea(cv.polygon));
      expect(q, `${at} straight / curve area`).toBeGreaterThan(0.5); expect(q, `${at} straight / curve area`).toBeLessThan(2);
    }
  });
  // (a stone is the band under its own stretch of the edge: stone-slabs.js fanSlabOf, under the mitre rule)
  it('template_4 4.5x6.5, large bricks, Arch head all around: the lowest pair stays in its band -- no strip along the sill', () => {
    // (MEASURED before: the curve stone 2.22 in across, a strip 0.1 in high from the jamb's foot along the sill; the straight 1.30)
    const { r, pieces } = laid('t4 4.5 large', 'arch_head_all');
    expect(r.archFit).toBeUndefined();
    const mitred = pieces.filter((b) => b.mitreStone);
    expect(mitred.length).toBe(8);
    for (const b of mitred) { const xs = b.polygon.map((v) => v.x); expect(Math.max(...xs) - Math.min(...xs), `${b.id} ${b.mitreStone} across`).toBeLessThan(1.3); }
  });
  it('template_4 10x14, large bricks, Arch alternating all around: no hairline along a curve stone\'s face', () => {
    // (MEASURED before: the upper left curve stone ran on 1.2 in past the band's inner edge, 0.006 in wide, to x 2.61)
    const { ends, pieces } = laid('t4 10 large', 'arch_alt_all'), e = ends.filter((j) => j.p.x < 5).sort((a, b) => a.p.y - b.p.y)[0];
    const cv = pieces.filter((b) => b.mitreStone === 'curve').sort((a, b) => dp(a.polygon, e.p) - dp(b.polygon, e.p))[0];
    expect(cv && dp(cv.polygon, e.p)).toBeLessThan(1);
    expect(Math.max(...cv.polygon.map((v) => v.x)), 'the curve stone ends at the band\'s inner edge').toBeLessThan(1.9);
  });
  it('template_4 9x12, large bricks, Three band (the Corners pick): no curve stone round the whole waist', () => {
    // (two pairs whose curves face each other across the waist meet at one joint only where that brings both inside 0.5 - 2 x:
    // MEASURED before, one curve stone took the whole run to the other pair's face, a C round the waist)
    const { pieces } = laid('t4 9 large', 'three_band'), curves = pieces.filter((b) => b.mitreStone === 'curve');
    expect(curves.length).toBe(4);
    for (const b of curves) expect(Math.abs(signedArea(b.polygon)), `${b.id} sq in`).toBeLessThan(2);
  });
  // (the advisor's round, 2027-01-01 -- Fred's same-size rule where the pair's own sizing could not reach it: a straight over
  // 2 x its curve stone is cut in two by a square joint; one with room grows to the stone beside it; a curve stone is sized
  // to its straight as joined)
  const pairsOf = (size, preset) => {
    const { r, ends, pieces } = laid(size, preset), out = [], k = SIZES[size].W / 4.5; // (a pair is at its curve end: the reach at the board's scale)
    for (const e of ends) {
      const near = (kind) => pieces.filter((b) => b.mitreStone === kind).sort((a, b) => dp(a.polygon, e.p) - dp(b.polygon, e.p))[0];
      const st = near('straight'), cv = near('curve');
      if (st && cv && dp(st.polygon, e.p) < 0.2 * k && dp(cv.polygon, e.p) < 0.65 * k) out.push({ at: `end (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`, st, cv, q: area(st.polygon) / area(cv.polygon) });
    }
    return { r, pairs: out, pieces, ends };
  };
  it.each([
    ['t8 10 large', 'arch_keystone_all', 3], // (MEASURED before: 2.16 -- a 2.29 sq in straight beside a 1.06 curve stone, joined to the corner stone; the 4th end: main's stone)
    ['t4 9 large', 'arch_keystone_all', 4], // (0.34 -- the straight shortened for a whole brick over the sill block, 0.40 beside 1.15)
    ['t4 9 large', 'arch_alt_all', 4], // (2.50 -- the straight joined to the stone above)
    ['t4 4.5 large', 'three_band', 4], // (0.30 and 2.45 -- the Corners pick)
    ['t3 9 large', 'arch_head_all', 4], // (0.46 -- a waist springer's slab laid 0.32 in off its stretch)
    ['t10 9 small', 'dentil_cornice', 4], // (2.69 -- a curve stone sized for the straight before it was joined to the corner stone)
  ])('%s, %s: every pair laid is within 0.5 - 2 x (%i pairs)', (size, preset, n) => {
    const { r, pairs } = pairsOf(size, preset);
    expect(r.archFit).toBeUndefined();
    expect(pairs.length).toBe(n);
    for (const x of pairs) { expect(x.q, `${x.at} straight / curve area`).toBeGreaterThanOrEqual(0.5); expect(x.q, `${x.at} straight / curve area`).toBeLessThanOrEqual(2); }
  });
  it('template_8 10x14, large bricks, Arch keystone all around: the long straight beside the corner stone is two stones, cut square', () => {
    const { pairs, pieces } = pairsOf('t8 10 large', 'arch_keystone_all'), top = pairs.filter((x) => x.at.includes(', 0.31)'));
    expect(top.length).toBe(1);
    const x = top[0], xs = x.st.polygon.map((v) => v.x), ys = x.st.polygon.map((v) => v.y);
    // (the far stone: a plain springer on the same course, a joint off the straight's square face)
    const far = pieces.filter((b) => b.part === 'springer' && !b.mitreStone && Math.abs(Math.min(...b.polygon.map((v) => v.y)) - Math.min(...ys)) < 1e-6 && Math.abs(Math.max(...b.polygon.map((v) => v.y)) - Math.max(...ys)) < 1e-6);
    expect(far.length).toBe(1);
    const fx = far[0].polygon.map((v) => v.x), g = Math.min(Math.abs(Math.min(...fx) - Math.max(...xs)), Math.abs(Math.min(...xs) - Math.max(...fx)));
    expect(g, 'one joint between the two').toBeGreaterThan(0.5 * 0.0285); expect(g).toBeLessThan(0.06);
    expect(area(far[0].polygon) / area(x.st.polygon), 'the two halves about the same').toBeGreaterThan(0.8);
    expect(area(far[0].polygon) / area(x.st.polygon)).toBeLessThan(1.25);
  });
  it('template_19 10x14, large bricks, Three band: the head\'s top ends, no square cut on their straight run bringing the pair in, fan as main\'s', () => {
    // (MEASURED before: 2.05 and 2.18 sq in straights, each round most of its turn, beside 0.73 curve stones meeting at the top)
    const { pairs, pieces, ends } = pairsOf('t19 10 large', 'three_band'), top = ends.filter((e) => e.p.y < 2);
    expect(top.length).toBe(2);
    for (const e of top) expect(pieces.filter((b) => b.mitreStone && dp(b.polygon, e.p) < 2).length, `mitred stones at (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`).toBe(0);
    // (the two waist ends keep their pairs. corner-stones-full-size 2027-01-01, MEASURED: the two bottom ends' pairs are gone --
    // the bottom corner stones, skipped before for lack of room, are laid at the size set and stand on that ground; 4 before)
    expect(pairs.length).toBe(2);
    for (const x of pairs) { expect(x.q, x.at).toBeGreaterThanOrEqual(0.5); expect(x.q, x.at).toBeLessThanOrEqual(2); }
  });
  it('template_2 9x12, Three band: the fan beside each curve stone starts on the stone\'s own face -- no wedge brick along it', () => {
    // (MEASURED before: a 0.09 sq in brick 1.1 in long running to 0.01 in along the right curve stone's face, 8.4 x under the
    // short grain, and a 0.11 one on the left, 6.2 x: the stone's face is moved off its arc's centre, the fan started on the
    // edge's normal)
    const size = 't2 9', set = settingsAt(size, { frameBandPreset: 'three_band' }), { r } = lay(size, set), bs = brickSetById(set.setIds.frame);
    const minW = (set.sizeByElement.frame * bs.brickHeightIn) / bs.brickLengthIn * FAN_MIN_TIP_OF_HEIGHT;
    const outer = r.frameBricks.filter((b) => b.bandIndex === 0 && !b.mitreStone && !b.curveEnd && b.polygon.every((v) => v.y > 2 && v.y < 4));
    // corner-stones-full-size 2027-01-01, MEASURED: the neck's two top corner stones, skipped before for lack of room, are laid at
    // the size set and stand on the whole of these fans (4 pieces before) -- no brick is left beside the curve stones here
    expect(outer.length).toBe(0);
    for (const b of outer) expect(narrowEndOf(b.polygon, minW), `${b.id} narrow end, x short grain`).toBeLessThan(3);
  });
  it('template_1 10x14, Florentine: a curve stone joined to the corner stone keeps its end on the soldier course\'s joint -- no strip of a brick beside it', () => {
    // (MEASURED before: the curve stone cut back to 1.00 x its straight, 0.1 in off the joint, left a 0.12 sq in strip of the
    // soldier course 1 in long, one short grain wide -- 8.0 and 8.2 x at two of the four ends; whole soldiers there are 0.39)
    const size = 't1 10', set = settingsAt(size, { frameBandPreset: 'florentine_architrave' }), { r } = lay(size, set);
    const A = (q) => Math.abs(q.reduce((t, v, i) => { const w = q[(i + 1) % q.length]; return t + v.x * w.y - w.x * v.y; }, 0)) / 2;
    const soldiers = r.frameBricks.filter((b) => b.bandIndex === 2 && !b.mitreStone && !b.curveEnd && b.polygon.every((v) => v.y > 4 && v.y < 10));
    expect(soldiers.length).toBeGreaterThan(8);
    const full = Math.max(...soldiers.map((b) => A(b.polygon)));
    for (const b of soldiers) expect(A(b.polygon) / full, `${b.id} share of a whole soldier`).toBeGreaterThan(0.5);
  });
  it('template_4 9x12, large bricks, Arch keystone all around: no ring piece cut to a needle beside the stones', () => {
    // (MEASURED before: a ring piece of 0.097 sq in beside the right curve stone, its narrow end 3.2 x the short grain -- over
    // the absorb floor, so it stayed; a cut piece under half its row's whole brick with a needle end is a bit now)
    const size = 't4 9 large', set = settingsAt(size, { frameBandPreset: 'arch_keystone_all' }), { r } = lay(size, set), bs = brickSetById(set.setIds.frame);
    const minW = (set.sizeByElement.frame * bs.brickHeightIn) / bs.brickLengthIn * FAN_MIN_TIP_OF_HEIGHT;
    const rings = (r.archBricks || []).filter((b) => b.part === 'ring');
    expect(rings.length).toBeGreaterThan(20);
    for (const b of rings) expect(narrowEndOf(b.polygon, minW), `${b.id} narrow end, x short grain`).toBeLessThan(2.5);
  });
  it('template_4 10x14, large bricks, Three band: no fan brick cut to a needle by a curve stone', () => {
    // (MEASURED before: a fan brick cut by the curve stone's face to 0.30 sq in of a 0.72 row, its narrow end 4.0 x the short
    // grain, and a 2.8 x one across the board; each is taken into its row neighbour now)
    const size = 't4 10 large', set = settingsAt(size, { frameBandPreset: 'three_band' }), { r } = lay(size, set), bs = brickSetById(set.setIds.frame);
    const minW = (set.sizeByElement.frame * bs.brickHeightIn) / bs.brickLengthIn * FAN_MIN_TIP_OF_HEIGHT;
    const band = r.frameBricks.filter((b) => b.bandIndex === 0 && !b.mitreStone && !b.curveEnd && !b.quoinPart);
    expect(band.length).toBeGreaterThan(20);
    for (const b of band) expect(narrowEndOf(b.polygon, minW), `${b.id} narrow end, x short grain`).toBeLessThan(2.5);
  });
  it('template_3 9x12, large bricks, Arch head all around: the waist\'s mirrored pairs are the same size', () => {
    // (MEASURED before: 1.70 / 3.73 on the right, 2.24 / 2.24 on the left)
    const { pairs } = pairsOf('t3 9 large', 'arch_head_all'), up = pairs.filter((x) => x.at.includes(', 4.74)'));
    expect(up.length).toBe(2);
    expect(area(up[0].st.polygon)).toBeCloseTo(area(up[1].st.polygon), 2);
    expect(area(up[0].cv.polygon)).toBeCloseTo(area(up[1].cv.polygon), 2);
  });
  it('pairSettleOf: within the rule as laid; a straight over 2 x its curve stone cut square in two; one under half sent back', () => {
    const jt = { p: { x: 0, y: 0 }, into: { x: 0, y: 1 } }, rect = (y0, y1) => [{ x: 0, y: y0 }, { x: 1, y: y0 }, { x: 1, y: y1 }, { x: 0, y: y1 }];
    const curve = (a) => [{ x: 0, y: 0.1 }, { x: 1, y: 0.1 }, { x: 1, y: 0.1 + a }, { x: 0, y: 0.1 + a }], o = { J: 0.02, depth: 1, minW: 0.1, minAlong: 0.25 };
    expect(pairSettleOf('band', rect(-1, 0), [curve(0.8)], jt, o)).toBeNull();
    const v = pairSettleOf('band', rect(-2, 0), [curve(0.8)], jt, o);
    expect(v.fallback).toBeUndefined();
    expect(Math.max(...v.near.map((q) => q.y))).toBeCloseTo(0, 9); // (near: the one on the curve's side)
    expect(Math.min(...v.far.map((q) => q.y))).toBeCloseTo(-2, 9);
    expect(Math.min(...v.near.map((q) => q.y)) - Math.max(...v.far.map((q) => q.y))).toBeCloseTo(0.02, 6); // (a joint, square to the run)
    expect(area(v.near)).toBeCloseTo(0.99, 2); expect(area(v.far)).toBeCloseTo(0.99, 2);
    expect(pairSettleOf('band', rect(-0.3, 0), [curve(0.8)], jt, o)).toEqual({ fallback: true });
    expect(pairSettleOf('band', rect(-2, 0), [curve(0.8)], jt, { ...o, minAlong: 1.2 })).toEqual({ fallback: true }); // (no room for two stones)
    expect(pairSettleOf(null, rect(-2, 0), [curve(0.8)], jt, o)).toBeNull(); // (no rule: as before)
  });
  it('template_8 4.5x6.5, Arch head all around: the tight end beside the keystone, no room for its curve stone, keeps main\'s stone', () => {
    const { r, ends, stones } = laid('t8 4.5', 'arch_head_all');
    expect(r.archFit).toBeUndefined();
    const top = ends.filter((e) => e.p.y < 1);
    expect(top.length).toBe(2);
    for (const e of top) expect(Math.min(...stones.map((b) => dp(b.polygon, e.p))), `a stone at (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)})`).toBeLessThan(0.15);
  });
});
