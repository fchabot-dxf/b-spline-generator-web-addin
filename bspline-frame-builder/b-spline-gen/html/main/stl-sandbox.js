/**
 * main/stl-sandbox.js -- MESH-SANDBOX (owner 2026-12-27: "a stl mesh should have a edit base model option, isolating it in its
 * original shape, and allowing to crop from either side, and maybe other basic feature, in a sandbox"; then "allow to keep that
 * option as we edit"). Edit base model: the Mesh ALONE in its original shape -- no terrain, no board -- with its own box and a
 * ground grid, in a full-screen sheet (phone) / a large modal (desktop). Opened from the Mesh card's door and its row menu.
 *
 * NON-DESTRUCTIVE: the sandbox works on the FULL original (main/stl-panel.js loadBaseModel: in memory, this device's store, or a
 * library re-download behind the loading card) and edits SETTINGS of the Mesh -- its crop box (fractions of the original's own
 * box), rotation, mirror -- so reopening it shows every earlier choice to adjust or take back (drag a face back out: the cut part
 * returns). Without the original (an own file on another device, an older cut Mesh, a library that does not answer) it edits the
 * saved copy and says so. Nothing is written until Done: Done = ONE write + ONE undo step (stl-panel.js applyBaseEdit), Cancel =
 * nothing. The sandbox has its own undo for its working copy.
 *
 * The box is FIXED TO THE MODEL (advisor's pick 2026-12-27): what you cut stays cut when you turn it; each face is named by the
 * side of the screen it looks at now (Top becomes Front after Lay flat).
 *
 * The tools are ONE declared table (SANDBOX_TOOLS, tier easy | full: the app's Easy / Full); each tool's options strip is built
 * by its `strip`. The 3D view needs the page's THREE (r128); without it (tests) the sheet still works: fields and buttons.
 */
import { withLoadingStageShownFirst } from '../core/loading-signal.js';
import { meshBounds } from '../core/stl/mesh.js';
import { normaliseCropBox, isFullCropBox, CROP_PREVIEW_LOOK } from '../core/stl/crop.js';
import { quickTurnRotation, eulerFromMatrix } from '../core/stl/orient.js';
import { rotationMatrix } from '../core/stl/raster.js';
import { normaliseStlLayer } from '../core/stl/layer.js';
import { uiIconSvg } from '../core/icons.js';
import { showToast } from '../core/toast.js';
import { TIER_ATTR } from './easy-mode.js';
import { P } from '../core/state.js';
import { loadBaseModel, applyBaseEdit, cropBoxOnBase, layFlatRotationOf } from './stl-panel.js';

/** The tools, in bar order. `tier`: shown in Easy, or Full only. `icon`: core/icons.js UI_ICONS. */
export const SANDBOX_TOOLS = Object.freeze([
  Object.freeze({ id: 'crop', label: 'Crop', icon: 'sandbox-crop', tier: 'easy', title: 'Drag a side of the box, or type how much to cut from it' }),
  Object.freeze({ id: 'layflat', label: 'Lay flat', icon: 'sandbox-layflat', tier: 'easy', title: 'Lay it down: thinnest side up, or the face you pick' }),
  Object.freeze({ id: 'turn', label: 'Turn', icon: 'sandbox-turn', tier: 'full', title: 'Quarter turns about the board\'s axes' }),
  Object.freeze({ id: 'mirror', label: 'Mirror', icon: 'sandbox-mirror-x', tier: 'full', title: 'Mirror it left-right or front-back' }),
  Object.freeze({ id: 'centre', label: 'Centre', icon: 'sandbox-centre', tier: 'full', title: 'Move it to the board centre on Done' }),
]);
/** The six faces of the crop box: its axis in the MODEL's frame and which end. */
export const SANDBOX_FACES = Object.freeze([
  Object.freeze({ key: 'xmin', a: 0, end: 0 }), Object.freeze({ key: 'xmax', a: 0, end: 1 }),
  Object.freeze({ key: 'ymin', a: 1, end: 0 }), Object.freeze({ key: 'ymax', a: 1, end: 1 }),
  Object.freeze({ key: 'zmin', a: 2, end: 0 }), Object.freeze({ key: 'zmax', a: 2, end: 1 }),
]);
const AX = ['x', 'y', 'z'];
const SIDE_ORDER = ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back'];
/** How the view and its handles look (the crop preview's own colours: core/stl/crop.js CROP_PREVIEW_LOOK). */
export const SANDBOX_LOOK = Object.freeze({ handlePx: 34, handleOffsetPx: 30, stone: 0xd9d2c5, cap: 0x6f8296, gridMajor: 0xb5bcc6, gridMinor: 0xd3d8de, fovDeg: 35 });

const FW = Object.freeze({ x: [-1, 0, 0, 0, 1, 0, 0, 0, 1], y: [1, 0, 0, 0, -1, 0, 0, 0, 1] }); // a flip of one axis (world = local form)
const mul3 = (A, B) => Array.from({ length: 9 }, (_, k) => { const r = Math.floor(k / 3), c = k % 3; return A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; });
const rotOf = (r) => rotationMatrix(r.x || 0, r.y || 0, r.z || 0);
const signs = (m) => [m && m.x ? -1 : 1, m && m.y ? -1 : 1, m && m.z ? -1 : 1];
const tenth = (v) => Math.round(v * 10) / 10 + 0;
const roundRot = (r) => ({ x: tenth(r.x), y: tenth(r.y), z: tenth(r.z) });

/** Each face's name by the side of the screen (board) it looks at now, under rotation `rotation` and mirror `mirror`. */
export function faceSides(rotation, mirror) {
  const R = rotOf(rotation), s = signs(mirror), out = {};
  for (const f of SANDBOX_FACES) {
    const d = (f.end ? 1 : -1) * s[f.a]; // the face's outward axis, mirrored
    const w = [R[f.a] * d, R[3 + f.a] * d, R[6 + f.a] * d];
    const k = [0, 1, 2].reduce((best, i) => (Math.abs(w[i]) > Math.abs(w[best]) ? i : best), 0);
    out[f.key] = k === 2 ? (w[2] > 0 ? 'Top' : 'Bottom') : k === 0 ? (w[0] > 0 ? 'Right' : 'Left') : (w[1] > 0 ? 'Back' : 'Front');
  }
  return out;
}

/** The world mirror (left-right 'x' / front-back 'y') as the record's settings: R' = Fw . R . Fl with the OWN axis flipped too. */
export function mirroredSettings(rotation, mirror, axis) {
  const F = FW[axis];
  const R2 = mul3(mul3(F, rotOf(rotation)), F);
  return { rotation: roundRot(eulerFromMatrix(R2)), mirror: { ...mirror, [axis]: !(mirror && mirror[axis]) } };
}

/** The rotation that lays face normal `nObj` (the model's own frame) down on the board (pointing -Z), from `rotation` / `mirror`. */
export function rotationLayingDown(rotation, mirror, nObj) {
  const R = rotOf(rotation), s = signs(mirror);
  const m = [nObj[0] * s[0], nObj[1] * s[1], nObj[2] * s[2]];
  let w = [R[0] * m[0] + R[1] * m[1] + R[2] * m[2], R[3] * m[0] + R[4] * m[1] + R[5] * m[2], R[6] * m[0] + R[7] * m[1] + R[8] * m[2]];
  const len = Math.hypot(...w) || 1; w = w.map((v) => v / len);
  const t = [0, 0, -1], c = w[0] * t[0] + w[1] * t[1] + w[2] * t[2];
  let Q;
  if (c > 1 - 1e-9) return roundRot(rotation);
  if (c < -1 + 1e-9) Q = [1, 0, 0, 0, -1, 0, 0, 0, -1]; // straight up: half a turn about X
  else {
    let k = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]];
    const sn = Math.hypot(...k); k = k.map((v) => v / sn);
    const [x, y, z] = k, C = c, S = sn, V = 1 - C;
    Q = [C + x * x * V, x * y * V - z * S, x * z * V + y * S, y * x * V + z * S, C + y * y * V, y * z * V - x * S, z * x * V - y * S, z * y * V + x * S, C + z * z * V];
  }
  return roundRot(eulerFromMatrix(mul3(Q, R)));
}

/** What Done changed, in words (its toast). */
function doneWords(a, b) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const w = [];
  if (!same(normaliseCropBox(a.box), normaliseCropBox(b.box))) w.push(isFullCropBox(b.box) ? 'crop removed' : 'cropped');
  if (!same(a.rotation, b.rotation)) w.push('turned');
  const mk = (m) => ['x', 'y', 'z'].filter((k) => m && m[k]).join('');
  if (mk(a.mirror) !== mk(b.mirror)) w.push('mirrored');
  if (b.centre) w.push('centred');
  return w.length ? w : ['updated'];
}
let _open = null; // the open sandbox's controller (one at a time)
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v); }
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};
const iconBtn = (cls, icon, text, attrs = {}) => { const b = el('button', { type: 'button', class: cls, ...attrs }); b.innerHTML = icon ? uiIconSvg(icon) : ''; if (text) b.appendChild(el('span', { text })); return b; };

/** Open Edit base model on Mesh `id`. Resolves to its controller, or null (no such Mesh / its base could not be read). */
export async function openStlSandbox(id) {
  if (_open) _open.cancel();
  const rec0 = (P.stlLayers || []).find((r) => r && r.id === id);
  if (!rec0) return null;
  const base = await loadBaseModel(id);
  if (!base) return null;
  const rec = (P.stlLayers || []).find((r) => r && r.id === id) || rec0;
  const n = normaliseStlLayer(rec);
  const bounds = meshBounds(base.mesh.positions);
  const size = [0, 1, 2].map((k) => bounds.max[k] - bounds.min[k]);
  const ipu = (n.unitIn || 1) * (n.scale || 1); // inches per model unit
  const st = { box: cropBoxOnBase(rec, base), rotation: { ...n.rotation }, mirror: { ...(rec.mirror || {}) }, centre: false };
  const past = [];
  const start = JSON.stringify(st);
  let tool = 'crop', pickFace = false;
  const reopened = !isFullCropBox(st.box) || !!rec.mirror;
  let note = base.kind === 'stored' ? base.note : reopened ? 'Your earlier choices are here. Drag a side back out to bring the cut part back.' : '';

  // ── the sheet ──
  const root = el('div', { class: 'stl-sandbox', id: 'stlSandbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Edit base model: ${rec.name || 'Mesh'}` });
  const panel = el('div', { class: 'stl-sandbox-panel' });
  const head = el('div', { class: 'stl-sandbox-head' });
  const cancelBtn = el('button', { type: 'button', class: 'stl-sandbox-hbtn', id: 'stlSbCancel', text: 'Cancel' });
  const undoBtn = iconBtn('stl-sandbox-hbtn icon', 'sandbox-undo', '', { id: 'stlSbUndo', title: 'Undo (in Edit base model)', 'aria-label': 'Undo' });
  const title = el('div', { class: 'stl-sandbox-title' }, [el('span', { text: 'Edit base model' }), el('small', { text: ` · ${rec.name || 'Mesh'}` })]);
  const doneBtn = iconBtn('stl-sandbox-hbtn done', 'sandbox-done', 'Done', { id: 'stlSbDone' });
  head.append(cancelBtn, undoBtn, title, doneBtn);
  const view = el('div', { class: 'stl-sandbox-view', id: 'stlSbView' });
  const opts = el('div', { class: 'stl-sandbox-opts', id: 'stlSbOpts' });
  const bar = el('div', { class: 'stl-sandbox-bar', id: 'stlSbBar', role: 'toolbar' });
  panel.append(head, view, opts, bar);
  root.appendChild(panel);
  document.body.appendChild(root);
  const chip = (cls, id) => { const c = el('div', { class: `stl-sandbox-chip ${cls}`, id }); view.appendChild(c); return c; };
  const infoChip = chip('tl', 'stlSbInfo'), keptChip = chip('tr', 'stlSbKept'), noteChip = chip('bottom', 'stlSbNote');
  const tag = el('div', { class: 'stl-sandbox-tag', hidden: '' }); view.appendChild(tag);
  for (const t of SANDBOX_TOOLS) {
    const b = iconBtn(`stl-sandbox-tool`, t.icon, t.label, { 'data-tool': t.id, title: t.title, [TIER_ATTR]: t.tier });
    b.addEventListener('click', () => { tool = t.id; pickFace = false; if (t.id === 'centre') { remember(); st.centre = !st.centre; } refresh(); });
    bar.appendChild(b);
  }

  // ── the working copy ──
  const remember = () => { past.push(JSON.stringify(st)); if (past.length > 100) past.shift(); };
  const cutIn = (f) => { const b = normaliseCropBox(st.box)[AX[f.a]]; return (f.end ? 1 - b[1] : b[0]) * size[f.a] * ipu; };
  /** Set face `key` to `frac` of the original's box on its axis (the other end of the axis stays; the box keeps some size). */
  function setFace(key, frac) {
    const f = SANDBOX_FACES.find((x) => x.key === key);
    if (!f) return false;
    const box = normaliseCropBox(st.box), r = box[AX[f.a]], gap = 1e-3;
    const v = Math.min(1, Math.max(0, Number(frac)));
    if (!Number.isFinite(v)) return false;
    if (f.end) r[1] = Math.max(v, r[0] + gap); else r[0] = Math.min(v, r[1] - gap);
    st.box = box;
    return true;
  }
  const sides = () => faceSides(st.rotation, st.mirror);

  // ── the 3D view (the page's THREE) ──
  const T = globalThis.THREE;
  const three = T && T.WebGLRenderer ? buildView(T) : null;
  function buildView(T3) {
    const canvas = el('canvas', { class: 'stl-sandbox-canvas' });
    view.insertBefore(canvas, view.firstChild);
    let renderer;
    try { renderer = new T3.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (_) { canvas.remove(); return null; }
    renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
    renderer.localClippingEnabled = true;
    const scene = new T3.Scene();
    const camera = new T3.PerspectiveCamera(SANDBOX_LOOK.fovDeg, 1, 1e-3, 1e6);
    camera.up.set(0, 0, 1);
    scene.add(new T3.HemisphereLight(0xffffff, 0x7a808a, 0.5));
    const key = new T3.DirectionalLight(0xffffff, 0.95); scene.add(key);
    const fill = new T3.DirectionalLight(0xffffff, 0.25); scene.add(fill);
    const Pp = base.mesh.positions, I = base.mesh.indices, pos = new Float32Array(I.length * 3);
    for (let t = 0; t < I.length; t++) { pos[t * 3] = Pp[I[t] * 3]; pos[t * 3 + 1] = Pp[I[t] * 3 + 1]; pos[t * 3 + 2] = Pp[I[t] * 3 + 2]; }
    const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const group = new T3.Group(); group.matrixAutoUpdate = false; scene.add(group);
    const kept = new T3.Mesh(geo, new T3.MeshStandardMaterial({ color: SANDBOX_LOOK.stone, roughness: 0.85, metalness: 0, side: T3.FrontSide }));
    const inside = new T3.Mesh(geo, new T3.MeshBasicMaterial({ color: SANDBOX_LOOK.cap, side: T3.BackSide })); // a cut side reads as a cap
    const faint = new T3.Mesh(geo, new T3.MeshBasicMaterial({ color: CROP_PREVIEW_LOOK.faintColour, transparent: true, opacity: 0.2, depthWrite: false, side: T3.DoubleSide }));
    group.add(faint, inside, kept);
    const lines = new T3.LineSegments(new T3.BufferGeometry(), new T3.LineBasicMaterial({ color: CROP_PREVIEW_LOOK.edgeColour })); group.add(lines);
    const plane = new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.MeshBasicMaterial({ color: CROP_PREVIEW_LOOK.edgeColour, transparent: true, opacity: 0.16, side: T3.DoubleSide, depthWrite: false }));
    plane.visible = false; group.add(plane);
    const grid = new T3.Group(); scene.add(grid);
    const handles = SANDBOX_FACES.map((f) => { const h = el('div', { class: 'stl-sandbox-handle', 'data-face': f.key, role: 'slider', 'aria-label': 'crop side' }); view.appendChild(h); return h; });
    return { T: T3, canvas, renderer, scene, camera, group, kept, inside, faint, lines, plane, grid, key, fill, handles, orbit: { az: -63, el: 32 }, drag: null };
  }
  const corners = (bx) => { const o = []; for (let i = 0; i < 8; i++) o.push([i & 1 ? bx.max[0] : bx.min[0], i & 2 ? bx.max[1] : bx.min[1], i & 4 ? bx.max[2] : bx.min[2]]); return o; };
  const absBox = () => { const b = normaliseCropBox(st.box); return { min: [0, 1, 2].map((k) => bounds.min[k] + b[AX[k]][0] * size[k]), max: [0, 1, 2].map((k) => bounds.min[k] + b[AX[k]][1] * size[k]) }; };
  function modelMatrix() {
    const R = rotOf(st.rotation), s = signs(st.mirror), M = new three.T.Matrix4();
    M.set(R[0] * s[0], R[1] * s[1], R[2] * s[2], 0, R[3] * s[0], R[4] * s[1], R[5] * s[2], 0, R[6] * s[0], R[7] * s[1], R[8] * s[2], 0, 0, 0, 0, 1);
    return M;
  }
  /** Sit the kept part on the grid, centred (on release: never under a moving finger). */
  function settle() {
    if (!three) return;
    const T3 = three.T, M = modelMatrix();
    const pts = corners(absBox()).map((p) => new T3.Vector3(...p).applyMatrix4(M));
    const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p.getComponent(k)))), hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p.getComponent(k))));
    three.group.matrix.copy(new T3.Matrix4().makeTranslation(-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]).multiply(M));
    three.group.updateMatrixWorld(true);
    const all = corners({ min: bounds.min, max: bounds.max }).map((p) => new T3.Vector3(...p).applyMatrix4(three.group.matrix));
    const ext = Math.max(...all.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) * 1.35;
    const cell = 1 / ipu, cells = Math.max(4, Math.min(400, Math.ceil((2 * ext) / cell)));
    three.grid.clear();
    const g = new T3.GridHelper(cells * cell, cells, SANDBOX_LOOK.gridMajor, SANDBOX_LOOK.gridMinor); g.rotation.x = Math.PI / 2; three.grid.add(g);
    const c = new T3.Vector3(); all.forEach((p) => c.add(p)); c.multiplyScalar(1 / 8);
    three.centre = c; three.radius = Math.max(...all.map((p) => p.distanceTo(c)));
    frame();
  }
  function frame() {
    const { camera, renderer } = three, T3 = three.T, w = view.clientWidth || 1, h = view.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const a = three.orbit.az * Math.PI / 180, e = three.orbit.el * Math.PI / 180;
    const dir = new T3.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
    const fit = three.radius / Math.sin((SANDBOX_LOOK.fovDeg / 2) * Math.PI / 180) / Math.min(1, camera.aspect) * 1.05;
    camera.position.copy(three.centre).addScaledVector(dir, fit); camera.lookAt(three.centre);
    three.key.position.copy(three.centre).add(new T3.Vector3(-three.radius * 4, -three.radius * 1.2, three.radius * 2.2)); // raking light from the left
    three.fill.position.copy(three.centre).add(new T3.Vector3(three.radius * 3, three.radius * 3, three.radius));
  }
  function draw() {
    if (!three) return;
    const T3 = three.T, bx = absBox(), W = view.clientWidth || 1, H = view.clientHeight || 1;
    const planes = SANDBOX_FACES.map((f) => {
      const nrm = new T3.Vector3(0, 0, 0); nrm.setComponent(f.a, f.end ? -1 : 1);
      const p = new T3.Vector3(0, 0, 0); p.setComponent(f.a, f.end ? bx.max[f.a] : bx.min[f.a]);
      return new T3.Plane().setFromNormalAndCoplanarPoint(nrm, p).applyMatrix4(three.group.matrixWorld);
    });
    three.kept.material.clippingPlanes = planes; three.inside.material.clippingPlanes = planes;
    three.faint.visible = !isFullCropBox(st.box);
    const P8 = corners(bx), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    three.lines.geometry.setAttribute('position', new T3.BufferAttribute(Float32Array.from(E.flatMap(([a, b]) => [...P8[a], ...P8[b]])), 3));
    three.lines.visible = tool === 'crop';
    const dragF = three.drag && SANDBOX_FACES.find((x) => x.key === three.drag.face);
    if (dragF && tool === 'crop') {
      const s3 = [0, 1, 2].map((k) => bx.max[k] - bx.min[k]), c = [0, 1, 2].map((k) => (bx.min[k] + bx.max[k]) / 2);
      c[dragF.a] = dragF.end ? bx.max[dragF.a] : bx.min[dragF.a];
      three.plane.position.set(...c); three.plane.rotation.set(0, 0, 0);
      if (dragF.a === 2) three.plane.scale.set(s3[0], s3[1], 1);
      else if (dragF.a === 0) { three.plane.rotation.y = Math.PI / 2; three.plane.scale.set(s3[2], s3[1], 1); }
      else { three.plane.rotation.x = Math.PI / 2; three.plane.scale.set(s3[0], s3[2], 1); }
      three.plane.visible = true;
    } else three.plane.visible = false;
    three.renderer.render(three.scene, three.camera);
    const side = sides(), big = Math.max(...size);
    for (const hEl of three.handles) {
      const f = SANDBOX_FACES.find((x) => x.key === hEl.dataset.face);
      const c = [0, 1, 2].map((k) => (bx.min[k] + bx.max[k]) / 2); c[f.a] = f.end ? bx.max[f.a] : bx.min[f.a];
      const sv = new T3.Vector3(...c).applyMatrix4(three.group.matrixWorld).project(three.camera);
      const tipM = c.slice(); tipM[f.a] += (f.end ? 1 : -1) * 0.1 * big;
      const tip = new T3.Vector3(...tipM).applyMatrix4(three.group.matrixWorld).project(three.camera);
      let dx = (tip.x - sv.x) * W / 2, dy = -(tip.y - sv.y) * H / 2; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const x = ((sv.x + 1) / 2) * W + dx * SANDBOX_LOOK.handleOffsetPx, y = ((1 - sv.y) / 2) * H + dy * SANDBOX_LOOK.handleOffsetPx;
      hEl.style.left = `${x}px`; hEl.style.top = `${y}px`;
      hEl.hidden = tool !== 'crop';
      hEl.innerHTML = `<svg viewBox="0 0 24 24" style="transform:rotate(${Math.atan2(dy, dx) * 180 / Math.PI}deg)" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>`;
      hEl.title = `${side[f.key]} side`;
      hEl.setAttribute('aria-label', `${side[f.key]} side`);
      hEl._screen = { x, y, dx, dy, perUnit: dl / (0.1 * big) }; // px the face moves on screen per model unit along its normal
      hEl.classList.toggle('on', !!(three.drag && three.drag.face === f.key));
      hEl.classList.toggle('dim', !!(three.drag && three.drag.face !== f.key));
    }
    if (dragF && tool === 'crop') {
      const hEl = three.handles[SANDBOX_FACES.indexOf(dragF)];
      tag.hidden = false; tag.style.left = hEl.style.left; tag.style.top = hEl.style.top;
      tag.textContent = `${side[dragF.key]}: cut ${cutIn(dragF).toFixed(2)} in`;
    } else tag.hidden = true;
  }

  // ── the strips and chips ──
  function renderOpts() {
    opts.innerHTML = '';
    if (tool === 'crop') {
      const side = sides();
      const faces = SANDBOX_FACES.slice().sort((p, q) => SIDE_ORDER.indexOf(side[p.key]) - SIDE_ORDER.indexOf(side[q.key]));
      const grid = el('div', { class: 'stl-sandbox-fields' });
      for (const f of faces) {
        const inp = el('input', { type: 'number', inputmode: 'decimal', step: '0.05', min: '0', 'data-face': f.key, id: `stlSbCut_${f.key}`, value: cutIn(f).toFixed(2) });
        inp.addEventListener('change', () => {
          const v = Number(inp.value);
          if (!Number.isFinite(v)) { inp.value = cutIn(f).toFixed(2); return; }
          remember();
          const frac = v / (size[f.a] * ipu || 1);
          setFace(f.key, f.end ? 1 - frac : frac);
          refresh(true);
        });
        grid.appendChild(el('label', { class: `stl-sandbox-field${three && three.drag && three.drag.face === f.key ? ' on' : ''}` }, [el('span', { text: `${side[f.key]} cut (in)` }), inp]));
      }
      const reset = el('button', { type: 'button', class: 'stl-sandbox-link', id: 'stlSbCropReset', text: 'Reset crop' });
      reset.addEventListener('click', () => { remember(); st.box = normaliseCropBox(null); refresh(true); });
      opts.append(grid, el('div', { class: 'stl-sandbox-row' }, [el('span', { class: 'stl-sandbox-hint', text: base.kind === 'stored' ? 'Drag a blue dot or type a cut: the saved copy can only get smaller.' : 'Drag a blue dot, or type how much to cut from each side.' }), el('span', { class: 'stl-sandbox-grow' }), reset]));
    } else if (tool === 'layflat') {
      const auto = iconBtn('stl-sandbox-pill', 'sandbox-layflat', 'Thinnest side up', { id: 'stlSbLayFlat' });
      auto.addEventListener('click', () => layFlat());
      const pick = el('button', { type: 'button', class: `stl-sandbox-pill${pickFace ? ' on' : ''}`, id: 'stlSbPickFace', text: 'Pick a face…', 'aria-pressed': String(pickFace) });
      pick.addEventListener('click', () => { pickFace = !pickFace; refresh(); });
      const flip = el('button', { type: 'button', class: 'stl-sandbox-pill', id: 'stlSbFlip', text: 'Flip over' });
      flip.addEventListener('click', () => { remember(); st.rotation = roundRot(quickTurnRotation(st.rotation, 'x', 180)); refresh(true); });
      opts.append(el('div', { class: 'stl-sandbox-row' }, [auto, pick, flip]),
        el('div', { class: 'stl-sandbox-hint', text: pickFace ? 'Tap the face that should lie on the board.' : 'Lays it down with its thinnest side up. Not the side you want? Pick a face, or Flip over.' }));
    } else if (tool === 'turn') {
      const row = el('div', { class: 'stl-sandbox-row' });
      for (const [axis, deg] of [['x', -90], ['x', 90], ['y', -90], ['y', 90], ['z', -90], ['z', 90]]) {
        const b = el('button', { type: 'button', class: 'stl-sandbox-pill', id: `stlSbTurn${axis.toUpperCase()}${deg < 0 ? 'Minus' : 'Plus'}`, text: `${deg < 0 ? '−' : '+'}90° ${axis.toUpperCase()}` });
        b.addEventListener('click', () => { remember(); st.rotation = roundRot(quickTurnRotation(st.rotation, axis, deg)); refresh(true); });
        row.appendChild(b);
      }
      const zero = el('button', { type: 'button', class: 'stl-sandbox-link', id: 'stlSbTurnReset', text: 'Reset turn' });
      zero.addEventListener('click', () => { remember(); st.rotation = { x: 0, y: 0, z: 0 }; refresh(true); });
      row.appendChild(zero);
      opts.append(row, el('div', { class: 'stl-sandbox-hint', text: `Now: X ${st.rotation.x}°, Y ${st.rotation.y}°, Z ${st.rotation.z}°. The card's Around Z turns it on the board.` }));
    } else if (tool === 'mirror') {
      const row = el('div', { class: 'stl-sandbox-row' });
      for (const [axis, icon, text] of [['x', 'sandbox-mirror-x', 'Mirror left-right'], ['y', 'sandbox-mirror-y', 'Mirror front-back']]) {
        const b = iconBtn('stl-sandbox-pill', icon, text, { id: `stlSbMirror${axis.toUpperCase()}` });
        b.addEventListener('click', () => { remember(); Object.assign(st, mirroredSettings(st.rotation, st.mirror, axis)); refresh(true); });
        row.appendChild(b);
      }
      const on = ['x', 'y', 'z'].filter((a) => st.mirror[a]);
      opts.append(row, el('div', { class: 'stl-sandbox-hint', text: on.length ? `Mirrored (its own ${on.join(', ').toUpperCase()}). Mirror again to undo it.` : 'Not mirrored.' }));
    } else if (tool === 'centre') {
      opts.append(el('div', { class: 'stl-sandbox-hint', text: st.centre ? 'On Done it moves to the board centre. Tap Centre again to keep its place.' : 'On Done it keeps its place on the board. Tap Centre to move it to the board centre.' }));
    }
    opts.hidden = !opts.childElementCount;
  }
  function renderChips() {
    const sz = size.map((v) => v * ipu), bx = absBox();
    const sideNow = sides();
    const R = rotOf(st.rotation), s = signs(st.mirror), ks = [0, 1, 2].map((k) => (bx.max[k] - bx.min[k]) * ipu);
    const world = [0, 1, 2].map((i) => Math.abs(R[i * 3] * s[0]) * ks[0] + Math.abs(R[i * 3 + 1] * s[1]) * ks[1] + Math.abs(R[i * 3 + 2] * s[2]) * ks[2]);
    infoChip.innerHTML = '';
    infoChip.append(el('b', { text: base.kind === 'original' ? 'Original' : 'Saved copy' }), document.createTextNode(` · ${Math.round(base.mesh.indices.length / 3000)}k triangles`), el('br'), document.createTextNode(`${sz.map((v) => v.toFixed(1)).join(' × ')} in`));
    keptChip.innerHTML = '';
    if (isFullCropBox(st.box)) keptChip.append(el('b', { text: 'Nothing cut' }));
    else keptChip.append(el('b', { text: 'Keeps ' }), document.createTextNode(`${world.map((v) => v.toFixed(1)).join(' × ')} in`));
    if (st.centre) keptChip.append(el('br'), document.createTextNode('→ board centre on Done'));
    noteChip.textContent = note; noteChip.hidden = !note;
    void sideNow;
  }
  function refresh(geometryChanged = false) {
    for (const b of bar.querySelectorAll('[data-tool]')) { const on = b.dataset.tool === tool || (b.dataset.tool === 'centre' && st.centre); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    undoBtn.disabled = !past.length;
    if (geometryChanged) note = base.kind === 'stored' ? base.note : '';
    renderOpts(); renderChips();
    if (three) { if (geometryChanged) settle(); draw(); }
  }
  function layFlat() {
    remember();
    const s = signs(st.mirror), p = base.mesh.positions, m = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { m[i] = p[i] * s[0]; m[i + 1] = p[i + 1] * s[1]; m[i + 2] = p[i + 2] * s[2]; }
    st.rotation = layFlatRotationOf({ rotation: st.rotation }, { positions: m, indices: base.mesh.indices }); // the app's ONE rule, on the whole model
    tool = 'layflat'; pickFace = false;
    refresh(true);
  }

  // ── gestures (3D only) ──
  if (three) {
    const T3 = three.T;
    const local = (e) => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    for (const hEl of three.handles) {
      hEl.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        hEl.setPointerCapture?.(e.pointerId);
        remember();
        const f = SANDBOX_FACES.find((x) => x.key === hEl.dataset.face);
        three.drag = { face: f.key, start: local(e), frac: normaliseCropBox(st.box)[AX[f.a]][f.end], scr: hEl._screen };
        refresh();
      });
      hEl.addEventListener('pointermove', (e) => {
        const d = three.drag;
        if (!d || d.face !== hEl.dataset.face) return;
        const f = SANDBOX_FACES.find((x) => x.key === d.face), p = local(e);
        const along = ((p.x - d.start.x) * d.scr.dx + (p.y - d.start.y) * d.scr.dy) / (d.scr.perUnit || 1); // model units outward
        setFace(f.key, d.frac + (f.end ? 1 : -1) * along / (size[f.a] || 1));
        renderOpts(); renderChips(); draw();
      });
      const up = () => { if (three.drag) { three.drag = null; refresh(true); } };
      hEl.addEventListener('pointerup', up); hEl.addEventListener('pointercancel', up);
    }
    let orbit = null;
    three.canvas.addEventListener('pointerdown', (e) => {
      const p = local(e);
      if (pickFace && tool === 'layflat') {
        const ray = new T3.Raycaster(), W = view.clientWidth, H = view.clientHeight;
        ray.setFromCamera(new T3.Vector2((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1), three.camera);
        const hit = ray.intersectObject(three.kept, false)[0];
        if (hit && hit.face) { remember(); st.rotation = rotationLayingDown(st.rotation, st.mirror, [hit.face.normal.x, hit.face.normal.y, hit.face.normal.z]); pickFace = false; refresh(true); }
        return;
      }
      orbit = { x: p.x, y: p.y, az: three.orbit.az, el: three.orbit.el };
      three.canvas.setPointerCapture?.(e.pointerId);
    });
    three.canvas.addEventListener('pointermove', (e) => {
      if (!orbit) return;
      const p = local(e);
      three.orbit.az = orbit.az - (p.x - orbit.x) * 0.4;
      three.orbit.el = Math.max(-5, Math.min(89, orbit.el + (p.y - orbit.y) * 0.3));
      frame(); draw();
    });
    const endOrbit = () => { orbit = null; };
    three.canvas.addEventListener('pointerup', endOrbit); three.canvas.addEventListener('pointercancel', endOrbit);
  }
  const onResize = () => { if (three) { frame(); draw(); } };
  globalThis.addEventListener?.('resize', onResize);
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); ctl.cancel(); } };
  document.addEventListener('keydown', onKey);

  function close() {
    globalThis.removeEventListener?.('resize', onResize);
    document.removeEventListener('keydown', onKey);
    if (three) { try { three.renderer.dispose(); three.renderer.forceContextLoss?.(); } catch (_) { /* gone */ } }
    root.remove();
    if (_open === ctl) _open = null;
  }
  async function done() {
    const edit = { box: st.box, rotation: st.rotation, mirror: st.mirror, centre: st.centre };
    let out = null;
    await withLoadingStageShownFirst('stl', () => { out = applyBaseEdit(id, edit, base); });
    if (out === null) { note = 'Nothing was cut: that box keeps no part of the model.'; renderChips(); return null; }
    close();
    if (out !== 'unchanged') showToast(`Base model updated: ${doneWords(JSON.parse(start), st).join(', ')}. Undo takes it back.`);
    return out;
  }
  const ctl = {
    id, base, state: st, root,
    setFace: (key, frac) => { remember(); const ok = setFace(key, frac); refresh(true); return ok; },
    sides, layFlat, tool: (t) => { tool = t; refresh(); },
    undo: () => { if (!past.length) return false; Object.assign(st, JSON.parse(past.pop())); refresh(true); return true; },
    done, cancel: () => { close(); return true; },
  };
  cancelBtn.addEventListener('click', () => ctl.cancel());
  undoBtn.addEventListener('click', () => ctl.undo());
  doneBtn.addEventListener('click', () => { ctl.done(); });
  _open = ctl;
  if (three) settle();
  refresh();
  return ctl;
}

/** The open sandbox's controller, or null (tests, the shots). */
export const openSandbox = () => _open;
