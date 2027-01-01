/**
 * EASY MODE on the Vector and Lattice cards (owner 2026-12-27, "Ok"; main/layer-stack.js buildSidebarCard): in Easy a Vector
 * layer shows Relief and Height (in) only, plus its "Edit in 2D" link; a Lattice region shows Relief and Height (in), plus on
 * Rails the direction and Spacing; the Lattice's feature block keeps its colours and Regenerate. Every other row is Full (it
 * keeps its value and keeps building). Each block then wears Easy's section look with its own "N more settings  Show" foot
 * (main/easy-view.js mountMoreFoot). And the advisor's small fixes: the card rows' number boxes take the app's one stepper,
 * the Bricks' General sections read "Set & colours · all layers" / "Seed", the Bricks summary lists its layers in the rows'
 * order. Real shapes: the real palette markup (sidebar + editor drawer), the number steppers as the app adds them at boot, an
 * editor roster as the app keeps it (a two-layer Vector, a generated Lattice, the three brick regions).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyBrickTabSections, BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';
import { CONTROL_SELECTOR, controlKey, hiddenSettings } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { _resetEasyViewForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';
import { PLANT_CONTROLS } from '../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { initProfileControl } from '../bspline-frame-builder/b-spline-gen/html/main/stamp/profile-control.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'brickSettings'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  _resetEasyViewForTests();
  setEditorTab('artwork');
});

function mount({ oneLayerVector = false } = {}) {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const stamp = { visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 };
  window.svgEditor = { _layers: [
    { id: '0', name: 'Bloom', ...stamp },
    { id: '6', name: 'Bloom · Layer 2', layerName: 'Layer 2', featureId: '0', ...stamp },
    // a generated Lattice (its owner's pattern.layers: kind -> layer id)
    { id: '7', name: 'Rails', ...stamp, depth: 0.15, pattern: { id: 'lat1', layers: { rails: '7', ties: '8', nodes: '9' } } },
    { id: '8', name: 'Ties', ...stamp, depth: 0.15, patternOwner: '7' },
    { id: '9', name: 'Nodes', ...stamp, depth: 0.15, patternOwner: '7' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
    { id: '5', name: 'Strokes', visible: true, carve: true, depth: 0.125, brickKind: 'brush' },
  ].filter((l) => !(oneLayerVector && l.id === '6')), _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn(), open: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null; P.brickSettings = { ...(saved.brickSettings || {}) };
  initSidebarTabs(document);
  applyBrickTabSections('general', document);
  attachNumberSteppers(document); // the boot's - / + (main/ui-bindings.js): the hosted Height's own stepper
  initProfileControl({ bindNumberSlider: () => () => {}, registerModule: (m) => m }); // its Tool profile segments, built at boot
  S.initLayerStack();
}
const card = () => $('layerStackCard').querySelector('[data-card-key]');
const block = (kind) => card().querySelector(`:scope > .layer-card-${kind}`);
const rowsIn = (sec) => [...sec.querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap);
async function pick(key, sub = null) {
  $(S.STACK_VIEWS.sidebar.rowId(key, sub)).click();
  await settle();
}
const latticeKey = () => S.stackListRows().find((r) => r.sub == null && /Lattice/.test(r.label)).key;
// hidden by the app's own rules (not the tier): [hidden], an inline display:none, a control a card row supersedes
const hiddenByApp = (c, root) => { for (let a = c; a && a !== root; a = a.parentElement) if (a.hidden || (a.style && a.style.display === 'none') || a.hasAttribute('data-card-superseded')) return true; return false; };
/** The SETTINGS a block shows in Easy: its controls outside every [data-tier="full"] row (the one CSS rule, styles/layout-app.css),
 *  by key (a slider and its box are one) -- the fold heads, the foot and the "Edit in 2D" link are not settings. */
function easySettings(sec) {
  const keys = new Set();
  for (const c of sec.querySelectorAll(CONTROL_SELECTOR)) {
    if (c.closest('.panel-header, .layer-card-group-head, .easy-more-own, .layer-card-door, [data-control-help]')) continue;
    if (c.parentElement.closest('.relief-toggle') || c.closest('[data-tier="full"]') || hiddenByApp(c, sec)) continue;
    const row = c.closest('[data-card-row-wrap]'); // a card row: its slider, box and choice are one setting
    keys.add(row ? `card:${row.dataset.cardRowWrap}` : controlKey(c));
  }
  return [...keys].sort();
}
const shownInEasy = (e) => !!e && !e.closest('[data-tier="full"]');

describe('a Vector layer in Easy: Relief and Height, and "Edit in 2D"', () => {
  it('its layer block shows the Relief row and the hosted Height only; the feature block no setting; the 2D link stays', async () => {
    mount();
    await pick('layer:0', '6');
    // + the Sits on the board chips (seating review, coordinator for Fred 2026-12-27: a new layer is on Texture 0 %, the chips
    // are how an Easy board gets its texture back)
    expect(easySettings(block('layer'))).toEqual(['card:relief', 'card:seat', 'stampHeight']);
    expect(easySettings(block('feature'))).toEqual([]);
    // the feature block stays (its head, its summary, its foot's Show for Strength and Z offset): only its rows are Full
    for (const e of [block('feature'), block('feature').querySelector('.layer-card-summary'), block('feature').querySelector('.easy-more-own .easy-more-btn')]) expect(shownInEasy(e)).toBe(true);
    expect(shownInEasy(block('layer').querySelector('.layer-card-door'))).toBe(true); // a link, not a setting
    // the rest is Full (it keeps its value): the rows, Tool profile .. Transform, the SVG Blueprint
    for (const id of ['stampProfile', 'stampProfileSegments', 'stampVBitAngle', 'stampBlur', 'stampSmoothingRadius', 'stampFilletPower', 'stampTx', 'btnStampChoose']) {
      expect(block('layer').contains($(id)), id).toBe(true);
      expect(shownInEasy($(id)), id).toBe(false);
    }
  });
  it('a one-layer Vector\'s feature row: the same two (its card holds its layer\'s rows)', async () => {
    mount({ oneLayerVector: true }); // Bloom alone (every saved board's Vector)
    await pick('layer:0');
    expect(easySettings(block('feature'))).toEqual(['card:relief', 'card:seat', 'stampHeight']);
  });
});

describe('a Lattice in Easy: each region Relief and Height (Rails: + direction and Spacing); the feature block its colours and Regenerate', () => {
  it('Rails: Relief, Horizontal / Vertical, Spacing, Height', async () => {
    mount();
    const key = latticeKey();
    await pick(key, '7');
    expect(easySettings(block('layer'))).toEqual(['card:relief', 'shapeLatticeOrientHorizontal', 'shapeLatticeOrientVertical', 'shapeLatticeRailsSpacing', 'stampHeight']);
    // its feature block: the three colours and Regenerate (the width and the Boundary are Full)
    expect(easySettings(block('feature'))).toEqual(['shapeLatticeColorNodes', 'shapeLatticeColorRails', 'shapeLatticeColorTies', 'shapeLatticeGenerate']);
    expect(shownInEasy(block('feature').querySelector('[data-card-group="contour"] .layer-card-group-head'))).toBe(false); // Boundary folds away whole
  });
  it('Ties and Nodes: Relief and Height only (their own groups fold away whole, head and all)', async () => {
    mount();
    const key = latticeKey();
    for (const [sub, g] of [['8', 'ties'], ['9', 'nodes']]) {
      await pick(key, sub);
      expect(easySettings(block('layer')), g).toEqual(['card:relief', 'stampHeight']);
      expect(shownInEasy(block('layer').querySelector(`[data-card-group="${g}"]`)), g).toBe(false);
    }
  });
});

describe('Full is as before: every row still in the card (Easy only hides)', () => {
  it('the Vector layer, the Lattice Rails: their rows and blocks are all there', async () => {
    mount();
    await pick('layer:0', '6');
    expect(rowsIn(block('feature'))).toEqual(['strength', 'zOffset', 'over']);
    expect(rowsIn(block('layer'))).toEqual(['relief', 'seat', 'follow', 'texture', 'soften']); // Organic <-> Flat + Texture replaced Surface + Ground
    expect(block('layer').contains($('stampLayerSettings')) && block('layer').contains($('stampBlueprint'))).toBe(true);
    await pick(latticeKey(), '7');
    expect(rowsIn(block('layer'))).toEqual(['relief', 'strength', 'seat', 'follow', 'texture', 'zOffset', 'soften', 'over']);
    expect([...block('layer').querySelectorAll('[data-card-group]')].map((g) => g.dataset.cardGroup)).toEqual(['rails', 'stamp']);
  });
});

describe('each block: Easy\'s section look and its own "N more settings  Show"', () => {
  it('the layer block carries the Easy colours, the feature block stays plain (Fred 2026-12-28); each has a foot counting its hidden settings; Show reveals that block alone', async () => {
    mount();
    await pick('layer:0', '6');
    const [feat, lay] = [block('feature'), block('layer')];
    expect(lay.style.getPropertyValue('--easy-stripe')).toMatch(/^hsl\(/);
    expect(feat.style.getPropertyValue('--easy-stripe')).toBe(''); // the feature block: plain and neutral
    const foot = lay.querySelector('.easy-more-own');
    const n = hiddenSettings(lay).count;
    expect(n).toBeGreaterThan(5);
    expect(foot.querySelector('.easy-more-text').textContent).toBe(`${n} more settings`);
    expect(feat.querySelector('.easy-more-own .easy-more-text').textContent).toBe('3 more settings'); // Strength, Z offset, Over features below
    foot.querySelector('.easy-more-btn').click();
    expect(lay.hasAttribute('data-easy-all')).toBe(true);
    expect(feat.hasAttribute('data-easy-all')).toBe(false);
    expect(lay.querySelector('.easy-more-own .easy-more-btn').textContent).toMatch(/^Fewer/);
  });
});

describe('the advisor\'s small fixes', () => {
  it('3a: every card row\'s number box is the app\'s stepper (- value +), as the hosted Height', async () => {
    mount();
    await pick('layer:0', '6');
    const boxes = [...card().querySelectorAll('.layer-card-row input[type="number"]')];
    expect(boxes.length).toBe(5); // Strength, Z offset (feature); Soften edges, Organic <-> Flat, Texture (layer)
    for (const n of boxes) expect([...n.closest('.cad-stepper').querySelectorAll('button')].map((b) => b.textContent), n.id).toEqual(['\u2212', '+']);
    expect([...$('stampHeight').closest('.cad-stepper').querySelectorAll('button')].length).toBe(2);
  });
  it('3b: the Bricks\' feature block reads the regroup\'s sections (Fred 2026-12-28: no all-layer Set & colours -- per layer only); the leaf-veins filter keeps its Randomness', () => {
    const titles = Object.fromEntries(BRICK_TAB_SECTIONS.general.sections.map((s) => [s.id, s.title]));
    expect(titles).toEqual({ top: 'Brick top', bricks: 'Bricks', grout: 'Grout', surface: 'On the surface', more: 'More' }); // (the one Grout: general-size 2027-01-01)
    expect(PLANT_CONTROLS.find((c) => c.key === 'plantRandomness').label).toBe('Randomness');
  });
  it('3c: the Bricks summary names its layers in the order its rows list them', async () => {
    mount();
    await pick('bricks');
    const rows = [...$('layerStackList').querySelectorAll('[data-stack-key="bricks"] .ed-stack-sub-name')].map((e) => e.textContent);
    expect(rows).toEqual(['Strokes', 'Brick frame', 'Wall']);
    expect(block('feature').querySelector('.layer-card-summary').textContent).toMatch(/^Strokes · Brick frame · Wall — /);
  });
});
