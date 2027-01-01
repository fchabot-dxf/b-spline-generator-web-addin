/**
 * The PLOT features (Draw on relief, Fred 2026-12-30): main/plot-controller.js. EACH import is a NEW Plot feature with ONE PEN
 * LAYER PER PEN (Fred, via the advisor), at 100 % centred (never fitted), ONE undo step; several Plots coexist, each with its own
 * placement; the 3D view gets every shown Plot's visible pens; a pen's eye and the Plot's Preview / Steep switches are one step
 * each. The editor's plot tab draws every Plot at real pen widths with the ACTIVE Plot's box (the Vector Select's) -- drag inside
 * moves, the knob turns -- and NO scale handle (held off, advisor 2026-12-30); each move / turn is ONE editor undo step (the
 * 'plotLayers' undo part rides in the editor's entries). applySnapshot's heavy siblings are mocked as
 * tests/clip-stock-top-undo.test.js does; history / state stay real.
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
import { setEditorTab, EDITOR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { getModeHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';
import { SNAP_POLICY } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-grid.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { MM_PER_IN } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { plotOnBoard, plotRecordOf } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import {
  initPlotController, importPlotFile as importFitted, fitPlotToBoard, openPlotImport, setPlotFlag, removePlot, renamePlot, setPenVisible, movePen, canMovePen, reorderPlots,
  syncPlot, plotBox, setActivePlot, activePlot,
  setPenColour, setPenWidth, setPenShowWidth, setPenOutline, setPenFill, setPenShapesFrom, addPen, removePen, activePen, setActivePen,
} from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
// 100 x 100 mm drawing box (x 100..200, y 150..250 mm), two pens
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300mm" height="400mm" viewBox="0 0 300 400">
<g id="pen-0" data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5" fill="none"><polyline points="100,150 200,150 200,250"/></g>
<g id="pen-1" data-pen-name="Green" stroke="#1a9a3a" stroke-width="0.8" fill="none"><polyline points="100,250 150,200"/><polyline points="110,240 120,230"/></g>
</svg>`;
const SQUARE = '<svg width="60mm" height="60mm"><g data-pen-name="Black" stroke="#202020" stroke-width="0.5" fill="none"><polyline points="10,10 50,10 50,50 10,50 10,10"/></g></svg>';
const ONE = '<svg width="50mm" height="50mm"><g data-pen-name="Red" stroke="#d01010" stroke-width="0.3" fill="none"><polyline points="0,0 50,50"/></g></svg>';
// most tests here are about placement at a KNOWN size: put a fresh import back at 100 % centred (the import itself fits it to the board)
const importPlotFile = (text, name) => {
  const rec = importFitted(text, name);
  P.plotLayers = P.plotLayers.map((r) => (r.id === rec.id ? { ...r, at: [0, 0], scale: 1 } : r));
  syncPlot();
  return P.plotLayers.find((r) => r.id === rec.id);
};
const lastPens = () => pv.setPlotDrawing.mock.calls.at(-1)[0];

const saved = { ...P };
let pv;
beforeEach(() => {
  document.body.innerHTML = BODY;
  P.plotLayers = []; P.widthIn = 7; P.heightIn = 9;
  pv = { setPlotDrawing: vi.fn() };
  AppState.preview = pv;
  window.svgEditor = null;
  setActivePlot(null);
  initPlotController();
  syncPlot();
});
afterEach(() => {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  AppState.preview = null;
  window.svgEditor = null;
  document.body.innerHTML = '';
});

describe('declared', () => {
  it('a Plot lives in the layer stack, not a sidebar section; its editor tab (feature plot) and gesture mode are declared', () => {
    expect(SIDEBAR_TABS.flatMap((t) => t.sections)).not.toContain('panel-plot');
    expect(document.querySelector('.panel-plot')).toBe(null);
    expect(EDITOR_TABS.find((t) => t.id === 'plot')).toMatchObject({ feature: 'plot', buttonId: null, panelId: 'editorPlotPanel', modes: ['select', 'plotPlace'] });
    expect(getModeHandler('plotPlace')).not.toBe(getModeHandler('select'));
    expect(SNAP_POLICY.plotPlace).toBe('none');
  });
});

describe('importing', () => {
  it('an import is a new Plot: one pen layer per pen, fitted to the board and centred; the 3D view gets its pens on the board', () => {
    const rec = importFitted(SVG, 'rose.svg');
    expect(P.plotLayers.length).toBe(1);
    expect(rec).toMatchObject({ id: 'p1', name: 'Plot 1', source: 'rose.svg', at: [0, 0], turn: 0, show: true, steep: true });
    expect(rec.scale).toBeGreaterThan(1); // the 100 x 100 mm drawing is smaller than the board: scaled up
    expect(rec.pens.map((p) => [p.name, p.widthMm, p.lines.length])).toEqual([['Blue', 0.5, 1], ['Green', 0.8, 2]]);
    expect(lastPens()).toEqual(plotOnBoard(rec));
    expect(activePlot().id).toBe('p1');
  });

  it('a second import is ANOTHER Plot with its own pens and placement; the 3D view gets both', () => {
    const a = importPlotFile(SVG, 'rose.svg'), b = importPlotFile(ONE, 'line.svg');
    expect(P.plotLayers.map((r) => [r.id, r.name, r.pens.length])).toEqual([['p1', 'Plot 1', 2], ['p2', 'Plot 2', 1]]);
    expect(activePlot().id).toBe('p2');
    expect(lastPens().map((p) => p.name)).toEqual(['Blue', 'Green', 'Red']);
    expect(lastPens()).toEqual([...plotOnBoard(a), ...plotOnBoard(b)]);
  });

  it('an ordinary SVG (a Trace export) is a new Plot too: one pen per colour, fitted to the board, its filled shapes hatched in the 3D view (Fred 2026-12-31)', async () => {
    const { loadPlotFills } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js');
    await loadPlotFills();
    const rec = importFitted(readFileSync('tests/fixtures/trace-3colour-px.svg', 'utf8'), 'trace.svg');
    // one LAYER per colour, Fill + outline, named by its colour's word (Fred 2027-01-01)
    expect(rec.pens.map((p) => [p.name, p.colour, p.type, p.fill])).toEqual([
      ['Red', '#c82828', 'both', { pattern: 'hatch' }], ['Green', '#28a03c', 'both', { pattern: 'hatch' }], ['Blue', '#1e3cc8', 'both', { pattern: 'hatch' }]]);
    expect(rec.at).toEqual([0, 0]);
    expect(rec.scale).toBeGreaterThan(5); // a 32 x 24 mm drawing fitted to the 7 x 9 in board
    const pens = lastPens();
    expect(pens.map((p) => p.colour)).toEqual(['#c82828', '#28a03c', '#1e3cc8']);
    expect(pens.map((p) => p.lines.length > plotRecordOf(rec).pens.find((q) => q.colour === p.colour).lines.length)).toEqual([true, true, true]); // outlines + hatch
    expect(pens).toEqual(plotOnBoard(rec, (await loadPlotFills())));
  });

  it('a file with no lines is refused and nothing changes', () => {
    expect(() => importPlotFile('<svg width="10mm" height="10mm"></svg>', 'empty.svg')).toThrow('This file has no lines to draw.');
    expect(P.plotLayers).toEqual([]);
  });

  it("'+ Add feature' > Plot: the file picker; a picked file becomes a new Plot, then onDone gets it", async () => {
    const done = vi.fn();
    const input = openPlotImport(done);
    expect(input.type).toBe('file');
    expect(input.accept).toContain('.svg');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'rose.svg', text: async () => SVG }] });
    await input.onchange();
    expect(P.plotLayers.length).toBe(1);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', source: 'rose.svg' }));
  });

  it('the import is ONE undo step: Undo takes the Plot away (P, the 3D view)', async () => {
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    importPlotFile(SVG, 'rose.svg');
    expect(globalHistoryLog.length).toBe(n + 1);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.plotLayers).toEqual([]);
    expect(lastPens()).toBe(null);
  });
});

describe('its switches and pen layers', () => {
  it('Preview off: that Plot leaves the 3D view (the other stays); Delete removes it', () => {
    const a = importPlotFile(SVG, 'rose.svg'), b = importPlotFile(ONE, 'line.svg');
    expect(setPlotFlag(a.id, 'show', false)).toBe(true);
    expect(lastPens().map((p) => p.name)).toEqual(['Red']);
    expect(removePlot(b.id)).toBe(true);
    expect(lastPens()).toBe(null);
    expect(P.plotLayers.map((r) => r.id)).toEqual(['p1']);
  });

  it("the steep spots are the 3D view's pill, not a Plot switch: no 'steep' flag is written (Fred 2026-12-30, one place only)", () => {
    const a = importPlotFile(SVG, 'rose.svg');
    expect(setPlotFlag(a.id, 'steep', false)).toBe(false);
    expect(P.plotLayers[0].steep).toBe(true); // as imported
    expect(lastPens().every((p) => !('markSteep' in p))).toBe(true);
  });

  it("a pen's eye: hidden from the 3D view and the board, the Plot's box unchanged; rename / move a pen", () => {
    const a = importPlotFile(SVG, 'rose.svg');
    expect(setPenVisible(a.id, 'pen1', false)).toBe(true);
    expect(lastPens().map((p) => p.name)).toEqual(['Green']);
    expect(canMovePen(a.id, 'pen1', -1)).toBe(false);
    expect(movePen(a.id, 'pen1', 1)).toBe(true);
    expect(P.plotLayers[0].pens.map((p) => p.name)).toEqual(['Green', 'Blue']);
    expect(renamePlot(a.id, 'Roses')).toBe(true);
    expect(P.plotLayers[0].name).toBe('Roses');
  });

  it("a pen's colour, width, Show pen width and outline are ONE step each (Undo puts the pen back); the width keeps its declared range", async () => {
    const a = importPlotFile(SVG, 'rose.svg');
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    expect(setPenColour(a.id, 'pen1', '#FF0000')).toBe(true);
    expect(setPenColour(a.id, 'pen1', '#ff0000')).toBe(false); // the same: no step
    expect(setPenWidth(a.id, 'pen1', 9)).toBe(true);
    expect(setPenShowWidth(a.id, 'pen1', false)).toBe(true);
    expect(setPenOutline(a.id, 'pen1', 'style', 'dashed')).toBe(true);
    expect(setPenOutline(a.id, 'pen1', 'dash_length', 4)).toBe(true);
    expect(setPenOutline(a.id, 'pen1', 'style', 'wavy')).toBe(false); // not a declared style
    expect(globalHistoryLog.length).toBe(n + 5);
    const p = P.plotLayers[0].pens[0];
    expect(p).toMatchObject({ colour: '#ff0000', widthMm: 5, showWidth: false, outline: { style: 'dashed', dash_length: 4 } });
    const blue = lastPens().find((q) => q.name === 'Blue');
    expect(blue).toMatchObject({ colour: '#ff0000', widthMm: 5, showWidth: false });
    expect(blue.lines.length).toBeGreaterThan(1); // dashed
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.plotLayers[0].pens[0].outline).toEqual({ style: 'dashed' });
  });

  it("a pen's fill (the shared patterns): ONE step, drawn in the 3D view; a pattern that is not declared writes nothing", async () => {
    const a = importPlotFile(SQUARE, 'square.svg');
    expect(lastPens()[0].lines.length).toBe(1);
    expect(await setPenFill(a.id, 'pen1', 'pattern', 'hatch')).toBe(true);
    expect(await setPenFill(a.id, 'pen1', 'spacing', 5)).toBe(true);
    expect(await setPenFill(a.id, 'pen1', 'pattern', 'plaid')).toBe(false);
    expect(P.plotLayers[0].pens[0].fill).toEqual({ pattern: 'hatch', spacing: 5 });
    expect(lastPens()[0].lines.length).toBeGreaterThan(5); // the outline + its hatch
  });

  it("Add pen: on top, the active pen, filling the first pen's shapes; Delete pen: a pen that took its shapes draws its own again", async () => {
    const a = importPlotFile(SQUARE, 'square.svg');
    const p = addPen(a.id);
    expect(P.plotLayers[0].pens.map((q) => q.id)).toEqual(['pen1', 'pen2']);
    expect(p).toMatchObject({ shapesFrom: 'pen1', fill: { pattern: 'hatch' }, outline: { draw: false } });
    expect(activePen(a.id).id).toBe('pen2');
    setActivePen(a.id, 'pen1');
    expect(activePen(a.id).id).toBe('pen1');
    expect(setPenShapesFrom(a.id, 'pen2', 'pen2')).toBe(true); // its own lines (none)
    expect(P.plotLayers[0].pens[1].shapesFrom).toBeUndefined();
    expect(setPenShapesFrom(a.id, 'pen2', 'pen1')).toBe(true);
    expect(removePen(a.id, 'pen1')).toBe(true);
    expect(P.plotLayers[0].pens.map((q) => [q.id, q.shapesFrom])).toEqual([['pen2', undefined]]);
  });

  it('reorderPlots: the Plots in the given order (a stack drop); the same order writes nothing', () => {
    importPlotFile(SVG, 'rose.svg'); importPlotFile(ONE, 'line.svg');
    expect(reorderPlots(['p1', 'p2'])).toBe(false);
    expect(reorderPlots(['p2', 'p1'])).toBe(true);
    expect(P.plotLayers.map((r) => r.id)).toEqual(['p2', 'p1']);
  });
});

describe("the editor's plot tab", () => {
  let ed, sketch, ctm, modal;
  beforeEach(() => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sketch = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(sketch);
    document.body.appendChild(svg);
    // the editor's own undo: pushState records the entry (with its declared parts), undo restores the one before
    ed = { _sketchLayer: { node: sketch, attr(k, v) { if (v == null) sketch.removeAttribute(k); else sketch.setAttribute(k, v); return this; } }, _currentMode: 'select', setMode(m) { this._currentMode = m; },
      _undoStack: [], pushState() { this._undoStack.push({ parts: takeUndoParts() }); }, undo() { this._undoStack.pop(); restoreUndoParts(this._undoStack.at(-1).parts); } };
    window.svgEditor = ed;
    // the canvas at 100 px per inch (happy-dom draws nothing: its CTM is the identity, 1 px = 1 in)
    let proto = Object.getPrototypeOf(sketch);
    while (proto && !Object.prototype.hasOwnProperty.call(proto, 'getScreenCTM')) proto = Object.getPrototypeOf(proto);
    ctm = vi.spyOn(proto, 'getScreenCTM').mockReturnValue({ a: 100, d: 100 });
    importPlotFile(SVG, 'rose.svg');
    modal = document.getElementById('svgEditorModal');
    modal.style.display = 'block'; // the editor is up: a Plot change is the editor's step
    ed.pushState(); // the editor's opening entry
  });
  afterEach(() => { setEditorTab('artwork'); ctm.mockRestore(); modal.style.display = 'none'; });
  const drag = (from, to, e = {}) => {
    const t = ed._plotTool;
    const began = t.start(from, e);
    if (began) { t.move({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, e); t.move(to, e); t.end(); }
    return began;
  };

  it('entering it arms the move / turn tool and draws the pens at their real widths over the drawing', () => {
    setEditorTab('plot');
    expect(ed._currentMode).toBe('plotPlace');
    const g = document.getElementById('plotDrawing');
    expect(g.previousSibling).toBe(sketch);
    const pens = [...g.querySelectorAll('[data-plot-pen]')];
    expect(pens.map((p) => [p.getAttribute('data-plot-pen'), Number((Number(p.getAttribute('stroke-width')) * MM_PER_IN).toFixed(9))])).toEqual([['Blue', 0.5], ['Green', 0.8]]);
    expect(pens[1].querySelectorAll('polyline').length).toBe(2);
  });

  it('every Plot is drawn; the box is the ACTIVE one only: its four corner squares (scale) and the knob', () => {
    importPlotFile(ONE, 'line.svg');
    setEditorTab('plot');
    expect([...document.querySelectorAll('#plotDrawing g.plot-ink')].map((g) => g.getAttribute('data-plot-id'))).toEqual(['p1', 'p2']);
    let box = plotBox();
    expect(box.id).toBe('p2');
    expect(box.records.map((r) => r.kind)).toEqual(['scale', 'scale', 'scale', 'scale', 'rotate']);
    expect(document.querySelectorAll('#plotBox rect.plot-handle').length).toBe(4);
    expect(document.querySelectorAll('#plotBox circle.plot-handle').length).toBe(1);
    setActivePlot('p1');
    box = plotBox();
    expect(box.id).toBe('p1');
    expect(box.place.sizeIn.w * box.place.scale.x).toBeCloseTo(100 / MM_PER_IN, 9); // the Plot's: 100 mm at 1 mm = 1 mm
  });

  it('a drag inside moves the whole Plot by the drag (board +Y up), 100 % kept -- ONE editor undo step, which Undo puts back', () => {
    setEditorTab('plot');
    const n = ed._undoStack.length;
    const c = { x: 3.5, y: 4.5 }; // the board centre in editor inches
    expect(drag(c, { x: c.x + 1, y: c.y + 0.5 })).toBe(true);
    const rec = P.plotLayers[0];
    expect(rec.at[0]).toBeCloseTo(1, 9);
    expect(rec.at[1]).toBeCloseTo(-0.5, 9);
    expect(rec.scale).toBe(1);
    expect(document.getElementById('editorPlotPlace').textContent).toBe('X 1.00 in · Y -0.50 in · turned 0° · 100 %');
    expect(lastPens()).toEqual(plotOnBoard(rec));
    expect(ed._undoStack.length).toBe(n + 1);
    ed.undo();
    expect(P.plotLayers[0].at).toEqual([0, 0]);
    expect(lastPens()).toEqual(plotOnBoard(P.plotLayers[0]));
  });

  it('the knob turns it about its centre (a quarter turn ccw when dragged round to the left): ONE step', () => {
    setEditorTab('plot');
    const n = ed._undoStack.length;
    const knob = plotBox().records.find((r) => r.kind === 'rotate');
    const c = { x: 3.5, y: 4.5 }, r = Math.hypot(knob.hx - c.x, knob.hy - c.y);
    expect(drag({ x: knob.hx, y: knob.hy }, { x: c.x - r, y: c.y })).toBe(true);
    expect(P.plotLayers[0].turn).toBeCloseTo(90, 6);
    expect(P.plotLayers[0].at).toEqual([0, 0]);
    expect(P.plotLayers[0].scale).toBe(1);
    expect(ed._undoStack.length).toBe(n + 1);
  });

  it('a corner drag RESIZES it (uniform, the opposite corner kept): ONE step; the ink is drawn at the new size, the pen widths kept', () => {
    setEditorTab('plot');
    const n = ed._undoStack.length;
    const q0 = plotBox().place, corner = plotBox().records.find((r) => r.kind === 'scale');
    const anchor = { x: corner.ax, y: corner.ay };
    // drag the corner away from its opposite corner to twice the distance: 200 %
    expect(drag({ x: corner.hx, y: corner.hy }, { x: anchor.x + 2 * (corner.hx - anchor.x), y: anchor.y + 2 * (corner.hy - anchor.y) })).toBe(true);
    const rec = P.plotLayers[0];
    expect(rec.scale).toBeCloseTo(2, 6);
    expect(ed._undoStack.length).toBe(n + 1);
    // the opposite corner did not move (editor inches back to board: X = x - 3.5, Y = 4.5 - y)
    const [ax, ay] = [anchor.x - 3.5, 4.5 - anchor.y];
    const corners = (q) => { const w = q.sizeIn.w * q.scale.x / 2, h = q.sizeIn.h * q.scale.y / 2; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [q.at[0] + u, q.at[1] + v]); };
    expect(Math.min(...corners(plotBox().place).map(([x, y]) => Math.hypot(x - ax, y - ay)))).toBeLessThan(1e-6);
    expect(plotBox().place.sizeIn).toEqual(q0.sizeIn);
    const pens = [...document.querySelectorAll('#plotDrawing g.plot-ink[data-plot-id="p1"] [data-plot-pen]')];
    expect(pens.map((g) => Number((Number(g.getAttribute('stroke-width')) * MM_PER_IN).toFixed(9)))).toEqual([0.5, 0.8]);
    expect(document.querySelector('#plotDrawing g.plot-ink[data-plot-id="p1"]').getAttribute('transform')).not.toMatch(/scale/);
    expect(document.getElementById('editorPlotPlace').textContent).toMatch(/200 %$/);
    ed.undo();
    expect(P.plotLayers[0].scale).toBe(1);
  });

  it('a press off the drawing does nothing (no step); outside the plot tab the tool does nothing', () => {
    setEditorTab('plot');
    const n = ed._undoStack.length;
    expect(drag({ x: 0.2, y: 0.2 }, { x: 1, y: 1 })).toBe(false);
    setEditorTab('artwork');
    expect(drag({ x: 3.5, y: 4.5 }, { x: 4.5, y: 4.5 })).toBe(false);
    expect(P.plotLayers[0].at).toEqual([0, 0]);
    expect(ed._undoStack.length).toBe(n);
  });
});

describe('Fit to board (Fred 2026-12-31: "Resize svg to board for convenience")', () => {
  const ink = (rec) => {
    const pts = plotOnBoard(rec).flatMap((p) => p.lines.flat());
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const box = (w, h) => `<svg width="${w}mm" height="${h}mm"><g data-pen-name="Big" stroke="#000" stroke-width="0.7" fill="none"><polyline points="0,0 ${w},0 ${w},${h} 0,${h}"/></g></svg>`;
  const within = (b) => b.x0 >= -P.widthIn / 2 && b.x1 <= P.widthIn / 2 && b.y0 >= -P.heightIn / 2 && b.y1 <= P.heightIn / 2;

  it('an SVG 10x the board lands inside the board, centred, aspect kept, pen width unchanged; the board is not resized', () => {
    const [w0, h0] = [P.widthIn, P.heightIn];
    const W = 10 * P.widthIn * MM_PER_IN;
    const rec = importFitted(box(W, W / 2), 'huge.svg');
    const b = ink(rec);
    expect(within(b)).toBe(true);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(0, 6);
    expect((b.y0 + b.y1) / 2).toBeCloseTo(0, 6);
    expect((b.x1 - b.x0) / (b.y1 - b.y0)).toBeCloseTo(2, 6);
    expect(rec.scale).toBeLessThan(0.2);
    expect(rec.pens[0].widthMm).toBe(0.7);
    expect(plotOnBoard(rec)[0].widthMm).toBe(0.7);
    expect([P.widthIn, P.heightIn]).toEqual([w0, h0]);
  });
  it('a tiny SVG is scaled up to fit', () => {
    const rec = importFitted(box(10, 5), 'tiny.svg');
    const b = ink(rec);
    expect(rec.scale).toBeGreaterThan(5);
    expect(within(b)).toBe(true);
    expect(b.x1 - b.x0).toBeGreaterThan(P.widthIn * 0.85);
    expect(rec.pens[0].widthMm).toBe(0.7);
  });
  it('Fit to board re-fits a moved and resized Plot in ONE undo step; Undo puts it back', async () => {
    const rec = importFitted(box(400, 200), 'a.svg');
    P.plotLayers = P.plotLayers.map((r) => ({ ...r, at: [1, -1], scale: 0.1 }));
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    expect(fitPlotToBoard(rec.id)).toBe(true);
    expect(globalHistoryLog.length).toBe(n + 1);
    const r = P.plotLayers[0];
    expect(r.at).toEqual([0, 0]);
    expect(r.scale).toBeCloseTo(rec.scale, 9);
    expect(within(ink(r))).toBe(true);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.plotLayers[0]).toMatchObject({ at: [1, -1], scale: 0.1 });
  });
  it('a Plot turned a quarter still fits (its turned box is what is fitted)', () => {
    const rec = importFitted(box(400, 200), 'a.svg');
    P.plotLayers = P.plotLayers.map((r) => ({ ...r, turn: 90 }));
    fitPlotToBoard(rec.id);
    expect(within(ink(P.plotLayers[0]))).toBe(true);
  });
  it('the Fit button is in the Plot panel and fits the active Plot', () => {
    const rec = importFitted(box(400, 200), 'a.svg');
    P.plotLayers = P.plotLayers.map((r) => ({ ...r, at: [1, 1], scale: 0.05 }));
    document.getElementById('editorPlotFit').click();
    expect(P.plotLayers[0].at).toEqual([0, 0]);
    expect(P.plotLayers[0].scale).toBeCloseTo(rec.scale, 9);
  });
});
