/**
 * core/bricks/stone-fills.js -- PORTABLE (see rng.js). STONE FILLS + OUTLINE FACES (Fred 2026-12-31, picked from the preview
 * sheet .evidence/stone-fills/sheet.png; prototypes .evidence/stone-fills/lib.mjs + patterns.mjs, ported here).
 *
 * A FILL is a periodic height field laid on the piece's OWN frame and clipped inside its outline at a border:
 *   the frame     fillFrameOf: the piece's deepest inside point (the pole, ornaments.js innerCircleOf) and its `up`; its four
 *                 sides (the 4 sharpest corners split the outline, as ornaments.js pieceSides) -- the two most across `up` are
 *                 the outer / inner, and a CURVED long side gives the fan centre C: the course then bends round it
 *                 (G.course: a along, b across), else it is straight (G.straight, also every lattice's frame)
 *   the border    one shared value (the motif's Fill border): absent = the drafted auto margin (0.045 - 0.08 in, from the
 *                 inscribed circle), 0 = the fill runs to the edge. A band piece in a run (orn.run, long) takes it on its two
 *                 long sides only, its lattice anchored on the board, so the fill runs on into the next piece
 *   the scale     one shared value (the motif's Fill scale): every LATERAL length of the pattern x scale, its depths kept --
 *                 the field is evaluated at (x, y) / scale on the piece scaled by 1 / scale (fitted patterns -- reeding, fan
 *                 grooves -- fit more, smaller repeats). 1 = the cell drawn on the sheet.
 * NO tool limit (Fred 2026-12-31, "Oublie la limite de la mèche" / "C'est à moi d'être vigilant"): no rule drops a pit or a
 * sliver for the ball, no width is floored at it, no size note -- the pattern is drawn as designed at the scale picked.
 *
 * Heights are inches cut DOWN from the face (<= 0), the ornaments.js convention. CLIP_FIELDS (kind -> spec -> field) is the
 * ONE table ornaments.js dispatches fit 'clip' through; STONE_FACE_FIELDS the outline faces height-profile.js STONE_FACES reads.
 */
import { valueNoise2 } from './noise2d.js';

const TAU = 2 * Math.PI, S3 = Math.sqrt(3);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const dome = (sd, w) => { const t = clamp01(-sd / w); return Math.sqrt(1 - (1 - t) * (1 - t)); }; // quarter-round shoulder
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? clamp01(((x - ax) * dx + (y - ay) * dy) / L2) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
function hash(i, j, k = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function insidePolygon(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > y) !== (P[j].y > y) && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c;
  return c;
}
const chainDist = (x, y, ch) => { let d = Infinity; for (let i = 0; i + 1 < ch.length; i++) d = Math.min(d, segDist(x, y, ch[i].x, ch[i].y, ch[i + 1].x, ch[i + 1].y)); return d; };
const circleSd = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
function teardropSd(x, y, cx, cy, a, b, th, taper) { // ornaments.js's own primitive
  const c = Math.cos(th), s = Math.sin(th), dx = x - cx, dy = y - cy;
  const p = dx * c + dy * s, q = -dx * s + dy * c;
  const bb = b * Math.max(0.08, 1 - taper * clamp01((p / a + 1) / 2) ** 1.5);
  return (Math.hypot(p / a, q / bb) - 1) * Math.min(a, bb);
}
function arcSd(x, y, cx, cy, r, a0, span, half) { // ornaments.js's own primitive
  const dx = x - cx, dy = y - cy;
  let t = Math.atan2(dy, dx) - a0; t -= TAU * Math.floor(t / TAU);
  if (t <= span) return Math.abs(Math.hypot(dx, dy) - r) - half;
  const e0 = Math.hypot(dx - r * Math.cos(a0), dy - r * Math.sin(a0)), e1 = Math.hypot(dx - r * Math.cos(a0 + span), dy - r * Math.sin(a0 + span));
  return Math.min(e0, e1) - half;
}
function barSd(x, y, cx, cy, tx, ty, hl, hw, rr) { // a rounded rectangle (a hazarbaf brick)
  const dx = x - cx, dy = y - cy, pa = Math.abs(dx * tx + dy * ty) - hl + rr, pb = Math.abs(-dx * ty + dy * tx) - hw + rr;
  return Math.hypot(Math.max(pa, 0), Math.max(pb, 0)) + Math.min(Math.max(pa, pb), 0) - rr;
}
function hexReduce(X, Y) {
  const j0 = Math.floor(Y / (S3 / 2));
  let best = null;
  for (const j of [j0, j0 + 1]) { const i0 = Math.floor(X - 0.5 * j); for (const i of [i0, i0 + 1]) { const lx = i + 0.5 * j, ly = (j * S3) / 2, d = (X - lx) ** 2 + (Y - ly) ** 2; if (!best || d < best.d) best = { d, i, j, qx: X - lx, qy: Y - ly }; } }
  return best;
}
const sq = (X) => X - Math.round(X);
const softmin = (vals, k) => { let m = Infinity; for (const v of vals) if (v < m) m = v; let s = 0; for (const v of vals) s += Math.exp(-(v - m) / k); return m - k * Math.log(s); };

// ------------------------------------------------------------------------------------------------ the piece's own frame
/** The auto border (in): the drafted margin, 0.045 - 0.08 in from the inscribed circle's radius r. */
export const fillAutoBorderIn = (r) => Math.min(0.08, Math.max(0.045, 0.2 * r + 0.01));
/** A band piece in a run lays its fill as a continuous strip (border on the long sides, the lattice anchored on the board)
 *  when it is at least this many times as long as it is deep; a shorter one (a square tile) takes the border all round. */
export const FILL_RUN_ASPECT = 1.5;
/**
 * The frame a fill lays on, in the SCALED space (board inches / k). P the piece, Q its clean outline (no repeated /
 * straight-through points), up its unit up, pole { x, y, r } its deepest inside point (board inches);
 * opts = { k (the fill scale), borderIn (null = auto), insetIn (a quoin's edge treatment: the fill keeps inside it),
 * run (a band run's long piece), motifField (ornaments.js's, for the rosettes) }.
 */
export function fillFrameOf(P0, Q0, up, pole0, opts = {}) {
  const k = opts.k > 0 ? opts.k : 1, sc = (p) => ({ x: p.x / k, y: p.y / k });
  const P = P0.map(sc), Q = Q0.map(sc), n = Q.length, u = { x: -up.y, y: up.x };
  const pole = { x: pole0.x / k, y: pole0.y / k, r: pole0.r / k }, r = pole.r;
  let outer = null, inner = null, e1 = null, e2 = null, C = null;
  if (n >= 4) {
    // the 4 sharpest corners -> 4 sides (as ornaments.js pieceSides)
    const turn = Q.map((b, i) => { const a = Q[(i + n - 1) % n], c = Q[(i + 1) % n], d1x = b.x - a.x, d1y = b.y - a.y, d2x = c.x - b.x, d2y = c.y - b.y; return Math.abs(Math.atan2(d1x * d2y - d1y * d2x, d1x * d2x + d1y * d2y)); });
    const corners = turn.map((t, i) => [t, i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).slice(0, 4).map((p) => p[1]).sort((a, b) => a - b);
    const chains = corners.map((c, j) => { const e = corners[(j + 1) % 4], ch = []; for (let i = c; ; i = (i + 1) % n) { ch.push(Q[i]); if (i === e) break; } return ch; });
    const along = (ch) => { const a = ch[0], b = ch[ch.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return Math.abs(((b.x - a.x) * u.x + (b.y - a.y) * u.y) / L); };
    const mean = (ch) => ch.reduce((t, p) => t + p.x * up.x + p.y * up.y, 0) / ch.length;
    const order = [0, 1, 2, 3].sort((a, b) => along(chains[b]) - along(chains[a]) || a - b);
    const [l1, l2] = [chains[order[0]], chains[order[1]]];
    [e1, e2] = [chains[order[2]], chains[order[3]]];
    outer = mean(l1) > mean(l2) ? l1 : l2; inner = outer === l1 ? l2 : l1;
    // a curved long side -> the fan centre (the circle through its ends and middle)
    for (const ch of [inner, outer]) {
      if (C || ch.length < 3) continue;
      const a = ch[0], b = ch[ch.length - 1], mid = ch[(ch.length / 2) | 0], L = Math.hypot(b.x - a.x, b.y - a.y);
      const sag = Math.abs((b.x - a.x) * (mid.y - a.y) - (b.y - a.y) * (mid.x - a.x)) / (L || 1);
      if (sag < 0.003 / k) continue;
      const ax = a.x, ay = a.y, bx = b.x, by = b.y, cx = mid.x, cy = mid.y, dd = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      if (!(Math.abs(dd) > 1e-12)) continue;
      C = { x: ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / dd,
        y: ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / dd };
    }
  }
  const G = { P, up, u, pole, r, k, C, sides: outer ? { outer, inner, a: e1, b: e2 } : null, motifField: opts.motifField || null };
  // THE BORDER (one shared value, board inches): absent = the auto drafted margin, 0 = the fill runs to the edge; a quoin's
  // edge treatment adds its width (the fill keeps inside it)
  const borderIn = opts.borderIn != null && Number.isFinite(+opts.borderIn) && +opts.borderIn >= 0 ? +opts.borderIn : fillAutoBorderIn(pole0.r);
  G.m = (borderIn + (opts.insetIn > 0 ? opts.insetIn : 0)) / k;
  G.band = !!(opts.run && outer);
  // the run's lattice is anchored on the BOARD (a along from the board's origin / the fan's own angle), so the next piece of
  // the run carries on where this one stops; a lone piece's is anchored on its pole
  const a0 = G.band ? pole.x * u.x + pole.y * u.y : 0;
  G.straight = (x, y) => { const dx = x - pole.x, dy = y - pole.y; return { a: dx * u.x + dy * u.y + a0, b: dx * up.x + dy * up.y }; };
  if (C) {
    const r0x = pole.x - C.x, r0y = pole.y - C.y, rhoP = Math.hypot(r0x, r0y);
    const sgnU = Math.sign(r0x * u.y - r0y * u.x) || 1, sgnB = Math.sign(r0x * up.x + r0y * up.y) || 1, phi0 = G.band ? Math.atan2(r0y, r0x) : 0;
    G.rhoP = rhoP; G.sgnB = sgnB;
    G.course = (x, y) => { const rx = x - C.x, ry = y - C.y; const phi = Math.atan2(r0x * ry - r0y * rx, r0x * rx + r0y * ry) + sgnU * phi0; return { a: sgnU * phi * rhoP, b: sgnB * (Math.hypot(rx, ry) - rhoP), phi: sgnU * phi }; };
  } else G.course = G.straight;
  const cs = P.map((p) => G.course(p.x, p.y));
  G.aMin = Math.min(...cs.map((c) => c.a)); G.aMax = Math.max(...cs.map((c) => c.a));
  G.bMin = Math.min(...cs.map((c) => c.b)); G.bMax = Math.max(...cs.map((c) => c.b));
  G.dEdge = (x, y) => { let d = Infinity; for (let i = 0, l = P.length - 1; i < P.length; l = i++) d = Math.min(d, segDist(x, y, P[l].x, P[l].y, P[i].x, P[i].y)); return d; };
  G.dLong = outer ? (x, y) => Math.min(chainDist(x, y, outer), chainDist(x, y, inner)) : G.dEdge;
  G.sideDists = outer ? (x, y) => [chainDist(x, y, outer), chainDist(x, y, inner), chainDist(x, y, e1), chainDist(x, y, e2)] : (x, y) => [G.dEdge(x, y)];
  return G;
}
/** The fill's height (in, <= 0) at board point (x, y) of the piece G was laid for -- the field at the scaled point, its
 *  pixel facts px = { d (to the nearest edge), dm (to the border's edges), t = dm - border (> 0: the fill's area) }. */
export function fillHeightAt(field, G, x, y) {
  const xs = x / G.k, ys = y / G.k;
  if (!insidePolygon(xs, ys, G.P)) return { h: 0, t: -1 };
  const d = G.dEdge(xs, ys), dm = G.band ? G.dLong(xs, ys) : d, t = dm - G.m;
  const v = field.h(xs, ys, G, { d, t, dm });
  return { h: v <= 0 ? v : 0, t };
}

// ------------------------------------------------------------------------------------------------ the fills
/** Vermiculated rustication: a jittered Voronoi net of rounded pits; the ridges are the face, the border is the outer ridge.
 *  cellIn = the seed spacing; ridge half-width 0.015 in, pits 0.05 deep, quarter-round walls (0.018 in). */
function vermiculated({ cellIn: s }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const gx = x / s, gy = y / s, ci = Math.floor(gx), cj = Math.floor(gy), pts = [];
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { const i = ci + di, j = cj + dj; pts.push([(i + 0.1 + 0.8 * hash(i, j, 1)) * s, (j + 0.1 + 0.8 * hash(i, j, 2)) * s]); }
    let b = 0, bd = Infinity;
    for (let q = 0; q < pts.length; q++) { const d = (x - pts[q][0]) ** 2 + (y - pts[q][1]) ** 2; if (d < bd) { bd = d; b = q; } }
    const e = [];
    let rin = Infinity;
    for (let q = 0; q < pts.length; q++) if (q !== b) { const L = Math.hypot(pts[q][0] - pts[b][0], pts[q][1] - pts[b][1]); rin = Math.min(rin, L / 2); e.push(((x - pts[q][0]) ** 2 + (y - pts[q][1]) ** 2 - bd) / (2 * L)); }
    e.sort((p, q) => p - q);
    // rounded pits: the cell's edge distance blended with its seed's inscribed circle (the corners round off, as the photo's)
    const es = 0.8 * softmin(e.slice(0, 3), 0.05 * s) + 0.2 * (rin - Math.sqrt(bd)), wr = 0.015 * (0.85 + 0.3 * valueNoise2(7, x / (1.5 * s), y / (1.5 * s)));
    const e2 = softmin([es, px.t], 0.02); // the border joins the pit with a rounded corner
    if (e2 <= wr) return 0;
    const t = clamp01((e2 - wr) / 0.018);
    return -0.05 * Math.sqrt(1 - (1 - t) * (1 - t));
  } };
}
/** Diamond diaper: chip-carved pyramids on a diamond lattice (W along, 1.6 W across), apex at the face, valleys 0.04 deep.
 *  frame 'straight' = one straight lattice on the piece's axes; 'course' = bent round the curve (fans). */
function diaper({ cellIn: W, frame = 'straight' }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = frame === 'course' ? G.course(x, y) : G.straight(x, y);
    const sA = a / W, sB = b / (1.6 * W), s = sA + sB + 0.5, t = sA - sB + 0.5;
    const f = 1 - 2 * Math.max(Math.abs(s - Math.floor(s) - 0.5), Math.abs(t - Math.floor(t) - 0.5));
    return -0.04 * (1 - f);
  } };
}
/** A 6-point star's boundary radius along direction phi (points at 30 + 60k deg). */
function starRadius(phi, Ro, Ri) {
  const k = Math.floor((phi - Math.PI / 6) / (Math.PI / 6)), a0 = Math.PI / 6 + k * (Math.PI / 6), a1 = a0 + Math.PI / 6;
  const r0 = (((k % 2) + 2) % 2) === 0 ? Ro : Ri, r1 = r0 === Ro ? Ri : Ro;
  const p0 = [r0 * Math.cos(a0), r0 * Math.sin(a0)], p1 = [r1 * Math.cos(a1), r1 * Math.sin(a1)], dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  const c = Math.cos(phi), s = Math.sin(phi), den = c * dy - s * dx;
  return (p0[0] * dy - p0[1] * dx) / den;
}
/** Raised flat hexagons (a V-groove bevel between them), every third cell a sunken 6-point star pyramid, an incised 6-dimple
 *  flower in each hexagon. cellIn = the cell spacing. */
function hexStar({ cellIn: T }) {
  const rd = 0.034 / T, depth = 0.0625;
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.straight(x, y), q = hexReduce(a / T, b / T);
    const star = ((((q.i - q.j) % 3) + 3) % 3) === 0, rho = Math.hypot(q.qx, q.qy), phi = Math.atan2(q.qy, q.qx);
    let hd = 0;
    for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) hd = Math.max(hd, Math.abs(q.qx * Math.cos(ang) + q.qy * Math.sin(ang)));
    const e = 0.5 - hd, bev = 0.07; // the edge distance in the cell; the bevel into the groove
    let h = -depth * 0.6 * (1 - clamp01(e / bev));
    if (star) { const R = starRadius(phi, 0.577, 0.333); if (rho < R) h = Math.min(h, -depth * (1 - rho / R)); }
    else {
      let f = 0;
      for (let j = 0; j < 6; j++) { const an = (j * Math.PI) / 3; f = Math.max(f, dome(circleSd(q.qx, q.qy, 0.16 * Math.cos(an), 0.16 * Math.sin(an), rd), rd)); }
      f = Math.max(f, dome(circleSd(q.qx, q.qy, 0, 0, rd * 0.9), rd));
      h = Math.min(h, -0.018 * f);
    }
    return h;
  } };
}
/** Punched-dot ground: staggered rows of round pits (0.068 in across, 0.025 deep) at pitch p; the rows follow the course
 *  (each row fitted to its own arc length round a curve); a dot stays a whole dot inside the border. */
function dots({ pitchIn: p }) {
  const rd = 0.034, dd = 0.025, R = (rd * rd + dd * dd) / (2 * dd);
  return { h: (x, y, G, px) => {
    if (px.t < rd) return 0;
    const { a, b } = G.course(x, y), pr = 0.866 * p, j0 = Math.round(b / pr);
    let best = Infinity;
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      const bj = j * pr, kk = G.C ? (G.rhoP + G.sgnB * bj) / G.rhoP : 1, arc = a * kk, off = (j & 1) ? p / 2 : 0;
      const n = Math.round((arc - off) / p); best = Math.min(best, Math.hypot(arc - off - n * p, b - bj));
    }
    if (best >= rd) return 0;
    return -(dd - (R - Math.sqrt(R * R - best * best)));
  } };
}
/** Fish-scale imbrication: staggered rows of overlapping discs along the course; each visible scale drops 0.03 in behind the
 *  lip of the scale in front and rises back to the face. cellIn = the scale's width. */
function fishScale({ cellIn: S }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.course(x, y), hr = 0.5 * S, Rs = 0.6 * S, j0 = Math.floor(b / hr);
    for (let j = j0 - 2; j <= j0 + 3; j++) { // the lowest row whose disc holds the point is in front
      const off = (j & 1) ? S / 2 : 0, kk = Math.round((a - off) / S), cx = kk * S + off, cb = j * hr;
      if (Math.hypot(a - cx, b - cb) >= Rs) continue;
      const offp = ((j - 1) & 1) ? S / 2 : 0, kp = Math.round((a - offp) / S);
      let e = Infinity;
      for (const q of [kp - 1, kp, kp + 1]) e = Math.min(e, Math.hypot(a - (q * S + offp), b - (j - 1) * hr) - Rs);
      return -0.03 * (1 - clamp01(e / (0.4 * S)));
    }
    return 0;
  } };
}
/** Woven strapwork: two diagonal families of flat straps (0.6 of the pitch wide), over / under alternating, the under strap
 *  stepping 0.02 in down to meet the over strap's edge; ground 0.0625 deep. On the course (it follows a band). */
function woven({ pitchIn: P }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.course(x, y), s = (a + b) / Math.SQRT2 / P, t = (a - b) / Math.SQRT2 / P;
    const i = Math.round(s), j = Math.round(t), dA = Math.abs(s - i) * P, dB = Math.abs(t - j) * P, hw = 0.3 * P, depth = 0.0625;
    const inA = dA < hw, inB = dB < hw, aOver = ((i + j) & 1) === 0, sh = Math.min(0.02, hw);
    const strap = (d) => -depth * (1 - dome(d - hw, sh));
    if (inA && inB) return aOver ? strap(dA) : strap(dB);
    if (inA || inB) {
      const own = inA ? dA : dB, other = inA ? dB : dA, under = inA ? !aOver : aOver;
      let h = strap(own);
      if (under) { const e = other - hw, ramp = 0.05; if (e < ramp) h -= 0.02 * (1 - e / ramp); }
      return h;
    }
    return -depth;
  } };
}
/** Hazarbaf (Persian brick-bond relief): short raised BARS on a recessed ground, a hex lattice of cell T. 'pinwheel' = the
 *  honeycomb's edges as bars, each shifted along itself so three meet in a pinwheel; 'stars' = 6 radial bars per lattice
 *  point + round studs between the stars. Flat tops, rounded 0.015 in shoulders, ground 0.0625 deep. */
const HAZ = { pinwheel: [], stars: [] };
for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
  const cx = i + 0.5 * j, cy = (j * S3) / 2;
  if (Math.hypot(cx, cy) > 2.2) continue;
  for (let q = 0; q < 3; q++) { const an = (q * Math.PI) / 3, nx = Math.cos(an), ny = Math.sin(an), tx = -ny, ty = nx; HAZ.pinwheel.push({ kind: 'bar', cx: cx + 0.5 * nx + 0.16 * tx, cy: cy + 0.5 * ny + 0.16 * ty, tx, ty, hl: 0.24, hw: 0.09 }); }
  for (let q = 0; q < 6; q++) { const an = (q * Math.PI) / 3, tx = Math.cos(an), ty = Math.sin(an); HAZ.stars.push({ kind: 'bar', cx: cx + 0.27 * tx, cy: cy + 0.27 * ty, tx, ty, hl: 0.16, hw: 0.06 }); }
  for (let q = 0; q < 6; q++) { const an = Math.PI / 6 + (q * Math.PI) / 3; HAZ.stars.push({ kind: 'stud', cx: cx + 0.577 * Math.cos(an), cy: cy + 0.577 * Math.sin(an), r: 0.075 }); }
}
for (const key of Object.keys(HAZ)) HAZ[key] = Object.freeze(HAZ[key].filter((e) => Math.hypot(e.cx, e.cy) < 1.1));
function hazarbaf({ cellIn: T, layout }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.straight(x, y), q = hexReduce(a / T, b / T), depth = 0.0625, sh = 0.015 / T;
    let f = 0;
    for (const e of HAZ[layout]) {
      const sd = e.kind === 'bar' ? barSd(q.qx, q.qy, e.cx, e.cy, e.tx, e.ty, e.hl, e.hw, 0.3 * e.hw) : circleSd(q.qx, q.qy, e.cx, e.cy, e.r);
      if (sd < 0) f = Math.max(f, dome(sd, sh));
    }
    return -depth * (1 - f);
  } };
}
/** Star lattices (Hankin, polygons in contact): from each edge midpoint of a tiling two rays at the contact angle, each
 *  meeting its neighbour's inside the polygon. Tag 'A' = the ray leaving the midpoint forward round the polygon: at every
 *  midpoint the A strap is over, so the crossings alternate along a strap. '488' = octagons + squares (8-point stars),
 *  '31212' = dodecagons + triangles. */
function regPoly(cx, cy, n, apothem, rot) { const R = apothem / Math.cos(Math.PI / n); return Array.from({ length: n }, (_, q) => ({ x: cx + R * Math.cos(rot + (TAU * q) / n), y: cy + R * Math.sin(rot + (TAU * q) / n) })); }
function hankin(V, theta) {
  const n = V.length, cx = V.reduce((s, p) => s + p.x, 0) / n, cy = V.reduce((s, p) => s + p.y, 0) / n, E = [];
  for (let i = 0; i < n; i++) {
    const a = V[i], b = V[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y), tx = (b.x - a.x) / L, ty = (b.y - a.y) / L, M = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let nx = -ty, ny = tx; if ((cx - M.x) * nx + (cy - M.y) * ny < 0) { nx = -nx; ny = -ny; }
    E.push({ M, f: { x: Math.cos(theta) * tx + Math.sin(theta) * nx, y: Math.cos(theta) * ty + Math.sin(theta) * ny }, bk: { x: -Math.cos(theta) * tx + Math.sin(theta) * nx, y: -Math.cos(theta) * ty + Math.sin(theta) * ny } });
  }
  const S = [];
  for (let i = 0; i < n; i++) {
    const A = E[i], B = E[(i + 1) % n], den = A.f.x * B.bk.y - A.f.y * B.bk.x;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((B.M.x - A.M.x) * B.bk.y - (B.M.y - A.M.y) * B.bk.x) / den, X = { x: A.M.x + A.f.x * s, y: A.M.y + A.f.y * s };
    S.push({ ax: A.M.x, ay: A.M.y, bx: X.x, by: X.y, Mx: A.M.x, My: A.M.y, tag: 'A' }, { ax: B.M.x, ay: B.M.y, bx: X.x, by: X.y, Mx: B.M.x, My: B.M.y, tag: 'B' });
  }
  return S;
}
const segToOrigin = (s) => segDist(0, 0, s.ax, s.ay, s.bx, s.by);
function tiling(kind, theta) {
  const S = [];
  if (kind === '488') {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { S.push(...hankin(regPoly(i, j, 8, 0.5, Math.PI / 8), theta)); S.push(...hankin(regPoly(i + 0.5, j + 0.5, 4, 0.20711, 0), theta)); }
    return S.filter((s) => segToOrigin(s) < 0.85);
  }
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const cx = i + 0.5 * j, cy = (j * S3) / 2;
    if (Math.hypot(cx, cy) > 2.5) continue;
    S.push(...hankin(regPoly(cx, cy, 12, 0.5, -Math.PI / 12), theta));
    S.push(...hankin(regPoly(cx + 0.5, cy + S3 / 6, 3, 1 / S3 - 0.5, Math.PI / 6), theta));
    S.push(...hankin(regPoly(cx + 1, cy + S3 / 3, 3, 1 / S3 - 0.5, Math.PI / 2), theta));
  }
  return S.filter((s) => segToOrigin(s) < 0.75);
}
/** spec: cellIn, thetaDeg (the contact angle), tiling '488' | '31212', strapIn (the strap's width), interlace (over / under
 *  steps), double (an incised centre line: the double-line strap), filler (an inset raised panel in every ground cell),
 *  rosettes ([star cell motif, square cell motif]: ornaments.js motifs, raised, in the 488 star and square cells). */
function lattice(o) {
  const T = o.cellIn, segs = tiling(o.tiling, (o.thetaDeg * Math.PI) / 180), depth = 0.0625;
  const hw = o.strapIn / 2 / T, sh = Math.min(hw, 0.03 / T);
  let rStar = Infinity, rSq = Infinity;
  for (const s of segs) { rStar = Math.min(rStar, segToOrigin(s)); rSq = Math.min(rSq, segDist(0.5, 0.5, s.ax, s.ay, s.bx, s.by)); }
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.straight(x, y), X = a / T, Y = b / T;
    let qx, qy;
    if (o.tiling === '488') { qx = sq(X); qy = sq(Y); } else { const q = hexReduce(X, Y); qx = q.qx; qy = q.qy; }
    let d1 = Infinity, s1 = null;
    for (const s of segs) { const d = segDist(qx, qy, s.ax, s.ay, s.bx, s.by); if (d < d1) { d1 = d; s1 = s; } }
    if (o.interlace && s1.tag === 'B') {
      let dOver = Infinity;
      for (const s of segs) if (s.tag === 'A' && Math.abs(s.Mx - s1.Mx) < 1e-6 && Math.abs(s.My - s1.My) < 1e-6) dOver = Math.min(dOver, segDist(qx, qy, s.ax, s.ay, s.bx, s.by));
      if (dOver < hw) return -depth * (1 - dome(dOver - hw, sh));
      if (d1 < hw) { const e = dOver - hw, ramp = 0.06 / T; let h = -depth * (1 - dome(d1 - hw, sh)); if (e < ramp) h -= 0.02 * (1 - e / ramp); return h; }
    }
    if (d1 < hw) {
      let h = -depth * (1 - dome(d1 - hw, sh));
      if (o.double) { const g = 0.3 * hw; if (d1 < g) h = Math.min(h, -0.016 * dome(d1 - g, g)); }
      return h;
    }
    if (o.filler) { const gF = 0.07 / T; if (d1 > hw + gF) return -depth + (depth - 0.01) * dome(-(d1 - hw - gF), 0.02 / T); }
    if (o.rosettes && G.motifField && o.tiling === '488') {
      const r1 = Math.hypot(qx, qy), D1 = 2 * 0.92 * (rStar - hw);
      if (r1 < D1 / 2) return -depth * (1 - G.motifField(o.rosettes[0], qx / D1, -qy / D1, 'rounded', D1 * T * G.k, 'raised'));
      const sx = qx - Math.sign(qx) * 0.5, sy = qy - Math.sign(qy) * 0.5, D2 = 2 * 0.9 * (rSq - hw);
      if (Math.hypot(sx, sy) < D2 / 2) return -depth * (1 - G.motifField(o.rosettes[1], sx / D2, -sy / D2, 'rounded', D2 * T * G.k, 'raised'));
    }
    return -depth;
  } };
}
/** An original strapwork tile (mirror-symmetric both ways, cell T): interlocking corner circles, a centre ring, a scroll in
 *  each quarter curling round a round eye with a tail to the ring, a leaf on each axis. Ribbons 0.0625 in wide (at the
 *  sheet's 0.55 in cell); ground 0.0625 deep. */
function arabesque({ cellIn: T }) {
  const hw = 0.03125 / T, sh = Math.min(hw, 0.025 / T);
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.straight(x, y), X = Math.abs(sq(a / T)), Y = Math.abs(sq(b / T));
    const sds = [
      Math.abs(Math.hypot(X - 0.5, Y - 0.5) - 0.5) - hw,
      Math.abs(Math.hypot(X, Y) - 0.16) - hw,
      arcSd(X, Y, 0.3, 0.3, 0.095, (255 * Math.PI) / 180, (290 * Math.PI) / 180, hw),
      segDist(X, Y, 0.3 + 0.095 * Math.cos((255 * Math.PI) / 180), 0.3 + 0.095 * Math.sin((255 * Math.PI) / 180), 0.16 * Math.cos(0.45), 0.16 * Math.sin(0.45)) - hw,
    ];
    let f = 0;
    for (const sd of sds) if (sd < 0) f = Math.max(f, dome(sd, sh));
    for (const [cx, cy, th] of [[0.34, 0, 0], [0, 0.34, Math.PI / 2]]) { const sd = teardropSd(X, Y, cx, cy, 0.1, 0.05, th, 0.9); if (sd < 0) f = Math.max(f, dome(sd, 0.035)); }
    return -0.0625 * (1 - f);
  } };
}
/** Ataurique-style floral fill (original): a 6-petal pointed flower with a round boss on each hex lattice point, a 3-leaf
 *  split palmette in each triangle between three flowers; ground 0.0625 deep. */
function floral({ cellIn: T }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.straight(x, y), q = hexReduce(a / T, b / T), X = q.qx, Y = q.qy;
    let f = 0;
    for (let j = 0; j < 6; j++) { const th = (j * Math.PI) / 3, sd = teardropSd(X, Y, 0.19 * Math.cos(th), 0.19 * Math.sin(th), 0.15, 0.07, th, 0.95); if (sd < 0) f = Math.max(f, dome(sd, 0.04)); }
    const boss = circleSd(X, Y, 0, 0, 0.07); if (boss < 0) f = Math.max(f, dome(boss, 0.05));
    let best = null;
    for (let j = 0; j < 6; j++) { const an = Math.PI / 6 + (j * Math.PI) / 3, cx = 0.577 * Math.cos(an), cy = 0.577 * Math.sin(an), d = Math.hypot(X - cx, Y - cy); if (!best || d < best.d) best = { d, cx, cy, an }; }
    for (const da of [0, (2 * Math.PI) / 3, (-2 * Math.PI) / 3]) {
      const th = best.an + da, sd = teardropSd(X, Y, best.cx + 0.1 * Math.cos(th), best.cy + 0.1 * Math.sin(th), 0.1, 0.045, th, 0.9);
      if (sd < 0) f = Math.max(f, dome(sd, 0.03));
    }
    return -0.0625 * (1 - f);
  } };
}
/** Scrolling vine (original): two sine stems crossing over / under along the course, a spiral tendril round a round eye off
 *  every crest, a leaf in every lens between the stems. The wavelength is FITTED to the piece's field height (whole waves
 *  along) x the fill scale -- a smaller scale lays more, smaller rows of vine across the piece; stems 0.05 x the wavelength. */
function vine() {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { a, b } = G.course(x, y), rowH = Math.max(1e-6, (G.bMax - G.bMin - 2 * G.m) * G.k), b0 = (G.bMax + G.bMin) / 2;
    const lam = rowH / 1.05, A = 0.22 * lam, k = TAU / lam, hw = 0.05 * lam, sh = Math.min(hw, 0.02);
    let bb = b - b0; bb -= rowH * Math.round(bb / rowH); // the rows across (one at scale 1)
    const phi = k * a, sn = Math.sin(phi), cs = Math.cos(phi);
    const dS = [1, -1].map((sg) => Math.abs(bb - sg * A * sn) / Math.sqrt(1 + (A * k * cs) ** 2));
    const kc = Math.round((2 * a) / lam), oneOver = (kc & 1) === 0, nearX = Math.abs(a - (kc * lam) / 2) < 0.12 * lam;
    let f = 0;
    for (let s = 0; s < 2; s++) if (dS[s] < hw) {
      let g = dome(dS[s] - hw, sh);
      if (nearX && dS[1 - s] < hw) g = (s === 0) === oneOver ? g : -1; // the over stem owns the crossing
      else if (nearX && ((s === 0) !== oneOver) && dS[1 - s] < hw + 0.05) g -= 0.32 * (1 - (dS[1 - s] - hw) / 0.05);
      f = Math.max(f, Math.max(g, 0));
    }
    const n = Math.floor((a - lam / 4) / (lam / 2) + 0.5), ac = lam / 4 + n * (lam / 2), top = (n & 1) === 0 ? 1 : -1;
    for (const side of [1, -1]) {
      const cy = side * (A + 0.17 * lam), cx = ac + side * top * 0.02 * lam, r = 0.1 * lam, a0 = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      const sd = Math.min(arcSd(a, bb, cx, cy, r, a0, (290 * Math.PI) / 180, hw * 0.85), segDist(a, bb, ac, side * A, cx + r * Math.cos(a0), cy + r * Math.sin(a0)) - hw * 0.85);
      if (sd < 0) f = Math.max(f, dome(sd, sh));
    }
    const lf = teardropSd(a, bb, ac, 0, 0.17 * lam, 0.07 * lam, (n & 1) ? 0 : Math.PI, 0.9);
    if (lf < 0) f = Math.max(f, dome(lf, 0.03));
    return -0.0625 * (1 - f);
  } };
}
/** Fan grooves: grooves radiating from the fan centre (a curved piece's own; a straight piece's: a point below its inner
 *  side), whole grooves fitted across the field at 0.11 in spacing at the pole, 0.08 in wide, 0.025 deep. profile
 *  'rounded' = round-bottomed flutes, 'beveled' = V-cuts. */
function fanGrooves({ profile = 'rounded' }) {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    if (!G._fan) {
      const F = G.C || { x: G.pole.x - G.up.x * (1.2 * G.r + 0.25), y: G.pole.y - G.up.y * (1.2 * G.r + 0.25) };
      const r0x = G.pole.x - F.x, r0y = G.pole.y - F.y, rhoP = Math.hypot(r0x, r0y);
      const angs = G.P.map((p) => Math.atan2(r0x * (p.y - F.y) - r0y * (p.x - F.x), r0x * (p.x - F.x) + r0y * (p.y - F.y)));
      G._fan = { F, r0x, r0y, rhoP, lo: Math.min(...angs) + G.m / rhoP, hi: Math.max(...angs) - G.m / rhoP };
    }
    const { F, r0x, r0y, rhoP, lo, hi } = G._fan;
    const rx = x - F.x, ry = y - F.y, rho = Math.hypot(rx, ry), ang = Math.atan2(r0x * ry - r0y * rx, r0x * rx + r0y * ry);
    const span = hi - lo, n = Math.max(1, Math.round((span * rhoP) / 0.11)), step = span / n, kk = Math.min(n - 1, Math.max(0, Math.floor((ang - lo) / step)));
    const q = Math.abs(ang - (lo + (kk + 0.5) * step)) * rho, hw = 0.04, gd = 0.025, end = clamp01(px.t / 0.03);
    if (q >= hw) return 0;
    if (profile === 'beveled') return -gd * (1 - q / hw) * end;
    const R = (hw * hw + gd * gd) / (2 * gd);
    return -(gd - (R - Math.sqrt(R * R - q * q))) * end;
  } };
}
/** Reeding along the course: convex half-round reeds 0.09 in pitch, whole reeds fitted across the field, concentric round a
 *  curve, ending at the border; 0.025 deep between two reeds. */
function reeding() {
  return { h: (x, y, G, px) => {
    if (px.t <= 0) return 0;
    const { b } = G.course(x, y), lo = G.bMin + G.m, hi = G.bMax - G.m, n = Math.max(1, Math.round((hi - lo) / 0.09)), p = (hi - lo) / n;
    const kk = Math.min(n - 1, Math.max(0, Math.floor((b - lo) / p))), q = (b - (lo + (kk + 0.5) * p)) / (p / 2);
    return -0.025 * (1 - Math.sqrt(Math.max(0, 1 - q * q))) * clamp01(px.t / 0.025);
  } };
}

/** THE TABLE fit 'clip' dispatches through (ornaments.js): kind -> (spec) -> field { h(x, y, G, px) }. */
export const CLIP_FIELDS = Object.freeze({ vermiculated, diaper, hexStar, dots, fishScale, woven, hazarbaf, lattice, arabesque, floral, vine, fanGrooves, reeding });

// ------------------------------------------------------------------------------------------------ outline faces
/**
 * The OUTLINE FACES (Fred 2026-12-31, the sheet's outline rows): a quoin face DEFINED by the distance to the stone's edge,
 * so it follows any outline. Each = (x, y, G, px) -> inches below the face top (<= 0), px = { d (to the edge, inside the
 * edge treatment), t = d - the auto border }. Read by height-profile.js STONE_FACES.
 */
export const STONE_FACE_FIELDS = Object.freeze({
  // stepped insets: 1-3 rings 0.06 in wide inside a 0.05 in margin, each 0.018 in down (a 0.01 in riser), as many as fit
  stepped: (x, y, G, px) => {
    const m0 = 0.05, wq = 0.06, st = 0.018, n = Math.max(1, Math.min(3, Math.floor((G.r - m0 - 0.04) / wq)));
    let h = 0;
    for (let q = 0; q < n; q++) h -= st * clamp01((px.d - (m0 + q * wq)) / 0.01);
    return h;
  },
  // chamfered sunk panel: a flat rim at the face, a 45 deg chamfer down to a flat panel 0.05 in deep, an inset copy of the outline
  sunk_panel: (x, y, G, px) => {
    const rim = Math.min(0.07, 0.3 * G.r), c = Math.min(0.05, 0.25 * G.r);
    return -c * clamp01((px.d - rim) / c);
  },
  // cushion (pulvinated): a quarter round from every side to the crown over a smooth minimum of the four sides' distances
  pulvinated: (x, y, G) => {
    const ds = Math.max(0, softmin(G.sideDists(x, y), 0.03)), t = clamp01(ds / (0.9 * G.r));
    return -0.07 * (1 - Math.sqrt(1 - (1 - t) * (1 - t)));
  },
  // central boss: a sunk field inside the border (quarter-round wall) with a domed round boss on the inscribed circle
  boss: (x, y, G, px) => {
    const depth = 0.045, field = -depth * Math.sqrt(1 - (1 - clamp01(px.t / 0.025)) ** 2);
    const rb = Math.max(0.05, 0.85 * (G.r - G.m) - 0.02), rho = Math.hypot(x - G.pole.x, y - G.pole.y);
    const bossH = rho < rb ? -depth * (1 - Math.sqrt(1 - (rho / rb) ** 2)) : -Infinity;
    return Math.max(field, bossH);
  },
});
