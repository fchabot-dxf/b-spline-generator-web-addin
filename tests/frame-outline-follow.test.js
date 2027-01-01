/**
 * The band's outer pieces follow the outline (Fred 2027-01-01, template_19's shoulders: "make it better, consistently
 * predictable"). On a 4.5 x 6.5 board the Single soldier band is deeper than the shoulder's radius, so the neck's voussoirs
 * run on across the shoulder: one's straight side crossed the shoulder arc as a 0.52 in chord, the next one kept only the cap
 * past it (0.002 sq in), fell under the floor at the board clip and dropped (contour-bands.js clipPiecesToBoard) -- the outline
 * stood 0.044 in off the nearest piece where everywhere else it stands half a joint off. The remnant's ground now goes to the
 * piece across its joint (mergeBoardRemnants), so that piece's side is the arc itself.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';

// MEASURED on this board: the outline stands 0.013 - 0.018 in off the nearest piece along every primitive (half the 0.034 in
// joint); the shoulder arcs stood 0.044 in off before the change.
const HALF_JOINT_IN = 0.017, TOLERANCE_IN = 0.005;
const SAMPLES = 60;

const clone = (x) => JSON.parse(JSON.stringify(x));
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const toPolygon = (p, P) => P.reduce((m, a, i) => Math.min(m, segDist(p, a, P[(i + 1) % P.length])), Infinity);
const at = (prim, t) => (prim.type === 'line'
  ? { x: prim.p0.x + (prim.p1.x - prim.p0.x) * t, y: prim.p0.y + (prim.p1.y - prim.p0.y) * t }
  : { x: prim.cx + prim.r * Math.cos(prim.theta1 + (prim.theta2 - prim.theta1) * t), y: prim.cy + prim.r * Math.sin(prim.theta1 + (prim.theta2 - prim.theta1) * t) });

/** Per outline primitive, the farthest the outline stands off the nearest frame piece (in). */
function outlineGaps(templateId, W, H, preset) {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = preset;
  s.frameOffset = { on: true, distance: 0 };
  const pieces = layBoard(s, { templateId, W, H }).frameBricks.map((b) => b.polygon).filter((P) => P.length >= 3);
  return boardPrimitives(templateId, W, H).map((prim) => {
    let worst = 0;
    for (let k = 0; k <= SAMPLES; k++) { const p = at(prim, k / SAMPLES); worst = Math.max(worst, pieces.reduce((m, P) => Math.min(m, toPolygon(p, P)), Infinity)); }
    return worst;
  });
}

describe('the band follows the outline: no strip of bare ground along it', () => {
  it.each(['single_soldier', 'three_band_quoin'])('template_19 4.5 x 6.5, %s: the outline is never more than half a joint off a piece', (preset) => {
    const gaps = outlineGaps('template_19', 4.5, 6.5, preset);
    expect(gaps.length).toBe(12);
    gaps.forEach((g, k) => expect(g, `primitive ${k}`).toBeLessThanOrEqual(HALF_JOINT_IN + TOLERANCE_IN));
    // the two shoulder arcs (primitives 3 and 7), mirror images of each other, stand the same
    expect(gaps[3]).toBeCloseTo(gaps[7], 3);
  });
});
