/**
 * editor-brick-tool.js — F35 item 1: the adapter between the PORTABLE
 * core/bricks/ engine (pure geometry, zero DOM) and this editor's own
 * layers/drawing surface. Per WORK-LOG.md's own adapter table (H23 item 72,
 * P1a): a path/freehand stroke -> bricksAlongPath (Brush), a filled shape
 * -> bricksFillShape (Wall), a closed contour -> bricksContourBands (Frame).
 *
 * COORDINATES (verified live, not assumed -- a headless-Chrome probe drew a
 * known 1x1 rect at (0,0) via `editor._sketchLayer.rect(1,1).move(0,0)` and
 * confirmed by screenshot it lands exactly in the board's own top-left
 * corner): the editor's native drawing-surface units ARE board inches
 * directly (`editor._mW`/`_mH` === P.widthIn/heightIn, origin top-left, Y
 * down, no DPI scale at this layer -- DPI only enters at export/rasterize
 * time, e.g. getLayerSvg's own dpi param). So every point core/bricks/
 * returns (already in "board inches") is drawn with ZERO transform.
 *
 * LAYER TAGGING (the declared convention every generator here already
 * follows, e.g. editor-lattice.js's emitSegment/emitNode): `data-layer`
 * (membership, read by every layer op) + BRICK_ATTR (which TOOL produced
 * this piece) + BRICK_GEN_ATTR (an ownership marker, mirroring Shape
 * Lattice's own `data-lattice-gen`, so a future "regenerate" can clear only
 * this adapter's own output, never hand-drawn content on the same layer).
 *
 * HEIGHT INTO THE TERRAIN (Fred's own brief: "like the other sources"): the
 * Bricks layer is tagged with the SAME tooling fields (`depth`, `profile`,
 * `edgeFilletRadius`) every other carved layer already has (layers.js's own
 * TOOLING_DEFAULTS), but F35 item 5 routes it through its OWN rasterizer
 * (editor-brick-height-mask.js, wired in by main/stamp-mask-manager.js's own
 * isBricksLayer branch) instead of the generic SVG-polygon one every other
 * carved layer uses -- a flat per-layer depth has no way to express a
 * brick's own real top-face shape. That rasterizer calls core/bricks/'s own
 * sampleHeight/buildSpatialIndex per terrain grid point (shoulder, crown,
 * seeded corner chips, and -- via editor-brick-surface.js's sampleDetailAt --
 * a de-lit sample-photo detail layer), reading the SAME drawn polygons back
 * off the DOM via the `data-brick-*` attributes drawBrick stashes below.
 * `profile`/`edgeFilletRadius` stay set (harmless, and still what a non-brick
 * reader of this layer's tooling would see) even though the brick rasterizer
 * itself doesn't consult them. `grout.profile:'recessed'` recesses the joints
 * by `grout.depthIn` IN THE SAME brick mask (editor-brick-height-mask.js, F35
 * item 18 turn 181 -- no second stamp layer needed); 'flush' leaves them at
 * the ground.
 *
 * F35 item 3: Wall/Frame stay exactly this item-1 fire-and-forget regime
 * (regenerated fresh from current settings on each button click; their own
 * "spine" is the live board/frame contour, not a drawn element -- there's
 * nothing there for Scissors/Stripe to tap). Brush is different: it is now
 * a genuine DECLARED ELEMENT (a persistent spine + a settings snapshot;
 * bricks are DERIVED and regenerated, never hand-edited) -- see the
 * BRICK_ELEMENT_ATTR/BRICK_SETTINGS_ATTR/reconstructChains/
 * regenerateOwnedBrickElements block below for the full mechanism.
 */
import { ensureActiveLayer, BRICKS_LAYER_NAME, isBricksLayer, bricksLayerOf, applyLayerStateTo, BRICK_RECORD_ATTR, BRICK_ELEMENT_ATTR, BRICK_OWNER_ATTR, brickElementNodes, brickKindLayer, LOCKED_ATTR, isUserLocked, isOnUserLockedLayer, toastLayersLeftAsIs, toastLayerLocked } from './layers.js';
import { commitEdit } from './editor-commit.js';
import { perfStage } from '../core/perf-stage.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';
import { ramerDouglasPeucker } from './editor-curves.js';
import { pieceEnds } from './editor-cut-tool.js';
import { STRIPE_ATTR } from './editor-stripe-tool.js';
import { bricksAlongPath, bricksContourBands, generateBricks, pointInPolygon, ENGINE_OPTIONS, bricksClearOf, frameCornerEffect, frameHasFan, FAN_CENTRES, FAN_CENTRE_DEFAULT, fanGroups, applyGroutCuts, LAID_BY_COURSES, plannedBandRows, openStackDepth, strokeArcPrimitives, smoothStrokePath, strokeFleckAreaOf, encodeTopAxis, seedReads } from '../core/bricks/index.js';
import { layArch, ARCH_SPECS, archReliefLevels, SURROUND_MODES, contourJoints } from '../core/bricks/arch-surround.js';
import { motifReliefs, accentLiftToday } from '../core/bricks/band-motif.js'; // frame-accent-lift
import { quoinParamsOf, bandsWithQuoin, quoinRisks, QUOIN_TYPES, QUOIN_SLOTS, slotQuoinOf, laidQuoinStoneIn } from '../core/bricks/quoin-types.js'; // the quoin system (Fred 2026-12-28)
import { CURVE_END_STONE_RULE } from '../core/bricks/stone-slabs.js'; // curve-end-wider (Fred 2026-12-31)
import { ORNAMENT_MOTIFS, ORNAMENT_PROFILES, ORNAMENT_RELIEFS, ornamentFrame, ornamentProfileOf, ornamentSizeOf, ornamentSizeNote } from '../core/bricks/ornaments.js'; // ornamental tiles (Fred 2026-12-28)
import { quoinTopHeight } from '../core/bricks/height-profile.js';
import FRAME_DEFS from '../data/frame-defs.js';
import BRICK_ICONS from '../data/brick-icons.js';
import { frameContourSilhouette } from './contour-from-frame.js';
import { brickSetById, BRICK_PATTERNS, BRUSH_PRESETS, FRAME_PRESETS, BAND_MOTIFS, BRICK_SETS, scaledSet, ELEMENT_PATTERN, patternDefaultsOf, BRICK_PATTERN_DEFAULTS, uniformSet, reliefRuleOf, shapedSet, setShapesOf, frameTakesUnevenLengths, brickTypesFor as brickTypesAtSize, laysWallBond, presetScaleOf, bandsAtPresetScale, PRESET_SCALE_DEFAULT } from '../core/bricks/library.js';
import { rectToPrimitives } from '../core/inset-window.js';
import { SURROUND_CORNERS } from '../core/bricks/inset-surround.js';
import { NEUTRAL_BRICK_GREY } from '../core/bricks/height-grey.js';
import { applyBrickHeightGreys, heightGreyPaintFor } from './brick-height-grey.js';
import { cumulativeLengths, pointAtArcLength, inwardSignFor } from '../core/bricks/geometry.js';
import { radialSignAt } from '../core/bricks/arc-voussoir.js';
import { accentedBrickIndices, accentedRunIndices, accentLayInput, ACCENT_MARK_ATTR } from './brick-accents.js';
import { groutShapeOf, groutIdOf, pointOnGrout, primitivesOutline } from '../core/bricks/grout-shape.js';
import { wallRegionOf } from '../core/bricks/engine.js';
import { polygonIntersection, clipToHalfPlane, signedArea } from '../core/bricks/geometry.js';
import { strokeCrossings, splitAtCrossings, throughRegion } from '../core/bricks/crossings.js';
import { brickRoleOf, BRICK_ROLE_ATTR } from '../core/bricks/colour-roles.js'; // colour roles (paint only)
import { ornamentRoleOf, ornamentPickOf, ORNAMENT_FAMILIES, ORNAMENT_ROLES, ORNAMENT_NONE } from '../core/bricks/ornament-families.js'; // ornament-families (Fred 2026-12-31)
import { splitRemoved } from '../core/bricks/height-records.js'; // the Remove tool's records (Fred 2026-12-28)

export const BRICK_ATTR = 'data-brick'; // 'brush' | 'wall' | 'frame' | 'brush-spine'
export const BRICK_GEN_ATTR = 'data-brick-gen'; // '1' on every adapter-drawn piece
// Audit K7: the Bricks layer's identity now lives in layers.js (the layer-row summary needs it, and
// layers.js cannot import this file -- this file imports layers.js). Re-exported for every importer.
export { BRICKS_LAYER_NAME, isBricksLayer, bricksLayerOf, BRICK_ELEMENT_ATTR, BRICK_OWNER_ATTR, brickElementNodes };

// F35 item 3 (advisor: "brick elements as declared spine + settings... the
// prerequisite for Scissors/Stripe"): a Brush stroke is no longer baked
// once and forgotten -- its SPINE survives as real, plain `<line>` segments
// (BRICK_ELEMENT_ATTR groups every segment of one stroke; BRICK_SETTINGS_ATTR
// is that stroke's own settings SNAPSHOT, JSON-encoded via svg.js's real
// attr() -> setAttribute(), which escapes correctly on its own -- no hand-
// rolled XML escaping needed here, unlike layers-attr.js's own codec, which
// exists for a DIFFERENT, raw-string-templated save path). A plain `<line>`
// is ALREADY `isCuttable` (editor-cut-tool.js) with ZERO changes to that
// file -- Scissors/Stripe reuse the EXISTING, unmodified cut/stripe modes
// verbatim; this module's own job is purely: keep the spine real, and
// regenerate bricks from (spine, settings) whenever either changes.
// BRICK_ELEMENT_ATTR / BRICK_OWNER_ATTR: declared in layers.js (item 22 slice 3: the context menu reads them too)
export const BRICK_SETTINGS_ATTR = 'data-brick-settings';
const SPINE_KIND = 'brush-spine';

/** F35 item 22 slice 3: bricks go on the ACTIVE layer, like art -- each element on its own layer, so a wall or a
 *  stroke can be hidden / shown / carved with its layer. An element stays where it is: a re-lay draws it on its
 *  RECORD's layer (Wall / Frame), a Brush stroke on its spine's; only a NEW element takes the active layer. (Was
 *  ensureBricksLayer: one shared "Bricks" layer for everything, created on first use.) */
const layerById = (editor, id) => (editor._layers || []).find((l) => String(l.id) === String(id)) || null;
function activeLayerOf(editor) {
  return layerById(editor, ensureActiveLayer(editor));
}
/** The layer a Wall / Frame element IS on (its record's), or null when it has none yet -- read only, never creates. */
export function layerOfElement(editor, kind) {
  const rec = brickRecordNode(editor, kind);
  return (rec && layerById(editor, rec.getAttribute('data-layer'))) || null;
}
/** The layer a Wall / Frame element lays on: its record's, else (a new element) its KIND's own layer (item 64). */
export function elementLayer(editor, kind) {
  const rec = brickRecordNode(editor, kind);
  return (rec && layerById(editor, rec.getAttribute('data-layer'))) || brickKindLayer(editor, kind) || activeLayerOf(editor);
}
/** Does this layer hold laid brick pieces (its height mask is the brick mask)? Read off the drawing, per layer. */
export function layerHasBrickPieces(editor, layerId) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  return !!(node && node.querySelector && node.querySelector(`[data-layer="${layerId}"][${BRICK_GEN_ATTR}="1"]`));
}
/** The layers holding laid bricks, in roster order. */
export function brickPieceLayers(editor) {
  return ((editor && editor._layers) || []).filter((l) => layerHasBrickPieces(editor, l.id));
}
/** The bricks' height scale + direction: the SIGNED Height -- above 0 raised, below 0 carved (bricks-ui-cleanup item 14,
 *  2027-01-01, the owner's pick: the "Bricks are: Raised | Carved" toggle went, the sign of brickSettings.reliefIn is the one
 *  source of truth). A saved board's retired toggle (invert: true, with its positive Height) reads as the negative of its
 *  Height -- a fold on read, nothing rewritten on load; the Height row drops the old key when the user moves it. Not the
 *  layer's art depth (slice 3): a layer holding art AND bricks carves its art at its own depth and its bricks at this. */
export function brickDepth(settings) {
  const r = Number(settings && settings.reliefIn) || 0;
  return settings && settings.invert === true && r > 0 ? -r : r;
}
/** The Height's size (inches, >= 0) -- what the relief rules, the Accent lift and the drawn pieces scale by, whatever its
 *  sign (a carved board lays the same bricks as a raised one; only the pass's direction differs). */
export const brickHeightIn = (settings) => Math.abs(brickDepth(settings));

/** Writes this brick-tool run's OWN tooling (depth from reliefIn, grout-
 *  driven profile knobs) onto the Bricks layer -- "editor wins" resolution
 *  (main/stamp-mask-manager.js) means these values are what the terrain
 *  actually carves at, not just UI decoration. Direct field writes +
 *  commitEdit, the same shape setLayerCarve/setLayerShowColor already use
 *  for a layer's own tooling (there's no dedicated setLayerDepth -- those
 *  fields are read as plain object properties throughout this codebase). */
function applyBrickLayerTooling(layer, settings) {
  // item 22 slice 3: only the LEGACY brick layer (a board from before slice 3) keeps its tooling in step with the
  // bricks -- an art layer that holds bricks keeps its own (the bricks' height is brickDepth, not the layer's)
  if (!isBricksLayer(layer)) return;
  // Carved = a negative Height (brickDepth: the sign of reliefIn; a saved board's retired Raised / Carved folded in):
  // the generic stamp compositor (core/engine/apply-stamp-layers.js) already
  // treats a NEGATIVE layer depth as "carve down from the base" (its own
  // layerSign/filletAmplitude math is explicitly signed, not clamped) -- so
  // Carved is just this one sign flip, no separate code path needed.
  layer.depth = brickDepth(settings);
  layer.profile = 'flat';
  layer.edgeFilletRadius = 0;
  // Audit C7: `carve` is NOT forced back on here. A new Bricks layer carves by default
  // (layers.js TOOLING_DEFAULTS); after that it is the user's own Layers-row toggle, which a
  // Generate must not silently undo.
}

/** Draws one `{id, polygon:{x,y}[], sampleId, flip, heightOffset}` brick as a
 *  filled polygon on `layer`, tagged per this file's own header convention.
 *  No stroke (a stroke would draw a visible line INSIDE the joint gaps
 *  between flush-fitting bricks, which core/bricks/ already sizes correctly
 *  via its own grout.widthIn -- adding our own outline would just redraw
 *  over that).
 *
 *  Fred 2026-10-08 ("Yes, grey only"): a brick is drawn NEUTRAL grey; its height greys (brick-height-grey.js, from
 *  the carve's own mask) replace that once the layer's mask lands -- no photo texture, no set colour on the canvas.
 *  The extra `data-brick-*` attributes are this brick's own height-relevant
 *  state, read back by editor-brick-height-mask.js's own rasterizer -- the
 *  DOM is that rasterizer's sole source of truth (see its header), so every
 *  field `sampleHeight`/`brickTopHeight` need must be stashed here, at the
 *  one place that already has the real brick object in hand. */
/** The ONE way a brick-tool element joins the Bricks layer: tagged with it AND given its current
 *  hidden / inactive / no-colour state (layers.js applyLayerStateTo). Before, bricks re-laid onto a
 *  hidden Bricks layer showed on the canvas while the layer still said hidden. Every brick-tool draw
 *  (bricks, brush spines, the slow-drag outline preview) goes through here. */
function onBricksLayer(editor, layer, el) {
  el.attr('data-layer', layer.id);
  applyLayerStateTo(editor, el);
  return el;
}

function drawBrick(editor, layer, brick, kind, setId, seed, reliefIn) {
  const pts = brick.polygon.map((p) => `${p.x},${p.y}`).join(' ');
  const el = onBricksLayer(editor, layer, editor._sketchLayer.polygon(pts))
    .fill(NEUTRAL_BRICK_GREY)
    .stroke('none')
    .attr(BRICK_ATTR, kind)
    .attr(BRICK_GEN_ATTR, '1')
    .attr('data-brick-set', setId)
    .attr('data-brick-seed', seed)
    .attr('data-brick-relief', reliefIn)
    .attr('data-brick-sample', brick.sampleId || '')
    .attr('data-brick-flip', brick.flip ? '1' : '0')
    .attr('data-brick-id', String(brick.id))
    .attr('data-brick-height-offset', brick.heightOffset || 0)
    .attr(BRICK_ROLE_ATTR, brickRoleOf(brick, kind)); // colour roles (core/bricks/colour-roles.js): editor-only, paint only
  if (typeof brick.accentMarked === 'boolean') el.attr(ACCENT_MARK_ATTR, brick.accentMarked ? '1' : '0'); // item 31b: the engine's cut mark
  // 2026-10-11: a motif's raised look (band-motif.js): a flat-topped plateau, joined to its raised neighbours (the height mask)
  if (brick.topFlat) el.attr(BRICK_TOP_FLAT_ATTR, '1');
  if (brick.joinRaised) el.attr(BRICK_JOIN_RAISED_ATTR, '1');
  // brick-turned-units: a piece's TOP PROFILE (core/bricks/library.js TOP_PROFILES) + its axis (the height mask)
  if (brick.top && brick.top.profile && brick.top.axis) el.attr(BRICK_TOP_PROFILE_ATTR, brick.top.profile).attr(BRICK_TOP_AXIS_ATTR, encodeTopAxis(brick.top.axis));
  if (brick.top && Number.isFinite(brick.top.angleDeg)) el.attr(BRICK_TOP_ANGLE_ATTR, brick.top.angleDeg); // a turned top's ridge angle
  // the quoin system (Fred 2026-12-28): a quoin piece's declared look (core/bricks/quoin-types.js) -- the height mask's face / edge
  if (brick.quoinLook) el.attr(BRICK_QUOIN_LOOK_ATTR, JSON.stringify(brick.quoinLook));
  // ornamental tiles (Fred 2026-12-28, core/bricks/ornaments.js): a band piece's ornament { id, up, profile?, relief? }
  if (brick.ornament) el.attr(BRICK_ORNAMENT_ATTR, JSON.stringify(brick.ornament));
  return el;
}
/** 2026-10-11 (a motif's raisedTop 'flat' / joinRaised): the attributes the height mask reads (editor-brick-height-mask.js) */
export const BRICK_TOP_FLAT_ATTR = 'data-brick-top-flat';
export const BRICK_JOIN_RAISED_ATTR = 'data-brick-join-raised';
/** brick-turned-units: a piece's top profile id and its axis (core/bricks/height-profile.js encodeTopAxis) */
export const BRICK_TOP_PROFILE_ATTR = 'data-brick-top';
export const BRICK_TOP_AXIS_ATTR = 'data-brick-top-axis';
export const BRICK_TOP_ANGLE_ATTR = 'data-brick-top-angle';
/** The quoin system: a quoin piece's look ({ edge, edgeIn, face, motif }, JSON) for the height mask (height-profile.js quoinTopHeight). */
export const BRICK_QUOIN_LOOK_ATTR = 'data-brick-quoin-look';
/** Ornamental tiles: a band piece's ornament ({ id, up, profile?, relief? }, JSON) for the height mask (height-profile.js). */
export const BRICK_ORNAMENT_ATTR = 'data-brick-ornament';
/** ornament-families: a frame / arch piece's stone-family role (core/bricks/ornament-families.js ornamentRoleOf) -- editor-only
 *  (layers.js BRICK_EDITOR_ONLY_ATTRS): the sidebar's Ornaments lines read which families the laid frame has. */
export const ORNAMENT_ROLE_ATTR = 'data-brick-ornament-role';
/** Per-element run accents: a band / stroke brick's place on its run's grid (the engine's band/row/piece). */
function stampRunPlace(el, brick, fallbackPiece) {
  if (Number.isInteger(brick.bandIndex)) el.attr('data-brick-band', brick.bandIndex);
  el.attr('data-brick-row', Number.isInteger(brick.rowIndex) ? brick.rowIndex : 0);
  el.attr('data-brick-piece', Number.isInteger(brick.pieceIndex) ? brick.pieceIndex : fallbackPiece);
  return el;
}

/** Audit v2 N1 (a reload / project load restores the polygons, not their paint): every brick back to NEUTRAL grey, then
 *  each layer's height greys from its mask when it already has one (brick-height-grey.js). editor-io.js open() calls
 *  this on every load. Returns how many bricks were repainted. */
export function repaintBricks(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return 0;
  const nodes = node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][data-brick-set]`);
  nodes.forEach((el) => el.setAttribute('fill', NEUTRAL_BRICK_GREY));
  applyBrickHeightGreys(editor);
  return nodes.length;
}

/** 2026-10-11: which part of the frame's arch a piece is (core/bricks/arch-surround.js: keystone, springer, ring, hood,
 *  jamb, sill, sillBlock) -- absent on every other piece. */
export const ARCH_PART_ATTR = 'data-brick-arch';
function drawBricks(editor, layer, bricks, kind, setId, seed, reliefIn, ownerId = null, roleOf = null) {
  for (const [i, b] of bricks.entries()) {
    // a piece may carry its own set (the arch's stone keystone / springers / sill blocks); every other piece the element's
    const el = drawBrick(editor, layer, b, kind, b.setId ?? setId, seed, reliefIn);
    if (b.part) el.attr(ARCH_PART_ATTR, b.part);
    const role = roleOf ? roleOf(b) : null; // ornament-families: its stone-family role (the frame's and the arch's pieces)
    if (role) el.attr(ORNAMENT_ROLE_ATTR, role);
    if (kind === 'frame') stampRunPlace(el, b, i); // per-band accents read it
    if (ownerId) el.attr(BRICK_OWNER_ATTR, ownerId); // item 22: which element (record) laid it
  }
}

/** F35 item 55: the GROUT as a real shape -- one node per Wall / Frame element (a wall area is its own element): the
 *  element's region minus its painted brick faces (core/bricks/grout-shape.js groutShapeOf, even-odd), drawn ABOVE its
 *  bricks so a coloured grout also covers each face's inset rim. PAINT only: it has no data-brick-set (the height mask
 *  skips it), Send's Bricks sketch skips its kind (layers.js BRICK_SEND_SKIP), and it is LOCKED (layers.js LOCKED_ATTR:
 *  no art tool picks, moves, restyles or deletes it). Its region is kept on the node, so a paint change (colour)
 *  repaints it without a re-lay (repaintGrout). A Brush stroke's region is its ribbon (the engine's ribbonOutline, one
 *  per chain), its node redrawn with the stroke (regenerateOwnedBrickElements). */
export const GROUT_KIND = 'grout';
export const GROUT_OF_ATTR = 'data-brick-grout-of'; // the element KIND it belongs to: wall | frame
export const GROUT_REGION_ATTR = 'data-grout-region'; // its region [{ outer, holes }], JSON, board inches
// Fred 2026-12-28 (the Remove tool): the polygons of the element's bricks its removal records took out on its last lay, JSON
// [[{ x, y }...]...], board inches. Absent with none (every board before: the node byte for byte as it was). The joint keeps
// its hole there, as a Delete left it (the spot shows the ground, as it carves), and the Remove tool finds the spot by it.
export const GROUT_REMOVED_ATTR = 'data-grout-removed';
// ...and, in the same order, the record points that took each one out, JSON [[{ x, y }...]...]: a point in a joint snapped to
// its nearest brick (core/bricks/height-records.js matchRemovalPoint) -- the stale check and a tap-back read them.
export const GROUT_REMOVED_BY_ATTR = 'data-grout-removed-by';
export const GROUT_ELEMENT_KINDS = Object.freeze(['wall', 'frame', 'brush']);
/** The paint a NEW board starts with, and what a saved board without the keys reads: no colour. */
export const GROUT_PAINT_DEFAULT = Object.freeze({ color: null });
/** The board's ONE grout paint (general-size, Fred 2027-01-01: BOARD_LOOKS.groutPaint), every element's: a saved board's
 *  per-element paint folded in (BOARD_LOOK_FOLD: groutPaintByElement, never written again) field by field
 *  over the board-wide `groutPaint`, over GROUT_PAINT_DEFAULT. */
export function groutPaintOf(settings) {
  const base = (settings && settings.groutPaint) || {};
  const own = _foldedLegacy(settings, 'groutPaintByElement', (v) => typeof v === 'object') || {};
  const pick = (k) => (k in own ? own[k] : k in base ? base[k] : GROUT_PAINT_DEFAULT[k]);
  const color = pick('color');
  return { color: typeof color === 'string' && color ? color : null };
}
const _isGrout = (n) => n.getAttribute(BRICK_ATTR) === GROUT_KIND;
/** An element's laid brick polygons (its faces before the inset). */
const _ownedBy = (n, elementId) => { const o = n.getAttribute(BRICK_OWNER_ATTR); return o === elementId || (!!o && o.startsWith(`${elementId}:`)); }; // a stroke's bricks: `<id>:<chain>`
function _ownedBrickPolys(editor, elementId) {
  const node = editor._sketchLayer.node;
  return [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_OWNER_ATTR}="${elementId}"], [${BRICK_GEN_ATTR}="1"][${BRICK_OWNER_ATTR}^="${elementId}:"]`)]
    .filter((n) => !_isGrout(n)).map(_nodePolygon).filter((p) => p.length >= 3);
}
/** Other elements' bricks that may lie in this element's region (never painted over): every Brush brick, and for a
 *  wall area the other areas' bricks (a whole brick laid by centroid can cross into its neighbour's region). A stroke's
 *  REMOVED bricks too (the Remove tool): their spot stays bare ground under every joint. */
function _groutCutouts(editor, kind, elementId) {
  const node = editor._sketchLayer.node;
  const sel = [`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="brush"]`];
  if (kind === 'wall') sel.push(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="wall"]`);
  const removedStrokes = [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="brush"][${GROUT_REMOVED_ATTR}]`)]
    .filter((g) => g.getAttribute(BRICK_OWNER_ATTR) !== elementId).flatMap(_removedOfNode);
  return [...node.querySelectorAll(sel.join(', '))]
    .filter((n) => !_ownedBy(n, elementId)).map(_nodePolygon).filter((p) => p.length >= 3).concat(removedStrokes);
}
/** A grout node's removed polygons (GROUT_REMOVED_ATTR), [] with none. */
function _removedOfNode(n) {
  const raw = n && n.getAttribute(GROUT_REMOVED_ATTR);
  if (!raw) return [];
  try { return JSON.parse(raw).filter((p) => Array.isArray(p) && p.length >= 3); } catch { return []; }
}
/** A grout node's record points per removed polygon (GROUT_REMOVED_BY_ATTR, same order), [] with none. */
function _removedByOfNode(n) {
  const raw = n && n.getAttribute(GROUT_REMOVED_BY_ATTR);
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** (Re)computes one grout node's shape + paint from its region, its element's bricks and `settings`. */
function _paintGroutNode(editor, n, settings) {
  const kind = n.getAttribute(GROUT_OF_ATTR), id = n.getAttribute(BRICK_OWNER_ATTR);
  let region = [];
  try { region = JSON.parse(n.getAttribute(GROUT_REGION_ATTR) || '[]'); } catch { region = []; }
  const paint = groutPaintOf(settings);
  // + the bricks its removal records took out (the Remove tool): their faces stay holes in the joint, as a Delete left them
  const shape = groutShapeOf({ id, region, faces: [..._ownedBrickPolys(editor, id), ..._removedOfNode(n)], cutouts: _groutCutouts(editor, kind, id) });
  n.setAttribute('d', shape ? shape.d : '');
  n.setAttribute('id', groutIdOf(id));
  // no colour of its own: the joint shows its depth (the layer's height greys, brick-height-grey.js) once known
  n.setAttribute('fill', paint.color || heightGreyPaintFor(editor, n.getAttribute('data-layer')) || 'none');
  n.setAttribute('fill-rule', 'evenodd');
  return shape;
}
const _roundRegion = (region) => region.map((r) => ({
  outer: r.outer.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) })),
  holes: (r.holes || []).map((h) => h.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) }))),
  ...(r.part ? { part: r.part } : {}), // 2026-10-11: which part of the element an entry is ('arch': its own outline sketch)
}));
/** Draws (or re-draws) the grout of element `elementId` (kind wall | frame) over `region`, on `layer`. `removed`: the
 *  polygons of the element's bricks its removal records took out on this lay (GROUT_REMOVED_ATTR; none = no attribute). */
export function drawElementGrout(editor, layer, kind, elementId, region, settings, removed = null, removedBy = null) {
  const node = editor._sketchLayer.node;
  node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${BRICK_OWNER_ATTR}="${elementId}"]`).forEach((n) => n.remove());
  const reg = (region || []).filter((r) => r && r.outer && r.outer.length >= 3);
  if (!reg.length) return null;
  const el = onBricksLayer(editor, layer, editor._sketchLayer.path('M0,0'))
    .stroke('none')
    .attr(BRICK_ATTR, GROUT_KIND)
    .attr(BRICK_GEN_ATTR, '1')
    .attr(GROUT_OF_ATTR, kind)
    .attr(BRICK_OWNER_ATTR, elementId)
    .attr(LOCKED_ATTR, '1')
    .attr('pointer-events', 'none')
    .attr(GROUT_REGION_ATTR, JSON.stringify(_roundRegion(reg)));
  const r4 = (p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) });
  if (removed && removed.length) el.attr(GROUT_REMOVED_ATTR, JSON.stringify(removed.map((poly) => poly.map(r4))));
  if (removed && removed.length && removedBy && removedBy.length) el.attr(GROUT_REMOVED_BY_ATTR, JSON.stringify(removedBy.map((pts) => (pts || []).map(r4))));
  _paintGroutNode(editor, el.node, settings);
  return el;
}
/** Every grout node repainted from `settings` (a colour / edge change: paint only, nothing re-lays). Returns how many. */
export function repaintGrout(editor, settings) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return 0;
  const nodes = [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"]`)];
  for (const n of nodes) _paintGroutNode(editor, n, settings);
  return nodes.length;
}
/** The Wall / Frame elements that have bricks but no grout node yet (a board laid before item 55): its region comes
 *  from the engine, so the panel re-lays them (same settings + seed = the same bricks) instead of only repainting. */
export function elementsWithoutGrout(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  const sel = GROUT_ELEMENT_KINDS.map((k) => `[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="${k}"][${BRICK_OWNER_ATTR}]`).join(', ');
  const owners = new Set([...node.querySelectorAll(sel)].map((n) => n.getAttribute(BRICK_OWNER_ATTR).split(':')[0])); // a stroke's chains = its id
  for (const g of node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"]`)) owners.delete(g.getAttribute(BRICK_OWNER_ATTR));
  return [...owners];
}
/** The grout nodes on the board, as { node, id (its element), kind } -- the SVG download reads these. */
export function groutNodes(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  return [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"]`)].map((n) => ({
    node: n, id: n.getAttribute(BRICK_OWNER_ATTR), kind: n.getAttribute(GROUT_OF_ATTR),
  }));
}
/** The grout region of each laid element, from one lay: the wall's fill outline (a painted area: its region cut to that
 *  outline), the frame's band ring (the contour the bands follow, its inner path the hole). */
function _wallAreaRegion(area, settings, interior) {
  const set = resolvedSetFor(elementSettings(settings, 'wall'));
  const polys = wallRegionOf({ strokes: area.strokes, minus: area.minus || [] }, set) || [];
  return polys.map((p) => {
    const outer = interior && interior.length >= 3 ? polygonIntersection(p.outer, interior) : p.outer;
    return { outer, holes: p.holes || [] };
  }).filter((r) => r.outer && r.outer.length >= 3);
}

/** F35 item 22 slice 1: each Wall / Frame ELEMENT has a RECORD -- one invisible node on the brick layer
 *  (`display="none"`: never drawn, hit-tested or exported -- getLayerSvg and the download drop it; no
 *  [data-brick] query sees it) carrying the element's id (BRICK_ELEMENT_ATTR) and the settings it was laid with
 *  (BRICK_SETTINGS_ATTR, the same snapshot a Brush stroke's spine carries). Every brick it lays carries
 *  BRICK_OWNER_ATTR = that id. Brush strokes already are records (their spines). Slice 2's painted areas add
 *  'wall-area' records; until then there is one 'wall-full' and one 'frame'. */
export const BRICK_RECORD_KINDS = Object.freeze({ wall: 'wall-full', frame: 'frame' });
/** F35 item 22 slice 2: a PAINTED wall area -- its own record (on the layer that was active when it was painted):
 *  its strokes (BRICK_AREA_ATTR, [{ points, widthIn }], the engine's wallRegion input as is), its paint order
 *  (BRICK_AREA_SEQ_ATTR: newest wins where areas overlap) and its own settings snapshot. While any area exists the
 *  whole-board 'wall-full' record does not (the first area replaces it; clearing every area brings it back). */
export const WALL_AREA_RECORD = 'wall-area';
export const BRICK_AREA_ATTR = 'data-brick-area';
export const BRICK_AREA_SEQ_ATTR = 'data-brick-area-seq';
/** The settings each wall area keeps as its OWN (its layout); everything else (size, grout depth, relief, seed,
 *  suppression, accent, level) stays shared by every wall. 'a.b' = key b of group a. */
export const WALL_AREA_FIELDS = Object.freeze(['pattern', 'patternParams', 'wallRotationDeg', 'largeStones',
  'setIds.wall', 'wallStoneSetId']); // (its joint and Uneven lengths: the board's one, general-size 2027-01-01)
/** A WALL_AREA_FIELDS key an area snapshot taken before it existed lacks: the snapshot reads it as this (never the shared
 *  wall's) -- brick type everywhere: an older area's stone pattern keeps its own set. */
export const WALL_AREA_ABSENT = Object.freeze({ wallStoneSetId: null });
/** `settings` with an area snapshot's own WALL_AREA_FIELDS laid over it (a new object; groups copied). */
export function withWallFields(settings, snapshot) {
  if (!snapshot) return settings;
  const out = { ...settings };
  for (const path of WALL_AREA_FIELDS) {
    const [k, sub] = path.split('.');
    if (!sub) { if (k in snapshot) out[k] = snapshot[k]; else if (k in WALL_AREA_ABSENT && out[k] != null) out[k] = WALL_AREA_ABSENT[k]; continue; }
    if (snapshot[k] && sub in snapshot[k]) out[k] = { ...(out[k] || {}), [sub]: snapshot[k][sub] };
  }
  return out;
}
const _json = (raw, fallback) => { try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } };
/** The painted wall areas, oldest first: [{ node, id, seq, strokes, settings, layer }]. */
export function wallAreaRecords(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  return [...node.querySelectorAll(`[${BRICK_RECORD_ATTR}="${WALL_AREA_RECORD}"]`)].map((n) => ({
    node: n, id: n.getAttribute(BRICK_ELEMENT_ATTR), seq: Number(n.getAttribute(BRICK_AREA_SEQ_ATTR)) || 0,
    strokes: _json(n.getAttribute(BRICK_AREA_ATTR), []), settings: _json(n.getAttribute(BRICK_SETTINGS_ATTR), null),
    layer: layerById(editor, n.getAttribute('data-layer')),
  })).sort((a, b) => a.seq - b.seq);
}
/** Paint one stroke ({ points, widthIn }, board inches): onto the area `areaId` when it exists, else a NEW area
 *  (on the active layer, newest, with `settings` as its own) -- the first area replaces the whole-board wall's
 *  record. Returns the area's id. The caller lays + commits (one undo step per stroke). */
export function addWallAreaStroke(editor, stroke, settings, areaId = null) {
  const areas = wallAreaRecords(editor);
  const clean = { points: stroke.points.map((p) => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3) })), widthIn: stroke.widthIn };
  const own = areaId && areas.find((a) => a.id === areaId);
  if (own) { own.node.setAttribute(BRICK_AREA_ATTR, JSON.stringify([...own.strokes, clean])); return own.id; }
  const full = editor._sketchLayer.node.querySelector(`[${BRICK_RECORD_ATTR}="${BRICK_RECORD_KINDS.wall}"]`);
  if (full) full.remove();
  const id = newBrickElementId();
  const rec = onBricksLayer(editor, brickKindLayer(editor, 'wall') || activeLayerOf(editor), editor._sketchLayer.group()).attr('display', 'none').node; // item 64
  rec.setAttribute(BRICK_RECORD_ATTR, WALL_AREA_RECORD);
  rec.setAttribute(BRICK_ELEMENT_ATTR, id);
  rec.setAttribute(BRICK_AREA_SEQ_ATTR, String(Math.max(0, ...areas.map((a) => a.seq)) + 1));
  rec.setAttribute(BRICK_AREA_ATTR, JSON.stringify([clean]));
  rec.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify(elementSettings(settings, 'wall')));
  return id;
}
/** Remove every painted area (the wall fills the whole frame again on the next lay). Returns how many. */
export function clearWallAreas(editor) {
  const areas = wallAreaRecords(editor);
  for (const a of areas) a.node.remove();
  return areas.length;
}
/** Step 3: the key of the settings (+ frame + brush strokes) an element's bricks were laid with, on its record --
 *  per element, so a lay of one element never makes the other's key lie. Replaces the brick layer's one shared
 *  `brickLaidKey` (+ `brickLaidKinds`), which a board saved before item 22 still carries until its records are
 *  migrated (slice 1 step 5). */
export const BRICK_LAID_ATTR = 'data-brick-laid';
export { BRICK_RECORD_ATTR };
export function brickRecordNode(editor, kind) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  const recordKind = BRICK_RECORD_KINDS[kind];
  const found = recordKind && node && node.querySelector ? node.querySelector(`[${BRICK_RECORD_ATTR}="${recordKind}"]`) : null;
  if (found || kind !== 'wall') return found;
  // slice 2: painted areas ARE the wall -- the newest area stands for it (its presence, layer and laid key)
  const areas = wallAreaRecords(editor);
  return areas.length ? areas[areas.length - 1].node : null;
}
/** Step 5: the settings part of a laid key (everything before `#frame:`), as that element's snapshot -- or
 *  null when it does not parse. */
function _settingsOfLaidKey(laid, kind) {
  if (typeof laid !== 'string') return null;
  const at = laid.indexOf('#frame:');
  try { return elementSettings(JSON.parse(at < 0 ? laid : laid.slice(0, at)), kind); } catch { return null; }
}

/** F35 item 22 slice 1 step 5: a board saved BEFORE item 22 -- Wall/Frame bricks laid, no records -- gets its
 *  records ON LOAD (editor-io.js open(); one-time, idempotent: a kind that already has a record is untouched).
 *  Per kind with bricks on the brick layer (or in the layer's old `brickLaidKinds`, a wall squeezed to zero): a
 *  record whose key is the layer's old shared `brickLaidKey` (so nothing re-lays) and whose settings snapshot is
 *  that key's settings part; the kind's bricks get its owner. The layer's `brickLaidKey` / `brickLaidKinds` are
 *  then retired. Returns the kinds migrated. */
export function migrateBrickRecords(editor) {
  const layer = bricksLayerOf(editor);
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!layer || !node || !node.querySelectorAll || typeof editor._sketchLayer.group !== 'function') return [];
  const legacyKinds = Array.isArray(layer.brickLaidKinds) ? layer.brickLaidKinds : [];
  const migrated = [];
  for (const kind of BRICK_KINDS) {
    if (brickRecordNode(editor, kind)) continue;
    const bricks = node.querySelectorAll(`[data-layer="${layer.id}"][${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="${kind}"]`);
    if (!bricks.length && !legacyKinds.includes(kind)) continue;
    const id = ensureBrickRecord(editor, layer, kind);
    const rec = brickRecordNode(editor, kind);
    if (layer.brickLaidKey != null) {
      rec.setAttribute(BRICK_LAID_ATTR, layer.brickLaidKey);
      const snapshot = _settingsOfLaidKey(layer.brickLaidKey, kind);
      if (snapshot) rec.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify(snapshot));
    }
    bricks.forEach((n) => n.setAttribute(BRICK_OWNER_ATTR, id));
    migrated.push(kind);
  }
  if ('brickLaidKey' in layer || 'brickLaidKinds' in layer) { delete layer.brickLaidKey; delete layer.brickLaidKinds; }
  return migrated;
}

/** The element's record, created on first lay (its id is stable across re-lays). */
function ensureBrickRecord(editor, layer, kind) {
  const found = brickRecordNode(editor, kind);
  if (found) return found.getAttribute(BRICK_ELEMENT_ATTR);
  const id = newBrickElementId();
  onBricksLayer(editor, layer, editor._sketchLayer.group())
    .attr('display', 'none')
    .attr(BRICK_RECORD_ATTR, BRICK_RECORD_KINDS[kind])
    .attr(BRICK_ELEMENT_ATTR, id);
  return id;
}

/** Removes this adapter's own previously-generated pieces of `kind` from
 *  the Bricks layer (identified by BRICK_GEN_ATTR, never by a blanket
 *  "layer.id matches" sweep, which would also delete anything a user drew
 *  by hand on the same layer). Each tool action re-runs this first so
 *  clicking Wall/Frame again replaces its own prior output instead of
 *  piling up duplicates underneath it. */
function clearGenerated(editor, kind) {
  // Wall / Frame are one element each: their pieces go wherever they are (item 22 slice 3: on any layer)
  const nodes = editor._sketchLayer.node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="${kind}"], [${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="${kind}"]`);
  nodes.forEach((n) => n.remove());
}

/** The board outline as a closed polygon, board inches, origin top-left --
 *  Wall's own default fill target (no arbitrary-shape selection support
 *  yet; a named follow-up, not silently assumed to be the only case this
 *  tool will ever need). */
function boardPolygon(editor) {
  const w = editor._mW, h = editor._mH;
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}

/** The set the user's CURRENT settings actually resolve to: the library's own
 *  declared entry (setForId) with the grout WIDTH override applied (the one
 *  field every tool's own settings panel lets the user override directly).
 *  Exported so main/brick-panel.js can start from the SAME resolved set
 *  Wall/Brush already use, instead of a second, independent `brickSetById`
 *  call that would silently drop the user's own current grout-width
 *  override. NEVER applies the global brick-length override (toBrickOpts'
 *  own `scale`, below, is how that reaches the engine) -- this is the
 *  UNSCALED base every `scale` multiplier is computed relative to. */
export function resolvedSetFor(settings) {
  // brick frame redo (Fred 2026-12-26, "one kind, one height"): uniformBricks lays every base brick with no jitter, no odd
  // samples, no chips (library.js uniformSet); a saved board has it false (MIGRATIONS 'brick-uniform-legacy')
  const base = settings.uniformBricks === true ? uniformSet(setForId(settings.setId)) : setForId(settings.setId);
  // the element's own joint (elementSettings) when given; else the set's declared one
  const widthIn = settings.grout && Number.isFinite(settings.grout.widthIn) ? settings.grout.widthIn : base.grout.widthIn;
  return { ...base, grout: { ...base.grout, widthIn } };
}

/** F35 item 16 (Fred: "I'd rather they all have the same size"): the ONE global brick length
 *  (inches) -- replacing the old per-tool 0.5-2x Scale multiplier AND the separate Frame-only
 *  frameBrickLengthIn override -- expressed as the `scale` multiplier the 3 core engines
 *  (along-path/fill-shape/contour-bands, via `scaledSet`) already take, relative to the ACTIVE
 *  set's own declared brickLengthIn. Wall, every Frame band, and Brush all resolve through this
 *  SAME function now, so picking a brick length affects every tool identically -- there is no
 *  more a separate Frame-only length to keep in sync with it. */
export function scaleFor(settings) {
  const base = setForId(settings.setId);
  return settings.brickLengthIn && base.brickLengthIn ? settings.brickLengthIn / base.brickLengthIn : 1;
}

/** bricks-ui-cleanup item 10 (2027-01-01): the retired crumble's lay values -- a new board's (core/state.js DEFAULT.brickSettings
 *  suppression 0, clumping 0.3), sent whatever a saved board holds: nothing removes a brick. */
export const RETIRED_CRUMBLE = Object.freeze({ suppression: 0, clumping: 0.3 });
function toBrickOpts(settings) {
  return {
    set: resolvedSetFor(settings),
    scale: scaleFor(settings),
    // Missing bricks / Clumping are not read: bricks-ui-cleanup item 10 (2027-01-01, the advisor: no control sets them any more, so
    // a hidden saved value must not keep crumbling the carve) -- the new-board values, always
    ...RETIRED_CRUMBLE,
    seed: settings.seed,
    // F35 item 3: a Stripe run cycles this (settingsVariantForCycle below);
    // every pre-existing call site has no `profile` field at all, so this
    // keeps defaulting to bricksAlongPath's own 'bricks' -- no behavior
    // change for Wall/Frame or an un-striped Brush stroke.
    profile: settings.profile || 'bricks',
    // F35 item 29 (a): a Brush stroke's own frozen Rustic amount (engine 'rustic', seat B) -- 0/absent = clean
    ...(Number(settings.rustic) > 0 ? { rustic: Number(settings.rustic) } : {}),
    // F35 item 10 follow-up: the Brush panel's own Orientation toggle -- bricksAlongPath already
    // declared this opt (along-path.js), only Brush's own UI control was missing. Wall/Frame never
    // read this (bricksFillShape/bricksContourBands have their own, unrelated pattern mechanisms),
    // so defaulting it here is harmless for every other caller.
    orientation: settings.orientation || 'stretcher',
  };
}

/** T86 item 7: a drawn Brush stroke's own fitted primitives for `bricksContourBands` -- the
 *  SIMPLIFIED polyline already handed to this file (see `finish()`'s own header: `ramerDouglasPeucker`
 *  collapses a raw drag into a handful of real straight segments) is ALREADY a true line-primitive
 *  list, one per consecutive point pair -- no arc-fitting step is needed (unlike a frame contour,
 *  a brush stroke has never had true circular arcs; `bricksAlongPath`'s own curve handling is a
 *  local-radius APPROXIMATION on a dense polyline, not a fitted primitive, and that distinction
 *  stays true here too). */
export function strokePrimitives(points) {
  const primitives = [];
  for (let i = 0; i < points.length - 1; i++) {
    primitives.push({ type: 'line', p0: { x: points[i].x, y: points[i].y }, p1: { x: points[i + 1].x, y: points[i + 1].y } });
  }
  return primitives;
}

/** T86 item 7 (advisor: "One engine: bricksContourBands on an open primitive list, not a separate
 *  brush code path"). Dispatches to the OLD `bricksAlongPath` only for `profile:'continuous'`
 *  (Stripe's own style-cycle variant, F35 item 3/4) -- `bricksContourBands`'s own band/row
 *  construction has no equivalent to "one unbroken band, no per-brick joints, a texture-blend plan"
 *  at all, so that profile keeps its own existing, unmodified engine. Every OTHER brush stroke
 *  (today's only other case: `profile:'bricks'`, the masonry look) now bands the SAME way a Frame
 *  does, just along an OPEN, centred primitive list instead of a closed, inward one. */
/** Fred 2026-12-27 ("Draw should cut bricks ... make arced bricks"; "grout cut ... removes bricks part"): the LAY VERSION a
 *  stroke is frozen with -- `strokeLay`, written into every stroke drawn from now on (brickBrushHandler.finish); a stroke
 *  saved before carries none and lays as it always did (1). What each version means is declared here, read by the one lay
 *  path each: `bends` (bricksForBrushStroke: 'lines' = a mitre at every vertex of the simplified polyline, 'arcs' = the bends
 *  as true arcs, core/bricks/stroke-arcs.js), `wallCut` (brushExclusions: 'bricks' = every stroke brick a wall exclusion under
 *  the layout's quarter-brick floor, 'footprint' = the stroke's grout region, a FINE cut that keeps each wall piece down to
 *  library.js FINE_CUT_FRACTION), `groutCut` (groutCutPolylines: 'layout' = the simplified polyline under the layout's floor,
 *  'fine' = the path smoothed, its joint a FINE cut), `cutSide` (bricksForBrushStroke: which side of a cut a cut stroke's
 *  grout region keeps -- 'midVertex' = its middle point's, 'midPath' = the point halfway along it. MEASURED 2026-12-27: a
 *  two-point part's middle point IS its far end, past the cut, so 'midVertex' kept the joint-wide sliver beyond the cut; lay 2's
 *  wall flows round that region, so the wall ran under the cut stroke). Fred 2026-12-28 ("Make it work", the Strokes'
 *  Rustic row): `rustic` -- 'none' = the frozen Rustic value lays nothing (every stroke saved before: they lay exactly as
 *  they did), 'uneven' = it lays the Brick frame's Uneven lengths (core/bricks/piece-plan.js unevenRunSpans; lay 3). */
export const STROKE_LAY = Object.freeze({ key: 'strokeLay', current: 3, legacy: 1 });
export const STROKE_LAY_RULES = Object.freeze({
  1: Object.freeze({ bends: 'lines', wallCut: 'bricks', groutCut: 'layout', cutSide: 'midVertex', rustic: 'none' }),
  2: Object.freeze({ bends: 'arcs', wallCut: 'footprint', groutCut: 'fine', cutSide: 'midPath', rustic: 'none' }),
  3: Object.freeze({ bends: 'arcs', wallCut: 'footprint', groutCut: 'fine', cutSide: 'midPath', rustic: 'uneven' }),
});
export const strokeLayRules = (settings) => STROKE_LAY_RULES[Number(settings && settings[STROKE_LAY.key])] || STROKE_LAY_RULES[STROKE_LAY.legacy];
/** What a stroke IS (its lay version, brick stroke or grout cut) -- kept through a restyle, never taken from the panel. */
export const STROKE_OWN_FIELDS = Object.freeze([STROKE_LAY.key, 'strokeMode']);
/** Fred 2026-12-27 ("have a 'number of stripes'"): the parallel courses a brick stroke lays -- `brushStripes`, frozen into
 *  each stroke like its preset; absent = the preset's own (stretcher_1: one), so every saved stroke lays as before. It sets
 *  the courses of a ONE-band preset (a multi-band preset's bands are its pattern: inert there, as Orientation is for Striped). */
export const BRUSH_STRIPES = Object.freeze({ key: 'brushStripes', choices: Object.freeze([1, 2, 3, 4]) });
export const brushStripesOf = (settings) => {
  const v = Number(settings && settings[BRUSH_STRIPES.key]);
  return Number.isInteger(v) && v > 0 ? v : null;
};
/** The bands a brick stroke lays: its preset's, a one-band preset's courses set by its Stripes. */
export function brushBandsOf(settings) {
  const bands = bandsAtPresetScale(BRUSH_PRESETS[settings && settings.brushBandPreset] || BRUSH_PRESETS.stretcher_1, presetScaleOf(settings));
  const n = brushStripesOf(settings);
  return n && bands.length === 1 ? [{ ...bands[0], rows: n }] : bands;
}
/** The courses a stroke with these settings lays (its Stripes, else its one-band preset's own), null for a multi-band preset. */
export function brushStripesShown(settings) {
  const bands = bandsAtPresetScale(BRUSH_PRESETS[settings && settings.brushBandPreset] || BRUSH_PRESETS.stretcher_1, presetScaleOf(settings));
  if (bands.length !== 1) return null;
  const n = brushStripesOf(settings);
  if (n) return n;
  const s = elementSettings(settings || {}, 'brush');
  return openStackDepth(bands, { set: resolvedSetFor(s), scale: scaleFor(s) }).rows;
}
/** A brick laid over an earlier one of the same stroke goes (lay 2's safety net: a hairpin tighter than the stroke is wide). */
function dropSelfOverlaps(bricks) {
  const kept = [];
  const boxOf = (P) => P.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  for (const b of bricks) {
    const box = boxOf(b.polygon);
    const hit = kept.some((k) => !(k.box[2] <= box[0] || box[2] <= k.box[0] || k.box[3] <= box[1] || box[3] <= k.box[1])
      && Math.abs(signedArea(polygonIntersection(b.polygon, k.b.polygon)) || 0) > 1e-4);
    if (!hit) kept.push({ b, box });
  }
  return kept.length === bricks.length ? bricks : kept.map((k) => k.b);
}

/** The point halfway along a polyline (by length). */
function pathMiddle(points) {
  const len = points.slice(1).map((b, k) => Math.hypot(b.x - points[k].x, b.y - points[k].y));
  let left = len.reduce((a, b) => a + b, 0) / 2;
  for (let k = 0; k < len.length; k++) {
    if (left <= len[k] && len[k] > 0) { const t = left / len[k], a = points[k], b = points[k + 1]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
    left -= len[k];
  }
  return points[points.length - 1];
}
/** Fred 2026-12-28: the Uneven lengths a stroke lays -- its frozen Rustic, on a lay whose rule reads it (STROKE_LAY_RULES
 *  rustic 'uneven'), seeded per stroke (`STROKE_RUSTIC_KEY`, its element and part, set by the regenerate pass); {} = none.
 *  A Striped stroke only: a Continuous one is one unbroken band with no joints (MEASURED 2026-12-28, its segments re-cut at
 *  Rustic 1 drew the identical band in 2D), so it has no lengths to show (the board's one Uneven lengths, general-size 2027-01-01). */
export const STROKE_RUSTIC_KEY = 'rusticKey';
function strokeUnevenOpts(settings, opts) {
  const r = Number(opts.rustic);
  if (!(r > 0) || strokeLayRules(settings).rustic !== 'uneven') return {};
  return { unevenLengths: r, unevenStroke: true, unevenPurpose: `stroke-uneven:${(settings && settings[STROKE_RUSTIC_KEY]) || ''}` };
}
export function bricksForBrushStroke(points, settings, opts, out = null) {
  if (opts.profile === 'continuous') return bricksAlongPath(points, { ...opts, closed: false }).bricks;
  const bands = brushBandsOf(settings);
  const arcs = strokeLayRules(settings).bends === 'arcs';
  let primitives = strokePrimitives(points);
  if (arcs) {
    const st = openStackDepth(bands, opts);
    primitives = strokeArcPrimitives(points, { halfWidthIn: st.depthIn / 2, courseIn: st.courseIn, brickIn: scaledSet(opts.set, opts.scale).brickLengthIn });
  }
  const res = bricksContourBands(primitives, bands, { ...opts, closed: false, centered: true, ...strokeUnevenOpts(settings, opts) });
  // lay 2: a fleck where a run meets a bend (under library.js STROKE_FLECK_FRACTION of a face) drops into the joint, and a
  // brick over an earlier one of the stroke goes
  if (arcs) {
    const floor = strokeFleckAreaOf(scaledSet(opts.set, opts.scale), LAID_BY_COURSES);
    res.bricks = dropSelfOverlaps(res.bricks.filter((b) => Math.abs(signedArea(b.polygon)) >= floor));
  }
  let outline = res.ribbonOutline || null;
  // T86 item 5: a part of a cut stroke (opts.cutEnds) runs past its cut; its grout region stops on the cut line too
  if (outline && opts.cutEnds) {
    const inside = strokeLayRules(settings).cutSide === 'midPath' ? pathMiddle(points) : points[Math.floor(points.length / 2)];
    for (const cut of [opts.cutEnds.start, opts.cutEnds.end]) if (cut && outline.length >= 3) outline = clipToHalfPlane(outline, cut, inside);
  }
  if (out) out.ribbonOutline = outline && outline.length >= 3 ? outline : null; // F35 item 55: the stroke's grout region
  return res.bricks;
}

function setForId(id) {
  return brickSetById(id) || brickSetById(1);
}

/** F35 item 23 (Fred: "a frame of fieldstone and a wall of soldier"; then "so white rocks and fieldstone is
 *  different?" -> folded). ONE source of truth, each set's declared `layout`:
 *   - the ROCK set = the BRICK_SETS entry laid as 'fieldstone' (White Rocks today) -- never picked as a "set" any
 *     more: the Fieldstone PATTERN implies it (a Wall whose pattern is fieldstone; a Frame whose bands are);
 *   - the BRICK sets = the sets laid as 'bond' (Red today; a Grey one appears here by itself) -- the Set row.
 *  The Set is PER ELEMENT (`settings.setIds`, keyed by tool: wall / frame / brush / raisedBrush); brick size and
 *  grout stay global. A settings object from before item 23 has a single `setId`: it is the fallback. */
export const ROCK_SET_ID = (BRICK_SETS.find((s) => s.layout === 'fieldstone') || {}).id ?? null;
/** A Wall pattern named after a STONE set's layout picks that set (Fieldstone -> White Rocks, Coursed rubble -> Grey
 *  stone): the set is implied by the pattern, never picked in the Set row. null for every other pattern. */
export const patternSetId = (pattern) => (pattern && pattern !== 'bond' ? (BRICK_SETS.find((s) => s.layout === pattern) || {}).id ?? null : null);
export const BRICK_SET_IDS = Object.freeze(BRICK_SETS.filter((s) => s.layout === 'bond').map((s) => s.id));
/** F35 item 61: how a set lays a FRAME, read from its declaration -- 'set': the bands are laid with its own pieces (every
 *  bond set, as courses; a stone set that declares `frameBands: 'set'`, Grey stone, as stones); 'pattern': its layout is a band-capable pattern
 *  (BRICK_PATTERNS bandCapable: Fieldstone -> picking White rocks makes the frame rock, the pattern-implies-set rule);
 *  null: it cannot lay a frame. */
export function frameModeOfSet(id) {
  const s = BRICK_SETS.find((x) => x.id === id);
  if (!s) return null;
  if (s.layout === 'bond' || s.frameBands === 'set') return 'set';
  return BRICK_PATTERNS[s.layout] && BRICK_PATTERNS[s.layout].bandCapable ? 'pattern' : null;
}
/** The sets the Frame's Set row offers (every band-capable set), in declaration order. */
export const FRAME_SET_IDS = Object.freeze(BRICK_SETS.filter((s) => frameModeOfSet(s.id)).map((s) => s.id));
/** Brick type everywhere (Fred 2026-12-28): the types a layer's Brick type row offers -- library.js BRICK_TYPE_FITS, the one
 *  table (by the layer's pattern / picker entry), at the board's one Brick size the lay uses (general-size: a row's maxScale). */
export function brickTypesFor(kind, settings, sets = BRICK_SETS) { return brickTypesAtSize(kind, settings, sets, brickSizeOf(settings || {})); }
/** A Wall pattern that is a STONE pattern (fieldstone / coursed rubble / rough ashlar): its type is the layer's own pick for
 *  stone patterns (`settings.wallStoneSetId`, absent on every board saved before = the pattern's own set, patternSetId),
 *  kept apart from the type the bonds lay (setIds.wall) so each comes back with its pattern. */
export const isStoneWallPattern = (pattern) => patternSetId(pattern) != null;
/** A Frame is rock when every band pattern is fieldstone (picking it on one band writes it on all). */
export function isRockFrame(settings) {
  const p = settings && settings.frameBandPatterns;
  return Array.isArray(p) && p.length > 0 && p.every((x) => x === 'fieldstone');
}
/** Item 33: the frame CORNER styles a Frame element can pick (the engine's band `cornerStyle` vocabulary,
 *  core/bricks/contour-bands.js), in picker order. `id` = the engine's value. */
export const FRAME_CORNERS = Object.freeze([
  { id: 'mitre', label: 'Mitre', title: 'Mitre: the bricks meet on the diagonal' },
  { id: 'butt', label: 'Butt', title: 'Butt: one side runs through, the other stops square against it' },
  { id: 'block', label: 'Quoin', title: 'Quoin: a square corner block, the bands stop against it' },
  { id: 'lapped', label: 'Lapped', title: 'Lapped: butt corners alternating band by band, laced together' },
]);
/* Item 33's FOLDED_FRAME_PRESETS (butt_frame / quoin_corners folded into Soldier + the Corners picker) is RETIRED with
 * the picker (Fred 2026-10-11: a preset bundles its corner): both are listed presets again, and their migration
 * ('frame-corner-presets', main/app-init.js) went too -- a board saved on one lays from its own bands, the same lay. */

/** Item 9 (T86 item 29's engine keys): the crumble's TOP BIAS, one board-wide value for the wall and the frame crumble
 *  (Fred: 0.8 for every board, new and old) -- an absent field reads TOP_BIAS_DEFAULT, the engine's own default. */
export const TOP_BIAS_DEFAULT = 0.8;
export const topBiasOf = (settings) => (Number.isFinite(settings && settings.topBias) ? settings.topBias : TOP_BIAS_DEFAULT);
/** Item 9: "Crumble frame too" -- the frame's bands crumble by the wall's rule, by their own amount. Off (absent) = the
 *  engine is not asked (suppressFrame / frameSuppression unsent), the lay byte-identical. */
export const FRAME_SUPPRESSION_DEFAULT = 0.3;
export const frameSuppressionOf = (settings) =>
  (Number.isFinite(settings && settings.frameSuppression) ? settings.frameSuppression : FRAME_SUPPRESSION_DEFAULT);
/** Item 9: the inset window's brick SURROUND, part of the Frame element: a FRAME_PRESETS band stack + a corner from the
 *  engine's SURROUND_CORNERS (the Frame's own corner list, filtered). Absent / 'none' = no surround (unsent). */
export const SURROUND_NONE = 'none'; // FRAME_PRESETS' own empty preset (the Frame row's "None")
export const SURROUND_CORNER_LIST = Object.freeze(FRAME_CORNERS.filter((c) => SURROUND_CORNERS.includes(c.id)));
/** Fred 2026-10-10 ("when I have an inset window there should be a brick frame on it too", "should be able to choose a
 *  frame separately"): 'follow' = the surround lays the board's own Frame bands (frameBandPreset) and corner (frameCornerOf;
 *  the surround's first corner when the frame's is not one it can lay); `follows: true` says so (the "Same as frame" chip).
 *  A new board starts on it (core/state.js); an explicit pick, None included, is kept. A board saved without the key
 *  reads None (main/app-init.js MIGRATIONS 'window-surround-legacy-none' writes it). */
export const SURROUND_FOLLOW = 'follow';
export function windowSurroundOf(settings) {
  const w = (settings && settings.windowSurround) || {};
  if (w.preset === SURROUND_FOLLOW) {
    const fp = settings.frameBandPreset, fc = frameCornerOf(settings);
    return { preset: FRAME_PRESETS[fp] && FRAME_PRESETS[fp].length ? fp : SURROUND_NONE, corner: SURROUND_CORNERS.includes(fc) ? fc : SURROUND_CORNERS[0], follows: true };
  }
  const preset = FRAME_PRESETS[w.preset] && FRAME_PRESETS[w.preset].length ? w.preset : SURROUND_NONE;
  return { preset, corner: SURROUND_CORNERS.includes(w.corner) ? w.corner : SURROUND_CORNERS[0] };
}
/** The corner a Frame element is laid with: its own pick (`settings.frameCorner`), else its preset's own
 *  (Fred: mitred for plain Soldier). */
export function frameCornerOf(settings) {
  if (settings && FRAME_CORNERS.some((c) => c.id === settings.frameCorner)) return settings.frameCorner;
  const bands = FRAME_PRESETS[settings && settings.frameBandPreset] || FRAME_PRESETS.single_soldier;
  return (bands[0] && bands[0].cornerStyle) || 'mitre';
}
/** The bands a Frame element lays: its preset's, each band's own pattern pick (`frameBandPatterns[i]`) and the
 *  element's corner applied (a NEW array -- FRAME_PRESETS' frozen entries are never touched). */
/** 2026-10-11: the arch the board's Frame preset carries (library.js withArch: an arch-surround.js ARCH_SPECS id), or null. */
// Fred 2026-10-14: a preset lays the SAME on every template -- a saved board re-lays exactly as before (d4b2ec1 had
// routed quoin_corners on the arched family to a soldier_quoin arch with no bands; Fred chose the curved quoin there,
// tests/frame-preset-saved-boards-pin.test.js). A wood-frame family only SUGGESTS presets (core/bricks/frame-families.js).
export const frameArchOf = (settings) => (FRAME_PRESETS[settings && settings.frameBandPreset] || {}).arch || null;
/** Brick frame redo (Fred 2026-12-26): the Frame card's "Edit bands" courses -- `frameBandRows[i]`, a whole number of
 *  courses for band i (absent / 0 = the band's own: its declared `rows`, else its widthIn snap), merged the way tileFactor is. */
export const frameBandRowsOf = (settings, i) => {
  const v = settings && Array.isArray(settings.frameBandRows) ? Number(settings.frameBandRows[i]) : NaN;
  return Number.isInteger(v) && v > 0 ? v : null;
};
/** Fred 2026-12-26 ("allow to change size of corner pieces"): a quoin preset's corner stone size, a multiple of its band
 *  stack's depth -- the user's frameCornerSize, else the preset's own declared cornerScale (library.js withCornerScale);
 *  null = the White rocks unit (1.1 in), every quoin preset from before the redo with no Corner size set. */
export function frameCornerScaleOf(settings) {
  const v = settings && Number(settings.frameCornerSize);
  if (Number.isFinite(v) && v > 0) return v;
  return (FRAME_PRESETS[settings && settings.frameBandPreset] || {}).cornerScale || null;
}
/** Fred 2026-12-27 ("remove bottom edge of frame for a portal look", Brick frame only): whether the Brick frame lays its
 *  bottom edge -- brickSettings.frameBottomEdge; absent (every board saved before) / true = on, the closed ring as ever.
 *  Off = the band ring open at the board's bottom edge (core/bricks/contour-bands.js opts.openBottom). */
export const frameBottomEdgeOf = (settings) => !(settings && settings.frameBottomEdge === false);
/** Fred 2026-12-27 ("Add sills as checkbox to portal"): the portal's sides end on a sill block (brickSettings.frameSills;
 *  absent = none). Read only while the bottom edge is off (frameBottomEdgeOf). */
export const frameSillsOf = (settings) => !!(settings && settings.frameSills === true);
/** sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that"): the Sill size, inches
 *  (brickSettings.frameSillSizeIn) -- or null (absent: a board saved before; each sill lays its own size). */
export const frameSillSizeOf = (settings) => (settings && Number.isFinite(settings.frameSillSizeIn) && settings.frameSillSizeIn > 0 ? settings.frameSillSizeIn : null);
/** The Sill size the row shows with no value of its own (DEFAULT.brickSettings.frameSillSizeIn: the 1.1 in quoin unit). */
export const SILL_SIZE_DEFAULT = 1.1;
/** The Sill size row's range (sill-size, the advisor's brief: "from about one brick to the full stack depth"; bricks-ui-cleanup
 *  item 13, 2027-01-01: min = 0 = no sill, the Sills box merged into the size), max = the depth of the band stack the
 *  frame lays (`laidStackIn`, when the fit rule reduced it, else the declared stack) -- or, with no bands (an arch preset: its sill is a stone up the side),
 *  twice the default. Never below the value shown, so the row reaches it; both ends on the 0.05 step's grid. The slider's ends
 *  only: typing is never clamped. */
export function frameSillRangeFor(settings, laidStackIn = null) {
  const fs = elementSettings(settings || {}, 'frame'), set = resolvedSetFor(fs), scale = scaleFor(fs);
  const stack = laidStackIn > 0 ? laidStackIn : openStackDepth(frameBandsOwn(settings), { set, scale }).depthIn;
  const shown = frameSillSizeOf(settings) || SILL_SIZE_DEFAULT, step = 0.05;
  // the max on the step's grid (a range input snaps to min + k x step: an off-grid max is out of reach), rounded up
  const up = (v) => Math.ceil(v / step - 1e-6) * step, tidy = (v) => Math.round(v * 1e6) / 1e6;
  return { min: 0, max: tidy(up(Math.max(stack > 0 ? stack : 2 * SILL_SIZE_DEFAULT, shown))), step };
}
/** The quoin system (Fred 2026-12-28, core/bricks/quoin-types.js): the Corners pick's full parameter bundle -- the board's
 *  brickSettings.frameQuoin (a QUOIN_TYPES id, { type, ...own values }, a custom or a generated bundle) -- or null (absent /
 *  'none' = no corner stone: every board saved before the picker that was not on a quoin preset). */
export const frameQuoinOf = (settings) => quoinParamsOf(settings && settings.frameQuoin);
/** ornament-families (Fred 2026-12-31, core/bricks/ornament-families.js): the board's picks per stone family, as the engine
 *  reads them (input.frame.ornaments) -- { blocks, curve, bands } each { motif, scale, border } -- or null (no pick: absent =
 *  every piece as laid, a band's preset motif kept). brickSettings.frameOrnaments; an unknown motif reads as no pick. */
export function frameOrnamentsOf(settings) {
  const own = settings && settings.frameOrnaments;
  if (!own || typeof own !== 'object') return null;
  const out = {};
  for (const f of ORNAMENT_FAMILIES) { const p = ornamentPickOf(own, f.key); if (p) out[f.key] = p; }
  return Object.keys(out).length ? out : null;
}
/** ornament-families: the LAID frame's pieces per role ({ role: n }), read off the drawn pieces (each frame / arch piece's
 *  ORNAMENT_ROLE_ATTR, stamped by the lay); null = no frame piece drawn (nothing laid yet to read). DETECTION ONLY: which of
 *  the Ornaments lines show, and their counts. */
export function frameOrnamentRolesFor(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return null;
  const drawn = node.querySelectorAll(`[${BRICK_ATTR}="frame"][${BRICK_GEN_ATTR}="1"]`);
  if (!drawn.length) return null;
  const roles = {};
  drawn.forEach((n) => {
    const r = n.getAttribute(ORNAMENT_ROLE_ATTR);
    if (r && ORNAMENT_ROLES[r]) roles[r] = (roles[r] || 0) + 1;
  });
  return roles;
}
/** bricks-ui-cleanup item 8 (2027-01-01): the colour roles element `kind`'s DRAWN pieces are painted with (the role each
 *  carries, as the 2D rules, the drape and svg-export.js read it: an accent flag, else its data-brick-role, else field) -- the
 *  same drawn pieces the ornament lines read (frameOrnamentRolesFor). null when none of that kind is drawn. */
export function brickColourRolesFor(editor, kind) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return null;
  const drawn = node.querySelectorAll(`[${BRICK_ATTR}="${kind}"][${BRICK_GEN_ATTR}="1"]`);
  if (!drawn.length) return null;
  const roles = new Set();
  drawn.forEach((n) => roles.add(n.getAttribute(ACCENT_FLAG_ATTR) === '1' ? 'accent' : (n.getAttribute(BRICK_ROLE_ATTR) || 'field')));
  return roles;
}
/** frame-accent-lift (Fred 2026-12-29): the relief levels the Brick frame lays ('raised' / 'flush' / 'recessed'), read from
 *  the declared data the engine lays from: each band's motif (BAND_MOTIFS), the Corners pick's relief on a frame with bands,
 *  the arch's own (arch-surround.js archReliefLevels: rows, keystone, voussoirs, springers). (The window surround, laid only
 *  round an inset window, is not read.) tests/frame-accent-lift.test.js holds it to the engine's laid tags, every preset. */
export function frameReliefLevels(settings) {
  const out = new Set(), bands = frameBandsOf(settings), q = frameQuoinOf(settings), arch = frameArchOf(settings);
  for (const b of bands) for (const lv of motifReliefs(b.motif)) out.add(lv);
  if (q && q.relief && bands.length) out.add(q.relief);
  if (arch && ARCH_SPECS[arch]) for (const lv of archReliefLevels(ARCH_SPECS[arch], q)) out.add(lv);
  return out;
}
/** Whether the Brick frame lays any accent: a raised or recessed piece (the Accent lift row shows only then) -- from the
 *  declared data (frameReliefLevels); the row reads the LAID frame when it has one (frameLaidAccentsOf). */
export const frameLaysAccents = (settings) => { const lv = frameReliefLevels(settings); return lv.has('raised') || lv.has('recessed'); };
/** corners-form-audit (Fred 2026-12-31: "frame accent lift does not always show" -- the row hides ONLY when the frame has no
 *  accent piece, and then every frame piece stands at one height): whether LAID frame pieces (frame, arch, window surround)
 *  hold an accent -- a piece the Accent lift moves (engine.js liftAccents: a raised or recessed tag, whatever tagged it -- a
 *  band motif, the Corners pick's relief, a curve-end stone, a keystone, a springer). The declared detection says more than
 *  is laid where the board drops something (a band the fit rule drops, a corner stone with no room, an arch that does not
 *  fit): the laid pieces are the truth. tests/frame-accent-lift.test.js holds it: hidden = one height. */
export const frameLaidAccents = (pieces) => (pieces || []).some((b) => b && (b.relief === 'raised' || b.relief === 'recessed'));
/** The laid frame's accent fact for the board on the canvas (runBricks stamps it with the frame record's laid key), or null:
 *  no frame laid in this session, or the canvas now holds another lay (undo, a load) -- the declared detection then. */
export function frameLaidAccentsOf(editor) {
  const f = editor && editor._frameLaidAccents;
  if (!f || typeof f.value !== 'boolean') return null;
  const key = brickRecordNode(editor, 'frame')?.getAttribute(BRICK_LAID_ATTR) ?? null;
  return key !== null && key === f.key ? f.value : null;
}
/** settings-overlap: whether an accent (brick-accents.js shape) picks any brick -- a preset other than none. */
const accentOn = (a) => !!(a && a.preset && a.preset !== 'none');
/** settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the accents the board lays, by element -- the frame's
 *  relief pieces (frameLaysAccents), the Wall's Raised pattern (a raised panel's units too), a band's accent row, the strokes'
 *  accent. The ONE Accent lift row shows while any is true. */
export function boardAccents(settings, frameLaid = null) {
  const s = settings || {};
  return { frame: typeof frameLaid === 'boolean' ? frameLaid : frameLaysAccents(s), wall: accentOn(s.accent), bands: (s.frameBandAccents || []).some(accentOn), brush: accentOn(s.brushAccent) };
}
export const boardLaysAccents = (settings, frameLaid = null) => Object.values(boardAccents(settings, frameLaid)).some(Boolean); // frameLaid: frameLaidAccentsOf
/** frame-accent-lift -> settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the board's ONE ACCENT LIFT --
 *  brickSettings.accentLiftIn (inches, signed): how far every accent stands above its plain bricks -- the frame's raised
 *  pieces (motifs, arch rows / keystone / springers, every corner stone: engine.js liftAccents, every accent the same signed lift), a
 *  wall panel's raised units, and the accent bricks of the Wall's Raised pattern, a band's accent row and the strokes'
 *  accent (the height mask adds it). Absent (a board that never set it) = the step the board's relief rule lays today
 *  (band-motif.js accentLiftToday: ratio 0.2 x Height, share 0.5 x, absolute 1/8 in) -- the frame's own (negative on a frame
 *  that only recesses) when the frame lays accents, else a raised accent's -- so it follows the Height. { liftIn, todayIn, own }. */
export function accentLiftOf(settings) {
  const lv = frameReliefLevels(settings), rule = reliefRuleOf(settings), M = brickHeightIn(settings); // (the Height's size: item 14)
  const frameLays = lv.has('raised') || lv.has('recessed');
  const todayIn = accentLiftToday(rule, rule === 'absolute' ? 0 : M, frameLays ? lv.has('raised') : true, frameLays && lv.has('recessed'));
  const own = !!settings && typeof settings.accentLiftIn === 'number' && Number.isFinite(settings.accentLiftIn);
  return { liftIn: own ? settings.accentLiftIn : todayIn, todayIn, own };
}
/** Ornamental tiles (Fred 2026-12-28): the Frame's ornament style override -- brickSettings.frameOrnamentProfile (Rounded /
 *  Beveled) and frameOrnamentRelief (Raised / Incised); absent / unknown = none (the preset band's own, else each motif's). */
export function frameOrnamentStyleOf(settings) {
  const p = settings && settings.frameOrnamentProfile, r = settings && settings.frameOrnamentRelief;
  return { profile: ORNAMENT_PROFILES.includes(p) ? p : null, relief: ORNAMENT_RELIEFS.includes(r) ? r : null };
}
/** Whether a BAND_MOTIFS id names an ornament in any slot. */
export function motifHasOrnament(motifId) {
  const m = motifId && BAND_MOTIFS[motifId];
  return !!(m && m.rows && m.rows.some((r) => r.seq.some((slot) => slot[2])));
}
/** Whether a frame preset lays any ornament (the Frame card's ornament rows show only then). */
export const presetHasOrnament = (presetId) => !!(FRAME_PRESETS[presetId] && FRAME_PRESETS[presetId].some((b) => motifHasOrnament(b.motif)));
export function frameBandsOf(settings) {
  // the Corners pick sets the bands' corners (quoin-types.js bandsWithQuoin): the outer band's stone, or with a saved board's
  // L wrap every band's; none = the preset's bands as declared
  const q = frameQuoinOf(settings);
  return q ? bandsWithQuoin(frameBandsOwn(settings), q) : frameBandsOwn(settings);
}
function frameBandsOwn(settings) {
  const base = bandsAtPresetScale(FRAME_PRESETS[settings && settings.frameBandPreset] || FRAME_PRESETS.single_soldier, presetScaleOf(settings)); // board size Scale to fit (library.js presetScaleOf)
  const overrides = (settings && settings.frameBandPatterns) || [];
  const tileFactors = (settings && settings.frameBandTileFactor) || [];
  const meanders = (settings && settings.frameBandMeanderCurves) || [];
  const corner = settings && settings.frameCorner ? frameCornerOf(settings) : null;
  const quoinScale = frameCornerScaleOf(settings);
  const { profile: ornamentProfile, relief: ornamentRelief } = frameOrnamentStyleOf(settings);
  return base.map((band, i) => ({
    ...band,
    ...(overrides[i] ? { pattern: overrides[i] } : {}),
    ...(corner ? { cornerStyle: corner } : {}),
    ...(tileFactors[i] != null ? { tileFactor: tileFactors[i] } : {}),
    ...(meanders[i] != null ? { meanderCurves: meanders[i] } : {}),
    // ornamental tiles: the user's ornament style override (absent = the preset band's own, else each motif's own)
    ...(ornamentProfile && motifHasOrnament(band.motif) ? { ornamentProfile } : {}),
    ...(ornamentRelief && motifHasOrnament(band.motif) ? { ornamentRelief } : {}),
    ...(frameBandRowsOf(settings, i) ? { rows: frameBandRowsOf(settings, i) } : {}),
    // brick-turned-units: a turned band's ridge angle (frameBandRidgeAngle[i]; absent = the declared 90)
    ...(Array.isArray(settings && settings.frameBandRidgeAngle) && Number.isFinite(settings.frameBandRidgeAngle[i]) ? { ridgeAngle: settings.frameBandRidgeAngle[i] } : {}),
    // the corner stones' size (contour-bands.js): only on a band that lays quoins, only when sized (else the 1.1 in unit)
    ...(quoinScale && (corner || band.cornerStyle) === 'block' ? { quoinScale } : {}),
  }));
}
/** T86 item 16e: how a Frame element's corner FANS end at their centre -- the engine's own declaration (core/bricks
 *  fan-centre.js FAN_CENTRES: Needle | Eye | Stone), in picker order. */
export const FRAME_FAN_CENTRES = FAN_CENTRES;
/** The fan centre a Frame element is laid with: its own pick (`settings.frameFanCentre`), else the engine's default
 *  (Needle: an absent field lays today's fans, byte-identical). */
export function frameFanCentreOf(settings) {
  const id = settings && settings.frameFanCentre;
  return FAN_CENTRES.some((c) => c.id === id) ? id : FAN_CENTRE_DEFAULT;
}
/** The set an element is laid with. */
export function elementSetId(settings, kind) {
  // a stone pattern: the type picked for the stone patterns when this one lists it, else the pattern's own set (as before)
  if (kind === 'wall' && patternSetId(settings.pattern) != null) {
    const own = settings.wallStoneSetId;
    return own != null && brickTypesFor('wall', settings, BRICK_SETS).includes(own) ? own : patternSetId(settings.pattern);
  }
  if (ROCK_SET_ID != null && kind === 'frame' && isRockFrame(settings)) return ROCK_SET_ID;
  const own = settings.setIds && settings.setIds[kind];
  return own ?? settings.setId ?? BRICK_SET_IDS[0] ?? 1;
}
/** The Raised brush paints the Brush's element (its set, edge taper, colours, accents). */
export const JOINT_ELEMENT = Object.freeze({ wall: 'wall', frame: 'frame', brush: 'brush', raisedBrush: 'brush' });
/** Fred 2026-10-11 (per-pattern defaults): the element's pattern's declared defaults (library.js patternDefaultsOf) --
 *  the Wall's pattern, the Brick frame's preset, the Brush's preset (the Raised brush paints the Brush's). */
export function elementPatternDefaults(settings, kind) {
  const k = JOINT_ELEMENT[kind] || kind, spec = ELEMENT_PATTERN[k];
  return patternDefaultsOf(k, settings && spec ? settings[spec.key] : null);
}
/** GENERAL SIZE (Fred 2027-01-01, "I dont want to decide per element"): the brick SIZE, the joint's WIDTH and DEPTH (0 = flush),
 *  the GROUT COLOUR and UNEVEN LENGTHS are ONE board-wide value each -- General's rows, read by every element (Wall, Brick
 *  frame, strokes, the window surround). Each entry: the board field (`key`; null / absent = the default below) and the
 *  per-element fields a board saved before may still hold (`legacy`). A saved board's per-element values are FOLDED in on read
 *  -- the Wall's own value when the Wall lays, else the Brick frame's own when the board has one (BOARD_LOOK_FOLD), else the
 *  default (the LOOK ELEMENT's pattern default: boardLookElement) -- and never written again: the user's edit of the general
 *  control drops them (dropBoardLookLegacy). No MIGRATIONS entry (AGENTS 3: a saved board's layout may change). */
export const BOARD_LOOKS = Object.freeze({
  size: Object.freeze({ key: 'brickSizeIn', legacy: Object.freeze(['sizeByElement']) }),
  groutWidth: Object.freeze({ key: 'groutWidthIn', legacy: Object.freeze(['groutByElement']) }),
  groutDepth: Object.freeze({ key: 'groutDepthIn', legacy: Object.freeze(['groutDepthByElement', 'groutProfileByElement']) }),
  groutPaint: Object.freeze({ key: 'groutPaint', legacy: Object.freeze(['groutPaintByElement']) }),
  uneven: Object.freeze({ key: 'unevenLengths', legacy: Object.freeze(['rusticByElement']) }),
});
/** The elements a saved board's per-element value folds from, in order, each while it lays: the Wall (its pattern is not
 *  None), then the Brick frame (its preset is not None: a board saved with no preset lays Soldier, frameBandsOwn). */
export const BOARD_LOOK_FOLD = Object.freeze([
  Object.freeze({ kind: 'wall', lays: (s) => s.pattern !== 'none' }),
  Object.freeze({ kind: 'frame', lays: (s) => s.frameBandPreset !== 'none' }),
]);
/** A saved board's per-element value of map `map`: the first laid BOARD_LOOK_FOLD element's own value passing `ok`, else undefined. */
function _foldedLegacy(settings, map, ok) {
  const m = settings && settings[map];
  if (!m || typeof m !== 'object') return undefined;
  for (const { kind, lays } of BOARD_LOOK_FOLD) if (lays(settings) && m[kind] != null && ok(m[kind])) return m[kind];
  return undefined;
}
/** The element a board's one look defaults to: the first BOARD_LOOK_FOLD element that lays, else the Wall. */
export function boardLookElement(settings) {
  const s = settings || {};
  return (BOARD_LOOK_FOLD.find((e) => e.lays(s)) || BOARD_LOOK_FOLD[0]).kind;
}
/** The user's general edit of `look`: its board field takes `value` and the per-element fields a saved board held go. */
export function writeBoardLook(settings, look, value) {
  const spec = BOARD_LOOKS[look];
  settings[spec.key] = value;
  dropBoardLookLegacy(settings, look);
}
export function dropBoardLookLegacy(settings, look) { for (const map of BOARD_LOOKS[look].legacy) delete settings[map]; }
const _len = (v) => Number.isFinite(v) && v > 0;
const _depth = (v) => Number.isFinite(v) && v >= 0;
/** The look element's pattern defaults (library.js patternDefaultsOf: 1 1/4 in; a Brick frame preset's bestSize when the
 *  frame is the look element). */
const _lookDefaults = (settings) => elementPatternDefaults(settings, boardLookElement(settings));
/** The brick size every element lays at (inches): the board's own, else a saved board's folded one, else the look element's
 *  pattern default. Stones keep their own sizes (the quoin unit, an arch's keystone / springer inches, a sill's); a stone that
 *  spans a band follows the band. */
export const brickSizeDefault = (settings) => _lookDefaults(settings).sizeIn;
export function brickSizeOf(settings) {
  const own = settings && settings[BOARD_LOOKS.size.key];
  if (_len(own)) return own;
  return _foldedLegacy(settings, 'sizeByElement', _len) ?? brickSizeDefault(settings);
}
/** The joint width every element lays with: the board's own, else a saved board's folded one, else the look element's
 *  declared joint (its pattern's, else its brick set's: Red 0.034, a stone set's wider). */
export function groutWidthDefault(settings) {
  const declared = _lookDefaults(settings).groutWidthIn;
  if (Number.isFinite(declared)) return declared;
  const set = setForId(elementSetId(settings || {}, boardLookElement(settings)));
  return (set && set.grout && set.grout.widthIn) ?? 0.034;
}
export function groutWidthOf(settings) {
  const own = settings && settings[BOARD_LOOKS.groutWidth.key];
  if (_depth(own)) return own;
  return _foldedLegacy(settings, 'groutByElement', _depth) ?? groutWidthDefault(settings);
}
export const GROUT_PROFILES = Object.freeze(['recessed', 'flush']);
/** The one joint, as the engine and the height mask read it: { depthIn, profile }. The board's own groutDepthIn (0 = flush),
 *  else a saved board's folded depth and profile, else the look element's pattern default (Recessed, Set 1's depth). */
export function boardJointOf(settings) {
  const def = _lookDefaults(settings);
  const own = settings && settings[BOARD_LOOKS.groutDepth.key];
  if (_depth(own)) return own > 0 ? { depthIn: own, profile: 'recessed' } : { depthIn: def.groutDepthIn, profile: 'flush' };
  const d = _foldedLegacy(settings, 'groutDepthByElement', _depth);
  const p = _foldedLegacy(settings, 'groutProfileByElement', (x) => GROUT_PROFILES.includes(x));
  return { depthIn: d ?? def.groutDepthIn, profile: p ?? def.groutProfile };
}
/** The Joint depth row's value: the depth, 0 when flush. */
export function jointDepthOf(settings) { const j = boardJointOf(settings); return j.profile === 'flush' ? 0 : j.depthIn; }
/** Uneven lengths (0..1) every element lays with where its lay reads it (a running-bond Wall, a Brick frame preset that takes
 *  it, a Striped stroke): the board's own, else a saved board's folded one, else 0. */
export function unevenLengthsOf(settings) {
  const own = settings && settings[BOARD_LOOKS.uneven.key];
  if (Number.isFinite(own) && own >= 0) return Math.min(1, own);
  const v = _foldedLegacy(settings, 'rusticByElement', (x) => Number(x) >= 0);
  return v == null ? 0 : Math.min(1, Number(v));
}
/** Fred 2026-10-11 (EDGE TAPER): an element's shoulder width, `settings.edgeByElement = { wall, frame, brush }` (the
 *  Raised brush shares the Brush's) -- a number = the user's own; null / missing = the element's set's own
 *  heightProfile.edgeRadiusIn. The height mask applies it in the set's place (a surface style still scales it). */
export function elementEdgeRadius(settings, kind) {
  const v = settings && settings.edgeByElement && settings.edgeByElement[JOINT_ELEMENT[kind] || kind];
  if (Number.isFinite(v)) return v;
  const set = shapedSet(setForId(elementSetId(settings || {}, kind)), setShapesOf(settings)); // the board's shape version
  return (set && set.heightProfile && set.heightProfile.edgeRadiusIn) ?? 0;
}
/** The board's size, joint and Uneven lengths as a stroke's snapshot holds them (STROKE_FOLLOWS_GLOBAL's fields): a new stroke
 *  freezes them, every drawn stroke follows them (strokesFollowGlobals). */
export const boardStrokeFields = (settings) => ({ brickLengthIn: brickSizeOf(settings), rustic: unevenLengthsOf(settings),
  grout: { ...((settings && settings.grout) || {}), widthIn: groutWidthOf(settings) } });
/** The settings an element is laid with: the shared ones, with that element's own set, and the board's one size and joint. */
export const elementSettings = (settings, kind) => ({
  ...settings,
  setId: elementSetId(settings, kind),
  brickLengthIn: brickSizeOf(settings),
  grout: { ...(settings.grout || {}), widthIn: groutWidthOf(settings), ...boardJointOf(settings) },
});

/** F35 item 29 (a): a RUNNING bond -- a coursed pattern whose courses stagger (BRICK_PATTERNS staggerFrac > 0:
 *  stretcher, header). Rustic applies to those only. Read from the declared pattern, never a list of names. */
export function isRunningBond(patternId) {
  const def = BRICK_PATTERNS[patternId];
  return !!def && def.kind === 'course' && Number(def.staggerFrac) > 0;
}

/** F35 item 7: `settings.pattern` (main/brick-panel.js's Wall pattern picker) is a single
 *  BRICK_PATTERNS key the user picked for the WHOLE Wall fill -- no per-zone mixing UI exists yet
 *  (library.js's own BRICK_PATTERNS header names that as a deliberately out-of-scope extension).
 *  Dispatches on the pattern's own declared `kind`: 'course'/'course-alternating' patterns
 *  (stretcher/stack/soldier/header/flemish) still go through bond.js's own zone mechanism (one
 *  zone, the whole fill, using this pattern); 'tile2d' patterns (herringbone/basketweave) are a
 *  different ALGORITHM entirely, selected via `set.layout` (fill-shape.js's own LAYOUTS table);
 *  F35 item 12 follow-up: 'none' sets `input.skipWallFill` (generateBricks' own declared flag,
 *  checked ONCE there rather than every caller re-deriving "is the Wall off" for itself) -- mutates
 *  `input` in place, same style resolveFrameBrickSet already uses for its own Frame-only override.
 *  Leaves `input` untouched for an unrecognised/omitted pattern (falls through to bondLayout's own
 *  default single stretcher zone, byte-identical to pre-item-7 behaviour). */
/** F35 item 21: the layout the Wall fill actually uses -- a tile2d pattern's own layout, otherwise the
 *  set's declared layout (White Rocks = 'fieldstone'). The Large stones slider shows for 'fieldstone'. */
export function wallLayoutFor(settings) {
  const def = settings && settings.pattern && BRICK_PATTERNS[settings.pattern];
  if (def && def.kind === 'none') return 'none';
  if (def && def.kind === 'tile2d') return settings.pattern;
  const set = brickSetById(settings && elementSetId(settings, 'wall')) || brickSetById(1); // item 23: the WALL's set
  if (def && laysWallBond(set)) return 'bond'; // a course pattern lays a bond of a listed type's faces (applyWallPattern)
  return set.layout;
}

/** F35 item 13 (advisor: "icons from the engine"): a wall pattern's picker icon, LAID by the real engine --
 *  the same applyWallPattern + generateBricks a Wall uses, on a small PATTERN_ICON_BOARD patch with Set 1's
 *  own brick size -- drawn as one polygon per brick over the grout colour. A new BRICK_PATTERNS entry gets its
 *  icon for free. Cached per pattern; null if the engine can't lay it. */
export const PATTERN_ICON_BOARD = Object.freeze({ widthIn: 1.8, heightIn: 1.2 }); // ~3 bricks across: the bond reads at icon size
/** The picker icons are DECLARED data (2026-10-08, MEASURED: laying them at boot was 2.4 of a 7 s phone first load at
 *  4x CPU): data/brick-icons.js, written by tools/gen_brick_icons.mjs from these very functions, at the sizes the panel
 *  asks for (BRICK_ICON_SIZES; ids from their own lists). Each icon cache starts from that data; an icon missing from it
 *  is laid at once as before (the fallback) and recorded (brickIconFallbacks). tests/brick-icons-fresh.test.js fails
 *  on stale data, so an engine change that alters an icon forces a regen. */
export const BRICK_ICON_SIZES = Object.freeze({ pattern: [30, 24, 22], preset: [30, 24, 72], corner: [30], fan: [30], accent: [30, 22, 16], patternTile: [72], quoin: [30, 72] });
const _iconFallbacks = [];
/** A declared icon's drawing at the asked size: the data holds ONE drawing per icon (its viewBox and polygons do not
 *  depend on the size, only the <svg> tag's width / height do -- the freshness test checks every declared size); undefined
 *  when the data has no such icon (then it is laid, the fallback). */
let _useDeclared = true;
function _declaredIcon(kind, base, widthPx, heightPx) {
  const table = _useDeclared && BRICK_ICONS && BRICK_ICONS[kind];
  if (!table || !Object.prototype.hasOwnProperty.call(table, base)) return undefined;
  return sizedIconSvg(table[base], widthPx, heightPx);
}
/** An icon's drawing at another size: only the <svg> tag's width / height change. */
export const sizedIconSvg = (svg, widthPx, heightPx) => (svg == null ? null : svg.replace(/ width="[^"]*" height="[^"]*"/, ` width="${widthPx}" height="${heightPx}"`));
/** tools/gen_brick_icons.mjs: lay every icon fresh, ignoring the declared data. */
export function setBrickIconDeclared(on) { _useDeclared = !!on; }
const _patternIcons = new Map();
export function wallPatternIconSvg(patternId, heightPx = 30) { return _wallPatternSvg('pattern', PATTERN_ICON_BOARD, patternId, heightPx); }
/** Redesign phase 1 (Fred: the sidebar / editor pickers' tiles are bigger and must show more): a Wall pattern's TILE --
 *  a bigger, square patch of the pattern (PATTERN_TILE_BOARD), laid the same way. */
export const PATTERN_TILE_BOARD = Object.freeze({ widthIn: 2.4, heightIn: 2.4 });
export function wallPatternTileSvg(patternId, heightPx = 72) { return _wallPatternSvg('patternTile', PATTERN_TILE_BOARD, patternId, heightPx); }
function _wallPatternSvg(kind, board, patternId, heightPx) {
  const key = `${kind}:${patternId}:${heightPx}`;
  if (_patternIcons.has(key)) return _patternIcons.get(key);
  const { widthIn: w, heightIn: h } = board;
  const widthPx = Math.round((heightPx * w) / h);
  const declared = _declaredIcon(kind, patternId, widthPx, heightPx);
  if (declared !== undefined) { _patternIcons.set(key, declared); return declared; }
  _iconFallbacks.push(`${kind} ${key}`);
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${w} ${h}" aria-hidden="true">`
    + `<rect width="${w}" height="${h}" fill="#efe6da"/>`;
  let svg = null;
  try {
    const bricks = _iconBricks(board, patternId, (BRICK_PATTERNS[patternId] && BRICK_PATTERNS[patternId].iconBrickIn) || 0.6, 0.05); // a pattern may declare its icon's brick
    const polys = bricks.map(_iconPolygon).join('');
    svg = bricks.length
      ? `${open}<g fill="#b5533c" stroke="#efe6da" stroke-width="0.025">${polys}</g></svg>`
      : `${open}<line x1="0.3" y1="${h - 0.3}" x2="${w - 0.3}" y2="0.3" stroke="#8a8078" stroke-width="0.08"/></svg>`; // 'none'
  } catch (_) {
    svg = null;
  }
  _patternIcons.set(key, svg);
  return svg;
}

/** The bricks an icon shows: `patternId` laid by the real engine (applyWallPattern + generateBricks, as a
 *  Wall) on a `board` patch, Set 1 at `brickLengthIn`. Shared by the pattern and the accent icons. */
function _iconBricks(board, patternId, brickLengthIn, groutIn, extra = {}) {
  const { widthIn: w, heightIn: h } = board;
  const settings = { setId: 1, pattern: patternId, seed: 7, suppression: 0, clumping: 0, grout: { widthIn: groutIn }, brickLengthIn };
  const input = {
    boardOutline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
    set: resolvedSetFor(settings), scale: scaleFor(settings), suppression: 0, clumping: 0, seed: settings.seed,
  };
  applyWallPattern(input, settings);
  return generateBricks({ ...input, ...extra }).bricks;
}
/** F35 item 24: what each Brick TOOL leaves on the board, in miniature, laid by the real engine (Set 1 at its
 *  own size) -- editor/brick-tool-icons.js draws the tool icons from it. kind: 'wall' (a stretcher wall),
 *  'run' / 'runLong' / 'band3' (brush runs, TOOL_MINI_RUNS), 'frame' (a soldier frame band round a square
 *  board).
 *  Board inches; cached; [] if the engine can't lay it. */
const TOOL_MINI_BRICK = Object.freeze({ setId: 1, brickLengthIn: 0.75, grout: { widthIn: 0.07 }, seed: 3, suppression: 0, clumping: 0 });
// the brush runs: preset + stroke length (a long thin run reads as a dotted line at 20 px -- measured)
const TOOL_MINI_RUNS = Object.freeze({
  run: { preset: 'stretcher_2_running', lengthIn: 1.6 },
  runLong: { preset: 'stretcher_2_running', lengthIn: 2.4 },
  band3: { preset: 'flemish_soldier_flemish_3', lengthIn: 3.6 },
  // sheet v3 (Fred: "a 2-brick long run with one brick higher" / "2 OR 3 bricks"): ONE row, 2 or 3 whole bricks
  // (a brick + its joint each = 0.75 + 0.07 in)
  row3: { preset: 'stretcher_1', lengthIn: 3 * 0.82 },
});
const _toolMinis = new Map();
export function toolMiniBricks(kind) {
  if (_toolMinis.has(kind)) return _toolMinis.get(kind);
  let bricks = [];
  try {
    const s = TOOL_MINI_BRICK;
    // sized for a 20 px icon: about 2 bricks across and 3 courses; runs only 2-3 bricks long (a long thin run
    // read as a dotted line -- measured in the first sheet)
    if (kind === 'wall') bricks = _iconBricks({ widthIn: 1.65, heightIn: 0.8 }, 'stretcher', s.brickLengthIn, s.grout.widthIn);
    else if (TOOL_MINI_RUNS[kind]) {
      const { preset, lengthIn } = TOOL_MINI_RUNS[kind];
      const settings = { ...s, brushBandPreset: preset, profile: 'bricks' };
      bricks = bricksForBrushStroke([{ x: 0, y: 1 }, { x: lengthIn, y: 1 }], settings, toBrickOpts(settings));
    } else if (kind === 'frame') {
      const w = 3.4;
      bricks = generateBricks({
        boardOutline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: w }, { x: 0, y: w }],
        set: resolvedSetFor(s), scale: scaleFor(s), suppression: 0, clumping: 0, seed: s.seed, skipWallFill: true,
        frame: { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: w, y2: w })), bands: FRAME_PRESETS.single_soldier },
      }).frameBricks;
    }
  } catch (_) {
    bricks = [];
  }
  _toolMinis.set(kind, bricks);
  return bricks;
}
/** Item 33: a MINI FRAME corner -- `bands` laid by the real engine round a square just big enough for the band
 *  stack (Set 1 at the tool-icon size), cropped to ONE corner (the stack + MINI_FRAME.marginIn of the board inside).
 *  Draws the corner-style icons and the band-preset icons; a new FRAME_CORNERS / FRAME_PRESETS entry gets its icon
 *  free. Cached by `key`. */
const MINI_FRAME = Object.freeze({ marginIn: 0.4 });
/** Item 74c (Fred: "Frame band preset and corner icon are too similar"; he picked the whole frame): how a band PRESET's
 *  icon is drawn. 'ring' = the WHOLE frame -- the preset's bands round a small square board (its inside `innerShare` of
 *  the band stack, at least `innerMinIn`), drawn whole; 'corner' = one corner, as the Corners row draws its icons (the
 *  preset look before 74c). The pick is PRESET_ICON_STYLE; the Corners row always draws 'corner'. */
export const PRESET_ICON_STYLES = Object.freeze({
  ring: Object.freeze({ whole: true, innerShare: 0.5, innerMinIn: 0.5 }),
  corner: Object.freeze({ whole: false }),
  // redesign phase 1 (Fred: the preset list may double with corner variants; the corner and the motif must read in the
  // bigger picker tile): ONE corner plus a run of the band on both arms (marginIn of board past the stack)
  // `clearIn`: board laid beyond the window, so the FAR side (a quoin sticks inward past its band) stays out of view
  cornerRun: Object.freeze({ whole: false, marginIn: 1.4, clearIn: 1.4 }),
  // a preset that carries an ARCH (library.js withArch): laid on an arched template by the real engine (the wall left out),
  // then -- Fred 2026-10-11, the L -- cropped to a `windowIn` square on its LEFT SPRINGER: the springer at the corner,
  // the rings / hood rising along one arm and the side bands running down the other (no keystone)
  arch: Object.freeze({ templateId: 'template_10', board: Object.freeze({ widthIn: 7, heightIn: 10 }), windowIn: 3 }),
  // an arch of surround S (arch-surround.js SURROUND_MODES) draws with the style `arch_<S>` when one is declared. All-around
  // frames (Fred 2026-12-29): the WHOLE board -- the arch over the head, the band down the sides and along the bottom, a
  // stone at every corner -- laid with `quoin` as its Corners pick, so the corner stones read (raised: lighter)
  arch_all_around: Object.freeze({ templateId: 'template_10', board: Object.freeze({ widthIn: 7, heightIn: 10 }), whole: true, quoin: 'raised' }),
});
/** Fred 2026-10-11: EVERY frame preset's icon -- the chip, the sidebar grid, the editor grid -- is the L: one corner + a
 *  short run of the band stack on both arms, nothing else (cornerRun; an arch preset: its springer, PRESET_ICON_STYLES.arch). */
export const PRESET_ICON_STYLE = 'cornerRun';
const _miniFrames = new Map();
function _miniFrame(key, bands, style = PRESET_ICON_STYLES.corner) {
  if (_miniFrames.has(key)) return _miniFrames.get(key);
  const depth = bands.reduce((a, b) => a + b.widthIn, 0);
  const margin = style.marginIn ?? MINI_FRAME.marginIn;
  const w = style.whole ? 2 * depth + Math.max(style.innerMinIn, depth * style.innerShare) : 2 * depth + margin + (style.clearIn || 0);
  const crop = style.whole ? w : depth + margin;
  let bricks = [];
  try {
    const s = TOOL_MINI_BRICK;
    bricks = generateBricks({
      boardOutline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: w }, { x: 0, y: w }],
      set: resolvedSetFor(s), scale: scaleFor(s), suppression: 0, clumping: 0, seed: s.seed, skipWallFill: true, bandFit: false, // an icon: the stack as requested (T86 item 28)
      frame: { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: w, y2: w })), bands },
    }).frameBricks;
  } catch (_) {
    bricks = [];
  }
  const out = { bricks, crop };
  _miniFrames.set(key, out);
  return out;
}
/** A preset's arch on PRESET_ICON_STYLES.arch's board: its frame bands and arch pieces, the whole board in view. */
function _miniArch(presetId) {
  const key = `arch:${presetId}`;
  if (_miniFrames.has(key)) return _miniFrames.get(key);
  const spec = ARCH_SPECS[FRAME_PRESETS[presetId].arch];
  const style = (spec && spec.surround && PRESET_ICON_STYLES[`arch_${spec.surround}`]) || PRESET_ICON_STYLES.arch;
  const { templateId, board } = style, { widthIn: w, heightIn: h } = board;
  let bricks = [];
  try {
    const s = TOOL_MINI_BRICK;
    const sil = frameContourSilhouette({ defs: FRAME_DEFS, record: { templateId }, board }, 0, 0);
    const r = generateBricks({
      boardOutline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
      set: resolvedSetFor(s), scale: scaleFor(s), suppression: 0, clumping: 0, seed: s.seed, skipWallFill: true, bandFit: false,
      frame: { primitives: buildRibbonPrimitives(sil.primitives), bands: FRAME_PRESETS[presetId] },
      arch: { spec: FRAME_PRESETS[presetId].arch, ...(style.quoin ? { quoin: quoinParamsOf(style.quoin) } : {}) },
    });
    bricks = [...r.frameBricks, ...(r.archBricks || [])];
  } catch (_) {
    bricks = [];
  }
  if (style.whole) { const out = { bricks, crop: w, cropH: h }; _miniFrames.set(key, out); return out; }
  // the L: a square window on the left springer (its pieces' centre); the whole board if the arch laid none
  const win = PRESET_ICON_STYLES.arch.windowIn;
  const spr = bricks.filter((b) => b.part === 'springer');
  const cx0 = (b) => b.polygon.reduce((a, p) => a + p.x, 0) / b.polygon.length;
  const left = spr.length ? Math.min(...spr.map(cx0)) : null;
  const pts = spr.filter((b) => Math.abs(cx0(b) - left) < 0.5).flatMap((b) => b.polygon);
  const out = pts.length
    ? { bricks, crop: win, x0: pts.reduce((a, p) => a + p.x, 0) / pts.length - win / 2, y0: pts.reduce((a, p) => a + p.y, 0) / pts.length - win / 2 }
    : { bricks, crop: w, cropH: h };
  _miniFrames.set(key, out);
  return out;
}
/** Frame motifs: a motif piece's relief in the icons (lighter = raised, as the mockups); a piece with no relief (every
 *  pre-motif preset) keeps the one brick colour, so those icons are unchanged. */
const ICON_RELIEF_FILL = Object.freeze({ raised: '#e08a62', recessed: '#6a2a1a' });
/** Ornamental tiles: an ornament piece in a frame icon -- a lighter face with one boss per motif cell (ornaments.js
 *  ornamentFrame: a tile one, a strip one per cell), round for a Rounded motif, a chip-carved diamond for a Beveled one, so an
 *  ornament band and its profile read at icon size (the motif picker's own icons are the shaded fields, ornamentIconSvg). */
const ICON_ORNAMENT = Object.freeze({ fill: '#dfa27c', boss: '#8e3f27', bossShare: 0.28 });
function _iconOrnamentBosses(b) {
  const m = ORNAMENT_MOTIFS[b.ornament.id];
  if (!m) return '';
  const fr = ornamentFrame(b.polygon, b.ornament.up || null, m.cellAspect || 1), f3 = (v) => +v.toFixed(3);
  let out = '';
  const beveled = ornamentProfileOf(b.ornament.id, b.ornament.profile) === 'beveled';
  for (let k = 0; k < fr.n; k++) {
    const u = fr.u0 + (k + 0.5) * fr.cw, v = fr.v0 + fr.lenV / 2, x = u * fr.ux + v * fr.vx, y = u * fr.uy + v * fr.vy;
    const r = ICON_ORNAMENT.bossShare * Math.min(fr.cw, fr.lenV);
    out += beveled ? `<polygon points="${f3(x)},${f3(y - 1.2 * r)} ${f3(x + 1.2 * r)},${f3(y)} ${f3(x)},${f3(y + 1.2 * r)} ${f3(x - 1.2 * r)},${f3(y)}"/>`
      : `<circle cx="${f3(x)}" cy="${f3(y)}" r="${f3(r)}"/>`;
  }
  return out;
}
function _miniFrameSvg({ bricks, crop: c, cropH: ch = c, x0 = 0, y0 = 0 }, heightPx) {
  const shown = bricks.filter((b) => b.polygon.some((p) => p.x > x0 && p.x < x0 + c && p.y > y0 && p.y < y0 + ch));
  const orn = shown.filter((b) => b.ornament);
  const ornaments = orn.length ? `<g fill="${ICON_ORNAMENT.fill}">${orn.map((b) => _iconPolygon(b)).join('')}</g><g fill="${ICON_ORNAMENT.boss}" stroke="none">${orn.map(_iconOrnamentBosses).join('')}</g>` : '';
  const polys = shown.filter((b) => !ICON_RELIEF_FILL[b.relief] && !b.ornament).map((b) => _iconPolygon(b)).join('');
  const relief = Object.entries(ICON_RELIEF_FILL).map(([k, fill]) => {
    const ps = shown.filter((b) => b.relief === k && !b.ornament).map((b) => _iconPolygon(b)).join('');
    return ps ? `<g fill="${fill}">${ps}</g>` : '';
  }).join('');
  if (!polys && !relief && !ornaments) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${heightPx}" height="${heightPx}" viewBox="${+x0.toFixed(3)} ${+y0.toFixed(3)} ${+c.toFixed(3)} ${+ch.toFixed(3)}" aria-hidden="true">`
    + `<rect x="${+x0.toFixed(3)}" y="${+y0.toFixed(3)}" width="${+c.toFixed(3)}" height="${+ch.toFixed(3)}" fill="#efe6da"/><g fill="#b5533c" stroke="#efe6da" stroke-width="0.04">${polys}${relief}${ornaments}</g></svg>`;
}
/** A corner style's picker icon: two soldier bands with that `cornerStyle`. */
const _cornerBands = (cornerId) => { const band = { widthIn: 0.75, pattern: 'soldier', cornerStyle: cornerId }; return [band, band]; };
export const frameCornerBricks = (cornerId) => _miniFrame(`corner:${cornerId}`, _cornerBands(cornerId)).bricks;
const _cornerIcons = new Map();
export function frameCornerIconSvg(cornerId, heightPx = 26) {
  const key = `${cornerId}:${heightPx}`;
  if (_cornerIcons.has(key)) return _cornerIcons.get(key);
  const declared = _declaredIcon('corner', cornerId, heightPx, heightPx);
  if (declared !== undefined) { _cornerIcons.set(key, declared); return declared; }
  _iconFallbacks.push(`corner ${key}`);
  const svg = _miniFrameSvg(_miniFrame(`corner:${cornerId}`, _cornerBands(cornerId)), heightPx);
  _cornerIcons.set(key, svg);
  return svg;
}
/** The quoin system (Fred 2026-12-28): a Corners tile's icon -- one corner of QUOIN_ICON's frame (two plain bands) laid by the
 *  real engine with that QUOIN_TYPES pick (core/bricks/quoin-types.js), cropped to the corner and the start of its chain: the
 *  bricks red, the quoin pieces stone, a raised one over its shadow, and a stone's face drawn by its own height rule
 *  (height-profile.js quoinTopHeight, shaded from the top left). A new QUOIN_TYPES entry gets its icon for free. */
// the crop: the stone (`size` x the stack) + marginIn stacks of board, + a share of the chain's length (chainShare)
export const QUOIN_ICON = Object.freeze({ preset: 'plain_soldier_2', marginIn: 1.1, chainShare: 0.75, shade: Object.freeze({ cells: 24, reliefIn: 0.125, reliefMaxIn: 0.25 }) });
const _quoinIcons = new Map();
export function quoinIconSvg(typeId, heightPx = 30) {
  const key = `${typeId}:${heightPx}`;
  if (_quoinIcons.has(key)) return _quoinIcons.get(key);
  const declared = _declaredIcon('quoin', typeId, heightPx, heightPx);
  if (declared !== undefined) { _quoinIcons.set(key, declared); return declared; }
  _iconFallbacks.push(`quoin ${key}`);
  let svg = null;
  try {
    const q = quoinParamsOf(typeId);
    const own = FRAME_PRESETS[QUOIN_ICON.preset].map((b) => ({ ...b }));
    const bands = q ? bandsWithQuoin(own, q) : own;
    const depth = bands.reduce((a, b) => a + b.widthIn, 0), size = q && q.size > 0 ? q.size : QUOIN_SLOTS.frame_corner.sizeDefault;
    const c = depth * (size + QUOIN_ICON.marginIn + (q && q.stones > 0 ? QUOIN_ICON.chainShare * q.stones * q.course : 0)), w = 2 * c + 1.4;
    const s = TOOL_MINI_BRICK;
    const bricks = generateBricks({
      boardOutline: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: w }, { x: 0, y: w }],
      set: resolvedSetFor(s), scale: scaleFor(s), suppression: 0, clumping: 0, seed: s.seed, skipWallFill: true, bandFit: false,
      frame: { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: w, y2: w })), bands, ...(q ? { quoin: q } : {}) },
    }).frameBricks.filter((b) => b.polygon.some((p) => p.x < c && p.y < c));
    const stones = bricks.filter((b) => b.quoinPart), field = bricks.filter((b) => !b.quoinPart);
    const lift = 0.05, f3 = (v) => +v.toFixed(3);
    const pts = (P, dx = 0, dy = 0) => P.map((p) => `${f3(p.x + dx)},${f3(p.y + dy)}`).join(' ');
    const shadow = stones.filter((b) => b.relief === 'raised').map((b) => `<polygon points="${pts(b.polygon, lift, lift)}"/>`).join('');
    // a stone's face: its height rule sampled on a grid, each cell shaded by the slope toward the light
    const sh = QUOIN_ICON.shade, set = { reliefIn: sh.reliefIn, reliefMaxIn: sh.reliefMaxIn };
    const faces = stones.filter((b) => b.quoinLook).map((b) => {
      const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), step = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) / sh.cells;
      const flat = { ...b, heightOffset: 0 }, hAt = (x, y) => quoinTopHeight(x, y, flat, set, s.seed);
      let cells = '';
      for (let i = 0; i < sh.cells; i++) for (let j = 0; j < sh.cells; j++) {
        const x = x0 + (i + 0.5) * step, y = y0 + (j + 0.5) * step;
        if (!pointInPolygon(x, y, b.polygon)) continue;
        const e = step / 2, slope = (hAt(x - e, y - e) - hAt(x + e, y + e)) / (2 * e * Math.SQRT2);
        const k = Math.max(-1, Math.min(1, slope * 4));
        if (Math.abs(k) < 0.04) continue;
        cells += `<rect x="${f3(x - step / 2)}" y="${f3(y - step / 2)}" width="${f3(step * 1.02)}" height="${f3(step * 1.02)}" fill="${k > 0 ? '#fff' : '#000'}" fill-opacity="${f3(Math.abs(k) * 0.45)}"/>`;
      }
      return cells;
    }).join('');
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${heightPx}" height="${heightPx}" viewBox="0 0 ${f3(c)} ${f3(c)}" aria-hidden="true">`
      + `<rect width="${f3(c)}" height="${f3(c)}" fill="#efe6da"/>`
      + `<g fill="#b5533c" stroke="#efe6da" stroke-width="0.04">${field.map((b) => _iconPolygon(b)).join('')}</g>`
      + (shadow ? `<g fill="#6f5f48">${shadow}</g>` : '')
      + `<g fill="#e3d3ad" stroke="#8a7a5c" stroke-width="0.03">${stones.map((b) => _iconPolygon(b)).join('')}</g>`
      + (faces ? `<g>${faces}</g>` : '') + '</svg>';
  } catch (_) {
    svg = null;
  }
  _quoinIcons.set(key, svg);
  return svg;
}
/** The quoin system: whether this frame has a corner that takes a stone -- the engine's own count (contour-bands.js
 *  cornerCutsOnly, as frameCornerEffect counts the Corners effect) with every band's corner a block at the pick's size (none:
 *  the frame corner slot's default) -- or a curve end the bands run through (the same plan's `curveEnds`: where "Stones at
 *  curve ends" lays; corners-row-curve-ends, Fred 2026-12-31: a portal whose square corners went with its bottom edge kept
 *  only curve ends, and the whole row was hidden). The Corners row shows only then (hidden, not greyed: round / oval / cup
 *  templates and tangent joins have none). null with no frame contour to lay along. */
export function frameTakesQuoinFor(editor, settings, frameGeom) {
  const slots = frameQuoinSlotsFor(editor, settings, frameGeom);
  return slots === null ? null : slots.length > 0;
}
/** corners-form-audit (Fred 2026-12-31, "settings dont change anything"): the QUOIN_SLOTS this frame's corners stand -- the
 *  arch's springer slot (the arch head's springers, an all-around arch's corner / curve-end stones: they read only the slot's
 *  `uses`, the look) and the frame corner slot (a corner of the frame's own bands that takes a stone: the engine's count, as
 *  frameTakesQuoinFor). [] none, null with no frame contour to lay along. DETECTION ONLY: the Corners card hides the rows no
 *  slot here reads (quoin-types.js quoinRowShown). */
export function frameQuoinSlotsFor(editor, settings, frameGeom) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length) return null;
  const slots = [];
  const arch = ARCH_SPECS[frameArchOf(settings)];
  if (arch && (arch.springerQuoin || (SURROUND_MODES[arch.surround] || {}).corners)) slots.push('springer'); // the arch's springer slot takes the Corners pick (quoin-types.js springerQuoinOf)
  const plan = frameCornerPlanFor(editor, settings, frameGeom, null); // corners-row-curve-ends: a curve end the bands run through counts
  if (plan && (plan.cornerCuts > 0 || plan.curveEnds > 0)) slots.unshift('frame_corner');
  return slots;
}
/** corners-form-audit: what this frame's corners are, for the Corners card (DETECTION ONLY) -- { slots (frameQuoinSlotsFor),
 *  curveEnds (the frame contour has a curve end: stone-slabs.js contourJoints, where QUOIN_PARAMS.curveEnds lays its stones) }.
 *  null with no frame contour. quoin-types.js quoinRowShown reads it. */
export function frameQuoinBoardFor(editor, settings, frameGeom) {
  const slots = frameQuoinSlotsFor(editor, settings, frameGeom);
  if (slots === null) return null;
  return { slots, curveEnds: contourJoints(frameGeom.primitives).some((jt) => jt.kind === 'curveEnd') };
}
/** The corner stones the frame's own bands lay (the engine's own count: contour-bands.js cornerCutsOnly) -- `pick` null: every
 *  band's corner a block at the pick's size (none: the frame corner slot's default), the slot test; `pick` a bundle: the stones
 *  THAT bundle lays (an oblong's long side, a size: a corner whose sides are shorter than the stone and a joint takes the mitre,
 *  primitive-ribbon.js buildBlockJoint). 0 with no own band; null with no frame contour. */
export function frameCornerStonesFor(editor, settings, frameGeom, pick = null) {
  const plan = frameCornerPlanFor(editor, settings, frameGeom, pick);
  return plan === null || plan === 0 ? plan : plan.cornerCuts;
}
/** The engine's corner plan behind frameCornerStonesFor (contour-bands.js cornerCutsOnly: { cornerCuts, fanCorners, curveEnds });
 *  0 with no own band, null with no frame contour. The slot test (frameQuoinSlotsFor) also counts its curveEnds: a curve end the
 *  bands run through takes the frame corner slot's stones (corners-row-curve-ends, Fred 2026-12-31). */
function frameCornerPlanFor(editor, settings, frameGeom, pick = null) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length) return null;
  const own = frameBandsOwn(settings);
  if (!own.length) return 0;
  const q = frameQuoinOf(settings), size = q && q.size > 0 ? q.size : QUOIN_SLOTS.frame_corner.sizeDefault;
  const bands = pick ? bandsWithQuoin(own, pick) : own.map((b) => ({ ...b, cornerStyle: 'block', quoinScale: size }));
  const { frame, seed, scale, bandFit, presetScale } = _layInput(editor, { ...settings, frameQuoin: null }, { ...frameGeom, bands });
  return bricksContourBands(frame.primitives, bands, { set: frame.set, seed, scale, bandFit, centredRuns: true, cornerCutsOnly: true, ...(frame.openBottom ? { openBottom: true } : {}),
    ...(pick ? { quoin: pick, ...(presetScale ? { presetScale } : {}) } : {}) });
}
/** The quoin system: what quoin-types.js quoinRisks reads for this board's frame -- its laid band stack's depth and joint at
 *  the frame's own set and size (contour-bands.js openStackDepth), and the 1.1 in unit a sizeless pick stands. */
export function frameQuoinRiskCtx(settings, laidStackIn = null) {
  const fs = elementSettings(settings || {}, 'frame'), set = resolvedSetFor(fs), scale = scaleFor(fs);
  // the stack the frame LAYS when the fit rule reduced it (frameLaidStackDepthFor: a narrow board drops / narrows bands,
  // and the corner stone is its size x that stack), else the declared one
  const stack = laidStackIn > 0 ? laidStackIn : openStackDepth(frameBandsOwn(settings), { set, scale }).depthIn;
  // (ornament-families: the motif the corner stones carry is the Ornaments' Blocks pick -- its minimum-size note reads it)
  const blocks = ornamentPickOf(settings && settings.frameOrnaments, 'blocks');
  return { stackDepth: stack, joint: scaledSet(set, scale).grout.widthIn, unitIn: brickSetById(3).brickLengthIn,
    motif: blocks && blocks.motif !== ORNAMENT_NONE ? blocks.motif : null };
}
/** Ornamental tiles (Fred 2026-12-28): the min-size notes for the LAID frame's ornaments (DETECTION ONLY, never a clamp) --
 *  each motif's smallest laid piece (ornaments.js ornamentSizeOf: a strip's height, a tile's side) under its measured minimum
 *  for the style it lays with says so (ornamentSizeNote). Read off the drawn pieces (the DOM: what was laid); [] none. */
export function frameOrnamentNotesFor(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  const least = new Map(); // `${id}|${profile}|${relief}` -> { id, profile, relief, size }
  node.querySelectorAll(`[${BRICK_ATTR}="frame"][${BRICK_ORNAMENT_ATTR}]`).forEach((n) => {
    let o = null;
    try { o = JSON.parse(n.getAttribute(BRICK_ORNAMENT_ATTR)); } catch (_) { o = null; }
    if (!o || !o.id) return;
    const polygon = (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => { const [x, y] = p.split(',').map(Number); return { x, y }; });
    if (polygon.length < 3) return;
    const key = `${o.id}|${o.profile || ''}|${o.relief || ''}`, size = ornamentSizeOf(polygon, o.id, o.up || null);
    const cur = least.get(key);
    if (!cur || size < cur.size) least.set(key, { id: o.id, profile: o.profile, relief: o.relief, size });
  });
  return [...least.values()].map((v) => ornamentSizeNote(v.id, v.size, { profile: v.profile, relief: v.relief })).filter(Boolean);
}
/** The quoin system: the risk notes for the board's Corners pick (DETECTION ONLY: a note under the picker, never a clamp).
 *  corners-form-audit (2026-12-31): `board` = what this frame's corners are, when read (frameQuoinSlotsFor; null = not read:
 *  the bundle against the declared stack, as before) -- { slots, stoneIn, cornersLaid }. On a frame whose every corner stone
 *  is an arch's springer slot the notes read THAT slot's bundle (slotQuoinOf: the look only) against the stone it lays
 *  (`stoneIn`, frameQuoinStoneInFor; 0 = not known, no size note): the springer does not follow `size` or the bands' stack
 *  (an arch frame's own stack is 0 -- the edge note fired on every arch board). `cornersLaid` = the corner stones the bands
 *  lay for this bundle (frameCornerStonesFor), read by the no-room note. */
export function frameQuoinRisksFor(settings, laidStackIn = null, board = null) {
  const ctx = frameQuoinRiskCtx(settings, laidStackIn);
  const slots = board && Array.isArray(board.slots) ? board.slots : null;
  if (slots && slots.length && !slots.includes('frame_corner')) {
    return quoinRisks(slotQuoinOf(slots[0], settings && settings.frameQuoin), { ...ctx, stoneIn: Number(board.stoneIn) || 0 });
  }
  return quoinRisks(frameQuoinOf(settings), { ...ctx, ...(slots && slots.includes('frame_corner') && Number.isFinite(board.cornersLaid) ? { cornersLaid: board.cornersLaid } : {}) });
}
/** corners-form-audit: the smallest quoin stone the frame LAID, read off the drawn pieces carrying a quoin look (the DOM: what
 *  was laid, as frameOrnamentNotesFor) -- quoin-types.js laidQuoinStoneIn; 0 = none drawn. */
export function frameQuoinStoneInFor(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return 0;
  const polys = [];
  node.querySelectorAll(`[${BRICK_ATTR}="frame"][${BRICK_QUOIN_LOOK_ATTR}]`).forEach((n) => {
    const polygon = (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => { const [x, y] = p.split(',').map(Number); return { x, y }; });
    if (polygon.length >= 3 && polygon.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) polys.push(polygon);
  });
  return laidQuoinStoneIn(polys);
}

/** T86 item 16e: the fan centre picker's icons -- a corner fan of a declared template, laid by the real engine with each
 *  choice and cropped to its biggest fan, apex at the centre (the fan Fred picked from: T18's 12-slice base fan at 1.25 in,
 *  a slightly heavier joint so it reads at 30 px). A new FAN_CENTRES entry gets its icon free. */
export const FAN_CENTRE_ICON = Object.freeze({
  templateId: 'template_18', board: Object.freeze({ widthIn: 7, heightIn: 9 }), halfIn: 0.75,
  brick: Object.freeze({ ...TOOL_MINI_BRICK, brickLengthIn: 1.25, grout: Object.freeze({ widthIn: 0.05 }) }),
});
const _fanCentreIcons = new Map();
export function fanCentreIconSvg(styleId, heightPx = 26) {
  const key = `${styleId}:${heightPx}`;
  if (_fanCentreIcons.has(key)) return _fanCentreIcons.get(key);
  const declared = _declaredIcon('fan', styleId, heightPx, heightPx);
  if (declared !== undefined) { _fanCentreIcons.set(key, declared); return declared; }
  _iconFallbacks.push(`fan ${key}`);
  let svg = null;
  try {
    const { templateId, board, halfIn, brick: s } = FAN_CENTRE_ICON;
    const sil = frameContourSilhouette({ defs: FRAME_DEFS, record: { templateId }, board }, 0, 0);
    const primitives = buildRibbonPrimitives(sil.primitives);
    const lay = (fanCentre) => generateBricks({
      boardOutline: [{ x: 0, y: 0 }, { x: board.widthIn, y: 0 }, { x: board.widthIn, y: board.heightIn }, { x: 0, y: board.heightIn }],
      set: resolvedSetFor(s), scale: scaleFor(s), suppression: 0, clumping: 0, seed: s.seed, skipWallFill: true, ...(fanCentre ? { fanCentre } : {}),
      frame: { primitives, bands: FRAME_PRESETS.single_soldier },
    }).frameBricks;
    const fan = fanGroups(lay(null)).sort((a, b) => b.slices.length - a.slices.length)[0];
    if (fan) {
      const bricks = lay(styleId === FAN_CENTRE_DEFAULT ? null : styleId), x0 = fan.apex.x - halfIn, y0 = fan.apex.y - halfIn, w = 2 * halfIn;
      const inView = (b) => b.polygon.some((p) => p.x > x0 && p.x < x0 + w && p.y > y0 && p.y < y0 + w);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${heightPx}" height="${heightPx}" viewBox="${+x0.toFixed(3)} ${+y0.toFixed(3)} ${+w.toFixed(3)} ${+w.toFixed(3)}" aria-hidden="true">`
        + `<rect x="${+x0.toFixed(3)}" y="${+y0.toFixed(3)}" width="${+w.toFixed(3)}" height="${+w.toFixed(3)}" fill="#efe6da"/>`
        + `<g fill="#b5533c">${bricks.filter((b) => inView(b) && !b.fanCentre).map((b) => _iconPolygon(b)).join('')}</g>`
        + `<g fill="#6f675d">${bricks.filter((b) => inView(b) && b.fanCentre).map((b) => _iconPolygon(b)).join('')}</g></svg>`;
    }
  } catch (_) {
    svg = null;
  }
  _fanCentreIcons.set(key, svg);
  return svg;
}
/** Item 33 (audit N10, Fred's long-list rule): a band PRESET's icon -- its band stack as laid, drawn in the declared
 *  PRESET_ICON_STYLE (Fred 2026-10-11: the L -- one corner + a run of band); None = a struck-through tile (the Wall grid's own 'none'). */
export function framePresetIconSvg(presetId, heightPx = 26) {
  const bands = FRAME_PRESETS[presetId];
  if (!bands) return null;
  if (!bands.length && !bands.arch) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${heightPx}" height="${heightPx}" viewBox="0 0 1 1" aria-hidden="true">`
      + `<rect width="1" height="1" fill="#efe6da"/><line x1="0.15" y1="0.85" x2="0.85" y2="0.15" stroke="#8a8078" stroke-width="0.06"/></svg>`;
  }
  const key = `${presetId}:${heightPx}`;
  if (_presetIcons.has(key)) return _presetIcons.get(key);
  const declared = _declaredIcon('preset', presetId, heightPx, heightPx);
  if (declared !== undefined) { _presetIcons.set(key, declared); return declared; }
  _iconFallbacks.push(`preset ${key}`);
  const svg = bands.arch ? _miniFrameSvg(_miniArch(presetId), heightPx) : _miniFrameSvg(_miniFrame(`preset:${PRESET_ICON_STYLE}:${presetId}`, bands, PRESET_ICON_STYLES[PRESET_ICON_STYLE]), heightPx);
  _presetIcons.set(key, svg);
  return svg;
}
const _presetIcons = new Map();
// Fred 2026-10-11: ONE preset icon (the L, PRESET_ICON_STYLE) at every size -- the tile is the icon, drawn bigger
export const framePresetTileSvg = (presetId, heightPx = 72) => framePresetIconSvg(presetId, heightPx);
// one argument only: it is passed straight to .map(), whose index must never reach the markup (a second
// `attrs` parameter once turned every pattern icon into `<polygon0 ...>` -- drawn as nothing, measured live)
const _iconPolygon = (b) => `<polygon points="${b.polygon.map((p) => `${+p.x.toFixed(3)},${+p.y.toFixed(3)}`).join(' ')}"/>`;

/** F35 item 15: a raised-accent preset's picker icon -- a stretcher wall laid by the real engine, with the
 *  bricks the preset's own rule raises (brick-accents.js accentedBrickIndices, the SAME rule the height
 *  mask applies) drawn dark with a drop shadow. The icon shows the preset's ZONE only (stretched to the
 *  whole icon), so the motif reads at icon size. A new ACCENT_PRESETS entry gets its icon for free. */
export const ACCENT_ICON_BOARD = Object.freeze({ widthIn: 3, heightIn: 1.5 });
const _accentIcons = new Map();
export function accentIconSvg(presetId, heightPx = 26, { sunk = false, bond = 'stretcher' } = {}) {
  // item 31: a preset id, or an ad-hoc preset object / an accent (a user tile) -- keyed by its content;
  // `bond` = the base pattern it is drawn on; `sunk` (item 32: a negative level) = the marked bricks drawn LOWER
  const key = `${typeof presetId === 'object' ? JSON.stringify(presetId) : presetId}:${heightPx}:${sunk ? 's' : 'r'}:${bond}`;
  if (_accentIcons.has(key)) return _accentIcons.get(key);
  const { widthIn: w, heightIn: h } = ACCENT_ICON_BOARD;
  const widthPx = Math.round((heightPx * w) / h);
  if (typeof presetId === 'string') { // a built-in preset: declared (a user tile is laid)
    const declared = _declaredIcon('accent', `${presetId}:${sunk ? 's' : 'r'}:${bond}`, widthPx, heightPx);
    if (declared !== undefined) { _accentIcons.set(key, declared); return declared; }
  }
  _iconFallbacks.push(`accent ${key}`);
  let svg = null;
  try {
    const accent = presetId && typeof presetId === 'object' && presetId.preset ? presetId : { preset: presetId };
    // item 31b / 31e: a tile at 1/2 or 1/4, or with its own custom bond, is drawn on the engine's own pieces
    const bricks = _iconBricks(ACCENT_ICON_BOARD, BRICK_PATTERNS[bond] ? bond : 'stretcher', 0.36, 0.03, accentLayInput(accent, ENGINE_OPTIONS));
    const raised = accentedBrickIndices(bricks, accent, { seed: 7, zone: [0, 1] });
    bricks.forEach((b, k) => { if (b.top) raised.add(k); }); // brick-turned-units: a panel's units are drawn raised
    const flat = bricks.filter((b, k) => !raised.has(k)).map((b) => _iconPolygon(b)).join('');
    const up = bricks.filter((b, k) => raised.has(k));
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${w} ${h}" aria-hidden="true">`
      + `<rect width="${w}" height="${h}" fill="#efe6da"/><g fill="#d07a5c">${flat}</g>`
      + (sunk
        // sunk: the marked bricks darker, an inner shadow on their top edge (they sit BELOW the wall)
        ? `<g fill="#5a2416">${up.map((b) => _iconPolygon(b)).join('')}</g>`
          + `<g fill="#1d0f0b" opacity="0.55" transform="translate(0 -0.035)">${up.map((b) => _iconPolygon(b)).join('')}</g>`
        : `<g fill="#2b1a14" transform="translate(0.04 0.04)">${up.map((b) => _iconPolygon(b)).join('')}</g>`
          + `<g fill="#8e2f1c">${up.map((b) => _iconPolygon(b)).join('')}</g>`) + '</svg>';
  } catch (_) {
    svg = null;
  }
  _accentIcons.set(key, svg);
  return svg;
}

/** F35 item 14: a pattern's current user-facing params (the panel's chips): each declared param's default, then the
 *  user's pick for THIS pattern (`settings.patternParams[pattern]`). The fill (fill-shape.js) resolves the same,
 *  plus the entry's pinned `fixed` ones. */
export function patternParamsFor(settings, pattern) {
  const def = BRICK_PATTERNS[pattern] || {};
  const defaults = Object.fromEntries(Object.entries(def.params || {}).filter(([, p]) => p && 'default' in p).map(([k, p]) => [k, p.default]));
  return { ...defaults, ...((settings && settings.patternParams && settings.patternParams[pattern]) || {}) };
}

function applyWallPattern(input, settings) {
  const pattern = settings.pattern;
  const def = pattern && BRICK_PATTERNS[pattern];
  if (!def) return;
  if (def.kind === 'none') {
    input.skipWallFill = true;
  } else if (def.kind === 'tile2d') {
    input.set = { ...input.set, layout: pattern };
    // brick type everywhere: a type the user picked over the pattern's own set (wallStoneSetId) lays its stones in its own
    // proportions (typeAspect); the pattern's picker icon (laid with Set 1, no pick) keeps the pattern's own look
    const own = brickSetById(input.set.id);
    if (def.typeAspect && settings.wallStoneSetId != null && own && own.id !== patternSetId(pattern) && own.brickLengthIn > 0 && own.brickHeightIn > 0) input.set.stoneAspect = own.brickHeightIn / own.brickLengthIn;
    // F35 item 14: the user's pick of the pattern's declared params (the fill adds the defaults + pinned ones)
    const picked = settings.patternParams && settings.patternParams[pattern];
    if (picked && Object.keys(picked).length) input.set.layoutParams = { ...picked };
  } else if (def.kind === 'rings') {
    input.wallRings = def.rings; // Concentric wall (Fred 2026-12-28): the declared WALL_RINGS spec, laid by core/bricks/wall-rings.js
  } else {
    input.zones = [{ pattern }];
    // brick type everywhere: a type the table lists for the bonds (Grey stone) lays courses of its faces, not its own layout
    // (a brick set's layout is 'bond' already; any other set keeps its own, as before: laysWallBond)
    if (input.set.layout !== 'bond' && laysWallBond(brickSetById(input.set.id) || input.set)) input.set = { ...input.set, layout: 'bond' };
  }
}

/** Wall + Frame (button-driven, no drag), unified: f3's own `generateBricks`
 *  composer (core/bricks/engine.js) already does "Frame then Wall, Wall
 *  fills the Frame's own interiorOutline" -- advisor review (turn 131):
 *  running them as two INDEPENDENT fills (Wall over the whole board, Frame
 *  drawn after) left Frame's band sitting on TOP of Wall's own bricks with
 *  no clipping between them. Using the one real composer instead of two
 *  separate calls means Wall is ALWAYS clipped to whatever the frame's true
 *  interior is (when a frame resolves), with no overlap, regardless of
 *  which button the user clicked. `frameGeom` is `{primitives, bands}`
 *  (main/brick-panel.js's own resolveFrameGeom) or null/undefined (no usable
 *  frame -- Wall alone fills the whole board, same as before Frame
 *  existed). F35 item 16: Frame bands no longer carry their own `set`
 *  override -- `scale` (derived from the ONE global brick length, below) is
 *  passed straight through to `generateBricks`, which already threads it to
 *  BOTH the Wall fill and the Frame bands identically (its own
 *  `frame.set || set` fallback picks the top-level `set` here, same as
 *  Wall), so every tool resolves the same brick length with no separate
 *  per-tool override left to keep in sync. */
/** Audit C1 (F35 item 16, Wall and Frame as their own tools): `kinds` = which element kinds this run
 *  LAYS -- only those are cleared and drawn; the others already on the canvas stay as they are. The
 *  composer still runs with the frame (when one resolves), so a Wall laid alone keeps the SAME
 *  frame-interior clip it always had. Default both = the original behaviour. */
export const BRICK_KINDS = ['wall', 'frame'];

/** F35 item 15: the Wall's generated brick nodes (DOM order) and their polygons, board inches. */
export function wallBrickNodes(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  return [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="wall"]`)];
}
const _nodePolygon = (n) => (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => {
  const [x, y] = p.split(',').map(Number);
  return { x, y };
});
export const wallBrickPolygons = (editor) => wallBrickNodes(editor).map((n) => ({ polygon: _nodePolygon(n) }));

/** F35 item 15: shows which Wall bricks the raised accent lifts -- an amber outline on each, from the SAME rule the
 *  height mask applies (brick-accents.js accentedBrickIndices). 2D only.
 *  F35 item 49 (Fred: "raised bricks get a yellow edge... in the 3D view"): the outline was a stroke ATTRIBUTE on the
 *  brick node, so it travelled with the drawing -- measured: 12 marked bricks = 12 "#ffc61a" in editor.save(), in the
 *  3D drape (core/preview/drape-svg.js colours an element stroke-first) and in the saved board. Now the node carries
 *  only the inert flag (ACCENT_FLAG_ATTR, stripped from Send / the download: layers.js BRICK_EDITOR_ONLY_ATTRS) and the
 *  outline is ONE CSS rule of the live page (ensureAccentOutlineStyle), which no serialized SVG carries. */
export const ACCENT_OUTLINE = Object.freeze({ color: '#ffc61a', widthIn: 0.05 }); // amber: reads against the photo's own dark joints
export const ACCENT_FLAG_ATTR = 'data-brick-accent';
const ACCENT_STYLE_ID = 'brickAccentOutlineStyle';
/** The live editor's outline rule (CSS px = SVG user units = inches here), injected once from ACCENT_OUTLINE. */
export function ensureAccentOutlineStyle(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.head || doc.getElementById(ACCENT_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = ACCENT_STYLE_ID;
  style.textContent = `[${ACCENT_FLAG_ATTR}="1"] { stroke: ${ACCENT_OUTLINE.color}; stroke-width: ${ACCENT_OUTLINE.widthIn}px; }`;
  doc.head.appendChild(style);
}
function _markAccent(n, on) {
  // a board saved before item 49 carries the old stroke attribute: it goes, whatever the mark
  if (n.getAttribute('stroke') === ACCENT_OUTLINE.color) { n.setAttribute('stroke', 'none'); n.removeAttribute('stroke-width'); }
  if (on) n.setAttribute(ACCENT_FLAG_ATTR, '1');
  else if (n.hasAttribute(ACCENT_FLAG_ATTR)) n.removeAttribute(ACCENT_FLAG_ATTR);
}
/** Per-element accents on RUNS (advisor): the same outline on the Frame bands' and the Brush strokes' accented
 *  bricks, from the SAME rule the mask applies (brick-accents.js accentedRunIndices on each run's own grid). */
export function syncRunAccentHighlight(editor, settings) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !settings) return 0;
  const seed = settings.seed || 1;
  ensureAccentOutlineStyle();
  const asRun = (n) => ({ polygon: _nodePolygon(n), row: Number(n.getAttribute('data-brick-row')) || 0, piece: Number(n.getAttribute('data-brick-piece')) || 0 });
  let count = 0;
  const apply = (nodes, acc) => {
    const on = accentedRunIndices(nodes.map(asRun), acc, { seed });
    nodes.forEach((n, k) => _markAccent(n, on.has(k)));
    count += on.size;
  };
  const frame = [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="frame"]`)];
  const bands = new Map();
  for (const n of frame) { const b = Number(n.getAttribute('data-brick-band')) || 0; if (!bands.has(b)) bands.set(b, []); bands.get(b).push(n); }
  for (const [b, nodes] of bands) apply(nodes, (settings.frameBandAccents || [])[b]);
  const strokes = new Map();
  for (const n of node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="brush"]`)) {
    const k = n.getAttribute(BRICK_OWNER_ATTR) || 'stroke';
    if (!strokes.has(k)) strokes.set(k, []);
    strokes.get(k).push(n);
  }
  for (const nodes of strokes.values()) apply(nodes, settings.brushAccent);
  return count;
}
/** item 31b: a drawn brick's engine mark ({ accentMarked } when the lay was cut, else {}) -- the height mask reads the same. */
export const markOf = (n) => (n.hasAttribute(ACCENT_MARK_ATTR) ? { accentMarked: n.getAttribute(ACCENT_MARK_ATTR) === '1' } : {});
export function syncAccentHighlight(editor, accent, seed) {
  const nodes = wallBrickNodes(editor);
  const raised = accentedBrickIndices(nodes.map((n) => ({ polygon: _nodePolygon(n), ...markOf(n) })), accent, { seed: seed || 1 });
  ensureAccentOutlineStyle();
  // brick-turned-units: a wall panel's units (a profiled top) are the accent's pieces too -- 2D only (the mask raises
  // nothing for a panel: its units stand at the relief rule's height)
  nodes.forEach((n, k) => { if (n.hasAttribute && n.hasAttribute(BRICK_TOP_PROFILE_ATTR)) raised.add(k); });
  nodes.forEach((n, k) => _markAccent(n, raised.has(k)));
  return raised.size;
}

/** Layer lock: the user-locked layer whose laid brick lies under `pt` (board inches), or null. The brick pickers (accent
 *  click, element Select) refuse a press there, saying why -- the same toast every locked edit shows. */
function lockedBrickLayerAt(editor, pt) {
  const root = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!root || !root.querySelectorAll || !pt) return null;
  for (const n of root.querySelectorAll(`[${BRICK_GEN_ATTR}="1"]`)) {
    if (!isOnUserLockedLayer(editor, n)) continue;
    if (pointInPolygon(pt.x, pt.y, _nodePolygon(n))) return layerById(editor, n.getAttribute('data-layer'));
  }
  return null;
}
function _refusedOnLockedBrick(editor, pt) {
  const layer = lockedBrickLayerAt(editor, pt);
  if (layer) toastLayerLocked(layer);
  return !!layer;
}

/** F35 item 15, Custom "Click bricks" (editor._currentMode === 'brickAccentClick'): a click hands its
 *  UNSNAPPED board point to editor._brickAccentClick (main/brick-panel.js), which toggles that brick. */
export const brickAccentClickHandler = {
  start(editor, pt, e) {
    const raw = e && typeof editor._getMousePoint === 'function' ? editor._getMousePoint(e) : pt;
    if (_refusedOnLockedBrick(editor, raw || pt)) return;
    if (typeof editor._brickAccentClick === 'function') editor._brickAccentClick(raw || pt);
  },
};

/** F35 item 22 slice 1 step 4, SELECT for brick elements (editor._currentMode === 'brickElementSelect'): a
 *  click hands its UNSNAPPED board point to editor._brickElementSelect (main/brick-panel.js). */
export const brickElementSelectHandler = {
  start(editor, pt, e) {
    const raw = e && typeof editor._getMousePoint === 'function' ? editor._getMousePoint(e) : pt;
    if (_refusedOnLockedBrick(editor, raw || pt)) return;
    if (typeof editor._brickElementSelect === 'function') editor._brickElementSelect(raw || pt);
  },
};

/** Fred 2026-10-11 (Select raises / lowers bricks), the Heights sub-tool (editor._currentMode === 'brickHeightPick'): a tap
 *  hands its board point to editor._brickHeightTap(pt); a drag draws a box and hands its corners to
 *  editor._brickHeightBox(region) (a region pick: the WHOLE bricks whose centroid lies in it). */
export const HEIGHT_BOX_MIN_IN = 0.15; // a drag shorter than this is a tap
export const HEIGHT_BOX_PREVIEW = Object.freeze({ color: '#1e88e5', fillOpacity: 0.1 });
export const brickHeightPickHandler = {
  start(editor, pt, e) {
    const raw = (e && typeof editor._getMousePoint === 'function' ? editor._getMousePoint(e) : null) || pt;
    editor._isDrawing = true; // the editor feeds update / finish only while a mode is drawing
    editor._heightBoxStart = { x: raw.x, y: raw.y };
    editor._heightBoxRect = null;
  },
  update(editor, pt) {
    const a = editor._heightBoxStart;
    if (!a) return;
    const raw = pt;
    if (Math.hypot(raw.x - a.x, raw.y - a.y) < HEIGHT_BOX_MIN_IN && !editor._heightBoxRect) return;
    const host = editor._highlightLayer || editor._sketchLayer;
    if (editor._heightBoxRect) { try { editor._heightBoxRect.remove(); } catch (_) { /* gone */ } }
    editor._heightBoxRect = host.rect(Math.abs(raw.x - a.x), Math.abs(raw.y - a.y)).move(Math.min(a.x, raw.x), Math.min(a.y, raw.y))
      .fill({ color: HEIGHT_BOX_PREVIEW.color, opacity: HEIGHT_BOX_PREVIEW.fillOpacity }).stroke({ color: HEIGHT_BOX_PREVIEW.color, width: 0.03 }).attr('pointer-events', 'none');
    editor._heightBoxEnd = { x: raw.x, y: raw.y };
  },
  finish(editor) {
    editor._isDrawing = false;
    const a = editor._heightBoxStart, b = editor._heightBoxEnd;
    const dragged = !!editor._heightBoxRect;
    if (editor._heightBoxRect) { try { editor._heightBoxRect.remove(); } catch (_) { /* gone */ } }
    editor._heightBoxRect = null; editor._heightBoxStart = null; editor._heightBoxEnd = null;
    if (!a) return;
    if (dragged && b && Math.hypot(b.x - a.x, b.y - a.y) >= HEIGHT_BOX_MIN_IN) {
      if (typeof editor._brickHeightBox === 'function') editor._brickHeightBox([{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]);
      return;
    }
    if (typeof editor._brickHeightTap === 'function') editor._brickHeightTap(a);
  },
};

/** Fred 2026-10-18 (mid-course blocks UI, mockup 1245), the Blocks sub-tool (editor._currentMode === 'brickBlocks'): a TAP hands
 *  its board point to editor._brickBlockTap(pt) -- the panel places a block there, or takes away the one under it. */
export const brickBlocksHandler = {
  start(editor, pt, e) {
    const raw = (e && typeof editor._getMousePoint === 'function' ? editor._getMousePoint(e) : null) || pt;
    if (typeof editor._brickBlockTap === 'function') editor._brickBlockTap({ x: raw.x, y: raw.y });
  },
};

/** Fred 2026-12-28, the REMOVE tool (editor._currentMode === 'brickRemove'): a tap hands its UNSNAPPED board point to
 *  editor._brickRemoveTap(pt) (main/brick-panel.js: the brick under it goes, or a removed spot's brick comes back). A brick
 *  on a locked layer refuses, saying why, as every brick picker does. */
export const brickRemoveHandler = {
  start(editor, pt, e) {
    const raw = (e && typeof editor._getMousePoint === 'function' ? editor._getMousePoint(e) : null) || pt;
    if (_refusedOnLockedBrick(editor, raw)) return;
    if (typeof editor._brickRemoveTap === 'function') editor._brickRemoveTap({ x: raw.x, y: raw.y });
  },
};
/** The brick kinds the Remove tool takes out (core/bricks/height-records.js REMOVAL_KINDS: Wall, Brick frame, Strokes). */
const REMOVABLE_SEL = ['wall', 'frame', 'brush'].map((k) => `[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="${k}"][data-brick-set]`).join(', ');
/** Every brick the removal records took out on the elements' last lays, by kind: { wall, frame, brush } of polygons (read off
 *  the grout nodes, GROUT_REMOVED_ATTR -- so a reload, Undo and the main app see the same). */
export function removedBrickPolygons(editor) {
  const out = { wall: [], frame: [], brush: [] };
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return out;
  for (const g of node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_REMOVED_ATTR}]`)) {
    const kind = g.getAttribute(GROUT_OF_ATTR);
    if (out[kind]) out[kind].push(..._removedOfNode(g));
  }
  return out;
}
/** The record points that took out the removed bricks, by kind ({ wall, frame, brush } of points; GROUT_REMOVED_BY_ATTR): a
 *  point snapped from a joint to its nearest brick counts as matched (core/bricks/height-records.js staleRemovals). */
export function removedBrickMatches(editor) {
  const out = { wall: [], frame: [], brush: [] };
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return out;
  for (const g of node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_REMOVED_BY_ATTR}]`)) {
    const kind = g.getAttribute(GROUT_OF_ATTR);
    if (out[kind]) for (const pts of _removedByOfNode(g)) out[kind].push(...(Array.isArray(pts) ? pts : []));
  }
  return out;
}
/** What a Remove tap at `pt` lands on: a laid brick ({ kind, polygon, removed: false }, the topmost), else a removed spot
 *  ({ kind, polygon, removed: true, layerId }), else null. */
export function removableAt(editor, pt) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !pt) return null;
  for (const n of [...node.querySelectorAll(REMOVABLE_SEL)].reverse()) {
    const polygon = _nodePolygon(n);
    if (polygon.length >= 3 && pointInPolygon(pt.x, pt.y, polygon)) return { kind: n.getAttribute(BRICK_ATTR), polygon, removed: false, layerId: n.getAttribute('data-layer') };
  }
  for (const g of [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_REMOVED_ATTR}]`)].reverse()) {
    const polys = _removedOfNode(g);
    const k = polys.findIndex((poly) => pointInPolygon(pt.x, pt.y, poly));
    if (k >= 0) return { kind: g.getAttribute(GROUT_OF_ATTR), polygon: polys[k], removed: true, by: _removedByOfNode(g)[k] || [], layerId: g.getAttribute('data-layer') };
  }
  return null;
}
/** The Remove tool's marks: each removed spot outlined (dashed) in the highlight layer, so a tap can bring it back; [] clears. */
export const REMOVED_SPOT_OUTLINE = Object.freeze({ color: '#d32f2f', widthIn: 0.03, dash: '0.08,0.06' });
export function showRemovedSpots(editor, polygons) {
  if (!editor) return 0;
  for (const h of editor._brickRemovedMarks || []) { try { h.remove(); } catch (_) { /* gone with a reload */ } }
  editor._brickRemovedMarks = [];
  if (!editor._highlightLayer) return 0;
  for (const poly of polygons || []) {
    editor._brickRemovedMarks.push(editor._highlightLayer.polygon(poly.map((p) => `${p.x},${p.y}`).join(' ')).fill('none')
      .stroke({ color: REMOVED_SPOT_OUTLINE.color, width: REMOVED_SPOT_OUTLINE.widthIn, dasharray: REMOVED_SPOT_OUTLINE.dash }).attr('pointer-events', 'none'));
  }
  return editor._brickRemovedMarks.length;
}

/** The id of the mid-course block whose laid piece lies under `pt` (board inches), or null. The engine lays a block as a Frame
 *  piece whose brick id is `block-<id>` (core/bricks/frame-blocks.js). */
export function frameBlockAt(editor, pt) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !pt) return null;
  for (const n of node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="frame"]`)) {
    const id = n.getAttribute('data-brick-id') || '';
    if (id.startsWith('block-') && pointInPolygon(pt.x, pt.y, _nodePolygon(n))) return id.slice('block-'.length);
  }
  return null;
}

/** Is a laid FRAME piece under `pt`? (A Blocks tap lands on the frame's own bricks -- Fred: "tap the frame's run".) */
export function frameBrickAt(editor, pt) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !pt) return false;
  for (const n of node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="frame"]`)) if (pointInPolygon(pt.x, pt.y, _nodePolygon(n))) return true;
  return false;
}

/** Marks each declared block on the canvas (a ring + its id) in the highlight layer; [] clears. */
export function showBlockMarks(editor, blocks) {
  if (!editor) return 0;
  for (const h of editor._brickBlockMarks || []) { try { h.remove(); } catch (_) { /* gone with a reload */ } }
  editor._brickBlockMarks = [];
  if (!editor._highlightLayer) return 0;
  for (const b of blocks || []) {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    const ring = editor._highlightLayer.circle(0.16).center(b.x, b.y).fill('none').stroke({ color: ELEMENT_SELECT_OUTLINE.color, width: 0.025 }).attr('pointer-events', 'none');
    editor._brickBlockMarks.push(ring);
    if (typeof editor._highlightLayer.text === 'function') {
      const label = editor._highlightLayer.text(String(b.id)).font({ size: 0.16 }).fill(ELEMENT_SELECT_OUTLINE.color).move(b.x + 0.1, b.y - 0.28).attr('pointer-events', 'none');
      editor._brickBlockMarks.push(label);
    }
  }
  return editor._brickBlockMarks.length;
}

/** Would the engine lay these blocks? The candidate lay's `blocksSkipped` ([{ id, why }]), from ONE engine pass over the frame with
 *  `blocks` declared -- nothing drawn, nothing cleared (the engine decides; the panel only asks before it writes a block). */
export function blocksRefusal(editor, settings, frameGeom, blocks) {
  if (!frameGeom || frameGeom.noFrameElement) return [];
  const geom = frameGeomForLay(editor, frameGeom, ['frame']);
  const input = _layInput(editor, { ...settings, frameBlocks: blocks }, geom);
  return generateBricks(input).blocksSkipped || [];
}

/** The Wall + Frame bricks of this lay as [{ polygon }] -- what the height records are matched against. */
export function heightPickBricks(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  // layer lock: a locked layer's bricks are never picked (their carve height stays as it is)
  return [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"]`)].filter((n) => BRICK_RECORD_KINDS[n.getAttribute(BRICK_ATTR)] && !isOnUserLockedLayer(editor, n)).map((n) => ({ polygon: _nodePolygon(n) }));
}

/** Outlines the picked bricks (indices into heightPickBricks) in the highlight layer; [] clears. */
export function showHeightPicks(editor, polygons) {
  if (!editor) return 0;
  for (const h of editor._brickHeightOutline || []) { try { h.remove(); } catch (_) { /* gone with a reload */ } }
  editor._brickHeightOutline = [];
  if (!editor._highlightLayer) return 0;
  for (const poly of polygons || []) {
    editor._brickHeightOutline.push(editor._highlightLayer.polygon(poly.map((p) => `${p.x},${p.y}`).join(' ')).fill({ color: ELEMENT_SELECT_OUTLINE.color, opacity: 0.18 })
      .stroke({ color: ELEMENT_SELECT_OUTLINE.color, width: ELEMENT_SELECT_OUTLINE.widthIn }).attr('pointer-events', 'none'));
  }
  return editor._brickHeightOutline.length;
}

/** The Wall/Frame ELEMENT whose brick lies under `pt` -- { id: its record's id, kind } -- or null. The topmost
 *  brick wins (the last drawn). Brush bricks are their own strokes' business (not a record kind). */
export function brickElementAt(editor, pt) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !pt) return null;
  const owned = [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_OWNER_ATTR}]`)].reverse();
  for (const n of owned) {
    const kind = n.getAttribute(BRICK_ATTR);
    if (!BRICK_RECORD_KINDS[kind] && kind !== 'brush') continue;
    if (!pointInPolygon(pt.x, pt.y, _nodePolygon(n))) continue;
    if (kind !== 'brush') return { id: n.getAttribute(BRICK_OWNER_ATTR), kind };
    // F35 item 36: a stroke's bricks are owned by `<element id>:<chain>`; the element is its spine
    const id = n.getAttribute(BRICK_OWNER_ATTR).split(':')[0];
    return { id, kind: strokeKindOf(brushStrokeSettings(editor, id)) };
  }
  // F35 item 55: no brick under the point -- a joint: the element whose grout region holds it (its Grout block)
  for (const g of groutNodes(editor).reverse()) {
    let region = [];
    try { region = JSON.parse(g.node.getAttribute(GROUT_REGION_ATTR) || '[]'); } catch { region = []; }
    const loops = region.flatMap((r) => [r.outer, ...(r.holes || [])]);
    if (pointOnGrout({ loops }, pt.x, pt.y)) return { id: g.id, kind: g.kind === 'brush' ? strokeKindOf(brushStrokeSettings(editor, g.id)) : g.kind, part: GROUT_KIND };
  }
  return null;
}

/** F35 item 36: a Brush stroke's own settings -- its spine's snapshot (every segment carries the same), or null. */
/** Fred 2026-12-27 ("can't find how to remove strokes"): stroke `id` deleted through the editor's ONE delete path -- its
 *  spines become the editor's selection and editor.deleteSelected removes them (one undo step; the commit re-lays the
 *  strokes, so its bricks and grout go, and the wall flows back). False when it has no spine. */
export function deleteBrushStroke(editor, id) {
  if (!editor || !editor._sketchLayer || typeof editor.deleteSelected !== 'function' || !id) return false;
  const els = editor._sketchLayer.children().toArray().filter((el) => el.attr(BRICK_ATTR) === SPINE_KIND && el.attr(BRICK_ELEMENT_ATTR) === id);
  if (!els.length) return false;
  editor._selectedElements = els;
  editor.deleteSelected();
  return true;
}
const _spinesOf = (editor, id) => [...editor._sketchLayer.node.querySelectorAll(`[${BRICK_ATTR}="${SPINE_KIND}"][${BRICK_ELEMENT_ATTR}="${id}"]`)];
export function brushStrokeSettings(editor, id) {
  const spine = editor && editor._sketchLayer && _spinesOf(editor, id)[0];
  return spine ? decodeBrickSettings(spine.getAttribute(BRICK_SETTINGS_ATTR)) : null;
}
/** A stroke drawn with the Raised brush carries its strokeOverrides (strokeMode + levelIn); a Brush stroke does not. */
export const strokeKindOf = (settings) => (settings && settings.strokeMode != null ? 'raisedBrush' : 'brush');
/** F35 item 36: give a stroke new settings (every segment of its spine) -- its bricks regenerate on the commit
 *  (regenerateOwnedBrickElements: the snapshot is in its fingerprint). One undo step; false when unchanged. */
export function restyleBrushStroke(editor, id, settings) {
  const spines = editor && editor._sketchLayer ? _spinesOf(editor, id) : [];
  // what the stroke IS stays its own (STROKE_OWN_FIELDS: its lay version, brick stroke or grout cut)
  const own = spines.length ? decodeBrickSettings(spines[0].getAttribute(BRICK_SETTINGS_ATTR)) || {} : {};
  const next = { ...settings };
  for (const k of STROKE_OWN_FIELDS) { if (own[k] === undefined) delete next[k]; else next[k] = own[k]; }
  const json = JSON.stringify(next);
  if (!spines.length || spines.every((s) => s.getAttribute(BRICK_SETTINGS_ATTR) === json)) return false;
  for (const s of spines) s.setAttribute(BRICK_SETTINGS_ATTR, json);
  commitEdit(editor);
  return true;
}

/** A6 (3D-panel audit; Fred: "single size"): the settings every drawn Brush / Raised stroke follows -- written
 *  into each stroke's snapshot when they change; its other settings stay its own. Its bricks regenerate on the next
 *  commit (the snapshot is in regenerateOwnedBrickElements' fingerprint). Returns how many spines changed (no commit).
 *  Seat E (advisor ruling, the per-element model): the SIZE -- since 2026-10-11 the BRUSH element's (per-pattern
 *  defaults; the caller passes it as brickLengthIn) -- every stroke follows; the
 *  SET is per element, so a stroke keeps its own -- except through the sidebar's quick Set, which applies to ALL elements
 *  (STROKE_FOLLOWS_QUICK_SET, passed as `keys` by that one control). Drafted by seat D (bb), A6_tool.diff.
 *  general-size (Fred 2027-01-01, "I dont want to decide per element"): + the board's ONE joint (`grout`: its width) and Uneven
 *  lengths (`rustic`) -- General's values, every stroke's (BOARD_LOOKS); the caller passes them resolved. */
export const STROKE_FOLLOWS_GLOBAL = Object.freeze(['brickLengthIn', 'rustic', 'grout']);
export const STROKE_FOLLOWS_QUICK_SET = Object.freeze(['setId']);
export function strokesFollowGlobals(editor, settings, keys = STROKE_FOLLOWS_GLOBAL) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll || !settings) return 0;
  let changed = 0;
  for (const s of node.querySelectorAll(`[${BRICK_ATTR}="${SPINE_KIND}"]`)) {
    const snap = decodeBrickSettings(s.getAttribute(BRICK_SETTINGS_ATTR));
    if (!snap || keys.every((k) => JSON.stringify(snap[k]) === JSON.stringify(settings[k]))) continue; // (a group, the joint: by value)
    for (const k of keys) snap[k] = settings[k];
    s.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify(snap));
    changed++;
  }
  return changed;
}

/** The selected element's outline: each of its bricks, outlined in the editor's HIGHLIGHT layer (the same
 *  overlay layers.js flashLayerGeometry uses) -- never in the drawing, so never saved, exported or hit. */
export const ELEMENT_SELECT_OUTLINE = Object.freeze({ color: '#1e88e5', widthIn: 0.04 });
export function showElementSelection(editor, elementId) {
  if (!editor) return 0;
  for (const h of editor._brickElementOutline || []) { try { h.remove(); } catch (_) { /* gone with a reload */ } }
  editor._brickElementOutline = [];
  const node = editor._sketchLayer && editor._sketchLayer.node;
  if (!elementId || !editor._highlightLayer || !node || !node.querySelectorAll) return 0;
  // a stroke's bricks are owned per chain (`<id>:<chain>`, F35 item 36)
  for (const n of node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_OWNER_ATTR}="${elementId}"], [${BRICK_GEN_ATTR}="1"][${BRICK_OWNER_ATTR}^="${elementId}:"]`)) {
    if (_isGrout(n)) continue; // item 55: the grout is not a brick to outline
    const outline = editor._highlightLayer.polygon(n.getAttribute('points') || '')
      .fill('none')
      .stroke({ color: ELEMENT_SELECT_OUTLINE.color, width: ELEMENT_SELECT_OUTLINE.widthIn })
      .attr('pointer-events', 'none');
    editor._brickElementOutline.push(outline);
  }
  return editor._brickElementOutline.length;
}

/** F35 item 20 (brush over wall, Fred / audit C10 option B: the wall flows AROUND a brush stroke): every
 *  brush brick on the canvas is an exclusion for the Wall fill -- `input.exclusions = [{polygon}]`, board
 *  inches, the signature agreed with seat B (d3, T86 item 13: the engine DROPS any wall piece overlapping
 *  an exclusion). Read straight off the DOM, same as the height mask does. */
/** T86 item 10: the Raised brush's GROUT-mode strokes as the engine's cuts -- each stroke's spine segments chained back
 *  into polylines (reconstructChains, as its bricks would be), [{ polyline }] each; the width is each element's own joint
 *  (the engine's default). The Wall / Frame lay passes them as `groutCut`; [] with none. */
export function groutCutPolylines(editor) {
  if (!editor || !editor._sketchLayer || typeof editor._sketchLayer.children !== 'function') return [];
  const byElement = new Map();
  for (const el of editor._sketchLayer.children().toArray()) {
    if (el.attr(BRICK_ATTR) !== SPINE_KIND) continue;
    const settings = decodeBrickSettings(el.attr(BRICK_SETTINGS_ATTR));
    if (!settings || settings.strokeMode !== 'grout') continue;
    const id = el.attr(BRICK_ELEMENT_ATTR);
    const [a, b] = pieceEnds(el);
    if (!byElement.has(id)) byElement.set(id, []);
    byElement.get(id).push({ a, b, stripeId: null, settings });
  }
  // a stroke of lay 2 (STROKE_LAY_RULES groutCut 'fine'): its path smoothed and its cut FINE (only the joint comes out)
  return [...byElement.values()].flatMap((segs) => reconstructChains(segs).map((c) => ({ ...c, fine: strokeLayRules(segs[0].settings).groutCut === 'fine' })))
    .filter((c) => c.points.length >= 2)
    .map((c) => (c.fine ? { polyline: smoothStrokePath(c.points), fine: true } : { polyline: c.points.map((p) => ({ x: p.x, y: p.y })) }));
}

/** Each drawn stroke's lay rules by its element id (STROKE_LAY_RULES, from its spines' frozen settings). */
function strokeRulesByElement(node) {
  const out = new Map();
  for (const el of node.querySelectorAll(`[${BRICK_ATTR}="${SPINE_KIND}"]`)) {
    const id = el.getAttribute(BRICK_ELEMENT_ATTR);
    if (id && !out.has(id)) out.set(id, strokeLayRules(decodeBrickSettings(el.getAttribute(BRICK_SETTINGS_ATTR))));
  }
  return out;
}
/** The wall's exclusions from the strokes (STROKE_LAY_RULES wallCut): a stroke of lay 1 gives each of its bricks (the wall
 *  cut round each, its pieces under the layout's quarter floor dropped -- as every saved stroke always did); a stroke of
 *  lay 2 gives its FOOTPRINT, its grout region (its bricks + their joints), a FINE exclusion: every wall piece outside it
 *  stays, down to the fine floor (core/bricks/library.js FINE_CUT_FRACTION). */
export function brushExclusions(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return [];
  const rules = strokeRulesByElement(node);
  const footprint = (owner) => (rules.get(String(owner || '').split(':')[0]) || {}).wallCut === 'footprint';
  const bricks = [...node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="brush"]`)]
    .filter((n) => !footprint(n.getAttribute(BRICK_OWNER_ATTR)))
    .map((n) => ({
      polygon: (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => {
        const [x, y] = p.split(',').map(Number);
        return { x, y };
      }),
    })).filter((e) => e.polygon.length >= 3);
  const footprints = [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="brush"]`)]
    .filter((g) => footprint(g.getAttribute(BRICK_OWNER_ATTR)))
    .flatMap((g) => { try { return JSON.parse(g.getAttribute(GROUT_REGION_ATTR) || '[]'); } catch { return []; } })
    .filter((r) => r && Array.isArray(r.outer) && r.outer.length >= 3)
    .map((r) => ({ polygon: r.outer, fine: true }));
  // Fred 2026-12-28 (the Remove tool): a lay-1 stroke's REMOVED bricks still keep the wall out (the spot carves as bare
  // ground, never fills with wall); a lay-2 stroke's footprint already covers them. None on every board before.
  const removed = [...node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="brush"][${GROUT_REMOVED_ATTR}]`)]
    .filter((g) => !footprint(g.getAttribute(BRICK_OWNER_ATTR))).flatMap(_removedOfNode).map((polygon) => ({ polygon }));
  return removed.length ? [...bricks, ...footprints, ...removed] : [...bricks, ...footprints];
}

/** STUB until the engine honours `input.exclusions` (it then returns `exclusionsApplied: true` and this
 *  is skipped): drop every wall piece that OVERLAPS an exclusion -- the SAME test seat B declared for the
 *  engine (d3: "edges crossing OR either shape containing a vertex of the other"), so the stub and the
 *  engine agree on what goes. (A centroid-only test was tried first and MEASURED wrong live: a wall row
 *  whose centres sat 0.02 in outside a brush stroke stayed, visibly overlapping it.) Exported for tests. */
function _segmentsCross(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0;
}
export function polygonsOverlap(p, q) {
  if (p.some((v) => pointInPolygon(v.x, v.y, q)) || q.some((v) => pointInPolygon(v.x, v.y, p))) return true;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    for (let j = 0; j < q.length; j++) {
      if (_segmentsCross(a, b, q[j], q[(j + 1) % q.length])) return true;
    }
  }
  return false;
}
/** Item 9: the window surround's grout region -- the ring its pieces cover: their bounding rect (the engine lays the stack
 *  inward from a rect) around the window's own outer rect (the opening, no grout). Exported for tests. */
export function surroundRing(pieces, rect) {
  const pts = pieces.flatMap((b) => b.polygon);
  const box = { x1: Math.min(...pts.map((p) => p.x)), y1: Math.min(...pts.map((p) => p.y)), x2: Math.max(...pts.map((p) => p.x)), y2: Math.max(...pts.map((p) => p.y)) };
  const poly = (r) => [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y1 }, { x: r.x2, y: r.y2 }, { x: r.x1, y: r.y2 }];
  return { outer: poly(box), holes: [poly(rect)] };
}
export function dropExcludedWallBricks(bricks, exclusions) {
  if (!exclusions || !exclusions.length) return bricks;
  return bricks.filter((b) => !exclusions.some((e) => polygonsOverlap(b.polygon, e.polygon)));
}

/** The generateBricks input for a lay with these settings (the Wall's own pattern / set / rustic / rotation; the
 *  frame, when given, also bounds the wall). */
function _layInput(editor, settings, frameGeom) {
  // F35 item 23: each element is laid with its OWN set (elementSettings); size + grout stay global
  const wallSettings = elementSettings(settings, 'wall');
  const frameSettings = elementSettings(settings, 'frame');
  const input = {
    boardOutline: boardPolygon(editor),
    set: resolvedSetFor(wallSettings),
    scale: scaleFor(wallSettings),
    // Missing bricks / Clumping / Crumble top bias are not read: bricks-ui-cleanup item 10 (2027-01-01, the advisor: no control sets
    // them any more, so a hidden saved value must not keep crumbling the carve) -- the new-board values, always
    ...RETIRED_CRUMBLE, topBias: TOP_BIAS_DEFAULT,
    seed: settings.seed,
  };
  // brick frame redo (Fred 2026-12-26, "Share of Max Height"): relief as a share of the board's Max Height -- sent only on
  // a board laid by the share rule (a saved board reads 'absolute', MIGRATIONS 'relief-share-legacy': the lay byte-identical)
  // (the Height's size, whatever its sign: bricks-ui-cleanup item 14 -- a carved board lays the raised board's bricks)
  if (reliefRuleOf(settings) === 'share' && brickHeightIn(settings) > 0) input.reliefShareOfIn = brickHeightIn(settings);
  if (reliefRuleOf(settings) === 'ratio' && brickHeightIn(settings) > 0) input.reliefRatioOfIn = brickHeightIn(settings); // brick-relief-ratio
  // settings-overlap: the board's ONE Accent lift -- sent only once the user set it (absent = the rule's step, byte-identical)
  if (accentLiftOf(settings).own) input.accentLiftIn = settings.accentLiftIn;
  // board size Scale to fit: the factor the preset-declared inches lay at (the arch's stones, the inset surround's bands; the
  // frame's own bands carry it already, frameBandsOf) -- sent only off 1 (absent = every saved board, the lay byte-identical)
  if (presetScaleOf(settings) !== PRESET_SCALE_DEFAULT) input.presetScale = presetScaleOf(settings);
  // item 9: the inset window's surround -- sent only while on (off = the lay byte-identical). The frame's crumble (suppressFrame /
  // frameSuppression) is never sent: bricks-ui-cleanup item 10 (2027-01-01, the advisor: a hidden value the user can't see or change must not keep changing the carve) -- its row went, so a saved board's crumble is inert (kept, not rewritten)
  const surround = windowSurroundOf(settings);
  if (frameGeom && frameGeom.insetRect && surround.preset !== SURROUND_NONE) input.insetSurround = { rect: frameGeom.insetRect, preset: surround.preset, corner: surround.corner };
  // 2026-10-11: the frame preset's arch (library.js withArch) -- part of the Frame element, like the surround: no Frame
  // element (frameGeomForLay emptied its bands), no arch; a preset without one = absent, the lay byte-identical
  const arch = frameArchOf(settings);
  if (arch && frameGeom && frameGeom.primitives && !frameGeom.noFrameElement) input.arch = { spec: arch };
  // the engine applies ONE `scale` (the Wall's) to the frame's set too -- so the frame's set goes in pre-scaled
  // by its own scale over the Wall's (the engine's own scaledSet): its bricks / stones keep the global size
  if (frameGeom) input.frame = { ...frameGeom, set: scaledSet(resolvedSetFor(frameSettings), scaleFor(frameSettings) / input.scale) };
  // Fred 2026-12-27 (portal look): the Brick frame's Bottom edge off -- sent only then (on / absent = the lay byte-identical)
  if (frameGeom && !frameGeom.noFrameElement && !frameBottomEdgeOf(settings)) {
    input.frame.openBottom = true;
    if (frameSillsOf(settings)) input.frame.sills = true; // + a sill block at the foot of each side (sent only when on)
    // + its Sill size (sill-size, Fred 2026-12-31) -- sent only with Sills on and a value (absent: each sill's own size)
    if (frameSillsOf(settings) && frameSillSizeOf(settings)) input.frame.sillSizeIn = frameSillSizeOf(settings);
  }
  // Fred 2026-10-15: the Frame's mid-course blocks (core/bricks/frame-blocks.js) -- sent only when there are some (none = the lay
  // byte-identical); no Frame element, none
  if (frameGeom && !frameGeom.noFrameElement && Array.isArray(settings.frameBlocks) && settings.frameBlocks.length) input.frame.blocks = settings.frameBlocks;
  // Fred 2026-12-28: the Brick frame's Uneven lengths (the board's one since general-size) -- sent only > 0 and on a preset that
  // takes it (library.js frameTakesUnevenLengths); 0 = the lay byte-identical
  const frameUneven = unevenLengthsOf(settings);
  if (frameUneven > 0 && frameGeom && !frameGeom.noFrameElement && frameTakesUnevenLengths(frameGeom.bands, frameArchOf(settings))) input.frame.unevenLengths = frameUneven;
  // the quoin system (Fred 2026-12-28): the Corners pick's bundle (core/bricks/quoin-types.js) -- the corner stones' shape, chain,
  // look and relief; the arch head's springers stand it too. None (absent) = unsent, the lay byte-identical
  const quoin = frameGeom && !frameGeom.noFrameElement ? frameQuoinOf(settings) : null;
  if (quoin) { input.frame.quoin = quoin; if (input.arch) input.arch.quoin = quoin; }
  // curve-end-wider (Fred 2026-12-31): the curve-end stones' rule (core/bricks/stone-slabs.js CURVE_END_STONE_RULES) -- every
  // board, saved ones too (Fred: "saved boards, I don't care, stop trying to save them")
  if (frameGeom && !frameGeom.noFrameElement) { input.frame.curveEndStones = CURVE_END_STONE_RULE; if (input.arch) input.arch.curveEndStones = CURVE_END_STONE_RULE; }
  // ornament-families (Fred 2026-12-31): the stone families' picks (Blocks, Curve stones, Bands) -- sent only when one is set
  const ornaments = frameGeom && !frameGeom.noFrameElement ? frameOrnamentsOf(settings) : null;
  if (ornaments) input.frame.ornaments = ornaments;
  // T86 item 16e: the frame's fan centre -- sent only off the default (Needle = absent = the lay byte-identical)
  if (frameGeom && frameFanCentreOf(settings) !== FAN_CENTRE_DEFAULT) input.fanCentre = frameFanCentreOf(settings);
  applyWallPattern(input, wallSettings);
  // F35 item 21: the fieldstone layout's share of large stones (d3's T86 item 17 reads it; inert until then)
  if (wallLayoutFor(settings) === 'fieldstone') input.largeStones = Number.isFinite(settings.largeStones) ? settings.largeStones : 0.5;
  // F35 item 29 (a): the Wall's Rustic amount, for a running bond only (0 = absent = today's clean coursing)
  const rustic = unevenLengthsOf(settings); // (the board's one Uneven lengths, general-size)
  if (rustic > 0 && isRunningBond(settings.pattern)) input.rustic = rustic;
  // T86 item 10: the Raised brush's grout-mode strokes cut joints through the laid Wall / Frame (none = absent = as before)
  const cuts = groutCutPolylines(editor);
  if (cuts.length) input.groutCut = cuts;
  // F35 item 13: the Wall pattern's rotation (wall only; 0 = absent = today's lay, byte-identical)
  const rotationDeg = Number(settings.wallRotationDeg) || 0;
  if (rotationDeg) input.rotationDeg = rotationDeg;
  // F35 item 31b / 31e: what the Wall accent adds -- accentCuts (a tile at 1/2 or 1/4 brick, or a custom bond: the engine
  // cuts + marks the pieces) and customBond (the tile's own bond); a whole-brick tile on a built-in bond adds nothing
  Object.assign(input, accentLayInput(settings.accent, ENGINE_OPTIONS));
  return input;
}

/** Item 9: the lay input, exported for tests (what the engine is asked for these settings). */
export const brickLayInput = (editor, settings, frameGeom) => _layInput(editor, settings, frameGeom);

/** Item 74b: which corner choices change the frame these settings lay -- core/bricks frameCornerEffect on the SAME
 *  input a lay builds (the frame's own set and scale, the fit rule); null with no frame contour to lay along. */
export function frameCornerEffectFor(editor, settings, frameGeom) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length) return null;
  const { frame, seed, scale, bandFit } = _layInput(editor, settings, frameGeom);
  return frameCornerEffect(frame.primitives, frame.bands || [], { set: frame.set, seed, scale, bandFit, ...(frame.openBottom ? { openBottom: true } : {}) });
}

/** Brick frame redo (Fred 2026-12-26: a preset's band count lays or the card says why; the arch lays or says why) --
 *  DETECTION only: what frame preset `presetId` (with its own bands: no per-band edits) would lay on this board at these
 *  settings, read from the same plan a lay builds (the fit rule's bandsReduced; the arch's own fit, arch-surround.js
 *  layArch). { requested, kept, archFit } -- null with no frame contour. Nothing here changes a lay. */
export function frameOptionFitFor(editor, settings, frameGeom, presetId) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length || !FRAME_PRESETS[presetId]) return null;
  const s = { ...settings, frameBandPreset: presetId, frameBandPatterns: [], frameBandRows: [], frameCorner: null };
  const bands = frameBandsOf(s);
  const { frame, seed, scale, bandFit, presetScale } = _layInput(editor, s, { ...frameGeom, bands });
  const plan = bricksContourBands(frame.primitives, bands, { set: frame.set, seed, scale, bandFit, centredRuns: true, planOnly: true, ...(frame.openBottom ? { openBottom: true } : {}), ...(presetScale ? { presetScale } : {}) });
  const out = { requested: bands.length, kept: plan.bandsReduced ? plan.bandsReduced.kept : bands.length, archFit: null };
  const arch = frameArchOf(s);
  if (arch) { const a = layArch(arch, frame.primitives, bands, { set: frame.set, seed, scale, ...(presetScale ? { presetScale } : {}), ...(frame.openBottom ? { openBottom: true, ...(frame.sills ? { sills: true, ...(frame.sillSizeIn > 0 ? { sillSizeIn: frame.sillSizeIn } : {}) } : {}) } : {}) }); out.archFit = (a && a.fit) || (a ? null : 'archTooNarrow'); }
  return out;
}
/** Ornament fit follow-up (Fred 2026-12-28): the depth of the band stack the frame LAYS on this board when the fit rule
 *  reduced it (a narrow board drops / narrows bands: contour-bands.js bandsReduced -- the stack the lay sizes its corner
 *  stones from), or null = it lays the declared stack. DETECTION ONLY (the corner notes read it): a plan, nothing laid. */
export function frameLaidStackDepthFor(editor, settings, frameGeom) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length) return null;
  const bands = frameBandsOf(settings);
  const { frame, seed, scale, bandFit, presetScale } = _layInput(editor, settings, { ...frameGeom, bands });
  const plan = bricksContourBands(frame.primitives, bands, { set: frame.set, seed, scale, bandFit, centredRuns: true, planOnly: true, ...(frame.openBottom ? { openBottom: true } : {}), ...(presetScale ? { presetScale } : {}) });
  return plan.bandsReduced && plan.bandsReduced.depthIn > 0 ? plan.bandsReduced.depthIn : null;
}
/** Brick frame redo (Edit bands): band `i`'s courses as the Frame card shows them -- the user's frameBandRows[i], else
 *  the count the band lays at the frame's own set and size (its declared rows, or its depth in whole courses). */
export function frameBandRowsShown(settings, i) {
  const own = frameBandRowsOf(settings, i);
  if (own) return own;
  const fs = elementSettings(settings || {}, 'frame');
  const rows = plannedBandRows(frameBandsOf(settings), { set: resolvedSetFor(fs), scale: scaleFor(fs) });
  return rows[i] || null;
}

/** T86 item 16e: whether the frame these settings lay has a corner FAN (a fan centre choice acts on it) -- core/bricks
 *  frameHasFan on the SAME input a lay builds; null with no frame contour to lay along. */
export function frameHasFanFor(editor, settings, frameGeom) {
  if (!frameGeom || !frameGeom.primitives || !frameGeom.primitives.length) return null;
  const { frame, seed, scale, bandFit } = _layInput(editor, settings, frameGeom);
  return frameHasFan(frame.primitives, frame.bands || [], { set: frame.set, seed, scale, bandFit, ...(frame.openBottom ? { openBottom: true } : {}) });
}

/** F35 item 22 slice 2: the settings a painted area is laid with -- the SELECTED area (editor._brickWallAreaId,
 *  main/brick-panel.js) takes the section's current ones (it is the one being edited), every other area its own
 *  snapshot's WALL_AREA_FIELDS over the shared settings. */
export const wallAreaSettings = (editor, area, settings) =>
  (editor && area.id === editor._brickWallAreaId ? settings : withWallFields(settings, area.settings));

/** F35 item 42 (Fred: "I don't always use frames"): the frame's BANDS bound the wall only when there is a Frame element
 *  (laid now, or already on the board); with none, the wall fills the frame's contour itself -- the template's outer edge,
 *  the board rectangle for template None -- with no band reserve. Measured before: T18 7x10, 0.75 in, Wall only, no Frame
 *  element: the wall spanned x 1.00-6.00, y 1.00-7.99 (the preset's Soldier band depth kept clear on every side). */
export function frameGeomForLay(editor, frameGeom, kinds = BRICK_KINDS) {
  if (!frameGeom) return frameGeom;
  const frameElement = kinds.includes('frame') || !!brickRecordNode(editor, 'frame');
  // item 9: the window surround is part of the Frame element too -- no Frame, no surround (and no wall cut around it)
  // `noFrameElement`: said, not inferred from the bands -- a preset may have no bands of its own (Arch + keystone)
  return frameElement ? frameGeom : { ...frameGeom, bands: [], insetRect: null, noFrameElement: true };
}

/** Layer lock (Fred 2026-10-18): the kinds of `kinds` a lay may touch -- a Wall / Frame whose element sits on a user-locked
 *  layer (its record's; a wall area's own layer too) is left exactly as it is, and the lay says so, naming the layer.
 *  A read-only lookup: it never creates a kind layer. */
export function layableKinds(editor, kinds = BRICK_KINDS) {
  const left = [];
  const ok = kinds.filter((k) => {
    const own = [layerOfElement(editor, k), ...(k === 'wall' ? wallAreaRecords(editor).map((a) => a.layer) : [])].filter(isUserLocked);
    for (const l of own) if (!left.includes(l)) left.push(l);
    return !own.length;
  });
  if (left.length) toastLayersLeftAsIs(left);
  return ok;
}

function _generateAndDraw(editor, settings, frameGeom, kinds = BRICK_KINDS) {
  kinds = layableKinds(editor, kinds);
  if (!kinds.length) return { wallCount: 0, frameCount: 0, bandsReduced: null };
  frameGeom = frameGeomForLay(editor, frameGeom, kinds); // item 42
  // item 22 slice 3: each element on its own layer (its record's; a new one on the active layer)
  // item 64: only the kinds laid NOW resolve a layer (resolving creates a kind layer: never on a mere lookup -- measured: a
  // Wall-only lay had created an empty "Frame" layer)
  const layerOf = Object.fromEntries(kinds.map((k) => [k, elementLayer(editor, k)]));
  const wallSettings = elementSettings(settings, 'wall');
  const frameSettings = elementSettings(settings, 'frame');
  const input = _layInput(editor, settings, frameGeom);
  const exclusions = kinds.includes('wall') ? brushExclusions(editor) : [];
  if (exclusions.length) input.exclusions = exclusions;
  // slice 2: once any area is painted only the areas get bricks -- each its own engine call (its own settings,
  // its strokes as wallRegion, every NEWER area's strokes as minus: newest wins, the older wall flows around it).
  // T86 18c: laid NEWEST first; each older area also gets the newer areas' laid bricks as DROP exclusions (a brick
  // touching one is dropped, never cut), so two areas with different patterns never overlap
  const areas = kinds.includes('wall') ? wallAreaRecords(editor) : [];
  if (areas.length) input.skipWallFill = true;

  // Turn 195: the engine runs BEFORE anything is cleared -- if it throws, the bricks already on the
  // canvas stay exactly as they were (the caller reports the failure).
  const result = generateBricks(input);
  const bricks = result.exclusionsApplied ? result.bricks : dropExcludedWallBricks(result.bricks, exclusions);
  // item 9: the window surround's pieces are FRAME pieces (its layer, record, mask, select); `ring` = its footprint
  const surroundBricks = result.surroundBricks || [];
  const archBricks = result.archBricks || []; // 2026-10-11: the arch's pieces are frame pieces too
  const frameBricks = surroundBricks.length || archBricks.length ? [...result.frameBricks, ...surroundBricks, ...archBricks] : result.frameBricks;
  // the arch's footprint (arch-surround.js region: the rings' band round the opening + the hood's span), tagged 'arch'
  const archRegion = result.archRegion ? result.archRegion.map((r) => ({ ...r, part: 'arch' })) : null;
  const ring = surroundBricks.length ? surroundRing(surroundBricks, input.insetSurround.rect) : null;
  const areaLays = [];
  for (let i = areas.length - 1; i >= 0; i--) {
    const area = areas[i];
    const s = wallAreaSettings(editor, area, settings);
    const ai = _layInput(editor, s, frameGeom);
    const newer = areaLays.flatMap((l) => l.bricks.map((b) => ({ polygon: b.polygon, drop: true })));
    if (exclusions.length || newer.length) ai.exclusions = [...exclusions, ...newer];
    ai.wallRegion = { strokes: area.strokes, minus: areas.slice(i + 1).flatMap((a) => a.strokes) };
    const r = generateBricks(ai);
    areaLays.unshift({ area, settings: s, bricks: r.exclusionsApplied ? r.bricks : dropExcludedWallBricks(r.bricks, ai.exclusions || []) });
  }
  for (const kind of kinds) clearGenerated(editor, kind);
  const lays = (kind) => kinds.includes(kind);
  for (const kind of kinds) applyBrickLayerTooling(layerOf[kind], settings);
  const owner = (kind) => ensureBrickRecord(editor, layerOf[kind], kind); // item 22: the element that lays them
  // Fred 2026-12-28 (the Remove tool): the bricks the removal records take out are not drawn -- matched on THIS lay
  // (core/bricks/height-records.js splitRemoved), after every exclusion and drop above, so nothing else lays differently.
  // Their polygons ride on the element's grout node (its joint keeps the hole). No record = the same arrays, as before.
  // a point in a joint (a size change) takes out the nearest brick within one joint width of it (the element's own joint)
  const removedPolys = (split) => split.removed.map((b) => b.polygon);
  const frameSplit = splitRemoved(frameBricks, settings.removals, 'frame', groutWidthOf(settings));
  const wallSplit = splitRemoved(bricks, settings.removals, 'wall', groutWidthOf(settings));
  // ornament-families: the frame's and the arch's pieces carry their role (the window surround's are its own element's)
  const surroundSet = surroundBricks.length ? new Set(surroundBricks) : null;
  const roleOf = (b) => (surroundSet && surroundSet.has(b) ? null : ornamentRoleOf(b));
  if (lays('frame')) drawBricks(editor, layerOf.frame, frameSplit.kept, 'frame', frameSettings.setId, settings.seed, brickHeightIn(settings), owner('frame'), roleOf);
  if (lays('wall') && !areas.length) drawBricks(editor, layerOf.wall, wallSplit.kept, 'wall', wallSettings.setId, settings.seed, brickHeightIn(settings), owner('wall'));
  const areaRemoved = new Map();
  for (const { area, settings: s, bricks: ab } of areaLays) {
    const layer = area.layer || layerOf.wall;
    applyBrickLayerTooling(layer, s);
    const split = splitRemoved(ab, settings.removals, 'wall', groutWidthOf(s));
    areaRemoved.set(area, split);
    drawBricks(editor, layer, split.kept, 'wall', elementSettings(s, 'wall').setId, settings.seed, brickHeightIn(settings), area.id);
  }
  // F35 item 55: each laid element's grout, once every brick is drawn (an area's cutouts are its neighbours' bricks)
  const interior = result.interiorOutline && result.interiorOutline.length >= 3 ? result.interiorOutline : boardPolygon(editor);
  if (lays('frame') && frameBricks.length && frameGeom && frameGeom.primitives && frameGeom.primitives.length) {
    const outer = primitivesOutline(frameGeom.primitives);
    // the band ring only when there are bands (Arch + keystone has none: the arch starts at the frame's edge)
    const bandRing = frameGeom.bands && frameGeom.bands.length ? [{ outer, holes: [interior] }] : [];
    drawElementGrout(editor, layerOf.frame, 'frame', owner('frame'), [...bandRing, ...(ring ? [ring] : []), ...(archRegion || [])], settings, removedPolys(frameSplit), frameSplit.by);
  }
  // the wall around the arch, and the wall in its opening
  // with the Frame's arch the wall is its opening only (the arch fills the rest of the interior)
  if (lays('wall') && !areas.length && bricks.length) drawElementGrout(editor, layerOf.wall, 'wall', owner('wall'), result.archOpening ? [{ outer: result.archOpening, holes: [] }] : [{ outer: interior, holes: ring ? [ring.outer] : [] }], settings, removedPolys(wallSplit), wallSplit.by);
  areas.forEach((area, i) => {
    const lay = areaLays.find((l) => l.area === area);
    if (!lay || !lay.bricks.length) return;
    const region = _wallAreaRegion({ ...area, minus: areas.slice(i + 1).flatMap((a) => a.strokes) }, lay.settings, interior);
    const split = areaRemoved.get(area);
    drawElementGrout(editor, area.layer || layerOf.wall, 'wall', area.id, region, settings, split ? removedPolys(split) : null, split ? split.by : null);
  });
  if (lays('wall')) syncAccentHighlight(editor, settings.accent, settings.seed);
  if (lays('frame')) syncRunAccentHighlight(editor, settings); // per-band accents
  // F35 item 35: the engine's band-fit note (T86 item 28) when the Frame's stack was reduced to fit the board
  const wallCount = !lays('wall') ? 0 : areas.length ? areaLays.reduce((n, l) => n + l.bricks.length, 0) : bricks.length;
  return { wallCount, frameCount: lays('frame') ? frameBricks.length : 0, ...(lays('frame') ? { frameAccents: frameLaidAccents(frameSplit.kept) } : {}),
    bandsReduced: lays('frame') ? (result.bandsReduced || null) : null, ...(lays('frame') && result.archFit ? { archFit: result.archFit } : {}),
    ...(lays('frame') && result.blocksSkipped ? { blocksSkipped: result.blocksSkipped } : {}) }; // mid-course blocks that placed nothing
}

/** `laidKey` (audit B1-B3): the caller's key for the settings this run lays. Item 22 step 3: it is stamped on
 *  each LAID element's record (BRICK_LAID_ATTR) BEFORE the undo commit, so every undo snapshot, the saved
 *  drawing and Cancel's restored document all carry the key of the bricks they hold. */
export function runBricks(editor, settings, frameGeom, { laidKey, kinds, amend } = {}) {
  const reads = seedReads(); // bricks-ui-cleanup item 1: did this lay (every element, stroke and accent it draws) read the seed?
  const counts = perfStage('lay:generateDraw', () => _generateAndDraw(editor, settings, frameGeom, kinds));
  if (counts && typeof counts === 'object') counts.seedUsed = seedReads() !== reads;
  kinds = layableKinds(editor, kinds); // a locked kind was not laid: its record is left as it is
  // item 22: each laid element's record keeps the settings it was laid with (its own, per element) and, from a
  // committed lay, the key of them (step 3). The record itself is what makes the element exist (audit B1: a Wall
  // the bands squeezed to zero bricks keeps its record, so the next lay brings it back).
  const areas = wallAreaRecords(editor);
  for (const kind of (kinds || BRICK_KINDS)) {
    if (kind === 'wall' && areas.length) { // slice 2: each area keeps its own snapshot; the edited one is updated
      for (const a of areas) {
        if (a.id === editor._brickWallAreaId) a.node.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify(elementSettings(settings, 'wall')));
        if (laidKey != null) a.node.setAttribute(BRICK_LAID_ATTR, laidKey);
      }
      continue;
    }
    const rec = brickRecordNode(editor, kind);
    if (!rec) continue;
    rec.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify(elementSettings(settings, kind)));
    if (laidKey != null) rec.setAttribute(BRICK_LAID_ATTR, laidKey);
    // corners-form-audit: the laid frame's accent fact, for the Accent lift row (frameLaidAccentsOf) -- session only, keyed
    // to this lay (never saved: a load or an undo falls back to the declared detection)
    if (kind === 'frame' && laidKey != null && counts && typeof counts.frameAccents === 'boolean') editor._frameLaidAccents = { key: laidKey, value: counts.frameAccents };
  }
  perfStage('lay:commit', () => commitEdit(editor, { amend })); // audit B9: `amend` = the step a frame undo's re-lay corrects in place
  notifyBricksGenerated(settings);
  return counts;
}

/** F35 item 10 follow-up (Fred): a Brick-tab slider's LIVE drag preview -- the same generate+draw
 *  step as runBricks, WITHOUT commitEdit (no undo snapshot pushed per drag tick -- a drag would
 *  otherwise spam the undo stack) or notifyBricksGenerated (no 'bricksGenerated' listener firing,
 *  so no grout-driven mesh-spacing tighten -> scheduleRebuild cascade into the expensive height-map
 *  / 3D rebuild this preview tier exists specifically to skip). main/brick-panel.js's own shared
 *  slider-binding mechanism calls this at most ~10x/sec (rAF-throttled) while dragging; the final
 *  value's runBricks() call on release/commit does the full, committed regenerate. */
export function runBricksPreview(editor, settings, frameGeom, kinds) {
  return _generateAndDraw(editor, settings, frameGeom, kinds);
}

/** F35 item 10 follow-up: the SLOW-drag fallback for runBricksPreview -- once brick-panel.js's own
 *  shared slider mechanism measures a live preview tick over its declared threshold, further live
 *  ticks of THAT SAME drag draw just the fill boundary (the frame's own board-outline default --
 *  deliberately not a precise frame-interior trace, which would need its own arc-sampling just for
 *  a rare, already-slow fallback) as one cheap dashed outline instead of the full per-brick fill.
 *  Costs nothing regardless of brick density (a large fieldstone-with-infill fill, the exact case
 *  this exists for) since it never calls generateBricks at all. The next commit (runBricks) always
 *  draws the real fill -- this is a drag-only placeholder, never a final state. */
export function runBricksOutlinePreview(editor) {
  const layer = elementLayer(editor, 'wall');
  clearGenerated(editor, 'wall');
  clearGenerated(editor, 'frame');
  const pts = boardPolygon(editor).map((p) => `${p.x},${p.y}`).join(' ');
  onBricksLayer(editor, layer, editor._sketchLayer.polygon(pts))
    .fill('none')
    .stroke({ color: '#aa4433', width: 0.03, dasharray: '0.1,0.08' })
    .attr(BRICK_ATTR, 'wall')
    .attr(BRICK_GEN_ATTR, '1');
}

/** Advisor review (turn 131, round 2): a 0.06in grout groove needs the
 *  terrain's own mesh to sample it at least 2-3 times across to read as a
 *  visible groove rather than a blur -- that's a GLOBAL mesh-resolution
 *  concern (P.spacing), which main/ owns, not this editor/ module (editor/
 *  files never import core/state.js -- see this file's own header). A plain
 *  CustomEvent is the declared bridge, same convention as layers.js's own
 *  'layer-tooling-commit' / stamp-mask-manager.js's 'stampMaskUpdated'. */
function notifyBricksGenerated(settings) {
  if (typeof document === 'undefined' || typeof CustomEvent === 'undefined') return;
  // the hint aims at the NARROWEST joint on the board (every element's own, item: grout per element)
  document.dispatchEvent(new CustomEvent('bricksGenerated', { detail: { groutWidthIn: groutWidthOf(settings) } }));
}

/** primitives (contour-from-frame.js's own {type:'L'|'A', ...} loop) -> a
 *  flat {x,y}[] polyline + the indices of its REAL corners, exactly what
 *  bricksContourBands/bricksAlongPath expect as (path, opts.cornerIndices).
 *  `corners` is frameContourSilhouette's own declared field: "indices into
 *  primitives that are sharp (merged) joints, not tangent" -- advisor
 *  review (turn 131): marking EVERY primitive boundary as a corner (the
 *  first version of this function) forced a mitred brick-boundary + corner
 *  correction at every tangent arc-to-arc sample too, not just true
 *  corners, producing overlapping blobs/diagonal shards around a curved
 *  run. Only indices in `corners` are marked now; a run between two real
 *  corners -- however many 'A' primitives it's subdivided into -- is left
 *  to bricksAlongPath's own arc-length tangent sampling to follow smoothly,
 *  which is exactly what it's already built to do between two declared
 *  corners (its own un-mitred "plain point" path). An 'L' primitive is
 *  already a straight edge (its own two endpoints are enough); an 'A' is
 *  subdivided into ARC_STEPS points so a curved frame edge still gets a
 *  reasonably smooth polyline approximation, not one giant straight chord.
 *
 * OFF-BY-ONE FIX (f3, confirmed against outlineDefects' own notTangent
 * check): `sil.corners`' OWN declared convention is "index i = the joint
 * BETWEEN primitive i and primitive i+1" (declaredMiterJointIndices) -- the
 * first version of this function marked index i as the joint BEFORE
 * primitive i (between i-1 and i), one position early. MEASURED to leave a
 * real, visible void at T1 7x9's own bottom-left corner (its own high
 * symmetry meant the shifted index mostly still landed on SOME real corner,
 * just the wrong one of an equivalent pair -- why only one of four broke,
 * not all four). Fixed by marking the corner AFTER primitive i's own points
 * are appended, not before; a corner declared at the LAST primitive (i =
 * primitives.length-1, "the joint after the last, back to the first") wraps
 * to index 0 via the final `% points.length`, since this function never
 * emits a separate closing point for primitive 0's own repeated start. */
const ARC_STEPS = 16;

export function primitivesToPolyline(primitives, corners) {
  const cornerSet = new Set(corners || []);
  const points = [];
  const rawCornerIndices = [];
  (primitives || []).forEach((prim, i) => {
    if (prim.type === 'A') {
      for (let k = 0; k < ARC_STEPS; k++) {
        const t = prim.theta1 + (prim.dTheta * k) / ARC_STEPS;
        points.push({ x: prim.cx + prim.rx * Math.cos(t), y: prim.cy + prim.ry * Math.sin(t) });
      }
    } else {
      points.push({ x: prim.p0.x, y: prim.p0.y });
    }
    if (cornerSet.has(i)) rawCornerIndices.push(points.length);
  });
  const cornerIndices = points.length ? rawCornerIndices.map((idx) => idx % points.length) : [];
  return { points, cornerIndices };
}

/** F35 item 4 correction (H23 item 76): the declared `arcSegments`
 *  `bricksContourBands`/`bricksAlongPath` need for TRUE circular-arc brick
 *  construction (arc-voussoir.js) -- one per 'A' primitive, with centre/
 *  radius/angle read DIRECTLY off the real frame primitive data (never
 *  re-fitted from the tessellated polyline) and `radialSign` from the
 *  tessellated path's own local tangent plus the path's GLOBAL inward sign
 *  (`radialSignAt` -- the exact function the advisor's review fixed after the
 *  first version conflated per-arc convex/concave with the path's own global
 *  inward direction; reused verbatim here rather than re-derived, the same
 *  bug class). Ported from tests/bricks-real-template-contours.test.js's own
 *  `buildArcSegments` (f3's own reference implementation, written specifically
 *  so this adapter could port it verbatim -- "this is what the real Brick-tab
 *  adapter would also need to build... not yet done there"). Without this,
 *  bricksContourBands falls back to its pre-H23-item-76 corner-mitre path,
 *  which is the multi-band concave-offset bug the advisor caught in item 4. */
export function buildArcSegments(primitives, points) {
  const closedPts = points.concat([points[0]]);
  const cum = cumulativeLengths(closedPts);
  const inwardSign = inwardSignFor(points); // ONE global fact about the whole path, not per-arc
  const segments = [];
  let offset = 0;
  for (const prim of primitives || []) {
    const nPts = prim.type === 'A' ? ARC_STEPS : 1;
    if (prim.type === 'A') {
      const startIndex = offset;
      const endIndex = offset + nPts; // may equal points.length (wraparound), valid for cum[]
      const theta1 = prim.theta1, theta2 = prim.theta1 + prim.dTheta;
      const sMid = cum[startIndex] + 0.01;
      const a = pointAtArcLength(closedPts, cum, sMid - 0.005, true);
      const b = pointAtArcLength(closedPts, cum, sMid + 0.005, true);
      const tx = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tx, ty) || 1;
      const mid = pointAtArcLength(closedPts, cum, sMid, true);
      const radialSign = radialSignAt({ tx: tx / tl, ty: ty / tl }, mid.x, mid.y, prim.cx, prim.cy, inwardSign);
      segments.push({ startIndex, endIndex, cx: prim.cx, cy: prim.cy, r: prim.rx, theta1, theta2, radialSign });
    }
    offset += nPts;
  }
  return segments;
}

/** H23 item 76 (advisor, primitive-ribbon.js rebuild -- "input: primitives + corners, which the
 *  adapter already has via sil.primitives"): converts contour-from-frame.js's own
 *  `{type:'L'|'A', ...}` primitive list DIRECTLY into core/bricks/primitive-ribbon.js's own RAW
 *  primitive format (`{type:'line',p0,p1}` / `{type:'arc',cx,cy,r,theta1,theta2}`) for
 *  `bricksContourBands`. No polyline, no declared `cornerIndices`: `ribbonPieces` derives every
 *  joint directly from where consecutive primitives actually meet, degenerating to "no clip" on
 *  its own for a tangent-continuous (non-corner) transition (a line-line/line-circle intersection
 *  of two parallel/tangent curves has no solution, so the joint's own mitre line is simply absent
 *  there) -- no separate "is this a real corner" declaration needed, unlike `primitivesToPolyline`/
 *  `buildArcSegments` above, which this replaces for the Frame tool specifically (both kept,
 *  unused here, for any other caller that still wants a plain declared-corners polyline). An 'L'
 *  primitive only carries its own `p0` (its own `p1` is implicit -- the NEXT primitive's own start
 *  point, same convention `primitivesToPolyline` already relies on). */
export function buildRibbonPrimitives(primitives) {
  const list = primitives || [];
  const n = list.length;
  return list.map((prim, i) => {
    if (prim.type === 'A') {
      return { type: 'arc', cx: prim.cx, cy: prim.cy, r: prim.rx, theta1: prim.theta1, theta2: prim.theta1 + prim.dTheta };
    }
    const next = list[(i + 1) % n];
    const p1 = next.type === 'A' ? { x: next.cx + next.rx * Math.cos(next.theta1), y: next.cy + next.ry * Math.sin(next.theta1) } : next.p0;
    return { type: 'line', p0: prim.p0, p1 };
  });
}

/** The Brush tool's mode handler (editor._currentMode === 'brickBrush'):
 *  mirrors makeDrawingHandler's own freehand-path shape (editor-
 *  interaction.js) for the LIVE preview stroke, but on finish discards that
 *  preview path and bakes real bricks along the drawn polyline instead of
 *  keeping it as a plain path. `editor._brickSettings` is set by main/
 *  brick-panel.js before arming this mode (read fresh on finish, not start,
 *  so dragging the Height/Scale sliders mid-stroke -- unlikely but
 *  possible -- doesn't bake a stale snapshot). */
export const brickBrushHandler = {
  start(editor, pt) {
    editor._deselect();
    editor._isDrawing = true;
    editor._points = [[pt.x, pt.y]];
    editor._currentPath = editor._sketchLayer
      .path(`M ${pt.x} ${pt.y}`)
      .fill('none')
      .stroke({ color: '#aa4433', width: 0.05, linecap: 'round', linejoin: 'round' });
  },
  update(editor, pt) {
    if (!editor._isDrawing || !editor._currentPath) return;
    editor._points.push([pt.x, pt.y]);
    editor._currentPath.attr('d', `${editor._currentPath.attr('d')} L ${pt.x} ${pt.y}`);
  },
  finish(editor) {
    editor._isDrawing = false;
    const preview = editor._currentPath;
    const points = editor._points || [];
    editor._currentPath = null;
    editor._points = [];
    if (points.length < 2) { if (preview) preview.remove(); return; } // a tap, not a stroke -- nothing to bake

    // F35 item 16 (turn 201): a brush VARIANT (the Raised brush) adds its own per-stroke fields --
    // `levelIn` (laid proud by that much) and `strokeMode` -- through editor._brickStrokeOverrides (a
    // function, read here at finish so a Level changed after picking the tool still applies). They are
    // frozen into THIS stroke's own settings snapshot like every other brush setting.
    const overrides = typeof editor._brickStrokeOverrides === 'function' ? editor._brickStrokeOverrides() : null;
    // + the lay version every stroke drawn from now on is laid with (STROKE_LAY: a saved stroke has none)
    const settings = editor._brickSettings ? { ...editor._brickSettings, ...(overrides || {}), [STROKE_LAY.key]: STROKE_LAY.current } : null;
    if (!settings) { if (preview) preview.remove(); return; }
    // Seat D 2026-10-08 (phone audit, tools/repro/art_phone_audit.mjs SURFACE=brick, 390 px, CPU x4): the bake below ran
    // inside the finger-up handler, ~100 ms frozen with no card before the 'bricks' stage of the follow-up lay painted
    // (Brush, Raised brush and Grout cut alike; the Area brush already showed its card first). The stroke and its
    // settings are taken NOW; the bake runs once the 'bricks' card is on screen, the live stroke line kept until then.
    // (Returns the stage's promise; the pointer path ignores it, tests/brick-stroke-loading-stage.test.js awaits it.)
    return withLoadingStageShownFirst('bricks', () => {
      if (preview) preview.remove(); // the live-feedback stroke, never the committed result
      _bakeBrushStroke(editor, points, settings);
    });
  },
};

/** The Brush stroke's bake (brickBrushHandler.finish, once the 'bricks' card is shown): its spine + one commit. */
function _bakeBrushStroke(editor, points, settings) {
  const layer = brickKindLayer(editor, 'brush') || activeLayerOf(editor); // item 64: a new stroke goes on the Brush layer
  applyBrickLayerTooling(layer, settings);

  // F35 item 3: draw the SPINE (real, persistent, plain <line> segments --
  // already isCuttable with zero changes to editor-cut-tool.js), not the
  // bricks directly. commitEdit() below dispatches 'editorCommit' BEFORE
  // the undo snapshot, so the module-level listener's own
  // regenerateOwnedBrickElements(editor) call runs synchronously and
  // draws the actual bricks from this spine + its settings snapshot --
  // the SAME path a later cut/stripe/move re-triggers, so there is only
  // ONE brick-generating code path for Brush, not two to keep in sync.
  //
  // Simplified FIRST (the SAME ramerDouglasPeucker the plain pencil tool's
  // own finishDrawing already applies, reused rather than re-derived) --
  // MEASURED why this matters: one segment per raw drag-point sample (a
  // typical mouse drag is a dozen+ points) means Stripe's own "the one
  // cuttable element under the tap" finds just ONE tiny raw segment, not
  // the user's whole visible stroke (a live test striped only 2 of a
  // 4-stroke's own inches before this fix). Simplifying first collapses a
  // straight or gently-curved drag down to a handful of real segments, so
  // a tap anywhere lands on a piece that actually spans a meaningful
  // length of the stroke -- Scissors is unaffected either way (cutAt's own
  // point is exact, not snapped to a segment's own endpoints).
  const simplified = ramerDouglasPeucker(points, 0.05);
  const elementId = newBrickElementId();
  const settingsJson = JSON.stringify(settings);
  for (let i = 0; i < simplified.length - 1; i++) {
    drawSpineSegment(
      editor, layer, elementId, settingsJson,
      { x: simplified[i][0], y: simplified[i][1] },
      { x: simplified[i + 1][0], y: simplified[i + 1][1] },
    );
  }
  commitEdit(editor);
  notifyBricksGenerated(settings);
}

/** F35 item 22 slice 2, the AREA brush (editor._currentMode === 'brickWallArea'): a drag paints a round brush of
 *  editor._brickAreaWidthIn (a translucent preview while dragging); on release the simplified stroke goes to
 *  editor._brickWallArea(points) (main/brick-panel.js: adds it to an area, lays, one undo step). A tap = a dab. */
export const AREA_PREVIEW = Object.freeze({ color: '#1e88e5', opacity: 0.3 });
export const brickWallAreaHandler = {
  start(editor, pt) {
    const raw = pt; // the editor's own point (snapped like a Brush stroke's)
    editor._isDrawing = true;
    editor._points = [[raw.x, raw.y]];
    const host = editor._highlightLayer || editor._sketchLayer;
    editor._currentPath = host.path(`M ${raw.x} ${raw.y} L ${raw.x} ${raw.y}`).fill('none')
      .stroke({ color: AREA_PREVIEW.color, opacity: AREA_PREVIEW.opacity, width: editor._brickAreaWidthIn || 1, linecap: 'round', linejoin: 'round' })
      .attr('pointer-events', 'none');
  },
  update(editor, pt) {
    if (!editor._isDrawing || !editor._currentPath) return;
    const raw = pt;
    editor._points.push([raw.x, raw.y]);
    editor._currentPath.attr('d', `${editor._currentPath.attr('d')} L ${raw.x} ${raw.y}`);
  },
  finish(editor) {
    editor._isDrawing = false;
    const points = editor._points || [];
    if (editor._currentPath) editor._currentPath.remove();
    editor._currentPath = null;
    editor._points = [];
    if (!points.length || typeof editor._brickWallArea !== 'function') return;
    const simplified = points.length > 2 ? ramerDouglasPeucker(points, 0.02) : points;
    editor._brickWallArea(simplified.map(([x, y]) => ({ x, y })));
  },
};

function newBrickElementId() {
  return `be${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** One spine segment -- a plain `<line>`, deliberately unremarkable (no
 *  lattice kind, no contour-ref): isCuttable (editor-cut-tool.js) already
 *  accepts ANY `<line>`, so this needs no changes there to be cut/stripe-
 *  able. Drawn with low stroke-opacity (present for hit-testing/selection,
 *  not meant to visually compete with the opaque brick polygons drawn on
 *  top of it in z-order). */
function drawSpineSegment(editor, layer, elementId, settingsJson, a, b) {
  return onBricksLayer(editor, layer, editor._sketchLayer.line(a.x, a.y, b.x, b.y))
    .stroke({ color: '#aa4433', width: 0.06, linecap: 'round' })
    .attr('stroke-opacity', '0.15')
    .attr(BRICK_ATTR, SPINE_KIND)
    .attr(BRICK_ELEMENT_ATTR, elementId)
    .attr(BRICK_SETTINGS_ATTR, settingsJson);
}

function decodeBrickSettings(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** F35 item 3/4 (Fred: "stripe the spine into A/B/C runs, each run its own
 *  settings variant" -- item 4: "today all runs render the same red... pick
 *  a brick STYLE variant (set: Red brick/White rocks; profile: bricks/
 *  continuous; or scale)"). SET is the axis that actually reads as a
 *  different material with this app's own flat-fill brick rendering (no
 *  per-sample photo texture yet) -- White Rocks (library.js id 3) is real
 *  now (f3's item 74), so the cycle uses it for run B; profile still varies
 *  too (a 'continuous' run is also a genuinely different SHAPE, not just
 *  colour).
 *
 *  Audit C6 (F35 item 16): the user PICKS each run's style -- the Stripe panel's A/B/C slots show
 *  brick-style thumbnails in the Brick tab (main/brick-panel.js) instead of Artwork's colour swatches.
 *  BRICK_STRIPE_STYLES declares the choices; P.brickSettings.stripeStyles holds the A/B/C picks; the
 *  cycle length follows the panel's own "Use C" (2 or 3). The picks are ONE brick setting read live at
 *  every regenerate, and changing a pick re-commits, so every striped run always shows the current picks.
 *  The default picks A = red bricks, B = white continuous are exactly the old fixed 2-style cycle. */
export const BRICK_STRIPE_STYLES = Object.freeze([
  Object.freeze({ id: 'red_bricks', label: 'Red bricks', setId: 1, profile: 'bricks' }),
  Object.freeze({ id: 'white_continuous', label: 'White rocks, one band', setId: 3, profile: 'continuous' }),
  Object.freeze({ id: 'red_continuous', label: 'Red, one band', setId: 1, profile: 'continuous' }),
  Object.freeze({ id: 'white_bricks', label: 'White rocks', setId: 3, profile: 'bricks' }),
]);
export const DEFAULT_STRIPE_STYLE_PICKS = Object.freeze(['red_bricks', 'white_continuous', 'red_continuous']);

/** The style cycle for striped runs: the A/B (/C) picks resolved against BRICK_STRIPE_STYLES (an unknown
 *  or missing pick falls back to that slot's default). */
export function stripeCycleFor(picks, useC = false) {
  const n = useC ? 3 : 2;
  const byId = (id) => BRICK_STRIPE_STYLES.find((s) => s.id === id);
  return Array.from({ length: n }, (_, i) => byId(picks && picks[i]) || byId(DEFAULT_STRIPE_STYLE_PICKS[i]));
}

function settingsVariantForCycle(baseSettings, cycleIndex, cycle = stripeCycleFor()) {
  const variant = cycle[cycleIndex % cycle.length];
  return { ...baseSettings, setId: variant.setId, profile: variant.profile };
}

const pointKey = (p) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`;

/**
 * F35 item 3: raw spine segments -> regenerate UNITS (pure, DOM-free --
 * exported for direct unit testing). `segments`: `[{a, b, stripeId,
 * settings}]`, one entry per spine `<line>`.
 *
 * Plain (non-striped) segments that are still geometrically CONTIGUOUS
 * merge into ONE chain: a Scissors cut with no further action leaves two
 * touching pieces, and feeding bricksAlongPath the merged, full-length
 * polyline (not two separate short calls) is what keeps its own corner/
 * mitre handling correct across what were originally several drag-point
 * segments -- the SAME reasoning behind F35 item 1's own cornerIndices fix
 * (don't force a correction where the geometry is still one smooth run).
 * Dragging one of the two pieces away breaks that contiguity, so the NEXT
 * regenerate pass naturally produces two separate chains, each following
 * its own piece -- "cut -> two elements, each regenerating its own bricks"
 * in the sense that matters: they bake independently the moment they
 * actually diverge, not the instant the cut itself lands.
 *
 * A STRIPED segment (carries `stripeId`, editor-stripe-tool.js's own
 * `STRIPE_ATTR` -- "one id per striped RUN", not per piece) never merges
 * with a neighbour, striped or not: each is its OWN chain, its style cycled
 * by its own position within its run (`cycleIndex`), ordered by array
 * position -- which is DOM/draw order, the same order `cutAtNoCommit`'s own
 * `insertAfter` always keeps a run's pieces in.
 */
export function reconstructChains(segments) {
  const plain = (segments || []).filter((s) => !s.stripeId);
  const striped = (segments || []).filter((s) => s.stripeId);

  const chains = [];

  const byRun = new Map();
  for (const s of striped) {
    if (!byRun.has(s.stripeId)) byRun.set(s.stripeId, []);
    byRun.get(s.stripeId).push(s);
  }
  for (const run of byRun.values()) {
    run.forEach((s, idx) => chains.push({ points: [s.a, s.b], cycleIndex: idx, settings: s.settings }));
  }

  const used = new Set();
  const byPoint = new Map();
  plain.forEach((s, i) => {
    for (const [k, end] of [[pointKey(s.a), 'a'], [pointKey(s.b), 'b']]) {
      if (!byPoint.has(k)) byPoint.set(k, []);
      byPoint.get(k).push({ i, end });
    }
  });
  const otherEnd = (i, end) => (end === 'a' ? plain[i].b : plain[i].a);

  for (let i = 0; i < plain.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const chainPts = [plain[i].a, plain[i].b];

    let curKey = pointKey(plain[i].b);
    for (;;) {
      const cands = (byPoint.get(curKey) || []).filter((c) => !used.has(c.i));
      if (cands.length !== 1) break;
      const { i: ni, end } = cands[0];
      const next = otherEnd(ni, end);
      chainPts.push(next);
      used.add(ni);
      curKey = pointKey(next);
    }

    curKey = pointKey(plain[i].a);
    for (;;) {
      const cands = (byPoint.get(curKey) || []).filter((c) => !used.has(c.i));
      if (cands.length !== 1) break;
      const { i: ni, end } = cands[0];
      const prev = otherEnd(ni, end);
      chainPts.unshift(prev);
      used.add(ni);
      curKey = pointKey(prev);
    }

    chains.push({ points: chainPts, cycleIndex: null, settings: plain[i].settings });
  }

  return chains;
}

/** F35 item 3: the regenerate pass. Scans the Bricks layer's own spine
 *  segments (grouped by BRICK_ELEMENT_ATTR), reconstructs chains, and
 *  redraws EVERY brush-owned brick from scratch -- a full rebuild, not a
 *  diffed/cached update (the simplicity this buys -- no stale-cache class
 *  of bug possible -- is worth the extra, modest work on an action this
 *  infrequent; it runs once per discrete editor COMMIT, never per frame).
 *  Wall/Frame's own bricks (BRICK_GEN_ATTR, no BRICK_OWNER_ATTR) are
 *  untouched -- they stay the separate, fire-and-forget regime item 1
 *  already built (their own "spine" is the live board/frame contour itself,
 *  not a drawn element, so they have nothing here to react to). */
// F35 (Fred, perf: "the app lags once a brick layer exists" -- the quick win: "skip brick regen
// on non-brick commits"): regenerateOwnedBrickElements used to remove-and-redraw EVERY brush-owned
// brick on EVERY editorCommit, even one that never touched a brick spine at all (e.g. dragging an
// unrelated artwork node) -- a full DOM scan + per-chain bricksForBrushStroke + a fresh polygon
// (with its own pattern-fill lookup) per brick, on every single commit anywhere in the editor.
// A cheap fingerprint of the spine content this function ACTUALLY reads (element id, endpoints,
// stripe id, settings JSON -- every input its own output depends on) lets an unrelated commit
// skip that work entirely: if none of it changed, the redraw would produce byte-identical output,
// so skipping is exact, not a heuristic approximation.
let _lastSpineFingerprint = null;

/** turn 201: the bricks ONE brush stroke lays, from its own frozen settings. A GROUT-mode stroke (the Raised
 *  brush's mode 2) lays none -- it CUTS joints through existing bricks with seat B's bricksGroutCut (T86
 *  item 10); STUB until the engine has it (the mode is hidden until ENGINE_OPTIONS lists 'groutCut'), so
 *  the stroke keeps its spine and draws nothing. `levelIn` (the Raised brush's Level) lifts every brick of
 *  the stroke by that much (its heightOffset, read by the height mask). Exported for tests. */
export function bricksForStroke(points, settings, out = null, cutEnds = null) {
  if (settings.strokeMode === 'grout') return [];
  const level = Number(settings.levelIn) || 0;
  const bricks = bricksForBrushStroke(points, settings, { ...toBrickOpts(settings), ...(cutEnds ? { cutEnds } : {}) }, out);
  return level ? bricks.map((b) => ({ ...b, heightOffset: (b.heightOffset || 0) + level })) : bricks;
}

/** T86 item 5 (Fred's crossing rule, core/bricks/crossings.js): the strokes, in creation order, laid as drawn, then each
 *  one CUT where another stroke runs through it (an X: the earlier; a T / an end-touch: the stroke that ends stops) or
 *  where it meets the frame (the frame always runs through) -- split there and laid again part by part, each part ending
 *  on a straight cut a joint off the through edge (the run re-planned from the fill set). A stroke that meets nothing
 *  keeps its bricks as laid (byte-identical). A Continuous run is one piece: it is CUT there instead (bricksClearOf).
 *  A cut stroke's piece still overlapping what it is cut by (a stroke running alongside, not across) is not laid.
 *  @param {Array<{points, settings}>} strokes  @param {Array<{x,y}[]>} framePieces the laid frame's pieces
 *  @returns {Array<{bricks: Array, outlines: Array}>} per stroke, its bricks and its grout outline(s) */
export function strokeBricksWithCrossings(strokes, framePieces = []) {
  // what each stroke covers: a brick stroke its ribbon outline; a Continuous run (no outline) its own pieces -- so it runs
  // through, and stops, by the same rule as any stroke (pick 2, seat E)
  const first = strokes.map((st) => {
    const out = {}, bricks = bricksForStroke(st.points, st.settings, out), outline = out.ribbonOutline || null;
    return { bricks, outline, regions: outline ? [outline] : st.settings.profile === 'continuous' ? bricks.map((b) => b.polygon) : [] };
  });
  const jointOf = (st) => resolvedSetFor(st.settings).grout.widthIn;
  const cutBy = strokeCrossings(strokes.map((st, i) => ({ points: st.points, regions: first[i].regions })), Math.max(0, ...strokes.map(jointOf)));
  const box = (P) => P.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const meetsBox = (a, b, d) => !(a[2] + d < b[0] || b[2] + d < a[0] || a[3] + d < b[1] || b[3] + d < a[1]);
  const areaOf = (P) => (P && P.length >= 3 ? Math.abs(signedArea(P)) : 0);
  const distToPath = (p, pts) => Math.min(...pts.slice(1).map((b, k) => {
    const a = pts[k], ex = b.x - a.x, ey = b.y - a.y, l = ex * ex + ey * ey || 1e-12, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l));
    return Math.hypot(a.x + t * ex - p.x, a.y + t * ey - p.y);
  }));
  return strokes.map((st, i) => {
    const own = first[i], J = jointOf(st), set = resolvedSetFor(st.settings);
    const throughStrokes = cutBy[i].flatMap((k) => first[k].regions);
    // a Continuous run has no ribbon outline: its own pieces give its extent
    const ob = own.outline ? box(own.outline) : own.bricks.length ? box(own.bricks.flatMap((b) => b.polygon)) : null;
    const nearFrame = ob ? framePieces.filter((p) => p.length >= 3 && meetsBox(box(p), ob, J)) : [];
    const obstacles = [...throughStrokes, ...nearFrame];
    if (!obstacles.length) return { bricks: own.bricks, outlines: own.outline ? [own.outline] : [] };
    if (st.settings.profile === 'continuous') {
      return { bricks: bricksClearOf(own.bricks, obstacles.map((polygon) => ({ polygon, drop: false })), set), outlines: own.outline ? [own.outline] : [] };
    }
    const halfWidth = Math.max(...own.outline.map((p) => distToPath(p, st.points)));
    const parts = splitAtCrossings(st.points, obstacles.map((p) => throughRegion(p, J)), { halfWidth, brickLengthIn: set.brickLengthIn * scaleFor(st.settings) });
    const whole = parts.length === 1 && !parts[0].start && !parts[0].end;
    const laid = whole ? [{ bricks: own.bricks, outline: own.outline }] : parts.map((part, k) => {
      const out = {};
      const bricks = bricksForStroke(part.points, st.settings, out, { start: part.start, end: part.end }).map((b) => (k ? { ...b, id: `${b.id}~p${k}` } : b));
      return { bricks, outline: out.ribbonOutline || null };
    });
    const clear = (b) => !obstacles.some((p) => areaOf(polygonIntersection(b.polygon, p)) > 1e-4);
    return { bricks: laid.flatMap((l) => l.bricks).filter(clear), outlines: laid.map((l) => l.outline).filter((o) => o && o.length >= 3) };
  });
}

/** Fred 2026-12-28 (the Remove tool): where the strokes read the board's removal records (P.brickSettings.removals -- editor/
 *  never imports core/state.js, so main/brick-panel.js hands in a reader once). Without one: the armed brush's settings. */
let _removalsSource = null;
export function setBrickRemovalsSource(fn) { _removalsSource = typeof fn === 'function' ? fn : null; }
const _strokeRemovals = (editor) => ((_removalsSource ? _removalsSource() : editor && editor._brickSettings && editor._brickSettings.removals) || [])
  .filter((r) => r && r.kind === 'brush');
export function regenerateOwnedBrickElements(editor) {
  if (!editor || !editor._sketchLayer || !Array.isArray(editor._layers)) return;

  const children = editor._sketchLayer.children().toArray();
  const spineEls = children.filter((el) => el.attr(BRICK_ATTR) === SPINE_KIND);
  if (!spineEls.length && !children.some((el) => el.attr(BRICK_OWNER_ATTR) && el.attr(BRICK_ATTR) === 'brush')) return;

  // audit C6: the striped runs' style cycle (the A/B/C picks + Use C) is an input too -- without it in the
  // fingerprint a pick change was skipped as "nothing changed" (measured live, turn 191)
  const stripeCycle = stripeCycleFor(editor._brickSettings && editor._brickSettings.stripeStyles, !!(editor._stripe && editor._stripe.three));
  const strokeRemovals = _strokeRemovals(editor);
  const fingerprint = spineEls.map((el) => {
    const [a, b] = pieceEnds(el);
    // + its layer (item 22 slice 3: a stroke's bricks are drawn on its spine's layer)
    return `${el.attr(BRICK_ELEMENT_ATTR)}|${a.x},${a.y},${b.x},${b.y}|${el.attr(STRIPE_ATTR) || ''}|${el.attr(BRICK_SETTINGS_ATTR) || ''}|${el.attr('data-layer')}`;
  }).join(';') + `#${stripeCycle.map((v) => v.id).join(',')}`
    // F35 item 60: the frame the strokes keep clear of -- a frame re-lay re-lays the strokes too (its record's laid key)
    + `#frame:${brickRecordNode(editor, 'frame')?.getAttribute(BRICK_LAID_ATTR) ?? ''}`
    + (strokeRemovals.length ? `#removed:${JSON.stringify(strokeRemovals)}` : ''); // the Remove tool's stroke records
  if (fingerprint === _lastSpineFingerprint) return;
  _lastSpineFingerprint = fingerprint;

  const byElement = new Map();
  const strokeLayer = new Map(); // a stroke's bricks go on its spine's layer
  for (const el of spineEls) {
    const elementId = el.attr(BRICK_ELEMENT_ATTR);
    if (!elementId) continue;
    if (isOnUserLockedLayer(editor, el)) continue; // layer lock: a locked layer's strokes stay exactly as they are
    const [a, b] = pieceEnds(el);
    const settings = decodeBrickSettings(el.attr(BRICK_SETTINGS_ATTR));
    if (!settings) continue;
    const stripeId = el.attr(STRIPE_ATTR) || null;
    if (!byElement.has(elementId)) byElement.set(elementId, []);
    byElement.get(elementId).push({ a, b, stripeId, settings });
    if (!strokeLayer.has(elementId)) strokeLayer.set(elementId, layerById(editor, el.attr('data-layer')));
  }

  // only the BRUSH strokes' own bricks -- Wall/Frame bricks carry an owner too since item 22 (their record)
  children.filter((el) => el.attr(BRICK_OWNER_ATTR) && el.attr(BRICK_ATTR) === 'brush' && !isOnUserLockedLayer(editor, el)).forEach((el) => el.remove());
  // F35 item 55: every stroke's grout node goes too (a deleted stroke must not leave one); each keeps its PAINT -- the
  // grout paint is per kind, never frozen into a stroke -- read back here and handed to its redraw
  const groutPaint = new Map();
  for (const g of editor._sketchLayer.node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="brush"]`)) {
    if (isOnUserLockedLayer(editor, g)) continue; // layer lock: a locked stroke keeps its grout too
    const fill = g.getAttribute('fill');
    groutPaint.set(g.getAttribute(BRICK_OWNER_ATTR), { color: fill && fill !== 'none' ? fill : null });
    g.remove();
  }

  // F35 item 60 (seat A's e2e: a raised stroke over the frame's stones) + T86 item 5 (Fred's crossing rule): a stroke
  // keeps clear of the laid FRAME pieces and of the strokes that run through it -- cut straight a joint off their edge
  // (strokeBricksWithCrossings); every stroke of the board is laid first, in creation order (document order)
  // (+ the frame bricks the Remove tool took out: their spot stays bare, a stroke never lays into it)
  const framePieces = [...editor._sketchLayer.node.querySelectorAll(`[${BRICK_GEN_ATTR}="1"][${BRICK_ATTR}="frame"]`)].map(_nodePolygon)
    .concat([...editor._sketchLayer.node.querySelectorAll(`[${BRICK_ATTR}="${GROUT_KIND}"][${GROUT_OF_ATTR}="frame"][${GROUT_REMOVED_ATTR}]`)].flatMap(_removedOfNode));
  const allChains = [];
  for (const [elementId, segs] of byElement) {
    reconstructChains(segs).forEach((chain, chainIdx) => {
      if (chain.points.length < 2) return;
      const settings = chain.cycleIndex == null ? chain.settings : settingsVariantForCycle(chain.settings, chain.cycleIndex, stripeCycle);
      // + its Uneven lengths' seed: this stroke's own (its element and part), never written into the saved snapshot
      allChains.push({ elementId, chainIdx, points: chain.points, settings: { ...settings, [STROKE_RUSTIC_KEY]: `${elementId}:${chainIdx}` } });
    });
  }
  const laidChains = strokeBricksWithCrossings(allChains, framePieces);
  const laidOf = new Map(allChains.map((c, k) => [`${c.elementId}:${c.chainIdx}`, laidChains[k]]));
  // T86 item 10 (Fred: "also cut Brush bricks"): the grout-mode strokes cut every stroke's bricks too -- the SAME cut step
  // as the Wall / Frame (core/bricks applyGroutCuts), at the stroke's own set's joint and floor; every stroke is re-derived
  // from the spines here, so a stroke laid after a cut is cut as well (and a new cut changes this fingerprint)
  const groutCuts = groutCutPolylines(editor);
  for (const [elementId, segs] of byElement) {
    const chains = reconstructChains(segs);
    const region = []; // F35 item 55: the stroke's ribbons, one per chain (a cut stroke: one per part)
    const removed = [], removedBy = []; // the Remove tool: this stroke's bricks its records took out (on its grout node) + by which points
    chains.forEach((chain, chainIdx) => {
      const laid = laidOf.get(`${elementId}:${chainIdx}`);
      if (!laid) return;
      const settings = chain.cycleIndex == null
        ? chain.settings
        : settingsVariantForCycle(chain.settings, chain.cycleIndex, stripeCycle);
      const bricks = applyGroutCuts(laid.bricks, groutCuts, resolvedSetFor(settings), scaleFor(settings), LAID_BY_COURSES);
      if (bricks.length) for (const outer of laid.outlines) region.push({ outer, holes: [] });
      const ownerId = `${elementId}:${chainIdx}`;
      const layer = strokeLayer.get(elementId);
      if (!layer) return;
      // the Remove tool: a removed brick is not drawn; the others keep their place on the grid (the accent reads it)
      const split = splitRemoved(bricks, strokeRemovals, 'brush', (settings.grout && settings.grout.widthIn) || groutWidthOf(settings));
      const gone = split.removed.length ? new Set(split.removed) : null;
      if (gone) { removed.push(...split.removed.map((b) => b.polygon)); removedBy.push(...split.by); }
      bricks.forEach((b, i) => {
        if (gone && gone.has(b)) return;
        // + its place on the stroke's own grid (the Brush accent, per stroke)
        stampRunPlace(drawBrick(editor, layer, b, 'brush', settings.setId, settings.seed, brickHeightIn(settings)).attr(BRICK_OWNER_ATTR, ownerId), b, i);
      });
    });
    const layer = strokeLayer.get(elementId);
    if (layer && region.length) {
      const kept = groutPaint.get(elementId);
      const paint = kept ? { groutPaint: kept } : (editor._brickSettings || segs[0].settings);
      drawElementGrout(editor, layer, 'brush', elementId, region, paint, removed, removedBy);
    }
  }
  // the Brush accent's outline on the (re)drawn strokes (per-element accents)
  if (editor._brickSettings) syncRunAccentHighlight(editor, editor._brickSettings);
}

/** F35 item 55: regenerate every stroke even when nothing changed (a board drawn before strokes had grout: its strokes
 *  get their grout nodes; the same settings + seed lay the same bricks). */
export function forceRegenerateOwnedBrickElements(editor) {
  _lastSpineFingerprint = null;
  regenerateOwnedBrickElements(editor);
}

if (typeof document !== 'undefined') {
  document.addEventListener('editorCommit', (e) => {
    regenerateOwnedBrickElements(e.detail && e.detail.editor);
  });
}

/** The picker icons laid at run time because data/brick-icons.js did not hold them (the fallback), as 'kind key'. */
export const brickIconFallbacks = () => [..._iconFallbacks];
/** Forget every icon (declared or laid): the next call lays it fresh -- tools/gen_brick_icons.mjs regenerates from this. */
export function clearBrickIconCaches() {
  for (const m of [_patternIcons, _cornerIcons, _fanCentreIcons, _presetIcons, _accentIcons, _miniFrames, _quoinIcons]) m.clear();
  _iconFallbacks.length = 0;
}
