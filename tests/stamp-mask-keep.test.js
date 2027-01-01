/**
 * BRICKS SPEED (2026-12-28) -- main/stamp-mask-manager.js updateStampMasks KEEPS a layer's art / brick mask (the same
 * object, its post-steps already applied) while everything it is made from is the same; the build digests a mask by
 * identity, so a kept mask = no new heights. These tests drive the REAL keep path (the real brick raster and key; the art
 * raster is a counting stand-in): kept while unchanged, made again when an input moves, post-steps never applied twice,
 * a superseded refresh keeps nothing, a failed render is never kept (review B2).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  const sq = (x, y, id) => ({ id, polygon: [{ x, y }, { x: x + 1.2, y }, { x: x + 1.2, y: y + 0.6 }, { x, y: y + 0.6 }] });
  return { ...actual, generateBricks: vi.fn(() => ({ bricks: [sq(1, 1, 'w1'), sq(3, 1, 'w2'), sq(1, 3, 'w3'), sq(3, 3, 'w4')], frameBricks: [] })) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => () => 0),
  setDetailSettled: vi.fn(() => true),
}));
const art = vi.hoisted(() => ({ calls: 0, next: null }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/stamp.js', () => ({
  rasterizeSvg: vi.fn(async (svg, nx, nz) => {
    art.calls++;
    if (art.next) { const f = art.next; art.next = null; return f(nx, nz); }
    return { body: new Float32Array(nx * nz).fill(0.5), fillet: new Float32Array(nx * nz), isStamped: new Uint8Array(nx * nz).fill(1), metrics: null };
  }),
}));
const brick = vi.hoisted(() => ({ calls: 0 }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, rasterizeBrickHeightMask: vi.fn((...a) => { brick.calls++; return actual.rasterizeBrickHeightMask(...a); }) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { updateStampMasks, _forgetKeptMasks, _keptMaskSlots } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

/** An SVG.js-shaped sketch layer over a real DOM node (tests/bricks-any-layer.test.js's stand-in). */
function fakeEditor() {
  const node = document.createElement('div');
  const wrap = (el) => {
    const api = {
      node: el, type: el.tagName.toLowerCase(),
      fill: () => api, stroke: () => api,
      attr: (k, v) => { if (v === undefined) return el.getAttribute(k); el.setAttribute(k, String(v)); return api; },
      addClass: (c) => { el.classList.add(c); return api; },
      removeClass: (c) => { el.classList.remove(c); return api; },
      hasClass: (c) => el.classList.contains(c),
      remove: () => { el.remove(); return api; },
    };
    return api;
  };
  const make = (tag) => () => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); node.appendChild(el); return wrap(el); };
  return {
    _draw: {}, _mW: 7, _mH: 9, _activeLayer: '0',
    _layers: [{ id: '0', name: 'Layer 1', visible: true, depth: 0.25, profile: 'vbit' }],
    _sketchLayer: {
      node,
      polygon: (pts) => { const w = make('polygon')(); w.node.setAttribute('points', pts); return w; },
      path: (d) => { const w = make('path')(); w.node.setAttribute('d', d); return w; },
      rect: () => make('rect')(),
      line: () => make('line')(),
      group: make('g'),
      children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; },
    },
  };
}
const drawArt = (ed, layerId, x = 1) => { const r = ed._sketchLayer.rect(); r.attr('data-layer', layerId).attr('x', x).attr('y', 1).attr('width', 2).attr('height', 2); return r; };
const wallLayer = (ed) => ed._layers.find((l) => l.brickKind === 'wall');
const NX = 15, NZ = 19;
let savedBricks;
beforeEach(() => { _forgetKeptMasks(); art.calls = 0; art.next = null; brick.calls = 0; savedBricks = structuredClone(P.brickSettings); });
afterEach(() => { P.brickSettings = savedBricks; window.svgEditor = null; setPaintScheduler((cb) => cb()); });

describe('updateStampMasks keeps a mask while its inputs are the same', () => {
  it('art: the same drawing again -- no new raster, the same object; a moved rect or a new layer depth -- made again', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    const r = drawArt(ed, '0');
    await updateStampMasks(NX, NZ);
    const m0 = ed._layers[0]._mask;
    await updateStampMasks(NX, NZ);
    expect(art.calls).toBe(1);
    expect(ed._layers[0]._mask).toBe(m0);
    r.attr('x', 2);
    await updateStampMasks(NX, NZ);
    expect(art.calls).toBe(2);
    expect(ed._layers[0]._mask).not.toBe(m0);
    ed._layers[0].depth = 0.3;
    await updateStampMasks(NX, NZ);
    expect(art.calls).toBe(3);
  });

  // item 10 (bricks-ui-cleanup follow-up, 2027-01-01): Soften outline (softness) is INERT -- a saved value is never read, so moving
  // it keeps the mask (no raster, no blur); a piece attribute the raster reads still makes it again
  it('bricks: kept while the pieces and settings are the same; the inert Soften outline never re-makes or blurs it', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    P.brickSettings = { ...P.brickSettings, softness: 0.4 };
    runBricks(ed, P.brickSettings, null, { kinds: ['wall'] });
    await updateStampMasks(NX, NZ);
    const L = wallLayer(ed), m0 = L._brickMask, body0 = Float32Array.from(m0.body);
    expect(brick.calls).toBe(1);
    await updateStampMasks(NX, NZ);
    expect(brick.calls).toBe(1); // kept: no raster
    expect(L._brickMask).toBe(m0);
    expect(Array.from(L._brickMask.body)).toEqual(Array.from(body0));
    P.brickSettings = { ...P.brickSettings, softness: 0.2 }; // inert: kept
    await updateStampMasks(NX, NZ);
    expect(brick.calls).toBe(1);
    expect(L._brickMask).toBe(m0);
    const piece = ed._sketchLayer.node.querySelector('[data-brick="wall"]');
    piece.setAttribute('data-brick-height-offset', '0.05'); // a piece attribute the raster reads: made again
    await updateStampMasks(NX, NZ);
    expect(brick.calls).toBe(2);
    expect(L._brickMask).not.toBe(m0);
  });

  it('a refresh overtaken by a newer one keeps nothing (its mask is dropped, so it can never be reused later)', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    const r = drawArt(ed, '0');
    let releaseA;
    art.next = (nx, nz) => new Promise((res) => { releaseA = () => res({ body: new Float32Array(nx * nz).fill(0.9), fillet: new Float32Array(nx * nz), isStamped: new Uint8Array(nx * nz), metrics: null }); });
    const a = updateStampMasks(NX, NZ); // drawing A, its raster pending
    await Promise.resolve(); await Promise.resolve();
    r.attr('x', 3);
    await updateStampMasks(NX, NZ); // drawing B: newer, done first
    releaseA(); await a;
    const mB = ed._layers[0]._mask;
    expect(mB.body[0]).toBe(0.5); // A's late result did not land
    r.attr('x', 1);
    await updateStampMasks(NX, NZ); // back to drawing A: rasterized again, never A's dropped result
    expect(art.calls).toBe(3);
    expect(ed._layers[0]._mask.body[0]).toBe(0.5);
  });

  // review B2 (2026-12-28): rasterizeSvg resolves an EMPTY mask when the native render and canvg both fail (offline, a flaky
  // palette); kept under a valid key, the layer carved nothing until its drawing changed
  it('a failed render (rasterizeSvg empty mask, failed) is never kept: the next refresh renders again', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    drawArt(ed, '0');
    art.next = (nx, nz) => ({ body: new Float32Array(nx * nz), fillet: new Float32Array(nx * nz), isStamped: new Uint8Array(nx * nz), metrics: null, failed: true });
    await updateStampMasks(NX, NZ);
    expect(ed._layers[0]._mask.failed).toBe(true);
    await updateStampMasks(NX, NZ);
    expect(art.calls).toBe(2);
    expect(ed._layers[0]._mask.failed).toBeUndefined(); // the retry's real mask
  });

  // review R3 (2026-12-28): a kept mask is a whole grid of floats; a deleted layer's slots, and the previous project's on a
  // load, stayed for the session
  it('a deleted layer, or a loaded project\'s other layers: their kept masks are dropped', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    ed._layers.push({ id: '1', name: 'Layer 2', visible: true, depth: 0.2, profile: 'vbit' });
    drawArt(ed, '0'); drawArt(ed, '1', 3);
    await updateStampMasks(NX, NZ);
    expect(_keptMaskSlots().sort()).toEqual(['art:0', 'art:1']);
    ed._layers.splice(1, 1); // Layer 2 deleted
    await updateStampMasks(NX, NZ);
    expect(_keptMaskSlots()).toEqual(['art:0']);
    ed._layers = [{ id: '7', name: 'Layer 1', visible: true, depth: 0.25, profile: 'vbit' }]; // another project loaded
    await updateStampMasks(NX, NZ);
    expect(_keptMaskSlots()).toEqual([]);
  });

  // review R1 (2026-12-28): the brick key was read BEFORE the loading card's paint wait, the raster read the drawing AFTER
  // it -- a piece changed during the wait filed the new drawing's mask under the old drawing's key
  it('bricks: a piece changed during the paint wait -- the mask is filed under the drawing it was made from', async () => {
    const ed = fakeEditor(); window.svgEditor = ed;
    runBricks(ed, P.brickSettings, null, { kinds: ['wall'] });
    const paints = [];
    setPaintScheduler((cb) => paints.push(cb));
    const piece = ed._sketchLayer.node.querySelector('[data-brick="wall"]');
    const d0 = piece.getAttribute('data-brick-height-offset');
    const a = updateStampMasks(NX, NZ); // drawing D0: waits for the card's paint
    for (let i = 0; i < 20 && !paints.length; i++) await Promise.resolve();
    expect(paints.length).toBe(1);
    piece.setAttribute('data-brick-height-offset', '0.05'); // D1, while it waits
    setPaintScheduler((cb) => cb());
    paints.shift()();
    await a;
    const L = wallLayer(ed), m1 = L._brickMask; // made from D1
    expect(brick.calls).toBe(1);
    piece.setAttribute('data-brick-height-offset', d0); // back to D0
    await updateStampMasks(NX, NZ);
    expect(brick.calls).toBe(2); // D0 rasterized, never D1's mask under D0's key
    expect(L._brickMask).not.toBe(m1);
    piece.setAttribute('data-brick-height-offset', '0.05'); // D1 again: the same heights as the mask made from D1
    await updateStampMasks(NX, NZ);
    expect(Array.from(L._brickMask.body)).toEqual(Array.from(m1.body));
  });
});
