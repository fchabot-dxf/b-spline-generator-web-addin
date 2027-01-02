/**
 * A Plot traced from a picture KEEPS the picture and the trace settings, and can be traced again (Fred 2027-01-01: "I'd like to be
 * able to modify the traced image"): its settings get "Re-trace...", which reopens the trace window on that picture with those
 * settings; "Add to board" then replaces the Plot's shapes where they stand. Also the widget's third mode, Line drawing. The real
 * palette markup, controller, widget, import and snapshot load; the picture's pixels are given through pictureSource.decode.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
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
import { plotRecordOf } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { LOADING_STAGES, currentLoadingStage } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { TRACE_CONTROLS, TRACE_DEFAULTS, hexToRgb } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { initPlotController, openPlotImport, setActivePlot, syncPlot, plots, importPlotFile, canRetrace, retracePlot, setPenColour, setPenWidth, PLOT_RETRACE_EDITOR_ID } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
import { isPictureFile, openPlotTrace, pictureSource, PLOT_TRACE_IDS, PLOT_PICTURE } from '../bspline-frame-builder/b-spline-gen/html/main/plot-trace-widget.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const SVG = '<svg width="60mm" height="60mm"><g data-pen-name="Black" stroke="#202020" stroke-width="0.5" fill="none"><polyline points="10,10 50,10 50,50 10,50 10,10"/></g></svg>';

const ORANGE = [255, 170, 46], DARK = [65, 43, 50], PINK = [196, 27, 130], WHITE = [255, 255, 255];
/** The decoded picture: white paper, an orange face, two dark eyes, a pink mouth (200 x 200). */
function facePixels() {
  const w = 200, h = 200, data = new Uint8ClampedArray(w * h * 4);
  const box = (x0, y0, bw, bh, c) => { for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) data.set([...c, 255], (y * w + x) * 4); };
  box(0, 0, w, h, WHITE); box(40, 40, 120, 120, ORANGE); box(70, 80, 12, 14, DARK); box(118, 80, 12, 14, DARK); box(80, 120, 40, 20, PINK);
  return { width: w, height: h, data, scale: 1, url: 'blob:face', release: vi.fn() };
}
const near = (hex, [r, g, b], tol = 12) => { const c = hexToRgb(hex); return !!c && Math.abs(c.r - r) <= tol && Math.abs(c.g - g) <= tol && Math.abs(c.b - b) <= tol; };
const $ = (id) => document.getElementById(id);
const overlay = () => $(PLOT_TRACE_IDS.overlay);
const penRows = () => [...overlay().querySelectorAll('input[data-plot-trace-pen]')];
const rowsShown = () => [...overlay().querySelectorAll('[data-plot-trace-row]')].map((r) => r.dataset.plotTraceRow);
const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); expect(fn()).toBeTruthy(); };
/** Pick `file` in '+ Add feature' > Plot's picker (not awaited: a picture waits in the widget). */
function pick(file, done = vi.fn()) {
  const input = openPlotImport(done);
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  return { input, done, finished: input.onchange() };
}
const PNG = { name: 'cat.png', type: 'image/png', text: async () => { throw new Error('a picture is never read as text'); } };

const saved = { ...P }, realDecode = pictureSource.decode;
let decoded;
beforeEach(() => {
  document.body.innerHTML = BODY;
  P.plotLayers = []; P.widthIn = 7; P.heightIn = 9;
  AppState.preview = { setPlotDrawing: vi.fn() };
  window.svgEditor = null;
  setActivePlot(null);
  initPlotController();
  syncPlot();
  decoded = null;
  pictureSource.decode = vi.fn(async () => (decoded = facePixels()));
});
afterEach(() => {
  if (overlay()) overlay().remove();
  pictureSource.decode = realDecode;
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  AppState.preview = null;
  document.body.innerHTML = '';
});

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { renderPlotPenSettings, PLOT_PEN_BLOCK, PLOT_RETRACE_ID } from '../bspline-frame-builder/b-spline-gen/html/main/plot-pen-panel.js';
import { PLOT_KEEP } from '../bspline-frame-builder/b-spline-gen/html/main/plot-trace-widget.js';
import { MY_PENS_KEY, myPens } from '../bspline-frame-builder/b-spline-gen/html/main/my-pens.js';
import { useLineTracer } from './helpers/line-tracer.js';

const KEEP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
/** A pen drawing: two 5 px strokes on white (200 x 120). */
function strokePixels() {
  const w = 200, h = 120, data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x0, y0, bw, bh] of [[30, 58, 140, 5], [30, 90, 100, 5]]) for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) data.set([20, 20, 20, 255], (y * w + x) * 4);
  return { width: w, height: h, data, scale: 1, url: 'blob:strokes', release: vi.fn() };
}
let pixels = facePixels;
const choose = (v) => overlay().querySelector(`[data-plot-trace-choice="${v}"]`).click();
const slide = (key, v) => { const s = $(`${PLOT_TRACE_IDS.control}${key}Slider`); s.value = String(v); s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); };
/** Trace the picked picture with the widget as it opens, and add it: the Plot. */
async function traced(tune = async () => {}) {
  const { finished } = pick(PNG);
  await until(() => overlay() && penRows().length);
  await tune();
  $(PLOT_TRACE_IDS.add).click();
  await finished;
  return plots()[plots().length - 1];
}

beforeAll(async () => { await useLineTracer(); });
beforeEach(() => {
  pixels = facePixels;
  pictureSource.decode = vi.fn(async (src) => ({ ...pixels(), keep: typeof src === 'string' ? src : KEEP }));
});

describe('Line drawing in the widget', () => {
  it('the third "Trace as" choice: Black from, Drop short bits, Smooth; one layer of open strokes on the board', async () => {
    pixels = strokePixels;
    const rec = await traced(async () => {
      choose('mode:line');
      await until(() => rowsShown().join() === 'mode,tip,bright,contrast,threshold,bits,smooth' && penRows().length === 1);
      expect(penRows().map((r) => [r.dataset.plotTracePen, r.checked])).toEqual([['#000000', true]]);
      expect(overlay().querySelector('.plot-trace-sum').textContent).toBe('1 layer · 2 shapes');
      expect(overlay().querySelector('.plot-trace-side .photo-layer-note').textContent).toBe(UI_LABELS.plotTraceLineNote);
      expect(UI_LABELS.plotTraceLineNote).toContain('middle of each stroke');
      expect(overlay().querySelector('[data-plot-trace-pane="traced"] .plot-trace-canvas path').getAttribute('fill')).toBe('none');
    });
    expect(rec.pens.length).toBe(1);
    expect([rec.pens[0].type, rec.pens[0].name]).toEqual(['outline', 'Black outline']); // a Line drawing: an Outline layer
    const drawn = plotRecordOf(rec).pens[0];
    expect(drawn.regions || []).toEqual([]);
    expect(drawn.lines.length).toBe(2);
    for (const l of drawn.lines) expect(Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1])).toBeGreaterThan(5); // open
    expect(rec.trace.params.mode).toBe('line');
  });
});

describe('a traced Plot keeps its picture and settings', () => {
  it('the picture kept is at most 1024 px, WebP first', () => {
    expect(PLOT_KEEP).toEqual({ maxPx: 1024, types: ['image/webp', 'image/jpeg'], quality: 0.85 });
  });

  it('the Plot record holds the picture, the settings used and the colours left out; a Plot from an SVG holds none', async () => {
    const rec = await traced(async () => { slide('pens', 3); await until(() => penRows().length === 3); });
    expect(rec.trace.picture).toBe(KEEP);
    expect(rec.trace.params).toEqual({ ...TRACE_DEFAULTS, pens: 3 });
    expect(rec.trace.off.length).toBe(1); // the paper
    expect(near(rec.trace.off[0], WHITE)).toBe(true);
    expect(canRetrace(rec.id)).toBe(true);
    const svg = importPlotFile(SVG, 'a.svg');
    expect(svg.trace).toBeUndefined();
    expect(canRetrace(svg.id)).toBe(false);
  });

  it('a saved board keeps them: save, load, the same picture and settings', async () => {
    const rec = await traced();
    const saved = JSON.parse(JSON.stringify({ P: { ...P } }));
    P.plotLayers = [];
    await applySnapshot(saved, null, { source: 'load' });
    expect(plots().length).toBe(1);
    expect(plots()[0].trace).toEqual(rec.trace);
    expect(plots()[0].trace.picture).toBe(KEEP);
    expect(canRetrace(plots()[0].id)).toBe(true);
  });
});

describe('Re-trace', () => {
  const button = () => $(PLOT_RETRACE_EDITOR_ID);

  it("the editor's Plot panel shows Re-trace at its top, beside Fit to board, for a traced Plot; none for an SVG's Plot", async () => {
    const rec = await traced();
    setActivePlot(rec.id); renderPlotPenSettings($(PLOT_PEN_BLOCK), { force: true });
    expect(button().hidden).toBe(false);
    expect(button().textContent).toBe(UI_LABELS.plotRetrace);
    expect(UI_LABELS.plotRetrace).toBe('Re-trace…');
    // in reach on the phone's sheet: the same row as Fit to board, above the layer settings; not a second one inside them
    expect(button().parentElement).toBe($('editorPlotFit').parentElement);
    expect(button().compareDocumentPosition($(PLOT_PEN_BLOCK)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($(PLOT_RETRACE_ID)).toBeNull();
    const svg = importPlotFile(SVG, 'a.svg');
    setActivePlot(svg.id); renderPlotPenSettings($(PLOT_PEN_BLOCK), { force: true });
    expect(button().hidden).toBe(true);
    expect(await retracePlot(svg.id)).toBe(false);
    expect(overlay()).toBeNull();
  });

  it('reopens the trace window on the kept picture, with the settings and ticks it was traced with', async () => {
    const rec = await traced(async () => {
      slide('specks', 5); slide('pens', 3);
      await until(() => penRows().length === 3 && $(`${PLOT_TRACE_IDS.control}specks`).value === '5');
      penRows().find((r) => near(r.dataset.plotTracePen, ORANGE)).click(); // leave the orange out too
    });
    expect(rec.pens.length).toBe(1);
    setActivePlot(rec.id); renderPlotPenSettings($(PLOT_PEN_BLOCK), { force: true });
    pictureSource.decode.mockClear();
    button().click();
    await until(() => overlay() && penRows().length === 3);
    expect(pictureSource.decode).toHaveBeenCalledWith(KEEP);
    expect([$(`${PLOT_TRACE_IDS.control}pens`).value, $(`${PLOT_TRACE_IDS.control}specks`).value]).toEqual(['3', '5']);
    expect(penRows().filter((r) => !r.checked).map((r) => r.dataset.plotTracePen).sort()).toEqual([...rec.trace.off].sort());
    expect(overlay().querySelector('.plot-trace-header').textContent).toContain('cat.png');
    $(PLOT_TRACE_IDS.cancel).click();
  });

  it('Add to board replaces the shapes where the Plot stands: same Plot, place, turn and size; a colour keeps its settings', async () => {
    const rec = await traced();
    const orange = rec.pens.find((p) => near(p.colour, ORANGE));
    P.plotLayers = [{ ...rec, at: [1.25, -0.5], turn: 30, scale: rec.scale * 0.5, pens: rec.pens.map((p) => (p === orange ? { ...p, widthMm: 1.2, name: 'Face' } : p)) }];
    syncPlot();
    const before = plots()[0];
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 4);
    slide('pens', 3);
    await until(() => penRows().length === 3);
    $(PLOT_TRACE_IDS.add).click();
    expect(await done).toBe(true);
    const after = plots()[0];
    expect(plots().length).toBe(1);
    expect([after.id, after.name, after.turn, after.scale]).toEqual([before.id, before.name, 30, before.scale]);
    // the layers stay (Fred 2027-01-01): the three colours' layers, and one more for the new trace's other colour
    expect(after.pens.slice(0, 3).map((p) => [p.id, p.type])).toEqual(before.pens.map((p) => [p.id, p.type]));
    expect(after.shapes).not.toEqual(before.shapes);
    expect(after.pens.find((p) => near(p.colour, ORANGE))).toMatchObject({ widthMm: 1.2, name: 'Face' });
    expect(after.trace.params.pens).toBe(3);
    expect(after.trace.picture).toBe(KEEP);
  });

  it('the same settings traced again leave the Plot exactly where it was', async () => {
    const rec = await traced();
    P.plotLayers = [{ ...rec, at: [1.25, -0.5], turn: 30 }]; syncPlot();
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 4);
    $(PLOT_TRACE_IDS.add).click();
    await done;
    expect(plots()[0].at[0]).toBeCloseTo(1.25, 9);
    expect(plots()[0].at[1]).toBeCloseTo(-0.5, 9);
    expect(plots()[0].pens).toEqual(rec.pens); // every shape matched: the same layers, the same shape ids
    expect(plotRecordOf(plots()[0]).pens.map((p) => p.lines)).toEqual(plotRecordOf(rec).pens.map((p) => p.lines));
  });

  it('a shape left out moves the box, not the picture: what stays stands where it stood', async () => {
    // the face picture less its orange square: only the eyes and the mouth stay; their points must not move on the board
    const rec = plotRecordOf(await traced());
    const eye0 = rec.pens.find((p) => near(p.colour, DARK));
    const place = (r, pen) => { const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const p of r.pens) for (const l of p.lines) for (const [x, y] of l) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
      const [x, y] = pen.lines[0][0]; return [r.at[0] + ((x - (b.x0 + b.x1) / 2) * r.scale) / 25.4, r.at[1] - ((y - (b.y0 + b.y1) / 2) * r.scale) / 25.4]; };
    const was = place(rec, eye0);
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 4);
    penRows().find((r) => near(r.dataset.plotTracePen, ORANGE)).click();
    $(PLOT_TRACE_IDS.add).click();
    await done;
    const now = plotRecordOf(plots()[0]), eye1 = now.pens.find((p) => near(p.colour, DARK));
    expect(now.pens.map((p) => p.lines.length > 0)).toEqual(rec.pens.map((p) => !near(p.colour, ORANGE))); // the orange layer stays, empty
    expect(eye1.lines[0][0]).toEqual(eye0.lines[0][0]);
    const is = place(now, eye1);
    expect(is[0]).toBeCloseTo(was[0], 9);
    expect(is[1]).toBeCloseTo(was[1], 9);
  });

  const swatch = (hex) => overlay().querySelector(`[data-plot-trace-colour="${hex}"] .plot-trace-swatch`);
  const hexOf = (c) => penRows().find((r) => near(r.dataset.plotTracePen, c)).dataset.plotTracePen;
  const drag = (from, to) => {
    const fire = (t, type, x) => t.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, button: 0, clientX: x, clientY: 0 }));
    const real = document.elementFromPoint; document.elementFromPoint = () => swatch(to);
    fire(swatch(from), 'pointerdown', 0); fire(window, 'pointermove', 30); fire(window, 'pointerup', 30);
    document.elementFromPoint = real;
  };
  const recolour = (hex, v) => { const i = overlay().querySelector(`[data-plot-trace-ink="${hex}"]`); i.value = v; i.dispatchEvent(new Event('change')); };

  it('a colour dragged onto another is one layer; the settings still change after; Re-trace opens with it and Separate undoes it', async () => {
    const rec = await traced(async () => {
      const dark = hexOf(DARK), pink = hexOf(PINK);
      drag(dark, pink);
      await until(() => penRows().length === 3);
      slide('smooth', 2); // a setting changed after the merge
      await until(() => $(`${PLOT_TRACE_IDS.control}smooth`).value === '2' && penRows().length === 3);
      expect(overlay().querySelector(`[data-plot-trace-colour="${pink}"]`).textContent).toContain('2 merged');
    });
    expect(rec.pens.length).toBe(2);
    expect(rec.pens.map((p) => p.widthMm)).toEqual([2, 2]); // the line width it was traced for
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 3);
    overlay().querySelector('[data-plot-trace-separate]').click();
    await until(() => penRows().length === 4);
    $(PLOT_TRACE_IDS.add).click();
    await done;
    expect(plots()[0].pens.length).toBe(3);
    expect(plots()[0].trace.merges).toEqual([]);
  });

  it('a deleted colour: its row goes, its area goes to the others; Re-trace opens with it, and a tap brings it back', async () => {
    let gone;
    const rec = await traced(async () => {
      gone = hexOf(ORANGE);
      expect(overlay().querySelectorAll('[data-plot-trace-drop]').length).toBe(3); // not on the paper
      overlay().querySelector(`[data-plot-trace-drop="${gone}"]`).click();
      await until(() => penRows().length === 3);
      expect(overlay().querySelector(`[data-plot-trace-undrop="${gone}"]`)).not.toBe(null);
    });
    expect([rec.pens.length, rec.trace.drops]).toEqual([2, [gone]]);
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 3);
    overlay().querySelector('[data-plot-trace-undrop]').click();
    await until(() => penRows().length === 4);
    expect(overlay().querySelector('[data-plot-trace-dropped]')).toBe(null);
    $(PLOT_TRACE_IDS.add).click();
    await done;
    expect([plots()[0].pens.length, plots()[0].trace.drops]).toEqual([3, []]);
  });

  it('a pen colour chosen in the window is the layer\'s; one chosen on the board shows in the window, and its layer takes the new shapes', async () => {
    const rec = await traced(async () => { recolour(hexOf(ORANGE), '#ff0000'); });
    const red = rec.pens.find((p) => p.colour === '#ff0000');
    expect(red.name).toContain('Red');
    const dark = rec.pens.find((p) => near(p.colour, DARK));
    setPenColour(rec.id, dark.id, '#0000ff');
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 4);
    expect([hexOf(ORANGE), hexOf(DARK)].map((h) => overlay().querySelector(`[data-plot-trace-ink="${h}"]`).value)).toEqual(['#ff0000', '#0000ff']);
    recolour(hexOf(ORANGE), hexOf(ORANGE)); // as traced again
    drag(hexOf(PINK), hexOf(DARK));
    await until(() => penRows().length === 3);
    $(PLOT_TRACE_IDS.add).click();
    await done;
    const now = plots()[0], blue = now.pens.find((p) => p.id === dark.id);
    expect(blue.colour).toBe('#0000ff');
    expect(blue.shapes.length).toBe(3); // the eyes, and the mouth merged in
    expect(near(now.pens.find((p) => p.id === red.id).colour, ORANGE)).toBe(true);
  });

  it('My pens: added in the window, kept for the next picture, used for the trace, and kept with the Plot', async () => {
    localStorage.removeItem(MY_PENS_KEY);
    const add = (v) => { const i = overlay().querySelector('[data-plot-trace-mine-add] input'); i.value = v; i.dispatchEvent(new Event('change')); };
    const rec = await traced(async () => {
      expect(overlay().querySelector('[data-plot-trace-mine-list]')).toBeNull();
      choose('from:mine');
      for (const v of ['#ffffff', '#ff9900', '#000000']) add(v);
      await until(() => penRows().length === 3 && penRows().every((r) => ['#ffffff', '#ff9900', '#000000'].includes(r.dataset.plotTracePen)));
    });
    expect(myPens().map((p) => p.hex)).toEqual(['#ffffff', '#ff9900', '#000000']);
    expect(rec.trace.own).toEqual(myPens());
    expect(rec.pens.map((p) => p.colour)).toEqual(['#ff9900', '#000000']);
    localStorage.removeItem(MY_PENS_KEY); // another device
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 3);
    expect(myPens()).toEqual(rec.trace.own);
    overlay().querySelector('[data-plot-trace-mine-remove="#ff9900"]').click();
    await until(() => penRows().length === 2);
    $(PLOT_TRACE_IDS.cancel).click();
    await done;
    localStorage.removeItem(MY_PENS_KEY);
  });

  it('each pen its own width (Fred 2027-01-02): on its layer, and a width changed in the window follows on Re-trace', async () => {
    localStorage.setItem(MY_PENS_KEY, JSON.stringify([{ hex: '#ffffff', mm: 2 }, { hex: '#ff9900', mm: 2 }, { hex: '#000000', mm: 1.5 }]));
    const rec = await traced(async () => { choose('from:mine'); await until(() => penRows().length === 3 && overlay().querySelector('[data-plot-trace-pen="#ff9900"]')); });
    const width = (r, c) => r.pens.find((p) => p.colour === c).widthMm;
    expect([width(rec, '#ff9900'), width(rec, '#000000')]).toEqual([2, 1.5]);
    setPenWidth(rec.id, rec.pens.find((p) => p.colour === '#ff9900').id, 3); // by hand, on the board: stays
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 3);
    const mm = overlay().querySelector('[data-plot-trace-mine-mm="#000000"]');
    mm.value = '1.2'; mm.dispatchEvent(new Event('change'));
    await until(() => /1\.2 mm/.test(overlay().querySelector('.plot-trace-pens').textContent));
    $(PLOT_TRACE_IDS.add).click();
    await done;
    expect([width(plots()[0], '#ff9900'), width(plots()[0], '#000000')]).toEqual([3, 1.2]);
    localStorage.removeItem(MY_PENS_KEY);
  });

  it('Cancel changes nothing', async () => {
    const rec = await traced();
    const done = retracePlot(rec.id);
    await until(() => overlay() && penRows().length === 4);
    slide('pens', 2);
    await until(() => penRows().length === 2);
    $(PLOT_TRACE_IDS.cancel).click();
    expect(await done).toBe(false);
    expect(plots()[0]).toBe(rec);
  });
});
