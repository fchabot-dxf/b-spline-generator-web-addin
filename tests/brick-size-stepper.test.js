/**
 * The Brick size control. Fred 2026-12-25 ("These fields are redundant, keep one with steppers"): ONE number stepper
 * (- value +), in the editor's Size & joint and the sidebar quick row -- the dropdown (Fred 2026-10-14) and the editor's
 * log slider (F35 item 16 "is scale easy?") retired. The box is real inches, exact; its range / step is the declared
 * BRICK_SIZE_FIELD (unchanged), and a value lays exactly as it did through the retired controls (setBrickSize's clamp).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});

import { initBrickPanel, BRICK_SIZE_FIELD, setBrickSize, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, elementSize } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

const FIXTURE = `
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div>
  <div id="brickPatternList"></div>
  <div id="brickFrameBandPatternList"></div>
  <div class="cad-stepper cad-stepper-wide"><input id="brickSize" type="number" value="0.75"></div>
  <input id="brickGroutWidth"><input id="brickGroutDepth">
  <button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <button id="brickBtnReliefRaised"></button><button id="brickBtnReliefCarved"></button>
  <input id="brickReliefHeightSlider" type="range"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <div id="brickBoardLookRow"><div id="brickBoardSetRow"></div><div id="brickBoardColourRow"></div><div id="brickBoardGroutRow"></div></div>
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;

const $ = (id) => document.getElementById(id);
let root;
beforeEach(() => {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {} };
  // Fred 2026-10-11: the size is per element -- the Wall back on its pattern's default (1 1/4 in)
  P.brickSettings.sizeByElement = { wall: null, frame: null, brush: null };
  initBrickPanel();
  selectBrickRegion('wall');
  vi.clearAllMocks();
});
afterEach(() => { root.remove(); window.svgEditor = null; });

const type = (id, v) => { $(id).value = String(v); $(id).dispatchEvent(new Event('change')); };

describe('the Brick size stepper', () => {
  it('the 1 1/4 in new-board default (the Wall pattern default) shows in the box', async () => {
    const { DEFAULT } = await import('../bspline-frame-builder/b-spline-gen/html/core/state.js');
    expect(elementSize(DEFAULT.brickSettings, 'wall')).toBe(1.25);
    expect($('brickSize').value).toBe('1.25');
  });
  it('the box stays in EXACT real inches and re-lays at once', () => {
    type('brickSize', 2.2);
    expect(elementSize(P.brickSettings, 'wall')).toBe(2.2);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });
  it('carries the declared range and step (BRICK_SIZE_FIELD, unchanged: 0.375 .. 8 in, 0.025)', () => {
    expect(BRICK_SIZE_FIELD).toEqual({ minIn: 0.375, maxIn: 8, stepIn: 0.025 });
    // brick regions (Fred 2026-12-25): the quick size box left the sidebar -- the Wall / Frame panel's brickSize is the one box
    expect([$('brickSize').min, $('brickSize').max, $('brickSize').step]).toEqual(['0.375', '8', '0.025']);
    expect($('brickQuickSize')).toBeNull();
  });
  it('a value lays exactly as setBrickSize lays it (the retired dropdown\'s path): same clamp, same stored size', () => {
    for (const v of [0.2, 0.75, 1.5, 3, 9]) {
      type('brickSize', v);
      const viaBox = elementSize(P.brickSettings, 'wall');
      setBrickSize(v);
      expect(elementSize(P.brickSettings, 'wall'), String(v)).toBe(viaBox);
    }
    expect(elementSize(P.brickSettings, 'wall')).toBe(8); // 9 clamped to the field max, as before
  });
  it('the Wall panel\'s box sets the WALL\'s size (the quick box moved here, brick regions 2026-12-25)', () => {
    type('brickSize', 1.5);
    expect(elementSize(P.brickSettings, 'wall')).toBe(1.5);
  });
});
