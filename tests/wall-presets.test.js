/**
 * Wall presets (Fred picked B + C + accent E off the 2026-12-28 sheet), laid through the app's own path (core/state.js
 * DEFAULT.brickSettings -> brickLayInput -> generateBricks; the accent through accentedBrickIndices as the height mask
 * reads it) on 9 x 12 portrait boards:
 *  - C European fan: the board covered with no bare ground wider than a joint (the prototype's pockets, which the 2D
 *    selection outline ringed in blue) and no sliver among the setts (every whole sett at least FAN_MIN of a sett deep
 *    and in area), no two setts overlapping;
 *  - B Banded running bond: a soldier course every 7th course, stretcher courses between;
 *  - E Zigzag band: one stepped zigzag inside a 4-course band, the band's bottom at the declared height option (the
 *    mock's 0.55 by default), and moving when the option is picked.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { scaledSet } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea, polygonIntersection, polygonCentroid } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickLayInput, resolvedSetFor, scaleFor, elementSettings } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { accentedBrickIndices, accentPresetById, accentPresetsForPattern } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { bareGround, GRID_IN } from './bare-ground.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const W = 9, H = 12;
const editor = { _mW: W, _mH: H };
const board = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
const settingsFor = (pattern, L, accent = null) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern, brickLengthIn: L, seed: 1,
  sizeByElement: { wall: L, frame: null, brush: null }, ...(accent ? { accent } : {}) });
const lay = (pattern, L) => generateBricks(brickLayInput(editor, settingsFor(pattern, L), null)).bricks;
const wallSet = (pattern, L) => { const s = elementSettings(settingsFor(pattern, L), 'wall'); return scaledSet(resolvedSetFor(s), scaleFor(s)); };
const box = (p) => { const xs = p.map((q) => q.x), ys = p.map((q) => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
const perimeter = (p) => p.reduce((s, q, i) => s + Math.hypot(p[(i + 1) % p.length].x - q.x, p[(i + 1) % p.length].y - q.y), 0);
const onBoardEdge = (p) => p.some((q) => q.x < 1e-4 || q.x > W - 1e-4 || q.y < 1e-4 || q.y > H - 1e-4);

// a whole sett (not cut by the board's edge) is at least this share of a sett (its 4 x area / perimeter, ~ its depth;
// its area against a square sett) -- a ring sett measures ~1.0, a cut end sett >= ~0.8, the key's halves ~0.9; the
// prototype's slivers were < 0.3
const FAN_MIN = Object.freeze({ depth: 0.6, area: 0.4 });

describe('C European fan: the board covered, no slivers, no overlaps', () => {
  it.each([0.75, 1, 1.25])('9x12 at %s in', (L) => {
    const bricks = lay('european_fan', L);
    const s = wallSet('european_fan', L), J = s.grout.widthIn, w = s.brickLengthIn / 3;
    expect(bricks.length).toBeGreaterThan(200);
    // the ground: nothing bare wider than a joint (bareGround: grid points in no brick and over a joint from every brick)
    const bare = bareGround(board, bricks, J, { W, H });
    expect(bare.largestSqIn, `${L} in: the largest bare patch (sq in)`).toBeLessThanOrEqual(2 * GRID_IN * GRID_IN);
    expect(bare.sqIn, `${L} in: bare ground (sq in)`).toBeLessThanOrEqual(4 * GRID_IN * GRID_IN);
    // the setts: none thin
    const whole = bricks.map((b) => b.polygon).filter((p) => !onBoardEdge(p));
    expect(whole.length).toBeGreaterThan(150);
    // it IS the fan: the app sends the fan layout, and the pieces are setts (near square, a third of a brick), not bricks
    expect(brickLayInput(editor, settingsFor('european_fan', L), null).set.layout).toBe('european_fan');
    const areas = whole.map((p) => Math.abs(signedArea(p)) / (w * w)).sort((a, b) => a - b);
    expect(areas[Math.floor(areas.length / 2)], `${L} in: the median sett, in square setts`).toBeGreaterThan(0.8);
    expect(areas[Math.floor(areas.length / 2)], `${L} in: the median sett, in square setts`).toBeLessThan(1.5);
    const thin = whole.map((p) => ({ depth: (4 * Math.abs(signedArea(p))) / perimeter(p) / w, area: Math.abs(signedArea(p)) / (w * w), at: polygonCentroid(p) }))
      .filter((m) => m.depth < FAN_MIN.depth || m.area < FAN_MIN.area);
    expect(thin.map((m) => `${m.at.x.toFixed(2)},${m.at.y.toFixed(2)} depth ${m.depth.toFixed(2)} area ${m.area.toFixed(2)}`), `${L} in: thin setts`).toEqual([]);
    // no two setts overlap
    const polys = bricks.map((b) => b.polygon), bx = polys.map(box), over = [];
    for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
      const a = bx[i], b = bx[j];
      if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      const o = Math.abs(signedArea(polygonIntersection(polys[i], polys[j])) || 0);
      if (o > 1e-4) over.push(o);
    }
    expect(over, `${L} in: overlapping setts (sq in)`).toEqual([]);
  });
});

/** The courses top -> bottom: [{ top, h, soldier }] from the bricks' boxes (a soldier stands taller than wide). */
function courses(bricks) {
  const rows = new Map();
  for (const b of bricks) {
    const k = box(b.polygon), key = k.y0.toFixed(3);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(k);
  }
  const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return [...rows.entries()].map(([top, ks]) => ({ top: +top, h: med(ks.map((k) => k.y1 - k.y0)), w: med(ks.map((k) => k.x1 - k.x0)) }))
    .sort((a, b) => a.top - b.top).map((c) => ({ ...c, soldier: c.h > c.w }));
}

describe('B Banded running bond: a soldier course every 7th course', () => {
  it.each([0.75, 1])('9x12 at %s in', (L) => {
    const cs = courses(lay('banded_running', L));
    const full = cs.slice(0, -1); // the board's last course left out (a cut course fills the board's leftover)
    expect(full.length).toBeGreaterThan(20);
    const soldiers = full.map((c, i) => (c.soldier ? i : -1)).filter((i) => i >= 0);
    expect(soldiers.length).toBeGreaterThanOrEqual(3);
    // every 7th: the soldiers 7 courses apart, every other course a stretcher course
    for (let k = 1; k < soldiers.length; k++) expect(soldiers[k] - soldiers[k - 1], `${L} in: courses between soldiers`).toBe(7);
    expect(soldiers[0]).toBeLessThan(7);
    full.forEach((c, i) => expect(c.soldier, `${L} in course ${i}`).toBe((i - soldiers[0]) % 7 === 0 && i >= soldiers[0]));
    // the stretcher courses lay as plain running bond does: the same course height as the Stretcher wall
    const plain = courses(lay('stretcher', L))[0];
    expect(full.filter((c) => !c.soldier && Math.abs(c.h - plain.h) > 1e-6).map((c) => `${c.top} ${c.h}`), `${L} in: stretcher courses off the Stretcher wall's height ${plain.h}`).toEqual([]);
  });
});

describe('E Zigzag band: one stepped zigzag in a 4-course band, at the declared height', () => {
  const L = 0.75;
  const bricks = lay('stretcher', L);
  const raisedCourses = (params) => {
    const accent = { preset: 'zigzagBand', levelIn: 0.0625, clicks: [], ...(params ? { params: { zigzagBand: params } } : {}) };
    const k = [...accentedBrickIndices(bricks, accent, { seed: 1 })];
    const cs = courses(bricks);
    const courseOf = (b) => cs.findIndex((c) => Math.abs(c.top - box(b.polygon).y0) < 1e-3);
    const per = new Map();
    for (const i of k) { const c = courseOf(bricks[i]); per.set(c, (per.get(c) || 0) + 1); }
    const list = [...per.keys()].sort((a, b) => a - b);
    const bottomCourse = cs[list[list.length - 1]];
    return { list, per, cs, bottomUp: (H - (bottomCourse.top + bottomCourse.h / 2)) / H, below: cs[list[list.length - 1] + 1] };
  };
  it('is offered on the Stretcher (and the Banded) wall', () => {
    expect(accentPresetsForPattern('stretcher').some((p) => p.id === 'zigzagBand')).toBe(true);
    expect(accentPresetsForPattern('banded_running').some((p) => p.id === 'zigzagBand')).toBe(true);
  });
  it('default: 4 consecutive courses, its bottom course the first whose centre is above 0.55 of the wall', () => {
    const { list, per, bottomUp, below } = raisedCourses(null);
    expect(list.length).toBe(4);
    expect(list[3] - list[0]).toBe(3);
    expect(bottomUp).toBeGreaterThanOrEqual(0.55);
    expect((H - (below.top + below.h / 2)) / H).toBeLessThan(0.55);
    // a triangle wave along the band (amp 3: levels 0 1 2 3 2 1): the middle courses hold twice the turning courses' bricks
    const [top, m1, m2, bottom] = list.map((c) => per.get(c));
    expect(Math.abs(m1 - 2 * top)).toBeLessThanOrEqual(2);
    expect(Math.abs(m2 - 2 * bottom)).toBeLessThanOrEqual(2);
  });
  it('the height option moves the band (Low = 0.15), the band still 4 courses', () => {
    expect(accentPresetById('zigzagBand').options.zoneFrom.options).toContain(0.15);
    const low = raisedCourses({ zoneFrom: 0.15 }), mid = raisedCourses(null);
    expect(low.list.length).toBe(4);
    expect(low.bottomUp).toBeGreaterThanOrEqual(0.15);
    expect(low.bottomUp).toBeLessThan(0.15 + 0.06);
    expect(low.list[0]).toBeGreaterThan(mid.list[0] + 10); // further down the wall (courses count top down)
  });
  it('an undeclared value falls back to the declared default (a saved value never lays off the list)', () => {
    expect(raisedCourses({ zoneFrom: 0.42 }).list).toEqual(raisedCourses(null).list);
  });
});
