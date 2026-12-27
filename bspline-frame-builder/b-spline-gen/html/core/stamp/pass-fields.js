/**
 * core/stamp/pass-fields.js -- the per-layer stamp fields the layer stack's card rows added where a type had none (Fred
 * 2026-11-27; main/layer-stack.js FEATURE_CARD_ROWS). Each is STORED only once set (absent = the layer exactly as before,
 * AGENTS.md rule 3) and copied onto the layer's pass by its builder; core/engine/apply-stamp-layers.js reads the pass.
 *
 *   zOffset      art + bricks (an editor layer's `zOffset`; P.brickSettings.zOffset): inches, the SAME meaning the STL /
 *                height records' own Z offset has -- (carve ? -1 : 1) * zOffset over the layer's covered points (a Flat
 *                brick: on top of its plane). The STL's is its position.z, the height patch's its record zOffset.
 *   suppression  STL + height records (`suppression`, 0..1, "Ground under it"): the terrain under the layer pulled toward its
 *                smoothed copy, through the one suppression step every pass already has; smoothed over GROUND_SMOOTHING_CELLS
 *                (a Draw layer's default Smoothing radius). Art and bricks have theirs already (layer.suppression).
 *   softness     height records + bricks (`softness`, inches; P.brickSettings.softness): the footprint blurred by
 *                core/stamp/soften.js softenBody -- the STL's own edge softness (rec.softness), shared.
 *   cover        art + bricks (an editor layer's `cover`; P.brickSettings.cover), true = COVER (Fred 2026-12-27, "I want layers
 *                to follow terrain but not the other layer and features!"): where the layer is painted it sits on the terrain,
 *                every feature stamped before it stops showing there (core/engine/apply-stamp-layers.js). The Pixel / Mesh
 *                records say it with their blend 'cover' (core/height/layer.js, core/stl/layer.js). Absent / false = Add, as
 *                before; a NEW layer of every type is made on Cover (main/app-init.js MIGRATIONS '*-new-cover').
 *   surfaceFlat     Vector / Lattice (an editor layer's) + Pixel (its record's), 0..1 each -- ORGANIC <-> FLAT and TEXTURE (Fred
 *   surfaceTexture  2026-12-27: "a per layer setting that makes a vector or pixel layer from organic follow to flat a slider, and
 *                make flat actually flat, and add a follow texture toggle, by default it follows the shape only"; then "organic
 *                should be texture and shape or shape only", "ok texture slider is cool too"). What the layer sits on, over
 *                the points it paints (core/engine/apply-stamp-layers.js surfaceBase):
 *                  surfaceTexture  how much of the terrain's TEXTURE it follows on top of the terrain's SHAPE: 0 = the shape
 *                                  only (the same terrain without the filter's fine grain -- Texture Strength 0 -- and without
 *                                  Anatomy / Plant, core/noise/texture-over.js shapeOnlyOff, fitted with the textured
 *                                  terrain's range, so only the texture's relief goes), 1 = shape + texture (today's Organic)
 *                  surfaceFlat     then blended toward ONE level plane at the weighted MEAN of that surface over the layer's
 *                                  footprint: 0 = Organic (follows it), 1 = exactly flat, between = the blend. The layer's own
 *                                  height and its Z offset are added on top as before -- so at 1 its top is a flat emboss at
 *                                  (mean of the surface under it) + its height + its Z offset (the Z offset raises / lowers it).
 *                Both are stored together (surfaceFollowWrite), or neither: a layer saved before has neither and keeps its
 *                look exactly (its `suppression`, "Ground under it" / Organic | Flat, smooths as before). A layer that has
 *                them is never smoothed by its suppression (the sliders own the ground under it). A NEW Vector / Lattice /
 *                Pixel layer is made with SURFACE_FOLLOW_NEW (main/app-init.js MIGRATIONS 'layer-surface-follow-new').
 * The strength (core/stamp/strength.js) scales a layer's height and its suppression; never its zOffset.
 */
import { strengthOf } from './strength.js';

/** The smoothing radius (grid cells) a record's "Ground under it" smooths over: a Draw layer's default Smoothing radius
 *  (editor/layers.js TOOLING_DEFAULTS.smoothing; tests/layer-card-rows.test.js keeps the two equal). */
export const GROUND_SMOOTHING_CELLS = 15;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
/** The pass fields for a stored own Z offset: `{}` when absent / 0 (the pass exactly as before), else { zOffset }. */
export const zOffsetOf = (stored) => (finite(stored) && stored !== 0 ? { zOffset: stored } : {});
/** A record pass's suppression fields: `{ suppression: 0, smoothing: 0 }` when absent (today's record pass), else the stored
 *  amount over GROUND_SMOOTHING_CELLS. */
export const recordGroundOf = (stored) => (finite(stored) && stored > 0 ? { suppression: stored, smoothing: GROUND_SMOOTHING_CELLS } : { suppression: 0, smoothing: 0 });

/** The pass field for a stored Cover: `{}` when absent / not true (the pass exactly as before), else { cover: true }. */
export const coverOf = (stored) => (stored === true ? { cover: true } : {});

/** The brick passes' own fields, read off P.brickSettings by main/stamp-mask-manager.js with the brick depth (the heights
 *  stage never reads P.brickSettings: rebuild.js HEIGHTS_INERT_KEYS) and kept on the layer as `_brickPassFields`. Only the
 *  stored ones: an untouched board's bricks carry `{}`. */
export const brickPassFieldsOf = (bs) => (bs ? { ...strengthOf(bs.strength), ...zOffsetOf(bs.zOffset), ...coverOf(bs.cover) } : {});

/** ORGANIC <-> FLAT: what a NEW Vector / Lattice / Pixel layer is made with (editor/layers.js addLayer, core/height/layer.js
 *  HEIGHT_NEW_FIELDS) -- Organic, on the terrain's shape only (Texture 0 %). */
export const SURFACE_FOLLOW_NEW = Object.freeze({ surfaceFlat: 0, surfaceTexture: 0 });
const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** The layer has its Organic <-> Flat fields (set together; absent on every layer saved before them). */
export const surfaceFollowStored = (rec) => !!rec && (finite(rec.surfaceFlat) || finite(rec.surfaceTexture));
/** The pass fields: `{}` for a layer without them (the pass exactly as before), else { surfaceFlat, surfaceTexture } (0..1). */
export const surfaceFollowOf = (rec) => (surfaceFollowStored(rec)
  ? { surfaceFlat: clamp01(finite(rec.surfaceFlat) ? rec.surfaceFlat : 0), surfaceTexture: clamp01(finite(rec.surfaceTexture) ? rec.surfaceTexture : 1) } : {});
/** What the two sliders show for a layer -- { flatPct, texturePct } (0..100). A layer without the fields (saved before them)
 *  reads as its nearest setting, never written: Organic (0 %), and the texture its suppression left -- 100 % minus its "Smooth
 *  the terrain" (Organic 0 -> 100 %, the old Flat 1 -> 0 %, the old default 0.15 -> 85 %). */
export function surfaceFollowView(rec) {
  if (surfaceFollowStored(rec)) { const f = surfaceFollowOf(rec); return { flatPct: Math.round(f.surfaceFlat * 100), texturePct: Math.round(f.surfaceTexture * 100) }; }
  const s = rec && finite(rec.suppression) ? clamp01(rec.suppression) : 0;
  return { flatPct: 0, texturePct: Math.round((1 - s) * 100) };
}
/** The fields one slider's change writes: BOTH, always (the layer's view + the change) -- so a saved layer touched once is
 *  exactly what its sliders show. `change` = { flatPct } | { texturePct }. */
export function surfaceFollowWrite(rec, change) {
  const v = { ...surfaceFollowView(rec), ...change };
  const pct = (x) => { const n = Number(x); return clamp01((Number.isFinite(n) ? n : 0) / 100); };
  return { surfaceFlat: pct(v.flatPct), surfaceTexture: pct(v.texturePct) };
}
/** The Texture slider does nothing at 100 % Flat (the plane has no texture): greyed there, by the controls' one `requires`
 *  rule form (main/brick-control-requires.js requirementMet) on the Organic <-> Flat control's value. */
export const TEXTURE_NEEDS_FOLLOW = Object.freeze({ satisfied: Object.freeze({ lt: 100 }) });
export const TEXTURE_INERT_WHY = 'At 100 % Flat the layer sits on a plane: there is no texture under it to follow. Lower Organic ↔ Flat first.';
