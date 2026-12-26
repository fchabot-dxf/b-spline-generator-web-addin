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
 *
 * PLANT styles (Fred 2026-12-26: "the plants go in the same dropdown as Anatomy" -- one style at a time, bodies or
 * plants): the dropdown's 'plant' group, one row per core/noise/leaf-veins.js LEAF_SPECIES. A leaf is fine detail, so it
 * never replaces the low band the way a body does: its relief (veins + cells) is ADDED on top of the filter's map, at
 * PLANT_GAIN x amount^AMOUNT_CURVE, so the filter's hills and grain stay and the veins sit crisp on them. Its sliders are
 * the PLANT_CONTROLS rows (shown for the plant styles only; the body rows for the bodies only).
 */
import { gauntSides } from './anatomy-gaunt.js';
import { backSides } from './anatomy-back.js';
import { elderSides } from './anatomy-elder.js';
import { boxBlur, bilinear } from './anatomy-fit.js';
import { tweaks as CHEST_TWEAKS } from './chest.js';
import { LEAF_SPECIES, PLANT_CONTROLS, plantRelief } from './leaf-veins.js';

/** The dropdown's groups, in order (main/anatomy-ui.js: one optgroup each; a style with no group -- None -- above them). */
export const ANATOMY_TYPE_GROUPS = Object.freeze([
  Object.freeze({ id: 'body', label: 'Anatomy' }),
  Object.freeze({ id: 'plant', label: 'Plant' }),
]);
/** The styles the Anatomy / Plant dropdown offers (its options, in order). A body: sides(params, noiseRefs, aspect, ctx) ->
 *  { R, L }: the relief (0..1) and the grain's warp (du, dv) over the half board (ax, yb), L for a board not mirrored.
 *  A plant: leaf, its core/noise/leaf-veins.js species (its relief is added on top of the map). */
export const ANATOMY_TYPES = Object.freeze([
  Object.freeze({ id: 'none', label: 'None', sides: null }),
  // sides read at call time: the bodies import ANATOMY_CONTROLS from here (a module cycle), so nothing is read at load
  Object.freeze({ id: 'gaunt', label: 'Gaunt', group: 'body', sides: (...a) => gauntSides(...a) }),
  Object.freeze({ id: 'back', label: 'Back', group: 'body', sides: (...a) => backSides(...a) }),     // PROTOTYPE (Fred 2026-12-25): Gaunt from behind
  Object.freeze({ id: 'elder', label: 'Old female', group: 'body', sides: (...a) => elderSides(...a) }), // PROTOTYPE (Fred 2026-12-25): old female chest, bony
  ...LEAF_SPECIES.map((sp) => Object.freeze({ id: sp.id, label: sp.label, group: 'plant', sides: null, leaf: sp })),
]);
const BODY_IDS = Object.freeze(ANATOMY_TYPES.filter((t) => t.group === 'body').map((t) => t.id));
const PLANT_IDS = Object.freeze(ANATOMY_TYPES.filter((t) => t.leaf).map((t) => t.id));
const VEINED_IDS = Object.freeze(ANATOMY_TYPES.filter((t) => t.leaf && t.leaf.layout !== 'none').map((t) => t.id));
export const ANATOMY_DEFAULT = 'none';

/** The body sliders for every Anatomy style (Fred 2026-12-25: the Anatomical filter's body sliders on every filter; "More of
 *  it"; "Shouldn't the vertebral column have a slider"). ONE table, read by every body (anatomy-gaunt.js / -back.js /
 *  -elder.js) through anatomyControls() and by the Edit Filter box (main/anatomy-ui.js, one row each); each body applies
 *  a row to its own parts: ribs -> its rib bands and costal edge; softTissue -> its muscle bulk and how thick its skin
 *  drapes (never the breasts); abdomen -> its belly hollow and navel (Back: the lumbar groove and the dimples);
 *  skinDetail -> its creases, folds and fine crepe; ribAngle -> the rib slope (degrees ADDED to the seed's own); spine ->
 *  the vertebra bumps and the groove between the muscle columns (Back only: `styles`).
 *  A row with a chestKey IS the chest filter's own slider (core/noise/chest.js tweaks: its label, default, range and step;
 *  the board stores the same values in P[key]) -- on the chest filter itself the styles read the filter's own value
 *  (anatomyChestLink below), so there is one set. A value moves the body by value / default (exact 1 at the default, so
 *  the default is today's body bit for bit); past the default, `gain` x that ("More of it": the end of a slider moves the
 *  board clearly), below it straight down to none at 0. */
const CHEST_SCHEMA = Object.fromEntries(CHEST_TWEAKS.map((t) => [t.key, t]));
const fromChest = (row) => {
  const t = CHEST_SCHEMA[row.chestKey];
  return { label: t.label, default: t.default, min: t.min, max: t.max, step: t.step, desc: t.desc, ...row };
};
/** The body rows (below) apply to the bodies only (their own `styles` narrow it further), the plant rows to the plants
 *  (a `veins` row: the species with veins). */
const BODY_CONTROLS = [
  fromChest({ key: 'anatomySoftTissue', id: 'softTissue', chestKey: 'pectoralStrength', gain: 3.5 }),
  fromChest({ key: 'anatomyAbdomen', id: 'abdomen', chestKey: 'absStrength', gain: 10 }),
  fromChest({ key: 'anatomyRibs', id: 'ribs', chestKey: 'ribStrength', gain: 6 }),
  fromChest({ key: 'anatomySkinDetail', id: 'skinDetail', chestKey: 'skinDetail', gain: 12 }),
  fromChest({ key: 'anatomyRibAngle', id: 'ribAngle', chestKey: 'ribAngle', shape: true, desc: 'Rib angle in degrees, added to the seed\'s own (+ sweeps down, - sweeps up)' }),
  { key: 'anatomySpine', id: 'spine', label: 'Spine', default: 1, min: 0, max: 3, step: 0.05, gain: 4, styles: Object.freeze(['back']),
    desc: 'The vertebrae and the groove between the back muscles' },
  // the offsets (Fred 2026-12-25 "offset sliders for anatomic features" -> "Position"): the parts MOVE, up (+) or down (-),
  // in board heights, on top of the seed fit (anatomy-gaunt.js makeWarp, OFFSET_BANDS); vertical only -- the body is
  // mirrored on the centre line. Every style, every filter (no chestKey: the chest filter has none).
  { key: 'anatomyBodyOffset', id: 'bodyOffset', label: 'Body Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the whole body up (+) or down (-), in board heights' },
  { key: 'anatomyChestOffset', id: 'chestOffset', label: 'Chest Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the rib cage (ribs, costal edge, breasts, shoulder blades) up (+) or down (-) on the body' },
  { key: 'anatomyBellyOffset', id: 'bellyOffset', label: 'Belly Offset', default: 0, min: -0.25, max: 0.25, step: 0.01, shape: true,
    desc: 'Moves the belly (navel, hollow, creases; on Back the lumbar groove, dimples and hips) up (+) or down (-) on the body' },
];
export const ANATOMY_CONTROLS = Object.freeze([
  ...BODY_CONTROLS.map((r) => Object.freeze({ styles: BODY_IDS, ...r })),
  ...PLANT_CONTROLS.map((r) => Object.freeze({ ...r, styles: r.veins ? VEINED_IDS : PLANT_IDS })),
]);
/** On the chest filter the styles read the chest filter's own sliders (P.filterTweaks.chest[chestKey]) -- a NEW board's
 *  value only (core/state.js NEW_BOARD_ONLY_KEYS): a board saved before has no key, its styles never read the chest's
 *  sliders, and its heights stay bit for bit (main/app-init.js MIGRATIONS 'anatomy-chest-link-off'). */
export const ANATOMY_CHEST_FILTER = 'chest'; // the Anatomical filter (core/noise/chest.js): its sliders are the chestKey rows
export const anatomyReadsChest = (params) => params?.noiseType === ANATOMY_CHEST_FILTER && params?.anatomyChestLink === true;
/** Whether a row applies to the board's style (a row with `styles` only to those). */
export const controlApplies = (c, params) => !c.styles || c.styles.includes(anatomyOf(params).id);
/** The value a row holds on the board (absent / not a number = its default; past its range = its end). */
export function controlValue(c, params) {
  const raw = c.chestKey && anatomyReadsChest(params) ? params.filterTweaks?.chest?.[c.chestKey] : params?.[c.key];
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(c.max, Math.max(c.min, raw)) : c.default;
}
/** The board's params with the body sliders at their defaults (the reference body the sliders are measured against), or
 *  null when they already are. */
export function defaultControlParams(params) {
  const body = ANATOMY_CONTROLS.filter((c) => !c.plant);
  if (body.every((c) => controlValue(c, params) === c.default)) return null;
  const base = { ...params, anatomyChestLink: false };
  for (const c of body) delete base[c.key];
  return base;
}
/** What the bodies apply, by id: { ribs, softTissue, abdomen, skinDetail, spine } multipliers (1 = today's body),
 *  ribAngle in degrees (0 = the seed's own) and the offsets { bodyOffset, chestOffset, bellyOffset } (0 = in place). */
export function anatomyControls(params) {
  const out = {};
  for (const c of ANATOMY_CONTROLS) {
    if (c.plant) continue; // the plant rows: core/noise/leaf-veins.js reads them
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

const AMOUNT_CURVE = 0.6;          // amount -> effect: amount^this, so the middle of the slider already shows
const RELIEF = 0.9;                // the body's push: d = RELIEF * (2 * relief - 1), |d| < 1
const REPLACE = 0.8;               // how much of the low band the body takes over (toward the band's middle)
const HIGH_MARGIN = 1.5;           // the room kept for the grain: this x its largest swing on the low-band grid
const EXPAND = 2;                  // the body's band: the filter's span widened this much about its middle
const LOW_NY = 160, LOW_BLUR = 4;  // the low band: a grid over the board, box-blurred twice by LOW_BLUR cells
const PLANT_GAIN = 0.5;            // a plant's relief (veins ~0.8, cells ~0.3 at the defaults) on top of the map, at amount 1 (MEASURED 2026-12-26: 0.35 was lost in Smooth Hills' grain; 0.8 made the veins tall ridges in 3D, Fred: "less strong")

let lastBuild = null; // the same board asked again (terrainFitRange's sampler, then the heightmap's): one build

/** The map's low band over the board (u, v), and the band [A, B] the body moves it in. */
function lowBand(modeFunc, mp, noiseRefs, aspect, fold) {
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
  let A = lo + HIGH_MARGIN * hNeg, B = hi - HIGH_MARGIN * hPos;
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
 *  ctx = { cMultiplier: the filter's Macro multiplier, fold: (u, v, out) -> out.su / out.sv, terrain.js's foldUV }. */
export function withAnatomy(modeFunc, params, ctx) {
  const type = anatomyOf(params);
  const amount = Math.min(ANATOMY_AMOUNT_MAX, Math.max(0, Number(params.anatomyAmount ?? ANATOMY_AMOUNT_DEFAULT)));
  if (type.leaf && amount > 0) {
    // a plant: its relief on top of the map, at the filter's own (su, sv) -- folded like the map, so a mirrored board
    // stays exactly mirrored
    const k = PLANT_GAIN * Math.pow(amount, AMOUNT_CURVE), sp = type.leaf;
    return (su, sv, aspect, mp, noiseRefs) =>
      modeFunc(su, sv, aspect, mp, noiseRefs) + k * plantRelief(sp, su, sv, aspect, mp, noiseRefs, ctx.cMultiplier);
  }
  if (!type.sides || !(amount > 0)) return modeFunc;
  // 0..1: how far the low band moves to the body's version (amt) and how far the grain follows it; 1..2 (boost): the body's
  // version itself grows -- it takes over more of the low band and its push deepens through the smooth headroom curve
  // 1 - (1 - |d|)^boost (still < 1, so the output stays inside its band: no clamp); the move itself never passes 1
  const amt = Math.pow(Math.min(1, amount), AMOUNT_CURVE), follow = Math.pow(amount, AMOUNT_CURVE);
  const boost = Math.max(1, amount), replace = REPLACE + (1 - REPLACE) * (boost - 1) / (ANATOMY_AMOUNT_MAX - 1);
  const folded = params.symmetry === 'x' || params.symmetry === 'radial';
  const fo = {};
  let st = null;
  return (su, sv, aspect, mp, noiseRefs) => {
    const u = noiseRefs.rawU, v = noiseRefs.rawV;
    if (!st) {
      const key = buildKey(mp, aspect);
      if (key !== null && lastBuild && lastBuild.key === key) st = lastBuild.st;
      else {
        st = { ...type.sides(params, noiseRefs, aspect, { cMultiplier: ctx.cMultiplier, fold: ctx.fold, folded }),
          low: lowBand(modeFunc, mp, noiseRefs, aspect, ctx.fold) };
        if (key !== null) lastBuild = { key, st };
      }
    }
    const ax = Math.abs(u - 0.5) * 2, yb = 1 - v, right = u >= 0.5;
    const g = !folded && !right ? st.L : st.R;
    const rel = bilinear(g.relief, g.W, g.H, ax, yb);
    // the grain follows the body: the map is read a little way along the body's gradient
    const dax = follow * bilinear(g.du, g.W, g.H, ax, yb), dyb = follow * bilinear(g.dv, g.W, g.H, ax, yb);
    const wu = u - (right ? 0.5 : -0.5) * dax, wv = v + dyb;
    ctx.fold(wu, wv, fo); noiseRefs.rawU = wu; noiseRefs.rawV = wv;
    const map = modeFunc(fo.su, fo.sv, aspect, mp, noiseRefs);
    noiseRefs.rawU = u; noiseRefs.rawV = v;
    const L = st.low, low = bilinear(L.g, L.W, L.H, wu, wv), high = map - low;
    // the body's version of the low band, moved to by the amount; the grain back on top unchanged
    const base = low + replace * ((L.A + L.B) / 2 - low);
    const d0 = RELIEF * (2 * rel - 1);
    const d = boost === 1 ? d0 : Math.sign(d0) * (1 - Math.pow(1 - Math.abs(d0), boost));
    const body = d >= 0 ? base + d * (L.B - base) : base + d * (base - L.A);
    return low + amt * (body - low) + high;
  };
}
