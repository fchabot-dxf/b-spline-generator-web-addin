/**
 * A Plot's PEN SETTINGS (Fred 2026-12-30, "B: full settings inside bspline"): main/plot-pen-panel.js PLOT_PEN_SETTINGS rendered
 * into #plotPenSettings -- the active pen's colour, width (Sketch's PEN_WIDTH range), Show pen width, Shapes from, and the pen
 * plotter's toolpaths: Outline (Draw outline, Style, the style's declared params) and Fill (Pattern, the pattern's declared params),
 * every option and range READ from the pinned shared copy (core/plot/shared/). Each change is ONE undo step (main/plot-controller.js).
 * The block's home is the editor's Plot tab; the sidebar card hosts it in a pen row's layer section (main/layer-stack.js HOSTED).
 * The real palette markup, the real controller and history; applySnapshot's heavy siblings mocked as tests/plot-controller.test.js.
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

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { startHistoryAt, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { OUTLINE_STYLES } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/outlines/index.js';
import { DASH_LENGTH, DASH_GAP } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/outlines/utils.js';
import { FILL_PATTERNS, fillPattern } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/fills/index.js';
import { loadPlotFills } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';
import { initPlotController, importPlotFile, setActivePlot, setActivePen, addPen } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
import {
  PLOT_PEN_SETTINGS, PLOT_PEN_BLOCK, renderPlotPenSettings, initPlotPenPanel, sliderId, toolpathIcon,
} from '../bspline-frame-builder/b-spline-gen/html/main/plot-pen-panel.js';
import { HOSTED } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const SQUARE = '<svg width="60mm" height="60mm"><g data-pen-name="Black" stroke="#202020" stroke-width="0.5" fill="none"><polyline points="10,10 50,10 50,50 10,50 10,10"/></g></svg>';
const $ = (id) => document.getElementById(id);
const host = () => $(PLOT_PEN_BLOCK);
const choices = (rowId) => [...host().querySelectorAll(`[data-plot-pen-choice^="${rowId}:"]`)].map((b) => b.dataset.plotPenChoice.slice(rowId.length + 1));
const activeChoice = (rowId) => { const b = host().querySelector(`[data-plot-pen-choice^="${rowId}:"].active`); return b ? b.dataset.plotPenChoice.slice(rowId.length + 1) : null; };
const pick = (rowId, value) => host().querySelector(`[data-plot-pen-choice="${rowId}:${value}"]`).click();
const params = (group) => [...host().querySelectorAll(`[data-plot-pen-row^="${group}:"]`)].map((r) => r.dataset.plotPenRow.slice(group.length + 1));
const commitNumber = (input, v) => { input.value = String(v); input.dispatchEvent(new Event('change')); };
const pen = () => P.plotLayers[0].pens.at(-1);

const saved = { ...P };
beforeEach(async () => {
  document.body.innerHTML = BODY;
  P.plotLayers = []; P.widthIn = 7; P.heightIn = 9;
  AppState.preview = { setPlotDrawing: vi.fn() };
  window.svgEditor = null;
  setActivePlot(null);
  initPlotController();
  initPlotPenPanel();
});
afterEach(() => {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  AppState.preview = null;
  document.body.innerHTML = '';
});

describe('declared', () => {
  it('its home is the editor Plot tab; a Plot card hosts it in a pen row\'s layer section', () => {
    expect(host().closest('#editorPlotPanel')).not.toBe(null);
    expect(HOSTED.find((h) => h.content === PLOT_PEN_BLOCK)).toMatchObject({ park: 'editorPlotBody', hosts: ['plot'], editorHome: true, section: 'layer' });
    expect($('editorPlotBody').contains(host())).toBe(true);
  });

  it('the pen plotter\'s groups and controls, the options read from the shared copy', async () => {
    expect(PLOT_PEN_SETTINGS.map((g) => [g.id, g.rows.map((r) => r.id)])).toEqual([
      ['pen', ['colour', 'width', 'showWidth', 'shapesFrom']], ['outline', ['draw', 'style', 'outlineParams']], ['fill', ['pattern', 'fillParams']]]);
    const fills = await loadPlotFills();
    const row = (g, id) => PLOT_PEN_SETTINGS.find((x) => x.id === g).rows.find((r) => r.id === id);
    expect(row('outline', 'style').options().map(([v]) => v)).toEqual(OUTLINE_STYLES.map((s) => s.id));
    expect(row('fill', 'pattern').options(null, null, fills).map(([v]) => v)).toEqual(['none', ...FILL_PATTERNS.map((e) => e.id)]);
    expect(row('pen', 'width').field).toMatchObject({ min: 0.05, max: 5, default: 0.5 }); // Sketch's PEN_WIDTH
  });
});

describe('the panel', () => {
  it('nothing on the board: empty; an imported Plot: its active pen, every Outline control, Style from the shared list', async () => {
    expect(host().childElementCount).toBe(0);
    importPlotFile(SQUARE, 'square.svg');
    await loadPlotFills();
    renderPlotPenSettings();
    expect(host().textContent).toContain('Pen · Black');
    expect($('plotPen_colour').value).toBe('#202020');
    const w = $(sliderId('pen', 'widthMm'));
    expect([w.min, w.max, w.step, w.value]).toEqual(['0.05', '5', '0.05', '0.5']);
    expect(choices('showWidth')).toEqual(['on', 'off']);
    expect(choices('shapesFrom')).toEqual([]); // one pen: no other pen's shapes to take
    expect(choices('draw')).toEqual(['on', 'off']);
    expect(activeChoice('draw')).toBe('on');
    expect(choices('style')).toEqual(['normal', 'dashed', 'jagged']);
    expect(activeChoice('style')).toBe('normal');
    expect($('plotPen_styleChip')).not.toBe(null); // the app's one icon picker (main/icon-select.js)
    expect(params('outline')).toEqual(['passes']);
    expect(choices('pattern')).toEqual(['none', ...FILL_PATTERNS.map((e) => e.id)]);
    expect(activeChoice('pattern')).toBe('none');
    expect(params('fill')).toEqual([]);
  });

  it('Style Dashed: the dashed params appear with the shared ranges; each change is ONE step written to the pen', async () => {
    importPlotFile(SQUARE, 'square.svg');
    await loadPlotFills();
    renderPlotPenSettings();
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    pick('style', 'dashed');
    await vi.waitFor(() => expect(params('outline')).toEqual(['passes', 'dash_length', 'dash_gap']));
    const len = $(sliderId('outline', 'dash_length'));
    expect([+len.min, +len.max, +len.value]).toEqual([DASH_LENGTH.min, DASH_LENGTH.max, DASH_LENGTH.default]);
    expect(+$(sliderId('outline', 'dash_gap')).value).toBe(DASH_GAP.default);
    commitNumber($(sliderId('outline', 'dash_length')), 4);
    await vi.waitFor(() => expect(pen().outline).toEqual({ style: 'dashed', dash_length: 4 }));
    pick('draw', 'off');
    await vi.waitFor(() => expect(pen().outline.draw).toBe(false));
    expect(globalHistoryLog.length).toBe(n + 3);
  });

  it('Fill Hatch: its params (angle, spacing, offset) from the shared pattern; spacing typed out of range keeps the declared max', async () => {
    importPlotFile(SQUARE, 'square.svg');
    await loadPlotFills();
    renderPlotPenSettings();
    pick('pattern', 'hatch');
    await vi.waitFor(() => expect(params('fill')).toEqual(fillPattern('hatch').params.map((d) => d.key)));
    expect(+$(sliderId('fill', 'spacing')).value).toBe(fillPattern('hatch').params.find((d) => d.key === 'spacing').default);
    commitNumber($(sliderId('fill', 'spacing')), 5);
    await vi.waitFor(() => expect(pen().fill).toEqual({ pattern: 'hatch', spacing: 5 }));
    commitNumber($(sliderId('fill', 'spacing')), 1000);
    await vi.waitFor(() => expect(pen().fill.spacing).toBe(100));
    pick('pattern', 'concentric');
    await vi.waitFor(() => expect(params('fill')).toEqual(['spacing', 'offset']));
  });

  it('colour, width, Show pen width: written to the pen (one step each); the slider writes on release only', async () => {
    importPlotFile(SQUARE, 'square.svg');
    renderPlotPenSettings();
    startHistoryAt('Loaded project');
    const n = globalHistoryLog.length;
    const c = $('plotPen_colour');
    c.value = '#c62828'; c.dispatchEvent(new Event('change'));
    const s = $(`${sliderId('pen', 'widthMm')}Slider`);
    s.value = '1.2'; s.dispatchEvent(new Event('input'));
    expect(pen().widthMm).toBe(0.5); // a drag only moves the number
    expect($(sliderId('pen', 'widthMm')).value).toBe('1.2');
    s.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(pen().widthMm).toBe(1.2));
    pick('showWidth', 'off');
    await vi.waitFor(() => expect(pen().showWidth).toBe(false));
    expect(pen().colour).toBe('#c62828');
    expect(globalHistoryLog.length).toBe(n + 3);
  });

  it('two pens: the picked pen is the one shown; Shapes from lists the other pen and writes it', async () => {
    const a = importPlotFile(SQUARE, 'square.svg');
    addPen(a.id); // pen2, filling pen1's shapes
    renderPlotPenSettings();
    expect(host().textContent).toContain('Pen · Pen 2');
    expect(choices('shapesFrom')).toEqual(['own', 'pen1']);
    expect(activeChoice('shapesFrom')).toBe('pen1');
    pick('shapesFrom', 'own');
    await vi.waitFor(() => expect('shapesFrom' in pen()).toBe(false));
    setActivePen(a.id, 'pen1');
    await vi.waitFor(() => expect(host().textContent).toContain('Pen · Black'));
    expect(choices('shapesFrom')).toEqual(['own', 'pen2']);
  });
});

describe('the pickers\' icons', () => {
  it('drawn by the pen\'s own run (core/plot/plot-ink.js penInk): a dashed ring has more strokes than a plain one; a hatch adds lines', async () => {
    const fills = await loadPlotFills();
    const strokes = (svg) => (svg.match(/M/g) || []).length;
    expect(strokes(toolpathIcon({ outline: { style: 'normal' } }, fills))).toBe(1);
    expect(strokes(toolpathIcon({ outline: { style: 'dashed' } }, fills))).toBeGreaterThan(5);
    expect(strokes(toolpathIcon({ fill: { pattern: 'hatch' } }, fills))).toBeGreaterThan(5);
  });
});
