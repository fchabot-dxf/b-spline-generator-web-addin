/**
 * "Draw on relief" phase 2 (Fred 2026-12-30): the plot drawing in the 3D view (core/preview/plot-overlay.js, through the real
 * TerrainPreview.setPlotDrawing / _rebuildPlotOverlay on a mock preview, as tests/drape-mesh.test.js does). Each pen is a ribbon
 * at its REAL width in its colour, on (never under) the relief, and nothing else on the ink: the steep spots are counted on the
 * 3D view's steep-spot pill and marked (dark dots beside the line) only while it is on (Fred 2026-12-30); the pen-up hops are
 * dashed lines; the lines stop at the panel's trim; a long drawing drapes behind the 'plotDrape' card, the stage on screen
 * before the work.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TerrainPreview, PREVIEW_LIGHTS } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { PLOT_LOOK, plotSamplers, steepSpots } from '../bspline-frame-builder/b-spline-gen/html/core/preview/plot-overlay.js';
import { SteepSpotPill, STEEP_SPOT_BADGE, THIN_SPOT_BADGE, LeaderLineOverlay } from '../bspline-frame-builder/b-spline-gen/html/core/preview/leader-lines.js';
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
    MeshPhongMaterial: Mat,
    LineDashedMaterial: Mat,
    Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } },
    Line: class { constructor(g, m) { this.geometry = g; this.material = m; } computeLineDistances() { this.dashed = true; } },
    Points: class { constructor(g, m) { this.geometry = g; this.material = m; this.isPoints = true; this.visible = true; } },
    PointsMaterial: Mat,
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
  it('one ribbon per pen at its real width, in its colour, on the relief; no travel line between two lines', async () => {
    const heights = heightsOf((x, y) => 1.0 + 0.02 * x + 0.01 * y);
    const pv = mockPreview(heights);
    const draped = await pv.setPlotDrawing(PENS);
    expect(pv.added.length).toBe(1);
    const g = pv.added[0];
    const blue = g.children.find((c) => c.name === 'Pen · Blue'), green = g.children.find((c) => c.name === 'Pen · Green');
    expect(blue.material.emissive).toBe(0x1f4fd8);
    expect(green.material.emissive).toBe(0x1a9a3a);
    // a ribbon's two edges are the pen's width apart, across the line (blue runs along x, green along y)
    const across = (m, a) => { const p = xyz(m.geometry.attributes.position), row = p.filter((q) => Math.abs(q[1 - a] - p[0][1 - a]) < 1e-9 && Math.abs(q[a] - p[0][a]) < 0.1).map((q) => q[a]); return (Math.max(...row) - Math.min(...row)) * MM_PER_IN; };
    expect(across(blue, 1)).toBeCloseTo(0.5, 5);
    expect(across(green, 0)).toBeCloseTo(0.8, 5);
    const sample = reliefSampler({ heights, nx: NX, nz: NZ, widthIn: W, heightIn: H });
    for (const [x, y, z] of xyz(green.geometry.attributes.position)) expect(z - sample(x, y).z).toBeGreaterThanOrEqual(PLOT_LOOK.liftMm / MM_PER_IN - 1e-6);
    // Fusion's CAM orders the paths and lifts the pen itself: no travel / dashed object, no hop data, ink and marks intact
    expect(g.children.filter((c) => /hop|travel/i.test(c.name) || c.isLine || c.material?.isLineDashedMaterial || c.dashed)).toEqual([]);
    expect(g.children.map((c) => c.name).sort()).toEqual(['Pen · Blue', 'Pen · Green']);
    for (const p of draped) expect(p).not.toHaveProperty('hops');
    expect(Object.keys(PLOT_LOOK).filter((k) => /^hop/.test(k))).toEqual([]);
    expect(draped.map((p) => p.draped.length)).toEqual([2, 1]);
  });

  it('the ink is lit like the relief under it, with the terrain\'s own shine (Fred 2027-01-02)', async () => {
    const pv = mockPreview(heightsOf((x) => 1.0 + 0.5 * x));
    const specular = { clone: () => 'its own copy' };
    pv._mesh = { material: { specular, shininess: 60 } };
    await pv.setPlotDrawing(PENS);
    for (const m of pv.added[0].children.filter((c) => /^Pen/.test(c.name))) {
      expect(m.material).toMatchObject({ specular: 'its own copy', shininess: 60 });
      expect(m.material).toMatchObject({ emissive: m.name === 'Pen · Blue' ? 0x1f4fd8 : 0x1a9a3a, emissiveIntensity: PLOT_LOOK.inkGlow }); // its own colour stays in the shadows
      const n = xyz(m.geometry.attributes.normal), L = Math.hypot(0.5, 1);
      expect(n.length).toBe(xyz(m.geometry.attributes.position).length);
      for (const [x, y, z] of n) { expect(x).toBeCloseTo(-0.5 / L, 5); expect(y).toBeCloseTo(0, 5); expect(z).toBeCloseTo(1 / L, 5); }
    }
  });

  it('on flat relief the ink shows the pen\'s own colour: a light grey is not white, a yellow is not dull (2027-01-02)', async () => {
    const rgb = (c) => [16, 8, 0].map((s) => (c >> s) & 255);
    const pv = mockPreview(heightsOf(() => 1));
    const inks = ['#c8c8c8', '#808080', '#fcc21b', '#ffffff'];
    await pv.setPlotDrawing(inks.map((colour, k) => ({ name: colour, colour, widthMm: 2, lines: [[[-1, k], [1, k]]] })));
    // the light that reaches a flat board (facing +z), per channel
    const { ambient, sun, fill } = PREVIEW_LIGHTS;
    const light = [0, 1, 2].map((ch) => rgb(ambient.colour)[ch] / 255 * ambient.power
      + [sun, fill].reduce((v, l) => v + rgb(l.colour)[ch] / 255 * l.power * Math.max(0, l.from[2] / Math.hypot(...l.from)), 0));
    for (const m of pv.added[0].children.filter((c) => /^Pen/.test(c.name))) {
      const own = rgb(parseInt(m.name.slice(-6), 16)), lit = rgb(m.material.color), glow = rgb(m.material.emissive);
      own.forEach((v, ch) => expect(Math.abs(lit[ch] * light[ch] + glow[ch] * m.material.emissiveIntensity - v), `${m.name} channel ${ch}`).toBeLessThan(13));
    }
  });

  it('a wide pen follows the relief across its width: a ridge under the middle of a 2 mm line does not poke through (Fred 2027-01-02, 2 mm tips)', async () => {
    const pv = mockPreview(heightsOf((x) => (Math.abs(x) < 0.01 ? 1.1 : 1.0))); // a ridge along the line x = 0
    await pv.setPlotDrawing([{ name: 'Wide', colour: '#1a9a3a', widthMm: 2, lines: [[[0, -2], [0, 2]]] }]);
    const p = xyz(pv.added[0].children.find((c) => c.name === 'Pen · Wide').geometry.attributes.position);
    const middle = p.filter(([x]) => Math.abs(x) < 1e-6);
    expect(middle.length).toBeGreaterThan(10);
    for (const [, , z] of middle) expect(z).toBeGreaterThan(1.09);
  });

  it('where pens cross, the later pen covers the earlier one: painted in their order, no ink hides another by depth (Fred 2027-01-02)', async () => {
    const pv = mockPreview(heightsOf(() => 1.0));
    await pv.setPlotDrawing([...PENS, { ...PENS[0], name: 'Red', colour: '#e02020' }]);
    const inks = ['Blue', 'Green', 'Red'].map((n) => pv.added[0].children.find((c) => c.name === `Pen · ${n}`));
    expect(inks[0].renderOrder).toBeLessThan(inks[1].renderOrder);
    expect(inks[1].renderOrder).toBeLessThan(inks[2].renderOrder);
    expect(inks[2].renderOrder).toBeLessThan(7); // the steep marks stay on top
    for (const m of inks) expect(m.material).toMatchObject({ depthWrite: false, transparent: true });
  });

  it('by default the 3D view shows ONLY the pen lines: no band, no repaint; the steep marks are there but hidden', async () => {
    // a 45 deg ramp across x in (-0.5, 0.5), flat elsewhere
    const pv = mockPreview(heightsOf((x) => 1.0 + Math.max(-0.5, Math.min(0.5, x))));
    await pv.setPlotDrawing([{ ...PENS[0], colour: '#e02020' }]);
    const g = pv.added[0];
    const shown = g.children.filter((c) => c.visible !== false).map((c) => c.name);
    expect(shown).toEqual(['Pen · Blue']);
    const ink = g.children.find((c) => c.name === 'Pen · Blue');
    expect(ink.material.emissive).toBe(0xe02020);
    expect(ink.material.vertexColors).toBeFalsy();
    const across = (m) => { const p = xyz(m.geometry.attributes.position); return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) * MM_PER_IN; };
    expect(across(ink)).toBeCloseTo(0.5, 6);
    const inkXs = xyz(ink.geometry.attributes.position).map((p) => p[0]);
    expect(Math.min(...inkXs)).toBeCloseTo(-1.5, 2);
    expect(Math.max(...inkXs)).toBeCloseTo(1.5, 2);
    const marks = g.children.find((c) => c.name === 'Steep marks');
    expect(marks.isPoints).toBe(true);
    expect(marks.visible).toBe(false);
  });

  it('the steep marks: small dark dots BESIDE the line over the steep run only (never on the ink)', async () => {
    const pv = mockPreview(heightsOf((x) => 1.0 + Math.max(-0.5, Math.min(0.5, x))));
    const draped = await pv.setPlotDrawing([PENS[0]]);
    expect(steepSpots(draped).length).toBe(2); // one run on each of the two lines
    const marks = pv.added[0].children.find((c) => c.name === 'Steep marks');
    expect(marks.material).toMatchObject({ color: PLOT_LOOK.steepColour, size: PLOT_LOOK.steepDotPx, sizeAttenuation: false });
    const pts = xyz(marks.geometry.attributes.position);
    expect(pts.length).toBeGreaterThanOrEqual(2);
    const off = (0.5 / 2 + PLOT_LOOK.steepGapMm) / MM_PER_IN;
    for (const [x, y] of pts) {
      expect(Math.abs(x)).toBeLessThan(0.6);
      // beside one of the two lines (y = -1, y = 1), past the ink's edge
      const d = Math.min(Math.abs(y + 1), Math.abs(y - 1));
      expect(d).toBeCloseTo(off, 4);
      expect(d).toBeGreaterThan(0.25 / MM_PER_IN);
    }
  });

  it('the steep-spot pill: counts the spots, a tap shows / hides the marks, kept across a re-drape; the thin pill\'s look', async () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const pv = mockPreview(heightsOf(() => 1.0));
    pv._showSteepMarks = TerrainPreview.prototype._showSteepMarks;
    pv._steepPill = new SteepSpotPill(parent, (on) => pv._showSteepMarks(on));
    const bar = parent.querySelector('.steep-spot-badge'), btn = bar.querySelector('.steep-spot-count');
    await pv.setPlotDrawing([PENS[0]]); // flat: no steep spot
    expect(bar.style.display).toBe('none');
    const ramp = heightsOf((x) => 1.0 + Math.max(-0.5, Math.min(0.5, x)));
    pv._lastHeights = ramp;
    await pv.setPlotDrawing([PENS[0]]);
    expect(bar.style.display).toBe('flex');
    expect(btn.textContent).toBe('2 steep spots');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    const marks = () => pv._plotGroup.children.find((c) => c.name === 'Steep marks');
    expect(marks().visible).toBe(false);
    btn.click();
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(marks().visible).toBe(true);
    await pv.setPlotDrawing([PENS[0]]); // a re-drape keeps the pill's state
    expect(marks().visible).toBe(true);
    btn.click();
    expect(marks().visible).toBe(false);
    // the same look as the thin-spot pill, stacked liftPx above it in the same corner
    const thin = new LeaderLineOverlay(parent);
    const tbar = parent.querySelector('.thin-spot-badge'), tbtn = tbar.querySelector('.thin-spot-count');
    for (const k of ['borderRadius', 'border', 'background', 'right']) expect(bar.style[k]).toBe(tbar.style[k]);
    expect(btn.style.minHeight).toBe(tbtn.style.minHeight);
    expect(btn.style.minHeight).toBe('32px');
    expect(parseFloat(bar.style.bottom) - parseFloat(tbar.style.bottom)).toBe(STEEP_SPOT_BADGE.position.liftPx);
    expect(THIN_SPOT_BADGE.position.corner).toBe(STEEP_SPOT_BADGE.position.corner);
    void thin;
    // no steep spots any more: the pill hides
    pv._lastHeights = heightsOf(() => 1.0);
    await pv.setPlotDrawing([PENS[0]]);
    expect(bar.style.display).toBe('none');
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
