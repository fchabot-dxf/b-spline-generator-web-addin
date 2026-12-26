/**
 * Reptile Scales (Filter Lab prototype) -- a full-board reptile skin: domed scales with thin joints, from a flat mosaic
 * to overlapping roof-tile rows, three scale sizes that grade into each other (big / medium / granular), optional keels
 * and radial grain, and skin folds (a roll lapping over a crease) that the scales ride on and shrink into.
 *
 * How it is built (all in "pattern units": X = u * aspect * scale, Y = v * scale, the app's usual filter space):
 *  1. THE SKIN is bent first: q = p + fold push + warp (skinPoint). The fold push moves the lattice TOWARD each crease
 *     line, so the scales along a crease are narrower across it, with no cut cell: the push is a continuous map, local
 *     to the crease, and measured never to fold over (det(dq/dp) > 0.3 at every setting).
 *  2. THE TILING is a Voronoi diagram of a point set on a triangular lattice in q. The lattice has three nested
 *     levels (spacing 2a, a, a/2: each level's points contain the coarser level's; a finer point is the midpoint of a
 *     coarser edge). A big-lattice point is always there; a finer point is there when it and both ends of its edge ask
 *     for its level (the size field, plus the creases, read at the points themselves). The size field only ever decides
 *     "is this point there", and the diagram of whatever points are there is a real partition: no seam, no clipped
 *     cell, any size mix. Each point's cell is clipped ONCE (ring by ring until no farther point can cut it) and
 *     cached: its edges are exact, however many neighbours it has (a big scale ringed by granules has 12+).
 *  3. A SCALE is a height bump H_i(p) defined on the whole plane: 0 outside its outline, a wall, then a dome; the
 *     outline is the cell inset by half a joint, its corners rounded by a soft minimum over the edges (a rounded
 *     hexagon). With Overlap the front edges are pushed out over the scales in front and the top tilts up toward the
 *     front, so the rear tucks under the next row. The surface is max_i H_i over every scale that can reach the
 *     point (the search radius is the scales' own largest reach): a max of continuous bumps has no step.
 *  4. Joint and wall widths are set in BOARD space: an edge across a crease is widened in q by the fold compression at
 *     the scale, so a joint is never thinner on the wood than Joint Width; a scale too small to carve fades out, and
 *     the granular level is dropped altogether when Scale Size makes it too small.
 *  5. SYMMETRY: the big shape (folds, size field) is read on mirrored coordinates and mirrors; the tiling is laid on
 *     the UNFOLDED board (noiseRefs.rawU / rawV with the same pan + zoom as foldUV; the precedent is Mars v2's
 *     fissures), so no scale is cut in half along the mirror line. The fold push across the mirror line eases to 0 on
 *     the line, which keeps the bend continuous there.
 */
export const id = 'reptileScales';
export const label = 'Reptile Scales';
export const cMultiplier = 2.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-8 x 4x6 / 7x9 / 9x12 / 12x9 boards, the 0.5 / 99.5
// percentiles (min 0.30, max 0.93; every tweak at its max: min 0.26, max 1.14, never below 0)
export const nominalRange = [0.30, 0.87];

export const tweaks = [
  { key: 'scaleSize',     label: 'Scale Size',     default: 1.0,  min: 0.6, max: 2.5, step: 0.05, desc: 'Size of the medium scales (big ones are twice this, granular ones half)' },
  { key: 'sizeVariation', label: 'Size Variation', default: 0.85, min: 0.0, max: 1.0, step: 0.05, desc: '0 = one size everywhere, 1 = fields of big scales grading into granular skin' },
  { key: 'dome',          label: 'Dome',           default: 0.55, min: 0.0, max: 1.0, step: 0.05, desc: '0 = flat plates with rounded shoulders, 1 = full round domes' },
  { key: 'overlap',       label: 'Overlap',        default: 0.45, min: 0.0, max: 1.0, step: 0.05, desc: '0 = flat mosaic, 1 = roof-tile rows: each scale tilts up and covers the next' },
  { key: 'keel',          label: 'Keel',           default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'A ridge down the middle of each scale' },
  { key: 'radialGrain',   label: 'Radial Grain',   default: 0.3,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine grooves fanning out from each scale centre (big scales only)' },
  { key: 'jointWidth',    label: 'Joint Width',    default: 1.0,  min: 0.6, max: 2.5, step: 0.05, desc: 'Width of the grooves between scales' },
  { key: 'foldAmount',    label: 'Fold Amount',    default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'Skin folds: depth of the creases and how much the scales squeeze into them' },
  { key: 'foldSize',      label: 'Fold Size',      default: 1.0,  min: 0.5, max: 2.0, step: 0.05, desc: 'Width of the rolls between creases' },
  { key: 'foldDirection', label: 'Fold Direction', default: 25,   min: 0,   max: 180, step: 5,    desc: 'Direction the creases run (degrees)' },
  { key: 'surfaceGrain',  label: 'Surface Grain',  default: 0.25, min: 0.0, max: 1.0, step: 0.05, desc: 'Fine pitting on the scale tops' },
];

// ── declared constants (pattern units; at the default 4x6 in board, scale 3.7, 40 samples/in: 1 unit = 65 samples) ────
const K = Object.freeze({
  cell: 0.30,        // medium lattice spacing a at Scale Size 1 (19.5 samples = 0.49 in); fine = a/2, coarse = 2a
  joint: 0.034,      // joint width at Joint Width 1 (2.2 samples)
  wall: 0.040,       // the ramp from the joint floor up to the scale's shoulder (2.6 samples: no vertical wall)
  jitter: 0.13,      // site jitter, in units of the site's own level spacing (organic outlines)
  dither: 0.22,      // per-site noise on the level threshold: the width of a size transition
  sizeFreq: 0.33,    // size field: cycles per unit (about one swing across a board)
  rowAngle: 118,     // degrees: the direction the scales point (their free front edge); rows run across it
  roundK: 9,         // soft-min sharpness x inradius: corner rounding of the outline (lower = rounder)
  ext: 0.6,          // Overlap 1: the front edge reaches this x inradius over the scales in front
  tilt: 0.8,         // Overlap 1: the rear of a scale sits this share lower than its front
  foldFreq: 0.6,     // creases: noise cycles per unit across the folds at Fold Size 1
  foldAspect: 0.3,   // along / across frequency: how long the creases run
  foldBand: 0.16,    // half width of the zone where the scales are squeezed, in units of 1 / fold frequency (board space)
  foldRoll: 0.16,    // the roll beside a crease: distance from the crease line to the roll's crest, same units
  foldRollH: 0.42,   // filter-value height of that roll at Fold Amount 1
  foldSmall: 1.6,    // how far a crease pulls the size field toward small at Fold Amount 1 (the field spans about +-2)
  foldPit: 0.16,     // filter-value depth of the crease line itself
  foldPush: 0.07,    // the lattice push toward a crease at Fold Amount 1, in units of 1 / fold frequency: the scales in a
                     // crease are at most 1 + foldPush / foldBand = 1.44x narrower across it
  foldG0: 0.6,       // gradient (per noise unit) under which the push direction eases to 0 (no flip on a roll's crest)
  striWave: 0.075,   // radial grain: groove spacing at 0.7 of the scale's radius (4.9 samples)
  striMin: 0.028,    // a groove spacing under this is not drawn (1.8 samples); full depth from twice this
  grainFreq: 15,     // surface grain: cycles per unit (4.3 samples per cycle)
  base: 0.36, relief: 0.34, // filter value of the joint floor / height of a full scale above it
  minR: 0.02, fadeR: 0.045, granMin: 0.036, // a scale whose board-space dome radius is under minR is flat; full height from fadeR
});

const SQ3H = Math.sqrt(3) / 2;
const sstep = (x) => { const t = x <= 0 ? 0 : x >= 1 ? 1 : x; return t * t * (3 - 2 * t); };
function hashInt(x) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}
const hash = (fp, i, j, salt) => hashInt((Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(salt, 2246822519) + fp) | 0) / 4294967296;
// hex ring walk (axial coordinates on the 0 / 60 degree basis)
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

// ── the context: everything that is constant for one heightmap (one params object + one seeded noise) ────────────────
let CTX = null;
function sigOf(params, t) {
  return (t.scaleSize ?? 1) * 1.37 + (t.sizeVariation ?? 0.85) * 2.11 + (t.dome ?? 0.55) * 3.3 + (t.overlap ?? 0.45) * 5.7 + (t.keel ?? 0) * 7.1
    + (t.radialGrain ?? 0.3) * 11.3 + (t.jointWidth ?? 1) * 13.9 + (t.foldAmount ?? 0.6) * 17.7 + (t.foldSize ?? 1) * 19.1
    + (t.foldDirection ?? 25) * 0.231 + (t.surfaceGrain ?? 0.25) * 29.3 + params.scale * 31.7 + (params.warpIntensity ?? 0) * 37.3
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
  const af = a / 2;
  const d = K.rowAngle * Math.PI / 180, phi = d - Math.PI / 6;
  const fd = (t.foldDirection ?? 25) * Math.PI / 180;
  const foldAmount = t.foldAmount ?? 0.6;
  const fc = K.foldFreq / (t.foldSize ?? 1.0);
  const f = noiseFine.noise2(0.5173, 0.7291);
  const c = CTX = {
    params, noiseFine, noiseWarp, sig, aspect, scale: params.scale,
    fp: hashInt(Math.floor((f * 0.5 + 0.5) * 0xffffffff) | 0),
    fx: sym === 'x' || sym === 'radial', fy: sym === 'y' || sym === 'radial',
    mx: 0.5 + (params.symOffsetX || 0), my: 0.5 + (params.symOffsetY || 0),
    af, cphi: Math.cos(phi), sphi: Math.sin(phi), dx: Math.cos(d), dy: Math.sin(d),
    sizeVar: t.sizeVariation ?? 0.85, sizeThr: 1.55 - 1.3 * (t.sizeVariation ?? 0.85), maxLvl: 2,
    dome: t.dome ?? 0.55, overlap, keel: t.keel ?? 0, stri: t.radialGrain ?? 0.3, grain: t.surfaceGrain ?? 0.25,
    joint: K.joint * (t.jointWidth ?? 1.0), tilt: K.tilt * overlap,
    foldAmount, fc, fa: fc * K.foldAspect, cfd: Math.cos(fd), sfd: Math.sin(fd), push: K.foldPush * foldAmount / fc, g0: K.foldG0 * fc, band: K.foldBand / fc, rollW: K.foldRoll / fc,
    warp: (params.warpIntensity ?? 0) * 0.1,
    sites: new Map(), wants: new Map(), buckets: new Map(), lastKey: NaN, lastList: null,
    out: { n: 0, gx: 0, gy: 0, m: 0 }, skin: { qx: 0, qy: 0, foldH: 0 },
  };
  // The granular level exists only where it can be carved: a granule's dome radius (half its spacing, less the corner
  // rounding and half a joint) must reach K.fadeR, else those fields stay medium (never a blank or sub-sample field).
  if ((t.sizeVariation ?? 0.85) <= 0) c.maxLvl = 1;
  else if (af * 0.5 * (1 - Math.log(6) / K.roundK) - c.joint * 0.5 < K.granMin) c.maxLvl = 1;
  // the widest a scale can reach from its site, in fine spacings (coarse cell circumradius + jitter + overlap reach):
  // the bucket lists search this far, so no scale that covers a point is ever missed
  c.reachMax = (4 / Math.sqrt(3) + 2 * K.jitter * 4 * Math.SQRT2 + K.ext * overlap * 2.2) * af;
  return c;
}

// the mirrored pattern coordinates of a raw pattern point: a TRUE mirror about the Symmetry axis (distance from the axis,
// not the app's 2x fold), so the folds and the size field keep their size whatever the Symmetry
function foldX(c, X) { return c.fx ? Math.abs(X - c.mx * c.aspect * c.scale) : X; }
function foldY(c, Y) { return c.fy ? Math.abs(Y - c.my * c.scale) : Y; }

// the fold field at a RAW pattern point: n (creases where n = 0), its raw-space gradient, and the fold mask m (0..1).
// The gradient is measured on the mirrored coordinates and its sign put back, so its length does not dip on a mirror line.
function foldField(c, X, Y, o) {
  const e = 1e-3, nw = c.noiseWarp;
  const xf = foldX(c, X), yf = foldY(c, Y);
  const val = (x, y) => {
    const al = x * c.cfd + y * c.sfd, ac = -x * c.sfd + y * c.cfd;
    const bend = nw.noise2(al * c.fa * 1.3 + 71.3, ac * c.fa * 1.3 + 23.9) * 0.55; // the creases curve gently
    return nw.noise2(al * c.fa + 17.3, ac * c.fc + bend + 4.1);
  };
  const n = val(xf, yf);
  o.n = n; o.gx = (val(xf + e, yf) - n) / e; o.gy = (val(xf, yf + e) - n) / e;
  if (c.fx && X < c.mx * c.aspect * c.scale) o.gx = -o.gx;
  if (c.fy && Y < c.my * c.scale) o.gy = -o.gy;
  o.m = 0.3 + 0.7 * sstep(nw.noise2(xf * 0.31 + 91.7, yf * 0.31 + 57.1) * 1.6 + 0.5); // some parts of the skin fold more
  return o;
}

// ── sites ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const siteKey = (i, j) => (i + 32768) * 65536 + (j + 32768);
// the size level a lattice point asks for: 0 = big, 1 = medium, 2 = granular (the size field at the point, read on the
// folded coordinates so it mirrors, plus a per-point dither that roughens a size transition)
function wantAt(c, i, j) {
  const key = siteKey(i, j);
  let w = c.wants.get(key);
  if (w !== undefined) return w;
  const lx = (i + j * 0.5) * c.af, ly = j * SQ3H * c.af;
  const x = lx * c.cphi - ly * c.sphi, y = lx * c.sphi + ly * c.cphi;
  const sz = c.noiseWarp.noise2(foldX(c, x) * K.sizeFreq + 40.7, foldY(c, y) * K.sizeFreq + 9.3) * 3.0;
  // Size Variation sets how much of the board leaves the medium size: the field must pass +-thr (1.5 at 0.05, 0.25 at 1).
  // A crease pulls the field toward small: the scales in a fold are a size down (big -> medium -> granular).
  let v = sz + (hash(c.fp, i, j, 3) - 0.5) * K.dither;
  if (c.foldAmount > 0) {
    const fo = foldField(c, x, y, c.out), tt = fo.n / (c.band * Math.sqrt(fo.gx * fo.gx + fo.gy * fo.gy + c.g0 * c.g0));
    v += K.foldSmall * c.foldAmount * fo.m * Math.exp(-0.25 * tt * tt);
  }
  w = v > c.sizeThr ? 2 : v < -c.sizeThr ? 0 : 1;
  if (w > c.maxLvl) w = c.maxLvl;
  c.wants.set(key, w);
  return w;
}
// Is the lattice point there? A big-lattice point always is. A finer point is the MIDPOINT of an edge of the next
// coarser lattice: it is there only when it and both ends of that edge ask for its level (and the ends are there), so a
// big scale keeps its whole hexagon on every side where its neighbour is big too, and no thin wedge cell appears.
function aliveAt(c, i, j, rank) {
  if (rank === 0) return true;
  if (wantAt(c, i, j) < rank) return false;
  const s = rank === 1 ? 2 : 1, m = 2 * s - 1; // this level's step in fine indices; the parents' lattice has step 2s
  let di = i & m, dj = j & m;
  if (di && dj) dj = -dj; // (s, s): the edge runs along the (-1, +1) lattice direction
  const i1 = i - di, j1 = j - dj, i2 = i + di, j2 = j + dj;
  if (wantAt(c, i1, j1) < rank || wantAt(c, i2, j2) < rank) return false;
  if (rank === 2) {
    const r1 = ((i1 | j1) & 3) === 0 ? 0 : 1, r2 = ((i2 | j2) & 3) === 0 ? 0 : 1;
    if ((r1 && !aliveAt(c, i1, j1, 1)) || (r2 && !aliveAt(c, i2, j2, 1))) return false;
  }
  return true;
}
/** The alive site at fine-lattice index (i, j), or null. */
function siteAt(c, i, j) {
  const key = siteKey(i, j);
  let s = c.sites.get(key);
  if (s !== undefined) return s;
  const rank = ((i | j) & 3) === 0 ? 0 : ((i | j) & 1) === 0 ? 1 : 2;
  s = null;
  if (rank <= c.maxLvl && aliveAt(c, i, j, rank)) {
    const lx = (i + j * 0.5) * c.af, ly = j * SQ3H * c.af;
    const x = lx * c.cphi - ly * c.sphi, y = lx * c.sphi + ly * c.cphi;
    const lvl = rank === 0 ? wantAt(c, i, j) : rank;
    const sp = c.af * (4 >> lvl) * K.jitter * 2; // jitter in units of the level's spacing
    s = { i, j, lvl, x: x + (hash(c.fp, i, j, 5) - 0.5) * sp, y: y + (hash(c.fp, i, j, 7) - 0.5) * sp, built: false };
  }
  c.sites.set(key, s);
  return s;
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

/** Build a site's scale: its Voronoi cell (exact: rings of the lattice until no farther point can cut it), the outline
 *  half-planes (inset by the joint, pushed out in front by Overlap) and its per-scale numbers. Cached on the site. */
function buildSite(c, s) {
  const af = c.af, R0 = af * 12;
  const poly = { x: [s.x - R0, s.x + R0, s.x + R0, s.x - R0], y: [s.y - R0, s.y - R0, s.y + R0, s.y + R0] };
  const nxs = [], nys = [], os = [];
  const jm = K.jitter * 4 * Math.SQRT2 * af; // the largest jitter of any site
  for (let r = 1; r <= 16; r++) {
    let i = s.i + DIRS[4][0] * r, j = s.j + DIRS[4][1] * r;
    for (let k = 0; k < 6; k++) for (let q = 0; q < r; q++) {
      const o2 = siteAt(c, i, j);
      if (o2) {
        const ex = o2.x - s.x, ey = o2.y - s.y, L = Math.sqrt(ex * ex + ey * ey);
        const nx = ex / L, ny = ey / L, o = nx * (s.x + o2.x) * 0.5 + ny * (s.y + o2.y) * 0.5;
        if (clip(poly, nx, ny, o)) { nxs.push(nx); nys.push(ny); os.push(o); }
      }
      i += DIRS[k][0]; j += DIRS[k][1];
    }
    let vr = 0;
    for (let k = 0; k < poly.x.length; k++) { const ex = poly.x[k] - s.x, ey = poly.y[k] - s.y; vr = Math.max(vr, ex * ex + ey * ey); }
    s.vr = Math.sqrt(vr);
    if (((r + 1) * SQ3H * af - 2 * jm) * 0.5 > s.vr) break; // the next ring's bisectors pass outside every vertex
  }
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
  const fo = foldField(c, s.x, s.y, c.out);
  const g2 = fo.gx * fo.gx + fo.gy * fo.gy, G2 = g2 + c.g0 * c.g0, tt = fo.n / (c.band * Math.sqrt(G2));
  const comp = Math.max(0.6, 1 + c.push * fo.m * (1 - tt * tt) * Math.exp(-0.5 * tt * tt) * (g2 / G2) / c.band);
  const gl = Math.sqrt(g2) || 1, ghx = fo.gx / gl, ghy = fo.gy / gl;
  const n = keep.length;
  const pnx = new Float64Array(n), pny = new Float64Array(n), po = new Float64Array(n);
  const O = c.overlap;
  let reach = s.vr, pushed = false;
  for (let q = 0; q < n; q++) {
    const m = keep[q], nx = nxs[m], ny = nys[m];
    const across = nx * ghx + ny * ghy;
    const wide = 1 + (comp - 1) * across * across; // q-space width of a board-space length across this edge
    const front = nx * c.dx + ny * c.dy;
    // Overlap: a front edge is pushed out over the scale in front by E * (n . d), which is the same as sliding the
    // outline's front E along the row direction d: the pushed outline never reaches farther than E beyond the cell
    // An edge whose push could not cross the whole joint is not pushed at all (it stays a full joint): a joint is never
    // narrowed to a slit thinner than a sample. Small scales therefore start to overlap at a higher Overlap than big ones.
    let ext = front > 0 ? O * K.ext * rho * front : 0;
    if (ext < c.joint * wide) ext = 0; else pushed = true;
    pnx[q] = nx; pny[q] = ny; po[q] = os[m] - c.joint * 0.5 * wide + ext;
  }
  reach += O * K.ext * rho;
  s.n = n; s.pnx = pnx; s.pny = pny; s.po = po;
  s.cx = cx; s.cy = cy; s.rho = rho; s.reach2 = reach * reach; s.comp = comp;
  s.k = (K.roundK - 4 * O) / rho;
  // A scale that laps over its neighbours has a taller edge (its lip stands on the next scale's top): its wall ramp is
  // wider by Overlap, so the lip stays a slope of several samples instead of a 2-sample step (no stair-steps on a lip).
  s.wall = K.wall * Math.sqrt(comp) * (pushed ? 1 + O : 1);
  s.eC = 0; s.eC = Math.max(1e-9, edgeOf(s, cx, cy)); // the outline distance at the centre: the dome's full height is there
  // board-space dome radius -> too small to carve fades out (never a sub-sample bump)
  s.amp = sstep((s.eC / Math.sqrt(comp) - K.minR) / (K.fadeR - K.minR)) * (0.86 + 0.14 * hash(c.fp, s.i, s.j, 11));
  s.len = rho * (1 + 0.5 * O * K.ext);
  const nf = 2 * Math.PI * 0.7 * rho / K.striWave;
  s.striN = Math.round(nf); s.striWl = 2 * Math.PI * rho / (Math.max(1, s.striN) * Math.sqrt(comp)); s.striAmp = sstep((nf - 7) / 4); s.striPh = hash(c.fp, s.i, s.j, 13) * 6.2832; s.striPh2 = hash(c.fp, s.i, s.j, 17) * 6.2832;
  s.keelW = Math.max(0.034, 0.17 * rho); s.keelAmp = sstep((rho - 0.05) / 0.06);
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

/** The scales that can reach any point of lattice bucket (bi, bj) (2 x 2 fine cells). */
function bucketOf(c, bi, bj) {
  const key = siteKey(bi, bj);
  let list = c.buckets.get(key);
  if (list) return list;
  list = [];
  const af = c.af, ci = 2 * bi + 1, cj = 2 * bj + 1;
  const lx = (ci + cj * 0.5) * af, ly = cj * SQ3H * af;
  const bx = lx * c.cphi - ly * c.sphi, by = lx * c.sphi + ly * c.cphi;
  const br = 1.7321 * af + 1e-9; // half the bucket's long diagonal
  const R = Math.ceil((br + c.reachMax) / (SQ3H * af)) + 1;
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
    const rank = ((i | j) & 3) === 0 ? 0 : ((i | j) & 1) === 0 ? 1 : 2;
    if (rank > c.maxLvl) continue;
    const s = siteAt(c, i, j);
    if (!s) continue;
    const ex = s.x - bx, ey = s.y - by, d2 = ex * ex + ey * ey;
    const far = br + c.reachMax;
    if (d2 > far * far) continue;
    if (!s.built) buildSite(c, s);
    const lim = br + Math.sqrt(s.reach2);
    if (d2 <= lim * lim) list.push(s);
  }
  c.buckets.set(key, list);
  return list;
}

/** The skin map at a raw pattern point: q (where the point lands on the scale lattice) and the fold relief there. */
function skinPoint(c, X, Y, o) {
  const aspect = c.aspect, scale = c.scale;
  let qx = X, qy = Y, foldH = 0;
  if (c.foldAmount > 0) {
    const fo = foldField(c, X, Y, c.out);
    // tt = the distance to the crease line in crease half-widths (n / |grad n|, eased where the gradient is small)
    const G = Math.sqrt(fo.gx * fo.gx + fo.gy * fo.gy + c.g0 * c.g0);
    // The push is LOCAL to the crease (tt * exp(-tt^2 / 2): squeeze on the line, the same length given back on its two
    // flanks, nothing farther out), so the scales on a roll are a little wider and the rest of the skin is untouched.
    const tt = fo.n / (c.band * G);
    const pk = c.push * fo.m * tt * Math.exp(-0.5 * tt * tt) / G;
    let px = pk * fo.gx, py = pk * fo.gy;
    // across a mirror line the push eases to 0 on the line (it would otherwise jump there: the gradient flips)
    if (c.fx) px *= sstep(Math.abs(X - c.mx * aspect * scale) / 0.25);
    if (c.fy) py *= sstep(Math.abs(Y - c.my * scale) / 0.25);
    qx += px; qy += py;
    // The relief: ONE skin roll lapping over the skin beside it. On the crease line a narrow pit; on its positive side
    // the roll rises steeply to its crest (foldRoll away) and falls back gently; the other side stays level.
    const d = fo.n / (c.rollW * G);                       // distance to the crease line, in roll widths
    const sp = 0.5 * (d + Math.sqrt(d * d + 0.04));        // smooth positive part
    foldH = c.foldAmount * fo.m * (K.foldRollH * sp * Math.exp(1 - sp) - K.foldPit * Math.exp(-2 * d * d));
  }
  if (c.warp > 0) {
    const nw = c.noiseWarp;
    qx += nw.noise2(X * 0.45 + 3.1, Y * 0.45 + 8.7) * c.warp;
    qy += nw.noise2(X * 0.45 + 11.9, Y * 0.45 + 1.3) * c.warp;
  }
  o.qx = qx; o.qy = qy; o.foldH = foldH;
  return o;
}
/** Lab probe (not part of the mode contract): the skin map for a params / noiseRefs pair, to measure that it never folds over. */
export const probeSkin = (X, Y, aspect, params, noiseRefs) => { const o = skinPoint(ctxOf(params, noiseRefs, aspect), X, Y, {}); return [o.qx, o.qy, o.foldH]; };

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const c = ctxOf(params, noiseRefs, aspect);
  const scale = params.scale;
  // ── the raw (unfolded) pattern point: under Symmetry the tiling is laid on the unfolded board ──
  let zu = su, zv = sv;
  if ((c.fx || c.fy) && typeof noiseRefs.rawU === 'number') {
    const zoom = params.mapZoom || 1;
    zu = 0.5 + (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom;
    zv = 0.5 + (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom;
  }
  const X = zu * aspect * scale, Y = zv * scale;

  // ── 1. the skin: folds (mirrored big shape) push the lattice toward the creases; the app's Warp bends the rows ──
  const sk = skinPoint(c, X, Y, c.skin);
  const qx = sk.qx, qy = sk.qy, foldH = sk.foldH;

  // ── 2. the scales that can cover this point ──
  const lx = qx * c.cphi + qy * c.sphi, ly = -qx * c.sphi + qy * c.cphi;
  const fj = ly / (SQ3H * c.af), fi = lx / c.af - fj * 0.5;
  const bi = Math.floor(fi * 0.5), bj = Math.floor(fj * 0.5);
  const bkey = siteKey(bi, bj);
  let list = c.lastList;
  if (bkey !== c.lastKey) { list = c.lastList = bucketOf(c, bi, bj); c.lastKey = bkey; }

  // ── 3. the surface: the highest scale here ──
  let S = 0;
  const O = c.overlap, dome = c.dome;
  const share = 0.35 + 0.5 * dome, sw = 0.55 + 0.45 * dome;
  const shareO = share;
  let grain = 2; // not sampled yet
  for (let q = 0; q < list.length; q++) {
    const s = list[q];
    const ex = qx - s.x, ey = qy - s.y;
    if (ex * ex + ey * ey > s.reach2 || s.amp <= 0) continue;
    const e = edgeOf(s, qx, qy);
    if (e <= 0) continue;
    const t = e / s.eC, u = t >= sw ? 0 : 1 - t / sw; // the shoulder: 1 - u^3 meets the flat top with no visible line
    const wall = sstep(e / s.wall);
    let body = (1 - shareO) * wall + shareO * (1 - u * u * u);
    const rx = qx - s.cx, ry = qy - s.cy;
    const along = rx * c.dx + ry * c.dy;
    if (c.keel > 0 && s.keelAmp > 0) {
      const xp = (-rx * c.dy + ry * c.dx) / s.keelW;
      body += c.keel * 0.45 * s.keelAmp * Math.exp(-xp * xp) * sstep(e / (0.45 * s.eC)) * sstep(along / s.len * 1.2 + 0.9); // none on the tucked rear
    }
    if (c.stri > 0 && s.striAmp > 0) {
      const rr = Math.sqrt(rx * rx + ry * ry) / s.rho;
      const fadeIn = sstep((rr * s.striWl - K.striMin) / K.striMin); // the groove spacing here, in board space
      if (fadeIn > 0) {
        const th = Math.atan2(ry, rx);
        body += c.stri * 0.11 * s.striAmp * fadeIn * sstep(e / (0.3 * s.eC)) * Math.cos(s.striN * th + s.striPh + 0.9 * Math.sin(2 * th + s.striPh2));
      }
    }
    if (c.grain > 0) {
      if (grain === 2) grain = c.noiseFine.noise2(X * K.grainFreq + 5.5, Y * K.grainFreq + 2.2) + 0.5 * c.noiseFine.noise2(X * K.grainFreq * 1.9 + 31.5, Y * K.grainFreq * 1.9 + 12.2);
      body += c.grain * 0.075 * grain * wall;
    }
    let h = body * s.amp;
    if (O > 0) h *= 1 - c.tilt * (1 - sstep((along / s.len + 1.15) / 2.15)); // the rear sits low, under the next row
    if (h > S) S = h;
  }
  return K.base + K.relief * S + foldH;
};
