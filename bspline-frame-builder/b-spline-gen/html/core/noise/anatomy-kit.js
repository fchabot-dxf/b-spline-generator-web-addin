/**
 * anatomy-kit.js — shared pieces for the three Anatomical noise modes
 * (anat-lean.js, anat-muscle.js, anat-back.js). Not a noise mode itself:
 * index.js never registers it.
 *
 * Fred 2026-12-23 ("I'd want 3 different anatomical"): three NEW ids next to
 * 'chest'. chest.js stays byte-for-byte as it was, so every board saved with
 * noiseType 'chest' lays exactly as before (AGENTS.md rule 3).
 *
 * Why these read where chest.js didn't: terrain.js lays every filter's value
 * `fine` as lerp(fine * 0.22, 0.58 + fine * 0.42, coarse), where `coarse` is
 * the Macro hills at a frequency of macroScale * cMultiplier. A filter that
 * draws the anatomy in a small value range (chest: about -0.1..0.47) is
 * swamped by those hills, and every negative value is cut flat by max(0, h).
 * So these modes (1) draw the whole body volume themselves (a rounded torso,
 * waist and shoulders) in a 0.1..1.3 range that never goes below zero, and
 * (2) declare a LOW cMultiplier, so the Macro layer is a gentle swell under
 * the body instead of hills across it. Nothing in terrain.js changes.
 *
 * Body frame (bodyFrame below):
 *   x = 0 on the body centreline .. 1 at the board's side edge
 *   y = 0 at the top (neck) .. 1 at the bottom (waist / hips)
 * With the board's default symmetry 'x' (or 'radial') terrain.js has already
 * folded su to the distance from the centreline, so x = su. With 'none' / 'y'
 * the mode folds it itself (x = |su - 0.5| * 2): the board still shows one
 * whole body, and the skin grain (sampled on the raw su) is the only
 * left/right difference.
 */

export function sstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function gauss(d, w) {
  return Math.exp(-(d * d) / (2 * w * w));
}

// Per-seed draws from the caller's own seeded noiseFine (bit-mixed: raw Perlin
// output isn't uniform -- the technique chest.js and craterField.js use).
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

/** One layout per (noiseFine, key): `build(v)` gets v(salt, lo, hi) = a per-seed draw in [lo, hi]. */
export function makeLayoutCache(build) {
  const cache = new WeakMap();
  return (noiseFine, key) => {
    let per = cache.get(noiseFine);
    if (!per) { per = new Map(); cache.set(noiseFine, per); }
    let L = per.get(key);
    if (!L) {
      L = build((salt, lo, hi) => lo + seedRandom(noiseFine, salt) * (hi - lo));
      per.set(key, L);
    }
    return L;
  };
}

/** (su, sv) -> the body frame { x, y } (see the header), written into `out`. */
export function bodyFrame(su, sv, params, out) {
  const sym = params.symmetry;
  out.x = sym === 'x' || sym === 'radial' ? su : Math.abs(su - 0.5) * 2;
  out.y = 1 - sv;
  return out;
}

/** The rounded torso volume, 0..1: full on the centreline, rolling down to 0
 *  just past the body's side at this height. halfWidth(y) is in x units (1 = the
 *  board edge); a value > 1 keeps the flank on the board as a rounded fall. */
export function torsoVolume(x, halfWidth) {
  const r = x / halfWidth;
  // rounded across the middle, a smooth roll at the side (no crease where it meets the flat)
  return sstep(1.25, 0.5, r) * (1 - 0.3 * r * r);
}

/** Piecewise-smooth profile through [y, value] knots (y ascending). */
export function profile(y, knots) {
  if (y <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [y1, v1] = knots[i];
    if (y <= y1) {
      const [y0, v0] = knots[i - 1];
      return v0 + (v1 - v0) * sstep(y0, y1, y);
    }
  }
  return knots[knots.length - 1][1];
}

/** Distance (isotropic, board heights) from (X, Y) to the segment A-B. */
export function segDist(X, Y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy)));
  const ex = X - (ax + t * dx), ey = Y - (ay + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

/** Skin: a soft low-frequency drape plus fine grain, sampled on the RAW su
 *  (so a 'none' board's two halves differ slightly). amp ~ 0.02..0.05. */
export function skin(su, sv, aspect, params, noiseFine, amp) {
  const f = (params.scale || 3.7) * 2.2;
  const drape = noiseFine.noise2(su * 2.3 * aspect + 11.3, sv * 2.3 + 4.1);
  const grain = noiseFine.fbm(su * f * aspect, sv * f, 2, 2.0, 0.5);
  return drape * amp * 1.6 + grain * amp;
}
