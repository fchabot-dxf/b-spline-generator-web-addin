/**
 * The Plots' ink OUT of the app (Fred 2026-12-31: "the problem is aligning the two together, which fusion does well"):
 *  - core/plot/plot-send.js plotCurvesPayload: every visible pen's lines, draped on the carved relief, as the palette's
 *    'send_plot' message -- points in MODEL coordinates (COORD_SYSTEM.transformPoint, the carving body's own map), on the carved
 *    surface itself, cut at corners and at the panel's trim, the pen-up hops left out;
 *  - main/plot-send.js sendPlotsToFusion: the Send ▾ menu's "Send Plot lines", Fusion only; a long message through the Send's
 *    chunked transfer named 'send_plot'; the add-in's reply on the status line with the ray-cast check's distance;
 *  - plotSvgText / a Plot row's Download: the ink as a Pen Plotter plot file that the import reads back as the same pens.
 * Real shapes: a generateHeightmap board, the Trace fixture (tests/fixtures/trace-3colour-mm.svg) read by the app's own import,
 * a plot file's pens, the shared fills.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/export-flow.js', () => ({ withExportResolution: vi.fn(async (_preview, fn) => fn()) }));
const frame = vi.hoisted(() => ({ spec: null }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js', () => ({ currentFrameSolidSpec: () => frame.spec }));

import { P, DEFAULT, setLastResult, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { COORD_SYSTEM } from '../bspline-frame-builder/b-spline-gen/html/core/coords.js';
import { MM_PER_IN, reliefSampler, drapePens, parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { readPlotDrawing, isPlotFile } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';
import { newPlotFeature, withDrawing, fitRecordToBoard, plotOnBoard, plotKey, plotRecordOf } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { loadPlotFills } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';
import { PLOT_SEND, splitAtCorners, plotInkOnBoard, plotCurvesPayload, plotSvgText } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-send.js';
import { sendPlotsToFusion, plotSendStatus, onSendPlotResult, plotFeatureSvg } from '../bspline-frame-builder/b-spline-gen/html/main/plot-send.js';
import { withExportResolution } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { SEND_MENU_ACTIONS, offeredSendTargets } from '../bspline-frame-builder/b-spline-gen/html/main/send-targets.js';
import { bindSendTargetMenu } from '../bspline-frame-builder/b-spline-gen/html/main/header-controls.js';
import { FEATURE_DOWNLOADS, downloadFeature } from '../bspline-frame-builder/b-spline-gen/html/main/download-menu.js';
import { FUSION_MESSAGE_MAX_CHARS, sendFusionPayloadChunked } from '../bspline-frame-builder/b-spline-gen/html/core/fusion-bridge.js';
import { LOADING_STAGES } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const TRACE = readFileSync('tests/fixtures/trace-3colour-mm.svg', 'utf8');
// a Pen Plotter plot file: an L (one right-angle corner) in Blue, a slanted stroke and a short tick in Green
const PLOT_FILE = `<svg xmlns="http://www.w3.org/2000/svg" data-format="sketch-studio-plot/1" width="100mm" height="100mm" viewBox="0 0 100 100">
<g id="blue" data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5" fill="none"><polyline points="20,20 60,20 60,70"/></g>
<g id="green" data-pen-name="Green" stroke="#1a9a3a" stroke-width="0.8" fill="none"><polyline points="20,80 50,50"/><polyline points="70,80 80,80"/></g>
</svg>`;
const W = 4, H = 5;
const BOARD = (() => { const { heights, nx, nz } = generateHeightmap({ ...DEFAULT, widthIn: W, heightIn: H, spacing: 0.05 }); return { heights, nx, nz, widthIn: W, heightIn: H }; })();
const sample = reliefSampler(BOARD);
/** A Plot of file `text` as the import makes it: read, fitted to the board, centred. */
const plotOf = (text, records = []) => fitRecordToBoard(withDrawing(newPlotFeature(records), readPlotDrawing(text), 'file.svg'), W, H);
const triples = (flat) => { const out = []; for (let k = 0; k < flat.length; k += 3) out.push(flat.slice(k, k + 3)); return out; };
const $ = (id) => document.getElementById(id);

describe('splitAtCorners', () => {
  const pts = (xy) => xy.map(([x, y]) => ({ x, y }));
  it('a straight or gently turning line is one curve; a turn over 25 degrees starts a new one at the shared corner', () => {
    expect(splitAtCorners(pts([[0, 0], [1, 0], [2, 0.1], [3, 0.3]]))).toHaveLength(1); // turns of 5.7 and 5.6 degrees
    const L = splitAtCorners(pts([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]));
    expect(L.map((c) => c.map((p) => [p.x, p.y]))).toEqual([[[0, 0], [1, 0], [2, 0]], [[2, 0], [2, 1], [2, 2]]]);
    expect(splitAtCorners(pts([[0, 0], [1, 0], [1.9, 0.45]]), 25)).toHaveLength(2); // 26.6 degrees
    expect(splitAtCorners(pts([[0, 0], [1, 0], [1.9, 0.40]]), 25)).toHaveLength(1); // 24.0 degrees
  });
  it('a repeated point is dropped (a fitted spline refuses it); fewer than 2 points left = no curve', () => {
    expect(splitAtCorners(pts([[0, 0], [0, 0], [1, 0], [1, 0]]))).toEqual([[{ x: 0, y: 0 }, { x: 1, y: 0 }]]);
    expect(splitAtCorners(pts([[1, 1], [1, 1]]))).toEqual([]);
    expect(splitAtCorners([])).toEqual([]);
  });
});

describe('plotCurvesPayload: the send_plot message', () => {
  const rec = plotOf(PLOT_FILE);
  const payload = plotCurvesPayload({ records: [rec], sample, orientation: 'z-up', board: { id: 'kabc0001' } });

  it('names the pens with their colour and real width, in plotting order, for this board', () => {
    expect(payload).toMatchObject({ version: PLOT_SEND.version, units: 'in', orientation: 'z-up', board: { id: 'kabc0001' } });
    expect(payload.pens.map((p) => [p.name, p.pen, p.plot, p.colour, p.widthMm])).toEqual([
      ['Blue', 'Blue', 'Plot 1', '#1f4fd8', 0.5], ['Green', 'Green', 'Plot 1', '#1a9a3a', 0.8]]);
  });

  it('the L is two curves sharing the corner; the straight strokes one each', () => {
    const [blue, green] = payload.pens;
    expect(blue.curves).toHaveLength(2);
    const a = triples(blue.curves[0]), b = triples(blue.curves[1]);
    expect(a[a.length - 1]).toEqual(b[0]);
    expect(green.curves).toHaveLength(2);
    expect(payload.stats).toEqual({ pens: 2, curves: 4, points: payload.pens.flatMap((p) => p.curves).reduce((n, c) => n + c.length / 3, 0) });
  });

  it('every point is a MODEL point on the carved surface: x, y where the pen stands on the board, z the relief there (no press)', () => {
    const onBoard = plotOnBoard(rec, null);
    // the Blue L's ends, as the Plot places them on the board (inches, +Y up, origin the centre)
    const blue = triples(payload.pens[0].curves[0]), start = onBoard[0].lines[0][0];
    expect(blue[0][0]).toBeCloseTo(start[0], 6);
    expect(blue[0][1]).toBeCloseTo(start[1], 6);
    let worst = 0, n = 0;
    for (const pen of payload.pens) for (const c of pen.curves) for (const [x, y, z] of triples(c)) {
      expect(Math.abs(x)).toBeLessThanOrEqual(W / 2); expect(Math.abs(y)).toBeLessThanOrEqual(H / 2);
      worst = Math.max(worst, Math.abs(z - sample(x, y).z)); n++;
    }
    expect(n).toBeGreaterThan(100);
    expect(worst).toBeLessThan(1e-6); // the payload's own rounding (6 decimals of an inch)
    // on the surface, not pressed under it (the drape's own z is the surface less PLOT_DRAPE.pressMm)
    const d = drapePens(onBoard, sample)[0].draped[0][0];
    expect(blue[0][2]).toBeCloseTo(d.surfaceZ, 6);
    expect(blue[0][2] - d.z).toBeGreaterThan(0.01);
  });

  it('a y-up export sends the same points through the carving body\'s own map: [x, z, -y]', () => {
    const yUp = plotCurvesPayload({ records: [rec], sample, orientation: 'y-up' });
    expect(yUp.orientation).toBe('y-up');
    const a = triples(payload.pens[0].curves[0]), b = triples(yUp.pens[0].curves[0]);
    expect(b).toHaveLength(a.length);
    for (let k = 0; k < a.length; k++) {
      const want = COORD_SYSTEM.transformPoint(a[k][0], a[k][1], a[k][2], 'y-up');
      for (let i = 0; i < 3; i++) expect(b[k][i]).toBeCloseTo(want[i], 9);
    }
    expect(b[0][1]).toBeCloseTo(a[0][2], 9); // the height is the model's y
  });

  it('the pen-up hops are not sent: only the ink lines\' own points, and no hop field', () => {
    const draped = drapePens(plotOnBoard(rec, null), sample);
    expect(draped[1].hops).toHaveLength(1); // Green lifts once between its two strokes
    const inkPoints = draped.reduce((n, d) => n + d.draped.reduce((m, l) => m + l.length, 0), 0);
    expect(payload.stats.points).toBe(inkPoints + 1); // + the L's corner, in both of its curves
    expect(JSON.stringify(payload)).not.toMatch(/hop/i);
    const top = draped[1].hops[0].top; // the hop's height is above every point sent
    for (const c of payload.pens[1].curves) for (const [, , z] of triples(c)) expect(z).toBeLessThan(top);
  });

  it('a hidden pen is skipped; a Plot with its Preview off still sends its pens', () => {
    const hidden = { ...rec, pens: rec.pens.map((p) => (p.name === 'Blue' ? { ...p, visible: false } : p)) };
    expect(plotCurvesPayload({ records: [hidden], sample }).pens.map((p) => p.name)).toEqual(['Green']);
    expect(plotCurvesPayload({ records: [{ ...rec, show: false }], sample }).pens.map((p) => p.name)).toEqual(['Blue', 'Green']);
    const none = plotCurvesPayload({ records: [{ ...rec, pens: rec.pens.map((p) => ({ ...p, visible: false })) }], sample });
    expect(none.pens).toEqual([]);
    expect(none.stats).toEqual({ pens: 0, curves: 0, points: 0 });
  });

  it('lines are cut at the panel\'s trim; a pen wholly off the panel is left out', () => {
    const left = plotCurvesPayload({ records: [rec], sample, inside: (x) => x < 0 });
    for (const pen of left.pens) for (const c of pen.curves) for (const [x] of triples(c)) expect(x).toBeLessThan(0);
    expect(left.stats.points).toBeLessThan(payload.stats.points);
    expect(left.stats.points).toBeGreaterThan(0);
    expect(plotCurvesPayload({ records: [rec], sample, inside: () => false }).pens).toEqual([]);
  });

  it('two Plots: every Plot\'s pens, named apart', () => {
    const second = { ...plotOf(PLOT_FILE, [rec]), at: [0.3, -0.2] };
    const both = plotCurvesPayload({ records: [rec, second], sample });
    expect(both.pens.map((p) => p.name)).toEqual(['Plot 1 Blue', 'Plot 1 Green', 'Plot 2 Blue', 'Plot 2 Green']);
    expect(plotInkOnBoard([rec], null).map((p) => p.label)).toEqual(['Blue', 'Green']);
  });

  it('a Trace drawing: its three pens, outlines and hatch fills, all on the surface', async () => {
    const fills = await loadPlotFills();
    const trace = plotOf(TRACE);
    const p = plotCurvesPayload({ records: [trace], fills, sample });
    // a Fill + outline layer is TWO sketches: '<name> fill' in Fill, '<name> outline' in Outline (Fred 2027-01-01)
    expect(p.pens.map((q) => [q.name, q.group, q.colour])).toEqual([
      ['Red fill', 'Fill', '#c82828'], ['Red outline', 'Outline', '#c82828'],
      ['Green fill', 'Fill', '#28a03c'], ['Green outline', 'Outline', '#28a03c'],
      ['Blue fill', 'Fill', '#1e3cc8'], ['Blue outline', 'Outline', '#1e3cc8']]);
    const outlineOnly = plotCurvesPayload({ records: [{ ...trace, pens: trace.pens.map((q) => ({ ...q, type: 'outline' })) }], fills, sample });
    expect(outlineOnly.pens.map((q) => q.group)).toEqual(['Outline', 'Outline', 'Outline']);
    // the two sketches of a layer hold, together, exactly what the Outline-only layer and the fill add up to
    expect(p.pens[1].curves).toEqual(outlineOnly.pens[0].curves);
    expect(p.stats.curves).toBeGreaterThan(outlineOnly.stats.curves + 10); // the hatch lines ride along
    let worst = 0;
    for (const pen of p.pens) for (const c of pen.curves) for (const [x, y, z] of triples(c)) worst = Math.max(worst, Math.abs(z - sample(x, y).z));
    expect(worst).toBeLessThan(1e-5); // x, y rounded to 6 decimals, on a slope: 0.00025 mm
  });
});

describe('the plot file: Download on a Plot row', () => {
  const close = (a, b) => { expect(a).toHaveLength(b.length); a.forEach((l, i) => { expect(l).toHaveLength(b[i].length); l.forEach((p, k) => { expect(p[0]).toBeCloseTo(b[i][k][0], 3); expect(p[1]).toBeCloseTo(b[i][k][1], 3); }); }); };

  it('is a Pen Plotter plot file with the board as its sheet, and reads back as the same pens', () => {
    const rec = { ...plotOf(PLOT_FILE), turn: 20 };
    const text = plotSvgText([rec], null, W, H);
    expect(isPlotFile(text)).toBe(true);
    expect(text).toContain('data-format="sketch-studio-plot/1"');
    const back = readPlotDrawing(text);
    expect(back.widthMm).toBeCloseTo(W * MM_PER_IN, 3);
    expect(back.heightMm).toBeCloseTo(H * MM_PER_IN, 3);
    expect(back.pens.map((p) => [p.name, p.colour, p.widthMm])).toEqual([['Blue', '#1f4fd8', 0.5], ['Green', '#1a9a3a', 0.8]]);
    // each pen's lines where the Plot draws them on the board: sheet mm, Y down from the board's back-left corner
    const want = plotOnBoard(rec, null).map((p) => p.lines.map((l) => l.map(([X, Y]) => [(X + W / 2) * MM_PER_IN, (H / 2 - Y) * MM_PER_IN])));
    back.pens.forEach((p, i) => close(p.lines, want[i]));
  });

  it('a round trip through the import gives the same pens again (a second file equal to the first)', () => {
    const rec = plotOf(PLOT_FILE);
    const first = plotSvgText([rec], null, W, H);
    // the import as the app runs it: read, fitted to the board (the file's sheet IS the board, so its ink fits as it stands)
    const again = withDrawing(newPlotFeature([]), readPlotDrawing(first), 'again.svg');
    expect(again.pens.map((p) => [p.name, p.colour, p.widthMm, p.lines.length])).toEqual([['Blue', '#1f4fd8', 0.5, 1], ['Green', '#1a9a3a', 0.8, 2]]);
    const placed = { ...again, at: rec.at.map((v, i) => v + 0), scale: 1 };
    // placed where its box stood on the first board, it draws the same lines
    const box = (pens) => { let x0 = Infinity, y1 = -Infinity, x1 = -Infinity, y0 = Infinity; for (const p of pens) for (const l of p.lines) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [(x0 + x1) / 2, (y0 + y1) / 2]; };
    const c = box(plotOnBoard(rec, null));
    const second = plotSvgText([{ ...placed, at: c }], null, W, H);
    const a = parsePlotSvg(first), b = parsePlotSvg(second);
    a.pens.forEach((p, i) => close(b.pens[i].lines, p.lines));
  });

  it('a hidden pen is not in the file; no visible line = no file', () => {
    const rec = plotOf(PLOT_FILE);
    const greenOnly = { ...rec, pens: rec.pens.map((p) => (p.name === 'Blue' ? { ...p, visible: false } : p)) };
    expect(readPlotDrawing(plotSvgText([greenOnly], null, W, H)).pens.map((p) => p.name)).toEqual(['Green']);
    expect(plotSvgText([{ ...rec, pens: rec.pens.map((p) => ({ ...p, visible: false })) }], null, W, H)).toBe('');
  });

  it('a Trace drawing\'s file holds its hatch fills as lines (the ink as drawn), in its three colours', async () => {
    const fills = await loadPlotFills();
    const trace = plotOf(TRACE);
    const back = readPlotDrawing(plotSvgText([trace], fills, W, H));
    expect(back.pens.map((p) => p.colour)).toEqual(['#c82828', '#28a03c', '#1e3cc8']);
    const drawn = plotOnBoard(trace, fills);
    expect(back.pens.map((p) => p.lines.length)).toEqual(drawn.map((p) => p.lines.length));
    expect(back.pens[0].lines.length).toBeGreaterThan(plotRecordOf(trace).pens[0].lines.length); // outlines + hatch
  });

  describe('the row\'s Download (FEATURE_DOWNLOADS.plot)', () => {
    const saved = { plotLayers: P.plotLayers, widthIn: P.widthIn, heightIn: P.heightIn };
    let caught;
    beforeEach(() => { caught = []; window.saveAs = (blob, name) => caught.push({ blob, name }); P.widthIn = W; P.heightIn = H; });
    afterEach(() => { Object.assign(P, saved); delete window.saveAs; });

    it('a Plot has its own file: that Plot alone, named after it', async () => {
      expect(FEATURE_DOWNLOADS.plot).toMatchObject({ ext: 'svg' });
      const one = plotOf(PLOT_FILE), two = { ...plotOf(TRACE, [one]) };
      P.plotLayers = [one, two];
      const out = await downloadFeature({ type: 'plot', key: plotKey(one), name: one.name, layerIds: [], patchId: null }, { boardName: 'Oak' });
      expect(out.fileName).toBe('Oak - Plot 1.svg');
      expect(caught).toHaveLength(1);
      expect(readPlotDrawing(out.bytes).pens.map((p) => p.name)).toEqual(['Blue', 'Green']); // not the Trace Plot's pens
      expect(await plotFeatureSvg('plot:nope')).toBeNull();
      const traceFile = await plotFeatureSvg(plotKey(two)); // its fills are loaded for it
      expect(readPlotDrawing(traceFile).pens).toHaveLength(3);
    });
  });
});

describe('Send Plot lines: the Send ▾ menu, Fusion only', () => {
  const saved = { plotLayers: P.plotLayers, widthIn: P.widthIn, heightIn: P.heightIn, boardId: P.boardId, exportOrientation: P.exportOrientation };
  let sent;
  beforeEach(() => {
    document.body.innerHTML = `<div id="fusion-status" hidden></div><button id="btnDownload">Send</button>
      <span class="send-menu-wrap fusion-only"><button id="btnSendMenu" aria-expanded="false">▾</button><div id="sendTargetMenu" hidden></div></span>`;
    sent = [];
    globalThis.adsk = { fusionSendData: (action, data) => { if (action !== 'log') sent.push([action, data]); } }; // (fusLog's lines aside)
    Object.assign(P, { widthIn: W, heightIn: H, boardId: 'kabc0001', exportOrientation: 'z-up', plotLayers: [plotOf(PLOT_FILE)] });
    setLastResult({ heights: BOARD.heights, nx: BOARD.nx, nz: BOARD.nz });
    setIsFusionMode(true);
    frame.spec = null;
    withExportResolution.mockClear();
  });
  afterEach(() => { Object.assign(P, saved); setIsFusionMode(false); setLastResult(null); delete globalThis.adsk; });

  it('is declared after the targets and listed in the menu when main.js hands its handler; a pick runs it, not a Send', () => {
    expect(SEND_MENU_ACTIONS.map((a) => a.id)).toEqual(['plotLines']);
    for (const a of SEND_MENU_ACTIONS) expect(a.label && a.title, a.id).toBeTruthy();
    const onFusionApply = vi.fn(), onPlot = vi.fn();
    bindSendTargetMenu('preview', onFusionApply, { plotLines: onPlot });
    expect([...$('sendTargetMenu').querySelectorAll('button')].map((b) => b.id)).toEqual([...offeredSendTargets().map((t) => `sendTarget_${t.id}`), 'sendTarget_plotLines']);
    expect($('sendTarget_plotLines').textContent).toBe('Send Plot lines');
    $('btnSendMenu').click();
    $('sendTarget_plotLines').click();
    expect(onPlot).toHaveBeenCalledWith('preview');
    expect(onFusionApply).not.toHaveBeenCalled();
    expect($('sendTargetMenu').hidden).toBe(true);
  });

  it('the menu it lives in is the palette\'s Fusion-only one (hidden on the website)', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    expect(html).toMatch(/<span class="send-menu-wrap fusion-only">\s*<button[^>]*id="btnSendMenu"/);
    expect(readFileSync('bspline-frame-builder/b-spline-gen/html/main/main.js', 'utf8')).toMatch(/onSendPlotLines: sendPlotsToFusion/);
  });

  it('on the website it sends nothing', async () => {
    setIsFusionMode(false);
    expect(await sendPlotsToFusion(null)).toBeNull();
    expect(sent).toEqual([]);
    expect(withExportResolution).not.toHaveBeenCalled();
  });

  it('in Fusion: drapes at the export resolution and sends ONE send_plot message for this project\'s board', async () => {
    const payload = await sendPlotsToFusion('preview');
    expect(withExportResolution).toHaveBeenCalledTimes(1);
    expect(withExportResolution.mock.calls[0][0]).toBe('preview');
    expect(sent).toHaveLength(1);
    expect(sent[0][0]).toBe('send_plot');
    const got = JSON.parse(sent[0][1]);
    expect(got).toEqual(payload);
    expect(got.board).toEqual({ id: 'kabc0001' });
    expect(got.pens.map((p) => p.name)).toEqual(['Blue', 'Green']);
    const want = plotCurvesPayload({ records: P.plotLayers, sample, orientation: 'z-up', board: { id: 'kabc0001' } });
    expect(got.pens).toEqual(want.pens);
    expect($('fusion-status').textContent).toBe('Sending the Plot lines…');
    expect(LOADING_STAGES.plotSend).toMatchObject({ surface: 'card' }); // a loading card while it drapes (phone first)
  });

  it('a message over the bridge\'s limit goes through the Send\'s chunked transfer, named send_plot', async () => {
    const fills = await loadPlotFills();
    expect(fills).toBeTruthy();
    const trace = plotOf(TRACE);
    // a dense hatch: many lines
    P.plotLayers = [{ ...trace, pens: trace.pens.map((p) => ({ ...p, fill: { pattern: 'hatch', spacing: 0.1 } })) }];
    const payload = await sendPlotsToFusion('preview');
    const text = JSON.stringify(payload);
    expect(text.length).toBeGreaterThan(FUSION_MESSAGE_MAX_CHARS);
    expect(sent[0]).toEqual(['generate_start', JSON.stringify({ totalChunks: Math.ceil(text.length / FUSION_MESSAGE_MAX_CHARS), action: 'send_plot' })]);
    expect(sent[sent.length - 1][0]).toBe('generate_finish');
    const chunks = sent.filter(([a]) => a === 'generate_chunk').map(([, d]) => JSON.parse(d).data);
    expect(JSON.parse(chunks.join(''))).toEqual(payload);
    expect(sent.some(([a]) => a === 'send_plot')).toBe(false);
  });

  it('the Send\'s own chunked transfer still names no action', async () => {
    await sendFusionPayloadChunked('abc');
    expect(sent[0]).toEqual(['generate_start', JSON.stringify({ totalChunks: 1 })]);
  });

  it('no Plot line, or no board built: says so and sends nothing', async () => {
    P.plotLayers = [];
    expect(await sendPlotsToFusion('preview')).toBeNull();
    expect($('fusion-status').textContent).toMatch(/No Plot line to send/);
    P.plotLayers = [plotOf(PLOT_FILE)];
    setLastResult(null);
    expect(await sendPlotsToFusion('preview')).toBeNull();
    expect($('fusion-status').textContent).toMatch(/Generate the board first/);
    expect(sent).toEqual([]);
  });

  it('the add-in\'s reply: the pens and curves built, with the ray-cast check\'s distance; a failure or a miss is a warning', () => {
    expect(plotSendStatus({ ok: true, pens: ['Plot · Blue', 'Plot · Green'], curves: 4, check: { samples: 400, misses: 0, maxMm: 0.01234 } }))
      .toEqual({ text: 'Plot lines in Fusion: 2 pens, 4 curves · on the carved surface within 0.012 mm', kind: 'ok' });
    expect(plotSendStatus({ ok: true, pens: ['Plot · Blue'], curves: 1, check: null })).toEqual({ text: 'Plot lines in Fusion: 1 pen, 1 curve', kind: 'ok' });
    const miss = plotSendStatus({ ok: true, pens: ['Plot · Blue'], curves: 3, check: { samples: 200, misses: 12, maxMm: 0.01 } });
    expect(miss.kind).toBe('warn');
    expect(miss.text).toMatch(/12 of 200 checked points are off the carved body/);
    expect(plotSendStatus({ ok: false, error: 'Plot lines not built: Send the board first' })).toEqual({ text: 'Plot lines not built: Send the board first', kind: 'warn' });
    onSendPlotResult(JSON.stringify({ ok: true, pens: ['Plot · Blue'], curves: 2, check: { samples: 200, misses: 0, maxMm: 0.002 } }));
    expect($('fusion-status').textContent).toBe('Plot lines in Fusion: 1 pen, 2 curves · on the carved surface within 0.002 mm');
    expect($('fusion-status').dataset.kind).toBe('ok');
    onSendPlotResult('not json');
    expect($('fusion-status').dataset.kind).toBe('warn');
  });
});
