/**
 * Vector > Surface: Organic | Flat (owner 2026-12-26: "a toggle for letting the filter influence their volume, like Organic and
 * Flat"). The toggle is the two stops of the existing per-layer "Ground under it" (layer.suppression): Organic = 0, Flat = 1,
 * through the slider's own setter (setLayerStampField: one commit, one undo step). In between: neither pressed (a read never
 * writes, AGENTS.md rule 3). Tiers: both Full-only on a Vector's card since the owner's "Ok" of 2026-12-27 (Easy keeps Relief +
 * Height; the toggle was the easy form before).
 * The REAL palette markup, the REAL stack; the editor's own toggle through main/stamp/suppression.js.
 */
import { tierOf } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FEATURE_CARD_ROWS, initLayerStack, openLayerStackItem, refreshLayerStack, cardRowId, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { renderStlPanel, bindStlPanel, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { initSuppression } from '../bspline-frame-builder/b-spline-gen/html/main/stamp/suppression.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const card = (key) => document.querySelector(`#layerStackCard [data-card-key="${key}"]`);
const tick = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };
const btn = (key, v) => $(`${cardRowId('surface', key)}_${v}`);
const pressed = (key) => ['organic', 'flat'].filter((v) => btn(key, v).getAttribute('aria-pressed') === 'true');
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };

const KEYS = ['stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'widthIn', 'heightIn'];
const saved = {};
let editor;
const vec = (id, suppression) => ({ id, name: `Art ${id}`, visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, suppression, edgeFilletRadius: 0 });
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  document.body.innerHTML = BODY;
  $('svgEditorModal').style.display = 'none';
  editor = { _layers: [
    vec('0', 0.15), vec('5', 0.3),
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, suppression: 0.15, pattern: { id: 'lat1', layers: { rails: '1' } } },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall', suppression: 0.15 },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
  window.svgEditor = editor;
  Object.assign(P, { widthIn: 7, heightIn: 9, layerOrder: null });
  P.stlLayers = [{ id: 's1', name: 'Lion' }];
  P.heightLayers = [];
  _resetStlPanelForTests(); _resetLayerStackForTests();
  renderStlPanel($('stlLayerBody')); bindStlPanel(); initLayerStack();
});
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; } window.svgEditor = null; _resetLayerStackForTests(); });

describe('the Surface toggle on a Vector layer card', () => {
  it('exists on a Vector card, as the app\'s segmented toggle (Organic, Flat) -- and on no other type\'s card', () => {
    openLayerStackItem('layer:0');
    const g = $(cardRowId('surface', 'layer:0'));
    expect(g.classList.contains('relief-toggle')).toBe(true);
    expect([...g.querySelectorAll('button')].map((b) => [b.className, b.textContent])).toEqual([['relief-toggle-btn', 'Organic'], ['relief-toggle-btn', 'Flat']]);
    for (const key of ['layer:1', 'bricks', 'stl:s1']) {
      openLayerStackItem(key);
      expect(card(key).querySelector('[data-card-row-wrap="surface"]'), key).toBeNull();
    }
  });
  it('Organic writes 0 and Flat writes 1 on the selected layer only; one undo step per tap', async () => {
    openLayerStackItem('layer:0');
    editor.pushState.mockClear();
    btn('layer:0', 'flat').click(); await tick();
    expect(editor._layers.map((l) => l.suppression)).toEqual([1, 0.3, 0.15, 0.15]);
    expect(pressed('layer:0')).toEqual(['flat']);
    expect(editor.pushState).toHaveBeenCalledTimes(1);
    btn('layer:0', 'organic').click(); await tick();
    expect(editor._layers.map((l) => l.suppression)).toEqual([0, 0.3, 0.15, 0.15]);
    expect(pressed('layer:0')).toEqual(['organic']);
    expect(editor.pushState).toHaveBeenCalledTimes(2);
    btn('layer:0', 'organic').click(); await tick(); // already Organic: no write, no step
    expect(editor.pushState).toHaveBeenCalledTimes(2);
  });
  it('the other Vector is its own: Flat there leaves the first alone', async () => {
    openLayerStackItem('layer:5');
    btn('layer:5', 'flat').click(); await tick();
    expect(editor._layers.map((l) => l.suppression)).toEqual([0.15, 1, 0.15, 0.15]);
  });
  it('a value between 0 and 1 (an old board, the slider moved) presses neither -- and loading writes nothing', () => {
    editor._layers[0].suppression = 0.5;
    const before = JSON.stringify(editor._layers);
    openLayerStackItem('layer:0');
    refreshLayerStack();
    expect(pressed('layer:0')).toEqual([]);
    expect(JSON.stringify(editor._layers)).toBe(before);
    expect(editor.pushState).not.toHaveBeenCalled();
  });
  it('the slider moved by hand updates the buttons (0 -> Organic, 1 -> Flat, else none)', async () => {
    openLayerStackItem('layer:0');
    for (const [pct, want] of [[0, ['organic']], [100, ['flat']], [40, []]]) {
      const s = $(cardRowId('ground', 'layer:0')); s.value = String(pct); s.dispatchEvent(new Event('change', { bubbles: true })); await tick();
      expect(pressed('layer:0'), `${pct}`).toEqual(want);
    }
  });
  it('tiers: a Vector\'s toggle and Ground slider are Full-only (owner 2026-12-27: Easy = Relief + Height); the other types\' Ground rows stay as they were', () => {
    // one tier mechanism (batch-1226n): the row's tier field, read by main/easy-mode.js tierOf (no attribute = easy)
    expect(FEATURE_CARD_ROWS.find((r) => r.id === 'surface').tier).toEqual({ draw: 'full' });
    openLayerStackItem('layer:0');
    const wrap = (key, id) => card(key).querySelector(`[data-card-row-wrap="${id}"]`);
    expect(tierOf(wrap('layer:0', 'surface'))).toBe('full');
    expect(tierOf(wrap('layer:0', 'ground'))).toBe('full');
    openLayerStackItem('stl:s1');
    expect(tierOf(wrap('stl:s1', 'ground'))).toBe('easy');
  });
  it('the hosted editor toggle is hidden in the open card (one control per field) (it is the editor\'s own control otherwise)', () => {
    expect($('stampSurfaceToggle')).not.toBeNull();
    openLayerStackItem('layer:0');
    expect($('stampSurfaceToggle').hidden).toBe(true);
  });
  it('a saved board is read, never rewritten: the layers hash is unchanged by opening every Vector card and syncing', () => {
    editor._layers[0].suppression = 0; editor._layers[1].suppression = 1;
    const pin = fnv(JSON.stringify(editor._layers));
    expect(pin).toBe('d3a8ca49');
    for (const key of ['layer:0', 'layer:5', 'layer:1', 'bricks']) { openLayerStackItem(key); refreshLayerStack(); }
    expect(fnv(JSON.stringify(editor._layers))).toBe(pin);
  });
});

describe('the 2D editor\'s own Surface toggle (main/stamp/suppression.js)', () => {
  const mount = () => {
    const syncs = [];
    const ctx = { registerSyncs: (_id, ...fns) => { syncs.push(...fns); return (l) => fns.forEach((f) => f(l)); }, bindNumberSlider: (i, s, f) => (l) => { if (l && l[f] != null) { $(i).value = l[f]; $(s).value = l[f]; } } };
    return initSuppression(ctx);
  };
  it('a tap writes the number box and fires its input then change (the slider\'s own route: layer write + ONE undo step)', () => {
    const sync = mount();
    const seen = [];
    for (const t of ['input', 'change']) $('stampTextureSuppression').addEventListener(t, () => seen.push([t, $('stampTextureSuppression').value]));
    $('stampBtnSurfaceFlat').click();
    expect(seen).toEqual([['input', '1'], ['change', '1']]);
    expect($('stampBtnSurfaceFlat').classList.contains('active')).toBe(true);
    $('stampBtnSurfaceOrganic').click();
    expect(seen.slice(2)).toEqual([['input', '0'], ['change', '0']]);
    sync({ suppression: 0.5 });
    expect([...document.querySelectorAll('#stampSurfaceToggle .active')]).toEqual([]);
    sync({ suppression: 1 });
    expect($('stampBtnSurfaceFlat').classList.contains('active')).toBe(true);
  });
});