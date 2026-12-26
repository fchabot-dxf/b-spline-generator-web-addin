/**
 * step-frame-cut.js -- the geometry of the STEP download's frame cut (Fred, via a test node: "the downloaded stamped
 * solid doesn't get the frame cuts... make the STEP match, and the STL too"). core/stepWriter.js writes it.
 *
 * The cut is the loop the STL and the 3D view trim to (frame-mesh.js frameLoopsWorld `panel`: the frame's lip loop, else
 * its outline -- walked here per primitive by frameLoopPieces, which passes through every one of those points), with the
 * inset window's hole (windowHoleWorld) cut out. ONE outline source: the frame's 3D spec (main/frame-panel.js
 * currentFrameSolidSpec), never a second one.
 *
 * The B-rep it describes (stepWriter.js writes the entities):
 *   top    -- the top B-spline surface as written, trimmed: its edges are cubic curves through points ON that surface,
 *             one edge per outline primitive (a vertex at every primitive joint) and one per window side;
 *   back   -- the Thicken back's B-spline surface, trimmed the same way: the back's (u, v) is SOLVED at each outline point
 *             (its control points' x / y leave the grid, the normal offset moves them), so the back edge stands right
 *             under the top edge;
 *   walls  -- one ruled face per edge, between its top curve and its back curve (the same knots, the same x / y control
 *             points: an exactly vertical wall), closed by a straight pillar at every vertex.
 * Every point is evaluated on the surface AS WRITTEN (control points at the file's 6 decimals, knots at the file's 5
 * significant digits -- the caller passes both roundings), so the edges sit on the faces the importer reads.
 */
import { frameLoopPieces, windowHoleWorld, frameLoopCell } from './preview/frame-mesh.js';
import { clampedKnots } from './bspline-math.js';

/** Each step of the trim loop (one terrain cell or less) is split this many times for the cut's edge curves: the curves
 *  pass through every point the STL trims along, and through 7 more between each pair, all on the STEP's own surface.
 *  MEASURED (4 x 6 board at 0.05 in, a 0.12 in stamp edge crossing the cut, the real Thicken back): the largest edge-to-
 *  face distance was 5.4e-5 in at 4, 4.2e-6 in at 8 (the uncut file's own edges sit 0.8e-6 in off, its 6-decimal
 *  rounding); the file grows ~22 % over 4. */
export const STEP_CUT_SUBDIV = 8;

/** Knot values of the cut's own curves are rounded to this many decimals before the control points are solved, and
 *  written at it, so the file's curve is the solved one. */
export const STEP_CUT_KNOT_DECIMALS = 10;

/** The cut's own vertices and curve control points are written at this many decimals (the grid surfaces keep the file's
 *  6): an edge then sits on its face to the solve's precision, not the rounding's. */
export const STEP_CUT_POINT_DECIMALS = 9;

const DEG = 3;

/** Full-knot-vector span of t (Piegl & Tiller A2.1): U[s] <= t < U[s+1], the last span at t = 1. `n` = control count - 1. */
function findSpan(n, t, U) {
  if (t >= U[n + 1]) return n;
  if (t <= U[DEG]) return DEG;
  let lo = DEG, hi = n + 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (U[mid] > t) hi = mid; else lo = mid; }
  return lo;
}

/** The 4 non-zero cubic basis functions at t in span s and their first derivatives (Piegl & Tiller A2.2 / A2.3). */
function basis(s, t, U, N, D) {
  const left = [0, 0, 0, 0], right = [0, 0, 0, 0];
  const ndu = [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let j = 1; j <= DEG; j++) {
    left[j] = t - U[s + 1 - j];
    right[j] = U[s + j] - t;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      ndu[j][r] = right[r + 1] + left[j - r];
      const tmp = ndu[r][j - 1] / ndu[j][r];
      ndu[r][j] = saved + right[r + 1] * tmp;
      saved = left[j - r] * tmp;
    }
    ndu[j][j] = saved;
  }
  for (let r = 0; r <= DEG; r++) {
    N[r] = ndu[r][DEG];
    if (D) {
      let d = 0;
      if (r >= 1) d += ndu[r - 1][DEG - 1] / ndu[DEG][r - 1];
      if (r <= DEG - 1) d -= ndu[r][DEG - 1] / ndu[DEG][r];
      D[r] = DEG * d;
    }
  }
}

/** A bicubic B-spline surface: `nu` x `nv` control points (P[(i * nv + j) * 3 ..]), full knot vectors U, V. */
export function makeSurface(nu, nv, P, U, V) { return { nu, nv, P, U, V }; }

/** The point and the two first partials of surface S at (u, v). */
export function evalSurface(S, u, v) {
  const Nu = [0, 0, 0, 0], Du = [0, 0, 0, 0], Nv = [0, 0, 0, 0], Dv = [0, 0, 0, 0];
  const su = findSpan(S.nu - 1, u, S.U), sv = findSpan(S.nv - 1, v, S.V);
  basis(su, u, S.U, Nu, Du);
  basis(sv, v, S.V, Nv, Dv);
  const o = { x: 0, y: 0, z: 0, xu: 0, yu: 0, zu: 0, xv: 0, yv: 0, zv: 0 };
  for (let a = 0; a <= DEG; a++) {
    const i = su - DEG + a;
    for (let c = 0; c <= DEG; c++) {
      const k = (i * S.nv + (sv - DEG + c)) * 3, px = S.P[k], py = S.P[k + 1], pz = S.P[k + 2];
      const w = Nu[a] * Nv[c], wu = Du[a] * Nv[c], wv = Nu[a] * Dv[c];
      o.x += w * px; o.y += w * py; o.z += w * pz;
      o.xu += wu * px; o.yu += wu * py; o.zu += wu * pz;
      o.xv += wv * px; o.yv += wv * py; o.zv += wv * pz;
    }
  }
  return o;
}

/** (u, v) of surface S where its x, y = (X, Y): Newton from (u0, v0), kept inside [0, 1]^2. `ok` = it got there. */
export function solveXY(S, X, Y, u0, v0) {
  let u = Math.min(1, Math.max(0, u0)), v = Math.min(1, Math.max(0, v0)), r = Infinity;
  for (let it = 0; it < 80; it++) {
    const e = evalSurface(S, u, v), fx = e.x - X, fy = e.y - Y;
    r = Math.hypot(fx, fy);
    if (r < 1e-13) break;
    const det = e.xu * e.yv - e.xv * e.yu;
    if (!(Math.abs(det) > 1e-300)) break;
    let du = (e.yv * fx - e.xv * fy) / det, dv = (-e.yu * fx + e.xu * fy) / det;
    const lim = 0.25, big = Math.max(Math.abs(du), Math.abs(dv));
    if (big > lim) { du *= lim / big; dv *= lim / big; }
    u = Math.min(1, Math.max(0, u - du));
    v = Math.min(1, Math.max(0, v - dv));
  }
  return { u, v, ok: r < 1e-9 };
}

/**
 * Global cubic interpolation (Piegl & Tiller 9.2.1): the clamped cubic B-spline through the n + 1 points whose
 * coordinates are the columns `cols` (each a length n + 1 array), at the ascending parameters t (t[0] = 0, t[n] = 1),
 * knots by averaging (rounded to STEP_CUT_KNOT_DECIMALS first). Returns { U (full), ctrl: one array per column }.
 * The first and last control points ARE the first and last data points (bit for bit).
 */
export function interpolateCubic(t, cols) {
  const n = t.length - 1;
  if (n < DEG) throw new Error(`interpolateCubic: ${n + 1} points, need ${DEG + 1}`);
  const rk = (k) => Number(k.toFixed(STEP_CUT_KNOT_DECIMALS));
  const U = new Array(n + DEG + 2);
  for (let j = 0; j <= DEG; j++) { U[j] = 0; U[n + 1 + j] = 1; }
  for (let j = 1; j <= n - DEG; j++) U[j + DEG] = rk((t[j] + t[j + 1] + t[j + 2]) / DEG);
  // the banded system (semi-bandwidth < degree: P&T), no pivoting needed (totally positive)
  const BW = DEG, row = () => new Float64Array(2 * BW + 1);
  const A = Array.from({ length: n + 1 }, row);
  const set = (k, i, val) => { if (Math.abs(i - k) > BW) throw new Error('interpolateCubic: band'); A[k][i - k + BW] = val; };
  const get = (k, i) => A[k][i - k + BW];
  const N = [0, 0, 0, 0];
  set(0, 0, 1); set(n, n, 1);
  for (let k = 1; k < n; k++) {
    const s = findSpan(n, t[k], U);
    basis(s, t[k], U, N, null);
    for (let a = 0; a <= DEG; a++) if (N[a] !== 0) set(k, s - DEG + a, N[a]);
  }
  const rhs = cols.map((c) => Float64Array.from(c));
  for (let c = 0; c <= n; c++) {
    const piv = get(c, c);
    for (let r = c + 1; r <= Math.min(n, c + BW); r++) {
      const f = get(r, c) / piv;
      if (f === 0) continue;
      for (let cc = c; cc <= Math.min(n, c + BW); cc++) A[r][cc - r + BW] -= f * get(c, cc);
      for (const b of rhs) b[r] -= f * b[c];
    }
  }
  const ctrl = rhs.map((b) => {
    const x = new Float64Array(n + 1);
    for (let r = n; r >= 0; r--) {
      let s = b[r];
      for (let cc = r + 1; cc <= Math.min(n, r + BW); cc++) s -= get(r, cc) * x[cc];
      x[r] = s / get(r, r);
    }
    return x;
  });
  ctrl.forEach((x, m) => { x[0] = cols[m][0]; x[n] = cols[m][n]; });
  return { U, ctrl };
}

/** A full knot vector as STEP's (distinct knots, multiplicities). */
export function knotsAndMults(U) {
  const knots = [], mults = [];
  for (const k of U) {
    if (knots.length && knots[knots.length - 1] === k) mults[mults.length - 1]++;
    else { knots.push(k); mults.push(1); }
  }
  return { knots, mults };
}

/** The grid surfaces as stepWriter writes them: `coord` / `knot` = the file's own roundings of a coordinate / a knot. */
function gridKnots(n, knot) { return clampedKnots(n, DEG).full.map(knot); }
export function topSurfaceAsWritten(heights, nx, nz, W, H, coord, knot) {
  const P = new Float64Array(nx * nz * 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const k = (i * nz + j) * 3;
    P[k] = coord(-W / 2 + i * W / (nx - 1)); P[k + 1] = coord(-H / 2 + j * H / (nz - 1)); P[k + 2] = coord(heights[j * nx + i]);
  }
  return makeSurface(nx, nz, P, gridKnots(nx, knot), gridKnots(nz, knot));
}
export function backSurfaceAsWritten(offsetPts, nx, nz, coord, knot) {
  const P = new Float64Array(nx * nz * 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const k = (i * nz + j) * 3, b = (j * nx + i) * 3;
    P[k] = coord(offsetPts[b]); P[k + 1] = coord(offsetPts[b + 1]); P[k + 2] = coord(offsetPts[b + 2]);
  }
  return makeSurface(nx, nz, P, gridKnots(nx, knot), gridKnots(nz, knot));
}

const _area2 = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; } return s; };

/** Closed loop pieces (each [start .. next piece's start]) with no zero-length step: a point on its predecessor is dropped
 *  (a zero-length primitive's start passes to the point that stays). */
function cleanPieces(pieces) {
  const flat = [];
  pieces.forEach((pts) => pts.forEach((p, k) => flat.push({ x: p.x, y: p.y, start: k === 0 })));
  const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
  const kept = [];
  for (const p of flat) {
    const last = kept[kept.length - 1];
    if (last && same(last, p)) { last.start = last.start || p.start; continue; }
    kept.push(p);
  }
  while (kept.length > 1 && same(kept[kept.length - 1], kept[0])) { const p = kept.pop(); kept[0].start = kept[0].start || p.start; }
  kept[0].start = true;
  const out = [];
  for (const p of kept) { if (p.start) out.push([]); out[out.length - 1].push({ x: p.x, y: p.y }); }
  return out.map((pts, g) => [...pts, out[(g + 1) % out.length][0]]);
}

/** A closed piece list turned the other way round. */
const reversePieces = (pieces) => pieces.slice().reverse().map((pts) => pts.slice().reverse());

/** At least 4 points along a piece (its straight steps halved until there are). */
function atLeastFour(pts) {
  let cur = pts;
  while (cur.length < DEG + 1) {
    const next = [];
    for (let k = 0; k < cur.length - 1; k++) next.push(cur[k], { x: (cur[k].x + cur[k + 1].x) / 2, y: (cur[k].y + cur[k + 1].y) / 2 });
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

/**
 * The frame cut of one body: its loops (the panel loop counter-clockwise seen from above, then the window's hole
 * clockwise), each a list of edges { top, back } -- `top` / `back` = { U (full knots), ctrl: [[x, y, z], ...] }, the
 * cubic curve on the top / the back surface through the cut's points (`back` null with no back surface) -- the
 * first control point of an edge is its start vertex, its last the next edge's start vertex (the same numbers).
 *   top, back   -- surfaces as written (topSurfaceAsWritten / backSurfaceAsWritten; back null = no back)
 *   spec, grid  -- the frame's 3D spec and the board's grid { W, H, nx, nz } (frameLoopsWorld's)
 * Also returns `offBack`: how many cut points the back surface does not reach (its x / y never cover them -- the
 * normal offset pulled the back in further than the frame's inset); those stand on the back's nearest boundary point.
 */
export function frameCutLoops({ top, back = null, spec, grid, subdiv = STEP_CUT_SUBDIV }) {
  const { W, H } = grid;
  let outer = cleanPieces(frameLoopPieces(spec, grid, subdiv));
  if (_area2(outer.map((pts) => pts[0])) < 0) outer = reversePieces(outer);
  const loops = [outer];
  const hole = windowHoleWorld(spec, W, H);
  if (hole) {
    const cell = frameLoopCell(grid);
    // clockwise seen from above: the top face's interior (outside the hole) on the left
    const c = [{ x: hole.x1, y: hole.y2 }, { x: hole.x2, y: hole.y2 }, { x: hole.x2, y: hole.y1 }, { x: hole.x1, y: hole.y1 }];
    loops.push(c.map((a, s) => {
      const b = c[(s + 1) % 4], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / cell)) * subdiv, pts = [];
      for (let k = 0; k <= n; k++) pts.push(k === n ? b : { x: a.x + (b.x - a.x) * (k / n), y: a.y + (b.y - a.y) * (k / n) });
      return pts;
    }));
  }
  // every cut point solved ONCE on each surface (a vertex shared by two edges gets the same numbers in both)
  const solved = new Map();
  let offBack = 0;
  const at = (p) => {
    const key = `${p.x},${p.y}`;
    let s = solved.get(key);
    if (s) return s;
    const t = solveXY(top, p.x, p.y, (p.x + W / 2) / W, (p.y + H / 2) / H);
    const zt = evalSurface(top, t.u, t.v).z;
    let zb = null, bx = p.x, by = p.y;
    if (back) {
      const b = solveXY(back, p.x, p.y, t.u, t.v), e = evalSurface(back, b.u, b.v);
      zb = e.z;
      if (!b.ok) { offBack++; bx = e.x; by = e.y; }
    }
    s = { x: p.x, y: p.y, zt, zb, bx, by };
    solved.set(key, s);
    return s;
  };
  const edges = loops.map((pieces) => pieces.map((raw) => {
    const pts = atLeastFour(raw).map(at);
    const t = [0];
    for (let k = 1; k < pts.length; k++) t.push(t[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    const L = t[t.length - 1];
    for (let k = 1; k < t.length; k++) t[k] /= L;
    t[t.length - 1] = 1;
    const cols = [pts.map((p) => p.x), pts.map((p) => p.y), pts.map((p) => p.zt)];
    if (back) cols.push(pts.map((p) => p.bx), pts.map((p) => p.by), pts.map((p) => p.zb));
    const { U, ctrl } = interpolateCubic(t, cols);
    const curve = (cx, cy, cz) => ({ U, ctrl: Array.from(cx, (x, k) => [x, cy[k], cz[k]]) });
    return { top: curve(ctrl[0], ctrl[1], ctrl[2]), back: back ? curve(ctrl[3], ctrl[4], ctrl[5]) : null };
  }));
  return { loops: edges, offBack };
}
