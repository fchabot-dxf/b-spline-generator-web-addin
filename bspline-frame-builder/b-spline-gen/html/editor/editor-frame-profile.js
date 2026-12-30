/**
 * editor-frame-profile.js — FB-APP S2 (F6), design §3.0 headline: with a
 * frame chosen, the editor's board IS the frame's cut profile (what the
 * frame's SURROUND trim leaves); outside it is shaded as cut away. Artwork is
 * never touched: the profile is drawn in the editor's BACKGROUND layer, which
 * sits under the grid and the artwork and is never exported.
 *
 * One outline source: the generated frame definition (the same Python the
 * Fusion build runs, via data/frame-defs.js) supplies the template's app
 * preset + declared shape params + boundingboxoffset; the SAME silhouette
 * engine the Shape Lattice uses solves it (no second copy of the math), and
 * the F5 outline guard must pass before anything is drawn.
 */
import { generateSilhouette, outlineDefects, primitivesToPathD, primitiveToPathD, paramsFromShapeModel } from './editor-shape-lattice-generator.js';
import { sampleOutline, pointInPolygon } from '../core/preview/frame-mesh.js';
import { offsetOutlineInward, offsetCornersWithoutIntersection } from './outline-offset.js';
import { insetWindowGeometry } from '../core/inset-window.js';
import { shapeParamOverrides, frameHandles, clampToFrameRanges, FRAME_CLAMPED_PRESETS, frameParamRanges, linkedSeedPatch } from './frame-handles.js';
import { frameColorFor } from '../core/color-utils.js';
import { frameBarsOn } from '../core/frame-bars.js';
import { handleKindVisual, handleHoverVisual, drawParamHandle, drawSegmentHighlight, HANDLE_HOVER_FILL } from './editor-transform-handles.js';
import { controlledSegments } from './editor-shape-lattice-interaction.js';
import { distToPrimitive, footOnPrimitive } from './editor-primitives.js';

import { isSelectableInTab } from './editor-tab-selectable.js';
import { UI_LABELS } from '../core/frame-labels.js';

export const FRAME_PROFILE_GROUP_ID = 'frame-profile';
/** The darkened "outside the frame" (board minus the cut profile): its own group, NOT inside the frame
 *  profile group, so the focus rule's fade (setEditorFocus: the frame at INACTIVE_LAYER_OPACITY in the
 *  Artwork tab) never lightens it -- Fred (phone, Artwork tab): "when a frame exists make the outside of
 *  the frame darker". Drawn just before the profile group, so it still sits under the frame lines. */
export const FRAME_CUTAWAY_GROUP_ID = 'frame-cutaway-layer';
export const FRAME_GRID_CLIP_ID = 'frame-grid-clip';
/** FIX-X 2026-11-22 (measured, headless Chrome, a 7 x 10 board with template_6): the CLIPPED grid (its lines, each its own
 *  opacity layer, under the outline's clip path) was re-rastered on every repaint of the editor canvas, i.e. on every pointer
 *  move (the brush ring, a stroke's live picture): ~240 ms per hover move / ~340 ms per painting move, against ~25 / ~65 ms
 *  without the frame. While clipped, the grid layer is its own compositing layer (this will-change), so it is rastered once
 *  per view (~20-35 ms per move measured after). The same drawing; the screenshot differs only by anti-aliasing (edge
 *  pixels, a grid line a sub-pixel off). The heights / patch rasters are unchanged. Unclipped (no frame): nothing set. */
export const FRAME_GRID_CLIPPED_WILL_CHANGE = 'transform';

/** F8 (Fred): every frame line (outline, inner edge, miters) in ONE colour. */
export const FRAME_OUTLINE_COLOR = '#5d4037';
/** F8 (Fred): the symmetric focus rule: whichever of frame / artwork is NOT
 *  being edited is drawn at this opacity, the edited one at full. */
export const INACTIVE_LAYER_OPACITY = 0.4;
/** F9: the frame shape handles' drawn radius (board inches). */
export const FRAME_HANDLE_RADIUS = 0.09;

/** Fred 2026-10-10 ("in brick tab the artwork is still 100 opacity"; he picked the fade): the ART -- the drawing's
 *  nodes that are not bricks -- at this opacity in the Brick tab, so the bricks read. */
export const ART_FADE_OPACITY = 0.35;
/** The editor's per-tab focus (design §3.1, F8's symmetric rule, + the art fade): what each tab draws faded.
 *  `drawing`: the whole drawing layer (art AND bricks); `art`: its non-brick nodes on top of that; `frameProfile`:
 *  the frame profile group. DISPLAY ONLY: opacity on the layer / the group / a style rule (styles/editor.css,
 *  #sketch-layer[data-focus-art-fade]), never on the drawing's own nodes -- the saved drawing, the export, Send and
 *  the carve read the layer's children, never its own attributes. */
export const EDITOR_TAB_FOCUS = Object.freeze({
  // heightPatches (HEIGHT-PAINTER, Fred 2026-11-22 "tabs content carry over visually"): the painted height patches'
  // opacity (main/height-panel.js syncHeightOverlay): in full in the Height tab, faded like other off-focus content elsewhere
  frame: Object.freeze({ drawing: INACTIVE_LAYER_OPACITY, art: 1, frameProfile: 1, heightPatches: INACTIVE_LAYER_OPACITY }),
  artwork: Object.freeze({ drawing: 1, art: 1, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: INACTIVE_LAYER_OPACITY }),
  lattice: Object.freeze({ drawing: 1, art: 1, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: INACTIVE_LAYER_OPACITY }), // redesign phase 2: the art, in focus
  brick: Object.freeze({ drawing: 1, art: ART_FADE_OPACITY, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: INACTIVE_LAYER_OPACITY }),
  // the Height tab: the art faded as in Brick (context, not edited), bricks full, the patches in full
  height: Object.freeze({ drawing: 1, art: ART_FADE_OPACITY, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: 1 }),
  // the editor layer stack's STL row (no 2D view yet): the board as context, nothing in focus
  stl: Object.freeze({ drawing: 1, art: ART_FADE_OPACITY, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: INACTIVE_LAYER_OPACITY }),
  // Draw on relief (main/plot-controller.js): the plot drawing's place -- the board as context (as the Mesh row), the drawing in full
  plot: Object.freeze({ drawing: 1, art: ART_FADE_OPACITY, frameProfile: INACTIVE_LAYER_OPACITY, heightPatches: INACTIVE_LAYER_OPACITY }),
});
/** The focus of `editor`'s current tab (before any setEditorFocus: its frame / artwork mode; a tab not declared reads
 *  as Artwork). */
export const editorFocusOf = (editor) => EDITOR_TAB_FOCUS[editor?._focusTab ?? editor?._editorTab] || EDITOR_TAB_FOCUS.artwork;

/**
 * The editor's modes (design §3.1). 'frame': the frame is edited, the
 * artwork is a faded, LOCKED background (editor._artworkLocked: no selection,
 * no shortcut reaches it; drawn from the same layer, never modified).
 * Any other tab: the artwork is editable, the frame profile is the faded background; the Brick and Height tabs
 * also fade the art (EDITOR_TAB_FOCUS).
 */
export function setEditorFocus(editor, tab) {
  if (!editor) return;
  const frame = tab === 'frame';
  editor._editorTab = frame ? 'frame' : 'artwork';
  editor._focusTab = tab;
  editor._artworkLocked = frame;
  if (frame && typeof editor._deselect === 'function') editor._deselect();
  // Fred 2026-10-10 (EDITOR_TAB_SELECTABLE): what the new tab can't own leaves the selection
  const sel = editor._selectedElements || [];
  if (sel.some((el) => !isSelectableInTab(editor, el)) && typeof editor._selectMany === 'function') editor._selectMany(sel.filter((el) => isSelectableInTab(editor, el)));
  const focus = editorFocusOf(editor);
  if (editor._sketchLayer) {
    editor._sketchLayer.attr('opacity', focus.drawing === 1 ? null : focus.drawing);
    const node = editor._sketchLayer.node;
    if (node && focus.art === 1) { node.removeAttribute('data-focus-art-fade'); node.style.removeProperty('--focus-art-opacity'); }
    else if (node) { node.setAttribute('data-focus-art-fade', ''); node.style.setProperty('--focus-art-opacity', String(focus.art)); }
  }
  const g = editor._bgLayer?.findOne ? editor._bgLayer.findOne('#' + FRAME_PROFILE_GROUP_ID) : null;
  if (g) g.attr('opacity', focus.frameProfile === 1 ? null : focus.frameProfile);
}

/** The declared fit rule (frame-defs `fit`, frame_definition.FRAME_FIT in
 *  Python): 2*frame_thickness < min(W, H) - 2*boundingboxoffset. */
export function frameFit(widthIn, heightIn, frameThickness, bboxOffset) {
  const safe = Math.min(widthIn, heightIn) - 2 * bboxOffset;
  const need = 2 * frameThickness;
  return { ok: need < safe, safeZoneIn: safe, requiredIn: need };
}

/** The template's shape params for this region: the fitted model (F8), with
 *  the record's handle values on top (F9: seeds / bound params). */
const _shapeParams = (tpl, region, record) => ({
  ...paramsFromShapeModel(tpl.silhouettePreset, tpl.shapeModel, region),
  ...shapeParamOverrides(tpl, record, region),
});

const _param = (tpl, record, name) => {
  if (record?.params && name in record.params) return record.params[name];
  return tpl.params.find((p) => p.name === name)?.default;
};

/**
 * T10 ARCHED HOURGLASS / T84 item 6: the ONE declared source of "which outlineDefects joint index
 * is a real declared miter corner, not an accidental break in a tangent chain" -- every consumer of
 * a template's own silhouette (frameCutProfile below, frameContourSilhouette in contour-from-
 * frame.js) must exempt `notTangent` at exactly these indices, or a template whose own corners are
 * genuinely non-tangent (a line meeting an arc, T10; an all-miter outline with NO tangent chain at
 * all, T16/T17) gets flagged as invalid everywhere a tangent chain was merely assumed.
 *
 * `n` = the outline's own primitive count. `outlineDefects`' own `notTangent` index `i` is the
 * joint between primitive i and primitive i+1 (that function's own definition): a corner declared
 * via its outer piece's `:S` is that piece's own START, i.e. the joint BEFORE it (index p-1); a
 * `:E` corner is its own END, i.e. the joint AFTER it (index p itself) -- T84 item 3 (Arched
 * Funnel/Tulip): a CCW-swapped arc (fusion360-quirks skill, "A SketchArc ALWAYS runs counter-
 * clockwise") can make a corner's own outer id end in `:E` rather than `:S`; the only honest name
 * for the corner is whichever end is actually there.
 */
export function declaredMiterJointIndices(tpl, n) {
  const primOf = (bareId) => tpl.seedMap?.find((e) => e.id === bareId)?.prim;
  // T23 GOBLET: a corner between two CCW-swapped arcs (the rim corners) can only be named by one arc's own Fusion
  // end, which runs AGAINST the loop -- `regions.swapped` lists those pieces, read the other way round here. Absent
  // on every other template (each of their corners is named by a loop-order end), so nothing changes for them.
  const swapped = new Set(tpl.regions.swapped || []);
  return new Set((tpl.regions.miters || []).map(([src]) => {
    const isEnd = /:E$/.test(src) !== swapped.has(src.replace(/:[SE]$/, ''));
    const p = primOf(src.replace(/^proj_/, '').replace(/:[SE]$/, ''));
    return p == null ? null : (isEnd ? p : p - 1 + n) % n;
  }).filter((i) => i != null));
}

/**
 * Pure: frame definition + record + board size (inches) -> the cut profile,
 * or null when there is no frame. Board coordinates are the editor's own
 * (origin top-left, y down, inches).
 */
export function frameCutProfile(defs, record, { widthIn, heightIn }) {
  if (!record || !record.templateId) return null;
  const tpl = (defs.templates || []).find((t) => t.id === record.templateId);
  if (!tpl) return null;
  const bbo = _param(tpl, record, 'boundingboxoffset') ?? 0;
  const ft = _param(tpl, record, 'frame_thickness') ?? 0;
  const region = { x: bbo, y: bbo, w: widthIn - 2 * bbo, h: heightIn - 2 * bbo };
  const fit = frameFit(widthIn, heightIn, ft, bbo);
  let shapeParams = _shapeParams(tpl, region, record);
  // T6 TAB TOP: a preset whose drawn frame obeys the thickness rule (frame-handles.js FRAME_CLAMPED_PRESETS);
  // every other template is drawn exactly as before.
  if (fit.ok && FRAME_CLAMPED_PRESETS.includes(tpl.silhouettePreset)) shapeParams = clampToFrameRanges(tpl, region, shapeParams, ft);
  const sil = generateSilhouette(region, { preset: tpl.silhouettePreset, params: shapeParams });
  // T10 ARCHED HOURGLASS: the first template with a genuine (non-tangent) corner between a LINE and an ARC --
  // every corner a template declares via `regions.miters` is an EXPECTED real angle, so outlineDefects' own
  // universal "an arc-involving joint must be tangent" guard (built to catch an ACCIDENTAL break in a tangent
  // CHAIN, like the shoulder/waist/hip arcs, which never involves a declared corner) is filtered here at exactly
  // those declared corners. T84 item 6: `frameContourSilhouette` (contour-from-frame.js) needs the exact same
  // exemption for the SAME reason -- declaredMiterJointIndices below is the one declared source both now call,
  // so they can never drift apart again the way they already had (contour-from-frame.js's own corner list was
  // collapse-only, which a template with no tangent chain at all -- T16/T17 -- never triggers). A no-op for
  // every pre-T10 template: their own corners are always line-line, already exempt inside outlineDefects itself.
  const n = sil.primitives.length;
  const cornerIndices = declaredMiterJointIndices(tpl, n);
  const defects = outlineDefects(sil.primitives).filter((d) => !(d.kind === 'notTangent' && cornerIndices.has(d.index)));
  return {
    // F27 item 2 arc pull: `shapeParams` = the params the outline was generated FROM (the arc grips re-solve over them)
    templateId: tpl.id, name: tpl.name, region, primitives: sil.primitives, params: sil.params, shapeParams,
    pathD: primitivesToPathD(sil.primitives), polygon: sampleOutline(sil.primitives),
    defects, fit,
  };
}

/**
 * FB-APP S3 (F7), exact since F8: the frame's inner edge is the TRUE inward
 * offset of the cut profile by frame_thickness (editor/outline-offset.js):
 * lines shifted along their normal, arcs concentric at r -/+ t, re-joined at
 * the joints, i.e. the same operation Fusion's Offset performs. Same primitive
 * count/order as the outline (a collapsed piece stays as a zero-length
 * placeholder), so outline and inner edge pair by index. The guard runs on the
 * real pieces; a merged corner is legitimately not tangent. No inner edge
 * when the frame does not fit (the declared fit rule): the offset is then
 * undefined (Fusion's own flips outside the board, e.g. T1 5.51x1.97).
 */
/** The presets whose sidebar warns when a corner has no true mitre (frameCornersWithoutMitre). Only T21 / T22 so far:
 *  MEASURED 2026-12-26, the same check also fires on Templates 14 (8x8, 12x8) and 16 (12x8) at their defaults --
 *  adding them is a separate call (their boards' warning line would change). */
export const NO_MITRE_WARNING_PRESETS = Object.freeze(['spade', 'diamond']);

/** T21/T22 (advisor 2026-12-26, detection only): the outline joints where, at the record's frame thickness, the
 *  two bars' inner edges never meet -- no true mitre there (outline-offset.js offsetCornersWithoutIntersection).
 *  [] with no frame, a broken outline, a board the frame does not fit, or a preset not in NO_MITRE_WARNING_PRESETS.
 *  The sidebar's warning line reads it. */
export function frameCornersWithoutMitre(defs, record, board) {
  const tpl = defs.templates.find((t) => t.id === record.templateId);
  if (!tpl || !NO_MITRE_WARNING_PRESETS.includes(tpl.silhouettePreset)) return [];
  const prof = frameCutProfile(defs, record, board);
  if (!prof || prof.defects.length || !prof.fit.ok) return [];
  return offsetCornersWithoutIntersection(prof.primitives, _param(tpl, record, 'frame_thickness') ?? 0);
}

export function frameInnerProfile(defs, record, board) {
  const prof = frameCutProfile(defs, record, board);
  if (!prof || !prof.fit.ok) return null;
  const tpl = defs.templates.find((t) => t.id === record.templateId);
  const primitives = offsetOutlineInward(prof.primitives, _param(tpl, record, 'frame_thickness') ?? 0);
  const real = primitives.filter((p) => !p.collapsed);
  return { primitives, defects: outlineDefects(real, { requireTangency: false }) };
}

/**
 * Bars Off (Fred 2026-11-23): the frame's BARS -- the inner edge every consumer that DRAWS or BUILDS the wood reads
 * (the 3D bars, the 2D wood band / inner edge / miters, the SVG download, the joint markers and blank widths) --
 * or null when the record's bars are off (core/frame-bars.js frameBarsOn) or there is no valid inner edge. The
 * board's outline (frameCutProfile, the panel trim) never depends on it. The shape checks (Generate, the drag
 * stops, the template icons) keep reading frameInnerProfile itself, so switching the bars back on always finds
 * buildable bars.
 */
export function frameBarsProfile(defs, record, board) {
  if (!frameBarsOn(record)) return null;
  return frameInnerProfile(defs, record, board);
}

/** Everything the 3D preview needs (core/preview/frame-mesh.js), or null
 *  when there is no frame or the outline fails the guard. */
/** F22: the panel's trim outline = the frame outline offset OUTWARD by the record's panel lip (the F8 true offset,
 *  negative distance; a corner arc that collapses merges into a corner), or null when the lip is 0 (the panel is
 *  trimmed on the outline itself, exactly as before). */
export function panelTrimPrimitives(prof, record) {
  const lip = Number(record && record.panelLip) || 0;
  if (!prof || !(lip > 0)) return null;
  return offsetOutlineInward(prof.primitives, -lip).filter((p) => !p.collapsed);
}

export function frameSolidSpec(defs, record, board) {
  const prof = frameCutProfile(defs, record, board);
  if (!prof || prof.defects.length) return null;
  const inner = prof.fit.ok ? frameBarsProfile(defs, record, board) : null;
  const innerOk = inner && !inner.defects.length && inner.primitives.length === prof.primitives.length;
  const tpl = (defs.templates || []).find((t) => t.id === prof.templateId);
  const ft = _param(tpl, record, 'frame_thickness') ?? 0;
  return {
    ...(frameBarsOn(record) ? {} : { bars: false }), // Bars Off: no main bars (inner null) AND no window bars (frame-mesh.js)
    outline: sampleOutline(prof.primitives),
    inner: innerOk ? sampleOutline(inner.primitives) : null,
    outerPrimitives: prof.primitives,
    innerPrimitives: innerOk ? inner.primitives : null,
    panelPrimitives: panelTrimPrimitives(prof, record), // F22: null = trimmed on the outline
    insetWindow: insetWindowGeometry(record, ft, record.panelLip, board.widthIn, board.heightIn), // T82 item 2/5, null when off/invalid
    // T23 (a split-rule template only -- every other spec is exactly what it was): the cut mitres, shown on the 3D bars
    // as seams (frame-mesh.js miterSeamArrays), so the 3D shows the same pieces the 2D does
    ...(innerOk && frameSplitRule(tpl) ? { miterSeams: frameVisibleMiters(tpl, record, prof.primitives, inner.primitives).map((m) => ({ outer: m.outer, inner: m.inner })) } : {}),
    frameBottomZ: record.frameBottomZ,
    // H8 (Fred: "make frame colour a bit different than board, tiny bit"):
    // the frame's own declared colour, not the board's raw wood colour —
    // the SAME frameColorFor() the 2D band below calls, so both surfaces
    // read the identical declared table (color-utils.js's own FRAME_COLORS).
    color: defs.appearance?.previewColors?.[record.appearance]
      ? frameColorFor(record.appearance, defs.appearance.previewColors[record.appearance])
      : null,
  };
}

/** The travel direction at the start (`atEnd` false) or end (`atEnd` true) of a primitive -- a line's own fixed
 *  direction, or an arc's tangent there (outline-offset.js's own `_tangent`, re-derived here: a pure geometry
 *  helper, no reason to import across that module's own boundary for one small function). */
function _travelDir(p, atEnd) {
  if (p.type === 'L') { const dx = p.p1.x - p.p0.x, dy = p.p1.y - p.p0.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; }
  const th = atEnd ? p.theta1 + p.dTheta : p.theta1, s = p.dTheta > 0 ? 1 : -1;
  return { x: -Math.sin(th) * s, y: Math.cos(th) * s };
}
const _primStart = (p) => (p.type === 'L' ? { ...p.p0 } : { x: p.cx + p.rx * Math.cos(p.theta1), y: p.cy + p.ry * Math.sin(p.theta1) });

/**
 * F8 (Fred: "see the frame thickness and miter lines in the editor"): the
 * frame's miters join each OUTER corner of the cut profile to the matching
 * INNER corner. Corners are the joints where two pieces meet at a genuine
 * angle (every bounding-box corner, straight-to-straight or -- Template 10's
 * own arch -- straight-to-ARC: its own tangent direction there decides it,
 * not just "both lines"); a smooth tangent continuation (the shoulder/waist/
 * hip arc chain) is not a corner. Outline and inner edge share the same
 * primitive topology, so the same index pairs them.
 */
export function frameMiters(outerPrims, innerPrims) {
  if (!innerPrims || innerPrims.length !== outerPrims.length) return [];
  const n = outerPrims.length, out = [];
  for (let i = 0; i < n; i++) {
    const aIdx = (i - 1 + n) % n, a = outerPrims[aIdx], b = outerPrims[i];
    const ta = _travelDir(a, true), tb = _travelDir(b, false);
    if (ta.x * tb.x + ta.y * tb.y > 0.999) continue; // tangent: not a corner
    out.push({ outer: _primStart(b), inner: _primStart(innerPrims[i]), aIdx, bIdx: i });
  }
  return out;
}

/**
 * F31 item 2c (Fred: "on the Flask the side can sometimes be one piece, I'd want a manual
 * toggle"): `tpl`'s own declared joinable joints (template_data.py `regions.joinable`, T14/T15/
 * T16/T17), each as `{id, mirror, anchor, joined}` -- `anchor` is the SAME outer corner point
 * `frameMiters()` itself computes for that joint, so a marker always sits exactly on the drawn
 * corner, never a second independently-computed point that could drift from it.
 *
 * The joint's own `bars` pair (its two bar names) locates WHICH of frameMiters()'s own corners is
 * theirs: a corner's `bIdx` is the travel-order index of whichever bar STARTS there (frameMiters'
 * own `b = outerPrims[i]`), i.e. whichever of the two joined bars' own curves sits at the HIGHER
 * `regions.outline` position (bars are travel-adjacent, so the later one always starts exactly
 * where the earlier one ends). MEASURED, not assumed: `j.miterSource`'s own bare outline id was
 * tried here first and gave the WRONG corner for T14's pinchR (it encodes which Fusion :S/:E
 * endpoint the physical point lands on -- the CCW-arc-swap convention from p02_02_loop.py's own
 * docstring -- a completely different, unrelated numbering from frameMiters()'s own JS-side
 * travel-order `bIdx`; the two conventions do not correspond). Caught by the mirror-symmetry test
 * in tests/frame-join-markers.test.js, not assumed correct from code review alone.
 *
 * None of this session's own declared joinable joints sit at the outline's own wrap boundary
 * (between the last and first bar) -- `Math.max` of the two bars' own outline indices would pick
 * the wrong one there (frameMiters' own `aIdx = (i-1+n)%n` wraps, `Math.max` does not); flagged
 * here rather than handled, since no current declaration needs it.
 *
 * `joined` reads straight off `joinedIds` (the record's own `joinedMiters`) -- pure, no DOM; the
 * Frame-tab-only gate and the actual tap-to-toggle live in the two callers (this file's own draw
 * loop, main/frame-panel.js's own hit-test), the same split frameHandles()/`_hitFrameHandle`
 * already uses.
 */
export function frameJoinMarkers(tpl, outerPrims, innerPrims, joinedIds) {
  const joinable = tpl?.regions?.joinable || [];
  if (!joinable.length || !innerPrims || innerPrims.length !== outerPrims.length) return [];
  const miters = frameMiters(outerPrims, innerPrims);
  const outline = tpl.regions.outline || [];
  const barCurves = new Map((tpl.regions.bars || []).map((b) => [b.name, b.curves || []]));
  const joined = new Set(joinedIds || []);
  const out = [];
  for (const j of joinable) {
    const bIdx = _joinBIdx(j, outline, barCurves, outerPrims.length);
    if (bIdx < 0) continue; // a declared bar name this template no longer has
    const m = miters.find((q) => q.bIdx === bIdx);
    if (!m) continue; // the corner isn't currently a real miter (e.g. a degenerate/collapsed corner
    // at an extreme handle value) -- no marker there
    out.push({ id: j.id, mirror: j.mirror, anchor: m.outer, joined: joined.has(j.id) });
  }
  return out;
}

const _primEnd = (p) => (p.type === 'L' ? { ...p.p1 } : { x: p.cx + p.rx * Math.cos(p.theta1 + p.dTheta), y: p.cy + p.ry * Math.sin(p.theta1 + p.dTheta) });

/** The travel-order index of the primitive that STARTS at joinable joint `j` (frameMiters' own `bIdx`), -1 when one
 *  of its bars is gone. Its two bars are travel-adjacent: the later one's first curve. T23 GOBLET: a joint at the
 *  loop's wrap (the last bar meeting the first) is the first bar's index 0 -- `Math.max` of the two (the rule before,
 *  identical for every joint not at the wrap, i.e. every joint Templates 14-17 declare) would pick the last. */
function _joinBIdx(j, outline, barCurves, n) {
  const [a, b] = (j.bars || []).map((name) => (barCurves.get(name) || []).map((c) => outline.indexOf(c)));
  if (!a || !b || !a.length || !b.length || [...a, ...b].some((i) => i < 0)) return -1;
  const aEnd = Math.max(...a), bStart = Math.min(...b);
  if (bStart === (aEnd + 1) % n) return bStart;
  return Math.max(aEnd, ...b);
}

/**
 * T23 GOBLET -- THE SPLIT RULE, declared once (template_data.py `regions.splitRule`, fb_engine/goblet_geometry.py
 * SPLIT_TURN_DEG / STOCK_WIDTHS_IN) and carried ONLY by the templates that declare it (null for every other one, whose
 * joints stay exactly as the record says): a bend is MITRED when its turn is over `turnDeg`, OR when the joined piece
 * would not fit the widest stock board; otherwise its two bars are ONE piece.
 */
export const frameSplitRule = (tpl) => tpl?.regions?.splitRule || null;

/** The stock board a piece `widthIn` wide is cut from: the narrowest declared board it fits, or null (none). */
export function stockBoardFor(widthIn, stockWidthsIn) {
  const fits = [...(stockWidthsIn || [])].sort((a, b) => a - b).find((w) => widthIn <= w + 1e-9);
  return fits ?? null;
}

/** The width of the narrowest straight board a set of points fits on (the minimum-width bounding rectangle: the
 *  smallest, over the convex hull's edges, of the hull's extent perpendicular to that edge). */
export function minStockWidthIn(points) {
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  if (pts.length < 3) return 0;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  let best = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-12) continue;
    let far = 0;
    for (const p of hull) far = Math.max(far, Math.abs(cross(a, b, p)) / len);
    best = Math.min(best, far);
  }
  return Number.isFinite(best) ? best : 0;
}

/** Every joinable joint of `tpl` on this outline: `{ id, mirror, bIdx, turnDeg, corner }` (`corner`: frameMiters finds
 *  a real angle there; `turnDeg`: the unsigned turn between the two pieces' travel directions). */
function _joinGeometry(tpl, outerPrims, innerPrims) {
  const n = outerPrims.length, outline = tpl.regions.outline || [];
  const barCurves = new Map((tpl.regions.bars || []).map((b) => [b.name, b.curves || []]));
  const corners = new Set(frameMiters(outerPrims, innerPrims).map((m) => m.bIdx));
  return (tpl.regions.joinable || []).map((j) => {
    const bIdx = _joinBIdx(j, outline, barCurves, n);
    if (bIdx < 0) return null;
    const a = _travelDir(outerPrims[(bIdx - 1 + n) % n], true), b = _travelDir(outerPrims[bIdx], false);
    const turnDeg = Math.abs((Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) * 180) / Math.PI);
    return { id: j.id, mirror: j.mirror, bIdx, turnDeg, corner: corners.has(bIdx) };
  }).filter(Boolean);
}

/** The pieces the outline is cut into when the mitres at `cutIdx` (bIdx values) are cut: runs of primitive indices,
 *  each starting at a cut, in travel order (one run of every primitive when nothing is cut: a closed ring). */
function _pieceRuns(n, cutIdx) {
  const cuts = [...new Set(cutIdx)].sort((a, b) => a - b);
  if (!cuts.length) return [Array.from({ length: n }, (_, i) => i)];
  return cuts.map((c, k) => {
    const next = cuts[(k + 1) % cuts.length], run = [];
    for (let i = c; run.length === 0 || i !== next; i = (i + 1) % n) run.push(i);
    return run;
  });
}

/** A run's outline (outer + inner edge, densely sampled, both ends included) and the board width it needs. */
function _runWidth(run, outerPrims, innerPrims) {
  const pts = [];
  for (const i of run) {
    for (const prims of [outerPrims, innerPrims]) {
      const p = prims[i];
      if (!p || p.collapsed) continue;
      pts.push(...sampleOutline([p], 24), _primEnd(p));
    }
  }
  return minStockWidthIn(pts);
}

/** The cut mitres (bIdx) for a joined-id set: every real corner except the joined joints. */
function _cutIdx(tpl, outerPrims, innerPrims, joinedIds) {
  const joined = new Set(joinedIds || []);
  const joinedIdx = new Set(_joinGeometry(tpl, outerPrims, innerPrims).filter((g) => joined.has(g.id)).map((g) => g.bIdx));
  return frameMiters(outerPrims, innerPrims).map((m) => m.bIdx).filter((i) => !joinedIdx.has(i));
}

/**
 * THE SPLIT RULE's default joined set for this outline (joint ids, in declared order), or null when `tpl` declares no
 * rule. Start: every joint whose turn is over `turnDeg` is cut; then, while a piece is wider than the widest stock
 * board, cut its sharpest still-joined bend and that bend's mirror (the frame stays symmetric).
 */
export function ruleJoinedMiters(tpl, outerPrims, innerPrims) {
  const rule = frameSplitRule(tpl);
  if (!rule || !innerPrims || innerPrims.length !== outerPrims.length) return null;
  const geo = _joinGeometry(tpl, outerPrims, innerPrims).filter((g) => g.corner);
  const byId = new Map(geo.map((g) => [g.id, g]));
  const widest = Math.max(...(rule.stockWidthsIn || [Infinity]));
  const joined = new Set(geo.filter((g) => g.turnDeg <= rule.turnDeg).map((g) => g.id));
  for (let guard = 0; guard <= geo.length; guard++) {
    const runs = _pieceRuns(outerPrims.length, _cutIdx(tpl, outerPrims, innerPrims, [...joined]));
    let changed = false;
    for (const run of runs) {
      if (_runWidth(run, outerPrims, innerPrims) <= widest + 1e-9) continue;
      const inside = geo.filter((g) => joined.has(g.id) && run.indexOf(g.bIdx) > 0);
      if (!inside.length) continue; // nothing left to cut in it: it stays too wide (the label says so)
      const bend = inside.reduce((m, g) => (g.turnDeg > m.turnDeg ? g : m));
      joined.delete(bend.id);
      if (bend.mirror && byId.has(bend.mirror)) joined.delete(bend.mirror);
      changed = true;
      break;
    }
    if (!changed) break;
  }
  return (tpl.regions.joinable || []).map((j) => j.id).filter((id) => joined.has(id));
}

/** The joined joints a record builds with on this outline. A template WITHOUT a split rule: the record's own
 *  `joinedMiters`, exactly as before. WITH one: the rule's default, each joint the user toggled by hand
 *  (`record.joinOverrides[id]`: true joined / false cut) kept as they set it -- so moving a handle re-runs the rule
 *  for every other joint, never for one they chose. */
export function joinedMitersFor(tpl, record, outerPrims, innerPrims) {
  if (!frameSplitRule(tpl)) return [...(record?.joinedMiters || [])];
  const rule = new Set(ruleJoinedMiters(tpl, outerPrims, innerPrims) || []);
  const hand = record?.joinOverrides || {};
  return (tpl.regions.joinable || []).map((j) => j.id).filter((id) => (id in hand ? !!hand[id] : rule.has(id)));
}

/** joinedMitersFor on the record's own outline at `board` (the Send payload, the panel line, the joint markers). */
export function effectiveJoinedMiters(defs, record, board) {
  const tpl = (defs.templates || []).find((t) => t.id === record?.templateId);
  if (!tpl || !frameSplitRule(tpl)) return [...(record?.joinedMiters || [])];
  const prof = frameCutProfile(defs, record, board);
  const inner = prof && !prof.defects.length ? frameInnerProfile(defs, record, board) : null;
  if (!inner || inner.primitives.length !== prof.primitives.length) {
    const hand = record?.joinOverrides || {};
    return Object.keys(hand).filter((id) => hand[id]);
  }
  return joinedMitersFor(tpl, record, prof.primitives, inner.primitives);
}

/** The mitre lines DRAWN / BUILT for a record: every corner (frameMiters), minus the joined ones on a template that
 *  carries the split rule. A template without the rule draws every corner exactly as before. */
export function frameVisibleMiters(tpl, record, outerPrims, innerPrims) {
  const miters = frameMiters(outerPrims, innerPrims);
  if (!frameSplitRule(tpl)) return miters;
  const cut = new Set(_cutIdx(tpl, outerPrims, innerPrims, joinedMitersFor(tpl, record, outerPrims, innerPrims)));
  return miters.filter((m) => cut.has(m.bIdx));
}

/**
 * The pieces of wood a split-rule template is cut into, in travel order: `{ prims, names, widthIn, stockIn }` --
 * `names` its outline pieces (seedMap ids), `widthIn` the narrowest straight board it fits on (outer + inner edge),
 * `stockIn` the narrowest declared stock board that holds it (null: wider than every board). [] without the rule.
 */
export function framePieces(tpl, record, outerPrims, innerPrims) {
  const rule = frameSplitRule(tpl);
  if (!rule || !innerPrims || innerPrims.length !== outerPrims.length) return [];
  const runs = _pieceRuns(outerPrims.length, _cutIdx(tpl, outerPrims, innerPrims, joinedMitersFor(tpl, record, outerPrims, innerPrims)));
  const nameOf = new Map((tpl.seedMap || []).map((e) => [e.prim, e.id]));
  return runs.map((run) => {
    const widthIn = _runWidth(run, outerPrims, innerPrims);
    return { prims: run, names: run.map((i) => nameOf.get(i) ?? String(i)), widthIn, stockIn: stockBoardFor(widthIn, rule.stockWidthsIn) };
  });
}

/**
 * F31 item 2c (the advisor's own ruling, 2026-10-03): the straight stock width a JOINED piece
 * needs to be cut in one, in inches -- "the width of the narrowest straight rectangle that
 * contains the merged piece's outline (outer + inner edge), measured perpendicular to the piece's
 * long axis (the chord from one end miter to the other)". `joinId` is one of `tpl`'s own declared
 * `regions.joinable` ids; `null` when it isn't found or the inner profile isn't usable (same
 * "nothing to measure" contract frameJoinMarkers' own callers already expect).
 *
 * The merged piece's own primitives are `outerPrims`/`innerPrims` sliced from the LOWER to the
 * HIGHER of its two bars' own outline indices (travel-adjacent, same derivation frameJoinMarkers
 * uses and for the same reason: a declared `miterSource`'s bare id is the WRONG convention here,
 * see that function's own doc comment) -- the chord runs from the first piece's own outer START to
 * the last piece's own outer END, and every outer+inner point (densely sampled, not just the
 * primitives' own endpoints, since an arc's own bulge can extend past them) is projected onto the
 * chord's own PERPENDICULAR axis; the width is that projection's own (max - min).
 */
export function blankWidthIn(tpl, outerPrims, innerPrims, joinId) {
  const j = (tpl?.regions?.joinable || []).find((q) => q.id === joinId);
  if (!j || !innerPrims || innerPrims.length !== outerPrims.length) return null;
  const outline = tpl.regions.outline || [];
  const barCurves = new Map((tpl.regions.bars || []).map((b) => [b.name, b.curves || []]));
  const idxs = [];
  for (const name of j.bars || []) for (const c of barCurves.get(name) || []) idxs.push(outline.indexOf(c));
  if (!idxs.length || idxs.some((i) => i < 0)) return null;
  const lo = Math.min(...idxs), hi = Math.max(...idxs);
  const outerSlice = outerPrims.slice(lo, hi + 1);
  const innerSlice = innerPrims.slice(lo, hi + 1);
  if (!outerSlice.length) return null;

  const p0 = _primStart(outerSlice[0]);
  const p1 = _primEnd(outerSlice[outerSlice.length - 1]);
  const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
  const nx = dy / len, ny = -dx / len; // the chord's own perpendicular unit vector

  const pts = [...sampleOutline(outerSlice, 24), _primEnd(outerSlice[outerSlice.length - 1]),
    ...sampleOutline(innerSlice, 24), _primEnd(innerSlice[innerSlice.length - 1])];
  let projMin = Infinity, projMax = -Infinity;
  for (const p of pts) {
    const proj = (p.x - p0.x) * nx + (p.y - p0.y) * ny;
    if (proj < projMin) projMin = proj;
    if (proj > projMax) projMax = proj;
  }
  return projMax - projMin;
}

/** The advisor's own display rule: `blankWidthIn`'s result, rounded to the nearest 1/16 in and
 *  formatted the way a woodworker reads a tape measure ("1 1/16 in", "3/4 in", "2 in" -- never a
 *  decimal, never an unreduced fraction). `null`/non-finite input -> `null` (the caller decides
 *  whether to show anything at all). */
export function formatBlankWidthIn(widthIn) {
  if (!Number.isFinite(widthIn)) return null;
  const sixteenths = Math.round(widthIn * 16);
  const whole = Math.floor(sixteenths / 16);
  const rem = sixteenths % 16;
  if (rem === 0) return `${whole} in`;
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(rem, 16);
  const frac = `${rem / g}/${16 / g}`;
  return whole > 0 ? `${whole} ${frac} in` : `${frac} in`;
}

// H23 item 39 (Fred's own correction mid-task: "a hooked tip is SHORT GRAIN -- fibres across a
// thin tip, it snaps. Size the margin so a tip is never thin, not just 'miter inside the wood'"):
// a miter's own corner legitimately touches its 2 bordering primitives EXACTLY at the vertex (the
// shared endpoint) -- MEASURED (H23 item 39 sweep, all 13 templates): excluding by the MITER's own
// t-fraction near the vertex is the WRONG exclusion, because distance-to-the-adjacent-primitive
// grows roughly linearly with t purely from the corner's own angle (every ordinary corner reads as
// "thin" a hair off its own vertex) -- every template false-failed at every tested margin. The
// right exclusion is keyed to the PRIMITIVE's own arc-length from ITS endpoint: a sample's nearest
// point (footOnPrimitive) on one of the corner's own 2 bordering primitives is EXPECTED to sit near
// that primitive's own end only when it's actually near it; item 38's own finding (T7's eave) is a
// miter re-approaching a FARTHER-OUT part of its own bordering arc, which this does not exclude.
// Both the exclusion radius and the margin floor are declared as a FRACTION of frame_thickness
// `t` (not a fixed inch value) -- the inner-corner offset, and so the miter's own length, scales
// with `t`, and so must the "near the vertex, that's expected" zone and the "that's too thin" zone
// scale with it too, or either one misfires at a frame_thickness far from whatever it was tuned
// against. MEASURED (item 39 sweep, all 13 templates, t=0.75): 0.2 clears every healthy corner's
// own expected near-vertex region with room to spare; see WORK-LOG for the per-template numbers.
export const MITER_CORNER_EXCLUDE_T_FRAC = 0.2;
const MITER_MARGIN_SAMPLES = 40;

// The margin floor itself, also a fraction of `t`. MEASURED (H23 item 39 sweep, all 13 templates,
// 1000 raw Generate draws each x 3 board sizes): every template's own DEFAULT passes with real
// room to spare (T7's own tightest default -- its eave, the corner item 38 already found fragile
// -- sits at 0.054-0.071 of t depending on frame_thickness; every other template's default clears
// 0.14+). 0.04 sits safely under even T7's own tightest default while still rejecting a literal
// re-crossing (0) and near-zero grazes. At this floor, raw (ungated) Generate draws pass ~98-100%
// of the time for every template except T7 (T7: 38.6% at 6x9, ~4% at 7x9/9x12 -- its eave stays
// close to this edge for almost any seed, not just a rare unlucky one; see WORK-LOG for the full
// numbers and GENERATE_MAX_ATTEMPTS' own retry-budget measurement in frame-handles.js).
export const MIN_MITER_MARGIN_T_FRAC = 0.04;

/**
 * The clearance from miter `m` (frameMiters' own `{outer, inner, aIdx, bIdx}`) to the REST of the
 * outer boundary `outerPrims`, sampled along the miter's own length -- the minimum distance from
 * any sampled point to any outer primitive, excluding (for the corner's own 2 bordering
 * primitives only) any sample whose nearest point on that primitive is itself within
 * `cornerExcludeIn` of the shared vertex (see MITER_CORNER_EXCLUDE_T_FRAC above). A literal
 * re-crossing reads as 0 (included for free, not a separate test); a near-graze reads as a small
 * positive number -- the short-grain sliver Fred's correction is about, which a pure crossing
 * test would miss. `cornerExcludeIn` is an absolute distance (the caller derives it from the
 * record's own frame_thickness: `t * MITER_CORNER_EXCLUDE_T_FRAC`) so this stays unit-agnostic,
 * same convention as every other piece of this file that takes `t` pre-resolved (frameFit etc).
 */
export function miterTipMargin(outerPrims, m, cornerExcludeIn, samples = MITER_MARGIN_SAMPLES) {
  const { outer: s0, inner: s1 } = m;
  let best = Infinity;
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const pt = { x: s0.x + (s1.x - s0.x) * f, y: s0.y + (s1.y - s0.y) * f };
    outerPrims.forEach((p, idx) => {
      if (idx === m.aIdx || idx === m.bIdx) {
        const foot = footOnPrimitive(pt, p);
        if (Math.hypot(foot.x - m.outer.x, foot.y - m.outer.y) < cornerExcludeIn) return;
      }
      best = Math.min(best, distToPrimitive(pt, p));
    });
  }
  return best;
}

/**
 * H23 item 39 (Fred-approved guard, "hooked tips are bad for wood grain" -- one declared rule for
 * every template, not a T7 patch): every miter's own straight line (outer corner -> inner corner)
 * must keep at least `minMargin` of clearance from the rest of the outer boundary along its whole
 * length (miterTipMargin), not merely never cross it outright. `miters` is
 * `frameMiters(outerPrims, innerPrims)`'s own output -- reuses the app's existing corner geometry
 * rather than re-deriving it. `t` = the record's own resolved frame_thickness (both the margin
 * floor and the corner's own exclusion radius are fractions of it -- see above).
 */
export function miterStaysInsideWood(outerPrims, miters, t, minMarginTFrac = MIN_MITER_MARGIN_T_FRAC) {
  const cornerExcludeIn = t * MITER_CORNER_EXCLUDE_T_FRAC;
  return miters.every((m) => miterTipMargin(outerPrims, m, cornerExcludeIn) >= t * minMarginTFrac);
}

/**
 * H23 item 63 (Fred-approved guard, 2026-10-03: "stop before undercut"): an outline arc sweeping a
 * half-circle or more is an undercut (a keyhole notch). Fusion's own build refuses it (p02_11's
 * REFLEX ARC check) -- MEASURED: the 22 REFLEX cases of item 61's matrix were the app's OWN outline
 * sweeping 183-291 deg at a handle's range end, not a solver branch flip. One declared rule, read by
 * both Generate and the drag-stop.
 */
export function outlineHasUndercut(outerPrims) {
  return outerPrims.some((p) => p.type === 'A' && Math.abs(p.dTheta) >= Math.PI);
}

let _provider = null;
/** `fn() -> { defs, record }`, registered by the app (main/frame-panel.js),
 *  so this editor module never imports app state directly. */
export function setFrameProfileProvider(fn) { _provider = fn; }

let _clearHandler = null;
/** H20 item 3: `fn()` resets the frame record to "None" (with its own
 *  pushFrameHistory() undo step) and re-syncs the Frame panel — same
 *  provider pattern as setFrameProfileProvider, registered by
 *  main/frame-panel.js, so Clear (editor/tools/action-tools.js) can reset
 *  whichever tab is active without this module importing app state. */
export function setFrameClearHandler(fn) { _clearHandler = fn; }
export function clearFrame() { if (_clearHandler) _clearHandler(); }

/** F21: the frame as the contour-from-frame consumers need it: `{ defs, record, board }`, or null. */
export function frameContext(editor) {
  const spec = _provider ? _provider() : null;
  return spec && editor ? { ...spec, board: { widthIn: editor._mW, heightIn: editor._mH } } : null;
}

/** F21: called after every frame (re)draw (a template / handle / Trim offset / thickness change all redraw),
 *  so something linked to the frame (the Shape Lattice's offset-from-frame contour) can follow it. */
const _drawnHooks = [];
export function onFrameProfileDrawn(fn) { if (!_drawnHooks.includes(fn)) _drawnHooks.push(fn); }

/**
 * (Re)draw the cut profile into `editor._bgLayer`. Called at the end of
 * sync3DBackground (which clears that layer) and whenever the frame record
 * changes. A profile that fails the outline guard is NOT drawn.
 */
export function drawFrameProfile(editor) {
  const out = _drawFrameProfile(editor);
  if (editor && editor._bgLayer) for (const fn of _drawnHooks) fn(editor);
  return out;
}

/** F35 item 56: the frame as flat vector parts for the SVG download -- the SAME profile, inner edge, wood colour and
 *  miters the canvas draws (_drawFrameProfile below), at full strength: { outlineD, innerD, wood, miters: [d], stroke }.
 *  null with no frame (template None) or a profile with defects. */
export function frameVectorParts(editor) {
  const spec = _provider ? _provider() : null;
  if (!spec || !editor) return null;
  const board = { widthIn: editor._mW, heightIn: editor._mH };
  const prof = frameCutProfile(spec.defs, spec.record, board);
  if (!prof || prof.defects.length) return null;
  const inner = prof.fit.ok ? frameBarsProfile(spec.defs, spec.record, board) : null; // Bars Off: the outline alone
  const ok = !!inner && !inner.defects.length && inner.primitives.length === prof.primitives.length;
  const wood = frameColorFor(spec.record.appearance, spec.defs.appearance?.previewColors?.[spec.record.appearance] || '#d9c9a3');
  const tpl = (spec.defs.templates || []).find((t) => t.id === prof.templateId);
  return {
    outlineD: prof.pathD, innerD: ok ? primitivesToPathD(inner.primitives) : null, wood, stroke: FRAME_OUTLINE_COLOR,
    // T23: a split-rule template's joined joints have no cut, so no line (frameVisibleMiters = frameMiters for every other)
    miters: ok ? frameVisibleMiters(tpl, spec.record, prof.primitives, inner.primitives).map((m) => `M${m.outer.x} ${m.outer.y} L${m.inner.x} ${m.inner.y}`) : [],
  };
}

/** T23: the Frame panel's piece line -- "6 pieces: rim 3 in board, 2 x bowl 3 in board, ..." (a mirrored pair once,
 *  counted; a piece name is its outline pieces without their side, joined by '+'). */
export function framePiecesText(pieces) {
  const groups = new Map();
  for (const pc of pieces) {
    const parts = [...new Set(pc.names.map((n) => n.replace(/_[RL]$/, '')))];
    // the left half runs the loop the other way: its mirror of "stem+flare" reads "flare+stem" -- the same piece
    const back = [...parts].reverse().join('+');
    const name = groups.has(`${back}|${pc.stockIn}`) ? back : parts.join('+');
    const key = `${name}|${pc.stockIn}`;
    groups.set(key, { name, stockIn: pc.stockIn, count: (groups.get(key)?.count || 0) + 1 });
  }
  const parts = [...groups.values()].map((g) => `${g.count > 1 ? `${g.count} x ` : ''}${g.name} `
    + (g.stockIn == null ? UI_LABELS.stockTooWide : `${g.stockIn} ${UI_LABELS.framePiecesBoard}`));
  return `${pieces.length} ${UI_LABELS.framePieces}: ${parts.join(', ')}.`;
}

/** T23: the piece labels' text height on the 2D board (inches). */
export const FRAME_PIECE_LABEL_SIZE = 0.3;
/** T23: a piece's label -- the stock board it is cut from (core/frame-labels.js words). */
export function stockBoardLabel(stockIn) {
  return stockIn == null ? UI_LABELS.stockTooWide : `${stockIn} ${UI_LABELS.stockBoardUnit}`;
}
/** Where a piece's label sits: halfway across the bar at the middle of its middle primitive (outer + inner / 2). */
function _pieceLabelPoint(pc, outerPrims, innerPrims) {
  const i = pc.prims[Math.floor((pc.prims.length - 1) / 2)];
  const mid = (p) => (p.type === 'L' ? { x: (p.p0.x + p.p1.x) / 2, y: (p.p0.y + p.p1.y) / 2 }
    : { x: p.cx + p.rx * Math.cos(p.theta1 + p.dTheta / 2), y: p.cy + p.ry * Math.sin(p.theta1 + p.dTheta / 2) });
  const a = mid(outerPrims[i]), b = mid(innerPrims[i]);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function _drawFrameProfile(editor) {
  if (!editor || !editor._bgLayer) return null;
  for (const id of [FRAME_PROFILE_GROUP_ID, FRAME_CUTAWAY_GROUP_ID]) {
    const old = editor._bgLayer.findOne ? editor._bgLayer.findOne('#' + id) : null;
    if (old) old.remove();
  }
  const spec = _provider ? _provider() : null;
  const prof = spec ? frameCutProfile(spec.defs, spec.record, { widthIn: editor._mW, heightIn: editor._mH }) : null;
  editor._frameProfile = prof && !prof.defects.length ? prof : null;
  _clipGrid(editor, editor._frameProfile);
  editor._frameOutlinePaths = []; // the frame outline guide's paths (editor-guides.js); empty with no frame
  if (!prof || prof.defects.length) return prof;
  editor._frameOutlinePaths.push(prof.pathD);
  const W = editor._mW, H = editor._mH;
  // Everything outside the profile is cut away: board rect minus the outline (even-odd) -- in its own
  // group, full strength in BOTH tabs (FRAME_CUTAWAY_GROUP_ID).
  const cut = editor._bgLayer.group().id(FRAME_CUTAWAY_GROUP_ID).attr('pointer-events', 'none');
  cut.path(`M0 0 H${W} V${H} H0 Z ${prof.pathD}`)
    .fill({ color: '#1f2933', opacity: 0.6 }).attr('fill-rule', 'evenodd').addClass('frame-cutaway');
  const g = editor._bgLayer.group().id(FRAME_PROFILE_GROUP_ID).attr('pointer-events', 'none');
  const fp = editorFocusOf(editor).frameProfile;
  if (fp !== 1) g.attr('opacity', fp); // the focus rule (setEditorFocus, EDITOR_TAB_FOCUS)
  // The frame itself: the band between the outline and its inner edge (the
  // frame thickness), tinted in the chosen wood, plus the inner edge and the
  // 4 miter lines. Same inner loop the 3D bars use (frameInnerProfile).
  // Bars Off: frameBarsProfile is null -- no wood band, inner edge, miters or joint markers; the outline and its
  // cutaway (above / below) stay, the board is still cut to the frame's shape.
  const inner = prof.fit.ok ? frameBarsProfile(spec.defs, spec.record, { widthIn: W, heightIn: H }) : null;
  if (inner && !inner.defects.length && inner.primitives.length === prof.primitives.length) {
    const innerD = primitivesToPathD(inner.primitives);
    // H8: frameColorFor() again — see frameSolidSpec's own identical call.
    const wood = frameColorFor(spec.record.appearance, spec.defs.appearance?.previewColors?.[spec.record.appearance] || '#d9c9a3');
    g.path(`${prof.pathD} ${innerD}`).fill({ color: wood, opacity: 0.45 }).attr('fill-rule', 'evenodd').addClass('frame-band');
    g.path(innerD).fill('none').stroke({ color: FRAME_OUTLINE_COLOR, width: 0.025 }).addClass('frame-inner-edge');
    editor._frameOutlinePaths.push(innerD);
    const tplM = (spec.defs.templates || []).find((t) => t.id === prof.templateId);
    // T23: a split-rule template's joined joints are one piece -- no mitre line there (every other template: all)
    for (const m of frameVisibleMiters(tplM, spec.record, prof.primitives, inner.primitives)) {
      g.path(`M${m.outer.x} ${m.outer.y} L${m.inner.x} ${m.inner.y}`).fill('none')
        .stroke({ color: FRAME_OUTLINE_COLOR, width: 0.025 }).addClass('frame-miter');
    }
    // T23: each piece labelled with the stock board it fits (framePieces; [] without a split rule)
    for (const pc of framePieces(tplM, spec.record, prof.primitives, inner.primitives)) {
      const at = _pieceLabelPoint(pc, prof.primitives, inner.primitives);
      g.text(stockBoardLabel(pc.stockIn)).font({ size: FRAME_PIECE_LABEL_SIZE, family: 'sans-serif', anchor: 'middle', weight: 'bold' })
        .fill(FRAME_OUTLINE_COLOR).center(at.x, at.y).addClass('frame-piece-label').attr('data-stock', String(pc.stockIn ?? 'none'));
    }
  }
  const lipPrims = panelTrimPrimitives(prof, spec.record); // F22: the panel lip, a subtle band outside the outline
  if (lipPrims) {
    g.path(`${primitivesToPathD(lipPrims)} ${prof.pathD}`).fill({ color: FRAME_OUTLINE_COLOR, opacity: 0.25 })
      .attr('fill-rule', 'evenodd').addClass('frame-panel-lip');
  }
  g.path(prof.pathD).fill('none').stroke({ color: FRAME_OUTLINE_COLOR, width: 0.04 }).addClass('frame-cut-profile');
  // T82 item 2: the inset window, drawn the same way the main frame's own band/cutaway already are -- outer
  // rect (band colour between outer and inner), inner edge, a dark cutaway for the hole itself. Shown on
  // both tabs (same as the main frame's own cutaway) since it affects the carved panel either way.
  const ftTpl = (spec.defs.templates || []).find((t) => t.id === prof.templateId);
  const ft = _param(ftTpl, spec.record, 'frame_thickness') ?? 0;
  const win = insetWindowGeometry(spec.record, ft, spec.record.panelLip, W, H);
  if (win) {
    const rectD = (r) => `M${r.x1} ${r.y1} H${r.x2} V${r.y2} H${r.x1} Z`;
    const wood = frameColorFor(spec.record.appearance, spec.defs.appearance?.previewColors?.[spec.record.appearance] || '#d9c9a3');
    g.path(`${rectD(win.outer)} ${rectD(win.inner)}`).fill({ color: wood, opacity: 0.45 })
      .attr('fill-rule', 'evenodd').addClass('inset-window-band');
    g.path(rectD(win.inner)).fill('none').stroke({ color: FRAME_OUTLINE_COLOR, width: 0.025 }).addClass('inset-window-inner-edge');
    editor._frameOutlinePaths.push(rectD(win.outer));
    cut.path(rectD(win.hole)).fill({ color: '#1f2933', opacity: 0.6 }).addClass('inset-window-cutaway');
    g.path(rectD(win.outer)).fill('none').stroke({ color: FRAME_OUTLINE_COLOR, width: 0.04 }).addClass('inset-window-outer-edge');
    // Fred: no visible marker at the window's own 4 drag corners (main/frame-panel.js's own
    // _wireWindowDrag already hit-tests them, it just never drew anything). Frame tab only, same gate
    // the shape handles use below -- the SAME declared HANDLE_KINDS look ('position': the app's white/
    // blue square) every other draggable handle in this app already uses, not a new convention.
    if (editor._editorTab === 'frame') {
      const o = win.outer;
      const winCorners = { x1y1: { x: o.x1, y: o.y1 }, x2y1: { x: o.x2, y: o.y1 }, x1y2: { x: o.x1, y: o.y2 }, x2y2: { x: o.x2, y: o.y2 } };
      for (const [key, anchor] of Object.entries(winCorners)) {
        const active = editor._windowHandleHover === key || editor._windowHandleDrag === key;
        const vis = handleKindVisual('position', FRAME_HANDLE_RADIUS, FRAME_OUTLINE_COLOR, active);
        drawParamHandle(g, vis, anchor.x, anchor.y, 0.03).addClass('inset-window-handle').attr('data-key', key);
      }
    }
  }
  // F9: the shape handles, in the Frame tab only (dragged through its shield, main/frame-panel.js).
  editor._frameHandles = [];
  editor._frameJoinMarkers = []; // F31 item 2c: reset here (not just inside the Frame-tab branch
  // below), same reason _frameHandles is -- an Artwork-tab redraw must never leave a STALE marker
  // list from the last time the Frame tab was open (MEASURED: it did, before this line existed).
  if (editor._editorTab === 'frame') {
    const tpl = (spec.defs.templates || []).find((t) => t.id === prof.templateId);
    editor._frameHandles = frameHandles(tpl, prof, _param(tpl, spec.record, 'frame_thickness') ?? 0);
    // T81 item 1 look, now in the Frame tab too (Fred: "How about highlighting the geometry it control"):
    // the hovered/held handle's own outline segment and its mirror, under the handles.
    const activeKey = editor._frameHandleDrag || editor._frameHandleHover;
    if (activeKey && tpl) {
      for (const i of controlledSegments(tpl.silhouettePreset, activeKey, prof.primitives.length)) {
        const d = primitiveToPathD(prof.primitives[i]); // OPEN, no closing Z (a chord would show)
        if (d) drawSegmentHighlight(g, d, FRAME_HANDLE_RADIUS * 1.2).addClass('frame-handle-highlight');
      }
    }
    for (const h of editor._frameHandles) {
      // T81 item 1: the SAME declared hover/press look Shape Lattice's own
      // param handles use (editor-transform-handles.js) -- frame-panel.js
      // sets _frameHandleHover/_frameHandleDrag from its own pointer wiring.
      // F27 item 2: drawn by its declared KIND (radius = accent dot ON its arc,
      // position = the app's white/blue square; the cursor shows the drag
      // direction), the ONE kind table the Shape Lattice reads too. F27 item 2
      // arc pull: a radius param's grip is its whole arc, both sides
      // (frame-panel.js hit-tests it); the dot marks it, and hovering either
      // arc lights both through the highlight above (the arc's only other cue).
      const active = editor._frameHandleHover === h.key || editor._frameHandleDrag === h.key;
      const vis = handleKindVisual(h.handleKind, FRAME_HANDLE_RADIUS, FRAME_OUTLINE_COLOR, active);
      drawParamHandle(g, vis, h.anchor.x, h.anchor.y, 0.03)
        .addClass('frame-handle').attr('data-key', h.key).attr('data-kind', h.handleKind || 'position');
    }
    // F31 item 2c (Fred: "the side can sometimes be one piece, I'd want a manual toggle"): one
    // round marker per declared joinable joint, tap (not drag) to toggle -- the Frame tab's own
    // existing round handle look (handleHoverVisual, same radius/hover-grow as a 'radius' param
    // handle), filled when JOINED, hollow (white fill, accent stroke) when SPLIT. Hit-tested by
    // main/frame-panel.js's own pointerdown wiring, same split frameHandles()/_hitFrameHandle uses.
    editor._frameJoinMarkers = inner && !inner.defects.length && inner.primitives.length === prof.primitives.length
      ? frameJoinMarkers(tpl, prof.primitives, inner.primitives, joinedMitersFor(tpl, spec.record, prof.primitives, inner.primitives))
      : [];
    for (const jm of editor._frameJoinMarkers) {
      const active = editor._frameJoinHover === jm.id;
      const idleFill = jm.joined ? HANDLE_HOVER_FILL : '#ffffff';
      const vis = handleHoverVisual(FRAME_HANDLE_RADIUS, idleFill, HANDLE_HOVER_FILL, active);
      g.circle(vis.radius * 2).center(jm.anchor.x, jm.anchor.y).fill(vis.fill).stroke({ color: vis.stroke, width: 0.03 })
        .addClass('frame-join-marker').attr('data-join-id', jm.id).attr('data-joined', String(jm.joined));
    }
  }
  return prof;
}

/** F7 (AMEND 1): the grid follows the outline, i.e. it is clipped to the
 *  cut profile (the cut-away has no grid). Removed again with no frame. */
function _clipGrid(editor, prof) {
  const layer = editor._gridLayer, draw = editor._draw;
  if (!layer || !draw || typeof layer.clipWith !== 'function') return;
  const old = draw.findOne ? draw.findOne('#' + FRAME_GRID_CLIP_ID) : null;
  if (old) old.remove();
  if (typeof layer.unclip === 'function') layer.unclip();
  const style = layer.node && layer.node.style;
  if (style) style.willChange = prof ? FRAME_GRID_CLIPPED_WILL_CHANGE : ''; // its own layer only while clipped (see the constant)
  if (!prof) return;
  const clip = draw.clip().id(FRAME_GRID_CLIP_ID);
  clip.path(prof.pathD);
  layer.clipWith(clip);
}

/** F7 (AMEND 1): snapping follows the outline. A snapped point that lands in
 *  the cut-away (no grid there) falls back to the raw point; inside the
 *  outline snapping is unchanged. */
export function frameSnapGate(editor, snapped, raw) {
  const prof = editor && editor._frameProfile;
  if (!prof || !snapped || snapped === raw) return snapped;
  return pointInPolygon(snapped.x, snapped.y, prof.polygon) ? snapped : raw;
}

/** F7 (AMEND 1): fit-to-view frames the outline, not the stock rectangle. */
export function frameFitRegion(editor) {
  return (editor && editor._frameProfile && editor._frameProfile.region) || null;
}

/** Two miters' inner corners closer than this fraction of frame_thickness leave an inner edge
 *  Fusion's offset drops (T13 neckWidth:min: 0.028 in), so the miters collide in the build. */
export const MIN_MITER_GAP_T_FRAC = 0.25;

/**
 * H23 item 63 (Fred-approved guard, 2026-10-03: "guard the handles"): do any two miters (each outer
 * corner -> its inner corner, frameMiters' own output) cross, or end closer than
 * MIN_MITER_GAP_T_FRAC x t on the inner edge? A bar shorter than its own two miters (T13
 * neckWidth:min) does this, and Fusion then builds a stray sliver between them.
 */
export function mitersCollide(miters, t) {
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < miters.length; i++) {
    for (let j = i + 1; j < miters.length; j++) {
      const p = miters[i].outer, q = miters[i].inner, r = miters[j].outer, s = miters[j].inner;
      // The gap rule is for the two miters at the ENDS OF ONE BAR (consecutive around the loop). Two
      // miters facing each other across the opening (a narrow waist) may sit close -- that's the
      // opening, not a collision (Fred's screenshot, T16: the waist handle froze).
      const sameBar = j === i + 1 || (i === 0 && j === miters.length - 1);
      if (sameBar && Math.hypot(q.x - s.x, q.y - s.y) < MIN_MITER_GAP_T_FRAC * t) return true;
      const d1 = cross(p, q, r), d2 = cross(p, q, s), d3 = cross(r, s, p), d4 = cross(r, s, q);
      if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    }
  }
  return false;
}

/** A primitive's own length (line: chord; arc: this generator's own circular arcs, rx === ry). Same formula
 *  tests/frame-template-*.test.js's own `primLength` already uses for the "no wing risk" check (Template 7's
 *  own finding: a bar segment shorter than frame_thickness causes a "wing" artifact). */
const primLength = (p) => (p.type === 'L' ? Math.hypot(p.p1.x - p.p0.x, p.p1.y - p.p0.y) : Math.abs(p.rx * p.dTheta));

/** [Generate]'s checks, in the order they run (frameGenerateFailure names the first that fails). */
export const FRAME_GENERATE_CHECKS = Object.freeze(['innerDefects', 'outerDefects', 'pieceLength', 'undercut', 'mitersCollide', 'miterMargin']);

/**
 * [Generate]'s validity rule (frame-panel.js generateFrame): a drawn seed set is kept only if this passes -- the ONE
 * declaration of it (2026-10-08: tests hand-copied parts of it and drifted -- 37 of 1,500 seeds picked different
 * shapes). `tpl` / `region` / `t` are the caller's (frameCutProfile's region, frame_thickness). Returns isValid(seeds).
 */
export function frameGenerateIsValid(defs, rec, board, tpl, region, t) {
  const failure = frameGenerateFailure(defs, rec, board, tpl, region, t);
  return (s) => failure(s) === null;
}

/**
 * The same rule, saying WHICH check (FRAME_GENERATE_CHECKS) a seed set fails first, or null -- so a test can ask
 * "is the miter margin the only thing in the way" from one evaluation (tests/frame-no-hooked-miters.test.js).
 * The history of each check, as it stood in generateFrame:
 */
export function frameGenerateFailure(defs, rec, board, tpl, region, t) {
  // Generate must never produce a broken frame (Fred): checked against the real inner profile, not just the
  // bare outline every seed's own ranges already guarantee (frame-handles.js generateValidFrameSeeds). H23
  // item 21: ALSO checked against every OUTER piece staying at least frame_thickness long (Template 7's own
  // "no wing" finding, generalized) -- a template whose handle table doesn't expose every param that shapes a
  // piece's own length can draw a bare outline with 0 defects whose own horn piece is still too short for
  // Fusion's real inward offset -- MEASURED live: addOffset2 fails on topology, 2 of 4 bars never get built.
  // T10's own archRise needs one more correction here: MEASURED live (a default build and a bad-seed build
  // produced BIT-IDENTICAL top_edge geometry), archRise is never actually seeded to Fusion for the arch
  // itself -- p02_12_arch_rebuild.py's own formula always builds it at the template's own FITTED default,
  // regardless of what's drawn/dragged. Validating against the DRAWN archRise checks the wrong (app-preview-
  // only) geometry for the horn piece specifically, so the outer profile used here is built with archRise
  // pinned to that same fitted default -- what Fusion will really build -- not whatever this draw's own
  // archRise happens to be. Same "retry against the real check" declared pattern as the inner-profile rule
  // above (frame-handles.js's own comment on generateValidFrameSeeds), not a hand-derived range.
  const realSeedsFor = tpl.shapeModel?.features?.archRise
    ? (s) => ({ ...s, archRise: paramsFromShapeModel(tpl.silhouettePreset, tpl.shapeModel, region).archRise })
    : (s) => s;
  // H23 item 23: ALSO checked against every outer arc staying under a half-turn, matching Fusion's own build-
  // time gate (fb_engine/diagnostics.py's assert_no_reflex_arcs, >= 180 deg is always a wrong-branch defect,
  // never intended -- H23 item 15) exactly. A template whose handle table doesn't re-fit every radius to the
  // waist it just generated (T10 seeds only waistCenterY/waistReach/archRise; waistRadius/cornerRadius stay at
  // the shape model's own fixed default, unlike T1/T3/T4/T5's own full handle set, which always re-derives
  // waistRadius from its OWN generated waistReach and so can never hit this via Generate) can draw a waistReach
  // deep enough, against those FIXED radii, that hourglassConstruction's own waistMajor condition (Rs+Rw < d,
  // the shared tangency algebra -- see its own F8 comment) trips: MEASURED live, T10 6x9, Rs+Rw=1.328 < d=1.562,
  // the resulting waist arc sweeps 200.3 deg, and Fusion's hard gate crashes the Shape Outline build before the
  // frame-enclosure sketch -- 0 bars. A major arc is NOT always wrong (F8's own exception is real, and T1 can
  // legitimately need one at some board sizes from its own fitted/default shape) -- only Fusion's build-time
  // gate makes it fatal, so Generate retries around it here rather than the exception being removed.
  return (s) => {
    const inner = frameInnerProfile(defs, { ...rec, seeds: s }, board);
    if (inner && inner.defects.length > 0) return 'innerDefects';
    const outer = frameCutProfile(defs, { ...rec, seeds: realSeedsFor(s) }, board);
    // H23 item 59 (Arched + taper): a high archRise combined with a large taper can shift the shoulder's own
    // tangent point far enough around the waist circle that hourglassConstruction's own waistMajor shortcut
    // (closed-form, correct only for the untapered angular relationship) no longer matches the ACTUAL arc
    // Fusion would need to stay tangent at the shoulder/waist and waist/hip joints -- MEASURED live: a drawn
    // seed with this exact combination produced a real notTangent defect (dot product 0.9983, a ~3.3 deg
    // mismatch) that neither the piece-length nor reflex-arc check below ever looks at. `outer.defects` is the
    // SAME check `frameCutProfile` already computes (outlineDefects, tangency included by default) -- Generate
    // rejects and redraws here, the same declared pattern items 21/23/39 already established for their own
    // measured defect classes, rather than hand-deriving a narrower range for this one combination.
    if (outer.defects.length > 0) return 'outerDefects';
    if (!outer.primitives.every((p) => primLength(p) >= t)) return 'pieceLength';
    if (outlineHasUndercut(outer.primitives)) return 'undercut';
    // H23 item 39 (Fred-approved guard -- his own correction: "a hooked tip is SHORT GRAIN, fibres
    // across a thin tip snap -- size the margin so a tip is never thin, not just 'miter inside the
    // wood'"): every miter's own straight line (its outer corner to its matching inner corner) must
    // keep real clearance from the rest of the outer boundary along its whole length, not merely
    // never cross it outright. One declared rule for every template (not a T7 patch): item 38 found
    // that an exactly-correct miter line can still re-approach the outline it started from -- an
    // angle-dependent property of a line meeting an arc at a cusp-like corner (T7's own eave),
    // present even when the arc's radius exceeds frame_thickness, so NOT the same thing as item 28's
    // radius-vs-thickness rule. Reuses the app's own existing miter geometry (frameMiters) rather
    // than re-deriving corner points here. MEASURED (H23 item 39 sweep, all 13 templates): every
    // template's own default clears this with real margin; T7's eave is the one structurally tight
    // case (its own default margin is the tightest of any template, 0.0604t at 7x9, still well clear
    // of the 0.04t floor) -- see editor-frame-profile.js's own MIN_MITER_MARGIN_T_FRAC comment and
    // WORK-LOG for the full numbers, including T7's own measured low per-draw pass rate.
    const miters = frameMiters(outer.primitives, inner.primitives);
    if (mitersCollide(miters, t)) return 'mitersCollide';
    return miterStaysInsideWood(outer.primitives, miters, t) ? null : 'miterMargin';
  };
}

/**
 * T20 TRAPEZOID -- Fred-approved clamp, 2026-11-22: "Stop just before overlap" (the Left / Right inset sliders' END
 * moves with the board and the frame). The largest value of the seeded handle `key` (inside its declared travel,
 * frameParamRanges) at which `record` still passes Generate's OWN check above (frameGenerateFailure: the mitre
 * collision rule among the rest -- reused, not a second copy of the geometry test), on `board`, with the record's
 * frame thickness / trim / every other seed as they are and the declared link applied (linkedSeedPatch: the
 * Symmetric link moves both insets, so this is their JOINT max). Bisection; null = no frame. A slider declaring
 * `control.stopBeforeOverlap` (template_data.py) reads it as its end -- main/frame-panel.js. It only bounds the
 * slider's travel: a saved value already past it is drawn and kept as it is (AGENTS.md rule 3).
 * When the rule fails even at the travel's start (the frame does not fit, or something else breaks it), there is
 * nothing for this stop to say: the full travel is returned.
 */
export function frameSeedSafeMax(defs, record, board, key, steps = 32) {
  const tpl = (defs.templates || []).find((x) => x.id === record?.templateId);
  const prof = tpl && frameCutProfile(defs, record, board);
  if (!prof) return null;
  const travel = frameParamRanges(tpl, prof.region, prof.params)[key];
  if (!prof.fit.ok || !travel) return travel ? travel.max : null;
  const failure = frameGenerateFailure(defs, record, board, tpl, prof.region, _param(tpl, record, 'frame_thickness') ?? 0);
  const ok = (v) => failure({ ...(record.seeds || {}), ...linkedSeedPatch(tpl, record.seeds, { [key]: v }) }) === null;
  if (ok(travel.max) || !ok(travel.min)) return travel.max;
  let lo = travel.min, hi = travel.max;
  for (let i = 0; i < steps; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid; else hi = mid;
  }
  return lo;
}
