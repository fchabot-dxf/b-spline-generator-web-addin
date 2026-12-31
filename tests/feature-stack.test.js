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
  SIDEBAR_CARD,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs, SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { uiIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';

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
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn(), setMode: vi.fn() };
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
  it('the editor tree\'s box reads "Layers" (owner 2026-12-23: feature > layer); the sidebar frame reads "Features <n>"', () => {
    mountPage();
    expect(document.querySelector('#editorLayerStack .ed-stack-title').textContent).toBe('Layers');
    expect($('editorLayerStackPathToggle').getAttribute('aria-label')).toBe('Fold the layers'); // the title line's chevron
    expect($('layerStackTitle').textContent).toBe('Features'); // the frame's title, its count beside it (the owner's mock 2026-12-23)
    expect($('layerStackSummary').textContent).toBe('1');
    expect($('editorStlNote').textContent).toContain('(Features)');
    // the Thicken line's handle and a feature's Stamp box speak of features
    expect(document.querySelector('#layerStackList [data-stack-key="thicken"] .layer-card-handle').title).toContain('features below it');
    // the Stamp: an icon toggle on the row (Fred 2026-12-26; no Stamp checkbox in the card head any more)
    expect(document.querySelector('#layerStackList [data-stack-key="layer:0"] > .layer-card-head [data-row-entry="stamp"]').getAttribute('aria-label')).toContain('Stamp into the surface (3D)');
    expect($('layerStackCardStamp')).toBeNull();
  });
  // (a locked row's toast, "unlock it in Features": tests/layer-lock.test.js reads the real toast)
});

// ── step 3: ONE card for both stacks ─────────────────────────────────────────────────────────────────────────────────
const STACK_DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const paint = (id, name) => ({ id, name, kind: 'paint', raster: { cols: 1, rows: 1 } });
function mountStacks() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = STACK_DOM;
  window.svgEditor = { _layers: [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), setMode: vi.fn() };
  P.stlLayers = []; P.layerOrder = null;
  P.heightLayers = [{ id: 'h1', name: 'Pixel 1', layers: [paint('a', 'Paint 1'), paint('b', 'Paint 2')] }];
  initLayerStack();
}
const listRow = (list, key) => [...$(list).children].find((c) => c.dataset.stackKey === key || c.dataset.stackFixed === key);
const side = (key) => listRow('layerStackList', key);
const ed = (key) => listRow('editorLayerStackList', key);
/** A row head's children as kinds, in order. */
// (the editor's 'previews' slot, .ed-stack-thumb, is not part of the shared head: hidden in the compact style, aria-hidden)
const kinds = (card) => [...card.querySelector(':scope > .layer-card-head').children].filter((k) => !k.classList.contains('ed-stack-thumb')).map((k) => (
  k.classList.contains('layer-card-handle') ? 'handle' : k.classList.contains('layer-card-handle-space') ? 'space'
    : k.classList.contains('ed-stack-caret') ? 'chevron' : k.classList.contains('layer-card-icon') ? 'icon'
      : k.classList.contains('layer-card-enable') ? 'box' : k.classList.contains('layer-card-name') ? 'name' : 'other'));
const settleAll = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const subNames = (card) => [...card.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub-name')].map((n) => n.textContent);

describe('ONE card for both stacks: chevron, icon, name (no handle: the head drags) -- inner layers in BOTH', () => {
  it('every feature row of the sidebar and of the editor: the same component, the same head order', () => {
    mountStacks();
    for (const key of ['bricks', 'height:h1', 'layer:0']) {
      for (const card of [side(key), ed(key)]) {
        const k = kinds(card);
        // the chevron BEFORE the icon (Fred 2026-11-27); no ≡ handle (Fred 2026-11-30: the head drags, ROW_DRAG)
        expect(k.slice(0, 2), key).toEqual(['chevron', 'icon']);
        expect(k.indexOf('name'), key).toBeGreaterThan(1);
        expect(card.classList.contains('layer-card') && card.classList.contains('section-themed'), key).toBe(true);
      }
    }
    // the sidebar keeps its own ids (the matrix opens a card by its name id); the editor its own
    expect(side('bricks').querySelector('.layer-card-name').id).toBe('layerCardName_bricks');
    expect(ed('bricks').querySelector('.layer-card-name').id).toBe('edStackRow_bricks');
  });
  // Fred 2026-11-30: the SIDEBAR shows the inner layers; since 2026-12-24 (the editor's list in the sidebar) the chevron folds
  // them exactly as in the editor, and the settings are the ONE card under the list -- never inside a row
  it('the SIDEBAR shows the inner layers: the chevron folds them as the editor\'s does; the card is under the list, not in the row', async () => {
    mountStacks();
    await settleAll();
    const caret = (k) => side(k).querySelector(':scope > .layer-card-head > [data-ed-caret]');
    for (const k of ['bricks', 'height:h1']) expect(side(k).classList.contains('subs-open'), k).toBe(false); // folded at first
    caret('height:h1').click();
    expect(side('height:h1').classList.contains('subs-open')).toBe(true);
    expect(caret('height:h1').getAttribute('aria-expanded')).toBe('true');
    expect(subNames(side('height:h1'))).toEqual(['Paint 2', 'Paint 1']); // top first, as the editor lists them
    const kids = [...side('height:h1').children].map((c) => (c.classList.contains('ed-stack-subs') ? 'inner' : c.classList.contains('layer-card-body') ? 'card' : 'head'));
    expect(kids).toEqual(['head', 'inner']); // no card in a row
    caret('height:h1').click(); // folded again
    expect(side('height:h1').classList.contains('subs-open')).toBe(false);
    // the name selects: the Bricks parts, top first; its card under the list, with its fields
    side('bricks').querySelector('.layer-card-name').click();
    expect(subNames(side('bricks'))).toEqual(['Brick frame', 'Wall']);
    expect(side('bricks').classList.contains('is-selected')).toBe(true);
    const below = $('layerStackCard').querySelector('[data-card-key="bricks"]');
    expect(below.querySelector(':scope > .layer-card-feature > .layer-card-body').childElementCount).toBeGreaterThan(0); // its feature block
    expect($('layerStackList').querySelector('.layer-card-body')).toBeNull();
    expect(subNames(ed('bricks'))).toEqual(['Brick frame', 'Wall']);
  });
  it('a sidebar inner row tap is the type\'s own pick (its layer active, the row marked); a NEW active inner layer unfolds its feature ONCE (openForSub)', async () => {
    mountStacks();
    await settleAll();
    const { setActiveLayer } = await import('../bspline-frame-builder/b-spline-gen/html/editor/layers.js');
    const caret = (k) => side(k).querySelector(':scope > .layer-card-head > [data-ed-caret]');
    setActiveLayer(window.svgEditor, '3'); // a brick part picked (the editor, a canvas pick): the Bricks feature unfolds once
    refreshLayerStack();
    expect(side('bricks').classList.contains('subs-open')).toBe(true);
    expect(side('bricks').querySelector('.ed-stack-sub.is-selected .ed-stack-sub-name').textContent).toBe('Wall');
    caret('bricks').click(); // the user folds it: redraws never re-open it
    refreshLayerStack(); refreshLayerStack();
    expect(side('bricks').classList.contains('subs-open')).toBe(false);
    caret('bricks').click();
    $('layerCardSub_bricks__4').click(); // the inner row: the type's pick (the Brick frame layer active)
    await settleAll();
    expect(window.svgEditor._activeLayer).toBe('4');
    expect(side('bricks').querySelector('.ed-stack-sub.is-selected .ed-stack-sub-name').textContent).toBe('Brick frame');
    expect(P.layerOrder).toBeNull(); // UI state only
    caret('bricks').click();
    setActiveLayer(window.svgEditor, '3'); // another NEW pick: it unfolds again
    refreshLayerStack();
    expect(side('bricks').classList.contains('subs-open')).toBe(true);
  });
  it('the chevron, in both stacks (owner 2026-12-24 "left but big", "compact but big"): the Lucide chevron of the title line, LEFT of the row; its drawing big and bold in a narrow column; a finger\'s target >= 28 px spilling past it', () => {
    mountStacks();
    const title = (folded) => { const d = document.createElement('div'); d.innerHTML = uiIconSvg(folded ? 'list-folded' : 'list-open'); return d.innerHTML; }; // as the DOM writes it
    for (const card of [side('bricks'), ed('bricks'), side('layer:0'), ed('layer:0')]) {
      const k = card.querySelector(':scope > .layer-card-head > button.ed-stack-caret');
      expect(k, card.dataset.stackKey).toBeTruthy();
      expect(kinds(card)[0]).toBe('chevron'); // still the row's first thing (left)
      const open = k.getAttribute('aria-expanded') === 'true';
      const svg = k.querySelector(':scope > svg');
      expect(svg && svg.getAttribute('class'), card.dataset.stackKey).toBe(open ? 'lucide lucide-chevron-down' : 'lucide lucide-chevron-right');
      expect(k.innerHTML).toBe(title(!open)); // the very drawing the title line's chevron uses
      expect(k.textContent.trim()).toBe(''); // no text glyph left
    }
    const css = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    const px = (v, scope) => Number((scope.match(new RegExp(`${v}:\\s*(\\d+(?:\\.\\d+)?)px`)) || [])[1]);
    const root = css.match(/:root \{ --stack-chevron-size:[^}]*\}/)[0];
    const coarse = css.match(/@media \(pointer: coarse\) \{ :root \{ --stack-chevron-size:[^}]*\}/)[0];
    const glyph = px('--stack-chevron-size', root), col = px('--stack-caret-col', root), gC = px('--stack-chevron-size', coarse), cC = px('--stack-caret-col', coarse), spC = px('--stack-caret-spill', coarse);
    expect(glyph).toBeGreaterThanOrEqual(16); // a mouse: 16+ px (the title line's 18)
    expect(gC).toBeGreaterThanOrEqual(18); // a finger: bigger
    expect(Number((root.match(/--stack-caret-stroke:\s*([\d.]+)/) || [])[1])).toBeGreaterThan(2); // bolder than Lucide's 2
    expect(col).toBeLessThanOrEqual(glyph); // narrow: no padding around the drawing
    expect(cC).toBeLessThanOrEqual(gC);
    expect(cC + 2 * spC).toBeGreaterThanOrEqual(28); // the sidebar list: the target spills both ways
    expect(css).toMatch(/\.ed-stack-caret svg \{[^}]*width: var\(--stack-chevron-size\);[^}]*stroke-width: var\(--stack-caret-stroke\)/);
    expect(css).toMatch(/\.ed-stack-caret:not\(\.ed-stack-caret-none\)::after \{[^}]*left: calc\(-1 \* var\(--stack-caret-spill\)\); right: calc\(-1 \* var\(--stack-caret-spill\)\)/);
    expect(css).toMatch(/\.ed-stack-caret \{[^}]*align-self: stretch/); // a finger's tap height: the row's
    // the list styles (both stacks): its frame clips a left spill. Bricks UI review B5 (2026-12-26, measured 20 x 35 at 390: the
    // target was a ::after spill, not the button's box): the BUTTON's own box is >= 28 wide, its negative margin giving the extra
    // width back to the gap -- the column (where the chip starts) is the narrow one as before, no spill left
    const lsCoarse = css.slice(css.indexOf('@media (pointer: coarse) {', css.indexOf('.ed-stack[data-list-style="previews"]')));
    const lsVars = lsCoarse.slice(0, lsCoarse.indexOf('}'));
    const lsCol = px('--ls-caret', lsVars), lsTarget = px('--ls-caret-target', lsVars);
    expect(lsTarget).toBeGreaterThanOrEqual(28);
    expect(lsCol).toBeLessThanOrEqual(gC);
    expect(lsCoarse).toMatch(/\.ed-stack\[data-list-style\] \.ed-stack-caret:not\(\.ed-stack-caret-none\) \{ flex-basis: var\(--ls-caret-target\); width: var\(--ls-caret-target\); margin-right: calc\(var\(--ls-caret\) - var\(--ls-caret-target\)\); \}/);
    expect(lsCoarse).toMatch(/\.ed-stack\[data-list-style\] \.ed-stack-caret::after \{ content: none; \}/);
    // its colour: the row's eye's
    expect(css).toMatch(/\.ed-stack\[data-list-style\] \.ed-stack-caret \{[^}]*color: var\(--ls-ctl\)/);
    expect(css).toMatch(/\.ed-stack\[data-list-style\] \.ed-stack-eye, \.ed-stack\[data-list-style\] \.ed-stack-tog \{ color: var\(--ls-ctl\)/);
  });
  // since 2026-12-24 every row has the chevron's ROOM (its icons line up); a row with layers a real chevron (it folds them);
  // a tap on the row selects it and its card shows under the list
  it('EVERY sidebar row (Vector, Lattice, Pixel, Mesh, Bricks, the Wood frame): the chevron\'s room first; a tap selects it, its card under the list; nothing is written', () => {
    mountStacks();
    window.svgEditor._layers.push({ id: '5', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '5' } } });
    P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
    refreshLayerStack();
    const layersBefore = JSON.stringify(window.svgEditor._layers);
    const keys = ['layer:0', 'layer:5', 'height:h1', 'stl:s1', 'bricks', 'frame'];
    expect(keys.map((k) => side(k).dataset.stackType || 'fixed')).toEqual(['draw', 'lattice', 'height', 'stl', 'brick', 'fixed']);
    for (const k of keys) {
      expect(kinds(side(k))[0], k).toBe('chevron');
      side(k).querySelector('.layer-card-name').click();
      expect(side(k).classList.contains('is-selected'), k).toBe(true);
      expect($('layerStackCard').querySelectorAll('[data-card-key]').length, k).toBe(1);
      expect($('layerStackCard').querySelector('[data-card-key]').dataset.cardKey, k).toBe(k);
      if (k === 'frame') expect($('layerStackCard').querySelector('.layer-card-door').textContent).toBe(SIDEBAR_CARD.edit2d);
    }
    expect(side('bricks').querySelector(':scope > .layer-card-head > button.ed-stack-caret')).toBeTruthy(); // its layers: a real chevron
    expect(side('frame').querySelector(':scope > .layer-card-head > button.ed-stack-caret')).toBeNull(); // none: the room only
    expect(P.layerOrder).toBeNull();
    expect(JSON.stringify(window.svgEditor._layers.map(({ id, placement }) => ({ id, placement })))).toBe(JSON.stringify(JSON.parse(layersBefore).map(({ id, placement }) => ({ id, placement }))));
  });
});

describe('the Wood frame row: fixed at the TOP of both stacks, no handle / pin / lock / "locked", a gap under it', () => {
  it('first in both stacks, no drag handle, no lock or pin icon, no "locked" word, the gap class; then the draggable rows', () => {
    mountStacks();
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      const [first] = $(list).children;
      expect(first.dataset.stackFixed, list).toBe('frame');
      expect(first.dataset.stackKey, list).toBeUndefined();
      expect(first.querySelector('.layer-card-handle'), list).toBeNull();
      expect(kinds(first).slice(0, 2), list).toEqual(['chevron', 'icon']); // its icon lines up with the others' (no handle on any row)
      expect(first.textContent, list).not.toMatch(/🔒|📌|locked/i);
      expect(first.querySelector('.layer-card-title').textContent, list).toBe('Wood frame');
      expect(first.classList.contains(STACK_FIXED_GAP_CLASS), list).toBe(true);
      const feature = [...$(list).children].find((c) => c.dataset.stackKey && c.dataset.stackKey !== 'thicken');
      expect(feature.querySelector(':scope > .layer-card-head').classList.contains('layer-card-drag'), list).toBe(true); // a draggable row: its head drags
      expect(first.querySelector(':scope > .layer-card-head').classList.contains('layer-card-drag'), list).toBe(false);
    }
  });
  it('display only: the stored order, every placement and the stamp sequence are untouched', () => {
    mountStacks();
    const layersBefore = JSON.stringify(window.svgEditor._layers);
    expect(stackSequence($('layerStackList'))).toEqual(['back', 'layer:0', 'bricks', 'height:h1', 'thicken']); // the Back line under the body (2026-12-28)
    expect(stackSequence($('editorLayerStackList'))).toEqual(['back', 'layer:0', 'bricks', 'height:h1', 'thicken']);
    expect(P.layerOrder).toBeNull();
    expect(JSON.stringify(window.svgEditor._layers)).toBe(layersBefore);
    // a tap selects it like any row: its card under the list holds "Edit in 2D", nothing written
    side('frame').querySelector('.layer-card-name').click();
    expect(side('frame').classList.contains('is-selected')).toBe(true);
    expect($('layerStackCard').querySelector('[data-card-key="frame"] .layer-card-door').textContent).toBe(SIDEBAR_CARD.edit2d);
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
      { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' }], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), setMode: vi.fn() };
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
      for (const id of ['stampReliefToggle', 'stampEdgeFilletRadius', 'stampSurfaceFlat']) {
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
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true); // the phone starts folded
    $('editorLayerStackPathToggle').click(); // unfold: the title line's chevron
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect(document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length).toBe(0);
    for (const c of ['raise', 'zOffset']) expect(ctl(c).hasAttribute('data-card-superseded'), c).toBe(false);
  });
  it('the SIDEBAR card still expands its rows through the same builder: a selected Vector\'s card shows the five, its hosted twins hide', async () => {
    await mountEditorPage();
    $('svgEditorModal').style.display = 'none'; // the editor closed: the card hosts #stampLayerSettings
    document.dispatchEvent(new CustomEvent('editorModeChanged'));
    side('layer:0').querySelector('.layer-card-name').click();
    const below = $('layerStackCard').querySelector('[data-card-key="layer:0"]'); // its card, under the list
    expect([...below.querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap)).toEqual(FEATURE_CARD_ROWS.map((r) => r.id).filter((id) => id !== 'ground' && id !== 'strength' && id !== 'plotShow')); // a one-layer Vector: no Ground (Organic <-> Flat + Texture, Fred 2026-12-27), no Strength (seating review), no Plot preview (a Plot's own row, 2026-12-30)
    expect(below.contains($('stampReliefToggle'))).toBe(true);
    expect(twin('stampReliefToggle').getAttribute('data-card-superseded')).toBe('relief');
    expect(document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length).toBe(0);
  });
});
