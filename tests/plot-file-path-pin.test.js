/**
 * The Pen Plotter PLOT FILE (sketch-studio-plot/1: one <g data-pen-name> per pen, <polyline> / <line> inside) stays read exactly as
 * before the plain-SVG reader (Fred 2026-12-31, "i want bspline to generate the plotting"): the pen records an import writes and
 * what those pens draw (outline, a hatch fill, a shapesFrom pen) are pinned by hash. The pins were MEASURED on the code before the
 * plain-SVG reader (origin/plot-fit-board 21e4dc0c) and must not move.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { newPlotFeature, withDrawing, fitRecordToBoard, plotOnBoard } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { loadPlotFills } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-ink.js';

// a plot file as Sketch Studio writes it (packages/core/plot/svg/index.js renderPlotSvg) + the older forms parsePlotSvg accepts:
// a pen with no stroke-width, a <line>, a polyline outside any pen group
const PLOT_FILE = readFileSync('tests/fixtures/plot-file-pens.svg', 'utf8');

const hash = (v) => createHash('sha256').update(JSON.stringify(v, (k, x) => (typeof x === 'number' ? Math.round(x * 1e9) / 1e9 : x))).digest('hex').slice(0, 16);

describe('the plot-file path is byte-identical to before the plain-SVG reader (pin)', () => {
  it('parsePlotSvg and the pen records of an import', () => {
    const d = parsePlotSvg(PLOT_FILE);
    const rec = fitRecordToBoard(withDrawing(newPlotFeature([]), d, 'pens.svg'), 7, 9);
    expect(hash(d)).toBe('bb4854ab9a58c83b');
    expect(hash(rec)).toBe('68fb2b7568c24f28');
  });
  it('what its pens draw: as imported, with a hatch fill, and a pen filling another pen\'s shapes', async () => {
    const fills = await loadPlotFills();
    const rec = fitRecordToBoard(withDrawing(newPlotFeature([]), parsePlotSvg(PLOT_FILE), 'pens.svg'), 7, 9);
    expect(hash(plotOnBoard(rec, fills))).toBe('bb181a5449515806');
    const styled = { ...rec, pens: [
      { ...rec.pens[0], fill: { pattern: 'hatch', spacing: 2 } },
      { ...rec.pens[1], outline: { style: 'dashed' }, fill: { pattern: 'concentric', spacing: 3 } },
      rec.pens[2], rec.pens[3],
      { id: 'pen9', name: 'Pen 9', colour: '#123456', widthMm: 0.5, lines: [], visible: true, shapesFrom: 'pen1', outline: { draw: false }, fill: { pattern: 'crosshatch', spacing: 2 } },
    ] };
    expect(hash(plotOnBoard(styled, fills))).toBe('43335ac63dafd717');
  });
});
