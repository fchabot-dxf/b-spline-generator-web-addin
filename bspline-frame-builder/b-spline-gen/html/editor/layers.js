/**
 * Layers — unlimited layers panel for the SVG editor.
 *
 * Data model: editor._layers is an array of layer objects. The minimal
 * shape is { id, name, visible }; every layer also carries a set of
 * per-pass CNC tooling fields (see TOOLING_DEFAULTS below). These came
 * from the old P.stampLayers model and now live on editor layers so the
 * two layer systems can collapse into one (each editor layer = one
 * stamp pass). See Step 1 of the stamp-layer → editor-layer unification.
 *
 *   - id: stable string used as data-layer on SVG elements
 *   - name: user-editable display name (defaults to "Layer N")
 *   - visible: bool (default true); the MASTER switch — off, the layer is
 *              off everywhere: hidden in the editor, not carved, not
 *              draped, not exported. `carve`/`showColor` keep their
 *              stored values while hidden, so turning it back on restores
 *              exactly what was there before (T27 FINAL — replaces SE10's
 *              independent-axes design; see isCarved/isExported/showsColor
 *              below, the one place these three fields' effective rules
 *              live).
 *   - carve: bool (default true); this layer's presence in the 3D relief
 *            (mask generation + heightfield), gated by visible too — see
 *            isCarved. There is no separate drape3d field; "3D" IS this
 *            toggle (T27 dropped the earlier standalone drape tag).
 *   - showColor: bool (default true); whether the layer draws in its own
 *                elements' colors or one neutral color, in the editor
 *                canvas (display-only override, a CSS class, never a
 *                rewrite of elements' stored stroke/fill) and, gated by
 *                visible too, painted on the 3D mesh (seat A's drape).
 *                Never disabled in the UI. See showsColor below.
 *   - depth, profile, angle: tool + plunge for this pass
 *   - tx/ty/rotation/scale/mirrorX/mirrorY: per-pass transform
 *   - blur, smoothing, suppression, edgeFilletRadius, filletPower:
 *     rasterizer knobs
 *   - pattern (SE7i, optional): this layer's own Lattice generator
 *     settings (see editor-lattice-pattern.js's PATTERN_DEFAULTS shape),
 *     set the first time Generate/Regenerate runs on this layer. Absent
 *     on every layer that has never used the Lattice tool — read via
 *     that file's own getLayerPattern(editor), never a raw field access,
 *     so a missing pattern reads as PATTERN_DEFAULTS everywhere
 *     consistently. Per-layer (not once per file) so two layers can each
 *     run their own independent lattice with their own seed/orientation/
 *     colors/widths.
 *
 * editor._activeLayer is the id of the active (editable) layer.
 *
 * Compatibility (SA-DEAD-6, corrected): a hidden <select
 * id="editorLayerSelect"> is kept in sync (`_syncLegacySelect` below) —
 * checked directly, no read/write of it remains in editor-ui.js,
 * editor-text-session.js, or editor-io.js today (editor-ui.js reaches
 * the active layer through `_setActiveLayer` instead; see its own
 * comment at editor-ui.js:356-359). The shim is self-contained inside
 * this file now. Kept rather than removed because an external
 * (Fusion-side/devtools) consumer of `#editorLayerSelect`'s `.value`/
 * `.options` can't be ruled out from this repo alone.
 */
import { el, on } from './dom.js';
import { refreshOutlinePreview } from './editor-outline-preview.js';
import { dbg } from '../core/debug.js';
import { commitEdit } from './editor-commit.js';
import { FRAME_LABELS } from '../core/frame-labels.js';
import { showToast } from '../core/toast.js';
import { featureIdOf, featureLayersOf, isBrickLayerRecord } from '../core/stamp/order.js';
import { SURFACE_FOLLOW_NEW } from '../core/stamp/pass-fields.js';
import { STAMP_PLACEMENTS, STAMP_PLACEMENT_DEFAULT } from '../core/stamp/placement.js';
import { syncCanvasSide, canvasSide, layerSide } from './back-view.js';

/**
 * SE12 T36: which geometry a layer's Fusion export uses — an EXPLICIT
 * per-layer pick, never inferred from the geometry itself (Fred: "Don't
 * choose automatically"). Declared as data (value/label/hint) rather than
 * three hand-written buttons, so the sidebar picker renders from this
 * table and a future value is one entry here, not a UI rewrite.
 * 'centerline' is the default — today's only behavior, so a document
 * saved before this field existed needs no migration (see
 * applyToolingDefaults below). Nothing reads this field yet: the derived
 * outline preview is Slice 3 and the export swap is Slice 4 — this slice
 * only lets the user record the choice.
 */
export const FUSION_GEOMETRY = Object.freeze([
  { value: 'centerline', label: 'Centerline', hint: "The line's path — V-bit / engraving." },
  { value: 'outline', label: 'Outline', hint: "The stroke's true edge — pockets & resin inlay." },
  { value: 'both', label: 'Both', hint: 'Centerline and outline together.' },
]);

/**
 * Default per-pass CNC tooling values applied to every new editor layer.
 * Mirrors the historical P.stampLayers[0] defaults from state.js so
 * existing behavior is preserved while the new model is rolled out.
 *
 * Each field here MUST stay in sync with what the rasterizer + apply-
 * stamp-layers pipeline reads. When migrating those readers from
 * P.stampLayers to editor._layers, update both sides together.
 *
 * SE10 / T27: carve/showColor live here too, despite not being CNC
 * tooling in the depth/profile/angle sense — `applyToolingDefaults`
 * (below) is the one mechanism that back-fills a MISSING field on every
 * layer-creation and every restore path (addLayer, editor-io.js's open()
 * and _reconcileLayersFromSvg), and duplicating that fill-in logic
 * bespoke for three more fields (the way `visible` gets, elsewhere) would
 * be more code for the same result. `visible` itself stays special-cased
 * (addLayer's own literal, editor-io.js's own restore line) rather than
 * moved here — not broken, not this turn's to touch.
 */
export const TOOLING_DEFAULTS = Object.freeze({
  depth: 0.25,
  profile: 'vbit',
  angle: 90,
  tx: 0,
  ty: 0,
  rotation: 0,
  scale: 1,
  mirrorX: false,
  mirrorY: false,
  blur: 0,
  smoothing: 15,
  suppression: 0.15,
  edgeFilletRadius: 0,
  filletPower: 2.2,
  carve: true,
  showColor: true,
  fusionGeometry: 'centerline',
});

/** Apply TOOLING_DEFAULTS to a partial layer object — fills only the
 *  fields that aren't already set. Lets the caller pass in overrides
 *  (e.g. when restoring a saved layer that had its own depth/profile)
 *  without losing them. Returns the same object for chaining. */
export function applyToolingDefaults(layer) {
  for (const key in TOOLING_DEFAULTS) {
    if (layer[key] === undefined) layer[key] = TOOLING_DEFAULTS[key];
  }
  return layer;
}

// ----------- Public read helpers (used elsewhere) -----------

/** The Stamp switch's own value (the Stamp checkbox reads it). Every CARVE gate reads carvesNow (below): Stamp AND not
 *  hidden (owner 2026-12-24). T27 FINAL: the one place the three fields' EFFECTIVE rules live —
 *  every gate (mask generation, heightfield, Fusion sketch, SVG download,
 *  canvas coloring, seat A's drape) reads a layer through these, never a
 *  raw `layer.carve`/`layer.showColor` check of its own, so the rule
 *  can't drift between call sites.
 *  Blind-spot audit B6 (Fred turn 207, "hidden is DISPLAY-ONLY", now fully): `visible` no longer gates carving.
 *  A hidden layer keeps its own carve setting -- it still carves the 3D and goes to the Carved component on Send,
 *  exactly as when shown; hiding only takes it off the CANVAS (isShown, below). */
export function isCarved(l) {
  return !!l && l.carve !== false;
}
/** Owner 2026-12-24 ("Hidden layers shouldn't be carved"; reverses turn 207 / audit B6 "hidden is display-only"; old boards
 *  too: "Old boards just use the new settings", MIGRATIONS 'hidden-not-carved'): what the eye hides is left out of the OUTPUT
 *  -- the heightfield (so the 3D, the STL download and the Send's bodies), the Send's sketches, the Bricks sketch and its
 *  outlines, the SVG download. What you see is what gets carved. The Stamp switch (`carve`, isCarved above) and Its own
 *  colours (`showColor`) are separate and keep their values.
 *  Does the layer reach the output at all (the Send, the SVG download; with isCarved, the heightfield)? */
export function isExported(l) {
  return !!l && l.visible !== false;
}
/** Does the layer cut the heightfield / go to the Carved component: its Stamp switch AND in the output (isExported). Every
 *  carve gate (the masks, the stamp passes, the Send's carve flags) reads this; the Stamp checkbox reads isCarved. */
export function carvesNow(l) {
  return isCarved(l) && isExported(l);
}
/** Is the layer SHOWN on the canvas (the outline preview, the boundary guide)? The output reads isExported (above). */
export function isShown(l) {
  return !!l && l.visible !== false;
}
export function showsColor(l) {
  return !!l && l.visible !== false && l.showColor !== false;
}
/** SE12 T36: whether a layer's export should include its OUTLINE geometry
 *  (the derived offset shape — Slice 3's preview and Slice 4's export swap
 *  are what will actually READ this; neither is built yet). Gated the
 *  same shape as the three above: the layer is SHOWN (isShown -- this gate drives the canvas preview),
 *  and the layer's own pick must not be the default 'centerline'
 *  (which means "no outline," same as every document saved before this
 *  field existed). `l.fusionGeometry || 'centerline'`, not a bare field
 *  read: every REAL layer has already been through applyToolingDefaults
 *  by the time anything calls this, but isCarved/showsColor both default
 *  safely on a missing key too (`!== false` reads undefined as "on," the
 *  same historical default) — matching that defensiveness here means a
 *  layer-shaped object that HASN'T been through applyToolingDefaults yet
 *  (a test mock, a future call site) reads as "no outline," the field's
 *  own declared default, not the opposite. */
export function showsOutline(l) {
  return isShown(l) && (l.fusionGeometry || 'centerline') !== 'centerline';
}

export function getElementLayer(node) {
  if (!node) return '0';
  const layer = node.attr('data-layer');
  return layer == null ? '0' : String(layer);
}

export function getActiveLayer(editor) {
  return editor._activeLayer === undefined || editor._activeLayer === null
    ? '0'
    : String(editor._activeLayer);
}

/** Auto-create a layer when the user starts drawing/typing on an empty
 *  editor (or when the active layer id points at nothing). Returns the
 *  id of the layer that should receive the new element. Called from
 *  drawing/text entry points so the user never has to click "+ Add"
 *  before starting to draw. skipUndo:true so the layer-creation
 *  collapses into the same undo step as the first stroke. */
export function ensureActiveLayer(editor) {
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  const current = layers.find(l => l.id === getActiveLayer(editor));
  // item 64: with NO active layer set, getActiveLayer's '0' fallback never hands new art a brick kind's own layer (a fresh
  // board has no layer since the layer stack, so a first wall's "Wall" layer can be id '0'); a Wall the user ACTIVATED still takes art
  const activeOk = !!current && !(editor._activeLayer == null && current.brickKind);
  if (layers.length > 0 && activeOk) return getActiveLayer(editor);

  // Either no layers exist yet, or the active id is stale (e.g. after
  // a delete left no replacement). Create a fresh "Layer 1" and make
  // it active. Bundle into the next user action's undo step.
  const created = addLayer(editor, { skipUndo: true });
  setActiveLayer(editor, created.id);
  return created.id;
}

/** Audit (batch 2): an element hidden on its own (display:none -- a Shape Lattice contour with Show contour off)
 *  is not there for picking or snapping, same as one on a hidden layer. The scissors, the Stripe tool and Select
 *  used to cut / stripe / select an invisible contour piece. */
/** F35 item 55: a LOCKED node (the grout shape) -- the Brick tab owns it: art tools never pick, select, snap to, cut,
 *  erase, move, restyle or delete it (only its element's re-lay or Clear > Bricks removes it). One attribute, read
 *  by every picker gate below and by editor-ui.js's selection. */
export const LOCKED_ATTR = 'data-locked';
export function isLockedNode(node) {
  const n = node && (node.node || node);
  return !!(n && typeof n.getAttribute === 'function' && n.getAttribute(LOCKED_ATTR) === '1');
}
function _hiddenItself(node) {
  const n = node && (node.node || node);
  return !!(n && typeof n.getAttribute === 'function' && n.getAttribute('display') === 'none');
}

/** Job timeline step 3 (seat D, slice 1): a layer whose own job-timeline step is left of the playhead (a
 *  'layer'-readOnly kind -- lattice rails/nodes, vector, bricks). Pushed onto the layer RECORD by
 *  main/job-timeline-lock.js's syncLayerLocks (resolved from P.jobTimeline there, main/ owns that read) -- a
 *  plain field, same shape as `visible`/`carve`, not the grout's per-NODE LOCKED_ATTR (a different concept: one
 *  whole layer going read-only, not one drawn shape the Brick tab owns). */
export function isJobLocked(layer) {
  return !!(layer && layer.jobLocked);
}

/** Layer lock (Fred 2026-10-18: "a layer I have already cut must not change"): a MANUAL, all-or-nothing lock the user
 *  sets on a Layers-panel row. A SEPARATE flag from jobLocked -- main/job-timeline-lock.js syncLayerLocks rewrites
 *  jobLocked on every timeline sync, which would wipe a manual lock -- but ONE mechanism: isLayerLocked reads both,
 *  and every gate below (isEditableByLayer / isOnVisibleLayer, so editor-hit.js and the marquee) goes through it.
 *  Stored only when true (absent = unlocked, so a board saved before the lock is byte-identical); persisted with the
 *  layer (editor-io.js _PERSISTED_LAYER_FIELDS); NOT part of Undo (editor.js _restoreState keeps the live flags). */
export function isUserLocked(layer) {
  return !!(layer && layer.userLocked);
}
export function isLayerLocked(layer) {
  return isJobLocked(layer) || isUserLocked(layer);
}
const _layerOfNode = (editor, node) => {
  const id = node && typeof node.attr !== 'function' && typeof node.getAttribute === 'function' // a plain DOM node or an svg.js one
    ? String(node.getAttribute('data-layer') ?? '0') : getElementLayer(node);
  return (Array.isArray(editor._layers) ? editor._layers : []).find((l) => String(l.id) === id) || null;
};
/** Is this drawn node on a layer the user locked? (The eraser, Clear and every picker ask this.) */
export function isOnUserLockedLayer(editor, node) {
  return isUserLocked(_layerOfNode(editor, node));
}
/** The toast every refused edit shows -- one wording, naming the layer. */
export function toastLayerLocked(layer) {
  showToast(`"${layer && layer.name}" is locked \u2014 unlock it in Features to change it`, 'warn');
}
/** Generate / Regenerate leave a locked layer exactly as it is (Fred's answer 3); say so, naming each. */
export function toastLayersLeftAsIs(layers) {
  for (const l of layers || []) showToast(`"${l.name}" is locked, left as it is`, 'warn');
}
/** The user-locked layers among `layerIds` (ids as strings), as records. */
export function userLockedLayersOf(editor, layerIds) {
  const ids = new Set((layerIds || []).filter((i) => i != null).map(String));
  return (Array.isArray(editor._layers) ? editor._layers : []).filter((l) => ids.has(String(l.id)) && isUserLocked(l));
}

/** Reopen the editor on `svg` (Cancel restoring the board as it was opened; a global Undo / Redo restoring a step's drawing)
 *  WITHOUT touching the lock (Fred 2026-10-18: a lock is a protection setting, not an edit): the layers that were locked
 *  stay locked, by id, and an unlock stays unlocked. The host is told (a commit) only when the reopened roster differed,
 *  so the saved drawing carries the lock too. */
export function reopenKeepingLocks(editor, svg, w, h) {
  const live = new Map((Array.isArray(editor._layers) ? editor._layers : []).map((l) => [String(l.id), isUserLocked(l)]));
  editor.open(svg, w, h);
  let changed = false;
  for (const l of Array.isArray(editor._layers) ? editor._layers : []) {
    const want = live.get(String(l.id));
    if (want === undefined || want === isUserLocked(l)) continue;
    if (want) l.userLocked = true; else delete l.userLocked;
    changed = true;
  }
  if (!changed) return;
  renderLayersPanel(editor);
  applyLayerState(editor);
  if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  else if (editor._onChange) editor._onChange();
}

/** Lock / unlock a layer. NOT an edit: no undo step, never touched by Undo / Redo (Fred 2026-10-18) -- it just
 *  repaints and asks the host to persist. Locking drops any selected piece of that layer. */
export function setLayerLocked(editor, id, locked) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find((l) => String(l.id) === String(id));
  if (!layer) return;
  if (locked) layer.userLocked = true; else delete layer.userLocked;
  if (locked) {
    const sel = (editor._selectedElements || []).filter((el) => getElementLayer(el) !== String(layer.id));
    if (sel.length !== (editor._selectedElements || []).length) {
      if (sel.length && typeof editor._selectMany === 'function') editor._selectMany(sel);
      else if (typeof editor._deselect === 'function') editor._deselect();
    }
  }
  renderLayersPanel(editor);
  applyLayerState(editor);
  if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  else if (editor._onChange) editor._onChange();
}

export function isEditableByLayer(editor, node) {
  const layerId = getElementLayer(node);
  if (layerId !== getActiveLayer(editor)) return false;
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  const layer = layers.find((l) => String(l.id) === layerId);
  return !isLayerLocked(layer) && !_hiddenItself(node) && !isLockedNode(node);
}

/** SE7h add-on (Fred: generated Rails/Ties/Nodes pieces were unclickable
 *  in Select/Node modes — generatePattern restores whatever layer was
 *  active BEFORE Generate ran, so its own new layers are never the
 *  active one, and isEditableByLayer above only ever allows the active
 *  layer through). Is `node`'s own layer simply VISIBLE — not
 *  necessarily the active one? Used ONLY by hit-testing/marquee in
 *  'select'/'node' modes (editor-hit.js's getNearbyElement,
 *  editor-marquee.js's finalizeMarquee) — drawing modes keep
 *  isEditableByLayer's active-layer-only rule unchanged, so you still
 *  draw onto the layer you're on, never accidentally onto whatever
 *  happens to be under the cursor. A node whose data-layer names no
 *  layer record at all (legacy/pre-layers content, or a test fixture
 *  with no _layers array) is always testable — the same "missing =
 *  true" default isCarved/isExported/showsColor above already use. */
export function isOnVisibleLayer(editor, node) {
  const layerId = getElementLayer(node);
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  const layer = layers.find((l) => String(l.id) === layerId);
  return (!layer || layer.visible !== false) && !isLayerLocked(layer) && !_hiddenItself(node) && !isLockedNode(node);
}

// ----------- Data ops -----------

function _nextLayerId(editor) {
  // Use a monotonic counter so deleted ids never collide with a re-added
  // layer. Stored on the editor so it persists for the session.
  if (typeof editor._nextLayerId !== 'number') {
    // Bootstrap from existing layer ids (handles loaded state).
    const existing = (editor._layers || []).map(l => Number(l.id)).filter(n => !isNaN(n));
    editor._nextLayerId = existing.length ? Math.max(...existing) + 1 : 0;
  }
  return String(editor._nextLayerId++);
}

/** EDITOR LAYER STACK (Fred 2026-11-23): a NEW layer is named by its TYPE -- 'Draw 1', 'Draw 2', ... (a first drawing
 *  on a board with a Wall and a Frame part was 'Layer 3'). The type's name for a plain drawing layer (main/layer-stack.js
 *  FEATURE_TYPES draw.label); a saved layer keeps the name it has (only a new one is named here). */
export const NEW_LAYER_TYPE_NAME = 'Vector';
/** Pure: '<type> N' with N one past the highest '<type> N' already in `layers` (never reuses a number on screen). */
export function typedLayerName(layers, type = NEW_LAYER_TYPE_NAME, taken = 0) {
  // `taken`: numbers already shown under that type though no layer is named so (item 12, Fred 2026-12-25: a generated Lattice
  // is named by its count in the tree, its layers are Rails / Ties / ...): the name goes one past those too
  const re = new RegExp(`^${type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} (\\d+)$`);
  const top = (Array.isArray(layers) ? layers : []).reduce((m, l) => { const k = re.exec((l && l.name) || ''); return k ? Math.max(m, Number(k[1])) : m; }, Math.max(0, Number(taken) || 0));
  return `${type} ${top + 1}`;
}

export function addLayer(editor, opts = {}) {
  if (!Array.isArray(editor._layers)) editor._layers = [];
  const id = opts.id != null ? String(opts.id) : _nextLayerId(editor);
  const name = opts.name || typedLayerName(editor._layers);
  const visible = opts.visible !== false;
  // Build the layer with identity fields first, then layer-in any
  // caller-supplied tooling overrides, then fill in unspecified tooling
  // fields from TOOLING_DEFAULTS. This lets future call sites override
  // depth/profile/etc. via opts without us having to enumerate them.
  const layer = { id, name, visible };
  if (opts.holdsBricks) layer.holdsBricks = true; // item 22 slice 1: a brick layer is DECLARED as one
  if (opts.brickKind) layer.brickKind = opts.brickKind; // item 64: a brick KIND's own layer (BRICK_KIND_LAYERS)
  // COVER (Fred 2026-12-27, "Yes, Cover for all new layers"; core/stamp/pass-fields.js coverOf): a NEW Vector / Lattice layer
  // sits on the terrain where it is painted, hiding the features below it. Only here, where a layer is MADE: a restored layer
  // keeps what it was saved with (absent = Add; main/app-init.js MIGRATIONS 'layer-new-cover'). A brick layer's own pass is the
  // bricks', whose Cover is P.brickSettings.cover.
  if (opts.cover !== false && !layer.holdsBricks && !layer.brickKind) layer.cover = true;
  // ORGANIC <-> FLAT (Fred 2026-12-27, "by default it follows the shape only"; core/stamp/pass-fields.js SURFACE_FOLLOW_NEW): a
  // NEW Vector / Lattice layer follows the terrain's shape, no texture, no plane. Only here too: a restored layer keeps what it
  // was saved with (absent = its suppression, as before; main/app-init.js MIGRATIONS 'layer-surface-follow-new').
  if (!layer.holdsBricks && !layer.brickKind) Object.assign(layer, SURFACE_FOLLOW_NEW);
  for (const key in TOOLING_DEFAULTS) {
    if (Object.prototype.hasOwnProperty.call(opts, key)) layer[key] = opts[key];
  }
  applyToolingDefaults(layer);
  editor._layers.push(layer);
  // item 64 "the active layer is untouched": a brick KIND's layer never takes the empty active slot (a fresh board has
  // no layer since the layer stack; art drawn after a first wall would otherwise land on "Wall")
  if (!editor._activeLayer && !opts.brickKind) editor._activeLayer = id;
  renderLayersPanel(editor);
  applyLayerState(editor);
  // Caller may pass {skipUndo:true} when this add is bundled with
  // another action (e.g. auto-create-on-first-draw — task 2) so the two
  // collapse into one undo step. Default is a discrete undo entry.
  // Audit (batch 3): skipUndo = BUNDLED -- no step AND no commit here; the calling operation (Generate, the first
  // draw, "move to new layer", a reset) commits once itself. The commit used to fire here anyway, persisting and
  // remasking a half-built state up to 3-4 times per first Generate.
  if (opts.skipUndo) return layer;
  if (typeof editor.pushState === 'function') editor.pushState();
  // UI4 item 6 (Fred, live: a layer added from the main sidebar vanished
  // when the editor reopened): every OTHER roster mutator below
  // (removeLayer/reorderLayer/setLayerVisible/setLayerCarve/
  // setLayerShowColor) calls this — addLayer was the one that didn't,
  // so a freshly-added EMPTY layer lived only in the in-memory
  // editor._layers, never reached P.editorSvg's persisted
  // data-editor-layers roster (editor-io.js's _serializeLayersAttr,
  // which already handles empty layers correctly — this was a missing
  // WRITE, not a missing read), and open()'s unconditional rebuild-
  // from-persisted-roster silently dropped it on the editor's next open.
  if (editor._onChange) editor._onChange();
  return layer;
}

// H20 item 6 (Fred: "after a few layers they just come back"): layers.js
// stays the lower-level module (editor-lattice-pattern.js already imports
// FROM it) — rather than reaching back UP into lattice-pattern concepts
// here (a circular import), this declares a generic "a layer is about to
// be removed" hook that any higher-level module can subscribe to. The
// Lattice/Shape-Lattice pattern system registers ITS OWN handler (see
// editor-lattice-pattern.js's own onLayerRemoved(...) call) to mark that
// kind permanently removed from its pattern, rather than layers.js needing
// to know anything about kinds/patterns at all.
const _removeHooks = [];
export function onLayerRemoved(fn) { _removeHooks.push(fn); }

/**
 * H20 item 5 (Fred: "selecting a layer should signal or highlight what
 * geometry it is momentarily but not forever, since it is distracting if
 * I'm working on the canvas"). Checked for a persistent active-layer
 * highlight/dim to remove first: NONE exists — `applyLayerState`'s own
 * `.inactive-layer` class (below) has carried no opacity/dimming since
 * Fred 2026-09-24 (`styles/editor.css`'s own comment: "shown layers keep
 * FULL opacity even when not active — no dimming; the active layer is
 * marked in the layer list instead"); today it's `pointer-events: none`
 * only. So this is a pure addition, not a replacement of anything.
 *
 * Declared once — duration, colour and the prefers-reduced-motion rule
 * all live HERE, in the one function any caller (today: the row click
 * handler, below) uses. Deliberately does NOT reuse editor-ui.js's own
 * `_renderHighlight` (the element-selection halo) — that module already
 * imports FROM this one (`getElementLayer`/`setActiveLayer`), so pulling
 * its private helper back in here would be a circular import; this is a
 * small, self-contained clone-and-thicken-the-stroke routine instead,
 * using the SAME `#ffcc00` selection colour for visual consistency.
 */
export const LAYER_FLASH_COLOR = '#ffcc00';
export const LAYER_FLASH_DURATION_MS = 1000;
const LAYER_FLASH_EXTRA_STROKE_IN = 0.05;

export function flashLayerGeometry(editor, layerId) {
  if (!editor || !editor._sketchLayer || !editor._highlightLayer || layerId == null) return;

  // Re-clicking the SAME layer restarts the flash; clicking a DIFFERENT
  // one mid-flash cancels the old one first — both are just "always tear
  // down whatever's currently flashing before starting the new one."
  if (editor._layerFlashTimer) {
    clearTimeout(editor._layerFlashTimer);
    editor._layerFlashTimer = null;
  }
  for (const h of editor._layerFlashHighlights || []) {
    try { h.remove(); } catch (_) {}
  }
  editor._layerFlashHighlights = [];

  const key = String(layerId);
  const targets = editor._sketchLayer.children().toArray()
    .filter((el) => el && el.node && el.node.getAttribute && el.node.getAttribute('data-layer') === key);
  if (!targets.length) return;

  const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (const el of targets) {
    let clone;
    try { clone = el.clone(); } catch (_) { continue; }
    if (!clone) continue;
    const sw = (el.attr && parseFloat(el.attr('stroke-width'))) || 0.02;
    clone
      .fill('none')
      .stroke({ color: LAYER_FLASH_COLOR, width: sw + LAYER_FLASH_EXTRA_STROKE_IN * 2, opacity: 0.6 })
      .attr('pointer-events', 'none');
    editor._highlightLayer.add(clone);
    if (typeof clone.back === 'function') clone.back();
    editor._layerFlashHighlights.push(clone);

    // Fade over the flash duration — skipped for prefers-reduced-motion,
    // which per the dispatch shows briefly then disappears abruptly
    // instead of animating out.
    if (!reduceMotion && clone.node && clone.node.style) {
      clone.node.style.transition = `opacity ${LAYER_FLASH_DURATION_MS}ms ease-out`;
      const raf = (typeof requestAnimationFrame === 'function') ? requestAnimationFrame : (fn) => setTimeout(fn, 0);
      raf(() => { clone.node.style.opacity = '0'; });
    }
  }

  editor._layerFlashTimer = setTimeout(() => {
    for (const h of editor._layerFlashHighlights || []) {
      try { h.remove(); } catch (_) {}
    }
    editor._layerFlashHighlights = [];
    editor._layerFlashTimer = null;
  }, LAYER_FLASH_DURATION_MS);
}

/** opts.commit === false: the caller makes the ONE commit (the Bricks row's Delete removes several layers in one undo step). */
export function removeLayer(editor, id, opts = {}) {
  if (!Array.isArray(editor._layers)) return;
  const idx = editor._layers.findIndex(l => String(l.id) === String(id));
  if (idx === -1) return;
  if (isUserLocked(editor._layers[idx])) { toastLayerLocked(editor._layers[idx]); return; } // a locked layer is never deleted

  // Fired BEFORE the splice below, so a hook can still see the full roster
  // (including whichever OTHER layer owns this one's pattern, if any).
  for (const fn of _removeHooks) fn(editor, id);

  // Remove SVG elements on this layer.
  if (editor._sketchLayer) {
    const doomed = editor._sketchLayer.children().toArray().filter(c => getElementLayer(c) === String(id));
    doomed.forEach(c => c.remove());
  }

  editor._layers.splice(idx, 1);

  if (getActiveLayer(editor) === String(id)) {
    // Activate a neighbor, or none if list is now empty.
    editor._activeLayer = editor._layers.length
      ? editor._layers[Math.max(0, idx - 1)].id
      : null;
  }
  renderLayersPanel(editor);
  applyLayerState(editor);
  if (opts.commit !== false) commitEdit(editor); // audit batch 3: the one commit
}

export function renameLayer(editor, id, newName) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find(l => String(l.id) === String(id));
  if (!layer) return;
  const trimmed = (newName || '').trim();
  layer.name = trimmed || layer.name;
  renderLayersPanel(editor);
  if (typeof editor.pushState === 'function') editor.pushState();
  // UI4 item 6: same missing-persist gap addLayer had (see its own
  // comment) -- a rename otherwise doesn't survive the editor being
  // closed and reopened either.
  if (editor._onChange) editor._onChange();
}

// ----------- A Vector feature's INNER layers (Fred 2026-11-30: "the SAME way Pixel has paint layers") -----------
// The model is core/stamp/order.js featureIdOf: the records sharing a feature id are ONE Vector feature; a saved layer
// (no featureId) is its own one-layer feature. The ops below mirror main/height-panel.js's paint-layer ops (addPaintLayer /
// movePatchLayer / removePatchLayer / the layer's 'name'): each is ONE undo step through the roster's own commit.

/** An inner layer's own name: its `layerName`; absent = 'Layer 1' (the feature's first layer -- a saved layer; Pixel's
 *  slice-1 patch names its one layer the same, core/height/compose.js patchLayers). The record's `name` stays the FEATURE's
 *  name on the feature's first record (what the stack's feature row shows, as before). */
export const innerLayerName = (l) => (l && l.layerName) || 'Layer 1';
/** The record fields that are the FEATURE's, not an inner layer's: one value across its inner layers (a new inner layer
 *  takes the feature's; the stack's card writes them to every inner layer -- main/layer-stack.js EDITOR_LAYER_ROWS). */
export const FEATURE_LEVEL_FIELDS = Object.freeze(['placement', 'strength', 'zOffset', 'carve']);
/** The feature's name: its first record's own `name` (the id the feature is keyed by), else its bottom record's. */
export function featureNameOf(layers, l) {
  const group = featureLayersOf(layers, l);
  const head = group.find((x) => String(x.id) === featureIdOf(l)) || group[0] || l;
  return (head && head.name) || 'Layer';
}
/** 'Move to layer' (editor-context-menu.js): a layer of a several-layer Vector reads '<feature> › <inner layer>'. */
export function layerMenuLabel(layers, l) {
  return featureLayersOf(layers, l).length > 1 ? `${featureNameOf(layers, l)} › ${innerLayerName(l)}` : l.name;
}
/** '＋ Layer' (the Draw tab's Layers branch, main/draw-tree.js; Pixel's '＋ Paint layer', height-panel.js addPaintLayer): a
 *  fresh layer record in `anchorId`'s Vector feature, just ABOVE it in the roster (stamped after it, drawn over it), named
 *  'Layer N' (N = the feature's layer count + 1), on the feature's Thicken side; it becomes the active layer (the drawing
 *  target). ONE undo step. Returns the new record (null: no such layer, or a brick / Lattice layer). `commit: false`: no commit
 *  of its own -- the caller's step takes it in (editor-context-menu.js 'Move to layer › New layer…', the move's one step). */
export function addInnerLayer(editor, anchorId, { commit = true } = {}) {
  if (!editor || !Array.isArray(editor._layers)) return null;
  const anchor = editor._layers.find((l) => l && String(l.id) === String(anchorId));
  if (!anchor || isBrickLayerRecord(anchor) || isLatticeLayer(editor._layers, anchor.id)) return null;
  const group = featureLayersOf(editor._layers, anchor);
  const n = group.length + 1;
  const layerName = `Layer ${n}`;
  const made = addLayer(editor, { name: `${featureNameOf(editor._layers, anchor)} · ${layerName}`, skipUndo: true });
  made.featureId = featureIdOf(anchor);
  made.layerName = layerName;
  // the FEATURE's own fields (main/layer-stack.js: its Thicken side, Strength, Z offset and Stamp switch are the feature's)
  for (const f of FEATURE_LEVEL_FIELDS) if (anchor[f] !== undefined) made[f] = anchor[f];
  editor._layers.splice(editor._layers.indexOf(made), 1);
  editor._layers.splice(editor._layers.indexOf(anchor) + 1, 0, made);
  setActiveLayer(editor, made.id);
  if (commit) commitEdit(editor); // the one commit: one undo step, persisted, remasked
  return made;
}
/** Move inner layer `id` one place up (+1: stamped later, drawn over its neighbour) or down (-1) WITHIN its feature (Pixel's
 *  movePatchLayer). Its art moves with it (syncLayerZOrder). ONE undo step. false = already at that end. */
export function moveInnerLayer(editor, id, dir) {
  if (!editor || !Array.isArray(editor._layers)) return false;
  const l = editor._layers.find((x) => x && String(x.id) === String(id));
  const group = featureLayersOf(editor._layers, l);
  const i = group.indexOf(l), j = i + (dir > 0 ? 1 : -1);
  if (i < 0 || j < 0 || j >= group.length) return false;
  const a = editor._layers.indexOf(l), b = editor._layers.indexOf(group[j]);
  [editor._layers[a], editor._layers[b]] = [editor._layers[b], editor._layers[a]];
  renderLayersPanel(editor);
  applyLayerState(editor);
  commitEdit(editor);
  return true;
}
/** Delete an inner layer and its art (never the feature's last one: the feature row's Delete removes that; never a locked
 *  one) -- the layer under it becomes the active one when it was (Pixel's removePatchLayer). ONE undo step. */
export function removeInnerLayer(editor, id) {
  if (!editor || !Array.isArray(editor._layers)) return false;
  const l = editor._layers.find((x) => x && String(x.id) === String(id));
  const group = featureLayersOf(editor._layers, l);
  if (group.length < 2) return false;
  if (isUserLocked(l)) { toastLayerLocked(l); return false; }
  const i = group.indexOf(l), next = group[i - 1] || group[i + 1];
  const wasActive = getActiveLayer(editor) === String(id);
  removeLayer(editor, id, { commit: false });
  if (wasActive) setActiveLayer(editor, next.id);
  commitEdit(editor);
  return true;
}
/** 'Move to new feature' (Fred 2026-12-27; main/layer-stack.js EDITOR_ROW_MENU 'toFeature'): inner layer `id` leaves its
 *  Vector for a NEW one-layer Vector -- the SAME record (its art, its place in the roster, its own stamp settings and the
 *  feature's FEATURE_LEVEL_FIELDS it already carries), so every pass stays what it was. It is its own feature (no
 *  featureId), named its inner layer's name, and becomes the active layer. When it was the feature's head (the record the
 *  feature is keyed by), the next record keys the rest and takes the feature's name. Never the feature's last layer, never a
 *  locked one. `commit` false: the caller commits (with the stack order it writes: one undo step). Returns the old / rest /
 *  new feature keys and `bottom` (it was the feature's bottom record), or null. */
export function splitInnerLayer(editor, id, { commit = true } = {}) {
  if (!editor || !Array.isArray(editor._layers)) return null;
  const l = editor._layers.find((x) => x && String(x.id) === String(id));
  const group = featureLayersOf(editor._layers, l);
  if (group.length < 2) return null;
  if (isUserLocked(l)) { toastLayerLocked(l); return null; }
  const from = featureIdOf(l), featureName = featureNameOf(editor._layers, l);
  const rest = group.filter((x) => x !== l);
  if (String(l.id) === from) {
    const head = rest[0];
    delete head.featureId;
    head.name = featureName;
    for (const x of rest.slice(1)) x.featureId = String(head.id);
  }
  delete l.featureId;
  l.name = innerLayerName(l);
  setActiveLayer(editor, l.id);
  renderLayersPanel(editor);
  if (commit) commitEdit(editor);
  return { from: `layer:${from}`, rest: `layer:${featureIdOf(rest[0])}`, made: `layer:${l.id}`, bottom: group[0] === l };
}
/** Rename an inner layer (its row's ⋯ Rename): its `layerName`. ONE undo step (renameLayer's route). */
export function renameInnerLayer(editor, id, newName) {
  if (!editor || !Array.isArray(editor._layers)) return;
  const layer = editor._layers.find((l) => String(l.id) === String(id));
  const v = (newName || '').trim();
  if (!layer || !v) return;
  layer.layerName = v;
  renderLayersPanel(editor);
  if (typeof editor.pushState === 'function') editor.pushState();
  if (editor._onChange) editor._onChange();
}

const _KIND_RANK = { rail: 0, tie: 1, node: 2 };

/**
 * The drawing's z-order, from the roster: earlier layers in _layers render first (bottom of the z-stack), and
 * within one layer lattice pieces go rails, then ties, then nodes (Fred: "how are these nodes under the rail" --
 * hand-drawn ties/nodes on the Rails layer ended up under the rails the next Generate appended after them). Other
 * pieces keep their order (rank 0, with the rails). Children whose layer is not in the roster stay where they are.
 * Moves DOM nodes only when the order actually differs. Called by a layer reorder, every commit (editor-commit.js)
 * and Generate.
 */
export function syncLayerZOrder(editor) {
  if (!editor || !editor._sketchLayer || !Array.isArray(editor._layers)) return;
  const sketchNode = editor._sketchLayer.node;
  if (!sketchNode || !sketchNode.children || typeof sketchNode.appendChild !== 'function') return;
  const kids = [...sketchNode.children];
  const layerIdx = new Map(editor._layers.map((l, i) => [String(l.id), i]));
  const keyed = [];
  kids.forEach((node, pos) => {
    const li = layerIdx.get(node.getAttribute('data-layer'));
    if (li == null) return;
    keyed.push({ node, pos, li, rank: _KIND_RANK[node.getAttribute('data-lattice')] || 0 });
  });
  const sorted = keyed.slice().sort((a, b) => (a.li - b.li) || (a.rank - b.rank) || (a.pos - b.pos));
  if (sorted.every((k, i) => k === keyed[i])) return;
  sorted.forEach((k) => sketchNode.appendChild(k.node));
}

/** Move sourceId to be just before/after targetId in render order. The
 *  display list shows _layers in reverse (top of list = on top of
 *  z-stack). 'before' in display terms means HIGHER in z-order =
 *  AFTER in the array. 'after' = LOWER = BEFORE in the array. */
function reorderLayer(editor, sourceId, targetId, displaySide /* 'before' | 'after' */) {
  if (!Array.isArray(editor._layers)) return;
  const sIdx = editor._layers.findIndex(l => l.id === String(sourceId));
  const tIdx = editor._layers.findIndex(l => l.id === String(targetId));
  if (sIdx === -1 || tIdx === -1 || sIdx === tIdx) return;

  const [moved] = editor._layers.splice(sIdx, 1);
  // After removing source, the target's index may have shifted by -1 if
  // source was before target. Recompute.
  const newTIdx = editor._layers.findIndex(l => l.id === String(targetId));
  // displaySide='before' means moved should appear ABOVE target in the
  // panel = AFTER target in the array. 'after' = BELOW in panel =
  // BEFORE target in the array.
  const insertAt = displaySide === 'before' ? newTIdx + 1 : newTIdx;
  editor._layers.splice(insertAt, 0, moved);

  syncLayerZOrder(editor);

  renderLayersPanel(editor);
  applyLayerState(editor);
  commitEdit(editor); // audit batch 3: the one commit
}

/** UX-UNDO: these three toggles are per-layer TOOLING (SE5c's
 *  LAYER_TOOLING_FIELDS, core/history.js) — undoable through the global
 *  mechanism like any other sidebar control, on whichever surface they're
 *  clicked from (this row renders in both the sidebar AND the SVG
 *  editor's own Layers panel). A plain DOM CustomEvent, not a direct
 *  import of core/history.js's scheduleUndoSnapshot: core/history.js
 *  already imports TOOLING_DEFAULTS FROM this file, so importing back
 *  would be a circular import (risky at module-init time, since
 *  LAYER_TOOLING_FIELDS reads TOOLING_DEFAULTS at its own top level).
 *  main/ui-bindings.js listens and calls scheduleUndoSnapshot — the
 *  same DOM-event decoupling this codebase already uses for cross-
 *  cutting notifications (e.g. bindTogglePanel's dispatched 'change').
 *  scheduleUndoSnapshot's own isEditorOpen() gate suppresses this while
 *  the SVG editor modal is open, so a toggle clicked from the EDITOR's
 *  own Layers panel still goes through the editor's stack only
 *  (editor.pushState() above), not the global one. */
function _notifyLayerToolingCommit(field) {
  document.dispatchEvent(new CustomEvent('layer-tooling-commit', { detail: { field } }));
}

export function setLayerVisible(editor, id, visible) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find(l => String(l.id) === String(id));
  if (!layer) return;
  layer.visible = !!visible;
  renderLayersPanel(editor);
  applyLayerState(editor);
  if (typeof editor.pushState === 'function') editor.pushState();
  // SE12 T38: was `editor._onChange()` directly — a bypass of
  // _notifyChange (widespread pre-existing pattern across this file and
  // several others, not something to sweep in this turn's scope; flagged
  // in WORK-LOG). Fixed HERE specifically because visibility is the one
  // field that actually changes showsOutline's result (isShown gates
  // on it) — routing through _notifyChange('commit') keeps the exact
  // same onChange-triggered pipeline this already ran, and additionally
  // refreshes the outline preview through the same mechanism edits use.
  if (typeof editor._notifyChange === 'function') editor._notifyChange('commit');
  else if (editor._onChange) editor._onChange();
  _notifyLayerToolingCommit('visible');
}

/** T27: CARVE ("3D") — stored independent of `visible`, but every gate
 *  reads the compound isCarved(layer) (above), not this raw field alone,
 *  so a hidden layer never carves even with carve:true. */
export function setLayerCarve(editor, id, carve) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find(l => String(l.id) === String(id));
  if (!layer) return;
  layer.carve = !!carve;
  renderLayersPanel(editor);
  commitEdit(editor); // audit batch 3: the one commit
  _notifyLayerToolingCommit('carve');
}

/** The layer's THICKEN placement (Fred 2026-11-23, core/stamp/placement.js), set by the main panel's layer stack when its
 *  card crosses the Thicken line (main/layer-stack.js): 'afterBack' is stored, 'withSurface' (the default) is stored as
 *  ABSENT -- a board never moved keeps no field (AGENTS.md rule 3). The same commit + undo route as the carve toggle. */
export function setLayerPlacement(editor, id, placement) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find(l => String(l.id) === String(id));
  if (!layer) return;
  if (placement !== STAMP_PLACEMENT_DEFAULT && STAMP_PLACEMENTS.includes(placement)) layer.placement = placement; else delete layer.placement;
  renderLayersPanel(editor);
  commitEdit(editor); // the one commit: persist + remask + rebuild
  _notifyLayerToolingCommit('placement');
}

/** A layer's optional STAMP field (Fred 2026-11-27, the layer stack's card rows, main/layer-stack.js FEATURE_CARD_ROWS: e.g.
 *  `strength`, core/stamp/strength.js): `value` undefined deletes it (its default = the layer as before; a board never
 *  touched keeps no field, AGENTS.md rule 3). The same commit + undo route as setLayerPlacement. `id` may be a list (the
 *  Bricks card writes every brick layer's field): all written, ONE commit. */
export function setLayerStampField(editor, id, field, value) {
  return setLayerStampFields(editor, id, { [field]: value });
}
/** Several stamp fields of the layer(s) at once (`fields`: field -> value, undefined removes it): ONE commit, one undo step
 *  (the Organic <-> Flat pair, core/stamp/pass-fields.js surfaceFollowWrite). */
export function setLayerStampFields(editor, id, fields) {
  if (!editor || !Array.isArray(editor._layers)) return false;
  const ids = new Set((Array.isArray(id) ? id : [id]).map(String));
  const layers = editor._layers.filter(l => l && ids.has(String(l.id)));
  if (!layers.length) return false;
  for (const layer of layers) for (const [field, value] of Object.entries(fields)) { if (value === undefined) delete layer[field]; else layer[field] = value; }
  renderLayersPanel(editor);
  commitEdit(editor); // the one commit: persist + remask + rebuild
  for (const field of Object.keys(fields)) _notifyLayerToolingCommit(field);
  return true;
}

/** T27: the palette (showColor) toggle — never disabled. Applies as a
 *  display-only class via applyLayerState (never rewrites an element's
 *  own stored stroke/fill), so turning it back on always restores every
 *  element's own color exactly. */
export function setLayerShowColor(editor, id, showColor) {
  if (!Array.isArray(editor._layers)) return;
  const layer = editor._layers.find(l => String(l.id) === String(id));
  if (!layer) return;
  layer.showColor = !!showColor;
  renderLayersPanel(editor);
  applyLayerState(editor);
  commitEdit(editor); // audit batch 3: the one commit
  _notifyLayerToolingCommit('showColor');
}

// ----------- Active layer -----------

export function setActiveLayer(editor, layerId) {
  // Accept null/undefined to mean "no active layer".
  let normalized = layerId == null ? null : String(layerId);

  // If the requested layer doesn't exist (e.g. legacy saved value), fall
  // back to the first available layer, or null.
  if (normalized != null && Array.isArray(editor._layers) && editor._layers.length) {
    if (!editor._layers.some(l => l.id === normalized)) {
      normalized = editor._layers[0].id;
    }
  }
  editor._activeLayer = normalized;

  _syncLegacySelect(editor);
  renderLayersPanel(editor);
  applyLayerState(editor);
  // SE12 T38: covers BOTH "layer switch" and "document open/restore" —
  // editor-io.js's open() calls editor.setActiveLayer(...) as its own
  // last roster-restore step, so a document load refreshes the preview
  // through this same one hook, no separate call needed there. A direct
  // call, not editor._notifyChange('commit') (which setLayerVisible below
  // uses) — switching the ACTIVE layer doesn't itself change any layer's
  // visible/fusionGeometry, so the heavier remask+redrape pipeline that
  // 'commit' would also trigger has nothing to actually do here.
  refreshOutlinePreview(editor);
  return normalized;
}

/** Update the dimming/hiding state of every SVG child based on layer
 *  active/visibility. Also deselects the current selection if it's no
 *  longer editable. */
export function applyLayerState(editor) {
  if (!editor._sketchLayer) return;
  syncCanvasSide(editor); // the BACK canvas while a back feature is active (editor/back-view.js): before the side's classes
  const state = _layerStateMaps(editor);
  editor._sketchLayer.children().forEach(child => _applyLayerClasses(child, state));

  // BUG-28 cross-layer multi-select: only deselect when the selection is
  // a SINGLE non-editable element. Multi-selection across layers is now
  // a legitimate state (shift-click / marquee can pick from any visible
  // layer), so we don't auto-strip it on layer changes.
  const selArr = editor._selectedElements || [];
  if (selArr.length === 1 && !isEditableByLayer(editor, selArr[0])) {
    editor._deselect();
  }
}

/** The same per-element step for ONE element that was just drawn onto a layer (audit follow-up: bricks
 *  re-laid onto a HIDDEN Bricks layer showed, because new elements never got the layer's classes until
 *  the next full applyLayerState). One declared step, shared with applyLayerState above. */
export function applyLayerStateTo(editor, child) {
  if (!child) return;
  _applyLayerClasses(child, _layerStateMaps(editor));
}

function _layerStateMaps(editor) {
  const activeLayer = getActiveLayer(editor);
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  // the canvas SIDE (editor/back-view.js): the other side's features are hidden from view (display only, like the eye's class;
  // never a write to `visible`) -- a board without back features is always on the front: every layer as before
  const side = canvasSide(editor);
  const visById = new Map(layers.map(l => [l.id, l.visible !== false && layerSide(l) === side]));
  // T27: showsColor(l) — visible is the master here too, so a hidden
  // layer's color state is moot (layer-hidden already drops it from view)
  // and never disagrees with the row's own showColor stored value once
  // shown again. Display-only override (this class alone), never a
  // rewrite of the element's own stored stroke/fill attrs; the CSS rule
  // lives in styles/editor.css next to .layer-hidden/.inactive-layer, the
  // two classes this same loop already manages the same way.
  const colorById = new Map(layers.map(l => [l.id, showsColor(l)]));
  const lockedById = new Map(layers.map(l => [l.id, isUserLocked(l)]));
  return { activeLayer, visById, colorById, lockedById };
}

function _applyLayerClasses(child, { activeLayer, visById, colorById, lockedById }) {
    const layerId = getElementLayer(child);
    const isActive = layerId === activeLayer;
    const isVisible = visById.has(layerId) ? visById.get(layerId) : true;
    const showColor = colorById.has(layerId) ? colorById.get(layerId) : true;

    // NOTE: do NOT use svg.js's toggleClass(name, force) here. In this
    // version of svg.js the second argument is ignored — the class just
    // gets flipped, so calling applyLayerState twice undoes the previous
    // call. That blew up undo (B1): after _restoreState injected SVG
    // markup that already carried the layer classes, applyLayerState
    // would flip them off when they should stay on, hiding every
    // restored child. Use explicit add/remove so the final class state
    // matches the data regardless of what was serialized.
    if (!isActive) child.addClass('inactive-layer');
    else           child.removeClass('inactive-layer');
    if (!isVisible) child.addClass('layer-hidden');
    else            child.removeClass('layer-hidden');
    if (!showColor) child.addClass('layer-no-color');
    else            child.removeClass('layer-no-color');
    // layer lock: the pale look (styles/editor.css .layer-locked); user lock only -- a timeline lock keeps its look
    if (lockedById && lockedById.get(layerId)) child.addClass('layer-locked');
    else if (child.hasClass && child.hasClass('layer-locked')) child.removeClass('layer-locked');
}

// ----------- Panel rendering -----------

/** The eye icons (open / closed), shared with the editor layer stack's rows (main/layer-stack.js). */
export const eyeIconSVG = (open) => (open ? _eyeOpenSVG() : _eyeClosedSVG());
function _eyeOpenSVG() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
}
function _eyeClosedSVG() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.27 18.27 0 0 1 4.06-5.06"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c6.5 0 10 7 10 7a18.27 18.27 0 0 1-2.16 3.19"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`;
}
/** Layer lock icons: an open padlock (unlocked) / a closed one (locked), same 24-box stroke style as the eye. */
function _lockOpenSVG() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>`;
}
function _lockClosedSVG() {
  return `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none"/></svg>`;
}
/** T27: the showColor toggle's icon — a paint palette, same stroke style
 *  as the eye icons above, so the row's three toggles read as one family
 *  rather than a glyph-text button (■) sitting next to two SVG ones. One
 *  icon regardless of on/off state; `.active` carries the state, same as
 *  the carve button. */
function _paletteSVG() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path class="pal-body" d="M12 2a10 10 0 1 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1.1.9-2 2-2h2.3c2.1 0 3.7-1.7 3.7-3.7C21 6.6 17 2 12 2z"/><circle class="pal-d1" cx="7" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle class="pal-d2" cx="9.5" cy="7.5" r="1.6" fill="currentColor" stroke="none"/><circle class="pal-d3" cx="14.5" cy="7.5" r="1.6" fill="currentColor" stroke="none"/><circle class="pal-d4" cx="17" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>`;
}
/** The editor layer stack's row toggles (main/layer-stack.js EDITOR_ROW_MENU `row`, Fred 2026-11-30), the eye's family:
 *  a rubber stamp (Lucide 'stamp'; stamp into the surface, 3D) and the palette above (its own colours); off = the same icon struck through. */
const _strike = (svg, on) => (on ? svg : svg.replace('</svg>', '<line class="ed-tog-strike" x1="2" y1="2" x2="22" y2="22"/></svg>'));
export const stampIconSVG = (on = true) => _strike(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13"/><path d="M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z"/><path d="M5 22h14"/></svg>`, on);
export const paletteIconSVG = (on = true) => _strike(_paletteSVG(), on);

/** SE10 / T26: one row renderer, two call sites — the editor's own Layers
 *  panel (#editorLayersList) and the Vector Stamping sidebar's layer
 *  browser (#stampLayersList). Same data, same handlers (select, eye,
 *  add, rename, delete, reorder). MOB4 layer-row AMEND ("C1 — soft
 *  segmented"): the row itself now looks identical at every call site and
 *  width (Fred: desktop and phone should match) — `compact` today only
 *  changes the empty-state copy (a shorter "No layers yet." with no
 *  "click + to add" hint, since the sidebar's own + button is right
 *  above the list already). Exported so a container that isn't wired
 *  through renderLayersPanel's two fixed ids can still render the same
 *  list (kept minimal — no caller needs that today, but the shape is the
 *  one this codebase already declares things at: a container + editor +
 *  options, not a hardcoded id). */
export function renderLayerList(container, editor, { compact = false } = {}) {
  if (!container) return;
  const layers = Array.isArray(editor._layers) ? editor._layers : [];

  container.innerHTML = '';
  if (layers.length === 0) {
    const e = document.createElement('div');
    e.className = 'layers-empty';
    e.innerHTML = compact
      ? 'No layers yet.'
      : 'No layers yet.<br>Click + to add one, or just start drawing.';
    container.appendChild(e);
    return;
  }

  // Render rows top-to-bottom = top-of-z-order first. The _layers array's
  // last element is on top of the SVG (added last), so reverse for display.
  const activeId = getActiveLayer(editor);
  [...layers].reverse().forEach(layer => {
    container.appendChild(_makeLayerRow(editor, layer, layer.id === activeId, { compact }));
  });
}

export function renderLayersPanel(editor) {
  const list = document.getElementById('editorLayersList');
  if (list) renderLayerList(list, editor, { compact: false });
  // (the main sidebar's two copies of this list -- Board > Layers and Vector stamping -- moved into the ONE layer stack,
  // Fred 2026-11-23: main/layer-stack.js renders every layer as a card there, on the event below)

  _syncLegacySelect(editor);

  // Notify other UI (main/stamp/layer.js keeps P.activeLayerIdx and a
  // couple of sidebar-owned bits — the V-Bit Angle row, the file-name
  // label — in sync from this) that the layer roster changed. Step 3 of
  // the stamp-layer → editor-layer unification; T26 reuses this same
  // event rather than declaring a second one, since it already fires on
  // every add/remove/rename/reorder/visibility/active-switch from either
  // list (both funnel through this one function).
  try {
    if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
      document.dispatchEvent(new CustomEvent('editorLayersChanged', {
        detail: {
          editor,
          layers: editor._layers,
          activeId: editor._activeLayer,
        },
      }));
    }
  } catch (_) { /* defensive: rendering must not crash if listeners throw */ }
}

// SE10: profile → short label for the sidebar's compact tool-summary
// ("V .25"", "Ball .12""). Declared next to TOOLING_DEFAULTS' own profile
// values rather than inferred from the <select>'s option text, which
// lives in bspline_gen_palette.html and says something longer
// ("V-Bit (Linear)") that wouldn't fit a 44px row.
const PROFILE_LABELS = { vbit: 'V', adaptive: 'Adapt', ballnose: 'Ball', flat: 'Flat' };

/** F35 item 22 slice 1: a layer HOLDS bricks by a declared, persisted flag (`holdsBricks`), never by its name --
 *  so it can be renamed. The stamp-mask pipeline (main/stamp-mask-manager.js) routes it through the brick-aware
 *  height mask (editor-brick-height-mask.js); Send bakes it as the Bricks sketch (export-flow.js).
 *  BRICKS_LAYER_NAME is only the DEFAULT name a new brick layer gets (editor-brick-tool.js ensureBricksLayer). */
export const BRICKS_LAYER_NAME = 'Bricks';
export function isBricksLayer(layer) {
  return !!layer && layer.holdsBricks === true;
}
/** F35 item 22 slice 1: the attribute that marks a brick ELEMENT RECORD (editor-brick-tool.js) -- an invisible
 *  bookkeeping node (display none: never drawn, hit, exported or downloaded), never part of the drawing. */
export const BRICK_RECORD_ATTR = 'data-brick-record';
/** A brick ELEMENT's id: on its record (Wall / Frame) and on each segment of a Brush stroke's spine. */
export const BRICK_ELEMENT_ATTR = 'data-brick-element';
/** On a laid brick: the element that laid it (a record's id; a Brush stroke's `<id>:<chain>`). */
export const BRICK_OWNER_ATTR = 'data-brick-owner';
/** F35 item 22 slice 3: every node of the brick ELEMENT `node` belongs to (a Wall / Frame record + its pieces; a
 *  Brush stroke's spine segments + its pieces), so the element moves between layers as ONE thing (the context
 *  menu's Move to layer). A node of no brick element -> just itself. Plain DOM nodes. */
export function brickElementNodes(editor, node) {
  const root = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!root || !node || !node.getAttribute) return node ? [node] : [];
  const owner = node.getAttribute(BRICK_OWNER_ATTR);
  const id = node.getAttribute(BRICK_ELEMENT_ATTR) || (owner ? owner.split(':')[0] : null);
  if (!id) return [node];
  return [...root.querySelectorAll(`[${BRICK_ELEMENT_ATTR}="${id}"], [${BRICK_OWNER_ATTR}="${id}"], [${BRICK_OWNER_ATTR}^="${id}:"]`)];
}

/** F35 item 22 (advisor): brick attributes the editor keeps for ITSELF and never bakes -- stripped from every
 *  baked output (getLayerSvg -> Send's sketches; the SVG download), so those stay byte-identical to before item
 *  22. Keyed by the brick's `data-brick` kind: Wall/Frame bricks gained an owner in item 22 slice 1; Brush bricks
 *  have always shipped theirs, so they keep it (byte-identical either way). One declared list. */
export const BRICK_EDITOR_ONLY_ATTRS = Object.freeze({
  wall: ['data-brick-owner', 'data-brick-accent-marked', 'data-brick-accent', 'data-brick-role'], // + colour roles (paint only); item 31b: the engine's cut mark (brick-accents.js ACCENT_MARK_ATTR); item 49: the accent flag (editor-brick-tool.js ACCENT_FLAG_ATTR)
  // per-element run accents: each band / stroke brick's place on its run's grid (editor-only, like the owner)
  frame: ['data-brick-owner', 'data-brick-band', 'data-brick-row', 'data-brick-piece', 'data-brick-accent', 'data-brick-role', 'data-brick-ornament-role'], // + ornament-families: a piece's stone-family role (the sidebar reads it)
  brush: ['data-brick-band', 'data-brick-row', 'data-brick-piece', 'data-brick-accent', 'data-brick-role'],
});
/** F35 item 55: brick-tool node KINDS (`data-brick`) that never go into Send's Bricks sketch (stamp.bricks.svg): the
 *  grout shape is paint, not geometry (Fred: it reaches Fusion only by the SVG import, and only when the advisor
 *  says). main/export-flow.js _bricksLayerSvg reads this list. */
export const BRICK_SEND_SKIP = Object.freeze(['grout']);
/** Advisor (seat E finding): the editor's own LOOK on a brick piece -- the inline cursor open() puts on every child
 *  (editor-io.js) and the hover / selection classes (editor-ui.js) -- is editor-only too: before, a mere hover or a
 *  reopen changed Send's Bricks sketch (stamp.bricks.svg). Stripped from every brick node (data-brick) with the attributes. */
export const EDITOR_ONLY_STYLE = Object.freeze({ props: Object.freeze(['cursor']), classes: Object.freeze(['svg-hover', 'svg-selected']) });
/** Strip BRICK_EDITOR_ONLY_ATTRS + EDITOR_ONLY_STYLE from one (plain DOM) element; true when it changed anything. */
export function stripEditorOnlyBrickAttrs(el) {
  if (!el || !el.getAttribute || !el.hasAttribute('data-brick')) return false; // any brick node, by its kind (as before)
  let changed = false;
  for (const a of BRICK_EDITOR_ONLY_ATTRS[el.getAttribute('data-brick')] || []) if (el.hasAttribute(a)) { el.removeAttribute(a); changed = true; }
  const style = el.getAttribute('style');
  if (style != null) {
    const kept = style.split(';').map((d) => d.trim()).filter((d) => d && !EDITOR_ONLY_STYLE.props.includes(d.split(':')[0].trim().toLowerCase()));
    const next = kept.join('; ');
    if (next !== style.trim().replace(/;$/, '')) { if (next) el.setAttribute('style', next); else el.removeAttribute('style'); changed = true; }
  }
  const cls = el.getAttribute('class');
  if (cls != null) {
    const kept = cls.split(/\s+/).filter((c) => c && !EDITOR_ONLY_STYLE.classes.includes(c));
    if (kept.length !== cls.split(/\s+/).filter(Boolean).length) { if (kept.length) el.setAttribute('class', kept.join(' ')); else el.removeAttribute('class'); changed = true; }
  }
  return changed;
}
/** F35 item 22 slice 3: a node the BRICK TOOLS own -- a laid piece (data-brick-gen) or a Brush stroke's spine
 *  (data-brick="brush-spine"); a record is display:none and never exported anyway. Bricks live on ANY layer, like
 *  art, and these never belong to the layer's ART: getLayerSvg (editor-io.js) leaves them out of the art (the
 *  mask's rasterizeSvg, Send's art sketches), the brick height mask and Send's Bricks sketch read them instead. */
export function isBrickToolNode(el) {
  return !!(el && el.getAttribute) && (el.getAttribute('data-brick-gen') === '1' || el.getAttribute('data-brick') === 'brush-spine');
}
/** F35 item 65 (Fred: moving / transforming bricks by hand in the editor did not update the 3D). MEASURED: a Select-tool
 *  move stores `transform="matrix(1,0,0,1,dx,dy)"` on the piece and leaves `points` as laid, while every brick reader
 *  (the height mask, accents, Send's Bricks sketch, the laid key...) reads `points` -- so the 3D kept the brick where it
 *  was laid (a Delete, which removes the node, already updated it). The ONE declared hook: the editor's commit
 *  (editor.js _notifyChange('commit'), which every gesture ends in) bakes a laid piece's transform into its points
 *  and drops the attribute, before the remask; the step's undo snapshot is refreshed to match. Its texture follows
 *  (the fill pattern is objectBoundingBox). Brush spines are not baked here (their own regenerate path). */
const _MATRIX_RE = /^\s*matrix\(\s*([^)]*)\)\s*$/;
const _TRANSLATE_RE = /^\s*translate\(\s*([-\d.eE+]+)(?:[\s,]+([-\d.eE+]+))?\s*\)\s*$/;
function _pieceMatrix(n) {
  const base = n.transform && n.transform.baseVal;
  const m = base && typeof base.consolidate === 'function' ? base.consolidate() : null;
  if (m && m.matrix) return [m.matrix.a, m.matrix.b, m.matrix.c, m.matrix.d, m.matrix.e, m.matrix.f];
  const t = n.getAttribute('transform') || '';
  const mm = t.match(_MATRIX_RE);
  if (mm) { const v = mm[1].split(/[\s,]+/).map(Number); return v.length === 6 && v.every(Number.isFinite) ? v : null; }
  const tt = t.match(_TRANSLATE_RE);
  return tt ? [1, 0, 0, 1, Number(tt[1]), Number(tt[2] || 0)] : null;
}
export function bakeBrickTransforms(editor) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (!node || !node.querySelectorAll) return 0;
  let baked = 0;
  for (const n of node.querySelectorAll(`[data-brick-gen="1"][transform]`)) {
    const m = _pieceMatrix(n);
    if (!m || !n.hasAttribute('points')) continue;
    const [a, b, c, d, e, f] = m;
    const pts = n.getAttribute('points').trim().split(/\s+/).filter(Boolean).map((pair) => pair.split(',').map(Number));
    n.setAttribute('points', pts.map(([x, y]) => `${a * x + c * y + e},${b * x + d * y + f}`).join(' '));
    n.removeAttribute('transform');
    baked++;
  }
  return baked;
}

/** The layer holding the Lattice / Shape Lattice PATTERN that layer `layerId` belongs to (the pattern's own layer, or a
 *  kind layer -- Rails / Ties / Nodes / Contour -- of it), or null for a plain drawing layer. Ids compare as strings (svg.js
 *  hands numbers). The layer's own `.pattern`, else its runtime `patternOwner`, else T80 item 4's declared identity: the
 *  owner's saved `pattern.layers` map (patternOwner is not in the saved roster). editor-lattice-pattern.js
 *  resolvePatternLayer and the main panel's layer stack (a Lattice card) read this one rule. */
export function latticeOwnerLayer(layers, layerId) {
  const all = Array.isArray(layers) ? layers : [];
  const key = layerId == null ? null : String(layerId);
  const layer = all.find((l) => l && String(l.id) === key);
  if (!layer) return null;
  if (layer.pattern) return layer;
  if (layer.patternOwner) return all.find((l) => l && String(l.id) === String(layer.patternOwner)) || null;
  return all.find((l) => l && l.pattern && l.pattern.layers
    && Object.values(l.pattern.layers).some((id) => String(id) === key)) || null;
}

/** Is layer `layerId` part of a GENERATED Lattice / Shape Lattice (its owner's pattern has an `id`: the Lattice panels' own
 *  "has run once" signal, properties-lattice.js / properties-shape-lattice.js Generate vs Regenerate)? A pattern the panel
 *  attaches lazily to whatever layer is active, never generated, does not make a drawing layer a lattice. */
export function isLatticeLayer(layers, layerId) {
  const owner = latticeOwnerLayer(layers, layerId);
  return !!(owner && owner.pattern && owner.pattern.id != null);
}

/** F35 item 64 (Fred: "make wall and frame use their own layers, as brick brush drawing too; they still interact with
 *  each other"): each brick element KIND lays a NEW element on its OWN layer -- created on first use, reused after,
 *  found by the layer's declared `brickKind` (persisted; never by its name, which the user may rename) -- instead of
 *  the active layer (slice 3). An element already laid stays on its record's / spine's layer (saved boards keep their
 *  bricks where they are; Move to layer still works by hand). The kinds still interact across layers (exclusions,
 *  drop-don't-cut, the band inset read the elements, not the layers). `tint` = the layer row's mark. The Raised brush's
 *  strokes share Brush (BRICK_KIND_LAYER_OF). */
export const BRICK_KIND_LAYERS = Object.freeze({
  wall: Object.freeze({ name: 'Wall', tint: '#c0503a' }),
  frame: Object.freeze({ name: FRAME_LABELS.brick, tint: '#8a6a44' }),
  brush: Object.freeze({ name: 'Strokes', tint: '#d9963a' }), // brick regions (Fred 2026-12-25): the Strokes region; a saved 'Brush' name reads as Strokes too
});
export const BRICK_KIND_LAYER_OF = Object.freeze({ wall: 'wall', frame: 'frame', brush: 'brush', raisedBrush: 'brush' });
/** The kind's own layer (created, unselected, inside the caller's one undo step, when it does not exist yet), or null
 *  for a kind with none. A kind may hold SEVERAL layers (Fred 2026-12-27, "Several" Strokes layers per Bricks): the
 *  ACTIVE layer when it is one of the kind's (its row selected: a new stroke lands there), else the kind's first. */
export function brickKindLayer(editor, kind) {
  const key = BRICK_KIND_LAYER_OF[kind];
  if (!editor || !key || !BRICK_KIND_LAYERS[key]) return null;
  const mine = (editor._layers || []).filter((l) => l.brickKind === key);
  const active = mine.find((l) => editor._activeLayer != null && String(l.id) === String(editor._activeLayer));
  return active || mine[0] || newBrickKindLayer(editor, kind);
}
/** A NEW layer of the kind (unselected, inside the caller's one undo step): the kind's name for its first ("Strokes"),
 *  then numbered one past the kind's layers already there ("Strokes 2", typedLayerName). null for a kind with none. */
export function newBrickKindLayer(editor, kind) {
  const key = BRICK_KIND_LAYER_OF[kind];
  const decl = key && BRICK_KIND_LAYERS[key];
  if (!editor || !decl) return null;
  const n = (editor._layers || []).filter((l) => l.brickKind === key).length;
  return addLayer(editor, { name: n ? typedLayerName(editor._layers, decl.name, n) : decl.name, brickKind: key, skipUndo: true });
}
/** The LEGACY brick layer (a board from before slice 3 has one, flagged `holdsBricks`), or null. Since slice 3 new
 *  elements go on the active layer; this is read only by the pre-item-22 record migration. */
export function bricksLayerOf(editor) {
  return ((editor && editor._layers) || []).find(isBricksLayer) || null;
}
/** Migration (a board saved before item 22): its brick layer is the one NAMED "Bricks" -- the ONLY place the name
 *  is read. Applied where a saved roster is restored (editor-io.js). */
export function migrateLegacyBricksLayer(layer) {
  if (layer && layer.holdsBricks === undefined && layer.name === BRICKS_LAYER_NAME) layer.holdsBricks = true;
  return layer;
}

/** Audit K7: the Bricks layer's carve profile is never read (its height comes from the brick mask), so
 *  its row reads "Raised .13"" / "Carved .13"" (the depth sign) instead of the misleading "Flat .13"",
 *  which also clashed with the Flat | Organic brick-top setting. Every other layer: profile + depth. */
function _summaryLabel(layer) {
  if (isBricksLayer(layer)) return (typeof layer.depth === 'number' && layer.depth < 0) ? 'Carved' : 'Raised';
  return PROFILE_LABELS[layer.profile] || layer.profile || '';
}

function _formatToolSummary(layer) {
  const label = _summaryLabel(layer);
  const depth = typeof layer.depth === 'number' ? layer.depth : 0;
  const abs = Math.abs(depth).toFixed(2).replace(/^0\./, '.');
  const sign = depth < 0 && !isBricksLayer(layer) ? '-' : ''; // Bricks: the word already says it
  return `${label} ${sign}${abs}"`;
}

/** T27: small factory for a fixed-glyph toggle button — same shape (a
 *  real <button>, `.active` + `aria-pressed` for on/off, click stops
 *  propagation and calls the setter). Only the carve ("3D") button uses
 *  this now; the eye and palette buttons are bespoke just below — they
 *  render an SVG icon (innerHTML), not glyph textContent. */
function _makeToggleButton({ className, glyph, active, onTitle, offTitle, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className + (active ? ' active' : '');
  btn.textContent = glyph;
  btn.title = active ? onTitle : offTitle;
  btn.setAttribute('aria-pressed', String(active));
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function _makeLayerRow(editor, layer, isActive, { compact = false } = {}) {
  const row = document.createElement('div');
  row.className = 'layer-row' + (compact ? ' compact' : '') + (isActive ? ' active' : '');
  row.dataset.layerId = layer.id;
  const kindDecl = layer.brickKind && BRICK_KIND_LAYERS[layer.brickKind]; // item 64: a brick kind's own layer is marked
  if (kindDecl) { row.dataset.brickKind = layer.brickKind; row.style.borderLeft = `3px solid ${kindDecl.tint}`; }

  const handle = document.createElement('span');
  handle.className = 'layer-handle';
  handle.textContent = '⋮⋮';
  handle.title = 'Drag to reorder';

  // Drag-to-reorder, via Pointer Events (not native HTML5 draggable/
  // dragstart/drop): matches editor-interaction.js's own one-pointer-path
  // convention for canvas gestures, and — unlike native drag-and-drop —
  // actually fires from touch input. H22 item 1 (Fred: "can't drag a layer
  // into an order I choose"): native drag never initiated from touch at
  // all (no browser support without a polyfill) and was unreliable from
  // mouse too; reorderLayer() itself was always correct (order survives
  // Regenerate and reopen) so only the gesture is replaced here.
  //
  // Top of the list = top of z-order = rendered last in the SVG (which
  // renders later children on top). _layers stores layers in render order
  // (first = bottom), so the display list reverses it; reorderLayer()
  // itself accounts for that.
  handle.style.touchAction = 'none';
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const pointerId = e.pointerId;
    try { handle.setPointerCapture(pointerId); } catch (_) { /* defensive: capture can fail on some UAs/synthetic events */ }
    row.classList.add('dragging');
    dbg('LAYER-DRAG', 'start', { layerId: layer.id, pointerType: e.pointerType, pointerId });

    const clearDropMarkers = () => {
      document.querySelectorAll('.layer-row.drop-before, .layer-row.drop-after')
        .forEach(r => r.classList.remove('drop-before', 'drop-after'));
    };

    const onMove = (ev) => {
      if (ev.pointerId !== pointerId) return;
      clearDropMarkers();
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const targetRow = target ? target.closest('.layer-row') : null;
      if (!targetRow || targetRow === row) return;
      const rect = targetRow.getBoundingClientRect();
      const isAbove = (ev.clientY - rect.top) < rect.height / 2;
      targetRow.classList.toggle('drop-before', isAbove);
      targetRow.classList.toggle('drop-after', !isAbove);
      dbg('LAYER-DRAG', 'over', { targetLayerId: targetRow.dataset.layerId, side: isAbove ? 'before' : 'after' });
    };

    const finish = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onCancel);
      try { handle.releasePointerCapture(pointerId); } catch (_) { /* see setPointerCapture above */ }
      row.classList.remove('dragging');
    };

    const onUp = (ev) => {
      if (ev.pointerId !== pointerId) return;
      const dropBeforeRow = document.querySelector('.layer-row.drop-before');
      const dropAfterRow = document.querySelector('.layer-row.drop-after');
      clearDropMarkers();
      finish();
      const targetRow = dropBeforeRow || dropAfterRow;
      if (targetRow) {
        const targetId = targetRow.dataset.layerId;
        if (targetId && targetId !== String(layer.id)) {
          dbg('LAYER-DRAG', 'drop', { sourceLayerId: layer.id, targetLayerId: targetId, side: dropBeforeRow ? 'before' : 'after' });
          reorderLayer(editor, layer.id, targetId, dropBeforeRow ? 'before' : 'after');
        } else {
          dbg('LAYER-DRAG', 'drop onto self — no-op', { layerId: layer.id });
        }
      } else {
        dbg('LAYER-DRAG', 'drop with no target row under the pointer — no-op', { layerId: layer.id });
      }
    };

    const onCancel = (ev) => {
      if (ev.pointerId !== pointerId) return;
      dbg('LAYER-DRAG', 'cancel', { layerId: layer.id });
      clearDropMarkers();
      finish();
    };

    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onCancel);
  });

  const vis = document.createElement('button');
  vis.type = 'button';
  vis.className = 'editor-fillmode-btn layer-visibility' + (layer.visible === false ? ' is-hidden' : '');
  vis.innerHTML = layer.visible === false ? _eyeClosedSVG() : _eyeOpenSVG();
  vis.title = layer.visible === false ? 'Show layer' : 'Hide layer'; // hidden = not carved either (isExported, owner 2026-12-24)
  vis.setAttribute('aria-pressed', String(layer.visible !== false));
  vis.addEventListener('click', (e) => {
    e.stopPropagation();
    setLayerVisible(editor, layer.id, !layer.visible);
  });

  // T27: "3D" — the carve toggle, stored independent of visible (👁 above)
  // but every GATE reads the compound isCarved(layer), not this raw
  // button state — see that helper's own doc comment. The button itself
  // reflects the raw stored value so a hidden layer's carve setting still
  // shows what it'll do once shown again (the eye already communicates
  // "hidden" on its own).
  const carveActive = layer.carve !== false;
  const carveBtn = _makeToggleButton({
    className: 'editor-fillmode-btn layer-carve',
    glyph: '3D',
    active: carveActive,
    onTitle: 'Carved into the relief (click to stop carving)',
    offTitle: 'Not carved (click to carve)',
    onClick: () => setLayerCarve(editor, layer.id, !carveActive),
  });

  // T27: palette — element colors, NEVER disabled. Same raw-value-display
  // reasoning as carveBtn above; showsColor(layer) (the compound gate) is
  // what the canvas/drape actually read.
  const colorActive = layer.showColor !== false;
  const colorBtn = document.createElement('button');
  colorBtn.type = 'button';
  colorBtn.className = 'editor-fillmode-btn layer-showcolor' + (colorActive ? ' active' : '');
  colorBtn.innerHTML = _paletteSVG();
  colorBtn.title = colorActive
    ? 'Shows this layer\'s own colors (click for one neutral color)'
    : 'Drawn in one neutral color (click to show its own colors)';
  colorBtn.setAttribute('aria-pressed', String(colorActive));
  colorBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setLayerShowColor(editor, layer.id, !colorActive);
  });

  // MOB4/UI1: the three toggles render as ONE outlined segmented group
  // (the shared app-wide .segmented-group/.editor-fillmode-btn look,
  // styles/base.css — this row's own "C1" look is what that shared
  // component was generalized FROM), right of the name, instead of three
  // separate square buttons to its left.
  // Layer lock (Fred 2026-10-18): the 4th button -- a padlock, red when locked. Not an edit: no undo step.
  const lockedNow = isUserLocked(layer);
  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.className = 'editor-fillmode-btn layer-lock' + (lockedNow ? ' active' : '');
  lockBtn.innerHTML = lockedNow ? _lockClosedSVG() : _lockOpenSVG();
  lockBtn.title = lockedNow
    ? 'Locked: nothing on this layer can be picked, moved, added or erased (click to unlock)'
    : 'Unlocked (click to lock this layer)';
  lockBtn.setAttribute('aria-label', lockedNow ? 'Unlock layer' : 'Lock layer');
  lockBtn.setAttribute('aria-pressed', String(lockedNow));
  lockBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setLayerLocked(editor, layer.id, !lockedNow);
  });
  if (lockedNow) row.classList.add('is-locked');

  const toggleGroup = document.createElement('div');
  toggleGroup.setAttribute('role', 'group');
  toggleGroup.className = 'segmented-group';
  toggleGroup.appendChild(vis);
  toggleGroup.appendChild(carveBtn);
  toggleGroup.appendChild(colorBtn);
  toggleGroup.appendChild(lockBtn);

  const name = document.createElement('span');
  name.className = 'layer-name';
  name.textContent = layer.name;
  name.title = layer.name;

  // MOB4 layer-row AMEND: the tool summary now renders inline right
  // after the name ("Layer 1 · V .25\"") in EVERY row, sidebar and
  // editor panel alike, at all widths — previously compact-only (the
  // editor's own panel had "no room or need for" it; the redesign's
  // whole point is that both now share one identical look). SE10 AMEND's
  // dimming rule (not hidden) when the layer isn't carved is unchanged.
  const toolSummary = document.createElement('span');
  toolSummary.className = 'layer-tool-summary' + (carveActive ? '' : ' not-carved');
  toolSummary.textContent = ` · ${_formatToolSummary(layer)}`;
  toolSummary.title = `${_summaryLabel(layer) || 'tool'}, depth ${layer.depth ?? 0}"${carveActive ? '' : ' (not carved)'}`;
  name.appendChild(toolSummary);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'layer-delete';
  del.textContent = '×';
  // Fred 2026-11-27: the only layer may be deleted too (the editor can hold no layer; ensureActiveLayer makes one at the next draw).
  if (lockedNow) { // a locked layer is never deleted (Fred 2026-10-18)
    del.disabled = true;
    del.title = 'Locked: unlock this layer to delete it';
    del.style.opacity = '0.4';
    del.style.cursor = 'not-allowed';
  } else {
    del.title = 'Delete layer';
  }
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    if (del.disabled) return;
    // H20 item 4 (Fred, screenshot of the "Delete... and its N elements?"
    // confirm: "dont ask"): removed. removeLayer() already calls
    // pushState() AFTER the removal, capturing the post-delete state on
    // the undo stack the same way every other mutator here does — Ctrl+Z
    // pops back to the PRE-delete snapshot, restoring the layer, its
    // elements, its order and its per-layer settings in one step.
    removeLayer(editor, layer.id);
  });

  // MOB4 layer-row AMEND ("C1"): grip, then the editable name (with its
  // tool summary inline), then the segmented 👁·3D·palette group, then
  // delete — reverses T27's old left-of-name toggle order.
  row.appendChild(handle);
  row.appendChild(name);
  row.appendChild(toggleGroup);
  row.appendChild(del);

  // Click row → activate layer.
  row.addEventListener('click', () => {
    if (getActiveLayer(editor) !== String(layer.id)) {
      setActiveLayer(editor, layer.id);
    }
    // H20 item 5: fires on EVERY click, including re-selecting the
    // already-active layer (setActiveLayer above is skipped then, but the
    // flash itself is a separate, always-re-triggerable signal).
    flashLayerGeometry(editor, layer.id);
  });

  // Double-click name → inline rename.
  name.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    _startRename(editor, row, name, layer);
  });

  return row;
}

function _startRename(editor, row, nameEl, layer) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'layer-name-input';
  input.value = layer.name;
  input.maxLength = 40;

  const commit = (save) => {
    if (save) renameLayer(editor, layer.id, input.value);
    else      renderLayersPanel(editor);
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(true); }
    else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
  });
  input.addEventListener('blur', () => commit(true));
  input.addEventListener('click', (e) => e.stopPropagation());

  row.replaceChild(input, nameEl);
  input.focus();
  input.select();
}

// ----------- Compat shims -----------

/** Keep the hidden legacy <select id="editorLayerSelect"> in sync with
 *  editor._layers so old call sites (editor-ui.js line 161, etc.) keep
 *  reading the right .value. Migrating those is task 2. */
function _syncLegacySelect(editor) {
  const sel = document.getElementById('editorLayerSelect');
  if (!sel) return;
  const layers = Array.isArray(editor._layers) ? editor._layers : [];
  const activeId = getActiveLayer(editor);

  sel.innerHTML = '';
  layers.forEach(layer => {
    const opt = document.createElement('option');
    opt.value = layer.id;
    opt.textContent = layer.name;
    sel.appendChild(opt);
  });
  if (layers.some(l => l.id === activeId)) {
    sel.value = activeId;
  } else if (layers.length) {
    sel.value = layers[0].id;
  }
}

// ----------- Init -----------

export function initLayerControls(editor) {
  if (!Array.isArray(editor._layers)) editor._layers = [];
  if (editor._activeLayer === undefined) editor._activeLayer = null;

  // Fred 2026-11-23 (a new file has no layers) + 2026-11-27 (draw can't be deleted, can we open with none?): the editor
  // starts with NO layer. It used to pre-create an empty Draw 1 here (BUG-10: a legacy <select> option for tooling that read
  // .options on the first tick) -- that empty layer showed in the stack on every fresh start and, being the only one, could
  // not be deleted. The first drawing action makes its layer (ensureActiveLayer); open()/restore rebuild the roster anyway.

  const addBtn = document.getElementById('editorAddLayer');
  if (addBtn) {
    on(addBtn, 'click', () => {
      const layer = addLayer(editor);
      setActiveLayer(editor, layer.id);
    });
  }

  // Keep legacy <select> change events working if anything still dispatches
  // them (some IO/restore code does).
  const legacySel = document.getElementById('editorLayerSelect');
  if (legacySel) {
    on(legacySel, 'change', () => setActiveLayer(editor, legacySel.value));
  }

  renderLayersPanel(editor);
  _syncLegacySelect(editor);
}
