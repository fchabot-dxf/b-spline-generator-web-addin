/**
 * Ornamental tiles phase 1 (Fred 2026-12-28): the Frame card UI. An Ornamental band tile shows its two STYLE rows (Ornament
 * profile Rounded / Beveled, Ornament relief Raised / Incised: brickSettings.frameOrnamentProfile / frameOrnamentRelief,
 * absent = the preset's own) and the Masonry ultra recommendation in its note (a note, never a forced change); a new preset
 * pick drops the override. The corner stones' motif picker -- the Ornaments' Blocks line since ornament-families (Fred
 * 2026-12-31; it replaced the Corners Custom motif row) -- is an icon grid (main/icon-select.js mountIconGrid) of every
 * ornament tile, each icon generated from the motif's own field.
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
import { ORNAMENT_TILE_IDS, ornamentIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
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
const active = (row) => [...document.querySelectorAll(`#brickFrameOrnament_${row} .relief-toggle-btn.active`)].map((b) => b.id.replace(`brickFrameOrnament_${row}_`, ''));

describe('the Frame card: an ornament frame\'s style rows', () => {
  it('a plain frame has no ornament rows', () => {
    setup('plain_soldier_2');
    expect($('brickFrameOrnament_profile')).toBeNull();
    expect($('brickFrameOrnament_relief')).toBeNull();
  });
  it('each Ornamental tile shows Profile + Relief, the preset\'s own style active, no resolution advice (bricks-ui-cleanup item 6)', () => {
    for (const [tile, profile] of [['ornamental', 'rounded'], ['ornamental_bold', 'rounded']]) {
      setup('plain_soldier_2');
      $(`brickFramePreset_${tile}`).click();
      expect($('brickFrameOptionsRow').style.display, tile).toBe('');
      expect(active('profile'), tile).toEqual([profile]);
      expect(active('relief'), tile).toEqual(['raised']);
      for (const b of document.querySelectorAll('#brickFrameOptionsRow button')) expect(parseInt(b.style.minHeight, 10), b.id).toBeGreaterThanOrEqual(28);
      expect($('brickFrameOptionsNote').textContent, tile).not.toMatch(/resolution/i); // FAILS on origin/main 62819623: the Masonry ultra advice
      expect(P.brickSettings.frameOrnamentProfile ?? null).toBe(null); // showing the rows writes nothing
      root.remove();
    }
  });
  it('no Ornamental beveled tile; a saved board on its preset reads as Ornamental bold + Beveled, nothing rewritten (bricks-ui-cleanup item 3)', () => {
    setup('ornamental_band_beveled', { frameOrnamentProfile: undefined });
    delete P.brickSettings.frameOrnamentProfile;
    const before = JSON.stringify(P.brickSettings);
    expect($('brickFramePreset_ornamental_beveled')).toBeNull(); // FAILS on origin/main 62819623: the tile
    expect($('brickFramePreset_ornamental_bold').classList.contains('active')).toBe(true);
    expect(document.querySelector('[id^="brickFramePreset_ornamental_band_beveled"]')).toBeNull(); // not an "Older preset" chip
    expect(active('profile')).toEqual(['beveled']);
    expect(P.brickSettings.frameBandPreset).toBe('ornamental_band_beveled');
    expect(JSON.stringify(P.brickSettings)).toBe(before);
  });
  it('a tap writes the override (the frame lays again); a new preset pick keeps it (layout only, Fred 2026-12-31)', () => {
    setup('ornamental_band');
    $('brickFrameOrnament_relief_incised').click();
    expect(P.brickSettings.frameOrnamentRelief).toBe('incised');
    expect(active('relief')).toEqual(['incised']);
    $('brickFrameOrnament_profile_beveled').click();
    expect(P.brickSettings.frameOrnamentProfile).toBe('beveled');
    $('brickFramePreset_ornamental_bold').click();
    expect(P.brickSettings.frameOrnamentProfile).toBe('beveled');
    expect(P.brickSettings.frameOrnamentRelief).toBe('incised');
    expect(active('relief')).toEqual(['incised']);
  });
});

describe('the corner stones\' motif (the Ornaments\' Blocks line) is an icon grid of the ornament tiles', () => {
  it('every tile motif, its icon from its field; a pick sets it', () => {
    setup('plain_soldier_2', { frameOrnaments: null }, BOARD_9X12);
    $('brickFrameQuoin_custom').click(); // the frame lays corner stones: the Blocks line shows
    expect($('brickFrameQuoinParam_motif')).toBeNull(); // (no Corners motif row)
    const tiles = [...document.querySelectorAll('#brickOrnFamily_blocksGrid button[id^="brickOrnFamily_blocks_"]')].filter((b) => !b.id.endsWith('_none'));
    expect(tiles.map((b) => b.id.replace('brickOrnFamily_blocks_', ''))).toEqual(ORNAMENT_TILE_IDS);
    // each tile's icon IS the motif's generated field icon (the same rects, in order)
    const fills = (html) => [...html.matchAll(/<rect [^>]*fill="(#[0-9a-f]+)"/g)].map((m) => m[1]).join(',');
    for (const b of tiles) expect(fills(b.innerHTML), b.id).toBe(fills(ornamentIconSvg(b.id.replace('brickOrnFamily_blocks_', ''), 30)));
    expect(new Set(tiles.map((b) => fills(b.innerHTML))).size).toBe(tiles.length); // every motif its own icon
    expect($('brickOrnFamily_blocksTrigger')).toBeTruthy(); // the one picker system's chip
    $('brickOrnFamily_blocks_fleur_cross').click();
    expect(P.brickSettings.frameOrnaments.blocks.motif).toBe('fleur_cross');
  });
});
