/**
 * Fred 2026-12-27 (Editor, Bricks, iPad): "As we reduce the size of bricks it should also reduce their height, which I
 * still can't seem to find where it's set."
 *  1. The Height (brickSettings.reliefIn, #brickReliefHeight) is ONE row, the feature block's Bricks section (the Bricks
 *     regroup, Fred 2026-12-28: "one Height"; the feature block shows above every layer's block).
 *  2. A user's Brick size change scales the Height by the same ratio, in the same undo step; a load never does.
 *  3. The bricks' resolution notice (main/brick-panel.js RESOLUTION_HINTS 'bricks', detection only, the joints' notice
 *     mechanism): bricks too small for the resolution to carve as clean blocks, with a one-tap "Use" fix.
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
import { elementSize } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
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
    P.brickSettings.sizeByElement = { wall: 1, frame: null, brush: null };
    P.brickSettings.reliefIn = 0.125;
  });
  it('size 1 -> 0.5 halves the Height, the Height box shows it, and it is ONE undo step with the size', () => {
    resetHistory();
    type('brickSize', 0.5);
    expect(elementSize(P.brickSettings, 'wall')).toBe(0.5);
    expect(P.brickSettings.reliefIn).toBe(0.0625);
    expect($('brickReliefHeight').value).toBe('0.0625');
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: setting']);
    const [before, after] = globalHistoryLog.map((s) => s.P.brickSettings);
    expect([before.sizeByElement.wall, before.reliefIn]).toEqual([1, 0.125]); // Undo takes both back
    expect([after.sizeByElement.wall, after.reliefIn]).toEqual([0.5, 0.0625]);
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

// Bricks audit bug 4 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f: the Strokes layer's Brick size 0.75 moved
// 88.4 % of the board's cells, the Wall's included). Rule (advisor, from the layer block's own words "this layer only"): a
// layer's setting changes only its own layer. The Height is the feature's (board-wide), so a layer's size moves it only
// while that layer is the only one with bricks laid -- then the Height reaches that layer's bricks alone.
describe('Height follows a layer\'s size only when no other layer\'s bricks would move (audit bug 4)', () => {
  const laid = (...kinds) => {
    document.querySelectorAll('[data-test-brick]').forEach((n) => n.remove());
    for (const kind of kinds) {
      const n = document.createElement('div');
      n.setAttribute('data-brick-gen', '1'); n.setAttribute('data-brick', kind); n.setAttribute('data-test-brick', '');
      document.body.appendChild(n);
    }
  };
  beforeEach(() => {
    P.brickSettings.sizeByElement = { wall: 1, frame: 1, brush: 1 };
    P.brickSettings.reliefIn = 0.125;
  });
  afterEach(() => laid());
  it('Wall + strokes laid: the Strokes layer\'s size 1 -> 0.75 leaves the Height (the Wall keeps its height)', () => {
    laid('wall', 'brush');
    selectBrickRegion('strokes');
    const box = $('brickReliefHeight').value;
    type('brickSize', 0.75);
    expect(elementSize(P.brickSettings, 'brush')).toBe(0.75);
    expect(P.brickSettings.reliefIn).toBe(0.125);
    expect($('brickReliefHeight').value).toBe(box); // the Height box never moved
  });
  it('Wall + Frame laid: the Wall\'s size leaves the Height too (the Frame keeps its height)', () => {
    laid('wall', 'frame');
    selectBrickRegion('wall');
    type('brickSize', 0.5);
    expect(elementSize(P.brickSettings, 'wall')).toBe(0.5);
    expect(P.brickSettings.reliefIn).toBe(0.125);
  });
  it('only that layer laid: its size still scales the Height (Fred 2026-12-27) -- the Strokes alone, the Wall alone', () => {
    laid('brush');
    selectBrickRegion('strokes');
    type('brickSize', 0.5);
    expect(P.brickSettings.reliefIn).toBe(0.0625);
    laid('wall');
    selectBrickRegion('wall');
    type('brickSize', 0.5);
    expect(P.brickSettings.reliefIn).toBe(0.03125);
  });
});

describe('the bricks\' resolution notice (detection only)', () => {
  const lay = (kind) => {
    document.querySelectorAll('[data-test-brick]').forEach((n) => n.remove());
    const n = document.createElement('div');
    n.setAttribute('data-brick-gen', '1'); n.setAttribute('data-brick', kind); n.setAttribute('data-test-brick', '');
    document.body.appendChild(n);
  };
  const fire = () => document.dispatchEvent(new CustomEvent('bricksGenerated', { detail: {} }));
  beforeEach(() => {
    selectBrickRegion('wall');
    P.spacing = 0.05; P.exportSpacing = 0.05; P.sameAsDisplayResolution = true;
    $('sameAsDisplayResolution').checked = true;
    P.brickSettings.setIds = { wall: 1, frame: 1, brush: 1, raisedBrush: 1 };
  });
  it('small bricks (0.375 in Set 1: a 0.1 in face): the notice under the size (the layer\'s Bricks section) + "Use 0.015 in" sets the Export resolution', () => {
    P.brickSettings.sizeByElement = { wall: 0.375, frame: null, brush: null };
    lay('wall'); fire();
    const hint = $('brickSizeSpacingHint');
    expect(hint.style.display).not.toBe('none');
    expect(hint.closest('.brick-sec')?.id).toBe(sectionDomId('wall', 'bricks'));
    expect(hint.textContent).toContain('Bricks this small need a finer resolution to carve as clean blocks (now 0.05 in, needs 0.016 in or finer)');
    expect(P.spacing).toBe(0.05); // detection only
    const use = $('brickSizeSpacingHintUse');
    expect(use.textContent).toBe('Use 0.015 in');
    use.click();
    expect($('sameAsDisplayResolution').checked).toBe(false); // Export split from Display (the joints' notice's path)
    expect($('exportSpacing').value).toBe('0.015');
  });
  it('big bricks (2 in: a 0.53 in face) and no bricks laid: no notice', () => {
    P.brickSettings.sizeByElement = { wall: 2, frame: null, brush: null };
    lay('wall'); fire();
    expect($('brickSizeSpacingHint').style.display).toBe('none');
    P.brickSettings.sizeByElement = { wall: 0.375, frame: null, brush: null };
    document.querySelectorAll('[data-test-brick]').forEach((n) => n.remove());
    fire();
    expect($('brickSizeSpacingHint').style.display).toBe('none');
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
  // (Wear, one slider, Fred 2026-12-28: the Wear depth row shows only on a board off the Wear's line -- here Clean with a depth)
  it('a stand board shows Top rounding + (off the Wear\'s line) Wear depth, each writing its inches; a saved (legacy) board hides them', () => {
    P.brickSettings = { ...P.brickSettings, heightModel: 'stand', topRoundIn: 0.01, surfaceStyle: 'clean', wearIn: 0.01 };
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect([$('brickTopRoundRow').style.display, $('brickWearInRow').style.display]).toEqual(['', '']);
    expect($('brickTopRound').value).toBe('0.01');
    type('brickTopRound', 0.02);
    type('brickWearIn', 0.015);
    expect([P.brickSettings.topRoundIn, P.brickSettings.wearIn]).toEqual([0.02, 0.015]);
    P.brickSettings = { ...P.brickSettings, heightModel: 'legacy' };
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect([$('brickTopRoundRow').style.display, $('brickWearInRow').style.display]).toEqual(['none', 'none']);
  });
});
