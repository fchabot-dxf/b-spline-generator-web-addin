/**
 * Fred 2026-12-26 ("separate panel"): the PLANT section -- declared in main/sidebar-tabs.js right after Anatomy, its own
 * theme + the Noto herb; the style select (P.plant, options core/noise/leaf-veins.js PLANT_TYPES: None + the five plants),
 * then the folding groups Strength, Veins, Cells, Follow (main/plant-ui.js PLANT_GROUPS) built by the Anatomy panel's row
 * builder (main/control-groups.js): cad-slider rows and checkboxes on P keys. The section's header Reset puts them back.
 * On the palette's own markup with the real sidebar tree; mocks as tests/anatomy-ui.test.js.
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
import { populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { PLANT_TYPES, PLANT_CONTROLS } from '../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { populatePlantSelect, syncPlantUI, PLANT_GROUPS } from '../bspline-frame-builder/b-spline-gen/html/main/plant-ui.js';
import { populateAnatomySelect, syncAnatomyUI } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const group = (id) => document.querySelector(`[data-plant-group="${id}"]`);
const row = (key) => document.querySelector(`[data-plant-control="${key}"]`);
const shown = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
const visibleLabels = () => [...panel('panel-plant').querySelectorAll('.cad-label, .control-toggle')].filter((l) => shown(l) && l.closest('[data-plant-group]')).map((l) => l.textContent);

describe('the PLANT panel', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    initSidebarTabs();
    populateAnatomySelect();
    populatePlantSelect();
    syncAnatomyUI();
    syncPlantUI();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('is its own section, declared right after Anatomy in Surface (theme + the herb); the Anatomy panel keeps its x-ray', () => {
    const surface = SIDEBAR_TABS.find((t) => t.id === 'surface').sections;
    expect(surface.indexOf('panel-plant')).toBe(surface.indexOf('panel-anatomy') + 1);
    expect(SECTION_THEMES.plant).toBeTruthy();
    expect(SECTION_ICONS.plant).toBe('\u{1F33F}');
    expect(panel('panel-plant').querySelector(':scope > .panel-header').textContent).toContain('\u{1F33F} PLANT');
    expect(panel('panel-anatomy').querySelector(':scope > .panel-header').textContent).toContain('\u{1FA7B} ANATOMY');
    expect([...$('anatomy').options].map((o) => o.value)).toEqual(['none', 'gaunt', 'back', 'elder']);
  });

  it('its select: None + Maple, Oak, Beech, Fig, Cells (P.plant)', () => {
    expect([...$('plant').options].map((o) => [o.value, o.textContent])).toEqual(PLANT_TYPES.map((t) => [t.id, t.label]));
    expect([...$('plant').options].map((o) => o.textContent)).toEqual(['None', 'Maple', 'Oak', 'Beech', 'Fig', 'Cells']);
    expect(panel('panel-plant').contains($('plant'))).toBe(true);
    expect(DEFAULT.plant).toBe('none');
  });

  it('its groups: Strength, Veins, Cells, Follow -- cad-slider pairs (SLIDER_PAIRS) and checkboxes on P keys', () => {
    expect([...panel('panel-plant').querySelectorAll('[data-plant-group]')].map((g) => [g.dataset.plantGroup, g.querySelector('.panel-header').textContent]))
      .toEqual([['strength', 'Strength'], ['veins', 'Veins'], ['cells', 'Cells'], ['follow', 'Follow']]);
    for (const c of PLANT_CONTROLS) {
      if (c.type === 'toggle') { expect(row(c.key).querySelector('input[type=checkbox]').id, c.key).toBe(c.key); continue; }
      expect(row(c.key).querySelector('.cad-slider-row > input.cad-slider[type=range]').id, c.key).toBe(`${c.key}Slider`);
      expect(SLIDER_PAIRS[c.key], c.key).toBe(`${c.key}Slider`);
    }
    // every row in a group (+ "Over features below", core/noise/texture-over.js: the panel's own choice row, not a leaf control)
    expect(PLANT_GROUPS.flatMap((g) => g.rows).sort()).toEqual([...PLANT_CONTROLS.map((c) => c.id), 'over'].sort());
  });

  it('None: no group; a plant shows its rows (Cells: no vein rows); Follow Hills Amount only while Follow Hills is ticked', () => {
    expect(PLANT_GROUPS.map((g) => shown(group(g.id)))).toEqual([false, false, false, false]);
    applyParam('plant', 'leaf-oak');
    expect(visibleLabels()).toEqual(['Amount', 'Leaf Offset', 'Over features below', 'Main Vein Position', 'Main Vein Angle', 'Vein Height', 'Vein Width', 'Vein Density', 'Randomness',
      'Cell Size', 'Cell Walls', 'Fine Mesh', 'Follow Frame', 'Follow Hills']);
    applyParam('plantFollowHills', true);
    expect(visibleLabels().slice(-3)).toEqual(['Follow Frame', 'Follow Hills', 'Follow Hills Amount']);
    expect($('plantFollowHillsAmount').value).toBe('0.5');
    applyParam('plantFollowHills', false);
    expect(visibleLabels()).not.toContain('Follow Hills Amount');
    applyParam('plant', 'leaf-cells');
    expect(visibleLabels()).toEqual(['Amount', 'Leaf Offset', 'Over features below', 'Randomness', 'Cell Size', 'Cell Walls', 'Fine Mesh', 'Follow Frame']);
    // a body and a plant at once: both panels show their rows
    applyParam('anatomy', 'gaunt');
    expect(shown(document.querySelector('[data-anatomy-group="bones"]'))).toBe(true);
    expect(shown(group('cells'))).toBe(true);
  });

  it("the section's header Reset covers every key and hides the groups again", async () => {
    const keys = panelResetKeys(panel('panel-plant'));
    expect(keys).toEqual(expect.arrayContaining(['plant', ...PLANT_CONTROLS.map((c) => c.key)]));
    populateNoiseDropdown($('noiseType'));
    mountPanelResets();
    applyParam('plant', 'leaf-fig');
    applyParam('plantAmount', 1.2);
    applyParam('plantVeinWidth', 1.5);
    panel('panel-plant').querySelector(':scope > .panel-header > .panel-reset').click();
    await new Promise((r) => setTimeout(r, 0));
    expect([P.plant, P.plantAmount, P.plantVeinWidth]).toEqual([DEFAULT.plant, DEFAULT.plantAmount, DEFAULT.plantVeinWidth]);
    expect($('plant').value).toBe('none');
    expect(shown(group('strength'))).toBe(false);
  });
});
