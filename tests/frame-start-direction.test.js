/**
 * A frame is laid by its own shape, never by where its contour starts or which way it runs (Fred 2027-01-01, after the
 * mirror rule: "now what about asymmetric frames"; "consistently predictable"). The same outline, its primitives listed
 * (a) in the other direction, (b) from another start point, (c) both, lays the same pieces. The outlines: the FRAME_DEFS
 * templates that are NOT their own mirror image, and three lopsided outlines of the test's own (a rectangle with one
 * rounded corner; a long and a short side; two equal rounded corners over a slanted bottom).
 * Also: the same corner shape at two places of one frame is laid alike -- the two equal rounded corners' fans are mirror
 * images of each other, whatever the sides beyond them.
 * Before the change every one of these lays differed when the contour ran the other way (a run was laid from its start:
 * piece-plan.js planCornerRun), and the two equal corners' fans were each other turned, not mirrored.
 * A band whose motif cuts its rows (the Greek key, the short bricks, the tiles) is NOT in this rule: its start piece is the
 * anchor of its lattice at the band's corner line (primitive-ribbon.js centredRibbon) -- not laid from the centre.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { layPrimitives, boardPrimitives } from './brick-legacy-board-helpers.js';
import { tess } from './bare-ground.js';

const PRESETS = ['single_soldier', 'three_band_quoin', 'english_frame', 'plain_soldier_1'];
const BOARDS = [[4.5, 6.5], [9, 12]];
const MARGIN_IN = 0.25; // the templates' own margin on these boards
// The same piece: the centroid within 0.02 in, the area within 1 % (of a square inch for a piece under one) -- the mirror rule's.
const CENTROID_TOL_IN = 0.02, AREA_TOL = 0.01, CRUMB_SQIN = 1e-4;
// The lays that still differ, each with the most pieces it may leave unmatched over the four re-listings (none on these
// outlines. MEASURED 2027-01-01 on the SYMMETRIC templates, outside this test: template_13 and template_7 4.5x6.5
// three_band_quoin still move 3 - 6 crumbs beside their jointed top stones with the start point).
const KNOWN = Object.freeze({});

const clone = (x) => JSON.parse(JSON.stringify(x));
const line = (a, b, c, d) => ({ type: 'line', p0: { x: a, y: b }, p1: { x: c, y: d } });
/** The test's own outlines, on a W x H board (inside the templates' margin). */
const CUSTOM = {
  one_round: (W, H) => { const x0 = MARGIN_IN, y0 = MARGIN_IN, x1 = W - MARGIN_IN, y1 = H - MARGIN_IN, r = Math.min(x1 - x0, y1 - y0) * 0.3;
    return [line(x0, y0, x1 - r, y0), { type: 'arc', cx: x1 - r, cy: y0 + r, r, theta1: -Math.PI / 2, theta2: 0 }, line(x1, y0 + r, x1, y1), line(x1, y1, x0, y1), line(x0, y1, x0, y0)]; },
  long_short: (W, H) => { const x0 = MARGIN_IN, y0 = MARGIN_IN, x1 = W - MARGIN_IN, y1 = H - MARGIN_IN, drop = (y1 - y0) * 0.45;
    return [line(x0, y0, x1, y0 + drop), line(x1, y0 + drop, x1, y1), line(x1, y1, x0, y1), line(x0, y1, x0, y0)]; },
  twin_round: (W, H) => { const x0 = MARGIN_IN, y0 = MARGIN_IN, x1 = W - MARGIN_IN, y1 = H - MARGIN_IN, r = 0.4, slant = 1.2;
    return [line(x0 + r, y0, x1 - r, y0), { type: 'arc', cx: x1 - r, cy: y0 + r, r, theta1: -Math.PI / 2, theta2: 0 }, line(x1, y0 + r, x1, y1 - slant), line(x1, y1 - slant, x0, y1),
      line(x0, y1, x0, y0 + r), { type: 'arc', cx: x0 + r, cy: y0 + r, r, theta1: Math.PI, theta2: 1.5 * Math.PI }]; },
};
const primitivesOf = (name, W, H) => (CUSTOM[name] ? CUSTOM[name](W, H) : boardPrimitives(name, W, H));
/** The same contour listed the other way round / from primitive k. */
const reversed = (P) => P.slice().reverse().map((p) => (p.type === 'line' ? { ...p, p0: p.p1, p1: p.p0 } : { ...p, theta1: p.theta2, theta2: p.theta1 }));
const fromPrimitive = (P, k) => [...P.slice(k), ...P.slice(0, k)];

const shape = (P) => {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], w = p.x * q.y - q.x * p.y; a += w; x += (p.x + q.x) * w; y += (p.y + q.y) * w; }
  return Math.abs(a) < 1e-12 ? { a: 0, x: P[0].x, y: P[0].y } : { a: Math.abs(a) / 2, x: x / (3 * a), y: y / (3 * a) };
};
const same = (u, v) => Math.abs(v.x - u.x) < CENTROID_TOL_IN && Math.abs(v.y - u.y) < CENTROID_TOL_IN && Math.abs(v.a - u.a) < AREA_TOL * Math.max(1, u.a);
const framePieces = (primitives, W, H, preset) => {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = preset;
  s.frameOffset = { on: true, distance: 0 };
  return layPrimitives(s, primitives, { W, H }).frameBricks.filter((b) => b.polygon.length >= 3);
};
const shapesOf = (pieces) => pieces.map((b) => shape(b.polygon)).filter((u) => u.a > CRUMB_SQIN);
/** How many pieces of either lay have no equal in the other. */
const unmatched = (A, B) => A.filter((u) => !B.some((v) => same(u, v))).length + B.filter((u) => !A.some((v) => same(u, v))).length;
const symmetric = (P, W) => { const T = tess(P); return T.every((p) => T.some((q) => Math.hypot(q.x - (W - p.x), q.y - p.y) < 0.01)); };

describe('a frame is laid by its shape, not by its contour\'s start or direction', () => {
  const TEMPLATES = FRAME_DEFS.templates.map((t) => t.id).filter((id) => /^template_\d+$/.test(id)).filter((id) => !symmetric(boardPrimitives(id, 4.5, 6.5), 4.5));
  it('the outlines tested are lopsided ones: real templates and the test\'s own', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(2);
    for (const name of Object.keys(CUSTOM)) expect(symmetric(CUSTOM[name](4.5, 6.5), 4.5), name).toBe(false);
  });
  for (const name of [...TEMPLATES, ...Object.keys(CUSTOM)]) {
    it(`${name}: the other direction, another start, both -- the same pieces (4 presets, 2 boards)`, () => {
      const bad = [];
      for (const [W, H] of BOARDS) for (const preset of PRESETS) {
        const key = `${name} ${W}x${H} ${preset}`, P = primitivesOf(name, W, H), base = shapesOf(framePieces(P, W, H, preset));
        expect(base.length, key).toBeGreaterThan(4);
        const listings = { 'other direction': reversed(P), 'start + 1': fromPrimitive(P, 1), 'start at the middle': fromPrimitive(P, Math.floor(P.length / 2)), 'other direction, start + 2': fromPrimitive(reversed(P), 2 % P.length) };
        for (const [what, Q] of Object.entries(listings)) {
          const n = unmatched(base, shapesOf(framePieces(Q, W, H, preset)));
          if (n > (KNOWN[key] || 0)) bad.push(`${key}, ${what}: ${n} of ${base.length}`);
        }
      }
      expect(bad).toEqual([]);
    }, 180000);
  }
});

describe('the same corner at two places of one frame is laid alike', () => {
  it.each(BOARDS)('two equal rounded corners over a slanted bottom, %s x %s: their fans are mirror images', (W, H) => {
    const fans = framePieces(CUSTOM.twin_round(W, H), W, H, 'single_soldier').filter((b) => b.fan);
    const left = shapesOf(fans.filter((b) => shape(b.polygon).x < W / 2)), right = shapesOf(fans.filter((b) => shape(b.polygon).x > W / 2));
    expect(left.length).toBeGreaterThanOrEqual(3);
    expect(right.length).toBe(left.length);
    const mirrored = right.map((u) => ({ ...u, x: W - u.x }));
    expect(unmatched(left, mirrored)).toBe(0);
  });
});
