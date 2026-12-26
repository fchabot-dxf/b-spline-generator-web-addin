/**
 * Mars v2 (Filter Lab prototype, 2026-12-26) -- Fred: today's Mars Surface looks like "terraced earth"; his reference
 * (an orbital colour mosaic of a cratered plain cut by long fissures) is what Mars should look like. Design only: not
 * an app mode yet; core/noise/mars.js, moon.js and craterField.js are untouched (old boards keep their heights).
 *
 * What the reference shows, and the layer that models it (oldest -> youngest):
 *   1. Plains      -- wide, smooth, gently undulating ground as the BASE (no ridges) and a fine dust grain
 *                     (Plain Roughness).
 *   2. Old craters -- eroded, flat-floored, with a raised, irregular, partly breached rim; they come in CLUSTERS (open
 *                     plain between the clusters) and neighbours MERGE into lobed basins (a smooth union of the craters'
 *                     signed distances: the rim between two overlapping craters is gone). `marsOldCraters`.
 *   3. Chaos       -- knobbly broken ground: discrete flat-topped mesas and small knobs on a slightly raised, rough
 *                     apron around the old craters, thinning outward to lone knobs. `marsKnobs`.
 *   4. Fissures    -- long, near-straight fault troughs (graben): one near-parallel family per board, jagged, opening
 *                     and pinching out, with short en-echelon companions; they cut the plains, the chaos AND the old
 *                     craters. `marsFissures`.
 *   5. Fresh crater -- rare and big, younger than all of the above (it erases them inside its rim): deep hummocky
 *                     floor, slumped inner wall in terraces, a high jagged rim, a hummocky ejecta apron.
 *                     `marsFreshCraters`.
 *   6. Small craters -- scattered small fresh bowls with crisp rims, the youngest layer. `marsSmallCraters`.
 *
 * The crater code is self-contained here (not craterField.js) in three separable functions (`marsOldCraters`,
 * `marsFreshCraters`, `marsSmallCraters`: (noise, fp, X, Y, freq, amount) in world units), so one crater model can be
 * unified with Moon's later. Every cell search covers the craters' whole reach (the neighbourhood is sized from it),
 * so no crater is clipped at a cell edge.
 *
 * Output: the plain sits at 0.5 and everything stays inside ~0..1, so 'Flat (no hills)' (height = max(0, filter) * LOW)
 * never flattens a crater floor to a dead disk (today's Mars spans -0.5..0.42: every floor below 0 was cut flat).
 */
export const id = 'marsV2';
export const label = 'Mars v2';
export const cMultiplier = 3.0;
// MEASURED in the lab (lab-core evaluate, 2026-12-26): default tweaks, seeds 1-8 + 42 x 4x6 / 7x9 / 9x12 boards, the mean
// 0.5 / 99.5 percentiles (extremes over those boards: 0.18 / 0.72); re-measured after round 2
export const nominalRange = [0.23, 0.70];

export const tweaks = [
  { key: 'craterAmount',   label: 'Craters',         default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'Old flat-floored craters with raised rims (more = bigger merged clusters)' },
  { key: 'freshCraters',   label: 'Fresh Crater',    default: 1.0, min: 0.0, max: 2.0, step: 0.05, desc: 'The big deep crater with terraced walls (0 = none; more = more likely, deeper)' },
  { key: 'smallCraters',   label: 'Small Craters',   default: 1.0, min: 0.0, max: 3.0, step: 0.05, desc: 'Scattered small fresh bowls' },
  { key: 'chaosKnobs',     label: 'Chaos Knobs',     default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'Knobs and small mesas around the craters' },
  { key: 'fissures',       label: 'Fissures',        default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'Long straight fault cracks (how many and how deep)' },
  { key: 'plainRoughness', label: 'Plain Roughness', default: 0.4, min: 0.0, max: 1.0, step: 0.05, desc: 'Plain undulation and dust grain' },
  // a 0 / 1 switch (the filter tweaks are sliders today; a 'toggle' row type like the Plant layer's would suit it)
  { key: 'cracksFollowSymmetry', label: 'Cracks Follow Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: a crack crosses the mirror line as one crack. On: the cracks are mirrored with the ground' },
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
function makeCellCache() { return { a: NaN, b: NaN, c: NaN, map: new Map() }; }
function sitesAround(cache, a, b, c, ix, iy, N, make) {
  if (cache.a !== a || cache.b !== b || cache.c !== c || cache.map.size > 60000) { cache.a = a; cache.b = b; cache.c = c; cache.map.clear(); }
  const inRange = ix > -32000 && ix < 32000 && iy > -32000 && iy < 32000;
  const key = (ix + 32768) * 65536 + (iy + 32768);
  let list = inRange ? cache.map.get(key) : undefined;
  if (list) return list;
  list = [];
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) { const s = make(ix + i, iy + j); if (s) list.push(s); }
  if (inRange) cache.map.set(key, list);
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
 * FISSURES: one family of long, near-parallel fault troughs per board (the direction is seeded). Lines sit in strips of
 * width S across the family's normal; a strip holds a line with a probability that grows with `amount`, at a seeded
 * offset and a slight tilt, bent by a slow wobble and a fine jag. Along the line the trough opens, narrows and pinches
 * out (gaps), in short straight stretches joined by small side steps (en echelon). Profile: steep-walled, flat-bottomed, no shoulders.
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
  const SOFT = 0.007;                 // the wall's half run (world units; about 1.7 samples at 40 / in on a 6 in board): no stair steps
  let h = 0;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    if (cellHash(fp, k, 7, 601) >= 0.15 + 0.6 * amount) continue;
    const c = (k + 0.25 + 0.5 * cellHash(fp, k, 7, 602)) * S + (cellHash(fp, k, 7, 604) - 0.5) * 0.16 * q
            + noise.noise2(q * 0.7 + k * 7.31, k * 3.7 + 0.5) * 0.035 + noise.noise2(q * 3.1 + k * 4.4, k * 2.9) * 0.008;
    const d = p - c;
    if (Math.abs(d) > 0.04) continue;
    const W0 = 0.007 + 0.004 * cellHash(fp, k, 7, 603);
    // the trace is open most of its length and pinches out in gaps; it runs in short straight stretches, each a
    // little to one side of the last, joined by a narrower dog-leg (en echelon, but ONE trace: two overlapping
    // traces left a sliver between them thinner than a sample, which drew stair steps)
    const open = smoothstep(-0.3, 0.0, noise.noise2(q * 0.9 + k * 11.1, k * 1.9 + 4.2));
    if (open <= 0) continue;
    const seg = q * 3.2 + k * 13.7;
    const si = Math.floor(seg), sf = seg - si;
    const jog = smoothstep(0.3, 0.7, sf);
    const o0 = cellHash(fp, si, k, 610), o1 = cellHash(fp, si + 1, k, 610);
    const dd = Math.abs(d - (o0 + (o1 - o0) * jog - 0.5) * 0.022);
    const W = W0 * open * (0.85 + 0.5 * noise.noise2(q * 3.3 + k * 3.3, k * 8.7 + 1.1)) * (1 - 0.45 * jog * (1 - jog) * 4);
    if (dd >= W + SOFT) continue;
    // a thin stretch is also a shallow one (it fades out, never a deep one-sample sliver); soft walls W-SOFT .. W+SOFT
    h = Math.min(h, -depth * Math.min(1, W / (W0 * 0.7)) * smoothstep(W + SOFT, Math.max(0, W - SOFT) * 0.5, dd));
  }
  return h;
}

/**
 * FRESH CRATERS: rare, big, the deepest feature. Winner = the crater the point is most inside (normalized r).
 * Hummocky deep floor (r < 0.46), an inner wall that climbs in 3 slump TERRACES whose edges are scalloped with the
 * angle, a high jagged rim crest at r = 1, and a hummocky ejecta apron fading out to r = EJ.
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
  const RIM = 0.15 * (0.8 + 0.45 * noise.noise2(ca * 2.2 + o * 1.7, sa * 2.2 + o));   // jagged crest height
  const hum = noise.fbm((x * 0.8 + y * 0.6) * 11 + o, (y * 0.8 - x * 0.6) * 11 - o, 2);   // turned off the grid axes                                    // hummocks (-1..1)
  let h;
  if (r < 1) {
    // slump scallops: the terrace edges move in and out with the angle (0 at the floor's edge and at the rim)
    const FLOOR_R = 0.42;
    const u = Math.max(0, (r - FLOOR_R) / (1 - FLOOR_R));
    // (sines of the angle, not a noise read on a small circle: that one's few lattice cells drew straight facets,
    // the bench read as a hexagon)
    const a = Math.atan2(bdy, bdx);
    const scal = 0.11 * Math.sin(2 * a + o) + 0.085 * Math.sin(3 * a + o * 1.7) + 0.06 * Math.sin(5 * a + o * 2.3) + 0.035 * Math.sin(8 * a + o * 3.1);
    const t = Math.min(1, Math.max(0, u + scal * Math.sin(Math.PI * u)));
    const s = t * 2, fl = Math.min(1, Math.floor(s)), fr = s - fl;
    const stair = (fl + 0.3 * fr + 0.7 * smoothstep(0.45, 1.0, fr)) / 2;    // bench (tilted) then riser, 2 terraces
    h = -DEPTH * (1 - stair);
    h += 0.028 * hum * (1 - smoothstep(0.8, 1.0, r));                         // hummocky floor and benches
    h += RIM * gauss((1 - r) / 0.1);                                          // the crest, inner side
  } else {
    const e = (EJ - r) / (EJ - 1);
    h = RIM * (0.5 * gauss((r - 1) / 0.14) + 0.5 * e * e * (1 + 0.7 * hum * smoothstep(1.0, 1.15, r)));
  }
  return { h, cover: smoothstep(1.3, 1.0, r) };
}

/** SMALL CRATERS: crisp young bowls, two sizes (cells at freq and 2.3 x freq). Winner per layer, layers summed. */
const _smallCaches = [makeCellCache(), makeCellCache()];
export function marsSmallCraters(noise, fp, X, Y, freq, amount) {
  let total = 0;
  for (let l = 0; l < 2; l++) {
    const f = l ? freq * 2.3 : freq, depth = l ? 0.055 : 0.095, salt = l ? 521 : 501;
    const density = Math.min(0.95, 0.085 * amount);
    if (density <= 0) continue;
    const x = X * f, y = Y * f;
    const RMIN = 0.16, RMAX = 0.34, EJ = 1.5;
    // reach RMAX * EJ = 0.51 < 0.85 cells: 3x3 covers it
    const sites = sitesAround(_smallCaches[l], fp, f, density, Math.floor(x), Math.floor(y), 1, (cx, cy) => {
      if (cellHash(fp, cx, cy, salt) >= density) return null;
      return { sx: cx + 0.15 + cellHash(fp, cx, cy, salt + 1) * 0.7, sy: cy + 0.15 + cellHash(fp, cx, cy, salt + 2) * 0.7,
        R: RMIN + (RMAX - RMIN) * Math.pow(cellHash(fp, cx, cy, salt + 3), 1.8) };
    });
    let r = 1e9;
    for (let n = 0; n < sites.length; n++) {
      const s = sites[n];
      const ddx = x - s.sx, ddy = y - s.sy;
      const rr = Math.sqrt(ddx * ddx + ddy * ddy) / s.R;
      if (rr < r) r = rr;
    }
    if (r > EJ) continue;
    const bowl = r < 1 ? -(1 - r * r) : 0;
    const rim = 0.38 * gauss((r - 1) / (r < 1 ? 0.12 : 0.2));
    total += (bowl + rim) * depth;
  }
  return total;
}

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const craterAmount   = t.craterAmount   ?? 1.0;
  const freshCraters   = t.freshCraters   ?? 1.0;
  const smallCraters   = t.smallCraters   ?? 1.0;
  const chaosKnobs     = t.chaosKnobs     ?? 0.6;
  const fissures       = t.fissures       ?? 0.6;
  const plainRoughness = t.plainRoughness ?? 0.4;
  const cracksFollow   = (t.cracksFollowSymmetry ?? 0) >= 0.5;
  const fp = seedFingerprint(noiseFine);

  // Symmetry: terrain.js folds su / sv as |z - axis| * 2, which squeezes a mirrored half 2x along the folded axis (a
  // crater would be an ellipse). Undo the 2 here, so the craters stay round on a mirrored board.
  const sym = params.symmetry;
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  const gu = fx ? su * 0.5 : su, gv = fy ? sv * 0.5 : sv;

  // world coordinates (board heights x scale / 3.7) with a gentle domain warp
  const k = scale / 3.7;
  const wamp = 0.05 * warpIntensity;
  const X = (gu * aspect + noiseWarp.fbm(gu * 1.1, gv * 1.1, 2) * wamp) * k;
  const Y = (gv + noiseWarp.fbm(gu * 1.1 + 5.2, gv * 1.1 + 9.4, 2) * wamp) * k;

  // ── 2. old craters first: their floors stay smooth (the chaos stops at the scarp) ──
  const old = marsOldCraters(noiseFine, fp, X, Y, 4.2, craterAmount);
  const open = 1 - old.floor;

  // ── 1. plains: gentle undulation + dust (no wrinkle ridges: their thin creases read as ghost lines on the open plain) ──
  const und = noiseWarp.fbm(X * 1.4 + 31.1, Y * 1.4 + 17.3, 2) * (0.02 + 0.07 * plainRoughness);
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
  //    crack crosses the mirror line as one straight crack; "Cracks Follow Symmetry" mirrors them with the ground ──
  if (fissures > 0) {
    let FX = X, FY = Y;
    if ((fx || fy) && !cracksFollow && typeof noiseRefs.rawU === 'number') {
      const zoom = params.mapZoom || 1;
      const zu = 0.5 + (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom;
      const zv = 0.5 + (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom;
      FX = (zu * aspect + noiseWarp.fbm(zu * 1.1, zv * 1.1, 2) * wamp) * k;
      FY = (zv + noiseWarp.fbm(zu * 1.1 + 5.2, zv * 1.1 + 9.4, 2) * wamp) * k;
    }
    const cut = marsFissures(noiseFine, fp, FX, FY, fissures);
    // the crack's floor is measured from the plain (a rim or a knob it crosses is cut through); the wall blends in
    // with the cut's own soft edge (no sudden drop from a rim's top to the plain at the crack's lip)
    if (cut < 0) h = Math.min(h, h + (Math.min(h, und) - h) * Math.min(1, cut / -0.06) + cut);
  }

  // ── 5. the fresh big crater: younger, it replaces the ground inside its rim ──
  if (freshCraters > 0) {
    const fresh = marsFreshCraters(noiseFine, fp, X, Y, 1.5, freshCraters);
    h = h * (1 - fresh.cover) + fresh.h;
  }

  // ── 6. small fresh craters (youngest) ──
  if (smallCraters > 0) h += marsSmallCraters(noiseFine, fp, X, Y, 10.0, smallCraters);

  return 0.5 + h;
};
