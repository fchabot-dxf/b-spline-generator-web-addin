/**
 * Bricks UI cleanup (2027-01-01; the owner's rulings "one setting, one place" and "this feels like the app babysitting me",
 * the scout's findings in bricks-ui-scout/findings.md): useless, duplicate and second-guessing brick controls go. On the REAL
 * palette markup and the REAL brick panel (the lay stubbed: the controls are under test here; the lays each change must keep
 * are pinned in the tests named per item). Each describe FAILS on origin/main 62819623.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined), setDetailSettled: vi.fn(() => true) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, BRICK_LAID_ATTR, BRICK_RECORD_KINDS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const NEW = () => clone(DEFAULT.brickSettings);
/** on screen: the node and every ancestor up to the body displayed */
const onScreen = (id) => { for (let e = $(id); e && e !== document.body; e = e.parentElement) if (e.style.display === 'none') return false; return !!$(id); };
const load = (settings) => {
  P.brickSettings = settings;
  document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // what a loaded board / an undo sends (main/app-init.js)
};

let saved;
beforeAll(() => {
  saved = P.brickSettings;
  P.brickSettings = NEW();
  localStorage.clear();
  document.body.innerHTML = BODY;
  const sketch = document.createElement('div');
  sketch.innerHTML = '<svg><polygon data-brick-gen="1" data-brick="wall" data-layer="3" points="0,0 1,0 1,0.5 0,0.5"></polygon></svg>';
  window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 }],
    _activeLayer: '3', _sketchLayer: { node: sketch.firstChild, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  BP.initBrickPanel();
  BP.selectBrickRegion('wall');
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('item 4: the retired Edge rounding row is gone for good', () => {
  it('no Edge rounding row in the page', () => {
    expect($('brickEdgeTaperRow')).toBeNull();
    expect($('brickEdgeTaper')).toBeNull();
  });
  it('a frame preset pick on a new board writes no Edge rounding (it froze edgeByElement.frame = 0.035)', () => {
    load(NEW());
    expect(P.brickSettings.edgeByElement).toEqual({ wall: null, frame: null, brush: null });
    BP.selectBrickRegion('frame');
    $('brickFramePreset_plain').click();
    expect(P.brickSettings.frameBandPreset).toMatch(/^plain_/);
    expect(P.brickSettings.edgeByElement).toEqual({ wall: null, frame: null, brush: null });
    BP.selectBrickRegion('wall');
  });
  it('a saved board with its own Edge rounding loads; its value is kept (the height mask still reads it), not rewritten', () => {
    const s = { ...NEW(), edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }, was = clone(s);
    load(s);
    expect(P.brickSettings).toEqual(was);
  });
});

describe('items 11 / 12 / 2: Strokes shows only what the stroke reads', () => {
  /** on screen once the editor is open: the Strokes controls live in the (closed here) editor modal */
  const inEditor = (id) => { for (let e = $(id); e && e.id !== 'svgEditorModal'; e = e.parentElement) if (e.style.display === 'none') return false; return !!$(id); };
  it('item 11: Orientation is hidden on a Striped stroke (it does nothing there), shown on Continuous', () => {
    load(NEW());
    BP.selectBrickRegion('strokes');
    $('brickBtnProfileStripped').click();
    expect(inEditor('brickBrushOrientationRow')).toBe(false);
    $('brickBtnProfileContinuous').click();
    expect(inEditor('brickBrushOrientationRow')).toBe(true);
    $('brickBtnProfileStripped').click();
  });
  it('item 12: Stripes is hidden on the 3-band pattern (it lays its own three), shown on Stretcher', () => {
    $('brickBrushPreset_flemish_soldier_flemish_3').click();
    expect(inEditor('brickBrushStripesRow')).toBe(false);
    $('brickBrushPreset_stretcher_1').click();
    expect(inEditor('brickBrushStripesRow')).toBe(true);
    BP.selectBrickRegion('wall');
  });
  it('item 2: one Stretcher pick (the 1-wide / 2-wide names were Stripes 1 / 2); a pick never writes the Stripes', () => {
    load(NEW());
    BP.selectBrickRegion('strokes');
    expect($('brickBrushPreset_stretcher_2_running')).toBeNull();
    expect($('brickBrushPreset_stretcher_1').textContent).toBe('Stretcher');
    const before = P.brickSettings.brushStripes;
    $('brickBrushPreset_flemish_soldier_flemish_3').click();
    $('brickBrushPreset_stretcher_1').click();
    expect(P.brickSettings.brushStripes).toBe(before);
    BP.selectBrickRegion('wall');
  });
});

describe('item 13: one Sill size, 0 = no sill (the Sills box merged in)', () => {
  const portal = (over = {}) => ({ ...NEW(), frameBandPreset: 'plain_soldier_1', frameBottomEdge: false, ...over });
  /** on screen once the editor's Brick panel is open (closed here) */
  const inPanel = (id) => { for (let e = $(id); e && e.id !== 'editorBrickPanel'; e = e.parentElement) if (e.style.display === 'none') return false; return !!$(id); };
  const typeSize = (v) => { $('brickFrameSillSize').value = String(v); $('brickFrameSillSize').dispatchEvent(new Event('change')); };
  it('no Sills box; the Sill size shows while the bottom edge is off, from 0', () => {
    load(portal());
    BP.selectBrickRegion('frame');
    expect($('brickFrameSills')).toBeNull();
    expect(inPanel('brickFrameSillSizeRow')).toBe(true);
    expect($('brickFrameSillSizeSlider').min).toBe('0');
    expect($('brickFrameSillSize').value).toBe('0'); // a new board lays no sill
  });
  it('a size lays sills (frameSills on, as the box did); 0 takes them off', () => {
    typeSize(1.2);
    expect(P.brickSettings.frameSills).toBe(true);
    expect(P.brickSettings.frameSillSizeIn).toBe(1.2);
    typeSize(0);
    expect(P.brickSettings.frameSills).toBe(false);
  });
  it('saved boards load as they were, nothing rewritten: Sills on with no size shows the default; Sills off shows 0', () => {
    const on = portal({ frameSills: true }); delete on.frameSillSizeIn;
    const wasOn = clone(on);
    load(on);
    expect($('brickFrameSillSize').value).toBe('1.1');
    expect(P.brickSettings).toEqual(wasOn);
    const off = portal({ frameSills: false, frameSillSizeIn: 1.4 }), wasOff = clone(off);
    load(off);
    expect($('brickFrameSillSize').value).toBe('0');
    expect(P.brickSettings).toEqual(wasOff);
    BP.selectBrickRegion('wall');
  });
});

describe('item 7: Brick frame on None shows only its picker', () => {
  const CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8').split('\n').find((l) => l.includes('[data-layer-off]'));
  const shownStyled = (id) => getComputedStyle($(id)).display !== 'none';
  let style;
  beforeAll(() => { style = document.createElement('style'); style.textContent = CSS || ''; document.head.appendChild(style); });
  afterAll(() => style.remove());
  it('None: the preset picker, nothing else -- no colours, no Offset, fan note, Window surround or Frame lift (its Bricks rows since one-more-toggle)', () => {
    load({ ...NEW(), frameBandPreset: 'none' });
    BP.selectBrickRegion('frame');
    expect($('brickSec_frame_bricks').style.display).toBe('');
    expect($('brickSec_frame_more')).toBeNull(); // (no More since one-more-toggle; no layer Grout since general-size)
    for (const id of ['brickFrameOffsetRow', 'brickFrameBandsNoteRow', 'brickWindowSurroundRow', 'brickLevelRow_frame', 'brickFrameOrnamentsRow']) expect(shownStyled(id), id).toBe(false);
    expect(CSS).toBeTruthy(); // (the one rule that hides the Bricks section's other rows)
    expect(shownStyled('brickFramePresetRow')).toBe(true);
    expect(shownStyled('brickColourRow')).toBe(false);
    expect($('brickSec_frame_bricks').contains($('brickSizeBlock'))).toBe(false); // (the size: General's one, general-size)
  });
  it('a preset picked: the whole block is back (nothing was reset)', () => {
    $('brickFramePreset_plain').click();
    expect($('brickSec_frame_bricks').hasAttribute('data-layer-off')).toBe(false);
    expect(shownStyled('brickColourRow')).toBe(true);
    expect(shownStyled('brickLevelRow_frame')).toBe(true); // (the old More's rows: back with the rest of the block)
    load({ ...NEW(), frameBandPreset: 'none' });
    BP.selectBrickRegion('frame');
    BP.selectBrickRegion('wall');
    expect(shownStyled('brickColourRow')).toBe(true); // a shared row in the Wall's block: never hidden by the frame's None
  });
});

describe('item 8: colour swatches only for the roles the layer lays', () => {
  const swatches = () => [...$('brickColourRow').querySelectorAll('[id^=brickColour_]')].map((b) => b.id.replace('brickColour_', ''));
  const piece = (kind, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    n.setAttribute('data-brick-gen', '1'); n.setAttribute('data-brick', kind); n.setAttribute('points', '0,0 1,0 1,0.5 0,0.5');
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    window.svgEditor._sketchLayer.node.appendChild(n);
    return n;
  };
  it('a Wall of plain bricks: Field only (no Accent swatch: nothing is accented)', () => {
    load(NEW());
    BP.selectBrickRegion('wall');
    expect(swatches()).toEqual(['field']);
  });
  it('live: an accented piece laid brings its swatch; a frame lists the roles its pieces carry (motif / stone), in table order', () => {
    const acc = piece('wall', { 'data-brick-accent': '1', 'data-brick-role': 'field' });
    BP.renderColourRow();
    expect(swatches()).toEqual(['field', 'accent']);
    acc.remove();
    const f = [piece('frame', { 'data-brick-role': 'stone' }), piece('frame', { 'data-brick-role': 'field' })];
    load({ ...NEW(), frameBandPreset: 'plain_soldier_1' });
    BP.selectBrickRegion('frame');
    expect(swatches()).toEqual(['field', 'stone']); // (a Plain frame listed Motif, Accent and Stone whatever it laid)
    f.forEach((n) => n.remove());
    BP.selectBrickRegion('wall');
  });
  it('a colour saved for a role not laid stays in the board (a hidden swatch drops nothing)', () => {
    const s = { ...NEW(), colourByElement: { wall: { accent: '#112233' }, frame: {}, brush: {} } }, was = clone(s);
    load(s);
    expect(swatches()).toEqual(['field']);
    expect(P.brickSettings).toEqual(was);
  });
});

describe('item 9: Custom corners Face is a tile picker (its nine words overlapped as one row at 390 px)', () => {
  it('Face: one chip (main/icon-select.js), the nine choices as tiles; a tile writes the pick', () => {
    load({ ...NEW(), frameBandPreset: 'plain_soldier_2' });
    BP.selectBrickRegion('frame');
    $('brickFrameQuoin_custom').click();
    const face = $('brickFrameQuoinParam_face');
    expect(face.tagName).toBe('SELECT'); // (a segmented .relief-toggle row before)
    const wrap = face.parentElement.querySelector('.icon-select');
    expect(wrap && wrap.dataset.for).toBe('brickFrameQuoinParam_face');
    const tiles = [...wrap.querySelectorAll('.icon-select-option')];
    expect(tiles.map((t) => t.dataset.value)).toEqual(['plain', 'tooled', 'rock', 'pillow', 'diamond', 'stepped', 'sunk_panel', 'pulvinated', 'boss']);
    expect(tiles.every((t) => parseInt(t.style.height, 10) === 80)).toBe(true); // PICKER_TILE's tiles
    $('brickFrameQuoinParam_face_sunk_panel').click();
    expect(P.brickSettings.frameQuoin.face).toBe('sunk_panel');
    expect(wrap.querySelector('.icon-select-name').textContent).toBe('Sunk panel');
    expect($('brickFrameQuoinParam_relief')).toBeNull(); // (the Corners Relief row went: accent-lift-only, 2027-01-01)
    BP.selectBrickRegion('wall');
  });
});

describe('item 14: no "Bricks are: Raised | Carved" -- the Height is signed', () => {
  const height = () => Number($('brickReliefHeight').value);
  const move = (v) => { const e = $('brickReliefHeightSlider'); e.value = String(v); e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); };
  it('no Raised | Carved row; the Height runs from -max to +max (the max mirrored)', () => {
    load(NEW());
    expect($('brickReliefRow')).toBeNull();
    expect($('brickBtnReliefCarved')).toBeNull();
    for (const id of ['brickReliefHeightSlider', 'brickReliefHeight']) expect([$(id).min, $(id).max], id).toEqual(['-0.25', '0.25']);
    expect('invert' in NEW()).toBe(false); // a new board carries no toggle
  });
  it('a saved Carved board (invert + 0.125) loads showing Height -0.125, nothing rewritten', () => {
    const s = { ...NEW(), invert: true, reliefIn: 0.125 }, was = clone(s);
    load(s);
    expect(height()).toBe(-0.125);
    expect(P.brickSettings).toEqual(was);
  });
  it('moving the Height writes the signed value and drops the retired key', () => {
    move(-0.1);
    expect(P.brickSettings.reliefIn).toBe(-0.1);
    expect('invert' in P.brickSettings).toBe(false);
    move(0.15);
    expect(P.brickSettings.reliefIn).toBe(0.15);
  });
});

// the advisor's pick (2027-01-01): the ENGINE says whether a lay read its seed (core/bricks/rng.js seedReads), never a
// hand-kept table of readers; the Seed row and the editor's Generate (a re-roll) show only while the last lay read it
describe('item 1: the Seed row and Generate show only while something laid reads the seed (the engine side: brick-seed-used.test.js)', () => {
  it('the rows follow the last lay\'s answer, and a brick mask that reads it', () => {
    load(NEW());
    const sketch = window.svgEditor._sketchLayer.node;
    const rec = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    rec.setAttribute('data-brick-record', BRICK_RECORD_KINDS.wall);
    sketch.appendChild(rec);
    let used = false;
    runBricks.mockImplementation((ed, s, fg, { laidKey }) => { rec.setAttribute(BRICK_LAID_ATTR, laidKey); return { wallCount: 3, frameCount: 0, seedUsed: used }; });
    const shown = () => ['brickSeedRow', 'brickGenerate'].map((id) => $(id).style.display !== 'none'); // (the row's own: its section is General's)
    try {
      BP.generateBricks();
      expect(shown()).toEqual([false, false]); // a plain running bond: nothing to re-roll
      used = true;
      BP.generateBricks();
      expect(shown()).toEqual([true, true]); // Uneven lengths / a stone pattern: the seed is real
      used = false;
      BP.generateBricks();
      expect(shown()).toEqual([false, false]);
      document.dispatchEvent(new CustomEvent('brickMaskSeedUse', { detail: { layerId: '3', seedUsed: true } })); // Weathered chips
      expect(shown()).toEqual([true, true]);
      document.dispatchEvent(new CustomEvent('brickMaskSeedUse', { detail: { layerId: '3', seedUsed: false } }));
      expect(shown()).toEqual([false, false]);
    } finally {
      runBricks.mockImplementation(() => ({ wallCount: 3, frameCount: 0 }));
      rec.remove();
    }
  });
});
