/**
 * Shared helpers for the Worn Rock and Cracked Rock prototypes (worn-rock.js, cracked-rock.js). Not a filter by itself
 * (not in index.js PROTOS); it graduates with them, next to cells.js.
 *
 * Round 2 (Fred 2026-12-26, "Both of these are cracked, right?" / "Wear is one filter, cracked another"): the jointed
 * slab skeleton of round 1 is gone. Worn Rock has no joints at all (soft rock masses, worn-rock.js); Cracked Rock lays a
 * stretched Voronoi of blocks (cracked-rock.js). What they share is here:
 *
 *   h2(a, b, s)        integer hash -> 0..1
 *   sm(t)              smoothstep on 0..1
 *   smin(a, b, k)      polynomial smooth minimum (k = blend width)
 *   boardFrame(...)    the board coordinates a rock filter samples, with the symmetry handled:
 *     - gx / gz: the folded coordinates. terrain.js folds su = |zu - axis| * 2, which squeezes a mirrored half 2x along
 *       the folded axis; the 2 is undone here, so a rock looks the same with and without Mirror X (the Mars v2 proto's
 *       precedent). gx runs 0..1 over the whole board width without symmetry.
 *     - ux / uz: the UNFOLDED coordinates, signed about the mirror axis (terrain.js hands the board u, v in
 *       noiseRefs.rawU / rawV; the same pan + zoom as foldUV), so a crack laid on them crosses the mirror line as one
 *       straight crack. |ux| = gx on a mirrored axis. Without symmetry, or when `follow` is set, ux / uz = gx / gz.
 *   meshUnits(...)     one mesh cell of the board in a filter's x units (thin features stay a few cells wide).
 */
export const h2 = (a, b, s) => {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(s | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const sm = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.min(a, b) - h * h * 0.25 / k : Math.min(a, b);
};

/** The symmetry spec of a board: { fx, fy, unfold } (unfold: cracks can be laid on the unfolded board). */
export function symmetryOf(params, noiseRefs, follow) {
  const sym = params.symmetry;
  const fx = sym === 'x' || sym === 'radial', fy = sym === 'y' || sym === 'radial';
  return { fx, fy, unfold: (fx || fy) && !follow && noiseRefs != null && typeof noiseRefs.rawU === 'number' };
}

/** Fill `out` with the board frame of the sample (su, sv) -- see the header. */
export function boardFrame(su, sv, params, noiseRefs, spec, out) {
  out.gx = spec.fx ? su * 0.5 : su;
  out.gz = spec.fy ? sv * 0.5 : sv;
  if (spec.unfold) {
    const zoom = params.mapZoom || 1;
    out.ux = spec.fx ? (noiseRefs.rawU - 0.5 + (params.seedOffsetX || 0)) / zoom - (params.symOffsetX || 0) : out.gx;
    out.uz = spec.fy ? (noiseRefs.rawV - 0.5 + (params.seedOffsetY || 0)) / zoom - (params.symOffsetY || 0) : out.gz;
  } else { out.ux = out.gx; out.uz = out.gz; }
  return out;
}

/** One mesh cell of the board, in the x units of a filter whose x is gx * unitsPerG (gx: 0..1 over the board width). */
export function meshUnits(params, unitsPerG) {
  return unitsPerG / Math.max(1, (params.nx ?? 141) - 1);
}
