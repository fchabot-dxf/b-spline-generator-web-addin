/**
 * Stock in Fusion (Fred 2027-01-02: "the app should pull that from fusion, this is where im used to enter and work it"; "Dim and
 * offsets"): core/fusion-stock.js + main/fusion-stock.js. JEAN = what the add-in's reader answered on Fred's own "jean 4x6" that
 * day: a 12.75 x 5.5 x 1 in stock with the board turned 90 degrees in it, the back setup then the top one.
 * FAIL-BEFORE: neither file existed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { REBUILD_INERT_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { COORD_SYSTEM } from '../bspline-frame-builder/b-spline-gen/html/core/coords.js';
import { FUSION_STOCK, stockRecord, stockFacts, chosenSetup, zeroWords, zeroOnMachine, toSetup, cutsTop, stockOutline } from '../bspline-frame-builder/b-spline-gen/html/core/fusion-stock.js';
import { onStockPulled, syncFusionStock, bindFusionStock } from '../bspline-frame-builder/b-spline-gen/html/main/fusion-stock.js';
import { syncPlot } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { newPlotFeature, withDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const PY = readFileSync('bspline-frame-builder/b-spline-gen/cam_stock.py', 'utf8');
const box = { stock: { lo: [0, 0, -1], hi: [12.75, 5.5, 0] }, model: { lo: [3.625, 1, -0.93084], hi: [9.125, 4.5, -0.06916] } };
const JEAN = { ok: true, doc: 'jean 4x6', setups: [
  { name: 'Setup2', zero: [-2.75, -6.375, -0.19121], axes: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], ...box, mine: true, carves: true, checked: true },
  { name: 'Setup2 (2)', zero: [2.75, -6.375, 0.80879], axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], ...box, mine: true, carves: true, checked: true },
] };
const OPTS = { widthIn: 3.5, heightIn: 5.5 };
const near = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));

describe('the reading in the board’s own words', () => {
  it('a board turned in its stock: size and offsets by the board’s sides, the zero on its corner', () => {
    const rec = stockRecord(JEAN, OPTS);
    expect(rec.chosen).toBe('Setup2 (2)'); // the one that carves the top
    const f = stockFacts(chosenSetup(rec));
    near(f.dims, [5.5, 12.75, 1]);
    near(['left', 'right', 'front', 'back', 'top', 'bottom'].map((k) => f.offsets[k]), [1, 1, 3.625, 3.625, 0.06916, 0.06916]);
    expect(zeroWords(f)).toBe('Front right, top of the stock');
  });

  it('the back setup reads its own way: its zero is under the board', () => {
    const back = stockRecord(JEAN, OPTS).setups[0];
    expect(cutsTop(back)).toBe(false);
    expect(zeroWords(stockFacts(back))).toBe('Front left, bottom of the stock');
  });

  it('the zero as the stock lies on the machine: X+ is right, Y+ is back (the LinuxCNC simulator, 2027-01-02)', () => {
    const s = chosenSetup(stockRecord(JEAN, OPTS));
    expect(zeroOnMachine(s)).toBe('Front left, top of the stock'); // all the work at +X +Y from it
    const from = (lo, hi) => zeroOnMachine({ ...s, stock: { lo, hi } });
    expect(from([-12.75, -5.5, -1], [0, 0, 0])).toBe('Back right, top of the stock');
    expect(from([-6, -3, 0], [6, 3, 1])).toBe('Centre, bottom of the stock');
    expect(from([-1, -3, 0], [6, 3, 1])).toBe(null);
  });

  it('a board point in the setup’s own coordinates: the corners of the model box come back', () => {
    const s = chosenSetup(stockRecord(JEAN, OPTS));
    near(toSetup(s, [1.75, -2.75, 0.73963]), [3.625, 1, -0.06916]);
    near(toSetup(s, [-1.75, 2.75, 0.73963]), [9.125, 4.5, -0.06916]);
  });

  it('a board exported y-up reads the same', () => {
    const turn = (v) => COORD_SYSTEM.transformPoint(...v, 'y-up');
    const yUp = { ...JEAN, setups: JEAN.setups.map((s) => ({ ...s, zero: turn(s.zero), axes: s.axes.map(turn) })) };
    expect(stockRecord(yUp, { ...OPTS, orientation: 'y-up' })).toEqual(stockRecord(JEAN, OPTS));
  });

  it('uneven offsets stay on their side; a zero off the corners and a slanted setup say so', () => {
    const flat = { name: 'A', zero: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], stock: { lo: [-4, -5, -2], hi: [5, 7, 0.3] }, model: { lo: [-3.5, -4, -2], hi: [3, 4.5, -0.5] } };
    const f = stockFacts(flat);
    near(['left', 'right', 'front', 'back', 'top', 'bottom'].map((k) => f.offsets[k]), [0.5, 2, 1, 2.5, 0.8, 0]);
    expect(zeroWords(f)).toBe(null);
    const r = Math.SQRT1_2;
    expect(stockFacts({ ...flat, axes: [[r, r, 0], [-r, r, 0], [0, 0, 1]] })).toBe(null);
  });

  it('the setup picked before stays picked; another board’s setups lose; twins get their own names', () => {
    expect(stockRecord(JEAN, { ...OPTS, previous: 'Setup2' }).chosen).toBe('Setup2');
    const other = { ...JEAN.setups[1], name: 'Other', mine: false, carves: false };
    expect(stockRecord({ ...JEAN, setups: [...JEAN.setups, other] }, OPTS).chosen).toBe('Setup2 (2)');
    expect(stockRecord({ ...JEAN, setups: [other, other] }, OPTS).setups.map((s) => s.name)).toEqual(['Other', 'Other #2']);
  });
});

describe('the outline in the 3D view (Fred 2027-01-02)', () => {
  it('the stock box round the board: its 12 edges, turned with the setup', () => {
    for (const s of stockRecord(JEAN, OPTS).setups) {
      const o = stockOutline(s), pts = o.edges.flat();
      expect(o.edges.length).toBe(12);
      const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
      near(lo, [-2.75, -6.375, -0.19121]);
      near(hi, [2.75, 6.375, 0.80879]);
      near(o.reach, [2.75, 6.375, 0.80879]);
      for (const [a, b] of o.edges) expect(a.filter((v, k) => Math.abs(v - b[k]) > 1e-6).length).toBe(1); // along one axis
    }
  });

  it('shows while the board holds a stock and a Plot; Get stock brings it into view', () => {
    const calls = [];
    const was = AppState.preview;
    AppState.preview = { setStockOutline: (o, opt) => calls.push([o, opt]) };
    document.body.innerHTML = '';
    Object.assign(P, { fusionStock: null, widthIn: 3.5, heightIn: 5.5, exportOrientation: 'z-up', plotLayers: [{ id: 'p1', show: false }] });
    bindFusionStock({});
    expect(calls.at(-1)[0]).toBe(null);
    onStockPulled(JSON.stringify(JEAN));
    expect(calls.at(-1)[0].zero).toEqual([2.75, -6.375, 0.80879]);
    expect(calls.at(-1)[1]).toEqual({ reveal: true });
    P.plotLayers = [];
    syncPlot();
    expect(calls.at(-1)[0]).toBe(null);
    AppState.preview = was;
  });

  it('drawn and replaced in the scene, left out of a snapshot; Home fits the stock', () => {
    class Box { constructor(a) { Object.assign(this, a); } dispose() { this.gone = true; } }
    const THREE = {
      Group: class { constructor() { this.children = []; this.visible = true; } add(o) { this.children.push(o); } },
      BufferGeometry: class extends Box { setAttribute(n, a) { this[n] = a; } }, Float32BufferAttribute: class { constructor(a) { this.array = a; } },
      LineBasicMaterial: Box, LineSegments: class { constructor(g, m) { this.geometry = g; this.material = m; } },
    };
    const scene = [], home = vi.fn(), seen = [];
    const pv = Object.assign(Object.create(TerrainPreview.prototype), {
      _THREE: THREE, _scene: { add: (o) => scene.push(o), remove: (o) => scene.splice(scene.indexOf(o), 1) },
      _orbit: { goHome: home, reveal: vi.fn() }, _lastWidth: 3.5, _lastHeight: 5.5, _canvas: {}, _camera: { updateProjectionMatrix() {} },
      _renderer: { setSize() {}, render: () => seen.push(scene[0].visible), domElement: { toDataURL: () => 'x' } },
    });
    const o = stockOutline(chosenSetup(stockRecord(JEAN, OPTS)));
    pv.setStockOutline(o, { reveal: true });
    expect(pv._orbit.reveal).toHaveBeenCalledWith(o.reach);
    const first = scene[0];
    expect(first.children.map((c) => c.geometry.position.array.length)).toEqual([72, 6, 6, 6]);
    pv.getSnapshot();
    expect([seen, first.visible]).toEqual([[false], true]);
    pv.goHome();
    near(home.mock.calls[0], [5.5, 12.75]);
    pv.setStockOutline(o);
    expect([scene.length, scene[0] === first, first.children[0].geometry.gone]).toEqual([1, false, true]);
    pv.setStockOutline(null);
    expect(scene.length).toBe(0);
    pv.goHome();
    expect(home.mock.calls[1]).toEqual([3.5, 5.5]);
  });
});

describe('the panel', () => {
  const snapshot = vi.fn();
  const text = () => document.getElementById('fusionStockBody').textContent;
  beforeEach(() => {
    const at = HTML.indexOf('<div class="panel panel-pen-gcode"');
    document.body.innerHTML = `<div id="fusion-status"></div><div class="cad-sidebar">${HTML.slice(at, HTML.indexOf('<div class="panel panel-resolution"', at))}</div>`;
    Object.assign(P, { fusionStock: null, widthIn: 3.5, heightIn: 5.5, exportOrientation: 'z-up' });
    snapshot.mockClear();
    bindFusionStock({ snapshot });
  });

  it('shows the size, the offsets and the zero; the other setup on a pick; each one undo step', () => {
    onStockPulled(JSON.stringify(JEAN));
    expect(text()).toContain('Fusion filejean 4x6');
    expect(text()).toContain('5.5 × 12.75 × 1 in');
    expect(text()).toContain('Offset front / back3.625 / 3.625 in');
    expect(text()).toContain('Front right, top of the stock');
    const sel = document.getElementById('fusionStockSetup');
    sel.value = 'Setup2';
    sel.dispatchEvent(new Event('change'));
    expect(P.fusionStock.chosen).toBe('Setup2');
    expect(text()).toContain('Front left, bottom of the stock');
    expect(snapshot).toHaveBeenCalledTimes(2);
  });

  it('2 or 3 setups: each says its side; the top one added later wins, unless another was picked', () => {
    const [back, top] = JEAN.setups, read = (setups) => onStockPulled(JSON.stringify({ ...JEAN, setups }));
    read([back]);
    expect(text()).toContain('does not cut the top');
    read([back, top]);
    expect(P.fusionStock.chosen).toBe('Setup2 (2)');
    expect(text()).not.toContain('does not cut the top');
    expect(text()).not.toContain('setups cut the top');
    expect([...document.getElementById('fusionStockSetup').options].map((o) => o.textContent)).toEqual(['Setup2 · back', 'Setup2 (2) · top']);
    const three = [back, top, { ...top, name: 'Finish' }, { ...top, name: 'Frame', carves: false }];
    read(three);
    expect(P.fusionStock.chosen).toBe('Finish');
    expect(text()).toContain('2 setups cut the top of this board');
    const sel = document.getElementById('fusionStockSetup');
    sel.value = 'Setup2 (2)';
    sel.dispatchEvent(new Event('change'));
    expect(text()).not.toContain('setups cut the top');
    read(three);
    expect(P.fusionStock.chosen).toBe('Setup2 (2)');
  });

  it('nothing read: the reason is said and the last reading stays', () => {
    onStockPulled(JSON.stringify(JEAN));
    const kept = P.fusionStock;
    expect(onStockPulled(JSON.stringify({ ok: false, reason: 'no_cam', setups: [] }))).toBe(null);
    expect(P.fusionStock).toBe(kept);
    expect(document.getElementById('fusion-status').textContent).toContain('no CAM setup yet');
  });

  it('warns when the board was resized since, and when the numbers do not match the model', () => {
    onStockPulled(JSON.stringify({ ...JEAN, setups: JEAN.setups.map((s) => ({ ...s, checked: false })) }));
    expect(text()).toContain('do not match the model');
    expect(text()).not.toContain('size changed');
    P.widthIn = 4;
    syncFusionStock();
    expect(text()).toContain('size changed');
  });

  it('the session restored at startup (app-init.js sets P, then syncPlot) fills the card', () => {
    P.fusionStock = stockRecord(JEAN, OPTS);
    syncPlot();
    expect(text()).toContain('5.5 × 12.75 × 1 in');
  });

  it('Output > Pen G-code comes with a Plot, and lists one file per pen once a top setup is read (Fred 2027-01-02)', () => {
    const panel = document.querySelector('.panel-pen-gcode'), files = () => [...document.querySelectorAll('#penGcodeBody button')].map((b) => b.getAttribute('aria-label'));
    P.plotLayers = [];
    syncPlot();
    expect(panel.hidden).toBe(true);
    const pen = (name, colour) => `<g data-pen-name="${name}" stroke="${colour}" stroke-width="0.5"><polyline points="5,5 50,50"/></g>`;
    const svg = `<svg width="60mm" height="90mm" viewBox="0 0 60 90">${pen('Blue', '#1f4fd8')}${pen('Red', '#d81f1f')}</svg>`;
    P.plotLayers = [{ ...withDrawing(newPlotFeature([]), parsePlotSvg(svg), 't.svg'), id: 'p1', name: 'Plot 1' }];
    syncPlot();
    expect([panel.hidden, files()]).toEqual([false, []]);
    onStockPulled(JSON.stringify(JEAN));
    expect(files()).toEqual(['Save Blue G-code', 'Save Red G-code']);
    P.fusionStock = { ...P.fusionStock, chosen: 'Setup2' }; // the back
    syncPlot();
    expect(files()).toEqual([]);
    P.plotLayers = [];
    syncPlot();
    expect(panel.hidden).toBe(true);
  });

  it('is hidden on the website until the project holds a reading', () => {
    const block = document.getElementById('fusionStockBlock');
    expect(block.classList.contains('fusion-only')).toBe(true);
    onStockPulled(JSON.stringify(JEAN));
    expect(block.classList.contains('fusion-only')).toBe(false);
  });
});

it('one message name on both sides; never read = null; no build reads it', () => {
  expect(PY).toContain(`PULL_STOCK = '${FUSION_STOCK.action}'`);
  expect(PY).toContain(`STOCK_PULLED = '${FUSION_STOCK.reply}'`);
  expect(DEFAULT.fusionStock).toBe(null);
  expect(REBUILD_INERT_KEYS.has('fusionStock')).toBe(true);
});
