/**
 * EDITOR ROW TOGGLES (Fred 2026-11-30: "the vector feature lost its color vs stamp toggles per layers" -> "add the toggle on
 * the layers"): the ⋯ menu's 'stamp' and 'colour' entries (main/layer-stack.js EDITOR_ROW_MENU, declared `row`) also show as
 * icon toggles on the editor row, beside the eye, on the rows where the ⋯ entry applies. A tap runs the ⋯ entry's own `run`
 * (one write path, one undo step), its state follows the field, and it never selects the row.
 * Real shapes: the editor roster as the app keeps it (Vector / Lattice layers, brick parts), a Pixel (height) patch record,
 * an STL record, the real stack builder.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initLayerStack, refreshEditorStack, edRowId, editorSelection, selectEditorRow, rowMenuItems, rowSubject, stackItems,
  EDITOR_ROW_MENU, _resetLayerStackForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';

const $ = (id) => document.getElementById(id);
const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><button id="editorLayerStackFold"></button></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};
function mkEditor() {
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1' } } },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
    { id: '5', name: 'Vines', visible: true, carve: false, showColor: false, depth: 0.25, profile: 'vbit', angle: 90 },
  ];
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn() };
}
const patch = () => ({ id: 'h1', name: 'Pixel 1', enabled: true, layers: [{ id: 'a', name: 'Paint 1', kind: 'paint', raster: { cols: 1, rows: 1 } }] });
function mount() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  window.svgEditor = mkEditor();
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
  P.heightLayers = [patch()];
  P.layerOrder = null;
  initLayerStack();
  refreshEditorStack();
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const head = (key) => document.querySelector(`#editorLayerStackList [data-stack-key="${key}"] > .layer-card-head`)
  || document.querySelector(`#editorLayerStackList [data-stack-fixed="${key}"] > .layer-card-head`);
const toggles = (el) => [...el.querySelectorAll(':scope > [data-ed-tog]')].map((b) => b.dataset.edTog);
const tog = (id, key, sub = null) => $(`edStackTog_${id}_${edRowId(key, sub).slice('edStackRow_'.length)}`);
const layer = (id) => window.svgEditor._layers.find((l) => l.id === id);

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('the row toggles are the ⋯ entries declared `row` (one table)', () => {
  it('only stamp + colour declare a row icon; the ⋯ menu keeps both entries', () => {
    expect(EDITOR_ROW_MENU.filter((m) => m.row).map((m) => m.id)).toEqual(['stamp', 'colour']);
    mount();
    const item = stackItems().find((i) => i.key === 'layer:0');
    expect(rowMenuItems(rowSubject(item)).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']);
  });
  it('a Vector row has both icons (after the eye, before ⋯); a Lattice row both; a Pixel row and an STL row only stamp', () => {
    mount();
    for (const key of ['layer:0', 'layer:1']) {
      const h = head(key);
      expect(toggles(h), key).toEqual(['stamp', 'colour']);
      const kids = [...h.children];
      const eye = kids.findIndex((c) => c.matches('[data-ed-eye]')), first = kids.findIndex((c) => c.matches('[data-ed-tog]')), more = kids.findIndex((c) => c.matches('[data-ed-menu]'));
      expect(eye).toBeGreaterThanOrEqual(0);
      expect(first).toBe(eye + 1);
      expect(more).toBe(first + 2);
    }
    expect(toggles(head('height:h1'))).toEqual(['stamp']);
    expect(toggles(head('stl:s1'))).toEqual(['stamp']);
    // the Bricks row, the Wood frame row, the Thicken line and a Pixel paint layer have none
    expect(toggles(head('bricks'))).toEqual([]);
    expect(toggles(head('frame'))).toEqual([]);
    expect(document.querySelectorAll('#editorLayerStackList .ed-stack-line [data-ed-tog]').length).toBe(0);
    const paintRow = document.querySelector('#editorLayerStackList [data-stack-key="height:h1"] [data-ed-sub-row="a"]');
    expect(paintRow).toBeTruthy();
    expect(toggles(paintRow)).toEqual([]);
    // the sidebar's stack is unchanged: no row icons there
    expect(document.querySelectorAll('#layerStackList [data-ed-tog]').length).toBe(0);
  });
  it('each names itself (title + aria-label) and shows its state: on = pressed, off = dimmed + struck', () => {
    mount();
    const on = tog('stamp', 'layer:0'), off = tog('stamp', 'layer:5'), con = tog('colour', 'layer:0'), coff = tog('colour', 'layer:5');
    expect(on.getAttribute('aria-label')).toContain('Stamp into the surface (3D)');
    expect(on.title).toContain('Stamp into the surface (3D)');
    expect(con.getAttribute('aria-label')).toContain('Its own colours');
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(con.getAttribute('aria-pressed')).toBe('true');
    expect(coff.getAttribute('aria-pressed')).toBe('false');
    expect(on.classList.contains('is-off')).toBe(false);
    expect(off.classList.contains('is-off')).toBe(true);
    expect(off.querySelector('svg .ed-tog-strike')).toBeTruthy();
    expect(on.querySelector('svg .ed-tog-strike')).toBeNull();
  });
});

describe('a tap runs the ⋯ entry: the same field, one undo step, the state follows', () => {
  it('Vector: stamp flips carve, colour flips showColor -- one pushState each; the icon and the ⋯ menu follow', async () => {
    mount();
    const ed = window.svgEditor;
    tog('stamp', 'layer:0').click();
    await settle();
    expect(layer('0').carve).toBe(false);
    expect(ed.pushState).toHaveBeenCalledTimes(1);
    expect(tog('stamp', 'layer:0').getAttribute('aria-pressed')).toBe('false');
    const item = () => stackItems().find((i) => i.key === 'layer:0');
    const menuIcon = (id) => { const s = rowSubject(item()); return rowMenuItems(s).find((m) => m.id === id).icon(s); };
    expect(menuIcon('stamp')).toBe('☐'); // the ⋯ menu shows it unchecked
    tog('colour', 'layer:0').click();
    await settle();
    expect(layer('0').showColor).toBe(false);
    expect(ed.pushState).toHaveBeenCalledTimes(2);
    expect(tog('colour', 'layer:0').getAttribute('aria-pressed')).toBe('false');
    expect(menuIcon('colour')).toBe('☐');
    tog('stamp', 'layer:0').click();
    await settle();
    expect(layer('0').carve).toBe(true);
    expect(ed.pushState).toHaveBeenCalledTimes(3);
  });
  it('a field written elsewhere (the ⋯ entry itself) shows on the icon after a refresh', async () => {
    mount();
    const s = rowSubject(stackItems().find((i) => i.key === 'layer:0'));
    await EDITOR_ROW_MENU.find((m) => m.id === 'colour').run(s);
    refreshEditorStack();
    expect(tog('colour', 'layer:0').getAttribute('aria-pressed')).toBe('false');
  });
  it('Pixel: the stamp icon flips the patch\'s enabled (setHeightEnabled, as ⋯ > Stamp)', async () => {
    mount();
    tog('stamp', 'height:h1').click();
    for (let i = 0; i < 50 && P.heightLayers[0].enabled !== false; i++) await new Promise((r) => setTimeout(r, 10));
    expect(P.heightLayers[0].enabled).toBe(false);
    await settle();
    expect(tog('stamp', 'height:h1').getAttribute('aria-pressed')).toBe('false');
  });
  it('a tap never selects the row (the selection and the editor tab stay)', async () => {
    mount();
    await selectEditorRow('layer:1');
    const before = editorSelection();
    tog('stamp', 'layer:0').click();
    tog('colour', 'layer:0').click();
    await settle(); await settle();
    expect(editorSelection()).toEqual(before);
    expect(window.svgEditor._activeLayer).toBe('1');
    expect(document.querySelector('#editorLayerStackList [data-stack-key="layer:0"]').classList.contains('is-selected')).toBe(false);
  });
});
