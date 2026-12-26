/**
 * Honeycomb Rock (Filter Lab prototype, 2026-12-26) -- tafoni / honeycomb weathering: rounded pits packed side by
 * side, thin raised walls with soft crests, pit sizes from big cavities to tiny cells, small pits nested in the big
 * ones, and a pitted zone that runs out into smooth, softly sculpted rock with bedding swirls. Fred: "Yes go,
 * Honeycomb Rock". Three looks from the same sliders (LOOKS below): tafoni (sandstone), spongy (bone / foam: round
 * holes in thick porous struts), lava (vesicular: broad rough ridges, pits in pits and on the ridges).
 *
 * How it is built:
 *   1. PITS (bake(), once per board + settings, kept): candidate circles are thrown tile by tile (a tile's
 *      candidates depend only on the tile's number and the seed), each with a radius (Size Variation: a few big, many
 *      small; a slow size field on top). They are taken biggest first; one is kept when it overlaps no kept circle
 *      by more than OVERLAP of the smaller radius. So big pits are placed first and the small ones fill the gaps.
 *   2. CELLS (per sample): inside circle i the depth is measured from the pit's own outline: s = the distance in from
 *      the circle, less a penalty where a neighbour circle overlaps (the wall between two pits is where both are
 *      equally deep in: it ends exactly where the two circles cross). Walls meet in rounded corners (a 4-norm of the
 *      neighbours' penalties, towards a 2-norm = round holes with Ridge Softness). The wall keeps a flat crest: each
 *      pit's side of it is RIDGE WIDTH x its own radius, the whole never under 2 samples of a 20 / inch mesh (0.1 in);
 *      then it rolls over (Ridge Softness) into a bowl with a flat floor. Small pits are shallower (depth ~ radius).
 *   3. NESTED PITS (bake): small cells (the same wall rule, a second set) on the floors of some of the big pits and on
 *      the lands wide enough for them, none touching a big pit's wall.
 *   4. The SMOOTH ZONE is the app's own: TERRAIN TEXTURE's Detail Coverage. The filter reads params.detailDensity and
 *      the app's own mask formula (core/terrain.js), at each pit's CENTRE: a pit outside the covered zone is not
 *      made, pits near its edge are bigger and shallower, and their walls stand a little proud (Ridge Fins), so the
 *      cells run out into thin ridges on smooth rock. A pit is whole or absent, never cut by the zone's edge. Empty
 *      Zone Detail (the app's own rule: the empty zone goes towards 0.5) then scales what is left in the smooth zone: the bedding (below). Detail Coverage 1 = pits
 *      everywhere.
 *   5. BEDDING: the rock surface is softly sculpted (broad swells) with faint contour lines of the same swirling
 *      field; pits are cut into it. Pore Grain: small dimples, mostly on the crests and struts.
 *   Symmetry: the LAYOUT mirrors (the covered zone, the size field, the bedding: folded coordinates) but the PITS are
 *   placed on the unfolded board (noiseRefs.rawU / rawV, the same pan + zoom as core/terrain.js foldUV), so no pit is
 *   cut in two by the mirror line.
 *   The rock surface is the value 0.5 (the app's neutral: an empty zone goes to 0.5), pits go down to about 0.
 *   The drawing is fixed on the plane (a board shows a window of it, whatever its size, pan or zoom); only the two
 *   sizes in inches (the narrowest wall, the smallest pit) follow the board.
 *
 * Graduating it: no import to change (it uses none).
 */
export const id = 'honeycombRock';
export const label = 'Honeycomb Rock';
export const cMultiplier = 2.0;
// MEASURED in the lab (2026-12-26): default tweaks, seeds 1-4 + 42, 4x6 and 7x9 boards, Detail Coverage 1 and 0.6, the
// 0.5 / 99.5 percentiles (0.116 / 0.653; every slider at its deepest: 0.055, lowest value 0.006)
export const nominalRange = [0.11, 0.66];

// The shared TERRAIN TEXTURE values this filter is designed for (core/noise/index.js FILTER_SHARED_KEYS, on the
// filter-shared-own-values branch; not on main yet). The surface sits at 0.5, so the pits use half the range:
// Texture Strength 2 gives them the full depth. Detail Coverage 0.6 shows the tafoni fade; Empty Zone Detail 1 keeps
// the smooth zone's bedding at full strength.
export const shared = { textureStrength: 2, detailDensity: 0.6, detailStrength: 1 };

export const tweaks = [
  { key: 'pitSize',       label: 'Pit Size',       default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Average size of the pits' },
  { key: 'sizeVariation', label: 'Size Variation', default: 0.75, min: 0.0, max: 1.0, step: 0.05, desc: 'Mix of big cavities and small cells (0 = all about the same size)' },
  { key: 'pitDepth',      label: 'Pit Depth',      default: 0.9,  min: 0.2, max: 1.0, step: 0.05, desc: 'How deep the pits are cut' },
  { key: 'ridgeWidth',    label: 'Ridge Width',    default: 0.1,  min: 0.0, max: 1.0, step: 0.05, desc: 'Width of the walls between pits (never thinner than the board can carve); high = round holes in thick struts' },
  { key: 'ridgeSoftness', label: 'Ridge Softness', default: 0.4,  min: 0.0, max: 1.0, step: 0.05, desc: 'Crest of the walls: 0 = crisp walls and flat floors, 1 = soft crests and round bowls' },
  { key: 'nestedPits',    label: 'Nested Pits',    default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: 'Small pits inside the big pits and on the wide ridges' },
  { key: 'poreGrain',     label: 'Pore Grain',     default: 0.4,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine pores, mostly on the crests and struts' },
  { key: 'beddingLines',  label: 'Bedding Lines',  default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Soft swells and bedding swirls of the rock surface (clearest in the smooth zone)' },
  { key: 'ridgeFins',     label: 'Ridge Fins',     default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: 'How proud the walls stand where the cells run out into smooth rock (needs Detail Coverage below 1)' },
];

/** The three looks, as tweak sets (the lab's --set; a preset row or a Look picker in the app later). */
export const LOOKS = Object.freeze({
  tafoni: Object.freeze({ pitSize: 1.0, ridgeWidth: 0.1, ridgeSoftness: 0.4, nestedPits: 0.35, poreGrain: 0.4, sizeVariation: 0.75, pitDepth: 0.9 }),
  spongy: Object.freeze({ pitSize: 1.5, ridgeWidth: 0.4, ridgeSoftness: 0.8, nestedPits: 0.6, poreGrain: 0.8, sizeVariation: 0.5, pitDepth: 1.0 }),
  lava:   Object.freeze({ pitSize: 1.6, ridgeWidth: 0.3, ridgeSoftness: 0.45, nestedPits: 1.0, poreGrain: 1.0, sizeVariation: 1.0, pitDepth: 1.0 }),
});

// ── constants (WORLD units: the board's height = 1 at Map Zoom 1, x = zu * aspect) ──────────────────────────────
const R_MEAN = 0.12;       // mean pit radius at Pit Size 1, times 1 / Fine Scale (0.042 at 3.7)
const TILE = 4;            // candidate tile, in mean radii
const CAND = 64;           // candidates per tile
const R_LO = 0.45, R_SPAN = 0.95, R_SKEW = 1.5; // a pit's size class at Size Variation 1: R_LO .. R_LO + R_SPAN (skewed small)
const R_CAP = 2.8;         // no pit radius above this many mean radii
const FIELD_F = 2.0, FIELD_A = 1.5; // the slow size field: frequency (per world unit), strength (log, at Variation 1)
const OVERLAP = 0.3;       // two kept circles overlap by at most this share of the smaller radius (each side)
const REACH = 0.5;         // a neighbour shapes a pit's wall up to this share of its own radius outside itself
const PAD = 6;             // candidates are thrown this many mean radii round the board (so the drawing does not depend on the board's edge)
const MIN_RIDGE_IN = 0.1;   // the flat crest is never narrower than this (2 samples of a 20 / inch mesh)
const MIN_PIT_IN = 0.09;   // no pit radius under this (inches)
const MIN_SUB_IN = 0.075;  // no nested pit radius under this (inches)
const RIDGE_W = 0.9;       // Ridge Width 1: a pit's wall takes this share of its radius (each pit its own side of the wall)
const DEPTH = 0.39;        // Pit Depth 1: a full-size pit's floor is this far under the surface (0.5)
const SUB_DEPTH = 0.1;     // ... and a nested pit this much deeper
const FIN = 0.2;           // Ridge Fins 1: the walls stand this far proud at the zone's edge
const SUB_CAND = 48;       // nested-pit candidates per tile
const SUB_LO = 0.22, SUB_SPAN = 0.4; // a nested pit's radius, in mean radii
// the covered zone (a = the app's mask value less its threshold; the app's own band is -0.05 .. 0.05)
const A_SITE = -0.03;      // pits exist from here in
const A_DEEP0 = 0.0, A_DEEP1 = 0.22; // ... and deepen from none to full across this
const A_BIG = 0.3, EDGE_BIG = 0.5;   // ... and are up to 1 + EDGE_BIG times bigger at the edge
const A_FIN0 = -0.05, A_FIN1 = 0.03, A_FIN2 = 0.1, A_FIN3 = 0.32; // the fins: rise, hold, fall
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
let oIdx = -1, oNear = -1, oBest = 0, oS = 0, oRim = 0;
const _f = new Float64Array(256);

/** The pit field at world (x, y): oIdx = the pit the point is in (-1: none), oBest = the largest "distance in"
 *  (negative outside every pit), oS = the distance in from that pit's outline (walls counted), oRim = 1 at a pit's
 *  outline falling to 0 a little way outside (for the fins). */
function evalPits(B, x, y) {
  oIdx = -1; oNear = -1; oBest = -Infinity; oS = 0; oRim = 0;
  const gx = Math.floor((x - B.X0) * B.inv), gy = Math.floor((y - B.Y0) * B.inv);
  if (gx < 0 || gy < 0 || gx >= B.W || gy >= B.H) return;
  const o = gy * B.W + gx, a = B.off[o], b = B.off[o + 1];
  if (a === b) return;
  const SX = B.sx, SY = B.sy, SR = B.sr, L = B.list;
  let best = -Infinity, bi = -1, away = 1;
  for (let k = a; k < b; k++) {
    const j = L[k], dx = x - SX[j], dy = y - SY[j], r = SR[j], f = r - Math.sqrt(dx * dx + dy * dy);
    _f[k - a] = f;
    if (f > best) { best = f; bi = j; }
    const w = r * 0.5 < B.wf ? r * 0.5 : B.wf, g = 1 + f / w;
    if (g > 0) { const e = g >= 1 ? 1 : g * g * (3 - 2 * g); away *= 1 - e * e; } // (a product: a land between several pits stays up, with no crease)
  }
  oBest = best; oNear = bi; oRim = 1 - away;
  if (best <= 0) return;
  const ri = SR[bi];
  let pen = 0, pen2 = 0;
  for (let k = a; k < b; k++) {
    const j = L[k];
    if (j === bi) continue;
    const rj = SR[j], m = REACH * (rj < ri ? rj : ri), t = ((best < m ? best : m) + _f[k - a]) * 0.5;
    if (t > 0) { const k = t / best, e = t * k * (2 - k), t2 = e * e; pen2 += t2; pen += t2 * t2; } // (eased in: no crease where a neighbour starts to count; e = best on the wall itself)
  }
  // corners: a 4-norm (crisp, polygonal cells) towards a 2-norm (round holes) with B.round
  const s = best - (pen > 0 ? Math.sqrt(Math.sqrt(pen)) * (1 - B.round) + Math.sqrt(pen2) * B.round : 0);
  oIdx = bi; oS = s > 0 ? s : 0;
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
  // ── 1. candidates, tile by tile ──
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
  const g1 = buckets(X0, Y0, X1, Y1, Rm * 0.8, n, sx, sy, (k) => sr[k] * (1 + REACH));
  const hwOf = (r) => Math.max(C.hwMin, C.hwk * r);
  const B = { round: C.round, wf: Math.max(3 * C.hwMin, 0.12 * Rm), X0, Y0, inv: g1.inv, W: g1.W, H: g1.H, off: g1.off, list: g1.list, sx, sy, sr, sd, n, most: g1.most };
  if (g1.most > _f.length) throw new Error('honeycombRock: a bucket lists more pits than the scratch array holds');
  // ── 2. nested pits: small cells (the same wall rule) on the floors of big pits and on wide lands ──
  const qx = [], qy = [], qr = [], qd = [], qp = [];
  if (C.nested > 0) {
    for (let tj = tj0; tj <= tj1; tj++) for (let ti = ti0; ti <= ti1; ti++) {
      for (let q = 0; q < SUB_CAND; q++) {
        const h = hash(ti * 7919 + q, tj, C.seed ^ 0x5bd1e995), x = (ti + h01(hash(h, 1, 23))) * TS, y = (tj + h01(hash(h, 2, 29))) * TS;
        const r = Math.max(C.subMin, Rm * (SUB_LO + SUB_SPAN * Math.pow(h01(hash(h, 3, 31)), 1.6)));
        evalPits(B, x, y);
        let deep;
        if (oIdx >= 0) { // on a floor: the whole small pit inside the big one's wall; a big pit has them or has none
          if (oS - hwOf(sr[oIdx]) < 1.05 * r || sr[oIdx] < 2.4 * r) continue;
          if (h01(hash(Math.round(sx[oIdx] * 4096), Math.round(sy[oIdx] * 4096), C.seed ^ 77)) >= C.nested * 1.15) continue;
          deep = cdOf(sd[oIdx], sr[oIdx], Rm);
        } else {         // on a land wide enough for it
          if (oNear < 0 || oBest > 0.8 * hwOf(sr[oNear]) - 1.15 * r || h01(hash(h, 5, 37)) >= C.nested) continue;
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
  const g2 = buckets(X0, Y0, X1, Y1, Rm * 0.5, m, ux, uy, (k) => ur[k] * (1 + REACH));
  if (g2.most > _f.length) throw new Error('honeycombRock: a bucket lists more nested pits than the scratch array holds');
  B.sub = { X0, Y0, inv: g2.inv, W: g2.W, H: g2.H, off: g2.off, list: g2.list, sx: ux, sy: uy, sr: ur, sd: ud, n: m, wf: 1, round: C.round };
  return B;
}
// a pit's own fade (its depth share before the size rule), read back for its nested pits
const cdOf = (sd, r, Rm) => { const k = Math.min(1, r / (0.9 * Rm)); return k > 0 ? Math.min(1, sd / k) : 0; };

// ── per board: the baked pits, kept ────────────────────────────────────────────────────────────
const _byParams = new WeakMap();
const _recent = []; // the last few boards (the fit range and the heightmap pass the same board twice)
export const _stats = { bakes: 0, lastMs: 0, last: null }; // read by the lab's probes (timing, counts)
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
  const soft = t.ridgeSoftness ?? 0.4, pore = t.poreGrain ?? 0.4;
  // (the wobble squeezes the cells here and there by up to about a fifth per unit of Warp: the crest is that much wider before it)
  const hwMin = MIN_RIDGE_IN * inch * 0.5 * (1 + 0.2 * Math.min(3, warp / (WARP_A * Rm))), hwk = (t.ridgeWidth ?? 0.1) * RIDGE_W * 0.5;
  const za = 0.5 + (-0.5 + ox) / zoom, zb = 0.5 + (0.5 + ox) / zoom, wa = 0.5 + (-0.5 + oy) / zoom, wb = 0.5 + (0.5 + oy) / zoom;
  const C = {
    seed: Number.isFinite(params.seed) ? params.seed | 0 : 42, Rm, aspect, vary: t.sizeVariation ?? 0.75, nested: t.nestedPits ?? 0.35, hwMin, hwk, round: 0.7 * soft,
    rMin: Math.max(R_LO * Rm, MIN_PIT_IN * inch), subMin: MIN_SUB_IN * inch,
    zone: dd < 0.99, th: 1 - dd, respect: params.detailDensityRespectSymmetry !== false,
    fx, fy, mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    X0: za * aspect - warp, X1: zb * aspect + warp, Y0: wa - warp, Y1: wb + warp,
  };
  const key = JSON.stringify(C);
  let B = null;
  for (const r of _recent) if (r.key === key) B = r.B;
  if (!B) {
    const t0 = now();
    B = bake(C, noiseRefs.noiseCoarse);
    _stats.bakes++; _stats.lastMs = now() - t0; _stats.last = { pits: B.n, nested: B.sub.n, most: B.most };
    _recent.unshift({ key, B });
    if (_recent.length > 4) _recent.pop();
  }
  const st = {
    aspect, B, C, zoom, ox, oy, Rm, hwMin, hwk, warp, wf: WARP_F / Rm,
    depth: (t.pitDepth ?? 0.9) * DEPTH, subDepth: (t.pitDepth ?? 0.9) * SUB_DEPTH,
    sig: 0.04 + 0.3 * soft, beta: 0.22 + 0.45 * soft,
    pore, poreF: Math.min(42 * scale / 3.7, 1 / (0.16 * inch)),
    bed: t.beddingLines ?? 0.5, fin: C.zone ? (t.ridgeFins ?? 0.35) * FIN : 0,
  };
  _byParams.set(params, st);
  return st;
}

let _lastParams = null, _lastAspect = NaN, _lastSt = null;

export const fn = (su, sv, aspect, params, noiseRefs) => {
  let st = _lastSt;
  if (params !== _lastParams || aspect !== _lastAspect) { st = _lastSt = stateFor(params, aspect, noiseRefs); _lastParams = params; _lastAspect = aspect; }
  const C = st.C, B = st.B, nc = noiseRefs.noiseCoarse;
  // the unfolded board position, panned + zoomed as core/terrain.js foldUV does (pits are never mirrored)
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
  // ── the covered zone here (for the fins) ──
  let finAmt = 0;
  if (st.fin > 0) {
    const a = maskAt(nc, C.fx && C.respect ? rx * 2 : zu, C.fy && C.respect ? ry * 2 : zv) - C.th;
    finAmt = st.fin * smooth((a - A_FIN0) / (A_FIN1 - A_FIN0)) * (1 - smooth((a - A_FIN2) / (A_FIN3 - A_FIN2)));
  }
  // ── a slight wobble, so the cells are not arcs of circles (Warp) ──
  if (st.warp > 0) {
    const nw = noiseRefs.noiseWarp, wx = x * st.wf, wy = y * st.wf;
    x += nw.noise2(wx + 5.3, wy + 1.1) * st.warp; y += nw.noise2(wx + 2.9, wy + 8.4) * st.warp;
  }
  // ── the pits ──
  evalPits(B, x, y);
  let bowl = 0, sunk = 0, crest = oRim, depth = 0;
  if (oIdx >= 0) {
    crest = 1;
    const r0 = B.sr[oIdx], hw = st.hwk * r0 > st.hwMin ? st.hwk * r0 : st.hwMin, t = oS - hw;
    if (t > 0) {
      const r = r0 - hw > 0.4 * r0 ? r0 - hw : 0.4 * r0, te = (t * t) / (t + st.sig * r); // r: the open pit's radius
      let q = te / (st.beta * r); if (q > 1) q = 1;
      bowl = q * (2 - q);
      sunk = B.sd[oIdx] * bowl; depth = st.depth * sunk;
      if (finAmt > 0) { const w = r0 * 0.5 < B.wf ? r0 * 0.5 : B.wf; crest = smooth(1 - t / w); }
    }
  }
  // ── nested pits ──
  const S = B.sub;
  if (S.n > 0) {
    evalPits(S, x, y);
    if (oIdx >= 0) {
      const t = oS - st.hwMin;
      if (t > 0) {
        const r = S.sr[oIdx], te = (t * t) / (t + (st.sig + 0.08) * r);
        let q = te / ((st.beta + 0.15) * r); if (q > 1) q = 1;
        depth += st.subDepth * S.sd[oIdx] * q * (2 - q);
      }
    }
  }
  let h = 0.5 + bdev * (1 - 0.8 * sunk) + finAmt * crest - depth;
  // ── pores: small dimples, mostly on the crests and struts ──
  if (st.pore > 0) {
    const nf = noiseRefs.noiseFine, F = st.poreF;
    const p = nf.noise2(x * F + 3.7, y * F + 7.1) * 1.7 - 0.2;
    let d = (p > 0 ? 0.055 * p * p : 0) + 0.01 * nf.noise2(x * F * 2.3 + 9.1, y * F * 2.3 + 3.3);
    if (st.pore > 0.5) { const c = nf.noise2(x * F * 0.4 + 1.3, y * F * 0.4 + 6.6); d += (st.pore - 0.5) * 0.08 * (c > 0 ? c * c * 2 : c * 0.3); } // rough struts (lava)
    h -= st.pore * (1 - 0.6 * bowl) * d;
  }
  return h;
};
