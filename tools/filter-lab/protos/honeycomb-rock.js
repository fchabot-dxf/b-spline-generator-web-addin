/**
 * Honeycomb Rock (Filter Lab prototype, 2026-12-26, round 3) -- tafoni / honeycomb weathering: cells packed edge to
 * edge, ONE thin wall between neighbours (a continuous net), sizes from big cavities to tiny cells, three levels (big
 * hollows that hold the cells, the cells, small pits nested in the cells), and a net that runs out into smooth,
 * softly sculpted rock with bedding swirls. Fred: "Yes go, Honeycomb Rock"; round 3: "thinner honeycomb edge", "a 3rd
 * [level]: 2 or 3 bigger combs that comprise smaller levels", "walls of tafoni aren't vertical". Three looks from the
 * same sliders (LOOKS below): tafoni (sandstone), spongy (bone / foam: round holes in thick porous struts), lava
 * (vesicular: broad rough ridges, pits in pits and on the ridges).
 *
 * How it is built:
 *   1. CELLS (bake(), once per board + settings, kept): candidate circles are thrown tile by tile (a tile's
 *      candidates depend only on the tile's number and the seed), each with a radius (Size Variation: a slow size
 *      field, a few big and many small on top). They are taken biggest first; one is kept when it overlaps no kept
 *      circle by more than OVERLAP of the smaller radius. So big cells are placed first and small ones fill the gaps.
 *   2. WALLS (per sample): every cell reaches GROW beyond its circle, so the gaps between circles close and the wall
 *      between two cells is their BISECTOR (where both are equally far in): one shared wall, cells polygonal where
 *      they press together. s = the distance in from the cell's outline, the walls counted (a 4-norm of the
 *      neighbours' shares: rounded corners; towards a 2-norm = round holes with Ridge Softness above 0.5). The wall
 *      keeps a flat crest, never under 2 samples of a 20 / inch mesh (0.1 in; Ridge Width 0 = that, and every step of the slider adds to it).
 *   3. PROFILE: not a vertical wall and not a flat floor: steep just under the crest, then curving all the way to the
 *      cell's middle (a wall curve along s times a round bowl about the cell's centre). Depth ~ the cell's radius:
 *      small cells have the same profile, shallower, so the slope is about the same for every size.
 *   4. BIG HOLLOWS (bake; level 1): a few big round alcoves. The surface is let down inside one (a smooth bowl), its
 *      rim is a wall thicker and taller than the cells' walls, and that rim is a wall to the cells too: the net runs
 *      right up to it on both sides and lines the hollow.
 *   5. NESTED PITS (bake; level 3): small cells (the same wall rule, a second set) on the floors of some of the big
 *      cells and on the lands wide enough for them.
 *   6. The SMOOTH ZONE is the app's own: TERRAIN TEXTURE's Detail Coverage. The filter reads params.detailDensity and
 *      the app's own mask formula (core/terrain.js), at each cell's CENTRE: a cell outside the covered zone is not
 *      made, cells near its edge are bigger and shallower, their walls stand a little proud and some run on as FINS
 *      along the line between two cells (Ridge Fins). A cell is whole or absent, never cut by the zone's edge. Empty
 *      Zone Detail (the app's own rule: the empty zone goes towards 0.5) then scales what is left in the smooth zone:
 *      the bedding. Detail Coverage 1 = cells everywhere.
 *   7. BEDDING: the rock surface is softly sculpted (broad swells) with faint contour lines of the same swirling
 *      field; cells are cut into it. Pore Grain: small dimples, mostly on the crests and struts.
 *   Symmetry: the LAYOUT mirrors (the covered zone, the size field, the bedding: folded coordinates) but the CELLS and
 *   the hollows are placed on the unfolded board (noiseRefs.rawU / rawV, the same pan + zoom as core/terrain.js
 *   foldUV), so none is cut in two by the mirror line.
 *   The rock surface is the value 0.5 (the app's neutral: an empty zone goes to 0.5); hollow + cell + nested pit go
 *   down to about 0.02.
 *   The drawing is fixed on the plane (a board shows a window of it, whatever its size, pan or zoom); only the two
 *   sizes in inches (the narrowest wall, the smallest cell) follow the board.
 *
 * Graduating it: no import to change (it uses none).
 */
export const id = 'honeycombRock';
export const label = 'Honeycomb Rock';
export const cMultiplier = 2.0;
// MEASURED in the lab (2026-12-26, round 3): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, Detail Coverage 1 and
// 0.6, the 0.5 / 99.5 percentiles
export const nominalRange = [0.12, 0.66];

// The shared TERRAIN TEXTURE values this filter is designed for (core/noise/index.js FILTER_SHARED_KEYS). The surface
// sits at 0.5, so the cells use half the range: Texture Strength 2 gives them the full depth. Detail Coverage 0.6 shows
// the tafoni fade; Empty Zone Detail 1 keeps the smooth zone's bedding at full strength.
export const shared = { textureStrength: 2, detailDensity: 0.6, detailStrength: 1 };

export const tweaks = [
  { key: 'pitSize',       label: 'Pit Size',       default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Average size of the cells' },
  { key: 'sizeVariation', label: 'Size Variation', default: 0.75, min: 0.0, max: 1.0, step: 0.05, desc: 'Mix of big cavities and small cells (0 = all about the same size)' },
  { key: 'pitDepth',      label: 'Pit Depth',      default: 0.9,  min: 0.2, max: 1.0, step: 0.05, desc: 'How deep the hollows, cells and pits are cut' },
  { key: 'ridgeWidth',    label: 'Ridge Width',    default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'Width of the walls between cells: 0 = as thin as the board can carve (0.1 in); high = round holes in thick struts' },
  { key: 'ridgeSoftness', label: 'Ridge Softness', default: 0.25, min: 0.0, max: 1.0, step: 0.05, desc: 'Crest of the walls: 0 = a crisp rim, steep under it; 1 = soft crests and round holes' },
  { key: 'bigHollows',    label: 'Big Hollows',    default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Big alcoves (1 to 2 in across on a small board) with their own rim wall, lined with the cells: how many (0 = none)' },
  { key: 'nestedPits',    label: 'Nested Pits',    default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: 'Small pits inside the big cells and on the wide ridges' },
  { key: 'poreGrain',     label: 'Pore Grain',     default: 0.4,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine pores, mostly on the crests and struts' },
  { key: 'beddingLines',  label: 'Bedding Lines',  default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Soft swells and bedding swirls of the rock surface (clearest in the smooth zone)' },
  { key: 'ridgeFins',     label: 'Ridge Fins',     default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Where the cells run out into smooth rock: how proud the last walls stand, and how far some of them run on as fins (needs Detail Coverage below 1)' },
];

/** The three looks, as tweak sets: a preset row in the app (Fred 2026-12-26: presets as declared data). */
export const LOOKS = Object.freeze({
  tafoni: Object.freeze({ pitSize: 1.0, sizeVariation: 0.75, pitDepth: 0.9, ridgeWidth: 0.0, ridgeSoftness: 0.25, bigHollows: 0.7, nestedPits: 0.35, poreGrain: 0.4 }),
  spongy: Object.freeze({ pitSize: 0.75, sizeVariation: 0.5, pitDepth: 1.0, ridgeWidth: 0.35, ridgeSoftness: 0.85, bigHollows: 0.0, nestedPits: 0.6, poreGrain: 0.8 }),
  lava:   Object.freeze({ pitSize: 1.0, sizeVariation: 1.0, pitDepth: 1.0, ridgeWidth: 0.2, ridgeSoftness: 0.5, bigHollows: 0.0, nestedPits: 1.0, poreGrain: 1.0 }),
});

// ── constants (WORLD units: the board's height = 1 at Map Zoom 1, x = zu * aspect) ──────────────────────────────
const R_MEAN = 0.16;       // mean cell radius at Pit Size 1, times 1 / Fine Scale (0.043 at 3.7)
const TILE = 4;            // candidate tile, in mean radii
const CAND = 60;           // candidates per tile
const R_LO = 0.6, R_SPAN = 0.95, R_SKEW = 1.5; // a cell's size class at Size Variation 1: R_LO .. R_LO + R_SPAN (skewed small)
const R_CAP = 2.0;         // no cell radius above this many mean radii
const FIELD_F = 2.0, FIELD_A = 1.5; // the slow size field: frequency (per world unit), strength (log, at Variation 1)
const OVERLAP = 0.1;       // two kept circles overlap by at most this share of the smaller radius (each side)
const SAT = 0.6;            // ... and a neighbour's wall is felt this many mean radii further in than the wall can be
const GROW = 0.7;          // every cell reaches this many mean radii beyond its circle: the gaps close, the walls are the bisectors
const PAD = 6;             // candidates are thrown this many mean radii round the board (so the drawing does not depend on the board's edge)
const MIN_RIDGE_IN = 0.1;  // the flat crest is never narrower than this (2 samples of a 20 / inch mesh)
const MIN_PIT_IN = 0.16;   // no cell radius under this (inches)
const MIN_SUB_IN = 0.075;  // no nested pit radius under this (inches)
const RIDGE_W = 0.8;       // Ridge Width 1: a cell's wall takes this share of its radius more than the narrowest wall (each cell its own side)
const DEPTH = 0.32;        // Pit Depth 1: a full-size cell's lowest point is this far under the surface around it
const SUB_DEPTH = 0.06;    // ... and a nested pit this much deeper
const WALL_PART = 0.45;    // the wall curve takes a cell down this share of its depth; the round bowl about its centre does the rest
const HOL_DEPTH = 0.13;    // ... and a big hollow lets the surface down by this (the three add up to 0.51)
const HOL_RIM = 0.035;     // a big hollow's rim wall stands this far proud
const HOL_TILE = 10;       // big-hollow tile, in mean radii
const HOL_ROUNDS = 3;      // ... picked in this many rounds
const HOL_CAND = 5;        // ... candidates per tile (Big Hollows = the share of them that is made)
const HOL_LO = 2.1, HOL_SPAN = 1.3; // a big hollow's radius, in mean radii (1 to 2 in across on a 4x6 board at Pit Size 1)
const HOL_GAP = 1.0;       // two hollows keep this many mean radii between their rims
const HOL_BOWL = 0.35;     // a hollow's floor is level from this share of its radius in
const HOL_CELL = 0.65, HOL_CELL_MAX = 0.4; // the cells inside a hollow are this much smaller, and none over this share of its radius
const HOL_WALL = 0.14, HOL_WALL_MIN = 1.35; // half the rim wall, in mean radii (never under HOL_WALL_MIN x half the narrowest cell wall)
const FIN = 0.16;          // Ridge Fins 1: the walls stand this far proud at the zone's edge
const FIN_LEN = 1.6;       // ... and a fin runs on up to this many mean radii
const SUB_CAND = 48;       // nested-pit candidates per tile
const SUB_LO = 0.22, SUB_SPAN = 0.4; // a nested pit's radius, in mean radii
// the covered zone (a = the app's mask value less its threshold; the app's own band is -0.05 .. 0.05)
const A_SITE = -0.03;      // cells exist from here in
const A_DEEP0 = -0.03, A_DEEP1 = 0.2; // ... and deepen from none to full across this
const A_BIG = 0.3, EDGE_BIG = 0.4;   // ... and are up to 1 + EDGE_BIG times bigger at the edge
const A_FIN0 = -0.3, A_FIN1 = -0.1, A_FIN2 = 0.08, A_FIN3 = 0.3; // the fins: rise, hold, fall
const A_HOL0 = 0.12, A_HOL1 = 0.3; // a big hollow needs this much at its centre; full depth from A_HOL1
const BED_F = 0.8, BED_WARP = 0.9, BED_SWELL = 0.2, BED_LINE = 0.03, BED_K = 6; // bedding: field frequency, swirl, swell + line heights, lines per unit of field
const WARP_F = 0.4, WARP_A = 0.22; // the Warp slider: wobble frequency (per mean radius) and reach (mean radii)

const hash = (a, b, c) => {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(c | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
const h01 = (h) => h / 4294967296;
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t));

/** The app's Detail Coverage mask value at folded sample coords (core/terrain.js "Detail Modulation"). */
const maskAt = (nc, msu, msv) => {
  const m = (nc.fbm(msu * 2.5, msv * 2.5, 2) * 1.5 + 1) * 0.5;
  return m < 0 ? 0 : m > 1 ? 1 : m;
};

// evalPits' results (one sample at a time)
let oIdx = -1, oNear = -1, oBest = 0, oS = 0, oRim = 0, oRidge = 0;
const _f = new Float64Array(512);

/** The cell field at world (x, y). A cell's "distance in" is f = its radius + B.grow - the distance to its centre.
 *  oIdx = the cell the point is in (-1: none), oNear = the nearest cell, oBest = the largest f (negative outside every cell), oS = the distance in from that cell's outline -- the walls to its neighbours, and `dW`, the
 *  distance to another wall (a big hollow's rim), counted --, oRim = 1 at a cell's outline falling to 0 a little way
 *  outside, oRidge = outside the cells and within B.finL of one: 1 on the line between two cells (where they are equally
 *  near), falling to 0 beside it (a product over the neighbours, as oRim: no crease where the second nearest changes). */
function evalPits(B, x, y, dW) {
  oIdx = -1; oNear = -1; oBest = -Infinity; oS = 0; oRim = 0; oRidge = 0;
  const gx = Math.floor((x - B.X0) * B.inv), gy = Math.floor((y - B.Y0) * B.inv);
  if (gx < 0 || gy < 0 || gx >= B.W || gy >= B.H) return;
  const o = gy * B.W + gx, a = B.off[o], b = B.off[o + 1];
  if (a === b) return;
  const SX = B.sx, SY = B.sy, SR = B.sr, L = B.list, G = B.grow, WF = B.wf;
  let best = -Infinity, bi = -1, away = 1;
  for (let k = a; k < b; k++) {
    const j = L[k], dx = x - SX[j], dy = y - SY[j], r = SR[j], f = r + G - Math.sqrt(dx * dx + dy * dy);
    _f[k - a] = f;
    if (f > best) { best = f; bi = j; }
    const g = 1 + f / (r * 0.5 < WF ? r * 0.5 : WF);
    if (g > 0) { const e = g >= 1 ? 1 : g * g * (3 - 2 * g); away *= 1 - e * e; } // (a product: a land between several cells stays up, with no crease)
  }
  oBest = best; oNear = bi; oRim = 1 - away;
  if (best <= 0) {
    if (best > -B.finL) {
      let off = 1;
      for (let k = a; k < b; k++) {
        if (L[k] === bi) continue;
        const g = 1 - ((best - _f[k - a]) * 0.5 - B.hwMin) / WF;
        if (g > 0) { const e = g >= 1 ? 1 : g * g * (3 - 2 * g); off *= 1 - e * e; }
      }
      oRidge = 1 - off;
    }
    return;
  }
  oIdx = bi;
  if (dW <= 0) return; // on the other wall
  const ri = SR[bi];
  let pen = 0, pen2 = 0;
  for (let k = a; k < b; k++) {
    const j = L[k];
    if (j === bi) continue;
    // on the wall between i and j, f is at most m (the circles overlap by OVERLAP of the smaller at most, plus the growth):
    // further in than m the cell's own f counts less and less (up to m + SAT: a neighbour is read no further than that)
    const rj = SR[j], m = G + OVERLAP * (rj < ri ? rj : ri), x = best - m, t = ((x > 0 ? m + x / (1 + x * B.isat) : best) + _f[k - a]) * 0.5;
    if (t > 0) { const q = t / best, e = t * q * (2 - q), t2 = e * e; pen2 += t2; pen += t2 * t2; } // (eased in: no crease where a neighbour starts to count; e = best on the wall itself)
  }
  if (dW < best) { const t = best - dW, q = t / best, e = t * q * (2 - q), t2 = e * e; pen2 += t2; pen += t2 * t2; }
  // corners: a 4-norm (crisp, polygonal cells) towards a 2-norm (round holes) with B.round
  const s = best - (pen > 0 ? Math.sqrt(Math.sqrt(pen)) * (1 - B.round) + Math.sqrt(pen2) * B.round : 0);
  oS = s > 0 ? s : 0;
}

// evalHollows' results
let oHolIn = 0, oHolRim = 0, oHolWall = Infinity, oHolR = 0;
/** The big hollows at world (x, y): oHolIn = how far the surface is let down (0..1 of a hollow's depth), oHolRim = the
 *  rim wall's height (0..1), oHolWall = the distance to the nearest rim wall's edge (<= 0 on the wall; Infinity: none near),
 *  oHolR = the radius of the hollow the point is in (0: none). */
function evalHollows(H, x, y) {
  oHolIn = 0; oHolRim = 0; oHolWall = Infinity; oHolR = 0;
  const gx = Math.floor((x - H.X0) * H.inv), gy = Math.floor((y - H.Y0) * H.inv);
  if (gx < 0 || gy < 0 || gx >= H.W || gy >= H.H) return;
  const o = gy * H.W + gx;
  let sum = 0;
  for (let k = H.off[o], e = H.off[o + 1]; k < e; k++) {
    const j = H.list[k], dx = x - H.x[j], dy = y - H.y[j], r = H.r[j], f = r - Math.sqrt(dx * dx + dy * dy), af = f < 0 ? -f : f;
    if (f > 0) { oHolIn += H.d[j] * smooth(f / (HOL_BOWL * r)); oHolR = r; }
    if (af < H.rw) { const u = af / H.rw, v = 1 - u * u; oHolRim += H.d[j] * v * v; }
    sum += Math.exp((H.hwIn - af) * H.k);
  }
  if (sum > 0) oHolWall = -Math.log(sum) / H.k; // (a smooth least distance: no crease half way between two rims)
}

/** A bucket grid (CSR) of circles: every bucket lists the circles whose reach (reachOf(k)) touches it. */
function buckets(X0, Y0, X1, Y1, cell, n, sx, sy, reachOf) {
  const inv = 1 / cell, W = Math.max(1, Math.ceil((X1 - X0) * inv)), H = Math.max(1, Math.ceil((Y1 - Y0) * inv));
  const cnt = new Int32Array(W * H + 1);
  const box = new Int32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const R = reachOf(k);
    const i0 = Math.max(0, Math.floor((sx[k] - R - X0) * inv)), i1 = Math.min(W - 1, Math.floor((sx[k] + R - X0) * inv));
    const j0 = Math.max(0, Math.floor((sy[k] - R - Y0) * inv)), j1 = Math.min(H - 1, Math.floor((sy[k] + R - Y0) * inv));
    box[k * 4] = i0; box[k * 4 + 1] = i1; box[k * 4 + 2] = j0; box[k * 4 + 3] = j1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cnt[j * W + i + 1]++;
  }
  for (let o = 0; o < W * H; o++) cnt[o + 1] += cnt[o];
  const list = new Int32Array(cnt[W * H]), at = cnt.slice(0, W * H);
  for (let k = 0; k < n; k++) for (let j = box[k * 4 + 2]; j <= box[k * 4 + 3]; j++) for (let i = box[k * 4]; i <= box[k * 4 + 1]; i++) list[at[j * W + i]++] = k;
  let most = 0;
  for (let o = 0; o < W * H; o++) most = Math.max(most, cnt[o + 1] - cnt[o]);
  return { inv, W, H, off: cnt, list, most };
}

/** Greedy pick, in the given order: circle k is kept when ok(k, j) holds against every kept circle j near it. */
function pick(order, cx, cy, cr, X0, Y0, X1, Y1, cell, rMax, ok) {
  const inv = 1 / cell, W = Math.max(1, Math.ceil((X1 - X0) * inv)), H = Math.max(1, Math.ceil((Y1 - Y0) * inv));
  const head = new Int32Array(W * H).fill(-1), next = new Int32Array(cx.length).fill(-1), kept = [];
  for (const k of order) {
    const x = cx[k], y = cy[k], R = cr[k] + rMax;
    const i0 = Math.max(0, Math.floor((x - R - X0) * inv)), i1 = Math.min(W - 1, Math.floor((x + R - X0) * inv));
    const j0 = Math.max(0, Math.floor((y - R - Y0) * inv)), j1 = Math.min(H - 1, Math.floor((y + R - Y0) * inv));
    let fits = true;
    for (let j = j0; j <= j1 && fits; j++) for (let i = i0; i <= i1 && fits; i++) {
      for (let q = head[j * W + i]; q >= 0; q = next[q]) if (!ok(k, q)) { fits = false; break; }
    }
    if (!fits) continue;
    const o = Math.min(H - 1, Math.max(0, Math.floor((y - Y0) * inv))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - X0) * inv)));
    next[k] = head[o]; head[o] = k; kept.push(k);
  }
  return kept;
}

function bake(C, nc) {
  const Rm = C.Rm, TS = TILE * Rm, pad = PAD * Rm;
  const X0 = C.X0 - pad, Y0 = C.Y0 - pad, X1 = C.X1 + pad, Y1 = C.Y1 + pad;
  const foldX = (x) => { const zu = x / C.aspect; return C.fx ? Math.abs(zu - C.mx) : zu; };  // physical folded coords (board heights / aspect)
  const foldY = (y) => (C.fy ? Math.abs(y - C.my) : y);
  const aOf = (x, y) => { // the covered zone at a world point: the app's mask value less its threshold
    const zu = x / C.aspect;
    const msu = C.fx && C.respect ? Math.abs(zu - C.mx) * 2 : zu, msv = C.fy && C.respect ? Math.abs(y - C.my) * 2 : y;
    return maskAt(nc, msu, msv) - C.th;
  };
  // ── 0. big hollows: a few big circles, tile by tile. One is made when no candidate that touches it comes before it
  //    (by its hash); that is done HOL_ROUNDS times, with the candidates the made ones leave room for. A rule that
  //    reads only the candidates round it (HOL_ROUNDS reaches away), so the same hollows whatever the board ──
  const hx = [], hy = [], hr = [], hd = [];
  if (C.big > 0) {
    const T = HOL_TILE * Rm, reach = HOL_ROUNDS * (2 * (HOL_LO + HOL_SPAN) + HOL_GAP) * Rm + (HOL_LO + HOL_SPAN) * Rm;
    const a0 = Math.floor((X0 - reach) / T), a1 = Math.floor((X1 + reach) / T), b0 = Math.floor((Y0 - reach) / T), b1 = Math.floor((Y1 + reach) / T);
    const qx = [], qy = [], qr = [], qp = [], qd = [];
    for (let tj = b0; tj <= b1; tj++) for (let ti = a0; ti <= a1; ti++) for (let q = 0; q < HOL_CAND; q++) {
      const h = hash(ti * 104729 + q, tj, C.seed ^ 0x2545f491);
      if (h01(hash(h, 6, 43)) >= C.big) continue;
      const x = (ti + h01(hash(h, 1, 47))) * T, y = (tj + h01(hash(h, 2, 53))) * T;
      let deep = 1;
      if (C.zone) { const a = aOf(x, y); if (a < A_HOL0) continue; deep = smooth((a - A_HOL0 * 0.5) / (A_HOL1 - A_HOL0 * 0.5)); }
      qx.push(x); qy.push(y); qr.push(Rm * (HOL_LO + HOL_SPAN * h01(hash(h, 3, 59)))); qp.push(h); qd.push(deep);
    }
    const m = qx.length, st = new Int8Array(m); // 0 open, 1 made, -1 out
    const hit = (k, q) => { const dx = qx[k] - qx[q], dy = qy[k] - qy[q], lim = qr[k] + qr[q] + HOL_GAP * Rm; return dx * dx + dy * dy < lim * lim; };
    for (let round = 0; round < HOL_ROUNDS; round++) {
      const made = [];
      for (let k = 0; k < m; k++) {
        if (st[k]) continue;
        let first = true;
        for (let q = 0; q < m && first; q++) if (q !== k && !st[q] && (qp[q] < qp[k] || (qp[q] === qp[k] && q < k)) && hit(k, q)) first = false;
        if (first) made.push(k);
      }
      for (const k of made) st[k] = 1;
      for (let k = 0; k < m; k++) if (!st[k]) for (const q of made) if (hit(k, q)) { st[k] = -1; break; }
    }
    for (let k = 0; k < m; k++) if (st[k] === 1) { hx.push(qx[k]); hy.push(qy[k]); hr.push(qr[k]); hd.push(qd[k]); }
  }
  const holHw = Math.max(HOL_WALL * Rm, HOL_WALL_MIN * C.hwMin), holRw = 1.1 * holHw;
  // (a hollow is listed as far out as a cell's outline can reach in to its wall: the cell's s reads the wall from there)
  const gh = buckets(X0, Y0, X1, Y1, Rm * 3, hx.length, hx, hy, (k) => hr[k] + holRw + (R_CAP + GROW) * Rm);
  const HOL = { X0, Y0, inv: gh.inv, W: gh.W, H: gh.H, off: gh.off, list: gh.list, x: Float64Array.from(hx), y: Float64Array.from(hy), r: Float64Array.from(hr), d: Float64Array.from(hd), n: hx.length, hw: holHw, hwIn: holHw - C.hwMin, rw: holRw, k: 12 / Rm }; // (hwIn: a cell's own crest starts there, so cell crest + rim = the rim wall)
  // ── 1. cell candidates, tile by tile ──
  const ti0 = Math.floor(X0 / TS), ti1 = Math.floor(X1 / TS), tj0 = Math.floor(Y0 / TS), tj1 = Math.floor(Y1 / TS);
  const cx = [], cy = [], cr = [], cp = [], cd = [];
  for (let tj = tj0; tj <= tj1; tj++) for (let ti = ti0; ti <= ti1; ti++) {
    for (let q = 0; q < CAND; q++) {
      const h = hash(ti * 7919 + q, tj, C.seed), x = (ti + h01(hash(h, 1, 11))) * TS, y = (tj + h01(hash(h, 2, 13))) * TS;
      const u = h01(hash(h, 3, 17));
      let r = Rm * Math.exp(FIELD_A * C.vary * nc.noise2(foldX(x) * C.aspect * FIELD_F + 11.3, foldY(y) * FIELD_F + 4.9));
      r *= 1 + C.vary * (R_LO + R_SPAN * Math.pow(u, R_SKEW) - 1);
      let deep = 1;
      if (C.zone) {
        const a = aOf(x, y);
        if (a < A_SITE) continue;
        deep = smooth((a - A_DEEP0) / (A_DEEP1 - A_DEEP0));
        r *= 1 + EDGE_BIG * (1 - smooth(a / A_BIG));
      }
      r = Math.min(R_CAP * Rm, Math.max(C.rMin, r));
      if (HOL.n > 0) { // smaller cells line a big hollow, and no cell's circle crosses a rim: the net runs up to it on both sides
        evalHollows(HOL, x, y);
        if (oHolR > 0) r = Math.max(C.rMin, Math.min(r * HOL_CELL, HOL_CELL_MAX * oHolR));
        if (oHolWall < r) { if (oHolWall < C.rMin) continue; r = oHolWall; }
      }
      cx.push(x); cy.push(y); cr.push(r); cd.push(deep); cp.push(r * (1 + 0.05 * h01(hash(h, 4, 19))));
    }
  }
  const order = cx.map((_, k) => k).sort((a, b) => cp[b] - cp[a] || a - b);
  const kept = pick(order, cx, cy, cr, X0, Y0, X1, Y1, Rm * 1.5, R_CAP * Rm, (k, q) => {
    const dx = cx[k] - cx[q], dy = cy[k] - cy[q], lim = cr[k] + cr[q] - 2 * OVERLAP * Math.min(cr[k], cr[q]);
    return dx * dx + dy * dy >= lim * lim;
  });
  const n = kept.length, sx = new Float64Array(n), sy = new Float64Array(n), sr = new Float64Array(n), sd = new Float64Array(n);
  kept.forEach((k, i) => { sx[i] = cx[k]; sy[i] = cy[k]; sr[i] = cr[k]; sd[i] = cd[k] * Math.min(1, cr[k] / (0.9 * Rm)); });
  const wf = Math.max(3 * C.hwMin, 0.12 * Rm);
  // a cell's reach: where it can shape a neighbour's wall (f > -(grow + OVERLAP r)), and where a fin can run on from it
  const finReach = C.finL > 0 ? C.finL + 2 * (C.hwMin + wf) : 0;
  const g1 = buckets(X0, Y0, X1, Y1, Rm, n, sx, sy, (k) => sr[k] + C.grow + Math.max(C.grow + OVERLAP * sr[k] + SAT * Rm, finReach));
  const hwOf = (r) => C.hwMin + C.hwk * r;
  const B = { round: C.round, grow: C.grow, isat: 1 / (SAT * Rm), finL: C.finL, hwMin: C.hwMin, wf, X0, Y0, inv: g1.inv, W: g1.W, H: g1.H, off: g1.off, list: g1.list, sx, sy, sr, sd, n, most: g1.most, hol: HOL };
  if (g1.most > _f.length) throw new Error('honeycombRock: a bucket lists more cells than the scratch array holds');
  // ── 2. nested pits: small cells (the same wall rule) on the floors of big cells and on wide lands ──
  const qx = [], qy = [], qr = [], qd = [], qp = [];
  if (C.nested > 0) {
    for (let tj = tj0; tj <= tj1; tj++) for (let ti = ti0; ti <= ti1; ti++) {
      for (let q = 0; q < SUB_CAND; q++) {
        const h = hash(ti * 7919 + q, tj, C.seed ^ 0x5bd1e995), x = (ti + h01(hash(h, 1, 23))) * TS, y = (tj + h01(hash(h, 2, 29))) * TS;
        const r = Math.max(C.subMin, Rm * (SUB_LO + SUB_SPAN * Math.pow(h01(hash(h, 3, 31)), 1.6)));
        evalHollows(HOL, x, y);
        evalPits(B, x, y, oHolWall);
        let deep;
        if (oIdx >= 0) { // on a floor: the whole small pit inside the big one's wall; a big cell has them or has none
          if (oS - hwOf(sr[oIdx]) < 1.05 * r || sr[oIdx] < 2.4 * r) continue;
          if (h01(hash(Math.round(sx[oIdx] * 4096), Math.round(sy[oIdx] * 4096), C.seed ^ 77)) >= C.nested * 1.15) continue;
          deep = cdOf(sd[oIdx], sr[oIdx], Rm);
        } else {         // on a land wide enough for it
          if (oNear < 0 || oHolWall < 1.2 * r || oBest > 0.8 * hwOf(sr[oNear]) - 1.15 * r || h01(hash(h, 5, 37)) >= C.nested) continue;
          deep = 1;
          if (C.zone) { const a = aOf(x, y); if (a < 0.05) continue; deep = smooth((a - A_DEEP0) / (A_DEEP1 - A_DEEP0)); }
        }
        if (deep <= 0.02) continue;
        qx.push(x); qy.push(y); qr.push(r); qd.push(deep * Math.min(1, r / (0.3 * Rm))); qp.push(r * (1 + 0.3 * h01(hash(h, 4, 41))));
      }
    }
  }
  const ord2 = qx.map((_, k) => k).sort((a, b) => qp[b] - qp[a] || a - b);
  const kept2 = pick(ord2, qx, qy, qr, X0, Y0, X1, Y1, Rm, (SUB_LO + SUB_SPAN) * Rm + C.subMin, (k, q) => {
    const dx = qx[k] - qx[q], dy = qy[k] - qy[q], lim = qr[k] + qr[q] - 2 * OVERLAP * Math.min(qr[k], qr[q]);
    return dx * dx + dy * dy >= lim * lim;
  });
  const m = kept2.length, ux = new Float64Array(m), uy = new Float64Array(m), ur = new Float64Array(m), ud = new Float64Array(m);
  kept2.forEach((k, i) => { ux[i] = qx[k]; uy[i] = qy[k]; ur[i] = qr[k]; ud[i] = qd[k]; });
  const g2 = buckets(X0, Y0, X1, Y1, Rm * 0.5, m, ux, uy, (k) => ur[k] * (1 + OVERLAP) + SAT * Rm);
  if (g2.most > _f.length) throw new Error('honeycombRock: a bucket lists more nested pits than the scratch array holds');
  B.sub = { X0, Y0, inv: g2.inv, W: g2.W, H: g2.H, off: g2.off, list: g2.list, sx: ux, sy: uy, sr: ur, sd: ud, n: m, wf: 1, round: C.round, grow: 0, isat: 1 / (SAT * Rm), finL: 0, hwMin: C.hwMin };
  return B;
}
// a cell's own fade (its depth share before the size rule), read back for its nested pits
const cdOf = (sd, r, Rm) => { const k = Math.min(1, r / (0.9 * Rm)); return k > 0 ? Math.min(1, sd / k) : 0; };

// ── per board: the baked cells, kept ───────────────────────────────────────────────────────────
const _byParams = new WeakMap();
const _recent = []; // the last few boards (the fit range and the heightmap pass the same board twice)
// read by the lab's probes: timing, counts, the last bake, and bowl = the last sample's place in its cell (0 on a wall .. 1 at its lowest)
export const _stats = { bakes: 0, lastMs: 0, last: null, B: null, bowl: 0 };
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

function stateFor(params, aspect, noiseRefs) {
  const hit = _byParams.get(params);
  if (hit && hit.aspect === aspect) return hit;
  const t = params.tweaks ?? {};
  const fx = params.symmetry === 'x' || params.symmetry === 'radial', fy = params.symmetry === 'y' || params.symmetry === 'radial';
  const zoom = params.mapZoom || 1, ox = params.seedOffsetX || 0, oy = params.seedOffsetY || 0;
  const scale = Number(params.scale) > 0 ? Number(params.scale) : 3.7;
  const Rm = ((t.pitSize ?? 1.0) * R_MEAN) / scale;
  const inch = 1 / ((Number(params.heightIn) > 0 ? Number(params.heightIn) : 9) * zoom); // one inch of board, world units
  const warp = WARP_A * Rm * (Number.isFinite(params.warpIntensity) ? Math.max(0, params.warpIntensity) : 0);
  const dd = Number.isFinite(params.detailDensity) ? params.detailDensity : 1;
  const soft = t.ridgeSoftness ?? 0.25, pore = t.poreGrain ?? 0.4, zone = dd < 0.99, fins = zone ? (t.ridgeFins ?? 0.5) : 0;
  // (the wobble squeezes the cells here and there by up to about a fifth per unit of Warp: the crest is that much wider before it)
  const hwMin = MIN_RIDGE_IN * 1.06 * inch * 0.5 * (1 + 0.2 * Math.min(3, warp / (WARP_A * Rm))), hwk = (t.ridgeWidth ?? 0.0) * RIDGE_W * 0.5;
  const za = 0.5 + (-0.5 + ox) / zoom, zb = 0.5 + (0.5 + ox) / zoom, wa = 0.5 + (-0.5 + oy) / zoom, wb = 0.5 + (0.5 + oy) / zoom;
  const C = {
    seed: Number.isFinite(params.seed) ? params.seed | 0 : 42, Rm, aspect, vary: t.sizeVariation ?? 0.75, nested: t.nestedPits ?? 0.35, big: t.bigHollows ?? 0.7,
    hwMin, hwk, round: Math.max(0, soft - 0.5) * 1.4, grow: GROW * Rm, finL: fins > 0 ? FIN_LEN * Rm : 0,
    rMin: Math.max(R_LO * Rm, MIN_PIT_IN * inch), subMin: MIN_SUB_IN * inch,
    zone, th: 1 - dd, respect: params.detailDensityRespectSymmetry !== false,
    fx, fy, mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    X0: za * aspect - warp, X1: zb * aspect + warp, Y0: wa - warp, Y1: wb + warp,
  };
  const key = JSON.stringify(C);
  let B = null;
  for (const r of _recent) if (r.key === key) B = r.B;
  if (!B) {
    const t0 = now();
    B = bake(C, noiseRefs.noiseCoarse);
    _stats.bakes++; _stats.lastMs = now() - t0; _stats.last = { cells: B.n, nested: B.sub.n, hollows: B.hol.n, most: B.most };
    _recent.unshift({ key, B });
    if (_recent.length > 4) _recent.pop();
  }
  _stats.B = B;
  const pd = t.pitDepth ?? 0.9;
  const st = {
    aspect, B, C, zoom, ox, oy, Rm, hwMin, hwk, warp, wf: WARP_F / Rm,
    depth: pd * DEPTH, subDepth: pd * SUB_DEPTH, holDepth: pd * HOL_DEPTH,
    sig: 0.02 + 0.3 * soft, beta: 0.45 + 0.4 * soft,
    pore, poreF: Math.min(42 * scale / 3.7, 1 / (0.16 * inch)),
    bed: t.beddingLines ?? 0.5, fin: fins * FIN, finL: C.finL,
  };
  _byParams.set(params, st);
  return st;
}

let _lastParams = null, _lastAspect = NaN, _lastSt = null;

export const fn = (su, sv, aspect, params, noiseRefs) => {
  let st = _lastSt;
  if (params !== _lastParams || aspect !== _lastAspect) { st = _lastSt = stateFor(params, aspect, noiseRefs); _lastParams = params; _lastAspect = aspect; }
  const C = st.C, B = st.B, nc = noiseRefs.noiseCoarse;
  // the unfolded board position, panned + zoomed as core/terrain.js foldUV does (cells are never mirrored)
  let zu, zv;
  if (typeof noiseRefs.rawU === 'number') { zu = 0.5 + (noiseRefs.rawU - 0.5 + st.ox) / st.zoom; zv = 0.5 + (noiseRefs.rawV - 0.5 + st.oy) / st.zoom; }
  else { zu = su; zv = sv; }
  let x = zu * aspect, y = zv;
  // the layout's coordinates: folded (mirrored), true proportions. (The bedding and the fins read a rounded fold,
  // sqrt(d^2 + e^2): no crease along the mirror line on the smooth rock.)
  const dx = zu - C.mx, dy = zv - C.my;
  const rx = C.fx ? Math.sqrt(dx * dx + 9e-4) : zu, ry = C.fy ? Math.sqrt(dy * dy + 9e-4) : zv;
  const bx = rx * aspect, by = ry;

  // ── bedding: soft swells + contour lines of one swirling field ──
  let bdev = 0;
  if (st.bed > 0) {
    const w = noiseRefs.noiseWarp.noise2(bx * 1.1 + 1.7, by * 1.1 + 9.2) * BED_WARP;
    const phi = nc.noise2(bx * BED_F + w + 31.4, by * BED_F - w + 2.6);
    bdev = st.bed * (BED_SWELL * phi + BED_LINE * Math.sin(phi * 6.2832 * BED_K));
  }
  // ── a slight wobble, so the cells are not arcs of circles (Warp) ──
  if (st.warp > 0) {
    const nw = noiseRefs.noiseWarp, wx = x * st.wf, wy = y * st.wf;
    x += nw.noise2(wx + 5.3, wy + 1.1) * st.warp; y += nw.noise2(wx + 2.9, wy + 8.4) * st.warp;
  }
  // ── the big hollows, then the cells (a hollow's rim is a wall to them) ──
  const HOL = B.hol;
  let holIn = 0, holRim = 0, holWall = Infinity;
  if (HOL.n > 0) { evalHollows(HOL, x, y); holIn = oHolIn; holRim = oHolRim; holWall = oHolWall; }
  evalPits(B, x, y, holWall);
  const best = oBest, ridge = oRidge;
  let bowl = 0, sunk = 0, crest = oRim, depth = 0;
  if (oIdx >= 0) {
    crest = 1;
    const r0 = B.sr[oIdx], hw = st.hwMin + st.hwk * r0, t = oS - hw;
    if (t > 0) {
      // the profile: a wall curve along s (a thin rounded rim, steep under it, easing off) times a round bowl about
      // the cell's centre (lowest in the middle: no flat floor)
      const r = r0 - hw > 0.4 * r0 ? r0 - hw : 0.4 * r0, te = (t * t) / (t + st.sig * r); // r: the open cell's radius
      let q = te / (st.beta * r); if (q > 1) q = 1;
      const d = r0 + B.grow - best, u = d < r0 ? 1 - (d * d) / (r0 * r0) : 0, p = 1 - q; // d: the distance to the cell's centre
      bowl = (1 - p * p * p) * (WALL_PART + (1 - WALL_PART) * u * u);
      sunk = B.sd[oIdx] * bowl; depth = st.depth * sunk;
      if (st.fin > 0) { const w = r0 * 0.5 < B.wf ? r0 * 0.5 : B.wf; crest = smooth(1 - t / w); }
    }
  }
  _stats.bowl = bowl;
  // ── nested pits ──
  const S = B.sub;
  if (S.n > 0) {
    evalPits(S, x, y, Infinity);
    if (oIdx >= 0) {
      const t = oS - st.hwMin;
      if (t > 0) {
        const r = S.sr[oIdx], te = (t * t) / (t + (st.sig + 0.08) * r);
        let q = te / ((st.beta + 0.15) * r); if (q > 1) q = 1;
        const d = r - oBest, u = 1 - (d * d) / (r * r), p = 1 - q;
        depth += st.subDepth * S.sd[oIdx] * (1 - p * p * p) * (WALL_PART + (1 - WALL_PART) * u * u);
      }
    }
  }
  // ── the zone's edge: the last walls stand proud, and some run on as fins along the line between two cells ──
  let fin = 0;
  if (st.fin > 0 && (crest > 0 || ridge > 0)) {
    const a = maskAt(nc, C.fx && C.respect ? rx * 2 : zu, C.fy && C.respect ? ry * 2 : zv) - C.th;
    const amt = st.fin * smooth((a - A_FIN0) / (A_FIN1 - A_FIN0)) * (1 - smooth((a - A_FIN2) / (A_FIN3 - A_FIN2)));
    if (amt > 0) {
      if (ridge > 0) {
        // how far a fin runs on: a slow field, so some walls run on and others stop at the last cell
        const len = st.finL * (0.35 + 1.3 * noiseRefs.noiseFine.noise2((x / st.Rm) * 0.45 + 17.1, (y / st.Rm) * 0.45 + 4.2));
        if (len > 0) crest = 1 - (1 - crest) * (1 - ridge * smooth(1 + best / len));
      }
      fin = amt * crest;
      if (holWall < 2 * B.wf) fin *= 1 - smooth(1 - holWall / (2 * B.wf)); // (a big hollow's rim is proud already)
    }
  }
  let h = 0.5 + bdev * (1 - 0.8 * sunk) + fin - depth;
  if (holIn > 0 || holRim > 0) h += HOL_RIM * holRim - st.holDepth * holIn;
  // ── pores: small dimples, mostly on the crests and struts ──
  if (st.pore > 0) {
    const nf = noiseRefs.noiseFine, F = st.poreF;
    const p = nf.noise2(x * F + 3.7, y * F + 7.1) * 1.7 - 0.2;
    let d = p > 0 ? 0.055 * p * p : 0;
    if (st.pore > 0.5) { const c = nf.noise2(x * F * 0.4 + 1.3, y * F * 0.4 + 6.6); d += (st.pore - 0.5) * 0.08 * (c > 0 ? c * c * 2 : c * 0.3); } // rough struts (lava)
    h -= st.pore * (1 - 0.6 * bowl) * d;
  }
  return h;
};
