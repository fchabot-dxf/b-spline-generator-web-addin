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

describe('owner 2026-11-28: the editor rows keep NO fields -- the shared fields stay in the editor\'s panel below', () => {
  const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  const ctl = (c) => document.querySelector(`#heightPanelBody [data-height-control="${c}"]`);
  const twin = (id) => $(id).closest('.relief-toggle, .cad-slider-row');
  async function mountEditorPage(phone = false) {
    window.matchMedia = (q) => ({ matches: phone && q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} });
    document.body.innerHTML = BODY;
    $('svgEditorModal').style.display = 'block'; // the editor up
    window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, suppression: 0.15, edgeFilletRadius: 0 },
      { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' }], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
    P.stlLayers = []; P.layerOrder = null;
    P.heightLayers = [{ id: 'h1', name: 'Pixel 1', layers: [paint('a', 'Paint 1')] }];
    const hp = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    hp.renderHeightPanel($('heightPanelBody'));
    initLayerStack();
  }
  it('a selected Vector / Pixel / Bricks row shows no card rows; the Draw tab\'s and the Height panel\'s own Relief + Z offset stay, never superseded', async () => {
    await mountEditorPage();
    for (const key of ['layer:0', 'height:h1', 'bricks']) {
      await selectEditorRow(key);
      expect(ed(key).classList.contains('is-selected'), key).toBe(true);
      expect(document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length, key).toBe(0);
      expect(document.querySelectorAll('#editorLayerStackList .layer-card-body').length, key).toBe(0);
      for (const id of ['stampReliefToggle', 'stampEdgeFilletRadius', 'stampTextureSuppression']) {
        expect(twin(id).hasAttribute('data-card-superseded'), `${key}: ${id}`).toBe(false);
        expect(twin(id).hidden, `${key}: ${id}`).toBe(false);
      }
      for (const c of ['raise', 'zOffset']) {
        expect(ctl(c).hasAttribute('data-card-superseded'), `${key}: ${c}`).toBe(false);
        expect(ctl(c).hidden, `${key}: ${c}`).toBe(false);
      }
    }
    expect(cardRowId('relief', 'layer:0')).toBe('layerCardRow_relief_layer_0'); // one id scheme: the sidebar card's
  });
  it('the phone: folded or unfolded, the selected row has no fields (the drawer\'s panel holds them)', async () => {
    await mountEditorPage(true);
    await selectEditorRow('height:h1');
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true);
    ed('height:h1').querySelector('.layer-card-name').click(); // unfold
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect(document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length).toBe(0);
    for (const c of ['raise', 'zOffset']) expect(ctl(c).hasAttribute('data-card-superseded'), c).toBe(false);
  });
  it('the SIDEBAR card still expands its rows through the same builder: an open Vector card shows the five, its hosted twins hide', async () => {
    await mountEditorPage();
    $('svgEditorModal').style.display = 'none'; // the editor closed: the card hosts #stampLayerSettings
    document.dispatchEvent(new CustomEvent('editorModeChanged'));
    side('layer:0').querySelector('.layer-card-name').click();
    expect([...side('layer:0').querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap)).toEqual(FEATURE_CARD_ROWS.map((r) => r.id));
    expect(side('layer:0').contains($('stampReliefToggle'))).toBe(true);
    expect(twin('stampReliefToggle').getAttribute('data-card-superseded')).toBe('relief');
    expect(document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length).toBe(0);
  });
});
