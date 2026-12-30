/**
 * editor-transform-handles.js — Figma-style on-canvas transform handles
 * (8 scale + 1 rotate) for the SVG editor's select mode, plus helpers
 * to reset or flatten (= bake into geometry) the resulting transform.
 *
 * The handles live in editor._handleLayer next to the dashed bbox.
 * Their geometry is rendered with pointer-events: none — hit-testing
 * is done manually by editor-interaction so we don't fight SVG.js's
 * own DOM listeners or the existing element pick path.
 *
 * Pivot rules (per user choice):
 *   - Scale handles  → anchor = opposite corner / opposite side of the
 *                      bbox. Dragging NE keeps SW pinned, etc.
 *   - Rotate handle  → pivot = bbox center (always).
 *
 * SE7s: what a scale-handle drag actually DOES to the element is no longer
 * one universal "compose a scale into `transform`" rule — that scaled the
 * stroke (carve width) and, on a rotated element, sheared it (handles sat
 * on the WORLD-aligned bbox, scaling along world X/Y instead of the
 * element's own axes). It's now a per-kind declaration (HANDLE_EDIT,
 * handle-edit.js): 'endpoints' (line) moves one endpoint along the line's
 * own direction; 'radius'/'radii' (circle/ellipse) resize in place, centre
 * fixed; 'geometry' (rect/path/polyline/polygon) bakes straight into
 * coordinates on every move from the drag-start snapshot, so `transform`
 * never carries a scale and stroke-width is invariant; 'scale' (text, and
 * the fallback for anything undeclared) keeps the old transform-compose
 * behaviour. A single selection edits in the element's OWN frame (handles
 * placed by mapping its local bbox through its full matrix, o/n vectors
 * computed in local space via toLocal) so a rotated element's side handle
 * stretches along ITS edge, not world X/Y; this reduces to exactly the old
 * world-frame math when the element isn't rotated/translated non-trivially
 * (a local bbox mapped through an identity-rotation matrix IS the world
 * bbox). A multi-selection keeps the shared WORLD frame (one combined bbox,
 * one shared anchor/handle/pointer), and each element is still edited by
 * its own HANDLE_EDIT rule from that shared anchor.
 *
 * Corner-handle scaling uses cornerScale (handle-edit.js) — a projection of
 * the pointer onto the anchor->handle direction — replacing the old
 * dominant-pointer-axis pick, which made a thin element's corner scale
 * wildly (a 0.02x3 tie scaled x15 for a 0.3" sideways drag) and a
 * near-square box's factor jitter as the dominant axis flipped.
 */
import { worldBbox, worldPoint, toLocal, transformPoint } from './editor-coords.js';
import { PATH_LAYOUT, normalizeForBake, isSimilarity, bakeArcSimilar, arcToCubics, endPoint } from './path-layout.js';
import { snapFor } from './editor-grid.js';
import { viewScale } from './editor-view.js';
import { inputProfileFor } from './editor-input.js';
import {
    HANDLE_EDIT, cornerScale,
    multiplyMatrix, translateMatrix, scaleMatrix, rotateMatrix, matrixToString,
} from './handle-edit.js';

// ── Handle layout: corner + side scale handles. hx/hy give the handle
// position as a (0..1) fraction of the bbox; ax/ay give the anchor
// (opposite corner/side). sx/sy say which axes that handle controls.
/** Smallest size, in inches (the editor's units ARE board inches, so no conversion), a shape may be scaled or drawn
 *  down to. Fred 2026-11-30 (Vector Circle): "what I don't want is that it collapses to 0 radius". Applies during an edit
 *  only; a saved shape smaller than this is never touched. */
export const MIN_SHAPE_IN = 0.05;

/** Smallest |scale factor| for an axis whose size at drag start is `size`: stops at MIN_SHAPE_IN; a shape already under it
 *  never shrinks further (1; growing stays free); a zero size keeps the old 1 % floor. Exported: the Pixel layer box's scale
 *  handles (main/height-panel.js) are these handles and keep their rule. */
export function minScaleFactor(size) { return _minFactor(size); }
function _minFactor(size) {
    if (!(size > 1e-9)) return 0.01;
    return size >= MIN_SHAPE_IN ? MIN_SHAPE_IN / size : 1;
}

const SCALE_HANDLES = [
    { id: 'nw', hx: 0,   hy: 0,   ax: 1,   ay: 1,   sx: true,  sy: true  },
    { id: 'n',  hx: 0.5, hy: 0,   ax: 0.5, ay: 1,   sx: false, sy: true  },
    { id: 'ne', hx: 1,   hy: 0,   ax: 0,   ay: 1,   sx: true,  sy: true  },
    { id: 'e',  hx: 1,   hy: 0.5, ax: 0,   ay: 0.5, sx: true,  sy: false },
    { id: 'se', hx: 1,   hy: 1,   ax: 0,   ay: 0,   sx: true,  sy: true  },
    { id: 's',  hx: 0.5, hy: 1,   ax: 0.5, ay: 0,   sx: false, sy: true  },
    { id: 'sw', hx: 0,   hy: 1,   ax: 1,   ay: 0,   sx: true,  sy: true  },
    { id: 'w',  hx: 0,   hy: 0.5, ax: 1,   ay: 0.5, sx: true,  sy: false },
];

/**
 * Render the 8 scale handles + the rotate handle around the current
 * selection. Returns the records array so editor-interaction can
 * hit-test against them. Returns [] if there's nothing to draw.
 *
 * SE7s: a single selection places every handle by mapping the element's
 * LOCAL bbox fractional point through its FULL matrix (rotation and all) —
 * not a world-AABB fraction — so the handles sit on the element's own
 * (possibly rotated) corners instead of the axis-aligned box around it.
 * For an unrotated/untranslated element this is numerically identical to
 * the old world-AABB placement (mapping a local point through an
 * identity-rotation matrix IS its world position), so nothing changes for
 * the common case. A multi-selection keeps the combined WORLD bbox — one
 * shared box the group scales/rotates as a unit, exactly as before.
 */
export function renderTransformHandles(editor) {
    if (!editor._handleLayer) return [];
    const sel = editor._selectedElements || [];
    if (!sel.length) return [];

    const single = sel.length === 1 ? sel[0] : null;
    let worldOf;
    if (single) {
        const b = single.bbox();
        if (!b || !Number.isFinite(b.w) || !Number.isFinite(b.h)) return [];
        const m = single.matrix();
        worldOf = (fx, fy) => transformPoint(m, { x: b.x + b.w * fx, y: b.y + b.h * fy });
    } else {
        const bb = _combinedBbox(sel);
        if (!bb || !Number.isFinite(bb.w) || !Number.isFinite(bb.h)) return [];
        worldOf = (fx, fy) => ({ x: bb.x + bb.w * fx, y: bb.y + bb.h * fy });
    }

    const sz = transformHandleSize(editor);
    const strokeW = sz * (0.0025 / 0.012); // matches the old sz:strokeW ratio exactly
    const lay = transformHandleLayout(worldOf, sz);
    // Scale handles — white square with blue border.
    for (const q of lay.squares) {
        editor._handleLayer.rect(sz * 2, sz * 2)
            .move(q.x - sz, q.y - sz)
            .fill('#ffffff')
            .stroke({ color: APP_HANDLE_STROKE, width: strokeW })
            .attr('pointer-events', 'none');
    }
    const r = lay.rotate;
    editor._handleLayer.line(r.x1, r.y1, r.x2, r.y2)
        .stroke({ color: APP_HANDLE_STROKE, width: strokeW })
        .attr('pointer-events', 'none');
    editor._handleLayer.circle(sz * 2)
        .center(r.x2, r.y2)
        .fill('#ffffff')
        .stroke({ color: APP_HANDLE_STROKE, width: strokeW })
        .attr('pointer-events', 'none');
    return lay.records;
}

/**
 * The handle half-size in MODEL units for `editor`'s view and pointer (Vector Select's handles and the Pixel layer box,
 * main/height-panel.js, read the ONE rule).
 *
 * SA-MOBILE-3: handle size derived from SCREEN px (via viewScale, the
 * same uniform-scale conversion getDynamicTolerance/_panBy already
 * use), not a viewBox-fraction — the old `viewMin * 0.012` shrank in
 * lockstep with the CONTAINER on a narrow/phone layout (smaller
 * clientWidth -> the SAME model viewBox maps to fewer px -> a
 * touch-target that was already marginal on desktop nearly halved on
 * a phone). Scaling from actual container px means the handle stays
 * the same PHYSICAL size regardless of container width, and
 * INPUT_PROFILE's handlePx (mouse 8, touch 14, pen 8) sizes it larger
 * for a fingertip specifically, not just "not smaller than before."
 * Floor matches the old one (0.05 model units) so a pathologically small board still gets a usably-sized handle.
 */
export function transformHandleSize(editor) {
    const view = (editor && editor._draw && editor._draw.viewbox) ? editor._draw.viewbox() : null;
    const svgEl = typeof document !== 'undefined' ? document.getElementById('editorSVGContainer') : null;
    const clientWidth = (svgEl && svgEl.clientWidth) || 800;
    const clientHeight = (svgEl && svgEl.clientHeight) || 800;
    const pxPerModelUnit = view ? viewScale(view, clientWidth, clientHeight) : 100;
    const handlePx = inputProfileFor(editor && editor._pointerType).handlePx;
    return Math.max(handlePx / pxPerModelUnit, 0.05);
}

/**
 * THE handle layout of a box (Vector Select's, and the Pixel layer box, main/height-panel.js): `worldOf(fx, fy)` = the box's
 * point at fractions fx (left 0 -> right 1), fy (top 0 -> bottom 1) in model space; `sz` = the handle half-size
 * (transformHandleSize). `cornersOnly`: the four corner scale handles only (no side ones). -> { squares: [{ x, y }] the scale
 * handles' centres, rotate: { x1, y1, x2, y2 } the tick from the top middle to the rotate knob (at x2, y2), records: the
 * hit-test records (hitTestHandle) }.
 */
export function transformHandleLayout(worldOf, sz, { cornersOnly = false } = {}) {
    const rotateOffset = sz * 5;
    const records = [], squares = [];

    // Audit (batch 1): a FLAT or thin selection (a horizontal/vertical line, a hairline box) gets no handle that
    // scales along its missing axis. Those sit ON the shape itself (the top/bottom-middle squares of a horizontal
    // line are at its middle), so a finger pressing the line to move it grabbed a do-nothing scale instead. Thin
    // = narrower than two handles. Kept: the handles along the real extent (a flat line: its end squares, 'e'/'w').
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const thin = sz * 4;
    const flatH = dist(worldOf(0.5, 0), worldOf(0.5, 1)) < thin; // no height
    const flatW = dist(worldOf(0, 0.5), worldOf(1, 0.5)) < thin; // no width
    // Small in BOTH directions (a shrunk circle, a tiny dot): that rule would drop every scale handle and the shape could
    // never be scaled back up (Fred 2026-11-30: "if i reduce it past a certain amount it looses its scale handle"). It is
    // not flat, just small: keep the four CORNERS (they scale both ways); the side handles stay dropped.
    const usable = (h) => (flatH && flatW ? (h.sx && h.sy) : !((flatH && h.sy) || (flatW && h.sx)));

    for (const h of SCALE_HANDLES) {
        if (cornersOnly ? !(h.sx && h.sy) : !usable(h)) continue;
        const { x: hx, y: hy } = worldOf(h.hx, h.hy);
        const { x: ax, y: ay } = worldOf(h.ax, h.ay);
        squares.push({ x: hx, y: hy });
        records.push({
            kind: 'scale',
            id: h.id,
            hx, hy, ax, ay,
            sx: h.sx, sy: h.sy,
            hitR: sz * 1.8,
        });
    }

    // Rotate handle — connecting tick + circle floating above the top edge
    // (the element's own "up", via worldOf, not necessarily world "up").
    const center = worldOf(0.5, 0.5);
    const topMid = worldOf(0.5, 0);
    let dx = topMid.x - center.x, dy = topMid.y - center.y;
    if (Math.hypot(dx, dy) < 1e-9) {
        // Audit (batch 1): a flat selection has no "top" -- its up is perpendicular to its width (screen up for a
        // horizontal line); it used to fall back to the centre, putting the rotate knob ON the line's middle,
        // where a press meant to move the line rotated it instead.
        const ex = worldOf(1, 0.5), wx = worldOf(0, 0.5);
        const ux = ex.x - wx.x, uy = ex.y - wx.y;
        if (Math.hypot(ux, uy) > 1e-9) { dx = uy; dy = -ux; } else { dx = 0; dy = -1; }
    }
    const dlen = Math.hypot(dx, dy) || 1;
    dx /= dlen; dy /= dlen;
    const rx = topMid.x + dx * rotateOffset;
    const ry = topMid.y + dy * rotateOffset;
    records.push({
        kind: 'rotate',
        id: 'rotate',
        hx: rx, hy: ry,
        cx: center.x, cy: center.y,
        hitR: sz * 2,
    });

    return { squares, rotate: { x1: topMid.x, y1: topMid.y, x2: rx, y2: ry }, records };
}

/** Hit-test a model-space point against the handle records. Returns
 *  the closest handle within its hit radius, or null. */
export function hitTestHandle(records, pt) {
    if (!records || records.length === 0) return null;
    let best = null, bestDist = Infinity;
    for (const r of records) {
        const d = Math.hypot(pt.x - r.hx, pt.y - r.hy);
        if (d <= r.hitR && d < bestDist) { best = r; bestDist = d; }
    }
    return best;
}

// ─── T81 item 1 (Fred screenshot: the Shape Lattice shape handles give no
// hover feedback -- "add visual feedback to these handles on hover") ──────
//
// Declared ONCE here, not per handle system, so a Shape Lattice param
// handle (properties-shape-lattice.js) and a Frame handle (editor-frame-
// profile.js) look and behave identically on hover/press, per the
// dispatch's own "same look everywhere... unify onto the one declaration"
// (neither system had its own hover style to unify FROM -- confirmed by
// reading both: Frame's own pointer wiring, frame-panel.js, only ever had
// pointerdown/move-while-dragging/up, no idle-hover path at all). Colors
// match this app's OWN already-declared `.svg-handle:hover` rule (styles/
// editor.css: fill -> accent, stroke -> white) -- found unused by any live
// handle (no element anywhere carries that class), not invented fresh here.

/** A hovered/pressed handle grows to this fraction of its idle radius. */
export const HANDLE_HOVER_SCALE = 1.3;
/** Matches `--cad-accent`'s own declared default (styles/editor.css). */
export const HANDLE_HOVER_FILL = '#1e6fea';
export const HANDLE_HOVER_STROKE = '#ffffff';

/** `{radius, fill, stroke}` for ONE handle circle. `active` (hovered OR
 *  pressed -- Touch has no hover, so "the finger is down on it" must look
 *  exactly like "the pointer is over it," per the dispatch's own "Touch:
 *  show the same state while pressed") grows it and swaps to the shared
 *  accent look; otherwise the caller's own idle fill/stroke, unchanged.
 *  These handle circles are rebuilt from scratch on every render (not
 *  persistent DOM nodes toggling a class), so growth/colour are computed
 *  here rather than applied via a CSS class. */
export function handleHoverVisual(baseRadius, idleFill, idleStroke, active) {
    return active
        ? { radius: baseRadius * HANDLE_HOVER_SCALE, fill: HANDLE_HOVER_FILL, stroke: HANDLE_HOVER_STROKE }
        : { radius: baseRadius, fill: idleFill, stroke: idleStroke };
}

// ─── F27 item 2 (Fred screenshot, Frame tab, Hourglass: "handle for
// position should be a different color or shape than handle for radii") ───
//
// Handle KINDS, declared ONCE here beside T81 item 1's hover look (which they
// extend, not replace): every param handle carries a `handleKind` in its ONE
// catalogue (computeParamHandles, editor-shape-lattice-interaction.js), and
// both handle systems (the Frame tab, editor-frame-profile.js; the Shape
// Lattice, properties-shape-lattice.js) draw it through drawParamHandle
// below, so a radius handle looks the same in both.
//   position: moves a feature (the pinch, the waist line, the neck) -- a
//             white SQUARE with the app's blue border, the SAME look as the
//             editor's own selection/scale handles above (Fred, F27 item 2
//             follow-up: "make one that matches the style of app"). Which way
//             it slides is shown by the CURSOR on hover, not drawn on the
//             canvas (Fred: "Changing cursor on hover"): see setHandleCursor;
//   radius:   sets an arc's radius -- a CIRCLE in the accent colour (Fred:
//             "dont use diamond use circles"). F27 item 2 ARC PULL (Fred: "more
//             intuitive to pull the arc than the arc center"; "Well I still
//             want a handle on the curve itself"): the dot sits ON its arc, and
//             the whole arc (both sides) is the grip -- hovering it lights it
//             (drawSegmentHighlight), the cursor stays the normal pointer. The
//             accent is the editor's EXISTING blue (HANDLE_HOVER_FILL =
//             `--cad-accent`), not a new literal.
// A kind with its own `stroke` uses it; otherwise the idle stroke stays each
// system's own (the frame's outline brown, the Shape Lattice's purple).
// Hover/press keeps the kind's SHAPE and applies T81 item 1's look on top
// (grown, accent fill, white stroke).

/** The app's selection-handle border (the scale/rotate handles above). */
export const APP_HANDLE_STROKE = '#0066cc';
/** Audit (tidy-up): the editor's shared marking colours, named once (were repeated hex literals). The selection
 *  halo / layer flash yellow and the hover outline (the handle blue). */
export const SELECTION_COLOR = '#ffcc00';
export const HOVER_OUTLINE_COLOR = APP_HANDLE_STROKE;

/** kind -> its idle mark. An unknown kind draws as 'position'. */
export const HANDLE_KINDS = {
    position: { shape: 'square', fill: '#ffffff', stroke: APP_HANDLE_STROKE },
    radius: { shape: 'circle', fill: HANDLE_HOVER_FILL },
};

/** `{shape, radius, fill, stroke}` for one param handle of `kind` (T81 item
 *  1's hover look on top of the kind's own idle mark). */
export function handleKindVisual(kind, baseRadius, idleStroke, active) {
    const k = HANDLE_KINDS[kind] || HANDLE_KINDS.position;
    return { shape: k.shape, ...handleHoverVisual(baseRadius, k.fill, k.stroke || idleStroke, active) };
}

/** Draw one param handle mark (square or circle) centred on (x, y) into an
 *  svg.js container; returns the element. The two handle systems' ONE draw
 *  call, so neither can drift into its own shape for a kind. A square's
 *  half-side is the handle's radius, like the scale handles' `sz`. */
export function drawParamHandle(layer, vis, x, y, strokeWidth) {
    if (vis.shape === 'square') {
        const r = vis.radius;
        return layer.rect(r * 2, r * 2).move(x - r, y - r)
            .fill(vis.fill).stroke({ color: vis.stroke, width: strokeWidth });
    }
    return layer.circle(vis.radius * 2).center(x, y).fill(vis.fill).stroke({ color: vis.stroke, width: strokeWidth });
}

/** T81 item 1: the hover highlight on the geometry a handle controls -- ONE
 *  declared look (accent blue, translucent, round caps) drawn by both handle
 *  systems (Shape Lattice, Frame tab) over the path `d`, `width` wide. */
export const HANDLE_SEGMENT_HIGHLIGHT_OPACITY = 0.45;
export function drawSegmentHighlight(layer, d, width) {
    return layer.path(d).fill('none')
        .stroke({ color: HANDLE_HOVER_FILL, width, opacity: HANDLE_SEGMENT_HIGHLIGHT_OPACITY, linecap: 'round' })
        .attr('pointer-events', 'none');
}

/** The shared handle cursor for whichever handle system is hovered or
 *  being dragged -- ONE set of classes (bspline_gen_palette.html) toggled on
 *  the canvas container, so a Shape Lattice handle and a Frame handle set the
 *  cursor the SAME way. `state`: null (idle), 'hover' or 'active' (mid-drag).
 *  `axis` (F27 item 2 follow-up, Fred: "Use updown for one and left right the
 *  other ... Changing cursor on hover"): 'x' shows the left-right resize
 *  cursor, 'y' the up-down one, for hover AND the drag; 'plain' keeps the
 *  normal pointer (a radius handle, Fred: "For radius ... just a normal
 *  cursor"); no axis keeps grab/grabbing. Distinct class names from the
 *  pre-existing `pan-ready`/`panning` (Space-pan) so the two never fight. */
export function setHandleCursor(state, axis = null) {
    const c = typeof document !== 'undefined' ? document.getElementById('editorSVGContainer') : null;
    if (!c) return;
    c.classList.toggle('handle-hover-ready', state === 'hover');
    c.classList.toggle('handle-hover-active', state === 'active');
    c.classList.toggle('handle-axis-x', !!state && axis === 'x');
    c.classList.toggle('handle-axis-y', !!state && axis === 'y');
    c.classList.toggle('handle-axis-plain', !!state && axis === 'plain');
}

/** The cursor axis for a param handle (Frame tab or Shape Lattice): a
 *  position handle shows its drag direction ('x'/'y'); a radius handle keeps
 *  the normal pointer ('plain', Fred). */
export function paramHandleCursorAxis(h) {
    if (!h) return null;
    return h.handleKind === 'radius' ? 'plain' : h.axis;
}

/** True if `m`'s linear part carries any rotation/skew (b or c nonzero) —
 *  a pure scale+translate matrix always has b=c=0. Used only to decide
 *  whether a rect needs promoting to a path before a 'geometry' edit (see
 *  _snapshotGeometry): an axis-aligned rect's raw x/y/width/height is
 *  always representable directly; a rotated one needs a general point
 *  list, because the anchor-relative scale that comes out of a shared
 *  WORLD-frame multi-selection drag (round-tripped through toLocal) can
 *  leave a non-axis-aligned quadrilateral in local space. */
function _isRotated(m) {
    return !!m && (Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9);
}

/**
 * Snapshot what we need at drag start so applyTransformDrag can recompute
 * a fresh result on each move without accumulating drift.
 *
 * SE7s: the anchor/handle used for the corner-projection / side-ratio
 * factor now come from one of two frames, decided ONCE here and carried on
 * `state.frame`:
 *   'local' — a single selection: anchor/handle are the element's OWN
 *     local-bbox fractional points (untransformed), and applyTransformDrag
 *     maps the live pointer into that same local space via toLocal before
 *     computing o/n — so the factor is correct in the element's own
 *     (possibly rotated) axes, not world X/Y.
 *   'world' — a multi-selection (or nothing selected, unreachable here):
 *     the existing combined-bbox behaviour, anchor/handle taken straight
 *     from the hit-tested world-space handle record, exactly as before.
 * Per-element HANDLE_EDIT kind is resolved here too, with whatever
 * kind-specific snapshot that kind's own edit needs (line endpoints/
 * direction, circle/ellipse start radii, geometry's point list) — built
 * once so every move re-derives from the SAME drag-start data instead of
 * the element's own already-mutated state (which would drift/compound).
 */
export function beginTransform(editor, handleRec, pt) {
    const sel = editor._selectedElements || [];
    if (!sel.length) return null;

    if (handleRec.kind === 'rotate') {
        return {
            handle: handleRec,
            els: sel.map(el => ({ el, m0: el.matrix() })),
            anchor: { x: handleRec.cx, y: handleRec.cy },
            initAngle: Math.atan2(handleRec.hy - handleRec.cy, handleRec.hx - handleRec.cx),
            startPt: { x: pt.x, y: pt.y },
            moved: false,
        };
    }

    const frame = sel.length === 1 ? 'local' : 'world';
    let anchorPt, handlePt;
    if (frame === 'local') {
        const def = SCALE_HANDLES.find(s => s.id === handleRec.id);
        const b = sel[0].bbox();
        anchorPt = { x: b.x + b.w * def.ax, y: b.y + b.h * def.ay };
        handlePt = { x: b.x + b.w * def.hx, y: b.y + b.h * def.hy };
    } else {
        anchorPt = { x: handleRec.ax, y: handleRec.ay };
        handlePt = { x: handleRec.hx, y: handleRec.hy };
    }
    // The handle's WORLD position at drag start, regardless of frame — the
    // 'endpoints' (line) rule needs this to tell which of ITS OWN two
    // endpoints was actually grabbed, independent of the shared anchor.
    const handleWorld = frame === 'local' ? transformPoint(sel[0].matrix(), handlePt) : handlePt;

    const els = sel.map(rawEl => {
        let el = rawEl;
        const kind = HANDLE_EDIT[el.type] || 'scale';
        if (kind === 'geometry' && el.type === 'rect' && _isRotated(el.matrix())) {
            el = _promoteRectToPath(editor, el);
        }
        const m0 = el.matrix();
        const rec = { el, m0, kind };
        if (kind === 'geometry') {
            rec.snapshot = _snapshotGeometry(el);
        } else if (kind === 'radius') {
            rec.r0 = parseFloat(el.attr('r')) || 0;
        } else if (kind === 'radii') {
            rec.rx0 = parseFloat(el.attr('rx')) || 0;
            rec.ry0 = parseFloat(el.attr('ry')) || 0;
        } else if (kind === 'endpoints') {
            const p1 = { x: parseFloat(el.attr('x1')) || 0, y: parseFloat(el.attr('y1')) || 0 };
            const p2 = { x: parseFloat(el.attr('x2')) || 0, y: parseFloat(el.attr('y2')) || 0 };
            const w1 = transformPoint(m0, p1);
            const w2 = transformPoint(m0, p2);
            const d1 = Math.hypot(handleWorld.x - w1.x, handleWorld.y - w1.y);
            const d2 = Math.hypot(handleWorld.x - w2.x, handleWorld.y - w2.y);
            const movingIsP1 = d1 <= d2;
            rec.movingIsP1 = movingIsP1;
            rec.anchorWorld = movingIsP1 ? w2 : w1;
            const moving = movingIsP1 ? w1 : w2;
            const ddx = moving.x - rec.anchorWorld.x, ddy = moving.y - rec.anchorWorld.y;
            const len = Math.hypot(ddx, ddy);
            rec.dirUnit = len > 1e-9 ? { x: ddx / len, y: ddy / len } : null;
        }
        return rec;
    });

    // The element's size along each axis at drag start, in the drag's frame (handle->anchor span / its bbox fraction).
    const hdef = SCALE_HANDLES.find(d => d.id === handleRec.id);
    const fx = hdef ? Math.abs(hdef.hx - hdef.ax) : 0, fy = hdef ? Math.abs(hdef.hy - hdef.ay) : 0;
    const sizeX = fx > 0 ? Math.abs(handlePt.x - anchorPt.x) / fx : 0;
    const sizeY = fy > 0 ? Math.abs(handlePt.y - anchorPt.y) / fy : 0;

    return {
        handle: handleRec,
        frame,
        sizeX,
        sizeY,
        anchorPt,
        handlePt,
        els,
        startPt: { x: pt.x, y: pt.y },
        moved: false,
    };
}

/** Read a 'geometry'-kind element's editable points into a flat list plus
 *  a write-back closure, so applyTransformDrag can recompute every point
 *  from the SAME drag-start snapshot on every move (never re-reading the
 *  element's own, already-mutated geometry, which would compound error). */
function _snapshotGeometry(el) {
    if (el.type === 'rect') {
        const x = parseFloat(el.attr('x')) || 0;
        const y = parseFloat(el.attr('y')) || 0;
        const w = parseFloat(el.attr('width')) || 0;
        const h = parseFloat(el.attr('height')) || 0;
        const points = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
        return {
            points,
            write(pts) {
                const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
                const nx = Math.min(...xs), ny = Math.min(...ys);
                el.attr({ x: nx, y: ny, width: Math.max(...xs) - nx, height: Math.max(...ys) - ny });
            },
        };
    }
    if (el.type === 'polyline' || el.type === 'polygon') {
        const points = el.array().map(p => ({ x: p[0], y: p[1] }));
        return { points, write: (pts) => el.plot(pts.map(p => [p.x, p.y])) };
    }
    // path (including a rect just promoted by _promoteRectToPath): every
    // A becomes cubics and every H/V becomes a full L first (SE8a's
    // normalizeForBake) so PATH_LAYOUT's `pts` covers every remaining
    // segment uniformly — the same normalization _bakeMatrixIntoPath uses,
    // reused here rather than re-hand-rolled.
    const normalized = normalizeForBake(el.array());
    const slots = [];
    const points = [];
    normalized.forEach((seg, segIdx) => {
        const layout = PATH_LAYOUT[seg[0]];
        if (!layout || !layout.pts) return;
        for (const [xi, yi] of layout.pts) {
            slots.push({ segIdx, xi, yi });
            points.push({ x: seg[xi], y: seg[yi] });
        }
    });
    return {
        points,
        write(pts) {
            slots.forEach((s, i) => {
                normalized[s.segIdx][s.xi] = pts[i].x;
                normalized[s.segIdx][s.yi] = pts[i].y;
            });
            el.plot(normalized);
        },
    };
}

/** Replace a ROTATED rect with an equivalent path holding the SAME 4
 *  corners in local space and the SAME `transform` (rotation/translation
 *  only — a rect never carries scale in `transform` post-SE7s) — so a
 *  'geometry' edit has one general point-list representation to work with
 *  instead of needing a second, rotation-aware x/y/width/height formula.
 *  An axis-aligned rect never goes through here (see beginTransform). */
function _promoteRectToPath(editor, el) {
    const x = parseFloat(el.attr('x')) || 0;
    const y = parseFloat(el.attr('y')) || 0;
    const w = parseFloat(el.attr('width')) || 0;
    const h = parseFloat(el.attr('height')) || 0;
    const d = `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
    const parent = el.parent();
    const newPath = parent.path(d)
        .fill(el.attr('fill') || 'none')
        .stroke({
            color: el.attr('stroke') || '#000',
            width: parseFloat(el.attr('stroke-width')) || 0.5,
        })
        .attr('transform', el.attr('transform') || null);
    const node = el.node;
    for (const attr of Array.from(node.attributes)) {
        if (attr.name.startsWith('data-')) newPath.attr(attr.name, attr.value);
    }
    try { newPath.insertAfter(el); } catch (_) {}
    el.remove();
    const sel = editor._selectedElements || [];
    const idx = sel.indexOf(el);
    if (idx !== -1) sel[idx] = newPath;
    return newPath;
}

/**
 * Recompute the result of the drag-so-far and write it — geometry attrs,
 * r/rx/ry, endpoint attrs, or `transform`, per each element's own
 * HANDLE_EDIT kind — from the drag-start snapshot in `state`, given the
 * live pointer `pt` (world space) and `modifiers` ({shift, alt}). Shift
 * held while scaling locks a side handle to uniform scaling; shift held
 * while rotating snaps to 15° increments; alt held bypasses grid-snap for
 * an 'endpoints' (line) drag, matching SNAP_POLICY's Alt-bypass elsewhere.
 */
export function applyTransformDrag(editor, state, pt, modifiers) {
    if (!state || !state.els || !state.els.length) return;

    const h = state.handle;
    const mods = modifiers || {};

    if (h.kind === 'rotate') {
        const a = Math.atan2(pt.y - state.anchor.y, pt.x - state.anchor.x);
        let deg = (a - state.initAngle) * 180 / Math.PI;
        if (mods.shift) deg = Math.round(deg / 15) * 15;
        const delta = rotateMatrix(deg, state.anchor.x, state.anchor.y);
        for (const rec of state.els) {
            rec.el.attr('transform', matrixToString(multiplyMatrix(delta, rec.m0)));
        }
        state.moved = true;
        editor._updateSelectionHighlight();
        editor._updateHandles?.(); // the box follows the drag (Fred: "the bounding box doesn't follow the scale"), as a move's does
        editor._notifyChange('live');
        return;
    }

    if (h.kind !== 'scale') return;

    // o = anchor->handle at drag start, n = anchor->pointer now — both in
    // the drag's own frame (local, mapped through toLocal for the single-
    // selection case; world, straight from the shared bbox, otherwise).
    let ox, oy, nx, ny;
    if (state.frame === 'local') {
        const localPt = toLocal(state.els[0].el, pt);
        ox = state.handlePt.x - state.anchorPt.x;
        oy = state.handlePt.y - state.anchorPt.y;
        nx = localPt.x - state.anchorPt.x;
        ny = localPt.y - state.anchorPt.y;
    } else {
        ox = state.handlePt.x - state.anchorPt.x;
        oy = state.handlePt.y - state.anchorPt.y;
        nx = pt.x - state.anchorPt.x;
        ny = pt.y - state.anchorPt.y;
    }

    const sxRaw = h.sx && Math.abs(ox) > 1e-6 ? nx / ox : 1;
    const syRaw = h.sy && Math.abs(oy) > 1e-6 ? ny / oy : 1;

    let sx, sy;
    if (h.sx && h.sy) {
        // Corner = uniform, via the projection onto anchor->handle — see
        // handle-edit.js's own docstring for why (replaces a dominant-
        // pointer-axis pick that made a thin element's scale factor
        // explode and a near-square one's jitter between adjacent frames).
        const f = cornerScale(ox, oy, nx, ny);
        sx = f; sy = f;
    } else if (mods.shift) {
        // Side handle with Shift → uniform from the controlled axis.
        const f = h.sx ? sxRaw : syRaw;
        sx = f; sy = f;
    } else {
        sx = sxRaw;
        sy = syRaw;
    }

    // Don't let an axis collapse to zero — the element would become
    // invisible and singular, and there'd be no way back.
    // Minimum size (MIN_SHAPE_IN): an axis stops where its size would go under it; a uniform drag (corner / Shift) clamps
    // both axes by the same factor so a circle stays round. Zero start size keeps the old 0.01 floor.
    const FLOOR = 0.01;
    const uniform = (h.sx && h.sy) || !!mods.shift;
    const mx = h.sx || uniform ? _minFactor(state.sizeX) : FLOOR;
    const my = h.sy || uniform ? _minFactor(state.sizeY) : FLOOR;
    const lx = uniform ? Math.max(mx, my) : mx, ly = uniform ? lx : my;
    if (Math.abs(sx) < lx) sx = sx < 0 ? -lx : lx;
    if (Math.abs(sy) < ly) sy = sy < 0 ? -ly : ly;
    if (Math.abs(sx) < FLOOR) sx = sx < 0 ? -FLOOR : FLOOR;
    if (Math.abs(sy) < FLOOR) sy = sy < 0 ? -FLOOR : FLOOR;

    for (const rec of state.els) {
        _applyScaleToElement(state, rec, sx, sy, h, pt, !!mods.alt, editor);
    }
    state.moved = true;

    editor._updateSelectionHighlight();
    // Fred 2026-10-10 ("the bounding box doesn't follow the scale"): the box + its handles are redrawn from the CURRENT
    // transformed geometry every tick (updateHandles: the union of worldBbox), as a move's already are -- they used to
    // wait for the release (MEASURED: during a scale x1.4 the box stayed at the start rect while the pieces grew)
    editor._updateHandles?.();
    // SE8b / SA-UNDO-1: was the REAL _onChange() per mousemove — see
    // editor-interaction.js's dragNode for the full explanation. handleEnd
    // fires the one 'commit' per gesture.
    editor._notifyChange('live');
}

/** Dispatch a single element's share of the drag per its own HANDLE_EDIT
 *  kind. sx/sy are the shared factor(s) computed once above (ignored
 *  entirely by 'endpoints', which tracks the raw pointer instead — a line
 *  doesn't scale, it changes length). */
function _applyScaleToElement(state, rec, sx, sy, h, pt, altBypass, editor) {
    if (rec.kind === 'endpoints') {
        if (!rec.dirUnit) return; // degenerate (zero-length) line — nothing to project onto
        const dot = (pt.x - rec.anchorWorld.x) * rec.dirUnit.x + (pt.y - rec.anchorWorld.y) * rec.dirUnit.y;
        const newWorld = {
            x: rec.anchorWorld.x + dot * rec.dirUnit.x,
            y: rec.anchorWorld.y + dot * rec.dirUnit.y,
        };
        const snapped = snapFor(newWorld, editor, 'select', 'move', altBypass, rec.el);
        const local = toLocal(rec.el, snapped);
        if (rec.movingIsP1) rec.el.attr({ x1: local.x, y1: local.y });
        else rec.el.attr({ x2: local.x, y2: local.y });
        return;
    }

    if (rec.kind === 'radius') {
        const f = h.sx ? sx : sy;
        rec.el.attr('r', rec.r0 * Math.abs(f)); // |f|: dragging past the anchor mirrors the circle onto the same circle, never a negative r (SVG draws none)
        return;
    }

    if (rec.kind === 'radii') {
        rec.el.attr({ rx: rec.rx0 * sx, ry: rec.ry0 * sy });
        return;
    }

    if (rec.kind === 'geometry') {
        const anchor = state.anchorPt;
        const newPts = rec.snapshot.points.map((p) => {
            if (state.frame === 'local') {
                return { x: anchor.x + (p.x - anchor.x) * sx, y: anchor.y + (p.y - anchor.y) * sy };
            }
            // World-frame (multi-selection): round-trip through THIS
            // element's own (unchanging, for 'geometry') matrix, so the
            // group scales together in world space without ever writing a
            // scale into any member's transform.
            const worldP = worldPoint(rec.el, p);
            const worldNew = { x: anchor.x + (worldP.x - anchor.x) * sx, y: anchor.y + (worldP.y - anchor.y) * sy };
            return toLocal(rec.el, worldNew);
        });
        rec.snapshot.write(newPts);
        return;
    }

    // 'scale' (text, and the fallback for anything undeclared): compose a
    // delta scale onto the drag-start matrix, in the SAME frame the o/n
    // vectors above were computed in — world: delta outer (delta x m0, as
    // before); local: delta inner (m0 x delta) so the scale happens in the
    // element's OWN pre-rotation axes, not world X/Y.
    const anchor = state.anchorPt;
    const delta = multiplyMatrix(
        translateMatrix(anchor.x, anchor.y),
        multiplyMatrix(scaleMatrix(sx, sy), translateMatrix(-anchor.x, -anchor.y)),
    );
    const composed = state.frame === 'local'
        ? multiplyMatrix(rec.m0, delta)
        : multiplyMatrix(delta, rec.m0);
    rec.el.attr('transform', matrixToString(composed));
}

/**
 * Union of the world-space bboxes of every element in `els`. Used by
 * renderTransformHandles to wrap the multi-selection in one combined
 * bbox so dragging a corner scales the group as a unit.
 */
function _combinedBbox(els) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let any = false;
    for (const el of els) {
        const b = worldBbox(el);
        if (!b || !Number.isFinite(b.w) || !Number.isFinite(b.h)) continue;
        any = true;
        if (b.x  < minX) minX = b.x;
        if (b.y  < minY) minY = b.y;
        if (b.x2 > maxX) maxX = b.x2;
        if (b.y2 > maxY) maxY = b.y2;
    }
    if (!any) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY, x2: maxX, y2: maxY };
}

/** The selection's box in world units (board inches): the dashed box the handles sit on -- { x, y, w, h }, or null when
 *  nothing is selected. (Owner 2026-12-23, "Only its shape": a selected shape's size / position numbers in the settings row,
 *  editor/properties-shape-geom.js.) */
export function selectionBox(editor) {
    const sel = (editor && editor._selectedElements) || [];
    if (!sel.length) return null;
    const b = sel.length === 1 ? worldBbox(sel[0]) : _combinedBbox(sel);
    if (!b || !Number.isFinite(b.w) || !Number.isFinite(b.h)) return null;
    return { x: b.x, y: b.y, w: b.w, h: b.h };
}

/** A typed size / position for the selection (any of x, y, w, h, board inches), applied by the SAME rules a drag uses --
 *  X / Y: the body drag's translate (every selected element moved by the same delta); W / H: a side scale handle ('e' /
 *  's', the anchor the opposite side) through beginTransform / applyTransformDrag, each element by its own HANDLE_EDIT
 *  kind (a single shape in its own frame: a rotated shape scales along its own axis, so its world box is near, not exactly,
 *  the typed size). Returns whether anything moved; the caller ends the edit (commitEdit: one undo step). */
export function setSelectionBox(editor, next) {
    const sel = (editor && editor._selectedElements) || [];
    const box = selectionBox(editor);
    if (!box || !next) return false;
    let moved = false;
    const scaleAxis = (id, want, have) => {
        if (!(have > 1e-9) || !Number.isFinite(want) || Math.abs(want - have) < 1e-9) return;
        const def = SCALE_HANDLES.find((d) => d.id === id);
        const cur = (editor._selectedElements || []).length > 1 ? _combinedBbox(editor._selectedElements) : null;
        // the same record a drawn side handle carries (world handle / anchor points; a single shape's own frame is
        // re-derived from its bbox by beginTransform)
        const rec = { kind: 'scale', id, sx: def.sx, sy: def.sy,
            hx: cur ? cur.x + cur.w * def.hx : 0, hy: cur ? cur.y + cur.h * def.hy : 0,
            ax: cur ? cur.x + cur.w * def.ax : 0, ay: cur ? cur.y + cur.h * def.ay : 0 };
        const state = beginTransform(editor, rec, { x: rec.hx, y: rec.hy });
        if (!state) return;
        const f = want / have;
        // the pointer that takes the handle to f x its drag-start span, in the drag's own frame
        const local = { x: state.anchorPt.x + (state.handlePt.x - state.anchorPt.x) * (id === 'e' ? f : 1),
            y: state.anchorPt.y + (state.handlePt.y - state.anchorPt.y) * (id === 's' ? f : 1) };
        const pt = state.frame === 'local' ? transformPoint(state.els[0].el.matrix(), local) : local;
        applyTransformDrag(editor, state, pt, { alt: true }); // alt: a typed number is not snapped
        moved = moved || !!state.moved;
    };
    if (Number.isFinite(next.w)) scaleAxis('e', next.w, box.w);
    if (Number.isFinite(next.h)) scaleAxis('s', next.h, (selectionBox(editor) || box).h);
    const now = selectionBox(editor) || box;
    const dx = Number.isFinite(next.x) ? next.x - now.x : 0, dy = Number.isFinite(next.y) ? next.y - now.y : 0;
    if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) {
        for (const el of (editor._selectedElements || sel)) el.translate(dx, dy);
        moved = true;
    }
    if (moved) { editor._updateHandles?.(); editor._updateSelectionHighlight?.(); }
    return moved;
}

/**
 * Delete the element's transform attribute, returning it to identity.
 * The element snaps back to wherever its raw coordinates put it.
 */
export function resetTransform(el) {
    if (!el || typeof el.attr !== 'function') return false;
    const had = !!el.attr('transform');
    el.attr('transform', null);
    return had;
}

/**
 * Bake the element's current transform attribute into its geometry
 * (path d, line endpoints, polygon/polyline points, or — for shape
 * primitives — convert to a path first then bake). After flatten,
 * the element's transform attribute is identity.
 *
 * Returns true on success, false if the element type isn't supported
 * (e.g. <text> — flattening text loses font-rendered geometry; for
 * those, expand to a path first via the Expand tool, then flatten).
 */
export function flattenTransform(el) {
    if (!el || typeof el.attr !== 'function') return false;
    return bakeMatrixIntoElement(el, el.matrix());
}

/**
 * Bake an EXPLICIT matrix `m` into the element's geometry (rather than the
 * element's own transform). flattenTransform is the special case
 * bakeMatrixIntoElement(el, el.matrix()); the carve export (bakeSvgForCarving)
 * uses it with (carveMatrix × el.matrix()) to fold the board→Fusion mapping
 * into the coordinates. Returns false for types we can't bake (text/image/g).
 */
export function bakeMatrixIntoElement(el, m) {
    if (!el || typeof el.attr !== 'function') return false;
    if (!m || _isIdentity(m)) {
        el.attr('transform', null);
        return true;
    }

    const type = el.type;

    if (type === 'path') {
        _bakeMatrixIntoPath(el, m);
        el.attr('transform', null);
        return true;
    }

    if (type === 'line') {
        const p1 = transformPoint(m, { x: +el.attr('x1') || 0, y: +el.attr('y1') || 0 });
        const p2 = transformPoint(m, { x: +el.attr('x2') || 0, y: +el.attr('y2') || 0 });
        el.attr({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
        el.attr('transform', null);
        return true;
    }

    if (type === 'polyline' || type === 'polygon') {
        const pts = el.array().map(p => {
            const w = transformPoint(m, { x: p[0], y: p[1] });
            return [w.x, w.y];
        });
        el.plot(pts);
        el.attr('transform', null);
        return true;
    }

    // SE12 Slice 0: a circle stays a native <circle> under ANY similarity
    // (rotation doesn't change a circle's shape — only its center moves
    // and its radius scales). An ellipse (rx!=ry) stays native only for
    // the axis-aligned case (no rotation component: b==0 and c==0) — a
    // native <ellipse> has no rotation attribute of its own, so a rotated
    // similarity still has to fall through to the path/cubic branch below
    // (unlike A inside a path, there's no rotated-ellipse primitive to
    // bake into). Both branches gated by isSimilarity(m) — the ONE test
    // path-layout.js also uses for the `A`-command case, so a circle/
    // ellipse and an arc agree on what counts as "exact enough to stay
    // native" for the same matrix.
    if (type === 'circle' || type === 'ellipse') {
        const axisAligned = Math.abs(m.b) < 1e-9 && Math.abs(m.c) < 1e-9;
        if (isSimilarity(m) && (type === 'circle' || axisAligned)) {
            const cx = +el.attr('cx') || 0;
            const cy = +el.attr('cy') || 0;
            const s = Math.hypot(m.a, m.b);
            const c2 = transformPoint(m, { x: cx, y: cy });
            if (type === 'circle') {
                const r0 = +el.attr('r') || 0;
                el.attr({ cx: c2.x, cy: c2.y, r: r0 * s });
            } else {
                const rx0 = +el.attr('rx') || 0;
                const ry0 = +el.attr('ry') || 0;
                el.attr({ cx: c2.x, cy: c2.y, rx: rx0 * s, ry: ry0 * s });
            }
            el.attr('transform', null);
            return true;
        }
    }

    if (type === 'rect' || type === 'circle' || type === 'ellipse') {
        // Rotated/skewed primitives can't be expressed with native attrs
        // — promote to a path and bake. Pure translate+scale could be
        // baked into x/y/w/h, but going through path is uniform and
        // already used elsewhere in the codebase.
        const d = _primitiveToPathData(el);
        if (!d) return false;
        const parent = el.parent();
        if (!parent) return false;
        const newPath = parent.path(d)
            .fill(el.attr('fill') || 'none')
            .stroke({
                color: el.attr('stroke') || '#000',
                width: parseFloat(el.attr('stroke-width')) || 0.5,
            });
        // Copy data-* attrs (layer membership, etc.) onto the new path.
        const node = el.node;
        for (const attr of Array.from(node.attributes)) {
            if (attr.name.startsWith('data-')) newPath.attr(attr.name, attr.value);
        }
        // Bake the transform into the new path's d, then remove original.
        _bakeMatrixIntoPath(newPath, m);
        newPath.attr('transform', null);
        // Re-parent in the same z-order slot if possible.
        try { newPath.insertAfter(el); } catch (_) {}
        el.remove();
        return true;
    }

    // text, image, g — leave it alone; caller can fall back to "reset".
    return false;
}

function _isIdentity(m) {
    return m && m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0;
}

/**
 * Walk a path's d, transform every control point through `m`, and write
 * the result back. Mirrors the manual baking used in editor-expand-text.js
 * (SVG.js's own .transform() on path elements has historically been
 * unreliable for path baking).
 *
 * SE8a / SA-ROUNDTRIP-1: the old version paired up EVERY remaining
 * numeric slot as an (x,y) point, which is wrong for `A` (7 params —
 * rx ry x-rotation large-arc-flag sweep-flag x y, none of which pair up
 * as points except the last two) and for a rotated/skewed `H`/`V` (no
 * longer horizontal/vertical once the matrix lands, so it can't stay an
 * H/V at all). Every H/V becomes a full L first (same as normalizeForBake,
 * inlined here rather than reused — see below); only then does PATH_LAYOUT
 * say which slots to transform, uniformly, for every remaining command.
 *
 * SE12 Slice 0: `A` no longer ALWAYS becomes cubics. When isSimilarity(m)
 * holds (the carve matrix on its own always does; composed with an
 * element's own transform, it does UNLESS the element itself was
 * non-uniformly scaled — a side-handle drag without shift), bakeArcSimilar
 * keeps it a true `A`, already fully baked (endpoint + params) in world
 * space — the per-command point loop below skips those, since re-running
 * them through transformPoint would double-bake the endpoint. Only when
 * bakeArcSimilar declines (non-similarity, or a degenerate arc it can't
 * parametrize) does this fall back to arcToCubics, exactly as before.
 * This duplicates normalizeForBake's cursor-walk rather than extending
 * it, because normalizeForBake's OTHER caller (the live path-drag helper
 * above, ~line 322) needs raw draggable cubic control points every frame
 * regardless of matrix shape — that contract doesn't change here.
 */
function _bakeMatrixIntoPath(pathEl, m) {
    const raw = new SVG.PathArray(pathEl.attr('d'));
    const similar = isSimilarity(m);
    const out = [];
    let curX = 0, curY = 0;
    for (const seg of raw) {
        const type = seg[0];
        if (type === 'A') {
            const baked = similar ? bakeArcSimilar({ x: curX, y: curY }, seg, m) : null;
            if (baked) {
                out.push(baked);
            } else {
                for (const c of arcToCubics({ x: curX, y: curY }, seg)) out.push(c);
            }
            curX = seg[6]; curY = seg[7];
        } else if (type === 'H') {
            out.push(['L', seg[1], curY]);
            curX = seg[1];
        } else if (type === 'V') {
            out.push(['L', curX, seg[1]]);
            curY = seg[1];
        } else {
            out.push(seg.slice());
            const end = endPoint(seg);
            if (end) { curX = end.x; curY = end.y; }
        }
    }
    out.forEach(seg => {
        if (seg[0] === 'A') return; // bakeArcSimilar already baked this one fully, in world space
        const layout = PATH_LAYOUT[seg[0]];
        if (!layout || !layout.pts) return; // Z, or (shouldn't occur here) H/V
        for (const [xi, yi] of layout.pts) {
            const p = transformPoint(m, { x: seg[xi], y: seg[yi] });
            seg[xi] = p.x;
            seg[yi] = p.y;
        }
    });
    pathEl.attr('d', out.map(seg => seg.join(' ')).join(' '));
}

// Standard 4-cubic circle/ellipse Bezier approximation constant
// (kappa = 4/3 * (sqrt(2) - 1)), same value used industry-wide.
const KAPPA = 0.5522847498;

/**
 * Convert a rect / circle / ellipse to a path `d` string. Used by
 * flattenTransform before baking a non-identity matrix — primitives
 * can't carry rotation/skew in their native attributes, so we promote
 * them to a path first and then bake the matrix into the d.
 *
 * SE8a / SA-ROUNDTRIP-1: circle/ellipse used to become two half-arcs
 * (sweep=0) — every one of them then hit _bakeMatrixIntoPath's arc-
 * corruption bug on every carve export (carveMatrix is never identity).
 * 4 cubics (kappa approximation) sidesteps the whole problem: a cubic's
 * control points transform correctly under ANY affine, so there's no
 * arc left to corrupt. (A generic user-drawn `A` — e.g. from a pasted
 * SVG — still goes through path-layout.js's arcToCubics at bake time;
 * this fixes the one guaranteed-common source, not just this instance.)
 * Returns '' if the geometry would be degenerate (zero size) or the
 * element type isn't a supported primitive.
 */
function _primitiveToPathData(el) {
    if (!el || typeof el.attr !== 'function') return '';
    const type = el.type;

    if (type === 'rect') {
        const x = +el.attr('x') || 0;
        const y = +el.attr('y') || 0;
        const w = +el.attr('width')  || 0;
        const h = +el.attr('height') || 0;
        if (w <= 0 || h <= 0) return '';
        return 'M ' + x + ' ' + y
             + ' L ' + (x + w) + ' ' + y
             + ' L ' + (x + w) + ' ' + (y + h)
             + ' L ' + x + ' ' + (y + h) + ' Z';
    }

    if (type === 'circle' || type === 'ellipse') {
        const cx = +el.attr('cx') || 0;
        const cy = +el.attr('cy') || 0;
        const rx = type === 'circle' ? (+el.attr('r') || 0) : (+el.attr('rx') || 0);
        const ry = type === 'circle' ? (+el.attr('r') || 0) : (+el.attr('ry') || 0);
        if (rx <= 0 || ry <= 0) return '';
        const kx = rx * KAPPA, ky = ry * KAPPA;
        return 'M ' + (cx + rx) + ' ' + cy
             + ' C ' + (cx + rx) + ' ' + (cy + ky) + ' ' + (cx + kx) + ' ' + (cy + ry) + ' ' + cx + ' ' + (cy + ry)
             + ' C ' + (cx - kx) + ' ' + (cy + ry) + ' ' + (cx - rx) + ' ' + (cy + ky) + ' ' + (cx - rx) + ' ' + cy
             + ' C ' + (cx - rx) + ' ' + (cy - ky) + ' ' + (cx - kx) + ' ' + (cy - ry) + ' ' + cx + ' ' + (cy - ry)
             + ' C ' + (cx + kx) + ' ' + (cy - ry) + ' ' + (cx + rx) + ' ' + (cy - ky) + ' ' + (cx + rx) + ' ' + cy
             + ' Z';
    }

    return '';
}
