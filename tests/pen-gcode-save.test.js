/**
 * The pen file's button asks where to save (Fred 2027-01-02, "ask for the destination"): main/pen-gcode.js savePen on the website.
 * FAIL-BEFORE: it downloaded straight away, no window asked.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P, setLastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { savePen } from '../bspline-frame-builder/b-spline-gen/html/main/pen-gcode.js';
import { stockRecord } from '../bspline-frame-builder/b-spline-gen/html/core/fusion-stock.js';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { newPlotFeature, withDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';

const NX = 21, NZ = 31, TOP = { name: 'Top', mine: true, carves: true, checked: true, zero: [-2.25, 3.25, 0.94], axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], stock: { lo: [-6.5, -4.5, -0.94], hi: [0, 0, 0] }, model: { lo: [-6, -4, -0.94], hi: [-0.5, -0.5, -0.1] } };
let asked, written, downloads;
beforeEach(() => {
  asked = []; written = []; downloads = [];
  Object.assign(P, { widthIn: 3.5, heightIn: 5.5, exportOrientation: 'z-up' });
  const svg = '<svg width="60mm" height="90mm" viewBox="0 0 60 90"><g data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5"><polyline points="5,5 50,50"/></g></svg>';
  P.plotLayers = [{ ...withDrawing(newPlotFeature([]), parsePlotSvg(svg), 't.svg'), id: 'p1', name: 'Plot 1' }];
  P.fusionStock = stockRecord({ ok: true, doc: 'x', setups: [TOP] }, { orientation: 'z-up', widthIn: 3.5, heightIn: 5.5 });
  setLastResult({ nx: NX, nz: NZ, heights: new Float32Array(NX * NZ).fill(0.5), stamped: new Float32Array(NX * NZ).fill(0.5) });
  vi.stubGlobal('saveAs', (blob, name) => downloads.push(name));
});
afterEach(() => { vi.unstubAllGlobals(); delete window.showSaveFilePicker; P.plotLayers = []; P.fusionStock = null; setLastResult(null); });

describe('savePen on the website', () => {
  it('asks first, then writes the file where it was picked', async () => {
    window.showSaveFilePicker = async (o) => { asked.push(o.suggestedName); return { name: 'picked.ngc', createWritable: async () => ({ write: async (t) => written.push(t), close: async () => written.push('closed') }) }; };
    await savePen(0, 'Blue');
    expect(asked).toEqual(['B-Spline - 1 Blue.ngc']);
    expect(written[0]).toMatch(/^G55$/m);
    expect(written[1]).toBe('closed');
    expect(downloads).toEqual([]);
  });
  it('a cancel saves nothing', async () => {
    window.showSaveFilePicker = async () => { throw Object.assign(new Error('no'), { name: 'AbortError' }); };
    await savePen(0, 'Blue');
    expect(downloads).toEqual([]);
  });
  it('a browser without the window (a phone) downloads', async () => {
    await savePen(0, 'Blue');
    expect(downloads).toEqual(['B-Spline - 1 Blue.ngc']);
  });
});
