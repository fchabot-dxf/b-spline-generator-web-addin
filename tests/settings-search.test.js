/**
 * SETTINGS SEARCH (Fred 2027-01-01, after option A; main/settings-search.js): one box under the category tabs. On the palette's
 * own page (its body, the brick panel built, the sidebar tree, the Features stack, the Easy view), a board with a Wall and a
 * Brick frame:
 *   - the index is complete: every row the declared tables name (main/easy-mode.js EASY_TIER's elements on the page, every
 *     main/brick-tab-sections.js BRICK_TAB_SECTIONS row) is found by typing its own label;
 *   - aliases are declared once and name real elements; "orn" ranks the Ornaments first, "mortar" finds the Grout rows;
 *   - a jump lands on the right row (its tab, its card and layer, flashed), switches Easy -> Full only for a Full-only row, and
 *     a second jump inside the card on screen keeps the card's nodes (no rebuild);
 *   - a row this board lacks (Brick frame rows with no Brick frame) is listed with the reason and is not a jump.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));

import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { EASY_TIER, CONTROL_SELECTOR, panelControls, setUiTier, getUiTier, _resetEasyModeForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { initEasyView, easyViewState, _resetEasyViewForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BACK_FLAT_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/back-flat-ui.js';
import { SEED_NOT_READ } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';
import { initLayerStack, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import {
  SEARCH_ALIASES, SEARCH_SUGGESTIONS, searchIndex, searchSettings, jumpToRow, initSettingsSearch, _resetSettingsSearchForTests,
  hiddenWhy, SEARCH_HIDDEN_WHY,
} from '../bspline-frame-builder/b-spline-gen/html/main/settings-search.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const WALL = { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' };
const FRAME = { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' };

let savedBricks;
function boot(layers = [WALL, FRAME]) {
  localStorage.clear();
  _resetEasyModeForTests(); _resetEasyViewForTests(); _resetSettingsSearchForTests(); _resetLayerStackForTests();
  document.body.innerHTML = BODY;
  window.togglePanel = (h) => { h.classList.toggle('collapsed'); h.nextElementSibling?.classList.toggle('hidden'); };
  window.svgEditor = { _layers: layers.map((l) => ({ ...l })), _activeLayer: null, _sketchLayer: null, setMode: () => {}, pushState: vi.fn(), _notifyChange: vi.fn() };
  savedBricks = P.brickSettings;
  P.brickSettings = { ...(savedBricks || {}), frameBandPreset: 'plain_soldier_1' };
  initBrickPanel();
  attachNumberSteppers(document); // every number box's - / + (the app adds them at boot)
  initSidebarTabs();
  initLayerStack();
  setUiTier('easy');
  initEasyView();
  initSettingsSearch();
}
// one boot per describe (each boot adds the app's document listeners again: the app boots once)
const teardown = () => { P.brickSettings = savedBricks; window.svgEditor = null; _resetLayerStackForTests(); localStorage.clear(); };

/** The words a row shows for itself: its own label (for= it, around it, or the heading inside it / before it). */
function shownLabel(el) {
  const lab = document.querySelector(`label[for="${el.id}"]`) || el.closest('label') || el.querySelector('label, .cad-label, .brick-row-head');
  const prev = el.previousElementSibling;
  // the label's own words: not the buttons inside it (a stepper's - / +, a choice group's Top / Center / Bottom)
  const own = (l) => { const c = l.cloneNode(true); c.querySelectorAll('button, select, textarea').forEach((k) => k.remove()); return c.textContent.trim() ? c.textContent : l.textContent; };
  const t = (lab && own(lab)) || (prev && prev.matches('label, .cad-label') && own(prev)) || '';
  return t.replace(/\s+/g, ' ').trim();
}
/** The element is a setting or holds one (easy-mode.js's own count: a fold's head buttons are not settings). */
const holdsSetting = (el) => el.matches(CONTROL_SELECTOR) || panelControls(el).length > 0;
/** An entry lands on `el`: its target is `el`, inside it, or holds it. */
const landsOn = (e, el) => { const t = e.id && $(e.id); return !!t && (t === el || el.contains(t) || t.contains(el)); };

describe('the index: built from the declared tables, every row found by its own label', () => {
  beforeAll(() => boot());
  afterAll(teardown);

  it('every BRICK_TAB_SECTIONS row and every EASY_TIER element on the page is found by typing its label', () => {
    const index = searchIndex(document);
    const missed = [], checked = [];
    const ids = new Set([...Object.values(BRICK_TAB_SECTIONS).flatMap((d) => d.sections.flatMap((s) => s.rows)), ...Object.keys(EASY_TIER)]);
    for (const id of ids) {
      const el = $(id);
      if (!el || !holdsSetting(el)) continue; // (a reason line, a fold with nothing in it yet: not a setting)
      const label = shownLabel(el);
      if (!label) continue;
      checked.push(id);
      if (!searchSettings(label, index, 60).some((e) => landsOn(e, el))) missed.push(`${id} ("${label}")`);
    }
    expect(missed).toEqual([]);
    expect(checked.length).toBeGreaterThanOrEqual(55); // (the rows with a label of their own)
    // and every row of both tables holding a control has an entry landing on it, label or not
    const none = [...ids].filter((id) => { const el = $(id); return el && holdsSetting(el) && !index.some((e) => landsOn(e, el)); });
    expect(none).toEqual([]);
    // a label is its own words, never its stepper's: measured in the browser, the Lattice rows read "Spacing (in) \u2212+"
    const stepperTail = index.filter((e) => [e.title, e.label, e.rowLabel].some((t) => /[\u2212+-]\s*$/.test(t || ''))).map((e) => e.title);
    expect(stepperTail).toEqual([]);
  });

  it('each entry names where it lives: tab > panel, or Features > Bricks > its layer for a brick row', () => {
    const index = searchIndex(document);
    const width = index.find((e) => e.id === 'widthIn');
    expect(width.where).toEqual(['Board', 'Stock Dimensions']);
    const fan = index.find((e) => e.id && $(e.id) && $('brickFrameFanCentreRow').contains($(e.id)));
    expect(fan.where).toEqual(['Features', 'Bricks', 'Brick frame']);
    expect(fan.brickTab).toBe('frame');
    expect(fan.tier).toBe('full');
  });

  it('a hidden row gives the reason declared for what hides it, not the generic words', () => {
    const index = searchIndex(document);
    // the frame's inset window is off: the Window surround rows (the brick panel's own hint: turn it on in the Wood frame panel)
    expect($('brickSurroundRows').style.display).toBe('none');
    const surround = index.filter((e) => e.id && $('brickSurroundRows').contains($(e.id)));
    expect(surround.length).toBeGreaterThan(0);
    for (const e of surround) expect(e.need).toBe('Turn on the inset window in Board \u203a Wood frame');
    // the panels' own tables: a back-flat row's why (BACK_FLAT_ROWS), the Seed row's (BRICK_CONTROL_REQUIRES)
    const rim = document.querySelector('[data-back-flat-row="rimWidth"]');
    expect(hiddenWhy(rim)).toBe(BACK_FLAT_ROWS.find((r) => r.row === 'rimWidth').why);
    expect(hiddenWhy($('brickSeedRow'))).toBe(SEED_NOT_READ);
    expect(hiddenWhy($('decalOptions'))).toBe('Turn on \u201cFusion colour decal\u201d first');
    // nothing declared: the generic words
    const bare = document.createElement('div'); bare.id = 'searchNothingDeclared';
    expect(hiddenWhy(bare)).toBe(SEARCH_HIDDEN_WHY);
    // the Wood frame template's <select> sits hidden behind its picker: the picker is the entry, never a greyed twin
    expect(index.filter((e) => e.id === 'frameTemplate' && e.need)).toEqual([]);
  });
  it('every entry is named by words: a stepper\'s \u2212 / + is never a result of its own', () => {
    // measured in the browser: "grout" listed a "\u2212" result (the Joint depth stepper), "Features > Bricks > Grout"
    const unnamed = searchIndex(document).filter((e) => !/[\p{L}\p{N}]/u.test(e.title)).map((e) => `${e.id}: ${e.title}`);
    expect(unnamed).toEqual([]);
  });

  it('aliases live in one table and name real elements; "mortar" finds the Grout rows, "orn" ranks the Ornaments first', () => {
    for (const id of Object.keys(SEARCH_ALIASES)) expect($(id), id).not.toBeNull();
    const index = searchIndex(document);
    const mortar = searchSettings('mortar', index);
    expect(mortar.some((e) => landsOn(e, $('brickGroutWidthRow')))).toBe(true);
    expect(mortar.some((e) => landsOn(e, $('brickGroutDepthRow')))).toBe(true);
    const orn = searchSettings('orn', index);
    expect(orn.length).toBeGreaterThan(0);
    expect(landsOn(orn[0], $('brickFrameOrnamentsRow'))).toBe(true);
    expect(searchSettings('orn', index).some((e) => /corner/i.test(e.title))).toBe(false); // a word's start: "orn" is not Corners
  });

  it('the "Your settings" hook is declared (empty until the usage log): the box shows no chips', () => {
    expect(SEARCH_SUGGESTIONS).toEqual([]);
    $('settingsSearchInput').dispatchEvent(new Event('focus'));
    expect($('settingsSearchChips').hidden).toBe(true);
  });

  it('the box sits under the category tabs; typing lists the results, each with its place', () => {
    const box = $('settingsSearch');
    expect(box.previousElementSibling && box.previousElementSibling.id).toBe('easyTabs');
    const input = $('settingsSearchInput');
    input.dispatchEvent(new Event('focus'));
    input.value = 'grout width';
    input.dispatchEvent(new Event('input'));
    const first = $('settingsSearchResults').querySelector('.settings-search-result');
    expect($('settingsSearchResults').hidden).toBe(false);
    expect(first.querySelector('.settings-search-title').textContent).toMatch(/^Grout width/);
    expect(first.querySelector('.settings-search-where').textContent).toBe('Features \u203a Bricks \u203a Grout');
  });
});

describe('jumpToRow: the right row, its tab, card and layer; Easy -> Full only for a Full-only row', () => {
  beforeAll(() => boot());
  afterAll(teardown);

  it('an Easy row stays in Easy: Output > Resolution opens, the tier is not switched', async () => {
    expect(getUiTier()).toBe('easy');
    const r = await jumpToRow('spacing');
    expect(r.ok).toBe(true);
    expect(getUiTier()).toBe('easy');
    expect(easyViewState()).toEqual({ tab: 'output', open: 'panel-resolution' });
  });

  it('a Full-only Brick frame row from Easy: Full, the Features tab, the frame\'s card, the row flashed', async () => {
    expect(getUiTier()).toBe('easy');
    const e = searchSettings('fan centre', searchIndex(document))[0];
    expect(landsOn(e, $('brickFrameFanCentreRow'))).toBe(true);
    const r = await jumpToRow(e.id, { brickTab: e.brickTab });
    expect(r.ok).toBe(true);
    expect(getUiTier()).toBe('full');
    expect(easyViewState().tab).toBe('layers');
    const row = $('brickFrameFanCentreRow');
    expect(row.closest('#layerStackCard')).not.toBeNull();
    expect(row.closest('.brick-sec').dataset.brickTab).toBe('frame');
    expect(r.el === row || row.contains(r.el) || r.el.contains(row)).toBe(true);
    expect(r.el.hasAttribute('data-search-flash')).toBe(true);
  });

  it('a second jump inside the card on screen keeps the card (no rebuild): same nodes', async () => {
    const card = $('layerStackCard').firstElementChild;
    expect($('brickFrameFanCentreRow').closest('#layerStackCard')).not.toBeNull();
    const r = await jumpToRow('brickFrameOrnamentsRow', { brickTab: 'frame' });
    expect(r.ok).toBe(true);
    expect($('layerStackCard').firstElementChild).toBe(card);
    expect($('brickFrameOrnamentsRow').closest('#layerStackCard')).not.toBeNull();
  });

  it('a General row (Grout width) shows the Bricks row\'s card, not a layer\'s', async () => {
    const r = await jumpToRow('brickGroutWidth', { brickTab: 'general' });
    expect(r.ok).toBe(true);
    expect($('brickGroutWidthRow').closest('.brick-sec').dataset.brickTab).toBe('general');
    expect($('brickGroutWidthRow').closest('#layerStackCard')).not.toBeNull();
  });
});

describe('a row this board lacks: listed greyed with the reason, never a jump (detection only)', () => {
  beforeAll(() => boot([WALL]));
  afterAll(teardown);
  it('no Brick frame: its rows say "Add a Brick frame first", the result is disabled, the jump refuses', async () => {
    const index = searchIndex(document);
    const fan = index.find((e) => landsOn(e, $('brickFrameFanCentreRow')));
    expect(fan.need).toBe('Add a Brick frame first');
    expect(index.find((e) => e.id === 'widthIn').need).toBeNull();
    const input = $('settingsSearchInput');
    input.dispatchEvent(new Event('focus'));
    input.value = 'fan centre';
    input.dispatchEvent(new Event('input'));
    const b = [...$('settingsSearchResults').querySelectorAll('.settings-search-result')].find((x) => x.dataset.searchTarget === fan.id);
    expect(b.disabled).toBe(true);
    expect(b.querySelector('.settings-search-why').textContent).toBe('Add a Brick frame first');
    const tier = getUiTier();
    expect(await jumpToRow(fan.id, { brickTab: 'frame' })).toEqual({ ok: false, why: 'Add a Brick frame first' });
    expect(getUiTier()).toBe(tier);
    expect(window.svgEditor._layers.map((l) => l.brickKind)).toEqual(['wall']); // nothing added for the user
  });
});
