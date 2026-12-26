/**
 * Mountain Ridges (Filter Lab prototype, Fred's refs 2026-12-26: glaciated ranges, Alps, badlands, eroded arid hills) --
 * a REAL drainage network: every valley is a river that merges into a bigger one downhill, every crest is the divide
 * between two of them.
 *
 * Technique: a small landscape-evolution model, solved ONCE per seed + settings on a seamless (toroidal) grid and then
 * read per sample (3 x 3 B-spline), so fn stays the usual fn(su, sv, aspect, params, noiseRefs):
 *   1. Plains -- the low parts of a periodic noise are the base level (flat valley floors / lakes, height 0); the rest
 *      is uplifted rock (Valley Floor = how much is plain).
 *   2. Stream power (the geomorphology law dh/dt = U - K A^m S, A = the area draining through a point), implicit
 *      O(n) scheme (Braun & Willett 2013): steepest-descent receivers -> upstream order -> drainage area -> new heights,
 *      repeated, coarse -> fine (GRID_LEVELS). Water carves where water gathers, so the channels branch like real ones
 *      (fishbone spurs, feathered badlands) and the crests are the divides between them.
 *   3. Channel Detail = the area a slope needs before a channel starts: large = big planar faces and a few spurs
 *      (glaciated ranges), small = gullies down to the grid cell (badlands).
 *   4. Channel Depth -- each channel is cut deeper and wider by the log of its drainage area (the network reads at
 *      every scale). Glacier Fill -- ice in the channels above a snout height, thicker with drainage area: tongues in the
 *      trunk valleys, tributary tongues feeding in, a convex smooth surface. Crest Sharpness -- a blur of the grid.
 *   5. Per sample only: rills down the local slope when the board is zoomed in past the grid's detail (RILL_CELLS), and
 *      Mirror Detail (a Symmetry board: the big shape stays mirrored, the ridges and channels are read unfolded).
 *
 * Every level's start is flood-filled (priority flood): an upsampled valley is beaded with hollows, and each hollow
 * would end its river there -- the land then breaks into hundreds of closed basins whose drainage area restarts, which
 * showed as blobs with crisp outlines (round 1's artifact).
 *
 * Caches (CACHE_MAX entries each): stage 1 (the network) on the seed's permutation + Channel Detail + Valley Floor;
 * stage 2 (the finished grid) on that + Channel Depth + Glacier Fill + Crest Sharpness. Ridge Spacing, Direction,
 * Stretch, Mirror Detail and the board's Scale / Warp / zoom / pan / symmetry only move the lookup (no solve).
 * Limits: the tile repeats (seamlessly) past TILE_PERIODS noise periods -- a 4 x 6 board at Scale 3.7 shows 3 x 4.4, so
 * Scale above ~5 at Ridge Spacing 1 repeats (8 periods on the same grid scored clearly lower: fewer cells per ridge).
 * Before graduating: Math.pow / Math.log (acLen, the carve, the snout) are not bit-exact across JS engines -- the golden
 * hash is V8's; replace them with exact operations if another engine must match to the bit.
 */
export const id = 'mountainRidges';
export const label = 'Mountain Ridges';
export const cMultiplier = 2.5;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6, 4x6 + 7x9 boards, the 0.5 / 99.5 percentiles
export const nominalRange = [0, 0.88];

export const tweaks = [
  { key: 'ridgeSpacing',  label: 'Ridge Spacing',   default: 1.0, min: 0.7, max: 2.5, step: 0.05, desc: 'Size of the ranges (higher = fewer, bigger mountains)' },
  { key: 'channelDetail', label: 'Channel Detail',  default: 0.5, min: 0,   max: 1,   step: 0.05, desc: 'Coarse mountain spurs (0) to fine badlands feathering (1)' },
  { key: 'valleyDepth',   label: 'Channel Depth',   default: 0.7, min: 0,   max: 1,   step: 0.05, desc: 'How deep the channels are cut (bigger rivers deeper and wider)' },
  { key: 'sharpness',     label: 'Crest Sharpness', default: 1  , min: 0,   max: 1,   step: 0.05, desc: 'Rounded (0) to knife-edge crests and V valleys (1)' },
  { key: 'valleyFloor',   label: 'Valley Floor',    default: 0.3, min: 0,   max: 1,   step: 0.05, desc: 'How much of the land is wide flat valley floor / lake' },
  { key: 'glacierFill',   label: 'Glacier Fill',    default: 0,   min: 0,   max: 1,   step: 0.05, desc: 'Smooth glacier tongues in the main valleys, side tongues feeding in (0 = bare rock)' },
  { key: 'stretch',       label: 'Range Stretch',   default: 0,   min: 0,   max: 1,   step: 0.05, desc: 'Round massifs (0) to long parallel ranges (1)' },
  { key: 'mirrorDetail',  label: 'Mirror Detail',   default: 1,   min: 0,   max: 1,   step: 0.05, desc: 'On a Symmetry board: 1 = everything mirrors, 0 = only the big shape mirrors, the ridges and channels differ' },
  { key: 'direction',     label: 'Direction',       default: 30,  min: 0,   max: 180, step: 5,    desc: 'Which way the ranges run (degrees)' },
];

// ── the solve's declared constants ──
const TILE_PERIODS = 6;                 // noise periods across the seamless tile (a 4 x 6 board shows ~3 x 4.4 at the defaults)
const GRID_LEVELS = [                   // coarse -> fine: [cells across the tile, iterations, time step]
  [128, 24, 3], [256, 4, 2], [512, 2, 1],
];
const FIELD_N = 256;                    // the smooth fields' grid (plains noise, uplift), read bilinearly by every level
const FLOOD_RISE = 0.13;                 // a filled hollow's floor rises this much per tile width (x 0.2 .. 1.2 per cell, random)
const CACHE_MAX = 4;                    // solved networks / finished grids kept (each)
const CELL_JITTER = 0.35;               // the cells' own positions, +- this share of a cell
const NBX = [-1, 1, 0, 0, -1, 1, -1, 1], NBY = [0, 0, -1, 1, -1, -1, 1, 1];
// stream power's area exponent m = 0.25 (sqrt of sqrt: exact IEEE operations, the same bits on every engine). Lower than the
// textbook 0.5 on purpose: the relief goes to the big faces and spines, and the Channel Depth carve draws the network.
const AREA_POW = (a) => Math.sqrt(Math.sqrt(a));
const CARVE_MAX = 0.43;                 // Channel Depth 1: the biggest rivers are cut this share of the relief
const CARVE_FULL_AREA = 0.006;          // ... a river draining this share of the tile (or more) gets the whole cut
const CARVE_SPREAD = 4;                 // the cut widens into a V: this many cells each side at the biggest river
const LOW_RADIUS = 7;                    // Mirror Detail: the big shape = the grid blurred by 3 box passes of this radius (cells)
const MIRROR_SHORE = 0.05;              // ... fading back to the mirrored relief where either side is this low (a plain's shore)
const RILL_CELLS = 300;                 // rills come in when the board's height spans fewer grid cells than this (zoomed in)
const RILL_WAVE = 2.2;                  // the first rill octave's stripe spacing (cells); the second is half that
const RILL_DEPTH = 0.2;                 // a rill's depth = this share of the slope's rise over one stripe
const GLACIER_THICK = 0.32;             // Glacier Fill 1: the ice in the biggest valleys is this share of the relief thick (40% of it near Fill 0)
const GLACIER_FULL_AREA = 0.002;        // ... in a valley draining this share of the tile (or more); thinner by sqrt(area) below
const GLACIER_MIN_AREA = 0.00006;       // ... and none in a channel draining less than this (about 16 cells)
const GLACIER_SNOUT = [0.1, 0.005];     // the snout height (share of the relief) at Glacier Fill 0 -> 1 (log scale): the ice ends there
const GLACIER_CONVEX = 0.35;            // the ice surface at the rock is this share of the thickness below the centre line
const GLACIER_SMOOTH = 8;               // blur passes over the ice

/** Periodic Perlin (lattice wrapped at `per`), value ~[-1, 1]. */
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0];
const GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
function pnoise(perm, x, y, per, salt) {
  const X = Math.floor(x), Y = Math.floor(y);
  const xf = x - X, yf = y - Y;
  const x0 = (((X % per) + per) % per), y0 = (((Y % per) + per) % per);
  const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = perm[perm[(x0 + salt) & 255] + y0] % 12, b = perm[perm[(x1 + salt) & 255] + y0] % 12;
  const c = perm[perm[(x0 + salt) & 255] + y1] % 12, d = perm[perm[(x1 + salt) & 255] + y1] % 12;
  const va = GX[a] * xf + GY[a] * yf, vb = GX[b] * (xf - 1) + GY[b] * yf;
  const vc = GX[c] * xf + GY[c] * (yf - 1), vd = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  return va + u * (vb - va) + v * (vc - va) + u * v * (va - vb - vc + vd);
}
/** A cell's own random number in [0, 1) (integer hash of the seed's permutation). */
function cellRand(perm, i, j, salt) {
  return perm[(perm[(perm[i & 255] + j) & 255] + ((i >> 8) * 7 + (j >> 8) * 13 + salt)) & 255] / 256;
}

/** Priority flood (Barnes 2014): raises every closed hollow of `h` to its spill level plus a small random rise, from the
 *  plains outward, so every cell has a way down to a plain. In place. */
function floodFill(h, outlet, n, perm, rise) {
  const N = n * n, heap = new Int32Array(N), seen = new Uint8Array(N);
  let size = 0;
  const push = (i) => {
    let k = size++;
    while (k > 0) { const p = (k - 1) >> 1; if (h[heap[p]] <= h[i]) break; heap[k] = heap[p]; k = p; }
    heap[k] = i;
  };
  const pop = () => {
    const top = heap[0], last = heap[--size];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= size) break;
      if (c + 1 < size && h[heap[c + 1]] < h[heap[c]]) c++;
      if (h[heap[c]] >= h[last]) break;
      heap[k] = heap[c]; k = c;
    }
    heap[k] = last;
    return top;
  };
  for (let i = 0; i < N; i++) if (outlet[i]) { seen[i] = 1; push(i); }
  while (size > 0) {
    const i = pop(), x = i % n, y = (i - x) / n, hi = h[i];
    for (let dy = -1; dy <= 1; dy++) {
      const yy = (y + dy + n) % n;
      for (let dxx = -1; dxx <= 1; dxx++) {
        if (!dxx && !dy) continue;
        const xx = (x + dxx + n) % n, j = yy * n + xx;
        if (seen[j]) continue;
        seen[j] = 1;
        const lo = hi + rise * (0.2 + cellRand(perm, xx, yy, 11));
        if (h[j] < lo) h[j] = lo;
        push(j);
      }
    }
  }
}

/** Stage 1, the drainage network (reads the seed, Channel Detail, Valley Floor): { n, h (raw heights), rec (each cell's
 *  downhill neighbour), order (downstream first), A (drainage area, tile = 1), outlet (plains), Ac }. */
function solveNetwork(perm, detail, floor) {
  // the channel-head area (tile units): sqrt = 8 finest cells (detail 0) .. 0.75 cell (detail 1), log scale
  const fine = GRID_LEVELS[GRID_LEVELS.length - 1][0];
  const acLen = (8 * Math.pow(0.75 / 8, detail)) / fine;
  const Ac = acLen * acLen;
  // plains: the share of the base noise below `thr`
  const thr = -0.75 + floor * 0.8;
  // the two smooth fields, once on a FIELD_N grid: L = the land's first shape (its low parts are the plains), Uf = the
  // uplift (some massifs higher)
  const Lf = new Float32Array(FIELD_N * FIELD_N), Uf = new Float32Array(FIELD_N * FIELD_N);
  for (let y = 0; y < FIELD_N; y++) {
    for (let x = 0; x < FIELD_N; x++) {
      const fx = x / FIELD_N * TILE_PERIODS, fy = y / FIELD_N * TILE_PERIODS;
      Lf[y * FIELD_N + x] = pnoise(perm, fx, fy, TILE_PERIODS, 0) + 0.45 * pnoise(perm, fx * 2, fy * 2, TILE_PERIODS * 2, 37)
        + 0.2 * pnoise(perm, fx * 4, fy * 4, TILE_PERIODS * 4, 71);
      Uf[y * FIELD_N + x] = 1 + 0.45 * pnoise(perm, fx + 0.5, fy + 0.5, TILE_PERIODS, 113);
    }
  }
  let h = null, n = 0, rec = null, order = null, A = null, outlet = null;
  for (let lv = 0; lv < GRID_LEVELS.length; lv++) {
    const [nn, iters, dt] = GRID_LEVELS[lv];
    const N = nn * nn, dx = 1 / nn;
    // ── fields at this level (read from the FIELD_N grids) ──
    const U = new Float32Array(N);
    outlet = new Uint8Array(N);
    const base = new Float32Array(N);
    let lowest = 0, lowV = Infinity;
    const fs = FIELD_N / nn;
    for (let y = 0; y < nn; y++) {
      const fy = y * fs, y0 = Math.floor(fy), ty = fy - y0, ra = (y0 % FIELD_N) * FIELD_N, rb = ((y0 + 1) % FIELD_N) * FIELD_N;
      for (let x = 0; x < nn; x++) {
        const fx = x * fs, x0 = Math.floor(fx), tx = fx - x0, ca = x0 % FIELD_N, cb = (x0 + 1) % FIELD_N;
        const i = y * nn + x;
        const L = (Lf[ra + ca] * (1 - tx) + Lf[ra + cb] * tx) * (1 - ty) + (Lf[rb + ca] * (1 - tx) + Lf[rb + cb] * tx) * ty;
        base[i] = L;
        if (L < lowV) { lowV = L; lowest = i; }
        if (L < thr) outlet[i] = 1;
        // + a per-cell grain of rock hardness
        U[i] = ((Uf[ra + ca] * (1 - tx) + Uf[ra + cb] * tx) * (1 - ty) + (Uf[rb + ca] * (1 - tx) + Uf[rb + cb] * tx) * ty)
          * (0.92 + 0.16 * cellRand(perm, x, y, 5 + lv));
      }
    }
    outlet[lowest] = 1;
    // ── heights: the base noise as the first relief, or the coarser level upsampled ──
    const hn = new Float32Array(N);
    if (!h) {
      for (let i = 0; i < N; i++) hn[i] = outlet[i] ? 0 : (base[i] - thr) * 0.6 + 0.02 * cellRand(perm, i % nn, (i / nn) | 0, 3);
      floodFill(hn, outlet, nn, perm, FLOOD_RISE / nn);
    } else {
      for (let y = 0; y < nn; y++) {
        const yc = (y - 0.5) * 0.5, y0f = Math.floor(yc), ty = yc - y0f;
        const ya = ((y0f % n) + n) % n, yb = (ya + 1) % n;
        for (let x = 0; x < nn; x++) {
          const xc = (x - 0.5) * 0.5, x0f = Math.floor(xc), tx = xc - x0f;
          const xa = ((x0f % n) + n) % n, xb = (xa + 1) % n;
          const v = (h[ya * n + xa] * (1 - tx) + h[ya * n + xb] * tx) * (1 - ty) + (h[yb * n + xa] * (1 - tx) + h[yb * n + xb] * tx) * ty;
          const i = y * nn + x;
          hn[i] = outlet[i] ? 0 : v;
        }
      }
      // the upsampled valleys have hollows along them (a bilinear V is beaded): without this every hollow is the end of a
      // river, and the land breaks into hundreds of closed basins whose area count restarts (blobs with crisp outlines)
      floodFill(hn, outlet, nn, perm, FLOOD_RISE / nn);
    }
    h = hn; n = nn;
    rec = new Int32Array(N); order = new Int32Array(N); A = new Float32Array(N);
    // the cells' own positions are jittered (CELL_JITTER of a cell): the 8 neighbour distances differ from cell to cell,
    // so the flow is not locked to the grid's 8 directions. invd = 1 / distance, 8 per cell (l r u d, ul ur dl dr)
    const jx = new Float32Array(N), jy = new Float32Array(N), invd = new Float32Array(N * 8), rinv = new Float32Array(N);
    for (let y = 0; y < nn; y++) for (let x = 0; x < nn; x++) {
      jx[y * nn + x] = (cellRand(perm, x, y, 23 + lv) - 0.5) * 2 * CELL_JITTER; jy[y * nn + x] = (cellRand(perm, x, y, 41 + lv) - 0.5) * 2 * CELL_JITTER;
    }
    for (let y = 0; y < nn; y++) {
      for (let x = 0; x < nn; x++) {
        const i = y * nn + x, ax = jx[i], ay = jy[i];
        for (let k = 0; k < 8; k++) {
          const ox = NBX[k], oy = NBY[k];
          let xx = x + ox, yy = y + oy;
          if (xx < 0) xx = nn - 1; else if (xx === nn) xx = 0;
          if (yy < 0) yy = nn - 1; else if (yy === nn) yy = 0;
          const j = yy * nn + xx, ddx = ox + jx[j] - ax, ddy = oy + jy[j] - ay;
          invd[i * 8 + k] = 1 / (Math.sqrt(ddx * ddx + ddy * ddy) * dx);
        }
      }
    }
    const nd = new Int32Array(N + 1), dons = new Int32Array(N), fillPos = new Int32Array(N);
    const lowN = new Float32Array(N);
    const cellA = dx * dx;
    for (let it = 0; it < iters; it++) {
      // 1. receivers (steepest descent, 8 neighbours, wrapped; the distances are the jittered cells' own)
      nd.fill(0);
      for (let y = 0; y < n; y++) {
        const yu = (y === 0 ? n - 1 : y - 1) * n, yd = (y === n - 1 ? 0 : y + 1) * n, yr = y * n;
        for (let x = 0; x < n; x++) {
          const i = yr + x;
          if (outlet[i]) { rec[i] = i; continue; }
          const xl = x === 0 ? n - 1 : x - 1, xr = x === n - 1 ? 0 : x + 1;
          const hi = h[i], i8 = i * 8;
          let best = 0, r = i, bk = 0, lo = Infinity, s, hj;
          hj = h[yr + xl]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8];     if (s > best) { best = s; r = yr + xl; bk = 0; }
          hj = h[yr + xr]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 1]; if (s > best) { best = s; r = yr + xr; bk = 1; }
          hj = h[yu + x];  if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 2]; if (s > best) { best = s; r = yu + x;  bk = 2; }
          hj = h[yd + x];  if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 3]; if (s > best) { best = s; r = yd + x;  bk = 3; }
          hj = h[yu + xl]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 4]; if (s > best) { best = s; r = yu + xl; bk = 4; }
          hj = h[yu + xr]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 5]; if (s > best) { best = s; r = yu + xr; bk = 5; }
          hj = h[yd + xl]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 6]; if (s > best) { best = s; r = yd + xl; bk = 6; }
          hj = h[yd + xr]; if (hj < lo) lo = hj; s = (hi - hj) * invd[i8 + 7]; if (s > best) { best = s; r = yd + xr; bk = 7; }
          rec[i] = r; rinv[i] = invd[i8 + bk]; lowN[i] = lo;
          if (r !== i) nd[r + 1]++;
        }
      }
      // 2. upstream order: roots (plains, pits) first, then their donors, breadth first
      for (let i = 0; i < N; i++) nd[i + 1] += nd[i];
      fillPos.set(nd.subarray(0, N));
      let top = 0;
      for (let i = 0; i < N; i++) { const r = rec[i]; if (r === i) order[top++] = i; else dons[fillPos[r]++] = i; }
      for (let k = 0; k < top; k++) { const i = order[k]; for (let q = nd[i], e = nd[i + 1]; q < e; q++) order[top++] = dons[q]; }
      // 3. drainage area
      A.fill(cellA);
      for (let k = N - 1; k >= 0; k--) { const i = order[k], r = rec[i]; if (r !== i) A[r] += A[i]; }
      // 4. implicit stream power, downstream first
      for (let k = 0; k < N; k++) {
        const i = order[k], r = rec[i];
        if (r === i) {
          if (outlet[i]) h[i] = 0;
          else h[i] = lowN[i] + 1e-4;          // a pit (only the upsampling leaves any): lifted just over its rim
          continue;
        }
        const a = A[i] > Ac ? A[i] : Ac;
        const c = AREA_POW(a) * dt * rinv[i];
        h[i] = (h[i] + U[i] * dt + c * h[r]) / (1 + c);
      }
    }
  }
  return { n, h, rec, order, A, outlet, Ac };
}

/** Stage 2, the finished grid (Channel Depth, Glacier Fill, Crest Sharpness on a solved network): { n, h } with
 *  h 0 = plains .. 1 = the highest peak. */
function finish(net, depth, fill, sharp) {
  const { n, rec, order, A, outlet, Ac } = net;
  const N = n * n, h = Float32Array.from(net.h), tmp = new Float32Array(N);
  let hmax = 0;
  for (let i = 0; i < N; i++) if (h[i] > hmax) hmax = h[i];
  // ── channel carve: every channel is cut deeper the more land drains through it (log of the area), and the cut widens
  //    into a V with its depth -- so the network reads at every scale: rills, gullies, tributaries, the main valley ──
  if (depth > 0) {
    let amax = 0;
    for (let i = 0; i < N; i++) if (A[i] > amax && !outlet[i]) amax = A[i];
    const a0 = Math.max(Ac, 1 / N) * 2, span = Math.log(Math.min(amax, CARVE_FULL_AREA) / a0);
    const C = new Float32Array(N), cmax = hmax * CARVE_MAX * depth, fall = cmax / (CARVE_SPREAD + 1);
    if (span > 0) for (let i = 0; i < N; i++) if (!outlet[i] && A[i] > a0) C[i] = cmax * Math.min(1, Math.log(A[i] / a0) / span);
    for (let p = 0; p < CARVE_SPREAD; p++) {
      for (let y = 0; y < n; y++) {
        const yu = (y === 0 ? n - 1 : y - 1) * n, yd = (y === n - 1 ? 0 : y + 1) * n, yr = y * n;
        for (let x = 0; x < n; x++) {
          const xl = x === 0 ? n - 1 : x - 1, xr = x === n - 1 ? 0 : x + 1;
          let m = Math.max(C[yr + xl], C[yr + xr], C[yu + x], C[yd + x]) - fall;
          const md = Math.max(C[yu + xl], C[yu + xr], C[yd + xl], C[yd + xr]) - fall * Math.SQRT2;
          if (md > m) m = md;
          const c = C[yr + x];
          tmp[yr + x] = m > c ? m : c;
        }
      }
      C.set(tmp);
    }
    // the cut fades out on the plains' shore (no trench below the valley floor)
    for (let i = 0; i < N; i++) if (!outlet[i]) { const v = h[i] - C[i], lo = h[i] * 0.15; h[i] = v > lo ? v : lo; }
  }
  // ── glacier fill: ice lies in the channels above the snout height, thicker the more land drains through them (the
  //    trunk valleys carry the big tongues, side valleys feed in as smaller ones, the valley heads hold small bowls).
  //    The ice level runs flat up every side valley from its channel; across the valley the surface is convex (highest
  //    on the centre line, GLACIER_CONVEX of the thickness lower at the rock); thinning to nothing at the snout ──
  const filled = new Uint8Array(N);
  if (fill > 0) {
    const level = new Float32Array(N), thick = new Float32Array(N);
    const tmax = hmax * GLACIER_THICK * (0.4 + 0.6 * fill);
    const snoutHi = hmax * GLACIER_SNOUT[0] * Math.pow(GLACIER_SNOUT[1] / GLACIER_SNOUT[0], fill), snoutLo = snoutHi * 0.45;
    for (let q = 0; q < N; q++) {
      const i = order[q], r = rec[i];
      let own = 0;
      if (!outlet[i] && A[i] >= GLACIER_MIN_AREA && h[i] > snoutLo) {
        const e = h[i] >= snoutHi ? 1 : (h[i] - snoutLo) / (snoutHi - snoutLo);
        own = tmax * Math.sqrt(Math.min(1, A[i] / GLACIER_FULL_AREA)) * e * e * (3 - 2 * e);
      }
      let lv = h[i] + own, th = own;
      if (r !== i && level[r] > lv) { lv = level[r]; th = thick[r]; }
      level[i] = lv; thick[i] = th;
      const d = lv - h[i];
      if (th > 0 && d > 0) {
        const m = d < th ? 1 - d / th : 0;
        const surf = lv - GLACIER_CONVEX * th * m * m;
        if (surf > h[i]) { h[i] = surf; filled[i] = 1; }
      }
    }
  }
  // ── smoothing: the glacier surface (always), then the whole grid by (1 - sharpness) ──
  const blur = (mask, amt) => {
    for (let y = 0; y < n; y++) {
      const yu = (y === 0 ? n - 1 : y - 1) * n, yd = (y === n - 1 ? 0 : y + 1) * n, yr = y * n;
      for (let x = 0; x < n; x++) {
        const i = yr + x;
        if (mask && !mask[i]) { tmp[i] = h[i]; continue; }
        const xl = x === 0 ? n - 1 : x - 1, xr = x === n - 1 ? 0 : x + 1;
        const b = (4 * h[i] + 2 * (h[yr + xl] + h[yr + xr] + h[yu + x] + h[yd + x]) + h[yu + xl] + h[yu + xr] + h[yd + xl] + h[yd + xr]) / 16;
        tmp[i] = h[i] + (b - h[i]) * amt;
      }
    }
    h.set(tmp);
  };
  if (fill > 0) for (let p = 0; p < GLACIER_SMOOTH; p++) blur(filled, 1);
  const soft = (1 - sharp) * 4;
  for (let p = 0; p < soft; p++) blur(null, Math.min(1, soft - p));
  hmax = 0;
  for (let i = 0; i < N; i++) if (h[i] > hmax) hmax = h[i];
  const inv = hmax > 0 ? 1 / hmax : 1;
  for (let i = 0; i < N; i++) h[i] *= inv;
  return { n, h };
}

/** The finished grid's low-pass (the big shape: massifs and main valleys), for the Mirror Detail split: 3 box blurs of
 *  radius LOW_RADIUS cells (about a Gaussian). Made on first use, kept on the grid object. */
function lowOf(g) {
  if (g.low) return g.low;
  const n = g.n, a = Float32Array.from(g.h), b = new Float32Array(n * n), w = 2 * LOW_RADIUS + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < n; y++) {                           // rows: a -> b
      let sum = 0;
      for (let k = -LOW_RADIUS; k <= LOW_RADIUS; k++) sum += a[y * n + ((k + n) % n)];
      for (let x = 0; x < n; x++) {
        b[y * n + x] = sum / w;
        sum += a[y * n + ((x + LOW_RADIUS + 1) % n)] - a[y * n + ((x - LOW_RADIUS + n) % n)];
      }
    }
    for (let x = 0; x < n; x++) {                           // columns: b -> a
      let sum = 0;
      for (let k = -LOW_RADIUS; k <= LOW_RADIUS; k++) sum += b[((k + n) % n) * n + x];
      for (let y = 0; y < n; y++) {
        a[y * n + x] = sum / w;
        sum += b[((y + LOW_RADIUS + 1) % n) * n + x] - b[((y - LOW_RADIUS + n) % n) * n + x];
      }
    }
  }
  g.low = a;
  return a;
}

// Biquadratic B-spline read of a grid at (gx, gy) cells (smooth across cell borders at any zoom); _dx / _dy = its slope
// per cell (filled when `grad`).
let _dx = 0, _dy = 0;
function readGrid(h, n, gx, gy, grad) {
  const xc = Math.floor(gx + 0.5), yc = Math.floor(gy + 0.5);
  const tx = gx - xc, ty = gy - yc;                          // [-0.5, 0.5)
  const wx0 = 0.5 * (0.5 - tx) * (0.5 - tx), wx2 = 0.5 * (0.5 + tx) * (0.5 + tx), wx1 = 1 - wx0 - wx2;
  const wy0 = 0.5 * (0.5 - ty) * (0.5 - ty), wy2 = 0.5 * (0.5 + ty) * (0.5 + ty), wy1 = 1 - wy0 - wy2;
  const x1 = ((xc % n) + n) % n, y1 = ((yc % n) + n) % n;
  const x0 = x1 === 0 ? n - 1 : x1 - 1, x2 = x1 + 1 === n ? 0 : x1 + 1;
  const r0 = (y1 === 0 ? n - 1 : y1 - 1) * n, r1 = y1 * n, r2 = (y1 + 1 === n ? 0 : y1 + 1) * n;
  const a0 = h[r0 + x0], a1 = h[r0 + x1], a2 = h[r0 + x2], b0 = h[r1 + x0], b1 = h[r1 + x1], b2 = h[r1 + x2];
  const c0 = h[r2 + x0], c1 = h[r2 + x1], c2 = h[r2 + x2];
  const ra = a0 * wx0 + a1 * wx1 + a2 * wx2, rb = b0 * wx0 + b1 * wx1 + b2 * wx2, rc = c0 * wx0 + c1 * wx1 + c2 * wx2;
  if (grad) {
    const ex0 = tx - 0.5, ex2 = tx + 0.5, ex1 = -2 * tx, ey0 = ty - 0.5, ey2 = ty + 0.5, ey1 = -2 * ty;
    _dx = (a0 * ex0 + a1 * ex1 + a2 * ex2) * wy0 + (b0 * ex0 + b1 * ex1 + b2 * ex2) * wy1 + (c0 * ex0 + c1 * ex1 + c2 * ex2) * wy2;
    _dy = ra * ey0 + rb * ey1 + rc * ey2;
  }
  return ra * wy0 + rb * wy1 + rc * wy2;
}

/** Rills under the grid cell (only when the board is zoomed in past the grid's own detail): one octave of stripes that run
 *  DOWN the local slope (dx, dy per cell), `freq` stripes per cell, blended over a 3 x 3 neighbourhood of jittered cell
 *  points so the direction can turn smoothly. Returns ~[-1, 1]. */
function rills(perm, gx, gy, freq, dx, dy, salt) {
  const sl = Math.sqrt(dx * dx + dy * dy);
  if (sl < 1e-9) return 0;
  const cx = -dy / sl, cy = dx / sl;                        // along the contour: the stripes repeat that way
  const qx = gx * freq, qy = gy * freq;
  const ix = Math.floor(qx), iy = Math.floor(qy), fx = qx - ix, fy = qy - iy;
  let v = 0, wt = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const hh = perm[(perm[(ix + i) & 255] + ((iy + j) & 255) + salt) & 255];
      const ppx = fx - i - perm[hh] / 256, ppy = fy - j - perm[hh + 1] / 256;
      const d2 = ppx * ppx + ppy * ppy;
      if (d2 >= 2.25) continue;
      const w0 = 1 - d2 / 2.25, w = w0 * w0;
      v += Math.cos(6.283185307179586 * (ppx * cx + ppy * cy)) * w; wt += w;
    }
  }
  return wt > 0 ? v / wt : 0;
}

// ── the caches: stage 1 on the seed's permutation (by content) + Channel Detail + Valley Floor, stage 2 on that + the
//    three finishing settings. `_last*` = the previous call's answer (the per-sample fast path) ──
const _nets = [], _grids = [];
let _lastPerm = null, _lastPermKey = '';
let _last = null, _lastKeyPerm = null, _lD = NaN, _lF = NaN, _lG = NaN, _lS = NaN, _lC = NaN;
const cached = (list, key, make) => {
  let e = list.find((c) => c.key === key);
  if (!e) { e = { key, v: make() }; list.unshift(e); if (list.length > CACHE_MAX) list.pop(); }
  return e.v;
};
function solved(perm, detail, floor, depth, fill, sharp) {
  if (_last && perm === _lastKeyPerm && detail === _lD && floor === _lF && fill === _lG && sharp === _lS && depth === _lC) return _last;
  if (perm !== _lastPerm) {
    let k = 0;
    for (let i = 0; i < 256; i++) k = (Math.imul(k, 31) + perm[i]) | 0;
    _lastPerm = perm; _lastPermKey = String(k);
  }
  const nk = `${_lastPermKey}|${detail}|${floor}`;
  _last = cached(_grids, `${nk}|${depth}|${fill}|${sharp}`, () => finish(cached(_nets, nk, () => solveNetwork(perm, detail, floor)), depth, fill, sharp));
  _lastKeyPerm = perm; _lD = detail; _lF = floor; _lG = fill; _lS = sharp; _lC = depth;
  return _last;
}
/** Dev / test hook: drop the cached solves (timing runs). */
export function _clearSolveCache() { _nets.length = 0; _grids.length = 0; _last = null; _lastPerm = null; }

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const perm = noiseFine._perm;
  const t = params.tweaks ?? {};
  const spacing = t.ridgeSpacing  ?? 1.0;
  const detail  = t.channelDetail ?? 0.5;
  const sharp   = t.sharpness     ?? 1;
  const floor   = t.valleyFloor   ?? 0.3;
  const fill    = t.glacierFill   ?? 0;
  const depth   = t.valleyDepth   ?? 0.7;
  const stretch = t.stretch       ?? 0;
  const dirDeg  = t.direction     ?? 30;
  const mirror  = t.mirrorDetail  ?? 1;
  const g = solved(perm, detail, floor, depth, fill, sharp);
  const n = g.n, h = g.h;

  // board -> tile cells: Scale / Ridge Spacing, a gentle warp, then the rotation and the stretch along the range direction
  const F = scale * 1.2 / spacing;
  const wa = 0.12 * warpIntensity;
  const th = dirDeg * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), k = n / TILE_PERIODS, ks = k / (1 + stretch * 1.2);
  const wx = noiseWarp.noise2(su * 2.3 + 5.2, sv * 2.3 + 1.3) * wa;
  const wy = noiseWarp.noise2(su * 2.3 + 9.7, sv * 2.3 + 4.1) * wa;
  const px = (su + wx) * F * aspect, py = (sv + wy) * F;
  const gx = (px * cs + py * sn) * ks, gy = (-px * sn + py * cs) * k;

  // how many grid cells the board's height spans: under RILL_CELLS the board is zoomed in past the grid's own detail
  const cells = F * k / (params.mapZoom || 1);
  const rillW = cells >= RILL_CELLS ? 0 : Math.min(1, (RILL_CELLS - cells) / (RILL_CELLS * 0.4));
  let v = readGrid(h, n, gx, gy, rillW > 0);

  // MIRROR DETAIL (a Symmetry board, Mirror Detail < 1): the big shape (the grid's low-pass) stays mirrored; the fine
  // relief (grid - low-pass) is read at the UNFOLDED position, so the two halves differ in their ridges and channels
  const sym = params.symmetry;
  if (mirror < 1 && (sym === 'x' || sym === 'y' || sym === 'radial')) {
    const zoom = params.mapZoom || 1;
    const zu = 0.5 + (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom, zv = 0.5 + (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom;
    const uu = sym === 'y' ? zu : (zu - 0.5 - (params.symOffsetX || 0)) * 2, vv = sym === 'x' ? zv : (zv - 0.5 - (params.symOffsetY || 0)) * 2;
    if (uu !== su || vv !== sv) {
      const ux = noiseWarp.noise2(uu * 2.3 + 5.2, vv * 2.3 + 1.3) * wa, uy = noiseWarp.noise2(uu * 2.3 + 9.7, vv * 2.3 + 4.1) * wa;
      const qx = (uu + ux) * F * aspect, qy = (vv + uy) * F;
      const hx = (qx * cs + qy * sn) * ks, hy = (-qx * sn + qy * cs) * k;
      const low = lowOf(g);
      const fineHere = v - readGrid(low, n, gx, gy, false), bigHere = v - fineHere;
      const there = readGrid(h, n, hx, hy, false), fineThere = there - readGrid(low, n, hx, hy, false);
      // a plain on either side keeps its own mirrored relief (the other side's detail has nothing to stand on there)
      const land = Math.min(1, v / MIRROR_SHORE) * Math.min(1, there / MIRROR_SHORE), m = 1 - (1 - mirror) * land;
      v = bigHere + fineHere * m + fineThere * (1 - m);
    }
  }
  if (rillW > 0) {
    // two octaves, RILL_WAVE cells and half that; depth = RILL_DEPTH x the slope's rise over one stripe
    const sl = Math.sqrt(_dx * _dx + _dy * _dy), dx = _dx, dy = _dy;
    const w2 = cells >= RILL_CELLS * 0.5 ? 0 : Math.min(1, (RILL_CELLS * 0.5 - cells) / (RILL_CELLS * 0.2));
    let r = rills(perm, gx, gy, 1 / RILL_WAVE, dx, dy, 19) * RILL_WAVE;
    if (w2 > 0) r += rills(perm, gx, gy, 2 / RILL_WAVE, dx, dy, 53) * RILL_WAVE * 0.5 * w2;
    // (deeper in some places than others: a slow noise, so the slopes are not evenly combed)
    v += r * sl * RILL_DEPTH * rillW * (0.6 + 0.8 * Math.abs(noiseFine.noise2(gx * 0.11 + 3.3, gy * 0.11 + 8.1)));
  }
  return v;
};

/** Dev hook (diagnostics, timing): the two solve stages. */
export const _dev = { solveNetwork, finish };
