/**
 * Mars Surface (v2, 2026-12-26) -- Fred: the old Mars Surface looked like "terraced earth"; his reference (an orbital
 * colour mosaic of a cratered plain cut by long fissures) is what Mars should look like.
 * Graduated 2026-12-28 from the Filter Lab proto tools/filter-lab/protos/mars-v2.js (branch origin/filter-mars-v2, 9d57ddde): the code below is that
 * proto's, so the app gives the heights Fred approved in the lab (tests/noise-rework-pins.test.js). Changed on the way in:
 * id / label, and the symmetry reads -- the proto predates Texture Symmetry (core/fold.js): the filter now reads the
 * TEXTURE's fold (textureSymmetryOf), which is the shape's own on every board that leaves Texture Symmetry at 'Same as shape',
 * and its "Cracks Follow Symmetry" 0 / 1 slider is the declared symmetry-free checkbox row (tweaks-ui.js 'symmetryFree':
 * 'cracksFree', on = the proto's default, the cracks cross the mirror line).
 * Owner override 2026-12-26: a reworked filter replaces its code in place with no old-look pin; the old tweak keys a saved
 * board may still carry (reliefHeight, riverDepth, craterScale, ridgeAmount) are not read.
 * moon.js and craterField.js are untouched.
 *
 * What the reference shows, and the layer that models it (oldest -> youngest):
 *   1. Plains      -- wide, smooth, gently undulating ground as the BASE and a fine dust grain (Plain Roughness),
 *                     with the plain's own detail (Plains Detail, round 3: "Mars flat area should have more detail"):
 *                     soft rounded wrinkle ridges (a gaussian of a stretched noise: no crease, so no thin ghost arc),
 *                     faint lobate flow fronts and a fine flow streak, low mounds, small crater chains and more small /
 *                     tiny craters away from the crater clusters. `marsPlainsDetail`, `marsMounds`, `marsCraterChains`.
 *   2. Old craters -- eroded, flat-floored, with a raised, irregular, partly breached rim; they come in CLUSTERS (open
 *                     plain between the clusters) and neighbours MERGE into lobed basins (a smooth union of the craters'
 *                     signed distances: the rim between two overlapping craters is gone). `marsOldCraters`.
 *   3. Chaos       -- knobbly broken ground: discrete flat-topped mesas and small knobs on a slightly raised, rough
 *                     apron around the old craters, thinning outward to lone knobs. `marsKnobs`.
 *   4. Fissures    -- long, near-straight, narrow fault cracks (Cerberus Fossae): one near-parallel family per board,
 *                     ragged-edged, in overlapping en-echelon segments that taper out, sometimes doubled (a narrow
 *                     graben), with short companion strands; cut straight down (no berm) through the plains, the chaos
 *                     AND the old craters. `marsFissures`.
 *   5. Fresh crater -- rare and big, younger than all of the above (it erases them inside its rim): deep hummocky
 *                     rippled floor, three ragged slump terraces, lumpy debris at the wall foot, a broad ragged rim with
 *                     rubble on it, a rough blocky apron (Fred's pick B, round 3).
 *                     `marsFreshCraters`.
 *   6. Small craters -- scattered small fresh bowls with crisp rims, the youngest layer. `marsSmallCraters`.
 *
 * The crater code is self-contained here (not craterField.js) in three separable functions (`marsOldCraters`,
 * `marsFreshCraters`, `marsSmallCraters`: (noise, fp, X, Y, freq, amount) in world units), so one crater model can be
 * unified with Moon's later. Every cell search covers the craters' whole reach (the neighbourhood is sized from it),
 * so no crater is clipped at a cell edge.
 *
 * Output: the plain sits at 0.5 and everything stays inside ~0..1, so 'Flat (no hills)' (height = max(0, filter) * LOW)
 * never flattens a crater floor to a dead disk (the old Mars spanned -0.5..0.42: every floor below 0 was cut flat).
 *
 * Round 3 (2026-12-26): Plains Detail + Wrinkle Ridges (Plains Detail 0 = round 2's plains, measured), the fresh crater
 * is Fred's pick "B" (rough stepped walls), the fissures are rebuilt after Cerberus Fossae. Speed: the seed fingerprint is
 * read once per noise object, a cell search reuses the last cell's site list, the fissure skips its noises far from a
 * crack and the small craters compare squared distances -- all output-neutral, they pay for most of the new detail.
 */
import { textureSymmetryOf, symmetryFree, unfoldedUV } from '../fold.js';

export const id = 'mars';
export const label = 'Mars Surface';
export const cMultiplier = 3.0;
// MEASURED in the lab (lab-core evaluate, 2026-12-26): default tweaks, seeds 1-8 + 42 x 4x6 / 7x9 / 9x12 boards, the mean
// 0.5 / 99.5 percentiles; re-measured after round 3 (extremes over those boards: 0.17 / 0.74)
export const nominalRange = [0.23, 0.71];

export const tweaks = [
  { key: 'craterAmount',   label: 'Craters',         default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'Old flat-floored craters with raised rims (more = bigger merged clusters)' },
  { key: 'freshCraters',   label: 'Fresh Crater',    default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'The big deep crater with terraced walls (0 = none; more = more likely, deeper)' },
  { key: 'smallCraters',   label: 'Small Craters',   default: 1.0, min: 0.0, max: 3.0, step: 0.05, desc: 'Scattered small fresh bowls' },
  { key: 'chaosKnobs',     label: 'Chaos Knobs',     default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'Knobs and small mesas around the craters' },
  { key: 'fissures',       label: 'Fissures',        default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'Long straight fault cracks (how many and how deep)' },
  { key: 'plainRoughness', label: 'Plain Roughness', default: 0.4, min: 0.0, max: 1.0, step: 0.05, desc: 'Plain undulation and dust grain' },
  { key: 'plainsDetail',   label: 'Plains Detail',   default: 0.75, min: 0.0, max: 1.5, step: 0.05, desc: 'Detail on the open plains: small craters and crater chains, low mounds, flow fronts' },
  { key: 'wrinkleRidges',  label: 'Wrinkle Ridges',  default: 0.5, min: 0.0, max: 1.5, step: 0.05, desc: 'Soft rounded ridges winding across the plains (scaled by Plains Detail)' },
  // a symmetry-free feature (core/noise/tweaks-ui.js: a checkbox, shown while the texture is mirrored)
  { type: 'symmetryFree', key: 'cracksFree', label: 'Cracks ignore symmetry', default: true, desc: 'On: a crack crosses the mirror line as one crack. Off: the cracks are mirrored with the ground' },
];

// ── hashing (a copy of craterField.js's, so placement is seeded the same way) ─────────────────────────────────────────
function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}
function seedFingerprint(noiseFine) {
  const f = noiseFine.noise2(0.5173, 0.7291);
  return hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0);
}
// one fingerprint per noise object (it is a pure function of the noise's permutation, read once instead of per sample)
const _fpMemo = new WeakMap();
function fingerprintOf(noiseFine) {
  let fp = _fpMemo.get(noiseFine);
  if (fp === undefined) _fpMemo.set(noiseFine, fp = seedFingerprint(noiseFine));
  return fp;
}
function cellHash(fp, ix, iy, salt) {
  const h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 2246822519) + fp) | 0;
  return hashInt(h) / 4294967296;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
/** gaussian bump exp(-z^2) */
function gauss(z) { return Math.exp(-z * z); }
/** polynomial smooth minimum: min(a, b) with a rounded join of width k (merges two crater outlines into one lobe) */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
/** a cheap seeded value noise (0..1) on a unit grid: where the old craters cluster (and the chaos with them) */
function clusterMask(fp, u, v) {
  const i = Math.floor(u), j = Math.floor(v);
  const fu = u - i, fv = v - j;
  const a = fu * fu * (3 - 2 * fu), b = fv * fv * (3 - 2 * fv);
  const h00 = cellHash(fp, i, j, 311), h10 = cellHash(fp, i + 1, j, 311);
  const h01 = cellHash(fp, i, j + 1, 311), h11 = cellHash(fp, i + 1, j + 1, 311);
  return smoothstep(0.3, 0.7, (h00 + (h10 - h00) * a) * (1 - b) + (h01 + (h11 - h01) * a) * b);
}
const CLUSTER_PERIOD = 0.42;   // world units between the cluster mask's grid points

/**
 * A memo of "the sites in the cells around cell (ix, iy)": the placement hashes are the same for every sample of a
 * cell, so they are computed once per cell and seed (a pure cache: same inputs, same list; it holds no board state).
 * `make(cx, cy)` returns a site object or null; the list keeps the cells' order (cy, then cx, ascending).
 */
function makeCellCache() { return { a: NaN, b: NaN, c: NaN, map: new Map(), lx: NaN, ly: NaN, last: null }; }
function sitesAround(cache, a, b, c, ix, iy, N, make) {
  if (cache.a !== a || cache.b !== b || cache.c !== c || cache.map.size > 60000) { cache.a = a; cache.b = b; cache.c = c; cache.map.clear(); cache.last = null; }
  // the next sample along a row is mostly in the same cell: the last list, no map lookup
  if (cache.last !== null && ix === cache.lx && iy === cache.ly) return cache.last;
  const inRange = ix > -32000 && ix < 32000 && iy > -32000 && iy < 32000;
  const key = (ix + 32768) * 65536 + (iy + 32768);
  let list = inRange ? cache.map.get(key) : undefined;
  if (!list) {
    list = [];
    for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) { const s = make(ix + i, iy + j); if (s) list.push(s); }
    if (inRange) cache.map.set(key, list);
  }
  cache.lx = ix; cache.ly = iy; cache.last = list;
  return list;
}

/**
 * OLD CRATERS: eroded, flat-floored, lobed, clustered. Cells of size 1/freq (world units = board heights); an occupied
 * cell has a site and a radius; each crater's outline is wobbled by a noise on its angle (lobes). The craters' signed
 * distances d = dist - R(angle) are joined by a smooth minimum, so overlapping craters merge into one basin with no rim
 * between them. The profile is read from that one distance D (cell units):
 *   flat floor (a little below the plain) -> short inner scarp -> rim crest just outside D = 0 -> long outer slope.
 * The rim's height varies along the outline and drops to nothing in places (breaches).
 * Returns { h, D, floor } -- D (+1e9 = no crater near) feeds the chaos zone; floor (0..1) = on a crater floor.
 */
const _oldCache = makeCellCache();
export function marsOldCraters(noise, fp, X, Y, freq, amount) {
  if (amount <= 0) return { h: 0, D: 1e9, floor: 0 };
  const x = X * freq, y = Y * freq;
  const RMIN = 0.2, RMAX = 0.5, LOBE = 1.34, REACH = 0.6, K = 0.12;   // radii (cells), outline overshoot, read-out past the rim, merge width
  const N = Math.ceil(RMAX * LOBE + REACH - 0.15);                     // neighbourhood covering the whole reach (no edge clip)
  const mk = 1 / (freq * CLUSTER_PERIOD);
  const sites = sitesAround(_oldCache, fp, freq, amount, Math.floor(x), Math.floor(y), N, (cx, cy) => {
    const density = Math.min(0.95, amount * 0.6 * (0.08 + 1.5 * clusterMask(fp, (cx + 0.5) * mk, (cy + 0.5) * mk)));
    if (cellHash(fp, cx, cy, 301) >= density) return null;
    return { sx: cx + 0.15 + cellHash(fp, cx, cy, 302) * 0.7, sy: cy + 0.15 + cellHash(fp, cx, cy, 303) * 0.7,
      R: RMIN + (RMAX - RMIN) * Math.pow(cellHash(fp, cx, cy, 304), 1.4), lo: cellHash(fp, cx, cy, 305) * 50 };
  });
  let D = 1e9;
  for (let n = 0; n < sites.length; n++) {
    const s = sites[n];
    const dx = x - s.sx, dy = y - s.sy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const dLow = dist - s.R * LOBE;                     // the nearest this crater's outline can be
    if (dLow > REACH || dLow > D + K) continue;         // out of reach, or too far behind a nearer one to change the union
    // lobes: a low-order noise around the crater (continuous in angle) + a finer second harmonic
    const inv = dist > 1e-9 ? 1 / dist : 0;
    const ca = dx * inv, sa = dy * inv, lo = s.lo;
    const lobe = noise.noise2(ca * 0.9 + lo, sa * 0.9 + lo * 0.7) * 0.26
               + noise.noise2(ca * 2.4 + lo * 1.3, sa * 2.4 + lo) * 0.08;
    const d = dist - s.R * (1 + lobe);
    D = D > 1e8 ? d : smin(D, d, K);
  }
  if (D > REACH) return { h: 0, D, floor: 0 };
  // ragged outline: a fine noise on the distance itself, only where the scarp and the crest are (it fades out by 0.3)
  let Dr = D;
  if (D > -0.14 && D < 0.3) Dr += noise.fbm(x * 2.6 + 11.3, y * 2.6 + 7.9, 2) * 0.03 * smoothstep(0.3, 0.2, D) * smoothstep(-0.14, -0.11, D);
  const floorT = smoothstep(-0.015, -0.075, Dr);
  const z = Dr - 0.03;
  if (z < -0.16) return { h: -0.075, D: Dr, floor: 1 };   // the flat floor: the crest is over 3 widths away (under 1e-5)
  // rim: a crest just outside the outline, steep inside, long outside; its height varies and breaches
  // (a smooth 0 .. 1.25 curve, not a hard clamp: the clamp's kink drew thin curved lines along the outer slope)
  const rimVar = 1.25 * smoothstep(-0.2, 1.45, 0.72 + 1.05 * noise.noise2(x * 1.9 + 21.7, y * 1.9 + 4.4));
  // (the long outer slope is brought to exactly 0 at REACH: cut off there, its last 0.0004 drew a faint arc on the plain)
  const rim = 0.15 * rimVar * (z < 0 ? gauss(z / 0.05) : (0.7 * gauss(z / 0.09) + 0.3 * gauss(z / 0.26)) * smoothstep(REACH, REACH - 0.25, Dr));
  return { h: -0.075 * floorT + rim, D: Dr, floor: floorT };
}

/**
 * CHAOS KNOBS: one layer of discrete knobs, a cell search (3x3: a knob's reach is under half a cell). A cell's knob
 * exists where the zone (0..1, the caller's "how chaotic is the ground here") beats the cell's own roll, so the field
 * is dense where the zone is high and thins to lone knobs at its edge. Each knob is a flat-topped, steep-sided blob
 * with a noise-bent outline. Returns the tallest knob at the point (0..~1).
 */
const _knobCaches = new Map();
export function marsKnobs(noise, fp, X, Y, freq, zone, salt) {
  const x = X * freq, y = Y * freq;
  let cache = _knobCaches.get(salt);
  if (!cache) _knobCaches.set(salt, cache = makeCellCache());
  const sites = sitesAround(cache, fp, freq, salt, Math.floor(x), Math.floor(y), 1, (cx, cy) => {
    const size = cellHash(fp, cx, cy, salt + 3), turn = cellHash(fp, cx, cy, salt + 4) * 3.14159;
    return { roll: cellHash(fp, cx, cy, salt), sx: cx + 0.2 + cellHash(fp, cx, cy, salt + 1) * 0.6, sy: cy + 0.2 + cellHash(fp, cx, cy, salt + 2) * 0.6,
      size, R: 0.14 + 0.3 * size * size, ct: Math.cos(turn), st: Math.sin(turn), stretch: 1 + 0.9 * cellHash(fp, cx, cy, salt + 5) };
  });
  let best = 0, bend = 0;
  for (let n = 0; n < sites.length; n++) {
    const s = sites[n];
    if (zone <= s.roll) continue;
    // each knob has its own turn and stretch, and a part-square outline (blocky, not a round pimple)
    const ex = x - s.sx, ey = y - s.sy;
    const dx = ex * s.ct + ey * s.st, dy = (ey * s.ct - ex * s.st) * s.stretch;
    const r0 = (0.55 * Math.sqrt(dx * dx + dy * dy) + 0.5 * Math.max(Math.abs(dx), Math.abs(dy))) / s.R;
    if (r0 >= 2) continue;                                 // the outline's bend is 0.5 .. 1.5: beyond 2 it cannot reach
    if (bend === 0) bend = 1 + 0.5 * noise.noise2(x * 2.3 + salt, y * 2.3 - salt);
    const r = r0 * bend;
    if (r >= 1) continue;
    const v = smoothstep(1, 0.62, r) * (0.4 + 0.6 * s.size) * smoothstep(0, 0.12, zone - s.roll);
    if (v > best) best = v;
  }
  return best;
}

/**
 * FISSURES (round 3 rebuild, after the Cerberus Fossae of Fred's reference): one family of near-parallel fault cracks per
 * board (direction seeded). Lines sit in strips of width S across the family's normal; a strip holds a crack with a
 * probability that grows with `amount`. Each crack is:
 *   - straight overall (a seeded offset and a slight tilt), wobbling only at small scale (two small noises);
 *   - broken into SEGMENTS along its length, each a little to one side of the last (alternating, plus a seeded shift)
 *     and overlapping its neighbours, so the strands run side by side and step over (en echelon); now and then a gap;
 *   - tapered: a segment's width (and with it its depth) grows from nothing at its ends; its two edges are ragged on
 *     their own (a noise per edge: irregular, not a smooth groove);
 *   - sometimes DOUBLED: a narrow graben -- two cracks with the strip of ground between them dropped;
 *   - with short thin companion strands beside some segments that start and stop.
 * Profile: a narrow, steep, straight-down cut (no raised berm, no shoulders); a thin stretch is also a shallow one.
 * Returns the cut depth (<= 0).
 */
export function marsFissures(noise, fp, X, Y, amount) {
  if (amount <= 0) return 0;
  const ang = cellHash(fp, 3, 9, 600) * Math.PI;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const q = X * ca + Y * sa;          // along the family
  const p = -X * sa + Y * ca;         // across it
  const S = 0.36;
  const k0 = Math.floor(p / S);
  const depth = 0.12 + 0.12 * amount;
  const SOFT = 0.0045;                // the wall's half run (world units; about one sample at 40 / in on a 6 in board)
  const WREF = 0.0035;                // a crack narrower than this is also shallower
  let h = 0;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    if (cellHash(fp, k, 7, 601) >= 0.15 + 0.6 * amount) continue;
    const dp = p - ((k + 0.25 + 0.5 * cellHash(fp, k, 7, 602)) * S + (cellHash(fp, k, 7, 604) - 0.5) * 0.1 * q);
    // reach: wobble 0.0145 + segment shift 0.01 + strand 0.024 + graben 0.012 + ragged width 0.03 (+ margin)
    if (dp > 0.1 || dp < -0.1) continue;
    const L = 0.16 + 0.18 * cellHash(fp, k, 7, 605);   // segment length (world)
    const sq = q / L, i0 = Math.floor(sq);
    let wob = NaN;
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      if (cellHash(fp, i, k, 610) < 0.12) continue;      // a gap in the trace
      const a0 = i - 0.05 - 0.2 * cellHash(fp, i, k, 611), a1 = i + 1.05 + 0.2 * cellHash(fp, i, k, 612);
      if (sq <= a0 || sq >= a1) continue;
      const tau = (sq - a0) / (a1 - a0);
      const off = (cellHash(fp, i, k, 613) - 0.5) * 0.012 + ((i & 1) ? 0.004 : -0.004);
      const strand = cellHash(fp, i, k, 617) < 0.25;
      const so = strand ? ((cellHash(fp, i, k, 618) < 0.5) ? -1 : 1) * (0.012 + 0.012 * cellHash(fp, i, k, 619)) : 0;
      const graben = cellHash(fp, i, k, 615) < 0.15;
      const g = graben ? 0.005 + 0.007 * cellHash(fp, i, k, 616) : 0;
      const d0 = dp - off;
      const reach = 0.0145 + g + Math.abs(so) + 0.028 + 2 * SOFT;
      if (d0 > reach || d0 < -reach) continue;
      if (wob !== wob) wob = noise.noise2(q * 0.9 + k * 7.31, k * 3.7 + 0.5) * 0.006 + noise.noise2(q * 5.5 + k * 4.4, k * 2.9) * 0.004
                            + noise.noise2(q * 15 + k * 1.3, k * 6.1 + 2.2) * 0.0035;   // straight overall, wobbling at small scale
      const d = d0 - wob, ad = d < 0 ? -d : d;
      // (the widest crack is 0.0085 x 1.97 x 1.6 (ragged edge) + SOFT from its centre: further off, nothing to read)
      const far = 0.027 + SOFT;
      if (ad > g + far && (!strand || Math.abs(d - so) > far)) continue;
      // the trace also pinches out over long stretches (a slow noise along it), so a board holds a few long cracks, not a mesh
      const pinch = smoothstep(-0.3, 0.05, noise.noise2(q * 0.9 + k * 11.1, k * 1.9 + 4.2));
      const taper = smoothstep(0, 0.22, tau) * smoothstep(1, 0.78, tau) * pinch;
      if (taper <= 0) continue;
      // the width varies along the segment, with an alcove (a collapse notch) here and there
      const wv = noise.noise2(q * 9 + k * 3.9, i * 4.1 + 1.3);
      const Wb = (0.0045 + 0.004 * cellHash(fp, i, k, 614)) * (0.8 + 0.4 * wv + 1.1 * Math.max(0, wv - 0.3));
      const W0 = Wb * taper;
      if (ad > (graben ? g * Math.sqrt(taper) + 1.2 * W0 : 1.6 * W0) + SOFT && (!strand || Math.abs(d - so) > 0.96 * Wb * pinch + SOFT)) continue;
      // ragged edges: each edge moves on its own
      const eA = 0.6 + 0.8 * Math.abs(noise.noise2(q * 21 + k * 2.2, i * 1.7 + 9.1) + 0.25);
      const eB = 0.6 + 0.8 * Math.abs(noise.noise2(q * 23 + k * 5.3, i * 2.3 + 4.7) + 0.25);
      const crack = (x, w) => {   // x: signed distance from the crack's centre; w: its half width
        const we = w * (x < 0 ? eA : eB), ax = x < 0 ? -x : x;
        if (ax >= we + SOFT) return 0;
        return depth * Math.min(1, w / WREF) * smoothstep(we + SOFT, Math.max(0, we - SOFT) * 0.5, ax);   // (depth from w: the same on both sides of the centre)
      };
      let v;
      if (graben) {
        // two cracks on the graben's walls, the ground between them dropped
        const gt = g * Math.sqrt(taper);
        v = Math.max(crack(d - gt, W0 * 0.75), crack(d + gt, W0 * 0.75), depth * 0.35 * taper * smoothstep(gt + SOFT, Math.max(0, gt - SOFT), ad));
      } else {
        v = crack(d, W0);
      }
      if (strand) {
        // a short thin companion that starts and stops inside the segment
        const b0 = 0.15 + 0.4 * cellHash(fp, i, k, 620), b1 = Math.min(0.95, b0 + 0.25 + 0.2 * cellHash(fp, i, k, 621));
        const t2 = (tau - b0) / (b1 - b0);
        if (t2 > 0 && t2 < 1) {
          const tp2 = smoothstep(0, 0.3, t2) * smoothstep(1, 0.7, t2);
          v = Math.max(v, crack(d - so, Wb * pinch * 0.6 * tp2));   // (pinched out with its crack)
        }
      }
      if (v > 0) h = Math.min(h, -v);
    }
  }
  return h;
}

/**
 * FRESH CRATERS: rare, big, the deepest feature (Fred's pick, round 3: style "B", rough stepped walls, after the big
 * fresh crater of his reference). Winner = the crater the point is most inside (normalized r).
 *   - floor (r < 0.42): deep and hummocky, with a rougher dune-rippled patch on one side;
 *   - inner wall: three irregular slump terraces with flat benches and crisp risers; their edges wander with the angle
 *     AND the radius (each terrace its own scallops), and in places the steps melt into one slumped slope;
 *   - lumpy debris blocks at the wall foot (the chaos knobs' blocky shape, two sizes);
 *   - a broad, ragged rim of uneven height (two angular noises) whose crest wanders in and out, with rubble blocks on it;
 *   - a rough apron outside: strong hummocks and scattered blocks thinning outward to r = EJ.
 * Every angular term is a noise read on a circle of radius >= 2.2 or a sine of the angle (no facets, no seam at +-pi).
 * Returns { h, cover } -- cover (0..1) = how much this crater replaces the older ground under it.
 */
const _freshCache = makeCellCache();
export function marsFreshCraters(noise, fp, X, Y, freq, amount) {
  const density = Math.min(0.95, 0.6 * amount);
  if (density <= 0) return { h: 0, cover: 0 };
  const x = X * freq, y = Y * freq;
  const RMIN = 0.17, RMAX = 0.25, EJ = 1.9;
  const N = Math.ceil(RMAX * EJ * 1.1 - 0.15);
  const sites = sitesAround(_freshCache, fp, freq, density, Math.floor(x), Math.floor(y), N, (cx, cy) => {
    if (cellHash(fp, cx, cy, 401) >= density) return null;
    return { cx, cy, sx: cx + 0.15 + cellHash(fp, cx, cy, 402) * 0.7, sy: cy + 0.15 + cellHash(fp, cx, cy, 403) * 0.7,
      R: RMIN + (RMAX - RMIN) * cellHash(fp, cx, cy, 404) };
  });
  let br = 1e9, bdx = 0, bdy = 0, bcx = 0, bcy = 0;
  for (let n = 0; n < sites.length; n++) {
    const s = sites[n];
    const dx = x - s.sx, dy = y - s.sy;
    const r = Math.sqrt(dx * dx + dy * dy) / s.R;
    if (r > EJ * 1.1 || r >= br) continue;
    br = r; bdx = dx; bdy = dy; bcx = s.cx; bcy = s.cy;
  }
  if (br > 1e8) return { h: 0, cover: 0 };
  const dist = Math.sqrt(bdx * bdx + bdy * bdy);
  const inv = dist > 1e-9 ? 1 / dist : 0;
  const ca = bdx * inv, sa = bdy * inv;
  const o = cellHash(fp, bcx, bcy, 405) * 40;
  // a slightly out-of-round outline
  const r = br / (1 + 0.06 * noise.noise2(ca * 0.8 + o, sa * 0.8 + o) + 0.025 * noise.noise2(ca * 2.6 + o * 0.6, sa * 2.6 - o));
  if (r > EJ) return { h: 0, cover: 0 };
  const DEPTH = 0.26 + 0.05 * Math.min(2, amount);
  // a ragged rim: its height varies a lot round the crater (a slow and a fast angular noise), its crest wanders in / out
  const RIM = 0.15 * Math.max(0.15, 0.8 + 0.5 * noise.noise2(ca * 2.2 + o * 1.7, sa * 2.2 + o))
                   * (1 + 0.6 * noise.noise2(ca * 6.5 + o * 0.9, sa * 6.5 - o * 1.3));
  const rc = 1 + 0.045 * noise.noise2(ca * 5.1 - o * 0.4, sa * 5.1 + o * 0.8);
  const hum = noise.fbm((x * 0.8 + y * 0.6) * 11 + o, (y * 0.8 - x * 0.6) * 11 - o, 2);   // hummocks (-1..1), turned off the grid axes
  let h;
  if (r < rc) {
    const FLOOR_R = 0.42;
    const u = Math.max(0, (r - FLOOR_R) / (rc - FLOOR_R));
    // slump scallops: sines of the angle (0 at the floor's edge and at the rim) + a noise on the angle and the radius,
    // so each terrace has its own scallops
    const a = Math.atan2(bdy, bdx);
    const scal = 0.11 * Math.sin(2 * a + o) + 0.085 * Math.sin(3 * a + o * 1.7) + 0.06 * Math.sin(5 * a + o * 2.3) + 0.035 * Math.sin(8 * a + o * 3.1);
    const wob = 0.15 * noise.noise2(ca * 4 + u * 2.3 + o, sa * 4 - u * 1.9 - o);
    const t = Math.min(1, Math.max(0, u + (scal + wob) * Math.sin(Math.PI * u)));
    const s = t * 3, fl = Math.min(2, Math.floor(s)), fr = s - fl;
    // flat bench then a crisp riser (its own width per terrace: 0.3 .. 0.45 of the step, >= 2 samples on a 4x6 board)
    const sharp = 0.3 + 0.15 * cellHash(fp, bcx * 4 + fl, bcy, 407);
    const step = (fl + 0.05 * fr + 0.95 * smoothstep(1 - sharp, 1.0, fr)) / 3;
    // where `brk` is low the steps melt into one slumped slope
    const brk = smoothstep(-0.55, -0.05, noise.noise2(ca * 2.8 - o * 0.7, sa * 2.8 + o * 1.1));
    h = -DEPTH * (1 - (t + (step - t) * brk));
    const inner = 1 - smoothstep(0.8 * rc, rc, r);
    h += 0.034 * hum * inner;                                                     // hummocky floor and benches
    // a rougher, rippled floor patch on one side (dune ripples across a seeded direction)
    if (r < 0.6) {
      const pside = smoothstep(0.1, 0.7, (bdx * Math.cos(o) + bdy * Math.sin(o)) * inv * (r / 0.6) + 0.3) * smoothstep(0.6, 0.4, r);
      if (pside > 0) h += pside * (0.02 * noise.noise2((x * Math.cos(o * 1.3) + y * Math.sin(o * 1.3)) * 60 + o, (y * Math.cos(o * 1.3) - x * Math.sin(o * 1.3)) * 18) - 0.012);
    }
    // lumpy debris at the wall foot: blocks of two sizes
    const foot = gauss((r - 0.5) / 0.12);
    if (foot > 0.02) h += 0.12 * Math.max(marsKnobs(noise, fp, X, Y, 26, foot * 0.95, 741), 0.75 * marsKnobs(noise, fp, X, Y, 44, foot * 0.95, 745));
    h += RIM * gauss((rc - r) / 0.13) * (1 + 0.3 * hum);                           // a broad, rough crest, inner side (= the outer side's at rc)
  } else {
    // a broad, lumpy crest and a rough apron (strong hummocks + scattered blocks thinning outward)
    const e = Math.max(0, (EJ - r) / (EJ - rc));
    h = RIM * (0.5 * gauss((r - rc) / 0.18) * (1 + 0.6 * hum) + 0.5 * e * e * (1 + 1.2 * hum * smoothstep(rc, rc + 0.15, r)));
    const ap = 0.75 * e * Math.sqrt(e) * smoothstep(rc, rc + 0.12, r);
    if (ap > 0.02) h += 0.05 * marsKnobs(noise, fp, X, Y, 24, ap, 761);
  }
  // rubble along the rim (blocks on the crest band, both sides)
  const band = gauss((r - rc) / 0.13);
  if (band > 0.02) h += 0.1 * marsKnobs(noise, fp, X, Y, 32, band * 0.9, 751);
  return { h, cover: smoothstep(1.3, 1.0, r) };
}

/**
 * SMALL CRATERS: crisp young bowls, two sizes (cells at freq and 2.3 x freq). Winner per layer, layers summed.
 * `plains` (Plains Detail) adds more of them where the old craters do not cluster (the cluster mask read at the site:
 * the open plain), most of them tiny; the same rolls, so the craters of `plains` = 0 all stay where they were.
 */
const _smallCaches = [makeCellCache(), makeCellCache()];
export function marsSmallCraters(noise, fp, X, Y, freq, amount, plains = 0) {
  let total = 0;
  for (let l = 0; l < 2; l++) {
    const f = l ? freq * 2.3 : freq, depth = l ? 0.055 : 0.095, salt = l ? 521 : 501;
    const density = 0.085 * Math.max(0, amount), extra = Math.max(0, plains) * (l ? 0.5 : 0.2);
    if (density + extra <= 0) continue;
    const x = X * f, y = Y * f;
    const RMIN = 0.16, RMAX = 0.34, EJ = 1.5;
    const mk = 1 / (f * CLUSTER_PERIOD);
    // reach RMAX * EJ = 0.51 < 0.85 cells: 3x3 covers it
    const sites = sitesAround(_smallCaches[l], fp, f, amount * 4096 + plains, Math.floor(x), Math.floor(y), 1, (cx, cy) => {
      const roll = cellHash(fp, cx, cy, salt);
      if (roll >= Math.min(0.95, density + (extra > 0 ? extra * (1 - clusterMask(fp, (cx + 0.5) * mk, (cy + 0.5) * mk)) : 0))) return null;
      const R = RMIN + (RMAX - RMIN) * Math.pow(cellHash(fp, cx, cy, salt + 3), 1.8);
      return { sx: cx + 0.15 + cellHash(fp, cx, cy, salt + 1) * 0.7, sy: cy + 0.15 + cellHash(fp, cx, cy, salt + 2) * 0.7, iR2: 1 / (R * R) };
    });
    let r2 = EJ * EJ;   // the winner on the squared normalized distance: one sqrt per layer
    for (let n = 0; n < sites.length; n++) {
      const s = sites[n];
      const ddx = x - s.sx, ddy = y - s.sy;
      const rr = (ddx * ddx + ddy * ddy) * s.iR2;
      if (rr < r2) r2 = rr;
    }
    if (r2 >= EJ * EJ) continue;
    const r = Math.sqrt(r2);
    const bowl = r < 1 ? -(1 - r * r) : 0;
    const rim = 0.38 * gauss((r - 1) / (r < 1 ? 0.12 : 0.2));
    total += (bowl + rim) * depth;
  }
  return total;
}

/**
 * LOW MOUNDS: sparse, low, rounded hills on the plain (a soft gaussian dome, a little stretched and turned, with a
 * smaller side lobe so it is not a perfect dot). Cells at `freq`; reach under 0.85 cells (3x3). Returns 0..~1.
 */
const _moundCache = makeCellCache();
export function marsMounds(fp, X, Y, freq, amount) {
  const density = Math.min(0.9, 0.3 * amount);
  if (density <= 0) return 0;
  const x = X * freq, y = Y * freq;
  const mk = 1 / (freq * CLUSTER_PERIOD);
  const sites = sitesAround(_moundCache, fp, freq, density, Math.floor(x), Math.floor(y), 1, (cx, cy) => {
    // fewer in the crater clusters (the chaos knobs are there)
    if (cellHash(fp, cx, cy, 801) >= density * (1 - 0.7 * clusterMask(fp, (cx + 0.5) * mk, (cy + 0.5) * mk))) return null;
    const turn = cellHash(fp, cx, cy, 805) * 3.14159, R = 0.2 + 0.2 * cellHash(fp, cx, cy, 803);
    return { sx: cx + 0.2 + cellHash(fp, cx, cy, 802) * 0.6, sy: cy + 0.2 + cellHash(fp, cx, cy, 804) * 0.6,
      iR2: 1 / (R * R), ct: Math.cos(turn), st: Math.sin(turn), stretch: 1 + 0.8 * cellHash(fp, cx, cy, 806),
      hgt: 0.5 + 0.5 * cellHash(fp, cx, cy, 807), lob: 0.25 + 0.35 * cellHash(fp, cx, cy, 808) };
  });
  let best = 0;
  for (let n = 0; n < sites.length; n++) {
    const s = sites[n];
    const ex = x - s.sx, ey = y - s.sy;
    const dx = ex * s.ct + ey * s.st, dy = (ey * s.ct - ex * s.st) * s.stretch;
    const q = (dx * dx + dy * dy) * s.iR2;
    if (q > 4.5) continue;
    // the dome + a side lobe half a radius along its long axis
    const lx = dx - 0.5 / Math.sqrt(s.iR2);
    const v = s.hgt * (Math.exp(-2.2 * q) + s.lob * Math.exp(-5 * (lx * lx + dy * dy) * s.iR2));
    if (v > best) best = v;
  }
  return best;
}

/**
 * CRATER CHAINS: short straight rows of small pits (secondary craters), cells at `freq`. An occupied cell holds one
 * chain: a segment through its site, 4..7 pits along it shrinking toward one end. Returns the summed pit profile (a bowl
 * with a low rim, ~-1 .. 0.3). Reach: half-length 0.36 + a pit's rim, under 0.85 cells (3x3).
 */
const _chainCache = makeCellCache();
export function marsCraterChains(fp, X, Y, freq, amount) {
  const density = Math.min(0.9, 0.45 * amount);
  if (density <= 0) return 0;
  const x = X * freq, y = Y * freq;
  const sites = sitesAround(_chainCache, fp, freq, density, Math.floor(x), Math.floor(y), 1, (cx, cy) => {
    if (cellHash(fp, cx, cy, 851) >= density) return null;
    const a = cellHash(fp, cx, cy, 854) * 3.14159, L = 0.22 + 0.14 * cellHash(fp, cx, cy, 855);
    return { sx: cx + 0.3 + cellHash(fp, cx, cy, 852) * 0.4, sy: cy + 0.3 + cellHash(fp, cx, cy, 853) * 0.4,
      ca: Math.cos(a), sa: Math.sin(a), L, n: 4 + Math.floor(cellHash(fp, cx, cy, 856) * 4),
      r0: 0.032 + 0.013 * cellHash(fp, cx, cy, 857), cx, cy };
  });
  let total = 0;
  for (let k = 0; k < sites.length; k++) {
    const s = sites[k];
    const ex = x - s.sx, ey = y - s.sy;
    const along = ex * s.ca + ey * s.sa, across = ey * s.ca - ex * s.sa;
    const reach = s.r0 * 2.2;
    if (Math.abs(across) > reach || Math.abs(along) > s.L + reach) continue;
    // the pits near along the chain (2L / (n-1) apart); each pit is jittered along / across and in size (not a dotted
    // line), so the nearest three are read and the one the point is most inside wins
    const step = (2 * s.L) / (s.n - 1);
    const i0 = Math.round((along + s.L) / step);
    let r = 1e9;
    for (let i = Math.max(0, i0 - 1); i <= Math.min(s.n - 1, i0 + 1); i++) {
      const hA = cellHash(fp, s.cx * 8 + i, s.cy, 861), hB = cellHash(fp, s.cx * 8 + i, s.cy, 862), hC = cellHash(fp, s.cx * 8 + i, s.cy, 863);
      const pr = s.r0 * (1 - 0.3 * i / (s.n - 1)) * (0.8 + 0.4 * hC);
      const dx = along - (-s.L + (i + (hA - 0.5) * 0.5) * step), dy = across - (hB - 0.5) * 1.2 * s.r0;
      const ri = Math.sqrt(dx * dx + dy * dy) / pr;
      if (ri < r) r = ri;
    }
    if (r > 1.6) continue;
    total += (r < 1 ? -(1 - r * r) : 0) + 0.3 * gauss((r - 1) / (r < 1 ? 0.14 : 0.22));
  }
  return total;
}

/**
 * PLAINS DETAIL (the plain's own relief, scaled by `amount` = Plains Detail; `wrinkle` = Wrinkle Ridges):
 *  - wrinkle ridges: the zero line of a noise stretched across a seeded direction (so the ridges run roughly parallel,
 *    bent by a slow warp), drawn as a GAUSSIAN of that noise -- a broad low swell with a rounded crest on top. A
 *    gaussian has no crease (round 1's 1 - |n| powered up was a V crease: a thin ghost line); it comes and goes along
 *    its length (a second noise).
 *  - lobate flow fronts: a soft one-sided step along another noise's zero line (x / sqrt(x^2 + w^2): smooth all the
 *    way, no kink at the ramp's ends), its edge wiggled by the flow streak.
 *  - a fine flow streak: a noise stretched 1 : 3 along the flow.
 * Returns the height to add (before the plain mask).
 */
const _dirs = { fp: NaN, fc: 1, fs: 0, wc: 1, ws: 0 };   // the board's flow and ridge directions (per seed; a pure cache)
export function marsPlainsDetail(noiseFine, noiseWarp, fp, X, Y, amount, wrinkle, base) {
  if (_dirs.fp !== fp) {
    const fa = cellHash(fp, 6, 13, 660) * Math.PI, wa = cellHash(fp, 5, 11, 650) * Math.PI;
    _dirs.fp = fp; _dirs.fc = Math.cos(fa); _dirs.fs = Math.sin(fa); _dirs.wc = Math.cos(wa); _dirs.ws = Math.sin(wa);
  }
  const streak = noiseFine.noise2((X * _dirs.fc + Y * _dirs.fs) * 4.5 + 23.3, (Y * _dirs.fc - X * _dirs.fs) * 13.5 + 61.9);
  const front0 = noiseWarp.noise2(X * 2.1 + 83.1, Y * 2.1 + 29.7);
  const front = front0 + 0.2 * streak;
  // flow: the streak + a lobate front (its edge wiggled by the streak)
  let h = 0.0045 * streak + 0.007 * front / Math.sqrt(front * front + 0.0049);
  // wrinkle ridges where the plain's broad undulation (`base`, -1..1) is up: they come and go along their length
  const m = base > -0.45 ? (base > 0.05 ? 1 : smoothstep(-0.45, 0.05, base)) : 0;
  if (wrinkle > 0 && m > 0) {
    const al = X * _dirs.wc + Y * _dirs.ws, ac = Y * _dirs.wc - X * _dirs.ws + 0.12 * front0;   // bent by the front's noise
    const n = noiseFine.noise2(al * 0.9 + 41.7, ac * 3.0 + 13.1);
    if (n > -0.8 && n < 0.8) {   // (out there the swell is under 1e-6: no edge)
      // the crest wanders a little on the swell (the flow streak nudges it): a crenulated top, not a lathe-turned one
      const nc = n + 0.025 * streak;
      h += 0.1 * wrinkle * m * (0.55 * gauss(nc / 0.045) + 0.45 * gauss(n / 0.15));
    }
  }
  return h * amount;
}

const _uf = {}; // unfoldedUV's out

/**
 * The surface; `land` false = its LANDSCAPE level (Filter Terrain 0, core/noise/filter-terrain.js): the old crater clusters,
 * the fresh big crater and the plain's undulation are left out, the plain at 0.5 with its own detail, the chaos patches,
 * the fissures and the small craters. `land` true = the filter, every expression as before (fn: the heights to the bit).
 */
function surface(su, sv, aspect, params, noiseRefs, land) {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const craterAmount   = t.craterAmount   ?? 1.0;
  const freshCraters   = t.freshCraters   ?? 1.0;
  const smallCraters   = t.smallCraters   ?? 1.0;
  const chaosKnobs     = t.chaosKnobs     ?? 0.6;
  const fissures       = t.fissures       ?? 0.6;
  const plainRoughness = t.plainRoughness ?? 0.4;
  const plainsDetail   = t.plainsDetail   ?? 0.75;
  const wrinkleRidges  = t.wrinkleRidges  ?? 0.5;
  const cracksFree     = symmetryFree(params, t.cracksFree ?? true); // (false whenever the texture is not folded)
  const fp = fingerprintOf(noiseFine);

  // Symmetry: terrain.js folds su / sv as |z - axis| * 2, which squeezes a mirrored half 2x along the folded axis (a
  // crater would be an ellipse). Undo the 2 here, so the craters stay round on a mirrored board.
  const sym = textureSymmetryOf(params); // the TEXTURE's fold: what su / sv were folded by
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const gu = fx ? su * 0.5 : su, gv = fy ? sv * 0.5 : sv;

  // world coordinates (board heights x scale / 3.7) with a gentle domain warp
  const k = scale / 3.7;
  const wamp = 0.05 * warpIntensity;
  const X = (gu * aspect + noiseWarp.fbm(gu * 1.1, gv * 1.1, 2) * wamp) * k;
  const Y = (gv + noiseWarp.fbm(gu * 1.1 + 5.2, gv * 1.1 + 9.4, 2) * wamp) * k;

  // ── 2. old craters first: their floors stay smooth (the chaos stops at the scarp) ──
  const old = marsOldCraters(noiseFine, fp, X, Y, 4.2, land ? craterAmount : 0); // (0: no crater, D far, no floor)
  const open = 1 - old.floor;

  // ── 1. plains: gentle undulation + dust, and the plain's own detail (Plains Detail): soft wrinkle ridges, flow fronts,
  //    low mounds and crater chains, on the open ground only (a crater floor stays smooth) ──
  const undN = noiseWarp.fbm(X * 1.4 + 31.1, Y * 1.4 + 17.3, 2);
  let und = land ? undN * (0.02 + 0.07 * plainRoughness) : 0;
  if (plainsDetail > 0 && open > 0) {
    und += open * (marsPlainsDetail(noiseFine, noiseWarp, fp, X, Y, plainsDetail, wrinkleRidges, undN)
      + plainsDetail * (0.025 * marsMounds(fp, X, Y, 7.5, plainsDetail) + 0.045 * marsCraterChains(fp, X, Y, 2.6, plainsDetail)));
  }
  let h = und + old.h;
  if (plainRoughness > 0) h += noiseFine.fbm(X * 30 + 5.5, Y * 30 + 2.2, 2) * 0.014 * plainRoughness;

  // ── 3. chaos: a raised rough apron around the old craters (and a few patches), with mesas and knobs on it ──
  if (chaosKnobs > 0 && open > 0) {
    // (brought to 0 by D = 0.6, the old craters' REACH: past it a crater is no longer read, and the zone's last 0.16
    // stopped dead there -- a thin arc of apron on the open plain)
    const nearRim = old.D < 0.6 ? Math.exp(-Math.max(0, old.D - 0.05) / 0.3) * smoothstep(0.6, 0.3, old.D) * open : 0;
    const cl = clusterMask(fp, X / CLUSTER_PERIOD, Y / CLUSTER_PERIOD);
    if (nearRim > 0.005 || cl > 0) {
      const patch = smoothstep(-0.05, 0.4, noiseWarp.fbm(X * 1.7 + 61.0, Y * 1.7 + 13.0, 2));
      const zone = Math.min(1, (nearRim * (0.5 + 0.9 * patch) + 0.35 * patch * cl) * chaosKnobs * 1.7);
      // the apron starts from 0 at the zone's edge (zone^2-like), so its outline never shows as a line on the plain
      const ap = smoothstep(0, 0.35, zone) * zone;
      if (ap > 1e-4) h += ap * (0.03 + 0.045 * noiseFine.fbm(X * 11 + 91.0, Y * 11 + 37.0, 2));
      if (zone > 0.01) h += Math.max(marsKnobs(noiseFine, fp, X, Y, 13, zone, 701) * 0.09, marsKnobs(noiseFine, fp, X, Y, 27, zone * 0.9, 721) * 0.065);
    }
  }

  // ── 4. fissures (cut the plain, the chaos and the old craters). By default they are laid on the UNFOLDED board
  //    (terrain.js hands the board u, v in noiseRefs.rawU / rawV; the same pan + zoom as foldUV), so on a mirrored board a
  //    crack crosses the mirror line as one straight crack; "Cracks ignore symmetry" off mirrors them with the ground ──
  if (fissures > 0) {
    let FX = X, FY = Y;
    if (cracksFree && typeof noiseRefs.rawU === 'number') {
      const { zu, zv } = unfoldedUV(params, noiseRefs, _uf);
      FX = (zu * aspect + noiseWarp.fbm(zu * 1.1, zv * 1.1, 2) * wamp) * k;
      FY = (zv + noiseWarp.fbm(zu * 1.1 + 5.2, zv * 1.1 + 9.4, 2) * wamp) * k;
    }
    const cut = marsFissures(noiseFine, fp, FX, FY, fissures);
    // the crack's floor is measured from the plain (a rim or a knob it crosses is cut through); the wall blends in
    // with the cut's own soft edge (no sudden drop from a rim's top to the plain at the crack's lip)
    if (cut < 0) h = Math.min(h, h + (Math.min(h, und) - h) * Math.min(1, cut / -0.06) + cut);
  }

  // ── 5. the fresh big crater: younger, it replaces the ground inside its rim ──
  if (land && freshCraters > 0) {
    const fresh = marsFreshCraters(noiseFine, fp, X, Y, 1.5, freshCraters);
    h = h * (1 - fresh.cover) + fresh.h;
  }

  // ── 6. small fresh craters (youngest) ──
  if (smallCraters > 0 || plainsDetail > 0) h += marsSmallCraters(noiseFine, fp, X, Y, 10.0, smallCraters, plainsDetail);

  return 0.5 + h;
}
export const fn = (su, sv, aspect, params, noiseRefs) => surface(su, sv, aspect, params, noiseRefs, true);
/** Filter Terrain's `detail` (core/noise/filter-terrain.js FILTER_TERRAINS.mars): the surface with its landscape level. */
export const detail = (su, sv, aspect, params, noiseRefs) => surface(su, sv, aspect, params, noiseRefs, false);
