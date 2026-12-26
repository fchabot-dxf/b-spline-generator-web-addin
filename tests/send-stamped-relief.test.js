/**
 * Fred 2026-11-30: "STL don't get sent to Fusion, or height maps". The Send (main/export-flow.js onFusionApply) and the
 * website's STEP dialog (onGenerate) shipped the Stamped bodies only when a carving VECTOR layer existed
 * (activeStampLayers), so a board whose relief came only from Mesh (P.stlLayers) and/or Pixel (P.heightLayers) passes sent
 * the Clean (terrain-only) STEP alone: its relief never reached Fusion. boardHasStampedRelief is the one rule now: a
 * carving Vector layer (as before) OR any pass that changed the heights.
 * Real shapes: the real rebuild (core/engine/rebuild.js) builds lastResult from a real STL record / a real painted height
 * patch; the real onFusionApply builds the payload; only the bridge's transfer is captured.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const sent = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/fusion-bridge.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    sendFusionPayloadChunked: vi.fn(async (payload) => { sent.push(payload); }),
    startFusionPolling: vi.fn(), stopFusionPolling: vi.fn(), setFusionActionState: vi.fn(),
    fusionActionButton: () => null, setFusionStatus: vi.fn(),
  };
});

import { P, lastResult, setLastResult, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { createStlLayer, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import {
  initHeightPanel, newHeightPatch, selectHeightRect, fillHeight, _resetHeightPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import {
  onFusionApply, onGenerate, boardHasStampedRelief, activeStampLayers,
} from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';

// ── a board and its passes ────────────────────────────────────────────────────────────────────────────────────────────
const tri = (a, b, c) => [...a, ...b, ...c];
function pyramidSoup() {
  const a = [-5, -5, 0], b = [5, -5, 0], c = [5, 5, 0], d = [-5, 5, 0], t = [0, 0, 4];
  return Float32Array.from([tri(a, b, t), tri(b, c, t), tri(c, d, t), tri(d, a, t), tri(a, c, b), tri(a, d, c)].flat());
}

const KEYS = ['widthIn', 'heightIn', 'spacing', 'stlLayers', 'heightLayers', 'thickenEnabled', 'jobTimeline', 'sameAsDisplayResolution',
  'exportOrientation', 'clipToStockTop', 'carveZ', 'layerOrder', 'frame', 'decalEnabled'];
const saved = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: 2, heightIn: 2, spacing: 0.1, stlLayers: [], heightLayers: [], thickenEnabled: false, jobTimeline: null,
    sameAsDisplayResolution: true, exportOrientation: 'z-up', layerOrder: null, frame: null, decalEnabled: false });
  delete P.clipToStockTop;
  sent.length = 0;
  _resetStlCachesForTests();
  _forgetHeights();
  window.svgEditor = null;
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  setIsFusionMode(false);
  _forgetHeights();
  delete window.svgEditor;
  document.body.innerHTML = '';
});

async function build() {
  _forgetHeights();
  await rebuild(null, () => {}, () => {});
  return { heights: Float32Array.from(lastResult.heights), clean: Float32Array.from(lastResult.cleanHeights), nx: lastResult.nx, nz: lastResult.nz };
}
async function meshOnly() {
  const { record } = createStlLayer({ soup: pyramidSoup(), name: 'pyr', board: { widthIn: 2, heightIn: 2 } });
  P.stlLayers = [record];
  return build();
}
async function pixelOnly() {
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
  _resetHeightPanelForTests();
  window.svgEditor = { _undoStack: [], pushState() {}, _notifyChange() {} }; // the panel's undo hooks (no _layers: no Vector)
  initHeightPanel({});
  await newHeightPatch();
  selectHeightRect([-0.5, -0.5], [0.5, 0.5]);
  await fillHeight({ heightIn: 0.2, opacity: 1 });
  expect(P.heightLayers).toHaveLength(1);
  return build();
}

/** Each STEP variant's top surface (a B_SPLINE_SURFACE_WITH_KNOTS with nx*nz control points): its heights, grid order. */
function variantTops(payload, nx, nz) {
  const out = {};
  for (const v of payload.stepVariants) {
    const ents = new Map();
    for (const m of v.stepText.matchAll(/^#(\d+)\s*=\s*(.*?);?\s*$/gm)) ents.set(m[1], m[2]);
    for (const body of ents.values()) {
      const mm = body.match(/^B_SPLINE_SURFACE_WITH_KNOTS\('([^']*)',3,3,\((.*?)\),\.UNSPECIFIED/);
      if (!mm || /Bottom/.test(mm[1])) continue;
      const ids = [...mm[2].matchAll(/#(\d+)/g)].map((x) => x[1]);
      if (ids.length !== nx * nz) continue;
      // ids are i-major; grid index k = j*nx + i; z-up: the height is z
      const z = new Float64Array(nx * nz);
      ids.forEach((id, n) => { const i = Math.floor(n / nz), j = n % nz; z[j * nx + i] = Number(ents.get(id).match(/\(([-\d.eE+]+),([-\d.eE+]+),([-\d.eE+]+)\)/)[3]); });
      out[v.name] = z;
    }
  }
  return out;
}
const maxDiff = (a, b) => { let m = 0; for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] - b[k])); return m; };

async function send() {
  setIsFusionMode(true);
  onFusionApply(null);
  await vi.waitFor(() => { if (sent.length !== 1) throw new Error('not sent yet'); }, { timeout: 30000, interval: 20 });
  return JSON.parse(sent[0]);
}

describe('Send to Fusion: Mesh / Pixel relief reaches the Stamped STEP', () => {
  it('only a Mesh pass: Clean + Stamped; Stamped\'s grid is the heights, Clean\'s the terrain', async () => {
    const r = await meshOnly();
    expect(maxDiff(r.heights, r.clean)).toBeGreaterThan(0.05); // the pass really raised the surface
    expect(activeStampLayers()).toHaveLength(0); // no Vector layer at all
    const p = await send();
    expect(p.stepVariants.map((v) => v.name)).toEqual(['Clean', 'Stamped']);
    const tops = variantTops(p, r.nx, r.nz);
    expect(maxDiff(tops.Stamped, r.heights)).toBeLessThan(2e-6);
    expect(maxDiff(tops.Clean, r.clean)).toBeLessThan(2e-6);
  }, 60000);

  it('only a Pixel pass: Clean + Stamped; Stamped\'s grid is the heights', async () => {
    const r = await pixelOnly();
    expect(maxDiff(r.heights, r.clean)).toBeGreaterThan(0.05);
    expect(activeStampLayers()).toHaveLength(0);
    const p = await send();
    expect(p.stepVariants.map((v) => v.name)).toEqual(['Clean', 'Stamped']);
    const tops = variantTops(p, r.nx, r.nz);
    expect(maxDiff(tops.Stamped, r.heights)).toBeLessThan(2e-6);
    expect(maxDiff(tops.Clean, r.clean)).toBeLessThan(2e-6);
  }, 60000);

  it('only terrain (no pass): Clean only, as before', async () => {
    const r = await build();
    expect(maxDiff(r.heights, r.clean)).toBe(0);
    const p = await send();
    expect(p.stepVariants.map((v) => v.name)).toEqual(['Clean']);
    expect(maxDiff(variantTops(p, r.nx, r.nz).Clean, r.clean)).toBeLessThan(2e-6);
  }, 60000);
});

describe('boardHasStampedRelief: the one rule', () => {
  const grid = (vals) => Float32Array.from(vals);
  it('a carving Vector layer: true even when the heights equal the Clean top (the rule before, unchanged)', () => {
    window.svgEditor = {
      _draw: {}, _mW: 2, _mH: 2,
      _sketchLayer: { node: { innerHTML: '<rect data-layer="0"/>' }, children: () => { const a = []; a.toArray = () => a; return a; } },
      _layers: [{ id: '0', visible: true, depth: 0.2, profile: 'square', _mask: { body: new Float32Array(4) } }],
    };
    expect(activeStampLayers()).toHaveLength(1);
    const same = grid([0.1, 0.2, 0.3, 0.4]);
    expect(boardHasStampedRelief({ heights: same, cleanHeights: same.slice(), nx: 2, nz: 2 })).toBe(true);
  });
  it('no Vector: true iff some point differs; NaN terrain points are not relief; no build: false', () => {
    expect(boardHasStampedRelief({ heights: grid([0.1, 0.2]), cleanHeights: grid([0.1, 0.2]) })).toBe(false);
    expect(boardHasStampedRelief({ heights: grid([0.1, 0.25]), cleanHeights: grid([0.1, 0.2]) })).toBe(true);
    expect(boardHasStampedRelief({ heights: grid([0.1, 0]), cleanHeights: grid([0.1, NaN]) })).toBe(false);
    expect(boardHasStampedRelief(null)).toBe(false);
  });
  it('Flatten above the stock top on, no pass: the clipped heights are the Clean top the STEP sends -- false', () => {
    P.clipToStockTop = true; P.carveZ = 0.25;
    const clean = grid([0.1, 0.4, 0.2]);
    const heights = grid([0.1, 0.25, 0.2]); // buildHeights clips the heights only
    expect(boardHasStampedRelief({ heights, cleanHeights: clean })).toBe(false);
    expect(boardHasStampedRelief({ heights: grid([0.1, 0.25, 0.22]), cleanHeights: clean })).toBe(true);
  });
});

describe('the website STEP dialog (onGenerate): Stamped offered and ticked for a Mesh-only board', () => {
  const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
  const BODY = PALETTE.slice(PALETTE.indexOf('<body'), PALETTE.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
  const mount = () => {
    const doc = new DOMParser().parseFromString(BODY, 'text/html');
    document.body.innerHTML = doc.getElementById('exportWizardModal').outerHTML;
  };
  const box = (id) => document.getElementById(id);

  it('Mesh only: Stamped Surface enabled + ticked (Thicken off: no solids)', async () => {
    await meshOnly();
    mount();
    onGenerate(null);
    expect(box('wizStampedSurface').disabled).toBe(false);
    expect(box('wizStampedSurface').checked).toBe(true); // the default file: no solid, so the first surface it can make
    expect(box('wizCleanSurface').checked).toBe(false);
  }, 60000);

  it('terrain only: Stamped greyed, as before', async () => {
    await build();
    mount();
    onGenerate(null);
    expect(box('wizStampedSurface').disabled).toBe(true);
    expect(box('wizStampedSurface').checked).toBe(false);
  }, 60000);

  it('a synthetic result with relief and Thicken: the dialog opens with the stamped solid ticked (All files: all four)', () => {
    P.thickenEnabled = true;
    setLastResult({ heights: Float32Array.from([0, 0.3]), cleanHeights: Float32Array.from([0, 0]), nx: 2, nz: 1, thickenData: { offsetPts: new Float32Array(6) } });
    mount();
    onGenerate(null);
    expect(box('wizStampedSurface').disabled).toBe(false);
    expect(box('wizStampedSolid').checked).toBe(true); // the one default file
    expect(box('wizStampedSurface').checked).toBe(false);
    expect(box('wizStampedSolid').disabled).toBe(false);
    onGenerate(null, { allFiles: true });
    expect(['wizStampedSolid', 'wizCleanSolid', 'wizStampedSurface', 'wizCleanSurface'].map((id) => box(id).checked)).toEqual([true, true, true, true]);
  });
});
