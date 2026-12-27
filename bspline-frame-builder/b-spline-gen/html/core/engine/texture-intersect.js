/**
 * texture-intersect.js -- the Anatomy / Plant textures' INTERSECT (owner 2026-12-27: "I'd rather it intersects"; core/noise/
 * texture-over.js). The features are built on the CLEAN surface (the terrain without those textures, `C`); the textured surface
 * (`T`) stays everywhere; the two meet where they cross, like two solids united:
 *   raised (the features' relief R = S - C > 0):  max(T, C + R)  -- a slope rises out of the texture, the texture runs right
 *                                                                   up to where it emerges;
 *   carved (R < 0):                               min(T, C + R)  -- a groove cuts into the texture;
 *   off every feature:                            T.
 * NO SEAM where a feature ends: past its edge the feature's surface goes on -- down (raised) / up (carved) -- at its own edge
 * slope, from the nearest feature point (a grid nearest-point sweep), so the max / min stays continuous where the texture dips
 * below the clean surface at the edge (cut off at the edge, a slope ending at C would stand that dip's depth above T: a step).
 * A vertical-walled feature (flat profile) has an edge slope of its full height per cell: its wall stays a wall. The slope is at
 * least 1 (45 degrees, a 90-degree V-bit's): a feature's faint fringe (a soft edge's tail, the foot of a gentle mesh) would
 * otherwise carry the clean surface far out over the texture's dips; at >= 45 degrees the skirt reaches only as far as the dip
 * it meets is deep.
 * Pure: the inputs are read, a fresh array is returned.
 */
const EPS = 1e-6;
const MIN_SLOPE = 1; // the skirt past a feature's edge: at least 45 degrees (see above)

/** The feature's surface past its edge, for one side (sign +1 raised, -1 carved): inside = R; outside = R at the nearest
 *  feature point less (raised) / plus (carved) its edge slope x the distance; no feature point = -/+ Infinity. */
function extended(R, sign, nx, nz, dx, dy) {
  const n = nx * nz;
  const ex = new Int32Array(n).fill(-1), ey = new Int32Array(n);
  let any = false;
  for (let k = 0; k < n; k++) if (sign * R[k] > EPS) { ex[k] = k % nx; ey[k] = (k / nx) | 0; any = true; }
  const out = new Float32Array(n).fill(sign * -Infinity);
  if (!any) return out;
  const d2 = (i, j, k) => { const a = (i - ex[k]) * dx, b = (j - ey[k]) * dy; return a * a + b * b; };
  const sweep = (offs, jFrom, jTo, jStep, iFrom, iTo, iStep) => {
    for (let j = jFrom; j !== jTo; j += jStep) for (let i = iFrom; i !== iTo; i += iStep) {
      const k = j * nx + i;
      let best = ex[k] < 0 ? Infinity : d2(i, j, k);
      for (const [oi, oj] of offs) {
        const ii = i + oi, jj = j + oj;
        if (ii < 0 || ii >= nx || jj < 0 || jj >= nz) continue;
        const q = jj * nx + ii;
        if (ex[q] < 0) continue;
        const a = (i - ex[q]) * dx, b = (j - ey[q]) * dy, dd = a * a + b * b;
        if (dd < best) { best = dd; ex[k] = ex[q]; ey[k] = ey[q]; }
      }
    }
  };
  // two passes each way (the classic 8-neighbour nearest-point sweep)
  for (let r = 0; r < 2; r++) {
    sweep([[-1, -1], [0, -1], [1, -1], [-1, 0]], 0, nz, 1, 0, nx, 1);
    sweep([[1, 0], [-1, 1], [0, 1], [1, 1]], nz - 1, -1, -1, nx - 1, -1, -1);
  }
  // a feature point's edge slope (inches per inch): the steepest rise toward its inside, at least its own height per cell and
  // at least MIN_SLOPE
  const cell = Math.min(dx, dy);
  const slope = new Map();
  const slopeAt = (e) => {
    if (slope.has(e)) return slope.get(e);
    const i = e % nx, j = (e / nx) | 0, h = sign * R[e];
    let s = Math.max(MIN_SLOPE, h / cell);
    for (let oj = -1; oj <= 1; oj++) for (let oi = -1; oi <= 1; oi++) {
      const ii = i + oi, jj = j + oj;
      if ((!oi && !oj) || ii < 0 || ii >= nx || jj < 0 || jj >= nz) continue;
      const g = (sign * R[jj * nx + ii] - h) / Math.hypot(oi * dx, oj * dy);
      if (g > s) s = g;
    }
    slope.set(e, s);
    return s;
  };
  for (let k = 0; k < n; k++) {
    if (sign * R[k] > EPS) { out[k] = R[k]; continue; }
    if (ex[k] < 0) continue;
    const e = ey[k] * nx + ex[k];
    out[k] = sign * (sign * R[e] - slopeAt(e) * Math.sqrt(d2(k % nx, (k / nx) | 0, k)));
  }
  return out;
}

/** T = the textured surface, C = the clean surface, S = the features built on C (all nx * nz); dx, dy = the grid spacing (in). */
export function intersectTexture(T, C, S, nx, nz, dx, dy) {
  const n = nx * nz;
  const R = new Float32Array(n);
  for (let k = 0; k < n; k++) R[k] = S[k] - C[k];
  const up = extended(R, 1, nx, nz, dx, dy), down = extended(R, -1, nx, nz, dx, dy);
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    // on a feature: against the texture only (the features' own composition, S, stays theirs); off: the extended surfaces
    out[k] = R[k] > EPS ? Math.max(T[k], S[k]) : R[k] < -EPS ? Math.min(T[k], S[k]) : Math.min(Math.max(T[k], C[k] + up[k]), C[k] + down[k]);
  }
  return out;
}
