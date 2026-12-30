/**
 * "Draw on relief" phase 2 (Fred 2026-12-30): the plot drawing's controller (main/plot-controller.js) and its controls
 * (main/plot-controls.js mountPlotControls, mounted here into a bare container: no entry point is declared yet -- Fred is
 * choosing between an Output section and a Vector layer's Relief). Import = the drawing at 100 % centred (never fitted), ONE
 * undo step; the controls list each pen at its real width and the scale as %; the 3D view gets the pens on the board; Show / Remove; the editor's plot tab draws the drawing at real pen widths
 * with the Vector Select's box -- drag inside moves, the knob turns -- and NO scale handle (held off, advisor 2026-12-30).
 * applySnapshot's heavy siblings are mocked as tests/clip-stock-top-undo.test.js does; history / state stay real.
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
import { EDITOR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { getModeHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';
import { SNAP_POLICY } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-grid.js';
import { MM_PER_IN, parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { plotOnBoard } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import {
  initPlotController, importPlotText, setPlotShown, removePlot, syncPlot, plotBox,
} from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
import { mountPlotControls } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controls.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
// 100 x 100 mm drawing box (x 100..200, y 150..250 mm), two pens
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300mm" height="400mm" viewBox="0 0 300 400">
<g id="pen-0" data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5" fill="none"><polyline points="100,150 200,150 200,250"/></g>
<g id="pen-1" data-pen-name="Green" stroke="#1a9a3a" stroke-width="0.8" fill="none"><polyline points="100,250 150,200"/><polyline points="110,240 120,230"/></g>
</svg>`;
let ui;
const $ = (part) => ui.root.querySelector(`[data-plot="${part}"]`);

const saved = { ...P };
let pv;
beforeEach(() => {
  document.body.innerHTML = BODY;
  P.plot = null; P.widthIn = 7; P.heightIn = 9;
  pv = { setPlotDrawing: vi.fn() };
  AppState.preview = pv;
  window.svgEditor = null;
  initPlotController();
  const box = document.createElement('div');
  document.body.appendChild(box);
  ui = mountPlotControls(box);
  syncPlot();
});
afterEach(() => {
  ui.unmount();
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  AppState.preview = null;
  window.svgEditor = null;
  document.body.innerHTML = '';
});

describe('declared', () => {
  it('no entry point yet (advisor 2026-12-30: Output section or Vector layer, Fred to pick); its editor tab and gesture mode are declared', () => {
    expect(SIDEBAR_TABS.flatMap((t) => t.sections)).not.toContain('panel-plot');
    expect(document.querySelector('.panel-plot')).toBe(null);
    expect(EDITOR_TABS.find((t) => t.id === 'plot')).toMatchObject({ buttonId: null, panelId: 'editorPlotPanel', modes: ['select', 'plotPlace'] });
    expect(getModeHandler('plotPlace')).not.toBe(getModeHandler('select'));
    expect(SNAP_POLICY.plotPlace).toBe('none');
  });
});

describe('the controls', () => {
  it('no drawing: only the Import button', () => {
    expect($('info').hidden).toBe(true);
    expect($('import').textContent).toBe('Import plot SVG');
  });

  it('an import: 100 %, centred, each pen at its real width; the 3D view gets the pens on the board', () => {
    importPlotText(SVG, 'rose.svg');
    expect(P.plot).toMatchObject({ name: 'rose.svg', at: [0, 0], turn: 0, scale: 1, show: true });
    expect($('info').hidden).toBe(false);
    expect($('name').textContent).toBe('rose.svg · 100 x 100 mm');
    expect([...$('pens').children].map((li) => li.textContent)).toEqual(['Blue · 0.5 mm · 1 line', 'Green · 0.8 mm · 2 lines']);
    expect($('place').textContent).toBe('X 0.00 in · Y 0.00 in · turned 0° · 100 %');
    expect($('scale-note').hidden).toBe(true);
    expect($('import').textContent).toBe('Replace plot SVG');
    const pens = pv.setPlotDrawing.mock.calls.at(-1)[0];
    expect(pens).toEqual(plotOnBoard(P.plot, parsePlotSvg(SVG)));
    expect(pens.map((p) => p.widthMm)).toEqual([0.5, 0.8]);
  });

  it('a file with no lines is refused and nothing changes', () => {
    expect(() => importPlotText('<svg width="10mm" height="10mm"></svg>', 'empty.svg')).toThrow('This file has no lines to draw.');
    expect(P.plot).toBe(null);
  });

  it('a drawing at another scale shows its % and the fills note (detection only: nothing changes)', () => {
    importPlotText(SVG, 'rose.svg');
    P.plot = { ...P.plot, scale: 1.5 };
    syncPlot();
    expect($('place').textContent).toBe('X 0.00 in · Y 0.00 in · turned 0° · 150 %');
    expect($('scale-note').hidden).toBe(false);
    expect($('scale-note').textContent).toBe('Fills were spaced for 100%: at 150% the hatch lines are further apart.');
    expect(P.plot.scale).toBe(1.5);
  });

  it('Show off: the 3D view has no drawing; Remove: no drawing at all', () => {
    importPlotText(SVG, 'rose.svg');
    setPlotShown(false);
    expect(P.plot.show).toBe(false);
    expect(pv.setPlotDrawing.mock.calls.at(-1)[0]).toBe(null);
    removePlot();
    expect(P.plot).toBe(null);
    expect($('info').hidden).toBe(true);
  });

  it("the controls' own Show box and Remove button drive it; a second mount (another entry point) stays in step", () => {
    const other = mountPlotControls(document.body.appendChild(document.createElement('div')));
    importPlotText(SVG, 'rose.svg');
    expect(other.root.querySelector('[data-plot="info"]').hidden).toBe(false);
    const show = $('show');
    show.checked = false;
    show.dispatchEvent(new Event('change'));
    expect(P.plot.show).toBe(false);
    expect(other.root.querySelector('[data-plot="show"]').checked).toBe(false);
    $('remove').click();
    expect(P.plot).toBe(null);
    expect(other.root.querySelector('[data-plot="info"]').hidden).toBe(true);
    other.unmount();
  });

  it('the import is ONE undo step: Undo takes the drawing away (P, the sidebar, the 3D view)', async () => {
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    importPlotText(SVG, 'rose.svg');
    expect(globalHistoryLog.length).toBe(n + 1);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.plot).toBe(null);
    expect($('info').hidden).toBe(true);
    expect(pv.setPlotDrawing.mock.calls.at(-1)[0]).toBe(null);
  });
});

describe("the editor's plot tab", () => {
  let ed, sketch;
  beforeEach(() => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sketch = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(sketch);
    document.body.appendChild(svg);
    ed = { _sketchLayer: { node: sketch, attr(k, v) { if (v == null) sketch.removeAttribute(k); else sketch.setAttribute(k, v); return this; } }, _currentMode: 'select', setMode(m) { this._currentMode = m; } };
    window.svgEditor = ed;
    // the canvas at 100 px per inch (jsdom draws nothing: its CTM is the identity, 1 px = 1 in)
    let proto = Object.getPrototypeOf(sketch);
    while (proto && !Object.prototype.hasOwnProperty.call(proto, 'getScreenCTM')) proto = Object.getPrototypeOf(proto);
    ctm = vi.spyOn(proto, 'getScreenCTM').mockReturnValue({ a: 100, d: 100 });
    importPlotText(SVG, 'rose.svg');
  });
  let ctm;
  afterEach(() => { setEditorTab('artwork'); ctm.mockRestore(); });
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

  it('the box: the knob only -- no corner squares (the scale handle is held off)', () => {
    setEditorTab('plot');
    const box = plotBox();
    expect(box.records.map((r) => r.kind)).toEqual(['rotate']);
    expect(document.querySelectorAll('#plotBox rect.plot-handle').length).toBe(0);
    expect(document.querySelectorAll('#plotBox circle.plot-handle').length).toBe(1);
    // the box is the drawing's: 100 mm at 1 mm = 1 mm
    expect(box.place.sizeIn.w * box.place.scale.x).toBeCloseTo(100 / MM_PER_IN, 9);
  });

  it('a drag inside the drawing moves it by the drag (board +Y up); its scale stays 100 %', () => {
    setEditorTab('plot');
    const c = { x: 3.5, y: 4.5 }; // the board centre in editor inches
    expect(drag(c, { x: c.x + 1, y: c.y + 0.5 })).toBe(true);
    expect(P.plot.at[0]).toBeCloseTo(1, 9);
    expect(P.plot.at[1]).toBeCloseTo(-0.5, 9);
    expect(P.plot.scale).toBe(1);
    expect($('place').textContent).toBe('X 1.00 in · Y -0.50 in · turned 0° · 100 %');
    expect(pv.setPlotDrawing.mock.calls.at(-1)[0]).toEqual(plotOnBoard(P.plot, parsePlotSvg(SVG)));
  });

  it("the knob turns it about its centre (a quarter turn ccw when dragged round to the left)", () => {
    setEditorTab('plot');
    const knob = plotBox().records[0];
    const c = { x: 3.5, y: 4.5 }, r = Math.hypot(knob.hx - c.x, knob.hy - c.y);
    expect(drag({ x: knob.hx, y: knob.hy }, { x: c.x - r, y: c.y })).toBe(true);
    expect(P.plot.turn).toBeCloseTo(90, 6);
    expect(P.plot.at).toEqual([0, 0]);
    expect(P.plot.scale).toBe(1);
  });

  it('a press off the drawing does nothing; outside the plot tab the tool does nothing', () => {
    setEditorTab('plot');
    expect(drag({ x: 0.2, y: 0.2 }, { x: 1, y: 1 })).toBe(false);
    setEditorTab('artwork');
    expect(drag({ x: 3.5, y: 4.5 }, { x: 4.5, y: 4.5 })).toBe(false);
    expect(P.plot.at).toEqual([0, 0]);
  });
});
