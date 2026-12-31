/**
 * BRICKS SPEED (2026-12-28; review): a brick colour pick rewrites P.brickSettings and P.editorSvg but no mask
 * (core/engine/rebuild.js BUILD_VIA_MASKS_KEYS), so the rebuild after it is SKIPPED: the 3D keeps what it shows and only
 * the drape texture is new (main/app-init.js refreshDrape -> TerrainPreview.setDrapeTexture). Pinned here: what the screen
 * shows after that skipped rebuild = what a fresh full rebuild of the same state shows -- the heights (byte for byte), the
 * mesh the preview built (the REAL TerrainPreview.update on a mock `this`, three.js stubbed: no WebGL here), and the
 * texture the frame's rim overlay and its Colour-edges walls show (the walls: the frame made again; the rim: its overlay).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { PREVIEW_PLOT_METHODS } from './helpers/preview-this.js';

/** three.js stand-in (tests/heights-inert-keys.test.js's): every class records its constructor args; geometries keep attributes + index. */
const THREE = new Proxy({}, {
  get(t, name) {
    if (!(name in t)) t[name] = class {
      constructor(...args) { this.type = name; this.args = args; this.attributes = {}; this.index = null; this.children = []; this.userData = {}; this.position = { set() {}, copy() {} };
        if (name === 'BufferAttribute') [this.array, this.itemSize] = args;
        else if (args.length && args[0] && args[0].attributes) [this.geometry, this.material] = args; } // Mesh / Line
      setAttribute(k, a) { this.attributes[k] = a; return this; } setIndex(i) { this.index = i; return this; }
      setFromPoints(p) { this.points = p; return this; } add(o) { this.children.push(o); return this; }
      computeVertexNormals() { this.normalsFrom = 'position+index'; } computeBoundingBox() {} computeBoundingSphere() {} dispose() {}
      clone() { const c = new t[name](...this.args); Object.assign(c, this); return c; }
    };
    return t[name];
  },
});
/** A preview whose update / setDrapeTexture / refreshFrame / rim overlay are the REAL ones. Its _applyFrame stands in for
 *  the frame's drape-reading parts: the walls record the drape they were coloured from (Colour edges on), the rim gets
 *  its drape overlay as the real _applyFrame makes it (_drapeOverlayMaterial on the rim's geometry). */
const RIM_GEOMETRY = { attributes: {}, name: 'rim geometry' };
function mockPreview(drape, colourEdges) {
  const scene = [];
  return {
    ...PREVIEW_PLOT_METHODS,
    _THREE: THREE, _dispose() {}, _groundGrid: { update() {}, setZExtent() {} }, _syncZScale() {}, _sculpt: { getConfig: () => null, reapplySelection() {} },
    _scene: { add: (o) => { if (o.geometry !== RIM_GEOMETRY) scene.push(o); }, remove() {} }, _orbit: { setTargetZ() {}, fitToStock() {} }, _resize() {}, _leaders: { setData() {} },
    _applyFrame() {
      this.frameGrid = this._lastGrid; this.frameBuilds = (this.frameBuilds || 0) + 1;
      const rim = { name: 'frame-panel-rim', geometry: RIM_GEOMETRY, material: { side: 0, shininess: 30, flatShading: false } };
      // the walls: a stand-in this test's frame module did not build, so a new drape makes the frame again (the in-place
      // recolour of real walls = building them again: tests/frame-wall-edge-colour.test.js)
      const walls = this._colourEdges ? [{ name: 'frame-panel-wall', geometry: { attributes: { color: { array: [] } } } }] : [];
      this._frameMeshes = [rim, ...walls]; this._frameRimMesh = rim;
      this.wallsDrape = this._colourEdges && this._drapeTexture ? this._drapeTexture : null;
      this._frameRimDrapeMesh = this._drapeTexture ? new THREE.Mesh(rim.geometry, this._drapeOverlayMaterial(rim.material)) : null;
    },
    _visibleWorstPts() { return this._worstPts; }, _rebuildDrapeMesh() {},
    _curvesVisible: false, _lastW: 0, _lastH: 0, _solidMeshes: [], _frameMeshes: [], scene, updates: 0, _drapeTexture: drape, _colourEdges: colourEdges,
    update(...args) { this.updates++; this.args = args; return TerrainPreview.prototype.update.apply(this, args); },
    setDrapeTexture(t) { return TerrainPreview.prototype.setDrapeTexture.call(this, t); },
    refreshFrame() { return TerrainPreview.prototype.refreshFrame.call(this); },
    _drapeOverlayMaterial(m) { return TerrainPreview.prototype._drapeOverlayMaterial.call(this, m); },
    _rebuildFrameRimDrape() { return TerrainPreview.prototype._rebuildFrameRimDrape.call(this); },
  };
}
/** The drape the rim's overlay shows (the stub material keeps its constructor options). */
const rimDrapeOf = (p) => (p._frameRimDrapeMesh ? p._frameRimDrapeMesh.material.args[0].map : null);
/** One digest of everything the preview was handed and built (typed arrays by their bytes). */
function digestOf(preview) {
  const h = createHash('sha1'), seen = new Set();
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) { h.update(`${v.constructor.name}:`); h.update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)); return; }
    if (typeof v === 'function') return;
    if (v && typeof v === 'object') {
      if (seen.has(v)) { h.update('@'); return; } seen.add(v);
      for (const k of Object.keys(v).sort()) { if (k === '_THREE' || k === 'scene' && v !== preview) continue; h.update(k); walk(v[k]); }
      return;
    }
    h.update(JSON.stringify(v ?? null));
  };
  walk({ args: preview.args, scene: preview.scene, frameGrid: preview.frameGrid, mesh: preview._mesh, curves: preview._curves });
  return h.digest('hex');
}
const texture = (name) => ({ name, image: null, disposed: false, dispose() { this.disposed = true; } });
const noop = () => {};
const saved = {};
const setP = (k, v) => { if (!(k in saved)) saved[k] = P[k]; P[k] = v; };
afterEach(() => { for (const [k, v] of Object.entries(saved)) P[k] = v; for (const k of Object.keys(saved)) delete saved[k]; _forgetHeights(); delete window.svgEditor; });

const BOARD = { widthIn: 5, heightIn: 6, spacing: 0.1, smoothIntensity: 0.6, smoothRadius: 0.8, noiseType: 'eroded', thickenEnabled: true, terrainFit: 'legacy' };
/** A Wall layer's brick mask: a raised block of bricks over the middle of the board. */
function brickMask(nx, nz) {
  const body = new Float32Array(nx * nz), isStamped = new Uint8Array(nx * nz);
  for (let j = Math.floor(nz * 0.3); j < Math.floor(nz * 0.7); j++) {
    for (let i = Math.floor(nx * 0.25); i < Math.floor(nx * 0.75); i++) { body[j * nx + i] = (i + j) % 7 === 0 ? 0.4 : 1; isStamped[j * nx + i] = 1; }
  }
  return { body, fillet: new Float32Array(nx * nz), isStamped, metrics: null, nx, nz };
}

describe('a brick colour pick: the skipped rebuild shows what a fresh rebuild shows', () => {
  it.each([['Colour edges off', false], ['Colour edges on', true]])('%s: the same heights, the same preview mesh, and the frame rim / walls made from the NEW drape', async (_, edges) => {
    for (const [k, v] of Object.entries(BOARD)) setP(k, v);
    const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
    const layer = { id: 'w', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.25, _brickMask: brickMask(nx, nz), _brickDepth: 0.2 };
    window.svgEditor = { _layers: [layer] };
    _forgetHeights();
    const oldDrape = texture('red bricks'), newDrape = texture('charcoal bricks');
    const shown = mockPreview(oldDrape, edges);
    await rebuild(shown, noop, noop);
    expect(shown.updates).toBe(1);
    expect(rimDrapeOf(shown)).toBe(oldDrape);
    expect(shown.wallsDrape).toBe(edges ? oldDrape : null);

    // the colour pick: the settings and the drawing's fills change, every mask is the same object; the drape is drawn again
    setP('brickSettings', { ...P.brickSettings, brickColor: 'charcoal', groutColor: '#222222' });
    setP('editorSvg', `${P.editorSvg || ''}<!-- fills: charcoal -->`);
    shown.setDrapeTexture(newDrape);
    await rebuild(shown, noop, noop);
    expect(shown.updates, 'the rebuild after a colour pick is skipped').toBe(1);
    const skippedHeights = lastResult.heights.slice();

    _forgetHeights();
    const fresh = mockPreview(newDrape, edges); // a new preview: the digest differs, this build runs whole
    await rebuild(fresh, noop, noop);
    expect(fresh.updates).toBe(1);
    expect(Buffer.from(lastResult.heights.buffer).equals(Buffer.from(skippedHeights.buffer)), 'the heights').toBe(true);
    expect(digestOf(shown), 'the preview mesh').toBe(digestOf(fresh));
    expect(rimDrapeOf(shown), 'the rim overlay of the skipped rebuild shows the new drape').toBe(newDrape);
    expect(rimDrapeOf(fresh)).toBe(newDrape);
    expect(shown.wallsDrape, 'the Colour-edges walls follow the new drape').toBe(fresh.wallsDrape);
    expect(shown.frameBuilds, 'the whole frame is made again only for walls that cannot be recoloured in place').toBe(edges ? 2 : 1);
    expect(oldDrape.disposed).toBe(true);

    // and the bricks are really in these heights (the case is not a bare board)
    layer.carve = false;
    _forgetHeights();
    await rebuild(mockPreview(newDrape, edges), noop, noop);
    expect(Buffer.from(lastResult.heights.buffer).equals(Buffer.from(skippedHeights.buffer))).toBe(false);
  }, 60000);
});
