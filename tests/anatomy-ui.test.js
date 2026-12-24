/**
 * Fred 2026-12-24 ("Can anatomy slider just be a new dropdown in each filter?"): TERRAIN TEXTURE > Edit Filter > Anatomy --
 * a select (P.anatomy, options from core/noise/anatomy.js ANATOMY_TYPES) and, while it is not None, the Amount slider
 * (P.anatomyAmount), shown for EVERY filter (a filter with no knobs keeps the box). Plain P controls: the section's header
 * Reset (main/panel-reset.js) puts them back. On the palette's own markup with the real sidebar tree; mocks as
 * tests/panel-reset.test.js.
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
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES, ANATOMY_AMOUNT_MAX } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { populateAnatomySelect, syncAnatomyUI } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const amountRow = () => document.querySelector('[data-anatomy-row="amount"]');

describe('Edit Filter > Anatomy', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    initSidebarTabs();
    populateAnatomySelect();
    syncAnatomyUI();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('the select sits in the Edit Filter box, above the filter knobs, with one option per ANATOMY_TYPES row; the Amount row is a slider pair', () => {
    const box = $('filterTweaksPanel');
    const sel = $('anatomy');
    expect(box.contains(sel) && box.contains($('anatomyAmountSlider')) && box.contains($('anatomyAmount'))).toBe(true);
    expect(sel.compareDocumentPosition($('filterTweaksBody')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual(ANATOMY_TYPES.map((t) => [t.id, t.label]));
    expect(sel.value).toBe('none');
    expect(amountRow().contains($('anatomyAmountSlider'))).toBe(true);
    // the Amount spans 0..ANATOMY_AMOUNT_MAX (2) on the slider and on the number field (its - / + stepper keeps to the field's)
    expect([$('anatomyAmountSlider').min, $('anatomyAmountSlider').max, $('anatomyAmount').min, $('anatomyAmount').max]).toEqual(['0', String(ANATOMY_AMOUNT_MAX), '0', String(ANATOMY_AMOUNT_MAX)]);
  });

  it('the Amount row shows only while a body type is picked', () => {
    expect(amountRow().hidden).toBe(true);
    applyParam('anatomy', 'gaunt');
    expect(amountRow().hidden).toBe(false);
    expect($('anatomy').value).toBe('gaunt');
    applyParam('anatomy', 'none');
    expect(amountRow().hidden).toBe(true);
  });

  it('a filter with no knobs keeps the box (the Anatomy rows are for every filter)', () => {
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'), getActiveFilterId: () => 'x', onChange: () => {} });
    const bare = Object.keys(NoiseTweaks).find((k) => NoiseTweaks[k].length === 0);
    const withKnobs = Object.keys(NoiseTweaks).find((k) => NoiseTweaks[k].length > 0);
    renderTweaksPanel(withKnobs);
    expect($('filterTweaksPanel').style.display).toBe('');
    if (bare) {
      renderTweaksPanel(bare);
      expect($('filterTweaksPanel').style.display).toBe('');
      expect($('filterTweaksBody').children.length).toBe(0);
    }
  });

  it("TERRAIN TEXTURE's header Reset covers both keys and hides the Amount row again", async () => {
    expect(panelResetKeys(panel('panel-filter'))).toEqual(expect.arrayContaining(['anatomy', 'anatomyAmount']));
    populateNoiseDropdown($('noiseType'));
    mountPanelResets();
    applyParam('anatomy', 'gaunt');
    applyParam('anatomyAmount', 0.25);
    expect([P.anatomy, P.anatomyAmount, $('anatomyAmount').value]).toEqual(['gaunt', 0.25, '0.25']);
    panel('panel-filter').querySelector(':scope > .panel-header > .panel-reset').click();
    await new Promise((r) => setTimeout(r, 0));
    expect([P.anatomy, P.anatomyAmount]).toEqual([DEFAULT.anatomy, DEFAULT.anatomyAmount]);
    expect($('anatomy').value).toBe('none');
    expect(amountRow().hidden).toBe(true);
  });
});
