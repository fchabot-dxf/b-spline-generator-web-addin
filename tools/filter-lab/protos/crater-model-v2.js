/**
 * Crater model v2 (Filter Lab prototype helper, NOT a mode -- protos/index.js does not list it). A self-contained
 * candidate to replace core/noise/craterField.js, kept apart from any one filter so Moon and Mars can share ONE crater
 * model at integration: it knows nothing about the Moon (no ground texture, no output range) -- the caller passes its
 * own ground value in and maps the result to its own filter range. core/noise/craterField.js is untouched (old Moon /
 * Mars boards must not change).
 *
 * What was wrong in craterField.js (measured 2026-12-26 in tools/filter-lab, moon, mariaAmount 0, 4x6 in, 40 samples/in):
 *  1. THE STRAIGHT SEAM (seed 42, between the two big craters, board x 2.15 in, y 1.0 - 2.0 in from the front) is the
 *     WINNER-TAKE-ALL switch, not the cell clip. craterLayer keeps only the crater with the smallest dist / radius, so
 *     where two craters' ejecta aprons overlap the height switches from one apron to the other along the line where
 *     their dist / radius are equal; for two craters of near-equal radius (0.623 and 0.594 cells, cells (0,1) and (2,1)
 *     of the 'complex' layer) that line is almost straight. Across it the layer value steps 0.0495 -> 0.0358 in one
 *     grid step (0.0136; its neighbours step 0.005) and the slope changes sign: a crease 1 in long.
 *  2. THE CELL CLIP is real too, on other seeds: a crater reaches radius x ejectaReach = up to 2.09 cells (basin), 1.70
 *     (complex), 1.35 (simple) from its site, and the 3x3 search only guarantees 1.15. Over seeds 1-40 + 42 it cuts an
 *     apron along a cell edge on 23 / 20 / 18 of 41 boards (basin / complex / simple layer), a step of up to 0.080 /
 *     0.029 / 0.006. At seed 42 it changes 176 points (0.5%) by at most 0.005: not what Fred saw.
 *  3. The same winner rule lets a crater take a "bite" out of its neighbour with a hard edge, and the filter's values
 *     are mostly negative inside craters (26.8% of the board below 0), which the flat-board view cuts off at the
 *     surface (height = max(0, value)): every floor, peak and terrace is sliced flat.
 *
 * v2, by construction:
 *  - no winner: every crater within reach is applied, oldest first, as a smooth OVERPRINT. A crater's interior fades
 *    out (erases) what is under it -- older craters of its size class, the rims / peaks of larger ones, the caller's
 *    ground texture -- and lays its own bowl, rim and apron. Every term is a continuous function of position that
 *    reaches 0 with 0 slope at the crater's reach, so there is no seam to find;
 *  - the cell search is sized from the layer table (neighbourhoodOf): a crater can never be clipped;
 *  - size classes are summed, so a small crater on a big crater's floor sits ON that floor (Fred's reference: floors
 *    peppered with small craters), and smaller = younger: it cuts the bigger one's rim;
 *  - worn: an older crater is shallower, its rim lower and wider, and it lets the ground texture grow back;
 *  - outlines are slightly polygonal (low harmonics of the angle, per crater) and wobble with `rimNoise`;
 *  - doublets: some craters come with a smaller companion touching them;
 *  - big craters have a flat floor, a steep terraced wall and (most of them) a small central peak; small ones are bowls.
 *
 * Speed: a crater's numbers come from integer hashes of its cell and are cached per noiseFine instance (one per
 * heightmap build), and the craters around a cell are listed once and reused while the point stays in that cell, so a
 * grid point costs a distance test per nearby crater plus the few craters that reach it.
 */

function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}
function cellHash(fp, ix, iy, salt) {
  const h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 2246822519) + fp) | 0;
  return hashInt(h) / 4294967296;
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── the declared tables ──────────────────────────────────────────────────────────────────────────────────────────────
// Size classes, largest first. f = cells per pattern-scale unit (a cell = 1 / (scale * f) of the board height), density =
// chance a cell holds a crater at density 1, radius rMin..rMax in CELL units (pow > 1 skews small), depth = bowl depth,
// wall = where the flat floor ends (fraction of the radius; 0 = a bowl), peak = chance of a central peak.
// Each class is about 2x finer than the one before with the same radius range, so sizes run continuous from the largest
// (diameter up to 0.30 of the board height at scale 3.7) down to 0.013 of it (0.08 in on a 6 in board: about the smallest
// pit a 40 samples/in mesh and a small ball-nose bit can show). The two finest classes are the "small crater" peppering.
export const CRATER_CLASSES = Object.freeze([
  { f: 0.90, density: 0.39, rMin: 0.30, rMax: 0.50, pow: 1.3, depth: 0.57, wall: 0.66, terraces: 2, peak: 0.7, salt: 11 },
  { f: 1.90, density: 0.52, rMin: 0.26, rMax: 0.50, pow: 1.5, depth: 0.44, wall: 0.58, terraces: 1, peak: 0.5, salt: 47 },
  { f: 3.80, density: 0.47, rMin: 0.25, rMax: 0.50, pow: 1.8, depth: 0.35, wall: 0.30, terraces: 0, peak: 0.0, salt: 89 },
  { f: 7.00, density: 0.29, rMin: 0.24, rMax: 0.48, pow: 2.0, depth: 0.27, wall: 0.00, terraces: 0, peak: 0.0, salt: 131 },
  { f: 11.5, density: 0.29, rMin: 0.28, rMax: 0.46, pow: 2.0, depth: 0.21, wall: 0.00, terraces: 0, peak: 0.0, salt: 173 },
].map(Object.freeze));
export const CRATER_SHAPE = Object.freeze({
  reach: 1.5,            // the apron's outer edge, in radii (everything is 0 with 0 slope there)
  eraseFrom: 0.80,       // the overprint: full inside this radius ...
  eraseTo: 1.06,         // ... fading to none here
  rim: 0.40,             // rim crest height, share of the crater's depth
  rimWidth: 0.13,        // crest half-width in radii (a worn crater's is up to 2x)
  apron: 0.30,           // share of the rim that is the wide ejecta apron (the rest is the crest)
  irregular: 0.085,      // the outline harmonics' summed amplitude at irregular = 1
  wobble: 0.07,          // the outline's reaction to rimNoise (must stay within -1..1)
  doublet: 0.16,         // share of craters with a companion
  companionOffset: [0.9, 1.15], // companion centre, in parent radii
  companionRadius: [0.45, 0.62], // companion radius, in parent radii
  wornDepth: 0.5,        // the oldest crater keeps this share of its depth
  wornRim: 0.25,         // ... and this share of its rim
  groundKeep: 0.75,      // the oldest crater lets this share of the ground texture through (the youngest: none)
});
const S = CRATER_SHAPE;

/** How far (in cells) a crater of radius rMax can reach from its cell's site, its companion included. */
export function reachCells(rMax, irregular = 1) {
  const g = (1 + S.irregular * Math.max(0, irregular)) / (1 - S.wobble); // the outline's largest stretch
  return Math.max(rMax * g * S.reach, rMax * S.companionOffset[1] + rMax * S.companionRadius[1] * g * S.reach);
}
/** The half-width of the cell search that can never clip a crater: sites sit >= 0.15 inside their cell, so a site n cells
 *  away is at least n - 0.85 away. */
export function neighbourhoodOf(rMax, irregular = 1) {
  return Math.max(1, Math.ceil(reachCells(rMax, irregular) - 0.15));
}

// ── per-seed state: the fingerprint + the cells' craters (pure functions of the seed, so caching changes no value) ─────
const STATE = new WeakMap();
function stateOf(noiseFine) {
  let st = STATE.get(noiseFine);
  if (!st) {
    const f = noiseFine.noise2(0.5173, 0.7291); // one scalar from the caller's seeded noise: the field follows the board seed
    st = { fp: hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0), cells: new Map(), count: 0,
      near: CRATER_CLASSES.map(() => ({ ix: NaN, iy: NaN, density: NaN, N: 0, list: [] })) };
    STATE.set(noiseFine, st);
  }
  return st;
}
function makeCrater(fp, C, cx, cy, s, sx, sy, radius, age, companion) {
  const h = (k) => cellHash(fp, cx, cy, s + k);
  const fresh = age; // 0 = oldest / most worn, 1 = youngest
  const ph = (k) => { const a = h(k) * 6.283185307; return [Math.cos(a), Math.sin(a)]; };
  const [c2, s2] = ph(20), [c3, s3] = ph(21), [cn, sn] = ph(22);
  const peaks = [];
  if (!companion && C.peak > 0 && h(23) < C.peak) {
    const n = 1 + Math.floor(h(24) * 2.2); // 1 (most), 2 or 3
    for (let k = 0; k < n; k++) {
      const a = h(25 + k) * 6.283185307, d = n === 1 ? h(28) * 0.06 : 0.06 + h(28 + k) * 0.10;
      peaks.push(d * Math.cos(a), d * Math.sin(a), 0.11 + 0.06 * h(31 + k)); // x, y (radii), half-width (radii)
    }
  }
  return {
    sx, sy, radius, age: age + (companion ? 1e-7 : 0), fresh,
    depth: C.depth * (S.wornDepth + (1 - S.wornDepth) * fresh) * (companion ? 0.85 : 1),
    rimH: C.depth * S.rim * (S.wornRim + (1 - S.wornRim) * fresh),
    rimW: S.rimWidth * (2 - fresh),
    keep: S.groundKeep * (1 - fresh),
    wall: C.wall, terraces: companion ? 0 : C.terraces,
    order: 5 + Math.floor(h(33) * 3), // the polygon harmonic: 5, 6 or 7 sides
    c2, s2, c3, s3, cn, sn, peaks,
  };
}
/** One cell of one class (cached): `roll` decides existence against the density; craters() builds its crater (and the
 *  companion, if it is a doublet) on first use. */
function cellOf(st, li, cx, cy) {
  const key = (li * 4194304 + (cx + 1024) * 2048 + (cy + 1024)); // |cx|, |cy| < 1024 cells: far beyond any board
  let cell = st.cells.get(key);
  if (cell) return cell;
  cell = { roll: cellHash(st.fp, cx, cy, CRATER_CLASSES[li].salt), list: null };
  if (st.count++ > 400000) { st.cells.clear(); st.count = 0; } // a memory bound no board reaches; a refill gives the same values
  st.cells.set(key, cell);
  return cell;
}
function cratersOf(st, li, cx, cy, cell) {
  if (cell.list) return cell.list;
  const C = CRATER_CLASSES[li], fp = st.fp, s = C.salt;
  const sx = cx + 0.15 + 0.7 * cellHash(fp, cx, cy, s + 1), sy = cy + 0.15 + 0.7 * cellHash(fp, cx, cy, s + 2);
  const radius = C.rMin + (C.rMax - C.rMin) * Math.pow(cellHash(fp, cx, cy, s + 3), C.pow);
  const age = cellHash(fp, cx, cy, s + 4);
  const list = [makeCrater(fp, C, cx, cy, s, sx, sy, radius, age, false)];
  if (cellHash(fp, cx, cy, s + 5) < S.doublet) {
    const a = cellHash(fp, cx, cy, s + 6) * 6.283185307;
    const d = radius * (S.companionOffset[0] + (S.companionOffset[1] - S.companionOffset[0]) * cellHash(fp, cx, cy, s + 7));
    const r2 = radius * (S.companionRadius[0] + (S.companionRadius[1] - S.companionRadius[0]) * cellHash(fp, cx, cy, s + 8));
    list.push(makeCrater(fp, C, cx, cy, s + 40, sx + Math.cos(a) * d, sy + Math.sin(a) * d, r2, age, true));
  }
  return (cell.list = list);
}
/** The craters of the (2N+1)^2 cells around cell (ix, iy), oldest first. Kept until the point leaves the cell (a grid is
 *  walked row by row, so most points reuse it). */
function nearOf(st, li, ix, iy, density, N) {
  const m = st.near[li];
  if (m.ix === ix && m.iy === iy && m.density === density && m.N === N) return m.list;
  const list = m.list; list.length = 0;
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    const cell = cellOf(st, li, ix + i, iy + j);
    if (cell.roll >= density) continue;
    const cs = cratersOf(st, li, ix + i, iy + j, cell);
    for (let q = 0; q < cs.length; q++) {
      let k = list.length; list.push(cs[q]); // insertion sort by age
      while (k > 0 && list[k - 1].age > cs[q].age) { list[k] = list[k - 1]; k--; }
      list[k] = cs[q];
    }
  }
  m.ix = ix; m.iy = iy; m.density = density; m.N = N;
  return list;
}

/**
 * The crater field at one point.
 * @param noiseFine      the caller's seeded PerlinNoise (the field follows the board seed)
 * @param su,sv,aspect   the filter's surface coordinates (already warped by the caller if it wants organic outlines)
 * @param scale          the pattern scale
 * @param ground         the caller's ground texture at this point (craters wipe it inside themselves; worn ones less)
 * @param o.density      multiplies every class's crater density (1 = the declared table)
 * @param o.depth        multiplies every bowl depth (rims, peaks and terraces follow)
 * @param o.rim          multiplies rim + apron height
 * @param o.irregular    0 = round outlines, 1 = the declared polygon harmonics
 * @param o.rimNoise     -1..1, a noise value at this point that wobbles the outlines (0 = none)
 * @param o.classDensity optional array: one more density multiplier per class (e.g. thin out the largest)
 * @returns the height: 0 = untouched ground level, negative in bowls, positive on rims; `ground` is included.
 */
export function craterModelV2(noiseFine, su, sv, aspect, scale, ground, o = {}) {
  const dens = o.density ?? 1, depthK = o.depth ?? 1, rimK = o.rim ?? 1, irr = Math.max(0, o.irregular ?? 1);
  const wob = S.wobble * (o.rimNoise ?? 0), classDensity = o.classDensity;
  const st = stateOf(noiseFine);
  const stretch = (1 + S.irregular * irr) / (1 - S.wobble) * S.reach;
  let base = 0;   // the bowls (summed over the size classes)
  let feat = 0;   // rims, aprons, peaks: wiped inside any later crater
  let g = ground; // the caller's ground texture: wiped inside craters (less by worn ones)
  for (let li = 0; li < CRATER_CLASSES.length; li++) {
    const C = CRATER_CLASSES[li];
    const density = C.density * dens * (classDensity ? (classDensity[li] ?? 1) : 1);
    if (!(density > 0)) continue;
    const x = su * scale * C.f * aspect, y = sv * scale * C.f;
    const ix = Math.floor(x), iy = Math.floor(y);
    const near = nearOf(st, li, ix, iy, density, neighbourhoodOf(C.rMax, irr));
    let bowl = 0;
    for (let q = 0; q < near.length; q++) {
      const c = near[q];
      const dx = x - c.sx, dy = y - c.sy, lim = c.radius * stretch;
      if (dx * dx + dy * dy >= lim * lim) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // the outline: radius x (1 + harmonics of the angle), cos(k * theta + phase) from powers of the unit vector
      let gm = 1;
      if (irr > 0 && dist > 1e-12) {
        const ux = dx / dist, uy = dy / dist;
        const x2 = ux * ux - uy * uy, y2 = 2 * ux * uy;
        const x3 = x2 * ux - y2 * uy, y3 = x2 * uy + y2 * ux;
        let xn = x3 * x2 - y3 * y2, yn = x3 * y2 + y3 * x2; // order 5
        for (let k = 5; k < c.order; k++) { const t = xn * ux - yn * uy; yn = xn * uy + yn * ux; xn = t; }
        gm += irr * S.irregular * (0.40 * (x2 * c.c2 - y2 * c.s2) + 0.25 * (x3 * c.c3 - y3 * c.s3) + 0.35 * (xn * c.cn - yn * c.sn));
      }
      const r = dist / (c.radius * gm) * (1 + wob);
      if (r >= S.reach) continue;
      // 1. overprint: fade out what is under the crater
      if (r < S.eraseTo) {
        const e = 1 - smoothstep(S.eraseFrom, S.eraseTo, r);
        bowl *= 1 - e; feat *= 1 - e; g *= 1 - e * (1 - c.keep);
      }
      const depth = c.depth * depthK;
      // 2. the bowl: a flat floor to `wall`, then a (terraced) wall up to the rim; wall = 0 is a plain bowl
      if (r < 1) {
        let t = c.wall > 0 ? (r - c.wall) / (1 - c.wall) : r;
        if (t > 0) {
          if (c.terraces > 0) t += 0.4 * Math.sin(6.283185307 * c.terraces * t) / (6.283185307 * c.terraces); // steps, still rising
          bowl -= depth * (c.wall > 0 ? 1 - t * t * (3 - 2 * t) : (1 - t * t));
        } else bowl -= depth;
        for (let p = 0; p < c.peaks.length; p += 3) { // the central peak(s)
          const px = dx / c.radius - c.peaks[p], py = dy / c.radius - c.peaks[p + 1], w = c.peaks[p + 2];
          const d2 = (px * px + py * py) / (w * w);
          if (d2 < 1) feat += (1 - d2) * (1 - d2) * 0.42 * depth * (0.5 + 0.5 * c.fresh);
        }
      }
      // 3. the rim: a soft crest at r = 1 on a wide apron that reaches 0 (with 0 slope) at `reach`
      const rimH = c.rimH * depthK * rimK;
      const qd = (r - 1) / c.rimW;
      if (qd > -1 && qd < 1) feat += rimH * (1 - S.apron) * (1 - qd * qd) * (1 - qd * qd);
      if (r >= 1) { const t = (r - 1) / (S.reach - 1); feat += rimH * S.apron * (1 - t) * (1 - t) * (1 + 2 * t); }
      else if (r > 0.7) feat += rimH * S.apron * smoothstep(0.7, 1, r);
    }
    base += bowl;
  }
  return base + feat + g;
}
