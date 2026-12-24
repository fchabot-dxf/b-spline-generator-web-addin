/**
 * Owner 2026-12-24 ("Yes, eyes hide it in 3D too" / "Hidden layers shouldn't be carved"; reverses turn 207 / audit B6
 * "hidden is display-only"): the eye -- the ONE shared `visible` flag, the editor's and the sidebar's -- hides a layer
 * everywhere: off the canvas, out of the heights (so the 3D, the STL download and the Send's bodies), out of the Send's
 * sketches and its Bricks sketch, out of the SVG download. What you see is what gets carved. The Stamp switch (`carve`)
 * and Its own colours stay separate and keep their values. Every board, a saved one too
 * (MIGRATIONS 'hidden-not-carved', a documented change that writes nothing: owner "Old boards just use the new settings").
 * Real shapes: the real rebuild on the real P with the editor layers' masks (the shapes stamp-mask-manager.js gives them),
 * the real STL writer, the real Send candidate / Bricks sketch builders, the real migration list, the real Pixel pass.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { P, DEFAULT, lastResult, setPreDelta, setPostDelta, setStrokeCache } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { buildStlFile, activeStampLayers, exportableStampLayers, _bricksLayerSvg } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { isCarved, isExported, carvesNow, setLayerVisible } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { normaliseHeightLayer, heightPass, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { encodeLayersAttr, decodeLayersAttr } from '../bspline-frame-builder/b-spline-gen/html/editor/layers-attr.js';

const sha = (a) => createHash('sha256').update(a instanceof ArrayBuffer ? Buffer.from(a) : Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const NX = 51, NZ = 61; // 5 x 6 in at 0.1 in
const BOARD = { widthIn: 5, heightIn: 6, spacing: 0.1, thickenEnabled: true, jobTimeline: null };

/** A layer mask as stamp-mask-manager.js stores it ({ body 0..1, fillet, isStamped }): a block of grid cells. */
function block(c0, c1, r0, r1) {
  const body = new Float32Array(NX * NZ), isStamped = new Uint8Array(NX * NZ);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { body[r * NX + c] = 1; isStamped[r * NX + c] = 1; }
  return { body, fillet: new Float32Array(NX * NZ), isStamped, metrics: null };
}
/** The editor's layers, each kind as the app carries it: a Vector layer, a generated Lattice (the Rails layer holds the
 *  pattern, Ties is its kind layer) and a Bricks kind layer (its bricks' own mask, no art). */
function roster() {
  return [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.2, profile: 'flat', _mask: block(5, 15, 5, 15) },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'flat', pattern: { id: 'lat1', layers: { rails: '1', ties: '2' } }, _mask: block(20, 30, 5, 15) },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'flat', patternOwner: '1', _mask: block(35, 45, 5, 15) },
    { id: '4', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall', _brickMask: block(10, 40, 30, 50), _brickDepth: 0.125 },
  ];
}
const PIN = {
  // measured on sidebar-list d410463b (before the change) and unchanged after it
  noHidden: { heights: '4bd1b34cf713017e', offset: '774ad5cac206268a', stl: '129a952c0f85fdb2', send: [['0', true, 0.2], ['1', true, 0.15], ['2', true, 0.15], ['4', true, 0.125]] },
  // the new output (owner 2026-12-24): before the change this board gave the no-hidden board's hashes (turn 207)
  hidden: { heights: '3685a71bec90392a', offset: 'c6c446e4560acf68', stl: 'd3780784a78b337f', send: [['1', true, 0.15], ['2', true, 0.15]] },
};
const LAYER = { vector: '0', 'lattice tie': '2', 'lattice rails': '1', bricks: '4' };

const savedP = { ...P };
afterEach(() => {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, savedP);
  setPreDelta(null); setPostDelta(null); setStrokeCache(null);
  _forgetHeights();
  window.svgEditor = null;
});

/** P = a fresh board (+ `extra`), the editor = `layers`, then the real rebuild; copies of the output it built. */
async function build(layers, extra = {}) {
  for (const k of Object.keys(P)) delete P[k];
  for (const k of Object.keys(DEFAULT)) P[k] = clone(DEFAULT[k]);
  Object.assign(P, clone(BOARD), clone(extra));
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete P[k]; // the key ABSENT
  window.svgEditor = { _layers: layers };
  setPreDelta(null); setPostDelta(null); setStrokeCache(null);
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  expect([lastResult.nx, lastResult.nz]).toEqual([NX, NZ]);
  const stl = buildStlFile(lastResult, { projectName: 'pin' });
  return { heights: sha(lastResult.heights), offset: sha(lastResult.thickenData.offsetPts), stl: sha(stl.bytes) };
}
const hide = (layers, id) => layers.map((l) => (l.id === id ? { ...l, visible: false } : l));
const without = (layers, id) => layers.filter((l) => l.id !== id);

describe('the eye leaves a hidden layer out of the heights, the STL and the Send bodies (a new board)', () => {
  for (const [kind, id] of Object.entries(LAYER)) {
    it(`a hidden ${kind} layer: the output is the board without it, byte for byte`, async () => {
      const all = await build(roster());
      const gone = await build(without(roster(), id));
      expect(gone.heights).not.toBe(all.heights); // the layer does cut this board
      const hidden = await build(hide(roster(), id));
      expect(hidden).toEqual(gone);
    });
  }
  it('unhiding restores the output exactly (heights, back, STL)', async () => {
    const all = await build(roster());
    const ed = { _layers: roster(), pushState() {}, _notifyChange() {}, _sketchLayer: null };
    for (const id of Object.values(LAYER)) setLayerVisible(ed, id, false);
    const hidden = await build(ed._layers);
    expect(hidden.heights).not.toBe(all.heights); // hidden: out of the output
    expect(hidden.stl).not.toBe(all.stl);
    for (const id of Object.values(LAYER)) setLayerVisible(ed, id, true);
    expect(await build(ed._layers)).toEqual(all);
  });
  it('Stamp and Its own colours keep their values: hiding never writes them, the Stamp checkbox still reads its own switch', () => {
    const ed = { _layers: roster().map((l) => ({ ...l, showColor: false })), pushState() {}, _notifyChange() {}, _sketchLayer: null };
    setLayerVisible(ed, '0', false);
    const l = ed._layers[0];
    expect([l.visible, l.carve, l.showColor]).toEqual([false, true, false]);
    expect(isCarved(l)).toBe(true); // the Stamp checkbox's value
    expect(carvesNow(l)).toBe(false); // ...but it does not cut while hidden
    expect(isExported(l)).toBe(false);
    setLayerVisible(ed, '0', true);
    expect(carvesNow(ed._layers[0])).toBe(true);
  });
});

describe('the Send: a hidden layer is not in the payload', () => {
  it('its art / lattice sketch is not a Send candidate (carving or not)', () => {
    const content = (id) => `<rect data-layer="${id}" x="1" y="1" width="1" height="1"/>`;
    const mk = (layers) => ({ _draw: {}, _mW: 5, _mH: 6, _sketchLayer: { node: { innerHTML: layers.map((l) => content(l.id)).join('') }, children: () => Object.assign([], { toArray: () => [] }) }, _layers: layers });
    window.svgEditor = mk(hide(hide(roster(), '0'), '2'));
    expect(exportableStampLayers().map((l) => l.id)).toEqual(['1', '4']); // the shown ones (each has art here)
    expect(activeStampLayers().map((l) => l.id)).not.toContain('0');
    expect(activeStampLayers().map((l) => l.id)).not.toContain('2');
  });
  it('its laid bricks are not in the Bricks sketch', async () => {
    const html = '<polygon points="0,0 1,0 1,0.3 0,0.3" data-layer="4" data-brick="wall" data-brick-gen="1"/><polygon points="5,5 6,5 6,6" data-layer="5" data-brick="frame" data-brick-gen="1"/>';
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${html}</svg>`, 'image/svg+xml');
    const ed = (vis4) => ({ _draw: {}, _sketchLayer: { node: { innerHTML: html, querySelector: (s) => doc.querySelector(s) } }, _mW: 7, _mH: 9, _activeLayer: null,
      _layers: [{ id: '4', name: 'Wall', visible: vis4 }, { id: '5', name: 'Frame', visible: true }] });
    const pts = async (e) => [...(await _bricksLayerSvg(e)).matchAll(/points="([^"]+)"/g)].map((m) => m[1]);
    expect(await pts(ed(true))).toEqual(['0,0 1,0 1,0.3 0,0.3', '5,5 6,5 6,6']);
    expect(await pts(ed(false))).toEqual(['5,5 6,5 6,6']);
  });
});

describe('the Pixel eye: stored on the patch, out of the heights like a hidden paint layer', () => {
  beforeEach(() => { _resetRasterCacheForTests(); _resetHeightCachesForTests(); });
  it('a hidden patch (visible: false) gives no pass; absent = shown (every board saved before)', async () => {
    const data = new Float32Array(100 * 100).fill(0.1);
    const rec = { ...normaliseHeightLayer({}), id: 'hp1', sizeIn: { w: 1, h: 1 }, raster: await encodeRaster(data, 100, 100) };
    const grid = { nx: NX, nz: NZ, widthIn: 5, heightIn: 6 };
    expect(heightPass(rec, grid)).toBeTruthy();
    expect(heightPass({ ...rec, visible: false }, grid)).toBe(null);
  });
});

describe('saved boards (AGENTS.md rule 3; owner 2026-12-24 "Old boards just use the new settings"): MIGRATIONS hidden-not-carved', () => {
  it('declared, and it writes nothing (the stored flags are never rewritten)', () => {
    const m = MIGRATIONS.find((x) => x.id === 'hidden-not-carved');
    const svg = (vis) => `<svg data-editor-layers="${encodeLayersAttr([{ id: '0', name: 'A', visible: vis, carve: true }])}"></svg>`;
    expect(m.when({ editorSvg: svg(false) })).toBe(true);
    expect(m.when({ editorSvg: svg(true) })).toBe(false);
    expect(m.when({})).toBe(false);
    const p = { editorSvg: svg(false) };
    runMigrations(p);
    expect(p.editorSvg).toBe(svg(false)); // the roster untouched (the older entries add their own keys, as for any board)
    expect(decodeLayersAttr(p.editorSvg.match(/data-editor-layers="([^"]*)"/)[1])[0].visible).toBe(false);
  });
  // sha256/16 of the heights, the back (offsetPts) and the STL bytes through the real rebuild, and the Send candidates;
  // 'no hidden layer' measured on sidebar-list d410463b (before the change): byte-identical
  for (const [name, layers, pin] of [['no hidden layer', () => roster(), PIN.noHidden], ['the Vector and the Bricks hidden', () => hide(hide(roster(), '0'), '4'), PIN.hidden]]) {
    it(`a saved board, ${name}: its output pinned`, async () => {
      const out = await build(layers());
      const content = (id) => `<rect data-layer="${id}" x="1" y="1" width="1" height="1"/>`;
      const ls = window.svgEditor._layers;
      window.svgEditor = { _draw: {}, _mW: 5, _mH: 6, _sketchLayer: { node: { innerHTML: ls.map((l) => content(l.id)).join('') }, children: () => Object.assign([], { toArray: () => [] }) }, _layers: ls };
      const sendRows = exportableStampLayers().map((l) => [l.id, !!l.carve, l.depth]);
      expect({ ...out, send: sendRows }).toEqual(pin);
    });
  }
});
