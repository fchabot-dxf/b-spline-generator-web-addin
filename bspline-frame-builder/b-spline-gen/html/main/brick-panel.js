/**
 * main/brick-panel.js — F35 item 1: the Brick tab's UI wiring. A declared
 * tool list (BRICK_TOOLS below) + a set picker + the common controls every
 * tool shares (Scale/Grout/Relief/Height/Suppression/Clumping/Seed), all
 * reading/writing the ONE shared `P.brickSettings` (core/state.js).
 *
 * This is the "main/" glue layer specifically because editor/ files never
 * import core/state.js directly (an existing, deliberate boundary — the
 * editor stays reusable/standalone; main/*-panel.js modules are the only
 * things that bridge app state to editor behavior). `editor._brickSettings`
 * is set to the SAME object as `P.brickSettings` (mutated in place by this
 * panel's own sliders, never replaced) right before arming the Brush mode,
 * so brickBrushHandler.finish() always reads live values with no re-sync.
 *
 * `window.svgEditor` (app-init.js) is created LAZILY, the first time the
 * SVG editor modal opens — it does NOT exist yet when this panel's own
 * initBrickPanel() runs at app start. Every tool action below reads
 * `window.svgEditor` fresh at the point of use instead of caching it.
 */
import { P, saveLastSession, scheduleSessionSave, RESOLUTIONS, effectiveExportSpacing } from '../core/state.js';
import { withLoadingStageShownFirst, beginLoadingSequence } from '../core/loading-signal.js';
import { recordBoardStep, boardMatchesNewestStep } from '../core/history.js';
import { joinRebuildHold } from '../core/engine/scheduler.js';
import { showToast } from '../core/toast.js';
import {
  runBricks, runBricksPreview, runBricksOutlinePreview, buildRibbonPrimitives, layerOfElement, BRICK_KINDS,
  BRICK_STRIPE_STYLES, DEFAULT_STRIPE_STYLE_PICKS, brushExclusions, wallLayoutFor, wallPatternIconSvg,
  accentIconSvg, syncAccentHighlight, wallBrickPolygons,
  BRICK_SET_IDS, brickTypesFor, isStoneWallPattern, frameModeOfSet, elementSetId, isRockFrame, brickRecordNode, BRICK_LAID_ATTR, brickElementAt, showElementSelection, isRunningBond,
  syncRunAccentHighlight,
  elementGroutWidth, elementEdgeRadius, JOINT_ELEMENT, patternParamsFor,
  elementSize, elementGroutDepth, elementGroutProfile, elementOverride, elementPatternDefaults, ELEMENT_LOOK_MAPS, GROUT_PROFILES,
  topBiasOf, frameSuppressionOf, windowSurroundOf, SURROUND_NONE, SURROUND_FOLLOW, SURROUND_CORNER_LIST, frameBandsOf, frameCornerIconSvg, framePresetIconSvg, framePresetTileSvg, wallPatternTileSvg, frameCornerEffectFor,
  FRAME_FAN_CENTRES, frameFanCentreOf, fanCentreIconSvg, frameHasFanFor, strokeLaysRustic, strokeLayRules,
  addWallAreaStroke, clearWallAreas, wallAreaRecords, withWallFields, patternSetId,
  brushStrokeSettings, restyleBrushStroke, groutCutPolylines, strokesFollowGlobals, STROKE_FOLLOWS_GLOBAL, STROKE_FOLLOWS_QUICK_SET,
  groutPaintOf, repaintGrout, GROUT_ELEMENT_KINDS, GROUT_PAINT_DEFAULT, elementsWithoutGrout, forceRegenerateOwnedBrickElements,
  heightPickBricks, showHeightPicks, frameBlockAt, frameBrickAt, showBlockMarks, blocksRefusal,
  frameOptionFitFor, frameBandRowsOf, frameBandRowsShown, frameBottomEdgeOf, frameArchOf, frameSillsOf, frameSillSizeOf, frameSillRangeFor, SILL_SIZE_DEFAULT, TOP_BIAS_DEFAULT, FRAME_SUPPRESSION_DEFAULT,
  BRUSH_STRIPES, brushStripesShown, deleteBrushStroke,
  quoinIconSvg, frameQuoinRisksFor, frameQuoinRiskCtx, frameQuoinOf, frameLaidStackDepthFor, frameQuoinBoardFor, frameCornerStonesFor, frameQuoinStoneInFor,
  removableAt, removedBrickPolygons, removedBrickMatches, showRemovedSpots, setBrickRemovalsSource,
  presetHasOrnament, motifHasOrnament, frameOrnamentStyleOf, frameOrnamentNotesFor, frameOrnamentRolesFor,
  boardLaysAccents, accentLiftOf, frameLaidAccentsOf,
} from '../editor/editor-brick-tool.js';
import { ORNAMENT_PROFILES, ORNAMENT_RELIEFS, ORNAMENT_AXIS_LABELS, ORNAMENT_RESOLUTION_NOTE, ORNAMENT_MOTIFS, isFillMotif, ornamentIconSvg } from '../core/bricks/ornaments.js';
import { ORNAMENT_FAMILIES, ORNAMENT_ROLES, ORNAMENT_FILL_PARAMS, ORNAMENT_NONE, ORNAMENT_FROM_PRESET, ornamentFamilyMotifs, ornamentPickOf } from '../core/bricks/ornament-families.js'; // ornament-families (Fred 2026-12-31)
import { QUOIN_TYPES, QUOIN_PARAMS, QUOIN_PARAM_GROUPS, QUOIN_CUSTOM, QUOIN_GENERATED, QUOIN_LEGACY_WRAP, quoinParamsOf, quoinPickId, quoinRowShown, generateGoodQuoin } from '../core/bricks/quoin-types.js';
import { isUserLocked, toastLayerLocked, BRICK_ELEMENT_ATTR } from '../editor/layers.js';
import { HEIGHT_STEP_IN, pickedIndices, togglePick, sharedLevel, setPickedLevel, stepPickedLevel, resetPicked, heightedCount, toggleRemoval, staleRemovals } from '../core/bricks/height-records.js';
import { openColorMosaic } from '../editor/editor-color.js';
import {
  ACCENT_PRESETS, ACCENT_CUSTOM, DEFAULT_ACCENT, toggleAccentClick, ACCENT_LEVEL_RANGE, ACCENT_TILE,
  ACCENT_TILE_LIMITS, ACCENT_TILE_UNITS, PATTERN_BUILDER_SCOPE, makeTile, tileOf, userPatternFrom, accentOfUserPattern,
  accentLayInput, BOND_CUSTOM, isCustomBondTile, blankBond, resizeBond, pieceOfCells, bondTogglePiece, bondJoin, bondSplit,
  bondShift, wallPatternOfBase, accentPresetsForPattern, accentPresetById, accentOptionValues, accentPanelFor,
} from '../editor/brick-accents.js';
import { commitEdit } from '../editor/editor-commit.js';
import { registerUndoPart } from '../editor/undo-parts.js';
import { BRICK_CONTROL_REQUIRES, requirementMet, FRAME_NEEDS_A_FRAME, cornerFact, FAN_FACT, FRAME_BANDS_FACT, STROKE_RUSTIC_FACT, PICKED_STROKE_RUSTIC_FACT, KEPT_FACT, keptRowFacts } from './brick-control-requires.js';
import { ENGINE_OPTIONS } from '../core/bricks/index.js';
import { frameContext } from '../editor/editor-frame-profile.js';
import { frameContourSilhouette, hasFrame } from '../editor/contour-from-frame.js';
import { rectToPrimitives, insetWindowOuterRect } from '../core/inset-window.js';
import { getFrameRecord } from '../core/frame-record.js';
import { FRAME_PRESETS, BRICK_SETS, brickTypesAnywhere, QUOIN_VARIANT_OF, BRICK_PATTERNS, brickSetById, EDGE_TAPER, FRAME_PICKER, framePickOf, framePickPreset, WALL_SITS, wallSitsOf, heightModelOf, frameTakesUnevenLengths, TOP_PROFILES, BAND_MOTIFS, ridgeAngleOf, patternDefaultsOf } from '../core/bricks/library.js';
import { applyBrickPalette } from '../editor/brick-palette-style.js';
import { paletteOf, lookModeOf, ROLES_FOR_KIND, ROLE_LABELS, BRICK_PALETTE_CHANGED, PALETTE_KINDS } from '../core/bricks/palette.js';
import { framePresetsForTemplate, FITS_FRAME_LABEL } from '../core/bricks/frame-families.js';
import { setEditorTab, getEditorTab } from './editor-tabs.js';
import { EDITOR_TOOL_BAR, registerToolBarTab, syncToolBar } from './editor-tool-bar.js';
import { renderTabStrip } from '../editor/tab-strip.js';
import { BRICK_SURFACE_STYLES, BRICK_FINISHES, surfaceStyleById, wearInAtWear, wearPairOnLine } from '../editor/brick-surface-styles.js';
import { brickToolIconSvg } from '../editor/brick-tool-icons.js';
import { paintBrickRowIcons, applyBrickTabSections, brickTabOfControl, buildBrickDrawerTree, syncBrickDrawerTree, openBrickBranch, BRICK_REGIONS, regionOfLayerKind } from './brick-tab-sections.js';
import { FRAME_LABELS, UI_LABELS } from '../core/frame-labels.js';
import { mountIconSelect, refreshIconSelect, mountIconGrid, isIconGrid, PICKER_TILE } from './icon-select.js';
import { attachNumberSteppers } from './stepper-steps.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { LUCIDE_SVG } from '../core/lucide-svg.js';
import { uiIconSvg } from '../core/icons.js';
import { BRICK_SETTING_ATTR } from './easy-mode.js';

/** The declared tool list (Fred's own UI lock: "a declared tool list
 * [{id,label,icon,settingsSection,engineEntry}]... more tools added as data
 * entries plus their engine function, no UI rework"). `settingsSection` names
 * the DOM id of that tool's own settings block, shown ONLY while it's the
 * active tool (syncToolSections, below) -- null for a tool with none of its
 * own (Scissors/Stripe act on an existing stroke, no settings to show).
 * F35 item 16 follow-up (Fred, live use: "shows every section at once, can't
 * tell what applies"): Brush was the only consumer when this field was first
 * declared (a direct `_activeTool === 'brush'` check, not worth generalizing
 * for one); Wall and Frame needing the exact same treatment is the 3rd
 * consumer that justifies the declared table this always meant to become.
 * `run` is this file's own entry point for that tool (not re-exported --
 * core/bricks/ itself stays engine-agnostic of "how a UI triggers it"). */
// `iconSvg` (F35 item 24 step 2): the tool's line icon (editor/brick-tool-icons.js); `icon` = the text fallback
// `tab` (F35 item 43, Fred: "a tab system instead of a left toolbar"): the tool's tab in the Brick panel's strip --
// `order` after General, `label` the short name under the icon. `tabOf` (advisor, v2 review): a tool with no tab of
// its own, reached as a sub-tool of that tool's tab (Stripe acts on brush strokes: Brush > Stripe).
const BRICK_TOOLS = [
  // `ownsSet` (F35 item 23): the tool lays an ELEMENT with its own brick set (P.brickSettings.setIds[tool id]);
  // the Set row edits the active tool's.
  // Fred 2026-12-27 ("I want a grout cut and a brick stroke as separate tools"): the Brush is the BRICK STROKE tool (its id
  // and button stay 'brush': saved boards, tests and the matrix name it); the Grout cut is its own tool below
  { id: 'brush', buttonId: 'brickTool_brush', iconSvg: () => brickToolIconSvg('brush'), label: 'Brick stroke', icon: '✏️', settingsSection: 'brickBrushSection', ownsSet: true,
    tab: { order: 3, label: 'Brick stroke' },
    subTools: ['draw', 'select'], // F35 item 36 (Fred 2026-12-27: "Stripe is stupid" -- the Stripe sub-tool is gone)
    // brick regions (Fred 2026-12-25): the Raised brush MERGED into the Brush -- its Lift (0 = a plain stroke) is the Brush's
    // own setting (BRUSH_RAISED); a stroke drawn raised freezes { levelIn, strokeMode: 'bricks' } as the Raised brush's did;
    // a plain one carries neither (as every Brush stroke before). Its mode is always bricks (the Grout cut is a tool now).
    strokeOverrides: () => brushRaisedOverrides({ ...P.brickSettings, [BRUSH_RAISED.modeKey]: BRUSH_RAISED.mode }),
    hint: 'Click here, then drag a stroke on the canvas to lay bricks along it.' },
  // Fred 2026-12-27: the GROUT CUT tool -- a stroke that cuts a joint through the bricks it crosses (the stored strokeMode
  // 'grout', as the Raised brush's Grout cut mode froze it: saved cuts unchanged). A variant of the Brush (its strokes, its
  // joint); no panel of its own (its joint is the strokes' own, Size & joint). Shown once the engine lists 'groutCut'.
  { id: 'groutCut', buttonId: 'brickTool_groutCut', variantOf: 'brush', iconSvg: () => brickToolIconSvg('groutCut'), label: 'Grout cut', icon: '⌇',
    settingsSection: null, sharedRows: false, tab: { order: 4, label: 'Grout cut' },
    strokeOverrides: () => ({ levelIn: _brushLevel(P.brickSettings), strokeMode: 'grout' }),
    hint: 'Drag across bricks to cut a grout joint through them: the bricks either side stay.' },
  // `generates` (audit C9): Generate re-lays this tool's output, so the pinned Generate shows for it.
  // Brush/Scissors/Stripe act on drawn strokes, whose settings freeze at draw time.
  // `lays` (audit C1): the ONE element kind this tool lays (editor-brick-tool.js BRICK_KINDS). Since item 27 a
  // setting change lays it at once; Generate re-lays it (audit B7: the hints say so).
  // (a REGION's canvas tools are their own entries below, `regions` naming the regions that offer them: Fred 2026-12-28)
  { id: 'wall', buttonId: 'brickTool_wall', iconSvg: () => brickToolIconSvg('wall'), label: 'Wall', icon: '🧱', settingsSection: 'brickWallSection', generates: true, lays: 'wall', ownsSet: true,
    // brick regions (Fred 2026-12-25, "bricks = regions, not tools"): no tool button -- the Wall is a REGION, picked by its
    // row in Layers or a tap on its bricks (BRICK_REGIONS below); its canvas tools show in the top bar while it is picked
    hint: 'Fills the frame\'s interior with bricks (the whole board when there is no frame). Change a setting to lay it; Generate re-lays.' },
  { id: 'frame', buttonId: 'brickTool_frame', iconSvg: () => brickToolIconSvg('frame'), label: FRAME_LABELS.brick, icon: '⬚', settingsSection: 'brickFrameSection', generates: true, lays: 'frame', ownsSet: true,
    hint: 'Bands of bricks along the frame\'s outer edge (the board\'s edge when no frame template is picked). Change a setting to lay them; Generate re-lays.' },
  // F35 item 3: arm the EXISTING, unmodified editor cut/stripe modes --
  // a Brush stroke's own spine is a plain <line> chain, already isCuttable
  // (editor-cut-tool.js) with zero changes needed there. Only applies to
  // Brush strokes today (Wall/Frame have no drawn spine to tap -- see
  // editor-brick-tool.js's own header on why that's a deliberate scope,
  // not an oversight).
  // sharedRows: false (audit v2 N7) -- a cut keeps each piece's draw-time settings, so the shared rows do nothing
  { id: 'scissors', buttonId: 'brickTool_scissors', iconSvg: () => brickToolIconSvg('scissors'), label: 'Scissors', icon: '✂️', settingsSection: null, sharedRows: false,
    tab: { order: 5, label: 'Scissors' },
    hint: 'Tap a brush stroke to split it -- each piece regenerates its own bricks independently once moved apart.' },
  // (the Stripe tool is gone -- Fred 2026-12-27, "Stripe is stupid": a stroke striped before keeps its runs, laid as before
  // from its spines' STRIPE_ATTR and the board's stripe styles, editor-brick-tool.js reconstructChains)
  // REGION TOOLS (Fred 2026-12-28, "start editor tools"; his 2026-12-25 rule "if a setting needs the editor it is a tool" and
  // 2026-12-21 "all tools in the top bar"): a selected region's canvas tools are TOP-BAR tools after the stroke tools, shown
  // while one of their `regions` (the region tools' ids: BRICK_REGIONS `tab`) is selected -- the panel's sub-mode row is
  // gone. `action`: the region's sub-tool it arms (BRICK_SUB_TOOLS: its label, hint, editor mode and settings row);
  // `uiIcon`: its Lucide icon (core/icons.js UI_ICONS). Arming one keeps the region (its panels stay); its behaviour,
  // its undo steps and its settings row (EDITOR_TOOL_BAR.brick 'wall.area' ...) are the sub-tool's, unchanged.
  { id: 'select', action: 'select', always: true, regions: ['wall', 'frame', 'brush'], buttonId: 'brickTool_select', uiIcon: 'brick-select', tab: { order: 2 } }, // order 2: FIRST in the bar; `always`: shown in EVERY state (Fred 2026-12-29: "toujours") -- on a Wall / Frame it is the region's Select, on a Strokes region, a Brick stroke, Grout cut, Scissors or no tool it arms the Brick stroke's own Select sub-tool (the Draw / Select row)
  { id: 'area', action: 'area', regions: ['wall'], buttonId: 'brickTool_area', uiIcon: 'brick-area', tab: { order: 7 } },
  { id: 'heights', action: 'heights', regions: ['wall', 'frame'], buttonId: 'brickTool_heights', uiIcon: 'brick-heights', tab: { order: 8 } },
  { id: 'pick', action: 'pick', regions: ['wall'], buttonId: 'brickTool_pick', uiIcon: 'brick-pick', tab: { order: 9 } },
  { id: 'blocks', action: 'blocks', regions: ['frame'], buttonId: 'brickTool_blocks', uiIcon: 'brick-blocks', tab: { order: 10 } },
  // Fred 2026-12-28 (the automatic Missing bricks retired: hand removal replaces it): REMOVE, on every region -- a tap takes the
  // brick under it out, a tap on a removed spot brings it back (P.brickSettings.removals, core/bricks/height-records.js)
  { id: 'remove', action: 'remove', regions: ['wall', 'frame', 'brush'], buttonId: 'brickTool_remove', uiIcon: 'brick-remove', tab: { order: 11 } },
];
/** The region tools (BRICK_TOOLS entries with an `action`), in their bar order. */
export const brickRegionTools = () => BRICK_TOOLS.filter((t) => t.action).sort((a, b) => a.tab.order - b.tab.order);
/** The region tools region tool `regionTool` ('wall' / 'frame') offers, in bar order (none for a stroke tool, none with no region). */
export const regionToolsOf = (regionTool) => brickRegionTools().filter((t) => t.regions.includes(regionTool));

/** F35 item 43: the Brick panel's TAB STRIP = General (not a tool: the board-wide settings; picking it leaves the
 *  active tool as it is) + one tab per BRICK_TOOLS entry that declares `tab`, in its declared order. A tab's button
 *  keeps the tool's `buttonId`, so a click on it is a click on the tool. */
// `generates: false` (Fred 2026-10-10: "in the General tab the Generate button has no purpose"): General holds only the
// board-wide settings; each element's tab keeps its own Generate (BRICK_TOOLS' `generates`)
export const BRICK_GENERAL_TAB = Object.freeze({ id: 'general', buttonId: 'brickTab_general', label: 'General', generates: false,
  iconSvg: () => brickToolIconSvg('general'), title: 'General -- the board-wide brick settings (every element)' });
// phase 4: the strip is the TOOL row (General is a branch of the drawer tree, main/brick-tab-sections.js BRICK_DRAWER_TREE)
// (a region tool's name and hint are its sub-tool's, BRICK_SUB_TOOLS; its icon its UI_ICONS entry)
export const brickTabs = () => BRICK_TOOLS.filter((t) => t.tab).sort((a, b) => a.tab.order - b.tab.order)
  .map((t) => (t.action
    ? { id: t.id, buttonId: t.buttonId, label: BRICK_SUB_TOOLS[t.action].label, iconSvg: () => uiIconSvg(t.uiIcon) || '',
      title: `${BRICK_SUB_TOOLS[t.action].label} -- ${BRICK_SUB_TOOLS[t.action].title}`, regionTool: true }
    : { id: t.id, buttonId: t.buttonId, label: t.tab.label, iconSvg: t.iconSvg, title: `${t.label} -- ${t.hint}` }));
/** F35 item 43 (each setting's scope declared once): the panel's shared rows. 'global' = board-wide, shown ONLY in the
 *  General tab; 'element' = edits the active tool's element, shown in its tab (not for a tool with sharedRows: false);
 *  'both' = General AND the element tabs. Brick-tab v2 (Fred, 2026-10-07): the grout paint (Colour + Edge) is General's
 *  own "Look" section and Suppression .. Seed its Crumble / Randomness sections (main/brick-tab-sections.js), so the
 *  Grout and Scatter blocks -- the only 'both' and the other 'global' scope -- are gone. */
export const BRICK_ROW_SCOPES = Object.freeze({
  brickSharedSet: 'element', brickSizeBlock: 'element', brickGroutWidthRow: 'element', brickGroutDepthRow: 'element', // Fred 2026-10-11: size + joint per element
});

let _activeTool = null;
/** The armed element's tab (its `tabOf`'s), or General with no tool. Phase 4: General is a branch of the drawer tree,
 *  open beside the armed element's -- no longer a tab that hides it. */
export function activeBrickTab() {
  const tool = BRICK_TOOLS.find((t) => t.id === _activeTool);
  if (!tool) return BRICK_GENERAL_TAB.id;
  return tool.tabOf || tool.id;
}
let _syncTabs = null;
/** Brings up the tab that shows control `id` (BRICK_ROW_SCOPES): General for a global block, the active tool's tab for an
 *  element block ('both' and a tool section show where they are). For code that sends the user (or the brick matrix) to
 *  a setting -- a control hidden by the other tab is never mistaken for a greyed-out one. */
export function revealBrickControl(id) {
  const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
  if (!el) return false;
  // Brick-tab v2: a control in a declared section belongs to that section's tab (a shared row: the active tool's)
  const sectionTab = brickTabOfControl(el);
  if (sectionTab) {
    if (sectionTab === BRICK_GENERAL_TAB.id) openBrickBranch(BRICK_GENERAL_TAB.id);
    else if (sectionTab === activeBrickTab()) openBrickBranch(sectionTab); // a branch the user folded
    return true;
  }
  const block = Object.keys(BRICK_ROW_SCOPES).filter((b) => document.getElementById(b)?.contains(el))
    .sort((a, b) => (document.getElementById(a).contains(document.getElementById(b)) ? 1 : -1))[0]; // the innermost
  const scope = block ? BRICK_ROW_SCOPES[block] : null;
  if (scope === 'global') openBrickBranch(BRICK_GENERAL_TAB.id);
  else if (scope === 'element' && _activeTool) openBrickBranch(activeBrickTab());
  return true;
}
/** Brick regions (Fred 2026-12-25): a brick layer's three REGIONS -- what the panel edits is the SELECTED region (its
 *  row in Layers, or a tap on one of its bricks), never an armed tool. `layerKind`: the region's layer
 *  (editor/layers.js BRICK_KIND_LAYERS); `tool`: the BRICK_TOOLS entry whose sections + canvas tools it shows. No region
 *  selected = the Bricks row = General. */
// (declared in main/brick-tab-sections.js BRICK_REGIONS, beside the sections each region shows: `tab` = its tool's id here)
export { BRICK_REGIONS, regionOfLayerKind };
/** The region the armed tool belongs to (Brush, its Stripe and Scissors: the Strokes), or null (General). */
export function activeBrickRegion() {
  const tool = BRICK_TOOLS.find((t) => t.id === _activeTool);
  if (!tool) return null;
  const home = tool.variantOf || tool.tabOf || (tool.id === 'scissors' ? 'brush' : tool.id);
  return BRICK_REGIONS.find((r) => r.tab === home) || null;
}
/** Select region `id` ('wall' / 'frame' / 'strokes'), or null for the Bricks row (General). Shows that region's sections and
 *  its canvas tools; never lays, never changes a setting. Already in the region: nothing changes (its sub-tool stays). */
export function selectBrickRegion(id, { arm = false } = {}) {
  const region = BRICK_REGIONS.find((r) => r.id === id) || null;
  const now = activeBrickRegion();
  // the region's row tapped again (`arm`) drops a picked element, as the retired Wall / Frame tool buttons did (selectTool):
  // the next Area stroke starts a NEW area (a phone has no Esc; advisor's gate 1225i, matrix group areas)
  if (region && now && now.id === region.id) { if (arm && _selectedElement) selectBrickElement(null); return; }
  // the Bricks row: General; `arm` (a row tap): a tap on a brick picks its region from then on (nothing else armed)
  if (!region) { if (_activeTool !== null || arm) selectTool(null); if (arm) openBrickBranch(BRICK_GENERAL_TAB.id); return; }
  selectTool(region.tab);
}
/** Brick regions: a tap on a brick of ANOTHER region (with any of the canvas tools) picks that region instead of acting.
 *  True when it did. */
function _switchRegionAt(editor, pt) {
  const hit = editor ? brickElementAt(editor, pt) : null;
  const r = hit ? regionOfLayerKind(JOINT_ELEMENT[hit.kind] || hit.kind) : null;
  const now = activeBrickRegion();
  if (!r || (now && now.id === r.id)) return false;
  selectBrickElement(hit);
  return true;
}
/** The layer stack follows the region (a tap on a brick picks its region: its row lights up); `layerId`: the picked
 *  element's own layer (a stroke on "Strokes 2" lights that row, Fred 2026-12-27: several Strokes layers per Bricks). */
function _announceRegion(layerId = null) {
  if (typeof document === 'undefined') return;
  const r = activeBrickRegion();
  document.dispatchEvent(new CustomEvent('brickRegionChanged', { detail: { region: r ? r.id : null, layerKind: r ? r.layerKind : null, layerId } }));
}
/** The layer stroke `id` is on (its spine's data-layer), or null. */
function _strokeLayerId(editor, id) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  const n = node && node.querySelector ? node.querySelector(`[${BRICK_ELEMENT_ATTR}="${String(id).replace(/["\\]/g, '')}"][data-layer]`) : null;
  return n ? n.getAttribute('data-layer') : null;
}
function pickBrickTab(id) {
  if (id === BRICK_GENERAL_TAB.id) { openBrickBranch(id); return; }
  const tool = BRICK_TOOLS.find((t) => t.id === id);
  if (tool && tool.action) { pickRegionTool(id); return; }
  selectTool(id);
}
/** A region tool's button (Fred 2026-12-28): arms its sub-tool on the selected region -- the region (its panels, a picked
 *  element) stays. Refused when the selected region does not offer it or its hides-rule holds it back (the Area until the
 *  engine lists 'wallRegion'). True when armed. */
export function pickRegionTool(id) {
  const tool = BRICK_TOOLS.find((t) => t.id === id && t.action);
  if (!tool || !(tool.always || tool.regions.includes(_activeTool)) || _toolHidden(tool)) return false;
  _pickSubTool(tool.regions.includes(_activeTool) ? _activeTool : 'brush', tool.action); // an `always` tool off its regions: the Brick stroke's row
  return true;
}
/** The panel's PAGE-level event listeners (document), each wired ONCE per page however often initBrickPanel runs (the
 *  app runs it once; a test file once per test). Their handlers call module functions only, so a second copy adds
 *  nothing but a second run -- a re-lay twice for frameRecordChanged, and in a test file every earlier init's copy
 *  re-syncing the panel (item 67 measured brickSettingsRestored at 3.7 s after ~80 inits vs 0.28 s alone). */
const _pageWired = new Set();
/** The editor's canvas mode (editor/editor.js setMode, on the real svgEditor): a stand-in editor without one (a test's, a
 *  page that never built the editor's methods) keeps its mode -- a region pick from a row still shows the region's panels. */
function setEditorMode(editor, mode) { if (editor && typeof editor.setMode === 'function') editor.setMode(mode); }
function onPageEvent(key, type, fn, opts) {
  if (_pageWired.has(key) || typeof document === 'undefined') return;
  _pageWired.add(key);
  document.addEventListener(type, fn, opts);
}

/** Bricks audit 2 (2026-12-28): a tap on the choice a segmented row (.relief-toggle) already lights -- Wall sits "Smooth"
 *  on a Smooth board -- ran its whole rebuild (~3 s behind the card) for nothing. Read before the button's own handler
 *  (capture): the settings as they were. commitBrickSetting, the one place every Brick choice applies its value, then
 *  re-lays / re-masks nothing when the pick left the settings exactly as they were. Display only: no value is touched. */
let _samePick = null; // JSON of P.brickSettings when a tap landed on a lit choice, for that tap's dispatch only
const _settingsJson = () => JSON.stringify(P.brickSettings || {});
function _noteSamePick(e) {
  const b = e.target && e.target.closest ? e.target.closest('.relief-toggle-btn') : null;
  if (!b || b.disabled || !b.classList.contains('active') || !b.closest('.relief-toggle')) return;
  _samePick = _settingsJson();
  setTimeout(() => { _samePick = null; }, 0); // this tap's handlers (and their microtasks) only
}

function notifyChange() { saveLastSession(); _scheduleStrokeRestyle(); }

/** F35 item 23: the Set row lists the BRICK sets (editor-brick-tool.js BRICK_SET_IDS, from each set's declared
 *  layout -- a new brick set appears by itself) and edits the ACTIVE tool's element (BRICK_TOOLS `ownsSet`;
 *  the Wall with no element tool active). A rock element (Fieldstone) shows no brick set active. */
const SET_LABELS = { 1: 'Red brick' }; // brick polish item 12: sentence case, as 'Grey brick'
const _setLabel = (id) => SET_LABELS[id] || (brickSetById(id) || {}).name || `Set ${id}`;
const SET_KINDS = () => BRICK_TOOLS.filter((t) => t.ownsSet).map((t) => t.id);
function _setKind() {
  const tool = BRICK_TOOLS.find((t) => t.id === _activeTool);
  return tool && tool.ownsSet ? tool.id : 'wall';
}

// one button per type any layer can take (library.js BRICK_TYPE_FITS, any row); the row shows the active layer's (syncSetPicker)
const SET_ROW_IDS = () => brickTypesAnywhere(BRICK_SETS).sort((a, b) => a - b);
/** Brick type everywhere (Fred 2026-12-28): the types the Brick type row SHOWS for layer `kind` -- the ones its pattern /
 *  preset lays (brickTypesFor), plus the one it lays now when that is not among them (a saved board's combination: shown and
 *  active so it can go back; nothing rewritten). None listed (Wall / Brick frame None): nothing. Hidden, not greyed. */
export function brickTypesShown(kind, settings = P.brickSettings) {
  const offered = brickTypesFor(kind, settings, BRICK_SETS);
  if (!offered.length) return [];
  const current = elementSetId(settings, kind);
  return offered.includes(current) ? offered : [...offered, current];
}
/** Brick polish item 12: the Set row is the app's segmented toggle (.relief-toggle, as Relief / Brick top / Profile). */
function renderSetRow(container) {
  if (!container) return;
  container.innerHTML = '';
  container.classList.add('relief-toggle');
  for (const id of SET_ROW_IDS()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `brickSet_${id}`;
    btn.className = 'relief-toggle-btn brick-set-btn';
    const label = document.createElement('span');
    label.textContent = _setLabel(id);
    btn.appendChild(label);
    // the loading card first (the Bricks regroup 2026-12-28: each layer's Brick type is the only set pick now -- matrix blind
    // measured 93 ms frozen before the card at phone CPU x4, as the retired quick Set row's own stage did)
    btn.addEventListener('click', () => withLoadingStageShownFirst('bricks', () => selectSet(id)));
    container.appendChild(btn);
  }
}

/** The Brick type buttons (which show, which is active) and the row's own hide -- DOM only (syncSetPicker adds the rows a
 *  type changes). */
function syncSetButtons() {
  const kind = _setKind(), current = elementSetId(P.brickSettings, kind), shown = brickTypesShown(kind);
  for (const id of SET_ROW_IDS()) {
    const btn = document.getElementById(`brickSet_${id}`);
    if (!btn) continue;
    btn.classList.toggle('active', id === current);
    btn.style.display = shown.includes(id) ? '' : 'none';
  }
  // fewer than two to choose from (None): the row hides -- its own class, apart from the scope's display (syncToolSections)
  document.getElementById('brickSharedSet')?.classList.toggle('hidden', shown.length < 2);
}
function syncSetPicker() {
  syncSetButtons();
  if (_frameBandsMet() !== _frameBandsApplied) syncControlRequiresSoon(); // bricks audit 2: White rocks' grey follows the row's Frame
  syncQuickSettings();
  syncLargeStonesRow();
  syncRusticRows();
}

/** Switching sets also resets the grout WIDTH field to that set's own
 *  declared default (Set 3's own fieldstone joints are genuinely wider,
 *  0.12in vs Set 1's measured 0.06in) -- otherwise the slider would silently
 *  keep showing/using the PREVIOUS set's own width after a switch, which
 *  `toBrickOpts` always applies verbatim regardless of which set is active.
 *  The SIZE (per element since 2026-10-11: sizeByElement, absolute inches) is
 *  deliberately NOT reset here: a user who picked "2 inch bricks" means 2
 *  inches regardless of which photo texture is applied. */
export function selectSet(setId, commit = 'generate', kinds = [_setKind()], { strokes = false } = {}) {
  const set = brickSetById(setId);
  if (!set || !kinds.every((k) => brickTypesShown(k).includes(setId))) return;
  for (const kind of kinds) _writeSet(kind, setId);
  // (the elements' joints fall back to the new set's own: _resetJointsOnSetChange, in commitBrickSetting)
  syncSetPicker();
  syncControlsFromState();
  // A6 (advisor): only the quick Set ("apply to all") reaches the drawn strokes; an element's own Set row never does
  commitBrickSetting(commit, 'onRelease', strokes ? Object.fromEntries(STROKE_FOLLOWS_QUICK_SET.map((k) => [k, setId])) : null);
}

/** Layer `kind` lays type `setId` from now on (selectSet; the pick follow below). */
function _writeSet(kind, setId) {
  const set = brickSetById(setId);
  P.brickSettings.setIds = { ...(P.brickSettings.setIds || {}) };
  // item 61: a set whose layout is a band pattern (White rocks) makes the frame rock -- the pattern implies the set
  // (setFrameRock's rule, elementSetId derives the rock set); its own brick set (setIds.frame) is left as it was
  if (kind === 'frame' && frameModeOfSet(setId) === 'pattern') {
    const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || [];
    P.brickSettings.frameBandPatterns = bands.map(() => set.layout);
    return;
  }
  // brick type everywhere: a stone pattern (Fieldstone...) keeps its pattern and takes the type as its own (wallStoneSetId)
  if (kind === 'wall' && isStoneWallPattern(P.brickSettings.pattern)) { P.brickSettings.wallStoneSetId = setId; return; }
  P.brickSettings.setIds[kind] = setId;
  // a brick set on a ROCK frame turns it back into bricks (the Fieldstone bands are what made it rock)
  if (kind === 'frame' && isRockFrame(P.brickSettings)) P.brickSettings.frameBandPatterns = [];
}
/** Brick type everywhere (Fred 2026-12-28, Q5): the user picked a pattern / preset the layer's type cannot lay -- the layer
 *  takes that pattern's first type (as Fieldstone always brought White rocks). Called from the user's own picks only
 *  (setWallPattern, setFrameBandPreset): a loaded board keeps every value it saved (AGENTS 3). */
function _typeFollowsPick(kind) {
  const offered = brickTypesFor(kind, P.brickSettings, BRICK_SETS);
  if (offered.length && !offered.includes(elementSetId(P.brickSettings, kind))) _writeSet(kind, offered[0]);
}

/** F35 item 16 (Fred, "replacing the 0.5-2x multiplier with a BRICK SIZE control in inches"):
 *  quick-access real-world sizes, declared as data -- a new preset is one more entry here, no UI
 *  rework. Advisor follow-up (Fred: "is scale easy?" -- the linear slider crammed every everyday
 *  size into ~15% of the travel): the preset list itself was widened from 3 points (2/4/8in) to the
 *  5 values that actually span the control's own min/max, matching the measured resolution grid's
 *  own columns (shots/seatC/resolution_scale_grid.png) -- "Life size" is a real US brick's own
 *  actual length (8in x 2.25in). */
export const BRICK_SIZE_PRESETS = [
  { id: 'eighth3', label: '⅜″', lengthIn: 0.375 },
  { id: 'half', label: '½″', lengthIn: 0.5 }, // Fred 2026-10-14: more precision (+ ½, 1¾, 2)
  { id: 'quarter3', label: '¾″', lengthIn: 0.75 },
  { id: 'one', label: '1″', lengthIn: 1 },
  { id: 'one_quarter1', label: '1¼″', lengthIn: 1.25 }, // Fred (2026-10-05): the new-board default, so it shows as picked
  { id: 'half1', label: '1½″', lengthIn: 1.5 },
  { id: 'three_quarter1', label: '1¾″', lengthIn: 1.75 },
  { id: 'two', label: '2″', lengthIn: 2 },
  { id: 'three', label: '3″', lengthIn: 3 },
  { id: 'life', label: 'Life 8″', lengthIn: 8 },
];
/** Fred 2026-10-14: any size can be typed. The field's range is the one the size control has always clamped to (the
 *  engine itself declares no limit on brickLengthIn); the step is the stepper's, a typed value is kept as typed. */
export const BRICK_SIZE_FIELD = Object.freeze({ minIn: 0.375, maxIn: 8, stepIn: 0.025 });
const BRICK_SIZE_MIN_IN = BRICK_SIZE_FIELD.minIn;
const BRICK_SIZE_MAX_IN = BRICK_SIZE_FIELD.maxIn;

/** Fred 2026-10-11 (per-pattern defaults): every pattern declares its default size and joint (core/bricks/library.js
 *  patternDefaultsOf; a frame preset's bestSize is its default size) and an element lays at them unless the user overrides
 *  a value in its Size & joint section. The old Best-size hint and its [Use it] are retired: a default applies itself.
 *  (Fred 2026-10-14's size dropdown retired 2026-12-25: the size is one stepper, SIZE_FIELD_HOSTS below; the default is
 *  marked on its box.) */
export const PATTERN_DEFAULT_MARK = Object.freeze({ cls: 'pattern-default', title: "This element's pattern default", suffix: ' · default' });
export const QUICK_SIZE_ELEMENT = 'wall'; // Fred 2026-10-11: the sidebar quick Size row sets the Wall's size
/** Fred 2026-12-25 ("These fields are redundant, keep one with steppers"): the size is ONE number stepper (- value +) in
 *  the editor's Size & joint (the active element) and the sidebar quick row (the Wall, QUICK_SIZE_ELEMENT) -- the dropdown
 *  and the editor's log slider retired. The element's default is marked on the box (a green edge, CSS .pattern-default)
 *  whenever the current size equals it. */
export const SIZE_FIELD_HOSTS = Object.freeze([
  { numberId: 'brickSize', kind: () => _jointKind() }, // the Brick editor
]);
/** A typed size field carries the declared range (BRICK_SIZE_FIELD). */
function _applySizeField(input) {
  if (!input) return;
  input.min = String(BRICK_SIZE_FIELD.minIn);
  input.max = String(BRICK_SIZE_FIELD.maxIn);
  input.step = String(BRICK_SIZE_FIELD.stepIn);
  input.classList.add('brick-size-field');
}
function syncSizeFields() {
  for (const host of SIZE_FIELD_HOSTS) {
    const field = document.getElementById(host.numberId);
    if (!field) continue;
    const kind = host.kind();
    const size = elementSize(P.brickSettings, kind), def = elementPatternDefaults(P.brickSettings, kind).sizeIn;
    const on = size === def;
    field.classList.toggle(PATTERN_DEFAULT_MARK.cls, on);
    field.title = on ? PATTERN_DEFAULT_MARK.title : '';
    if (document.activeElement !== field) field.value = String(size);
  }
}
/** The Size & joint section's resets (Fred: an icon only, the tweak rows' own ↺): each shown only while the active
 *  element overrides one of its values, beside its row's label; a click clears those overrides (the
 *  element is back on its pattern's defaults) and commits as the row's own control does. */
export const ELEMENT_LOOK_RESETS = Object.freeze([
  Object.freeze({ id: 'brickLookReset_size', label: 'brickSizeLabel', looks: Object.freeze(['size']), commit: 'generate' }),
  Object.freeze({ id: 'brickLookReset_groutWidth', label: 'brickGroutWidthLabel', looks: Object.freeze(['groutWidth']), commit: 'generate' }),
  Object.freeze({ id: 'brickLookReset_groutDepth', label: 'brickGroutDepthLabel', looks: Object.freeze(['groutDepth', 'groutProfile']), commit: 'surface' }),
]);
export const LOOK_RESET_TITLE = 'Reset to pattern default';
/** Writes the active element's value (null = back to the pattern's default) into a per-element map. */
function _setElementLook(look, value, kind = _jointKind()) {
  const map = ELEMENT_LOOK_MAPS[look];
  P.brickSettings[map] = { ...(P.brickSettings[map] || {}), [JOINT_ELEMENT[kind] || kind]: value };
}
function _renderLookResets() {
  for (const r of ELEMENT_LOOK_RESETS) {
    if (document.getElementById(r.id)) continue;
    const anchor = document.getElementById(r.label);
    if (!anchor) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = r.id;
    btn.className = 'tweak-reset';
    btn.textContent = '↺';
    btn.title = LOOK_RESET_TITLE;
    btn.setAttribute('aria-label', LOOK_RESET_TITLE);
    btn.addEventListener('click', () => {
      for (const look of r.looks) _setElementLook(look, null);
      syncElementLook();
      commitBrickSetting(r.commit);
    });
    // a label row: the label, then its ↺ beside it (.cad-label is a column flex box -- inside it the icon would stack
    // under the text, MEASURED); the row takes the label's place, so a label beside a stepper keeps its layout
    const row = document.createElement('div');
    row.className = 'brick-look-label-row';
    row.style.cssText = 'display:flex; align-items:center; gap:6px;';
    anchor.replaceWith(row);
    row.append(anchor, btn);
  }
}
/** The active element's size and joint shown in its section, the default chip marked, each reset shown iff overridden. */
function syncElementLook() {
  renderColourRow(); // the active element's colours (Fred 2026-10-15)
  syncGroutPaintRow();
  const s = P.brickSettings, kind = _jointKind();
  syncBrickSizeControls(elementSize(s, kind));
  syncBrickSizePresetButtons();
  syncGroutWidthBox();
  const depth = document.getElementById('brickGroutDepth');
  if (depth) depth.value = String(shownJointDepth(s, kind));
  for (const r of ELEMENT_LOOK_RESETS) {
    const btn = document.getElementById(r.id);
    // inline-flex: the tweak-reset class is a flex box, which would put it on a line of its own inside the label
    if (btn) btn.style.display = r.looks.some((look) => elementOverride(s, ELEMENT_LOOK_MAPS[look], kind) != null) ? 'inline-flex' : 'none';
  }
}

function syncBrickSizePresetButtons() {
  syncQuickSettings(); // ends with syncSizeFields (both size boxes)
}

/** An element's size (Fred 2026-10-11: per element, its override; `kind` the active element unless given). */
export function setBrickSize(lengthIn, commit = 'generate', kind = _jointKind()) {
  const v = Math.min(BRICK_SIZE_MAX_IN, Math.max(BRICK_SIZE_MIN_IN, lengthIn));
  _setElementLook('size', v, kind);
  syncElementLook();
  commitBrickSetting(commit);
}

/** Writes the real inches value `v` to the editor's size box. */
function syncBrickSizeControls(v) {
  const number = document.getElementById('brickSize');
  if (number) number.value = String(v);
}

/** An element's joint profile (Fred 2026-10-11: per element); the active element's unless `kind` is given. Written by a
 *  Surface style's declared swap (Weathered -> Recessed) and by the Joint depth field (setJointDepth). */
function _writeGroutProfile(profile, kind = _jointKind()) {
  _setElementLook('groutProfile', profile, kind);
  syncElementLook();
}

/** ONE joint setting (owner 2026-12-28: "make the joint depth the single setting"; the Recessed / Flush pair retired):
 *  Joint depth (in), 0 = flush (a painted finish). The stored keys stay as they were (groutDepthByElement +
 *  groutProfileByElement, so every saved board lays as before, no MIGRATIONS entry): a Flush element SHOWS 0; a typed 0
 *  writes profile 'flush' and keeps the stored depth (a style's Recessed swap still finds it); a typed depth > 0 writes the
 *  depth and profile 'recessed'. The profile is written only when it changes (an untouched default stays null). */
export function shownJointDepth(settings, kind) {
  return elementGroutProfile(settings, kind) === 'flush' ? 0 : elementGroutDepth(settings, kind);
}
function _writeJointDepth(v, kind = _jointKind()) {
  const s = P.brickSettings, profile = v > 0 ? 'recessed' : 'flush';
  if (v > 0) _setElementLook('groutDepth', v, kind);
  if (elementGroutProfile(s, kind) !== profile) _setElementLook('groutProfile', profile, kind);
}
export function setJointDepth(v, commit = 'surface', kind = _jointKind()) {
  _writeJointDepth(Math.max(0, Number(v) || 0), kind);
  syncElementLook();
  commitBrickSetting(commit);
}

/** The per-element looks' elements (the Raised brush shares the Brush's). */
const GROUT_LOOK_KINDS = Object.freeze(['wall', 'frame', 'brush']);
export function setGroutProfile(profile, commit = 'surface') { // F35 item 18: height-only (the joint recess); the active element's
  _writeGroutProfile(profile);
  commitBrickSetting(commit);
}

function syncReliefToggle() {
  const inverted = !!P.brickSettings.invert;
  document.getElementById('brickBtnReliefRaised')?.classList.toggle('active', !inverted);
  document.getElementById('brickBtnReliefCarved')?.classList.toggle('active', inverted);
}

export function setInvert(on, commit = 'generate') {
  P.brickSettings.invert = on;
  syncReliefToggle();
  commitBrickSetting(commit);
}

/** 'Wall sits' (owner 2026-12-27, core/bricks/library.js WALL_SITS; was F35 item 18's Top Follow | Flat): one button per
 *  declared choice, the stored brickTopMode's lit. On a 'stand' board (library.js HEIGHT_MODELS) its top rounding + wear
 *  rows show too (a saved board's tops scale with the Height: they mean nothing there). */
const WALL_SITS_BUTTON = Object.freeze({ flat: 'brickBtnTopFlat', smooth: 'brickBtnTopSmooth', organic: 'brickBtnTopOrganic' });
function syncBrickTopToggle() {
  const on = wallSitsOf(P.brickSettings).id;
  for (const w of WALL_SITS) document.getElementById(WALL_SITS_BUTTON[w.id])?.classList.toggle('active', w.id === on);
  const stand = heightModelOf(P.brickSettings) === 'stand';
  const r = document.getElementById('brickTopRoundRow');
  if (r) r.style.display = stand ? '' : 'none';
  if (stand) setPair('brickTopRoundSlider', 'brickTopRound', Number(P.brickSettings.topRoundIn) || 0);
  syncWearDepthRow();
}
/** WEAR, ONE SLIDER (Fred 2026-12-28; editor/brick-surface-styles.js WEAR_DEPTH_PER_WEAR): the Wear sets the Wear depth too, so
 *  the Wear depth row is retired -- it shows only on a 'stand' board whose pair is OFF the line (a saved board that set its own
 *  depth: the Overall % precedent), so that value can still be seen and changed. Display only: nothing is written here. */
let _wearDepthKept = false; // the retired row's own value being edited: it stays (a tick landing on the line never hides it mid-drag)
function syncWearDepthRow() {
  const show = heightModelOf(P.brickSettings) === 'stand' && (!wearPairOnLine(P.brickSettings) || _wearDepthKept);
  const row = document.getElementById('brickWearInRow');
  if (row) row.style.display = show ? '' : 'none';
  if (show) setPair('brickWearInSlider', 'brickWearIn', Number(P.brickSettings.wearIn) || 0);
}

/** F35 item 16: an element's LEVEL (height offset, inches), read by the height mask. Audit v2 N6: in the editor
 *  a Level change showed nothing at all (3D-only, and the editor never re-masks) -- it is now in the laid key
 *  and commits like the other editor settings: it re-lays at once (item 27), Apply builds the 3D.
 *  One input per kind: #brickLevel_<kind>. */
export function setElementLevel(kind, levelIn, commit = 'generate') {
  const v = Number(levelIn);
  if (!Number.isFinite(v)) return;
  P.brickSettings.elementLevelIn = { ...(P.brickSettings.elementLevelIn || {}), [kind]: v };
  syncElementLevels();
  commitBrickSetting(commit);
}

/** F35 item 15: RAISED ACCENTS on the Wall (editor/brick-accents.js). 3D-only like Level: a change re-tags
 *  the 2D highlight and re-masks, never re-lays. The picker = None + ACCENT_PRESETS as engine-drawn icons
 *  (icons only, the name as tooltip); Custom = the "Click bricks" toggle, which arms the canvas mode. */
const _accent = () => ({ ...DEFAULT_ACCENT, ...(P.brickSettings.accent || {}) });
export const accentChoicesForPattern = (patternId) => [
  { id: 'none', label: 'None' },
  ...accentPresetsForPattern(patternId || (P && P.brickSettings && P.brickSettings.pattern)),
];
const ACCENT_CHOICES = [{ id: 'none', label: 'None' }, ...ACCENT_PRESETS];
/** The Wall grid's choices: the pattern's own (0b04ee2), PLUS the board's saved preset when the pattern no longer offers
 *  it (advisor 2026-10-14: a saved Stretcher Course bands still lays -- accentPresetById -- so the grid shows it, active,
 *  instead of a chip with no name). Custom / tile / none are not presets: never appended. */
export const wallAccentChoices = (patternId, presetId) => {
  const own = accentChoicesForPattern(patternId);
  const saved = typeof presetId === 'string' && !own.some((c) => c.id === presetId) ? accentPresetById(presetId) : null;
  return saved ? [...own, saved] : own;
};
let _accentClickArmed = false;

export function renderAccentList(container) {
  if (!container) return;
  container.innerHTML = '';
  const pattern = (P && P.brickSettings && P.brickSettings.pattern) || 'stretcher';
  const choices = wallAccentChoices(pattern, _accent().preset);

  for (const choice of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (_accent().preset === choice.id ? ' active' : '');
    btn.id = `brickAccent_${choice.id}`;
    btn.title = choice.label;
    btn.setAttribute('aria-label', choice.label);
    btn.style.cssText = 'padding:2px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = accentIconSvg(choice.id, 30, { sunk: _accentSunk(), bond: pattern }) || choice.label; // item 32: sunk drawn lower (the one Accent lift's sign)
    if (btn.firstElementChild) btn.firstElementChild.style.cssText = 'width:100%; height:auto; display:block;'; // scales to its grid cell
    btn.addEventListener('click', () => setAccentPreset(choice.id));
    container.appendChild(btn);
  }
  // Fred: one chip + its name, tap opens the grid (main/icon-select.js -- the one picker system)
  mountIconGrid(container, { label: 'Accent', ids: { wrap: 'brickWallAccentTriggerWrap', chip: 'brickWallAccentTrigger', name: 'brickWallAccentTriggerName' } });
}

export function syncAccentControls() {
  const a = _accent();
  const pattern = (P && P.brickSettings && P.brickSettings.pattern) || 'stretcher';
  const choices = wallAccentChoices(pattern, a.preset);
  for (const choice of choices) document.getElementById(`brickAccent_${choice.id}`)?.classList.toggle('active', a.preset === choice.id);
  // brick-turned-units: a turned panel's Ridge angle (accent.params[presetId].ridgeAngle), after the builder, shown for a panel
  // only (settings-overlap: the Wall's own Accent lift row is gone -- the one Accent lift is General's, syncAccentLiftRow)
  const row = document.getElementById('brickPatternBuilder') || document.getElementById('brickAccentOptionsRow');
  const panel = accentPanelFor(a);
  let ridge = document.getElementById('brickAccentRidgeRow');
  if (!ridge && row && panel && panel.profile === 'turned') {
    ridge = ridgeAngleRow('brickAccentRidge', panel.ridgeAngle, (v) => setAccentRidgeAngle(v), TOP_PROFILES.turned.ridgeAngle.label);
    ridge.id = 'brickAccentRidgeRow';
    ridge.setAttribute(BRICK_SETTING_ATTR, 'accent.params');
    row.after(ridge);
  }
  if (ridge) {
    ridge.style.display = panel && panel.profile === 'turned' ? '' : 'none';
    if (panel) syncRidgeAngleRow('brickAccentRidge', panel.ridgeAngle);
  }
  renderAccentOptions(); // the active preset's declared options (Wall presets 2026-12-28)
  // the builder: open while editing; its tile's saved pattern (if any) active in the Wall grid
  document.getElementById('brickAccentCustomOpen')?.classList.toggle('active', _builder.open || a.preset === ACCENT_TILE.id);
  for (const u of _userPatterns()) document.getElementById(_userPatternButtonId(u))?.classList.toggle('active', a.preset === ACCENT_TILE.id && a.tile && a.tile.userId === u.id);
}

/** item 31b / 31e: what the Wall accent adds to the LAY (brick-accents.js accentLayInput: the engine cuts of a tile at
 *  1/2 or 1/4, a custom bond), as a key. An edit that changes it re-lays the wall (the pieces themselves change), not
 *  just its heights -- `before` = the key captured before the edit (settings and canvas agree then: undo restores both). */
const _cutsKey = () => JSON.stringify(accentLayInput(P.brickSettings.accent, ENGINE_OPTIONS));
function _accentChanged(commit, before = null) {
  if (before !== null && before !== _cutsKey()) commit = 'generate';
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor) { syncAccentHighlight(editor, P.brickSettings.accent, P.brickSettings.seed); syncRunAccentHighlight(editor, P.brickSettings); }
  syncAccentControls();
  syncAccentLiftRow(); // settings-overlap: the one Accent lift shows while any accent is on
  commitBrickSetting(commit);
}

export function setAccentPreset(id, commit = 'surface') {
  // any declared preset -- the general ones AND each pattern's own (PATTERN_ACCENT_PRESETS: audit bug 1, a Fieldstone tile
  // was refused here and the tap did nothing); accentPresetById reads both tables; + a turned panel (brick-turned-units)
  if (id !== 'none' && id !== ACCENT_CUSTOM.id && !accentPresetById(id) && !accentPanelFor({ preset: id })) return;
  if (id !== ACCENT_CUSTOM.id) _disarmAccentClick();
  if (_builder.open) { _builder.open = false; renderPatternBuilder(); } // a preset pick ends the builder's live tile
  const before = _cutsKey();
  P.brickSettings.accent = { ..._accent(), preset: id };
  _accentChanged(commit, before);
}

/** brick-turned-units: a turned panel preset's Ridge angle (the Diamond dogtooth panel, the Diamond band) -- kept per preset
 *  in accent.params[presetId].ridgeAngle, as the declared options are (brick-accents.js accentPanelFor merges it over the
 *  preset's). It is in the lay input, so the wall re-lays (_cutsKey). */
export function setAccentRidgeAngle(deg, commit = 'surface') {
  const v = Number(deg), a = _accent();
  if (!Number.isFinite(v) || !accentPanelFor(a)) return;
  const before = _cutsKey(), params = a.params || {};
  P.brickSettings.accent = { ...a, params: { ...params, [a.preset]: { ...(params[a.preset] || {}), ridgeAngle: v } } };
  _accentChanged(commit, before);
}

/** brick-turned-units: a turned top's "Ridge angle" row -- the ONE builder for the panel accent's and each Dogtooth band's
 *  (library.js TOP_PROFILES.turned.ridgeAngle: range, step, title): its label over the cad-slider pair (range + number,
 *  ids <id>Slider / <id>), the value committed on release / change. */
function ridgeAngleRow(id, value, onCommit, label) {
  const R = TOP_PROFILES.turned.ridgeAngle;
  const wrap = document.createElement('div');
  wrap.title = R.title;
  const lab = document.createElement('label');
  lab.className = 'cad-label'; lab.htmlFor = id; lab.textContent = label;
  const pair = document.createElement('div');
  pair.className = 'cad-slider-row'; pair.style.marginBottom = '12px';
  const range = { min: String(R.min), max: String(R.max), step: String(R.step), value: String(ridgeAngleOf(value)) };
  const slider = Object.assign(document.createElement('input'), { type: 'range', id: `${id}Slider`, className: 'cad-slider', ...range });
  slider.setAttribute('aria-label', label);
  const box = document.createElement('div');
  box.className = 'cad-stepper'; box.style.width = '75px';
  const number = Object.assign(document.createElement('input'), { type: 'number', id, ...range });
  number.setAttribute('aria-label', label);
  box.appendChild(number);
  pair.append(slider, box);
  wrap.append(lab, pair);
  slider.addEventListener('input', () => { number.value = slider.value; });
  slider.addEventListener('change', () => onCommit(Number(slider.value)));
  number.addEventListener('change', () => { slider.value = number.value; onCommit(Number(number.value)); });
  return wrap;
}
function syncRidgeAngleRow(id, value) {
  const v = String(ridgeAngleOf(value));
  for (const el of [document.getElementById(id), document.getElementById(`${id}Slider`)]) if (el && document.activeElement !== el) el.value = v;
}

/** item 32: the accent icons draw sunk while the board's ONE Accent lift sinks (settings-overlap: an accent's own level retired). */
const _accentSunk = () => accentLiftOf(P.brickSettings).liftIn < 0;

/* ------------------------------------------------------------------------------------------------------------
 * F35 item 31 step 2, the PATTERN BUILDER (Fred: "love it"; scope ['wall']): a sub-panel under the Accent row,
 * closed at rest. A TILE of courses x bricks on a BASE bond (31c), its cells raised / sunk (the signed level, 32),
 * at a UNIT of a brick (31b: 1/2, 1/4 hidden until the engine's 'accentCuts'). While open, the wall's accent IS
 * the builder's tile (a live preview, 2D highlight + 3D). Save -> a pattern of its own in the Wall pattern grid
 * (bond + tile + unit + level; with the project + in this browser). 31e: base 'Custom' (hidden until the engine's
 * 'customBond') edits the BOND too -- drag across cells to join them into one brick, tap a joint to split, offset each
 * course; the tile then carries its own bond (brick-accents.js BOND_CUSTOM).
 * ---------------------------------------------------------------------------------------------------------- */
const USER_PATTERNS_KEY = 'bspline.brick.userPatterns';
/** The bases a tile can be drawn on: the COURSED bonds (a tile is courses x bricks). */
const BUILDER_BASES = () => [...Object.keys(BRICK_PATTERNS).filter((id) => ['course', 'course-alternating'].includes(BRICK_PATTERNS[id].kind)),
  ...(_engineHas({ engineOption: 'customBond' }) ? [BOND_CUSTOM] : [])]; // 31e: 'Custom' = a blank grid, its own bond
/** A builder tile copied (makeTile keeps cells / unit / base), with its custom bond resized to it (31e). */
const _tileCopy = (rows, cols, from, extra = {}) => {
  const t = makeTile(rows, cols, from, extra);
  const bond = extra.bond || (from && from.bond);
  if (t.base === BOND_CUSTOM && bond) t.bond = resizeBond(bond, t.rows, t.cols);
  return t;
};
const _builder = { open: false, tile: null, name: '' };
const _browserPatterns = () => { try { return JSON.parse(localStorage.getItem(USER_PATTERNS_KEY) || '[]') || []; } catch { return []; } };
/** Every saved pattern offered: the board's own + the browser's (the board's copy wins by id). */
function _userPatterns() {
  const own = Array.isArray(P.brickSettings.userPatterns) ? P.brickSettings.userPatterns : [];
  const ids = new Set(own.map((u) => u.id));
  return [...own, ..._browserPatterns().filter((u) => u && u.id && !ids.has(u.id))];
}
const _userPatternButtonId = (u) => `brickUserPattern_${String(u.id).replace(/^user:/, '')}`;
const _staggerOf = (base) => { const d = BRICK_PATTERNS[base]; return d && Number(d.staggerFrac) > 0 ? Number(d.staggerFrac) : (d && d.kind === 'course-alternating' ? 0.25 : 0); };
const _engineHas = (req) => !req || (ENGINE_OPTIONS || []).includes(req.engineOption);

export function openPatternBuilder() {
  if (!PATTERN_BUILDER_SCOPE.includes('wall')) return;
  const a = _accent();
  const base = BUILDER_BASES().includes(P.brickSettings.pattern) ? P.brickSettings.pattern : 'stretcher';
  _builder.tile = a.preset === ACCENT_TILE.id && a.tile ? _tileCopy(a.tile.rows, a.tile.cols, a.tile) : makeTile(ACCENT_TILE_LIMITS.rows, ACCENT_TILE_LIMITS.cols, null, { base });
  _builder.tile.base = _builder.tile.base || base;
  _builder.open = true;
  _builder.name = '';
  _disarmAccentClick();
  _applyBuilderTile('surface');
  renderPatternBuilder();
}
export function closePatternBuilder() {
  _builder.open = false;
  renderPatternBuilder();
  syncAccentControls();
}
export const patternBuilderState = () => (_builder.open ? { tile: _tileCopy(_builder.tile.rows, _builder.tile.cols, _builder.tile), name: _builder.name } : null);

/** The live preview: the wall's accent = the builder's tile; a base change re-lays the wall on that bond. */
function _applyBuilderTile(commit = 'surface') {
  const t = _builder.tile;
  const before = _cutsKey();
  P.brickSettings.accent = { ..._accent(), preset: ACCENT_TILE.id, tile: { rows: t.rows, cols: t.cols, cells: t.cells.map((r) => r.slice()), unit: t.unit, base: t.base,
    ...(isCustomBondTile(t) ? { bond: { courses: t.bond.courses.map((c) => ({ ...c, pieces: c.pieces.slice() })) } } : {}) } };
  const pattern = wallPatternOfBase(t.base); // 31e: a custom bond lays on the stretcher course grid
  if (P.brickSettings.pattern !== pattern) { P.brickSettings.pattern = pattern; _typeFollowsPick('wall'); syncWallPatternButtons(); commit = 'generate'; }
  _accentChanged(commit, before);
}
export function builderToggleCell(row, col) {
  if (!_builder.open || !_builder.tile.cells[row] || _builder.tile.cells[row][col] === undefined) return;
  if (isCustomBondTile(_builder.tile)) _builder.tile = bondTogglePiece(_builder.tile, row, col); // 31e: the whole piece
  else _builder.tile.cells[row][col] = !_builder.tile.cells[row][col];
  _applyBuilderTile();
  renderPatternBuilder();
}
/** 31e, the bond edits on a Custom base (one commit each = one undo step; the wall re-lays at once). */
const _bondEdit = (next) => {
  if (!_builder.open || !isCustomBondTile(_builder.tile)) return;
  const tile = next(_builder.tile);
  if (tile === _builder.tile) return; // nothing to join / split
  _builder.tile = tile;
  _applyBuilderTile();
  renderPatternBuilder();
};
/** Drag across cells `a`..`b` of a course: one brick. */
export const builderJoin = (row, a, b) => _bondEdit((t) => (t.bond.courses[row] ? bondJoin(t, row, a, b) : t));
/** Tap the joint before cell `col`: split the brick there. */
export const builderSplit = (row, col) => _bondEdit((t) => (t.bond.courses[row] ? bondSplit(t, row, col) : t));
/** Offset a course by `delta` cells (+ = right). */
export const builderShift = (row, delta) => _bondEdit((t) => (t.bond.courses[row] ? bondShift(t, row, delta) : t));
export function builderResize(rows, cols) {
  if (!_builder.open) return;
  _builder.tile = _tileCopy(rows, cols, _builder.tile);
  _applyBuilderTile();
  renderPatternBuilder();
}
export function builderSetBase(base) {
  if (!_builder.open || !BUILDER_BASES().includes(base)) return;
  _builder.tile.base = base;
  // 31e: Custom starts from a blank grid (every cell its own piece); a built-in base drops the custom bond
  if (base === BOND_CUSTOM) _builder.tile.bond = blankBond(_builder.tile.rows, _builder.tile.cols);
  else delete _builder.tile.bond;
  _applyBuilderTile('generate');
  renderPatternBuilder();
}
export function builderSetUnit(unit) {
  const u = ACCENT_TILE_UNITS.find((x) => x.id === unit);
  if (!_builder.open || !u || !_engineHas(u.requires)) return;
  _builder.tile.unit = unit;
  _applyBuilderTile();
  renderPatternBuilder();
}
/** Start from a built-in preset: its tile (tileOf), copied into the builder -- the preset itself stays. */
export function builderStartFrom(presetId) {
  const preset = ACCENT_PRESETS.find((x) => x.id === presetId);
  const t = preset && tileOf(preset);
  if (!_builder.open || !t) return;
  _builder.tile = _tileCopy(t.rows, t.cols, t, { base: _builder.tile.base, unit: _builder.tile.unit, bond: _builder.tile.bond });
  _applyBuilderTile();
  renderPatternBuilder();
}
/** Save: a pattern of its own (with the project + in this browser), shown in the Wall pattern grid. */
export function builderSave(name) {
  if (!_builder.open) return null;
  const before = _cutsKey();
  const u = userPatternFrom(name || _builder.name || 'My pattern', _builder.tile, accentLiftOf(P.brickSettings).liftIn); // (its level: a record)
  const keep = (list) => [...list.filter((x) => x && x.id !== u.id), u];
  P.brickSettings.userPatterns = keep(Array.isArray(P.brickSettings.userPatterns) ? P.brickSettings.userPatterns : []);
  try { localStorage.setItem(USER_PATTERNS_KEY, JSON.stringify(keep(_browserPatterns()))); } catch { /* private mode: the project still has it */ }
  P.brickSettings.accent = { ...accentOfUserPattern(u), clicks: _accent().clicks || [] };
  _builder.open = false;
  renderWallPatternList(document.getElementById('brickPatternList'));
  renderPatternBuilder();
  _accentChanged('surface', before);
  return u;
}
/** A saved pattern picked in the Wall grid: bond + its accent tile + level at once. */
export function applyUserPattern(id) {
  const u = _userPatterns().find((x) => x.id === id);
  if (!u) return;
  _disarmAccentClick();
  P.brickSettings.accent = { ...accentOfUserPattern(u), clicks: _accent().clicks || [] };
  P.brickSettings.pattern = wallPatternOfBase(P.brickSettings.accent.tile.base); // 31e: a custom bond on the stretcher grid
  _typeFollowsPick('wall'); // brick type everywhere: a type the bond cannot lay moves to its first
  const list = document.getElementById('brickPatternList');
  if (list) list.style.display = 'none';
  syncWallPatternButtons();
  syncSetPicker();
  _accentChanged('generate');
}

/** 31e: press on a cell, move across its course, release: a drag over 2+ cells JOINS them into one brick, a press and
 *  release on one cell raises its brick. Pointer capture is released so a touch drag reaches the cells it crosses. */
let _drag = null;
function _dragJoin(cell, row, col) {
  cell.addEventListener('pointerdown', (e) => {
    try { if (e.pointerId != null && cell.releasePointerCapture) cell.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    _drag = { row, from: col, to: col };
    const done = () => {
      window.removeEventListener('pointerup', done);
      const d = _drag; _drag = null;
      if (!d) return;
      if (d.to === d.from) builderToggleCell(d.row, d.from); else builderJoin(d.row, Math.min(d.from, d.to), Math.max(d.from, d.to));
    };
    window.addEventListener('pointerup', done);
  });
  cell.addEventListener('pointerenter', () => { if (_drag && _drag.row === row) _drag.to = col; });
}

export function renderPatternBuilder() {
  const box = document.getElementById('brickPatternBuilder');
  if (!box) return;
  box.style.display = _builder.open ? '' : 'none';
  if (!_builder.open) { box.innerHTML = ''; return; }
  const t = _builder.tile;
  const L = ACCENT_TILE_LIMITS;
  box.innerHTML = '';
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const label = (text) => el('div', 'font-size:11px; font-weight:600; opacity:0.7; margin:6px 0 3px;', text);
  // base pattern (31c): the coursed bonds as engine-drawn icons
  box.appendChild(label('Base pattern'));
  const bases = el('div', 'display:flex; gap:4px; flex-wrap:wrap;');
  for (const id of BUILDER_BASES()) {
    const b = el('button', 'padding:2px; min-width:0; height:auto; line-height:0;');
    b.type = 'button'; b.className = 'cad-btn' + (id === t.base ? ' active' : ''); b.id = `brickBuilderBase_${id}`;
    if (id === BOND_CUSTOM) {
      b.style.cssText = 'padding:2px 6px; min-width:0; font-size:11px;';
      b.textContent = 'Custom'; b.title = 'Custom bond: start from a blank grid -- drag across cells to join them into one brick, tap a joint to split it';
    } else { b.title = _patternLabel(id); b.innerHTML = wallPatternIconSvg(id) || _patternLabel(id); }
    b.addEventListener('click', () => builderSetBase(id));
    bases.appendChild(b);
  }
  box.appendChild(bases);
  // unit (31b): 1 | 1/2 | 1/4 -- the fractions hidden until the engine cuts bricks for them
  box.appendChild(label('Unit (of a brick)'));
  const units = el('div', 'display:flex; gap:4px;');
  for (const u of ACCENT_TILE_UNITS) {
    const b = el('button', 'flex:1; min-width:0; padding-left:0; padding-right:0;', u.label); // 31b: three fit the panel (measured: 3 x 75 px overflowed 162)
    b.type = 'button'; b.className = 'cad-btn' + (u.id === t.unit ? ' active' : ''); b.title = u.title;
    b.id = `brickBuilderUnit_${{ 1: 'whole', 0.5: 'half', 0.25: 'quarter' }[u.id]}`;
    if (!_engineHas(u.requires)) b.style.display = 'none';
    b.addEventListener('click', () => builderSetUnit(u.id));
    units.appendChild(b);
  }
  box.appendChild(units);
  // size: courses x bricks, 2..8 each
  const size = el('div', 'display:flex; flex-wrap:wrap; gap:6px 10px; margin:6px 0;');
  const unit = t.unit || 1, custom = isCustomBondTile(t), cut = unit < 1 || custom; // 31b: at 1/2 or 1/4 a column is that fraction of a brick
  for (const [key, text, val] of [['rows', 'Courses', t.rows], ['cols', cut ? 'Cells' : 'Bricks', t.cols]]) {
    const w = el('div', 'display:flex; align-items:center; gap:4px; font-size:11px;', '');
    w.appendChild(el('span', '', text));
    for (const [d, sym] of [[-1, '-'], [1, '+']]) {
      const b = el('button', 'width:22px; min-width:0; padding:0;', sym);
      b.type = 'button'; b.className = 'cad-btn'; b.id = `brickBuilder_${key}_${d > 0 ? 'more' : 'less'}`;
      b.disabled = (d < 0 && val <= L.min) || (d > 0 && val >= L.max);
      b.addEventListener('click', () => (key === 'rows' ? builderResize(t.rows + d, t.cols) : builderResize(t.rows, t.cols + d)));
      if (d < 0) w.appendChild(b);
      else { w.appendChild(el('span', 'width:14px; text-align:center;', String(val))); w.appendChild(b); }
    }
    size.appendChild(w);
  }
  box.appendChild(size);
  // the tile: row 0 = the BOTTOM course; caps at ~16 cells across and zooms (the cell width shrinks to fit), scrolling
  // beyond. At 1 a cell is a brick, staggered per the base (accentGrid's half-bond rule); at 1/2 or 1/4 a cell is that
  // fraction of a brick on the engine's own grid (accentCuts: columns from the wall's left edge, no stagger), drawn
  // that fraction of a brick wide
  const OFFSET_COL = 30; // 31e: the course offsets' column (2 x 12 px buttons), reserved so the cells shrink instead
  const avail = custom ? Math.max(60, (box.clientWidth || 200) - 18 - OFFSET_COL) : Math.max(120, (box.clientWidth || 200) - 18);
  const stagger = cut ? 0 : _staggerOf(t.base), gap = custom ? 4 : 2; // 31e: a joint wide enough to tap
  const cw = Math.max(9, Math.min(30 * unit, avail / (Math.min(t.cols, L.maxCellsAcross) + stagger) - gap)); // the stagger's half brick too
  const ch = Math.max(8, Math.round(Math.min(30, (cw + gap) / unit) * 0.45)); // a course is as high as a whole brick reads
  const grid = el('div', `position:relative; height:${t.rows * (ch + gap)}px; width:${(t.cols + stagger) * (cw + gap) + (custom ? OFFSET_COL : 0)}px; margin:4px 0 8px;`);
  grid.id = 'brickBuilderTile';
  const wrap = el('div', 'overflow-x:auto;');
  const fill = (on) => (on ? 'background:#8e2f1c; box-shadow:1px 1px 0 #2b1a14;' : 'background:#d07a5c; opacity:0.85;');
  for (let r = 0; r < t.rows; r++) {
    const shift = (r % 2) * stagger * (cw + gap);
    const top = (t.rows - 1 - r) * (ch + gap);
    const pieceOf = custom ? pieceOfCells(t.bond.courses[r], t.cols) : null;
    for (let i = 0; i < t.cols; i++) {
      const on = t.cells[r][i];
      const c = el('button', `position:absolute; left:${shift + i * (cw + gap)}px; top:${top}px; width:${cw}px; height:${ch}px; padding:0; min-width:0; border:0; border-radius:2px; cursor:pointer; `
        + fill(on));
      c.type = 'button'; c.id = `brickBuilderCell_${r}_${i}`; c.title = `course ${r + 1}, ${cut ? 'cell' : 'brick'} ${i + 1}`;
      if (custom) _dragJoin(c, r, i);
      else c.addEventListener('click', () => builderToggleCell(r, i));
      grid.appendChild(c);
      // 31e: inside a piece the gap before a cell is a JOINT handle drawn in the piece's colour (the piece reads as one
      // brick); tapping it splits the brick there. Between pieces the gap stays open (a real joint).
      if (custom && i > 0 && pieceOf[i] === pieceOf[i - 1]) {
        const j = el('button', `position:absolute; left:${shift + i * (cw + gap) - gap - 1}px; top:${top}px; width:${gap + 2}px; height:${ch}px; padding:0; min-width:0; border:0; cursor:col-resize; z-index:1; ` + fill(on));
        j.type = 'button'; j.id = `brickBuilderJoint_${r}_${i}`; j.title = 'Split the brick here';
        j.addEventListener('click', () => builderSplit(r, i));
        grid.appendChild(j);
      }
    }
    if (custom) { // 31e: offset this course by one cell
      for (const [d, sym, side] of [[-1, '‹', 'left'], [1, '›', 'right']]) {
        const o = el('button', `position:absolute; left:${t.cols * (cw + gap) + 4 + (d > 0 ? 14 : 0)}px; top:${top}px; width:12px; height:${ch}px; padding:0; min-width:0; font-size:10px; line-height:${ch}px;`, sym);
        o.type = 'button'; o.className = 'cad-btn'; o.id = `brickBuilderOffset_${r}_${side}`; o.title = `Offset course ${r + 1} ${side}`;
        o.addEventListener('click', () => builderShift(r, d));
        grid.appendChild(o);
      }
    }
  }
  wrap.appendChild(grid);
  box.appendChild(wrap);
  if (custom) box.appendChild(el('div', 'font-size:11px; opacity:0.7; margin:-4px 0 6px;', 'Tap a brick to raise it · drag across cells to join · tap a joint to split · ‹ › offset a course'));
  // start from a built-in preset (its tile; the preset itself stays)
  const from = el('select', 'width:100%; font-size:11px; margin-bottom:6px;');
  from.id = 'brickBuilderStartFrom';
  const opt = (text, value) => { const o = document.createElement('option'); o.textContent = text; o.value = value; return o; };
  from.appendChild(opt('Start from a preset…', ''));
  for (const preset of ACCENT_PRESETS) { const tt = tileOf(preset); if (tt) from.appendChild(opt(`${preset.label} (${tt.rows}x${tt.cols})`, preset.id)); }
  from.addEventListener('change', () => builderStartFrom(from.value));
  box.appendChild(from);
  // name + save / close
  // the name on its own line, Save + Close sharing the next (measured: in one row the name field was 8 px wide)
  const row = el('div', 'display:flex; flex-wrap:wrap; gap:4px;');
  const name = el('input', 'flex:1 1 100%; min-width:0; font-size:11px;');
  name.id = 'brickBuilderName'; name.placeholder = 'Name'; name.value = _builder.name;
  name.addEventListener('input', () => { _builder.name = name.value; });
  const save = el('button', 'flex:1; min-width:0;', 'Save'); save.type = 'button'; save.className = 'cad-btn cad-btn-primary'; save.id = 'brickBuilderSave';
  save.addEventListener('click', () => builderSave(name.value));
  const close = el('button', 'flex:1; min-width:0;', 'Close'); close.type = 'button'; close.className = 'cad-btn'; close.id = 'brickBuilderClose';
  close.addEventListener('click', () => closePatternBuilder());
  row.append(name, save, close);
  box.appendChild(row);
}

/** Custom: arm (or disarm) the canvas click mode. Each click toggles the brick under it -- stored as a
 *  POINT (brick-accents.js toggleAccentClick), so it follows a re-lay to whichever brick lies there. */
export function toggleAccentClickMode(target = { kind: 'wall' }) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  const same = _accentClickArmed && JSON.stringify(_accentClickTarget) === JSON.stringify(target);
  if (_accentClickArmed) _disarmAccentClick();
  if (same) return;
  _accentClickArmed = true;
  _accentClickTarget = target;
  const acc = ELEMENT_ACCENTS[target.kind];
  editor._brickAccentClick = (pt) => {
    if (target.kind === 'wall' && _switchRegionAt(editor, pt)) return; // a tap on another region's brick picks that region
    const a = acc.get(target);
    acc.set(target, { ...a, preset: ACCENT_CUSTOM.id, clicks: toggleAccentClick(a.clicks || [], pt, acc.bricks(editor, target)) });
    _accentChanged('surface');
  };
  const before = _cutsKey(); // Click bricks over a CUT tile: the wall goes back to whole bricks
  acc.set(target, { ...acc.get(target), preset: ACCENT_CUSTOM.id });
  setEditorMode(editor, 'brickAccentClick');
  _accentChanged('surface', before);
}

/* Per-element ACCENTS (advisor: Frame bands + Brush strokes, like the Wall): where each element's accent lives and
 * which bricks Click bricks hits, declared once. The Wall's keeps its own row + the builder; a band / the Brush get
 * the periodic presets + Click bricks (no Custom: PATTERN_BUILDER_SCOPE). */
const _runPolys = (editor, sel) => [...(editor?._sketchLayer?.node?.querySelectorAll?.(sel) || [])].map((n) => ({
  polygon: (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((p) => { const [x, y] = p.split(',').map(Number); return { x, y }; }) }));
const ELEMENT_ACCENTS = {
  wall: { get: () => _accent(), set: (t, a) => { P.brickSettings.accent = a; }, bricks: (editor) => wallBrickPolygons(editor) },
  frameBand: {
    get: (t) => ({ ...DEFAULT_ACCENT, ...((P.brickSettings.frameBandAccents || [])[t.band] || {}) }),
    set: (t, a) => { const list = [...(P.brickSettings.frameBandAccents || [])]; list[t.band] = a; P.brickSettings.frameBandAccents = list; },
    bricks: (editor, t) => _runPolys(editor, `[data-brick-gen="1"][data-brick="frame"][data-brick-band="${t.band}"]`),
  },
  brush: {
    get: () => ({ ...DEFAULT_ACCENT, ...(P.brickSettings.brushAccent || {}) }),
    set: (t, a) => { P.brickSettings.brushAccent = a; },
    bricks: (editor) => _runPolys(editor, '[data-brick-gen="1"][data-brick="brush"]'),
  },
};
let _accentClickTarget = { kind: 'wall' };
const _targetKey = (t) => (t.kind === 'frameBand' ? `band${t.band}` : t.kind);

/** An element's accent preset (Frame band i, the Brush): the same rules as the Wall's. (Its height: the board's ONE Accent
 *  lift, settings-overlap -- an accent's own levelIn is retired, never written.) */
export function setElementAccent(target, patch, commit = 'surface') {
  const acc = ELEMENT_ACCENTS[target.kind];
  if (!acc) return;
  const { levelIn: _retired, ...own } = patch;
  const next = { ...acc.get(target), ...own };
  if (patch.preset && patch.preset !== ACCENT_CUSTOM.id && _accentClickArmed && _targetKey(_accentClickTarget) === _targetKey(target)) _disarmAccentClick();
  acc.set(target, next);
  renderElementAccentRows();
  _accentChanged(commit);
}

/** One Accent row (None + the presets as engine icons, the name as tooltip; Click bricks) for a non-Wall element, ids
 *  prefixed per element: brickAccent_<key>_<preset>, brickAccentClick_<key>. (Its level box, brickAccentLevel_<key>, is gone:
 *  settings-overlap, Fred 2026-12-29 "un seul accent lift pour tout" -- General's Accent lift lifts every accent.) */
/** Brick polish item 10 (the Brush's row read "Accent [None] None Click"): `labelled: false` = the row under its own
 *  'Accent relief' section title (the Brush) -- no "Accent" word, the None tile drawn like the Wall's (the plain wall
 *  icon), the chip + its name on one line like the Pattern row; a band's row keeps its "Accent" word (beside its pattern). */
function renderAccentRowFor(container, target, iconPx, { labelled = true } = {}) {
  const key = _targetKey(target);
  const a = ELEMENT_ACCENTS[target.kind].get(target);
  const row = document.createElement('div');
  row.className = 'brick-element-accent';
  row.dataset.accentFor = key;
  row.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:2px 0 6px;';
  if (labelled) {
    const label = document.createElement('span');
    label.textContent = 'Accent';
    label.style.cssText = 'font-size:11px; font-weight:600; opacity:0.75; width:44px; flex:0 0 auto;';
    row.appendChild(label);
  }

  const popover = document.createElement('div'); // the accent buttons: the picker's grid (Click and the level stay in the row)
  popover.id = `brickAccentPopover_${key}`;
  row.appendChild(popover);
  for (const c of ACCENT_CHOICES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (a.preset === c.id ? ' active' : '');
    btn.id = `brickAccent_${key}_${c.id}`;
    btn.title = c.label;
    btn.setAttribute('aria-label', c.label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = c.id === 'none' && labelled ? '<span style="font-size:11px; line-height:16px; padding:0 3px;">None</span>' : (accentIconSvg(c.id, iconPx, { sunk: _accentSunk() }) || c.label);
    btn.addEventListener('click', () => setElementAccent(target, { preset: c.id }));
    popover.appendChild(btn);
  }
  const wrap = mountIconGrid(popover, { label: 'Accent', ids: { wrap: `brickAccentTriggerWrap_${key}`, chip: `brickAccentTrigger_${key}`, name: `brickAccentTriggerName_${key}` } });
  if (!labelled && wrap) wrap.style.flex = '1 1 100%'; // the chip + its name: one line, as the Pattern row
  wrap?.setAttribute(BRICK_SETTING_ATTR, accentSettingPath(target, 'preset')); // Easy's "N changed" (BRICK_SETTING_OF)

  const click = document.createElement('button');
  click.type = 'button';
  click.className = 'cad-btn' + (a.preset === ACCENT_CUSTOM.id && _accentClickArmed && _targetKey(_accentClickTarget) === key ? ' active' : '');
  click.id = `brickAccentClick_${key}`;
  click.textContent = UI_LABELS.pickAccentBricks; // brick polish item 9/10: a finger picks too; owner 2026-12-28: 'Pick accent bricks'
  click.title = 'Pick accent bricks of this element on the canvas to raise / sink them';
  click.style.cssText = 'font-size:11px; padding:0 6px; min-width:0;';
  click.addEventListener('click', () => toggleAccentClickMode(target));
  row.appendChild(click);
  container.appendChild(row);
}
/** A non-Wall element's accent field as a BRICK_SETTING_ATTR path (ELEMENT_ACCENTS' stores): an absent band entry reads
 *  DEFAULT_ACCENT's, as ELEMENT_ACCENTS.frameBand.get does. */
function accentSettingPath(target, field) {
  if (target.kind === 'brush') return `brushAccent.${field}`;
  if (target.kind === 'frameBand') return `frameBandAccents.${target.band}.${field}|=${JSON.stringify(DEFAULT_ACCENT[field])}`;
  return `accent.${field}`;
}
/** Re-render every non-Wall element's Accent row (the Frame bands' + the Brush's). */
export function renderElementAccentRows() {
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  const brush = document.getElementById('brickBrushAccentRow');
  if (brush) { brush.innerHTML = ''; renderAccentRowFor(brush, { kind: 'brush' }, 22, { labelled: false }); }
}

function _disarmAccentClick() {
  if (!_accentClickArmed) return;
  _accentClickArmed = false;
  _accentClickTarget = { kind: 'wall' };
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor && editor._currentMode === 'brickAccentClick') setEditorMode(editor, 'select');
  syncAccentControls();
}

function syncElementLevels() {
  const levels = P.brickSettings.elementLevelIn || {};
  for (const kind of BRICK_KINDS) {
    const el = document.getElementById(`brickLevel_${kind}`);
    if (el && document.activeElement !== el) el.value = levels[kind] || 0;
  }
}

/** Audit C6: the Stripe panel in the Brick tab -- its A/B/C slots pick a brick STYLE (thumbnails from
 *  BRICK_STRIPE_STYLES), Artwork's colour swatches/presets/reset are hidden. Elsewhere it is untouched. */
const STRIPE_SLOTS = ['A', 'B', 'C'];
const _thumbOf = (style) => { const set = brickSetById(style.setId); return set && set.samples && set.samples[0] ? set.samples[0].image : ''; };

function renderStripeBrickStyles(container) {
  if (!container) return;
  container.innerHTML = '';
  STRIPE_SLOTS.forEach((slot, i) => {
    const row = document.createElement('div');
    row.id = `stripeBrickSlot_${slot}`;
    row.style.cssText = 'display:flex; align-items:center; gap:4px;';
    const tag = document.createElement('span');
    tag.textContent = slot;
    tag.style.cssText = 'width:12px; font-weight:600;';
    row.appendChild(tag);
    for (const style of BRICK_STRIPE_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `stripeBrickStyle_${slot}_${style.id}`;
      btn.title = style.label;
      btn.className = 'stripe-brick-style-btn';
      btn.style.cssText = 'flex:1; height:30px; padding:2px; border:1px solid #ccc; border-radius:3px; background:#fff; cursor:pointer; position:relative;';
      const img = document.createElement('img');
      img.src = _thumbOf(style);
      img.alt = style.label;
      img.style.cssText = 'width:100%; height:100%; object-fit:cover; display:block;'
        + (style.profile === 'continuous' ? ' filter:blur(0.6px) saturate(0.85);' : '');
      btn.appendChild(img);
      if (style.profile === 'continuous') {
        const band = document.createElement('span'); // "one band": no joints
        band.textContent = '=';
        band.style.cssText = 'position:absolute; right:2px; bottom:0; font-size:10px; font-weight:700; color:#fff; text-shadow:0 0 2px #000;';
        btn.appendChild(band);
      }
      btn.addEventListener('click', () => setStripeStyle(i, style.id));
      row.appendChild(btn);
    }
    container.appendChild(row);
  });
}

function syncStripeBrickStyles() {
  const picks = P.brickSettings.stripeStyles || DEFAULT_STRIPE_STYLE_PICKS;
  const useC = !!document.getElementById('stripeThree')?.checked;
  STRIPE_SLOTS.forEach((slot, i) => {
    const row = document.getElementById(`stripeBrickSlot_${slot}`);
    if (row) row.style.display = i < 2 || useC ? 'flex' : 'none';
    for (const style of BRICK_STRIPE_STYLES) {
      const btn = document.getElementById(`stripeBrickStyle_${slot}_${style.id}`);
      if (!btn) continue;
      const on = (picks[i] || DEFAULT_STRIPE_STYLE_PICKS[i]) === style.id;
      btn.classList.toggle('active', on);
      btn.style.outline = on ? '2px solid #0078d4' : 'none';
    }
  });
}

function syncStripePanelContext() {
  const brick = getEditorTab() === 'brick';
  const show = (id, on, display = '') => { const el = document.getElementById(id); if (el) el.style.display = on ? display : 'none'; };
  show('stripeColorPresets', !brick, 'flex');
  show('stripeColorSwatches', !brick, 'flex');
  show('stripeColorsReset', !brick);
  show('stripeBrickStyles', brick, 'flex');
  const label = document.getElementById('stripeColoursLabel');
  if (label) label.textContent = brick ? 'Brick styles' : 'Colours';
  const hint = document.getElementById('stripeTargetHint');
  if (hint) {
    if (hint.dataset.artworkText == null) hint.dataset.artworkText = hint.textContent;
    hint.textContent = brick ? 'Tap a brush stroke to split it into runs; each run takes brick style A / B (/ C), in order. Tap it again to re-stripe.' : hint.dataset.artworkText;
  }
  if (brick) syncStripeBrickStyles();
}

/** Audit C6: pick slot `slot`'s (0 = A) brick style. Brush strokes only (never pending the Wall/Frame);
 *  re-commits so every striped run shows the new pick at once (regenerateOwnedBrickElements on commit). */
export function setStripeStyle(slot, styleId) {
  if (!BRICK_STRIPE_STYLES.some((s) => s.id === styleId)) return;
  const picks = [...(P.brickSettings.stripeStyles || DEFAULT_STRIPE_STYLE_PICKS)];
  picks[slot] = styleId;
  P.brickSettings.stripeStyles = picks;
  syncStripeBrickStyles();
  notifyChange();
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor) { editor._brickSettings = P.brickSettings; commitEdit(editor); }
}

/** Brick regions (Fred 2026-12-25): the Brush's Raised setting (the merged Raised brush) -- its own fields, absent on every
 *  board from before (absent = a plain stroke: level 0, mode 'bricks'), so no saved board's next stroke changes. */
export const BRUSH_RAISED = Object.freeze({ levelKey: 'brushLevelIn', modeKey: 'brushRaisedMode', level: 0, mode: 'bricks' });
const _brushLevel = (s) => (Number.isFinite(s && s[BRUSH_RAISED.levelKey]) ? s[BRUSH_RAISED.levelKey] : BRUSH_RAISED.level);
const _brushMode = (s) => (s && s[BRUSH_RAISED.modeKey]) || BRUSH_RAISED.mode;
/** The stroke fields a Brush stroke freezes for its Raised setting: { levelIn, strokeMode } (the Raised brush's own) when it is
 *  raised or a grout cut, else none -- a plain stroke's snapshot is what it always was. */
export function brushRaisedOverrides(s) {
  const level = _brushLevel(s), mode = _brushMode(s);
  return level !== 0 || mode !== BRUSH_RAISED.mode ? { levelIn: level, strokeMode: mode } : {};
}
/* (the Raised brush's mode toggle -- Raised bricks | Grout cut -- is gone, Fred 2026-12-27 "grout cut and stroke should be a
 * tool not a panel": the Grout cut is its own tool, BRICK_TOOLS 'groutCut'; a stroke still freezes strokeMode as before) */
function syncRaisedSection() {
  const lvl = document.getElementById('brickRaisedLevel');
  if (lvl && document.activeElement !== lvl) lvl.value = _brushLevel(P.brickSettings);
}

export function setBrickTopMode(mode, commit = 'surface') {
  P.brickSettings.brickTopMode = (WALL_SITS.find((w) => w.id === mode) || WALL_SITS.find((w) => w.id === 'organic')).id;
  syncBrickTopToggle();
  commitBrickSetting(commit);
}

/** The Wear slider's row follows the Finish: shown only for a surface style that declares `wear` (Weathered; a saved board's
 *  Custom one too). (The Surface row retired 2026-12-29 -- Finish New | Weathered is the one choice; the stored fields are unchanged.) */
function syncSurfaceStyleToggle() {
  const current = surfaceStyleById(P.brickSettings.surfaceStyle);
  const row = document.getElementById('brickSurfaceWearRow');
  if (row) row.style.display = current.wear ? '' : 'none';
  if (current.wear) {
    const w = Number.isFinite(P.brickSettings.surfaceWear) ? P.brickSettings.surfaceWear : current.wear.default;
    setPair('brickSurfaceWearSlider', 'brickSurfaceWear', w);
  }
}


/** FINISH (the Bricks regroup, owner 2026-12-28; editor/brick-surface-styles.js BRICK_FINISHES): the finish whose every declared
 *  field the board holds now (an absent field reads its declared default: core/state.js DEFAULT's surfaceWear 0.5, wearIn 0,
 *  suppression 0), else null ("Custom"). Pure. */
const FINISH_FIELD_DEFAULTS = Object.freeze({ surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0, suppression: 0 }); // (suppression: Ruin's, read only)
const finishValue = (s, k) => (k === 'surfaceStyle' ? surfaceStyleById(s && s[k]).id : (s && Number.isFinite(Number(s[k])) && s[k] !== null && s[k] !== '' ? Number(s[k]) : FINISH_FIELD_DEFAULTS[k]));
export function finishOf(settings) {
  return BRICK_FINISHES.find((f) => Object.entries(f.sets).every(([k, v]) => finishValue(settings, k) === v)) || null;
}
export const FINISH_CUSTOM_NOTE = 'Custom: tap New or Weathered to reset it.'; // (Missing bricks retired 2026-12-28; Wear depth is the Wear's own since Wear became one slider)
function renderFinishRow(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const f of BRICK_FINISHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relief-toggle-btn';
    btn.id = `brickFinish_${f.id}`;
    btn.title = f.note;
    const label = document.createElement('span');
    label.textContent = f.label;
    btn.appendChild(label);
    // one global undo step per pick, behind the loading card (the quick rows' path: a finish with a crumble re-lays)
    btn.addEventListener('click', () => (finishOf(P.brickSettings) || {}).id === f.id ? undefined : withLoadingStageShownFirst('bricks', () => recordBoardStep(`Bricks: Finish ${f.label}`, () => setFinish(f.id))));
    container.appendChild(btn);
  }
  syncFinishRow();
}
function syncFinishRow() {
  const cur = finishOf(P.brickSettings);
  for (const f of BRICK_FINISHES) {
    const btn = document.getElementById(`brickFinish_${f.id}`);
    if (!btn) continue;
    btn.classList.toggle('active', !!cur && cur.id === f.id);
    // a retired finish (Ruin, owner 2026-12-28) shows only on a saved board that has it (the Overall % rule)
    if (f.retired) btn.style.display = cur && cur.id === f.id ? '' : 'none';
  }
  const note = document.getElementById('brickFinishNote');
  if (note) note.textContent = cur ? cur.note : FINISH_CUSTOM_NOTE;
}
/** A finish tapped: its declared fields written -- the surface / wear pair only (settings-overlap, Fred 2026-12-29: "Finish
 *  writes only what it shows": no joint profile, no crumble), ONE commit. The current finish tapped again changes nothing. */
export function setFinish(id, commit = 'generate') {
  const f = BRICK_FINISHES.find((x) => x.id === id);
  if (!f || (finishOf(P.brickSettings) || {}).id === id) return;
  _wearDepthKept = false; // (a finish's pair is on the line: the retired Wear depth row goes)
  for (const [k, v] of Object.entries(f.sets)) {
    P.brickSettings[k] = k === 'surfaceStyle' ? surfaceStyleById(v).id : v;
  }
  syncControlsFromState();
  commitBrickSetting(commit);
}

/** Over features below (the regroup: the card's 'over' row as a panel row, so the editor shows it too): Cover | Add,
 *  P.brickSettings.cover explicit true / false (a saved board's false: MIGRATIONS 'brick-cover-legacy'), a 3D-only write. */
export function setBrickCover(cover, commit = 'surface') {
  if ((P.brickSettings.cover === true) === !!cover) return; // the lit choice tapped again: nothing changes, no step
  P.brickSettings.cover = !!cover;
  syncCoverToggle();
  commitBrickSetting(commit);
}
function syncCoverToggle() {
  const on = P.brickSettings.cover === true;
  document.getElementById('brickBtnCoverCover')?.classList.toggle('active', on);
  document.getElementById('brickBtnCoverAdd')?.classList.toggle('active', !on);
}

/** F35 item 10 follow-up: the Brush tool's own Profile/Orientation toggles --
 *  same 2-state `.relief-toggle` convention as Relief above. Both settings
 *  already had real engine support (bricksAlongPath's own opts.profile/
 *  opts.orientation) with no UI control before now; like every other
 *  Brick-tab setting these affect NEW strokes going forward only -- there is
 *  no existing mechanism in this codebase to rewrite an already-drawn
 *  element's own stored BRICK_SETTINGS_ATTR snapshot (see editor-brick-tool.js's
 *  own regenerateOwnedBrickElements), so Orientation/Profile follow the same
 *  precedent Scale/Grout/Relief/etc. already set rather than inventing a new
 *  "edit an existing element" capability nothing else here has either. */
function syncProfileToggle() {
  const continuous = P.brickSettings.profile === 'continuous';
  document.getElementById('brickBtnProfileStripped')?.classList.toggle('active', !continuous);
  document.getElementById('brickBtnProfileContinuous')?.classList.toggle('active', continuous);
  syncOrientationAvailability();
  syncBrushStripes();
}

/** Fred 2026-12-27 ("have a 'number of stripes' (here 2)"): the Brick stroke's Stripes chips, one per BRUSH_STRIPES choice
 *  (editor-brick-tool.js); a pick is frozen into the next stroke (or the selected one / all strokes, as every brush field). */
function renderBrushStripesRow(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const n of BRUSH_STRIPES.choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relief-toggle-btn';
    btn.id = `brickBrushStripes_${n}`;
    btn.title = n === 1 ? 'One course of bricks along the stroke' : `${n} parallel courses of bricks along the stroke, a joint between them`;
    btn.setAttribute('aria-label', `${n} ${n === 1 ? 'stripe' : 'stripes'}`);
    btn.innerHTML = brushStripesIconSvg(n);
    btn.addEventListener('click', () => setBrushStripes(n));
    container.appendChild(btn);
  }
  // bricks audit 2 (2026-12-28): the four chips ran the Brick stroke's bar off an 820 px screen -- one picker chip (THE
  // picker, main/icon-select.js) showing the picked count's pictogram, its grid the four choices (ids + handlers kept)
  mountIconGrid(container, { label: 'Stripes', ids: { chip: 'brickBrushStripesChip' } });
  syncBrushStripes();
}
/** A Stripes choice's pictogram: n courses side by side (the stroke runs left to right), its count under them. */
export function brushStripesIconSvg(n) {
  const gap = 1.5, h = (11 - gap * (n - 1)) / n;
  const bars = Array.from({ length: n }, (_, i) => `<rect x="1.5" y="${(1 + i * (h + gap)).toFixed(2)}" width="21" height="${h.toFixed(2)}" rx="0.8" fill="currentColor"/>`).join('');
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${bars}<text x="12" y="22.5" text-anchor="middle" font-size="9" font-weight="700" fill="currentColor">${n}</text></svg>`;
}
/** Brick polish item 7's rule: an inert control says why ON its row -- Stripes set the courses of a Striped, one-band pattern. */
export const STRIPES_INERT_NOTE = 'Striped, one-band patterns only';
function syncBrushStripes() {
  if (typeof document === 'undefined') return;
  const shown = P.brickSettings.profile === 'continuous' ? null : brushStripesShown(P.brickSettings);
  for (const n of BRUSH_STRIPES.choices) {
    const btn = document.getElementById(`brickBrushStripes_${n}`);
    if (!btn) continue;
    btn.classList.toggle('active', shown === n);
    btn.disabled = shown == null;
  }
  const note = document.getElementById('brickBrushStripesNote');
  if (note) { note.textContent = shown == null ? STRIPES_INERT_NOTE : ''; note.style.display = shown == null ? '' : 'none'; }
}
export function setBrushStripes(n) {
  if (!BRUSH_STRIPES.choices.includes(n)) return;
  P.brickSettings[BRUSH_STRIPES.key] = n;
  syncBrushStripes();
  commitBrickSetting('settings');
}

function setProfile(v) {
  P.brickSettings.profile = v;
  syncProfileToggle();
  commitBrickSetting('settings');
}

/** T86 item 7 merge note (advisor asked: "decide which wins, or disable orientation when a
 *  multi-row preset is picked"): traced `bricksForBrushStroke` (editor-brick-tool.js) -- it reads
 *  `opts.orientation` ONLY on the `profile:'continuous'` path (bricksAlongPath); the Stripped path
 *  (the DEFAULT profile, every brushBandPreset including the 1-wide stretcher one) goes through
 *  `bricksContourBands` instead, which derives each band's own brick orientation from ITS pattern
 *  name (stretcher/soldier/flemish), never reading `opts.orientation` at all. So the two settings
 *  never actually COLLIDE in the engine -- Orientation is simply INERT for Stripped, every preset,
 *  not just multi-row ones. Disabling it there (rather than leaving a control that silently does
 *  nothing) is the honest fix; Continuous keeps it fully live. */
/** Brick polish item 7: the greyed Orientation's reason, shown inline under its label (the tooltip keeps the long form). */
export const ORIENTATION_INERT_NOTE = 'Continuous only';
function syncOrientationAvailability() {
  const inert = P.brickSettings.profile !== 'continuous';
  const title = inert ? 'Only affects the Continuous profile -- Striped\'s own band pattern already sets each row\'s orientation' : '';
  for (const id of ['brickBtnOrientationStretcher', 'brickBtnOrientationSoldier']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.disabled = inert;
    btn.title = title;
  }
  const note = document.getElementById('brickBrushOrientationNote');
  if (note) { note.textContent = inert ? ORIENTATION_INERT_NOTE : ''; note.style.display = inert ? '' : 'none'; note.title = title; }
}

function syncOrientationToggle() {
  const soldier = P.brickSettings.orientation === 'soldier';
  document.getElementById('brickBtnOrientationStretcher')?.classList.toggle('active', !soldier);
  document.getElementById('brickBtnOrientationSoldier')?.classList.toggle('active', soldier);
  syncOrientationAvailability();
}

function setOrientation(v) {
  P.brickSettings.orientation = v;
  syncOrientationToggle();
  commitBrickSetting('settings');
}

/** Shows ONLY the active tool's own settings section (BRICK_TOOLS' own declared
 *  `settingsSection`), hides every other tool's -- Scissors/Stripe have none (null), so
 *  selecting either hides Brush/Wall/Frame's sections with nothing of their own to show. */
/** Turn 197 + F35 item 43: the shared rows by their declared scope (BRICK_ROW_SCOPES): global rows in the General
 *  branch (phase 4: always there, its fold hides them); element rows in the armed tool's branch unless the tool declares
 *  `sharedRows: false`. */
function syncToolSections() {
  for (const tool of BRICK_TOOLS) {
    if (!tool.settingsSection) continue;
    const el = document.getElementById(tool.settingsSection);
    if (el) el.style.display = tool.id === _activeTool ? '' : 'none';
  }
  const active = BRICK_TOOLS.find((t) => t.id === _activeTool);
  const elementRows = !!active && active.sharedRows !== false;
  for (const [id, scope] of Object.entries(BRICK_ROW_SCOPES)) {
    const el = document.getElementById(id);
    const on = scope === 'element' ? elementRows : true;
    if (el) el.style.display = on ? '' : 'none';
  }
  const hint = document.getElementById('brickToolHint');
  if (hint) hint.style.display = active && !_hintOnBar(active.id) ? '' : 'none'; // (a tool whose bar row shows it: there)
  // Brick-tab v2: the armed tool's own sections (and the shared rows moved into them); General's always
  applyBrickTabSections(_activeTool || BRICK_GENERAL_TAB.id);
  syncBrickDrawerTree(activeBrickTab()); // phase 4: the armed element's branch opens (an accordion)
}

/** F35 item 21: the Large stones row shows only while the Wall's layout is fieldstone. */
const _hiddenUntilMet = (id) => {
  const rule = BRICK_CONTROL_REQUIRES.find((r) => r.hides && r.controls.includes(id));
  return !!rule && !requirementMet(rule.requires, document.getElementById(rule.requires.control), { engineOptions: ENGINE_OPTIONS, facts: keptRowFacts(P.brickSettings) });
};
/** RETIRED ROWS A SAVED BOARD STILL USES (owner 2026-12-28, main/brick-control-requires.js KEPT_FACT: the 2D look, Missing
 *  bricks + Clumping + Crumble top bias, Crumble frame too, the Wall's Lift, Edge rounding): shown only while the board holds a value they set, then with
 *  that value (a saved board loaded, an undo, a write from elsewhere). Display only: nothing is written. */
const KEPT_FACTS = new Set(Object.values(KEPT_FACT));
const KEPT_ROW_IDS = BRICK_CONTROL_REQUIRES.filter((r) => r.hides && KEPT_FACTS.has(r.requires.fact)).flatMap((r) => r.controls);
function syncKeptRows() {
  if (typeof document === 'undefined') return;
  for (const id of KEPT_ROW_IDS) { const row = document.getElementById(id); if (row) row.style.display = _hiddenUntilMet(id) ? 'none' : ''; }
  const s = P.brickSettings;
  if (!_hiddenUntilMet('brickLookModeRow')) syncLookModeRow();
  if (!_hiddenUntilMet('brickSuppressionRow')) {
    setPair('brickSuppressionSlider', 'brickSuppression', s.suppression);
    setPair('brickClumpingSlider', 'brickClumping', s.clumping);
    setPair('brickTopBiasSlider', 'brickTopBias', topBiasOf(s));
  }
  if (!_hiddenUntilMet('brickFrameCrumbleRow')) syncFrameCrumble();
  if (!_hiddenUntilMet('brickLevelRow_wall')) syncElementLevels();
  if (!_hiddenUntilMet('brickEdgeTaperRow')) syncEdgeTaperRow();
}

/** F35 item 29 (a): the Rustic rows -- hidden until the engine lists 'rustic'; the Wall's only for a running bond
 *  (isRunningBond), the Brush's always (a stroke is a run). One value per element: rusticByElement.
 *  Fred 2026-12-28: + the Brick frame's Uneven lengths, only on a preset that takes it (library.js frameTakesUnevenLengths --
 *  hidden on a motif / quoin / arch / alternating-bond preset, as the Wall's is off a running bond). */
const RUSTIC_ELEMENTS = ['wall', 'brush', 'frame'];
const RUSTIC_APPLIES = Object.freeze({
  wall: (s) => isRunningBond(s.pattern),
  brush: () => true,
  frame: (s) => frameTakesUnevenLengths(frameBandsOf(s), frameArchOf(s)),
});
const _rustic = (kind) => Number((P.brickSettings.rusticByElement || {})[kind]) || 0;
function syncRusticRows() {
  for (const kind of RUSTIC_ELEMENTS) {
    const row = document.getElementById(`brickRusticRow_${kind}`);
    const applies = RUSTIC_APPLIES[kind](P.brickSettings);
    if (row) row.style.display = applies && !_hiddenUntilMet(`brickRusticRow_${kind}`) ? '' : 'none';
    setPair(`brickRusticSlider_${kind}`, `brickRustic_${kind}`, _rustic(kind));
  }
}
export function setRustic(kind, value, phase = 'onRelease') {
  const v = Math.max(0, Math.min(1, Number(value)));
  if (!Number.isFinite(v) || !RUSTIC_ELEMENTS.includes(kind)) return;
  P.brickSettings.rusticByElement = { ...(P.brickSettings.rusticByElement || {}), [kind]: v };
  setPair(`brickRusticSlider_${kind}`, `brickRustic_${kind}`, v);
  // the Wall / Brick frame re-lay; a Brush value only applies to strokes drawn from now on (each freezes its own)
  if (kind !== 'brush') commitBrickSetting('generate', phase); else commitBrickSetting('settings', phase);
}

function syncLargeStonesRow() {
  const row = document.getElementById('brickLargeStonesRow');
  // fieldstone walls only, AND only once the engine honours the option (turn 199: never a dead control)
  if (row) row.style.display = wallLayoutFor(P.brickSettings) === 'fieldstone' && !_hiddenUntilMet('brickLargeStonesRow') ? '' : 'none';
  setPair('brickLargeStonesSlider', 'brickLargeStones', Number.isFinite(P.brickSettings.largeStones) ? P.brickSettings.largeStones : 0.5);
}

function setPair(sliderId, numberId, v) {
  const s = document.getElementById(sliderId);
  const n = document.getElementById(numberId);
  if (s) s.value = String(v);
  if (n) n.value = String(v);
}

/** Reflect P.brickSettings' current values onto every control -- needed on
 *  init and whenever a saved session restores different values. */
function syncControlsFromState() {
  const s = P.brickSettings;
  // item 68 (audit: after Undo the brush accent row / Stripe styles kept showing the undone pick, the settings were back)
  renderElementAccentRows(); syncStripeBrickStyles(); syncBrushPresetButtons(); syncRusticRows(); syncAccentLiftRow();
  syncSetPicker();
  syncFramePresetButtons();
  syncWallPatternButtons();
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  syncElementLook(); // the active element's size + joint, its default chip, its resets
  syncEdgeTaperRow();
  syncGroutPaintRow(); // item 55
  syncFrameOffsetControl();
  syncReliefToggle();
  syncControlRequires();
  syncRaisedSection();
  syncBrickTopToggle();
  syncSurfaceStyleToggle();
  syncFinishRow(); // the regroup: the Finish that matches the board now
  syncCoverToggle();
  syncElementLevels();
  syncAccentControls();
  setPair('brickReliefHeightSlider', 'brickReliefHeight', s.reliefIn);
  setPair('brickSuppressionSlider', 'brickSuppression', s.suppression);
  setPair('brickClumpingSlider', 'brickClumping', s.clumping);
  setPair('brickTopBiasSlider', 'brickTopBias', topBiasOf(s)); // item 9
  syncFrameCrumble();
  syncKeptRows();
  syncWindowSurround();
  document.getElementById('brickSeed').value = s.seed;
  syncProfileToggle();
  syncOrientationToggle();
  syncToolSections();
}

/** F35 item 10 follow-up (Fred, folded in with the slider-timing ask): an 'auto'-committed brick
 *  slider (the main sidebar's -- BRICK_COMMIT below) regenerates on RELEASE ('change': blur/Enter/
 *  mouse-up), not on every raw drag tick ('input'), WITH a live, throttled 2D-only preview while
 *  dragging. The editor Brick tab's own sliders are 'generate' bindings: no preview, no re-lay,
 *  they only mark Generate pending (audit K4: this header used to describe them as re-laying).
 *  Declared ONCE here -- every bindSlider call site below shares this one mechanism. Wall/Frame only: a Brush stroke's own settings are frozen at
 *  draw time (no existing "edit an already-drawn element" mechanism, see the Brush-section header
 *  above), so there is nothing for a slider to live-preview while Brush is the active tool. */
const LIVE_PREVIEW_INTERVAL_MS = 100; // ~10/sec, Fred's own spec
const SLOW_PREVIEW_MS = 50; // measured (not guessed) threshold for falling back to outline-only
let _liveFrame = null, _lastLiveAt = 0, _dragSlow = false;

function _cancelLivePreview() {
  if (_liveFrame != null) { cancelAnimationFrame(_liveFrame); _liveFrame = null; }
}

function _runLivePreview() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  if (_activeTool !== 'wall' && _activeTool !== 'frame') return; // Brush/other: nothing to live-preview
  const frameGeom = resolveFrameGeom(editor);
  if (_activeTool === 'frame' && !frameGeom) return; // Frame tool, no usable frame: nothing to preview
  if (_dragSlow) { runBricksOutlinePreview(editor); return; }
  const t0 = performance.now();
  runBricksPreview(editor, P.brickSettings, frameGeom, _kindsToLay(editor, frameGeom)); // Wall: frameGeom may be undefined (whole-board fill)
  if (performance.now() - t0 > SLOW_PREVIEW_MS) _dragSlow = true; // this drag only -- commit resets it
}

function _scheduleLivePreview() {
  if (_liveFrame != null) return; // already queued -- the frame that runs reads the LATEST settings
  _liveFrame = requestAnimationFrame(() => {
    _liveFrame = null;
    const now = performance.now();
    if (now - _lastLiveAt < LIVE_PREVIEW_INTERVAL_MS) { _scheduleLivePreview(); return; } // throttle window not up yet
    _lastLiveAt = now;
    _runLivePreview();
  });
}

/** How a brick-setting change is committed -- declared per control binding, never an ad-hoc if at the call
 *  site. Same P.brickSettings underneath.
 *  - 'auto' (a LAYOUT setting): the change re-lays straight away (brick layout + layer tooling -> height/3D,
 *    via runBricks), with the live 2D preview while a slider drags.
 *  - 'generate' = 'auto'. F35 item 27 (Fred, 2026-10-04 evening, reversing the morning's "the editor waits for
 *    Generate"): the editor Brick tab re-lays at once exactly like the sidebar. The name stays: it is what the
 *    editor's bindings declare (their entry point), it simply commits the same way. Nothing is ever pending;
 *    the Generate button is "re-lay now".
 *  onDrag = a slider/field's raw 'input' tick; onRelease = a slider's 'change' or a discrete click. */
// bricks-speed 2026-12-28 (phone CPU x4, the Bricks card's Height typed: 51-72 ms blind before the 'bricks' card -- the tick's
// session save ran in the tap, as BRICK_COMMIT.surface's did before 2026-10-11): a drag tick restyles the strokes and
// previews; the session is saved by the release (the staged lay's `save`) or the typing settle (settleAfterTyping), which
// commits through that same release. Review B3 (2026-12-28): a tick still SCHEDULES the save (core/state.js
// scheduleSessionSave: a trailing timer, nothing in the tap) -- a drag or typing that never releases (pointercancel, an
// app switch) is saved, and flushSessionSave on hide finds it pending
const AUTO_COMMIT = {
  onDrag: () => { _scheduleStrokeRestyle(); _scheduleLivePreview(); scheduleSessionSave(); },
  // the release's session save runs inside the staged lay, after its card paints (_relayStaged `save`)
  onRelease: () => { _relayOnRelease(); },
};

/** Blind-spot audit B8 + F35 item 41 (Fred: "the screen looks frozen"): the lay is synchronous, so its 'bricks' stage
 *  can only paint if it is shown FIRST and the lay runs after it. EVERY re-lay a gesture causes does that (advisor,
 *  after item 41 measured lays the old 300 ms prediction missed: Generate on a new Wall+Frame mix 747 ms, a rock set ->
 *  new pattern 1.6 s, both at CPU x10, nothing shown). One queued lay reads the LATEST settings when it runs. */
// gate-flakes 2026-12-24 (the blind matrix's 'Wall Generate, the first lay', phone CPU x4: the tap froze 60-69 ms before
// the 'bricks' card -- MEASURED by its profile: the layer stack's rebuild for the 'layerStackStale' summary, 17 ms + its
// cards, and the release's session save, 9 ms, ran in the tap after the card was set): a release's session save (`save`)
// and the stack's stale summary (_stackStalePending, commitBrickSetting) run INSIDE the staged lay -- after the card paints,
// as 200ad4c moved the requires sync. Same order of writes as before for the lay: the save first, then the lay.
// brick regions (ASUS matrix brush group on 618f0795: a Grout cut stroke drawn while the mode click's relay was still
// queued took TWO undo steps -- the merge kept the older amend, no longer the stack's top, so the lay pushed a step of its
// own): the merged lay amends the NEWEST step asked for. commitEdit amends only the stack's top, so a stale one never wins.
let _relayQueued = null; // the queued lay's options
function _relayStaged(opts = {}) {
  if (_relayQueued) { _relayQueued = { amend: opts.amend || _relayQueued.amend || null, save: _relayQueued.save || !!opts.save }; return; }
  _relayQueued = { amend: opts.amend || null, save: !!opts.save };
  const closeHoldStage = _takeBoardRelayHold(); // a board-size re-lay: its stage closes once the lay has committed
  withLoadingStageShownFirst('bricks', () => {
    try {
      const o = _relayQueued; _relayQueued = null;
      if (o.save) notifyChange();
      generateBricks(o); flushControlRequires();
    } finally { flushStackStale(); closeHoldStage(); }
  });
}
// bricks-speed 2026-12-28 (phone CPU x4: a Height release froze 51-72 ms before its card -- the drag's last live preview,
// queued for the next frame, laid before the card's second frame): the staged lay lays the latest settings anyway
// (generateBricks cancels it too), so the release drops it first
function _relayOnRelease() { _cancelLivePreview(); _relayStaged({ save: true }); }
const BRICK_COMMIT = {
  generate: AUTO_COMMIT,
  auto: AUTO_COMMIT,
  // F35 item 18: a 3D-only setting (SURFACE_ONLY_SETTING_KEYS below) -- the 2D layout is unchanged,
  // so nothing to re-lay and nothing pending: just re-mask the heights through the editor's own
  // change pipeline (main/app-init.js onChange -> refreshAllStampMasks), from either entry point.
  // a drag tick only saves; the re-mask (the expensive height pass) runs once on release
  // seat D 2026-10-11 (the 3D-controls sweep, claude_1, 900 px, CPU x4: Surface wear / Grout depth 100-125 ms blind
  // before their card -- the release's session save, undo push and the change pipeline's serialize ran first): the
  // release runs behind its 'heightMask' stage, painted first, like 'generate' behind 'bricks'. A drag tick restyles the
  // strokes only: its session save (~50 ms at CPU x4, every tick, before any card) waits for the release, which saves.
  // bricks-speed 2026-12-28 (phone CPU x4: a Wear release froze 88-117 ms before its card -- the requires sync and the
  // stack's stale summary ran in the tap): `stagesRelease` -- the release's own stage runs them, after the card paints
  surface: {
    stagesRelease: true,
    onDrag: () => { _scheduleStrokeRestyle(); },
    onRelease: () => withLoadingStageShownFirst('heightMask', () => {
      try { notifyChange(); _remaskSurface(); flushControlRequires(); } finally { flushStackStale(); }
    }),
  },
  // item 68 (advisor, item 38's precedent): a setting for the NEXT stroke (Brush profile / orientation / preset /
  // rustic, Raised level / mode) changes no canvas, but it is still an undo step of its own -- before, Undo right after
  // one took back the previous canvas edit (the last stroke) and left the setting. One push, nothing re-laid.
  settings: {
    onDrag: () => { notifyChange(); },
    onRelease: () => { notifyChange(); _settingsStep(); },
  },
};

function _settingsStep() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor && typeof editor.pushState === 'function') commitEdit(editor); // the entry carries the settings (item 38)
}

function _remaskSurface() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  // F35 item 38: a 3D-only change is an undo step of its own too (its entry carries the settings; the canvas is the
  // same) -- commitEdit = push + the same commit pipeline the bare _notifyChange ran
  if (editor && typeof editor.pushState === 'function') commitEdit(editor);
  else if (editor && typeof editor._notifyChange === 'function') editor._notifyChange('commit');
}

/** F35 item 38: the brick SETTINGS ride in every editor undo entry (editor/undo-parts.js), so Undo / Redo put back the
 *  settings that laid the canvas they restore -- every brick element setting at once (pattern, set, unit, accent +
 *  builder tile, level, rustic, rotation, area width ...), one stack. BRICK_UNDO_KEEPS = what an undo never takes back:
 *  the saved patterns are a library the user keeps, not an edit of this canvas. Restoring replaces P.brickSettings and
 *  announces it ('brickSettingsRestored': the panel re-syncs, no re-lay -- the canvas came back with the entry). */
export const BRICK_UNDO_KEEPS = Object.freeze(['userPatterns']);
const _cloneSettings = (s) => (typeof structuredClone === 'function' ? structuredClone(s) : JSON.parse(JSON.stringify(s)));
function _takeBrickSettings() {
  const s = _cloneSettings(P.brickSettings || {});
  for (const k of BRICK_UNDO_KEEPS) delete s[k];
  return s;
}
function _restoreBrickSettings(snap) {
  if (!snap) return;
  const keep = Object.fromEntries(BRICK_UNDO_KEEPS.filter((k) => P.brickSettings && k in P.brickSettings).map((k) => [k, P.brickSettings[k]]));
  P.brickSettings = { ..._cloneSettings(snap), ...keep };
  // the open builder follows the restored accent (its tile), or closes when the accent is no longer a tile
  if (_builder.open) {
    const a = P.brickSettings.accent;
    if (a && a.preset === ACCENT_TILE.id && a.tile) _builder.tile = _tileCopy(a.tile.rows, a.tile.cols, a.tile);
    else _builder.open = false;
    renderPatternBuilder();
  }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
}
registerUndoPart('brickSettings', { take: _takeBrickSettings, restore: _restoreBrickSettings });

/** Grout per element: the Grout box shows + edits the ACTIVE element's joint (the Raised brush shares the Brush's;
 *  no element tool = the Wall's). */
const JOINT_ELEMENTS = ['wall', 'frame', 'brush'];
const _jointKind = () => JOINT_ELEMENT[_setKind()] || 'wall';
function syncGroutWidthBox() {
  const box = document.getElementById('brickGroutWidth');
  if (box) box.value = String(+elementGroutWidth(P.brickSettings, _jointKind()).toFixed(4));
}
/** Fred 2026-10-11 (EDGE TAPER): the Edge taper row shows + edits the ACTIVE element's shoulder width, as the Grout box
 *  its joint (core/bricks/library.js EDGE_TAPER; untouched = the element's set's own). 3D only: a re-mask, no re-lay.
 *  Retired 2026-12-28 (invisible on screen): the row shows only on a saved board with its own (syncKeptRows). */
function syncEdgeTaperRow() {
  setPair('brickEdgeTaperSlider', 'brickEdgeTaper', +elementEdgeRadius(P.brickSettings, _jointKind()).toFixed(4));
}
export function setElementEdge(kind, edgeIn, phase = 'onRelease') {
  const v = Number(edgeIn);
  if (!Number.isFinite(v) || v < 0) return;
  P.brickSettings.edgeByElement = { ...(P.brickSettings.edgeByElement || {}), [JOINT_ELEMENT[kind] || kind]: v };
  syncEdgeTaperRow();
  commitBrickSetting('surface', phase);
}
export function setElementGrout(kind, widthIn, phase = 'onRelease') {
  const v = Number(widthIn);
  if (!Number.isFinite(v) || v < 0) return;
  P.brickSettings.groutByElement = { ...(P.brickSettings.groutByElement || {}), [JOINT_ELEMENT[kind] || kind]: v };
  commitBrickSetting('generate', phase);
}
/** F35 item 55: the grout PAINT (colour + Edge) -- the selected Wall / Frame element's own (groutPaintByElement) when
 *  Select picked one, else the board-wide one (groutPaint, the General value every element inherits). Paint only: the
 *  grout nodes repaint (editor-brick-tool.js repaintGrout), nothing re-lays, one undo step. */
function _groutPaintTarget() {
  // Fred 2026-10-15 (colour plan): the grout colour sits in each element's Colour section -- the selected element's, else
  // the armed element's (its branch in the drawer tree); the board-wide groutPaint stays the fallback an untouched element
  // reads (groutPaintOf)
  const picked = _selectedElement && (JOINT_ELEMENT[_selectedElement.kind] || _selectedElement.kind);
  const kind = picked || (_activeTool ? JOINT_ELEMENT[_activeTool] || _activeTool : null);
  return kind && GROUT_ELEMENT_KINDS.includes(kind) ? kind : null;
}
export function setGroutPaint(patch, target = _groutPaintTarget()) {
  const p = { ...patch };
  if ('paintInsetIn' in p) { const v = Number(p.paintInsetIn); if (!Number.isFinite(v) || v < 0) return false; p.paintInsetIn = v; }
  if ('color' in p && p.color != null && !/^#[0-9a-f]{3,8}$/i.test(String(p.color))) return false;
  const s = P.brickSettings;
  if (target) s.groutPaintByElement = { ...(s.groutPaintByElement || {}), [target]: { ...groutPaintOf(s, target), ...p } };
  else s.groutPaint = { ...GROUT_PAINT_DEFAULT, ...(s.groutPaint || {}), ...p };
  syncGroutPaintRow();
  syncControlRequires(); // the grout paint's Edge greys while the colour is None (brick-control-requires.js): None <-> a colour re-reads it
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  // a board laid before item 55 has no grout node yet: its strokes regenerate, its Wall / Frame re-lay (the same bricks:
  // same settings + seed), which draws them
  if (editor && elementsWithoutGrout(editor).length) {
    forceRegenerateOwnedBrickElements(editor);
    if (elementsWithoutGrout(editor).length) { commitBrickSetting('generate'); syncQuickSettings(); return true; }
  }
  if (editor && repaintGrout(editor, s)) commitEdit(editor);
  notifyChange();
  syncQuickSettings();
  return true;
}
/** Fred 2026-10-15 (colour plan): the 2D look (board-wide) and each element's Colour section -- one swatch per role its
 *  pieces can carry (core/bricks/palette.js ROLES_FOR_KIND), its palette's colour shown, a ↺ (the Size & joint resets'
 *  icon) when the user's own differs from the default. Paint only: no re-lay; the 2D rules and the 3D drape repaint. */
const COLOUR_RESET_TITLE = 'Reset to the pattern\u2019s colour';
const _colourKind = () => JOINT_ELEMENT[_jointKind()] || _jointKind() || 'wall';
function _paletteChanged() {
  commitBrickSetting('settings'); // one undo step; applyBrickPalette runs at its start
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(BRICK_PALETTE_CHANGED));
}
export function setLookMode(mode) {
  if (mode !== 'colour' && mode !== 'height') return;
  P.brickSettings.lookMode = mode;
  syncLookModeRow();
  _paletteChanged();
}
/** `kind` = one element or a list of them (the sidebar's quick Brick colour: every element at once, one commit). */
export function setElementColour(kind, role, hex) {
  if (hex != null && !/^#[0-9a-f]{6}$/i.test(String(hex))) return false;
  const all = { ...(P.brickSettings.colourByElement || {}) };
  for (const k of [].concat(kind)) all[k] = { ...(all[k] || {}), [role]: hex };
  P.brickSettings.colourByElement = all;
  renderColourRow();
  _paletteChanged();
  return true;
}
function syncLookModeRow() {
  const mode = lookModeOf(P.brickSettings);
  document.getElementById('brickLook_colour')?.classList.toggle('active', mode === 'colour');
  document.getElementById('brickLook_height')?.classList.toggle('active', mode === 'height');
}
export function renderColourRow() {
  const host = typeof document !== 'undefined' ? document.getElementById('brickColourRow') : null;
  if (!host) return;
  const kind = _colourKind();
  const pal = paletteOf(P.brickSettings, kind);
  const own = (P.brickSettings.colourByElement && P.brickSettings.colourByElement[kind]) || {};
  host.innerHTML = '';
  for (const role of ROLES_FOR_KIND[kind] || ROLES_FOR_KIND.wall) {
    const row = document.createElement('div');
    row.className = 'brick-colour-role';
    row.style.cssText = 'display:flex; align-items:center; gap:6px; margin-bottom:4px;';
    const label = document.createElement('span');
    label.className = 'cad-label';
    label.style.cssText = 'font-size:11px; flex:0 0 52px; margin:0;';
    label.textContent = ROLE_LABELS[role];
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.id = `brickColour_${role}`;
    swatch.className = 'cad-btn';
    swatch.style.cssText = `width:34px; min-width:34px; height:24px; padding:0; background:${pal[role]};`;
    swatch.title = `${ROLE_LABELS[role]} colour ${pal[role]}`;
    swatch.setAttribute('aria-label', swatch.title);
    swatch.addEventListener('click', (e) => { e.stopPropagation(); openColorMosaic(swatch, (hex) => withLoadingStageShownFirst('heightMask', () => setElementColour(kind, role, hex))); }); // paint only: the re-mask's card first (matrix blind 105 ms)
    swatch.setAttribute(BRICK_SETTING_ATTR, `colourByElement.${kind}.${role}`); // Easy's "N changed" (BRICK_SETTING_OF)
    row.append(label, swatch);
    if (own[role]) {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.id = `brickColourReset_${role}`;
      reset.className = 'tweak-reset';
      reset.textContent = '\u21ba';
      reset.title = COLOUR_RESET_TITLE;
      reset.setAttribute('aria-label', COLOUR_RESET_TITLE);
      reset.addEventListener('click', () => setElementColour(kind, role, null));
      row.appendChild(reset);
    }
    host.appendChild(row);
  }
  paintBrickRowIcons(document); // the rebuilt row's heading + icon (main/brick-tab-sections.js BRICK_ROW_ICONS)
}

function syncGroutPaintRow() {
  const target = _groutPaintTarget();
  const paint = groutPaintOf(P.brickSettings, target || 'wall');
  const base = target ? paint : { ...GROUT_PAINT_DEFAULT, ...(P.brickSettings.groutPaint || {}) };
  const swatch = document.getElementById('brickGroutColorSwatch');
  if (swatch) {
    swatch.style.background = base.color || 'repeating-linear-gradient(45deg, #ddd 0 4px, #fff 4px 8px)';
    swatch.setAttribute('aria-label', base.color ? `Grout colour ${base.color}` : 'Grout colour: none');
  }
  document.getElementById('brickGroutColorNone')?.classList.toggle('active', !base.color);
  const edge = document.getElementById('brickGroutEdge');
  if (edge && document.activeElement !== edge) edge.value = String(+(Number(base.paintInsetIn) || 0).toFixed(4));
  const label = document.getElementById('brickGroutPaintLabel');
  if (label) label.textContent = ROLE_LABELS.grout; // the row sits in each element's Colour section (Fred 2026-10-15)
  const scope = document.getElementById('brickGroutPaintScope');
  if (scope) scope.textContent = target ? `this ${ELEMENT_LABELS[target] || target}` : 'every element';
}

/** An element whose SET changed (the Set picker, the quick Set, a Fieldstone pick making it rock) KEEPS its joint (Fred 2026-12-31:
 *  "joint size either" -- the joint is not part of the brick type): its joint width as it was under the old set is written into its own
 *  override, so the new set's declared joint no longer takes over. (Depth and profile never came from the set.) Watched here, in the
 *  one commit entry point, so every path that changes a set is covered without each one remembering to. The baseline (_jointSets +
 *  _jointWidths) is reset on init and on a loaded board, so a load never writes. */
let _jointSets = null, _jointWidths = null;
const _currentJointSets = () => Object.fromEntries(JOINT_ELEMENTS.map((k) => [k, elementSetId(P.brickSettings, k)]));
const _currentJointWidths = () => Object.fromEntries(JOINT_ELEMENTS.map((k) => [k, elementGroutWidth(P.brickSettings, k)]));
function _jointBaseline() { _jointSets = _currentJointSets(); _jointWidths = _currentJointWidths(); }
function _resetJointsOnSetChange() {
  const now = _currentJointSets();
  if (_jointSets && _jointWidths) {
    for (const k of JOINT_ELEMENTS) {
      if (now[k] === _jointSets[k]) continue;
      const own = elementOverride(P.brickSettings, ELEMENT_LOOK_MAPS.groutWidth, k);
      if (own == null) P.brickSettings.groutByElement = { ...(P.brickSettings.groutByElement || {}), [k]: _jointWidths[k] };
    }
  }
  _jointBaseline();
  syncElementLook();
  syncEdgeTaperRow(); // an untouched taper follows the new set's own
}

/** The one entry point every brick-setting control calls after writing P.brickSettings. */
export function commitBrickSetting(commit = 'generate', phase = 'onRelease', strokeValues = null) {
  // brick regions (Fred 2026-12-25): the region cards put the editor's panels in the MAIN app -- there a released layout
  // change is one global step, as the retired quick rows' picks were (item 71, core/history.js recordBoardStep: inside the
  // editor, or inside a pick's own step, it records nothing more). ASUS matrix, undo group, on 4ef827db: a Wall card pattern
  // pick took no step, so the main Undo took back the step before it.
  // Every released commit is its own step, not only a re-lay (bricks UI review B1, 2026-12-26: Relief Carved then Surface
  // Weathered -- the 'surface' / 'settings' commits took no step, so one Undo took back both and Redo never brought
  // Weathered back). Covers every control routed here: Surface, Brick top, Wear, joints, accents, Edge taper, colours,
  // Raised level / mode, the Bricks card's Strength / Z offset / Soften. A drag tick ('onDrag') records nothing.
  // A 3D-only / next-stroke commit that changed nothing (the active chip tapped again, a typed value committed twice) is no
  // step (setWallAreaWidth's rule); a re-lay is always one (its drawing may change with the same settings).
  if (phase === 'onRelease' && _samePick !== null && _samePick === _settingsJson()) return; // the lit choice again: nothing to do
  const lays = (BRICK_COMMIT[commit] || BRICK_COMMIT.generate) === AUTO_COMMIT;
  if (phase === 'onRelease' && (lays || !boardMatchesNewestStep())) return recordBoardStep('Bricks: setting', () => _commitBrickSetting(commit, phase, strokeValues), { written: true });
  return _commitBrickSetting(commit, phase, strokeValues);
}
function _commitBrickSetting(commit, phase, strokeValues) {
  if (phase === 'onRelease') for (const cancel of [..._pendingSettles]) cancel(); // item 68: this release is the commit
  // a release runs the deferred stack summary itself (at once, or inside its stage after the card): the drag's trailing
  // timer must not fire between the tap and that card
  if (phase !== 'onDrag' && _stackStaleTimer) { clearTimeout(_stackStaleTimer); _stackStaleTimer = null; }
  _resetJointsOnSetChange();
  applyBrickPalette(P.brickSettings); // the Colour look's rules (paint only; '' in the Height look)
  syncAccentLiftRow(); // settings-overlap: the untouched row shows the rule's step, which follows the Height and the Corners pick
  // A6: the drawn strokes follow the global settings (STROKE_FOLLOWS_GLOBAL, the brick size) -- plus, from the one control
  // that applies to ALL elements (the quick Set), `strokeValues`; they regenerate with the re-lay's own commit -- or,
  // with no Wall / Frame on the board to re-lay, their own one
  const editor = phase === 'onRelease' && typeof window !== 'undefined' ? window.svgEditor : null;
  // brick regions (Fred 2026-12-25): the Strokes row edits ALL strokes -- the value just changed reaches every drawn stroke,
  // through this same path as the quick Set's (one stroke picked on the board: only it, restyleSelectedStroke; no follow)
  if (phase === 'onRelease') { const all = _allStrokesEdit(); if (all) strokeValues = { ...all, ...(strokeValues || {}) }; }
  const oneStroke = _isStroke(_selectedElement);
  const strokeKeys = [...(oneStroke ? [] : STROKE_FOLLOWS_GLOBAL), ...Object.keys(strokeValues || {})];
  // the size a stroke follows is the BRUSH element's (per-pattern defaults: override ?? the brush preset's default)
  const strokesMoved = editor ? strokesFollowGlobals(editor, { ...P.brickSettings, brickLengthIn: elementSize(P.brickSettings, 'brush'), ...(strokeValues || {}) }, strokeKeys) : 0;
  const relayCommits = strokesMoved > 0 && _kindsToLay(editor, resolveFrameGeom(editor)).length > 0;
  const entry = BRICK_COMMIT[commit] || BRICK_COMMIT.generate;
  // a release that runs behind its own stage (stagesRelease): the requires sync and the stack's summary are marked BEFORE it
  // starts, so its stage (which may run at once: no paint to wait for) finds them and runs them
  const ownStage = phase === 'onRelease' && !!entry.stagesRelease;
  if (ownStage) { _requiresPending = true; _stackStalePending = true; }
  entry[phase]();
  if (strokesMoved && !relayCommits && commit !== 'settings') commitEdit(editor); // ('settings' just committed the editor once)
  // Seat D 2026-10-08 (phone profile, CPU x4): this sync's corner facts run a full contour-band pass (~55 ms cold);
  // inline, it held the staged lay's card back -- the first Generate froze 81-101 ms with no card. With a lay staged
  // it now runs inside that lay's stage (after the lay, before the card clears); a press before then flushes it first
  // (flushControlRequires), so no tap lands on a control that should already be greyed.
  // batch-1228c (bricks-speed x wear-one-slider): a staged release still re-reads the Finish / kept / Wear depth rows at once
  // (DOM display only, the board already written) -- else the retired Wear depth row stayed up after the Wear moved the pair
  // onto the line
  if (ownStage) { syncSurfaceRows(); return; }
  // bricks-speed 2026-12-28 (phone CPU x4, PROFILED: a typed Height's 'input' tick ran the requires sync -- the frame's corner
  // facts, a contour-band pass -- and the stack's rebuild before the release's card, 51-72 ms blind): a drag / typing tick
  // only marks them; its release (a slider's 'change', a box's change or typing settle) runs them, behind its stage when
  // it has one. A press before then flushes the requires first (flushControlRequires), as with a staged lay.
  if (phase === 'onDrag') { _requiresPending = true; _stackStalePending = true; _scheduleStackStaleFlush(); return; }
  if (_relayQueued) _requiresPending = true; else syncControlRequires();
  syncSurfaceRows();
  // the layer stack's Brick card re-reads its summary (Relief, height) -- the same event the STL / height writes send; with a
  // lay staged, inside it (the stack's rebuild held its card back: _relayStaged)
  _stackStalePending = true;
  if (!_relayQueued) flushStackStale();
}
function syncSurfaceRows() {
  syncFinishRow(); // a Surface / Wear / Wear depth / Crumble write elsewhere: the Finish row reads the board again
  syncKeptRows(); // a retired row a saved board still uses: shown while it holds a value the row sets (the Overall % rule)
  syncWearDepthRow(); // (the same writes: the retired Wear depth row shows only while the pair is off the line)
}
let _stackStalePending = false;
/** Review B3 (2026-12-28): a drag tick's deferred stack summary also runs once the ticks stop (STACK_STALE_TRAILING_MS of
 *  quiet), so a drag that never releases still updates the card. A trailing timer, not a press flush: re-rendering the
 *  layer stack on pointerdown would replace the row under the press and lose its click. */
const STACK_STALE_TRAILING_MS = 250;
let _stackStaleTimer = null;
function _scheduleStackStaleFlush() {
  if (_stackStaleTimer) clearTimeout(_stackStaleTimer);
  _stackStaleTimer = setTimeout(() => { _stackStaleTimer = null; flushStackStale(); }, STACK_STALE_TRAILING_MS);
}
function flushStackStale() {
  if (_stackStaleTimer) { clearTimeout(_stackStaleTimer); _stackStaleTimer = null; }
  if (!_stackStalePending) return;
  _stackStalePending = false;
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('layerStackStale'));
}

/** A requires sync deferred into the staged lay (commitBrickSetting): run it now if still pending. Called by the
 *  staged lay and, capture-phase, by any press or key on the page -- a press comes before its click, so a control
 *  that should be greyed is disabled before it could take one. */
let _requiresPending = false, _requiresFlushBound = false;
export function flushControlRequires() {
  if (!_requiresPending) return;
  _requiresPending = false;
  syncControlRequires();
}

/** Item 74b: per cutting corner style, whether it changes the frame these settings lay (no facts = met: never greyed) */
/** The corner facts' bands when the frame lays none (preset None): the corner-variant chips are a way INTO a frame, so they are
 *  judged on a plain one -- MEASURED (matrix frame-ui, 2026-10-11): on None every style "cut nothing" over zero bands and greyed
 *  every corner chip, so no quoin / butt / lapped frame could be picked from None. */
const CORNER_FACT_BANDS_WHEN_NONE = 'single_soldier';
function cornerFacts(editor) {
  const bandless = !(FRAME_PRESETS[P.brickSettings.frameBandPreset] || []).length;
  const settings = bandless ? { ...P.brickSettings, frameBandPreset: CORNER_FACT_BANDS_WHEN_NONE, frameBandPatterns: [] } : P.brickSettings;
  const geom = resolveFrameGeom(editor);
  const effect = frameCornerEffectFor(editor, settings, geom && bandless ? { ...geom, bands: frameBandsOf(settings) } : geom);
  return effect ? Object.fromEntries(Object.keys(effect).map((style) => [cornerFact(style), effect[style]])) : {};
}
/** T86 item 16e: whether the frame these settings lay has a corner fan (no facts = met: never greyed) */
function fanFacts(editor) {
  const has = frameHasFanFor(editor, P.brickSettings, resolveFrameGeom(editor));
  return has === null ? {} : { [FAN_FACT]: has };
}

/** frameRecordChanged fires on EVERY frame-handle drag move (MEASURED 2026-10-08: the corner facts 35 - 57 ms each at
 *  4x CPU): its control requirements are synced once per animation frame, from the record as it is then -- the same
 *  end state as a sync per move. */
let _requiresQueued = false;
/** bricks audit 2: the Set row's Frame has bands for a pattern set (White rocks) to write on -- met off the Frame. The value
 *  the controls last showed (met until a sync says otherwise: every control starts live) */
const _frameBandsMet = () => _setKind() !== 'frame' || frameBandsOf(P.brickSettings).length > 0;
let _frameBandsApplied = true;
// corners-resync: the Corners / Ornaments rows read the editor's drawn frame. After a load the first sync runs before the
// frame geometry has settled (0 slots: the row hidden) and nothing lays again, so the rows re-read when the editor's layers
// change -- once per frame, however many events come in a burst
let _cornersResyncQueued = false;
function syncCornersRowsSoon() {
  if (_cornersResyncQueued) return;
  _cornersResyncQueued = true;
  const run = () => { _cornersResyncQueued = false; syncFrameQuoinRow(); syncFrameOrnamentsRow(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else setTimeout(run, 0);
}
function syncControlRequiresSoon() {
  if (_requiresQueued) return;
  _requiresQueued = true;
  const run = () => { _requiresQueued = false; syncControlRequires(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else setTimeout(run, 0);
}

/** Fred 2026-12-28: whether the picked stroke (if any) lays its Rustic -- its own frozen lay's rule (STROKE_LAY_RULES rustic);
 *  true with no stroke picked (the Strokes row / a new stroke: the lay every stroke is drawn with now). */
function _pickedStrokeLaysRustic(editor) {
  const snap = editor && _isStroke(_selectedElement) ? brushStrokeSettings(editor, _selectedElement.id) : null;
  return !snap || strokeLayRules(snap).rustic === 'uneven';
}

/** Audit (88's matrix): grey out every control whose declared requirement is unmet
 *  (main/brick-control-requires.js) -- disabled, with the reason as its tooltip. */
function syncControlRequires() {
  _requiresPending = false; // this sync covers a deferred one (a lay's own sync, after it: the staged flush is then a no-op)
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  // item 63: a frame contour to lay bands along (none only for an outline that can't carry one); unknown without an editor
  // bricks audit 2: the Set row's Frame has bands for a pattern set (White rocks) to write on -- met off the Frame
  const frameBands = _frameBandsApplied = _frameBandsMet();
  const ctx = { engineOptions: ENGINE_OPTIONS, facts: { bricksLaid: _bricksLaid(), [FRAME_BANDS_FACT]: frameBands,
    [STROKE_RUSTIC_FACT]: strokeLaysRustic(P.brickSettings.profile === 'continuous' ? 'continuous' : 'bricks'), // audit bug 3
    [PICKED_STROKE_RUSTIC_FACT]: _pickedStrokeLaysRustic(editor), // a picked stroke drawn before lay 3 keeps its lay
    ...(editor ? { frameContour: !!frameBandContour(editor), ...cornerFacts(editor), ...fanFacts(editor) } : {}) } };
  // a control under several rules is greyed while ANY is unmet (the first unmet rule's reason shows)
  const unmet = new Map(), ruled = new Set(), whys = new Set();
  const notes = new Map(); // a rule's `note` host -> the reason it shows (the first unmet rule's), '' while every rule is met
  for (const rule of BRICK_CONTROL_REQUIRES) {
    if (rule.hides) continue; // hidden-while-unmet rules are applied by the control's own row sync
    whys.add(rule.why);
    const met = requirementMet(rule.requires, document.getElementById(rule.requires.control), ctx);
    if (rule.note && !notes.get(rule.note)) notes.set(rule.note, met ? '' : rule.why);
    const own = [...rule.controls.map((id) => document.getElementById(id)),
      ...(rule.within || []).flatMap((id) => [...(document.getElementById(id)?.querySelectorAll('button, input, select') || [])])]; // + the size dropdown (2026-10-14)
    // A2 (3D-panel audit): a number field's -/+ stepper (ui-bindings.js attachNumberSteppers, buttons with no ids) is
    // part of that control -- greyed with it, or + still changed a greyed Grout depth (0.05 -> 0.055, no effect)
    const els = own.flatMap((el) => [el, ...(el && el.closest ? el.closest('.cad-stepper')?.querySelectorAll('button') || [] : [])]);
    for (const el of els) {
      if (!el) continue;
      ruled.add(el);
      if (!met && !unmet.has(el)) unmet.set(el, rule.why);
    }
  }
  // the control's OWN tooltip (e.g. an icon's name) is kept aside while the reason shows, then put back. Brick polish
  // item 12: a control that wrote a NEW own tooltip meanwhile (a picker chip naming its new pick: "Wall pattern: None")
  // keeps that one -- the one kept aside was stale (the chip said "Wall pattern: Stretcher" on a None board)
  for (const el of ruled) {
    el.disabled = unmet.has(el);
    const fresh = !!el.title && !whys.has(el.title); // the title on it now is the control's own, not a reason
    if (unmet.has(el)) {
      if (!el.hasAttribute('data-own-title') || fresh) el.setAttribute('data-own-title', fresh ? el.title : '');
      el.title = unmet.get(el);
    } else if (el.hasAttribute('data-own-title')) {
      const own = el.getAttribute('data-own-title');
      if (!fresh) { if (own) el.title = own; else el.removeAttribute('title'); }
      el.removeAttribute('data-own-title');
    }
  }
  // the bricks audit (2026-12-28): a rule's own note says why ON the row (brick polish item 7), not just in a tooltip
  for (const [id, why] of notes) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.textContent = why;
    el.style.display = why ? '' : 'none';
  }
  // N5: the sidebar says WHY its controls are greyed, not just in a tooltip
  const note = document.getElementById('brickSidebarNoBricks');
  if (note) note.style.display = ctx.facts.bricksLaid ? 'none' : '';
}

/** Settings keys a Wall/Frame layout never reads -- a Brush stroke's own settings freeze at draw
 *  time, so changing them never makes the Wall/Frame layout pending. */
const BRUSH_ONLY_SETTING_KEYS = ['brushBandPreset', BRUSH_STRIPES.key, 'profile', 'orientation', 'stripeStyles', 'raisedLevelIn', 'raisedMode', BRUSH_RAISED.levelKey, BRUSH_RAISED.modeKey];
/** F35 item 18: keys only the 3D height pass reads (main/stamp-mask-manager.js), never a 2D layout --
 *  changing them never makes the Wall/Frame layout pending either. Committed with 'surface'. */
// (Level, elementLevelIn, left this list for audit v2 N6: an editor Level change re-lays like a layout setting)
const SURFACE_ONLY_SETTING_KEYS = ['brickTopMode', 'placement', 'surfaceStyle', // 'placement': Fred 2026-11-23, Before / After thicken (core/stamp/placement.js)
   'surfaceWear', 'accent', 'groutDepthByElement', 'groutProfileByElement', 'edgeByElement', 'heights',
   'strength', 'zOffset', 'softness', // Fred 2026-11-27, the layer stack's card rows (core/stamp/strength.js, pass-fields.js)
   'heightModel', 'topRoundIn', 'wearIn']; // owner 2026-12-27: the bricks' height model, its top rounding + wear (library.js HEIGHT_MODELS)
/** The same, inside the grout group: only the joint recess reads them (turn 181); grout WIDTH stays layout. */
const SURFACE_ONLY_GROUT_KEYS = ['profile', 'depthIn'];
/** F35 item 55: the grout PAINT -- 2D + the drape only, never a layout (repaintGrout, no re-lay). */
const PAINT_ONLY_SETTING_KEYS = ['groutPaint', 'groutPaintByElement', 'lookMode', 'colourByElement']; // + the colours: paint only
const LAYOUT_IGNORED_SETTING_KEYS = [...BRUSH_ONLY_SETTING_KEYS, ...SURFACE_ONLY_SETTING_KEYS, ...PAINT_ONLY_SETTING_KEYS];
// The replacer's `this` is the holder: top-level keys, plus the grout group's own surface-only keys.
const _settingsKey = () => JSON.stringify(P.brickSettings, function (k, v) {
  if (this === P.brickSettings && LAYOUT_IGNORED_SETTING_KEYS.includes(k)) return undefined;
  if (this === P.brickSettings.grout && SURFACE_ONLY_GROUT_KEYS.includes(k)) return undefined;
  return v;
});
/** F35 item 20: the Wall flows around the brush strokes, so its layout ALSO depends on them -- the brush
 *  footprints (every brush brick's points) join the laid key. Item 27: adding, editing or deleting a stroke
 *  re-lays the Wall at once (_relayIfBrushChanged, below). Always the footprints now (it used to be '' with no
 *  Wall on the canvas -- which only mattered for the retired pending dot, and made a first lay's key omit them). */
// T86 item 10: the grout cuts' part of a laid key (the Raised brush's grout-mode strokes); absent with no cut, so a board
// without one keeps the key it always had
const CUT_KEY = '#cut:';
function _brushKey() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const strokes = brushExclusions(editor).map((e) => e.polygon.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' ')).sort().join('|');
  const cuts = groutCutPolylines(editor).map((c) => c.polyline.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' ')).sort().join('|');
  return cuts ? `${strokes}${CUT_KEY}${cuts}` : strokes;
}
const _cutPartOf = (brushKey) => { const at = brushKey.indexOf(CUT_KEY); return at < 0 ? '' : brushKey.slice(at); };
/** Turn 207 (Fred / 88's finding: after a template change the old Frame bricks stayed, and would still carve):
 *  the Frame bands follow the frame, and the Wall fills its interior -- so the FRAME RECORD (template, its
 *  params and seeds) and the board size are part of what was laid. A change makes the layout pending in the
 *  editor and re-lays it in the sidebar ('frameRecordChanged', below). */
const _frameKey = () => JSON.stringify({ frame: P.frame || null, w: P.widthIn, h: P.heightIn });
const _layoutKey = () => {
  const brush = _brushKey();
  const base = `${_settingsKey()}#frame:${_frameKey()}`;
  return brush ? `${base}#brush:${brush}` : base;
};
// Audit B1-B3 + item 22 step 3: the settings an element's bricks were laid with live ON that element's record
// (BRICK_LAID_ATTR, stamped by runBricks before its undo commit, saved in the drawing), so undo/redo, Cancel and
// reload all carry them. Since item 27 nothing is ever PENDING (every change re-lays at once); the key stays the
// record of what is on the canvas, and the frame / brush re-lays below read its parts.

/** The key `kind`'s bricks were laid with: its record's (a board saved before item 22 got its records on load,
 *  editor-brick-tool.js migrateBrickRecords). */
function _laidKeyOf(editor, kind) {
  return brickRecordNode(editor, kind)?.getAttribute(BRICK_LAID_ATTR) ?? null;
}

/** The element kinds on the board: those with a record (item 22: an element exists by its record, even laid
 *  to zero bricks -- audit B1), plus any bricks on the canvas. */
function _presentKinds(editor) {
  const node = editor?._sketchLayer?.node;
  return BRICK_KINDS.filter((kind) => !!brickRecordNode(editor, kind)
    || !!node?.querySelector?.(`[data-brick-gen="1"][data-brick="${kind}"]`));
}

/** Audit v2 N5: does the board have bricks? The live canvas, or the saved drawing while the editor has not loaded it
 *  yet (after a reload, before it is opened). Advisor (seat E, brush grout): ANY brick element counts -- a Wall / Frame
 *  record or piece, a Brush / Raised stroke (its spine or pieces) -- so the sidebar's quick rows (the grout colour of a
 *  stroke-only board) are not greyed while the board holds strokes. */
export function boardHasBricks(editor, savedSvg) {
  const node = editor && editor._sketchLayer && editor._sketchLayer.node;
  if (_presentKinds(editor).length) return true;
  if (node && node.querySelector && node.querySelector('[data-brick-gen="1"], [data-brick="brush-spine"]')) return true;
  return typeof savedSvg === 'string' && /data-brick="(wall|frame|brush|brush-spine)"/.test(savedSvg);
}
function _bricksLaid() {
  return boardHasBricks(typeof window !== 'undefined' ? window.svgEditor : null, P.editorSvg);
}

/** F35 item 27: the frame part of a laid key (`#frame:` -- the frame record + board size those bricks were laid
 *  on), or null when the key has none (no bricks laid, or laid before turn 207). */
function _framePartOf(laid) {
  const at = laid ? laid.indexOf('#frame:') : -1;
  if (at < 0) return null;
  const rest = laid.slice(at + '#frame:'.length);
  const end = rest.indexOf('#brush:');
  return end < 0 ? rest : rest.slice(0, end);
}

/** F35 item 27: a frame change (template, a handle drag, thickness...) re-lays the Wall/Frame bricks at once,
 *  in the editor as in the sidebar -- after FRAME_RELAY_SETTLE_MS, and never while a frame handle is still
 *  being dragged (Cowork's handoff: one re-lay when the drag settles, not one per drag tick). Only a REAL frame
 *  write triggers it ('frameRecordChanged'; a tab switch never does, so an old board is never re-laid by
 *  surprise), and only when the bricks were laid on a different frame than the current one. */
/** F35 item 27: the brush part of the WALL's laid key -- the strokes it flows around (null = no key). */
function _laidBrushKey() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const laid = _laidKeyOf(editor, 'wall') ?? _laidKeyOf(editor, 'frame'); // T86 item 10: a frame-only board's cuts
  if (laid == null) return null;
  const at = laid.indexOf('#brush:');
  return at < 0 ? '' : laid.slice(at + '#brush:'.length);
}

/** F35 items 20 + 27: a brush stroke added / edited / deleted (an editor commit) changes what the Wall flows
 *  around -- re-lay the Wall at once when the strokes on the canvas differ from those it was laid around. The
 *  re-lay's own commit then finds them equal, so it stops there. */
function _relayIfBrushChanged() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const present = _presentKinds(editor);
  if (!present.includes('wall') && !present.includes('frame')) return;
  const laid = _laidBrushKey(), now = _brushKey();
  if (laid === null || laid === now) return;
  // the Wall flows around every stroke; the Frame only follows the grout cuts (T86 item 10)
  if (!present.includes('wall') && _cutPartOf(laid) === _cutPartOf(now)) return;
  // item 68 (measured: one Brick size change on a board with a stroke = TWO undo steps -- the strokes follow the size,
  // their new footprints re-lay the wall from inside the first lay's commit): one gesture = one undo step. This runs on
  // the editorCommit a commit dispatches BEFORE its push, so the re-lay is queued a microtask later, once the gesture's
  // step is on top, and corrects that step in place (commitEdit `amend`), as a frame re-lay does (_frameRelayAmend).
  queueMicrotask(() => _relayStaged({ amend: editor._lastPushedState || null }));
}

const FRAME_RELAY_SETTLE_MS = 350;
let _frameRelayTimer = null;
// audit B9: a frame UNDO (detail.restored) -> its re-lay corrects the editor step that was on top then, in place
// (commitEdit's `amend`), instead of pushing a new one a Brick-tab Ctrl+Z would then undo
let _frameRelayAmend = null;
function _scheduleFrameRelay(restored = false) {
  clearTimeout(_frameRelayTimer);
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const stack = editor && Array.isArray(editor._undoStack) ? editor._undoStack : null;
  _frameRelayAmend = restored && stack ? stack[stack.length - 1] : null;
  _frameRelayTimer = setTimeout(_relayIfFrameChanged, FRAME_RELAY_SETTLE_MS);
}
// the board-size change's 'brick-relay' stage (main/app-init.js STOCK_CHANGE_STAGES): joined when the editor reports the
// new board, closed by the lay it causes -- or at once when nothing needs re-laying
let _boardRelayHoldClose = null;
function _takeBoardRelayHold() { const close = _boardRelayHoldClose || (() => {}); _boardRelayHoldClose = null; return close; }
function _relayIfFrameChanged() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor && editor._frameHandleDrag) { _frameRelayTimer = setTimeout(_relayIfFrameChanged, FRAME_RELAY_SETTLE_MS); return; } // still dragging: wait for the release
  if (!_relayIfFrameChangedNow(editor)) _takeBoardRelayHold()(); // no lay: the stage is over
}
function _relayIfFrameChangedNow(editor) {
  if (!editor || !_presentKinds(editor).length) return false;
  // item 22 step 3: per element -- re-lay when ANY element on the board was laid on another frame
  const frameKey = _frameKey();
  if (_presentKinds(editor).every((kind) => _framePartOf(_laidKeyOf(editor, kind)) === frameKey)) return false;
  const amend = _frameRelayAmend;
  _frameRelayAmend = null;
  _relayStaged({ amend });
  return true;
}

/** Lay the given element kinds with the current settings, stamping their key on the Bricks layer. */
/** Blind-spot audit B1: what a lay can produce that the user must be TOLD, declared once -- the toast after the
 *  lay and the sidebar note (#brickLayWarnings) read the same entry. `when(counts, kinds)`. */
/** F35 item 35: the engine's band-fit note (generateBricks `bandsReduced`, T86 item 28) in plain words: how many
 *  of the requested bands were laid, and which ones were narrowed (a row / a course fewer). */
export function bandsReducedText(note) {
  if (!note) return '';
  const narrowed = [...new Set((note.steps || []).filter((s) => s.step !== 'drop').map((s) => s.band + 1))]
    .filter((b) => b <= note.kept);
  const parts = [`Bands reduced to fit the board: ${note.kept} of ${note.requested} laid`];
  if (narrowed.length) parts.push(`band ${narrowed.join(', ')} narrowed`);
  // T86 item 30: a band narrowed to fit a feature is one row shallower than its bricks -- they are cut to the row depth
  if ((note.steps || []).some((s) => s.step === 'narrow')) parts.push('bricks cut to the row depth');
  return parts.join('; ') + '.';
}
export function blocksSkippedText(skipped) {
  const list = skipped || [];
  const why = [...new Set(list.map((s) => blockReasonText(s.why)))].join('; ');
  return `${list.length} block${list.length === 1 ? '' : 's'} placed nothing (${why}).`;
}
/** Item 1: the note while the Wall's Pattern is None (the wall's off switch). */
export const WALL_OFF_NOTE = 'Wall is off (Pattern: None) \u2014 pick a pattern to lay it.';
/** `where` = which note line shows it: none = the lay warnings (sidebar + editor Brick tab), 'frame' = the Frame
 *  section's own note line, 'wall' = the Wall's Pattern row (+ the sidebar note). `text` may read the counts. `live`: read
 *  from the SETTINGS at every sync (a loaded board, a pick), not only after a lay -- never a toast. */
export const BRICK_LAY_WARNINGS = Object.freeze([
  // brick polish item 1 (claude 72 audit): Pattern None is the wall's OFF switch (core/bricks/library.js BRICK_PATTERNS
  // 'none') -- every wall control then did nothing and nothing said why. Detection only: no control is disabled
  { id: 'wallOff', where: 'wall', live: true, text: WALL_OFF_NOTE, when: (_c, _kinds, s) => !!s && s.pattern === 'none' },
  // F35 item 35: no longer when the frame stack was reduced and now FITS (the note below says it instead) -- unless a
  // band was NARROWED (T86 item 30): that fit is to a feature, not the board, and can leave no wall (T9 7x9 1.5 in: the
  // band fills the web) -- the Brick tab said nothing about the empty wall (brick-matrix lay row, the stack gate)
  { id: 'wallEmpty', text: 'The frame bands cover the whole board -- no room for the wall: fewer bands or smaller bricks.',
    when: (c, kinds, s) => kinds.includes('wall') && s.pattern !== 'none' && c.frameCount > 0 && c.wallCount === 0
      && !(c.bandsReduced && c.bandsReduced.fits && !(c.bandsReduced.steps || []).some((st) => st.step === 'narrow')) },
  { id: 'bandsReduced', where: 'frame', text: (c) => bandsReducedText(c.bandsReduced),
    when: (c) => !!c.bandsReduced },
  // 2026-10-11: the Frame preset's arch (Arch + keystone) found no place in this frame -- detection only, nothing changes
  // Fred 2026-10-18: a mid-course block a saved board declares that places nothing (core/bricks/frame-blocks.js blocksSkipped) -- said,
  // never removed (a loaded board's settings are not rewritten)
  { id: 'blocksSkipped', where: 'frame', text: (c) => blocksSkippedText(c.blocksSkipped), when: (c) => !!(c.blocksSkipped && c.blocksSkipped.length) },
  // Fred 2026-12-28 (the Remove tool): removal records the layout no longer matches -- said, never dropped or moved (the Remove
  // tool's row offers Clear removals)
  { id: 'removalsStale', live: true, text: () => `${removalsStaleText(staleRemovalCount())} (Remove tool: Clear removals).`, when: () => staleRemovalCount() > 0 },
  { id: 'archTooNarrow', where: 'frame', text: 'The arch does not fit inside this frame at this brick size: try a smaller brick size or a larger board.',
    when: (c) => c.archFit === 'archTooNarrow' },
  // Fred 2026-12-28 (Arch head): an arch over the head only stands on straight jambs -- a frame with none says so, detection only
  { id: 'archNoJambs', where: 'frame', text: 'Arch head needs straight vertical sides (jambs) for its springers to stand on: this frame has none. Try Arch.',
    when: (c) => c.archFit === 'archNoJambs' },
]);
// F35 item 35: the last lay's band-fit note (the Frame section greys out the bands it dropped)
let _bandsReduced = null;
export const lastBandsReduced = () => _bandsReduced;
let _layWarnings = [];
let _layCounts = null;
export const currentLayWarnings = () => [..._layWarnings, ...BRICK_LAY_WARNINGS.filter((w) => w.live && w.when(_layCounts || {}, null, P.brickSettings))];
const _warningText = (w) => (typeof w.text === 'function' ? w.text(_layCounts || {}) : w.text);
function _syncLayWarnings() {
  if (typeof document === 'undefined') return;
  // every place that shows them is marked data-brick-lay-warnings (the general ones: the sidebar's note + the editor
  // Brick tab's) and/or data-brick-lay-notes="<where> ..." (a section's notes: F35 item 35, the Frame section's). A1
  // (3D-panel audit): the sidebar lists 'frame' too -- a quick Frame bands pick that only partly fits said nothing there
  const shows = (el, w) => (w.where ? (el.getAttribute('data-brick-lay-notes') || '').split(/\s+/).includes(w.where) : el.hasAttribute('data-brick-lay-warnings'));
  // the `live` entries: read from the settings now (item 1), after the lay's own
  const now = [..._layWarnings, ...BRICK_LAY_WARNINGS.filter((w) => w.live && w.when(_layCounts || {}, null, P.brickSettings))];
  for (const el of document.querySelectorAll('[data-brick-lay-warnings], [data-brick-lay-notes]')) {
    const list = now.filter((w) => shows(el, w));
    el.textContent = list.map(_warningText).join(' ');
    el.style.display = list.length ? '' : 'none';
  }
}

function _layBricks(editor, frameGeom, kinds, { amend = null, generateBefore = null } = {}) {
  // Turn 195: an engine throw keeps the previous bricks (runBricks computes before it clears) and says
  // so -- never an empty canvas with no message. The layout stays pending (nothing new was laid).
  let failed = null, counts = null;
  // the 'bricks' stage is entered by the caller BEFORE this (_relayStaged): a synchronous lay cannot paint it
  try { counts = runBricks(editor, P.brickSettings, frameGeom, { laidKey: _layoutKey(), kinds, amend }); }
  catch (e) { failed = e; }
  if (failed) {
    console.error('Brick Generate failed:', failed);
    showToast(`Generate failed -- the previous bricks are kept (${(failed && failed.message) || failed})`, 'error');
    return false;
  }
  // audit B1: a lay that leaves something the user must know about says so: a toast when it starts, the sidebar
  // note for as long as it lasts
  const before = new Set(_layWarnings.map((w) => w.id));
  _layCounts = counts;
  _layWarnings = counts ? BRICK_LAY_WARNINGS.filter((w) => !w.live && w.when(counts, kinds, P.brickSettings)) : [];
  for (const w of _layWarnings) if (!before.has(w.id)) showToast(_warningText(w), 'warn');
  _syncLayWarnings();
  // item 5: a Generate that laid bricks identical to the ones it replaced says so
  if (generateBefore != null && counts && (counts.wallCount || 0) + (counts.frameCount || 0) > 0
    && brickLaySignature(editor) === generateBefore) showToast(GENERATE_SAME_NOTE, 'info');
  // F35 item 35: a frame lay's band-fit note decides which band rows are greyed (only a frame lay changes it)
  if (counts && (kinds || BRICK_KINDS).includes('frame')) {
    renderFrameOptions(document.getElementById('brickFrameOptionsList')); // brick frame redo: each option's fit on this board
    syncFrameQuoinRow(); // the quoin system: the Corners row shows while the laid frame has a corner that takes a stone
    syncAccentLiftRow(); // corners-form-audit: the Accent lift row follows the laid frame's accent pieces
    syncFrameOrnamentsRow(); // ornament-families: the Ornaments lines follow the laid frame's stone families
    const next = counts.bandsReduced || null;
    if (JSON.stringify(next) !== JSON.stringify(_bandsReduced)) {
      _bandsReduced = next;
      renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
      syncFrameBandPatternButtons();
    }
  }
  if (_selectedElement) showElementSelection(editor, _selectedElement.id); // item 22: the re-laid bricks keep the outline
  renderRemoveRow(); // the Remove tool's count, stale note and marks follow the lay
  syncControlRequires(); // audit v2 N5: the board now has bricks -- the sidebar controls apply
  // Audit C8: the layer's visibility is the user's choice, so it is not flipped back on -- but a
  // re-lay nobody can see must not pass silently.
  // item 22 slice 3: each laid element on its own layer -- any of those layers hidden says so
  const hidden = [...new Set((kinds || BRICK_KINDS).map((k) => layerOfElement(editor, k)).filter(Boolean))].filter((l) => l.visible === false);
  if (hidden.length) showToast(`Bricks re-laid on the hidden layer ${hidden.map((l) => `"${l.name}"`).join(', ')} -- show it in Features to see them`, 'warn');
}

/** Audit C1: what Generate lays -- every element kind already on the canvas, plus the active tool's
 *  own kind (BRICK_TOOLS `lays`). Frame needs a usable frame. A Wall alone never brings Frame bands. */
/** F35 item 63: an element a control asks to LAY even though it is not on the canvas yet (the sidebar's Frame bands
 *  pick, BRICK_QUICK_SETTINGS `lays`). Kept until the next lay runs -- a deferred lay (_relayOnRelease) still sees
 *  it -- and dropped by that lay. */
const _requestedKinds = new Set();
/** Brick regions (Fred 2026-12-25): what '+ Brick' starts a board with (main/layer-stack.js FEATURE_TYPES.brick.add makes the
 *  three regions' layers): the Wall laid at once with this pattern, the Frame there but off (no bands). A new board only --
 *  a loaded board keeps its own settings. */
export const NEW_BRICK_BOARD = Object.freeze({ pattern: 'stretcher', frameBandPreset: 'none' });
// bricks-speed 2026-12-28 (phone CPU x4: '+ Brick' froze 213-280 ms before its card -- the three region layers' creation
// rebuilt the layer stack three times in the tap): `prepare` (FEATURE_TYPES.brick.add's layer creation) runs inside the
// stage, after the card paints, before the step is recorded -- the same order of writes as before
export function layNewBrickBoard(prepare) {
  return withLoadingStageShownFirst('bricks', () => { if (prepare) prepare(); return recordBoardStep('Add bricks', () => {
    P.brickSettings.frameBandPreset = NEW_BRICK_BOARD.frameBandPreset;
    for (const [key, fresh] of Object.entries(FRAME_PRESET_DROPS)) P.brickSettings[key] = fresh();
    P.brickSettings.pattern = NEW_BRICK_BOARD.pattern;
    _typeFollowsPick('wall'); // (the user's own '+ Brick': a type the stretcher cannot lay moves to its first)
    syncFramePresetButtons();
    renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
    syncFrameBandPatternButtons();
    syncWallPatternButtons();
    syncAccentControls();
    requestLay('wall');
    commitBrickSetting('auto');
  }); });
}
export function requestLay(kind) { if (BRICK_KINDS.includes(kind)) _requestedKinds.add(kind); }
/** Bricks UI review B4: '+ Brick' on a board that lost a region (its layer deleted in the editor; main/layer-stack.js
 *  FEATURE_TYPES.brick.add makes the missing layers again): a returned Wall / Brick frame is laid with the board's CURRENT
 *  settings (never NEW_BRICK_BOARD's -- the board keeps its own; a Frame with no usable outline lays nothing, as always).
 *  The Strokes come back empty. One undo step. */
export function relayBrickRegions(kinds) {
  return withLoadingStageShownFirst('bricks', () => recordBoardStep('Add bricks', () => {
    for (const k of kinds) requestLay(k);
    commitBrickSetting('auto');
  }));
}

function _kindsToLay(editor, frameGeom) {
  const present = [..._presentKinds(editor), ..._requestedKinds];
  const active = BRICK_TOOLS.find((t) => t.id === _activeTool);
  // a Frame element ON the canvas is always re-laid: with no frame contour left (template Rectangle, Offset on)
  // that lays nothing, i.e. clears it -- stale bands must not stay and carve (turn 207)
  return BRICK_KINDS.filter((kind) => (present.includes(kind) || (active && active.lays === kind)) && (kind !== 'frame' || !!frameGeom || present.includes('frame')));
}

/** Generate: re-lay the Wall/Frame bricks with the CURRENT settings -- whatever Wall/Frame bricks
 *  are already on the canvas, or the active Wall/Frame tool's own output (Frame needs a usable
 *  frame). Wall and Frame are laid together by one runBricks call (editor-brick-tool.js), so there
 *  is no per-element subset to pick. Brush strokes are untouched (frozen at draw time). */
/** Audit v2 N9: Generate with the Frame tool on a board with no usable frame outline laid nothing and said so only in
 *  the console. Since item 66 a board with NO template lays the bands along its rectangle; this is left for a template
 *  whose outline cannot carry a contour. */
export { FRAME_NEEDS_A_FRAME }; // declared once in brick-control-requires.js (the toast and the greyed row's reason)

/** F35 item 39 (Fred, on a restored board: "the opened geometry isn't refreshable by a simple Generate; it needs a
 *  setting changed"): the Generate BUTTON = re-lay now with a NEW brick seed, like the terrain's Generate New Seed --
 *  unconditionally, every brick element on the board, one undo step (setSeed's re-lay). Measured before: a restored
 *  board whose settings already matched its pieces re-laid byte-identical bricks (205#yd55hp -> 205#yd55hp), so the
 *  press showed nothing. The re-lays the app runs by itself (a setting change, a frame or brush change) keep calling
 *  generateBricks() and keep the seed. BRICK_SEED_RANGE / newBrickSeed: the one seed rule (Random seed reads it too). */
export const BRICK_SEED_RANGE = 1000000;
export const newBrickSeed = () => Math.floor(Math.random() * BRICK_SEED_RANGE);
export function generateNow() {
  // item 41: Generate is a declared sequence (lay -> carve -> build). Its lay shows first like every re-lay
  // (_relayStaged); the steps after it read "step 2 of 3", "step 3 of 3".
  beginLoadingSequence('generate');
  // brick polish item 5: what the board shows now, to tell after the lay whether the new seed changed anything
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  _generateBefore = editor ? brickLaySignature(editor) : null;
  setSeed(newBrickSeed());
}
/** Brick polish item 5 (claude 72 audit: Generate on a bond wall re-laid the same bricks, nothing changed on screen):
 *  detection only -- after a Generate whose lay draws exactly what was there, a note says so (Generate stays). */
export const GENERATE_SAME_NOTE = 'This pattern lays the same every time \u2014 nothing to re-roll.';
let _generateBefore = null;
/** What the laid bricks look like on the canvas: every drawn piece's tag, geometry and paint, in document order. */
export function brickLaySignature(editor) {
  const nodes = editor?._sketchLayer?.node?.querySelectorAll?.('[data-brick-gen="1"]') || [];
  const attrs = ['data-brick', 'points', 'd', 'x', 'y', 'width', 'height', 'transform', 'fill', 'stroke'];
  return [...nodes].map((n) => [n.tagName, ...attrs.map((a) => n.getAttribute(a) ?? '')].join('|')).join('\n');
}

export function generateBricks({ amend = null } = {}) {
  _cancelLivePreview();
  _dragSlow = false;
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return false;
  const frameGeom = resolveFrameGeom(editor);
  const kinds = _kindsToLay(editor, frameGeom);
  _requestedKinds.clear(); // item 63: a request is for the next lay only
  const generateBefore = _generateBefore; _generateBefore = null; // item 5: a Generate's own lay only
  if (!frameGeom && BRICK_TOOLS.find((t) => t.id === _activeTool)?.lays === 'frame') showToast(FRAME_NEEDS_A_FRAME, 'warn');
  if (!kinds.length) return false;
  return _layBricks(editor, frameGeom, kinds, { amend, generateBefore }) !== false;
}

/** Turn 197 (88's matrix): a NUMBER BOX applies while typing, like a slider's release -- for a commit
 *  that applies at once ('surface' re-mask, 'auto' re-lay), the apply (and its session save) runs once
 *  typing pauses for NUMBER_BOX_SETTLE_MS (a re-mask per keystroke would be the expensive height pass).
 *  'generate' boxes already mark pending on every keystroke. */
const NUMBER_BOX_SETTLE_MS = 400;
const APPLIES_AT_ONCE = new Set(['surface', 'auto', 'generate']); // item 27: 'generate' applies at once too
// item 68 (the editor audit, measured: a Grout width change by its stepper -- 'input' + 'change' -- pushed TWO undo
// entries, Undo kept the new value): a release commits the latest values, so a typing settle still pending is dropped
// then (commitBrickSetting 'onRelease'). One edit = one re-lay = one undo step.
const _pendingSettles = new Set();
function settleAfterTyping(commit) {
  if (!APPLIES_AT_ONCE.has(commit)) return () => {};
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; _pendingSettles.delete(cancel); };
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => { _pendingSettles.delete(cancel); timer = null; commitBrickSetting(commit, 'onRelease'); }, NUMBER_BOX_SETTLE_MS);
    _pendingSettles.add(cancel);
  };
}

/** `also` (optional): v -> { field: value } the same move writes too (the merged Wear: its Wear depth, WEAR_DEPTH_PER_WEAR). */
export function bindSlider(sliderId, numberId, key, parse = parseFloat, commit = 'generate', also = null) {
  const slider = document.getElementById(sliderId);
  const number = document.getElementById(numberId);
  const apply = (raw) => {
    const v = parse(raw);
    if (!Number.isFinite(v)) return;
    if (slider) slider.value = String(v);
    if (number) number.value = String(v);
    P.brickSettings[key] = v;
    if (also) Object.assign(P.brickSettings, also(v));
    return true;
  };
  const drag = (raw) => { if (apply(raw)) commitBrickSetting(commit, 'onDrag'); };
  const release = (raw) => { if (apply(raw)) commitBrickSetting(commit, 'onRelease'); };
  const settle = settleAfterTyping(commit);
  slider?.addEventListener('input', (e) => drag(e.target.value));
  slider?.addEventListener('change', (e) => release(e.target.value));
  number?.addEventListener('input', (e) => { drag(e.target.value); settle(); });
  number?.addEventListener('change', (e) => release(e.target.value));
}

/** HEIGHT_FOLLOWS_SIZE (Fred 2026-12-27, "as we reduce the size of bricks it should also reduce their height"): a user's
 *  Brick size change (the size box only -- never a load, an undo or a reset) scales the board's Height (brickSettings
 *  .reliefIn) by the same ratio, from the values the edit started at (`from`: { sizeIn, reliefIn }); the Height controls
 *  show it. The Height is board-wide, so ANY element's size change moves it (it sits under every element's size). Set
 *  directly afterwards, it stays as set. No clamp added: the height engine already caps a brick at its set's reliefMaxIn.
 *  Bricks audit bug 4 (owner 2026-12-28; the rule, from the layer block's own words "this layer only": a layer's setting
 *  changes only its own layer): the Height is the FEATURE's, so a layer's size moves it only while no OTHER layer has bricks
 *  laid -- then it reaches that layer's bricks alone. Measured before: the Strokes' size 0.75 moved 88.4 % of the board's
 *  cells, the Wall's included. A user edit only: a load never runs this, so a saved board lays exactly as before. */
function heightFollowsSize(from, sizeIn) {
  if (!(from.sizeIn > 0) || !(from.reliefIn > 0) || !(sizeIn > 0)) return;
  if (laidBrickKinds().some((k) => k !== from.kind)) return; // another layer's bricks would move with the board-wide Height
  const reliefIn = Math.round((from.reliefIn * sizeIn / from.sizeIn) * 1e6) / 1e6; // (float noise off the number box)
  P.brickSettings.reliefIn = reliefIn;
  setPair('brickReliefHeightSlider', 'brickReliefHeight', reliefIn);
}

/** Brick size's own binder: the active element's size (a per-element look), clamped to the declared range, from the
 *  number box -- typing / a stepper tick re-lays live ('input'), its 'change' commits. */
function bindBrickSizeControls(commit = 'generate') {
  const number = document.getElementById('brickSize');
  _applySizeField(number);
  let follow = null; // HEIGHT_FOLLOWS_SIZE: the element, size and Height this edit started from (every typing tick scales from it)
  const apply = (v) => {
    if (!Number.isFinite(v)) return false;
    const clamped = Math.min(BRICK_SIZE_MAX_IN, Math.max(BRICK_SIZE_MIN_IN, v));
    if (number) number.value = String(clamped);
    // a new edit (or one left open by typing that never committed, then the Height or the element changed): start here
    const kind = _jointKind();
    if (!follow || follow.kind !== kind || follow.wrote !== P.brickSettings.reliefIn) {
      follow = { kind, sizeIn: elementSize(P.brickSettings, kind), reliefIn: P.brickSettings.reliefIn };
    }
    _setElementLook('size', clamped);
    heightFollowsSize(follow, clamped);
    follow.wrote = P.brickSettings.reliefIn;
    syncSizeFields(); // the default mark follows a typed size
    return true;
  };
  const drag = (v) => { if (apply(v)) commitBrickSetting(commit, 'onDrag'); };
  // the size and the Height it moved are committed together: one re-lay, one undo step
  const release = (v) => { const ok = apply(v); follow = null; if (ok) commitBrickSetting(commit, 'onRelease'); };
  number?.addEventListener('input', (e) => drag(parseFloat(e.target.value)));
  number?.addEventListener('change', (e) => release(parseFloat(e.target.value)));
}

/** A per-element look's number field (the joint depth): the active element's value (ELEMENT_LOOK_MAPS[look]). */
function bindGroutField(id, look, commit = 'generate', writeLook = (v) => _setElementLook(look, v)) {
  const write = (e, phase) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    writeLook(v);
    if (phase === 'onRelease') syncElementLook();
    commitBrickSetting(commit, phase);
  };
  const settle = settleAfterTyping(commit);
  document.getElementById(id)?.addEventListener('input', (e) => { write(e, 'onDrag'); settle(); });
  document.getElementById(id)?.addEventListener('change', (e) => write(e, 'onRelease')); // typed value settled
}

/** F35 item 10: this list now renders into the left-rail toolbar
 *  (#editorToolbarBrick, icon-only, same convention Artwork's own tool rail
 *  already uses), not the old sidebar's horizontal icon+label row -- the
 *  label moves into the button's own title tooltip instead.
 *  F35 (advisor, UX unification): rendering + the active-class toggle are the
 *  shared editor-tool-registry.js mechanism now, the same one Photo uses --
 *  this file no longer carries its own copy of either loop. */
function renderToolList(container) {
  // F35 item 43: the tools are TABS at the top of the Brick panel (#editorToolbarBrick moved there; the left rail no
  // longer shows for Brick, main/editor-tabs.js), General first
  _syncTabs = renderTabStrip(container, brickTabs(), pickBrickTab, { variant: 'icons' });
  // Fred 2026-12-28: the region tools after a divider (the bar's own .tool-divider), shown with them (syncToolAvailability)
  const afterStrokes = Math.max(...BRICK_TOOLS.filter((t) => t.tab && !t.action).map((t) => t.tab.order)); // Select leads the bar: the divider sits before the first region tool AFTER the strokes
  const firstRegion = container ? container.querySelector(`#${brickRegionTools().find((t) => t.tab.order > afterStrokes).buttonId}`) : null;
  if (firstRegion) {
    const div = document.createElement('span');
    div.id = REGION_TOOLS_DIVIDER_ID;
    div.className = 'tool-divider';
    div.setAttribute('aria-hidden', 'true');
    container.insertBefore(div, firstRegion);
  }
  // phase 4: the drawer is one collapse tree; an element branch opens by arming its tool (main/brick-tab-sections.js)
  buildBrickDrawerTree(document.getElementById('brickToolHint')?.parentElement, (toolId) => selectTool(toolId));
  onPageEvent('brickTreeLayerCount', 'editorLayersChanged', () => syncBrickDrawerTree(activeBrickTab())); // the "N layers" summary
  _renderSubTools(); // item 22: the Brick stroke's Draw / Select row
}
export const REGION_TOOLS_DIVIDER_ID = 'brickRegionToolsDivider';

/** A tool whose button a hides-rule holds back (main/brick-control-requires.js: the Grout cut until the engine lists
 *  'groutCut') is hidden, and refused by selectTool (as the Raised brush's Grout cut mode was). */
const _toolHidden = (tool) => !!tool && typeof document !== 'undefined' && _hiddenUntilMet(tool.buttonId);
function syncToolAvailability() {
  let regionShown = false;
  for (const t of BRICK_TOOLS) {
    const btn = t.tab ? document.getElementById(t.buttonId) : null;
    // a region tool shows only while a region offering it is selected (Fred 2026-12-28)
    const on = !_toolHidden(t) && (!t.action || t.always || t.regions.includes(_activeTool));
    if (btn) btn.style.display = on ? '' : 'none';
    if (t.action && on && !t.always) regionShown = true; // the always-on Select leads the bar, before the divider
  }
  const div = document.getElementById(REGION_TOOLS_DIVIDER_ID);
  if (div) div.style.display = regionShown ? '' : 'none';
}
/** The region tools' lit button: the selected region's armed sub-tool (the strip's own sync lights the armed stroke tool). */
function syncRegionToolButtons() {
  if (typeof document === 'undefined') return;
  for (const t of brickRegionTools()) {
    const btn = document.getElementById(t.buttonId);
    if (!btn) continue;
    const on = t.regions.includes(_activeTool) && _subTool === t.action;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
}
function syncToolButtons() {
  if (_syncTabs) _syncTabs(activeBrickTab());
  syncToolAvailability();
  syncRegionToolButtons();
  const hint = BRICK_TOOLS.find((t) => t.id === _activeTool);
  const hintEl = document.getElementById('brickToolHint');
  if (hintEl) hintEl.textContent = hint ? hint.hint : '';
  syncToolSections();
  syncEmptySelectionPanel();
  syncGenerateVisibility();
  syncToolBar(); // the context bar follows the armed tool
}
/** Bricks audit 2 (2026-12-28): a tool with no settings shows its how-to on its bar row (EDITOR_TOOL_BAR.brick's
 *  { widget: BRICK_BAR_TOOL_HINT }) -- the Grout cut's sat at the panel's top, under the drawer on a phone ("side stay." only).
 *  The panel's copy hides while the bar shows it (one place). */
export const BRICK_BAR_TOOL_HINT = 'toolHint';
const _toolOfBarKey = (key) => BRICK_TOOLS.find((t) => t.id === String(key || '').split('.')[0]) || null;
const _hintOnBar = (toolId) => ((EDITOR_TOOL_BAR.brick || {})[toolId] || []).some((it) => it.widget === BRICK_BAR_TOOL_HINT);
function buildBrickBarItem(item) {
  if (item.widget !== BRICK_BAR_TOOL_HINT) return null;
  const n = document.createElement('span');
  n.className = 'tool-bar-item tool-bar-note';
  n.setAttribute('role', 'note');
  return n;
}
function syncBrickBarItem(node, item, key) {
  if (item.widget === BRICK_BAR_TOOL_HINT) node.textContent = (_toolOfBarKey(key) || {}).hint || '';
}
/** The context bar's key on the Brick tab (main/editor-tool-bar.js EDITOR_TOOL_BAR.brick): the armed tool, or
 *  `tool.subTool` where that sub-tool declares its own row (the Wall's Area, a Heights pick...). Null: no tool. */
export function brickToolBarKey() {
  if (!_activeTool) return null;
  const sub = `${_activeTool}.${_subTool}`;
  return EDITOR_TOOL_BAR.brick && EDITOR_TOOL_BAR.brick[sub] ? sub : _activeTool;
}

/** Audit C9: the pinned Generate shows only where it applies -- the active tab's declared `generates` (General's own,
 *  else the tool's in BRICK_TOOLS; no tool picked = the General tab). */
function syncGenerateVisibility() {
  // item 43: the button only -- the tab strip shares its pinned block
  const button = document.getElementById('brickGenerate');
  if (!button) return;
  const tool = BRICK_TOOLS.find((t) => t.id === _activeTool);
  const shown = activeBrickTab() === BRICK_GENERAL_TAB.id ? BRICK_GENERAL_TAB.generates : !!tool?.generates;
  button.style.display = shown ? '' : 'none';
}

/** F35 item 16 follow-up (Fred, live use: "don't see the layers"): with no Brick tool picked yet,
 *  the tab's own panel has nothing contextual to show (syncToolSections hides every section) --
 *  show the shared editor Layers panel instead of a near-empty Brick panel. Only touches these two
 *  panels while the Brick tab is actually active (getEditorTab) -- never fights editor-tabs.js's
 *  own per-tab panel toggle for Artwork/Photo/Frame, which this deliberately leaves alone (not the
 *  reported problem). */
/** Audit v2 N11: a new board's Brick tab, no tool picked, showed only Layers ("Layer 1") and unlabelled
 *  toolbar icons. The start hint names the tools that lay bricks (BRICK_TOOLS: those that `lay` an element,
 *  plus Brush), shown in the Brick tab with no tool picked on a board that has no bricks yet. */
function syncStartHint() {
  const hint = document.getElementById('brickStartHint');
  if (!hint) return;
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const anyBricks = !!editor?._sketchLayer?.node?.querySelector?.('[data-brick-gen="1"]')
    || (typeof P.editorSvg === 'string' && P.editorSvg.includes('data-brick-gen="1"'));
  if (!hint.textContent) {
    const starters = BRICK_TOOLS.filter((t) => t.lays || t.id === 'brush').map((t) => `${t.icon} ${t.label}`);
    hint.textContent = `Pick ${starters.slice(0, -1).join(', ')} or ${starters.at(-1)} in the tabs above to start laying bricks.`;
    notoEmojify(hint); // the tools' icons as Noto pictures (core/noto-emoji.js)
  }
  hint.style.display = getEditorTab() === 'brick' && _activeTool === null && !anyBricks ? '' : 'none';
}

/** F35 item 40 (supersedes item 16's swap): the Brick tab shows its OWN panel always -- the pinned Generate and the
 *  shared Layers component it hosts (editor-tabs.js EDITOR_TABS brick.panelHosts) -- with or without a tool. Measured
 *  before: with a tool picked the layers were hidden (desktop + 900 px), and with none the panel swapped to Layers,
 *  which hid Generate on a restored board (item 39 (c)). Only the start hint still depends on "no tool". */
function syncEmptySelectionPanel() {
  syncStartHint();
}

/** F35 (advisor: "Esc = back to the select tool in every tab"): Brick has no Select tool of its
 *  own to click -- clears this tab's own active-tool state and returns the editor's underlying
 *  interaction mode to plain Select, the same real effect Artwork's Escape-to-toolSelect has. */
export function deselectTool() {
  // item 22: Esc first drops a selected element (the tool stays); the next Esc leaves the tool as before
  if (_selectedElement) { selectBrickElement(null); return; }
  _activeTool = null;
  syncToolButtons();
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor && typeof editor.setMode === 'function') setEditorMode(editor, 'select');
}

/** Brick frame redo (Fred 2026-12-26, "Build it"): the picker is library.js FRAME_PICKER -- None + the looks, one chip each
 *  (`brickFramePreset_<entry id>`), the entry LOOKED UP from the one saved key (frameBandPreset, framePickOf). A board on an
 *  id no option names (a preset from before the redo) gets one more chip, "Older preset: <name>" with its own tile
 *  (`brickFramePreset_<its id>`), shown only while it is the board's -- it lays exactly as before; every other old id is
 *  hidden. The frame's family SUGGESTS (an entry fits when any of its options does), never hides. A pick of an entry lands
 *  on its option nearest the current one (framePickPreset: a shared axis such as Bands carries over). */
const FRAME_OLDER_LABEL = 'Older preset';
/** The chip name of the board's preset: its entry ("Plain"), "<entry> · custom" once its bands are edited (Edit bands:
 *  a band's own style or courses -- derived, never saved), an older preset's "Older preset: <its name>". */
export function framePresetChipName(settings = P.brickSettings) {
  const id = settings && settings.frameBandPreset;
  const { entry, legacy } = framePickOf(id);
  if (!entry) return legacy ? `${FRAME_OLDER_LABEL}: ${FRAME_PRESET_LABELS[id] || id}` : '';
  const edited = (settings.frameBandPatterns || []).some(Boolean) || (settings.frameBandRows || []).some((v) => Number(v) > 0);
  return edited && !isRockFrame(settings) ? `${entry.label} · custom` : entry.label;
}
export function renderFramePresetList(container) {
  if (!container) return;
  container.innerHTML = '';
  const tplId = P.frame && P.frame.templateId;
  const active = P.brickSettings.frameBandPreset;
  const { entry: activeEntry, option: activeOption, legacy } = framePickOf(active);
  // Fred 2026-10-14 ("suggest, don't hide"): an entry fits the frame's family when any of its options does
  const fitsOf = new Map(framePresetsForTemplate(tplId, FRAME_PRESET_LIST).map((p) => [p.id, p.fits]));
  const chip = (id, label, presetForIcon, fits, isActive, onPick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon' + (fits ? ' fits-frame' : '') + (isActive ? ' active' : '');
    btn.id = `brickFramePreset_${id}`;
    btn.dataset.name = label;
    const title = fits ? `${label} · ${FITS_FRAME_LABEL}` : label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = framePresetIconSvg(presetForIcon, 30) || label;
    btn.addEventListener('click', onPick);
    container.appendChild(btn);
  };
  const heading = (text, id) => {
    const h = document.createElement('div');
    h.id = id;
    h.className = 'brick-preset-group';
    h.textContent = text;
    h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;';
    container.appendChild(h);
  };
  const entryFits = (entry) => entry.id !== 'none' && entry.options.some((o) => fitsOf.get(o.preset) === true); // null = no family: nothing suggested
  // Fred 2026-10-14 ("suggest, don't hide"): the frame family's entries first under "Fits this frame", the rest under "Other
  // presets" -- every entry listed; None (the off switch, no suggestion) leads
  const fitting = FRAME_PICKER.filter(entryFits);
  const ordered = [...FRAME_PICKER.filter((e) => e.id === 'none'), ...fitting, ...FRAME_PICKER.filter((e) => e.id !== 'none' && !fitting.includes(e))];
  ordered.forEach((entry, i) => {
    const isActive = entry === activeEntry;
    // the tile: the board's own option on its entry, else the option a pick lands on
    const presetForIcon = isActive ? active : framePickPreset(entry.id, activeOption || {});
    const fits = entryFits(entry);
    if (fitting.length && fits && fitting[0] === entry) heading(FITS_FRAME_LABEL[0].toUpperCase() + FITS_FRAME_LABEL.slice(1), 'brickFramePresetGroup_fits');
    if (fitting.length && !fits && entry.id !== 'none' && i > 0 && entryFits(ordered[i - 1])) heading('Other presets', 'brickFramePresetGroup_other');
    chip(entry.id, entry.label, presetForIcon, fits, isActive, () => {
      const id = framePickPreset(entry.id, (framePickOf(P.brickSettings.frameBandPreset).option) || {});
      if (id !== 'none') requestLay('frame'); // F35 item 63: a pick LAYS the frame
      setFrameBandPreset(id);
    });
  });
  if (legacy) chip(active, `${FRAME_OLDER_LABEL}: ${FRAME_PRESET_LABELS[active] || active}`, active, false, true, () => { requestLay('frame'); setFrameBandPreset(active); });
  // Fred: one chip + its name, tap opens the grid (main/icon-select.js -- the one picker system); closed until tapped
  mountIconGrid(container, { label: `${FRAME_LABELS.brick} preset`, nameOf: () => framePresetChipName(),
    ids: { wrap: 'brickFramePresetTriggerWrap', chip: 'brickFramePresetTrigger', name: 'brickFramePresetTriggerName' } });
  renderFrameOptions(document.getElementById('brickFrameOptionsList'));
}

/** The board's frame geometry for a detection read (the options' fit), or null before the editor exists. */
function _frameGeomNow() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  try { return editor ? { editor, geom: resolveFrameGeom(editor) } : null; } catch (_) { return null; }
}
/** Detection only (Fred: a preset's band count lays or the card says why; the arch lays or says why): what option preset
 *  `id` lays on THIS board -- null when there is no frame to read. Nothing is clamped or disabled for real: a pick of an
 *  option that does not fit still lays what fits (the Frame note says the same after the lay). */
function _optionFit(id) {
  const now = _frameGeomNow();
  if (!now || !now.geom) return null;
  try { return frameOptionFitFor(now.editor, P.brickSettings, now.geom, id); } catch (_) { return null; }
}
export const FRAME_ARCH_UNFIT_NOTE = 'The arch does not fit inside this frame at this brick size (smaller bricks or a larger board).';
export const FRAME_ARCH_NO_JAMBS_NOTE = 'Arch head needs straight vertical sides (jambs) for its springers to stand on: this frame has none.';
/** The reason an option will not lay as declared here, or '' (it lays). */
export function frameOptionReason(fit) {
  if (!fit) return '';
  if (fit.archFit === 'archTooNarrow') return FRAME_ARCH_UNFIT_NOTE;
  if (fit.archFit === 'archNoJambs') return FRAME_ARCH_NO_JAMBS_NOTE;
  if (fit.kept < fit.requested) return `Lays ${fit.kept} of ${fit.requested} bands here: the board is too narrow for all of them at this brick size.`;
  return '';
}
/** The active entry's OPTIONS, one segmented row per declared axis (library.js FRAME_PICKER axes; the app's .relief-toggle,
 *  as the Set and Grout rows), each button `brickFrameOption_<axis>_<value>`. A button whose option would not lay as
 *  declared on this board is marked (class unfit, its reason as the tooltip and in the note under the rows) -- detection
 *  only, it stays pickable. Re-rendered on a preset pick, a new frame and a frame lay (the fit follows the board). */
export function renderFrameOptions(container) {
  if (!container) return;
  container.innerHTML = '';
  const { entry, option } = framePickOf(P.brickSettings.frameBandPreset);
  const row = document.getElementById('brickFrameOptionsRow');
  const reasons = new Set();
  // a tile with no axes (None, a look, Arch) has no rows, but still says why it will not lay as declared (the arch)
  if (entry && !entry.axes.length) { const r = frameOptionReason(_optionFit(P.brickSettings.frameBandPreset)); if (r) reasons.add(r); }
  const ornaments = presetHasOrnament(P.brickSettings.frameBandPreset);
  const show = !!(entry && (entry.axes.length || reasons.size || ornaments));
  if (row) row.style.display = show ? '' : 'none';
  if (!show) return;
  for (const axis of entry.axes) {
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = axis.label;
    label.style.cssText = 'font-weight:600; opacity:0.75; margin-bottom:4px;';
    const group = document.createElement('div');
    group.className = 'relief-toggle';
    group.id = `brickFrameOptionGroup_${axis.key}`;
    group.style.marginBottom = '8px';
    axis.values.forEach((value, k) => {
      const id = framePickPreset(entry.id, { ...option, [axis.key]: value });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relief-toggle-btn' + (option[axis.key] === value ? ' active' : '');
      btn.id = `brickFrameOption_${axis.key}_${value}`;
      btn.textContent = axis.labels[k];
      btn.style.minHeight = '28px';
      // audit N10: a button carries its name as the tooltip -- the frame this option lays (+ why it will not lay as declared)
      const name = FRAME_PRESET_LABELS[id] || axis.labels[k];
      btn.title = name;
      const reason = frameOptionReason(_optionFit(id));
      if (reason) { btn.classList.add('unfit'); btn.style.opacity = '0.55'; btn.title = `${name}: ${reason}`; btn.dataset.unfit = reason; if (option[axis.key] === value || axis.values.length === 1) reasons.add(reason); }
      btn.addEventListener('click', () => {
        if (id !== 'none') requestLay('frame');
        setFrameBandPreset(id);
      });
      group.appendChild(btn);
    });
    container.append(label, group);
  }
  if (ornaments) renderFrameOrnamentRows(container, reasons);
  const note = document.createElement('div');
  note.id = 'brickFrameOptionsNote';
  note.style.cssText = 'font-size:11px; background:#fff4e5; border-radius:4px; padding:6px 8px; margin-bottom:8px;';
  note.textContent = [...reasons].join(' ');
  note.style.display = reasons.size ? '' : 'none';
  container.appendChild(note);
  paintBrickRowIcons(document);
}

/** Ornamental tiles (Fred 2026-12-28, core/bricks/ornaments.js): an ornament frame's two STYLE rows under its options --
 *  Profile (Rounded / Beveled) and Relief (Raised / Incised), each brickSettings.frameOrnamentProfile / frameOrnamentRelief
 *  (absent = the preset band's own, else each motif's own: a saved board never moves). The active button is the override,
 *  else the preset's declared style. The laid ornaments' min-size notes (DETECTION ONLY) and the resolution note join the
 *  options note (`reasons`). */
export const FRAME_ORNAMENT_ROWS = Object.freeze([
  Object.freeze({ key: 'profile', setting: 'frameOrnamentProfile', label: 'Ornament profile', values: ORNAMENT_PROFILES }),
  Object.freeze({ key: 'relief', setting: 'frameOrnamentRelief', label: 'Ornament relief', values: ORNAMENT_RELIEFS }),
]);
/** The style an ornament row shows active: the override, else the style most of the preset's ornament bands declare (a band
 *  declaring none: the motifs' default, Rounded / Raised). */
function frameOrnamentShown(key) {
  const own = frameOrnamentStyleOf(P.brickSettings)[key];
  if (own) return own;
  const field = key === 'profile' ? 'ornamentProfile' : 'ornamentRelief', fallback = key === 'profile' ? 'rounded' : 'raised';
  const votes = {};
  for (const b of FRAME_PRESETS[P.brickSettings.frameBandPreset] || []) if (motifHasOrnament(b.motif)) votes[b[field] || fallback] = (votes[b[field] || fallback] || 0) + 1;
  return Object.keys(votes).sort((a, c) => votes[c] - votes[a])[0] || fallback;
}
/** One ornament style picked: the frame lays again (one undo step, as every Frame card pick). */
export function setFrameOrnamentStyle(key, value, commit = 'generate') {
  const row = FRAME_ORNAMENT_ROWS.find((r) => r.key === key);
  if (!row || !row.values.includes(value)) return;
  P.brickSettings[row.setting] = value;
  requestLay('frame');
  renderFrameOptions(document.getElementById('brickFrameOptionsList'));
  commitBrickSetting(commit);
}
function renderFrameOrnamentRows(container, reasons) {
  for (const row of FRAME_ORNAMENT_ROWS) {
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = row.label;
    label.style.cssText = 'font-weight:600; opacity:0.75; margin-bottom:4px;';
    const group = document.createElement('div');
    group.className = 'relief-toggle';
    group.id = `brickFrameOrnament_${row.key}`;
    group.style.marginBottom = '8px';
    const shown = frameOrnamentShown(row.key);
    for (const v of row.values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relief-toggle-btn' + (shown === v ? ' active' : '');
      btn.id = `brickFrameOrnament_${row.key}_${v}`;
      btn.textContent = ORNAMENT_AXIS_LABELS[row.key][v];
      btn.title = `${row.label}: ${ORNAMENT_AXIS_LABELS[row.key][v]}`;
      btn.style.minHeight = '28px';
      btn.addEventListener('click', () => setFrameOrnamentStyle(row.key, v));
      group.appendChild(btn);
    }
    container.append(label, group);
  }
  const now = _frameGeomNow();
  for (const n of frameOrnamentNotesFor(now && now.editor)) reasons.add(n);
  reasons.add(ORNAMENT_RESOLUTION_NOTE);
}

/** The quoin system (Fred 2026-12-28, core/bricks/quoin-types.js; quoin-mock-evidence/quoin_corners_ui.png): the Frame card's
 *  CORNERS picker -- what stands at each corner of any brick frame (the frames lay bands only). One saved key,
 *  brickSettings.frameQuoin (editor-brick-tool.js frameQuoinOf). Tiles (main/icon-select.js mountIconGrid, the one picker
 *  system): None, the named types (QUOIN_TYPES, each icon laid by the engine), Custom (the parameter rows, generated from
 *  QUOIN_PARAMS) and Generate (a seeded draw that STORES its parameters: a saved board never draws again; it draws again until
 *  quoinRisks has no note -- Generate hands out good results). A named type shows its `named` rows (Corner size, Stones at curve ends); Custom and a generated
 *  pick show every row that does something for the bundle. Combinations that may break the rules are said in the note under
 *  the rows (DETECTION ONLY, frameQuoinRisksFor): Custom still reaches every one. The row is HIDDEN, not greyed, when the frame
 *  has no corner that takes a stone (editor-brick-tool.js frameQuoinSlotsFor via frameQuoinBoardFor: the engine's own corner count). */
// (a `hidden` type is no tile: ornament-families' Rosette -- its motif is the Ornaments' Blocks pick; a saved pick still lays)
export const QUOIN_TILES = Object.freeze([...Object.keys(QUOIN_TYPES).filter((id) => !QUOIN_TYPES[id].hidden), QUOIN_CUSTOM, 'generate']);
const QUOIN_TILE_LABEL = Object.freeze({ [QUOIN_CUSTOM]: 'Custom', generate: 'Generate' });
const quoinTileLabel = (id) => (QUOIN_TYPES[id] ? QUOIN_TYPES[id].label : QUOIN_TILE_LABEL[id]);
/** The Corners chip's name: the type's label, "Custom", "Generated" (with its seed). */
export function quoinChipName(settings = P.brickSettings) {
  const pick = settings && settings.frameQuoin, id = quoinPickId(pick);
  if (id === QUOIN_GENERATED) return `Generated #${pick.seed}`;
  return quoinTileLabel(id) || 'None';
}
/** The Corners pick, set: requests the frame lay and commits (one undo step, as every Frame card pick). */
export function setFrameQuoin(pick, commit = 'generate') {
  P.brickSettings.frameQuoin = pick == null || pick === 'none' ? null : pick;
  requestLay('frame');
  syncFrameQuoinRow();
  syncFrameOrnamentsRow(); // (the Blocks line: a Corners pick lays corner stones)
  commitBrickSetting(commit);
}
/** The Generate button / tile: a new seeded draw, kept only once quoinRisks has no note on this frame (or the cleanest of
 *  the draws tried), stored whole -- every parameter, its seed -- so the board never draws again. */
export function generateFrameQuoin(seed = Math.floor(Math.random() * 1e9), commit = 'generate') {
  // corners-form-audit: judged as this frame's corners lay it (an arch's springer slot: the look on the stone it lays)
  const board = frameQuoinBoardNow(), springerOnly = board && board.slots.length && !board.slots.includes('frame_corner');
  const q = generateGoodQuoin(seed, { ...frameQuoinRiskCtx(P.brickSettings), ...(springerOnly ? { slot: board.slots[0], stoneIn: board.stoneIn || 0 } : {}) });
  setFrameQuoin({ ...quoinParamsOf(q), type: QUOIN_GENERATED, seed: q.seed }, commit);
}
/** One parameter edited: a named type keeps its id with its own value ({ type, size }); Custom or a generated pick becomes
 *  Custom with every parameter stored. */
export function setFrameQuoinParam(key, value, commit = 'generate') {
  const pick = P.brickSettings.frameQuoin, id = quoinPickId(pick), cur = quoinParamsOf(pick);
  if (!cur || !QUOIN_PARAMS[key]) return;
  if (QUOIN_TYPES[id]) { setFrameQuoin({ ...(typeof pick === 'object' ? pick : {}), type: id, [key]: value }, commit); return; }
  setFrameQuoin({ ...cur, type: QUOIN_CUSTOM, [key]: value }, commit);
}
function renderFrameQuoinList(container) {
  if (!container) return;
  container.innerHTML = '';
  const active = quoinPickId(P.brickSettings.frameQuoin);
  for (const id of QUOIN_TILES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = id === active || (id === 'generate' && active === QUOIN_GENERATED);
    btn.className = 'cad-btn brick-accent-icon' + (isActive ? ' active' : '');
    btn.id = `brickFrameQuoin_${id}`;
    const label = quoinTileLabel(id), term = QUOIN_TYPES[id] ? QUOIN_TYPES[id].term : id === 'generate' ? 'a new seeded quoin each tap' : 'set every parameter';
    btn.dataset.name = label;
    btn.title = `${label} · ${term}`;
    btn.setAttribute('aria-label', label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0; color:#333;';
    btn.innerHTML = QUOIN_TYPES[id] ? (quoinIconSvg(id, 30) || label) : (uiIconSvg(id === 'generate' ? 'quoin-generate' : 'quoin-custom') || label);
    btn.addEventListener('click', () => {
      if (id === 'generate') { generateFrameQuoin(); return; }
      if (id === QUOIN_CUSTOM) { setFrameQuoin({ ...(quoinParamsOf(P.brickSettings.frameQuoin) || quoinParamsOf('plain')), type: QUOIN_CUSTOM }); return; }
      setFrameQuoin(id === 'none' ? null : id);
    });
    container.appendChild(btn);
  }
  mountIconGrid(container, { label: 'Corners', nameOf: () => quoinChipName(),
    ids: { wrap: 'brickFrameQuoinTriggerWrap', chip: 'brickFrameQuoinTrigger', name: 'brickFrameQuoinTriggerName' } });
}
/** The rows under the Corners chip (QUOIN_PARAMS: number -> a stepper, enum -> a segmented row or an icon grid, under their
 *  QUOIN_PARAM_GROUPS heading), the risk note and the Generate button. corners-form-audit (Fred 2026-12-31, "the quoin form is
 *  a mess, settings dont change anything"): a row shows only where it can act (quoin-types.js quoinRowShown: the bundle reads
 *  it, a corner slot of THIS frame reads it and the frame has something for it -- `board`, editor-brick-tool.js
 *  frameQuoinBoardFor; null = not read, every row as before); a stepper and a two-choice segmented row (QUOIN_ROW_INLINE_MAX)
 *  sit on ONE line, label left (as Joint depth); a longer one keeps its label above (three choices inline clipped their
 *  words in the 270 px desktop column: "Alternat", "Recesse" -- .evidence/corners-form-audit). `board` = { slots, curveEnds,
 *  stoneIn, cornersLaid } (frameQuoinBoardNow), or null. */
const QUOIN_ROW_INLINE_MAX = 2;
const QUOIN_ROW_GAP = 'margin-bottom:6px;';
function quoinRowLine(label, control) {
  const line = document.createElement('div');
  line.className = 'cad-slider-row quoin-param-row';
  line.style.cssText = `justify-content:space-between; gap:8px; ${QUOIN_ROW_GAP}`;
  label.style.margin = '0';
  label.style.flex = '0 1 auto';
  line.append(label, control);
  return line;
}
function renderFrameQuoinParams(container, board = null) {
  if (!container) return;
  container.innerHTML = '';
  const pick = P.brickSettings.frameQuoin, id = quoinPickId(pick), q = quoinParamsOf(pick);
  // a named type: its `named` rows (Corner size, Stones at curve ends); Custom / generated: every Custom row; then the one
  // filter (quoinRowShown): the rows that can act for this bundle on this frame
  const keys = !q ? [] : Object.keys(QUOIN_PARAMS).filter((k) => (QUOIN_TYPES[id] ? QUOIN_PARAMS[k].named : QUOIN_PARAMS[k].custom !== false) && quoinRowShown(k, q, board));
  let group = null;
  for (const key of keys) {
    const d = QUOIN_PARAMS[key];
    if (d.group && d.group !== group && QUOIN_PARAM_GROUPS[d.group]) {
      group = d.group;
      const head = document.createElement('div');
      head.className = 'quoin-param-group';
      head.id = `brickFrameQuoinGroup_${group}`;
      head.textContent = QUOIN_PARAM_GROUPS[group].label;
      head.style.cssText = 'font-size:10px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase; opacity:0.55; margin:8px 0 4px; border-bottom:1px solid rgba(0,0,0,0.1); padding-bottom:2px;';
      container.appendChild(head);
    }
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = d.label;
    label.style.cssText = 'font-size:11px; opacity:0.8; margin-bottom:3px;';
    if (d.title) label.title = d.title;
    if (d.kind === 'enum' && d.icon) {
      // an icon grid (main/icon-select.js mountIconGrid): the ornament motifs, each icon from its own field -- its chip on the
      // label's line
      const grid = document.createElement('div');
      grid.id = `brickFrameQuoinParam_${key}`;
      grid.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px;';
      const shown = Object.hasOwn(d, 'valueOf') ? d.valueOf(q) : q[key]; // (declared: every object inherits a valueOf)
      let group = null;
      d.values.forEach((v, k) => {
        // `groupOf` (declared, stone-fills 2026-12-31): a heading where the group changes (the motifs, then the Fills) --
        // mountIconGrid spans a non-option child across the row
        const g = d.groupOf ? d.groupOf(v) : null;
        if (g && g !== group) {
          const h = document.createElement('div');
          h.className = 'brick-preset-group';
          h.id = `brickFrameQuoinParam_${key}Group_${g.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
          h.textContent = g;
          h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;';
          grid.appendChild(h);
        }
        group = g;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cad-btn brick-accent-icon' + (shown === v ? ' active' : '');
        b.id = `brickFrameQuoinParam_${key}_${v}`;
        b.dataset.name = d.labels[k];
        b.title = `${d.label}: ${d.labels[k]}`;
        b.setAttribute('aria-label', d.labels[k]);
        b.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
        b.innerHTML = d.icon(v, 30) || d.labels[k];
        b.addEventListener('click', () => setFrameQuoinParam(key, v));
        grid.appendChild(b);
      });
      const holder = document.createElement('div');
      holder.style.cssText = 'flex:1 1 auto; min-width:0; display:flex; justify-content:flex-end;';
      holder.appendChild(grid);
      container.appendChild(quoinRowLine(label, holder));
      mountIconGrid(grid, { label: d.label, ids: { wrap: `brickFrameQuoinParam_${key}TriggerWrap`, chip: `brickFrameQuoinParam_${key}Trigger`, name: `brickFrameQuoinParam_${key}TriggerName` } });
    } else if (d.kind === 'enum') {
      const seg = document.createElement('div');
      seg.className = 'relief-toggle';
      seg.id = `brickFrameQuoinParam_${key}`;
      const shown = Object.hasOwn(d, 'valueOf') ? d.valueOf(q) : q[key]; // (declared: every object inherits a valueOf)
      // `valuesOf` (declared): the values this bundle offers (Fleur cross: Beveled only)
      const values = d.valuesOf ? d.valuesOf(q) : d.values;
      values.forEach((v) => {
        const k = d.values.indexOf(v);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'relief-toggle-btn' + (shown === v ? ' active' : '');
        b.id = `brickFrameQuoinParam_${key}_${v}`;
        b.textContent = d.labels[k];
        b.title = `${d.label}: ${d.labels[k]}`;
        b.style.cssText = 'min-height:28px; padding:2px 4px; white-space:nowrap;';
        b.addEventListener('click', () => setFrameQuoinParam(key, v));
        seg.appendChild(b);
      });
      if (values.length <= QUOIN_ROW_INLINE_MAX) {
        seg.style.cssText = 'flex:0 1 auto; min-width:0; width:62%;';
        container.appendChild(quoinRowLine(label, seg));
      } else {
        seg.style.cssText = `flex-wrap:wrap; ${QUOIN_ROW_GAP}`;
        container.append(label, seg);
      }
    } else if (d.control === 'slider') {
      // quoin-layout (Fred 2026-12-30, "add it as a slider"): the cad-slider pair (range + value box, as the Accent lift's and
      // the Ridge angle's), over the type's own range when it declares one (QUOIN_TYPES[id].ranges), else the parameter's. A
      // saved value outside it (an older Long & short at 2) is shown as it is -- the box reads it, the slider sits at its end
      // stop -- and changes only when the user moves one of them (never clamped on load: AGENTS.md rule 3)
      const R = (QUOIN_TYPES[id] && QUOIN_TYPES[id].ranges && QUOIN_TYPES[id].ranges[key]) || d;
      const { pair } = sliderPairRow({ label, id: `brickFrameQuoinParam_${key}`, range: R, value: q[key], suffix: d.suffix, title: d.title,
        placeholder: key === 'size' && !(q.size > 0) ? '1.1 in' : d.placeholder, emptyIsNull: !!d.placeholder, sliderRest: d.placeholder,
        onSet: (v) => setFrameQuoinParam(key, v) });
      pair.style.cssText = QUOIN_ROW_GAP; // (corners-form-audit's row spacing)
      container.append(label, pair);
    } else {
      // a stepper on the label's line (as Joint depth: the compact cad-stepper; attachNumberSteppers adds its - / +)
      const box = document.createElement('div');
      box.className = 'cad-stepper cad-stepper-wide';
      const input = document.createElement('input');
      input.type = 'number';
      input.id = `brickFrameQuoinParam_${key}`;
      Object.assign(input, { min: String(d.min), max: String(d.max), step: String(d.step) });
      input.style.minHeight = '28px';
      input.value = q[key] > 0 || (d.kind === 'int' && q[key] === 0) ? String(q[key]) : '';
      if (key === 'size' && !(q.size > 0)) input.placeholder = 'older: 1.1 in';
      if (d.title) input.title = d.title;
      input.setAttribute('aria-label', d.label);
      label.htmlFor = input.id;
      input.addEventListener('change', () => {
        const v = Number(input.value);
        if (Number.isFinite(v) && (v > 0 || (d.kind === 'int' && v === 0))) setFrameQuoinParam(key, d.kind === 'int' ? Math.round(v) : v);
      });
      box.appendChild(input);
      container.appendChild(quoinRowLine(label, box));
    }
  }
  // the corner notes read the stack this board LAYS (a narrow board's fit rule may drop bands, and the stone shrinks with it)
  let laidStackIn = null;
  if (q) { const now = _frameGeomNow(); try { laidStackIn = now && now.geom ? frameLaidStackDepthFor(now.editor, P.brickSettings, now.geom) : null; } catch (_) { laidStackIn = null; } }
  const risks = q ? frameQuoinRisksFor(P.brickSettings, laidStackIn, board) : [];
  const note = document.createElement('div');
  note.id = 'brickFrameQuoinNote';
  note.style.cssText = 'font-size:11px; background:#fff4e5; border-radius:4px; padding:6px 8px; margin:4px 0 8px;';
  note.textContent = risks.join(' ');
  note.style.display = risks.length ? '' : 'none';
  container.appendChild(note);
  const gen = document.createElement('button');
  gen.type = 'button';
  gen.id = 'brickFrameQuoinGenerate';
  gen.className = 'cad-btn';
  gen.textContent = 'Generate new quoin';
  gen.title = 'A new seeded quoin (its parameters are kept with the board)';
  gen.style.cssText = 'width:100%; min-height:32px; margin-bottom:12px;';
  gen.addEventListener('click', () => generateFrameQuoin());
  container.appendChild(gen);
  attachNumberSteppers(document, container);
}
/** What this frame's corners are, for the Corners card (DETECTION ONLY, never a guard): the QUOIN_SLOTS its corners stand and
 *  whether it has a curve end (frameQuoinBoardFor), the stone an arch's springer slot lays (frameQuoinStoneInFor: read off the drawn pieces), the corner
 *  stones the bands lay for the pick (frameCornerStonesFor). null with no frame geometry to read. */
function frameQuoinBoardNow() {
  const now = _frameGeomNow();
  if (!now || !now.geom) return null;
  try {
    const board = frameQuoinBoardFor(now.editor, P.brickSettings, now.geom);
    if (board === null) return null;
    const { slots } = board, q = frameQuoinOf(P.brickSettings);
    const cornersLaid = q && slots.includes('frame_corner') && !slots.includes('springer') ? frameCornerStonesFor(now.editor, P.brickSettings, now.geom, q) : null;
    return { ...board, stoneIn: slots.includes('springer') ? frameQuoinStoneInFor(now.editor) : 0, ...(Number.isFinite(cornersLaid) ? { cornersLaid } : {}) };
  } catch (_) { return null; }
}
/** ONE slider row builder (quoin-layout's Corners sliders, ornament-families' Fill rows): a cad-slider + its value box over
 *  `range` ({ min, max, step }), `label` pointed at the box. `value` shown as it is (never clamped); null / absent = an empty
 *  box showing `placeholder`, the slider resting at `sliderRest` (a number) else the range's min. A range from 0 shows a 0.
 *  `onSet(v)` on a moved slider / a typed value; an emptied box calls `onSet(null)` when `emptyIsNull`. Touch: 28 px. */
function sliderPairRow({ label, id, range: R, value, suffix = '', title = '', placeholder = '', emptyIsNull = false, sliderRest = null, onSet }) {
  const range = { min: String(R.min), max: String(R.max), step: String(R.step) };
  const zeroOk = R.min === 0, has = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && (Number(v) > 0 || (zeroOk && Number(v) === 0));
  const shown = has(value) ? String(value) : '';
  const pair = document.createElement('div');
  pair.className = 'cad-slider-row'; pair.style.marginBottom = '8px';
  const slider = Object.assign(document.createElement('input'), { type: 'range', id: `${id}Slider`, className: 'cad-slider', ...range });
  slider.value = shown || String(sliderRest != null && Number.isFinite(Number(sliderRest)) ? sliderRest : R.min);
  slider.style.minHeight = '28px';
  slider.setAttribute('aria-label', label.textContent);
  const box = document.createElement('div');
  box.className = 'cad-stepper'; box.style.width = '75px';
  const number = Object.assign(document.createElement('input'), { type: 'number', id, ...range });
  number.value = shown;
  if (placeholder && !shown) number.placeholder = placeholder;
  number.style.minHeight = '28px';
  number.setAttribute('aria-label', label.textContent);
  if (title) { number.title = title; slider.title = title; }
  const unit = document.createElement('span');
  unit.textContent = suffix || ''; unit.style.cssText = 'flex:none; margin-left:-8px;';
  box.append(number);
  pair.append(slider, box, ...(suffix ? [unit] : []));
  label.htmlFor = number.id;
  slider.addEventListener('input', () => { number.value = slider.value; });
  slider.addEventListener('change', () => onSet(Number(slider.value)));
  number.addEventListener('change', () => {
    // emptied: back to the parameter's own default (null: Fill border auto) when it declares one
    if (number.value === '' && emptyIsNull) { onSet(null); return; }
    const v = Number(number.value); if (Number.isFinite(v) && has(v)) { slider.value = number.value; onSet(v); }
  });
  return { pair, slider, number };
}

/** ornament-families (Fred 2026-12-31, the approved mockup .evidence/ornament-families/approved-mockup.png; core/bricks/
 *  ornament-families.js): the Frame card's ORNAMENTS -- one line per stone family (ORNAMENT_FAMILIES, in order), shown only
 *  when the frame lays a piece of that family (hidden, never greyed: detection). Each line: its name and what it covers with
 *  the laid count (ORNAMENT_ROLES' words, the roles present), ONE motif / fill picker (main/icon-select.js mountIconGrid:
 *  None -- Bands: From preset first -- then the Motifs and the Fills under their headings) and, for a fill, its Fill scale
 *  and Fill border (ORNAMENT_FILL_PARAMS). One saved key, brickSettings.frameOrnaments (editor-brick-tool.js frameOrnamentsOf). */
export function setFrameOrnament(key, pick, commit = 'generate') {
  const own = { ...(P.brickSettings.frameOrnaments && typeof P.brickSettings.frameOrnaments === 'object' ? P.brickSettings.frameOrnaments : {}) };
  if (pick == null) delete own[key]; else own[key] = pick;
  P.brickSettings.frameOrnaments = Object.keys(own).length ? own : null;
  requestLay('frame');
  syncFrameOrnamentsRow();
  commitBrickSetting(commit);
}
/** A picker tile's pick for family `key`: None (Bands: no motif at all; a stone family: no pick), From preset (no pick), or a
 *  motif / fill (its Fill scale and border kept from the line's pick). */
function pickFrameOrnamentMotif(key, motif) {
  const cur = (P.brickSettings.frameOrnaments || {})[key] || {};
  const fam = ORNAMENT_FAMILIES.find((f) => f.key === key);
  if (motif === ORNAMENT_FROM_PRESET || (motif === ORNAMENT_NONE && !fam.fromPreset)) { setFrameOrnament(key, null); return; }
  const { motif: _was, ...keep } = cur; // eslint-disable-line no-unused-vars
  setFrameOrnament(key, { ...keep, motif });
}
/** One Fill row moved: the line's pick keeps its motif, the value set (null: the default -- 1, the auto border). */
function setFrameOrnamentFill(key, param, v) {
  const cur = (P.brickSettings.frameOrnaments || {})[key];
  if (!cur || !cur.motif) return;
  const next = { ...cur };
  if (v == null) delete next[param]; else next[param] = v;
  setFrameOrnament(key, next);
}
/** The roles the frame lays, { role: n } -- off the drawn pieces (editor-brick-tool.js frameOrnamentRolesFor); with no frame
 *  piece drawn yet, the roles the settings would lay (counts unknown: 0): the preset's bands and arch, the Corners pick. */
export function frameOrnamentRolesNow(settings = P.brickSettings) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null; // (the drawn pieces: no frame geometry needed)
  let roles = null;
  try { roles = editor ? frameOrnamentRolesFor(editor) : null; } catch (_) { roles = null; }
  if (roles) return { roles, laid: true };
  const bands = frameBandsOf(settings).length > 0, arch = !!frameArchOf(settings);
  const guess = {};
  if (bands) guess.bandPiece = 0;
  if (arch) Object.assign(guess, { archCourse: 0, springer: 0, keystone: 0 });
  if ((bands || arch) && frameQuoinOf(settings)) guess.cornerStone = 0;
  return { roles: guess, laid: false };
}
/** A line's hint: the words of the roles present, in table order, and the laid count ("corner stones, springers (8)"). */
function frameOrnamentHint(key, roles, laid) {
  const words = [...new Set(Object.keys(ORNAMENT_ROLES).filter((r) => ORNAMENT_ROLES[r].family === key && Object.hasOwn(roles, r)).map((r) => UI_LABELS[ORNAMENT_ROLES[r].wordKey]))];
  const n = Object.entries(roles).filter(([r]) => ORNAMENT_ROLES[r].family === key).reduce((a, [, c]) => a + c, 0);
  return `${words.join(', ')}${laid ? ` (${n})` : ''}`;
}
/** A line's card, built once (its picker's tiles carry big icons: a pick re-syncs the card, never rebuilds the grid). */
function frameOrnamentCard(fam) {
  const key = fam.key;
  const card = document.createElement('div');
  card.id = `brickOrnFamily_${key}`;
  card.className = 'brick-ornament-line';
  card.style.cssText = 'border:1px solid #dde1e6; border-radius:6px; padding:8px; margin-bottom:8px; background:#f8f9fb;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex; justify-content:space-between; align-items:baseline; gap:4px 8px; flex-wrap:wrap; margin-bottom:4px;';
  const name = document.createElement('span');
  name.style.cssText = 'font-weight:600; font-size:13px;';
  name.textContent = UI_LABELS[fam.labelKey];
  const hint = document.createElement('span');
  hint.id = `brickOrnFamily_${key}Hint`;
  hint.style.cssText = 'font-size:11px; opacity:0.7; text-align:right;';
  head.append(name, hint);
  card.appendChild(head);
  // the picker's tiles: None (Bands: From preset, then None), the motifs, the fills -- under their headings
  const grid = document.createElement('div');
  grid.id = `brickOrnFamily_${key}Grid`;
  grid.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; margin-bottom:4px;';
  const heading = (text, gid) => { const h = document.createElement('div'); h.className = 'brick-preset-group'; h.id = `brickOrnFamily_${key}Group_${gid}`; h.textContent = text; h.style.cssText = 'flex:1 0 100%; font-size:11px; font-weight:600; opacity:0.65; margin:2px 0 0;'; grid.appendChild(h); };
  const tile = (v, text, svg) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cad-btn brick-accent-icon';
    b.id = `brickOrnFamily_${key}_${v}`;
    b.dataset.value = v;
    b.dataset.name = text;
    b.title = `${UI_LABELS[fam.labelKey]}: ${text}`;
    b.setAttribute('aria-label', text);
    b.style.cssText = 'padding:1px; min-width:28px; min-height:28px; height:auto; line-height:0; color:#555;';
    b.innerHTML = svg || `<span style="font-size:11px; line-height:1.2; padding:0 4px;">${text}</span>`;
    b.addEventListener('click', () => pickFrameOrnamentMotif(key, v));
    grid.appendChild(b);
  };
  if (fam.fromPreset) tile(ORNAMENT_FROM_PRESET, UI_LABELS.ornamentFromPreset, null);
  tile(ORNAMENT_NONE, UI_LABELS.ornamentNone, null);
  const ids = ornamentFamilyMotifs(key), motifs = ids.filter((id) => !isFillMotif(id)), fills = ids.filter(isFillMotif);
  if (motifs.length) { heading(UI_LABELS.ornamentGroupMotifs, 'motifs'); for (const id of motifs) tile(id, ORNAMENT_MOTIFS[id].label, ornamentIconSvg(id, 30)); }
  if (fills.length) { heading(UI_LABELS.ornamentGroupFills, 'fills'); for (const id of fills) tile(id, ORNAMENT_MOTIFS[id].label, ornamentIconSvg(id, 30)); }
  card.appendChild(grid);
  const fill = document.createElement('div');
  fill.id = `brickOrnFamily_${key}Fill`;
  card.appendChild(fill);
  return card;
}
/** A line synced to the board: its hint, the active tile (the chip follows: mountIconGrid), a fill's two rows. */
function syncFrameOrnamentLine(card, fam, roles, laid) {
  const key = fam.key, pick = ornamentPickOf(P.brickSettings.frameOrnaments, key);
  const chosen = pick ? pick.motif : fam.fromPreset ? ORNAMENT_FROM_PRESET : ORNAMENT_NONE;
  card.querySelector(`#brickOrnFamily_${key}Hint`).textContent = frameOrnamentHint(key, roles, laid);
  const grid = card.querySelector(`#brickOrnFamily_${key}Grid`);
  for (const b of grid.querySelectorAll('button[data-value]')) b.classList.toggle('active', b.dataset.value === chosen);
  mountIconGrid(grid, { label: UI_LABELS[fam.labelKey], ids: { wrap: `brickOrnFamily_${key}TriggerWrap`, chip: `brickOrnFamily_${key}Trigger`, name: `brickOrnFamily_${key}TriggerName` } });
  // a fill's two rows (stone-fills' Fill scale / Fill border, per family now)
  const fill = card.querySelector(`#brickOrnFamily_${key}Fill`);
  fill.innerHTML = '';
  if (!pick || !isFillMotif(pick.motif)) return;
  for (const param of ['scale', 'border']) {
    const d = ORNAMENT_FILL_PARAMS[param];
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = UI_LABELS[d.labelKey];
    label.title = UI_LABELS[d.titleKey];
    label.style.cssText = 'font-weight:600; opacity:0.75; margin:4px 0;';
    const cap = param[0].toUpperCase() + param.slice(1);
    const { pair } = sliderPairRow({ label, id: `brickOrnFamily_${key}${cap}`, range: d, value: pick[param], suffix: d.suffix, title: UI_LABELS[d.titleKey],
      placeholder: d.placeholder, emptyIsNull: true, sliderRest: d.placeholder, onSet: (v) => setFrameOrnamentFill(key, param, v) });
    fill.append(label, pair);
  }
  attachNumberSteppers(document, fill);
}
/** Shows the Ornaments section while the frame lays a piece of any family, one line per family it lays (frameOrnamentRolesNow). */
export function syncFrameOrnamentsRow() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameOrnamentsRow') : null;
  const list = row && document.getElementById('brickFrameOrnamentsList');
  if (!row || !list) return;
  const { roles, laid } = frameOrnamentRolesNow();
  const shown = ORNAMENT_FAMILIES.filter((f) => Object.keys(roles).some((r) => ORNAMENT_ROLES[r] && ORNAMENT_ROLES[r].family === f.key));
  row.style.display = shown.length ? '' : 'none';
  // each shown family's card, in the table's order (kept across syncs); a family the frame no longer lays: its card goes
  for (const c of [...list.children]) if (!shown.some((f) => c.id === `brickOrnFamily_${f.key}`)) c.remove();
  for (const fam of shown) {
    const card = [...list.children].find((c) => c.id === `brickOrnFamily_${fam.key}`) || frameOrnamentCard(fam);
    list.appendChild(card); // (in order: an existing card moves to its place)
    syncFrameOrnamentLine(card, fam, roles, laid);
  }
}
/** Shows the Corners row while the frame has a corner that takes a stone (hidden, not greyed -- detection, never a guard: a
 *  board holding a pick on a frame with no corner keeps it, laid as no stone), and renders its tiles and rows. */
export function syncFrameQuoinRow() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameQuoinRow') : null;
  if (!row) return;
  const board = frameQuoinBoardNow();
  // no frame geometry to read (the editor not up yet): shown while the preset lays any band
  const takes = board ? board.slots.length > 0 : (FRAME_PRESETS[P.brickSettings.frameBandPreset] || []).length > 0;
  row.style.display = takes ? '' : 'none';
  if (!takes) return;
  renderFrameQuoinList(document.getElementById('brickFrameQuoinList'));
  renderFrameQuoinParams(document.getElementById('brickFrameQuoinParams'), board);
}

/** Fred 2026-12-27 ("In frame I'd want option to remove bottom edge of frame for a portal look"; Brick frame only): the
 *  Brick frame's Bottom edge -- off = the band ring open at the board's bottom edge, the side bands down to it and the wall
 *  reaching it (brickSettings.frameBottomEdge; editor-brick-tool.js frameBottomEdgeOf, core/bricks contour-bands.js
 *  openBottom). Shown while the preset lays bands or an arch (Fred 2026-12-27, "open the arch too": the arch's rings run
 *  down both sides to the edge, no sill -- arch-surround.js layArch opts.openBottom); None hides it. */
/** Fred 2026-12-27 ("Add sills as checkbox to portal"): a portal's sides end on a sill block at the bottom edge
 *  (brickSettings.frameSills; editor-brick-tool.js frameSillsOf). Read only while the bottom edge is off. */
export function setFrameSills(on, commit = 'generate') {
  P.brickSettings.frameSills = !!on;
  syncFrameBottomEdge();
  commitBrickSetting(commit);
}
export function setFrameBottomEdge(on, commit = 'generate') {
  P.brickSettings.frameBottomEdge = !!on;
  syncFrameBottomEdge();
  commitBrickSetting(commit);
}
function syncFrameBottomEdge() {
  const row = typeof document !== 'undefined' ? document.getElementById('brickFrameBottomEdgeRow') : null;
  if (!row) return;
  row.style.display = frameBandsOf(P.brickSettings).length || frameArchOf(P.brickSettings) ? '' : 'none';
  const on = frameBottomEdgeOf(P.brickSettings);
  // Fred 2026-12-27 ("Add sills as checkbox to portal"): the Sills box shows while the bottom edge is off
  const sills = document.getElementById('brickFrameSillsRow'), box = document.getElementById('brickFrameSills');
  if (sills) sills.style.display = on ? 'none' : '';
  if (box) box.checked = frameSillsOf(P.brickSettings);
  syncFrameSillSizeRow(!on && frameSillsOf(P.brickSettings));
  for (const [id, active] of [['brickFrameBottomEdge_on', on], ['brickFrameBottomEdge_off', !on]]) {
    const btn = document.getElementById(id);
    if (btn) { btn.classList.toggle('active', active); btn.setAttribute('aria-pressed', String(active)); }
  }
}

/** sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that"): the Sill size row -- shown only
 *  while Sills is on (`shown`); the slider's ends = editor-brick-tool.js frameSillRangeFor (one brick .. the laid band stack);
 *  the boxes show the board's value, else the default. Writes nothing (bindSlider writes brickSettings.frameSillSizeIn). */
function syncFrameSillSizeRow(shown) {
  const row = document.getElementById('brickFrameSillSizeRow');
  if (!row) return;
  row.style.display = shown ? '' : 'none';
  if (!shown) return;
  let laidStackIn = null;
  const now = _frameGeomNow();
  try { laidStackIn = now && now.geom ? frameLaidStackDepthFor(now.editor, P.brickSettings, now.geom) : null; } catch (_) { laidStackIn = null; }
  const range = frameSillRangeFor(P.brickSettings, laidStackIn);
  const value = String(frameSillSizeOf(P.brickSettings) || SILL_SIZE_DEFAULT);
  for (const id of ['brickFrameSillSizeSlider', 'brickFrameSillSize']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.min = String(range.min); el.max = String(range.max); el.step = String(range.step);
    if (document.activeElement !== el) el.value = value;
  }
}

/** frame-accent-lift (Fred 2026-12-29, "these should be considered accents, and adjustable") -> settings-overlap (Fred
 *  2026-12-29, "un seul accent lift pour tout"): the board's ONE ACCENT LIFT -- how far every accent stands above its plain
 *  bricks (brickSettings.accentLiftIn, inches, + raises, - sinks): the frame's raised pieces (the recessed ones mirror it,
 *  core/bricks/band-motif.js liftAccents), a raised panel's units, the Wall's / a band's / the strokes' accent bricks. A
 *  board-wide value, so its row is General's (Feature · Bricks, under the Height). In the laid key: a change re-lays the frame
 *  and re-masks. Typing is never clamped (the stepper's buttons stop at ACCENT_LEVEL_RANGE). */
export function setAccentLift(liftIn, commit = 'generate') {
  const v = Number(liftIn);
  if (liftIn === '' || liftIn == null || !Number.isFinite(v)) return;
  P.brickSettings.accentLiftIn = v;
  syncAccentLiftRow();
  commitBrickSetting(commit);
}
let _shownSunk = null; // the raised / sunk drawing the accent icons were last drawn with (syncAccentLiftRow redraws them on a sign change)
/** The Accent lift row: shown only while the board lays an accent (editor-brick-tool.js boardLaysAccents: the frame's relief
 *  pieces, the Wall's Raised pattern, a band's or the strokes' accent -- hidden, never greyed: a board keeps its value); the
 *  box shows the board's own value, else the step its relief rule lays today (accentLiftOf), so an untouched row reads where
 *  the accents stand and writes nothing. */
export function syncAccentLiftRow() {
  if (typeof document === 'undefined') return;
  // the accent icons follow the lift's sign (raised <-> sunk) whether or not this page has the row (an editor panel without it)
  const sunk = _accentSunk();
  if (_shownSunk !== null && sunk !== _shownSunk) { _shownSunk = sunk; renderAccentList(document.getElementById('brickAccentList')); renderElementAccentRows(); }
  _shownSunk = sunk;
  const row = document.getElementById('brickAccentLiftRow');
  if (!row) return;
  // corners-form-audit: the frame's accent read off its LAID pieces when the canvas has this session's lay (frameLaidAccentsOf)
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  row.style.display = boardLaysAccents(P.brickSettings, frameLaidAccentsOf(editor)) ? '' : 'none';
  const box = document.getElementById('brickAccentLift'), slider = document.getElementById('brickAccentLiftSlider');
  const shown = String(+accentLiftOf(P.brickSettings).liftIn.toFixed(6)); // the board's own value, else the rule's step (0.2 x Height)
  if (box) {
    box.min = String(ACCENT_LEVEL_RANGE.min); box.max = String(ACCENT_LEVEL_RANGE.max); box.step = String(ACCENT_LEVEL_RANGE.step);
    if (document.activeElement !== box) box.value = shown;
  }
  if (slider) {
    slider.min = String(ACCENT_LEVEL_RANGE.min); slider.max = String(ACCENT_LEVEL_RANGE.max);
    if (document.activeElement !== slider) slider.value = shown;
  }
}

/** F35 item 23: the frame's rock state -- every band of the current preset fieldstone (rock), or back to the
 *  preset's own patterns (the Set row does that, through selectSet). */
export function setFrameRock(rock, commit = 'generate') {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || [];
  P.brickSettings.frameBandPatterns = rock ? bands.map(() => 'fieldstone') : [];
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  syncFrameFanCentreRow();
  syncSetPicker();
  commitBrickSetting(commit);
}

/** F35 item 46: a course pattern picked on band `i`. The pattern implies the set, both ways, in one place: Fieldstone
 *  makes the whole frame rock (setFrameRock; its set is DERIVED, editor-brick-tool.js elementSetId -> the rock set),
 *  and a course pattern on a rock frame leaves rock first -- every band back to the preset's own, then band `i` --
 *  so the frame's own brick set (setIds.frame, never overwritten while rock; else the default Red Brick) is back. */
export function setFrameBandPattern(i, patternId, commit = 'generate') {
  if (isRockFrame(P.brickSettings)) P.brickSettings.frameBandPatterns = [];
  if (!P.brickSettings.frameBandPatterns) P.brickSettings.frameBandPatterns = [];
  P.brickSettings.frameBandPatterns[i] = patternId;
  syncFrameBandPatternButtons();
  syncFramePresetButtons(); // brick frame redo: the chip's name reads '<preset> - custom'
  syncFrameFanCentreRow();
  syncSetPicker();
  commitBrickSetting(commit);
}

/** What a new Frame band PRESET drops, declared once (Fred, item 33: "a pick is dropped on a preset change"):
 *  the corner pick (the preset starts on its OWN corner) and, F35 item 58 follow-up, the per-band accents (and
 *  with them their levels) -- they are stored by band NUMBER, so an old pick would land on the new preset's band.
 *  A pattern change on one band keeps that band's accent (setFrameBandPattern does not read this). */
// Brick frame redo (Fred 2026-12-26): + the bands' own style and courses (Edit bands) -- a "monk" on band 1 no longer lands on
// whatever preset is picked next (BRICK-FRAME-SPEC.md 4.8). A new pick only: a loaded board keeps every value it saved.
// ornamental tiles: a new preset lays its own ornament style (the Beveled preset is Beveled) -- the user's override goes with the pick
// Fred 2026-12-31 ("these presets are only the geometric layout of bricks"): a preset PICK resets only the band LAYOUT fields.
export const FRAME_PRESET_LAYOUT_RESETS = Object.freeze({ frameBandPatterns: () => [], frameBandRows: () => [], frameBandRidgeAngle: () => [] });
/** What a NEW BRICK BOARD starts without (layNewBrickBoard): the layout resets + the corner, accents and ornament picks. A preset pick
 *  no longer drops the latter (FRAME_PRESET_LAYOUT_RESETS only); accents stay keyed by band number, an absent band is just unused. */
export const FRAME_PRESET_DROPS = Object.freeze({ frameCorner: () => null, frameBandAccents: () => [], ...FRAME_PRESET_LAYOUT_RESETS,
  frameOrnamentProfile: () => null, frameOrnamentRelief: () => null });
/** What a preset pick must NOT move (Fred 2026-12-31): the element's EFFECTIVE value is written into the board's own override
 *  field BEFORE the switch, so the preset's own size / joint / colours (patternDefaultsOf) no longer show through. One row per
 *  value: the override map, and how to read the effective value under the current preset. Colours: see _frozenFrameColours. */
export const FRAME_PRESET_KEEPS = Object.freeze([
  { map: ELEMENT_LOOK_MAPS.size, read: (s) => elementSize(s, 'frame') },
  { map: ELEMENT_LOOK_MAPS.groutWidth, read: (s) => elementGroutWidth(s, 'frame') },
  { map: ELEMENT_LOOK_MAPS.groutDepth, read: (s) => elementGroutDepth(s, 'frame') },
  { map: ELEMENT_LOOK_MAPS.groutProfile, read: (s) => elementGroutProfile(s, 'frame') },
  { map: 'edgeByElement', read: (s) => elementEdgeRadius(s, 'frame') }, // the brick TOP's edge rounding: the one top value with its own override field (Fred 2026-12-31: the top is not part of the type)
]);
/** The colour roles either preset brings its own colours for (FRAME_PRESET_DEFAULTS), frozen at their effective value. */
function _frozenFrameColours(toId) {
  const roles = new Set([...Object.keys(patternDefaultsOf('frame', P.brickSettings.frameBandPreset).colours || {}), ...Object.keys(patternDefaultsOf('frame', toId).colours || {})]);
  if (!roles.size) return null;
  const pal = paletteOf(P.brickSettings, 'frame');
  const own = { ...((P.brickSettings.colourByElement || {}).frame || {}) };
  for (const r of roles) if (!own[r]) own[r] = pal[r];
  return own;
}
function _freezeFrameLook(toId) {
  const s = P.brickSettings, frozen = FRAME_PRESET_KEEPS.map((k) => [k.map, k.read(s)]), colours = _frozenFrameColours(toId);
  for (const [map, v] of frozen) s[map] = { ...(s[map] || {}), frame: (s[map] || {}).frame ?? v };
  if (colours) s.colourByElement = { ...(s.colourByElement || {}), frame: colours };
}

export function setFrameBandPreset(presetId, commit = 'generate') {
  const wasRock = isRockFrame(P.brickSettings);
  _freezeFrameLook(presetId); // size / joint / colours stay as they looked (FRAME_PRESET_KEEPS)
  P.brickSettings.frameBandPreset = presetId;
  for (const [key, fresh] of Object.entries(FRAME_PRESET_LAYOUT_RESETS)) P.brickSettings[key] = fresh();
  // Fred 2026-12-31: the Corners pick (frameQuoin, frameCorner) and a preset's defaultQuoin no longer move on a pick
  // an older board's L wrap (MIGRATIONS 'quoin-picker') belongs to the lay it saved: a new frame pick lays its stone as a new
  // board does (Fred 2026-12-28, option B: one stone over every band) -- this pick only, a load keeps it
  const q = P.brickSettings.frameQuoin;
  if (q && typeof q === 'object' && q.wrap === QUOIN_LEGACY_WRAP) { const { wrap: _legacy, ...rest } = q; P.brickSettings.frameQuoin = rest; }
  if (_accentClickArmed && _accentClickTarget.kind === 'frameBand') _disarmAccentClick(); // its band's pick is gone
  // a rock frame stays rock with another band count: every band of the new preset fieldstone
  if (wasRock) P.brickSettings.frameBandPatterns = (FRAME_PRESETS[presetId] || []).map(() => 'fieldstone');
  _typeFollowsPick('frame'); // brick type everywhere: a type this preset cannot lay its look with moves to its first
  syncFramePresetButtons();
  syncSetPicker(); // the Brick type row follows the preset (its types; None hides it)
  // F35 item 8: a different preset can have a different BAND COUNT, so the per-band pattern
  // picker is fully re-rendered here (not just re-synced) every time the preset changes.
  renderFrameBandPatternList(document.getElementById('brickFrameBandPatternList'));
  syncFrameBandPatternButtons();
  commitBrickSetting(commit);
}

export function syncFramePresetButtons() {
  // the picker's chips are its entries (+ an older preset's own): a preset change re-renders them and the options
  const container = typeof document !== 'undefined' ? document.getElementById('brickFramePresetList') : null;
  const want = framePickOf(P.brickSettings.frameBandPreset);
  const chipId = want.entry ? want.entry.id : P.brickSettings.frameBandPreset;
  if (container && (!document.getElementById(`brickFramePreset_${chipId}`) || container.dataset.preset !== P.brickSettings.frameBandPreset)) {
    container.dataset.preset = P.brickSettings.frameBandPreset;
    renderFramePresetList(container);
  } else if (container) {
    for (const b of container.querySelectorAll('[id^="brickFramePreset_"]')) b.classList.toggle('active', b.id === `brickFramePreset_${chipId}`);
    if (isIconGrid(container)) mountIconGrid(container); // a mounted grid refreshes its chip: the name follows an edit (custom)
  }
  syncFrameQuoinRow(); // the quoin system (Fred 2026-12-28): the Corners row follows the frame
  syncFrameOrnamentsRow(); // ornament-families (Fred 2026-12-31): the Ornaments lines follow the frame
  syncFrameBottomEdge(); // Fred 2026-12-27 (portal look)
  syncAccentLiftRow(); // settings-overlap: shown only while the board lays an accent (the frame's among them)
  syncFrameFanCentreRow();
  syncRusticRows(); // Fred 2026-12-28: Uneven lengths shows only on a preset that takes it
  syncQuickSettings();
}

/* Item 33's CORNERS row (renderFrameCornerList / setFrameCorner, the brickFrameCorner_* chips) is RETIRED (Fred
 * 2026-10-11: a preset bundles its corner -- the corner is the preset chip's own, library.js QUOIN_VARIANT_OF). */
/** The fan-centre row shows for a brick frame with bands (a rock frame is one fieldstone ring: no corner joints). */
function syncFrameFanCentreRow() {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || [];
  syncFrameFanCentreButtons(bands.length > 0 && !isRockFrame(P.brickSettings));
}
/** T86 item 16e: the Frame element's FAN CENTRE row -- one engine-drawn fan per FRAME_FAN_CENTRES entry (the name + what
 *  it does as the tooltip). The active one = frameFanCentreOf (the element's pick, else the Needle). */
function renderFrameFanCentreList(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const centre of FRAME_FAN_CENTRES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-accent-icon'; // the small icon button (as the Accent row)
    btn.id = `brickFrameFanCentre_${centre.id}`;
    btn.title = centre.title;
    btn.setAttribute('aria-label', centre.label);
    btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = fanCentreIconSvg(centre.id, 30) || centre.label;
    btn.addEventListener('click', () => setFrameFanCentre(centre.id));
    container.appendChild(btn);
  }
  syncFrameFanCentreRow();
}
/** Shown for a brick frame with bands (syncFrameFanCentreRow). */
function syncFrameFanCentreButtons(show) {
  for (const id of ['brickFrameFanCentreLabel', 'brickFrameFanCentreList']) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  }
  const active = frameFanCentreOf(P.brickSettings);
  for (const centre of FRAME_FAN_CENTRES) {
    document.getElementById(`brickFrameFanCentre_${centre.id}`)?.classList.toggle('active', centre.id === active);
  }
}
/** T86 item 16e: pick how the Frame's corner fans end -- re-lays at once (one undo step, like a corner pick). */
export function setFrameFanCentre(centreId, commit = 'generate') {
  if (!FRAME_FAN_CENTRES.some((c) => c.id === centreId)) return;
  P.brickSettings.frameFanCentre = centreId;
  syncFrameFanCentreRow();
  commitBrickSetting(commit);
}

/** Item 9: "Crumble frame too" -- on writes the amount the frame crumbles by (its own, else the declared default) so the
 *  slider shows what is laid; off drops nothing but the switch (the amount comes back with it). One undo step. */
export function setFrameCrumble(on, commit = 'generate') {
  P.brickSettings.suppressFrame = !!on;
  if (on) P.brickSettings.frameSuppression = frameSuppressionOf(P.brickSettings);
  syncFrameCrumble();
  commitBrickSetting(commit);
}
function syncFrameCrumble() {
  const box = document.getElementById('brickSuppressFrame');
  if (box) box.checked = !!P.brickSettings.suppressFrame;
  setPair('brickFrameSuppressionSlider', 'brickFrameSuppression', frameSuppressionOf(P.brickSettings));
}

/** Item 9: the Window surround rows -- the Frame's own preset list (its empty 'none' preset = no surround) and icons,
 *  then the corners (SURROUND_CORNER_LIST, the Frame's own corner icons). Shown while the frame's inset window is on,
 *  else the hint. */
const SURROUND_CHOICES = () => FRAME_PRESET_LIST;
function _iconButton(id, label, title, svg, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cad-btn brick-accent-icon'; // the same small icon button as the Frame's preset / corner rows
  btn.id = id;
  btn.title = title;
  btn.setAttribute('aria-label', label);
  btn.style.cssText = 'padding:1px; min-width:0; height:auto; line-height:0;';
  btn.innerHTML = svg || label;
  btn.addEventListener('click', onClick);
  return btn;
}
function renderWindowSurround() {
  const presets = document.getElementById('brickSurroundPresetList');
  const corners = document.getElementById('brickSurroundCornerList');
  if (presets) {
    presets.innerHTML = '';
    // Fred 2026-10-10: "Same as frame" first -- the surround lays the Frame's own bands + corner (SURROUND_FOLLOW)
    presets.appendChild(_iconButton(`brickSurroundPreset_${SURROUND_FOLLOW}`, 'Same as frame', "Same as frame: the window's surround lays the Frame's own bands and corner",
      '<span style="font-size:11px; line-height:30px; padding:0 6px;">Same as frame</span>', () => setWindowSurround({ preset: SURROUND_FOLLOW })));
    for (const c of SURROUND_CHOICES()) {
      presets.appendChild(_iconButton(`brickSurroundPreset_${c.id}`, c.label, c.id === SURROUND_NONE ? 'No surround' : c.label, framePresetIconSvg(c.id, 30),
        () => setWindowSurround({ preset: c.id })));
    }
  }
  if (corners) {
    corners.innerHTML = '';
    for (const c of SURROUND_CORNER_LIST) {
      corners.appendChild(_iconButton(`brickSurroundCorner_${c.id}`, c.label, c.title, frameCornerIconSvg(c.id, 30),
        () => setWindowSurround({ corner: c.id })));
    }
  }
  syncWindowSurround();
}
function syncWindowSurround() {
  const on = !!(getFrameRecord().insetWindow && getFrameRecord().insetWindow.enabled);
  const show = (id, v) => { const el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; };
  show('brickSurroundHint', !on);
  show('brickSurroundRows', on);
  const w = windowSurroundOf(P.brickSettings);
  show('brickSurroundCornerLabel', w.preset !== SURROUND_NONE);
  show('brickSurroundCornerList', w.preset !== SURROUND_NONE);
  document.getElementById(`brickSurroundPreset_${SURROUND_FOLLOW}`)?.classList.toggle('active', !!w.follows);
  for (const c of SURROUND_CHOICES()) document.getElementById(`brickSurroundPreset_${c.id}`)?.classList.toggle('active', !w.follows && c.id === w.preset);
  for (const c of SURROUND_CORNER_LIST) document.getElementById(`brickSurroundCorner_${c.id}`)?.classList.toggle('active', c.id === w.corner);
}
/** Item 9: a surround pick (`patch`: preset and/or corner) -- re-lays at once, one undo step. */
export function setWindowSurround(patch, commit = 'generate') {
  // "Same as frame" stores just that; any other pick stores an explicit preset + corner (a corner picked while following
  // keeps the frame's preset it was showing, now its own)
  const cur = windowSurroundOf(P.brickSettings);
  P.brickSettings.windowSurround = patch.preset === SURROUND_FOLLOW ? { preset: SURROUND_FOLLOW } : { preset: cur.preset, corner: cur.corner, ...patch };
  syncWindowSurround();
  commitBrickSetting(commit);
}

/** T86 item 7 (Fred: "a brush line can have a few brick patterns, maybe 2 and 3 bricks wide") --
 *  same button-list precedent as `renderFramePresetList` above, reading/writing
 *  `P.brickSettings.brushBandPreset` instead. A deliberately small, named list (not a per-band
 *  picker like Frame's own item 8 -- Fred asked for a FEW whole combinations, not band-by-band
 *  customization of a thin stroke). */
function renderBrushPresetList(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const preset of BRUSH_PRESET_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn';
    btn.id = `brickBrushPreset_${preset.id}`;
    btn.textContent = preset.label;
    btn.style.cssText = 'height:auto; min-height:22px; white-space:normal; line-height:1.25; padding:3px 6px;'; // audit v3 #2
    btn.addEventListener('click', () => {
      P.brickSettings.brushBandPreset = preset.id;
      // audit bug 2: the courses the pick names (its declared `stripes`) -- a preset's band width alone snapped 1- and
      // 2-wide to the same one course at the Brush's 1.25 in default; a multi-band preset's bands are its own (no Stripes)
      if (preset.stripes) P.brickSettings[BRUSH_STRIPES.key] = preset.stripes; else delete P.brickSettings[BRUSH_STRIPES.key];
      syncBrushPresetButtons();
      commitBrickSetting('settings');
    });
    container.appendChild(btn);
  }
  mountIconGrid(container, { label: 'Brush preset', ids: { chip: 'brickBrushPresetChip' } }); // Fred: one chip + its name, tap opens the grid
}

function syncBrushPresetButtons() {
  for (const preset of BRUSH_PRESET_LIST) {
    document.getElementById(`brickBrushPreset_${preset.id}`)?.classList.toggle('active', preset.id === P.brickSettings.brushBandPreset);
  }
  syncBrushStripes(); // the Stripes a preset lays (one band: its own courses; several: inert)
}

/** F35 item 7 (advisor-approved proposal): the Wall pattern picker -- every BRICK_PATTERNS key
 *  (library.js) that applies to a whole-fill Wall pattern, text-button list (same precedent as
 *  FRAME_PRESET_LIST above; a real graphical thumbnail-per-pattern is a declared, not-yet-built
 *  follow-up -- see editor-brick-tool.js's own STYLE_CYCLE comment for the SAME "no thumbnail
 *  rendering exists in this codebase yet" gap already flagged for Stripe). Reads the table's own
 *  keys directly rather than a second, hand-maintained list, so a pattern added to BRICK_PATTERNS
 *  later needs no change here. */
const WALL_PATTERN_LABELS = {
  none: 'None', stretcher: 'Stretcher', stack: 'Stack', soldier: 'Soldier', header: 'Header',
  flemish: 'Flemish', english: 'English bond', monk: 'Monk bond', herringbone: 'Herringbone', double_herringbone: 'Double herringbone',
  basketweave: 'Basketweave', windmill: 'Windmill pavers',
  // F35 item 13: the sheet's own names
  stacked_horizontal: 'Stacked horizontal', chevron: 'Chevron', stacked_variation: 'Stacked variation',
  basketweave_variation: 'Basketweave variation', basketweave_stacked: 'Basketweave + stacked',
  // F35 item 14: the tiles (named by what the sheet draws; the sheet has no captions)
  square_grid: 'Square grid', square_diamond: 'Square + diamond inserts', octagon_square: 'Octagon + small square',
  hexagon: 'Hexagon', lozenge: 'Lozenge', framed_square: 'Framed square',
  fieldstone: 'Fieldstone', coursed_rubble: 'Coursed rubble', coursed_ashlar: 'Rough ashlar',
  concentric: 'Concentric', // Fred 2026-12-28: rings round the wood frame's shape + a running-bond centre panel
  banded_running: 'Banded running bond', european_fan: 'European fan', // Wall presets (Fred 2026-12-28)
};
// item 23: what a ROCK wall becomes when a brick set is picked for it
const DEFAULT_WALL_PATTERN = 'stretcher';
const WALL_PATTERN_LIST = Object.keys(BRICK_PATTERNS).map((id) => ({ id, label: WALL_PATTERN_LABELS[id] || id }));

/** F35 item 13 (Fred's sheets: "group the picker into families"): the Wall pattern picker's FAMILIES, in
 *  order. Any BRICK_PATTERNS key not listed lands in the last family ('More'), so a new pattern is never
 *  lost from the picker. Combinations / Tiles join here as their patterns land. Since the flattening the picker
 *  shows no family headings: this table is the ORDER (and the place a new family is declared). */
const WALL_PATTERN_FAMILIES = [
  { id: 'bonds', label: 'Bonds', patterns: ['none', 'stretcher', 'banded_running', 'stack', 'soldier', 'header', 'flemish', 'english', 'monk', 'stacked_horizontal', 'stacked_variation', 'concentric'] },
  { id: 'herringbone', label: 'Herringbone', patterns: ['herringbone', 'chevron', 'double_herringbone'] },
  { id: 'basketweave', label: 'Basketweave', patterns: ['basketweave', 'basketweave_variation', 'basketweave_stacked', 'windmill'] },
  { id: 'fieldstone', label: 'Fieldstone', patterns: ['fieldstone'] },
  // F35 item 14: every BRICK_PATTERNS entry declaring `family: 'tiles'` lands here, under its own heading
  { id: 'tiles', label: 'Tiles', heading: true, patterns: [] },
  { id: 'more', label: 'More', patterns: [] },
];
function wallPatternFamilies() {
  // a pattern entry may declare its own family (F35 item 14: `family: 'tiles'`)
  const byFamily = (fid) => WALL_PATTERN_LIST.map((p) => p.id).filter((id) => BRICK_PATTERNS[id] && BRICK_PATTERNS[id].family === fid);
  const listed = new Set(WALL_PATTERN_FAMILIES.flatMap((f) => [...f.patterns, ...byFamily(f.id)]));
  const extra = WALL_PATTERN_LIST.map((p) => p.id).filter((id) => !listed.has(id));
  return WALL_PATTERN_FAMILIES
    .map((f) => ({ ...f, patterns: [...f.patterns, ...byFamily(f.id), ...(f.id === 'more' ? extra : [])].filter((id) => BRICK_PATTERNS[id]) }))
    .filter((f) => f.patterns.length);
}
const _patternLabel = (id) => WALL_PATTERN_LABELS[id] || id;

export function renderWallPatternList(container) {
  if (!container) return;
  container.innerHTML = '';
  // F35 item 13: an engine-drawn ICON grid, icons only (the name is the tooltip). Flattened (advisor): ONE grid
  // in the declared family ORDER (WALL_PATTERN_FAMILIES), no family sub-headings.
  container.classList.add('brick-pattern-mosaic');
  for (const fam of wallPatternFamilies()) for (const id of fam.patterns) {
    if (fam.heading && id === fam.patterns[0]) { // F35 item 14: a family that declares a heading starts a labelled row
      const h = document.createElement('div');
      h.className = 'brick-pattern-family-heading';
      h.id = `brickPatternFamily_${fam.id}`;
      h.textContent = fam.label;
      h.style.cssText = 'flex:0 0 100%; font-size:11px; opacity:0.65; margin:4px 0 2px;';
      container.appendChild(h);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-pattern-icon' + (id === P.brickSettings.pattern ? ' active' : '');
    btn.id = `brickPattern_${id}`;
    btn.title = _patternLabel(id);
    btn.setAttribute('aria-label', _patternLabel(id));
    btn.style.cssText = 'padding:2px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = wallPatternIconSvg(id) || _patternLabel(id);
    btn.addEventListener('click', () => setWallPattern(id));
    container.appendChild(btn);
  }
  // item 31d: each SAVED custom pattern is a pattern of its own here (its icon drawn on its bond with its accents)
  for (const u of _userPatterns()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cad-btn brick-pattern-icon brick-user-pattern';
    btn.id = _userPatternButtonId(u);
    btn.title = u.label;
    btn.setAttribute('aria-label', u.label);
    btn.style.cssText = 'padding:2px; min-width:0; height:auto; line-height:0;';
    btn.innerHTML = accentIconSvg(accentOfUserPattern(u), 26, { sunk: u.level < 0, bond: u.bond.builtin }) || u.label;
    btn.addEventListener('click', () => applyUserPattern(u.id));
    container.appendChild(btn);
  }
  // Fred: one chip + its name, tap opens the grid (main/icon-select.js -- the one picker system)
  mountIconGrid(container, { label: 'Wall pattern', preferActive: '.brick-user-pattern',
    ids: { wrap: 'brickPatternTriggerWrap', chip: 'brickPatternTrigger', name: 'brickPatternTriggerName' } });
}

export function setWallPattern(patternId, commit = 'generate') {
  // item 31 (Fred: "pattern and raised data can conflict"): a custom tile's marks belong to ITS bond -- picking
  // another bond drops them; a periodic preset stays (it is re-applied on the new bond)
  const a = _accent();
  if (a.preset === ACCENT_TILE.id && a.tile && a.tile.base !== patternId) {
    P.brickSettings.accent = { ...a, preset: 'none', tile: undefined };
    if (_builder.open) _builder.open = false;
    renderPatternBuilder();
  }
  const allowed = accentPresetsForPattern(patternId).map((p) => p.id);
  const isPeriodic = ACCENT_PRESETS.some((p) => p.id === a.preset);
  if (a.preset && a.preset !== 'none' && a.preset !== ACCENT_CUSTOM.id && a.preset !== ACCENT_TILE.id) {
    if (!allowed.includes(a.preset) && !isPeriodic) {
      P.brickSettings.accent = { ...a, preset: 'none' };
    }
  }
  P.brickSettings.pattern = patternId;
  _typeFollowsPick('wall'); // brick type everywhere: a type this pattern cannot lay moves to its first
  renderAccentList(document.getElementById('brickAccentList'));
  syncAccentControls();
  syncWallPatternButtons();
  syncSetPicker(); // item 23: Fieldstone makes the wall rock (no brick set active), another pattern gives it back
  commitBrickSetting(commit);
}

function syncWallPatternButtons() {
  for (const pattern of WALL_PATTERN_LIST) {
    document.getElementById(`brickPattern_${pattern.id}`)?.classList.toggle('active', pattern.id === P.brickSettings.pattern);
  }
  // the Wall pattern chip (its tooltip, its name) refreshes NOW from the active tile -- not only through its grid's
  // MutationObserver, which missed a change at times (brick-polish item 12: the chip kept "Stretcher" with Herringbone set)
  const grid = document.getElementById('brickPatternList');
  if (isIconGrid(grid)) mountIconGrid(grid); // (an already-mounted grid: mountIconGrid only refreshes it)
  _syncLayWarnings(); // item 1: Pattern None says the wall is off (a `live` note), at once
  syncQuickSettings();
  syncLargeStonesRow();
  syncRusticRows();
  renderPatternParams();
  renderWallRotation();
  syncSetButtons(); // brick type everywhere: the Brick type row follows the pattern (its types; None hides it)
}

/** F35 item 13: the Wall pattern's ROTATION, declared: the chips the Wall section offers (degrees), 0 = as laid. */
export const WALL_ROTATIONS = Object.freeze([0, 45, 90]);
function renderWallRotation() {
  const row = document.getElementById('brickWallRotationRow');
  if (!row) return;
  row.style.display = _hiddenUntilMet('brickWallRotationRow') ? 'none' : 'flex';
  row.innerHTML = '';
  const label = document.createElement('span');
  label.textContent = 'Rotation';
  label.style.cssText = 'font-size:11px; opacity:0.65; width:70px;';
  row.appendChild(label);
  const current = Number(P.brickSettings.wallRotationDeg) || 0;
  for (const deg of WALL_ROTATIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cad-btn' + (deg === current ? ' active' : '');
    b.id = `brickWallRotation_${deg}`;
    b.textContent = `${deg}\u00b0`;
    b.title = deg ? `Turn the wall pattern ${deg}\u00b0` : 'The wall pattern as laid (not turned)';
    b.style.cssText = 'flex:0 0 auto; min-width:0; width:auto; padding:2px 10px;';
    b.addEventListener('click', () => setWallRotation(deg));
    row.appendChild(b);
  }
  paintBrickRowIcons(document);
}
/** F35 item 13: turn the Wall pattern (a WALL_ROTATIONS angle) -- re-lays at once. */
export function setWallRotation(deg, commit = 'generate') {
  if (!WALL_ROTATIONS.includes(deg)) return;
  P.brickSettings.wallRotationDeg = deg;
  renderWallRotation();
  commitBrickSetting(commit);
}

/** F35 item 14: the active Wall pattern's declared params (BRICK_PATTERNS[id].params) as chip rows under the grid --
 *  one chip per declared option, the user's pick (else the default) active. Hidden for a pattern with none. */
function renderPatternParams() {
  const grid = document.getElementById('brickPatternList');
  if (!grid || !grid.parentNode) return;
  let row = document.getElementById('brickPatternParams');
  if (!row) {
    row = document.createElement('div');
    row.id = 'brickPatternParams';
    row.style.cssText = 'margin:4px 0 8px;';
    grid.parentNode.insertBefore(row, grid.nextSibling);
  }
  row.innerHTML = '';
  const id = P.brickSettings.pattern;
  const def = BRICK_PATTERNS[id];
  const params = Object.entries((def && def.params) || {}).filter(([, p]) => p && Array.isArray(p.options));
  row.style.display = params.length ? '' : 'none';
  const current = patternParamsFor(P.brickSettings, id);
  for (const [key, p] of params) row.appendChild(paramChipLine('brickPatternParam', key, p, current[key], (v) => setPatternParam(id, key, v)));
}
/** One declared param as a chip line (its label, one chip per option, `value` active) -- the ONE builder of the pattern
 *  params (above) and the accent options (renderAccentOptions): `p` = { label, options, labels? }; chip ids
 *  <prefix>_<key>_<i>. A chip's text = its declared label, else S / M / L, else the value. */
function paramChipLine(prefix, key, p, value, onPick) {
  const line = document.createElement('div');
  line.style.cssText = `display:flex; gap:4px; align-items:center; flex-wrap:${p.labels ? 'wrap' : 'nowrap'}; margin-bottom:4px;`;
  const label = document.createElement('span');
  label.textContent = p.label || key;
  label.style.cssText = 'font-size:11px; opacity:0.65; width:70px;';
  line.appendChild(label);
  p.options.forEach((v, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cad-btn' + (v === value ? ' active' : '');
    b.id = `${prefix}_${key}_${i}`;
    b.textContent = (p.labels && p.labels[i]) || ['S', 'M', 'L'][i] || String(v);
    b.style.cssText = 'flex:0 0 auto; min-width:0; width:auto; padding:2px 10px;';
    b.title = `${p.label || key}: ${v}`;
    b.addEventListener('click', () => onPick(v));
    line.appendChild(b);
  });
  return line;
}

/** Wall presets (Fred 2026-12-28): the active Wall accent preset's declared OPTIONS (brick-accents.js `options`, e.g. the
 *  Zigzag band's height) as chip lines in #brickAccentOptionsRow -- hidden for a preset with none. */
export function renderAccentOptions() {
  const row = document.getElementById('brickAccentOptionsRow');
  if (!row) return;
  row.innerHTML = '';
  const a = _accent();
  const preset = typeof a.preset === 'string' ? accentPresetById(a.preset) : null;
  const options = Object.entries((preset && preset.options) || {}).filter(([, p]) => p && Array.isArray(p.options));
  row.style.display = options.length ? '' : 'none';
  const current = accentOptionValues(a, preset);
  for (const [key, p] of options) row.appendChild(paramChipLine('brickAccentOption', key, p, current[key], (v) => setAccentOption(key, v)));
}
/** Pick a declared option of the active Wall accent preset (kept per preset in accent.params) -- a re-mask, like the level;
 *  a re-lay when the lay reads it (a panel preset's: _cutsKey). */
export function setAccentOption(key, value, commit = 'surface') {
  const a = _accent();
  const preset = typeof a.preset === 'string' ? accentPresetById(a.preset) : null;
  const decl = preset && preset.options && preset.options[key];
  if (!decl || !decl.options.includes(value)) return;
  const params = a.params || {};
  const before = _cutsKey(); // diamond-band: an option the lay reads (a panel preset's) re-lays the wall
  P.brickSettings.accent = { ...a, params: { ...params, [preset.id]: { ...(params[preset.id] || {}), [key]: value } } };
  _accentChanged(commit, before);
}
/** F35 item 14: pick a pattern param (kept per pattern) -- re-lays at once. */
export function setPatternParam(patternId, key, value, commit = 'generate') {
  const all = P.brickSettings.patternParams || {};
  P.brickSettings.patternParams = { ...all, [patternId]: { ...(all[patternId] || {}), [key]: value } };
  renderPatternParams();
  commitBrickSetting(commit);
}

/** F35 item 8: the per-band pattern picker -- one row per band in the CURRENT frameBandPreset, each
 *  offering every BRICK_PATTERNS key (the same table/labels the Wall picker above reads). 'tile2d'
 *  entries (herringbone/basketweave) are disabled here -- bricks must never stretch around a curve,
 *  and tile2d-on-a-curve is still an open design (library.js's own BRICK_PATTERNS header names it
 *  that way; `bricksContourBands`, T86 item 2, only ever handles 'course'/'course-alternating' kinds).
 *  Fully re-rendered (not just re-synced) whenever the band PRESET changes, since a different preset
 *  can have a different band COUNT. */
function renderFrameBandPatternList(container) {
  if (!container) return;
  container.innerHTML = '';
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || FRAME_PRESETS.single_soldier;
  // Audit K2: a preset with no bands (None) has no band rows -- its heading goes too.
  const show = bands.length > 0;
  const heading = document.getElementById('brickFrameBandPatternLabel');
  if (heading) heading.style.display = show ? '' : 'none';
  container.style.display = show ? '' : 'none';
  // F35 item 46 (Fred: "these can't be changed back after clicking"): a band row ALWAYS lists every pattern a band can
  // lay, whatever the frame's set -- item 23 listed only Fieldstone on a rock frame, and the user was trapped there.
  // What a pick does to the set is setFrameBandPattern's rule below.
  // A band the last lay dropped to fit the board (bandsReduced.kept) is HIDDEN -- its pattern row and its accent block (Fred
  // 2026-10-10: "unused band should just be hidden"; it was greyed, F35 item 35). The Frame note still says "Bands reduced
  // to fit the board: N of M laid"; the band comes back when a lay fits it again (this list re-renders on every lay's note).
  // Not the preset chips' rule ("grey + explain", a corner that cuts nothing here): that one stays.
  const keptBands = _bandsReduced ? _bandsReduced.kept : bands.length;
  const overrides = P.brickSettings.frameBandPatterns || [];
  bands.forEach((band, i) => {
    if (i >= keptBands) return;
    const active = overrides[i] || band.pattern || 'stretcher';
    const row = document.createElement('div');
    // flex-wrap (brick frame redo): the courses stepper drops under the pattern on a narrow card, never off its edge
    row.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin-bottom:4px; align-items:center;';
    const label = document.createElement('span');
    label.textContent = `Band ${i + 1}`;
    label.style.cssText = 'font-size:11px; font-weight:600; opacity:0.75; width:44px; flex:0 0 auto;';
    row.appendChild(label);

    const sel = document.createElement('select');
    sel.id = `brickFrameBandPatternSelect_${i}`;
    for (const pattern of WALL_PATTERN_LIST) {
      const def = BRICK_PATTERNS[pattern.id];
      if (!bandCanLay(def)) continue;
      const opt = document.createElement('option');
      opt.value = pattern.id;
      opt.textContent = pattern.label;
      sel.appendChild(opt);
    }
    sel.value = active;
    sel.setAttribute(BRICK_SETTING_ATTR, `frameBandPatterns.${i}`); // Easy's "N changed" (BRICK_SETTING_OF)
    sel.addEventListener('change', () => {
      const def = BRICK_PATTERNS[sel.value];
      if (def && def.bandCapable) {
        setFrameRock(true);
      } else {
        setFrameBandPattern(i, sel.value);
      }
    });
    row.appendChild(sel);

    const wrap = mountIconSelect(sel, {
      label: `Band ${i + 1}`,
      iconFor: (v) => wallPatternIconSvg(v, 22),
      optionId: (v) => `brickFrameBandPattern_${i}_${v}`,
      pickSame: true, // PICKER_TILE's size (the advisor: the frame bands get the bigger tiles too)
    });
    if (wrap) {
      const trigger = wrap.querySelector('.icon-select-button');
      if (trigger) trigger.classList.add('active');
    }
    // Brick frame redo (Fred 2026-12-26, Edit bands): the band's COURSES (brickSettings.frameBandRows[i]) -- a whole
    // number, its own laid count until changed (editor-brick-tool.js frameBandRowsShown). An area band (fieldstone) has none.
    if (!(BRICK_PATTERNS[active] && BRICK_PATTERNS[active].bandCapable)) {
      const rows = document.createElement('input');
      rows.type = 'number'; rows.id = `brickFrameBandRows_${i}`; rows.min = '1'; rows.step = '1';
      rows.title = `Band ${i + 1}: courses`; rows.setAttribute('aria-label', `Band ${i + 1} courses`);
      rows.value = String(frameBandRowsShown(P.brickSettings, i) || 1);
      rows.style.cssText = 'width:44px; min-height:28px;';
      rows.addEventListener('change', () => setFrameBandRows(i, rows.value));
      rows.setAttribute(BRICK_SETTING_ATTR, `frameBandRows.${i}`);
      const box = document.createElement('div');
      box.className = 'cad-stepper';
      box.style.cssText = 'flex:0 0 auto; width:96px;';
      box.appendChild(rows);
      row.appendChild(box);
    }

    container.appendChild(row);
    // brick-turned-units: a turned band (BAND_MOTIFS dogtooth) -- its Ridge angle (frameBandRidgeAngle[i])
    if (band.motif && BAND_MOTIFS[band.motif] && BAND_MOTIFS[band.motif].top === 'turned') {
      const own = Array.isArray(P.brickSettings.frameBandRidgeAngle) ? P.brickSettings.frameBandRidgeAngle[i] : null;
      const ridge = ridgeAngleRow(`brickFrameBandRidge_${i}`, own, (v) => setFrameBandRidgeAngle(i, v), `Band ${i + 1}: ${TOP_PROFILES.turned.ridgeAngle.label.toLowerCase()}`);
      ridge.setAttribute(BRICK_SETTING_ATTR, `frameBandRidgeAngle.${i}`);
      container.appendChild(ridge);
    }
    renderAccentRowFor(container, { kind: 'frameBand', band: i }, 16); // per-band accent (advisor)
  });
  if (typeof document !== 'undefined') attachNumberSteppers(document, container); // the courses' [-] [+] (main/stepper-steps.js, the one stepper)
}

/** Brick frame redo (Fred 2026-12-26, Edit bands): band `i`'s courses -- a whole number >= 1 written to frameBandRows[i]
 *  (the chip then reads "<preset> · custom"); a new preset pick drops them (FRAME_PRESET_DROPS). One re-lay, one undo step. */
export function setFrameBandRows(i, value, commit = 'generate') {
  const v = Math.round(Number(value));
  if (!(v >= 1)) { syncFrameBandPatternButtons(); return; }
  if (!Array.isArray(P.brickSettings.frameBandRows)) P.brickSettings.frameBandRows = [];
  P.brickSettings.frameBandRows[i] = v;
  syncFramePresetButtons();
  commitBrickSetting(commit);
}

/** brick-turned-units: band `i`'s ridge angle (a turned band) -- frameBandRidgeAngle[i] (editor-brick-tool.js frameBandsOf);
 *  a new preset pick drops it (FRAME_PRESET_DROPS). One re-lay, one undo step. */
export function setFrameBandRidgeAngle(i, deg, commit = 'generate') {
  const v = Number(deg);
  if (!Number.isFinite(v)) return;
  if (!Array.isArray(P.brickSettings.frameBandRidgeAngle)) P.brickSettings.frameBandRidgeAngle = [];
  P.brickSettings.frameBandRidgeAngle[i] = v;
  commitBrickSetting(commit);
}

/** What a Frame BAND can lay: a course pattern (a run of bricks along the band) or an entry declaring `bandCapable`
 *  (fieldstone). Tiles, the sheet's 2D weaves and 'none' are Wall-only, so a band row does not list them. */
export const bandCanLay = (def) => !!def && (def.kind === 'course' || def.kind === 'course-alternating' || !!def.bandCapable);

function syncFrameBandPatternButtons() {
  const bands = FRAME_PRESETS[P.brickSettings.frameBandPreset] || FRAME_PRESETS.single_soldier;
  const overrides = P.brickSettings.frameBandPatterns || [];
  bands.forEach((band, i) => {
    const active = overrides[i] || band.pattern || 'stretcher';
    const sel = document.getElementById(`brickFrameBandPatternSelect_${i}`);
    if (sel) {
      if (sel.value !== active) sel.value = active;
      refreshIconSelect(sel);
    }
    for (const pattern of WALL_PATTERN_LIST) {
      document.getElementById(`brickFrameBandPattern_${i}_${pattern.id}`)?.classList.toggle('active', pattern.id === active);
    }
  });
}

/** Brush arms interactive stroke drawing (editor._currentMode =
 *  'brickBrush', editor-interaction.js's own mode dispatch); Wall/Frame are
 *  immediate button-driven actions -- there's no "mode" to arm for them, so
 *  selecting them just runs the tool right away and leaves the editor's own
 *  mode untouched (whatever the user was already doing, e.g. Select, stays
 *  active -- Wall/Frame don't need to claim the pointer). */
/** F35 item 22 slice 1 step 4: an element tool's sub-tools. Select = click a brick: its element is selected (an
 *  outline on its bricks) and the section edits only that element; nothing selected = the section shows the
 *  settings the next element gets; Esc deselects. Area = paint a wall area (slice 2) -- hidden until the engine
 *  lists 'wallRegion' (brick-control-requires.js). `mode` = the editor mode it arms. */
export const BRICK_SUB_TOOLS = Object.freeze({
  // F35 item 36: a brush draws strokes (its own mode, armed on picking it) or selects one
  draw: { label: 'Draw', mode: 'brickBrush', title: 'Drag a stroke on the canvas to lay bricks along it.' },
  select: { label: 'Select', mode: 'brickElementSelect',
    title: 'Click a brick: its element is selected and this section edits only it. Esc deselects.' },
  // Fred 2026-10-11: Heights = pick Wall / Frame bricks (tap, or drag a box) and Raise / Lower them (core/bricks/height-records.js)
  heights: { label: 'Heights', mode: 'brickHeightPick',
    title: 'Tap bricks to pick them (tap again to unpick), or drag a box around them; then Raise or Lower the picked bricks.' },
  // Fred 2026-10-18 (mid-course blocks, core/bricks/frame-blocks.js): tap the Frame's run to place a block, tap a block to take it away
  blocks: { label: 'Blocks', mode: 'brickBlocks',
    title: 'Tap the frame\'s run where a block should go: it snaps to whole bricks, 1.1 in square, and clears what is under it. Tap a block to take it away.' },
  // brick regions (Fred 2026-12-25): the Custom accent's click mode is a Wall TOOL now (it was a button in the Accent section)
  pick: { label: UI_LABELS.pickAccentBricks, mode: 'brickAccentClick', // owner 2026-12-28 (naming): was 'Pick bricks'
    title: 'Pick accent bricks: tap Wall bricks on the canvas to raise one, tap it again to lower it (the Accent becomes Custom).' },
  // Fred 2026-12-28: Remove = tap a Wall / Brick frame / Strokes brick to take it out, tap a removed spot to put it back
  remove: { label: 'Remove', mode: 'brickRemove',
    title: 'Tap a brick to remove it (the spot carves as bare ground); tap a removed spot to put the brick back.' },
  area: { label: 'Area', mode: 'brickWallArea',
    title: 'Paint an area: it fills with this wall -- once an area is painted, only painted areas get bricks. A stroke adds to the selected area; with none selected it starts a new one.' },
});
/** F35 item 22 slice 2: the Area brush's widths (inches), declared; P.brickSettings.wallAreaWidthIn. */
export const WALL_AREA_WIDTHS = Object.freeze([0.5, 1, 2]);
const _isArea = (editor, id) => !!id && wallAreaRecords(editor).some((a) => a.id === id);
/** The Area row (width chips + Clear areas): shown with the Area sub-tool only (and while the engine reads
 *  wallRegion). */
/** Item 68 (the editor audit, advisor): with painted areas and none selected, a Wall pattern / rotation pick changes no
 *  area (each keeps its own settings, slice 2) -- it applies to the next area painted. Said, never silent: this line in
 *  the Wall section while areas exist and none is selected. */
export const WALL_AREA_HINT = 'Select an area to change its pattern; new areas use this pattern.';
function syncWallAreaHint() {
  const el = typeof document !== 'undefined' ? document.getElementById('brickWallAreaHint') : null;
  if (!el) return;
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const on = !!editor && wallAreaRecords(editor).length > 0 && !editor._brickWallAreaId;
  el.textContent = on ? WALL_AREA_HINT : '';
  el.style.display = on ? '' : 'none';
}

function renderWallAreaRow() {
  syncWallAreaHint();
  const row = typeof document !== 'undefined' ? document.getElementById('brickWallAreaRow') : null;
  if (!row) return;
  const on = _activeTool === 'wall' && _subTool === 'area' && !_hiddenUntilMet('brickWallAreaRow');
  row.style.display = on ? 'flex' : 'none';
  row.innerHTML = '';
  const label = document.createElement('span');
  label.textContent = 'Width';
  label.style.cssText = 'font-size:11px; opacity:0.65; margin-right:2px;';
  row.appendChild(label);
  const current = Number(P.brickSettings.wallAreaWidthIn) || 1;
  for (const w of WALL_AREA_WIDTHS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cad-btn' + (w === current ? ' active' : '');
    b.id = `brickWallAreaWidth_${String(w).replace('.', '_')}`;
    b.textContent = `${w} in`;
    b.title = `Paint ${w} in wide`;
    b.style.cssText = 'flex:0 0 auto; min-width:0; width:auto; padding:2px 5px;';
    b.addEventListener('click', () => setWallAreaWidth(w));
    row.appendChild(b);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'cad-btn';
  clear.id = 'brickWallAreasClear';
  clear.textContent = 'Clear areas';
  clear.title = 'Remove every painted area: the wall fills the whole frame again';
  clear.style.cssText = 'flex:1 0 100%; min-width:0; padding:2px 8px;'; // its own line
  clear.addEventListener('click', () => clearAllWallAreas());
  row.appendChild(clear);
}
/** The Area brush width (a WALL_AREA_WIDTHS value) -- for the next strokes; nothing re-lays. Fred 2026-10-09 (seat D's
 *  undo map: the pick was no step, so undoing a painted area also reverted the width): a CHANGED width is an undo step of
 *  its own -- the 'settings' commit, like every next-stroke setting (item 68) and Art's (74d). */
export function setWallAreaWidth(w) {
  if (!WALL_AREA_WIDTHS.includes(w)) return;
  const changed = P.brickSettings.wallAreaWidthIn !== w;
  P.brickSettings.wallAreaWidthIn = w;
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (editor) editor._brickAreaWidthIn = w;
  saveLastSession();
  if (changed) commitBrickSetting('settings'); // a repeat tap on the same chip is no step
  renderWallAreaRow();
}
/** One painted stroke (board points): onto the selected area, else a new area with the section's settings; the
 *  area becomes the selected one, the wall re-lays -- one undo step. */
export function paintWallArea(points) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor || !points || !points.length) return null;
  const into = _selectedElement && _isArea(editor, _selectedElement.id) ? _selectedElement.id : null;
  const id = addWallAreaStroke(editor, { points, widthIn: Number(P.brickSettings.wallAreaWidthIn) || 1 }, P.brickSettings, into);
  _selectedElement = { id, kind: 'wall' };
  editor._brickWallAreaId = id;
  _relayStaged();
  _syncSubTools();
  return id;
}
/** Clear areas: every painted area goes, the wall fills the whole frame again -- one undo step. */
export function clearAllWallAreas() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor || !clearWallAreas(editor)) return false;
  selectBrickElement(null);
  _relayStaged();
  return true;
}
const ELEMENT_LABELS = { wall: 'Wall', frame: FRAME_LABELS.brick, brush: 'stroke', raisedBrush: 'raised stroke' };
/** F35 item 36: what a selected STROKE's snapshot means in the section -- [panel field, snapshot field] ('{kind}' =
 *  the stroke's tool). Loading a stroke copies these into P.brickSettings; any edit writes the stroke back as the
 *  Brush tool freezes a new one ({ ...P.brickSettings, ...its strokeOverrides }). */
export const STROKE_FIELDS = Object.freeze([
  ['brushBandPreset', 'brushBandPreset'], [BRUSH_STRIPES.key, BRUSH_STRIPES.key], ['profile', 'profile'], ['orientation', 'orientation'], ['brushAccent', 'brushAccent'],
  ['rusticByElement.brush', 'rustic'], ['groutByElement.brush', 'grout.widthIn'], ['setIds.{kind}', 'setId'],
  [BRUSH_RAISED.levelKey, 'levelIn'], [BRUSH_RAISED.modeKey, 'strokeMode'], // the merged Raised brush (brick regions)
]);
const _getPath = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
function _loadStroke(snap, kind) {
  // a plain stroke has no Raised fields: the panel shows it plain (level 0), so an edit never raises it
  P.brickSettings[BRUSH_RAISED.levelKey] = BRUSH_RAISED.level;
  P.brickSettings[BRUSH_RAISED.modeKey] = BRUSH_RAISED.mode;
  delete P.brickSettings[BRUSH_STRIPES.key]; // a stroke from before Stripes has none: the panel shows its preset's own courses
  for (const [field, from] of STROKE_FIELDS) {
    const v = _getPath(snap, from);
    if (v === undefined) continue;
    const [k, sub] = field.replace('{kind}', kind).split('.');
    if (sub) P.brickSettings[k] = { ...(P.brickSettings[k] || {}), [sub]: JSON.parse(JSON.stringify(v)) };
    else P.brickSettings[k] = JSON.parse(JSON.stringify(v));
  }
}
const _isStroke = (el) => !!el && (el.kind === 'brush' || el.kind === 'raisedBrush');
/** Brick regions (Fred 2026-12-25): "All strokes" -- the Strokes row's panels edit every drawn stroke. The fields a stroke
 *  freezes from the panel (STROKE_FIELDS, as a new stroke takes them: the brush tool's overrides), read now; a changed one
 *  is written into every stroke (editor-brick-tool.js strokesFollowGlobals, the quick Set's path) by commitBrickSetting. */
export const ALL_STROKES_LABEL = 'All strokes';
function _strokeFieldsNow() {
  const s = P.brickSettings;
  const raised = brushRaisedOverrides(s);
  // NOT the Raised MODE (strokeMode): Bricks / Grout cut is what the NEXT stroke does (the Brick stroke / Grout cut TOOL: "read at the next
  // stroke"), a tool's behaviour -- on All strokes it rewrote every drawn brick stroke as a grout cut (ASUS matrix, brush
  // group, on 618f0795). One stroke picked on the board still edits its own mode (STROKE_FIELDS, restyleSelectedStroke).
  return { brushBandPreset: s.brushBandPreset, [BRUSH_STRIPES.key]: s[BRUSH_STRIPES.key], profile: s.profile, orientation: s.orientation, brushAccent: s.brushAccent,
    rustic: _rustic('brush'), setId: elementSetId(s, 'brush'), grout: { ...s.grout, widthIn: elementGroutWidth(s, 'brush') },
    levelIn: raised.levelIn };
}
let _strokesBase = null; // the Strokes panel's fields when last read (null: not on the Strokes row)
let _allStrokesHold = null; // the All-strokes settings kept while ONE stroke is edited (P holds that stroke's meanwhile)
const _onAllStrokes = () => { const r = activeBrickRegion(); return !!r && r.id === 'strokes' && !_isStroke(_selectedElement); };
function _rebaseStrokes() { _strokesBase = _onAllStrokes() ? JSON.parse(JSON.stringify(_strokeFieldsNow())) : null; }
/** The stroke fields changed since the last read, on the Strokes row with no stroke picked -- or null. */
function _allStrokesEdit() {
  if (!_onAllStrokes()) { _strokesBase = null; return null; }
  const now = JSON.parse(JSON.stringify(_strokeFieldsNow()));
  const before = _strokesBase;
  _strokesBase = now;
  if (!before) return null;
  const out = {};
  for (const k of new Set([...Object.keys(now), ...Object.keys(before)])) if (JSON.stringify(now[k]) !== JSON.stringify(before[k])) out[k] = now[k];
  return Object.keys(out).length ? out : null;
}
const ALL_STROKES_KEYS = ['brushBandPreset', BRUSH_STRIPES.key, 'profile', 'orientation', 'brushAccent', 'rusticByElement', 'groutByElement', 'setIds', 'sizeByElement',
  BRUSH_RAISED.levelKey, BRUSH_RAISED.modeKey];
function _holdAllStrokes() { if (!_allStrokesHold) _allStrokesHold = JSON.parse(JSON.stringify(Object.fromEntries(ALL_STROKES_KEYS.map((k) => [k, P.brickSettings[k]])))); }
function _releaseAllStrokes() {
  if (!_allStrokesHold) return;
  // every key, also one the All-strokes settings did not have (JSON dropped it): the stroke's own value never stays behind
  for (const k of ALL_STROKES_KEYS) { const v = _allStrokesHold[k]; if (v === undefined) delete P.brickSettings[k]; else P.brickSettings[k] = v; }
  _allStrokesHold = null;
}
export const STROKE_RESTYLE_SETTLE_MS = 300;
let _strokeRestyleTimer = null;
function _scheduleStrokeRestyle() {
  if (!_isStroke(_selectedElement)) return;
  clearTimeout(_strokeRestyleTimer);
  _strokeRestyleTimer = setTimeout(restyleSelectedStroke, STROKE_RESTYLE_SETTLE_MS);
}
/** The selected stroke takes the section's settings now (its bricks re-lay; one undo step). */
export function restyleSelectedStroke() {
  clearTimeout(_strokeRestyleTimer);
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor || !_isStroke(_selectedElement)) return false;
  const overrides = typeof editor._brickStrokeOverrides === 'function' ? editor._brickStrokeOverrides() : {};
  const changed = restyleBrushStroke(editor, _selectedElement.id, { ...P.brickSettings, ...overrides });
  if (changed) showElementSelection(editor, _selectedElement.id);
  return changed;
}
let _subTool = 'select';

/* Fred 2026-10-11 (Select raises / lowers bricks): the Heights sub-tool's row -- the not-yet-applied PICKS (the records' own
 * shapes, core/bricks/height-records.js), the Raise / Lower step, and the board's raised-brick count. Every action writes
 * P.brickSettings.heights and commits as a 'surface' change (3D only, one undo step). */
let _heightPicks = [];
let _heightStep = HEIGHT_STEP_IN;
const _newHeightId = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function _clearHeightPicks() {
  if (!_heightPicks.length) return;
  _heightPicks = [];
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  showHeightPicks(editor, []);
}
function _applyHeights(next) {
  P.brickSettings.heights = next;
  commitBrickSetting('surface');
  renderHeightPickRow();
}
export const heightPickState = () => ({ picks: _heightPicks.map((p) => ({ ...p })), step: _heightStep });
export function renderHeightPickRow() {
  if (typeof document === 'undefined') return;
  const editor = window.svgEditor;
  const on = (tool) => _activeTool === tool && _subTool === 'heights';
  for (const tool of ['wall', 'frame']) {
    const row = document.getElementById(`brickHeightPickRow_${tool}`);
    if (!row) continue;
    row.innerHTML = '';
    row.style.display = on(tool) ? '' : 'none';
    if (!on(tool)) continue;
    const bricks = heightPickBricks(editor);
    const records = P.brickSettings.heights || [];
    const idx = pickedIndices(_heightPicks, bricks);
    showHeightPicks(editor, [...idx].map((k) => bricks[k].polygon));
    const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
    const btn = (id, text, title, fn, disabled) => {
      const b = el('button', 'flex:1 1 64px; min-width:0; min-height:28px; width:auto; padding:2px 4px; white-space:nowrap;', text);
      b.type = 'button'; b.className = 'cad-btn'; b.id = id; b.title = title; b.disabled = !!disabled;
      b.addEventListener('click', fn);
      return b;
    };
    const flex = (css) => el('div', `display:flex; gap:6px; align-items:center; flex-wrap:wrap; ${css || ''}`);
    const level = sharedLevel(records, _heightPicks, bricks);
    const chip = el('span', 'font-size:11px; border:1px solid #1e88e5; background:#e3f0fc; border-radius:10px; padding:2px 8px;',
      idx.size ? `${idx.size} brick${idx.size === 1 ? '' : 's'} picked${level === null ? ' · mixed' : level ? ` · ${level > 0 ? '+' : ''}${level} in` : ''}` : 'No bricks picked');
    chip.id = 'brickHeightPicked';
    const top = flex('margin:0 0 6px;');
    top.append(chip, el('span', 'font-size:11px; opacity:0.65;', 'tap to pick / unpick · drag a box · Esc clears'));
    const stepRow = flex('margin:0 0 6px;');
    const num = el('input', 'width:72px; min-height:28px; text-align:center;');
    num.type = 'number'; num.id = 'brickHeightStep'; num.step = '0.015625'; num.value = String(_heightStep);
    num.title = 'inches: Raise adds it, Lower takes it away; Set to value writes it as the level (+ proud, - recessed)';
    num.addEventListener('change', () => { const v = Number(num.value); if (Number.isFinite(v)) _heightStep = Math.abs(v) || HEIGHT_STEP_IN; num.value = String(_heightStep); });
    const none = !idx.size;
    stepRow.append(
      btn('brickHeightLower', '− Lower', 'Take the picked bricks down by the step', () => _applyHeights(stepPickedLevel(records, _heightPicks, -_heightStep, bricks, _newHeightId)), none),
      num,
      btn('brickHeightRaise', '+ Raise', 'Bring the picked bricks up by the step', () => _applyHeights(stepPickedLevel(records, _heightPicks, _heightStep, bricks, _newHeightId)), none));
    const setRow = flex('margin:0 0 6px;');
    setRow.append(
      btn('brickHeightSet', 'Set to value', "Make the value above the picked bricks' level", () => _applyHeights(setPickedLevel(records, _heightPicks, Number(num.value) || 0, _newHeightId)), none),
      btn('brickHeightReset', 'Reset height', 'Take the picked bricks back to no height', () => _applyHeights(resetPicked(records, _heightPicks, bricks, _newHeightId)), none));
    const raised = heightedCount(records, bricks);
    const total = el('div', 'font-size:11px; opacity:0.8; margin:0 0 10px; display:flex; gap:6px; align-items:center;');
    total.id = 'brickHeightTotal';
    total.append(el('span', null, `${raised} raised brick${raised === 1 ? '' : 's'}`));
    if (records.length) {
      const clear = btn('brickHeightClearAll', '✕ clear all', 'Remove every brick height on this board', () => { _heightPicks = []; _applyHeights([]); }, false);
      clear.style.cssText = 'flex:0 0 auto; min-height:28px; width:auto; padding:2px 8px;';
      total.append(clear);
    }
    row.append(top, stepRow, setRow, total);
  }
}
/* Fred 2026-10-18 (mid-course blocks, mockup 1245): the Blocks sub-tool's row. A tap on the Frame's run asks the engine (one dry pass,
 * blocksRefusal) whether a block can go there: yes = P.brickSettings.frameBlocks gains { id, x, y } and the Frame re-lays through the
 * usual commit (its loading card, one undo step); no = nothing is written and the row says why. A tap on a laid block takes it away.
 * The reasons are the engine's own `why` strings (frame-blocks.js), worded here. */
export const BLOCK_SKIP_REASONS = Object.freeze({
  'no run here': 'there is no frame run under that spot',
  'run too short': 'the frame run there is too short for a block',
  'arc too tight': 'the arc there is too tight for a block',
  'too near a corner': 'that spot is too near a corner',
  'meets another block': 'it would meet another block',
});
export const blockReasonText = (why) => BLOCK_SKIP_REASONS[why] || String(why);
let _blocksNote = null;
const _round4 = (v) => Math.round(v * 10000) / 10000;
const _nextBlockId = (blocks) => `b${1 + Math.max(0, ...blocks.map((b) => Number(/^b(\d+)$/.exec(String(b.id))?.[1]) || 0))}`;
function _applyBlocks(next) {
  P.brickSettings.frameBlocks = next;
  commitBrickSetting('generate');
  renderBlocksRow();
}
function _blockTap(pt) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  const frameLayer = layerOfElement(editor, 'frame');
  if (isUserLocked(frameLayer)) { toastLayerLocked(frameLayer); return; } // layer lock: nothing is added to or taken from a locked layer
  const blocks = Array.isArray(P.brickSettings.frameBlocks) ? P.brickSettings.frameBlocks : [];
  const hit = frameBlockAt(editor, pt);
  if (hit) { _blocksNote = null; _applyBlocks(blocks.filter((b) => b.id !== hit)); return; }
  if (!frameBrickAt(editor, pt)) { _blocksNote = 'Tap one of the frame\'s own bricks to place a block there.'; renderBlocksRow(); return; } // a tap lands on the frame\'s run
  const frameGeom = resolveFrameGeom(editor);
  if (!frameGeom || frameGeom.noFrameElement) { _blocksNote = 'There is no Frame to put a block on -- pick a frame preset first.'; renderBlocksRow(); return; }
  const added = { id: _nextBlockId(blocks), x: _round4(pt.x), y: _round4(pt.y) };
  const refused = blocksRefusal(editor, P.brickSettings, frameGeom, [...blocks, added]).find((s) => s.id === added.id);
  if (refused) { _blocksNote = `Not placed: ${blockReasonText(refused.why)}.`; renderBlocksRow(); return; }
  _blocksNote = null;
  _applyBlocks([...blocks, added]);
}
export const blocksState = () => ({ blocks: (P.brickSettings.frameBlocks || []).map((b) => ({ ...b })), note: _blocksNote });
export function renderBlocksRow() {
  if (typeof document === 'undefined') return;
  const editor = window.svgEditor;
  const row = document.getElementById('brickBlocksRow_frame');
  const on = _activeTool === 'frame' && _subTool === 'blocks';
  const blocks = Array.isArray(P.brickSettings.frameBlocks) ? P.brickSettings.frameBlocks : [];
  showBlockMarks(editor, on ? blocks : []);
  if (!row) return;
  row.innerHTML = '';
  row.style.display = on ? '' : 'none';
  if (!on) return;
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const flex = (css) => el('div', `display:flex; gap:6px; align-items:center; flex-wrap:wrap; ${css || ''}`);
  if (!blocks.length) {
    const none = el('div', 'font-size:11px; opacity:0.85; margin:0 0 6px;', 'Tap the frame\'s run where a block should go. It snaps to whole bricks, 1.1 in square, and clears what is under it. Tap a block to take it away.');
    none.id = 'brickBlocksHint';
    row.append(none);
  } else {
    const top = flex('margin:0 0 6px;');
    const chip = el('span', 'font-size:11px; border:1px solid #1e88e5; background:#e3f0fc; border-radius:10px; padding:2px 8px;', `${blocks.length} block${blocks.length === 1 ? '' : 's'}`);
    chip.id = 'brickBlocksCount';
    const clear = el('button', 'flex:0 0 auto; min-height:28px; width:auto; padding:2px 8px;', '\u2715 clear all');
    clear.type = 'button'; clear.className = 'cad-btn'; clear.id = 'brickBlocksClearAll'; clear.title = 'Take every block away: the Frame lays as it did before';
    clear.addEventListener('click', () => {
      const frameLayer = layerOfElement(window.svgEditor, 'frame');
      if (isUserLocked(frameLayer)) { toastLayerLocked(frameLayer); return; }
      _blocksNote = null; _applyBlocks([]);
    });
    top.append(chip, el('span', 'font-size:11px; opacity:0.65;', 'tap a block to remove'), clear);
    row.append(top);
  }
  if (_blocksNote) { const note = el('div', 'font-size:11px; color:#b4232a; margin:0 0 6px;', _blocksNote); note.id = 'brickBlocksNote'; row.append(note); }
}
/* Fred 2026-12-28 (the Remove tool): a tap writes / drops a removal record (core/bricks/height-records.js toggleRemoval, the
 * heights' own record shape and pick rule) and re-lays through the usual commit, so a re-lay, Undo and a reload honour it. A
 * Wall / Brick frame brick re-lays the board's elements (its loading card, one undo step); a Strokes brick is the strokes' own
 * redraw on the editor commit (one undo step). The row: "N removed bricks", the records that no longer match the layout
 * (detection only: nothing is dropped or moved), Clear removals. */
const _newRemovalId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** 'generate' (re-lay) when a Wall / Frame record changed and there is an element to re-lay; else 'settings' (one editor commit:
 *  the strokes redraw on it). */
function _removalCommit(kinds) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  return kinds.some((k) => k !== 'brush') && editor && _kindsToLay(editor, resolveFrameGeom(editor)).length ? 'generate' : 'settings';
}
function _applyRemovals(next, kinds) {
  P.brickSettings.removals = next;
  commitBrickSetting(_removalCommit(kinds));
  renderRemoveRow();
}
function _removeTap(pt) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  const hit = removableAt(editor, pt);
  if (!hit) return;
  const layer = hit.layerId != null ? (editor._layers || []).find((l) => String(l.id) === String(hit.layerId)) : null;
  if (layer && isUserLocked(layer)) { toastLayerLocked(layer); return; } // layer lock: nothing is taken from (or put back on) a locked layer
  const records = Array.isArray(P.brickSettings.removals) ? P.brickSettings.removals : [];
  const next = toggleRemoval(records, pt, hit, _newRemovalId);
  if (next !== records) _applyRemovals(next, [hit.kind]);
}
/** Detection only: how many removal records match no removed brick on the board now (the layout changed under them). */
export function staleRemovalCount() {
  const records = P.brickSettings && Array.isArray(P.brickSettings.removals) ? P.brickSettings.removals : [];
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  return records.length && editor ? staleRemovals(records, removedBrickPolygons(editor), removedBrickMatches(editor)).length : 0;
}
export const removalsStaleText = (n) => `${n} removed brick${n === 1 ? '' : 's'} no longer match${n === 1 ? 'es' : ''} the layout`;
export const removeState = () => {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const removed = removedBrickPolygons(editor);
  return { records: (P.brickSettings.removals || []).map((r) => ({ ...r })), removed: removed.wall.length + removed.frame.length + removed.brush.length, stale: staleRemovalCount() };
};
export function clearRemovals() {
  const records = Array.isArray(P.brickSettings.removals) ? P.brickSettings.removals : [];
  if (!records.length) return false;
  _applyRemovals([], [...new Set(records.map((r) => r && r.kind))]);
  return true;
}
export function renderRemoveRow() {
  if (typeof document === 'undefined') return;
  const editor = window.svgEditor;
  const on = _subTool === 'remove' && !!BRICK_TOOLS.find((t) => t.id === 'remove' && t.regions.includes(_activeTool));
  const removed = removedBrickPolygons(editor);
  showRemovedSpots(editor, on ? [...removed.wall, ...removed.frame, ...removed.brush] : []);
  const row = document.getElementById('brickRemoveRow');
  if (!row) return;
  row.innerHTML = '';
  row.style.display = on ? '' : 'none';
  if (!on) return;
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const records = Array.isArray(P.brickSettings.removals) ? P.brickSettings.removals : [];
  const count = removed.wall.length + removed.frame.length + removed.brush.length;
  // two lines at most (the bar's height, 390 px): the count + Clear removals, then the stale note or the hint
  const top = el('div', 'display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin:0 0 4px;');
  const hint = 'tap a brick to remove it · tap a removed spot to put it back';
  const total = el('span', 'font-size:11px; border:1px solid #d32f2f; background:#fdecea; border-radius:10px; padding:2px 8px; white-space:nowrap;', `${count} removed brick${count === 1 ? '' : 's'}`);
  total.id = 'brickRemoveCount'; total.title = hint;
  top.append(total);
  if (records.length) {
    const clear = el('button', 'flex:0 0 auto; min-height:28px; width:auto; padding:2px 8px; white-space:nowrap;', 'Clear removals');
    clear.type = 'button'; clear.className = 'cad-btn'; clear.id = 'brickRemoveClear'; clear.title = 'Put back every removed brick on this board';
    clear.addEventListener('click', () => clearRemovals());
    top.append(clear);
  }
  row.append(top);
  const stale = records.length ? staleRemovals(records, removed).length : 0;
  if (stale) { const note = el('div', 'font-size:11px; color:#b4232a; margin:0 0 4px;', `${removalsStaleText(stale)}.`); note.id = 'brickRemoveStale'; row.append(note); }
  else row.append(el('div', 'font-size:11px; opacity:0.65; margin:0 0 4px;', hint));
}
let _selectedElement = null; // { id, kind } -- the selected Wall/Frame element (its record), or null

export const selectedBrickElement = () => (_selectedElement ? { ..._selectedElement } : null);

function _renderSubTools() {
  for (const tool of BRICK_TOOLS) {
    if (!tool.subTools) continue;
    const row = document.getElementById(`brickSubTools_${tool.id}`);
    if (!row) continue;
    row.innerHTML = '';
    for (const sid of tool.subTools) {
      const def = BRICK_SUB_TOOLS[sid];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cad-btn';
      btn.id = `brickSubTool_${tool.id}_${sid}`;
      btn.textContent = def.label;
      btn.title = def.title;
      if (_hiddenUntilMet(btn.id)) btn.style.display = 'none';
      btn.addEventListener('click', () => _pickSubTool(tool.id, sid));
      row.appendChild(btn);
    }
    if (tool.id === 'brush') row.appendChild(_strokeDeleteButton());
  }
  _syncSubTools();
}

/** Fred 2026-12-27 ("I can't find how to remove strokes"): the Brick stroke row's Delete, shown while a stroke is picked on
 *  the board. It deletes through the editor's one delete path (deleteBrushStroke -> editor.deleteSelected: one undo step). */
export const STROKE_DELETE_ID = 'brickStrokeDelete';
function _strokeDeleteButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cad-btn';
  btn.id = STROKE_DELETE_ID;
  btn.title = 'Delete the selected stroke';
  btn.style.cssText = 'display:none; align-items:center; gap:4px; min-height:28px; min-width:28px;';
  btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none"'
    + ` stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${LUCIDE_SVG['trash-2']}</svg><span>Delete</span>`;
  btn.addEventListener('click', () => {
    const editor = typeof window !== 'undefined' ? window.svgEditor : null;
    if (!_isStroke(_selectedElement)) return;
    if (deleteBrushStroke(editor, _selectedElement.id)) selectBrickElement(null);
  });
  return btn;
}

function _syncSubTools() {
  queueMicrotask(renderHeightPickRow); // the Heights row follows the sub-tool
  queueMicrotask(renderBlocksRow); // so does the Blocks row
  queueMicrotask(renderRemoveRow); // and the Remove row (its removed-spot marks with it)
  syncToolBar(); // and the context bar's row (a sub-tool may have its own)
  const del = document.getElementById(STROKE_DELETE_ID);
  if (del) del.style.display = _isStroke(_selectedElement) ? 'inline-flex' : 'none';
  syncRegionToolButtons(); // the top bar's region tools light the armed one (Fred 2026-12-28)
  for (const tool of BRICK_TOOLS) {
    for (const sid of tool.subTools || []) {
      document.getElementById(`brickSubTool_${tool.id}_${sid}`)?.classList.toggle('active', tool.id === _activeTool && sid === _subTool);
    }
    const label = document.getElementById(`brickElementLabel_${tool.id}`);
    const own = tool.lays || tool.id;
    if (label) {
      const editing = _selectedElement && (_selectedElement.kind === 'raisedBrush' ? 'brush' : _selectedElement.kind) === own;
      // brick regions: the Strokes row edits every stroke ("All strokes"); one stroke picked on the board: only it
      label.textContent = editing ? `Editing: this ${ELEMENT_LABELS[own]}` : own === 'brush' ? ALL_STROKES_LABEL
        : `Settings for the next ${(ELEMENT_LABELS[own] || '').toLowerCase()}`;
    }
  }
}

/** A sub-tool of `rowTool`: the Brick stroke's Draw / Select row, or a region tool (pickRegionTool: `rowTool` = the
 *  selected region's). One that names a `tool` picks that tool; any other arms on the row's home tool. */
function _pickSubTool(rowTool, sid) {
  const def = BRICK_SUB_TOOLS[sid];
  if (def && def.tool) {
    if (_activeTool !== def.tool) selectTool(def.tool);
    _subTool = sid;
    _syncSubTools();
    return;
  }
  const row = BRICK_TOOLS.find((t) => t.id === rowTool);
  const home = (row && row.tabOf) || rowTool;
  if (_activeTool !== home) selectTool(home);
  _armSubTool(sid);
}

function _armSubTool(sid) {
  const def = BRICK_SUB_TOOLS[sid];
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (sid !== 'pick') _disarmAccentClick(); // another canvas tool ends Pick bricks
  _subTool = sid;
  if (editor && def && def.mode === 'brickAccentClick' && !_accentClickArmed) toggleAccentClickMode({ kind: 'wall' });
  if (sid !== 'heights') _clearHeightPicks();
  if (sid !== 'blocks') _blocksNote = null;
  if (editor && def && def.mode === 'brickBlocks') { // Fred 2026-10-18: tap the frame's run to place / remove a mid-course block
    if (_selectedElement) selectBrickElement(null);
    _subTool = sid;
    editor._brickBlockTap = (pt) => { if (!_switchRegionAt(editor, pt)) _blockTap(pt); };
    setEditorMode(editor, 'brickBlocks');
  }
  if (editor && def && def.mode === 'brickHeightPick') { // Fred 2026-10-11: pick bricks to raise / lower
    if (_selectedElement) selectBrickElement(null);
    _subTool = sid;
    editor._brickHeightTap = (pt) => { if (_switchRegionAt(editor, pt)) return; _heightPicks = togglePick(_heightPicks, pt, heightPickBricks(editor)); renderHeightPickRow(); };
    editor._brickHeightBox = (region) => { _heightPicks = [..._heightPicks, { pick: 'region', region }]; renderHeightPickRow(); };
    setEditorMode(editor, 'brickHeightPick');
  }
  if (editor && def && def.mode === 'brickRemove') { // Fred 2026-12-28: tap a brick to remove it / a removed spot to put it back
    if (_selectedElement) selectBrickElement(null);
    _subTool = sid;
    editor._brickRemoveTap = (pt) => _removeTap(pt);
    setEditorMode(editor, 'brickRemove');
  }
  if (editor && def && def.mode === 'brickElementSelect') {
    editor._brickElementSelect = (pt) => {
      const hit = brickElementAt(editor, pt);
      if (!hit) { selectBrickElement(null); return; }
      selectBrickElement(hit);
    };
    setEditorMode(editor, 'brickElementSelect');
  }
  if (editor && def && def.mode === 'brickBrush') { // F35 item 36: back to drawing strokes (nothing selected)
    if (_selectedElement) selectBrickElement(null);
    _subTool = sid;
    setEditorMode(editor, 'brickBrush');
  }
  if (editor && def && def.mode === 'brickWallArea') { // slice 2: paint wall areas
    editor._brickAreaWidthIn = Number(P.brickSettings.wallAreaWidthIn) || 1;
    editor._brickWallArea = (points) => paintWallArea(points);
    setEditorMode(editor, 'brickWallArea');
  }
  _syncSubTools();
  renderWallAreaRow();
  renderHeightPickRow();
  renderBlocksRow();
  renderRemoveRow();
}

/** Select an element ({ id, kind }) -- its tool becomes the active one (its section shows), its bricks are
 *  outlined -- or clear the selection (null). */
export function selectBrickElement(element) {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  _selectedElement = element ? { id: element.id, kind: element.kind, ...(element.part ? { part: element.part } : {}) } : null;
  // slice 2: a painted area's OWN settings come into the section (it edits them); the next lay keeps them on it
  const area = editor && element ? wallAreaRecords(editor).find((a) => a.id === element.id) : null;
  if (editor) editor._brickWallAreaId = area ? area.id : null;
  if (area && area.settings) { Object.assign(P.brickSettings, withWallFields(P.brickSettings, area.settings)); syncControlsFromState(); }
  // F35 item 36: a STROKE's own settings come into its brush's section
  const stroke = editor && _isStroke(element) ? brushStrokeSettings(editor, element.id) : null;
  if (stroke) { _holdAllStrokes(); _loadStroke(stroke, 'brush'); } // one stroke: the All-strokes values wait aside
  else if (_allStrokesHold) { _releaseAllStrokes(); syncControlsFromState(); syncBrushPresetButtons(); syncProfileToggle(); syncOrientationToggle(); syncRaisedSection(); syncAccentControls(); } // a raised stroke too: the Brush edits it (the merged Raised brush)
  if (element) {
    const kind = element.kind === 'raisedBrush' ? 'brush' : element.kind;
    const tool = BRICK_TOOLS.find((t) => (t.lays || t.id) === kind);
    // a stroke's brush is (re)armed even when already active: its editor needs the brush's stroke overrides
    if (tool && (tool.id !== _activeTool || stroke)) selectTool(tool.id, { keepSelection: true });
    if (stroke) { _armSubTool('select'); syncControlsFromState(); syncBrushPresetButtons(); syncProfileToggle(); syncOrientationToggle(); syncRaisedSection(); syncAccentControls(); }
    if (_isStroke(element)) _announceRegion(_strokeLayerId(editor, element.id)); // its own Strokes layer's row lights up
  }
  showElementSelection(editor, _selectedElement && _selectedElement.id);
  _rebaseStrokes(); // All strokes reads its fields from here on
  _syncSubTools();
  syncWallAreaHint(); // item 68: the hint follows the area selection
  syncGroutPaintRow(); // item 55: the Grout block edits the picked element's paint
  if (_selectedElement && _selectedElement.part === 'grout') document.getElementById('brickGroutPaintRow')?.scrollIntoView?.({ block: 'nearest' });
}

function selectTool(id, { keepSelection = false } = {}) {
  if (_toolHidden(BRICK_TOOLS.find((t) => t.id === id))) return; // a held-back tool (syncToolAvailability)
  if (id !== _activeTool) _clearHeightPicks(); // the picked bricks belong to the armed element's Heights sub-tool
  if (typeof document !== 'undefined') queueMicrotask(renderWallAreaRow); // the Area row follows the tool
  _disarmAccentClick(); // F35 item 15: a tool pick ends Click bricks
  if (!keepSelection && _selectedElement) {
    _selectedElement = null;
    const ed = typeof window !== 'undefined' ? window.svgEditor : null;
    if (ed) ed._brickWallAreaId = null;
    showElementSelection(ed, null);
  }
  const regionBefore = activeBrickRegion();
  _activeTool = id;
  syncToolButtons();
  if (activeBrickRegion() !== regionBefore) _announceRegion();
  if (!keepSelection && _allStrokesHold) { _releaseAllStrokes(); syncControlsFromState(); syncRaisedSection(); } // a tool / region switch drops the one-stroke edit
  _rebaseStrokes();
  syncElementLook(); // the Size & joint section follows the active element (its size, joint, default mark, resets)
  syncEdgeTaperRow(); // the Edge taper row, the active element's shoulder
  syncGroutPaintRow();
  syncSetPicker(); // item 61: the Set row shows the active element's own sets (the Frame: every band-capable one)
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) {
    console.warn('Brick tool: open the SVG editor first (Edit Artwork) -- no editor instance yet.');
    return;
  }
  const tool = BRICK_TOOLS.find((t) => t.id === id);
  if (id == null) { // brick regions: the Bricks row (General) -- a tap on a brick picks its region (with any tool, nothing armed)
    _subTool = 'select';
    editor._brickElementSelect = (pt) => { const hit = brickElementAt(editor, pt); if (hit) selectBrickElement(hit); };
    setEditorMode(editor, 'brickElementSelect');
    return;
  }
  if (id === 'brush' || (tool && tool.variantOf === 'brush')) {
    editor._brickSettings = P.brickSettings; // same object, mutated in place -- see header
    // turn 201: a variant's own stroke fields; item 23: + the tool's own set, frozen into each stroke
    editor._brickStrokeOverrides = () => ({ setId: elementSetId(P.brickSettings, tool.id), rustic: _rustic('brush'),
      brickLengthIn: elementSize(P.brickSettings, tool.id), // the Brush's size (it follows it: STROKE_FOLLOWS_GLOBAL)
      grout: { ...P.brickSettings.grout, widthIn: elementGroutWidth(P.brickSettings, tool.id) }, // its own joint, frozen
      ...(tool.strokeOverrides ? tool.strokeOverrides() : {}) });
    setEditorMode(editor, 'brickBrush');
    if (!keepSelection) { _subTool = 'draw'; _syncSubTools(); } // F35 item 36: a brush opens on Draw
    return;
  }
  // Audit C2: picking Wall or Frame only shows its settings (and the pinned Generate); it never lays.
  // Generate lays the tool's own kind (audit C1, _kindsToLay). Wall stays clipped to an existing frame's
  // interior via the composer (advisor review, turn 131).
  if (id === 'wall' || id === 'frame') {
    if (id === 'frame' && !resolveFrameGeom(editor)) console.warn('Brick Frame tool: no usable frame contour on this board.');
    _armSubTool('select'); // item 22: an element tool opens on Select (Frame has nothing else)
    return;
  }
  if (id === 'scissors') {
    // The EXISTING, unmodified Cut mode (editor-interaction.js's own
    // modeHandlers table) -- a brush spine's plain <line> segments are
    // already isCuttable, so this needs no brick-specific mode at all.
    setEditorMode(editor, 'cut');
    return;
  }
}

/** F35 item 4 (advisor) + item 10 follow-up: a Frame band-preset picker above the band list, read
 *  directly from library.js's own declared FRAME_PRESETS keys (same WALL_PATTERN_LABELS/
 *  WALL_PATTERN_LIST precedent below) -- a hand-maintained parallel list here had already drifted
 *  once (only showing 3 of the now-8 declared presets after more landed on main), the exact
 *  "a reusable concept deserves one declared source, not a second copy that rots" lesson this
 *  project already applies elsewhere. A preset without its own label here just shows its own key. */
const FRAME_PRESET_LABELS = {
  none: 'None',
  single_soldier: 'Soldier',
  soldier_stretcher: 'Soldier + Stretcher',
  three_band: 'Soldier / Stretcher / Soldier',
  // Fred 2026-10-11: a preset bundles its corner -- the corner variants are presets again ("<look> · <corner>"); the
  // quoin variants of QUOIN_VARIANT_OF are named from their base below
  butt_frame: 'Soldier · butt',
  quoin_corners: 'Soldier · quoin',
  double_course: 'Soldier x2 · lapped',
  header_band: 'Header',
  mixed_bands: 'Header / Flemish / Soldier',
  // frame motifs phase 1 (library.js BAND_MOTIFS; recommended size FRAME_PRESET_SIZES)
  dentil_corbel: 'Dentil + corbel table',
  recessed_panel: 'Recessed panel',
  zigzag_band: 'Zigzag band',
  diaper_lattice: 'Diaper lattice',
  soldier_string: 'Soldier string course',
  dentil_cornice: 'Dentil cornice',
  arch_keystone: 'Arch + keystone',
  arch_head: 'Arch head',
  arch_alt: 'Alternating arch',
  arch_gauged: 'Gauged arch',
  arch_banded: 'Banded arch',
  arch_stepped: 'Stepped arch',
  arch_bead: 'Bead arch',
  greek_key_mosaic: 'Greek key mosaic',
  craftsman_apron: 'Craftsman apron',
  double_soldier: 'Double soldier',
  english_frame: 'English bond frame',
  stepped_fret: 'Stepped fret apron',
  tudor_frieze: 'Tudor diamond frieze',
  corbelled_cornice: 'Corbelled cornice',
  flemish_architrave: 'Flemish architrave',
  chicago_dentil: 'Chicago dentil apron',
  crenellated_battlement: 'Crenellated battlement',
  art_deco_stepped: 'Art Deco stepped',
  florentine_architrave: 'Florentine architrave',
  venetian_dentil: 'Venetian dentil',
  slim_runner: 'Slim runner',
  checker_tile_runner: 'Checker tile runner',
  twin_runner: 'Twin thin runner',
  half_running_bond: 'Half bricks · running bond',
  half_stack_bond: 'Half bricks · stack bond',
  third_stepped_bond: 'Third bricks · stepped bond',
  half_slim_third: 'Half bricks + slim thirds',
  short_alternating: 'Short bricks · alternating',
  half_soldier_course: 'Half-brick soldiers',
};
// brick frame redo (Fred 2026-12-26): a picker option's own name, read off its entry and axes (library.js FRAME_PICKER) --
// "Plain · 2 bands · Soldier", "Quoin · 3 bands"; an option on an older id keeps that id's name above
const _optionWord = (axis, v) => (axis.key === 'bands' ? `${v} band${v > 1 ? 's' : ''}` : axis.labels[axis.values.indexOf(v)]);
for (const entry of FRAME_PICKER) for (const o of entry.options) {
  if (!FRAME_PRESET_LABELS[o.preset]) FRAME_PRESET_LABELS[o.preset] = [entry.label, ...entry.axes.map((a) => _optionWord(a, o[a.key]))].join(' · ');
}
for (const id of QUOIN_VARIANT_OF) if (!FRAME_PRESET_LABELS[`${id}_quoin`]) FRAME_PRESET_LABELS[`${id}_quoin`] = `${FRAME_PRESET_LABELS[id] || id} · quoin`;
const FRAME_PRESET_LIST = Object.keys(FRAME_PRESETS).map((id) => ({ id, label: FRAME_PRESET_LABELS[id] || id }));

/** F35 item 18 (3), the sidebar's QUICK settings (#brickQuickSettings, main sidebar 🧱 BRICK): a few
 *  2D settings mirrored from the editor's Brick tab -- the SAME P.brickSettings and the SAME setters,
 *  committed 'auto' (re-lay at once), the sidebar's own rule. Declared here as data: each row names its
 *  choices (the editor's own declared lists), which choice is current, and how to apply one. */
// F35 item 23: the brick sets (rock is implied by the Fieldstone pattern); the sidebar's quick Set applies to ALL
// elements at once. `mixed` (BRICK audit A5): the text shown when NO choice is current (the elements differ, after a
// per-element pick in the editor) -- the row says so instead of showing nothing active; `when` = it applies (the
// elements' sets really differ: an all-rock board shows no brick set active without being mixed). `columns` (A9): an icon grid of
// that many columns (the Wall pattern's 21 icons took 11 rows). `stage` (seat D 2026-10-09, phone feedback audit on seat
// A's loaded board): the loading stage a pick shows FIRST -- the pick re-renders the Brick panel (~73 ms at 4x CPU) before
// its own re-lay / re-mask stage could paint: 53-79 ms frozen with no card. The stage named is the work it starts.
/** Fred (2026-10-11, the redesign's phase 1): a long visual row (`picker: true`) is ONE chip -- the current pick's icon
 *  + its name -- that opens a grid to pick from: THE wood frame's picker (main/icon-select.js mountIconSelect, Board >
 *  Frame's template; its tile size is that module's PICKER_TILE), not a copy. `iconFor` draws the TILE icons (a bigger
 *  wall patch; a frame corner + a run of band). */
const PICKER_ICON_PX = PICKER_TILE.tilePx - 8; // the icon inside the tile's 2 px padding + border
// (the Bricks regroup, owner 2026-12-28 "Layer only": the set and the colours are picked in each layer's block; these all-layer
// rows have no host on the app's page any more -- renderQuickSettings skips a missing host -- and are kept declared for a page
// that hosts them)
export const BRICK_QUICK_SETTINGS = [
  { id: 'set', label: UI_LABELS.brickSetAll, host: 'brickBoardSetRow', stage: 'bricks', choices: () => BRICK_SET_IDS.map((id) => ({ id, label: _setLabel(id) })), segmented: true, // item 12
    mixed: { label: 'Mixed', title: 'The elements use different sets (picked per element in the Brick tab); a pick here applies to every element',
      when: () => new Set(SET_KINDS().map((k) => elementSetId(P.brickSettings, k))).size > 1 },
    isCurrent: (c) => SET_KINDS().every((k) => elementSetId(P.brickSettings, k) === c.id), apply: (c) => selectSet(c.id, 'auto', SET_KINDS(), { strokes: true }) }, // A6: applies to every element, strokes too
  // brick regions (Fred 2026-12-25): the Wall's size and pattern and the Frame's bands left this list -- each lives in its
  // region's own panel (main/brick-tab-sections.js), mirrored in the main app's card; these board-wide rows are General's
  // Fred 2026-12-25 ("brick frame doesn't have brick color, only grout color"): the bricks' colour, board-wide like the
  // grout's -- every element's FIELD role (the bricks; motif / accent / stone keep theirs), through the editor Colour
  // section's own setElementColour (paint only, nothing re-lays). A colour pick shows the Colour look (a board saved in
  // the Height look shows no colour at all); 'set' clears the user's own (each element's set / pattern colour again).
  { id: 'brickColor', label: UI_LABELS.brickColourAll, host: 'brickBoardColourRow', stage: 'heightMask', choices: () => BRICK_COLOR_CHOICES, iconFor: _brickSwatchSvg, // paint only, as the grout's
    mixed: { label: 'Mixed', title: 'The elements have different brick colours (picked per element in the Brick tab); a pick here applies to every element',
      when: () => new Set(PALETTE_KINDS.map(_ownFieldColour)).size > 1 },
    isCurrent: (c) => PALETTE_KINDS.every((k) => _ownFieldColour(k) === c.color),
    apply: (c) => { if (c.color && lookModeOf(P.brickSettings) !== 'colour') { P.brickSettings.lookMode = 'colour'; syncLookModeRow(); } setElementColour(PALETTE_KINDS, 'field', c.color); } },
  // F35 item 55: the board-wide grout colour (paint only, nothing re-lays); any other hex from the Brick tab's picker
  { id: 'groutColor', label: UI_LABELS.groutColourAll, host: 'brickBoardGroutRow', stage: 'heightMask', choices: () => GROUT_COLOR_CHOICES, iconFor: _groutSwatchSvg, // paint only: the re-mask
    isCurrent: (c) => c.color === ((P.brickSettings.groutPaint || {}).color ?? null), apply: (c) => setGroutPaint({ color: c.color }, null) },
];
const quickButtonId = (row, choice) => `brickQuick_${row.id}_${choice.id}`;
const quickRowId = (row) => `brickQuickRow_${row.id}`;
const quickMixedId = (row) => `brickQuickMixed_${row.id}`; // its own namespace: never a choice's (brickQuick_<row>_<choice>)
const quickSelectId = (row) => `brickQuickSelect_${row.id}`; // a picker row's <select> (its value = the current pick)
/** F35 item 55: the sidebar's grout colours, declared -- None (the board shows through) + a few mortar shades. */
export const GROUT_COLOR_CHOICES = Object.freeze([
  { id: 'none', label: 'None (the board shows through)', color: null },
  { id: 'mortar', label: 'Mortar', color: '#cfc6b4' },
  { id: 'white', label: 'White', color: '#f2efe8' },
  { id: 'grey', label: 'Grey', color: '#8f8f8a' },
  { id: 'charcoal', label: 'Charcoal', color: '#3b3b3b' },
]);
/** Fred 2026-12-25: the sidebar's brick colours, declared -- the set's own (the user's colour cleared) + a few brick shades. */
export const BRICK_COLOR_CHOICES = Object.freeze([
  { id: 'set', label: 'The set\u2019s own colour', color: null },
  { id: 'red', label: 'Red brick', color: '#a5432e' },
  { id: 'buff', label: 'Buff', color: '#d4b483' },
  { id: 'brown', label: 'Brown', color: '#7a4b33' },
  { id: 'grey', label: 'Grey', color: '#8f8f8a' },
  { id: 'charcoal', label: 'Charcoal', color: '#4a4744' },
]);
/** The user's own field colour of element `kind` (null = its set / pattern colour). */
function _ownFieldColour(kind) {
  const own = P.brickSettings.colourByElement && P.brickSettings.colourByElement[kind];
  return (own && typeof own.field === 'string') ? own.field.toLowerCase() : null;
}
/** A brick-colour tile: two courses of bricks with joints (the grout row's swatches are plain squares); the set's own
 *  colour = the red and grey sets' colours, split. */
function _brickSwatchSvg(c) {
  const fill = c.color || 'url(#brickSwatchSet)';
  const defs = c.color ? '' : '<defs><linearGradient id="brickSwatchSet" x1="0" y1="0" x2="1" y2="1"><stop offset="0.5" stop-color="#a5432e"/><stop offset="0.5" stop-color="#8f8f8a"/></linearGradient></defs>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${defs}<rect x="2" y="2" width="20" height="20" rx="3" fill="${fill}" stroke="#888"/>`
    + '<path d="M2 12h20M12 2v10M7 12v10M17 12v10" stroke="#f2efe8" stroke-width="1.5" fill="none"/></svg>';
}
function _groutSwatchSvg(c) {
  const fill = c.color || '#ffffff';
  const slash = c.color ? '' : '<line x1="3" y1="21" x2="21" y2="3" stroke="#c0392b" stroke-width="2"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="3" fill="${fill}" stroke="#888"/>${slash}</svg>`;
}

/** Each board-wide row into its own `host` (the regroup, owner 2026-12-28: the Set + Brick colour in the Bricks row's Bricks
 *  section, the Grout colour in its Grout section -- main/brick-tab-sections.js). */
function renderQuickSettings(doc = document) {
  for (const row of BRICK_QUICK_SETTINGS) {
    const container = doc.getElementById(row.host);
    if (!container) continue;
    container.innerHTML = '';
    const label = document.createElement('label');
    label.className = 'cad-label';
    label.textContent = row.label;
    container.appendChild(label);
    const list = document.createElement('div');
    list.id = quickRowId(row);
    list.style.cssText = 'display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap; align-items:center;';
    // item 71: one global undo step per pick (core/history.js recordBoardStep: the settings AND the laid bricks)
    const pick = (choice) => withLoadingStageShownFirst(row.stage, () => recordBoardStep(`Bricks: ${row.label}`, () => { if (row.lays) requestLay(row.lays); row.apply(choice); }));
    if (row.field) { // Fred 2026-12-25: the size is one number stepper (SIZE_FIELD_HOSTS); a typed / stepped value applies
      const field = document.createElement('input');
      field.type = 'number';
      field.id = row.field.numberId;
      field.style.width = '64px';
      field.setAttribute('aria-label', row.label);
      _applySizeField(field);
      field.addEventListener('change', () => { const v = parseFloat(field.value); if (Number.isFinite(v)) pick({ id: 'typed', lengthIn: v }); });
      list.append(field);
      container.appendChild(list);
      continue;
    }
    if (row.picker) {
      // the shared picker over a <select>; its grid items keep the chip ids (brickQuick_<row>_<choice>: the matrix, the
      // control-requires greying and the active sync address them), a pick of the current one still applies (a lay)
      const choices = row.choices();
      const sel = document.createElement('select');
      sel.id = quickSelectId(row);
      for (const c of choices) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.label; sel.appendChild(o); }
      sel.addEventListener('change', () => { const c = choices.find((x) => x.id === sel.value); if (c) pick(c); });
      list.appendChild(sel);
      mountIconSelect(sel, { label: row.label, iconFor: (v) => { const c = choices.find((x) => x.id === v); return c ? row.iconFor(c) : null; },
        optionId: (v) => quickButtonId(row, { id: v }), pickSame: true });
      container.appendChild(list);
      continue;
    }
    // `segmented` (brick polish item 12): the choices are the app's segmented toggle (.relief-toggle), not loose buttons
    const group = row.segmented ? document.createElement('div') : list;
    if (row.segmented) { group.className = 'relief-toggle'; group.style.flex = '1 1 auto'; list.appendChild(group); }
    for (const choice of row.choices()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = row.segmented ? 'relief-toggle-btn' : 'cad-btn';
      btn.id = quickButtonId(row, choice);
      // F35 item 13: a visual row (iconFor) shows icons only, the name as the tooltip
      const icon = row.iconFor && row.iconFor(choice);
      if (icon) { btn.innerHTML = icon; btn.title = choice.label; btn.setAttribute('aria-label', choice.label); btn.style.padding = '2px'; }
      else if (row.segmented) { const t = document.createElement('span'); t.textContent = choice.label; btn.appendChild(t); }
      else btn.textContent = choice.label;
      btn.addEventListener('click', () => pick(choice));
      group.appendChild(btn);
    }
    if (row.mixed) { // A5: shown by syncQuickSettings while no choice is current and the row's `when` holds
      const chip = document.createElement('span');
      chip.id = quickMixedId(row);
      chip.className = 'brick-quick-mixed';
      chip.textContent = row.mixed.label;
      chip.title = row.mixed.title;
      chip.style.cssText = 'display:none; align-self:center; font-size:11px; font-style:italic; opacity:0.75; padding:2px 6px; border:1px dashed currentColor; border-radius:4px;';
      list.appendChild(chip);
    }
    container.appendChild(list);
  }
  syncQuickSettings();
}

function syncQuickSettings() {
  for (const row of BRICK_QUICK_SETTINGS) {
    let any = false;
    for (const choice of row.choices()) {
      const on = row.isCurrent(choice);
      any = any || on;
      document.getElementById(quickButtonId(row, choice))?.classList.toggle('active', on);
    }
    if (row.picker) {
      const sel = document.getElementById(quickSelectId(row));
      const cur = row.choices().find((c) => row.isCurrent(c));
      if (sel && cur && sel.value !== cur.id) { sel.value = cur.id; refreshIconSelect(sel); }
    }
    const mixed = row.mixed ? document.getElementById(quickMixedId(row)) : null;
    if (mixed) mixed.style.display = !any && row.mixed.when() ? '' : 'none';
  }
  syncSizeFields(); // both size boxes: the current size, the default marked (every size or pattern sync ends here)
}

/** T86 item 7: labels for core/bricks/library.js's own declared BRUSH_PRESETS keys (the 3
 *  combinations Fred actually asked for -- "maybe 2 and 3 bricks wide"). */
/** `stripes` (audit bug 2, owner 2026-12-28): the courses a one-band pick lays -- written into the Stripes
 *  (editor-brick-tool.js BRUSH_STRIPES) with the pick, so "N-wide" is N courses at every brick size; a saved stroke keeps
 *  its own frozen settings. */
const BRUSH_PRESET_LIST = [
  { id: 'stretcher_1', label: '1-wide (Stretcher)', stripes: 1 },
  { id: 'stretcher_2_running', label: '2-wide (Running bond)', stripes: 2 },
  { id: 'flemish_soldier_flemish_3', label: '3-wide (Flemish / Soldier / Flemish)' },
];

/** The current frame's own contour, as `{primitives, bands}` for
 *  generateBricks/bricksContourBands -- or null when no real frame resolves (no template selected,
 *  or the offset is degenerate). H23 item 76 (the primitive-ribbon.js rebuild): `sil.primitives`
 *  converts DIRECTLY to raw lines+arcs via buildRibbonPrimitives -- no polyline, no declared corner
 *  indices; bricksContourBands derives every joint (corner or otherwise) straight from where
 *  consecutive primitives actually meet.
 *
 *  F35 item 8: each declared band's own `pattern` is overridden by the per-band picker's own choice
 *  (`frameBandPatterns[i]`) when one was made for that index -- a NEW array (never mutates
 *  FRAME_PRESETS' own frozen entries), falling back to the preset's own declared pattern for any
 *  index the user hasn't touched. T86 item 2: every pattern now builds through the SAME
 *  `bricksContourBands` call (generateBricks' own composer, via `runBricks`) -- no per-band engine
 *  split any more (editor-brick-tool.js's own now-retired `frameBricksFor`), so this function just
 *  builds the real band list, nothing else.
 *
 *  F35 item 16: no longer returns its own `set` override (the retired resolveFrameBrickSet, Frame's
 *  own brick-length-only special case) -- Frame bands now resolve the SAME global brick length as
 *  Wall/Brush, via `scale` (editor-brick-tool.js's own scaleFor), which generateBricks already
 *  threads to both uniformly. */
/** The contour the Frame bands follow -- and, with no Frame element, the wall (item 42): F35 item 66 (Fred: "the brick
 *  frame is always offset from frame anyway, so remove that"): the frame's OUTER edge; with no frame template, the board
 *  rectangle. LEGACY_FRAME_OFFSET: the retired Offset-from-frame control is no longer shown or written, but a board saved
 *  with it keeps laying as before (OFF = the board rectangle, a distance = the edge offset by it). null = a template whose
 *  outline cannot carry a contour (FRAME_NEEDS_A_FRAME). */
const LEGACY_FRAME_OFFSET = Object.freeze({ on: true, distance: 0 });
/** Fred 2026-10-10 (item 66's removal reversed for the distance; his shot: the outer bricks spiky right at the board edge):
 *  the Frame section's "Offset from frame" -- the bands' distance in from the frame's outer edge, the input's range. It
 *  writes the key frameBandContour already reads (frameOffset), only when changed: a board that never sets it lays at 0. */
export const FRAME_OFFSET_RANGE = Object.freeze({ min: -0.5, max: 1, step: 0.0625 }); // Fred 2026-12-26: a negative starts the first band OUT past the edge
export function setFrameOffset(distance, commit = 'generate') {
  const d = Number(distance);
  if (!Number.isFinite(d)) { syncFrameOffsetControl(); return; }
  const cur = P.brickSettings.frameOffset || LEGACY_FRAME_OFFSET;
  P.brickSettings.frameOffset = { on: cur.on !== false, distance: d }; // a legacy OFF board keeps its OFF
  syncFrameOffsetControl();
  commitBrickSetting(commit);
}
function syncFrameOffsetControl() {
  const el = document.getElementById('brickFrameOffsetDistance');
  if (!el) return;
  const R = FRAME_OFFSET_RANGE;
  el.min = R.min; el.max = R.max; el.step = R.step;
  if (document.activeElement !== el) el.value = (P.brickSettings.frameOffset || LEGACY_FRAME_OFFSET).distance || 0;
}
function frameBandContour(editor) {
  const off = P.brickSettings.frameOffset || LEGACY_FRAME_OFFSET;
  const rect = () => rectToPrimitives({ x1: 0, y1: 0, x2: editor._mW, y2: editor._mH });
  if (off.on === false) return rect();
  const ctx = frameContext(editor);
  // item 66: no frame template = the board rectangle. MEASURED live (seat D, item 63): under template None the
  // provider still returns a context ({defs, record} with no templateId), so `!ctx` alone never fired there
  if (!ctx || !hasFrame(ctx)) return rect();
  const sil = frameContourSilhouette(ctx, Number(off.distance) || 0, 0);
  return sil.error ? null : sil.primitives;
}

/** Item 9: the frame record's inset window, ON, as its outer rect on the board (core/inset-window.js); else null. */
function _insetWindowRect(editor) {
  const w = getFrameRecord().insetWindow;
  return w && w.enabled && editor ? insetWindowOuterRect(w, editor._mW, editor._mH) : null;
}
function resolveFrameGeom(editor) {
  const contour = frameBandContour(editor);
  if (!contour) return null;
  const primitives = buildRibbonPrimitives(contour);
  // item 33: + the element's corner (frameBandsOf -- the preset's own; a board saved with an explicit frameCorner from
  // the retired Corners row keeps it, tests/frame-corner-legacy-pin.test.js)
  // item 9: + the inset window's outer rect while it is on (the Window surround lays around it)
  return { primitives, bands: frameBandsOf(P.brickSettings), insetRect: _insetWindowRect(editor) };
}

// F35 (Fred: "resolution is his own responsibility via the resolution panel" -- REVERSING the
// earlier auto-tighten below): a grout groove needs the terrain's own mesh to sample it at least
// 2-3 times across, or it reads as a blur rather than a visible line -- a 0.06in groove needs
// spacing <= ~0.02in, well finer than this app's own 0.05in default (tuned for smooth terrain,
// not brick-scale features). This USED to auto-tighten P.spacing itself (applyParam('spacing', ...))
// whenever bricks existed; Fred ruled that his own call to make, not automatic. Detection only now
// -- never writes any resolution field -- surfacing a plain, non-blocking hint instead.
const GROUT_SAMPLES_ACROSS = 3;

// F35 item 16 follow-up (the measured resolution x brick-size grid, shots/seatC/
// resolution_scale_grid.png): finer resolution only ever fixes grout-joint CARVING -- it does
// nothing for the separate, measured finding that bricks > 1.5in read as the board's own sculpted
// terrain rather than distinct bricks (a scale/relief-dominance issue, not a sampling one). The hint
// is deliberately SILENT above this size rather than recommending an 8-second Masonry-max rebuild
// that would not actually fix what the user is seeing.
const BRICK_HINT_MAX_SIZE_IN = 1.5;

/** The hint targets the EFFECTIVE EXPORT resolution (Send is what actually needs to carve cleanly),
 *  not Display -- but when they're the same value (sameAsDisplayResolution, the default for every
 *  existing board) the message still surfaces through the always-visible Display panel's own
 *  #spacingGroutHint, since #exportSpacingGroutHint lives inside the Export section that's hidden
 *  in exactly that default case. */
/** Brick polish item 4 (the audit: "Grout joints need Export resolution <= ... -- try Masonry max" read as code): the
 *  hint in plain words, and its one-tap fix's label. */
export const groutSpacingHintText = (nowIn, needsIn) =>
  `Joints this thin need a finer resolution to carve cleanly (now ${+Number(nowIn).toFixed(3)} in, needs ${Math.floor(Number(needsIn) * 1000 + 1e-6) / 1000} in or finer)`; // rounded DOWN: the value said is fine enough
export const groutSpacingUseLabel = (valIn) => `Use ${+Number(valIn).toFixed(3)} in`;
/** The hint's button: the Export resolution set to `valIn` through the Resolution panel's OWN controls (their change
 *  events: the same apply, save and undo as picking it there) -- Export split from Display first, so the live Display
 *  preview keeps its resolution. */
export function useExportResolution(valIn) {
  const same = document.getElementById('sameAsDisplayResolution');
  // a real tap on the box: its input + change, so the app's own param binding (bind() commits a checkbox on 'input') runs
  if (same && same.checked) same.click();
  const sel = document.getElementById('exportSpacing');
  if (!sel) return;
  const v = String(valIn);
  if (![...sel.options].some((o) => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = `${v}"`; sel.appendChild(o); }
  sel.value = v;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Fred 2026-12-27 ("Oh so it's just a question of raising resolution"; measured: a 0.375 in Set 1 brick's face is 0.1 in,
 *  2 samples across at the 0.05 in default -- each brick carves as a one-sample fin, spiky at a taller Height): the
 *  joints' notice, for the bricks themselves. Detection only, never writes a resolution itself. A brick carves as a
 *  clean block with BRICK_SAMPLES_ACROSS samples across its smallest face side. */
export const BRICK_SAMPLES_ACROSS = 6;
export const brickSpacingHintText = (nowIn, needsIn) =>
  `Bricks this small need a finer resolution to carve as clean blocks (now ${+Number(nowIn).toFixed(3)} in, needs ${Math.floor(Number(needsIn) * 1000 + 1e-6) / 1000} in or finer)`;
/** The smallest face side (inches) of an element's bricks: its size x its set's short / long side. */
export function brickFaceIn(settings, kind) {
  const set = brickSetById(elementSetId(settings, kind)) || brickSetById(1);
  const L = Number(set.brickLengthIn) || 1, H = Number(set.brickHeightIn) || L;
  return elementSize(settings, kind) * Math.min(L, H) / L;
}
/** The elements with laid bricks on the board (the Raised brush's are the Brush's). */
const LAID_FACE_KIND = Object.freeze({ wall: 'wall', frame: 'frame', brush: 'brush', raisedBrush: 'brush' });
const laidBrickKinds = () => [...new Set([...document.querySelectorAll('[data-brick-gen="1"][data-brick]')]
  .map((n) => LAID_FACE_KIND[n.getAttribute('data-brick')]).filter(Boolean))];

/** The resolution notices (one mechanism, updateSpacingHint): each names its hosts, the export spacing it needs (null =
 *  no notice) and its words; the coarsest RESOLUTIONS entry fine enough is its one-tap "Use" (useExportResolution). */
export const RESOLUTION_HINTS = Object.freeze([
  Object.freeze({ id: 'joints', text: groutSpacingHintText,
    hosts: () => ['brickGroutSpacingHint', P.sameAsDisplayResolution ? 'spacingGroutHint' : 'exportSpacingGroutHint'],
    // the joint's width over GROUT_SAMPLES_ACROSS, while bricks exist and the smallest is small enough to help
    needs: ({ groutWidthIn }) => {
      const gw = groutWidthIn ?? Math.min(...BRICK_KINDS.map((k) => elementGroutWidth(P.brickSettings, k)));
      const bricksExist = document.querySelectorAll('[data-brick-gen="1"]').length > 0;
      const smallEnoughToHelp = Math.min(...BRICK_KINDS.map((k) => elementSize(P.brickSettings, k))) <= BRICK_HINT_MAX_SIZE_IN;
      return bricksExist && smallEnoughToHelp && gw > 0 ? gw / GROUT_SAMPLES_ACROSS : null;
    } }),
  // the laid elements' smallest brick face over BRICK_SAMPLES_ACROSS -- in the Size & joint section, under Brick size + Height
  Object.freeze({ id: 'bricks', text: brickSpacingHintText, hosts: () => ['brickSizeSpacingHint'],
    needs: () => {
      const kinds = laidBrickKinds();
      return kinds.length ? Math.min(...kinds.map((k) => brickFaceIn(P.brickSettings, k))) / BRICK_SAMPLES_ACROSS : null;
    } }),
]);

function updateSpacingHint(groutWidthIn) {
  const exportSpacing = effectiveExportSpacing();
  for (const hint of RESOLUTION_HINTS) {
    const targetSpacing = hint.needs({ groutWidthIn });
    const show = targetSpacing != null && exportSpacing > targetSpacing;
    // The coarsest (cheapest) resolution that is STILL fine enough -- the one-tap fix's value (item 4)
    const fix = show ? RESOLUTIONS.filter((r) => r.val <= targetSpacing).sort((a, b) => b.val - a.val)[0] || null : null;
    const msg = show ? hint.text(exportSpacing, targetSpacing) : '';
    for (const id of hint.hosts()) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.replaceChildren();
      if (show) {
        const text = document.createElement('span');
        text.textContent = msg;
        el.appendChild(text);
        // brick polish item 4: the fix is one tap -- an explicit user action that sets the EXPORT resolution
        if (fix) {
          const use = document.createElement('button');
          use.type = 'button';
          use.className = 'cad-btn grout-spacing-use';
          use.id = `${id}Use`;
          use.textContent = groutSpacingUseLabel(fix.val);
          use.title = `Set the Export resolution to ${fix.name} (${fix.val} in); the Display resolution is unchanged`;
          use.style.cssText = 'display:block; margin-top:4px; height:auto; min-height:28px; padding:2px 10px; font-size:11px;';
          use.addEventListener('click', () => useExportResolution(fix.val));
          el.appendChild(use);
        }
      }
      el.style.display = show ? '' : 'none';
    }
  }
  // Clear whichever hint element ISN'T the active one this time, so flipping "same as display"
  // never leaves a stale message showing under the wrong control.
  const inactiveId = P.sameAsDisplayResolution ? 'exportSpacingGroutHint' : 'spacingGroutHint';
  const inactiveEl = document.getElementById(inactiveId);
  if (inactiveEl) { inactiveEl.textContent = ''; inactiveEl.style.display = 'none'; }
}

/** EASY MODE's "N more settings - N changed" (main/easy-mode.js controlChanged, detection only): each brick control's -- or
 *  its row's -- P.brickSettings path, compared with core/state.js DEFAULT.brickSettings at that path (BRICK_SETTING_ATTR's
 *  syntax: '*' = the element of the section the row sits in, a shared row's current tab; '|' an alternative read when the
 *  first is absent; '=' the engine's declared value of an absent field). Stamped on the static rows at init; the rows this
 *  panel renders stamp their own (renderColourRow, renderAccentRowFor, renderFrameBandPatternList). The card rows: main/
 *  layer-stack.js BRICK_ROWS `setting`. A control not listed is counted, never marked changed. */
export const BRICK_SETTING_OF = Object.freeze({
  // General: Look, Crumble (+ the Bricks card's hosted Wear)
  brickLookModeRow: 'lookMode',
  brickSuppressionRow: 'suppression', brickClumpingRow: 'clumping', brickTopBiasRow: `topBias|=${TOP_BIAS_DEFAULT}`,
  brickSurfaceWearRow: 'surfaceWear',
  // the regroup (owner 2026-12-28): Brick top's and On the surface's rows, now panel rows in every card
  brickWearInRow: 'wearIn', brickTopRoundRow: 'topRoundIn',
  brickReliefRow: 'invert', brickTopModeRow: 'brickTopMode|="organic"', brickCoverRow: 'cover',
  // Wall: Pattern, Accent relief, Height
  brickWallRotationRow: 'wallRotationDeg', brickLargeStonesRow: 'largeStones',
  brickWallAccentRow: 'accent.preset', brickAccentOptionsRow: 'accent.params',
  brickRusticRow_wall: 'rusticByElement.wall', brickRusticRow_brush: 'rusticByElement.brush', brickRusticRow_frame: 'rusticByElement.frame',
  brickLevelRow_wall: 'elementLevelIn.wall', brickLevelRow_frame: 'elementLevelIn.frame',
  brickFrameSillSizeRow: 'frameSillSizeIn', // sill-size (Fred 2026-12-31): the Sill size
  brickAccentLiftRow: 'accentLiftIn', // settings-overlap: the ONE Accent lift -- absent on a new board too (its value = the rule's step), so only a set value counts as changed
  // the shared rows (the active element's): Edge taper, Size & joint, the grout's colour (the element's own, else the board's)
  brickEdgeTaperRow: 'edgeByElement.*',
  brickGroutWidthRow: 'groutByElement.*', brickGroutDepth: 'groutDepthByElement.*|groutProfileByElement.*', // the one joint setting: its depth or Flush (0)
  brickGroutColorSwatch: 'groutPaintByElement.*.color|groutPaint.color', brickGroutColorNone: 'groutPaintByElement.*.color|groutPaint.color',
  brickGroutEdge: 'groutPaintByElement.*.paintInsetIn|groutPaint.paintInsetIn',
  // Frame: Offset, Fan centre, Frame crumble, Window surround
  brickFrameOffsetRow: `frameOffset.distance|=${LEGACY_FRAME_OFFSET.distance}`,
  brickFrameFanCentreRow: 'frameFanCentre',
  brickSuppressFrame: 'suppressFrame|=false', brickFrameSuppressionRow: `frameSuppression|=${FRAME_SUPPRESSION_DEFAULT}`,
  brickWindowSurroundRow: 'windowSurround',
  brickFrameOrnamentsRow: 'frameOrnaments', // ornament-families (Fred 2026-12-31): the stone families' picks
  // (Strokes: the raised mode's row left with it -- Fred 2026-12-27, the Grout cut is a tool; the Brick stroke's Lift and
  // Stripes are its top-bar options, read per stroke)
});
function stampBrickSettings(doc = document) {
  for (const [id, path] of Object.entries(BRICK_SETTING_OF)) doc.getElementById(id)?.setAttribute(BRICK_SETTING_ATTR, path);
}

export function initBrickPanel() {
  stampBrickSettings();
  setBrickRemovalsSource(() => P.brickSettings && P.brickSettings.removals); // the strokes' removal records (Fred 2026-12-28)
  // the Remove row + the stale-records note follow every canvas change (a stroke's redraw, Undo / Redo, a restored board)
  onPageEvent('removeRowCommit', 'editorCommit', () => queueMicrotask(() => { renderRemoveRow(); _syncLayWarnings(); }));
  onPageEvent('removeRowRestored', 'brickSettingsRestored', () => queueMicrotask(() => { renderRemoveRow(); _syncLayWarnings(); }));
  _jointBaseline(); // grout per element: the sets at init are the baseline, not a set change
  onPageEvent('spacingHint', 'bricksGenerated', (e) => updateSpacingHint(e.detail?.groutWidthIn));
  // brick regions (Fred 2026-12-25): a brick row picked in the main app (main/layer-stack.js FEATURE_PANEL_REGIONS.brick
  // event) -- the panel edits that region ('bricks' = General); the editor's own row pick does it there
  onPageEvent('cardRegion', 'brickCardRegionChanged', (e) => {
    const d = e.detail || {};
    if (!d.main || d.region == null) return;
    const want = d.region === 'bricks' ? null : d.region;
    if ((activeBrickRegion() || {}).id !== (want || undefined)) selectBrickRegion(want);
  });
  // setTimeout(0): this listener's own registration order relative to the generic param-input
  // binding that actually writes P.spacing isn't declared anywhere -- deferring one tick guarantees
  // P.spacing already reflects the new value by the time the hint re-reads it, regardless of order.
  document.getElementById('spacing')?.addEventListener('change', () => setTimeout(() => updateSpacingHint(), 0));
  // F35 item 16 follow-up: the hint now targets the EFFECTIVE export resolution, which these two
  // controls can also change -- same deferred-by-one-tick convention as #spacing above.
  document.getElementById('exportSpacing')?.addEventListener('change', () => setTimeout(() => updateSpacingHint(), 0));
  document.getElementById('sameAsDisplayResolution')?.addEventListener('change', () => setTimeout(() => updateSpacingHint(), 0));
  updateSpacingHint();

  document.getElementById('editorTabBrick')?.addEventListener('click', () => setEditorTab('brick'));
  // F35 item 16 follow-up: re-sync which panel (Brick's own settings vs the shared Layers panel)
  // shows every time the Brick tab itself becomes active -- syncToolButtons (called from
  // selectTool/deselectTool already) only runs on a TOOL change, not a bare tab switch, so entering
  // the tab with no tool yet picked needs its own trigger here.
  onPageEvent('toolButtons', 'editorTabChanged', (e) => { if (e.detail?.tab === 'brick') syncToolButtons(); else syncStartHint(); });
  renderToolList(document.getElementById('editorToolbarBrick'));
  syncToolButtons();
  renderFramePresetList(document.getElementById('brickFramePresetList'));
  document.getElementById('brickFrameBottomEdge_on')?.addEventListener('click', () => setFrameBottomEdge(true)); // Fred 2026-12-27
  document.getElementById('brickFrameBottomEdge_off')?.addEventListener('click', () => setFrameBottomEdge(false));
  document.getElementById('brickFrameSills')?.addEventListener('change', (e) => setFrameSills(e.target.checked));
  // sill-size (Fred 2026-12-31): the Sill size -- a slider + number pair through the one binder (drag re-lays live, release is one step)
  bindSlider('brickFrameSillSizeSlider', 'brickFrameSillSize', 'frameSillSizeIn', parseFloat, 'generate');
  renderFrameFanCentreList(document.getElementById('brickFrameFanCentreList')); // T86 item 16e
  document.getElementById('brickFrameOffsetDistance')?.addEventListener('change', (e) => setFrameOffset(e.target.value));
  syncFrameOffsetControl();
  syncFramePresetButtons();
  renderBrushPresetList(document.getElementById('brickBrushPresetList'));
  syncBrushPresetButtons();
  renderWallPatternList(document.getElementById('brickPatternList'));
  syncWallPatternButtons();
  renderAccentList(document.getElementById('brickAccentList'));
  renderElementAccentRows(); // the Frame bands' + the Brush's Accent rows
  onPageEvent('heightPicksEsc', 'keydown', (e) => { if (e.key === 'Escape' && _heightPicks.length) { _clearHeightPicks(); renderHeightPickRow(); } }); // Heights: Esc clears the picked bricks
  // item 41: opening the builder renders its grid + previews (279 ms blocked at 900 px / CPU x4): its pill paints first
  document.getElementById('brickAccentCustomOpen')?.addEventListener('click', () => (_builder.open ? closePatternBuilder()
    : withLoadingStageShownFirst('openBuilder', openPatternBuilder)));
  syncAccentControls();
  syncBrickSizePresetButtons();
  renderQuickSettings(document); // brick regions: General's board-wide rows (each in its declared host)
  renderFinishRow(document.getElementById('brickFinishToggle')); // the regroup: Brick top's Finish
  document.getElementById('brickBtnCoverCover')?.addEventListener('click', () => setBrickCover(true));
  document.getElementById('brickBtnCoverAdd')?.addEventListener('click', () => setBrickCover(false));

  renderSetRow(document.getElementById('brickSetRow')); // item 23: from the brick sets' declarations

  bindBrickSizeControls();
  // the joint WIDTH is per element (setElementGrout); depth + profile stay board-wide (bindGroutField)
  const groutBox = document.getElementById('brickGroutWidth');
  const groutSettle = settleAfterTyping('generate');
  groutBox?.addEventListener('input', (e) => { setElementGrout(_jointKind(), e.target.value, 'onDrag'); groutSettle(); });
  groutBox?.addEventListener('change', (e) => setElementGrout(_jointKind(), e.target.value, 'onRelease'));
  // F35 item 55: the grout paint -- the app's colour mosaic, None, and the Edge (paint inset)
  const swatch = document.getElementById('brickGroutColorSwatch');
  // paint only: the re-mask's loading card first (the Bricks regroup 2026-12-28: the layer's grout colour is the only one now --
  // matrix blind measured 124 ms frozen before the card at phone CPU x4, as the retired quick row's 'heightMask' stage did)
  swatch?.addEventListener('click', (e) => { e.stopPropagation(); openColorMosaic(swatch, (hex) => withLoadingStageShownFirst('heightMask', () => setGroutPaint({ color: hex }))); });
  document.getElementById('brickGroutColorNone')?.addEventListener('click', () => withLoadingStageShownFirst('heightMask', () => setGroutPaint({ color: null })));
  document.getElementById('brickGroutEdge')?.addEventListener('change', (e) => setGroutPaint({ paintInsetIn: e.target.value }));
  syncGroutPaintRow();
  document.getElementById('brickLook_colour')?.addEventListener('click', () => setLookMode('colour'));
  document.getElementById('brickLook_height')?.addEventListener('click', () => setLookMode('height'));
  syncLookModeRow();
  renderColourRow();
  applyBrickPalette(P.brickSettings);
  // F35 item 18: the joint recess depth, height-only (per element); owner 2026-12-28: the one joint setting, 0 = flush
  bindGroutField('brickGroutDepth', 'groutDepth', 'surface', (v) => _writeJointDepth(v));
  _renderLookResets(); // the Size & joint section's ↺ (ELEMENT_LOOK_RESETS)
  // F35 item 18 (3): Relief + Max Height moved to the main sidebar -- 'auto' there (re-lay at once)
  document.getElementById('brickBtnReliefRaised')?.addEventListener('click', () => setInvert(false, 'auto'));
  document.getElementById('brickBtnReliefCarved')?.addEventListener('click', () => setInvert(true, 'auto'));
  for (const w of WALL_SITS) document.getElementById(WALL_SITS_BUTTON[w.id])?.addEventListener('click', () => setBrickTopMode(w.id));
  document.getElementById('brickRaisedLevel')?.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    P.brickSettings[BRUSH_RAISED.levelKey] = v;
    notifyChange();
  });
  // item 68: the typed / stepped level is one settings step once it is committed ('change'), not one per keystroke
  document.getElementById('brickRaisedLevel')?.addEventListener('change', () => commitBrickSetting('settings'));
  renderStripeBrickStyles(document.getElementById('stripeBrickStyles'));
  document.getElementById('stripeThree')?.addEventListener('change', () => { syncStripeBrickStyles(); });
  onPageEvent('stripeContext', 'editorTabChanged', () => syncStripePanelContext());
  registerToolBarTab('brick', { tool: brickToolBarKey, build: buildBrickBarItem, sync: syncBrickBarItem }); // the context bar's Brick rows follow the armed tool / sub-tool
  // WEAR, ONE SLIDER (Fred 2026-12-28): the Wear writes its Wear depth too, on the line (editor/brick-surface-styles.js)
  bindSlider('brickSurfaceWearSlider', 'brickSurfaceWear', 'surfaceWear', (v) => Math.max(0, Math.min(1, parseFloat(v))), 'surface',
    (w) => { _wearDepthKept = false; return { wearIn: wearInAtWear(w) }; });
  // a 'stand' board's top rounding + wear (owner 2026-12-27): inches, height-only; the Wear depth row is retired (shown only on
  // a saved board off the Wear's line: syncWearDepthRow), still bound so that value can be changed
  bindSlider('brickTopRoundSlider', 'brickTopRound', 'topRoundIn', parseFloat, 'surface');
  for (const id of ['brickWearInSlider', 'brickWearIn']) for (const t of ['input', 'change']) document.getElementById(id)?.addEventListener(t, () => { _wearDepthKept = true; });
  bindSlider('brickWearInSlider', 'brickWearIn', 'wearIn', parseFloat, 'surface');
  // Fred 2026-10-11 (EDGE TAPER): the active element's shoulder width, its range from the declaration
  for (const id of ['brickEdgeTaperSlider', 'brickEdgeTaper']) {
    const el = document.getElementById(id);
    if (el) Object.assign(el, { min: String(EDGE_TAPER.minIn), max: String(EDGE_TAPER.maxIn), step: String(EDGE_TAPER.stepIn) });
  }
  const edgeSettle = settleAfterTyping('surface');
  document.getElementById('brickEdgeTaperSlider')?.addEventListener('input', (e) => setElementEdge(_jointKind(), e.target.value, 'onDrag'));
  document.getElementById('brickEdgeTaperSlider')?.addEventListener('change', (e) => setElementEdge(_jointKind(), e.target.value, 'onRelease'));
  document.getElementById('brickEdgeTaper')?.addEventListener('input', (e) => { setElementEdge(_jointKind(), e.target.value, 'onDrag'); edgeSettle(); });
  document.getElementById('brickEdgeTaper')?.addEventListener('change', (e) => setElementEdge(_jointKind(), e.target.value, 'onRelease'));
  syncEdgeTaperRow();
  for (const kind of BRICK_KINDS) {
    document.getElementById(`brickLevel_${kind}`)?.addEventListener('change', (e) => setElementLevel(kind, e.target.value));
  }
  // settings-overlap: the one Accent lift -- a slider + number pair through the same binder as the Height (drag re-lays live,
  // release is one step); the raised <-> sunk icons follow in syncAccentLiftRow, which every commit runs
  bindSlider('brickAccentLiftSlider', 'brickAccentLift', 'accentLiftIn', parseFloat, 'generate');
  syncAccentLiftRow();
  // F35 item 29 (a): Rustic per element -- applies on release / Enter (the Wall re-lays; Brush = next strokes)
  for (const kind of RUSTIC_ELEMENTS) {
    document.getElementById(`brickRusticSlider_${kind}`)?.addEventListener('change', (e) => setRustic(kind, e.target.value));
    document.getElementById(`brickRustic_${kind}`)?.addEventListener('change', (e) => setRustic(kind, e.target.value));
  }
  document.getElementById('brickBtnProfileStripped')?.addEventListener('click', () => setProfile('bricks'));
  document.getElementById('brickBtnProfileContinuous')?.addEventListener('click', () => setProfile('continuous'));
  renderBrushStripesRow(document.getElementById('brickBrushStripesToggle')); // the Brick stroke's Stripes chips
  document.getElementById('brickBtnOrientationStretcher')?.addEventListener('click', () => setOrientation('stretcher'));
  document.getElementById('brickBtnOrientationSoldier')?.addEventListener('click', () => setOrientation('soldier'));
  bindSlider('brickReliefHeightSlider', 'brickReliefHeight', 'reliefIn', parseFloat, 'auto');
  // F35 item 21: a LAYOUT setting -- the editor marks it pending (Generate)
  bindSlider('brickLargeStonesSlider', 'brickLargeStones', 'largeStones', (v) => Math.max(0, Math.min(1, parseFloat(v))));
  bindSlider('brickSuppressionSlider', 'brickSuppression', 'suppression');
  bindSlider('brickClumpingSlider', 'brickClumping', 'clumping');
  // item 9: the crumble's top bias (General), the frame's own crumble + the window surround (Frame tab)
  bindSlider('brickTopBiasSlider', 'brickTopBias', 'topBias');
  bindSlider('brickFrameSuppressionSlider', 'brickFrameSuppression', 'frameSuppression');
  document.getElementById('brickSuppressFrame')?.addEventListener('change', (e) => setFrameCrumble(e.target.checked));
  renderWindowSurround();
  onPageEvent('windowSurround', 'frameRecordChanged', () => syncWindowSurround());
  const settleSeed = settleAfterTyping('generate'); // item 27: a typed seed re-lays once the typing pauses
  document.getElementById('brickSeed')?.addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10);
    if (!Number.isFinite(v)) return;
    P.brickSettings.seed = v;
    commitBrickSetting('generate', 'onDrag');
    settleSeed();
  });
  document.getElementById('brickBtnRandomSeed')?.addEventListener('click', () => setSeed(newBrickSeed()));
  document.getElementById('brickGenerate')?.addEventListener('click', () => generateNow()); // item 39: a new seed, every element
  if (!_requiresFlushBound) { // once per page (a document listener per init re-ran every handler)
    _requiresFlushBound = true;
    for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, flushControlRequires, true); // commitBrickSetting's deferred sync
  }
  onPageEvent('editorCommit', 'editorCommit', () => { _relayIfBrushChanged(); syncControlRequires(); syncStartHint(); syncWallAreaHint(); });
  onPageEvent('controlRequires', 'bricksGenerated', () => syncControlRequires()); // audit v2 N5: bricks now laid
  onPageEvent('samePick', 'click', _noteSamePick, true); // bricks audit 2: a lit choice tapped again re-lays nothing
  onPageEvent('controlRequiresFrame', 'frameRecordChanged', () => syncControlRequiresSoon()); // item 74b: a new outline, new corner facts
  onPageEvent('frameQuoinResync', 'editorLayersChanged', () => syncCornersRowsSoon()); // corners-resync: the rows read the settled frame
  // Fred 2026-10-14 ("suggest, don't hide"): a new template re-ORDERS the preset list (its family's first) -- it never
  // changes the board's own preset (it used to rewrite frameBandPreset to the family default, on load too)
  onPageEvent('frameFamilyCheck', 'frameRecordChanged', () => {
    const container = document.getElementById('brickFramePresetList');
    if (container) renderFramePresetList(container);
    syncFramePresetButtons();
  });
  // the frame changed (template, shape): re-lay once it settles (item 27 -- the editor too; a template with no
  // contour clears the Frame). Wired ONCE per page (onPageEvent): it RE-LAYS, so a second copy would re-lay twice
  onPageEvent('frameRelay', 'frameRecordChanged', (e) => _scheduleFrameRelay(!!(e && e.detail && e.detail.restored)));
  // 2026-10-07: the board size is part of the frame key (_frameKey) -- a new board re-lays too, once the editor has it
  onPageEvent('frameRelayBoard', 'editorBoardResized', () => {
    if (!_boardRelayHoldClose) _boardRelayHoldClose = joinRebuildHold('brick-relay');
    _scheduleFrameRelay();
  });
  // Audit B1 + v2 N2: P.brickSettings was replaced (Cancel, session restore, project load, global undo --
  // app-init.js announceBrickSettingsRestored). A load swaps in a NEW object: an armed Brush keeps
  // reading the editor's own reference, so it is re-pointed too.
  onPageEvent('settingsRestored', 'brickSettingsRestored', () => {
    _jointBaseline(); // a replaced P.brickSettings: its sets are the new baseline, not a set change
    const editor = typeof window !== 'undefined' ? window.svgEditor : null;
    if (editor && editor._brickSettings) editor._brickSettings = P.brickSettings;
    // the Area brush width (its own undo step, seat D 2026-10-09): the brush's live width and its chips follow too
    if (editor) editor._brickAreaWidthIn = Number(P.brickSettings.wallAreaWidthIn) || 1;
    applyBrickPalette(P.brickSettings);
    renderWallAreaRow();
    syncToolAvailability();
    _wearDepthKept = false; // a loaded / undone board: the retired Wear depth row reads its own pair
    syncControlsFromState();
  });

  syncControlsFromState();
}

export function setSeed(v, commit = 'generate') {
  P.brickSettings.seed = v;
  const field = document.getElementById('brickSeed');
  if (field) field.value = v;
  commitBrickSetting(commit);
}
