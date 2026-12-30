/**
 * "Draw on relief" (Fred 2026-12-30): core/plot/relief-drape.js -- the pen's height on the carved relief, the drape of a
 * plot file's lines, the steep spots, the pen-up hop. The relief is the STEP's top B-spline (the surface Fusion carves),
 * checked here against core/bspline-math.js evalBSplineSurface (the preview's and the iso curves' evaluator) on a real
 * generateHeightmap board, and against the 3D view's triangles on a grout-like groove.
 */
import { describe, it, expect } from 'vitest';
import { clampedKnots, evalBSplineSurface } from '../bspline-frame-builder/b-spline-gen/html/core/bspline-math.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import {
  PLOT_DRAPE, MM_PER_IN, parsePlotSvg, sheetToBoard, reliefSampler, meshSampler, drapeLine, hopHeight,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';

function board(W, H, nx, nz, f) {
  const heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) heights[j * nx + i] = f(-W / 2 + i * W / (nx - 1), -H / 2 + j * H / (nz - 1));
  return { heights, nx, nz, widthIn: W, heightIn: H };
}

describe('reliefSampler: the carved B-spline', () => {
  it('a tilted plane is carved as that plane (affine invariance): z and slope exact anywhere, the edges included', () => {
    const b = board(4, 6, 41, 61, (x, y) => 0.6 + 0.1 * x - 0.05 * y);
    const s = reliefSampler(b);
    for (const [x, y] of [[0, 0], [1.234, -2.71], [-2, 3], [2, -3], [-1.99, 2.98], [0.013, 0.007]]) {
      const r = s(x, y);
      expect(r.z).toBeCloseTo(0.6 + 0.1 * x - 0.05 * y, 6); // the heights are float32
      expect(r.slopeDeg).toBeCloseTo(Math.atan(Math.hypot(0.1, 0.05)) * 180 / Math.PI, 3);
      expect(r.inside).toBe(true);
    }
    expect(s(2.5, 0).inside).toBe(false);
  });

  it('matches evalBSplineSurface (the preview\'s evaluator) on a real generated board', () => {
    const P = { ...DEFAULT, widthIn: 3, heightIn: 4, spacing: 0.1 };
    const { heights, nx, nz } = generateHeightmap(P);
    const s = reliefSampler({ heights, nx, nz, widthIn: 3, heightIn: 4 });
    const ctrl = Array.from({ length: nx }, (_, i) => Array.from({ length: nz }, (_, j) => ({ x: -1.5 + i * 3 / (nx - 1), y: -2 + j * 4 / (nz - 1), z: heights[j * nx + i] })));
    const U = clampedKnots(nx, 3).full, V = clampedKnots(nz, 3).full;
    let worst = 0;
    for (const [u, v] of [[0.5, 0.5], [0.11, 0.83], [0.02, 0.97], [0.77, 0.31], [0.999, 0.001]]) {
      const p = evalBSplineSurface(ctrl, nx, nz, U, V, u, v);
      worst = Math.max(worst, Math.abs(s(p.x, p.y).z - p.z));
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it('a narrow groove: the carved surface is shallower than the 3D view\'s triangles (they sit on the control points)', () => {
    // a 0.1 in V groove at x = 0 on a 0.05 in grid: one control point 0.08 in down, its neighbours 0.04 in
    const b = board(2, 2, 41, 41, (x) => 1 - Math.max(0, 0.08 - 0.8 * Math.abs(x)));
    const carved = reliefSampler(b)(0, 0).z, mesh = meshSampler(b)(0, 0);
    expect(mesh).toBeCloseTo(0.92, 6);
    expect(carved - mesh).toBeGreaterThan(0.01); // the B-spline does not reach the control point
    expect(reliefSampler(b)(0.5, 0.3).z).toBeCloseTo(meshSampler(b)(0.5, 0.3), 9); // flat ground: the same
  });
});

describe('drapeLine', () => {
  const bump = board(4, 4, 81, 81, (x, y) => 0.5 + 0.25 * Math.exp(-(x * x + y * y) / 0.2));
  it('every straight piece stays within chordTolMm of the relief, pieces at most maxStepMm, z = surface - press', () => {
    const s = reliefSampler(bump);
    const pts = drapeLine([[-1.5, -0.2], [1.5, 0.1]], s);
    const tol = PLOT_DRAPE.chordTolMm / MM_PER_IN;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(PLOT_DRAPE.maxStepMm / MM_PER_IN + 1e-12);
      for (const t of [0.25, 0.5, 0.75]) {
        const m = s(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t).z;
        expect(Math.abs(m - (a.surfaceZ + (b.surfaceZ - a.surfaceZ) * t))).toBeLessThanOrEqual(tol * 1.5);
      }
    }
    for (const p of pts) expect(p.z).toBeCloseTo(p.surfaceZ - PLOT_DRAPE.pressMm / MM_PER_IN, 12);
  });

  it('adaptive: a grout-like groove gets short pieces, the flat keeps maxStepMm ones', () => {
    const s = reliefSampler(board(2, 2, 41, 41, (x) => 1 - Math.max(0, 0.08 - 0.8 * Math.abs(x))));
    const pts = drapeLine([[-0.9, 0], [0.9, 0]], s);
    const inGroove = pts.filter((p) => Math.abs(p.x) < 0.1).length, onFlat = pts.filter((p) => p.x > 0.5 && p.x < 0.7).length;
    expect(onFlat).toBeLessThanOrEqual(Math.ceil(0.2 / (PLOT_DRAPE.maxStepMm / MM_PER_IN)) + 1);
    expect(inGroove).toBeGreaterThan(2 * onFlat);
  });

  it('marks the spots steeper than steepDeg', () => {
    const steep = reliefSampler(board(2, 2, 21, 21, (x) => 1 + Math.tan(50 * Math.PI / 180) * 0.1 * Math.tanh(x / 0.1)));
    const pts = drapeLine([[-0.9, 0], [0.9, 0]], steep);
    expect(pts.some((p) => p.steep && Math.abs(p.x) < 0.05)).toBe(true);
    expect(pts.filter((p) => Math.abs(p.x) > 0.6).every((p) => !p.steep)).toBe(true);
  });
});

describe('hopHeight', () => {
  it('clears the highest relief under the travel, not only its ends', () => {
    const b = board(4, 4, 81, 81, (x, y) => 0.5 + 0.25 * Math.exp(-(x * x + y * y) / 0.2));
    const s = reliefSampler(b);
    const [a, c] = [{ x: -1.5, y: 0, surfaceZ: s(-1.5, 0).z }, { x: 1.5, y: 0, surfaceZ: s(1.5, 0).z }];
    // sampled every hopSampleMm: the peak itself may fall between two samples (0.05 mm of slack)
    expect(hopHeight(a, c, s)).toBeGreaterThanOrEqual(s(0, 0).z + (PLOT_DRAPE.hopClearMm - 0.05) / MM_PER_IN);
    expect(s(0, 0).z).toBeGreaterThan(Math.max(a.surfaceZ, c.surfaceZ) + 0.2);
  });
});

describe('parsePlotSvg + sheetToBoard', () => {
  // the exact shape Sketch-Studio's renderPlotSvg writes (packages/core/plot/svg/index.js)
  const SVG = ['<?xml version="1.0" encoding="UTF-8"?>', '<!-- units: mm, Y down, document coordinates -->',
    '<svg xmlns="http://www.w3.org/2000/svg" width="177.8mm" height="228.6mm" viewBox="0 0 177.8 228.6">',
    '  <g id="red" data-pen-name="Red" stroke="#e02020" stroke-width="0.5" fill="none">', '    <polyline points="0,0 10,10 20,0"/>', '  </g>',
    '  <g id="blue-pen" data-pen-name="Blue Pen" stroke="#2040E0" stroke-width="0.8" fill="none">', '    <polyline points="5.5,1 5.5,2.25"/>', '    <polyline points="1,1 2,2"/>', '  </g>',
    '  <g id="no-width" data-pen-name="Pencil" stroke="#808080" fill="none">', '    <polyline points="3,3 4,4"/>', '  </g>',
    '</svg>'].join('\n');
  it('reads the pens in order, their colours and polylines (mm, as written)', () => {
    const d = parsePlotSvg(SVG);
    expect(d.widthMm).toBeCloseTo(177.8, 9); expect(d.heightMm).toBeCloseTo(228.6, 9);
    expect(d.pens.map((p) => [p.name, p.colour, p.lines.length])).toEqual([['Red', '#e02020', 1], ['Blue Pen', '#2040e0', 2], ['Pencil', '#808080', 1]]);
    expect(d.pens[0].lines[0]).toEqual([[0, 0], [10, 10], [20, 0]]);
    expect(d.pens[1].lines[0]).toEqual([[5.5, 1], [5.5, 2.25]]);
  });
  it('each pen\'s line width is its <g>\'s stroke-width (mm), 0.5 mm when the <g> has none', () => {
    expect(parsePlotSvg(SVG).pens.map((p) => [p.name, p.widthMm])).toEqual([['Red', 0.5], ['Blue Pen', 0.8], ['Pencil', PLOT_DRAPE.penWidthMm]]);
    expect(PLOT_DRAPE.penWidthMm).toBe(0.5);
  });
  it('the sheet\'s top-left corner lands on the board\'s back-left corner (y = 0 is the back edge, as in the editor)', () => {
    expect(sheetToBoard([0, 0], 7, 9)).toEqual([-3.5, 4.5]);
    const [x, y] = sheetToBoard([177.8, 228.6], 7, 9);
    expect(x).toBeCloseTo(3.5, 12); expect(y).toBeCloseTo(-4.5, 12);
  });
});

describe('drapePens: every pen on the relief, cut to the carved panel', () => {
  it('drapes each pen at its own width, cuts a line where it leaves the panel, and hops between the kept runs', async () => {
    const { drapePens, pathLengthMm } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js');
    const b = board(4, 6, 41, 61, () => 1.0);
    const s = reliefSampler(b);
    const pens = [
      { name: 'Blue', colour: '#00f', widthMm: 0.5, lines: [[[-1.5, 0], [1.5, 0]]] }, // crosses the hole |x| < 0.5
      { name: 'Green', colour: '#0f0', widthMm: 0.8, lines: [[[-1, 1], [-1, 2]], [[1, 1], [1, 2]]] },
    ];
    expect(pathLengthMm(pens)).toBeCloseTo(5 * MM_PER_IN, 9);
    const out = drapePens(pens, s, { inside: (x) => Math.abs(x) >= 0.5 });
    expect(out.map((p) => [p.name, p.widthMm])).toEqual([['Blue', 0.5], ['Green', 0.8]]);
    const [blue, green] = out;
    expect(blue.draped.length).toBe(2); // the hole cut the line in two
    for (const r of blue.draped) for (const q of r) expect(Math.abs(q.x)).toBeGreaterThanOrEqual(0.5 - 1e-9);
    for (const r of blue.draped) for (const q of r) expect(q.z).toBeCloseTo(1.0 - PLOT_DRAPE.pressMm / MM_PER_IN, 6);
    // the cut falls within one drape step of the trim
    expect(Math.abs(blue.draped[0].at(-1).x)).toBeLessThan(0.5 + PLOT_DRAPE.maxStepMm / MM_PER_IN + 1e-9);
    expect(blue.hops.length).toBe(1);
    expect(green.draped.length).toBe(2);
    expect(green.hops.length).toBe(1);
    expect(green.hops[0].top).toBeGreaterThan(1.0);
  });
});
