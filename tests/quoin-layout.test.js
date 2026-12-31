/**
 * quoin-layout (Fred 2026-12-30, on the template_10 10 x 14 Cornice dentil + Long & short sheet: "the layout at the bottom of
 * that frame is wrong"; his answer "Every side, capped"). A Corners pick's stones, measured on REAL lays (synthetic boards,
 * never the owner's file):
 *  1. every corner the same stone: the stones (corner + chain) mirror-match left / right on a frame whose corners do;
 *  2. the SAME number of chain stones on every arm of every corner (core/bricks/contour-bands.js quoinChainBlocks: the cap);
 *  3. no L strips: one stone across every band -- no later row wraps it ('wrap' pieces), no hooked piece;
 *  4. no sliver: no frame piece thinner than SLIVER_IN across;
 *  5. the bottom band laid as the band: two corners' chains never meet -- at least one of the band's bricks between them.
 * Fails on origin/main fd082369: the right corner's chain took the shared bottom first (first come), each stone snapped to its
 * side's own joints (lengths differ side to side), the outer band's second row wrapped the stone in a 0.25 in L.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';
import { quoinParamsOf, quoinLayOf, quoinRisks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const W = 10, H = 14;
const SLIVER_IN = 0.1; // narrower than this across = a sliver (three joints)
const board = (preset, quoin) => {
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, frameQuoin: quoin }) };
  runMigrations(p);
  return p.brickSettings;
};
const lay = (preset, quoin, templateId = 'template_10') => { const r = layBoard(board(preset, quoin), { templateId, W, H }); return [...r.frameBricks, ...(r.archBricks || [])]; };
const bbox = (P) => [Math.min(...P.map((v) => v.x)), Math.max(...P.map((v) => v.x)), Math.min(...P.map((v) => v.y)), Math.max(...P.map((v) => v.y))];
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const convex = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const c = cross(P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]); if (Math.abs(c) < 1e-9) continue; if (!s) s = Math.sign(c); else if (Math.sign(c) !== s) return false; } return true; };
/** the polygon's width: the least, over its edges, of its farthest vertex from that edge's line */
const width = (P) => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b.x - a.x, b.y - a.y); return L < 1e-6 ? Infinity : Math.max(...P.map((v) => Math.abs(cross(a, b, v)) / L)); }));
const mirrored = (boxes, [x0, x1, y0, y1]) => boxes.some(([a0, a1, b0, b1]) => Math.abs(a0 - (W - x1)) < 0.02 && Math.abs(a1 - (W - x0)) < 0.02 && Math.abs(b0 - y0) < 0.02 && Math.abs(b1 - y1) < 0.02);
const stonesOf = (frame) => frame.filter((b) => b.quoinPart === 'stone' && !b.curved);
const armCounts = (frame) => { const n = new Map(); for (const b of frame) if (b.quoinChain) { const k = `${b.quoinChain.corner}${b.quoinChain.arm}`; n.set(k, (n.get(k) || 0) + 1); } return n; };

const T10 = [['Cornice dentil + Long & short', 'dentil_cornice', { type: 'long_short' }], ['Soldier + Long & short', 'single_soldier', { type: 'long_short' }],
  ['Cornice dentil + Rusticated', 'dentil_cornice', { type: 'rusticated' }]];
describe('template_10 10 x 14: the bottom corners', () => {
  for (const [name, preset, quoin] of T10) {
    it(`${name}: the stones mirror-match left / right, the same count on every arm`, () => {
      const frame = lay(preset, quoin), boxes = stonesOf(frame).map((b) => bbox(b.polygon));
      expect(boxes.length).toBeGreaterThan(2);
      expect(boxes.filter((b) => !mirrored(boxes, b))).toEqual([]);
      const counts = [...armCounts(frame).values()];
      expect(counts.length).toBe(4); // two corners, two arms each
      expect(new Set(counts).size).toBe(1);
    });
    it(`${name}: no L strip, no hooked piece, no sliver`, () => {
      const frame = lay(preset, quoin);
      expect(frame.filter((b) => b.quoinPart === 'wrap').map((b) => b.id)).toEqual([]);
      expect(frame.filter((b) => b.quoinPart && !b.curved && !convex(b.polygon)).map((b) => b.id)).toEqual([]);
      expect(frame.filter((b) => width(b.polygon) < SLIVER_IN).map((b) => b.id)).toEqual([]);
    });
    it(`${name}: the bottom band lays its own bricks between the two corners' stones`, () => {
      const frame = lay(preset, quoin), y = H - 0.25; // the board's bottom side (template_10's outline: 0.25 in in)
      const onBottom = (b) => Math.abs(bbox(b.polygon)[3] - y) < 1e-3;
      const chain = frame.filter((b) => b.quoinChain && onBottom(b)).map((b) => bbox(b.polygon));
      expect(chain.length).toBeGreaterThan(0);
      const right = Math.min(...chain.filter((c) => c[0] > W / 2).map((c) => c[0])), left = Math.max(...chain.filter((c) => c[1] < W / 2).map((c) => c[1]));
      const between = frame.filter((b) => !b.quoinPart && onBottom(b) && bbox(b.polygon)[0] >= left - 1e-6 && bbox(b.polygon)[1] <= right + 1e-6);
      expect(between.length).toBeGreaterThan(0);
      const brick = Math.max(...between.map((b) => bbox(b.polygon)[1] - bbox(b.polygon)[0]));
      expect(right - left).toBeGreaterThanOrEqual(brick - 1e-6); // at least one of the band's bricks between the chains
    });
  }
});

const cornerCounts = (frame) => { const n = new Map(); for (const [k, v] of armCounts(frame)) { const c = k.slice(0, -1); n.set(c, [...(n.get(c) || []), v]); } return n; };
describe('every template, Cornice dentil + Long & short: no L; a corner the same count on both arms; a frame whose corner stones mirror lays mirror-matched chains', () => {
  for (let t = 1; t <= 23; t++) {
    const templateId = `template_${t}`;
    it(templateId, () => {
      const frame = lay('dentil_cornice', { type: 'long_short' }, templateId);
      expect(frame.filter((b) => b.quoinPart === 'wrap').map((b) => b.id)).toEqual([]);
      // option B (Fred 2026-12-30, "count per corner"): a corner's two arms carry the same count (corners may differ)
      for (const [c, v] of cornerCounts(frame)) expect([c, ...new Set(v)], c).toHaveLength(2);
      const corners = frame.filter((b) => b.quoinPart === 'stone' && !b.quoinChain && !b.curved).map((b) => bbox(b.polygon));
      if (!corners.every((c) => mirrored(corners, c))) return; // an asymmetric frame: its corners differ already
      const boxes = stonesOf(frame).map((b) => bbox(b.polygon));
      expect(boxes.filter((b) => !mirrored(boxes, b))).toEqual([]);
    });
  }
});

// Fred 2026-12-30 ("short is band width"): a Long & short short stone is the band stack's depth at every Corner size (flush
// with the long at 1); Custom keeps its Long : short ratio. The 'shortShallow' note fires only where a short really is shallow.
describe('Long & short: the short stone is the band width', () => {
  const stack = 0.9, ctx = { stackDepth: stack, joint: 0.034 };
  for (const size of [1, 1.25, 1.5]) {
    it(`size ${size}: short = the stack, long = size x the stack, no shallow note`, () => {
      const q = quoinParamsOf({ type: 'long_short', size }), chain = quoinLayOf(q, stack).chain;
      expect(chain.map((c) => +c.depthIn.toFixed(4))).toEqual([stack, +(size * stack).toFixed(4), stack]);
      expect(quoinRisks(q, ctx).some((n) => /shallower/.test(n))).toBe(false);
    });
  }
  it('Custom keeps the ratio: short = size x stack / ratio, its note when shallow', () => {
    const q = quoinParamsOf({ type: 'custom', size: 1.5, stones: 2, alternation: 'long_short', ratio: 2 });
    expect(quoinLayOf(q, stack).chain.map((c) => +c.depthIn.toFixed(4))).toEqual([+(0.75 * stack).toFixed(4), +(1.5 * stack).toFixed(4)]);
    expect(quoinRisks(q, ctx).some((n) => /shallower/.test(n))).toBe(true);
  });
});

// option B (Fred 2026-12-30, "count per corner", "no need to match vertically"): a corner lays what its own two arms have room
// for, its left / right twin the same -- a shoulder corner whose arm runs straight onto a curve no longer empties the whole
// frame; and a corner that is not square starts its chain past the stone's slanted face (template_20, a trapezoid).
describe('count per corner, 9 x 12 Cornice dentil + Long & short at 1.5: corners with room keep their chain', () => {
  const lay9 = (templateId) => { const r = layBoard(board('dentil_cornice', { type: 'long_short', size: 1.5 }), { templateId, W: 9, H: 12 }); return [...r.frameBricks, ...(r.archBricks || [])]; };
  const twin9 = (boxes, [x0, x1, y0, y1]) => boxes.some(([a0, a1, b0, b1]) => Math.abs(a0 - (9 - x1)) < 0.02 && Math.abs(a1 - (9 - x0)) < 0.02 && Math.abs(b0 - y0) < 0.02 && Math.abs(b1 - y1) < 0.02);
  for (const [templateId, why] of [['template_6', 'the shoulders\' arms run onto curves; the bottom corners have room'], ['template_11', 'the bottom arms run onto curves; the apex has room'],
    ['template_13', 'the top corners\' arms run onto curves; the bottom corners have room'], ['template_20', 'a trapezoid: its corners are not square']]) {
    it(`${templateId}: ${why}`, () => {
      const frame = lay9(templateId), chain = frame.filter((b) => b.quoinChain);
      expect(chain.length).toBeGreaterThan(0);
      const boxes = chain.map((b) => bbox(b.polygon));
      expect(boxes.filter((b) => !twin9(boxes, b))).toEqual([]); // left / right twins match
    });
  }
});

// Fred 2026-12-30 (the T20 sheet: "a chain stone must sit right against the corner stone"): on a corner that is not square
// the first stone of each arm is cut along the corner stone's face, one joint from it -- no wedge gap, no sliver.
describe('a corner that is not square (template_20 9 x 12, a trapezoid): each arm\'s first stone sits a joint from the corner stone', () => {
  it('each arm\'s first stone is a joint from the corner stone along its face (no wedge); no sliver', () => {
    const r = layBoard(board('dentil_cornice', { type: 'long_short', size: 1.5 }), { templateId: 'template_20', W: 9, H: 12 });
    const frame = [...r.frameBricks, ...(r.archBricks || [])];
    const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
    const polyDist = (P, Q) => Math.min(...P.map((p) => Math.min(...Q.map((a, i) => segDist(p, a, Q[(i + 1) % Q.length])))), ...Q.map((p) => Math.min(...P.map((a, i) => segDist(p, a, P[(i + 1) % P.length])))));
    const corners = frame.filter((b) => b.quoinPart === 'stone' && !b.quoinChain && !b.curved), chain = frame.filter((b) => b.quoinChain);
    const first = chain.filter((b) => b.quoinChain.k === 0);
    expect(first.length).toBeGreaterThan(0);
    for (const b of first) {
      const d = Math.min(...corners.map((c) => polyDist(b.polygon, c.polygon)));
      expect(d, b.id).toBeGreaterThan(0.02);
      expect(d, b.id).toBeLessThan(0.045); // the joint (0.034 in)
      // no wedge: every vertex of the stone on the corner's side (within 0.3 in of it) is a joint from it
      const near = b.polygon.map((v) => Math.min(...corners.map((c) => polyDist([v], c.polygon)))).filter((x) => x < 0.3);
      expect(near.length, b.id).toBeGreaterThanOrEqual(2);
      for (const x of near) expect(x, b.id).toBeLessThan(0.045);
    }
    expect(frame.filter((b) => width(b.polygon) < SLIVER_IN).map((b) => b.id)).toEqual([]);
  });
});

// Fred's rule "every bar-to-bar joint mitred" (the T11 hip, 2026-12-30): an arm that runs into a straight bar at an angle (the
// gable down to the jamb) has room only up to that hip's bisector mitre -- its last stone stops a joint short of it, so the
// jamb courses meet the gable on the clean mitre (about 67.5 deg on a 135 deg hip) at BOTH hips, never cut square to the gable
// (MEASURED 9cecfa4a: the 3rd stone crossed the mitre, the jamb tops cut at 45 deg on both hips; main had it at the left hip).
describe('a chain arm running into a straight bar (template_11 9 x 12, the gable to the jamb): the hip stays mitred', () => {
  it('no band piece near the chain has a 45 deg tip; both hips meet on the bisector mitre (~67.5 deg)', () => {
    const r = layBoard(board('dentil_cornice', { type: 'long_short', size: 1.5 }), { templateId: 'template_11', W: 9, H: 12 });
    const frame = [...r.frameBricks, ...(r.archBricks || [])];
    const chain = frame.filter((b) => b.quoinChain);
    expect(chain.length).toBeGreaterThan(0);
    const angles = (P) => { const Q = P.filter((v, i) => Math.hypot(v.x - P[(i + 1) % P.length].x, v.y - P[(i + 1) % P.length].y) > 1e-4);
      const s = Math.sign(Q.reduce((a, v, i) => a + v.x * Q[(i + 1) % Q.length].y - Q[(i + 1) % Q.length].x * v.y, 0));
      return Q.map((b, i) => { const a = Q[(i + Q.length - 1) % Q.length], c = Q[(i + 1) % Q.length];
        const t = Math.atan2(cross(b, c, a) * s, (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) * 180 / Math.PI; return t < 0 ? t + 360 : t; })
        .filter((t) => Math.abs(t - 180) > 0.5); };
    const near = (P, R) => chain.some((c) => P.some((v) => c.polygon.some((w) => Math.hypot(v.x - w.x, v.y - w.y) < R)));
    const band = frame.filter((b) => !b.quoinChain && b.quoinPart !== 'stone');
    const tips = band.filter((b) => near(b.polygon, 0.75) && angles(b.polygon).some((t) => t > 40 && t < 50)).map((b) => b.id);
    expect(tips).toEqual([]);
    const mitred = band.filter((b) => near(b.polygon, 1.0) && angles(b.polygon).some((t) => t > 64 && t < 71));
    const mid = 4.5;
    expect(mitred.some((b) => b.polygon.every((v) => v.x < mid)), 'left hip mitred').toBe(true);
    expect(mitred.some((b) => b.polygon.every((v) => v.x > mid)), 'right hip mitred').toBe(true);
  });
});

// Fred 2026-12-30 (t11_hip_zoom.png, the top-right hip: "can these be filled?"): no bare band beside a chain stone -- every band
// piece reaches to one joint from it. MEASURED 652303bf: a row's piece longer than the stone, past both its faces, went with
// it and lost its far end (T11's right hip, 0.1 in, on one side only: the run's direction; T7's bottom-left, 0.3 in above the
// stone, where its row turns onto the arc). Sampled every 0.01 in: band (inside the outline, outside the wall's) under no piece
// and farther than 1.25 joints from every piece -- a bare patch wider than a joint, more than where joints cross.
describe('no bare band beside a chain stone (9 x 12 Cornice dentil + Long & short at 1.5)', () => {
  const J = 0.034, h = 0.01;
  const tess = (prims) => prims.flatMap((p) => { if (p.type === 'line') return [p.p0];
    const n = Math.max(4, Math.ceil(Math.abs(p.theta2 - p.theta1) * p.r / 0.02)); return Array.from({ length: n }, (_, k) => { const t = p.theta1 + (p.theta2 - p.theta1) * k / n; return { x: p.cx + p.r * Math.cos(t), y: p.cy + p.r * Math.sin(t) }; }); });
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const segD = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0; return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); };
  const bareSqIn = (templateId, [x0, y0, x1, y1]) => {
    const r = layBoard(board('dentil_cornice', { type: 'long_short', size: 1.5 }), { templateId, W: 9, H: 12 });
    const outer = tess(boardPrimitives(templateId, 9, 12)), inner = r.interiorOutline || [];
    const pieces = [...r.frameBricks, ...(r.archBricks || [])].map((b) => b.polygon).filter((P) => { const [a0, a1, b0, b1] = bbox(P); return a1 > x0 - 0.2 && a0 < x1 + 0.2 && b1 > y0 - 0.2 && b0 < y1 + 0.2; });
    let n = 0;
    for (let x = x0 + h / 2; x < x1; x += h) for (let y = y0 + h / 2; y < y1; y += h) {
      if (!inside(outer, x, y) || inside(inner, x, y) || pieces.some((P) => inside(P, x, y))) continue;
      if (pieces.every((P) => P.every((a, k) => segD(x, y, a, P[(k + 1) % P.length]) > 1.25 * J))) n++;
    }
    return n * h * h;
  };
  for (const [templateId, where, box] of [['template_11', 'top-left hip', [1.0, 1.6, 4.2, 4.8]], ['template_11', 'top-right hip', [4.8, 1.6, 8.0, 4.8]],
    ['template_7', 'bottom-left corner', [0.2, 8.6, 2.0, 10.4]], ['template_7', 'bottom-right corner', [7.0, 8.6, 8.8, 10.4]]]) {
    it(`${templateId} ${where}: no bare band wider than a joint`, () => {
      expect(bareSqIn(templateId, box)).toBeLessThan(0.0005);
    });
  }
});
