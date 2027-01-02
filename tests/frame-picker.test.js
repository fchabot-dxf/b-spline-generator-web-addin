/**
 * Brick frame redo (Fred 2026-12-26, "Build it"; BRICK-FRAME-SPEC.md section 5): the Brick frame picker is None + 5 presets
 * (library.js FRAME_PICKER), each with its options as segmented rows, all driven by the ONE saved key frameBandPreset.
 * An id no option names (a preset from before) stays declared and lays as before; it shows as "Older preset" while a board
 * uses it and is hidden otherwise. A new preset pick drops the bands' own style and courses (FRAME_PRESET_DROPS).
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

import { FRAME_PICKER, FRAME_PRESETS, framePickOf, framePickPreset, QUOIN_LEGACY } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { initBrickPanel, selectBrickRegion, setFrameBandPattern, FRAME_PRESET_DROPS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { EASY_TIER } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { layBoard, layDigest } from './brick-legacy-board-helpers.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS });

// every id that existed before the redo: the ones the T2 4x6 saved-board pin was taken on
const BEFORE = [...new Set(Object.keys(JSON.parse(readFileSync('tests/fixtures/frame-preset-saved-boards.json', 'utf8')))
  .filter((k) => k.startsWith('T2 4x6 ')).map((k) => k.split(' ')[2]))];

describe('the picker table', () => {
  it('is None + Plain + each look as its own tile + Arch + Arch head + its variants; the Quoin tile left for the Corners picker (Fred 2026-12-28)', () => {
    expect(FRAME_PICKER.map((e) => [e.id, e.label, e.axes.map((a) => `${a.label}: ${a.labels.join('/')}`).join(' x ')])).toEqual([
      ['none', 'None', ''],
      ['plain', 'Plain', 'Bands: 1/2/3 x Style: Stretcher/Soldier/Header'],
      ['apron', 'Apron', ''],
      ['twin', 'Twin soldier', ''],
      ['english', 'English', ''],
      ['dentil', 'Dentil', ''],
      ['zigzag', 'Zigzag', ''],
      ['diaper', 'Diaper', ''],
      ['chequer', 'Chequer', ''], // frame-bands-abc (owner 2026-12-28)
      ['dogtooth', 'Dogtooth', ''],
      ['bullnose', 'Bullnose', ''],
      ['arch', 'Arch', ''],
      ['arch_head', 'Arch head', ''], // Fred 2026-12-28 ("C Arch head"; its own tile, one look: no Look row, as the Arch)
      // Fred 2026-12-28 (arch types round 2): one tile each, no option row
      ['arch_alt', 'Alternating arch', ''], ['arch_gauged', 'Gauged arch', ''], ['arch_banded', 'Banded arch', ''], ['arch_stepped', 'Stepped arch', ''], ['arch_bead', 'Bead arch', ''],
      // Fred 2026-12-29 (all-around frames, all seven): one tile each, after the arches, no option row
      ['arch_all', 'Arch all around', ''], ['arch_head_all', 'Arch head all around', ''], ['arch_alt_all', 'Alternating arch all around', ''],
      ['arch_gauged_all', 'Gauged arch all around', ''], ['arch_banded_all', 'Banded arch all around', ''], ['arch_stepped_all', 'Stepped arch all around', ''],
      ['arch_bead_all', 'Bead arch all around', ''],
      // Fred 2026-12-28 (ornamental tiles, "Build: frame + corners first"): the Ornamental band family, one tile per look
      ['ornamental', 'Ornamental', ''], ['ornamental_bold', 'Ornamental bold', ''], // (Ornamental beveled left 2027-01-01: bold + Beveled)
    ]);
    expect(Object.fromEntries(FRAME_PICKER.map((e) => [e.id, e.options.map((o) => o.preset)]))).toEqual({
      none: ['none'],
      plain: ['plain_stretcher_1', 'plain_stretcher_2', 'plain_stretcher_3', 'plain_soldier_1', 'plain_soldier_2', 'plain_soldier_3', 'plain_header_1', 'plain_header_2', 'plain_header_3'],
      apron: ['craftsman_apron'], twin: ['double_soldier'], english: ['english_frame'],
      dentil: ['crenellated_battlement'], zigzag: ['zigzag_band'], diaper: ['diaper_lattice'],
      chequer: ['chequer_band'],
      dogtooth: ['dogtooth_band'], bullnose: ['bullnose_band'], // brick-turned-units (Fred 2026-12-28)
      arch: ['arch_keystone'],
      arch_head: ['arch_head'],
      arch_alt: ['arch_alt'], arch_gauged: ['arch_gauged'], arch_banded: ['arch_banded'], arch_stepped: ['arch_stepped'], arch_bead: ['arch_bead'],
      arch_all: ['arch_keystone_all'], arch_head_all: ['arch_head_all'], arch_alt_all: ['arch_alt_all'], arch_gauged_all: ['arch_gauged_all'],
      arch_banded_all: ['arch_banded_all'], arch_stepped_all: ['arch_stepped_all'], arch_bead_all: ['arch_bead_all'],
      ornamental: ['ornamental_band'], ornamental_bold: ['ornamental_band_bold'],
    });
  });
  it('every id the picker could lay before (all 20 options) still resolves: 17 to their own tile, the 3 Quoin ones to an older preset the quoin-picker migration moves', () => {
    const before = ['none', ...['stretcher', 'soldier', 'header'].flatMap((st) => [1, 2, 3].map((n) => `plain_${st}_${n}`)), 'craftsman_apron', 'double_soldier', 'english_frame',
      'crenellated_battlement', 'zigzag_band', 'diaper_lattice', 'arch_keystone'];
    expect(before.length).toBe(17);
    for (const id of before) {
      const { entry, option, legacy } = framePickOf(id);
      expect(entry, id).toBeTruthy();
      expect(legacy, id).toBe(false);
      expect(framePickPreset(entry.id, option), id).toBe(id);
    }
    for (const n of [1, 2, 3]) {
      const id = `plain_soldier_${n}_quoin`;
      expect(framePickOf(id).legacy, id).toBe(true);
      expect(FRAME_PRESETS[id], id).toBeTruthy(); // still declared: it lays as before
      expect(QUOIN_LEGACY[id], id).toBe(`plain_soldier_${n}`); // a saved board on it moves to Plain + the Corners pick (app-init MIGRATIONS 'quoin-picker')
    }
  });
  it('every option lays a declared preset: Plain bands are explicit, mitred courses; Quoin is them with corner stones', () => {
    for (const e of FRAME_PICKER) for (const o of e.options) expect(FRAME_PRESETS[o.preset], o.preset).toBeTruthy();
    for (const style of ['stretcher', 'soldier', 'header']) for (const n of [1, 2, 3]) {
      const bands = FRAME_PRESETS[`plain_${style}_${n}`];
      expect(bands.length).toBe(n);
      expect(bands.every((b) => b.rows === 1 && !b.motif && !b.cornerStyle)).toBe(true);
      expect(bands.bestSize).toBe(0.5);
    }
    for (const n of [1, 2, 3]) expect(FRAME_PRESETS[`plain_soldier_${n}_quoin`].every((b) => b.cornerStyle === 'block')).toBe(true);
  });
  it('every id from before the redo is an option or an older preset, and still declared', () => {
    expect(BEFORE.length).toBeGreaterThan(40);
    for (const id of BEFORE) {
      const pick = framePickOf(id);
      expect(!!pick.entry || pick.legacy, id).toBe(true);
      expect(FRAME_PRESETS[id], id).toBeTruthy();
    }
    expect(framePickOf('single_soldier').legacy).toBe(true);
    expect(framePickOf('crenellated_battlement').entry.id).toBe('dentil');
  });
  it('a pick of an entry keeps a shared axis (Bands) and starts the rest on its declared start', () => {
    expect(framePickPreset('plain', { bands: 2 })).toBe('plain_soldier_2');
    expect(framePickPreset('dentil', { bands: 2 })).toBe('crenellated_battlement');
  });
  it('a board saved with no frameBandPreset still lays Soldier (single_soldier)', () => {
    const s = { setIds: { wall: 1, frame: 1, brush: 1 }, sizeByElement: { wall: null, frame: 0.75, brush: null }, seed: 1, suppression: 0, clumping: 0, pattern: 'stretcher' };
    expect(frameBandsOf(s)).toEqual(FRAME_PRESETS.single_soldier.map((b) => ({ ...b })));
    expect(layDigest(layBoard(s))).toBe(layDigest(layBoard({ ...s, frameBandPreset: 'single_soldier' })));
  });
});

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  <div id="brickFrameQuoinRow" style="display:none;"><div id="brickFrameQuoinList"></div><div id="brickFrameQuoinParams"></div></div>
  <div id="brickFrameBottomEdgeRow" style="display:none;"><div class="relief-toggle"><button type="button" class="relief-toggle-btn active" id="brickFrameBottomEdge_on">On</button><button type="button" class="relief-toggle-btn" id="brickFrameBottomEdge_off">Off</button></div><div id="brickFrameSillsRow" style="display:none;"><div id="brickFrameSillSizeRow" style="display:none;"><input type="range" id="brickFrameSillSizeSlider" min="0" max="2.2" step="0.05"><input type="number" id="brickFrameSillSize"></div></div></div>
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
const BOARD_9X12 = { _mW: 9, _mH: 12 }; // a real board size: the Corners row reads the frame's own corners off it
const TILES = ['none', 'plain', 'apron', 'twin', 'english', 'dentil', 'zigzag', 'diaper', 'chequer', 'dogtooth', 'bullnose', 'arch', 'arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead',
  'arch_all', 'arch_head_all', 'arch_alt_all', 'arch_gauged_all', 'arch_banded_all', 'arch_stepped_all', 'arch_bead_all', 'ornamental', 'ornamental_bold'];
const chips = () => [...document.querySelectorAll('#brickFramePresetList [id^="brickFramePreset_"]')].map((b) => b.id.replace('brickFramePreset_', ''));

describe('the Frame card', () => {
  it('lists the 27 tiles, the board’s own active, its options as segmented rows', () => {
    setup('plain_soldier_2');
    expect(chips()).toEqual(TILES);
    expect($('brickFramePreset_plain').classList.contains('active')).toBe(true);
    expect($('brickFramePresetTriggerName').textContent).toBe('Plain');
    expect([...document.querySelectorAll('#brickFrameOptionsList .relief-toggle')].map((g) => g.id)).toEqual(['brickFrameOptionGroup_bands', 'brickFrameOptionGroup_style']);
    expect($('brickFrameOption_bands_2').classList.contains('active')).toBe(true);
    expect($('brickFrameOption_style_soldier').classList.contains('active')).toBe(true);
    $('brickFrameOption_style_header').click();
    expect(P.brickSettings.frameBandPreset).toBe('plain_header_2');
    $('brickFrameOption_bands_3').click();
    expect(P.brickSettings.frameBandPreset).toBe('plain_header_3');
    expect($('brickFramePreset_quoin')).toBeNull(); // the corners are their own picker now (Corners)
  });
  it('a look is its own tile: Mixed/Raised/Arch have no Look row, a pick lays that preset, an active look shows its own name', () => {
    setup('plain_soldier_1');
    for (const [tile, preset, name] of [['apron', 'craftsman_apron', 'Apron'], ['twin', 'double_soldier', 'Twin soldier'], ['english', 'english_frame', 'English'],
      ['dentil', 'crenellated_battlement', 'Dentil'], ['zigzag', 'zigzag_band', 'Zigzag'], ['diaper', 'diaper_lattice', 'Diaper'], ['chequer', 'chequer_band', 'Chequer'],
      ['dogtooth', 'dogtooth_band', 'Dogtooth'], ['bullnose', 'bullnose_band', 'Bullnose'], ['arch', 'arch_keystone', 'Arch']]) {
      $(`brickFramePreset_${tile}`).click();
      expect(P.brickSettings.frameBandPreset, tile).toBe(preset);
      expect($(`brickFramePreset_${tile}`).classList.contains('active'), tile).toBe(true);
      expect($('brickFramePresetTriggerName').textContent, tile).toBe(name);
      expect(document.querySelector('#brickFrameOptionsList .relief-toggle'), tile).toBeNull();
      if (!tile.startsWith('arch')) expect($('brickFrameOptionsRow').style.display, tile).toBe('none'); // the arch may show its why-not note
    }
    $('brickFramePreset_plain').click();
    expect($('brickFrameOptionsRow').style.display).toBe('');
  });
  it('an older preset shows as "Older preset: <name>" while the board uses it, and is gone once another is picked', () => {
    setup('single_soldier');
    expect(chips()).toEqual([...TILES, 'single_soldier']);
    expect($('brickFramePreset_single_soldier').classList.contains('active')).toBe(true);
    expect($('brickFramePresetTriggerName').textContent).toBe('Older preset: Soldier');
    expect($('brickFrameOptionsRow').style.display).toBe('none');
    expect(P.brickSettings.frameBandPreset).toBe('single_soldier'); // showing it never rewrites the board
    $('brickFramePreset_dentil').click();
    expect(P.brickSettings.frameBandPreset).toBe('crenellated_battlement');
    expect(chips()).toEqual(TILES);
  });
  it('a new preset pick drops the bands’ own style and courses (no "monk" carried to the next preset)', () => {
    expect(FRAME_PRESET_DROPS.frameBandPatterns()).toEqual([]);
    expect(FRAME_PRESET_DROPS.frameBandRows()).toEqual([]);
    setup('crenellated_battlement');
    setFrameBandPattern(0, 'monk');
    P.brickSettings.frameBandRows = [2];
    expect($('brickFramePresetTriggerName').textContent).toBe('Dentil · custom');
    $('brickFramePreset_apron').click();
    expect(P.brickSettings.frameBandPreset).toBe('craftsman_apron');
    expect(P.brickSettings.frameBandPatterns).toEqual([]);
    expect(P.brickSettings.frameBandRows).toEqual([]);
  });
  it('Edit bands: a band’s courses write frameBandRows and the chip reads "<preset> · custom"', () => {
    setup('plain_stretcher_2');
    const rows = $('brickFrameBandRows_1');
    expect(rows.value).toBe('1');
    rows.value = '3';
    rows.dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameBandRows).toEqual([undefined, 3]);
    expect(frameBandsOf(P.brickSettings)[1].rows).toBe(3);
    expect($('brickFramePresetTriggerName').textContent).toBe('Plain · custom');
  });
  it('Corners (Fred 2026-12-28): its own picker on any band frame -- a named type writes frameQuoin, its size row writes { type, size }, None clears it', () => {
    setup('plain_soldier_2', {}, BOARD_9X12);
    expect($('brickFrameQuoinRow').style.display).toBe('');
    expect([...document.querySelectorAll('#brickFrameQuoinList [id^="brickFrameQuoin_"]')].map((b) => b.id.replace('brickFrameQuoin_', '')))
      .toEqual(['none', 'plain', 'long_short', 'raised', 'rusticated', 'bevelled', 'cushion', 'custom', 'generate']); // (Rosette: the Ornaments' Blocks pick, ornament-families)
    expect($('brickFrameQuoin_none').classList.contains('active')).toBe(true);
    expect($('brickFrameQuoinTriggerName').textContent).toBe('None');
    expect($('brickFrameQuoinParams').querySelector('input')).toBeNull(); // None: no rows
    expect(frameBandsOf(P.brickSettings).some((b) => b.cornerStyle === 'block')).toBe(false);
    $('brickFrameQuoin_long_short').click();
    expect(P.brickSettings.frameQuoin).toBe('long_short');
    expect($('brickFrameQuoinTriggerName').textContent).toBe('Long & short');
    // quoin-layout (Fred 2026-12-30, "add it as a slider, from 1 to 1.5x"): the Corner size row is the slider pair over Long &
    // short's own declared range (QUOIN_TYPES.long_short.ranges.size), its default 1.5
    expect([...$('brickFrameQuoinParams').querySelectorAll('input')].map((i) => i.id)).toEqual(['brickFrameQuoinParam_sizeSlider', 'brickFrameQuoinParam_size']);
    expect([$('brickFrameQuoinParam_sizeSlider').type, $('brickFrameQuoinParam_sizeSlider').min, $('brickFrameQuoinParam_sizeSlider').max, $('brickFrameQuoinParam_sizeSlider').step]).toEqual(['range', '1', '1.5', '0.05']);
    expect($('brickFrameQuoinParam_size').value).toBe('1.5');
    expect($('brickFrameQuoinParam_sizeSlider').value).toBe('1.5');
    $('brickFrameQuoinParam_sizeSlider').value = '1.25';
    $('brickFrameQuoinParam_sizeSlider').dispatchEvent(new Event('input'));
    expect($('brickFrameQuoinParam_size').value).toBe('1.25'); // the box follows the drag
    expect(P.brickSettings.frameQuoin).toBe('long_short'); // (written on release only)
    $('brickFrameQuoinParam_sizeSlider').dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', size: 1.25 });
    const bands = frameBandsOf(P.brickSettings);
    expect(bands.map((b) => b.cornerStyle || null)).toEqual(['block', null]); // option B: ONE stone over both bands (band 0 carries it)
    expect(bands[0].quoinScale).toBe(1.25);
    $('brickFrameQuoin_none').click();
    expect(P.brickSettings.frameQuoin).toBeNull();
    expect(P.brickSettings.frameBandPreset).toBe('plain_soldier_2'); // the frame is untouched by a Corners pick
  });
  it('Corners slider (quoin-layout): a saved Long & short at 2 (outside 1-1.5) keeps its value -- shown as it is, written only when moved', () => {
    setup('plain_soldier_2', { frameQuoin: { type: 'long_short', size: 2 } }, BOARD_9X12);
    expect($('brickFrameQuoinParam_size').value).toBe('2'); // the box reads the board's own value
    expect($('brickFrameQuoinParam_sizeSlider').value).toBe('1.5'); // the slider at its end stop
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', size: 2 }); // never clamped on load
    expect(frameBandsOf(P.brickSettings)[0].quoinScale).toBe(2);
    $('brickFrameQuoinParam_sizeSlider').value = '1.4';
    $('brickFrameQuoinParam_sizeSlider').dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', size: 1.4 }); // the user's move writes it
  });
  it('Corners slider: every named type\'s Corner size is the same slider, over the parameter\'s own range unless the type declares one', () => {
    setup('plain_soldier_2', {}, BOARD_9X12);
    $('brickFrameQuoin_raised').click();
    expect([$('brickFrameQuoinParam_sizeSlider').type, $('brickFrameQuoinParam_sizeSlider').min, $('brickFrameQuoinParam_sizeSlider').max, $('brickFrameQuoinParam_sizeSlider').step]).toEqual(['range', '1', '4', '0.25']);
    expect($('brickFrameQuoinParam_size').value).toBe('1.75');
  });
  it('Corners Custom shows every parameter row (risk note, detection only); Generate stores its seed and every parameter', () => {
    setup('plain_soldier_1', {}, BOARD_9X12);
    $('brickFrameQuoin_custom').click();
    expect(P.brickSettings.frameQuoin.type).toBe('custom');
    for (const id of ['brickFrameQuoinParam_size', 'brickFrameQuoinParam_shape', 'brickFrameQuoinParam_edge', 'brickFrameQuoinParam_face', 'brickFrameQuoinParam_stones'])
      expect($(id), id).toBeTruthy();
    // accent-lift-only (Fred 2027-01-01, "remove the toggle then only keep the accent lift slider"): no Relief row, no level
    // button anywhere on the card -- a stone is an accent, the one Accent lift (General) raises or sinks it
    expect($('brickFrameQuoinParam_relief')).toBeNull();
    expect([...document.querySelectorAll('[id^="brickFrameQuoinParam_"]')].map((e) => e.id).filter((id) => /_(raised|flush|recessed)$/.test(id))).toEqual([]);
    expect($('brickFrameQuoinParam_wrap')).toBeNull(); // the L wrap is kept for older boards only
    $('brickFrameQuoinParam_edge_vjoint').click();
    expect(P.brickSettings.frameQuoin).toMatchObject({ type: 'custom', edge: 'vjoint' });
    $('brickFrameQuoinParam_edgeIn').value = '0.02';
    $('brickFrameQuoinParam_edgeIn').dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameQuoin.edgeIn).toBe(0.02); // allowed: Custom reaches every combination ...
    expect($('brickFrameQuoinNote').style.display).toBe(''); // ... and says what may break
    expect($('brickFrameQuoinNote').textContent).toMatch(/V/);
    $('brickFrameQuoinGenerate').click();
    const gen = P.brickSettings.frameQuoin;
    expect(gen.type).toBe('generated');
    expect(Number.isInteger(gen.seed)).toBe(true);
    for (const k of ['size', 'shape', 'stones', 'edge', 'face']) expect(gen[k], k).not.toBeUndefined();
    expect('relief' in gen).toBe(false); // (accent-lift-only: no relief stored)
    expect($('brickFrameQuoinTriggerName').textContent).toBe(`Generated #${gen.seed}`);
    expect($('brickFrameQuoin_generate').classList.contains('active')).toBe(true);
    expect($('brickFrameQuoinNote').style.display).toBe('none'); // Generate hands out risk-free draws
  });
  it('an older board\'s L wrap stays while it keeps its frame; a new frame pick lays the stone as a new board does (B)', () => {
    setup('single_soldier', { frameQuoin: { type: 'plain', size: null, wrap: 'L' } }, BOARD_9X12);
    expect($('brickFrameQuoinTriggerName').textContent).toBe('Plain');
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'plain', size: null, wrap: 'L' }); // showing it never rewrites the board
    $('brickFramePreset_plain').click();
    $('brickFrameOption_bands_2').click();
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'plain', size: null });
    expect(frameBandsOf(P.brickSettings).map((b) => b.cornerStyle || null)).toEqual(['block', null]);
  });
  it('Corners hides on a frame that lays no band (None)', () => {
    setup('plain_soldier_1', {}, BOARD_9X12);
    $('brickFramePreset_none').click();
    expect($('brickFrameQuoinRow').style.display).toBe('none');
  });
  it('Bottom edge (Fred 2026-12-27, portal look): shown while the preset lays bands, writes frameBottomEdge, keeps it across presets', () => {
    setup('plain_soldier_1');
    expect($('brickFrameBottomEdgeRow').style.display).toBe('');
    expect($('brickFrameBottomEdge_on').classList.contains('active')).toBe(true);
    $('brickFrameBottomEdge_off').click();
    expect(P.brickSettings.frameBottomEdge).toBe(false);
    expect($('brickFrameBottomEdge_off').classList.contains('active')).toBe(true);
    expect($('brickFrameBottomEdge_on').classList.contains('active')).toBe(false);
    $('brickFramePreset_apron').click(); // a whole-frame choice: a new preset keeps it
    expect(P.brickSettings.frameBottomEdge).toBe(false);
    $('brickFramePreset_arch').click(); // Arch + keystone (Fred 2026-12-27, "open the arch too"): the row stays, the arch opens
    expect($('brickFrameBottomEdgeRow').style.display).toBe('');
    expect(P.brickSettings.frameBottomEdge).toBe(false);
    $('brickFramePreset_none').click();
    expect($('brickFrameBottomEdgeRow').style.display).toBe('none');
    $('brickFramePreset_plain').click();
    expect($('brickFrameBottomEdgeRow').style.display).toBe('');
    $('brickFrameBottomEdge_on').click();
    expect(P.brickSettings.frameBottomEdge).toBe(true);
  });
  it('Sill size (Fred 2026-12-27 sills, bricks-ui-cleanup item 13: ONE Sill size, 0 = no sill): shown only while the bottom edge is off', () => {
    setup('plain_soldier_1');
    expect($('brickFrameSillsRow').style.display).toBe('none');
    expect($('brickFrameSills')).toBeNull(); // (the Sills box merged into the size)
    $('brickFrameBottomEdge_off').click();
    expect($('brickFrameSillsRow').style.display).toBe('');
    expect($('brickFrameSillSizeRow').style.display).toBe('');
    expect($('brickFrameSillSize').value).toBe('0'); // a new board: no sill
    $('brickFrameSillSize').value = '1.3';
    $('brickFrameSillSize').dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameSills).toBe(true);
    expect(P.brickSettings.frameSillSizeIn).toBe(1.3);
    $('brickFramePreset_arch').click();
    expect($('brickFrameSillsRow').style.display).toBe('');
    expect($('brickFrameSillSize').value).toBe('1.3');
    $('brickFrameBottomEdge_on').click();
    expect($('brickFrameSillsRow').style.display).toBe('none');
    expect(P.brickSettings.frameSills).toBe(true); // kept for the next portal; the lay reads it only with the edge off
  });
  it('Easy shows the preset, its options, the Corners and the Bottom edge (with the Set; the brick size is General\'s, Easy there)', () => {
    // (the Bricks regroup, Fred 2026-12-28: the frame's choice heads the Frame layer's Bricks section, then its Set and size;
    // the quoin system: the Corners picker replaced the Corner size)
    const bricks = BRICK_TAB_SECTIONS.frame.sections.find((s) => s.id === 'bricks');
    // (the frame's Accent lift moved to General's Bricks, settings-overlap: one Accent lift for every layer's accents)
    // (the ONE tier table, EASY_TIER: one-more-toggle, Fred 2027-01-01 -- Ornaments and the Corners are Easy rows too)
    const easy = bricks.rows.filter((r) => EASY_TIER[r] === 'easy');
    expect(easy.filter((r) => r !== 'brickSharedSet').slice(0, 4)).toEqual(['brickFramePresetRow', 'brickFrameOptionsRow', 'brickFrameQuoinRow', 'brickFrameBottomEdgeRow']);
    expect(easy).toContain('brickFrameOrnamentsRow');
    expect(bricks.rows).not.toContain('brickFrameAccentLiftRow');
    expect(easy).toEqual(expect.arrayContaining(['brickSharedSet']));
    // general-size (Fred 2027-01-01): the board's one size, General's Bricks, Easy
    expect(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'bricks').rows).toContain('brickSizeBlock');
    expect(EASY_TIER.brickSizeBlock).toBe('easy');
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    for (const id of ['brickFrameOptionsRow', 'brickFrameOptionsList', 'brickFrameQuoinRow', 'brickFrameQuoinList', 'brickFrameQuoinParams', 'brickFrameBottomEdgeRow', 'brickFrameBottomEdge_on', 'brickFrameBottomEdge_off', 'brickFrameSillsRow', 'brickFrameSillSize', 'brickAccentLiftRow', 'brickAccentLift']) expect(html).toContain(`id="${id}"`);
    expect(html).not.toContain('id="brickFrameAccentLiftRow"');
    expect(html).not.toContain('id="brickFrameSills"'); // bricks-ui-cleanup item 13: merged into the Sill size
  });
});
