/**
 * properties-shape-lattice.js — THE LATTICE PANEL (Fred 2026-12-25: one Lattice feature, its regions Rails / Ties / Nodes /
 * Contour; the box Lattice panel and properties-lattice.js merged in here -- see initShapeLatticeProperties and
 * LATTICE_BOUNDARY_KINDS below). Before that, T58 (SE14 Slice 3): wires the Shape
 * Lattice tool's own panel (bspline_gen_palette.html's
 * #editorShapeLatticePanel, shown only while the shapeLattice tool is
 * active — editor-ui.js's TOOLBAR_GROUPS) to the ACTIVE layer's own
 * `.pattern` — the SAME per-layer object properties-lattice.js's own
 * box-Lattice panel reads/writes (SE7i), just a SECOND tool operating on
 * it: "two tools sharing one engine" (SE14-SHAPE-LATTICE-DESIGN.md §1).
 * Same per-panel-module shape as properties-lattice.js itself.
 *
 * Two responsibilities, kept in one file because they share `p`/`p.shape`
 * so tightly: (1) the Shape/Segments sections drive
 * `editor-shape-lattice-generator.js`'s pure `generateSilhouette`, then
 * emit/update the ONE linked silhouette `<path>` (§6: in-place `d` update
 * when this tool already owns the link, a fresh element + a fresh
 * `stampBoundaryRef` when it doesn't — e.g. the very first Generate);
 * (2) the Fill/Boundary/Ending/Contour sections are the SAME fields the
 * box Lattice panel used to carry for Boundary mode, now living here
 * instead (T58's own "the box # Lattice loses its Boundary row").
 */
import { el, on } from './dom.js';
import { initAnchorGrey } from './lattice-anchor-grey.js';
import {
    PATTERN_DEFAULTS, generatePattern, unprotectRails, nextSeed, recolorOwnedKind, rewidthOwnedKind, rewidthOwnedKinds,
    stampBoundaryRef, _findBoundaryElements, hasGeneratedSilhouette, CONTOUR_SEG_INDEX_ATTR, BOUNDARY_REF_ATTR,
    _ensureKindLayers, resolvePatternLayer, freshPattern, latticeColorPool, contourPiecesKey, labelTieSpanButtons } from './editor-lattice-pattern.js';
import { primitiveFromContourD, mergeContourPrimitives, splitContourPrimitive, CONTOUR_D_DIGITS } from './editor-contour-cut.js';
import { arcPointAtFraction } from './editor-primitives.js';
import { STRIPE_ATTR, STRIPE_SRC_ATTR } from './editor-stripe-tool.js';
import {
    SEGMENT_STYLE_CHOICES, AUTO_SEGMENT_STYLE, segmentStylePatch, segmentChoiceOf,
    PRESETS, generateSilhouette, generateContourSilhouette, primitiveToPathD, outlineDefects, feasibleParamRanges, SHAPE_PARAM_KEYS,
} from './editor-shape-lattice-generator.js';
import { setEditorStatusHint } from './editor-ui.js';
import { boardRegion, computeParamHandles, mirrorSegmentIndex, controlledSegments } from './editor-shape-lattice-interaction.js';
import { handleKindVisual, drawParamHandle, drawSegmentHighlight } from './editor-transform-handles.js';
import { sizedBoardRegion, CONTOUR_STROKE_STYLE } from './editor-lattice-boundary.js';
import { openColorMosaic, pickColorDiffering } from './editor-color.js';
import { getActiveLayer, ensureActiveLayer, setActiveLayer } from './layers.js';
import { contourSilhouette, contourFromFrameOf, hasFrame, CONTOUR_FROM_FRAME_DEFAULTS } from './contour-from-frame.js';
import { frameContext, onFrameProfileDrawn } from './editor-frame-profile.js';
import { viewScale } from './editor-view.js';
import { inputProfileFor } from './editor-input.js';
import { mountSelectedPiecePanel } from './lattice-piece-panel.js';
import { latticeScope, attachLatticeFormulaFields } from './lattice-formula-fields.js';
import { commitEdit } from './editor-commit.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';

// T59: the event this module dispatches after ANY programmatic change to
// `p.shape` from OUTSIDE the panel's own field handlers (a param-handle
// drag release, a canvas segment tap) — the panel's own
// `syncFieldsFromPattern` listens for it (alongside the pre-existing
// `editorLayersChanged`) so the Segments dropdown / Shape sliders never
// drift from a canvas-driven edit. Declared once so a future THIRD writer
// (there are only two today) has an obvious hook to reuse rather than
// inventing its own.
export const SHAPE_CHANGED_EVENT = 'editorShapeLatticeChanged';
function _dispatchShapeChanged(editor) {
    document.dispatchEvent(new CustomEvent(SHAPE_CHANGED_EVENT, { detail: { editor } }));
}

// Same declared-table idiom properties-lattice.js used to own for this —
// moved here with the Ending control itself (T58's own panel split).
// UI1: `label` is the segmented button's own text (short — 4 buttons
// need to fit this panel's ~236px width); `title` keeps the fuller
// wording the old <select>'s option text carried, same "title carries
// the hint text" convention latticeAddKindGroup's own comment already
// established for a width-constrained panel.
//
// T74 AMEND 4 (audit, logged in full in WORK-LOG-lane-b.md): all four
// options remain genuinely distinct -- none removed as dead/identical.
// Every one of them ONLY takes effect while the contour is OFF (or a
// legacy picked-boundary layer): T73 AMEND 3 forces 'on-boundary'
// unconditionally whenever the contour is shown, so this whole control
// is otherwise a no-op -- the tooltips below say so explicitly, so a
// user toggling this while the contour is on isn't left wondering why
// nothing changed.
const BOUNDARY_END_RULES = [
    { value: 'on-boundary', label: 'Boundary', title: 'Ends exactly at the boundary crossing (forced whenever the contour is shown)' },
    { value: 'inset', label: 'Inset', title: 'Default. Ends a half stroke-width short of the boundary -- only applies with the contour off' },
    { value: 'joint', label: 'Joint', title: 'Same crossing point as Boundary, plus a node dropped there -- only applies with the contour off' },
    { value: 'loose', label: 'Loose', title: 'Ends at the nearest full grid cell inside the boundary -- only applies with the contour off' },
];


// Which param sliders belong to which preset — the generator's own declared
// SHAPE_PARAM_KEYS (F12: incl. the waist radius, the top/bottom corners, the
// bottle's body shoulder), so this table can't drift from what it reads.
const PARAM_ROWS = {
  hourglass: SHAPE_PARAM_KEYS.hourglass,
  bottle: SHAPE_PARAM_KEYS.bottle,
};

/** SE7i's own per-layer pattern lookup, duplicated here (not imported)
 *  the same way `_fmix32` is duplicated per-file elsewhere in this
 *  codebase — a small, private, state-free helper, not worth a shared
 *  import for two callers.
 *
 *  T59: EXPORTED now (dropping the underscore, matching `stampBoundaryRef`
 *  's own no-underscore-but-exported convention for a genuine public API,
 *  not the underscore-kept-on-export style `_findBoundaryElements` uses for
 *  an internal helper one other module happens to need) — the canvas
 *  interaction code (editor-interaction.js) needs the SAME lookup a
 *  handle-drag or a segment tap reads/writes `p`/`p.shape` through. */
function _activeLayerObj(editor) {
    const layers = Array.isArray(editor._layers) ? editor._layers : [];
    return layers.find((l) => l.id === getActiveLayer(editor)) || null;
}
export function currentPattern(editor) {
    const layer = _activeLayerObj(editor);
    if (!layer) return freshPattern(editor);
    // T76 (SE17): see properties-lattice.js's own `_currentPattern` --
    // the identical fix, needed here for the same reason (the active
    // layer may be any of the pattern's own FOUR kind-layers now, not
    // just the one holding `.pattern`).
    const patternLayer = resolvePatternLayer(editor, layer.id);
    if (patternLayer) return _offsetFromFrameByDefault(editor, patternLayer.pattern);
    // R7 carry-over 2: see freshPattern's own doc comment (editor-lattice-
    // pattern.js) -- a brand-new pattern's grid step comes from the live
    // editor grid, not PATTERN_DEFAULTS.spacing.
    layer.pattern = freshPattern(editor);
    return _offsetFromFrameByDefault(editor, layer.pattern);
}

/** The pattern the panel SHOWS (syncFieldsFromPattern / the Generate label): the active lattice's own, or -- the active
 *  layer is no lattice (a Vector layer, a new empty layer) -- a fresh one, shown and NOT stored. currentPattern stores
 *  the fresh one on the layer, which only an edit (a field, Generate) should do, never a refresh: the refresh runs on
 *  every editorLayersChanged, so adding a Vector feature gave its layer a whole lattice pattern (Fred's phone log
 *  2026-12-28: "Vector 1" carrying rails / ties / nodes and a jobKey minted at the add). */
export function shownPattern(editor) {
    const layer = _activeLayerObj(editor);
    const patternLayer = layer ? resolvePatternLayer(editor, layer.id) : null;
    return _offsetFromFrameByDefault(editor, patternLayer ? patternLayer.pattern : freshPattern(editor));
}

/** Fred ("Yes offset from frame"): a pattern with no contour drawn yet starts with its contour offset from the frame
 *  when a frame is chosen -- he ticked it every time. A drawn Shape Lattice keeps whatever it has, and so does a
 *  choice made in the panel (`fromFrame.userSet`, e.g. unticked before the first Generate); no frame: the preset. */
function _offsetFromFrameByDefault(editor, p) {
    if (!p || hasGeneratedSilhouette(p)) return p;
    const ff = p.contour && p.contour.fromFrame;
    if (ff && (ff.on || ff.userSet)) return p;
    if (!hasFrame(frameContext(editor))) return p;
    p.contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}),
        fromFrame: { ...CONTOUR_FROM_FRAME_DEFAULTS, ...(ff || {}), on: true, distanceRef: 'outer' } };
    return p;
}
/** Lazily materializes `p.shape` the same way `currentPattern` itself
 *  lazily materializes `layer.pattern` — a layer that's never touched the
 *  Shape Lattice tool has no `.shape` key at all until this is called. */
export function currentShape(p) {
    if (!p.shape) p.shape = JSON.parse(JSON.stringify(PATTERN_DEFAULTS.shape));
    return p.shape;
}

/** T71/T75 (LAT-SIZE): the region a GENERATED shape's own silhouette
 *  actually builds from — the board region, sized to `pattern.size` and
 *  centred (editor-lattice-boundary.js's own `sizedBoardRegion`, the SAME
 *  helper `buildSketchManifest` uses on the manifest side; a missing/
 *  null-fielded `pattern.size` falls back to the original board-minus-
 *  margin default) — every caller below that builds OR re-derives a
 *  generated silhouette must use this, never the raw `boardRegion`, so the
 *  drawn contour, its param handles, and the manifest's own contour
 *  entities always agree on where the shape actually sits. `pattern` is
 *  optional (an omitted/patternless call keeps the old default region)
 *  only so a caller with no pattern in hand yet doesn't need to fabricate
 *  one; every REAL caller below passes its own. Exported (same
 *  underscore-kept-while-exported convention `_findBoundaryElements`
 *  already uses in this file) — editor-interaction.js's own segment-tap
 *  hit-test needs this SAME region too, not a second copy of the formula. */
export function _shapeContourRegion(editor, pattern) {
  return sizedBoardRegion(boardRegion(editor), pattern && pattern.size);
}

/** The segments array a JUST-generated silhouette would use RIGHT NOW —
 *  `shape.segments` once the tool has generated at least once (an
 *  explicit override, `generateSilhouette`'s own contract), else a pure,
 *  side-effect-free peek at the preset's own fresh defaults (same region
 *  Generate itself would use, so a segment's `bulge` the user edits
 *  BEFORE ever pressing Generate still matches the real board's own
 *  aspect ratio, not a throwaway placeholder). Lets the Segments list +
 *  per-segment style controls work immediately on a fresh layer, matching
 *  how the Fill section's own fields already read optimistically off
 *  PATTERN_DEFAULTS before a first Generate. */
function _effectiveSegments(editor, shape, pattern) {
  if (Array.isArray(shape.segments)) return shape.segments;
  return generateSilhouette(_shapeContourRegion(editor, pattern), shape).segments;
}

/**
 * SE14 §6 / T73 (SE14b): regenerate the silhouette from the CURRENT
 * `p.shape` and emit/update its linked contour — now N per-segment
 * elements (one `<path>` per primitive: a straight `L` command for a
 * line, an `A` command for an arc, round caps, never one combined closed
 * path), from the SAME `primitives` list the manifest producer
 * (`manifestFromShape`) reads — one declaration, two consumers, never a
 * second geometry derivation. In-place `d` update on each element when
 * the segment COUNT hasn't changed (preserves element identity — and so
 * preserves selection and any per-segment colour override); a count
 * change (a different preset, or a kink that splits one segment into two)
 * REBUILDS from scratch and resets every override (T73's own dispatch:
 * "a regenerate with the same segment count keeps per-segment colours; a
 * count change resets them" — index `i` no longer means the same physical
 * segment once the count differs, so an old override would silently
 * apply to the WRONG piece if kept).
 *
 * T49's own "re-picking stamps a NEW id, the old element's own tag is
 * left in place, inert" convention still holds (covers BOTH "first
 * generate ever" and "was linked to a hand-PICKED shape, now
 * generating" — the picked element is never touched). Pure geometry + DOM
 * emit only — the Fill re-run is the caller's own job (see
 * `regenerateSilhouetteAndFill` below), matching `generatePattern`'s own
 * "read `PATTERN.boundary.shapeId` fresh" contract exactly.
 *
 * T59: lifted to MODULE SCOPE (was a closure inside
 * `initShapeLatticeProperties`) — a param-handle drag's own per-frame
 * LIVE update (editor-interaction.js) needs this exact SYNC, no-
 * generatePattern-call step, called on every pointermove; only `finish`
 * additionally calls the full `regenerateSilhouetteAndFill` below.
 * (T74 AMEND 4: this doc comment used to also mention a
 * `boundaryStatusEl.textContent` write here — a Pick-shape-era "Shape
 * linked" readout retired as dead: SE14d already removed the only way to
 * pick a NEW boundary shape, so it could only ever say one thing once
 * Generate had run.)
 *
 * @returns {Array} the N per-segment elements, in segment order (was a
 *   single element pre-T73 — every real caller discards the return value
 *   already; only tests read it, updated alongside this change).
 */
const _primLen = (prim) => (prim.type === 'L' ? Math.hypot(prim.p1.x - prim.p0.x, prim.p1.y - prim.p0.y) : Math.abs(prim.dTheta) * prim.rx);
const _primPointAt = (prim, f) => (prim.type === 'L'
    ? { x: prim.p0.x + (prim.p1.x - prim.p0.x) * f, y: prim.p0.y + (prim.p1.y - prim.p0.y) * f }
    : arcPointAtFraction(prim, f));

/** The drawn contour's pieces grouped by the segment they came from (consecutive pieces a cut produced merge back,
 *  mergeContourPrimitives): per group, each piece's share of the segment's length, its colour and stripe run id.
 *  Null unless there is exactly one group per NEW segment (the mapping regenerateSilhouette needs). */
function _captureContourPieces(existing, p, nSegments) {
    const colors = (p.contour && p.contour.segmentColors) || [];
    const groups = [];
    let cur = null;
    for (const el of existing) {
        if (el.node.getAttribute('transform')) return null;
        const prim = primitiveFromContourD(el.attr('d'));
        if (!prim) return null;
        const info = { len: _primLen(prim), color: colors[Number(el.attr(CONTOUR_SEG_INDEX_ATTR))] || null,
            stripe: el.node.getAttribute(STRIPE_ATTR) };
        const merged = cur ? mergeContourPrimitives(cur.prim, prim) : null;
        if (merged) { cur.prim = merged; cur.pieces.push(info); } else { cur = { prim, pieces: [info] }; groups.push(cur); }
    }
    return groups.length === nSegments && groups.some((g) => g.pieces.length > 1 || g.pieces[0].color) ? groups : null;
}

/** Re-cut each fresh segment element at its captured fractions (clones inserted after it), renumber the pieces,
 *  rebuild the piece-indexed segmentColors and the stripe tags (a stripe run's source is its NEW segment, so a
 *  re-stripe still restores it exactly). Returns every piece element in contour order. */
function _reapplyContourPieces(segEls, primitives, groups, p) {
    const out = [], colors = [];
    segEls.forEach((el, i) => {
        // split the segment AS WRITTEN (its own d, like a stripe/scissors cut does) so the outer ends stay exactly
        // the drawn segment's -- splitting the full-precision primitive moved them in the 4th decimal and the
        // contour then read as hand-edited (detach -> 'picked')
        const g = groups[i], prim = primitiveFromContourD(el.attr('d')) || primitives[i];
        const total = g.pieces.reduce((a, q) => a + q.len, 0) || 1;
        const parts = [];
        let rest = prim, acc = 0;
        for (let k = 0; k < g.pieces.length - 1; k++) {
            acc += g.pieces[k].len;
            const [a, b] = splitContourPrimitive(rest, _primPointAt(prim, acc / total)) || [];
            if (!a || !b) break;
            parts.push(a);
            rest = b;
        }
        parts.push(rest);
        const src = el.attr('d');
        let prev = null;
        parts.forEach((part, k) => {
            const e = k === 0 ? el : el.clone().insertAfter(prev);
            if (e.node.hasAttribute('id') && k > 0) e.node.removeAttribute('id');
            if (parts.length > 1) e.attr('d', primitiveToPathD(part, CONTOUR_D_DIGITS));
            const info = g.pieces[k] || {};
            if (info.stripe) e.attr(STRIPE_ATTR, info.stripe).attr(STRIPE_SRC_ATTR, src);
            else { e.node.removeAttribute(STRIPE_ATTR); e.node.removeAttribute(STRIPE_SRC_ATTR); }
            colors.push(info.color || null);
            out.push(e);
            prev = e;
        });
    });
    out.forEach((e, idx) => e.attr(CONTOUR_SEG_INDEX_ATTR, idx));
    p.contour.segmentColors = colors;
    return out;
}

/** Fred ("Unprotect all"): the contour back to plain -- every segment's cut / striped pieces joined back into one
 *  (the first piece of each segment kept, the rest removed; regenerateSilhouette then rewrites each segment's exact
 *  path, the same count as its primitives), per-segment colours cleared. Returns whether anything changed. No commit. */
export function unprotectContour(editor, p) {
    if (!hasGeneratedSilhouette(p) || !p.boundary || !p.boundary.shapeId) return false;
    const els = _findBoundaryElements(editor, p.boundary.shapeId);
    const coloured = Array.isArray(p.contour && p.contour.segmentColors) && p.contour.segmentColors.some(Boolean);
    const keep = [];
    let cur = null;
    for (const e of els) {
        const prim = e.node.getAttribute('transform') ? null : primitiveFromContourD(e.attr('d'));
        const merged = cur && prim ? mergeContourPrimitives(cur, prim) : null;
        if (merged) { cur = merged; e.remove(); } else { cur = prim; keep.push(e); }
    }
    if (keep.length === els.length && !coloured && !els.some((e) => e.node.hasAttribute(STRIPE_ATTR))) return false;
    keep.forEach((e, i) => {
        e.attr(CONTOUR_SEG_INDEX_ATTR, i);
        e.node.removeAttribute(STRIPE_ATTR);
        e.node.removeAttribute(STRIPE_SRC_ATTR);
    });
    p.contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}), segmentColors: [] };
    regenerateSilhouette(editor, p);
    return true;
}

export function regenerateSilhouette(editor, p) {
    const shape = currentShape(p);
    const region = _shapeContourRegion(editor, p);

    const widths = { ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) };
    p.contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}) };
    // T73: "stroke = the contour's width (auto = lattice stroke width,
    // T72 item 6)" — the contour's OWN drawn width defaults to widths.rails
    // (the SAME value rails/ties/the manifest's stroke_width already use),
    // replacing the old fixed SILHOUETTE_STROKE_WIDTH hairline. T74 AMEND 1:
    // `p.contour.width` (was `boundary.border.width`) is an explicit
    // override when set. See editor-sketch-manifest.js's own
    // shapeHalfInset, updated in lockstep so the lattice-fill's own default
    // inset amount still agrees between the app and the manifest.
    const contourWidth = p.contour.width != null ? p.contour.width : widths.rails;
    // T74 AMEND 2/3 (Fred, confirmed after back-and-forth): the region's
    // own w/h are the OUTSIDE (declared) size — generateContourSilhouette
    // (not bare generateSilhouette) insets the actual drawn geometry
    // inward by half the contour's own stroke width, so the drawn stroke's
    // OUTER edge lands exactly on the region, matching the manifest's own
    // parity (editor-sketch-manifest.js's manifestFromShape, called with
    // the SAME contourWidth as its own strokeWidth).
    // F21: the ONE contour source (contour-from-frame.js): the preset, or the frame's inner edge offset inward.
    const sil = contourSilhouette(p, region, contourWidth, frameContext(editor));
    const { primitives, segments, hasUserSegments } = sil;
    // H20 item 6 hint change (Fred: "this specific message is useless to
    // me"): the noFrame case is silent now -- drawing the Shape preset when
    // no frame is chosen is the obvious, expected behavior, not something
    // worth interrupting the user about. The "frame opening is too small"
    // case is a genuine, actionable surprise (the user DID choose a frame),
    // so it still gets a hint.
    if (sil.fromFrameError && sil.fromFrameError !== 'noFrame') {
        setEditorStatusHint('Offset from frame: the frame opening is too small for this distance, so the Shape preset is drawn.');
    }
    // SIL-RESOLVE (F5): the shared outline guard. The solver resolves every
    // slider combination to a clean outline; this is the safety net for
    // anything it can't foresee (e.g. per-segment style overrides). A looped /
    // non-tangent outline is NEVER drawn: the last valid one stays, and the
    // user is told why.
    // F21: a frame-offset contour was validated where it was made (its merged corners are sharp on purpose)
    const defects = sil.fromFrame ? [] : outlineDefects(primitives, { requireTangency: !hasUserSegments });
    editor._shapeOutlineDefects = defects; // transient (never saved with the pattern)
    if (defects.length) {
        setEditorStatusHint(
            `Shape Lattice: this outline would loop or kink (${defects[0].kind}), so the last valid outline is kept. `
            + 'Adjust the shape or reset the segment styles.');
        return shape.source === 'generated' && p.boundary && p.boundary.shapeId
            ? _findBoundaryElements(editor, p.boundary.shapeId) : [];
    }
    const contourColor = ({ ...PATTERN_DEFAULTS.colors, ...p.colors }).contour;
    const contourShow = p.contour.show !== false;

    const reuseExisting = shape.source === 'generated' && p.boundary && p.boundary.shapeId;
    const existing = reuseExisting ? _findBoundaryElements(editor, p.boundary.shapeId) : [];
    const countMatches = existing.length === primitives.length && primitives.length > 0;
    // Audit (batch 2): a cut / striped contour is still THE SAME contour (contourPiecesKey, the one identity the
    // fill refill, frame link and detach check use) -- keep its pieces and their per-piece colours and only
    // restyle them. The count test alone read every stripe as "segment count changed", so Show contour, the
    // width field and Randomize colours wiped every stripe and every segment colour.
    const keepPieces = !countMatches && existing.length > primitives.length && primitives.length > 0
        && existing.every((e) => !e.node.getAttribute('transform'))
        && contourPiecesKey(existing.map((e) => ({ d: e.attr('d') }))) === contourPiecesKey(primitives.map((prim) => ({ d: primitiveToPathD(prim) })));

    // T73: `p.contour.segmentColors[i]` is keyed by PRIMITIVE index (the
    // SAME index `primitives[i]` and the manifest's own `seg{i}` ids use) —
    // NOT `shape.segments[i]`'s topology index, which `_segmentToPrimitives`
    // can expand 1-to-2 for a 'kink' style-segment, so the two arrays can
    // have different lengths. A segment-count change means index i no
    // longer names the same drawn edge, so overrides are cleared rather
    // than silently misapplied to a different piece after the rebuild.
    // Fred ("on regenerate is it possible to keep stripe recolor, for contour for example"): a cut / striped /
    // recoloured contour whose SHAPE changed (a slider, a handle, Regenerate) is rebuilt -- but each segment's
    // pieces are carried over: the same cut FRACTIONS along the new segment, the same colours, the same stripe run.
    // Only when the segment count is unchanged (a preset swap has no segment-to-segment mapping -> clean slate).
    const carried = !countMatches && !keepPieces && existing.length > primitives.length
        ? _captureContourPieces(existing, p, primitives.length) : null;
    if (!countMatches && !keepPieces) {
        p.contour.segmentColors = [];
        for (const oldEl of existing) oldEl.remove();
    }
    // F21: the frame-offset contour never writes into the preset shape (toggling off restores the preset exactly)
    if (!sil.fromFrame) shape.segments = segments;

    // T76 (SE17): the contour draws onto its OWN kind-layer now, ensured
    // (created, or reused if it already exists) HERE -- 'rails' is always
    // ensured as a side effect too (see `_ensureKindLayers`'s own doc
    // comment), even when this runs BEFORE `generatePattern` ever has
    // (Shape Lattice's own Generate handler calls this function first).
    // `ensureActiveLayer` (not bare `getActiveLayer`) guarantees a valid
    // layer id even when NO layer exists yet at all.
    const layerId = _ensureKindLayers(editor, p, ensureActiveLayer(editor), ['contour']).contour;
    // H20 item 6 (Fred: "after a few layers they just come back"): the user
    // deleted the Contour layer -- _ensureKindLayers just declined to
    // recreate it (p.removedKinds.contour). Without this guard, the code
    // below would draw fresh `<path>` elements stamped `data-layer` with
    // this undefined id -- geometry belonging to no real layer, invisible
    // in the panel and impossible to select/delete again. Stays gone until
    // Undo, matching every other kind.
    if (!layerId) return existing;
    const segEls = keepPieces ? existing : primitives.map((prim, i) => {
        const d = primitiveToPathD(prim);
        if (countMatches) return existing[i].attr('d', d);
        return editor._sketchLayer
            .path(d)
            .fill('none')
            .stroke(CONTOUR_STROKE_STYLE)
            .attr('data-layer', layerId)
            .attr(CONTOUR_SEG_INDEX_ATTR, i);
    });
    if (!countMatches && !keepPieces) {
        const id = stampBoundaryRef(segEls[0]);
        for (let i = 1; i < segEls.length; i++) segEls[i].attr(BOUNDARY_REF_ATTR, id);
        p.boundary = { ...PATTERN_DEFAULTS.boundary, ...p.boundary, shapeId: id };
    }
    const pieceEls = carried ? _reapplyContourPieces(segEls, primitives, carried, p) : segEls;
    // Re-applied on EVERY regenerate (not just at mint time), so a colour/
    // width/show change already written to `p` takes effect immediately —
    // matching contourWidth's own "follows live" requirement.
    for (let i = 0; i < pieceEls.length; i++) {
        // segmentColors is PIECE-indexed (a cut/stripe splices it with the pieces), so a kept piece reads its own
        const pi = keepPieces || carried ? Number(pieceEls[i].attr(CONTOUR_SEG_INDEX_ATTR)) : i;
        const segColor = (p.contour.segmentColors && p.contour.segmentColors[pi]) || contourColor;
        pieceEls[i].stroke({ color: segColor, width: contourWidth });
        pieceEls[i].attr('display', contourShow ? null : 'none');
    }

    p.extent = { mode: 'boundary' };
    shape.source = 'generated';
    // T59: re-render the on-canvas param handles from the geometry this
    // call just wrote — ONE call site for both callers (a panel slider
    // change, a canvas handle drag's own per-frame update), rather than
    // each caller separately remembering to re-sync them. Guarded: a test
    // mock editor has no `_updateHandles` at all, matching every other
    // optional-editor-method call in this file (`pushState`,
    // `_notifyChange`).
    if (typeof editor._updateHandles === 'function') editor._updateHandles();
    return segEls;
}

/** The full "regenerate + refill" step (T59: lifted to module scope, was
 *  a closure) — calls `generatePattern` directly (not the indirect
 *  commit-hook `refreshBoundaryPatterns` already provides) so a slider
 *  release / drag release updates the canvas on the SAME tick, no
 *  microtask gap. Dispatches `SHAPE_CHANGED_EVENT` at the end so ANY
 *  mounted panel (or future listener) re-syncs, regardless of which
 *  caller (this panel's own fields, a param-handle drag, a segment tap)
 *  triggered it. */
/**
 * F21 (LINKED): every Shape Lattice pattern with `contour.fromFrame.on` follows the frame. Runs after each
 * frame redraw (editor-frame-profile.js onFrameProfileDrawn: a template / Shoulder / Hip / waist handle,
 * Trim offset or thickness change); a pattern whose drawn contour already matches is left alone (no refill,
 * no undo step), one that differs is regenerated and refilled (the refill follows the drawn contour, F17's
 * declared fill inputs). The active layer is kept: the refill would otherwise switch to that pattern's rails.
 */
let _frameLinkRunning = false;
export async function refreshFrameLinkedContours(editor) {
    if (_frameLinkRunning || !editor || !Array.isArray(editor._layers)) return;
    // Audit (batch 3): never mid-gesture or mid-undo. A frame HANDLE drag redraws the frame on every move: the
    // refit (a regenerate + refill + artwork undo step) waits for the release (frame-panel.js clears
    // _frameHandleDrag, then redraws). An artwork undo/redo restores the contour it stored and must not refit it
    // to the (separately-undone) frame -- that pushed a step and cleared redo.
    if (editor._frameHandleDrag || editor._restoring) return;
    const frame = frameContext(editor);
    const linked = editor._layers.map((l) => l && l.pattern)
        .filter((p) => p && hasGeneratedSilhouette(p) && contourFromFrameOf(p).on && p.boundary && p.boundary.shapeId);
    const startEpoch = editor._docEpoch; // a load / Clear replaces the drawing mid-loop: the old patterns stop there
    for (const p of linked) {
        if (editor._docEpoch !== startEpoch) break;
        const widths = { ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) };
        const contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}) };
        const cw = contour.width != null ? contour.width : widths.rails;
        const expected = contourSilhouette(p, _shapeContourRegion(editor, p), cw, frame).primitives.map((prim) => primitiveToPathD(prim));
        const els = _findBoundaryElements(editor, p.boundary.shapeId);
        if (els.length === expected.length && els.every((e, i) => e.attr('d') === expected[i])) continue;
        // Fred ("on confirm it returns to normal ... all edges do that on contour"): a striped / scissor-cut
        // segment is several pieces of the SAME contour -- compared as the segments they came from, it matches,
        // so the stripes (and their colours) are not wiped by a regenerate on every frame redraw.
        const drawnKey = contourPiecesKey(els.map((e) => ({ d: e.attr('d') })));
        if (drawnKey && drawnKey === contourPiecesKey(expected.map((d) => ({ d })))) continue;
        _frameLinkRunning = true;
        const active = editor._activeLayer;
        try {
            regenerateSilhouette(editor, p);
            // Audit (batch 3): a frame-linked contour FOLLOWS the frame -- its refit is never an artwork undo step
            // of its own (the frame has its own undo). It corrects the current artwork step in place, the same way
            // a refill after an undo does: one step per frame drag used to flood the artwork history, and an artwork
            // undo then landed on an old contour that the next frame redraw refit and pushed again, clearing redo.
            const top = Array.isArray(editor._undoStack) ? editor._undoStack[editor._undoStack.length - 1] : null;
            await generatePattern(editor, p, { amendUndo: top ? { restored: top } : false });
        } finally {
            _frameLinkRunning = false;
            if (active != null && editor._activeLayer !== active && editor._docEpoch === startEpoch) setActiveLayer(editor, active);
        }
    }
}
onFrameProfileDrawn((editor) => { refreshFrameLinkedContours(editor); });

/** Audit (batch 2): a contour STYLE change (Randomize colours, Show contour, contour width) -- redraw the contour
 *  in place (regenerateSilhouette keeps cut/striped pieces and their colours) as ONE undo step, and refill only
 *  if the fill's inputs really changed (the commit's refreshBoundaryPatterns: a width or Show does -- rail ends
 *  follow the drawn contour -- a colour never). regenerateSilhouetteAndFill always regenerated the rails/ties too,
 *  wiping hand edits even for a colour-only click. */
export function restyleContourAndCommit(editor, p = currentPattern(editor)) {
    regenerateSilhouette(editor, p);
    commitEdit(editor);
    _dispatchShapeChanged(editor);
}

export async function regenerateSilhouetteAndFill(editor) {
    const p = currentPattern(editor);
    regenerateSilhouette(editor, p);
    await generatePattern(editor, p);
    _dispatchShapeChanged(editor);
}

/**
 * T81 item 3 (Fred: "in shape lattice contour, add a randomize segment
 * color button"): draws from the lattice's own Rails/Ties/Nodes colours
 * (T81 item 8: `latticeColorPool` + editor-color.js's ONE shared
 * `pickColorDiffering`), no two cyclically-adjacent segments equal, and writes
 * it wholesale into `p.contour.segmentColors` -- the SAME field a manual
 * per-segment pick already writes (editor.js's `_storeContourSegmentColor`,
 * via `setColor` on a selected segment) and `regenerateSilhouette`'s own
 * per-segment recolor loop already reads on every call. No second colour
 * store, no direct DOM stroke write here at all: `regenerateSilhouetteAndFill`
 * (unchanged) applies it and is the ONE undo step (its own `generatePattern`
 * call is what actually pushes/commits) -- same shape `writeSegmentStyle`
 * above already uses for a segment-level change.
 *
 * The segment COUNT comes from `contourSilhouette` directly (the SAME
 * inputs -- region/contourWidth/frameContext -- `regenerateSilhouette`
 * itself resolves them from), not the last-drawn DOM element count, so
 * this is correct even before a first Generate has run. Works for either
 * contour source (Shape preset or Offset-from-frame): both write through
 * this one `p.contour.segmentColors` field, and `contourSilhouette` itself
 * already picks whichever source is active.
 */
export async function randomizeSegmentColors(editor, rng = Math.random) {
    const p = currentPattern(editor);
    if (!hasGeneratedSilhouette(p)) return;
    const region = _shapeContourRegion(editor, p);
    const widths = { ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) };
    const contourWidth = p.contour?.width != null ? p.contour.width : widths.rails;
    const { primitives } = contourSilhouette(p, region, contourWidth, frameContext(editor));
    // Audit (batch 2): segmentColors is PIECE-indexed -- a cut/striped contour gets one colour per drawn piece
    const drawn = p.boundary && p.boundary.shapeId ? _findBoundaryElements(editor, p.boundary.shapeId).length : 0;
    const n = drawn || primitives.length;
    if (!n) return;
    p.contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}) };
    // T81 item 8: the lattice's own Rails/Ties/Nodes colours, one draw per segment through the ONE shared
    // helper -- each vs its predecessor, the last also vs the first (a contour is a closed loop).
    const pool = latticeColorPool(p);
    const out = [];
    for (let i = 0; i < n; i++) {
        out.push(pickColorDiffering(pool, [i > 0 ? out[i - 1] : null, i === n - 1 && n > 1 ? out[0] : null], rng));
    }
    p.contour.segmentColors = out;
    restyleContourAndCommit(editor, p);
}

/**
 * T59: writes a PATCH onto `shape.segments[index]` (mirrored per SE14
 * §4's own rule — the two cap edges have no partner, a no-op spread in
 * that case), then regenerates + refills — the tap-a-segment popup's own
 * write path (editor-interaction.js), and this panel's own Segments
 * section buttons (thin wrappers below, in `initShapeLatticeProperties`).
 * Lifted to module scope for the SAME reason `regenerateSilhouette` was:
 * a second real caller outside this panel's own DOM needs the identical
 * mirror-and-regenerate logic, not a second copy of it.
 */
export async function writeSegmentStyle(editor, index, patch) {
    const p = currentPattern(editor);
    const shape = currentShape(p);
    if (!Array.isArray(shape.segments)) shape.segments = _effectiveSegments(editor, shape, p);
    const n = shape.segments.length;
    const cur = shape.segments[index] || { style: 'straight', bulge: 0, dir: 'out', cornerRadius: 0 };
    // SIL-RESOLVE (F5): a segment the user styled is USER-owned and survives
    // param changes verbatim; every other segment is re-solved each time.
    // Item 74j: Auto (SEGMENT_STYLE_CHOICES) is the way back -- a bare auto segment, no ownership, the solver shapes it.
    const next = patch && patch.style === AUTO_SEGMENT_STYLE ? { style: AUTO_SEGMENT_STYLE } : { ...cur, ...patch, user: true };
    shape.segments[index] = next;
    const mirror = mirrorSegmentIndex(index, n);
    if (mirror !== index) shape.segments[mirror] = { ...next };
    await regenerateSilhouetteAndFill(editor);
}

/**
 * T59: which param handles the Shape Lattice tool should currently show
 * on canvas — `[]` when there's nothing generated yet, or when the
 * linked boundary is a HAND-PICKED shape (`shape.source==='picked'`: no
 * generator params to speak of, nothing to drag). Calls
 * `generateSilhouette` itself (pure, cheap, no DOM) to get the FULLY
 * RESOLVED params (T59's own new `params` return field) — `shape.params`
 * alone would be missing any key the user never explicitly pinned.
 *
 * T72 (AMEND 2): `hasGeneratedSilhouette` (editor-lattice-pattern.js) is
 * the REAL "has Generate actually run" check — `shape.source ===
 * 'generated'` alone is true on an untouched layer too (it's just
 * PATTERN_DEFAULTS.shape's own default value), which is exactly why this
 * used to show 3 handles floating over an empty board before any shape
 * existed.
 */
export function paramHandleRecords(editor) {
    const p = currentPattern(editor);
    const shape = currentShape(p);
    if (!hasGeneratedSilhouette(p)) return [];
    if (contourFromFrameOf(p).on) return []; // F21: the frame drives the shape, so its handles are off
    const region = _shapeContourRegion(editor, p);
    // F27 item 2 arc pull: the arc grips hold the DRAWN arcs (regenerateSilhouette's own
    // stroke-inset contour, user-styled segments and all) and re-solve over the shape's
    // own raw params -- the ones a drag writes.
    const strokeHalfWidth = _contourWidthOf(p) / 2;
    const { params: resolved } = generateSilhouette(region, shape, strokeHalfWidth);
    if (!resolved) return [];
    const opts = { strokeHalfWidth, shape: { params: shape.params || {}, segments: shape.segments, seed: shape.seed } };
    return computeParamHandles(shape.preset, region, resolved, undefined, opts).map((h) => ({ ...h, hx: h.anchor.x, hy: h.anchor.y }));
}

/** The contour's drawn stroke width (auto = the rails' width), as regenerateSilhouette reads it. */
function _contourWidthOf(p) {
    const widths = { ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) };
    const contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}) };
    return contour.width != null ? contour.width : widths.rails;
}

/** T81 item 1: the contour segment element a hovered/pressed handle
 *  controls (HANDLE_SEGMENT_INDEX), by its own stamped index -- reads the
 *  LIVE element's own `d` directly (whatever it currently draws, hand-edit
 *  divergence and all) rather than recomputing primitives, so the overlay
 *  can never disagree with what's actually on screen. Exported (T81 item 6)
 *  for shapeLatticeHandler.start's own segment-tap branch (editor-
 *  interaction.js) to select the SAME element it just resolved a segment
 *  index for -- one lookup, not a second copy of this same find(). */
/** The number of drawn contour segments (the highest stamped index + 1). */
function _contourSegmentCount(editor) {
    if (!editor._sketchLayer) return 0;
    let n = 0;
    for (const ch of editor._sketchLayer.children().toArray()) {
        if (ch && ch.node && ch.node.hasAttribute(CONTOUR_SEG_INDEX_ATTR)) n = Math.max(n, Number(ch.node.getAttribute(CONTOUR_SEG_INDEX_ATTR)) + 1);
    }
    return n;
}

export function _contourSegmentEl(editor, index) {
    if (!editor._sketchLayer) return null;
    // Number(), not a bare `===` -- same convention hasContourSegmentColor
    // (editor-lattice-pattern.js) already uses for this exact attribute.
    return editor._sketchLayer.children().toArray().find(
        (ch) => ch && ch.node && ch.node.hasAttribute(CONTOUR_SEG_INDEX_ATTR)
            && Number(ch.node.getAttribute(CONTOUR_SEG_INDEX_ATTR)) === index
    ) || null;
}

/**
 * Draws the current param handles into `editor._handleLayer` — same
 * visual/sizing convention `renderTransformHandles` (editor-transform-
 * handles.js) already established (screen-px handle size via
 * `viewScale`/`inputProfileFor`, `pointer-events:none`, hit-tested
 * manually) — a distinct color (purple) so a handle is never confused
 * with a transform handle (blue) or a Lattice node (the Colors row's own
 * per-pattern node color). Returns the hit-test records
 * (`{key,label,axis,valueFromWorld,hx,hy,hitR}`), directly compatible
 * with `hitTestHandle` (editor-transform-handles.js) — same shape, so
 * editor-interaction.js reuses that function rather than a second one.
 *
 * T81 item 1: whichever handle is hovered (`editor._shapeHandleHover`) or
 * being dragged (`editor._shapeLatticeDragKey`) draws grown + accent-filled
 * (handleHoverVisual, the ONE declaration every editor handle system reads
 * — editor-transform-handles.js), and the segment it controls gets a
 * temporary accent overlay in this SAME pointer-events:none layer — no
 * separate cleanup needed, `_handleLayer.clear()` (editor-interaction.js's
 * `updateHandles`) already wipes it every render, same as the handle
 * circles themselves. `hitR` stays keyed to the IDLE size — hover must not
 * change what counts as "on the handle".
 */
export function renderShapeLatticeHandles(editor) {
    if (!editor._handleLayer) return [];
    const records = paramHandleRecords(editor);
    if (!records.length) return [];
    const view = (editor._draw && editor._draw.viewbox) ? editor._draw.viewbox() : null;
    const svgEl = document.getElementById('editorSVGContainer');
    const clientWidth = (svgEl && svgEl.clientWidth) || 800;
    const clientHeight = (svgEl && svgEl.clientHeight) || 800;
    const pxPerModelUnit = view ? viewScale(view, clientWidth, clientHeight) : 100;
    const handlePx = inputProfileFor(editor._pointerType).handlePx;
    const sz = Math.max(handlePx / pxPerModelUnit, 0.05);
    const strokeW = sz * (0.0025 / 0.012); // matches renderTransformHandles' own ratio
    const preset = currentShape(currentPattern(editor)).preset;
    const out = [];
    for (const r of records) {
        // F27 item 2 arc pull: a press on an arc (pending tap-or-drag, editor-interaction.js) lights it too --
        // Touch has no hover, so the press is its only cue.
        const active = editor._shapeHandleHover === r.key || editor._shapeLatticeDragKey === r.key
            || (editor._shapeArcPress && editor._shapeArcPress.key === r.key);
        if (active) {
            // the segment it controls AND its mirror (Fred: "How about
            // highlighting the geometry it control" -- the param moves both sides)
            for (const segIndex of controlledSegments(preset, r.key, _contourSegmentCount(editor))) {
                const segEl = _contourSegmentEl(editor, segIndex);
                const d = segEl ? segEl.attr('d') : null;
                if (d) drawSegmentHighlight(editor._handleLayer, d, strokeW * 6);
            }
        }
        // F27 item 2: the handle's declared KIND picks its mark (radius =
        // accent dot ON its arc, position = the app's white/blue square) -- the
        // SAME table and draw call the Frame tab's handles use
        // (editor-transform-handles.js).
        const vis = handleKindVisual(r.handleKind, sz, '#7b1fa2', active);
        drawParamHandle(editor._handleLayer, vis, r.hx, r.hy, strokeW)
            .attr('pointer-events', 'none')
            .attr('data-kind', r.handleKind || 'position');
        out.push({ ...r, hitR: sz * 1.8 });
    }
    return out;
}

/**
 * T59 (SE14 §6, "recompute-and-compare"): called from `editor.js`'s own
 * `_notifyChange('commit')` — the SAME general commit hook
 * `refreshBoundaryPatterns` already hangs off — on EVERY commit, not just
 * a Shape-Lattice-tool one (a hand node-edit happens in NODE mode, a
 * different tool entirely, so there's no narrower hook to gate on without
 * tracking "which element did this commit touch," the same cost
 * `refreshBoundaryPatterns`'s own doc comment already declined to pay).
 * Cheap: a same-layer check plus ONE string comparison against what
 * `regenerateSilhouette` would ITSELF produce right now from the CURRENT
 * `shape.params`/`segments` — genuinely unrelated commits (the overwhelming
 * majority) bail after the first `if`. A real hand-edit (a Node-mode drag
 * on the linked path) changes the live `d` directly, so it no longer
 * matches this deterministic re-derivation — `shape.source` flips to
 * 'picked' so a LATER Shape-panel edit doesn't silently overwrite the
 * user's own hand-tuned geometry (design doc §6's own explicit ask).
 */
export function detectShapeLatticeDetach(editor) {
    // Deliberately NOT `currentPattern(editor)` — that lazily MATERIALIZES
    // a full default pattern onto the active layer the first time it's
    // called (by design, for every OTHER caller in this file, which only
    // ever runs while the Shape Lattice tool is genuinely in use). This
    // hook runs on EVERY commit, tool-independent — a real, measured
    // regression (found by the full suite, not live): plain box-Lattice-
    // only undo tests started seeing a phantom `layer.pattern` appear
    // after ANY commit, because this call used to materialize one. A
    // read-only lookup that returns nothing for a layer that's never
    // touched EITHER Lattice tool is the fix.
    // T76 (SE17): read-only, same as before — `resolvePatternLayer` (unlike
    // `currentPattern`) never MATERIALIZES a pattern, so a layer genuinely
    // unrelated to any lattice still correctly finds nothing here. It DOES
    // now also find the pattern when the active layer is one of its own
    // SIBLING kind-layers (Ties/Nodes/Contour — exactly what's active right
    // after clicking one of those pieces), which a bare `layer.pattern`
    // read never could (only the rails/primary layer holds it directly).
    const layer = resolvePatternLayer(editor, getActiveLayer(editor));
    const p = layer && layer.pattern;
    const shape = p && p.shape;
    if (!shape || shape.source !== 'generated') return;
    if (!p.boundary || !p.boundary.shapeId) return;
    // Audit (batch 3): a frame-linked contour's geometry belongs to the FRAME, never to a hand edit -- after an
    // artwork undo (which restores the contour, not the frame) it differed and was flipped to 'picked', which cut
    // the frame link for good
    if (contourFromFrameOf(p).on) return;
    const segEls = _findBoundaryElements(editor, p.boundary.shapeId);
    if (!segEls.length) return;
    const region = _shapeContourRegion(editor, p);
    // T74 AMEND 2/3: must match `regenerateSilhouette`'s OWN actually-drawn
    // geometry exactly (generateContourSilhouette's stroke-inset centerline,
    // not the raw outside line) — a bare `generateSilhouette` call here
    // would flag EVERY freshly-generated pattern as "hand-edited" (its own
    // raw, un-inset `d` never matches what was actually drawn), silently
    // flipping `shape.source` to 'picked' right after a normal Generate.
    const widths = { ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) };
    const contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}) };
    const contourWidth = contour.width != null ? contour.width : widths.rails;
    const { primitives } = contourSilhouette(p, region, contourWidth, frameContext(editor)); // F21: the same source as the drawing
    // T73 (SE14b): the contour is N per-segment elements now — a genuine
    // hand-edit of ANY one of them (a NODE-mode drag moving its endpoint,
    // now that a segment is a real, selectable element) is still real
    // divergence and still flips this to 'picked', same as a single-path
    // hand-edit always did. The SAME-COUNT case keeps the exact original
    // string comparison unconditionally (a hand-edit that APPENDS an extra
    // subcommand rather than moving the existing one's endpoint changes
    // the `d` string without changing the element count at all --
    // `primitiveFromContourD` only ever reads a segment's OWN first command,
    // so a primitive-level compare alone would miss exactly this hand-edit;
    // caught by this file's own pre-existing test the first time this was
    // tried, not assumed).
    const expected = primitives.map((prim) => primitiveToPathD(prim));
    // Audit (batch 2): ONE contour identity (contourPiecesKey, the same rule the fill refill and the frame link
    // use) -- a cut/stripe/Join is the same contour; the old re-formatted 3-decimal string compare flagged about a
    // third of scissors-cut arcs as hand-edited. A piece must still be ONE drawing command (a hand-edit that
    // appends a subcommand keeps the count and the first command -- see above).
    const oneCmd = (d) => ((d || '').match(/[A-Za-z]/g) || []).length === 2;
    const key = (ds) => contourPiecesKey(ds.map((d) => ({ d })));
    let diverged;
    if (segEls.length === expected.length && segEls.every((segEl, i) => segEl.attr('d') === expected[i])) {
      diverged = false;
    } else if (!segEls.every((segEl) => oneCmd(segEl.attr('d')))) {
      diverged = true;
    } else {
      // F27 (Fred: "the scissors tool doesn't cut contour, it should" -- FINAL RULING: a contour cut is a colour
      // boundary only, never a detach): outstanding cuts collapse back (the same merge math a Join tap uses)
      // before comparing, so a mere cut/stripe matches; a genuine hand-edit's pieces don't merge back.
      const drawn = key(segEls.map((segEl) => segEl.attr('d')));
      diverged = !drawn || drawn !== key(expected);
    }
    if (diverged) shape.source = 'picked';
}

/**
 * T59: the small floating "straight | curve | kink" bar a canvas tap on a
 * silhouette segment opens (editor-interaction.js) — appended to
 * `document.body`, `position:fixed`, clamped to the viewport, same
 * positioning/outside-click-close shape `openColorMosaic`
 * (editor-color.js) already established for a floating popover, not a
 * second mechanism. `screenX`/`screenY` are CLIENT coordinates (the tap's
 * own `e.clientX/Y`), not model coordinates — the caller already has
 * them from the pointer event; converting a model point through the
 * SVG's own screen CTM would be strictly more code for the same result.
 */
/** Item 74j: which SEGMENT_STYLE_CHOICES entry segment `index` shows -- from the RESOLVED silhouette (its SIL-RESOLVE
 *  ownership: a user-owned segment shows its style, every other one Auto), the stored one if it can't resolve. */
export function _segmentChoiceAt(editor, pattern, shape, index) {
    try {
        return segmentChoiceOf(generateSilhouette(_shapeContourRegion(editor, pattern), shape).segments[index]);
    } catch (_) {
        const seg = shape.segments && shape.segments[index];
        return seg && seg.user === true ? seg.style : AUTO_SEGMENT_STYLE;
    }
}

export function openSegmentStyleBar(editor, index, screenX, screenY) {
    document.querySelectorAll('.shape-lattice-segment-bar').forEach((el) => el.remove());
    const p = currentPattern(editor);
    const shape = currentShape(p);
    const seg = (shape.segments && shape.segments[index]) || { style: 'straight' };
    const bar = document.createElement('div');
    // UI1: the shared segmented-group look (styles/base.css), not this
    // popup's own border/radius — a floating context still gets its own
    // position/elevation via role=group's own box-shadow addition below.
    bar.className = 'shape-lattice-segment-bar segmented-group';
    bar.setAttribute('role', 'group');
    bar.style.cssText = 'position:fixed; z-index:10000; height:32px; box-shadow:0 2px 8px rgba(0,0,0,0.2);';
    // item 74j: the declared choices (Auto first); the active one is the solver's verdict on THIS segment
    const active = _segmentChoiceAt(editor, p, shape, index);
    for (const choice of SEGMENT_STYLE_CHOICES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = choice.label;
        btn.title = choice.title;
        btn.className = 'editor-fillmode-btn' + (choice.id === active ? ' active' : '');
        btn.style.cssText = 'padding:0 10px; font-size:11px;';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            writeSegmentStyle(editor, index, segmentStylePatch(choice.id, seg));
            bar.remove();
        });
        bar.appendChild(btn);
    }
    document.body.appendChild(bar);
    // Clamp to the viewport (same shape openColorMosaic's own positioning uses).
    const bw = bar.offsetWidth || 120, bh = bar.offsetHeight || 40;
    const left = Math.max(4, Math.min(screenX - bw / 2, window.innerWidth - bw - 4));
    const top = Math.max(4, Math.min(screenY - bh - 12, window.innerHeight - bh - 4));
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
    const close = (e) => {
        if (!bar.contains(e.target)) {
            bar.remove();
            document.removeEventListener('mousedown', close, true);
            document.removeEventListener('touchstart', close, true);
        }
    };
    // Deferred one tick so the SAME tap that opened the bar doesn't also close it.
    setTimeout(() => {
        document.addEventListener('mousedown', close, true);
        document.addEventListener('touchstart', close, true);
    }, 0);
    return bar;
}

/** THE ONE LATTICE (Fred 2026-12-25, "Lattice = regions, not tools"): what a lattice fills -- its stored boundary, the
 *  Contour region's first choice. Declared once: the panel's buttons, the kind a lattice IS (latticeBoundaryKind) and the
 *  one Regenerate (regenerateLattice) all read this table.
 *    board  the whole board or its Area (no outline): `pattern.extent` absent -- the box Lattice of before
 *    shape  a drawn shape (Hourglass, Bottle) with its outline: extent 'boundary', the contour not following the frame
 *    frame  the wood frame's opening with its outline: extent 'boundary', `contour.fromFrame.on` */
export const LATTICE_BOUNDARY_KINDS = Object.freeze([
    Object.freeze({ id: 'board', button: 'shapeLatticeKindBoard' }),
    Object.freeze({ id: 'shape', button: 'shapeLatticeKindShape' }),
    Object.freeze({ id: 'frame', button: 'shapeLatticeKindFrame' }),
]);
/** The kind lattice `p` IS (LATTICE_BOUNDARY_KINDS id) -- read from what it stores, never from an armed tool. */
export function latticeBoundaryKind(p) {
    if (!p || !p.extent || p.extent.mode !== 'boundary') return 'board';
    return contourFromFrameOf(p).on ? 'frame' : 'shape';
}

/** Plain names for the contour's segments (item 8: picked by tapping, the panel names the tapped one), in the
 *  generator's own segment order (editor-shape-lattice-generator.js). */
export const SEGMENT_NAMES = Object.freeze({
    hourglass: Object.freeze(['Right top horn', 'Right shoulder', 'Right waist', 'Right hip', 'Right bottom horn', 'Bottom edge',
        'Left bottom horn', 'Left hip', 'Left waist', 'Left shoulder', 'Left top horn', 'Top edge']),
    bottle: Object.freeze(['Right top horn', 'Right neck', 'Right hip', 'Right bottom horn', 'Bottom edge',
        'Left bottom horn', 'Left hip', 'Left neck', 'Left top horn', 'Top edge']),
});
/** The tapped segment's name ('Segment 3' when the preset has no name for it). */
export const segmentName = (preset, index) => (SEGMENT_NAMES[preset] && SEGMENT_NAMES[preset][index]) || `Segment ${index + 1}`;
/** The panel's line while no segment is picked. */
export const SEGMENT_PICK_HINT = 'Tap a segment of the outline on the board to style it.';

/** A canvas tap picked contour segment `index` (editor-interaction.js _pressContourSegment): the Outline group names it. */
export function noteSegmentPicked(editor, index) {
    editor._shapeSegmentPick = Number.isInteger(index) ? index : null;
    _dispatchShapeChanged(editor);
}

/** Item 1 / item 3: the panel's own regenerate, once its init ran (a host without the panel uses the pattern alone). */
let _panelRegenerate = null;

/** THE ONE REGENERATE (item 3): rebuilds the kind the lattice IS (latticeBoundaryKind), never "whichever tool is armed" --
 *  a Shape / Frame lattice stays inside its outline, a Board one fills its area. `reroll`: a new random variation (the
 *  button); off: the same seed (a setting changed). Behind its loading card. */
export function regenerateLattice(editor, { reroll = true, fromPanel = true } = {}) {
    return withLoadingStageShownFirst('latticeGenerate', async () => {
        // `fromPanel` false: the pattern as it is (a new lattice from + Add: the panel may still show another one's fields)
        if (fromPanel && _panelRegenerate && _panelRegenerate.editor === editor) return _panelRegenerate.run({ reroll });
        const p = currentPattern(editor);
        if (reroll) p.seed = nextSeed();
        return _generateKind(editor, p);
    });
}

/** The kind's own build, from a pattern whose fields are already written: Board drops any outline it had (its pieces too:
 *  every element of its old contour, on whichever layer), then fills the area; Shape / Frame redraw the outline from the
 *  pattern and fill inside it. */
async function _generateKind(editor, p) {
    if (latticeBoundaryKind(p) === 'board') {
        if (p.boundary && p.boundary.shapeId) _findBoundaryElements(editor, p.boundary.shapeId).forEach((ch) => ch.remove());
        delete p.extent;
        delete p.boundary;
        delete p.shape;
        await generatePattern(editor, p);
    } else {
        regenerateSilhouette(editor, p);
        await generatePattern(editor, p);
    }
    _dispatchShapeChanged(editor);
}

export function initShapeLatticeProperties(editor) {
    const generateBtn = el('shapeLatticeGenerate');
    if (!generateBtn) return; // panel not present in this host — no-op, matches other properties-*.js modules' own guard shape

    // ── Shape (the Contour region's preset + sliders) ───────────────
    const presetHourglassEl = el('shapePresetHourglass');
    const presetBottleEl = el('shapePresetBottle');
    const shapeSeedEl = el('shapeSeed');
    const rerollEl = el('shapeReroll');
    const PARAM_INPUTS = {};
    for (const keys of Object.values(PARAM_ROWS)) {
        for (const key of keys) PARAM_INPUTS[key] = el(`shapeParam-${key}`);
    }
    // item 9: each slider shows its value
    const showParamValue = (key) => { const o = el(`shapeParamVal-${key}`), i = PARAM_INPUTS[key]; if (o && i) o.textContent = Number(i.value).toFixed(2); };

    // ── the tapped segment (item 8) ─────────────────────────────────
    const segmentNameEl = el('shapeSegmentName');
    const segmentControlsEl = el('shapeSegmentControls');
    // item 74j: one button per declared choice (`shapeSegStyle<Label>`), in the declared order -- the markup's own
    // buttons are reused, a missing one (Auto) is made next to them
    const segStyleEls = {};
    const segStyleGroupEl = el('shapeSegStyleStraight')?.parentElement || null;
    for (const choice of SEGMENT_STYLE_CHOICES) {
        let b = el(`shapeSegStyle${choice.label}`);
        if (!b && segStyleGroupEl && typeof document !== 'undefined') {
            b = document.createElement('button');
            b.type = 'button'; b.id = `shapeSegStyle${choice.label}`; b.className = 'editor-fillmode-btn'; b.style.flex = '1';
        }
        if (!b) continue;
        b.textContent = choice.label;
        b.title = choice.title;
        if (segStyleGroupEl) segStyleGroupEl.appendChild(b);
        segStyleEls[choice.id] = b;
    }
    const segCurveFieldsEl = el('shapeSegCurveFields');
    const segDirOutEl = el('shapeSegDirOut');
    const segDirInEl = el('shapeSegDirIn');
    const segBulgeEl = el('shapeSegBulge');
    const segBulgeValEl = el('shapeSegBulgeVal');

    const sizeWidthEl = el('shapeLatticeSizeWidth');
    const sizeHeightEl = el('shapeLatticeSizeHeight');

    // ── Rails / Ties / Nodes / Look ─────────────────────────────────
    const railsAnchorStartEl = el('shapeLatticeRailsAnchorStart');
    const railsAnchorCenterEl = el('shapeLatticeRailsAnchorCenter');
    const railsAnchorEndEl = el('shapeLatticeRailsAnchorEnd');
    const railsSpacingEl = el('shapeLatticeRailsSpacing');
    const railsSpacingCountEl = el('shapeLatticeRailsSpacingCount');
    const tiesModeCountEl = el('shapeLatticeTiesModeCount');
    const tiesModeDensityEl = el('shapeLatticeTiesModeDensity');
    const tiesCountFieldsEl = el('shapeLatticeTiesCountFields');
    const tiesDensityFieldsEl = el('shapeLatticeTiesDensityFields');
    const tiesCountMinEl = el('shapeLatticeTiesCountMin');
    const tiesCountMaxEl = el('shapeLatticeTiesCountMax');
    const tiesSpanModeCellsEl = el('shapeLatticeTiesSpanModeCells');
    const tiesSpanModeRailsEl = el('shapeLatticeTiesSpanModeRails');
    labelTieSpanButtons({ cells: tiesSpanModeCellsEl, rails: tiesSpanModeRailsEl }); // F35 item 54: the declared labels
    const tiesDensityEl = el('shapeLatticeTiesDensity');
    const tiesSpanMinEl = el('shapeLatticeTiesSpanMin');
    const tiesSpanMaxEl = el('shapeLatticeTiesSpanMax');
    const tiesAnchorFreeEl = el('shapeLatticeTiesAnchorFree');
    const tiesAnchorRailsEl = el('shapeLatticeTiesAnchorRails');
    const tiesRailSnapRowsEl = el('shapeLatticeTiesRailSnapRows');
    const tiesOneEndedEl = el('shapeLatticeTiesOneEnded');
    const tiesMinSpacingEl = el('shapeLatticeTiesMinSpacing');
    const nodesEndsEl = el('shapeLatticeNodesEnds');
    const nodesCrossingsEl = el('shapeLatticeNodesCrossings');
    const nodesRailEndsEl = el('shapeLatticeNodesRailEnds');
    const orientHorizontalEl = el('shapeLatticeOrientHorizontal');
    const orientVerticalEl = el('shapeLatticeOrientVertical');
    const colorRailsEl = el('shapeLatticeColorRails');
    const colorTiesEl = el('shapeLatticeColorTies');
    const colorNodesEl = el('shapeLatticeColorNodes');
    const colorContourEl = el('shapeLatticeColorContour'); // T72 (AMEND 2)
    const widthRailsEl = el('shapeLatticeWidthRails');
    const widthTiesEl = el('shapeLatticeWidthTies');
    const widthNodesEl = el('shapeLatticeWidthNodes');
    const widthLinkedEl = el('shapeLatticeWidthLinked');
    const widthLinkToggleEl = el('shapeLatticeWidthLinkToggle');
    const widthUnlinkedFieldsEl = el('shapeLatticeWidthUnlinkedFields');
    const widthLinkedRowEl = el('shapeLatticeWidthLinkedRow');
    const fillSeedEl = el('shapeLatticeSeed');

    // ── Contour: the boundary kind, the area, the frame distance, the outline ──
    const kindEls = Object.fromEntries(LATTICE_BOUNDARY_KINDS.map((k) => [k.id, el(k.button)]));
    const endRuleEl = el('shapeLatticeEndRule');
    const endRuleRowEl = el('shapeLatticeEndRuleRow');
    const contourShowEl = el('shapeLatticeContourShow');
    const contourWidthEl = el('shapeLatticeContourWidth');
    const fromFrameDistanceEl = el('shapeLatticeContourFromFrameDistance');
    const fromFrameRowEl = el('shapeLatticeFromFrameRow');
    const fromFrameHintEl = el('shapeLatticeContourFromFrameHint');
    const shapeBlockEl = el('shapeLatticeShapeBlock');
    const segmentsBlockEl = el('shapeLatticeSegmentsBlock');
    const boundaryFieldsEl = el('shapeLatticeBoundaryFields'); // the Area: Board / Shape
    const outlineSectionEl = el('shapeSec_outline'); // Shape / Frame only

    function _updateAnchorLabels(orientation) {
        if (railsAnchorStartEl) railsAnchorStartEl.textContent = orientation === 'vertical' ? 'Left' : 'Top';
        if (railsAnchorEndEl) railsAnchorEndEl.textContent = orientation === 'vertical' ? 'Right' : 'Bottom';
    }

    // UI1: `endRuleEl` is the segmented GROUP div -- "its value" is whichever child button carries .active
    function getEndRule() {
        return endRuleEl?.querySelector('.editor-fillmode-btn.active')?.dataset.value
            ?? PATTERN_DEFAULTS.boundary.endRule;
    }
    function setEndRule(value) {
        if (!endRuleEl) return;
        for (const btn of endRuleEl.children) btn.classList.toggle('active', btn.dataset.value === value);
    }
    if (endRuleEl) {
        endRuleEl.innerHTML = '';
        for (const { value, label, title } of BOUNDARY_END_RULES) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'editor-fillmode-btn';
            btn.dataset.value = value;
            btn.textContent = label;
            btn.title = title;
            btn.style.flex = '1 1 45%'; // T81 item 2: 2 per row (editor.css wraps #shapeLatticeEndRule)
            on(btn, 'click', () => { setEndRule(value); applyChange(); });
            endRuleEl.appendChild(btn);
        }
    }

    function syncGenerateLabel() {
        const p = shownPattern(editor); // a refresh never stores a pattern on a non-lattice layer (shownPattern)
        generateBtn.textContent = p.id ? 'Regenerate' : 'Generate';
    }

    const _setGroup = (els, value) => { for (const [v, b] of Object.entries(els)) if (b) b.classList.toggle('active', v === value); };
    const _groupValue = (els, fallback) => Object.keys(els).find((v) => els[v] && els[v].classList.contains('active')) || fallback;
    const tiesAnchorEls = { free: tiesAnchorFreeEl, rails: tiesAnchorRailsEl };

    function _showTiesMode(mode) {
        if (tiesModeCountEl) tiesModeCountEl.classList.toggle('active', mode !== 'density');
        if (tiesModeDensityEl) tiesModeDensityEl.classList.toggle('active', mode === 'density');
        if (tiesCountFieldsEl) tiesCountFieldsEl.style.display = mode === 'density' ? 'none' : 'flex';
        if (tiesDensityFieldsEl) tiesDensityFieldsEl.style.display = mode === 'density' ? 'flex' : 'none';
    }
    function _showTieSpanMode(mode) {
        if (tiesSpanModeCellsEl) tiesSpanModeCellsEl.classList.toggle('active', mode !== 'rails');
        if (tiesSpanModeRailsEl) tiesSpanModeRailsEl.classList.toggle('active', mode === 'rails');
    }
    function _showWidthLinkMode(linked) {
        if (widthLinkToggleEl) {
            widthLinkToggleEl.classList.toggle('active', linked);
            widthLinkToggleEl.setAttribute('aria-pressed', String(linked));
        }
        if (widthUnlinkedFieldsEl) widthUnlinkedFieldsEl.style.display = linked ? 'none' : 'flex';
        if (widthLinkedRowEl) widthLinkedRowEl.style.display = linked ? 'flex' : 'none';
    }
    function _showEndRuleRow(contourShown) {
        if (endRuleRowEl) endRuleRowEl.style.display = contourShown ? 'none' : 'flex';
    }
    function _showPresetParams(preset) {
        for (const [presetName, keys] of Object.entries(PARAM_ROWS)) {
            for (const key of keys) {
                const row = el(`shapeParamRow-${key}`);
                if (row) row.style.display = presetName === preset ? 'flex' : 'none';
            }
        }
    }
    /** The Contour region shows what its kind uses: Board its Area, Shape its Area + shape + outline, Frame its distance +
     *  outline. Frame needs a wood frame (disabled + why, without one). */
    function _showKind(kind) {
        _setGroup(kindEls, kind);
        const framed = hasFrame(frameContext(editor));
        if (kindEls.frame) kindEls.frame.disabled = !framed && kind !== 'frame';
        if (fromFrameHintEl) fromFrameHintEl.style.display = framed ? 'none' : 'block';
        if (boundaryFieldsEl) boundaryFieldsEl.style.display = kind === 'frame' ? 'none' : 'flex';
        if (fromFrameRowEl) fromFrameRowEl.style.display = kind === 'frame' ? 'flex' : 'none';
        if (shapeBlockEl) shapeBlockEl.style.display = kind === 'shape' ? 'flex' : 'none';
        if (segmentsBlockEl) segmentsBlockEl.style.display = kind === 'shape' ? 'flex' : 'none';
        if (outlineSectionEl) outlineSectionEl.hidden = kind === 'board';
    }

    /** Item 8: the tapped segment (editor._shapeSegmentPick) by name, its style on the buttons; none = how to pick one. */
    function _syncSegmentFields(p) {
        const shape = p.shape || PATTERN_DEFAULTS.shape;
        const index = Number.isInteger(editor._shapeSegmentPick) ? editor._shapeSegmentPick : null;
        if (segmentNameEl) segmentNameEl.textContent = index == null ? SEGMENT_PICK_HINT : segmentName(shape.preset, index);
        if (segmentControlsEl) segmentControlsEl.style.display = index == null ? 'none' : 'flex';
        if (index == null) return;
        const seg = (shape.segments && shape.segments[index]) || { style: AUTO_SEGMENT_STYLE, bulge: 0, dir: 'out' };
        const style = _segmentChoiceAt(editor, p, shape, index); // item 74j: Auto unless pinned
        for (const [id, b] of Object.entries(segStyleEls)) b.classList.toggle('active', id === style);
        if (segCurveFieldsEl) segCurveFieldsEl.style.display = style === 'curve' ? 'flex' : 'none';
        const dir = seg.dir || 'out';
        if (segDirOutEl) segDirOutEl.classList.toggle('active', dir !== 'in');
        if (segDirInEl) segDirInEl.classList.toggle('active', dir === 'in');
        if (segBulgeEl) segBulgeEl.value = seg.bulge != null ? seg.bulge : 0.5;
        if (segBulgeValEl && segBulgeEl) segBulgeValEl.textContent = Number(segBulgeEl.value).toFixed(2);
    }

    /** Reflect the lattice's pattern onto every control -- read only (the shape shown for a Board lattice is the preset's
     *  defaults, never written onto it). */
    function syncFieldsFromPattern() {
        const p = shownPattern(editor); // a refresh never stores a pattern on a non-lattice layer (shownPattern)
        const kind = latticeBoundaryKind(p);
        const shape = p.shape || PATTERN_DEFAULTS.shape;

        if (presetHourglassEl) presetHourglassEl.classList.toggle('active', shape.preset !== 'bottle');
        if (presetBottleEl) presetBottleEl.classList.toggle('active', shape.preset === 'bottle');
        _showPresetParams(shape.preset);
        if (shapeSeedEl) shapeSeedEl.value = shape.seed ?? PATTERN_DEFAULTS.shape.seed;
        // SIL-RESOLVE (F5): each slider's min/max follow the generator's declared feasible range for this board, and it
        // shows the RESOLVED value (what is drawn)
        const preset = shape.preset === 'bottle' ? 'bottle' : 'hourglass';
        const region = _shapeContourRegion(editor);
        const cw = p.contour?.width != null ? p.contour.width
            : ({ ...PATTERN_DEFAULTS.widths, ...(p.widths || {}) }).rails;
        const resolved = generateContourSilhouette(region, shape, cw).params;
        const ranges = feasibleParamRanges(preset, region, resolved, (cw || 0) / 2);
        for (const [key, inputEl] of Object.entries(PARAM_INPUTS)) {
            if (!inputEl) continue;
            if (ranges[key]) {
                inputEl.min = String(Math.ceil(ranges[key].min * 100) / 100);
                inputEl.max = String(Math.max(Math.ceil(ranges[key].min * 100), Math.floor(ranges[key].max * 100)) / 100);
            }
            const presetDefault = PRESETS[shape.preset]?.params?.[key];
            inputEl.value = resolved?.[key] ?? shape.params?.[key] ?? presetDefault ?? inputEl.value;
            showParamValue(key);
        }
        _syncSegmentFields(p);

        const size = { ...PATTERN_DEFAULTS.size, ...p.size };
        if (sizeWidthEl) sizeWidthEl.value = size.width == null ? '' : size.width;
        if (sizeHeightEl) sizeHeightEl.value = size.height == null ? '' : size.height;
        const orientation = p.orientation ?? PATTERN_DEFAULTS.orientation;
        if (orientHorizontalEl) orientHorizontalEl.classList.toggle('active', orientation !== 'vertical');
        if (orientVerticalEl) orientVerticalEl.classList.toggle('active', orientation === 'vertical');
        _updateAnchorLabels(orientation);
        const railsAnchor = p.rails?.anchor ?? PATTERN_DEFAULTS.rails.anchor;
        if (railsAnchorStartEl) railsAnchorStartEl.classList.toggle('active', railsAnchor === 'start');
        if (railsAnchorCenterEl) railsAnchorCenterEl.classList.toggle('active', railsAnchor !== 'start' && railsAnchor !== 'end');
        if (railsAnchorEndEl) railsAnchorEndEl.classList.toggle('active', railsAnchor === 'end');
        if (railsSpacingEl) railsSpacingEl.value = p.rails?.spacing ?? PATTERN_DEFAULTS.rails.spacing;
        if (railsSpacingCountEl) railsSpacingCountEl.value = p.rails?.spacingCount == null ? '' : p.rails.spacingCount;
        // T56: a saved `ties` object from before `mode` existed reads as the OLD implicit mode, not the new default
        const tiesMode = p.ties ? (p.ties.mode || 'density') : PATTERN_DEFAULTS.ties.mode;
        _showTiesMode(tiesMode);
        _showTieSpanMode(p.ties?.span?.mode || PATTERN_DEFAULTS.ties.span.mode);
        const tiesCount = p.ties?.count ?? PATTERN_DEFAULTS.ties.count;
        if (tiesCountMinEl) tiesCountMinEl.value = tiesCount[0];
        if (tiesCountMaxEl) tiesCountMaxEl.value = tiesCount[1];
        if (tiesDensityEl) tiesDensityEl.value = p.ties?.density ?? PATTERN_DEFAULTS.ties.density;
        if (tiesSpanMinEl) tiesSpanMinEl.value = p.ties?.spanMin ?? PATTERN_DEFAULTS.ties.spanMin;
        if (tiesSpanMaxEl) tiesSpanMaxEl.value = p.ties?.spanMax ?? PATTERN_DEFAULTS.ties.spanMax;
        _setGroup(tiesAnchorEls, p.ties?.anchor ?? PATTERN_DEFAULTS.ties.anchor);
        if (tiesRailSnapRowsEl) tiesRailSnapRowsEl.value = p.ties?.railSnapRows ?? PATTERN_DEFAULTS.ties.railSnapRows;
        if (tiesOneEndedEl) tiesOneEndedEl.value = p.ties?.oneEnded ?? PATTERN_DEFAULTS.ties.oneEnded;
        if (tiesMinSpacingEl) tiesMinSpacingEl.value = p.ties?.minSpacing ?? PATTERN_DEFAULTS.ties.minSpacing;
        if (nodesEndsEl) nodesEndsEl.checked = p.nodes?.ends ?? PATTERN_DEFAULTS.nodes.ends;
        if (nodesCrossingsEl) nodesCrossingsEl.checked = p.nodes?.crossings ?? PATTERN_DEFAULTS.nodes.crossings;
        if (nodesRailEndsEl) nodesRailEndsEl.checked = p.nodes?.railEnds ?? PATTERN_DEFAULTS.nodes.railEnds;
        if (fillSeedEl) fillSeedEl.value = p.seed ?? PATTERN_DEFAULTS.seed;
        const colors = { ...PATTERN_DEFAULTS.colors, ...p.colors };
        if (colorRailsEl) colorRailsEl.style.background = colors.rails;
        if (colorTiesEl) colorTiesEl.style.background = colors.ties;
        if (colorNodesEl) colorNodesEl.style.background = colors.nodes;
        if (colorContourEl) colorContourEl.style.background = colors.contour;
        const rawWidths = p.widths || {};
        const widths = { ...PATTERN_DEFAULTS.widths, ...rawWidths };
        if (widthRailsEl) widthRailsEl.value = widths.rails;
        if (widthTiesEl) widthTiesEl.value = widths.ties;
        if (widthLinkedEl) widthLinkedEl.value = widths.rails;
        if (widthNodesEl) widthNodesEl.value = widths.nodeDiameter;
        // T58 ADD-ON: a saved pattern from before the link existed infers it from equal widths ("no silent change")
        const widthLinked = 'linkRailsTies' in rawWidths ? rawWidths.linkRailsTies : widths.rails === widths.ties;
        _showWidthLinkMode(widthLinked);

        const boundary = { ...PATTERN_DEFAULTS.boundary, ...p.boundary };
        setEndRule(boundary.endRule);
        const contour = { ...PATTERN_DEFAULTS.contour, ...p.contour };
        if (contourShowEl) contourShowEl.checked = contour.show !== false;
        if (contourWidthEl) contourWidthEl.value = contour.width == null ? '' : contour.width;
        _showEndRuleRow(contour.show !== false);
        const ff = contourFromFrameOf(p);
        if (fromFrameDistanceEl) fromFrameDistanceEl.value = ff.distance;
        _showKind(kind);

        syncGenerateLabel();
    }

    /** Every control into the lattice's pattern (mutated in place), for the kind it IS: the fill fields for every kind;
     *  Shape / Frame also their boundary's rail ends and the outline width. Board writes none of the outline's (a Board
     *  lattice regenerated keeps exactly the fields the box Lattice's own Generate wrote). */
    function readFieldsIntoPattern() {
        const p = currentPattern(editor);
        const kind = latticeBoundaryKind(p);
        p.orientation = orientVerticalEl?.classList.contains('active') ? 'vertical' : 'horizontal';
        // RAIL-SPACING R7 (ruling 4, "one grid"): p.spacing (grid step) deliberately left untouched
        const tiesMode = tiesModeDensityEl?.classList.contains('active') ? 'density' : 'count';
        const tieSpanMode = tiesSpanModeRailsEl?.classList.contains('active') ? 'rails' : 'cells';
        const tiesCountMin = tiesCountMinEl ? (parseInt(tiesCountMinEl.value, 10) || 1) : (p.ties?.count?.[0] ?? PATTERN_DEFAULTS.ties.count[0]);
        const tiesCountMax = tiesCountMaxEl ? (parseInt(tiesCountMaxEl.value, 10) || tiesCountMin) : (p.ties?.count?.[1] ?? PATTERN_DEFAULTS.ties.count[1]);
        const railsAnchor = railsAnchorStartEl?.classList.contains('active') ? 'start'
            : railsAnchorEndEl?.classList.contains('active') ? 'end' : 'center';
        const railsSpacingCount = railsSpacingCountEl && railsSpacingCountEl.value !== ''
            ? (parseInt(railsSpacingCountEl.value, 10) || null) : null;
        p.rails = {
            ...PATTERN_DEFAULTS.rails,
            ...p.rails,
            mode: 'spacing',
            anchor: railsAnchor,
            spacing: railsSpacingEl ? (parseFloat(railsSpacingEl.value) || PATTERN_DEFAULTS.rails.spacing) : (p.rails?.spacing ?? PATTERN_DEFAULTS.rails.spacing),
            spacingCount: railsSpacingCount,
        };
        p.ties = {
            ...PATTERN_DEFAULTS.ties,
            ...p.ties,
            mode: tiesMode,
            count: tiesCountMin <= tiesCountMax ? [tiesCountMin, tiesCountMax] : [tiesCountMax, tiesCountMin],
            span: { ...PATTERN_DEFAULTS.ties.span, ...p.ties?.span, mode: tieSpanMode },
            density: tiesDensityEl ? parseFloat(tiesDensityEl.value) : (p.ties?.density ?? PATTERN_DEFAULTS.ties.density),
            spanMin: tiesSpanMinEl ? (parseInt(tiesSpanMinEl.value, 10) || 1) : (p.ties?.spanMin ?? PATTERN_DEFAULTS.ties.spanMin),
            spanMax: tiesSpanMaxEl ? (parseInt(tiesSpanMaxEl.value, 10) || 1) : (p.ties?.spanMax ?? PATTERN_DEFAULTS.ties.spanMax),
            anchor: tiesAnchorFreeEl ? _groupValue(tiesAnchorEls, PATTERN_DEFAULTS.ties.anchor) : (p.ties?.anchor ?? PATTERN_DEFAULTS.ties.anchor),
            railSnapRows: tiesRailSnapRowsEl ? (parseInt(tiesRailSnapRowsEl.value, 10) || 0) : (p.ties?.railSnapRows ?? PATTERN_DEFAULTS.ties.railSnapRows),
            oneEnded: tiesOneEndedEl ? (parseInt(tiesOneEndedEl.value, 10) || 0) : (p.ties?.oneEnded ?? PATTERN_DEFAULTS.ties.oneEnded),
            // T77 (TIE-GAP): real inches; 0 is a valid minimum (none)
            minSpacing: tiesMinSpacingEl ? (parseFloat(tiesMinSpacingEl.value) || 0) : (p.ties?.minSpacing ?? PATTERN_DEFAULTS.ties.minSpacing),
        };
        p.nodes = {
            ends: nodesEndsEl ? !!nodesEndsEl.checked : (p.nodes?.ends ?? PATTERN_DEFAULTS.nodes.ends),
            crossings: nodesCrossingsEl ? !!nodesCrossingsEl.checked : (p.nodes?.crossings ?? PATTERN_DEFAULTS.nodes.crossings),
            railEnds: nodesRailEndsEl ? !!nodesRailEndsEl.checked : (p.nodes?.railEnds ?? PATTERN_DEFAULTS.nodes.railEnds),
        };
        if (fillSeedEl) p.seed = parseInt(fillSeedEl.value, 10) || 0;
        const widthLinked = widthLinkToggleEl ? widthLinkToggleEl.classList.contains('active') : (p.widths?.linkRailsTies ?? true);
        const railsValue = widthLinked
            ? (widthLinkedEl ? (parseFloat(widthLinkedEl.value) || PATTERN_DEFAULTS.widths.rails) : (p.widths?.rails ?? PATTERN_DEFAULTS.widths.rails))
            : (widthRailsEl ? (parseFloat(widthRailsEl.value) || PATTERN_DEFAULTS.widths.rails) : (p.widths?.rails ?? PATTERN_DEFAULTS.widths.rails));
        const tiesValue = widthLinked
            ? railsValue
            : (widthTiesEl ? (parseFloat(widthTiesEl.value) || PATTERN_DEFAULTS.widths.ties) : (p.widths?.ties ?? PATTERN_DEFAULTS.widths.ties));
        p.widths = {
            rails: railsValue,
            ties: tiesValue,
            nodeDiameter: widthNodesEl ? (parseFloat(widthNodesEl.value) || PATTERN_DEFAULTS.widths.nodeDiameter) : (p.widths?.nodeDiameter ?? PATTERN_DEFAULTS.widths.nodeDiameter),
            linkRailsTies: widthLinked,
        };
        if (kind !== 'board') {
            p.extent = { mode: 'boundary' };
            p.boundary = {
                ...PATTERN_DEFAULTS.boundary,
                ...p.boundary,
                endRule: endRuleEl ? getEndRule() : (p.boundary?.endRule ?? PATTERN_DEFAULTS.boundary.endRule),
            };
            p.contour = {
                ...PATTERN_DEFAULTS.contour,
                ...p.contour,
                width: contourWidthEl && contourWidthEl.value !== '' ? parseFloat(contourWidthEl.value) : null,
            };
        }
        return p;
    }

    /** The panel's regenerate: the controls into the pattern, then the kind's own build. */
    async function run({ reroll = true } = {}) {
        if (reroll && fillSeedEl) fillSeedEl.value = nextSeed();
        const p = readFieldsIntoPattern();
        await _generateKind(editor, p);
        syncGenerateLabel();
    }
    _panelRegenerate = { editor, run };

    /** ITEM 4, the one apply model: a change writes to the lattice and rebuilds it at once, with the SAME seed, behind the
     *  loading card -- one undo step (generatePattern's). Nothing waits for a button; Regenerate is a new variation.
     *  `mutate(p)` writes what the controls do not carry (the boundary kind, the area). */
    async function applyChange(mutate) {
        const p = currentPattern(editor);
        if (mutate) mutate(p);
        // every change rebuilds the lattice with its own seed (main's Size / Orientation rule, now every field's): one undo
        // step, never a value waiting for a "next Generate"
        await regenerateLattice(editor, { reroll: false });
    }
    const liveOn = (node, type = 'change') => { if (node) on(node, type, () => applyChange()); };

    function wireColorSwatch(btnEl, kind) {
        if (!btnEl) return;
        on(btnEl, 'click', (e) => {
            e.stopPropagation();
            const p = currentPattern(editor);
            openColorMosaic(btnEl, (hex) => {
                p.colors = { ...PATTERN_DEFAULTS.colors, ...p.colors, [kind]: hex };
                btnEl.style.background = hex;
                recolorOwnedKind(editor, getActiveLayer(editor), kind, hex);
            });
        });
    }
    function wireWidthStepper(inputEl, field, kind) {
        if (!inputEl) return;
        on(inputEl, 'change', () => {
            const p = currentPattern(editor);
            const value = parseFloat(inputEl.value) || PATTERN_DEFAULTS.widths[field];
            p.widths = { ...PATTERN_DEFAULTS.widths, ...p.widths, [field]: value };
            inputEl.value = value;
            rewidthOwnedKind(editor, getActiveLayer(editor), kind, value);
        });
    }
    function wireLinkedWidthStepper() {
        if (!widthLinkedEl) return;
        on(widthLinkedEl, 'change', () => {
            const p = currentPattern(editor);
            const value = parseFloat(widthLinkedEl.value) || PATTERN_DEFAULTS.widths.rails;
            p.widths = { ...PATTERN_DEFAULTS.widths, ...p.widths, rails: value, ties: value, linkRailsTies: true };
            widthLinkedEl.value = value;
            rewidthOwnedKinds(editor, getActiveLayer(editor), [['rails', value], ['ties', value]]);
        });
    }
    function wireWidthLinkToggle() {
        if (!widthLinkToggleEl) return;
        on(widthLinkToggleEl, 'click', () => {
            const p = currentPattern(editor);
            const nowLinked = !widthLinkToggleEl.classList.contains('active');
            _showWidthLinkMode(nowLinked);
            if (nowLinked) {
                const value = widthRailsEl ? (parseFloat(widthRailsEl.value) || PATTERN_DEFAULTS.widths.rails) : (p.widths?.rails ?? PATTERN_DEFAULTS.widths.rails);
                p.widths = { ...PATTERN_DEFAULTS.widths, ...p.widths, rails: value, ties: value, linkRailsTies: true };
                if (widthLinkedEl) widthLinkedEl.value = value;
                rewidthOwnedKinds(editor, getActiveLayer(editor), [['rails', value], ['ties', value]]);
            } else {
                p.widths = { ...PATTERN_DEFAULTS.widths, ...p.widths, linkRailsTies: false };
                commitEdit(editor); // the link is the lattice's: one undo step
            }
        });
    }

    // ── the boundary kind (Contour) ─────────────────────────────────
    /** Pick what the lattice fills: written to the pattern, then rebuilt (applyChange). Shape keeps a preset it had;
     *  Frame follows the frame's outer edge at the Distance; Board drops the outline (its build removes it). */
    function setKind(kind) {
        if (!kindEls[kind] || kindEls[kind].disabled) return;
        applyChange((p) => {
            if (kind === 'board') { delete p.extent; return; }
            const ff = contourFromFrameOf(p);
            p.extent = { mode: 'boundary' };
            currentShape(p);
            const d = parseFloat(fromFrameDistanceEl && fromFrameDistanceEl.value);
            p.contour = { ...PATTERN_DEFAULTS.contour, ...(p.contour || {}), fromFrame: {
                ...CONTOUR_FROM_FRAME_DEFAULTS, ...ff, on: kind === 'frame', distanceRef: 'outer',
                distance: Number.isFinite(d) ? d : ff.distance, userSet: true } };
        });
    }
    for (const k of LATTICE_BOUNDARY_KINDS) if (kindEls[k.id]) on(kindEls[k.id], 'click', () => setKind(k.id));
    // a frame chosen / removed: Frame's enabled state + hint follow (read-only lookup)
    onFrameProfileDrawn(() => { const l = resolvePatternLayer(editor, getActiveLayer(editor)); _showKind(latticeBoundaryKind(l && l.pattern)); });

    // ── Shape (live: the outline and its fill follow at once) ───────
    const shapeChange = (mutate) => withLoadingStageShownFirst('latticeGenerate', async () => {
        const p = currentPattern(editor);
        mutate(p, currentShape(p));
        await regenerateSilhouetteAndFill(editor);
    });
    function _selectPreset(preset) {
        if (presetHourglassEl) presetHourglassEl.classList.toggle('active', preset !== 'bottle');
        if (presetBottleEl) presetBottleEl.classList.toggle('active', preset === 'bottle');
        _showPresetParams(preset);
        editor._shapeSegmentPick = null; // another preset: other segments
        // a different preset has a different segment count: an override sized for the old one is dropped
        shapeChange((p, shape) => { shape.preset = preset; shape.segments = null; });
    }
    if (presetHourglassEl) on(presetHourglassEl, 'click', () => _selectPreset('hourglass'));
    if (presetBottleEl) on(presetBottleEl, 'click', () => _selectPreset('bottle'));
    if (rerollEl) on(rerollEl, 'click', () => shapeChange((p, shape) => { shape.seed = nextSeed(); if (shapeSeedEl) shapeSeedEl.value = shape.seed; }));
    if (shapeSeedEl) on(shapeSeedEl, 'change', () => shapeChange((p, shape) => { shape.seed = parseInt(shapeSeedEl.value, 10) || 0; }));
    for (const [key, inputEl] of Object.entries(PARAM_INPUTS)) {
        if (!inputEl) continue;
        on(inputEl, 'input', () => showParamValue(key));
        on(inputEl, 'change', () => shapeChange((p, shape) => { shape.params = { ...shape.params, [key]: parseFloat(inputEl.value) }; }));
    }

    // ── the tapped segment ──────────────────────────────────────────
    const _curBulgeOrDefault = () => { const v = parseFloat(segBulgeEl?.value); return v > 0 ? v : 0.5; };
    function _writeSegment(patch) {
        const index = editor._shapeSegmentPick;
        if (!Number.isInteger(index)) return;
        writeSegmentStyle(editor, index, patch); // (main's own call: one silhouette rebuild, no card)
    }
    for (const [id, b] of Object.entries(segStyleEls)) on(b, 'click', () => _writeSegment(segmentStylePatch(id, { bulge: _curBulgeOrDefault() })));
    if (segDirOutEl) on(segDirOutEl, 'click', () => _writeSegment({ dir: 'out' }));
    if (segDirInEl) on(segDirInEl, 'click', () => _writeSegment({ dir: 'in' }));
    if (segBulgeEl) {
        on(segBulgeEl, 'input', () => { if (segBulgeValEl) segBulgeValEl.textContent = Number(segBulgeEl.value).toFixed(2); });
        on(segBulgeEl, 'change', () => _writeSegment({ bulge: parseFloat(segBulgeEl.value) || 0 }));
    }

    // ── the fill settings: every one live (item 4) ──────────────────
    const pick = (setter) => (value) => { setter(value); applyChange(); };
    const selectOrientation = pick((value) => {
        if (orientHorizontalEl) orientHorizontalEl.classList.toggle('active', value === 'horizontal');
        if (orientVerticalEl) orientVerticalEl.classList.toggle('active', value === 'vertical');
        _updateAnchorLabels(value);
    });
    if (orientHorizontalEl) on(orientHorizontalEl, 'click', () => selectOrientation('horizontal'));
    if (orientVerticalEl) on(orientVerticalEl, 'click', () => selectOrientation('vertical'));
    const setRailsAnchor = pick((value) => {
        if (railsAnchorStartEl) railsAnchorStartEl.classList.toggle('active', value === 'start');
        if (railsAnchorCenterEl) railsAnchorCenterEl.classList.toggle('active', value === 'center');
        if (railsAnchorEndEl) railsAnchorEndEl.classList.toggle('active', value === 'end');
    });
    if (railsAnchorStartEl) on(railsAnchorStartEl, 'click', () => setRailsAnchor('start'));
    if (railsAnchorCenterEl) on(railsAnchorCenterEl, 'click', () => setRailsAnchor('center'));
    if (railsAnchorEndEl) on(railsAnchorEndEl, 'click', () => setRailsAnchor('end'));
    const setTiesMode = pick(_showTiesMode);
    if (tiesModeCountEl) on(tiesModeCountEl, 'click', () => setTiesMode('count'));
    if (tiesModeDensityEl) on(tiesModeDensityEl, 'click', () => setTiesMode('density'));
    const setTieSpanMode = pick(_showTieSpanMode);
    if (tiesSpanModeCellsEl) on(tiesSpanModeCellsEl, 'click', () => setTieSpanMode('cells'));
    if (tiesSpanModeRailsEl) on(tiesSpanModeRailsEl, 'click', () => setTieSpanMode('rails'));
    const setTiesAnchor = pick((v) => _setGroup(tiesAnchorEls, v));
    for (const [v, b] of Object.entries(tiesAnchorEls)) if (b) on(b, 'click', () => setTiesAnchor(v));
    for (const node of [railsSpacingEl, railsSpacingCountEl, tiesCountMinEl, tiesCountMaxEl, tiesDensityEl, tiesSpanMinEl, tiesSpanMaxEl,
        tiesRailSnapRowsEl, tiesOneEndedEl, tiesMinSpacingEl, nodesEndsEl, nodesCrossingsEl, nodesRailEndsEl]) liveOn(node);
    // the Area (Board / Shape): blank = auto
    const sizeOf = (inputEl) => (inputEl.value !== '' ? parseFloat(inputEl.value) : null);
    if (sizeWidthEl) on(sizeWidthEl, 'change', () => applyChange((p) => { p.size = { ...PATTERN_DEFAULTS.size, ...p.size, width: sizeOf(sizeWidthEl) }; }));
    if (sizeHeightEl) on(sizeHeightEl, 'change', () => applyChange((p) => { p.size = { ...PATTERN_DEFAULTS.size, ...p.size, height: sizeOf(sizeHeightEl) }; }));
    // the Frame distance (F26: less than 0 = outside the frame's outer edge, a valid value)
    if (fromFrameDistanceEl) on(fromFrameDistanceEl, 'change', () => applyChange((p) => {
        const d = parseFloat(fromFrameDistanceEl.value), ff = contourFromFrameOf(p);
        p.contour = { ...PATTERN_DEFAULTS.contour, ...p.contour, fromFrame: { ...CONTOUR_FROM_FRAME_DEFAULTS, ...ff, distanceRef: 'outer',
            distance: Number.isFinite(d) ? d : CONTOUR_FROM_FRAME_DEFAULTS.distance, userSet: true } };
    }));

    // ── the outline's look: restyled in place (its stripes and colours kept), one undo step ──
    if (contourShowEl) {
        on(contourShowEl, 'change', () => {
            const p = currentPattern(editor);
            p.contour = { ...PATTERN_DEFAULTS.contour, ...p.contour, show: !!contourShowEl.checked };
            _showEndRuleRow(contourShowEl.checked);
            restyleContourAndCommit(editor, p);
        });
    }
    if (contourWidthEl) {
        on(contourWidthEl, 'change', () => {
            const p = currentPattern(editor);
            p.contour = { ...PATTERN_DEFAULTS.contour, ...p.contour, width: contourWidthEl.value !== '' ? parseFloat(contourWidthEl.value) : null };
            restyleContourAndCommit(editor, p);
        });
    }
    const randomizeColorsEl = el('shapeLatticeRandomizeSegmentColors');
    if (randomizeColorsEl) on(randomizeColorsEl, 'click', () => randomizeSegmentColors(editor));

    syncFieldsFromPattern();
    initAnchorGrey(editor, 'shapeLattice'); // item 74h

    // Regenerate: a new random variation of the kind the lattice IS
    on(generateBtn, 'click', () => regenerateLattice(editor, { reroll: true }));

    wireColorSwatch(colorRailsEl, 'rails');
    wireColorSwatch(colorTiesEl, 'ties');
    wireColorSwatch(colorNodesEl, 'nodes');
    wireColorSwatch(colorContourEl, 'contour'); // T72 (AMEND 2): recolorOwnedKind's own 'contour' special case
    wireWidthStepper(widthRailsEl, 'rails', 'rails');
    wireWidthStepper(widthTiesEl, 'ties', 'ties');
    wireWidthStepper(widthNodesEl, 'nodeDiameter', 'nodes');
    wireLinkedWidthStepper();
    wireWidthLinkToggle();

    // Reset hand edits (Fred): recoloured / striped / cut rails and outline pieces back to plain, in one undo step
    on(el('shapeLatticeUnprotectAll'), 'click', () => {
        const p = currentPattern(editor);
        const rails = unprotectRails(editor, getActiveLayer(editor));
        const contour = p ? unprotectContour(editor, p) : false;
        if (rails || contour) commitEdit(editor);
    });

    // another lattice / an undo / a load: the panel shows THAT lattice (its tapped segment belongs to the old one)
    let _shownPattern = null;
    document.addEventListener('editorLayersChanged', (e) => {
        if (!e.detail || e.detail.editor !== editor) return;
        const l = resolvePatternLayer(editor, getActiveLayer(editor));
        if ((l && l.pattern) !== _shownPattern) { editor._shapeSegmentPick = null; _shownPattern = l && l.pattern; }
        syncFieldsFromPattern();
    });
    // T59: a canvas-driven write (a handle drag, a segment tap) dispatches this: the panel re-reads
    document.addEventListener(SHAPE_CHANGED_EVENT, (e) => {
        if (e.detail && e.detail.editor === editor) syncFieldsFromPattern();
    });

    // UI5 items 1/3/4: the selected piece's colour / width override (lattice-piece-panel.js)
    const shapeLatticeScopeThunk = () => latticeScope(editor, currentPattern);
    mountSelectedPiecePanel(editor, el('editorShapeLatticePanelBody'), shapeLatticeScopeThunk);

    // R5: every numeric field formula-capable over ONE shared scope (lattice-formula-fields.js)
    attachLatticeFormulaFields([
        sizeWidthEl, sizeHeightEl, railsSpacingEl, railsSpacingCountEl,
        tiesCountMinEl, tiesCountMaxEl, tiesSpanMinEl, tiesSpanMaxEl, tiesRailSnapRowsEl,
        tiesOneEndedEl, tiesMinSpacingEl, widthRailsEl, widthTiesEl, widthNodesEl, widthLinkedEl, contourWidthEl,
        fromFrameDistanceEl,
    ], shapeLatticeScopeThunk);
}
