/**
 * frame-mesh.js — FB-APP S3 (F7), design §3.4: the 3D preview trims the
 * carved panel to the frame's cut profile and shows the frame bars in wood.
 *
 * ONE outline source: the spec is built by editor-frame-profile.js from the
 * generated frame definition (the same one the editor profile and the Fusion
 * build read). Everything here is plain geometry on flat arrays (testable
 * without WebGL); the THREE wrappers at the bottom only wrap those arrays.
 *
 * World mapping (MEASURED, drape-svg.js DRAPE_TEXTURE_FLIPY): editor/SVG
 * (x, y-down from the top) -> world (x - W/2, H/2 - y), z up.
 *
 * Trim (exact since F8): panel triangles wholly inside the outline stay in the
 * panel index (the drape overlay shares that geometry, so it is trimmed too);
 * the triangles the outline crosses are clipped to it into a separate rim mesh
 * (every attribute interpolated), so the panel ends exactly on the outline.
 * A wall runs along the outline from the underside to the top, in the
 * panel's own colours (as the panel's own side walls are).
 * Bars: the ring between the outline and the frame's inner edge, as a quad
 * strip between CORRESPONDING samples of the two (same primitive topology,
 * same fractions), extruded straight (no taper) from frame-bottom z up to the
 * panel underside. The corner correspondences are the miter lines.
 * Heights (F8 BLOCKER) come from the DRAWN panel triangles (panelSurface),
 * never from the grid arrays: the thickened underside is offset along the
 * surface normal, so its vertices are not on the x,y grid.
 */
import { perfStage } from '../perf-stage.js';
import { FRAME_COLORS } from '../color-utils.js';
import { rectContains, rectToPrimitives } from '../inset-window.js';
import { pointInPolygon, earClip } from '../polygon.js';

/** Sample a closed primitive loop (editor coords) at fixed fractions per
 *  primitive, so two loops of the same topology correspond point-for-point. */
export function sampleOutline(primitives, arcSteps = 12) {
  const pts = [];
  for (const p of primitives) {
    if (p.type === 'L') { pts.push({ x: p.p0.x, y: p.p0.y }); continue; }
    for (let k = 0; k < arcSteps; k++) {
      const th = p.theta1 + (p.dTheta * k) / arcSteps;
      pts.push({ x: p.cx + p.rx * Math.cos(th), y: p.cy + p.ry * Math.sin(th) });
    }
  }
  return pts;
}

const _primLength = (p) => (p.type === 'L'
  ? Math.hypot(p.p1.x - p.p0.x, p.p1.y - p.p0.y)
  : Math.abs(p.dTheta) * p.rx);
const _primPoint = (p, t) => (p.type === 'L'
  ? { x: p.p0.x + (p.p1.x - p.p0.x) * t, y: p.p0.y + (p.p1.y - p.p0.y) * t }
  : { x: p.cx + p.rx * Math.cos(p.theta1 + p.dTheta * t), y: p.cy + p.ry * Math.sin(p.theta1 + p.dTheta * t) });

/** The number of steps samplePairedOutlines lays along one primitive pair (one place: frameLoopPieces reads it too). */
const _pairedSteps = (po, pi, maxStep) => Math.max(1, Math.ceil(Math.max(_primLength(po), _primLength(pi)) / maxStep));

/**
 * F7 AMEND (Fred: the bar top must meet the SCULPTED underside): sample two
 * loops of the same topology with the SAME number of steps per primitive pair,
 * each step no longer than `maxStep` (the terrain cell), so a bar top vertex
 * exists at least every cell along the ring and can follow the underside.
 */
export function samplePairedOutlines(outerPrims, innerPrims, maxStep) {
  if (outerPrims.length !== innerPrims.length) throw new Error('samplePairedOutlines: topologies differ');
  const outer = [], inner = [];
  outerPrims.forEach((po, i) => {
    const pi = innerPrims[i];
    const n = _pairedSteps(po, pi, maxStep);
    for (let k = 0; k < n; k++) { outer.push(_primPoint(po, k / n)); inner.push(_primPoint(pi, k / n)); }
  });
  return { outer, inner };
}

export const toWorld = (pts, W, H) => pts.map((p) => ({ x: p.x - W / 2, y: H / 2 - p.y }));

// pointInPolygon(x, y, poly): core/polygon.js (moved there verbatim, re-exported here for every caller)
export { pointInPolygon, earClip };

/** pointInPolygon for MANY points against one polygon -- the same answer, measured byte-identical (frame-clip-identical
 *  test): an edge toggles only when min(a.y, b.y) <= y < max(a.y, b.y), so each y-band lists every edge that can
 *  toggle there, and the per-edge test is the same expression (parity does not depend on order). The clip's slowest
 *  step was this test against the whole outline for every panel vertex. */
export function polygonPointTester(poly) {
  const n = poly.length;
  let y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const bands = Math.max(1, Math.ceil(n / 4)), h = (y1 - y0) / bands || 1;
  const band = (y) => Math.min(bands - 1, Math.max(0, Math.floor((y - y0) / h)));
  const lists = Array.from({ length: bands }, () => []);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const lo = Math.min(poly[i].y, poly[j].y), hi = Math.max(poly[i].y, poly[j].y);
    for (let k = band(lo); k <= band(hi); k++) lists[k].push(i, j);
  }
  return (x, y) => {
    if (!(y >= y0 && y < y1)) return false; // no edge can straddle y
    const l = lists[band(y)];
    let inside = false;
    for (let m = 0; m < l.length; m += 2) {
      const a = poly[l[m]], b = poly[l[m + 1]];
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
}

/**
 * The DRAWN panel surface at (x, y): every panel triangle above/below that
 * point (bucketed by grid cell), `lo` = the lowest (the underside, or the
 * panel's slanted side wall where the offset underside pulled in), `hi` = the
 * highest (the top). Each hit carries its triangle and barycentric weights so
 * any attribute can be read at that point (lerpAttr). Zero-area (vertical)
 * triangles have no height at a point and are skipped.
 */
export function panelSurface(positions, index, W, H, nx, nz) {
  const cw = W / Math.max(1, nx - 1), ch = H / Math.max(1, nz - 1);
  const ci = (x) => Math.floor((x + W / 2) / cw), cj = (y) => Math.floor((y + H / 2) / ch);
  const P = positions, E = 1e-9, nt = index.length / 3;
  // each triangle's cell box, then the cells' triangle lists as one flat array (count, then fill in triangle order)
  const box = new Int32Array(nt * 4), xy = new Float64Array(nt * 4);
  let gi0 = Infinity, gi1 = -Infinity, gj0 = Infinity, gj1 = -Infinity;
  for (let f = 0, t = 0; f < nt; f++, t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const i0 = ci(Math.min(P[a], P[b], P[c]) - E), i1 = ci(Math.max(P[a], P[b], P[c]) + E);
    const j0 = cj(Math.min(P[a + 1], P[b + 1], P[c + 1]) - E), j1 = cj(Math.max(P[a + 1], P[b + 1], P[c + 1]) + E);
    box[4 * f] = i0; box[4 * f + 1] = i1; box[4 * f + 2] = j0; box[4 * f + 3] = j1;
    const x0 = Math.min(P[a], P[b], P[c]), x1 = Math.max(P[a], P[b], P[c]), y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]), y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    const m = 1e-6 * (x1 - x0 + y1 - y0) + 1e-12; // a hit within the 1e-7 barycentric tolerance lies far inside this
    xy[4 * f] = x0 - m; xy[4 * f + 1] = x1 + m; xy[4 * f + 2] = y0 - m; xy[4 * f + 3] = y1 + m;
    if (i0 < gi0) gi0 = i0; if (i1 > gi1) gi1 = i1; if (j0 < gj0) gj0 = j0; if (j1 > gj1) gj1 = j1;
  }
  const gw = nt ? gi1 - gi0 + 1 : 0, gh = nt ? gj1 - gj0 + 1 : 0;
  const start = new Int32Array(gw * gh + 1);
  for (let f = 0; f < nt; f++) for (let i = box[4 * f]; i <= box[4 * f + 1]; i++) for (let j = box[4 * f + 2]; j <= box[4 * f + 3]; j++) start[(i - gi0) * gh + (j - gj0) + 1]++;
  for (let k = 0; k < gw * gh; k++) start[k + 1] += start[k];
  const fill = start.slice(0, gw * gh), tris = new Int32Array(start[gw * gh]);
  for (let f = 0; f < nt; f++) for (let i = box[4 * f]; i <= box[4 * f + 1]; i++) for (let j = box[4 * f + 2]; j <= box[4 * f + 3]; j++) tris[fill[(i - gi0) * gh + (j - gj0)]++] = 3 * f;
  const missesBox = (t, x, y) => { const q = (t / 3) * 4; return x < xy[q] || x > xy[q + 1] || y < xy[q + 2] || y > xy[q + 3]; };
  return {
    // 2026-10-09 (seat A): the frame bars ask this ~16k times a rebuild; the candidates' hits are compared as
    // numbers and only the winning lo / hi become objects (the same object when one hit is both, as before).
    at(x, y) {
      let loT = -1, loU = 0, loV = 0, loW = 0, loZ = 0, hiT = -1, hiU = 0, hiV = 0, hiW = 0, hiZ = 0;
      const i = ci(x) - gi0, j = cj(y) - gj0;
      if (!(i >= 0 && i < gw && j >= 0 && j < gh)) return null;
      for (let r = start[i * gh + j], r1 = start[i * gh + j + 1]; r < r1; r++) {
        const t = tris[r];
        if (missesBox(t, x, y) || !_baryInto(P, index, t, x, y, 1e-7, _hit)) continue;
        if (loT < 0 || _hit.z < loZ) { loT = t; loU = _hit.u; loV = _hit.v; loW = _hit.w; loZ = _hit.z; }
        if (hiT < 0 || _hit.z > hiZ) { hiT = t; hiU = _hit.u; hiV = _hit.v; hiW = _hit.w; hiZ = _hit.z; }
      }
      if (loT < 0) return null;
      const lo = { t: loT, u: loU, v: loV, w: loW, z: loZ };
      return { lo, hi: hiT === loT ? lo : { t: hiT, u: hiU, v: hiV, w: hiW, z: hiZ } };
    },
    /** at(x, y).lo.z without the hit objects; throws where at() finds nothing (as reading .lo of its null did). */
    loZ(x, y) {
      let found = false, loZ = 0;
      const i = ci(x) - gi0, j = cj(y) - gj0;
      if (i >= 0 && i < gw && j >= 0 && j < gh) {
        for (let r = start[i * gh + j], r1 = start[i * gh + j + 1]; r < r1; r++) {
          const t = tris[r];
          if (missesBox(t, x, y) || !_baryInto(P, index, t, x, y, 1e-7, _hit)) continue;
          if (!found || _hit.z < loZ) { found = true; loZ = _hit.z; }
        }
      }
      if (!found) throw new TypeError(`panelSurface: no panel surface at (${x}, ${y})`);
      return loZ;
    },
  };
}

/** baryHit's arithmetic, written into `out` ({u, v, w, z}); false if outside or zero-area. */
function _baryInto(P, index, t, x, y, tol, out) {
  const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
  const d = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]);
  if (Math.abs(d) < 1e-14) return false;
  const u = ((P[b + 1] - P[c + 1]) * (x - P[c]) + (P[c] - P[b]) * (y - P[c + 1])) / d;
  const v = ((P[c + 1] - P[a + 1]) * (x - P[c]) + (P[a] - P[c]) * (y - P[c + 1])) / d;
  const w = 1 - u - v;
  if (u < -tol || v < -tol || w < -tol) return false;
  out.u = u; out.v = v; out.w = w; out.z = u * P[a + 2] + v * P[b + 2] + w * P[c + 2];
  return true;
}
const _hit = { u: 0, v: 0, w: 0, z: 0 };

/** Barycentric hit of triangle `t` (offset into `index`) at (x, y), with its z; null if outside or zero-area. */
export function baryHit(P, index, t, x, y, tol = 1e-7) {
  return _baryInto(P, index, t, x, y, tol, _hit) ? { t, u: _hit.u, v: _hit.v, w: _hit.w, z: _hit.z } : null;
}

/** Attribute `arr` (itemSize n) of `index`'s triangle at a hit's barycentric weights. */
export function lerpAttr(arr, n, index, h) {
  const a = index[h.t] * n, b = index[h.t + 1] * n, c = index[h.t + 2] * n, out = [];
  for (let k = 0; k < n; k++) out.push(h.u * arr[a + k] + h.v * arr[b + k] + h.w * arr[c + k]);
  return out;
}

const _area2 = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; } return s; };

/**
 * triangle ∩ polygon (Weiler-Atherton against a convex clip): the CCW polygon
 * `poly` is walked; each run of it inside the CCW triangle `tri` is a chain
 * from an entry to an exit point on the triangle's boundary; every region is
 * closed by going from a chain's exit CCW along the triangle to the next entry.
 * Returns simple CCW loops (one per separate piece; a concave outline can
 * enter one triangle twice). No crossing: the whole triangle or nothing.
 */
function _trianglePolygonPieces(tri, poly, cand) {
  const n = poly.length;
  const planes = [0, 1, 2].map((e) => ({ A: tri[e], B: tri[(e + 1) % 3] }));
  const side = (pl, X) => (pl.B.x - pl.A.x) * (X.y - pl.A.y) - (pl.B.y - pl.A.y) * (X.x - pl.A.x);
  const perim = (e, X) => { // position along the triangle boundary, 0..3
    const { A, B } = planes[e], dx = B.x - A.x, dy = B.y - A.y;
    return e + Math.max(0, Math.min(1, ((X.x - A.x) * dx + (X.y - A.y) * dy) / (dx * dx + dy * dy)));
  };
  let start = -1;
  for (let k = 0; k < n && start < 0; k++) if (planes.some((pl) => side(pl, poly[k]) < 0)) start = k;
  if (start < 0) return [poly.slice()]; // the polygon lies inside the triangle
  // T6 TAB TOP: `exitAtStart` -- an OPEN chain that leaves exactly at a segment's start (a polygon vertex ON the
  // triangle's boundary where the outline turns back out: a reflex vertex on a triangle edge, e.g. 7x9 at 0.05 in
  // cells) exits there. The plain walk skips such a segment ("only touching"); that is harmless when the chain
  // closes further on (every convex corner of Templates 1-5, walked exactly as before), but at a reflex vertex the
  // chain never closed and the whole triangle was lost to the centroid test. So the walk is redone with the rule
  // only when the plain one leaves a chain open.
  // A segment whose bounding box misses the triangle's is outside it: the walk skips it without the clip (the cost
  // MEASURED: the whole outline was clipped against every crossed triangle -- the frame-3d-sweep's slowest step). Not
  // while an exitAtStart chain is open: that rule reads a start point on an edge's LINE, which may lie off the box.
  const bx0 = Math.min(tri[0].x, tri[1].x, tri[2].x), bx1 = Math.max(tri[0].x, tri[1].x, tri[2].x);
  const by0 = Math.min(tri[0].y, tri[1].y, tri[2].y), by1 = Math.max(tri[0].y, tri[1].y, tri[2].y);
  // `cand` (optional): the segments that may touch the triangle's box (a superset of the ones the skip lets
  // through). The plain walk visits only those, in walk order -- every other one the skip would have passed over.
  const order = cand ? cand.map((k) => (k - start + n) % n).sort((p, q) => p - q) : null;
  const walk = (exitAtStart) => {
    const chains = [];
    let cur = null;
    const ms = order && !exitAtStart ? order : null;
    for (let s = 0, sn = ms ? ms.length : n; s < sn; s++) {
      const m = ms ? ms[s] : s;
      const P = poly[(start + m) % n], Q = poly[(start + m + 1) % n];
      if (!(exitAtStart && cur) && ((P.x < bx0 && Q.x < bx0) || (P.x > bx1 && Q.x > bx1) || (P.y < by0 && Q.y < by0) || (P.y > by1 && Q.y > by1))) continue;
      const d = { x: Q.x - P.x, y: Q.y - P.y };
      let te = 0, tx = 1, ee = -1, ex = -1, empty = false;
      planes.forEach((pl, e) => { // Cyrus-Beck
        const f0 = side(pl, P), fd = (pl.B.x - pl.A.x) * d.y - (pl.B.y - pl.A.y) * d.x;
        if (fd === 0) { if (f0 < 0) empty = true; return; }
        const t = -f0 / fd;
        // ties count: a chain may enter / leave exactly at a polygon vertex on the boundary
        if (fd > 0) { if (t >= te) { te = t; ee = e; } } else if (t <= tx) { tx = t; ex = e; }
      });
      if (empty || te >= tx) { // outside, or only touching the triangle at one point
        if (exitAtStart && cur && !empty && ex >= 0 && tx === 0) { cur.exit = perim(ex, P); chains.push(cur); cur = null; }
        continue;
      }
      const at = (t) => ({ x: P.x + d.x * t, y: P.y + d.y * t });
      if (ee >= 0 && !cur) { const X = at(te); cur = { entry: perim(ee, X), pts: [X] }; }
      if (!cur) continue;
      if (ex >= 0) { const X = at(tx); cur.pts.push(X); cur.exit = perim(ex, X); chains.push(cur); cur = null; } else cur.pts.push(Q);
    }
    return { chains, open: !!cur };
  };
  let { chains, open } = walk(false);
  if (open) ({ chains } = walk(true));
  // A chain lying ON the triangle's boundary with the polygon's interior on the
  // far side (the outline running along a triangle edge the other way) has no
  // area inside: every segment's left side is outside the triangle. Drop it.
  const strictlyIn = (X) => planes.every((pl) => side(pl, X) > 0);
  const live = chains.filter((c) => c.pts.some((p, i) => {
    const q = c.pts[i + 1];
    if (!q) return false;
    const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy);
    if (!(l > 0)) return false;
    const e = 1e-4 * l;
    return strictlyIn({ x: (p.x + q.x) / 2 - (dy / l) * e, y: (p.y + q.y) / 2 + (dx / l) * e });
  }));
  if (!live.length) return null; // no crossing: decided by the caller
  const fwd = (from, to) => ((to - from) % 3 + 3) % 3; // CCW distance along the boundary
  // T6 TAB TOP: a reflex vertex of the outline lying ON a triangle edge ends one chain and starts the next at the
  // SAME boundary point. At such a RIGHT turn, linking them straight through is right only when the outline turns
  // there before the triangle's boundary does (clockwise from the incoming direction reversed: the region stays on
  // the left); otherwise the two are separate pieces touching at that point, and the boundary walk goes on to the
  // next entry. A left turn (every corner of Templates 1-5) links straight through, as before.
  const dirOf = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); return l > 0 ? { x: dx / l, y: dy / l } : null; };
  const lastDir = (pts) => { for (let i = pts.length - 1; i > 0; i--) { const u = dirOf(pts[i - 1], pts[i]); if (u) return u; } return null; };
  const firstDir = (pts) => { for (let i = 1; i < pts.length; i++) { const u = dirOf(pts[0], pts[i]); if (u) return u; } return null; };
  const cw = (r, v) => { let a = (Math.atan2(r.y, r.x) - Math.atan2(v.y, v.x)) % (2 * Math.PI); if (a <= 0) a += 2 * Math.PI; return a; };
  const linkOk = (c, o) => {
    const din = lastDir(c.pts), dout = firstDir(o.pts), { A, B } = planes[Math.floor(c.exit) % 3], b = dirOf(A, B);
    if (!din || !dout || !b) return true;
    if (din.x * dout.y - din.y * dout.x >= 0) return true; // a left turn (a convex vertex of the CCW outline): as before
    const rev = { x: -din.x, y: -din.y };
    return cw(rev, dout) < cw(rev, b);
  };
  const reach = (c, o) => { const f = fwd(c.exit, o.entry); return f === 0 && o !== c && !linkOk(c, o) ? 3 : f; };
  const loops = [], used = new Set();
  for (const c0 of live) {
    if (used.has(c0)) continue;
    const loop = [];
    let c = c0;
    do {
      used.add(c);
      loop.push(...c.pts);
      let next = null;
      for (const o of live) if (!next || reach(c, o) < reach(c, next)) next = o;
      for (const v of [0, 1, 2].filter((v) => fwd(c.exit, v) > 0 && fwd(c.exit, v) < reach(c, next)).sort((u, v) => fwd(c.exit, u) - fwd(c.exit, v))) {
        loop.push(tri[v]);
      }
      c = next;
    } while (c !== c0 && !used.has(c));
    loops.push(loop);
  }
  return loops;
}

// Ear-clip a CCW polygon into triangles (index triples into `pts`): the ONE ear-clipper, core/polygon.js (shared with the STL crop's caps).
const _earClip = earClip;

/** Sutherland-Hodgman: convex `poly` (any winding) clipped to `inside(p)`; `cut(a,b)` interpolates the
 *  boundary crossing between two consecutive points where exactly one is inside. Winding is preserved. */
function _clipConvex(poly, inside, cut) {
  if (poly.length < 3) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = inside(cur), prevIn = inside(prev);
    if (curIn !== prevIn) out.push(cut(prev, cur));
    if (curIn) out.push(cur);
  }
  return out;
}

/** Twice the 3D area of the triangle (ia, ib, ic) of the flat xyz array `P`. */
function _area3x2(P, ia, ib, ic) {
  const a = ia * 3, b = ib * 3, c = ic * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/**
 * clipPanelToOutline's `walls` cut of a (near-)vertical triangle (ia, ib, ic) against the CCW outline `S`: its x, y
 * footprint is (nearly) a segment, so the outline cuts it along vertical lines. The segment's crossings with the
 * outline's candidate edges `cand` split it into spans, each inside or out (its midpoint, `inPoly`); the triangle is
 * clipped (Sutherland-Hodgman, _clipConvex) to the slab of every inside span. Returns true = wholly inside (keep it),
 * null = wholly outside, else the convex pieces: points { p: [x, y, z], h: { u, v, w } } (barycentric in the source
 * triangle, in its own order, so each piece winds as the source does).
 */
function _wallPieces(P, ia, ib, ic, S, cand, inPoly) {
  const V = [ia, ib, ic].map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  let ux = 0, uy = 0, best = 0;
  for (let e = 0; e < 3; e++) {
    const dx = V[(e + 1) % 3][0] - V[e][0], dy = V[(e + 1) % 3][1] - V[e][1], l = Math.hypot(dx, dy);
    if (l > best) { best = l; ux = dx / l; uy = dy / l; }
  }
  const cxy = [(V[0][0] + V[1][0] + V[2][0]) / 3, (V[0][1] + V[1][1] + V[2][1]) / 3];
  if (!(best > 1e-12)) return inPoly(cxy[0], cxy[1]) ? true : null; // a sliver standing on one x, y point
  const ox = V[0][0], oy = V[0][1];
  const s = V.map((v) => (v[0] - ox) * ux + (v[1] - oy) * uy);
  const s0 = Math.min(...s), s1 = Math.max(...s), L = s1 - s0;
  const x0 = ox + s0 * ux, y0 = oy + s0 * uy, dx = L * ux, dy = L * uy;
  const cuts = [s0, s1];
  for (const k of cand) {
    const A = S[k], B = S[(k + 1) % S.length], ex = B.x - A.x, ey = B.y - A.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-18) continue; // parallel: the spans' midpoints decide
    const t = ((A.x - x0) * ey - (A.y - y0) * ex) / den, v = ((A.x - x0) * dy - (A.y - y0) * dx) / den;
    if (t > 0 && t < 1 && v >= 0 && v <= 1) cuts.push(s0 + t * L);
  }
  cuts.sort((p, q) => p - q);
  const spans = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (!(b - a > 1e-12 * (L + 1))) continue;
    const m = (a + b) / 2;
    if (!inPoly(ox + m * ux, oy + m * uy)) continue;
    if (spans.length && Math.abs(spans[spans.length - 1][1] - a) <= 1e-12 * (L + 1)) spans[spans.length - 1][1] = b;
    else spans.push([a, b]);
  }
  if (!spans.length) return null;
  if (spans.length === 1 && spans[0][0] <= s0 && spans[0][1] >= s1) return true;
  const tri = V.map((p, i) => ({ s: s[i], w: [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0] }));
  const at = (lim) => (a, b) => { const f = (lim - a.s) / (b.s - a.s); return { s: lim, w: a.w.map((x, i) => x + (b.w[i] - x) * f) }; };
  const pieces = [];
  for (const [lo, hi] of spans) {
    const piece = _clipConvex(_clipConvex(tri, (q) => q.s >= lo, at(lo)), (q) => q.s <= hi, at(hi));
    if (piece.length < 3) continue;
    pieces.push(piece.map(({ w }) => ({
      p: [0, 1, 2].map((k) => w[0] * V[0][k] + w[1] * V[1][k] + w[2] * V[2][k]),
      h: { u: w[0], v: w[1], w: w[2] },
    })));
  }
  return pieces.length ? pieces : null;
}

/** One _wallPieces piece into clipPanelToOutline's `rim`: a fan (convex, the source's winding), attributes interpolated. */
function _pushWallPiece(rim, names, attrs, index, t, piece) {
  const base = rim.position.length / 3;
  for (const { p, h } of piece) {
    rim.position.push(p[0], p[1], p[2]);
    for (const nm of names) rim[nm].push(...lerpAttr(attrs[nm].array, attrs[nm].itemSize, index, { t, u: h.u, v: h.v, w: h.w }));
  }
  for (let i = 1; i + 1 < piece.length; i++) rim.index.push(base, base + i, base + i + 1);
}

/**
 * T82 item 3 (Fred: the hole's edge was JAGGED -- whole-triangle centroid culling left it wherever a
 * terrain triangle happened to straddle the rectangle, a staircase the shape of the terrain grid): convex
 * `poly` (a CCW triangle here) minus axis-aligned `rect`, as 0-4 convex polygons covering everything
 * outside the rect. Four sequential half-plane clips, each peeling one stripe (left of x1, right of x2,
 * below y1, above y2) off whatever is left; what remains after all four is inside the rect on every axis
 * -- i.e. the hole itself -- and is dropped. This sidesteps the "polygon with a hole" problem entirely
 * (never needed when the pieces are returned separately instead of as one loop), so it is exact even when
 * the rect sits fully inside `poly` with no shared edge.
 */
function _polyMinusRect(poly, rect) {
  const pieces = [];
  const atX = (x) => (a, b) => ({ x, y: a.y + (b.y - a.y) * ((x - a.x) / (b.x - a.x)) });
  const atY = (y) => (a, b) => ({ x: a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y)), y });
  let rest = poly;
  const left = _clipConvex(rest, (p) => p.x < rect.x1, atX(rect.x1));
  if (left.length >= 3) pieces.push(left);
  rest = _clipConvex(rest, (p) => p.x >= rect.x1, atX(rect.x1));
  const right = _clipConvex(rest, (p) => p.x > rect.x2, atX(rect.x2));
  if (right.length >= 3) pieces.push(right);
  rest = _clipConvex(rest, (p) => p.x <= rect.x2, atX(rect.x2));
  const below = _clipConvex(rest, (p) => p.y < rect.y1, atY(rect.y1));
  if (below.length >= 3) pieces.push(below);
  rest = _clipConvex(rest, (p) => p.y >= rect.y1, atY(rect.y1));
  const above = _clipConvex(rest, (p) => p.y > rect.y2, atY(rect.y2));
  if (above.length >= 3) pieces.push(above);
  return pieces;
}

/**
 * Exact trim of the panel to `poly` (world, closed). Triangles wholly inside
 * stay (`kept`, indices into the panel); the ones the outline crosses become
 * `rim` geometry: triangle ∩ polygon, re-triangulated with the source winding,
 * each new vertex's z and attributes (`attrs`: {name: {array, itemSize}})
 * interpolated in its source triangle. A zero-area (vertical) triangle has no
 * area to clip: it is kept whole when its centroid is inside.
 * `opts.walls` (the STL ghost, core/stl/ghost-trim.js; Fred 2026-12-27 "Stl are sticking out of frame and aren't cut"):
 * a (near-)vertical triangle -- its x, y area under WALL_FLAT_RATIO of its own 3D area -- is cut too, at the outline's
 * crossings of its x, y line (the parts of that line inside the outline, each one a vertical slab), every new vertex
 * interpolated in the triangle's own plane. Off (the terrain, the STEP / STL downloads): exactly as before.
 */
export const WALL_FLAT_RATIO = 1e-6;
// BRICKS SPEED (Fred 2026-12-28; MEASURED, phone rig CPU x4: every brick edit that moved a height re-clipped the whole panel to
// the frame outline -- frame:trim 100-230 ms of the 3D update -- though the outline had not moved and the panel's top grid
// keeps its x, y): each triangle's trim DECISION (dropped, kept whole, or cut into which pieces) reads only its three
// vertices' x, y and the outline (+ the search cell); z and the attributes are read only when a piece's corners are written.
// A trim (no walls: those read z, _area3x2) with the same outline and cell as one of the last CLIP_PLAN_SIZE remembers each
// triangle's decision; a triangle whose vertex ids and their x, y are the same as then (compared value by value, never
// hashed) takes it again, and its pieces' corners go through the very same baryHit / lerpAttr calls on today's z and
// attributes, in the same order -- the same output, bit for bit. A moved vertex (the thickened underside follows the
// surface normal) is decided again, as before.
// review R3: only the 3D view's trim is remembered (a plan holds the whole panel's x, y and pieces: an STL download's, at
// its finer grid, was kept for the session); the download reads the view's plan, never stores its own
const CLIP_PLAN_SIZE = 1;
const _clipPlans = []; // [{ poly, cell, xy, index, out }], the newest last; out[t / 3]: 0 dropped | 1 kept | [{ piece, faces }]
function _samePolyCell(e, poly, cell) {
  if (!Object.is(e.cell, cell) || e.poly.length !== poly.length * 2) return false;
  for (let k = 0; k < poly.length; k++) if (!Object.is(e.poly[2 * k], poly[k].x) || !Object.is(e.poly[2 * k + 1], poly[k].y)) return false;
  return true;
}
/** Tests: forget the remembered trim decisions / how many are remembered. */
export function _forgetClipPlans() { _clipPlans.length = 0; }
export function _clipPlanCount() { return _clipPlans.length; }

export function clipPanelToOutline(positions, index, poly, attrs = {}, cell = 0.1, opts = {}) {
  const plan = opts.walls ? null : _clipPlans.find((e) => _samePolyCell(e, poly, cell)) || null;
  const outs = opts.walls || opts.remember === false ? null : new Array(index.length / 3).fill(0); // remember: false = read only
  const P = positions, n = poly.length;
  const inside = new Int8Array(P.length / 3).fill(-1);
  const inPoly = polygonPointTester(poly);
  const isIn = (v) => (inside[v] < 0 ? (inside[v] = inPoly(P[v * 3], P[v * 3 + 1]) ? 1 : 0) : inside[v]) === 1;
  const subjectCCW = _area2(poly) > 0 ? poly : poly.slice().reverse(), S = subjectCCW;
  // the outline's segments (of the CCW subject the walk reads) bucketed by cell, one flat grid over the outline's
  // cells: finds the triangles it crosses, and the segments each crossed triangle's walk needs to look at
  const cx = (x) => Math.floor(x / cell);
  let gi0 = Infinity, gi1 = -Infinity, gj0 = Infinity, gj1 = -Infinity;
  for (const p of poly) { gi0 = Math.min(gi0, cx(p.x)); gi1 = Math.max(gi1, cx(p.x)); gj0 = Math.min(gj0, cx(p.y)); gj1 = Math.max(gj1, cx(p.y)); }
  const gw = n ? gi1 - gi0 + 1 : 0, gh = n ? gj1 - gj0 + 1 : 0;
  const segCells = (k, each) => {
    const a = S[k], b = S[(k + 1) % n];
    for (let i = cx(Math.min(a.x, b.x)); i <= cx(Math.max(a.x, b.x)); i++) for (let j = cx(Math.min(a.y, b.y)); j <= cx(Math.max(a.y, b.y)); j++) each((i - gi0) * gh + (j - gj0));
  };
  const start = new Int32Array(gw * gh + 1);
  for (let k = 0; k < n; k++) segCells(k, (c) => start[c + 1]++);
  for (let c = 0; c < gw * gh; c++) start[c + 1] += start[c];
  const fill = start.slice(0, gw * gh), segs = new Int32Array(start[gw * gh]);
  for (let k = 0; k < n; k++) segCells(k, (c) => { segs[fill[c]++] = k; });
  const crossed = (x0, x1, y0, y1) => {
    for (let i = Math.max(cx(x0), gi0), ie = Math.min(cx(x1), gi1); i <= ie; i++) for (let j = Math.max(cx(y0), gj0), je = Math.min(cx(y1), gj1); j <= je; j++) {
      for (let r = start[(i - gi0) * gh + (j - gj0)], r1 = start[(i - gi0) * gh + (j - gj0) + 1]; r < r1; r++) {
        const k = segs[r];
        const a = S[k], b = S[(k + 1) % n];
        if (Math.max(a.x, b.x) >= x0 && Math.min(a.x, b.x) <= x1 && Math.max(a.y, b.y) >= y0 && Math.min(a.y, b.y) <= y1) return true;
      }
    }
    return false;
  };
  // every segment sharing a cell with the box (each once): a superset of the ones whose own box touches it
  const seen = new Int32Array(n).fill(-1);
  const candidates = (x0, x1, y0, y1, stamp) => {
    const out = [];
    for (let i = Math.max(cx(x0), gi0), ie = Math.min(cx(x1), gi1); i <= ie; i++) for (let j = Math.max(cx(y0), gj0), je = Math.min(cx(y1), gj1); j <= je; j++) {
      for (let r = start[(i - gi0) * gh + (j - gj0)], r1 = start[(i - gi0) * gh + (j - gj0) + 1]; r < r1; r++) {
        if (seen[segs[r]] !== stamp) { seen[segs[r]] = stamp; out.push(segs[r]); }
      }
    }
    return out;
  };
  const kept = [], rim = { position: [], index: [] };
  const names = Object.keys(attrs);
  for (const nm of names) rim[nm] = [];
  const pushPieces = (t, list) => {
    for (const { piece, faces } of list) {
      const base = rim.position.length / 3;
      for (const q of piece) {
        const h = baryHit(P, index, t, q.x, q.y, Infinity);
        rim.position.push(q.x, q.y, h.z);
        for (const nm of names) rim[nm].push(...lerpAttr(attrs[nm].array, attrs[nm].itemSize, index, h));
      }
      for (const f of faces) rim.index.push(base + f);
    }
  };
  const sameXY = (v) => 2 * v + 1 < plan.xy.length && Object.is(plan.xy[2 * v], P[v * 3]) && Object.is(plan.xy[2 * v + 1], P[v * 3 + 1]);
  for (let t = 0; t < index.length; t += 3) {
    const ia = index[t], ib = index[t + 1], ic = index[t + 2];
    if (plan && t + 2 < plan.index.length && plan.index[t] === ia && plan.index[t + 1] === ib && plan.index[t + 2] === ic
      && sameXY(ia) && sameXY(ib) && sameXY(ic)) { // decided before, on the same x, y: the same decision
      const o = plan.out[t / 3];
      if (outs) outs[t / 3] = o;
      if (o === 1) kept.push(ia, ib, ic);
      else if (o) pushPieces(t, o);
      continue;
    }
    const a = { x: P[ia * 3], y: P[ia * 3 + 1] }, b = { x: P[ib * 3], y: P[ib * 3 + 1] }, c = { x: P[ic * 3], y: P[ic * 3 + 1] };
    const hitsOutline = crossed(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y));
    if (!hitsOutline) { if (isIn(ia) && isIn(ib) && isIn(ic)) { kept.push(ia, ib, ic); if (outs) outs[t / 3] = 1; } continue; }
    const s2 = _area2([a, b, c]);
    if (opts.walls && Math.abs(s2) < WALL_FLAT_RATIO * _area3x2(P, ia, ib, ic)) {
      const cand = candidates(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y), t);
      const pieces = _wallPieces(P, ia, ib, ic, S, cand, inPoly);
      if (pieces === true) kept.push(ia, ib, ic);
      else if (pieces) for (const piece of pieces) _pushWallPiece(rim, names, attrs, index, t, piece);
      continue;
    }
    if (Math.abs(s2) < 1e-14) {
      if (inPoly((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3)) { kept.push(ia, ib, ic); if (outs) outs[t / 3] = 1; }
      continue;
    }
    const tri = s2 > 0 ? [a, b, c] : [a, c, b];
    let pieces = _trianglePolygonPieces(tri, subjectCCW,
      candidates(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y), t));
    if (!pieces) { // nothing crosses it: wholly in or out, decided at a strictly interior point
      if (inPoly((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3)) { kept.push(ia, ib, ic); if (outs) outs[t / 3] = 1; }
      continue;
    }
    const list = [];
    for (const piece of pieces) {
      if (piece.length < 3 || Math.abs(_area2(piece)) < 1e-14) continue;
      const faces = [];
      for (const [i, j, k] of _earClip(piece)) {
        if (s2 > 0) faces.push(i, j, k);
        else faces.push(i, k, j); // keep the source triangle's facing
      }
      list.push({ piece, faces });
    }
    pushPieces(t, list);
    if (outs) outs[t / 3] = list;
  }
  if (outs) { // this trim's decisions, for the next one on the same outline
    const xy = new Float64Array((P.length / 3) * 2), pl = new Float64Array(poly.length * 2);
    for (let v = 0; v < P.length / 3; v++) { xy[2 * v] = P[v * 3]; xy[2 * v + 1] = P[v * 3 + 1]; }
    poly.forEach((p, k) => { pl[2 * k] = p.x; pl[2 * k + 1] = p.y; });
    if (plan) _clipPlans.splice(_clipPlans.indexOf(plan), 1);
    _clipPlans.push({ poly: pl, cell, xy, index: Int32Array.from(index), out: outs });
    while (_clipPlans.length > CLIP_PLAN_SIZE) _clipPlans.shift();
  }
  return { kept, rim };
}

/** A vertical strip along closed `poly` from zBot(p) to zTop(p). */
export function wallArrays(poly, zBot, zTop) {
  const n = poly.length, positions = [], index = [];
  poly.forEach((p) => { positions.push(p.x, p.y, zBot(p), p.x, p.y, zTop(p)); });
  for (let k = 0; k < n; k++) {
    const a = 2 * k, b = 2 * ((k + 1) % n);
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { positions, index };
}

/**
 * H23 item 67c (Fred's own close-up, reviewed again: the wall's black/white bands were
 * MISALIGNED with the rim's own dashes and BLURRY -- band edges fading over a wide gradient):
 * `wallArrays` above shares each vertex between its two neighbouring quads, so THREE's own
 * per-vertex colour interpolation smoothly BLENDS any two quads that sampled a different colour
 * -- the "wide gradient" is that blend, at the scale of one sample spacing, not a resolution
 * problem alone (item 67b's own WALL_COLOR_OVERSAMPLE already samples far finer than one stripe).
 * This is the SAME "flat colour per segment" fix the dispatch itself names (duplicate vertices at
 * every segment boundary, same principle `creasedNormals`, elsewhere in this file, already uses
 * for NORMALS at a hard edge): each segment between two consecutive `loop` points gets its OWN 4
 * vertices (never shared with its neighbours) and ONE flat colour, sampled at the segment's own
 * MIDPOINT via `colorAt` -- so a colour boundary falling between two loop points still lands on
 * the correct side of the nearer segment, with NO blend zone at all, matching the rim's own crisp,
 * per-pixel-exact texture edge instead of smearing across a whole sample spacing.
 */
export function wallArraysFlat(loop, zBot, zTop, colorAt) {
  const n = loop.length, positions = [], index = [], colors = [];
  for (let k = 0; k < n; k++) {
    const a = loop[k], b = loop[(k + 1) % n];
    const c = colorAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const base = positions.length / 3;
    positions.push(a.x, a.y, zBot(a), a.x, a.y, zTop(a), b.x, b.y, zBot(b), b.x, b.y, zTop(b));
    for (let i = 0; i < 4; i++) colors.push(c[0], c[1], c[2]);
    index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return { positions, index, colors };
}

/** The bar ring between corresponding `outer`/`inner` loops: top (at zTop) and bottom (at zBottom), outer
 *  wall and inner wall. `zTop`/`zBottom` are each a per-point function OR a fixed number, so the same
 *  primitive serves a bottom that follows the surface (the top, which always tracks the underside) as well
 *  as one that stays flat (both bars' own bottom, coplanar with the main frame's own frameBottomZ plane). */
export function ringArrays(outer, inner, zBottom, zTop, maxStep = Infinity, includeOuterWall = true) {
  const n = outer.length;
  if (inner.length !== n) throw new Error(`ringArrays: loops do not correspond (${n} vs ${inner.length})`);
  const positions = [], index = [];
  const v = (p, z) => { positions.push(p.x, p.y, z); return positions.length / 3 - 1; };
  const zb = typeof zBottom === 'function' ? zBottom : () => zBottom;
  // Rows across the ring width (outer -> inner), so the TOP follows the
  // underside across the bar too, not just along its edges.
  let widest = 0;
  for (let k = 0; k < n; k++) widest = Math.max(widest, Math.hypot(outer[k].x - inner[k].x, outer[k].y - inner[k].y));
  const rows = Math.max(1, Math.ceil(widest / maxStep));
  const at = (k, r) => ({ x: outer[k].x + (inner[k].x - outer[k].x) * (r / rows), y: outer[k].y + (inner[k].y - outer[k].y) * (r / rows) });
  const top = [];
  for (let r = 0; r <= rows; r++) top.push(Array.from({ length: n }, (_, k) => { const p = at(k, r); return v(p, zTop(p)); }));
  const oB = outer.map((p) => v(p, zb(p))), iB = inner.map((p) => v(p, zb(p)));
  for (let k = 0; k < n; k++) {
    const m = (k + 1) % n;
    for (let r = 0; r < rows; r++) {
      const a = top[r], b = top[r + 1];
      index.push(a[k], a[m], b[k], b[k], a[m], b[m]); // top, row r
    }
    index.push(oB[k], iB[k], oB[m], iB[k], iB[m], oB[m]); // bottom, per zBottom(p)
    const oT = top[0], iT = top[rows];
    // H23 item 67c: `includeOuterWall=false` leaves this one face out -- the OUTER wall vertices
    // (oB/oT) still exist (the bottom ring + top cap's own row 0 both need them), just not
    // connected into their own vertical quad here. Lets a caller fill that exact gap with a
    // SEPARATE, flat-coloured wallArraysFlat mesh instead (the bars' own outer wall needs crisp,
    // non-blended colour the SAME way frame-panel-wall now does; the rest of the ring -- this
    // inner wall, the top cap, the bottom -- stays uniformly wood-coloured, where smooth
    // shared-vertex interpolation is harmless since every vertex there is the SAME colour anyway).
    if (includeOuterWall) index.push(oB[k], oB[m], oT[k], oT[k], oB[m], oT[m]); // outer wall
    index.push(iB[k], iT[k], iB[m], iT[k], iT[m], iB[m]); // inner wall
  }
  // `rows`/`n` (H23 item 67b): so a caller building a MATCHING per-vertex colour array (the
  // bars' own outer-wall edge colour, applyFrameToPanel) can reproduce this function's exact
  // vertex order ([(rows+1) top rows of n][n outer-bottom][n inner-bottom]) without re-deriving
  // `rows` from `widest`/`maxStep` a 2nd time -- the one true computation stays here.
  return { positions, index, rows, n };
}

/**
 * T23 (a split-rule template only: frameSolidSpec sets `miterSeams` for it alone): the cut mitres as seam lines on the
 * bars -- down the outer wall at the outer corner, across the underside, up the inner wall, back across the top -- so
 * the 3D shows the pieces the 2D does (a joined joint has no seam). `seams`: [{outer, inner}] in editor coords;
 * returns flat line-segment positions (world, pairs of points), each nudged `lift` off the bar's own faces; the
 * top-face crossing is 8 short segments following the top.
 */
export const MITER_SEAM_COLOR = 0x3b2a1a;
export function miterSeamArrays(seams, W, H, zBottom, zTop, lift = 0.004) {
  const out = [];
  for (const sm of seams || []) {
    const [o, i] = toWorld([sm.outer, sm.inner], W, H);
    const dx = o.x - i.x, dy = o.y - i.y, len = Math.hypot(dx, dy) || 1;
    const ox = o.x + (dx / len) * lift, oy = o.y + (dy / len) * lift, ix = i.x - (dx / len) * lift, iy = i.y - (dy / len) * lift;
    const zb = zBottom - lift;
    out.push(ox, oy, zb, ox, oy, zTop(o) - lift); // the outer wall
    out.push(ox, oy, zb, ix, iy, zb); // the underside
    out.push(ix, iy, zb, ix, iy, zTop(i) - lift); // the inner wall
    // across the top face too, following it (zTop varies across the bar), nudged off it away from the bottom face
    const steps = 8, at = (s) => ({ x: o.x + (i.x - o.x) * s, y: o.y + (i.y - o.y) * s });
    const zt = (p) => { const z = zTop(p); return z + Math.sign(z - zBottom || 1) * lift; };
    for (let k = 0; k < steps; k++) {
      const a = at(k / steps), b = at((k + 1) / steps);
      out.push(a.x, a.y, zt(a), b.x, b.y, zt(b));
    }
  }
  return out;
}

/**
 * H23 item 67b (Fred's own close-up: a striped black/white contour showed alternating wall-
 * colour/stripe-colour TRIANGLES along the rim): `panel`'s own 1-sample-per-cell resolution is
 * coarse enough that a single stripe (routinely narrower than one cell once a contour segment is
 * split into several) can start and end strictly BETWEEN two consecutive wall vertices -- the one
 * wall quad spanning them then linearly interpolates hard black-to-white across its own triangle,
 * which is exactly the "sawtooth" look. This oversamples the SAME boundary curve `panel`/`outer`/
 * `inner` already trace, SEPARATELY, for the wall's and bars' own colour-bearing geometry only --
 * never `panel` itself (the clip/trim polygon) or `outer`/`inner` as returned by `frameLoopsWorld`
 * (consumed elsewhere, e.g. index.js's own `_trimPoly`), since oversampling THOSE directly was
 * tried first and MEASURED to break `frame-bartop-drawn.test.js` (a new seam opens between the
 * panel and the bars when they stop sharing the exact same boundary resolution -- see this file's
 * own git history). Colour needs this; the panel/bars trim boundary does not.
 */
export const WALL_COLOR_OVERSAMPLE = 4;

/** The terrain cell the frame's loops are sampled at (one place: the trim, the bars, the STEP's frame cut). */
export const frameLoopCell = ({ W, H, nx, nz }) => Math.min(W / Math.max(1, nx - 1), H / Math.max(1, nz - 1));

/** The grid-fine world-space loops the trim, wall and bars all use (one place). */
export function frameLoopsWorld(spec, grid) {
  const { W, H } = grid;
  const cell = frameLoopCell(grid);
  const paired = samplePairedOutlines(spec.outerPrimitives, spec.innerPrimitives || spec.outerPrimitives, cell);
  const outer = toWorld(paired.outer, W, H);
  // F22: the panel's own trim loop (the outline offset outward by the panel lip); no lip = the outline itself
  const panel = spec.panelPrimitives ? toWorld(samplePairedOutlines(spec.panelPrimitives, spec.panelPrimitives, cell).outer, W, H) : outer;
  return { cell, outer, panel, inner: spec.innerPrimitives ? toWorld(paired.inner, W, H) : null };
}

/**
 * frameLoopsWorld's `panel` loop (the lip, else the outline) as one piece per primitive, in world coordinates, every
 * one of its steps split into `subdiv` equal parameter steps: each piece runs from its primitive's start up to (not
 * including) the next primitive's start. With subdiv = 1 the pieces, joined, ARE frameLoopsWorld's `panel` point for
 * point (the same primitives, the same step counts, the same k / n fractions); with subdiv > 1 every one of those
 * points is still one of these, bit for bit (k / n = k*s / (n*s) exactly). The STEP download's frame cut
 * (core/step-frame-cut.js) walks this, so its cut passes through every point the STL and the 3D view trim along.
 */
export function frameLoopPieces(spec, grid, subdiv = 1) {
  const { W, H } = grid;
  const cell = frameLoopCell(grid);
  const prims = spec.panelPrimitives || spec.outerPrimitives;
  const pairs = spec.panelPrimitives || spec.innerPrimitives || spec.outerPrimitives; // frameLoopsWorld's own pairing
  return prims.map((po, i) => {
    const n = _pairedSteps(po, pairs[i], cell) * subdiv, pts = [];
    for (let k = 0; k < n; k++) pts.push(_primPoint(po, k / n));
    return toWorld(pts, W, H);
  });
}

/** The inset window's hole in world coordinates ({ x1 < x2, y1 < y2 }), or null with no window: editor (x, y-down) ->
 *  world (x - W/2, H/2 - y), so the editor's y1/y2 swap. The ONE conversion the trim and the STEP's frame cut read. */
export function windowHoleWorld(spec, W, H) {
  const win = spec && spec.insetWindow;
  return win ? { x1: win.hole.x1 - W / 2, x2: win.hole.x2 - W / 2, y1: H / 2 - win.hole.y2, y2: H / 2 - win.hole.y1 } : null;
}

/**
 * F17 item 4 (Fred, phone shot from below: the frame's shading was blurred at
 * its hard edges): smooth normals are kept only where the surface really is
 * smooth. Faces meeting at more than this angle get separate vertices with
 * their own normals (the bars' top/bottom/walls, the outline's sharp corners);
 * below it they stay shared and averaged (the bar top following the curved
 * underside, a wall along a curve). Declared once.
 */
export const FRAME_CREASE_ANGLE_DEG = 30;

/**
 * Indexed triangles -> `{ positions, index, normals, source }` with CREASED
 * normals: each face corner averages (area-weighted) the normals of the faces
 * around that vertex whose normal is within `creaseDeg` of its own face's;
 * corners of one vertex that end up with different normals get separate
 * vertices. `source[k]` = the input vertex new vertex k came from (to carry
 * other per-vertex attributes across). Pure.
 */
export function creasedNormals(positions, index, creaseDeg = FRAME_CREASE_ANGLE_DEG) {
  const cosMax = Math.cos(creaseDeg * Math.PI / 180);
  const nv = positions.length / 3, nc = index.length, nf = nc / 3;
  // face normals (unit) + areas
  const fn = new Float64Array(nf * 3), fa = new Float64Array(nf);
  for (let f = 0; f < nf; f++) {
    const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const len = Math.hypot(x, y, z);
    fa[f] = len / 2;
    if (len > 0) { fn[3 * f] = x / len; fn[3 * f + 1] = y / len; fn[3 * f + 2] = z / len; }
  }
  // vertex -> its face corners (compressed rows)
  const rowStart = new Int32Array(nv + 1);
  for (let k = 0; k < nc; k++) rowStart[index[k] + 1]++;
  for (let v = 0; v < nv; v++) rowStart[v + 1] += rowStart[v];
  const fill = rowStart.slice(0, nv), corners = new Int32Array(nc);
  for (let k = 0; k < nc; k++) corners[fill[index[k]]++] = k;
  // 2026-10-09 (seat A; the phone map: the frame bars' normals were ~10 ms a rebuild on desktop, x4 on the phone):
  // outputs preallocated (at most one new vertex per corner), and a corner whose set of averaged faces equals an
  // earlier corner's of the same vertex takes that corner's new vertex -- the same faces summed in the same order
  // are the same normal, which the dedupe below would have matched to the same vertex. tests/creased-normals-
  // identical.test.js pins the output to the previous code's.
  const outIndex = new Array(nc), outPos = new Float64Array(nc * 3), outN = new Float64Array(nc * 3), source = new Int32Array(nc);
  let nOut = 0;
  const made = []; // this vertex's new vertices so far: [nx, ny, nz, newVertex] flat, `nm` of them
  const seenMask = new Int32Array(32), seenId = new Int32Array(32); // this vertex's corner face-sets so far
  for (let v = 0; v < nv; v++) {
    const r0 = rowStart[v], r1 = rowStart[v + 1], masks = r1 - r0 <= 31; // a face-set as bits (31 corners at most)
    let nm = 0, ns = 0;
    for (let r = r0; r < r1; r++) {
      const f = (corners[r] / 3) | 0, fx = fn[3 * f], fy = fn[3 * f + 1], fz = fn[3 * f + 2];
      let x = 0, y = 0, z = 0, mask = 0;
      for (let q = r0; q < r1; q++) {
        const g = (corners[q] / 3) | 0;
        if (g !== f && fx * fn[3 * g] + fy * fn[3 * g + 1] + fz * fn[3 * g + 2] < cosMax) continue;
        x += fn[3 * g] * fa[g]; y += fn[3 * g + 1] * fa[g]; z += fn[3 * g + 2] * fa[g];
        if (masks) mask |= 1 << (q - r0);
      }
      let id = -1;
      if (masks) for (let s = 0; s < ns; s++) if (seenMask[s] === mask) { id = seenId[s]; break; }
      if (id < 0) {
        const len = Math.hypot(x, y, z) || 1;
        x /= len; y /= len; z /= len;
        for (let m = 0; m < nm; m++) if (Math.abs(made[4 * m] - x) < 1e-9 && Math.abs(made[4 * m + 1] - y) < 1e-9 && Math.abs(made[4 * m + 2] - z) < 1e-9) { id = made[4 * m + 3]; break; }
        if (id < 0) {
          id = nOut++;
          made[4 * nm] = x; made[4 * nm + 1] = y; made[4 * nm + 2] = z; made[4 * nm + 3] = id; nm++;
          outPos[3 * id] = positions[3 * v]; outPos[3 * id + 1] = positions[3 * v + 1]; outPos[3 * id + 2] = positions[3 * v + 2];
          outN[3 * id] = x; outN[3 * id + 1] = y; outN[3 * id + 2] = z;
          source[id] = v;
        }
        if (masks) { seenMask[ns] = mask; seenId[ns] = id; ns++; }
      }
      outIndex[corners[r]] = id;
    }
  }
  return { positions: outPos.subarray(0, 3 * nOut), index: outIndex, normals: outN.subarray(0, 3 * nOut), source: source.subarray(0, nOut) };
}

/** A mesh with CREASED normals (hard edges stay hard). `attrs` = extra per-input-vertex attributes
 *  ({ name: { array, itemSize } }), carried across the vertex split. */
// bricks speed (2026-12-29): each _mesh's vertex source (creasedNormals' c.source: built vertex -> input vertex), kept for
// the walls a new drape recolours in place (recolourFrameEdges)
const _meshSource = new WeakMap();
// the walls coloured from the drape (frame-panel-wall, frame-window-wall): mesh -> recolour(edgeSampler)
const _edgeRecolour = new WeakMap();
/** bricks speed (2026-12-29; MEASURED, phone rig CPU x4: a colour pick with Colour edges on made the whole frame again for
 *  the walls' colours, ~200-400 ms): the drape-coloured walls among `meshes` take their colours from `edgeSampler` in place
 *  -- the same colourOfHit on the same edge points, written in the same vertex order as building them again with that
 *  sampler (tests/frame-wall-edge-colour.test.js pins it to the byte). false when a wall here cannot (the caller builds the
 *  frame again). */
export function recolourFrameEdges(meshes, edgeSampler) {
  const walls = (meshes || []).filter((m) => m && (m.name === 'frame-panel-wall' || m.name === 'frame-window-wall') && m.geometry && m.geometry.attributes && m.geometry.attributes.color);
  if (walls.some((m) => !_edgeRecolour.has(m))) return false;
  for (const m of walls) _edgeRecolour.get(m)(edgeSampler);
  return true;
}
function _mesh(THREE, { positions, index }, material, attrs = {}) {
  const c = creasedNormals(positions, index);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(c.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(c.normals, 3));
  for (const [name, { array, itemSize }] of Object.entries(attrs)) {
    const out = [];
    for (const v of c.source) for (let k = 0; k < itemSize; k++) out.push(array[v * itemSize + k]);
    g.setAttribute(name, new THREE.Float32BufferAttribute(out, itemSize));
  }
  g.setIndex(c.index);
  const mesh = new THREE.Mesh(g, material);
  _meshSource.set(mesh, c.source);
  return mesh;
}

/**
 * Apply `spec` (see editor-frame-profile.js frameSolidSpec) to a built panel
 * mesh: trim its index in place (from the untrimmed copy kept in userData)
 * and return the extra meshes (edge wall + bars) the caller adds to the scene.
 * `spec == null` restores the untrimmed panel and returns [].
 *
 * H23 item 67 (Fred: "teint dans la masse" -- the board's edge should show
 * whatever artwork colour reaches it): `edgeSampler(u, v) -> {r,g,b} (0..1)
 * | null`, optional. When given, the panel's own outline wall and the
 * inset-window wall sample it (at each point's own uv, via the SAME
 * `lerpAttr`+`surf.at` machinery the heat-map colour already uses) INSTEAD
 * of the heat-map colour -- falling back to the heat-map when the sampler
 * returns null (no artwork at that point, e.g. fully transparent) or isn't
 * given at all, so omitting it reproduces the exact pre-item-67 behaviour.
 * Plain callback, not a canvas/texture reference, so this stays testable
 * with a fake and the caller (TerrainPreview) owns the real drape-canvas
 * sampling (drape-svg.js's sampleDrapeUV) -- one shared sampler, not a
 * colour pipeline duplicated in here.
 */
export function applyFrameToPanel(THREE, panelMesh, grid, spec, edgeSampler) {
  const geom = panelMesh.geometry;
  if (!geom.userData.fullIndex && geom.index) geom.userData.fullIndex = Array.from(geom.index.array);
  const full = geom.userData.fullIndex;
  if (!full) return [];
  if (!spec) { geom.setIndex(full.slice()); return []; }
  const { W, H, nx, nz, botPos } = grid;
  // Grid-fine loops: the edge wall must follow the terrain top even without bars.
  const loops = perfStage('frame:loops', () => frameLoopsWorld(spec, grid));
  const { cell, outer, inner } = loops;
  const pos = geom.attributes.position.array;
  const attrs = {};
  for (const nm of ['color', 'uv', 'normal']) if (geom.attributes[nm]) attrs[nm] = geom.attributes[nm];
  const { kept: keptFinal, rim, windowed } = perfStage('frame:trim', () => trimPanelToSpec(pos, full, grid, spec, attrs, loops));
  const win = spec.insetWindow;
  geom.setIndex(keptFinal);
  return perfStage('frame:extras', () => _frameExtras(THREE, panelMesh, { W, H, nx, nz, botPos, pos, full, attrs, cell, outer, inner, spec, win, windowed, rim, edgeSampler }));
}

/**
 * The panel's TRIM to a frame spec, as one pure step (the 3D view's applyFrameToPanel and the STL download,
 * core/stl-writer.js, both read it): `full` (indices into `pos`) clipped to the panel loop (the lip, else the
 * outline: clipPanelToOutline) and, with an inset window, the window's hole cut out exactly (_polyMinusRect).
 * Returns { kept, rim, windowed }: `kept` = the triangles of `full` that stay whole, `rim` = the clipped pieces'
 * own geometry ({ position, index, <attr>... }), `windowed` = the hole in world coordinates (or null).
 * `loops` = frameLoopsWorld(spec, grid) when the caller already has it.
 */
export function trimPanelToSpec(pos, full, grid, spec, attrs = {}, loops = frameLoopsWorld(spec, grid), opts = {}) {
  const { W, H } = grid;
  const { cell, panel } = loops;
  const { kept, rim } = clipPanelToOutline(pos, full, panel, attrs, cell, { remember: opts.remember }); // F22: the lip, else the outline
  const names = Object.keys(attrs);
  // The inset window is a literal hole -- no panel triangle may stay inside it. World mapping per this
  // file's own header comment: editor (x, y-down) -> world (x - W/2, H/2 - y), x unflipped, y flipped (and
  // therefore sorted the OTHER way: editor y1 < y2 becomes world y2' < y1').
  const windowed = windowHoleWorld(spec, W, H);
  let keptFinal = kept;
  if (windowed) {
    // T82 item 3 (Fred, phone shot from below: the hole's own edge was JAGGED): an EXACT clip against the
    // hole rectangle, the same quality as clipPanelToOutline's own outer trim above -- a straddling triangle
    // is cut to its true outside-the-rect pieces (_polyMinusRect) instead of being kept or dropped whole by
    // its centroid, which is what produced the staircase (the terrain grid's own shape) Fred saw.
    keptFinal = [];
    for (let t = 0; t < kept.length; t += 3) {
      const ia = kept[t], ib = kept[t + 1], ic = kept[t + 2];
      const a = { x: pos[ia * 3], y: pos[ia * 3 + 1] }, b = { x: pos[ib * 3], y: pos[ib * 3 + 1] }, c = { x: pos[ic * 3], y: pos[ic * 3 + 1] };
      const overlapsHole = Math.max(a.x, b.x, c.x) >= windowed.x1 && Math.min(a.x, b.x, c.x) <= windowed.x2
        && Math.max(a.y, b.y, c.y) >= windowed.y1 && Math.min(a.y, b.y, c.y) <= windowed.y2;
      if (!overlapsHole) { keptFinal.push(ia, ib, ic); continue; }
      const s2 = _area2([a, b, c]);
      if (Math.abs(s2) < 1e-14) { // zero-area: decide by centroid, as clipPanelToOutline's own trim does
        const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
        if (!rectContains(windowed, cx, cy)) keptFinal.push(ia, ib, ic);
        continue;
      }
      const triCCW = s2 > 0 ? [a, b, c] : [a, c, b];
      for (const piece of _polyMinusRect(triCCW, windowed)) {
        const base = rim.position.length / 3;
        for (const q of piece) {
          const h = baryHit(pos, kept, t, q.x, q.y, Infinity);
          rim.position.push(q.x, q.y, h.z);
          for (const nm of names) rim[nm].push(...lerpAttr(attrs[nm].array, attrs[nm].itemSize, kept, h));
        }
        for (let k = 1; k < piece.length - 1; k++) {
          if (s2 > 0) rim.index.push(base, base + k, base + k + 1);
          else rim.index.push(base, base + k + 1, base + k); // keep the source triangle's facing
        }
      }
    }
  }
  return { kept: keptFinal, rim, windowed };
}

/** applyFrameToPanel's meshes after the trim: the rim, and on a solid panel the edge wall, the bars and the window. */
function _frameExtras(THREE, panelMesh, { W, H, nx, nz, botPos, pos, full, attrs, cell, outer, inner, spec, win, windowed, rim, edgeSampler }) {
  const extra = [];
  if (rim.index.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rim.position, 3));
    for (const nm of Object.keys(attrs)) g.setAttribute(nm, new THREE.Float32BufferAttribute(rim[nm], attrs[nm].itemSize));
    g.setIndex(rim.index);
    if (!attrs.normal) g.computeVertexNormals();
    const m = new THREE.Mesh(g, panelMesh.material.clone());
    m.name = 'frame-panel-rim';
    extra.push(m);
  }
  if (botPos) { // a solid panel (thickened): the outline wall and the bars
    const surf = perfStage('frame:surface', () => panelSurface(pos, full, W, H, nx, nz));
    // the walls read every loop point 4x (zBot + zTop of both its segments): one lookup per point object
    const hits = new Map();
    const at = (p) => { let h = hits.get(p); if (h === undefined) hits.set(p, (h = surf.at(p.x, p.y))); return h; };
    const top = (p) => at(p).hi.z;
    const bot = (p) => at(p).lo.z;
    const barTop = (p) => surf.loZ(p.x, p.y); // the bars' fresh row points: no cache entry nothing re-reads
    const wallMat = panelMesh.material.clone();
    wallMat.side = THREE.DoubleSide;
    // H23 item 67b: a finer, colour-only sampling of the SAME boundary `panel` traces (its own
    // role as the trim/clip polygon above is untouched) -- see WALL_COLOR_OVERSAMPLE's own doc
    // comment for why (the saw-teeth fix).
    const panelPrimsForWall = spec.panelPrimitives || spec.outerPrimitives;
    const fineWallLoop = toWorld(samplePairedOutlines(panelPrimsForWall, panelPrimsForWall, cell / WALL_COLOR_OVERSAMPLE).outer, W, H);
    // H23 item 67: the artwork colour at this edge point if edgeSampler finds one there, else the
    // panel's own heat-map colour (today's look) -- see applyFrameToPanel's own doc comment. Only
    // overrides when the board has heat-map colour data at all (attrs.color) -- same precondition
    // as before this item (wallMat.vertexColors only reads true when the panel material has it,
    // which `useColours` in terrain-mesh.js already gates on that same data existing).
    const colourOfHit = (hit, sampler) => {
      if (sampler && attrs.uv) {
        const [u, v] = lerpAttr(attrs.uv.array, 2, full, hit);
        const c = sampler(u, v);
        if (c) return [c.r, c.g, c.b];
      }
      return lerpAttr(attrs.color.array, 3, full, hit);
    };
    // each colour-sampled edge point's surface hit, in the order wallArraysFlat asks (one per segment): a recolour reads them
    let hitsAsked = null;
    const edgeColor = (p) => { const hit = at(p).hi; if (hitsAsked) hitsAsked.push(hit); return colourOfHit(hit, edgeSampler); };
    // a flat-coloured wall (wallArraysFlat: 4 vertices per segment, one colour each) and its in-place recolour
    const colouredWall = (loop, mat) => {
      hitsAsked = [];
      const flat = wallArraysFlat(loop, bot, top, edgeColor);
      const segHits = hitsAsked; hitsAsked = null;
      const mesh = _mesh(THREE, flat, mat, { color: { array: flat.colors, itemSize: 3 } });
      _edgeRecolour.set(mesh, (sampler) => {
        const colours = [];
        for (const hit of segHits) { const c = colourOfHit(hit, sampler); for (let i = 0; i < 4; i++) colours.push(c[0], c[1], c[2]); }
        const attr = mesh.geometry.attributes.color, out = attr.array;
        let o = 0;
        for (const v of _meshSource.get(mesh)) for (let k = 0; k < 3; k++) out[o++] = colours[v * 3 + k];
        attr.needsUpdate = true;
      });
      return mesh;
    };
    // H23 item 67c: wallArraysFlat (not wallArrays) -- flat, non-blended colour per segment, see
    // that function's own doc comment for why (the misalignment/blur rework).
    let wall;
    if (attrs.color) {
      wall = colouredWall(fineWallLoop, wallMat);
    } else {
      wall = _mesh(THREE, wallArrays(fineWallLoop, bot, top), wallMat, {});
    }
    wall.name = 'frame-panel-wall';
    extra.push(wall);
    const windowBars = windowed && spec.bars !== false; // Bars Off: the window's hole stays (below), its bars go
    if (inner || windowBars) {
      // H8: spec.color is already the declared frame colour (frameSolidSpec,
      // editor-frame-profile.js) — this fallback only fires when it's null
      // (no matching wood found); Ash's own declared entry keeps it consistent.
      // H23 item 67d (Fred, direct: "the frame shouldn't change colour, only the board edge,
      // which is only about .25 in" -- a real, deliberate reversal of item 67b's own choice to
      // ALSO colour the bars): the frame's own wood moulding (the bars, main AND window) is a
      // SEPARATE piece of wood in Fred's own real craft practice, never dyed to match the panel's
      // own artwork -- only the B-spline PANEL's own side wall (frame-panel-wall / frame-window-
      // wall, both untouched by this item) gets the edge colour. Back to a single flat material
      // colour (no vertexColors, no per-vertex sampling, no WALL_COLOR_OVERSAMPLE -- there is no
      // colour boundary left to resolve on a UNIFORMLY wood-coloured surface), matching the
      // bars' own pre-item-67b look exactly.
      const barMat = new THREE.MeshPhongMaterial({ color: spec.color || FRAME_COLORS['3D Ash - Unfinished'],
        side: THREE.DoubleSide, shininess: 12, specular: 0x0a0a0a });
      capFrameBrightness(barMat);
      if (inner) {
        const bars = _mesh(THREE, ringArrays(outer, inner, spec.frameBottomZ, barTop, cell), barMat);
        bars.name = 'frame-bars';
        extra.push(bars);
        if (spec.miterSeams && spec.miterSeams.length && THREE.LineSegments) { // T23: the cut mitres (split rule only)
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(miterSeamArrays(spec.miterSeams, W, H, spec.frameBottomZ, barTop), 3));
          const seams = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: MITER_SEAM_COLOR }));
          seams.name = 'frame-miter-seams';
          extra.push(seams);
        }
      }
      if (windowBars) {
        // T82 item 3 (Fred, phone shot from the BOTTOM: "inset window doesn't show a frame in 3D" -- the
        // design's own "hide the subframe" meant hidden FROM THE FRONT by the panel overhang, not absent).
        // The SAME ring primitive as the main frame's own bars, between the window's outer and inner
        // (thickness-offset) rectangles, in the frame's own material (barMat). Z, per Fred's own follow-up
        // correction on the first bottom-view shot: the TOP conforms to the panel's own sculpted underside
        // (the bar mounts flush against it, no gap) but the BOTTOM stays FLAT, coplanar with the main
        // frame's own bottom (spec.frameBottomZ, the SAME plain constant the main frame's own ring call two
        // lines above passes) -- not terrain-following. So the bar's thickness genuinely VARIES (thicker
        // where the terrain dips deeper), which is correct and intended; only its top follows the terrain.
        const winPaired = samplePairedOutlines(rectToPrimitives(win.outer), rectToPrimitives(win.inner), cell);
        const winBars = _mesh(THREE,
          ringArrays(toWorld(winPaired.outer, W, H), toWorld(winPaired.inner, W, H), spec.frameBottomZ, barTop, cell), barMat);
        winBars.name = 'frame-window-bars';
        extra.push(winBars);
      }
    }
    if (windowed) {
      // A real hole needs a wall at its own edge too (same top/bot hug as the outline's own wall above), or
      // it would look like a flat decal rather than an opening through the panel's own thickness -- sampled
      // the same way the outline's own wall is (not just the 4 corners), so it follows the sculpted
      // underside along each side.
      const winHoleLoop = toWorld(samplePairedOutlines(rectToPrimitives(win.hole), rectToPrimitives(win.hole), cell).outer, W, H);
      // Same "panel's own colours at the top edge" sampling the outline's own wall does above (wallAttrs) --
      // wallMat inherits vertexColors:true from panelMesh.material whenever the board has a carved/terrain
      // colour map (terrain-mesh.js's own useColours), and without a matching `color` attribute on THIS
      // geometry too, that material renders flat black here (the vertex colour attribute is simply unset,
      // not "no tint") instead of just losing its own per-vertex shading -- the exact reported symptom.
      // H23 item 67c: flat per-segment colour here too (wallArraysFlat), same fix/reason as
      // frame-panel-wall above.
      let winWall;
      if (attrs.color) {
        winWall = colouredWall(winHoleLoop, wallMat.clone());
      } else {
        winWall = _mesh(THREE, wallArrays(winHoleLoop, bot, top), wallMat.clone(), {});
      }
      winWall.name = 'frame-window-wall';
      extra.push(winWall);
    }
  }
  return extra;
}

/** Fred: highlights on the 3D frame must never reach pure white. Every lit pixel of the frame bars is capped at
 *  FRAME_MAX_BRIGHTNESS per channel (a shader clamp after lighting), and their specular is kept dark. */
export const FRAME_MAX_BRIGHTNESS = 0.88;
export function capFrameBrightness(mat, max = FRAME_MAX_BRIGHTNESS) {
  if (!mat) return mat;
  const cap = Number(max).toFixed(3);
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>',
      `#include <dithering_fragment>\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(${cap}));`);
  };
  mat.customProgramCacheKey = () => `frameCap${cap}`;
  return mat;
}
