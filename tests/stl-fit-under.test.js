/**
 * Fit to carve depth measures what the Mesh really stamps ON (Fred 2026-12-27: after Fit the card still said "rises 2.14 in"). The
 * fit read the bare terrain (lastResult.cleanHeights); a Mesh that follows other relief -- an earlier Mesh, bricks, art -- stacks on
 * it, so the final surface passed the stock after the fit. Real passes, the real rebuild, a terrain with another Mesh under it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P, DEFAULT, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { getStlStockReport, stlStockMessage } from '../bspline-frame-builder/b-spline-gen/html/core/stl/stock.js';
import { renderStlPanel, bindStlPanel, addStlFromSoup, fitStlToCarveDepth, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';

const tri = (a, b, c) => [...a, ...b, ...c];
const pyramid = (r = 5, h = 4) => {
  const A = [-r, -r, 0], B = [r, -r, 0], C = [r, r, 0], D = [-r, r, 0], T = [0, 0, h];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat());
};
const keys = ['widthIn', 'heightIn', 'spacing', 'carveZ', 'stlLayers', 'stlFitOnInsert', 'noiseType', 'textureStrength', 'frame', 'surfaceHeightIn'];
const saved = {};
const build = async () => { window.svgEditor = { _layers: [] }; _forgetHeights(); await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {}); };
beforeEach(() => {
  for (const k of keys) saved[k] = P[k];
  Object.assign(P, { widthIn: 5, heightIn: 5, spacing: 0.1, carveZ: 1.5, stlLayers: [], stlFitOnInsert: false, frame: null });
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests(); _resetStlCachesForTests();
  renderStlPanel(document.getElementById('stlLayerBody')); bindStlPanel({ onChange: () => {}, refreshGhosts: () => {} });
});
afterEach(() => { for (const k of keys) P[k] = saved[k]; _forgetHeights(); window.svgEditor = null; });
const setBlend = async (id, v) => { const { setStlField } = await import('../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js'); setStlField('blend', v, id); };

describe('Fit to carve depth on a Mesh that stacks on an earlier Mesh', () => {
  it('after the fit the final heights are inside the stock and the warning line is gone (before: still over)', async () => {
    addStlFromSoup(pyramid(), 'under');           // the relief underneath, same spot
    await build();
    const first = P.stlLayers[0];
    expect(fitStlToCarveDepth(first.id)).toBe(true); // fits on the bare terrain: nothing else is under it
    await build();
    const top = P.stlLayers[0];
    expect(Math.max(...lastResult.heights)).toBeLessThanOrEqual(P.carveZ + 1e-4);
    addStlFromSoup(pyramid(4, 3), 'over');         // follows the first: stacks on its relief (Max: a new Mesh is on Cover since 2026-12-27)
    await setBlend(P.stlLayers[1].id, 'max');
    await build();
    const over = P.stlLayers[1];
    expect(getStlStockReport()[over.id].count).toBeGreaterThan(0); // as inserted it passes the top (the owner's complaint)
    expect(fitStlToCarveDepth(over.id)).toBe(true);
    await build();
    expect(getStlStockReport()[over.id].count).toBe(0);
    expect(Math.max(...lastResult.heights)).toBeLessThanOrEqual(P.carveZ + 1e-4);
    expect(P.stlLayers[0]).toBe(top);              // the Mesh under is not rescaled
  }, 60000);

  it('a Mesh sitting on terrain already past the top is not blamed: the warning says the surface under it was already over', async () => {
    P.surfaceHeightIn = 0; // (terrain stays what it is; the over-top relief below is the first Mesh at a big Depth)
    addStlFromSoup(pyramid(), 'under');
    await build();
    const { setStlField } = await import('../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js');
    setStlField('zScale', 4, P.stlLayers[0].id);   // an earlier Mesh that itself passes the stock top
    await build();
    addStlFromSoup(pyramid(4, 3), 'over');
    await setBlend(P.stlLayers[1].id, 'max');      // stacks on the first (a new Mesh is on Cover)
    await build();
    const e = getStlStockReport()[P.stlLayers[1].id];
    expect(e.fromBelow).toBeGreaterThan(0);
    expect(stlStockMessage(e)).toMatch(/already past the stock under it/);
  }, 60000);

  it('a Cover Mesh over an earlier Mesh: the surface its Fit measures is the terrain where it covers, not the Mesh under it', async () => {
    const { getStlUnder } = await import('../bspline-frame-builder/b-spline-gen/html/core/stl/stock.js');
    const { setStlEnabled } = await import('../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js');
    addStlFromSoup(pyramid(), 'under');
    addStlFromSoup(pyramid(4, 3), 'over');
    const over = P.stlLayers[1].id;
    expect(P.stlLayers[1].blend).toBe('cover');      // a new Mesh's blend (core/stl/layer.js STL_NEW_FIELDS)
    await build();
    const c = Math.floor(lastResult.nz / 2) * lastResult.nx + Math.floor(lastResult.nx / 2); // both Meshes' peak
    const coverUnder = getStlUnder(over)[c];
    setStlEnabled(P.stlLayers[0].id, false);          // the same board without the first Mesh
    await build();
    const bare = getStlUnder(over)[c];
    setStlEnabled(P.stlLayers[0].id, true);
    await setBlend(over, 'max');                      // Max stacks on the first Mesh: its surface has it
    await build();
    const maxUnder = getStlUnder(over)[c];
    expect(maxUnder - bare).toBeGreaterThan(0.3);
    expect(coverUnder).toBeCloseTo(bare, 4);
  }, 60000);
});
