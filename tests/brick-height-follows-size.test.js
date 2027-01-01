/**
 * Fred 2026-12-27 (Editor, Bricks, iPad): "As we reduce the size of bricks it should also reduce their height, which I
 * still can't seem to find where it's set."
 *  1. The Height (brickSettings.reliefIn, #brickReliefHeight) is ONE row, the feature block's Bricks section (the Bricks
 *     regroup, Fred 2026-12-28: "one Height"; the feature block shows above every layer's block).
 *  2. A user's Brick size change scales the Height by the same ratio, in the same undo step; a load never does.
 * The REAL palette body, the engine mocked.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { sectionDomId } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { brickSizeOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { globalHistoryLog, globalRedoLog, takeSnapshot } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, sha } from './brick-legacy-board-helpers.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const type = (id, v) => { $(id).value = String(v); $(id).dispatchEvent(new Event('change', { bubbles: true })); };
const resetHistory = () => { globalHistoryLog.length = 0; globalRedoLog.length = 0; takeSnapshot('Initial'); };

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {}, _layers: [], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
});

describe('the Height row: one, in the feature block\'s Bricks section (Fred 2026-12-28)', () => {
  it('a region (Wall / Frame / Strokes) picked: the Height stays in the feature block above it', () => {
    for (const region of ['wall', 'frame', 'strokes']) {
      selectBrickRegion(region);
      const row = $('brickReliefHeightRow');
      expect(row, region).not.toBeNull();
      expect(row.closest('.brick-sec')?.id, region).toBe(sectionDomId('general', 'bricks'));
      expect(row.contains($('brickReliefHeight')) && row.contains($('brickReliefHeightSlider')), region).toBe(true);
      expect(row.querySelector('[data-ui-label="brickHeight"]'), region).not.toBeNull(); // its label from core/frame-labels.js
    }
  });
  it('no region (the Bricks row): the same row -- one control, never two', () => {
    selectBrickRegion(null);
    expect($('brickReliefHeightRow').closest('.brick-sec')?.id).toBe(sectionDomId('general', 'bricks'));
    expect(document.querySelectorAll('#brickReliefHeight').length).toBe(1);
  });
});

describe('Height follows Brick size', () => {
  beforeEach(() => {
    selectBrickRegion('wall');
    delete P.brickSettings.sizeByElement;
    P.brickSettings.brickSizeIn = 1; // the board's one size (general-size, Fred 2027-01-01)
    P.brickSettings.reliefIn = 0.125;
  });
  it('size 1 -> 0.5 halves the Height, the Height box shows it, and it is ONE undo step with the size', () => {
    resetHistory();
    type('brickSize', 0.5);
    expect(brickSizeOf(P.brickSettings)).toBe(0.5);
    expect(P.brickSettings.reliefIn).toBe(0.0625);
    expect($('brickReliefHeight').value).toBe('0.0625');
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: setting']);
    const [before, after] = globalHistoryLog.map((s) => s.P.brickSettings);
    expect([before.brickSizeIn, before.reliefIn]).toEqual([1, 0.125]); // Undo takes both back
    expect([after.brickSizeIn, after.reliefIn]).toEqual([0.5, 0.0625]);
  });
  it('typing ticks scale from where the edit started (no drift), and a Height set directly afterwards is kept', () => {
    for (const v of ['0', '0.', '0.7', '0.75']) { $('brickSize').value = v; $('brickSize').dispatchEvent(new Event('input', { bubbles: true })); }
    type('brickSize', 0.75);
    expect(P.brickSettings.reliefIn).toBe(0.09375);
    type('brickReliefHeight', 0.05);
    expect(P.brickSettings.reliefIn).toBe(0.05);
    type('brickSize', 1.5);
    expect(P.brickSettings.reliefIn).toBe(0.1); // from the user's 0.05, x2
  });
  it('a load (brickSettingsRestored) never moves the Height: the saved board is byte-identical', () => {
    const p = { brickSettings: pascalLike() };
    expect(sha(p.brickSettings)).toBe('40864b58d9352c37'); // pinned: the saved board (as saved, before its load migrations)
    runMigrations(p);
    const savedHash = sha(p.brickSettings); // as the load hands it to the panel
    P.brickSettings = p.brickSettings;
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    selectBrickRegion('frame');
    expect(sha(P.brickSettings)).toBe(savedHash);
    expect(P.brickSettings.reliefIn).toBe(0.065);
    expect($('brickReliefHeight').value).toBe('0.065');
  });
});

// Bricks audit bug 4 (owner 2026-12-28): a LAYER's size moved the Height only while no other layer had bricks laid. general-size
// (Fred 2027-01-01, "I dont want to decide per element"): the size is the board's one -- every layer's bricks take it, so the
// board-wide Height follows it whatever is laid (the per-layer rule's premise is gone).
describe('Height follows the board\'s one size, whatever layers are laid (general-size)', () => {
  const laid = (...kinds) => {
    document.querySelectorAll('[data-test-brick]').forEach((n) => n.remove());
    for (const kind of kinds) {
      const n = document.createElement('div');
      n.setAttribute('data-brick-gen', '1'); n.setAttribute('data-brick', kind); n.setAttribute('data-test-brick', '');
      document.body.appendChild(n);
    }
  };
  beforeEach(() => {
    delete P.brickSettings.sizeByElement;
    P.brickSettings.brickSizeIn = 1;
    P.brickSettings.reliefIn = 0.125;
  });
  afterEach(() => laid());
  it('Wall + Frame + strokes laid: size 1 -> 0.5 halves the Height, from any region', () => {
    laid('wall', 'frame', 'brush');
    selectBrickRegion('strokes');
    type('brickSize', 0.5);
    expect(brickSizeOf(P.brickSettings)).toBe(0.5);
    expect(P.brickSettings.reliefIn).toBe(0.0625);
    expect($('brickReliefHeight').value).toBe('0.0625');
    selectBrickRegion('wall');
    type('brickSize', 1);
    expect(P.brickSettings.reliefIn).toBe(0.125);
  });
});

// owner 2026-12-27 ('Wall sits' replaces Top Follow / Flat; the 'stand' height model's top rounding + wear): one 3-way control
// writing brickTopMode (core/bricks/library.js WALL_SITS), and the two rows only a stand board reads
describe('Wall sits and a stand board\'s top rounding + wear', () => {
  it('three choices in order, labelled from the labels table; a tap writes and lights its choice', () => {
    // a board WITH laid bricks (the sidebar brick fields act on laid bricks: brick-control-requires.js 'bricksLaid')
    window.svgEditor._sketchLayer.node.innerHTML = '<polygon data-brick-gen="1" data-brick="wall" points="0,0 1,0 1,0.5 0,0.5"></polygon>';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    const btns = [...$('brickTopModeToggle').querySelectorAll('button')];
    expect(btns.map((b) => b.id)).toEqual(['brickBtnTopFlat', 'brickBtnTopSmooth', 'brickBtnTopOrganic']);
    expect(btns.map((b) => b.textContent.trim())).toEqual(['Flat tiles', 'Smooth', 'Follow terrain']);
    for (const [id, mode] of [['brickBtnTopSmooth', 'smooth'], ['brickBtnTopFlat', 'flat'], ['brickBtnTopOrganic', 'organic']]) {
      $(id).click();
      expect(P.brickSettings.brickTopMode).toBe(mode);
      expect(btns.filter((b) => b.classList.contains('active')).map((b) => b.id)).toEqual([id]);
    }
  });
  // (wear-general, Fred 2027-01-01: the Wear depth row is gone -- the depth follows the board's one Wear)
  it('a stand board shows Top rounding, writing its inches; a saved (legacy) board hides it; no Wear depth row', () => {
    P.brickSettings = { ...P.brickSettings, heightModel: 'stand', topRoundIn: 0.01, surfaceStyle: 'clean', wearIn: 0.01 };
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect([$('brickTopRoundRow').style.display, $('brickWearInRow')]).toEqual(['', null]);
    expect($('brickTopRound').value).toBe('0.01');
    type('brickTopRound', 0.02);
    expect(P.brickSettings.topRoundIn).toBe(0.02);
    P.brickSettings = { ...P.brickSettings, heightModel: 'legacy' };
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickTopRoundRow').style.display).toBe('none');
  });
});
