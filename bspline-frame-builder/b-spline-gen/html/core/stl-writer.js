/**
 * stl-writer.js -- the STL download (Fred 2026-11-30: "In the web app I'd want STL export"): ONE closed, watertight
 * solid of the carved piece as the 3D view shows it, written as a binary STL.
 *
 *   buildStlSolid(input)   -> { positions, index, volume, triangles } (inches, the 3D view's own world: z up)
 *   writeBinaryStl(solid, { orientation, units, header }) -> ArrayBuffer
 *   parseBinaryStl(buffer) -> { header, count, triangles: Float32Array (9 floats a triangle), normals }
 *   stlScale(units)        -> the factor from inches (STL_UNITS)
 *
 * What the solid is (the same pieces the 3D view draws, from the same builders):
 *   top   -- the heights grid (core/preview/terrain-mesh.js buildHeightField: every stamp / layer / brick / sculpt is
 *            already in lastResult.heights), trimmed to the frame's panel loop (the lip, else the outline) with the inset
 *            window cut out, by the view's own trim (core/preview/frame-mesh.js trimPanelToSpec);
 *   back  -- the Thicken back the view draws (lastResult.thickenData.offsetPts: the shell, the Flat back, a locked
 *            back); Thicken off: the stock bottom, z = 0 (a top below it -- a through cut -- meets it: zero thickness);
 *   walls -- vertical, along the top's open edges, from the top down to the back.
 * Untrimmed, the solid is exactly the view's buildSolidMesh (top caps, inverted bottom caps, the boundary walls). Trimmed,
 * the back is read under each top vertex from the drawn untrimmed solid (frame-mesh.js panelSurface, as the view's own
 * frame-panel-wall reads it), so the back cap shares the top's triangulation and the walls close it exactly.
 * The frame BARS are not in it: they are a separate piece of wood (Fred, H23 item 67d), never part of the STEP body
 * either (the add-in builds the frame on its own).
 *
 * Watertight by construction: the trimmed top is welded (its clipped pieces' vertices onto the grid's), its T-junctions
 * (a clipped piece's edge split where its neighbour's is not) are split, the back mirrors it and one wall quad closes
 * every open edge -- every edge is shared by exactly two triangles of opposite direction. Outward winding: the signed
 * volume is made positive (a back above the top -- Thicken up -- flips every triangle).
 */
import { buildHeightField } from './preview/terrain-mesh.js';
import { trimPanelToSpec, panelSurface } from './preview/frame-mesh.js';
import { COORD_SYSTEM } from './coords.js';
import { downloadName } from './download-name.js';

/** The declared STL units (P.stlUnits; absent = 'mm'): the factor from the app's inches. */
export const STL_UNITS = Object.freeze({
  mm: Object.freeze({ label: 'mm', perInch: 25.4 }),
  in: Object.freeze({ label: 'inches', perInch: 1 }),
});
export const STL_UNITS_DEFAULT = 'mm';
export const stlScale = (units) => (STL_UNITS[units] || STL_UNITS[STL_UNITS_DEFAULT]).perInch;

/** Weld tolerance (inches): a clipped piece's crossing point and its neighbour's are the same point to ~1e-15. */
const WELD_TOL_IN = 1e-7;

/** Signed volume of a closed triangle soup (positions xyz flat, index triples): > 0 when it winds outward. */
export function signedVolume(positions, index) {
  let v = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

/** Directed edges of `index` with no reverse partner: the open boundary, as [a, b, triangle offset] triples. */
function openEdges(index) {
  const seen = new Set();
  const key = (a, b) => `${a},${b}`;
  for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) seen.add(key(index[t + e], index[t + (e + 1) % 3]));
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = index[t + e], b = index[t + (e + 1) % 3];
      if (!seen.has(key(b, a))) out.push([a, b, t, e]);
    }
  }
  return out;
}

/**
 * The closed solid of a top cap and its back: `top` / `back` = flat xyz arrays with ONE back point per top point (the
 * same index), `tris` = the top's triangles (CCW seen from above). Top caps as given, back caps reversed, and a wall quad
 * on every open edge of the top (top edge -> its back edge). Returns { positions, index, topTris } (positions = top then
 * back; index = top caps, back caps, walls).
 */
export function closeShell(top, back, tris) {
  const n = top.length / 3;
  const positions = new Float64Array(n * 6);
  positions.set(top, 0);
  positions.set(back, n * 3);
  // a point with no thickness (its back IS its top: a through cut meeting the stock bottom) is ONE point -- its top and back
  // faces meet there in a knife edge, and a triangle with no thickness at all has no volume: neither cap is kept
  const b = (v) => (back[v * 3] === top[v * 3] && back[v * 3 + 1] === top[v * 3 + 1] && back[v * 3 + 2] === top[v * 3 + 2] ? v : n + v);
  const caps = [];
  for (let t = 0; t < tris.length; t += 3) {
    const [p, q, r] = [tris[t], tris[t + 1], tris[t + 2]];
    if (b(p) === p && b(q) === q && b(r) === r) continue;
    caps.push(p, q, r);
  }
  const index = [];
  const push = (p, q, r) => { if (p !== q && q !== r && p !== r) index.push(p, q, r); };
  for (let t = 0; t < caps.length; t += 3) push(caps[t], caps[t + 1], caps[t + 2]);
  const topTris = index.length / 3;
  for (let t = 0; t < caps.length; t += 3) push(b(caps[t]), b(caps[t + 2]), b(caps[t + 1]));
  for (const [p, q] of openEdges(caps)) { push(q, p, b(p)); push(q, b(p), b(q)); }
  return { positions, index, topTris };
}

/** The part of a top cap at or above z = 0 (Thicken off: the stock is 0..top; a top below 0 is a through cut -- no wood
 *  there): each triangle clipped to z >= 0, the crossing points welded onto their neighbours'. Returns { points, tris }. */
function clipAboveStockBottom(points, tris) {
  let any = false;
  for (let v = 2; v < points.length && !any; v += 3) if (points[v] < 0) any = true;
  if (!any) return { points, tris };
  const extra = [], out = [], n = points.length / 3;
  const P = (v) => (v < n ? [points[v * 3], points[v * 3 + 1], points[v * 3 + 2]] : extra[v - n]);
  for (let t = 0; t < tris.length; t += 3) {
    const ids = [tris[t], tris[t + 1], tris[t + 2]];
    const poly = [];
    for (let e = 0; e < 3; e++) {
      const i = ids[e], j = ids[(e + 1) % 3], a = P(i), c = P(j);
      if (a[2] >= 0) poly.push(i);
      if ((a[2] >= 0) !== (c[2] >= 0)) {
        const s = a[2] / (a[2] - c[2]);
        extra.push([a[0] + (c[0] - a[0]) * s, a[1] + (c[1] - a[1]) * s, 0]);
        poly.push(n + extra.length - 1);
      }
    }
    for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
  }
  const all = new Float64Array(points.length + extra.length * 3);
  all.set(points, 0);
  extra.forEach((p, k) => all.set(p, points.length + k * 3));
  const { map, points: welded } = weldXY(all, WELD_TOL_IN);
  const tris2 = [];
  for (let t = 0; t < out.length; t += 3) {
    const p = map[out[t]], q = map[out[t + 1]], r = map[out[t + 2]];
    if (p !== q && q !== r && p !== r) tris2.push(p, q, r);
  }
  return { points: welded, tris: tris2 };
}

/** Weld points closer than `tol` in x, y (the top is a height field: one point per x, y). Returns the new index of each
 *  input point, the kept points' xyz (the FIRST point at a spot wins: put the exact grid points first). */
function weldXY(points, tol) {
  const cells = new Map(), out = [], map = new Int32Array(points.length / 3);
  const k = (i, j) => `${i},${j}`;
  for (let p = 0; p < points.length / 3; p++) {
    const x = points[p * 3], y = points[p * 3 + 1];
    const ci = Math.round(x / tol), cj = Math.round(y / tol);
    let hit = -1;
    for (let di = -1; di <= 1 && hit < 0; di++) for (let dj = -1; dj <= 1 && hit < 0; dj++) {
      const list = cells.get(k(ci + di, cj + dj));
      if (list) for (const q of list) if (Math.abs(out[q * 3] - x) <= tol && Math.abs(out[q * 3 + 1] - y) <= tol) { hit = q; break; }
    }
    if (hit < 0) {
      hit = out.length / 3;
      out.push(x, y, points[p * 3 + 2]);
      const key = k(ci, cj);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(hit);
    }
    map[p] = hit;
  }
  return { map, points: out };
}

/** Split every open edge that has another open-boundary point lying on it (a T-junction: a clipped piece split the edge
 *  its neighbour kept whole), until none is left. Mutates nothing: returns the new triangle list. */
function splitTJunctions(points, tris, tol, cellIn) {
  let cur = tris;
  for (let pass = 0; pass < 8; pass++) {
    const open = openEdges(cur);
    if (!open.length) return cur;
    const onBoundary = new Set();
    for (const [a, b] of open) { onBoundary.add(a); onBoundary.add(b); }
    const cells = new Map(), key = (i, j) => `${i},${j}`;
    for (const v of onBoundary) {
      const kk = key(Math.floor(points[v * 3] / cellIn), Math.floor(points[v * 3 + 1] / cellIn));
      if (!cells.has(kk)) cells.set(kk, []);
      cells.get(kk).push(v);
    }
    const splits = new Map(); // triangle offset -> { e, on: [{ v, s }] }
    for (const [a, b, t, e] of open) {
      const ax = points[a * 3], ay = points[a * 3 + 1], bx = points[b * 3], by = points[b * 3 + 1];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      if (!(l2 > 0)) continue;
      const len = Math.sqrt(l2), on = [];
      for (let i = Math.floor(Math.min(ax, bx) / cellIn) - 1; i <= Math.floor(Math.max(ax, bx) / cellIn) + 1; i++) {
        for (let j = Math.floor(Math.min(ay, by) / cellIn) - 1; j <= Math.floor(Math.max(ay, by) / cellIn) + 1; j++) {
          for (const v of cells.get(key(i, j)) || []) {
            if (v === a || v === b) continue;
            const px = points[v * 3] - ax, py = points[v * 3 + 1] - ay;
            const s = (px * dx + py * dy) / l2;
            if (!(s > tol / len && s < 1 - tol / len)) continue;
            if (Math.abs(px * dy - py * dx) / len > tol) continue;
            on.push({ v, s });
          }
        }
      }
      if (on.length) splits.set(t, { e, on: on.sort((p, q) => p.s - q.s) });
    }
    if (!splits.size) return cur;
    const next = [];
    for (let t = 0; t < cur.length; t += 3) {
      const sp = splits.get(t);
      if (!sp) { next.push(cur[t], cur[t + 1], cur[t + 2]); continue; }
      const a = cur[t + sp.e], b = cur[t + (sp.e + 1) % 3], c = cur[t + (sp.e + 2) % 3];
      const chain = [a, ...sp.on.map((o) => o.v), b];
      for (let m = 0; m < chain.length - 1; m++) next.push(chain[m], chain[m + 1], c);
    }
    cur = next;
  }
  return cur;
}

/** Below this, twice a triangle's x, y area is none (frame-mesh.js's own clip threshold). */
const FLAT_AREA2 = 1e-14;

/**
 * The trimmed top: the grid's top triangles through the view's trim (trimPanelToSpec), the clipped pieces welded onto the
 * grid points, degenerate triangles dropped, T-junctions split. Returns { points (xyz), tris }.
 * A triangle with no x, y area is dropped too (the top is a height field: it carries no surface). MEASURED (a 4 x 6 board,
 * template_9 at 0.1 in, template_6 at 0.1 in): an outline line lying ON a grid line leaves the ear-clipped rim a
 * collinear sliver along it; kept, it paired the outline's real edge with its own reverse, so no wall was laid there and
 * the STL was not closed (4 to 8 open edges). Dropped, the T-junction split below closes the top.
 */
function trimmedTop(field, nx, nz, W, H, spec) {
  const { pos, indices } = field;
  const { kept, rim } = trimPanelToSpec(pos, indices, { W, H, nx, nz }, spec, {}, undefined, { remember: false }); // reads the view's trim plan, never keeps its own
  // grid points first (exact), then the rim's
  const n = nx * nz, all = new Float64Array(pos.length + rim.position.length);
  all.set(pos, 0);
  all.set(rim.position, pos.length);
  const { map, points } = weldXY(all, WELD_TOL_IN);
  const tris = [];
  const area2 = (a, b, c) => (points[b * 3] - points[a * 3]) * (points[c * 3 + 1] - points[a * 3 + 1]) - (points[c * 3] - points[a * 3]) * (points[b * 3 + 1] - points[a * 3 + 1]);
  const push = (a, b, c) => { if (a !== b && b !== c && a !== c && Math.abs(area2(a, b, c)) >= FLAT_AREA2) tris.push(a, b, c); };
  for (let t = 0; t < kept.length; t += 3) push(map[kept[t]], map[kept[t + 1]], map[kept[t + 2]]);
  for (let t = 0; t < rim.index.length; t += 3) push(map[n + rim.index[t]], map[n + rim.index[t + 1]], map[n + rim.index[t + 2]]);
  const cell = Math.min(W / Math.max(1, nx - 1), H / Math.max(1, nz - 1));
  return { points, tris: splitTJunctions(points, tris, WELD_TOL_IN, cell) };
}

/** The Thicken back the 3D view draws: one point per grid point (thickenData.offsetPts). */
const backGrid = (field, offsetPts, count) => Float64Array.from(offsetPts.subarray ? offsetPts.subarray(0, count * 3) : offsetPts.slice(0, count * 3));

/**
 * The STL's solid, in inches, z up (the 3D view's world). `input`:
 *   heights, nx, nz, widthIn, heightIn -- lastResult's grid (at the EXPORT resolution: main/export-flow.js)
 *   offsetPts  -- lastResult.thickenData.offsetPts, or null (Thicken off)
 *   frameSpec  -- the frame's 3D spec (editor-frame-profile.js frameSolidSpec) or null (no frame: the whole board)
 * Returns { positions (Float64Array xyz), index (triples), volume (in^3, > 0), triangles }.
 */
export function buildStlSolid({ heights, nx, nz, widthIn: W, heightIn: H, offsetPts = null, frameSpec = null }) {
  const count = nx * nz;
  const field = buildHeightField(heights, nx, nz, W, H);
  const hasBack = !!(offsetPts && offsetPts.length >= count * 3);
  let solid;
  if (!hasBack) {
    // Thicken off: the stock between z = 0 and the top -- the top (trimmed) cut at the stock bottom, the back flat at 0
    let top = { points: Float64Array.from(field.pos), tris: field.indices };
    if (frameSpec) top = trimmedTop(field, nx, nz, W, H, frameSpec);
    top = clipAboveStockBottom(top.points, top.tris);
    const m = top.points.length / 3, bottom = new Float64Array(m * 3);
    for (let v = 0; v < m; v++) { bottom[v * 3] = top.points[v * 3]; bottom[v * 3 + 1] = top.points[v * 3 + 1]; bottom[v * 3 + 2] = Math.min(0, top.points[v * 3 + 2]); }
    solid = closeShell(top.points, bottom, top.tris);
  } else {
    const back = backGrid(field, offsetPts, count);
    const full = closeShell(field.pos, back, field.indices);
    solid = full;
    if (frameSpec) {
      const { points, tris } = trimmedTop(field, nx, nz, W, H, frameSpec);
      // the back under each top point, read from the DRAWN untrimmed solid's back side (its back caps + walls), as the
      // view's frame-panel-wall does: the lowest hit when the back lies under the top, the highest when above (Thicken up)
      let zTop = 0, zBack = 0;
      for (let k = 0; k < count; k++) { zTop += field.pos[k * 3 + 2]; zBack += back[k * 3 + 2]; }
      const below = zBack <= zTop;
      const surf = panelSurface(full.positions, full.index.slice(full.topTris * 3), W, H, nx, nz);
      const m = points.length / 3, top = Float64Array.from(points), bottom = new Float64Array(m * 3);
      for (let v = 0; v < m; v++) {
        const x = top[v * 3], y = top[v * 3 + 1];
        const hit = surf.at(x, y);
        bottom[v * 3] = x; bottom[v * 3 + 1] = y;
        bottom[v * 3 + 2] = hit ? (below ? hit.lo.z : hit.hi.z) : _gridBilinear(back, nx, nz, W, H, x, y);
      }
      solid = closeShell(top, bottom, tris);
    }
  }
  let volume = signedVolume(solid.positions, solid.index);
  if (volume < 0) {
    for (let t = 0; t < solid.index.length; t += 3) { const s = solid.index[t + 1]; solid.index[t + 1] = solid.index[t + 2]; solid.index[t + 2] = s; }
    volume = -volume;
  }
  return { positions: solid.positions, index: solid.index, volume, triangles: solid.index.length / 3 };
}

/** z of the back grid at (x, y) by the grid's own parameters (the fallback where no drawn back face is found). */
function _gridBilinear(back, nx, nz, W, H, x, y) {
  const fi = Math.max(0, Math.min(nx - 1, ((x + W / 2) / W) * (nx - 1))), fj = Math.max(0, Math.min(nz - 1, ((y + H / 2) / H) * (nz - 1)));
  const i = Math.min(nx - 2, Math.floor(fi)), j = Math.min(nz - 2, Math.floor(fj)), u = fi - i, v = fj - j;
  const z = (ii, jj) => back[(jj * nx + ii) * 3 + 2];
  return (1 - u) * (1 - v) * z(i, j) + u * (1 - v) * z(i + 1, j) + (1 - u) * v * z(i, j + 1) + u * v * z(i + 1, j + 1);
}

/** Binary STL bytes of `solid` (buildStlSolid), turned to `orientation` ('z-up' | 'y-up', COORD_SYSTEM.transformPoint --
 *  the STEP's own mapping) and scaled to `units` (STL_UNITS). Each point is transformed once, so a shared point is the
 *  same float32 in every triangle that uses it. */
export function writeBinaryStl(solid, { orientation = 'z-up', units = STL_UNITS_DEFAULT, header = 'B-Spline Generator STL' } = {}) {
  const s = stlScale(units);
  const { positions, index } = solid;
  const nv = positions.length / 3, nt = index.length / 3;
  const p = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const [x, y, z] = COORD_SYSTEM.transformPoint(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2], orientation);
    p[v * 3] = x * s; p[v * 3 + 1] = y * s; p[v * 3 + 2] = z * s;
  }
  const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  const head = String(header).slice(0, 80);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = index[t * 3] * 3, b = index[t * 3 + 1] * 3, c = index[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (const q of [a, b, c]) { o += 12; dv.setFloat32(o, p[q], true); dv.setFloat32(o + 4, p[q + 1], true); dv.setFloat32(o + 8, p[q + 2], true); }
    o += 12;
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}

/** A binary STL read back: { header, count, triangles (9 floats each), normals (3 each) }; throws when the byte length
 *  does not match its triangle count. */
export function parseBinaryStl(buffer) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 84) throw new Error(`STL too short: ${buffer.byteLength} bytes`);
  let header = '';
  for (let i = 0; i < 80; i++) { const c = dv.getUint8(i); if (!c) break; header += String.fromCharCode(c); }
  const count = dv.getUint32(80, true);
  if (buffer.byteLength !== 84 + count * 50) throw new Error(`STL size ${buffer.byteLength} != 84 + 50 x ${count}`);
  const triangles = new Float32Array(count * 9), normals = new Float32Array(count * 3);
  for (let t = 0, o = 84; t < count; t++, o += 50) {
    for (let k = 0; k < 3; k++) normals[t * 3 + k] = dv.getFloat32(o + k * 4, true);
    for (let k = 0; k < 9; k++) triangles[t * 9 + k] = dv.getFloat32(o + 12 + k * 4, true);
  }
  return { header, count, triangles, normals };
}

/** The STL's file name: the project's name (none: 'B-Spline'), characters a file name cannot hold replaced, + '.stl'. */
export function stlFileName(projectName) {
  return downloadName('', 'stl', projectName, 'B-Spline.stl'); // core/download-name.js: the one file-name rule
}
