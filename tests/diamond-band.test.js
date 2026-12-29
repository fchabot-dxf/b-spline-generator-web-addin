/**
 * diamond-band (owner 2026-12-28: "Add bands of diamonds as a setting in any wall that can use horizontal bands"; Fred's
 * drawing: two full-width bands, one above and one below the diamond panel, each two courses tall): the Diamond band Wall
 * accent (editor/brick-accents.js ACCENT_PANELS 'diamondBand' -> generateBricks accentPanel, layouts/bond.js
 * applyAccentBands), its declared options (Bands 1 / 2 / 3, Centre panel Off / Diamond) and the Ridge angle, kept per
 * preset in accent.params[presetId]. Laid through the app's own path on a new board, 9 x 12, no frame.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => (x, y) => Math.sin(x * 37.1) * Math.cos(y * 41.3)),
}));

import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { TURNED_UNIT_PITCH } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { encodeTopAxis } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { ENGINE_OPTIONS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { SMALL_CUT_MIN } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/small-cuts.js';
import { ACCENT_PANELS, accentLayInput, accentPresetsForPattern } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import * as tool from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const W = 9, H = 12;
const clone = (o) => JSON.parse(JSON.stringify(o));
const newBoard = (over = {}) => ({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: 'none', ...over });
const band = (params, pattern = 'stretcher') => newBoard({ pattern, accent: { preset: 'diamondBand', levelIn: 0.0625, clicks: [], ...(params ? { params: { diamondBand: params } } : {}) } });
const lay = (s) => layBoard(s, { templateId: null, W, H });
const box = (b) => {
  const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
};
const key = (y) => y.toFixed(4);
/** the laid wall: its x extent, its courses (cy -> pieces, left to right), and which courses are all turned units */
function wallOf(r) {
  const all = r.bricks.map((b) => ({ b, k: box(b) }));
  const minX = Math.min(...all.map((p) => p.k.x0)), maxX = Math.max(...all.map((p) => p.k.x1));
  const courses = new Map();
  for (const p of all) { const c = key(p.k.cy); if (!courses.has(c)) courses.set(c, []); courses.get(c).push(p); }
  const rows = [...courses.entries()].map(([cy, ps]) => ({ cy: Number(cy), ps: ps.sort((p, q) => p.k.x0 - q.k.x0) })).sort((a, b) => a.cy - b.cy);
  rows.forEach((row, i) => { row.i = i; row.units = row.ps.every((p) => p.b.top); row.some = row.ps.some((p) => p.b.top); });
  return { minX, maxX, rows };
}
/** consecutive unit courses grouped into bands */
const bandsOf = (rows) => {
  const out = [];
  for (const row of rows) if (row.units) (out.length && out[out.length - 1].at(-1).i === row.i - 1 ? out[out.length - 1].push(row) : out.push([row]));
  return out;
};
const plain = wallOf(lay(newBoard()));

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
function drawn(r) {
  const root = document.createElement('div');
  r.bricks.forEach((b) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [tool.BRICK_GEN_ATTR, '1'], ['data-brick', 'wall'], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', String(b.id)], ['data-brick-height-offset', String(b.heightOffset || 0)], ['data-brick-sample', b.sampleId || '']]) poly.setAttribute(a, v);
    if (b.top) { poly.setAttribute(tool.BRICK_TOP_PROFILE_ATTR, b.top.profile); poly.setAttribute(tool.BRICK_TOP_AXIS_ATTR, encodeTopAxis(b.top.axis)); }
    if (b.top && Number.isFinite(b.top.angleDeg)) poly.setAttribute(tool.BRICK_TOP_ANGLE_ATTR, String(b.top.angleDeg));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  roots.push(root);
  return { _sketchLayer: { node: root } };
}

describe('declared on the preset, offered where the wall takes a horizontal band', () => {
  it('a turned panel preset in shape bands, with Bands (1 / 2 / 3, default 2) and Centre panel (Off / Diamond, default Off)', () => {
    const p = ACCENT_PANELS.find((q) => q.id === 'diamondBand');
    expect(p).toBeTruthy();
    expect([p.panel, p.shape, p.params.unitPitch, p.params.smallCuts]).toEqual(['turned', 'bands', TURNED_UNIT_PITCH, 'even']);
    expect([p.options.count.options, p.options.count.default]).toEqual([[1, 2, 3], 2]);
    expect([p.options.centrePanel.options, p.options.centrePanel.labels, p.options.centrePanel.default]).toEqual([['off', 'diamond'], ['Off', 'Diamond'], 'off']);
  });
  it('on every course-laid wall with a horizontal band accent; not on the others', () => {
    for (const pat of ['stretcher', 'banded_running', 'stack', 'soldier', 'header', 'flemish', 'english']) expect(accentPresetsForPattern(pat).map((q) => q.id), pat).toContain('diamondBand');
    for (const pat of ['herringbone', 'basketweave', 'stacked_horizontal', 'square_grid', 'fieldstone', 'european_fan', 'monk']) expect(accentPresetsForPattern(pat).map((q) => q.id), pat).not.toContain('diamondBand');
  });
  it('the lay input: the options\' picks and the Ridge angle from accent.params.diamondBand, the defaults when absent', () => {
    expect(accentLayInput({ preset: 'diamondBand' }, ENGINE_OPTIONS).accentPanel).toEqual({ profile: 'turned', shape: 'bands', units: 8, unitPitch: TURNED_UNIT_PITCH, x: 0.5, y: 0.5, smallCuts: 'even', count: 2, centrePanel: 'off' });
    const a = { preset: 'diamondBand', params: { diamondBand: { count: 3, centrePanel: 'diamond', ridgeAngle: 30 }, dogtoothPanel: { ridgeAngle: 10 } } };
    expect(accentLayInput(a, ENGINE_OPTIONS).accentPanel).toMatchObject({ count: 3, centrePanel: 'diamond', ridgeAngle: 30 });
    expect(accentLayInput({ preset: 'diamondBand', params: { diamondBand: { count: 7 } } }, ENGINE_OPTIONS).accentPanel.count).toBe(2); // not declared: the default
    // keyed per preset: the panel's own Ridge angle stays its own
    expect(accentLayInput({ preset: 'dogtoothPanel', params: { diamondBand: { ridgeAngle: 30 } } }, ENGINE_OPTIONS).accentPanel.ridgeAngle).toBeUndefined();
  });
});

describe('two Diamond bands (the default)', () => {
  const r = lay(band());
  const w = wallOf(r);
  const bands = bandsOf(w.rows);
  const units = r.bricks.filter((b) => b.top);
  const P = TURNED_UNIT_PITCH * (Math.max(...plain.rows[0].ps.map((p) => p.k.x1 - p.k.x0)) + (plain.rows[0].ps[1].k.x0 - plain.rows[0].ps[0].k.x1));
  const joint = plain.rows[0].ps[1].k.x0 - plain.rows[0].ps[0].k.x1;
  it('two bands of two whole courses each, every piece a raised turned unit, nothing else turned', () => {
    expect(bands.map((b) => b.length)).toEqual([2, 2]);
    expect(w.rows.filter((row) => row.some && !row.units)).toEqual([]);
    expect(units.every((b) => b.relief === 'raised' && b.top.profile === 'turned' && b.top.angleDeg === 90)).toBe(true);
    const h = (row) => row.ps[0].k.y1 - row.ps[0].k.y0;
    for (const row of bands.flat()) expect(h(row)).toBeCloseTo(h(plain.rows[0]), 6);
  });
  it('wall edge to wall edge, one joint between units, the pitch 0.6 of a brick\'s; the upper course offset half a unit', () => {
    expect(bands.length).toBe(2);
    for (const row of bands.flat()) {
      expect(row.ps[0].k.x0).toBeLessThanOrEqual(w.minX + joint + 1e-9);
      expect(row.ps.at(-1).k.x1).toBeGreaterThanOrEqual(w.maxX - joint - 1e-9);
      for (let k = 1; k < row.ps.length; k++) expect(row.ps[k].k.x0 - row.ps[k - 1].k.x1).toBeCloseTo(joint, 6);
      const mid = row.ps.slice(2, -2); // whole units, away from the evened ends
      for (let k = 1; k < mid.length; k++) expect(mid[k].k.x0 - mid[k - 1].k.x0).toBeCloseTo(P, 6);
    }
    for (const [lo, hi] of bands) {
      const edge = (row) => row.ps[3].k.x0 - joint / 2;
      const d = ((edge(hi) - edge(lo)) % P + P) % P;
      expect(d).toBeCloseTo(P / 2, 6);
    }
  });
  it('the ends follow the small-cut rule: no end piece under a quarter unit; an evened pair is two equal pieces', () => {
    let evened = 0;
    // boards 7 to 9 in wide: the band's ends land anywhere on its unit grid (at 9 in they need no evening)
    for (let wIn = 7; wIn <= 9 + 1e-9; wIn += 0.1) for (const got of bandsOf(wallOf(layBoard(band(), { templateId: null, W: wIn, H })).rows).flat()) {
      const was = bandsOf(wallOf(layBoard(band({ smallCuts: null }), { templateId: null, W: wIn, H })).rows).flat().find((row) => key(row.cy) === key(got.cy));
      for (const [g, v] of [[got.ps.slice(0, 2), was.ps.slice(0, 2)], [got.ps.slice(-2).reverse(), was.ps.slice(-2).reverse()]]) {
        expect(g[0].k.x1 - g[0].k.x0).toBeGreaterThanOrEqual(SMALL_CUT_MIN * (P - joint) - 1e-9);
        if (v[0].k.x1 - v[0].k.x0 < SMALL_CUT_MIN * (P - joint)) {
          evened++;
          expect(g[0].k.x1 - g[0].k.x0).toBeCloseTo(g[1].k.x1 - g[1].k.x0, 6);
          expect(Math.max(g[0].k.x1, g[1].k.x1) - Math.min(g[0].k.x0, g[1].k.x0)).toBeCloseTo(Math.max(v[0].k.x1, v[1].k.x1) - Math.min(v[0].k.x0, v[1].k.x0), 6);
        } else {
          expect([g[0].k, g[1].k]).toEqual([v[0].k, v[1].k]); // an end at or over a quarter unit stays as cut
        }
      }
      // each piece's arris through its own middle
      for (const p of got.ps) expect(p.b.top.axis.ax).toBeCloseTo(p.k.cx, 9);
    }
    expect(evened).toBeGreaterThan(0);
  });
  it('the wall above and below is laid as without the band, ending square one joint off it', () => {
    expect(bands.length).toBe(2);
    const band = new Set(bands.flat().map((row) => key(row.cy)));
    const left = w.rows.filter((row) => !band.has(key(row.cy)));
    const was = plain.rows.filter((row) => !band.has(key(row.cy)));
    expect(left.map((row) => row.ps.map((p) => [p.k.x0, p.k.x1, p.k.y0, p.k.y1].map((v) => +v.toFixed(6))))).toEqual(was.map((row) => row.ps.map((p) => [p.k.x0, p.k.x1, p.k.y0, p.k.y1].map((v) => +v.toFixed(6)))));
    for (const [lo, hi] of bands) {
      expect(lo.ps[0].k.y0 - w.rows[lo.i - 1].ps[0].k.y1).toBeCloseTo(joint, 6);
      expect(w.rows[hi.i + 1].ps[0].k.y0 - hi.ps[0].k.y1).toBeCloseTo(joint, 6);
    }
  });
  it('at a third and two thirds of the wall, symmetric about its middle (within a course)', () => {
    const mids = bands.map(([lo, hi]) => (lo.ps[0].k.y0 + hi.ps[0].k.y1) / 2);
    const y0 = w.rows[0].ps[0].k.y0, y1 = Math.max(...w.rows.map((row) => row.ps[0].k.y1)), pitch = w.rows[1].cy - w.rows[0].cy;
    expect(Math.abs(mids[0] - (y0 + (y1 - y0) / 3))).toBeLessThanOrEqual(pitch / 2 + 1e-9);
    expect(Math.abs(mids[1] - (y0 + (2 * (y1 - y0)) / 3))).toBeLessThanOrEqual(pitch / 2 + 1e-9);
  });
  it('carves each unit\'s arris at Max Height, the wall one step down', async () => {
    const s = band();
    const nx = Math.round(W / 0.011) + 1, nz = Math.round(H / 0.011) + 1;
    const m = await rasterizeBrickHeightMask(drawn(r), { id: 'L', depth: tool.brickDepth(s) }, nx, nz, W, H, brickMaskOptions(s));
    const D = Math.abs(tool.brickDepth(s));
    const at = (x, y) => m.body[Math.round((1 - y / H) * (nz - 1)) * nx + Math.round((x / W) * (nx - 1))] * D;
    let max = -Infinity;
    for (const v of m.body) if (v > max) max = v;
    const u = bands[0][0].ps[4].k;
    expect(at(u.cx, u.cy)).toBeCloseTo(max * D, 2);
    const wall = w.rows[0].ps[2].k;
    expect(at(wall.cx, wall.cy)).toBeLessThan(max * D - 0.01);
  });
});

describe('Bands 1 / 3, the Centre panel, the Ridge angle', () => {
  it('1 band at the middle; 3 at quarters', () => {
    const one = bandsOf(wallOf(lay(band({ count: 1 }))).rows), three = bandsOf(wallOf(lay(band({ count: 3 }))).rows);
    expect(one.map((b) => b.length)).toEqual([2]);
    expect(three.map((b) => b.length)).toEqual([2, 2, 2]);
    const w = plain.rows, y0 = w[0].ps[0].k.y0, y1 = Math.max(...w.map((row) => row.ps[0].k.y1)), pitch = w[1].cy - w[0].cy;
    const mid = ([lo, hi]) => (lo.ps[0].k.y0 + hi.ps[0].k.y1) / 2;
    expect(Math.abs(mid(one[0]) - (y0 + y1) / 2)).toBeLessThanOrEqual(pitch / 2 + 1e-9);
    three.forEach((b, j) => expect(Math.abs(mid(b) - (y0 + ((j + 1) * (y1 - y0)) / 4))).toBeLessThanOrEqual(pitch / 2 + 1e-9));
  });
  it('Centre panel Diamond: the panel\'s diamond (8 units at its widest), one band below it and one above, a wall course clear of its tips', () => {
    const w = wallOf(lay(band({ centrePanel: 'diamond' })));
    const bands = bandsOf(w.rows);
    expect(bands.map((b) => b.length)).toEqual([2, 2]);
    const panelRows = w.rows.filter((row) => row.some && !row.units);
    expect(panelRows.map((row) => row.ps.filter((p) => p.b.top).length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(bands[0][1].i).toBeLessThan(panelRows[0].i - 1);
    expect(bands[1][0].i).toBeGreaterThan(panelRows.at(-1).i + 1);
    // symmetric about the panel: as many wall courses between each band and its tip
    expect(panelRows[0].i - bands[0][1].i).toBe(bands[1][0].i - panelRows.at(-1).i);
  });
  it('Centre panel Diamond with 3 bands: the third runs through the panel\'s widest course, on its unit grid', () => {
    const r = lay(band({ centrePanel: 'diamond', count: 3 }));
    const w = wallOf(r), bands = bandsOf(w.rows);
    expect(bands.length).toBe(3);
    const solo = wallOf(lay(band({ centrePanel: 'diamond', count: 2 })));
    const widest = solo.rows.find((row) => row.ps.filter((p) => p.b.top).length === 8);
    expect(bands[1].map((row) => key(row.cy))).toContain(key(widest.cy));
    const row = bands[1].find((rw) => key(rw.cy) === key(widest.cy));
    const edges = (ps) => ps.map((p) => +p.k.x0.toFixed(6));
    expect(edges(row.ps)).toEqual(expect.arrayContaining(edges(widest.ps.filter((p) => p.b.top))));
  });
  it('the Ridge angle from accent.params.diamondBand (absent = 90); the panel inside follows it', () => {
    const r = lay(band({ ridgeAngle: 30, centrePanel: 'diamond' }));
    expect([...new Set(r.bricks.filter((b) => b.top).map((b) => b.top.angleDeg))]).toEqual([30]);
  });
  it('banded running bond: the bands take two stretcher courses, never the soldier course', () => {
    const w = wallOf(lay(band(null, 'banded_running')));
    const bands = bandsOf(w.rows);
    expect(bands.map((b) => b.length)).toEqual([2, 2]);
    const h = (row) => row.ps[0].k.y1 - row.ps[0].k.y0;
    const stretcherH = h(wallOf(lay(newBoard())).rows[0]);
    for (const row of bands.flat()) expect(h(row)).toBeCloseTo(stretcherH, 6);
  });
});
