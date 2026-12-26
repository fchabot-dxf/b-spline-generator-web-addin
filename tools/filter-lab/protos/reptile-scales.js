/**
 * Reptile Scales (Filter Lab prototype) -- a full-board reptile skin: domed scales with thin joints, from a flat mosaic
 * to roof-tile laps, a scale size that grades CONTINUOUSLY from granular skin to big plates, optional keels and radial
 * grain, and skin folds (a roll lapping over a crease) that the scales ride on and shrink into.
 *
 * How it is built (all in "pattern units": X = u * aspect * scale, Y = v * scale, the app's usual filter space):
 *  0. THE FOLDS are a BRANCHING hierarchy of creases (see "the folds" below): endless big folds along Fold Direction,
 *     branches that leave a big fold at an angle and taper out, wrinkles that leave a branch the same way. Each level
 *     is narrower, shallower and shorter than the one it leaves, and meets it as a Y. A crease has a raised roll on one
 *     side and a pit on its line (Crease Depth). The ROLLS are the filter's own TERRAIN (`terrain.land` below: the broad
 *     body undulation, scaled by the app's Filter Terrain slider, 1 = the full folds); `fn` is the texture alone: flat
 *     skin with the creases. Both read the same fold layout, so a crease is in the trough of its roll at every amount. The pit is carved into the JOINTS
 *     point by point, but a scale takes only the mean pit under its own footprint and sinks by that as one piece: a
 *     crease lowers the scales it crosses and deepens the joints between them, and never cuts a groove across a dome.
 *  1. THE SKIN is bent first: q = p + fold push + warp (skinPoint). The fold push moves the scale centres TOWARD each
 *     crease line (every level's, in proportion to its depth), so the scales along a crease are narrower across it,
 *     with no cut cell: the push is a continuous map, local to the crease, and measured never to fold over
 *     (det(dq/dp) > 0.3 at every setting).
 *  2. THE TILING is a Voronoi diagram of a point set whose spacing follows a continuous size field (a smooth noise,
 *     pulled toward small along the creases). The points are a variable-radius Poisson-disk set: candidates on a fine
 *     jittered grid, each with a hashed priority; a candidate is a scale centre when no higher-priority centre lies
 *     within its radius (a local, order-free rule: the same answer whichever point is asked first). One Lloyd pass
 *     (each centre moves to the centroid of its cell) evens the cells out. No lattice levels, so no transition rows:
 *     the size changes a little from one scale to the next. Each centre's cell is clipped ONCE and cached; its edges
 *     are exact, however many neighbours it has.
 *  3. A SCALE is a height bump H_i(p) defined on the whole plane: 0 outside its outline, a wall, then a plate plus a
 *     dome; the outline is the cell inset by half a joint, its corners rounded by a soft minimum over the edges. The
 *     surface is max_i H_i over every scale that can reach the point: a max of continuous bumps has no step.
 *     OVERLAP never moves an outline across a joint (a joint is the same width all along an edge: no slit, no stitch
 *     line): a scale tilts up toward its front, its rear sits low beside the next scale's front lip, and the joint
 *     shifts a little under the lip.
 *  4. Joint and wall widths are set in BOARD space: an edge across a crease is widened in q by the fold compression at
 *     the scale, so a joint is never thinner on the wood than Joint Width; the size field has a floor (the smallest
 *     scale that can be carved at this Joint Width) and a scale that still comes out too small fades out.
 *  5. SYMMETRY: the big shape (folds, size field) is read on mirrored coordinates and mirrors; the tiling is laid on
 *     the UNFOLDED board (noiseRefs.rawU / rawV with the same pan + zoom as foldUV; the precedent is Mars v2's
 *     fissures), so no scale is cut in half along the mirror line. The fold push across the mirror line eases to 0 on
 *     the line, which keeps the bend continuous there.
 */
export const id = 'reptileScales';
export const label = 'Reptile Scales';
export const cMultiplier = 2.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26) for fn alone = the texture without terrain.land: default tweaks, seeds 1-8 x
// 4x6 / 7x9 / 9x12 / 12x9 boards, the 0.5 / 99.5 percentiles (min 0.16, max 0.89; every tweak at its max: min -0.07, max 1.37).
// With the land at Filter Terrain 1 (fn + land): percentiles 0.242 / 0.962, min 0.21, max 1.30.
export const nominalRange = [0.175, 0.67];

export const tweaks = [
  { key: 'scaleSize',     label: 'Scale Size',     default: 1.0,  min: 0.6, max: 2.5, step: 0.05, desc: 'Size of the average scale' },
  { key: 'sizeVariation', label: 'Size Variation', default: 0.85, min: 0.0, max: 1.0, step: 0.05, desc: '0 = one size everywhere, 1 = big plates grading smoothly into granular skin' },
  { key: 'dome',          label: 'Dome',           default: 0.55, min: 0.0, max: 1.0, step: 0.05, desc: '0 = flat plates, 1 = high round domes' },
  { key: 'overlap',       label: 'Overlap',        default: 0.45, min: 0.0, max: 1.0, step: 0.05, desc: '0 = flat mosaic, 1 = roof tiles: each scale tilts up and laps the next' },
  { key: 'keel',          label: 'Keel',           default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'A ridge down the middle of each scale' },
  { key: 'radialGrain',   label: 'Radial Grain',   default: 0.3,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine grooves fanning out from each scale centre (big scales only)' },
  { key: 'jointWidth',    label: 'Joint Width',    default: 1.0,  min: 0.6, max: 2.5, step: 0.05, desc: 'Width of the grooves between scales' },
  { key: 'foldAmount',    label: 'Fold Amount',    default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'Skin folds: depth of the creases and how much the scales squeeze into them' },
  { key: 'foldSize',      label: 'Fold Size',      default: 1.0,  min: 0.5, max: 2.0, step: 0.05, desc: 'Width of the rolls between creases' },
  { key: 'foldDirection', label: 'Fold Direction', default: 25,   min: 0,   max: 180, step: 5,    desc: 'Direction the big folds run (degrees)' },
  { key: 'foldBranching', label: 'Fold Branching', default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = single big folds, 1 = smaller folds branch off them, and wrinkles off those' },
  { key: 'creaseDepth',   label: 'Crease Depth',   default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = soft shallow folds, 1 = a sharp deep crease along every fold (the roll stays raised)' },
];

// ── declared constants (pattern units; at the default 4x6 in board, scale 3.7, 40 samples/in: 1 unit = 65 samples) ────
const K = Object.freeze({
  cell: 0.30,        // centre-to-centre spacing of an average scale at Scale Size 1 (19.5 samples = 0.49 in)
  sizeOct: 1.1,      // Size Variation 1: the spacing swings this many octaves each way (2.1x bigger / smaller)
  sizeGain: 2.4,     // contrast of the size field (tanh of noise x this): fields of big / small with a slope between
  sizeFreq: 0.33,    // size field: cycles per unit (about one swing across a board)
  pack: 1.28,        // spacing / Poisson radius of a maximal Poisson-disk set (measured density 0.70 / r^2)
  candPer: 2.7,      // candidate grid cells per smallest Poisson radius
  binN: 6,           // candidate cells per bin side (bins hold the candidates, the centres and the per-point scale lists)
  fill: 0.78,        // the filler pass: a hole wider than this x the smaller radius gets a scale of its own
  lloyd: 1,          // Lloyd passes
  move: 0.12,        // a Lloyd pass moves a centre at most this x its radius (bounds every neighbour search)
  reachK: 1.45,      // a scale never reaches farther than this x its radius from its candidate point (measured: 1.4)
  joint: 0.034,      // joint width at Joint Width 1 (2.2 samples)
  wall: 0.045,       // the ramp from the joint floor up to the scale's shoulder (2.9 samples: no vertical wall)
  rowAngle: 118,     // degrees: the direction the scales point (their free front edge)
  roundK: 9,         // soft-min sharpness x inradius: corner rounding of the outline (lower = rounder)
  lip: 0.7,          // Overlap 1: the joint shifts this share of its half width under the front lip
  tilt: 0.8,         // Overlap 1: the rear of a scale sits this share lower than its front
  plate: 0.45,       // height of a flat plate (Dome 0) as a share of a full dome (Dome 1)
  foldUnit: 1.667,   // pattern units per fold unit at Fold Size 1 (the fold widths below are in fold units)
  foldSpacing: 2.4,  // big folds: mean distance between two of them at Fold Size 1 (one or two cross a 4x6 in board)
  foldJit: 0.5,      // ... each shifted by up to +-half this share of the spacing
  foldWander: 0.2,   // ... and wandering sideways by about this share of the spacing
  foldWanderF: 0.09, // ... over this many cycles per unit along the fold
  brEvery: 0.8,      // branches: one place where a branch may leave a big fold per this length at Fold Size 1
  brL0: 1.7, brL1: 2.7, // branch length range at Fold Size 1 (shorter at low Fold Branching)
  brA0: 30, brA1: 55,   // angle range (degrees) between a branch and the fold it leaves
  brIn: 0.25,        // a branch reaches its full depth this far from the junction (x the parent's width scale)
  brTaper: 0.5,      // the last share of a branch over which it tapers out to nothing
  win0: 2.0, win1: 3.6, // a fold's reach, in roll widths: full effect inside win0, none beyond win1
  foldBand: 0.16,    // half width of the zone where the scales are squeezed, in units of 1 / fold frequency (board space)
  foldRoll: 0.16,    // the roll beside a crease: distance from the crease line to the roll's crest, same units
  foldRollH: 0.5,    // filter-value height of that roll at Fold Amount 1
  foldSmall: 1.3,    // octaves a crease shrinks the scales by at Fold Amount 1
  foldPit: 0.24,     // filter-value depth of the crease line itself at Crease Depth 0.5
  foldPush: 0.07,    // the push toward a crease at Fold Amount 1, in units of 1 / fold frequency: the scales in a
                     // crease are at most 1 + foldPush / foldBand = 1.44x narrower across it
  striWave: 0.075,   // radial grain: groove spacing at 0.7 of the scale's radius (4.9 samples)
  striMin: 0.028,    // a groove spacing under this is not drawn (1.8 samples); full depth from twice this
  base: 0.36, relief: 0.40, // filter value of the joint floor / height of a full dome above it
  minR: 0.02, fadeR: 0.045, granMin: 0.036, // a scale whose board-space dome radius is under minR is flat; full height from fadeR
});

const sstep = (x) => { const t = x <= 0 ? 0 : x >= 1 ? 1 : x; return t * t * (3 - 2 * t); };
function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}
const hash = (fp, i, j, salt) => hashInt((Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(salt, 2246822519) + fp) | 0) / 4294967296;

// ── the context: everything that is constant for one heightmap (one params object + one seeded noise) ────────────────
let CTX = null;
function sigOf(params, t) {
  return (t.scaleSize ?? 1) * 1.37 + (t.sizeVariation ?? 0.85) * 2.11 + (t.dome ?? 0.55) * 3.3 + (t.overlap ?? 0.45) * 5.7 + (t.keel ?? 0) * 7.1
    + (t.radialGrain ?? 0.3) * 11.3 + (t.jointWidth ?? 1) * 13.9 + (t.foldAmount ?? 0.8) * 17.7 + (t.foldSize ?? 1) * 19.1
    + (t.foldDirection ?? 25) * 0.231 + (t.foldBranching ?? 0.6) * 53.3 + (t.creaseDepth ?? 0.5) * 59.9 + params.scale * 31.7 + (params.warpIntensity ?? 0) * 37.3
    + (params.mapZoom || 1) * 41.9 + (params.symOffsetX || 0) * 43.1 + (params.symOffsetY || 0) * 47.7;
}
function ctxOf(params, noiseRefs, aspect) {
  const t = params.tweaks ?? {};
  const sig = sigOf(params, t);
  const c0 = CTX;
  if (c0 && c0.params === params && c0.noiseFine === noiseRefs.noiseFine && c0.sig === sig && c0.aspect === aspect) return c0;
  const { noiseFine, noiseWarp } = noiseRefs;
  const sym = params.symmetry;
  const overlap = t.overlap ?? 0.45;
  const a = K.cell * (t.scaleSize ?? 1.0);
  const d = K.rowAngle * Math.PI / 180;
  const fd = (t.foldDirection ?? 25) * Math.PI / 180;
  const foldAmount = t.foldAmount ?? 0.8;
  const creaseDepth = t.creaseDepth ?? 0.5, fs = t.foldSize ?? 1.0, fc = 1 / (K.foldUnit * fs);
  const f = noiseFine.noise2(0.5173, 0.7291);
  const joint = K.joint * (t.jointWidth ?? 1.0), sizeVar = t.sizeVariation ?? 0.85;
  // The size floor: the smallest spacing whose dome can still be carved (its board-space dome radius, about 0.34 x the
  // spacing less half a joint, must reach K.granMin). The size field never asks for less (never a sub-sample field).
  const sFloor = (K.granMin + joint * 0.5) / 0.34;
  const sHi = Math.max(sFloor, a * Math.pow(2, K.sizeOct * sizeVar));
  const sLow = Math.max(sFloor, a * Math.pow(2, -K.sizeOct * sizeVar - K.foldSmall * foldAmount));
  const g = sLow / K.pack / K.candPer;
  const c = CTX = {
    params, noiseFine, noiseWarp, sig, aspect, scale: params.scale,
    fp: hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0),
    fx: sym === 'x' || sym === 'radial', fy: sym === 'y' || sym === 'radial',
    mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    a, sFloor, sizeVar, g, BS: g * K.binN, rMax: sHi / K.pack, dx: Math.cos(d), dy: Math.sin(d),
    domeH: (1 - K.plate) * (t.dome ?? 0.55), overlap, keel: t.keel ?? 0, stri: t.radialGrain ?? 0.3,
    joint, tilt: K.tilt * overlap,
    foldAmount, fs, P: K.foldSpacing * fs, branching: t.foldBranching ?? 0.6,
    // Crease Depth: the pit along a crease line, from a faint wide dip (0) to a deep narrow cut (1); 0.5 = K.foldPit, exp(-2 d^2)
    pit: K.foldPit * (0.2 + 1.6 * creaseDepth), pitK: 2 * Math.pow(3, 2 * creaseDepth - 1), cfd: Math.cos(fd), sfd: Math.sin(fd), push: K.foldPush * foldAmount / fc, band: K.foldBand / fc, rollW: K.foldRoll / fc,
    brs: new Map(), prim: [], landX: NaN, landY: NaN, land: 0, raw: { X: 0, Y: 0 }, fcells: new Map(), fLastKey: NaN, fLast: null, pr: { f: 0, fp: 0 },
    warp: (params.warpIntensity ?? 0) * 0.1,
    bins: new Map(), nodes: new Map(), lastKey: NaN, lastList: null, maxReachR: 0, nSites: 0,
    out: { px: 0, py: 0, up: 0, up2: 0, down: 0, shrink: 0, cv: 0, nx: 1, ny: 0, m: 0 }, skin: { qx: 0, qy: 0, foldH: 0, down: 0 },
  };
  return c;
}

// the mirrored pattern coordinates of a raw pattern point: a TRUE mirror about the Symmetry axis (distance from the axis,
// not the app's 2x fold), so the folds and the size field keep their size whatever the Symmetry
function foldX(c, X) { return c.fx ? Math.abs(X - c.mx * c.aspect * c.scale) : X; }
function foldY(c, Y) { return c.fy ? Math.abs(Y - c.my * c.scale) : Y; }

// ── the folds ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// A BRANCHING hierarchy of creases, laid out in the fold frame (al = along Fold Direction, ac = across it):
//  level 0: big folds, endless, one every K.foldSpacing across, each wandering gently (a graph ac = f(al));
//  level 1: branches that leave a big fold at an angle, bend a little and taper out;
//  level 2: wrinkles that leave a branch the same way.
// Each crease is a graph in its own frame (s along, v across), so "the distance to the crease" d = (v - f(s)) / sqrt(1 + f'^2)
// is a smooth function of the point everywhere (no nearest-point search, no medial axis), and its strength w(s) is a
// smooth function too: 0 behind the junction, full a short way out (so the branch's crease runs out of its parent's: a
// Y, never a T), tapering to 0 at the tip (a branch's roll swells more slowly: it grows out of the parent's flank). Every effect of a crease (relief, push, shrink) is cut off by a smooth
// window at K.win1 roll widths: a crease has compact support, and everything a point feels is a sum / soft maximum of
// smooth compact terms.
const LVW = [1, 0.8, 0.55];  // per level: width of the roll / pit / squeeze zone
const LVD = [1, 0.92, 0.7];  // ... depth of the relief and strength of the squeeze
const LVS = [1, 0.92, 0.7];  // ... how much it shrinks the scales
// the big fold i at al: where it is (f) and its slope (fp)
function primaryAt(c, i, al, o) {
  let P = c.prim[i + 4096];
  if (!P) { // two sine waves with the fold's own phases and wavelengths: a gentle wander with an exact slope
    const k = 6.2832 * K.foldWanderF / c.fs;
    P = { c0: (i + (hash(c.fp, i, 0, 21) - 0.5) * K.foldJit) * c.P, k1: k * (0.8 + 0.4 * hash(c.fp, i, 0, 25)), p1: hash(c.fp, i, 0, 26) * 6.2832,
      k2: k * (1.7 + 0.6 * hash(c.fp, i, 0, 27)), p2: hash(c.fp, i, 0, 28) * 6.2832, A: K.foldWander * c.P };
    c.prim[i + 4096] = P;
  }
  const a1 = al * P.k1 + P.p1, a2 = al * P.k2 + P.p2;
  o.f = P.c0 + P.A * (Math.sin(a1) + 0.45 * Math.sin(a2));
  o.fp = P.A * (P.k1 * Math.cos(a1) + 0.45 * P.k2 * Math.cos(a2));
  return o;
}
function mkBranch(c, lv, al0, ac0, tx, ty, L, parent, i, j, k) {
  const h = (n) => hash(c.fp, i * 131 + j * 7 + k, j - i * 17, 40 + n);
  const side = h(1) < 0.5 ? -1 : 1, beta = (K.brA0 + (K.brA1 - K.brA0) * h(2)) * Math.PI / 180 * side;
  const cs = Math.cos(beta), sn = Math.sin(beta), ux = tx * cs - ty * sn, uy = tx * sn + ty * cs;
  const B = { lv, al0, ac0, ux, uy, L, kap: (h(3) - 0.5) * 0.6 - side * 0.2, sd: h(4) < 0.5 ? -1 : 1, ws: LVW[lv], dp: LVD[lv], sh: LVS[lv],
    din: K.brIn * c.fs * (parent ? parent.ws : 1), s0: 0.05 * c.fs, R: 0 };
  B.R = Math.abs(B.kap) * L * 0.5 + K.win1 * c.rollW * B.ws; // the strip's half width: its bend + its reach
  return B;
}
/** The branches (and their wrinkles) that leave big fold i in its cell j: an array, cached. */
function branchesOf(c, i, j) {
  const key = siteKey(i, j);
  let list = c.brs.get(key);
  if (list) return list;
  list = [];
  const b = c.branching, h = (n) => hash(c.fp, i * 131 + j, i, 30 + n);
  if (h(0) < 1.15 * b) {
    const al0 = (j + 0.15 + 0.7 * h(1)) * K.brEvery * c.fs, pr = primaryAt(c, i, al0, c.pr), head = h(2) < 0.5 ? -1 : 1;
    const inv = head / Math.sqrt(1 + pr.fp * pr.fp);
    const B = mkBranch(c, 1, al0, pr.f, inv, pr.fp * inv, (K.brL0 + (K.brL1 - K.brL0) * h(3)) * c.fs * (0.6 + 0.4 * b), null, i, j, 0);
    list.push(B);
    for (let k = 1; k <= 2; k++) if (h(3 + k) < (b - 0.35) / 0.65) { // wrinkles: only at higher Fold Branching
      const st = (k === 1 ? 0.25 : 0.55) * B.L + 0.15 * B.L * h(5 + k), fv = 0.5 * B.kap * st * st / B.L, fp = B.kap * st / B.L, iv = 1 / Math.sqrt(1 + fp * fp);
      const tx = (B.ux - fp * B.uy) * iv, ty = (B.uy + fp * B.ux) * iv; // the branch's tangent there
      list.push(mkBranch(c, 2, B.al0 + B.ux * st - B.uy * fv, B.ac0 + B.uy * st + B.ux * fv, tx, ty, (0.3 + 0.25 * h(7 + k)) * B.L, B, i, j, k));
    }
  }
  c.brs.set(key, list);
  return list;
}
/** The branches that can reach fold-frame cell (gx, gy). */
function foldCell(c, gx, gy) {
  const key = siteKey(gx, gy);
  let list = c.fcells.get(key);
  if (list) return list;
  list = [];
  const CS = 0.3 * c.fs, mx = (gx + 0.5) * CS, my = (gy + 0.5) * CS, hd = CS * 0.70711, Lc = K.brEvery * c.fs;
  const i0 = Math.round(my / c.P), j0 = Math.floor(mx / Lc);
  for (let i = i0 - 3; i <= i0 + 3; i++) for (let j = j0 - 6; j <= j0 + 6; j++) {
    const brs = branchesOf(c, i, j);
    for (let q = 0; q < brs.length; q++) { // the branch's strip (its length x its reach to both sides) against the cell's circle
      const B = brs[q], rx = mx - B.al0, ry = my - B.ac0, sc = rx * B.ux + ry * B.uy, vc = -rx * B.uy + ry * B.ux;
      if (sc > -B.s0 - hd && sc < B.L + hd && Math.abs(vc) < B.R + hd) list.push(B);
    }
  }
  c.fcells.set(key, list);
  return list;
}
// one crease's effect at signed distance d (roll side positive), strength w (wr for its roll), width scale ws, unit normal (nx, ny)
function addCrease(c, o, d, w, wr, ws, dp, sh, nx, ny, wrinkle) {
  const rollW = c.rollW * ws, dr = d / rollW, adr = dr < 0 ? -dr : dr;
  if (adr >= K.win1 || w <= 0) return;
  const win = adr <= K.win0 ? 1 : 1 - sstep((adr - K.win0) / (K.win1 - K.win0));
  const tt = d / (c.band * ws), g = Math.exp(-0.5 * tt * tt), k = dp * w * win;
  // the push toward the crease is LOCAL to it (tt * exp(-tt^2 / 2): squeeze on the line, the same length given back on
  // its two flanks, nothing farther out); a narrower crease pushes less far, so the squeeze ratio only follows its depth
  // (a branch's push swells as slowly as its roll, and a wrinkle has none: pushes from several creases meeting at a
  // junction would otherwise pull the scales there into a pinwheel of wedges)
  const kp = wrinkle ? 0 : dp * wr * win, pk = c.push * ws * kp * tt * g;
  o.px += pk * nx; o.py += pk * ny;
  const cv = c.push / c.band * kp * (1 - tt * tt) * g;
  if (Math.abs(cv) > Math.abs(o.cv)) { o.cv = cv; o.nx = nx; o.ny = ny; }
  // the relief: a skin roll lapping over the skin beside it: a narrow pit on the crease line, the roll on its positive side
  const sp = 0.5 * (dr + Math.sqrt(dr * dr + 0.04)); // smooth positive part
  let up = dp * wr * win * sp * Math.exp(1 - sp), down = c.pit * k * Math.exp(-c.pitK * dr * dr);
  up *= up; down *= down; if (wrinkle) o.up2 += up * up; else o.up += up * up; o.down += down * down;
  let s2 = sh * w * win * Math.exp(-0.6 * tt * tt); s2 *= s2; o.shrink += s2 * s2;
}
/** The folds at a RAW pattern point: the push (raw-space vector, per unit fold mask), the relief parts (up / down, soft
 *  maxima over the creases), the scale shrink, the strongest squeeze (cv, with its direction) and the fold mask m.
 *  Read on the mirrored coordinates, the vectors' signs put back, so it all mirrors. */
function foldsAt(c, X, Y, o) {
  const xf = foldX(c, X), yf = foldY(c, Y);
  const al = xf * c.cfd + yf * c.sfd, ac = -xf * c.sfd + yf * c.cfd;
  o.px = 0; o.py = 0; o.up = 0; o.up2 = 0; o.down = 0; o.shrink = 0; o.cv = 0; o.nx = 1; o.ny = 0;
  // big folds
  const i0 = Math.round(ac / c.P), reachP = (0.5 * K.foldJit + 1.45 * K.foldWander) * c.P + K.win1 * c.rollW, pr = c.pr;
  for (let i = i0 - 1; i <= i0 + 1; i++) {
    const far = ac - i * c.P;
    if (far > reachP || far < -reachP) continue;
    primaryAt(c, i, al, pr);
    const inv = 1 / Math.sqrt(1 + pr.fp * pr.fp);
    addCrease(c, o, (ac - pr.f) * inv, 1, 1, 1, 1, 1, -pr.fp * inv, inv, false);
  }
  // branches + wrinkles
  if (c.branching > 0) {
    const CS = 0.3 * c.fs, gx = Math.floor(al / CS), gy = Math.floor(ac / CS), key = siteKey(gx, gy);
    let list = c.fLast;
    if (key !== c.fLastKey) { list = c.fLast = foldCell(c, gx, gy); c.fLastKey = key; }
    for (let q = 0; q < list.length; q++) {
      const B = list[q], rx = al - B.al0, ry = ac - B.ac0, s = rx * B.ux + ry * B.uy;
      if (s <= -B.s0 || s >= B.L) continue;
      const taper = sstep((B.L - s) / (K.brTaper * B.L)), fp = B.kap * s / B.L, inv = B.sd / Math.sqrt(1 + fp * fp);
      const d = (-rx * B.uy + ry * B.ux - 0.5 * B.kap * s * s / B.L) * inv;
      addCrease(c, o, d, taper * sstep((s + B.s0) / B.din), taper * sstep((s + B.s0) / (0.25 * B.L)), B.ws * (0.55 + 0.45 * taper), B.dp, B.sh, (-fp * B.ux - B.uy) * inv, (-fp * B.uy + B.ux) * inv, B.lv === 2);
    }
  }
  o.up = Math.sqrt(Math.sqrt(o.up)); o.up2 = Math.sqrt(Math.sqrt(o.up2)); o.down = Math.sqrt(Math.sqrt(o.down)); o.shrink = Math.sqrt(Math.sqrt(o.shrink));
  // fold frame -> mirrored xy -> raw xy
  let px = o.px * c.cfd - o.py * c.sfd, py = o.px * c.sfd + o.py * c.cfd, nx = o.nx * c.cfd - o.ny * c.sfd, ny = o.nx * c.sfd + o.ny * c.cfd;
  if (c.fx && X < c.mx * c.aspect * c.scale) { px = -px; nx = -nx; }
  if (c.fy && Y < c.my * c.scale) { py = -py; ny = -ny; }
  o.px = px; o.py = py; o.nx = nx; o.ny = ny;
  o.m = 0.55 + 0.45 * sstep(c.noiseWarp.noise2(xf * 0.31 + 91.7, yf * 0.31 + 57.1) * 1.6 + 0.5); // some parts of the skin fold more
  return o;
}

// ── scale centres ─────────────────────────────────────────────────────────────────────────────────────────────────────
const siteKey = (i, j) => (i + 32768) * 65536 + (j + 32768);
// The size field: the octaves E the skin's scale spacing is above (+) or below (-) the average, at a node of the bin
// grid. Read on the mirrored coordinates (so it mirrors); smaller along a crease.
function sizeNode(c, i, j) {
  const key = siteKey(i, j);
  let E = c.nodes.get(key);
  if (E !== undefined) return E;
  const x = i * c.BS, y = j * c.BS;
  E = 0;
  if (c.sizeVar > 0) E = c.sizeVar * K.sizeOct * Math.tanh(-K.sizeGain * c.noiseWarp.noise2(foldX(c, x) * K.sizeFreq + 40.7, foldY(c, y) * K.sizeFreq + 9.3));
  if (c.foldAmount > 0) {
    const fo = foldsAt(c, x, y, c.out);
    E -= K.foldSmall * c.foldAmount * fo.m * fo.shrink;
  }
  c.nodes.set(key, E);
  return E;
}
/** The bin (bx, by) and its candidates (a jittered grid, each with its Poisson radius + priority).
 *  The spacing inside a bin is the bilinear blend of the size field at its four corners (a smooth field needs no more,
 *  and the largest radius in a bin is then known from its corners alone), never under the carvable floor. */
function binAt(c, bx, by) {
  const key = siteKey(bx, by);
  let bin = c.bins.get(key);
  if (bin) return bin;
  const e00 = sizeNode(c, bx, by), e10 = sizeNode(c, bx + 1, by), e01 = sizeNode(c, bx, by + 1), e11 = sizeNode(c, bx + 1, by + 1);
  bin = { bx, by, nb: null, e00, e10, e01, e11, rB: Math.max(c.sFloor, c.a * Math.pow(2, Math.max(e00, e10, e01, e11))) / K.pack, cands: null, sites: null, list: null };
  c.bins.set(key, bin);
  return bin;
}
function candsOf(c, bx, by) {
  const bin = binAt(c, bx, by);
  if (bin.cands) return bin.cands;
  // as many candidates as the smallest radius in the bin needs (K.candPer per radius): a field of big scales has few
  const rMin = Math.max(c.sFloor, c.a * Math.pow(2, Math.min(bin.e00, bin.e10, bin.e01, bin.e11))) / K.pack;
  const N = Math.max(1, Math.ceil(c.BS * K.candPer / rMin - 1e-9)), cands = bin.cands = new Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const ci = bx * 64 + i, cj = by * 64 + j;
    const fu = (i + hash(c.fp, ci, cj, 5)) / N, fv = (j + hash(c.fp, ci, cj, 7)) / N;
    const x = (bx + fu) * c.BS, y = (by + fv) * c.BS;
    const sp = c.a * Math.pow(2, (bin.e00 * (1 - fu) + bin.e10 * fu) * (1 - fv) + (bin.e01 * (1 - fu) + bin.e11 * fu) * fv);
    cands[j * N + i] = { bin, ci, cj, x, y, r: (sp > c.sFloor ? sp : c.sFloor) / K.pack, pri: hash(c.fp, ci, cj, 3), acc: -1, fil: -1, near: false, lv: 0, px: [x], py: [y], built: false };
  }
  return cands;
}
// Is the candidate a scale centre? Yes when no centre of higher priority lies within the mean of the two radii.
// (The recursion only ever goes up in priority, so it ends, and the answer does not depend on who is asked first.)
// The filler pass (fill = true): a maximal Poisson-disk set still leaves a few holes almost one radius wide, and a ring
// of scales around such a hole makes a pinwheel of wedges. A candidate that is farther than K.fill x the mean radius
// from every centre of the first pass (and from every higher-priority filler) is a centre too: a scale in the hole.
// (The filler measures against the SMALLER of the two radii: a pocket of bigger scales ringed by small ones is a hole too.)
const nearOf = (ex, ey, rm) => ex * ex + ey * ey < rm * rm * K.fill * K.fill;
function centre(c, a, fill) {
  if (a.acc === 1) return true;
  if (fill) { if (a.fil >= 0) return a.fil === 1; if (centre(c, a, false)) return true; if (a.near) { a.fil = 0; return false; } }
  else if (a.acc === 0) return false;
  const BS = c.BS, r = a.r, f = fill ? K.fill * 0.5 : 0.5;
  // the bins near enough to hold a conflicting candidate (the bin's own neighbour list, cut down by each bin's largest radius)
  const home = a.bin;
  let nb = home.nb;
  if (!nb) {
    nb = home.nb = [];
    const R = Math.ceil((home.rB + c.rMax) * 0.5 / BS);
    for (let by = home.by - R; by <= home.by + R; by++) for (let bx = home.bx - R; bx <= home.bx + R; bx++) nb.push(binAt(c, bx, by));
  }
  for (let pass = 0; pass < 2; pass++) { // the centres already known first: most candidates are refused with no recursion
    for (let m = 0; m < nb.length; m++) {
      const bin = nb[m], x0 = bin.bx * BS, y0 = bin.by * BS;
      const ddx = a.x < x0 ? x0 - a.x : a.x > x0 + BS ? a.x - x0 - BS : 0;
      const ddy = a.y < y0 ? y0 - a.y : a.y > y0 + BS ? a.y - y0 - BS : 0, lim = (r + bin.rB) * f;
      if (ddx * ddx + ddy * ddy >= lim * lim) continue; // no candidate of that bin is near enough
      const cands = bin.cands || candsOf(c, bin.bx, bin.by);
      for (let q = 0; q < cands.length; q++) {
        const b = cands[q];
        if (b === a) continue;
        const ex = b.x - a.x, ey = b.y - a.y, rr = fill ? K.fill * (b.r < r ? b.r : r) : (b.r + r) * f;
        if (ex * ex + ey * ey >= rr * rr) continue;
        if (b.acc === 1) { if (fill) a.fil = 0; else { a.acc = 0; a.near = nearOf(ex, ey, b.r < r ? b.r : r); } return false; }
        if (pass === 0) continue;
        if (!fill) { if (b.pri > a.pri && b.acc !== 0 && centre(c, b, false)) { a.acc = 0; a.near = nearOf(ex, ey, b.r < r ? b.r : r); return false; } }
        else if (centre(c, b, false) || (b.pri > a.pri && b.fil !== 0 && centre(c, b, true))) { a.fil = 0; return false; }
      }
    }
  }
  if (fill) a.fil = 1; else a.acc = 1;
  c.nSites++;
  return true;
}
/** The scale centres whose candidate lies in bin (bx, by). */
function sitesOf(c, bx, by) {
  const bin = binAt(c, bx, by);
  if (bin.sites) return bin.sites;
  const out = [], cands = candsOf(c, bx, by);
  for (let q = 0; q < cands.length; q++) if (centre(c, cands[q], true)) out.push(cands[q]);
  return bin.sites = out;
}

// clip the convex polygon (px, py) to n . p <= o; returns true when it cut something
function clip(poly, nx, ny, o) {
  const px = poly.x, py = poly.y, N = px.length;
  let any = false;
  for (let k = 0; k < N; k++) if (px[k] * nx + py[k] * ny > o + 1e-12) { any = true; break; }
  if (!any) return false;
  const ox = [], oy = [];
  for (let k = 0; k < N; k++) {
    const k2 = (k + 1) % N;
    const d1 = px[k] * nx + py[k] * ny - o, d2 = px[k2] * nx + py[k2] * ny - o;
    if (d1 <= 0) { ox.push(px[k]); oy.push(py[k]); }
    if ((d1 < 0 && d2 > 0) || (d1 > 0 && d2 < 0)) { const t = d1 / (d1 - d2); ox.push(px[k] + (px[k2] - px[k]) * t); oy.push(py[k] + (py[k2] - py[k]) * t); }
  }
  poly.x = ox; poly.y = oy;
  return true;
}

/** The Voronoi cell of centre a among the centres at Lloyd level k (exact: bins ring by ring until no farther centre
 *  can cut it; a centre at level k is never farther than k * move * its radius from its candidate). */
function voro(c, a, k, planes) {
  const ax = a.px[k], ay = a.py[k], R0 = 3 * a.r, BS = c.BS, mu = k * K.move;
  const poly = { x: [ax - R0, ax + R0, ax + R0, ax - R0], y: [ay - R0, ay - R0, ay + R0, ay + R0] };
  let vr = R0 * Math.SQRT2;
  const abx = Math.floor(a.x / BS), aby = Math.floor(a.y / BS);
  for (let ring = 0; ring < 400; ring++) {
    for (let by = aby - ring; by <= aby + ring; by++) {
      const edge = by === aby - ring || by === aby + ring;
      for (let bx = abx - ring; bx <= abx + ring; bx += edge ? 1 : Math.max(1, 2 * ring)) {
        if (ring > 0) { // a bin too far for any of its centres to cut the cell is not even opened
          const ddx = a.x < bx * BS ? bx * BS - a.x : a.x > (bx + 1) * BS ? a.x - (bx + 1) * BS : 0;
          const ddy = a.y < by * BS ? by * BS - a.y : a.y > (by + 1) * BS ? a.y - (by + 1) * BS : 0, lim = 2 * vr + mu * (a.r + binAt(c, bx, by).rB);
          if (ddx * ddx + ddy * ddy > lim * lim) continue;
        }
        const sites = sitesOf(c, bx, by);
        for (let q = 0; q < sites.length; q++) {
          const b = sites[q];
          if (b === a) continue;
          const e0x = b.x - a.x, e0y = b.y - a.y, lim = 2 * vr + mu * (a.r + b.r);
          if (e0x * e0x + e0y * e0y > lim * lim) continue;
          if (b.lv < k) relax(c, b, k);
          const ex = b.px[k] - ax, ey = b.py[k] - ay, L = Math.sqrt(ex * ex + ey * ey);
          if (L < 1e-12) continue;
          const nx = ex / L, ny = ey / L, o = nx * (ax + b.px[k]) * 0.5 + ny * (ay + b.py[k]) * 0.5;
          if (clip(poly, nx, ny, o)) {
            if (planes) { planes.nx.push(nx); planes.ny.push(ny); planes.o.push(o); }
            let v2 = 0;
            for (let m = 0; m < poly.x.length; m++) { const vx = poly.x[m] - ax, vy = poly.y[m] - ay; v2 = Math.max(v2, vx * vx + vy * vy); }
            vr = Math.sqrt(v2);
          }
        }
      }
    }
    if (ring * BS - mu * (a.r + c.rMax) > 2 * vr) break; // no centre in a farther bin can cut the cell
  }
  return poly;
}
// Lloyd: bring centre b up to level k (each pass: to the centroid of its cell among the previous level's centres)
function relax(c, b, k) {
  for (let l = b.lv; l < k; l++) {
    const poly = voro(c, b, l, null), P = poly.x.length;
    let cx = 0, cy = 0, area = 0;
    for (let m = 0; m < P; m++) { const m2 = (m + 1) % P, w = poly.x[m] * poly.y[m2] - poly.x[m2] * poly.y[m]; area += w; cx += (poly.x[m] + poly.x[m2]) * w; cy += (poly.y[m] + poly.y[m2]) * w; }
    let mx = cx / (3 * area) - b.px[l], my = cy / (3 * area) - b.py[l];
    const ml = Math.sqrt(mx * mx + my * my), cap = K.move * b.r;
    if (ml > cap) { mx *= cap / ml; my *= cap / ml; }
    b.px[l + 1] = b.px[l] + mx; b.py[l + 1] = b.py[l] + my; b.lv = l + 1;
  }
}

/** Build a centre's scale: its final Voronoi cell, the outline half-planes (inset by the joint) and its per-scale
 *  numbers. Cached on the centre. */
function buildSite(c, s) {
  if (s.lv < K.lloyd) relax(c, s, K.lloyd);
  const pl = { nx: [], ny: [], o: [] };
  const poly = voro(c, s, K.lloyd, pl);
  const nxs = pl.nx, nys = pl.ny, os = pl.o, af = c.g;
  s.fx = s.px[K.lloyd]; s.fy = s.py[K.lloyd];
  // keep only the planes that still bound the final polygon (an early cut can be made redundant by a nearer site)
  const M = nxs.length, P = poly.x.length;
  let rho = Infinity, cx = 0, cy = 0, area = 0;
  for (let k = 0; k < P; k++) { // centroid
    const k2 = (k + 1) % P, w = poly.x[k] * poly.y[k2] - poly.x[k2] * poly.y[k];
    area += w; cx += (poly.x[k] + poly.x[k2]) * w; cy += (poly.y[k] + poly.y[k2]) * w;
  }
  cx /= 3 * area; cy /= 3 * area;
  const keep = [];
  for (let m = 0; m < M; m++) {
    let on = false;
    for (let k = 0; k < P && !on; k++) if (Math.abs(poly.x[k] * nxs[m] + poly.y[k] * nys[m] - os[m]) < 1e-9 * af + 1e-12) on = true;
    if (on) { keep.push(m); rho = Math.min(rho, os[m] - nxs[m] * cx - nys[m] * cy); }
  }
  // the fold at the scale: how much the skin is compressed here and across which direction (for board-space widths)
  const fo = foldsAt(c, s.fx, s.fy, c.out);
  const comp = Math.max(0.6, 1 + fo.cv * fo.m), ghx = fo.nx, ghy = fo.ny;
  const n = keep.length;
  const pnx = new Float64Array(n), pny = new Float64Array(n), po = new Float64Array(n);
  const O = c.overlap;
  for (let q = 0; q < n; q++) {
    const m = keep[q], nx = nxs[m], ny = nys[m];
    const across = nx * ghx + ny * ghy;
    const wide = 1 + (comp - 1) * across * across; // q-space width of a board-space length across this edge
    // Overlap: the joint shifts under the front lip (a front edge is inset less, the rear edge it faces is inset more by
    // the same length), so the joint keeps its full width all along the edge and no outline ever crosses a joint.
    const front = nx * c.dx + ny * c.dy;
    pnx[q] = nx; pny[q] = ny; po[q] = os[m] - c.joint * 0.5 * wide * (1 - O * K.lip * front);
  }
  let reach = 0;
  for (let k = 0; k < P; k++) { const ex = poly.x[k] - cx, ey = poly.y[k] - cy; reach = Math.max(reach, ex * ex + ey * ey); }
  s.n = n; s.pnx = pnx; s.pny = pny; s.po = po;
  s.cx = cx; s.cy = cy; s.rho = rho; s.reach2 = reach; s.comp = comp;
  const rr = (Math.sqrt(reach) + Math.sqrt((cx - s.x) * (cx - s.x) + (cy - s.y) * (cy - s.y))) / s.r;
  if (rr > c.maxReachR) c.maxReachR = rr;
  s.k = K.roundK / rho;
  s.wall = K.wall * Math.sqrt(comp);
  s.eC = 0; s.eC = Math.max(1e-9, edgeOf(s, cx, cy)); // the outline distance at the centre: the dome's full height is there
  // board-space dome radius -> too small to carve fades out (never a sub-sample bump)
  // The crease pit under the scale: the mean over its footprint (centre + 6 points at 0.6 of its inradius), read where
  // those points are on the board (one step back through the fold push). The scale sinks by this much as one piece.
  let sink = 0;
  if (c.foldAmount > 0) for (let k = 0; k < 7; k++) {
    const a = k * 1.0472, rr = k === 6 ? 0 : 0.6 * rho, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    const f = foldsAt(c, x, y, c.out), g = foldsAt(c, x - f.px * f.m, y - f.py * f.m, c.out);
    sink += g.m * g.down;
  }
  s.sink = c.foldAmount * sink / 7;
  s.amp = sstep((s.eC / Math.sqrt(comp) - K.minR) / (K.fadeR - K.minR)) * (0.86 + 0.14 * hash(c.fp, s.ci, s.cj, 11));
  s.len = rho;
  const nf = 2 * Math.PI * 0.7 * rho / K.striWave;
  s.striN = Math.round(nf); s.striWl = 2 * Math.PI * rho / (Math.max(1, s.striN) * Math.sqrt(comp)); s.striAmp = sstep((nf - 7) / 4); s.striPh = hash(c.fp, s.ci, s.cj, 13) * 6.2832; s.striPh2 = hash(c.fp, s.ci, s.cj, 17) * 6.2832;
  s.keelW = Math.max(0.03, 0.13 * rho); s.keelAmp = sstep((rho - 0.04) / 0.05);
  s.built = true;
}

// soft minimum over the scale's outline half-planes of the inside distance (<= 0: outside)
function edgeOf(s, x, y) {
  const k = s.k, pnx = s.pnx, pny = s.pny, po = s.po;
  let sum = 0;
  for (let q = 0; q < s.n; q++) {
    const e = po[q] - pnx[q] * x - pny[q] * y;
    if (e <= 0) return 0;
    sum += Math.exp(-k * e);
  }
  const e = -Math.log(sum) / k;
  return e > 0 ? e : 0;
}

/** The scales that can reach any point of bin (bx, by). */
function listOf(c, bx, by) {
  const bin = binAt(c, bx, by);
  if (bin.list) return bin.list;
  const list = [], BS = c.BS, hd = BS * 0.70711 + 1e-9, kk = K.reachK;
  const mx = (bx + 0.5) * BS, my = (by + 0.5) * BS;
  const R = Math.ceil((hd + kk * c.rMax) / BS) + 1;
  for (let j = by - R; j <= by + R; j++) for (let i = bx - R; i <= bx + R; i++) {
    const far = 2 * hd + kk * binAt(c, i, j).rB, bxd = (i - bx) * BS, byd = (j - by) * BS;
    if (bxd * bxd + byd * byd > far * far) continue; // no centre in that bin can reach this one
    const sites = sitesOf(c, i, j);
    for (let q = 0; q < sites.length; q++) {
      const s = sites[q];
      let ex = s.x - mx, ey = s.y - my, lim = hd + kk * s.r;
      if (ex * ex + ey * ey > lim * lim) continue;
      if (!s.built) buildSite(c, s);
      ex = s.cx - mx; ey = s.cy - my; lim = hd + Math.sqrt(s.reach2);
      if (ex * ex + ey * ey <= lim * lim) list.push(s);
    }
  }
  return bin.list = list;
}

/** The skin map at a raw pattern point: q (where the point lands on the scale lattice) and the fold relief there. */
function skinPoint(c, X, Y, o) {
  const aspect = c.aspect, scale = c.scale;
  let qx = X, qy = Y, foldH = 0, down = 0;
  if (c.foldAmount > 0) {
    const fo = foldsAt(c, X, Y, c.out);
    let px = fo.px * fo.m, py = fo.py * fo.m;
    // across a mirror line the push eases to 0 on the line (it would otherwise jump there: its direction flips)
    if (c.fx) px *= sstep(Math.abs(X - c.mx * aspect * scale) / 0.25);
    if (c.fy) py *= sstep(Math.abs(Y - c.my * scale) / 0.25);
    qx += px; qy += py;
    down = c.foldAmount * fo.m * fo.down;
    foldH = c.foldAmount * fo.m * K.foldRollH * fo.up2 - down; // the wrinkles' small rolls stay in the texture
    c.landX = X; c.landY = Y; c.land = c.foldAmount * fo.m * K.foldRollH * fo.up; // the roll here: terrain.land's value
  }
  if (c.warp > 0) {
    const nw = c.noiseWarp;
    qx += nw.noise2(X * 0.45 + 3.1, Y * 0.45 + 8.7) * c.warp;
    qy += nw.noise2(X * 0.45 + 11.9, Y * 0.45 + 1.3) * c.warp;
  }
  o.qx = qx; o.qy = qy; o.foldH = foldH; o.down = down;
  return o;
}
/** Lab probe (not part of the mode contract): the skin map for a params / noiseRefs pair, to measure that it never folds over. */
export const probeStat = (params, noiseRefs, aspect) => { const c = ctxOf(params, noiseRefs, aspect); return { maxReachR: c.maxReachR, sites: c.nSites, g: c.g, rMax: c.rMax }; };
export const probeSkin = (X, Y, aspect, params, noiseRefs) => { const o = skinPoint(ctxOf(params, noiseRefs, aspect), X, Y, {}); return [o.qx, o.qy, o.foldH]; };

// the raw (unfolded) pattern point: under Symmetry the tiling and the folds are laid on the unfolded board
function rawPoint(c, su, sv, aspect, params, noiseRefs, o) {
  let zu = su, zv = sv;
  if ((c.fx || c.fy) && typeof noiseRefs.rawU === 'number') {
    const zoom = params.mapZoom || 1;
    zu = 0.5 + (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom;
    zv = 0.5 + (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom;
  }
  o.X = zu * aspect * params.scale; o.Y = zv * params.scale;
  return o;
}

/** FILTER TERRAIN (design: docs/design/FILTER-TERRAIN-DESIGN.md on branch filter-terrain-design): the skin's broad body
 *  undulation -- the rolls of the big folds and of their branches (not the wrinkles') -- as a signed offset in the filter's value units. The app adds
 *  filterTerrain x land to fn before the valley / peak split; default 1 = the full folds, 0 = flat skin with the creases
 *  only. Same context and same fold layout as fn (a call right after fn at the same point reuses its value). */
function land(su, sv, aspect, params, noiseRefs) {
  const c = ctxOf(params, noiseRefs, aspect);
  if (!(c.foldAmount > 0)) return 0;
  const p = rawPoint(c, su, sv, aspect, params, noiseRefs, c.raw);
  if (p.X === c.landX && p.Y === c.landY) return c.land;
  const fo = foldsAt(c, p.X, p.Y, c.out);
  return c.foldAmount * fo.m * K.foldRollH * fo.up;
}
export const terrain = Object.freeze({ kind: 'own', default: 1, land });

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const c = ctxOf(params, noiseRefs, aspect);
  const scale = params.scale;
  const X = rawPoint(c, su, sv, aspect, params, noiseRefs, c.raw).X, Y = c.raw.Y;

  // ── 1. the skin: folds (mirrored big shape) push the lattice toward the creases; the app's Warp bends the rows ──
  const sk = skinPoint(c, X, Y, c.skin);
  const qx = sk.qx, qy = sk.qy, foldH = sk.foldH, down = sk.down;

  // ── 2. the scales that can cover this point ──
  const bi = Math.floor(qx / c.BS), bj = Math.floor(qy / c.BS);
  const bkey = siteKey(bi, bj);
  let list = c.lastList;
  if (bkey !== c.lastKey) { list = c.lastList = listOf(c, bi, bj); c.lastKey = bkey; }

  // ── 3. the surface: the highest scale here ──
  let S = 0;
  const O = c.overlap, domeH = c.domeH;
  for (let q = 0; q < list.length; q++) {
    const s = list[q];
    const rx = qx - s.cx, ry = qy - s.cy;
    if (rx * rx + ry * ry > s.reach2 || s.amp <= 0) continue;
    const e = edgeOf(s, qx, qy);
    if (e <= 0) continue;
    const t = e / s.eC, u = t >= 1 ? 0 : 1 - t;
    const wall = sstep(e / s.wall);
    let body = K.plate * wall + domeH * (1 - u * u); // a flat plate + a round cap over the whole scale
    const along = rx * c.dx + ry * c.dy;
    if (c.keel > 0 && s.keelAmp > 0) {
      const xp = (-rx * c.dy + ry * c.dx) / s.keelW;
      body += c.keel * 0.75 * s.keelAmp * Math.exp(-xp * xp) * sstep(e / (0.3 * s.eC)) * sstep(along / s.len * 1.2 + 1.1); // fades on the tucked rear
    }
    if (c.stri > 0 && s.striAmp > 0) {
      const rr = Math.sqrt(rx * rx + ry * ry) / s.rho;
      const fadeIn = sstep((rr * s.striWl - K.striMin) / K.striMin); // the groove spacing here, in board space
      if (fadeIn > 0) {
        const th = Math.atan2(ry, rx);
        body += c.stri * 0.11 * s.striAmp * fadeIn * sstep(e / (0.3 * s.eC)) * Math.cos(s.striN * th + s.striPh + 0.9 * Math.sin(2 * th + s.striPh2));
      }
    }
    let h = body * s.amp;
    if (O > 0) h *= 1 - c.tilt * (1 - sstep((along / s.len + 1.15) / 2.15)); // the rear sits low, beside the next scale's lip
    h = K.relief * h + wall * (down - s.sink); // the scale's own sink in place of the pit under this point
    if (h > S) S = h;
  }
  return K.base + S + foldH;
};
