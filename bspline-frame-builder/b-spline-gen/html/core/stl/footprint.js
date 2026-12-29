/**
 * stl/footprint.js -- a Mesh's FOOTPRINT on the board, as closed outline loops (Fred 2026-12-27, approved: "send each Mesh's
 * outline to Fusion so CAM can run a fine finishing pass on just that area"). Pure (no DOM): the Send (main/export-flow.js
 * fusionMeshOutlines) bakes each Mesh's loops into one SVG and the add-in imports it as the sketch "Mesh outline · <name>"
 * in the Stamped component (b-spline-gen.py _apply_mesh_outline_sketches, fb_engine/mesh_outlines.py).
 *
 * The footprint is the stamp's OWN coverage: stlPass(rec, grid).mask.isStamped (core/stl/layer.js -- the crop, the crop
 * falloff and the softness growth included; the same cached arrays the build stamped with), traced with the 0.5 contour
 * the Pixel selection already draws (core/height/selection.js maskOutline), simplified with the brick region's RDP
 * (core/bricks/region.js rdp). Clipped to the board (the loops never leave 0..W x 0..H) and, when the board has a frame,
 * to the panel's trim loop with the inset window's hole out (the same `clipPoly` / `hole` the 3D view and the STEP trim
 * read: core/preview/frame-mesh.js frameLoopsWorld(spec, grid).panel / windowHoleWorld).
 *
 * Coordinates out: board inches in the EDITOR frame (x right from the left edge, y DOWN from the top edge) -- the frame
 * getLayerSvg's layer SVGs and the brick outline sketches use, so bakeSvgForCarving places it like every other sketch.
 */
import { maskOutline } from '../height/selection.js';
import { rdp } from '../bricks/region.js';
import { polygonPointTester } from '../preview/frame-mesh.js';
import { stlPass } from './layer.js';
import { heightPass } from '../height/layer.js';

/** RDP tolerance as a fraction of the grid cell: the traced 0.5 contour of a yes/no coverage steps by half a cell, so
 *  half a cell keeps the outline on the coverage and drops the staircase. */
export const MESH_OUTLINE_SIMPLIFY_CELLS = 0.5;

/**
 * The closed outline loops of `covered` (grid order: k = j*nx + i, column i at x = -W/2 + i*dx, row j at y = -H/2 + j*dy,
 * a LARGER row further UP -- core/stl/raster.js), in editor board inches. `clipPoly` (scene x / y, origin at the board
 * centre) keeps only the points inside it; `hole` ({ x1 < x2, y1 < y2 }, scene) drops the points inside it.
 * Returns [[{x, y}, ...], ...]: every loop closed (its last point joins its first), at least 3 points.
 */
export function footprintLoops(covered, grid, { clipPoly = null, hole = null } = {}) {
  const { nx, nz, widthIn: W, heightIn: H } = grid;
  if (!covered || !(nx > 1) || !(nz > 1)) return [];
  const dx = W / (nx - 1), dy = H / (nz - 1);
  const inside = Array.isArray(clipPoly) && clipPoly.length >= 3 ? polygonPointTester(clipPoly) : null;
  const m = new Uint8Array(nx * nz);
  let any = false;
  for (let j = 0; j < nz; j++) {
    const y = -H / 2 + j * dy;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!covered[k]) continue;
      const x = -W / 2 + i * dx;
      if (inside && !inside(x, y)) continue;
      if (hole && x > hole.x1 && x < hole.x2 && y > hole.y1 && y < hole.y2) continue;
      m[k] = 1;
      any = true;
    }
  }
  if (!any) return [];
  // maskOutline reads m[(rows - 1 - y) * cols + x] for IMAGE row y (down): image row y = grid row nz - 1 - y, so the grid
  // order IS its order. A pixel centre (c + 0.5, rows - r - 0.5) = grid point (i = c, j = r) -> editor (c*dx, (nz-1-r)*dy).
  const segs = maskOutline(m, nx, nz);
  const key = (X, Y) => `${X},${Y}`; // a yes/no mask crosses every edge at its middle: exact half-integers, exact keys
  const ends = new Map();
  segs.forEach((s, n) => {
    for (const p of [key(s[0], s[1]), key(s[2], s[3])]) { const l = ends.get(p); if (l) l.push(n); else ends.set(p, [n]); }
  });
  const used = new Uint8Array(segs.length);
  const toBoard = (X, Y) => ({ x: Math.min(W, Math.max(0, (X - 0.5) * dx)), y: Math.min(H, Math.max(0, (Y - 0.5) * dy)) });
  const tol = MESH_OUTLINE_SIMPLIFY_CELLS * Math.min(dx, dy);
  const loops = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const start = key(segs[s0][0], segs[s0][1]);
    const pts = [toBoard(segs[s0][0], segs[s0][1])];
    let cx = segs[s0][2], cy = segs[s0][3];
    for (;;) {
      const here = key(cx, cy);
      if (here === start) break;
      pts.push(toBoard(cx, cy));
      const next = (ends.get(here) || []).find((n) => !used[n]);
      if (next === undefined) break; // never on a closed contour (every crossing has two segments); stops a bad walk
      used[next] = 1;
      const s = segs[next];
      [cx, cy] = key(s[0], s[1]) === here ? [s[2], s[3]] : [s[0], s[1]];
    }
    const simple = rdp([...pts, pts[0]], tol).slice(0, -1);
    if (simple.length >= 3) loops.push(simple);
  }
  return loops;
}

/**
 * Every visible (enabled) record's footprint loops on `grid` (the Send's build grid), in list order: [{ id, name, loops }],
 * a record with no loop on the board (moved off it, cropped away, outside the frame, nothing painted) left out. `passOf`
 * is the layer type's own pass maker (it returns null for a hidden / disabled record). A record that cannot be read is
 * skipped (the build skipped it too).
 */
export function layerFootprints(layers, grid, clip, passOf) {
  const out = [];
  for (const rec of Array.isArray(layers) ? layers : []) {
    let pass = null;
    try { pass = passOf(rec, grid); } catch (_) { pass = null; }
    if (!pass) continue;
    const loops = footprintLoops(pass.mask.isStamped, grid, clip);
    if (loops.length) out.push({ id: rec.id, name: pass.name, loops });
  }
  return out;
}

/** Every visible Mesh record's footprint loops (see layerFootprints). */
export const meshFootprints = (layers, grid, clip = {}) => layerFootprints(layers, grid, clip, stlPass);
/** Every visible Pixel record's footprint loops: its PAINTED pixels (non-zero value -- the pass's own `covered`), holes included. */
export const pixelFootprints = (layers, grid, clip = {}) => layerFootprints(layers, grid, clip, heightPass);

/**
 * THE declared table of layer types whose outline goes to Fusion as a sketch (Fred 2026-12-27 Mesh, 2026-12-28 Pixel).
 * `key` = the field in the Send's `stamp` (fb_engine/mesh_outlines.py OUTLINE_KINDS carries the same keys + prefixes, a test
 * checks they agree); `list` = the P field holding the records; `footprints` = the type's loops maker.
 */
export const OUTLINE_SOURCES = Object.freeze([
  Object.freeze({ type: 'mesh', key: 'meshOutlines', list: 'stlLayers', footprints: meshFootprints }),
  Object.freeze({ type: 'pixel', key: 'pixelOutlines', list: 'heightLayers', footprints: pixelFootprints }),
]);

/** One SVG of `loops` (editor board inches, a W x H board), one closed path per loop -- the brick outline sketches' own SVG
 *  shape (main/export-flow.js _brickOutlineSvgs), so bakeSvgForCarving and the add-in's SVG import treat it the same. */
export function footprintSvg(loops, W, H) {
  const n = (v) => +v.toFixed(4);
  const paths = loops.map((pts) => `<path d="M ${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join(' L ')} Z" fill="none" stroke="#000000" stroke-width="0.01"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 96}" height="${H * 96}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" data-export-dpi="96">${paths}</svg>`;
}
