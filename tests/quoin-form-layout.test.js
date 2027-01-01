/**
 * corners-form-audit (Fred 2026-12-31: "the quoin form is a mess, settings dont change anything"): the Corners card through the
 * app's own panel on a real frame contour (the 9 x 12 board rectangle).
 *  - an all-around arch (every corner stone the arch's springer slot): Custom shows only the look rows -- no Corner size, no
 *    shape, no chain, no Stones at curve ends (they lay nothing there; tests/quoin-form-audit.test.js holds it to the lay);
 *  - the rows under their headings (QUOIN_PARAMS `group`: Shape, Stones, Surface), a stepper on its label's line (as Joint
 *    depth), a short segmented row on one line, every touch target >= 28 px tall.
 * Fails on origin/main 904fae36: every Custom row showed on the arch, and no row had a heading or shared its label's line.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { QUOIN_PARAMS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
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
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });


const BOARD_9X12 = { _mW: 9, _mH: 12 };
const shownRows = () => [...document.querySelectorAll('#brickFrameQuoinParams [id^="brickFrameQuoinParam_"]')].map((e) => e.id.replace('brickFrameQuoinParam_', ''))
  .filter((k) => !/_|Slider$|Trigger/.test(k));
const headings = () => [...document.querySelectorAll('#brickFrameQuoinParams .quoin-param-group')].map((h) => h.textContent);

describe('the Corners card shows the rows that act on this frame', () => {
  it('an all-around arch: Custom shows the look rows only (Edge, Edge width, Face; no Relief row: accent-lift-only)', () => {
    setup('arch_banded_all', {}, BOARD_9X12);
    expect($('brickFrameQuoinRow').style.display).toBe('');
    $('brickFrameQuoin_custom').click();
    $('brickFrameQuoinParam_edge_chamfer').click();
    // (ornament-families: no Motif face / motif rows on the Corners card -- the Ornaments' Blocks pick carves the stones)
    expect(shownRows()).toEqual(['edge', 'edgeIn', 'face']);
    expect(headings()).toEqual(['Surface']);
    // a named type keeps its value on the pick but shows no Corner size / curve-end row there (neither acts on a springer)
    $('brickFrameQuoin_long_short').click();
    expect(shownRows()).toEqual([]);
    expect($('brickFrameQuoinGenerate')).toBeTruthy();
  });
  it('a band frame (the rectangle): every heading; Stones at curve ends hidden (no curve end); a stepper beside its label', () => {
    setup('plain_soldier_2', {}, BOARD_9X12);
    $('brickFrameQuoin_custom').click();
    $('brickFrameQuoinParam_shape_oblong').click();
    expect(headings()).toEqual(['Shape', 'Stones', 'Surface']);
    expect(shownRows()).toEqual(['size', 'shape', 'longShare', 'longArm', 'stones', 'edge', 'face']); // (accent-lift-only: no Relief row)
    for (const key of ['longShare', 'stones']) {
      const input = $(`brickFrameQuoinParam_${key}`), line = input.closest('.quoin-param-row');
      expect(line, key).toBeTruthy();
      expect(line.querySelector('label').textContent).toBe(QUOIN_PARAMS[key].label); // one line: the label and its stepper
      expect(input.closest('.cad-stepper')).toBeTruthy();
      expect(parseInt(input.style.minHeight, 10)).toBeGreaterThanOrEqual(28);
    }
    // a two-choice segmented row (Square / Oblong) on its label's line; three or more (Across / Up / Alternate, Edge: six) below
    // their label -- three inline clipped their words in the 270 px desktop column (the after shots)
    expect($('brickFrameQuoinParam_shape').closest('.quoin-param-row')).toBeTruthy();
    expect($('brickFrameQuoinParam_longArm').closest('.quoin-param-row')).toBeNull();
    expect($('brickFrameQuoinParam_relief')).toBeNull(); // accent-lift-only (Fred 2027-01-01): the Relief row is gone
    expect($('brickFrameQuoinParam_edge').closest('.quoin-param-row')).toBeNull();
    for (const b of document.querySelectorAll('#brickFrameQuoinParams .relief-toggle-btn')) expect(parseInt(b.style.minHeight, 10), b.id).toBeGreaterThanOrEqual(28);
    // the rows still write the pick (one row, as before)
    const input = $('brickFrameQuoinParam_stones');
    input.value = '2'; input.dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameQuoin.stones).toBe(2);
    expect(shownRows()).toEqual(['size', 'shape', 'longShare', 'longArm', 'stones', 'course', 'alternation', 'edge', 'face']);
  });
});
