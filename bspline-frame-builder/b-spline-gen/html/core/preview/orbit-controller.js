/**
 * Orbit camera controller — quaternion-based turntable orbit, pan, zoom,
 * and touch gestures. Owns the camera's position and frustum.
 *
 *   • Mouse: left-drag orbits (Inventor-style turntable around world Z),
 *     shift+drag does a free trackball orbit, middle/right drag pans,
 *     wheel zooms (anchored on the cursor when zooming in, drifting back
 *     toward the model origin when zooming out).
 *   • Touch: 1-finger orbit, 2-finger pinch + pan.
 *
 * Damped lerp animates between target and current state every frame.
 * goHome() / animateTo() are external triggers (Home button, ViewCube).
 */

/** The orthographic frustum's half-height per unit of orbit radius (updateFrustum); the face view's fit reads it. */
export const FRUSTUM_SCALE = 0.35;

/** F35 item 51 (Fred, a screenshot of the view he wants): the Home button CYCLES through these, in order -- each press
 *  goes to the next view (iso -> face -> iso ...), the first press after load to `iso` (today's Home). `euler` =
 *  [x, y, z] in 'ZXY' order (the orbit's own convention): iso = the Fusion Z-up isometric (TOP / FRONT / RIGHT);
 *  face = the board seen face-on and upright (camera on the +Z side, Y up, X right) with a slight yaw so the RIGHT
 *  side shows. `fit`: how the radius is chosen (homeViewRadius). */
export const HOME_VIEWS = Object.freeze([
  Object.freeze({ id: 'iso', label: 'iso', euler: Object.freeze([0.955, 0, Math.PI / 4]), fit: 'iso' }),
  Object.freeze({ id: 'face', label: 'face', euler: Object.freeze([0, (17 * Math.PI) / 180, 0]), fit: 'board' }),
]);
/** The face view's margin round the board when it fills the view. */
export const HOME_BOARD_FIT_MARGIN = 1.08;
/** The next Home view's index (start from -1: the first press = HOME_VIEWS[0]). */
export const nextHomeIndex = (i) => (Number.isInteger(i) && i >= 0 ? i + 1 : 0) % HOME_VIEWS.length;
/** The orbit radius for `view` on a W x H board in a canvas of aspect w/h. */
export function homeViewRadius(view, W, H, aspect) {
  if (view.fit === 'board') return (Math.max(H / 2, W / (2 * aspect)) * HOME_BOARD_FIT_MARGIN) / FRUSTUM_SCALE;
  const rV = H / 0.8, rH = W / (0.8 * aspect); // iso: today's Home fit, unchanged
  return Math.max(rV, rH, Math.sqrt(W * W + H * H) * 1.5) * 1.25;
}
/** The stock fit's radius (fitToStock: a new board, the build's own framing) for a W x H board in a canvas of aspect w/h. */
export function stockFitRadius(W, H, aspect) {
  const safeW = Math.max(0.1, W || 10);
  const safeH = Math.max(0.1, H || 10);
  const rV = safeH / 0.9;
  const rH = safeW / (0.9 * aspect);
  return Math.max(rV, rH, Math.sqrt(safeW * safeW + safeH * safeH) * 1.25) * 1.05;
}
/** The radius that puts a box (half-extents hx, hy, hz round the orbit target) wholly in view from the camera's own
 *  direction: its corners' reach along the camera's `right` / `up` axes (unit vectors) against the frustum's half-width /
 *  half-height (FRUSTUM_SCALE x r, x aspect), with HOME_BOARD_FIT_MARGIN round it. */
export function boxFitRadius([hx, hy, hz], right, up, aspect) {
  const reach = (a) => Math.abs(a[0]) * hx + Math.abs(a[1]) * hy + Math.abs(a[2]) * hz;
  return (Math.max(reach(up), reach(right) / aspect) * HOME_BOARD_FIT_MARGIN) / FRUSTUM_SCALE;
}
export const HOME_BUTTON_TITLE = `Home view: ${HOME_VIEWS.map((v) => v.label).join(' / ')}`;

export class OrbitController {
  /**
   * @param {object} deps
   * @param {THREE.OrthographicCamera} deps.camera
   * @param {HTMLCanvasElement}        deps.canvas
   * @param {() => boolean}            deps.isInSculptMode
   */
  constructor({ camera, canvas, isInSculptMode }) {
    const THREE = window.THREE;
    this._THREE  = THREE;
    this._camera = camera;
    this._canvas = canvas;
    this._isInSculptMode = isInSculptMode;

    // Quaternion-based orbit (unlimited rotation). Home view: Fusion Z-up
    // isometric showing TOP/FRONT/RIGHT. theta = +π/4, phi ≈ 0.955 rad.
    const homeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.955, 0, Math.PI / 4, 'ZXY'));
    this._orb = {
      q: homeQ.clone(),
      r: 14,
      target: new THREE.Vector3(),
    };
    this._targetOrb = {
      q:      this._orb.q.clone(),
      r:      this._orb.r,
      target: this._orb.target.clone(),
    };
    this._home = {
      q:      homeQ.clone(),
      r:      this._orb.r,
      target: this._orb.target.clone(),
    };
    this._drag = null;
    this._touchOrbit = null; // single-finger
    this._touchPan   = null; // two-finger
  }

  // ── Public API ──────────────────────────────────────────────────────

  hasDrag() { return !!this._drag; }

  /**
   * Damped lerp to target. Updates the camera matrix. Returns true if any
   * value moved (so the loop knows to re-render).
   */
  step() {
    const THREE = this._THREE;
    const lerp = (a, b, t) => a + (b - a) * t;
    const alpha = 0.10;
    const qDelta = this._orb.q.angleTo(this._targetOrb.q);
    const rDelta = Math.abs(this._orb.r - this._targetOrb.r);
    const tDelta = this._orb.target.distanceTo(this._targetOrb.target);
    if (qDelta <= 0.0001 && rDelta <= 0.0001 && tDelta <= 0.0001) return false;

    this._orb.q.slerp(this._targetOrb.q, alpha);
    this._orb.r = lerp(this._orb.r, this._targetOrb.r, alpha);
    this._orb.target.lerp(this._targetOrb.target, alpha);

    const pos = new THREE.Vector3(0, 0, this._orb.r).applyQuaternion(this._orb.q);
    this._camera.position.addVectors(this._orb.target, pos);
    this._camera.quaternion.copy(this._orb.q);
    this.updateFrustum();
    return true;
  }

  /** Recompute orthographic frustum from current canvas size + r. */
  updateFrustum() {
    const w = this._canvas.clientWidth;
    const h = this._canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const aspect = w / h;
    const size   = Math.max(0.1, this._orb.r * FRUSTUM_SCALE);
    this._camera.left   = -size * aspect;
    this._camera.right  =  size * aspect;
    this._camera.top    =  size;
    this._camera.bottom = -size;
    this._camera.updateProjectionMatrix();
  }

  /** Go to the NEXT home view (HOME_VIEWS, item 51), fitted to the current stock size; returns it. */
  goHome(W, H) {
    if (!W || !H) return null;
    const rect = this._canvas.getBoundingClientRect();
    const canvasW = rect.width  || this._canvas.clientWidth  || 800;
    const canvasH = rect.height || this._canvas.clientHeight || 600;
    const aspect  = canvasW / canvasH;

    this._homeIndex = nextHomeIndex(this._homeIndex);
    const view = HOME_VIEWS[this._homeIndex];
    this._targetOrb.q.setFromEuler(new this._THREE.Euler(view.euler[0], view.euler[1], view.euler[2], 'ZXY'));
    this._targetOrb.r = homeViewRadius(view, W, H, aspect);
    this._targetOrb.target.set(0, 0, this._targetOrb.target.z || 0);
    return view;
  }

  /** Zoom out (never in) until the box of half-extents `half` round the board's centre is in view, from where the camera looks. */
  reveal(half) {
    const w = this._canvas.clientWidth, h = this._canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const V = this._THREE.Vector3, q = this._targetOrb.q;
    const right = new V(1, 0, 0).applyQuaternion(q), up = new V(0, 1, 0).applyQuaternion(q);
    this._targetOrb.r = Math.max(this._targetOrb.r, boxFitRadius(half, [right.x, right.y, right.z], [up.x, up.y, up.z], w / h));
  }

  /** Animate to a specific theta/phi (used by ViewCube clicks). */
  animateTo(theta, phi) {
    this._targetOrb.q.setFromEuler(new this._THREE.Euler(phi, 0, theta, 'ZXY'));
  }

  /** Set the focus point's Z coordinate (terrain centre after rebuild). */
  setTargetZ(z) {
    this._targetOrb.target.z = z;
  }

  /**
   * Re-fit the frustum and target distance for new stock dimensions, also
   * snapping immediately on first run so the initial frame isn't a long
   * lerp from the default.
   */
  fitToStock(W, H, midZ, isFirstRun) {
    const THREE = this._THREE;
    const rect = this._canvas.getBoundingClientRect();
    const canvasW = Math.max(1, rect.width  || this._canvas.clientWidth  || 800);
    const canvasH = Math.max(1, rect.height || this._canvas.clientHeight || 600);
    const aspect  = canvasW / canvasH;

    this._targetOrb.r = stockFitRadius(W, H, aspect);
    this._targetOrb.target.set(0, 0, midZ);

    if (isFirstRun) {
      this._orb.r = this._targetOrb.r;
      this._orb.target.copy(this._targetOrb.target);
      this._orb.q.copy(this._targetOrb.q);
      const pos = new THREE.Vector3(0, 0, this._orb.r).applyQuaternion(this._orb.q);
      this._camera.position.addVectors(this._orb.target, pos);
      this._camera.quaternion.copy(this._orb.q);
      this.updateFrustum();
    }

    // Save current orientation as the new home view.
    this._home.q      = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.955, 0, Math.PI / 4, 'ZXY'));
    this._home.r      = this._targetOrb.r;
    this._home.target = this._targetOrb.target.clone();
  }

  /** Re-frame a W x H board (zMin..zMax tall) in the canvas's CURRENT size, the view direction kept (only the distance
   *  and the pan, back to the board's centre): the stock fit's radius (fitToStock), or farther when the board's box would not wholly fit
   *  from this angle (a tall, narrow view: the stock fit is made for a wide one). For a view box that changed size
   *  (main/esp-panel-hide.js: the whole sidebar hidden / back). */
  refit(W, H, zMin = 0, zMax = 0) {
    if (!W || !H) return;
    const THREE = this._THREE;
    const rect = this._canvas.getBoundingClientRect();
    const canvasW = rect.width || this._canvas.clientWidth, canvasH = rect.height || this._canvas.clientHeight;
    if (!(canvasW > 0 && canvasH > 0)) return;
    const aspect = canvasW / canvasH;
    const q = this._targetOrb.q;
    const axis = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(q); return [v.x, v.y, v.z]; };
    const tz = this._targetOrb.target.z || 0; // the app's own focus height (setTargetZ): kept, as fitToStock keeps it
    const half = [W / 2, H / 2, Math.max(Math.abs(zMax - tz), Math.abs(zMin - tz))];
    this._targetOrb.r = Math.max(stockFitRadius(W, H, aspect), boxFitRadius(half, axis(1, 0, 0), axis(0, 1, 0), aspect));
    this._targetOrb.target.set(0, 0, tz);
  }

  // ── Mouse ───────────────────────────────────────────────────────────

  handleCanvasMousedown(e) {
    const startEuler = new this._THREE.Euler().setFromQuaternion(this._targetOrb.q, 'ZXY');
    this._drag = {
      x: e.clientX, y: e.clientY,
      q: this._targetOrb.q.clone(),
      target: this._targetOrb.target.clone(),
      btn: this._isInSculptMode() ? 0 : e.button, // sculpt mode → right-click=orbit
      shift: e.shiftKey,
      theta: startEuler.z,
      phi:   startEuler.x,
    };
    e.preventDefault();
  }

  /** Returns true if orbit consumed the window mousemove. */
  tryHandleWindowMousemove(e) {
    if (!this._drag) return false;
    const THREE = this._THREE;
    const dx = e.clientX - this._drag.x;
    const dy = e.clientY - this._drag.y;
    const isOrbit = (this._drag.btn === 0) || (this._drag.btn === 1 && e.shiftKey);
    const isPan   = (this._drag.btn === 2) || (this._drag.btn === 1 && !e.shiftKey);

    if (isOrbit) {
      const speed = 0.006;
      if (e.shiftKey) {
        // Free trackball orbit (legacy, useful for unconstrained inspection).
        const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * speed);
        const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -dx * speed); // horizontal inverted (Fred: feels more natural)
        this._targetOrb.q.copy(this._drag.q).multiply(qX).multiply(qY);
      } else {
        this._turntable(this._drag.theta, this._drag.phi, dx, dy);
      }
    } else if (isPan) {
      const vRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this._camera.quaternion);
      const vUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(this._camera.quaternion);
      const panspeed = this._orb.r * 0.0015;
      this._targetOrb.target.copy(this._drag.target)
        .addScaledVector(vRight, -dx * panspeed)
        .addScaledVector(vUp,     dy * panspeed);
    }
    return true;
  }

  /** Inventor-style turntable from (theta, phi) by a drag of (dx, dy) px: horizontal = spin around world Z, vertical =
   *  elevation. The mouse drag's math, also the game controller's stick (orbitBy). */
  _turntable(theta, phi, dx, dy) {
    const speed = 0.006;
    const newTheta = theta - dx * speed; // horizontal inverted (Fred)
    const eps = 0.01;
    const newPhi = Math.max(eps, Math.min(Math.PI - eps, phi + dy * speed));
    this._targetOrb.q.setFromEuler(new this._THREE.Euler(newPhi, 0, newTheta, 'ZXY'));
  }

  /** Turn the view as a mouse drag of (dx, dy) px would, from where it is heading now (main/gamepad-input.js's stick). */
  orbitBy(dx, dy) {
    const e = new this._THREE.Euler().setFromQuaternion(this._targetOrb.q, 'ZXY');
    this._turntable(e.z, e.x, dx, dy);
  }

  /** Pan as a middle / right mouse drag of (dx, dy) px would, from where the view is now (main/gamepad-input.js's
   *  right stick, sideways): the same vectors and speed as the drag. */
  panBy(dx, dy) {
    const THREE = this._THREE;
    const vRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this._camera.quaternion);
    const vUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(this._camera.quaternion);
    const panspeed = this._orb.r * 0.0015;
    this._targetOrb.target.addScaledVector(vRight, -dx * panspeed).addScaledVector(vUp, dy * panspeed);
  }

  handleWindowMouseup() {
    this._drag = null;
  }

  /**
   * Wheel zoom. e.deltaY < 0 zooms in (anchor world point under cursor);
   * e.deltaY > 0 zooms out (gently re-center on scene XY origin).
   */
  handleWheel(e) {
    // Listener is registered with { passive: true } in preview/index.js to
    // unblock the compositor under high-frequency trackpad scroll (BUG-08).
    // preventDefault() can no longer be called here — that's fine because
    // the canvas has no native scroll, and `overscroll-behavior: contain`
    // on the canvas prevents the chain from leaking to the document.
    const THREE = this._THREE;
    // Ground every wheel event in the currently *rendered* state so rapid
    // events don't compound drift while the lerp is still catching up.
    const oldR       = this._orb.r;
    const zoomFactor = 1 + e.deltaY * 0.0025;
    const newR       = Math.max(0.1, oldR * zoomFactor);
    this._targetOrb.r = newR;

    if (e.deltaY < 0) {
      const rect = this._canvas.getBoundingClientRect();
      const ndcX =  ((e.clientX - rect.left) / rect.width)  * 2 - 1;
      const ndcY = -((e.clientY - rect.top)  / rect.height) * 2 + 1;
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this._camera.quaternion);
      const camUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(this._camera.quaternion);
      const aspect   = this._canvas.clientWidth / this._canvas.clientHeight;
      const oldSize  = Math.max(0.1, oldR * 0.35);
      const newSize  = Math.max(0.1, newR * 0.35);
      const dSize    = oldSize - newSize;
      this._targetOrb.target.copy(this._orb.target)
        .addScaledVector(camRight, ndcX * aspect * dSize)
        .addScaledVector(camUp,    ndcY * dSize);
    } else {
      const pull = Math.min(0.6, (zoomFactor - 1) * 1.0);
      this._targetOrb.target.copy(this._orb.target);
      this._targetOrb.target.x *= (1 - pull);
      this._targetOrb.target.y *= (1 - pull);
    }
  }

  // ── Touch ───────────────────────────────────────────────────────────

  /** Begin single-touch orbit. Caller already let sculpt try first. */
  beginTouchOrbit(touch) {
    this._touchOrbit = {
      x: touch.clientX,
      y: touch.clientY,
      q: this._targetOrb.q.clone(),
    };
  }

  beginTouchPinch(t0, t1) {
    const ddx = t0.clientX - t1.clientX;
    const ddy = t0.clientY - t1.clientY;
    this._touchPan = {
      x: (t0.clientX + t1.clientX) / 2,
      y: (t0.clientY + t1.clientY) / 2,
      dist: Math.sqrt(ddx * ddx + ddy * ddy),
      r: this._targetOrb.r,
      target: this._targetOrb.target.clone(),
    };
  }

  /** Single-finger orbit. */
  handleTouchOrbitMove(touch) {
    if (!this._touchOrbit) return;
    const THREE = this._THREE;
    const ddx = touch.clientX - this._touchOrbit.x;
    const ddy = touch.clientY - this._touchOrbit.y;
    const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ddy * 0.008);
    const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ddx * 0.008); // horizontal inverted (Fred)
    this._targetOrb.q.copy(this._touchOrbit.q).multiply(qX).multiply(qY);
  }

  /** Two-finger pinch + pan. */
  handleTouchPinchMove(t0, t1) {
    if (!this._touchPan) return;
    const THREE = this._THREE;
    const mx = (t0.clientX + t1.clientX) / 2;
    const my = (t0.clientY + t1.clientY) / 2;
    const ddx = t0.clientX - t1.clientX;
    const ddy = t0.clientY - t1.clientY;
    const dist = Math.sqrt(ddx * ddx + ddy * ddy);
    const dx = mx - this._touchPan.x;
    const dy = my - this._touchPan.y;
    const vRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this._camera.quaternion);
    const vUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(this._camera.quaternion);
    const panspeed = this._orb.r * 0.0015;
    this._targetOrb.target.copy(this._touchPan.target)
      .addScaledVector(vRight, -dx * panspeed)
      .addScaledVector(vUp,     dy * panspeed);
    if (this._touchPan.dist > 0) {
      this._targetOrb.r = Math.max(0.1, this._touchPan.r * (this._touchPan.dist / dist));
    }
  }

  endTouch() {
    this._touchOrbit = null;
    this._touchPan   = null;
  }
}
