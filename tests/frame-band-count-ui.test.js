/**
 * Fred 2026-12-31 ("good, i also want to decide how many band there are myself, why is that hardcoded"): the Brick frame's
 * Bands row -- one line, label + the app's stepper (as Joint depth), declared in main/brick-tab-sections.js. Shown on a band
 * preset and on an arch preset (its count = the preset's bands / the arch's rows), hidden on None and on Plain (its own Bands
 * option row is the count there: one control per setting). A change writes brickSettings.frameBandCount (the preset's own count
 * writes null) and lays again; a new preset pick drops it. Fails before the row existed (no #brickFrameBandCountRow).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));

import { initBrickPanel, selectBrickRegion, setFrameBandPreset, FRAME_PRESET_DROPS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, BRICK_ROW_ICONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const rowMarkup = (() => { const i = HTML.indexOf('<div id="brickFrameBandCountRow"'); return i < 0 ? '' : HTML.slice(i, HTML.indexOf('<!--', i)); })();
const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  ${rowMarkup}
  <div id="brickFrameQuoinRow" style="display:none;"><div id="brickFrameQuoinList"></div><div id="brickFrameQuoinParams"></div></div>
  <div id="brickFrameBottomEdgeRow" style="display:none;"><div class="relief-toggle"><button type="button" class="relief-toggle-btn active" id="brickFrameBottomEdge_on">On</button><button type="button" class="relief-toggle-btn" id="brickFrameBottomEdge_off">Off</button></div><div id="brickFrameSillsRow" style="display:none;"><input type="checkbox" id="brickFrameSills"></div></div>
  <label id="brickFrameFanCentreLabel">Fan centre</label><div id="brickFrameFanCentreList"></div>
  <label id="brickFrameBandPatternLabel">Edit bands</label><div id="brickFrameBandPatternList"></div>
  <div id="brickBrushPresetList"></div><div id="brickPatternList"></div><div id="brickSetRow"></div><div id="brickSizePresetList"></div>
  <input id="brickSizeSlider" type="range" min="0" max="1000" step="1" value="226"><input id="brickSize" type="number" value="0.75">
  <input id="brickGroutWidth"><input id="brickGroutDepth"><div id="brickSharedSet"></div><div id="brickSharedLayout"></div>
  <input id="brickLevel_wall" value="0"><input id="brickLevel_frame" value="0">
  <div id="brickAccentList"></div><input id="brickReliefHeightSlider" type="range" min="0" max="1" step="0.001"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression"><input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;
const $ = (id) => document.getElementById(id);
let root;
function setup(preset, over = {}) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [], _mW: 9, _mH: 12 };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(P.brickSettings, { frameBandPreset: preset, frameBandPatterns: [], frameBandRows: [], frameQuoin: null, frameCorner: null, frameBottomEdge: true, frameBandCount: null }, over);
  initBrickPanel();
  selectBrickRegion('frame');
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const shown = () => $('brickFrameBandCountRow') && $('brickFrameBandCountRow').style.display !== 'none';

describe('the Brick frame\'s Bands row', () => {
  it('is declared: one line (label + stepper), in the frame\'s Bricks section, under the options, with the bands icon', () => {
    expect(rowMarkup, 'the row is in the palette').toContain('id="brickFrameBandCount"');
    const bricks = BRICK_TAB_SECTIONS.frame.sections.find((s) => s.id === 'bricks');
    expect(bricks.rows.indexOf('brickFrameBandCountRow')).toBe(bricks.rows.indexOf('brickSharedSet') + 1); // (the Brick type stays right after the options)
    expect(bricks.easyRows.indexOf('brickFrameBandCountRow')).toBe(bricks.easyRows.indexOf('brickFrameOptionsRow') + 1);
    expect(BRICK_ROW_ICONS.brickFrameBandCountRow).toBe('bands');
    expect(rowMarkup).toContain('cad-slider-row'); // the Joint depth line: label and control on one line
    expect(FRAME_PRESET_DROPS.frameBandCount()).toBe(null);
  });
  it.each([['english_frame', '3'], ['three_band', '3'], ['arch_keystone_all', '3'], ['arch_gauged', '1'], ['single_soldier', '1'],
    ['plain_stretcher_1', '1'], ['plain_soldier_2', '2']])('%s: shown, reading the preset\'s own count %s', (preset, n) => {
    setup(preset);
    expect(shown()).toBe(true);
    expect($('brickFrameBandCount').value).toBe(n);
    attachNumberSteppers(document, $('brickFrameBandCountRow')); // (the page's one stepper pass, main/stepper-steps.js)
    expect($('brickFrameBandCountRow').querySelectorAll('.cad-stepper button').length, 'the [-] [+] stepper').toBe(2);
  });
  it.each(['none'])('%s: hidden (no bands to count)', (preset) => {
    setup(preset);
    expect(shown()).toBe(false);
  });
  it('a change writes frameBandCount and lays; the preset\'s own count writes null; a new preset pick drops it', () => {
    setup('english_frame');
    const input = $('brickFrameBandCount');
    input.value = '5'; input.dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameBandCount).toBe(5);
    expect(input.value).toBe('5');
    expect(document.querySelectorAll('[id^="brickFrameBandPatternSelect_"]').length, 'Edit bands lists the five').toBe(5);
    input.value = '3'; input.dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameBandCount).toBe(null);
    input.value = '2'; input.dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameBandCount).toBe(2);
    setFrameBandPreset('three_band');
    expect(P.brickSettings.frameBandCount ?? null).toBe(null);
    expect(input.value).toBe('3');
  });
});
