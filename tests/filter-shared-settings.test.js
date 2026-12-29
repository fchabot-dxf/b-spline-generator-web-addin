/**
 * Fred 2026-12-26 ("each filter dictates its slider settings", option "A but with a reset filter"): TERRAIN TEXTURE's five
 * SHARED sliders (Texture Strength, Relief, Fine Scale, Detail Coverage, Empty Zone Detail) follow the filter.
 *   - DECLARE: a filter module may export `shared` (its best values for those keys), read through ONE mechanism in
 *     core/noise/index.js (NoiseShared / filterSharedBest); a key it does not declare reads core/state.js DEFAULT.
 *   - REMEMBER: a user pick of another filter stores the five under the filter left (P.filterShared, saved with the
 *     board), then applies the new filter's remembered values; a filter not visited yet in this board keeps the user's
 *     values (Fred: "use my own value within a file, reset to default in a new file") -- ONE undo step, one rebuild,
 *     whichever control picked it (the Edit Filter select, the ESP panel's writeControl).
 *   - NEW PROJECT: the five start on the filter's declared best and the memory is empty.
 *   - RESET: the Edit Filter's Reset all also puts the five back to the filter's declared best and forgets its entry.
 *   - SAVED BOARDS: a load / undo never runs the switch; a board saved without P.filterShared loads bit for bit.
 * On the palette's own markup; applySnapshot's heavy siblings mocked as tests/panel-reset.test.js does; state.js,
 * history.js, ui-utils.js, param-manager.js, tweaks-ui.js, core/noise/index.js stay real. The `stone` filter gets a
 * STUB declaration here only (no real filter declares one yet).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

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
// the STUB declaration: stone's best Fine Scale, Texture Strength and Relief (Detail Coverage / Empty Zone Detail undeclared)
const STUB = { scale: 5.5, textureStrength: 2, textureRelief: 'carved' };
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/noise/stone.js', async (importOriginal) => ({ ...(await importOriginal()), shared: { scale: 5.5, textureStrength: 2, textureRelief: 'carved' } }));

import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { writeControl } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { P, DEFAULT, loadLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { startHistoryAt, takeSnapshot, unifiedUndo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import * as noise from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { scheduleRebuild } from '../bspline-frame-builder/b-spline-gen/html/core/engine.js';
import { refreshAllStampMasks } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');

const FIVE = ['textureStrength', 'textureRelief', 'scale', 'detailDensity', 'detailStrength'];
const five = (p = P) => Object.fromEntries(FIVE.map((k) => [k, p[k]]));
const DEF5 = five(DEFAULT);
const USER = { textureStrength: 3.25, textureRelief: 'carved', scale: 6.1, detailDensity: 0.6, detailStrength: 0.4 };
const $ = (id) => document.getElementById(id);
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** A hand picking a filter in the Edit Filter select (the 'change' bindControls' bind() commits on). */
const pick = (id) => { const s = $('noiseType'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); };
const setUser = (vals) => { for (const [k, v] of Object.entries(vals)) applyParam(k, v); };
const reliefPressed = () => document.querySelector('#textureReliefGroup > button[aria-pressed="true"]')?.dataset.value;
/** The sliders on screen: each number field and its range (the Relief: its pressed button). */
const onScreen = () => ({
  textureStrength: [$('textureStrength').value, $('textureStrengthSlider').value],
  scale: [$('scale').value, $('scaleSlider').value],
  detailDensity: [$('detailDensity').value, $('detailDensitySlider').value],
  detailStrength: [$('detailStrength').value, $('detailStrengthSlider').value],
});
const shown = (v) => ({
  textureStrength: [String(v.textureStrength), String(v.textureStrength)],
  scale: [String(v.scale), String(v.scale)],
  detailDensity: [String(v.detailDensity), String(v.detailDensity)],
  detailStrength: [String(v.detailStrength), String(v.detailStrength)],
});
const undoOnce = async () => {
  let pending = null;
  unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
  await pending;
};

describe('each filter dictates its shared sliders (option A + reset)', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(async () => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    Object.assign(AppState, { isInitializing: false, lastNx: 10, lastNz: 10 });
    const select = $('noiseType');
    noise.populateNoiseDropdown(select, P.noiseType);
    // main/ui-bindings.js bindControls' own wiring of the select and the Relief buttons' key, main.js's tweaks panel
    bind('noiseType', 'select', (v) => applyParam('noiseType', v));
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'),
      getActiveFilterId: () => select.value, onChange: () => {}, applyParam: (k, v) => applyParam(k, v, { rebuild: false }) });
    select.addEventListener('change', (e) => renderTweaksPanel(e.target.value));
    await settle(450); // a previous test's coalesced undo step has fired
    vi.mocked(scheduleRebuild).mockClear();
    vi.mocked(refreshAllStampMasks).mockClear();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('DECLARE: NoiseShared reads each filter module\'s `shared`; filterSharedBest fills every undeclared key from DEFAULT', () => {
    expect(noise.FILTER_SHARED_KEYS).toEqual(FIVE);
    expect(noise.NoiseShared.stone).toEqual(STUB);
    expect(noise.filterSharedBest('stone', DEFAULT)).toEqual({ ...DEF5, ...STUB });
    // a filter that declares none: its best is DEFAULT's five (Honeycomb Rock declares its own, Fred 2026-12-28:
    // tests/noise-new-filters.test.js)
    for (const { id } of noise.NoiseList) if (id !== 'stone' && id !== 'honeycombRock') expect(noise.filterSharedBest(id, DEFAULT), id).toEqual(DEF5);
    expect(DEFAULT.filterShared).toEqual({});
  });

  it('A -> B -> A: B (not visited yet) keeps the user\'s values, A gets its own back (P, the fields, the sliders, the Relief button)', () => {
    expect(P.noiseType).toBe('simplex');
    setUser(USER);
    pick('eroded');
    expect(P.noiseType).toBe('eroded');
    expect(five()).toEqual(USER);
    expect(onScreen()).toEqual(shown(USER));
    expect(reliefPressed()).toBe('carved');
    expect(P.filterShared).toEqual({ simplex: USER });
    setUser({ scale: 8, textureRelief: 'raised' }); // B's own values
    pick('simplex');
    expect(five()).toEqual(USER);
    expect(onScreen()).toEqual(shown(USER));
    expect(reliefPressed()).toBe('carved');
    pick('eroded');
    expect(five()).toEqual({ ...USER, scale: 8, textureRelief: 'raised' });
    expect(reliefPressed()).toBe('raised');
  });

  it('first visit to a filter that declares values: still the user\'s own values within the board (the declared best is for Reset / New project)', () => {
    setUser(USER);
    pick('stone');
    expect(five()).toEqual(USER);
    expect(reliefPressed()).toBe('carved');
    expect(onScreen()).toEqual(shown(USER));
  });

  it('the pick is ONE rebuild (no extra per slider, no mask refresh)', () => {
    setUser(USER);
    pick('eroded');
    applyParam('scale', 8);
    pick('simplex');
    vi.mocked(scheduleRebuild).mockClear();
    pick('eroded');
    expect(five()).toEqual({ ...USER, scale: 8 }); // the five did change with it
    expect(scheduleRebuild).toHaveBeenCalledTimes(1);
    expect(refreshAllStampMasks).not.toHaveBeenCalled();
  });

  it('the pick is ONE undo step: one Undo puts the filter, the five and the memory back', async () => {
    setUser(USER);
    pick('eroded');
    applyParam('scale', 8);
    pick('simplex');
    await settle(450);
    startHistoryAt('Loaded project');
    const before = globalHistoryLog.length;
    const memBefore = JSON.parse(JSON.stringify(P.filterShared));
    pick('eroded');
    await settle(450); // past the undo coalesce window
    expect(globalHistoryLog.length).toBe(before + 1);
    expect(five()).toEqual({ ...USER, scale: 8 });
    await undoOnce();
    expect(P.noiseType).toBe('simplex');
    expect($('noiseType').value).toBe('simplex');
    expect(five()).toEqual(USER);
    expect(onScreen()).toEqual(shown(USER));
    expect(P.filterShared).toEqual(memBefore);
  });

  it('the ESP panel\'s pick (writeControl on the same select) goes through the same switch', async () => {
    setUser(USER);
    startHistoryAt('Loaded project');
    const before = globalHistoryLog.length;
    expect(writeControl('noiseType', 'stone', { final: true })).toBe(true);
    expect(P.noiseType).toBe('stone');
    expect(P.filterShared).toEqual({ simplex: USER });
    expect(five()).toEqual(USER);
    await settle(450);
    expect(globalHistoryLog.length).toBe(before + 1);
    applyParam('scale', 9);
    writeControl('noiseType', 'simplex', { final: true });
    expect(five()).toEqual(USER);
    writeControl('noiseType', 'stone', { final: true });
    expect(five()).toEqual({ ...USER, scale: 9 });
  });

  it('RESET: the Edit Filter\'s Reset all puts the five on the filter\'s declared best and forgets its entry, in ONE undo step', async () => {
    pick('stone');
    setUser({ scale: 9, detailDensity: 0.3, textureRelief: 'raised' });
    pick('simplex');
    pick('stone'); // remembered
    expect(five()).toEqual({ ...DEF5, scale: 9, detailDensity: 0.3, textureRelief: 'raised' });
    expect(P.filterShared.stone).toBeDefined();
    const btn = $('filterTweaksReset');
    expect(btn.title).toMatch(/shared/i);
    expect(btn.textContent.trim()).toBe('Reset all'); // nothing new on screen but the title
    await settle(450);
    startHistoryAt('Before reset');
    const before = globalHistoryLog.length;
    btn.click();
    expect(five()).toEqual({ ...DEF5, ...STUB });
    expect(onScreen()).toEqual(shown({ ...DEF5, ...STUB }));
    expect(reliefPressed()).toBe('carved');
    expect(P.filterShared.stone).toBeUndefined();
    expect(P.filterShared.simplex).toBeDefined(); // another filter's memory stays
    await settle(450);
    expect(globalHistoryLog.length).toBe(before + 1);
    await undoOnce();
    expect(five()).toEqual({ ...DEF5, scale: 9, detailDensity: 0.3, textureRelief: 'raised' });
    expect(P.filterShared.stone).toBeDefined();
  });

  it('NEW PROJECT: the five start on the filter\'s declared best and the memory is empty (Fred: "reset to default in a new file")', async () => {
    const { newProject } = await import('../bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js');
    const { markClean } = await import('../bspline-frame-builder/b-spline-gen/html/core/dirty.js');
    setUser(USER);
    pick('eroded');
    setUser({ scale: 8 });
    expect(Object.keys(P.filterShared)).toEqual(['simplex']);
    markClean(); // no unsaved-changes question (tests/send-targets.test.js does the same)
    expect(await newProject()).toBe(true);
    expect(P.noiseType).toBe('eroded'); // the board settings stay; only the five and the memory start over
    expect(five()).toEqual(DEF5);
    expect(P.filterShared).toEqual({});
    pick('stone');
    markClean();
    expect(await newProject()).toBe(true);
    expect(five()).toEqual({ ...DEF5, ...STUB });
  });

  it('a pick of the filter already on changes nothing', () => {
    setUser(USER);
    pick('simplex');
    expect(five()).toEqual(USER);
    expect(P.filterShared).toEqual({});
  });
});

describe('SAVED BOARDS: a board saved without P.filterShared loads bit for bit; a load never runs the switch', () => {
  const saved = JSON.parse(JSON.stringify(P));
  const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
  // an old board's shape: every key it had then, no filterShared; tuned shared sliders on a filter other than the session's
  const oldBoard = () => {
    const p = JSON.parse(JSON.stringify({ ...DEFAULT, noiseType: 'eroded', seed: 4321, ...USER, filterTweaks: {} }));
    delete p.filterShared;
    return p;
  };
  // MEASURED on the code before this change (branch filter-shared-settings at 549b118b), the old board's heights
  const PIN = 'b5d864c5e2f0c292';
  let generateHeightmap;
  beforeEach(async () => {
    ({ generateHeightmap } = await vi.importActual('../bspline-frame-builder/b-spline-gen/html/core/terrain.js'));
    localStorage.clear();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    Object.assign(AppState, { isInitializing: false, lastNx: 10, lastNz: 10 });
    noise.populateNoiseDropdown($('noiseType'), 'simplex');
    bind('noiseType', 'select', (v) => applyParam('noiseType', v));
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });
  const heights = (p) => sha(generateHeightmap({ ...p, widthIn: 7, heightIn: 10, nx: 70, nz: 100, terrainFit: 'legacy' }).heights);

  it('the old board\'s heights are pinned', () => {
    expect(heights(oldBoard())).toBe(PIN);
  });

  it('a project load (applySnapshot load): the five as saved, no memory written, the same heights', async () => {
    P.noiseType = 'simplex'; // the session's filter differs from the board's
    await applySnapshot({ P: oldBoard() }, null, { source: 'load' });
    expect(P.noiseType).toBe('eroded');
    expect(five()).toEqual(USER);
    expect(P.filterShared).toEqual({});
    expect(heights(P)).toBe(PIN);
  });

  it('a session restore (loadLastSession): the five as saved, no memory written, the same heights', () => {
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: oldBoard() }));
    expect(loadLastSession()).toBe(true);
    expect(five()).toEqual(USER);
    expect(P.filterShared).toEqual({});
    expect(heights(P)).toBe(PIN);
  });

  it('a saved memory comes back with the board, is not applied on load, and serves the next user pick', async () => {
    const mem = { simplex: { ...DEF5, scale: 2.2 } };
    await applySnapshot({ P: { ...oldBoard(), filterShared: mem } }, null, { source: 'load' });
    expect(five()).toEqual(USER);
    expect(P.filterShared).toEqual(mem);
    pick('simplex');
    expect(five()).toEqual(mem.simplex);
    expect(P.filterShared.eroded).toEqual(USER);
  });
});
