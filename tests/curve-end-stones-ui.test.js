/**
 * curve-end-stones (Fred 2026-12-30): the Corners card's "Stones at curve ends" row (QUOIN_PARAMS.curveEnds, `named`) -- under a
 * named type (beside its Corner size) and under Custom, the one row renderer's segmented Off | On, touch targets >= 28 px; a
 * tap stores it on the pick ({ type, curveEnds }) and lays again. Fails on quoin-layout 22bed4a1: a named type showed only
 * Corner size, and there was no such row. corners-form-audit (2026-12-31): the row shows on a frame with a curve end (here
 * template_11 at 9 x 12, the board the row was built on); a frame with none (the board rectangle) hides it -- it lays nothing
 * there (quoin-types.js QUOIN_PARAMS.curveEnds shownOn; tests/quoin-form-audit.test.js holds it to the lay).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { setFrameProfileProvider } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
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
function setup(preset, over = {}, board = {}) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [], ...board };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(P.brickSettings, { frameBandPreset: preset, frameBandPatterns: [], frameBandRows: [], frameCornerSize: null, frameQuoin: null, frameCorner: null, frameBottomEdge: true, frameSills: false }, over);
  initBrickPanel();
  selectBrickRegion('frame');
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); setFrameProfileProvider(null); });
const onTemplate11 = () => setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: 'template_11' }) }));
const BOARD_9X12 = { _mW: 9, _mH: 12 };
const row = () => [...document.querySelectorAll('#brickFrameQuoinParam_curveEnds .relief-toggle-btn')];

describe('the Corners card: Stones at curve ends', () => {
  it('a named type (Long & short) shows Corner size and Stones at curve ends, Off active; a tap stores On on the pick', () => {
    onTemplate11();
    setup('dentil_cornice', {}, BOARD_9X12);
$('brickFrameQuoin_long_short').click();
    expect($('brickFrameQuoinParam_sizeSlider')).toBeTruthy();
    expect(row().map((b) => [b.textContent, b.classList.contains('active')])).toEqual([['Off', true], ['On', false]]);
    for (const b of row()) expect(parseInt(b.style.minHeight, 10), b.id).toBeGreaterThanOrEqual(28);
    $('brickFrameQuoinParam_curveEnds_on').click();
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', curveEnds: 'on' });
    expect(row().map((b) => b.classList.contains('active'))).toEqual([false, true]);
    $('brickFrameQuoinParam_curveEnds_off').click();
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', curveEnds: 'off' });
  });
  it('every named type and Custom show the row', () => {
    onTemplate11();
    setup('dentil_cornice', {}, BOARD_9X12);
    // (Rosette: no Corners tile since ornament-families -- its rosette is the Ornaments' Blocks pick)
    for (const id of ['plain', 'long_short', 'raised', 'rusticated', 'bevelled', 'cushion', 'custom']) {
      $(`brickFrameQuoin_${id}`).click();
      expect(row().map((b) => b.textContent), id).toEqual(['Off', 'On']);
    }
    $('brickFrameQuoin_none').click();
    expect(row()).toEqual([]);
  });
  it('a frame with no curve end (the board rectangle) hides it; Corner size stays', () => {
    setup('dentil_cornice', {}, BOARD_9X12);
    $('brickFrameQuoin_long_short').click();
    expect($('brickFrameQuoinParam_sizeSlider')).toBeTruthy();
    expect(row()).toEqual([]);
  });
});
