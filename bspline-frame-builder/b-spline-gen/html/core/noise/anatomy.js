/**
 * anatomy.js -- TERRAIN TEXTURE > Edit Filter > Anatomy (Fred 2026-12-24: "Can anatomy slider just be a new dropdown in
 * each filter?"): a body type (ANATOMY_TYPES) shaped into ANY filter's map, at P.anatomyAmount. P.anatomy 'none' -- and
 * absent, on every board saved before -- returns the filter's own fn untouched, so its heights are bit for bit as before
 * (main/app-init.js MIGRATIONS 'anatomy-none', tests/anatomy.test.js).
 *
 * How (Fred 2026-12-24: "the detail in smooth hill is lost in anatomical, can we also make sure it stays"): the filter's
 * map is split into a LOW band (the map on a grid over the board, box-blurred) and a HIGH band (the map minus its low
 * band: the grain). Only the low band moves: partly replaced by mid-band, then pushed by the body's relief inside a band
 * [A, B] -- the filter's own span widened by EXPAND (never past 0..1 or its own span), less HIGH_MARGIN x the grain's
 * largest swing -- and the low band moves to that by the amount. The grain goes back on top unchanged, read through a
 * small warp along the body's gradient so it bends around the ribs, folds and collarbones. Amount 1..2 strengthens the
 * body itself (ANATOMY_AMOUNT_MAX). The output stays between the
 * plain map and the body's version plus a grain smaller than its room: inside the filter's own range or 0..1, no clamp.
 * The body is on the BOARD (terrain.js hands the board u, v in noiseRefs.rawU / rawV); Map Zoom and the pan move the map.
 */
import { gauntSides } from './anatomy-gaunt.js';
import { backSides } from './anatomy-back.js';
import { elderSides } from './anatomy-elder.js';
import { boxBlur, bilinear } from './anatomy-fit.js';

/** The body types the Anatomy dropdown offers (its options, in order). sides(params, noiseRefs, aspect, ctx) ->
 *  { R, L }: the relief (0..1) and the grain's warp (du, dv) over the half board (ax, yb), L for a board not mirrored.
 *  body (optional, Back A, Fred 2026-12-28 "Back only is good"): the style's own post-process knobs, each reached at the
 *  default Amount and held above it (absent = today's constants, so a style without it lays bit for bit as before):
 *    replace  how much of the low band the body takes over (REPLACE);
 *    push     the body's own move x this (1);
 *    grain    the share of the filter's grain kept (1);
 *    hills    the share of the Shape's Macro hills kept under the body (1; core/terrain.js via anatomyHillScale). */
export const ANATOMY_TYPES = Object.freeze([
  Object.freeze({ id: 'none', label: 'None', sides: null }),
  // sides read at call time: the bodies import ANATOMY_CONTROLS from here (a module cycle), so nothing is read at load
  Object.freeze({ id: 'gaunt', label: 'Gaunt', sides: (...a) => gauntSides(...a) }),
  // Back A (Fred 2026-12-28, "Back only is good"): a fixed template (anatomy-back.js) that carries the board: the low band fully
  // taken over, the grain cut to 0.12 and the Shape hills to 0.1 from the default Amount on (.evidence/anatomy-redesign)
  Object.freeze({ id: 'back', label: 'Back', sides: (...a) => backSides(...a),
    body: Object.freeze({ replace: 1, push: 1.3, grain: 0.12, hills: 0.1 }) }),
  // Old female A2 (Fred 2026-12-28, "Row 4, A2 bony"): a fixed template (anatomy-elder.js), Back's knobs
  Object.freeze({ id: 'elder', label: 'Old female', sides: (...a) => elderSides(...a),
    body: Object.freeze({ replace: 1, push: 1.3, grain: 0.12, hills: 0.1 }) }),
]);
export const ANATOMY_DEFAULT = 'none';

/** The body sliders for every Anatomy style (Fred 2026-12-25: the Anatomical filter's body sliders on every filter; "More of
 *  it"; "Shouldn't the vertebral column have a slider"). ONE table, read by every body (anatomy-gaunt.js / -back.js /
 *  -elder.js) through anatomyControls() and by the Edit Filter box (main/anatomy-ui.js, one row each); each body applies
 *  a row to its own parts: ribs -> its rib bands and costal edge; softTissue -> its muscle bulk and how thick its skin
 *  drapes (never the breasts); abdomen -> its belly hollow and navel (Back: the lumbar groove and the dimples);
 *  skinDetail -> its creases, folds and fine crepe; ribAngle -> the rib slope (degrees ADDED to the seed's own); spine ->
 *  the vertebra bumps and the groove between the muscle columns (Back only: `styles`).
 *  The first five rows came from the Anatomical filter's own sliders (its label, default, range and step, frozen here as
 *  literals when that filter was removed, Fred 2026-12-26). A value moves the body by value / default (exact 1 at the
 *  default, so the default is today's body bit for bit); past the default, `gain` x that ("More of it": the end of a
 *  slider moves the board clearly), below it straight down to none at 0. */
export const ANATOMY_CONTROLS = Object.freeze([
  Object.freeze({ key: 'anatomySoftTissue', id: 'softTissue', tier: 'easy', label: 'Soft Tissue', default: 0.12, min: 0, max: 0.4, step: 0.02, gain: 3.5,
    desc: 'Muscle bulk and how thick the skin drapes' }),
  Object.freeze({ key: 'anatomyAbdomen', id: 'abdomen', tier: 'full', label: 'Abdomen', default: 0.1, min: 0, max: 0.3, step: 0.01, gain: 10,
    desc: 'The belly hollow and the navel (Back: the lumbar groove and the dimples)' }),
  Object.freeze({ key: 'anatomyRibs', id: 'ribs', tier: 'easy', label: 'Rib Prominence', default: 0.14, min: 0, max: 0.3, step: 0.01, gain: 6,
    desc: 'The rib bands and the costal edge' }),
  Object.freeze({ key: 'anatomySkinDetail', id: 'skinDetail', tier: 'full', label: 'Skin Detail', default: 0.06, min: 0, max: 0.2, step: 0.01, gain: 12,
    desc: 'Creases, folds and fine crepe' }),
  Object.freeze({ key: 'anatomyRibAngle', id: 'ribAngle', tier: 'full', label: 'Rib Angle', default: 0, min: -30, max: 10, step: 1, shape: true,
    desc: 'Rib angle in degrees, added to the seed\'s own (+ sweeps down, - sweeps up)' }),
  Object.freeze({ key: 'anatomySpine', id: 'spine', tier: 'easy', label: 'Spine', default: 1, min: 0, max: 3, step: 0.05, gain: 4, styles: Object.freeze(['back']),
    desc: 'The vertebrae and the groove between the back muscles' }),
  // the offsets (Fred 2026-12-25 "offset sliders for anatomic features" -> "Position"): the parts MOVE, up (+) or down (-),
  // in board heights, on top of the seed fit (anatomy-gaunt.js makeWarp, OFFSET_BANDS); vertical only -- the body is
  // mirrored on the centre line. Every style, every filter.
  Object.freeze({ key: 'anatomyBodyOffset', id: 'bodyOffset', tier: 'easy', label: 'Body Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the whole body up (+) or down (-), in board heights' }),
  Object.freeze({ key: 'anatomyChestOffset', id: 'chestOffset', tier: 'full', label: 'Chest Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the rib cage (ribs, costal edge, breasts, shoulder blades) up (+) or down (-) on the body' }),
  Object.freeze({ key: 'anatomyBellyOffset', id: 'bellyOffset', tier: 'full', label: 'Belly Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the belly (navel, hollow, creases; on Back the lumbar groove, dimples and hips) up (+) or down (-) on the body' }),
]);
/** Whether a row applies to the board's style (a row with `styles` only to those). */
export const controlApplies = (c, params) => !c.styles || c.styles.includes(anatomyOf(params).id);
/** The value a row holds on the board (absent / not a number = its default; past its range = its end). */
export function controlValue(c, params) {
  const raw = params?.[c.key];
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(c.max, Math.max(c.min, raw)) : c.default;
}
/** The board's params with the body sliders at their defaults (the reference body the sliders are measured against), or
 *  null when they already are. */
export function defaultControlParams(params) {
  if (ANATOMY_CONTROLS.every((c) => controlValue(c, params) === c.default)) return null;
  const base = { ...params };
  for (const c of ANATOMY_CONTROLS) delete base[c.key];
  return base;
}
/** What the bodies apply, by id: { ribs, softTissue, abdomen, skinDetail, spine } multipliers (1 = today's body),
 *  ribAngle in degrees (0 = the seed's own) and the offsets { bodyOffset, chestOffset, bellyOffset } (0 = in place). */
export function anatomyControls(params) {
  const out = {};
  for (const c of ANATOMY_CONTROLS) {
    const v = controlValue(c, params);
    if (c.shape) { out[c.id] = v - c.default; continue; }
    const m = v / c.default;
    out[c.id] = m <= 1 ? m : 1 + c.gain * (m - 1);
  }
  return out;
}
export const ANATOMY_AMOUNT_DEFAULT = 0.6;
/** The Amount's range (Fred 2026-12-24: "Can we do 0 to 2x?"): 0..1 moves the map to the body, 1..2 strengthens the body
 *  itself (2 = twice the body). A value past it reads as its end. */
export const ANATOMY_AMOUNT_MAX = 2;
/** The type a board uses (an id not in the table = None). */
export const anatomyOf = (params) => ANATOMY_TYPES.find((t) => t.id === params?.anatomy) || ANATOMY_TYPES[0];
/** The board's Amount (absent = the default; past the range = its end). */
const amountOf = (params) => Math.min(ANATOMY_AMOUNT_MAX, Math.max(0, Number(params?.anatomyAmount ?? ANATOMY_AMOUNT_DEFAULT)));
/** A style knob (ANATOMY_TYPES `body`) at the board's Amount: 1 (none) at Amount 0, the knob from the default Amount on. */
const knobAt = (knob, amount) => 1 - (1 - knob) * Math.min(1, amount / ANATOMY_AMOUNT_DEFAULT);
/** The share of the Shape's Macro hills kept under the board's body (core/terrain.js multiplies the coarse field by it):
 *  1 -- the hills exactly as before -- for every style without a `body.hills` knob, for None, and at Amount 0. */
export function anatomyHillScale(params) {
  const hills = anatomyOf(params).body?.hills, amount = amountOf(params);
  return hills === undefined || !(amount > 0) ? 1 : knobAt(hills, amount);
}

const AMOUNT_CURVE = 0.6;          // amount -> effect: amount^this, so the middle of the slider already shows
const RELIEF = 0.9;                // the body's push: d = RELIEF * (2 * relief - 1), |d| < 1
const REPLACE = 0.8;               // how much of the low band the body takes over (toward the band's middle)
const HIGH_MARGIN = 1.5;           // the room kept for the grain: this x its largest swing on the low-band grid
const EXPAND = 2;                  // the body's band: the filter's span widened this much about its middle
const LOW_NY = 160, LOW_BLUR = 4;  // the low band: a grid over the board, box-blurred twice by LOW_BLUR cells

let lastBuild = null; // the same board asked again (terrainFitRange's sampler, then the heightmap's): one build

/** The map's low band over the board (u, v), and the band [A, B] the body moves it in (the grain's room: x grainK, the
 *  share of the grain the style keeps). */
function lowBand(modeFunc, mp, noiseRefs, aspect, fold, grainK) {
  const NY = LOW_NY, NX = Math.max(8, Math.round(LOW_NY * aspect));
  const W = NX + 1, H = NY + 1, g = new Float32Array(W * H), fo = {};
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / NX, v = j / NY;
    fold(u, v, fo); noiseRefs.rawU = u; noiseRefs.rawV = v;
    g[j * W + i] = modeFunc(fo.su, fo.sv, aspect, mp, noiseRefs);
  }
  const low = boxBlur(boxBlur(g, W, H, LOW_BLUR), W, H, LOW_BLUR);
  let mMin = Infinity, mMax = -Infinity, hPos = 0, hNeg = 0;
  for (let c = 0; c < g.length; c++) {
    mMin = Math.min(mMin, g[c]); mMax = Math.max(mMax, g[c]);
    hPos = Math.max(hPos, g[c] - low[c]); hNeg = Math.max(hNeg, low[c] - g[c]);
  }
  const mid = (mMin + mMax) / 2, half = ((mMax - mMin) / 2) * EXPAND;
  const lo = Math.max(mid - half, Math.min(0, mMin)), hi = Math.min(mid + half, Math.max(1, mMax));
  let A = lo + HIGH_MARGIN * grainK * hNeg, B = hi - HIGH_MARGIN * grainK * hPos;
  if (B < A) A = B = (A + B) / 2; // a grain wider than its room: the body only levels the low band
  return { g: low, W, H, A, B };
}

/** The memo key of a board's build: every setting but the grid size and long text (the drawing's SVG). */
function buildKey(mp, aspect) {
  try {
    return JSON.stringify([aspect, mp], function (k, v) {
      if (this === mp && (k === 'nx' || k === 'nz')) return undefined;
      return typeof v === 'string' && v.length > 512 ? undefined : v;
    });
  } catch (_) { return null; }
}

/** The filter's fn with the board's anatomy shaped in -- or the fn itself (anatomy None / absent, or amount 0).
 *  ctx = { cMultiplier: the filter's Macro multiplier, fold: (u, v, out) -> out.su / out.sv, terrain.js's foldUV (the
 *  SHAPE's fold), textureFold: the same for the TEXTURE's fold (core/fold.js; absent = fold) }.
 *  TEXTURE SYMMETRY (Fred 2026-12-26): the body follows the Macro hills, so it is found and laid by the SHAPE's symmetry
 *  (detectHills, the R / L sides); the filter's map it reshapes is read where Pass 1 reads it, through the TEXTURE's fold. */
export function withAnatomy(modeFunc, params, ctx) {
  const type = anatomyOf(params);
  const amount = amountOf(params);
  if (!type.sides || !(amount > 0)) return modeFunc;
  // the style's knobs (ANATOMY_TYPES `body`); absent = the constants (x 1, + 0: bit for bit as before)
  const knob = type.body || {};
  const replace0 = knob.replace ?? REPLACE, push = knob.push ?? 1;
  const grainK = knob.grain === undefined ? 1 : knobAt(knob.grain, amount);
  // 0..1: how far the low band moves to the body's version (amt) and how far the grain follows it; 1..2 (boost): the body's
  // version itself grows -- it takes over more of the low band and its push deepens through the smooth headroom curve
  // 1 - (1 - |d|)^boost (still < 1, so the output stays inside its band: no clamp); the move itself never passes 1
  const amt = Math.pow(Math.min(1, amount), AMOUNT_CURVE), follow = Math.pow(amount, AMOUNT_CURVE);
  const boost = Math.max(1, amount), replace = replace0 + (1 - replace0) * (boost - 1) / (ANATOMY_AMOUNT_MAX - 1);
  const folded = params.symmetry === 'x' || params.symmetry === 'radial'; // the SHAPE's (the body follows the hills)
  const tfold = ctx.textureFold || ctx.fold;
  const fo = {};
  let st = null;
  return (su, sv, aspect, mp, noiseRefs) => {
    const u = noiseRefs.rawU, v = noiseRefs.rawV;
    if (!st) {
      const key = buildKey(mp, aspect);
      if (key !== null && lastBuild && lastBuild.key === key) st = lastBuild.st;
      else {
        st = { ...type.sides(params, noiseRefs, aspect, { cMultiplier: ctx.cMultiplier, fold: ctx.fold, folded }),
          low: lowBand(modeFunc, mp, noiseRefs, aspect, tfold, grainK) };
        if (key !== null) lastBuild = { key, st };
      }
    }
    const ax = Math.abs(u - 0.5) * 2, yb = 1 - v, right = u >= 0.5;
    const g = !folded && !right ? st.L : st.R;
    const rel = bilinear(g.relief, g.W, g.H, ax, yb);
    // the grain follows the body: the map is read a little way along the body's gradient
    const dax = follow * bilinear(g.du, g.W, g.H, ax, yb), dyb = follow * bilinear(g.dv, g.W, g.H, ax, yb);
    const wu = u - (right ? 0.5 : -0.5) * dax, wv = v + dyb;
    tfold(wu, wv, fo); noiseRefs.rawU = wu; noiseRefs.rawV = wv;
    const map = modeFunc(fo.su, fo.sv, aspect, mp, noiseRefs);
    noiseRefs.rawU = u; noiseRefs.rawV = v;
    const L = st.low, low = bilinear(L.g, L.W, L.H, wu, wv), high = map - low;
    // the body's version of the low band, moved to by the amount; the grain back on top unchanged
    const base = low + replace * ((L.A + L.B) / 2 - low);
    const d0 = RELIEF * (2 * rel - 1);
    const d = boost === 1 ? d0 : Math.sign(d0) * (1 - Math.pow(1 - Math.abs(d0), boost));
    const body = base + push * (d >= 0 ? d * (L.B - base) : d * (base - L.A));
    return low + amt * (body - low) + grainK * high;
  };
}
