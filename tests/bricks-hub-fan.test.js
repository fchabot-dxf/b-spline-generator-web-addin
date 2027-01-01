/**
 * Fred 2027-01-01 (the fan options sheet, option A "hub piece"): a frame corner's fan is even wedges by angle, stopped
 * square where their inner end is the smallest face a brick may have (a third of the brick height), round ONE hub piece
 * (core/bricks/hub-fan.js). Before, every slice ran to the corner's centre point: a needle (MEASURED 2027-01-01, 22
 * templates x 5 presets x 2 boards: 1523 of 1670 fan pieces had a corner under 45 degrees).
 *  - no fan piece ends in a point toward its fan's centre (its corners at that end are 45 degrees or more);
 *  - no fan piece is over 1.2 x a brick, the hub included -- a hub over it is laid as another ring of wedges round a
 *    smaller hub (the narrow shapes, where the band fills the whole shape);
 *  - a symmetric outline lays mirrored fans (tests/frame-mirror-symmetric.test.js holds the whole frame to it).
 * A fan beside a corner stone, and one too thin for a ring of wedges (the Greek key's rows), keep the slices to the centre.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { scaledSet, BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { HUB_FAN, hubFan } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/hub-fan.js';
import { FAN_MIN_TIP_OF_HEIGHT, fanGroups } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/fan-centre.js';
import { CLOSER_MAX_FRACTION } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/piece-plan.js';
import { elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { layBoard } from './brick-legacy-board-helpers.js';

const MIN_TIP_DEG = 45; // Fred: "no fan tip under about 45 degrees"
const EDGE_MIN_IN = 0.02; // an edge shorter than this is no side of a corner (a cut's own crumb)
const END_SHARE = 0.25; // a piece's end toward the centre: its corners within this share of its own reach from the centre
// [title, template, W, H, preset, frame size (null = the board's own), the fans it lays]
const BOARDS = [
  ['case 4: template 18, three bands with corner stones at 0.5 in', 'template_18', 4.5, 6.5, 'three_band_quoin', 0.5, 2],
  // was the Greek key mosaic, which this board narrowed to ONE deep course of bricks (fans with hubs); it now keeps its tile rows
  // (contour-bands.js NARROW_RULES) and turns its corners as the 9 x 12 mosaic does -- the single soldier is the course here
  ['template 3, single soldier (the band fills the shape)', 'template_3', 4.5, 6.5, 'single_soldier', null, 4],
  ['template 19, single soldier (the band fills the shape)', 'template_19', 4.5, 6.5, 'single_soldier', null, 1],
  ['template 22, single soldier (the band fills the shape)', 'template_22', 4.5, 6.5, 'single_soldier', null, 1],
  ['template 1, 9 x 12, single soldier', 'template_1', 9, 12, 'single_soldier', null, 4],
  ['template 5, 9 x 12, three bands', 'template_5', 9, 12, 'three_band', null, 4],
  ['template 18, 9 x 12, three bands with corner stones', 'template_18', 9, 12, 'three_band_quoin', null, 2],
];
const clone = (x) => JSON.parse(JSON.stringify(x));
const areaOf = (P) => (P && P.length >= 3 ? Math.abs(signedArea(P)) : 0);
function lay(tpl, W, H, preset, size) {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = preset;
  s.brickSizeIn = size; // the board's one Brick size (general-size); null = its default
  s.frameOffset = { on: true, distance: 0 };
  const fs = elementSettings(s, 'frame'), set = scaledSet(resolvedSetFor(fs), scaleFor(fs));
  return { r: layBoard(s, { templateId: tpl, W, H }), set };
}
/** The sharpest corner of a fan piece at its end toward the fan's centre (degrees). The hub's own corner AT the centre is
 *  the corner the two runs make there, not a tip of the fan's making: not read. */
function tipTowardCentre(b) {
  const P = b.polygon, c = b.fanApex, n = P.length, rs = P.map((p) => Math.hypot(p.x - c.x, p.y - c.y)), r0 = Math.min(...rs), r1 = Math.max(...rs);
  let sharpest = 180;
  for (let i = 0; i < n; i++) {
    if (rs[i] > r0 + END_SHARE * (r1 - r0) || (b.fanHub && rs[i] < 0.12)) continue;
    const p = P[i], a = P[(i + n - 1) % n], q = P[(i + 1) % n], ux = a.x - p.x, uy = a.y - p.y, vx = q.x - p.x, vy = q.y - p.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < EDGE_MIN_IN || lv < EDGE_MIN_IN) continue;
    sharpest = Math.min(sharpest, (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) * 180) / Math.PI);
  }
  return sharpest;
}

describe('hub fan: declared once', () => {
  it('the ceiling is the 1.2 x piece ceiling; a wedge ends at the smallest face (a third of the brick height)', () => {
    expect(HUB_FAN.ceiling).toBe(CLOSER_MAX_FRACTION);
    expect(FAN_MIN_TIP_OF_HEIGHT).toBeCloseTo(1 / 3, 12);
  });
  it('a quarter-circle ground: even wedges by angle, square inner ends at the smallest face, one hub', () => {
    const c = { x: 0, y: 0 }, R = 1.25, rim = Array.from({ length: 31 }, (_, k) => ({ x: R * Math.cos((k / 30) * Math.PI / 2), y: R * Math.sin((k / 30) * Math.PI / 2) }));
    const J = 0.034, minFace = 0.111, rule = { minFace, joint: J, pitch: 0.333, nominalArea: 0.333 * 1.25 };
    const fan = hubFan([...rim, c], c, 0, Math.PI / 2, [{ p: rim[0], t: c }, { p: rim[30], t: c }], 5, rule);
    expect(fan.polygons.length).toBe(6);
    expect(fan.hubIndex).toBe(5);
    const wedges = fan.polygons.slice(0, 5), nearest = wedges.map((P) => Math.min(...P.map((p) => Math.hypot(p.x, p.y))));
    // one radius for every wedge's inner end, and that end the smallest face wide
    expect(Math.max(...nearest) - Math.min(...nearest)).toBeLessThan(0.01);
    for (const P of wedges) {
      const end = P.filter((p) => Math.hypot(p.x, p.y) < nearest[0] + 0.01);
      expect(end.length).toBe(2);
      expect(Math.hypot(end[0].x - end[1].x, end[0].y - end[1].y)).toBeGreaterThan(minFace * 0.95);
      expect(Math.hypot(end[0].x - end[1].x, end[0].y - end[1].y)).toBeLessThan(minFace * 1.25);
    }
    // the hub: at the centre, a joint inside the wedges' ends; the wedges between the two end ones are equal (an end wedge
    // is even with them at the hub, and a little wider at the rim: the run's end line is a joint off all the way out)
    expect(Math.max(...fan.polygons[5].map((p) => Math.hypot(p.x, p.y)))).toBeLessThan(nearest[0] - J * 0.9);
    const areas = wedges.slice(1, 4).map(areaOf);
    expect(Math.max(...areas) - Math.min(...areas)).toBeLessThan(0.01 * areas[0]);
    expect(areaOf(wedges[0])).toBeCloseTo(areaOf(wedges[4]), 6);
  });
});

describe.each(BOARDS)('hub fan: %s', (_title, tpl, W, H, preset, size, fans) => {
  const { r, set } = lay(tpl, W, H, preset, size), brick = set.brickLengthIn * set.brickHeightIn;
  const pieces = r.frameBricks.filter((b) => b.fan && b.fanApex && areaOf(b.polygon) > 1e-4);
  it('lays its fans with a hub piece each', () => {
    const groups = fanGroups(r.frameBricks);
    expect(groups.length).toBeGreaterThanOrEqual(fans);
    expect(pieces.filter((b) => b.fanHub).length).toBeGreaterThanOrEqual(fans);
    for (const g of groups) expect(g.slices.filter((i) => r.frameBricks[i].fanHub).length).toBeLessThanOrEqual(1);
  });
  it('no fan piece ends in a point toward its centre (45 degrees or more)', () => {
    const sharp = pieces.map((b) => [b.id, Math.round(tipTowardCentre(b))]).filter(([, deg]) => deg < MIN_TIP_DEG);
    expect(sharp).toEqual([]);
  });
  it('no fan piece is over 1.2 x a brick, the hub included', () => {
    const over = pieces.map((b) => [b.id, +(areaOf(b.polygon) / brick).toFixed(2)]).filter(([, x]) => x > HUB_FAN.ceiling);
    expect(over).toEqual([]);
  });
});
