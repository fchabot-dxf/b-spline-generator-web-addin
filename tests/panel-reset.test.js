/**
 * Fred 2026-12-23 ("We can add a reset per panel, and add it in the panel header"): main/panel-reset.js -- each main-sidebar
 * section with settings gets a Reset in its header, beside its pin; a tap puts THAT section's P keys back to DEFAULT as ONE
 * undo step, never folds the section, and on TERRAIN TEXTURE also runs the Edit Filter's own "Reset all" (the active filter's
 * tweaks). On the palette's own markup with the real sidebar tree (main/sidebar-tabs.js); applySnapshot's heavy siblings
 * mocked exactly as tests/texture-relief-undo.test.js does; state.js, history.js, ui-utils.js, param-manager.js stay real.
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

import { mountPanelResets, panelResetKeys, panelResetTitle, PANEL_RESET_HOOKS } from '../bspline-frame-builder/b-spline-gen/html/main/panel-reset.js';
import { initSidebarTabs, sectionKey, SIDEBAR_TABS, branchSections } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { P, DEFAULT, updateP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { startHistoryAt, takeSnapshot, unifiedUndo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { normalizeFrameRecord, FRAME_DEFS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { setSectionReadOnly } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');

const $ = (id) => document.getElementById(id);
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const resetOf = (key) => panel(key).querySelector(':scope > .panel-header > .panel-reset');
const tap = async (key) => { resetOf(key).click(); await new Promise((r) => setTimeout(r, 0)); };

describe('a reset per sidebar panel, in its header', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb()); // a loading stage's paint step runs at once (the stage is still entered first)
    initSidebarTabs();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('(a) every section with settings gets one header Reset, just before its pin; one with none (or no header) gets none', () => {
    mountPanelResets();
    const withReset = [...document.querySelectorAll('.cad-sidebar .panel-reset')].map((b) => b.dataset.section);
    // every declared section, in the declared order, that has a P-keyed control (the STL panel's own checkbox is rendered at run
    // time by main/stl-panel.js, so the static page has none: covered by the browser matrix)
    expect(withReset.sort()).toEqual(['panel-anatomy', 'panel-plant', 'panel-band', 'panel-export', 'panel-filter', 'panel-frame', 'panel-resolution', 'panel-sculpt-bot', 'panel-sculpt-top',
      'panel-skeleton', 'panel-stock', 'panel-view'].sort());
    for (const t of SIDEBAR_TABS) for (const key of branchSections(t)) {
      const p = panel(key);
      expect(!!resetOf(key), key).toBe(!!p.querySelector(':scope > .panel-header') && (panelResetKeys(p).length > 0 || key in PANEL_RESET_HOOKS));
    }
    expect(panel('panel-layers').querySelector('.panel-reset')).toBeNull(); // the Features stack: no header, never reset
    // the wood frame's settings live in P.frame (frame-record.js), not P keys: its reset is the declared hook
    expect(panelResetKeys(panel('panel-frame'))).toEqual([]);
    expect(resetOf('panel-frame').title).toBe('Reset Wood Frame to defaults'); // not its live summary (#frameSummary)
    const b = resetOf('panel-stock');
    expect(b.nextElementSibling.classList.contains('panel-pin')).toBe(true);
    expect(b.getAttribute('aria-label')).toBe(panelResetTitle('Stock Dimensions'));
    expect(b.title).toBe('Reset Stock Dimensions to defaults');
    expect(b.querySelector('svg.lucide-rotate-ccw')).not.toBeNull();
    expect(resetOf('panel-filter').title).toBe('Reset Terrain Texture to defaults');
    // the keys come from the section's own controls
    // (boardResizeMode: the size control's "When the size changes" choice, main/board-scale.js -- a Reset puts the default, Scale to fit, back)
    expect(panelResetKeys(panel('panel-stock'))).toEqual(['widthIn', 'heightIn', 'boardResizeMode', 'carveZ', 'clipToStockTop']);
    expect(panelResetKeys(panel('panel-band'))).toEqual(expect.arrayContaining(['bandEnabled', 'bandAppliesTo', 'bandHeightIn', 'bandWidthIn']));
    expect(panelResetKeys(panel('panel-filter'))).toEqual(expect.arrayContaining(['noiseType', 'textureRelief', 'scale', 'isolateSkeleton']));
    mountPanelResets(); // idempotent
    expect(document.querySelectorAll('.panel-stock .panel-reset').length).toBe(1);
  });

  it('(b) a tap puts that section\'s changed keys back to DEFAULT (P and the fields); another section\'s change stays', async () => {
    mountPanelResets();
    applyParam('widthIn', 12);
    applyParam('carveZ', 2.25);
    applyParam('macroScale', 1.3); // TERRAIN SHAPE
    expect([P.widthIn, P.carveZ, $('widthIn').value]).toEqual([12, 2.25, '12']);
    await tap('panel-stock');
    expect(P.widthIn).toBe(DEFAULT.widthIn);
    expect(P.carveZ).toBe(DEFAULT.carveZ);
    expect($('widthIn').value).toBe(String(DEFAULT.widthIn));
    expect($('carveZSlider').value).toBe(String(DEFAULT.carveZ));
    expect(P.macroScale).toBe(1.3);
  });

  it('(b) the Flatten band: its Applies-to buttons and its unset Flat height come back (null, not NaN)', async () => {
    mountPanelResets();
    applyParam('bandEnabled', true);
    applyParam('bandAppliesTo', 'frame');
    applyParam('bandHeightIn', 0.8);
    await tap('panel-band');
    expect(P.bandEnabled).toBe(false);
    expect(P.bandAppliesTo).toBe(DEFAULT.bandAppliesTo);
    expect(P.bandHeightIn).toBeNull();
    expect(document.querySelector(`#bandAppliesToGroup > button[data-value="${DEFAULT.bandAppliesTo}"]`).getAttribute('aria-pressed')).toBe('true');
  });

  it('(c) the reset is ONE undo step: one Undo brings every reset value back', async () => {
    mountPanelResets();
    startHistoryAt('Loaded project');
    applyParam('heightIn', 11); takeSnapshot('heightIn');
    applyParam('clipToStockTop', true); takeSnapshot('clipToStockTop');
    const before = globalHistoryLog.length;
    await tap('panel-stock');
    await new Promise((r) => setTimeout(r, 500)); // past the undo coalesce window: no stray step from the writes' own events
    expect([P.heightIn, P.clipToStockTop]).toEqual([DEFAULT.heightIn, DEFAULT.clipToStockTop]);
    expect(globalHistoryLog.length).toBe(before + 1);
    expect(globalHistoryLog.at(-1).label).toBe('Reset Stock Dimensions');
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect([P.heightIn, P.clipToStockTop]).toEqual([11, true]);
    expect($('heightIn').value).toBe('11');
    expect($('clipToStockTop').checked).toBe(true);
  });

  it('(d) TERRAIN TEXTURE: the header reset also clears the active filter\'s tweaks (the Edit Filter\'s own Reset all) and re-lists the default filter\'s rows', async () => {
    const select = $('noiseType');
    populateNoiseDropdown(select);
    const id = Object.keys(NoiseTweaks).find((k) => k !== DEFAULT.noiseType && NoiseTweaks[k].length > 0);
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'), getActiveFilterId: () => select.value, onChange: () => {} });
    select.addEventListener('change', (e) => renderTweaksPanel(e.target.value)); // main.js's own wiring
    mountPanelResets();
    applyParam('noiseType', id);
    renderTweaksPanel(id);
    P.filterTweaks = { [id]: { [NoiseTweaks[id][0].key]: 0.123 } };
    applyParam('textureRelief', 'carved');
    applyParam('scale', 9);
    expect(document.querySelector('#textureReliefGroup > button[data-value="carved"]').getAttribute('aria-pressed')).toBe('true');
    await tap('panel-filter');
    expect(P.filterTweaks[id]).toBeUndefined();
    expect(P.noiseType).toBe(DEFAULT.noiseType);
    expect(select.value).toBe(DEFAULT.noiseType);
    expect(P.textureRelief).toBe(DEFAULT.textureRelief);
    expect(P.scale).toBe(DEFAULT.scale);
    expect(document.querySelector('#textureReliefGroup > button[data-value="raised"]').getAttribute('aria-pressed')).toBe('true');
    const rows = [...$('filterTweaksBody').querySelectorAll('[data-tweak-key]')].map((r) => r.dataset.tweakKey);
    expect(rows).toEqual(NoiseTweaks[DEFAULT.noiseType].map((t) => t.key));
  });

  it('(e) the tap never folds / unfolds its section', async () => {
    mountPanelResets();
    const header = panel('panel-skeleton').querySelector(':scope > .panel-header');
    const folded = header.classList.contains('collapsed');
    const onHeader = vi.fn();
    header.addEventListener('click', onHeader);
    applyParam('peakShape', 3);
    await tap('panel-skeleton');
    expect(P.peakShape).toBe(DEFAULT.peakShape);
    expect(onHeader).not.toHaveBeenCalled();
    expect(window.togglePanel).not.toHaveBeenCalled();
    expect(header.classList.contains('collapsed')).toBe(folded);
  });

  const undoOnce = async () => {
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
  };

  it('(f) Wood frame: the template stays, its params / wood / bottom back to a fresh pick of it; one Undo restores; no frame stays none', async () => {
    mountPanelResets();
    const woods = FRAME_DEFS.appearance.options;
    const otherWood = woods.find((w) => w !== FRAME_DEFS.appearance.default);
    const fresh = normalizeFrameRecord({ templateId: 'template_1' }); // Hourglass, as a fresh pick / a fresh start makes it
    P.frame = normalizeFrameRecord({ ...fresh, params: { frame_thickness: 1.75 }, appearance: otherWood, frameBottomZ: -2, bars: false });
    expect(P.frame.params.frame_thickness).toBe(1.75);
    startHistoryAt('Loaded project');
    const before = globalHistoryLog.length;
    await tap('panel-frame');
    expect(P.frame).toEqual(fresh);
    expect(P.frame.templateId).toBe('template_1');
    expect(globalHistoryLog.length).toBe(before + 1);
    expect(globalHistoryLog.at(-1).label).toBe('Reset Wood Frame');
    await undoOnce();
    expect(P.frame.templateId).toBe('template_1');
    expect(P.frame.params.frame_thickness).toBe(1.75);
    expect(P.frame.appearance).toBe(otherWood);
    expect(P.frame.frameBottomZ).toBe(-2);
    expect(P.frame.bars).toBe(false);
    // a Rectangle board (no frame): never given one, never changed
    P.frame = null;
    await tap('panel-frame');
    expect(P.frame).toBeNull();
  });

  it('(g) the job timeline lock: a locked section\'s Reset is disabled and does nothing; unlocked, it works', async () => {
    mountPanelResets();
    const btn = resetOf('panel-stock');
    expect(btn.dataset.jobLock).toBe('stock'); // its section body's lock id: the one setSectionReadOnly path
    applyParam('widthIn', 12);
    setSectionReadOnly('stock', true);
    expect(btn.disabled).toBe(true);
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(P.widthIn).toBe(12);
    setSectionReadOnly('stock', false);
    expect(btn.disabled).toBe(false);
    await tap('panel-stock');
    expect(P.widthIn).toBe(DEFAULT.widthIn);
    expect(resetOf('panel-view').dataset.jobLock).toBeUndefined(); // a section with no lock scope: never locked
  });

  it('nothing resets without a tap: mounting changes no value', () => {
    applyParam('widthIn', 12);
    applyParam('bandAppliesTo', 'frame');
    mountPanelResets();
    expect([P.widthIn, P.bandAppliesTo]).toEqual([12, 'frame']);
  });
});

describe('the writes a reset needs (core/state.js updateP, main/param-manager.js applyParam)', () => {
  const saved = JSON.parse(JSON.stringify(P));
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, JSON.parse(JSON.stringify(saved))); document.body.innerHTML = ''; });

  it('a param whose default is unset (null) can be put back to unset -- the Sculpt layer too, not the truthy string null (owner 2026-12-26: Sculpt never turned off)', () => {
    updateP('bandHeightIn', 0.5);
    updateP('bandHeightIn', null);
    expect(P.bandHeightIn).toBeNull();
    updateP('activeSculptLayer', 'top');
    updateP('activeSculptLayer', null);
    expect(P.activeSculptLayer).toBeNull();
    updateP('sculptTopMode', 7); // a string param with a value keeps its coercion
    expect(P.sculptTopMode).toBe('7');
  });

  it('a Relief write by code marks its button (the Shape / Texture panels follow applyParam)', () => {
    document.body.innerHTML = BODY;
    applyParam('textureRelief', 'carved');
    expect(document.querySelector('#textureReliefGroup > button[data-value="carved"]').getAttribute('aria-pressed')).toBe('true');
    applyParam('textureRelief', 'raised');
    expect(document.querySelector('#textureReliefGroup > button[data-value="raised"]').getAttribute('aria-pressed')).toBe('true');
  });
});
