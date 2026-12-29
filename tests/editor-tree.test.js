/**
 * THE EDITOR TREE (owner 2026-12-23, the 2D editor redesign step 1; main/layer-stack.js EDITOR_TREE, EDITOR_PANEL_SCOPES):
 *  - the editor's list is a "Layers" TREE, feature > layer, two levels only: no shape rows; a generated Lattice is ONE
 *    feature whose layers are its kind layers (Nodes, Ties, Rails) -- display only, nothing stored changes;
 *  - the row ⋯ menu's entries live in an icon bar under the tree (+ Layer, the toggles, Delete), outside the list; a row
 *    keeps its eye (the Pixel row gets one too: stored on the patch, out of the heights -- tests/hidden-layers.test.js) and its lock (tests/editor-layer-props.test.js);
 *  - the panels follow the selection: a layer row shows that layer's own blocks, a feature row hides them;
 *  - the phone folds the tree to ONE row "Feature › Layer" with a Layers button, only when the user folds it (owner
 *    2026-12-23, "I'd prefer a conscious collapse"): picking a row leaves it open.
 * Real shapes: the palette's own drawer markup (the tree, the Properties, the panel blocks), an editor roster as the app keeps
 * it after a Lattice Generate (editor-lattice-pattern.js _ensureKindLayers: the pattern on Rails, Ties / Nodes pointing at it
 * by patternOwner, pattern.layers kind -> id), a Pixel patch with two paint layers, the real setEditorTab registry.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab, getEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import * as HP from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};
const settle = () => new Promise((r) => setTimeout(r, 0));
const waitFor = async (test) => { for (let i = 0; i < 80 && !test(); i++) await new Promise((r) => setTimeout(r, 10)); };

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
/** The palette's own drawer (the tree, the Properties, the body) + the panel blocks the scopes name, as the app builds them. */
function mount({ phone = false } = {}) {
  window.matchMedia = (q) => ({ matches: phone && /max-width/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<div id="editorDrawerBody"'));
  document.body.innerHTML = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
    + `${drawer}<div id="editorDrawerBody" class="editor-drawer-body"><aside id="editorLayersPanel"><div id="drawDrawerTree"><div id="drawBranch_stamp">Stamp</div></div></aside>`
    + '<aside id="editorHeightPanel"><div id="heightDrawerTree"><div id="heightBranch_patch">Patch &amp; layers</div><div id="heightBranch_stamp">Stamp</div></div></aside></div></div></div>';
  window.svgEditor = mkEditor();
  P.stlLayers = [];
  P.heightLayers = [pixel()];
  P.layerOrder = null;
  S.initLayerStack();
  S.refreshEditorStack();
}
const cards = () => [...$('editorLayerStackList').children];
const subNames = (key) => [...document.querySelectorAll(`#editorLayerStackList [data-stack-key="${key}"] .ed-stack-sub-name`)].map((n) => n.textContent);
/** A panel block shows unless a rule of the scope style (EDITOR_PANEL_SCOPES, its one style element) hides it -- read rule by
 *  rule (jsdom keeps a computed style cached across an ancestor's attribute change, and its selector engine a match result:
 *  each read gets a selector of its own). */
let _reads = 0;
const shown = (id) => {
  const e = $(id), sheet = $('editorPanelScopeStyle') && $('editorPanelScopeStyle').sheet, n = ++_reads;
  return !(sheet && [...sheet.cssRules].some((r) => r.style && r.style.display === 'none' && e.matches(`${r.selectorText}:not([data-read-${n}])`)));
};
const ready = async () => { await waitFor(() => !!$('editorLayerStackList').childElementCount); await settle(); await settle(); };

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('a generated Lattice is ONE feature with its three kind layers (display only)', () => {
  it('one Lattice row whose layers are Nodes, Ties, Rails (top first); the stack, the stored order and the drop keys are as before', async () => {
    mount();
    await ready();
    const lattice = cards().filter((c) => c.dataset.stackType === 'lattice');
    expect(lattice).toHaveLength(1);
    expect(lattice[0].querySelector(':scope > .layer-card-head .layer-card-title').textContent).toBe('Lattice 1');
    expect(subNames(lattice[0].dataset.stackKey)).toEqual(['Nodes', 'Ties', 'Rails']);
    // display only: the stack still holds the three kind layers as its own items, nothing is written
    expect(S.stackItems().filter((i) => i.type === 'lattice').map((i) => i.key)).toEqual(['layer:1', 'layer:2', 'layer:7']);
    expect(P.layerOrder).toBeNull();
    expect(S.stackSequence($('editorLayerStackList'))).toEqual(S.stackSequence($('layerStackList')));
  });
  it('the Lattice row selects the Lattice tab (its kind layer the drawing target); a kind row makes that layer the target', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:1');
    expect(getEditorTab()).toBe('lattice');
    expect(S.editorSelection()).toEqual({ key: 'layer:1', sub: null });
    await S.selectEditorRow('layer:1', '2');
    expect(window.svgEditor._activeLayer).toBe('2');
    expect(S.editorSelection()).toEqual({ key: 'layer:1', sub: '2' });
    expect($(S.edRowId('layer:1', '2')).closest('.ed-stack-sub').classList.contains('is-selected')).toBe(true);
  });
});

describe('two levels only: feature > layer, no shape rows', () => {
  it('every top row is a feature (or the Wood frame / Thicken line), every inner row one of its layers, nothing deeper', async () => {
    mount();
    await ready();
    const tree = cards().map((c) => [c.querySelector(':scope > .layer-card-head .layer-card-title').textContent,
      [...c.querySelectorAll(':scope > .ed-stack-subs > .ed-stack-sub .ed-stack-sub-name')].map((n) => n.textContent)]);
    expect(tree).toEqual([
      ['Wood frame', []], ['Thicken', []],
      ['Pixel 1', ['Paint 2', 'Paint 1']], ['Bricks', ['Wall']], ['Lattice 1', ['Nodes', 'Ties', 'Rails']], ['Lines', ['Layer 2', 'Layer 1']],
      ['Back', []], // the Back line under the body (back features, 2026-12-28)
    ]);
    expect(document.querySelectorAll('#editorLayerStackList .ed-stack-sub .ed-stack-subs').length).toBe(0);
  });
  it('picking a FEATURE row opens its layer rows (the probe found them folded: a feature row carries no active sub)', async () => {
    mount();
    await ready();
    const open = (key) => cards().find((c) => c.dataset.stackKey === key).classList.contains('subs-open');
    cards().find((c) => c.dataset.stackKey === 'height:h1').querySelector('[data-ed-caret]').click(); // folded by hand
    if (open('height:h1')) cards().find((c) => c.dataset.stackKey === 'height:h1').querySelector('[data-ed-caret]').click();
    expect(open('height:h1')).toBe(false);
    await S.selectEditorRow('height:h1');
    expect(S.editorSelection()).toEqual({ key: 'height:h1', sub: null });
    expect(open('height:h1')).toBe(true);
    expect([...document.querySelectorAll('#editorLayerStackList [data-stack-key="height:h1"] .ed-stack-sub')].every((r) => !r.hidden)).toBe(true);
  });
});

describe('the Properties\' buttons wrap (advisor 2026-12-23): every one visible, no sideways scroll', () => {
  it('the actions row wraps and never scrolls sideways (the stylesheet\'s own rule); its buttons keep >= 28 px, 32 px on a coarse pointer', () => {
    const css = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    const rule = (sel, from = 0) => { const at = css.indexOf(`${sel} {`, from); return at < 0 ? '' : css.slice(at, css.indexOf('}', at)); };
    const actions = rule('.ed-props-actions');
    expect(actions).toMatch(/flex-wrap:\s*wrap/);
    expect(actions).not.toMatch(/overflow(-x)?:\s*(auto|scroll)/);
    expect(rule('.ed-props-btn')).toMatch(/min-height:\s*28px/);
    const coarse = css.slice(css.indexOf('@media (pointer: coarse)', css.indexOf('.ed-props-btn {')));
    expect(coarse.slice(0, coarse.indexOf('\n}'))).toMatch(/\.ed-props-btn[^{]*\{\s*min-height:\s*32px/);
  });
});

describe('the icon bar under the tree holds the selected row\'s actions (outside the list); the rows keep their eye + lock', () => {
  it('a Vector: + Layer, Stamp / Colours, Delete; its layer: + Layer, its move, Delete; no Name box; no ⋯ on any row; a list refresh keeps the bar', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0');
    const props = $('editorLayerProps');
    expect(props.parentElement.id).toBe('editorDrawerContent');
    expect(props.closest('#editorLayerStackList')).toBeNull();
    const entries = () => [...props.querySelectorAll('[data-ed-prop]')].map((b) => b.dataset.edProp);
    expect($('edPropsName')).toBeNull(); // owner 2026-12-23: "layer name doesnt need to be there"
    expect(entries()).toEqual(['addLayer', 'stamp', 'colour', 'delete']);
    await S.selectEditorRow('layer:0', '0');
    expect(entries()).toEqual(['addLayer', 'stamp', 'colour', 'up', 'delete']); // Stamp + Colour on every layer row too (Fred 2026-12-26) // a layer row's move stays: layer rows do not drag
    expect(document.querySelectorAll('#editorLayerStackList .ed-stack-more, #editorLayerStackList [data-ed-menu]').length).toBe(0);
    const bar = $('edPropsActions');
    S.refreshEditorStack();
    expect($('edPropsActions')).toBe(bar);
  });
  it('the row Lock and the bar\'s Delete run the app\'s own mutators', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0');
    const lock = () => document.querySelector('#editorLayerStackList [data-stack-key="layer:0"] > .layer-card-head [data-row-entry="lock"]');
    lock().click();
    await waitFor(() => !!window.svgEditor._layers[0].userLocked);
    expect(window.svgEditor._layers.filter((l) => l.featureId === '0' || l.id === '0').every((l) => l.userLocked)).toBe(true);
    lock().click();
    await waitFor(() => !window.svgEditor._layers[0].userLocked);
    await S.selectEditorRow('layer:0', '6');
    $('edProps_delete').click();
    await waitFor(() => !window.svgEditor._layers.some((l) => l.id === '6'));
    expect(window.svgEditor._layers.some((l) => l.id === '6')).toBe(false);
  });
});

describe('the panels follow the tree selection', () => {
  it('a Vector: its layer row shows the layer\'s Stamp; its feature row hides it. A Pixel: its paint layer row shows Patch & layers', async () => {
    mount();
    await ready();
    await S.selectEditorRow('layer:0', '0');
    expect(shown('drawBranch_stamp')).toBe(true);
    await S.selectEditorRow('layer:0');
    expect(shown('drawBranch_stamp')).toBe(false);
    await S.selectEditorRow('height:h1');
    expect(getEditorTab()).toBe('height');
    expect(shown('heightBranch_patch')).toBe(false);
    expect(shown('heightBranch_stamp')).toBe(true); // the whole feature's own block shows for both
    await S.selectEditorRow('height:h1', 'b');
    expect(shown('heightBranch_patch')).toBe(true);
    expect(shown('heightBranch_stamp')).toBe(true);
  });
});

describe('the phone: ONE row "Feature › Layer" and a Layers button', () => {
  it('folded (the phone\'s start) to the selected path; the chevron unfolds the tree; picking a row leaves it open, the path follows', async () => {
    mount({ phone: true });
    await ready();
    await S.selectEditorRow('height:h1', 'b');
    const pane = $('editorLayerStack');
    expect(pane.classList.contains('is-folded')).toBe(true); // the phone starts folded (until the user chooses)
    expect($('editorLayerStackPathText').dataset.path).toBe('Pixel 1 › Paint 2');
    expect($('editorLayerStackPathText').textContent.replace(/\s+/g, ' ').trim()).toBe('Pixel 1 › Paint 2');
    const toggle = $('editorLayerStackPathToggle'); // the title line's chevron
    expect(toggle.getAttribute('aria-label')).toBe('Show the layers');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect($('editorLayerStackPathToggle').getAttribute('aria-expanded')).toBe('true');
    $(S.edRowId('layer:1', '7')).click();
    await waitFor(() => $('editorLayerStackPathText').dataset.path === 'Lattice 1 › Nodes');
    expect(pane.classList.contains('is-folded')).toBe(false);
    expect($('editorLayerStackPathText').dataset.path).toBe('Lattice 1 › Nodes');
  });
});

describe('the Pixel row has an eye like the other rows', () => {
  it('its eye hides the patch (owner 2026-12-24): stored on the record as visible:false, gone again when shown (no key)', async () => {
    mount();
    await ready();
    const eye = () => document.querySelector('#editorLayerStackList [data-stack-key="height:h1"] > .layer-card-head [data-ed-eye]');
    await waitFor(() => !!eye());
    expect(eye()).toBeTruthy();
    expect(eye().getAttribute('aria-pressed')).toBe('true');
    const before = JSON.stringify(P.heightLayers);
    eye().click();
    await waitFor(() => !HP.isPatchShown('h1'));
    expect(HP.isPatchShown('h1')).toBe(false);
    await waitFor(() => eye().getAttribute('aria-pressed') === 'false');
    expect(eye().getAttribute('aria-pressed')).toBe('false');
    expect(P.heightLayers.find((r) => r.id === 'h1').visible).toBe(false);
    eye().click();
    await waitFor(() => HP.isPatchShown('h1'));
    expect(HP.isPatchShown('h1')).toBe(true);
    expect(JSON.stringify(P.heightLayers)).toBe(before); // shown = no key, as before
  });
});
