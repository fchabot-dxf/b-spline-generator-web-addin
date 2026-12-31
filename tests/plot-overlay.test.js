/**
 * "Draw on relief" phase 2 (Fred 2026-12-30): the plot drawing in the 3D view (core/preview/plot-overlay.js, through the real
 * TerrainPreview.setPlotDrawing / _rebuildPlotOverlay on a mock preview, as tests/drape-mesh.test.js does). Each pen is a ribbon
 * at its REAL width in its colour, on (never under) the relief; steep runs get a yellow band UNDER the line, the line whole in its
 * own colour on top (advisor 2026-12-30: a red repaint read as a red pen); the pen-up hops are
 * dashed lines; the lines stop at the panel's trim; a long drawing drapes behind the 'plotDrape' card, the stage on screen
 * before the work.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { PLOT_LOOK, plotSamplers } from '../bspline-frame-builder/b-spline-gen/html/core/preview/plot-overlay.js';
import { PLOT_DRAPE, MM_PER_IN, reliefSampler } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { LOADING_STAGES, setPaintScheduler, currentLoadingStage, resetLoadingSignal } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

function mockTHREE() {
  class Geo {
    constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
    setAttribute(k, a) { this.attributes[k] = a; }
    setIndex(ix) { this.index = ix; }
    setFromPoints(pts) { this.points = pts; return this; }
    dispose() { this.disposed = true; }
  }
  class Mat { constructor(o) { Object.assign(this, o); this.disposed = false; } dispose() { this.disposed = true; } }
  return {
    DoubleSide: 2,
    Group: class { constructor() { this.children = []; } add(c) { this.children.push(c); } },
    BufferGeometry: Geo,
    Float32BufferAttribute: class { constructor(arr, n) { this.array = Float32Array.from(arr); this.itemSize = n; } },
    MeshBasicMaterial: Mat,
    LineDashedMaterial: Mat,
    Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } },
    Line: class { constructor(g, m) { this.geometry = g; this.material = m; } computeLineDistances() { this.dashed = true; } },
    Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  };
}
const W = 4, H = 6, NX = 41, NZ = 61;
function heightsOf(f) {
  const h = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = f(-W / 2 + i * W / (NX - 1), -H / 2 + j * H / (NZ - 1));
  return h;
}
function mockPreview(heights, trim = null) {
  const added = [], removed = [];
  return {
    _THREE: mockTHREE(), _scene: { add: (o) => added.push(o), remove: (o) => removed.push(o) }, added, removed,
    _lastHeights: heights, _lastGrid: { W, H, nx: NX, nz: NZ }, _trimPoly: trim, _needsRender: false,
    setPlotDrawing: TerrainPreview.prototype.setPlotDrawing,
    _rebuildPlotOverlay: TerrainPreview.prototype._rebuildPlotOverlay,
    _clearPlotOverlay: TerrainPreview.prototype._clearPlotOverlay,
  };
}
const PENS = [
  { name: 'Blue', colour: '#1f4fd8', widthMm: 0.5, lines: [[[-1.5, -1], [1.5, -1]], [[-1.5, 1], [1.5, 1]]] },
  { name: 'Green', colour: '#1a9a3a', widthMm: 0.8, lines: [[[0, -2], [0, 2]]] },
];
const xyz = (attr) => { const a = attr.array, out = []; for (let k = 0; k < a.length; k += 3) out.push([a[k], a[k + 1], a[k + 2]]); return out; };

beforeEach(() => { document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>'; });
afterEach(() => { setPaintScheduler(null); resetLoadingSignal(); document.body.innerHTML = ''; });

describe('the drawing in the 3D view', () => {
  it('one ribbon per pen at its real width, in its colour, on the relief; the hop between two lines dashed', async () => {
    const heights = heightsOf((x, y) => 1.0 + 0.02 * x + 0.01 * y);
    const pv = mockPreview(heights);
    const draped = await pv.setPlotDrawing(PENS);
    expect(pv.added.length).toBe(1);
    const g = pv.added[0];
    const blue = g.children.find((c) => c.name === 'Pen · Blue'), green = g.children.find((c) => c.name === 'Pen · Green');
    expect(blue.material.color).toBe(0x1f4fd8);
    expect(green.material.color).toBe(0x1a9a3a);
    // a ribbon's two edges (vertex 2k, 2k+1) are the pen's width apart, across the line
    const across = (m) => { const p = xyz(m.geometry.attributes.position); return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) * MM_PER_IN; };
    expect(across(blue)).toBeCloseTo(0.5, 6);
    expect(across(green)).toBeCloseTo(0.8, 6);
    const sample = reliefSampler({ heights, nx: NX, nz: NZ, widthIn: W, heightIn: H });
    for (const [x, y, z] of xyz(green.geometry.attributes.position)) expect(z - sample(x, y).z).toBeGreaterThanOrEqual(PLOT_LOOK.liftMm / MM_PER_IN - 1e-6);
    const hops = g.children.filter((c) => c.name === 'Hop · Blue');
    expect(hops.length).toBe(1);
    expect(hops[0].dashed).toBe(true);
    expect(draped.map((p) => p.draped.length)).toEqual([2, 1]);
  });

  it('a steep run: a wide see-through band UNDER the line; the line stays whole in its own colour (never repainted, never dropped)', async () => {
    // a 45 deg ramp across x in (-0.5, 0.5), flat elsewhere
    const pv = mockPreview(heightsOf((x) => 1.0 + Math.max(-0.5, Math.min(0.5, x))));
    await pv.setPlotDrawing([{ ...PENS[0], colour: '#e02020' }]); // a RED pen: its steep spots must still read apart from it
    const g = pv.added[0], steep = g.children.find((c) => c.name === 'Steep · Blue'), ink = g.children.find((c) => c.name === 'Pen · Blue');
    expect(ink.material.color).toBe(0xe02020);
    // the band: never the pen's colour, see-through, drawn before (under) the pen's ribbon
    expect(steep.material.color).not.toBe(ink.material.color);
    expect(steep.material).toMatchObject({ transparent: true, depthWrite: false });
    expect(steep.material.opacity).toBeLessThan(1);
    expect(steep.renderOrder).toBeLessThan(ink.renderOrder);
    expect(g.children.indexOf(steep)).toBeLessThan(g.children.indexOf(ink));
    // only over the ramp, and wider than the line on both sides
    const xs = xyz(steep.geometry.attributes.position).map((p) => p[0]);
    expect(Math.min(...xs)).toBeGreaterThan(-0.6);
    expect(Math.max(...xs)).toBeLessThan(0.6);
    const across = (m) => { const p = xyz(m.geometry.attributes.position); return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) * MM_PER_IN; };
    expect(across(steep)).toBeCloseTo(0.5 + 2 * PLOT_LOOK.steepHaloMm, 4);
    expect(across(ink)).toBeCloseTo(0.5, 6);
    // the pen's own ribbon alone covers the whole line, end to end
    const inkXs = xyz(ink.geometry.attributes.position).map((p) => p[0]);
    expect(Math.min(...inkXs)).toBeCloseTo(-1.5, 2);
    expect(Math.max(...inkXs)).toBeCloseTo(1.5, 2);
  });

  it("a Plot whose steep marking is off: no band, the line as it is", async () => {
    const pv = mockPreview(heightsOf((x) => 1.0 + Math.max(-0.5, Math.min(0.5, x))));
    await pv.setPlotDrawing([{ ...PENS[0], markSteep: false }]);
    expect(pv.added[0].children.map((c) => c.name).filter((n) => !n.startsWith('Hop'))).toEqual(['Pen · Blue']);
  });

  it('the lines stop at the panel trim (the frame outline)', async () => {
    const trim = [{ x: -1, y: -3 }, { x: 1, y: -3 }, { x: 1, y: 3 }, { x: -1, y: 3 }];
    const pv = mockPreview(heightsOf(() => 1.0), trim);
    await pv.setPlotDrawing(PENS);
    const blue = pv.added[0].children.find((c) => c.name === 'Pen · Blue');
    for (const [x] of xyz(blue.geometry.attributes.position)) expect(Math.abs(x)).toBeLessThan(1 + PLOT_DRAPE.maxStepMm / MM_PER_IN);
  });

  it('a new drawing replaces the old one (freed); null takes it away', async () => {
    const pv = mockPreview(heightsOf(() => 1.0));
    await pv.setPlotDrawing(PENS);
    const first = pv.added[0];
    await pv.setPlotDrawing([PENS[1]]);
    expect(pv.removed).toContain(first);
    expect(first.children.every((c) => c.geometry.disposed && c.material.disposed)).toBe(true);
    await pv.setPlotDrawing(null);
    expect(pv.removed).toContain(pv.added[1]);
    expect(pv._plotGroup).toBe(null);
  });

  it('a long drawing drapes behind the plotDrape card: the stage is up before the work', async () => {
    expect(LOADING_STAGES.plotDrape).toEqual({ group: 'computing', label: 'drawing the plot on the relief', surface: 'card' });
    const pv = mockPreview(heightsOf(() => 1.0));
    const n = Math.ceil(PLOT_DRAPE.syncMaxPathMm / (3 * MM_PER_IN)) + 2; // lines 3 in long
    const long = [{ name: 'Blue', colour: '#1f4fd8', widthMm: 0.5, lines: Array.from({ length: n }, (_, k) => [[-1.5, -2.9 + 5.8 * k / n], [1.5, -2.9 + 5.8 * k / n]]) }];
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    const done = pv.setPlotDrawing(long);
    expect(currentLoadingStage()?.id).toBe('plotDrape');
    expect(pv.added.length).toBe(0); // nothing draped in the call itself
    paint();
    await done;
    expect(pv.added.length).toBe(1);
  });

  it('the ink is drawn at the higher of the carved surface and the 3D view triangles', () => {
    const heights = heightsOf((x) => (Math.abs(x) < 0.03 ? 0.9 : 1.0)); // a narrow groove: the triangles sit above the spline there
    const { sample, showZ } = plotSamplers({ heights, nx: NX, nz: NZ, W, H });
    expect(showZ(0, 0)).toBeGreaterThan(sample(0, 0).z + PLOT_LOOK.liftMm / MM_PER_IN - 1e-9);
  });
});
