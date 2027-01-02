/**
 * Fred 2027-01-01 (the seam rule): no laid piece spans a change of course direction. Beside a corner stone the joint
 * between a curved course and the straight one is ONE straight line carrying on a face of the stone, and the lay picks
 * which -- level (the stone's edge toward the curve) or upright (the stone's side) -- with no setting
 * (core/bricks/contour-bands.js COURSE_SEAM_RULES). Before, the two runs of the row met on a slanted mitre: the curve's end
 * pieces bent down beside the stone and the soldiers under them were cut at a slant (MEASURED template_18 4.5 x 6.5,
 * three bands with corner stones at 0.5 in, both bottom corners).
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { scaledSet } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { COURSE_SEAM_RULES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { FAN_MIN_TIP_OF_HEIGHT } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/fan-centre.js';
import { elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { layBoard } from './brick-legacy-board-helpers.js';

const EPS = 1e-3;
const STONE_MIN_SQIN = 1; // a corner stone at 0.5 in is 1.1 in square: nothing else in these frames is this big
const clone = (x) => JSON.parse(JSON.stringify(x));
const areaOf = (P) => Math.abs(signedArea(P));
const box = (P) => ({ x0: Math.min(...P.map((p) => p.x)), y0: Math.min(...P.map((p) => p.y)), x1: Math.max(...P.map((p) => p.x)), y1: Math.max(...P.map((p) => p.y)) });
function lay(tpl) {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = 'three_band_quoin';
  s.brickSizeIn = 0.5; // the board's one Brick size (general-size)
  s.frameOffset = { on: true, distance: 0 };
  const fs = elementSettings(s, 'frame'), set = scaledSet(resolvedSetFor(fs), scaleFor(fs));
  const r = layBoard(s, { templateId: tpl, W: 4.5, H: 6.5 });
  const pieces = r.frameBricks.map((b) => ({ b, box: box(b.polygon), area: areaOf(b.polygon) }));
  return { set, J: set.grout.widthIn, minFace: FAN_MIN_TIP_OF_HEIGHT * set.brickHeightIn, stones: pieces.filter((p) => p.area > STONE_MIN_SQIN), rest: pieces.filter((p) => p.area <= STONE_MIN_SQIN) };
}

describe('seam rule: declared once', () => {
  it('the lay tries level, then upright; no piece over the 1.2 x ceiling', () => {
    expect([...COURSE_SEAM_RULES.order]).toEqual(['level', 'upright']);
    expect(COURSE_SEAM_RULES.ceiling).toBe(1.2);
  });
});

describe.each([['case 4: template 18', 'template_18'], ['template 19', 'template_19']])('seam rule, level joint: %s, three bands with corner stones at 0.5 in', (_title, tpl) => {
  const L = lay(tpl);
  // the two bottom corner stones, and the soldiers' span beside each (three soldiers of the row under the ring)
  const bottom = L.stones.filter((s) => s.box.y1 > 6).sort((a, b) => a.box.x0 - b.box.x0);
  const sides = bottom.map((s, k) => {
    const top = s.box.y0, x0 = k === 0 ? s.box.x1 : s.box.x0 - 0.5, x1 = k === 0 ? s.box.x1 + 0.5 : s.box.x0;
    const near = L.rest.filter((p) => p.box.x0 > x0 - EPS && p.box.x1 < x1 + EPS && p.box.y1 > top - 0.4 && p.box.y0 < top + 0.4);
    const over = L.rest.filter((p) => p.box.x1 > x0 + EPS && p.box.x0 < x1 - EPS && p.box.y1 > top - 0.4 && p.box.y0 < top + 0.4); // ... and all that reach over that span
    return { top, near, over };
  });
  it('lays a stone at each bottom corner', () => expect(bottom.length).toBe(2));
  it('no piece beside the stone crosses the line carrying on the stone\'s top edge', () => {
    for (const { top, over } of sides) {
      const crossing = over.filter((p) => p.box.y1 > top + EPS && p.box.y0 < top - L.J - EPS);
      expect(crossing.map((p) => p.b.id)).toEqual([]);
    }
  });
  it('the soldiers under the joint rise square to it: four corners, none cut shorter than the rest', () => {
    for (const { top, near } of sides) {
      const soldiers = near.filter((p) => p.box.y0 > top - L.J - EPS && p.box.y0 < top + 0.2);
      expect(soldiers.length).toBe(3);
      for (const p of soldiers) {
        expect(p.box.y0).toBeCloseTo(top, 4);
        expect(p.area).toBeCloseTo((p.box.x1 - p.box.x0) * (p.box.y1 - p.box.y0), 5);
      }
    }
  });
  it('the ring\'s pieces stop on the joint, a joint width off the soldiers, each with room for the smallest face', () => {
    for (const { top, over } of sides) {
      const above = over.filter((p) => p.box.y0 < top - L.J - EPS);
      for (const p of above) expect(p.box.y1).toBeLessThan(top - L.J + 1e-4);
      const ring = above.filter((p) => Math.abs(p.box.y1 - (top - L.J)) < 1e-4);
      expect(ring.length).toBeGreaterThanOrEqual(2);
      for (const p of ring) expect(Math.min(p.box.x1 - p.box.x0, p.box.y1 - p.box.y0)).toBeGreaterThan(L.minFace);
    }
  });
  it('the two corners are laid mirrored', () => {
    const key = (p, flip) => [flip ? 4.5 - p.box.x1 : p.box.x0, p.box.y0, flip ? 4.5 - p.box.x0 : p.box.x1, p.box.y1].map((v) => v.toFixed(3)).join(' ');
    expect(sides[1].near.map((p) => key(p, true)).sort()).toEqual(sides[0].near.map((p) => key(p, false)).sort());
  });
});

describe('seam rule, upright joint: template 8, three bands with corner stones at 0.5 in', () => {
  it('the ring piece that ran down past the top-right stone\'s lower corner is cut by a joint carrying on the stone\'s face', () => {
    const L = lay('template_8');
    const stone = L.stones.filter((s) => s.box.y0 < 1 && s.box.x1 > 4)[0];
    expect(stone).toBeTruthy();
    const face = stone.box.y1; // the stone's face toward the straight side below it
    const near = L.rest.filter((p) => p.box.x1 > stone.box.x0 - 0.4 && p.box.x0 < stone.box.x0 + EPS && p.box.y0 < face + 0.4 && p.box.y1 > face - 0.4);
    const crossing = near.filter((p) => p.box.y0 < face - EPS && p.box.y1 > face + L.J + EPS && p.box.x1 > stone.box.x0 - L.J - EPS);
    expect(crossing.map((p) => p.b.id)).toEqual([]);
    expect(near.filter((p) => p.b.courseSeam === 'upright').length).toBe(2);
  });
});

/**
 * The same rule with NO corner stone (Fred 2027-01-01: "these need to average their cut so the top one isn't snipping parts
 * of others", "it can also be a straight line"). template_18 / template_19 at 4.5 x 6.5, one soldier course at the board's
 * own 1.25 in: the sides below the shoulders are shorter than the soldiers are tall, so the shoulder arcs come down onto the
 * bottom soldiers. Before, the medial line cut each soldier at its own slant (tops 0.87 - 1.18 in up); now the joint is ONE
 * level line (core/bricks/contour-bands.js SHORT_SIDE_SEAM_RULES).
 */
describe.each([['template 18', 'template_18'], ['template 19', 'template_19']])('seam rule, level joint with no corner stone: %s, one soldier course at 1.25 in', (_title, tpl) => {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = 'single_soldier';
  const fs = elementSettings(s, 'frame'), J = scaledSet(resolvedSetFor(fs), scaleFor(fs)).grout.widthIn;
  const pieces = layBoard(s, { templateId: tpl, W: 4.5, H: 6.5 }).frameBricks.map((b) => ({ b, box: box(b.polygon), area: areaOf(b.polygon) }));
  const floor = Math.max(...pieces.map((p) => p.box.y1));
  const soldiers = pieces.filter((p) => p.box.y1 > floor - EPS), rest = pieces.filter((p) => p.box.y1 <= floor - EPS);
  const top = Math.min(...soldiers.map((p) => p.box.y0));
  it('the bottom soldiers all end square on one level line', () => {
    expect(soldiers.length).toBe(11);
    for (const p of soldiers) {
      expect(p.box.y0).toBeCloseTo(top, 4);
      // square: the two end soldiers rise 0.07 - 0.10 in past the short side's end, so the shoulder's arc takes a hair off their outer top corner (MEASURED 0.00005 and 0.00017 sq in); a slanted top took 0.03 or more
      expect(Math.abs(p.area - (p.box.x1 - p.box.x0) * (p.box.y1 - p.box.y0))).toBeLessThan(5e-4);
    }
  });
  it('every other piece stops a joint above that line, and each soldier has one sitting on it', () => {
    for (const p of rest) expect(p.box.y1).toBeLessThan(top - J + 1e-4);
    for (const q of soldiers) {
      const on = rest.filter((p) => Math.abs(p.box.y1 - (top - J)) < 1e-4 && p.box.x1 > q.box.x0 + EPS && p.box.x0 < q.box.x1 - EPS);
      expect(on.length).toBeGreaterThan(0);
    }
  });
});
