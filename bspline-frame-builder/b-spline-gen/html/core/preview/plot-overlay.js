/**
 * core/preview/plot-overlay.js -- "Draw on relief" (Fred 2026-12-30): the imported plot drawing drawn ON the relief in the 3D
 * view. Each pen is a ribbon at its REAL line width (the plot file's <g stroke-width>, core/plot/relief-drape.js parsePlotSvg),
 * in its own colour, whole (never dropped: Fred's Q2) -- and nothing else on the ink: the 3D view shows ONLY the pen lines
 * (Fred 2026-12-30: a red repaint read as a red pen, a yellow band as the stroke itself, "very bad"). The STEEP SPOTS (the
 * relief steeper than PLOT_DRAPE.steepDeg: a spring pen may skid) are counted by the 3D view's steep-spot pill
 * (core/preview/leader-lines.js STEEP_SPOT_BADGE) and their marks -- small dark dots BESIDE the line, never over or under it --
 * show only while that pill is on (the group's 'Steep marks' child, hidden by default). No pen-up travel is drawn: Fusion's CAM orders the paths and lifts the pen itself (core/plot/plot-send.js).
 * The ink is lit like the relief under it (Fred 2027-01-02: "the paint patch should be shaded like the terrain"), and where two
 * pens cross, the one drawn later covers the earlier one (same day: "does the rendering consider pen order").
 * Never carved, never exported: display only (main/plot-controller.js hands the pens in from the Plot features,
 * P.plotLayers, which are saved with the board).
 *
 * The height is the carved one (the STEP's top B-spline, reliefSampler); the 3D view's own triangles run through the
 * control points and can sit a little above it (up to ~0.8 mm at a brick arris), so the ink is drawn at the higher of the
 * two, lifted PLOT_LOOK.liftMm, so it is never buried. The lines are cut at the panel's trim (the frame's outline).
 */
import { MM_PER_IN, PLOT_DRAPE, reliefSampler, meshSampler, drapePens, pathLengthMm } from '../plot/relief-drape.js';
import { pointInPolygon } from './frame-mesh.js';

export const PLOT_LOOK = Object.freeze({
  liftMm: 0.1, // above the drawn surface
  // the share of its own colour the ink keeps in the relief's shadow (Fred 2027-01-02: "the emoji has lost a lot of brightness"), and
  // the share the lights (PREVIEW_LIGHTS) add: on flat relief the two make the pen's own colour, so light greys are not white
  inkGlow: 0.7, inkLight: 0.4,
  acrossMm: 0.5, // a wider line follows the relief across its width too, a point every this far (a 2 mm tip over brick joints)
  hairlineMm: 0.15, // a pen whose "Show pen width" is off (core/plot/plot-ink.js penShowsWidth) draws this thin
  // a steep spot's marks (only while the steep-spot pill is on): dark dots this many px wide, this far beside the line's edge,
  // one every steepDotEveryMm along the steep run (at least one per run)
  steepColour: 0x1b1b1b, steepDotPx: 2.5, steepGapMm: 1.2, steepDotEveryMm: 6,
});

/** The relief samplers of the 3D view's grid { heights, nx, nz, W, H }: `sample` the carved surface, `showZ` where the ink
 *  is drawn. */
export function plotSamplers(grid) {
  const board = { heights: grid.heights, nx: grid.nx, nz: grid.nz, widthIn: grid.W, heightIn: grid.H };
  const sample = reliefSampler(board), meshZ = meshSampler(board), lift = PLOT_LOOK.liftMm / MM_PER_IN;
  return { sample, showZ: (x, y) => Math.max(sample(x, y).z, meshZ(x, y)) + lift, normalAt: gridNormals(grid) };
}

/** The relief's smooth normal at (x, y), as the 3D view shades it: the slopes at the grid's points, blended between them. */
function gridNormals({ heights, nx, nz, W, H }) {
  const dx = W / (nx - 1), dy = H / (nz - 1), at = (v, n) => Math.min(n - 1, Math.max(0, v));
  const slope = (i, j) => {
    const a = at(i - 1, nx), b = at(i + 1, nx), c = at(j - 1, nz), d = at(j + 1, nz);
    return [(heights[j * nx + b] - heights[j * nx + a]) / ((b - a) * dx), (heights[d * nx + i] - heights[c * nx + i]) / ((d - c) * dy)];
  };
  return (x, y) => {
    const fi = at((x + W / 2) / dx, nx), fj = at((y + H / 2) / dy, nz);
    const i = Math.min(nx - 2, Math.floor(fi)), j = Math.min(nz - 2, Math.floor(fj)), s = fi - i, t = fj - j;
    const g = [0, 0];
    for (const [p, w] of [[slope(i, j), (1 - s) * (1 - t)], [slope(i + 1, j), s * (1 - t)], [slope(i, j + 1), (1 - s) * t], [slope(i + 1, j + 1), s * t]]) { g[0] += p[0] * w; g[1] += p[1] * w; }
    const L = Math.hypot(g[0], g[1], 1);
    return [-g[0] / L, -g[1] / L, 1 / L];
  };
}

/** `pens` (board inches, main/plot-controller.js plotOnBoard) draped on grid `grid`, cut at the trim loop `trimPoly` ([{x, y}];
 *  null = the board). -> drapePens' result. */
export function drapeForView(pens, grid, trimPoly, opt = {}) {
  const { sample } = plotSamplers(grid);
  const inside = trimPoly && trimPoly.length >= 3 ? (x, y) => pointInPolygon(x, y, trimPoly) : null;
  return drapePens(pens, sample, { inside, ...opt });
}

/** A drape this long (mm of line) runs behind the loading card; a shorter one runs at once. */
export const drapeNeedsCard = (pens) => pathLengthMm(pens) > PLOT_DRAPE.syncMaxPathMm;

/** The ribbon strip of points `pts` ({ x, y }) at `widthIn`, its corners at showZ, lit by `normalAt`: { pos, nor, idx } appended to `acc`. */
function addRibbon(acc, pts, widthIn, showZ, normalAt) {
  const base = acc.pos.length / 3, n = Math.max(1, Math.ceil(widthIn * MM_PER_IN / PLOT_LOOK.acrossMm - 1e-9)), row = n + 1;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let tx = b.x - a.x, ty = b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    const nx = -ty * widthIn / 2, ny = tx * widthIn / 2, q = pts[k];
    for (let c = 0; c <= n; c++) {
      const s = 1 - 2 * c / n, x = q.x + nx * s, y = q.y + ny * s;
      acc.pos.push(x, y, showZ(x, y));
      acc.nor.push(...normalAt(x, y));
      if (k && c) { const o = base + row * k + c; acc.idx.push(o - row - 1, o - row, o - 1, o - 1, o - row, o); }
    }
  }
}

/** Colour 0xrrggbb with each channel times `k`. */
const dimmed = (c, k) => [16, 8, 0].reduce((v, s) => v | (Math.round(((c >> s) & 255) * k) << s), 0);

const DOT_SIDES = 10;
/** One touch of a round pen `widthIn` wide at `q`, a disc on the relief, appended to `acc`. */
function addDot(acc, q, widthIn, showZ, normalAt) {
  const base = acc.pos.length / 3, put = (x, y) => { acc.pos.push(x, y, showZ(x, y)); acc.nor.push(...normalAt(x, y)); };
  put(q.x, q.y);
  for (let k = 0; k < DOT_SIDES; k++) {
    const a = (k / DOT_SIDES) * 2 * Math.PI;
    put(q.x + Math.cos(a) * widthIn / 2, q.y + Math.sin(a) * widthIn / 2);
    acc.idx.push(base, base + 1 + k, base + 1 + (k + 1) % DOT_SIDES);
  }
}

/**
 * The STEEP SPOTS of draped pens: one per run of consecutive steep points of a line -- [{ pen (its draped pen), points: [{ x, y }] }].
 */
export function steepSpots(draped) {
  const out = [];
  for (const pen of draped || []) {
    for (const d of pen.draped) {
      let run = null;
      for (const q of d) {
        if (q.steep) { if (!run) out.push(run = { pen, points: [] }); run.points.push(q); } else run = null;
      }
    }
  }
  return out;
}

/** The marks of `spots` (steepSpots): dots beside the line (left of its direction, PLOT_LOOK.steepGapMm past its edge for a pen
 *  `widthOf(pen)` mm wide), one every PLOT_LOOK.steepDotEveryMm of the run, at least one. -> [x, y, z, ...] at showZ. */
export function steepMarkPositions(spots, widthOf, showZ) {
  const pos = [], every = PLOT_LOOK.steepDotEveryMm / MM_PER_IN;
  for (const s of spots) {
    const pts = s.points, off = (widthOf(s.pen) / 2 + PLOT_LOOK.steepGapMm) / MM_PER_IN;
    const at = (k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let tx = b.x - a.x, ty = b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
      const x = pts[k].x - ty * off, y = pts[k].y + tx * off;
      pos.push(x, y, showZ(x, y));
    };
    let walked = 0, last = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      if (k) walked += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
      if (walked - last >= every) { at(k); last = walked; }
    }
  }
  return pos;
}

/**
 * The overlay group for draped pens `draped` (drapeForView's result): per pen one mesh of its whole ribbons in its colour;
 * and ONE 'Steep marks' child (steepMarkPositions: dark dots beside the steep runs), shown only when
 * `opt.steepMarks` (the 3D view's steep-spot pill; toggled later through its `visible`).
 * `samplers` = plotSamplers' { showZ: where the ink is drawn, normalAt: how the relief is lit there }; `opt.base` = the terrain's
 * material, whose shine the ink takes. The pens are painted in their order, each over the ones before: they test against the
 * relief's depth but write none, so no two inks fight for the same spot (transparent: after the relief and its colours). Returns a THREE.Group named 'plotOverlay'.
 */
export function plotOverlayGroup(THREE, draped, { showZ, normalAt }, opt = {}) {
  const base = opt.base || {};
  const group = new THREE.Group();
  group.name = 'plotOverlay';
  const meshOf = (acc, colour, k, count) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
    g.setIndex(acc.idx);
    const m = new THREE.MeshPhongMaterial({ color: dimmed(colour, PLOT_LOOK.inkLight), emissive: colour, emissiveIntensity: PLOT_LOOK.inkGlow, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      transparent: true, depthWrite: false, forceSinglePass: true,
      ...(base.specular && { specular: base.specular.clone() }), ...(base.shininess != null && { shininess: base.shininess }) });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 6 + k / count; // 6 .. 7: under the steep marks
    return mesh;
  };
  const widthMmOf = (pen) => (pen.showWidth === false ? PLOT_LOOK.hairlineMm : (pen.widthMm || PLOT_DRAPE.penWidthMm));
  for (const [k, pen] of (draped || []).entries()) {
    const ink = { pos: [], nor: [], idx: [] }, w = widthMmOf(pen) / MM_PER_IN;
    for (const d of pen.draped) { if (d.length >= 2) addRibbon(ink, d, w, showZ, normalAt); else if (d.length) addDot(ink, d[0], w, showZ, normalAt); } // the whole line in its own colour
    const colour = /^#[0-9a-f]{6}$/i.test(pen.colour || '') ? parseInt(pen.colour.slice(1), 16) : 0x202020;
    if (ink.idx.length) { const m = meshOf(ink, colour, k, draped.length); m.name = `Pen · ${pen.name}`; group.add(m); }
  }
  const marks = steepMarkPositions(steepSpots(draped), widthMmOf, showZ);
  if (marks.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(marks, 3));
    const dots = new THREE.Points(g, new THREE.PointsMaterial({ color: PLOT_LOOK.steepColour, size: PLOT_LOOK.steepDotPx, sizeAttenuation: false }));
    dots.name = 'Steep marks';
    dots.renderOrder = 7;
    dots.visible = !!opt.steepMarks;
    group.add(dots);
  }
  return group;
}

/** Frees a plotOverlayGroup's geometries and materials. */
export function disposePlotGroup(group) {
  if (!group) return;
  for (const ch of group.children) { ch.geometry?.dispose(); ch.material?.dispose(); }
}
