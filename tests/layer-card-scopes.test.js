/**
 * FEATURE-WIDE vs LAYER in the main app's Features card (Fred 2026-12-26, the layer-card redesign; mock_v2 left column,
 * main/layer-stack.js CARD_SCOPES): a feature's row selected shows its FEATURE block alone -- plain (no tint), headed
 * "Feature · Bricks" with a grey "applies to all brick layers"; one of its layer rows selected shows that SAME block on top,
 * then the LAYER section tinted whole in the layer's own colour, headed "Layer · Wall". And the Bricks vocabulary
 * (core/frame-labels.js UI_LABELS): labels only, read from the one table. Real shapes: the real palette markup (sidebar +
 * editor drawer), the brick sections as the app builds them, an editor roster as the app keeps it.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { UI_LABELS, applyFrameLabels } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { BRICK_KIND_LAYERS } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { hueOfColor } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'brickSettings'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  setEditorTab('artwork');
});

function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [
    // a Vector with TWO inner layers ('6' is the inner layer of feature '0')
    { id: '0', name: 'Bloom', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Bloom · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
    { id: '5', name: 'Strokes', visible: true, carve: true, depth: 0.125, brickKind: 'brush' },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn(), open: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null; P.brickSettings = { ...(saved.brickSettings || {}), heightModel: 'legacy' }; // a saved board's bricks: a new board ('stand', owner 2026-12-27) shows no Lift / Smooth ground
  initSidebarTabs(document);
  applyBrickTabSections('general', document); // the brick sections, as the Brick panel builds them at boot
  S.initLayerStack();
}
const card = () => $('layerStackCard').querySelector('[data-card-key]');
const sections = () => [...card().children].map((c) => (c.classList.contains('layer-card-feature') ? 'feature' : c.classList.contains('layer-card-layer') ? 'layer' : c.className));
const headText = (sec) => sec.querySelector(':scope > .panel-header').textContent.replace(/\s+/g, ' ').trim();
const rowsIn = (sec) => [...sec.querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap);

describe('a feature row: its feature-wide block only', () => {
  it('Bricks: ONE plain section "Feature · Bricks" + "applies to all brick layers", the five sections; its card rows in More', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('bricks')).click();
    await settle();
    expect(sections()).toEqual(['feature']);
    const feat = card().querySelector('.layer-card-feature');
    expect(headText(feat)).toBe('Feature Bricks applies to all brick layers');
    expect(feat.querySelector('.layer-card-section-sub').textContent).toBe('applies to all brick layers');
    expect(feat.classList.contains('section-themed')).toBe(false); // plain: no tint
    // the regroup (owner 2026-12-28): Relief and Over features below are panel rows of On the surface; the card's own rows sit in
    // More (Overall % retired: no row at 100 %)
    expect(rowsIn(feat)).toEqual(['zOffset', 'ground']); // (Soften outline: a saved board's only since 2026-12-28)
    for (const r of rowsIn(feat)) expect(feat.querySelector(`[data-card-row-wrap="${r}"]`).closest('[data-card-group]').dataset.cardGroup, r).toBe('general_more');
    expect([...feat.querySelectorAll('[data-card-group]')].map((g) => g.dataset.cardGroup)).toEqual(['general_top', 'general_bricks', 'general_grout', 'general_surface', 'general_more']);
    expect(feat.contains($('brickReliefHeight')) && feat.contains($('brickTopModeToggle')) && feat.contains($('brickBtnReliefCarved'))).toBe(true);
    expect(card().querySelector('[data-brick-tab="wall"], [data-brick-tab="frame"], [data-brick-tab="brush"]')).toBeNull();
  });
  it('a several-layer Vector: its feature row shows its feature-wide rows only (Strength, Z offset); its layers\' own settings are not there', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('layer:0')).click();
    await settle();
    expect(sections()).toEqual(['feature']);
    expect(headText(card().querySelector('.layer-card-feature'))).toBe('Feature Bloom applies to all its layers'); // the feature's name (owner 2026-12-29), not its type
    expect(rowsIn(card())).toEqual(['strength', 'zOffset', 'over']); // + Over features below: feature-wide like Strength
    expect(card().contains($('stampLayerSettings'))).toBe(false);
  });
});

describe('a layer row: the same feature block on top, then the layer section in the layer\'s colour', () => {
  it('Wall: "Feature · Bricks" (its five sections) then "Layer · Wall" tinted with the Wall\'s colour, the Wall\'s own sections only', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('bricks', '3')).click();
    await settle();
    // the regroup kept the split (owner 2026-12-28, "I don't want that" to one merged block)
    expect(sections()).toEqual(['feature', 'layer']);
    const [feat, lay] = [card().querySelector('.layer-card-feature'), card().querySelector('.layer-card-layer')];
    expect(headText(feat)).toBe('Feature Bricks applies to all brick layers');
    expect(feat.classList.contains('section-themed')).toBe(false);
    expect([...feat.querySelectorAll('[data-card-group]')].map((g) => g.dataset.cardGroup)).toEqual(['general_top', 'general_bricks', 'general_grout', 'general_surface', 'general_more']);
    expect(rowsIn(feat)).toEqual(['zOffset', 'ground']); // (Soften outline: a saved board's only since 2026-12-28)
    expect(headText(lay)).toBe('Layer Wall this layer only'); // (+ its grey note, option A 2026-12-28)
    expect(lay.classList.contains('section-themed')).toBe(true);
    expect(lay.style.getPropertyValue('--section-stripe')).toContain(`hsl(${hueOfColor(BRICK_KIND_LAYERS.wall.tint)} `);
    expect([...lay.querySelectorAll('[data-card-group]')].map((g) => g.dataset.cardGroup)).toEqual(['wall_top', 'wall_bricks', 'wall_more']); // general-size: the Wall's Grout section moved to General
    expect(rowsIn(lay)).toEqual([]); // no card row of its own: its rows are its sections'
    expect(feat.querySelector('[data-brick-tab="wall"]')).toBeNull();
    expect(lay.querySelector('[data-brick-tab="general"]')).toBeNull();
  });
  it('Brick frame and Strokes: each its own name and its own tint', async () => {
    mount();
    for (const [sub, kind, name] of [['4', 'frame', 'Brick frame'], ['5', 'brush', 'Strokes']]) {
      $(S.STACK_VIEWS.sidebar.rowId('bricks', sub)).click();
      await settle();
      expect(sections(), name).toEqual(['feature', 'layer']);
      const lay = card().querySelector('.layer-card-layer');
      expect(headText(lay)).toBe(`Layer ${name} this layer only`);
      expect(lay.style.getPropertyValue('--section-stripe')).toContain(`hsl(${hueOfColor(BRICK_KIND_LAYERS[kind].tint)} `);
    }
  });
  it('a Vector inner layer: the feature block (Strength, Z offset), then "Layer · Layer 2" with that layer\'s rows and stamp settings', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('layer:0', '6')).click();
    await settle();
    expect(sections()).toEqual(['feature', 'layer']);
    const [feat, lay] = [card().querySelector('.layer-card-feature'), card().querySelector('.layer-card-layer')];
    expect(rowsIn(feat)).toEqual(['strength', 'zOffset', 'over']);
    expect(headText(lay)).toBe('Layer Layer 2 this layer only');
    expect(rowsIn(lay)).toEqual(['relief', 'seat', 'follow', 'texture', 'soften']); // Fred 2026-12-27: Sits on the board, Organic <-> Flat + Texture
    expect(lay.contains($('stampLayerSettings'))).toBe(true);
    expect(window.svgEditor._activeLayer).toBe('6'); // the rows edit that layer (its type's own pick)
  });
  it('each section head folds its own body; nothing stored changes', async () => {
    mount();
    const before = JSON.stringify([window.svgEditor._layers, P.brickSettings]);
    $(S.STACK_VIEWS.sidebar.rowId('bricks', '3')).click();
    await settle();
    $('layerStackCardLayerHead').click();
    await settle();
    expect(card().querySelector('.layer-card-layer').classList.contains('collapsed')).toBe(true);
    expect(card().querySelector('.layer-card-feature').classList.contains('collapsed')).toBe(false);
    $('layerStackCardHead').click();
    await settle();
    expect(card().querySelector('.layer-card-feature').classList.contains('collapsed')).toBe(true);
    window.svgEditor._activeLayer = '0';
    expect(JSON.stringify([window.svgEditor._layers, P.brickSettings])).toBe(before);
  });
});

describe('the Bricks vocabulary, read from ONE table (labels only)', () => {
  it('the Bricks card rows read UI_LABELS; a Vector keeps its own words', async () => {
    mount();
    $(S.STACK_VIEWS.sidebar.rowId('bricks')).click();
    await settle();
    const label = (key, id) => $('layerStackCard').querySelector(`[data-card-row-wrap="${id}"] > label`).childNodes[0].textContent;
    // (Overall %, retired 2026-12-28, shows only on a saved board that kept another value: tests/bricks-regroup.test.js)
    expect(label('bricks', 'zOffset')).toBe(`${UI_LABELS.brickLift} (in)`);
    // (Soften outline: a saved board's only since 2026-12-28 -- its label: tests/bricks-kept-rows.test.js)
    expect(label('bricks', 'ground')).toBe(`${UI_LABELS.brickSmoothGround} (%)`);
    $(S.STACK_VIEWS.sidebar.rowId('layer:0')).click();
    await settle();
    expect(label('layer:0', 'zOffset')).toBe('Z offset (in)');
  });
  it('the page\'s static labels carry data-ui-label and are written from the table (Height, Top, Soften edge, Lift, Crumble...)', () => {
    document.body.innerHTML = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
    const marked = [...document.querySelectorAll('[data-ui-label]')];
    for (const el of marked) expect(Object.keys(UI_LABELS)).toContain(el.dataset.uiLabel);
    for (const el of marked) expect(el.textContent, el.dataset.uiLabel).toBe(UI_LABELS[el.dataset.uiLabel]); // the markup already says it
    for (const el of marked) el.textContent = 'x';
    applyFrameLabels(document);
    const textOf = (id) => $(id).closest('div').querySelector('label [data-ui-label]')?.textContent;
    expect(document.querySelector('#brickReliefHeightSlider').closest('.cad-slider-row').previousElementSibling.textContent).toBe(UI_LABELS.brickHeight);
    expect(textOf('brickLevel_wall')).toBe(UI_LABELS.wallLift); // (a saved board's only since 2026-12-28)
    expect(textOf('brickLevel_frame')).toBe(UI_LABELS.liftIn);
    expect($('brickAccentLiftRow').querySelector('label [data-ui-label]')?.textContent).toBe(UI_LABELS.accentLift); // (settings-overlap: the ONE Accent lift, General's; a slider + number pair as the Height)
    expect($('brickBtnTopOrganic').textContent).toBe(UI_LABELS.brickTopFollow);
    expect($('brickEdgeTaperRow').querySelector('[data-ui-label]').textContent).toBe(UI_LABELS.softenEdge);
    expect($('brickSuppressionRow').querySelector('[data-ui-label]').textContent).toBe(UI_LABELS.crumble);
    expect($('brickRaisedLevelRow').querySelector('[data-ui-label]').textContent).toBe(UI_LABELS.strokeLift);
    expect(document.body.textContent).not.toMatch(/Max Height|Edge taper|Remove bricks|Accent level/);
  });
});
