/**
 * Edit Filter after a restore (found 2026-12-28, filters-rework's phone shots: a board restored on Mars showed Simplex's two
 * rows, warpFreq + warpStrength). main.js renders the Edit Filter panel ONCE at boot, for the dropdown's first filter and
 * before the session restore, and again only on a user pick; a restore writes P and syncs the dropdown without a change
 * event. So after a session restore (app-init.js initApp), a project load or an undo across a filter pick
 * (snapshot-manager.js applySnapshot) the panel still held the previous filter's rows. Both now re-render it from the
 * restored P.noiseType through the panel's own render (core/noise/tweaks-ui.js renderTweaksPanel), which only READS the
 * saved values: the loaded board's P.filterTweaks is not rewritten.
 *
 * On the palette's own markup, wired as main.js wires it; the engine / mask / editor modules mocked (the
 * tests/boot-restore-one-build.test.js precedent).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({
  rebuild: vi.fn(async () => {}),
  whenRebuildIdle: vi.fn(async () => {}),
  scheduleRebuild: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  refreshAllStampMasks: vi.fn(async () => {}),
  updateStampMasks: vi.fn(async () => true),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/index.js', () => ({
  VectorEditor: class { initEditor() {} open() {} },
}));

import { P, saveLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initApp } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const flush = () => new Promise((r) => setTimeout(r, 0));

const FILTER = 'dunes';
const SLIDERS = NoiseTweaks[FILTER].filter((t) => !t.type); // (its slider rows; a symmetry-free checkbox row is not one)
/** A value of the row that is not its default: a third of the way up its range, on its step. */
const moved = (t) => { const v = +(t.min + Math.round((t.max - t.min) / t.step / 3) * t.step).toFixed(6); return v === t.default ? +(v + t.step).toFixed(6) : v; };
// the board as saved: the first two sliders moved, the others never touched (no key)
const SAVED = Object.fromEntries(SLIDERS.slice(0, 2).map((t) => [t.key, moved(t)]));
/** The panel's rows on screen: [key, the slider's value, the number box's value]. */
const rows = () => [...$('filterTweaksBody').children].filter((n) => n.dataset.tweakType !== 'symmetryFree')
  .map((n) => [n.dataset.tweakKey, n.querySelector('input[type=range]').value, n.querySelector('input[type=number]').value]);
const want = SLIDERS.map((t) => { const v = String(t.key in SAVED ? SAVED[t.key] : t.default); return [t.key, v, v]; });

describe('Edit Filter shows the restored filter\'s rows, at the saved values', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    // main/main.js: the dropdown from the registry, then the Edit Filter panel bound and rendered ONCE for the dropdown's
    // value, and re-rendered on a user pick
    const select = $('noiseType');
    populateNoiseDropdown(select);
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'),
      getActiveFilterId: () => select.value || 'simplex', onChange: () => {}, applyParam: () => {} });
    renderTweaksPanel(select.value || 'simplex');
    select.addEventListener('change', (e) => renderTweaksPanel(e.target.value));
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    Object.assign(AppState, { isInitializing: false });
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('the fixture is real: the filter has at least 3 slider rows, the panel starts on another filter\'s', () => {
    expect(SLIDERS.length).toBeGreaterThanOrEqual(3);
    expect($('noiseType').value).not.toBe(FILTER);
    expect(rows().map((r) => r[0])).toEqual(NoiseTweaks[$('noiseType').value].filter((t) => !t.type).map((t) => t.key));
    for (const t of SLIDERS.slice(0, 2)) expect(SAVED[t.key], t.key).not.toBe(t.default);
  });

  it('a session restore (initApp): the saved filter\'s rows with the saved values; the board\'s tweaks are as saved', async () => {
    // a session saved on the filter, two sliders moved
    P.noiseType = FILTER;
    P.filterTweaks = { [FILTER]: { ...SAVED } };
    saveLastSession();
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    expect(P.noiseType).not.toBe(FILTER);

    initApp(null, () => {});
    for (let i = 0; i < 5; i++) await flush();

    expect(P.noiseType).toBe(FILTER);
    expect($('noiseType').value).toBe(FILTER);
    expect(rows()).toEqual(want);
    // the moved rows are marked as moved, the untouched ones are not
    const mod = Object.fromEntries([...$('filterTweaksBody').children].map((n) => [n.dataset.tweakKey, n.classList.contains('tweak-modified')]));
    for (const t of SLIDERS) expect(mod[t.key], t.key).toBe(t.key in SAVED);
    // the render read the board, it wrote nothing: no default was seeded, no value changed
    expect(P.filterTweaks).toEqual({ [FILTER]: SAVED });
  });

  it('a project load (applySnapshot): the same', async () => {
    const board = { ...JSON.parse(JSON.stringify(saved)), noiseType: FILTER, filterTweaks: { [FILTER]: { ...SAVED } } };
    await applySnapshot({ P: board }, null, { source: 'load' });
    expect($('noiseType').value).toBe(FILTER);
    expect(rows()).toEqual(want);
    expect(P.filterTweaks).toEqual({ [FILTER]: SAVED });
  });
});
