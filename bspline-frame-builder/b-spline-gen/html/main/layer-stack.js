/**
 * main/layer-stack.js -- the unified stack of FEATURES (Fred 2026-11-23, renamed 2026-11-27; memory project_layer_stack_design,
 * the clickable mockup mock-layer-stack.html). GLOSSARY (AGENTS.md section 6): a main row is a FEATURE (FEATURE_TYPES: Vector,
 * Lattice, Bricks, Pixel, Mesh); a row inside one is a LAYER (a Pixel's paint layers, the Bricks' Wall / band layers); a drawn
 * thing is an SVG element / shape. The code keeps the word 'layer' where it names a STORED record (P.stlLayers, rec.layers,
 * P.layerOrder, an editor layer) or a long-lived id (the file name, #layerStackList, layerCardName_*: the matrix reads them).
 * The main panel's FEATURES section lists every feature of the board as a row, READ LIKE THE
 * PIECE (Fred 2026-11-25, STACK_DISPLAY: the top row is stamped LAST and drawn on top; the display is the stamp order
 * reversed), split by the THICKEN LINE -- below it a feature is part of the body (the back follows it, 'withSurface'),
 * above it only the top carries it ('afterBack', core/stamp/placement.js).
 *
 *   - The list is the 2D editor's list (owner's mock 2026-12-23, "Great"; 2026-12-24: "integrate the frame we made in 2D
 *     editor"): ONE frame, the same rows, look and sizes (STACK_VIEWS: the sidebar is a declared variant of the editor's
 *     view), an eye on each row; a tap selects a row and the SELECTED row's settings card shows under the list (its rows,
 *     its hosted blocks, "Edit in 2D"). Rename / add a layer / delete stay in the editor.
 *   - FEATURE_TYPES declares each kind once: where its features come from, its card's name / summary / body, its Thicken field
 *     (the engine's own one: an editor layer's `placement`, P.brickSettings.placement, the STL / height record's
 *     `placement`), its Stamp switch and how '+ Add feature' makes one (its app's existing create path).
 *   - Reorder by dragging a row from anywhere on its head but its buttons (Fred 2026-11-30, "Remove hamburger and allow
 *     dragging from anywhere" -- it REVERSES 2026-11-23's "only by the ≡ handle"; ROW_DRAG): a mouse drags once it moves past
 *     its click threshold, a finger after a long-press (a plain swipe still scrolls the panel). The Thicken line keeps its
 *     own ≡ handle; the fixed rows never drag. A drop writes each crossed layer's placement; the order is
 *     written (P.layerOrder, core/stamp/order.js) only when the stamp order within a side really changed -- a board never
 *     reordered keeps no order and stamps exactly as before.
 *   - Photo is not a feature here yet (Fred defers it): Surface > Photo stays as it is.
 * Move, don't duplicate: this replaced Board > Layers' list, Vector stamping's layer list and the STL panel's cards; the
 * Thicken panel retired into the Thicken line (its settings, #thickenSettings, open from it).
 */
import { surfaceFollowView, surfaceFollowWrite, TEXTURE_NEEDS_FOLLOW, TEXTURE_INERT_WHY, OVER_INERT_WHY, SEAT_CHIPS, seatChipOf, seatChipWrite, getSeatReport, seatShortfall, SEAT_REPORT_EVENT } from '../core/stamp/pass-fields.js'; // Organic <-> Flat + Texture, Sits on the board
import { requirementMet, greyWithWhy, KEPT_FACT, keptRowFacts } from './brick-control-requires.js'; // the controls' one `requires` rule form (a card row's `requires`)
import { P, scheduleSessionSave } from '../core/state.js';
import { heightModelOf } from '../core/bricks/library.js'; // the bricks' height model (Lift / Smooth ground hidden on 'stand')
import { scheduleUndoSnapshot, isEditorOpen, recordBoardStep } from '../core/history.js';
import { placementOf } from '../core/stamp/placement.js';
import { defaultStackKeys, effectiveOrder, editorLayerKey, isBrickLayerRecord, STACK_BRICKS_KEY, featureIdOf, featureLayersOf, orderAfterSplit } from '../core/stamp/order.js';
import { stampSummaryText, layerStampTarget, latticeStampGroup, stampFollowsLattice, setLatticeStampOwn } from '../core/stamp/target.js';
import {
  isLatticeLayer, latticeOwnerLayer, isCarved, carvesNow, setLayerCarve, setLayerPlacement, setActiveLayer, addLayer, brickKindLayer, newBrickKindLayer, getActiveLayer, typedLayerName,
  setLayerVisible, setLayerShowColor, setLayerLocked, isUserLocked, removeLayer, renameLayer, eyeIconSVG, flashLayerGeometry,
  syncLayerZOrder, applyLayerState, renderLayersPanel, setLayerStampField, setLayerStampFields, stampIconSVG, paletteIconSVG,
  innerLayerName, moveInnerLayer, removeInnerLayer, renameInnerLayer, addInnerLayer, splitInnerLayer, BRICK_KIND_LAYERS,
} from '../editor/layers.js';
import { MULTISELECT_HOLD_MS } from '../editor/editor-multiselect-gesture.js';
import { inputProfileFor } from '../editor/editor-input.js';
import { strengthPercent, writeStrength, STAMP_STRENGTH } from '../core/stamp/strength.js';
import { scrollUnderPinned, headIsPinned, pinLineOf } from './sticky-heads.js';
import { registerUndoPart } from '../editor/undo-parts.js';
import { patchLayers, textSourceOf, textLayerOfPatch } from '../core/height/compose.js';
import { normaliseHeightLayer } from '../core/height/layer.js';
import { normaliseStlLayer } from '../core/stl/layer.js';
import { FRAME_LABELS, UI_LABELS } from '../core/frame-labels.js';
import { EDITOR_MOBILE_QUERY, EDITOR_LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';
import { STACK_UNFOLDED_EVENT } from '../editor/editor-drawer.js';
import { makeSplitter } from '../editor/splitter.js';
import { commitEdit } from '../editor/editor-commit.js';
import { clearBrickElements } from '../editor/editor-clear.js';
import { themeSectionEl, themeColorEl, themeEasyEl, SECTION_ICONS } from './section-themes.js';
import { BRICK_REGIONS, brickCardRegionTable, brickCardRegionOf } from './brick-tab-sections.js';
import { mountIconGrid } from './icon-select.js';
import { TIER_ATTR, BRICK_SETTING_ATTR, builderTier, stampTiers, sectionPanels } from './easy-mode.js';
import { mountMoreFoot, refreshEasyMore } from './easy-view.js';
import { attachNumberSteppers } from './stepper-steps.js';
import { flowIndexAt } from './multi-column.js';
import { attachControlHelp } from './control-help.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { uiIconSvg, uiIconEl } from '../core/icons.js';
import { featureIconSvg } from './feature-icons.js';
import { libIcons } from '../core/lib-icons.js';
import { drawingThumbnail, pixelThumbnail } from './layer-thumbnails.js';
import { PATTERN_DEFAULTS } from '../editor/editor-lattice-pattern.js';
import { layerListStyle, setLayerListStyle, LAYER_LIST_STYLES, LAYER_LIST_STYLE_EVENT } from '../core/layer-list-style.js';
import {
  openStlId, toggleStlCard, closeStlCards, setStlEnabled, removeStlLayer, setStlField, setStlStampField, syncStlPanel, openStlAddSheet, LAYER_STACK_STALE, openBaseEditor,
} from './stl-panel.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';
import { showToast } from '../core/toast.js';
import { THICKEN_SETTINGS_SYNCED } from './back-flat-ui.js';
import { FEATURE_DOWNLOADS, FEATURE_DOWNLOAD_LABEL, downloadFeature } from './download-menu.js';
import { PLOT_PEN_ROWS, plotKey, isPlotKey, plotRecords, pensText, plotLineCount, layerRowName } from '../core/plot/plot-place.js';
import { penShowsWidth } from '../core/plot/plot-ink.js';
import {
  openPlotImport, setActivePlot, activePlot, setPlotFlag, renamePlot, removePlot, reorderPlots, setPenVisible, renamePen, canMovePen, movePen, plotPen, onPlotChange,
  setActivePen, activePen, addPen, removePen, setPenShowWidth,
} from './plot-controller.js';

/** The stack key of the Thicken line (never a layer: not stored, not in P.layerOrder). */
export const THICKEN_LINE_KEY = 'thicken';
/** The stack key of the Back line (Fred 2026-12-28, "add a vector text or pixel on the back after thicken"; never a layer). */
export const BACK_LINE_KEY = 'back';
/** The stack's ZONES, in DISPLAY order (top first): each is a placement (core/stamp/placement.js) -- top-only detail, the body,
 *  carved in the back. STACK_LINES are the line rows BETWEEN them, in the same order. */
export const STACK_ZONES = Object.freeze(['afterBack', 'withSurface', 'onBack']);
/**
 * The LINE rows of the stack (ONE row builder, lineRow; ONE drop rule, applyStackDrop). Each sits between its `above` and
 * `below` zones:
 *   handle    the line itself drags by its ≡ (the Thicken line, as before); none: rows cross it, the line stays
 *   accepts   the feature types that may sit BELOW it (null = every type); a drop of another type there is refused
             (STACK_DROP_RULES 'backTypes')
 *   greys     (P) => the line has no effect now: its row greys with `note` (DISPLAY ONLY, as main/back-flat-ui.js greys rows)
 *   opens     the row a tap on the line selects (its settings card): the Back line opens the Thicken card (its Back: Shell /
 *             Flat / Rim live there)
 */
export const STACK_LINES = Object.freeze([
  Object.freeze({ key: THICKEN_LINE_KEY, above: 'afterBack', below: 'withSurface', title: 'Thicken', icon: 'thicken-line', theme: 'thicken',
    type: '↓ body · ↑ top only', tip: 'Thicken: below the line part of the body, above it top-only detail', handle: true,
    handleTip: 'Drag the line: features below it are part of the body, above it top-only detail',
    stateIds: Object.freeze({ sidebar: 'layerStackThickenState', editor: 'editorLayerStackThickenState' }), accepts: null, opens: THICKEN_LINE_KEY }),
  Object.freeze({ key: BACK_LINE_KEY, above: 'withSurface', below: 'onBack', title: 'Back', icon: 'back-line', theme: 'thicken',
    type: '↓ carved in the back', tip: 'Back: Vector and Pixel features below the line are carved into the back, drawn as the back is seen (the piece flipped over)',
    handle: false, stateIds: null, accepts: Object.freeze(['draw', 'height', 'lattice']),
    greys: (p) => !p.thickenEnabled, note: 'Thicken is off: no back to carve', opens: THICKEN_LINE_KEY }),
]);
const lineOf = (key) => STACK_LINES.find((l) => l.key === key) || null;
export const isLineKey = (key) => !!lineOf(key);
/**
 * The drops the stack REFUSES (owner 2026-12-28, via the advisor): the drop is undone (the list redraws, nothing is written)
 * and its `reason` shows (a toast). Each rule reads the drop: { want: key -> zone (null: the lines out of their order),
 * byKey } and answers the keys it refuses (or true for the whole drop). First rule that refuses wins.
 *   lineOrder  the Thicken line dragged under the Back line (the zones would read upside down)
 *   plotAboveThicken  a Plot row dragged below the Thicken line (a Plot is drawn on the finished top; it carves nothing)
 *   backTypes  a feature type its line does not take below it (STACK_LINES accepts: Bricks and Mesh are never carved in the back)
 */
export const STACK_DROP_RULES = Object.freeze([
  Object.freeze({ id: 'lineOrder', reason: 'The Thicken line stays above the Back line', refuses: ({ want }) => !want }),
  // a Plot is drawn on the finished top (never carved): its row stays above the Thicken line (FEATURE_TYPES.plot placement)
  Object.freeze({ id: 'plotAboveThicken', reason: 'A Plot is drawn on the finished top: it stays above the Thicken line',
    refuses: ({ want, byKey }) => [...want].filter(([k, zone]) => byKey.get(k).type === 'plot' && zone !== STACK_ZONES[0]).map(([k]) => k) }),
  Object.freeze({ id: 'backTypes', reason: 'Bricks and Mesh can\'t be carved in the back: only Vector, Pixel and Lattice',
    refuses: ({ want, byKey }) => [...want].filter(([k, zone]) => {
      const L = STACK_LINES.find((l) => l.below === zone);
      return !!L && !!L.accepts && !L.accepts.includes(byKey.get(k).type);
    }).map(([k]) => k) }),
]);
/** Pure: the first STACK_DROP_RULES rule a drop breaks: { rule, keys } (keys: the refused rows; [] = the whole drop), or null. */
export function refusedDrop(want, byKey) {
  for (const rule of STACK_DROP_RULES) {
    const r = rule.refuses({ want, byKey });
    if (r === true || (Array.isArray(r) && r.length)) return { rule, keys: Array.isArray(r) ? r : [] };
  }
  return null;
}

const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const edLayers = () => { const ed = editor(); return ed && Array.isArray(ed._layers) ? ed._layers : []; };
const brickSettings = () => (P.brickSettings && typeof P.brickSettings === 'object' ? P.brickSettings : null);
/** A heavy main/ module the stack needs only for an action (the editor door, the brick commit, the Height tab): loaded on use. */
const lazy = { framePanel: () => import('./frame-panel.js'), brickPanel: () => import('./brick-panel.js'), heightPanel: () => import('./height-panel.js'),
  lattice: () => import('../editor/editor-lattice-pattern.js') };
/** The editor on 	ab: switched to it when the editor is already up (it stays open), else opened on it. */
async function openEditorTab(tab) {
  if (editorUp()) { const m = await import('./editor-tabs.js'); return m.setEditorTab(tab); }
  const m = await lazy.framePanel(); return m.openEditorOn(tab);
}
const inches = (v) => String(Number(Math.abs(Number(v) || 0).toFixed(3)));
/** A card's Strength percent as the value its layer stores (core/stamp/strength.js): undefined at 100 % (the field removed). */
const strengthValue = (pct) => writeStrength({}, pct)[STAMP_STRENGTH.field];
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round3 = (v) => Math.round(v * 1000) / 1000;
/** An optional own field written as ABSENT at its default (0): a board never touched keeps no field. */
const unlessZero = (v) => (v === 0 ? undefined : v);

/**
 * Each type's CARD ROWS (FEATURE_CARD_ROWS ids): { get(item), set(item, v) } -- the value in the row's own unit (Raised /
 * Carved: 'raised' | 'carved'; % / in). Where the type ALREADY has the field, the row edits THAT field through the type's
 * existing write (no second copy); only the fields a type lacked are new (core/stamp/strength.js, pass-fields.js).
 *   relief    Draw / Lattice: the sign of layer.depth; Bricks: P.brickSettings.invert (the Brick panel's setInvert);
 *             STL / Height: the record's raise (the panels' own 'raise' control)
 *   strength  NEW everywhere: layer.strength / P.brickSettings.strength / rec.strength
 *   zOffset   STL: position.z (the panel's Z control, the pass's zOffset); Height: rec.zOffset (its Z offset control);
 *             NEW for Draw / Lattice (layer.zOffset) and Bricks (P.brickSettings.zOffset)
 *   soften    STL: rec.softness (its Edge softness); Draw / Lattice: layer.edgeFilletRadius (Edge fillet: the relief's edge
 *             rolled off over that many inches -- its Blur, in grid cells, only rounds a flat layer's outline: measured)
 *             NEW for Height (rec.softness) and Bricks (P.brickSettings.softness)
 *   ground    Draw / Lattice: layer.suppression ('Smooth the terrain'); Bricks: every brick layer's suppression (the field
 *             their passes read); NEW for STL / Height (rec.suppression)
 *   over      "Over features below" (Fred 2026-12-27, Cover): Draw / Lattice: layer.cover (true | absent = Add); Bricks:
 *             P.brickSettings.cover (all brick regions at once: the bricks are ONE stack item, one pass setting like their
 *             Strength); STL / Height: the record's blend ('cover' | 'add' | 'max', the panels' own Blend control)
 */
/** A Vector's records (its inner layers, bottom first; a Lattice / a saved one-layer Vector: [its layer]). */
const recordsOf = (item) => (Array.isArray(item.layers) && item.layers.length ? item.layers : [item.ref]);
/** The Vector's SELECTED inner layer (the editor's active layer when it is one of the feature's), else the feature's own
 *  record -- for a one-layer Vector (every saved board) always that one layer, as before. */
const innerOf = (item) => { const ed = editor(), id = ed ? getActiveLayer(ed) : null; return recordsOf(item).find((l) => String(l.id) === String(id)) || item.ref; };
const idsOf = (item) => recordsOf(item).map((l) => l.id);
// A several-layer Vector (Fred 2026-11-30, the judgement call): Relief, Soften edges and Ground under it are each inner
// layer's OWN stamp settings (the rows supersede that layer's controls in the card, FEATURE_CARD_ROWS `supersedes`) -- they
// edit the SELECTED inner layer, as the hosted Stamp settings beside them do; Strength and Z offset are the FEATURE's (no
// per-layer control of their own) -- written to every inner layer at once, ONE commit (the Bricks card's 'ground' route). A
// one-layer Vector: its one layer, exactly as before. A generated Lattice (EDITOR_TREE groups: ONE feature in the sidebar
// too, owner 2026-12-23) keeps what each kind layer's own card edited: EVERY row edits its SELECTED kind layer (featRef /
// featIds), as the Rails / Ties / Nodes cards did one layer each.
const featRef = (item) => (item.group ? innerOf(item) : item.ref);
const featIds = (item) => (item.group ? [innerOf(item).id] : idsOf(item));
const EDITOR_LAYER_ROWS = Object.freeze({
  relief: Object.freeze({
    get: (item) => (num(innerOf(item).depth) < 0 ? 'carved' : 'raised'),
    set: (item, v) => { const l = innerOf(item), d = Math.abs(num(l.depth)); return setLayerStampField(editor(), l.id, 'depth', v === 'carved' ? -d : d); },
  }),
  strength: Object.freeze({
    // a one-layer Vector: not shown, its Height says it (seating review 2026-12-27); a several-layer Vector's "Overall %"
    hidden: (item) => item.type === 'draw' && recordsOf(item).length <= 1,
    get: (item) => strengthPercent(featRef(item).strength),
    set: (item, pct) => setLayerStampField(editor(), featIds(item), STAMP_STRENGTH.field, strengthValue(pct)),
  }),
  zOffset: Object.freeze({ get: (item) => num(featRef(item).zOffset), set: (item, v) => setLayerStampField(editor(), featIds(item), 'zOffset', unlessZero(v)) }),
  soften: Object.freeze({
    get: (item) => round3(num(innerOf(item).edgeFilletRadius)),
    set: (item, v) => setLayerStampField(editor(), innerOf(item).id, 'edgeFilletRadius', v),
  }),
  // ORGANIC <-> FLAT + TEXTURE (Fred 2026-12-27; core/stamp/pass-fields.js): the selected inner layer's, as Soften edges.
  // A write sets BOTH fields (surfaceFollowWrite: one commit, one undo step); a saved layer without them reads as its nearest
  // setting (surfaceFollowView) and is never written by a read. They replace the Surface toggle and Ground under it (its
  // layer.suppression: still read by the engine on a layer without the fields, so a saved one keeps its look).
  // Sits on the board (seating review 2026-12-27): the Easy chips -- they only set the two sliders (SEAT_CHIPS), one commit
  seat: Object.freeze({ get: (item) => seatChipOf(innerOf(item)),
    set: (item, id) => { const l = innerOf(item), f = seatChipWrite(l, id); return f ? setLayerStampFields(editor(), l.id, f) : undefined; } }),
  follow: Object.freeze({ get: (item) => surfaceFollowView(innerOf(item)).flatPct,
    set: (item, pct) => { const l = innerOf(item); return setLayerStampFields(editor(), l.id, surfaceFollowWrite(l, { flatPct: pct })); } }),
  texture: Object.freeze({ get: (item) => surfaceFollowView(innerOf(item)).texturePct,
    set: (item, pct) => { const l = innerOf(item); return setLayerStampFields(editor(), l.id, surfaceFollowWrite(l, { texturePct: pct })); } }),
  // the FEATURE's (every inner layer at once, like Strength): stored true, Add = no field (every saved layer's)
  over: Object.freeze({ get: (item) => (featRef(item).cover === true ? 'cover' : 'add'),
    set: (item, v) => setLayerStampField(editor(), featIds(item), 'cover', v === 'cover' ? true : undefined) }),
});
/** A Vector's rows: the shared ones (its Surface toggle, the owner 2026-12-26, became Organic <-> Flat, shared with the Lattice
 *  and the Pixel, Fred 2026-12-27). */
const DRAW_ROWS = EDITOR_LAYER_ROWS;
/** A brick setting written (absent at its default) and committed as the 3D-only brick setting it is ('surface': re-masks). */
async function setBrickSurfaceField(field, v) {
  if (!P.brickSettings) return;
  if (v === undefined) delete P.brickSettings[field]; else P.brickSettings[field] = v;
  (await lazy.brickPanel()).commitBrickSetting('surface');
}
// the Bricks regroup (owner 2026-12-28, main/brick-tab-sections.js): Relief ("Bricks are") and Over features below are panel rows
// of the On-the-surface section now (#brickReliefRow / #brickCoverRow: the same fields, the panel's own writes), so the card
// has no row of its own for them; the rows left here show in the card's More group (MORE_CARD_ROWS)
const BRICK_ROWS = Object.freeze({
  // every brick pass at once (the stack shows the bricks as ONE item): P.brickSettings.strength, a 3D-only brick setting
  // `setting` (EASY MODE's "N changed", main/easy-mode.js BRICK_SETTING_ATTR): the P.brickSettings path the row writes --
  // absent at its default, as DEFAULT.brickSettings has it (Ground under it: the brick layers' own field, none here)
  strength: Object.freeze({
    setting: STAMP_STRENGTH.field,
    get: () => strengthPercent(brickSettings() && brickSettings().strength),
    async set(_item, pct) { if (!P.brickSettings) return; writeStrength(P.brickSettings, pct); (await lazy.brickPanel()).commitBrickSetting('surface'); },
    // retired (owner 2026-12-28, the regroup: "Remove Overall % only" -- the Height gives nearly the same result): not shown at
    // 100 %, i.e. on every new board; a SAVED board that kept another value still carves with it and shows the row (in More),
    // so it can be set back -- at 100 % the field is removed (writeStrength) and the row goes
    hidden: () => strengthPercent(brickSettings() && brickSettings().strength) === 100,
  }),
  // `hidden` (owner 2026-12-27): on a 'stand' board (core/bricks/library.js HEIGHT_MODELS) the Height IS where the bricks stand
  // and 'Wall sits' what they stand on -- Lift and Smooth ground are not shown (their stored values are not read there)
  zOffset: Object.freeze({ setting: 'zOffset', get: () => num(brickSettings() && brickSettings().zOffset), set: (_item, v) => setBrickSurfaceField('zOffset', unlessZero(v)),
    hidden: () => heightModelOf(brickSettings()) === 'stand' }),
  // soften, the whole-outline blur: retired (owner 2026-12-28: it blurs the joints away) -- shown only on a saved board that has
  // a softness (main/brick-control-requires.js KEPT_FACT, the Overall % rule), which carves with it as before; at 0 the row goes
  soften: Object.freeze({ setting: 'softness', get: () => num(brickSettings() && brickSettings().softness), set: (_item, v) => setBrickSurfaceField('softness', v > 0 ? v : undefined),
    hidden: () => !keptRowFacts(brickSettings())[KEPT_FACT.softness] }),
  ground: Object.freeze({
    hidden: () => heightModelOf(brickSettings()) === 'stand',
    get: (item) => Math.round(num((item.ref[0] || {}).suppression) * 100),
    set: (item, pct) => setLayerStampField(editor(), item.ref.map((l) => l.id), 'suppression', pct / 100), // ONE commit for all
  }),
});
const HEIGHT_ROWS = Object.freeze({
  relief: Object.freeze({
    get: (item) => (item.ref.raise === false ? 'carved' : 'raised'),
    async set(item, v) { (await lazy.heightPanel()).setHeightField('raise', v !== 'carved', { id: item.ref.id }); },
  }),
  strength: Object.freeze({ get: (item) => strengthPercent(item.ref.strength),
    async set(item, pct) { (await lazy.heightPanel()).setHeightStampField(item.ref.id, STAMP_STRENGTH.field, strengthValue(pct)); } }),
  zOffset: Object.freeze({ get: (item) => num(item.ref.zOffset), async set(item, v) { (await lazy.heightPanel()).setHeightField('zOffset', v, { id: item.ref.id }); } }),
  soften: Object.freeze({ get: (item) => num(item.ref.softness),
    async set(item, v) { (await lazy.heightPanel()).setHeightStampField(item.ref.id, 'softness', v > 0 ? v : undefined); } }),
  // Organic <-> Flat + Texture (core/stamp/pass-fields.js): the record's pair, ONE step (setHeightStampFields); they replace
  // its Ground under it (rec.suppression: still read on a record without them, so a saved Pixel keeps its look)
  seat: Object.freeze({ get: (item) => seatChipOf(item.ref),
    async set(item, id) { const f = seatChipWrite(item.ref, id); if (f) (await lazy.heightPanel()).setHeightStampFields(item.ref.id, f); } }),
  follow: Object.freeze({ get: (item) => surfaceFollowView(item.ref).flatPct,
    async set(item, pct) { (await lazy.heightPanel()).setHeightStampFields(item.ref.id, surfaceFollowWrite(item.ref, { flatPct: pct })); } }),
  texture: Object.freeze({ get: (item) => surfaceFollowView(item.ref).texturePct,
    async set(item, pct) { (await lazy.heightPanel()).setHeightStampFields(item.ref.id, surfaceFollowWrite(item.ref, { texturePct: pct })); } }),
  over: Object.freeze({ get: (item) => normaliseHeightLayer(item.ref).blend,
    async set(item, v) { const H = await lazy.heightPanel(); H.setHeightField('blend', v, { id: item.ref.id }); H.syncHeightPanel(); } }),
});
const STL_ROWS = Object.freeze({
  relief: Object.freeze({ get: (item) => (item.ref.raise === false ? 'carved' : 'raised'), set: (item, v) => setStlField('raise', v !== 'carved', item.ref.id) }),
  strength: Object.freeze({ get: (item) => strengthPercent(item.ref.strength), set: (item, pct) => setStlStampField(item.ref.id, STAMP_STRENGTH.field, strengthValue(pct)) }),
  zOffset: Object.freeze({ get: (item) => num(item.ref.position && item.ref.position.z), set: (item, v) => setStlField('posZ', v, item.ref.id) }),
  soften: Object.freeze({ get: (item) => num(item.ref.softness), set: (item, v) => setStlField('softness', v, item.ref.id) }),
  ground: Object.freeze({ get: (item) => Math.round(num(item.ref.suppression) * 100),
    set: (item, pct) => setStlStampField(item.ref.id, 'suppression', pct > 0 ? pct / 100 : undefined) }),
  over: Object.freeze({ get: (item) => normaliseStlLayer(item.ref).blend, set: (item, v) => setStlField('blend', v, item.ref.id) }),
});
/** A Plot's card row (main/plot-controller.js setPlotFlag: one step): its preview on / off. (Its steep spots: the 3D view's
 *  steep-spot pill, core/preview/leader-lines.js STEEP_SPOT_BADGE -- Fred 2026-12-30, one place only.) */
const PLOT_ROWS = Object.freeze({
  plotShow: Object.freeze({ get: (item) => (item.ref.show === false ? 'off' : 'on'), set: (item, v) => setPlotFlag(item.ref.id, 'show', v !== 'off') }),
});

/** A generated Lattice's kind layers (editor-lattice-pattern.js _ensureKindLayers: the owner's pattern.layers, kind -> id):
 *  the tree's layer-row glyph per kind. */
const LATTICE_KIND_ICONS = Object.freeze({ rails: '═', ties: '║', nodes: '●', contour: '◯' });
/** The kind of layer `id` in `owner`'s pattern (null: not one of its kind layers). */
const latticeKindOf = (owner, id) => {
  const ids = owner && owner.pattern && owner.pattern.layers;
  return ids ? Object.keys(ids).find((k) => String(ids[k]) === String(id)) || null : null;
};
/** THE LAYER ROW PICTURES (owner 2026-12-23, listmock2 "Proposed"; 2026-12-24: "these should be either thumbnails or
 *  nothing", "or in the text list its nothing", "for lattice and brick can we also use thumbnails?"): per layer KIND (a
 *  FEATURE_TYPES subRows row's `chip`), ONE rule per list style (core/layer-list-style.js):
 *    compact    the chip left of the layer's name (both lists: the sidebar is a text list too): a library icon from Fred's
 *               library (core/lib-icons.js), `lib(row)` its name, `style(row)` its colours; null = NOTHING (the column keeps
 *               its width, empty, so the names line up)
 *    previews   'thumbnail': the editor list's 40 px preview slot shows the layer's OWN content (main/layer-thumbnails.js),
 *               nothing when it has none
 *  The Lattice kinds draw in their lattice's own colours, `var(--kind-<kind>)` (the custom properties the Lattice panel's
 *  swatches use, editor/lattice-side-column.js _applyKindColor), set on the chip from its pattern (latticeChipColours);
 *  a brick element layer's icon takes its kind's row mark (layers.js BRICK_KIND_LAYERS tint). */
const LATTICE_KINDS = Object.freeze(['nodes', 'ties', 'rails']);
const BRICK_CHIP_ICONS = Object.freeze({ wall: 'brick-wall-fill', frame: 'brick-frame', brush: 'brick-brush' });
const brickKindOf = (row) => (row.layer && BRICK_CHIP_ICONS[row.layer.brickKind] ? row.layer.brickKind : 'wall'); // a pre-slice-3 Bricks layer: the wall
const latticeChip = (kind) => Object.freeze({ compact: Object.freeze({ lib: () => `lattice-${kind}`, style: (row) => row.chipStyle || '' }), previews: 'thumbnail' });
export const LAYER_CHIPS = Object.freeze({
  vector: Object.freeze({ compact: null, previews: 'thumbnail' }), // a Vector's layer
  // a Lattice's Contour layer (its drawn outline; Fred 2026-12-25: every lattice row wears its kind's icon): the outline in its
  // lattice's contour colour (Fred's library has no contour picture: core/icons.js 'lattice-contour', a Lucide one)
  contour: Object.freeze({ compact: Object.freeze({ ui: () => 'lattice-contour', style: (row) => `${row.chipStyle || ''}; color: var(--kind-contour, ${PATTERN_DEFAULTS.colors.contour})` }), previews: 'thumbnail' }),
  nodes: latticeChip('nodes'),
  ties: latticeChip('ties'),
  rails: latticeChip('rails'),
  brick: Object.freeze({ compact: Object.freeze({ lib: (row) => BRICK_CHIP_ICONS[brickKindOf(row)], style: (row) => `color: ${BRICK_KIND_LAYERS[brickKindOf(row)].tint}` }), previews: 'thumbnail' }),
  paint: Object.freeze({ compact: null, previews: 'thumbnail' }), // a Pixel paint layer
  image: Object.freeze({ compact: null, previews: 'thumbnail' }), // a Pixel image layer
  // a Plot's pen layer: the Lucide pen in the pen's own colour (no thumbnail: its lines are not on the editor's canvas layers)
  pen: Object.freeze({ compact: Object.freeze({ ui: () => 'plot-pen', style: (row) => `color: ${(row.layer && row.layer.colour) || '#202020'}` }), previews: 'thumbnail' }),
});
/** How each kind's thumbnail is made (main/layer-thumbnails.js): a drawing layer from the editor's canvas (lines one screen
 *  width but bricks at their own scale: a wall of thin outlines would be a smudge), a Pixel layer from its raster.
 *  Each takes `rows` (subRows entries, bottom first: one for a layer row, a feature's visible layers for its row,
 *  FEATURE_TYPES previews) and the cache key of a feature's picture (null: a layer row's own). */
const lineThumb = (rows, key = null) => drawingThumbnail(editor(), rows.map((r) => r.id), { minStroke: true, key });
const brickThumb = (rows, key = null) => drawingThumbnail(editor(), rows.map((r) => r.id), { minStroke: false, key });
const rasterThumb = (rows) => pixelThumbnail(rows.map((r) => r.layer), () => refreshEditorStack());
const THUMBNAIL_OF = Object.freeze({
  vector: lineThumb, contour: lineThumb, nodes: lineThumb, ties: lineThumb, rails: lineThumb,
  brick: brickThumb,
  paint: rasterThumb, image: rasterThumb,
});
/** The kind colours a lattice's chips draw with: its pattern's own, else the defaults (the Colors swatches' values). */
const latticeChipColours = (owner) => {
  const c = { ...PATTERN_DEFAULTS.colors, ...(owner && owner.pattern && owner.pattern.colors) };
  return [...LATTICE_KINDS, 'contour'].map((k) => `--kind-${k}: ${c[k]}`).join('; ');
};

/**
 * The FEATURE kinds, declared once (step 1 of the stack; their sub-layers are step 2, the editor's layer tabs step 3):
 *   theme / icon    the card's colour and glyph (SECTION_THEMES / SECTION_ICONS ids)
 *   editorTab       the sidebar card has "Edit in 2D" (the editor opened on that row, its stackTab); none = no such link
 *                   (a Mesh: no 2D view yet, its card holds its settings)
 *   name(item) / summary(item)   the header's name and the open card's read-only summary line
 *   placement(item) / setPlacement(item, v)   its Thicken side, through the engine's own field
 *   enabled         { get(item), set(item, on), title }: its Stamp switch (the sidebar card's head; absent: none)
 *   previews        its row's picture in the editor list's Previews style (owner 2026-12-24: "the preview of the whole
 *                   feature should be additive of all"): 'layers' = its subRows' pictures (THUMBNAIL_OF) stacked into one,
 *                   bottom layer first, fitted as a layer's; a layer its eye hides left out (EDITOR_ROW_EYE: the feature's
 *                   own eye too); nothing when nothing draws. Absent (a Mesh; the Wood frame row): its slot as before
 *   add()           '+ Add feature': its app's existing create path; resolves to the new item's key (or null)
 *   rows            { <FEATURE_CARD_ROWS id>: { get(item), set(item, v) } }: the open card's setting rows (Raised / Carved,
 *                   Strength, Z offset, Soften edges, Ground under it), each through the type's own write; shown while the
 *                   layer carves (cardCarves). EDITOR_LAYER_ROWS / BRICK_ROWS / HEIGHT_ROWS / STL_ROWS above.
 *  The EDITOR view (STACK_VIEWS.editor, Fred 2026-11-23: the editor's layer tabs became this same stack):
 *   stackTab        the editor tab (main/editor-tabs.js EDITOR_TABS id) whose tools + settings a selected row shows
 *   pick(item, sub) make the row the one the editor edits (its app's own active-layer / active-patch call; UI state only)
 *   subRows(item)   its inner layers, top first: [{ id, name, icon }] (indented fold-open rows, in BOTH stacks; none = no fold)
 *   activeSub(item) the id of its ACTIVE inner layer (the app's own state, read: the sidebar marks that inner row and a
 *                   change opens the feature, openForSub), null = none, undefined = not known yet (its module not loaded)
 *   cardEditsActiveSub  its feature row's sidebar card edits its ACTIVE inner layer (a Vector: HOSTED #stampLayerSettings):
 *                   the viewport's [2D] opens the editor on that layer row, where the same settings are (openEditorOnSelection)
 */
/** '+ Brick' on a board whose bricks already have every region (FEATURE_TYPES.brick.add): said, never a silent no-op. */
export const BRICKS_ALREADY_THERE = 'Bricks are already on this board: Wall, Brick frame and Strokes are all in Features';
/** The board has brick region `r`'s layer (BRICK_REGIONS; found by its kind, editor/layers.js brickKindLayer's rule). */
const hasBrickRegion = (r) => edLayers().some((l) => l && l.brickKind === r.layerKind);
/** A new layer for each brick region given (layers.js newBrickKindLayer: a gone region's back under its own name, another
 *  Strokes numbered "Strokes 2") -- a returned Wall / Brick frame laid with the board's OWN settings, a Strokes empty
 *  (brick-panel.js relayBrickRegions, one undo step): bricks UI review B4's route, read by '+ Brick' (FEATURE_TYPES.brick.add,
 *  the gone regions) and the Bricks rows' Add layer (PROPS_EXTRA addLayer). Returns the new layers. */
async function addBrickRegions(regions) {
  const ed = editor();
  if (!ed || !regions.length) return [];
  const made = regions.map((r) => newBrickKindLayer(ed, r.layerKind));
  await (await lazy.brickPanel()).relayBrickRegions(regions.map((r) => r.layerKind));
  return made;
}
/** The regions the Bricks rows' Add layer offers now (BRICK_REGIONS `layerAdd`): a 'many' one always (Strokes: Fred
 *  2026-12-27, "Several"), a `true` one while the board has no layer for it. */
const brickLayersToAdd = () => BRICK_REGIONS.filter((r) => r.layerAdd === 'many' || (r.layerAdd && !hasBrickRegion(r)));
let _bricksAddPending = false; // '+ Brick' on a board with no bricks, its new board not laid yet (FEATURE_TYPES.brick.add)
export const FEATURE_TYPES = Object.freeze({
  brick: Object.freeze({
    label: 'Brick', theme: 'brick', icon: SECTION_ICONS.brick, editorTab: 'brick', tabLabel: 'Brick', previews: 'layers',
    name: () => 'Bricks',
    summary: (item) => {
      const s = brickSettings() || {};
      // its layers named in the order its rows list them (subRows: top first -- Strokes, Brick frame, Wall)
      const parts = [...item.ref].reverse().map((l) => l.name).filter(Boolean).join(' · ');
      return `${parts ? `${parts} — ` : ''}${s.invert ? 'Carved' : 'Raised'} ${inches(s.reliefIn)} in`;
    },
    placement: () => placementOf(brickSettings() && brickSettings().placement),
    async setPlacement(_item, v) {
      if (!P.brickSettings) return;
      if (v === 'afterBack') P.brickSettings.placement = 'afterBack'; else delete P.brickSettings.placement;
      (await lazy.brickPanel()).commitBrickSetting('surface'); // a 3D-only brick setting: re-masks, no re-lay (SURFACE_ONLY_SETTING_KEYS)
    },
    // brick polish item 6: the bricks' Stamp switch is their layers' own (layer.carve, the gate the brick masks read:
    // stamp-mask-manager.js carvesNow) -- the Vector / Lattice feature's switch, every brick layer at once, ONE commit
    enabled: { get: (item) => item.ref.some(isCarved),
      set: (item, on) => setLayerStampField(editor(), item.ref.map((l) => l.id), 'carve', !!on),
      title: 'Stamp the bricks into the surface (3D)' },
    rows: BRICK_ROWS,
    stackTab: 'brick',
    // a part row = its layer becomes the active one (bricks land on the ACTIVE layer, item 22 slice 3); brick regions (Fred
    // 2026-12-25): a region row (Wall / Frame / Strokes) shows THAT region's panels, the Bricks row (sub null) General
    async pick(item, sub) {
      const ed = editor();
      if (ed && sub != null) { setActiveLayer(ed, sub); flashLayerGeometry(ed, sub); }
      const l = sub != null ? item.ref.find((x) => String(x.id) === String(sub)) : null;
      const bp = await lazy.brickPanel();
      bp.selectBrickRegion(l ? (bp.regionOfLayerKind(l.brickKind) || {}).id || null : null, { arm: true });
    },
    activeSub: (item) => { const ed = editor(), id = ed ? getActiveLayer(ed) : null; return id != null && item.ref.some((l) => String(l.id) === String(id)) ? String(id) : null; },
    subRows: (item) => item.ref.map((l) => ({ id: l.id, name: brickRowName(l), icon: '▪', chip: 'brick', layer: l })).reverse(),
    // brick regions (Fred 2026-12-25): '+ Brick' makes the three regions' layers (layers.js BRICK_KIND_LAYERS) -- the Wall
    // laid at once (Stretcher), the Frame there but off, the Strokes empty (main/brick-panel.js NEW_BRICK_BOARD). A board
    // that already has bricks keeps its settings; bricks UI review B4 (2026-12-26: a region deleted in the editor could never
    // come back, '+ Brick' did nothing and said nothing): the MISSING regions' layers come back, a returned Wall / Brick frame
    // laid with the board's own settings (brick-panel.js relayBrickRegions, one undo step); nothing missing (or a board from
    // before the regions, with no region layer): a message says the bricks are already there
    async add() {
      const ed = editor();
      if (!ed) return null;
      const bp = await lazy.brickPanel();
      if (!stackItems().some((i) => i.type === 'brick')) {
        // review R4 (2026-12-28): the layers come behind the card, so a second tap inside its paint wait still saw no
        // bricks and laid a second board: while one is pending, another tap does nothing
        if (_bricksAddPending) return null;
        _bricksAddPending = true;
        try {
          await bp.layNewBrickBoard(() => { for (const r of BRICK_REGIONS) brickKindLayer(ed, r.layerKind); }); // the layers behind the card
        } finally { _bricksAddPending = false; }
        return STACK_BRICKS_KEY;
      }
      const missing = BRICK_REGIONS.some(hasBrickRegion) ? BRICK_REGIONS.filter((r) => !hasBrickRegion(r)) : [];
      if (!missing.length) { showToast(BRICKS_ALREADY_THERE, 'info'); return STACK_BRICKS_KEY; }
      await addBrickRegions(missing);
      return STACK_BRICKS_KEY;
    },
  }),
  draw: Object.freeze({
    label: 'Vector', theme: 'stamp', icon: SECTION_ICONS.stamp, editorTab: 'artwork', tabLabel: 'Vector', previews: 'layers',
    name: (item) => item.ref.name || 'Layer',
    summary: (item) => { const n = recordsOf(item).length, s = stampSummaryText(layerStampTarget(innerOf(item))); return n > 1 ? `${s} · ${n} layers` : s; },
    placement: (item) => placementOf(item.ref.placement),
    // ONE Thicken side per feature: a several-layer Vector writes every inner layer, ONE commit (setLayerPlacement's route)
    setPlacement: (item, v) => (recordsOf(item).length > 1 ? setLayerStampField(editor(), idsOf(item), 'placement', v === 'withSurface' ? undefined : v)
      : setLayerPlacement(editor(), item.ref.id, v)),
    enabled: { get: (item) => recordsOf(item).some(isCarved),
      set: (item, on) => (recordsOf(item).length > 1 ? setLayerStampField(editor(), idsOf(item), 'carve', !!on) : setLayerCarve(editor(), item.ref.id, on)),
      title: 'Stamp this feature into the surface (3D)' },
    rows: DRAW_ROWS,
    stackTab: 'artwork',
    cardEditsActiveSub: true,
    // the row: its selected inner layer stays the drawing target (Pixel's pickHeightPatch keeps the patch's active layer);
    // an inner row: that layer (the old row's flash)
    pick: (item, sub) => { const ed = editor(); const id = sub != null ? sub : innerOf(item).id; if (ed) { setActiveLayer(ed, id); flashLayerGeometry(ed, id); } },
    activeSub: (item) => { const ed = editor(), id = ed ? getActiveLayer(ed) : null; return id != null && recordsOf(item).some((l) => String(l.id) === String(id)) ? String(id) : null; },
    // its inner layers, top first (as Pixel's paint layers: one row even for a one-layer Vector)
    subRows: (item) => recordsOf(item).map((l) => ({ id: l.id, name: innerLayerName(l), icon: '✒', chip: 'vector', layer: l })).reverse(),
    async add() {
      const ed = editor();
      if (!ed) return null;
      // the add (layer panel, session save, change pipeline) runs behind the remask's card, as Vector stamping's '+' did
      const made = await withLoadingStageShownFirst('heightMask', () => { const l = addLayer(ed); setActiveLayer(ed, l.id); return l; });
      return made ? `layer:${made.id}` : null;
    },
  }),
  // A stack item is ONE kind layer (Rails, Ties, Nodes: stackItems, as before). BOTH lists show a generated Lattice as ONE
  // feature (owner 2026-12-23, the editor tree; the sidebar the same day, "Reduced layer in main"; EDITOR_TREE groups:
  // editorTreeItems): `item.group`, `item.layers` = its kind layers in stamp order, `ref` = the pattern's owner (the Rails
  // layer). Every field below reads a one-layer item exactly as before; the sidebar card's summary is its selected kind layer's.
  lattice: Object.freeze({
    label: 'Lattice', theme: 'lattice', icon: SECTION_ICONS.lattice, editorTab: 'lattice', tabLabel: 'Lattice', previews: 'layers',
    name: (item) => (item.group ? item.groupName : item.ref.name || 'Lattice'),
    summary: (item) => stampSummaryText(layerStampTarget(featRef(item))),
    placement: (item) => placementOf(item.ref.placement),
    setPlacement: (item, v) => (recordsOf(item).length > 1 ? setLayerStampField(editor(), idsOf(item), 'placement', v === 'withSurface' ? undefined : v)
      : setLayerPlacement(editor(), item.ref.id, v)),
    enabled: { get: (item) => recordsOf(item).some(isCarved),
      set: (item, on) => (recordsOf(item).length > 1 ? setLayerStampField(editor(), idsOf(item), 'carve', !!on) : setLayerCarve(editor(), item.ref.id, on)),
      title: 'Stamp this feature into the surface (3D)' },
    rows: EDITOR_LAYER_ROWS,
    stackTab: 'lattice',
    // the group's row: its selected kind layer stays the active one (else the owner); a kind row: that layer; a sidebar
    // row: its layer (the old row's flash)
    pick: (item, sub) => {
      const ed = editor(); if (!ed) return;
      const act = getActiveLayer(ed), id = sub != null ? sub : item.group && recordsOf(item).some((l) => String(l.id) === String(act)) ? act : item.ref.id;
      setActiveLayer(ed, id); flashLayerGeometry(ed, id);
    },
    activeSub: (item) => { if (!item.group) return null; const ed = editor(), id = ed ? getActiveLayer(ed) : null; return id != null && recordsOf(item).some((l) => String(l.id) === String(id)) ? String(id) : null; },
    // the group's kind layers, top first (none for a sidebar row: it IS one kind layer)
    subRows: (item) => (item.group ? recordsOf(item).map((l) => { const kind = latticeKindOf(item.ref, l.id);
      return { id: l.id, name: l.name || 'Layer', icon: LATTICE_KIND_ICONS[kind] || '✒', kind, chip: LAYER_CHIPS[kind] ? kind : 'vector', layer: l,
        chipStyle: latticeChipColours(item.ref) }; }).reverse() : []),
    // Fred 2026-12-25 (item 1, "+ Add Lattice ready"): a new layer holding a fresh Lattice pattern (editor-lattice-pattern.js
    // freshPattern), GENERATED at once behind the loading card (properties-shape-lattice.js regenerateLattice: its Rails /
    // Ties / Nodes / Contour rows, no plain "Layer 1" row first), STAMPED by default (NEW lattices only, item 6:
    // app-init.js MIGRATIONS 'lattice-new-stamped' -- a saved one keeps its own carve), then the editor on its Lattice row.
    // Named one past the lattices already there (item 12: the tree names a generated one by its count, EDITOR_TREE groups).
    async add() {
      const ed = editor();
      if (!ed) return null;
      const { freshPattern } = await lazy.lattice();
      const owners = editorTreeItems().filter((i) => i.group && i.type === 'lattice').length;
      const made = addLayer(ed, { name: typedLayerName(edLayers(), 'Lattice', owners), skipUndo: true });
      const pattern = made.pattern = freshPattern(ed);
      setActiveLayer(ed, made.id);
      const { regenerateLattice } = await import('../editor/properties-shape-lattice.js');
      await regenerateLattice(ed, { reroll: false, fromPanel: false });
      // its owner: the new Rails layer the generate gave the pattern to (the layer it started on is dropped, its .pattern gone)
      const owner = edLayers().find((l) => l && l.pattern === pattern) || made;
      for (const id of Object.values((owner.pattern && owner.pattern.layers) || {})) { const l = edLayer(id); if (l) l.carve = NEW_LATTICE_STAMPED; }
      setActiveLayer(ed, owner.id);
      commitEdit(ed, { amend: ed._lastPushedState }); // ONE undo step: the layer, its pattern, its generated rows (Generate's own step, corrected)
      _edScope = 'feature'; // its Lattice row: the whole lattice's panels
      openEditorTab('lattice');
      return `layer:${owner.id}`;
    },
  }),
  height: Object.freeze({
    label: 'Pixel', theme: 'height', icon: SECTION_ICONS.height, editorTab: 'height', tabLabel: 'Pixel', previews: 'layers',
    name: (item) => item.ref.name || 'Pixel',
    summary: (item) => {
      const n = Array.isArray(item.ref.layers) ? item.ref.layers.length : 1;
      return `${item.ref.raise === false ? 'Carved' : 'Raised'} · ${n} paint layer${n === 1 ? '' : 's'}`;
    },
    placement: (item) => placementOf(item.ref.placement),
    async setPlacement(item, v) { (await lazy.heightPanel()).setHeightField('placement', v, { id: item.ref.id }); },
    enabled: { get: (item) => item.ref.enabled !== false, async set(item, on) { (await lazy.heightPanel()).setHeightEnabled(item.ref.id, on); }, title: 'Stamp this Pixel' },
    rows: HEIGHT_ROWS,
    stackTab: 'height',
    async pick(item, sub) { const hp = await lazy.heightPanel(); hp.pickHeightPatch(item.ref.id); if (sub != null) hp.selectPatchLayer(sub); },
    activeSub: (item) => { const hp = _edMods.height; if (!hp) return undefined; const rec = hp.activeHeightLayer(), l = rec && rec.id === item.ref.id ? hp.activePatchLayer() : null; return l ? String(l.id) : null; },
    // its paint / image layers (core/height/compose.js patchLayers, bottom first): top first, as the Height panel lists them
    subRows: (item) => patchLayers(item.ref).map((l) => ({ id: l.id, name: l.name || 'Layer', icon: l.kind === 'image' ? '🖼' : '🖌', chip: l.kind === 'image' ? 'image' : 'paint', layer: l })).reverse(),
    async add() { const rec = await (await lazy.heightPanel()).newHeightPatch(); return rec ? `height:${rec.id}` : null; },
  }),
  stl: Object.freeze({
    label: 'Mesh', theme: 'stl', icon: SECTION_ICONS.stl, editorTab: null,
    name: (item) => item.ref.name || 'Mesh',
    summary: () => '', // its open card holds the STL panel's own settings (main/stl-panel.js #stlActive)
    placement: (item) => placementOf(item.ref.placement),
    setPlacement: (item, v) => setStlField('placement', v, item.ref.id),
    enabled: { get: (item) => item.ref.enabled !== false, set: (item, on) => setStlEnabled(item.ref.id, on), title: 'Stamp this Mesh' },
    rows: STL_ROWS,
    stackTab: 'stl', // no 2D view yet (planned): its panel points to the sidebar card
    pick: (item) => { _edStlKey = item.key; },
    // the STL add sheet; the new record arrives later (a download): it lands on 'stlLayersChanged' (_pendingAdd)
    add() { _pendingAdd = { type: 'stl', before: new Set((P.stlLayers || []).filter(Boolean).map((r) => r.id)) }; openStlAddSheet(); return null; },
  }),
  // a PLOT (Draw on relief, Fred 2026-12-30; main/plot-controller.js): a pen drawing on the relief, NEVER carved -- no Stamp
  // switch, no stamp order (its key stays out of P.layerOrder), always top-only detail (STACK_DROP_RULES 'plotAboveThicken').
  // Its pen layers (one per colour) are its rows (PLOT_PEN_ROWS); its placement is the feature's (the editor's plot tab)
  plot: Object.freeze({
    label: UI_LABELS.plotType, theme: 'plot', icon: SECTION_ICONS.plot, editorTab: 'plot', tabLabel: UI_LABELS.plotType,
    name: (item) => item.ref.name || UI_LABELS.plotType,
    summary: (item) => {
      const n = (item.ref.pens || []).length, lines = plotLineCount(item.ref);
      return `${n} pen${n === 1 ? '' : 's'} · ${lines} line${lines === 1 ? '' : 's'}${PLOT_PEN_ROWS === 'folded' && n ? ` — ${pensText(item.ref)}` : ''}`;
    },
    placement: () => 'afterBack',
    setPlacement() {}, // never moves: the drop rule refuses a crossing first
    rows: PLOT_ROWS,
    stackTab: 'plot',
    pickFeature: true, // its feature row picks it too (the editor's box edits the Plot picked)
    // a pen row picked: that pen is the one its settings edit (main/plot-pen-panel.js)
    pick: (item, sub) => { _edPlotSub = sub != null ? String(sub) : null; setActivePlot(item.ref.id); if (sub != null) setActivePen(item.ref.id, sub); },
    // the ACTIVE pen of the active Plot (main/plot-controller.js activePen: the last pen row picked): a pen row picked in the
    // sidebar shows its card's layer section (its pen settings, HOSTED plotPenSettings)
    activeSub: (item) => { const a = activePlot(), p = a && String(a.id) === String(item.ref.id) ? activePen(a.id) : null; return p ? String(p.id) : null; },
    subRows: (item) => (PLOT_PEN_ROWS === 'layers' ? (item.ref.pens || []).map((p) => ({ id: p.id, name: layerRowName(p), icon: '🖊', chip: 'pen', layer: p })).reverse() : []),
    // '+ Add feature' > Plot: the file picker, opened inside the tap; each imported file is a NEW Plot (Fred 2026-12-30), selected
    // in both lists once it arrives
    add() {
      openPlotImport((rec) => { const key = plotKey(rec); openLayerStackItem(key); if (editorUp()) selectEditorRow(key).catch(() => {}); });
      return null;
    },
  }),
});
/** '+ Add feature's tiles, in Fred's order (no Photo: deferred; Plot last, 2026-12-30). */
export const FEATURE_ADD_TYPES = Object.freeze(['brick', 'draw', 'lattice', 'height', 'stl', 'plot']);
/**
 * FEATURE-WIDE vs LAYER (Fred 2026-12-26, the layer-card redesign; mock_v2 left column): the sidebar card under the list is
 * TWO sections -- the FEATURE block, plain and neutral like a main sidebar section ("Feature · Bricks", a grey "applies to all
 * brick layers"), then, while one of its layer rows is selected, the LAYER section tinted in that layer's own colour
 * ("Layer · Wall"). A feature row selected shows the feature block alone. Per type:
 *   feature     the feature block's title word (the feature type's name)
 *   all         its grey subtitle: what a feature-wide setting reaches
 *   layerRows(item)   the FEATURE_CARD_ROWS ids that edit the SELECTED layer (EDITOR_LAYER_ROWS' innerOf / featRef routes):
 *               they show in the layer section only (with the HOSTED blocks declared section 'layer'); every other row is
 *               feature-wide. None declared: all feature-wide
 *   oneLayer(item)    the feature row stands for its ONE layer (a one-layer Vector -- every saved board's --, a lone Lattice
 *               layer): its feature row's card keeps that layer's rows and blocks too, as before (they reach all its layers)
 *   tint(item, sub)   the layer section's colour (a brick region's BRICK_KIND_LAYERS tint, a lattice kind's pattern colour);
 *               null = the feature type's own theme hue
 * DISPLAY ONLY: every row writes through its type's own path as before (a several-layer Vector's Relief stays its selected
 * inner layer's, Fred 2026-11-30).
 */
const DRAW_LAYER_ROWS = Object.freeze(['relief', 'soften', 'seat', 'follow', 'texture']);
const ALL_ROWS = () => FEATURE_CARD_ROWS.map((r) => r.id);
export const CARD_SCOPES = Object.freeze({
  // `sections` (the Bricks regroup, owner 2026-12-28): the card's settings are the declared SECTIONS (main/brick-tab-sections.js
  // BRICK_TAB_SECTIONS via FEATURE_PANEL_REGIONS.brick) and nothing else: the feature block the General sections (board-wide),
  // a region row's layer block under it that region's sections (its own values) -- kept apart (owner "I don't want that",
  // 2026-12-28: the 2026-12-26 split stays); no card row outside them (the feature's sit in its More, `cardRows`)
  brick: Object.freeze({ feature: 'Bricks', all: 'applies to all brick layers', sections: true,
    tint: (item, sub) => { const l = (item.ref || []).find((x) => String(x.id) === String(sub)); return l ? (BRICK_KIND_LAYERS[brickKindOf({ layer: l })] || {}).tint || null : null; } }),
  draw: Object.freeze({ feature: 'Vector', all: 'applies to all its layers', layerRows: () => DRAW_LAYER_ROWS, oneLayer: (item) => recordsOf(item).length === 1 }),
  // a generated Lattice (a tree group): every row edits its SELECTED kind layer (featRef / featIds) -- the layer section's
  lattice: Object.freeze({ feature: 'Lattice', all: 'applies to the whole lattice', layerRows: (item) => (item.group ? ALL_ROWS() : []), oneLayer: (item) => recordsOf(item).length === 1,
    tint: (item, sub) => { const k = latticeKindOf(item.ref, sub); return k ? ({ ...PATTERN_DEFAULTS.colors, ...(item.ref.pattern && item.ref.pattern.colors) })[k] || null : null; } }),
  height: Object.freeze({ feature: 'Pixel', all: 'applies to all its paint layers' }),
  stl: Object.freeze({ feature: 'Mesh', all: 'applies to the whole mesh' }),
  plot: Object.freeze({ feature: UI_LABELS.plotType, all: UI_LABELS.plotScope }),
});
/** The FEATURE_CARD_ROWS ids of `item` that edit its selected layer (CARD_SCOPES layerRows). */
const layerRowsOf = (item) => { const C = CARD_SCOPES[item.type]; return C && C.layerRows ? C.layerRows(item) : []; };
/** Its feature row's card shows its layer's rows / blocks too (CARD_SCOPES oneLayer). */
const featureIsOneLayer = (item) => { const C = CARD_SCOPES[item.type]; return !!(C && C.oneLayer && C.oneLayer(item)); };
/** The open card's SETTING ROWS (Fred 2026-11-27: "can some show at least a general strength override, 0-100%?"), declared
 *  once and rendered by ONE row component (cardRow) for every type that declares the row's id in FEATURE_TYPES (its get / set).
 *  A row shows only while its layer carves 3D (cardCarves: the type's Stamp box on; a type without one -- the Bricks --
 *  always). The slider commits on RELEASE (its 'change'; the number box on its own 'change'): one write, one undo step, one
 *  rebuild through the type's own commit path; a drag only moves the number. min / max are the slider's travel only. */
/** A hosted control a card row SUPERSEDES (the same field; see `supersedes` below), as the block to hide:
 *    rowBlock(id)   the control's row in the palette markup (its .relief-toggle / .cad-slider-row) + the label just before it
 *    selfBlock(id)  that element itself (an STL control's own field wrapper, main/stl-panel.js renderControl stl_<id>Field) */
const rowBlock = (id) => Object.freeze({ id, block: 'row' });
const selfBlock = (id) => Object.freeze({ id, block: 'self' });
/** The feature types whose LAYER settings are the Vector Stamp block (#stampLayerSettings: the editor's Draw tree Stamp branch,
 *  main/draw-tree.js; a Draw card's hosted block; a Lattice card's Stamp group). Not 'brick' (bricks UI review B3, 2026-12-26:
 *  on a brick layer the block wrote depth / profile the engine never reads -- a brick's height is the Bricks' own, _brickDepth,
 *  core/engine/rebuild.js -- and its header showed them). */
export const STAMP_SETTINGS_TYPES = Object.freeze(['draw', 'lattice']);
const EDITOR_STAMP = (blocks) => Object.fromEntries(STAMP_SETTINGS_TYPES.map((t) => [t, blocks])); // Draw + Lattice share #stampLayerSettings
/** The feature type (FEATURE_TYPES id) an editor layer belongs to -- stackItems' own rule. */
export const editorLayerType = (layers, l) => (isBrickLayerRecord(l) ? 'brick' : isLatticeLayer(layers, l.id) ? 'lattice' : 'draw');
/** The editor's selected layer takes the Stamp block's settings (its type is a STAMP_SETTINGS_TYPES one); no layer: yes. */
export function activeLayerHasStampSettings() {
  const ed = editor(), layers = edLayers();
  const l = ed ? layers.find((x) => x && String(x.id) === String(getActiveLayer(ed))) : null;
  return !l || STAMP_SETTINGS_TYPES.includes(editorLayerType(layers, l));
}
/** `tier` (EASY MODE, main/easy-mode.js; coordinator for Fred 2026-12-26): per feature type, the row's tier on that type's card
 *  ('full' = Full only; absent = shown in Easy too). The Bricks card shows Relief; its other rows are Full. The Vector and the
 *  Lattice cards the same (owner 2026-12-27, "Ok"): Relief shows (+ the hosted Height, main/easy-mode.js EASY_TIER), the rest
 *  is Full. A Mesh's Easy card keeps Relief only (Fred 2026-12-27, mesh-ux). A Pixel card: every row as before. */
const FULL_ON = (...types) => Object.freeze(Object.fromEntries(types.map((t) => [t, 'full'])));
const STAMP_CARD_FULL = FULL_ON('brick', 'draw', 'lattice', 'stl');
/** `byType` (Fred 2026-12-26, the Bricks vocabulary: core/frame-labels.js UI_LABELS): per feature type, the row's own words
 *  -- { label, unit } (unit null: the label already says it, "Overall %"); absent = `label` + `unit`. Labels only. */
const BRICK_WORDS = (label, unit) => Object.freeze({ brick: Object.freeze({ label, ...(unit === null ? { unit: null } : {}) }) });
/** SITS ON THE BOARD / Z OFFSET lines (seating review, coordinator for Fred 2026-12-27): where a type's seat lives -- the
 *  record holding its two sliders, its build pass id (core/stamp/pass-fields.js getSeatReport) and whether it is Raised. */
const SEAT_OF = Object.freeze({
  draw: (item) => { const l = innerOf(item); return { rec: l, passId: String(l.id), raised: num(l.depth) >= 0 }; },
  lattice: (item) => { const l = innerOf(item); return { rec: l, passId: String(l.id), raised: num(l.depth) >= 0 }; },
  height: (item) => ({ rec: item.ref, passId: `height:${item.ref.id}`, raised: item.ref.raise !== false }),
});
const seatOfItem = (item) => (SEAT_OF[item.type] ? SEAT_OF[item.type](item) : null);
/** `note` (a row's line under its control, repainted with the row: syncRows / the seat report): (item) -> { text, warn?,
 *  action? } | null. An action is ONE button the user taps ({ id, label, run(item) }): nothing is ever written on its own. */
const SEAT_NOTE = (item) => {
  const s = seatOfItem(item);
  const c = s ? SEAT_CHIPS.find((x) => x.id === seatChipOf(s.rec)) : null;
  return s ? { text: c ? c.hint : 'In between: the Organic ↔ Flat and Texture sliders (Full) hold a mix.' } : null;
};
/** Z offset per seat. At 100 % Flat (owner 2026-12-27: Z offset 0 = the AVERAGE ground under the layer), a Raised layer whose
 *  top the last build found below the highest ground under it says by how much, with a one-tap "Raise to clear" that adds
 *  exactly that to the Z offset (detection only: no clamp, nothing written until tapped). */
const ZOFFSET_NOTE = (item) => {
  const s = seatOfItem(item);
  if (!s) return null;
  if (surfaceFollowView(s.rec).flatPct < 100) return { text: 'Lifts the whole layer evenly off the ground (0 = sitting on it).' };
  const base = 'Moves the flat top: the average ground under it + Height + Z offset.';
  const short = s.raised ? seatShortfall(getSeatReport()[s.passId]) : 0;
  if (!short) return { text: base };
  const up = Math.ceil(short * 1000) / 1000;
  return { text: `${base} Top is ${inches(up)} in below the highest ground under it.`, warn: true,
    action: { id: 'clear', label: `Raise to clear (+${inches(up)})`,
      run: (it) => { const spec = FEATURE_TYPES[it.type].rows.zOffset; return spec.set(it, round3(num(spec.get(it)) + up)); } } };
};
/** The seat rows' tier on the Vector / Lattice / Pixel cards: the chips are Easy, the sliders behind them Full. */
const SEAT_SLIDERS_FULL = Object.freeze({ draw: 'full', lattice: 'full', height: 'full' });

/**
 * `supersedes` (advisor 2026-11-27, Fred rejects duplicated controls): per type, the controls of that type's HOSTED block
 * (HOSTED below: #stampLayerSettings, #brickPanelBody, the STL panel's #stlActive) that edit the SAME field as this row.
 * While an open card shows this row they are hidden (syncSuperseded); anywhere else -- parked, or #stampLayerSettings in the
 * 2D editor's Draw tab (no card rows there) -- they show as before.
 */
export const FEATURE_CARD_ROWS = Object.freeze([
  Object.freeze({ id: 'relief', label: 'Relief', icon: 'relief', kind: 'choice', options: Object.freeze([['raised', 'Raised'], ['carved', 'Carved']]),
    help: 'Raised: the layer stands up from the surface under it. Carved: it is cut down into that surface.',
    supersedes: Object.freeze({ ...EDITOR_STAMP([rowBlock('stampReliefToggle')]), stl: [selfBlock('stl_raiseField')] }) }),
  // seating review 2026-12-27: a Vector's Strength duplicated its Height, so it leaves the card (its spec's `hidden`,
  // EDITOR_LAYER_ROWS) unless the Vector has several layers -- then it is their "Overall %", Full
  Object.freeze({ id: 'strength', label: 'Strength', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', tier: STAMP_CARD_FULL,
    byType: Object.freeze({ ...BRICK_WORDS(UI_LABELS.brickOverall, null), draw: Object.freeze({ label: UI_LABELS.brickOverall, unit: null }) }),
    help: 'Multiplies the layer\'s own height: 100 % = as set, 0 % = no relief. The Z offset is not scaled.' }),
  // ORGANIC <-> FLAT + TEXTURE (Fred 2026-12-27: "a per layer setting that makes a vector or pixel layer from organic follow to
  // flat a slider, and make flat actually flat, and add a follow texture toggle, by default it follows the shape only";
  // "organic should be texture and shape or shape only"; "ok texture slider is cool too"; core/stamp/pass-fields.js
  // surfaceFollowOf): Vector, Lattice and Pixel. Both Easy: together they ARE the layer's look (a new layer is on Texture 0 %,
  // so an Easy board needs the slider to get the texture back). They replace the Vector's Surface (Organic | Flat) toggle and
  // the Ground under it slider. `requires` (the controls' rule form, main/brick-control-requires.js): greyed, with `why`, while
  // the named row's control does not satisfy it -- the Texture slider at 100 % Flat (a plane has no texture to follow).
  // Seating review (coordinator for Fred 2026-12-27): the Easy card shows the three SITS ON THE BOARD chips -- they only set
  // the two sliders (core/stamp/pass-fields.js SEAT_CHIPS) -- and the sliders move to Full.
  Object.freeze({ id: 'seat', label: UI_LABELS.surfaceSeat, kind: 'choice', options: Object.freeze(SEAT_CHIPS.map((c) => Object.freeze([c.id, c.label]))),
    // Easy on the Vector / Pixel (seating review: a new layer is on Texture 0 %, the chips are how an Easy board gets it back);
    // Full on the Lattice, whose Easy card is Relief + Height (owner 2026-12-27 "Ok", easy-layer-trim)
    tier: FULL_ON('lattice'),
    note: SEAT_NOTE,
    help: 'Flat emboss: one level plane, a clean flat top. Smooth: follows the hills, not the grain. Textured: the hills and the grain.' }),
  Object.freeze({ id: 'follow', label: UI_LABELS.surfaceFollow, kind: 'slider', min: 0, max: 100, step: 1, unit: '%', tier: SEAT_SLIDERS_FULL,
    help: '0 % (Organic) = the layer follows the surface under it; 100 % = it sits on one flat, level plane at the average height of that surface (no hills, no grain), its height and Z offset on top -- a clean flat emboss; between = a blend.',
    supersedes: Object.freeze({ ...EDITOR_STAMP([rowBlock('stampSurfaceFlat')]) }) }),
  Object.freeze({ id: 'texture', label: UI_LABELS.surfaceTexture, kind: 'slider', min: 0, max: 100, step: 1, unit: '%', tier: SEAT_SLIDERS_FULL,
    requires: Object.freeze({ row: 'follow', ...TEXTURE_NEEDS_FOLLOW }), why: TEXTURE_INERT_WHY,
    help: '0 % = the layer follows only the terrain\'s shape (its hills, without the filter\'s grain or the Anatomy / Plant texture); 100 % = the shape and the full texture (Organic as before); between = part of the texture.',
    supersedes: Object.freeze({ ...EDITOR_STAMP([rowBlock('stampSurfaceTexture')]) }) }),
  Object.freeze({ id: 'zOffset', label: 'Z offset', icon: 'lift', kind: 'slider', min: -1, max: 1, step: 0.005, unit: 'in', tier: STAMP_CARD_FULL, byType: BRICK_WORDS(UI_LABELS.brickLift),
    help: 'Shifts the layer up from where it would sit, over its own area (down when Carved); not scaled by Strength.',
    note: ZOFFSET_NOTE, // per seat (Organic: lifts it evenly; Flat: moves the flat top) + the Flat readout
    supersedes: Object.freeze({ stl: [selfBlock('stl_posZField')] }) }),
  Object.freeze({ id: 'soften', label: 'Soften edges', kind: 'slider', min: 0, max: 2, step: 0.01, unit: 'in', tier: FULL_ON('brick', 'draw', 'lattice', 'height', 'stl'), byType: BRICK_WORDS(UI_LABELS.brickSoftenOutline), // Full on every card (a Mesh's Easy card keeps Relief only, 2026-12-27; the Bricks' Soften outline: a saved board's only, BRICK_ROWS.soften)
    help: 'Rolls the layer\'s edges off over about this many inches across its outline (0 = sharp edges).',
    supersedes: Object.freeze({ ...EDITOR_STAMP([rowBlock('stampEdgeFilletRadius')]), stl: [selfBlock('stl_softnessField')] }) }),
  // COVER (Fred 2026-12-27, "I want layers to follow terrain but not the other layer and features!"; "Yes, Cover for all new
  // layers"): Cover = on the terrain where it is painted, the features below it stop showing; Add = on top of them (every
  // saved layer); Max (Pixel / Mesh only, their own Blend) = only what stands above shows. Full tier: a new layer is already
  // on Cover, so the row is fine tuning. `optionsByType`: the types without Max.
  Object.freeze({ id: 'over', label: UI_LABELS.overFeaturesBelow, icon: 'over-features', kind: 'choice',
    options: Object.freeze([['cover', 'Cover'], ['add', 'Add'], ['max', 'Max']]),
    optionsByType: Object.freeze(Object.fromEntries(['draw', 'lattice', 'brick'].map((t) => [t, Object.freeze([['cover', 'Cover'], ['add', 'Add']])]))),
    tier: Object.freeze({ draw: 'full', lattice: 'full', brick: 'full', height: 'full', stl: 'full' }),
    // greyed at 100 % Flat, the Texture row's rule (seating review 2026-12-27): the plane replaces what is under it either way
    requires: Object.freeze({ row: 'follow', ...TEXTURE_NEEDS_FOLLOW }), why: OVER_INERT_WHY,
    help: 'Cover: it sits on the terrain where it is painted, and the features below it do not show there. Add: it rides on top of them. Max: only what stands above them shows.',
    supersedes: Object.freeze({ stl: [selfBlock('stl_blendField')] }) }),
  // the Bricks and the Mesh (a Vector / Lattice / Pixel: Organic <-> Flat above, Fred 2026-12-27)
  Object.freeze({ id: 'ground', label: 'Ground under it', kind: 'slider', min: 0, max: 100, step: 1, unit: '%', tier: STAMP_CARD_FULL, byType: BRICK_WORDS(UI_LABELS.brickSmoothGround),
    help: 'First blends the terrain under the layer toward a smoothed copy: 0 % = the terrain as it is.' }),
  // a Plot's (2026-12-30): its preview -- the card holds it, the rows carry no eye of their own
  Object.freeze({ id: 'plotShow', label: UI_LABELS.plotPreview, kind: 'choice', options: Object.freeze([['on', 'On'], ['off', 'Off']]), help: UI_LABELS.plotPreviewHelp }),
]);
/** A card row's label on a type's card: its `byType` words, else its own -- a slider's with its unit, "Height (in)". */
export function cardRowLabel(row, type) {
  const w = (row.byType && row.byType[type]) || {};
  const label = w.label || row.label, unit = 'unit' in w ? w.unit : row.unit;
  return row.kind === 'choice' || !unit ? label : `${label} (${unit})`;
}
/** The attribute a superseded block carries while hidden (styles/layout-app.css: display none). */
export const SUPERSEDED_ATTR = 'data-card-superseded';
/** A declared block's elements: its row + the label before it, or the element itself (none when not in the page). */
function supersededEls(spec) {
  const e = byId(spec.id);
  if (!e) return [];
  if (spec.block === 'self') return [e];
  const r = e.closest('.relief-toggle, .cad-slider-row') || e;
  const lab = r.previousElementSibling;
  return lab && lab.matches('label.cad-label') ? [lab, r] : [r];
}
/** THE one place the superseded controls are hidden / shown: each declared block is hidden exactly while it sits inside the
 *  sidebar's card (under its list) of its type showing the row superseding it, shown everywhere else (parked, or in the 2D
 *  editor). */
export function syncSuperseded() {
  const by = new Map(); // element -> the row hiding it (null: none). One block may be declared for several types (Draw + Lattice)
  for (const r of FEATURE_CARD_ROWS) {
    for (const [type, specs] of Object.entries(r.supersedes || {})) {
      for (const spec of specs) {
        for (const e of supersededEls(spec)) {
          const card = e.closest('#layerStackCard [data-stack-type]');
          const hide = !!card && card.dataset.stackType === type && !!card.querySelector(`[data-card-row-wrap="${r.id}"]`);
          if (hide) by.set(e, r.id); else if (!by.has(e)) by.set(e, null);
        }
      }
    }
  }
  for (const [e, rowId] of by) {
    if (rowId) { e.setAttribute(SUPERSEDED_ATTR, rowId); e.hidden = true; }
    else if (e.hasAttribute(SUPERSEDED_ATTR)) { e.removeAttribute(SUPERSEDED_ATTR); e.hidden = false; }
  }
}
/** The layer stamps into the 3D right now (its card's rows show): the type's Stamp box, else always. */
export const cardCarves = (item) => { const T = FEATURE_TYPES[item.type]; return !T.enabled || !!T.enabled.get(item); };
/** Fred (2026-11-23, "are layers expandable into their full previous panel fields?"): the blocks of the old panels an OPEN
 *  card shows, after its summary and its editor door -- MOVED in, parked back (never copied, every id stays unique).
 *    content  the block's id;  park  where it lives while no card shows it;  hide  hide it while parked
 *    hosts    the card types (FEATURE_TYPES ids) / stack keys that show it;  none = its own panel moves it in (the STL settings:
 *             main/stl-panel.js syncStlPanel hosts #stlActive in the open STL card; the stack only parks it on a re-render)
 *    editorHome  its park IS its place in the 2D editor (the Draw tab's Stamp branch): while the editor is open it stays there
 *    section  which part of a feature's card holds it (CARD_SCOPES): 'feature' = the feature block (any row of the feature),
 *             'layer' = the layer section (only while one of its layer rows is selected), 'shared' = a plain, neutral block
 *             ABOVE the feature block (what reaches every feature of the type: the Mesh's board-wide settings)
 *    after    the card row (FEATURE_CARD_ROWS id) it follows in its section (none: after the section's rows and groups)
 *  A Height patch card hosts none: a patch has no sidebar fields (they are all in the editor's Height tab). */
export const HOSTED = Object.freeze([
  Object.freeze({ content: 'stlActive', park: 'stlLayerBody', hide: true }),
  Object.freeze({ content: 'thickenSettings', park: 'thickenSettingsPark', hosts: Object.freeze([THICKEN_LINE_KEY]) }),
  // the selected layer's stamp settings (Relief + Height, Tool profile, V-bit angle, Fusion geometry, Transform, Blur,
  // Smoothing, Smooth the terrain, Edge fillet, Fillet sharpness, metrics: DRAW-STAMP U's moved controls): an open Draw /
  // Lattice card IS the selected layer (opening it makes it active), so they edit that layer
  // (a Lattice's: its card's "Stamp" group, FEATURE_PANEL_REGIONS -- moved and put back by that one mirror)
  // (the layer-card redesign 2026-12-26: a Vector's stamp settings are its selected inner LAYER's -- the layer section)
  Object.freeze({ content: 'stampLayerSettings', park: 'drawStampBody', hosts: Object.freeze(['draw']), editorHome: true, section: 'layer' }),
  Object.freeze({ content: 'stampBlueprint', park: 'layerStackPark', hosts: Object.freeze(['draw']), section: 'layer' }), // fills the whole layer
  // the old Brick panel's body (its 3D settings: Height, Top, Surface, Wear): feature-wide -- the Bricks' feature block on every
  // brick row (the layer-card redesign 2026-12-26: the review's look block, right under Relief)
  // (the regroup, 2026-12-28: its rows moved into the five sections; it keeps the no-bricks note, heading the card)
  Object.freeze({ content: 'brickPanelBody', park: 'layerStackPark', hosts: Object.freeze(['brick']), section: 'feature' }),
  // the retired Mesh settings section's board-wide block (Fred 2026-12-28, "Mesh setting, don't need that, no?"): Add Mesh,
  // Browse 3D libraries, Fit new Meshes, the status / error lines, the total -- 'shared': FIRST in a Mesh's card, plain and
  // neutral, above the tinted Mesh block (its own settings). No Mesh on the board: it stays parked
  Object.freeze({ content: 'stlGlobal', park: 'stlLayerBody', hosts: Object.freeze(['stl']), section: 'shared' }),
  // a Plot's PEN settings (Fred 2026-12-30, "B: full settings"; main/plot-pen-panel.js): colour, width, Show pen width, Shapes
  // from, Outline, Fill -- the picked pen row's (its LAYER section); home: the editor's Plot tab
  Object.freeze({ content: 'plotPenSettings', park: 'editorPlotBody', hosts: Object.freeze(['plot']), editorHome: true, section: 'layer' }),
]);

/** The editor modal is up (core/history.js isEditorOpen): an editorHome block stays in the editor then. */
const editorUp = () => { try { return !!isEditorOpen(); } catch (_) { return false; } };

/** The stack READS LIKE THE PIECE (Fred 2026-11-25), in the sidebar and the editor alike: the top row is stamped LAST and
 *  drawn on top in 2D; the bottom is closest to the body. Above the Thicken line: top-only detail ('afterBack'); below it:
 *  part of the body ('withSurface'). The FIXED rows (STACK_FIXED_ROWS: the Wood frame) sit at the TOP of both stacks (Fred
 *  2026-11-27: its bars cut last and sit over everything; this reverses the 11-25 'fixedRows: bottom'), apart from the
 *  draggable rows by a small gap (STACK_FIXED_GAP_CLASS), with no drag handle, no lock icon and no 'locked' word. DISPLAY
 *  ONLY: the stored stamp order (P.layerOrder, the editor roster), the stamp order and every placement are what they were --
 *  the rows are drawn in reverse, and a drop is read back in stamp order (stackSequence, which never reads a fixed row). */
export const STACK_DISPLAY = Object.freeze({ topRow: 'stampedLast', aboveLine: 'afterBack', belowLine: 'withSurface', fixedRows: 'top' });
/** The class of the last fixed row: the small gap between the fixed rows and the draggable ones (layout-app.css). */
export const STACK_FIXED_GAP_CLASS = 'stack-fixed-gap';
/** One side's items in display order (top row first): that side's stamp order, reversed. */
const displayOrder = (items, side) => items.filter((i) => itemPlacement(i) === side).reverse();
/** The rows of a list in DISPLAY order (STACK_ZONES with STACK_LINES between them): the one assembly both views use. */
function appendZones(listEl, V, items, sel) {
  STACK_ZONES.forEach((zone, z) => {
    if (z > 0) listEl.appendChild(lineRow(V, STACK_LINES[z - 1], sel));
    for (const i of displayOrder(items, zone)) listEl.appendChild(stackCard(V, i, { after: zone === 'afterBack', back: zone === 'onBack', sel }));
  });
}
/** Every row of the stack in display order (the zones' rows, the lines left out). */
const displayRows = (items) => STACK_ZONES.flatMap((z) => displayOrder(items, z));

// ── the items ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Pure-ish: every layer of the board as { key, type, ref } in STACK ORDER (core/stamp/order.js effectiveOrder): editor
 *  layers (Draw / Lattice; every brick layer is the ONE Brick item, ref = its layers), STL records, height patches -- then the
 *  Plots, last (drawn on the finished top; out of the stamp order). */
export function stackItems() {
  const layers = edLayers();
  const hasBricks = (l) => !!(l && l._brickMask); // the stamp-mask manager's brick pass of that layer
  const byKey = new Map();
  for (const l of layers) {
    if (!l || isBrickLayerRecord(l)) continue;
    const key = editorLayerKey(l), had = byKey.get(key);
    // a Vector's INNER layers (core/stamp/order.js featureIdOf): ONE item, `layers` = its records bottom first; `ref` = the
    // record the feature is keyed by (a saved layer: itself -- the item is exactly what it was), else its bottom one
    if (had) { had.layers.push(l); if (String(l.id) === featureIdOf(l)) had.ref = l; continue; }
    byKey.set(key, { key, type: editorLayerType(layers, l), ref: l, layers: [l] });
  }
  const bricks = layers.filter((l) => l && (isBrickLayerRecord(l) || hasBricks(l)));
  if (bricks.length) byKey.set(STACK_BRICKS_KEY, { key: STACK_BRICKS_KEY, type: 'brick', ref: bricks });
  for (const r of Array.isArray(P.stlLayers) ? P.stlLayers : []) if (r) byKey.set(`stl:${r.id}`, { key: `stl:${r.id}`, type: 'stl', ref: r });
  for (const r of Array.isArray(P.heightLayers) ? P.heightLayers : []) if (r) byKey.set(`height:${r.id}`, { key: `height:${r.id}`, type: 'height', ref: r });
  const keys = effectiveOrder(defaultStackKeys(layers, P.stlLayers, P.heightLayers, hasBricks), P.layerOrder);
  // the Plots (P.plotLayers) after every stamped item, in their own order: never in the stamp order (they carve nothing)
  const plotItems = plotRecords(P).map((r) => ({ key: plotKey(r), type: 'plot', ref: r }));
  return [...keys.filter((k) => byKey.has(k)).map((k) => byKey.get(k)), ...plotItems];
}
export const itemPlacement = (item) => FEATURE_TYPES[item.type].placement(item);

/** Pure: the keys of each side of the line, in order, for a key sequence and a placement rule. */
const sides = (keys, side) => STACK_ZONES.map((z) => keys.filter((k) => side(k) === z));
const sameSides = (a, b) => a.every((zone, i) => zone.length === b[i].length && zone.every((k, j) => k === b[i][j]));

/**
 * A drop: `seq` = the stack as the user left it (layer keys + THICKEN_LINE_KEY). Every layer above the line is written
 * 'withSurface', below 'afterBack' -- only those that changed side, through their type's own field. P.layerOrder is written
 * only when the stamp order within a side differs from the stack's current one (a pure crossing writes no order).
 * Returns { order: written?, moved: [keys whose side changed] }. One undo step.
 */
export async function applyStackDrop(seq) {
  const items = stackItems();
  const byKey = new Map(items.map((i) => [i.key, i]));
  const keys = seq.filter((k) => !isLineKey(k) && byKey.has(k));
  if (keys.length !== items.length) return { order: false, moved: [] }; // a stale drop (the board changed under it)
  const want = dropZones(seq, byKey);
  const no = refusedDrop(want, byKey); // STACK_DROP_RULES: undone, its reason said, nothing written
  if (no) { showToast(no.rule.reason, 'warn'); refreshLayerStack(); return { order: false, moved: [], refused: no.rule.id }; }
  const side = (k) => want.get(k);
  let order = false;
  // the Plots are out of the stamp order: never written into P.layerOrder; their own order (P.plotLayers) follows the drop
  const stamped = (list) => list.filter((k) => !isPlotKey(k));
  const plotIds = keys.filter(isPlotKey).map((k) => byKey.get(k).ref.id);
  const plotsMoved = reorderPlots(plotIds);
  if (!sameSides(sides(stamped(keys), side), sides(stamped(items.map((i) => i.key)), side))) { P.layerOrder = stamped(keys); order = true; }
  const moved = keys.filter((k) => itemPlacement(byKey.get(k)) !== want.get(k));
  for (const k of moved) { const it = byKey.get(k); await FEATURE_TYPES[it.type].setPlacement(it, want.get(k)); }
  // ONE order everywhere (Fred 2026-11-25, as the old Layers list did): a new stack order is also the 2D drawing order --
  // a row higher in the stack draws ON TOP. The roster follows (editor layers bottom first), the drawing's nodes with it;
  // ONE editor step holds both (the 'layerOrder' undo part below rides in it), so Undo puts both back.
  if (order) applyDrawOrder(stamped(keys));
  if (order || moved.length) {
    scheduleSessionSave();
    scheduleUndoSnapshot('layerStack', 'Features');
    if (order) _hooks.onChange(); // a crossing commits through its own type (and rebuilds); a new order rebuilds here
  }
  refreshLayerStack();
  return { order, moved, ...(plotsMoved ? { plots: true } : {}) };
}

/** Pure: each key's zone from a drop's sequence (stamp order: the display reversed). Read in DISPLAY order, every row takes
 *  the zone BELOW the last line above it ('afterBack' above every line); a sequence without any line (an old caller) reads
 *  every row as the body, as before. null = the lines are not in their declared order. */
export function dropZones(seq, byKey) {
  const shown = [...seq].reverse();
  const at = STACK_LINES.map((l) => shown.indexOf(l.key)).filter((i) => i >= 0);
  if (at.some((v, i) => i > 0 && v < at[i - 1])) return null;
  const want = new Map();
  let zone = at.length ? STACK_ZONES[0] : 'withSurface';
  for (const k of shown) { const L = lineOf(k); if (L) { zone = L.below; continue; } if (byKey.has(k)) want.set(k, zone); }
  return want;
}

/** Pure: the editor roster (bottom of the drawing first) for the stamp order `keys` (stamped first first): the same order --
 *  the last stamped draws on top, the top row of the stack (STACK_DISPLAY reversed) -- each key's own
 *  layers (the Bricks item = every brick layer, in its roster order) in their place; a layer the stack does not list keeps
 *  its place at the bottom. null = the roster is already in that order. */
export function drawOrderForStack(keys, layers) {
  const list = Array.isArray(layers) ? layers.filter(Boolean) : [];
  const groups = new Map();
  for (const l of list) { const k = editorLayerKey(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
  const top = [];
  for (const k of keys) { const g = groups.get(k); if (g) { top.push(...g); groups.delete(k); } }
  const next = [...list.filter((l) => !top.includes(l)), ...top];
  return next.length === list.length && next.every((l, i) => l === list[i]) ? null : next;
}
/** A stack drop's new order, applied to the drawing: the roster reordered, the nodes re-stacked, ONE editor step. */
function applyDrawOrder(keys) {
  const ed = editor();
  const next = ed && drawOrderForStack(keys, ed._layers);
  if (!next) { if (ed) commitEdit(ed); return false; } // the stamp order alone changed: still one step (the undo part holds it)
  ed._layers.splice(0, ed._layers.length, ...next);
  syncLayerZOrder(ed);
  applyLayerState(ed);
  renderLayersPanel(ed);
  commitEdit(ed);
  return true;
}
/** The stack's order (P.layerOrder) rides in the editor's undo entries (editor/undo-parts.js): an Undo of a stack drop puts
 *  the stamp order back with the drawing order (the roster + nodes are the entry's own). */
registerUndoPart('layerOrder', {
  take: () => (Array.isArray(P.layerOrder) ? [...P.layerOrder] : P.layerOrder ?? null),
  restore: (v) => {
    const now = Array.isArray(P.layerOrder) ? P.layerOrder.join('|') : null, was = Array.isArray(v) ? v.join('|') : null;
    if (now === was) return;
    P.layerOrder = Array.isArray(v) ? [...v] : v;
    _lastSig = null;
    _hooks.onChange();
    refreshLayerStack();
  },
});

/** A new layer lands at the top of the BODY side -- on screen just BELOW the Thicken line (STACK_DISPLAY; its stored
 *  placement is today's 'withSurface'): when it is not already the last stamped of that side, the stack's order is
 *  written with it there (the user placed it by adding it). Already there: nothing is written. */
export function landAboveLine(key) {
  const items = stackItems();
  const it = items.find((i) => i.key === key);
  if (!it || itemPlacement(it) !== 'withSurface') return false;
  const above = items.filter((i) => itemPlacement(i) === 'withSurface').map((i) => i.key);
  if (above[above.length - 1] === key) return false;
  const rest = items.map((i) => i.key).filter((k) => k !== key);
  const lastAbove = above.filter((k) => k !== key).pop();
  rest.splice(lastAbove ? rest.indexOf(lastAbove) + 1 : 0, 0, key);
  P.layerOrder = rest;
  scheduleSessionSave();
  scheduleUndoSnapshot('layerStack', 'Features');
  _hooks.onChange();
  return true;
}

// ── state + rendering ──────────────────────────────────────────────────────────────────────────────────────────────
let _hooks = { onChange: () => {} };
let _drag = null;      // the card being dragged: renders wait for its drop
let _dirty = false;
let _rendering = false;
let _pendingAdd = null; // a Mesh picked from '+ Add feature' (it arrives after a download)
let _plotSub = null;    // the stack's main/plot-controller.js onPlotChange subscription (once)
let _lastSig = null;    // what the sidebar's rows on screen show (refreshLayerStack: unchanged = their eyes only, no rebuild)

const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};

/** A feature row's chevron, in both lists (owner 2026-12-24, "left but big", "compact but big"): the Lucide chevron the title
 *  line uses (core/icons.js UI_ICONS row-open / row-folded) -- down open, right folded; editor.css sizes it (big, bold, a
 *  narrow column). The text glyph only if the icon table had no drawing. */
function caretGlyph(btn, open) {
  const svg = uiIconSvg(open ? 'row-open' : 'row-folded');
  if (svg) btn.innerHTML = svg; else btn.textContent = open ? '▾' : '▸';
  return btn;
}

/** A layer row's chip as data -- its kind's Compact rule (LAYER_CHIPS): `svg` the library / UI icon's markup ('' = nothing, an
 *  empty chip column), `style` the rule's inline style. ONE source: the sidebar / editor chip (subChip) and the ESP board's
 *  row picture (chipPicture) both read it. */
function chipOf(s) {
  const rule = s.chip && LAYER_CHIPS[s.chip] ? LAYER_CHIPS[s.chip].compact : null;
  // a library icon (`lib`), or an app UI icon (`ui`: core/icons.js) in the same 1em chip box
  const svg = !rule ? '' : rule.ui ? (uiIconSvg(rule.ui(s)) || '').replace('class="lucide ', 'width="1em" height="1em" class="layer-chip-icon lucide ').replace(' width="24" height="24"', '')
    : libIcons().svg(rule.lib(s), { size: '1em', className: 'layer-chip-icon' });
  return { svg, style: svg && rule.style ? rule.style(s) : '' };
}
/** The colour an inline chip style paints with: its last `color:`, a `var(--x, fallback)` resolved from the style's own custom
 *  properties (the Lattice kinds' --kind-*), else the fallback; '' = the chip takes the row's own text colour. */
export function chipColorOf(style) {
  const decl = {};
  for (const part of String(style || '').split(';')) { const i = part.indexOf(':'); if (i > 0) decl[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  const c = decl.color || '';
  const m = c.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/);
  return m ? (decl[m[1]] || (m[2] || '').trim()) : c;
}
/** A layer row's chip. */
function subChip(s) {
  const { svg, style } = chipOf(s);
  const chip = el('span', { class: `ed-stack-sub-icon ${svg ? 'ed-stack-chip-pic' : 'ed-stack-chip-empty'}`, 'aria-hidden': 'true', 'data-chip-kind': s.chip || '', style });
  if (svg) chip.innerHTML = svg;
  return chip;
}
/** The picture a row wears, as data, for a list drawn elsewhere (the ESP board's Layers list): { svg, color? } -- the SAME
 *  chip the sidebar / editor row shows (an inner layer's chipOf, a feature's featureIconSvg); {} when the row has none. */
export function chipPicture(key, sub = null) {
  const item = treeItem(key), line = sub == null ? STACK_LINES.find((l) => l.key === key) : null; // a LINE row (Thicken / Back) has no item
  if (!item && !line && !(sub == null && isFixedKey(key))) return {};
  let svg = '', style = '';
  if (line) svg = uiIconSvg(line.icon) || ''; // lineIcon's own source
  else if (sub == null) svg = featureIconSvg(item ? featureOf(item) : key); // a fixed row (the Wood frame) is keyed by its icon's own type
  else {
    const T = FEATURE_TYPES[item.type], s = T && T.subRows ? T.subRows(item).find((r) => String(r.id) === String(sub)) : null;
    if (s) ({ svg, style } = chipOf(s));
  }
  const color = chipColorOf(style);
  // the library draws a fresh clip-path id (-c7, -c9 ...) per call: fixed here, so an unchanged row reads equal (the board's list
  // is resent only when its rows changed); each picture is its own image on the board, so the ids never meet
  return svg ? { svg: svg.replace(/(id="|url\(#)([\w-]+)-c\d+\b/g, '$1$2-c0'), ...(color ? { color } : {}) } : {};
}
/** A row's feature type: its FEATURE_TYPES key, or a fixed row's key (the Wood frame: 'frame'). */
const featureOf = (item) => item.type || (item.fixed && item.fixed.key) || null;
/** A feature row's type chip, in both lists (and the fixed Wood frame row): its feature's icon (main/feature-icons.js
 *  FEATURE_ICONS, owner 2026-12-23/24), else the type's own glyph. */
function featureIcon(V, item, T) {
  const svg = featureIconSvg(featureOf(item));
  const e = el('span', { class: 'layer-card-icon', 'aria-hidden': 'true', text: svg ? null : T.icon });
  if (svg) e.innerHTML = svg;
  return e;
}

/** The region mirror's moved blocks (FEATURE_PANEL_REGIONS): block -> where it was (its parent, its next sibling). */
const _mirrored = new Map();
/** Puts every mirrored block back where it came from (the editor's panel), before any card rebuild. */
function parkMirrored() {
  for (const b of _groupRowBoxes.splice(0)) b.remove(); // a section's card rows belong to the card, never to the editor's panel
  for (const [node, at] of [..._mirrored].reverse()) {
    if (at.parent && at.parent.isConnected !== false) at.parent.insertBefore(node, at.next && at.next.parentNode === at.parent ? at.next : null);
    _mirrored.delete(node);
  }
}
/** The card rows a group drew into its mirrored section (mirrorRegion `cardRows`): removed when the section parks back. */
const _groupRowBoxes = [];
const mirrorMove = (node, into) => { if (!_mirrored.has(node)) _mirrored.set(node, { parent: node.parentNode, next: node.nextSibling }); into.appendChild(node); };
/** The card groups' folds (UI state, the session): the groups toggled from their declared start (a group's `folded`: starts
 *  folded; none = open). */
const _groupFolded = new Set();
const groupIsFolded = (type, g, G) => _groupFolded.has(`${type}:${g}`) !== !!G.folded;
/** The main app's mirror of a region (FEATURE_PANEL_REGIONS, Fred 2026-12-25: the same panels as the editor, folded in the
 *  one card, NO panel colours -- plain neutral groups): each group a fold header + the editor's own block, then the actions. */
/** The editor blocks (group contents) region `region` of type `type` shows (FEATURE_PANEL_REGIONS). */
const regionContents = (type, region) => { const R = FEATURE_PANEL_REGIONS[type]; return R && region && R.regions[region] ? R.regions[region].map((g) => R.groups[g].content) : []; };
/** `region`'s groups mirrored into `body` (the layer-card redesign: the feature block takes the feature row's region, the layer
 *  section its layer row's); `skip` = group contents shown elsewhere in the card (one block, one place: the layer's own wins);
 *  `actions` = the region's actions follow (the feature block's: Regenerate acts on the whole feature). */
function mirrorRegion(body, spec, region = featureRegionOf(spec.item, spec.sub), { skip = [], actions = true } = {}) {
  const R = FEATURE_PANEL_REGIONS[spec.type];
  if (!R || !region || editorUp()) return;
  for (const id of (R.leads && R.leads[region]) || []) { const a = byId(id); if (a) mirrorMove(a, body); } // the region's lead line
  for (const g of R.regions[region]) {
    const G = R.groups[g], c = byId(G.content);
    if (!c || skip.includes(G.content)) continue;
    const folded = groupIsFolded(spec.type, g, G);
    // a group takes its declared Easy-mode tier (FEATURE_PANEL_REGIONS group `tier`), else its content's (a brick section with
    // nothing easy): 'full' = head + body fold away whole in Easy
    const tier = G.tier || builderTier(c);
    const grp = el('div', { class: `layer-card-group${folded ? ' is-folded' : ''}`, 'data-card-group': g, ...(tier ? { [TIER_ATTR]: tier } : {}) });
    const head = el('button', { type: 'button', class: 'layer-card-group-head', 'aria-expanded': String(!folded), 'data-card-group-toggle': `${spec.type}:${g}` },
      [el('span', { class: 'layer-card-group-caret', 'aria-hidden': 'true' }), el('span', { class: 'layer-card-group-title', text: G.title(region) })]);
    const caretSvg = uiIconSvg(folded ? 'row-folded' : 'row-open');
    if (caretSvg) head.firstChild.innerHTML = caretSvg;
    const gbody = el('div', { class: 'layer-card-group-body' });
    grp.append(head, gbody);
    body.appendChild(grp);
    mirrorMove(c, gbody);
    c.hidden = false;
    // the group's declared card rows (a brick section's `cardRows`: the More fold's Overall % / Soften outline / Lift / Smooth
    // ground), after the section's own rows -- the ONE row component, while the feature carves and the row is not hidden
    const T = FEATURE_TYPES[spec.type];
    if (G.cardRows && spec.item && cardCarves(spec.item)) {
      const rows = FEATURE_CARD_ROWS.filter((r) => G.cardRows.includes(r.id) && T.rows && T.rows[r.id] && !(T.rows[r.id].hidden && T.rows[r.id].hidden(spec.item)));
      if (rows.length) {
        const box = el('div', { class: 'layer-card-group-rows', 'data-card-group-rows': g });
        for (const r of rows) box.appendChild(cardRow(spec.item, r));
        c.querySelector(':scope > .panel-body')?.appendChild(box) || gbody.appendChild(box);
        _groupRowBoxes.push(box);
        syncRowRequires(box, spec.item);
      }
    }
  }
  if (!actions) return;
  const acts = el('div', { class: 'layer-card-actions' });
  for (const id of R.actions || []) { const a = byId(id); if (a) mirrorMove(a, acts); }
  if (acts.childElementCount) body.appendChild(acts);
}
/** The region up now, told to the editor (its region's canvas action), the stamp scope set and the Stamp group named. */
let _regionSent = null;
function applyRegion(item, sub) {
  const R = item && !item.fixed ? FEATURE_PANEL_REGIONS[item.type] : null;
  const ed = editor();
  const region = R ? R.regionOf(item, sub) : null;
  const S = R && R.stampScope ? R : null; // a type whose Stamp follows its region (the Lattice's)
  if (ed) { ed._latticeStampScope = S ? S.stampScope(region) : 'region'; ed._latticeRegion = S ? region : null; }
  syncStampScopeUi(item, sub, S, region);
  const sig = `${item ? item.key : ''}|${region}`;
  if (sig === _regionSent) return region;
  _regionSent = sig;
  if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
    // each declared type's `event`: its region when its row is up, else null (it leaves its region); `main`: the main app's
    // row picked it (the editor closed)
    const main = !editorUp();
    for (const D of Object.values(FEATURE_PANEL_REGIONS)) {
      if (D.event) document.dispatchEvent(new CustomEvent(D.event, { detail: { region: D === R ? region : null, key: item ? item.key : null, main } }));
    }
  }
  return region;
}
/** The Stamp block says what it edits: the whole lattice, a region following it, or the region's own (its "Same as lattice /
 *  Own setting" pair), and the editor's Stamp branch is titled the same as the card's group. */
function syncStampScopeUi(item, sub, R, region) {
  const note = byId('stampScopeNote'), pair = byId('stampLatticeFollow');
  const head = byId('drawBranch_stamp_head'), title = head && head.querySelector('.drawer-branch-title');
  const layer = R && sub != null ? edLayer(sub) : null;
  const group = layer ? latticeStampGroup(edLayers(), layer) : null;
  if (title) title.textContent = R ? R.groups.stamp.title(region) : 'Stamp';
  if (note) note.textContent = !R ? 'For the selected layer.' : region === 'lattice' ? 'For the whole lattice: every region set to "Same as lattice".'
    : group && stampFollowsLattice(layer, group) ? `Same as the lattice: a change here is the whole lattice's.` : `${regionWord(region)} only.`;
  if (!pair) return;
  pair.hidden = !group;
  if (group) {
    const follows = stampFollowsLattice(layer, group);
    pair.dataset.layer = String(layer.id);
    for (const b of pair.querySelectorAll('button[data-value]')) {
      const on = (b.dataset.value === 'own') !== follows;
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
    }
  }
}
/** "Same as lattice / Own setting" tapped: the layer's stampOwn (core/stamp/target.js setLatticeStampOwn), one undo step. */
function setStampFollow(own) {
  const pair = byId('stampLatticeFollow'), layer = pair && edLayer(pair.dataset.layer);
  const group = layer ? latticeStampGroup(edLayers(), layer) : null;
  if (!group) return;
  setLatticeStampOwn(group, layer, own);
  const ed = editor(); if (ed) commitEdit(ed);
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stampTargetChanged'));
  refreshLayerStack();
}

function parkHosted() {
  parkMirrored(); // a feature card's mirrored editor panels (FEATURE_PANEL_REGIONS): back to their place in the editor
  for (const h of HOSTED) {
    const c = byId(h.content), park = byId(h.park);
    if (!c || !park || park.contains(c)) continue;
    if (h.hide) c.hidden = true;
    park.appendChild(c);
  }
}

/** A row's type: its FEATURE_TYPES entry, or for a fixed row (STACK_FIXED_ROWS) that row's own declaration. */
const typeOf = (item) => (item.fixed || FEATURE_TYPES[item.type]);
/** A fixed row (STACK_FIXED_ROWS entry) as a stack row: never in stackItems, never a stack key (stackSequence skips it). */
const fixedItem = (f) => ({ key: f.key, type: null, fixed: f, ref: null });
const NO_SEL = Object.freeze({ key: null, sub: null });

/**
 * THE stack row (Fred 2026-11-27: "one component" for both stacks; since 2026-12-24 one markup too): every row of the
 * sidebar's and of the editor's list -- each feature, and the fixed Wood frame row -- is built here, the same classes in
 * both; what differs is declared in STACK_VIEWS (V). Its head, in this order: the CHEVRON (it folds the feature's inner
 * layers, FEATURE_TYPES subRows, per view: _subsOpen; a feature without any keeps its room, so the icons line up), the
 * preview slot (V.thumbs), the type's icon, then the name (no ≡ handle since Fred 2026-11-30: the whole head drags, ROW_DRAG),
 * then the row's controls (its eye).
 *   after   the row sits above the Thicken line (top-only detail: the dashed edge)
 *   sel     { key, sub }: the selected row / inner layer (the editor: editorSelection; the sidebar: sidebarSelection)
 * A row has no body: the selected row's settings are the editor's panels below its list, the sidebar's card below its list
 * (V.fields 'cardBelow', sidebarCard).
 */
function stackCard(V, item, { after = false, back = false, sel = NO_SEL } = {}) {
  const T = typeOf(item);
  const fixed = !!item.fixed;
  const selected = V.select && sel.key === item.key;
  const subs = V.innerRows && !fixed && T.subRows ? T.subRows(item) : [];
  const subsOpen = subs.length > 0 && _subsOpen[V.id].has(item.key);
  const cls = ['panel', 'layer-card', ...V.cardClass,
    after && 'layer-card-after', back && 'layer-card-back', subsOpen && 'subs-open', selected && 'is-selected', selected && sel.sub != null && 'sub-selected',
    fixed && 'layer-card-fixed', fixed && V.fixedClass, fixed && item.gap && STACK_FIXED_GAP_CLASS].filter(Boolean).join(' ');
  // a tree group (EDITOR_TREE groups: a generated Lattice) carries its member stack keys, top first: a drop reads them
  // (stackSequence), so the group moves as one and every key keeps its own place in the stored order
  const card = el('div', { class: cls, role: 'listitem', ...(fixed ? { 'data-stack-fixed': item.key } : { 'data-stack-key': item.key, 'data-stack-type': item.type }),
    ...(item.members ? { 'data-stack-members': [...item.members].reverse().join('|') } : {}) });
  themeSectionEl(card, T.theme);
  const name = T.name(item);
  const label = fixed ? null : T.label;
  // the type line only says 'top only' (a new feature's name says its type, typedLayerName)
  const typeLine = after ? 'top only' : back ? 'in back' : null;
  const head = el('div', { class: `panel-header layer-card-head${fixed ? '' : ' layer-card-drag'}`,
    ...(fixed ? {} : { title: 'Drag to move (stamp order; across the Thicken line: body or top only)' }) }, [
    subs.length ? caretGlyph(el('button', { type: 'button', class: 'ed-stack-caret', 'data-ed-caret': item.key, 'aria-expanded': String(subsOpen), 'aria-label': `${subsOpen ? 'Fold' : 'Unfold'} the layers of ${name}` }), subsOpen)
      : el('span', { class: 'ed-stack-caret ed-stack-caret-none', 'aria-hidden': 'true' }),
    V.thumbs ? thumbSlot(item, null, null, V.innerRows ? subs : null) : null,
    featureIcon(V, item, T),
    V.enableBox && T.enabled ? el('input', { type: 'checkbox', class: 'layer-card-enable', title: T.enabled.title, 'aria-label': T.enabled.title }) : null,
    // one row at any width: the name truncates (ellipsis); its title is the full name + type (Fred 2026-11-23)
    el('button', { type: 'button', class: 'layer-card-name ed-stack-name', id: V.rowId(item.key), 'data-ed-select': item.key, 'aria-pressed': String(selected && sel.sub == null),
      title: fixed ? name : `${name} — ${label}${after ? ', top only' : back ? ', carved in the back' : ''}` },
    [el('span', { class: 'layer-card-title', text: name }), typeLine ? el('span', { class: 'layer-card-type', text: typeLine }) : null]),
    // a Mesh over the stock: main/stl-panel.js shows its warning (every [data-stl-warn])
    item.type === 'stl' ? el('span', { class: 'stl-row-warn', 'data-stl-warn': item.ref.id, role: 'img', 'aria-label': 'Over the stock', text: '⚠', hidden: true }) : null,
    ...(V.controls && !fixed ? rowControls(V, item, null, name) : []),
    V.unfoldMark ? el('span', { class: 'ed-stack-unfold', 'aria-hidden': 'true', text: '▾' }) : null,
  ]);
  const box = head.querySelector('.layer-card-enable');
  if (box) box.checked = !!T.enabled.get(item);
  card.append(head);
  // the inner layers (its CSS folds them: .subs-open; the editor's phone folded list still shows the selected one)
  if (subs.length) {
    const list = el('div', { class: 'ed-stack-subs', role: 'group', 'aria-label': `Layers of ${name}` });
    for (const s of subs) {
      const on = sel.key === item.key && sel.sub != null && String(sel.sub) === String(s.id);
      list.appendChild(el('div', { class: `ed-stack-sub${on ? ' is-selected' : ''}`, 'data-ed-sub-row': s.id }, [
        el('button', { type: 'button', class: 'ed-stack-sub-pick', id: V.rowId(item.key, s.id), 'data-ed-select': item.key, 'data-ed-sub': s.id, 'aria-pressed': String(on), title: s.name },
          [V.thumbs ? thumbSlot(item, s.id, s) : null, subChip(s), el('span', { class: 'ed-stack-sub-name', text: s.name })]),
        ...(V.controls ? rowControls(V, item, s.id, s.name) : []),
      ]));
    }
    card.append(list);
  }
  paintHiddenNames(card);
  notoEmojify(card); // its glyphs (type icon, inner-row icons) as Noto pictures (core/noto-emoji.js)
  return card;
}
/** A row whose eye is off reads greyed (the owner's mock 2026-12-23: "eye off, name greyed"): its head / its layer row carries
 *  .is-eye-off, from its own eye (paintEye keeps it in step). */
function paintHiddenNames(root) {
  for (const b of root.querySelectorAll('[data-ed-eye]')) {
    const row = b.closest('.ed-stack-sub, .layer-card-head');
    if (row) row.classList.toggle('is-eye-off', b.getAttribute('aria-pressed') === 'false');
  }
}

/** The card's body (a feature's: its FEATURE block): the summary, the not-stamped note, its feature-wide setting rows. */
function fillBody(item, body, scope = 'feature') {
  const T = typeOf(item);
  const text = T.summary ? T.summary(item) : '';
  if (text) body.appendChild(el('div', { class: 'layer-card-summary', text }));
  if (T.enabled && !T.enabled.get(item)) body.appendChild(el('div', { class: 'layer-card-note', text: 'Not stamped: its Stamp is off (the stamp icon on its row).' }));
  if (!item.fixed) fillRows(item, body, scope);
}

/** The item as the board holds it NOW. A card stays on screen while only its values sync (refreshLayerStack: same
 *  signature -> syncRows), but a write REPLACES a Pixel / Mesh record (height-panel.js / stl-panel.js updateRecord) and an
 *  undo the editor's layers -- so a handler built with the card must never read the item it was built with: it went stale
 *  after the first write (Fred 2026-11-30: a Pixel card's Carved, then Raised did nothing -- the stale record still read
 *  'raised'). The card's handlers resolve it by key at event time. */
const liveItem = (item) => viewItems(STACK_VIEWS.sidebar).find((i) => i.key === item.key) || item; // its row now (a Lattice: its group)

/** The card's FEATURE_CARD_ROWS its type declares, while the feature carves 3D: `scope` 'feature' = the feature-wide ones,
 *  'layer' = those that edit the selected layer (CARD_SCOPES layerRows). */
function fillRows(item, body, scope = 'feature') {
  if (!cardCarves(item) || scope === 'none') return; // 'none': a `sections` card (its rows are its sections')
  const T = FEATURE_TYPES[item.type], own = scope === 'all' ? null : layerRowsOf(item);
  for (const row of FEATURE_CARD_ROWS) if (T.rows && T.rows[row.id] && !(T.rows[row.id].hidden && T.rows[row.id].hidden(item)) && (!own || own.includes(row.id) === (scope === 'layer'))) body.appendChild(cardRow(item, row));
  syncRowRequires(body, item);
}
/** A row's `note` line, painted from the item as it is now (its text; a warning colour; its one action button). */
function paintRowNote(noteEl, item, row) {
  const n = row.note ? row.note(item) : null;
  noteEl.replaceChildren();
  noteEl.hidden = !n;
  if (!n) return;
  noteEl.classList.toggle('is-warn', !!n.warn);
  noteEl.appendChild(el('span', { text: n.text }));
  if (n.action) {
    const b = el('button', { type: 'button', class: 'cad-btn layer-card-note-action', id: `${cardRowId(row.id, item.key)}_note_${n.action.id}`, text: n.action.label });
    b.addEventListener('click', () => n.action.run(liveItem(item)));
    noteEl.appendChild(b);
  }
}
const rowNoteEl = (item, row) => { const e = el('div', { class: 'layer-card-row-note', 'data-card-row-note': row.id }); paintRowNote(e, item, row); return e; };
/** Every note line on screen repainted (a build's seat report, syncRows): each from its card's item as it is now. */
function syncRowNotes(root = typeof document !== 'undefined' ? document : null, item = null) {
  if (!root) return;
  for (const noteEl of root.querySelectorAll('[data-card-row-note]')) {
    const row = FEATURE_CARD_ROWS.find((r) => r.id === noteEl.dataset.cardRowNote);
    const key = item ? item.key : noteEl.closest('[data-card-key]')?.dataset.cardKey;
    const it = item || (key ? viewItems(STACK_VIEWS.sidebar).find((i) => i.key === key) : null);
    if (row && it) paintRowNote(noteEl, it, row);
  }
}
/** A card row's declared `requires` (FEATURE_CARD_ROWS; the controls' rule form, main/brick-control-requires.js requirementMet,
 *  read on the number box of the row it names): its slider + number greyed (disabled, title = its `why`) while unmet. Only rows
 *  inside `root` (a card, its body); a row whose named row is not there counts as met. */
function syncRowRequires(root, item) {
  const inRoot = (id) => root.querySelector(`[id="${id}"]`);
  const card = (root.closest && root.closest('[data-card-key]')) || root; // a row named in another section of the same card
  const inCard = (id) => inRoot(id) || card.querySelector(`[id="${id}"]`);
  for (const row of FEATURE_CARD_ROWS) {
    if (!row.requires) continue;
    const s = inRoot(cardRowId(row.id, item.key)), n = inRoot(cardRowId(row.id, item.key, 'number'));
    if (!s) continue;
    const met = requirementMet(row.requires, row.requires.row ? inCard(cardRowId(row.requires.row, item.key, 'number')) : null);
    const parts = row.kind === 'choice' ? [...s.querySelectorAll('[data-card-choice]')] : [s, n]; // a choice: its buttons
    for (const x of parts) if (x) greyWithWhy(x, !met, row.why);
    const w = s.closest('[data-card-row-wrap]');
    if (w) w.classList.toggle('is-inert', !met);
  }
}
/** A card row's ids: layerCardRow_<row>_<key> (the slider) / layerCardRowNum_<row>_<key> (its number box), ':' as '_'. */
export const cardRowId = (rowId, key, part = 'slider') => `layerCard${part === 'number' ? 'RowNum' : 'Row'}_${rowId}_${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}`;
/** A card row's label: its text, led by the row's declared `icon` (UI_ICONS name; the Bricks' one icon per setting, owner 2026-12-28) on the
 *  text's own line (a label is a flex column: the icon and the text share one inline line, so the row grows no taller). */
function cardRowLabelEl(row, text, attrs = {}) {
  if (!row.icon) return el('label', { class: 'cad-label', ...attrs, text });
  const line = el('span', { class: 'brick-row-line' }, [el('span', { text })]);
  line.prepend(uiIconEl(row.icon, { className: `brick-row-icon brick-row-icon-${row.icon}` }));
  return el('label', { class: 'cad-label', ...attrs }, [line]);
}
/** ONE row component: the app's slider + number pair (.cad-slider-row / .cad-slider / .cad-stepper, as Texture Strength),
 *  or for a 'choice' row its segmented pair (.relief-toggle, as the panels' own Relief). */
function cardRow(item, row) {
  const spec = FEATURE_TYPES[item.type].rows[row.id];
  const v = String(spec.get(item));
  const marks = { ...(row.tier && row.tier[item.type] ? { [TIER_ATTR]: row.tier[item.type] } : {}), // its declared Easy-mode tier
    ...(spec.setting ? { [BRICK_SETTING_ATTR]: spec.setting } : {}) }; // the brick setting it writes (Easy's "N changed")
  if (row.kind === 'choice') {
    const options = (row.optionsByType && row.optionsByType[item.type]) || row.options; // a type's own choices (the Cover row)
    const wrap = el('div', { class: 'relief-toggle', id: cardRowId(row.id, item.key), role: 'group', 'aria-label': cardRowLabel(row, item.type) },
      options.map(([k, text]) => el('button', { type: 'button', class: `relief-toggle-btn${k === v ? ' active' : ''}`, id: `${cardRowId(row.id, item.key)}_${k}`, 'data-card-choice': k, 'aria-pressed': String(k === v), text })));
    for (const b of wrap.querySelectorAll('[data-card-choice]')) {
      b.addEventListener('click', () => { const it = liveItem(item); if (String(spec.get(it)) !== b.dataset.cardChoice) spec.set(it, b.dataset.cardChoice); });
    }
    const lab = cardRowLabelEl(row, cardRowLabel(row, item.type));
    attachControlHelp(lab, [wrap], row.help, `card:${row.id}`); // what it is measured from (main/control-help.js)
    return el('div', { class: 'layer-card-row', 'data-card-row-wrap': row.id, ...marks }, [lab, wrap, row.note ? rowNoteEl(item, row) : null]);
  }
  const label = cardRowLabel(row, item.type);
  const s = el('input', { type: 'range', class: 'cad-slider', id: cardRowId(row.id, item.key), min: String(row.min), max: String(row.max), step: String(row.step),
    'aria-label': label, 'data-card-row': row.id });
  const n = el('input', { type: 'number', id: cardRowId(row.id, item.key, 'number'), min: String(row.min), max: String(row.max), step: String(row.step),
    'aria-label': label, 'data-card-row': row.id });
  s.value = v; n.value = v;
  const commit = (val) => {
    const x = parseFloat(val), it = liveItem(item);
    if (!Number.isFinite(x)) { n.value = String(spec.get(it)); return null; } // an empty box writes nothing
    return spec.set(it, x);
  };
  const requiresRoot = () => s.closest('[data-card-key]') || s.closest('.layer-card-row')?.parentElement || null;
  s.addEventListener('input', () => { n.value = s.value; const r = requiresRoot(); if (r) syncRowRequires(r, item); }); // a drag moves the number only (and the rows it greys)
  s.addEventListener('change', () => commit(s.value));     // the release is the one write
  n.addEventListener('change', () => { s.value = n.value; commit(n.value); });
  const lab = cardRowLabelEl(row, label, { for: s.id });
  attachControlHelp(lab, [s, n], row.help, `card:${row.id}`); // what it is measured from (main/control-help.js)
  return el('div', { class: 'layer-card-row', 'data-card-row-wrap': row.id, ...marks }, [
    lab,
    el('div', { class: 'cad-slider-row' }, [s, el('div', { class: 'cad-stepper cad-stepper-wide' }, [n])]),
    row.note ? rowNoteEl(item, row) : null,
  ]);
}
/** The card rows' number boxes take the app's ONE stepper (main/stepper-steps.js attachNumberSteppers: its - / + around the
 *  box, as the hosted Height has; advisor 2026-12-27) once the card is in the page (it wraps connected boxes only). The rows
 *  only: a hosted / mirrored block keeps its own. */
function attachCardSteppers(card) {
  if (typeof document === 'undefined') return;
  for (const r of card.querySelectorAll('.layer-card-row')) {
    attachNumberSteppers(document, r);
    // its - / + belong to the row's one setting (Easy's count keys them card:<row>, like the slider and the box -- not again
    // under the row's brick path, main/easy-mode.js controlKey)
    for (const st of r.querySelectorAll('.cad-stepper')) {
      const n = st.querySelector('input[data-card-row]');
      if (n) for (const b of st.querySelectorAll(':scope > button')) b.setAttribute('data-card-row', n.dataset.cardRow);
    }
  }
}
/** The rows on screen re-read their layer (an undo, a load, a write elsewhere): only their values change. */
function syncRows(card, item) {
  const T = FEATURE_TYPES[item.type];
  const focused = typeof document !== 'undefined' ? document.activeElement : null;
  for (const row of FEATURE_CARD_ROWS) {
    if (!T.rows || !T.rows[row.id]) continue;
    const v = String(T.rows[row.id].get(item));
    if (row.kind === 'choice') {
      const g = byId(cardRowId(row.id, item.key));
      if (g && card.contains(g)) for (const b of g.querySelectorAll('[data-card-choice]')) { const on = b.dataset.cardChoice === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
      continue;
    }
    for (const part of ['slider', 'number']) {
      const x = byId(cardRowId(row.id, item.key, part));
      if (x && card.contains(x) && x !== focused) x.value = v;
    }
  }
  syncRowRequires(card, item);
  syncRowNotes(card, item);
}

/** The Thicken line's icon (owner 2026-12-24, editor icon audit 2: the ⛓️ read as "link"): Lucide unfold-vertical, the line the
 *  layers thicken from (core/icons.js UI_ICONS thicken-line); the section's glyph only if the icon table had no drawing. */
function lineIcon(line) {
  const svg = uiIconSvg(line.icon);
  const e = el('span', { class: `layer-card-icon${svg ? ' layer-thicken-icon' : ''}`, 'aria-hidden': 'true', text: svg ? null : SECTION_ICONS.thicken });
  if (svg) e.innerHTML = svg;
  return e;
}
/** A LINE row (STACK_LINES: the Thicken line, the Back line): the same striped row in both lists (its own ids per view). The
 *  sidebar selects it (its card below: the line's `opens` row -- the Thicken settings, HOSTED #thickenSettings); in the editor
 *  it is a line only (its settings stay in the sidebar). A line with no effect now (`greys`) greys with its one-line note. */
function lineRow(V, line, sel = NO_SEL) {
  const side = V.id === 'sidebar';
  const selected = V.select && side && sel.key === line.key;
  const grey = !!(line.greys && line.greys(P));
  const card = el('div', { class: `panel layer-card layer-thicken-line layer-line-${line.key} ${V.cardClass.join(' ')} ed-stack-line${selected ? ' is-selected' : ''}${grey ? ` ${LINE_GREYED_CLASS}` : ''}`,
    role: 'listitem', 'data-stack-key': line.key });
  themeSectionEl(card, line.theme);
  const stateId = line.stateIds ? line.stateIds[side ? 'sidebar' : 'editor'] : null;
  const head = el('div', { class: 'panel-header layer-card-head' }, [
    line.handle ? el('span', { class: 'layer-card-handle', title: line.handleTip, 'aria-label': `Move the ${line.title} line`, role: 'button', text: '≡' })
      : el('span', { class: 'layer-line-slot', 'aria-hidden': 'true' }), // its room only (lines aligned): never a handle
    lineIcon(line),
    el('button', { type: 'button', class: 'layer-card-name ed-stack-name', id: side ? cardNameId(line.key) : edRowId(line.key),
      'data-stack-line': line.key, 'aria-pressed': String(selected), title: grey ? `${line.tip} -- ${line.note}` : line.tip },
    [el('span', { class: 'layer-card-title', text: line.title }),
      stateId ? el('span', { class: 'layer-card-state', id: stateId, text: thickenState() }) : null,
      el('span', { class: 'layer-card-type', 'data-line-note': line.key, text: grey ? line.note : line.type })]),
  ]);
  card.append(head);
  notoEmojify(head);
  return card;
}
/** A line with no effect now (STACK_LINES greys): the greyed look main/back-flat-ui.js gives its rows (display only). */
export const LINE_GREYED_CLASS = 'shape-flat-greyed';
/** The lines' grey + note re-read in place (a Thicken write: THICKEN_SETTINGS_SYNCED). */
function syncLineGreys() {
  if (typeof document === 'undefined') return;
  for (const line of STACK_LINES) {
    if (!line.greys) continue;
    const grey = !!line.greys(P);
    for (const c of document.querySelectorAll(`[data-stack-key="${line.key}"]`)) {
      c.classList.toggle(LINE_GREYED_CLASS, grey);
      const n = c.querySelector(`[data-line-note="${line.key}"]`); if (n) n.textContent = grey ? line.note : line.type;
    }
  }
}

// ── the sidebar's CARD BELOW the list (STACK_VIEWS sidebar fields 'cardBelow'; the owner's mock 2026-12-23) ───────────────
/** The selected row's card: ONE panel under the list frame -- its head names the row (a layer row: "<layer> · <feature>")
 *  and holds its Stamp box (the row's own 3D switch: a layer row's EDITOR_ROW_MENU 'stamp' entry where it has one, else its
 *  feature's FEATURE_TYPES enabled); its body the summary, the setting rows (FEATURE_CARD_ROWS, their ids as before), the
 *  HOSTED blocks of its type / key, then "Edit in 2D" (the editor opened on that row: openStackRowInEditor). A tap on its
 *  head folds the body (_cardFolded, UI state). A Mesh's card carries main/stl-panel.js's hooks (data-stl-card, .stl-card-body:
 *  it moves its settings, #stlActive, in; its fold is the panel's own open card). */
export const SIDEBAR_CARD = Object.freeze({ edit2d: 'Edit in 2D', editIcon: 'row-rename' });
/** The card's door id (the matrix opens the editor by it): layerCardDoor_<key>. */
export const cardDoorId = (key) => `layerCardDoor_${safeId(key)}`;
/** What the selected row's card shows: its type, name, parent, Stamp switch, editor door. null = no card. */
function cardSpec(sel, rows) {
  if (!sel.key) return null;
  if (sel.key === THICKEN_LINE_KEY) return { key: sel.key, sub: null, item: null, theme: 'thicken', name: 'Thicken', parent: null, stamp: null, door: false, type: null };
  const fixed = STACK_FIXED_ROWS.find((f) => f.key === sel.key);
  if (fixed) return { key: sel.key, sub: null, item: fixedItem(fixed), theme: fixed.theme, name: fixed.name(), parent: null, stamp: null, door: !!fixed.editorTab, type: null };
  const item = rows.find((i) => i.key === sel.key);
  if (!item) return null;
  const T = FEATURE_TYPES[item.type];
  const sub = sel.sub != null && T.subRows ? T.subRows(item).find((x) => String(x.id) === String(sel.sub)) : null;
  // the row's 3D switch: a layer row's own Stamp (a Lattice kind layer: its own carve) where the row menu has one, else the feature's
  const s = sub ? rowSubject(item, sub.id) : null;
  const own = s && rowMenuItems(s).find((m) => m.id === 'stamp');
  // a row that shows its OWN Stamp icon toggle (STACK_VIEWS sidebar rowToggles) has no second Stamp box in the card head (Fred 2026-12-26)
  const rowSubj = rowSubject(item, sub ? sub.id : null);
  const rowStamp = !!rowSubj && STACK_VIEWS.sidebar.rowToggles.includes('stamp') && rowMenuItems(rowSubj).some((m) => m.id === 'stamp' && m.row);
  const stamp = rowStamp ? null : own ? { kind: 'entry', title: own.label(s) } : T.enabled ? { kind: 'feature', title: T.enabled.title } : null;
  // (Fred 2026-12-25: "no tools and no 'Edit in editor' links in the main app": a type whose card mirrors its panels, edit2d false)
  const R = FEATURE_PANEL_REGIONS[item.type];
  const C = CARD_SCOPES[item.type];
  return { key: item.key, sub: sub ? String(sub.id) : null, item, theme: T.theme, name: sub ? sub.name : T.name(item), parent: sub ? T.name(item) : null, stamp,
    door: !!T.editorTab && !(R && R.edit2d === false), type: item.type, region: featureRegionOf(item, sub ? String(sub.id) : null),
    tint: sub && C && C.tint ? C.tint(item, sub.id) : null };
}
const stampNow = (spec) => {
  if (!spec || !spec.stamp) return null;
  if (spec.stamp.kind === 'entry') { const s = rowSubject(spec.item, spec.sub); return !!stampOn(s); }
  return !!FEATURE_TYPES[spec.type].enabled.get(spec.item);
};
let _cardFolded = false; // the card's (a feature's: its feature block's) body folded by a tap on its head (UI state, the session)
let _layerFolded = false; // a feature card's LAYER section folded by a tap on its head (UI state, the session)
let _cardSig = null;     // what the card on screen shows (unchanged: its values sync in place, nothing moves)
/** The rows a card's type declares `hidden` that hide now (a Bricks card on a 'stand' board: Lift, Smooth ground). */
const hiddenRowsOf = (item) => { const R = FEATURE_TYPES[item.type].rows || {}; return Object.keys(R).filter((id) => R[id].hidden && R[id].hidden(item)); };
/** The card's signature: a change rebuilds it (its rows, its hosted blocks); the same = its values re-read in place. Its rows
 *  hidden now are in it, so a board change (a saved board loaded after a new one) shows / hides them in the open card. */
const cardSigOf = (spec) => JSON.stringify(spec ? [spec.key, spec.sub, spec.type, spec.name, spec.parent, stampNow(spec), spec.item && !spec.item.fixed ? cardCarves(spec.item) : null,
  _cardFolded, _layerFolded, editorUp(), spec.region || null, spec.tint || null, [..._groupFolded].sort(), spec.item && !spec.item.fixed ? hiddenRowsOf(spec.item) : null] : null);
/** The card's "Edit in 2D" door (the editor opened on that row: openStackRowInEditor). */
function cardDoor(spec) {
  const b = el('button', { type: 'button', class: 'layer-card-door layer-card-edit2d', id: cardDoorId(spec.key), 'data-stack-door': spec.key, ...(spec.sub != null ? { 'data-stack-door-sub': spec.sub } : {}),
    title: `Open the 2D editor on ${spec.name}` });
  b.innerHTML = uiIconSvg(SIDEBAR_CARD.editIcon);
  b.appendChild(el('span', { text: SIDEBAR_CARD.edit2d }));
  return b;
}
/** The card head's Stamp box (cardSpec stamp; a Mesh's carries main/stl-panel.js's data-stl-enable). */
const cardStampBox = (spec) => el('label', { class: 'layer-card-detail-stamp', title: spec.stamp.title }, [
  el('input', { type: 'checkbox', class: 'layer-card-enable', id: 'layerStackCardStamp', 'aria-label': spec.stamp.title, ...(spec.type === 'stl' ? { 'data-stl-enable': spec.item.ref.id } : {}) }),
  el('span', { text: 'Stamp' })]);
/** The HOSTED blocks of the card's type / key for `section` ('feature' | 'layer'), in their declared order: one with `after`
 *  right after that card row, the others appended (moved in, parked back on the next rebuild). */
function hostBlocks(spec, body, section, { placed }) {
  for (const h of HOSTED) {
    if (!h.hosts || !(h.hosts.includes(spec.key) || (spec.type && h.hosts.includes(spec.type)))) continue;
    if ((section === 'all' ? h.section === 'shared' : (h.section || 'feature') !== section) || !!h.after !== placed) continue;
    if (h.editorHome && editorUp()) continue; // the editor shows it now
    if (h.when && !h.when(spec)) continue;
    const c = byId(h.content);
    if (!c) continue;
    const row = h.after ? body.querySelector(`:scope > [data-card-row-wrap="${h.after}"]`) : null;
    if (row) row.after(c); else body.appendChild(c);
    c.hidden = false;
  }
}
/** A section of a feature's card (CARD_SCOPES): a .panel with its head (`kind` · `name`, an optional grey `sub` line, the
 *  Stamp box) and its body; `folded` = its body folded (a tap on its head: the main sidebar sections' fold). */
function cardSection({ cls, headId, kind, name, nameCls, sub = null, stamp = null, folded, spec, icon = null }) {
  const sec = el('div', { class: `panel layer-card-section ${cls}${folded ? ' collapsed' : ''}` });
  const head = el('div', { class: 'panel-header layer-card-detail-head layer-card-section-head', role: 'button', tabindex: '0', 'aria-expanded': String(!folded), id: headId,
    title: folded ? 'Show the settings' : 'Fold the settings' }, [
    icon,
    el('span', { class: 'layer-card-section-kind', text: kind }), // (V2 "Stripe", Fred 2026-12-28: the word as a quiet tag, no dot)
    el('span', { class: nameCls, text: name }),
    sub ? el('span', { class: 'layer-card-section-sub', text: sub }) : null,
    stamp ? cardStampBox(spec) : null,
  ]);
  // a space between the words (the flex gap draws it; a whitespace-only text node takes no room in a flex head): the head's
  // text reads "Feature Bricks applies to all brick layers" to a screen reader / a copy
  for (const s of [...head.children].filter((c) => c !== icon).slice(1)) s.before(document.createTextNode(' '));
  const box = head.querySelector('.layer-card-enable');
  if (box) box.checked = !!stampNow(spec);
  const body = el('div', { class: 'panel-body layer-card-body' });
  sec.append(head, body);
  return { sec, head, body };
}
/** A card block's head icon (Easy's title band; shown in Easy only, styles/layout-app.css): the layer row's own chip on the
 *  layer block, else the feature's icon. A picture only (no glyph text: the head's words stay what they are). */
function sectionIcon(spec, layer = false) {
  const T = FEATURE_TYPES[spec.type];
  const s = layer && T.subRows ? T.subRows(spec.item).find((x) => String(x.id) === String(spec.sub)) : null;
  const chip = s ? subChip(s) : null;
  if (chip && chip.innerHTML) { chip.classList.add('layer-card-section-icon'); return chip; }
  const svg = featureIconSvg(spec.type);
  if (!svg) return null;
  const e = el('span', { class: 'layer-card-icon layer-card-section-icon', 'aria-hidden': 'true' });
  e.innerHTML = svg;
  return e;
}
/** EASY's look on a feature card (owner 2026-12-27: "the looks need to look like easy style" -- Board > Stock Dimensions in
 *  Easy): each block wears the open sheet's colours (--easy-*: the feature's theme, the layer's own tint; section-themes.js
 *  themeEasyEl) and its own "N more settings  Show" foot for the rows Easy hides (main/easy-view.js mountMoreFoot: the one
 *  foot), before "Edit in 2D". Then the section's tiers are stamped (main/easy-mode.js stampTiers: the blocks this card just
 *  moved in from the editor) -- after the feet, so a block whose settings are all Full keeps its head, its summary and its
 *  "Show" (its foot is an easy control: the stamp marks its rows, never the block). Drawn under body[data-ui-tier="easy"]
 *  only: Full shows none of it. */
function easyCardLook(spec, host, blocks) {
  for (const [b, block] of blocks) {
    mountMoreFoot(b.sec, `${spec.type}:${block}`, { into: b.body, before: b.body.querySelector(':scope > .layer-card-door') });
  }
  const panel = sectionPanels(document).find((p) => p.contains(host));
  if (panel) stampTiers(document, panel);
  refreshEasyMore();
}
/** The open card's feet re-counted (a value synced in place: "N changed" may move). */
function syncEasyFeet(card, spec) {
  for (const sec of card.querySelectorAll(':scope > .layer-card-section')) {
    const block = sec.classList.contains('layer-card-layer') ? 'layer' : 'feature';
    mountMoreFoot(sec, `${spec.type}:${block}`, { into: sec.querySelector(':scope > .layer-card-body') });
  }
}
function buildSidebarCard(V, spec) {
  const host = byId(V.card);
  if (!host) return;
  parkHosted();
  host.replaceChildren();
  if (!spec) return;
  if (!spec.item || spec.item.fixed) { buildPlainCard(V, spec, host); return; }
  // A FEATURE's card (the layer-card redesign, Fred 2026-12-26; CARD_SCOPES): the plain FEATURE block, then -- a layer row
  // selected -- the LAYER section in that layer's colour. Owner 2026-12-28 (the Bricks regroup): the feature block stays plain
  // and neutral in Easy too, and both heads stay pinned while the card scrolls (styles/layout-app.css .layer-card-stacked: the
  // feature head over the whole card, the layer head under it); a layer row picked scrolls its block up under the feature head
  const stl = spec.type === 'stl', C = CARD_SCOPES[spec.type] || { feature: FEATURE_TYPES[spec.type].label, all: '' };
  const card = el('div', { class: `panel layer-card layer-card-detail layer-card-split${(V.cardLook || []).map((c) => ` ${c}`).join('')}`, 'data-card-key': spec.key,
    'data-stack-type': spec.type });
  // the feature block names THE feature (owner 2026-12-29: two Pixel features both read "Feature · Pixel", and Flat emboss went on
  // the wrong one): "Feature · <its name>", the name its row shows (FEATURE_TYPES name); the type stays in the icon and the summary
  const F = cardSection({ cls: 'layer-card-feature', headId: 'layerStackCardHead', kind: UI_LABELS.featureScope, name: FEATURE_TYPES[spec.type].name(spec.item), nameCls: 'layer-card-feature-name', sub: C.all,
    stamp: spec.stamp && spec.stamp.kind === 'feature' ? spec.stamp : null, folded: _cardFolded, spec, icon: sectionIcon(spec) });
  // a Mesh: main/stl-panel.js's hooks on its feature block (data-stl-card, .stl-card-body: it moves #stlActive in; its fold)
  if (stl) { F.sec.classList.add('stl-card'); F.sec.setAttribute('data-stl-card', spec.item.ref.id); F.sec.setAttribute('data-job-lock', 'stl'); F.body.classList.add('stl-card-body'); }
  card.appendChild(F.sec);
  // the SHARED blocks (HOSTED section 'shared'): one plain, neutral box first, above the feature block (coordinator for Fred
  // 2026-12-28: shared settings above, plain; the item's own below, tinted) -- none hosted, no box
  const shared = el('div', { class: 'layer-card-shared' });
  hostBlocks(spec, shared, 'shared', { placed: false });
  if (shared.childElementCount) card.insertBefore(shared, F.sec);
  // a Mesh's feature block IS that one Mesh: tinted in its theme, under the plain shared block (Easy tints it already)
  if (stl && themeSectionEl(F.sec, spec.theme)) F.sec.classList.add('layer-card-own');
  const layerRegion = spec.sub != null ? spec.region : null;
  let L = null;
  if (spec.sub != null) {
    L = cardSection({ cls: 'layer-card-layer', headId: 'layerStackCardLayerHead', kind: UI_LABELS.layerScope, name: spec.name, nameCls: 'layer-card-detail-name', sub: UI_LABELS.layerOnly,
      stamp: spec.stamp && spec.stamp.kind === 'entry' ? spec.stamp : null, folded: _layerFolded, spec, icon: sectionIcon(spec, true) });
    if (!(spec.tint && themeColorEl(L.sec, spec.tint))) themeSectionEl(L.sec, spec.theme); // its own colour, else its feature's
    if (!(spec.tint && themeEasyEl(L.sec, spec.tint))) themeEasyEl(L.sec, spec.theme); // (Easy's colours: the same)
    card.appendChild(L.sec);
    card.classList.add('layer-card-stacked');
  }
  host.appendChild(card);
  if (L) trackFeatureHead(card, F.head);
  // the feature block: summary, note, feature-wide rows, its hosted blocks, the feature row's region groups (less the ones the
  // layer section shows: one block, one place), its actions
  // (a feature row of a one-layer feature, CARD_SCOPES oneLayer: its layer's rows and blocks too -- they reach all its layers)
  const fscope = !L && featureIsOneLayer(spec.item) ? 'all' : 'feature';
  if (stl) fillRows(spec.item, F.body); // the STL panel's own settings (#stlActive) follow, moved in by syncStlPanel
  else if (C.sections) fillBody(spec.item, F.body, 'none'); // its rows are its sections' (the More group's card rows)
  else fillBody(spec.item, F.body, fscope);
  hostBlocks(spec, F.body, fscope, { placed: true });
  mirrorRegion(F.body, spec, featureRegionOf(spec.item, null), { skip: regionContents(spec.type, layerRegion) });
  hostBlocks(spec, F.body, fscope, { placed: false });
  if (L) {
    fillRows(spec.item, L.body, C.sections ? 'none' : 'layer'); // (a `sections` type: its rows are its sections')
    hostBlocks(spec, L.body, 'layer', { placed: true });
    mirrorRegion(L.body, spec, layerRegion, { actions: false });
    hostBlocks(spec, L.body, 'layer', { placed: false });
  }
  if (spec.door) (L || F).body.appendChild(cardDoor(spec)); // (a Mesh has no 2D view: no door; its card holds its settings)
  attachCardSteppers(card);
  easyCardLook(spec, host, [[F, 'feature'], ...(L ? [[L, 'layer']] : [])]);
  notoEmojify(card.querySelector('.layer-card-section-head'));
  scrollCardToPick(card, spec, L);
}
/** A stacked card (a layer row picked): the feature head's height as --card-feature-head-h, the offset the layer head pins at
 *  under it (styles/layout-app.css); re-read when the head re-wraps. */
function trackFeatureHead(card, head) {
  const put = () => card.style.setProperty('--card-feature-head-h', `${Math.round(head.getBoundingClientRect().height)}px`);
  put();
  if (typeof ResizeObserver === 'function') new ResizeObserver(put).observe(head);
}
/** A row picked (owner 2026-12-28): a LAYER row scrolls its block up right under the pinned feature head -- its own settings
 *  show at once, no scrolling past the feature block --; the FEATURE row scrolls the card back to its top. Once per pick (a
 *  fold, a value re-read: the card rebuilt for the same row stays where the user left it). UI only (main/sticky-heads.js). */
let _scrolledFor = null, _pickAnchor = null;
function scrollCardToPick(card, spec, L) {
  const pick = `${spec.key}|${spec.sub ?? ''}`;
  if (pick === _scrolledFor) return;
  _scrolledFor = pick;
  // the redraw's hold (holdCardRoom) carries the target while the card settles: its hosted panels land a frame or two later
  // and move the layer block down (measured 2026-12-28, 390x844: a separate scroll was put back by the hold)
  _pickAnchor = L ? { el: L.sec, under: () => parseFloat(card.style.getPropertyValue('--card-feature-head-h')) || 0, upOnly: false }
    : { el: card, under: () => 0, upOnly: true };
}
/** The scroll top a hold keeps: its own, or the pick's target (scrollCardToPick) when it has one. */
function heldTop(hold) {
  const a = hold.anchor;
  if (!a || !a.el.isConnected) return hold.top;
  const t = Math.round(Math.max(0, hold.scroller.scrollTop + a.el.getBoundingClientRect().top - (pinLineOf(hold.scroller) + a.under())));
  return a.upOnly ? Math.min(hold.top, t) : t;
}
/** The Thicken line's / a fixed row's (the Wood frame) card: one section as before -- its head names the row, its body
 *  holds its hosted settings, then "Edit in 2D". */
function buildPlainCard(V, spec, host) {
  const card = el('div', { class: `panel layer-card layer-card-detail${(V.cardLook || []).map((c) => ` ${c}`).join('')}${_cardFolded ? ' collapsed' : ''}`, 'data-card-key': spec.key });
  themeSectionEl(card, spec.theme);
  const head = el('div', { class: 'panel-header layer-card-detail-head', role: 'button', tabindex: '0', 'aria-expanded': String(!_cardFolded), id: 'layerStackCardHead',
    title: _cardFolded ? 'Show the settings' : 'Fold the settings' }, [el('span', { class: 'layer-card-detail-name', text: spec.name })]);
  const body = el('div', { class: 'panel-body layer-card-body', ...(spec.key === THICKEN_LINE_KEY ? { id: 'layerStackThickenBody' } : {}) });
  if (spec.item) fillBody(spec.item, body);
  card.append(head, body);
  host.appendChild(card);
  hostBlocks(spec, body, 'feature', { placed: false });
  if (spec.door) body.appendChild(cardDoor(spec));
  attachCardSteppers(card);
  notoEmojify(head);
}
/** The card on screen re-reads its values (same row, same state): the summary, the Stamp box, the setting rows. */
function syncSidebarCard(V, spec) {
  const host = byId(V.card), card = host && host.firstElementChild;
  if (!card || !spec || !spec.item || spec.item.fixed) return;
  const line = card.querySelector('.layer-card-section > .layer-card-body > .layer-card-summary'); // (a `sections` card's: its one block)
  if (line && FEATURE_TYPES[spec.type].summary) line.textContent = FEATURE_TYPES[spec.type].summary(spec.item);
  const box = card.querySelector('#layerStackCardStamp');
  if (box && document.activeElement !== box) box.checked = !!stampNow(spec);
  syncRows(card, spec.item);
  syncEasyFeet(card, spec);
}
/** A card's name button id (the brick matrix opens a card by it): layerCardName_<key>, ':' as '_'. */
export const cardNameId = (key) => `layerCardName_${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}`;
// Back 'flat' (Fred 2026-11-23): the body is solid to z = 0, the thickness is not used -- the line says so; Back 'rim'
// (Fred 2026-12-28) names itself the same way
const THICKEN_BACK_LABELS = Object.freeze({ flat: 'flat back', rim: 'rim back' });
const thickenState = () => (!P.thickenEnabled ? 'off' : THICKEN_BACK_LABELS[P.backMode] || `${inches(P.thickness)} in`);
/** Both views' Thicken line state text, from its one function. */
const syncThickenStates = () => { for (const id of ['layerStackThickenState', 'editorLayerStackThickenState']) { const s = byId(id); if (s) s.textContent = thickenState(); } syncLineGreys(); };

/** A feature's ACTIVE inner layer (FEATURE_TYPES activeSub): its id, null = none, undefined = not known (yet). */
const activeSubOf = (item) => { const T = FEATURE_TYPES[item.type]; try { return T.activeSub ? T.activeSub(item) : null; } catch (_) { return undefined; } };
/** THE SIDEBAR'S SELECTION (owner's mock 2026-12-23): the row the user last picked in this session -- a row tap, '+ Add
 *  feature', a jump from the board or the job timeline (openLayerStackItem) -- as { key, scope: 'feature' | 'layer' }.
 *  None picked yet: the row holding the editor's ACTIVE layer, else the top feature, else the Wood frame. A 'layer' pick is
 *  its feature's ACTIVE inner layer (FEATURE_TYPES activeSub: derived, never stored twice -- the pick sets it through the
 *  type's own pick). The editor's active layer moved elsewhere (the 2D editor, a canvas pick): the selection follows it to
 *  that LAYER's row (the old sidebar opened that feature's card on it: the hosted stamp settings edit the active layer; its
 *  feature unfolds once, openForSub). UI state only: nothing stored. */
let _side = { key: null, scope: 'feature', seenActive: undefined };
let _ownPick = 0; // > 0 while the sidebar's own pick sets the active layer (its events redraw mid-pick: never a move to follow)
const activeLayerId = () => { const ed = editor(); const id = ed ? getActiveLayer(ed) : null; return id == null ? null : String(id); };
/** The row (a draw / lattice / brick feature) holding editor layer `id`. */
const rowHoldingLayer = (rows, id) => (id == null ? null : rows.find((i) => (i.type === 'brick' ? i.ref : (i.type === 'draw' || i.type === 'lattice') ? recordsOf(i) : [])
  .some((l) => l && String(l.id) === id)) || null);
/** The sidebar's selected row now: { key, sub } (sub: the selected layer row's id, null = the feature row). */
export function sidebarSelection(rows = viewItems(STACK_VIEWS.sidebar)) {
  const act = activeLayerId(), actRow = rowHoldingLayer(rows, act);
  if (act !== _side.seenActive) {
    if (_side.seenActive !== undefined && actRow && !_ownPick) _side = { ..._side, key: actRow.key, scope: 'layer' };
    _side.seenActive = act;
  }
  let key = _side.key;
  if (key && !isLineKey(key) && !isFixedKey(key) && !rows.some((i) => i.key === key)) key = (sidebarRowOf(key, rows) || {}).key || null;
  if (!key) {
    const top = displayRows(rows)[0];
    key = (actRow && actRow.key) || (top && top.key) || STACK_FIXED_ROWS[0].key;
  }
  const item = rows.find((i) => i.key === key);
  const sub = item && _side.scope === 'layer' ? activeSubOf(item) ?? null : null;
  return { key, sub: sub == null ? null : String(sub) };
}
/** The Mesh panel's open card follows the selection (main/stl-panel.js: its settings, #stlActive, go into the open one). */
function syncStlOpen(spec) {
  const id = spec && spec.type === 'stl' ? spec.item.ref.id : null, open = openStlId();
  if (id != null && !_cardFolded) { if (String(open) !== String(id)) toggleStlCard(id); } else if (open != null) closeStlCards();
}
/** Re-reads the board and redraws the sidebar's list and its card (safe any time: a load, an undo, a roster change). The
 *  list is rebuilt only when what it shows changed (else its eyes re-read in place); the card only when its row / state
 *  changed (else its values re-read in place: a rebuild would move the hosted fields out from under a slider being dragged
 *  or a box being typed in). */
export function refreshLayerStack() {
  const listEl = byId('layerStackList');
  if (!listEl) return;
  noteSelectionShown(); // the selection outline follows (main/selection-outline.js: it coalesces to one frame)
  if (_drag) { _dirty = true; return; }
  if (_rendering) { _dirty = true; return; }
  _rendering = true;
  // where the list sits before anything moves (the Mesh's settings parked by syncStlOpen, a card rebuilt): kept after
  const sc0 = scrollParent(listEl), at0 = sc0 ? { scroller: sc0, top: sc0.scrollTop, listTop: listEl.getBoundingClientRect().top } : null;
  try {
    const V = STACK_VIEWS.sidebar;
    const items = viewItems(V); // its rows (STACK_VIEWS tree: a generated Lattice is ONE feature)
    const sel = sidebarSelection(items);
    // a layer selected elsewhere (the 2D editor, a pick) opens its feature's layer rows ONCE (openForSub)
    for (const i of items) openForSub(V, i.key, sel.key === i.key ? sel.sub : null);
    const spec = cardSpec(sel, items);
    syncStlOpen(spec);
    const subsSig = (i) => { const T = FEATURE_TYPES[i.type]; return T.subRows ? T.subRows(i).map((x) => `${x.id}:${x.name}`) : null; };
    const sig = JSON.stringify([items.map((i) => [i.key, i.type, FEATURE_TYPES[i.type].name(i), itemPlacement(i), subsSig(i), _subsOpen[V.id].has(i.key)]), sel,
      STACK_LINES.map((l) => !!(l.greys && l.greys(P)))]);
    if (sig === _lastSig && listEl.childElementCount) {
      syncRowControls(listEl, items); // the eyes re-read in place
      const st = byId('layerStackThickenState'); if (st) st.textContent = thickenState();
    } else {
      _lastSig = sig;
      listEl.innerHTML = '';
      // the fixed rows on top (STACK_DISPLAY fixedRows), then -- read like the piece -- the top-only detail, the line, the
      // body; each side's order reversed: the top row is stamped LAST
      for (const f of fixedItems()) listEl.appendChild(stackCard(V, f, { sel }));
      appendZones(listEl, V, items, sel);
      const sum = byId('layerStackSummary');
      if (sum) sum.textContent = `${items.length}`; // the features (the Wood frame is the board's)
    }
    const pane = byId(V.pane);
    if (pane && V.listStyle && pane.dataset.listStyle !== V.listStyle) pane.dataset.listStyle = V.listStyle;
    if (!editorUp()) applyRegion(spec && spec.item, spec ? spec.sub : null); // the main app's row picks the region (its Stamp scope)
    const cardSig = cardSigOf(spec), host = byId(V.card);
    if (host && (cardSig !== _cardSig || (!!spec && !host.childElementCount))) { _cardSig = cardSig; buildSidebarCard(V, spec); }
    else syncSidebarCard(V, spec);
  } finally { _rendering = false; }
  syncStlPanel(); // the STL card's state + its settings in it (and the job-timeline lock back on them)
  syncSuperseded(); // after every block has moved: a hosted control a card row supersedes is hidden in that card only
  // a redraw never moves the list on screen (measured 2026-12-23, the Lattice's kind-row tap: the emptied list clamped the
  // sidebar's scroll -- 166 px at 1280x800 -- and the hosted settings parked out and back pulled it 702 px at 390x844;
  // 2026-12-24 at 1280x800: a Lattice picked after a Mesh, its settings parked, the list 114 px down; the Wood frame after
  // a Lattice, a shorter card at the end of the content, 64 px): the scroll puts the list back where it was, and the card
  // keeps the room that scroll needs while it settles (holdCardRoom)
  if (at0 && at0.scroller.isConnected) {
    const top = at0.scroller.scrollTop + (listEl.getBoundingClientRect().top - at0.listTop);
    _cardHold = { scroller: at0.scroller, top: Math.round(Math.max(0, top)), listTop: at0.listTop, until: nowMs() + CARD_HOLD_MS, height: 0, anchor: _pickAnchor };
    _pickAnchor = null;
    holdCardRoom();
  } else if (_pickAnchor) { const a = _pickAnchor; _pickAnchor = null; scrollUnderPinned(a.el, a.under(), { upOnly: a.upOnly }); }
  if (_dirty) { _dirty = false; refreshLayerStack(); return; }
  refreshEditorStack(); // the editor's view of the same stack
}

/** The scroll a redraw must keep ({ scroller, top, until, height }) while the card settles (CARD_HOLD_MS: its hosted panels
 *  redraw a frame or two later). A shorter card would shrink the content under the sidebar's scroll and the browser would
 *  pull the list down: the SIDEBAR'S END keeps just the room that scroll needs (CARD_HOLD_ROOM: blank after the last
 *  section, never between the card and what follows it), so a pick never moves the list. Any other scroll (the user's, a
 *  jump's scrollIntoView: the content height unchanged) ends the hold; once it has ended, every scroll (and the hold's end)
 *  trims the room to what the scroll position still needs, so it closes as the sidebar scrolls back up.
 *  Fred 2026-12-25 ("Tighten the space here", iPad 1024x1366, measured): the room was the card's own min-height and nothing
 *  released it after the hold -- a Thicken card of 278 px kept a 455 px box, 177 px of blank above "Get Fusion edits". */
const CARD_HOLD_MS = 1500;
/** The room's CSS variable on the scroller (styles/layout-app.css: the sidebar's ::after is that tall). */
export const CARD_HOLD_ROOM = '--card-hold-room';
let _cardHold = null, _cardRo = null, _cardRoOn = null;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The room at the scroller's end set to what scroll top `top` needs (none when the content alone reaches it). */
function cardRoomFor(scroller, top) {
  const room = parseFloat(scroller.style.getPropertyValue(CARD_HOLD_ROOM)) || 0;
  const need = Math.ceil(top - Math.max(0, scroller.scrollHeight - room - scroller.clientHeight));
  const v = need > 0 ? `${need}px` : '';
  if (scroller.style.getPropertyValue(CARD_HOLD_ROOM) !== v) { if (v) scroller.style.setProperty(CARD_HOLD_ROOM, v); else scroller.style.removeProperty(CARD_HOLD_ROOM); }
}
function holdCardRoom() {
  const host = byId(STACK_VIEWS.sidebar.card), hold = _cardHold;
  if (!host || !hold || !hold.scroller.isConnected) return;
  if (nowMs() > hold.until) { _cardHold = null; cardRoomFor(hold.scroller, hold.scroller.scrollTop); return; }
  if (hold.anchor) hold.top = heldTop(hold);
  cardRoomFor(hold.scroller, hold.top);
  hold.height = hold.scroller.scrollHeight;
  if (hold.scroller.scrollTop !== hold.top) hold.scroller.scrollTop = hold.top;
  if (!_cardRo && typeof ResizeObserver === 'function') {
    _cardRo = new ResizeObserver(() => holdCardRoom());
    const scroller = hold.scroller;
    scroller.addEventListener('scroll', () => {
      const h = _cardHold;
      if (h && h.scroller.scrollTop !== h.top && h.scroller.scrollHeight === h.height) _cardHold = null; // not a clamp: someone scrolled
      if (h && nowMs() > h.until) _cardHold = null;
      if (!_cardHold) cardRoomFor(scroller, scroller.scrollTop); // the hold is over: only the room this scroll still needs
    }, { passive: true });
  }
  const card = host.firstElementChild || null; // observed once per card (a fresh observe reports at once: no loop)
  if (_cardRo && card !== _cardRoOn) { _cardRo.disconnect(); _cardRoOn = card; if (card) _cardRo.observe(card); }
}

/** A row picked in the sidebar (a tap on it; its inner row: `sub`): it becomes the selection, its type's own pick runs (UI
 *  state: a Vector / Lattice its layer the active one -- its hosted stamp settings edit it --, a Pixel its paint layer, a
 *  Mesh its panel's open card), then the card below shows its settings. Nothing stored. */
export async function selectSidebarRow(key, sub = null) {
  const rows = viewItems(STACK_VIEWS.sidebar);
  if (isLineKey(key)) key = lineOf(key).opens; // a line: the row its card is (the Back line: the Thicken settings)
  if (key === THICKEN_LINE_KEY || isFixedKey(key)) { _side = { ..._side, key, scope: 'feature' }; refreshLayerStack(); return true; }
  const item = sidebarRowOf(key, rows);
  if (!item) return false;
  _side = { ..._side, key: item.key, scope: sub == null ? 'feature' : 'layer' };
  const T = FEATURE_TYPES[item.type];
  _ownPick++;
  try {
    if (sub != null) { if (T.pick) await T.pick(item, sub); }
    else if (item.type === 'brick' && T.pick) Promise.resolve(T.pick(item, null)).catch(() => {}); // brick regions: the Bricks row = General (it sets no layer: the row shows at once)
    else if (T.pickFeature && T.pick) await T.pick(item, null); // a Plot: its feature row is what the editor's box edits
    else if ((item.type === 'draw' || item.type === 'lattice') && editor()) setActiveLayer(editor(), innerOf(item).id); // a Vector: its selected inner layer
  } finally { _ownPick--; }
  _side.seenActive = activeLayerId(); // our own pick: never a move to follow
  refreshLayerStack();
  return true;
}
/** The card under the list brought into view (a jump from elsewhere: it holds what the jump wants to show). */
function scrollCardIntoView() {
  const c = byId(STACK_VIEWS.sidebar.card);
  if (c && c.firstElementChild && typeof c.scrollIntoView === 'function') c.scrollIntoView({ block: 'nearest' });
}
/** Select one row by its stack key (a feature, the Wood frame, the Thicken line) and bring its card into view: '+ Add
 *  feature' (the new feature), the job timeline's Back (the Thicken line), the board's rows. A Lattice kind layer's key: its
 *  group's row, that kind layer the selected layer row (as its own card was); the group's own key: its selected kind layer
 *  stays (innerOf). Its card shows unfolded. */
export function openLayerStackItem(key) {
  let rowKey = key, sub = null;
  if (key !== THICKEN_LINE_KEY && !isFixedKey(key)) {
    const row = sidebarRowOf(key);
    if (!row) { refreshLayerStack(); return false; }
    rowKey = row.key;
    const member = row.members && row.key !== key ? stackItems().find((i) => i.key === key) : null;
    _ownPick++;
    try {
      if (member && editor()) { setActiveLayer(editor(), member.ref.id); sub = String(member.ref.id); }
      else if ((row.type === 'draw' || row.type === 'lattice') && editor()) setActiveLayer(editor(), innerOf(row).id);
    } finally { _ownPick--; }
  }
  _side = { key: rowKey, scope: sub != null ? 'layer' : 'feature', seenActive: activeLayerId() };
  _cardFolded = false;
  refreshLayerStack();
  scrollCardIntoView();
  return !![...(byId('layerStackList')?.children || [])].find((c) => (c.dataset.stackKey || c.dataset.stackFixed) === rowKey);
}

/** The stack as ONE list, the rows both views list (the ESP panel's Layers tab, Fred 2026-12-21: "the same list in 2D and
 *  3D"): the fixed rows, then read like the piece (STACK_DISPLAY), each feature followed by its inner layers.
 *  [{ key, sub, label, indent }] */
export function stackListRows(items = stackItems()) {
  const rows = STACK_FIXED_ROWS.map((f) => ({ key: f.key, sub: null, label: f.name(), indent: 0 }));
  const shown = viewItems(STACK_VIEWS.sidebar, items); // the rows the lists show (STACK_VIEWS tree: a Lattice is ONE feature)
  for (const i of displayRows(shown)) {
    const T = FEATURE_TYPES[i.type];
    rows.push({ key: i.key, sub: null, label: T.name(i), indent: 0 });
    for (const s of T.subRows ? T.subRows(i) : []) rows.push({ key: i.key, sub: String(s.id), label: s.name, indent: 1 });
  }
  return rows;
}
/** The main view's answer to a row picked elsewhere (the board): that row selected in the sidebar (a layer row: its own
 *  pick, as its tap), its card brought into view. */
export async function openStackRow(key, sub = null) {
  if (sub == null) return openLayerStackItem(key);
  _cardFolded = false;
  const ok = await selectSidebarRow(key, sub);
  scrollCardIntoView();
  return ok;
}
/** The board's tap on a main-view row (owner 2026-12-21: "if I tap a brick layer, the phone shows the brick view and its
 *  settings"), and the sidebar card's "Edit in 2D": the 2D editor opens on the row's own tab (its `stackTab`, an
 *  EDITOR_TABS id) through the editor's own door (openEditorTab: the loading card first, as every open), then the row is
 *  selected as the editor's own list selects it (selectEditorRow). The editor already up: only the selection. A row whose
 *  tab EDITOR_TABS does not declare: its card opens instead (openStackRow) -- every row has a tab today (Wood frame:
 *  'frame', Mesh: 'stl'). */
export async function openStackRowInEditor(key, sub = null) {
  const fixed = STACK_FIXED_ROWS.find((f) => f.key === key);
  const item = fixed ? null : stackItems().find((i) => i.key === key) || sidebarRowOf(key);
  const tab = fixed ? fixed.stackTab : item && FEATURE_TYPES[item.type].stackTab;
  const tabs = await loadTabs();
  if (!tab || !tabs.EDITOR_TABS.some((t) => t.id === tab)) return openStackRow(key, sub);
  if (!editorUp()) await openEditorTab(tab);
  return selectEditorRow(key, sub);
}
/** The viewport's [2D] (main/view-mode-toggle.js; bricks UI review B2, 2026-12-26: Brick frame picked in the main app, then
 *  2D -- the editor highlighted Wall, the drawing's SAVED active layer, on the last tab, the Vector one): the editor opens on
 *  the MAIN app's selected row, its tab and its layer, through openStackRowInEditor. null = no feature row to open on (no
 *  stack on screen, the Thicken line, or only the default Wood frame row of an empty board): the caller's own tab. */
export function openEditorOnSelection() {
  if (!byId(STACK_VIEWS.sidebar.list)) return null;
  const sel = sidebarSelection();
  if (!sel.key || sel.key === THICKEN_LINE_KEY || (isFixedKey(sel.key) && _side.key !== sel.key)) return null;
  const item = sel.sub == null && !isFixedKey(sel.key) ? stackItems().find((i) => i.key === sel.key) : null;
  const sub = item && FEATURE_TYPES[item.type].cardEditsActiveSub ? activeSubOf(item) ?? null : sel.sub;
  return openStackRowInEditor(sel.key, sub);
}
/** The row the user picked in the sidebar (a feature, a fixed row, the Thicken line), or null before any pick this
 *  session: the default selection (sidebarSelection) is shown but nobody chose it, so the ESP board's "a card newly
 *  opened" (esp-panel.js followCard) and its list's selected row start empty as before. */
export function openStackKey() {
  if (!_side.key) return null;
  if (!byId(STACK_VIEWS.sidebar.list)) return _side.key;
  return sidebarSelection().key;
}
/** The card's head tapped: its body folds / unfolds (a Mesh: its panel's open card follows, syncStlOpen); a feature card's
 *  LAYER section head (`layer`): that section's. */
function toggleCardFold(layer = false) {
  if (layer) _layerFolded = !_layerFolded; else _cardFolded = !_cardFolded;
  refreshLayerStack();
}
/** The card's Stamp box: the row's own 3D switch (cardSpec stamp), written through its own path, then the list re-reads. */
function setCardStamp(on) {
  const rows = viewItems(STACK_VIEWS.sidebar);
  const spec = cardSpec(sidebarSelection(rows), rows);
  if (!spec || !spec.stamp || stampNow(spec) === !!on) return null;
  let r;
  if (spec.stamp.kind === 'entry') { const s = rowSubject(spec.item, spec.sub); const m = rowMenuItems(s).find((x) => x.id === 'stamp'); r = m && m.run(s); }
  else r = FEATURE_TYPES[spec.type].enabled.set(spec.item, !!on);
  return Promise.resolve(r).then(() => refreshLayerStack());
}

// ── drag a row (ROW_DRAG) ─────────────────────────────────────────────────────────────────────────────────────────────
const AUTOSCROLL = Object.freeze({ edgePx: 40, stepPx: 12 });
function scrollParent(node) {
  // from the list itself: the editor's list scrolls on its own (past EDITOR_STACK_LAYOUTS' rows); the sidebar's has no box
  for (let n = node; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}
function paintSides(listEl) {
  let zone = STACK_ZONES[0]; // above every line (STACK_DISPLAY): top-only detail
  for (const c of listEl.children) {
    const L = lineOf(c.dataset.stackKey);
    if (L) { zone = L.below; continue; }
    if (c.dataset.stackKey) { c.classList.toggle('layer-card-after', zone === 'afterBack'); c.classList.toggle('layer-card-back', zone === 'onBack'); }
  }
}
/** The stack's keys in STAMP ORDER (stamped first first, the Thicken line between the sides), read from a list on screen:
 *  its rows bottom to top (STACK_DISPLAY: the display is the stamp order reversed). */
export const stackSequence = (listEl = byId('layerStackList')) => (listEl ? [...listEl.children]
  .flatMap((c) => (c.dataset.stackMembers ? c.dataset.stackMembers.split('|') : [c.dataset.stackKey])).filter(Boolean).reverse() : []);

/** What starts a row's drag (Fred 2026-11-30, "Remove hamburger and allow dragging from anywhere"; it reverses 2026-11-23's
 *  "cards move ONLY by the ≡ handle"): a press anywhere on a draggable row's HEAD (.layer-card-drag) except its controls
 *  (`not`), then
 *    mouse / pen  a move past its click threshold (editor/editor-input.js clickThresholdPx): a still press stays a click
 *                 (select / open, as before)
 *    touch        a long-press of `holdMs` (the editor context menu's hold, MULTISELECT_HOLD_MS) without moving past the
 *                 finger's threshold: a plain swipe keeps scrolling the list / the sidebar; a short tap selects / opens
 *  The Thicken line keeps its own ≡ handle (a press on it drags at once, as before); the fixed rows never drag. */
export const ROW_DRAG = Object.freeze({
  not: '.ed-stack-eye, .ed-stack-tog, .ed-stack-more, .ed-stack-caret, .layer-card-fold, .layer-card-enable, .layer-card-del, .ed-stack-rename, input, select, textarea',
  holdMs: MULTISELECT_HOLD_MS,
});
/** An input event stamped before `at` (performance.now's clock, which event timeStamps share): it happened before then. */
const heldBefore = (ev, at) => !!at && Number.isFinite(ev.timeStamp) && ev.timeStamp > 0 && ev.timeStamp < at;
let _swallowClick = false; // the click a drag's release makes is not a tap (it would select / open the dropped row)
/** ONE press reader for the lists' gestures (ROW_DRAG): after a press,
 *    onMove(ev, held)     the pointer moved past its input's click threshold (once; the press ends there)
 *    onHeld(ev)           a FINGER stayed within it for `holdMs` (false = the press ends there); while held the page does
 *                         not scroll under it and the browser's own long-press menu stays shut
 *    onRelease(ev, held)  the pointer lifted without moving
 *    onEnd()              the press is over, whichever way
 *  An event stamped BEFORE the hold fired (heldBefore) happened before it -- a busy page runs the hold's timer late, behind
 *  the swipe's queued moves (matrix layers, batch-1228c): that move is a swipe, that release a tap, whatever ran first. */
function pressHold(e, { onMove = null, onHeld = null, onRelease = null, onEnd = null } = {}) {
  const doc = e.target.ownerDocument, pointerId = e.pointerId, x0 = e.clientX, y0 = e.clientY;
  const slop = inputProfileFor(e.pointerType).clickThresholdPx;
  let last = e, timer = null, held = false, heldAt = 0;
  const heldBy = (ev) => held && !heldBefore(ev, heldAt);
  const still = (ev) => { if (ev.cancelable) ev.preventDefault(); };
  const quit = () => {
    clearTimeout(timer);
    doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', up); doc.removeEventListener('pointercancel', quit);
    doc.removeEventListener('touchmove', still); doc.removeEventListener('contextmenu', still);
    if (onEnd) onEnd();
  };
  const move = (ev) => {
    if (ev.pointerId !== pointerId) return;
    last = ev;
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) <= slop) return;
    quit();
    if (onMove) onMove(ev, heldBy(ev));
  };
  const up = (ev) => {
    if (ev.pointerId !== pointerId) return;
    quit();
    if (onRelease) onRelease(ev.clientX || ev.clientY ? ev : last, heldBy(ev));
  };
  doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', up); doc.addEventListener('pointercancel', quit);
  if (e.pointerType === 'touch') {
    timer = setTimeout(() => {
      held = true; heldAt = performance.now();
      doc.addEventListener('touchmove', still, { passive: false }); doc.addEventListener('contextmenu', still);
      if (onHeld && onHeld(last, heldAt) === false) quit();
    }, ROW_DRAG.holdMs);
  }
  return quit;
}
/** A press on a row (both lists pass `onHold`: owner 2026-12-23, "a right click or hold touch should show all of these";
 *  the sidebar since its mock the same day). Touch: a hold that does not move arms the row (is-held); released there =
 *  `onHold(pick, event)` (the row's menu); a held finger that then moves drags (a draggable row) -- the hold's menu
 *  cancelled; a finger that moves BEFORE its hold is a swipe (the list scrolls), as before. Any row with a pick button holds
 *  (a layer row too, which does not drag). No `onHold`: a hold starts the drag at once. A mouse drags once it moves. */
function armRowDrag(e, { onHold = null } = {}) {
  if (_drag || (e.button !== undefined && e.button !== 0)) return;
  const handle = e.target.closest('.layer-card-handle'); // the Thicken line's own handle: at once, as before
  if (handle) { startDrag(e, handle); return; }
  const head = e.target.closest('.layer-card-drag');
  const card = head && head.parentElement;
  const off = !!e.target.closest(ROW_DRAG.not);
  const draggable = !!card && !!card.dataset.stackKey && !off && !card.closest('.ed-stack.is-folded');
  const touch = e.pointerType === 'touch';
  const holdRow = onHold && touch && !off ? e.target.closest('.ed-stack-sub, .layer-card-head') : null;
  const holdPick = holdRow ? holdRow.querySelector('[data-ed-select]') : null;
  if (!draggable && !holdPick) return;
  pressHold(e, {
    onMove: (ev, held) => { if (draggable && (!touch || held)) startDrag(ev, head, { now: true }); },
    onHeld: (ev, heldAt) => {
      if (!holdPick) { if (draggable && head.isConnected) startDrag(ev, head, { heldAt }); return false; } // the sidebar: the hold drags
      holdRow.classList.add('is-held');
      return true;
    },
    onRelease: (ev, held) => {
      if (!held || !holdPick) return;
      _swallowClick = true; setTimeout(() => { _swallowClick = false; }, 400); // a hold is never a tap
      onHold(holdPick, ev);
    },
    onEnd: () => { if (holdRow) holdRow.classList.remove('is-held'); },
  });
}
/** A finger held on the list's title bar or its empty area (not a row, not a button): the list's own menu (its style). */
function armListHold(e) {
  if (e.pointerType !== 'touch' || rowPickOf(e.target) || e.target.closest('button, input, select, textarea, a, .ed-stack-list > *')) return;
  pressHold(e, { onRelease: (ev, held) => {
    if (!held) return;
    _swallowClick = true; setTimeout(() => { _swallowClick = false; }, 400); // a hold is never a tap (the title's fold)
    openListMenu(ev);
  } });
}

function startDrag(e, handle, { now = false, heldAt = 0 } = {}) {
  // only a PRESS says which button (a pointermove's is -1: measured in Chrome -- a mouse drag from the row never started)
  if (e.type === 'pointerdown' && e.button !== undefined && e.button !== 0) return;
  const card = handle.closest('[data-stack-key]');
  const listEl = card && card.parentElement;
  if (!card || !listEl) return;
  e.preventDefault();
  e.stopPropagation();
  const pointerId = e.pointerId;
  try { handle.setPointerCapture(pointerId); } catch (_) { /* a synthetic event may not capture */ }
  const start = stackSequence(listEl);
  const scroller = scrollParent(listEl);
  _drag = { card, pointerId };
  card.classList.add('dragging');
  // a finger's drag: the page must not scroll (nor open its long-press menu) under it
  const still = (ev) => { if (ev.cancelable) ev.preventDefault(); };
  const x0 = e.clientX, y0 = e.clientY, slop = heldAt ? inputProfileFor(e.pointerType).clickThresholdPx : 0;
  const move = (ev) => {
    if (ev.pointerId !== pointerId) return;
    // a drag a hold started: a move past the finger's threshold stamped before the hold fired was the swipe (pressHold)
    if (heldAt && heldBefore(ev, heldAt)) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > slop) cancel(ev); return; }
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      if (ev.clientY < r.top + AUTOSCROLL.edgePx) scroller.scrollTop -= AUTOSCROLL.stepPx;
      else if (ev.clientY > r.bottom - AUTOSCROLL.edgePx) scroller.scrollTop += AUTOSCROLL.stepPx;
    }
    // the rows in their columns (main/multi-column.js: the sidebar may flow the list into several): the pointer's column,
    // then the first row below its middle there (one column = the plain top-to-bottom rule)
    const rows = [...listEl.children].filter((c) => c === card || c.dataset.stackKey).map((c) => ({ c, r: c.getBoundingClientRect() }))
      .filter((x) => x.c === card || x.r.width > 0 || x.r.height > 0); // a row not on screen has no place
    const at = flowIndexAt(rows.map((x) => x.r), ev.clientX, ev.clientY, rows.findIndex((x) => x.c === card));
    const before = at < 0 ? null : rows[at].c;
    // past the last row: the end of the list (the fixed rows sit on TOP, STACK_DISPLAY: a row never passes above them -- the
    // loop above only ever lands a card before a draggable row)
    if (before !== card.nextElementSibling && before !== card) { listEl.insertBefore(card, before); paintSides(listEl); }
  };
  // the moves / the release are read on the DOCUMENT: the card moves in the list while it is dragged, and a moved element
  // loses its pointer capture (measured in Chrome: the release then never reached the handle and the drop was lost)
  const doc = handle.ownerDocument;
  const finish = () => {
    doc.removeEventListener('pointermove', move);
    doc.removeEventListener('pointerup', up);
    doc.removeEventListener('pointercancel', cancel);
    doc.removeEventListener('touchmove', still);
    doc.removeEventListener('contextmenu', still);
    try { handle.releasePointerCapture(pointerId); } catch (_) { /* see setPointerCapture */ }
    card.classList.remove('dragging');
    _drag = null;
    _lastSig = null; // the cards were moved by hand: the next refresh rebuilds them in the stack's order
  };
  const up = (ev) => {
    if (ev.pointerId !== pointerId) return;
    const seq = stackSequence(listEl);
    _swallowClick = true; setTimeout(() => { _swallowClick = false; }, 0); // this release's own click (same input event)
    finish();
    if (seq.join('|') === start.join('|')) { refreshLayerStack(); return; }
    applyStackDrop(seq);
  };
  const cancel = (ev) => { if (ev.pointerId !== pointerId) return; finish(); refreshLayerStack(); };
  doc.addEventListener('pointermove', move);
  doc.addEventListener('pointerup', up);
  doc.addEventListener('pointercancel', cancel);
  doc.addEventListener('touchmove', still, { passive: false });
  doc.addEventListener('contextmenu', still);
  if (now) move(e); // a mouse drag starts on the move that passed the threshold: that move already moves the row
}
/** A list's capture-phase click: the click a drag's release makes never selects / opens. */
const swallowDragClick = (e) => { if (_swallowClick) { _swallowClick = false; e.stopPropagation(); e.preventDefault(); } };

// ── + Add feature ──────────────────────────────────────────────────────────────────────────────────────────────────
/** '+ Add feature': the type's own create path, then the new feature lands just above the Thicken line with its card open. */
export async function addStackFeature(type) {
  const T = FEATURE_TYPES[type];
  if (!T) return null;
  const before = new Set(stackItems().map((i) => i.key));
  const key = await T.add();
  if (!key) { refreshLayerStack(); return null; }
  if (!before.has(key)) landAboveLine(key); // a feature already on the board (a Brick region added back) keeps its place
  return openLayerStackItem(key) ? key : null;
}

/** '＋ Layer' (the editor tree's Properties, PROPS_EXTRA addLayer -- owner 2026-12-23; Pixel's '＋ Paint layer', main/height-panel.js addPaintLayer): a
 *  new inner layer in the SELECTED Vector, just above its selected inner layer, named 'Layer N', the new drawing target --
 *  editor/layers.js addInnerLayer, ONE undo step -- behind the remask's card, as '+ Add feature' > Vector. Its row shows
 *  selected in both stacks (the feature folds open on it: openForSub). null = no Vector selected (nothing is added). */
export async function addVectorLayer() {
  const ed = editor();
  const sel = ed ? edLayers().find((l) => l && String(l.id) === getActiveLayer(ed)) : null;
  const item = sel && stackItems().find((i) => i.key === editorLayerKey(sel));
  if (!item || item.type !== 'draw') return null;
  const made = await withLoadingStageShownFirst('heightMask', () => addInnerLayer(ed, sel.id));
  refreshLayerStack();
  return made || null;
}

/** Where the '+ Add feature' picker is (Fred 2026-11-23: the sidebar's Features branch, and the editor's tab row "with the same
 *  modal"): the same FEATURE_ADD_TYPES tiles, the same mountIconGrid call, the same pickAddType. `ids` = its tiles' prefix and
 *  its picker's ids; `inEditor` = the editor stays open and then shows the new layer's tab. */
export const ADD_PICKERS = Object.freeze([
  Object.freeze({ grid: 'layerStackAddGrid', prefix: 'layerStackAdd_', label: '＋ Add feature', ids: Object.freeze({ wrap: 'layerStackAdd', chip: 'layerStackAddBtn' }), inEditor: false }),
  // the editor stack's head (Fred 2026-11-23: '+ Add feature' in the editor with the same picker)
  // its title line's blue + (owner 2026-12-23: "can the plus be a hover menu with the features to choose"): the same tiles
  // as a MENU (icon + label rows, FEATURE_ADD_TYPES order), opened by a mouse's hover or a click, a finger's tap.
  // heading: the menu's first line, a label, not an item (owner 2026-12-24, his phone shot: "Feature" over the menu -- the + adds
  // a FEATURE, the bar's file-plus a layer); the sidebar's tile picker has none (its chip already says '＋ Add feature')
  Object.freeze({ grid: 'editorLayerStackAddGrid', prefix: 'editorLayerStackAdd_', label: '＋ Add feature', ids: Object.freeze({ wrap: 'editorLayerStackAdd', chip: 'editorLayerStackAddBtn' }), inEditor: true,
    menu: true, hover: Object.freeze({ openMs: 150, closeMs: 250 }), heading: 'Feature' }),
]);

/** A picker's tile picked: THE add (addStackFeature); from the editor, the new layer's row is then selected (the editor stays
 *  open and shows its type's tools; the new Draw / Lattice layer is already the active one, a new patch the active patch). */
export async function pickAddType(type, picker = ADD_PICKERS[0]) {
  const key = await addStackFeature(type);
  if (picker.inEditor && key && editorUp()) await selectEditorRow(key);
  return key;
}

// ── the EDITOR view (Fred 2026-11-23) ──────────────────────────────────────────────────────────────────────────────
/** The stack's views: ONE data (stackItems), ONE row (stackCard), ONE drag, ONE stylesheet (styles/editor.css, the list
 *  styles); what differs per view is declared here. Since the owner's mock of 2026-12-23 ("Great"; 2026-12-24: "integrate
 *  the frame we made in 2D editor") the SIDEBAR is a variant of the editor's list -- the same frame, rows and look:
 *    sidebar  tap = the row is SELECTED; its settings card shows UNDER the list (fields 'cardBelow': the main sidebar has no
 *             panel below the list of its own); no rename or add-layer there (menuOmit: the editor's); Delete is in its row menu (owner 2026-12-27)
 *    editor   tap = the row is SELECTED: the editor shows that feature's tools + settings (its fields among them) below
 *             the list; the row itself has no body (owner 2026-11-28)
 *  Both: the fixed rows on top (STACK_FIXED_ROWS), the inner layers as indented fold-open rows (FEATURE_TYPES subRows), the
 *  Thicken line a striped row inside the list, the row menu on a right-click / a hold (EDITOR_TREE menu).
 *    rowId(key, sub)  a row's / an inner row's button id (the matrix and the tests pick rows by it)
 *    pane             the list's box (.ed-stack: its data-list-style / data-layout carry the look)
 *    cardClass        the view's card classes;  fixedClass  a fixed row's
 *    fields           'cardBelow': the SELECTED row's card (its summary, its fields FEATURE_CARD_ROWS, its HOSTED blocks,
 *                     its "Edit in 2D" link) is built in `card`, under the list frame, never inside it; null: no card (the
 *                     editor: its panels below the list hold the fields)
 *    card             the element the selected row's card is built in (fields 'cardBelow')
 *    cardLook         the selected row's card's own classes: the sidebar's 'layer-card-attached' -- the card hangs from the
 *                     list frame (inside its pane, right under the list: one box, one border, its head the selected row's
 *                     colour; styles/editor.css), the settings OF the selected row, not a section of its own (Fred
 *                     2026-12-25, main sidebar only). null: no card (the editor: its panels hold the fields)
 *    chevron          'innerFold' (both): it folds the feature's inner layers (_subsOpen, per view)
 *    innerRows        the feature's inner layers show as indented rows; an inner row tap selects it (its type's pick)
 *    select           the view highlights the SELECTED row (is-selected / aria-pressed)
 *    enableBox        the header's Stamp box on the row (none: the sidebar's card head holds Stamp, the editor's Properties)
 *    controls         'eye': the eye on each row and inner row (rowControls); the same EDITOR_ROW_EYE in both views
 *    eyeId(key, sub)  a row's eye button id (each view its own: both lists are in the page at once)
 *    memberToggles    the EDITOR_ROW_MENU `row` entries a GROUP's layer row shows beside its eye (none in either view now:
 *                     the sidebar's Stamp moved to its card head with the mock)
 *    rowToggles       the EDITOR_ROW_MENU `row` entries EVERY row shows after its eye, one column each -- a column may list several
 *                     entries that never apply to the same row (a Plot pen's Show pen width shares Colour's / Lock's column)
 *                     (the editor: Lock, owner 2026-12-23 "the eye and
 *                     the lock on each row"; the sidebar: Stamp, Colour, Fred 2026-12-26 "in main it's better on every feature or layer")
 *    menuOmit         the EDITOR_TREE menu entries the view's row menu leaves out (the sidebar: rename / add-layer
 *                     stay in the editor, owner's mock 2026-12-23; Delete is back in the sidebar, owner 2026-12-27)
 *    listStyle        the list's look (core/layer-list-style.js id); null = the user's choice (the editor). The sidebar
 *                     is always 'compact' (it shows no previews)
 *    thumbs           each row has its PREVIEW slot (rowThumbnail) before its type icon: the editor (the 'previews' list
 *                     style shows it, core/layer-list-style.js); the sidebar none
 *    tree             the rows are EDITOR_TREE's (editorTreeItems: a generated Lattice ONE feature, its kind layers its
 *                     layer rows) -- display only: the stack's items, keys, order and placements are what they were; a
 *                     drop moves a group's keys together (stackSequence). Both views
 *    unfoldMark       the trailing ▾ a folded list shows (none: the phone's folded tree is its one path row now)
 *    rowTapOpens      a tap on a row that HAS layer rows (a feature's head: anywhere but its eye, toggles, handle or
 *                     chevron, which keep their own action) selects it AND OPENS its layer rows when they are folded; a
 *                     row tap never folds anything -- only the chevron folds / opens (toggleSubs) --, and the other features
 *                     keep their own state (Fred 2026-12-28, "Deal with the collapse for feature list too, if selecting
 *                     collapse them still": a tap on an open feature folded it). Both lists. History: Fred 2026-12-25
 *                     ("Clicking a feature or layer should expand, not only clicking the chevron") made the editor's row tap
 *                     FLIP the fold; Fred 2026-12-26 (the layer-card redesign) kept the sidebar's row tap select-only. A
 *                     layer row has no layer rows: it only selects
 *    title            the list's own title word on its head line: { id, shown }. The editor shows "Layers"; the sidebar
 *                     shows none -- its FEATURES branch heading sits right above and names it (Fred 2026-12-25, "Tighten
 *                     the space here": "FEATURES" then "Features 1" read twice); its head line keeps the count and the + */
const safeId = (v) => String(v).replace(/[^A-Za-z0-9_-]/g, '_');
export const STACK_VIEWS = Object.freeze({
  sidebar: Object.freeze({ id: 'sidebar', list: 'layerStackList', pane: 'layerStackPane', tap: 'select',
    rowId: (key, sub = null) => (sub == null ? cardNameId(key) : `layerCardSub_${safeId(key)}__${safeId(sub)}`),
    eyeId: (key, sub = null) => `layerCardEye_${safeId(key)}${sub != null ? `__${safeId(sub)}` : ''}`, memberToggles: null, rowToggles: Object.freeze(['stamp', Object.freeze(['colour', 'penWidth'])]), thumbs: false, tree: true,
    cardClass: Object.freeze(['ed-stack-card']), fixedClass: 'ed-stack-fixed', fields: 'cardBelow', card: 'layerStackCard', chevron: 'innerFold', innerRows: true, select: true,
    enableBox: false, controls: 'eye', menuOmit: Object.freeze(['rename', 'addLayer']), listStyle: 'compact', unfoldMark: false,
    title: Object.freeze({ id: 'layerStackTitle', shown: false }), cardLook: Object.freeze(['layer-card-attached']), rowTapOpens: true }),
  editor: Object.freeze({ id: 'editor', list: 'editorLayerStackList', pane: 'editorLayerStack', tap: 'select',
    rowId: (key, sub = null) => edRowId(key, sub),
    eyeId: (key, sub = null) => `edStackEye_${edRowId(key, sub).slice('edStackRow_'.length)}`, memberToggles: null, rowToggles: Object.freeze([Object.freeze(['lock', 'penWidth'])]), thumbs: true, tree: true,
    cardClass: Object.freeze(['ed-stack-card']), fixedClass: 'ed-stack-fixed', fields: null, card: null, chevron: 'innerFold', innerRows: true, select: true, enableBox: false, controls: 'eye',
    menuOmit: null, listStyle: null, unfoldMark: false, title: Object.freeze({ id: 'editorLayerStackTitle', shown: true }), cardLook: null, rowTapOpens: true }),
});
/** A row tap's open (STACK_VIEWS rowTapOpens): on a feature head that has a chevron (never one of its layer rows), what
 *  `after` must do once the tap's pick has run -- open its layer rows when they are still folded (the chevron's own
 *  toggleSubs). An open feature stays open; nothing else moves. Else a no-op. */
function rowTapOpen(V, target) {
  const none = { after: () => {} };
  if (!V.rowTapOpens || !target || !target.closest || target.closest('.ed-stack-sub, .layer-card-handle')) return none;
  const head = target.closest('.layer-card-head'), caret = head && head.querySelector(':scope > [data-ed-caret]');
  if (!caret) return none;
  const key = caret.dataset.edCaret;
  return { after: () => { if (!_subsOpen[V.id].has(key)) toggleSubs(V, key); } };
}
/** A view's own title word shown or not (STACK_VIEWS title). */
const syncViewTitle = (V) => { const t = V.title && byId(V.title.id); if (t) t.hidden = !V.title.shown; };
/** A view's rows: the stack's items, grouped by EDITOR_TREE when the view declares `tree`. */
const viewItems = (V, items = stackItems()) => (V.tree ? editorTreeItems(items) : items);
/** The sidebar row holding stack key `key` (a Lattice kind layer: its group's row), or null. */
const sidebarRowOf = (key, rows = viewItems(STACK_VIEWS.sidebar)) => rows.find((i) => i.key === key) || rows.find((i) => i.members && i.members.includes(key)) || null;
/** The fixed rows, on TOP of both stacks (STACK_DISPLAY fixedRows): never dragged, never removed, no lock icon and no
 *  'locked' word (Fred 2026-11-27: the gap and the missing drag handle say it). The Wood frame: the board's wood frame,
 *  its editor tab 'frame' (the editor selects it; the sidebar card's door opens it). */
export const STACK_FIXED_ROWS = Object.freeze([
  Object.freeze({ key: 'frame', theme: 'frame', icon: SECTION_ICONS.frame, name: () => FRAME_LABELS.wood, stackTab: 'frame', editorTab: 'frame', tabLabel: FRAME_LABELS.wood }),
]);
const isFixedKey = (key) => STACK_FIXED_ROWS.some((f) => f.key === key);
/** The fixed rows as stack rows; the last one carries the gap to the draggable rows. */
const fixedItems = () => STACK_FIXED_ROWS.map((f, i) => ({ ...fixedItem(f), gap: i === STACK_FIXED_ROWS.length - 1 }));
/** Per view (STACK_VIEWS innerRows): the features whose inner rows are folded open, and the inner layer that last opened
 *  each one. A NEW selected inner layer opens its feature ONCE so it shows; every redraw used to re-open it, so the chevron
 *  could never fold a row holding the selected layer (Fred 2026-11-27: "thats confusing"). Each view's own selection
 *  (editorSelection / sidebarSelection). */
const _subsOpen = { editor: new Set(), sidebar: new Set() };
const _subSeen = { sidebar: new Map(), editor: new Map() };
function openForSub(V, key, sub) {
  const seen = _subSeen[V.id];
  if (sub == null) { seen.delete(key); return; }
  if (seen.get(key) !== String(sub)) { _subsOpen[V.id].add(key); seen.set(key, String(sub)); }
}
/** Per breakpoint (Fred 2026-11-24: "think mobile and desktop"), first match wins -- ONE component, its arrangement declared:
 *    fold     the list folds to its title line, which then names the selection "Feature › Layer" (EDITOR_TREE path; both
 *             layouts, owner 2026-12-23: "Desktop: the same title line"). It folds ONLY by the user's own action ("I'd
 *             prefer a conscious collapse"): the title line's chevron or its word Layers, or its separator dragged all the
 *             way up (EDITOR_LIST_SPLIT). A pick, a tool, the
 *             canvas, opening the editor or switching feature leave it as the user left it (EDITOR_LIST_FOLD)
 *    maxRows  the rows the tree's box is tall until the user drags its separator (EDITOR_LIST_SPLIT): a FIXED height, so
 *             a chevron / a pick never moves the panels below
 *    startFolded  the list's state until the user folds / opens it (then his choice, EDITOR_LIST_FOLD): the phone starts
 *             folded (its drawer's peek keeps Generate in view: the brick matrix's Peek rows), the desktop open
 *  phone      the editor's drawer (editor/breakpoints.js: below 768 px, or a phone held sideways): the drawer is the only
 *             panel -> fold
 *  desktop    the right-hand column (Fred 2026-11-24: from 768 px -- a tablet, a narrow window, a desktop): open, 6 rows */
export const EDITOR_STACK_LAYOUTS = Object.freeze([
  Object.freeze({ id: 'phone', query: `${EDITOR_MOBILE_QUERY}, ${EDITOR_LANDSCAPE_PHONE_QUERY}`, fold: true, maxRows: 5, startFolded: true }),
  Object.freeze({ id: 'desktop', query: null, fold: true, maxRows: 6, startFolded: false }),
]);
/**
 * THE EDITOR TREE (owner 2026-12-23, the 2D editor redesign step 1; decided, not to re-open): the editor's list is a plain
 * "Layers" box for every feature type, a TREE of feature > layer -- TWO levels only. A shape is never a row (the owner: "Its
 * not necessary to go to the shape since we can manipulate individually still"): shapes stay picked on the canvas.
 *   title    the box's heading
 *   groups   features the tree shows as ONE row though the stack holds several (DISPLAY only: stackItems, the stored
 *            order, every key and every placement are what they were; a drop moves the group's keys together,
 *            stackSequence). A generated Lattice: its kind layers (Rails, Ties, Nodes, a Shape Lattice's Contour) are the
 *            LAYERS of one "Lattice" feature, grouped by their pattern's owner (editor/layers.js latticeOwnerLayer).
 *            ownerOf(item, layers) = the group's owner record (null: not grouped); name(n) = the n-th group's name
 * The row actions (EDITOR_ROW_MENU + PROPS_EXTRA: ONE table) are read THREE ways (owner 2026-12-23, "these should be 4 small
 * icon button ... layer name doesnt need to be there", then "half and half which would benefit from being in the line", then
 * "a right click or hold touch should show all of these too"):
 *   on the ROW   STACK_VIEWS editor rowToggles: the entries shown on every tree row beside its eye (Lock)
 *   props        the icon bar under the tree (#editorLayerProps, OUTSIDE the list: a list refresh never wipes it), for the
 *                SELECTED row: one small icon-only button per entry in `order` that applies (no Name box: a click on the
 *                selected row's NAME renames it in place, file-manager style -- beginRowRename); the selected row's
 *                settings panels follow below (#editorDrawerBody, EDITOR_PANEL_SCOPES)
 *   menu         a right-click (mouse) or a hold (touch) on a row: every entry in `order` that applies, label + icon
 *                (openRowMenu: the editor's own context-menu popover)
 *            Move up / Move down stay for a Vector's / a Pixel's LAYER rows: those rows do not drag in the tree (measured
 *            2026-12-23, tools/repro/editor_tree_probe.mjs props-drag: only the feature rows drag)
 *   path     the TITLE LINE (owner 2026-12-23, his collapse mockup: "Good"): `toggle` the chevron (it and the word
 *            Layers fold / unfold the list), `text` the selection the folded line names: the feature, `sep`, the layer
 */
export const EDITOR_TREE = Object.freeze({
  title: 'Layers',
  groups: Object.freeze([
    Object.freeze({ type: 'lattice', ownerOf: (item, layers) => (isLatticeLayer(layers, item.ref.id) ? latticeOwnerLayer(layers, item.ref.id) : null), name: (n) => `Lattice ${n}` }),
  ]),
  props: Object.freeze({ id: 'editorLayerProps', order: Object.freeze(['addLayer', 'stamp', 'colour', 'up', 'down', 'delete']) }),
  menu: Object.freeze({ order: Object.freeze(['rename', 'editText', 'iconLibrary', 'stamp', 'colour', 'addLayer', 'lock', 'penWidth', 'up', 'down', 'toFeature', 'download', 'delete']) }),
  path: Object.freeze({ text: 'editorLayerStackPathText', toggle: 'editorLayerStackPathToggle', sep: '›' }),
});
// (THE FEATURE ROW ICONS, once TREE_FEATURE_ICONS here, are main/feature-icons.js FEATURE_ICONS: the owner's picked set from
// his icon library, 2026-12-23, read by both lists' rows, the '+ Add feature' tiles and the feature panels' titles)
/** A row's PREVIEW for the 'previews' list style (core/layer-list-style.js): a LAYER row (`row`: its subRows entry) whose
 *  kind's Previews rule is 'thumbnail' (LAYER_CHIPS) shows its own content (THUMBNAIL_OF), null when it has none (its
 *  slot then stays empty: "thumbnails or nothing"). A FEATURE row (`sub` null) whose type declares previews 'layers'
 *  (FEATURE_TYPES): its shown layers' pictures stacked (featureThumbnail; `subs` its subRows when the caller has them); any
 *  other (a Mesh, the Wood frame): null (its slot's checkerboard). Made only while the list shows the Previews style (the
 *  Compact one never pays for them). Returns an element (an svg, a canvas). */
export function rowThumbnail(item, sub = null, row = null, subs = null) {
  if (layerListStyle() !== 'previews') return null;
  if (sub == null) return featureThumbnail(item, subs);
  if (!row) return null;
  const rule = row.chip && LAYER_CHIPS[row.chip];
  return rule && rule.previews === 'thumbnail' && THUMBNAIL_OF[row.chip] ? THUMBNAIL_OF[row.chip]([row]) : null;
}
/** Shown by its eye (EDITOR_ROW_EYE; a row without an eye: shown): row `sub` of `item`, or (sub null) the feature itself. */
const eyeShows = (item, sub = null) => { const s = rowSubject(item, sub), eye = s && EDITOR_ROW_EYE[s.kind]; return !eye || !!eye.get(s); };
/** A feature's picture (FEATURE_TYPES previews 'layers'): its subRows the eye shows, bottom first, through their kind's
 *  THUMBNAIL_OF (a feature's layers are one kind of picture, drawings or rasters: the bottom one's maker draws them all),
 *  cached under the feature's own key; null when the feature (or every layer) is hidden or nothing draws. */
function featureThumbnail(item, subs = null) {
  const T = item && !item.fixed ? FEATURE_TYPES[item.type] : null;
  if (!T || T.previews !== 'layers' || !T.subRows) return null;
  const key = `feature:${item.key}`;
  const rows = eyeShows(item) ? (subs || T.subRows(item)).filter((r) => r.chip && LAYER_CHIPS[r.chip] && LAYER_CHIPS[r.chip].previews === 'thumbnail' && eyeShows(item, r.id)).reverse() : [];
  const make = rows.length ? THUMBNAIL_OF[rows[0].chip] : null;
  return make ? make(rows, key) : (drawingThumbnail(editor(), [], { key }), null); // (an empty one frees its old picture)
}
/** The preview slot of a row (the editor's tree): shown by the 'previews' style only (styles/editor.css). A layer row's slot
 *  and a feature row's that declares a picture (FEATURE_TYPES previews) show nothing when empty (no checkerboard). */
function thumbSlot(item, sub = null, row = null, subs = null) {
  const t = rowThumbnail(item, sub, row, subs);
  const kind = sub != null ? ' ed-stack-thumb-layer' : !item.fixed && FEATURE_TYPES[item.type] && FEATURE_TYPES[item.type].previews ? ' ed-stack-thumb-feature' : '';
  return el('span', { class: `ed-stack-thumb${kind}`, 'aria-hidden': 'true' }, t ? [t] : []);
}
/**
 * The panels FOLLOW THE TREE SELECTION (owner 2026-12-23): a feature row selected shows that feature's panels, a layer row
 * that layer's. Per editor tab (main/editor-tabs.js EDITOR_TABS id), the panel blocks (ids) that belong to ONE scope only:
 * `layer` blocks show only while a layer row is selected (a feature's own blocks show for both: the owner's mock keeps the
 * whole feature's settings under a selected layer). The selection is the one driver: selectEditorRow sets the scope with
 * the row, the tab follows the row's type (FEATURE_TYPES stackTab); the hidden tab strip and the Art tabs only carry it out.
 * Applied by ONE style element built from this table (scopeStyleText): a panel that rebuilds keeps its rule.
 * A tool's own settings (a TOOL_PANELS panel, a tool branch) are never scoped: they follow the armed tool.
 */
export const EDITOR_PANEL_SCOPES = Object.freeze({
  artwork: Object.freeze({ layer: Object.freeze(['drawBranch_stamp']) }),    // a Vector layer's own stamp settings
  // (a Lattice: its Stamp shows on every row since Fred 2026-12-25 -- the Lattice row's acts on the whole lattice; the rest of
  // its panels follow its REGION, FEATURE_PANEL_REGIONS below)
  height: Object.freeze({ layer: Object.freeze(['heightBranch_patch', 'heightBranch_feather']) }), // a paint layer's opacity / blend / mapping
});
/** New lattices are stamped (Fred 2026-12-25, item 6; NEW only: app-init.js MIGRATIONS 'lattice-new-stamped'). */
export const NEW_LATTICE_STAMPED = true;
/**
 * FEATURE PANEL REGIONS (Fred 2026-12-25: "Lattice = regions, not tools"; one generic table, feature type -> its editor panels
 * per region). A feature declared here has fixed REGIONS (its tree rows: the feature row + its layer rows); the row selected
 * picks the region, and the region picks the panels -- in BOTH lists:
 *   editor    the editor's panel blocks `${prefix}<group>` show only for their region (scopeStyleText, REGION_ATTR on
 *             #editorDrawerContent); `event` tells the editor which region is up (its region's own canvas action: the
 *             Lattice's draw tool / Contour handles, editor/lattice-side-column.js applyLatticeRegion)
 *   main app  the sidebar card MIRRORS the same panels as plain folding groups in the one card (`content`: the editor's own
 *             block, MOVED in and put back where it was -- one control per value, never a copy), then `actions` (its
 *             Regenerate); `edit2d` false: no "Edit in 2D" (everything is in the card)
 *   regionOf(item, sub)   the region of a row (sub: the layer row's id, null = the feature row)
 *   regions               region -> its groups, in order; groups: id -> { title(region), content, editorBranch, folded, tier }
 *                         (`folded`: the card group starts folded; none = open. `tier`: the card group's Easy-mode tier, main/
 *                         easy-mode.js -- 'full' = the whole group (head + body) in Full only; none = its content's own,
 *                         the Lattice's Ties / Nodes / Boundary / Outline Full, owner 2026-12-27)
 *   stamp                 the region's Stamp group: the whole feature on the feature row, else "Same as <feature> / Own
 *                         setting" (core/stamp/target.js latticeStampTarget; the editor carries the scope: ed._latticeStampScope)
 *   optional:  stampScope(region) (a type whose Stamp follows its region) · leads: region -> block ids shown above the groups
 *  The main app's card (CARD_SCOPES): the feature block mirrors the FEATURE row's region, the layer section its layer row's
 */
const regionWord = (r) => r[0].toUpperCase() + r.slice(1);
export const FEATURE_PANEL_REGIONS = Object.freeze({
  lattice: Object.freeze({
    tab: 'lattice', prefix: 'latticeBranch_', event: 'editorLatticeRegionChanged', edit2d: false,
    regionOf: (item, sub) => (sub == null ? 'lattice' : latticeKindOf(item.ref, sub) || 'lattice'),
    stampScope: (region) => (region === 'lattice' ? 'lattice' : 'region'),
    regions: Object.freeze({
      // + its Boundary: what the lattice fills (Board / Shape / Frame) -- a Board lattice has no Contour row to pick it from
      lattice: Object.freeze(['stamp', 'look', 'contour']),
      rails: Object.freeze(['rails', 'stamp']),
      ties: Object.freeze(['ties', 'stamp']),
      nodes: Object.freeze(['nodes', 'stamp']),
      contour: Object.freeze(['contour', 'outline', 'stamp']),
    }),
    groups: Object.freeze({
      stamp: Object.freeze({ title: (r) => (r === 'lattice' ? 'Stamp · whole lattice' : `Stamp · ${regionWord(r)}`), content: 'stampLayerSettings', editorBranch: null }),
      lattice: Object.freeze({ title: () => 'Lattice', content: 'shapeSec_lattice', editorBranch: 'lattice' }),
      look: Object.freeze({ title: () => 'Look', content: 'shapeSec_look', editorBranch: 'look' }),
      rails: Object.freeze({ title: () => 'Rails', content: 'shapeSec_rails', editorBranch: 'rails' }),
      ties: Object.freeze({ title: () => 'Ties', content: 'shapeSec_ties', editorBranch: 'ties', tier: 'full' }),
      nodes: Object.freeze({ title: () => 'Nodes', content: 'shapeSec_nodes', editorBranch: 'nodes', tier: 'full' }),
      contour: Object.freeze({ title: () => 'Boundary', content: 'shapeSec_contour', editorBranch: 'contour', tier: 'full' }),
      outline: Object.freeze({ title: () => 'Outline', content: 'shapeSec_outline', editorBranch: 'outline', tier: 'full' }),
    }),
    // the editor's Lattice row also shows its Lattice branch (what each row changes); the card's head names the row instead
    editorOnly: Object.freeze({ lattice: Object.freeze(['lattice']) }),
    actions: Object.freeze(['shapeLatticeGenerate']),
    stampTitle: 'drawBranch_stamp_head',
    // the editor's order: the Stamp branch lives in the Draw tree, above the Lattice panel -- a region that lists its own
    // groups first (Rails / Ties / Nodes / Contour) moves that tree below them (CSS order: the panel is a flex column)
    stampTree: 'drawDrawerTree', footer: Object.freeze(['shapeLatticeUnprotectAll']),
  }),
  // Bricks (Fred 2026-12-25, "bricks = regions, not tools"): Wall / Frame / Strokes layer rows + the Bricks row (General); each
  // region's groups are its BRICK_TAB_SECTIONS sections (main/brick-tab-sections.js brickCardRegionTable: same fields, same
  // order); the editor shows them by its own region pick (main/brick-panel.js selectBrickRegion: no editorBranch here)
  brick: Object.freeze({
    tab: 'brick', prefix: 'brickSec_', edit2d: false,
    regionOf: (item, sub) => brickCardRegionOf(item, sub),
    ...brickCardRegionTable(),
    editorOnly: Object.freeze({}),
    // the lay notes ("no room for the wall", "Bands reduced": #brickLayWarnings) head the Wall / Frame cards -- in the brick
    // panel body they were hidden for a region row (ASUS matrix, lay group, on 95c2de6f). (The Strokes card's "All strokes"
    // line, brickElementLabel_brush, is the editor's only: the review dropped it from the card, 2026-12-26.)
    leads: Object.freeze({ wall: Object.freeze(['brickLayWarnings']), frame: Object.freeze(['brickLayWarnings']) }),
    actions: Object.freeze([]),
    // the main app's row tells the brick panel which region it edits (main/brick-panel.js initBrickPanel listens)
    event: 'brickCardRegionChanged',
  }),
});
/** The attribute the drawer content carries for FEATURE_PANEL_REGIONS: '<tab>:<region>' (its rules key on it). */
export const REGION_ATTR = 'data-ed-region';
/** The region of row (item, sub) when its type declares regions, else null. */
export function featureRegionOf(item, sub = null) {
  const R = item && !item.fixed ? FEATURE_PANEL_REGIONS[item.type] : null;
  return R ? R.regionOf(item, sub) : null;
}
/** Pure: the editor branches region `region` of `R` shows (its groups' editor branches + its editor-only ones). */
export const regionEditorBranches = (R, region) => [...(R.editorOnly[region] || []), ...R.regions[region].map((g) => R.groups[g].editorBranch).filter(Boolean)];
/** The attribute the drawer content carries for EDITOR_PANEL_SCOPES: '<tab>:<scope>' (its rules key on it). */
export const PANEL_SCOPE_ATTR = 'data-ed-scope';
export const panelScopeValue = (tab, scope) => `${tab}:${scope}`;
/** Pure: the CSS that hides each declared block outside its scope (EDITOR_PANEL_SCOPES). */
export function scopeStyleText(table = EDITOR_PANEL_SCOPES, regions = FEATURE_PANEL_REGIONS) {
  const out = [];
  for (const [tab, scopes] of Object.entries(table)) {
    for (const [scope, ids] of Object.entries(scopes)) {
      const other = scope === 'layer' ? 'feature' : 'layer';
      for (const id of ids) out.push(`#editorDrawerContent[${PANEL_SCOPE_ATTR}="${panelScopeValue(tab, other)}"] #${id} { display: none !important; }`);
    }
  }
  // FEATURE_PANEL_REGIONS: each region-owned branch hides while another region of its tab is up
  for (const R of Object.values(regions)) {
    const owned = new Set(Object.keys(R.regions).flatMap((r) => regionEditorBranches(R, r)));
    for (const b of owned) {
      const shows = Object.keys(R.regions).filter((r) => regionEditorBranches(R, r).includes(b));
      const not = shows.map((r) => `:not([${REGION_ATTR}="${R.tab}:${r}"])`).join('');
      out.push(`#editorDrawerContent[${REGION_ATTR}^="${R.tab}:"]${not} #${R.prefix}${b} { display: none !important; }`);
    }
    // a region whose own groups come before its Stamp: the Stamp's tree (and the footer) below them (a type that declares one)
    for (const [r, groups] of Object.entries(R.regions)) {
      if (!R.stampTree || groups[0] === 'stamp') continue;
      out.push(`#editorDrawerContent[${REGION_ATTR}="${R.tab}:${r}"] #${R.stampTree} { order: 1; }`);
      for (const f of R.footer || []) out.push(`#editorDrawerContent[${REGION_ATTR}="${R.tab}:${r}"] #${f} { order: 2; }`);
    }
  }
  return out.join('\n');
}
function ensureScopeStyle() {
  if (typeof document === 'undefined' || byId('editorPanelScopeStyle')) return;
  const st = document.createElement('style');
  st.id = 'editorPanelScopeStyle';
  st.textContent = scopeStyleText();
  (document.head || document.documentElement).appendChild(st);
}
const FRAME_ROW_KEY = STACK_FIXED_ROWS[0].key;
/** The list's fold, the user's own (owner 2026-12-23, "a conscious collapse"): kept for the session (sessionStorage: a
 *  reload, the editor closed and reopened keep it); until he chooses, its layout's startFolded (EDITOR_STACK_LAYOUTS). */
export const EDITOR_LIST_FOLD = Object.freeze({ key: 'bspline.editor.layerListFolded' });
const readListFold = () => { try { const v = sessionStorage.getItem(EDITOR_LIST_FOLD.key); return v == null ? null : v === '1'; } catch (_) { return null; } };
let _edFolded = readListFold(); // the user's fold (UI state); null = not chosen yet
/** The list folded now: the user's choice, else its layout's start. */
const isListFolded = () => (_edFolded == null ? !!editorStackLayout().startFolded : _edFolded);
let _edStlKey = null;         // the STL row selected (an STL has no editor state of its own yet)
let _edPlotSub = null;        // the Plot pen row picked (UI state; the Plot itself is main/plot-controller.js activePlot)
let _edScope = 'layer';       // what the tree's selection is: a 'feature' row or a 'layer' row (UI state; selectEditorRow)
let _edMods = { tabs: null, height: null };
const loadTabs = async () => (_edMods.tabs = _edMods.tabs || await import('./editor-tabs.js'));

export function editorStackLayout() {
  const mm = (q) => { try { return typeof matchMedia === 'function' && matchMedia(q).matches; } catch (_) { return false; } };
  return EDITOR_STACK_LAYOUTS.find((L) => !L.query || mm(L.query)) || EDITOR_STACK_LAYOUTS[EDITOR_STACK_LAYOUTS.length - 1];
}
/** An editor row's id (the matrix / tests pick a row by it): edStackRow_<key>[__<sub id>], ':' as '_'. */
export const edRowId = (key, sub = null) => `edStackRow_${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}${sub != null ? `__${String(sub).replace(/[^A-Za-z0-9_-]/g, '_')}` : ''}`;

/** The tree's features (EDITOR_TREE groups applied to the stack's items, in stack order): a group is ONE item at its first
 *  member's place -- { key: its owner's stack key, type, ref: the owner, layers: every member's records in stamp order,
 *  members: the member stack keys, group: true, groupName }. Every other item is the stack's own. */
export function editorTreeItems(items = stackItems()) {
  const layers = edLayers();
  const out = [], groups = new Map(), counts = new Map();
  for (const i of items) {
    const G = EDITOR_TREE.groups.find((g) => g.type === i.type);
    const owner = G ? G.ownerOf(i, layers) : null;
    if (!owner) { out.push(i); continue; }
    const key = editorLayerKey(owner);
    let g = groups.get(key);
    if (!g) {
      const n = (counts.get(G) || 0) + 1; counts.set(G, n);
      g = { key, type: i.type, ref: owner, layers: [], members: [], group: true, groupName: G.name(n) };
      groups.set(key, g); out.push(g);
    }
    g.layers.push(...recordsOf(i)); g.members.push(i.key);
  }
  return out;
}
/** A tree row's item by its key (a group by its owner's key), or null. */
const treeItem = (key) => editorTreeItems().find((i) => i.key === key) || null;

/** Which row the editor is editing, DERIVED (never stored twice): the editor's tab + its active layer / active patch, and
 *  whether the tree's selection is the feature row or its layer row (_edScope: a feature row selected = no sub). */
export function editorSelection(items = stackItems()) {
  const tab = _edMods.tabs ? _edMods.tabs.getEditorTab() : 'artwork';
  const layerRow = _edScope === 'layer';
  if (tab === 'frame') return { key: FRAME_ROW_KEY, sub: null };
  if (tab === 'stl') return { key: _edStlKey, sub: null };
  if (tab === 'plot') { // the ACTIVE Plot (main/plot-controller.js: the one its box edits), its pen row when one was picked
    const a = activePlot(), pen = a && _edPlotSub != null && (a.pens || []).some((p) => String(p.id) === _edPlotSub);
    return { key: a ? plotKey(a) : null, sub: pen && layerRow ? _edPlotSub : null };
  }
  if (tab === 'height') {
    const hp = _edMods.height, rec = hp && hp.activeHeightLayer(), l = hp && rec ? hp.activePatchLayer() : null;
    return { key: rec ? `height:${rec.id}` : null, sub: l && layerRow ? l.id : null };
  }
  const ed = editor(), id = ed ? getActiveLayer(ed) : null;
  const l = edLayers().find((x) => x && x.id === id);
  const bricks = items.find((i) => i.type === 'brick');
  const inBricks = !!(l && bricks && bricks.ref.includes(l));
  if (tab === 'brick') return { key: STACK_BRICKS_KEY, sub: inBricks && layerRow ? l.id : null };
  if (inBricks && isBrickLayerRecord(l)) return { key: STACK_BRICKS_KEY, sub: layerRow ? l.id : null };
  // a generated Lattice's kind layer: its ONE tree feature (EDITOR_TREE groups), that kind layer its layer row
  const owner = l ? EDITOR_TREE.groups[0].ownerOf({ ref: l }, edLayers()) : null;
  if (owner) return { key: editorLayerKey(owner), sub: layerRow ? l.id : null };
  // a Vector: its active INNER layer is the layer row (as a Pixel's active paint layer, above)
  const key = l ? editorLayerKey(l) : null, it = key && items.find((i) => i.key === key);
  return { key, sub: it && it.type === 'draw' && layerRow ? l.id : null };
}

/** Select a row: its type's pick (the app's own active-layer / patch call), the tree's scope (a feature row or a layer row:
 *  EDITOR_PANEL_SCOPES), then the editor shows its type's tab. The phone's list stays as the user left it (EDITOR_LIST_FOLD). */
/** Brick regions (Fred 2026-12-25): a brick tapped on the board picks its region -- its row becomes the selection (the
 *  region's existing layer; none is created), no region = the Bricks row. The stack only follows: no pick runs again. */
let _regionWired = false;
function followBrickRegion(e) {
  const kind = e && e.detail ? e.detail.layerKind : null;
  const ed = editor();
  if (!ed) return;
  // the region's layer: the tapped stroke's own (detail.layerId), else the active one when it is the region's (a Strokes 2 row
  // picked), else the region's first (Fred 2026-12-27: several Strokes layers per Bricks)
  const mine = kind ? edLayers().filter((x) => x && x.brickKind === kind) : [];
  const own = (id) => (id != null ? mine.find((x) => String(x.id) === String(id)) : null);
  const l = own(e.detail.layerId) || own(getActiveLayer(ed)) || mine[0] || null;
  if (l) { if (String(getActiveLayer(ed)) !== String(l.id)) setActiveLayer(ed, l.id); _edScope = 'layer'; } else if (!kind) _edScope = 'feature';
  refreshEditorStack();
  if (byId('layerStackList')) refreshLayerStack();
}
/** A brick layer's row name: its region's (a new board's Brush layer reads "Strokes", its region) unless renamed. */
function brickRowName(l) {
  if (l && l.brickKind === 'brush' && (!l.name || l.name === 'Brush')) return 'Strokes';
  return (l && l.name) || 'Bricks';
}
/** The editor tab a tree row shows (its type's stackTab; the Wood frame its own). */
function editorRowTab(key) {
  if (key === FRAME_ROW_KEY) return STACK_FIXED_ROWS[0].stackTab;
  const item = treeItem(key);
  return item ? FEATURE_TYPES[item.type].stackTab : null;
}
export async function selectEditorRow(key, sub = null) {
  let tab;
  if (key === FRAME_ROW_KEY) tab = STACK_FIXED_ROWS[0].stackTab;
  else {
    const item = treeItem(key);
    if (!item) return false;
    const T = FEATURE_TYPES[item.type];
    if (T.pick) await T.pick(item, sub);
    // a pick opens the feature's layer rows, its own row picked too (the tree shows what the feature holds; origin/main opened
    // it through the active sub, which a feature row no longer carries)
    if (T.subRows && T.subRows(item).length) _subsOpen.editor.add(key);
    tab = T.stackTab;
  }
  if (!tab) return false;
  _edScope = sub == null ? 'feature' : 'layer';
  const tabs = await loadTabs();
  if (tabs.getEditorTab() !== tab) tabs.setEditorTab(tab); else refreshEditorStack();
  return true;
}

// ── the editor rows' controls (Fred 2026-11-24, phase 2): the EYE on every row; everything else the old Layers list row
// had (lock, rename, delete, Stamp / carve, own colours; a paint layer's up / down) in ONE ⋯ menu per row, opened with the
// editor's own context-menu popover (editor/editor-context-menu.js openMenuRows) -- declared below, one table.
/** What a row stands for (subjectOf); a FEATURE row whose type has its own file (main/download-menu.js FEATURE_DOWNLOADS)
 *  carries its tree key, `feature` (its menu's Download, ROW_DOWNLOAD). */
export function rowSubject(item, sub = null) {
  const s = subjectOf(item, sub);
  return s && sub == null && !item.fixed && FEATURE_DOWNLOADS[item.type] ? { ...s, feature: item.key } : s;
}
/** What a row stands for: an editor layer (a Draw / Lattice layer, a Brick part), all the bricks, a height patch, one of its
 *  paint layers, an STL record, a Plot or one of its pen layers. */
function subjectOf(item, sub = null) {
  if (!item) return null;
  // a Vector's inner layer (Pixel's paint layer: eye, Rename, Move up / down, Delete); a several-layer Vector's row is the
  // whole feature (every inner layer at once, as the Bricks row); a one-layer Vector's row is its layer, as before
  if (item.type === 'draw' && sub != null) return { kind: 'inner', id: String(sub) };
  if (item.type === 'draw' && recordsOf(item).length > 1) return { kind: 'vector', id: String(item.ref.id), ids: idsOf(item).map(String) };
  // the editor tree's Lattice group (EDITOR_TREE groups): its row = every kind layer at once (the several-layer Vector's
  // route; its name is the tree's, not a stored one: no Rename); a kind row = that layer, as each one's own row was
  if (item.group) return sub != null ? { kind: 'layer', id: String(sub) } : { kind: 'lattice', id: String(item.ref.id), ids: idsOf(item).map(String) };
  if (item.type === 'draw' || item.type === 'lattice') return { kind: 'layer', id: String(item.ref.id) };
  if (item.type === 'brick') return sub != null ? { kind: 'layer', id: String(sub) } : { kind: 'bricks', ids: item.ref.map((l) => String(l.id)) };
  if (item.type === 'height') return sub != null ? { kind: 'paint', patch: item.ref.id, id: String(sub) } : { kind: 'patch', id: item.ref.id };
  if (item.type === 'stl') return { kind: 'stl', id: item.ref.id };
  // a Plot: its row (rename, delete) and its pen layers' (eye, rename, up / down)
  if (item.type === 'plot') return sub != null ? { kind: 'pen', plot: item.ref.id, id: String(sub) } : { kind: 'plot', id: item.ref.id };
  return null;
}
const edLayer = (id) => edLayers().find((l) => l && String(l.id) === String(id)) || null;
const heightRec = (id) => (Array.isArray(P.heightLayers) ? P.heightLayers : []).find((r) => r && r.id === id) || null;
const paintLayer = (s) => patchLayers(heightRec(s.patch)).find((l) => String(l.id) === s.id) || null;
/** The Pixel Text layer a row stands for: a paint row's own layer when it holds words, a Pixel row's top such layer; or null. */
const textLayerOfRow = (s) => (s.kind === 'paint' ? (textSourceOf(paintLayer(s)) ? paintLayer(s) : null) : s.kind === 'patch' ? textLayerOfPatch(heightRec(s.id)) : null);
const stlRecOf = (id) => (Array.isArray(P.stlLayers) ? P.stlLayers : []).find((r) => r && r.id === id) || null;
const heightMod = () => lazy.heightPanel();

// ── the SELECTION OUTLINE (owner 2026-12-27, "A: blue outline" in the 2D editor AND the 3D; main/selection-outline.js
// draws it). What a selected row COVERS, per subject kind (rowSubject): ONE table both views read -- never a per-view copy.
//   source 'layers'  editor layers: 2D their own shapes (the sketch's data-layer nodes), 3D their carve footprint (the
//                    stamp masks' copy, core/stamp/footprint-store.js); closeGaps: a brick region's mortar joints are closed
//                    in 2D so a region outlines as ONE shape
//   source 'pixels'  Pixel paint layers: their NON-ZERO pixels (0 = transparent), placed by the patch's own mapping
//   source 'mesh'    an STL: 3D its carve footprint (the pass's covered points); no 2D view yet
// `hidden` per part: its eye is off (2D dashed; 3D nothing -- it carves nothing). Display only: nothing is stored.
const brickIds = (ids) => ids.some((id) => isBrickLayerRecord(edLayer(id) || {}));
const outlineLayers = (ids) => ids.map((id) => ({ id: String(id), hidden: (edLayer(id) || {}).visible === false }));
const outlinePixels = (rec, only = null) => (rec ? patchLayers(rec).filter((l) => only == null || String(l.id) === String(only))
  .map((l) => ({ rec, layer: l, hidden: rec.visible === false || rec.enabled === false || l.visible === false })) : []);
export const SELECTION_FOOTPRINT = Object.freeze({
  inner: Object.freeze({ source: 'layers', ids: (s) => [s.id] }), // a Vector's inner layer
  layer: Object.freeze({ source: 'layers', ids: (s) => [s.id] }), // a one-layer Vector / Lattice, a Lattice kind, a brick region
  vector: Object.freeze({ source: 'layers', ids: (s) => s.ids }), // a several-layer Vector: every inner layer together
  lattice: Object.freeze({ source: 'layers', ids: (s) => s.ids }), // the tree's Lattice group: every kind layer together
  bricks: Object.freeze({ source: 'layers', ids: (s) => s.ids }), // all the bricks: every region together
  patch: Object.freeze({ source: 'pixels', pixels: (s) => outlinePixels(heightRec(s.id)) }), // a Pixel: all its paint layers
  paint: Object.freeze({ source: 'pixels', pixels: (s) => outlinePixels(heightRec(s.patch), s.id) }), // one paint layer
  stl: Object.freeze({ source: 'mesh', rec: (s) => stlRecOf(s.id) }), // a Mesh
});
/** What row (key, sub) covers, through SELECTION_FOOTPRINT: { kind, layers: [{ id, hidden }], closeGaps, pixels: [{ rec,
 *  layer, hidden }], stl: its record or null }, or null (no row, the Wood frame, the Thicken line: nothing to outline). */
export function selectionFootprint(key, sub = null) {
  if (!key || key === THICKEN_LINE_KEY || isFixedKey(key)) return null;
  const item = treeItem(key) || sidebarRowOf(key, editorTreeItems());
  const s = item ? rowSubject(item, sub) : null;
  const F = s && SELECTION_FOOTPRINT[s.kind];
  if (!F) return null;
  const ids = F.ids ? F.ids(s).map(String) : [];
  return { kind: s.kind, layers: outlineLayers(ids), closeGaps: brickIds(ids), pixels: F.pixels ? F.pixels(s) : [], stl: F.rec ? F.rec(s) : null };
}
/** The selection the outline shows: the editor list's row while the editor is up, else the sidebar's row once the user
 *  picked one (sidebarSelection's default -- the top feature nobody chose -- is no selection: no outline). */
export function outlineSelection() {
  if (editorUp() && byId(STACK_VIEWS.editor.list)) { const s = editorSelection(); return s.key ? s : null; }
  if (!byId(STACK_VIEWS.sidebar.list)) return null;
  const s = sidebarSelection();
  return _side.key && s.key ? s : null;
}
const _selListeners = new Set();
/** fn() whenever either list redrew (a pick, a load, an undo, an edit): the outline re-reads outlineSelection. */
export function onStackSelectionShown(fn) { _selListeners.add(fn); return () => _selListeners.delete(fn); }
const noteSelectionShown = () => { for (const fn of [..._selListeners]) { try { fn(); } catch (e) { console.error(e); } } };
/** The eye per subject kind: shown / hidden -- on the canvas, in the 3D and in every output (owner 2026-12-24, "Hidden layers
 *  shouldn't be carved": editor/layers.js isExported). A kind without one has no eye
 *  (a height patch: its paint layers have theirs; an STL: no 2D view yet). */
const layerEye = Object.freeze({ get: (s) => (edLayer(s.id) || {}).visible !== false, set: (s, on) => setLayerVisible(editor(), s.id, on) });
/** Every inner layer of a several-layer Vector at once (its row), ONE commit; the classes follow (applyLayerState). */
const writeAll = (s, field, v) => { const ed = editor(); setLayerStampField(ed, s.ids, field, v); applyLayerState(ed); };
/** A subject that is several editor layers at once (a several-layer Vector, the tree's Lattice group). */
const multi = (s) => s.kind === 'vector' || s.kind === 'lattice';
const someOf = (s, test) => s.ids.some((id) => test(edLayer(id) || {}));
export const EDITOR_ROW_EYE = Object.freeze({
  layer: layerEye,
  inner: layerEye, // a Vector's inner layer: its own eye (Pixel's paint layer)
  vector: Object.freeze({ get: (s) => someOf(s, (l) => l.visible !== false), set: (s, on) => writeAll(s, 'visible', !!on) }),
  lattice: Object.freeze({ get: (s) => someOf(s, (l) => l.visible !== false), set: (s, on) => writeAll(s, 'visible', !!on) }),
  // a Pixel (owner 2026-12-23: "the Pixel row gets an eye like the other rows"): the patch hidden, stored on its record
  // (height-panel.js setPatchShown) -- out of the heights like a hidden paint layer (owner 2026-12-24)
  patch: Object.freeze({ get: (s) => !_edMods.height || !_edMods.height.isPatchShown || _edMods.height.isPatchShown(s.id),
    async set(s, on) { (await heightMod()).setPatchShown(s.id, on); } }),
  // every brick layer at once, ONE commit (was one setLayerVisible per layer: N commits, N rebuilds queued, N undo steps)
  bricks: Object.freeze({ get: (s) => s.ids.some((id) => (edLayer(id) || {}).visible !== false), set: (s, on) => writeAll(s, 'visible', !!on) }),
  paint: Object.freeze({ get: (s) => (paintLayer(s) || {}).visible !== false,
    async set(s, on) { const hp = await heightMod(); hp.pickHeightPatch(s.patch); hp.setPatchLayerField(s.id, 'visible', on); } }),
  // a Plot's pen layer (main/plot-controller.js setPenVisible, one step); the Plot itself has none (its card's Preview row)
  pen: Object.freeze({ get: (s) => (plotPen(s.plot, s.id) || {}).visible !== false, set: (s, on) => setPenVisible(s.plot, s.id, !!on) }),
});
const check = (on) => (on ? '☑' : '☐');
const enabledOf = (s) => ((s.kind === 'patch' ? heightRec(s.id) : stlRecOf(s.id)) || {}).enabled !== false;
const ownLayer = (s) => s.kind === 'layer' || s.kind === 'inner'; // a layer row's own switches: a lone Vector layer, a Vector's inner layer (Fred 2026-12-26: Stamp + Colour on every layer row)
const stampMany = (s) => multi(s) || s.kind === 'bricks'; // the Stamp of several layers at once: a Vector / Lattice, the Bricks (their layers' own carve)
const stampOn = (s) => (ownLayer(s) ? (edLayer(s.id) || {}).carve !== false : stampMany(s) ? someOf(s, (l) => l.carve !== false) : enabledOf(s));
const colourOn = (s) => (multi(s) ? someOf(s, (l) => l.showColor !== false) : (edLayer(s.id) || {}).showColor !== false);
const allLocked = (s) => (multi(s) ? s.ids.every((id) => isUserLocked(edLayer(id))) : isUserLocked(edLayer(s.id)));
/** A Vector's inner layer can move one place `dir` within its feature (Pixel's canMovePaint). */
function canMoveInner(s, dir) {
  const ed = editor(), l = edLayer(s.id), group = l ? featureLayersOf(edLayers(), l) : [];
  const i = group.indexOf(l);
  return !!ed && i >= 0 && i + dir >= 0 && i + dir < group.length;
}
/** How many pens Plot `id` has. */
const penCount = (id) => ((plotRecords(P).find((r) => String(r.id) === String(id)) || {}).pens || []).length;
const innerCount = (s) => { const l = edLayer(s.id); return l ? featureLayersOf(edLayers(), l).length : 0; };
/** The ⋯ menu, in order: { id, applies(subject), label(subject), icon(subject), run(subject, row) }. Every control the old
 *  Layers list row had (editor/layers.js _makeLayerRow: carve, colours, lock, rename, delete) and the Height panel's patch /
 *  paint-layer rows (stamp, rename, up / down, delete).
 *  `row` (Fred 2026-11-30, "add the toggle on the layers"): the entry ALSO shows as an icon toggle on the row, beside the
 *  eye, where it applies -- { on(subject), svg(on) }; a tap is the entry's own run (rowControls / initEditorStack). */
export const EDITOR_ROW_MENU = Object.freeze([
  // a Vector: its row (one layer: 'layer'; several: 'vector', the feature's name) and its inner rows ('inner': the layer's
  // own name, layers.js innerLayerName) -- Pixel's patch / paint-layer entries, through the editor roster's own ops
  // `ask` (owner 2026-12-21, the ESP board: "anything that we can click can go in the board"): the entry types a text; where
  // there is no row to type in (the board), the text is asked for (main/esp-panel-items.js askText) and written by `set`
  // `uiIcon` (owner 2026-12-23, icon-only buttons): the entry's core/icons.js UI_ICONS name in the tree's icon bar and its row
  // menu (a `row` toggle draws its own svg); `icon` stays the board's / the old ⋯ menu's text glyph
  Object.freeze({ id: 'rename', applies: (s) => ['layer', 'vector', 'inner', 'patch', 'paint', 'plot', 'pen'].includes(s.kind), label: () => 'Rename…', icon: () => '✎', uiIcon: () => 'row-rename',
    run: (s, row) => beginRowRename(row, s), ask: Object.freeze({ label: (s) => (s.kind === 'inner' || s.kind === 'paint' || s.kind === 'pen' ? 'Layer name' : 'Feature name'), now: rowName, set: renameRow }) }),
  // a Pixel Text's words (owner 2026-12-27, "Keep words, re-editable"): its layer (or its Pixel row, the top such layer) holds
  // them (core/height/compose.js textSourceOf) -- one baked before has none: no entry (detection only). The Text tool's input
  // reopens prefilled; Enter re-bakes the same layer (height-panel.js editHeightText)
  Object.freeze({ id: 'editText', applies: (s) => !!textLayerOfRow(s), label: () => 'Edit text', icon: () => 'T', uiIcon: () => 'height-text',
    async run(s, row) { const l = textLayerOfRow(s); if (l) await (await heightMod()).editHeightText(s.patch || s.id, l.id, row); } }),
  // the Pixel ICON LIBRARY (Fred 2026-12-29) from a Pixel row, in both lists (the main app has no Pixel tool row): that feature
  // picked, then the sheet -- the pick goes into it (main/icon-library-sheet.js openPixelIconLibrary; the Pixel tools' button too)
  Object.freeze({ id: 'iconLibrary', applies: (s) => s.kind === 'patch', label: () => 'Add an icon…', icon: () => '☺', uiIcon: () => 'height-icon-library',
    async run(s) { (await heightMod()).pickHeightPatch(s.id); (await import('./icon-library-sheet.js')).openPixelIconLibrary(); } }),
  Object.freeze({ id: 'stamp', applies: (s) => ['layer', 'inner', 'vector', 'lattice', 'bricks', 'patch', 'stl'].includes(s.kind), label: () => 'Stamp into the surface (3D)',
    icon: (s) => check(stampOn(s)), row: Object.freeze({ on: stampOn, svg: stampIconSVG }),
    async run(s) {
      if (ownLayer(s)) setLayerCarve(editor(), s.id, (edLayer(s.id) || {}).carve === false);
      else if (stampMany(s)) writeAll(s, 'carve', !stampOn(s));
      else if (s.kind === 'patch') (await heightMod()).setHeightEnabled(s.id, !enabledOf(s));
      else setStlEnabled(s.id, !enabledOf(s));
    } }),
  Object.freeze({ id: 'colour', applies: (s) => ownLayer(s) || multi(s), label: () => 'Its own colours', icon: (s) => check(colourOn(s)), row: Object.freeze({ on: colourOn, svg: paletteIconSVG }),
    run: (s) => (multi(s) ? writeAll(s, 'showColor', !colourOn(s)) : setLayerShowColor(editor(), s.id, (edLayer(s.id) || {}).showColor === false)) }),
  // the LOCK is a row toggle in the editor tree (owner 2026-12-23: "the eye and the lock on each row"; STACK_VIEWS rowToggles):
  // faint unlocked, solid locked. `stateInLabel`: its label already says its state (Lock / Unlock): the board adds no on / off
  Object.freeze({ id: 'lock', applies: (s) => s.kind === 'layer' || multi(s), label: (s) => (allLocked(s) ? 'Unlock' : 'Lock'), icon: (s) => (allLocked(s) ? '🔓' : '🔒'),
    row: Object.freeze({ on: allLocked, svg: (on) => uiIconSvg(on ? 'row-locked' : 'row-unlocked'), title: (on) => (on ? 'Locked: tap to unlock' : 'Unlocked: tap to lock') }), stateInLabel: true,
    run: (s) => { const to = !allLocked(s); for (const id of multi(s) ? s.ids : [s.id]) setLayerLocked(editor(), id, to); } }),
  // a Plot PEN's "Show pen width" (Fred 2026-12-30: "should be on the layer line"): a row toggle beside the pen row's eye, both
  // lists (in the column a pen row has free: the sidebar's Colour, the editor's Lock); one step per tap (setPenShowWidth)
  Object.freeze({ id: 'penWidth', applies: (s) => s.kind === 'pen' && !!plotPen(s.plot, s.id), label: () => UI_LABELS.plotShowWidth,
    icon: (s) => check(penShowsWidth(plotPen(s.plot, s.id))),
    row: Object.freeze({ on: (s) => penShowsWidth(plotPen(s.plot, s.id)), svg: (on) => uiIconSvg(on ? 'row-pen-width' : 'row-pen-hairline'),
      title: (on) => (on ? UI_LABELS.plotShowWidthOn : UI_LABELS.plotShowWidthOff) }),
    run: (s) => { setPenShowWidth(s.plot, s.id, !penShowsWidth(plotPen(s.plot, s.id))); } }),
  Object.freeze({ id: 'up', applies: (s) => (s.kind === 'paint' && canMovePaint(s, 1)) || (s.kind === 'inner' && canMoveInner(s, 1)) || (s.kind === 'pen' && canMovePen(s.plot, s.id, 1)), label: () => 'Move up', icon: () => '▲', uiIcon: () => 'row-move-up',
    async run(s) { if (s.kind === 'pen') { movePen(s.plot, s.id, 1); return; } if (s.kind === 'inner') { moveInnerLayer(editor(), s.id, 1); return; } const hp = await heightMod(); hp.pickHeightPatch(s.patch); hp.movePatchLayer(s.id, 1); } }),
  Object.freeze({ id: 'down', applies: (s) => (s.kind === 'paint' && canMovePaint(s, -1)) || (s.kind === 'inner' && canMoveInner(s, -1)) || (s.kind === 'pen' && canMovePen(s.plot, s.id, -1)), label: () => 'Move down', icon: () => '▼', uiIcon: () => 'row-move-down',
    async run(s) { if (s.kind === 'pen') { movePen(s.plot, s.id, -1); return; } if (s.kind === 'inner') { moveInnerLayer(editor(), s.id, -1); return; } const hp = await heightMod(); hp.pickHeightPatch(s.patch); hp.movePatchLayer(s.id, -1); } }),
  // MOVE TO NEW FEATURE (Fred 2026-12-27: "In features that makes sense add a right click option to move to new feature, like
  // the height map could be moved to its own pixel feature"): a Vector's inner layer (editor/layers.js splitInnerLayer) or a
  // Pixel's layer (height-panel.js moveLayerToNewPatch) becomes a feature of its own of the same type, keeping its content,
  // its place on the board and its settings; never a feature's only layer, never a locked layer (no Lattice / Brick region,
  // no Mesh, no fixed row). ONE step: the editor's undo inside the editor, one main-app step outside it (recordBoardStep).
  // The new feature becomes the selected row of both lists.
  Object.freeze({ id: 'toFeature', applies: (s) => (s.kind === 'inner' ? innerCount(s) > 1 && !isUserLocked(edLayer(s.id)) : s.kind === 'paint' && patchLayers(heightRec(s.patch)).length > 1),
    label: () => 'Move to new feature', icon: () => '⧉', uiIcon: () => 'row-to-feature',
    async run(s) { const key = await moveToNewFeature(s); if (key) selectMovedFeature(key); } }),
  // a Mesh: Edit base model (owner 2026-12-27; main/stl-sandbox.js), the same door as its card's
  Object.freeze({ id: 'editBase', applies: (s) => s.kind === 'stl', label: () => 'Edit base model…', icon: () => '⬚', uiIcon: () => 'row-edit-base', run: (s) => openBaseEditor(s.id) }),
  // never a locked one (Fred 2026-11-27: the only layer too -- a board may hold no editor layer, ensureActiveLayer makes one at the next drawing action); a paint layer never its patch's last (the patch's Delete); a Vector's inner layer never its feature's last (the Vector row's Delete); a Plot's pen never its Plot's last (the Plot row's)
  Object.freeze({ id: 'delete', applies: (s) => (s.kind === 'layer' ? !isUserLocked(edLayer(s.id)) : s.kind === 'bricks' || multi(s) ? s.ids.some((id) => !isUserLocked(edLayer(id)))
    : s.kind === 'inner' ? innerCount(s) > 1 && !isUserLocked(edLayer(s.id))
      : s.kind === 'paint' ? patchLayers(heightRec(s.patch)).length > 1 : s.kind === 'pen' ? penCount(s.plot) > 1
          : s.kind === 'patch' || s.kind === 'stl' || s.kind === 'plot'), label: () => 'Delete', icon: () => '🗑', uiIcon: () => 'row-delete',
    async run(s) {
      if (s.kind === 'layer') removeLayer(editor(), s.id);
      else if (s.kind === 'inner') removeInnerLayer(editor(), s.id);
      else if (multi(s)) { // every inner / kind layer + its art, ONE undo step (the Bricks row's route); a Lattice's owner last
        const ed = editor();
        for (const id of [...s.ids.filter((x) => x !== s.id), s.id]) if (!isUserLocked(edLayer(id))) removeLayer(ed, id, { commit: false });
        commitEdit(ed);
      }
      else if (s.kind === 'bricks') { // Fred 2026-11-27 (bricks cant be deleted): Clear > Bricks' own path (every brick element + record), then the brick layers, ONE undo step
        const ed = editor(); clearBrickElements(ed);
        for (const id of s.ids) if (!isUserLocked(edLayer(id))) removeLayer(ed, id, { commit: false });
        commitEdit(ed);
      }
      else if (s.kind === 'patch') (await heightMod()).removeHeightPatch(s.id);
      else if (s.kind === 'paint') { const hp = await heightMod(); hp.pickHeightPatch(s.patch); hp.removePatchLayer(s.id); }
      else if (s.kind === 'plot') removePlot(s.id);
      else if (s.kind === 'pen') removePen(s.plot, s.id); // one step; never its Plot's last pen (the Plot row's Delete)
      else removeStlLayer(s.id);
    } }),
]);
/** 'Move to new feature' run for row subject `s`: ONE step (recordBoardStep: the main app's own step; inside the editor the
 *  editor's undo entry, the stack order riding in it). Returns the new feature's stack key, or null. */
async function moveToNewFeature(s) {
  if (s.kind === 'paint') {
    const hp = await heightMod();
    const changes = await hp.patchLayerOverlaps(s.patch, s.id); // read before: the layer's neighbours in its patch
    const made = recordBoardStep('Move to new feature', () => hp.moveLayerToNewPatch(s.patch, s.id));
    if (made && changes) showToast(MOVED_OVERLAP_NOTICE, 'info');
    return made ? `height:${made.id}` : null;
  }
  const ed = editor();
  const changes = splitChangesCarve(s.id);
  let reordered = false;
  const k = recordBoardStep('Move to new feature', () => {
    const out = ed && splitInnerLayer(ed, s.id, { commit: false });
    if (!out) return null;
    const order = orderAfterSplit(P.layerOrder, out.from, out.rest, out.made, out.bottom);
    if (order !== P.layerOrder) { P.layerOrder = order; reordered = true; }
    commitEdit(ed); // the roster + the stack order: one entry
    return out;
  });
  if (k && reordered) _hooks.onChange(); // a written stack order rebuilds (applyStackDrop's rule)
  if (k && changes) showToast(MOVED_OVERLAP_NOTICE, 'info');
  return k ? k.made : null;
}
/** 'Move to new feature' never blocks; when the move changes the carve where the layer met others of its feature, it says so
 *  (the advisor 2026-12-27: "ship it with a detection-only notice, no guard"). */
export const MOVED_OVERLAP_NOTICE = 'Moved. It overlapped other layers in its feature, so the carve changes slightly where they met. Undo to put it back.';
/** Detection only: would splitting Vector inner layer `id` off change the carve? Each inner layer is its own pass, so only
 *  the stamp ORDER can change: with a written stack order whose feature is listed, a layer that is not the feature's bottom
 *  one is stamped after the feature's later records instead of before them (orderAfterSplit) -- and that matters only where
 *  their stamped points meet (a pass touches its own points only). The default order: the roster's, untouched. */
function splitChangesCarve(id) {
  const l = edLayer(id);
  if (!l || !Array.isArray(P.layerOrder) || !P.layerOrder.includes(editorLayerKey(l))) return false;
  const group = featureLayersOf(edLayers(), l), i = group.indexOf(l);
  if (i <= 0) return false;
  const points = (x) => {
    if (!carvesNow(x)) return null;
    const ms = [x._mask, x._brickMask].filter(Boolean).map((m) => (ArrayBuffer.isView(m) ? { body: m } : m)).filter((m) => m.body);
    return ms.length ? (k) => ms.some((m) => m.body[k] > 1e-6 || (m.fillet && m.fillet[k] > 1e-6) || (m.isStamped && m.isStamped[k])) : null;
  };
  const mine = points(l);
  if (!mine) return false;
  const n = Math.max(0, ...[l._mask, l._brickMask].filter(Boolean).map((m) => (ArrayBuffer.isView(m) ? m : m.body || []).length));
  return group.slice(i + 1).some((x) => { const theirs = points(x); if (!theirs) return false; for (let k = 0; k < n; k++) if (mine(k) && theirs(k)) return true; return false; });
}
/** The moved layer's new feature: the selected row of both lists, as a feature row (its layer is already the active one). */
function selectMovedFeature(key) {
  _edScope = 'feature';
  _side = { ..._side, key, scope: 'feature', seenActive: activeLayerId() };
}
function canMovePaint(s, dir) {
  const ls = patchLayers(heightRec(s.patch)), i = ls.findIndex((l) => String(l.id) === s.id);
  return i >= 0 && i + dir >= 0 && i + dir < ls.length;
}
/** The ⋯ menu's items for `subject`: the declared ones that apply now. */
export const rowMenuItems = (subject) => (subject ? EDITOR_ROW_MENU.filter((m) => m.applies(subject)) : []);

/** A row's name now (what Rename starts from). */
function rowName(s) {
  return s.kind === 'layer' || s.kind === 'vector' ? (edLayer(s.id) || {}).name : s.kind === 'inner' ? innerLayerName(edLayer(s.id))
    : s.kind === 'patch' ? (heightRec(s.id) || {}).name : s.kind === 'plot' ? (plotRecords(P).find((r) => r.id === s.id) || {}).name
      : s.kind === 'pen' ? (plotPen(s.plot, s.id) || {}).name : (paintLayer(s) || {}).name;
}
/** A row's new name written (one step), through its kind's own rename. */
async function renameRow(s, v) {
  if (s.kind === 'layer' || s.kind === 'vector') renameLayer(editor(), s.id, v); // the feature's name
  else if (s.kind === 'inner') renameInnerLayer(editor(), s.id, v);
  else if (s.kind === 'patch') (await heightMod()).renameHeightPatch(s.id, v);
  else if (s.kind === 'plot') renamePlot(s.id, v);
  else if (s.kind === 'pen') renamePen(s.plot, s.id, v);
  else { const hp = await heightMod(); hp.pickHeightPatch(s.patch); hp.setPatchLayerField(s.id, 'name', v); }
}
/** Rename in place: the row's name becomes a text box; Enter / leaving it writes the name (one step), Esc puts it back. */
function beginRowRename(row, s) {
  const title = row && row.querySelector('.layer-card-title, .ed-stack-sub-name');
  if (!title) return false;
  const now = rowName(s);
  // a main row is a FEATURE, a row inside one a LAYER (the glossary, AGENTS.md section 6)
  const input = el('input', { type: 'text', class: 'ed-stack-rename', 'aria-label': row.classList.contains('ed-stack-sub') ? 'Layer name' : 'Feature name', maxlength: '40' });
  input.value = now || '';
  title.replaceWith(input);
  _edRenaming = true;
  let done = false;
  const finish = async (keep) => {
    if (done) return;
    done = true;
    _edRenaming = false;
    const v = input.value.trim();
    if (keep && v && v !== now) await renameRow(s, v);
    refreshBothStacks(); // both lists show the new name (the sidebar's rows are the tree's)
  };
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  if (typeof input.focus === 'function') { input.focus(); if (typeof input.select === 'function') input.select(); }
  return true;
}
let _edRenaming = false; // a row's name is being typed: no rebuild under it

/** An entry's icon markup (the tree's icon bar, its row menu): a `row` toggle's own svg for its state, else its UI_ICONS one. */
const entryIcon = (m, s) => (m.row ? m.row.svg(!!m.row.on(s)) : (m.uiIcon && uiIconSvg(m.uiIcon(s))) || '');
/** The entries of the ONE action table (EDITOR_ROW_MENU + PROPS_EXTRA) that apply to subject `s`, in `order`. */
function actionsFor(s, order) {
  if (!s) return [];
  const all = [...rowMenuItems(s), ...PROPS_EXTRA.filter((m) => m.applies(s)), ...(ROW_DOWNLOAD.applies(s) ? [ROW_DOWNLOAD] : [])];
  return order.map((id) => all.find((m) => m.id === id)).filter(Boolean);
}
/** A view's row-menu order: EDITOR_TREE menu's, less the entries the view omits (STACK_VIEWS menuOmit: the sidebar's). */
export const menuOrderOf = (V = STACK_VIEWS.editor) => EDITOR_TREE.menu.order.filter((id) => !(V.menuOmit || []).includes(id));
/** A row's menu entries (EDITOR_TREE menu, as view `V` offers it): what a right-click / a hold on it offers, as data { id, label }. */
export const rowMenuEntries = (key, sub = null, V = STACK_VIEWS.editor) => { const s = rowSubject(treeItem(key), sub); return actionsFor(s, menuOrderOf(V)).map((m) => ({ id: m.id, label: m.label(s) })); };
/** Rename a tree row in place (its kind's Rename: beginRowRename). false = the row has none, or it is not on screen. */
function renameRowInPlace(key, sub = null) {
  const s = rowSubject(treeItem(key), sub);
  const m = rowMenuItems(s).find((x) => x.id === 'rename');
  if (!m) return false;
  return m.run(s, rowNow(key, sub)) === true;
}
/** A tree row's menu entry picked (in view `V`'s menu): its own run for the row NOW (Rename: in place), then the lists re-read. */
async function runTreeAction(key, sub, id, V = STACK_VIEWS.editor) {
  if (!menuOrderOf(V).includes(id)) return false;
  if (id === 'rename') return renameRowInPlace(key, sub);
  const s = rowSubject(treeItem(key), sub);
  const m = actionsFor(s, menuOrderOf(V)).find((x) => x.id === id);
  if (!m) return false;
  // a sidebar Delete is ONE main-app Undo step of its own (core/history.js recordStep: the board before it as the baseline, the
  // drawing before / after as the step's restore), so the main Undo brings back exactly it and not the 2D session around it;
  // inside the editor its own undo owns it (recordStep does nothing there)
  if (id === 'delete' && V.id === 'sidebar') await recordBoardStep('Delete', () => m.run(s, rowNow(key, sub)));
  else await m.run(s, rowNow(key, sub));
  refreshBothStacks();
  return true;
}
/** The list's LOOK as menu rows (owner 2026-12-23: "I'd pick in the layer list by right clicking" -- "this is for all layers
 *  at a time"): one per declared style (core/layer-list-style.js LAYER_LIST_STYLES), the one in use marked. Only the list's
 *  own menu has them (its title bar, its empty area), never a row's. */
function listStyleRows() {
  const cur = layerListStyle();
  return LAYER_LIST_STYLES.map((st) => ({ label: `List: ${st.label}`, checked: st.id === cur, iconHtml: st.id === cur ? uiIconSvg('row-check') : '', icon: '\u00a0', // the unmarked one keeps the icon column
    run: () => setLayerListStyle(st.id) }));
}
/** `at` ({ clientX, clientY }, or an element: under it) as the menu's corner. */
const menuAt = (at) => { const r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : null; return r ? [r.left, r.bottom + 2] : [(at && at.clientX) || 0, (at && at.clientY) || 0]; };
/** A row's MENU (owner 2026-12-23: "a right click or hold touch should show all of these"): the row selected first (as a
 *  tap selects it, in its own view; the phone's tree stays open), then every EDITOR_TREE menu entry the view offers
 *  (menuOrderOf: the sidebar leaves out rename / add-layer) that applies, label + icon, in the editor's own
 *  context-menu popover at `at`. null = no entry (the Wood frame). */
export async function openRowMenu(key, sub = null, at = null, V = STACK_VIEWS.editor) {
  const sel = V.id === 'sidebar' ? sidebarSelection() : editorSelection();
  if (sel.key !== key || String(sel.sub ?? '') !== String(sub ?? '')) await (V.id === 'sidebar' ? selectSidebarRow(key, sub) : selectEditorRow(key, sub));
  const s = rowSubject(treeItem(key), sub);
  const items = actionsFor(s, menuOrderOf(V));
  if (!items.length) return null;
  const { openMenuRows } = await import('../editor/editor-context-menu.js');
  // a hold's own release (and the compat mouse events after it) must not close the menu it opened
  return openMenuRows(items.map((m) => ({ label: m.label(s), icon: m.icon(s), iconHtml: entryIcon(m, s), run: () => runTreeAction(key, sub, m.id, V) })),
    ...menuAt(at), Date.now() + 400);
}
/** The list's own menu (a right-click / a hold on its empty area or its title bar): the style choice only. */
export async function openListMenu(at = null) {
  const { openMenuRows } = await import('../editor/editor-context-menu.js');
  return openMenuRows(listStyleRows(), ...menuAt(at), Date.now() + 400);
}
/** The row as it is when an entry runs (a refresh may have rebuilt the list while the menu was open). */
const rowNow = (key, sub) => { const n = byId(edRowId(key, sub)) || byId(STACK_VIEWS.sidebar.rowId(key, sub)); return n ? n.closest('.ed-stack-sub, .layer-card-head') : null; };
/** A row's menu as data, for a menu drawn elsewhere (the ESP board's row menu): the entries its right-click / hold menu
 *  offers (EDITOR_TREE menu, the same table read the same way), labelled as it labels them; `on` = a row toggle's state
 *  (EDITOR_ROW_MENU `row`), else undefined. */
export function rowMenuOf(key, sub = null) {
  const s = rowSubject(treeItem(key), sub);
  return actionsFor(s, EDITOR_TREE.menu.order).map((m) => ({ id: m.id, label: m.label(s), icon: m.icon(s), ...(m.row && !m.stateInLabel ? { on: !!m.row.on(s) } : {}) }));
}
/** A row's ⋯ entry chosen elsewhere (the board): the entry's own run, as its menu row runs it; an entry that types (`ask`)
 *  asks for the text with `askText(label, now)` and writes it through its own `set` (cancelled / unchanged: nothing). */
export async function runRowMenu(key, sub, id, askText) {
  const s = rowSubject(treeItem(key), sub);
  const m = actionsFor(s, EDITOR_TREE.menu.order).find((x) => x.id === id);
  if (!m) return false;
  if (m.ask) {
    const now = m.ask.now(s) || '';
    const v = String((await askText(m.ask.label(s), now)) ?? '').trim();
    if (!v || v === now) return false;
    await m.ask.set(s, v);
  } else await m.run(s, rowNow(key, sub));
  refreshEditorStack();
  return true;
}
/** The main rows (the features, the Thicken line) put in a new order elsewhere (the board's Move up / Move down and its
 *  finger drag): the drag's own path -- the draggable cards ([data-stack-key]: never a fixed row, which no drop passes
 *  either) take `displayKeys`' order (top first, as shown), then stackSequence + applyStackDrop, one undo step. null = not
 *  the same rows, or the same order (nothing changes). */
export async function placeStackRows(displayKeys, listEl = byId(STACK_VIEWS.editor.list)) {
  const cards = listEl ? [...listEl.children].filter((c) => c.dataset.stackKey) : [];
  const now = cards.map((c) => c.dataset.stackKey);
  if (displayKeys.length !== now.length || !now.every((k) => displayKeys.includes(k)) || displayKeys.every((k, i) => k === now[i])) { refreshEditorStack(); return null; }
  const end = cards[cards.length - 1].nextSibling; // the draggable cards are the list's last ones (the fixed rows on top)
  for (const k of displayKeys) listEl.insertBefore(cards[now.indexOf(k)], end);
  _lastSig = null; // as a drag's finish: the next refresh rebuilds the cards in the stack's order
  return applyStackDrop(stackSequence(listEl));
}
/** A row toggle tapped (EDITOR_ROW_MENU `row`): that ⋯ entry's own run, then the list re-reads (as the eye). */
function runRowEntry(key, sub, id) {
  const s = rowSubject(treeItem(key), sub);
  const m = rowMenuItems(s).find((x) => x.id === id && x.row);
  if (!m) return null;
  return Promise.resolve(m.run(s, rowNow(key, sub))).then(() => refreshBothStacks());
}
/** Both lists re-read (the sidebar's refresh ends with the editor's; no sidebar on the page: the editor's alone). */
const refreshBothStacks = () => (byId(STACK_VIEWS.sidebar.list) ? refreshLayerStack() : refreshEditorStack());

/** An eye button's look for `shown` (built by eyeButton; re-painted in place by syncRowControls). */
function paintEye(b, shown) {
  b.className = `ed-stack-eye${shown ? '' : ' is-hidden'}`;
  b.setAttribute('aria-pressed', String(shown));
  b.setAttribute('aria-label', `${shown ? 'Hide' : 'Show'} ${b.dataset.eyeName || ''}`.trim());
  b.title = shown ? 'Hide' : 'Show'; // hidden = not carved either (editor/layers.js isExported)
  b.innerHTML = eyeIconSVG(shown);
  const row = b.closest('.ed-stack-sub, .layer-card-head');
  if (row) row.classList.toggle('is-eye-off', !shown); // its name greyed (paintHiddenNames on a new row)
}
/** A row's eye button (none for a kind EDITOR_ROW_EYE does not declare): `id` its element id. */
function eyeButton(item, sub, name, id) {
  const s = rowSubject(item, sub);
  const eye = s && EDITOR_ROW_EYE[s.kind];
  if (!eye) return null;
  const b = el('button', { type: 'button', id, 'data-ed-eye': item.key, ...(sub != null ? { 'data-ed-sub': sub } : {}), 'data-eye-name': name });
  paintEye(b, !!eye.get(s));
  return b;
}
/** A member row's toggle look (STACK_VIEWS memberToggles: an EDITOR_ROW_MENU entry's `row`), for `on`. */
function paintTog(b, m, s, on) {
  b.className = `ed-stack-tog${on ? '' : ' is-off'}`;
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', `${m.label(s)}: ${b.dataset.togName || ''}`);
  b.title = m.row.title ? m.row.title(on) : `${m.label(s)} (${on ? 'on' : 'off'})`;
  b.innerHTML = m.row.svg(on);
}
/** A row toggle button (an EDITOR_ROW_MENU `row` entry on a row): a tap is the entry's own run (runRowEntry). */
function togButton(V, item, sub, name, m, s) {
  const b = el('button', { type: 'button', id: `${V.eyeId(item.key, sub)}_${m.id}`, 'data-row-entry': m.id, 'data-ed-key': item.key, ...(sub != null ? { 'data-ed-sub': sub } : {}), 'data-tog-name': name });
  paintTog(b, m, s, !!m.row.on(s));
  return b;
}
/** A row's controls: its EYE (owner 2026-12-23, STACK_VIEWS controls 'eye'); on a group's layer row, the view's memberToggles
 *  (the sidebar: each kind layer's own Stamp box, which its own card's head had before the Lattice became one feature); then
 *  the view's rowToggles (the editor's Lock, owner 2026-12-23; the sidebar's Stamp and Colour) -- a row whose kind has none keeps the toggle's room, so every
 *  eye and every lock line up in their columns. */
function rowControls(V, item, sub, name) {
  const out = [];
  const eye = eyeButton(item, sub, name, V.eyeId(item.key, sub));
  const s = rowSubject(item, sub);
  // a member's toggles BEFORE its eye: every eye stays at the row's end, in one column with the feature row's
  if (item.group && sub != null && V.memberToggles) {
    for (const m of rowMenuItems(s).filter((x) => x.row && V.memberToggles.includes(x.id))) out.push(togButton(V, item, sub, name, m, s));
  }
  if (eye) out.push(eye);
  for (const col of V.rowToggles || []) {
    const ids = [].concat(col); // a column: one id, or several sharing it (the first that applies to the row: no row has two)
    const m = rowMenuItems(s).find((x) => ids.includes(x.id) && x.row);
    out.push(m ? togButton(V, item, sub, name, m, s) : el('span', { class: 'ed-stack-tog ed-stack-tog-none', 'aria-hidden': 'true' }));
  }
  return out;
}
/** The row controls on screen re-read their state in place (a list whose cards stay: the sidebar's unchanged signature). */
function syncRowControls(listEl, rows) {
  const byKey = new Map(rows.map((i) => [i.key, i]));
  for (const b of listEl.querySelectorAll('[data-ed-eye]')) {
    const s = rowSubject(byKey.get(b.dataset.edEye), b.dataset.edSub != null ? b.dataset.edSub : null), eye = s && EDITOR_ROW_EYE[s.kind];
    if (eye) paintEye(b, !!eye.get(s));
  }
  for (const b of listEl.querySelectorAll('[data-row-entry]')) {
    const s = rowSubject(byKey.get(b.dataset.edKey), b.dataset.edSub), m = s && rowMenuItems(s).find((x) => x.id === b.dataset.rowEntry && x.row);
    if (m) paintTog(b, m, s, !!m.row.on(s));
  }
}

// ── the PROPERTIES area (EDITOR_TREE props) ────────────────────────────────────────────────────────────────────────────
/** What only the Properties add to the old ⋯ entries (EDITOR_ROW_MENU's shape): '+ Layer' -- a Vector's new inner layer
 *  (editor/layers.js addInnerLayer, above the selected one, the old #drawLayerAdd's addVectorLayer path) or a Pixel's new
 *  paint layer (height-panel.js addPaintLayer, '+ Paint layer') -- then that new layer's row selected. */
const isVectorLayer = (id) => { const l = edLayer(id); return !!l && !isBrickLayerRecord(l) && !isLatticeLayer(edLayers(), l.id); };
/** A Bricks row: the feature's own, or one of its region layers'. */
const isBricksRow = (s) => s.kind === 'bricks' || (s.kind === 'layer' && isBrickLayerRecord(edLayer(s.id)));
/** The Bricks rows' Add layer (Fred 2026-12-27, "Bricks can't add strokes" -- "I want it to"): the regions BRICK_REGIONS
 *  declares `layerAdd` whose layer the board lacks (one layer per region: brickKindLayer), named in its label. */
const brickAddNames = () => brickLayersToAdd().map((r) => r.label).join(' + ');
export const PROPS_EXTRA = Object.freeze([
  Object.freeze({ id: 'addLayer', applies: (s) => s.kind === 'vector' || s.kind === 'inner' || (s.kind === 'layer' && isVectorLayer(s.id)) || s.kind === 'patch' || s.kind === 'paint'
      || s.kind === 'plot' || s.kind === 'pen' || (isBricksRow(s) && brickLayersToAdd().length > 0),
    label: (s) => (s.kind === 'patch' || s.kind === 'paint' ? 'Add a paint layer' : s.kind === 'plot' || s.kind === 'pen' ? 'Add a pen' : isBricksRow(s) ? `Add a ${brickAddNames()} layer` : 'Add a layer'), icon: () => '＋', uiIcon: () => 'row-add-layer',
    // the icon bar (owner 2026-12-23): "Add layer to <feature>", always there -- greyed when the feature takes no layers (the
    // Bricks: when each region it may add already has its layer)
    barTitle: (feature, s) => (s && isBricksRow(s) ? `Add a ${brickAddNames()} layer to ${feature}` : s && (s.kind === 'plot' || s.kind === 'pen') ? `Add a pen to ${feature}` : `Add layer to ${feature}`),
    barDisabled: (feature, s) => (s && isBricksRow(s) ? `${feature} already has its ${BRICK_REGIONS.filter((r) => r.layerAdd).map((r) => r.label).join(' and ')} layer` : `${feature} takes no layers`),
    async run(s) {
      // a Plot: a new pen on top (main/plot-controller.js addPen, one step; it fills the pen with lines' shapes), its row then picked
      if (s.kind === 'plot' || s.kind === 'pen') {
        const id = s.kind === 'pen' ? s.plot : s.id, pen = addPen(id);
        const item = pen ? treeItem(plotKey({ id })) || stackItems().find((i) => i.type === 'plot' && String(i.ref.id) === String(id)) : null;
        if (item) await FEATURE_TYPES.plot.pick(item, pen.id);
        _edScope = 'layer';
        refreshLayerStack();
        return;
      }
      if (isBricksRow(s)) { // its missing region layers back (B4's route, one undo step), the first one's row then selected
        const made = await addBrickRegions(brickLayersToAdd());
        const item = treeItem(STACK_BRICKS_KEY);
        if (made[0] && item) await FEATURE_TYPES.brick.pick(item, made[0].id); // its region's panels, armed (a region row's tap)
        _edScope = 'layer';
        refreshLayerStack();
        return;
      }
      if (s.kind === 'patch' || s.kind === 'paint') {
        const hp = await heightMod(); hp.pickHeightPatch(s.patch || s.id); await hp.addPaintLayer();
      } else {
        const ed = editor(), act = ed ? getActiveLayer(ed) : null;
        const anchor = s.kind === 'vector' ? (s.ids.includes(String(act)) ? act : s.ids[s.ids.length - 1]) : s.id;
        if (!ed || !(await withLoadingStageShownFirst('heightMask', () => addInnerLayer(ed, anchor)))) return;
      }
      _edScope = 'layer';
      refreshLayerStack();
    } }),
]);
/** A FEATURE row's Download (Fred 2026-12-25, "Can we save each feature image file independently" -- "Oui dans chaque
 *  feature"): that feature alone as its type's file, through its type's own exporter (main/download-menu.js
 *  FEATURE_DOWNLOADS, the ONE table: a type absent there has no entry). In both lists' row menus (EDITOR_TREE menu). */
const ROW_DOWNLOAD = Object.freeze({ id: 'download', applies: (s) => !!(s && s.feature), label: () => FEATURE_DOWNLOAD_LABEL, icon: () => '⤓', uiIcon: () => 'row-download',
  run: (s) => downloadFeature(featureOfRow(treeItem(s.feature))) });
/** A tree feature as main/download-menu.js reads it: { type, key, name (its row's), layerIds (its editor layers), patchId }. */
export function featureOfRow(item) {
  if (!item || item.fixed) return null;
  const T = FEATURE_TYPES[item.type];
  const layerIds = item.type === 'brick' ? item.ref.map((l) => String(l.id)) : item.type === 'draw' || item.type === 'lattice' ? idsOf(item).map(String) : [];
  return { type: item.type, key: item.key, name: T ? T.name(item) : item.key, layerIds, patchId: item.type === 'height' ? item.ref.id : null };
}
/** The icon bar's entries for subject `s`: the ONE action table's, in EDITOR_TREE props order. */
export const propsEntries = (s) => actionsFor(s, EDITOR_TREE.props.order);
/** The selected row's own name (the tree's row name: a feature's, or its layer row's). */
function selName(item, sel) {
  const fixed = STACK_FIXED_ROWS.find((f) => f.key === sel.key);
  if (fixed) return { feature: fixed.name(), icon: fixed.icon, layer: null, layerIcon: null };
  if (!item) return { feature: '', icon: '', layer: null, layerIcon: null };
  const T = FEATURE_TYPES[item.type];
  const sub = sel.sub != null && T.subRows ? T.subRows(item).find((x) => String(x.id) === String(sel.sub)) : null;
  return { feature: T.name(item), icon: T.icon, layer: sub ? sub.name : null, layerIcon: sub ? sub.icon : null };
}
/** The icon bar under the tree for the selection (owner 2026-12-23, "these should be 4 small icon button"): one small
 *  icon-only button per entry (title + aria-label; a toggle shows its state: aria-pressed; Delete red). No Name box: a click
 *  on the selected row's name renames it (beginRowRename). Built OUTSIDE the list: a list refresh leaves it in place. */
function renderEditorProps(sel) {
  const box = byId(EDITOR_TREE.props.id);
  if (!box) return;
  const item = sel.key ? treeItem(sel.key) : null;
  const s = item ? rowSubject(item, sel.sub) : null;
  const entries = propsEntries(s);
  const feature = selName(item, sel).feature;
  // an entry declared to stay in the bar greyed (barDisabled) when it does not apply to the selection
  const shown = sel.key ? EDITOR_TREE.props.order.map((id) => entries.find((m) => m.id === id)
    || (PROPS_EXTRA.find((m) => m.id === id && m.barDisabled) ? { off: PROPS_EXTRA.find((m) => m.id === id) } : null)).filter(Boolean) : entries;
  let actions = byId('edPropsActions');
  if (!actions) {
    box.replaceChildren(el('div', { class: 'ed-props-actions', id: 'edPropsActions', role: 'toolbar', 'aria-label': 'Actions on the selected layer' }));
    actions = byId('edPropsActions');
  }
  box.dataset.propsKind = s ? s.kind : (sel.key ? 'fixed' : 'none');
  const focusedId = typeof document !== 'undefined' && actions.contains(document.activeElement) ? document.activeElement.id : null;
  actions.replaceChildren(...shown.map((x) => {
    if (x.off) { // greyed: it does not apply here
      const b = el('button', { type: 'button', class: 'ed-props-btn', id: `edProps_${x.off.id}`, 'data-ed-prop': x.off.id, disabled: '', title: x.off.barDisabled(feature || 'This row', s), 'aria-label': x.off.barDisabled(feature || 'This row', s) });
      b.innerHTML = uiIconSvg(x.off.uiIcon());
      return b;
    }
    const m = x;
    const label = m.barTitle ? m.barTitle(feature, s) : m.label(s);
    const on = m.row ? !!m.row.on(s) : null;
    const b = el('button', { type: 'button', class: `ed-props-btn${m.row ? ` ed-props-tog${on ? '' : ' is-off'}` : ''}${m.id === 'delete' ? ' ed-props-danger' : ''}`,
      id: `edProps_${m.id}`, 'data-ed-prop': m.id, title: m.row ? `${label} (${on ? 'on' : 'off'})` : label, 'aria-label': label, ...(m.row ? { 'aria-pressed': String(on) } : {}) });
    b.innerHTML = entryIcon(m, s);
    return b;
  }));
  if (focusedId) byId(focusedId)?.focus?.();
}
/** An icon bar button tapped: its own run for the selection NOW (a refresh may have rebuilt the buttons), then the tree
 *  re-reads. */
async function runPropsEntry(id) {
  const sel = editorSelection();
  const item = sel.key ? treeItem(sel.key) : null;
  const s = item ? rowSubject(item, sel.sub) : null;
  const m = propsEntries(s).find((x) => x.id === id);
  if (!m) return false;
  await m.run(s, rowNow(sel.key, sel.sub));
  refreshEditorStack();
  return true;
}

// ── the title line (EDITOR_TREE path) ─────────────────────────────────────────────────────────────────────────────────
/** The title line's state: its chevron (open ⌄ / folded ›, its name saying what a tap does) and, folded, the selection it
 *  names ("Vector 1 › Layer 2", the layer bold). */
function renderEditorPath(sel, folded) {
  const toggle = byId(EDITOR_TREE.path.toggle);
  if (toggle) {
    const say = folded ? 'Show the layers' : 'Fold the layers';
    toggle.setAttribute('aria-expanded', String(!folded));
    toggle.setAttribute('aria-label', say);
    toggle.title = say;
    toggle.innerHTML = uiIconSvg(folded ? 'list-folded' : 'list-open');
  }
  const box = byId(EDITOR_TREE.path.text);
  if (!box) return;
  const item = sel.key ? treeItem(sel.key) : null;
  const n = selName(item, sel);
  const text = n.layer != null ? `${n.feature} ${EDITOR_TREE.path.sep} ${n.layer}` : (n.feature || '');
  box.dataset.path = text;
  box.title = text;
  box.replaceChildren(
    el('span', { class: `ed-path-feature${n.layer != null ? '' : ' ed-path-current'}`, text: n.feature || '' }),
    ...(n.layer != null ? [el('span', { class: 'ed-path-sep', 'aria-hidden': 'true', text: ` ${EDITOR_TREE.path.sep} ` }),
      el('span', { class: 'ed-path-layer ed-path-current', text: n.layer })] : []),
  );
}
// ── the list's separator (owner 2026-12-23: "maybe a second separator for the layer panel") ──────────────────────────────
/** THE LIST'S SEPARATOR: a grab bar between the list (its frame + the icon bar) and the panels below, dragged to set the
 *  list's height -- a SECOND instance of the editor's one splitter (editor/splitter.js makeSplitter, the drawer's own grab
 *  bar; same pill, same pointer / touch reading), not a second drag system.
 *    handle      its element (after #editorLayerProps)
 *    storageKey  the height, an app preference (localStorage: per device, never in a project), restored on open
 *    cssVar      what it sets on the pane (the list's box height; editor.css)
 *    minPanelPx  the settings panel's floor (owner 2026-12-27, his iPad: "don't allow the panel to be completely hidden"): the
 *                room under the separator never drops below it -- the first card's header + its first control row
 *                (measured 177 px at 820x1180 on a Bricks board: General line, "Look" header, "2D look" + its buttons).
 *                Held on a drag, on a stored height restored, and on a resize / rotation (a height stored on a taller screen).
 *    minPanelShare  the floor on a small pane: never more than this share of the room (list + panel) -- the 390x844 phone's room
 *                is ~265 px, where a flat 180 would cap the list below the 195 px it opens at (a jump on the first touch).
 *  A drag never moves the list by anything but the drag: a list already past its limit (a small screen) keeps its start height
 *  as that drag's ceiling, so the limit only stops it growing further.
 *  Limits otherwise are the natural ones (no snap): 0 .. the room the drawer content has below the list, less minPanelPx.
 *  (The list has no floor of its own: all the way up is its fold, a declared state.) All the way up = the list FOLDED (the phone: the same fold as its Layers button; the desktop: no rows shown);
 *  down from folded opens it. A tap returns it to its own height (the splitter's one declared size). */
export const EDITOR_LIST_SPLIT = Object.freeze({ handle: 'editorLayerStackSplit', storageKey: 'bspline.editor.layerListHeightPx', cssVar: '--ed-list-h', minPanelPx: 180, minPanelShare: 0.25 });
let _listSplit = null;
let _listDragStart = null; // the list's height as the current drag began (listMaxPx)
let _listPressing = false; // the separator is in the user's hand (a drag, a tap): only then does a size fold / unfold the list
function setListFold(on) {
  _edFolded = !!on;
  try { sessionStorage.setItem(EDITOR_LIST_FOLD.key, _edFolded ? '1' : '0'); } catch (_) { /* private mode */ }
}
const _listEl = () => byId(STACK_VIEWS.editor.list);
/** The list's box height now (0 folded). */
function _listPx() {
  const pane = byId(STACK_VIEWS.editor.pane), list = _listEl();
  if (!pane || !list || pane.classList.contains('is-folded')) return 0;
  return list.getBoundingClientRect().height;
}
/** The list's own height (no user height): its layout's rows (EDITOR_STACK_LAYOUTS maxRows) at the style's row height. */
function naturalListPx() {
  const list = _listEl();
  let rowH = 0;
  try { rowH = parseFloat(getComputedStyle(list).getPropertyValue('--ed-stack-row-h')) || 0; } catch (_) { /* no layout */ }
  return Math.round(editorStackLayout().maxRows * ((rowH || 34) + 3)); // editor.css: the list's own height
}
/** The room it may take: the drawer content's height minus everything above the separator but the list itself (the
 *  phone's content scrolls: measured in its own coordinates). */
function listRoomPx() {
  const host = byId('editorDrawerContent'), handle = byId(EDITOR_LIST_SPLIT.handle);
  if (!host || !handle) return 0;
  const above = handle.getBoundingClientRect().bottom - host.getBoundingClientRect().top + host.scrollTop - _listPx();
  return Math.max(0, host.clientHeight - above);
}
/** The panel's floor now: minPanelPx, but never more than minPanelShare of the room (list + panel). */
function panelFloorPx(room) { return Math.min(EDITOR_LIST_SPLIT.minPanelPx, Math.round(room * EDITOR_LIST_SPLIT.minPanelShare)); }
/** The list's tallest box: the room less the settings panel's floor. In the user's hand, never less than the height the drag
 *  started at (no jump on the first touch of a list already past it; it just cannot grow). */
function listMaxPx() {
  const room = listRoomPx();
  const lim = Math.max(room - panelFloorPx(room), 0);
  return _listPressing && _listDragStart != null ? Math.max(lim, Math.min(_listDragStart, room)) : lim;
}
function applyListPx(px) {
  const pane = byId(STACK_VIEWS.editor.pane);
  if (!pane) return;
  const L = editorStackLayout();
  const fold = L.fold && px <= 0;
  // the phone folds instead of a 0 px box (its last height stays for the next unfold); the desktop shows its title only
  if (!fold) pane.style.setProperty(EDITOR_LIST_SPLIT.cssVar, `${Math.round(px)}px`);
  if (L.fold && _listPressing && fold !== isListFolded()) {
    setListFold(fold);
    refreshEditorStack();
    if (!fold && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(STACK_UNFOLDED_EVENT));
  }
}
/** The stored height onto the pane (a refresh, the editor opened): the phone never restores a 0 (that is its fold). */
function restoreListPx(pane, L) {
  if (_listPressing) return;
  if (!pane.style.getPropertyValue(EDITOR_LIST_SPLIT.cssVar)) {
    let v = NaN;
    try { const raw = localStorage.getItem(EDITOR_LIST_SPLIT.storageKey); v = raw == null ? NaN : Number(raw); } catch (_) { /* private mode */ }
    if (Number.isFinite(v) && v >= 0 && !(L.fold && v === 0)) pane.style.setProperty(EDITOR_LIST_SPLIT.cssVar, `${Math.round(v)}px`);
  }
  // the height now on the pane (a stored one from a taller screen, or from before the floor): never past what leaves the
  // settings panel its floor. Only once laid out (a hidden editor reads no room); the stored value itself is left alone.
  const cur = parseFloat(pane.style.getPropertyValue(EDITOR_LIST_SPLIT.cssVar));
  const host = byId('editorDrawerContent');
  if (Number.isFinite(cur) && host && host.clientHeight > 0 && byId(EDITOR_LIST_SPLIT.handle)?.getClientRects().length) {
    const lim = listMaxPx();
    if (cur > lim && lim > 0) pane.style.setProperty(EDITOR_LIST_SPLIT.cssVar, `${Math.round(lim)}px`);
  }
}
function initListSplit() {
  const handle = byId(EDITOR_LIST_SPLIT.handle), list = _listEl();
  if (!handle || !list) return; // once per list (initEditorStack wires each list once)
  _listSplit = makeSplitter(list, {
    handle,
    axis: 'height',
    computeRawSize: (y, { startCoord, startSize }) => startSize + (y - startCoord), // dragging DOWN grows the list
    snaps: () => [{ name: 'own', px: naturalListPx() }],
    snapDistance: 0, // no snap: a release keeps the size it was let go at
    min: () => 0,
    max: listMaxPx,
    storageKey: EDITOR_LIST_SPLIT.storageKey,
    storage: 'local',
    // shown and laid out (the editor open): before that its first apply waits, restoreListPx sets the stored height
    enabled: () => handle.getClientRects().length > 0 && (byId('editorDrawerContent')?.clientHeight || 0) > 0,
    initialSnapName: 'own',
    applySize: applyListPx,
    readSize: _listPx,
    onDragStart: () => { _listPressing = true; _listDragStart = _listPx(); byId(STACK_VIEWS.editor.pane)?.classList.add('is-sizing'); },
    // the release's own size applies right after this (splitter.js onPointerUp): the hand leaves once it has
    onDragEnd: () => { queueMicrotask(() => { _listPressing = false; _listDragStart = null; byId(STACK_VIEWS.editor.pane)?.classList.remove('is-sizing'); }); },
  });
}
/** Fold / unfold the phone's tree. Unfolding at the drawer's peek (too little room for the floating tree) asks the drawer for
 *  room (STACK_UNFOLDED_EVENT: editor-drawer.js rises from peek only -- at half or full nothing moves). */
function setEditorFolded(on) {
  setListFold(on); // (the list's height is untouched: a fold keeps the last height its separator set for the next unfold)
  refreshEditorStack();
  if (!on && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(STACK_UNFOLDED_EVENT));
}

/** Re-reads the board and rebuilds the editor's tree (its rows hold no hosted fields and no inputs: a rebuild is always
 *  safe), then its path row and its Properties (both outside the list), and the panel scope (EDITOR_PANEL_SCOPES). */
export function refreshEditorStack() {
  const listEl = byId(STACK_VIEWS.editor.list), pane = byId(STACK_VIEWS.editor.pane);
  if (listEl) noteSelectionShown(); // the selection outline follows (main/selection-outline.js)
  if (!listEl || _drag || _edRenaming) return;
  const V = STACK_VIEWS.editor;
  const items = viewItems(V);
  const sel = editorSelection(stackItems());
  // a sub-layer picked elsewhere (the Height panel's list, a Brick tab) opens its row ONCE so it shows (openForSub)
  for (const i of items) openForSub(V, i.key, sel.key === i.key ? sel.sub : null);
  const L = editorStackLayout();
  const folded = L.fold && isListFolded();
  const scroll = listEl.scrollTop;
  listEl.innerHTML = '';
  // the fixed rows on top (STACK_DISPLAY fixedRows), then the top-only detail, the line, the body (each side reversed)
  for (const f of fixedItems()) listEl.appendChild(stackCard(V, f, { sel }));
  appendZones(listEl, V, items, sel);
  listEl.scrollTop = scroll;
  if (pane) {
    pane.classList.toggle('is-folded', folded);
    pane.dataset.layout = L.id;
    pane.dataset.listStyle = layerListStyle(); // the list's look (core/layer-list-style.js: a per-device preference)
    pane.style.setProperty('--ed-stack-max-rows', String(L.maxRows));
    restoreListPx(pane, L);
  }
  const title = byId('editorLayerStackTitle');
  if (title) title.textContent = EDITOR_TREE.title;
  const count = byId('editorLayerStackCount');
  if (count) count.textContent = `${items.length + STACK_FIXED_ROWS.length}`;
  const stl = sel.key && sel.key.startsWith('stl:') ? items.find((i) => i.key === sel.key) : null;
  const stlName = byId('editorStlName');
  if (stlName) stlName.textContent = stl ? FEATURE_TYPES.stl.name(stl) : '';
  renderEditorPath(sel, folded);
  renderEditorProps(sel);
  // the panels follow the selection (EDITOR_PANEL_SCOPES): the drawer content says the scope and the tab its rules read
  ensureScopeStyle();
  const host = byId('editorDrawerContent');
  if (host) host.setAttribute(PANEL_SCOPE_ATTR, panelScopeValue(_edMods.tabs ? _edMods.tabs.getEditorTab() : 'artwork', sel.sub != null ? 'layer' : 'feature'));
  // FEATURE_PANEL_REGIONS: the selected row's region (the Lattice's: its Lattice / Rails / Ties / Nodes / Contour panels)
  // (told to the editor -- its canvas action, the Stamp scope -- while it is up; the main app's own row does it otherwise)
  const selItem = sel.key ? items.find((i) => i.key === sel.key) : null;
  const region = editorUp() || !byId('layerStackList') ? applyRegion(selItem, sel.sub) : featureRegionOf(selItem, sel.sub);
  if (host) { if (region) host.setAttribute(REGION_ATTR, `${FEATURE_PANEL_REGIONS[selItem.type].tab}:${region}`); else host.removeAttribute(REGION_ATTR); }
  // the selected row in view (a long list scrolls to it)
  const row = sel.key ? byId(edRowId(sel.key, sel.sub)) || byId(edRowId(sel.key)) : null;
  if (row && !folded && typeof row.scrollIntoView === 'function' && listEl.scrollHeight > listEl.clientHeight) {
    const r = row.getBoundingClientRect(), b = listEl.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) listEl.scrollTop += r.top < b.top ? r.top - b.top : r.bottom - b.bottom;
  }
}
/** A chevron tapped (STACK_VIEWS chevron 'innerFold'): that feature's inner rows fold / unfold, in that view. */
function toggleSubs(V, key) {
  const open = _subsOpen[V.id];
  if (open.has(key)) open.delete(key); else open.add(key);
  if (V.id === 'sidebar') refreshLayerStack(); else refreshEditorStack();
}
/** The card an eye tap puts on screen BEFORE its write: hidden = not carved (owner 2026-12-24), so every eye re-carves.
 *  MEASURED (matrix blind, phone CPU x4, the sidebar Bricks eye): 213 ms blind before the rebuild's own card. */
export const EYE_STAGE = 'heightMask';
/** An eye tapped (a tree row's, or the path row's): the card first, its kind's own write, then the tree re-reads. */
function toggleEye(btn) {
  const s = rowSubject(treeItem(btn.dataset.edEye), btn.dataset.edSub != null ? btn.dataset.edSub : null);
  const eye = s && EDITOR_ROW_EYE[s.kind];
  if (eye) withLoadingStageShownFirst(EYE_STAGE, () => eye.set(s, !eye.get(s))).then(() => refreshBothStacks());
}

let _edDocWired = false;
const _edWiredLists = new WeakSet();
let _edPress = null; // the last press on the editor's list: { x, y, type }
/** What a click on the selected row renames from: its name text (a feature row's title, a layer row's name). */
const RENAME_TARGET = '.layer-card-title, .ed-stack-sub-name';
/** A click that stayed where its press was (its input's own threshold) and came from a pointer (a key's click: no rename). */
const isStillClick = (e) => !!_edPress && e.detail !== 0
  && Math.hypot(e.clientX - _edPress.x, e.clientY - _edPress.y) <= inputProfileFor(_edPress.type).clickThresholdPx;
/** A row's pick button from anywhere on the row (its head / its layer row), or null (the Thicken line, a gap). */
const rowPickOf = (t) => { const r = t && t.closest && t.closest('.ed-stack-sub, .layer-card-head'); return r ? r.querySelector('[data-ed-select]') : null; };
/** A finger's hold released on a row (armRowDrag onHold): that row's menu, where the finger was. */
const holdRowMenu = (pick, ev) => openRowMenu(pick.dataset.edSelect, pick.dataset.edSub != null ? pick.dataset.edSub : null, ev);
function initEditorStack() {
  const listEl = byId(STACK_VIEWS.editor.list);
  if (!listEl || _edWiredLists.has(listEl)) return false;
  _edWiredLists.add(listEl);
  if (!_regionWired && typeof document !== 'undefined') { _regionWired = true; document.addEventListener('brickRegionChanged', followBrickRegion); }
  loadTabs().then(() => refreshEditorStack(), () => {});
  // the Pixel Select drag reads which row is picked (owner 2026-12-27: the feature row moves the whole patch, a layer row its layer)
  // both stacks (the sidebar's activeSub reads it too; refreshLayerStack ends with the editor's)
  lazy.heightPanel().then((m) => { _edMods.height = m; if (m.setHeightRowScope) m.setHeightRowScope(() => _edScope); if (byId('layerStackList')) refreshLayerStack(); else refreshEditorStack(); }, () => {});
  // where the press was (a click that moved past its threshold is a drag's, never a rename) and by what (a finger's hold has
  // its own menu path: the browser's contextmenu it also fires is not a right-click)
  const treeBox = byId('editorLayerStackTree') || listEl; // the list + its title bar
  treeBox.addEventListener('pointerdown', (e) => { _edPress = { x: e.clientX, y: e.clientY, type: e.pointerType || 'mouse' }; }, true);
  treeBox.addEventListener('pointerdown', armListHold);
  // a right-click on the list's title bar or its empty area: the list's own menu (its style, for the whole list); a row's
  // menu is the row's own (the list's listener below)
  treeBox.addEventListener('contextmenu', (e) => {
    if (rowPickOf(e.target) || e.target.closest('input, textarea, .ed-stack-list > *')) return;
    e.preventDefault();
    if (_edPress && _edPress.type === 'touch') return;
    openListMenu(e);
  });
  listEl.addEventListener('pointerdown', (e) => armRowDrag(e, { onHold: holdRowMenu })); // ROW_DRAG; a finger's hold: the row menu
  listEl.addEventListener('click', swallowDragClick, true);
  listEl.addEventListener('click', (e) => {
    const eyeBtn = e.target.closest('[data-ed-eye]');
    if (eyeBtn) { toggleEye(eyeBtn); return; }
    const tog = e.target.closest('[data-row-entry]'); // a row toggle (the Lock: STACK_VIEWS rowToggles): its own write, no select
    if (tog) { runRowEntry(tog.dataset.edKey, tog.dataset.edSub, tog.dataset.rowEntry); return; }
    const caret = e.target.closest('[data-ed-caret]');
    if (caret) { toggleSubs(STACK_VIEWS.editor, caret.dataset.edCaret); return; }
    // a row: its name or anywhere on its head (as the sidebar's: rowTapOpens, "tapping anywhere on a row")
    const row = e.target.closest('[data-ed-select]') || rowPickOf(e.target);
    if (!row) return;
    const key = row.dataset.edSelect, sub = row.dataset.edSub != null ? row.dataset.edSub : null;
    const sel = editorSelection();
    // the row is the selection AND its panel is the one shown (bricks UI review B2: on the phone the editor opened with Wall
    // highlighted over the Vector tab -- a tap on Wall's name renamed it instead of switching the panel)
    const same = sel.key === key && String(sel.sub ?? '') === String(sub ?? '') && !!_edMods.tabs && _edMods.tabs.getEditorTab() === editorRowTab(key);
    // a click on the SELECTED row's name renames it in place (owner 2026-12-23: "you see how to rename a file in other soft,
    // its a single click on the text that open the input"): the first click selects, the next one on its name renames
    if (same && e.target.closest(RENAME_TARGET) && isStillClick(e) && renameRowInPlace(key, sub)) return;
    const open = rowTapOpen(STACK_VIEWS.editor, e.target); // a feature with layers: a folded one opens (never folds)
    selectEditorRow(key, sub).then(open.after);
  });
  // a double-click on a row's name: selected, then renamed (the click above may already have opened it)
  listEl.addEventListener('dblclick', (e) => {
    const row = e.target.closest('[data-ed-select]');
    if (!row || !e.target.closest(RENAME_TARGET) || _edRenaming) return;
    const key = row.dataset.edSelect, sub = row.dataset.edSub != null ? row.dataset.edSub : null;
    e.preventDefault();
    selectEditorRow(key, sub).then(() => { if (!_edRenaming) renameRowInPlace(key, sub); });
  });
  // a right-click on a row: its menu (a finger's hold opens it through armRowDrag; the browser's own long-press menu never)
  listEl.addEventListener('contextmenu', (e) => {
    const pick = rowPickOf(e.target);
    if (!pick) return;
    e.preventDefault();
    if (_edPress && _edPress.type === 'touch') return;
    openRowMenu(pick.dataset.edSelect, pick.dataset.edSub != null ? pick.dataset.edSub : null, e);
  });
  listEl.addEventListener('change', (e) => {
    const box = e.target.closest('.layer-card-enable');
    if (!box) return;
    const item = treeItem(box.closest('[data-stack-key]').dataset.stackKey);
    if (item && FEATURE_TYPES[item.type].enabled) FEATURE_TYPES[item.type].enabled.set(item, box.checked);
  });
  // the title line: its chevron or its word Layers folds / unfolds the list (a finger's hold on it opens the list's menu
  // instead: armListHold, its release's click swallowed)
  treeBox.addEventListener('click', swallowDragClick, true);
  for (const id of [EDITOR_TREE.path.toggle, 'editorLayerStackTitle']) byId(id)?.addEventListener('click', () => setEditorFolded(!isListFolded()));
  initListSplit();
  const props = byId(EDITOR_TREE.props.id);
  if (props) {
    props.addEventListener('click', (e) => { const b = e.target.closest('[data-ed-prop]'); if (b) runPropsEntry(b.dataset.edProp); });
  }
  if (typeof document !== 'undefined' && !_edDocWired) {
    _edDocWired = true;
    document.addEventListener('editorTabChanged', () => refreshEditorStack());
    document.addEventListener(LAYER_LIST_STYLE_EVENT, () => refreshEditorStack());
    if (typeof matchMedia === 'function') for (const L of EDITOR_STACK_LAYOUTS) if (L.query) { try { matchMedia(L.query).addEventListener('change', () => refreshEditorStack()); } catch (_) { /* old engines */ } }
  }
  return true;
}

function renderAddPickers() {
  for (const picker of ADD_PICKERS) {
    const grid = byId(picker.grid);
    if (!grid || grid.childElementCount) continue;
    // the declared heading: a label (a div, never a button -- the picker's options, its keys and the board's options are buttons)
    if (picker.heading) grid.appendChild(el('div', { class: 'icon-grid-menu-heading', id: `${picker.prefix}heading`, role: 'presentation', text: picker.heading }));
    for (const type of FEATURE_ADD_TYPES) {
      const T = FEATURE_TYPES[type];
      const icon = el('span', { class: 'layer-add-icon', 'aria-hidden': 'true' });
      const svg = featureIconSvg(type); // the feature's icon (main/feature-icons.js FEATURE_ICONS), as its rows show it
      if (svg) icon.innerHTML = svg; else icon.textContent = T.icon;
      const b = el('button', { type: 'button', class: 'cad-btn layer-add-option', id: `${picker.prefix}${type}`, title: `Add a ${T.label} feature`, 'aria-label': `Add a ${T.label} feature` },
        [icon, el('span', { class: 'layer-add-label', text: T.label })]);
      b.addEventListener('click', () => { pickAddType(type, picker); });
      grid.appendChild(b);
    }
    notoEmojify(grid); // a type with no feature icon: its glyph as a Noto picture, before the chip copies a tile (mountIconGrid)
    mountIconGrid(grid, { label: picker.label, ids: picker.ids, menu: !!picker.menu, hover: picker.hover || null });
  }
}

/** Wire the stack. `hooks.onChange`: rebuild the 3D (a new stamp order). */
export function initLayerStack(hooks = {}) {
  _hooks = { onChange: hooks.onChange || (() => {}) };
  const listEl = byId('layerStackList');
  if (!listEl) return false;
  if (!_plotSub) _plotSub = onPlotChange(() => { refreshLayerStack(); refreshEditorStack(); }); // a Plot changed (main/plot-controller.js): both lists re-read
  renderAddPickers();
  for (const view of Object.values(STACK_VIEWS)) syncViewTitle(view); // each view's own title word (STACK_VIEWS title)
  const V = STACK_VIEWS.sidebar;
  // ROW_DRAG: a row's head (a mouse moves; a finger holds, then moves), or the Thicken line's handle; a finger's hold
  // released without moving: the row's menu (as in the editor)
  listEl.addEventListener('pointerdown', (e) => { _sidePress = e.pointerType || 'mouse'; }, true);
  listEl.addEventListener('pointerdown', (e) => armRowDrag(e, { onHold: (pick, ev) => openRowMenu(pick.dataset.edSelect, pick.dataset.edSub != null ? pick.dataset.edSub : null, ev, V) }));
  listEl.addEventListener('click', swallowDragClick, true);
  listEl.addEventListener('click', (e) => {
    // a row's eye: its own write, nothing is selected
    const eyeBtn = e.target.closest('[data-ed-eye]');
    if (eyeBtn) { toggleEye(eyeBtn); return; }
    const tog = e.target.closest('[data-row-entry]');
    if (tog) { runRowEntry(tog.dataset.edKey, tog.dataset.edSub, tog.dataset.rowEntry); return; }
    const caret = e.target.closest('[data-ed-caret]');
    if (caret) { toggleSubs(V, caret.dataset.edCaret); return; }
    if (e.target.closest('.layer-card-handle')) return;
    const lineHit = e.target.closest('[data-stack-line]') || e.target.closest('.layer-thicken-line > .layer-card-head');
    if (lineHit) { selectSidebarRow(lineHit.closest('[data-stack-key]')?.dataset.stackKey || THICKEN_LINE_KEY); return; }
    // a row (its name, its icon, anywhere on its head) or a layer row: it becomes the selection, its card shows below
    const pick = e.target.closest('[data-ed-select]') || rowPickOf(e.target);
    if (!pick) return;
    const open = rowTapOpen(V, e.target); // a feature with layers: a folded one opens (never folds)
    selectSidebarRow(pick.dataset.edSelect, pick.dataset.edSub != null ? pick.dataset.edSub : null).then(open.after);
  });
  // a right-click on a row: its menu (a finger's hold opens it through armRowDrag; the browser's own long-press menu never)
  listEl.addEventListener('contextmenu', (e) => {
    const pick = rowPickOf(e.target);
    if (!pick) return;
    e.preventDefault();
    if (_sidePress === 'touch') return;
    openRowMenu(pick.dataset.edSelect, pick.dataset.edSub != null ? pick.dataset.edSub : null, e, V);
  });
  // the card under the list: its head folds it, its Stamp box writes the row's 3D switch, "Edit in 2D" opens the editor on it
  const cardEl = byId(V.card);
  if (cardEl) {
    cardEl.addEventListener('click', (e) => {
      const door = e.target.closest('[data-stack-door]');
      if (door) { openStackRowInEditor(door.dataset.stackDoor, door.dataset.stackDoorSub != null ? door.dataset.stackDoorSub : null); return; }
      const fold = e.target.closest('[data-card-group-toggle]'); // a region group's fold (FEATURE_PANEL_REGIONS mirror)
      if (fold) { const k = fold.dataset.cardGroupToggle; if (_groupFolded.has(k)) _groupFolded.delete(k); else _groupFolded.add(k); refreshLayerStack(); return; }
      if (e.target.closest('.layer-card-detail-stamp')) return; // its box: 'change' below
      const head = e.target.closest('.layer-card-detail-head');
      const stacked = head && head.id === 'layerStackCardHead' ? head.closest('.layer-card-stacked') : null;
      if (stacked && headIsPinned(head, stacked)) { scrollUnderPinned(stacked); return; } // pinned over its layer part: back up, not a fold
      if (head) toggleCardFold(head.id === 'layerStackCardLayerHead');
    });
    cardEl.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('layer-card-detail-head')) { e.preventDefault(); toggleCardFold(e.target.id === 'layerStackCardLayerHead'); }
    });
    cardEl.addEventListener('change', (e) => { if (e.target.id === 'layerStackCardStamp') setCardStamp(e.target.checked); });
  }
  initEditorStack();
  const follow = byId('stampLatticeFollow'); // a Lattice region's "Same as lattice / Own setting" (it moves with the Stamp block)
  if (follow && !follow.dataset.wired) {
    follow.dataset.wired = '1';
    follow.addEventListener('click', (e) => { const b = e.target.closest('button[data-value]'); if (b) setStampFollow(b.dataset.value === 'own'); });
  }
  const t = byId('thickenSettings');
  if (t) for (const ev of ['input', 'change']) t.addEventListener(ev, () => syncThickenStates());
  if (!_docWired && typeof document !== 'undefined') {
    _docWired = true;
    const refresh = () => refreshLayerStack();
    // 'stampTargetChanged': main/stamp/summary.js STAMP_TARGET_CHANGED (a stamp setting edited: the Draw card's summary)
    // 'editorModeChanged': the editor opened (its open sets a mode): an editorHome block (HOSTED) goes back into it
    for (const ev of ['editorLayersChanged', 'stlLayersChanged', LAYER_STACK_STALE, 'brickSettingsRestored', 'editorCommit', 'stampTargetChanged', 'editorModeChanged']) document.addEventListener(ev, refresh);
    document.addEventListener(SEAT_REPORT_EVENT, () => syncRowNotes()); // a build's Flat readout: only the note lines repaint
    // a Mesh picked in the 3D view (main/stl-panel.js pickStlLayer): its row becomes the selection, its card unfolded
    document.addEventListener('stlCardOpened', (e) => { const id = e && e.detail ? e.detail.id : null; if (id != null) { _side = { ..._side, key: `stl:${id}`, scope: 'feature' }; _cardFolded = false; } refreshLayerStack(); });
    // the Thicken settings written without a tap in their panel (an undo, a load, a pull): the label from its one function
    document.addEventListener(THICKEN_SETTINGS_SYNCED, () => syncThickenStates());
    document.addEventListener('stlLayersChanged', () => {
      if (!_pendingAdd || _pendingAdd.type !== 'stl') return;
      const fresh = (P.stlLayers || []).filter((r) => r && !_pendingAdd.before.has(r.id));
      if (!fresh.length) return;
      _pendingAdd = null;
      landAboveLine(`stl:${fresh[fresh.length - 1].id}`);
      refreshLayerStack();
    });
  }
  refreshLayerStack();
  return true;
}
let _docWired = false;
let _sidePress = null; // the last press on the sidebar's list: its pointer type (a finger's hold has its own menu path)

/** Tests: forget the UI state. */
export function _resetLayerStackForTests() {
  _lastSig = null; _regionSent = null; _groupFolded.clear(); _mirrored.clear(); _side = { key: null, scope: 'feature', seenActive: undefined }; _ownPick = 0; _cardHold = null; if (_cardRo) { _cardRo.disconnect(); _cardRo = null; } _cardRoOn = null; _cardFolded = false; _layerFolded = false; _scrolledFor = null; _cardSig = null; _pickAnchor = null; _drag = null; _dirty = false; _rendering = false; _pendingAdd = null; _hooks = { onChange: () => {} };
  _edFolded = null; _edStlKey = null; _edPlotSub = null; _listSplit = null; _listPressing = false; _listDragStart = null; _swallowClick = false; _edRenaming = false; _edScope = 'layer'; _edPress = null;
  for (const v of Object.keys(_subsOpen)) _subsOpen[v].clear();
  for (const v of Object.keys(_subSeen)) _subSeen[v].clear();
}
