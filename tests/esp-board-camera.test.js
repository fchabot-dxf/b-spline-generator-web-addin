/**
 * The ESP board's own camera (owner 2026-12-21, core/preview/board-camera.js): the piece STANDING (face-on, its long side
 * up the portrait picture, a slight 3/4 turn), framed to fill the board's picture; free trackball turns and zooms in
 * declared steps. And the preview's side: its loop draws nothing on screen while the view is out of the layout, but its
 * hook still hears the change (the board renders its own picture).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  BOARD_STANDING, BOARD_FIT_MARGIN, BOARD_TURN_STEP_DEG, BOARD_ZOOM_STEP, standingPose, poseAxes, boardRoll, boardFrame,
  createTurnSteps, turnPoseSteps, createZoomSteps, zoomPoseSteps,
} from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-camera.js';
import { HOME_VIEWS } from '../bspline-frame-builder/b-spline-gen/html/core/preview/orbit-controller.js';

const DEG = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const corners = ({ min, max }) => [...Array(8)].map((_, i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
/** Each corner's place in the picture, 0..1 (x right, y down), through a boardFrame. */
const inPicture = (f, p) => {
  const c = p.map((v, k) => v - f.target[k]);
  return [(dot(c, f.right) - f.left) / (f.rightEdge - f.left), (f.top - dot(c, f.up)) / (f.top - f.bottom)];
};

describe('the standing view', () => {
  it('declared: the app\'s face Home yaw (17 deg) and a 12 deg look from above', () => {
    expect(BOARD_STANDING).toEqual({ yaw: 17, pitch: 12 });
    expect(BOARD_STANDING.yaw).toBeCloseTo(HOME_VIEWS.find((v) => v.id === 'face').euler[1] / DEG, 9);
  });

  it('a portrait board in a portrait picture: face-on from the relief\'s side (+Z), its Y up the picture, the right side and the top edge showing', () => {
    const box = { min: [-4.5, -6, -0.5], max: [4.5, 6, 0.75] }; // a 9 x 12 board
    const f = boardFrame(box, standingPose(), [232, 242]);
    expect(f.up[1]).toBeGreaterThan(0.95);   // the board's long side (Y) is up
    expect(f.right[0]).toBeGreaterThan(0.95);
    expect(f.back[2]).toBeGreaterThan(0.9);  // the camera on the relief's side
    expect(f.back[0]).toBeCloseTo(Math.sin(17 * DEG) * Math.cos(12 * DEG), 9); // moved right: the right side shows
    expect(f.back[1]).toBeCloseTo(Math.sin(12 * DEG), 9);                     // and up: the top edge shows
  });

  it('a board wider than tall stands up in a portrait picture (turned a quarter); a square picture or a portrait board: not turned', () => {
    expect(boardRoll([12, 9], [232, 242])).toBe(true);
    expect(boardRoll([9, 12], [232, 242])).toBe(false);
    expect(boardRoll([12, 9], [320, 240])).toBe(false);
    const f = boardFrame({ min: [-6, -4.5, 0], max: [6, 4.5, 1] }, standingPose(), [232, 242]);
    expect(Math.abs(f.up[0])).toBeGreaterThan(0.95); // the long X side up the picture
  });

  it('fills the picture: every corner inside, the tighter side touching at the declared margin', () => {
    for (const [box, size] of [
      [{ min: [-4.5, -6, -0.5], max: [4.5, 6, 0.75] }, [232, 242]],
      [{ min: [-6, -4.5, 0], max: [6, 4.5, 1.5] }, [232, 242]],
      [{ min: [-3, -10, 0], max: [3, 10, 0.4] }, [240, 320]],
    ]) {
      const f = boardFrame(box, standingPose(), size);
      const pts = corners(box).map((p) => inPicture(f, p));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      for (const v of [...xs, ...ys]) { expect(v).toBeGreaterThan(-1e-9); expect(v).toBeLessThan(1 + 1e-9); }
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      expect(span).toBeCloseTo(1 / BOARD_FIT_MARGIN, 9);
      // centred
      expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(0.5, 9);
      expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(0.5, 9);
      // the whole depth between near and far
      for (const p of corners(box)) {
        const d = dot(p.map((v, k) => f.position[k] - v), f.back);
        expect(d).toBeGreaterThan(f.near); expect(d).toBeLessThan(f.far);
      }
    }
  });
});

describe('turns and zooms in steps (owner: "steps of rotation ... like 10 deg"; "zoom too")', () => {
  it('a drag sums its moves and crosses whole 10-degree steps on each axis: half a picture = 9, back again = -9; a slow finger counts too', () => {
    expect(BOARD_TURN_STEP_DEG).toBe(10);
    const t = createTurnSteps();
    let sx = 0;
    for (let i = 0; i < 100; i++) sx += t.by(0.005, 0)[0];
    expect(sx).toBe(9);
    for (let i = 0; i < 100; i++) sx += t.by(-0.005, 0)[0];
    expect(sx).toBe(0);
    expect(createTurnSteps().by(0.05, 0.06)).toEqual([0, 1]); // 9 deg across, 10.8 down
  });

  it('a whole vertical turn (36 steps about the camera\'s own right axis) comes back to the start, through the poles without a flip', () => {
    let p = standingPose();
    const start = poseAxes(p);
    let prev = start.back;
    for (let i = 0; i < 36; i++) {
      p = turnPoseSteps(p, 0, -1);
      const a = poseAxes(p);
      expect(Math.acos(Math.min(1, dot(a.back, prev))) / DEG).toBeCloseTo(10, 6); // each step exactly one step
      expect(dot(a.right, start.right)).toBeCloseTo(1, 9); // turning about its own right axis: right never flips
      prev = a.back;
    }
    const end = poseAxes(p);
    for (const k of ['right', 'up', 'back']) end[k].forEach((v, i) => expect(v).toBeCloseTo(start[k][i], 9));
  });

  it('zoom: whole 10 % steps; a pinch multiplies its scales', () => {
    expect(BOARD_ZOOM_STEP).toBe(1.1);
    expect(zoomPoseSteps(standingPose(), 2).zoom).toBeCloseTo(1.21, 12);
    expect(zoomPoseSteps(standingPose(), -1).zoom).toBeCloseTo(1 / 1.1, 12);
    const z = createZoomSteps();
    expect([z.by(1.05), z.by(1.05), z.by(1.1), z.by(1 / 1.1 ** 3)]).toEqual([0, 1, 1, -2]); // the product 0.911: under one step out, toward zero
    // zoomed twice, the frame is 1.21 times tighter round the same centre
    const box = { min: [-4.5, -6, 0], max: [4.5, 6, 1] };
    const a = boardFrame(box, standingPose(), [232, 242]), b = boardFrame(box, zoomPoseSteps(standingPose(), 2), [232, 242]);
    expect((a.top - a.bottom) / (b.top - b.bottom)).toBeCloseTo(1.21, 9);
  });
});

describe('the preview\'s loop while the view is out of the layout', () => {
  afterEach(() => vi.unstubAllGlobals());
  const fakePreview = (clientWidth) => ({
    _orbit: { step: () => false }, _stlGizmo: null, _needsRender: true, _viewCube: null, _worstPts: [], _mesh: null,
    _canvas: { clientWidth, classList: { add() {} } }, _renderer: { render: vi.fn() }, _afterRender: vi.fn(),
    _sculpt: { updateValueBoxPos() {} }, _syncZScale: vi.fn(), _scene: {}, _camera: {},
  });
  it('the canvas hidden (no width): nothing drawn on screen, the hook still hears the change; shown: drawn, then the hook', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const { TerrainPreview } = await import('../bspline-frame-builder/b-spline-gen/html/core/preview/index.js');
    const hidden = fakePreview(0);
    TerrainPreview.prototype._startLoop.call(hidden);
    expect(hidden._renderer.render).not.toHaveBeenCalled();
    expect(hidden._afterRender).toHaveBeenCalledTimes(1);
    const shown = fakePreview(390);
    TerrainPreview.prototype._startLoop.call(shown);
    expect(shown._renderer.render).toHaveBeenCalledTimes(1);
    expect(shown._afterRender).toHaveBeenCalledTimes(1);
  });
});
