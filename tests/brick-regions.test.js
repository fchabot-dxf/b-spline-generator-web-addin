/**
 * Brick regions (Fred 2026-12-25, "bricks aren't about tools, they're regions"): a brick feature has three regions -- Wall,
 * Frame, Strokes -- and SELECTING one (its Layers row, or a tap on one of its bricks) shows that region's panels. Tools are
 * actions only; Raised is a Brush setting; + Brick makes the three regions; the main app's attached card mirrors the
 * editor's panels for the selected row (main/layer-stack.js FEATURE_PANEL_REGIONS / mirrorRegion: ONE mechanism, the Lattice's too). The REAL palette body (no scripts), the
 * REAL brick panel and layer stack; only the engine's canvas draw is mocked.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));
// + Brick's layers: the real editor's addLayer needs svg.js -- this one appends to the board's roster, as it does
const layerSpy = vi.hoisted(() => ({ next: 10 }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, addLayer: vi.fn((ed, opts) => { const l = { id: String(layerSpy.next++), visible: true, carve: true, depth: 0.125, ...opts }; ed._layers.push(l); return l; }) };
});

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initBrickPanel, selectBrickRegion, selectBrickElement, activeBrickRegion, brushRaisedOverrides, setWallPattern,
  NEW_BRICK_BOARD } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { initLayerStack, _resetLayerStackForTests, selectSidebarRow, FEATURE_TYPES, FEATURE_PANEL_REGIONS } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { savedBoard, REGION_PIN_BOARDS } from './brick-regions-boards.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const shown = (id) => !!$(id) && $(id).style.display !== 'none' && !$(id).hidden;
const NS = 'http://www.w3.org/2000/svg';
const sketch = () => window.svgEditor._sketchLayer.node;
/** A laid brick of `kind` owned by record `owner` (what brickElementAt hit-tests), on the board's canvas. */
function brickAt(kind, owner, pts) {
  const el = document.createElementNS(NS, 'polygon');
  Object.entries({ 'data-brick-gen': '1', 'data-brick': kind, 'data-brick-owner': owner, points: pts }).forEach(([k, v]) => el.setAttribute(k, v));
  sketch().appendChild(el);
  return el;
}
function spine(id, snap) {
  const el = document.createElementNS(NS, 'line');
  Object.entries({ x1: 1, y1: 1, x2: 3, y2: 1, 'data-brick': 'brush-spine', 'data-brick-element': id, 'data-layer': '3', 'data-brick-settings': JSON.stringify(snap) })
    .forEach(([k, v]) => el.setAttribute(k, String(v)));
  sketch().appendChild(el);
  return el;
}
const modes = [];
let saved;
function freshEditor(layers) {
  const svg = document.createElementNS(NS, 'svg');
  window.svgEditor = { setMode: (m) => modes.push(m), _layers: layers, _activeLayer: layers[0] ? layers[0].id : null,
    _sketchLayer: { node: svg, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
}
const REGION_LAYERS = () => [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 },
  { id: '4', name: 'Brick frame', brickKind: 'frame', visible: true, carve: true, depth: 0.125 },
  { id: '5', name: 'Strokes', brickKind: 'brush', visible: true, carve: true, depth: 0.125 }];

beforeAll(() => {
  saved = JSON.parse(JSON.stringify(P.brickSettings));
  document.body.innerHTML = BODY;
  freshEditor(REGION_LAYERS());
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
  _resetLayerStackForTests();
  initLayerStack();
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); });
beforeEach(() => { selectBrickRegion(null); runBricks.mockClear(); modes.length = 0; });

describe('point 1 (Editor): selecting a region shows THAT region\'s panels', () => {
  it('Wall / Frame / Strokes rows: one region\'s sections at a time; the Bricks row: General', () => {
    selectBrickRegion('wall');
    expect([shown('brickWallSection'), shown('brickFrameSection'), shown('brickBrushSection')]).toEqual([true, false, false]);
    selectBrickRegion('frame');
    expect([shown('brickWallSection'), shown('brickFrameSection'), shown('brickBrushSection')]).toEqual([false, true, false]);
    selectBrickRegion('strokes');
    expect([shown('brickWallSection'), shown('brickFrameSection'), shown('brickBrushSection')]).toEqual([false, false, true]);
    expect($('brickElementLabel_brush').textContent).toBe('All strokes');
    selectBrickRegion(null, { arm: true });
    expect([shown('brickWallSection'), shown('brickFrameSection'), shown('brickBrushSection')]).toEqual([false, false, false]);
    expect(activeBrickRegion()).toBeNull();
    expect(runBricks).not.toHaveBeenCalled(); // a selection never lays
  });
  it('a tap on a Frame brick (Bricks row selected, nothing armed) selects the Frame region -- the layer stack hears it', () => {
    brickAt('frame', 'frame-full', '0,0 2,0 2,1 0,1');
    const heard = [];
    const on = (e) => heard.push(e.detail.region);
    document.addEventListener('brickRegionChanged', on);
    selectBrickRegion(null, { arm: true });
    expect(modes.at(-1)).toBe('brickElementSelect');
    window.svgEditor._brickElementSelect({ x: 1, y: 0.5 });
    document.removeEventListener('brickRegionChanged', on);
    expect(activeBrickRegion().id).toBe('frame');
    expect(shown('brickFrameSection')).toBe(true);
    expect(heard).toContain('frame');
  });
});

describe('point 2 (Editor): the tool bar holds actions only', () => {
  it('Brick stroke + Grout cut + Scissors are the tools; no Wall / Frame / Raised brush tool button', () => {
    // Fred 2026-12-27: Grout cut is its own tool next to the Brick stroke (it was a mode inside the brush)
    // (Fred 2026-12-28: + the selected region's canvas tools, after them -- the next test)
    const tools = [...document.querySelectorAll('#editorToolbarBrick [id^="brickTool_"]')].map((b) => b.id);
    expect(tools.slice(0, 4)).toEqual(['brickTool_select', 'brickTool_brush', 'brickTool_groutCut', 'brickTool_scissors']); // Select first (Fred 2026-12-29)
    for (const gone of ['brickTool_wall', 'brickTool_frame', 'brickTool_raisedBrush']) expect($(gone), gone).toBeNull();
  });
  it('the Wall region\'s canvas tools: Select, Area, Heights, Pick bricks, Remove; the Frame\'s: Select, Heights, Blocks, Remove; the Strokes\' Remove -- TOP-BAR tools (Fred 2026-12-28)', () => {
    // each a tool button in the tools row, named by its title; shown while its region is selected; no sub-mode row in a panel
    const shownRegionTools = () => [...document.querySelectorAll('#editorToolbarBrick [id^="brickTool_"]')]
      .filter((b) => b.style.display !== 'none' && !['brickTool_brush', 'brickTool_groutCut', 'brickTool_scissors'].includes(b.id)).map((b) => b.title.split(' -- ')[0]);
    selectBrickRegion('wall');
    expect(shownRegionTools()).toEqual(['Select', 'Area', 'Heights', 'Pick accent bricks', 'Remove']); // owner 2026-12-28 (naming)
    selectBrickRegion('frame');
    expect(shownRegionTools()).toEqual(['Select', 'Heights', 'Blocks', 'Remove']);
    selectBrickRegion('strokes');
    expect(shownRegionTools()).toEqual(['Select', 'Remove']); // the Remove tool (2026-12-28) takes out Wall, Frame and Stroke bricks
    expect(document.querySelectorAll('#brickSubTools_wall, #brickSubTools_frame, [id^="brickSubTool_wall_"], [id^="brickSubTool_frame_"]')).toHaveLength(0);
  });
  it('Pick bricks needs the canvas, so it is a Wall tool -- no longer a button in the Accent panel', () => {
    expect($('brickAccentClick')).toBeNull();
    selectBrickRegion('wall');
    $('brickTool_pick').click();
    expect(modes.at(-1)).toBe('brickAccentClick');
  });
});

describe('point 3: Raised is a Brush setting (0 = a plain stroke)', () => {
  it('a plain Brush stroke freezes no raised fields; Raised > 0 freezes levelIn + strokeMode as the old Raised brush did', () => {
    expect(brushRaisedOverrides({})).toEqual({});
    expect(brushRaisedOverrides({ brushLevelIn: 0 })).toEqual({});
    expect(brushRaisedOverrides({ brushLevelIn: 0.0625 })).toEqual({ levelIn: 0.0625, strokeMode: 'bricks' });
    expect(brushRaisedOverrides({ brushLevelIn: 0.0625, brushRaisedMode: 'grout' })).toEqual({ levelIn: 0.0625, strokeMode: 'grout' });
  });
  it('a saved Raised-brush stroke, tapped: the Brush edits it, its Raised level shown -- and picking it rewrites nothing', () => {
    const snap = { setId: 1, brickLengthIn: 0.75, levelIn: 0.125, strokeMode: 'bricks' };
    const s = spine('r1', snap);
    const before = s.getAttribute('data-brick-settings');
    selectBrickRegion('strokes');
    selectBrickElement({ id: 'r1', kind: 'raisedBrush' });
    expect(activeBrickRegion().id).toBe('strokes');
    expect($('brickRaisedLevel').value).toBe('0.125');
    expect($('brickElementLabel_brush').textContent).toMatch(/^Editing: this /);
    selectBrickElement(null);
    expect($('brickRaisedLevel').value).toBe('0'); // All strokes again: plain
    expect(s.getAttribute('data-brick-settings')).toBe(before);
    s.remove();
  });
});

describe('point 1 / All strokes: loading never rewrites the strokes', () => {
  it('a restored board on the Strokes row: every stroke keeps its own snapshot', () => {
    const a = spine('s1', { setId: 4, brickLengthIn: 1.25, profile: 'continuous' });
    const b = spine('s2', { setId: 1, brickLengthIn: 0.75, levelIn: 0.0625, strokeMode: 'bricks' });
    const before = [a, b].map((s) => s.getAttribute('data-brick-settings'));
    selectBrickRegion('strokes');
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    selectBrickRegion('wall');
    selectBrickRegion('strokes');
    expect([a, b].map((s) => s.getAttribute('data-brick-settings'))).toEqual(before);
    a.remove(); b.remove();
  });
});

describe('saved boards: picking every region leaves the settings (and so the lay) as saved', () => {
  // (the same settings lay the same bricks: the pinned digests, tests/brick-regions-saved-boards-pin.test.js)
  it('Wall / Frame / claude-72 None boards: P.brickSettings exactly as saved after every region is picked', () => {
    for (const id of Object.keys(REGION_PIN_BOARDS)) {
      P.brickSettings = savedBoard(id);
      const before = JSON.stringify(P.brickSettings);
      document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
      for (const r of ['wall', 'frame', 'strokes', null, 'wall']) selectBrickRegion(r, { arm: r == null });
      expect(JSON.stringify(P.brickSettings), id).toBe(before);
    }
    P.brickSettings = JSON.parse(JSON.stringify(saved));
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
  });
});

describe('point 4: + Brick makes the three regions', () => {
  it('on a board with no bricks: Wall, Frame and Strokes layers; the Wall laid (Stretcher), the Frame off (None)', async () => {
    freshEditor([{ id: '1', name: 'Layer 1', visible: true }]);
    P.brickSettings.pattern = 'herringbone';
    P.brickSettings.frameBandPreset = 'single_soldier';
    await FEATURE_TYPES.brick.add();
    expect(window.svgEditor._layers.map((l) => l.brickKind).filter(Boolean).sort()).toEqual(['brush', 'frame', 'wall']);
    expect([P.brickSettings.pattern, P.brickSettings.frameBandPreset]).toEqual([NEW_BRICK_BOARD.pattern, NEW_BRICK_BOARD.frameBandPreset]);
    expect(NEW_BRICK_BOARD).toEqual({ pattern: 'stretcher', frameBandPreset: 'none' });
    expect(runBricks).toHaveBeenCalled();
    expect(runBricks.mock.calls.at(-1)[3].kinds).toContain('wall');
    expect(runBricks.mock.calls.at(-1)[3].kinds).not.toContain('frame');
    freshEditor(REGION_LAYERS());
    setWallPattern('stretcher', 'auto');
  });
});

// bricks speed review R4 (2026-12-28): the new board's layers are made behind the card, so a double tap on '+ Brick' inside
// its paint wait saw no bricks twice and laid two boards (two sets of region layers, two lays)
describe('+ Brick tapped twice before the first board is laid', () => {
  it('lays ONE board: the second tap does nothing while the first is pending', async () => {
    freshEditor([{ id: '1', name: 'Layer 1', visible: true }]);
    const paints = [];
    setPaintScheduler((cb) => paints.push(cb));
    runBricks.mockClear();
    try {
      const first = FEATURE_TYPES.brick.add();
      const second = FEATURE_TYPES.brick.add();
      for (let i = 0; i < 50 && paints.length < 2; i++) await Promise.resolve();
      setPaintScheduler((cb) => cb());
      while (paints.length) paints.shift()();
      expect(await first).toBe('bricks');
      expect(await second).toBeNull();
      expect(window.svgEditor._layers.map((l) => l.brickKind).filter(Boolean).sort()).toEqual(['brush', 'frame', 'wall']);
      expect(runBricks.mock.calls.filter((c) => c[3] && c[3].kinds && c[3].kinds.includes('wall')).length).toBe(1);
    } finally {
      setPaintScheduler((cb) => cb());
      freshEditor(REGION_LAYERS());
      setWallPattern('stretcher', 'auto');
    }
  });
});

// Bricks UI review B4 (2026-12-26, live): Wall deleted in the editor, then '+ Add feature' > Brick did nothing and said nothing --
// add() returned the existing Bricks key. Now the missing region comes back, laid with the board's OWN settings.
describe('B4: + Brick on a board that lost a region', () => {
  it('Wall deleted: + Brick adds the Wall layer back and lays it with the board\u2019s settings (not a new board\u2019s)', async () => {
    freshEditor(REGION_LAYERS().filter((l) => l.brickKind !== 'wall'));
    P.brickSettings.pattern = 'herringbone';
    expect(await FEATURE_TYPES.brick.add()).toBe('bricks');
    expect(window.svgEditor._layers.map((l) => l.brickKind).sort()).toEqual(['brush', 'frame', 'wall']);
    expect(runBricks).toHaveBeenCalled();
    expect(runBricks.mock.calls.at(-1)[3].kinds).toContain('wall');
    expect(P.brickSettings.pattern).toBe('herringbone'); // the board's own pattern, not NEW_BRICK_BOARD's Stretcher
    freshEditor(REGION_LAYERS());
    setWallPattern('stretcher', 'auto');
  });
  it('every region there: + Brick adds nothing and says so (never a silent no-op)', async () => {
    const { showToast } = await import('../bspline-frame-builder/b-spline-gen/html/core/toast.js');
    const { BRICKS_ALREADY_THERE } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    freshEditor(REGION_LAYERS());
    showToast.mockClear();
    expect(await FEATURE_TYPES.brick.add()).toBe('bricks');
    expect(window.svgEditor._layers).toHaveLength(3);
    expect(runBricks).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(BRICKS_ALREADY_THERE, 'info');
  });
});

// Fred 2026-12-27 (live, iPad Chrome, Editor): "Bricks can't add strokes" -- Strokes deleted, the bar's Add layer under the
// Layers list stayed greyed ("Bricks takes no layers") on the Bricks row and on its region rows, and no row menu offered it
// (probe: tools/repro/bricks_add_strokes_probe.mjs). Owner: "I want it to", then "Several" Strokes layers per Bricks.
describe('Editor: a Bricks feature adds Strokes layers from Add layer (several)', () => {
  afterEach(() => freshEditor(REGION_LAYERS())); // the next describes' board, even when a check here fails
  const bar = () => $('edProps_addLayer');
  const kinds = () => window.svgEditor._layers.map((l) => l.brickKind).filter(Boolean).sort();
  const strokesLayers = () => window.svgEditor._layers.filter((l) => l.brickKind === 'brush');
  const editorUp = async (fn) => {
    const { refreshEditorStack } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const { setEditorTab, getEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    const modal = $('svgEditorModal'), tab = getEditorTab();
    window.svgEditor._sketchLayer.attr ||= () => window.svgEditor._sketchLayer; // the tabs' focus styling (not under test)
    modal.style.display = 'flex';
    try { refreshEditorStack(); return await fn(); } finally { modal.style.display = 'none'; setEditorTab(tab); selectBrickRegion(null); }
  };
  it('Strokes deleted: the bar\u2019s Add layer is live on the Bricks row, says Strokes, and brings the Strokes layer back selected (its region armed)', async () => {
    const S = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    freshEditor(REGION_LAYERS().filter((l) => l.brickKind !== 'brush'));
    await editorUp(async () => {
      await S.selectEditorRow('bricks');
      await vi.waitFor(() => expect(bar()).not.toBeNull());
      expect(bar().disabled).toBe(false);
      expect(bar().title).toBe('Add a Strokes layer to Bricks');
      bar().click();
      await vi.waitFor(() => expect(kinds()).toEqual(['brush', 'frame', 'wall']));
      const strokes = strokesLayers()[0];
      expect(strokes.name).toBe('Strokes');
      await vi.waitFor(() => expect(S.editorSelection()).toEqual({ key: 'bricks', sub: strokes.id }));
      expect(activeBrickRegion()?.id).toBe('strokes');
      expect(runBricks.mock.calls.every((c) => !(c[3].kinds || []).includes('brush'))).toBe(true); // the strokes come back empty
    });
  });
  it('"Several": with Strokes there, Add layer stays live and adds "Strokes 2", then "Strokes 3" -- each selected, the Wall / Frame never doubled', async () => {
    const S = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    freshEditor(REGION_LAYERS());
    await editorUp(async () => {
      await S.selectEditorRow('bricks', '3'); // the Wall row
      await vi.waitFor(() => expect(bar()?.disabled).toBe(false));
      expect(bar().title).toBe('Add a Strokes layer to Bricks');
      bar().click();
      await vi.waitFor(() => expect(strokesLayers().map((l) => l.name)).toEqual(['Strokes', 'Strokes 2']));
      const second = strokesLayers()[1];
      await vi.waitFor(() => expect(S.editorSelection()).toEqual({ key: 'bricks', sub: second.id }));
      expect(activeBrickRegion()?.id).toBe('strokes');
      expect(S.rowMenuEntries('bricks', second.id)).toContainEqual({ id: 'addLayer', label: 'Add a Strokes layer' });
      bar().click();
      await vi.waitFor(() => expect(strokesLayers().map((l) => l.name)).toEqual(['Strokes', 'Strokes 2', 'Strokes 3']));
      expect(kinds().filter((k) => k !== 'brush')).toEqual(['frame', 'wall']);
    });
  });
  it('a new stroke lands on the SELECTED Strokes layer (else the first); a tap on a stroke lights ITS layer\u2019s row', async () => {
    const S = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const { brickKindLayer } = await import('../bspline-frame-builder/b-spline-gen/html/editor/layers.js');
    freshEditor([...REGION_LAYERS(), { id: '6', name: 'Strokes 2', brickKind: 'brush', visible: true, carve: true, depth: 0.125 }]);
    const ed = window.svgEditor;
    ed._activeLayer = '6';
    expect(brickKindLayer(ed, 'brush').id).toBe('6'); // the bake's layer (editor-brick-tool.js _bakeBrushStroke)
    expect(brickKindLayer(ed, 'raisedBrush').id).toBe('6');
    ed._activeLayer = '3'; // the Wall row selected: the first Strokes layer
    expect(brickKindLayer(ed, 'brush').id).toBe('5');
    expect(brickKindLayer(ed, 'wall').id).toBe('3');
    expect(ed._layers).toHaveLength(4); // never a new one while the kind has a layer
    await editorUp(async () => {
      await S.selectEditorRow('bricks', '5');
      const sp = spine('s6', { setId: 1, brickLengthIn: 0.75 });
      sp.setAttribute('data-layer', '6'); // a stroke drawn on Strokes 2
      selectBrickElement({ id: 's6', kind: 'brush' });
      await vi.waitFor(() => expect(S.editorSelection()).toEqual({ key: 'bricks', sub: '6' }));
      expect(ed._activeLayer).toBe('6');
      // the Strokes 2 row picked, then a region switch elsewhere and back: Strokes 2 stays the selection
      await S.selectEditorRow('bricks', '6');
      selectBrickRegion('wall');
      await vi.waitFor(() => expect(S.editorSelection()).toEqual({ key: 'bricks', sub: '3' }));
      sp.remove();
    });
  });
  it('saved board with ONE Strokes layer (pin): opens and draws as before -- no layer added or renamed, a new stroke on that layer whatever row is selected', async () => {
    const { brickKindLayer } = await import('../bspline-frame-builder/b-spline-gen/html/editor/layers.js');
    const S = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const saved = [{ id: '1', name: 'Lines', visible: true, carve: true, depth: 0.25 }, ...REGION_LAYERS().map((l) => (l.brickKind === 'brush' ? { ...l, name: 'Brush' } : l))];
    freshEditor(JSON.parse(JSON.stringify(saved)));
    const ed = window.svgEditor;
    await editorUp(async () => { for (const sub of ['3', '4', '5', null]) await S.selectEditorRow('bricks', sub); });
    for (const active of ['1', '3', '4', '5']) { ed._activeLayer = active; expect(brickKindLayer(ed, 'brush').id, active).toBe('5'); }
    expect(ed._layers.map(({ id, name, brickKind }) => ({ id, name, brickKind }))).toEqual(saved.map(({ id, name, brickKind }) => ({ id, name, brickKind })));
  });
});

describe('point 5 (Main app): the region row\'s card mirrors the editor\'s panels, folded', () => {
  const card = () => document.querySelector('#layerStackCard [data-card-key="bricks"]');
  // (the layer-card redesign 2026-12-26: a region row's card = the Bricks' FEATURE block on top, then its LAYER section -- the
  // region's groups are the layer section's; the Bricks row's card is the feature block alone)
  const sect = () => card().querySelector('.layer-card-layer') || card().querySelector('.layer-card-feature');
  const groups = () => [...sect().querySelectorAll('.layer-card-group')];
  const titles = () => groups().map((g) => g.querySelector('.layer-card-group-title').textContent);
  const openOnes = () => groups().filter((g) => !g.classList.contains('is-folded')).map((g) => g.dataset.cardGroup);
  // (the Bricks regroup, owner 2026-12-28: the five sections -- Brick top, Bricks, Grout, On the surface open, More folded; a
  // layer's own Brick top went with its last row, bricks-ui-cleanup 2027-01-01; general-size 2027-01-01: the Grout is the
  // feature block's one)
  it('the Wall row: ONE card holding the Wall sections as folding groups (same titles, same order) -- More folded; no door', async () => {
    await selectSidebarRow('bricks', '3');
    expect(card()).not.toBeNull();
    expect(titles()).toEqual(BRICK_TAB_SECTIONS.wall.sections.map((s) => s.title));
    expect(groups().every((g) => g.querySelector(':scope > .layer-card-group-body > .brick-sec[data-brick-tab="wall"]'))).toBe(true);
    expect(openOnes()).toEqual(['wall_bricks']); // (no layer Brick top -- bricks-ui-cleanup; no layer Grout -- general-size: General's one)
    expect(card().querySelectorAll('.layer-card-door')).toHaveLength(0);
    expect(card().querySelector('[data-brick-tab="frame"]')).toBeNull();
    // the feature-wide block on top: General's groups (Set & colours, Crumble, Randomness) and the Bricks' 3D rows
    const feat = card().querySelector('.layer-card-feature');
    expect([...feat.querySelectorAll('.layer-card-group-title')].map((t) => t.textContent)).toEqual(BRICK_TAB_SECTIONS.general.sections.map((s) => s.title));
    // the ONE Height is board-wide (brickSettings.reliefIn): the feature block's Bricks section (the regroup, 2026-12-28)
    expect(feat.contains($('brickReliefHeight'))).toBe(true);
    expect($('brickReliefHeight').closest('.brick-sec')?.id).toBe('brickSec_general_bricks');
    expect(card().querySelector('.layer-card-layer').contains($('brickReliefHeight'))).toBe(false);
    expect(feat.compareDocumentPosition(card().querySelector('.layer-card-layer')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('the Frame row: the Frame sections; Strokes: its sections; the Bricks row: General', async () => {
    await selectSidebarRow('bricks', '4');
    expect(titles()).toEqual(BRICK_TAB_SECTIONS.frame.sections.map((s) => s.title));
    expect(openOnes()).toEqual(['frame_bricks']);
    expect(card().querySelector('[data-brick-tab="wall"]')).toBeNull();
    await selectSidebarRow('bricks', '5');
    expect(titles()).toEqual(BRICK_TAB_SECTIONS.brush.sections.map((s) => s.title));
    expect(card().contains($('brickElementLabel_brush'))).toBe(false); // the review (2026-12-26): no "All strokes" orphan line in the card
    await selectSidebarRow('bricks', null);
    expect(titles()).toEqual(BRICK_TAB_SECTIONS.general.sections.map((s) => s.title));
    expect(openOnes()).toEqual(['general_top', 'general_bricks', 'general_grout', 'general_surface']);
    expect(card().querySelector('[data-brick-tab="wall"], [data-brick-tab="frame"], [data-brick-tab="brush"]')).toBeNull();
    expect(card().contains($('brickSurfaceWearRow'))).toBe(true); // (the one Wear; the Finish row removed 2027-01-01)
  });
  it('the lay notes ("no room for the wall", "Bands reduced") show in the Wall and Frame cards, above the groups; the Strokes card has none', async () => {
    // (matrix lay group, ASUS on 95c2de6f: the note stayed in the hidden brick panel body, so the Frame card never said it)
    for (const sub of ['3', '4']) {
      await selectSidebarRow('bricks', sub);
      expect(card().contains($('brickLayWarnings')), sub).toBe(true);
      expect(sect().querySelector('.layer-card-body').firstElementChild.id === 'brickLayWarnings' || sect().querySelector('.layer-card-group').compareDocumentPosition($('brickLayWarnings')) & Node.DOCUMENT_POSITION_PRECEDING, sub).toBeTruthy();
    }
    await selectSidebarRow('bricks', '5');
    expect(sect().contains($('brickLayWarnings'))).toBe(false); // (its layer section: none of its own)
  });
  it('a group head folds / unfolds it (UI state only)', async () => {
    await selectSidebarRow('bricks', '3');
    card().querySelector('[data-card-group-toggle="brick:wall_bricks"]').click();
    await vi.waitFor(() => expect(openOnes()).toEqual([]));
    card().querySelector('[data-card-group-toggle="brick:wall_bricks"]').click();
    await vi.waitFor(() => expect(openOnes()).toEqual(['wall_bricks']));
  });
  it('declared once, generic: Bricks and Lattice are two entries of the same table, read by the same mirror', () => {
    const B = FEATURE_PANEL_REGIONS.brick, L = FEATURE_PANEL_REGIONS.lattice;
    expect(Object.keys(B.regions)).toEqual(['wall', 'frame', 'strokes', 'bricks']);
    for (const R of [B, L]) {
      expect(typeof R.regionOf).toBe('function');
      for (const ids of Object.values(R.regions)) for (const g of ids) expect(typeof R.groups[g].content).toBe('string');
    }
    expect(B.edit2d).toBe(false);
  });
});

// Bricks UI review B2 (2026-12-26, live at 1400 and 390): Brick frame picked in the main app, then [2D] -- the editor
// highlighted Wall (the drawing's SAVED active layer, which its open re-reads) on the last tab, the Vector one (its Stamp
// drawer and tools). The [2D] door now opens on the main app's selected row: its tab, its layer, its region.
describe('B2 (Main app -> Editor): [2D] opens the editor on the main app\'s selected row', () => {
  it('Brick frame picked in the main app, then 2D: the editor on Brick frame, the Brick tab, the Frame region', async () => {
    const { setViewMode } = await import('../bspline-frame-builder/b-spline-gen/html/main/view-mode-toggle.js');
    const { getEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    const modal = $('svgEditorModal');
    modal.style.display = 'none';
    window.svgEditor._sketchLayer.attr ||= () => window.svgEditor._sketchLayer; // the tabs' focus styling (not under test)
    await selectSidebarRow('bricks', '4');
    expect(window.svgEditor._activeLayer).toBe('4');
    expect(getEditorTab()).not.toBe('brick'); // the editor's tab before: the app's start (the Vector one)
    // the real open (editor/editor-io.js open) restores the drawing's persisted active layer -- the Wall's here
    window.svgEditor.open = vi.fn(() => { window.svgEditor._activeLayer = '3'; });
    try {
      expect(setViewMode('2d')).toBe('open');
      await vi.waitFor(() => expect(window.svgEditor.open).toHaveBeenCalled());
      await vi.waitFor(() => expect([window.svgEditor._activeLayer, getEditorTab(), activeBrickRegion()?.id]).toEqual(['4', 'brick', 'frame']));
    } finally {
      modal.style.display = 'none';
      delete window.svgEditor.open;
    }
  });
  it('the phone: the editor shows Wall highlighted over another tab -- a tap on Wall\u2019s name switches to its panel (no rename)', async () => {
    const { setEditorTab, getEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    const { refreshEditorStack, editorSelection } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const modal = $('svgEditorModal');
    modal.style.display = 'flex';
    try {
      selectBrickRegion('wall'); // the Wall row the selection (the review's phone state)
      setEditorTab('artwork');
      refreshEditorStack();
      const name = await vi.waitFor(() => { const n = document.querySelector('#editorLayerStackList [data-ed-sub="3"] .ed-stack-sub-name'); expect(n).not.toBeNull(); return n; });
      expect(editorSelection()).toEqual({ key: 'bricks', sub: '3' }); // Wall shows as the selection
      name.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
      name.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5, detail: 1 }));
      await vi.waitFor(() => expect(getEditorTab()).toBe('brick'));
      expect(document.querySelector('#editorLayerStackList input')).toBeNull(); // no rename box
    } finally {
      modal.style.display = 'none';
    }
  });
});
