/**
 * F35 item 51 (Fred, a screenshot of the view he wants): the 3D Home button CYCLES through the declared HOME_VIEWS --
 * iso (today's Home, the first press after load) -> face (the board face-on and upright, a slight yaw, filling the
 * view) -> iso ... -- and its tooltip names them. Pure: the declaration + the press sequence + the fit.
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as ORBIT from '../bspline-frame-builder/b-spline-gen/html/core/preview/orbit-controller.js';
import {
  HOME_VIEWS, nextHomeIndex, homeViewRadius, HOME_BUTTON_TITLE, FRUSTUM_SCALE, HOME_BOARD_FIT_MARGIN, OrbitController,
} from '../bspline-frame-builder/b-spline-gen/html/core/preview/orbit-controller.js';

describe('item 51: the Home views', () => {
  it('declares iso (today’s Home) then face', () => {
    expect(HOME_VIEWS.map((v) => v.id)).toEqual(['iso', 'face']);
    expect(HOME_VIEWS[0].euler).toEqual([0.955, 0, Math.PI / 4]);
    const [x, yaw, z] = HOME_VIEWS[1].euler;
    expect([x, z]).toEqual([0, 0]); // camera on +Z, Y up
    expect(yaw * 180 / Math.PI).toBeGreaterThanOrEqual(15);
    expect(yaw * 180 / Math.PI).toBeLessThanOrEqual(20);
  });
  it('each press goes to the next view: the first press = iso, then face, iso, face', () => {
    const seq = [];
    let i;
    for (let k = 0; k < 4; k++) { i = nextHomeIndex(i); seq.push(HOME_VIEWS[i].id); }
    expect(seq).toEqual(['iso', 'face', 'iso', 'face']);
  });
  it('face fills the view: the frustum holds the board with the declared margin, at any aspect', () => {
    const face = HOME_VIEWS[1];
    for (const [W, H, aspect] of [[7, 9, 1.6], [9, 12, 1.0], [12, 9, 0.6]]) {
      const half = homeViewRadius(face, W, H, aspect) * FRUSTUM_SCALE; // the frustum's half-height
      expect(Math.max(H / (2 * half), W / (2 * half * aspect))).toBeCloseTo(1 / HOME_BOARD_FIT_MARGIN, 6);
    }
  });
  it('iso keeps today’s fit exactly', () => {
    const W = 7, H = 9, a = 1.6;
    expect(homeViewRadius(HOME_VIEWS[0], W, H, a)).toBeCloseTo(Math.max(H / 0.8, W / (0.8 * a), Math.sqrt(W * W + H * H) * 1.5) * 1.25, 9);
  });
  it('the button tooltip names the views', () => expect(HOME_BUTTON_TITLE).toBe('Home view: iso / face'));
});

// The ESP panel's whole-sidebar hide (main/esp-panel-hide.js) turns a 390 x 237 phone view into 390 x 791: refit re-frames
// the board in the new box, the view direction kept. A minimal THREE (Vector3.applyQuaternion, Quaternion.setFromEuler
// 'ZXY' -- three.js's formulas), so the orbit controller runs as in the app.
describe('refit: the whole board in a view box that changed size, the angle kept', () => {
  class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { Object.assign(this, { x, y, z, w }); }
    setFromEuler(e) { const [c1, c2, c3] = [e.x, e.y, e.z].map((a) => Math.cos(a / 2)), [s1, s2, s3] = [e.x, e.y, e.z].map((a) => Math.sin(a / 2));
      Object.assign(this, { x: s1 * c2 * c3 - c1 * s2 * s3, y: c1 * s2 * c3 + s1 * c2 * s3, z: c1 * c2 * s3 + s1 * s2 * c3, w: c1 * c2 * c3 - s1 * s2 * s3 }); return this; }
    clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
    copy(q) { Object.assign(this, { x: q.x, y: q.y, z: q.z, w: q.w }); return this; }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
    set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
    clone() { return new Vector3(this.x, this.y, this.z); }
    copy(v) { return this.set(v.x, v.y, v.z); }
    dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
    addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y, a.z + b.z); }
    applyQuaternion(q) { const { x, y, z } = this, tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
      return this.set(x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx); }
  }
  const THREE = { Quaternion, Vector3, Euler: function Euler(x, y, z) { Object.assign(this, { x, y, z }); } };
  const saved = globalThis.THREE;
  afterEach(() => { if (saved === undefined) delete globalThis.THREE; else globalThis.THREE = saved; });
  const orbitIn = (w, h) => {
    globalThis.THREE = THREE;
    const canvas = { clientWidth: w, clientHeight: h, getBoundingClientRect: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }) };
    const o = new OrbitController({ camera: { position: new Vector3(), quaternion: new Quaternion(), updateProjectionMatrix() {} }, canvas, isInSculptMode: () => false });
    return { o, canvas };
  };
  /** Every corner of the W x H x (zMin..zMax) board inside the frustum the orbit's target state makes in a w x h canvas. */
  const fits = (o, [W, H, zMin, zMax], [w, h]) => {
    const q = o._targetOrb.q, t = o._targetOrb.target, half = o._targetOrb.r * FRUSTUM_SCALE;
    const right = new Vector3(1, 0, 0).applyQuaternion(q), up = new Vector3(0, 1, 0).applyQuaternion(q);
    let ok = true;
    for (const x of [-W / 2, W / 2]) for (const y of [-H / 2, H / 2]) for (const z of [zMin, zMax]) {
      const c = new Vector3(x - t.x, y - t.y, z - t.z);
      if (Math.abs(c.dot(right)) > half * (w / h) + 1e-9 || Math.abs(c.dot(up)) > half + 1e-9) ok = false;
    }
    return ok;
  };
  const BOARD = [7, 9, -0.1, 1.6];

  it('the phone view made tall (390 x 237 -> 390 x 791): the stock fit cuts the board off; refit holds it all, the angle unchanged', () => {
    const { o, canvas } = orbitIn(390, 237);
    o.setTargetZ(0.75);
    o.fitToStock(7, 9, 0.75, true);
    expect(fits(o, BOARD, [390, 237])).toBe(true);
    const q0 = o._targetOrb.q.clone();
    canvas.clientHeight = 791;
    o.fitToStock(7, 9, 0.75, false);
    expect(fits(o, BOARD, [390, 791])).toBe(false); // the build's own fit is made for a wide view
    o.refit(7, 9, BOARD[2], BOARD[3]);
    expect(fits(o, BOARD, [390, 791])).toBe(true);
    expect([o._targetOrb.q.x, o._targetOrb.q.y, o._targetOrb.q.z, o._targetOrb.q.w]).toEqual([q0.x, q0.y, q0.z, q0.w]);
    expect(o._targetOrb.target.z).toBe(0.75);
  });

  it('a wide view where the stock fit already holds the board: refit = the stock fit (the view back exactly as built)', () => {
    for (const [w, h] of [[1010, 764], [1280, 764], [598, 349], [390, 237]]) {
      const { o } = orbitIn(w, h);
      o.fitToStock(7, 9, 0.75, true);
      const built = o._targetOrb.r;
      o.refit(7, 9, BOARD[2], BOARD[3]);
      expect(o._targetOrb.r, `${w}x${h}`).toBe(built);
      expect(ORBIT.stockFitRadius(7, 9, w / h)).toBe(built);
    }
  });
});
