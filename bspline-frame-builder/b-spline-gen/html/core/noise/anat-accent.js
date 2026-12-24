/**
 * Anatomical: Accent -- the normal noise map, with the body-like shapes it already has sculpted into anatomy.
 *
 * Fred 2026-12-23: "what i like is how sometimes the seed topography already looks like body, so im asking a
 * anatomical filter to accentuate that, by making pecs, abs, shoulder, vertebra".
 *
 * The base is the Smooth Hills mode's own fn (default tweaks) under the board's own Macro layer -- this mode's
 * cMultiplier IS Smooth Hills', so Anatomy 0 is exactly a Smooth Hills board. Per heightmap, the board's Macro seed
 * field M (core/seed SeedTypes at the same coordinates terrain.js's coarse pass reads; before its contrast curve,
 * which is monotonic, so the same hills and valleys) is sampled on a grid and its features are found:
 *   - local maxima (the hills), each with its own extent (walked down-slope on the grid), sorted into a part by
 *     FEATURE_KINDS below (first match wins; a hill that fits no rule is left alone);
 *   - the profile along the symmetry axis (valley or ridge there, and how strongly).
 * Each found part is then sculpted onto its own hill (SCULPT below): pecs rounded with a firmer lower edge, a crease
 * under it and a split at the centre; deltoids rounded with a crease toward the pec; ab blocks cut into the bump that
 * is there (grooves across it and down its centre); a vertebra chain along the axis wherever M has a valley or a ridge
 * there. Each seed's map gives its own body.
 *
 * Range: the sculpt moves the map value into its own headroom (see fn), so the output stays inside the map's 0..1 (a
 * board on the legacy fit never carves taller than its carve depth; measured, .evidence/anatomical/legacy-check-accent.mjs).
 */
import * as simplex from './simplex.js';
import { SeedTypes } from '../seed/index.js';
import { sstep, gauss } from './anatomy-kit.js';

export const id = 'anat-accent';
export const label = 'Anatomical: Accent';
export const cMultiplier = simplex.cMultiplier; // Smooth Hills' own Macro: Anatomy 0 = a Smooth Hills board
export const nominalRange = [0.2, 0.8];

const ANATOMY_DEFAULT = 0.6;
export const tweaks = [
  { key: 'anatomy', label: 'Anatomy', default: ANATOMY_DEFAULT, min: 0, max: 1, step: 0.05, desc: '0 = the plain noise map; 1 = its body-like shapes fully sculpted into pecs, abs, shoulders and a spine' },
];

/** Which Macro hill becomes which part (a hill on the board's top / bottom edge, cut off there, never qualifies; one on
 *  the side edge only where sideEdgeOK). ax = the hill's distance from the symmetry axis (0 on it .. 1 at the board's
 *  side), yb = its height on the board (0 top .. 1 bottom); keep = how many of that kind, most prominent first. */
export const FEATURE_KINDS = Object.freeze([
  { kind: 'pec',     ax: [0.12, 0.72], yb: [0.00, 0.55], keep: 1 },
  { kind: 'deltoid', ax: [0.72, 1.01], yb: [0.00, 0.55], keep: 1, sideEdgeOK: true }, // a shoulder may run off the side
  { kind: 'abs',     ax: [0.00, 0.42], yb: [0.35, 1.01], keep: 2 },
]);
// the axis: a vertebra chain wherever M bends across it (valley or ridge) by at least AXIS_BEND (grid units)
const AXIS_BEND = [0.004, 0.02];
const GRID_NX = 48, GRID_NY = 72;  // the detection grid over the sampled half (folded) / whole board
const EDGE_ROWS = 3;               // a hill this close to the top / bottom edge is cut off there: never a part
const MIN_PROMINENCE = 0.03;       // a hill must stand this far above its own extent's edge (M units, ~0..1)
const EXTENT_DROP = 0.12;          // a hill's extent: walked down-slope until M has dropped this much (or rises again)
const VERTEBRA_GAP = 0.045;        // board heights between beads
const SMOOTH_PARTS = 0.85;         // how much of the map's grain a sculpted part calms, at Anatomy 1
const AMOUNT_CURVE = 0.6;          // Anatomy -> effect: amount^this, so the middle of the slider already shows

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** The features of this board's Macro field: { folded, a2, parts: [{ kind, x, y, rL, rR, rU, rD, prom }], axis }.
 *  x, y and the radii are in board heights (x from the axis); axis = Float32Array of the bend across the axis per grid
 *  row (> 0 valley, < 0 ridge). Exported for the evidence overlay. */
export function detect(params, noiseRefs, aspect) {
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
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) g[j * W + i] = M(i / GRID_NX, j / GRID_NY);
  const at = (i, j) => g[j * W + (i < 0 && folded ? -i : i)];
  const inside = (i, j) => j >= 0 && j < H && i < W && (i >= 0 || folded);
  // su -> distance from the axis, 0..1; board heights per grid cell
  const axOf = (su) => (folded ? su : Math.abs(su - 0.5) * 2);
  const a2 = folded ? aspect / 2 : aspect / 2; // the half-width in board heights (ax 1 = the side)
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
      parts.push({ kind: rule.kind, x: f.ax * a2, y: f.sv, prom: f.prom,
        rL: left ? f.rR : f.rL, rR: left ? f.rL : f.rR, rU: f.rU, rD: f.rD, su: f.su });
    }
  }
  // the bend across the axis per row: M one cell off the axis minus M on it (> 0 = valley, < 0 = ridge)
  const axis = new Float32Array(H);
  const ia = folded ? 0 : Math.round(GRID_NX / 2);
  for (let j = 0; j < H; j++) axis[j] = (at(ia + 2, j) + (folded ? at(ia + 2, j) : at(ia - 2, j))) / 2 - at(ia, j);
  return { folded, a2, parts, axis };
}

// an ellipse distance with its four radii (x from the axis, y = sv; down = toward sv 0)
function rho(p, X, Y, lowerFirm = 1) {
  const dx = X - p.x, dy = Y - p.y;
  const rx = dx < 0 ? p.rL : p.rR, ry = dy > 0 ? p.rU : p.rD * lowerFirm;
  return Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
}

/** The sculpt per part: (part, X, Y, X0, all parts) -> a change to the map value. X = distance from the axis and Y =
 *  sv, both in board heights. */
const SCULPT = {
  pec(p, X, Y) {
    const span = sstep(p.y - p.rD * 0.9, p.y - p.rD * 0.6, Y) * (1 - sstep(p.y + p.rU * 0.6, p.y + p.rU, Y));
    const split = -0.3 * gauss(X, 0.014) * span;                      // the split at the centre
    const r = rho(p, X, Y, 0.8);                                     // the lower edge firmer
    if (r > 1.6) return split;
    const dome = sstep(1.1, 0.2, r) * 0.42;                            // rounded off
    const below = sstep(0.1, -0.5, (Y - p.y) / p.rD);                  // under the pec only
    const crease = -0.34 * gauss(r - 1, 0.09) * below;
    return dome + crease + split;
  },
  deltoid(p, X, Y, parts) {
    const r = rho(p, X, Y);
    if (r > 1.6) return 0;
    let d = sstep(1.1, 0.2, r) * 0.36;
    const pec = parts.find((q) => q.kind === 'pec');
    if (pec) { // the crease on the side facing the pec
      const ux = pec.x - p.x, uy = pec.y - p.y, ul = Math.hypot(ux, uy) || 1;
      const vx = X - p.x, vy = Y - p.y, vl = Math.hypot(vx, vy) || 1;
      d -= 0.3 * gauss(r - 1, 0.1) * sstep(0.1, 0.6, (ux * vx + uy * vy) / (ul * vl));
    }
    return d;
  },
  abs(p, X, Y) {
    const r = rho(p, X, Y);
    if (r > 1.35) return 0;
    const inside = sstep(1.3, 0.85, r);
    const top = p.y + p.rU, height = p.rU + p.rD;
    const rows = height < 0.16 ? 2 : 3;
    let across = 0;
    for (let k = 1; k < rows; k++) across += gauss(Y - (top - (height * k) / rows), 0.012);
    const midX = p.x - p.rL <= 0.02 ? 0 : p.x;                          // down the axis if the bump sits on it
    const down = gauss(X - midX, 0.012);
    return (0.16 - 0.36 * Math.min(1, across + down)) * inside;
  },
};

const cache = new WeakMap();

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const amount = clamp01(params.tweaks?.anatomy ?? ANATOMY_DEFAULT);
  const amt = Math.pow(amount, AMOUNT_CURVE);
  let e = cache.get(params);
  if (!e || e.noiseRefs !== noiseRefs || e.aspect !== aspect || e.tweaks !== params.tweaks) {
    e = { noiseRefs, aspect, tweaks: params.tweaks, mapParams: { ...params, tweaks: {} }, f: amount > 0 ? detect(params, noiseRefs, aspect) : null };
    cache.set(params, e);
  }
  let map = simplex.fn(su, sv, aspect, e.mapParams, noiseRefs);
  if (amount <= 0) return map; // Anatomy 0: the plain map, exactly
  const { folded, a2, parts, axis } = e.f;
  const X = (folded ? su : Math.abs(su - 0.5) * 2) * a2, Y = sv;
  let d = 0, front = 0, smooth = 0;
  for (const p of parts) {
    d += SCULPT[p.kind](p, X, Y, parts);
    smooth = Math.max(smooth, sstep(1.3, 0.5, rho(p, X, Y)));
    if (p.kind !== 'deltoid') front = Math.max(front, sstep(1.2, 0.8, rho(p, 0, Y)));
  }
  // a sculpted part is rounded off: the map's own grain calmed there
  map = 0.5 + (map - 0.5) * (1 - amt * SMOOTH_PARTS * smooth);
  // the axis: a vertebra chain wherever M bends across it, except where a pec split or ab groove already runs there
  if (X < 0.06) {
    const fj = Math.min(GRID_NY, Math.max(0, sv * GRID_NY)), j0 = Math.min(GRID_NY - 1, Math.floor(fj));
    const bend = axis[j0] + (axis[j0 + 1] - axis[j0]) * (fj - j0);
    const s = sstep(AXIS_BEND[0], AXIS_BEND[1], Math.abs(bend)) * (1 - front);
    if (s > 0) {
      const bead = Math.pow(0.5 + 0.5 * Math.cos((sv / VERTEBRA_GAP) * 2 * Math.PI), 2);
      const groove = bend > 0 ? -0.24 * gauss(X, 0.022) : 0; // in a valley the chain sits in a groove
      d += s * (groove + 0.28 * gauss(X, 0.012) * bead);
    }
  }
  // the sculpt moves the value into its own headroom (up by d * (1 - map), down by d * map; |d| < 1 by the amplitudes
  // above), so the output stays inside the map's 0..1 -- a smooth scaling, not a clamp
  d *= amt;
  return d >= 0 ? map + d * (1 - map) : map + d * map;
};
