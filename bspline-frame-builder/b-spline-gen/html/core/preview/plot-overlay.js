/**
 * core/preview/plot-overlay.js -- "Draw on relief" (Fred 2026-12-30): the imported plot drawing drawn ON the relief in the 3D
 * view. Each pen is a ribbon at its REAL line width (the plot file's <g stroke-width>, core/plot/relief-drape.js parsePlotSvg),
 * in its own colour, whole (never dropped: Fred's Q2); where the relief is steeper than PLOT_DRAPE.steepDeg a wide,
 * translucent yellow band lies UNDER the line (advisor 2026-12-30: a red repaint looked exactly like a red pen -- the band is
 * a highlighter mark, never a pen colour, and the pen keeps its own colour on top; a Plot whose steep marking is off: no
 * band). The pen-up travel between two lines is a faint dashed arc up to its local hop height. Never carved, never exported: display only (main/plot-controller.js hands the pens in from the Plot features,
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
  hairlineMm: 0.15, // a pen whose "Show pen width" is off (core/plot/plot-ink.js penShowsWidth) draws this thin
  // the steep-spot band (under the line, never in place of it): this colour, see-through, this much wider than the pen on
  // each side -- at least steepMinMm across, so a hairline's band still shows
  steepColour: 0xffd21f, steepOpacity: 0.6, steepHaloMm: 0.9, steepMinMm: 2.0,
  hopColour: 0x202020, hopOpacity: 0.55, hopDashIn: 0.04, hopGapIn: 0.035, hopSegments: 24,
});

/** The relief samplers of the 3D view's grid { heights, nx, nz, W, H }: `sample` the carved surface, `showZ` where the ink
 *  is drawn. */
export function plotSamplers(grid) {
  const board = { heights: grid.heights, nx: grid.nx, nz: grid.nz, widthIn: grid.W, heightIn: grid.H };
  const sample = reliefSampler(board), meshZ = meshSampler(board), lift = PLOT_LOOK.liftMm / MM_PER_IN;
  return { sample, showZ: (x, y) => Math.max(sample(x, y).z, meshZ(x, y)) + lift };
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

/** The ribbon strip of points `pts` ({ x, y }) at `widthIn`, its corners at showZ: { pos, idx } appended to `acc`. */
function addRibbon(acc, pts, widthIn, showZ) {
  const base = acc.pos.length / 3;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let tx = b.x - a.x, ty = b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    const nx = -ty * widthIn / 2, ny = tx * widthIn / 2, q = pts[k];
    acc.pos.push(q.x + nx, q.y + ny, showZ(q.x + nx, q.y + ny), q.x - nx, q.y - ny, showZ(q.x - nx, q.y - ny));
    if (k) { const o = base + 2 * k; acc.idx.push(o - 2, o - 1, o, o, o - 1, o + 1); }
  }
}

/**
 * The overlay group for draped pens `draped` (drapeForView's result): per pen one mesh of its whole ribbons in its colour,
 * one of its steep runs as the PLOT_LOOK steep band drawn under them (wider, see-through; each run of the same steepness
 * shares its joint point; a pen whose Plot's steep marking is off, markSteep false: no band), and its hops as dashed lines.
 * `showZ(x, y)` = where the ink is drawn. Returns a THREE.Group named 'plotOverlay'.
 */
export function plotOverlayGroup(THREE, draped, showZ) {
  const group = new THREE.Group();
  group.name = 'plotOverlay';
  const meshOf = (acc, colour, band = false) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
    g.setIndex(acc.idx);
    // the steep band: see-through, drawn first and pulled less toward the eye, so the pen's own ribbon always sits on top
    const m = new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: band ? -1 : -2, polygonOffsetUnits: band ? -1 : -2,
      ...(band ? { transparent: true, opacity: PLOT_LOOK.steepOpacity, depthWrite: false } : {}) });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = band ? 5 : 6;
    return mesh;
  };
  for (const pen of draped || []) {
    const ink = { pos: [], idx: [] }, steep = { pos: [], idx: [] }, wMm = pen.showWidth === false ? PLOT_LOOK.hairlineMm : (pen.widthMm || PLOT_DRAPE.penWidthMm);
    const w = wMm / MM_PER_IN, band = Math.max(wMm + 2 * PLOT_LOOK.steepHaloMm, PLOT_LOOK.steepMinMm) / MM_PER_IN;
    const mark = pen.markSteep !== false, steepAt = (q) => mark && !!q.steep;
    for (const d of pen.draped) {
      if (d.length >= 2) addRibbon(ink, d, w, showZ); // the whole line in its own colour
      let run = [d[0]];
      for (let k = 1; k < d.length; k++) {
        run.push(d[k]);
        if (k === d.length - 1 || steepAt(d[k + 1]) !== steepAt(d[k])) { if (steepAt(d[k])) addRibbon(steep, run, band, showZ); run = [d[k]]; }
      }
    }
    const colour = /^#[0-9a-f]{6}$/i.test(pen.colour || '') ? parseInt(pen.colour.slice(1), 16) : 0x202020;
    if (steep.idx.length) { const m = meshOf(steep, PLOT_LOOK.steepColour, true); m.name = `Steep · ${pen.name}`; group.add(m); }
    if (ink.idx.length) { const m = meshOf(ink, colour); m.name = `Pen · ${pen.name}`; group.add(m); }
    for (const h of pen.hops) {
      const za = h.a.surfaceZ, zb = h.b.surfaceZ, k2 = h.top - (za + zb) / 2, pts = [], n = PLOT_LOOK.hopSegments;
      for (let s = 0; s <= n; s++) { const t = s / n; pts.push(new THREE.Vector3(h.a.x + (h.b.x - h.a.x) * t, h.a.y + (h.b.y - h.a.y) * t, za + (zb - za) * t + k2 * 4 * t * (1 - t))); }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: PLOT_LOOK.hopColour, dashSize: PLOT_LOOK.hopDashIn, gapSize: PLOT_LOOK.hopGapIn, transparent: true, opacity: PLOT_LOOK.hopOpacity }));
      line.computeLineDistances();
      line.name = `Hop · ${pen.name}`;
      group.add(line);
    }
  }
  return group;
}

/** Frees a plotOverlayGroup's geometries and materials. */
export function disposePlotGroup(group) {
  if (!group) return;
  for (const ch of group.children) { ch.geometry?.dispose(); ch.material?.dispose(); }
}
