/**
 * Fred 2026-12-24 ("Can anatomy slider just be a new dropdown in each filter?") -> 2026-12-25 (its own panel): the ANATOMY
 * section -- the style select (P.anatomy, options from core/noise/anatomy.js ANATOMY_TYPES), then the folding groups Strength
 * (Amount), Bones, Flesh, Position (main/anatomy-ui.js ANATOMY_GROUPS), cad-slider rows on P keys; on the Anatomical filter its
 * own body sliders sit there (not in the Edit Filter). Plain P controls: the section's header Reset (main/panel-reset.js) puts
 * them back. On the palette's own markup with the real sidebar tree; mocks as tests/panel-reset.test.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn(), sculptClear: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { mountPanelResets, panelResetKeys } from '../bspline-frame-builder/b-spline-gen/html/main/panel-reset.js';
import { initSidebarTabs, SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { SECTION_THEMES, SECTION_ICONS } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { P, DEFAULT, SLIDER_PAIRS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES, ANATOMY_AMOUNT_MAX, ANATOMY_CONTROLS } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { populateAnatomySelect, syncAnatomyUI, ANATOMY_GROUPS } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const group = (id) => document.querySelector(`[data-anatomy-group="${id}"]`);
const row = (key) => document.querySelector(`[data-anatomy-control="${key}"]`);
const shown = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
// the slider rows a reader sees in the Anatomy panel, by label (the style's own and the chest filter's hosted ones)
const visibleLabels = () => [...panel('panel-anatomy').querySelectorAll('.cad-label, .tweak-row > span, .anatomy-toggle')].filter((l) => shown(l) && l.closest('[data-anatomy-group]')).map((l) => l.textContent);
const CHEST_LABELS = ['Soft Tissue', 'Abdomen', 'Rib Prominence', 'Skin Detail', 'Rib Angle'];

describe('the ANATOMY panel', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    initSidebarTabs();
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'), getActiveFilterId: () => P.noiseType, onChange: () => {} });
    populateAnatomySelect();
    syncAnatomyUI();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('is its own section, declared right after Terrain Texture in Surface (theme + the X-ray emoji); the select left the Edit Filter', () => {
    const surface = SIDEBAR_TABS.find((t) => t.id === 'surface').sections;
    expect(surface.indexOf('panel-anatomy')).toBe(surface.indexOf('panel-filter') + 1);
    expect(SECTION_THEMES.anatomy).toBeTruthy();
    expect(SECTION_ICONS.anatomy).toBe('\u{1F33F}'); // the herb (Fred 2026-12-26: the panel is MOTIF)
    expect(panel('panel-anatomy').querySelector(':scope > .panel-header').textContent).toContain('\u{1F33F} MOTIF');
    const sel = $('anatomy');
    expect(panel('panel-anatomy').contains(sel)).toBe(true);
    expect($('filterTweaksPanel').contains(sel)).toBe(false);
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual(ANATOMY_TYPES.map((t) => [t.id, t.label]));
  });

  it('its groups, in order, are folding sub-sections of cad-slider pairs, one per row; each pair is a SLIDER_PAIRS entry', () => {
    expect([...panel('panel-anatomy').querySelectorAll('[data-anatomy-group]')].map((g) => [g.dataset.anatomyGroup, g.querySelector('.panel-header').textContent]))
      .toEqual([['strength', 'Strength'], ['bones', 'Bones'], ['flesh', 'Flesh'], ['position', 'Position'], ['veins', 'Veins'], ['cells', 'Cells'], ['follow', 'Follow']]);
    for (const g of ANATOMY_GROUPS) {
      expect(group(g.id).classList.contains('panel-sub')).toBe(true);
      expect(group(g.id).querySelector(':scope > .panel-header').getAttribute('onclick')).toBe('togglePanel(this)');
    }
    for (const key of ['anatomyAmount', ...ANATOMY_CONTROLS.filter((c) => c.type !== 'toggle').map((c) => c.key)]) {
      const r = row(key);
      expect(r.querySelector('.cad-slider-row > input.cad-slider[type=range]').id, key).toBe(`${key}Slider`);
      expect(r.querySelector('.cad-slider-row > .cad-stepper > input[type=number]').id, key).toBe(key);
      expect(SLIDER_PAIRS[key], key).toBe(`${key}Slider`);
    }
    expect([$('anatomyAmountSlider').max, $('anatomyAmount').max]).toEqual([String(ANATOMY_AMOUNT_MAX), String(ANATOMY_AMOUNT_MAX)]);
    expect(group('bones').contains(row('anatomyRibs')) && group('bones').contains(row('anatomySpine')) && group('flesh').contains(row('anatomySoftTissue'))
      && group('position').contains(row('anatomyChestOffset')) && group('strength').contains(row('anatomyAmount'))).toBe(true);
  });

  it('None: no group on a plain filter; Gaunt: every row but Spine; Back: Spine too', () => {
    applyParam('noiseType', 'simplex');
    expect(ANATOMY_GROUPS.map((g) => shown(group(g.id)))).toEqual([false, false, false, false, false, false, false]);
    applyParam('anatomy', 'gaunt');
    expect(ANATOMY_GROUPS.map((g) => shown(group(g.id)))).toEqual([true, true, true, true, false, false, false]);
    expect(visibleLabels()).toEqual(['Amount', 'Rib Prominence', 'Rib Angle', 'Soft Tissue', 'Abdomen', 'Skin Detail', 'Body Offset', 'Chest Offset', 'Belly Offset']);
    applyParam('anatomy', 'back');
    expect(visibleLabels()).toContain('Spine');
    expect(shown(row('anatomySpine'))).toBe(true);
  });

  it('the select: None, then an Anatomy group (the bodies) and a Plant group (Maple, Oak, Beech, Fig, Cells)', () => {
    const sel = $('anatomy');
    expect(sel.firstElementChild.tagName).toBe('OPTION');
    expect(sel.firstElementChild.value).toBe('none');
    expect([...sel.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]))
      .toEqual([['Anatomy', ['Gaunt', 'Back', 'Old female']], ['Plant', ['Maple', 'Oak', 'Beech', 'Fig', 'Cells']]]);
  });

  it('a plant shows only the plant rows (Veins, Cells, Follow; Cells: no vein rows); the toggles are checkboxes on P', () => {
    applyParam('noiseType', 'simplex');
    applyParam('anatomy', 'leaf-oak');
    expect(ANATOMY_GROUPS.map((g) => shown(group(g.id)))).toEqual([true, false, false, false, true, true, true]);
    expect(visibleLabels()).toEqual(['Amount', 'Main Vein Position', 'Main Vein Angle', 'Vein Height', 'Vein Width', 'Vein Density', 'Randomness',
      'Cell Size', 'Cell Walls', 'Fine Mesh', 'Follow Frame', 'Follow Hills']);
    // Follow Hills Amount: only while Follow Hills is ticked (the checkbox's write re-syncs the panel)
    applyParam('plantFollowHills', true);
    expect(visibleLabels().slice(-3)).toEqual(['Follow Frame', 'Follow Hills', 'Follow Hills Amount']);
    expect($('plantFollowHillsAmount').value).toBe('0.5');
    applyParam('plantFollowHills', false);
    expect(visibleLabels()).not.toContain('Follow Hills Amount');
    applyParam('anatomy', 'leaf-cells');
    expect(visibleLabels()).toEqual(['Amount', 'Randomness', 'Cell Size', 'Cell Walls', 'Fine Mesh', 'Follow Frame']);
    for (const key of ['plantFollowFrame', 'plantFollowHills']) {
      const box = row(key).querySelector('input[type=checkbox]');
      expect(box.id).toBe(key);
      expect(box.checked).toBe(false);
      expect(row(key).querySelector('input[type=range]')).toBeNull();
    }
  });

  it('the Anatomical filter: its 5 body sliders sit in Bones / Flesh (gone from the Edit Filter), shown even at None, never twice', () => {
    applyParam('noiseType', 'chest');
    renderTweaksPanel('chest');
    expect($('filterTweaksBody').querySelectorAll('.tweak-row').length).toBe(NoiseTweaks.chest.length - 5);
    expect(visibleLabels()).toEqual(['Rib Prominence', 'Rib Angle', 'Soft Tissue', 'Abdomen', 'Skin Detail']);
    expect(shown(group('strength')) || shown(group('position'))).toBe(false);
    applyParam('anatomy', 'back');
    const labels = visibleLabels();
    for (const l of CHEST_LABELS) expect(labels.filter((x) => x === l), l).toHaveLength(1);
    expect(labels).toEqual(expect.arrayContaining(['Amount', 'Spine', 'Body Offset']));
    // they are the chest filter's own rows (P.filterTweaks.chest), each beside the style's (hidden) row
    const rib = group('bones').querySelector('[data-tweak-host="chest:ribStrength"] .tweak-row');
    expect(rib.dataset.tweakKey).toBe('ribStrength');
    expect(row('anatomyRibs').nextElementSibling.contains(rib)).toBe(true);
    applyParam('noiseType', 'simplex');
    renderTweaksPanel('simplex');
    expect(group('bones').querySelector('.tweak-row')).toBeNull();
  });

  it("the section's header Reset covers every key (the body sliders too) and hides the groups again", async () => {
    const keys = panelResetKeys(panel('panel-anatomy'));
    expect(keys).toEqual(expect.arrayContaining(['anatomy', 'anatomyAmount', ...ANATOMY_CONTROLS.map((c) => c.key)]));
    populateNoiseDropdown($('noiseType'));
    mountPanelResets();
    applyParam('anatomy', 'gaunt');
    applyParam('anatomyAmount', 0.25);
    applyParam('anatomyChestOffset', -0.1);
    expect([P.anatomy, P.anatomyAmount, P.anatomyChestOffset, $('anatomyChestOffset').value]).toEqual(['gaunt', 0.25, -0.1, '-0.1']);
    panel('panel-anatomy').querySelector(':scope > .panel-header > .panel-reset').click();
    await new Promise((r) => setTimeout(r, 0));
    expect([P.anatomy, P.anatomyAmount, P.anatomyChestOffset]).toEqual([DEFAULT.anatomy, DEFAULT.anatomyAmount, DEFAULT.anatomyChestOffset]);
    expect($('anatomy').value).toBe('none');
    expect(shown(group('strength'))).toBe(false);
  });
});
