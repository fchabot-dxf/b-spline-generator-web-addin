/**
 * What a Plot's PEN draws (Fred 2026-12-30, "B: full settings inside bspline"): core/plot/plot-ink.js over Sketch Studio's own
 * plotting core (core/plot/shared/, pinned). A pen's lines as imported when nothing is set (every Plot made before draws as
 * before); the outline styles and fills are the SHARED ones with their declared defaults; fills are made at the Plot's size, so a
 * hatch's spacing stays in mm when the Plot is resized; a new pen fills the first pen's shapes (Pen Plotter's fill toolpath).
 */
import { describe, it, expect } from 'vitest';
import {
  PEN_WIDTH, OUTLINE_DRAW, FILL_NONE, OUTLINE_STYLES, penOutline, penFill, penFillPattern, penIsPlain, penNeedsFills, penInk, penWidth, penShowsWidth,
  loadPlotFills, plotFills,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';
import { plotOnBoard, plotInkLocal, newPen, shapeLinesOf, plotPlace } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { MM_PER_IN } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';

// a closed 40 x 20 mm box and an open stroke, sheet mm (Y down)
const BOX = [[0, 0], [40, 0], [40, 20], [0, 20], [0, 0]];
const STROKE = [[0, 30], [40, 30]];
const pen = (over = {}) => ({ id: 'pen1', name: 'Black', colour: '#202020', widthMm: 0.5, lines: [BOX, STROKE], visible: true, ...over });
const plot = (pens, over = {}) => ({ id: 'p1', name: 'Plot 1', at: [0, 0], turn: 0, scale: 1, show: true, steep: true, sheet: null, source: '', pens, ...over });
const id = (p) => p;
// the perpendicular gap between neighbouring parallel hatch segments (all of one angle): their offsets along the normal, sorted
const hatchGaps = (lines, angleDeg) => {
  const a = (angleDeg * Math.PI) / 180, nx = -Math.sin(a), ny = Math.cos(a);
  const offs = [...new Set(lines.map((l) => Math.round((l[0][0] * nx + l[0][1] * ny) * 1e6) / 1e6))].sort((x, y) => x - y);
  return offs.slice(1).map((v, i) => v - offs[i]);
};

describe('a pen read safely, with the shared declarations', () => {
  it('nothing set = the lines as imported: drawn, Normal, 1 pass, no fill, at its width', () => {
    const p = pen();
    expect(penOutline(p)).toEqual({ draw: true, style: 'normal', passes: 1 });
    expect(penFillPattern(p)).toBe(FILL_NONE.id);
    expect(penIsPlain(p)).toBe(true);
    expect(penNeedsFills(p)).toBe(false);
    expect(penShowsWidth(p)).toBe(true);
    expect(penWidth(p)).toBe(0.5);
    expect(OUTLINE_DRAW.default).toBe(true);
  });
  it("the outline's params are its style's, from the shared OUTLINE_STYLES (defaults and ranges not restated here)", () => {
    const dashed = OUTLINE_STYLES.find((s) => s.id === 'dashed');
    const o = penOutline(pen({ outline: { style: 'dashed' } }));
    expect(Object.keys(o)).toEqual(['draw', 'style', ...dashed.params.map((d) => d.key)]);
    for (const d of dashed.params) expect(o[d.key]).toBe(d.default);
    const big = penOutline(pen({ outline: { style: 'normal', passes: 99 } }));
    expect(big.passes).toBe(OUTLINE_STYLES[0].params.find((d) => d.key === 'passes').max);
  });
  it('a pen width is kept in its declared range (Sketch Pen Plotter PEN_WIDTH 0.05..5 mm)', () => {
    expect([PEN_WIDTH.min, PEN_WIDTH.max, PEN_WIDTH.default]).toEqual([0.05, 5, 0.5]);
    expect(penWidth(pen({ widthMm: 9 }))).toBe(5);
    expect(penWidth(pen({ widthMm: undefined }))).toBe(0.5);
  });
  it('a fill needs the shared fills (Clipper): before they load, the pen says it waits and draws its outline only', () => {
    const p = pen({ fill: { pattern: 'hatch' } });
    const r = penInk(p, p.lines, id, null);
    expect(r.waiting).toBe(true);
    expect(r.lines).toEqual([BOX, STROKE]);
  });
});

describe('the toolpaths, run by the shared core', () => {
  it('Normal, 1 pass: the lines exactly as imported', () => {
    const r = penInk(pen(), [BOX, STROKE], id);
    expect(r).toEqual({ lines: [BOX, STROKE], waiting: false });
  });
  it('Dashed: the dashes of the shared style (more, shorter lines); Draw outline off: nothing', () => {
    const r = penInk(pen({ outline: { style: 'dashed' } }), [BOX, STROKE], id);
    expect(r.lines.length).toBeGreaterThan(2);
    expect(penInk(pen({ outline: { draw: false } }), [BOX, STROKE], id).lines).toEqual([]);
  });
  it('a hatch fills only the CLOSED shapes, one pen width apart when it has no spacing of its own (Fred 2027-01-02) -- with the outline drawn too', async () => {
    const fills = await loadPlotFills();
    expect(plotFills()).toBe(fills);
    const hatch = fills.fillPattern('hatch');
    const spacing = penWidth(pen());
    const r = penInk(pen({ fill: { pattern: 'hatch', angle: 0 } }), [BOX, STROKE], id);
    const fillLines = r.lines.slice(2);
    expect(r.lines.slice(0, 2)).toEqual([BOX, STROKE]);
    expect(fillLines.length).toBe(20 / spacing); // a 20 mm tall box, a line every pen width (the first at half a spacing)
    for (const g of hatchGaps(fillLines, 0)) expect(g).toBeCloseTo(spacing, 9);
    expect(penFill(pen({ fill: { pattern: 'hatch' } }))).toEqual({ pattern: 'hatch', ...Object.fromEntries(hatch.params.map((d) => [d.key, d.default])), spacing });
  });
  it('the spacing follows the pen width, a spacing set by hand stays; Dots keep their gaps', async () => {
    await loadPlotFills();
    const gap = (extra) => hatchGaps(penInk(pen(extra), [BOX], id).lines.slice(1), 0)[0];
    expect(gap({ widthMm: 1, fill: { pattern: 'hatch', angle: 0 } })).toBeCloseTo(1, 9);
    expect(gap({ widthMm: 2, fill: { pattern: 'hatch', angle: 0 } })).toBeCloseTo(2, 9);
    expect(gap({ widthMm: 1, fill: { pattern: 'hatch', angle: 0, spacing: 4 } })).toBeCloseTo(4, 9);
    for (const pattern of ['crosshatch', 'zigzag', 'concentric']) expect(penFill(pen({ widthMm: 1.5, fill: { pattern } })).spacing, pattern).toBe(1.5);
    for (const pattern of ['dots', 'stipple']) expect(penFill(pen({ widthMm: 1.5, fill: { pattern } })).spacing, pattern).toBe(2);
  });
});

describe('a resized Plot: the fills are made at its size, the spacing stays in mm', () => {
  it('at 200 % the box is twice as big and gets twice the hatch lines, each still 2 mm apart; the width stays 0.5 mm', async () => {
    await loadPlotFills();
    const r1 = plot([pen({ fill: { pattern: 'hatch', angle: 0, spacing: 2 }, outline: { draw: false } })]);
    const r2 = { ...r1, scale: 2 };
    const [a] = plotInkLocal(r1), [b] = plotInkLocal(r2);
    expect(b.lines.length).toBe(2 * a.lines.length);
    for (const g of hatchGaps(b.lines, 0)) expect(g).toBeCloseTo(2, 9);
    const [onBoard] = plotOnBoard(r2);
    expect(onBoard.widthMm).toBe(0.5);
    // the hatch in board inches: 2 mm apart on the board too
    for (const g of hatchGaps(onBoard.lines.map((l) => l.map(([x, y]) => [x * MM_PER_IN, -y * MM_PER_IN])), 0)) expect(g).toBeCloseTo(2, 9);
    expect(plotPlace(r2).scale).toEqual({ x: 2, y: 2 });
  });
  it("the imported lines themselves scale with the Plot (the box is twice as big)", () => {
    const [a] = plotInkLocal(plot([pen()])), [b] = plotInkLocal(plot([pen()], { scale: 2 }));
    expect(b.lines[0][2][0] - b.lines[0][0][0]).toBeCloseTo(2 * (a.lines[0][2][0] - a.lines[0][0][0]), 9);
  });
});

describe('pens: add, shapes from another pen, show width', () => {
  it('a new pen fills the first pen-with-lines\' shapes (hatch, outline off), next colour, the declared width', () => {
    const rec = plot([pen()]);
    const p = newPen(rec);
    expect(p).toMatchObject({ id: 'pen2', name: 'Pen 2', widthMm: PEN_WIDTH.default, lines: [], visible: true, shapesFrom: 'pen1', outline: { draw: false }, fill: { pattern: 'hatch' } });
    expect(p.colour).not.toBe(rec.pens[0].colour);
    expect(shapeLinesOf(rec, p)).toBe(rec.pens[0].lines);
    expect(penIsPlain(p)).toBe(false);
  });
  it("a pen taking another pen's shapes draws ITS toolpaths on them, in its own colour and width", async () => {
    await loadPlotFills();
    const rec = plot([pen(), { ...newPen(plot([pen()])), colour: '#c62828', widthMm: 0.3 }]);
    const [black, red] = plotOnBoard(rec);
    expect(black.lines.length).toBe(2); // the imported lines
    expect(red.colour).toBe('#c62828');
    expect(red.widthMm).toBe(0.3);
    expect(red.lines.length).toBeGreaterThan(0); // the box's hatch; the open stroke takes none
  });
  it('Show pen width off reaches the previews as showWidth false (the width itself kept)', () => {
    const [p] = plotOnBoard(plot([pen({ showWidth: false })]));
    expect(p.showWidth).toBe(false);
    expect(p.widthMm).toBe(0.5);
  });
});
