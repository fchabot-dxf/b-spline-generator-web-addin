/**
 * THE EDITOR's list: a tap on a row that HAS layer rows selects it AND flips its fold, as a file explorer's folder (Fred
 * 2026-12-25: "Clicking a feature or layer should expand, not only clicking the chevron"; STACK_VIEWS rowTapFolds).
 * THE MAIN SIDEBAR (Fred 2026-12-26, the layer-card redesign, which reverses the 12-25 rule there): ONLY the chevron folds;
 * a tap on a feature's row SELECTS it and shows its feature-wide settings. The eye (and every other button on the row) keeps
 * its own action; a layer row only selects. Real shapes: the real palette markup, an editor roster as the app keeps it, a
 * Pixel with two paint layers.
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

describe('the main sidebar: ONLY the chevron folds; a tap on a feature row selects it (Fred 2026-12-26, the layer-card redesign)', () => {
  it('the row body selects and shows the feature-wide block -- it never folds; the chevron folds / unfolds; the eye and a layer row leave the fold alone', async () => {
    mount();
    expect(open(side('height:h1'))).toBe(false);
    $(S.STACK_VIEWS.sidebar.rowId('height:h1')).click(); // the row's name (its body): selected, still folded
    await settle();
    expect(side('height:h1').classList.contains('is-selected')).toBe(true);
    expect(open(side('height:h1'))).toBe(false);
    expect($('layerStackCard').querySelector('.layer-card-feature')).not.toBeNull(); // its feature-wide block shows
    expect($('layerStackCard').querySelector('.layer-card-layer')).toBeNull(); // and nothing else
    side('height:h1').querySelector(':scope > .layer-card-head .layer-card-icon').click(); // anywhere else on the head: the same
    await settle();
    expect(open(side('height:h1'))).toBe(false);
    caretOf(side('height:h1')).click(); // the chevron: unfolded
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    expect(side('height:h1').querySelectorAll('.ed-stack-sub')).toHaveLength(2);
    side('height:h1').querySelector(':scope > .layer-card-head > [data-ed-eye]').click(); // the eye: its own write only
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    side('height:h1').querySelector('.ed-stack-sub .ed-stack-sub-pick').click(); // a layer row: it only selects
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    $(S.STACK_VIEWS.sidebar.rowId('height:h1')).click(); // the row again: selected, still open
    await settle();
    expect(open(side('height:h1'))).toBe(true);
    caretOf(side('height:h1')).click(); // the chevron again: folded
    await settle();
    expect(open(side('height:h1'))).toBe(false);
    expect(S.STACK_VIEWS.sidebar.rowTapFolds).toBe(false); // declared per view
  });
});

describe('the editor\'s list: a tap on a row with layer rows selects AND folds / unfolds it (the chevron\'s own toggle)', () => {
  it('the editor\'s Layers list (the same rows): the row body flips the fold and selects; the eye does not', async () => {
    mount();
    const drawn = () => { S.refreshEditorStack(); return open(ed('height:h1')); }; // the list as drawn now
    const was = drawn();
    ed('height:h1').querySelector(':scope > .layer-card-head .layer-card-title').click(); // the row's name text
    // (the editor's pick loads its tab module first: it lands a moment later)
    await vi.waitFor(() => { expect(S.editorSelection().key).toBe('height:h1'); expect(drawn()).toBe(!was); }, { timeout: 5000 });
    ed('height:h1').querySelector(':scope > .layer-card-head > [data-ed-eye]').click(); // the eye: its own write only
    await settle();
    expect(drawn()).toBe(!was);
    ed('height:h1').querySelector(':scope > .layer-card-head .ed-stack-caret-none, :scope > .layer-card-head .layer-card-icon').click(); // the row again, off its name
    await vi.waitFor(() => expect(drawn()).toBe(was), { timeout: 5000 });
    expect(S.STACK_VIEWS.editor.rowTapFolds).toBe(true); // declared per view (the main sidebar's is false: chevron only)
  });
});
