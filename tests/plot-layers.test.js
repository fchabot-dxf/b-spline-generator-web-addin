/**
 * PLOT LAYERS (Fred 2027-01-01): a Plot read from an ordinary SVG or a traced picture stores its SHAPES once (rec.shapes) and its
 * LAYERS (rec.pens) each hold a name, a colour, a TYPE -- Fill, Outline, or Fill + outline (core/plot/plot-place.js LAYER_TYPES)
 * -- and a list of shape ids. A shape can be in several layers; several layers can share a colour. Import makes ONE layer per
 * colour, Fill + outline (today's look), Outline for a colour with no filled shape. "New layer" asks its type, then its shapes,
 * tapped on the 2D editor's board. Send Plot lines makes one Fusion sketch per layer -- two for a Fill + outline layer -- each
 * with its group (Fill / Outline). A Re-trace keeps the layers; a layer left empty stays, marked "0 shapes".
 * The real palette markup, controller, panel and history; applySnapshot's heavy siblings mocked as tests/plot-controller.test.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { startHistoryAt, unifiedUndo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { OUTLINE_STYLES } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/outlines/index.js';
import { FILL_PATTERNS } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/fills/index.js';
import { loadPlotFills } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';
import { readPlotDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';
import { reliefSampler } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { plotCurvesPayload, plotSvgText } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-send.js';
import {
  LAYER_TYPES, LAYER_EMPTY_MARK, layerName, takenNames, colourWord, layerRowName, plotRecordOf, plotOnBoard, plotInkLocal, shapeAt, withRetrace, recordForSend, SEND_GROUPS,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import {
  initPlotController, importPlotFile, syncPlot, setActivePlot, setActivePen, activePen, renamePen, setPenColour,
  setLayerType, setLayerShapes, addLayer, duplicateLayer, shapePick, startShapePick, setShapePickType, toggleShapePick, endShapePick,
} from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
import { PLOT_PEN_BLOCK, PLOT_LAYER_IDS, PLOT_PICK_IDS, renderPlotPenSettings, initPlotPenPanel } from '../bspline-frame-builder/b-spline-gen/html/main/plot-pen-panel.js';
import { FEATURE_TYPES } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
// two red filled squares (the second inside nothing), a blue filled square, a black open stroke
const square = (x, y, s) => `M ${x} ${y} L ${x + s} ${y} L ${x + s} ${y + s} L ${x} ${y + s} L ${x} ${y} Z`;
const ART = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
<path fill="rgb(200,40,40)" d="${square(10, 10, 40)}"/><path fill="rgb(200,40,40)" d="${square(70, 10, 40)}"/>
<path fill="rgb(30,60,200)" d="${square(130, 10, 40)}"/>
<path fill="none" stroke="rgb(20,20,20)" stroke-width="1" d="M 10 80 L 170 80"/></svg>`;
// the same picture "traced again": the first red square a little bigger, the second gone, a new red one elsewhere, a green one
const ART2 = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
<path fill="rgb(200,40,40)" d="${square(9, 9, 42)}"/><path fill="rgb(200,40,40)" d="${square(150, 60, 20)}"/>
<path fill="rgb(40,160,60)" d="${square(100, 60, 20)}"/>
<path fill="none" stroke="rgb(20,20,20)" stroke-width="1" d="M 10 80 L 170 80"/></svg>`;
const $ = (id) => document.getElementById(id);
const host = () => $(PLOT_PEN_BLOCK);
const rec0 = () => P.plotLayers[0];
const layer = (id) => rec0().pens.find((p) => p.id === id);
const groups = () => [...host().querySelectorAll('[data-plot-pen-group]')].map((g) => g.dataset.plotPenGroup);
const choices = (rowId) => [...host().querySelectorAll(`[data-plot-pen-choice^="${rowId}:"]`)].map((b) => b.dataset.plotPenChoice.slice(rowId.length + 1));
const pickChoice = (rowId, value) => host().querySelector(`[data-plot-pen-choice="${rowId}:${value}"]`).click();
const show = (penId) => { setActivePlot(rec0().id); setActivePen(rec0().id, penId); renderPlotPenSettings(host(), { force: true }); };
/** The board point (inches, +Y up) at the middle of shape `id`. */
function middleOf(id) {
  const rec = rec0(), probe = { ...rec, pens: [{ id: 'probe', name: 'probe', colour: '#000000', widthMm: 0.5, visible: true, type: 'outline', shapes: [id] }] };
  // the probe layer alone would stand by ITS box: place it by the whole Plot's, through a second layer holding every shape
  const all = { ...probe, pens: [...probe.pens, { ...probe.pens[0], id: 'all', shapes: rec.shapes.map((s) => s.id) }] };
  const pts = plotOnBoard(all, null)[0].lines.flat();
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

const saved = { ...P };
beforeEach(async () => {
  document.body.innerHTML = BODY;
  P.plotLayers = []; P.widthIn = 7; P.heightIn = 9;
  AppState.preview = { setPlotDrawing: vi.fn() };
  window.svgEditor = null;
  setActivePlot(null);
  initPlotController();
  initPlotPenPanel();
  await loadPlotFills();
  importPlotFile(ART, 'art.svg');
});
afterEach(() => {
  endShapePick(false);
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  AppState.preview = null;
  window.svgEditor = null;
  document.body.innerHTML = '';
});

describe('declared', () => {
  it('the three layer types, one table: what each draws and its default name', () => {
    expect(LAYER_TYPES.map((t) => [t.id, t.label, t.fill, t.outline, t.suffix])).toEqual([
      ['both', 'Fill + outline', true, true, ''], ['fill', 'Fill', true, false, ' fill'], ['outline', 'Outline', false, true, ' outline']]);
    expect(SEND_GROUPS).toEqual({ fill: 'Fill', outline: 'Outline' });
  });

  it('a layer is named by its colour and type, numbered when several', () => {
    expect(['#c82828', '#1e3cc8', '#141414', '#28a03c', '#ffaa2e', '#1d6175'].map(colourWord)).toEqual(['Red', 'Blue', 'Black', 'Green', 'Orange', 'Teal']);
    expect(layerName('#c82828', 'both')).toBe('Red');
    expect(layerName('#c82828', 'fill')).toBe('Red fill');
    expect(layerName('#c82828', 'outline')).toBe('Red outline');
    expect(layerName('#c82828', 'fill', ['Red fill'])).toBe('Red fill 2');
    expect(layerName('#c82828', 'fill', ['Red fill', 'Red fill 2'])).toBe('Red fill 3');
    // a Fill + outline layer "Red" is sent as "Red fill" and "Red outline": a second red layer is not named as one of them
    expect(takenNames([{ id: 'a', name: 'Red', type: 'both', shapes: [] }, { id: 'b', name: 'Sky', type: 'fill', shapes: [] }])).toEqual(['Red', 'Red fill', 'Red outline', 'Sky']);
  });
});

describe('import', () => {
  it('one layer per colour: Fill + outline when the colour has a filled shape, Outline when it has none; the shapes stored once', () => {
    const rec = rec0();
    expect(rec.shapes.map((s) => [s.id, s.colour, s.filled])).toEqual([['s1', '#c82828', true], ['s2', '#c82828', true], ['s3', '#1e3cc8', true], ['s4', '#141414', false]]);
    expect(rec.pens.map((p) => [p.name, p.colour, p.type, p.shapes])).toEqual([
      ['Red', '#c82828', 'both', ['s1', 's2']], ['Blue', '#1e3cc8', 'both', ['s3']], ['Black outline', '#141414', 'outline', ['s4']]]);
    expect(rec.pens.some((p) => 'lines' in p || 'regions' in p)).toBe(false);
    expect(FEATURE_TYPES.plot.summary({ ref: rec })).toBe('3 layers · 4 shapes'); // layers and shapes, not pens and lines
  });

  it('today\'s look is kept: a Fill + outline layer draws its outlines and a hatch; an Outline layer its lines only', async () => {
    const fills = await loadPlotFills(), ink = plotInkLocal(rec0(), fills);
    expect(ink.map((d) => d.pen.name)).toEqual(['Red', 'Blue', 'Black outline']);
    expect(ink[0].lines.length).toBeGreaterThan(2 + 6); // its two outlines + hatch lines
    expect(ink[2].lines.length).toBe(1);
    expect(plotRecordOf(rec0()).pens.map((p) => [p.outline.draw, p.fill.pattern])).toEqual([[true, 'hatch'], [true, 'hatch'], [true, 'none']]);
  });
});

describe('a layer\'s type', () => {
  it('Fill draws the fill only, Outline the outline only; the default name follows, one undo step', async () => {
    const fills = await loadPlotFills(), id = rec0().id;
    const both = plotInkLocal(rec0(), fills)[0].lines.length;
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    expect(setLayerType(id, 'pen1', 'fill')).toBe(true);
    expect([layer('pen1').type, layer('pen1').name]).toEqual(['fill', 'Red fill']);
    const fillOnly = plotInkLocal(rec0(), fills)[0].lines.length;
    expect(setLayerType(id, 'pen1', 'outline')).toBe(true);
    expect(layer('pen1').name).toBe('Red outline');
    const outlineOnly = plotInkLocal(rec0(), fills)[0].lines.length;
    expect(outlineOnly).toBe(2);
    expect(fillOnly).toBe(both - 2);
    expect(setLayerType(id, 'pen1', 'outline')).toBe(false); // the same: nothing written
    expect(setLayerType(id, 'pen1', 'nope')).toBe(false);
    expect(globalHistoryLog.length).toBe(n + 2);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(layer('pen1').type).toBe('fill');
  });

  it('a layer renamed by hand keeps its name when its type or colour changes; another follows its colour', () => {
    const id = rec0().id;
    renamePen(id, 'pen1', 'Roof');
    setLayerType(id, 'pen1', 'fill');
    setPenColour(id, 'pen1', '#28a03c');
    expect(layer('pen1').name).toBe('Roof');
    setPenColour(id, 'pen2', '#28a03c');
    expect(layer('pen2').name).toBe('Green');
  });
});

describe('several layers over the same shapes', () => {
  it('a shape can be in more than one layer, two layers can share a colour: an outline layer and a fill layer of the red shapes', async () => {
    const fills = await loadPlotFills(), id = rec0().id;
    setLayerType(id, 'pen1', 'outline');
    const fill = addLayer(id, { type: 'fill', colour: '#c82828', shapes: ['s1', 's2'] });
    expect([fill.name, fill.type, fill.colour, fill.shapes]).toEqual(['Red fill', 'fill', '#c82828', ['s1', 's2']]); // "Red outline" holds no "Red fill"
    expect(activePen(id).id).toBe(fill.id);
    expect(rec0().shapes.length).toBe(4); // the shapes are not copied
    const ink = plotInkLocal(rec0(), fills);
    expect(ink.map((d) => d.pen.name)).toEqual(['Red outline', 'Blue', 'Black outline', 'Red fill']);
    expect(ink[0].lines.length).toBe(2);
    expect(ink[3].lines.length).toBeGreaterThan(6);
  });

  it('Duplicate: a copy right above, the same shapes and settings, its own numbered name', () => {
    const id = rec0().id;
    setLayerType(id, 'pen1', 'fill');
    const copy = duplicateLayer(id, 'pen1');
    expect(rec0().pens.map((p) => p.name)).toEqual(['Red fill', 'Red fill 2', 'Blue', 'Black outline']);
    expect([copy.type, copy.shapes, copy.fill]).toEqual(['fill', ['s1', 's2'], layer('pen1').fill]);
    expect(copy.id).not.toBe('pen1');
  });

  it('setLayerShapes keeps known shapes only, once each; an empty list stays a layer, marked "0 shapes" in the layer list', () => {
    const id = rec0().id;
    expect(setLayerShapes(id, 'pen1', ['s3', 's3', 'nope', 's1'])).toBe(true);
    expect(layer('pen1').shapes).toEqual(['s3', 's1']);
    expect(setLayerShapes(id, 'pen1', [])).toBe(true);
    expect(rec0().pens.length).toBe(3);
    expect(LAYER_EMPTY_MARK).toBe('0 shapes');
    expect(layerRowName(layer('pen1'))).toBe('Red · 0 shapes');
    const rows = FEATURE_TYPES.plot.subRows({ ref: rec0() });
    expect(rows.map((r) => r.name)).toEqual(['Black outline', 'Blue', 'Red · 0 shapes']); // top first
    expect(plotRecordOf(rec0()).pens[0].lines).toEqual([]);
  });
});

describe('choosing shapes on the 2D editor\'s board', () => {
  let ed, ctm, modal;
  beforeEach(() => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), sketch = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(sketch);
    document.body.appendChild(svg);
    ed = { _sketchLayer: { node: sketch, attr(k, v) { if (v == null) sketch.removeAttribute(k); else sketch.setAttribute(k, v); return this; } }, _currentMode: 'select', setMode(m) { this._currentMode = m; },
      _undoStack: [], pushState() { this._undoStack.push({ parts: takeUndoParts() }); }, undo() { this._undoStack.pop(); restoreUndoParts(this._undoStack.at(-1).parts); } };
    window.svgEditor = ed;
    let proto = Object.getPrototypeOf(sketch);
    while (proto && !Object.prototype.hasOwnProperty.call(proto, 'getScreenCTM')) proto = Object.getPrototypeOf(proto);
    ctm = vi.spyOn(proto, 'getScreenCTM').mockReturnValue({ a: 100, d: 100 });
    modal = $('svgEditorModal');
    modal.style.display = 'block';
    syncPlot();
    ed.pushState();
    setEditorTab('plot');
  });
  afterEach(() => { endShapePick(false); setEditorTab('artwork'); ctm.mockRestore(); modal.style.display = 'none'; });
  /** A tap on the editor's board at board point [X, Y] (the editor's inches: origin top left, y down). */
  const tap = ([X, Y]) => { const t = ed._plotTool, began = t.start({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y }, {}); if (began && t.end) t.end(); return began; };

  it('shapeAt: the shape under a board point; the empty board gives none', () => {
    expect(shapeAt(rec0(), middleOf('s1'))).toBe('s1');
    expect(shapeAt(rec0(), middleOf('s3'))).toBe('s3');
    expect(shapeAt(rec0(), middleOf('s4'))).toBe('s4'); // an open line: near it
    const [x, y] = middleOf('s1');
    expect(shapeAt(rec0(), [x, y + 2.5])).toBe(null);
  });

  it('New layer: choose its type, tap its shapes, Done -- ONE step; the layer takes its first shape\'s colour and its type\'s name', () => {
    show('pen1');
    const before = JSON.stringify(rec0()), steps = ed._undoStack.length;
    $(PLOT_LAYER_IDS.add).click();
    expect(shapePick()).toEqual({ plot: rec0().id, pen: null, type: 'fill', ids: [] });
    const bar = host().querySelector('[data-plot-pick]');
    expect(bar.dataset.plotPick).toBe('new');
    expect(bar.querySelector('.brick-row-head').textContent).toBe(UI_LABELS.plotPickNew);
    expect(choices('pickType')).toEqual(['both', 'fill', 'outline']);
    expect(groups()).toEqual([]); // only the pick, until Done / Cancel
    expect(host().querySelector('[data-plot-pen-title]')).toBe(null); // no layer to name yet
    pickChoice('pickType', 'outline');
    expect(shapePick().type).toBe('outline');
    expect(tap(middleOf('s3'))).toBe(true);
    expect(tap(middleOf('s1'))).toBe(true);
    expect(shapePick().ids.sort()).toEqual(['s1', 's3']);
    expect(host().querySelector('[data-plot-pick-count]').textContent).toBe('2 shapes');
    expect(document.querySelector('#plotBox').getAttribute('display')).toBe('none'); // no move box while choosing
    expect([...document.querySelectorAll('#plotDrawing [data-plot-shape]')].map((p) => [p.dataset.plotShape, p.dataset.picked])).toEqual([['s1', '1'], ['s2', '0'], ['s3', '1'], ['s4', '0']]);
    tap(middleOf('s1')); // a second tap takes it out again
    expect(shapePick().ids).toEqual(['s3']);
    expect(JSON.stringify(rec0())).toBe(before); // nothing written while choosing
    expect(ed._undoStack.length).toBe(steps);
    $(PLOT_PICK_IDS.done).click();
    expect(shapePick()).toBe(null);
    expect(ed._undoStack.length).toBe(steps + 1);
    expect(rec0().pens.map((p) => [p.name, p.type, p.colour, p.shapes])).toEqual([
      ['Red', 'both', '#c82828', ['s1', 's2']], ['Blue', 'both', '#1e3cc8', ['s3']], ['Black outline', 'outline', '#141414', ['s4']], ['Blue outline 2', 'outline', '#1e3cc8', ['s3']]]); // "Blue" is sent as "Blue fill" + "Blue outline"
    expect(activePen(rec0().id).name).toBe('Blue outline 2');
    expect(document.querySelector('#plotDrawing [data-plot-shape]')).toBe(null);
    expect(document.querySelector('#plotBox').getAttribute('display')).toBe(null); // the box is back
  });

  it('Cancel, or Done with no shape picked, adds no layer', () => {
    show('pen1');
    const before = JSON.stringify(rec0());
    $(PLOT_LAYER_IDS.add).click();
    tap(middleOf('s2'));
    $(PLOT_PICK_IDS.cancel).click();
    expect(shapePick()).toBe(null);
    expect(JSON.stringify(rec0())).toBe(before);
    $(PLOT_LAYER_IDS.add).click();
    $(PLOT_PICK_IDS.done).click();
    expect(JSON.stringify(rec0())).toBe(before);
  });

  it('Change shapes: a layer\'s own list opens picked; taps add and remove; Done writes it in the Plot\'s shape order', () => {
    show('pen1');
    $(PLOT_LAYER_IDS.change).click();
    expect(shapePick()).toMatchObject({ pen: 'pen1', type: 'both', ids: ['s1', 's2'] });
    expect(host().querySelector('[data-plot-pick]').dataset.plotPick).toBe('pen1');
    expect(choices('pickType')).toEqual([]); // its type is its own setting
    tap(middleOf('s4')); tap(middleOf('s1'));
    $(PLOT_PICK_IDS.done).click();
    expect(layer('pen1').shapes).toEqual(['s2', 's4']);
    expect(layer('pen2').shapes).toEqual(['s3']); // the other layers are untouched
  });

  it('while a pick is open a drag does not move the Plot', () => {
    startShapePick(rec0().id, 'pen1');
    const at = [...rec0().at], t = ed._plotTool, [X, Y] = middleOf('s1');
    t.start({ x: X + 3.5, y: 4.5 - Y }, {});
    if (t.move) t.move({ x: X + 4.5, y: 4.5 - Y }, {});
    if (t.end) t.end();
    expect(rec0().at).toEqual(at);
  });
});

describe('the layer\'s settings', () => {
  it('"Draws" offers the three types; a Fill + outline layer shows BOTH pickers, each with its tiles', () => {
    show('pen1');
    expect(choices('type')).toEqual(['both', 'fill', 'outline']);
    expect(host().querySelector('[data-plot-pen-title]').textContent).toBe('Layer · Red');
    expect(host().querySelector('[data-plot-pen-row="pen:widthMm"]').textContent).toContain('Line width (mm)');
    // no "pen" wording anywhere in a layer's settings (Fred 2027-01-01): the text, the tips, the labels read aloud
    const said = [host().textContent, ...[...host().querySelectorAll('[title], [aria-label]')].flatMap((e) => [e.getAttribute('title'), e.getAttribute('aria-label')])].join(' | ');
    expect(said).not.toMatch(/\bpens?\b/i);
    expect(host().querySelector('[data-plot-pen-group="pen"] .brick-row-head').textContent).toBe(UI_LABELS.plotLayerGroup);
    expect(host().querySelector('[data-plot-pen-choice="type:both"]').classList.contains('active')).toBe(true);
    expect(groups()).toEqual(['pen', 'outline', 'fill', 'shapes']);
    expect(choices('style')).toEqual(OUTLINE_STYLES.map((s) => s.id));
    expect(choices('pattern')).toEqual(FILL_PATTERNS.map((f) => f.id)); // no "None": the type says whether it fills
    expect(choices('draw')).toEqual([]); // no "Draw outline" switch either
    expect(host().querySelectorAll('[data-plot-pen-choice^="style:"] svg').length).toBe(OUTLINE_STYLES.length);
    expect(host().querySelectorAll('[data-plot-pen-choice^="pattern:"] svg').length).toBe(FILL_PATTERNS.length);
  });

  it('a Fill layer shows the fill only, an Outline layer the outline only; the choice writes the type', () => {
    show('pen1');
    pickChoice('type', 'fill');
    expect(layer('pen1').type).toBe('fill');
    expect(groups()).toEqual(['pen', 'fill', 'shapes']);
    pickChoice('type', 'outline');
    expect(groups()).toEqual(['pen', 'outline', 'shapes']);
    show('pen3'); // the black strokes: Outline from the import
    expect(groups()).toEqual(['pen', 'outline', 'shapes']);
  });

  it('its shapes: the count, Change shapes, Duplicate', () => {
    show('pen1');
    expect(host().querySelector('[data-plot-layer-count]').textContent).toBe('2 shapes');
    expect($(PLOT_LAYER_IDS.change).textContent).toBe(UI_LABELS.plotLayerChange);
    $(PLOT_LAYER_IDS.duplicate).click();
    expect(rec0().pens.map((p) => p.name)).toEqual(['Red', 'Red 2', 'Blue', 'Black outline']);
    setLayerShapes(rec0().id, 'pen2', []);
    show('pen2');
    expect(host().querySelector('[data-plot-layer-count]').textContent).toBe('0 shapes');
  });
});

describe('Send Plot lines and the plot file', () => {
  const sample = reliefSampler({ heights: new Float32Array(64).fill(0.5), nx: 8, nz: 8, widthIn: 7, heightIn: 9 });

  it('one sketch per layer, two for a Fill + outline layer: "<name> fill" in Fill, "<name> outline" in Outline', async () => {
    const fills = await loadPlotFills(), id = rec0().id;
    renamePen(id, 'pen2', 'Sky');
    addLayer(id, { type: 'fill', colour: '#c82828', shapes: ['s2'] });
    expect(recordForSend(rec0()).pens.map((p) => [p.name, p.group, p.type])).toEqual([
      ['Red fill', 'Fill', 'fill'], ['Red outline', 'Outline', 'outline'], ['Sky fill', 'Fill', 'fill'], ['Sky outline', 'Outline', 'outline'],
      ['Black outline', 'Outline', 'outline'], ['Red fill 2', 'Fill', 'fill']]);
    const payload = plotCurvesPayload({ records: [rec0()], fills, sample });
    expect(payload.pens.map((p) => [p.name, p.group])).toEqual([
      ['Red fill', 'Fill'], ['Red outline', 'Outline'], ['Sky fill', 'Fill'], ['Sky outline', 'Outline'], ['Black outline', 'Outline'], ['Red fill 2', 'Fill']]);
    // the two sketches of "Red" are exactly what the layer sends as a Fill layer and as an Outline layer: nothing twice, nothing lost
    const as = (type) => plotCurvesPayload({ records: [{ ...rec0(), pens: rec0().pens.map((p) => (p.id === 'pen1' ? { ...p, type } : p)) }], fills, sample }).pens[0];
    expect(payload.pens[0].curves).toEqual(as('fill').curves);
    expect(payload.pens[1].curves).toEqual(as('outline').curves);
    expect(payload.pens[0].curves.length).toBeGreaterThan(6); // hatch lines
    expect(payload.pens[0].curves).not.toEqual(payload.pens[1].curves);
  });

  it('a layer that draws nothing sends no sketch', async () => {
    const fills = await loadPlotFills();
    setLayerShapes(rec0().id, 'pen1', []);
    expect(plotCurvesPayload({ records: [rec0()], fills, sample }).pens.map((p) => p.name)).toEqual(['Blue fill', 'Blue outline', 'Black outline']);
  });

  it('Download plot SVG: one group per layer (not split), under the layer\'s name', async () => {
    const fills = await loadPlotFills();
    expect(readPlotDrawing(plotSvgText([rec0()], fills, 7, 9)).pens.map((p) => p.name)).toEqual(['Red', 'Blue', 'Black outline']);
  });
});

describe('Re-trace', () => {
  it('the layers stay: a shape that matches keeps its layers, a new one joins its colour\'s, a gone one leaves, a new colour gets a layer', () => {
    const id = rec0().id;
    setLayerType(id, 'pen1', 'outline');
    renamePen(id, 'pen1', 'Edges');
    addLayer(id, { type: 'fill', colour: '#c82828', shapes: ['s1'] }); // pen4 "Red fill": the first red square, also in Edges
    addLayer(id, { type: 'fill', colour: '#c82828', shapes: ['s2'] }); // pen5 "Red fill 2": only the square that goes away
    const before = rec0(), after = withRetrace(before, readPlotDrawing(ART2), null);
    expect(after.pens.slice(0, 5).map((p) => [p.id, p.name, p.type])).toEqual(before.pens.map((p) => [p.id, p.name, p.type]));
    const ids = Object.fromEntries(after.shapes.map((s) => [`${s.colour}:${Math.round(Math.min(...s.lines[0].map((q) => q[0])) * 96 / 25.4)}`, s.id]));
    expect(after.shapes.find((s) => s.id === 's1').lines).not.toEqual(before.shapes.find((s) => s.id === 's1').lines); // the new outline, the old id
    expect(after.shapes.some((s) => s.id === 's2')).toBe(false);
    const fresh = after.shapes.filter((s) => s.colour === '#c82828' && s.id !== 's1').map((s) => s.id);
    expect(fresh.length).toBe(1);
    expect(after.pens[0].shapes).toEqual(['s1', fresh[0]]); // Edges (outline): the match and the new red one
    expect(after.pens[3].shapes).toEqual(['s1', fresh[0]]); // Red fill, the colour's first fill layer: the new red one too
    expect(after.pens[4].shapes).toEqual([]); // Red fill 2 stays, empty
    expect(layerRowName(after.pens[4])).toBe('Red fill 2 · 0 shapes');
    expect(after.pens[1].shapes).toEqual([]); // Blue: its square is gone
    expect(after.pens[2].shapes).toEqual(['s4']); // the stroke matched
    expect(after.pens.slice(5).map((p) => [p.name, p.type, p.shapes.length])).toEqual([['Green', 'both', 1]]);
    expect(Object.keys(ids).length).toBe(after.shapes.length);
  });
});

describe('a saved board', () => {
  it('save and load: the same shapes, layers, types and memberships', async () => {
    const id = rec0().id;
    setLayerType(id, 'pen1', 'outline');
    addLayer(id, { type: 'fill', colour: '#c82828', shapes: ['s1'] });
    const was = JSON.parse(JSON.stringify(rec0()));
    const snap = JSON.parse(JSON.stringify({ P: { ...P } }));
    P.plotLayers = [];
    await applySnapshot(snap, null, { source: 'load' });
    expect(P.plotLayers[0]).toEqual(was);
    expect(plotRecordOf(P.plotLayers[0]).pens.map((p) => [p.name, p.lines.length])).toEqual([['Red outline', 2], ['Blue', 1], ['Black outline', 1], ['Red fill', 1]]);
  });
});
