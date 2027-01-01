/**
 * core/bricks/hub-fan.js — PORTABLE (see rng.js). Fred 2027-01-01 (the fan options sheet, option A "hub piece"): a
 * corner's fan is EVEN WEDGES BY ANGLE about its centre, each stopped square where its inner end is the smallest face a
 * brick may have (fan-centre.js FAN_MIN_TIP_OF_HEIGHT x the brick height), with ONE HUB piece in the middle. Before,
 * every slice ran to the centre point (a needle: 62 % of fan pieces had a tip under 25 degrees).
 *
 * The 1.2 x ceiling (piece-plan.js CLOSER_MAX_FRACTION) holds for the hub too: a hub over it is laid as another ring of
 * wedges round a smaller hub (the ring's count planned like any run, from the length of its outer edge), and a wedge over
 * it is cut in two across its length. Every joint is the declared joint, straight, one width.
 *
 *   hubFan(raw, centre, a0, a1, ends, count, rule) -> { polygons, hubIndex }
 *
 * `raw`: the fan's whole ground; `centre`: the point its wedges turn about (the corner's q; for a notch's quad the point
 * its two sides meet at, outside the ground); [a0, a1]: the angles the rim spans about the centre (unwrapped: the fan may
 * turn past 180 degrees); `ends`: the two runs' end lines, which the fan stands a full joint off; `count`: the wedges of
 * the outer ring (the run plan over the fan's outer edge).
 */
import { clipToHalfPlane, signedArea } from './geometry.js';
import { planCornerRun, CLOSER_MAX_FRACTION } from './piece-plan.js';
import { FILL_FRACTIONS } from './library.js';

/** The hub fan's declared numbers. */
export const HUB_FAN = Object.freeze({
  ceiling: CLOSER_MAX_FRACTION, // no piece over this x a brick, the hub included
  minLengthFaces: 2, // a ring's wedge is at least this many smallest faces long (centre to rim); else fewer wedges
  minHubFaces: 1, // the hub is at least this many smallest faces deep, from the centre to a wedge's end
  maxRings: 8, // rings round the hub, at most (a ring shrinks the hub to about 0.4 of its reach: 8 is never reached)
  samples: 48, // the rays a region's reach / outer length is read on
  dustArea: 1e-5, // sq in: a cut's leftover smaller than this is not a piece
  spoiledShare: 0.5, // a fan piece the later cuts leave under this share of itself (or drop): the fan is laid as slices instead (contour-bands.js)
  halvesOverRad: (170 * Math.PI) / 180, // a fan turning past this is cleared of its two runs half by half (clearOfRuns)
});

const FAR = 1e4;
const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0);
const unit = (a) => ({ x: Math.cos(a), y: Math.sin(a) });
/** `poly` cut by the line through `c + u * d` square to `u`: the part beyond it (`beyond`) or the part on c's side. */
function cutAcross(poly, c, u, d, beyond) {
  if (poly.length < 3) return poly;
  return clipToHalfPlane(poly, { point: { x: c.x + u.x * d, y: c.y + u.y * d }, dirX: -u.y, dirY: u.x }, { x: c.x + u.x * (beyond ? d + FAR : d - FAR), y: c.y + u.y * (beyond ? d + FAR : d - FAR) });
}
/** `poly` cut by the ray line from `c` at angle `a`, moved `off` toward angle `toward`: the part on `toward`'s side. */
function cutAlong(poly, c, a, toward, off) {
  if (poly.length < 3) return poly;
  const u = unit(a), t = unit(toward), side = Math.sign(-u.y * t.x + u.x * t.y) || 1, nx = -u.y * side, ny = u.x * side;
  return clipToHalfPlane(poly, { point: { x: c.x + nx * off, y: c.y + ny * off }, dirX: u.x, dirY: u.y }, { x: c.x + nx * FAR, y: c.y + ny * FAR });
}
/** The farthest point of `poly` on the ray from `c` at angle `a` (0: the ray misses it). */
function reachAt(poly, c, a) {
  const u = unit(a);
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], ex = q.x - p.x, ey = q.y - p.y, den = u.x * ey - u.y * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p.x - c.x) * ey - (p.y - c.y) * ex) / den, s = ((p.x - c.x) * u.y - (p.y - c.y) * u.x) / den;
    if (s >= -1e-9 && s <= 1 + 1e-9 && t > best) best = t;
  }
  return best;
}
/** The region's reach from the centre across [a0, a1]: its least, and the length of its outer edge (sum of r dtheta). */
function reachOf(region, c, a0, a1) {
  const n = HUB_FAN.samples, step = (a1 - a0) / n;
  let min = Infinity, length = 0;
  for (let k = 0; k < n; k++) {
    const r = reachAt(region, c, a0 + (k + 0.5) * step);
    if (r > 1e-9) { min = Math.min(min, r); length += r * Math.abs(step); }
  }
  return { min: Number.isFinite(min) ? min : 0, length };
}

/** A wedge over the ceiling, cut in two across its length where its area halves (again while a part is over). */
function splitOver(piece, c, u, ceilArea, joint, depth = 0) {
  const A = areaOf(piece);
  if (A <= ceilArea || depth > 4) return [piece];
  const ds = piece.map((p) => (p.x - c.x) * u.x + (p.y - c.y) * u.y);
  let lo = Math.min(...ds), hi = Math.max(...ds);
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (areaOf(cutAcross(piece, c, u, mid, true)) > A / 2) lo = mid; else hi = mid; }
  const at = (lo + hi) / 2, outer = cutAcross(piece, c, u, at + joint / 2, true), inner = cutAcross(piece, c, u, at - joint / 2, false);
  if (areaOf(outer) < HUB_FAN.dustArea || areaOf(inner) < HUB_FAN.dustArea) return [piece];
  return [...splitOver(outer, c, u, ceilArea, joint, depth + 1), ...splitOver(inner, c, u, ceilArea, joint, depth + 1)];
}

/**
 * The fan's ground a full joint clear of the two runs beside it: `raw` cut `joint` off each end line (`ends[k]` = { p, t }:
 * the run's end, from the fan's rim to that run's resolved corner). A fan turning past about a half turn is cut in its
 * two halves (each end line is a whole line: it would cut the far half too) and joined again on the ray between them.
 */
function clearOfRuns(raw, c, a0, a1, ends, joint) {
  const off = (poly, end, keepAngle) => {
    if (!end) return poly;
    const dx = end.t.x - end.p.x, dy = end.t.y - end.p.y, len = Math.hypot(dx, dy);
    if (len < 1e-9 || poly.length < 3) return poly;
    const r = reachAt(raw, c, keepAngle) || 1, keep = { x: c.x + Math.cos(keepAngle) * r * 0.5, y: c.y + Math.sin(keepAngle) * r * 0.5 };
    const nx = -dy / len, ny = dx / len, sgn = Math.sign((keep.x - end.p.x) * nx + (keep.y - end.p.y) * ny) || 1;
    return clipToHalfPlane(poly, { point: { x: end.p.x + nx * sgn * joint, y: end.p.y + ny * sgn * joint }, dirX: dx / len, dirY: dy / len }, keep);
  };
  const mid = (a0 + a1) / 2;
  if (a1 - a0 < HUB_FAN.halvesOverRad) return off(off(raw, ends[0], mid), ends[1], mid);
  const lower = off(cutAlong(raw, c, mid, (a0 + mid) / 2, 0), ends[0], (a0 + mid) / 2);
  const upper = off(cutAlong(raw, c, mid, (a1 + mid) / 2, 0), ends[1], (a1 + mid) / 2);
  if (lower.length < 3 || upper.length < 3) return lower.length < 3 ? upper : lower;
  const r = reachAt(raw, c, mid), M = { x: c.x + Math.cos(mid) * r, y: c.y + Math.sin(mid) * r };
  const nearest = (poly) => poly.reduce((best, p, i) => (Math.hypot(p.x - M.x, p.y - M.y) < Math.hypot(poly[best].x - M.x, poly[best].y - M.y) ? i : best), 0);
  const iL = nearest(lower), iU = nearest(upper);
  // (both wind as `raw`: rim by rising angle, then the centre) the upper half from its rim point on the ray round to its
  // centre end, then the lower half from its centre end round to the same rim point
  return [...upper.slice(iU + 1), ...upper.slice(0, iU), ...lower.slice(iL + 1), ...lower.slice(0, iL + 1)];
}

/** The angle about `c` at which a run's end line, a joint clear (`side` +1: the a0 end, -1: the a1 end), is `rho` away
 *  from the centre -- where the fan's first / last wedge starts at that radius (`near`: the end's own angle, the fallback). */
function endAngleAt(end, c, rho, joint, inward, near) {
  if (!end) return near;
  const dx = end.t.x - end.p.x, dy = end.t.y - end.p.y, len = Math.hypot(dx, dy);
  if (len < 1e-9) return near;
  const ux = dx / len, uy = dy / len, probe = unit(near + inward * 0.5);
  const nx = -uy, ny = ux, sgn = Math.sign(probe.x * nx + probe.y * ny) || 1;
  const px = end.p.x + nx * sgn * joint - c.x, py = end.p.y + ny * sgn * joint - c.y; // a point of the cleared line, from c
  const b = px * ux + py * uy, disc = b * b - (px * px + py * py - rho * rho);
  if (disc < 0) return near;
  let best = null;
  for (const s of [-b + Math.sqrt(disc), -b - Math.sqrt(disc)]) {
    let a = Math.atan2(py + uy * s, px + ux * s);
    while (a - near > Math.PI) a -= 2 * Math.PI;
    while (a - near < -Math.PI) a += 2 * Math.PI;
    if (best === null || Math.abs(a - near) < Math.abs(best - near)) best = a;
  }
  return best;
}

/**
 * @param {Array<{x:number,y:number}>} raw the fan's whole ground: its rim in walk order, closed on the centre side
 * @param {{x:number,y:number}} c the centre @param {number} a0 @param {number} a1 the rim's first / last angle about c
 * @param {Array<{p:object,t:object}|null>} ends the two runs' end lines (rim point -> the run's corner), a0's then a1's; null =
 *   no line at that end (the rim turns back there: the run beside it takes its own ground off the fan, the yield's cut)
 * @param {number} count the outer ring's wedges (the run plan over the fan's outer edge)
 * @param {{minFace:number, joint:number, pitch:number, nominalArea:number, brickArea?:number}} rule the smallest face, the
 *   joint, a whole piece's length along a run, a whole piece's area in this row, a whole brick's area (the ceiling reads
 *   the smaller of the two)
 * @returns {{polygons:Array, hubIndex:number}|null} the pieces in walk order, outer ring first; hubIndex = the hub's place
 *   (-1: none). null = this ground cannot be a hub fan: too thin for a ring of wedges (a wedge is at least
 *   HUB_FAN.minLengthFaces faces long) -- the caller's slices along the rim stand.
 */
export function hubFan(raw, c, a0, a1, ends, count, rule) {
  if (a1 < a0) { // the same fan read the other way round (rising angles below); its pieces come back in walk order
    const flipped = hubFan([...raw].reverse(), c, a1, a0, [ends[1], ends[0]], count, rule);
    if (!flipped) return null;
    const hub = flipped.hubIndex;
    const wedges = flipped.polygons.filter((_, i) => i !== hub);
    return hub < 0 ? flipped : { polygons: [...flippedRings(wedges, flipped.rings), flipped.polygons[hub]], hubIndex: wedges.length, rings: flipped.rings };
  }
  const { minFace, joint, pitch } = rule, nominalArea = Math.min(rule.nominalArea, rule.brickArea || Infinity); // (a motif row's piece may be bigger than a brick)
  const ceilArea = HUB_FAN.ceiling * nominalArea, minLen = HUB_FAN.minLengthFaces * minFace;
  const polygons = [], rings = [];
  let rest = clearOfRuns(raw, c, a0, a1, ends, joint);
  for (let ring = 0; ring < HUB_FAN.maxRings && a1 - a0 > 1e-6; ring++) {
    if (ring > 0 && areaOf(rest) <= ceilArea) break; // what is left is the hub
    const planned = ring === 0 ? count : planCornerRun(reachOf(rest, c, a0, a1).length, pitch, joint, FILL_FRACTIONS).lengths.length;
    // the most wedges (up to the plan) whose square inner end still leaves them their least length
    let n = 0, d = 0, from = a0, to = a1;
    for (let m = Math.max(planned, 2); m >= 2 && !n; m--) {
      let s0 = a0, s1 = a1, rho = 0;
      for (let i = 0; i < 3; i++) { // the first / last wedge starts where the cleared end line is, at the radius of the square ends
        const phi = (s1 - s0) / m;
        if (!(phi > 1e-6) || phi >= Math.PI) { rho = 0; break; }
        rho = (minFace + joint) / (2 * Math.sin(phi / 2));
        s0 = endAngleAt(ends[0], c, rho, joint, 1, a0); s1 = endAngleAt(ends[1], c, rho, joint, -1, a1);
      }
      const phi = (s1 - s0) / m;
      if (!rho || !(phi > 1e-6) || phi >= Math.PI) continue;
      // the centre to the wedge's square end; a few wide wedges would stop almost at the centre, so the hub they leave is
      // at least the smallest face deep (a hub smaller than that is a chip)
      // ... and it holds the stack's smallest piece (rule.minHubArea: the sector that deep, less its joint)
      const across = Math.max(rho * Math.cos(phi / 2), joint + HUB_FAN.minHubFaces * minFace, joint + Math.sqrt((2 * (rule.minHubArea || 0)) / (a1 - a0)));
      if (reachOf(rest, c, s0, s1).min - across >= minLen) { n = m; d = across; from = s0; to = s1; }
    }
    if (!n) {
      if (ring === 0) return null; // no room for one ring of wedges: not a hub fan (MEASURED: only the Greek key mosaic's thin rows)
      break;
    }
    const phi = (to - from) / n, before = polygons.length;
    let inner = rest;
    for (let k = 0; k < n; k++) {
      const axis = from + (k + 0.5) * phi, u = unit(axis);
      let slice = rest;
      if (k > 0) slice = cutAlong(slice, c, from + k * phi, axis, joint / 2);
      if (k < n - 1) slice = cutAlong(slice, c, from + (k + 1) * phi, axis, joint / 2);
      const wedge = cutAcross(slice, c, u, d, true);
      if (areaOf(wedge) > HUB_FAN.dustArea) polygons.push(...splitOver(wedge, c, u, ceilArea, joint));
      inner = cutAcross(inner, c, u, d - joint, false);
    }
    rings.push(polygons.length - before);
    rest = inner;
  }
  if (areaOf(rest) <= HUB_FAN.dustArea) return { polygons, hubIndex: -1, rings };
  polygons.push(rest);
  return { polygons, hubIndex: polygons.length - 1, rings };
}
/** Each ring's wedges turned back into walk order (hubFan's flipped read). */
function flippedRings(wedges, rings) {
  const out = [];
  let at = 0;
  for (const size of rings) { out.push(...wedges.slice(at, at + size).reverse()); at += size; }
  return out;
}
