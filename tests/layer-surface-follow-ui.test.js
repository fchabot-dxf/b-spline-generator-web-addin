/**
 * ORGANIC <-> FLAT + TEXTURE, the controls (Fred 2026-12-27; core/stamp/pass-fields.js). On the Vector, Lattice and Pixel cards
 * (main/layer-stack.js FEATURE_CARD_ROWS 'follow' and 'texture', both Easy); in the 2D editor's Vector / Lattice Stamp settings
 * (main/stamp/surface-follow.js). They replace the Vector's Surface (Organic | Flat) toggle and the Ground under it slider of the
 * Vector, Lattice and Pixel. A change writes BOTH fields, ONE undo step; a saved layer without them shows its nearest setting
 * and is never written by a read; the Texture slider is greyed at 100 % Flat. The REAL palette markup, the REAL stack.
 */
import { tierOf } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { scheduleUndoSnapshot } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { FEATURE_CARD_ROWS, FEATURE_TYPES, initLayerStack, openLayerStackItem, refreshLayerStack, cardRowId, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { renderStlPanel, bindStlPanel, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { initSurfaceFollow } from '../bspline-frame-builder/b-spline-gen/html/main/stamp/surface-follow.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const card = (key) => document.querySelector(`#layerStackCard [data-card-key="${key}"]`);
const wrap = (key, id) => card(key).querySelector(`[data-card-row-wrap="${id}"]`);
const tick = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };
async function slide(key, pct, row = 'follow') { const s = $(cardRowId(row, key)); s.value = String(pct); s.dispatchEvent(new Event('change', { bubbles: true })); await tick(); }
const val = (key, row) => $(cardRowId(row, key)).value;

const KEYS = ['stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'widthIn', 'heightIn', 'activeLayerIdx'];
const saved = {};
let editor;
/** A saved Vector layer: no Follow fields (its suppression = its old Surface / Ground under it). */
const vec = (id, suppression, extra = {}) => ({ id, name: `Art ${id}`, visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, suppression, edgeFilletRadius: 0, ...extra });
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  document.body.innerHTML = BODY;
  $('svgEditorModal').style.display = 'none';
  editor = { _layers: [
    vec('0', 0), vec('5', 1), vec('6', 0.15, { surfaceFlat: 0, surfaceTexture: 0 }), // Organic, the old Flat, a NEW layer
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, suppression: 0.15, pattern: { id: 'lat1', layers: { rails: '1' } } },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall', suppression: 0.15 },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
  window.svgEditor = editor;
  Object.assign(P, { widthIn: 7, heightIn: 9, layerOrder: null, activeLayerIdx: 0 });
  P.stlLayers = [{ id: 's1', name: 'Lion' }];
  P.heightLayers = [{ id: 'h1', name: 'Pixel 1', zOffset: 0 }, { id: 'h2', name: 'Pixel 2', zOffset: 0, surfaceFlat: 0.4, surfaceTexture: 0.7 }];
  _resetStlPanelForTests(); _resetLayerStackForTests();
  renderStlPanel($('stlLayerBody')); bindStlPanel(); initLayerStack();
  scheduleUndoSnapshot.mockClear();
});
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; } window.svgEditor = null; _resetLayerStackForTests(); });

describe('the card rows', () => {
  it('Vector, Lattice and Pixel cards show Organic <-> Flat + Texture (two sliders); no Surface, no Ground under it -- the Bricks and the Mesh keep Ground', () => {
    expect(FEATURE_CARD_ROWS.map((r) => r.id)).not.toContain('surface');
    for (const key of ['layer:0', 'layer:1', 'height:h1']) {
      openLayerStackItem(key);
      expect($(cardRowId('follow', key)).type, key).toBe('range');
      expect($(cardRowId('texture', key)).type, key).toBe('range');
      expect(wrap(key, 'ground'), key).toBeNull();
      expect(wrap(key, 'follow').querySelector('label').textContent, key).toBe('Organic ↔ Flat (%)');
      expect(wrap(key, 'texture').querySelector('label').textContent, key).toBe('Texture (%)');
    }
    // the Bricks' Ground under it: a 'legacy' height model board's (a 'stand' board hides it, owner 2026-12-27 HEIGHT_MODELS)
    P.brickSettings = { ...(P.brickSettings || {}), heightModel: 'legacy' };
    expect(Object.keys(FEATURE_TYPES.brick.rows)).toContain('ground'); // (the Bricks': its feature block's More, the regroup 2026-12-28)
    expect(FEATURE_TYPES.brick.rows.ground.hidden()).toBe(false);
    for (const key of ['stl:s1']) {
      openLayerStackItem(key);
      expect(wrap(key, 'follow'), key).toBeNull();
      expect(wrap(key, 'ground'), key).not.toBeNull();
    }
    for (const t of ['draw', 'lattice', 'height']) expect(Object.keys(FEATURE_TYPES[t].rows), t).not.toContain('ground');
  });
  it('tiers: the two sliders are Full -- the Easy card has the Sits on the board chips that set them (seating review 2026-12-27)', () => {
    for (const key of ['layer:0', 'layer:1', 'height:h1']) {
      openLayerStackItem(key);
      expect(tierOf(wrap(key, 'follow')), key).toBe('full');
      expect(tierOf(wrap(key, 'texture')), key).toBe('full');
      // the chips: Easy on a Vector / Pixel; Full on a Lattice, whose Easy card is Relief + Height (owner 2026-12-27 "Ok")
      expect(tierOf(wrap(key, 'seat')), key).toBe(key === 'layer:1' ? 'full' : 'easy');
    }
  });
  it('a saved layer reads as its nearest setting -- Organic: 0 % / Texture 100 %; the old Flat: 0 % / 0 %; 0.15: 85 % -- and nothing is written', () => {
    const before = JSON.stringify(editor._layers) + JSON.stringify(P.heightLayers);
    for (const [key, flat, tex] of [['layer:0', '0', '100'], ['layer:5', '0', '0'], ['layer:6', '0', '0'], ['layer:1', '0', '85'], ['height:h1', '0', '100'], ['height:h2', '40', '70']]) {
      openLayerStackItem(key); refreshLayerStack();
      expect([val(key, 'follow'), val(key, 'texture')], key).toEqual([flat, tex]);
    }
    expect(JSON.stringify(editor._layers) + JSON.stringify(P.heightLayers)).toBe(before);
    expect(editor.pushState).not.toHaveBeenCalled();
  });
  it('Vector: each slider writes BOTH fields on the selected layer, ONE undo step each; the others untouched', async () => {
    openLayerStackItem('layer:5');
    await slide('layer:5', 70);
    expect(editor._layers[1]).toMatchObject({ surfaceFlat: 0.7, surfaceTexture: 0, suppression: 1 }); // its read texture (0 %) kept
    expect(editor.pushState).toHaveBeenCalledTimes(1);
    await slide('layer:5', 40, 'texture');
    expect(editor._layers[1]).toMatchObject({ surfaceFlat: 0.7, surfaceTexture: 0.4 });
    expect(editor.pushState).toHaveBeenCalledTimes(2);
    expect('surfaceFlat' in editor._layers[0]).toBe(false);
  });
  it('the Texture slider is greyed at 100 % Flat (with why), live again below it', async () => {
    openLayerStackItem('layer:6');
    const tex = () => $(cardRowId('texture', 'layer:6'));
    expect(tex().disabled).toBe(false);
    await slide('layer:6', 100);
    expect(editor._layers[2].surfaceFlat).toBe(1);
    expect(tex().disabled).toBe(true);
    expect($(cardRowId('texture', 'layer:6', 'number')).disabled).toBe(true);
    expect(tex().title).toMatch(/100 % Flat/);
    expect(wrap('layer:6', 'texture').classList.contains('is-inert')).toBe(true);
    const s = $(cardRowId('follow', 'layer:6')); s.value = '60'; s.dispatchEvent(new Event('input', { bubbles: true })); // a drag: live
    expect(tex().disabled).toBe(false);
  });
  it('Lattice: its card edits the kind layer', async () => {
    openLayerStackItem('layer:1');
    await slide('layer:1', 100);
    expect(editor._layers[3]).toMatchObject({ surfaceFlat: 1, surfaceTexture: 0.85 }); // its read texture: 100 % - its 0.15
  });
  it('Pixel: the record gets both fields in ONE step', async () => {
    openLayerStackItem('height:h1');
    await slide('height:h1', 25);
    await vi.waitFor(() => expect(P.heightLayers[0]).toMatchObject({ surfaceFlat: 0.25, surfaceTexture: 1 }), { timeout: 5000 });
    await slide('height:h1', 0, 'texture');
    await vi.waitFor(() => expect(P.heightLayers[0]).toMatchObject({ surfaceFlat: 0.25, surfaceTexture: 0 }), { timeout: 5000 });
  });
  it('the editor\'s own controls are hidden in an open Vector / Lattice card (one control per field); the old ones are gone', () => {
    for (const id of ['stampSurfaceToggle', 'stampTextureSuppression', 'stampTextureSuppressionSlider']) expect($(id), id).toBeNull();
    openLayerStackItem('layer:0');
    expect($('stampSurfaceFlat').closest('.cad-slider-row').hidden).toBe(true);
    expect($('stampSurfaceTexture').closest('.cad-slider-row').hidden).toBe(true);
  });
});

describe('the 2D editor\'s Organic <-> Flat + Texture (main/stamp/surface-follow.js)', () => {
  const mount = () => { const ctx = { requestRebuild: vi.fn(), registerSyncs: (_id, ...fns) => (l) => fns.forEach((f) => f(l)) }; return { ctx, sync: initSurfaceFollow(ctx) }; };
  it('shows the selected layer; each slider (on release) writes both fields through the stamp target, one undo step each; Texture greyed at 100 % Flat', () => {
    const { ctx, sync } = mount();
    sync(editor._layers[1]); // the old Flat
    expect([$('stampSurfaceFlat').value, $('stampSurfaceTexture').value]).toEqual(['0', '0']);
    P.activeLayerIdx = 1;
    const sld = $('stampSurfaceFlatSlider');
    sld.value = '60'; sld.dispatchEvent(new Event('input'));
    expect('surfaceFlat' in editor._layers[1]).toBe(false); // a drag writes nothing
    expect($('stampSurfaceFlat').value).toBe('60');
    sld.dispatchEvent(new Event('change'));
    expect(editor._layers[1]).toMatchObject({ surfaceFlat: 0.6, surfaceTexture: 0 });
    expect(scheduleUndoSnapshot).toHaveBeenCalledTimes(1);
    expect(ctx.requestRebuild).toHaveBeenCalledTimes(1);
    const tex = $('stampSurfaceTextureSlider');
    tex.value = '30'; tex.dispatchEvent(new Event('change'));
    expect(editor._layers[1]).toMatchObject({ surfaceFlat: 0.6, surfaceTexture: 0.3 });
    expect(scheduleUndoSnapshot).toHaveBeenCalledTimes(2);
    expect(tex.disabled).toBe(false);
    sld.value = '100'; sld.dispatchEvent(new Event('input'));
    expect(tex.disabled).toBe(true);
    expect($('stampSurfaceTexture').disabled).toBe(true);
  });
});
