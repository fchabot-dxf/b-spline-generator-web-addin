/**
 * editor-lattice-pattern.js — SE7b: the declared Lattice PATTERN, turned
 * into geometry. Same pure/DOM split editor-lattice.js itself uses in one
 * file (that file's header, editor-lattice.js:8-13: pure lattice math
 * first, "the emit helpers below that line DO touch the DOM/svg.js — same
 * leaf-module shape as editor-grid.js's applyGrid") — `computePattern`
 * (slice 1) is pure, `generatePattern` (slice 2, below the divider) is
 * the DOM-touching sibling. Reuses editor-lattice.js's lattice math and
 * emit helpers, and core/terrain.js's seeded RNG (lcgPoints), rather than
 * re-deriving any of them — see SE7B-PATTERN-GENERATOR-DESIGN.md for the
 * full design and rationale.
 *
 * `computePattern`'s output stays in LATTICE coordinates throughout
 * (segments AND nodePoints) — a deliberate refinement over the design
 * doc's own sketch, which showed `segments[].a/b` ambiguously. Keeping
 * one coordinate system end to end means slice 1 never needs `spacing`
 * for its own output shape (only to resolve `extent`, done by the
 * caller); `generatePattern` below is the one place that calls
 * `fromLattice` before handing points to `emitSegment`/`emitNode` (which
 * take model-space points).
 */
import { primitiveFromContourD, contourPrimitiveEnds, mergeContourPrimitives, CONTOUR_D_DIGITS } from './editor-contour-cut.js';
import {
  toLattice, fromLattice, latticeCrossings,
  LATTICE_ATTR, RAIL_ID_ATTR, emitSegment, emitNode, nearestRailRow, orient, LATTICE_STYLE, MIN_PIECE_LENGTH_IN,
} from './editor-lattice.js';
import { worldPoint } from './editor-coords.js';
import { getActiveLayer, addLayer, setActiveLayer, onLayerRemoved, getElementLayer, syncLayerZOrder, userLockedLayersOf, toastLayersLeftAsIs, latticeOwnerLayer } from './layers.js';
import { OVERRIDE_COLOR_ATTR, applyColorOverride } from './editor-piece-override.js';
import { latticeChains, JOINT_TOL, minPieceLength } from './editor-lattice-chains.js';
import { STRIPE_ATTR } from './editor-stripe-tool.js';
import { lcgPoints } from '../core/terrain.js';
// T48 (SE13 Slice 2): the pure boundary-cutting engine (T47) — computePattern's
// 'boundary' extent branch calls insideSpans directly (no re-derivation of
// L/A/C crossing math here); primitivesBBox is _resolveExtent's own
// boundary-bbox pre-filter, same reuse discipline as everything else in
// this file's own header comment. collinearSpans is T49's own "fix first"
// (an edge-collinear scan line's own span, unioned in unless Border is on).
// shapeToInnerBoundaryPrimitives (T51) is generatePattern's own live-wiring
// need: generatePattern's own 'boundary' branch calls it on the linked
// element (see BOUNDARY_REF_ATTR below) — the ONE place in this codebase
// that actually does the async DOM lookup _resolveExtent's own doc comment
// defers to "Slice 3's own live-wiring caller".
import {
  insideSpans, primitivesBBox, collinearSpans, shapeToInnerBoundaryPrimitives, shapeToPrimitives,
  insetGeneratedPresetPathDToPrimitives, insetPathDToPrimitives, primitiveHitAt, sizedBoardRegion,
} from './editor-lattice-boundary.js';
// T73 (SE14b): the per-primitive <-> combined-d conversions the contour's
// OWN N-segment rendering (properties-shape-lattice.js) and this file's
// own multi-element boundary resolution (_resolveBoundaryPrimitives,
// below) both need — a LEAF module (no import of this file, or anything
// that imports it), so no circular-dependency risk pulling it in here.
import { joinSegmentPathsIntoClosedD, primitiveToPathD } from './editor-shape-lattice-generator.js';
// H23 item 66: the inset-algorithm-independent fallback distance check (see
// `trueContourPrimitives`'s own doc comment below) -- a leaf module (no
// import of this file), no circular-dependency risk.
import { distToPrimitive } from './editor-primitives.js';
// T82 item 2: a Shape Lattice following the frame (contour.fromFrame) must skip the frame's own inset
// window -- contourFromFrameOf gates on exactly that (not "any frame exists"); frameWindowHoleLoop and
// frameContext are each a leaf/near-leaf (contour-from-frame.js, editor-frame-profile.js) that don't import
// this file, so no circular-dependency risk pulling them in here either.
import { contourFromFrameOf, frameWindowHoleLoop } from './contour-from-frame.js';
import { frameContext } from './editor-frame-profile.js';

// SE7k: `constrain` (direction-guessing) was removed from editor-lattice.js
// — this file never called it (only re-exported it), and nothing imports
// it from HERE either (checked: every consumer of this module pulls its
// own specific names, none of them this re-export list) — swept along
// with its sole real caller in editor-interaction.js.
export { toLattice, fromLattice, latticeCrossings };

/** data-lattice-gen="<PATTERN.id>" marks an element as OWNED by a
 *  Generate/Regenerate run — a sibling attribute to editor-lattice.js's
 *  own LATTICE_ATTR (data-lattice="rail"|"tie"|"node"), not a new
 *  element shape. See SE7B design §2 for the ownership/detach rules. */
export const OWNERSHIP_ATTR = 'data-lattice-gen';

/** H23 item 66 (Fred, screenshot — T13 w/ Offset from frame: a generated tie landed ON the
 *  contour, half inside the green border): the declared minimum gap a generated TIE's own
 *  stroke (and end nodes) must clear beyond the contour/boundary, ON TOP of the tie's own
 *  half-width (already subtracted by the existing inset/end-rule math) and the contour's own
 *  half-width (already subtracted by `_resolveBoundaryPrimitives`'s own inset, when not in
 *  centerline mode) — this constant is ONLY the extra declared margin, not the whole formula.
 *  Never applied in centerline mode (`usesContourCenterline`): Fred's own explicit, tested
 *  choice there is for a tie/rail to touch/overlap the shown contour's own centerline exactly
 *  (`tests/shape-lattice-rails-on-contour.test.js`) — this rule must never fight that.
 *  A judgement-call default (not yet tuned against a live board, open to Fred's own review):
 *  big enough to read as a real, visible gap; small enough not to force dropping ties on a
 *  tightly-packed pattern. RAILS are unaffected — only ties were ever reported touching. */
export const TIE_CONTOUR_CLEARANCE_IN = 0.05;

/** How far (model in) a rail/tie end may sit from a contour piece and still be ON it: the contour's own known
 *  precision ceiling (T73 AMEND 3: it round-trips through a 3-decimal-rounded `d` string). computePattern's
 *  contour attribution and the Fusion manifest's re-attribution after a cut (H23 item 94) both read it. */
export const CONTOUR_HIT_TOL_IN = 2e-3;

/**
 * T76 (SE17, Fred: "I want ties on a layer and rails on another and nodes
 * another"): a generated lattice pattern's own FOUR kinds of drawn content
 * — Contour, Rails, Ties, Nodes — each live on their OWN ordinary layer
 * (own visibility/colour/carve config; drag-reorder = draw stacking, eye =
 * show/hide), one pattern record shared across all four. Declared ONCE so
 * the layer defaults (name + starting tooling) and the Fusion sketch BUILD
 * ORDER both read from the very same table — never two independently-
 * drifting copies of "which kind comes first".
 *
 * Order here IS the Fusion build order: contour -> rails -> ties -> nodes,
 * Fred's own FIXED dependency order (advisor-measured: a direct cross-
 * sketch constraint is refused, so each later sketch must PROJECT the
 * curves it relates to from an earlier one — rails project the contour's
 * own segments, ties project rail curves, nodes project rail/tie curves).
 * This is NOT the app's own layer STACKING order, which the user drag-
 * reorders in the layers panel independently of anything below (ROADMAP.md
 * SE17: "The APP stacking order is independent of the FUSION sketch build
 * order, which stays contour -> rails -> ties -> nodes").
 *
 * `rails`/`ties`/`nodes` tooling is the recovered SE7b starting point
 * (Fred tuned these live before; SE7i's own removal of the three-layer
 * split was about the SPLIT itself, per Fred's "I don't mind if all
 * lattice geometry is in one layer" — never a complaint about these
 * specific numbers). `contour` has no such precedent (a NEW kind-layer,
 * SE7b never had one) — left at `addLayer`'s own generic TOOLING_DEFAULTS
 * rather than inventing a tuned number with no basis.
 */
export const LATTICE_FUSION_BUILD_ORDER = Object.freeze(['contour', 'rails', 'ties', 'nodes']);

// Fred: "I think lattice should be created with the 3d relief off by default" -- every kind layer starts with
// carve:false (the layer row's 3D toggle off); turning it on is one click, and it is never forced back off.
export const LATTICE_KIND_LAYER_DEFAULTS = Object.freeze({
  contour: Object.freeze({ name: 'Contour', carve: false }),
  rails: Object.freeze({ name: 'Rails', depth: 0.15, profile: 'vbit', angle: 90, carve: false }),
  ties: Object.freeze({ name: 'Ties', depth: 0.08, profile: 'vbit', angle: 90, carve: false }),
  nodes: Object.freeze({ name: 'Nodes', depth: 0.12, profile: 'ballnose', angle: 90, carve: false }),
});

/** T49 (SE13 §1): the boundary-shape LINK — "linked by id, not copied;
 *  editing it refills with the same seed" needs a stable per-element
 *  identity, which nothing in this editor carried before this (`data-layer`
 *  is layer MEMBERSHIP, not identity). Stamped once, on first pick, onto
 *  the chosen element (`stampBoundaryRef` below); `PATTERN.boundary.shapeId`
 *  stores the same value. Picking a different shape later stamps a NEW id
 *  onto the new element and updates `shapeId` — the OLD element's own tag
 *  is left in place, inert (nothing reads an orphaned one), matching this
 *  codebase's own "don't retroactively clean up unrelated content"
 *  convention (design doc §1). */
export const BOUNDARY_REF_ATTR = 'data-boundary-ref';

/** T72 (AMEND 2, Fred's phone screenshot: 3 param-handle dots floating
 *  over an EMPTY board before any shape exists): `PATTERN.shape.source`
 *  is ALREADY `'generated'` on a layer that has never touched the Shape
 *  Lattice tool at all — `PATTERN_DEFAULTS.shape.source` is `'generated'`
 *  by default (this file's own `shape:` block below), and `currentShape`
 *  (properties-shape-lattice.js) lazily materializes `p.shape` from that
 *  SAME default the first time anything reads it — so "source is
 *  generated" alone can never distinguish "the tool actually ran Generate
 *  once" from "nothing has touched this field yet". `buildSketchManifest`
 *  (editor-sketch-manifest.js) already solved exactly this ambiguity for
 *  its own `hasShape` gate, with the SAME extra check: `extent.mode ===
 *  'boundary'` is set ONLY by `regenerateSilhouette` after a real
 *  Generate/Regenerate has actually linked a silhouette. Declared once,
 *  here, so both callers read the identical signal rather than
 *  maintaining two copies of the same two-part condition. */
export function hasGeneratedSilhouette(pattern) {
  return !!(pattern.shape && pattern.shape.source === 'generated' && pattern.extent && pattern.extent.mode === 'boundary');
}

/** T73 AMEND 3 (Fred: "I need rails to coincide to contour"): true exactly
 *  when a Shape Lattice's rail/tie ends must reach the contour's own RAW
 *  centerline (zero inset), rather than stopping short by the contour's
 *  own half-stroke-width — i.e. a generated silhouette whose contour is
 *  actually shown (SE14c's checkbox). "When the contour checkbox is OFF,
 *  keep today's behaviour" (the amend's own words) is exactly `false`
 *  here, unconditionally, regardless of any Border-feature width setting
 *  (Border is a separate, optional decorative clone — irrelevant to where
 *  rails/ties end). Declared once; both `_resolveBoundaryPrimitives`
 *  below (the app's own drawing) and `shapeHalfInset` (editor-sketch-
 *  manifest.js, the SAME clip boundary for the manifest) import this, so
 *  neither can drift from the other. */
export function usesContourCenterline(pattern) {
  if (!hasGeneratedSilhouette(pattern)) return false;
  return ({ ...PATTERN_DEFAULTS.contour, ...(pattern.contour || {}) }).show !== false;
}

/** T73 (SE14b): the per-segment element's own index within its contour —
 *  a new, second attribute alongside BOUNDARY_REF_ATTR (which N sibling
 *  elements now all share the SAME value of) so `_findBoundaryElements`
 *  below can return them in the CORRECT connectivity order (DOM child
 *  order is not guaranteed to match — a color-picker's own `.clone()`
 *  path, or a future re-ordering, could disturb it) and so a color-write
 *  can map "this clicked element" back to "this `shape.segments[i]`". */
export const CONTOUR_SEG_INDEX_ATTR = 'data-contour-seg';

/** T49/T73: find every live element a PATTERN.boundary.shapeId links to,
 *  on ANY visible layer (a boundary shape need not live on the SAME layer
 *  the Lattice pattern itself generates into — same "anyVisibleLayer"
 *  relaxation Select/Node mode's own hit-test already uses), returned in
 *  `CONTOUR_SEG_INDEX_ATTR` order. Returns `[]` if the id is unset or
 *  every element was deleted — the caller's own "declined gracefully"
 *  fallback (same shape `insideSpans` itself uses for a degenerate
 *  boundary) covers that, not an exception here.
 *
 *  T58 (SE14 Slice 3): exported (same underscore-kept convention as
 *  `stampBoundaryRef`/`_resolveExtent` below) — the Shape Lattice tool's
 *  own Generate needs to find its ALREADY-linked silhouette element(s) (to
 *  update their `d` in place, keeping the same link) before calling
 *  `generatePattern`, the same lookup this file already had exactly one
 *  internal caller for.
 *
 *  T73: was `_findBoundaryElement` (singular, returned the FIRST match
 *  and stopped) — a HAND-PICKED boundary (Box Lattice, or Shape Lattice's
 *  own "Pick shape…") is still always exactly one arbitrary element, so
 *  this plural form degrades to a length-1 array for that case with no
 *  separate code path needed; a GENERATED Shape Lattice silhouette is now
 *  N per-segment elements sharing one `shapeId`, which the old singular
 *  form would have silently truncated to "just the first segment" for
 *  every caller (fill-clip resolution, the contour-color swatch, the
 *  hand-edit-detection compare) — not a hypothetical, the actual reason
 *  this changed. Elements missing `CONTOUR_SEG_INDEX_ATTR` (a hand-picked
 *  shape never has it) sort last, in original order, which is a no-op
 *  for the length-1 case. */
export function _findBoundaryElements(editor, shapeId) {
  if (!editor || !editor._sketchLayer || !shapeId) return [];
  const children = editor._sketchLayer.children().toArray();
  const matches = children.filter((ch) => ch && ch.node && ch.node.getAttribute(BOUNDARY_REF_ATTR) === shapeId);
  const segIndex = (ch) => {
    const raw = ch.node.getAttribute(CONTOUR_SEG_INDEX_ATTR);
    return raw == null ? Infinity : Number(raw);
  };
  return matches.sort((a, b) => segIndex(a) - segIndex(b));
}

/**
 * T50: the effective stroke width a boundary shape actually renders with —
 * shared by the manifest's own `shapeHalfInset` AND
 * `_resolveBoundaryPrimitives`'s own inward-offset amount (T51), so the
 * two always agree.
 *
 * T72 (AMEND 3, Fred: "boundary width auto doesnt seem to apply"): 'auto'
 * (`pattern.contour.width == null`) used to fall back to the LIVE boundary
 * element's own `stroke-width` unconditionally — correct for a HAND-PICKED
 * boundary (T49's own original ruling: inherit whatever that shape is
 * actually drawn with), but wrong for the Shape Lattice tool's OWN
 * generated silhouette, whose drawn stroke is ALWAYS a fixed, thin
 * hairline (SILHOUETTE_STROKE_WIDTH — regenerateSilhouette's own T68
 * AMEND1 rule), never a meaningful "auto" value. For a generated
 * silhouette specifically, 'auto' now means the SAME `widths.rails` the
 * manifest's own `stroke_width` parameter and every rail/tie already use
 * — and, since `widths` is read fresh on every call (no cached value), it
 * follows live when the lattice stroke width changes.
 *
 * T74 AMEND 1 (Fred: "if draw boundary is off I shouldn't see it at all"):
 * renamed from `_effectiveBorderWidth` — the retired Border clone's own
 * `border.enabled`/`border.width` gate is gone; the ONE contour width is
 * now `pattern.contour.width` (null = auto), read regardless of the
 * `contour.show` on/off toggle (callers already gate drawing on `show`
 * separately; this function only ever answers "how wide, if drawn").
 */
function _effectiveContourWidth(boundaryEl, pattern, widths) {
  const contour = pattern.contour || {};
  if (contour.width != null) return contour.width;
  if (hasGeneratedSilhouette(pattern)) return widths.rails;
  const strokeAttr = boundaryEl.attr('stroke');
  const sw = parseFloat(boundaryEl.attr('stroke-width'));
  if (strokeAttr && strokeAttr !== 'none' && sw > 0) return sw;
  return 0;
}

/** T49: stamp (or reuse) a stable id on a freshly-PICKED boundary element
 *  — idempotent (re-picking the SAME element keeps its existing id rather
 *  than minting a second one, so a stale `PATTERN.boundary.shapeId` from
 *  before a re-pick can't orphan the link by accident). Same id shape
 *  `PATTERN.id` itself already uses (design doc §1). */
export function stampBoundaryRef(el) {
  if (!el) return null;
  let id = el.attr(BOUNDARY_REF_ATTR);
  if (!id) {
    id = `b-${Date.now().toString(36)}`;
    el.attr(BOUNDARY_REF_ATTR, id);
  }
  return id;
}

/** T49: a SE13 Slice 1 primitive list, in a boundary element's own LOCAL
 *  frame (shapeToPrimitives' own contract), baked into WORLD/model-space
 *  inches — `worldPoint` (editor-coords.js) already bakes a live element's
 *  transform for a single point (used elsewhere in this file for a
 *  detached lattice piece's own identity points); this applies the same
 *  bake to every primitive's own point-like field. CIRCLE/A radii and A's
 *  own `phi` are scaled/rotated by the transform's effective UNIFORM
 *  scale/rotation (measured once, from how the origin and the local
 *  +x-axis unit point both move under the SAME `worldPoint` bake) — exact
 *  for the common case (translate + uniform scale + rotation, everything
 *  a Select-mode drag on a rect/circle/ellipse/polygon/path produces
 *  today), a disclosed simplification for a non-uniform-scale transform
 *  (WORK-LOG-lane-b.md, T49). */
function _bakeWorldTransform(el, primitives) {
  const origin = worldPoint(el, { x: 0, y: 0 });
  const xTip = worldPoint(el, { x: 1, y: 0 });
  const scale = Math.hypot(xTip.x - origin.x, xTip.y - origin.y) || 1;
  const rot = Math.atan2(xTip.y - origin.y, xTip.x - origin.x);
  const wp = (p) => worldPoint(el, p);
  return primitives.map((prim) => {
    switch (prim.type) {
      case 'L': return { type: 'L', p0: wp(prim.p0), p1: wp(prim.p1) };
      case 'C': return { type: 'C', p0: wp(prim.p0), p1: wp(prim.p1), p2: wp(prim.p2), p3: wp(prim.p3) };
      case 'CIRCLE': {
        const c = wp({ x: prim.cx, y: prim.cy });
        return { type: 'CIRCLE', cx: c.x, cy: c.y, r: prim.r * scale };
      }
      case 'A': {
        const c = wp({ x: prim.cx, y: prim.cy });
        return {
          type: 'A', cx: c.x, cy: c.y, rx: prim.rx * scale, ry: prim.ry * scale,
          phi: prim.phi + rot, theta1: prim.theta1, dTheta: prim.dTheta,
        };
      }
      default: return prim;
    }
  });
}

/** Audit (batch 2): ONE rule -- a contour piece never carries a transform. A Select move leaves one
 *  (translateSelection); baked into its own `d` on release (editor-interaction.js handleEnd), so every contour
 *  reader (fill key, the refill's clip, scissors/stripe hit-tests, detach, regenerate) sees the piece where it is
 *  drawn. Before, each read the transform differently -- the refill clipped against the UNmoved d, or applied
 *  piece 0's transform to the whole contour. No-op without a transform or for a d that isn't one primitive. */
export function bakeContourPieceTransform(el) {
  if (!el || !el.node || !el.node.getAttribute('transform')) return false;
  const prim = primitiveFromContourD(el.node.getAttribute('d'));
  if (!prim) return false;
  const [baked] = _bakeWorldTransform(el, [prim]);
  el.attr({ d: primitiveToPathD(baked, CONTOUR_D_DIGITS), transform: null });
  return true;
}

/**
 * T49/T51: PATTERN.boundary.shapeId -> resolved WORLD-space primitive
 * list, or `[]` if unlinked/deleted (declined gracefully, same convention
 * as everywhere else in this design). The ONE place `shapeToPrimitives`/
 * `shapeToInnerBoundaryPrimitives` (async) is actually called against a
 * LIVE element — see this file's own import comment for why that's
 * deliberately not inside `_resolveExtent` itself.
 *
 * T51 (advisor review of T50): cuts against the shape's own TRUE
 * inward-offset boundary now (`shapeToInnerBoundaryPrimitives`), not the
 * raw shape — T50's own per-crossing scan-direction shrink is gone
 * entirely (it only happened to be exact at a circle's own center row;
 * elsewhere it left rails sitting INSIDE the visible stroke band — see
 * WORK-LOG-lane-b.md, T51). The inset happens HERE, in the element's own
 * LOCAL frame, using its own LOCAL `stroke-width` — same units SVG's own
 * default (non-`vector-effect`) stroke rendering already scales with the
 * element's transform, so `_bakeWorldTransform` below correctly scales
 * the inset amount right along with the rest of the shape's own geometry
 * for a scaled boundary element, not just its raw path coordinates.
 */
async function _resolveBoundaryPrimitives(editor, PATTERN, boundary, widths, halfWidthOverride, collapseFallback) {
  const shapeId = PATTERN.boundary && PATTERN.boundary.shapeId;
  const boundaryEls = _findBoundaryElements(editor, shapeId);
  if (!boundaryEls.length) return { boundaryEl: null, boundaryEls, primitives: [] };
  const boundaryEl = boundaryEls[0]; // representative: width/transform (T73: identical across every segment of the SAME generated contour, by construction — never individually transformed)
  const edge = boundary.edge || PATTERN_DEFAULTS.boundary.edge;
  // T73 AMEND 3: a Shape Lattice with its contour shown clips rails/ties
  // to the contour's own RAW centerline (zero inset), same as an explicit
  // edge:'centerline' choice — see usesContourCenterline's own doc comment.
  // H23 item 66 (Fred, screenshot): a generated TIE must keep a declared
  // clearance from the contour "with and without Offset from frame" -- no
  // carve-out for the contour-shown case, unlike AMEND 3's own rails/ties-
  // share-one-rule design (AMEND 3's own test only ever exercised RAILS,
  // confirmed by reading it -- `tests/shape-lattice-rails-on-contour.
  // test.js` never builds a tie at all, only asserts it BY COMMENT). So:
  // `halfWidthOverride` (the TIE-specific caller below, only) BYPASSES
  // the auto-detected `usesContourCenterline` zeroing -- ties get their
  // own declared clearance regardless of whether the contour is shown.
  // An EXPLICIT `edge:'centerline'` choice in the Pattern panel is a
  // direct, separate user preference and is still honored unconditionally
  // (flagged in WORK-LOG for Fred's own review: this is a judgment call
  // reconciling two of his own requests, not an obviously-settled one).
  const halfWidth = edge === 'centerline'
    ? 0
    : halfWidthOverride ?? (usesContourCenterline(PATTERN) ? 0 : _effectiveContourWidth(boundaryEl, PATTERN, widths) / 2);
  // T73 (SE14b): a GENERATED contour is now N per-segment elements
  // sharing one shapeId — shapeToInnerBoundaryPrimitives's own per-TYPE
  // dispatch (rect/circle/ellipse/polygon/path/text) has no "N paths"
  // case, and never needs one: a hand-picked boundary (Box Lattice, or
  // Shape Lattice's own "Pick shape…") is still always exactly one
  // element of whatever type the user drew, so that path is UNCHANGED
  // below. For N>1, join each segment's own `d` into ONE combined closed
  // `d` first (the SAME primitive-list-to-`d` relationship
  // `primitivesToPathD`/`primitiveToPathD` already declare, just run
  // backwards) — from there it's the IDENTICAL `d`-string-in/primitives-
  // out inset call a single-path boundary already used.
  let localPrimitives;
  // H23 item 66: did the inset-at-`halfWidth` collapse (self-intersect to
  // nothing)? Captured BEFORE either branch's own raw-read fallback runs,
  // so `collapseFallback` (the TIE-specific caller below, only -- the
  // rails' OWN already-resolved, smaller-inset primitives) can stand in
  // for it INSTEAD of the raw boundary: a wider tie-only inset is more
  // likely to collapse a narrow/concave region than the rails' own
  // smaller one ever does (MEASURED live, a 50-seed sweep: template_4/8/17
  // each showed a tie short of its own declared clearance by an amount
  // consistent with silently landing back on the raw centerline) -- the
  // raw boundary gives ties ZERO clearance there, while the rails' own
  // inset (already proven non-collapsing moments earlier, in the SAME
  // call) gives them AT LEAST what rails already safely get, never worse
  // than before this item.
  let collapsed = false;
  if (boundaryEls.length > 1) {
    // insetGeneratedPresetPathDToPrimitives's own halfWidth<=0 case
    // already degrades to the raw, un-inset primitives (its own inner
    // insetPathDToPrimitives call does that first) — the SAME 'centerline'
    // edge-mode behavior the single-element branch below gets from
    // shapeToInnerBoundaryPrimitives, so this one call covers both.
    const combinedD = joinSegmentPathsIntoClosedD(boundaryEls.map((el) => el.attr('d') || ''));
    localPrimitives = insetPathDToPrimitives(combinedD, halfWidth);
    collapsed = !localPrimitives.length && halfWidth > 0;
    if (!localPrimitives.length) localPrimitives = collapsed && collapseFallback ? [] : insetGeneratedPresetPathDToPrimitives(combinedD, halfWidth);
  } else {
    localPrimitives = await shapeToInnerBoundaryPrimitives(boundaryEl, halfWidth);
    collapsed = !localPrimitives.length && halfWidth > 0;
    // T72 (bug: the default Bottle preset generated 0 rails/ties after T71's
    // own contour-size inset): a collapsed inner-offset boundary (self-
    // intersection — see insetPathDToPrimitives's own T72 doc comment,
    // editor-lattice-boundary.js) silently zeroed the ENTIRE lattice fill.
    // Falling back to the raw, un-inset boundary is only safe for a
    // GENERATED preset's own silhouette (a numerical curve-fitting artifact,
    // never a feature the user actually drew thin on purpose) — a
    // HAND-PICKED boundary shape keeps declining to `[]` on collapse
    // unchanged (editor-lattice-boundary.test.js's own "thin arm... the
    // WHOLE shape declines" case documents why: using the raw edge there
    // would put rails ON TOP of a stroke the user genuinely drew that thin).
    if (collapsed && PATTERN.shape && PATTERN.shape.source === 'generated' && !collapseFallback) {
      localPrimitives = await shapeToPrimitives(boundaryEl);
    }
  }
  if (collapsed && collapseFallback) return { boundaryEl, boundaryEls, primitives: collapseFallback };
  const primitives = _bakeWorldTransform(boundaryEl, localPrimitives);
  // T82 item 2: fromFrame's own hole, appended as a second closed loop in this SAME world-space list --
  // insideSpans' own even-odd scan (editor-lattice-boundary.js) already treats an extra closed loop as a
  // hole for free, so rails/ties/nodes (and clipHandRailToBoundary's hand-drawn rail clip, the other caller
  // of this function) all skip it with no change to insideSpans or computePattern themselves. Gated on
  // fromFrame specifically: a hand-picked or non-frame generated boundary is unaffected, same as today.
  const hole = contourFromFrameOf(PATTERN).on ? frameWindowHoleLoop(frameContext(editor)) : null;
  return { boundaryEl, boundaryEls, primitives: hole ? [...primitives, ...hole] : primitives };
}

/** F35 item 54 (Fred: "I don't know what Cells is for"): the tie SPAN modes as the user reads them -- the labels and
 *  tooltips of the Lattice and Shape Lattice "Span" toggles (labelTieSpanButtons). Read from the code that lays them
 *  (ties.span.mode below): 'cells' = a short stub, spanMin-spanMax grid cells long, snapped toward a nearby rail (it
 *  need not reach the next rail); 'rails' = every tie bridges two neighbouring rails exactly (its ends land on them;
 *  the one-ended-ties count applies here only). Labels only: the ids and the behaviour are unchanged. */
export const TIE_SPAN_MODES = Object.freeze([
  Object.freeze({ id: 'cells', label: 'Short stub', title: 'A short tie, span min-max grid cells long, snapped toward a nearby rail (it need not reach the next rail)' }),
  Object.freeze({ id: 'rails', label: 'Rail to rail', title: 'Every tie bridges two neighbouring rails exactly: its ends land on the rails' }),
]);
/** Give a panel's span buttons ({ cells, rails } elements) their declared label + tooltip. */
export function labelTieSpanButtons(buttons) {
  for (const m of TIE_SPAN_MODES) {
    const b = buttons && buttons[m.id];
    if (b) { b.textContent = m.label; b.title = m.title; }
  }
}

export const PATTERN_DEFAULTS = {
  spacing: 0.25,
  // SE7h (Fred: "invert rails and ties so rails are vertical"): default
  // 'horizontal' — an existing saved pattern from before this field
  // existed has no `orientation` key at all, and `computePattern`'s own
  // `{ ...PATTERN_DEFAULTS, ...PATTERN }` merge reads that as
  // 'horizontal' (today's only behavior), so no migration is needed.
  orientation: 'horizontal',
  // T75 (LAT-SIZE): the declared OUTSIDE size (real inches, either axis
  // nullable) BOTH lattice tools' own fill/contour area now share —
  // null/unset auto-defaults to board-minus-CONTOUR_SIZE_INSET_IN,
  // centred (`sizedBoardRegion`, editor-lattice-boundary.js). RETIRES the
  // old `margin` field (SE7c: "inset the 'board' extent by this many
  // LATTICE CELLS on every side, so a generated rail/tie/node never sits
  // exactly on the board edge") as a driver — an old saved pattern's own
  // margin converts to an equivalent `size` ONCE on read (app-init.js's
  // own MIGRATIONS, 'box-lattice-margin-to-size'), so this never changes
  // what an existing save actually renders. A 'rect' extent is still an
  // explicit caller-given rectangle, used as given, unrelated to `size`.
  size: { width: null, height: null },
  // T56 (Fred: "your usual lattice is much denser than what I need... I
  // want 6-7 rails and 8-10 ties"): `mode:'count'` was the T56-era
  // default — a seeded pick within `count`, evenly distributed across the
  // extent's own rows (see `_railRowsByCount`) — declared alongside
  // `every`/`offset` rather than replacing them, so `mode:'every'` (the
  // ORIGINAL behavior) stays a real, supported alternative, not a removed
  // one. `computePattern`'s own merge (below) is careful NOT to let an
  // EXISTING saved pattern's `rails` object (written before `mode`
  // existed, so it never got serialized) silently inherit whatever this
  // default currently is — see that merge's own comment.
  // RAIL-SPACING (Fred: "spacing means rail-to-rail" / "origin anchor is
  // top center bottom edge" / "count and spacing can both be used at the
  // same time now"): `mode:'spacing'` — a NEW, DECLARED alternative
  // alongside 'every'/'count' above (never replacing them: an existing
  // saved pattern's `rails.mode` is read back exactly as it was written,
  // by the SAME `mode: PATTERN.rails.mode || 'every'` fallback
  // `computePattern` already uses — a pattern from before this feature
  // existed has no `mode:'spacing'` to inherit, so its geometry is
  // untouched). `anchor` ('start'|'center'|'end' — UI: Top/Center/Bottom
  // for horizontal rails, Left/Center/Right for vertical, R7's job):
  // the first rail sits ON that boundary edge (or the centre line for
  // 'center'), repeating by `spacing` toward/across the boundary;
  // anything that would fall outside is dropped. `spacing`: real INCHES,
  // rail-to-rail — genuinely OFF-GRID is fine (Fred: "off-grid is fine" —
  // this supersedes an earlier "whole number of grid steps" sentence in
  // the same ROADMAP entry; see `_railRowsBySpacing`'s own doc comment
  // for the one place that distinction actually matters: how a rails-
  // anchored tie measures the gap between two rails). `spacingCount`:
  // OPTIONAL — deliberately NOT named `count` (that key is already the
  // [min,max] SEEDED RANGE the 'count' mode above reads — a single
  // optional integer under the same name would silently change type
  // depending on `mode`, exactly the kind of ambiguity this file's own
  // "declare it, don't infer it" convention exists to avoid). Null/unset
  // = fill the boundary; a number = exactly N rails from the anchor
  // ('center': N rails centred on the centre line, symmetric first).
  // R7 carry-over 1 (Fred, advisor review): `mode:'spacing'` becomes the
  // default for a BRAND-NEW pattern (this default is ONLY ever read by
  // `freshPattern` below — `computePattern`'s own merge, unchanged, still
  // reads an EXISTING saved pattern's own explicit `rails.mode`, or falls
  // back to 'every' when `PATTERN.rails` exists but never serialized a
  // `mode` at all — so this line change touches NOTHING about how an old
  // pattern resolves; see that merge's own comment, and this file's own
  // R7 WORK-LOG entry for the regression test that proves it).
  rails: {
    mode: 'spacing', count: [6, 7], every: 2, offset: 0,
    anchor: 'center', spacing: 1, spacingCount: null,
    // Rails custom-position + lock slice (seat D 2026-10-16; advisor 45, Fred's pre-decided design): a Pull-
    // applied rail's own row, keyed by its Send-tagged railId (editor-lattice.js's RAIL_ID_ATTR) -- NEVER by
    // array index, since Pull can touch any one rail independent of the others. `at` = the SAME offset-fraction
    // semantics protectedRails[].at already uses (core/pull-rails.js's own matchPulledRails is the one writer).
    // `locked: true` means a canvas drag on this rail does NOT persist (editor-interaction.js's own "moving
    // alone never protects" rule, unchanged for every OTHER rail); unlocking lets the user drag it, and that
    // drag updates ITS OWN `at` here. An old saved pattern has no `rails.custom` key at all, so this empty
    // default changes nothing it didn't already do -- Generate's own row placement is untouched when it's empty.
    custom: [],
  },
  // T30 (Fred: "don't limit it to rails, but do snap to them"): default
  // anchor flips 'rails' -> 'free' + railSnapRows (a free end within this
  // many rows of a rail moves onto it; 0 = off). 'rails' strict mode
  // stays available (ties.anchor='rails' in the UI/a saved pattern) and
  // is untouched by railSnapRows — see _tieSpanForColumn's own comment.
  // T30 AMEND (Fred): this is now the ONE railSnapRows value — the
  // hand-drawn Lattice tool's live tie-drag snap (editor-interaction.js)
  // reads THIS same PATTERN.ties.railSnapRows too, not a second default
  // of its own, so the Pattern panel's field drives both surfaces.
  // T56: `mode:'count'` is the new default (same "declare both modes,
  // don't remove the old one" shape as `rails` above) — `density`/
  // `anchor` are still read, but only when `mode:'density'`.
  // T56 AMEND (Fred, having viewed the advisor's own rendered options and
  // picked "B" — 7 rails, 13 SHORT-stub ties — as fine): count-mode's own
  // tie SPAN is `span.mode`. `'cells'` — the ORIGINAL spanMin/spanMax
  // grid-cell stub behavior (still `_applyRailSnap`'d toward a nearby
  // rail, same as today), just with COUNT-based column selection (a
  // seeded count of DISTINCT columns) standing in for the old per-column
  // density gate — was the default here through T56/T66. `'rails'` (every
  // tie bridges exactly `span.rails` adjacent rail rows, ends always ON a
  // rail — my own FIRST guess at the default, before Fred actually viewed
  // the rendered options) was kept as a real, declared alternative, never
  // dropped.
  // T67 AMEND #4 (Fred, live: "ties needs to be coincident to their
  // rails" — a floating tie-stub mid-span has no rail to actually be
  // Coincident TO, which is what T64's own tie-on-rail wiring was always
  // meant to declare): `span.mode:'rails'` is now the DEFAULT — every
  // tie bridges exactly ONE pair of adjacent rails, both ends ALWAYS ON a
  // rail, so the manifest's own tie-on-rail Coincident (already-existing
  // machinery, not new) fires for BOTH ends of EVERY tie, not just the
  // ones that happen to land on a rail by chance. `'cells'` stays a real,
  // declared alternative (not deleted) for whoever wants a floating stub
  // on purpose. `maxRailGaps:1` (rails-mode only) means no gap-size
  // variety unless raised.
  // T67 AMEND 3+4 (Fred: "i dont want it to be always rail to rail, in
  // the addin we can allow to have one end free" -> refined to "one
  // setting: number of one ended ties; I'll usually want 1 or 2"):
  // `ties.oneEnded` (default 1) — exactly this many of the seeded `count`
  // ties (rails-mode span still the mechanism) start on a rail and end
  // FREE (a short stub that deliberately does NOT reach the next rail),
  // clamped to however many ties actually exist; every OTHER tie still
  // bridges rail-to-rail exactly as amend #4 above describes. NEVER a
  // tie with BOTH ends free — the free end is always the SECOND one,
  // anchored at a real rail row on its own start. A saved pattern with
  // no `oneEnded` key reads this same default (1), same "declare the new
  // field, don't silently change old behavior for a key that's absent"
  // convention this file already uses throughout.
  // T57 (advisor, from viewing T56's own render: ties clustered in one
  // half of the board): `spread:'stratified'` (default) — one tie per
  // equal-width column zone, wrapping past the declared minimum count
  // (see `_chooseTieColumns`'s own doc comment); `'random'` (T56's own
  // original per-column-scored selection) is kept as a real alternative.
  ties: {
    mode: 'count', count: [8, 13], spread: 'stratified', span: { mode: 'rails', rails: 1 }, maxRailGaps: 1,
    oneEnded: 1,
    density: 0.4, spanMin: 1, spanMax: 3, columns: null, anchor: 'free', railSnapRows: 1,
    // T77 (TIE-GAP, Fred: "in ties I want a minimum space apart"): real
    // INCHES (not a lattice-cell count, matching Widths' own "0.05"
    // steppers per the dispatch" convention above) -- the LEAST distance
    // allowed, measured along the rail direction, between two GENERATED
    // ties whose own spans occupy the same or an adjacent rail gap (see
    // `_enforceTieMinSpacing`'s own doc comment for the exact rule and why
    // "adjacent gaps" is included). Hand-added/dragged ties are exempt --
    // this only ever filters `computePattern`'s own seeded candidate list.
    // A saved pattern with no `minSpacing` key reads this same default
    // (0.5), same "declare the new field, don't silently change old
    // behavior for a key that's absent" convention this file already uses
    // throughout -- 0.5in is also loose enough that most EXISTING seeded
    // patterns already satisfy it without ever dropping a tie.
    minSpacing: 0.5,
  },
  // SE7h ADD-ON 2 (Fred: "add a check box for nodes at rail end"):
  // default false — the crossings loop below deliberately SKIPS rail
  // endpoints (see its own comment), so a rail with no crossing tie ends
  // bare unless this flag adds one there explicitly. false keeps every
  // existing saved pattern (no `railEnds` key) reading identically to
  // today via the `{ ...PATTERN_DEFAULTS, ...PATTERN }` merge.
  nodes: { ends: true, crossings: true, railEnds: false },
  // SE7g AMEND (Fred): per-kind colors — SE9's rule (stroke === fill,
  // per element) applies here too, so a generated piece's own color is
  // fully described by one hex per kind. Persisted with the rest of
  // PATTERN (editor-io.js's data-lattice-pattern is a whole-object
  // JSON.stringify, no field whitelist, so this needs no changes there).
  // T72 (AMEND 2, Fred: "I want the contour to be colored too"): `contour`
  // joins the SAME declared table — a distinct hue (green), never black,
  // so a freshly-Generated contour never looks like an unstyled default
  // stroke. Shape-Lattice-only (a plain box Lattice layer has no contour
  // to color); SE14b's own later per-segment color overrides this per
  // segment once built, same "whole-kind default, per-piece override"
  // shape rails/ties/nodes already establish.
  colors: { rails: '#c62828', ties: '#f9c80e', nodes: '#1a237e', contour: '#2e7d32' },
  // SE7i: absolute INCH values (not factors) — "0.05" steppers" per the
  // dispatch, so a user nudges a real physical width, not a proportion of
  // spacing. Defaults are LATTICE_STYLE's own proportions × this file's
  // default spacing (0.25), computed once here rather than re-derived from
  // the CURRENT spacing on every read: changing Spacing later must not
  // silently re-widen an already-tuned Widths value (same "declared once,
  // independently editable" shape PATTERN.colors already has). NODE-D
  // (Fred: "node size should be entered as diameter not radius"):
  // `nodeDiameter` is what the panel's "Node size" stepper edits directly
  // and what the manifest's own `node_diameter` parameter/Diameter
  // dimension use — every DRAWING call site (emitNode's own `r` param) is
  // a real radius, so each one divides by 2 at the one point it reads
  // this field, rather than emitNode itself changing contract. A saved
  // pattern's own OLD `nodeRadius` value is converted once on read (app-
  // init.js's own MIGRATIONS array, doubled — the same physical node
  // size, just re-expressed).
  // T58 ADD-ON (Fred: "I normally want ties and rails to be the same
  // width"): `linkRailsTies` (default true, a NEW layer's own starting
  // point) ties widths.ties to widths.rails in the panel's own UI (one
  // combined stepper) — `ties` itself is still a REAL, independent field
  // (computePattern/emitSegment read `widths.ties` directly, unaware this
  // link exists at all; the link is a properties-*.js-level UI/write
  // convenience, not a new fill-engine concept). A brand-new layer's own
  // ties DEFAULT now equals rails' own default, not its own previous
  // 0.055 (LATTICE_STYLE.tie.widthFactor*0.25) — Fred's own explicit
  // ruling ("rails = ties = the current rails default"), a disclosed
  // default-VALUE change, not just an added field.
  // T71 (Fred: "Stroke width default to .25"): rails/ties default raised
  // from 0.07 (LATTICE_STYLE.rail.widthFactor*0.25) to a plain 0.25in —
  // covers rails, ties, AND (since T69) the Shape Lattice contour's own
  // slot width, all via this ONE seed value. A saved pattern with its own
  // already-set width is unaffected (defaults only seed a NEW/unset
  // pattern's own widths.rails/.ties).
  widths: {
    rails: 0.25,
    ties: 0.25,
    nodeDiameter: LATTICE_STYLE.node.radiusFactor * 0.25 * 2,  // 0.15
    linkRailsTies: true,
  },
  seed: 42,
  // T48 (SE13 §1): the `extent.mode === 'boundary'` settings, declared now
  // (this slot costs nothing until a consumer reads it — "declare over
  // hand-roll") even though only `computePattern`'s own span-clipping
  // (this slot's `shapeId`/`endRule`/`joints`/`border` are NOT read yet)
  // exists so far. `runs: null` is a DELIBERATE, explicit scope cut for
  // this slice (advisor ruling on SE13 open question 1, T48 dispatch):
  // the color-run/parts sub-cut and its per-piece stored rolls are NOT
  // built — a boundary-filled row/column emits one uniformly-colored
  // segment per inside span, i.e. today's Board-mode look, just shaped to
  // the boundary. Additive later: turning `runs` into the full §1 object
  // (`{stepLen,omitPct,loosePct,palette}`) is new code, not a breaking
  // change to this shape.
  boundary: {
    shapeId: null,
    endRule: 'inset',
    // T50 (advisor finding, from T49's own 04-ending-*.png screenshots): a
    // visibly-stroked boundary shape's fill was cut at the raw path
    // CENTERLINE, so rails ran halfway into the stroke itself (visible
    // through a translucent stroke). 'inner-stroke' (default) cuts the
    // fill at the stroke's own INNER edge instead — what a person actually
    // reads as "inside" a stroked shape. 'centerline' keeps the pre-T50
    // behavior (ignore stroke width entirely) for a caller that wants it.
    edge: 'inner-stroke',
    runs: null,
    joints: { freq: 1, shape: 'circle', size: null },
    // T74 AMEND 1 (Fred: "if draw boundary is off I shouldn't see it at
    // all"): the separate "Border" clone feature (a SECOND, optional
    // outline a user could enable independently of the SE14b contour
    // itself) is RETIRED — `boundary.border` used to live here
    // ({enabled,width,color}); its width concept moves to
    // `contour.width` below (the ONE thing that's now ever drawn), its
    // colour concept was already redundant with `colors.contour` (the
    // Colors row's own swatch, unaffected by this). A saved pattern's
    // old boundary.border fields are migrated once on read (properties-
    // shape-lattice.js's own syncFieldsFromPattern).
  },
  // T58 (SE14 Slice 3): the Shape Lattice tool's own generated-silhouette
  // state (SE14-SHAPE-LATTICE-DESIGN.md §2) — declared here alongside
  // every other per-layer pattern field, not a parallel structure, even
  // though `computePattern`/`generatePattern` never read it themselves
  // (it's consumed only by properties-shape-lattice.js, which resolves it
  // into `PATTERN.boundary.shapeId` + `PATTERN.extent.mode:'boundary'`
  // BEFORE calling the SAME fill engine every other tool shares — "two
  // tools sharing one engine", design doc §1). `params`/`segments` are
  // OVERRIDES onto `editor-shape-lattice-generator.js`'s own PRESETS
  // table — `{}`/`null` means "use that preset's own defaults + gentle
  // seeded jitter", matching `generateSilhouette`'s own documented
  // contract exactly (not re-described here).
  shape: {
    source: 'generated', // 'generated' | 'picked' — design doc §6
    preset: 'hourglass',
    seed: 42,
    params: {},
    segments: null,
  },
  // T72 (SE14c, Fred: "I'd want a checkbox for the actual contour, I still
  // want rails and ties to be contoured but sometimes don't want the
  // contour profile"): OFF still computes the contour and still clips/
  // fits rails+ties to it exactly as ON does (regenerateSilhouette/
  // buildSketchManifest both keep resolving the boundary unconditionally)
  // — only the contour's own drawn segments/manifest entities disappear.
  // A saved pattern with no `contour` key at all (every pattern before
  // this turn) reads `show` as true via the SAME `{ ...PATTERN_DEFAULTS,
  // ...PATTERN }` merge every other field already relies on.
  //
  // T73 (SE14b): `segmentColors[i]` is the per-DRAWN-SEGMENT color
  // override, indexed by PRIMITIVE index — the SAME index `generateSilhouette`'s
  // own `primitives[i]` and the manifest's own `seg{i}` ids already use
  // (NOT `shape.segments[i]`'s topology index: `_segmentToPrimitives`
  // expands a single 'kink' style-segment into 2 primitives, so the two
  // arrays can diverge in length). `regenerateSilhouette` carries this
  // array forward across a regenerate that keeps the SAME primitive count,
  // and resets it (`[]`) when the count changes — a changed count means
  // index i no longer names the same drawn edge.
  //
  // T74 AMEND 1: `width` is the ONE declared width the contour's own
  // drawn segments use (`null` = auto = `widths.rails`, a NUMBER =
  // explicit override) — replaces the retired `boundary.border.width`.
  // Colour is NOT duplicated here: `colors.contour` (the Colors row's own
  // swatch) is already the ONE place for it.
  // F21/F26: `fromFrame` ON = the contour is the frame's OUTER edge (its cut profile) offset by `distance`
  // (+ inward, - outward); `distanceRef: 'outer'` declares this pattern is already in that (current) scheme
  // -- main/app-init.js's `contour-from-frame-outer-edge` migration is the one place that ever needs to know
  // a saved pattern ISN'T, so it must be present here too (a fresh pattern must never look unmigrated).
  contour: { show: true, width: null, segmentColors: [], fromFrame: { on: false, distance: 0, distanceRef: 'outer' } },
};

/** R7 carry-over 2 (RAIL-SPACING ruling 4, "one grid"): the ONE place a
 *  BRAND-NEW pattern is created from PATTERN_DEFAULTS — both lattice
 *  panels' own lazy-creation point (`properties-lattice.js`'s
 *  `_currentPattern` / `properties-shape-lattice.js`'s `currentPattern`,
 *  the ONLY two call sites, confirmed by grepping every
 *  `JSON.parse(JSON.stringify(PATTERN_DEFAULTS))` in this codebase — R7's
 *  own WORK-LOG entry). PATTERN_DEFAULTS.spacing (0.25) is now purely the
 *  fallback-of-fallback: a fresh pattern's own `.spacing` — the lattice's
 *  GRID STEP, read everywhere in this file as `P.spacing` — is stamped
 *  ONCE at creation from the EDITOR's own live toolbar grid
 *  (`editor._grid.spacing`, editor-grid.js), not the lattice-side setting
 *  this ruling retires. An EXISTING saved pattern never calls this at
 *  all (it already has its own `.spacing`, read back by `computePattern`'s
 *  own `{...PATTERN_DEFAULTS, ...PATTERN}` merge exactly as before) — so
 *  migration needs no separate code path: "a saved pattern's own spacing
 *  is still read as its grid step" falls out of the SAME merge that
 *  already existed, untouched. `editor` is optional (defensive — the one
 *  call site with no real layer yet, `_currentPattern`'s own "no layers
 *  at all" branch, still has a real editor to read the grid from in
 *  practice, but this never throws if it somehow doesn't). */
export function freshPattern(editor) {
  const p = JSON.parse(JSON.stringify(PATTERN_DEFAULTS));
  // core/job-timeline.js (seat D, job-timeline step 3 nit): a SEPARATE field from .id below -- .id's presence is
  // already the Generate/Regenerate button's own signal ("has this pattern been generated at least once",
  // properties-lattice.js/properties-shape-lattice.js), so minting it here would flip that label before the user
  // ever presses Generate. jobKey exists from the moment the pattern itself does (panel-open, before any Generate)
  // and moves WITH the pattern object when _ensureKindLayers gives it to a new Rails layer on the first split --
  // core/job-timeline.js's jobProjectOf keys a lattice's step ids on this, not the owner layer's own (shifting) id.
  p.jobKey = `lattice-${Date.now().toString(36)}`;
  const gridSpacing = editor && editor._grid && editor._grid.spacing;
  if (gridSpacing) p.spacing = gridSpacing;
  return p;
}

/** SE7g (Fred: "the generate button needs to automatically use a new
 *  seed"): the ONE seed-rolling function, used by Generate/Regenerate
 *  before every run. Replaces the old standalone Reroll button, which
 *  only ever wrote a fresh value into the Seed field without itself
 *  generating — this is that same draw (a uniform pick over the same
 *  range), just called from the one place that now needs it. */
export function nextSeed() {
  return Math.floor(Math.random() * 1_000_000);
}

/** Row j is a rail row when (j - offset) is a multiple of every. every<=0
 *  is a degenerate PATTERN (a UI stepper shouldn't produce it, but this
 *  is the defensive floor) — "no rails" rather than a modulo-by-zero or,
 *  worse, silently reinterpreting it as "every row". */
function _isRailRow(j, every, offset) {
  if (every <= 0) return false;
  return (((j - offset) % every) + every) % every === 0;
}

function _railRows(jMin, jMax, every, offset) {
  const rows = [];
  for (let j = jMin; j <= jMax; j++) if (_isRailRow(j, every, offset)) rows.push(j);
  return rows;
}

// Large, fixed salts for the "meta" seeded draws below (how MANY rails/
// ties) — offset far past any realistic column or row index so they can
// never collide with a real `_columnSeed(seed, i)` call for an actual
// column/row. Each is combined with `seed` (the only varying operand)
// via a SINGLE `_columnSeed` application — safe, verified directly (see
// _TIES_GEOMETRY_SALT's own comment for the failure mode this avoids).
const _RAILS_COUNT_SALT = 900001;
const _TIES_COUNT_SALT = 900002;
// A column's own tie-GEOMETRY draw (gap size + start position) must NOT
// share a seed with its SELECTION-score draw (`_tieSlotsByCount`'s own
// doc comment) — self-caught bug, found by measuring, not assumed: my
// first attempt combined them as `_columnSeed(seed, col +
// _TIES_GEOMETRY_SALT)` with a large additive salt (matching the OTHER
// two salts above) — but there `col` is the ONLY varying operand and
// it's tiny (a handful of columns) next to a million-scale salt, so
// `Math.imul(col+salt+1, const)` barely moves at all across columns,
// and XORing a small `seed` into THAT nearly-constant, already-large
// product left `draws[0].u` on the SAME side of 0.5 in 650/650 samples
// (measured directly) — silently collapsing `maxRailGaps>1` to always
// picking the SAME gap size. Fixed by NESTING instead of adding:
// `_columnSeed(_columnSeed(seed, col), _TIES_GEOMETRY_SALT)` re-mixes
// the column's own ALREADY-WELL-SPREAD seed through a second
// independent salt, rather than letting one huge constant dominate a
// tiny one — re-measured after the fix: 359/650 (a real, working spread,
// not the exact 50/50 a larger sample would show, but nowhere near the
// original's total collapse).
const _TIES_GEOMETRY_SALT = 777;
// T57 (advisor, from viewing T56's own render: "seed 42: all 8 ties in
// the LEFT half"): `_chooseTieColumns`' own 'stratified' branch salts
// each tie's own position-within-zone draw by that tie's GLOBAL index
// (0..count-1, unique even across a wrapped zone), a distinct salt from
// both the (retired-by-default, still used in 'random' spread mode)
// selection score and the geometry draw above.
const _TIES_SPREAD_SALT = 555;

/** T56 (Fred: "I want 6-7 rails"): `rails.mode:'count'` — a seeded pick
 *  within `[countMin,countMax]` (clamped to however many rows the extent
 *  actually has, "place what fits"), then that many rows EVENLY spread
 *  across `[jMin,jMax]` (rounded to integer rows) — the COUNT is seeded,
 *  WHICH rows get chosen is not (rails are a regular structural grid,
 *  not organic placement the way ties are). A single rail (the degenerate
 *  countMin<=1 case) lands at the extent's own vertical center. */
function _railRowsByCount(jMin, jMax, countRange, seed) {
  const totalRows = jMax - jMin + 1;
  const [countMin, countMax] = countRange;
  const draw = lcgPoints(_fmix32(_columnSeed(seed, _RAILS_COUNT_SALT)), 1)[0].u;
  const count = Math.min(totalRows, Math.max(0, countMin + Math.floor(draw * (countMax - countMin + 1))));
  if (count <= 0) return [];
  if (count === 1) return [Math.round((jMin + jMax) / 2)];
  const rows = [];
  const seen = new Set();
  for (let k = 0; k < count; k++) {
    let row = Math.round(jMin + (k / (count - 1)) * (jMax - jMin));
    while (seen.has(row) && row < jMax) row++; // rounding collision: nudge toward the far end first
    while (seen.has(row) && row > jMin) row--; // still colliding (extent too small): nudge the other way
    seen.add(row);
    rows.push(row);
  }
  return rows.sort((a, b) => a - b);
}

/** RAIL-SPACING: `rails.mode:'spacing'` — rails laid out from the BOUNDARY
 *  (jMin/jMax, already the resolved extent — board or the boundary bbox,
 *  either way, `_resolveExtent`'s job, unchanged), not the grid. Unseeded
 *  (Fred: "on generate it is evenly spaced" — a declared layout, not an
 *  organic draw the way ties are): the anchor + a fixed rail-to-rail step
 *  fully determine every row, so two Generates with the same inputs are
 *  always byte-identical without needing a seed at all.
 *
 *  `rails.spacing` is real INCHES; `gridSpacing` (P.spacing, the lattice's
 *  own grid-step-in-inches, UNCHANGED by this feature — see this file's
 *  own R6 WORK-LOG entry for why that's deliberately out of scope here)
 *  converts it to the SAME lattice-unit ("j") space every other row/column
 *  index in this file already uses. `stepJ` is genuinely allowed to be
 *  fractional — "off-grid is fine" (Fred) — every consumer downstream
 *  (segment emission, `_occupiedHas`, `latticeCrossings`) already treats a
 *  rail row as a plain coordinate, never assumes an integer, so nothing
 *  else in the emission path needs to change for this. The ONE place a
 *  fractional step matters is a rails-ANCHORED tie's own gap measurement
 *  (`ties.anchor==='rails'`, `_tieSpanForColumn`'s own comment) — spanMin/
 *  spanMax are small declared integers meaning "how many rail ROWS apart"
 *  (not "how many grid cells"), so that check counts ARRAY-INDEX distance
 *  between rails, never their raw coordinate difference; this function
 *  just needs to hand back a plain, ascending array of rows, same shape
 *  every other `_railRows*` function already returns.
 *
 *  Anchor: 'start'/'end' walk outward from that edge by `stepJ`. 'center'
 *  with an ODD `spacingCount`, or no `spacingCount` at all (fill the
 *  boundary — ruling 1's own unconditional "a rail ON the centre line"),
 *  keeps the exact centre row (k=0) and interleaves outward from it,
 *  nearest first. 'center' with an EVEN `spacingCount` (Fred, confirmed):
 *  rails STRADDLE the centre symmetrically instead — NO rail exactly on
 *  the centre line — a half-step-offset lattice (c ± 0.5*step, ±1.5*step,
 *  …) rather than the integer one, since an even count of evenly-spaced
 *  rails centred on a point can never include that point itself while
 *  staying symmetric. `spacingCount` (optional) truncates whichever
 *  candidate list applies in that SAME nearest-to-anchor-first order
 *  BEFORE the final ascending sort, so "first N from the anchor" and "N
 *  centred on the centre" (either lattice) fall out of one shared shape.
 *  A degenerate extent (`jMax < jMin`, e.g. a zero-height boundary) or a
 *  non-positive step returns `[]` — "no rails" is always safer than a
 *  divide-by-zero or an infinite loop. */
function _railRowsBySpacing(jMin, jMax, rails, gridSpacing) {
  const EPS = 1e-9; // guards an anchor computed to fall EXACTLY on jMin/jMax from being excluded by fp error
  const step = rails.spacing != null ? rails.spacing : PATTERN_DEFAULTS.rails.spacing;
  const stepJ = step / (gridSpacing || PATTERN_DEFAULTS.spacing);
  if (!(stepJ > 0) || jMax < jMin) return [];
  const inRange = (j) => j >= jMin - EPS && j <= jMax + EPS;

  const priority = []; // built nearest-to-anchor(-or-centre) first; sorted ascending at the very end
  if (rails.anchor === 'center') {
    const c = (jMin + jMax) / 2;
    const n = rails.spacingCount;
    const straddle = Number.isInteger(n) && n > 0 && n % 2 === 0; // Fred: even count -> no rail ON centre
    if (straddle) {
      for (let k = 0; inRange(c + (k + 0.5) * stepJ) || inRange(c - (k + 0.5) * stepJ); k++) {
        if (inRange(c + (k + 0.5) * stepJ)) priority.push(c + (k + 0.5) * stepJ);
        if (inRange(c - (k + 0.5) * stepJ)) priority.push(c - (k + 0.5) * stepJ);
      }
    } else {
      priority.push(c);
      for (let k = 1; inRange(c + k * stepJ) || inRange(c - k * stepJ); k++) {
        if (inRange(c + k * stepJ)) priority.push(c + k * stepJ);
        if (inRange(c - k * stepJ)) priority.push(c - k * stepJ);
      }
    }
  } else {
    const start = rails.anchor === 'end' ? jMax : jMin;
    const dir = rails.anchor === 'end' ? -1 : 1;
    for (let k = 0; inRange(start + dir * k * stepJ); k++) priority.push(start + dir * k * stepJ);
  }
  const kept = rails.spacingCount > 0 ? priority.slice(0, rails.spacingCount) : priority;
  return kept.sort((a, b) => a - b);
}

/** Item 74h (Fred: grey + explain, the 74b precedent; measured: on T1 at the default 1 in spacing Start / Center / End
 *  all laid the same 9 rails -- the 8 in span is an even multiple of the step): per anchor, whether it would lay EXACTLY
 *  the rails the current anchor lays, from the rail plan alone (`_railRowsBySpacing`, nothing laid). `railSpan` = the
 *  canonical {jMin, jMax} the last Generate stored on the pattern; no span, or a rails mode other than 'spacing' (no
 *  anchor there), = no facts. The current anchor itself is never "same". */
export const RAIL_ANCHORS = Object.freeze(['start', 'center', 'end']);
export function railAnchorsSameAsCurrent(railSpan, rails, gridSpacing) {
  const r = { ...PATTERN_DEFAULTS.rails, ...(rails || {}) };
  if (!railSpan || r.mode !== 'spacing') return {};
  const rowsOf = (anchor) => JSON.stringify(_railRowsBySpacing(railSpan.jMin, railSpan.jMax, { ...r, anchor }, gridSpacing)
    .map((j) => Math.round(j * 1e6) / 1e6));
  const current = rowsOf(r.anchor);
  return Object.fromEntries(RAIL_ANCHORS.map((a) => [a, a !== r.anchor && rowsOf(a) === current]));
}

/** Per-column independent seed derivation — mirrors core/terrain.js's own
 *  XOR-derived sub-seeds (noiseFine/noiseWarp/noiseCoarse,
 *  terrain.js:37-39; lcgPoints(seed ^ 0xdeadbeef, ...), terrain.js:192),
 *  not a new randomness convention. Independent per column so adding a
 *  column at one end never perturbs another column's decision — a
 *  stronger reproducibility property than one shared draw stream would
 *  give (a Set<"i,j,kind"> occupied check, or a widened extent, then
 *  can't retroactively change an already-placed tie two columns over). */
function _columnSeed(seed, i) {
  return ((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
}

/** T57 (advisor, from viewing T56's own render — measured, not assumed):
 *  a genuine, more fundamental finding than T56's own "large-additive-
 *  salt dominates a tiny one" bug. `lcgPoints`'s own LCG (`s =
 *  imul(seed,1664525)+1013904223`) is LINEAR in a SMALL seed — for two
 *  small seeds (say 1 and 2), `s` differs by only `imul(1,1664525)`, a
 *  tiny fraction of the full 32-bit range, so the FIRST draw stays
 *  close for EVERY small seed regardless of how `_columnSeed` salts it.
 *  Measured directly: `lcgPoints(seed,1).u` for seed in {1,2,7,42,100}
 *  all landed in [0.236,0.275], while seed=999999 landed at 0.788 —
 *  confirms the weakness is in the RAW LCG's own response to a SMALL
 *  seed, not specific to any one salt scheme built on top of it.
 *
 *  Found via `_chooseTieColumns`'s own 'stratified' branch (its
 *  within-zone position draw visibly collapsed for this session's own
 *  typical small seeds, e.g. 1/2/7/42 all picking the identical
 *  column) — but the SAME weakness turned out to already be present in
 *  T56's own (already-merged) `_RAILS_COUNT_SALT`/`_TIES_COUNT_SALT`
 *  draws too: measured directly, seeds 1-30 against `_TIES_COUNT_SALT`
 *  all landed in [0.011,0.023] (a run of CONSECUTIVE small seeds
 *  clustering near the SAME value, not independently spread) — T56's
 *  own "50 seeds: count always in [6,7]" test happened to still pass
 *  only because that range has just 2 possible values and the full 50-
 *  seed sweep crossed the 0.5 threshold often enough by chance, not
 *  because the draws were genuinely well-distributed for NEARBY seeds
 *  (this session's own actual usage pattern — 1,2,3,7,42... — is
 *  exactly the adjacency this bug bites hardest). Applied here too,
 *  fixing a real, disclosed gap in already-shipped code, not just the
 *  new T57 mechanism that happened to surface it.
 *
 *  NOT applied to `_columnSeed` itself, which is used pervasively
 *  throughout this file by code well outside T56/T57's own scope;
 *  fixing it at each of these 3 specific call sites rather than
 *  changing a shared primitive's own behavior for callers that were
 *  never reported broken (and are validated by their own, separately-
 *  passing tests already). Murmur3's own `fmix32` finalizer — takes ANY
 *  32-bit input, including an already-small or poorly-diffused one, and
 *  avalanches it — same finalizer T54 already used for the shape-
 *  lattice generator's own seed hash, a DIFFERENT bug in a DIFFERENT
 *  file, same fix shape. */
function _fmix32(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** T30: given a FREE-anchor span {jStart, jEnd} (jEnd >= jStart), snap
 *  each end independently to its nearest rail row within `railSnapRows`
 *  — but only keep a snap that leaves the resulting span inside
 *  [spanMin, spanMax] ("spans still spanMin..spanMax, measured after
 *  snapping" per the dispatch). Prefers snapping BOTH ends when that
 *  stays in range; else tries snapping just jStart, then just jEnd;
 *  else leaves both ends exactly where the free draw put them. Pure —
 *  no seed/DOM — so every combination is directly testable. */
function _applyRailSnap(jStart, jEnd, railRows, railSnapRows, spanMin, spanMax) {
  if (!railSnapRows || railSnapRows <= 0) return { jStart, jEnd };
  const snappedStart = nearestRailRow(jStart, railRows, railSnapRows);
  const snappedEnd = nearestRailRow(jEnd, railRows, railSnapRows);
  const inRange = (a, b) => {
    const span = Math.abs(b - a);
    return span >= spanMin && span <= spanMax;
  };
  if (snappedStart != null && snappedEnd != null && inRange(snappedStart, snappedEnd)) {
    return { jStart: snappedStart, jEnd: snappedEnd };
  }
  if (snappedStart != null && inRange(snappedStart, jEnd)) {
    return { jStart: snappedStart, jEnd };
  }
  if (snappedEnd != null && inRange(jStart, snappedEnd)) {
    return { jStart, jEnd: snappedEnd };
  }
  return { jStart, jEnd };
}

/**
 * One column's tie span, or null (no tie this column). `railRows` is the
 * full row list from `_railRows` — only consulted when `anchor==='rails'`.
 * `forced` (ties.columns explicitly listing this column) skips the
 * density gate but still draws span/position from the seed, so hand-
 * picking WHICH columns get a tie doesn't also mean hand-picking exactly
 * where each one sits.
 *
 * RAIL-SPACING (ruling 6, "ties must still attach correctly to off-grid
 * rails"): `railsMode` is `rails.mode` (the SAME `rails` object
 * `computePattern` already resolved) — when it's `'spacing'`, rails can
 * sit at fractional lattice coordinates, so the `anchor==='rails'` branch
 * below measures the gap between two rails by ARRAY-INDEX distance ("how
 * many rail ROWS apart"), never their raw coordinate difference (which,
 * off-grid, has no reason to land on an integer spanMin..spanMax at all —
 * `_tieSlotsByCount`'s own `span.mode:'rails'` branch, this file's actual
 * DEFAULT tie path since T67 AMEND #4, already works this way for exactly
 * this reason; this brings the older `ties.mode:'density'` path in line
 * with it). Every OTHER `railsMode` (`'every'`/`'count'`, i.e. every
 * pattern saved before this feature existed) keeps the ORIGINAL coordinate
 * -distance check byte-for-byte — this is purely additive.
 */
function _tieSpanForColumn(i, seed, ties, railRows, jMin, jMax, forced, railsMode) {
  const draws = lcgPoints(_columnSeed(seed, i), 2);
  const [gate, pick] = draws;
  if (!forced && gate.u >= ties.density) return null;

  const spanMin = Math.max(1, ties.spanMin || 1);
  const spanMax = Math.max(spanMin, ties.spanMax || spanMin);

  if (ties.anchor === 'free') {
    const span = spanMin + Math.floor(gate.v * (spanMax - spanMin + 1));
    const clampedSpan = Math.min(span, spanMax, jMax - jMin);
    if (clampedSpan < 0) return null;
    const maxStart = jMax - clampedSpan;
    if (maxStart < jMin) return null;
    const jStart = jMin + Math.floor(pick.u * (maxStart - jMin + 1));
    const jEnd = jStart + clampedSpan;
    // T30: snap toward nearby rails — never changes the drawn span outside
    // [spanMin, spanMax]; see _applyRailSnap's own doc comment.
    const railSnapRows = ties.railSnapRows ?? PATTERN_DEFAULTS.ties.railSnapRows;
    return _applyRailSnap(jStart, jEnd, railRows, railSnapRows, spanMin, spanMax);
  }

  // anchor === 'rails' (default): start AND end land exactly on rail
  // rows, spanning spanMin..spanMax lattice rows between them — "ties
  // bridge between rails" per the photo (ROADMAP:517), not float mid-span.
  if (railRows.length < 2) return null; // nothing to bridge between
  const startIdx = Math.min(railRows.length - 2, Math.floor(pick.v * (railRows.length - 1)));
  const jStart = railRows[startIdx];
  const candidates = [];
  for (let k = startIdx + 1; k < railRows.length; k++) {
    const d = railsMode === 'spacing' ? (k - startIdx) : (railRows[k] - jStart);
    if (d >= spanMin && d <= spanMax) candidates.push(railRows[k]);
  }
  if (candidates.length === 0) return null; // spacing/span combo can't bridge any rail pair here
  const jEnd = candidates[Math.min(candidates.length - 1, Math.floor(pick.u * candidates.length))];
  return { jStart, jEnd };
}

/**
 * T57 (advisor, from viewing T56's own render: seed 42 clustered all 8
 * ties in the left half of a 7x9 board) — WHICH `count` columns get a
 * tie, declared as `ties.spread: 'stratified' | 'random'`.
 *
 * 'random' (T56's own original mechanism, kept as a real alternative):
 * every candidate column gets its own independent seeded score, the
 * `count` lowest are kept — genuinely random per column, but with no
 * guarantee about how those `count` picks distribute across the WIDTH
 * (T56's own `count` draws are independent of each other, so a run of
 * low scores can cluster anywhere, including all on one side — exactly
 * what the advisor's own screenshot showed).
 *
 * 'stratified' (new default): divide `columns` into `zones` EQUAL-WIDTH
 * groups (`zones = ties.count[0]`, the declared range's own MINIMUM —
 * the one zone count that's ALWAYS <= the actual seeded `count`, since
 * `count` is drawn from `[countMin,countMax]`) and place `count` ties
 * across them as EVENLY as possible: `base = floor(count/zones)` ties
 * in every zone, plus one more ("the extra") in `count - base*zones`
 * of the zones. Self-caught bug (measured, not assumed): a naive
 * `zone = k % zones` always assigns the extras to the LOWEST-indexed
 * zones first (0, 1, 2, ...) — a fixed, seed-INDEPENDENT bias toward
 * one side of the board on every run once `count` exceeds `zones`
 * (which is MOST runs, since `zones` is only the range's own floor) —
 * not a fix for "all ties in the left half" at all, just a subtler
 * version of the same bug. Fixed: WHICH zones get the extra tie is its
 * own independent seeded score per zone (same score-and-sort shape
 * `spread:'random'` above already uses, one level up — at the zone
 * level instead of the column level).
 *
 * Within a zone, the tie's own column is a seeded pick keyed by ITS OWN
 * GLOBAL INDEX `k` (0..count-1, unique even for a second, wrapped
 * occurrence in the same zone) — NOT by column identity (there isn't
 * one yet, that's what's being chosen) and NOT by zone index alone
 * (which would make every tie in the same zone pick the identical
 * position). A defensive de-dup (linear probe forward, wrapping through
 * the FULL column list) guards the rare case where two draws in a
 * narrow zone would otherwise land on the same column — global
 * distinctness (T56's own "no two ties share a column") is preserved
 * either way.
 */
function _chooseTieColumns(columns, count, countMin, spread, seed) {
  if (spread === 'random') {
    const scored = columns.map((col) => ({ col, score: lcgPoints(_columnSeed(seed, col), 1)[0].u }));
    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, count).map((s) => s.col).sort((a, b) => a - b);
  }

  // `zones` is FIXED at the declared range's own minimum, NOT at this
  // particular run's own (possibly larger) `count` — using `count`
  // itself here would make `k % zones` always equal `k` (since k<count
  // always), so wrapping could never trigger at all.
  const zones = Math.max(1, Math.min(countMin, columns.length));

  // Self-caught bug (measured, not assumed — see WORK-LOG): a plain
  // `zone = k % zones` always fills zone 0 first, then zone 1, etc. —
  // for `count` ANYWHERE above `zones` (which is MOST of the time,
  // given `zones` is the declared range's own MINIMUM), the wrap-around
  // "extra" ties always land in the LOWEST-indexed zones, a fixed,
  // seed-INDEPENDENT bias toward one side of the board every single
  // run — not a real fix for the "all ties in the left half" bug this
  // whole mechanism exists to solve, just a subtler version of it.
  // Fixed: distribute `count` ties across `zones` as evenly as possible
  // (`base` each, `extra` zones get one more) and pick WHICH zones get
  // that extra tie via their own independent seeded score — the same
  // score-and-sort selection `spread:'random'` above already uses, at
  // the ZONE level instead of the column level.
  const base = Math.floor(count / zones);
  const extra = count - base * zones;
  const zoneScored = Array.from({ length: zones }, (_, z) => ({
    z, score: lcgPoints(_fmix32(_columnSeed(seed, _TIES_SPREAD_SALT + 10000 + z)), 1)[0].u,
  }));
  zoneScored.sort((a, b) => a.score - b.score);
  const bonusZones = new Set(zoneScored.slice(0, extra).map((s) => s.z));
  const zoneOfTie = [];
  for (let z = 0; z < zones; z++) {
    const n = base + (bonusZones.has(z) ? 1 : 0);
    for (let i = 0; i < n; i++) zoneOfTie.push(z);
  }

  const used = new Set();
  const chosen = [];
  for (let k = 0; k < count; k++) {
    const zone = zoneOfTie[k];
    const zoneLo = Math.floor((zone / zones) * columns.length);
    const zoneHi = Math.min(columns.length, Math.floor(((zone + 1) / zones) * columns.length)) - 1;
    const draw = lcgPoints(_fmix32(_columnSeed(seed, _TIES_SPREAD_SALT + k)), 1)[0].u;
    let idx = zoneLo + Math.floor(draw * Math.max(1, zoneHi - zoneLo + 1));
    idx = Math.min(idx, columns.length - 1);
    let guard = 0;
    while (used.has(columns[idx]) && guard < columns.length) {
      idx = (idx + 1) % columns.length;
      guard++;
    }
    used.add(columns[idx]);
    chosen.push(columns[idx]);
  }
  return chosen.sort((a, b) => a - b);
}

/**
 * T77 (TIE-GAP, Fred: "in ties I want a minimum space apart"): drops
 * whichever GENERATED tie candidates would otherwise sit closer than
 * `minSpacingIn` (real inches) to an ALREADY-ACCEPTED one, "along the
 * rail direction" (the tie's own `i`/column position) — never moves a
 * tie to make room, only removes it ("if the count range can't fit,
 * generate FEWER" — spacing wins over count, per the roadmap's own
 * wording).
 *
 * Two candidates are checked against each other only when their own
 * [jStart,jEnd] spans OVERLAP OR TOUCH — this is the declared,
 * logged answer to the roadmap's own explicit "same rail gap; and
 * adjacent gaps where they'd visually pair — decide + log" open point:
 * two ties in the exact SAME gap trivially have identical (fully
 * overlapping) spans; two ties in ADJACENT gaps (one ending where the
 * other starts, at the rail row they share) have spans that just TOUCH
 * at that one shared point — both cases are covered by one simple range-
 * intersection test, and it naturally EXCLUDES two ties that are nowhere
 * near each other vertically (non-overlapping spans), even if their own
 * columns happen to be close, since those could never visually "pair" in
 * the first place. Checked against the spans AS DRAWN BY THE SEEDED
 * SELECTION ABOVE, before boundary-clipping shortens them further (a
 * later Shape Lattice clip can only ever SHRINK a span, never grow one,
 * so this is a conservative, never under-restrictive, proxy for the
 * final drawn geometry — occasionally dropping a tie a human eye would
 * have judged fine post-clip, never the reverse).
 *
 * Kept the candidates in their own EXISTING order (the seeded selection's
 * own draw order, `_chooseTieColumns`/`columns`) and accepting greedily —
 * the FIRST-drawn of any conflicting pair wins, later ones are dropped —
 * so which tie survives is still fully seed-deterministic, not an
 * arbitrary tie-break.
 *
 * Works identically for every mode this function's own caller already
 * unifies to ONE `tieSlots` array before calling this (count mode, cells/
 * density mode, one-ended stubs, Shape Lattice boundary-clipped ties) —
 * no per-mode branch needed, since every slot shape already carries the
 * same `{i, jStart, jEnd}` fields regardless of how it got there.
 */
export function _enforceTieMinSpacing(tieSlots, minSpacingIn, spacing) {
  const minSpacingCells = minSpacingIn / spacing;
  if (minSpacingCells <= 0) return tieSlots;
  const accepted = [];
  for (const slot of tieSlots) {
    if (!accepted.some((a) => _tiesTooClose(a, slot, minSpacingCells))) accepted.push(slot);
  }
  return accepted;
}

// The min-spacing rule itself (see above), shared with count mode's
// accept-as-you-choose pass so both apply exactly the same test.
function _tiesTooClose(a, b, minSpacingCells) {
  if (minSpacingCells <= 0) return false;
  const lo1 = Math.min(b.jStart, b.jEnd), hi1 = Math.max(b.jStart, b.jEnd);
  const lo2 = Math.min(a.jStart, a.jEnd), hi2 = Math.max(a.jStart, a.jEnd);
  return lo1 <= hi2 && lo2 <= hi1 && Math.abs(b.i - a.i) < minSpacingCells;
}

/**
 * T56 (Fred: "I want... 8-10 ties"), AMENDED after Fred viewed the
 * advisor's own rendered options and picked "B" (7 rails, 13 SHORT-stub
 * ties) as fine: `ties.mode:'count'` — a seeded pick within
 * `[countMin,countMax]` (clamped to however many candidate columns
 * actually exist, "place what fits"), each landing on its OWN DISTINCT
 * column (never two ties sharing a column, so "spread across distinct
 * columns" holds by construction, no separate anti-clustering pass
 * needed). What each chosen column's own tie actually LOOKS like is
 * `ties.span.mode`:
 *   'rails' (DEFAULT since T67 AMEND #4, Fred: "ties needs to be
 *     coincident to their rails"): every tie bridges `ties.span.rails`
 *     rail-to-rail gaps exactly (1 = the very next rail, ends always
 *     land ON a rail row; `maxRailGaps` optionally widens this per-tie,
 *     seeded, for variety) — no floating mid-span stub with nothing to
 *     be Coincident to.
 *   'cells' (the DEFAULT through T56/T66, per Fred's own pick at the
 *     time): a short stub, `spanMin`..`spanMax` GRID CELLS,
 *     `_applyRailSnap`'d toward a nearby rail — the EXACT pre-T56 span
 *     mechanic (`_tieSpanForColumn`'s own 'free' anchor branch), just
 *     with COUNT-based column selection standing in for the old
 *     per-column density gate — kept as a real, declared alternative,
 *     not deleted, for whoever wants a floating stub on purpose.
 *
 * Column SELECTION (`ties.spread`, T57): the T56-era scheme (score every
 * candidate column independently, keep the `count` lowest — a real,
 * declared `'random'` alternative, still in `_chooseTieColumns` below)
 * looked "spread" per-column but wasn't spread across the WIDTH — the
 * advisor caught it directly in T56's own render (`t56-density.png`,
 * "seed 42: all 8 ties in the LEFT half"). `'stratified'` (the new
 * default) divides the column range into `zones` (= `ties.count[0]`,
 * this preset's own declared minimum — the one value guaranteed to fit
 * with exactly one tie per zone and no wrap) and assigns tie `k`
 * (0..count-1) to zone `k % zones` — WRAPPING (a second tie per zone)
 * only when `count` actually exceeds `zones`, which happens whenever the
 * seeded count lands above the range's own minimum. See
 * `_chooseTieColumns`'s own doc comment for the full derivation.
 */
function _tieSlotsByCount(railRows, columns, ties, jMin, jMax, seed, tieSpanIntact, onRealRails = () => true, minSpacingCells = 0) {
  const [countMin, countMax] = ties.count;
  const none = { slots: [], countMin };
  if (columns.length === 0) return none;
  const spanMode = ties.span?.mode || 'cells';
  if (spanMode === 'rails' && railRows.length < 2) return none; // nothing to bridge between
  const countDraw = lcgPoints(_fmix32(_columnSeed(seed, _TIES_COUNT_SALT)), 1)[0].u;
  const spanMin = Math.max(1, ties.spanMin || 1);
  const spanMax = Math.max(spanMin, ties.spanMax || spanMin);

  // ── Per-column tie geometry (unchanged; each returns a slot or null) ──
  //
  // T67 AMEND #4 (render+view caught this LIVE, before it ever got named
  // in the dispatch text): `railRows` is the RAW row list — true
  // rail-to-rail bridging in board/rect mode, but in BOUNDARY mode (Shape
  // Lattice) the tie's own column can dip outside the silhouette somewhere
  // between the two rows even when both rows themselves have a rail (a
  // pinched/non-convex shape, e.g. an hourglass waist). `tieSpanIntact`
  // (board/rect: always true) checks the WHOLE candidate span, not just
  // its two ends; when the seeded draw fails it, a deterministic scan over
  // the SAME candidate space (by gap size, closest to the drawn one first,
  // then start index ascending) finds the first genuinely-intact bridge.
  const intact = tieSpanIntact || (() => true);
  const numGaps = railRows.length - 1;
  const minGaps = Math.max(1, Math.min(numGaps, ties.span?.rails || 1));
  const maxGaps = Math.max(minGaps, Math.min(numGaps, ties.maxRailGaps || minGaps));
  const railBridge = (col) => {
    const draws = lcgPoints(_columnSeed(_columnSeed(seed, col), _TIES_GEOMETRY_SALT), 2);
    const gapSize = minGaps + Math.floor(draws[0].u * (maxGaps - minGaps + 1));
    const startIdx = Math.floor(draws[1].u * (numGaps - gapSize + 1));
    if (intact(col, railRows[startIdx], railRows[startIdx + gapSize])) {
      return { i: col, jStart: railRows[startIdx], jEnd: railRows[startIdx + gapSize], anchored: true };
    }
    const gapOrder = [gapSize, ...Array.from({ length: maxGaps - minGaps + 1 }, (_, k) => minGaps + k).filter((g) => g !== gapSize)];
    for (const g of gapOrder) {
      for (let st = 0; st <= numGaps - g; st++) {
        if (intact(col, railRows[st], railRows[st + g])) return { i: col, jStart: railRows[st], jEnd: railRows[st + g], anchored: true };
      }
    }
    return null;
  };
  // T67 AMEND 3+4: a one-ended tie -- one end ON a rail (jStart, a real
  // row), the other a FREE stub that deliberately does NOT reach the
  // neighbouring rail. Seeded row/direction first, then any row/direction
  // with room; null when no stub fits anywhere at this column.
  const railStub = (col) => {
    const draws = lcgPoints(_columnSeed(_columnSeed(seed, col), _TIES_GEOMETRY_SALT + 30000), 3);
    const rowOrder = [...railRows.keys()].sort((a, b) => Math.abs(a - Math.floor(draws[0].u * railRows.length)) - Math.abs(b - Math.floor(draws[0].u * railRows.length)));
    for (const rIdx of rowOrder) {
      const jStart = railRows[rIdx];
      const roomUp = rIdx + 1 < railRows.length ? railRows[rIdx + 1] - jStart - 1 : Infinity;
      const roomDown = rIdx > 0 ? jStart - railRows[rIdx - 1] - 1 : Infinity;
      const goUpFirst = draws[1].u < 0.5;
      for (const [room, dir] of goUpFirst ? [[roomUp, 1], [roomDown, -1]] : [[roomDown, -1], [roomUp, 1]]) {
        if (room < spanMin) continue;
        const maxSpan = Math.min(spanMax, room);
        const span = spanMin + Math.floor(draws[2].u * (maxSpan - spanMin + 1));
        return { i: col, jStart, jEnd: jStart + dir * span, anchored: true, oneEndedFree: true };
      }
    }
    return null;
  };
  // 'cells': the EXACT pre-T56 free-anchor span draw (`_tieSpanForColumn`'s
  // own 'free' branch), fed by this function's own geometry seed.
  const railSnapRows = ties.railSnapRows ?? PATTERN_DEFAULTS.ties.railSnapRows;
  const cellStub = (col) => {
    const draws = lcgPoints(_columnSeed(_columnSeed(seed, col), _TIES_GEOMETRY_SALT), 2);
    const span = spanMin + Math.floor(draws[0].u * (spanMax - spanMin + 1));
    const clampedSpan = Math.min(span, spanMax, jMax - jMin);
    if (clampedSpan < 0) return null;
    const maxStart = jMax - clampedSpan;
    if (maxStart < jMin) return null; // doesn't fit in this extent at all
    const jStart = jMin + Math.floor(draws[1].u * (maxStart - jMin + 1));
    const snapped = _applyRailSnap(jStart, jStart + clampedSpan, railRows, railSnapRows, spanMin, spanMax);
    return { i: col, jStart: snapped.jStart, jEnd: snapped.jEnd };
  };
  // A tie only counts if it survives every filter that can reject it:
  // inside the shape (above) and, for an anchored tie, ending on a rail
  // that was actually drawn (`onRealRails`, from the caller).
  const valid = (slot) => (slot && onRealRails(slot) ? slot : null);
  const baseCache = new Map();
  const baseSlot = (col) => {
    if (!baseCache.has(col)) baseCache.set(col, valid(spanMode === 'rails' ? railBridge(col) : cellStub(col)));
    return baseCache.get(col);
  };

  // T80 item 1 (Fred: Count 8-13 on an hourglass drew only 4): the count
  // used to be chosen FIRST and the filters dropped ties AFTER, so the
  // delivered count fell below Count's minimum. Now: build the VALID
  // candidates, draw the count and choose among those (same seeded draw,
  // same stratified spread, just over columns that can actually hold a
  // tie), then accept them against min spacing -- refilling from the
  // remaining valid columns, in a seeded order, when spacing rejects some.
  // The caller reports a shortfall when fewer than Count's minimum fit.
  const pool = columns.filter((col) => baseSlot(col));
  const count = Math.min(pool.length, Math.max(0, countMin + Math.floor(countDraw * (countMax - countMin + 1))));
  if (count <= 0) return none;
  const chosen = _chooseTieColumns(pool, count, countMin, ties.spread || 'stratified', seed);

  // T67 AMEND 3+4 (Fred: "one setting: number of one ended ties"): WHICH
  // of `chosen` are one-ended is its own seeded score-and-sort; a column
  // with no room for a valid stub keeps its rail-to-rail tie.
  let oneEndedSet = new Set();
  if (spanMode === 'rails') {
    const oneEndedCount = Math.max(0, Math.min(chosen.length, ties.oneEnded ?? 1));
    const oneEndedScored = chosen.map((col) => ({ col, score: lcgPoints(_fmix32(_columnSeed(seed, _TIES_SPREAD_SALT + 20000 + col)), 1)[0].u }));
    oneEndedScored.sort((a, b) => a.score - b.score);
    oneEndedSet = new Set(oneEndedScored.slice(0, oneEndedCount).map((sc) => sc.col));
  }
  const slotFor = (col) => (oneEndedSet.has(col) ? (valid(railStub(col)) || baseSlot(col)) : baseSlot(col));

  const accepted = [];
  const accept = (slot) => {
    if (!slot || accepted.some((a) => _tiesTooClose(a, slot, minSpacingCells))) return;
    accepted.push(slot);
  };
  for (const col of chosen) accept(slotFor(col));
  if (accepted.length < count) {
    const chosenSet = new Set(chosen);
    const rest = pool.filter((col) => !chosenSet.has(col))
      .map((col) => ({ col, score: lcgPoints(_fmix32(_columnSeed(seed, _TIES_SPREAD_SALT + 40000 + col)), 1)[0].u }))
      .sort((a, b) => a.score - b.score);
    for (const { col } of rest) {
      if (accepted.length >= count) break;
      accept(baseSlot(col));
    }
  }
  return { slots: accepted, countMin };
}

function _occupiedHas(occupied, i, j, kind) {
  return !!(occupied && occupied.has(`${i},${j},${kind}`));
}

/**
 * T48 (SE13 Slice 2): intersect [lo,hi] against a sorted, non-overlapping
 * `spans` list (insideSpans' own output shape), returning every non-empty
 * overlap as its own {a,b,aIsCrossing,bIsCrossing} piece — 0, 1, or many.
 * Board/rect mode never calls this (its "span" is already the whole
 * extent); boundary mode uses it for BOTH rails (clip the full row width
 * to the boundary) and ties (clip the drawn random span to the boundary)
 * — one function, not two, since "shorten this range to what's actually
 * inside" is the same operation either way (Ground-truth #2's own
 * "multiple inside-sub-spans per row/column" restructuring).
 *
 * T49 (SE13 Slice 3): `aIsCrossing`/`bIsCrossing` — did this end come from
 * the boundary's OWN span (`sLo`/`sHi`, a real `insideSpans` crossing),
 * not merely left at the caller's own [lo,hi] window limit — is exactly
 * the signal §5's ending-rule dispatch needs — a RAIL's [lo,hi] is the
 * bbox pre-filter (ALWAYS both ends ARE real crossings, a rail crossing a
 * boundary shape — see the T50 fix below for why); a TIE's [lo,hi] is its
 * own already-drawn random span (an end stays a plain "free" end, today's
 * Board-mode behavior, exactly when the boundary never touched it).
 *
 * T50 (self-caught while testing the stroke-width fix, a genuine
 * pre-existing gap, not introduced by T50 itself): the ORIGINAL check
 * used a strict `sLo > lo` — wrong at the row/column where the boundary's
 * own crossing reaches exactly as far as the bbox pre-filter itself
 * (unavoidable at a circle/ellipse's own WIDEST row, since the bbox IS
 * derived from that same widest extent) — that row's own `aIsCrossing`
 * came back `false`, silently skipping the ending rule AND the new
 * edge-shrink there. Fixed by testing `sLo`/`sHi` against `lo`/`hi`
 * directly with a symmetric epsilon (`sLo > lo - eps` / `sHi < hi + eps`)
 * — exact equality now correctly reads as "yes, a crossing" for rails
 * (where `sLo` can never be less than `lo` for a REAL, `_resolveExtent`-
 * derived bbox — only a hand-built test extent could construct that), and
 * still correctly reads "free end" for a tie whose own drawn span sits
 * genuinely, non-trivially inside the boundary (nowhere near this
 * epsilon). Caught by a DOM-level `generatePattern` test going through
 * the REAL `_resolveExtent` (a tight, un-padded bbox) — the earlier pure
 * `computePattern` tests never hit it because they all used a hand-built
 * extent PADDED beyond the boundary's own natural bbox, which masked
 * exactly this coincidence. See WORK-LOG-lane-b.md, T50.
 */
function _clipToSpans(lo, hi, spans) {
  const out = [];
  for (const [sLo, sHi] of spans) {
    const a = Math.max(lo, sLo), b = Math.min(hi, sHi);
    if (b - a > 1e-9) {
      out.push({ a, b, aIsCrossing: sLo > lo - 1e-9, bIsCrossing: sHi < hi + 1e-9 });
    }
  }
  return out;
}

/** T49: union two sorted-or-unsorted [lo,hi] span lists into one sorted,
 *  non-overlapping list — merges `insideSpans`' own output with
 *  `collinearSpans`' own "kept edge" spans (the "fix first" item), so a
 *  row/column that's both genuinely crossed AND collinear with an edge
 *  elsewhere on the same line gets one clean combined span list rather
 *  than two independently-clipped ones downstream. */
function _unionSpans(a, b) {
  const all = [...a, ...b].sort((x, y) => x[0] - y[0]);
  if (!all.length) return [];
  const out = [all[0].slice()];
  for (let i = 1; i < all.length; i++) {
    const last = out[out.length - 1];
    if (all[i][0] <= last[1] + 1e-9) last[1] = Math.max(last[1], all[i][1]);
    else out.push(all[i].slice());
  }
  return out;
}

/**
 * T49 (SE13 §5): the ending-rule dispatch for ONE clipped piece's own two
 * ends — only an end that `_clipToSpans` marked as a real boundary
 * crossing is touched at all; a plain "free" tie end (today's Board-mode
 * behavior) is left exactly as `_clipToSpans` already computed it.
 * `on-boundary` needs no branch (the crossing point computed by `insideSpans`
 * IS the final endpoint already — §5's own "zero extra geometry" case).
 * `inset` pulls the endpoint back by `halfWidth` along the run's own axis
 * — a plain subtraction, not a clip/boolean op, per §5's own bar.
 * `joint` leaves the geometry at `on-boundary` and instead flags a NODE
 * for the caller to emit there (reuses the existing node machinery
 * verbatim, per the design doc's own "no new node code" claim).
 * `loose` picks the nearest GRID-integer stop strictly inside the span as
 * the new endpoint instead of the true crossing (§4's own "purely a
 * choice of which stop to cut at"); when the span is shorter than one
 * grid cell (no stop exists between the two ends), it degrades to
 * `inset` for that end — the one named case §5's own text calls out.
 * A degenerate result (both ends pulled past each other) collapses to a
 * single point at the span's own midpoint rather than inverting.
 */
function _applyEndRule(a, b, aIsCrossing, bIsCrossing, endRule, halfWidth) {
  let na = a, nb = b, aJoint = false, bJoint = false;
  if (aIsCrossing) {
    if (endRule === 'inset') na = a + halfWidth;
    else if (endRule === 'joint') aJoint = true;
    else if (endRule === 'loose') {
      const stop = Math.ceil(a + 1e-9);
      na = stop < b - 1e-9 ? stop : a + halfWidth; // no stop fits -> degrade to inset
    }
    // 'on-boundary': na stays exactly `a`.
  }
  if (bIsCrossing) {
    if (endRule === 'inset') nb = b - halfWidth;
    else if (endRule === 'joint') bJoint = true;
    else if (endRule === 'loose') {
      const stop = Math.floor(b - 1e-9);
      nb = stop > a + 1e-9 ? stop : b - halfWidth; // no stop fits -> degrade to inset
    }
  }
  if (na >= nb) { const mid = (a + b) / 2; na = mid; nb = mid; }
  return { a: na, b: nb, aJoint, bJoint };
}

/**
 * T48: the REAL (un-oriented) scan line for a CANONICAL row `j` — a rail
 * in the canonical (horizontal) frame. Built via `orient()` rather than a
 * hand-written horizontal/vertical branch so 'vertical' orientation (SE7h:
 * "rails become vertical") is correct for free: two canonical points
 * {i:0,j} and {i:1,j}, mapped to real space by the SAME `orient()` every
 * other lattice quantity in this function already goes through, give the
 * scan line's point + unit direction directly — no primitive ever needs
 * reflecting, only the QUERY direction changes with orientation. Boundary
 * primitives themselves stay in one fixed, real, un-oriented frame
 * throughout (see `_resolveExtent`'s 'boundary' branch below).
 */
function _rowScanLine(j, orientation) {
  const p0 = orient({ i: 0, j }, orientation);
  const p1 = orient({ i: 1, j }, orientation);
  return { point: { x: p0.i, y: p0.j }, dir: { x: p1.i - p0.i, y: p1.j - p0.j } };
}

/** T80 item 2: clip ONE hand-drawn rail (canonical row `j`, from `iLo` to
 *  `iHi`, ±Infinity = the whole row) to a boundary-mode pattern's shape --
 *  the SAME scan line, inside/collinear span union, span clip and end rule
 *  computePattern applies to a generated rail on that row. `spacing` is the
 *  hand tool's own lattice step (its i/j units). Returns the inside pieces
 *  as [{a, b}] canonical i values (0, 1 or many), or null when the pattern
 *  has no boundary to clip to. */
export async function clipHandRailToBoundary(editor, PATTERN, j, iLo, iHi, spacing) {
  if (!PATTERN || !PATTERN.extent || PATTERN.extent.mode !== 'boundary') return null;
  const widths = { ...PATTERN_DEFAULTS.widths, ...(PATTERN.widths || {}) };
  const boundary = { ...PATTERN_DEFAULTS.boundary, ...(PATTERN.boundary || {}) };
  const orientation = PATTERN.orientation || PATTERN_DEFAULTS.orientation;
  const resolved = await _resolveBoundaryPrimitives(editor, PATTERN, boundary, widths);
  const primitives = resolved.primitives.map((p) => _scalePrimitiveToLattice(p, spacing));
  const rowScan = _rowScanLine(j, orientation);
  const combined = _unionSpans(insideSpans(rowScan, primitives), collinearSpans(rowScan, primitives));
  const endRule = usesContourCenterline(PATTERN) ? 'on-boundary' : (boundary.endRule || PATTERN_DEFAULTS.boundary.endRule);
  const halfRail = widths.rails / 2 / spacing;
  return _clipToSpans(Math.min(iLo, iHi), Math.max(iLo, iHi), combined).map((piece) => {
    const { a, b } = _applyEndRule(piece.a, piece.b, piece.aIsCrossing, piece.bIsCrossing, endRule, halfRail);
    return { a, b };
  });
}

/** T48: same as `_rowScanLine`, for a CANONICAL column `i` (a tie). */
function _colScanLine(i, orientation) {
  const p0 = orient({ i, j: 0 }, orientation);
  const p1 = orient({ i, j: 1 }, orientation);
  return { point: { x: p0.i, y: p0.j }, dir: { x: p1.i - p0.i, y: p1.j - p0.j } };
}

/**
 * PATTERN -> { segments: [{kind:'rail'|'tie', a:{i,j}, b:{i,j}}],
 *              nodePoints: [{i,j}] } — all in LATTICE coordinates.
 *
 * @param {object} PATTERN     see PATTERN_DEFAULTS / SE7B-PATTERN-
 *                              GENERATOR-DESIGN.md §1 for the full shape.
 * @param {object} opts
 * @param {{iMin,jMin,iMax,jMax,mode?,primitives?}} opts.extent  ALREADY-
 *   resolved lattice bounds (the design doc's `{mode:'board'}`/
 *   `{mode:'rect'}` -> concrete numbers resolution happens in the DOM-
 *   touching caller, which is the one place with access to
 *   `editor._mW`/`_mH` — this function never reaches for the editor
 *   object). T48 (SE13 Slice 2): `mode:'boundary'` (plus `primitives`, the
 *   boundary shape's own SE13 Slice 1 primitive list, already scaled into
 *   this SAME lattice-unit space and left UN-oriented — see
 *   `_resolveExtent`'s 'boundary' branch below) restricts each rail row /
 *   tie column to the primitives' own `insideSpans` instead of the full
 *   `iMin..iMax`/`jMin..jMax` width — iMin/jMin/iMax/jMax still gate WHICH
 *   rows/columns are considered at all (the bbox pre-filter, §4).
 * @param {Set<string>} [opts.occupied]  "i,j,kind" keys to skip emitting
 *   at — SE5/SA-LAYER-1-style occupied-cell check for the detach-overlap
 *   rough edge (SE7B design §2). Slice 1 scope: accept it and skip by it;
 *   BUILDING the set from live DOM is slice 2/3's job. Identity point per
 *   kind: rail -> its start {iMin,j}; tie -> its start {i,jStart}; node
 *   -> the node's own {i,j} — a slice-1 convention, open to refinement
 *   once slice 2/3 writes the real occupied-set builder.
 */
/**
 * Fred (protected rails: "what if an over ridden part gets a protection from generate"): the rail rows with every
 * protected rail placed. `protectedRails` (generatePattern's _captureProtectedRails) hold each rail's row as a
 * fraction `at` of the rail extent when it was captured, so a protected rail follows the frame when the extent moves
 * or resizes. It takes the nearest generated row (within half a row gap) -- it replaces that rail, the rail count
 * is unchanged -- or, with none that close (or that row already taken), becomes a row of its own. Outside the
 * extent it is dropped. No protected rails: the generated rows, untouched. Pure.
 */
/** Shared row-insertion math (extracted for the rails custom-position slice, seat D 2026-10-16): each target's
 *  own row as a fraction `.at` of [jMin,jMax] (or a raw `.j` fallback -- protectedRails' own pre-extent-aware
 *  capture shape) takes the nearest EXISTING row within half the row gap -- it replaces that row, the row count
 *  is unchanged -- or, with none that close (or that row already taken by an earlier, closer target), becomes a
 *  row of its own. A target outside the extent is dropped. Returns the updated row list + a map of which
 *  target[] index landed on each final row. `opts.preciseValue` (rails.custom only): a replaced row takes the
 *  TARGET's own exact value, not the grid row's -- the opposite of protectedRails' own "snap the stripe/colour
 *  back onto wherever the grid already put a row" (its own row VALUE was never meant to move); a custom rail's
 *  whole point is landing at its real, possibly-uneven Fusion position, so "replace" must still move it there,
 *  only ever merging the ROW COUNT, never discarding the precision the move was captured for. Pure. */
function _insertAtFractions(railRows, targets, jMin, jMax, opts = {}) {
  const matchOfRow = new Map();
  if (!Array.isArray(targets) || !targets.length) return { rows: railRows, matchOfRow };
  const rows = railRows.slice();
  let gap = Infinity;
  for (let k = 1; k < railRows.length; k++) gap = Math.min(gap, Math.abs(railRows[k] - railRows[k - 1]));
  const eps = 1e-9;
  targets.forEach((t, k) => {
    const target = Number.isFinite(t.at) && jMax > jMin ? jMin + t.at * (jMax - jMin) : t.j;
    if (!Number.isFinite(target) || target < jMin - eps || target > jMax + eps) return;
    let best = null, bestIdx = -1;
    rows.forEach((r, idx) => {
      if (matchOfRow.has(r)) return;
      if (best == null || Math.abs(r - target) < Math.abs(best - target)) { best = r; bestIdx = idx; }
    });
    if (best != null && Math.abs(best - target) <= gap / 2 + eps) {
      const placed = opts.preciseValue ? target : best;
      rows[bestIdx] = placed;
      matchOfRow.set(placed, k);
      return;
    }
    const row = Math.round(target / eps) * eps;
    if (matchOfRow.has(row)) return;
    rows.push(row);
    matchOfRow.set(row, k);
  });
  rows.sort((x, y) => x - y);
  return { rows, matchOfRow };
}

function _placeProtectedRails(railRows, protectedRails, jMin, jMax) {
  const { rows, matchOfRow } = _insertAtFractions(railRows, protectedRails, jMin, jMax);
  return { rows, protectOfRow: matchOfRow };
}

/** Rails custom-position + lock slice (seat D 2026-10-16; advisor 45, Fred's pre-decided design): a Pull-applied
 *  rail's own row, placed BEFORE _placeProtectedRails runs so a custom rail the user ALSO styled/cut (captured
 *  fresh from the drawn DOM every generate, same as any other rail) finds its own already-inserted row as its
 *  nearest match and re-applies its style there -- custom position and protected style/cut coexist on one rail,
 *  without this function knowing anything about style. Position only (never pieces/colors/stripes -- that stays
 *  protectedRails' own job); `rails.custom` entries are matched by railId elsewhere (the Pull side), not here --
 *  computePattern only ever needs each entry's own `.at`. */
function _placeCustomRails(railRows, customRails, jMin, jMax) {
  const { rows, matchOfRow } = _insertAtFractions(railRows, customRails, jMin, jMax, { preciseValue: true });
  // row value -> the custom entry's own id: the entry is the rail's source of truth, so Generate mints that rail
  // WITH the entry's id (seat D 2026-10-18; a regenerate used to mint fresh ids and orphan every lock)
  const idOfRow = new Map();
  for (const [row, k] of matchOfRow) if (customRails[k] && customRails[k].id) idOfRow.set(row, customRails[k].id);
  return { rows, idOfRow };
}

export function computePattern(PATTERN, opts = {}) {
  const P = { ...PATTERN_DEFAULTS, ...PATTERN };
  // T56: an EXISTING saved pattern's `rails`/`ties` object, written
  // before `mode` existed, never got that key serialized — reading it
  // back today must NOT let it silently inherit the NEW 'count' default
  // (Fred's own explicit requirement: "an existing layer's saved pattern
  // keeps its own values, no silent re-density"). So `mode` gets its OWN
  // fallback to the OLD implicit behavior ('every'/'density') whenever
  // the caller supplied a real `rails`/`ties` object that itself lacks
  // it — the plain `{...DEFAULTS, ...(PATTERN.x||{})}` merge every OTHER
  // field here already uses is fine for them (T30/SE7h's own established
  // "missing key reads as its old default" pattern) because THEIR old
  // default already matches the new one; `mode`'s does not, so it alone
  // needs the explicit branch. No `PATTERN.rails`/`.ties` at all (a
  // brand-new layer, or a synthetic/test PATTERN) gets the plain new
  // default, `mode:'count'` included — there is no "old value" to
  // preserve there.
  const rails = PATTERN.rails
    ? { ...PATTERN_DEFAULTS.rails, ...PATTERN.rails, mode: PATTERN.rails.mode || 'every' }
    : { ...PATTERN_DEFAULTS.rails };
  const ties = PATTERN.ties
    ? { ...PATTERN_DEFAULTS.ties, ...PATTERN.ties, mode: PATTERN.ties.mode || 'density' }
    : { ...PATTERN_DEFAULTS.ties };
  const nodes = { ...PATTERN_DEFAULTS.nodes, ...(PATTERN.nodes || {}) };
  // T49 (SE13 Slice 3): `widths` merged HERE now too (previously only in
  // generatePattern, the DOM-touching sibling) — the `inset` ending rule's
  // own pull-back-by-halfWidth math is PURE (a subtraction along an
  // already-known direction, §5), so it belongs in computePattern, not
  // duplicated/deferred to the emit step.
  const widths = { ...PATTERN_DEFAULTS.widths, ...(PATTERN.widths || {}) };
  const boundary = { ...PATTERN_DEFAULTS.boundary, ...(PATTERN.boundary || {}) };
  const seed = P.seed;
  // SE7h: everything from here to the `return` below runs in the ONE
  // canonical (horizontal) frame this algorithm was always written in —
  // rails constant-j, ties constant-i. `orientation === 'vertical'`
  // conjugates the whole computation through orient() (editor-lattice.js):
  // the extent's corners and the occupied set are transposed IN here,
  // then every output point is transposed back OUT at the return. Since
  // orient() swaps i/j and is its own inverse, this is exactly "rotate
  // the problem 90°, solve it exactly as today, rotate the answer back" —
  // no second copy of the rail-row/tie-span/crossing math exists for
  // 'vertical'. 'horizontal' is the identity, so every existing caller
  // that never sets PATTERN.orientation is byte-for-byte unaffected.
  const orientation = P.orientation;
  const rawExtent = opts.extent;
  if (!rawExtent) throw new Error('computePattern: opts.extent is required (resolved lattice bounds)');
  const extentMin = orient({ i: rawExtent.iMin, j: rawExtent.jMin }, orientation);
  const extentMax = orient({ i: rawExtent.iMax, j: rawExtent.jMax }, orientation);
  const iMin = extentMin.i, jMin = extentMin.j, iMax = extentMax.i, jMax = extentMax.j;
  // T48: boundary mode's own primitives are ALREADY in real, un-oriented,
  // lattice-unit space (`_resolveExtent`'s 'boundary' branch) — they are
  // never transposed; only the QUERY (the scan line for a given canonical
  // row/column) changes with orientation, via _rowScanLine/_colScanLine.
  const isBoundary = rawExtent.mode === 'boundary';
  const boundaryPrimitives = rawExtent.primitives || [];
  // H23 item 66: ties check against their OWN (further-inset) boundary when
  // the caller resolved one (generatePattern, boundary mode, not centerline)
  // — falls back to the rails' own `boundaryPrimitives` otherwise (no
  // caller-supplied `tiePrimitives`: centerline mode, or a pure/opts-driven
  // caller — e.g. this file's own tests — that never threads one through),
  // so every existing caller is byte-for-byte unaffected until it opts in.
  const tieBoundaryPrimitives = rawExtent.tiePrimitives || boundaryPrimitives;
  // H23 item 66: the contour's own TRUE (zero-inset) primitives, in the
  // SAME lattice-unit space — present only when a caller resolved one
  // (same gating as `tiePrimitives` above). Used by a LAST, direct
  // distance check in the tie emission loop below, independent of
  // whether the offset/inset above achieved full clearance everywhere.
  const trueContourPrimitives = rawExtent.trueContourPrimitives || null;
  const tieClearanceLattice = (widths.ties / 2 + TIE_CONTOUR_CLEARANCE_IN) / P.spacing;
  // T49: the ending-rule/halfWidth inputs every boundary-crossing end now
  // needs. `halfWidth` is in the SAME lattice-unit space as everything
  // else here (inches / spacing). (T74 AMEND 1: the retired Border clone
  // used to gate the "fix first" collinear-edge span here too, dropping
  // an edge-collinear rail/tie to avoid a double stroke when Border drew
  // that same edge itself — Border is gone, so that union is now always
  // taken; see the three `_unionSpans(inside, collinearSpans(...))` call
  // sites below, unconditional now.)
  // T73 AMEND 3: a Shape Lattice with its contour shown forces 'on-
  // boundary' regardless of the pattern's own stored endRule -- the rail/
  // tie's own centerline must reach the contour's centerline EXACTLY (no
  // pull-back), so its stroke deliberately overlaps the contour's own
  // stroke ("the slot caps then overlap the contour slot," Fred's own
  // words) rather than stopping half a stroke-width short of it.
  const endRule = (isBoundary && usesContourCenterline(PATTERN))
    ? 'on-boundary'
    : (boundary.endRule || PATTERN_DEFAULTS.boundary.endRule);
  // T73 AMEND 3: when (and only when) a piece's own end is BOTH a real
  // boundary crossing AND this contour-centerline mode, attribute that
  // end to the specific contour primitive it landed on — `manifestFromLattice`
  // reads this to declare the Coincident constraint the amend asks for.
  // `tol` is the contour's own known precision ceiling (T73 AMEND 3's own
  // WORK-LOG entry: the drawn contour round-trips through a 3-decimal-
  // rounded `d` string), not the amend's aspirational "1e-6" — a tighter
  // tolerance would silently miss genuine joints the string-rounding
  // nudged by a thousandth of an inch.
  const contourHitTol = CONTOUR_HIT_TOL_IN / P.spacing;
  // T73 AMEND 3b (Fred: "maybe you'll need to do something special for
  // the waist section?"): a near-tangent graze (a rail/tie's own
  // direction nearly PARALLEL to the contour's own tangent right where
  // they meet — e.g. a vertical rail barely clipping the very tip of a
  // concave waist arc) gets no Coincident at all: the crossing is too
  // shallow to be a real, solvable point-on-curve relationship. Declared
  // once, in degrees (matching the amend's own "~10 deg" wording) rather
  // than a pre-converted radian/cosine constant, so it stays legible.
  const MIN_CROSSING_ANGLE_DEG = 10;
  function contourHit(scanLine, position, isCrossing) {
    if (endRule !== 'on-boundary' || !isCrossing) return undefined;
    const pt = { x: scanLine.point.x + scanLine.dir.x * position, y: scanLine.point.y + scanLine.dir.y * position };
    const hit = primitiveHitAt(pt, boundaryPrimitives, contourHitTol);
    if (!hit) return undefined;
    // The angle check applies ONLY to a genuine mid-primitive crossing
    // (hit.end === null) — a JOINT landing (hit.end 'S'/'E', two contour
    // segments meeting at a shared point, e.g. a horn meeting the top/
    // bottom cap) is an EXACT point-to-point match regardless of what
    // angle the two segments happen to meet at; "near-tangent" is a
    // curve-crossing concept, meaningless for a corner. Self-caught: the
    // first version of this check applied unconditionally and silently
    // suppressed a real fraction of every rail's own perfectly-valid
    // corner Coincidents whenever `primitiveHitAt`'s own first-found
    // primitive at that corner happened to be near-parallel to the rail
    // (found via a live sweep across waistReach values, not assumed).
    if (hit.end) return hit;
    // scanLine.dir and hit.tangent are both unit vectors; |dot| is
    // cos(angle) between the two LINES (direction sign doesn't matter --
    // a rail crossing "backwards" along a tangent is still a graze).
    const cosAngle = Math.abs(scanLine.dir.x * hit.tangent.x + scanLine.dir.y * hit.tangent.y);
    const angleDeg = (Math.acos(Math.min(1, cosAngle)) * 180) / Math.PI;
    return angleDeg < MIN_CROSSING_ANGLE_DEG ? undefined : hit;
  }
  // T73 AMEND 3b: a split piece shorter than this (e.g. the tiny sliver
  // left over from a near-tangent graze that still passes the ANGLE check
  // above, or any other short remainder at a contour crossing) is dropped
  // entirely — never a real, buildable slot — same "declared once, both
  // consumers" placement as the rest of this contour-centerline mode:
  // dropping it HERE, inside computePattern, means neither generatePattern
  // nor manifestFromLattice needs a second copy of this specific check
  // (they keep their own, more permissive MIN_PIECE_LENGTH_IN as a general
  // backstop, unrelated to this contour-specific threshold). "~2x stroke
  // width" per the amend, one per kind since rails/ties can have different
  // widths.
  const MIN_RAIL_PIECE_STROKE_MULT = 2;
  const minRailPieceLattice = endRule === 'on-boundary' ? (MIN_RAIL_PIECE_STROKE_MULT * widths.rails) / P.spacing : 0;
  const minTiePieceLattice = endRule === 'on-boundary' ? (MIN_RAIL_PIECE_STROKE_MULT * widths.ties) / P.spacing : 0;
  // "i,j,kind" occupied keys are always built from REAL (un-oriented)
  // lattice coordinates (_collectOccupied, below) — re-key them into the
  // SAME canonical frame the rest of this function reads i/j in, once,
  // rather than orienting on every _occupiedHas() call.
  const occupied = orientation === 'vertical' && opts.occupied
    ? new Set(Array.from(opts.occupied, (key) => {
        const [ki, kj, kind] = key.split(',');
        return `${kj},${ki},${kind}`;
      }))
    : (opts.occupied || null);

  const segments = [];
  const nodeKeySet = new Set(); // dedupe nodePoints by "i,j"
  const nodePoints = [];
  const addNode = (i, j) => {
    const key = `${i},${j}`;
    if (nodeKeySet.has(key)) return;
    nodeKeySet.add(key);
    nodePoints.push({ i, j });
  };

  // Rails — every row where (j - offset) % every === 0. Board/rect mode:
  // one segment, the full extent width (unchanged). T48 (SE13 Slice 2)
  // boundary mode: the row's own insideSpans against the boundary
  // primitives, clipped to iMin..iMax defensively — 0, 1, or several
  // segments per row (Ground-truth #2's own "multiple inside-sub-spans"),
  // instead of always exactly one. `runs`/`parts`/stored rolls (§4) are
  // explicitly OUT of this slice's scope (T48 dispatch) — each span here
  // IS the emitted segment, uncut, i.e. today's Board-mode "one part per
  // run" default (`runs.stepLen: null`) applied uniformly. Endpoints use
  // the RAW boundary-crossing point directly — §5's `on-boundary` ending
  // rule, the only one this slice implements (the other three are
  // Slice 3's own emission-time dispatch).
  // T56: `mode:'count'` (default) picks rail rows via `_railRowsByCount`
  // (a seeded count, evenly spread) instead of the fixed `every`/`offset`
  // stride — 'every' stays available as an explicit alternative mode.
  // RAIL-SPACING: 'spacing' is a third, DECLARED alternative alongside
  // 'every'/'count' above — see PATTERN_DEFAULTS.rails' own comment for
  // why an old saved pattern (mode 'every' by its own fallback) never
  // reaches this branch, and _railRowsBySpacing's own comment for the
  // layout rule itself.
  const generatedRailRows = rails.mode === 'every'
    ? _railRows(jMin, jMax, rails.every, rails.offset)
    : rails.mode === 'spacing'
    ? _railRowsBySpacing(jMin, jMax, rails, P.spacing)
    : _railRowsByCount(jMin, jMax, rails.count, seed);
  // rails-lock slice: a Pull-applied rail's own row is placed FIRST, so a custom rail the user also styled/cut
  // finds its own already-inserted row below (see _placeCustomRails' own comment). Empty rails.custom (every
  // existing saved pattern) is a no-op -- customRailRows === generatedRailRows, byte-for-byte.
  const { rows: customRailRows, idOfRow: customIdOfRow } = _placeCustomRails(generatedRailRows, rails.custom, jMin, jMax);
  // Fred (protected rails): a recoloured / striped / cut rail keeps its row -- see _placeProtectedRails
  const { rows: railRows, protectOfRow } = _placeProtectedRails(customRailRows, P.protectedRails, jMin, jMax);
  const halfRail = widths.rails / 2 / P.spacing;
  for (const j of railRows) {
    let pieces;
    const rowScan = isBoundary ? _rowScanLine(j, orientation) : null;
    if (isBoundary) {
      const inside = insideSpans(rowScan, boundaryPrimitives);
      // T49 "fix first": union in the collinear-edge span.
      const combined = _unionSpans(inside, collinearSpans(rowScan, boundaryPrimitives));
      pieces = _clipToSpans(iMin, iMax, combined);
    } else {
      pieces = [{ a: iMin, b: iMax, aIsCrossing: false, bIsCrossing: false }];
    }
    const kept = [];
    for (const piece of pieces) {
      // T51: `piece.a`/`piece.b` are ALREADY the boundary's own true
      // inner-stroke crossing (the primitives THEMSELVES are the inset
      // shape now, not the raw one) — the ending rule applies directly,
      // no separate per-crossing shrink step (T50's own dead end, deleted).
      const ended = _applyEndRule(piece.a, piece.b, piece.aIsCrossing, piece.bIsCrossing, endRule, halfRail);
      // T73 AMEND 3b: only a genuinely SPLIT row (a boundary crossing
      // divided it into >1 piece — e.g. a near-tangent graze at the waist
      // leaving a tiny sliver) is checked against MIN_RAIL_PIECE; an
      // ordinary un-split, full-length rail is never at risk of this,
      // whatever its own length happens to be.
      if (pieces.length > 1 && Math.abs(ended.b - ended.a) < minRailPieceLattice) continue;
      if (_occupiedHas(occupied, ended.a, j, 'rail')) continue;
      kept.push({ piece, ...ended });
    }
    // Fred ("in doubt give up the protection"): a protected rail comes back only when its row has the same
    // number of pieces as when it was styled -- then it is the piece at the same place along the row
    const pk = protectOfRow.get(j);
    const pr = pk != null ? P.protectedRails[pk] : null;
    kept.forEach(({ piece, a, b, aJoint, bJoint }, idx) => {
      segments.push({
        kind: 'rail', a: { i: a, j }, b: { i: b, j },
        aContourHit: rowScan ? contourHit(rowScan, a, piece.aIsCrossing) : undefined,
        bContourHit: rowScan ? contourHit(rowScan, b, piece.bIsCrossing) : undefined,
        // T73 AMEND 3c: every piece of the SAME row is one original rail,
        // split by a boundary crossing mid-row (e.g. a vertical rail
        // crossing the hourglass waist twice) -- `j` is already a stable,
        // unique-per-row key, reused directly rather than a second counter.
        railGroup: j,
        ...(pr && pr.spans === kept.length && pr.span === idx ? { protect: pk } : {}),
        // a row split into several pieces: the entry's id goes on the first only (an id names ONE element)
        ...(idx === 0 && customIdOfRow.has(j) ? { railId: customIdOfRow.get(j) } : {}),
      });
      if (aJoint && !_occupiedHas(occupied, a, j, 'node')) addNode(a, j);
      if (bJoint && !_occupiedHas(occupied, b, j, 'node')) addNode(b, j);
    });
  }

  // SE7h ADD-ON 2 (Fred: nodes "at rail ends"): its own step, deliberately
  // separate from the crossings loop below — that loop explicitly SKIPS a
  // rail's own two endpoints (a tie-end/crossing convention, see its own
  // comment), so a bare rail end only ever gets a node here, gated by this
  // flag alone. Canonical frame like everything else in this function;
  // orient() at the `return` transposes these back out same as any other
  // nodePoint. Board/rect mode: unchanged, one node pair per RAIL ROW
  // (matches today's behavior exactly, including for a row whose rail was
  // itself skipped by `occupied` — iterating `railRows`, not the emitted
  // segments, preserves that). T48 boundary mode: a node pair per EMITTED
  // rail SEGMENT instead (a row may have 0, 1, or several), since "the
  // extent's own iMin/iMax" isn't a meaningful single pair of endpoints
  // any more — this is the natural generalization, not a behavior change,
  // and reduces to the board/rect case exactly when there's one full-width
  // segment per row.
  if (nodes.railEnds) {
    if (isBoundary) {
      for (const seg of segments) {
        if (seg.kind !== 'rail') continue;
        if (!_occupiedHas(occupied, seg.a.i, seg.a.j, 'node')) addNode(seg.a.i, seg.a.j);
        if (!_occupiedHas(occupied, seg.b.i, seg.b.j, 'node')) addNode(seg.b.i, seg.b.j);
      }
    } else {
      for (const j of railRows) {
        if (!_occupiedHas(occupied, iMin, j, 'node')) addNode(iMin, j);
        if (!_occupiedHas(occupied, iMax, j, 'node')) addNode(iMax, j);
      }
    }
  }

  // Ties — one per column (hand-picked list, or density-gated/count-based
  // across the full extent width).
  const columns = Array.isArray(ties.columns) && ties.columns.length
    ? ties.columns
    : Array.from({ length: iMax - iMin + 1 }, (_, k) => iMin + k);
  const forcedSet = Array.isArray(ties.columns) ? new Set(ties.columns) : null;

  // T67 AMEND #4 (render+view of a REAL hourglass caught this — a
  // pinched/non-convex shape can have BOTH rail-row endpoints genuinely
  // covered while the column dips OUTSIDE the boundary somewhere in
  // BETWEEN them, e.g. crossing the waist): checking only "is there a
  // rail at each end" was NOT enough — the tie-emission loop below (its
  // own `isBoundary` branch, a few lines down) ALSO independently clips
  // each tie along its own column, which can SHORTEN it past one of
  // those "covered" endpoints without a per-endpoint check ever seeing
  // it. `tieSpanIntact` replicates that EXACT clipping computation and
  // only accepts a candidate span if it comes back UNSHORTENED (a real
  // rail-to-rail bridge, not a boundary-cut stub) — always `true` in
  // board/rect mode, so `_tieSlotsByCount`'s own 'rails' branch behaves
  // byte-identically to before this amendment there.
  const tieSpanIntact = (i, jStart, jEnd) => {
    if (!isBoundary) return true;
    const lo = Math.min(jStart, jEnd), hi = Math.max(jStart, jEnd);
    const colScan = _colScanLine(i, orientation);
    // H23 item 66: the TIE boundary here (not the rails' own) — an
    // anchored (rail-to-rail) bridge is only declared "intact" when it
    // ALSO clears the contour by the declared clearance, not merely when
    // it stays inside the raw shape (MEASURED: a straight bridge can run
    // close enough to a concave contour section, e.g. an hourglass waist,
    // to violate clearance without ever crossing it).
    const inside = insideSpans(colScan, tieBoundaryPrimitives);
    const combined = _unionSpans(inside, collinearSpans(colScan, tieBoundaryPrimitives));
    const pieces = _clipToSpans(lo, hi, combined);
    return pieces.length === 1 && pieces[0].a === lo && pieces[0].b === hi;
  };

  // T56: WHICH columns get a tie is a GLOBAL decision in count-mode (it
  // has to see every candidate at once to pick `count` of them), unlike
  // density-mode's own independent per-column gate — so the slot list is
  // computed up front here, then fed through the SAME emission loop below
  // either way (only how `tieSlots` gets built differs by mode).
  let tieSlots;
  let tieShortfall = null;
  // H23 item 66: hoisted out of the `count`-mode branch below (was local
  // to it) -- the LAST, inset-independent clearance check further down can
  // drop a tie AFTER `tieShortfall` is first computed here, so the actual
  // final count needs re-checking against this SAME minimum once every
  // drop (clip, min-spacing, AND this item's own new one) has happened.
  let countMin = null;
  if (ties.mode === 'count') {
    // T67 AMEND #4 — `tieSpanIntact` verifies the COLUMN stays inside the
    // boundary via `insideSpans`' own vertical (col) scan; a rail ROW's
    // own visible extent comes from a SEPARATE horizontal (row) scan,
    // independently end-rule-pulled-back. For almost every case these
    // agree, but a genuinely pinched/asymmetric boundary can disagree at
    // its own extreme edge (measured directly, not assumed: seed 42's own
    // default hourglass, column 0 passed the col-scan check while row
    // 12's own ACTUAL emitted rail only reaches x=1.05, never x=0 at all).
    // Ground truth for "does a tie's own end land on a rail" is the rail's
    // own REAL, ALREADY-EMITTED segment (rails always emit before ties,
    // above). T80 item 1: this check now runs while the ties are CHOSEN
    // (passed into `_tieSlotsByCount`), not as a filter afterwards, so a
    // rejected tie no longer lowers the delivered count.
    let onRealRails = () => true;
    if (isBoundary) {
      const railSpansByRow = new Map();
      for (const seg of segments) {
        if (seg.kind !== 'rail') continue;
        if (!railSpansByRow.has(seg.a.j)) railSpansByRow.set(seg.a.j, []);
        railSpansByRow.get(seg.a.j).push([Math.min(seg.a.i, seg.b.i), Math.max(seg.a.i, seg.b.i)]);
      }
      const onRealRail = (j, i) => (railSpansByRow.get(j) || []).some(([lo, hi]) => i >= lo - 1e-9 && i <= hi + 1e-9);
      // T67 AMEND 3+4: a one-ended slot only needs its OWN rail end
      // (jStart) validated — jEnd is a deliberate free stub, never
      // expected to be on a rail at all.
      onRealRails = (slot) => !slot.anchored
        || (slot.oneEndedFree ? onRealRail(slot.jStart, slot.i) : (onRealRail(slot.jStart, slot.i) && onRealRail(slot.jEnd, slot.i)));
    }
    const minSpacingCells = (ties.minSpacing ?? PATTERN_DEFAULTS.ties.minSpacing) / P.spacing;
    const byCount = _tieSlotsByCount(railRows, columns, ties, jMin, jMax, seed, tieSpanIntact, onRealRails, minSpacingCells);
    tieSlots = byCount.slots;
    countMin = byCount.countMin;
    if (tieSlots.length < countMin) tieShortfall = { placed: tieSlots.length, min: countMin };
  } else {
    tieSlots = [];
    for (const i of columns) {
      const forced = forcedSet ? forcedSet.has(i) : false;
      const span = _tieSpanForColumn(i, seed, ties, railRows, jMin, jMax, forced, rails.mode);
      if (span) tieSlots.push({ i, jStart: span.jStart, jEnd: span.jEnd });
    }
  }

  // T77 (TIE-GAP): runs on the FINAL candidate list, after every other
  // filter above (boundary-intactness, one-ended placement, ...) has
  // already settled it -- both count-mode and density-mode/Shape-Lattice
  // (boundary-clipped) ties converge to this one `tieSlots` array before
  // it, so one filter covers every mode, never a per-mode copy. (Count
  // mode already applied the same rule while choosing -- T80 item 1 -- so
  // for it this is a no-op.)
  tieSlots = _enforceTieMinSpacing(tieSlots, ties.minSpacing ?? PATTERN_DEFAULTS.ties.minSpacing, P.spacing);

  // H23 item 66: whenever `tieBoundaryPrimitives` is a genuine (narrower)
  // second boundary, the clip above ALREADY lands a piece's own crossing
  // end at the clearance-respecting position (tie-half-width + the
  // declared gap, already inset into the boundary geometry itself) --
  // `_applyEndRule`'s own 'inset' pull-back must NOT ALSO subtract
  // tie-half-width on top of that (it would double-count it, over-
  // shortening every clipped tie by a second half-width for nothing).
  // Centerline mode (`tieBoundaryPrimitives === boundaryPrimitives`,
  // `endRule === 'on-boundary'`) is unaffected either way -- that branch
  // never reads `halfWidth` at all.
  const tieClearanceApplied = tieBoundaryPrimitives !== boundaryPrimitives;
  const halfTie = tieClearanceApplied ? 0 : widths.ties / 2 / P.spacing;
  for (const { i, jStart, jEnd, anchored, oneEndedFree } of tieSlots) {
    // T48: the tie's own density/span/anchor (or T56 count) draw (above)
    // is UNCHANGED here — boundary mode doesn't touch WHETHER or how far
    // a tie is drawn, only clips the result to what's actually inside the
    // shape, same "shorten, don't re-decide" split as the rails loop
    // above. Board/rect mode: `pieces` is exactly one un-clipped piece,
    // so this reduces to today's single segment/end-node pair byte-for-byte.
    //
    // T67 AMEND #4 (render+view caught this too, a SECOND layer of the
    // same bug): an `anchored` slot (rails-mode, `tieSpanIntact` already
    // PROVED the full [jStart,jEnd] run survives boundary-clipping
    // UNCHANGED) still hit the SAME clip-then-`_applyEndRule` path below
    // — `_clipToSpans` reports `aIsCrossing`/`bIsCrossing` true whenever
    // an end happens to COINCIDE with the boundary's own crossing point
    // (which a rail-row end often does, near the board edge), and the
    // "on-boundary" ending rule then pulls that end back by `halfTie` —
    // correct for a FREE end genuinely meeting the boundary, wrong for
    // an end that's supposed to land EXACTLY on a rail: the tie stopped
    // `halfTie` short of the rail it was declared to bridge to. A pure
    // rail-to-rail anchored slot skips this whole branch — both its own
    // ends are already exactly right by construction, nothing left to
    // clip or pull back.
    //
    // T67 AMEND 3+4: a ONE-ENDED slot (`oneEndedFree`) is only HALF
    // anchored — `jStart` is a real rail row (never pull it back), but
    // `jEnd` is a genuinely free stub whose own span was chosen to clear
    // the NEXT rail, not the boundary — it can still legitimately run
    // outside the boundary (a Shape Lattice silhouette) and needs the
    // SAME clip+end-rule treatment any ordinary free end gets. Runs the
    // normal boundary path, then forces OFF whichever resulting piece
    // end lands exactly on `jStart` (the known rail row) so `_applyEndRule`
    // never pulls that one back, leaving the free end's own crossing
    // status untouched either way.
    let pieces;
    let colScan = null;
    if (anchored && !oneEndedFree) {
      pieces = [{ a: jStart, b: jEnd, aIsCrossing: false, bIsCrossing: false }];
    } else if (isBoundary) {
      colScan = _colScanLine(i, orientation);
      // H23 item 66: the TIE boundary (further inset by the declared
      // clearance), not the rails' own -- see tieBoundaryPrimitives's own
      // doc comment above.
      const inside = insideSpans(colScan, tieBoundaryPrimitives);
      const combined = _unionSpans(inside, collinearSpans(colScan, tieBoundaryPrimitives));
      pieces = _clipToSpans(Math.min(jStart, jEnd), Math.max(jStart, jEnd), combined);
      if (oneEndedFree) {
        pieces = pieces.map((p) => ({
          ...p,
          aIsCrossing: Math.abs(p.a - jStart) < 1e-9 ? false : p.aIsCrossing,
          bIsCrossing: Math.abs(p.b - jStart) < 1e-9 ? false : p.bIsCrossing,
        }));
      }
    } else {
      // T67 AMEND 3+4 self-caught bug: a DOWNWARD one-ended stub
      // (`jEnd = jStart - span`, so `jEnd < jStart`) hit
      // `_applyEndRule`'s own degenerate-collapse guard (`if (na >= nb)
      // ...` — na/nb start equal to a/b here since aIsCrossing/
      // bIsCrossing are both false, so an already-descending a>b pair
      // trips it immediately), COLLAPSING both ends to their shared
      // midpoint — a real, reproduced failure (50-seed board-mode test,
      // multiple seeds), not a hypothetical. `a`/`b` are genuinely
      // interchangeable labels for "this piece's two points" everywhere
      // downstream (`segments.push` below doesn't care which is which),
      // so ordering them ascending here is free and matches every OTHER
      // candidate-building path in this function (rail-to-rail bridging,
      // and the boundary-mode branch above via its own Math.min/max).
      pieces = [{ a: Math.min(jStart, jEnd), b: Math.max(jStart, jEnd), aIsCrossing: false, bIsCrossing: false }];
    }
    for (const piece of pieces) {
      // T51: same as the rails loop above — no separate shrink step.
      const { a, b, aJoint, bJoint } = _applyEndRule(piece.a, piece.b, piece.aIsCrossing, piece.bIsCrossing, endRule, halfTie);
      // T73 AMEND 3b: same "only a genuinely split column" scoping as the
      // rails loop above.
      if (pieces.length > 1 && Math.abs(b - a) < minTiePieceLattice) continue;
      // H23 item 66: a LAST, inset-algorithm-INDEPENDENT clearance check,
      // on every piece (not just a clipped free end): two real gaps
      // MEASURED live, 50-seed sweep, neither one the clip/pull-back logic
      // above can see --
      //   (a) an ANCHORED tie (both ends real rail rows) skips the clip
      //       entirely by design (both ends are correct "by construction"
      //       for STAYING INSIDE the shape, T67 AMEND #4's own comment
      //       above) -- but a rail can legitimately sit closer to the
      //       contour than a tie now must (rails never got this item's own
      //       rule), and a bridging tie inherits that closeness at an end
      //       nothing here ever pulls back;
      //   (b) even a genuinely CLIPPED free end can still land short: the
      //       wider tie-inset (`tieBoundaryPrimitives`) is a polygon-OFFSET
      //       operation, and a naive offset is not perfectly uniform on a
      //       concave shape -- it can under-shrink right where a tie's own
      //       column crosses a sharp concave feature, so the clip's own
      //       "inside this region" can be a few hundredths of an inch
      //       short of the TRUE declared clearance.
      // One direct, independent measurement settles both: sample along
      // this piece's own full length (not just its two ends -- MEASURED
      // live, 50-seed sweep: a straight column CAN run genuinely close to
      // a concave contour section somewhere in its own MIDDLE without
      // either end ever being the closest point, e.g. a shallow arc the
      // column grazes tangent-ish to one side of) against
      // `trueContourPrimitives` (the contour's own TRUE, zero-inset
      // position, never the inset approximation) with the exact same
      // point-to-primitive distance this item's own pure test uses as its
      // own independent oracle. Short of the declared clearance anywhere
      // along it -> drop the tie (skip, never move -- T80 item 1's own
      // precedent, applied to this new case). `orient()` un-rotates a
      // canonical (i,j) into the SAME un-oriented frame
      // `trueContourPrimitives` always lives in (see `_colScanLine`'s own
      // doc comment for why boundary primitives are never transposed).
      if (isBoundary && trueContourPrimitives && trueContourPrimitives.length) {
        const toReal = (j) => { const q = orient({ i, j }, orientation); return { x: q.i, y: q.j }; };
        const distAt = (j) => Math.min(...trueContourPrimitives.map((p) => distToPrimitive(toReal(j), p)));
        const samples = 8;
        let short = false;
        for (let k = 0; k <= samples; k++) {
          const j = a + (b - a) * k / samples;
          if (distAt(j) < tieClearanceLattice - 1e-9) { short = true; break; }
        }
        if (short) continue;
      }
      if (_occupiedHas(occupied, i, a, 'tie')) continue;
      segments.push({
        kind: 'tie', a: { i, j: a }, b: { i, j: b },
        aContourHit: colScan ? contourHit(colScan, a, piece.aIsCrossing) : undefined,
        bContourHit: colScan ? contourHit(colScan, b, piece.bIsCrossing) : undefined,
        // T73 AMEND 3c: same "one original piece, split mid-column" idea
        // as the rails loop above — `i` is unique per tie slot already.
        railGroup: i,
      });

      if (nodes.ends) {
        if (!_occupiedHas(occupied, i, a, 'node')) addNode(i, a);
        if (!_occupiedHas(occupied, i, b, 'node')) addNode(i, b);
      }
      if (aJoint && !_occupiedHas(occupied, i, a, 'node')) addNode(i, a);
      if (bJoint && !_occupiedHas(occupied, i, b, 'node')) addNode(i, b);
    }
  }

  // H23 item 66: the LAST, inset-independent clearance check above can drop
  // a count-mode tie `_tieSlotsByCount`'s own refill already accepted as
  // meeting Count's minimum -- re-settle `tieShortfall` against the ACTUAL
  // final count, the same T80 item 1 rule ("report when fewer than Count's
  // minimum fit"), now that every drop (clip, min-spacing, this one) has
  // happened. A no-op whenever nothing from this item's own check fired.
  if (countMin != null) {
    // (the emission loop above only ever DROPS a candidate slot, never adds
    // one beyond what _tieSlotsByCount already chose, so actualTieCount can
    // only be <= tieSlots.length -- an ALREADY-set tieShortfall, built from
    // that same tieSlots.length, can only ever need lowering here, never
    // clearing.)
    const actualTieCount = segments.reduce((n, s) => n + (s.kind === 'tie' ? 1 : 0), 0);
    if (actualTieCount < countMin) tieShortfall = { placed: actualTieCount, min: countMin };
  }

  // Crossings — reuse latticeCrossings (editor-lattice.js) rail-by-rail
  // against every tie, exactly the primitive SE7a's interactive tool
  // already uses; no new crossing math.
  if (nodes.crossings) {
    const railSegs = segments.filter(s => s.kind === 'rail');
    const tieSegs = segments.filter(s => s.kind === 'tie');
    for (const rail of railSegs) {
      const pts = latticeCrossings(rail, tieSegs);
      for (const p of pts) {
        // latticeCrossings includes seg's OWN two endpoints alongside the
        // real crossings (editor-lattice.js:72, "plus seg's own two
        // endpoints") — here `seg` is the RAIL, so its endpoints are the
        // extent's left/right boundary columns, which are NOT tie-end
        // nodes and must be excluded, or every rail would grow a spurious
        // node at each edge of the board regardless of whether any tie is
        // actually there.
        if (p.i === rail.a.i && p.j === rail.a.j) continue;
        if (p.i === rail.b.i && p.j === rail.b.j) continue;
        if (!_occupiedHas(occupied, p.i, p.j, 'node')) addNode(p.i, p.j);
      }
    }
  }

  // Transpose back OUT of the canonical frame into real board coordinates
  // (a no-op when orientation is 'horizontal' — orient() is the identity
  // then, so this whole map costs nothing observable in today's default).
  return {
    // T80 item 1: set when Count asks for more ties than fit (placed < min).
    tieShortfall,
    segments: segments.map((s) => ({
      kind: s.kind,
      a: orient(s.a, orientation),
      b: orient(s.b, orientation),
      // T73 AMEND 3: aContourHit/bContourHit are {index,end} attribution
      // against the CONTOUR's own primitive list, not lattice {i,j}
      // points — orientation-independent, passed through unchanged.
      aContourHit: s.aContourHit,
      bContourHit: s.bContourHit,
      // T73 AMEND 3c: a row/column key, not a lattice point — also
      // orientation-independent, passed through unchanged.
      railGroup: s.railGroup,
      ...(s.protect != null ? { protect: s.protect } : {}),
      ...(s.railId ? { railId: s.railId } : {}),
    })),
    nodePoints: nodePoints.map((p) => orient(p, orientation)),
  };
}

// ─────────────────────────────────────────────────────────────────────────
// DOM-touching — generatePattern and its helpers (slice 2). Everything
// above this line is pure; everything below touches editor/svg.js.
// ─────────────────────────────────────────────────────────────────────────

/** Resolve PATTERN.extent -> concrete lattice bounds. 'board' (the only
 *  mode slice 2 needs) derives from editor._mW/_mH — the same board-
 *  inches units toLattice/fromLattice already assume (their own doc
 *  comments) — inset to PATTERN.size, centred (T75 LAT-SIZE;
 *  `sizedBoardRegion`, editor-lattice-boundary.js — retires the old
 *  PATTERN.margin lattice-cell inset, SE7c's own "nothing generated sits
 *  exactly on the board edge" concern, now met by the SAME real-inches
 *  default `sizedBoardRegion` falls back to when `size` is unset). 'rect' (declared
 *  in the shape for a future "pattern only in this region", design doc
 *  §1) is honored directly, UN-inset — its stored bounds are an explicit
 *  caller-given rectangle, not the board edge, so margin doesn't apply;
 *  supporting it costs nothing extra, so both modes are handled rather
 *  than only the one this slice strictly needs.
 *  SE7k AMEND 1: exported (despite the underscore — same convention as
 *  this file's own nextSeed/_perfLog-style exceptions) so a Rail click-
 *  spawn (editor-interaction.js) can size itself to "the SAME extent
 *  Generate uses" without a second, divergent copy of this margin math.
 *
 *  T48 (SE13 Slice 2) 'boundary' branch: takes an OPTIONAL 3rd arg,
 *  `boundaryPrimitives` — the boundary shape's own SE13 Slice 1 primitive
 *  list, in WORLD/model-space inches (the SAME frame `worldPoint` bakes a
 *  live element's transform into elsewhere in this file) — T51: ALREADY
 *  the shape's own true inward-offset boundary when it's visibly
 *  stroked, not the raw edge (`_resolveBoundaryPrimitives`'s own job).
 *  Finding the live `data-boundary-ref` element and calling
 *  `shapeToPrimitives`/`shapeToInnerBoundaryPrimitives` on it is
 *  deliberately NOT done here: both are async (the `text` case awaits a
 *  font fetch) while every other `_resolveExtent` caller today is
 *  synchronous — rather than making every existing board/rect caller
 *  `await` for a code path they never use, the async DOM lookup is left
 *  to Slice 3's own live-wiring caller, which resolves
 *  `boundaryPrimitives` once (baking the element's own transform) and
 *  passes the result in here. This function's own job, staying
 *  synchronous, is just the lattice-unit SCALE (divide every primitive
 *  coordinate by `spacing`, exact for a uniform scale — rx/ry/phi/theta
 *  all stay geometrically correct, not approximated) plus the bbox
 *  pre-filter (`primitivesBBox`, SE13 Slice 1/T48) rounded OUT to whole
 *  lattice cells so a boundary that doesn't land exactly on a grid line
 *  still gets every row/column it actually touches considered. An empty/
 *  degenerate primitive list (deleted boundary element, self-intersecting
 *  shape, or a fully-collapsed inner offset — T51) resolves to an
 *  inverted, empty extent — `computePattern`'s own row loop
 *  (`jMin > jMax`) then naturally emits nothing, same "declined
 *  gracefully" shape §2 already establishes for `insideSpans` itself. */
export function _resolveExtent(editor, PATTERN, boundaryPrimitives, tieBoundaryPrimitives, rawContourPrimitives) {
  const spacing = PATTERN.spacing || PATTERN_DEFAULTS.spacing;
  const extentSpec = PATTERN.extent || { mode: 'board' };
  if (extentSpec.mode === 'rect') {
    const { iMin, jMin, iMax, jMax } = extentSpec;
    return { iMin, jMin, iMax, jMax };
  }
  if (extentSpec.mode === 'boundary') {
    const primitives = (boundaryPrimitives || []).map((p) => _scalePrimitiveToLattice(p, spacing));
    const bbox = primitivesBBox(primitives);
    if (!bbox) return { iMin: 0, jMin: 0, iMax: -1, jMax: -1, mode: 'boundary', primitives: [] };
    // H23 item 66: a SEPARATE, tie-specific boundary (inset further than
    // the rails' own) — absent whenever the caller didn't resolve one
    // (centerline mode, or no boundary element at all), in which case
    // every tie-side consumer below falls back to `primitives` itself,
    // unchanged from before this item.
    const tiePrimitives = tieBoundaryPrimitives ? tieBoundaryPrimitives.map((p) => _scalePrimitiveToLattice(p, spacing)) : null;
    // H23 item 66: the contour at its own TRUE, zero-inset position --
    // the last-resort, inset-algorithm-independent distance check's own
    // input (see its call site's doc comment). Absent exactly when
    // `tiePrimitives` is (same caller, same reason).
    const trueContourPrimitives = rawContourPrimitives ? rawContourPrimitives.map((p) => _scalePrimitiveToLattice(p, spacing)) : null;
    return {
      iMin: Math.floor(bbox.xMin), jMin: Math.floor(bbox.yMin),
      iMax: Math.ceil(bbox.xMax), jMax: Math.ceil(bbox.yMax),
      mode: 'boundary', primitives, tiePrimitives, trueContourPrimitives,
    };
  }
  const region = sizedBoardRegion({ x: 0, y: 0, w: editor._mW, h: editor._mH }, PATTERN.size);
  const topLeft = toLattice({ x: region.x, y: region.y }, spacing);
  const bottomRight = toLattice({ x: region.x + region.w, y: region.y + region.h }, spacing);
  return {
    iMin: topLeft.i, jMin: topLeft.j,
    iMax: bottomRight.i, jMax: bottomRight.j,
  };
}

/** T48: one SE13 Slice 1 primitive, WORLD-space inches -> lattice-UNIT
 *  space (divide every coordinate by `spacing`) — a uniform scalar scale,
 *  so an ellipse/arc's rx/ry scale together and its phi/theta stay exact
 *  (angles are scale-invariant), not an approximation. Mirrors `toLattice`
 *  itself (`{x,y} -> {i,j}` is the same division, just not rounded to an
 *  integer here — `insideSpans` needs the CONTINUOUS position). */
export function _scalePrimitiveToLattice(prim, spacing) {
  const pt = (p) => ({ x: p.x / spacing, y: p.y / spacing });
  switch (prim.type) {
    case 'L': return { type: 'L', p0: pt(prim.p0), p1: pt(prim.p1) };
    case 'C': return { type: 'C', p0: pt(prim.p0), p1: pt(prim.p1), p2: pt(prim.p2), p3: pt(prim.p3) };
    case 'CIRCLE': return { type: 'CIRCLE', cx: prim.cx / spacing, cy: prim.cy / spacing, r: prim.r / spacing };
    case 'A': return {
      type: 'A', cx: prim.cx / spacing, cy: prim.cy / spacing,
      rx: prim.rx / spacing, ry: prim.ry / spacing, phi: prim.phi, theta1: prim.theta1, dTheta: prim.dTheta,
    };
    default: return prim;
  }
}

/** A DETACHED lattice element's identity point(s), in lattice coords, at
 *  their WORLD position (worldPoint bakes any transform= a Select-mode
 *  drag wrote — "moved elements count where they ARE", per the dispatch).
 *  Nodes are a <circle>: one point, its centre. Rails/ties are a <line>:
 *  BOTH endpoints — a detached segment could have been dragged/rotated so
 *  either end is now the one a future column/row's generated start would
 *  land on; occupying both is the conservative (more coverage, not less)
 *  choice, a disclosed widening of computePattern's own "start point
 *  only" convention for freshly-generated elements (that convention is
 *  about which cell a NEW segment is keyed by; this is about which
 *  cells an EXISTING, possibly-reoriented one should block). */
function _elementIdentityLatticePoints(el, kind, spacing) {
  if (kind === 'node') {
    const cx = parseFloat(el.attr('cx')), cy = parseFloat(el.attr('cy'));
    if (Number.isNaN(cx) || Number.isNaN(cy)) return [];
    return [toLattice(worldPoint(el, { x: cx, y: cy }), spacing)];
  }
  const pts = [];
  const x1 = parseFloat(el.attr('x1')), y1 = parseFloat(el.attr('y1'));
  const x2 = parseFloat(el.attr('x2')), y2 = parseFloat(el.attr('y2'));
  if (!Number.isNaN(x1) && !Number.isNaN(y1)) pts.push(toLattice(worldPoint(el, { x: x1, y: y1 }), spacing));
  if (!Number.isNaN(x2) && !Number.isNaN(y2)) pts.push(toLattice(worldPoint(el, { x: x2, y: y2 }), spacing));
  return pts;
}

/** SE7i: every DETACHED lattice element ON THE TARGET LAYER (carries
 *  LATTICE_ATTR, lacks OWNERSHIP_ATTR) becomes one or more "i,j,kind"
 *  occupied keys — computePattern skips generating fresh content there
 *  (design doc §2's detach-overlap mitigation). Scoped to `layerId` now
 *  that a pattern lives on ONE layer (SE7i, "I don't mind if all lattice
 *  geometry is in one layer"): a DIFFERENT layer's own lattice content is
 *  a physically separate pass and never blocks this one. Elements still
 *  OWNED (about to be removed and regenerated in the same call) are
 *  excluded here, not because they aren't real, but because they won't
 *  exist by the time the fresh pattern is emitted. */
function _collectOccupied(editor, layerIds, spacing) {
  // T76 (SE17): `layerIds` is now an ARRAY (one entry per kind-layer:
  // rails/ties/nodes each hand-drawable independently on their OWN layer)
  // rather than the single shared layer every kind used to draw on.
  const ids = Array.isArray(layerIds) ? layerIds : [layerIds];
  const occupied = new Set();
  if (!editor._sketchLayer) return occupied;
  editor._sketchLayer.children().toArray().forEach((ch) => {
    if (!ch || !ch.node) return;
    if (!ids.includes(ch.node.getAttribute('data-layer'))) return;
    const kind = ch.node.getAttribute(LATTICE_ATTR);
    if (!kind) return;
    if (ch.node.hasAttribute(OWNERSHIP_ATTR)) return;
    for (const pt of _elementIdentityLatticePoints(ch, kind, spacing)) {
      occupied.add(`${pt.i},${pt.j},${kind}`);
    }
  });
  return occupied;
}

/**
 * SE7i (Fred: "I don't mind if all lattice geometry is in one layer" +
 * "regenerate should clear and use the same layer, I'll create a new one
 * if I want"): Generate/Regenerate write rails, ties and nodes into the
 * CURRENT ACTIVE layer — never creating a layer of its own. A second,
 * independent lattice is the user's own choice: make a new layer,
 * activate it, Generate. First clears EVERY element the active layer
 * already carries an OWNERSHIP_ATTR for (including pieces moved by hand
 * since — SE7i retires the old "detach on move" rule), then emits the
 * fresh computation there. Hand-drawn content in that layer (no
 * OWNERSHIP_ATTR) is untouched. One undo step total: every internal step
 * below is undo-silent by construction; pushState() fires exactly once,
 * at the end.
 *
 * @param {object} editor  a live VectorEditor instance (`editor._sketchLayer`,
 *   `editor._layers`, `editor._activeLayer`, `editor._mW`/`_mH`,
 *   `editor.pushState`, `editor._notifyChange` all required).
 * @param {object} PATTERN  see PATTERN_DEFAULTS. `PATTERN.id` is read AND
 *   written (mutated in place) — first Generate on a layer assigns it if
 *   absent; used only for the Generate/Regenerate button label now
 *   (ownership itself is layer-based, not id-based — see below).
 * @returns {{segments, nodePoints}} the same shape computePattern returns,
 *   for callers that want to inspect what was just drawn (e.g. a test).
 *
 * T49 (SE13 Slice 3): now ASYNC. `PATTERN.extent.mode === 'boundary'`
 * needs `shapeToPrimitives` (SE13 Slice 1), which is itself async (the
 * `text` boundary kind awaits a font fetch) — rather than a second,
 * sync-only code path, every caller now awaits this one. Board/rect mode
 * still resolves synchronously internally (no real await point is hit),
 * so the observable timing for every EXISTING caller is unchanged; only
 * boundary mode's own callers (the Boundary panel, the commit-refill
 * hook below) need to actually care that this returns a Promise now.
 */
// T59: moved up from just below generatePattern (originally declared only
// for refreshBoundaryPatterns' own re-entrancy) — generatePattern itself
// now ALSO sets this flag around its own commit (see its own end, below),
// so a caller that invokes generatePattern DIRECTLY on a boundary-mode
// pattern (every "Generate" button; T59's own new handle-drag `finish`)
// doesn't trigger a REDUNDANT extra refill-and-pushState of itself via
// the commit hook. Needed before generatePattern can reference it.
let _boundaryRefillInProgress = false;

/**
 * T80 item 1: when Count asks for more ties than fit, say so in the editor's
 * status hint (the Shape Lattice panel's existing notice), and clear that
 * message -- only ours, never someone else's hint -- once it no longer applies.
 */
export function tieShortfallText(shortfall) {
  if (!shortfall) return null;
  // item 10 (Fred 2026-12-25, plain words): an inline note under the Ties settings, not a log line in the status bar
  return `Only ${shortfall.placed} ties fit (you asked for at least ${shortfall.min}). `
    + 'Ask for fewer, allow less space between ties or fewer with one free end, or make the shape wider.';
}
/** The Ties group's inline note (#shapeLatticeTiesNote): the last Generate's shortfall, else hidden. */
export const TIE_NOTE_ID = 'shapeLatticeTiesNote';
function _showTieShortfall(shortfall) {
  const text = tieShortfallText(shortfall);
  const note = typeof document !== 'undefined' ? document.getElementById(TIE_NOTE_ID) : null;
  if (!note) return;
  note.textContent = text || '';
  note.style.display = text ? '' : 'none';
}

/** The rail extent's row range in the canonical (rails-horizontal) frame computePattern works in. */
function _canonicalRailSpan(extent, orientation) {
  const a = orient({ i: extent.iMin, j: extent.jMin }, orientation);
  const b = orient({ i: extent.iMax, j: extent.jMax }, orientation);
  return { jMin: Math.min(a.j, b.j), jMax: Math.max(a.j, b.j) };
}

/**
 * Fred (protected rails): a generated rail the user recoloured, striped or cut with the scissors is protected from
 * Generate -- the next run redraws it at full length on its row and puts its colours / stripes / cuts back, scaled
 * to the new length. Moving alone never protects. Read from the drawn rails (owned, on the Rails layer, running
 * along the current rail direction -- after an orientation flip none do, so the flip drops every protection):
 * each chain of touching pieces (latticeChains) is one rail; it is protected when it has more than one piece or a
 * colour override. Per rail: its row as a fraction `at` of `span` (the extent it was drawn in), which of the
 * row's rails it is (`span`/`spans`, so a row that now splits differently gives the protection up), and each
 * piece's share of the rail's length, override colour and stripe run id. Pure DOM read.
 */
function _captureProtectedRails(editor, railLayerId, spacing, orientation, span) {
  if (!railLayerId || !editor._sketchLayer) return [];
  const tol = JOINT_TOL / spacing;
  const pieces = [];
  for (const ch of editor._sketchLayer.children().toArray()) {
    if (!ch || !ch.node || ch.type !== 'line') continue;
    if (ch.node.getAttribute('data-layer') !== railLayerId || ch.node.getAttribute(LATTICE_ATTR) !== 'rail') continue;
    if (!ch.node.hasAttribute(OWNERSHIP_ATTR)) continue;
    const n = (k) => parseFloat(ch.node.getAttribute(k));
    const w1 = worldPoint(ch, { x: n('x1'), y: n('y1') }), w2 = worldPoint(ch, { x: n('x2'), y: n('y2') });
    if ([w1.x, w1.y, w2.x, w2.y].some(Number.isNaN)) continue;
    const c1 = orient({ i: w1.x / spacing, j: w1.y / spacing }, orientation);
    const c2 = orient({ i: w2.x / spacing, j: w2.y / spacing }, orientation);
    pieces.push({ el: ch, kind: 'rail', a: { x: c1.i, y: c1.j }, b: { x: c2.i, y: c2.j } });
  }
  const rows = new Map();
  for (const chain of latticeChains(pieces, tol)) {
    if (chain.axis !== 'x') continue;
    const key = Math.round(chain.segments[0].a.y / tol);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(chain);
  }
  const out = [];
  const lo = (p) => Math.min(p.a.x, p.b.x), hi = (p) => Math.max(p.a.x, p.b.x);
  for (const chains of rows.values()) {
    chains.sort((c, d) => lo(c.segments[0]) - lo(d.segments[0]));
    chains.forEach((chain, idx) => {
      const segs = chain.segments;
      const styled = segs.length > 1 || segs.some((s) => s.el.node.hasAttribute(OVERRIDE_COLOR_ATTR));
      if (!styled) return;
      const j = segs[0].a.y;
      out.push({
        j,
        at: span && span.jMax > span.jMin ? (j - span.jMin) / (span.jMax - span.jMin) : null,
        span: idx,
        spans: chains.length,
        pieces: segs.map((s) => ({
          len: hi(s) - lo(s),
          color: s.el.node.getAttribute(OVERRIDE_COLOR_ATTR) || null,
          stripe: s.el.node.getAttribute(STRIPE_ATTR) || null,
        })),
      });
    });
  }
  return out;
}

/** Puts protected rail `pr`'s pieces back on freshly generated rail `el`: cut at the same fractions of its length
 *  (both ends of each cut written from the same numbers, like the scissors), then each piece's colour override and
 *  stripe run. A piece that would come out shorter than the rail's stroke width gives the protection up (the rail
 *  stays plain). Returns whether it was applied. No commit -- Generate stays one undo step. */
function _reapplyProtectedRail(el, pr) {
  if (!pr || !Array.isArray(pr.pieces) || !pr.pieces.length) return false;
  const n = (k) => parseFloat(el.node.getAttribute(k));
  let a = { x: n('x1'), y: n('y1') }, b = { x: n('x2'), y: n('y2') };
  // the pieces were captured from the low end of the row; walk the line from that end
  const pieces = (a.x + a.y <= b.x + b.y) ? pr.pieces : pr.pieces.slice().reverse();
  const total = pieces.reduce((acc, q) => acc + q.len, 0);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(total > 0)) return false;
  const min = minPieceLength(el);
  if (pieces.some((q) => (q.len / total) * length < min - 1e-9)) return false;
  const els = [el];
  let cur = el, acc = 0;
  for (let k = 0; k < pieces.length - 1; k++) {
    acc += pieces[k].len;
    const f = acc / total;
    const pt = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    const next = cur.clone();
    next.insertAfter(cur);
    if (next.node.hasAttribute('id')) next.node.removeAttribute('id');
    cur.attr({ x2: pt.x, y2: pt.y });
    next.attr({ x1: pt.x, y1: pt.y });
    els.push(next);
    cur = next;
  }
  els.forEach((e, k) => {
    const q = pieces[k];
    if (q.color) applyColorOverride(e, 'rails', q.color);
    if (q.stripe) e.attr(STRIPE_ATTR, q.stripe);
  });
  return true;
}

export async function generatePattern(editor, PATTERN, { amendUndo = false } = {}) {
  if (!editor || !editor._sketchLayer) return null;
  const docEpoch = editor._docEpoch; // the drawing this run started on (editor-io.js resetArtworkToFresh)
  if (!PATTERN.id) PATTERN.id = `lattice-${Date.now().toString(36)}`;

  // T76 (SE17): rails/ties/nodes each draw onto their OWN kind-layer now
  // (contour's own layer, when this pattern has one, is ensured
  // separately by regenerateSilhouette — the function that actually draws
  // it). Ensured before anything below (occupancy/clear-before-redraw)
  // resolves per kind-layer.
  const activeBefore = getActiveLayer(editor); // (a region row's layer stays the active one: see the setActiveLayer below)
  const kindLayerIds = _ensureKindLayers(editor, PATTERN, activeBefore, ['rails', 'ties', 'nodes']);

  // SE7g AMEND: emitSegment/emitNode (editor-lattice.js) paint from
  // editor._color — the general drawing-tool color, shared with the
  // hand-drawn Lattice tool — so each kind's own PATTERN.colors value is
  // applied by swapping editor._color in for that kind's emission loop
  // below, then restored here. Keeps emitSegment/emitNode themselves
  // untouched (still exactly what the hand-drawn tool needs).
  const previousColor = editor._color;
  const colors = { ...PATTERN_DEFAULTS.colors, ...(PATTERN.colors || {}) };
  PATTERN.colors = colors;
  // SE7i: per-kind physical sizes (inches) — generator-only, exactly the
  // same scope as colors above (the hand-drawn tool keeps its own
  // LATTICE_STYLE-derived sizing, emitSegment/emitNode's own default).
  const widths = { ...PATTERN_DEFAULTS.widths, ...(PATTERN.widths || {}) };
  PATTERN.widths = widths;
  const boundary = { ...PATTERN_DEFAULTS.boundary, ...(PATTERN.boundary || {}) };

  const spacing = PATTERN.spacing || PATTERN_DEFAULTS.spacing;
  const isBoundary = PATTERN.extent && PATTERN.extent.mode === 'boundary';
  let boundaryEl = null;
  let boundaryEls = [];
  let extent;
  if (isBoundary) {
    // T51: the resolved primitives are ALREADY the shape's own true
    // inward-offset boundary (or the raw shape, when unstroked/
    // centerline) — _resolveBoundaryPrimitives does the inset itself now.
    const resolved = await _resolveBoundaryPrimitives(editor, PATTERN, boundary, widths);
    boundaryEl = resolved.boundaryEl;
    boundaryEls = resolved.boundaryEls;
    // H23 item 66: a SECOND resolve, tie-specific, inset further by the
    // declared TIE_CONTOUR_CLEARANCE_IN (on top of the tie's own
    // half-width) — same element, same edge rule, only the half-width
    // differs. _resolveBoundaryPrimitives itself still forces 0 in
    // centerline mode regardless of what's passed, so this never fights
    // Fred's own deliberate "touch the centerline" choice there.
    const tieHalfWidth = widths.ties / 2 + TIE_CONTOUR_CLEARANCE_IN;
    const tieResolved = await _resolveBoundaryPrimitives(editor, PATTERN, boundary, widths, tieHalfWidth, resolved.primitives);
    // H23 item 66: a THIRD resolve, the contour at ZERO inset (its own
    // true, raw position) -- the widened inset above is a polygon-OFFSET
    // operation, and a naive offset is not perfectly uniform everywhere on
    // a concave shape (MEASURED live, 50-seed sweep: a tie bridging two
    // real rails can still land short of the declared clearance even
    // though BOTH the clip above and the anchored-tie check below already
    // ran — the inset itself, not the logic consuming it, under-shrank
    // near a concave feature). `computePattern`'s own emission loop uses
    // this as a last, inset-algorithm-INDEPENDENT distance check, the
    // same direct point-to-primitive measurement this item's own test
    // uses as its own oracle -- never trusting the offset's own accuracy
    // alone for a declared physical clearance.
    const rawResolved = await _resolveBoundaryPrimitives(editor, PATTERN, boundary, widths, 0);
    extent = _resolveExtent(editor, PATTERN, resolved.primitives, tieResolved.primitives, rawResolved.primitives);
  } else {
    extent = _resolveExtent(editor, PATTERN);
  }
  // the drawing was replaced (a project load / Clear) while the boundary resolved: nothing of the old one lands in it
  if (editor._docEpoch !== docEpoch) return null;
  // H20 item 6: a removed kind's id is absent from kindLayerIds (see
  // _ensureKindLayers) — filtered here so a deleted Ties/Nodes layer's old
  // (now-gone) id, or an entry that was never created, is never matched
  // against a live child's data-layer attribute.
  const kindLayerList = [kindLayerIds.rails, kindLayerIds.ties, kindLayerIds.nodes].filter(Boolean);
  // Layer lock (Fred 2026-10-18): a kind whose layer the user locked is left EXACTLY as it is -- its pieces are neither
  // cleared nor re-emitted below -- and the run says so, naming the layer.
  const lockedLayers = userLockedLayersOf(editor, kindLayerList);
  const lockedIds = new Set(lockedLayers.map((l) => String(l.id)));
  const kindLocked = (kind) => !!kindLayerIds[kind] && lockedIds.has(String(kindLayerIds[kind]));
  toastLayersLeftAsIs(lockedLayers);
  const occupied = _collectOccupied(editor, kindLayerList, spacing);
  // Fred (protected rails): read what the user styled BEFORE the owned pieces are cleared. The row fractions are
  // measured against the extent the rails were drawn in (railSpan, stored by the previous run).
  const orientation = PATTERN.orientation || PATTERN_DEFAULTS.orientation;
  const railSpan = _canonicalRailSpan(extent, orientation);
  const protectedRails = _captureProtectedRails(editor, kindLayerIds.rails, spacing, orientation, PATTERN.railSpan || railSpan);
  if (protectedRails.length) PATTERN.protectedRails = protectedRails;
  else delete PATTERN.protectedRails;
  PATTERN.railSpan = railSpan;

  // Remove every element EACH kind-layer already owns — the "replace",
  // not "diff", half of one-way generation, now scoped by layer rather
  // than by matching PATTERN.id (SE7i: "clears every generated piece in
  // that layer... including pieces moved by hand since" — ownership is
  // "has OWNERSHIP_ATTR at all", not "has THIS id", since a layer only
  // ever holds one pattern's generated content at a time). T76 (SE17):
  // one pattern now spans THREE such layers (rails/ties/nodes), not one.
  editor._sketchLayer.children().toArray().forEach((ch) => {
    if (ch && ch.node && kindLayerList.includes(ch.node.getAttribute('data-layer')) && !lockedIds.has(ch.node.getAttribute('data-layer')) && ch.node.hasAttribute(OWNERSHIP_ATTR)) {
      ch.remove();
    }
  });

  const { segments, nodePoints, tieShortfall } = computePattern(PATTERN, { extent, occupied });
  _showTieShortfall(tieShortfall);

  const tagOwned = (el) => { if (el) el.attr(OWNERSHIP_ATTR, PATTERN.id); return el; };
  // T72 (AMEND 5's own sweep, a real parity bug): skip a genuinely
  // zero-length piece rather than drawing a degenerate point element —
  // manifestFromLattice's own MIN_PIECE_LENGTH_IN filter (editor-
  // lattice.js) already excludes these from the manifest; without the
  // identical filter here, the app used to draw a `data-lattice="rail"`/
  // `"tie"` element the manifest never declared, an app/manifest COUNT
  // mismatch measured live at an extreme waistReach.
  const pieceLength = (p1, p2) => Math.hypot(p2.x - p1.x, p2.y - p1.y);

  // T76 (SE17): emitSegment/emitNode (editor-lattice.js) always stamp
  // `data-layer` from `ensureActiveLayer(editor)` — a shared contract with
  // the hand-drawn Lattice tool this function deliberately doesn't touch —
  // so targeting each kind's OWN layer means switching `_activeLayer`
  // (a raw assignment, not `setActiveLayer`, which would re-render the
  // layers panel and fire `editorLayersChanged` — expensive side effects
  // with nothing useful to show mid-loop) immediately before that kind's
  // own emit loop, exactly the recovered SE7b design's own technique. The
  // PRE-generate active layer is deliberately never restored — see the
  // `setActiveLayer(editor, kindLayerIds.rails)` call and its own doc
  // comment below.
  editor._activeLayer = kindLayerIds.rails;
  editor._color = colors.rails;
  const keptProtected = [];
  // a freshly minted rail must never take a custom entry's id (a loaded board's editor counter starts at 0)
  for (const seg of segments) {
    const n = seg.railId && /^rail(\d+)$/.exec(seg.railId);
    if (n) editor._nextRailId = Math.max(editor._nextRailId || 0, +n[1]);
  }
  for (const seg of segments) {
    if (seg.kind !== 'rail' || kindLocked('rails')) continue;
    const p1 = fromLattice(seg.a, spacing), p2 = fromLattice(seg.b, spacing);
    if (pieceLength(p1, p2) < MIN_PIECE_LENGTH_IN) continue;
    const el = tagOwned(emitSegment(editor, 'rail', p1, p2, widths.rails));
    if (el && seg.railId) el.attr(RAIL_ID_ATTR, seg.railId); // the custom entry's own id (see _placeCustomRails)
    if (el && seg.protect != null && _reapplyProtectedRail(el, protectedRails[seg.protect])) {
      keptProtected.push(protectedRails[seg.protect]);
    }
  }
  // a protection that found no matching piece this run is given up (Fred: "in doubt give up the protection")
  if (kindLocked('rails')) { /* rails left as they are: their protection record stays as it was */ }
  else if (keptProtected.length) PATTERN.protectedRails = keptProtected;
  else delete PATTERN.protectedRails;
  // H20 item 6: kindLayerIds.ties/.nodes is absent when the user deleted
  // that layer (_ensureKindLayers skips recreating a removedKinds entry) —
  // guarded so a removed kind's loop never runs (which would otherwise set
  // _activeLayer to undefined and let ensureActiveLayer/emitSegment spin up
  // a stray new layer to emit into, resurrecting the deleted kind anyway).
  if (kindLayerIds.ties && !kindLocked('ties')) {
    editor._activeLayer = kindLayerIds.ties;
    editor._color = colors.ties;
    for (const seg of segments) {
      if (seg.kind !== 'tie') continue;
      const p1 = fromLattice(seg.a, spacing), p2 = fromLattice(seg.b, spacing);
      if (pieceLength(p1, p2) < MIN_PIECE_LENGTH_IN) continue;
      tagOwned(emitSegment(editor, 'tie', p1, p2, widths.ties));
    }
  }
  if (kindLayerIds.nodes && !kindLocked('nodes')) {
    editor._activeLayer = kindLayerIds.nodes;
    editor._color = colors.nodes;
    for (const p of nodePoints) {
      // emitNode dedupes against an existing node at the same lattice cell
      // (findNodeAt, editor-lattice.js:99) — a belt-and-suspenders no-op if
      // occupied-detection already steered clear of it; returns null if so,
      // which tagOwned's own null-check handles.
      tagOwned(emitNode(editor, fromLattice(p, spacing), widths.nodeDiameter / 2));
    }
  }
  editor._color = previousColor;
  // T76 (SE17): land on the RAILS layer — real, editable, generated
  // content — rather than restoring whatever was active before Generate
  // ran (on a from-scratch pattern, that's the SAME layer that just
  // became Rails anyway; see `_ensureKindLayers`'s own doc comment on why
  // the ORIGINAL layer becomes Rails directly, not a fourth, orphaned
  // container). A real `setActiveLayer` call (not the raw assignment
  // above) so the layers panel and both property panels correctly
  // refresh — this directly avoids the recovered SE7b design's own
  // "generated layers were never the active one, so pieces were
  // unclickable" bug, on top of (not instead of) `editor-interaction.js`'s
  // own click-to-activate-that-layer behavior for every OTHER kind-layer.
  // Lattice regions (Fred 2026-12-25, "panels follow the row"): every setting change rebuilds the lattice, so a rebuild started
  // on one of THIS lattice's own layers (its Ties / Nodes / Contour row selected) keeps that layer active -- landing on Rails
  // bounced the editor to the Rails row after each Ties / Nodes / Contour edit. Any other start lands on Rails, as before.
  const ownIds = Object.values(PATTERN.layers || {}).filter((v) => v != null).map(String);
  const keep = activeBefore != null && ownIds.includes(String(activeBefore))
    && (editor._layers || []).some((l) => l && String(l.id) === String(activeBefore));
  setActiveLayer(editor, keep ? activeBefore : kindLayerIds.rails);

  // T74 AMEND 1 (Fred: "if draw boundary is off I shouldn't see it at
  // all"): the separate "Border" clone piece (T49 SE13 §7) — a SECOND,
  // independently-toggled outline drawn from the boundary element's own
  // geometry — is RETIRED. The SE14b contour segments themselves are now
  // the ONE thing ever drawn for a boundary/contour, gated solely by
  // `contour.show` (see usesContourCenterline / the emitter that draws
  // those segments); there is nothing left for this block to add.

  // F17 (P2): what this fill was made from (boundaryFillInputs), stored before the undo snapshot so undo/redo
  // restore it with the pieces it matches; refreshBoundaryPatterns refills only when it changes.
  PATTERN.fillInputs = boundaryFillInputs(editor, PATTERN);
  // Fred ("Undoing moving lattice geometry doesn't work" -- Shape Lattice Select, a contour piece, the floating
  // undo): a refill caused by an edit (a moved contour piece) used to be a SECOND undo step on top of the edit's
  // own. Undoing it landed on the in-between state (piece moved, old fill + old fillInputs), whose commit refilled
  // AGAIN and pushed over the undo -- stuck. A commit-triggered refill now folds into the edit's own step when
  // that step is still the latest thing pushed (never after an undo/redo), so one edit = one consistent step.
  // Audit (batch 2): `amendUndo` is the step the commit that DETECTED the change had just pushed (captured by
  // refreshBoundaryPatterns before the async gap) -- folded only if that exact step is still on top, never into
  // a later, unrelated edit's step that happened to be pushed meanwhile.
  // Audit (batch 3): `amendUndo = { restored }` -- this refill follows an UNDO/REDO restore (editor._restoring):
  // it corrects that restored step IN PLACE (still on top) and pushes nothing, so redo survives and the next Undo
  // moves on instead of landing on the same state again.
  syncLayerZOrder(editor); // rails < ties < nodes within a layer (hand-drawn pieces kept by Generate sit among them)
  const stack = Array.isArray(editor._undoStack) ? editor._undoStack : null;
  if (amendUndo && amendUndo.restored && stack && stack[stack.length - 1] === amendUndo.restored
      && typeof editor._snapshotState === 'function') {
    const fixed = editor._snapshotState();
    stack[stack.length - 1] = fixed;
  } else {
    const amendTarget = amendUndo === true ? editor._lastPushedState : amendUndo;
    if (amendTarget && stack && stack.length > 1
        && amendTarget === editor._lastPushedState && stack[stack.length - 1] === amendTarget) {
      stack.pop();
    }
    if (typeof editor.pushState === 'function') editor.pushState();
  }
  // T59 (a genuine, measured, PRE-EXISTING bug — confirmed live via CDP,
  // not assumed: 2 undo-stack entries per Generate press on a boundary-
  // mode layer, ever since T49 introduced boundary mode): this call's OWN
  // `_notifyChange('commit')` (editor.js) synchronously calls
  // `refreshBoundaryPatterns`, which — since `_boundaryRefillInProgress`
  // was never set by a DIRECT caller of generatePattern, only by
  // `refreshBoundaryPatterns` itself — sees the guard clear and re-runs
  // this SAME generatePattern a second time, which pushes a SECOND undo
  // step for one user gesture. Setting the guard around this call's own
  // commit (whenever this run is itself boundary-mode, the only case
  // refreshBoundaryPatterns would otherwise act on) suppresses that
  // redundant self-triggered refill — restored, not just cleared
  // afterward, in case a future caller ever invokes generatePattern from
  // INSIDE an already-in-progress refill.
  const wasRefilling = _boundaryRefillInProgress;
  if (isBoundary) _boundaryRefillInProgress = true;
  if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  _boundaryRefillInProgress = wasRefilling;

  return { segments, nodePoints, tieShortfall };
}

/**
 * T49 (SE13 §9, "commit-only link refresh"): re-run Generate for the
 * ACTIVE layer's own pattern whenever ANYTHING commits, but only when
 * that layer is actually in `extent.mode === 'boundary'` with a linked
 * shape — every other commit (the overwhelming majority) is a same-tick
 * no-op check, not a real regenerate. Reuses the SAME hook
 * `refreshOutlinePreview`/`refreshDrape` already fire from (`editor.js`'s
 * `_notifyChange('commit')`), per the design doc's own §9 instruction,
 * rather than a second, divergent "watch for boundary-shape edits" hook.
 *
 * Deliberately regenerates on EVERY commit while boundary mode is active,
 * not just a commit that touched the linked shape specifically — finding
 * "did THIS commit touch the linked element" would need its own tracking;
 * regenerating unconditionally is simpler, always correct (Generate is
 * idempotent for an unchanged boundary/seed), and "commit-only" already
 * rules out the truly expensive case (recomputing on every drag FRAME) —
 * see WORK-LOG-lane-b.md, T49, for the full disclosed tradeoff.
 *
 * Fire-and-forget: `editor.js`'s `_notifyChange` is synchronous and this
 * needs `generatePattern`'s own async boundary-resolution, so the refill
 * itself completes on a later microtask, not before `_notifyChange`
 * returns — an inherent consequence of `shapeToPrimitives`' own async
 * contract (the `text` boundary kind awaits a font fetch), not something
 * this function can avoid.
 */
/**
 * F17 (P2, SE16 prerequisite): what a boundary refill depends on, DECLARED —
 * the linked boundary elements' own geometry plus every pattern setting
 * except the style-only ones. `generatePattern` stores it on the pattern
 * (`fillInputs`) after each fill; `refreshBoundaryPatterns` refills only when
 * it has changed. So a hand edit (a piece moved by the lattice tool or
 * Select, a recolour, later a cut/join) survives any unrelated commit, while
 * a boundary/contour edit or a geometry setting change (a width: the fill's
 * inset depends on it) still refills. Replaces UI4 item 0's one-shot
 * `_skipBoundaryRefillOnce` flag, which only covered a Select-grab of a piece
 * (MEASURED F17: a panel recolour after a hand move regenerated and wiped
 * the move).
 */
const BOUNDARY_GEOMETRY_ATTRS = Object.freeze(['d', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry',
  'x1', 'y1', 'x2', 'y2', 'points', 'transform', 'stroke-width', 'font-size', 'font-family']);
/** Fred ("Stripe tool on contour doesn't stick -- I see the stripe for a second after confirm then it turns back
 *  to normal colour"): a stripe / scissors cut on the contour is a COLOUR cut -- it splits a segment into pieces
 *  without changing the shape. Keyed per element, that read as a new boundary, so every stripe refilled the whole
 *  lattice (new rails/ties, and a redrawn contour could drop the stripes). The contour's pieces are keyed here as
 *  the segments they came from: consecutive pieces a cut would have produced (mergeContourPrimitives, the same
 *  test Join/Regenerate use) collapse into one entry of exact start/end points (straight from the pieces' own
 *  `d`, so no float drift) + arc radius/winding + stroke width. A real reshape (a moved end, a new radius, a
 *  moved piece -- it gets a transform, which falls back to the plain per-element key) still changes the key. */
function _contourGeometryKey(els) {
  return contourPiecesKey(els.map((el) => ({ d: el.node.getAttribute('d'), sw: el.node.getAttribute('stroke-width') })));
}

/** `_contourGeometryKey` over plain `{ d, sw }` pieces (sw optional): the contour as the segments its pieces came
 *  from, cut/stripe pieces collapsed. Also what the frame-linked contour check compares (properties-shape-lattice.js
 *  refreshFrameLinkedContours -- Fred: "on confirm it returns to normal ... all edges do that on contour": a
 *  striped segment read as a changed contour there, and the regenerate wiped the stripes). Null if a `d` is not a
 *  single contour primitive. */
export function contourPiecesKey(pieces) {
  const out = [];
  let cur = null;
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const flush = () => { if (cur) out.push(cur.key()); cur = null; };
  for (const piece of pieces) {
    const prim = primitiveFromContourD(piece.d);
    if (!prim) return null;
    const [p0, p1] = contourPrimitiveEnds(prim);
    const sw = piece.sw ?? null;
    const merged = cur && cur.sw === sw ? mergeContourPrimitives(cur.prim, prim) : null;
    if (merged) { cur.prim = merged; cur.end = p1; continue; }
    flush();
    cur = { prim, start: p0, end: p1, sw,
      key() { return [this.prim.type, r6(this.start.x), r6(this.start.y), r6(this.end.x), r6(this.end.y),
        this.prim.type === 'A' ? [Math.round(this.prim.rx * 1e3) / 1e3, Math.sign(this.prim.dTheta || 1)] : null, this.sw]; } };
  }
  flush();
  return JSON.stringify(out);
}

export function boundaryFillInputs(editor, pattern) {
  const shapeId = pattern && pattern.boundary && pattern.boundary.shapeId;
  const els = _findBoundaryElements(editor, shapeId);
  const isPlainContourPiece = (el) => el.type === 'path' && el.node.hasAttribute(CONTOUR_SEG_INDEX_ATTR) && !el.node.getAttribute('transform');
  const contourKeyStr = els.length && els.every(isPlainContourPiece) ? _contourGeometryKey(els) : null;
  const contourKey = contourKeyStr ? JSON.parse(contourKeyStr) : null;
  const geometry = contourKey || els.map((el) => [el.type,
    ...BOUNDARY_GEOMETRY_ATTRS.map((k) => el.node.getAttribute(k)), el.node.textContent ?? null]);
  // style-only: colours (the kind colours, the contour's per-segment colours) never move a piece
  // protectedRails / railSpan: what the user styled, re-read every run -- never a reason to refill
  const { colors, fillInputs, contour, protectedRails, railSpan, ...settings } = pattern || {};
  const contourGeometry = contour ? Object.fromEntries(Object.entries(contour).filter(([k]) => k !== 'segmentColors')) : contour;
  return JSON.stringify({ geometry, settings: { ...settings, contour: contourGeometry } });
}

export function refreshBoundaryPatterns(editor) {
  if (_boundaryRefillInProgress) return;
  if (!editor) return;
  const pattern = getLayerPattern(editor);
  if (!pattern || !pattern.extent || pattern.extent.mode !== 'boundary') return;
  if (!pattern.boundary || !pattern.boundary.shapeId) return;
  // Audit (batch 2): no boundary left to fill against (the Contour layer / the picked shape deleted -- the H20
  // "rails and ties without a contour" flow) -> keep the pieces; refilling an EMPTY boundary wiped every rail/tie
  if (!_findBoundaryElements(editor, pattern.boundary.shapeId).length) return;
  // F17 (P2): nothing the fill depends on changed since the last fill -> keep the pieces as drawn
  if (pattern.fillInputs === boundaryFillInputs(editor, pattern)) return;
  _boundaryRefillInProgress = true;
  const stackTop = Array.isArray(editor._undoStack) ? editor._undoStack[editor._undoStack.length - 1] : null;
  generatePattern(editor, pattern, { amendUndo: editor._restoring ? { restored: stackTop } : (editor._lastPushedState || false) })
    .catch((err) => console.warn('[editor-lattice-pattern] boundary refill failed:', err))
    .finally(() => { _boundaryRefillInProgress = false; });
}

/** T81 item 8 (Fred: "only use the colors set for rail node and tie"): the colour pool the randomize-segment-
 *  colours button and the scissors' recolour-on-cut both draw from -- the pattern's CURRENT Rails/Ties/Nodes
 *  colours (defaults filled in, same merge generatePattern applies), deduped, in that order. */
export function latticeColorPool(pattern) {
  const colors = { ...PATTERN_DEFAULTS.colors, ...((pattern && pattern.colors) || {}) };
  return [...new Set([colors.rails, colors.ties, colors.nodes].filter(Boolean))];
}

/** PATTERN.colors' kind names ('rails'/'ties'/'nodes') to LATTICE_ATTR's
 *  own singular values ('rail'/'tie'/'node') — the one place the two
 *  naming conventions meet, so a caller of recolorOwnedKind (below) uses
 *  the same kind names the rest of the Colors panel does. */
const COLOR_KIND_TO_LATTICE_ATTR = { rails: 'rail', ties: 'tie', nodes: 'node' };

/** T76 (SE17): `kind` ('rails'/'ties'/'nodes'/'contour') to the ACTUAL
 *  layer id its own pieces live on — `pattern.layers[kind]` when the
 *  pattern has already been split across kind-layers (`_ensureKindLayers`
 *  has run at least once), else `fallbackLayerId` (a pre-SE17 pattern with
 *  no `.layers` map yet — every kind still resolves to that one shared
 *  layer, unchanged from before this turn). */
function _kindLayerId(pattern, fallbackLayerId, kind) {
  return (pattern && pattern.layers && pattern.layers[kind]) || fallbackLayerId;
}

/** SE7i: every OWNED element (has OWNERSHIP_ATTR) sitting on `layerId` —
 *  the shared filter `recolorOwnedKind`/`rewidthOwnedKind`
 *  all apply, now that ownership is layer-scoped rather than id-matched
 *  (a layer only ever holds one pattern's generated content at a time). */
export function _ownedOnLayer(editor, layerId, latticeKind) {
  if (!editor || !editor._sketchLayer || !layerId) return [];
  return editor._sketchLayer.children().toArray().filter(
    (ch) => ch && ch.node
      && ch.node.getAttribute('data-layer') === layerId
      && ch.node.hasAttribute(OWNERSHIP_ATTR)
      && (!latticeKind || ch.node.getAttribute(LATTICE_ATTR) === latticeKind)
  );
}

/**
 * T74 AMEND 5 (Fred, live: a hand-drawn layer got sent to Fusion as a
 * LATTICE constrained sketch instead of its own artwork): every element on
 * `layerId` that's genuinely part of `pattern`'s own generated content —
 * `_ownedOnLayer`'s own rails/ties/nodes PLUS a generated silhouette's own
 * contour segments, which never carry OWNERSHIP_ATTR at all
 * (`regenerateSilhouette`'s own separate `data-boundary-ref` link,
 * properties-shape-lattice.js) but are just as much "this pattern's own
 * drawn content" for export purposes. The single, declared answer to
 * "does this layer actually have real lattice content right now" — used
 * BOTH to decide whether a layer earns a sketchManifest at all (a stale
 * `.pattern` object with nothing actually drawn from it must not), and to
 * know exactly which elements a MIXED layer's own plain-SVG export must
 * exclude (already fully represented by the manifest, so re-importing
 * them as flat SVG curves too would duplicate the geometry).
 */
export function latticeOwnedElementsOnLayer(editor, layerId, pattern) {
  const owned = _ownedOnLayer(editor, layerId);
  const shapeId = pattern && hasGeneratedSilhouette(pattern) && pattern.boundary && pattern.boundary.shapeId;
  if (!shapeId) return owned;
  const contour = _findBoundaryElements(editor, shapeId).filter((ch) => ch.node.getAttribute('data-layer') === layerId);
  return [...owned, ...contour];
}

/**
 * SE7g AMEND (SE7i: layer-scoped, not id-matched): recolor every element
 * the given LAYER owns of ONE kind, IN PLACE — no reseed, no
 * regeneration, just a stroke/fill rewrite (SE9's rule: stroke === fill
 * for a node's fill-only shape, stroke-only for rail/tie lines). A
 * detached (hand-edited) piece — which lost OWNERSHIP_ATTR the moment it
 * was touched — is automatically excluded and keeps its own color,
 * exactly the "detached pieces keep their own color" rule, for free from
 * the ownership mechanism that already existed for a different reason.
 * One undo step, skipped entirely (no pushState) when there was nothing
 * owned of that kind to recolor.
 *
 * @returns {number} how many elements were recolored (0 = nothing owned
 *   of this kind yet, e.g. the color was changed before the first
 *   Generate — the caller still keeps the new color in PATTERN.colors
 *   for the NEXT Generate to use).
 *
 * T72 (AMEND 2): `kind === 'contour'` is a genuinely different shape, not
 * a 4th `COLOR_KIND_TO_LATTICE_ATTR` entry — the contour is N linked
 * per-segment elements, found by `PATTERN.boundary.shapeId` (the exact
 * lookup `regenerateSilhouette` itself uses), never a `data-lattice`/
 * OWNERSHIP_ATTR-marked piece the rails/ties/nodes filter can see.
 *
 * T73 (SE14b): this is the CONTOUR'S OWN DEFAULT colour swatch — it
 * recolors every segment that does NOT carry its own explicit per-segment
 * override (`PATTERN.contour.segmentColors[i]`, keyed by PRIMITIVE index —
 * NOT `shape.segments[i]`'s topology index, see that field's own doc
 * comment in PATTERN_DEFAULTS — set via the normal select tool + toolbar
 * color picker, see `editor.setColor`'s own new contour-aware branch),
 * exactly like a rail/tie's own DEFAULT color never overwrites a
 * hand-detached piece's own color above. A segment WITH an override is
 * still counted as "owned" (still real, still Generate-managed) for the
 * @returns below, just left alone here.
 */
export function recolorOwnedKind(editor, layerId, kind, color) {
  // T76 (SE17): `layerId` is whichever of the pattern's own FOUR kind-
  // layers happens to be active — read the pattern from wherever it
  // ACTUALLY lives (`resolvePatternLayer`), then resolve THIS kind's own
  // layer id from `pattern.layers[kind]` (falling back to `layerId` itself
  // for a pre-SE17 pattern with no `.layers` map yet — every kind still
  // resolves to that one shared layer, unchanged from before this turn).
  const patternLayer = resolvePatternLayer(editor, layerId);
  const pattern = patternLayer && patternLayer.pattern;
  const targetLayerId = _kindLayerId(pattern, layerId, kind);
  if (kind === 'contour') {
    const shapeId = pattern?.boundary?.shapeId;
    const segmentColors = pattern?.contour?.segmentColors;
    const segEls = shapeId ? _findBoundaryElements(editor, shapeId) : [];
    if (!segEls.length) return 0;
    for (let i = 0; i < segEls.length; i++) {
      const override = Array.isArray(segmentColors) ? segmentColors[i] : null;
      if (!override) segEls[i].stroke({ color });
    }
    if (typeof editor.pushState === 'function') editor.pushState();
    if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
    return segEls.length;
  }
  const latticeKind = COLOR_KIND_TO_LATTICE_ATTR[kind];
  if (!latticeKind) return 0;
  const owned = _ownedOnLayer(editor, targetLayerId, latticeKind);
  let changed = 0;
  for (const ch of owned) {
    // UI5 items 1-4: a piece with its own colour override keeps it — the
    // SAME "detached pieces keep their own colour" exemption OWNERSHIP_ATTR
    // already gives a hand-moved piece, via an explicit attribute instead
    // (an overridden piece stays fully owned — Regenerate still destroys
    // and rebuilds it, clearing the override "for free" per item 3).
    if (ch.node.hasAttribute(OVERRIDE_COLOR_ATTR)) continue;
    if (latticeKind === 'node') {
      ch.fill(color);
    } else {
      ch.stroke({ color });
    }
    changed++;
  }
  if (changed > 0) {
    if (typeof editor.pushState === 'function') editor.pushState();
    if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  }
  return changed;
}

/**
 * SE7i (Section 2, "Widths"): the size-editing mirror of recolorOwnedKind
 * above — re-widths every element the given LAYER owns of ONE kind, IN
 * PLACE, no reseed. Rails/ties: `stroke-width` (inches, same unit
 * PATTERN.widths.rails/ties already stores). Nodes: `r` (the circle's own
 * RADIUS attribute) — NODE-D: `value` here is PATTERN.widths.nodeDiameter
 * (the panel's own stepper writes it as a diameter directly), so this is
 * the ONE place that divides by 2 for the live re-width, mirroring
 * emitNode's OWN construction call (editor-lattice.js, `r*2` since
 * svg.js's `circle()` takes a diameter) — the SAME diameter-in/radius-
 * out conversion, just at the two different points each one needs it.
 *
 * @returns {number} how many elements were re-widthed.
 *
 * H3 (NO-PIECE-WIDTH): no override-skip any more (rails/ties/nodes have no
 * per-piece width) — every owned element of `kind` is re-widthed
 * unconditionally, including one that still carries a stale, now-ignored
 * `data-override-width` from before this turn.
 */
export function rewidthOwnedKind(editor, layerId, kind, value) {
  const latticeKind = COLOR_KIND_TO_LATTICE_ATTR[kind];
  if (!latticeKind) return 0;
  // T76 (SE17): see recolorOwnedKind's own identical comment above.
  const patternLayer = resolvePatternLayer(editor, layerId);
  const targetLayerId = _kindLayerId(patternLayer && patternLayer.pattern, layerId, kind);
  const owned = _ownedOnLayer(editor, targetLayerId, latticeKind);
  let changed = 0;
  for (const ch of owned) {
    if (latticeKind === 'node') {
      ch.attr('r', value / 2);
    } else {
      ch.attr('stroke-width', value);
    }
    changed++;
  }
  if (changed > 0) {
    if (typeof editor.pushState === 'function') editor.pushState();
    if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  }
  return changed;
}

/**
 * T58 ADD-ON (Fred: "I normally want ties and rails to be the same
 * width" — `widths.linkRailsTies`): the multi-kind sibling of
 * `rewidthOwnedKind` above — applies several kinds' width changes in ONE
 * pass, then pushes ONE undo step total, not one per kind. Calling
 * `rewidthOwnedKind` twice (once for 'rails', once for 'ties') would
 * satisfy "re-width both" but NOT "one undo step" — its own single
 * `pushState()` fires per call, so two calls would be two undo steps. A
 * genuinely reusable batch shape (declared once, not a one-off loop
 * inlined at the single caller this ships with), matching
 * `generatePattern`'s own "every internal step is undo-silent by
 * construction; pushState() fires exactly once" convention.
 *
 * @param {Array<[kind:string, value:number]>} kindValuePairs
 * @returns {number} total elements re-widthed, across all kinds.
 */
export function rewidthOwnedKinds(editor, layerId, kindValuePairs) {
  // T76 (SE17): resolved ONCE, outside the per-kind loop -- every kind in
  // `kindValuePairs` shares the SAME pattern, so its own `.layers` map
  // never changes mid-loop.
  const patternLayer = resolvePatternLayer(editor, layerId);
  const pattern = patternLayer && patternLayer.pattern;
  let total = 0;
  for (const [kind, value] of kindValuePairs) {
    const latticeKind = COLOR_KIND_TO_LATTICE_ATTR[kind];
    if (!latticeKind) continue;
    const owned = _ownedOnLayer(editor, _kindLayerId(pattern, layerId, kind), latticeKind);
    for (const ch of owned) {
      // H3 (NO-PIECE-WIDTH): no override-skip any more, see
      // rewidthOwnedKind's own identical note above.
      if (latticeKind === 'node') ch.attr('r', value);
      else ch.attr('stroke-width', value);
      total++;
    }
  }
  if (total > 0) {
    if (typeof editor.pushState === 'function') editor.pushState();
    if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  }
  return total;
}

/**
 * Pull from Fusion, step (b) (seat D 2026-10-16; advisor 45, Fred): the multi-LAYER sibling of
 * `rewidthOwnedKinds` above -- that one only batches several KINDS within ONE layer; Apply from the Pull
 * change-list dialog can touch several LAYERS' widths in one user action and still needs exactly one editor
 * undo step, same "every internal mutation is undo-silent; pushState() fires exactly once, at the end" shape.
 * NODE-D (rewidthOwnedKind's own convention, not rewidthOwnedKinds' -- that one's own 'node' branch is never
 * actually exercised with a 'nodes' kind by any existing caller, and is missing the /2): `value` here is always
 * PATTERN.widths.nodeDiameter, a DIAMETER -- divided by 2 for the circle's own `r` attribute.
 * @param {Array<[layerId:string, kind:string, value:number]>} layerKindValueTriples
 * @returns {number} total elements re-widthed, across every layer and kind.
 */
export function rewidthOwnedKindsAcrossLayers(editor, layerKindValueTriples) {
  let total = 0;
  for (const [layerId, kind, value] of layerKindValueTriples) {
    const latticeKind = COLOR_KIND_TO_LATTICE_ATTR[kind];
    if (!latticeKind) continue;
    const patternLayer = resolvePatternLayer(editor, layerId);
    const owned = _ownedOnLayer(editor, _kindLayerId(patternLayer && patternLayer.pattern, layerId, kind), latticeKind);
    for (const ch of owned) {
      if (latticeKind === 'node') ch.attr('r', value / 2);
      else ch.attr('stroke-width', value);
      total++;
    }
  }
  if (total > 0) {
    if (typeof editor.pushState === 'function') editor.pushState();
    if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  }
  return total;
}

/**
 * "Detach all" (panel action): strips OWNERSHIP_ATTR from every element
 * the given LAYER currently owns, WITHOUT moving or deleting anything —
 * the bulk, gesture-free counterpart to the per-drag detach a user might
 * otherwise want, for someone who wants to keep the generated content as
 * a starting point and stop Regenerate from ever touching it again,
 * without individually nudging every element. One undo step, same shape
 * as generatePattern's own single pushState()/_notifyChange('commit') at
 * the end of a batch of otherwise-silent mutations.
 *
 * @returns {number} how many elements were detached (0 if none were
 *   owned — callers can use this to skip the undo push entirely when
 *   there was nothing to do).
 */
/**
 * Fred ("Unprotect all"): every generated rail of the pattern on `layerId` goes back to plain -- each chain of cut
 * pieces joined back into one line, colour overrides and stripe runs removed -- so the next Generate redraws it like
 * any other rail. Returns how many rails changed. No commit (the caller commits once, with the contour's own reset).
 */
export function unprotectRails(editor, layerId) {
  const patternLayer = resolvePatternLayer(editor, layerId);
  const pattern = patternLayer && patternLayer.pattern;
  if (!pattern) return 0;
  const railLayerId = _kindLayerId(pattern, patternLayer.id, 'rails');
  const colors = { ...PATTERN_DEFAULTS.colors, ...(pattern.colors || {}) };
  const pieces = _ownedOnLayer(editor, railLayerId, 'rail').filter((ch) => ch.type === 'line').map((ch) => {
    const n = (k) => parseFloat(ch.node.getAttribute(k));
    return { el: ch, kind: 'rail', a: worldPoint(ch, { x: n('x1'), y: n('y1') }), b: worldPoint(ch, { x: n('x2'), y: n('y2') }) };
  });
  let count = 0;
  for (const chain of latticeChains(pieces)) {
    const segs = chain.segments;
    const styled = segs.length > 1 || segs.some((s) => s.el.node.hasAttribute(OVERRIDE_COLOR_ATTR) || s.el.node.hasAttribute(STRIPE_ATTR));
    if (!styled) continue;
    count++;
    const first = segs[0].el;
    if (segs.length > 1 && chain.axis) {
      const ax = chain.axis;
      const lo = segs.reduce((m, s) => (Math.min(s.a[ax], s.b[ax]) < m[ax] ? (s.a[ax] < s.b[ax] ? s.a : s.b) : m), segs[0].a[ax] < segs[0].b[ax] ? segs[0].a : segs[0].b);
      const hi = segs.reduce((m, s) => (Math.max(s.a[ax], s.b[ax]) > m[ax] ? (s.a[ax] > s.b[ax] ? s.a : s.b) : m), segs[0].a[ax] > segs[0].b[ax] ? segs[0].a : segs[0].b);
      first.attr({ x1: lo.x, y1: lo.y, x2: hi.x, y2: hi.y, transform: null });
      for (const s of segs.slice(1)) s.el.remove();
    }
    first.node.removeAttribute(OVERRIDE_COLOR_ATTR);
    first.node.removeAttribute(STRIPE_ATTR);
    first.stroke({ color: colors.rails });
  }
  delete pattern.protectedRails;
  return count;
}

/**
 * T76 (SE17): the ACTUAL layer holding `.pattern` for a given layer id —
 * either that layer itself (the PRIMARY kind-layer, currently always
 * whichever layer holds `rails`, since every lattice has rails/ties/nodes
 * but a Box Lattice pattern has no contour at all) or, for any of its
 * SIBLING kind-layers (`layer.patternOwner` pointing back at the primary),
 * the primary layer itself. An ordinary, non-lattice layer has neither
 * field and resolves to null, same as `getLayerPattern`'s own pre-SE17
 * contract for a layer with no pattern at all.
 *
 * Kept as its own small function (not inlined into `getLayerPattern`)
 * because `recolorOwnedKind`/`rewidthOwnedKind` etc. all
 * need the SAME resolution starting from an arbitrary layer id, not just
 * the active one — one function neither can drift from the other's own
 * copy of this same lookup.
 */
export function resolvePatternLayer(editor, layerId) {
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  // H2 (live CDP, not the mock-based unit suite): svg.js's own `.attr()`
  // auto-coerces a numeric-looking attribute value to a real JS number —
  // a caller reading `el.attr('data-layer')` DIRECTLY (as
  // `_storeContourSegmentColor` below already did, pre-H2) can hand this a
  // NUMBER while every layer's own `.id` is a STRING (`layers.js`'s
  // `getElementLayer` already stringifies for exactly this reason, but not
  // every caller goes through it) — a bare `===` then silently finds
  // nothing. String() on both sides makes the lookup ID-type-agnostic,
  // same fix shape as `getElementLayer` itself already applies at ITS one
  // call site. This was a REAL, live-only bug (segment colours never
  // actually persisted, though every mock-based test passed, because the
  // mock's own `attr()` never coerces): caught building this turn's own
  // live verification, not a hypothetical.
  // the lookup itself (the layer's own `.pattern`, its runtime `patternOwner`, else T80 item 4's saved `pattern.layers`
  // map) lives in layers.js latticeOwnerLayer -- the one rule, also read by the main panel's layer stack
  return latticeOwnerLayer(layers, layerId);
}

/** H2 (SEG-COLOR-PANEL): true when `el` is a contour segment carrying an
 *  EXPLICIT stored colour (`PATTERN.contour.segmentColors[i]`, T73/SE14b's
 *  own field, set by `editor.js`'s `_storeContourSegmentColor` — the same
 *  helper the toolbar COLOR control drives via `setColor`), as opposed to
 *  inheriting the pattern's plain `colors.contour`. Lets the "Selected
 *  piece" panel show/hide its Reset button the same way
 *  `hasColorOverride` does for rails/ties/nodes, without reaching into
 *  that DIFFERENT (and differently-persisted) schema for a segment. */
export function hasContourSegmentColor(editor, el) {
  if (!el || !el.node || !el.node.hasAttribute(CONTOUR_SEG_INDEX_ATTR)) return false;
  const segIndex = Number(el.node.getAttribute(CONTOUR_SEG_INDEX_ATTR));
  const layer = resolvePatternLayer(editor, el.attr('data-layer'));
  const colors = layer && layer.pattern && layer.pattern.contour && layer.pattern.contour.segmentColors;
  return !!(colors && colors[segIndex]);
}

/** H2: clears a contour segment's own stored colour (deletes the
 *  `segmentColors[i]` entry, not merely overwrite it with `defaultColor` —
 *  a pinned copy of today's default would stop tracking a LATER change to
 *  the pattern's own Contour colour, unlike a genuinely cleared segment)
 *  and repaints `el` with `defaultColor`, the same plain colour
 *  `regenerateSilhouette` already gives every non-overridden segment. */
export function clearContourSegmentColor(editor, el, defaultColor) {
  if (!el || !el.node || !el.node.hasAttribute(CONTOUR_SEG_INDEX_ATTR)) return;
  const segIndex = Number(el.node.getAttribute(CONTOUR_SEG_INDEX_ATTR));
  const layer = resolvePatternLayer(editor, el.attr('data-layer'));
  if (layer && layer.pattern && layer.pattern.contour && Array.isArray(layer.pattern.contour.segmentColors)) {
    delete layer.pattern.contour.segmentColors[segIndex];
  }
  el.stroke({ color: defaultColor });
}

/**
 * T76 (SE17): ensure `pattern` has a real layer for every kind in `kinds`
 * (a subset of LATTICE_FUSION_BUILD_ORDER — `generatePattern` asks for
 * `['rails','ties','nodes']`, `regenerateSilhouette` for `['contour']`),
 * creating whichever ones don't exist yet, and return `pattern.layers`
 * (`{kind: layerId}`) — the SAME map every "act on everything" helper
 * above (`_kindLayerId`) reads to find a specific kind's own layer.
 *
 * `rails` is ALWAYS ensured first, regardless of what `kinds` actually
 * asked for — every OTHER kind-layer's own `patternOwner` points back at
 * it (the pattern ITSELF only ever lives on the rails layer's `.pattern`;
 * see `resolvePatternLayer`'s own doc comment for why), so it must exist
 * before anything else can reference it. This matters because
 * `regenerateSilhouette` (drawing the contour) can run BEFORE
 * `generatePattern` ever has (Shape Lattice's own Generate handler calls
 * regenerateSilhouette first) — without this, a from-scratch Shape
 * Lattice pattern's very first Contour layer would be created with no
 * valid rails layer yet to point back to.
 *
 * On the VERY FIRST split for this pattern (no `rails` id recorded yet),
 * the pattern moves from `currentLayerId` (wherever `currentPattern`'s
 * lazy-create put it) onto a NEW Rails layer -- all four kind layers are
 * new (Fred: "shouldn't it make 4 new layers?"); the old takeover renamed
 * the user's layer and mixed its drawings into Rails. The origin layer is
 * dropped only if it is left completely empty; Rails becomes active.
 */
export function _ensureKindLayers(editor, pattern, currentLayerId, kinds) {
  pattern.layers = pattern.layers || {};
  const ids = pattern.layers;
  const layerExists = (id) => id && editor._layers.some((l) => l.id === id);
  if (!layerExists(ids.rails)) {
    // Fred ("shouldn't it make 4 new layers?"): the first split used to TAKE OVER the current layer as
    // Rails (renamed, its drawings sharing the rails' layer and tooling). Now every kind layer is NEW, with
    // its own declared defaults; the layer the pattern was started on keeps its name, drawings and
    // settings, and gives the pattern to the new Rails layer. If it is left completely empty (nothing drawn
    // on it, no other pattern role), it is dropped -- no orphan "Layer 1" -- and the new Rails layer becomes
    // active either way, since the lattice panels find their pattern through the ACTIVE layer.
    const rails = addLayer(editor, { ...LATTICE_KIND_LAYER_DEFAULTS.rails, skipUndo: true });
    ids.rails = rails.id;
    const currentLayer = editor._layers.find((l) => l.id === currentLayerId);
    if (currentLayer && currentLayer.pattern === pattern) delete currentLayer.pattern;
    const hasGeometry = !!editor._sketchLayer && editor._sketchLayer.children().toArray()
      .some((c) => getElementLayer(c) === String(currentLayerId));
    if (currentLayer && !hasGeometry && !currentLayer.pattern && !currentLayer.patternOwner) {
      editor._layers = editor._layers.filter((l) => l !== currentLayer);
    }
    setActiveLayer(editor, rails.id);
  }
  // Always keep the rails layer's own `.pattern` pointing at THIS pattern
  // object -- the one authoritative place it lives (every sibling kind-
  // layer only ever holds a `patternOwner` reference to it, never its own
  // copy — see `resolvePatternLayer`'s own doc comment). A no-op for the
  // normal panel flow (`currentPattern`'s own lazy-create already put it
  // there before Generate ever runs); makes this function — and therefore
  // generatePattern/regenerateSilhouette — self-contained and correct even
  // called directly, not only via the panel.
  const railsLayer = editor._layers.find((l) => l.id === ids.rails);
  if (railsLayer) railsLayer.pattern = pattern;
  for (const kind of kinds) {
    if (kind === 'rails') continue; // ensured, unconditionally, above
    if (layerExists(ids[kind])) continue;
    // H20 item 6 (Fred: "after a few layers they just come back"): a kind
    // the user DELETED (not one that's merely never existed yet) stays
    // deleted until Undo — `removeLayer` (layers.js) marks it here when the
    // delete happens. Without this, deleting e.g. the Ties layer and then
    // triggering ANY later refill (a visibility toggle, undo/redo, a
    // recolor, Contour's own boundary changing) silently recreated it from
    // the pattern's own on/off-less "just fill whatever's missing" logic.
    if (pattern.removedKinds && pattern.removedKinds[kind]) continue;
    const layer = addLayer(editor, { ...LATTICE_KIND_LAYER_DEFAULTS[kind], skipUndo: true });
    layer.patternOwner = ids.rails;
    ids[kind] = layer.id;
  }
  return ids;
}

/**
 * H20 item 6 (Fred: "I've been trying to delete layers and after a few
 * layers they just come back" — measured, live: deleting Ties then Nodes
 * left them gone; the NEXT commit-triggering action — e.g. toggling a
 * layer's visibility — resurrected both via `generatePattern`'s own
 * refill, because nothing had ever told the pattern those kinds were
 * gone). Registered below via `onLayerRemoved` (layers.js) — fired by
 * `removeLayer` BEFORE it splices the doomed layer out, so the pattern
 * that owns it (identified via `pattern.layers`, T80 item 4's own declared
 * identity — the map survives 3D/eye toggles, renames and reordering,
 * unlike the runtime-only `patternOwner`) can still be found here.
 *
 * Marks the kind `removedKinds[kind] = true` (read by `_ensureKindLayers`,
 * above, and checked directly by `regenerateSilhouette` for contour) and
 * drops `pattern.layers[kind]`. Once every non-rails kind is marked
 * removed, the lattice itself is gone — drops `.pattern` from the rails
 * layer entirely, turning it back into a plain layer, rather than leaving
 * an empty shell a stray refill could still "generate" content into.
 */
function _markLatticeKindRemoved(editor, removedId) {
  const key = String(removedId);
  for (const l of editor._layers) {
    if (!l.pattern || !l.pattern.layers) continue;
    const kind = Object.keys(l.pattern.layers).find((k) => String(l.pattern.layers[k]) === key);
    if (!kind) continue;
    // Audit (batch 3): removing a kind layer is a roster change, not a fill change -- if the fill was current,
    // it stays current (the layer delete now commits through the refill hook, which would otherwise regenerate
    // the remaining rails and wipe their hand edits)
    const wasCurrent = l.pattern.fillInputs != null && l.pattern.fillInputs === boundaryFillInputs(editor, l.pattern);
    l.pattern.removedKinds = l.pattern.removedKinds || {};
    l.pattern.removedKinds[kind] = true;
    delete l.pattern.layers[kind];
    if (wasCurrent) l.pattern.fillInputs = boundaryFillInputs(editor, l.pattern);
    if (['contour', 'ties', 'nodes'].every((k) => l.pattern.removedKinds[k])) {
      delete l.pattern;
    }
    return;
  }
}
onLayerRemoved(_markLatticeKindRemoved);

/** SE7i: the ACTIVE layer's own Pattern settings — the one per-layer
 *  source of truth (retires the old file-level editor._latticePattern,
 *  which put every layer's Generate behind one shared seed/orientation/
 *  ...  regardless of which layer was active). Returns null when the
 *  active layer doesn't exist yet, or hasn't been given settings (a fresh
 *  layer starts with no `.pattern` at all — PATTERN_DEFAULTS fills the
 *  gap at every read site, same "missing = defaults" convention this file
 *  already uses for a legacy saved PATTERN missing a newer field).
 *
 *  T76 (SE17): resolved via `resolvePatternLayer` — the active layer may
 *  now be any one of a pattern's own FOUR kind-layers (Contour/Rails/
 *  Ties/Nodes), not just the one actually holding `.pattern`. */
export function getLayerPattern(editor) {
  const layer = resolvePatternLayer(editor, getActiveLayer(editor));
  return (layer && layer.pattern) || null;
}
