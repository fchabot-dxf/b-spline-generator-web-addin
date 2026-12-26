/**
 * THE SIDEBAR'S REDUCED LAYERS TREE (owner 2026-12-23, "Reduced layer in main" = option A; main/layer-stack.js STACK_VIEWS
 * sidebar `tree`, `controls`, `memberToggles`): the main sidebar's Features list shows the SAME rows as the 2D editor's tree --
 *  - a generated Lattice is ONE feature row "Lattice N" whose layer rows are its kind layers (Nodes, Ties, Rails); display
 *    only: the stack's items, keys, stored order and placements are what they were; dragging the feature moves all three;
 *  - every row keeps its eye (a Pixel row too: stored on the patch, owner 2026-12-24); a feature tap selects it, a layer row selects that
 *    layer, and the selected row's settings are ONE card under the list (since 2026-12-24, the owner's mock); no Properties
 *    box in the sidebar;
 *  - each Lattice kind layer keeps the Stamp box its own card had (the card's head, its layer row selected).
 * Real shapes: the palette's own sidebar + editor drawer markup (initSidebarTabs + initLayerStack, as the app wires them), an
 * editor roster as the app keeps it after a Lattice Generate (editor-lattice-pattern.js _ensureKindLayers: the pattern on
 * Rails, Ties / Nodes pointing at it by patternOwner), a Pixel patch with two paint layers, the real Height panel module.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { stampIconSVG, paletteIconSVG } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import * as HP from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = () => new Promise((r) => setTimeout(r, 0));
const waitFor = async (test) => { for (let i = 0; i < 80 && !test(); i++) await new Promise((r) => setTimeout(r, 10)); };
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  try { localStorage.clear(); } catch (_) { /* none */ }
});

/** The roster after a Lattice Generate + a two-layer Vector + Bricks (as the app keeps them). */
function mkEditor() {
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2', nodes: '7' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '7', name: 'Nodes', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
  ];
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn() };
}
const pixel = () => ({ id: 'h1', name: 'Pixel 1', enabled: true, layers: [
  { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } },
  { id: 'b', name: 'Paint 2', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } }] });
/** The real sidebar + the real editor drawer markup, the stack wired over them (as the app does). */
function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = mkEditor();
  P.stlLayers = []; P.heightLayers = [pixel()]; P.layerOrder = null;
  initSidebarTabs(document);
  S.initLayerStack();
}
const cards = () => [...$('layerStackList').children];
const card = (key) => cards().find((c) => c.dataset.stackKey === key);
const lattice = () => cards().filter((c) => c.dataset.stackType === 'lattice');
const subNames = (c) => [...c.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub-name')].map((n) => n.textContent);
const ready = async () => { await waitFor(() => !!$('layerStackList').childElementCount); await settle(); await settle(); };

describe('a generated Lattice is ONE feature row in the sidebar, its kind layers its layer rows (display only)', () => {
  it('one "Lattice 1" row; opened, its layer rows read Nodes, Ties, Rails (top first); nothing stored changes', async () => {
    mount();
    await ready();
    expect(lattice()).toHaveLength(1);
    const row = lattice()[0];
    expect(row.querySelector(':scope > .layer-card-head .layer-card-title').textContent).toBe('Lattice 1');
    expect($('layerStackSummary').textContent).toBe('4'); // Pixel, Bricks, Lattice, Vector (the editor tree's count): "Features 4"
    row.querySelector('.layer-card-name').click();
    expect(subNames(lattice()[0])).toEqual(['Nodes', 'Ties', 'Rails']);
    // display only: the stack still holds the three kind layers as its own items, the drop keys are the editor's
    expect(S.stackItems().filter((i) => i.type === 'lattice').map((i) => i.key)).toEqual(['layer:1', 'layer:2', 'layer:7']);
    expect(P.layerOrder).toBeNull();
    expect(S.stackSequence($('layerStackList'))).toEqual(S.stackSequence($('editorLayerStackList')));
    expect(S.stackSequence($('layerStackList')).filter((k) => /^layer:[127]$/.test(k))).toEqual(['layer:1', 'layer:2', 'layer:7']);
  });
  it('the rows are the editor tree\'s: feature > layer, the same features in the same order, no shape rows', async () => {
    mount();
    await ready();
    const tops = (list) => [...$(list).children].map((c) => c.querySelector(':scope > .layer-card-head .layer-card-title').textContent);
    S.refreshEditorStack();
    expect(tops('layerStackList')).toEqual(tops('editorLayerStackList'));
    lattice()[0].querySelector('.layer-card-name').click();
    expect(document.querySelectorAll('#layerStackList .ed-stack-sub .ed-stack-subs').length).toBe(0);
    expect(document.querySelectorAll('#layerStackList #editorLayerProps, #layerStackList .ed-props').length).toBe(0); // no Properties box
  });
  it('dragging the Lattice feature above the Thicken line moves all three kind layers (one drop)', async () => {
    mount();
    await ready();
    const pe = (el, type, clientY) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: 5, clientY }));
    cards().forEach((c, i) => { c.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40, height: 40, left: 0, right: 300, width: 300 }); });
    const at = cards().indexOf(lattice()[0]), line = cards().findIndex((c) => c.dataset.stackKey === S.THICKEN_LINE_KEY);
    const h = lattice()[0].querySelector('.layer-card-name');
    pe(h, 'pointerdown', at * 40 + 10);
    await new Promise((r) => setTimeout(r, S.ROW_DRAG.holdMs + 20));
    pe(h, 'pointermove', line * 40 + 5); // above the line: top-only detail
    pe(h, 'pointerup', line * 40 + 5);
    await waitFor(() => window.svgEditor._layers.find((l) => l.id === '7').placement === 'afterBack');
    expect(['1', '2', '7'].map((id) => window.svgEditor._layers.find((l) => l.id === id).placement)).toEqual(['afterBack', 'afterBack', 'afterBack']);
    expect(window.svgEditor._layers.find((l) => l.id === '0').placement).toBeUndefined();
  });
});

// since 2026-12-24 the settings are ONE card under the list (#layerStackCard): the selected row's
const below = () => $('layerStackCard').querySelector('[data-card-key]');
describe('the settings in the card under the list: a feature tap selects it, a layer row selects that layer', () => {
  it('the Lattice row selected shows its card (summary; no Edit in 2D, it mirrors the region panels); a kind row makes that layer active and the card edits it', async () => {
    mount();
    await ready();
    lattice()[0].querySelector('.layer-card-name').click();
    const open = lattice()[0];
    expect(open.classList.contains('is-selected')).toBe(true);
    expect(open.querySelector('.layer-card-name').getAttribute('aria-pressed')).toBe('true');
    expect(below().dataset.cardKey).toBe('layer:1');
    expect(below().querySelector('.layer-card-door')).toBeNull(); // Fred 2026-12-25: a Lattice card has no "Edit in 2D"
    expect(window.svgEditor._activeLayer).toBe('1');
    $(S.STACK_VIEWS.sidebar.rowId('layer:1', '2')).click();
    await waitFor(() => window.svgEditor._activeLayer === '2');
    expect(window.svgEditor._activeLayer).toBe('2');
    expect(below().dataset.cardKey).toBe('layer:1'); // still the Lattice's card, on its Ties layer
    expect(below().querySelector('.layer-card-detail-name').textContent).toBe('Ties');
    expect($(S.STACK_VIEWS.sidebar.rowId('layer:1', '2')).closest('.ed-stack-sub').classList.contains('is-selected')).toBe(true);
    // the card's Strength edits the selected kind layer only (as the Ties card did)
    const n = $(S.cardRowId('strength', 'layer:1', 'number'));
    n.value = '50';
    n.dispatchEvent(new Event('change', { bubbles: true }));
    const strengths = Object.fromEntries(window.svgEditor._layers.map((l) => [l.id, l.strength]));
    expect(strengths['2']).toBeDefined();
    expect(strengths['1']).toBeUndefined();
    expect(strengths['7']).toBeUndefined();
  });
  it('a kind layer\'s key opened from elsewhere (the job timeline, the board) opens the Lattice card on that layer', async () => {
    mount();
    await ready();
    expect(S.openLayerStackItem('layer:7')).toBe(true);
    expect(S.openStackKey()).toBe('layer:1');
    expect(window.svgEditor._activeLayer).toBe('7');
    expect(lattice()[0].classList.contains('sub-selected')).toBe(true);
    expect(below().querySelector('.layer-card-detail-name').textContent).toBe('Nodes');
  });
  // the Stamp box moved from the layer row to the card's head (the owner's mock 2026-12-23: rows carry the eye only)
  it('each kind layer keeps its own Stamp box (the card head, its layer selected): Ties off leaves Rails and Nodes stamped', async () => {
    mount();
    await ready();
    lattice()[0].querySelector('.layer-card-name').click();
    $(S.STACK_VIEWS.sidebar.rowId('layer:1', '2')).click();
    await waitFor(() => window.svgEditor._activeLayer === '2');
    expect($('layerStackCardStamp')).toBeNull(); // no Stamp checkbox: the row's icon toggle replaced it (Fred 2026-12-26)
    const box = () => $(`${S.STACK_VIEWS.sidebar.eyeId('layer:1', '2')}_stamp`);
    expect(box().getAttribute('aria-pressed')).toBe('true');
    box().click();
    await waitFor(() => window.svgEditor._layers.find((l) => l.id === '2').carve === false);
    expect(['1', '2', '7'].map((id) => window.svgEditor._layers.find((l) => l.id === id).carve)).toEqual([true, false, true]);
    await waitFor(() => box().getAttribute('aria-pressed') === 'false');
    expect(box().getAttribute('aria-pressed')).toBe('false');
  });
});

describe('every row has an eye, the Pixel row too (stored on the patch)', () => {
  it('feature rows and layer rows carry an eye; the Pixel eye hides the patch (visible:false on its record)', async () => {
    mount();
    await ready();
    const eye = (key) => card(key).querySelector(':scope > .layer-card-head [data-ed-eye]');
    for (const key of ['height:h1', 'bricks', 'layer:1', 'layer:0']) expect(eye(key), key).toBeTruthy();
    card('height:h1').querySelector('.layer-card-name').click();
    expect(card('height:h1').querySelectorAll('.ed-stack-sub [data-ed-eye]').length).toBe(2);
    await waitFor(() => !!eye('height:h1'));
    const before = JSON.stringify(P.heightLayers);
    eye('height:h1').click();
    await waitFor(() => !HP.isPatchShown('h1'));
    expect(HP.isPatchShown('h1')).toBe(false);
    await waitFor(() => eye('height:h1').getAttribute('aria-pressed') === 'false');
    expect(eye('height:h1').getAttribute('aria-pressed')).toBe('false');
    expect(card('height:h1').classList.contains('is-selected')).toBe(true); // the eye selects / unselects nothing
    expect(P.heightLayers.find((r) => r.id === 'h1').visible).toBe(false);
    eye('height:h1').click();
    await waitFor(() => HP.isPatchShown('h1'));
    expect(HP.isPatchShown('h1')).toBe(true);
    expect(JSON.stringify(P.heightLayers)).toBe(before);
  });
  // owner 2026-12-24 "Hidden layers shouldn't be carved": an eye tap re-carves, so the loading card comes first (AGENTS.md:
  // a loading card before any long work). MEASURED (matrix blind, phone CPU x4): the Bricks eye blocked 213 ms before
  // the rebuild's card, and wrote each brick layer on its own (N commits, N rebuilds queued, N undo steps)
  it('an eye tap puts the card on screen BEFORE its write; the Bricks eye hides every brick layer in ONE commit', async () => {
    mount();
    const card0 = HTML.slice(HTML.indexOf('<div id="loading-stage"'), HTML.indexOf('</div>', HTML.indexOf('<div id="loading-stage"')) + 6);
    if (!$('loading-stage')) document.body.insertAdjacentHTML('beforeend', card0); // the app's own card markup
    window.svgEditor._layers.push({ id: '8', name: 'Wall 2', visible: true, carve: true, depth: 0.125, brickKind: 'wall' });
    S.refreshLayerStack();
    await ready();
    const paints = [];
    setPaintScheduler((fn) => paints.push(fn));
    try {
      const ed = window.svgEditor, wall = () => ed._layers.filter((l) => l.brickKind);
      expect(wall()).toHaveLength(2);
      card('bricks').querySelector(':scope > .layer-card-head [data-ed-eye]').click();
      expect($('loading-stage').hidden).toBe(false); // the card is up ...
      expect($('loading-stage').dataset.stage).toBe(S.EYE_STAGE);
      expect(wall().map((l) => l.visible)).toEqual([true, true]); // ... and nothing written yet: the write waits for its paint
      expect(ed._notifyChange).not.toHaveBeenCalled();
      expect(paints.length).toBeGreaterThan(0);
      while (paints.length) paints.shift()();
      expect(wall().map((l) => l.visible)).toEqual([false, false]);
      expect(ed._notifyChange).toHaveBeenCalledTimes(1); // one commit = one rebuild
      expect(ed.pushState).toHaveBeenCalledTimes(1); // one undo step
    } finally { setPaintScheduler(null); }
  });
  it('the sidebar\'s eye ids are its own (both lists are in the page: no id twice)', async () => {
    mount();
    await ready();
    S.refreshEditorStack();
    // every feature row AND every layer row carries an eye (the owner's mock 2026-12-23), never the Wood frame / Thicken line
    const rows = document.querySelectorAll('#layerStackList [data-stack-type] > .layer-card-head, #layerStackList .ed-stack-sub');
    expect(rows.length).toBeGreaterThan(4);
    for (const r of rows) expect(r.querySelector('[data-ed-eye]'), r.textContent).toBeTruthy();
    expect(document.querySelectorAll('#layerStackList [data-ed-eye]').length).toBe(rows.length);
    const ids = [...document.querySelectorAll('[data-ed-eye]')].map((b) => b.id);
    expect(ids.length).toBeGreaterThan(8);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// Fred 2026-12-26 ("in main it's better on every feature or layer"; "same icon as in editor"): the Stamp and Colour are ICON
// toggles after the eye on the feature rows and the layer rows (STACK_VIEWS sidebar rowToggles); the card head's Stamp checkbox is gone
describe('the sidebar rows carry Stamp and Colour icon toggles', () => {
  const head = (key) => card(key).querySelector(':scope > .layer-card-head');
  const togs = (n) => [...n.querySelectorAll('[data-row-entry]')].map((b) => b.dataset.rowEntry);
  it('a Vector feature row and its layer rows show stamp + colour (the same svg as the editor), no Stamp checkbox in the card', async () => {
    mount();
    await ready();
    expect(togs(head('layer:0'))).toEqual(['stamp', 'colour']);
    card('layer:0').querySelector('.layer-card-name').click();
    const sub = [...card('layer:0').querySelectorAll('.ed-stack-sub')].find((n) => n.querySelector('[data-row-entry]'));
    expect(sub).toBeTruthy();
    expect(togs(sub)).toEqual(['stamp', 'colour']);
    const tmp = document.createElement('div'); // the editor's own icon functions drew them (same markup, as the DOM reads it back)
    tmp.innerHTML = stampIconSVG(true);
    expect(head('layer:0').querySelector('[data-row-entry="stamp"]').innerHTML).toBe(tmp.innerHTML);
    tmp.innerHTML = paletteIconSVG(true);
    expect(head('layer:0').querySelector('[data-row-entry="colour"]').innerHTML).toBe(tmp.innerHTML);
    expect(head('layer:0').querySelector('[data-row-entry="stamp"] svg path[d^="M14 13V8.5"]')).toBeTruthy(); // a real stamp
    expect(document.querySelector('#layerStackList input[type="checkbox"].layer-card-enable, #layerStackCard #layerStackCardStamp')).toBeNull();
  });
  it('tapping a layer row\'s Colour flips its showColor, Stamp flips its carve; the toggle shows it', async () => {
    mount();
    await ready();
    const id = S.STACK_VIEWS.sidebar.eyeId('layer:1', '2');
    lattice()[0].querySelector('.layer-card-name').click();
    const lay = (i) => window.svgEditor._layers.find((l) => l.id === i);
    $(`${id}_colour`).click();
    await waitFor(() => lay('2').showColor === false);
    expect(lay('2').showColor).toBe(false);
    await waitFor(() => $(`${id}_colour`).getAttribute('aria-pressed') === 'false');
    expect($(`${id}_colour`).querySelector('svg .ed-tog-strike')).toBeTruthy();
    $(`${id}_stamp`).click();
    await waitFor(() => lay('2').carve === false);
    expect(lay('2').carve).toBe(false);
    expect(lay('1').carve).toBe(true);
  });
});
