/**
 * corners-resync (Fred 2026-12-31/2027-01-01, picked Custom in Corners, refreshed: the Corners row and its settings were gone,
 * in Full too, while the frame still laid its corner stones and frameQuoin still held the pick). After a load the
 * brickSettingsRestored sync (main/brick-panel.js syncFrameQuoinRow) ran while the editor's frame geometry was not settled --
 * the board had no slots, so the row hid -- and nothing read it again. The rows now re-read when the editor's layers change.
 * Measured through the app's own path: a real frame-template board size arriving after the restore's first sync.
 * FAILS on origin/main: the row stays hidden after the editor's layers-changed.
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
vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div>
  <div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  <div id="brickFrameQuoinRow" style="display:none;"><div id="brickFrameQuoinList"></div><div id="brickFrameQuoinParams"></div></div>
  <div id="brickFrameBottomEdgeRow" style="display:none;"></div>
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
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });

describe('the Corners row after a load whose first sync saw no frame', () => {
  it.each(['plain_soldier_2'])('%s + a Custom pick: hidden while the board is unsettled, shown once the editor reports its layers', async (preset) => {
    root = document.createElement('div');
    root.innerHTML = FIXTURE;
    document.body.appendChild(root);
    // the editor right after a load: its layers are up but its board is not sized yet
    const editor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [], _mW: 0, _mH: 0 };
    window.svgEditor = editor;
    vi.stubGlobal('requestAnimationFrame', (fn) => { setTimeout(fn, 0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    Object.assign(P.brickSettings, { frameBandPreset: preset, frameBandPatterns: [], frameBandRows: [], frameCornerSize: null, frameQuoin: { type: 'custom', size: 1.25 }, frameCorner: null, frameBottomEdge: true, frameSills: false });
    initBrickPanel();
    selectBrickRegion('frame');
    document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // the load's own sync, on the unsettled board
    expect($('brickFrameQuoinRow').style.display).toBe('none');
    editor._mW = 9; editor._mH = 12; // the frame settles ...
    document.dispatchEvent(new CustomEvent('editorLayersChanged', { detail: { editor, layers: editor._layers } })); // ... and the editor says so
    await new Promise((r) => setTimeout(r, 20));
    expect($('brickFrameQuoinRow').style.display).toBe('');
    expect($('brickFrameQuoinTriggerName').textContent).toBe('Custom');
    expect($('brickFrameQuoinParam_size')).toBeTruthy();
    // a burst of events is one re-read: the row stays as it is
    for (let i = 0; i < 20; i++) document.dispatchEvent(new CustomEvent('editorLayersChanged', { detail: { editor, layers: editor._layers } }));
    await new Promise((r) => setTimeout(r, 20));
    expect($('brickFrameQuoinRow').style.display).toBe('');
  });
});

