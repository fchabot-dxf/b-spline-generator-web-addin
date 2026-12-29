/**
 * Bricks audit 2 (batch-1227f 92f503ab, 2026-12-28): the small UI fixes, on the REAL palette body with the brick panel and the
 * editor's context bar up (the engine mocked, as tests/editor-tool-bar-brick.test.js). The bar's fit and the Wall sits row's
 * one line are layout: the brick matrix's 'layout' group measures them in Chrome (groups/layout.mjs PANEL_FIT).
 *   1. the Brick stroke's bar: Stripes is ONE picker chip (main/icon-select.js), Lift's label is short
 *   2. the Grout cut's how-to is on its bar row (under the phone's drawer in the panel)
 *   7. a tap on the lit choice of a segmented row re-lays / re-masks nothing
 *   8. White rocks greyed (why shown) on a band-less frame preset (the Arch), where its pick laid nothing
 *   9. Easy mode: the controls of one setting share a tier (the Wear row's number box was hidden alone: an empty - / +);
 *      Wear shows in Easy (Fred 2026-12-28)
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
// every rebuild a Brick commit starts goes through one of the two staged loading stages ('bricks': a re-lay, 'heightMask': a
// 3D-only re-mask): counted here, then run (the engine itself is mocked above)
const stages = vi.hoisted(() => []);
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, withLoadingStageShownFirst: vi.fn((id, fn) => { stages.push(id); try { fn(); } catch (_) { /* no real editor */ } return Promise.resolve(); }) };
});

import { initBrickPanel, selectBrickRegion, setFrameBandPreset } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initEditorToolBar } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FRAME_SET_IDS, frameModeOfSet } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { FRAME_PATTERN_SET_IDS, FRAME_NO_BANDS_FOR_STONES } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';
import { stampTiers, tierOf, controlKey, BRICK_SETTING_ATTR, TIER_ATTR } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const activeRow = () => [...$('editorToolBar').querySelectorAll('[data-tool-bar-row]')].find((r) => r.style.display !== 'none') || null;
const frames = () => new Promise((r) => setTimeout(r, 40)); // the panel's rAF-batched requires sync (a timer without rAF)

beforeAll(() => {
  localStorage.clear();
  P.editorSvg = '<svg><polygon data-brick="wall" data-brick-gen="1" points="0,0 1,0 1,1"/></svg>'; // a board with bricks: the sidebar's Brick controls live
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  setEditorTab('brick');
});
beforeEach(() => { stages.length = 0; });

describe('1. the Brick stroke bar fits: Stripes is one picker chip, Lift a short label', () => {
  it('Stripes: one chip (THE picker) on the bar, its four choices in its grid; a pick writes the setting and the chip follows', () => {
    $('brickTool_brush').click();
    const row = activeRow();
    expect(row.contains($('brickBrushStripesRow'))).toBe(true);
    const chip = $('brickBrushStripesChip');
    expect(chip).not.toBeNull();
    expect(chip.classList.contains('icon-select-button')).toBe(true);
    const grid = $('brickBrushStripesToggle');
    expect(grid.classList.contains('icon-select-grid')).toBe(true);
    expect(grid.style.display).toBe('none'); // closed until the chip is tapped
    expect([...grid.querySelectorAll('button')].map((b) => b.id)).toEqual([1, 2, 3, 4].map((n) => `brickBrushStripes_${n}`));
    // only the chip takes room on the bar: the row shows its label, the chip and the (hidden) inert note
    expect([...$('brickBrushStripesRow').querySelectorAll('button')].filter((b) => !grid.contains(b))).toEqual([chip]);
    $('brickBrushStripes_3').click();
    expect(P.brickSettings.brushStripes).toBe(3);
    expect(chip.querySelector('svg')).not.toBeNull(); // the picked count's pictogram
    expect(chip.title).toBe('Stripes: 3 stripes');
    $('brickBrushStripes_1').click();
  });
  it('Lift: "Stroke lift (in)", short (the naming, owner 2026-12-28; its "0 = a plain stroke" is in its help sentence and a hint under it), the Width / pattern chip has its id', async () => {
    expect($('brickRaisedLevelRow').querySelector('[data-ui-label]').textContent).toBe('Stroke lift (in)');
    const { CONTROL_HELP } = await import('../bspline-frame-builder/b-spline-gen/html/main/control-help.js');
    expect(CONTROL_HELP.brickRaisedLevel).toMatch(/0 = a plain stroke/);
    expect($('brickBrushPresetChip')?.classList.contains('icon-select-button')).toBe(true);
  });
});

describe('2. the Grout cut\'s how-to is on its bar row', () => {
  it('armed: the bar row shows the tool\'s hint; the panel\'s copy hides (one place); the Brick stroke keeps its panel hint', () => {
    $('brickTool_groutCut').click();
    const note = activeRow()?.querySelector('.tool-bar-note');
    expect(note).not.toBeNull();
    expect(note.textContent).toMatch(/^Drag across bricks to cut a grout joint through them/);
    expect($('brickToolHint').style.display).toBe('none');
    $('brickTool_brush').click();
    expect(activeRow().querySelector('.tool-bar-note')).toBeNull();
    expect($('brickToolHint').style.display).toBe('');
    expect($('brickToolHint').textContent).toMatch(/drag a stroke on the canvas/);
  });
});

describe('7. the lit choice tapped again rebuilds nothing', () => {
  it('Wall sits: the lit choice -> no re-mask, no undo-able change; another choice -> its re-mask, as before', () => {
    const lit = ['brickBtnTopFlat', 'brickBtnTopSmooth', 'brickBtnTopOrganic'].find((id) => $(id).classList.contains('active'));
    const other = ['brickBtnTopFlat', 'brickBtnTopSmooth', 'brickBtnTopOrganic'].find((id) => id !== lit);
    const before = JSON.stringify(P.brickSettings);
    $(lit).click();
    expect(stages).toEqual([]);
    expect(JSON.stringify(P.brickSettings)).toBe(before);
    $(other).click();
    expect(stages).toEqual(['heightMask']);
    stages.length = 0;
    $(other).click(); // now lit
    expect(stages).toEqual([]);
    $(lit).click(); // back
    expect(stages).toEqual(['heightMask']);
  });
  it('Relief (a re-lay) and the Surface style: the lit one again stages nothing, the other one its rebuild', () => {
    const relief = $('brickBtnReliefRaised').classList.contains('active') ? ['brickBtnReliefRaised', 'brickBtnReliefCarved'] : ['brickBtnReliefCarved', 'brickBtnReliefRaised'];
    $(relief[0]).click();
    expect(stages).toEqual([]);
    $(relief[1]).click();
    expect(stages.length).toBe(1);
    stages.length = 0;
    $(relief[0]).click();
    const surf = [...$('brickSurfaceStyleToggle').querySelectorAll('button')];
    const on = surf.find((b) => b.classList.contains('active'));
    stages.length = 0;
    on.click();
    expect(stages).toEqual([]);
  });
});

describe('8. White rocks on a band-less frame preset (the Arch): greyed, why shown', () => {
  // the sets frameModeOfSet lays by their PATTERN (White rocks), read from editor-brick-tool.js itself
  const PATTERN_SETS = FRAME_SET_IDS.filter((id) => frameModeOfSet(id) === 'pattern');
  it('the requires table greys the same sets (one list, not two)', () => {
    expect(PATTERN_SETS.length).toBeGreaterThan(0);
    expect(FRAME_PATTERN_SET_IDS).toEqual(PATTERN_SETS);
  });
  it('Arch: greyed with the reason (met off the Frame); a banded preset (Plain): live again, its pick makes the frame rock', async () => {
    selectBrickRegion('frame');
    const btn = () => $(`brickSet_${PATTERN_SETS[0]}`);
    setFrameBandPreset('arch_keystone');
    await frames();
    expect(btn().style.display).toBe(''); // still listed (suggest, never hide)
    expect(btn().disabled).toBe(true);
    expect(btn().title).toBe(FRAME_NO_BANDS_FOR_STONES);
    selectBrickRegion('wall'); // the Wall's row: the rule is met there
    await frames();
    expect(btn().disabled).toBe(false);
    selectBrickRegion('frame');
    await frames();
    expect(btn().disabled).toBe(true);
    setFrameBandPreset('plain_soldier_1');
    await frames();
    expect(btn().disabled).toBe(false);
    btn().click();
    expect(P.brickSettings.frameBandPatterns).toEqual(['fieldstone']);
    expect(btn().classList.contains('active')).toBe(true);
  });
});

describe('9. Easy mode: one setting, one tier (Fred\'s phone: the Wear stepper showed "-  +" and no number)', () => {
  // hidden in Easy = inside an element stamped data-tier="full" (layout-app.css hides those under body[data-ui-tier="easy"])
  const hiddenInEasy = (el) => !!el.closest(`[${TIER_ATTR}="full"]`);
  it('Wear (Easy, Fred 2026-12-28): its slider, number box (its value) and the box\'s - / + all show in Easy, the row with them', () => {
    attachNumberSteppers(document);
    stampTiers(document);
    const box = $('brickSurfaceWear'), slider = $('brickSurfaceWearSlider');
    const steps = [...box.closest('.cad-stepper').querySelectorAll('button')];
    expect(steps.length).toBe(2);
    expect(box.value).toBe('0.5');
    expect([box, slider, ...steps].map((e) => tierOf(e))).toEqual(['easy', 'easy', 'easy', 'easy']);
    expect([box, slider, ...steps].map(hiddenInEasy)).toEqual([false, false, false, false]);
    expect(hiddenInEasy($('brickSurfaceWearRow').querySelector('label'))).toBe(false);
  });
  it('every brick setting\'s controls (Surface, Top rounding, Wear depth, Height...) are all shown or all hidden in Easy', () => {
    attachNumberSteppers(document);
    stampTiers(document);
    const split = [];
    for (const host of document.querySelectorAll(`[${BRICK_SETTING_ATTR}]`)) {
      const ctrls = [...host.querySelectorAll('input:not([type="hidden"]):not([type="file"]), select, button')];
      const byKey = new Map();
      for (const c of ctrls) { const k = controlKey(c); if (!k) continue; (byKey.get(k) || byKey.set(k, new Set()).get(k)).add(hiddenInEasy(c)); }
      for (const [k, v] of byKey) if (v.size > 1) split.push(k);
    }
    expect(split).toEqual([]);
  });
});
