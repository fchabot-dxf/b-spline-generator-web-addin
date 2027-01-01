/**
 * Fred 2026-12-29 (all-around brick frames; "Keep arches, add new", all seven; corner stones "Square, full band"): each arch
 * gets an all-around version -- arch bricks on the curve, a corner stone at every corner (top and bottom) with the Corners
 * pick's look, plain bricks at full width down the sides and along the bottom, and with Bottom edge Off the sides run to the
 * edge. One declared field (arch-surround.js SURROUND_MODES, ARCH_SPECS `<id>_all`, library.js ALL_AROUND_ARCHES).
 * Every board here is laid through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { scaledSet, brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { CURVE_END_STONE_RULES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';
import { quoinLookOf, quoinParamsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { brickRoleOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/colour-roles.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput, frameTakesQuoinFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const W = 9, H = 12, TPL = 'template_2';
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: TPL }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
const ends = primitives.flatMap((p) => (p.type === 'line' ? [p.p0, p.p1] : [{ x: p.cx + p.r * Math.cos(p.theta1), y: p.cy + p.r * Math.sin(p.theta1) }, { x: p.cx + p.r * Math.cos(p.theta2), y: p.cy + p.r * Math.sin(p.theta2) }]));
const X0 = Math.min(...ends.map((p) => p.x)), X1 = Math.max(...ends.map((p) => p.x)), Y1 = Math.max(...ends.map((p) => p.y)); // the frame's sides and bottom
const S0 = brickSetById(1), S = scaledSet(S0, 1 / S0.brickLengthIn), BH = S.brickHeightIn, J = S.grout.widthIn; // the board's bricks at 1 in (L = 1)

function lay(over) {
  const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', brickLengthIn: 1, ...over } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings, TPL), templateId: TPL }));
  return { r, settings, arch: r.archBricks || [] };
}
const bbox = (q) => { const xs = q.map((p) => p.x), ys = q.map((p) => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
const cen = (q) => q.reduce((a, p) => ({ x: a.x + p.x / q.length, y: a.y + p.y / q.length }), { x: 0, y: 0 });
// a springer's foot: its lower face's width (round 2: the springer stands across the curve's end, its top on the curve)
const footW = (q) => { const y1 = Math.max(...q.map((p) => p.y)), xs = q.filter((p) => p.y > y1 - 1e-3).map((p) => p.x); return Math.max(...xs) - Math.min(...xs); };
const HEADS = ['arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'];
const RUST = { type: 'rusticated' };

describe('all-around frames: no thin row -- the band below the springers is the head\'s depth, in courses a brick high', () => {
  it.each(HEADS)('%s_all', (id) => {
    const { r, arch } = lay({ frameBandPreset: `${id}_all` });
    expect(r.archFit, `${id}_all laid`).toBeUndefined();
    // (round 2: a springer at both ends of each curve -- four; round 4: the short straight keeps a whole brick between the
    // top corner's stone and the upper one, so none merge; the lower one of each side stands where the side starts)
    const sprs = arch.filter((b) => b.part === 'springer');
    // (curve-end-wider, Fred 2026-12-31 "2 mitred stones": each curve end's springer is two -- the straight's and the curve's,
    // mitred; an S-bend too short for two curve stones shares one between its ends, stone-slabs.js abutPairsOf)
    // (Fred 2026-12-31, the strict rule: only the two tight lower ends take a pair; the gentle upper ends fan)
    expect(sprs.filter((b) => b.mitreStone === 'straight').length).toBe(2);
    expect(sprs.every((b) => b.mitreStone), 'every springer mitred').toBe(true);
    const low = sprs.filter((b) => bbox(b.polygon).x0 < X0 + 1e-3).reduce((a, b) => (bbox(b.polygon).y1 > bbox(a.polygon).y1 ? b : a));
    const left = bbox(low.polygon), headDepth = footW(low.polygon); // the springer's foot: the head's full depth
    // the left side band between the springer's foot and the bottom corner: its depth from the frame's side
    const side = arch.filter((b) => b.part === 'side' && cen(b.polygon).x < W / 2 && cen(b.polygon).y > left.y1 + 0.5 && cen(b.polygon).y < Y1 - 2);
    expect(side.length, 'side pieces').toBeGreaterThan(0);
    const sideDepth = Math.max(...side.flatMap((b) => b.polygon.map((p) => p.x))) - X0;
    expect(sideDepth, `${id}_all side depth vs head depth ${headDepth.toFixed(3)}`).toBeGreaterThan(headDepth - 2 * J);
    // its courses: as many as fit the depth a brick high each (round), each within a quarter of a brick height of one
    const courses = new Set(side.map((b) => b.bandIndex)).size;
    expect(courses).toBe(Math.round(headDepth / BH));
    expect(Math.abs(headDepth / courses - BH)).toBeLessThan(0.25 * BH);
  });
  it('the arch as it was keeps its one thin course (the all-around frames are new tiles, the arches unchanged)', () => {
    const { arch } = lay({ frameBandPreset: 'arch_head' });
    const left = arch.filter((b) => b.part === 'springer').map((b) => bbox(b.polygon)).reduce((a, b) => (b.x0 < a.x0 ? b : a));
    const side = arch.filter((b) => b.part === 'side' && cen(b.polygon).x < W / 2 && cen(b.polygon).y > left.y1 + 0.5 && cen(b.polygon).y < Y1 - 2);
    expect(Math.max(...side.flatMap((b) => b.polygon.map((p) => p.x))) - X0).toBeLessThan(BH + J);
  });
});

describe('all-around frames: a square, full-band corner stone at each bottom corner, the Corners look on it', () => {
  it.each(HEADS)('%s_all + Rusticated', (id) => {
    const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    // (round 2: the top corners take one too -- the bottom two read here)
    const corners = arch.filter((b) => b.part === 'cornerStone' && bbox(b.polygon).y1 > Y1 - 1e-3);
    expect(corners.length, 'two bottom corner stones').toBe(2);
    const spr = arch.filter((b) => b.part === 'springer').sort((a, b) => bbox(b.polygon).y1 - bbox(a.polygon).y1); // the lower ones first
    const sprSide = footW(spr[0].polygon);
    const look = quoinLookOf(quoinParamsOf(RUST));
    for (const st of corners) {
      const b = bbox(st.polygon);
      // at a bottom corner: on the frame's bottom and on one of its sides
      expect(b.y1).toBeCloseTo(Y1, 3);
      expect(Math.min(Math.abs(b.x0 - X0), Math.abs(b.x1 - X1))).toBeLessThan(1e-3);
      // square, the band's full depth (the springer's side, within a joint)
      expect(Math.abs((b.x1 - b.x0) - (b.y1 - b.y0))).toBeLessThan(1e-3);
      // (curve-end-wider: the lowest springer is a fillet pair's straight stone, its foot where the head's inner edge steps to the
      // jamb's -- MEASURED Bead all around 0.039 in narrower)
      expect(Math.abs((b.x1 - b.x0) - sprSide)).toBeLessThan(1.5 * J);
      // the Corners look and relief, as the springers carry them; a stone (the springers' set and colour role)
      expect(st.quoinLook).toEqual(look);
      expect(st.relief).toBe('raised');
      expect(st.setId).toBe(spr[0].setId);
      expect(brickRoleOf(st, 'frame')).toBe('stone');
    }
    for (const s of spr) expect(s.quoinLook).toEqual(look);
  });
  it('Corners None: the corner stones are still laid, plain (no look), each an accent (accent-lift-only: was flush)', () => {
    const corners = lay({ frameBandPreset: 'arch_head_all' }).arch.filter((b) => b.part === 'cornerStone');
    expect(corners.length).toBe(4); // round 2: the two top corners and the two bottom ones
    // accent-lift-only (Fred 2027-01-01, "should there be a stone lift"): a stone is an accent, the one Accent lift sets it
    for (const st of corners) { expect(st.quoinLook).toBeUndefined(); expect(st.relief).toBe('raised'); }
  });
});

describe('all-around frames: the full Arch (Keystone) all around honours Corners', () => {
  it('its springers and sill blocks carry the Corners look and relief; the Arch as it was does not', () => {
    const look = quoinLookOf(quoinParamsOf(RUST));
    const all = lay({ frameBandPreset: 'arch_keystone_all', frameQuoin: RUST }).arch;
    const stones = all.filter((b) => b.part === 'springer' || b.part === 'sillBlock');
    // the two sill blocks and a springer at both ends of each curve (round 4: its top corners are corner stones, shrunk on
    // the short straight as the head arches' are -- the next describes)
    // (curve-end-wider, "2 mitred stones": each curve end's springer the straight's and the curve's -- four straights' stones)
    expect(stones.filter((b) => b.part === 'sillBlock').length).toBe(2);
    // (Fred 2026-12-31, the strict rule: the two tight lower ends' pairs; the gentle upper ends fan)
    expect(stones.filter((b) => b.mitreStone === 'straight').length).toBe(2);
    expect(stones.filter((b) => b.part === 'springer').every((b) => b.mitreStone)).toBe(true);
    const tops = all.filter((b) => b.part === 'cornerStone');
    expect(tops.length).toBe(2);
    for (const st of tops) { expect(st.quoinLook).toEqual(look); expect(st.relief).toBe('raised'); }
    for (const st of stones) { expect(st.quoinLook).toEqual(look); expect(st.relief).toBe('raised'); }
    for (const st of lay({ frameBandPreset: 'arch_keystone', frameQuoin: RUST }).arch.filter((b) => b.part === 'springer' || b.part === 'sillBlock')) expect(st.quoinLook).toBeUndefined();
  });
  it('the Corners row shows on it (the Arch as it was has none)', () => {
    expect(frameTakesQuoinFor(null, { frameBandPreset: 'arch_keystone_all' }, { primitives })).toBe(true);
    expect(frameTakesQuoinFor(null, { frameBandPreset: 'arch_keystone' }, { primitives })).toBe(false);
  });
});

describe('all-around frames: with Bottom edge Off the sides run to the edge', () => {
  it.each(HEADS)('%s_all', (id) => {
    const { r, arch } = lay({ frameBandPreset: `${id}_all`, frameBottomEdge: false, frameQuoin: RUST });
    expect(r.archFit).toBeUndefined();
    expect(arch.filter((b) => b.part === 'cornerStone' && bbox(b.polygon).y1 > Y1 - 0.5).length, 'no bottom corners: none').toBe(0);
    const side = arch.filter((b) => b.part === 'side');
    for (const [name, pick] of [['left', (c) => c.x < W / 2], ['right', (c) => c.x > W / 2]]) {
      const atEdge = side.filter((b) => pick(cen(b.polygon)) && bbox(b.polygon).y1 > Y1 - 1e-3);
      expect(atEdge.length, `${name} side reaches the edge`).toBeGreaterThan(0);
      // the full band reaches it: its depth there as the side's
      const depth = name === 'left' ? Math.max(...atEdge.map((b) => bbox(b.polygon).x1)) - X0 : X1 - Math.min(...atEdge.map((b) => bbox(b.polygon).x0));
      const spr = footW(arch.filter((b) => b.part === 'springer').sort((a, b) => bbox(b.polygon).y1 - bbox(a.polygon).y1)[0].polygon);
      expect(depth).toBeGreaterThan(spr - 2 * J);
    }
    // nothing along the bottom: the band is open there
    expect(side.filter((b) => { const c = cen(b.polygon); return c.y > Y1 - 0.5 && c.x > W / 2 - 1 && c.x < W / 2 + 1; }).length).toBe(0);
  });
});

// Fred 2026-12-29 (round 2, "a stone at every corner", his marks on the Banded all-around shot): every corner of the frame
// takes a stone -- the top corners as well as the bottom ones -- and every curve a springer at BOTH its ends, centred on the
// joint where the curve meets the straight (the upper box: where it leaves the short straight below the top; the lower:
// where the outer side starts). All seven all-around tiles, both sides.
const STONES = new Set(['keystone', 'springer', 'sillBlock', 'voussoirStone', 'cornerStone']);
// template_2 at 9x12 (the contour itself, read above): its four corners and the four ends of its two curves
const tops = primitives.filter((p) => p.type === 'line' && Math.abs(p.p0.y - p.p1.y) < 1e-9 && p.p0.y < H / 2);
const Y0 = Math.min(...ends.map((p) => p.y)), TX0 = Math.min(...tops.flatMap((p) => [p.p0.x, p.p1.x])), TX1 = Math.max(...tops.flatMap((p) => [p.p0.x, p.p1.x]));
const CORNERS = [{ x: TX0, y: Y0, ix: 1, iy: 1 }, { x: TX1, y: Y0, ix: -1, iy: 1 }, { x: X0, y: Y1, ix: 1, iy: -1 }, { x: X1, y: Y1, ix: -1, iy: -1 }];
const arcs = primitives.filter((p) => p.type === 'arc');
const arcEnds = arcs.flatMap((p) => [{ x: p.cx + p.r * Math.cos(p.theta1), y: p.cy + p.r * Math.sin(p.theta1) }, { x: p.cx + p.r * Math.cos(p.theta2), y: p.cy + p.r * Math.sin(p.theta2) }]);
// a curve's end: an arc end that is also a line's end (the two arcs of each S meet each other, not a straight)
const lineEnds = primitives.filter((p) => p.type === 'line').flatMap((p) => [p.p0, p.p1]);
const CURVE_ENDS = arcEnds.filter((e) => lineEnds.some((q) => Math.hypot(q.x - e.x, q.y - e.y) < 1e-6));
// (curve-end-wider, Fred 2026-12-31 on template_2 gauged, "should the curve really have stone there": a curve end is TIGHT when its
// tighter edge's radius is under tightMax x the band's depth -- the arc's centre on the band's side: the inner edge, R - depth;
// else the outer, R -- and only a tight end takes the stone pair; a gentle end's bricks fan. template_2 9x12 at 1 in: the
// lower ends are tight, the upper ones (where the curves leave the short straights) gentle)
const arcAt = (e) => arcs.find((a) => [a.theta1, a.theta2].some((t) => Math.hypot(a.cx + a.r * Math.cos(t) - e.x, a.cy + a.r * Math.sin(t) - e.y) < 1e-6));
const tightAt = (e, D) => { const a = arcAt(e), ix = e.x < W / 2 ? 1 : -1, bandSide = (a.cx - e.x) * ix > 0; return (bandSide ? a.r - D : a.r) / D < CURVE_END_STONE_RULES.band.tightMax; };
const inside = (q, pt) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const ALL7 = ['arch_keystone', ...HEADS];
// a point's distance to a polygon (0 inside)
const distToPoly = (q, pt) => { if (inside(q, pt)) return 0; let d = Infinity; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2)); d = Math.min(d, Math.hypot(pt.x - a.x - t * dx, pt.y - a.y - t * dy)); } return d; };

describe('all-around frames round 2: a stone at every corner of the frame (top and bottom)', () => {
  it('template_2 has four corners and four curve ends (the board the tests read)', () => {
    expect(CORNERS.length).toBe(4);
    expect(CURVE_ENDS.length).toBe(4);
  });
  it.each(ALL7)('%s_all + Rusticated', (id) => {
    const { r, arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    expect(r.archFit).toBeUndefined();
    const stones = arch.filter((b) => STONES.has(b.part));
    for (const c of CORNERS) {
      const pt = { x: c.x + 0.08 * c.ix, y: c.y + 0.08 * c.iy }; // just inside the corner, in the band
      const st = stones.filter((b) => inside(b.polygon, pt));
      expect(st.length, `${id}_all: a stone at the corner (${c.x.toFixed(2)}, ${c.y.toFixed(2)})`).toBe(1);
      expect(st[0].quoinLook, 'the Corners look').toEqual(quoinLookOf(quoinParamsOf(RUST)));
    }
  });
});

describe('all-around frames round 2: each curve has a springer at BOTH ends, centred on the joint', () => {
  it.each(ALL7)('%s_all + Rusticated', (id) => {
    const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    const stones = arch.filter((b) => STONES.has(b.part)), D0 = Math.max(...stones.filter((x) => x.mitreStone === 'straight').map((x) => footW(x.polygon)));
    expect(CURVE_ENDS.filter((e) => tightAt(e, D0)).length, `${id}_all: template_2's tight ends`).toBe(2);
    for (const e of CURVE_ENDS) {
      const ix = e.x < W / 2 ? 1 : -1; // the band lies towards the centre: both joints here are on vertical tangents
      const pt = { x: e.x + 0.1 * ix, y: e.y };
      if (!tightAt(e, D0)) { // (a gentle end: no stone, its bricks fan -- Fred 2026-12-31)
        expect(stones.filter((b) => b.part === 'springer' && (inside(b.polygon, pt) || distToPoly(b.polygon, pt) < J)).length, `${id}_all: no stone on the gentle end (${e.x.toFixed(2)}, ${e.y.toFixed(2)})`).toBe(0);
        continue;
      }
      // (curve-end-wider: a mitre through the curve end itself -- template_2's upper ends, square to the contour there -- puts
      // the point in the joint: the stones a joint from it)
      const st = stones.filter((b) => inside(b.polygon, pt) || distToPoly(b.polygon, pt) < J);
      expect(st.length, `${id}_all: a stone on the curve end (${e.x.toFixed(2)}, ${e.y.toFixed(2)})`).toBeGreaterThanOrEqual(1);
      expect(st[0].quoinLook).toEqual(quoinLookOf(quoinParamsOf(RUST)));
      expect(st[0].part).toBe('springer');
      // (curve-end-wider, Fred 2026-12-31 "2 mitred stones": the springer is two, mitred -- the straight's and the curve's
      // stone, the pair about the mitre's outer point rather than centred on the joint: the other one within the band's depth)
      expect(st[0].mitreStone, `${id}_all: mitred`).toBeTruthy();
      const other = st[0].mitreStone === 'straight' ? 'curve' : 'straight', D = Math.max(...stones.filter((x) => x.mitreStone === 'straight').map((x) => footW(x.polygon)));
      const gap = Math.min(...stones.filter((x) => x.mitreStone === other).map((x) => distToPoly(x.polygon, e)));
      // (within the band's depth and a joint: a fillet's mitre stands up the fillet, its curve stone from there)
      expect(gap, `${id}_all: the ${other}'s stone at the curve end (${e.x.toFixed(2)}, ${e.y.toFixed(2)}), band ${D.toFixed(3)}`).toBeLessThan(D + J);
    }
  });
  it('the arches as they were keep their stones where they were (arch_head: two springers, on the jambs below the curves)', () => {
    const spr = lay({ frameBandPreset: 'arch_head' }).arch.filter((b) => b.part === 'springer');
    expect(spr.length).toBe(2);
    for (const s of spr) expect(bbox(s.polygon).y0).toBeGreaterThan(Math.max(...CURVE_ENDS.map((e) => e.y)));
  });
});

// Fred 2026-12-29 (round 3, "too much stone"): a springer about half a brick long along the band; two stones with a straight
// between too short for a whole brick and its joints are ONE stone over it; no orphan brick bits (SURROUND_MODES
// all_around springerAlongL / mergeUnderL / absorbUnder).
const onContour = (p) => primitives.some((pr) => (pr.type === 'line'
  ? (() => { const dx = pr.p1.x - pr.p0.x, dy = pr.p1.y - pr.p0.y, l2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((p.x - pr.p0.x) * dx + (p.y - pr.p0.y) * dy) / l2)); return Math.hypot(pr.p0.x + dx * t - p.x, pr.p0.y + dy * t - p.y) < 2e-3; })()
  : Math.abs(Math.hypot(p.x - pr.cx, p.y - pr.cy) - pr.r) < 2e-3));
// a stone's length along the band: between its two outer corners (its vertices on the frame's edge, farthest apart)
const alongOuter = (q) => { const o = q.filter(onContour); let m = 0; for (const a of o) for (const b of o) m = Math.max(m, Math.hypot(a.x - b.x, a.y - b.y)); return m; };
const area = (q) => Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p.x * n.y - n.x * p.y; }, 0) / 2);

// (curve-end-wider, Fred 2026-12-31 "2 mitred stones": the half-brick springer is now two stones -- the straight's at least
// half the band's depth along the outer edge (stone-slabs.js CURVE_END_STONE_RULES band mitreMinShare), and about its curve
// partner's size ("same size as their partner": pairSize 'area'), so as long as that takes)
describe('all-around frames round 3: each curve end\'s straight stone is at least half the band\'s depth along it, about its curve partner\'s size', () => {
  it.each(ALL7)('%s_all', (id) => {
    const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    const straights = arch.filter((b) => b.mitreStone === 'straight'), D = Math.max(...straights.map((b) => footW(b.polygon)));
    for (const e of CURVE_ENDS) {
      const st = straights.reduce((a, b) => (distToPoly(b.polygon, e) < distToPoly(a.polygon, e) ? b : a));
      const len = alongOuter(st.polygon);
      expect(len, `${id}_all: the straight's stone ${len.toFixed(3)} along, band ${D.toFixed(3)}`).toBeGreaterThanOrEqual(0.5 * D - 2 * J);
      const cv = arch.filter((b) => b.mitreStone === 'curve').reduce((a, b) => (Math.min(...b.polygon.map((p) => distToPoly(st.polygon, p))) < Math.min(...a.polygon.map((p) => distToPoly(st.polygon, p))) ? b : a));
      // (a short S-bend: 2 or 3 curve stones mitred to each other, never one shared -- stone-slabs.js meetPlanOf; the nearest is its own)
      const ratio = area(st.polygon) / area(cv.polygon);
      expect(ratio, `${id}_all: the straight's stone ${area(st.polygon).toFixed(3)} sq in, its curve partner's ${area(cv.polygon).toFixed(3)}`).toBeGreaterThan(0.5);
      expect(ratio, `${id}_all: the straight's stone ${area(st.polygon).toFixed(3)} sq in, its curve partner's ${area(cv.polygon).toFixed(3)}`).toBeLessThan(2);
    }
  });
});

// Fred 2026-12-29 (round 4, "make corner stone smaller so at least 1 brick fits"): no stone merged over a short straight --
// the corner stone shrinks along it (SURROUND_MODES fitL / cornerMinL), full band depth across, so whole bricks fit between it
// and the curve's springer. curve-end-wider (Fred 2026-12-31, "same size as their partner"; advisor: "a join at one joint is
// allowed, a cut brick is not"): where the pair's straight stone, at its partner's size, leaves no whole brick there, it meets
// the corner stone at ONE joint instead (stone-slabs.js fitStones noMerge.join) -- the corner's leg given only as needed.
const onX = (q, x) => q.filter((p) => Math.abs(p.x - x) < 2e-3); // a stone's vertices on the frame's vertical edge at x
describe('all-around frames round 4: a short straight holds whole bricks between its two stones, or they meet at one joint -- never a cut brick', () => {
  it.each(ALL7)('%s_all', (id) => {
    const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    const stones = arch.filter((b) => STONES.has(b.part)), bricks = arch.filter((b) => !STONES.has(b.part));
    // template_2's short verticals: from each top corner down to its curve's upper end (1.84 in)
    for (const c of CORNERS.slice(0, 2)) {
      const e = CURVE_ENDS.find((q) => Math.abs(q.x - c.x) < 1e-3), ix = c.ix;
      const corner = stones.find((b) => inside(b.polygon, { x: c.x + 0.08 * ix, y: c.y + 0.08 }));
      // (Fred 2026-12-31, the strict rule: template_2's upper curve ends are gentle -- no pair there, the corner stone keeps its
      // square, the band's depth down the short straight, and bricks run from it to the curve's fan)
      const D1 = Math.max(...stones.filter((b) => b.mitreStone === 'straight').map((b) => footW(b.polygon)));
      if (!tightAt(e, D1)) {
        expect(corner && corner.part, `${id}_all: the corner stone at x ${c.x.toFixed(2)}`).toBe('cornerStone');
        expect(stones.some((b) => b.part === 'springer' && distToPoly(b.polygon, { x: e.x + 0.1 * ix, y: e.y }) < J), `${id}_all: no springer on the gentle end at x ${c.x.toFixed(2)}`).toBe(false);
        const cb = bbox(corner.polygon), leg = Math.max(...onX(corner.polygon, c.x).map((p) => p.y)) - c.y;
        expect(Math.abs(leg - (cb.x1 - cb.x0)), `${id}_all: the corner stone square, leg ${leg.toFixed(3)}`).toBeLessThan(2 * J);
        expect(bricks.some((b) => { const q = cen(b.polygon); return q.y > c.y + leg && q.y < e.y && Math.abs(q.x - c.x) < cb.x1 - cb.x0; }), `${id}_all: bricks down the short straight`).toBe(true);
        continue;
      }
      // (curve-end-wider: the pair's straight stone, the corner stone's side of the mitre -- a joint from the curve end at worst)
      const spr = stones.find((b) => b.part === 'springer' && b.mitreStone === 'straight' && (inside(b.polygon, { x: e.x + 0.1 * ix, y: e.y }) || distToPoly(b.polygon, { x: e.x + 0.1 * ix, y: e.y }) < J));
      expect(corner && spr, `${id}_all: a corner stone and a springer at x ${c.x.toFixed(2)}`).toBeTruthy();
      expect(corner).not.toBe(spr);
      expect(corner.part).toBe('cornerStone');
      // the corner stone: full depth along the top, its leg down the straight no longer than that and at least cornerMinL
      const cb = bbox(corner.polygon), leg = Math.max(...onX(corner.polygon, c.x).map((p) => p.y)) - c.y, width = cb.x1 - cb.x0;
      expect(leg, `${id}_all: the corner stone's leg ${leg.toFixed(3)} vs the band ${width.toFixed(3)}`).toBeLessThan(width + 1e-3);
      expect(leg).toBeGreaterThan(0.5 - 1e-3);
      const top = Math.max(...onX(corner.polygon, c.x).map((p) => p.y)), bot = Math.min(...onX(spr.polygon, c.x).map((p) => p.y));
      const between = bricks.filter((b) => { const q = cen(b.polygon); return q.y > top && q.y < bot && Math.abs(q.x - c.x) < width; });
      if (bot - top < 2 * J) {
        // met at one joint: a joint's width between them, nothing laid there
        expect(bot - top, `${id}_all: the joint between the corner stone and the straight's at x ${c.x.toFixed(2)}`).toBeCloseTo(J, 3);
        expect(between.length, `${id}_all: bricks in a one-joint meet`).toBe(0);
      } else {
        // else a whole brick and its two joints between them on the frame's edge, the corner's leg shrunk for it, bricks laid there
        expect(bot - top, `${id}_all: room between the stones at x ${c.x.toFixed(2)}`).toBeGreaterThan(2 * BH + 2 * J - 1e-3);
        expect(leg, `${id}_all: the corner stone's leg ${leg.toFixed(3)} vs the band ${width.toFixed(3)}`).toBeLessThan(width - J);
        expect(between.length, 'bricks between').toBeGreaterThan(0);
      }
    }
    // a straight long enough keeps its bricks: the top, between a top corner's stone and the keystone
    const along = []; for (let x = TX0 + 1.3; x < W / 2 - 0.5; x += 0.05) along.push({ x, y: Y0 + 0.08 });
    expect(along.some((pt) => bricks.some((b) => inside(b.polygon, pt))), `${id}_all: bricks along the top`).toBe(true);
  });
});

describe('all-around frames round 3: no brick bit under a quarter of its row\'s whole brick', () => {
  for (const id of ALL7) for (const bottom of [true, false]) {
    it(`${id}_all${bottom ? '' : ', Bottom edge Off'}`, () => {
      const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST, frameBottomEdge: bottom });
      const bricks = arch.filter((b) => !STONES.has(b.part));
      // a row's whole brick: its median piece (a curve's outer row lays wider than nominal). A planned closer is a quarter
      // of the pitch along the row (piece-plan.js MIN_CLOSER_FRACTION); on a curve its AREA runs a little under that share
      // of the median's (MEASURED Banded all around: 0.24, mid-run) -- so the floor here is 0.9 of the quarter
      const rows = new Map();
      for (const b of bricks) { const k = `${b.part}${b.bandIndex}`; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(area(b.polygon)); }
      const whole = new Map([...rows].map(([k, v]) => [k, v.sort((a, c) => a - c)[v.length >> 1]]));
      const bits = bricks.filter((b) => area(b.polygon) < 0.9 * 0.25 * whole.get(`${b.part}${b.bandIndex}`))
        .map((b) => `${b.part} ${(area(b.polygon) / whole.get(`${b.part}${b.bandIndex}`)).toFixed(2)} at (${cen(b.polygon).x.toFixed(2)}, ${cen(b.polygon).y.toFixed(2)})`);
      expect(bits).toEqual([]);
    });
  }
});

// batch-1228d (advisor 2026-12-29): on template_1 (Hourglass) the six head all-around tiles laid no frame at all -- its jambs'
// top ends are its top corners, and the half-brick springer there left the corner square to both the head and the side course
// (every rung overlapping, archTooNarrow). Each lays its arch there now, as the head arch does, with Red brick (set 1).
describe('all-around frames on template_1 9x12: each head tile lays its arch (Red brick)', () => {
  const T1 = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: 'template_1' }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const ON_CURVE = new Set(['keystone', 'ring', 'hood', 'springer', 'voussoirShort', 'voussoirLong', 'voussoirStone', 'step', 'band', 'bead']);
  it.each(HEADS)('%s_all', (id) => {
    const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', brickLengthIn: 1, frameBandPreset: `${id}_all`, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } } };
    runMigrations(saved);
    const s = saved.brickSettings;
    const r = generateBricks(brickLayInput(editor, s, { primitives: T1, bands: frameBandsOf(s, 'template_1'), templateId: 'template_1' }));
    expect(r.archFit, `${id}_all on template_1`).toBeUndefined();
    const arch = r.archBricks || [];
    expect(arch.filter((b) => ON_CURVE.has(b.part)).length, `${id}_all: arch pieces`).toBeGreaterThan(0);
    expect(arch.filter((b) => b.part === 'keystone').length).toBe(1);
    // a stone at each of its four corners (the top two at the jambs' top ends)
    expect(arch.filter((b) => b.part === 'cornerStone').length).toBe(4);
  });
});

// Fred 2026-12-29 (owner decision, "every curve"): the Hourglass all-around frame's WAIST curves -- in the side course, below
// the head -- take a springer at both ends too, as the arch's curves do (SURROUND_MODES springers 'curveEnds'). On
// template_1 and template_3 (a waist curve each side) at 9x12, Banded: every curve end of the contour is a springer's.
describe('all-around frames: a waist curve (in the side course) has a springer at both ends', () => {
  it.each(['template_1', 'template_3'])('%s 9x12 arch_banded_all', (tpl) => {
    const prims = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
    const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', brickLengthIn: 1, frameBandPreset: 'arch_banded_all', setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } } };
    runMigrations(saved);
    const s = saved.brickSettings;
    const r = generateBricks(brickLayInput(editor, s, { primitives: prims, bands: frameBandsOf(s, tpl), templateId: tpl }));
    expect(r.archFit).toBeUndefined();
    const spr = (r.archBricks || []).filter((b) => b.part === 'springer');
    const aEnds = prims.filter((p) => p.type === 'arc').flatMap((p) => [{ x: p.cx + p.r * Math.cos(p.theta1), y: p.cy + p.r * Math.sin(p.theta1) }, { x: p.cx + p.r * Math.cos(p.theta2), y: p.cy + p.r * Math.sin(p.theta2) }]);
    const lEnds = prims.filter((p) => p.type === 'line').flatMap((p) => [p.p0, p.p1]);
    const ends = aEnds.filter((e) => lEnds.some((q) => Math.hypot(q.x - e.x, q.y - e.y) < 1e-6));
    expect(ends.length, `${tpl}: its curve ends`).toBe(4);
    for (const e of ends) {
      const pt = { x: e.x + (e.x < W / 2 ? 0.1 : -0.1), y: e.y };
      expect(spr.filter((b) => inside(b.polygon, pt)).length, `${tpl}: a springer on the curve end (${e.x.toFixed(2)}, ${e.y.toFixed(2)})`).toBe(1);
    }
  });
});

// Fred 2026-12-30 (owner decision: "as wide as the grey stone in the middle of the top band", then "a bit more", "not as big
// as" the corner stones): a WAIST curve end's stone is 1.2 x the keystone's width along the band (SURROUND_MODES waistAlong
// { ref: 'keystone', scale: 1.2 }) -- still under the corner stones; the head's springers stay half a brick. MEASURED along the frame's contour: the stone's sides are the contour's normals, so its line-side
// vertices measure along the line from the joint and its arc-side ones R x their angle from it (exact for such a slab). On
// template_1 and template_3 at 9x12, Banded (the head arch's side course) and the full Arch (its loop of stones).
// curve-end-wider (Fred 2026-12-31, "2 mitred stones"; the app lays every board with the band rule): the waist stone is the
// rule's mitred pair now (the corner stones still 1.2 x the keystone and more).
describe('all-around frames: a waist curve end\'s stones are the mitred pair; the corner stones stay over 1.2 x the keystone', () => {
  const cases = ['template_1', 'template_3'].flatMap((tpl) => ['arch_banded_all', 'arch_keystone_all'].map((preset) => [tpl, preset]));
  it.each(cases)('%s 9x12 %s', (tpl, preset) => {
    const prims = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
    const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', brickLengthIn: 1, frameBandPreset: preset, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } } };
    runMigrations(saved);
    const s = saved.brickSettings;
    const r = generateBricks(brickLayInput(editor, s, { primitives: prims, bands: frameBandsOf(s, tpl), templateId: tpl }));
    expect(r.archFit).toBeUndefined();
    const arch = r.archBricks || [];
    const ks = arch.filter((b) => b.part === 'keystone');
    expect(ks.length).toBe(1);
    const kb = bbox(ks[0].polygon), keyW = kb.x1 - kb.x0; // the keystone on the flat top: its width along the band
    const want = 1.2 * keyW;
    const cs = arch.filter((b) => b.part === 'cornerStone').map((b) => bbox(b.polygon));
    expect(cs.length).toBeGreaterThan(0);
    for (const c of cs) expect(c.x1 - c.x0, `${tpl} ${preset}: the corner stones stay larger`).toBeGreaterThan(want);
    const spr = arch.filter((b) => b.part === 'springer');
    const arcs = prims.filter((p) => p.type === 'arc'), lines = prims.filter((p) => p.type === 'line');
    const ptOf = (a, t) => ({ x: a.cx + a.r * Math.cos(t), y: a.cy + a.r * Math.sin(t) });
    let n = 0;
    for (const a of arcs) for (const t of [a.theta1, a.theta2]) {
      const e = ptOf(a, t), ln = lines.find((l) => Math.hypot(l.p0.x - e.x, l.p0.y - e.y) < 1e-6 || Math.hypot(l.p1.x - e.x, l.p1.y - e.y) < 1e-6);
      if (!ln) continue;
      const st = spr.filter((b) => inside(b.polygon, { x: e.x + (e.x < W / 2 ? 0.1 : -0.1), y: e.y }));
      expect(st.length, `${tpl} ${preset}: a stone on the curve end (${e.x.toFixed(2)}, ${e.y.toFixed(2)})`).toBe(1);
      // (curve-end-wider, Fred 2026-12-31 "2 mitred stones": the waist stone is the rule's pair now -- the straight's and the
      // curve's, mitred, about the band's depth each -- in place of the 1.2 x keystone slab: the other one within the band's
      // depth of the curve end; the corner stones, square, the band's depth)
      expect(st[0].mitreStone, `${tpl} ${preset}: the stone at (${e.x.toFixed(2)}, ${e.y.toFixed(2)}) mitred`).toBeTruthy();
      const other = st[0].mitreStone === 'straight' ? 'curve' : 'straight', D = Math.min(...cs.map((c) => c.x1 - c.x0));
      expect(Math.min(...spr.filter((b) => b.mitreStone === other).map((b) => distToPoly(b.polygon, e))), `${tpl} ${preset}: the ${other}'s stone at (${e.x.toFixed(2)}, ${e.y.toFixed(2)})`).toBeLessThan(D);
      n++;
    }
    expect(n, `${tpl}: its waist curve ends`).toBe(4);
  });
});
