/**
 * editor-ui.js - Mode management, toolbar sync, and selection highlights for VectorEditor.
 */
import { logAction } from '../core/action-log.js';
import { clearTouchConfirm } from './editor-touch-confirm.js';
import { el as getEl, queryAll, query } from './dom.js';
import { worldBbox } from './editor-coords.js';
import { isEmojiText } from './editor-emoji-burn.js';
import { fusLog } from '../core/fusion-bridge.js';
import { getElementLayer, setActiveLayer as _setActiveLayer, isLockedNode } from './layers.js';
import { isSelectableInTab } from './editor-tab-selectable.js';
import { SNAP_POLICY, clearSnapCursor, clearGridHover } from './editor-grid.js';
import { syncColorToggleSwatch } from './properties-shape.js';
import { setHandleCursor } from './editor-transform-handles.js';
import { SELECTION_COLOR, HOVER_OUTLINE_COLOR } from './editor-transform-handles.js';

// Per-mode help text shown in the floating status hint at the bottom of the
// editor canvas. Keeps the lessons-learned messages out of the toolbar so the
// affordance is visible without hover. See BUG-02 and BUG-06.
const MODE_HINTS = {
  cut:    'Cut — tap a line to split it there (snaps by GRID / GEOMETRY; Alt = exact). Tap a cut again to join.',
  stripe: 'Stripe — tap a line to split it into equal stripes of Colours A / B (/ C). Tap it again to re-stripe with the current settings.',
  select: 'Select — click a shape to pick it up, drag to move. Hold Shift for additional…',
  node:   'Nodes — click a shape to edit its anchor points. Drag the diamond handles to reshape.',
  draw:   'Pen — drag to draw freehand. A click leaves a dot (the stroke width).',
  text:   'Text — click on the canvas to start typing. Drag the text to move it.',
  line:   'Line — drag from start to end, or click point by point (double-click or Enter to finish, Backspace drops the last point, Esc cancels; click the first point to close).',
  rect:   'Rectangle — drag from one corner to the opposite corner.',
  circle: 'Circle — drag from center outward.',
  expand: 'Expand — use the Detail input + EXPAND button in the top bar to offset/outline your paths.',
  erase:  'Eraser — drag through shapes to cut them. Filled shapes get clipped; open strokes split at the cut (endcaps preserved). Width follows the stroke width.',
  lattice: 'Draw — drag to add a rail or a tie (Nodes: tap to place one). Drag an existing piece to move it instead.',
  shapeLattice: 'Contour — drag a handle to reshape the outline; tap an outline segment to style it.',
};

// Workflow audit #6: on a touch screen the mouse wording ("click", "Alt = exact", "double-click or Enter") is
// replaced -- the hint is where scissors and stripe explain themselves.
const TOUCH_MODE_HINTS = {
  cut:    'Cut — tap a line where to split it, then ✓. Tap a cut again to join.',
  stripe: 'Stripe — tap a line, then ✓, to split it into equal stripes of Colours A / B (/ C). Tap it again to re-stripe.',
  select: 'Select — tap a piece to pick it, drag it to move. Drag from empty space to aim, lift to pick. Two fingers pan.',
  node:   'Nodes — tap a shape to edit its points. Drag the diamond handles to reshape.',
  draw:   'Pen — drag to draw freehand. A tap leaves a dot (the stroke width).',
  line:   'Line — drag from start to end, or tap point by point, then Done (✓). Tap the first point to close.',
  text:   'Text — tap the canvas to start typing. Drag the text to move it.',
  lattice: 'Draw — drag to add a rail or a tie (Nodes: tap to place one). Drag an existing piece to move it.',
};
// the editor's pointer type reads 'mouse' until the canvas is first touched, so a phone (coarse pointer) counts too
const _isTouch = (editor) => (editor && editor._pointerType === 'touch')
  || (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
// Fred ("no hint please"): the per-tool help line (and the pen / selection tips) is off. The status line itself
// stays -- warnings and results still use it (setEditorStatusHint from the tools). Flip to bring the tips back.
const SHOW_TOOL_HINTS = false;
function _modeHint(editor, mode) {
  if (!SHOW_TOOL_HINTS) return '';
  return (_isTouch(editor) && TOUCH_MODE_HINTS[mode]) || MODE_HINTS[mode] || '';
}

// The click-path hint replaces the Line tool's mode hint (off with the other tool tips: SHOW_TOOL_HINTS) while the user is
// placing points click by click (Fred 2026-11-30: that feature moved from the Pen to the Line); toggled from
// editor-interaction.js.
export const ANCHOR_HINT_TEXT = 'Line (point by point) — keep clicking to add points • Click the first point to close • Double-click or Enter to finish • Backspace drops the last point • Esc to cancel';
export const ANCHOR_HINT = SHOW_TOOL_HINTS ? ANCHOR_HINT_TEXT : '';

// SE8c / SA-DECL-3: stroke-width padding around a selection/hover
// highlight's cloned outline — visual size, not gated per pointer type
// this turn (see editor-input.js's clickThresholdPx doc comment).
const HIGHLIGHT_STROKE_PAD_PX = 5;
/** A FILLED piece with no stroke of its own (a brick, a stone, a filled shape) is highlighted as an OUTLINE of its true shape: a
 *  line this many screen px wide (the selection outline's own ring, main/selection-outline.js SELECTION_OUTLINE.ringPx) and at
 *  most a very light tint, so the piece stays visible. (Fred 2026-12-31, "just a solid shape": the clone took the editor's
 *  0.5 in default stroke width + the pad, a stroke wider than a stone that hid it.) */
export const PIECE_HIGHLIGHT = Object.freeze({ linePx: 2, tintOpacity: 0.12 });
const hasOwnStroke = (el) => { const s = el.attr('stroke'); return !!s && s !== 'none' && (parseFloat(el.attr('stroke-width')) || 0) > 0; };

/** Restore the default hint for the editor's current mode. Useful when
 *  the Line tool's click path ends (cancel/commit) but the tool stays 'line'. */
export function restoreModeHint(editor) {
  setEditorStatusHint(_modeHint(editor, editor._currentMode));
}

// H5 MULTI-SELECT item 3 (Fred: "add a hint when expressly selecting an
// element"): declared strings, touch vs mouse, shown ONLY while exactly
// one element is selected. A separate table from MODE_HINTS (never
// reordering that one — a concurrent branch, seat C's own F18 cut tool,
// adds its own entry there) reacting to the SAME editorSelectionChanged
// event lattice-piece-panel.js already listens to, so no new signal is
// needed. Module-level (registered exactly once, this module only ever
// loads once per page) rather than threaded into _afterSelectionChange/
// _deselect below, so it stays a single, self-contained addition
// regardless of which of those two dispatches the event for a given
// change. "Selected by tap" is read loosely as "exactly one element is
// currently selected" — the event carries no how-it-got-selected signal,
// and a marquee/paste that happens to leave exactly one element selected
// showing the same hint is a harmless, unlikely edge case, not worth
// threading provenance through every selection path to exclude.
const SELECTION_HINT = {
  touch: 'Double-tap and hold another piece to add it to the selection',
  mouse: 'Shift+click to add',
};
document.addEventListener('editorSelectionChanged', (e) => {
  const { editor, selected } = e.detail || {};
  if (!editor || editor._anchorMode) return; // never steal the Line tool's click-path ANCHOR_HINT
  if (!SHOW_TOOL_HINTS) return; // Fred: "no hint please"
  if (selected && selected.length === 1) {
    setEditorStatusHint(SELECTION_HINT[editor._pointerType === 'mouse' ? 'mouse' : 'touch']);
  } else {
    restoreModeHint(editor);
  }
});

/** Set the editor status-hint text. Called by setMode + anchor-mode helpers. */
export function setEditorStatusHint(text) {
  const hint = document.getElementById('editorStatusHint');
  if (!hint) return;
  if (text == null || text === '') {
    hint.style.display = 'none';
    hint.textContent = '';
  } else {
    hint.style.display = 'block';
    hint.textContent = text;
  }
}

// Workflow audit #1 (phone): the editor opened on the Pen, so the first one-finger pan drew a stroke across the
// design. It now opens on the last "working" tool (Select, the lattice tools, scissors, stripe) -- never a drawing
// tool -- or Select.
const OPENING_MODE_KEY = 'bspline.editor.openingMode';
// (not 'lattice' / 'shapeLattice': Fred 2026-12-25, the Lattice tab's draw action and its Contour handles come with the selected
// region -- opening the editor never arms one)
const REMEMBERED_MODES = new Set(['select', 'node', 'cut', 'stripe']);
function _rememberOpeningMode(mode) {
    if (!REMEMBERED_MODES.has(mode)) return;
    try { localStorage.setItem(OPENING_MODE_KEY, mode); } catch (_) { /* private mode: Select next time */ }
}
/** The tool the editor opens on: the last remembered working tool, else Select. */
export function openingMode() {
    let m = null;
    try { m = localStorage.getItem(OPENING_MODE_KEY); } catch (_) { /* unavailable */ }
    return REMEMBERED_MODES.has(m) ? m : 'select';
}

export function setMode(editor, mode) {
    const wasDrawing = !!editor._isDrawing;
    const wasEditingText = !!editor._editingTextEl;
    try { fusLog(`[STROKE] setMode  from=${editor._currentMode}  to=${mode}  wasDrawing=${wasDrawing}  wasEditingText=${wasEditingText}  hasCurrentPath=${!!editor._currentPath}`); } catch (_) {}
    if (editor._editingTextEl) editor._commitText();
    if (editor._isDrawing) editor._cancelDrawing();
    clearTouchConfirm(editor); // a pending scissors / stripe check + X belongs to the tool being left
    editor._touchAim = null;
    editor._aimSelect = null; // an aim-select in progress belongs to the tool being left

    editor._currentMode = mode;
    logAction('tool', { mode });
    _rememberOpeningMode(mode);
    updateToolbarVisibility(editor, mode, editor._selectedElement);
    // MOB3: the mobile drawer (editor-drawer.js) needs to know a tool
    // switch happened — whether the new mode has its own options tab, and
    // whether to snap open at peek (Lattice only, per the dispatch) — via
    // a custom event rather than an import here, same decoupling
    // layers.js's own editorLayersChanged already uses for properties-
    // lattice.js: this core module stays unaware the drawer exists at all.
    if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
        document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { editor, mode } }));
    }
    // SE7a: a mode switch invalidates the hover snap-cursor (it read the
    // OLD mode's policy) — clear it; handleMove redraws it on the next move.
    clearSnapCursor(editor);
    // T31: same reason — the grid hover highlight also reads the mode's
    // own SNAP_POLICY.
    clearGridHover(editor);
    // T81 item 1: same reason — a Shape Lattice handle hover read by the
    // OLD mode must not leave the grab cursor stuck after switching away.
    editor._shapeHandleHover = null;
    editor._shapeArcPress = null; // F27 item 2 arc pull: a pending arc press is the old mode's too
    editor._railEndHover = null; // T81 item 7: same, for the lattice rail-end handle
    setHandleCursor(null);
    // The lattice is meaningless invisible — turn the grid on the moment
    // the tool is picked rather than leaving the user to find SHOW first.
    if (mode === 'lattice' && editor._grid && !editor._grid.visible) {
        editor.setGrid({ visible: true });
    }

    // Update active class on buttons -- scoped to Artwork's OWN toolbar wrapper specifically
    // (F35 advisor: Brick/Photo's own tool buttons are ALSO `.tool-btn`, with their own
    // independent active-tool state; a bare `.editor-sidebar .tool-btn` query used to reach them
    // too and toggle them all OFF on every setMode call -- confirmed live: selecting Brick's own
    // Brush tool, which arms this exact generic mode system via `editor.setMode('brickBrush')`,
    // left `brickTool_brush` un-highlighted immediately after the click since `brickTool_brush`
    // never matches the `tool${Mode}` id convention this loop checks for).
    const btns = queryAll('#editorToolbarArtwork .tool-btn');
    btns.forEach(btn => {
        // SA-DEAD-7: the 3 "special case" branches this generic toggle used
        // to be followed by (draw/select/node) were provably redundant —
        // each one only ever ran `.add('active')` in the exact case this
        // toggle had already just set true. Removed; nothing else in this
        // loop depended on them.
        // the Contour region's mode is Select with its handles (Fred 2026-12-25: no tool button of its own)
        btn.classList.toggle('active', btn.id === `tool${mode.charAt(0).toUpperCase() + mode.slice(1)}` || (mode === 'shapeLattice' && btn.id === 'toolSelect'));
    });

    const container = getEl('editorSVGContainer');
    if (container) {
        container.classList.remove('mode-select', 'mode-draw', 'mode-line', 'mode-text', 'mode-circle', 'mode-rect', 'mode-node');
        container.classList.add(`mode-${mode}`);
    }

    // Restore handles refresh on mode switch
    editor._updateHandles();
    editor._updateSelectionHighlight();

    // Update the floating status hint at the bottom of the canvas so users
    // can see what the current tool does without hunting for tooltips.
    setEditorStatusHint(_modeHint(editor, mode));
}

/**
 * SE8c / SA-DECL-2: the five parallel if/hidden-toggle blocks that used to
 * live in updateToolbarVisibility, declared as one table — a new property
 * group is one entry here, not a sixth hand-rolled block. Each predicate
 * is `(rawMode, el, currentMode) => visible`; a key starting with '.' or
 * '#' is resolved via querySelector, everything else via getElementById
 * (applyToolbarGroups below does the resolving).
 *
 * `rawMode` vs `currentMode` is a real, PRE-EXISTING distinction this
 * table preserves rather than smooths over: updateToolbarVisibility has
 * two call sites (_afterSelectionChange below, and editor.js's own
 * selection-sync path) that invoke it as `updateToolbarVisibility(editor)`
 * — no mode/el args at all, only ever on a selection change, not a mode
 * switch. Font/Symbol/the divider/Stroke read `rawMode` (so that
 * parameterless call computes `isTextMode` from `undefined`, i.e. leaves
 * their visibility exactly where the last real setMode() call left it —
 * not re-derived from the current selection); AutoNodes/the Lattice panel
 * read `currentMode` (SE7a's own `editor._currentMode || mode` fallback,
 * but historically applied ONLY to those two). Both behaviors are kept
 * byte-for-byte; SA-DECL-2 declares the existing rules, it doesn't change
 * which one each group follows.
 *
 * NOT declared here: `editorTouchActionsGroup` (SE7m) — its visibility is
 * entirely the `(pointer: coarse)` CSS media query (styles/editor.css),
 * independent of editor._currentMode BY DESIGN (it must show in every
 * tool on a touch device). Adding a mode-keyed predicate for it here
 * would imply a mode dependency that doesn't exist and isn't this turn's
 * to add (SE8c: no behaviour change).
 */
export const TOOLBAR_GROUPS = {
  editorFontGroup: (rawMode, el) => rawMode === 'text' || !!(el && el.type === 'text'),
  editorSymbolKeyboardToggle: (rawMode, el) => rawMode === 'text' || !!(el && el.type === 'text'),
  editorExpandGroup: (rawMode) => rawMode === 'expand',
  '.property-divider': (rawMode, el) =>
    TOOLBAR_GROUPS.editorFontGroup(rawMode, el) || TOOLBAR_GROUPS.editorExpandGroup(rawMode),
  // Hide stroke group in expand mode (no room) and text mode (text uses
  // fill, not stroke — the stroke input doesn't apply).
  editorStrokeGroup: (rawMode, el) =>
    !TOOLBAR_GROUPS.editorExpandGroup(rawMode) && !TOOLBAR_GROUPS.editorFontGroup(rawMode, el),
  editorAutoNodesGroup: (rawMode, el, currentMode) => currentMode === 'lattice', // SE7a
  // (the Lattice panel is no tool's: it mounts with the Lattice tab, editor/lattice-side-column.js -- Fred 2026-12-25)
  // (editorStripePanel's entry retired, F27 item 3 / turn 195: the Stripe settings are the context bar's Stripe row,
  // main/editor-tool-bar.js; the panel stays hidden)
};

/** Does `panelId` still contain its own `contentId` (true when either is absent -- the old behaviour)? */
export function panelHoldsContent(panelId, contentId) {
  const panel = getEl(panelId), content = getEl(contentId);
  return !panel || !content || panel.contains(content);
}

function _resolveGroupNode(key) {
  return (key[0] === '.' || key[0] === '#') ? query(key) : getEl(key);
}

/** Apply every TOOLBAR_GROUPS entry's 'hidden' class. Exported for the
 *  same reason the table itself is: a caller that only needs to re-sync
 *  visibility (no snap/expand-button work) can call this directly. */
export function applyToolbarGroups(rawMode, el, currentMode) {
  for (const [key, visible] of Object.entries(TOOLBAR_GROUPS)) {
    const node = _resolveGroupNode(key);
    if (node) node.classList.toggle('hidden', !visible(rawMode, el, currentMode));
  }
}

/** T32: enable/disable #editorUndo/#editorRedo to match whether there's
 *  actually anything to undo/redo — the SAME conditions undo()/redo()
 *  themselves check (editor.js), read back here rather than re-derived,
 *  so the buttons can never disagree with what clicking them would
 *  actually do. Called from editor.js's pushState/undo/redo (the 3
 *  places the stacks can change) — a no-op if the buttons aren't in this
 *  host's DOM. */
export function updateHistoryButtons(editor) {
  const undoBtn = getEl('editorUndo');
  const redoBtn = getEl('editorRedo');
  const route = _historyRoute();
  if (undoBtn) undoBtn.disabled = route ? !route.canUndo() : !(editor._undoStack && editor._undoStack.length >= 2);
  if (redoBtn) redoBtn.disabled = route ? !(route.redo && route.canRedo()) : !(editor._redoStack && editor._redoStack.length);
}

/** Fred ("changing wood frame doesn't make an undo step"; seat D measured: on the Frame tab the toolbar Undo ran the
 *  ARTWORK stack): the stack the editor's Undo / Redo -- the buttons AND Ctrl+Z -- act on, when the active tab declares
 *  its own (main/editor-tabs.js EDITOR_TABS `undo`, the stacks in main/frame-panel.js EDITOR_UNDO_STACKS):
 *  { undo, canUndo, redo, canRedo } (redo null = none: the button is disabled, nothing runs), or null = the editor's. */
let _historyRoute = () => null;
export function setHistoryRoute(fn) { _historyRoute = fn; }
export function routedUndo(ownUndo) { const r = _historyRoute(); return r ? r.undo() : ownUndo(); }
export function routedRedo(ownRedo) { const r = _historyRoute(); return r ? (r.redo ? r.redo() : undefined) : ownRedo(); }

export function updateToolbarVisibility(editor, mode, el) {
    // SE7a: some callers (e.g. _afterSelectionChange below) call this
    // without a `mode` arg on a selection change, not a mode switch —
    // editor._currentMode is always the authoritative source; falling
    // back to the (possibly stale/undefined) param would let a selection
    // change silently re-enable a SNAP button this same function just
    // dimmed for the real current mode. (TOOLBAR_GROUPS' own doc comment
    // explains why only SOME groups use this fallback.)
    const currentMode = editor._currentMode || mode;
    applyToolbarGroups(mode, el, currentMode);

    // Dim GRID/GEOMETRY where they can't apply — 'none' (erase/expand:
    // nothing to snap) and 'always' (lattice: already always grid-snapped,
    // neither toggle could change that) both make the buttons misleading
    // if left live. H1: both toggles share the same dim condition (the
    // POLICY gate is about whether snapping applies at all, not which
    // kind), so one check drives both buttons.
    const policy = SNAP_POLICY[currentMode] || 'point';
    const snapDisabled = policy === 'none' || policy === 'always';
    const gridSnapBtn = getEl('editorSnapGrid');
    if (gridSnapBtn) gridSnapBtn.classList.toggle('disabled', snapDisabled);
    const geometrySnapBtn = getEl('editorSnapGeometry');
    if (geometrySnapBtn) geometrySnapBtn.classList.toggle('disabled', snapDisabled);

    // SA-DEAD-4: `#editorSelectPanel`'s "selection details" lookup/toggle
    // removed — the id doesn't exist in the palette markup (a documented
    // prior cleanup, properties-panels.js's own header comment, already
    // dropped it); this was a second, later reference to the same
    // already-removed id, provably a no-op every time.

    // SA-DEAD-8: the symbol-keyboard auto-hide block here computed a real
    // condition and did nothing with it (empty body — its own comment
    // said the real logic lived in "tool click listeners", but neither
    // tools/mode-tools.js nor tools/action-tools.js ever touched this
    // panel). Removed rather than resurrected; if the described
    // auto-hide-on-non-text-tool behavior is wanted, it needs real code,
    // not this empty shell.

    // the emoji burn: Expand on a text of emoji burns it in as Vector (editor-expand.js), so its button says so
    const runExpand = getEl('editorRunExpand');
    if (runExpand) runExpand.textContent = isEmojiText(el) ? 'BURN IN' : 'EXPAND';

    const expandBtn = getEl('toolExpand');
    // Ensure Expand tool is always visible in the new Native CAD layout
    if (expandBtn) {
        expandBtn.classList.remove('hidden');
    }
}

/**
 * Both selection and hover highlights have the same shape: text gets a
 * filled rounded-rect behind the bbox; everything else gets a translucent
 * stroke clone of itself. The variants differ only in colors, opacities,
 * and whether the highlight goes behind the original (selection only).
 */
function _renderHighlight(editor, el, color, opts) {
    if (!el || !editor._draw || !editor._highlightLayer) return null;
    const { textFillOpacity, textStrokeOpacity, lineStrokeOpacity, back } = opts;
    let shape;
    if (el.type === 'text') {
        // worldBbox bakes the element's transform into the bbox so the
        // highlight follows drag-translated text instead of staying at
        // the local x/y attrs.
        const b = worldBbox(el);
        shape = editor._highlightLayer.rect(b.w + 0.1, b.h + 0.04)
            .move(b.x - 0.05, b.y - 0.02)
            .fill({ color, opacity: textFillOpacity })
            .radius(0.04);
        if (textStrokeOpacity) shape.stroke({ color, width: 0.02, opacity: textStrokeOpacity });
    } else {
        const piece = !hasOwnStroke(el); // a filled piece: its outline, not a stroke the size of the editor's pen
        const sw = piece ? 0 : (parseFloat(el.attr('stroke-width')) || editor._strokeWidth);
        const tol5px = piece ? editor._getDynamicTolerance(PIECE_HIGHLIGHT.linePx) / 2 : editor._getDynamicTolerance(HIGHLIGHT_STROKE_PAD_PX);
        shape = el.clone()
            .fill(piece ? { color, opacity: PIECE_HIGHLIGHT.tintOpacity } : 'none')
            .stroke({ color, width: sw + (tol5px * 2), opacity: piece ? 1 : lineStrokeOpacity })
            .removeClass('svg-selected')
            .removeClass('svg-hover')
            .attr('pointer-events', 'none');
        editor._highlightLayer.add(shape);
    }
    if (back) shape.back();
    return shape;
}

/** Fred ("highlight selection preview"): the hover outline for a piece that WILL be selected (the box select's live
 *  preview, editor-marquee.js). Returns the drawn shape (the caller removes it). */
export function renderPreviewHighlight(editor, el) {
    return _renderHighlight(editor, el, HOVER_OUTLINE_COLOR, {
        textFillOpacity: 0.15, textStrokeOpacity: 0, lineStrokeOpacity: 0.8, back: false,
    });
}

export function updateSelectionHighlight(editor) {
    // Tear down the legacy single-handle if anything still uses it.
    if (editor._selectionHighlight) {
        editor._selectionHighlight.remove();
        editor._selectionHighlight = null;
    }
    if (editor._selectionHighlights) {
        for (const h of editor._selectionHighlights) {
            try { h.remove(); } catch (_) {}
        }
    }
    editor._selectionHighlights = [];

    const sel = editor._selectedElements || [];
    if (!sel.length) return;
    // Hide selection glow in Node Edit mode for clearer point selection.
    if (editor._currentMode === 'node') return;

    // Render a yellow halo for each selected element so the user sees
    // exactly which shapes are in the set (in addition to the combined
    // bbox + transform handles drawn by updateHandles).
    for (const el of sel) {
        const h = _renderHighlight(editor, el, SELECTION_COLOR, {
            textFillOpacity: 0.1,
            textStrokeOpacity: 0.5,
            lineStrokeOpacity: 0.4,
            back: true,
        });
        if (h) editor._selectionHighlights.push(h);
    }
    // Keep _selectionHighlight pointing at the primary's halo for any
    // legacy code that reads it (e.g. updateSelectionHighlight callers
    // that .remove() it directly).
    editor._selectionHighlight =
        editor._selectionHighlights[editor._selectionHighlights.length - 1] || null;
}

export function select(editor, selectedEl) {
    if (!selectedEl || isLockedNode(selectedEl)) return; // item 55: a locked node (the grout) is never selected
    if (!isSelectableInTab(editor, selectedEl)) return; // Fred: no brick selected in Artwork, no art in Brick
    const cur = editor._selectedElements || [];
    if (cur.length === 1 && cur[0] === selectedEl) return;  // idempotent
    editor._deselect();
    editor._selectedElements = [selectedEl];
    _afterSelectionChange(editor, selectedEl);
}

/** Add `el` to the multi-selection, or remove it if it's already in
 *  there (shift-click toggle). The most recently added element is
 *  treated as the primary — toolbar inputs read from it per the
 *  user's "last clicked wins" preference. */
export function selectAdd(editor, el) {
    if (!el || isLockedNode(el) || !isSelectableInTab(editor, el)) return;
    const cur = (editor._selectedElements || []).slice();
    const idx = cur.indexOf(el);
    if (idx >= 0) {
        try { el.removeClass('svg-selected'); } catch (_) {}
        cur.splice(idx, 1);
        editor._selectedElements = cur;
        _afterSelectionChange(editor, cur[cur.length - 1] || null);
        return;
    }
    cur.push(el);
    editor._selectedElements = cur;
    _afterSelectionChange(editor, el);
}

/** Replace the selection with a fresh set (marquee finalize). */
export function selectMany(editor, els) {
    editor._deselect();
    const arr = (els || []).filter((el) => el && !isLockedNode(el) && isSelectableInTab(editor, el));
    editor._selectedElements = arr;
    _afterSelectionChange(editor, arr[arr.length - 1] || null);
}

/** Shared "after the selection set changed" tail. Syncs toolbar to
 *  the primary, re-renders highlights + handles, fires onSelect. */
function _afterSelectionChange(editor, primary) {
    if (primary) {
        // Ensure the 'svg-selected' class is on every element in the
        // set (callers don't have to remember).
        for (const el of editor._selectedElements) {
            try { el.addClass('svg-selected'); } catch (_) {}
        }
        // BUG-26: clicking an asset switches the editor's active layer
        // to that asset's layer — so the user can immediately edit it
        // without having to manually pick its layer in the panel first.
        // applyLayerState's deselect-on-mismatch rule no longer fires
        // because the active layer is now in sync with the selection.
        try {
            const elemLayer = getElementLayer(primary);
            if (elemLayer != null && String(elemLayer) !== String(editor._activeLayer)) {
                _setActiveLayer(editor, elemLayer);
            }
        } catch (_) { /* defensive: selection sync must not crash on bad markup */ }

        // NOTE: _setActiveLayer (called above) already calls _syncLegacySelect,
        // which keeps the hidden #editorLayerSelect in sync. A redundant direct
        // write here was removed — it used the wrong "0" fallback and bypassed
        // the shim's proper sync logic. (Bug-5 / legacy-select migration task.)

        if (primary.type === 'text') {
            const f = primary.font();
            editor._fontFamily = f.family || editor._fontFamily;
            const parsedSize = parseFloat(f.size);
            if (!isNaN(parsedSize) && parsedSize > 0) editor._fontSize = parsedSize;
            const ffEl = getEl('editorFontFamily');
            const fsEl = getEl('editorFontSize');
            if (ffEl && Array.from(ffEl.options).some(o => o.value === editor._fontFamily)) {
                ffEl.value = editor._fontFamily;
            }
            if (fsEl) fsEl.value = editor._fontSize;
        } else {
            editor._strokeWidth = parseFloat(primary.attr('stroke-width')) || editor._strokeWidth;
        }

        // SE9: reflect the selected element's own color into the toolbar
        // (control shows what's selected) and into editor._color (so a
        // swatch click or the next new shape follows what you just
        // clicked on, matching the stroke-width sync above).
        try {
            const strokeAttr = primary.attr('stroke');
            const fillAttr = primary.attr('fill');
            const primaryColor = (strokeAttr && strokeAttr !== 'none') ? strokeAttr
                : (fillAttr && fillAttr !== 'none') ? fillAttr
                : null;
            if (primaryColor) {
                editor._color = primaryColor;
                const colorEl = getEl('editorColor');
                if (colorEl) colorEl.value = primaryColor;
                // T28: the visible control is now a toggle button, not this
                // (hidden) native input — its own .value= write above fires
                // no event, so the button's swatch needs this explicit sync.
                syncColorToggleSwatch(primaryColor);
            }
        } catch (_) { /* defensive: selection sync must not crash on bad markup */ }
    }

    if (editor._hoverHighlight) {
        editor._hoverHighlight.remove();
        editor._hoverHighlight = null;
    }
    if (editor._hoveredElement) editor._hoveredElement.removeClass('svg-hover');

    editor._updateHandles();
    editor._updateSelectionHighlight();
    updateToolbarVisibility(editor);
    if (editor._onSelect) editor._onSelect(primary);
    // UI5 items 1-4: the ONE selection-changed signal a NEW panel section
    // (lattice-side-column.js's per-piece override mini panel) reacts to —
    // no selection-changed event existed before this. editor._deselect()
    // (editor.js) fires the SAME event on its own tail, so a listener never
    // needs a second hook to notice "nothing is selected any more".
    document.dispatchEvent(new CustomEvent('editorSelectionChanged', {
        detail: { editor, primary, selected: editor._selectedElements || [] },
    }));
}

export function setHover(editor, el) {
    if (editor._hoveredElement === el) return;

    if (editor._hoverHighlight) {
        editor._hoverHighlight.remove();
        editor._hoverHighlight = null;
    }
    if (editor._hoveredElement) editor._hoveredElement.removeClass('svg-hover');

    editor._hoveredElement = el;
    // Suppress hover halo over any element already in the selection —
    // not just the primary — so the cyan ring doesn't stack on top of
    // the yellow halo for every other shape in a multi-select.
    if (!el || (editor._selectedElements || []).includes(el)) return;

    editor._hoverHighlight = _renderHighlight(editor, el, HOVER_OUTLINE_COLOR, {
        textFillOpacity: 0.15,
        textStrokeOpacity: 0,
        lineStrokeOpacity: 0.8,
        back: false,
    });
    if (el.type === 'text' && editor._hoverHighlight) {
        editor._hoverHighlight.attr('pointer-events', 'none');
    } else if (editor._hoveredElement) {
        editor._hoveredElement.addClass('svg-hover');
    }
}

/**
 * Removes the geometry snap target highlight and reticle marker.
 */
export function clearSnapTargetHighlight(editor) {
    if (!editor) return;
    if (editor._snapTargetHighlight) {
        try { editor._snapTargetHighlight.remove(); } catch (_) {}
        editor._snapTargetHighlight = null;
        editor._snapTargetHighlightEl = null;
    }
    if (editor._snapTargetMarker) {
        try { editor._snapTargetMarker.remove(); } catch (_) {}
        editor._snapTargetMarker = null;
    }
}

/**
 * Highlights the target geometry and draws a snap indicator reticle at target (x, y).
 */
export function updateSnapTargetHighlight(editor, target, color = '#00e5ff') {
    if (!editor) return;
    if (!target) {
        clearSnapTargetHighlight(editor);
        return;
    }

    // 1. Highlight target element if present and on sketch layer
    if (target.el && editor._highlightLayer) {
        if (!editor._snapTargetHighlight || editor._snapTargetHighlightEl !== target.el) {
            if (editor._snapTargetHighlight) {
                try { editor._snapTargetHighlight.remove(); } catch (_) {}
                editor._snapTargetHighlight = null;
            }
            editor._snapTargetHighlight = _renderHighlight(editor, target.el, color, {
                textFillOpacity: 0.2, textStrokeOpacity: 0.8, lineStrokeOpacity: 0.9, back: false,
            });
            editor._snapTargetHighlightEl = target.el;
        }
    } else if (editor._snapTargetHighlight) {
        try { editor._snapTargetHighlight.remove(); } catch (_) {}
        editor._snapTargetHighlight = null;
        editor._snapTargetHighlightEl = null;
    }

    // 2. Draw snap target reticle on _handleLayer
    const layer = editor._handleLayer;
    if (layer) {
        const r = editor._getDynamicTolerance ? editor._getDynamicTolerance(6) : 0.06;
        if (!editor._snapTargetMarker || !editor._snapTargetMarker.node || !editor._snapTargetMarker.node.isConnected) {
            editor._snapTargetMarker = layer.circle(0)
                .fill({ color, opacity: 0.25 })
                .attr({ 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none' });
        }
        editor._snapTargetMarker
            .stroke({ color, width: 2 })
            .radius(r)
            .center(target.x, target.y);
        if (typeof editor._snapTargetMarker.front === 'function') editor._snapTargetMarker.front();
    }
}
