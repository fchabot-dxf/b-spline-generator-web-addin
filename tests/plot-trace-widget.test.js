/**
 * The Plot's TRACING WIDGET (Fred 2026-12-31: "plot should have the option to upload a vector or a raster, and then we could have
 * a tracing widget"; the approved mockup: .evidence/plot-trace/mockup.png). '+ Add feature' > Plot's picker takes an SVG or a
 * picture: a PICTURE opens the widget (main/plot-trace-widget.js), whose "Add to board" becomes a Plot with one pen per colour
 * kept (the paper skipped); Cancel adds nothing; a VECTOR goes straight in, no widget. The test DOM has no canvas, so the
 * picture's pixels are given through pictureSource.decode; the trace, the import and the controller are the real ones. The heavy
 * siblings are mocked as tests/plot-controller.test.js does.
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
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { LOADING_STAGES, currentLoadingStage } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { TRACE_CONTROLS, TRACE_DEFAULTS, hexToRgb, colourHex } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { initPlotController, openPlotImport, setActivePlot, syncPlot, retracePlot } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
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

describe('which files are pictures', () => {
  it('PNG / JPG / WebP by type or by name; an SVG is a vector', () => {
    expect([{ name: 'a.png', type: 'image/png' }, { name: 'b.JPG', type: '' }, { name: 'c', type: 'image/webp' }, { name: 'd.jpeg', type: 'image/jpeg' }].map(isPictureFile)).toEqual([true, true, true, true]);
    expect([{ name: 'a.svg', type: 'image/svg+xml' }, { name: 'b.svg', type: '' }, { name: 'c.SVG', type: 'image/png' }, { name: 'notes.txt', type: 'text/plain' }].map(isPictureFile)).toEqual([false, false, false, false]);
  });

  it("the picker takes an SVG and pictures", () => {
    const input = openPlotImport();
    expect(input.accept.split(',')).toEqual(['.svg', 'image/svg+xml', PLOT_PICTURE.accept]);
    expect(UI_LABELS.plotAddTip).toContain('picture');
  });
});

describe('a picture opens the tracing widget', () => {
  it('the widget is up with the declared controls at their defaults; nothing is on the board yet', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length);
    expect(pictureSource.decode).toHaveBeenCalledWith(PNG);
    expect(P.plotLayers).toEqual([]);
    expect(overlay().classList.contains('cad-modal-overlay')).toBe(true);
    expect(overlay().querySelector('[role="dialog"]').getAttribute('aria-label')).toBe(`${UI_LABELS.plotTraceTitle} · cat.png`);
    expect(rowsShown()).toEqual(TRACE_CONTROLS.filter((c) => !c.when || c.when(TRACE_DEFAULTS)).map((c) => c.key));
    expect(rowsShown()).toEqual(['mode', 'tip', 'from', 'pens', 'bright', 'contrast', 'specks', 'smooth', 'soften']);
    expect(['pens', 'specks', 'smooth', 'soften'].map((k) => [$(`${PLOT_TRACE_IDS.control}${k}`).value, $(`${PLOT_TRACE_IDS.control}${k}Slider`).value]))
      .toEqual([['4', '4'], ['3', '3'], ['1', '1'], ['0', '0']]);
    expect(overlay().querySelector('.relief-toggle-btn.active[data-plot-trace-choice]').dataset.plotTraceChoice).toBe('mode:colour');
    // the before and the after
    expect(overlay().querySelector('[data-plot-trace-pane="picture"] img').getAttribute('src')).toBe('blob:face');
    expect(overlay().querySelectorAll('[data-plot-trace-pane="traced"] .plot-trace-canvas path').length).toBeGreaterThan(0);
    expect([...overlay().querySelectorAll('[data-plot-trace-view]')].map((b) => [b.dataset.plotTraceView, b.classList.contains('active')])).toEqual([['picture', false], ['traced', true]]);
  });

  it('one row per colour found, the paper unticked: 3 pens of 4', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length);
    const rows = penRows();
    expect(rows.length).toBe(4);
    expect(rows.filter((r) => !r.checked).map((r) => near(r.dataset.plotTracePen, WHITE))).toEqual([true]);
    expect(rows.find((r) => !r.checked).closest('label').textContent).toContain(UI_LABELS.plotTracePaper);
    expect(overlay().querySelector('[data-plot-trace-pens-head]').textContent).toBe(`1 · ${UI_LABELS.plotTraceFills} · 3 of 4`);
    expect(overlay().querySelector('.plot-trace-sum').textContent).toBe('3 layers · 4 shapes'); // the face, two eyes, the mouth
    // the paper's shapes are not in the traced view
    expect([...overlay().querySelectorAll('[data-plot-trace-pane="traced"] .plot-trace-canvas path')].some((p) => p.getAttribute('fill') === 'rgb(255,255,255)')).toBe(false);
  });

  it('"Add to board": its output becomes a Plot with one pen per colour kept, filled; the widget is gone', async () => {
    const { done, finished } = pick(PNG);
    await until(() => overlay() && penRows().length);
    $(PLOT_TRACE_IDS.add).click();
    await finished;
    expect(overlay()).toBe(null);
    expect(decoded.release).toHaveBeenCalled();
    expect(P.plotLayers.length).toBe(1);
    const rec = P.plotLayers[0];
    expect(rec.source).toBe('cat.png');
    expect(rec.pens.length).toBe(3);
    for (const c of [ORANGE, DARK, PINK]) expect(rec.pens.some((p) => near(p.colour, c))).toBe(true);
    expect(rec.pens.some((p) => near(p.colour, WHITE))).toBe(false);
    expect(rec.pens.map((p) => [p.type, p.fill, p.shapes.length > 0 && p.shapes.every((id) => rec.shapes.find((s) => s.id === id).filled)])).toEqual([['both', { pattern: 'hatch' }, true], ['both', { pattern: 'hatch' }, true], ['both', { pattern: 'hatch' }, true]]);
    expect(rec.at).toEqual([0, 0]); // fitted to the board, centred
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ id: rec.id }));
  });

  it('a pen unticked is left out of the Plot; the paper ticked is drawn', async () => {
    const { finished } = pick(PNG);
    await until(() => overlay() && penRows().length);
    const eyes = penRows().find((r) => near(r.dataset.plotTracePen, DARK));
    eyes.checked = false; eyes.dispatchEvent(new Event('change'));
    const paper = penRows().find((r) => near(r.dataset.plotTracePen, WHITE));
    paper.checked = true; paper.dispatchEvent(new Event('change'));
    expect(overlay().querySelector('[data-plot-trace-pens-head]').textContent).toBe(`1 · ${UI_LABELS.plotTraceFills} · 3 of 4`);
    $(PLOT_TRACE_IDS.add).click();
    await finished;
    const pens = P.plotLayers[0].pens;
    expect(pens.length).toBe(3);
    expect(pens.some((p) => near(p.colour, DARK))).toBe(false);
    expect(pens.some((p) => near(p.colour, WHITE))).toBe(true);
  });

  it('the widget says Layers, not Pens (Fred 2027-01-01: a layer has a colour and a set of lines; Fusion makes the toolpaths)', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length === 4);
    expect([UI_LABELS.plotTracePens, UI_LABELS.plotTracePensHead]).toEqual(['Layers', 'Layers to draw']);
    expect(overlay().querySelector('[data-plot-trace-pens-head]').textContent).toBe('1 · Fills · 3 of 4');
    expect(overlay().querySelector('.plot-trace-window').textContent).not.toMatch(/\bpens?\b/i);
    $(PLOT_TRACE_IDS.cancel).click();
  });

  it('Black & white: the threshold replaces Pens and Soften; one black pen', async () => {
    const { finished } = pick(PNG);
    await until(() => overlay() && penRows().length);
    overlay().querySelector('[data-plot-trace-choice="mode:bw"]').click();
    await until(() => penRows().length === 2);
    expect(rowsShown()).toEqual(['mode', 'tip', 'bright', 'contrast', 'threshold', 'specks', 'smooth']);
    expect($(`${PLOT_TRACE_IDS.control}threshold`).value).toBe('128');
    expect(penRows().map((r) => [r.dataset.plotTracePen, r.checked]).sort()).toEqual([['#000000', true], ['#ffffff', false]]);
    $(PLOT_TRACE_IDS.add).click();
    await finished;
    expect(P.plotLayers[0].pens.map((p) => p.colour)).toEqual(['#000000']);
  });

  it('the Traced view sits on the skipped paper colour (a white pen on dark paper shows); the paper ticked: the plain ground', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length === 4);
    const box = overlay().querySelector('[data-plot-trace-pane="traced"] .plot-trace-canvas');
    const paper = penRows().find((r) => !r.checked);
    expect(hexToRgb(paper.dataset.plotTracePen)).toEqual({ r: 255, g: 255, b: 255 });
    expect(box.style.background).toMatch(/#ffffff|rgb\(255, 255, 255\)/i);
    paper.click();
    expect(box.style.background).toBe('');
    $(PLOT_TRACE_IDS.cancel).click();
  });

  it('a control changed traces again: 2 pens asked gives 2 colours', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length === 4);
    const s = $(`${PLOT_TRACE_IDS.control}pensSlider`);
    s.value = '2'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change'));
    await until(() => penRows().length === 2);
    expect($(`${PLOT_TRACE_IDS.control}pens`).value).toBe('2');
  });

  it('every trace runs behind the declared loading card', async () => {
    expect(LOADING_STAGES.plotTrace).toMatchObject({ group: 'computing', surface: 'card' });
    const seen = [];
    pictureSource.decode = vi.fn(async () => { seen.push(currentLoadingStage() && currentLoadingStage().id); return facePixels(); });
    pick(PNG);
    await until(() => overlay() && penRows().length);
    expect(seen).toEqual(['plotTrace']);
  });

  for (const [how, act] of [['Cancel', () => $(PLOT_TRACE_IDS.cancel).click()], ['the close button', () => overlay().querySelector('.plot-trace-close').click()],
    ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))]]) {
    it(`${how} adds nothing and takes the widget away`, async () => {
      const { done, finished } = pick(PNG);
      await until(() => overlay() && penRows().length);
      act();
      await finished;
      expect(overlay()).toBe(null);
      expect(P.plotLayers).toEqual([]);
      expect(done).not.toHaveBeenCalled();
      expect(decoded.release).toHaveBeenCalled();
    });
  }

  it('openPlotTrace resolves with the kept colours\' SVG and their hex', async () => {
    const out = openPlotTrace(PNG);
    await until(() => overlay() && penRows().length);
    $(PLOT_TRACE_IDS.add).click();
    const { svg, pens } = await out;
    expect(pens.length).toBe(3);
    expect((svg.match(/<path\b/g) || []).length).toBe(4);
    expect(svg).not.toContain('rgb(255,255,255)');
  });
});

describe('two steps (Fred 2027-01-02, "sort of like rest machining"): fills, then shading that adds what they left out', () => {
  const dotted = () => [...overlay().querySelectorAll('path[data-plot-trace-dots]')], ready = () => until(() => !$(PLOT_TRACE_IDS.add).disabled);
  const way = (id) => overlay().querySelector(`[data-plot-trace-way="${id}"]`), tick = (hex) => overlay().querySelector(`input[data-plot-trace-pen="${hex}"]`);
  const filled = (c) => [...overlay().querySelectorAll('path[fill]')].some((p) => p.getAttribute('fill') !== 'none' && near(colourHex(p.getAttribute('fill')), c, 20));
  const marks = () => dotted().reduce((n, p) => n + (p.getAttribute('d').match(/M/g) || []).length, 0);
  const open = async () => {
    const { finished } = pick(PNG);
    await until(() => overlay() && penRows().length);
    const hexes = penRows().map((r) => r.dataset.plotTracePen), of = (c) => hexes.find((h) => near(h, c, 20));
    return { finished, orange: of(ORANGE), pink: of(PINK) };
  };
  it('shading is off at first, and no colour has a menu of its own', async () => {
    await open();
    expect(way('off').getAttribute('aria-pressed')).toBe('true');
    expect(overlay().querySelector('.plot-trace-pens select')).toBe(null); expect(overlay().querySelector('[data-plot-trace-dots-head]')).toBe(null);
    expect(overlay().querySelector('[data-plot-trace-pens-head]').textContent).toMatch(/^1 · Fills/);
  });
  it('over fills that match the picture it adds next to nothing; a colour not filled is bare wood, and it does all the work there', async () => {
    const { orange } = await open();
    way('dots').click(); await ready();
    const over = marks();
    tick(orange).click(); await ready();
    expect(filled(ORANGE)).toBe(false); expect(filled(PINK)).toBe(true);
    expect(marks()).toBeGreaterThan(over * 3 + 10);
    expect(overlay().querySelector('.plot-trace-sum').textContent).toMatch(/ dots$/);
  });
  it('dots or lines, the pens by hand, and off again', async () => {
    const { orange, pink } = await open();
    tick(orange).click(); way('dots').click(); await ready();
    const pen = () => overlay().querySelector(`[data-plot-trace-dot-pen="${pink}"]`), on = () => pen().getAttribute('aria-pressed') === 'true';
    if (on()) { pen().click(); expect(on()).toBe(false); }
    pen().click(); await ready();
    expect(on()).toBe(true);
    way('lines').click(); await ready();
    expect(overlay().querySelector('.plot-trace-sum').textContent).toMatch(/ · [\d,]+ lines$/); expect(dotted()[0].getAttribute('d')).toMatch(/^M[-\d.]+ [-\d.]+L/);
    way('benday').click(); await ready();
    expect(overlay().querySelector('.plot-trace-sum').textContent).toMatch(/ · [\d,]+ dots$/); expect(dotted()[0].getAttribute('d')).toMatch(/^M[-\d.]+ [-\d.]+h0/);
    for (const [id, word] of [['rounds', 'rounds'], ['strokes', 'strokes'], ['blotches', 'lines'], ['veins', 'lines']]) {
      way(id).click(); await ready();
      expect(overlay().querySelector('.plot-trace-sum').textContent).toMatch(new RegExp(` · [\\d,]+ ${word}$`)); expect(dotted()[0].getAttribute('d')).toMatch(/^M[-\d.]+ [-\d.]+(L|h0)/); expect(dotted()[0].getAttribute('d')).not.toMatch(/NaN|null|undefined/);
    }
    way('off').click(); await ready();
    expect(dotted()).toEqual([]);
  });
  it('the board gets the fills, then the shading; Re-trace opens as it was; the paper stays bare', async () => {
    pictureSource.decode = vi.fn(async () => ({ ...facePixels(), keep: 'data:image/png;base64,AA' })); // (kept for Re-trace)
    const { finished, orange, pink } = await open();
    const paper = penRows().map((r) => r.dataset.plotTracePen).find((h) => !tick(h).checked);
    tick(orange).click(); way('dots').click(); await ready();
    $(PLOT_TRACE_IDS.add).click(); await finished;
    const rec = P.plotLayers[0], dots = rec.pens.filter((p) => p.dots), fills = rec.pens.filter((p) => p.shapes);
    expect(dots.length).toBeGreaterThan(0); expect(rec.pens.indexOf(dots[0])).toBe(fills.length);
    expect(fills.some((p) => near(p.colour, ORANGE, 20))).toBe(false); expect(fills.some((p) => near(p.colour, PINK, 20))).toBe(true);
    expect(rec.trace.dots.how).toBe('dots'); expect(new Set(rec.trace.off)).toEqual(new Set([orange, paper].filter(Boolean)));
    const again = retracePlot(rec.id);
    await until(() => overlay() && penRows().length); await ready();
    expect([way('dots').getAttribute('aria-pressed'), tick(orange).checked, tick(pink).checked]).toEqual(['true', false, true]);
    $(PLOT_TRACE_IDS.cancel).click(); await again;
  });
  it('with nothing filled the shading alone can be added', async () => {
    const { finished } = await open();
    for (const h of penRows().map((r) => r.dataset.plotTracePen)) if (tick(h).checked) tick(h).click();
    expect($(PLOT_TRACE_IDS.add).disabled).toBe(true);
    way('lines').click(); await ready();
    $(PLOT_TRACE_IDS.add).click(); await finished;
    expect(P.plotLayers[0].pens.length).toBeGreaterThan(0); expect(P.plotLayers[0].pens.every((p) => p.kind === 'lines')).toBe(true);
  });
});

describe('Fred 2027-01-02: "use Tone, Stippling and Cross-hatching and use icons wherever"', () => {
  it('the second step is Tone: Off, Stippling, Cross-hatching; every choice, setting, heading and button has an icon beside its words', async () => {
    pick(PNG);
    await until(() => overlay() && penRows().length);
    expect(overlay().querySelector('[data-plot-trace-shade-head]').textContent).toBe('2 · Tone');
    expect([...overlay().querySelectorAll('[data-plot-trace-way]')].map((b) => b.textContent)).toEqual(['Off', 'Stippling', 'Ben-Day', 'Rounds', 'Cross-hatching', 'Brush strokes', 'Blotches', 'Veins']);
    overlay().querySelector('[data-plot-trace-way="lines"]').click();
    await until(() => !$(PLOT_TRACE_IDS.add).disabled);
    const bare = [...overlay().querySelectorAll('.relief-toggle-btn, .cad-btn, .brick-row-head, .plot-trace-view-title, [data-plot-trace-drop], [data-plot-trace-row] > .cad-label')]
      .filter((e) => !e.querySelector('.ui-icon svg')).map((e) => e.textContent);
    expect(bare).toEqual([UI_LABELS.plotTraceMode, UI_LABELS.plotTraceFrom]); // (their choices carry the icons)
    expect(overlay().textContent).not.toMatch(/shading/i);
    $(PLOT_TRACE_IDS.cancel).click();
  });
});

describe('dots: the same colour in two widths', () => {
  it('shows a group per width; each black is a pen of its own, on the board at its width', async () => {
    const { setMyPens } = await import('../bspline-frame-builder/b-spline-gen/html/main/my-pens.js');
    setMyPens([{ hex: '#000000', mm: 2 }, { hex: '#000000', mm: 0.7 }]);
    try {
      const { finished } = pick(PNG);
      await until(() => overlay() && penRows().length);
      for (const h of penRows().map((r) => r.dataset.plotTracePen)) { const t = overlay().querySelector(`input[data-plot-trace-pen="${h}"]`); if (t.checked) t.click(); }
      overlay().querySelector('[data-plot-trace-way="dots"]').click();
      await until(() => !$(PLOT_TRACE_IDS.add).disabled);
      expect([...overlay().querySelectorAll('[data-plot-trace-dot-width]')].map((d) => d.textContent)).toEqual(['2 mm', '0.7 mm']);
      const chips = () => [...overlay().querySelectorAll('[data-plot-trace-dot-pen]')], on = () => chips().map((c) => c.getAttribute('aria-pressed') === 'true');
      if (!on()[1]) chips()[1].click();
      if (on()[0]) chips()[0].click();
      expect(on()).toEqual([false, true]);
      await until(() => !$(PLOT_TRACE_IDS.add).disabled);
      $(PLOT_TRACE_IDS.add).click();
      await finished;
      expect(P.plotLayers[0].pens.filter((p) => p.dots).map((p) => p.widthMm)).toEqual([0.7]);
    } finally { setMyPens([]); }
  });
});

describe('a vector skips the widget', () => {
  it('an SVG goes straight in: no widget, no decode', async () => {
    const { done, finished } = pick({ name: 'square.svg', type: 'image/svg+xml', text: async () => SVG });
    await finished;
    expect(pictureSource.decode).not.toHaveBeenCalled();
    expect(overlay()).toBe(null);
    expect(P.plotLayers.length).toBe(1);
    expect(P.plotLayers[0].pens.map((p) => p.name)).toEqual(['Black']);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ source: 'square.svg' }));
  });
});
