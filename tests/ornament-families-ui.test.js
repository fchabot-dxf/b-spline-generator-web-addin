/**
 * ornament-families (Fred 2026-12-31, "Yes" to the mockup .evidence/ornament-families/approved-mockup.png): the Frame card's
 * ORNAMENTS section -- one line per stone family (Blocks, Curve stones, Bands), each shown ONLY when the laid frame has that
 * family, with its laid count; one motif / fill picker (main/icon-select.js mountIconGrid) per line and, for a fill, its Fill
 * scale / Fill border. The Corners picker keeps its shape / size / edge / dressing: its Custom motif rows are gone (one
 * setting, one control). Real lays drawn by the app's own runBricks into a stand-in editor (the roles the lines read are
 * the drawing's), the real Brick panel on top. Fails on stone-fills fcc09265: no Ornaments section, the Corners Custom rows
 * still offer Motif / Fill scale / Fill border.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  // the panel's own re-lays stubbed (a pick is under test, not the lay); the test draws real lays itself (realRunBricks)
  return { ...actual, realRunBricks: actual.runBricks, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
// the undo steps stubbed (each step snapshots the whole P: ~55 MB a control in jsdom -- tests/brick-settings-one-writer.test.js)
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn(),
  takeSnapshot: vi.fn(), ensureUndoBaseline: vi.fn(), recordStep: vi.fn((label, restores, change) => change()), recordBoardStep: vi.fn((label, change) => change()) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js', async (orig) => ({ ...(await orig()),
  withLoadingStageShownFirst: vi.fn((id, fn) => Promise.resolve(fn())) }));

import { initBrickPanel, selectBrickRegion, syncFrameOrnamentsRow } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { realRunBricks, frameBandsOf, frameOrnamentRolesFor, ORNAMENT_ROLE_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { BRICK_EDITOR_ONLY_ATTRS } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { QUOIN_PARAMS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { ornamentRoleCounts } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
import { boardPrimitives, layBoard } from './brick-legacy-board-helpers.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS * 2 });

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

/** A stand-in editor the app's runBricks draws into (as tests/brick-colour-roles.test.js). */
function fakeEditor(W, H) {
  const node = document.createElement('div');
  const wrap = (el) => {
    const api = {
      node: el, type: el.tagName.toLowerCase(), fill: () => api, stroke: () => api,
      attr: (k, v) => { if (v === undefined) return el.getAttribute(k); el.setAttribute(k, String(v)); return api; },
      addClass: (c) => { el.classList.add(c); return api; }, removeClass: (c) => { el.classList.remove(c); return api; },
      hasClass: (c) => el.classList.contains(c), remove: () => { el.remove(); return api; },
    };
    return api;
  };
  const make = (tag) => () => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); node.appendChild(el); return wrap(el); };
  return {
    _draw: {}, _mW: W, _mH: H, _activeLayer: '1', setMode: () => {}, _undoStack: [],
    _layers: [{ id: '0', name: 'Layer 1', visible: true }, { id: '1', name: 'Bricks', holdsBricks: true, visible: true }],
    _sketchLayer: {
      node,
      polygon: (pts) => { const w = make('polygon')(); w.node.setAttribute('points', pts); return w; },
      path: (d) => { const w = make('path')(); w.node.setAttribute('d', d); return w; },
      group: make('g'),
      children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; },
    },
  };
}
const LS_ENDS = { type: 'long_short', size: 1.5, curveEnds: 'on' };
const settingsFor = (preset, frameQuoin, over = {}) => ({ frameBandPreset: preset, frameBandPatterns: [], frameBandRows: [], frameCornerSize: null, frameCorner: null,
  frameBottomEdge: true, frameSills: false, frameQuoin, frameOrnaments: null, pattern: 'none', setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
  sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, seed: 7, ...over });
let root;
/** The board laid for real (drawn into the stand-in editor), then the Brick panel on it, the Frame region shown. */
function setup(preset, frameQuoin, { t = null, W = 9, H = 12, over = {}, draw = true } = {}) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(P.brickSettings, settingsFor(preset, frameQuoin, over));
  const ed = fakeEditor(W, H);
  if (draw) realRunBricks(ed, P.brickSettings, { primitives: boardPrimitives(t, W, H), bands: frameBandsOf(P.brickSettings), templateId: t });
  window.svgEditor = ed;
  initBrickPanel();
  selectBrickRegion('frame');
  syncFrameOrnamentsRow();
  return ed;
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const lines = () => [...document.querySelectorAll('#brickFrameOrnamentsList > .brick-ornament-line')].map((c) => c.id.replace('brickOrnFamily_', ''));
const change = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change')); };

describe('the section: declared where the mockup puts it', () => {
  it('in the Frame\'s More section right after Edit bands, before the Frame lift; its words from the Frame labels', () => {
    const rows = BRICK_TAB_SECTIONS.frame.sections.find((s) => s.rows.includes('brickFrameBandPatternRow')).rows;
    expect(rows.indexOf('brickFrameOrnamentsRow')).toBe(rows.indexOf('brickFrameBandPatternRow') + 1);
    expect(rows.indexOf('brickFrameOrnamentsRow')).toBeLessThan(rows.indexOf('brickLevelRow_frame'));
    expect(HTML.indexOf('id="brickFrameOrnamentsRow"')).toBeGreaterThan(HTML.indexOf('id="brickFrameBandPatternRow"'));
    expect(HTML.indexOf('id="brickFrameOrnamentsRow"')).toBeLessThan(HTML.indexOf('id="brickLevelRow_frame"'));
    expect(ORNAMENTS_ROW).toContain('data-ui-label="ornaments"');
  });
  it('the drawing stamps each frame / arch piece\'s role, editor-only (never in Send or the download)', () => {
    expect(BRICK_EDITOR_ONLY_ATTRS.frame).toContain(ORNAMENT_ROLE_ATTR);
  });
});

describe('a line shows only when the laid frame has that family', () => {
  it('an all-around arch with stones at its curve ends: Blocks, Curve stones, Bands -- each with its laid count', () => {
    const ed = setup('arch_alt_all', LS_ENDS, { t: 'template_11' });
    expect(lines()).toEqual(['blocks', 'curve', 'bands']);
    expect($('brickFrameOrnamentsRow').style.display).toBe('');
    const r = layBoard(P.brickSettings, { templateId: 'template_11', W: 9, H: 12 });
    const counts = ornamentRoleCounts([...r.frameBricks, ...(r.archBricks || [])]);
    const drawn = frameOrnamentRolesFor(ed);
    expect(drawn).toEqual(counts.roles);
    // (curve-end-wider: this board's tight curve ends lay the mitred pair -- the straight stone a Blocks 'curve-end stone' -- where
    // main laid one springer)
    expect($('brickOrnFamily_blocksHint').textContent).toBe(`corner stones, curve-end stones (${counts.families.blocks})`);
    expect($('brickOrnFamily_curveHint').textContent).toBe(`keystone, arch stones, curve-end stones (${counts.families.curve})`); // (the pair's curve stone: Curve stones)
    expect($('brickOrnFamily_bandsHint').textContent).toBe(`arch courses (${counts.families.bands})`);
  });
  it('a plain rectangle with corners: Blocks + Bands', () => {
    setup('three_band', 'long_short');
    expect(lines()).toEqual(['blocks', 'bands']);
    expect($('brickOrnFamily_blocksHint').textContent).toBe('corner stones (4)');
  });
  it('no corners and no arch: Bands only; no bands: the section hidden', () => {
    setup('three_band', null);
    expect(lines()).toEqual(['bands']);
    root.remove();
    setup('none', null);
    expect(lines()).toEqual([]);
    expect($('brickFrameOrnamentsRow').style.display).toBe('none');
  });
  it('nothing drawn yet: the lines the settings would lay (no count)', () => {
    setup('three_band', 'long_short', { draw: false });
    expect(lines()).toEqual(['blocks', 'bands']);
    expect($('brickOrnFamily_blocksHint').textContent).toBe('corner stones');
  });
});

describe('a line\'s picker and its fill rows', () => {
  it('Blocks: None active by default, a fill picked, its Fill scale / Fill border shown and written (28 px touch)', () => {
    setup('three_band', 'long_short');
    expect($('brickOrnFamily_blocks_none').classList.contains('active')).toBe(true);
    expect($('brickOrnFamily_blocksGroup_fills').textContent).toBe('Fills');
    expect($('brickOrnFamily_blocksScale')).toBeNull();
    $('brickOrnFamily_blocks_fill_woven').click();
    expect(P.brickSettings.frameOrnaments).toEqual({ blocks: { motif: 'fill_woven' } });
    const scale = $('brickOrnFamily_blocksScale'), border = $('brickOrnFamily_blocksBorder');
    for (const el of [scale, border, $('brickOrnFamily_blocksScaleSlider'), $('brickOrnFamily_blocksBorderSlider')]) expect(parseInt(el.style.minHeight, 10), el.id).toBeGreaterThanOrEqual(28);
    expect(border.placeholder).toBe('auto');
    change($('brickOrnFamily_blocksScaleSlider'), 0.5);
    expect(P.brickSettings.frameOrnaments.blocks).toEqual({ motif: 'fill_woven', scale: 0.5 });
    change($('brickOrnFamily_blocksBorder'), 0);
    expect(P.brickSettings.frameOrnaments.blocks.border).toBe(0);
    change($('brickOrnFamily_blocksBorder'), '');
    expect(P.brickSettings.frameOrnaments.blocks).toEqual({ motif: 'fill_woven', scale: 0.5 });
    // a regular motif: the fill rows go; None: the pick goes
    $('brickOrnFamily_blocks_bold_rosette').click();
    expect($('brickOrnFamily_blocksScale')).toBeNull();
    $('brickOrnFamily_blocks_none').click();
    expect(P.brickSettings.frameOrnaments).toBe(null);
  });
  it('Bands: From preset is the default and shows; None takes the preset off; From preset again = no pick', () => {
    setup('three_band', null);
    expect($('brickOrnFamily_bands_preset').classList.contains('active')).toBe(true);
    expect($('brickOrnFamily_bandsTriggerName').textContent).toBe('From preset');
    $('brickOrnFamily_bands_none').click();
    expect(P.brickSettings.frameOrnaments).toEqual({ bands: { motif: 'none' } });
    $('brickOrnFamily_bands_egg_dart').click(); // a strip: Bands offers them
    expect(P.brickSettings.frameOrnaments).toEqual({ bands: { motif: 'egg_dart' } });
    $('brickOrnFamily_bands_preset').click();
    expect(P.brickSettings.frameOrnaments).toBe(null);
  });
  it('every tile a finger can hit (28 px)', () => {
    setup('arch_alt_all', LS_ENDS, { t: 'template_11' });
    const tiles = [...document.querySelectorAll('#brickFrameOrnamentsList button[id^="brickOrnFamily_"]')].filter((b) => !b.id.endsWith('Trigger'));
    expect(tiles.length).toBeGreaterThan(60);
    for (const b of tiles) expect(parseInt(b.style.minHeight || b.style.height, 10), b.id).toBeGreaterThanOrEqual(28);
  });
});

describe('no overlapping controls: Blocks replaced the Corners motif rows', () => {
  it('the Corners parameters hold no motif, profile, relief or fill row; the Face grid no Motif', () => {
    for (const k of ['motif', 'motifProfile', 'motifRelief', 'motifScale', 'motifBorder']) expect(QUOIN_PARAMS[k], k).toBeUndefined();
    expect(QUOIN_PARAMS.face.values).not.toContain('motif');
  });
  it('with Corners Custom and all three lines shown, every visible control of the two rows writes its own field', () => {
    setup('arch_alt_all', LS_ENDS, { t: 'template_11' });
    $('brickFrameQuoin_custom').click();
    syncFrameOrnamentsRow();
    for (const k of ['motif', 'motifProfile', 'motifRelief', 'motifScale', 'motifBorder']) expect($(`brickFrameQuoinParam_${k}`), k).toBeNull();
    expect($('brickFrameQuoinParam_face_motif')).toBeNull();
    $('brickOrnFamily_blocks_fill_diaper').click(); // the fill rows shown too
    const flat = (o, pre = '', out = {}) => { if (o && typeof o === 'object') { for (const [k, v] of Object.entries(o)) flat(v, pre ? `${pre}.${k}` : k, out); } else out[pre] = JSON.stringify(o); return out; };
    const writers = {};
    // (the Ornaments row: each line's first tiles of each kind and its inputs -- every tile re-syncs all three lines)
    // (a sample of each row: every Corners write re-renders its tile icons -- MEASURED ~110 MB held each in happy-dom, an OOM
    // over all ~25 -- so its Custom size, count, curve ends, relief, edge and face; the Ornaments row: each line's first tiles
    // of each kind and its inputs. tests/brick-settings-one-writer.test.js actuates every declared row in full)
    const CORNERS = /^brickFrameQuoinParam_(sizeSlider|stones|curveEnds_off|relief_flush|edge_chamfer|face_tooled)$/;
    const sample = (e) => (e.id.startsWith('brickFrameQuoin') ? CORNERS.test(e.id) : !e.id.startsWith('brickOrnFamily_') || e.tagName === 'INPUT' || /_(none|preset|bold_rosette|egg_dart|fill_diaper|fill_dots)$/.test(e.id));
    const act = (rowId) => {
      const ids = [...$(rowId).querySelectorAll('button[id], input[id]')].filter((e) => !e.id.endsWith('Trigger') && e.id !== 'brickFrameQuoinGenerate' && sample(e)).map((e) => e.id);
      for (const id of ids) {
        const el = $(id);
        if (!el || el.classList.contains('active')) continue;
        const before = flat(JSON.parse(JSON.stringify(P.brickSettings)));
        if (el.tagName === 'INPUT') change(el, el.type === 'range' ? el.max : 0.1); else el.click();
        const after = flat(JSON.parse(JSON.stringify(P.brickSettings)));
        for (const p of new Set([...Object.keys(before), ...Object.keys(after)])) if (before[p] !== after[p]) (writers[p.split('.').slice(0, 2).join('.')] ||= new Set()).add(rowId);
      }
    };
    act('brickFrameQuoinRow');
    act('brickFrameOrnamentsRow');
    const both = Object.entries(writers).filter(([, rows]) => rows.size > 1).map(([p]) => p);
    expect(both).toEqual([]);
    expect(Object.keys(writers).some((p) => p.startsWith('frameOrnaments.'))).toBe(true);
    expect(Object.keys(writers).filter((p) => /^frameQuoin\.motif/.test(p))).toEqual([]);
  });
});
