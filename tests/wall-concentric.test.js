/**
 * Concentric wall (Fred approved the mock 2026-12-28, centre B): library.js WALL_RINGS / BRICK_PATTERNS 'concentric',
 * core/bricks/wall-rings.js. Laid through the app's own path (frameBandsOf -> brickLayInput -> generateBricks) on a 9 x 12
 * portrait board -- the plain rectangle, T16 Arched Funnel, T1 Hourglass, T6 Tab Top -- with and without a Soldier frame.
 * Before this change 'concentric' was no pattern at all (the wall laid plain running bond, no ring): every test here fails.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { boardPrimitives } from './brick-legacy-board-helpers.js';
import { generateBricks, buildSpatialIndex, ENGINE_OPTIONS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { bricksContourBands } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { BRICK_PATTERNS, BRICK_SETS, WALL_RINGS, scaledSet } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea, polygonIntersection, pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickLayInput, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS * 4 });

const W = 9, H = 12;
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const BOARDS = [['rectangle', null], ['T16', 'template_16'], ['T1', 'template_1'], ['T6', 'template_6']];

/** a board's lay as the app asks for it: the Wall on Concentric, set `setId` at `size` in, a Soldier frame or none */
function lay(templateId, { frame = true, size = 1, setId = 1, seed = 7 } = {}) {
  const settings = { frameBandPreset: frame ? 'single_soldier' : 'none', sizeByElement: { wall: size, frame: size, brush: size }, brickLengthIn: size,
    seed, suppression: 0, clumping: 0.3, pattern: 'concentric', setIds: { wall: setId, frame: setId } };
  const geom = { primitives: boardPrimitives(templateId, W, H), bands: frame ? frameBandsOf(settings) : [], templateId, ...(frame ? {} : { noFrameElement: true }) };
  const input = brickLayInput(editor, settings, geom);
  return { r: generateBricks(input), set: scaledSet(input.set, input.scale) };
}
const isRing = (b) => String(b.id).startsWith('ring-');
const area = (p) => Math.abs(signedArea(p));
const boxOf = (p) => [Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y))];

function overlapPairs(pieces) {
  const boxes = pieces.map((b) => boxOf(b.polygon));
  let n = 0;
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]) continue;
    if (area(polygonIntersection(pieces[i].polygon, pieces[j].polygon) || []) > 1e-4) n++;
  }
  return n;
}
const segDist = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-18; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)); return Math.hypot(a.x + t * dx - x, a.y + t * dy - y); };
/** bare ground: sample points inside the wall's region that no piece covers and that lie more than 1.5 joints from every
 *  piece (a seam wider than three joints) -- an ordinary joint is never bare */
function bareSamples(r, set) {
  const pieces = [...r.frameBricks, ...r.bricks], J = set.grout.widthIn, reach = 1.5 * J;
  const idx = buildSpatialIndex(pieces, 0.5), region = r.interiorOutline;
  const [x0, y0, x1, y1] = boxOf(region), step = 0.04, bare = [];
  for (let y = y0 + 2 * J; y < y1 - 2 * J; y += step) for (let x = x0 + 2 * J; x < x1 - 2 * J; x += step) {
    if (!pointInPolygon(x, y, region) || idx.query(x, y).some((b) => pointInPolygon(x, y, b.polygon))) continue;
    let near = false;
    for (const b of pieces) {
      const [bx0, by0, bx1, by1] = boxOf(b.polygon);
      if (x < bx0 - reach || x > bx1 + reach || y < by0 - reach || y > by1 + reach) continue;
      if (b.polygon.some((p, k) => segDist(x, y, p, b.polygon[(k + 1) % b.polygon.length]) <= reach)) { near = true; break; }
    }
    if (!near) bare.push([+x.toFixed(2), +y.toFixed(2)]);
  }
  return bare;
}

describe('Concentric is a declared wall pattern', () => {
  it('BRICK_PATTERNS carries it (kind rings, the WALL_RINGS spec: centre panel 4 courses, corner pieces half a brick) and the engine honours wallRings', () => {
    expect(BRICK_PATTERNS.concentric).toMatchObject({ kind: 'rings', rings: WALL_RINGS.concentric });
    expect(WALL_RINGS.concentric).toMatchObject({ ringPattern: 'stretcher', centrePattern: 'stretcher', centreMinCourses: 4, cornerMinShare: 0.5 });
    expect(ENGINE_OPTIONS).toContain('wallRings');
  });
});

describe('the rings lay round every board shape, with no overlap and no bare ground', () => {
  it.each(BOARDS.flatMap(([n, t]) => [[n, 'Soldier', t, true], [n, 'none', t, false]]))('%s, frame %s', (name, _label, templateId, frame) => {
    const { r, set } = lay(templateId, { frame });
    const rings = r.bricks.filter(isRing);
    expect(rings.length, 'ring pieces').toBeGreaterThan(50);
    // each ring course carries on round the contour: several ring rows
    expect(new Set(rings.map((b) => b.rowIndex)).size, 'ring rows').toBeGreaterThanOrEqual(4);
    expect(overlapPairs([...r.frameBricks, ...r.bricks]), 'overlapping pieces').toBe(0);
    expect(bareSamples(r, set), 'bare ground').toEqual([]);
    // every ring piece inside the wall's region (never over the frame's bands)
    const out = rings.filter((b) => { const c = b.polygon.reduce((a, p) => ({ x: a.x + p.x / b.polygon.length, y: a.y + p.y / b.polygon.length }), { x: 0, y: 0 }); return !pointInPolygon(c.x, c.y, r.interiorOutline); });
    expect(out.length, 'ring pieces outside the wall region').toBe(0);
  });
});

describe('square corners: every ring piece at a corner is at least half a brick (no diagonal staircase)', () => {
  // the rectangle's four mitres: the 45-degree lines in from its corners
  const DIAG = [[0, 0, 1, 1], [W, 0, -1, 1], [W, H, -1, -1], [0, H, 1, -1]];
  it.each([[0.75, 1, true], [1, 1, false], [1, 1, true], [1.25, 4, true], [1.5, 4, false]])('rectangle at %s in, set %s, frame %s', (size, setId, frame) => {
    const { r, set } = lay(null, { frame, size, setId });
    const J = set.grout.widthIn, whole = set.brickLengthIn * (set.brickHeightIn - J);
    const onMitre = (p) => DIAG.some(([x0, y0, dx, dy]) => Math.abs(((p.x - x0) * dy - (p.y - y0) * dx) / Math.SQRT2) < J);
    const corner = r.bricks.filter((b) => isRing(b) && b.polygon.some(onMitre));
    expect(corner.length, 'corner pieces').toBeGreaterThan(20);
    const small = corner.filter((b) => area(b.polygon) < 0.5 * whole - 1e-6).map((b) => +(area(b.polygon) / whole).toFixed(3));
    expect(small, 'corner pieces under half a brick (share of a whole brick)').toEqual([]);
  });
});

describe('the centre: the rings stop where a running-bond panel at least 4 courses wide fills the middle', () => {
  it.each([['rectangle', null], ['T16', 'template_16'], ['T1', 'template_1']])('%s', (name, templateId) => {
    const { r, set } = lay(templateId, { frame: true });
    const panel = r.bricks.filter((b) => !/^(ring|rest)-/.test(String(b.id)));
    expect(panel.length, 'centre panel pieces').toBeGreaterThan(20);
    // ... in the MIDDLE: rings all round it, so every panel piece lies at least 4 ring rows in from the wall's region edge
    const region = r.interiorOutline, ringDepth = set.brickHeightIn;
    const edge = (p) => Math.min(...region.map((a, k) => segDist(p.x, p.y, a, region[(k + 1) % region.length])));
    expect(Math.min(...panel.flatMap((b) => b.polygon.map(edge))), 'the panel from the wall region\'s edge').toBeGreaterThan(4 * ringDepth);
    // the panel's pieces are running bond: horizontal courses, one course pitch (the brick + its joint) apart
    const pitch = set.brickHeightIn + set.grout.widthIn;
    // the widest lobe of the panel holds 4 courses across: its widest course run and its height both span 4 courses
    const rows = new Map();
    for (const b of panel) { const [, y0, , y1] = boxOf(b.polygon); const k = Math.round(((y0 + y1) / 2) / pitch); rows.set(k, [...(rows.get(k) || []), b]); }
    const widths = [...rows.values()].map((list) => { const xs = list.flatMap((b) => b.polygon.map((p) => p.x)); return Math.max(...xs) - Math.min(...xs); });
    expect(Math.max(...widths), 'the panel across').toBeGreaterThanOrEqual(4 * pitch - set.grout.widthIn);
    expect(rows.size, 'the panel courses').toBeGreaterThanOrEqual(4);
  });
  it('the rectangle panel is exactly as narrow as Fred chose: one ring more would leave it under 4 courses', () => {
    const { r, set } = lay(null, { frame: true });
    const panel = r.bricks.filter((b) => !/^(ring|rest)-/.test(String(b.id)));
    const xs = panel.flatMap((b) => b.polygon.map((p) => p.x)), across = Math.max(...xs) - Math.min(...xs);
    const pitch = set.brickHeightIn + set.grout.widthIn;
    expect(across).toBeGreaterThanOrEqual(4 * pitch - set.grout.widthIn);
    expect(across - 2 * set.brickHeightIn, 'one more ring each side').toBeLessThan(4 * pitch);
  });
});

describe('bricksContourBands opts.startDepthIn: a stack laid from a depth in, not the board edge', () => {
  it('the first row\'s outer edge sits at startDepthIn on a rectangle (the wall\'s rings inside the frame)', () => {
    const prims = boardPrimitives(null, W, H);
    const set = BRICK_SETS.find((s) => s.id === 1);
    const res = bricksContourBands(prims, [{ widthIn: 0.4, rows: 1, pattern: 'stretcher' }], { set, scale: 1, seed: 1, bandFit: false, startDepthIn: 1.5 });
    const ys = res.bricks.filter((b) => b.polygon.every((p) => p.x > 3 && p.x < 6 && p.y < 6)).flatMap((b) => b.polygon.map((p) => p.y));
    expect(Math.min(...ys)).toBeCloseTo(1.5, 6);
    expect(res.wallDepthIn).toBeGreaterThan(1.5);
  });
});
