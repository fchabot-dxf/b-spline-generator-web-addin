/**
 * THE SIDEBAR TAKES THE 2D EDITOR'S LIST (owner 2026-12-24: "you kept the feature layer panels styled like the others while
 * I'm asking to integrate the frame we made in 2D editor"; the approved mock 2026-12-23): main/layer-stack.js STACK_VIEWS
 * sidebar is a declared variant of the editor's list -- ONE row builder (stackCard), ONE stylesheet (.ed-stack[data-list-style]):
 *  - the same row markup and classes as the editor's list, feature rows AND layer rows, an eye on every row;
 *  - a tap SELECTS a row; the selected row's settings are ONE card UNDER the list frame (#layerStackCard), never in a row;
 *  - the card's "Edit in 2D" opens the editor on that row / layer;
 *  - rename / add a layer stay in the editor (the row menu is the editor's, less those two; Delete is in both);
 *  - the Thicken line is the same striped row and still drags;
 *  - nothing stored changes by showing or picking (a saved board lays and carves as before).
 * Real shapes: the palette's own sidebar + editor drawer markup (initSidebarTabs + initLayerStack, as the app wires them), an
 * editor roster as the app keeps it after a Lattice Generate, a two-layer Vector, Bricks, a Pixel with two paint layers.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { getEditorTab, setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove());
  try { localStorage.clear(); } catch (_) { /* none */ }
  setEditorTab('artwork');
});

function mkEditor() {
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2', nodes: '7' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '7', name: 'Nodes', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
  ];
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn(), open: vi.fn() };
}
const pixel = () => ({ id: 'h1', name: 'Pixel 1', enabled: true, layers: [
  { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } },
  { id: 'b', name: 'Paint 2', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } }] });
function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = mkEditor();
  P.stlLayers = []; P.heightLayers = [pixel()]; P.layerOrder = null;
  initSidebarTabs(document);
  S.initLayerStack();
  S.refreshEditorStack();
}
const rows = (list) => [...$(list).children];
const row = (list, key) => rows(list).find((c) => c.dataset.stackKey === key || c.dataset.stackFixed === key);
const side = (key) => row('layerStackList', key);
const ed = (key) => row('editorLayerStackList', key);
const below = () => $('layerStackCard').querySelector('[data-card-key]');

/** A row's markup as data: each element's tag, classes and data-* names, in order -- not its ids (each list has its own),
 *  not its state (selected, folded, hidden), not the editor-only extras (its preview slot, its Lock toggle). */
const STATE = new Set(['is-selected', 'sub-selected', 'subs-open', 'is-eye-off', 'is-held', 'collapsed', 'lucide-chevron-down', 'lucide-chevron-right']); // the chevron's drawing says open / folded
function shape(node) {
  const out = [];
  const walk = (n) => {
    if (n.nodeType !== 1 || n.classList.contains('ed-stack-thumb') || n.classList.contains('ed-stack-tog')) return;
    out.push([n.tagName, [...n.classList].filter((c) => !STATE.has(c)).sort().join('.'), n.getAttributeNames().filter((a) => a.startsWith('data-')).sort().join(',')].join(' '));
    for (const c of n.children) walk(c);
  };
  walk(node);
  return out;
}

describe('the sidebar list IS the editor\'s list (one builder, one stylesheet)', () => {
  it('every row -- the Wood frame, the Thicken line, each feature and its layer rows -- has the editor row\'s markup and classes', () => {
    mount();
    // open every feature's layer rows in both lists (the chevron), so the inner rows are compared too
    for (const list of ['layerStackList', 'editorLayerStackList']) for (const c of $(list).querySelectorAll('[data-ed-caret][aria-expanded="false"]')) c.click();
    const keys = rows('editorLayerStackList').map((c) => c.dataset.stackKey || c.dataset.stackFixed);
    expect(rows('layerStackList').map((c) => c.dataset.stackKey || c.dataset.stackFixed)).toEqual(keys);
    expect(keys).toEqual(expect.arrayContaining(['frame', S.THICKEN_LINE_KEY, 'layer:0', 'layer:1', 'bricks', 'height:h1']));
    for (const key of keys) expect(shape(side(key)), key).toEqual(shape(ed(key)));
    // the frame around them: the editor list's own container style (.ed-stack[data-list-style], the compact rows)
    expect($('layerStackPane').classList.contains('ed-stack')).toBe(true);
    expect($('layerStackPane').dataset.listStyle).toBe(S.STACK_VIEWS.sidebar.listStyle);
    expect($('layerStackPane').contains($('layerStackList')) && $('layerStackPane').contains($('layerStackAddGrid'))).toBe(true);
    expect($('layerStackTitle').textContent).toBe('Features');
  });
  it('layer rows exist with eyes: the Lattice\'s kind layers, the Vector\'s two layers, the Pixel\'s paint layers; an eye hides its row\'s layer and greys its name', async () => {
    mount();
    for (const c of $('layerStackList').querySelectorAll('[data-ed-caret][aria-expanded="false"]')) c.click();
    const subs = (key) => [...side(key).querySelectorAll('.ed-stack-sub')];
    expect(subs('layer:1').map((r) => r.querySelector('.ed-stack-sub-name').textContent)).toEqual(['Nodes', 'Ties', 'Rails']);
    expect(subs('layer:0')).toHaveLength(2);
    expect(subs('height:h1')).toHaveLength(2);
    for (const key of ['layer:1', 'layer:0', 'height:h1', 'bricks']) {
      expect(side(key).querySelector(':scope > .layer-card-head [data-ed-eye]'), key).toBeTruthy();
      for (const r of subs(key)) expect(r.querySelector('[data-ed-eye]'), `${key} ${r.textContent}`).toBeTruthy();
    }
    const ties = subs('layer:1')[1];
    ties.querySelector('[data-ed-eye]').click();
    await settle();
    expect(window.svgEditor._layers.find((l) => l.id === '2').visible).toBe(false);
    const tiesNow = [...side('layer:1').querySelectorAll('.ed-stack-sub')][1];
    expect(tiesNow.classList.contains('is-eye-off')).toBe(true);
    expect(tiesNow.querySelector('[data-ed-eye]').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('a tap selects; the selected row\'s card sits UNDER the list frame', () => {
  it('a layer row tapped: ONE card after the list frame (never inside it), headed "<layer> · <feature>", its settings (a Lattice has no "Edit in 2D": its card mirrors the region panels)', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('layer:1', '2')).click(); // Ties, in the Lattice
    await settle();
    expect(side('layer:1').querySelector('.ed-stack-sub.is-selected .ed-stack-sub-name').textContent).toBe('Ties');
    expect($('layerStackCard').querySelectorAll('[data-card-key]')).toHaveLength(1);
    expect(below().dataset.cardKey).toBe('layer:1');
    expect(below().querySelector('.layer-card-detail-name').textContent).toBe('Ties');
    // (the layer-card redesign 2026-12-26: "Feature · Lattice" on top, "Layer · Ties" below)
    expect(below().querySelector('.layer-card-feature .layer-card-feature-name').textContent).toBe('Lattice 1'); // its name (2026-12-29)
    expect(below().querySelector('.layer-card-layer .layer-card-detail-name').textContent).toBe('Ties');
    expect(below().querySelectorAll('[data-card-row-wrap]').length).toBeGreaterThan(0); // its setting rows
    // Fred 2026-12-25 (lattice = regions): no "Edit in 2D" door on a Lattice card -- everything is in the card
    expect(below().querySelector('.layer-card-edit2d')).toBeNull();
    // under the frame, not in it: the list holds rows only
    // Fred 2026-12-25 (main sidebar): the card hangs from the list frame -- in its pane, right after the list, never in it
    expect($('layerStackList').contains(below())).toBe(false);
    expect($('layerStackList').nextElementSibling).toBe($('layerStackCard'));
    expect(below().classList.contains('layer-card-attached')).toBe(true);
    expect($('layerStackList').querySelector('.layer-card-body, [data-card-row-wrap], .layer-card-door')).toBeNull();
    // another row: the one card follows it
    side('bricks').querySelector('.layer-card-name').click();
    await settle();
    expect($('layerStackCard').querySelectorAll('[data-card-key]')).toHaveLength(1);
    expect(below().dataset.cardKey).toBe('bricks');
    expect(side('layer:1').classList.contains('is-selected')).toBe(false);
  });
  it('"Edit in 2D" opens the editor on that row\'s tab with that layer selected', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('layer:0', '6')).click(); // Layer 2, in the Vector (a Lattice card has no door)
    await settle();
    expect(below().querySelector('.layer-card-edit2d').textContent).toBe(S.SIDEBAR_CARD.edit2d);
    below().querySelector('.layer-card-edit2d').click();
    await vi.waitFor(() => expect($('svgEditorModal').style.display).toBe('flex'), { timeout: 5000 }); // the editor opens in ~1.2 s on slower PCs (ASUS test node, 3/3 fails at the default 1 s)
    await settle();
    expect(getEditorTab()).toBe('artwork');
    expect(S.editorSelection()).toEqual({ key: 'layer:0', sub: '6' });
    expect(window.svgEditor._activeLayer).toBe('6');
  });
  it('showing, picking every row and layer row, folding the card: nothing stored changes (a saved board lays as before)', async () => {
    mount();
    const before = JSON.stringify([window.svgEditor._layers, P.heightLayers, P.stlLayers, P.layerOrder]);
    for (const c of $('layerStackList').querySelectorAll('[data-ed-caret][aria-expanded="false"]')) c.click();
    const picks = [...$('layerStackList').querySelectorAll('[data-ed-select], [data-stack-line]')].map((b) => b.id);
    expect(picks.length).toBeGreaterThan(8);
    for (const id of picks) { $(id)?.click(); await settle(); expect(below(), id).toBeTruthy(); }
    $('layerStackCardHead').click(); // fold (the card's first section: the Thicken card's own, a feature's feature block)
    expect($('layerStackCardHead').closest('.panel').classList.contains('collapsed')).toBe(true);
    $('layerStackCardHead').click();
    window.svgEditor._activeLayer = '0'; // the pick moved it (UI state, never saved): back as it was for the compare
    expect(JSON.stringify([window.svgEditor._layers, P.heightLayers, P.stlLayers, P.layerOrder])).toBe(before);
    expect(window.svgEditor.pushState).not.toHaveBeenCalled();
  });
});

describe('rename / add a layer stay in the editor (Delete is in both menus)', () => {
  it('no rename box, trash or add-layer control in the sidebar; its row menu is the editor\'s, less those three', async () => {
    mount();
    for (const c of $('layerStackList').querySelectorAll('[data-ed-caret][aria-expanded="false"]')) c.click();
    side('layer:0').querySelector('.layer-card-name').click();
    await settle();
    expect(document.querySelectorAll('.cad-sidebar .layer-card-del, .cad-sidebar .ed-stack-rename, .cad-sidebar [data-stack-del], .cad-sidebar #editorLayerProps')).toHaveLength(0);
    const ids = (V) => S.rowMenuEntries('layer:0', null, V).map((m) => m.id);
    expect(ids(S.STACK_VIEWS.editor)).toEqual(expect.arrayContaining(['rename', 'addLayer', 'delete']));
    expect(ids(S.STACK_VIEWS.sidebar)).toEqual(ids(S.STACK_VIEWS.editor).filter((id) => !['rename', 'addLayer'].includes(id)));
    // the real menu: a right-click on a sidebar row draws the editor's popover with those entries only
    side('layer:0').querySelector('.layer-card-name').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    await vi.waitFor(() => expect(document.querySelector('.context-menu-popover')).toBeTruthy());
    const labels = [...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((n) => n.textContent);
    expect(labels.length).toBe(ids(S.STACK_VIEWS.sidebar).length);
    expect(labels.join('|')).not.toMatch(/Rename|Add layer/);
    expect(labels).toContain('Delete'); // owner 2026-12-27: features can't be deleted in Easy
  });
});

describe('the Thicken line: the same striped row, still dragged across the features', () => {
  it('owner 2026-12-24 (editor icon audit 2): its icon is Lucide unfold-vertical (was the chain emoji), in the editor list and the sidebar', () => {
    mount();
    for (const r of [side(S.THICKEN_LINE_KEY), ed(S.THICKEN_LINE_KEY)]) {
      const icon = r.querySelector('.layer-thicken-icon');
      expect(icon).toBeTruthy();
      expect(icon.querySelector('svg.lucide-unfold-vertical')).toBeTruthy();
      expect(r.textContent).not.toContain('\u26d3');
    }
  });
  it('its markup is the editor line\'s; its handle dragged under the top feature makes that feature top-only (one drop)', async () => {
    mount();
    expect(shape(side(S.THICKEN_LINE_KEY))).toEqual(shape(ed(S.THICKEN_LINE_KEY)));
    const list = () => rows('layerStackList');
    list().forEach((c, i) => { c.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40, height: 40, left: 0, right: 300, width: 300 }); });
    const at = list().findIndex((c) => c.dataset.stackKey === S.THICKEN_LINE_KEY);
    const next = list()[at + 1].dataset.stackKey; // the feature right under the line
    const h = side(S.THICKEN_LINE_KEY).querySelector('.layer-card-handle');
    const pe = (type, y) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, clientX: 5, clientY: y }));
    pe('pointerdown', at * 40 + 10); pe('pointermove', (at + 1) * 40 + 30); pe('pointerup', (at + 1) * 40 + 30);
    // the drop is async (applyStackDrop awaits the moved feature's own setPlacement -- a lazy module import, slower under
    // load): the order is the same every run, only WHEN it lands varies -- wait for the editor's list to show it, not a tick count
    const edKeys = () => rows('editorLayerStackList').map((c) => c.dataset.stackKey || c.dataset.stackFixed);
    await vi.waitFor(() => expect(edKeys().indexOf(next)).toBeLessThan(edKeys().indexOf(S.THICKEN_LINE_KEY)), { timeout: 5000 });
    const keys = list().map((c) => c.dataset.stackKey || c.dataset.stackFixed);
    expect(keys.indexOf(next)).toBeLessThan(keys.indexOf(S.THICKEN_LINE_KEY)); // the feature is now above the line
    expect(S.stackSequence($('layerStackList'))).toEqual(S.stackSequence($('editorLayerStackList'))); // both lists agree
  });
});
