/**
 * anatomy-fit.js -- shared pieces for the Anatomy post-process (anatomy.js) and its body types (anatomy-gaunt.js).
 *   - small math helpers (sstep, gauss, segDist, boxBlur, bilinear) and per-seed draws (seedRandom);
 *   - detectHills(): finds the body-like hills of a board's Macro seed field, so the anatomy sits on the seed's own
 *     topography (Fred 2026-12-23: "sometimes the seed topography already looks like body").
 * detectHills samples the Macro field M (core/seed SeedTypes at the same coordinates terrain.js's coarse pass reads,
 * before its contrast curve, which is monotonic, so the same hills and valleys) on a grid, finds its local maxima,
 * walks each one's extent down-slope, and sorts them into parts by FEATURE_KINDS (first match wins; a hill that fits no
 * rule is left alone).
 */
import { SeedTypes } from '../seed/index.js';

export function sstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function gauss(d, w) {
  return Math.exp(-(d * d) / (2 * w * w));
}

function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}
export function seedRandom(noiseFine, salt) {
  const f = noiseFine.noise2(0.5173 + salt * 3.71, 0.7291 + salt * 5.13);
  return hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0) / 4294967296;
}

export function segDist(X, Y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy)));
  const ex = X - (ax + t * dx), ey = Y - (ay + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

/** Which Macro hill becomes which part (a hill on the board's top / bottom edge, cut off there, never qualifies; one on
 *  the side edge only where sideEdgeOK). ax = the hill's distance from the symmetry axis (0 on it .. 1 at the board's
 *  side), yb = its height on the board (0 top .. 1 bottom); keep = how many of that kind, most prominent first. */
const FEATURE_KINDS = Object.freeze([
  { kind: 'pec',     ax: [0.12, 0.72], yb: [0.00, 0.55], keep: 1 },
  { kind: 'deltoid', ax: [0.72, 1.01], yb: [0.00, 0.55], keep: 1, sideEdgeOK: true }, // a shoulder may run off the side
  { kind: 'abs',     ax: [0.00, 0.42], yb: [0.35, 1.01], keep: 2 },
]);
const GRID_NX = 48, GRID_NY = 72;  // the detection grid over the sampled half (folded) / whole board
const EDGE_ROWS = 3;               // a hill this close to the top / bottom edge is cut off there: never a part
const MIN_PROMINENCE = 0.03;       // a hill must stand this far above its own extent's edge (M units, ~0..1)
const EXTENT_DROP = 0.12;          // a hill's extent: walked down-slope until M has dropped this much (or rises again)

/** The body-like hills of this board's Macro field: [{ kind, x, y, rL, rR, rU, rD }]. x, y and the radii are in board
 *  heights (x from the axis, y = the board's v). cMultiplier: the filter's own (terrain.js's coarse frequency); fold:
 *  terrain.js's foldUV (board u, v -> the su, sv the Macro field is read at). */
export function detectHills(params, noiseRefs, aspect, cMultiplier, fold) {
  const folded = params.symmetry === 'x' || params.symmetry === 'radial';
  const cFreq = (params.macroScale || 0.65) * cMultiplier; // terrain.js's coarse pass
  const seedFn = SeedTypes[params.seedType || 'perlin'] || SeedTypes.perlin;
  const refs = { noiseCoarse: noiseRefs.noiseCoarse };
  const rot = ((params.seedRotation || 0) * Math.PI) / 180;
  const M = (su, sv) => {
    let cx = su * cFreq * aspect, cz = sv * cFreq;
    if (rot !== 0) { const c = Math.cos(rot), s = Math.sin(rot); const rx = cx * c - cz * s; cz = cx * s + cz * c; cx = rx; }
    return seedFn(cx, cz, refs);
  };
  const W = GRID_NX + 1, H = GRID_NY + 1;
  const g = new Float32Array(W * H);
  // the grid on the board (the half right of the axis on a mirrored board), read where terrain.js reads the Macro field
  const fo = {};
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    fold(folded ? 0.5 + i / GRID_NX / 2 : i / GRID_NX, j / GRID_NY, fo);
    g[j * W + i] = M(fo.su, fo.sv);
  }
  const at = (i, j) => g[j * W + (i < 0 && folded ? -i : i)];
  const inside = (i, j) => j >= 0 && j < H && i < W && (i >= 0 || folded);
  // su -> distance from the axis, 0..1; board heights per grid cell
  const axOf = (su) => (folded ? su : Math.abs(su - 0.5) * 2);
  const a2 = aspect / 2; // the half-width in board heights (ax 1 = the side)
  const cellX = (folded ? aspect / 2 : aspect) / GRID_NX, cellY = 1 / GRID_NY;

  const found = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = g[j * W + i];
    let peak = true;
    for (let dj = -1; dj <= 1 && peak; dj++) for (let di = -1; di <= 1; di++) {
      if ((di || dj) && inside(i + di, j + dj) && at(i + di, j + dj) > v) { peak = false; break; }
    }
    if (!peak || j < EDGE_ROWS || j > H - 1 - EDGE_ROWS) continue;
    // the extent: walk down-slope in each direction
    const walk = (di, dj) => {
      let n = 0, cur = v, edge = v;
      for (;;) {
        const ii = i + di * (n + 1), jj = j + dj * (n + 1);
        if (!inside(ii, jj)) break;
        const nv = at(ii, jj);
        if (nv > cur || v - nv > EXTENT_DROP) { edge = Math.min(edge, nv); break; }
        cur = nv; edge = nv; n++;
      }
      return [Math.max(2, n), v - edge];
    };
    const [nL, pL] = walk(-1, 0), [nR, pR] = walk(1, 0), [nU, pU] = walk(0, 1), [nD, pD] = walk(0, -1);
    const prom = Math.max(pL, pR, pU, pD);
    if (prom < MIN_PROMINENCE) continue;
    const su = i / GRID_NX, sv = j / GRID_NY;
    const sideEdge = i === GRID_NX || (!folded && i === 0);
    found.push({ ax: axOf(su), yb: 1 - sv, su, sv, prom, sideEdge,
      rL: nL * cellX, rR: nR * cellX, rU: nU * cellY, rD: nD * cellY });
  }
  found.sort((a, b) => b.prom - a.prom);
  const parts = [];
  const used = new Set();
  for (const rule of FEATURE_KINDS) {
    let n = 0;
    for (const f of found) {
      if (n >= rule.keep || used.has(f)) continue;
      if (f.ax < rule.ax[0] || f.ax > rule.ax[1] || f.yb < rule.yb[0] || f.yb > rule.yb[1]) continue;
      if (f.sideEdge && !rule.sideEdgeOK) continue;
      used.add(f);
      const fx = f.ax * a2; // inside a part already kept (one hill's plateau): not a second part
      if (parts.some((q) => rho(q, fx, f.sv) < 1)) continue;
      n++;
      // in the sample's own frame: x = distance from the axis (board heights), y = sv; on a 'none' board a hill
      // left of the axis has its left/right radii swapped in that frame
      const left = !folded && f.su < 0.5;
      parts.push({ kind: rule.kind, x: f.ax * a2, y: f.sv, rL: left ? f.rR : f.rL, rR: left ? f.rL : f.rR, rU: f.rU, rD: f.rD });
    }
  }
  return parts;
}

// an ellipse distance with its four radii (x from the axis, y = sv; down = toward sv 0)
function rho(p, X, Y) {
  const dx = X - p.x, dy = Y - p.y;
  const rx = dx < 0 ? p.rL : p.rR, ry = dy > 0 ? p.rU : p.rD;
  return Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
}

/** A separable box blur, r cells each way (mirrored at the left edge -- the axis on a mirrored grid -- held at the
 *  others), on a W x H grid. */
export function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let d = -r; d <= r; d++) { const ii = i + d < 0 ? -(i + d) : i + d >= W ? 2 * W - 2 - (i + d) : i + d; s += src[j * W + ii]; n++; }
    tmp[j * W + i] = s / n;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let d = -r; d <= r; d++) { const jj = Math.max(0, Math.min(H - 1, j + d)); s += tmp[jj * W + i]; n++; }
    out[j * W + i] = s / n;
  }
  return out;
}

/** A W x H grid read at (x, y), both 0..1 over it (row = y), bilinearly; a point off the grid reads its nearest edge. */
export function bilinear(g, W, H, x, y) {
  const fx = Math.min(W - 1 - 1e-6, Math.max(0, x * (W - 1))), fy = Math.min(H - 1 - 1e-6, Math.max(0, y * (H - 1)));
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, c = j * W + i;
  return (g[c] * (1 - tx) + g[c + 1] * tx) * (1 - ty) + (g[c + W] * (1 - tx) + g[c + W + 1] * tx) * ty;
}
