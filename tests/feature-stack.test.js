/**
 * The FEATURE stack (Fred 2026-11-27, the glossary in AGENTS.md section 6): a main row of the stack is a FEATURE, a row
 * inside one a LAYER. The words on screen follow it (the panel reads "Features", the add button "+ Add feature", in the
 * sidebar and in the editor); inner rows keep "layer". Stored keys never change (the branch id 'layers', P.layerOrder ...).
 * Real shapes: the real palette markup, the real sidebar tree (initSidebarTabs), the real stack (initLayerStack).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initLayerStack, _resetLayerStackForTests, refreshLayerStack, stackSequence, stackItems, selectEditorRow, cardRowId, FEATURE_CARD_ROWS, STACK_FIXED_GAP_CLASS,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs, SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  try { localStorage.clear(); } catch (_) { /* none */ }
});

/** The real sidebar + the real editor drawer markup, the stack wired over them. */
function mountPage() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initSidebarTabs(document);
  initLayerStack();
}

describe('the words on screen: Features / + Add feature for the MAIN rows', () => {
  it('the sidebar branch reads "Features" (its id stays "layers": a device\'s saved open set and the matrix read it)', () => {
    mountPage();
    expect($('sidebarTab_layers').textContent).toBe('Features');
    expect(SIDEBAR_TABS.find((t) => t.id === 'layers').label).toBe('Features');
  });
  it('both add buttons read "+ Add feature"; each tile says "Add a <type> feature"', () => {
    mountPage();
    for (const id of ['layerStackAddBtn', 'editorLayerStackAddBtn']) {
      expect($(id).textContent, id).toContain('Add feature');
      expect($(id).textContent, id).not.toContain('Add layer');
    }
    expect($('layerStackAdd_draw').title).toBe('Add a Vector feature');
    expect($('editorLayerStackAdd_height').getAttribute('aria-label')).toBe('Add a Pixel feature');
  });
  it('the editor stack\'s head reads "Features"; its fold button and the sidebar count say feature', () => {
    mountPage();
    expect(document.querySelector('#editorLayerStack .ed-stack-title').textContent).toBe('Features');
    expect($('editorLayerStackFold').getAttribute('aria-label')).toBe('Fold the feature list');
    expect($('layerStackSummary').textContent).toBe('1 feature');
    expect($('editorStlNote').textContent).toContain('(Features)');
    // the Thicken line's handle and a feature's Stamp box speak of features
    expect(document.querySelector('#layerStackList [data-stack-key="thicken"] .layer-card-handle').title).toContain('features below it');
    expect(document.querySelector('#layerStackList [data-stack-key="layer:0"] .layer-card-enable').title).toBe('Stamp this feature into the surface (3D)');
  });
  // (a locked row's toast, "unlock it in Features": tests/layer-lock.test.js reads the real toast)
});

// ── step 3: ONE card for both stacks ─────────────────────────────────────────────────────────────────────────────────
const STACK_DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><button id="editorLayerStackFold"></button></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const paint = (id, name) => ({ id, name, kind: 'paint', raster: { cols: 1, rows: 1 } });
function mountStacks() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = STACK_DOM;
  window.svgEditor = { _layers: [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = []; P.layerOrder = null;
  P.heightLayers = [{ id: 'h1', name: 'Pixel 1', layers: [paint('a', 'Paint 1'), paint('b', 'Paint 2')] }];
  initLayerStack();
}
const listRow = (list, key) => [...$(list).children].find((c) => c.dataset.stackKey === key || c.dataset.stackFixed === key);
const side = (key) => listRow('layerStackList', key);
const ed = (key) => listRow('editorLayerStackList', key);
/** A row head's children as kinds, in order. */
const kinds = (card) => [...card.querySelector(':scope > .layer-card-head').children].map((k) => (
  k.classList.contains('layer-card-handle') ? 'handle' : k.classList.contains('layer-card-handle-space') ? 'space'
    : k.classList.contains('ed-stack-caret') ? 'chevron' : k.classList.contains('layer-card-icon') ? 'icon'
      : k.classList.contains('layer-card-enable') ? 'box' : k.classList.contains('layer-card-name') ? 'name' : 'other'));
const subNames = (card) => [...card.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub-name')].map((n) => n.textContent);

describe('ONE card for both stacks: handle, chevron, icon, name; the inner layers under each feature', () => {
  it('every feature row of the sidebar and of the editor: the same component, the same head order, the same inner rows', () => {
    mountStacks();
    for (const key of ['bricks', 'height:h1', 'layer:0']) {
      for (const card of [side(key), ed(key)]) {
        const k = kinds(card);
        expect(k.slice(0, 3), key).toEqual(['handle', 'chevron', 'icon']); // the chevron BEFORE the icon (Fred 2026-11-27)
        expect(k.indexOf('name'), key).toBeGreaterThan(2);
        expect(card.classList.contains('layer-card') && card.classList.contains('section-themed'), key).toBe(true);
      }
    }
    // the same inner layers, top first, in both stacks (the Bricks' Wall / band layers, the Pixel's paint layers)
    expect(subNames(side('bricks'))).toEqual(['Brick frame', 'Wall']);
    expect(subNames(side('bricks'))).toEqual(subNames(ed('bricks')));
    expect(subNames(side('height:h1'))).toEqual(['Paint 2', 'Paint 1']);
    expect(subNames(side('height:h1'))).toEqual(subNames(ed('height:h1')));
    // a feature with inner layers has a real chevron; one without keeps its room only
    expect(side('bricks').querySelector('[data-ed-caret]')).toBeTruthy();
    expect(side('layer:0').querySelector('[data-ed-caret]')).toBeNull();
    // the sidebar keeps its own ids (the matrix opens a card by its name id); the editor its own
    expect(side('bricks').querySelector('.layer-card-name').id).toBe('layerCardName_bricks');
    expect(ed('bricks').querySelector('.layer-card-name').id).toBe('edStackRow_bricks');
    expect(document.querySelectorAll('#layerCardSub_bricks__3').length + document.querySelectorAll('#edStackRow_bricks__3').length).toBe(2);
  });
  it('the sidebar: a feature\'s chevron folds / unfolds its inner layers (per feature); its card body stays as it is', () => {
    mountStacks();
    const caret = () => side('bricks').querySelector('[data-ed-caret]');
    expect(side('bricks').classList.contains('subs-open')).toBe(false);
    caret().click();
    expect(side('bricks').classList.contains('subs-open')).toBe(true);
    expect(caret().getAttribute('aria-expanded')).toBe('true');
    expect(side('bricks').classList.contains('collapsed')).toBe(true); // folding the layers never opens the card
    expect(side('layer:0').classList.contains('subs-open')).toBe(false); // per feature
    caret().click();
    expect(side('bricks').classList.contains('subs-open')).toBe(false);
  });
  it('the sidebar: a NEW active inner layer opens its feature once; a feature the user folded stays folded; an inner row tap picks it', async () => {
    mountStacks();
    const { setActiveLayer } = await import('../bspline-frame-builder/b-spline-gen/html/editor/layers.js');
    setActiveLayer(window.svgEditor, '3'); // the Wall's layer becomes the active one (elsewhere: the Brick tab, the editor stack)
    refreshLayerStack();
    expect(side('bricks').classList.contains('subs-open')).toBe(true);
    expect(side('bricks').querySelector('[data-ed-sub-row="3"]').classList.contains('is-selected')).toBe(true);
    side('bricks').querySelector('[data-ed-caret]').click(); // the user folds it
    refreshLayerStack(); refreshLayerStack();
    expect(side('bricks').classList.contains('subs-open')).toBe(false); // was it re-opened by a redraw? no
    side('bricks').querySelector('[data-ed-caret]').click();
    side('bricks').querySelector('#layerCardSub_bricks__4').click(); // a tap on 'Brick frame': the type's own pick
    await new Promise((r) => setTimeout(r, 0));
    expect(window.svgEditor._activeLayer).toBe('4');
    expect(side('bricks').querySelector('[data-ed-sub-row="4"]').classList.contains('is-selected')).toBe(true);
    expect(P.layerOrder).toBeNull(); // UI state only
  });
});

describe('the Wood frame row: fixed at the TOP of both stacks, no handle / pin / lock / "locked", a gap under it', () => {
  it('first in both stacks, no drag handle, no lock or pin icon, no "locked" word, the gap class; then the draggable rows', () => {
    mountStacks();
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      const [first, second] = $(list).children;
      expect(first.dataset.stackFixed, list).toBe('frame');
      expect(first.dataset.stackKey, list).toBeUndefined();
      expect(first.querySelector('.layer-card-handle'), list).toBeNull();
      expect(kinds(first).slice(0, 3), list).toEqual(['space', 'chevron', 'icon']); // its icon lines up with the others'
      expect(first.textContent, list).not.toMatch(/🔒|📌|locked/i);
      expect(first.querySelector('.layer-card-title').textContent, list).toBe('Wood frame');
      expect(first.classList.contains(STACK_FIXED_GAP_CLASS), list).toBe(true);
      expect(second.querySelector(':scope > .layer-card-head > .layer-card-handle'), list).toBeTruthy();
    }
  });
  it('display only: the stored order, every placement and the stamp sequence are untouched', () => {
    mountStacks();
    const layersBefore = JSON.stringify(window.svgEditor._layers);
    expect(stackSequence($('layerStackList'))).toEqual(['layer:0', 'bricks', 'height:h1', 'thicken']);
    expect(stackSequence($('editorLayerStackList'))).toEqual(['layer:0', 'bricks', 'height:h1', 'thicken']);
    expect(P.layerOrder).toBeNull();
    expect(JSON.stringify(window.svgEditor._layers)).toBe(layersBefore);
    // its sidebar card opens like any card: a door to its editor tab, nothing written
    side('frame').querySelector('.layer-card-name').click();
    expect(side('frame').classList.contains('collapsed')).toBe(false);
    expect(side('frame').querySelector('.layer-card-door').textContent).toBe('Open in the Wood frame tab ›');
    expect(P.layerOrder).toBeNull();
    expect(stackItems().map((i) => i.key)).toEqual(['layer:0', 'bricks', 'height:h1']);
  });
});

describe('the editor rows expand their own fields (the sidebar card\'s rows), one control per field', () => {
  const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  /** the elements of a declared block that are on screen (no hidden ancestor) */
  const shown = (e) => { for (let n = e; n; n = n.parentElement) if (n.hidden) return false; return true; };
  it('the selected Vector row shows Relief .. Ground; the Draw tab\'s same controls hide; a Pixel row hides the Height panel\'s', async () => {
    window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
    document.body.innerHTML = BODY;
    $('svgEditorModal').style.display = 'block'; // the editor up
    window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, suppression: 0.15, edgeFilletRadius: 0 }],
      _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
    P.stlLayers = []; P.layerOrder = null;
    P.heightLayers = [{ id: 'h1', name: 'Pixel 1', layers: [paint('a', 'Paint 1')] }];
    const hp = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    hp.renderHeightPanel($('heightPanelBody'));
    initLayerStack();
    await selectEditorRow('layer:0');
    const vec = ed('layer:0');
    expect(vec.classList.contains('is-expanded')).toBe(true);
    expect([...vec.querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap)).toEqual(FEATURE_CARD_ROWS.map((r) => r.id));
    // ONE visible control per field: the row's own, the Draw tab's twin hidden (its declared block, syncSuperseded)
    for (const [field, id] of [['relief', 'stampReliefToggle'], ['soften', 'stampEdgeFilletRadius'], ['ground', 'stampTextureSuppression']]) {
      const twin = $(id).closest('.relief-toggle, .cad-slider-row');
      expect(twin.getAttribute('data-card-superseded'), id).toBe(field);
      expect(shown(twin), id).toBe(false);
      expect(shown(vec.querySelector(`[data-card-row-wrap="${field}"]`)), field).toBe(true);
    }
    expect(document.querySelectorAll('#editorLayerStackList .ed-stack-body').length).toBe(1); // only the selected row expands
    expect(ed('frame').querySelector('.ed-stack-body')).toBeNull();
    // the row's field writes the layer's own field (the sidebar card's write)
    vec.querySelector('[data-card-choice="carved"]').click();
    expect(window.svgEditor._layers[0].depth).toBe(-0.25);
    // a Pixel row: its Relief + Z offset in the row; the Height panel's own two hide; the Draw tab's show again
    await selectEditorRow('height:h1');
    const pix = ed('height:h1');
    expect(pix.classList.contains('is-expanded')).toBe(true);
    expect(ed('layer:0').classList.contains('is-expanded')).toBe(false);
    // (the Height panel's own branches may be folded in this page: read the declared hiding itself, not the ancestors)
    const ctl = (c) => document.querySelector(`#heightPanelBody [data-height-control="${c}"]`);
    for (const c of ['raise', 'zOffset']) { expect(ctl(c).getAttribute('data-card-superseded'), c).toBeTruthy(); expect(ctl(c).hidden, c).toBe(true); }
    expect(ctl('blend').hasAttribute('data-card-superseded')).toBe(false); // no row: it stays
    expect(ctl('blend').hidden).toBe(false);
    expect(shown($('stampReliefToggle').closest('.relief-toggle'))).toBe(true);
    expect($('stampReliefToggle').closest('.relief-toggle').hasAttribute('data-card-superseded')).toBe(false);
    expect(cardRowId('relief', 'height:h1', 'slider', 'editor')).toBe('edStackCardRow_relief_height_h1');
    expect($(cardRowId('relief', 'height:h1', 'slider', 'editor'))).toBeTruthy();
    // the phone: the drawer's list FOLDED to the selected row (its peek keeps the canvas in view) shows the row alone -- the
    // fields stay in the panel below (never none on screen); a tap unfolds the list and the row expands them
    window.matchMedia = (q) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} });
    await selectEditorRow('height:h1');
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true);
    expect(ed('height:h1').querySelector('.ed-stack-body')).toBeNull();
    for (const c of ['raise', 'zOffset']) expect(ctl(c).hasAttribute('data-card-superseded'), c).toBe(false);
    ed('height:h1').querySelector('.layer-card-name').click(); // unfold
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect(ed('height:h1').querySelector('.ed-stack-body [data-card-row-wrap="relief"]')).toBeTruthy();
    for (const c of ['raise', 'zOffset']) expect(ctl(c).hasAttribute('data-card-superseded'), c).toBe(true);
  });
});
