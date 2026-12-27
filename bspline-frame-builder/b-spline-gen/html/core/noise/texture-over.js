/**
 * texture-over.js -- the Anatomy and Plant textures' "Over features below" (Fred 2026-12-27: "Anatomical and plant also cover
 * the features, can it be a choice"; the cross-type row's wording, main/layer-stack.js FEATURE_CARD_ROWS 'over').
 *
 * MEASURED before (tests/texture-cover-choice.test.js): both textures are part of the TERRAIN (core/terrain.js: the filter's
 * map -> withAnatomy -> withPlant, inside generateHeightmap); every feature is stamped on that terrain afterwards
 * (core/engine/rebuild.js buildHeights -> applyStampLayers), so a feature's height = the textured terrain + its own relief:
 * the texture runs over the features too, its relief riding on their tops. That is 'cover' (a saved board's; absent = it).
 *   cover      the texture runs over the features too (exactly as before: no extra work, the heights bit for bit)
 *   intersect  (owner 2026-12-27: "I'd rather it intersects") the features are built on the CLEAN surface -- the terrain WITHOUT
 *              that texture, fitted with the textured terrain's range, so only the texture's relief goes -- and the textured
 *              surface stays everywhere; the two meet where they cross: raised max, carved min (core/engine/texture-intersect.js).
 *              A V-bit slope rises out of the texture, the texture runs right up to where it emerges: no seam, no knock-out.
 * A NEW board starts on 'intersect' (Fred 2026-12-27; core/state.js DEFAULT + NEW_BOARD_ONLY_KEYS); a saved board keeps 'cover'
 * (main/app-init.js MIGRATIONS 'texture-over-cover' writes it); an absent key still reads 'cover' here.
 * One row per texture: TEXTURE_OVER (P key, how the texture is switched off for the terrain under the features).
 */
import { anatomyOf, ANATOMY_AMOUNT_DEFAULT } from './anatomy.js';
import { plantOf } from './leaf-veins.js';
import { UI_LABELS } from '../frame-labels.js';

/** The choices, in order ([value, label]); the first is what an absent key reads (a saved board's). */
export const TEXTURE_OVER_OPTIONS = Object.freeze([Object.freeze(['cover', 'Cover']), Object.freeze(['intersect', 'Intersect'])]);
export const TEXTURE_OVER_DEFAULT = 'cover';
export const TEXTURE_OVER_HELP = 'Cover: the texture runs over the features too, its relief rides on their tops. Intersect: the features keep their own clean shape and meet the texture where they cross it.';

/** Per texture: its P key, whether it shapes the board now (active: the same test its own withAnatomy / withPlant makes),
 *  and the params that take it off for the clean surface (off). */
export const TEXTURE_OVER = Object.freeze([
  Object.freeze({ id: 'anatomy', key: 'anatomyOver', active: (p) => !!anatomyOf(p).sides && Number(p.anatomyAmount ?? ANATOMY_AMOUNT_DEFAULT) > 0,
    off: Object.freeze({ anatomy: 'none' }) }),
  Object.freeze({ id: 'plant', key: 'plantOver', active: (p) => !!plantOf(p).leaf && (typeof p.plantAmount === 'number' && Number.isFinite(p.plantAmount) ? p.plantAmount : 0.6) > 0,
    off: Object.freeze({ plant: 'none' }) }),
]);

/** A texture's choice on the board ('cover' for absent / unknown). */
export const textureOverOf = (p, key) => (TEXTURE_OVER_OPTIONS.some(([v]) => v === (p && p[key])) ? p[key] : TEXTURE_OVER_DEFAULT);

/** The params that take off every ACTIVE texture on Intersect (the clean surface's), or null (none: the heights exactly as before). */
export function intersectOff(p) {
  const on = TEXTURE_OVER.filter((t) => t.active(p) && textureOverOf(p, t.key) === 'intersect');
  return on.length ? Object.assign({}, ...on.map((t) => t.off)) : null;
}

/**
 * The terrain WITHOUT some textures, for the same board (`tParams`: rebuild.js terrainParams): the textures' params taken off
 * (`off`), fitted with the textured terrain's range (fitFrom), so the two differ by those textures' relief alone. ONE rule:
 * Intersect's clean surface (intersectOff, core/engine/rebuild.js) and a layer's Texture < 100 % shape (shapeOnlyOff) both
 * build their bare terrain through it.
 * `grainMinIn` (Intersect): a Carved texture relief hangs from the textured grain's minimum -- the grain itself stays there.
 */
export const bareTerrainParams = (tParams, off, grainMinIn) => ({ ...tParams, ...off, fitFrom: tParams,
  ...(Number.isFinite(grainMinIn) ? { grainMinIn } : {}) });

/** FOLLOW TEXTURE off (core/stamp/pass-fields.js surfaceFollowOf): the terrain's SHAPE = the terrain before its texture --
 *  the filter's fine grain off (Texture Strength 0: the fine value at its neutral 0.5, core/terrain.js; on a 'Flat (no hills)'
 *  board the flat surface itself) and Anatomy / Plant off. The coarse hills, the Flatten band, the edge fade, the smoothing and
 *  the sculpt stay: they are the shape. Why this and not a blurred copy: it is exact (no radius to pick, no hills shaved,
 *  no grain left at the layer's edge), and it is the very terrain the Texture Strength slider already shows at 0.
 *  -> the params to take off, or null when the board has no texture to take off (its terrain IS its shape). */
export function shapeOnlyOff(p) {
  const grain = (p && p.textureStrength != null ? Number(p.textureStrength) : 1) !== 0;
  const on = TEXTURE_OVER.filter((t) => t.active(p));
  return grain || on.length ? Object.assign(grain ? { textureStrength: 0 } : {}, ...on.map((t) => t.off)) : null;
}

/** A texture panel's row (main/control-groups.js type 'choice': main/anatomy-ui.js, main/plant-ui.js): the cross-type row's
 *  label, Full tier like it (main/layer-stack.js FEATURE_CARD_ROWS 'over'). */
export const textureOverRow = (key) => Object.freeze({ key, id: 'over', type: 'choice', tier: 'full', label: UI_LABELS.overFeaturesBelow,
  options: TEXTURE_OVER_OPTIONS, desc: TEXTURE_OVER_HELP });
