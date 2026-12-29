// The 1/16 in ball check for ORNAMENT_MOTIFS (core/bricks/ornaments.js minIn): for each motif, relief and profile, the min
// piece size = the smallest swept size from which, at every bigger swept size, under 1% of the carved area is left standing
// more than the ball's own corner radius (the tool closing of ornament-mock-evidence/scripts/analyze.mjs, sweep only).
// A new motif: add its ORNAMENT_MOTIFS entry, run this, copy the printed mins into its minIn.
// Usage (a CPU run: take the shared lock): tools/heavy-run.sh 5 node tools/repro/ornament_min_sizes.mjs \
//   bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js [id,id,...]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const O = await import(pathToFileURL(path.resolve(process.argv[2])).href);

// ---------------------------------------------------------------- the tool
const TIP_R = 1 / 32, HALF_ANGLE = (3.6 * Math.PI) / 180;
const rhoT = TIP_R * Math.cos(HALF_ANGLE), zT = TIP_R - Math.sqrt(TIP_R * TIP_R - rhoT * rhoT);
/** the tool's surface height above its tip at radius rho (the ball, then the 3.6 deg cone) */
const toolZ = (rho) => (rho <= rhoT ? TIP_R - Math.sqrt(Math.max(0, TIP_R * TIP_R - rho * rho)) : zT + (rho - rhoT) / Math.tan(HALF_ANGLE));
function kernel(p, maxDepth) {
  const out = [], R = Math.ceil((rhoT + maxDepth * Math.tan(HALF_ANGLE) + p) / p);
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const t = toolZ(Math.hypot(di, dj) * p); if (t <= maxDepth + 1e-9) out.push(di, dj, t); }
  return out;
}
/** closing of H (w x h, edge-replicated) by the tool: tip z = max(H(x+d) - t(d)), cut = min(z(x-d) + t(d)) */
function toolClose(H, w, h, K) {
  const Z = new Float32Array(w * h), G = new Float32Array(w * h), n = K.length;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let m = -Infinity;
    for (let q = 0; q < n; q += 3) { const ii = Math.min(w - 1, Math.max(0, i + K[q])), jj = Math.min(h - 1, Math.max(0, j + K[q + 1])); const v = H[jj * w + ii] - K[q + 2]; if (v > m) m = v; }
    Z[j * w + i] = m;
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let m = Infinity;
    for (let q = 0; q < n; q += 3) { const ii = Math.min(w - 1, Math.max(0, i - K[q])), jj = Math.min(h - 1, Math.max(0, j - K[q + 1])); const v = Z[jj * w + ii] + K[q + 2]; if (v < m) m = v; }
    G[j * w + i] = m;
  }
  return G;
}

// ---------------------------------------------------------------- the fields
const CELLS = 2; // a strip motif is shown / measured as 2 cells
/** the motif's height (inches from the face) at piece point (x right, y down from the top-left), size = the short side */
function heightFn(id, style, relief, size) {
  const m = O.ORNAMENT_MOTIFS[id], aspect = m.cellAspect || 1, n = m.kind === 'strip' ? CELLS : 1, depth = O.ornamentDepthOf(id);
  return (x, y) => { const u = x / (size * aspect), k = Math.min(n - 1, Math.max(0, Math.floor(u))); return O.reliefHeightIn(O.motifField(id, u - k - 0.5, 0.5 - y / size, style, size, relief), depth, relief); };
}
function field(id, style, relief, size, p) {
  const m = O.ORNAMENT_MOTIFS[id], n = m.kind === 'strip' ? CELLS : 1;
  const w = Math.round((n * size * (m.cellAspect || 1)) / p), h = Math.round(size / p), fn = heightFn(id, style, relief, size), H = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) H[j * w + i] = fn((i + 0.5) * p, (j + 0.5) * p);
  return { H, w, h, depth: O.ornamentDepthOf(id), fn };
}
/** the app grid: sampled at pitch q, bilinear between samples (the mesh), back on the p grid */
function gridView(fn, w, h, p, q) {
  const W = w * p, Hh = h * p, nx = Math.floor(W / q) + 2, ny = Math.floor(Hh / q) + 2, S = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S[j * nx + i] = fn(Math.min(W - 1e-6, i * q), Math.min(Hh - 1e-6, j * q));
  const G = new Float32Array(w * h), s = (a, b) => S[Math.min(ny - 1, b) * nx + Math.min(nx - 1, a)];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) * p) / q, y = ((j + 0.5) * p) / q, i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0;
    G[j * w + i] = (s(i0, j0) * (1 - fx) + s(i0 + 1, j0) * fx) * (1 - fy) + (s(i0, j0 + 1) * (1 - fx) + s(i0 + 1, j0 + 1) * fx) * fy;
  }
  return G;
}
/** LOST: where the bit leaves more than LOST_IN standing (more than its own wall fillet, which tops out at 1/32 in at the
 *  foot of a vertical wall): the area share of the carved region (f below -LOST_IN), and
 *  the count of separate lost FEATURES (connected patches of at least (0.012 in)^2) */
const LOST_IN = 0.033; // > the bit's own corner radius (1/32 in): a wall's fillet never counts, only gaps / grooves it cannot get down into
function lost(A, B, w, h, p) {
  const M = new Uint8Array(w * h); let carved = 0, area = 0;
  for (let k = 0; k < A.length; k++) { if (A[k] < -LOST_IN) carved++; if (B[k] - A[k] > LOST_IN) { M[k] = 1; area++; } }
  const minPx = Math.max(2, Math.round((0.012 * 0.012) / (p * p)));
  let features = 0; const stack = [];
  for (let k0 = 0; k0 < M.length; k0++) if (M[k0] === 1) {
    let n = 0; M[k0] = 2; stack.push(k0);
    while (stack.length) { const k = stack.pop(); n++; const i = k % w, j = (k / w) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < w && jj < h && M[jj * w + ii] === 1) { M[jj * w + ii] = 2; stack.push(jj * w + ii); } } }
    if (n >= minPx) features++;
  }
  return { lostShare: carved ? +(area / carved).toFixed(3) : 0, lostFeatures: features };
}
const P_SEARCH = 0.005, SIZES = [0.25, 0.3125, 0.375, 0.5, 0.625, 0.75, 0.875, 1, 1.125, 1.25, 1.5, 1.75, 2, 2.5];
const ids = process.argv[3] ? process.argv[3].split(',') : Object.keys(O.ORNAMENT_MOTIFS);
const out = {};
for (const id of ids) {
  out[id] = {};
  for (const relief of ['raised', 'incised']) for (const style of ['rounded', 'beveled']) {
    const L = SIZES.map((size) => { const F = field(id, style, relief, size, P_SEARCH), T = toolClose(F.H, F.w, F.h, kernel(P_SEARCH, F.depth)); return lost(F.H, T, F.w, F.h, P_SEARCH).lostShare; });
    let min = null; for (let k = SIZES.length - 1; k >= 0 && L[k] < 0.01; k--) min = SIZES[k];
    out[id][`${relief}_${style}`] = { min, lost1: L[SIZES.indexOf(1)], lost075: L[SIZES.indexOf(0.75)] };
  }
  console.log(id.padEnd(12), JSON.stringify(out[id]));
}
