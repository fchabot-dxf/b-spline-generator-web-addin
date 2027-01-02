/**
 * core/plot/trace-organic.js -- the tones Fred picked from the sheets (2027-01-02, "a more organic feel rather than mechanical"):
 *   ROUNDS        little circles on a grid, wider where it is darker (the pen has one width: a wide one is a ring, or two)
 *   BRUSH STROKES short strokes that follow the forms of the picture, more of them where it is darker; the next pen goes across
 *   BLOTCHES      loose patches that grow and join where it is darker;  VEINS  winding ones, all about as wide
 * All take what traceDots takes and answer as it does, in strokes (core/plot/marks.js). Each pen's tone: core/plot/trace-lines.js
 * toneNeeds. Repeatable: the same picture, the same marks. PURE: no DOM, no app state.
 */
import { toneNeeds, toneMarks, toneMap } from './trace-lines.js';
import { distanceTo } from './trace-tip.js';

export const ORGANIC = Object.freeze({
  rounds: Object.freeze({ gap: 2.7, least: 0.12, angles: Object.freeze([45, 15, 75, 30, 60, 0]), size: Object.freeze([0.18, 0.42]), ring: 0.8 }), // gap, ring: of the tip; size: radius of the gap, at no tone + for all of it
  strokes: Object.freeze({ gap: 0.95, least: 0.1, length: 4.5, tries: 1.45, blurMm: 1.5, often: 4, over: 2.4 }), // gap, length: of the tip; over: how many strokes may lie on each other in full tone
  blotches: Object.freeze({ gap: 3.4, least: 0.07 }), veins: Object.freeze({ gap: 2.9, least: 0.07 }), // gap: a patch and the space beside it, of the tip
  waves: 64, step: 0.7, cells: 3e6, seed: 7,      // a patch's grain is this many waves; its lines this far apart (of the tip); the finest grid
  tolMm: 0.05,                                     // a curve's points are this true
});
/** A pen's own spacing (rounds, strokes) or patch size (mm): as set, else by its tip. */
const gapFor = (id) => (mm, pen) => (mm > 0 ? mm : Math.round(ORGANIC[id].gap * pen.mm * 100) / 100);
export const roundsGap = gapFor('rounds'), strokesGap = gapFor('strokes'), blotchesGap = gapFor('blotches'), veinsGap = gapFor('veins');

/** Repeatable random numbers, 0..1. */
function randomFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** `pts` with no point closer than `tol` to the line without it (Douglas-Peucker). */
function simpler(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length), todo = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (todo.length) {
    const [i, j] = todo.pop(), [ax, ay] = pts[i], dx = pts[j][0] - ax, dy = pts[j][1] - ay, L2 = dx * dx + dy * dy;
    let far = tol * tol, at = -1;
    for (let k = i + 1; k < j; k++) {
      const x = pts[k][0] - ax, y = pts[k][1] - ay, t = L2 ? Math.min(1, Math.max(0, (x * dx + y * dy) / L2)) : 0, d = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (d > far) { far = d; at = k; }
    }
    if (at > 0) { keep[at] = 1; todo.push([i, at], [at, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
const put = (out, pts) => { for (const q of pts) out.push(q[0], q[1]); out.push(null); };

export function traceRounds(args) {
  const { picture: { width: w, height: h }, gapMm = 0, mmPerPx } = args, o = ORGANIC.rounds;
  return toneMarks(toneNeeds(args), 'rounds', gapMm, (p, need, turn) => {
    const g = roundsGap(gapMm, p) / mmPerPx, tip = p.mm / mmPerPx, tol = ORGANIC.tolMm / mmPerPx, a = (o.angles[turn % o.angles.length] * Math.PI) / 180, ux = Math.cos(a) * g, uy = Math.sin(a) * g, R = Math.ceil(Math.hypot(w, h) / 2 / g), out = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const x = w / 2 + i * ux - j * uy, y = h / 2 + i * uy + j * ux;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      let n = 0; // its whole spot's tone: small at an edge, not over it
      for (let q = 0; q < 9; q++) { const s = q ? g * 0.38 : 0, i2 = Math.floor(x + s * Math.cos(q * Math.PI / 4)), j2 = Math.floor(y + s * Math.sin(q * Math.PI / 4)); if (i2 >= 0 && j2 >= 0 && i2 < w && j2 < h) n += need[j2 * w + i2] / 9; }
      if (n < o.least) continue;
      let r = g * (o.size[0] + o.size[1] * n) - tip / 2;
      if (r <= tol) { put(out, [[x, y]]); continue; }
      for (; r > tol; r -= o.ring * tip) {
        const k = Math.max(6, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - tol / r))));
        put(out, Array.from({ length: k + 1 }, (_, q) => [x + r * Math.cos((2 * Math.PI * (q % k)) / k), y + r * Math.sin((2 * Math.PI * (q % k)) / k)]));
      }
    }
    return out;
  });
}

export function traceStrokes(args) {
  const { picture, gapMm = 0, mmPerPx } = args, w = picture.width, h = picture.height, o = ORGANIC.strokes, needs = toneNeeds(args);
  const L = needs && toneMap(picture, Math.max(1, Math.round(o.blurMm / mmPerPx))).L, e = Math.max(1, Math.round(0.5 / mmPerPx));
  const L_ = (x, y) => L[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  return toneMarks(needs, 'strokes', gapMm, (p, need, turn) => {
    const random = randomFrom(ORGANIC.seed + turn), tip = p.mm / mmPerPx, cell = strokesGap(gapMm, p) / mmPerPx, nx = Math.ceil(w / cell) + 1, used = new Uint8Array(nx * (Math.ceil(h / cell) + 1)), step = Math.max(0.5, tip / 6), half = Math.round((o.length * tip) / 2 / step), out = [];
    for (let k = Math.round((o.tries * w * h) / (cell * cell)); k > 0; k--) {
      const x0 = random() * w, y0 = random() * h, n = need[Math.floor(y0) * w + Math.floor(x0)];
      if (n < o.least || random() * o.often > -Math.log(1 - 0.99 * n)) continue; // (strokes land on each other: this many cover n of the spot)
      const may = Math.floor(o.over * n * n + random() / 2), cells = new Set(), ends = [];
      let clash = false;
      for (const s of [-1, 1]) {
        const part = []; let x = x0, y = y0, lx = 0, ly = 0;
        for (let q = 0; q < half && !clash; q++) {
          const i = Math.floor(x), j = Math.floor(y), gx = L_(i + e, j) - L_(i - e, j), gy = L_(i, j + e) - L_(i, j - e), m = Math.hypot(gx, gy);
          let vx = m > 1e-3 ? -gy / m : 1, vy = m > 1e-3 ? gx / m : 0; // along the form: across the way the light changes
          if (turn % 2) [vx, vy] = [-vy, vx];
          if (q ? vx * lx + vy * ly < 0 : vx < 0 || (vx === 0 && vy < 0)) { vx = -vx; vy = -vy; }
          if (!q && s < 0) { vx = -vx; vy = -vy; }
          x += vx * step; y += vy * step; lx = vx; ly = vy;
          if (x < 0 || y < 0 || x >= w || y >= h || need[Math.floor(y) * w + Math.floor(x)] < o.least) break;
          const c = Math.floor(y / cell) * nx + Math.floor(x / cell);
          if (used[c] > may) clash = true;
          cells.add(c); part.push([x, y]);
        }
        ends.push(part);
      }
      if (clash) continue;
      const pts = [...ends[0].reverse(), [x0, y0], ...ends[1]];
      if (pts.length * step < tip) continue;
      for (const c of cells) used[c]++;
      put(out, simpler(pts, ORGANIC.tolMm / mmPerPx));
    }
    return out;
  });
}

/** An even grain, 0..1, on a grid of nx x ny cells: `f` cycles a cell. Winding: all its waves about as long; else long and short ones. */
function grain(nx, ny, f, winding, random) {
  const g = new Float32Array(nx * ny), normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  for (let k = 0; k < ORGANIC.waves; k++) {
    const t = 2 * Math.PI * random(), long = k % 5 < 3 ? 0.5 : 1.1, r = 1 + 0.1 * normal(), fx = 2 * Math.PI * f * (winding ? r * Math.cos(t) : long * normal()), fy = 2 * Math.PI * f * (winding ? r * Math.sin(t) : long * normal()), a = 2 * Math.PI * random();
    const cx = Float32Array.from({ length: nx }, (_, x) => Math.cos(fx * x + a)), sx = Float32Array.from({ length: nx }, (_, x) => Math.sin(fx * x + a));
    for (let y = 0, i = 0; y < ny; y++) { const c = Math.cos(fy * y), s = Math.sin(fy * y); for (let x = 0; x < nx; x++, i++) g[i] += cx[x] * c - sx[x] * s; }
  }
  const even = -1.702 * Math.sqrt(2 / ORGANIC.waves); // (the normal curve, near enough)
  for (let i = 0; i < g.length; i++) g[i] = 1 / (1 + Math.exp(even * g[i]));
  return g;
}
/** The closed lines where grid `f` crosses `level`: [[[x, y], ...], ...], the first point again at the end. Its border must lie under it. */
export function contours(f, nx, ny, level) {
  const next = new Int32Array(2 * nx * ny).fill(-1), out = []; // a grid edge (2i: to the right of i, 2i + 1: down from i) -> the next one along
  for (let y = 0; y + 1 < ny; y++) for (let x = 0; x + 1 < nx; x++) {
    const i = y * nx + x, c = (f[i] >= level ? 1 : 0) | (f[i + 1] >= level ? 2 : 0) | (f[i + nx + 1] >= level ? 4 : 0) | (f[i + nx] >= level ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const edge = [2 * i, 2 * (i + 1) + 1, 2 * (i + nx), 2 * i + 1];
    for (let k = 0; k < 4; k++) { // round the cell: where it goes out, to where it comes back in
      if (!(c & (1 << k)) || c & (1 << ((k + 1) % 4))) continue;
      let m = k + 1; while (!(c & (1 << ((m + 1) % 4)))) m++;
      next[edge[k]] = edge[m % 4];
    }
  }
  const at = (q) => { const i = q >> 1, j = q & 1 ? i + nx : i + 1, t = (level - f[i]) / (f[j] - f[i]), x = i % nx, y = (i - x) / nx; return q & 1 ? [x, y + t] : [x + t, y]; };
  for (let s = 0; s < next.length; s++) {
    if (next[s] < 0) continue;
    const l = [];
    for (let q = s; next[q] >= 0;) { l.push(at(q)); const to = next[q]; next[q] = -1; q = to; }
    l.push(l[0]); out.push(l);
  }
  return out;
}
/** Patches of pen: the grain under the tone, each patch filled by lines along its own edge, the first half a tip inside it. */
function patches(args, id) {
  const { picture: { width: w, height: h }, gapMm = 0, mmPerPx } = args, winding = id === 'veins', gapOf = gapFor(id);
  return toneMarks(toneNeeds(args), id, gapMm, (p, need, turn) => {
    const cellMm = Math.max(Math.min(mmPerPx, p.mm / 5), Math.sqrt((w * h * mmPerPx * mmPerPx) / ORGANIC.cells)), k = mmPerPx / cellMm; // grid cells a picture pixel
    const nx = Math.ceil(w * k) + 2, ny = Math.ceil(h * k) + 2, g = grain(nx, ny, cellMm / gapOf(gapMm, p), winding, randomFrom(ORGANIC.seed + turn)), out = [];
    const on = new Uint8Array(nx * ny);
    for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const u = (x - 0.5) / k - 0.5, v = (y - 0.5) / k - 0.5, x0 = Math.min(w - 1, Math.max(0, Math.floor(u))), y0 = Math.min(h - 1, Math.max(0, Math.floor(v))), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), s = Math.max(0, u - x0), t = Math.max(0, v - y0);
      const n = (need[y0 * w + x0] * (1 - s) + need[y0 * w + x1] * s) * (1 - t) + (need[y1 * w + x0] * (1 - s) + need[y1 * w + x1] * s) * t;
      if (n > ORGANIC[id].least && g[y * nx + x] < n * 1.02) on[y * nx + x] = 1;
    }
    const deep = distanceTo((i) => !on[i], nx, ny), tip = p.mm / cellMm;
    let most = 0;
    for (let i = 0; i < deep.length; i++) { deep[i] = on[i] ? Math.sqrt(deep[i]) - 0.5 : 0; if (deep[i] > most) most = deep[i]; }
    for (let d = tip / 2; d < most; d += ORGANIC.step * tip) for (const l of contours(deep, nx, ny, d)) {
      const xs = l.map((q) => q[0]), ys = l.map((q) => q[1]), lo = (a) => a.reduce((m, v) => Math.min(m, v)), hi = (a) => a.reduce((m, v) => Math.max(m, v)), x0 = lo(xs), x1 = hi(xs), y0 = lo(ys), y1 = hi(ys);
      const small = Math.max(x1 - x0, y1 - y0) < tip / 4; // no more than a touch of the pen
      put(out, (small ? [[(x0 + x1) / 2, (y0 + y1) / 2]] : simpler(l, ORGANIC.tolMm / cellMm)).map(([x, y]) => [(x - 0.5) / k, (y - 0.5) / k]));
    }
    return out;
  });
}
export const traceBlotches = (args) => patches(args, 'blotches');
export const traceVeins = (args) => patches(args, 'veins');
