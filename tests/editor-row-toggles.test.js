/**
 * EDITOR ROW TOGGLES (Fred 2026-11-30: "the vector feature lost its color vs stamp toggles per layers" -> "add the toggle on
 * the layers"): the ⋯ menu's 'stamp' and 'colour' entries (main/layer-stack.js EDITOR_ROW_MENU, declared `row`) show as
 * toggles. Since the editor TREE (owner 2026-12-23: "Everything that is today in the row's ⋯ menu moves here; the ⋯ goes away
 * from the rows") they are the selected row's PROPERTIES toggles (EDITOR_TREE props, #editorLayerProps), right after its
 * Name; a row keeps only its eye. A tap runs the ⋯ entry's own `run` (one write path, one undo step), its state follows the
 * field, and it never changes the selection.
 * Real shapes: the editor roster as the app keeps it (Vector / Lattice layers, brick parts), a Pixel (height) patch record,
 * an STL record, the real stack builder.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initLayerStack, refreshEditorStack, editorSelection, selectEditorRow, rowMenuItems, rowSubject, stackItems,
  EDITOR_ROW_MENU, _resetLayerStackForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';

const $ = (id) => document.getElementById(id);
const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div id="editorLayerStackTree"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div></div><div id="editorLayerProps"></div><div id="editorDrawerBody"></div></div></div>';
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
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn() };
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
const toggles = () => [...document.querySelectorAll('#editorLayerProps [data-ed-prop][aria-pressed]')].map((b) => b.dataset.edProp);
const tog = (id) => $(`edProps_${id}`);
const layer = (id) => window.svgEditor._layers.find((l) => l.id === id);
const waitFor = async (test) => { for (let i = 0; i < 60 && !test(); i++) await new Promise((r) => setTimeout(r, 10)); };

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('the toggles are the ⋯ entries declared `row` (one table), shown in the Properties', () => {
  it('stamp + colour + lock declare a row toggle; the tree rows carry the eye, Stamp, Colour and Lock (owner 2026-12-26); stamp / colour also sit in the bar', () => {
    expect(EDITOR_ROW_MENU.filter((m) => m.row).map((m) => m.id)).toEqual(['stamp', 'colour', 'lock']);
    mount();
    const item = stackItems().find((i) => i.key === 'layer:0');
    expect(rowMenuItems(rowSubject(item)).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']);
    expect(document.querySelectorAll('#editorLayerStackList [data-ed-tog], #editorLayerStackList [data-ed-menu]').length).toBe(0);
    const head = document.querySelector('#editorLayerStackList [data-stack-key="layer:0"] > .layer-card-head');
    expect(head.querySelector('[data-ed-eye]')).toBeTruthy();
    expect([...head.querySelectorAll('[data-row-entry]')].map((b) => b.dataset.rowEntry)).toEqual(['stamp', 'colour', 'lock']); // owner 2026-12-26: stamp + colour as row icon toggles too ("like stamp")
    // the sidebar's stack is unchanged: no lock, no bar there
    expect(document.querySelectorAll('#layerStackList [data-ed-tog], #layerStackList [data-ed-prop], #layerStackList [data-row-entry="lock"]').length).toBe(0);
  });
  it('a Vector row: both, after its + Layer; a Lattice: both; a Pixel and a Mesh: Stamp only; Bricks, the Wood frame, a paint layer: none', async () => {
    mount();
    await selectEditorRow('layer:0');
    expect(toggles()).toEqual(['stamp', 'colour']);
    const kids = [...$('edPropsActions').children].map((b) => b.dataset.edProp);
    expect(kids).toEqual(['addLayer', 'stamp', 'colour', 'delete']); // no Name box, no Lock (the row has it)
    await selectEditorRow('layer:1');
    expect(toggles()).toEqual(['stamp', 'colour']);
    await selectEditorRow('height:h1');
    expect(toggles()).toEqual(['stamp']);
    await selectEditorRow('stl:s1');
    expect(toggles()).toEqual(['stamp']);
    await selectEditorRow('bricks');
    expect(toggles()).toEqual([]);
    await selectEditorRow('frame');
    expect(toggles()).toEqual([]);
    await selectEditorRow('height:h1', 'a');
    expect(toggles()).toEqual([]);
  });
  it('each names itself (title + aria-label) and shows its state: on = pressed, off = dimmed + struck', async () => {
    mount();
    await selectEditorRow('layer:0');
    expect(tog('stamp').getAttribute('aria-label')).toBe('Stamp into the surface (3D)');
    expect(tog('stamp').title).toContain('Stamp into the surface (3D)');
    expect(tog('colour').getAttribute('aria-label')).toBe('Its own colours');
    expect(tog('stamp').getAttribute('aria-pressed')).toBe('true');
    expect(tog('colour').getAttribute('aria-pressed')).toBe('true');
    expect(tog('stamp').classList.contains('is-off')).toBe(false);
    expect(tog('stamp').querySelector('svg .ed-tog-strike')).toBeNull();
    await selectEditorRow('layer:5');
    expect(tog('stamp').getAttribute('aria-pressed')).toBe('false');
    expect(tog('colour').getAttribute('aria-pressed')).toBe('false');
    expect(tog('stamp').classList.contains('is-off')).toBe(true);
    expect(tog('stamp').querySelector('svg .ed-tog-strike')).toBeTruthy();
  });
});

describe('the ROW toggles (editor tree line)', () => {
  const rowTog = (key, id) => document.querySelector(`#editorLayerStackList [data-stack-key="${key}"] > .layer-card-head [data-row-entry="${id}"]`);
  it('a Vector layer row: tapping its colour toggle flips showColor, stamp flips carve; no select; state follows', async () => {
    mount();
    await selectEditorRow('layer:5');
    const before = editorSelection();
    expect(rowTog('layer:0', 'colour').getAttribute('aria-pressed')).toBe('true');
    rowTog('layer:0', 'colour').click();
    await waitFor(() => layer('0').showColor === false); await settle();
    expect(layer('0').showColor).toBe(false);
    expect(rowTog('layer:0', 'colour').getAttribute('aria-pressed')).toBe('false');
    expect(rowTog('layer:0', 'colour').querySelector('svg .ed-tog-strike')).toBeTruthy();
    rowTog('layer:0', 'stamp').click();
    await waitFor(() => layer('0').carve === false); await settle();
    expect(layer('0').carve).toBe(false);
    expect(rowTog('layer:0', 'stamp').classList.contains('is-off')).toBe(true);
    expect(editorSelection()).toEqual(before);
  });
});

describe('a tap runs the ⋯ entry: the same field, one undo step, the state follows', () => {
  it('Vector: stamp flips carve, colour flips showColor -- one pushState each; the toggle and the ⋯ entry follow', async () => {
    mount();
    await selectEditorRow('layer:0');
    const ed = window.svgEditor;
    ed.pushState.mockClear();
    tog('stamp').click();
    await waitFor(() => layer('0').carve === false); await settle();
    expect(layer('0').carve).toBe(false);
    expect(ed.pushState).toHaveBeenCalledTimes(1);
    expect(tog('stamp').getAttribute('aria-pressed')).toBe('false');
    const item = () => stackItems().find((i) => i.key === 'layer:0');
    const menuIcon = (id) => { const s = rowSubject(item()); return rowMenuItems(s).find((m) => m.id === id).icon(s); };
    expect(menuIcon('stamp')).toBe('☐'); // the ⋯ entry reads it unchecked
    tog('colour').click();
    await waitFor(() => layer('0').showColor === false); await settle();
    expect(layer('0').showColor).toBe(false);
    expect(ed.pushState).toHaveBeenCalledTimes(2);
    expect(tog('colour').getAttribute('aria-pressed')).toBe('false');
    expect(menuIcon('colour')).toBe('☐');
    tog('stamp').click();
    await waitFor(() => layer('0').carve === true); await settle();
    expect(layer('0').carve).toBe(true);
    expect(ed.pushState).toHaveBeenCalledTimes(3);
  });
  it('a field written elsewhere (the ⋯ entry itself) shows on the toggle after a refresh', async () => {
    mount();
    await selectEditorRow('layer:0');
    const s = rowSubject(stackItems().find((i) => i.key === 'layer:0'));
    await EDITOR_ROW_MENU.find((m) => m.id === 'colour').run(s);
    refreshEditorStack();
    expect(tog('colour').getAttribute('aria-pressed')).toBe('false');
  });
  it('Pixel: the Stamp toggle flips the patch\'s enabled (setHeightEnabled, as ⋯ > Stamp)', async () => {
    mount();
    await selectEditorRow('height:h1');
    tog('stamp').click();
    await waitFor(() => P.heightLayers[0].enabled === false);
    expect(P.heightLayers[0].enabled).toBe(false);
    await waitFor(() => tog('stamp') && tog('stamp').getAttribute('aria-pressed') === 'false');
    expect(tog('stamp').getAttribute('aria-pressed')).toBe('false');
  });
  it('a tap never changes the selection (the row and the editor tab stay)', async () => {
    mount();
    await selectEditorRow('layer:5');
    const before = editorSelection();
    tog('stamp').click();
    await settle();
    tog('colour').click();
    await settle(); await settle();
    expect(editorSelection()).toEqual(before);
    expect(window.svgEditor._activeLayer).toBe('5');
    expect(document.querySelector('#editorLayerStackList [data-stack-key="layer:5"]').classList.contains('is-selected')).toBe(true);
  });
});
