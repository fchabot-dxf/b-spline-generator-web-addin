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

// ── HILLS + TEXTURE (Fred 2026-12-23: "I'm looking for the anatomical FEEL, can we mix these in with a bit of smooth
// hills" / "can the noise terrain follow the anatomical features?") ──
// anatomyMode() below builds each mode's fn from its own shape(x, y, ctx, out) -> { body, detail }:
//   - Hills (declared tweak, 0..1): 0 = the body alone, 1 = mostly texture with a hint of the body.
//   - Texture: which existing noise mode is the skin texture -- its OWN fn is called (TEXTURES below), never copied.
//     Read from the tweak key 'texture' (a TEXTURES id); NOT declared in the schema yet: the tweak panel only draws
//     sliders (tweaks-ui.js), so how Fred picks it is the advisor's call.
//   - Follows the body (tweak key 'follow', 1 = on, the default; undeclared, for the A/B): the texture is sampled
//     through a warp along the body field's gradient, so its grain bunches and bends around ribs, muscles and spine,
//     and its strength follows the body (stronger on raised forms, calmer in hollows).
//   - Range: the anatomy is scaled by the mode's own declared range (range: [lo, hi], measured like every mode's
//     nominalRange) and each texture by its module's nominalRange, so the output stays inside 0..1 like the other
//     modes -- a board on the legacy fit never carves taller than its carve depth. As Hills rises the output span
//     narrows, so the board's Macro layer (this mode's cMultiplier) weighs more.
import * as simplex from './simplex.js';
import * as hetero from './hetero.js';
import * as sculptural from './sculptural.js';
import * as sandstone from './sandstone.js';
import * as silk from './silk.js';

export const HILLS_TWEAK = Object.freeze({
  key: 'hills', label: 'Hills', default: 0.5, min: 0, max: 1, step: 0.05,
  desc: '0 = the body alone; 1 = mostly texture with a hint of the body draped over it',
});
// the Macro layer's frequency for these modes (macroScale * this): broad hills, the Macro slider in charge
export const ANATOMY_C_MULTIPLIER = 1.2;
// the skin textures: an existing mode, called at this fraction of the board's Scale (octaves: 2 = smooth)
export const TEXTURES = Object.freeze([
  { id: 'simplex',    label: 'Smooth Hills',    mod: simplex,    scale: 0.22, octaves: 2 },
  { id: 'hetero',     label: 'Fibrous Grain',   mod: hetero,     scale: 0.45 },
  { id: 'sculptural', label: 'Ridged Armor',    mod: sculptural, scale: 0.45 },
  { id: 'sandstone',  label: 'Sandstone Waves', mod: sandstone,  scale: 0.45 },
  { id: 'silk',       label: 'Draped Silk',     mod: silk,       scale: 0.45 },
]);
const OUT_LO = 0.04;           // the output floor (0..1 range, like the other modes)
// the body's gradient comes from a grid of the body field built once per heightmap (two extra shape() calls per
// sample tripled the cost): GRID_NX x GRID_NY cells over x 0..GRID_X1 (mirrored for x < 0, so the gradient is 0 on
// the centreline and the texture never creases there) and y GRID_Y0..GRID_Y1
const GRID_NX = 96, GRID_NY = 192, GRID_X1 = 1.08, GRID_Y0 = -0.1, GRID_Y1 = 1.1;
const FOLLOW_SHIFT = 0.10;     // the texture's largest shift along the body gradient (body-frame units)
const FOLLOW_G0 = 4;           // the gradient at which the shift is half of FOLLOW_SHIFT

export const hillsOf = (params) => {
  const v = params.tweaks?.hills;
  return v == null ? HILLS_TWEAK.default : Math.min(1, Math.max(0, v));
};

/** Bend the body frame P {x, y} with a slow warp that grows with Hills (x never crosses the centreline). */
export function drapeFrame(P, noiseFine, hills) {
  const x = P.x, y = P.y;
  const a = 0.010 + 0.045 * hills;
  P.y = y + a * noiseFine.noise2(x * x * 2.5 + 3.1, y * 2.5);
  P.x = x + 0.6 * a * sstep(0, 0.15, x) * noiseFine.noise2(x * 2.1 + 17.3, y * 2.1 + 5.9);
  return P;
}

/** A mode's fn from its shape: { shape(x, y, ctx, out), context(params, noiseRefs, aspect) -> ctx (needs ctx.noiseFine,
 *  ctx.skinAmp), range: [lo, hi] of body + detail + skin at Hills 0 }. ctx is built once per heightmap. */
export function anatomyMode({ shape, context, range }) {
  const cache = new WeakMap();
  const S = { body: 0, detail: 0 }, P = { x: 0, y: 0 };
  const span = range[1] - range[0];
  const setup = (params, noiseRefs, aspect) => {
    const t = params.tweaks ?? {};
    const tex = TEXTURES.find((m) => m.id === t.texture) || TEXTURES[0];
    const hills = hillsOf(params);
    return {
      noiseRefs, aspect, tweaks: params.tweaks, ctx: context(params, noiseRefs, aspect), hills,
      bodyW: Math.pow(1 - hills, 0.8), follow: t.follow !== 0, tex,
      texParams: { ...params, scale: (params.scale || 3.7) * tex.scale, octaves: tex.octaves ?? params.octaves, tweaks: {} },
      texLo: tex.mod.nominalRange[0], texSpan: tex.mod.nominalRange[1] - tex.mod.nominalRange[0],
      folded: params.symmetry === 'x' || params.symmetry === 'radial',
      wA: 1 - 0.8 * hills, wT: hills, outSpan: (1 - OUT_LO) * (1 - 0.4 * hills),
      grid: null,
    };
  };
  // the body field (body * bodyW + detail, scaled by the range) on the grid, built on first use
  const buildGrid = (e) => {
    const g = new Float32Array((GRID_NX + 1) * (GRID_NY + 1));
    const T = { body: 0, detail: 0 };
    for (let j = 0; j <= GRID_NY; j++) {
      const y = GRID_Y0 + (GRID_Y1 - GRID_Y0) * j / GRID_NY;
      for (let i = 0; i <= GRID_NX; i++) {
        shape(GRID_X1 * i / GRID_NX, y, e.ctx, T);
        g[j * (GRID_NX + 1) + i] = (T.body * e.bodyW + T.detail) / span;
      }
    }
    return g;
  };
  // the field's gradient at (x, y), bilinear between the grid's central differences -> out [gx, gy]
  const grad = (e, x, y, out) => {
    const g = e.grid, W = GRID_NX + 1;
    const hx = GRID_X1 / GRID_NX, hy = (GRID_Y1 - GRID_Y0) / GRID_NY;
    const ax = Math.abs(x), fx = Math.min(GRID_NX - 1e-6, ax / hx), fy = Math.min(GRID_NY - 1e-6, Math.max(0, (y - GRID_Y0) / hy));
    const i0 = Math.floor(fx), j0 = Math.floor(fy), tx = fx - i0, ty = fy - j0;
    let gx = 0, gy = 0;
    for (let c = 0; c < 4; c++) {
      const i = i0 + (c & 1), j = j0 + (c >> 1);
      const w = ((c & 1) ? tx : 1 - tx) * ((c >> 1) ? ty : 1 - ty);
      const il = i > 0 ? i - 1 : 1, ir = i < GRID_NX ? i + 1 : i; // mirrored at x = 0
      const jd = j > 0 ? j - 1 : j, ju = j < GRID_NY ? j + 1 : j;
      gx += w * (g[j * W + ir] - g[j * W + il]) / ((ir - (i > 0 ? il : -1)) * hx);
      gy += w * (g[ju * W + i] - g[jd * W + i]) / ((ju - jd) * hy);
    }
    out[0] = x < 0 ? -gx : gx; out[1] = gy;
    return out;
  };
  const G = [0, 0];
  return (su, sv, aspect, params, noiseRefs) => {
    let e = cache.get(params);
    if (!e || e.noiseRefs !== noiseRefs || e.aspect !== aspect || e.tweaks !== params.tweaks) {
      e = setup(params, noiseRefs, aspect);
      cache.set(params, e);
    }
    const { ctx, hills, bodyW } = e;
    bodyFrame(su, sv, params, P);
    drapeFrame(P, ctx.noiseFine, hills);
    shape(P.x, P.y, ctx, S);
    const skinH = skin(su, sv, aspect, params, ctx.noiseFine, ctx.skinAmp);
    const A = (S.body * bodyW + S.detail + skinH - range[0]) / span;
    if (hills <= 0) return OUT_LO + A * e.outSpan;

    // the texture, sampled through the body's own gradient when it follows the body
    let du = 0, dv = 0, amp = 1;
    if (e.follow) {
      if (!e.grid) e.grid = buildGrid(e);
      grad(e, P.x, P.y, G);
      const gx = G[0], gy = G[1];
      const k = FOLLOW_SHIFT / (FOLLOW_G0 + Math.sqrt(gx * gx + gy * gy));
      du = gx * k; dv = gy * k;
      amp = 0.55 + 0.9 * Math.min(1, Math.max(0, A)); // stronger on the raised forms, calmer in the hollows
    }
    // On a mirrored board su is already folded (0..1 over HALF the width): halve it so the texture comes out round
    // instead of stretched, and round the fold (sqrt(su^2 + e^2) - e) so it doesn't crease on the centreline.
    let tu;
    if (e.folded) tu = 0.5 * (Math.sqrt(su * su + 0.0025) - 0.05) + 0.5 * du;
    else tu = su + (su < 0.5 ? -0.5 : 0.5) * du;
    const T = (e.tex.mod.fn(tu, sv - dv, aspect, e.texParams, noiseRefs) - e.texLo) / e.texSpan;
    const Tm = 0.5 + (T - 0.5) * amp;
    return OUT_LO + (e.wA * A + e.wT * Tm) / (e.wA + e.wT) * e.outSpan;
  };
}
