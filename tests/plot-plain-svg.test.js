/**
 * An ORDINARY SVG into a Plot (Fred 2026-12-31: "i want bspline to generate the plotting"): core/plot/plain-svg.js. A Trace export
 * (imagetracer: one <path fill="rgb()" d="M L Q Z"> per colour, holes as extra subpaths) used to be refused ("This file has no lines
 * to draw"); now it is read into ONE PEN PER COLOUR, each shape outlined and each filled shape hatched inside its region with its
 * holes left empty (core/plot/plot-ink.js regionFill over the shared fills + clip). Units, viewBox and transforms land in mm.
 * Fixtures: tests/fixtures/trace-3colour-px.svg (raw px, as Trace writes with no scale set), trace-3colour-mm.svg (the same at 0.5 mm
 * per px, as Trace writes with a scale), svg-shapes-transform.svg (<rect> / <circle> / <polygon> under transforms, a <style> class,
 * a <defs> shape).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { parsePlainSvg, readPlotDrawing, isPlotFile, PLAIN_SVG } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';
import { newPlotFeature, withDrawing, plotInkLocal, pensBox, fitRecordToBoard, plotRecordOf } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { loadPlotFills, penFill } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';
import { pointInPolygon, SPACING } from '../bspline-frame-builder/b-spline-gen/html/core/plot/shared/fills/utils.js';

const TRACE_PX = readFileSync('tests/fixtures/trace-3colour-px.svg', 'utf8');
const TRACE_MM = readFileSync('tests/fixtures/trace-3colour-mm.svg', 'utf8');
const SHAPES = readFileSync('tests/fixtures/svg-shapes-transform.svg', 'utf8');
const PLOT_FILE = readFileSync('tests/fixtures/plot-file-pens.svg', 'utf8'); // a Pen Plotter plot file (tests/plot-file-path-pin.test.js)
const PX = 25.4 / 96;

const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const lineDist = (p, line) => { let d = Infinity; for (let k = 1; k < line.length; k++) d = Math.min(d, segDist(p, line[k - 1], line[k])); return d; };

describe('a Trace SVG: today refused, now one pen per colour', () => {
  it("the plot-file reader alone finds no line in it (the refusal Fred hit); the import reads 3 pens in the file's colours", () => {
    expect(() => withDrawing(newPlotFeature([]), parsePlotSvg(TRACE_PX), 'trace.svg')).toThrow('This file has no lines to draw.');
    expect(isPlotFile(TRACE_PX)).toBe(false);
    const d = readPlotDrawing(TRACE_PX);
    // the opacity-0 white background imagetracer writes is not drawn
    expect(d.pens.map((p) => [p.name, p.colour])).toEqual([['#c82828', '#c82828'], ['#28a03c', '#28a03c'], ['#1e3cc8', '#1e3cc8']]);
    expect(d.pens.map((p) => p.widthMm)).toEqual([0.5, 0.5, 0.5]);
    const rec = withDrawing(newPlotFeature([]), d, 'trace.svg');
    const pens = plotRecordOf(rec).pens; // the layers as the ink reads them
    expect(pens.map((p) => [p.id, p.name, p.lines.length, p.regions.length, p.fill])).toEqual([
      ['pen1', 'Red', 2, 1, { pattern: 'hatch' }], ['pen2', 'Green', 1, 1, { pattern: 'hatch' }], ['pen3', 'Blue', 1, 1, { pattern: 'hatch' }]]);
    // the red shape's two subpaths are ONE region (outer + hole), even-odd (Trace writes no fill-rule)
    expect(pens[0].regions).toEqual([{ lines: [0, 1], rule: 'evenodd' }]);
    // stored ONCE as shapes; the layers hold their ids
    expect(rec.shapes.map((s) => [s.id, s.colour, s.lines.length, s.filled])).toEqual([['s1', '#c82828', 2, true], ['s2', '#28a03c', 1, true], ['s3', '#1e3cc8', 1, true]]);
    expect(rec.pens.map((p) => [p.type, p.shapes, 'lines' in p])).toEqual([['both', ['s1'], false], ['both', ['s2'], false], ['both', ['s3'], false]]);
  });

  it('each pen: outline on, hatch at the shared default spacing (read from the pinned fills, not restated)', async () => {
    const fills = await loadPlotFills();
    const rec = withDrawing(newPlotFeature([]), readPlotDrawing(TRACE_PX), 'trace.svg');
    for (const pen of rec.pens) {
      expect(penFill(pen, fills)).toMatchObject({ pattern: 'hatch', spacing: SPACING.default });
      expect(pen.outline).toBeUndefined(); // absent = drawn (core/plot/plot-ink.js penOutline)
    }
  });

  it('the hole stays empty: no fill line runs inside it, while the ring around it is hatched and the hatch stops AT the hole', async () => {
    const fills = await loadPlotFills();
    const rec = { ...withDrawing(newPlotFeature([]), readPlotDrawing(TRACE_PX), 'trace.svg'), scale: 1 };
    const red = plotInkLocal(rec, fills)[0];
    const drawn = plotRecordOf(rec).pens, b = pensBox(drawn), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const local = (l) => l.map(([x, y]) => [x - cx, y - cy]);
    const [outer, hole] = drawn[0].lines.map(local);
    const fill = red.lines.slice(drawn[0].lines.length); // after its 2 outlines
    expect(fill.length).toBeGreaterThan(5);
    let inHole = 0, onHole = 0;
    for (const l of fill) {
      for (let k = 1; k < l.length; k++) for (let s = 0; s <= 10; s++) {
        const p = [l[k - 1][0] + (l[k][0] - l[k - 1][0]) * s / 10, l[k - 1][1] + (l[k][1] - l[k - 1][1]) * s / 10];
        if (pointInPolygon(p, hole) && lineDist(p, hole) > 1e-3) inHole++;
        expect(pointInPolygon(p, outer) || lineDist(p, outer) < 1e-3).toBe(true);
      }
      for (const p of [l[0], l[l.length - 1]]) if (lineDist(p, hole) < 1e-3) onHole++;
    }
    expect(inHole).toBe(0);
    expect(onHole).toBeGreaterThan(2);
  });

  it('a pen whose fill is switched off draws its outlines only (the file\'s lines as read)', async () => {
    const fills = await loadPlotFills();
    const rec = { ...withDrawing(newPlotFeature([]), readPlotDrawing(TRACE_PX), 'trace.svg'), scale: 1 };
    const off = { ...rec, pens: rec.pens.map((p) => ({ ...p, fill: { pattern: 'none' } })) };
    expect(plotInkLocal(off, fills).map((d) => d.lines.length)).toEqual([2, 1, 1]);
  });

  it('curves are flattened within the declared tolerance (the smaller of 0.05 mm and 2e-4 x the sheet diagonal)', () => {
    const d = parsePlainSvg(TRACE_PX);
    const tol = Math.min(PLAIN_SVG.flattenTolMm, PLAIN_SVG.flattenTolOfSheet * Math.hypot(d.widthMm, d.heightMm));
    expect(tol).toBeLessThan(0.01);
    // the red outer ring's Q 60 30 50 50 from (50, 10): every point of the true curve is within tol of the flattened line
    const q = (t) => [((1 - t) ** 2 * 50 + 2 * (1 - t) * t * 60 + t * t * 50) * PX, ((1 - t) ** 2 * 10 + 2 * (1 - t) * t * 30 + t * t * 50) * PX];
    const ring = d.pens[0].lines[0];
    let worst = 0;
    for (let i = 0; i <= 1000; i++) worst = Math.max(worst, lineDist(q(i / 1000), ring));
    expect(worst).toBeLessThanOrEqual(tol + 1e-9);
    expect(worst).toBeGreaterThan(0); // it is flattened, not a chord
    expect(ring.length).toBeGreaterThan(8);
  });
});

describe('units: width / height in mm, in, cm, pt or px (96 dpi), a viewBox mapped onto them', () => {
  it('the same Trace drawing at px and at 0.5 mm per px lands at the two scales', () => {
    const px = parsePlainSvg(TRACE_PX), mm = parsePlainSvg(TRACE_MM);
    expect(px.widthMm).toBeCloseTo(120 * PX, 9); expect(px.heightMm).toBeCloseTo(90 * PX, 9);
    expect(mm.widthMm).toBeCloseTo(60, 9); expect(mm.heightMm).toBeCloseTo(45, 9);
    expect(px.pens[0].lines[0][0]).toEqual([10 * PX, 10 * PX]);
    expect(mm.pens[0].lines[0][0]).toEqual([5, 5]);
    const bp = pensBox(px.pens), bm = pensBox(mm.pens), r = 0.5 / PX;
    for (const k of ['x0', 'y0', 'x1', 'y1']) expect(bm[k]).toBeCloseTo(bp[k] * r, 9);
    expect(bm.x0).toBeCloseTo(5, 9); expect(bm.x1).toBeCloseTo(55, 9);
    // the hole corner (20, 40) -> 10, 20 mm
    expect(mm.pens[0].lines[1][1]).toEqual([10, 20]);
  });
  it('in, cm and pt widths; no viewBox = px; a viewBox with an origin', () => {
    const sq = (w, h, vb = ' viewBox="0 0 10 10"') => parsePlainSvg(`<svg width="${w}" height="${h}"${vb}><rect x="0" y="0" width="10" height="10" fill="#000"/></svg>`);
    expect(sq('1in', '1in').pens[0].lines[0][2]).toEqual([25.4, 25.4]);
    const cm = sq('2cm', '2cm'); expect(cm.widthMm).toBe(20); expect(cm.pens[0].lines[0][2]).toEqual([20, 20]);
    const pt = sq('72pt', '72pt').pens[0].lines[0][2]; expect(pt[0]).toBeCloseTo(25.4, 9);
    const bare = sq('96', '48', ''); expect(bare.widthMm).toBeCloseTo(25.4, 9); expect(bare.pens[0].lines[0][2][0]).toBeCloseTo(10 * PX, 9);
    const o = parsePlainSvg('<svg width="200mm" height="100mm" viewBox="10 10 100 50"><rect x="10" y="10" width="100" height="50" fill="red"/></svg>');
    expect(o.pens[0].lines[0][0]).toEqual([0, 0]); expect(o.pens[0].lines[0][2]).toEqual([200, 100]);
  });
});

describe('transforms, rect / circle / polygon, classes and <defs>', () => {
  const d = parsePlainSvg(SHAPES);
  it('a pen per colour: the class-filled rect, the stroke-only circle, the styled polygon; the <defs> rect is not drawn', () => {
    expect(d.pens.map((p) => [p.colour, p.lines.length, (p.regions || []).length, p.fill || null])).toEqual([
      ['#ff8800', 1, 1, { pattern: 'hatch' }], ['#0000ff', 1, 0, null], ['#00aa00', 1, 1, { pattern: 'hatch' }]]);
  });
  it("the group's translate moves the rect; scale(0.5) inside it halves the circle; rotate(90 50 50) turns the polygon", () => {
    const close = (a, b) => a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-9 && Math.abs(p[1] - b[i][1]) < 1e-9);
    expect(close(d.pens[0].lines[0], [[10, 20], [40, 20], [40, 30], [10, 30], [10, 20]])).toBe(true);
    const circle = d.pens[1].lines[0];
    for (const [x, y] of circle) expect(Math.hypot(x - 35, y - 40)).toBeCloseTo(5, 9);
    expect(circle[0]).toEqual(circle[circle.length - 1]);
    const b = pensBox([d.pens[2]]);
    for (const [k, v] of Object.entries({ x0: 45, x1: 55, y0: 60, y1: 80 })) expect(b[k]).toBeCloseTo(v, 9);
  });
  it('a stroke-only shape is an outline only, even with the pen\'s fill settings', async () => {
    const fills = await loadPlotFills();
    const rec = { ...withDrawing(newPlotFeature([]), d, 'shapes.svg'), scale: 1 };
    const ink = plotInkLocal(rec, fills);
    expect(ink[1].lines.length).toBe(1);
    expect(ink[0].lines.length).toBeGreaterThan(3); // the orange rect: its outline + its hatch
  });
});

describe('the plot file keeps its own reader', () => {
  it('a Pen Plotter plot file (marked, or with pen groups, or polylines only) is read by parsePlotSvg, exactly', () => {
    expect(isPlotFile(PLOT_FILE)).toBe(true);
    expect(readPlotDrawing(PLOT_FILE)).toEqual(parsePlotSvg(PLOT_FILE));
    const unmarked = '<svg width="50mm" height="50mm"><polyline points="0,0 50,50" stroke="#d01010"/></svg>';
    expect(isPlotFile(unmarked)).toBe(true);
    expect(readPlotDrawing(unmarked)).toEqual(parsePlotSvg(unmarked));
    const rec = fitRecordToBoard(withDrawing(newPlotFeature([]), readPlotDrawing(PLOT_FILE), 'pens.svg'), 7, 9);
    expect(rec.pens.some((p) => 'regions' in p || 'fill' in p)).toBe(false);
  });
});
