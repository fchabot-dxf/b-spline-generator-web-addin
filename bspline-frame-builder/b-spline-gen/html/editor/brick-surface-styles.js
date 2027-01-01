/**
 * editor/brick-surface-styles.js — F35 item 18 (2): the brick SURFACE STYLE, Clean | Weathered,
 * declared as data. A style never changes the 2D layout, only how the height mask
 * (editor-brick-height-mask.js) reads each brick, so it is a 3D-only setting
 * (P.brickSettings.surfaceStyle, main/brick-panel.js SURFACE_ONLY_SETTING_KEYS).
 *
 * Clean declares nothing: it is exactly the set's own look (core/bricks/library.js heightProfile),
 * byte-identical to before this existed. Weathered (Fred: worn noisy edges, per-brick top jitter,
 * pitted contrast) is overrides on top of the set's own declaration:
 *  - profileScale: multipliers on the set's own heightProfile fields (so a set with a bigger or
 *    smaller declared profile keeps its own proportions) -- wider worn shoulders, a flatter crown,
 *    many more and bigger chips, a bigger share of the photo surface;
 *  - profileSet: absolute heightProfile fields (edgeNoiseIn/edgeNoiseScaleIn: the shoulder's
 *    distance-to-edge perturbed by noise = ragged worn edges; read by core/bricks/height-profile.js,
 *    inert where the engine does not read them);
 *  - pitGain: the photo detail's NEGATIVE half (pits, cracks) amplified, the positive half kept;
 *  - wear (Fred, turn 189: "they should have different levels", then "a slider"): ONE 0..1 WEAR amount
 *    interpolating its declared ranges -- edge wear `edgeNoiseIn`, pit contrast `pitGain` and the extra seeded
 *    per-brick top offset `topJitterIn` (+/-, on top of the layout's own jitter), each linear from the range's
 *    first value (wear 0) to its last (wear 1); `default` is where a new board starts.
 *    The grid Fred marked (shots/seat37/f35item18_weathered_grid.png) is this range's diagonal.
 * settings-overlap (Fred 2026-12-29, the advisor applying "grout depth is grout depth" / "Finish writes only what it shows"):
 * the style no longer deepens the joints (its hidden jointDepthScale 1.6: the carved joint IS the Joint depth row) and no
 * longer switches the grout profile (its groutProfile 'recessed' swap and the remembered profile, groutProfileBeforeStyle);
 * its top jitter follows the Wear (0 at Wear 0, the 0.012 in it always had at the default 0.5).
 * Values are inches like every other brick field, declared, not measured; tuned on 3D close-ups.
 */
import { mulberry32, seedFor } from '../core/bricks/index.js';

export const BRICK_SURFACE_STYLES = Object.freeze({
  clean: Object.freeze({ id: 'clean', label: 'Clean', title: 'The brick set as declared: crisp edges, light chips, flush joints' }),
  weathered: Object.freeze({
    id: 'weathered',
    label: 'Weathered',
    title: 'Worn ragged edges, uneven tops, pitted faces',
    profileScale: Object.freeze({ edgeRadiusIn: 1.8, crown: 0.5, chipRate: 5, chipSizeIn: 1.8, surfaceShare: 2.5 }),
    profileSet: Object.freeze({ edgeNoiseScaleIn: 0.06 }),
    // topJitterIn [0, 0.024]: 0.012 in at the default Wear 0.5, as the fixed value it was (settings-overlap: 0 at Wear 0)
    wear: Object.freeze({ default: 0.5, edgeNoiseIn: Object.freeze([0, 0.04]), pitGain: Object.freeze([1, 4]), topJitterIn: Object.freeze([0, 0.024]) }),
  }),
});

export const DEFAULT_SURFACE_STYLE = 'clean';

/** FINISH (the Bricks regroup, owner 2026-12-28: Easy's "Finish: New / Weathered / Ruin"): one tap sets the board's ONE Wear
 *  (surfaceWear, WEAR GENERAL below) -- New = Wear 0, Weathered = Wear 0.5 -- so a Finish is a shortcut to a point of the Wear
 *  slider, never a second source. settings-overlap (Fred 2026-12-29, "Finish writes only what it shows"): no joints, no crumble.
 *  (Ruin, retired, keeps its crumble so a saved Ruin board still reads Ruin; it is never written: its chip is the board's own,
 *  tapping it changes nothing.) A finish is current exactly while every field it `sets` holds its value (main/brick-panel.js
 *  finishOf), else the row reads "Custom". A new board IS New (core/state.js DEFAULT: Wear 0). `note` says what it does. */
export const BRICK_FINISHES = Object.freeze([
  Object.freeze({ id: 'new', label: 'New', note: 'Crisp edges, no wear.',
    sets: Object.freeze({ surfaceWear: 0 }) }),
  Object.freeze({ id: 'weathered', label: 'Weathered', note: 'Worn ragged edges, uneven pitted tops.',
    sets: Object.freeze({ surfaceWear: 0.5 }) }),
  // `retired` (owner 2026-12-28, with Missing bricks: "Remove Ruin too"): not offered -- its chip shows only on a saved board
  // whose settings are Ruin's (main/brick-panel.js syncFinishRow), which keeps them and lays as before
  Object.freeze({ id: 'ruin', label: 'Ruin', note: 'Heavily worn, about 30 % of the bricks missing (mostly from the top).', retired: true,
    sets: Object.freeze({ surfaceWear: 1, suppression: 0.3 }) }),
]);

const lerp = ([a, b], t) => a + (b - a) * t;

/** WEAR GENERAL (Fred 2027-01-01, "wear should be a general feature slider that applies to everything"): below this Wear the
 *  style's shape overrides (profileScale: wider shoulders, more chips, a bigger photo share) ramp in from the set's own look, so
 *  the ONE slider runs from crisp (0 = the set as declared, exactly New) to fully worn with no jump; from here up they are the
 *  Weathered look as tuned (the Weathered finish sits here: it looks as before). */
export const WEAR_FULL_SHAPE_AT = 0.5;

/** The style with its WEAR resolved (a copy): `wear` 0..1 (clamped; absent/non-finite = the style's own
 *  default) sets edgeNoiseIn, pitGain and topJitterIn along their declared ranges, and its profileScale
 *  multipliers ramp from 1 (Wear 0) to their declared values (Wear >= WEAR_FULL_SHAPE_AT). A style without
 *  `wear` is returned as-is. */
export function styleAtWear(style, wear) {
  if (!style || !style.wear) return style;
  const w = Number.isFinite(Number(wear)) && wear !== null && wear !== '' ? Math.max(0, Math.min(1, Number(wear))) : style.wear.default;
  const k = Math.min(1, w / WEAR_FULL_SHAPE_AT);
  return {
    ...style,
    ...(style.profileScale ? { profileScale: Object.fromEntries(Object.entries(style.profileScale).map(([f, m]) => [f, 1 + (m - 1) * k])) } : {}),
    profileSet: { ...(style.profileSet || {}), edgeNoiseIn: lerp(style.wear.edgeNoiseIn, w) },
    pitGain: lerp(style.wear.pitGain, w),
    ...(style.wear.topJitterIn ? { topJitterIn: lerp(style.wear.topJitterIn, w) } : {}),
    wearResolved: w,
  };
}

/** The declared style for an id; anything unknown (or a saved session without the key) is Clean.
 *  An inline style DECLARATION (an object of this table's shape) is returned as-is -- how a tuning
 *  grid renders candidate values (tools/repro/f35item18_weathered_grid_shots.mjs) before they are
 *  frozen into this table; the UI only ever stores ids. */
export function surfaceStyleById(id) {
  if (id && typeof id === 'object') return id;
  return BRICK_SURFACE_STYLES[id] || BRICK_SURFACE_STYLES[DEFAULT_SURFACE_STYLE];
}

/** WEAR, ONE SLIDER (Fred 2026-12-28, "merge wear into one slider"): the Wear also carves each brick's photo texture into its
 *  face on a 'stand' board, WEAR_DEPTH_PER_WEAR inches per unit of Wear (the height mask's wearIn, derived: boardWearLook). */
export const WEAR_DEPTH_PER_WEAR = 0.04;
/** The Wear depth (inches) the Wear `w` carves (rounded to 1e-6 in, float noise off the slider's steps). */
export const wearInAtWear = (w) => Math.round(WEAR_DEPTH_PER_WEAR * Math.max(0, Math.min(1, Number(w) || 0)) * 1e6) / 1e6;

/** WEAR GENERAL (Fred 2027-01-01, "wear should be a general feature slider that applies to everything; remove layer-specific
 *  wear"): the board's ONE Wear, 0..1 -- brickSettings.surfaceWear, the Brick tab's General > Brick top slider. It wears every
 *  brick, stone (heightProfile.wearWholeFace), ornament and quoin face (core/bricks/height-profile.js ornamentWearIn) of every
 *  brick layer alike; nothing else stores a wear. A saved board's older fields are FOLDED in on read, never rewritten: its
 *  surface style (Clean = Wear 0; Weathered = its Wear, 0.5 if absent) and its own Wear depth (wearIn: dropped, the depth
 *  follows the Wear). The user's slider or Finish drops those old fields (main/brick-panel.js). */
export function boardWearOf(settings) {
  const s = settings || {};
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : d);
  if (s.surfaceStyle !== undefined && s.surfaceStyle !== null) { // a saved board from before (Finish wrote a surface style)
    const style = surfaceStyleById(s.surfaceStyle);
    return style.wear ? num(s.surfaceWear, style.wear.default) : 0;
  }
  return num(s.surfaceWear, 0);
}
/** The fields a saved board may still hold from before the Wear was general (folded in by boardWearOf). */
export const LEGACY_WEAR_FIELDS = Object.freeze(['surfaceStyle', 'wearIn']);
/** What the height mask reads for the board's Wear: Wear 0 = the Clean style exactly (the set as declared), else the Weathered
 *  style at that Wear; the 'stand' board's photo-texture depth on its line. */
export function boardWearLook(settings) {
  const w = boardWearOf(settings);
  return { surfaceStyle: w > 0 ? 'weathered' : 'clean', surfaceWear: w, wearIn: wearInAtWear(w) };
}

// fractions of the relief budget, never above 1 (height-profile.js clamps surfaceShare too)
const UNIT_FIELDS = ['chipRate', 'surfaceShare'];

/** `set` with the style's heightProfile overrides applied (a copy; the library set is frozen).
 *  A style with no overrides returns `set` itself. */
export function styledSet(set, style) {
  if (!style || (!style.profileScale && !style.profileSet)) return set;
  const hp = { ...(set.heightProfile || {}) };
  for (const [k, f] of Object.entries(style.profileScale || {})) {
    if (typeof hp[k] !== 'number') continue;
    hp[k] *= f;
    if (UNIT_FIELDS.includes(k)) hp[k] = Math.min(1, hp[k]);
  }
  Object.assign(hp, style.profileSet || {});
  return { ...set, heightProfile: hp };
}

/** The adapter's photo-detail callback with the style's pit contrast (negative half x pitGain). */
export function styledDetail(sampleDetailAt, style) {
  const gain = style && style.pitGain;
  if (!sampleDetailAt || !(gain > 0) || gain === 1) return sampleDetailAt;
  return (x, y, brick) => {
    const d = sampleDetailAt(x, y, brick);
    return d < 0 ? d * gain : d;
  };
}

function hashId(id) {
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

/** The style's extra top offset for one brick (inches, +/- topJitterIn), seeded by (seed, brick id)
 *  so a re-mask gives every brick the same offset again. 0 for a style without it. */
export function styleTopJitter(style, seed, brickId) {
  const amp = style && style.topJitterIn;
  if (!(amp > 0)) return 0;
  return (mulberry32(seedFor(seed, 'weather-top', hashId(brickId)))() * 2 - 1) * amp;
}
