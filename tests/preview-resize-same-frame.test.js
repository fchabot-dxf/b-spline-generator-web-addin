/**
 * Fred 2026-12-23 (phone, live site): dragging the divider between the 3D view and the panel turned the 3D view BLACK for
 * the whole drag. MEASURED (headless Chrome, a real CDP touch drag on #resizer, screencast frames): 39 of 84 composited
 * frames showed a black canvas box. Cause: core/preview/index.js _resize() resized the drawing buffer (renderer.setSize --
 * a canvas width/height write, which CLEARS the buffer) in its OWN requestAnimationFrame callback, queued after the render
 * loop's callback for that frame -- so the frame drew first, then cleared, and the browser showed the cleared buffer.
 *
 * The REAL TerrainPreview._startLoop / _resize run on a stand-in `this` (three.js-free); requestAnimationFrame callbacks
 * run per frame in registration order, as a browser does; the stand-in renderer models the drawing buffer (setSize clears
 * it, render draws it). At the END of each frame -- what the browser composites -- the buffer must hold a drawn picture.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';

function browserFrames() {
  let queue = new Map(); let nextId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb) => { const id = nextId++; queue.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id) => { queue.delete(id); });
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  return { frame(ts) { const run = queue; queue = new Map(); for (const cb of run.values()) cb(ts); } };
}

function standIn(box) {
  const buffer = { state: 'blank', w: 0, h: 0, pr: 1, clears: 0, draws: 0 };
  const renderer = {
    setPixelRatio(pr) { buffer.pr = pr; this.setSize(buffer.w, buffer.h, false); }, // three.js: setPixelRatio -> setSize
    setSize(w, h) { buffer.w = w; buffer.h = h; buffer.state = 'blank'; buffer.clears++; }, // a canvas width write clears it
    getPixelRatio: () => buffer.pr,
    getSize: (v) => v.set(buffer.w, buffer.h), // three.js r128: target.set(width, height)
    render() { buffer.state = 'drawn'; buffer.draws++; },
  };
  const canvas = { get clientWidth() { return box.w; }, get clientHeight() { return box.h; }, getBoundingClientRect: () => ({ width: box.w, height: box.h }), classList: { add() {} } };
  const p = Object.create(TerrainPreview.prototype);
  Object.assign(p, {
    _THREE: { Vector2: class { set(x, y) { this.x = x; this.y = y; return this; } } }, _canvas: canvas, _renderer: renderer, _scene: {}, _camera: {}, _needsRender: true, _mesh: null, _worstPts: [],
    _orbit: { step: () => false, updateFrustum() {} }, _viewCube: null, _stlGizmo: null, _leaders: { update() {} },
    _sculpt: { updateValueBoxPos() {} }, _syncZScale() {},
  });
  return { p, buffer };
}

afterEach(() => vi.unstubAllGlobals());

describe('the 3D view keeps its picture while its box is resized (the phone divider drag)', () => {
  it('every frame of a drag ends with a drawn buffer, at the new size', () => {
    const f = browserFrames();
    const box = { w: 390, h: 237 };
    const { p, buffer } = standIn(box);
    p._resize(); // the constructor's first sizing
    p._startLoop();
    f.frame(16);
    expect(buffer.state).toBe('drawn');
    // the drag: each pointermove grows the preview row and sends a resize (main/mobile-resizer.js onApply) -> _resize()
    for (let k = 1; k <= 12; k++) {
      box.h = 237 + 6 * k;
      p._resize();
      f.frame(16 + 16 * k);
      expect({ frame: k, state: buffer.state, h: buffer.h }).toEqual({ frame: k, state: 'drawn', h: box.h });
    }
  });

  it('a resize to the size the buffer already has neither clears nor redraws it twice', () => {
    const f = browserFrames();
    const box = { w: 1010, h: 747 };
    const { p, buffer } = standIn(box);
    p._resize();
    p._startLoop();
    f.frame(16);
    const { clears, draws } = buffer;
    p._resize(); // the ResizeObserver and the window resize both ask, the box did not change
    p._resize();
    f.frame(32);
    expect(buffer.clears).toBe(clears);
    expect(buffer.draws).toBe(draws + 1);
    expect(buffer.state).toBe('drawn');
  });
});
