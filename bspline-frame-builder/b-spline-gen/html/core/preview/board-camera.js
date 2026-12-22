/**
 * core/preview/board-camera.js -- the ESP board's OWN camera (owner 2026-12-21): the 3D preview rendered FOR the board
 * (TerrainPreview.renderForBoard), separate from the on-screen view, whose camera (orbit-controller.js) it never reads or
 * moves. Pure math (no THREE): the pose, the turns and zooms the board's finger / buttons make, and the frame that fills
 * the board's picture.
 *
 * The scene is Z-up with the board in the XY plane, its relief toward +Z (orbit-controller.js HOME_VIEWS 'face'). The
 * STANDING view sees the piece face-on as if hung upright on a wall: the camera on the relief's side, the board's LONG axis
 * vertical on the board's portrait picture (boardRoll: a board wider than tall is turned a quarter so it stands), with a
 * slight 3/4 turn so the relief reads (BOARD_STANDING: the app's own face Home view's yaw, 17 deg, so the right side shows,
 * and a pitch from a little above, so the top edges show).
 *
 * The pose is a TRACKBALL rotation (owner: "turn in all directions"): a quaternion q [x, y, z, w] in the board frame
 * (right, up, back = the standing camera's axes before the 3/4 turn), turned by each drag about the camera's OWN up axis
 * (a horizontal drag) and right axis (a vertical drag) -- any diagonal both, no clamp anywhere: over the top, under the
 * piece, round to its back and on round to the start, never flipping or locking at a pole. `zoom` multiplies the fill
 * (1 = the piece fills the picture). The pose lives for the board session only (main/esp-panel.js), never in a saved file.
 */

const DEG = Math.PI / 180;
/** DECLARED: the standing view (the start / reset pose): degrees. */
export const BOARD_STANDING = Object.freeze({ yaw: 17, pitch: 12 });
/** A drag across the whole picture turns the piece this far (radians): half a turn. */
export const BOARD_TURN_PER_PICTURE = Math.PI;
/** DECLARED (owner 2026-12-21: "steps of rotation ... like 10 deg"): the board turns in steps of this many degrees on
 *  each axis; a picture is rendered only when a step is crossed (a whole turn = 36 pictures). */
export const BOARD_TURN_STEP_DEG = 10;
/** DECLARED (owner 2026-12-21: "zoom too"): the board zooms in steps of 10 % (x 1.1 in, / 1.1 out): a button press is one
 *  step; a pinch's scale is summed and moves by whole steps; a picture only when a step is crossed. */
export const BOARD_ZOOM_STEP = 1.1;
/** The margin round the piece when it fills the picture. */
export const BOARD_FIT_MARGIN = 1.04;

// ---- quaternions [x, y, z, w] ----
const qAxis = ([ax, ay, az], a) => { const s = Math.sin(a / 2); return [ax * s, ay * s, az * s, Math.cos(a / 2)]; };
const qMul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const qNorm = (q) => { const n = Math.hypot(...q) || 1; return q.map((v) => v / n); };
/** A vector turned by q. */
export function qRotate([qx, qy, qz, qw], [x, y, z]) {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** The standing pose (a new object each call: the session owns its copy). */
export function standingPose(view = BOARD_STANDING) {
  // the camera moves right by yaw (about its up axis), then up by pitch (about its right axis)
  return { q: qNorm(qMul(qAxis([0, 1, 0], view.yaw * DEG), qAxis([1, 0, 0], -view.pitch * DEG))), zoom: 1 };
}

/** The pose turned by (ax, ay) radians as a finger moving right / down turns it: the piece follows the finger (right
 *  turns it right: the camera goes left about its OWN up axis; down tips its top toward you: the camera goes up about its
 *  OWN right axis). Free in every direction. */
export function turnPose(pose, ax, ay) {
  const d = qMul(qAxis([0, 1, 0], -ax), qAxis([1, 0, 0], -ay));
  return { ...pose, q: qNorm(qMul(pose.q, d)) };
}

/** The whole steps in x steps' worth, toward zero (a sum that lands on a step by float rounding, 1.9999999, counts it). */
const wholeSteps = (x) => Math.trunc(x + Math.sign(x) * 1e-9);

/** One stroke's turn in steps: `by(dx, dy)` adds a finger move (parts of the picture, + = right / down) and returns the
 *  steps newly crossed on each axis, [sx, sy] (0, 0: no new picture). A step is BOARD_TURN_STEP_DEG; the drag is summed,
 *  so a slow finger crosses them too. A new stroke starts a new one. */
export function createTurnSteps(stepDeg = BOARD_TURN_STEP_DEG, perPicture = BOARD_TURN_PER_PICTURE) {
  const step = stepDeg * DEG;
  let ax = 0, ay = 0, nx = 0, ny = 0;
  return {
    by(dx, dy) {
      ax += dx * perPicture; ay += dy * perPicture;
      const kx = wholeSteps(ax / step), ky = wholeSteps(ay / step);
      const out = [kx - nx, ky - ny];
      nx = kx; ny = ky;
      return out;
    },
  };
}
/** The pose turned by whole steps (createTurnSteps' [sx, sy]). */
export const turnPoseSteps = (pose, sx, sy, stepDeg = BOARD_TURN_STEP_DEG) => turnPose(pose, sx * stepDeg * DEG, sy * stepDeg * DEG);

/** The pose `factor` times closer (> 1 in, < 1 out). */
export const zoomPose = (pose, factor) => ({ ...pose, zoom: pose.zoom * factor });
/** THE zoom: the pose `n` whole steps closer (n < 0: farther). A button press is n = +-1; a pinch (createZoomSteps) its steps. */
export const zoomPoseSteps = (pose, n, step = BOARD_ZOOM_STEP) => zoomPose(pose, step ** n);
/** One pinch's zoom in steps: `by(scale)` multiplies in a pinch event's scale (the factor since its last event, > 1 =
 *  fingers apart) and returns the steps newly crossed (0: no new picture). */
export function createZoomSteps(step = BOARD_ZOOM_STEP) {
  let total = 0, n = 0; // the product's log
  return {
    by(scale) {
      total += Math.log(scale);
      const k = wholeSteps(total / Math.log(step));
      const out = k - n;
      n = k;
      return out;
    },
  };
}

/** The camera's axes in the pose, in the board frame's own terms ([right, up, back] of the standing camera = x, y, z). */
export const poseAxes = (pose) => ({ right: qRotate(pose.q, [1, 0, 0]), up: qRotate(pose.q, [0, 1, 0]), back: qRotate(pose.q, [0, 0, 1]) });

/** True when the piece is turned a quarter to stand: its long side and the picture's long side differ. */
export const boardRoll = ([sx, sy], [w, h]) => (sx > sy) !== (w > h);

/** The board frame in the world: the standing camera's right / up / back before the 3/4 turn (back = +Z, the relief's
 *  side). Rolled: the board's X axis up. */
export const boardBasis = (roll) => (roll
  ? { right: [0, -1, 0], up: [1, 0, 0], back: [0, 0, 1] }
  : { right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] });

/**
 * The board camera for a box (`min`, `max`: the piece's world bounds) in a w x h picture: an orthographic camera looking at
 * the box's centre along -back, `up` its up, the frustum (left / right / top / bottom, round its own axis) holding every
 * corner of the box with BOARD_FIT_MARGIN, divided by the pose's zoom, at the picture's aspect: the piece fills the
 * picture. { position, target, up, right, back, left, rightEdge, top, bottom, near, far }.
 */
export function boardFrame({ min, max }, pose, [w, h], margin = BOARD_FIT_MARGIN) {
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const basis = boardBasis(boardRoll(size, [w, h]));
  const local = poseAxes(pose);
  const toWorld = (v) => add(add(basis.right.map((c) => c * v[0]), basis.up, v[1]), basis.back, v[2]);
  const right = toWorld(local.right), up = toWorld(local.up), back = toWorld(local.back);
  const target = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity, deep = 0;
  for (let i = 0; i < 8; i++) {
    const c = [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]].map((v, k) => v - target[k]);
    const r = dot(c, right), u = dot(c, up);
    r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    deep = Math.max(deep, Math.abs(dot(c, back)));
  }
  const aspect = w / h;
  const halfH = (Math.max((u1 - u0) / 2, (r1 - r0) / 2 / aspect) * margin) / pose.zoom;
  const halfW = halfH * aspect;
  const mr = (r0 + r1) / 2, mu = (u0 + u1) / 2;
  const dist = deep + Math.hypot(...size) + 1;
  return {
    position: add(target, back, dist), target, up, right, back,
    left: mr - halfW, rightEdge: mr + halfW, top: mu + halfH, bottom: mu - halfH,
    near: dist - deep - 1, far: dist + deep + 1, // a unit of room before and behind the piece
  };
}
