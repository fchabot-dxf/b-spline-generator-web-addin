// LINE DRAWING (Fred 2027-01-01: centre-line tracing): a third "Trace as" mode that gives ONE open line down the middle of each
// stroke. core/plot/tracer.js traceLines (VTracer 1.1.0 lineart, the vendored wasm) behind core/plot/trace-pens.js; the lines go
// through the ordinary-SVG import as strokes (no fill, nothing closed), and on through Send Plot lines and Download plot SVG.
import { describe, it, expect, beforeAll } from 'vitest';
import { useLineTracer } from './helpers/line-tracer.js';
import { traceLines, lineTracerReady, LINE_TRACER } from '../bspline-frame-builder/b-spline-gen/html/core/plot/tracer.js';
import {
  TRACE_CONTROLS, TRACE_DEFAULTS, tracePens, traceReady, keptSvg, lineLength, bitLength, dropShortLines,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { readPlotDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';
import { newPlotFeature, withDrawing, fitRecordToBoard } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { plotCurvesPayload, plotSvgText } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-send.js';
import { reliefSampler } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

/** A w x h RGBA picture of `paper`, with each [x, y, w, h] box painted `ink`. */
function picture(w, h, boxes, paper = [255, 255, 255], ink = [20, 20, 20]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...paper, 255], i * 4);
  for (const [x0, y0, bw, bh] of boxes) for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) data.set([...ink, 255], (y * w + x) * 4);
  return { data, width: w, height: h };
}
// a 5 px thick horizontal stroke, y 58..62, from x 30 to 170
const stroke = (paper, ink) => picture(200, 120, [[30, 58, 140, 5]], paper, ink);
// a square ring, 5 px thick
const ring = () => picture(200, 200, [[50, 50, 100, 5], [50, 145, 100, 5], [50, 50, 5, 100], [145, 50, 5, 100]]);
const ends = (l) => { const last = l.segs[l.segs.length - 1]; return [l.start, [last.x, last.y]]; };

beforeAll(async () => { await useLineTracer(); });

describe('the controls', () => {
  it('"Trace as" has a third choice, Line drawing: Black from, Drop short bits, Smooth', () => {
    const mode = TRACE_CONTROLS.find((c) => c.key === 'mode');
    expect(mode.options.map(([v, k]) => [v, UI_LABELS[k]])).toEqual([['colour', 'Colour'], ['bw', 'Black & white'], ['line', 'Line drawing']]);
    const shown = (p) => TRACE_CONTROLS.filter((c) => !c.when || c.when(p)).map((c) => c.key);
    expect(shown({ mode: 'line' })).toEqual(['mode', 'tip', 'bright', 'contrast', 'threshold', 'bits', 'smooth']);
    expect(shown({ mode: 'colour' })).toEqual(['mode', 'tip', 'from', 'pens', 'bright', 'contrast', 'specks', 'smooth', 'soften']);
    expect(shown({ mode: 'bw' })).toEqual(['mode', 'tip', 'bright', 'contrast', 'threshold', 'specks', 'smooth']);
    expect(TRACE_DEFAULTS.bits).toBe(3);
    expect(UI_LABELS.plotTraceBits).toBe('Drop short bits');
    expect([bitLength(3), bitLength(3, 2), bitLength(0)]).toEqual([12, 24, 0]);
  });
});

describe('core/plot/tracer.js traceLines: the centre line of a stroke', () => {
  it('is loaded on demand, and says which library it is', () => {
    expect(lineTracerReady()).toBe(true);
    expect(LINE_TRACER).toMatchObject({ name: 'vtracer', version: '1.1.0' });
  });

  it('a thick stroke gives ONE open line down its middle, not an outline around it', () => {
    const im = stroke(); for (let i = 0; i < im.data.length; i += 4) { const v = im.data[i] < 128 ? 0 : 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; }
    const out = traceLines(im);
    expect(out.lines.length).toBe(1);
    const l = out.lines[0], [a, b] = ends(l).sort((p, q) => p[0] - q[0]);
    expect(l.closed).toBe(false);
    for (const p of [a, b]) expect(Math.abs(p[1] - 60.5)).toBeLessThan(2); // the stroke's middle row
    expect(a[0]).toBeLessThan(40); expect(b[0]).toBeGreaterThan(160);
    expect(lineLength(l)).toBeGreaterThan(120); expect(lineLength(l)).toBeLessThan(150); // about its length once, not twice around
  });
});

describe('tracePens, mode line', () => {
  it('one ink layer of strokes: no fill, nothing closed; the import reads them as open lines with no filled shape', async () => {
    await traceReady({ mode: 'line' });
    const r = tracePens(stroke(), { mode: 'line' });
    expect(r.palette.map((e) => [e.hex, e.pathCount])).toEqual([['#000000', 1]]);
    expect(r.paper).toBe('#ffffff');
    expect(r.svg).toMatch(/<path fill="none" stroke="rgb\(0,0,0\)"/);
    expect(r.svg).not.toMatch(/Z/);
    const d = readPlotDrawing(r.svg);
    expect(d.pens.length).toBe(1);
    expect(d.pens[0].regions || []).toEqual([]);
    expect(d.pens[0].fill).toBeFalsy();
    expect(d.pens[0].lines.length).toBe(1);
    const line = d.pens[0].lines[0], first = line[0], last = line[line.length - 1];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThan(20); // open: it does not come back to its start
  });

  it('a loop stays a loop (closed), and is still a stroke with no fill', () => {
    const r = tracePens(ring(), { mode: 'line', bits: 0 });
    expect(r.palette[0].pathCount).toBe(1);
    expect(r.svg).toMatch(/Z/);
    expect(readPlotDrawing(r.svg).pens[0].regions || []).toEqual([]);
  });

  it('light lines on a dark ground: the lines are the ink (white), the ground the paper', () => {
    const r = tracePens(stroke([20, 20, 24], [120, 220, 240]), { mode: 'line' });
    expect(r.palette.map((e) => [e.hex, e.pathCount])).toEqual([['#ffffff', 1]]);
    expect(r.paper).toBe('#000000');
    expect(keptSvg(r.svg, [r.paper])).toBe(r.svg);      // leaving the paper out keeps the lines
    expect(keptSvg(r.svg, ['#ffffff'])).not.toContain('<path'); // unticking the ink takes them
  });

  it('Drop short bits: a short dash leaves by its length, the long stroke stays; at 0 both stay', () => {
    const both = () => picture(200, 120, [[30, 58, 140, 5], [60, 20, 9, 4]]);
    expect(tracePens(both(), { mode: 'line', bits: 0 }).palette[0].pathCount).toBe(2);
    expect(tracePens(both(), { mode: 'line', bits: 3 }).palette[0].pathCount).toBe(1); // under 12 px
    const lines = [{ start: [0, 0], segs: [{ type: 'L', x: 5, y: 0 }] }, { start: [0, 0], segs: [{ type: 'C', x1: 10, y1: 0, x2: 20, y2: 0, x: 30, y: 0 }] }];
    expect(dropShortLines(lines, 12).length).toBe(1);
    expect(lineLength(lines[1])).toBeCloseTo(30, 5);
  });

  it('is repeatable', () => {
    expect(tracePens(ring(), { mode: 'line' }).svg).toBe(tracePens(ring(), { mode: 'line' }).svg);
  });
});

describe('open lines through the Plot: Send Plot lines and Download plot SVG', () => {
  const W = 4, H = 5;
  const rec = () => fitRecordToBoard(withDrawing(newPlotFeature([]), readPlotDrawing(tracePens(stroke(), { mode: 'line' }).svg), 'sketch.png'), W, H);

  it('Send Plot lines: the stroke is sent as an open curve (its two ends apart)', () => {
    const payload = plotCurvesPayload({ records: [rec()], sample: reliefSampler({ heights: new Float32Array(100).fill(0.5), nx: 10, nz: 10, widthIn: W, heightIn: H }) });
    expect(payload.pens.length).toBe(1);
    const flat = payload.pens[0].curves.flat(), n = flat.length;
    expect(payload.pens[0].curves.length).toBe(1);
    expect(Math.hypot(flat[0] - flat[n - 3], flat[1] - flat[n - 2])).toBeGreaterThan(1); // inches: the board is 4 wide
  });

  it('Download plot SVG: one polyline, open, no fill', () => {
    const svg = plotSvgText([rec()], null, W, H);
    const pts = (/points="([^"]*)"/.exec(svg) || [])[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    expect((svg.match(/<polyline/g) || []).length).toBe(1);
    expect(Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1])).toBeGreaterThan(20); // mm
    expect(svg).not.toMatch(/<polygon|Z"/);
  });
});
