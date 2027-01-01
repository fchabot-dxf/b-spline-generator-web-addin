/**
 * brick-turned-units (Fred 2026-12-28, the two redraws: "Yes, build them"): the per-brick TOP PROFILE (core/bricks/library.js
 * TOP_PROFILES) -- a 'turned' unit (a plain brick turned 45 degrees: two sloped faces meeting at an arris at Max Height,
 * valleys at the joint floor) and a 'bullnose' one (a half-round top) -- laid by
 *  - the Dogtooth band frame preset: two courses of turned units offset half a unit between stretcher borders, a PLAIN
 *    QUOIN on each corner (Fred's pick, library.js QUOIN_TYPES), the borders still mitred;
 *  - the Bullnose band frame preset: one course of bullnose bricks mitring at the corners like a moulding;
 *  - the Diamond dogtooth panel Wall accent (editor/brick-accents.js ACCENT_PANELS): one course of units per wall course,
 *    stepping out half a unit per course into a diamond, the wall's bricks ending square against it.
 * Real app shapes: the board laid as the app lays it (brickLayInput on core/state.js DEFAULT's brick settings) and carved by
 * the app's height mask with the app's mask options (stamp-mask-manager.js brickMaskOptions).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { TOP_PROFILES, QUOIN_TYPES, BAND_MOTIFS, FRAME_PICKER, TURNED_UNIT_PITCH } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { encodeTopAxis } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { ENGINE_OPTIONS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { ACCENT_PANELS, accentLayInput, accentPresetsForPattern } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import * as tool from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { SMALL_CUT_MIN, SMALL_CUT_RULES, evenSmallEnds } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/small-cuts.js';
import { layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const W = 9, H = 12;
const clone = (o) => JSON.parse(JSON.stringify(o));
const newBoard = (over = {}) => ({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, ...over });
const lay = (s) => layBoard(s, { templateId: null, W, H });
const box = (b) => {
  const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
};
const isRect = (b) => b.polygon.length === 4 && b.polygon.every((p, k) => {
  const q = b.polygon[(k + 1) % 4];
  return Math.abs(p.x - q.x) < 1e-9 || Math.abs(p.y - q.y) < 1e-9;
});

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
/** the laid pieces written as drawBrick writes them (editor-brick-tool.js: the attributes the height mask reads) */
function drawn(r) {
  const root = document.createElement('div');
  [...r.bricks.map((b) => ['wall', b]), ...r.frameBricks.map((b) => ['frame', b])].forEach(([kind, b]) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [tool.BRICK_GEN_ATTR, '1'], ['data-brick', kind], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', String(b.id)], ['data-brick-height-offset', String(b.heightOffset || 0)], ['data-brick-sample', b.sampleId || '']]) poly.setAttribute(a, v);
    if (b.topFlat) poly.setAttribute(tool.BRICK_TOP_FLAT_ATTR, '1');
    if (b.top) { poly.setAttribute(tool.BRICK_TOP_PROFILE_ATTR, b.top.profile); poly.setAttribute(tool.BRICK_TOP_AXIS_ATTR, encodeTopAxis(b.top.axis)); }
    if (b.top && Number.isFinite(b.top.angleDeg)) poly.setAttribute(tool.BRICK_TOP_ANGLE_ATTR, String(b.top.angleDeg));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  roots.push(root);
  return { _sketchLayer: { node: root } };
}
const STEP = 0.011; // the carving grid (in)
async function maskOf(s, r) {
  const nx = Math.round(W / STEP) + 1, nz = Math.round(H / STEP) + 1;
  const m = await rasterizeBrickHeightMask(drawn(r), { id: 'L', depth: tool.brickDepth(s) }, nx, nz, W, H, brickMaskOptions(s));
  // in inches: a stand board's body is over the Height (the pass's depth)
  const D = Math.abs(tool.brickDepth(s));
  const at = (x, y) => m.body[Math.round((1 - y / H) * (nz - 1)) * nx + Math.round((x / W) * (nx - 1))] * D;
  let max = -Infinity;
  for (const v of m.body) if (v > max) max = v;
  return { at, max: max * D };
}

describe('declared data', () => {
  it('two top profiles, one plain quoin type, two band motifs, two picker tiles, one wall panel', () => {
    expect(Object.fromEntries(Object.entries(TOP_PROFILES).map(([k, v]) => [k, v.section]))).toEqual({ turned: 'ridge', bullnose: 'round' });
    expect(QUOIN_TYPES.plain).toEqual({ relief: 'raised', top: null }); // accent-lift-only (Fred 2027-01-01): a corner block is an accent stone
    expect([BAND_MOTIFS.dogtooth.top, BAND_MOTIFS.dogtooth.topAxis, BAND_MOTIFS.bullnose.top, BAND_MOTIFS.bullnose.topAxis]).toEqual(['turned', 'across', 'bullnose', 'along']);
    expect(FRAME_PICKER.filter((e) => ['dogtooth', 'bullnose'].includes(e.id)).map((e) => e.options.map((o) => o.preset))).toEqual([['dogtooth_band'], ['bullnose_band']]);
    expect(accentPresetsForPattern('stretcher').map((p) => p.id)).toContain('dogtoothPanel');
    expect(ACCENT_PANELS.map((p) => [p.id, p.panel, p.params.units, p.params.unitPitch])).toEqual([['dogtoothPanel', 'turned', 8, TURNED_UNIT_PITCH], ['diamondBand', 'turned', 8, TURNED_UNIT_PITCH]]);
  });
});

/** the dogtooth band's top straight run: its two rows of units, left to right */
function dogtoothTopRun(r) {
  const band = r.frameBricks.filter((b) => b.bandIndex === 1);
  const top = band.filter((b) => box(b).cy < 2 && box(b).cx > 1.5 && box(b).cx < W - 1.5);
  const rows = [0, 1].map((k) => top.filter((b) => b.rowIndex === k).sort((p, q) => box(p).x0 - box(q).x0));
  return { band, rows };
}

describe('Dogtooth band', () => {
  // at the preset's best size, 1 in (general-size, Fred 2027-01-01: the board's ONE brick size; a new board's default is 1 1/4 in)
  const s = newBoard({ frameBandPreset: 'dogtooth_band', brickSizeIn: 1 });
  const r = lay(s);
  const J = (() => { const { rows } = dogtoothTopRun(r); return box(rows[0][1]).x0 - box(rows[0][0]).x1; })();

  it('two courses of turned units, raised, the arris across the band; the second course offset half a unit', () => {
    const { rows } = dogtoothTopRun(r);
    for (const row of rows) {
      expect(row.length).toBeGreaterThan(8);
      expect(row.every((b) => b.relief === 'raised' && b.top && b.top.profile === 'turned' && isRect(b))).toBe(true);
    }
    const P = box(rows[0][1]).x0 - box(rows[0][0]).x0; // one unit's pitch
    expect(P).toBeGreaterThan(0.5); expect(P).toBeLessThan(0.7); // TURNED_UNIT_PITCH of a 1 in brick's pitch, fitted to the run
    // the whole units of both rows are one width; row 1's starts sit half a pitch off row 0's
    const w0 = box(rows[0][1]).x1 - box(rows[0][1]).x0;
    for (const b of [...rows[0], ...rows[1].slice(1, -1)]) if (box(b).cx > 2 && box(b).cx < W - 2) expect(box(b).x1 - box(b).x0).toBeCloseTo(w0, 6);
    const frac = (x) => { const t = ((x - box(rows[0][0]).x0) / P) % 1; return t < 0 ? t + 1 : t; };
    for (const b of rows[1].slice(1, -1)) expect(frac(box(b).x0)).toBeCloseTo(0.5, 6);
    for (const b of rows[0]) expect(frac(box(b).x0) < 1e-6 || frac(box(b).x0) > 1 - 1e-6).toBe(true);
    // the arris runs ACROSS the band: perpendicular to the run, through the unit's middle
    const mid = rows[0][3];
    expect(mid.top.axis.kind).toBe('line');
    expect([Math.abs(mid.top.axis.ux), Math.abs(mid.top.axis.uy)]).toEqual([1, 0]);
    expect(mid.top.axis.ax).toBeCloseTo(box(mid).cx, 6);
  });

  it('a plain quoin on each corner: one square block across the band (an accent: accent-lift-only), the units stop one joint off it', () => {
    const { band, rows } = dogtoothTopRun(r);
    const quoins = band.filter((b) => !b.top);
    expect(quoins.length).toBe(4);
    const depth = Math.max(...rows[1].map((b) => box(b).y1)) - Math.min(...rows[0].map((b) => box(b).y0)); // both courses + their joint
    for (const q of quoins) {
      const k = box(q);
      expect(isRect(q)).toBe(true);
      expect(k.x1 - k.x0).toBeCloseTo(k.y1 - k.y0, 6);
      expect(k.x1 - k.x0).toBeCloseTo(depth, 6);
      expect(q.relief).toBe('raised'); // accent-lift-only: a stone stands the Accent lift (was flush)
    }
    const nw = quoins.find((q) => box(q).cx < W / 2 && box(q).cy < H / 2);
    // each course's first unit along the top run (the same course line), next to the NW quoin
    const first = [0, 1].map((k) => band.filter((b) => b.top && b.rowIndex === k && Math.abs(box(b).cy - box(rows[k][0]).cy) < 1e-6 && box(b).x0 > box(nw).x0)
      .sort((p, q) => box(p).x0 - box(q).x0)[0]);
    expect(box(first[0]).x0 - box(nw).x1).toBeCloseTo(J, 6);
    expect(box(first[1]).x0 - box(nw).x1).toBeCloseTo(J, 6);
    // the offset course ends in a half unit against the quoin, its arris on its quoin-side edge
    const half = first[1];
    expect(box(half).x1 - box(half).x0).toBeCloseTo((box(rows[0][1]).x0 - box(rows[0][0]).x0) / 2 - J, 6);
    expect(half.top.axis.ax).toBeCloseTo(box(half).x0, 6);
  });

  it('the stretcher borders still mitre at the corners', () => {
    for (const bi of [0, 2]) {
      const corner = r.frameBricks.filter((b) => b.bandIndex === bi && box(b).cx < 1.5 && box(b).cy < 1.5);
      expect(corner.length, `band ${bi}`).toBeGreaterThan(0);
      const diagonal = corner.some((b) => b.polygon.some((p, k) => {
        const q = b.polygon[(k + 1) % b.polygon.length];
        return Math.abs(p.x - q.x) > 1e-6 && Math.abs(p.y - q.y) > 1e-6;
      }));
      expect(diagonal, `band ${bi}`).toBe(true);
    }
  });

  it('carves a ridge at the Ridge angle (90 = a real turned brick): the arris at Max Height, 45 deg faces, the valleys through the joints (0.011 in grid)', async () => {
    expect(TOP_PROFILES.turned.ridgeAngle).toMatchObject({ default: 90, min: 10, max: 90 });
    const { at, max } = await maskOf(s, r);
    const { rows } = dogtoothTopRun(r);
    const u = box(rows[0][4]), half = (u.x1 - u.x0) / 2;
    const arris = at(u.cx, u.cy);
    // the arris reaches the board's Max Height (accent-lift-only: the corner blocks are accents now -- their flat crowned top,
    // not an arris, is the mask's highest point, so Max Height is read off the board)
    expect(arris).toBeCloseTo(s.reliefIn, 2);
    expect(max).toBeGreaterThanOrEqual(arris);
    const floor = at(u.x1 + J / 2, u.cy); // the joint between two units: the valley runs on through it
    expect(arris - floor).toBeCloseTo(half, 2); // 90 deg: the valley half a unit's width below the arris
    for (const side of [1, -1]) expect((at(u.cx + side * 0.25 * half, u.cy) - at(u.cx + side * 0.75 * half, u.cy)) / (0.5 * half)).toBeCloseTo(1, 1); // 45 deg faces
    // the flush borders sit one step below the arris
    const border = r.frameBricks.find((b) => b.bandIndex === 0 && box(b).cx > 3 && box(b).cy < 1);
    expect(at(box(border).cx, box(border).cy)).toBeLessThan(arris);
  });
});

describe('the Ridge angle is per element: a flatter band, a flatter panel', () => {
  it('a Dogtooth band at 20 deg: faces at 10 deg (frameBandRidgeAngle[1]), the arris still at Max Height', async () => {
    const s = newBoard({ frameBandPreset: 'dogtooth_band', frameBandRidgeAngle: [null, 20] });
    const r = lay(s);
    const { rows } = dogtoothTopRun(r);
    expect(rows[0][4].top.angleDeg).toBe(20);
    const { at } = await maskOf(s, r);
    const u = box(rows[0][4]), half = (u.x1 - u.x0) / 2;
    expect(at(u.cx, u.cy)).toBeCloseTo(s.reliefIn, 2); // (accent-lift-only: Max Height off the board, as above)
    expect((at(u.cx, u.cy) - at(u.cx + half / 2, u.cy)) / (half / 2)).toBeCloseTo(Math.tan((10 * Math.PI) / 180), 1);
  });
  it('a panel at 20 deg (accent.params.dogtoothPanel.ridgeAngle); absent = 90', () => {
    const flat = lay(newBoard({ frameBandPreset: 'none', accent: { preset: 'dogtoothPanel', levelIn: 0.0625, clicks: [], params: { dogtoothPanel: { ridgeAngle: 20 } } } }));
    expect([...new Set(flat.bricks.filter((b) => b.top).map((b) => b.top.angleDeg))]).toEqual([20]);
    const real = lay(newBoard({ frameBandPreset: 'none', accent: { preset: 'dogtoothPanel', levelIn: 0.0625, clicks: [] } }));
    expect([...new Set(real.bricks.filter((b) => b.top).map((b) => b.top.angleDeg))]).toEqual([90]);
  });
});

describe('Bullnose band', () => {
  const s = newBoard({ frameBandPreset: 'bullnose_band' });
  const r = lay(s);
  it('one course of bullnose bricks, the round along the band, mitred at the corners on the same axis', () => {
    const band = r.frameBricks.filter((b) => b.bandIndex === 0);
    expect(band.length).toBeGreaterThan(20);
    expect(band.every((b) => b.relief === 'raised' && b.top && b.top.profile === 'bullnose')).toBe(true);
    const top = band.filter((b) => box(b).cy < 1 && Math.abs(b.top.axis.uy) > 0.999); // the top run's pieces (its round runs along x)
    const ay = top.map((b) => b.top.axis.ay);
    expect(Math.max(...ay) - Math.min(...ay)).toBeLessThan(1e-9); // one round along the whole run, the mitred corner piece's included
    const corner = top.find((b) => box(b).x0 < 0.05); // the NW corner piece, mitred
    expect(corner && !isRect(corner)).toBe(true);
  });
  it('carves a half round: the crown at Max Height, sqrt(3)/2 of the rise half way out (0.011 in grid), equal across the mitre', async () => {
    const { at, max } = await maskOf(s, r);
    const b = r.frameBricks.find((p) => box(p).cx > 3 && box(p).cx < 6 && box(p).cy < 1);
    const k = box(b), half = b.top.axis.a;
    const crown = at(k.cx, b.top.axis.ay);
    expect(crown).toBeCloseTo(max, 2);
    const floor = at(k.cx, k.y1 + 0.017); // the joint along the band's inner edge
    const mid = at(k.cx, b.top.axis.ay + half / 2);
    expect((mid - floor) / (crown - floor)).toBeCloseTo(Math.sqrt(3) / 2, 1);
    // across the NW mitre: the same height either side at the same distance in from the board's edge
    const d = b.top.axis.ay; // the crown line's depth in from the board's top edge
    expect(at(d + 0.05, d)).toBeCloseTo(at(d, d + 0.05), 2);
  });
});

describe('small-cuts.js: the shared small end-cut rule', () => {
  it('a quarter brick, declared once; \'even\' re-cuts an end piece under it and its neighbour into two equal pieces', () => {
    expect(SMALL_CUT_MIN).toBe(0.25);
    expect(SMALL_CUT_RULES.even).toBe(evenSmallEnds);
    const J = 0.05, run = [{ a: 0, b: 1, id: 'x' }, { a: 1.05, b: 2.05, id: 'y' }, { a: 2.1, b: 2.3, id: 'z' }];
    const out = evenSmallEnds(run, 1, J, { ends: 'end' });
    expect(out[0]).toBe(run[0]);
    expect(out[1].id).toBe('y'); expect(out[2].id).toBe('z');
    expect(out[1].a).toBeCloseTo(1.05, 9); expect(out[2].b).toBeCloseTo(2.3, 9);
    expect(out[1].b - out[1].a).toBeCloseTo(out[2].b - out[2].a, 9);
    expect(out[2].a - out[1].b).toBeCloseTo(J, 9);
    expect(evenSmallEnds(run, 1, J, { ends: 'start' })).toEqual(run); // the start piece is whole: as it was
    expect(evenSmallEnds([{ a: 0, b: 0.1 }], 1, J)).toEqual([{ a: 0, b: 0.1 }]); // a lone piece has no neighbour
  });
});

describe('Diamond dogtooth panel', () => {
  it('lays only while the engine lists accentPanel', () => {
    expect(accentLayInput({ preset: 'dogtoothPanel' }, ENGINE_OPTIONS).accentPanel).toEqual({ profile: 'turned', units: 8, unitPitch: TURNED_UNIT_PITCH, x: 0.5, y: 0.5, smallCuts: 'even' });
    expect(accentLayInput({ preset: 'dogtoothPanel' }, ENGINE_OPTIONS.filter((o) => o !== 'accentPanel'))).toEqual({});
  });
  const s = newBoard({ frameBandPreset: 'none', accent: { preset: 'dogtoothPanel', levelIn: 0.0625, clicks: [] } });
  const r = lay(s);
  const units = r.bricks.filter((b) => b.top);
  const courses = [...new Set(units.map((b) => box(b).cy.toFixed(4)))].map(Number).sort((a, b) => a - b);
  it('8 units across the widest course, one fewer per course above and below: 15 courses, a diamond', () => {
    expect(courses.length).toBe(15);
    const n = courses.map((cy) => units.filter((b) => Math.abs(box(b).cy - cy) < 1e-4).length);
    expect(n).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(units.every((b) => b.relief === 'raised' && b.top.profile === 'turned' && isRect(b))).toBe(true);
  });
  it('each course steps out half a unit; a unit is 0.6 of a wall brick\'s pitch; the wall\'s bricks end square one joint off', () => {
    const wall = r.bricks.filter((b) => !b.top);
    const L = Math.max(...wall.map((b) => box(b).x1 - box(b).x0)); // a whole wall brick
    const rowOf = (cy) => units.filter((b) => Math.abs(box(b).cy - cy) < 1e-4).sort((p, q) => box(p).x0 - box(q).x0);
    const P = box(rowOf(courses[7])[1]).x0 - box(rowOf(courses[7])[0]).x0;
    const J = P - (box(rowOf(courses[7])[0]).x1 - box(rowOf(courses[7])[0]).x0);
    expect(P).toBeCloseTo(TURNED_UNIT_PITCH * (L + J), 6);
    for (let c = 1; c < courses.length; c++) expect(Math.abs(box(rowOf(courses[c])[0]).x0 - box(rowOf(courses[c - 1])[0]).x0)).toBeCloseTo(P / 2, 6);
    for (const cy of courses) {
      const row = rowOf(cy), left = box(row[0]).x0, right = box(row[row.length - 1]).x1;
      const course = wall.filter((b) => Math.abs(box(b).cy - cy) < 1e-4);
      const lw = course.filter((b) => box(b).x1 <= left).sort((p, q) => box(q).x1 - box(p).x1)[0];
      const rw = course.filter((b) => box(b).x0 >= right).sort((p, q) => box(p).x0 - box(q).x0)[0];
      expect(left - box(lw).x1).toBeCloseTo(J, 6);
      expect(box(rw).x0 - right).toBeCloseTo(J, 6);
      expect(isRect(lw) && isRect(rw)).toBe(true);
      expect(course.some((b) => box(b).x1 > left + 1e-6 && box(b).x0 < right - 1e-6)).toBe(false); // nothing laid across the panel
    }
  });
  it('small cuts at the steps (Fred: option C): no wall piece beside the panel under 1/4 brick, the evened pair equal', () => {
    const wall = r.bricks.filter((b) => !b.top);
    const L = Math.max(...wall.map((b) => box(b).x1 - box(b).x0));
    // the same panel with its small-cut flag off: the pieces as the step cuts them (smallCuts names the rule, SMALL_CUT_RULES)
    const raw = lay(newBoard({ frameBandPreset: 'none', accent: { preset: 'dogtoothPanel', levelIn: 0.0625, clicks: [], params: { dogtoothPanel: { smallCuts: null } } } }));
    const besides = (res, cy) => {
      const row = res.bricks.filter((b) => b.top && Math.abs(box(b).cy - cy) < 1e-4).map(box);
      const left = Math.min(...row.map((k) => k.x0)), right = Math.max(...row.map((k) => k.x1));
      const course = res.bricks.filter((b) => !b.top && Math.abs(box(b).cy - cy) < 1e-4).map(box);
      return { l: course.filter((k) => k.x1 <= left).sort((p, q) => q.x1 - p.x1).slice(0, 2), r: course.filter((k) => k.x0 >= right).sort((p, q) => p.x0 - q.x0).slice(0, 2) };
    };
    let evened = 0;
    for (const cy of courses) {
      const got = besides(r, cy), was = besides(raw, cy);
      for (const side of ['l', 'r']) {
        const [g0, g1] = got[side], [w0, w1] = was[side];
        expect(g0.x1 - g0.x0, `${cy} ${side}`).toBeGreaterThanOrEqual(L / 4 - 1e-9);
        if (w0.x1 - w0.x0 < L / 4) { // the step cut a sliver: it and its neighbour are now two equal pieces over the same span
          evened++;
          expect(g0.x1 - g0.x0, `${cy} ${side}`).toBeCloseTo(g1.x1 - g1.x0, 6);
          expect(Math.max(g0.x1, g1.x1) - Math.min(g0.x0, g1.x0)).toBeCloseTo(Math.max(w0.x1, w1.x1) - Math.min(w0.x0, w1.x0), 6);
        } else {
          expect([g0, g1]).toEqual([w0, w1]); // a piece at or over a quarter brick stays as cut
        }
      }
    }
    expect(evened).toBeGreaterThan(0);
  });
  it('carves the units\' arrises at Max Height, the wall one step down', async () => {
    const { at, max } = await maskOf(s, r);
    const u = box(units[0]);
    expect(at(u.cx, u.cy)).toBeCloseTo(max, 2);
    const wall = r.bricks.find((b) => !b.top && box(b).cx < 1.5 && box(b).cy < 1.5);
    expect(at(box(wall).cx, box(wall).cy)).toBeLessThan(max - 0.01);
  });
});
