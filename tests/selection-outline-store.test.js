/**
 * THE SELECTION OUTLINE's own footprint copy (owner 2026-12-27; core/stamp/footprint-store.js): the mask pass
 * (main/stamp-mask-manager.js updateStampMasks, the one place the masks are made) notes each layer's fresh covered points;
 * the editor's open / close replacing its layer records (their _mask gone) leaves the copy, so the 3D outline never remasks
 * just to draw; a layer that carves nothing now (its eye off) is dropped. The real updateStampMasks over a DOM sketch, the
 * rasterizer stubbed with a known footprint (as tests/bricks-any-layer.test.js does).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/stamp.js', () => ({
  rasterizeSvg: vi.fn(async (svg, nx, nz) => {
    const isStamped = new Uint8Array(nx * nz);
    isStamped[nx + 1] = 1; isStamped[nx + 2] = 1; // a known footprint: row 1, columns 1-2
    return { body: Float32Array.from(isStamped), fillet: new Float32Array(nx * nz), isStamped, metrics: null };
  }),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { updateStampMasks } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { layerFootprint, onFootprintsChanged, _resetFootprintStoreForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/footprint-store.js';

/** An SVG.js-shaped sketch over a real DOM node, one rect of art on each of layers '0' and '5'. */
function fakeEditor() {
  const node = document.createElement('div');
  const wrap = (el) => ({ node: el, type: el.tagName.toLowerCase(), attr: (k) => el.getAttribute(k), hasClass: (c) => el.classList.contains(c), addClass() {}, removeClass() {} });
  for (const id of ['0', '5']) {
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of Object.entries({ x: 1, y: 1, width: 1, height: 1, 'data-layer': id })) r.setAttribute(k, String(v));
    node.appendChild(r);
  }
  return {
    _draw: {}, _mW: 4, _mH: 4, _activeLayer: '0',
    _layers: [{ id: '0', name: 'Layer 1', visible: true, depth: 0.25, profile: 'vbit' }, { id: '5', name: 'Layer 2', visible: false, depth: 0.1 }],
    _sketchLayer: { node, children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; } },
  };
}
afterEach(() => { window.svgEditor = null; _resetFootprintStoreForTests(); });

describe('the mask pass keeps the outline\'s own footprint copy', () => {
  it('a carved layer\'s covered points are noted; a hidden one has none; the records replaced (an editor round trip) keep the copy', async () => {
    const ed = fakeEditor();
    window.svgEditor = ed;
    P.stampLayers = [];
    const heard = vi.fn();
    onFootprintsChanged(heard);
    await updateStampMasks(4, 4);
    const [fp] = layerFootprint('0', 4, 4);
    expect(fp).toBe(ed._layers[0]._mask.isStamped); // the mask's own array, no copy of the bytes
    expect([...fp].map((v, k) => (v ? k : -1)).filter((k) => k >= 0)).toEqual([5, 6]);
    expect(layerFootprint('5', 4, 4)).toEqual([]); // hidden: carves nothing
    expect(layerFootprint('0', 8, 8)).toEqual([]); // another grid: not this one
    expect(heard).toHaveBeenCalled();
    // the editor's close / open: fresh records, no _mask -- the outline still has the footprint
    ed._layers = ed._layers.map(({ _mask, _brickMask, ...rest }) => ({ ...rest }));
    expect(ed._layers[0]._mask).toBeUndefined();
    expect(layerFootprint('0', 4, 4)).toHaveLength(1);
  });
  it('a layer whose eye goes off is dropped at the next pass; a removed layer too', async () => {
    const ed = fakeEditor();
    window.svgEditor = ed;
    P.stampLayers = [];
    await updateStampMasks(4, 4);
    expect(layerFootprint('0', 4, 4)).toHaveLength(1);
    ed._layers[0].visible = false;
    await updateStampMasks(4, 4);
    expect(layerFootprint('0', 4, 4)).toEqual([]);
    ed._layers[0].visible = true;
    await updateStampMasks(4, 4);
    expect(layerFootprint('0', 4, 4)).toHaveLength(1);
    ed._layers = [ed._layers[1]];
    await updateStampMasks(4, 4);
    expect(layerFootprint('0', 4, 4)).toEqual([]);
  });
});
