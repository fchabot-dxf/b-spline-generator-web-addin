/**
 * curve-end-wider (Fred 2026-12-31, claude 64 10x14: "stone at curve end, can we make stones wider", his red outline; option B):
 * each curve-end stone covers the end of the curve AND runs onto the straight, its curve-side face a ring joint (square to the
 * arc), its straight-side face a course joint (square to the straight), the band's full depth; never one stone with a corner
 * stone or another curve end's (no S-stone) -- too close, it is moved or shortened so a brick stays between
 * (core/bricks/stone-slabs.js CURVE_END_STONE_RULES 'band', fitStones noMerge, snapStones). The app lays EVERY board with it,
 * saved ones too (Fred 2026-12-31: "saved boards, I don't care, stop trying to save them"; editor-brick-tool.js _layInput).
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
import { contourJoints } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';
import { signedArea, pointInPolygon, polygonIntersection } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

/** claude 64's brickSettings as saved at 4.5x6.5 (Scale to fit 0.45 from 10x14), written out. */
const C64 = () => ({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, grout: {}, groutByElement: { wall: 0.0153, frame: 0.00855, brush: 0.0153 },
  groutPaint: { color: null, paintInsetIn: 0 }, groutPaintByElement: { wall: null, frame: null, brush: null }, reliefIn: 0.115567,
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
const C13 = () => ({"setIds":{"wall":1,"frame":1,"brush":1,"raisedBrush":1},"grout":{},"groutByElement":{"wall":0.0218571,"frame":null,"brush":0.0218571},"groutPaint":{"color":null,"paintInsetIn":0},"groutPaintByElement":{"wall":null,"frame":null,"brush":null},"reliefIn":0.11,"invert":false,"brickTopMode":"flat","surfaceStyle":"weathered","surfaceWear":0.25,"largeStones":0.5,"raisedLevelIn":0.0625,"raisedMode":"bricks","elementLevelIn":{"wall":0,"frame":0.0625},"rusticByElement":{"wall":0,"brush":0},"accent":{"preset":"none","clicks":[]},"userPatterns":[],"patternParams":{},"wallRotationDeg":0,"wallAreaWidthIn":0.642857,"frameBandAccents":[],"brushAccent":{"preset":"none","clicks":[]},"suppression":0,"clumping":0.3,"seed":359611,"frameBandPreset":"arch_keystone_all","frameCorner":null,"frameFanCentre":null,"pattern":"stretcher","frameBandPatterns":[],"orientation":"stretcher","profile":"bricks","windowSurround":{"preset":"none"},"heights":[],"frameBlocks":[],"removals":[],"sizeByElement":{"wall":0.482143,"frame":0.6,"brush":0.482143},"groutDepthByElement":{"wall":0.05,"frame":0.01,"brush":0.05},"groutProfileByElement":{"wall":"recessed","frame":"recessed","brush":"recessed"},"lookMode":"height","uniformBricks":true,"reliefRule":"ratio","heightModel":"stand","setShapes":1,"edgeByElement":{"wall":0.0225,"frame":0.0321429,"brush":0.0225},"wearIn":0.01,"frameBottomEdge":false,"frameBandRows":[],"frameBandRidgeAngle":[],"frameOrnamentProfile":null,"frameOrnamentRelief":null,"frameQuoin":{"size":1.25,"shape":"square","longShare":2,"longArm":"alternate","stones":0,"course":1,"alternation":"none","ratio":2,"wrap":"none","curveEnds":"off","relief":"raised","edge":"chamfer","edgeIn":0.04,"face":"motif","motif":"palmette","motifProfile":"beveled","motifRelief":null,"type":"custom"},"frameSills":false});
const C13_RECORD = Object.freeze({"templateId":"template_2","params":{"boundingboxoffset":0.160714,"frame_thickness":0.482143},"seeds":{"skeletonX":0.955198,"neckLength":0.29203,"neckWidth":0.757423,"bodyRadius":0.385855}});
/** The two sizes: 4.5x6.5 as saved (the frame's own params scaled by Scale to fit), 10x14 (sizes and joints / 0.45). */
const SIZES = Object.freeze({
  '4.5x6.5': { W: 4.5, H: 6.5, record: { templateId: 'template_10', params: { boundingboxoffset: 0.1125, frame_thickness: 0.3375 } }, k: 1 },
  '10x14': { W: 10, H: 14, record: { templateId: 'template_10' }, k: 1 / S },
  'claude 13': { W: 4.5, H: 6.5, record: C13_RECORD, k: 1, base: C13 },
});
const C64_SIZES = Object.freeze(['4.5x6.5', '10x14']);
const settingsAt = (size, over = {}) => {
  const b = { ...(SIZES[size].base || C64)(), ...over }, k = SIZES[size].k;
  for (const g of ['sizeByElement', 'groutByElement']) b[g] = Object.fromEntries(Object.entries(b[g]).map(([e, v]) => [e, v == null ? v : v * k]));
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
  const input = brickLayInput(editorOf(W, H), settings, { primitives, bands: frameBandsOf(settings), templateId: 'template_10' });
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
  const ends = contourJoints(primitives).filter((j) => j.kind === 'curveEnd').map(({ p }) => {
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
    return { p, piece, along, reach, depth: Math.max(0, ...near.flatMap((b) => b.polygon.filter((v) => Math.hypot(v.x - p.x, v.y - p.y) <= R).map((v) => distTo(v, outer)))) };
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
  const face = (o) => {
    const i = on.indexOf(o), n = on.length, q = [on[(i + 1) % n], on[(i - 1 + n) % n]].find((w) => !w.on);
    if (!q) return { skew: 90, arc: null };
    const dx = q.v.x - o.v.x, dy = q.v.y - o.v.y, l = Math.hypot(dx, dy) || 1;
    const arc = x.primitives.reduce((m, pr) => { const d = distTo(o.v, pr.type === 'line' ? [pr.p0, pr.p1] : sampleLoop([pr])); return d < m.d ? { d, arc: pr.type === 'arc' } : m; }, { d: Infinity, arc: null }).arc;
    return { skew: (Math.asin(Math.min(1, Math.abs((dx * o.t.x + dy * o.t.y) / l))) * 180) / Math.PI, arc };
  };
  return { r0: lo.r, r1: hi.r, faces: [face(lo), face(hi)] };
}
const alongGap = (x, a, b) => {
  const { at, per } = loopParam(x.outer), eps = 2 * x.J + 0.005, sp = (p) => p.polygon.map(at).filter((o) => o.d <= eps).map((o) => o.s);
  let g = Infinity;
  for (const u of sp(a)) for (const v of sp(b)) { const d = Math.abs(u - v); g = Math.min(g, d, per - d); }
  return g;
};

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
describe('curve-end-wider (Fred 2026-12-31, option B): every board lays every curve end its own full-depth stone, its faces on joints', () => {
  for (const [size, name, over] of B_CASES) {
    it(name, () => {
      const was = curveEnds(size, settingsAt(size, over), true), now = curveEnds(size, settingsAt(size, over)), J = now.J;
      const L = settingsAt(size, over).sizeByElement.frame; // the frame's brick
      expect(now.ends.length).toBe(4);
      const ceStones = new Set(now.ends.map((e) => e.piece).filter(Boolean)), corners = now.pieces.filter(isCorner);
      for (const e of now.ends) {
        const at = `${name} @ (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)}): along ${e.along.toFixed(3)} reach ${e.reach.toFixed(3)} depth ${e.depth.toFixed(3)} ${e.piece && e.piece.id}`;
        expect(e.piece, at).toBeTruthy();
        // never one stone with a corner stone, never one over two curve ends (no S-stone)
        expect(isCorner(e.piece), at).toBe(false);
        expect(now.ends.filter((f) => f.piece === e.piece).length, at).toBe(1);
        expect(e.reach, at).toBeGreaterThanOrEqual(e.depth - 2 * J); // the band's whole depth
        // over the curve's end and onto the straight: one face a ring joint (square to the arc), the other a course joint
        // (square to the straight)
        const st = stoneOf(now, e.piece, loopParam(now.outer).at(e.p).s), faces = `${at} faces ${JSON.stringify(st)}`;
        expect(st.r0 < -J && st.r1 > J, faces).toBe(true);
        expect(st.faces.map((x) => x.arc).sort(), faces).toEqual([false, true]);
        for (const x of st.faces) expect(x.skew, faces).toBeLessThan(3);
        // at least a brick along the edge from every other stone; shorter than the band is deep only where that brick needs it
        // (no room for a second one: its ends on the course's joints may take up to a joint's pitch more)
        const gaps = [...corners, ...[...ceStones].filter((o) => o !== e.piece)].map((o) => alongGap(now, e.piece, o)), gap = Math.min(...gaps);
        expect(gap, `${at} gap ${gap.toFixed(3)} (L ${L})`).toBeGreaterThanOrEqual(L - J);
        if (e.along < e.depth - J) expect(gap, `${at} shortened, gap ${gap.toFixed(3)}`).toBeLessThan(2 * L);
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

describe('curve-end-wider: every board turns every stone motif to face the opening (Fred: "the ornements should face inward")', () => {
  for (const size of C64_SIZES) for (const [name, over] of CASES) {
    it(`claude 64 ${size}: ${name}`, () => {
      const motifs = (s, before) => { const r = lay(size, s, before).r; return [...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.quoinLook && b.quoinLook.face === 'motif'); };
      const now = motifs(settingsAt(size, over)), c = { x: SIZES[size].W / 2, y: SIZES[size].H / 2 };
      expect(now.length).toBeGreaterThanOrEqual(4);
      for (const b of now) {
        const u = b.quoinLook.motifUp, at = `${b.id} ${JSON.stringify(u)}`;
        expect(u, at).toBeTruthy();
        expect(Math.abs(u.x) + Math.abs(u.y), at).toBe(1); // a quarter turn: a board axis
        const m = b.polygon.reduce((a, p) => ({ x: a.x + p.x / b.polygon.length, y: a.y + p.y / b.polygon.length }), { x: 0, y: 0 });
        expect(u.x * (c.x - m.x) + u.y * (c.y - m.y), at).toBeGreaterThan(0); // toward the inside
      }
      // the lay of before: up the board (no motifUp: height-profile.js QUOIN_MOTIF_UP)
      expect(motifs(settingsAt(size, over), true).filter((b) => b.quoinLook.motifUp)).toEqual([]);
    });
  }
});

describe('curve-end-wider: claude 13 -- its curve-end stones are bigger blocks, keep the motif, every motif facing in', () => {
  it('each curve end: a motif stone at least as long as the band is deep (Fred: "or make them bigger"); every motif faces the opening, the corners on the vertical axis', () => {
    const now = curveEnds('claude 13', settingsAt('claude 13'));
    for (const e of now.ends) {
      expect(e.piece && e.piece.quoinLook && e.piece.quoinLook.face, e.piece && e.piece.id).toBe('motif'); // a real block: it keeps the motif
      expect(e.along, `${e.piece.id} along ${e.along.toFixed(3)} depth ${e.depth.toFixed(3)}`).toBeGreaterThanOrEqual(e.depth - now.J);
    }
    const c = { x: 2.25, y: 3.25 }, motifs = now.pieces.filter((b) => b.quoinLook && b.quoinLook.face === 'motif');
    for (const b of motifs) {
      const u = b.quoinLook.motifUp, m = b.polygon.reduce((a, p) => ({ x: a.x + p.x / b.polygon.length, y: a.y + p.y / b.polygon.length }), { x: 0, y: 0 });
      expect(u, b.id).toBeTruthy();
      expect(u.x * (c.x - m.x) + u.y * (c.y - m.y), b.id).toBeGreaterThan(0);
      if (b.part === 'cornerStone') expect(u.x, b.id).toBe(0); // corners face on the vertical axis
    }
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
