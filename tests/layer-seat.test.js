/**
 * SEATING REVIEW (coordinator for Fred 2026-12-27, on top of Organic <-> Flat + Texture, core/stamp/pass-fields.js):
 *   - the Easy card's "Sits on the board" chips: Flat emboss | Smooth | Textured -- they only SET the two sliders
 *     (Flat = 100 / Texture as it is, Smooth = 0 / 0, Textured = 0 / 100); the sliders, Soften and (a Vector's) Strength are Full;
 *     a one-layer Vector has no Strength row (it duplicated the Height), a several-layer one shows it as "Overall %";
 *   - "Over features below" greyed at 100 % Flat (the Texture row's rule);
 *   - Z offset's line per seat, and at 100 % Flat the DETECTION-ONLY readout (owner: Flat at Z offset 0 = the average ground):
 *     "Top is X in below the highest ground under it" + a one-tap "Raise to clear" that writes the Z offset only when tapped
 *     (the real rebuild's report, core/engine/apply-stamp-layers.js seatReport);
 *   - "Smoothing radius" hidden on a layer with the fields (it only fed the old smoothing);
 *   - the editor's Pixel Stamp branch: the same seat rows (main/height-panel.js HEIGHT_CONTROLS).
 * The REAL palette markup, the REAL stack, the REAL rebuild.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { SEAT_CHIPS, seatChipOf, seatChipWrite, setSeatReport, getSeatReport, seatShortfall } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/pass-fields.js';
import { FEATURE_CARD_ROWS, initLayerStack, openLayerStackItem, refreshLayerStack, cardRowId, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { renderStlPanel, bindStlPanel, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { initSurfaceFollow } from '../bspline-frame-builder/b-spline-gen/html/main/stamp/surface-follow.js';
import { tierOf } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const card = (key) => document.querySelector(`#layerStackCard [data-card-key="${key}"]`);
const wrap = (key, id) => card(key).querySelector(`[data-card-row-wrap="${id}"]`);
const note = (key, id) => wrap(key, id).querySelector('[data-card-row-note]');
const tick = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };
const tap = async (key, row, choice) => { $(`${cardRowId(row, key)}_${choice}`).click(); await tick(); };
const lit = (key, row) => [...$(cardRowId(row, key)).querySelectorAll('[data-card-choice].active')].map((b) => b.dataset.cardChoice);

describe('the chips only set the two sliders (core/stamp/pass-fields.js SEAT_CHIPS)', () => {
  it('Flat emboss = 100 % Flat, Texture as it is; Smooth = 0 / 0; Textured = 0 / 100 -- both fields written', () => {
    expect(SEAT_CHIPS.map((c) => [c.id, c.label])).toEqual([['flat', 'Flat emboss'], ['smooth', 'Smooth'], ['textured', 'Textured']]);
    const mid = { surfaceFlat: 0.3, surfaceTexture: 0.4 };
    expect(seatChipWrite(mid, 'flat')).toEqual({ surfaceFlat: 1, surfaceTexture: 0.4 });
    expect(seatChipWrite(mid, 'smooth')).toEqual({ surfaceFlat: 0, surfaceTexture: 0 });
    expect(seatChipWrite(mid, 'textured')).toEqual({ surfaceFlat: 0, surfaceTexture: 1 });
    expect(seatChipWrite({ suppression: 0.15 }, 'flat')).toEqual({ surfaceFlat: 1, surfaceTexture: 0.85 }); // a saved layer's read texture kept
    expect(seatChipWrite(mid, 'nope')).toBeNull();
  });
  it('the chip lit is read from the sliders; a mix lights none', () => {
    expect(seatChipOf({ surfaceFlat: 1, surfaceTexture: 0.3 })).toBe('flat');
    expect(seatChipOf({ surfaceFlat: 0, surfaceTexture: 0 })).toBe('smooth');
    expect(seatChipOf({ surfaceFlat: 0, surfaceTexture: 1 })).toBe('textured');
    expect(seatChipOf({ surfaceFlat: 0.5, surfaceTexture: 1 })).toBe('');
    expect(seatChipOf({ suppression: 0 })).toBe('textured'); // a saved Organic layer reads 0 % / 100 %
    expect(seatChipOf({ suppression: 0.15 })).toBe(''); // a saved 15 % ground reads 0 % / 85 %: a mix
  });
});

const KEYS = ['stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'widthIn', 'heightIn', 'activeLayerIdx'];
const vec = (id, extra = {}) => ({ id, name: `Art ${id}`, visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, suppression: 0.15, edgeFilletRadius: 0, ...extra });
describe('the cards', () => {
  const saved = {};
  let editor;
  beforeEach(() => {
    for (const k of KEYS) saved[k] = P[k];
    document.body.innerHTML = BODY;
    $('svgEditorModal').style.display = 'none';
    editor = { _layers: [
      vec('6', { surfaceFlat: 0, surfaceTexture: 0 }), // a NEW one-layer Vector
      vec('8', { surfaceFlat: 0, surfaceTexture: 0, depth: -0.2 }), // a NEW Carved one
      vec('0'), vec('7', { featureId: '0', layerName: 'Layer 2', name: 'Art 0 · Layer 2' }), // a saved Vector with TWO layers
    ], _activeLayer: '6', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
    window.svgEditor = editor;
    Object.assign(P, { widthIn: 7, heightIn: 9, layerOrder: null, activeLayerIdx: 0 });
    P.stlLayers = [];
    P.heightLayers = [{ id: 'h1', name: 'Pixel 1', zOffset: 0 }];
    _resetStlPanelForTests(); _resetLayerStackForTests();
    renderStlPanel($('stlLayerBody')); bindStlPanel(); initLayerStack();
    setSeatReport({});
  });
  afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; } window.svgEditor = null; _resetLayerStackForTests(); setSeatReport({}); });

  it('Easy: Relief, Sits on the board; the sliders, Z offset (owner 2026-12-27 "Ok": the rest Full), Soften edges Full; a one-layer Vector has no Strength row', () => {
    openLayerStackItem('layer:6');
    expect(['relief', 'seat'].map((id) => tierOf(wrap('layer:6', id)))).toEqual(['easy', 'easy']);
    expect(['follow', 'texture', 'zOffset', 'soften', 'over'].map((id) => tierOf(wrap('layer:6', id)))).toEqual(['full', 'full', 'full', 'full', 'full']);
    expect(wrap('layer:6', 'strength')).toBeNull();
    expect(wrap('layer:6', 'seat').querySelector('label').textContent).toBe('Sits on the board');
    // the mocks' order: Layer (Relief), Sits on the board (+ its sliders), Z offset, then Edge and Over
    expect([...card('layer:6').querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap))
      .toEqual(['relief', 'seat', 'follow', 'texture', 'zOffset', 'soften', 'over']);
  });
  it('a several-layer Vector keeps Strength, as "Overall %" (Full)', () => {
    openLayerStackItem('layer:0');
    const s = wrap('layer:0', 'strength');
    expect(s).not.toBeNull();
    expect(s.querySelector('label').textContent).toBe('Overall %');
    expect(tierOf(s)).toBe('full');
  });
  it('Vector: a chip writes BOTH fields on the layer, ONE undo step; the chip lit follows; its hint line under it', async () => {
    openLayerStackItem('layer:6');
    expect(lit('layer:6', 'seat')).toEqual(['smooth']);
    expect(note('layer:6', 'seat').textContent).toMatch(/Follows the hills, not the grain/);
    await tap('layer:6', 'seat', 'textured');
    expect(editor._layers[0]).toMatchObject({ surfaceFlat: 0, surfaceTexture: 1 });
    expect(editor.pushState).toHaveBeenCalledTimes(1);
    refreshLayerStack();
    expect(lit('layer:6', 'seat')).toEqual(['textured']);
    await tap('layer:6', 'seat', 'flat');
    expect(editor._layers[0]).toMatchObject({ surfaceFlat: 1, surfaceTexture: 1 });
    expect(editor.pushState).toHaveBeenCalledTimes(2);
    refreshLayerStack();
    expect(lit('layer:6', 'seat')).toEqual(['flat']);
    expect(note('layer:6', 'seat').textContent).toMatch(/clean flat top/);
  });
  it('Pixel: a chip writes the record\'s two fields in ONE step', async () => {
    openLayerStackItem('height:h1');
    await tap('height:h1', 'seat', 'flat');
    await vi.waitFor(() => expect(P.heightLayers[0]).toMatchObject({ surfaceFlat: 1, surfaceTexture: 1 }), { timeout: 5000 });
  });
  it('Over features below is greyed at 100 % Flat (with why), live below it', async () => {
    openLayerStackItem('layer:6');
    const btns = () => [...$(cardRowId('over', 'layer:6')).querySelectorAll('[data-card-choice]')];
    expect(btns().every((b) => !b.disabled)).toBe(true);
    await tap('layer:6', 'seat', 'flat');
    refreshLayerStack();
    expect(btns().every((b) => b.disabled)).toBe(true);
    expect(btns()[0].title).toMatch(/Cover or Add/);
    expect(wrap('layer:6', 'over').classList.contains('is-inert')).toBe(true);
    await tap('layer:6', 'seat', 'smooth');
    refreshLayerStack();
    expect(btns().every((b) => !b.disabled)).toBe(true);
  });
  it('Z offset says what it does per seat; at 100 % Flat the build\'s readout + Raise to clear, which writes ONLY when tapped', async () => {
    openLayerStackItem('layer:6');
    expect(note('layer:6', 'zOffset').textContent).toMatch(/Lifts the whole layer evenly/);
    await tap('layer:6', 'seat', 'flat');
    refreshLayerStack();
    expect(note('layer:6', 'zOffset').textContent).toMatch(/Moves the flat top/);
    expect(note('layer:6', 'zOffset').querySelector('button')).toBeNull(); // no report yet: nothing claimed
    const before = editor.pushState.mock.calls.length;
    setSeatReport({ 6: { groundMax: 0.5, top: 0.4 } }); // a build found its top 0.1 in under the highest ground
    expect(note('layer:6', 'zOffset').textContent).toMatch(/Top is 0\.1 in below the highest ground under it/);
    const b = note('layer:6', 'zOffset').querySelector('button');
    expect(b.textContent).toBe('Raise to clear (+0.1)');
    expect(editor.pushState.mock.calls.length).toBe(before); // detection only: nothing written
    expect('zOffset' in editor._layers[0]).toBe(false);
    b.click(); await tick();
    expect(editor._layers[0].zOffset).toBe(0.1);
    expect(editor.pushState.mock.calls.length).toBe(before + 1);
  });
  it('a Carved Flat layer gets no readout (its top is meant to sit below the ground)', async () => {
    editor._activeLayer = '8';
    openLayerStackItem('layer:8');
    await tap('layer:8', 'seat', 'flat');
    setSeatReport({ 8: { groundMax: 0.5, top: 0.1 } });
    expect(note('layer:8', 'zOffset').textContent).not.toMatch(/below the highest ground/);
    expect(note('layer:8', 'zOffset').querySelector('button')).toBeNull();
  });
  it('the editor Stamp settings: Smoothing radius hidden on a layer with the fields, shown on a saved one', () => {
    const ctx = { requestRebuild: vi.fn(), registerSyncs: (_id, ...fns) => (l) => fns.forEach((f) => f(l)) };
    const sync = initSurfaceFollow(ctx);
    sync(editor._layers[2]); // saved: its suppression still smooths with that radius
    expect($('stampSmoothingRadiusRow').hidden).toBe(false);
    expect($('stampSmoothingRadiusRow').contains($('stampSmoothingRadius'))).toBe(true);
    sync(editor._layers[0]);
    expect($('stampSmoothingRadiusRow').hidden).toBe(true);
  });
});

describe('the editor\'s Pixel Stamp branch: the same seat rows (main/height-panel.js HEIGHT_CONTROLS)', () => {
  it('Sits on the board + Organic <-> Flat + Texture right after Relief; a chip writes both fields', async () => {
    const H = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    const stamp = H.HEIGHT_CONTROLS.filter((c) => c.group === 'stamp').map((c) => c.id);
    expect(stamp.slice(0, 4)).toEqual(['raise', 'seat', 'surfaceFlat', 'surfaceTexture']);
    const saved = P.heightLayers;
    P.heightLayers = [{ id: 'hx', name: 'Pixel X', zOffset: 0, surfaceFlat: 0.2, surfaceTexture: 0.6 }];
    try {
      expect(H.setHeightField('seat', 'smooth', { id: 'hx' })).toBe(true);
      expect(P.heightLayers[0]).toMatchObject({ surfaceFlat: 0, surfaceTexture: 0 });
      expect(H.setHeightField('surfaceFlat', 100, { id: 'hx' })).toBe(true);
      expect(P.heightLayers[0]).toMatchObject({ surfaceFlat: 1, surfaceTexture: 0 });
    } finally { P.heightLayers = saved; }
  });
});

describe('the readout is the real build\'s (core/engine/apply-stamp-layers.js seatReport)', () => {
  const W = 5, H = 6, SP = 0.1;
  const grid = () => resolveGrid(W, H, SP);
  const field = (f) => { const { nx, nz } = grid(); return Float32Array.from({ length: nx * nz }, (_, k) => f(-W / 2 + (k % nx) * W / (nx - 1), -H / 2 + Math.floor(k / nx) * H / (nz - 1))); };
  const layer = (extra) => ({ id: 'L', name: 'L', visible: true, carve: true, depth: 0.02, profile: 'flat', angle: 90, blur: 0, smoothing: 15, suppression: 0,
    edgeFilletRadius: 0, filletPower: 2.2, _mask: field((x, y) => (Math.abs(x - 0.4) <= 0.8 && Math.abs(y + 0.2) <= 1 ? 1 : 0)), ...extra });
  const K = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'layerOrder', 'clipToStockTop', 'seed', 'terrainFit', 'textureStrength', 'noiseType', 'anatomy', 'plant'];
  const saved = {};
  beforeEach(() => {
    for (const k of K) saved[k] = P[k];
    Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null,
      clipToStockTop: false, seed: 777, terrainFit: 'legacy', textureStrength: 1, noiseType: 'simplex', anatomy: 'none', plant: 'none' });
  });
  afterEach(() => { for (const k of K) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; } window.svgEditor = null; _forgetHeights(); setSeatReport({}); });
  const build = async (layers) => { window.svgEditor = { _layers: layers }; _forgetHeights(); await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {}); };

  it('a Raised 100 % Flat layer on a hill: its top vs the highest terrain under it; Raise to clear\'s amount clears it', async () => {
    await build([layer({ surfaceFlat: 1, surfaceTexture: 0 })]);
    const r = getSeatReport().L;
    expect(r).toBeTruthy();
    // the report's numbers ARE the build's: the highest clean terrain and the highest final height over the layer's points
    const { nx } = grid(); const mask = window.svgEditor._layers[0]._mask;
    let g = -Infinity, t = -Infinity;
    for (let k = 0; k < mask.length; k++) if (mask[k] >= 0.999) { g = Math.max(g, lastResult.cleanHeights[k]); t = Math.max(t, lastResult.heights[k]); }
    expect(nx).toBeGreaterThan(2);
    expect(r.groundMax).toBeCloseTo(g, 6);
    expect(r.top).toBeCloseTo(t, 6);
    const short = seatShortfall(r);
    expect(short).toBeGreaterThan(0.01); // a 0.02 in emboss at the average ground sits under the hill's top
    await build([layer({ surfaceFlat: 1, surfaceTexture: 0, zOffset: Math.ceil(short * 1000) / 1000 })]);
    expect(seatShortfall(getSeatReport().L)).toBe(0);
  });
  it('only 100 % Flat layers are reported: Organic and a saved layer (no fields) are not', async () => {
    await build([layer({ surfaceFlat: 0, surfaceTexture: 0 })]);
    expect(getSeatReport()).toEqual({});
    await build([layer({})]);
    expect(getSeatReport()).toEqual({});
  });
});

// the row the chips live in is declared once, with the stack's other rows
it('FEATURE_CARD_ROWS declares the seat row before the two sliders', () => {
  const ids = FEATURE_CARD_ROWS.map((r) => r.id);
  expect(ids.indexOf('seat')).toBe(ids.indexOf('follow') - 1);
});
