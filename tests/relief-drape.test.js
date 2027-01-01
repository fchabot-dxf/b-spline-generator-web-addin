/**
 * "Draw on relief" (Fred 2026-12-30): core/plot/relief-drape.js -- the pen's height on the carved relief, the drape of a
 * plot file's lines, the steep spots. The relief is the STEP's top B-spline (the surface Fusion carves),
 * checked here against core/bspline-math.js evalBSplineSurface (the preview's and the iso curves' evaluator) on a real
 * generateHeightmap board, and against the 3D view's triangles on a grout-like groove.
 */
import { describe, it, expect } from 'vitest';
import { clampedKnots, evalBSplineSurface } from '../bspline-frame-builder/b-spline-gen/html/core/bspline-math.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import {
  PLOT_DRAPE, MM_PER_IN, parsePlotSvg, sheetToBoard, reliefSampler, meshSampler, drapeLine,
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

describe('drapePens: every pen on the relief, cut to the carved panel', () => {
  it('drapes each pen at its own width, cuts a line where it leaves the panel, and leaves no hop between the kept runs', async () => {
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
    expect(blue).not.toHaveProperty('hops');
    expect(green.draped.length).toBe(2);
    expect(green).not.toHaveProperty('hops');
    expect(Object.keys(PLOT_DRAPE).filter((k) => /^hop/.test(k))).toEqual([]);
  });
});
