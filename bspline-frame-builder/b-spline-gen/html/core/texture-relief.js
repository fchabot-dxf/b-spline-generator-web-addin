/**
 * core/texture-relief.js -- TERRAIN TEXTURE > Relief (Fred 2026-11-30, "Can we allow filters to carve too with a toggle?"),
 * P.textureRelief, declared. On a 'Flat (no hills)' board (P.shapeFlat) 'raised' adds the texture's grain above the surface
 * height (H = surface + max(0, g) * carveZ, as before), 'carved' cuts the same grain down from it (H = surface - max(0, g) *
 * carveZ); the Flatten band's flat takes the same sign (core/terrain.js generateHeightmap, the one reader). A hills board
 * never reads it. Absent (every board saved before) = 'raised' = the heights bit for bit (tests/texture-relief.test.js;
 * main/app-init.js MIGRATIONS 'texture-relief-raised'). The panel's buttons: one per key (main/terrain-shape-flat.js).
 * Data only (no imports): the engine and the panel both read it.
 */
export const TEXTURE_RELIEF = Object.freeze({
  raised: Object.freeze({ label: 'Raised', title: 'The texture stands up from the surface height' }),
  carved: Object.freeze({ label: 'Carved', title: 'The texture is cut down into the surface height' }),
});
export const TEXTURE_RELIEF_DEFAULT = 'raised';
/** The board's relief: its declared value, else the default (absent / unknown = 'raised'). */
export const textureReliefOf = (params) => (params && TEXTURE_RELIEF[params.textureRelief] ? params.textureRelief : TEXTURE_RELIEF_DEFAULT);
