/**
 * The PLOT features (Draw on relief, Fred 2026-12-30): P.plotLayers. AGENTS.md rule 3 -- a saved board must lay, carve and look
 * exactly as before: a board saved before the feature has no `plotLayers` key, so it loads with NO Plot (DEFAULT [], never the
 * session's Plots), and its heights are byte-identical; a Plot is never carved (the same board with Plots on it builds the same
 * heights).
 *
 * Real shapes: 'claude 14', one of Fred's cloud boards (tests/fixtures/photo-removed-boards.json, its P as saved), built by
 * the real rebuild; the digest is tests/photo-removed-pin.test.js's pin for that board (FNV-1a over the heights' and the
 * back's bytes), MEASURED there on main. The load is the real applySnapshot (its heavy siblings mocked as
 * tests/clip-stock-top-undo.test.js does) for the drawing, and photo-removed-pin's own load for the build.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', async (importOriginal) => ({
  ...(await importOriginal()),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { P, DEFAULT, NEW_BOARD_ONLY_KEYS, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { newPlotFeature, withDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';

const BOARDS = JSON.parse(readFileSync('tests/fixtures/photo-removed-boards.json', 'utf8'));
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const PIN = { heights: '2aa7192e', back: '47227794' }; // tests/photo-removed-pin.test.js MAIN['claude 14']
const SVG = '<svg width="100mm" height="100mm"><g data-pen-name="Blue" stroke="#00f" stroke-width="0.5" fill="none"><polyline points="10,10 90,90"/></g></svg>';

const plotOf = (name, extra = {}) => ({ ...withDrawing(newPlotFeature([]), parsePlotSvg(SVG), name), ...extra });

const saved = { ...P };
afterEach(() => {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, saved);
  window.svgEditor = null;
  _forgetHeights();
});

function load(name) {
  const snapP = clone(BOARDS[name].P);
  for (const k of Object.keys(DEFAULT)) {
    if (k in snapP) continue;
    if (NEW_BOARD_ONLY_KEYS.includes(k)) { delete P[k]; continue; }
    P[k] = clone(DEFAULT[k]);
  }
  Object.assign(P, snapP);
  runMigrations(P);
}
async function build() {
  window.svgEditor = { _layers: [] };
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return { heights: fnv(lastResult.heights), back: fnv(lastResult.thickenData.offsetPts) };
}

describe('P.plotLayers on a saved board', () => {
  it('a board saved before the feature has no Plot: DEFAULT is []', () => {
    expect('plotLayers' in BOARDS['claude 14'].P).toBe(false);
    expect(DEFAULT.plotLayers).toEqual([]);
    expect('plot' in DEFAULT).toBe(false); // the single-drawing key of the paused WIP is gone
  });

  it("its heights and back are byte-identical to main's", async () => {
    load('claude 14');
    expect(P.plotLayers).toEqual([]);
    expect(await build()).toEqual(PIN);
  }, 60000);

  it('Plots on it are never carved: the same heights with two Plots placed and turned', async () => {
    load('claude 14');
    P.plotLayers = [plotOf('a.svg', { at: [0.5, -1], turn: 40 }), plotOf('b.svg', { id: 'p2', name: 'Plot 2', at: [-1, 2], turn: -15 })];
    expect(await build()).toEqual(PIN);
  }, 60000);

  // last: a real load leaves the app's rebuild flags behind it (AppState), so it runs after the builds
  it("loading it (the real applySnapshot) drops the session's Plots -- the old board never gains one", async () => {
    P.plotLayers = [plotOf('session.svg')];
    await applySnapshot({ P: clone(BOARDS['claude 14'].P) }, null, { source: 'load' });
    expect(P.plotLayers).toEqual([]);
  }, 60000);

  it('a saved board WITH a Plot keeps its placement exactly on load (no fit on load)', async () => {
    const saved = plotOf('a.svg', { at: [0.7, -0.3], turn: 25, scale: 2.5 });
    const snapP = { ...clone(BOARDS['claude 14'].P), plotLayers: [clone(saved)] };
    await applySnapshot({ P: snapP }, null, { source: 'load' });
    expect(P.plotLayers).toEqual([saved]);
  }, 60000);
});
