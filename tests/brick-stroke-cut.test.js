/**
 * Fred 2026-12-27 (iPad shots): "Draw should cut bricks and have a 'number of stripes' (here 2) and make arced bricks";
 * "now the draw tool removes the whole brick in its way, it doesn't cut them"; "grout cut should be much more free, now it's
 * locked to straight lines and it removes bricks part"; "Stripe is stupid".
 *
 * A stroke drawn from now on carries `strokeLay: 2` (editor/editor-brick-tool.js STROKE_LAY_RULES): its bends are true arcs
 * (core/bricks/stroke-arcs.js), the wall is cut at its FOOTPRINT keeping every piece down to the fine floor
 * (core/bricks/library.js FINE_CUT_FRACTION), and a grout cut opens only its joint along a smoothed path. A stroke saved
 * before has no `strokeLay` and lays exactly as it did: the hash pins below were read from origin/main (e3e7bd04) running
 * this same code.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

const BASE = '../bspline-frame-builder/b-spline-gen/html';
const T = await import(`${BASE}/editor/editor-brick-tool.js`);
const C = await import(`${BASE}/core/bricks/index.js`);
const G = await import(`${BASE}/core/bricks/geometry.js`);
const ENGINE = await import(`${BASE}/core/bricks/engine.js`);
const GRID = await import(`${BASE}/editor/editor-grid.js`);
const { STRIPE_ATTR } = await import(`${BASE}/editor/editor-stripe-tool.js`);
const { ramerDouglasPeucker } = await import(`${BASE}/editor/editor-curves.js`);

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const SET = C.brickSetById(1);
const J = SET.grout.widthIn;
const OPTS = { set: SET, seed: 1, profile: 'bricks' };
const area = (p) => (p && p.length >= 3 ? Math.abs(G.signedArea(p)) : 0);
const overlap = (a, b) => area(G.polygonIntersection(a, b));
const boxOf = (p) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
const boxesMeet = (a, b) => !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
function selfOverlaps(polys) {
  const bx = polys.map(boxOf);
  let n = 0;
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) if (boxesMeet(bx[i], bx[j]) && overlap(polys[i], polys[j]) > 1e-4) n++;
  return n;
}
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const edgeDist = (p, poly) => Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])));
const distTo = (p, poly) => (G.pointInPolygon(p.x, p.y, poly) ? 0 : edgeDist(p, poly));
// a stable digest of polygons (rounded to 1e-6 in): the lay as the user sees it
function digest(polys) {
  const s = polys.map((p) => p.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).join(' ')).join('|');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${polys.length}:${h.toString(16)}`;
}

// a straight stroke, Fred's S (a hairpin at its top) and a tight curl, drawn dense and simplified as the brush bakes them
// (editor-brick-tool.js _bakeBrushStroke: ramerDouglasPeucker at 0.05 in)
const baked = (pts) => ramerDouglasPeucker(pts, 0.05);
const STRAIGHT = [{ x: 0.5, y: 2 }, { x: 5.5, y: 2 }];
const S_CURVE = baked(Array.from({ length: 97 }, (_, i) => { const t = i / 96; return { x: 3 - 0.6 + 1.3 * Math.sin(t * Math.PI * 1.6) - 0.4 * t, y: 4.5 - 2.2 + 4 * t }; }));
const curl = (r) => baked([...Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + 2 * i / 20, y: 1 })),
  ...Array.from({ length: 41 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * (i + 1) / 42; return { x: 2.5 + r * Math.cos(a), y: 1 + r + r * Math.sin(a) }; }),
  ...Array.from({ length: 21 }, (_, i) => ({ x: 2.5 - 2 * i / 20, y: 1 + 2 * r }))]);
const HAIRPIN = curl(0.3);
const CURL = baked([...Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + 2 * i / 20, y: 1 })),
  ...Array.from({ length: 41 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * (i + 1) / 42; return { x: 2.5 + 0.5 * Math.cos(a), y: 1.5 + 0.5 * Math.sin(a) }; }),
  ...Array.from({ length: 21 }, (_, i) => ({ x: 2.5 - 2 * i / 20, y: 2 }))]);

describe('Stripes: a stroke lays N parallel courses (BRUSH_STRIPES)', () => {
  it('Stripes 2 on a one-course preset lays two courses along a straight stroke; absent = the preset\'s one', () => {
    const courses = (bricks) => new Set(bricks.map((b) => (b.polygon.reduce((s, q) => s + q.y, 0) / b.polygon.length).toFixed(2))).size;
    expect(courses(T.bricksForBrushStroke(STRAIGHT, { brushBandPreset: 'stretcher_1' }, OPTS))).toBe(1);
    expect(courses(T.bricksForBrushStroke(STRAIGHT, { brushBandPreset: 'stretcher_1', brushStripes: 2 }, OPTS))).toBe(2);
    expect(courses(T.bricksForBrushStroke(STRAIGHT, { brushBandPreset: 'stretcher_1', brushStripes: 3 }, OPTS))).toBe(3);
  });
});

describe('bends (strokeLay 2): arced bricks, no overlap, no gap wider than a joint', () => {
  const TWO = { 'the 2-wide preset': { brushBandPreset: 'stretcher_2_running' }, '2 stripes': { brushBandPreset: 'stretcher_1', brushStripes: 2 } };
  const SIZES = { '3/4 in bricks': 1, '1-1/4 in bricks (the brush default)': 1.25 / SET.brickLengthIn };
  // (the 0.6 in hairpin only at 3/4 in: at 1-1/4 in two courses are 0.67 in wide, wider than the turn itself)
  for (const [name, pts] of Object.entries({ 'Fred\'s S': S_CURVE, 'a tight curl': CURL, 'a hairpin': HAIRPIN })) for (const [two, lay] of Object.entries(TWO)) for (const [size, scale] of Object.entries(SIZES)) {
    if (pts === HAIRPIN && scale !== 1) continue;
    it(`${name}, ${two}, ${size}: no two bricks overlap; every point of the band is in a brick or within a joint of one`, () => {
      const settings = { ...lay, strokeLay: 2 };
      const out = {};
      const bricks = T.bricksForBrushStroke(pts, settings, { ...OPTS, scale }, out).map((b) => b.polygon);
      expect(bricks.length).toBeGreaterThan(8);
      const overlaps = selfOverlaps(bricks);
      // the band: inside the stroke's own ribbon, a joint in from its edge (its ends and outline edge are not "gaps")
      const ribbon = out.ribbonOutline;
      expect(ribbon && ribbon.length).toBeGreaterThan(3);
      const bx = bricks.map(boxOf);
      let worst = 0, samples = 0;
      const b0 = boxOf(ribbon);
      for (let x = b0.x0; x <= b0.x1; x += 0.01) for (let y = b0.y0; y <= b0.y1; y += 0.01) {
        const p = { x, y };
        if (!G.pointInPolygon(x, y, ribbon) || edgeDist(p, ribbon) < J) continue;
        samples++;
        let d = Infinity;
        for (let k = 0; k < bricks.length && d > 0; k++) {
          const b = bx[k];
          if (x < b.x0 - 0.2 || x > b.x1 + 0.2 || y < b.y0 - 0.2 || y > b.y1 + 0.2) continue;
          d = Math.min(d, distTo(p, bricks[k]));
        }
        worst = Math.max(worst, d);
      }
      expect(samples).toBeGreaterThan(500);
      expect(overlaps).toBe(0);
      // a point of the grout is half a joint from a brick in a joint's middle and up to ~0.86 of a joint where three joints meet
      // at an angle (MEASURED, the hairpin's course joint into its radial joints): a gap wider than a joint (a dropped brick,
      // a wedge) has a point past one joint
      expect(worst).toBeLessThanOrEqual(J);
      // the bend is laid in ARCED bricks: pieces with a curved face (the engine's voussoirs: more than a quad's corners)
      expect(bricks.filter((p) => p.length >= 6).length).toBeGreaterThan(0);
    });
  }
});

// ---- the wall under a stroke
const W = 7, H = 9;
const BOARD = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
const WALL = { boardOutline: BOARD, set: SET, zones: [{ pattern: 'stretcher' }], suppression: 0, clumping: 0, seed: 3 };
const grow = (poly, d) => G.offsetPathInward(poly, d, -G.inwardSignFor(poly));
const boxed = (polys) => polys.map((p) => ({ p, ...boxOf(p) }));
const inAny = (x, y, boxes) => boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && G.pointInPolygon(x, y, b.p));
const wallArea = (bricks) => bricks.reduce((t, b) => t + area(b.polygon), 0);

describe('a Draw stroke CUTS the wall at its footprint (strokeLay 2: a fine exclusion)', () => {
  it('no wall piece under the footprint; every bit of wall a joint clear of it stays (pieces kept down to the fine floor)', () => {
    const out = {};
    T.bricksForBrushStroke(S_CURVE.map((p) => ({ x: p.x, y: p.y })), { brushBandPreset: 'stretcher_1', brushStripes: 2, strokeLay: 2 }, OPTS, out);
    const footprint = out.ribbonOutline;
    expect(footprint && footprint.length).toBeGreaterThan(3);
    const before = ENGINE.generateBricks(WALL).bricks.map((b) => b.polygon);
    const res = ENGINE.generateBricks({ ...WALL, exclusions: [{ polygon: footprint, fine: true }] });
    expect(res.exclusionsApplied).toBe(true);
    const after = res.bricks.map((b) => b.polygon);
    expect(after.filter((p) => overlap(p, footprint) > 1e-4)).toEqual([]); // nothing under it
    const [bBefore, bAfter] = [before, after].map(boxed);
    const clear = grow(footprint, J + 2e-3);
    let wanted = 0, kept = 0;
    for (let x = 0.01; x < W; x += 0.02) for (let y = 0.01; y < H; y += 0.02) {
      if (G.pointInPolygon(x, y, clear) || !inAny(x, y, bBefore)) continue;
      wanted++;
      if (inAny(x, y, bAfter)) kept++;
    }
    // the wall outside the footprint + its joint is all still there, but for a fleck (each sample = 0.0004 sq in): MEASURED
    // 0.0044 sq in lost (pieces under the fine floor); the quarter floor lost 0.053 sq in on the same board
    expect((wanted - kept) * 0.02 * 0.02).toBeLessThan(0.01);
  });
  it('brushExclusions: a strokeLay 2 stroke gives its FOOTPRINT (a fine exclusion), a saved stroke each of its bricks', () => {
    const node = document.createElement('g');
    const add = (tag, attrs) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); node.appendChild(el); return el; };
    const outer = [{ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 1.5 }, { x: 1, y: 1.5 }];
    add('line', { [T.BRICK_ATTR]: 'brush-spine', [T.BRICK_ELEMENT_ATTR]: 'new', [T.BRICK_SETTINGS_ATTR]: JSON.stringify({ strokeLay: 2 }) });
    add('polygon', { [T.BRICK_GEN_ATTR]: '1', [T.BRICK_ATTR]: 'brush', [T.BRICK_OWNER_ATTR]: 'new:0', points: '1,1 2,1 2,1.2 1,1.2' });
    add('path', { [T.BRICK_ATTR]: T.GROUT_KIND, [T.GROUT_OF_ATTR]: 'brush', [T.BRICK_OWNER_ATTR]: 'new', [T.GROUT_REGION_ATTR]: JSON.stringify([{ outer, holes: [] }]) });
    add('line', { [T.BRICK_ATTR]: 'brush-spine', [T.BRICK_ELEMENT_ATTR]: 'old', [T.BRICK_SETTINGS_ATTR]: JSON.stringify({ setId: 1 }) });
    add('polygon', { [T.BRICK_GEN_ATTR]: '1', [T.BRICK_ATTR]: 'brush', [T.BRICK_OWNER_ATTR]: 'old:0', points: '4,4 5,4 5,4.2 4,4.2' });
    add('path', { [T.BRICK_ATTR]: T.GROUT_KIND, [T.GROUT_OF_ATTR]: 'brush', [T.BRICK_OWNER_ATTR]: 'old', [T.GROUT_REGION_ATTR]: JSON.stringify([{ outer: [{ x: 4, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 4.2 }], holes: [] }]) });
    expect(T.brushExclusions({ _sketchLayer: { node } })).toEqual([
      { polygon: [{ x: 4, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 4.2 }, { x: 4, y: 4.2 }] },
      { polygon: outer, fine: true },
    ]);
  });
});

describe('a cut stroke\'s footprint covers its own bricks (the wall flows round it)', () => {
  it('T crossing, strokeLay 2: the cut stroke\'s grout region holds its bricks (MEASURED live: it was the sliver past the cut)', async () => {
    const { savedBoard } = await import('./brick-regions-boards.js');
    const base = { ...T.elementSettings(savedBoard('wall'), 'brush'), strokeLay: 2 };
    const laid = T.strokeBricksWithCrossings([
      { points: [{ x: 0.5, y: 3 }, { x: 5.5, y: 3 }], settings: base },
      { points: [{ x: 3, y: 0.8 }, { x: 3, y: 3 }], settings: base }, // stops ON the first: a two-point part, cut at its end
    ]);
    for (const { bricks, outlines } of laid) {
      expect(bricks.length).toBeGreaterThan(0);
      const brickArea = bricks.reduce((t, b) => t + area(b.polygon), 0);
      const covered = bricks.reduce((t, b) => t + outlines.reduce((u, o) => u + overlap(b.polygon, o), 0), 0);
      expect(covered / brickArea).toBeGreaterThan(0.98);
    }
  });
});

// ---- the grout cut: freehand, only its joint
const WAVE = Array.from({ length: 31 }, (_, i) => { const t = i / 30; return { x: 0.83 + 5.2 * t, y: 4.37 + 0.6 * Math.sin(t * Math.PI * 2.3) }; });
const pathLen = (pts) => pts.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

describe('a Grout cut drawn from now on: freehand, and only a joint-wide groove comes out', () => {
  it('the brick brush never snaps a moving point to the grid (only its first point snaps, as the pen)', () => {
    expect(GRID.SNAP_POLICY.brickBrush).toBe('anchors');
    const editor = { _grid: { visible: true, gridSnap: true, geometrySnap: false, spacing: 0.25 } };
    const pt = { x: 1.013, y: 2.071 };
    expect(GRID.snapFor(pt, editor, 'brickBrush', 'move')).toEqual(pt);
    expect(GRID.snapFor(pt, editor, 'brickBrush', 'start')).toEqual({ x: 1, y: 2 });
  });
  it('a freehand fine cut (points off any grid) removes about its length x the joint (+-10%); the pieces both sides stay', () => {
    expect(WAVE.filter((p) => Math.abs(p.x * 4 - Math.round(p.x * 4)) < 1e-6 && Math.abs(p.y * 4 - Math.round(p.y * 4)) < 1e-6)).toEqual([]);
    const wall = ENGINE.generateBricks(WALL).bricks;
    const cut = C.applyGroutCuts(wall, [{ polyline: WAVE, fine: true }], SET, 1);
    const removed = wallArea(wall) - wallArea(cut);
    const expected = pathLen(WAVE) * J;
    expect(removed / expected).toBeGreaterThan(0.9); // MEASURED 0.95; the quarter floor took 1.79x
    expect(removed / expected).toBeLessThan(1.1);
    // the pieces both sides stay: no brick the cut crosses loses more than the groove through it (its length in the brick x
    // the joint, + half again for the groove's round ends) and one fleck under the fine floor (library.js FINE_CUT_FRACTION)
    const fleck = C.fineCutAreaOf ? C.fineCutAreaOf(SET) : 0;
    const dense = WAVE.slice(1).flatMap((p, i) => Array.from({ length: 40 }, (_, k) => ({ x: WAVE[i].x + (p.x - WAVE[i].x) * (k + 0.5) / 40, y: WAVE[i].y + (p.y - WAVE[i].y) * (k + 0.5) / 40 })));
    const step = pathLen(WAVE) / dense.length;
    const cutBoxes = boxed(cut.map((b) => b.polygon));
    let crossed = 0;
    for (const b of wall) {
      const inside = dense.filter((p) => G.pointInPolygon(p.x, p.y, b.polygon)).length;
      if (!inside) continue;
      crossed++;
      const bb = boxOf(b.polygon);
      const left = cutBoxes.filter((c) => boxesMeet(c, bb)).reduce((t, c) => t + overlap(c.p, b.polygon), 0);
      expect(area(b.polygon) - left).toBeLessThan(inside * step * J * 1.5 + fleck + 1e-4);
    }
    expect(crossed).toBeGreaterThan(8);
  });
  it('groutCutPolylines: a strokeLay 2 cut is FINE and smoothed; a saved cut keeps its drawn polyline', () => {
    const els = [];
    const spine = (id, settings, a, b) => {
      const attrs = { [T.BRICK_ATTR]: 'brush-spine', [T.BRICK_ELEMENT_ATTR]: id, [T.BRICK_SETTINGS_ATTR]: JSON.stringify(settings) };
      const c = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
      els.push({ type: 'line', node: { getAttribute: (k) => (k in c ? c[k] : (attrs[k] ?? null)) }, attr: (k) => attrs[k] ?? null });
    };
    const pts = [{ x: 1, y: 1 }, { x: 2, y: 1.4 }, { x: 3, y: 1.1 }];
    for (let i = 1; i < pts.length; i++) spine('new', { strokeMode: 'grout', strokeLay: 2 }, pts[i - 1], pts[i]);
    for (let i = 1; i < pts.length; i++) spine('old', { strokeMode: 'grout' }, { x: pts[i - 1].x, y: pts[i - 1].y + 3 }, { x: pts[i].x, y: pts[i].y + 3 });
    const editor = { _sketchLayer: { children: () => { const a = els.slice(); a.toArray = () => a; return a; } } };
    const cuts = T.groutCutPolylines(editor);
    expect(cuts).toHaveLength(2);
    expect(cuts[0].fine).toBe(true);
    expect(cuts[0].polyline.length).toBeGreaterThan(pts.length); // smoothed
    expect(cuts[0].polyline[0]).toEqual(pts[0]); // its ends where they were drawn
    expect(cuts[0].polyline.at(-1)).toEqual(pts.at(-1));
    expect(cuts[1]).toEqual({ polyline: pts.map((p) => ({ x: p.x, y: p.y + 3 })) });
  });
});

describe('Delete for strokes (the Brick stroke bar\'s Delete): the editor\'s one delete path', () => {
  it('deleteBrushStroke selects ONLY that stroke\'s spines and calls editor.deleteSelected once', () => {
    const el = (id, kind = 'brush-spine') => ({ attr: (k) => ({ [T.BRICK_ATTR]: kind, [T.BRICK_ELEMENT_ATTR]: id })[k] ?? null });
    const a1 = el('a'), a2 = el('a'), b1 = el('b'), brick = el('a', 'brush');
    const editor = { _sketchLayer: { children: () => { const l = [a1, b1, brick, a2]; l.toArray = () => l; return l; } }, _selectedElements: [] };
    const seen = [];
    editor.deleteSelected = vi.fn(() => seen.push([...editor._selectedElements]));
    expect(T.deleteBrushStroke(editor, 'a')).toBe(true);
    expect(editor.deleteSelected).toHaveBeenCalledTimes(1);
    expect(seen[0]).toEqual([a1, a2]);
    expect(T.deleteBrushStroke(editor, 'nope')).toBe(false);
    expect(editor.deleteSelected).toHaveBeenCalledTimes(1);
  });
});

// ---- saved boards: a stroke / grout cut saved before has no strokeLay and lays exactly as before (pins read on origin/main)
// a minimal svg.js-like editor (as tests/stroke-drop-frame.test.js) holding spine segments: [{ id, a, b, settings, stripe? }]
function spineEditor(segments) {
  let elements = [];
  const make = (type) => {
    const el = { type, _attrs: {}, fill() { return el; }, stroke() { return el; },
      attr(k, ...rest) { if (rest.length === 0) return el._attrs[k]; el._attrs[k] = rest[0]; return el; },
      addClass() { return el; }, removeClass() { return el; }, remove() { elements = elements.filter((e) => e !== el); },
      plot(pts) { el._attrs.points = pts.map(([x, y]) => `${x},${y}`).join(' '); return el; } };
    el.node = { getAttribute: (k) => el._attrs[k] ?? null, setAttribute: (k, v) => { el._attrs[k] = v; } };
    elements.push(el);
    return el;
  };
  for (const s of segments) {
    const attrs = { [T.BRICK_ATTR]: 'brush-spine', [T.BRICK_ELEMENT_ATTR]: s.id, [T.BRICK_SETTINGS_ATTR]: JSON.stringify(s.settings), 'data-layer': 'L1', ...(s.stripe ? { [STRIPE_ATTR]: s.stripe } : {}) };
    const c = { x1: s.a.x, y1: s.a.y, x2: s.b.x, y2: s.b.y };
    elements.push({ type: 'line', node: { getAttribute: (k) => (k in c ? c[k] : (attrs[k] ?? null)) }, attr: (k) => attrs[k] ?? null });
  }
  const editor = {
    _layers: [{ id: 'L1', name: T.BRICKS_LAYER_NAME, holdsBricks: true }],
    _sketchLayer: {
      children() { const a = elements.slice(); a.toArray = () => a; return a; },
      polygon(pts) { const el = make('polygon'); el._attrs.points = pts; return el; },
      path() { return make('path'); },
      node: { closest: () => null, querySelectorAll: () => [], querySelector: () => null },
    },
  };
  return { editor, laid: () => elements.filter((e) => e.attr && e.attr(T.BRICK_OWNER_ATTR) && e.type === 'polygon')
    .map((e) => String(e._attrs.points).trim().split(/\s+/).map((q) => { const [x, y] = q.split(',').map(Number); return { x, y }; })) };
}
const segsOf = (id, pts, settings, stripeOf = null) => pts.slice(1).map((b, i) => ({ id, a: pts[i], b, settings, ...(stripeOf ? { stripe: stripeOf(i) } : {}) }));
const SAVED = { setId: 1, scale: 1, suppression: 0, clumping: 0, seed: 7, reliefIn: 0.125, profile: 'bricks', orientation: 'stretcher', brushBandPreset: 'stretcher_2_running', grout: { widthIn: 0.034 } };

describe('saved boards lay exactly as before (no strokeLay = lay 1; hashes read on origin/main 5fa3b025)', () => {
  const PINS = {
    strokeS: '22:11518cca', strokeCurl: '8:c0766016', wallWithStroke: '363:76b6a321', wallWithCut: '371:c40fafbd', editorStrokes: '28:90f09ec4',
  };
  const got = {};
  it('a saved stroke (Fred\'s S, the 2-wide preset; a curl at 1-1/4 in) lays the same bricks', () => {
    got.strokeS = digest(T.bricksForBrushStroke(S_CURVE, { brushBandPreset: 'stretcher_2_running' }, OPTS).map((b) => b.polygon));
    got.strokeCurl = digest(T.bricksForBrushStroke(CURL, { brushBandPreset: 'stretcher_1' }, { ...OPTS, scale: 1.25 / SET.brickLengthIn }).map((b) => b.polygon));
    expect(got.strokeS).toBe(PINS.strokeS);
    expect(got.strokeCurl).toBe(PINS.strokeCurl);
  });
  it('the wall round a saved stroke (each brick an exclusion, the quarter floor) and under a saved grout cut lays the same', () => {
    const stroke = T.bricksForBrushStroke(S_CURVE, { brushBandPreset: 'stretcher_2_running' }, OPTS).map((b) => ({ polygon: b.polygon }));
    got.wallWithStroke = digest(ENGINE.generateBricks({ ...WALL, exclusions: stroke }).bricks.map((b) => b.polygon));
    got.wallWithCut = digest(ENGINE.generateBricks({ ...WALL, groutCut: [{ polyline: WAVE }] }).bricks.map((b) => b.polygon));
    expect(got.wallWithStroke).toBe(PINS.wallWithStroke);
    expect(got.wallWithCut).toBe(PINS.wallWithCut);
  });
  it('a saved board\'s strokes through the editor: a plain stroke, a STRIPED stroke (its A / B runs) and a grout cut across both', () => {
    const striped = [{ x: 0.6, y: 6.2 }, { x: 2.0, y: 6.0 }, { x: 3.4, y: 6.4 }, { x: 4.8, y: 6.1 }, { x: 6.2, y: 6.3 }];
    const { editor, laid } = spineEditor([
      ...segsOf('plain', S_CURVE, SAVED),
      ...segsOf('striped', striped, { ...SAVED, brushBandPreset: 'stretcher_1' }, (i) => `run-${i % 2}`),
      ...segsOf('cut', [{ x: 1.1, y: 7.0 }, { x: 2.3, y: 5.4 }, { x: 3.9, y: 2.6 }], { ...SAVED, strokeMode: 'grout', levelIn: 0 }),
    ]);
    T.regenerateOwnedBrickElements(editor);
    const polys = laid();
    expect(polys.length).toBeGreaterThan(20);
    got.editorStrokes = digest(polys);
    expect(got.editorStrokes).toBe(PINS.editorStrokes);
  });
});
