/**
 * stone-fills (Fred 2026-12-31): the Corners picker's Custom rows for the fills -- the motif grid's Fills heading (one picker,
 * main/icon-select.js mountIconGrid: a heading spans the row), the two shared fill rows (Fill scale, Fill border: sliders
 * with their value box, shown only for a fill motif; border 0 = to the edge, emptied = auto) and the outline faces in the
 * Face row. The board's own path: P.brickSettings.frameQuoin.
 * ornament-families (Fred 2026-12-31): the motif grid and the two fill rows moved to the Frame card's Ornaments lines (one
 * per stone family: the Blocks line for the corner stones), writing P.brickSettings.frameOrnaments -- the same picker and
 * rows, per family now.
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

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { ORNAMENT_TILE_IDS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { QUOIN_PARAMS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { ORNAMENT_FILL_PARAMS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const ORNAMENTS_ROW = HTML.slice(HTML.indexOf('<div id="brickFrameOrnamentsRow"'), HTML.indexOf('<div id="brickFrameOrnamentsList"></div>') + '<div id="brickFrameOrnamentsList"></div>'.length) + '</div>';
const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  <div id="brickFrameQuoinRow" style="display:none;"><div id="brickFrameQuoinList"></div><div id="brickFrameQuoinParams"></div></div>
  <div id="brickFrameBottomEdgeRow" style="display:none;"><div class="relief-toggle"><button type="button" class="relief-toggle-btn active" id="brickFrameBottomEdge_on">On</button><button type="button" class="relief-toggle-btn" id="brickFrameBottomEdge_off">Off</button></div><div id="brickFrameSillsRow" style="display:none;"><input type="checkbox" id="brickFrameSills"></div></div>
  <label id="brickFrameFanCentreLabel">Fan centre</label><div id="brickFrameFanCentreList"></div>
  <label id="brickFrameBandPatternLabel">Edit bands</label><div id="brickFrameBandPatternList"></div>
  ${ORNAMENTS_ROW}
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


const FILLS = ORNAMENT_TILE_IDS.filter((id) => id.startsWith('fill_'));
/** a Custom corner: the frame lays corner stones, so the Ornaments' Blocks line shows (nothing drawn: the settings' lines) */
const customMotif = () => { setup('plain_soldier_2', { frameOrnaments: null }, BOARD_9X12); $('brickFrameQuoin_custom').click(); expect($('brickOrnFamily_blocks')).toBeTruthy(); };
const change = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change')); };

describe('the motif grid: the fills under their own heading', () => {
  it('a Motifs heading, the motifs, a Fills heading, then every fill tile', () => {
    customMotif();
    const grid = $('brickOrnFamily_blocksGrid');
    const kids = [...grid.children].map((c) => (c.tagName === 'BUTTON' ? c.id.replace('brickOrnFamily_blocks_', '') : `# ${c.textContent}`));
    expect(FILLS.length).toBe(20);
    expect(kids.slice(0, 2)).toEqual(['none', '# Motifs']);
    expect(kids.slice(-FILLS.length - 1)).toEqual(['# Fills', ...FILLS]);
    expect($('brickOrnFamily_blocksGroup_fills').textContent).toBe('Fills');
  });
});

describe('the two shared fill rows', () => {
  it('shown for a fill only; Fill scale and Fill border write the Blocks pick; border 0 stays 0, emptied = auto', () => {
    customMotif();
    expect($('brickOrnFamily_blocksScale')).toBeNull();
    expect($('brickOrnFamily_blocksBorder')).toBeNull();
    $('brickOrnFamily_blocks_fill_diaper').click();
    expect(P.brickSettings.frameOrnaments.blocks).toMatchObject({ motif: 'fill_diaper' });
    const scale = $('brickOrnFamily_blocksScale'), border = $('brickOrnFamily_blocksBorder');
    expect(scale).toBeTruthy();
    expect(border).toBeTruthy();
    expect(border.placeholder).toBe('auto');
    expect(border.value).toBe('');
    for (const el of [scale, border, $('brickOrnFamily_blocksScaleSlider'), $('brickOrnFamily_blocksBorderSlider')]) expect(parseInt(el.style.minHeight, 10), el.id).toBeGreaterThanOrEqual(28);
    change($('brickOrnFamily_blocksScaleSlider'), 0.5);
    expect(P.brickSettings.frameOrnaments.blocks.scale).toBe(0.5);
    change($('brickOrnFamily_blocksBorder'), 0);
    expect(P.brickSettings.frameOrnaments.blocks.border).toBe(0);
    expect($('brickOrnFamily_blocksBorder').value).toBe('0'); // shown as 0, not emptied
    change($('brickOrnFamily_blocksBorder'), '');
    expect(P.brickSettings.frameOrnaments.blocks.border ?? null).toBe(null);
    expect($('brickOrnFamily_blocksBorder').value).toBe('');
    // a non-fill motif: the rows go
    $('brickOrnFamily_blocks_bold_rosette').click();
    expect($('brickOrnFamily_blocksScale')).toBeNull();
  });
});

describe('the outline faces in the Face row', () => {
  it('Stepped, Sunk panel, Pulvinated and Boss are Face choices', () => {
    setup('plain_soldier_2', {}, BOARD_9X12);
    $('brickFrameQuoin_custom').click();
    for (const [v, label] of [['stepped', 'Stepped'], ['sunk_panel', 'Sunk panel'], ['pulvinated', 'Pulvinated'], ['boss', 'Boss']]) {
      expect($(`brickFrameQuoinParam_face_${v}`).textContent).toBe(label);
      $(`brickFrameQuoinParam_face_${v}`).click();
      expect(P.brickSettings.frameQuoin.face).toBe(v);
    }
  });
});

// one-more-toggle (Fred 2027-01-01, images/77.png): the Corner size "x" unit span sat 8 px over the stepper's + and stuck out
// past the row's right edge at a wide sidebar. One rule for every slider row (brick-panel sliderPairRow): the unit lives in
// the LABEL, never in a span beside the stepper.
describe('slider rows: the unit lives in the label, no unit span beside the stepper', () => {
  it('Corner size, Fill scale and Fill border: each row ends with its stepper and its label names the declared unit', () => {
    customMotif();
    $('brickOrnFamily_blocks_fill_diaper').click();
    const rows = [
      { id: 'brickFrameQuoinParam_size', unit: QUOIN_PARAMS.size.suffix },
      { id: 'brickOrnFamily_blocksScale', unit: ORNAMENT_FILL_PARAMS.scale.suffix },
      { id: 'brickOrnFamily_blocksBorder', unit: ORNAMENT_FILL_PARAMS.border.suffix },
    ];
    for (const { id, unit } of rows) {
      const number = $(id);
      expect(number, id).toBeTruthy();
      const pair = number.closest('.cad-slider-row');
      expect(pair, id).toBeTruthy();
      expect(pair.lastElementChild.classList.contains('cad-stepper'), `${id}: nothing after the stepper`).toBe(true);
      expect([...pair.querySelectorAll('span')].filter((s) => s.textContent === unit), `${id}: no "${unit}" span`).toEqual([]);
      const label = document.querySelector(`label[for="${id}"]`);
      expect(label.textContent, `${id}: label names its unit`).toMatch(new RegExp(`\\(${unit}\\b`));
    }
  });
});
