/**
 * editor/brick-surface-styles.js — F35 item 18 (2): the brick SURFACE STYLE, Clean | Weathered,
 * declared as data. A style never changes the 2D layout, only how the height mask
 * (editor-brick-height-mask.js) reads each brick, so it is a 3D-only setting
 * (P.brickSettings.surfaceStyle, main/brick-panel.js SURFACE_ONLY_SETTING_KEYS).
 *
 * Clean declares nothing: it is exactly the set's own look (core/bricks/library.js heightProfile),
 * byte-identical to before this existed. Weathered (Fred: worn noisy edges, per-brick top jitter,
 * pitted contrast, deep dark joints) is overrides on top of the set's own declaration:
 *  - profileScale: multipliers on the set's own heightProfile fields (so a set with a bigger or
 *    smaller declared profile keeps its own proportions) -- wider worn shoulders, a flatter crown,
 *    many more and bigger chips, a bigger share of the photo surface;
 *  - profileSet: absolute heightProfile fields (edgeNoiseIn/edgeNoiseScaleIn: the shoulder's
 *    distance-to-edge perturbed by noise = ragged worn edges; read by core/bricks/height-profile.js,
 *    inert where the engine does not read them);
 *  - pitGain: the photo detail's NEGATIVE half (pits, cracks) amplified, the positive half kept;
 *  - topJitterIn: an extra seeded per-brick top offset (+/-), on top of the layout's own jitter;
 *  - jointDepthScale: multiplies the grout's own recess depth (P.brickSettings.grout.depthIn) when the
 *    grout profile is Recessed -- deeper joints read dark in the shading. Flush = no recess in every
 *    style (advisor, turn 181: ONE joint-recess implementation, driven by the grout profile);
 *  - wear (Fred, turn 189: "they should have different levels", then "a slider"): ONE 0..1 WEAR amount
 *    interpolating its declared ranges -- edge wear `edgeNoiseIn` and pit contrast `pitGain`, both linear
 *    from the range's first value (wear 0) to its last (wear 1); `default` is where a new board starts.
 *    The grid Fred marked (shots/seat37/f35item18_weathered_grid.png) is this range's diagonal.
 *  - groutProfile: picking the style switches the grout profile to this (Weathered -> Recessed, so its
 *    deep joints show); going back to a style without one restores the profile it replaced, unless the
 *    user picked a grout profile in between (main/brick-panel.js setSurfaceStyle, advisor turn 183).
 * Values are inches like every other brick field, declared, not measured; tuned on 3D close-ups.
 */
import { mulberry32, seedFor } from '../core/bricks/index.js';

export const BRICK_SURFACE_STYLES = Object.freeze({
  clean: Object.freeze({ id: 'clean', label: 'Clean', title: 'The brick set as declared: crisp edges, light chips, flush joints' }),
  weathered: Object.freeze({
    id: 'weathered',
    label: 'Weathered',
    title: 'Worn ragged edges, uneven tops, pitted faces, deep joints',
    profileScale: Object.freeze({ edgeRadiusIn: 1.8, crown: 0.5, chipRate: 5, chipSizeIn: 1.8, surfaceShare: 2.5 }),
    profileSet: Object.freeze({ edgeNoiseScaleIn: 0.06 }),
    wear: Object.freeze({ default: 0.5, edgeNoiseIn: Object.freeze([0, 0.04]), pitGain: Object.freeze([1, 4]) }),
    topJitterIn: 0.012,
    jointDepthScale: 1.6,
    groutProfile: 'recessed',
  }),
});

export const DEFAULT_SURFACE_STYLE = 'clean';

/** FINISH (the Bricks regroup, owner 2026-12-28: Easy's "Finish: New / Weathered / Ruin"): one tap sets the EXISTING brick
 *  fields a look is made of -- the Surface style above, its Wear (surfaceWear), the 'stand' board's Wear depth (wearIn,
 *  inches, read on a new board only) and the Crumble (suppression, the share of bricks missing). Nothing new is stored: a
 *  finish is current exactly while every field it `sets` holds its value (main/brick-panel.js finishOf), else the row
 *  reads "Custom". Honest names (audit 2: Surface Clean with Wear 0.05 still wore 79 % of the brick tops): New sets the
 *  wear to 0 as well, so a New brick is really unworn. A new board IS New (core/state.js DEFAULT: clean, wear 0, crumble 0),
 *  so no saved or new board changes until the user taps one. `note` says what the finish does, under the row. */
export const BRICK_FINISHES = Object.freeze([
  Object.freeze({ id: 'new', label: 'New', note: 'Crisp edges, no wear, every brick there.',
    sets: Object.freeze({ surfaceStyle: 'clean', wearIn: 0, suppression: 0 }) }),
  Object.freeze({ id: 'weathered', label: 'Weathered', note: 'Worn ragged edges, pitted tops, deep joints; every brick there.',
    sets: Object.freeze({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02, suppression: 0 }) }),
  // `retired` (owner 2026-12-28, with Missing bricks: "Remove Ruin too"): not offered -- its chip shows only on a saved board
  // whose settings are Ruin's (main/brick-panel.js syncFinishRow), which keeps them and lays as before
  Object.freeze({ id: 'ruin', label: 'Ruin', note: 'Heavily worn, about 30 % of the bricks missing (mostly from the top).', retired: true,
    sets: Object.freeze({ surfaceStyle: 'weathered', surfaceWear: 1, wearIn: 0.04, suppression: 0.3 }) }),
]);

const lerp = ([a, b], t) => a + (b - a) * t;

/** The style with its WEAR resolved (a copy): `wear` 0..1 (clamped; absent/non-finite = the style's own
 *  default) sets edgeNoiseIn and pitGain along their declared ranges. A style without `wear` is returned
 *  as-is. */
export function styleAtWear(style, wear) {
  if (!style || !style.wear) return style;
  const w = Number.isFinite(Number(wear)) && wear !== null && wear !== '' ? Math.max(0, Math.min(1, Number(wear))) : style.wear.default;
  return {
    ...style,
    profileSet: { ...(style.profileSet || {}), edgeNoiseIn: lerp(style.wear.edgeNoiseIn, w) },
    pitGain: lerp(style.wear.pitGain, w),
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
