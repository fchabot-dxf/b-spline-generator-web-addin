/**
 * Fred 2026-12-31: "these presets are only the geometric layout of bricks, they are not supposed to change anything else" and
 * "accents should be separate". A NEW frame preset pick (setFrameBandPreset) changes the bands (frameBandPreset + its layout
 * fields) and nothing else: size, joint width / depth / profile, brick type, Corners, ornament, colours and accents stay as they
 * looked. Only the pick handlers changed (owner: saved boards are not a constraint here).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined) }));

import { initBrickPanel, setFrameBandPreset, selectSet, FRAME_PRESET_KEEPS, FRAME_PRESET_KEEPS_BOARD, FRAME_PRESET_LAYOUT_RESETS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { brickSizeOf, groutWidthOf, boardJointOf, elementEdgeRadius, elementSetId } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { paletteOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><button id="editorDrawerTab-layers">Brick</button>
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickPatternList"></div>
  <label id="brickFrameBandPatternLabel">Band patterns</label><div id="brickFrameBandPatternList"></div>
  <div id="brickSetRow"></div>
  <div id="brickSizeBlock"><label id="brickSizeLabel">Brick size (in)</label>
  <input id="brickSize" type="number" value="0.75"></div>
  <div id="brickGroutWidthRow"><label id="brickGroutWidthLabel">Joint width (in)</label><input id="brickGroutWidth"></div>
  <div id="brickGroutDepthRow"><button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <label id="brickGroutDepthLabel">Joint depth (in)</label><input id="brickGroutDepth"></div>
  <div id="brickBoardLookRow"><div id="brickBoardSetRow"></div><div id="brickBoardColourRow"></div><div id="brickBoardGroutRow"></div></div>
  <div id="brickSidebarNoBricks" style="display:none;"></div><div id="brickStartHint" style="display:none;"></div>
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;
let root;
function setup(over = {}) {
  root = document.createElement('div'); root.innerHTML = FIXTURE; document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {});
  for (const k of ['sizeByElement', 'groutByElement', 'groutDepthByElement', 'groutProfileByElement']) delete P.brickSettings[k];
  Object.assign(P.brickSettings, {
    frameBandPreset: 'plain_stretcher_1', pattern: 'stretcher', frameBandPatterns: ['monk'], frameBandRows: [2], frameBandRidgeAngle: [30],
    brickSizeIn: null, groutWidthIn: null, groutDepthIn: null, edgeByElement: { wall: null, frame: null, brush: null }, // general-size: the board's one size / joint
    colourByElement: {}, frameBandAccents: [1, 0, 2], accentLiftIn: 0.05, frameQuoin: { type: 'long_short', size: 1.5 }, frameCorner: 'x',
    frameOrnamentProfile: 'beveled', frameOrnamentRelief: 0.07, ...over,
  });
  initBrickPanel(); vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });

const look = () => { const s = P.brickSettings; return {
  size: brickSizeOf(s), width: groutWidthOf(s), depth: boardJointOf(s).depthIn, profile: boardJointOf(s).profile,
  edge: elementEdgeRadius(s, 'frame'), colours: paletteOf(s, 'frame'), quoin: s.frameQuoin, corner: s.frameCorner, accents: s.frameBandAccents, lift: s.accentLiftIn,
  orn: [s.frameOrnamentProfile, s.frameOrnamentRelief] }; };

describe('a new frame preset pick changes the band layout and nothing else', () => {
  for (const to of ['dogtooth_band', 'greek_key_mosaic', 'crenellated_battlement', 'arch_keystone']) {
    it(`plain_stretcher_1 -> ${to}: size, joint, corners, ornament, colours, accents, lift all as before; the layout is the new one`, () => {
      setup();
      const before = look();
      expect(FRAME_PRESETS[to]).toBeTruthy();
      setFrameBandPreset(to);
      expect(P.brickSettings.frameBandPreset).toBe(to);
      expect(P.brickSettings.frameBandPatterns).toEqual([]); // the band layout fields reset, as today
      expect(P.brickSettings.frameBandRows).toEqual([]);
      expect(P.brickSettings.frameBandRidgeAngle).toEqual([]);
      expect(look()).toEqual(before);
    });
  }
  it('Dogtooth (a defaultQuoin preset) leaves the Corners pick alone; accents stay keyed by band number', () => {
    setup();
    setFrameBandPreset('dogtooth_band');
    expect(P.brickSettings.frameQuoin).toEqual({ type: 'long_short', size: 1.5 });
    expect(P.brickSettings.frameBandAccents).toEqual([1, 0, 2]);
  });
  it('an explicit board value stays; a value the user typed is not re-frozen', () => {
    setup({ brickSizeIn: 3, groutWidthIn: 0.2 });
    setFrameBandPreset('greek_key_mosaic');
    expect(P.brickSettings.brickSizeIn).toBe(3);
    expect(P.brickSettings.groutWidthIn).toBe(0.2);
  });
  it('a board with no Wall (its size default is the frame preset\'s bestSize): the pick keeps the size it showed', () => {
    const [best] = Object.entries(FRAME_PRESETS).find(([id, b]) => b.bestSize && b.bestSize !== 1.25 && id !== 'plain_stretcher_1');
    setup({ pattern: 'none', frameBandPreset: best, frameBandPatterns: [] });
    const before = brickSizeOf(P.brickSettings);
    expect(before).toBe(FRAME_PRESETS[best].bestSize);
    setFrameBandPreset('single_soldier');
    expect(brickSizeOf(P.brickSettings)).toBe(before);
    expect(P.brickSettings.brickSizeIn).toBe(before); // frozen as the board's own
  });
  it('the declared tables: what the pick keeps, what it resets', () => {
    expect(FRAME_PRESET_KEEPS.map((k) => k.map)).toEqual([]); // (edgeByElement no longer frozen: bricks-ui-cleanup item 4 -- its row went)
    expect(FRAME_PRESET_KEEPS_BOARD.map((k) => k.look)).toEqual(['size', 'groutWidth', 'groutDepth']);
    expect(Object.keys(FRAME_PRESET_LAYOUT_RESETS)).toEqual(['frameBandPatterns', 'frameBandRows', 'frameBandRidgeAngle']);
  });
});

describe('the brick TYPE may follow a preset pick, but the joint and the top stay (Fred 2026-12-31: neither is part of the type)', () => {
  it('Grey stone on Plain, then Zigzag (cannot lay it): the type moves to Red, the joint width / depth / profile do not', () => {
    setup({ frameBandPreset: 'plain_soldier_1', frameBandPatterns: [] });
    selectSet(5, 'generate', ['frame']);
    expect(elementSetId(P.brickSettings, 'frame')).toBe(5);
    const before = look();
    setFrameBandPreset('zigzag_band');
    expect(elementSetId(P.brickSettings, 'frame')).toBe(1); // the type follows the pick, as today
    const after = look();
    expect(after.width).toBe(before.width); expect(after.depth).toBe(before.depth); expect(after.profile).toBe(before.profile);
    // (the edge rounding is not frozen any more: bricks-ui-cleanup item 4, 2027-01-01 -- with its row gone, a pick no longer writes
    // edgeByElement.frame; the edge is the laid set's own shoulder, as on a new board)
  });
});

describe('a brick type picked BY HAND keeps the joint (it no longer takes the new type\u2019s declared joint)', () => {
  for (const [from, to] of [[1, 3], [1, 5], [5, 1]]) {
    it(`type ${from} -> ${to}: joint width, depth, profile as before`, () => {
      setup({ frameBandPreset: 'plain_soldier_1', frameBandPatterns: [] });
      selectSet(from, 'generate', ['frame']);
      const before = look();
      selectSet(to, 'generate', ['frame']);
      expect(elementSetId(P.brickSettings, 'frame')).toBe(to);
      const after = look();
      expect([after.width, after.depth, after.profile]).toEqual([before.width, before.depth, before.profile]);
    });
  }
  it('a joint the user typed is untouched', () => {
    setup({ frameBandPreset: 'plain_soldier_1', frameBandPatterns: [], groutWidthIn: 0.2 });
    selectSet(5, 'generate', ['frame']);
    expect(P.brickSettings.groutWidthIn).toBe(0.2);
  });
});

