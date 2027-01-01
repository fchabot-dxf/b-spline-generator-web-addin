/**
 * Frame stress sweep (Fred 2026-12-31, tools/frame-stress): the sweep's own helpers -- the all-pairs sample, the shard split,
 * the case table and the checks, each on a known-truth case (a real lay, then the same lay with one piece spoiled).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { pairwise, shardOf, parseShard, buildCases, loadApp, layCase, checkLay, runCase, narrowEndOf, hasSharpCorner, AXES, CAUSES, WINDOWS } from '../tools/frame-stress/lib.mjs';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';

let app, cases;
beforeAll(async () => { app = await loadApp(); cases = buildCases(app); });

describe('frame stress sweep: sampling', () => {
  it('pairwise covers every pair of values of two factors, the same rows on every run', () => {
    const F = { a: [1, 2, 3, 4], b: ['x', 'y', 'z'], c: [true, false], d: ['p', 'q', 'r', 's', 't'] }, rows = pairwise(F, 7);
    for (const [m, n] of [['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'c'], ['b', 'd'], ['c', 'd']]) for (const u of F[m]) for (const v of F[n]) expect(rows.some((r) => r[m] === u && r[n] === v), `${m}=${u} with ${n}=${v}`).toBe(true);
    expect(rows.length).toBeLessThan(4 * 3 * 2 * 5); // a sample, not the full cross
    expect(rows.length).toBeGreaterThanOrEqual(20); // a x d alone needs 20
    expect(pairwise(F, 7)).toEqual(rows);
  });
  it('the shards split the cases: each case in exactly one shard, and in one job of it', () => {
    const list = Array.from({ length: 101 }, (_, i) => ({ id: i }));
    expect([1, 2, 3].flatMap((i) => shardOf(list, i, 3)).map((c) => c.id).sort((a, b) => a - b)).toEqual(list.map((c) => c.id));
    expect([1, 2, 3, 4].flatMap((k) => shardOf(list, 2, 3, k, 4)).map((c) => c.id).sort((a, b) => a - b)).toEqual(shardOf(list, 2, 3).map((c) => c.id));
    expect(parseShard('2/3')).toEqual([2, 3]);
    expect(() => parseShard('4/3')).toThrow();
  });
  it('the case table: unique ids, every axis, every frame preset at the size range\'s two ends, every surround x frame preset', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const ax of AXES) expect(cases.some((c) => c.axis === ax.id), ax.id).toBe(true);
    const presets = Object.keys(FRAME_PRESETS).filter((p) => p !== 'none');
    for (const p of presets) for (const size of [app.RANGES.size.min, app.RANGES.size.max]) expect(cases.some((c) => c.axis === 'size' && c.preset === p && c.size === size), `${p} at ${size}`).toBe(true);
    const cross = new Set(cases.filter((c) => c.axis === 'window-surround').map((c) => `${c.surround.preset}|${c.preset}`));
    expect(cross.size).toBe((presets.length + 1) * presets.length);
    for (const c of cases.filter((x) => x.window)) expect(WINDOWS[c.window], c.window).toBeTruthy();
    expect(app.RANGES.size.min).toBeLessThan(app.RANGES.size.max); // read from the app's own declarations
  });
});

describe('frame stress sweep: checks', () => {
  const plain = { id: 't-1', axis: 'test', tpl: null, board: [9, 12], preset: 'plain_soldier_2', size: null, title: 'plain' };
  it('a plain two-band frame on a bare 9x12 board is clean, and laid the same twice', () => {
    const row = runCase(app, plain);
    expect(row.causes).toEqual([]);
    expect(row.facts.frame).toBeGreaterThan(50);
  });
  it('a spoiled lay is caught: an overlapping piece, a sliver, a piece off the board', () => {
    const lay = layCase(app, plain), b0 = lay.r.frameBricks[5], b1 = lay.r.frameBricks[6];
    const moved = (b, dx, dy) => ({ ...b, polygon: b.polygon.map((p) => ({ x: p.x + dx, y: p.y + dy })) });
    const c0 = { x: b0.polygon.reduce((s, p) => s + p.x, 0) / b0.polygon.length, y: b0.polygon.reduce((s, p) => s + p.y, 0) / b0.polygon.length };
    const c1 = { x: b1.polygon.reduce((s, p) => s + p.x, 0) / b1.polygon.length, y: b1.polygon.reduce((s, p) => s + p.y, 0) / b1.polygon.length };
    const causesOf = (frameBricks) => checkLay(app, plain, { ...lay, r: { ...lay.r, frameBricks } }).found.map((f) => f.cause);
    expect(causesOf(lay.r.frameBricks)).toEqual([]);
    expect(causesOf(lay.r.frameBricks.map((b, i) => (i === 5 ? moved(b, (c1.x - c0.x) / 2, (c1.y - c0.y) / 2) : b)))).toContain('overlap');
    const thin = { ...b0, polygon: [{ x: c0.x, y: c0.y }, { x: c0.x + 0.3, y: c0.y }, { x: c0.x + 0.3, y: c0.y + 0.004 }, { x: c0.x, y: c0.y + 0.004 }] };
    expect(causesOf(lay.r.frameBricks.map((b, i) => (i === 5 ? thin : b)))).toContain('sliver');
    expect(causesOf(lay.r.frameBricks.map((b, i) => (i === 5 ? moved(b, -20, 0) : b)))).toEqual(expect.arrayContaining(['outside', 'outsideBoard']));
  });
  it('the narrow-end measure: a long wedge is a needle, a square is not, a hairline has no room at all', () => {
    const wedge = [{ x: 0, y: 0 }, { x: 4, y: 0.5 }, { x: 4, y: -0.5 }], square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    expect(narrowEndOf(wedge, 0.2, pointInPolygon)).toBeGreaterThan(1.5);
    expect(narrowEndOf(square, 0.2, pointInPolygon)).toBeLessThan(1.5);
    expect(narrowEndOf([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.01 }, { x: 0, y: 0.01 }], 0.2, pointInPolygon)).toBe(Infinity);
    expect(hasSharpCorner(wedge)).toBe(true);
    expect(hasSharpCorner(square)).toBe(false);
  });
  it('an arch too big for its board reads "arch not laid"; every cause a case can carry is declared', () => {
    const row = runCase(app, { id: 't-2', axis: 'test', tpl: 'template_8', board: [9, 12], preset: 'arch_keystone', size: 8, title: 'big arch' });
    expect(row.causes.map((x) => x.cause)).toContain('archNotLaid');
    for (const x of row.causes) expect(CAUSES[x.cause], x.cause).toBeTruthy();
  });
});
