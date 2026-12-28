/**
 * BOTH LISTS (the main sidebar's and the editor's): a tap on a row that HAS layer rows selects it AND OPENS its layer rows
 * when they are folded; a row tap never folds -- only the chevron folds / opens --, and the other features keep their state
 * (Fred 2026-12-28: "Deal with the collapse for feature list too, if selecting collapse them still"; STACK_VIEWS rowTapOpens).
 * History: Fred 2026-12-25 made the editor's row tap flip the fold; Fred 2026-12-26 kept the sidebar's select-only. The eye
 * (and every other button on the row) keeps its own action; a layer row only selects. Real shapes: the real palette markup,
 * an editor roster as the app keeps it, a Pixel with two paint layers.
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

const caretOf = (r) => r.querySelector(':scope > .layer-card-head > [data-ed-caret]');
const open = (r) => caretOf(r).getAttribute('aria-expanded') === 'true';

// the other features with layer rows (their own fold state must not move)
const others = (list) => rows(list).filter((r) => r.dataset.stackKey && r.dataset.stackKey !== 'height:h1' && caretOf(r));
const states = (list) => others(list).map((r) => `${r.dataset.stackKey}:${open(r)}`);

describe('the main sidebar: a row tap selects and OPENS a folded feature, never folds (Fred 2026-12-28)', () => {
  it('a folded feature\'s row opens; an open one stays open; the chevron alone folds; the others keep their state', async () => {
    mount();
    caretOf(others('layerStackList')[0]).click(); // another feature opened by hand: it must stay as it is
    await settle();
    const before = states('layerStackList');
    expect(open(side('height:h1'))).toBe(false);
    $(S.STACK_VIEWS.sidebar.rowId('height:h1')).click(); // the folded feature's row (its name): selected AND opened
    await settle();
    expect(side('height:h1').classList.contains('is-selected')).toBe(true);
    expect(open(side('height:h1'))).toBe(true);
    expect(side('height:h1').querySelectorAll('.ed-stack-sub')).toHaveLength(2);
    expect($('layerStackCard').querySelector('.layer-card-feature')).not.toBeNull(); // its feature-wide block shows
    expect($('layerStackCard').querySelector('.layer-card-layer')).toBeNull(); // and nothing else
    $(S.STACK_VIEWS.sidebar.rowId('height:h1')).click(); // the row of an OPEN feature: it stays open
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    side('height:h1').querySelector(':scope > .layer-card-head .layer-card-icon').click(); // anywhere else on the head: the same
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    side('height:h1').querySelector(':scope > .layer-card-head > [data-ed-eye]').click(); // the eye: its own write only
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    side('height:h1').querySelector('.ed-stack-sub .ed-stack-sub-pick').click(); // a layer row: it only selects
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    caretOf(side('height:h1')).click(); // the chevron: folded
    await settle();
    expect(open(side('height:h1'))).toBe(false);
    expect(states('layerStackList')).toEqual(before); // the other features never moved
    expect(S.STACK_VIEWS.sidebar.rowTapOpens).toBe(true); // declared per view
  });
});

describe('the editor\'s list: a row tap selects and OPENS a folded feature, never folds (Fred 2026-12-28)', () => {
  it('the editor\'s Layers list: an open feature\'s row stays open; a folded one opens; the chevron folds; the others keep their state', async () => {
    mount();
    const drawn = () => { S.refreshEditorStack(); return open(ed('height:h1')); }; // the list as drawn now
    const others0 = () => { S.refreshEditorStack(); return states('editorLayerStackList'); };
    ed('height:h1').querySelector(':scope > .layer-card-head .layer-card-title').click(); // the row's name text: selected + open
    // (the editor's pick loads its tab module first: it lands a moment later)
    await vi.waitFor(() => { expect(S.editorSelection().key).toBe('height:h1'); expect(drawn()).toBe(true); }, { timeout: 5000 });
    const before = others0();
    ed('height:h1').querySelector(':scope > .layer-card-head .layer-card-title').click(); // the row of an OPEN feature again
    await settle(8); await new Promise((r) => setTimeout(r, 300));
    expect(drawn()).toBe(true); // stays open (it used to fold: Fred 2026-12-28)
    ed('height:h1').querySelector(':scope > .layer-card-head .ed-stack-caret-none, :scope > .layer-card-head .layer-card-icon').click(); // off its name
    await settle(8); await new Promise((r) => setTimeout(r, 300));
    expect(drawn()).toBe(true);
    ed('height:h1').querySelector(':scope > .layer-card-head > [data-ed-eye]').click(); // the eye: its own write only
    await settle();
    expect(drawn()).toBe(true);
    caretOf(ed('height:h1')).click(); // the chevron: folded
    await settle();
    expect(drawn()).toBe(false);
    ed('height:h1').querySelector(':scope > .layer-card-head .layer-card-title').click(); // the row of a FOLDED feature: opens
    await vi.waitFor(() => expect(drawn()).toBe(true), { timeout: 5000 });
    expect(others0()).toEqual(before); // the other features never moved
    expect(S.STACK_VIEWS.editor.rowTapOpens).toBe(true); // declared per view
  });
});
