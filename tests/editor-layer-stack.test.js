/**
 * EDITOR LAYER STACK, phase 1 prototype (Fred 2026-11-23): the 2D editor's layer tabs become the SAME vertical stack as the
 * sidebar's LAYERS (main/layer-stack.js STACK_VIEWS.editor) -- one data (stackItems), one card look, one drag:
 *  - a fixed, locked Frame row first; then the layers in stamp order, split by the Thicken line; sub-layers (Brick parts,
 *    Height paint layers) as indented rows;
 *  - selecting a row = its type's own pick (the active layer / patch) + the editor shows its type's tab;
 *  - '+ Add layer' in the editor = the same mountIconGrid picker (ADD_PICKERS, inEditor);
 *  - per breakpoint (EDITOR_STACK_LAYOUTS): the phone folds the list to the selected row;
 *  - a NEW layer is named by its type ('Draw 1', ...: a first drawing on a board with a Wall and a Frame part was 'Layer 3').
 * Real shapes: the real palette markup for the placement, an editor roster as the app keeps it (brickKind layers, a
 * generated lattice), the real setEditorTab registry.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initLayerStack, stackSequence, STACK_VIEWS, STACK_FIXED_ROWS, EDITOR_STACK_LAYOUTS, ADD_PICKERS, FEATURE_ADD_TYPES, FEATURE_TYPES,
  selectEditorRow, editorSelection, refreshEditorStack, edRowId, THICKEN_LINE_KEY, BACK_LINE_KEY, _resetLayerStackForTests,
  EDITOR_ROW_MENU, EDITOR_ROW_EYE, rowSubject, rowMenuItems, openRowMenu, stackItems, applyStackDrop, drawOrderForStack,
  STACK_DISPLAY, refreshLayerStack, addStackFeature,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { EDITOR_TABS, getEditorTab, setEditorTab, SHARED_PEEK_ESSENTIALS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { typedLayerName, addLayer, isUserLocked, syncLayerZOrder } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
// the ⋯ menu's popover module, loaded up front (the stack imports it on the first tap)
import '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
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
  ];
  // setMode: the real editor has it (editor.js) -- a Brick region row arms that region's canvas tool (brick regions)
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), setMode: vi.fn(function (m) { this._currentMode = m; }) };
}
function mount(matches = () => false) {
  window.matchMedia = (q) => ({ matches: matches(q), media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  window.svgEditor = mkEditor();
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
  P.heightLayers = [];
  P.layerOrder = null;
  initLayerStack();
}
const rows = () => [...$('editorLayerStackList').children];
const settle = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('the palette: the stack above the selected layer\'s settings; the tab strip kept for its ids', () => {
  it('#editorLayerStack heads the drawer content, before the settings body (its own scroll); the tab buttons still exist', () => {
    // the drawer's markup (no stylesheet links: nothing to fetch)
    const box = document.createElement('div');
    box.innerHTML = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
    document.body.replaceChildren(box);
    const doc = document;
    const content = doc.getElementById('editorDrawerContent');
    const stack = doc.getElementById('editorLayerStack');
    expect(stack.parentElement).toBe(content);
    // the editor tree (owner 2026-12-23): the phone's path row, the tree box (head + list), then -- OUTSIDE the stack, so a
    // list refresh never wipes it -- the Properties, the list's separator (owner 2026-12-23: its height is the user's), then
    // the settings body
    expect([...stack.children].map((c) => c.id)).toEqual(['editorLayerStackTree']); // the title line is the tree's head (no path row)
    expect(stack.querySelector('#editorLayerStackTree #editorLayerStackList')).toBeTruthy();
    expect(stack.nextElementSibling.id).toBe('editorLayerProps');
    expect(stack.nextElementSibling.nextElementSibling.id).toBe('editorLayerStackSplit');
    expect(stack.nextElementSibling.nextElementSibling.nextElementSibling.id).toBe('editorDrawerBody');
    expect(doc.getElementById('editorLayerStackTitle').textContent).toBe('Layers');
    for (const id of ['editorTabFrame', 'editorTabArtwork', 'editorTabLattice', 'editorTabBrick', 'editorTabHeight']) expect(HTML.includes(`id="${id}"`), id).toBe(true);
    // an STL row's panel: a declared tab with no button
    expect(EDITOR_TABS.find((t) => t.id === 'stl')).toMatchObject({ panelId: 'editorStlPanel', buttonId: null });
    expect(doc.getElementById('editorStlPanel')).toBeTruthy();
    expect(SHARED_PEEK_ESSENTIALS).toEqual(['#editorLayerStack']); // at peek the (folded) stack shows in full
  });
});

describe('the editor view: one data with the sidebar, the fixed Wood frame row on top', () => {
  it('the same keys in the same order as the sidebar\'s cards, the Frame row first (never draggable, no stack key)', () => {
    mount();
    expect(STACK_VIEWS.editor.list).toBe('editorLayerStackList');
    expect(stackSequence($('editorLayerStackList'))).toEqual(stackSequence($('layerStackList')));
    expect(stackSequence($('editorLayerStackList'))).toEqual([BACK_LINE_KEY, 'layer:0', 'layer:1', 'bricks', 'stl:s1', THICKEN_LINE_KEY]); // the Back line under the body (back features, 2026-12-28)
    const first = rows()[0]; // the Frame: on top (STACK_DISPLAY fixedRows, Fred 2026-11-27)
    expect(first.dataset.stackFixed).toBe(STACK_FIXED_ROWS[0].key);
    expect(first.dataset.stackKey).toBeUndefined();
    expect(first.querySelector('.layer-card-handle')).toBeNull(); // no drag handle, no lock
    // a sidebar card's id is never reused (the brick matrix opens a card by its id): the sidebar has the same rows
    expect(document.querySelectorAll('[id^="layerCardName_"]').length).toBe(rows().length);
    expect($(edRowId('layer:0'))).toBeTruthy();
  });
  it('Brick parts are indented sub-rows of the ONE Bricks row (top first)', () => {
    mount();
    const bricks = rows().find((r) => r.dataset.stackKey === 'bricks');
    expect([...bricks.querySelectorAll('.ed-stack-sub .ed-stack-sub-name')].map((b) => b.textContent)).toEqual(['Brick frame', 'Wall']);
    expect(FEATURE_TYPES.height.subRows({ ref: { id: 'h', raster: { cols: 1, rows: 1 } } }).map((s) => s.name)).toEqual(['Layer 1']);
  });
});

describe('selecting a row switches the editor to that layer\'s tools', () => {
  it('Draw -> its layer active + Draw tab; Lattice -> Lattice tab; Frame -> Frame tab; a Brick part -> its layer + Brick tab', async () => {
    mount();
    await selectEditorRow('layer:1');
    expect(window.svgEditor._activeLayer).toBe('1');
    expect(getEditorTab()).toBe('lattice');
    await selectEditorRow('frame');
    expect(getEditorTab()).toBe('frame');
    expect(editorSelection().key).toBe('frame');
    await selectEditorRow('bricks', '3');
    expect(window.svgEditor._activeLayer).toBe('3');
    expect(getEditorTab()).toBe('brick');
    expect(editorSelection()).toEqual({ key: 'bricks', sub: '3' });
    expect($(edRowId('bricks', '3')).closest('.ed-stack-sub').classList.contains('is-selected')).toBe(true);
    // a tap on a row is the same path
    $(edRowId('layer:0')).click();
    await settle(); await settle();
    expect(window.svgEditor._activeLayer).toBe('0');
    expect(getEditorTab()).toBe('artwork');
    expect(rows().find((r) => r.dataset.stackKey === 'layer:0').classList.contains('is-selected')).toBe(true);
  });
  it('Fred 2026-11-27: a row holding the SELECTED sub-layer can be folded (and stays folded on redraws); a new pick opens it', async () => {
    mount();
    const bricks = () => rows().find((r) => r.dataset.stackKey === 'bricks');
    await selectEditorRow('bricks', '3');
    expect(bricks().classList.contains('subs-open')).toBe(true);
    bricks().querySelector('[data-ed-caret]').click();
    expect(bricks().classList.contains('subs-open')).toBe(false);
    refreshEditorStack(); refreshEditorStack();
    expect(bricks().classList.contains('subs-open')).toBe(false); // was re-opened by every redraw
    expect(bricks().classList.contains('sub-selected')).toBe(true); // the folded row still says its layer is selected
    await selectEditorRow('bricks', '4');
    expect(bricks().classList.contains('subs-open')).toBe(true);
  });
  it('the chevron comes BEFORE the icon; a row without sub-layers keeps its room (icons line up)', () => {
    mount();
    const head = (k) => rows().find((r) => r.dataset.stackKey === k).querySelector('.layer-card-head');
    for (const k of ['bricks', 'layer:0', 'layer:1']) {
      const kids = [...head(k).children];
      const caret = kids.findIndex((c) => c.classList.contains('ed-stack-caret'));
      expect(caret, k).toBeGreaterThanOrEqual(0);
      expect(caret, k).toBeLessThan(kids.findIndex((c) => c.classList.contains('layer-card-icon')));
    }
    // Fred 2026-11-30: a Vector folds its inner layers (as a Pixel its paint layers); owner 2026-12-23: a generated Lattice
    // is ONE feature folding its kind layers (here its Rails)
    expect(head('layer:0').querySelector('[data-ed-caret]')).not.toBeNull();
    expect(head('layer:1').querySelector('[data-ed-caret]')).not.toBeNull();
  });
  it('an STL row selects the STL panel (no 2D view yet)', async () => {
    mount();
    await selectEditorRow('stl:s1');
    expect(getEditorTab()).toBe('stl');
    expect(editorSelection().key).toBe('stl:s1');
  });
});

describe('per breakpoint: the list folds to its title line (the selected path) only when the user folds it', () => {
  it('phone: starts folded, then only the user folds / unfolds it (owner 2026-12-23, "a conscious collapse"): its title line chevron (the drawer told), a pick leaves it; desktop: open the same', async () => {
    // Fred 2026-11-24: the drawer (and the fold) only below 768 px; a tablet / a narrow window gets the desktop column
    expect(EDITOR_STACK_LAYOUTS.map((L) => [L.id, L.fold])).toEqual([['phone', true], ['desktop', true]]); // the same title line folds both
    expect(EDITOR_STACK_LAYOUTS[0].query).toContain('(max-width: 767px)');
    mount((q) => q.includes('max-width: 767px'));
    await selectEditorRow('layer:0');
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true); // the phone starts folded (EDITOR_STACK_LAYOUTS startFolded)
    expect($('editorLayerStack').dataset.layout).toBe('phone');
    const unfolded = vi.fn();
    document.addEventListener('editorLayerStackUnfolded', unfolded); // editor-drawer.js STACK_UNFOLDED_EVENT: a drawer at peek makes room
    $('editorLayerStackPathToggle').click();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect(unfolded).toHaveBeenCalledTimes(1);
    document.removeEventListener('editorLayerStackUnfolded', unfolded);
    $(edRowId('bricks')).click();
    for (let i = 0; i < 50 && getEditorTab() !== 'brick'; i++) await settle();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    _resetLayerStackForTests();
    mount();
    await selectEditorRow('layer:0');
    refreshEditorStack();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect($('editorLayerStack').style.getPropertyValue('--ed-stack-max-rows')).toBe('6');
  });
});

describe('+ Add layer in the editor: the same picker', () => {
  it('an inEditor ADD_PICKERS entry: the same FEATURE_ADD_TYPES tiles through mountIconGrid', () => {
    mount();
    const p = ADD_PICKERS.find((x) => x.inEditor);
    expect(p.grid).toBe('editorLayerStackAddGrid');
    expect($('editorLayerStackAdd').classList.contains('icon-grid-picker')).toBe(true);
    expect([...$('editorLayerStackAddGrid').querySelectorAll('.layer-add-option')].map((b) => b.id)).toEqual(FEATURE_ADD_TYPES.map((t) => `editorLayerStackAdd_${t}`));
  });
});

describe('a NEW layer is named by its type', () => {
  it('Vector N one past the last on screen; a board with only brick parts starts at Vector 1 (was "Layer 3")', () => {
    expect(typedLayerName([])).toBe('Vector 1');
    expect(typedLayerName([{ name: 'Wall' }, { name: 'Brick frame' }])).toBe('Vector 1');
    expect(typedLayerName([{ name: 'Vector 1' }, { name: 'Vector 4' }, { name: 'Lines' }])).toBe('Vector 5');
    expect(typedLayerName([{ name: 'Lattice 2' }], 'Lattice')).toBe('Lattice 3');
    const ed = { _layers: [{ id: '3', name: 'Wall', brickKind: 'wall' }, { id: '4', name: 'Brick frame', brickKind: 'frame' }], _activeLayer: null, _nextLayerId: 5 };
    expect(addLayer(ed, { skipUndo: true }).name).toBe('Vector 1');
    // a name given is kept (a saved layer, a brick kind, a lattice)
    expect(addLayer(ed, { name: 'Rails', skipUndo: true }).name).toBe('Rails');
  });
});

describe('phase 2: every row keeps its EYE; the old Layers row\'s other controls are the ⋯ entries -- the tree\'s Properties (owner 2026-12-23)', () => {
  const item = (key) => stackItems().find((i) => i.key === key);
  it('the eye on a Draw row, on the Bricks row and on each Brick part; it hides / shows the layer (no Stamp box on a row)', async () => {
    mount();
    expect(document.querySelector('#editorLayerStackList .layer-card-enable')).toBeNull();
    for (const id of ['edStackEye_layer_0', 'edStackEye_bricks', 'edStackEye_bricks__3', 'edStackEye_bricks__4']) expect($(id), id).toBeTruthy();
    $('edStackEye_layer_0').click();
    await settle();
    expect(window.svgEditor._layers[0].visible).toBe(false);
    expect($('edStackEye_layer_0').getAttribute('aria-pressed')).toBe('false');
    $('edStackEye_bricks').click(); // all the parts
    await settle();
    expect(window.svgEditor._layers.filter((l) => l.brickKind).map((l) => l.visible)).toEqual([false, false]);
  });
  it('a layer\'s menu: rename, stamp (carve), own colours, lock, delete -- the old row\'s carve / colour / lock / rename / delete', () => {
    mount();
    expect(rowMenuItems(rowSubject(item('layer:0'))).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']);
    expect(rowMenuItems(rowSubject(item('bricks'), '3')).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']);
    expect(rowMenuItems(rowSubject(item('stl:s1'))).map((m) => m.id)).toEqual(['stamp', 'editBase', 'delete']); // MESH-SANDBOX: Edit base model
    // + a Vector's inner layer and a several-layer Vector's row (Fred 2026-11-30, tests/vector-inner-layers.test.js)
    expect(Object.keys(EDITOR_ROW_EYE)).toEqual(['layer', 'inner', 'vector', 'lattice', 'patch', 'bricks', 'paint', 'pen']); // + a Plot's pen layer (2026-12-30)
    // a height patch's paint layers: up / down / delete as the Height panel's retired rows had them
    const rec = { id: 'h', name: 'Height 1', layers: [{ id: 'a', name: 'Paint 1', kind: 'paint', raster: { cols: 1, rows: 1 } }, { id: 'b', name: 'Paint 2', kind: 'paint', raster: { cols: 1, rows: 1 } }] };
    P.heightLayers = [rec];
    expect(rowMenuItems({ kind: 'paint', patch: 'h', id: 'b' }).map((m) => m.id)).toEqual(['rename', 'down', 'toFeature', 'delete']); // + Move to new feature (Fred 2026-12-27)
    expect(rowMenuItems({ kind: 'patch', id: 'h' }).map((m) => m.id)).toEqual(['rename', 'iconLibrary', 'stamp', 'delete']); // + Add an icon (the Icon library into this Pixel feature)
    expect(EDITOR_ROW_MENU.map((m) => m.id)).toEqual(['rename', 'editText', 'iconLibrary', 'stamp', 'colour', 'lock', 'penWidth', 'up', 'down', 'toFeature', 'editBase', 'delete']); // editText: a Pixel Text's words only (tests/pixel-text-edit.test.js); penWidth: a Plot pen row's
  });
  it('the Properties (no ⋯ on a row): a pick runs the app\'s mutator (lock, carve); the ⋯ entries still open as a popover elsewhere', async () => {
    mount();
    window.svgEditor._onChange = vi.fn();
    expect(document.querySelectorAll('#editorLayerStackList [data-ed-menu]').length).toBe(0);
    await selectEditorRow('layer:0');
    document.querySelector('#editorLayerStackList [data-stack-key="layer:0"] > .layer-card-head [data-row-entry="lock"]').click(); // the row's lock
    for (let i = 0; i < 50 && !isUserLocked(window.svgEditor._layers[0]); i++) await settle();
    expect(isUserLocked(window.svgEditor._layers[0])).toBe(true);
    expect(rowMenuItems(rowSubject(item('layer:0'))).map((m) => m.id)).not.toContain('delete'); // a locked layer is never deleted
    expect($('edProps_delete')).toBeNull();
    $('edProps_stamp').click();
    for (let i = 0; i < 50 && window.svgEditor._layers[0].carve !== false; i++) await settle();
    expect(window.svgEditor._layers[0].carve).toBe(false);
    expect(await openRowMenu('frame')).toBeNull(); // the Frame row has no entries
  });
  it('a click on the SELECTED row\'s name renames it in place: Enter writes it (renameLayer), Esc puts it back', async () => {
    mount();
    window.svgEditor._onChange = vi.fn();
    await selectEditorRow('layer:0');
    const title = () => document.querySelector('#editorLayerStackList [data-stack-key="layer:0"] > .layer-card-head .layer-card-title');
    const click = (n) => { n.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5, pointerType: 'mouse' })); n.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5, detail: 1 })); };
    click(title());
    let box = document.querySelector('#editorLayerStackList .ed-stack-rename');
    expect(box.value).toBe('Lines');
    box.value = 'Outline';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    for (let i = 0; i < 50 && window.svgEditor._layers[0].name !== 'Outline'; i++) await settle();
    expect(window.svgEditor._layers[0].name).toBe('Outline');
    expect($(edRowId('layer:0')).textContent).toBe('Outline');
    click(title());
    box = document.querySelector('#editorLayerStackList .ed-stack-rename');
    box.value = 'Nope';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(window.svgEditor._layers[0].name).toBe('Outline');
    expect(document.querySelector('#editorLayerStackList .ed-stack-rename')).toBeNull();
  });
  it('the old Layers list is gone from the palette (its controls all have a home above)', () => {
    for (const id of ['editorLayersList', 'editorLayersHeader', 'editorAddLayer', 'drawLayersBody']) expect(HTML.includes(`id="${id}"`), id).toBe(false);
    expect(HTML.includes('id="brickStartHint"')).toBe(true); // the Brick start hint stays (its own slot)
  });
});

describe('the stack READS LIKE THE PIECE (Fred 2026-11-25): top row = stamped last + drawn on top; below the line = the body', () => {
  // an editor with a real drawing: two Draw layers' nodes, in the roster's order (later = drawn on top)
  function withDrawing() {
    mount();
    const ed = window.svgEditor;
    ed._layers.push({ id: '5', name: 'Draw 2', visible: true, carve: true, depth: 0.2, profile: 'vbit', angle: 90 });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(g);
    for (const id of ['0', '5']) { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); r.setAttribute('data-layer', id); g.appendChild(r); }
    document.body.appendChild(svg);
    const wrap = (n) => ({ node: n, attr: (k) => n.getAttribute(k), addClass: (c) => n.classList.add(c), removeClass: (c) => n.classList.remove(c), hasClass: (c) => n.classList.contains(c) });
    ed._sketchLayer = { node: g, children: () => { const a = [...g.children].map(wrap); a.toArray = () => a; return a; } }; // svg.js's List shape
    ed._selectedElements = [];
    ed._onChange = vi.fn();
    refreshEditorStack();
    return { ed, g };
  }
  const drawn = (g) => [...g.children].map((n) => n.getAttribute('data-layer'));
  const shown = (id) => [...$(id).children].map((c) => c.dataset.stackKey || `fixed:${c.dataset.stackFixed}`);
  const pe = (el, type, clientY) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, clientX: 5, clientY }));
  const layoutRows = (id) => [...$(id).children].forEach((c, i) => { c.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40, height: 40, left: 0, right: 300, width: 300 }); });

  it('the display is the stamp order REVERSED, in both views: the Frame on top, then top-only detail, the line, the body', () => {
    mount();
    P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }, { id: 's2', name: 'Rose', placement: 'afterBack' }];
    refreshLayerStack();
    expect(STACK_DISPLAY).toEqual({ topRow: 'stampedLast', aboveLine: 'afterBack', belowLine: 'withSurface', fixedRows: 'top' });
    // stamp order (stackSequence reads the rows bottom to top): unchanged
    expect(stackSequence($('layerStackList'))).toEqual([BACK_LINE_KEY, 'layer:0', 'layer:1', 'bricks', 'stl:s1', THICKEN_LINE_KEY, 'stl:s2']);
    expect(shown('layerStackList')).toEqual(['fixed:frame', 'stl:s2', THICKEN_LINE_KEY, 'stl:s1', 'bricks', 'layer:1', 'layer:0', BACK_LINE_KEY]);
    expect(shown('editorLayerStackList')).toEqual(['fixed:frame', 'stl:s2', THICKEN_LINE_KEY, 'stl:s1', 'bricks', 'layer:1', 'layer:0', BACK_LINE_KEY]);
    // above the line = top-only detail (dashed), below = the body
    const card = (key) => [...$('layerStackList').children].find((c) => c.dataset.stackKey === key);
    expect(card('stl:s2').classList.contains('layer-card-after')).toBe(true);
    expect(card('layer:0').classList.contains('layer-card-after')).toBe(false);
    expect(card(THICKEN_LINE_KEY).textContent).toContain('↓ body · ↑ top only'); // the line's words (the owner's mock 2026-12-23), both lists
  });
  it('a saved board is not touched by the new display: no order written, every placement as stored, the roster as stored', () => {
    const { ed } = withDrawing();
    P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }, { id: 's2', name: 'Rose', placement: 'afterBack' }];
    refreshLayerStack();
    expect(P.layerOrder).toBeNull();
    expect(P.stlLayers.map((r) => r.placement)).toEqual(['withSurface', 'afterBack']);
    expect(ed._layers.map((l) => l.id)).toEqual(['0', '1', '3', '4', '5']);
    expect(ed._layers.some((l) => 'placement' in l)).toBe(false);
  });
  it('an untouched board: the TOP row draws on top from the start (the last stamped = the last in the roster)', () => {
    const { ed, g } = withDrawing();
    const top = shown('editorLayerStackList').find((k) => k.startsWith('layer:'));
    expect(top).toBe('layer:5'); // Draw 2, the top Draw row
    expect(drawn(g).at(-1)).toBe('5'); // ... is drawn last, on top
    expect(drawOrderForStack(stackSequence($('editorLayerStackList')).filter((k) => k !== THICKEN_LINE_KEY), ed._layers)).toBeNull(); // already one order
  });
  it('a drag UP = stamped later + drawn on top; ONE editor step; the placement stays (a move within the body)', async () => {
    const { ed, g } = withDrawing();
    expect(shown('editorLayerStackList')).toEqual(['fixed:frame', THICKEN_LINE_KEY, 'stl:s1', 'layer:5', 'bricks', 'layer:1', 'layer:0', BACK_LINE_KEY]); // nothing top-only: the line under the Frame
    expect(drawn(g)).toEqual(['0', '5']);
    const steps = ed.pushState.mock.calls.length;
    layoutRows('editorLayerStackList');
    // Draw 1 (row 6) dragged UP above Draw 2 (row 3), pressed on its row (Fred 2026-11-30: no ≡ handle, ROW_DRAG)
    const h = [...$('editorLayerStackList').children][6].querySelector('.layer-card-name');
    pe(h, 'pointerdown', 6 * 40 + 10); pe(h, 'pointermove', 3 * 40 + 10); pe(h, 'pointerup', 3 * 40 + 10);
    for (let i = 0; i < 5; i++) await settle();
    expect(P.layerOrder).toEqual(['layer:1', 'bricks', 'layer:5', 'layer:0', 'stl:s1']); // Draw 1 stamped after Draw 2
    expect(drawn(g)).toEqual(['5', '0']); // Draw 1 on top
    expect(ed._layers.map((l) => l.id)).toEqual(['1', '3', '4', '5', '0']); // the roster = the stamp order
    expect(ed._layers.find((l) => l.id === '0')).not.toHaveProperty('placement');
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
    expect(shown('editorLayerStackList').slice(0, 5)).toEqual(['fixed:frame', THICKEN_LINE_KEY, 'stl:s1', 'layer:0', 'layer:5']);
  });
  it('a drag ABOVE the line = top-only (afterBack), BELOW = the body (withSurface): the stored field, as before', async () => {
    withDrawing();
    layoutRows('editorLayerStackList');
    const rowsNow = () => [...$('editorLayerStackList').children];
    const h = rowsNow()[6].querySelector('.layer-card-name'); // Draw 1, at the bottom of the body
    pe(h, 'pointerdown', 6 * 40 + 10); pe(h, 'pointermove', 10); pe(h, 'pointerup', 10); // above the line (over the Frame row: under it)
    for (let i = 0; i < 5; i++) await settle();
    expect(window.svgEditor._layers.find((l) => l.id === '0').placement).toBe('afterBack');
    expect(shown('editorLayerStackList').slice(0, 4)).toEqual(['fixed:frame', 'layer:0', THICKEN_LINE_KEY, 'stl:s1']);
  });
  it('a drop never lands above the Frame row (it stays first); past the last row = the end of the list', async () => {
    withDrawing();
    layoutRows('editorLayerStackList');
    const h = [...$('editorLayerStackList').children][3].querySelector('.layer-card-name'); // Draw 2
    pe(h, 'pointerdown', 3 * 40 + 10); pe(h, 'pointermove', -40); pe(h, 'pointerup', -40); // above everything
    for (let i = 0; i < 5; i++) await settle();
    expect(shown('editorLayerStackList').slice(0, 2)).toEqual(['fixed:frame', 'layer:5']);
    layoutRows('editorLayerStackList');
    const h2 = [...$('editorLayerStackList').children].find((c) => c.dataset.stackKey === 'layer:5').querySelector('.layer-card-name');
    pe(h2, 'pointerdown', 1 * 40 + 10); pe(h2, 'pointermove', 20 * 40); pe(h2, 'pointerup', 20 * 40);
    for (let i = 0; i < 5; i++) await settle();
    expect(shown('editorLayerStackList')[0]).toBe('fixed:frame');
    expect(shown('editorLayerStackList').at(-1)).toBe('layer:5');
  });
  it('Undo puts both back: the stamp order rides in the editor step (undo part), the roster + nodes are the step\'s own', async () => {
    const { ed, g } = withDrawing();
    const before = { layers: [...ed._layers], parts: takeUndoParts() };
    expect(before.parts).toHaveProperty('layerOrder', null);
    await applyStackDrop(['layer:1', 'bricks', 'layer:5', 'layer:0', 'stl:s1', THICKEN_LINE_KEY]);
    expect(drawn(g)).toEqual(['5', '0']);
    ed._layers = before.layers; // Undo = the editor restores that entry: its roster (+ the drawing) and its parts
    restoreUndoParts(before.parts);
    syncLayerZOrder(ed);
    expect(P.layerOrder).toBeNull();
    expect(drawn(g)).toEqual(['0', '5']);
    refreshEditorStack();
    expect(stackSequence($('editorLayerStackList'))).toEqual([BACK_LINE_KEY, 'layer:0', 'layer:1', 'bricks', 'layer:5', 'stl:s1', THICKEN_LINE_KEY]);
  });
  it('+ Add layer: a new layer keeps today\'s stored placement (the body) and lands at the top of the body, just BELOW the line', async () => {
    withDrawing();
    window.svgEditor._onChange = vi.fn();
    const key = await addStackFeature('draw');
    expect(window.svgEditor._layers.at(-1)).not.toHaveProperty('placement');
    const s = shown('editorLayerStackList');
    expect(s[s.indexOf(THICKEN_LINE_KEY) + 1]).toBe(key);
  });
});
