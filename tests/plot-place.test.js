/**
 * The PLOT features (Draw on relief, Fred 2026-12-30): core/plot/plot-place.js -- a Plot record (P.plotLayers) with ONE PEN LAYER
 * PER PEN (colour), and its place on the board. A fresh import stands at 100 % (1 mm = 1 mm) centred on the board, never fitted;
 * the placement is the FEATURE's: a move / turn moves every pen together; a pen keeps its real width; a hidden pen leaves the
 * drawing but not the box; the scale note is detection only.
 */
import { describe, it, expect } from 'vitest';
import { parsePlotSvg, MM_PER_IN } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import {
  PLOT_PLACE, PLOT_PEN_ROWS, plotKey, isPlotKey, plotRecords, newPlotFeature, pensFromDrawing, withDrawing, drawingBox, pensBox,
  plotRecordOf, plotPlace, recordAtPlace, plotOnBoard, pensText, plotLineCount, plotScaleText, plotScaleNote,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { placeCorners, turnedPlace } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer-place.js';

// A Sketch-Studio plot sheet: 300 x 400 mm, the drawing's box x 100..200, y 150..250 (mm, Y down), so its centre (150, 200) is
// the sheet's centre too -- and a second file whose box sits off the sheet centre.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300mm" height="400mm" viewBox="0 0 300 400">
<g id="pen-0" data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5" fill="none"><polyline points="100,150 200,150 200,250"/></g>
<g id="pen-1" data-pen-name="Green" stroke="#1a9a3a" stroke-width="0.8" fill="none"><polyline points="100,250 150,200"/></g>
</svg>`;
const OFF = SVG.replace('100,150 200,150 200,250', '10,20 60,20 60,70').replace('100,250 150,200', '10,70 35,45');
const close = (a, b, d = 9) => { expect(a[0]).toBeCloseTo(b[0], d); expect(a[1]).toBeCloseTo(b[1], d); };
const imported = (svg = SVG, name = 'rose.svg', records = []) => withDrawing(newPlotFeature(records), parsePlotSvg(svg), name);

describe('a fresh import: a new Plot feature, one pen layer per pen', () => {
  it('stands at 100 %, centred on the board, unturned, shown, steep marked; one layer per pen, in the file order', () => {
    const r = imported();
    expect(r).toMatchObject({ id: 'p1', name: 'Plot 1', at: [0, 0], turn: 0, scale: 1, show: true, steep: true,
      sheet: { widthMm: 300, heightMm: 400 }, source: 'rose.svg' });
    expect(r.pens.map((p) => [p.id, p.name, p.colour, p.widthMm, p.lines.length, p.visible])).toEqual([
      ['pen1', 'Blue', '#1f4fd8', 0.5, 1, true], ['pen2', 'Green', '#1a9a3a', 0.8, 1, true]]);
    expect(pensText(r)).toBe('Blue 0.5 mm · Green 0.8 mm');
    expect(plotLineCount(r)).toBe(2);
  });
  it('a second import is its own Plot: the next free id and name', () => {
    const a = imported(), b = imported(OFF, 'b.svg', [a]);
    expect([b.id, b.name]).toEqual(['p2', 'Plot 2']);
    expect(plotKey(b)).toBe('plot:p2');
    expect(isPlotKey('plot:p2')).toBe(true);
    expect(isPlotKey('stl:p2')).toBe(false);
  });
  it('a drawing off its sheet centre still lands with ITS box centred on the board (never the sheet, never fitted)', () => {
    const pens = plotOnBoard(imported(OFF, 'x'));
    const xs = pens.flatMap((p) => p.lines.flat().map((q) => q[0])), ys = pens.flatMap((p) => p.lines.flat().map((q) => q[1]));
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 9);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(0, 9);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(50 / MM_PER_IN, 9); // 50 mm wide, at 1 mm = 1 mm
  });
  it('a file with no line is refused with a reason', () => {
    expect(() => imported('<svg width="10mm" height="10mm"></svg>')).toThrow('This file has no lines to draw.');
  });
  it('the pen rows show as layers (Fred 2026-12-30: separate layer per colour)', () => { expect(PLOT_PEN_ROWS).toBe('layers'); });
});

describe('plotOnBoard: the visible pens in board inches', () => {
  it('at 100 % unturned: 1 mm = 1 mm about the box centre, sheet Y down -> board +Y up', () => {
    const [blue, green] = plotOnBoard(imported());
    const k = 1 / MM_PER_IN;
    close(blue.lines[0][0], [-50 * k, 50 * k]); // (100,150): left, toward the back
    close(blue.lines[0][2], [50 * k, -50 * k]);
    close(green.lines[0][1], [0, 0]);
  });
  it('moved and turned 90 deg ccw: EVERY pen turns about the one box centre then moves to `at` (colours never drift apart)', () => {
    const r = { ...imported(), at: [1.5, -2], turn: 90 };
    const [blue, green] = plotOnBoard(r), k = 1 / MM_PER_IN;
    close(blue.lines[0][0], [1.5 - 50 * k, -2 - 50 * k]); // (-50, 50)k turned ccw -> (-50, -50)k
    close(blue.lines[0][1], [1.5 - 50 * k, -2 + 50 * k]);
    close(green.lines[0][1], [1.5, -2]); // the box centre
  });
  it('keeps each pen its real width (0.5, 0.8 mm), whatever the scale; carries the steep marking', () => {
    const r = { ...imported(), scale: 2, steep: false };
    expect(plotOnBoard(r).map((p) => [p.widthMm, p.markSteep])).toEqual([[0.5, false], [0.8, false]]);
    expect(plotOnBoard(r)[0].lines[0][0][0]).toBeCloseTo(-100 / MM_PER_IN, 9);
  });
  it('a hidden pen leaves the drawing; the others stay where they were (the box is every pen\'s)', () => {
    const r = imported(OFF, 'x'), hid = { ...r, pens: r.pens.map((p) => (p.name === 'Blue' ? { ...p, visible: false } : p)) };
    expect(plotOnBoard(hid).map((p) => p.name)).toEqual(['Green']);
    expect(plotOnBoard(hid)[0].lines).toEqual(plotOnBoard(r)[1].lines);
    expect(plotPlace(hid)).toEqual(plotPlace(r));
  });
});

describe('plotPlace: the box in layer-place terms (the editor runs the same move / turn as a height layer)', () => {
  it('its box is the pens\' box at 1 mm = 1 mm, and its corners hold the drawing', () => {
    const r = { ...imported(), at: [1, 1], turn: 30 };
    const q = plotPlace(r);
    expect(q.sizeIn.w).toBeCloseTo(100 / MM_PER_IN, 12);
    expect(q.sizeIn.h).toBeCloseTo(100 / MM_PER_IN, 12);
    const corners = placeCorners(q);
    for (const p of plotOnBoard(r)[0].lines[0]) expect(Math.min(...corners.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1])))).toBeLessThan(1e-9);
  });
  it('a box move / turn read back into the record moves the whole Plot by that much, its pens untouched', () => {
    const r0 = imported();
    const q = turnedPlace({ ...plotPlace(r0), at: [0.7, -0.3] }, 45); // a plot moves freely (no pixel to snap to)
    const r1 = recordAtPlace(r0, q);
    expect(r1.at).toEqual([0.7, -0.3]);
    expect(r1.turn).toBe(45);
    expect(r1.scale).toBe(1);
    expect(r1.pens).toBe(r0.pens);
  });
  it('no pen = no place', () => { expect(plotPlace(newPlotFeature([]))).toBe(null); });
  it('the scale handle is on (Fred 2026-12-30, B: a resize re-runs the fills at the new size)', () => { expect(PLOT_PLACE.scaleHandle).toBe(true); });
});

describe('plotRecordOf + plotRecords + boxes', () => {
  it('a partial record reads with defaults; no id = not a Plot', () => {
    expect(plotRecordOf(null)).toBe(null);
    expect(plotRecordOf({ at: [1, 2] })).toBe(null);
    expect(plotRecordOf({ id: 'p1' })).toMatchObject({ at: [0, 0], turn: 0, scale: 1, show: true, steep: true, pens: [] });
    expect(plotRecordOf({ id: 'p1', scale: -3, show: false, steep: false })).toMatchObject({ scale: 1, show: false, steep: false });
  });
  it('plotRecords reads P.plotLayers safely (absent = none)', () => {
    expect(plotRecords({})).toEqual([]);
    expect(plotRecords({ plotLayers: [null, { id: 'p1' }, 3] })).toEqual([{ id: 'p1' }]);
  });
  it('the box spans every pen', () => {
    expect(drawingBox(parsePlotSvg(SVG))).toEqual({ x0: 100, y0: 150, x1: 200, y1: 250 });
    expect(pensBox(pensFromDrawing(parsePlotSvg(SVG)))).toEqual({ x0: 100, y0: 150, x1: 200, y1: 250 });
    expect(drawingBox({ pens: [] })).toBe(null);
  });
});

describe('scale readout + fills note (detection only)', () => {
  it('shows the scale as %, and says nothing at 100 %', () => {
    expect(plotScaleText(1)).toBe('100 %');
    expect(plotScaleText(1.25)).toBe('125 %');
    expect(plotScaleNote(1)).toBe('');
  });
  it("says the file's own lines scale (a hatch in the file spreads / closes up) while the fills set here keep their spacing", () => {
    expect(plotScaleNote(1.5)).toBe("The file's own lines are drawn at 150%: a hatch that came in the file is further apart. Fills set here keep their spacing.");
    expect(plotScaleNote(0.8)).toBe("The file's own lines are drawn at 80%: a hatch that came in the file is closer together. Fills set here keep their spacing.");
  });
});
