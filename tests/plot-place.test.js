/**
 * "Draw on relief" phase 2 (Fred 2026-12-30): core/plot/plot-place.js -- the imported plot drawing's record (P.plot) and its
 * place on the board. A fresh import stands at 100 % (1 mm = 1 mm) centred on the board, never fitted; a move / turn moves
 * every pen line rigidly; a pen keeps its real width; the scale note is detection only.
 */
import { describe, it, expect } from 'vitest';
import { parsePlotSvg, MM_PER_IN } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import {
  PLOT_PLACE, drawingBox, newPlotRecord, plotRecordOf, plotPlace, recordAtPlace, plotOnBoard, plotScaleText, plotScaleNote,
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

describe('newPlotRecord: a fresh import', () => {
  it('stands at 100 %, centred on the board, unturned and shown; the file text is kept verbatim', () => {
    const r = newPlotRecord(SVG, 'rose.svg');
    expect(r).toEqual({ svg: SVG, name: 'rose.svg', at: [0, 0], turn: 0, scale: 1, show: true });
  });
  it('a drawing off its sheet centre still lands with ITS box centred on the board (never the sheet, never fitted)', () => {
    const d = parsePlotSvg(OFF), r = newPlotRecord(OFF, 'x');
    const pens = plotOnBoard(r, d);
    const xs = pens.flatMap((p) => p.lines.flat().map((q) => q[0])), ys = pens.flatMap((p) => p.lines.flat().map((q) => q[1]));
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 9);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(0, 9);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(50 / MM_PER_IN, 9); // 50 mm wide, at 1 mm = 1 mm
  });
  it('a file with no line is refused with a reason', () => {
    expect(() => newPlotRecord('<svg width="10mm" height="10mm"></svg>')).toThrow('This file has no lines to draw.');
  });
});

describe('plotOnBoard: the pens in board inches', () => {
  const d = parsePlotSvg(SVG);
  it('at 100 % unturned: 1 mm = 1 mm about the box centre, sheet Y down -> board +Y up', () => {
    const [blue, green] = plotOnBoard(newPlotRecord(SVG), d);
    const k = 1 / MM_PER_IN;
    close(blue.lines[0][0], [-50 * k, 50 * k]); // (100,150): left, toward the back
    close(blue.lines[0][2], [50 * k, -50 * k]);
    close(green.lines[0][1], [0, 0]);
  });
  it('moved and turned 90 deg ccw: every point turns about the box centre then moves to `at`', () => {
    const r = { ...newPlotRecord(SVG), at: [1.5, -2], turn: 90 };
    const [blue] = plotOnBoard(r, d), k = 1 / MM_PER_IN;
    close(blue.lines[0][0], [1.5 - 50 * k, -2 - 50 * k]); // (-50, 50)k turned ccw -> (-50, -50)k
    close(blue.lines[0][1], [1.5 - 50 * k, -2 + 50 * k]);
  });
  it('keeps each pen its real width (0.5, 0.8 mm), whatever the scale', () => {
    const r = { ...newPlotRecord(SVG), scale: 2 };
    expect(plotOnBoard(r, d).map((p) => p.widthMm)).toEqual([0.5, 0.8]);
    expect(plotOnBoard(r, d)[0].lines[0][0][0]).toBeCloseTo(-100 / MM_PER_IN, 9);
  });
});

describe('plotPlace: the box in layer-place terms (the editor runs the same move / turn as a height layer)', () => {
  const d = parsePlotSvg(SVG);
  it('its box is the drawing box at 1 mm = 1 mm, and its corners hold the drawing', () => {
    const q = plotPlace({ ...newPlotRecord(SVG), at: [1, 1], turn: 30 }, d);
    expect(q.sizeIn.w).toBeCloseTo(100 / MM_PER_IN, 12);
    expect(q.sizeIn.h).toBeCloseTo(100 / MM_PER_IN, 12);
    const corners = placeCorners(q);
    const pts = plotOnBoard({ ...newPlotRecord(SVG), at: [1, 1], turn: 30 }, d)[0].lines[0];
    // the blue L runs through three of the box corners
    for (const p of pts) expect(Math.min(...corners.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1])))).toBeLessThan(1e-9);
  });
  it('a box move / turn read back into the record moves the drawing by that much', () => {
    const r0 = newPlotRecord(SVG);
    const q = turnedPlace({ ...plotPlace(r0, d), at: [0.7, -0.3] }, 45); // a plot moves freely (no pixel to snap to)
    const r1 = recordAtPlace(r0, q);
    expect(r1.at).toEqual([0.7, -0.3]);
    expect(r1.turn).toBe(45);
    expect(r1.scale).toBe(1);
    expect(r1.svg).toBe(SVG);
  });
  it('the scale handle is held off', () => { expect(PLOT_PLACE.scaleHandle).toBe(false); });
});

describe('plotRecordOf + drawingBox', () => {
  it('a partial record reads with defaults; no svg = no drawing', () => {
    expect(plotRecordOf(null)).toBe(null);
    expect(plotRecordOf({ at: [1, 2] })).toBe(null);
    expect(plotRecordOf({ svg: SVG })).toMatchObject({ at: [0, 0], turn: 0, scale: 1, show: true });
    expect(plotRecordOf({ svg: SVG, scale: -3, show: false })).toMatchObject({ scale: 1, show: false });
  });
  it('drawingBox spans every pen', () => {
    expect(drawingBox(parsePlotSvg(SVG))).toEqual({ x0: 100, y0: 150, x1: 200, y1: 250 });
    expect(drawingBox({ pens: [] })).toBe(null);
  });
});

describe('scale readout + fills note (detection only)', () => {
  it('shows the scale as %, and says nothing at 100 %', () => {
    expect(plotScaleText(1)).toBe('100 %');
    expect(plotScaleText(1.25)).toBe('125 %');
    expect(plotScaleNote(1)).toBe('');
  });
  it('warns which way the hatch fills move', () => {
    expect(plotScaleNote(1.5)).toBe('Fills were spaced for 100%: at 150% the hatch lines are further apart.');
    expect(plotScaleNote(0.8)).toBe('Fills were spaced for 100%: at 80% the hatch lines overlap.');
  });
});
