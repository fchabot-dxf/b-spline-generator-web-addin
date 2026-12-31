/**
 * THE EDITOR TREE'S ACTIONS AND LOOK (owner 2026-12-23):
 *  - "these should be 4 small icon button, actually move i dont need, i just drag.. layer name doesnt need to be there, you
 *    see how to rename a file in other soft, its a single click on the text that open the input": the Properties box under
 *    the tree is an ICON BAR (no Name box, icon-only buttons with a name each); a click on the SELECTED row's name renames
 *    it in place (Enter writes through the kind's own rename, Esc puts it back, a drag never renames). Move up / down stay
 *    for a Vector's / a Pixel's LAYER rows only: those rows do not drag in the tree (measured with real input,
 *    tools/repro/editor_tree_probe.mjs props-drag) -- the feature rows, which drag, never had them;
 *  - "half and half": the LOCK is on every row beside the eye (a row toggle, the eye's mechanism); + Layer / Stamp /
 *    Colours / Delete in the bar;
 *  - "a right click or hold touch should show all of these too": a row's menu, every action, label + icon;
 *  - "we should be able to change the style of the list" / "I'd pick in the layer list by right clicking" / "this is for all
 *    layers at a time": core/layer-list-style.js, a per-device preference (compact / previews), never in a saved board, picked
 *    from the LIST's own menu (its title bar, its empty area) -- never a row's; one structure: a chevron on a feature with
 *    layers, no guide lines;
 *  - "I'd prefer a conscious collapse": the phone's list folds only by the user's own action (its Layers button, the title
 *    bar's fold, its separator all the way up), never by a pick; the fold is kept for the session;
 *  - "can the plus be a hover menu with the features to choose": the title line's + opens the Add feature picker as a
 *    MENU (FEATURE_ADD_TYPES, icon + label rows): a mouse's hover (after a short delay; it closes after the pointer leaves),
 *    a click, a finger's tap, the keyboard; the bar's Add layer is a file-plus, "Add layer to <feature>", greyed when the
 *    feature takes no layers;
 *  - "maybe a second separator for the layer panel": a grab bar under the list (the editor's one splitter) sets its height,
 *    stored per device; all the way up folds it, down from folded opens it.
 * Real shapes: the palette's own drawer markup, an editor roster as the app keeps it (a two-layer Vector, a Lattice, bricks),
 * a Pixel patch with two paint layers, the real setEditorTab registry, the editor's own context-menu popover.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, persistableP, saveLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { uiIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { MULTISELECT_HOLD_MS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-multiselect-gesture.js';
import {
  LAYER_LIST_STYLES, LAYER_LIST_STYLE_DEFAULT, LAYER_LIST_STYLE_KEY, layerListStyle, setLayerListStyle,
} from '../bspline-frame-builder/b-spline-gen/html/core/layer-list-style.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};
const settle = () => new Promise((r) => setTimeout(r, 0));
const waitFor = async (test) => { for (let i = 0; i < 80 && !test(); i++) await new Promise((r) => setTimeout(r, 10)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkEditor() {
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '8', name: 'Vines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
  ];
  return { _layers: layers, _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn() };
}
const pixel = () => ({ id: 'h1', name: 'Pixel 1', enabled: true, layers: [
  { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } },
  { id: 'b', name: 'Paint 2', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } }] });
function mount({ phone = false } = {}) {
  window.matchMedia = (q) => ({ matches: phone && /max-width/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<div id="editorDrawerBody"'));
  document.body.innerHTML = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
    + `${drawer}<div id="editorDrawerBody" class="editor-drawer-body"></div></div></div>`;
  window.svgEditor = mkEditor();
  P.stlLayers = [];
  P.heightLayers = [pixel()];
  P.layerOrder = null;
  S.initLayerStack();
  S.refreshEditorStack();
}
const ready = async () => { await waitFor(() => !!$('editorLayerStackList').childElementCount); await settle(); await settle(); };
const layer = (id) => window.svgEditor._layers.find((l) => l.id === id);
const head = (key) => document.querySelector(`#editorLayerStackList [data-stack-key="${key}"] > .layer-card-head`);
const subRow = (key, sub) => $(S.edRowId(key, sub)).closest('.ed-stack-sub');
const nameOf = (key, sub = null) => (sub == null ? head(key).querySelector('.layer-card-title') : subRow(key, sub).querySelector('.ed-stack-sub-name'));
const renameBox = () => document.querySelector('#editorLayerStackList .ed-stack-rename');
/** A real-shaped pointer click: its press (where, by what), then the click (where it was released). */
function pointerClick(node, { x = 5, y = 5, upX = x, upY = y, type = 'mouse' } = {}) {
  node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 3, pointerType: type, button: 0, clientX: x, clientY: y }));
  document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 3, pointerType: type, button: 0, clientX: upX, clientY: upY }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: upX, clientY: upY, detail: 1 }));
}
const menu = () => document.querySelector('.context-menu-popover');
const menuLabels = () => [...(menu()?.querySelectorAll('.context-menu-row-label') || [])].map((n) => n.textContent);

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; localStorage.removeItem(LAYER_LIST_STYLE_KEY); });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  menu()?.remove();
  window.svgEditor = null;
  S._resetLayerStackForTests();
  setEditorTab('artwork');
  localStorage.removeItem(LAYER_LIST_STYLE_KEY);
});

describe('the bar under the tree: no Name box, small icon-only buttons', () => {
  it('no Name row; every button is an icon (an svg, no text) with its own aria-label + title; Delete is the red one', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0');
    expect($('edPropsName')).toBeNull();
    expect(document.querySelector('#editorLayerProps input')).toBeNull();
    const btns = [...document.querySelectorAll('#editorLayerProps [data-ed-prop]')];
    expect(btns.map((b) => b.dataset.edProp)).toEqual(['addLayer', 'stamp', 'colour', 'delete']);
    for (const b of btns) {
      expect(b.querySelector('svg'), b.id).toBeTruthy();
      expect(b.textContent.trim(), b.id).toBe('');
      expect(b.getAttribute('aria-label'), b.id).toBeTruthy();
      expect(b.title, b.id).toBeTruthy();
    }
    expect($('edProps_addLayer').getAttribute('aria-label')).toBe('Add layer to Lines'); // owner 2026-12-23: names the feature
    expect($('edProps_delete').classList.contains('ed-props-danger')).toBe(true);
    expect($('edProps_lock')).toBeNull(); // the lock is the row's (below)
  });
  it('Move up / down only on a LAYER row (they do not drag); a FEATURE row (it drags) never has them; a Pixel paint layer the same', async () => {
    mount();
    await ready();
    const entries = () => [...document.querySelectorAll('#editorLayerProps [data-ed-prop]')].map((b) => b.dataset.edProp);
    for (const key of ['layer:0', 'layer:1', 'height:h1', 'bricks', 'layer:8']) {
      await S.selectEditorRow(key);
      expect(entries(), key).not.toContain('up');
      expect(entries(), key).not.toContain('down');
    }
    await S.selectEditorRow('height:h1', 'b'); // the top paint layer
    expect(entries()).toEqual(['addLayer', 'down', 'delete']);
    expect($('edProps_down').getAttribute('aria-label')).toBe('Move down');
  });
  it('the bar keeps one row; a finger gets 36 x 32 buttons, a mouse the PC mockup\'s 28 x 24 (owner 2026-12-23)', () => {
    const rule = (sel) => { const at = CSS.indexOf(`${sel} {`); return at < 0 ? '' : CSS.slice(at, CSS.indexOf('}', at)); };
    expect(rule('.ed-props-actions')).toMatch(/min-height:\s*32px/);
    expect(rule('.ed-props-btn')).toMatch(/min-width:\s*36px/);
    expect(rule('.ed-props-btn')).toMatch(/height:\s*32px/);
    expect(CSS).toContain('    .ed-props-btn { min-height: 32px; }'); // the coarse block
    const fine = rule('    .ed-stack[data-list-style] ~ .ed-props .ed-props-btn');
    expect(fine).toMatch(/width: 28px/);
    expect(fine).toMatch(/height: 24px/);
  });
});

describe('rename in place: a click on the SELECTED row\'s name (file-manager style)', () => {
  it('the first click selects, the next one on its name opens the box; Enter writes the feature\'s name (one step)', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:8', null);
    pointerClick(nameOf('layer:0')); // another row: this click selects it
    await waitFor(() => S.editorSelection().key === 'layer:0');
    expect(renameBox()).toBeNull();
    pointerClick(nameOf('layer:0'));
    expect(renameBox()).toBeTruthy();
    expect(renameBox().value).toBe('Lines');
    window.svgEditor.pushState.mockClear();
    renameBox().value = 'Vines 2';
    renameBox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await waitFor(() => layer('0').name === 'Vines 2');
    expect(layer('0').name).toBe('Vines 2');
    expect(window.svgEditor.pushState).toHaveBeenCalledTimes(1);
    expect(renameBox()).toBeNull();
    expect(nameOf('layer:0').textContent).toBe('Vines 2');
  });
  it('a Vector LAYER row: its own layer name (renameInnerLayer); Esc puts it back; a blur writes', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '6');
    pointerClick(nameOf('layer:0', '6'));
    expect(renameBox().value).toBe('Layer 2');
    renameBox().value = 'Nope';
    renameBox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(layer('6').layerName).toBe('Layer 2');
    expect(renameBox()).toBeNull();
    pointerClick(nameOf('layer:0', '6'));
    renameBox().value = 'Leaves';
    renameBox().dispatchEvent(new FocusEvent('blur'));
    await waitFor(() => layer('6').layerName === 'Leaves');
    expect(layer('6').layerName).toBe('Leaves');
  });
  it('a press that MOVED (a drag) never renames, nor a key\'s click (no pointer); the same click held still does', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '6');
    pointerClick(nameOf('layer:0', '6'), { x: 5, y: 5, upX: 5, upY: 40 });
    expect(renameBox()).toBeNull();
    nameOf('layer:0', '6').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(renameBox()).toBeNull();
    pointerClick(nameOf('layer:0', '6'), { x: 5, y: 5, upX: 6, upY: 6 }); // within the mouse's click threshold
    expect(renameBox()).toBeTruthy();
  });
  it('a row with no name of its own (the tree\'s Lattice group, Bricks) never opens a box; a Lattice kind layer (its own name) does', async () => {
    mount();
    await ready();
    for (const key of ['layer:1', 'bricks']) {
      await S.selectEditorRow(key);
      pointerClick(nameOf(key));
      expect(renameBox(), key).toBeNull();
    }
    await S.selectEditorRow('layer:1', '2');
    pointerClick(nameOf('layer:1', '2'));
    expect(renameBox().value).toBe('Ties');
  });
});

describe('the LOCK on every row (owner: "the eye and the lock on each row")', () => {
  it('a lockable row has the eye then the lock; faint (is-off) unlocked, pressed locked; a row kind without one keeps its room', async () => {
    mount();
    await ready();
    const lock = (n) => n.querySelector('[data-row-entry="lock"]');
    const vec = head('layer:0');
    const ctl = [...vec.querySelectorAll('[data-ed-eye], [data-row-entry]')].map((b) => (b.dataset.edEye ? 'eye' : b.dataset.rowEntry));
    expect(ctl).toEqual(['eye', 'lock']);
    expect(lock(vec).classList.contains('is-off')).toBe(true);
    expect(lock(vec).getAttribute('aria-pressed')).toBe('false');
    expect(lock(vec).getAttribute('aria-label')).toBe('Lock: Lines');
    expect(lock(vec).querySelector('svg.lucide-lock-open')).toBeTruthy();
    // a Lattice kind layer row (a 'layer'), the Lattice group row: their own lock; a Pixel, a paint layer, an inner layer: none
    expect(lock(subRow('layer:1', '2'))).toBeTruthy();
    expect(lock(head('layer:1'))).toBeTruthy();
    for (const n of [head('height:h1'), subRow('height:h1', 'a'), subRow('layer:0', '6'), head('bricks')]) {
      expect(lock(n)).toBeNull();
      expect(n.querySelector('.ed-stack-tog-none')).toBeTruthy();
    }
  });
  it('a tap locks / unlocks through the app\'s own setLayerLocked, never selects the row; the toggle shows it', async () => {
    mount();
    await ready();
    await S.selectEditorRow('height:h1');
    head('layer:8').querySelector('[data-row-entry="lock"]').click();
    await waitFor(() => !!layer('8').userLocked);
    expect(layer('8').userLocked).toBe(true);
    expect(S.editorSelection().key).toBe('height:h1');
    const lock = head('layer:8').querySelector('[data-row-entry="lock"]');
    expect(lock.classList.contains('is-off')).toBe(false);
    expect(lock.getAttribute('aria-pressed')).toBe('true');
    expect(lock.querySelector('svg.lucide-lock')).toBeTruthy();
    lock.click();
    await waitFor(() => !layer('8').userLocked);
    expect(!!layer('8').userLocked).toBe(false);
  });
  it('a press on the lock never arms a row drag (ROW_DRAG not)', () => {
    expect(S.ROW_DRAG.not.split(',').map((x) => x.trim())).toContain('.ed-stack-tog');
  });
});

describe('a row\'s MENU: right-click, or a finger\'s hold -- every action of the row, label + icon', () => {
  it('a right-click on a row selects it and opens every action that applies, in order, each with its icon', async () => {
    mount();
    await ready();
    await S.selectEditorRow('height:h1');
    head('layer:8').querySelector('.layer-card-title').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2, clientX: 9, clientY: 9 }));
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 });
    head('layer:8').querySelector('.layer-card-title').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true); // never the browser's own menu
    await waitFor(() => !!menu());
    expect(S.editorSelection()).toEqual({ key: 'layer:8', sub: null });
    expect(menuLabels()).toEqual(['Rename…', 'Stamp into the surface (3D)', 'Its own colours', 'Add a layer', 'Lock', 'Download', 'Delete']); // Download: a feature row's own file (Fred 2026-12-25, main/download-menu.js FEATURE_DOWNLOADS)
    expect([...menu().querySelectorAll('.context-menu-row-icon')].every((n) => !!n.querySelector('svg'))).toBe(true);
    expect(S.rowMenuEntries('height:h1', 'b').map((m) => m.id)).toEqual(['rename', 'addLayer', 'down', 'toFeature', 'delete']); // + Move to new feature (Fred 2026-12-27)
  });
  it('a finger held still on a LAYER row opens its menu on release; a hold that moves does not; a quick tap only selects', async () => {
    mount({ phone: true });
    await ready();
    await S.selectEditorRow('layer:0', '6', { keepOpen: true });
    const pick = () => $(S.edRowId('layer:0', '6'));
    const press = (n, type, x, y) => n.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', button: 0, clientX: x, clientY: y }));
    // held still
    press(pick(), 'pointerdown', 20, 20);
    await sleep(MULTISELECT_HOLD_MS + 60);
    expect(subRow('layer:0', '6').classList.contains('is-held')).toBe(true);
    press(document, 'pointerup', 20, 20);
    await waitFor(() => !!menu());
    expect(menuLabels()).toEqual(['Rename…', 'Stamp into the surface (3D)', 'Its own colours', 'Add a layer', 'Move down', 'Move to new feature', 'Delete']); // Stamp + Colour on every layer row too (Fred 2026-12-26)
    menu().remove();
    // held, then moved past the finger's threshold: no menu (a layer row does not drag either)
    press(pick(), 'pointerdown', 20, 20);
    await sleep(MULTISELECT_HOLD_MS + 60);
    press(document, 'pointermove', 20, 60);
    press(document, 'pointerup', 20, 60);
    await sleep(30);
    expect(menu()).toBeNull();
    // moved BEFORE its hold (a swipe): no menu
    press(pick(), 'pointerdown', 20, 20);
    press(document, 'pointermove', 20, 60);
    await sleep(MULTISELECT_HOLD_MS + 60);
    press(document, 'pointerup', 20, 60);
    await sleep(30);
    expect(menu()).toBeNull();
    // a quick tap: no menu
    press(pick(), 'pointerdown', 20, 20);
    await sleep(40);
    press(document, 'pointerup', 20, 20);
    await sleep(MULTISELECT_HOLD_MS + 60);
    expect(menu()).toBeNull();
  });
  it('a pick runs the action: Delete through the row kind\'s own delete; Rename opens the box in the row', async () => {
    mount();
    await ready();
    await S.selectEditorRow('height:h1');
    await S.openRowMenu('layer:0', '6', { clientX: 5, clientY: 5 });
    await waitFor(() => !!menu());
    expect(S.editorSelection()).toEqual({ key: 'layer:0', sub: '6' }); // it acts on the row it opened on: selected first
    expect(menuLabels()).toContain('Add a layer'); // the bar's + Layer too (one table)
    [...menu().querySelectorAll('.context-menu-row')].find((b) => b.textContent.includes('Delete')).click();
    await waitFor(() => !layer('6'));
    expect(layer('6')).toBeUndefined();
    await S.openRowMenu('layer:8', null, { clientX: 5, clientY: 5 });
    await waitFor(() => !!menu());
    [...menu().querySelectorAll('.context-menu-row')].find((b) => b.textContent.includes('Rename')).click();
    await waitFor(() => !!renameBox());
    expect(renameBox().value).toBe('Vines');
    expect(renameBox().closest('[data-stack-key]').dataset.stackKey).toBe('layer:8');
  });
});

describe('the list STYLE: a per-device preference (compact / previews), never in a saved board', () => {
  it('nothing stored = compact; set -> read back (a reload reads the same key); an unknown stored value reads as the default', () => {
    expect(LAYER_LIST_STYLES.map((s) => s.id)).toEqual(['compact', 'previews']);
    expect(LAYER_LIST_STYLE_DEFAULT).toBe('compact');
    expect(layerListStyle()).toBe('compact');
    setLayerListStyle('previews');
    expect(localStorage.getItem(LAYER_LIST_STYLE_KEY)).toBe('previews');
    expect(layerListStyle()).toBe('previews');
    localStorage.setItem(LAYER_LIST_STYLE_KEY, 'neon');
    expect(layerListStyle()).toBe('compact');
  });
  it('the tree box wears it (data-list-style) and follows a change at once', async () => {
    mount();
    await ready();
    expect($('editorLayerStack').dataset.listStyle).toBe('compact');
    setLayerListStyle('previews');
    expect($('editorLayerStack').dataset.listStyle).toBe('previews');
  });
  it('a saved board / session never carries it', () => {
    setLayerListStyle('previews');
    expect(JSON.stringify(persistableP())).not.toMatch(/layerListStyle|previews/);
    saveLastSession();
    expect(localStorage.getItem('splineGenLastSession') || '').not.toMatch(/layerListStyle/);
  });
  it('the choice lives in the LIST\'s own menu (owner: "I\'d pick in the layer list by right clicking"): a right-click on its title bar lists the styles, the one in use marked; a pick switches the whole list and is remembered', async () => {
    mount();
    await ready();
    const title = $('editorLayerStackTitle');
    title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2, clientX: 9, clientY: 9 }));
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 });
    title.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    await waitFor(() => !!menu());
    expect(menuLabels()).toEqual(['List: Compact', 'List: Previews']);
    const rows = [...menu().querySelectorAll('.context-menu-row')];
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(rows[0].querySelector('svg.lucide-check')).toBeTruthy();
    rows[1].click();
    expect($('editorLayerStack').dataset.listStyle).toBe('previews');
    expect(localStorage.getItem(LAYER_LIST_STYLE_KEY)).toBe('previews'); // a reload reads it back (layerListStyle, above)
    // the list's empty area too; it now marks Previews
    $('editorLayerStackList').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 300 }));
    await waitFor(() => !!menu());
    expect([...menu().querySelectorAll('.context-menu-row')].map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    menu().remove();
    expect(HTML).not.toMatch(/id="settingsLayerListStyleRow"/); // not a Settings row
  });
  it('a ROW\'s menu never offers the list style (it is for every layer at once)', async () => {
    mount();
    await ready();
    await S.openRowMenu('layer:8', null, { clientX: 5, clientY: 5 });
    await waitFor(() => !!menu());
    expect(menuLabels().some((l) => l.startsWith('List:'))).toBe(false);
  });
  it('a finger held on the title bar opens the list\'s menu on release', async () => {
    mount({ phone: true });
    await ready();
    const title = $('editorLayerStackTitle');
    title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 4, pointerType: 'touch', button: 0, clientX: 30, clientY: 30 }));
    await sleep(MULTISELECT_HOLD_MS + 60);
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 4, pointerType: 'touch', button: 0, clientX: 30, clientY: 30 }));
    await waitFor(() => !!menu());
    expect(menuLabels()).toEqual(['List: Compact', 'List: Previews']);
  });
  it('one structure: a chevron on a feature with layers (▾ open / ▸ closed), none on its layer rows, no guide lines; each row has its preview slot before its type icon (rowThumbnail: none yet)', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0');
    const caret = head('layer:0').querySelector('[data-ed-caret]');
    expect(caret.querySelector('svg').getAttribute('class')).toBe('lucide lucide-chevron-down'); // open (owner 2026-12-24: the Lucide chevron)
    expect(subRow('layer:0', '6').querySelector('[data-ed-caret]')).toBeNull();
    caret.click();
    expect(head('layer:0').querySelector('[data-ed-caret] svg').getAttribute('class')).toBe('lucide lucide-chevron-right'); // folded
    const kids = [...head('layer:8').children].map((n) => n.className.split(' ')[0]);
    expect(kids.indexOf('ed-stack-thumb')).toBe(kids.indexOf('layer-card-icon') - 1);
    expect(S.rowThumbnail({ key: 'layer:8' })).toBeNull();
    expect(head('layer:8').querySelector('.ed-stack-thumb').childElementCount).toBe(0);
    // the styles block draws no tree guide lines (no ::before / border-left on the layer rows or their group)
    const block = CSS.slice(CSS.indexOf('THE LAYER LIST STYLES'), CSS.indexOf('CONTEXT BAR'));
    expect(block).not.toMatch(/\.ed-stack-sub[^{]*::before|\.ed-stack-subs[^{]*\{[^}]*border-left/);
    expect(block).toMatch(/\.ed-stack\[data-list-style="previews"\] \.ed-stack-thumb \{[^}]*display: inline-flex/);
  });
});

describe('the phone list folds only when the user folds it (owner: "I\'d prefer a conscious collapse")', () => {
  beforeEach(() => { sessionStorage.removeItem(S.EDITOR_LIST_FOLD.key); localStorage.removeItem(S.EDITOR_LIST_SPLIT.storageKey); });
  afterEach(() => { sessionStorage.removeItem(S.EDITOR_LIST_FOLD.key); localStorage.removeItem(S.EDITOR_LIST_SPLIT.storageKey); });
  it('until the user chooses: the phone starts folded (its peek keeps Generate in view), the desktop open; opened, a row picked (a tap) leaves it open, the same row tapped again too', async () => {
    mount();
    await ready();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    S._resetLayerStackForTests();
    mount({ phone: true });
    await ready();
    const pane = $('editorLayerStack');
    expect(pane.classList.contains('is-folded')).toBe(true);
    $(S.EDITOR_TREE.path.toggle).click(); // the user opens it
    expect(pane.classList.contains('is-folded')).toBe(false);
    pointerClick($(S.edRowId('layer:1', '2')));
    await waitFor(() => S.editorSelection().sub === '2');
    expect(S.editorSelection()).toMatchObject({ key: 'layer:1', sub: '2' });
    expect(pane.classList.contains('is-folded')).toBe(false);
    pointerClick($(S.edRowId('layer:1', '2')), { x: 200 }); // the selected row again, off its name
    await settle();
    expect(pane.classList.contains('is-folded')).toBe(false);
    await S.selectEditorRow('height:h1', 'b'); // a pick from elsewhere (the Height panel, a feature switch)
    expect(pane.classList.contains('is-folded')).toBe(false);
  });
  it('the title line\'s chevron folds it (the line then names the selection, keeps the +; the list and its icon bar go), the word Layers opens it; the state is the session\'s (a refresh, a tab switch, the editor reopened keep it)', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '6');
    const pane = $('editorLayerStack');
    const chevron = $(S.EDITOR_TREE.path.toggle);
    expect(chevron.closest('.ed-stack-head')).toBe($('editorLayerStackTitle').parentElement);
    expect(chevron.getAttribute('aria-expanded')).toBe('true');
    expect(chevron.querySelector('svg.lucide-chevron-down')).toBeTruthy();
    expect($('editorLayerStackPath')).toBeNull(); // no separate path row
    chevron.click();
    expect(pane.classList.contains('is-folded')).toBe(true);
    expect($(S.EDITOR_TREE.path.toggle).getAttribute('aria-expanded')).toBe('false');
    expect($(S.EDITOR_TREE.path.toggle).querySelector('svg.lucide-chevron-right')).toBeTruthy();
    expect($('editorLayerStackPathText').dataset.path).toBe('Lines › Layer 2');
    expect($('editorLayerStackPathText').querySelector('.ed-path-current').textContent).toBe('Layer 2');
    expect($('editorLayerStackPathText').parentElement).toBe($('editorLayerStackTitle').parentElement); // on the title line
    expect($('editorLayerStackAdd')?.closest('.ed-stack-head')).toBeTruthy(); // the + kept
    expect(CSS).toMatch(/\.ed-stack\.is-folded \.ed-stack-list \{ display: none; \}/);
    expect(CSS).toMatch(/\.ed-stack\.is-folded ~ \.ed-props \{ display: none; \}/);
    await S.selectEditorRow('layer:8');
    expect(sessionStorage.getItem(S.EDITOR_LIST_FOLD.key)).toBe('1');
    setEditorTab('height');
    S.refreshEditorStack();
    await S.selectEditorRow('height:h1', 'a');
    expect(pane.classList.contains('is-folded')).toBe(true);
    $('editorLayerStackTitle').click(); // the word Layers
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect(sessionStorage.getItem(S.EDITOR_LIST_FOLD.key)).toBe('0');
  });
});

describe('the list\'s separator (owner: "maybe a second separator for the layer panel")', () => {
  beforeEach(() => { sessionStorage.removeItem(S.EDITOR_LIST_FOLD.key); localStorage.removeItem(S.EDITOR_LIST_SPLIT.storageKey); });
  afterEach(() => { sessionStorage.removeItem(S.EDITOR_LIST_FOLD.key); localStorage.removeItem(S.EDITOR_LIST_SPLIT.storageKey); });
  /** A laid-out drawer (happy-dom has no layout): the list's box is the separator's height, the drawer content 600 px tall,
   *  the separator 100 px below the content's top plus the list. */
  function layOut(hostH = 600) {
    const pane = $('editorLayerStack'), list = $('editorLayerStackList'), handle = $(S.EDITOR_LIST_SPLIT.handle), host = $('editorDrawerContent');
    const listH = () => { if (pane.classList.contains('is-folded')) return 0; const v = parseFloat(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)); return Number.isFinite(v) ? v : 222; };
    list.getBoundingClientRect = () => ({ top: 60, bottom: 60 + listH(), height: listH(), left: 0, right: 300, width: 300 });
    handle.getBoundingClientRect = () => ({ top: 88 + listH(), bottom: 100 + listH(), height: 12, left: 0, right: 300, width: 300 });
    handle.getClientRects = () => [handle.getBoundingClientRect()];
    host.getBoundingClientRect = () => ({ top: 0, bottom: hostH, height: hostH, left: 0, right: 300, width: 300 });
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => hostH });
    return { pane, handle };
  }
  const drag = (handle, ys, type = 'touch') => {
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: type, button: 0, clientY: ys[0] }));
    for (const y of ys.slice(1)) window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 7, pointerType: type, clientY: y }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: type, clientY: ys[ys.length - 1] }));
  };
  it('a grab bar between the list (+ its icon bar) and the panels: the drawer\'s own pill, a separator for assistive tech', () => {
    const at = (id) => HTML.indexOf(`id="${id}"`);
    expect(at(S.EDITOR_LIST_SPLIT.handle)).toBeGreaterThan(at('editorLayerProps'));
    expect(at(S.EDITOR_LIST_SPLIT.handle)).toBeLessThan(at('editorDrawerBody'));
    const tag = HTML.slice(HTML.lastIndexOf('<div', at(S.EDITOR_LIST_SPLIT.handle)), HTML.indexOf('</div>', at(S.EDITOR_LIST_SPLIT.handle)));
    expect(tag).toMatch(/role="separator"/);
    expect(tag).toMatch(/class="editor-drawer-grip"/);
    expect(CSS).toMatch(/@media \(pointer: coarse\) \{ \.ed-stack-split \{ height: 28px; \} \}/);
  });
  it('a drag sets the list\'s height (no snap: it stays where it is let go) and stores it per device; a reload restores it', async () => {
    mount();
    await ready();
    const { pane, handle } = layOut();
    drag(handle, [400, 380, 363], 'mouse'); // 37 px up
    expect(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)).toBe('185px');
    expect(localStorage.getItem(S.EDITOR_LIST_SPLIT.storageKey)).toBe('185');
    expect(pane.classList.contains('is-folded')).toBe(false);
    // the editor reopened on a fresh page: the stored height is the list's
    S._resetLayerStackForTests();
    mount();
    await ready();
    expect($('editorLayerStack').style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)).toBe('185px');
  });
  it('the phone: all the way up = the list folded (the conscious collapse\'s own state); down from folded opens it', async () => {
    mount({ phone: true });
    await ready();
    const { pane, handle } = layOut();
    $(S.EDITOR_TREE.path.toggle).click(); // opened (the phone starts folded)
    drag(handle, [500, 400, 200, 100]); // past the top
    expect(pane.classList.contains('is-folded')).toBe(true);
    expect(sessionStorage.getItem(S.EDITOR_LIST_FOLD.key)).toBe('1');
    drag(handle, [120, 150, 200]); // down 80 from folded
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)).toBe('80px');
    expect(localStorage.getItem(S.EDITOR_LIST_SPLIT.storageKey)).toBe('80');
    // a pick leaves it as the user left it
    await S.selectEditorRow('layer:8');
    expect(pane.classList.contains('is-folded')).toBe(false);
    // folded and opened by the title line: the height it had, the stored one untouched
    $(S.EDITOR_TREE.path.toggle).click();
    $('editorLayerStackTitle').click();
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)).toBe('80px');
    expect(localStorage.getItem(S.EDITOR_LIST_SPLIT.storageKey)).toBe('80');
  });
  it('the desktop the same (one title line): all the way up folds it; the limit down is the room the panels had, less the settings panel\'s floor', async () => {
    mount();
    await ready();
    const { pane, handle } = layOut(1000); // a tablet-tall pane: the flat floor applies (room 900 x the share is above it)
    drag(handle, [500, 100], 'mouse');
    expect(pane.classList.contains('is-folded')).toBe(true);
    drag(handle, [100, 2000], 'mouse'); // far below the drawer: the room under the list (1000 - 100) less the panel's floor
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)).toBe(`${900 - S.EDITOR_LIST_SPLIT.minPanelPx}px`);
  });
  // owner 2026-12-27 (his iPad): "don't allow the panel to be completely hidden"
  const floorFor = (room) => Math.min(S.EDITOR_LIST_SPLIT.minPanelPx, Math.round(room * S.EDITOR_LIST_SPLIT.minPanelShare));
  it('the settings panel keeps its floor: a drag to the bottom leaves it minPanelPx, a stored too-tall height restores to it, a shorter window keeps it', async () => {
    expect(S.EDITOR_LIST_SPLIT.minPanelPx).toBeGreaterThanOrEqual(120);
    mount();
    await ready();
    const { handle } = layOut(1000); // room 900
    const panelPx = (hostH) => hostH - 100 - parseFloat($('editorLayerStack').style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar)); // the room under the separator
    drag(handle, [400, 2000], 'touch');
    expect(panelPx(1000)).toBeGreaterThanOrEqual(floorFor(900));
    expect(localStorage.getItem(S.EDITOR_LIST_SPLIT.storageKey)).toBe(String(900 - floorFor(900)));
    // a height stored on a taller screen (or by the old build: the whole room): the editor opens at the floor, not hidden
    S._resetLayerStackForTests();
    localStorage.setItem(S.EDITOR_LIST_SPLIT.storageKey, '5000');
    mount();
    await ready();
    layOut(1000);
    S.refreshEditorStack();
    expect(parseFloat($('editorLayerStack').style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar))).toBeLessThanOrEqual(900 - floorFor(900));
    expect(panelPx(1000)).toBeGreaterThanOrEqual(floorFor(900));
    // a shorter window / a rotation: 1000 -> 800 px of drawer content, the list re-clamped (the stored value is left alone)
    const host = $('editorDrawerContent'); // (the remounted one)
    Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 800 });
    host.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800, left: 0, right: 300, width: 300 });
    const resized = new Event('resize');
    Object.defineProperty(resized, 'isTrusted', { value: true }); // the splitter ignores synthetic resizes (its own re-entry guard)
    window.dispatchEvent(resized);
    expect(panelPx(800)).toBeGreaterThanOrEqual(floorFor(700));
    expect(localStorage.getItem(S.EDITOR_LIST_SPLIT.storageKey)).toBe('5000'); // the stored height itself is left alone
  });
  // advisor 2026-12-27: the 390x844 phone's room is ~265 px and its list opens at 195: a flat 180 floor capped it at 85, so the
  // first small drag jumped it 110 px and it could never come back. The floor is a share of a small pane; a drag only ever
  // moves the list by the drag, and a list already past the limit just cannot grow.
  it('a phone-sized pane (room 265, list opens at 195): the floor is a share of the room, and a drag moves the list by the drag (no jump)', async () => {
    mount({ phone: true });
    await ready();
    const { pane, handle } = layOut(365); // room 265
    pane.style.setProperty(S.EDITOR_LIST_SPLIT.cssVar, '195px');
    $(S.EDITOR_TREE.path.toggle).click(); // opened
    const listPx = () => parseFloat(pane.style.getPropertyValue(S.EDITOR_LIST_SPLIT.cssVar));
    drag(handle, [400, 380, 340], 'touch'); // up 60
    expect(listPx()).toBe(135); // by the drag (the 64ea95b9 floor capped the list at 85: a 110 px jump)
    expect(floorFor(265)).toBeLessThan(S.EDITOR_LIST_SPLIT.minPanelPx); // the share rule is what applies here
    expect(pane.classList.contains('is-folded')).toBe(false);
    drag(handle, [300, 340, 400], 'touch'); // back down 100 from 135: moves 100, to 235 asked, held at the room less the floor
    expect(listPx()).toBe(265 - floorFor(265));
    expect(365 - 100 - listPx()).toBeGreaterThanOrEqual(floorFor(265)); // the panel keeps its floor
    // a list opened past the limit: a drag down cannot grow it; a drag up moves it by the drag
    pane.style.setProperty(S.EDITOR_LIST_SPLIT.cssVar, '250px');
    drag(handle, [400, 420, 460], 'touch');
    expect(listPx()).toBe(250);
    drag(handle, [400, 380, 360], 'touch');
    expect(listPx()).toBe(210);
    drag(handle, [500, 300, 100], 'touch'); // all the way up: the phone's fold, kept
    expect(pane.classList.contains('is-folded')).toBe(true);
  });
});

describe('the title line\'s + : the Add feature MENU (owner: "can the plus be a hover menu with the features to choose")', () => {
  const grid = () => $('editorLayerStackAddGrid');
  const shownMenu = () => grid().style.display !== 'none';
  const hoverable = (on) => { window.matchMedia = (q) => ({ matches: on && q.includes('hover: hover'), media: q, addEventListener() {}, removeEventListener() {} }); };
  it('a menu of exactly FEATURE_ADD_TYPES (icon + label rows, in that order), not the Wood frame', async () => {
    mount();
    await ready();
    expect(grid().classList.contains('icon-grid-menu')).toBe(true);
    expect(grid().getAttribute('role')).toBe('menu');
    const items = [...grid().querySelectorAll('.layer-add-option')];
    expect(items.map((b) => b.id)).toEqual(S.FEATURE_ADD_TYPES.map((t) => `editorLayerStackAdd_${t}`));
    for (const b of items) { expect(b.getAttribute('role')).toBe('menuitem'); expect(b.querySelector('.layer-add-icon')).toBeTruthy(); expect(b.querySelector('.layer-add-label').textContent).toBeTruthy(); }
    expect(items.some((b) => /frame/i.test(b.id))).toBe(false);
  });
  it('its heading (owner 2026-12-24, "Feature" over the menu): the declared ADD_PICKERS heading, FIRST, a label -- not a button, not an item, skipped by the keys; the sidebar tiles have none', async () => {
    mount();
    await ready();
    const ed = S.ADD_PICKERS.find((p) => p.grid === 'editorLayerStackAddGrid');
    expect(ed.heading).toBe('Feature');
    const head = grid().firstElementChild;
    expect(head && head.textContent).toBe(ed.heading); // the text comes from the declaration, first in the menu
    expect(head.tagName).not.toBe('BUTTON');
    expect(head.getAttribute('role')).not.toBe('menuitem');
    expect(head.classList.contains('icon-grid-menu-heading')).toBe(true);
    expect([...grid().children].filter((c) => c.textContent === ed.heading)).toHaveLength(1); // once, never doubled
    expect([...grid().children].slice(1).every((c) => c.classList.contains('layer-add-option'))).toBe(true);
    // the keyboard lands on the first ITEM, not the heading
    $('editorLayerStackAddBtn').focus();
    $('editorLayerStackAddBtn').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(document.activeElement.id).toBe(`editorLayerStackAdd_${S.FEATURE_ADD_TYPES[0]}`);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement.id).toBe(`editorLayerStackAdd_${S.FEATURE_ADD_TYPES[S.FEATURE_ADD_TYPES.length - 1]}`);
    // the sidebar's tile picker declares none and shows none (its chip already says '＋ Add feature')
    const side = S.ADD_PICKERS.find((p) => p.grid === 'layerStackAddGrid');
    expect(side.heading).toBeUndefined();
    if ($('layerStackAddGrid')) expect($('layerStackAddGrid').querySelector('.icon-grid-menu-heading')).toBeNull();
    // the look: small, muted, a label (editor.css)
    const rule = CSS.match(/\.icon-grid-menu > \.icon-grid-menu-heading \{([^}]*)\}/);
    expect(rule && rule[1]).toMatch(/font-size: 10px/);
    expect(rule && rule[1]).toMatch(/color: #666/);
    expect(rule && rule[1]).toMatch(/cursor: default/);
  });
  it('a mouse: hovering the + opens it after ~150 ms; leaving the + and the menu closes it shortly after; back over the menu keeps it', async () => {
    mount();
    await ready();
    hoverable(true);
    const wrap = $('editorLayerStackAdd');
    wrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await sleep(60);
    expect(shownMenu()).toBe(false); // not on a pass-over
    await sleep(140);
    expect(shownMenu()).toBe(true);
    expect($('editorLayerStackAddBtn').getAttribute('aria-expanded')).toBe('true');
    $('editorLayerStackAddBtn').click(); // a click on the hover-opened menu keeps it open
    expect(shownMenu()).toBe(true);
    wrap.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await sleep(100);
    wrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })); // onto the menu (inside the picker)
    await sleep(300);
    expect(shownMenu()).toBe(true);
    wrap.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await sleep(320);
    expect(shownMenu()).toBe(false);
  });
  it('a finger (no hover): a pass of the pointer opens nothing, a tap opens it, a pick adds that feature through the add path (its row selected)', async () => {
    mount({ phone: true });
    await ready();
    const wrap = $('editorLayerStackAdd');
    wrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await sleep(220);
    expect(shownMenu()).toBe(false);
    $('editorLayerStackAddBtn').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(shownMenu()).toBe(true);
    const n = P.heightLayers.length;
    $('svgEditorModal').style.display = 'block'; // the editor up: the new feature's row is selected
    $('editorLayerStackAdd_height').click();
    await waitFor(() => P.heightLayers.length === n + 1);
    expect(P.heightLayers.length).toBe(n + 1);
    expect(shownMenu()).toBe(false);
    await waitFor(() => S.editorSelection().key === `height:${P.heightLayers[P.heightLayers.length - 1].id}`);
    expect(S.editorSelection().key).toBe(`height:${P.heightLayers[P.heightLayers.length - 1].id}`);
  });
  it('the keyboard: Enter on the + opens it on its first item, the arrows move, Escape closes it back to the +', async () => {
    mount();
    await ready();
    const btn = $('editorLayerStackAddBtn');
    btn.focus();
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); // Enter / Space's click
    expect(shownMenu()).toBe(true);
    expect(document.activeElement.id).toBe(`editorLayerStackAdd_${S.FEATURE_ADD_TYPES[0]}`);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement.id).toBe(`editorLayerStackAdd_${S.FEATURE_ADD_TYPES[1]}`);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement.id).toBe(`editorLayerStackAdd_${S.FEATURE_ADD_TYPES[S.FEATURE_ADD_TYPES.length - 1]}`);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(shownMenu()).toBe(false);
    expect(document.activeElement).toBe(btn);
  });
});

describe('the bar\'s Add layer: a file-plus, "Add layer to <feature>", greyed where the feature takes no layers', () => {
  it('a Vector: enabled, its title names the feature; a Lattice / Bricks / the Wood frame: there but disabled, saying why', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '6');
    const b = () => $('edProps_addLayer');
    expect(b().disabled).toBe(false);
    expect(b().title).toBe('Add layer to Lines');
    expect(b().getAttribute('aria-label')).toBe('Add layer to Lines');
    expect(b().querySelector('svg.lucide-file-plus')).toBeTruthy();
    await S.selectEditorRow('height:h1', 'a');
    expect(b().disabled).toBe(false);
    expect(b().title).toBe('Add layer to Pixel 1');
    for (const key of ['layer:1', 'frame']) {
      await S.selectEditorRow(key);
      expect(b(), key).toBeTruthy();
      expect(b().disabled, key).toBe(true);
      expect(b().title, key).toMatch(/ takes no layers$/);
      expect(b().querySelector('svg.lucide-file-plus'), key).toBeTruthy();
    }
    // the Bricks (Fred 2026-12-27, "Bricks can't add strokes"): live while its Strokes layer is missing (this roster: Wall only)
    await S.selectEditorRow('bricks');
    expect(b().disabled).toBe(false);
    expect(b().title).toBe('Add a Strokes layer to Bricks');
    expect(CSS).toMatch(/\.ed-props-btn:disabled \{ opacity: 0\.38;/);
  });
});

describe('the feature icons: ONE table (main/feature-icons.js FEATURE_ICONS; owner 2026-12-23/24, his library\'s six pictures)', () => {
  // loaded lazily: where the module does not exist yet, the row / picker checks below still run and fail with their own words
  const FI_MOD = '../bspline-frame-builder/b-spline-gen/html/main/feature-icons.js', LIB_MOD = '../bspline-frame-builder/b-spline-gen/html/core/lib-icons.js';
  const FI = () => import(/* @vite-ignore */ FI_MOD).catch(() => ({ FEATURE_ICONS: {} }));
  const LIB = () => import(/* @vite-ignore */ LIB_MOD).catch(() => ({ LIB_ICON_NAMES: [] }));
  // an entry's name: a library icon's, or a UI (Lucide) icon's ({ ui }); a drawn <svg> carries it as data-lib-icon / data-ui-icon
  const iconName = (e) => (e && typeof e === 'object' ? e.ui : e);
  const drawnName = (svg) => (svg ? svg.getAttribute('data-lib-icon') || svg.getAttribute('data-ui-icon') : undefined);
  it('every feature type (and the Wood frame) has exactly one icon, a different one each: a library one in the app\'s backup (a Plot: a Lucide one)', async () => {
    const { FEATURE_ICONS } = await FI();
    const { LIB_ICON_NAMES } = await LIB();
    const types = ['frame', ...Object.keys(S.FEATURE_TYPES)];
    expect(Object.keys(FEATURE_ICONS).sort()).toEqual([...types].sort());
    expect(new Set(Object.values(FEATURE_ICONS).map(iconName)).size).toBe(types.length);
    for (const t of types.filter((x) => x !== 'plot')) expect(LIB_ICON_NAMES, t).toContain(FEATURE_ICONS[t]);
    expect(FEATURE_ICONS.plot).toEqual({ ui: 'plot-pen' }); // the brief (2026-12-30): a Lucide pen
    expect(uiIconSvg('plot-pen')).toContain('lucide-pen');
    expect(FEATURE_ICONS).toMatchObject({ frame: 'feature-wood-frame', brick: 'feature-bricks', draw: 'feature-vector', lattice: 'feature-lattice',
      height: 'feature-pixel', stl: 'feature-mesh' });
    expect(Object.keys(S)).not.toContain('TREE_FEATURE_ICONS'); // the old editor-only table is gone: one table
  });
  it('both lists\' rows (the sidebar\'s Features and the editor\'s tree, the Wood frame row too) and both + pickers draw that icon, nothing else', async () => {
    const { FEATURE_ICONS } = await FI();
    mount();
    P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
    S.refreshLayerStack();
    S.refreshEditorStack();
    await ready();
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      const rows = [...document.querySelectorAll(`#${list} > [data-stack-type], #${list} > [data-stack-fixed]`)];
      const seen = rows.map((c) => c.dataset.stackType || c.dataset.stackFixed);
      expect([...new Set(seen)].sort(), list).toEqual(['brick', 'draw', 'frame', 'height', 'lattice', 'stl']);
      for (const c of rows) {
        const type = c.dataset.stackType || c.dataset.stackFixed;
        const chip = c.querySelector(':scope > .layer-card-head .layer-card-icon');
        const pics = chip.querySelectorAll('svg, img');
        expect(pics.length, `${list} ${type}`).toBe(1);
        expect(drawnName(pics[0]), `${list} ${type}`).toBe(iconName(FEATURE_ICONS[type]) ?? 'a library icon');
        expect(chip.textContent.trim(), `${list} ${type}`).toBe(''); // no emoji left beside it
      }
    }
    for (const prefix of ['layerStackAdd_', 'editorLayerStackAdd_']) {
      for (const type of S.FEATURE_ADD_TYPES) {
        const icon = $(`${prefix}${type}`).querySelector('.layer-add-icon');
        expect(icon.querySelectorAll('svg, img').length, `${prefix}${type}`).toBe(1);
        expect(drawnName(icon.querySelector('svg')), `${prefix}${type}`).toBe(iconName(FEATURE_ICONS[type]) ?? 'a library icon');
      }
    }
    // sized like the emoji they replaced; the menu rows and the editor's chips size their own
    expect(CSS).toMatch(/\.icon-grid-menu \.layer-add-icon img, \.icon-grid-menu \.layer-add-icon svg \{ width: 18px; height: 18px; \}/);
    const BASE = readFileSync('bspline-frame-builder/styles/base.css', 'utf8');
    expect(BASE).toMatch(/svg\.feature-icon \{[^}]*width: 1\.2em;[^}]*height: 1\.2em;[^}]*vertical-align: -0\.25em;/);
  });
});

// ---- the list refinements (owner 2026-12-23, listmock2 "Proposed"): the cascade of editor.css's LAYER LIST STYLES block,
// read on the REAL rows the app renders (each rule's selector matched against the row with Element.matches)
const LIST_CSS = (() => {
  const from = CSS.lastIndexOf('/*', CSS.indexOf('THE LAYER LIST STYLES')), to = CSS.lastIndexOf('/*', CSS.indexOf('CONTEXT BAR'));
  const src = CSS.slice(from, to).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const walk = (text, media) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      if (head.startsWith('@media')) {
        let depth = 1, j = open + 1;
        for (; j < text.length && depth; j++) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; }
        walk(text.slice(open + 1, j - 1), head.slice(6).trim());
        i = j;
        continue;
      }
      const close = text.indexOf('}', open);
      const decls = {};
      for (const d of text.slice(open + 1, close).split(';')) { const c = d.indexOf(':'); if (c > 0) decls[d.slice(0, c).trim()] = d.slice(c + 1).trim(); }
      for (const sel of head.split(',')) rules.push({ sel: sel.trim(), media, decls, order: rules.length });
      i = close + 1;
    }
  };
  walk(src, null);
  return rules;
})();
const specificity = (sel) => {
  const s = sel.replace(/:has\([^)]*\)/g, ' .x').replace(/::?[\w-]+(\([^)]*\))?/g, (m) => (m.startsWith('::') ? ' a' : ' .x'));
  return ((s.match(/#[\w-]+/g) || []).length * 10000) + ((s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length * 100) + (s.match(/(^|[\s>+~])[a-z]+/gi) || []).length;
};
/** The value `prop` takes on `node` under `media` (null: no @media block; else the blocks whose query includes it), in the
 *  state `state` (':hover' / ':focus-visible' rules apply only when asked), var() resolved from the list's own variables. */
function listValue(node, prop, { media = null, state = null } = {}) {
  const pane = node.closest('.ed-stack');
  const inMedia = (r) => r.media == null || (media != null && r.media.includes(media));
  const stateOk = (sel) => {
    let s = sel;
    if (state === ':hover') s = s.replace(/:hover/g, ''); else if (/:hover/.test(s)) return null;
    if (state === ':focus-visible') s = s.replace(/:has\(:focus-visible\)/g, ''); else if (/:focus-visible/.test(s)) return null;
    return s;
  };
  const pick = (el, p) => {
    let best = null;
    for (const r of LIST_CSS) {
      if (!(p in r.decls) || !inMedia(r)) continue;
      const s = stateOk(r.sel);
      if (!s) continue;
      let hit = false;
      try { hit = el.matches(s); } catch (_) { hit = false; }
      if (!hit) continue;
      const k = [specificity(r.sel), r.media == null ? 0 : 1, r.order];
      if (!best || k[0] > best.k[0] || (k[0] === best.k[0] && (k[1] > best.k[1] || (k[1] === best.k[1] && k[2] > best.k[2])))) best = { k, v: r.decls[p] };
    }
    return best ? best.v : null;
  };
  let v = pick(node, prop);
  for (let n = 0; v && /var\(/.test(v) && n < 5; n++) v = v.replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/, (_, name, dflt) => pick(pane, name) || dflt || '');
  return v;
}

describe('the list refinements (owner 2026-12-23, listmock2 "Proposed")', () => {
  const lockOf = (n) => n.querySelector('[data-row-entry="lock"]');
  it('the LOCK: unlocked rows show no icon (its room kept); a mouse over the row shows it faint (.45); locked = dark, full', async () => {
    mount();
    await ready();
    await S.selectEditorRow('height:h1');
    head('layer:8').querySelector('[data-row-entry="lock"]').click();
    await waitFor(() => !!layer('8').userLocked);
    const off = lockOf(head('layer:0')), on = lockOf(head('layer:8')), member = lockOf(subRow('layer:1', '2'));
    for (const n of [off, member]) {
      expect(listValue(n, 'visibility')).toBe('hidden'); // no icon, its room kept (not display: none): the eyes stay aligned
      expect(listValue(n, 'display')).not.toBe('none');
      // a finger (a coarse pointer: no hover block) never shows it
      expect(listValue(n, 'visibility', { media: '(pointer: coarse)' })).toBe('hidden');
      // a mouse over the row: faint
      expect(listValue(n, 'visibility', { media: '(hover: hover) and (pointer: fine)', state: ':hover' })).toBe('visible');
      expect(listValue(n, 'opacity', { media: '(hover: hover) and (pointer: fine)', state: ':hover' })).toBe('0.45');
    }
    expect(listValue(on, 'visibility')).not.toBe('hidden');
    expect(listValue(on, 'opacity')).toBe('1');
    expect(listValue(on, 'color')).toBe('#222222');
    // the row's menu keeps Lock (the finger's way to it)
    const t = head('layer:0').querySelector('.layer-card-title');
    t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2, clientX: 9, clientY: 9 }));
    t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }));
    await waitFor(() => !!menu());
    expect(menuLabels()).toContain('Lock');
  });
  it('two levels: feature rows 36 px, weight 600; layer rows 32 px, regular 14 px, a 24 px rounded-square chip (#f4f5f7)', async () => {
    mount();
    await ready();
    const feat = head('layer:0'), sub = subRow('layer:0', '6');
    expect(listValue(feat, 'min-height')).toBe('36px');
    expect(listValue(feat.querySelector('.layer-card-title'), 'font-weight')).toBe('600');
    expect(listValue(sub, 'min-height')).toBe('32px');
    expect(listValue(sub.querySelector('.ed-stack-sub-name'), 'font-size')).toBe('14px');
    expect(listValue(sub.querySelector('.ed-stack-sub-name'), 'font-weight')).toBe('400');
    // a chip (a Lattice kind layer's): 24 px, a rounded square; a Vector layer's chip column is as wide, empty (LAYER_CHIPS)
    const chip = subRow('layer:1', '1').querySelector('.ed-stack-sub-icon');
    expect([listValue(chip, 'width'), listValue(chip, 'height'), listValue(chip, 'border-radius'), listValue(chip, 'background')]).toEqual(['24px', '24px', '6px', '#f4f5f7']);
    const none = sub.querySelector('.ed-stack-sub-icon');
    expect([listValue(none, 'width'), listValue(none, 'background')]).toEqual(['24px', 'transparent']);
    // the feature chip stays the round 30 px one
    const fchip = feat.querySelector('.layer-card-icon');
    expect([listValue(fchip, 'width'), listValue(fchip, 'border-radius')]).toEqual(['30px', '50%']);
  });
  it('the feature row holding the selected layer is faintly tinted (#f1f7fd); the selected row keeps #dcecfb; others white', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '6');
    await settle();
    expect(head('layer:0').closest('.ed-stack-card').classList.contains('sub-selected')).toBe(true);
    expect(listValue(head('layer:0'), 'background')).toBe('#f1f7fd');
    expect(listValue(subRow('layer:0', '6'), 'background')).toBe('#dcecfb');
    expect(listValue(head('layer:8'), 'background')).toBe('#ffffff');
    await S.selectEditorRow('layer:8');
    await settle();
    expect(listValue(head('layer:8'), 'background')).toBe('#dcecfb');
    expect(listValue(head('layer:0'), 'background')).toBe('#ffffff');
  });
  it('Compact: a Lattice kind layer\'s chip is its library icon in the kinds\' own colours (the pattern\'s, else the swatch defaults); a Vector / Pixel layer shows nothing', async () => {
    mount();
    layer('1').pattern.colors = { rails: '#00aa00' };
    S.refreshEditorStack();
    await ready();
    const chip = (sub) => subRow('layer:1', sub).querySelector('.ed-stack-sub-icon');
    expect(chip('1').dataset.chipKind).toBe('rails');
    expect(chip('2').dataset.chipKind).toBe('ties');
    expect(chip('1').querySelector('svg').getAttribute('data-lib-icon')).toBe('lattice-rails'); // Fred's library (fred-assets c7e93ed)
    expect(chip('2').querySelector('svg').getAttribute('data-lib-icon')).toBe('lattice-ties');
    expect(chip('1').querySelector('svg [style*="var(--kind-rails"]')).toBeTruthy();
    expect(chip('2').querySelector('svg [style*="var(--kind-ties"]')).toBeTruthy();
    expect(chip('1').style.getPropertyValue('--kind-rails')).toBe('#00aa00'); // the pattern's own
    expect(chip('1').style.getPropertyValue('--kind-ties')).toBe('#f9c80e'); // the default the Colors swatch shows
    expect(S.LAYER_CHIPS.rails.compact.lib({})).toBe('lattice-rails');
    // a Vector inner layer, a Pixel paint layer: nothing in the chip (owner 2026-12-24 "or in the text list its nothing")
    for (const n of [subRow('layer:0', '6'), subRow('height:h1', 'a')]) {
      const c = n.querySelector('.ed-stack-sub-icon');
      expect(c.classList.contains('ed-stack-chip-empty')).toBe(true);
      expect(c.childNodes.length).toBe(0);
      expect(n.querySelector('.ed-stack-chip-pic')).toBeNull();
    }
  });
});
