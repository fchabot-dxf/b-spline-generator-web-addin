/**
 * main/height-panel.js -- HEIGHT-PAINTER slice 1 (HEIGHT-PAINTER-DESIGN.md): the editor's Height tab. Paint height patches
 * -- placeable rectangles of heights in inches (core/height/layer.js) -- ON the shared editor canvas (the advisor's
 * amendment 2, Fred: "tabs content carry over visually"): each patch is a hill-shaded image in the editor's own coordinate
 * space, in the same group the photo footprint draws in, visible in every tab (faded outside this one). The brush is the
 * editor gesture mode 'heightBrush' (editor/editor-height-tool.js); this module is its `editor._heightTool`.
 *
 * The panel and the rail are RENDERED from one declared table, HEIGHT_CONTROLS (a new setting is one entry). The brush
 * settings are UI state (this session); every patch setting lives in its own record, P.heightLayers[i]. COPY-ON-WRITE like
 * the STL panel: a write builds a new list holding a new record and assigns it to P.heightLayers (the history and the
 * editor's undo part hold the old list by reference). A stroke commits ONCE on release: encode (core/height/raster.js),
 * then the new record, then ONE editor undo step (the 'heightLayers' undo part rides in it) and the session save.
 * Nothing here rewrites a loaded board (AGENTS.md rule 3): a control writes only when the user moves it.
 */
import { P, scheduleSessionSave, lastResult } from '../core/state.js';
import { scheduleUndoSnapshot } from '../core/history.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { encodeRaster, decodedRaster, ensureRasterDecoded, RASTER_ENC, RASTER_ENC_U16 } from '../core/height/raster.js';
import { BRUSH_DEFAULTS, BRUSH_MODES, BRUSH_FALLOFFS, BRUSH_TIPS, BRUSH_TIP_KEYS, STAMP_SHAPES, STAMP_DEFAULTS, BRUSH_ALT_MODE, brushFalloff, createStroke, curveFromPoints, curvePointsFromProfile, stampBrush } from '../core/height/brush.js';
import { liftPiece, placePiece, shiftMask, offGridCount, pieceExtent, padGrid, padLift } from '../core/height/move.js';
import { getHeightStockReport, stockMessage, stockRoomMessage, stockRoomShort } from '../core/stock.js';
import { _isTypingTarget } from '../editor/dom.js';
import { newHeightLayer, newHeightId, normaliseHeightLayer, boardToPatchPixel, patchMapper, pictureCorners, sampleRaster, HEIGHT_PX_PER_IN, HEIGHT_NEW_FIELDS } from '../core/height/layer.js';
import {
  PATCH_LAYER_BLENDS, BASE_LAYER_ID, IMAGE_MAPPING_DEFAULTS, layerHeights, mapImageValue, heightToGrey, isLayered, patchLayers, patchGrid, layeredRecord, patchComposite, compositeKey, ensurePatchDecoded, patchRasters, normaliseMapping,
  textSourceOf, textLayerOfPatch, textPlacementNow,
} from '../core/height/compose.js';
import { shadeRaster, shadeSize, HEIGHT_LOOKS } from '../core/height/shade.js';
import { rectMask, ellipseMask, lassoMask, featherMask, invertMask, maskOutline, maskFromSvg, maskAny, SELECTION_COMBINE, combineMasks, wandMask, boardHeightsOnPatch, profileFeatherMask } from '../core/height/selection.js';
import { getLayerSvg } from '../editor/editor-io.js';
import { GRADIENT_DEFAULTS, applyGradient } from '../core/height/gradient.js';
import { FILL_DEFAULTS, applyFill } from '../core/height/fill.js';
import { HEIGHTMAP_LOADERS, decodeHeightmap, resampleToGrid, mappingFromName, layImageIntoGrid } from '../core/height/import.js';
import { exportHeightmapPng } from '../core/height/export.js';
import { applyLayerTransform } from '../core/stamp/transform.js';
import { orderAfterSplit, heightKey } from '../core/stamp/order.js';
import { registerUndoPart } from '../editor/undo-parts.js';
import { commitEdit } from '../editor/editor-commit.js';
import { EDITOR_TAB_FOCUS } from '../editor/editor-frame-profile.js';
import { setEditorTab, getEditorTab } from './editor-tabs.js';
import { createDrawerTree } from './drawer-tree.js';
import { toolGlyphSvg } from '../editor/tool-icons.js';
import { uiIconSvg, uiIconEl, paintUiIcon } from '../core/icons.js';
import { EDITOR_TOOL_BAR, TOOL_BAR_END, TOOL_BAR_IDS, TOOL_BAR_ICONS, registerToolBarTab, syncToolBar, toolBarParked, pictoButton } from './editor-tool-bar.js';
import { attachControlHelp } from './control-help.js';
import { mountIconGrid } from './icon-select.js';
import { externalPressure } from '../core/height/pressure-source.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { downloadName } from '../core/download-name.js';
import { SEAT_CHIPS, seatChipOf, seatChipWrite, surfaceFollowView, surfaceFollowWrite, surfaceFollowStored, TEXTURE_INERT_WHY, OVER_INERT_WHY } from '../core/stamp/pass-fields.js'; // the seat rows (seating review 2026-12-27)
import { greyWithWhy } from './brick-control-requires.js';
import { UI_LABELS } from '../core/frame-labels.js';
import { setCanvasSideSource, syncCanvasSide, canvasSide, recordSide } from '../editor/back-view.js';
import { applyLayerState } from '../editor/layers.js';
// the Select tool's layer box (Fred 2026-12-29): the Vector Select's own handles (layout, size, hit-test, scale floor) and the
// placement / render-from-source rules (core/height/layer-place.js)
import { transformHandleLayout, transformHandleSize, hitTestHandle, minScaleFactor, APP_HANDLE_STROKE } from '../editor/editor-transform-handles.js';
import { cornerScale } from '../editor/handle-edit.js';
import { xformOf, isContent, contentExtent, cropGrid, placeOf, placeCorners, inPicture, insidePlace, movedPlace, scaledPlace, turnedPlace, xformRecord, renderPlace, previewPlace, normTurn } from '../core/height/layer-place.js';

/** The canvas view: the shaded picture's longest side in pixels (display only; the raster keeps its 100 px/in). */
export const HEIGHT_VIEW = Object.freeze({
  maxImagePx: 512,
  outline: '#7a4fd6', ring: '#7a4fd6', halo: '#ffffff',
});

export const HEIGHT_GROUPS = Object.freeze([
  // the Brush AND the Eraser (HEIGHT_TOOLS rows with rush) share this section: the picker + the brush settings (slice 3b)
  // `inBar` (the context bar, owner 2026-11-27): a TOOL's settings -- no side-panel section; its controls are built once in the
  // bar's parked home (each `heightCtl_<id>`) and the tool's row of the bar (main/editor-tool-bar.js EDITOR_TOOL_BAR.height)
  // shows them, on the bar or in its '⋯'
  Object.freeze({ id: 'brush', label: 'Brush', note: 'Alt while painting: Raise <-> Lower', showWhen: (ctx) => !ctx || usesBrush(ctx.tool), inBar: true }),
  // owner 2026-11-27 ("profile is something i'd want in the sidebar, because it's visual"; "if it's too big we'll keep them in the
  // sidebar"): the brush's VISUAL choices -- the Tip and the Falloff (icon pickers, main/icon-select.js), the custom falloff curve --
  // and the sliders the bar's six have no room for (Hardness, Flow, Amount, Set height) stay in the side panel, the brush's section
  Object.freeze({ id: 'brushShape', label: 'Brush', showWhen: (ctx) => !ctx || usesBrush(ctx.tool) }),
  Object.freeze({ id: 'patch', label: 'Patch', note: 'inches from the board centre; +Y is up the screen' }),
  Object.freeze({ id: 'stamp', label: 'Stamp' }),
]);

/** The brush modes that are a TOOL of their own (a HEIGHT_TOOLS row whose `brush.mode` it is): the Brush's Mode row never
 *  offers them. erase = the Eraser (Fred 2026-11-22); smooth = the Blur (owner 2026-12-24, "lets just make a blur tool instead
 *  of inside brush"). The brush mode is session UI state only (never in a saved board, the session copy or a tool default). */
export const BRUSH_TOOL_MODES = Object.freeze({ erase: 'eraser', smooth: 'blur' });
const MODE_LABELS = Object.freeze({ raise: ['▲', 'Raise', 'Add height'], lower: ['▼', 'Lower', 'Take height away'], set: ['＝', 'Set', 'Move toward the target height'], smooth: ['≈', 'Smooth', 'Blur the heights under the brush'], erase: ['⌫', 'Erase', 'Back to 0 (no effect on the board)'] });

/**
 * Every control, once. target 'brush' = the brush (UI state, key `path[0]`), 'patch' = the ACTIVE patch's record (`path`).
 * kind 'slider' (range + number), 'choice' (segmented buttons), 'check' or 'curve' (the falloff curve widget). An entry's optional\n * showWhen(brush, patch) hides its control while false; lsoSet(prev, next, brush) (choice) returns extra brush keys to write with it. `range(P)` is only the slider's travel, NOT a
 * rule: a typed value outside it is stored as typed (no clamp; AGENTS.md "ask before any clamp").
 */
/** The Tip row's icons (slice 3c): each tip's footprint (BRUSH_TIPS box; the chisel at its seed roundness), 18 px. */
function tipIcon(key) {
  const tip = BRUSH_TIPS[key] || BRUSH_TIPS.round, ink = HEIGHT_VIEW.outline, k = tip.seedRoundness || 1, r = 7, ry = Math.max(1.5, r * k);
  const shape = tip.box === 'rect'
    ? `<rect x="${9 - r}" y="${(9 - ry).toFixed(1)}" width="${2 * r}" height="${(2 * ry).toFixed(1)}" fill="${ink}" fill-opacity="0.3" stroke="${ink}" stroke-width="1.5"/>`
    : `<circle cx="9" cy="9" r="${r}" fill="${ink}" fill-opacity="0.3" stroke="${ink}" stroke-width="1.5"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" style="flex:none;">${shape}</svg>`;
}
/** A stamp shape's outline (BRUSH_TIPS `rings`, its dist frame at R = 1) as an SVG path at scale `s` round [x, y]: +v is UP
 *  (SVG y down), turned `deg` counter-clockwise. The Shape picker's icons and the Stamp cursor draw from it. */
function stampPath(key, s, x = 0, y = 0, deg = 0) {
  const tip = BRUSH_TIPS[key] || BRUSH_TIPS.round, a = (deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const f = (n) => String(Math.round(n * 1e5) / 1e5); // (the module's fmt is declared below: the table's icons are made first)
  return tip.rings.map((ring) => `M${ring.map(([u, v]) => `${f(x + s * (cs * u - sn * v))} ${f(y - s * (sn * u + cs * v))}`).join('L')}Z`).join('');
}
/** The Stamp Shape picker's icons: each shape's outline (stampPath) filling its bounding circle, 18 px (the tile scales it). */
function stampIcon(key) {
  const ink = HEIGHT_VIEW.outline, tip = BRUSH_TIPS[key] || BRUSH_TIPS.round;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" style="flex:none;"><path d="${stampPath(key, 8 / tip.circumR, 9, 9)}" fill="${ink}" fill-opacity="0.3" fill-rule="evenodd" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}
/** The Falloff row's icons (slice 3c): each profile across the brush (hardness 0, so the shape shows), 26 x 18 px. Custom
 *  is drawn as an example curve with its points (it is the user's own). */
function falloffIcon(key) {
  const ink = HEIGHT_VIEW.outline;
  const custom = BRUSH_FALLOFFS[key] && BRUSH_FALLOFFS[key].custom;
  const ex = custom ? curveFromPoints([[0, 0.55], [0.45, 1], [1, 0]]) : null;
  const pts = [];
  for (let i = 0; i <= 26; i++) { const t = Math.abs(i / 13 - 1); pts.push(`${i.toFixed(1)} ${(16 - 13 * (ex ? ex(t) : brushFalloff(t, 1, 0, key))).toFixed(1)}`); }
  const dots = custom ? [[0, 0.55], [0.45, 1]].map(([t, v]) => `<circle cx="${(13 + 13 * t).toFixed(1)}" cy="${(16 - 13 * v).toFixed(1)}" r="1.6" fill="${ink}"/>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 18" width="26" height="18" aria-hidden="true" style="flex:none;"><path d="M0 16L${pts.join('L')}L26 16Z" fill="${ink}" fill-opacity="0.35" stroke="${ink}" stroke-width="1.2"/>${dots}</svg>`;
}
const sameCurve = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

export const HEIGHT_CONTROLS = Object.freeze([
  // slice 5 (Fred 2026-11-23): INVERT -- the brush paints the opposite (Raise <-> Lower, Set T paints -T; Smooth / the Eraser
  // unaffected); applied once, at the stroke's setup (strokeBrush); Alt while painting flips it once more for that stroke
  { id: 'invert', group: 'brush', target: 'brush', kind: 'choice', path: ['invert'], label: 'Paint', showWhen: (b, p, ctx) => !ctx || !toolOwnMode(ctx.tool),
    options: [[false, 'Normal', 'Paint as set'], [true, '⇅ Inverted', 'Paint the opposite: Raise <-> Lower, a Set height T paints -T (Alt flips it for one stroke)']] },
  // Fred 2026-11-22 (slice 3b): ONE Brush tool on the rail; its modes are this row in the panel, and erase is the Eraser tool;
  // owner 2026-12-24 ("lets just make a blur tool instead of inside brush"): smooth is the Blur tool -- Raise / Lower / Set here
  { id: 'mode', short: 'Mode', group: 'brush', target: 'brush', kind: 'choice', path: ['mode'], label: 'Mode', showWhen: (b, p, ctx) => !ctx || !toolOwnMode(ctx.tool),
    options: BRUSH_MODES.filter((m) => !BRUSH_TOOL_MODES[m]).map((m) => [m, MODE_LABELS[m][1], MODE_LABELS[m][2]]) },
  // Fred 2026-11-22 (slice 3c, "we just pick square or round and pick separately a falloff profile"): no presets -- the TIP
  // row, then the FALLOFF row, each option with its own small drawn icon (an option's 4th entry, read by renderControl)
  // (the brush's own tips: BRUSH_TIPS rows with `brush`; the Stamp's shapes are its own picker, stampShape)
  { id: 'tip', group: 'brushShape', target: 'brush', kind: 'choice', picker: true, path: ['tip'], label: 'Tip', showWhen: (b, p, ctx) => !ctx || !isStampTool(ctx.tool),
    options: BRUSH_TIP_KEYS.map((k) => [k, BRUSH_TIPS[k].label, BRUSH_TIPS[k].title, tipIcon(k)]),
    // a tip with a declared seedRoundness (the chisel's flat blade) starts there while the roundness is still 1
    alsoSet: (prev, next, brush) => (next !== prev && BRUSH_TIPS[next] && BRUSH_TIPS[next].seedRoundness && brush.roundness === 1 ? { roundness: BRUSH_TIPS[next].seedRoundness } : null) },
  // Fred 2026-11-22: the shape of the roll-off outside the hard core (core/height/brush.js BRUSH_FALLOFFS)
  { id: 'falloff', group: 'brushShape', target: 'brush', kind: 'choice', picker: true, path: ['falloff'], label: 'Falloff',
    options: Object.entries(BRUSH_FALLOFFS).map(([k, p]) => [k, p.label, p.title, falloffIcon(k)]),
    // Custom starts from the shape the brush had: while the curve is still the default, seed it from the previous profile
    alsoSet: (prev, next, brush) => (next === 'custom' && prev !== 'custom' && BRUSH_FALLOFFS[prev] && !BRUSH_FALLOFFS[prev].custom && sameCurve(brush.customCurve, BRUSH_DEFAULTS.customCurve)
      ? { customCurve: curvePointsFromProfile(prev, 6) } : null) },
  // Fred 2026-11-22: a small widget to design a custom falloff (points [t, value]; t 0 = the hardness edge, 1 = the rim)
  // slice 5 (Fred 2026-11-23): its values run -1..1 (valueRange; the part below 0 paints the opposite: a moat round a bump).
  // A curve control without valueRange keeps the box's 0..1 (the gradient's and the feather's curves).
  { id: 'customCurve', group: 'brushShape', target: 'brush', kind: 'curve', path: ['customCurve'], label: 'Custom falloff', valueRange: [-1, 1], showWhen: (brush) => brush.falloff === 'custom' },
  { id: 'sizeIn', short: 'Size', group: 'brush', target: 'brush', kind: 'slider', path: ['sizeIn'], label: 'Size (in)', step: 0.01, range: () => [0.02, 4] },
  { id: 'hardness', group: 'brushShape', target: 'brush', kind: 'slider', path: ['hardness'], label: 'Hardness', step: 0.01, range: () => [0, 1], note: '1 = a hard edge, 0 = all soft' },
  { id: 'opacity', short: 'Opacity', group: 'brush', target: 'brush', kind: 'slider', path: ['opacity'], label: 'Opacity', step: 0.01, range: () => [0, 1], note: 'the most one stroke can do' },
  { id: 'flow', group: 'brushShape', target: 'brush', kind: 'slider', path: ['flow'], label: 'Flow', step: 0.01, range: () => [0, 1], note: 'how fast a stroke builds up to its opacity' },
  { id: 'spacing', group: 'brush', target: 'brush', kind: 'slider', path: ['spacing'], label: 'Spacing (x size)', step: 0.01, range: () => [0.01, 1] },
  { id: 'amountIn', group: 'brushShape', target: 'brush', kind: 'slider', path: ['amountIn'], label: 'Amount (in, raise / lower)', step: 0.005, range: () => [0, 1],
    help: 'The height one full stroke adds (Raise) or takes away (Lower) on the paint layer: its height over the surface.', showWhen: (b, p, ctx) => !ctx || !toolOwnMode(ctx.tool) },
  { id: 'targetIn', group: 'brushShape', target: 'brush', kind: 'slider', path: ['targetIn'], label: 'Set to height (in)', step: 0.005, range: () => [-1, 1.5], showWhen: (b, p, ctx) => !ctx || !toolOwnMode(ctx.tool),
    note: '0 = transparent (no effect on the board)',
    help: 'The painted height it moves toward, from the surface under the patch (0 = no change); Carved flips it.' },
  { id: 'pressureSize', group: 'brush', target: 'brush', kind: 'check', path: ['pressureSize'], label: 'Pen pressure → size' },
  { id: 'pressureOpacity', group: 'brush', target: 'brush', kind: 'check', path: ['pressureOpacity'], label: 'Pen pressure → opacity' },
  { id: 'posX', group: 'patch', target: 'patch', kind: 'slider', path: ['position', 'x'], label: 'X', step: 0.05, range: (p) => [-p.widthIn, p.widthIn] },
  { id: 'posY', group: 'patch', target: 'patch', kind: 'slider', path: ['position', 'y'], label: 'Y', step: 0.05, range: (p) => [-p.heightIn, p.heightIn] },
  { id: 'rotation', group: 'patch', target: 'patch', kind: 'slider', path: ['rotation'], label: 'Turn (degrees)', step: 1, range: () => [-180, 180] },
  { id: 'sizeW', group: 'patch', target: 'patch', kind: 'slider', path: ['sizeIn', 'w'], label: 'Width (in)', step: 0.05, range: (p) => [0.1, 2 * p.widthIn],
    note: 'a new size stretches the painting' },
  { id: 'sizeH', group: 'patch', target: 'patch', kind: 'slider', path: ['sizeIn', 'h'], label: 'Height (in)', step: 0.05, range: (p) => [0.1, 2 * p.heightIn] },
  { id: 'raise', group: 'stamp', target: 'patch', kind: 'choice', path: ['raise'], label: 'Relief',
    options: [[true, 'Raised', 'The painted heights stand out of the surface'], [false, 'Carved', 'The painted heights are cut into the surface']] },
  // SITS ON THE BOARD + ORGANIC <-> FLAT + TEXTURE (seating review, coordinator for Fred 2026-12-27): the sidebar card's seat
  // rows in the editor's Pixel Stamp branch too -- the same declarations (core/stamp/pass-fields.js SEAT_CHIPS /
  // surfaceFollowView / surfaceFollowWrite). A control's `read(src)` / `write(rec, v)` (this table's derived-value form):
  // the value shown is read from the record, a write sets the fields it returns (both sliders' fields, one step).
  // `inertWhen(src)`: greyed with that sentence while it returns one (the card rows' `requires`, Texture / Over at 100 % Flat).
  { id: 'seat', group: 'stamp', target: 'patch', kind: 'choice', path: ['seat'], label: UI_LABELS.surfaceSeat,
    options: SEAT_CHIPS.map((c) => [c.id, c.label, c.hint]), read: (src) => seatChipOf(src), write: (rec, v) => seatChipWrite(rec, v) },
  { id: 'surfaceFlat', group: 'stamp', target: 'patch', kind: 'slider', path: ['surfaceFlat'], label: `${UI_LABELS.surfaceFollow} (%)`, step: 1, range: () => [0, 100],
    read: (src) => surfaceFollowView(src).flatPct, write: (rec, v) => surfaceFollowWrite(rec, { flatPct: v }),
    help: '0 % follows the surface under it; 100 % = a level plane at that surface\'s average height, plus its height and Z offset.' },
  { id: 'surfaceTexture', group: 'stamp', target: 'patch', kind: 'slider', path: ['surfaceTexture'], label: `${UI_LABELS.surfaceTexture} (%)`, step: 1, range: () => [0, 100],
    read: (src) => surfaceFollowView(src).texturePct, write: (rec, v) => surfaceFollowWrite(rec, { texturePct: v }),
    inertWhen: (src) => (surfaceFollowView(src).flatPct >= 100 ? TEXTURE_INERT_WHY : null),
    help: '0 % follows only the terrain\'s shape; 100 % follows its texture too (filter grain, Anatomy / Plant).' },
  // Cover (Fred 2026-12-27): a NEW patch's (core/height/layer.js HEIGHT_NEW_FIELDS); a saved one keeps its own, absent = Add
  { id: 'blend', group: 'stamp', target: 'patch', kind: 'choice', path: ['blend'], label: 'Over features below',
    inertWhen: (src) => (surfaceFollowStored(src) && surfaceFollowView(src).flatPct >= 100 ? OVER_INERT_WHY : null),
    options: [['cover', 'Cover', 'Hides the features under it where it is painted; still follows the terrain'],
      ['add', 'Add', 'The painted height is added to the surface'], ['max', 'Max', 'Only what stands above the surface shows; nothing is dug']] },
  { id: 'zOffset', group: 'stamp', target: 'patch', kind: 'slider', path: ['zOffset'], label: 'Z offset (in)', step: 0.005, range: () => [-1, 1],
    note: 'added where the patch is painted',
    help: 'Added everywhere the patch is painted, over its painted height (into the surface when Carved).' },
  // no "On the terrain" choice: a height patch always follows the terrain, like an SVG layer (Fred 2026-11-22, "No rigid")
  { id: 'placement', group: 'stamp', target: 'patch', kind: 'choice', path: ['placement'], label: 'Thicken',
    options: [['withSurface', 'Before thicken', 'The back follows the patch'], ['afterBack', 'After thicken', 'Top only: the back stays as it is without this patch'],
      ['onBack', 'Back', 'Carved into the back, drawn as the back is seen (the piece flipped over)']] },
]);

/**
 * HEIGHT-PAINTER slice 2: the controls of the layers and the precision tools, in the SAME shape as HEIGHT_CONTROLS and read
 * by the same renderer / setter (one mechanism; a second table only so the slice-1 table stays as it was). target 'layer' =
 * the ACTIVE layer of the active patch (`path` in that layer). Each group shows by its own showWhen(ctx).
 */
/** The canvas tools (the rail's first buttons, `data-height-tool`); the gesture each one runs is GESTURES[id] below.
 *  `leads`: the panel groups shown FIRST while the tool is active (advisor 2026-11-22: the active tool's own section
 *  on top, no scrolling past the patch and the layers to reach it); the others keep their declared order after them. */
/** Tool ids that no longer exist -> the tool that took their place (a stored / old id must open on a real tool). */
export const HEIGHT_TOOL_ALIASES = Object.freeze({ selectRect: 'marquee', selectEllipse: 'marquee' });
/** An old tool id that was one SHAPE of the Marquee: the shape it opens the Marquee on . */
export const HEIGHT_TOOL_SHAPES = Object.freeze({ selectRect: 'rect', selectEllipse: 'ellipse' });
export const HEIGHT_TOOLS = Object.freeze([
  // Fred 2026-12-29 ("the Selection tool should always be at the far left of every feature toolbar"): the Select tool is the FIRST row
  // owner 2026-11-27 ("i'd rather have a selection tool"): no separate Move tool -- a drag that starts INSIDE a selection with a
  // selection tool moves its pixels (the slice-3 lift / float / drop gesture below)
  // owner 2026-11-27: the Move tool is the 'Select' tool (the Draw tab's arrow); id 'move' kept (old stored sessions). Fred 2026-12-29
  // ("transform the text layers with the cursor ... and all the Pixel layers"): with no selection, a tap on a layer picks it and
  // shows its box -- drag inside moves, a corner scales (Shift: free ratio), the knob turns (beginLayerBox)
  Object.freeze({ id: 'move', icon: '✥', iconFrom: 'toolSelect', label: 'Select', title: 'Tap a layer: its box -- drag inside to move, a corner to scale (Shift: free ratio), the round knob to turn. With a selection: drag it (Alt+drag: the outline only; Enter drops, Esc cancels). The feature row picked: drag the whole patch. Arrows nudge', leads: ['move', 'feather'], selectionBar: true }),
  // owner 2026-11-23 ("reuse tool icons"): `iconGlyph` = the editor's shared glyph for the action (editor/tool-icons.js
  // TOOL_GLYPHS: the Brick brushes' paintbrush); `uiIcon` (the editor icon audit 2, owner 2026-12-24) = the core/icons.js
  // UI_ICONS picture of a tool no other tab has (Lucide / Fred's library); `icon` = the text left only where neither draws
  Object.freeze({ id: 'brush', icon: '🖌', iconGlyph: 'paintbrush', label: 'Brush', title: 'Paint heights: pick a brush and a mode in the panel (Alt: Raise <-> Lower)', brush: { mode: null }, leads: ['brushShape', 'tip', 'palette'] }),
  // Fred 2026-11-22 ("we need an eraser too"): the SAME brush (picker + settings), its mode 'erase' (toward transparent 0)
  // owner 2026-11-23 ('⌫' read as a keyboard backspace): `iconFrom` = the Draw tool button whose own svg this tool wears (the
  // one icon source; `icon` stays the fallback where that button is absent); `iconDashed`: drawn dashed, a selection marquee
  // `key` e (Fred 2026-11-23, "have you tried erasing? it doesnt work"): E is the eraser in every tab -- here it was Draw's
  // hidden one (the vector eraser, which leaves heights untouched); editor-interaction.js clicks the [data-key] button on screen
  Object.freeze({ id: 'eraser', icon: '⌫', iconFrom: 'toolErase', key: 'e', label: 'Eraser', title: 'Erase toward transparent (0) with the picked brush', brush: { mode: 'erase' }, leads: ['brushShape', 'tip'] }),
  // owner 2026-12-24 ("lets just make a blur tool instead of inside brush"): the BLUR -- the SAME brush (picker + settings), its
  // mode 'smooth' (core/height/brush.js: the box blur of the stroke-start heights), as the Eraser is its mode 'erase'; the
  // Brush's Mode row lost Smooth (BRUSH_TOOL_MODES). `uiIcon`: its core/icons.js UI_ICONS name (Lucide droplet, the one
  // picture of the blur action: Sculpt Smooth wears it too); `key` u (free in every tab)
  Object.freeze({ id: 'blur', icon: '≈', uiIcon: 'blur_on', key: 'u', label: 'Blur', title: 'Blur the heights under the picked brush', brush: { mode: 'smooth' }, leads: ['brushShape', 'tip'] }),
  // Fred 2026-11-30 ("a dot/stamp tool in Pixel, with a stamp selector and size"): the STAMP -- each click lays ONE shape
  // (core/height/brush.js BRUSH_TIPS rows with `stamp`) through the brush's own dab, in the brush's mode / opacity / amount /
  // hardness / falloff (`brush`: it paints with the shared brush, like the Brush; `stamp`: one dab per click, its own Shape,
  // Size and Rotation, TOOL_DEFAULTS.shapeStamp). Its Shape is the side panel's picker (visual), the falloff the brush's.
  // Its label is "Shape stamp" (advisor review 2026-11-30): the patch's Relief / Blend branch is already titled "Stamp"
  Object.freeze({ id: 'shapeStamp', icon: '◉', uiIcon: 'height-stamp', label: 'Shape stamp', title: 'Click: one shape (pick it in the panel) at the Size and Rotation, painted in the brush\'s mode (Alt: Raise <-> Lower)', brush: { mode: null }, stamp: true, leads: ['stampShape', 'brushShape', 'palette'] }),
  // owner 2026-11-27 ("marquee can be bundled with diff shapes"): ONE Marquee button; its shape (Rectangle | Ellipse) is the
  // `selShape` setting; `iconShapes` = the Draw button whose svg the rail button wears for each shape. The gestures stay
  // GESTURES.selectRect / selectEllipse (GESTURES.marquee dispatches to the chosen one)
  Object.freeze({ id: 'marquee', icon: '⬚', iconFrom: 'toolRect', iconShapes: Object.freeze({ rect: 'toolRect', ellipse: 'toolCircle' }), iconDashed: true, label: 'Marquee', title: 'Drag a rectangle or an ellipse (the Shape setting): the tools work only inside it. Drag inside the selection to move its pixels (Enter drops, Esc cancels, arrows nudge; Alt+drag moves the outline only). Click outside to deselect', leads: ['feather'], selectionBar: true }),
  Object.freeze({ id: 'selectLasso', icon: '➰', uiIcon: 'height-lasso', label: 'Lasso select', title: 'Draw round an area: the tools work only inside it. Drag inside the selection to move its pixels (Enter drops, Esc cancels, arrows nudge; Alt+drag moves the outline only). Click outside to deselect.', leads: ['feather'], selectionBar: true }),
  // slice 4 (Fred 2026-11-23): the MAGIC WAND -- a tap selects the heights within the tolerance of the tapped one
  Object.freeze({ id: 'wand', icon: '🪄', uiIcon: 'height-wand', label: 'Magic wand', title: 'Tap a height: the pixels within the tolerance of it become the selection (Shift adds, Alt subtracts)', leads: ['feather'], selectionBar: true }),
  // slice 5 (Fred 2026-11-23, a classic heightmap editor): the EYEDROPPER -- `key` is its keyboard letter (the rail button's
  // data-key: the editor's own single-key shortcut mechanism)
  Object.freeze({ id: 'eyedropper', icon: '💧', uiIcon: 'height-eyedropper', key: 'i', label: 'Eyedropper', title: 'Tap a height (I): it becomes the Set target and the Brush comes back in Set mode', leads: ['eyedropper', 'palette'] }),
  Object.freeze({ id: 'gradient', icon: '◩', uiIcon: 'height-gradient', label: 'Gradient', title: 'Drag from the start stop to the end stop (applied on release)', leads: ['gradientCurve'] }),
  Object.freeze({ id: 'fill', icon: '▣', uiIcon: 'height-fill', label: 'Fill', title: 'Tap the patch: the selection (or the whole layer) to the fill height', leads: [] }),
  // owner 2026-12-26 ("keep vector editable and bake pixel"): the TEXT tool -- tap the board, type words or emoji in a real
  // input, Enter / tap away: they are drawn in this device's own font straight into a NEW Pixel patch (editor/editor-pixel-text.js,
  // the emoji burn's 'As shown on this device' path). Baked: pixels, not editable text; one undo step per placed text
  Object.freeze({ id: 'text', icon: 'T', uiIcon: 'height-text', label: 'Text', title: 'Tap the board, type text or an emoji, press Enter: it is drawn in this device\'s font into a new Pixel patch (double-tap it, or its row\'s Edit text, to change the words; Undo removes it)', leads: [] }),
  // Fred 2026-12-29 ("an icon library we can add directly, with a search, like the STL one"): the ICON LIBRARY, beside Text (both
  // put a picture into the Pixel feature). `opens`: the button OPENS its sheet (HEIGHT_TOOL_OPENS) instead of arming a canvas
  // gesture -- the armed tool stays; a pick goes into the selected Pixel feature (main/icon-library-sheet.js, placeHeightIcon)
  Object.freeze({ id: 'iconLibrary', icon: '☺', uiIcon: 'height-icon-library', label: 'Icon library', title: 'Search emoji (Noto, Fluent) and drawings (Openverse) together: a tap adds the picture, about 1 in, centred in the selected Pixel feature (or a new one). Undo removes it', leads: [], opens: true }),
]);
/** What an `opens` row of HEIGHT_TOOLS opens (its button runs this; nothing is armed). */
export const HEIGHT_TOOL_OPENS = Object.freeze({
  iconLibrary: async () => (await import('./icon-library-sheet.js')).openPixelIconLibrary(),
});
/** The rows that are canvas tools (armed, a gesture each): every HEIGHT_TOOLS row but an `opens` one. */
const CANVAS_TOOLS = HEIGHT_TOOLS.filter((t) => !t.opens);
/** Each precision tool's settings at the start of a session (UI state; HEIGHT_TOOL_CONTROLS targets them by key). */
export const TOOL_DEFAULTS = Object.freeze({
  // slice 4: combine = how a new selection meets the current one (Shift / Alt on a keyboard); featherProfile 'smooth' = the
  // slice-2 Gaussian feather (pinned), any other BRUSH_FALLOFFS profile fades inward from the outline
  select: Object.freeze({ shape: 'rect', featherIn: 0.05, combine: 'replace', featherProfile: 'smooth', featherCurve: BRUSH_DEFAULTS.customCurve }),
  wand: Object.freeze({ toleranceIn: 0.01, contiguous: true }),
  // slice 5: where the wand and the eyedropper read heights (one setting for both); the canvas look (HEIGHT_LOOKS)
  // sample 'view' = as the Greyscale view shows (This layer -> the active layer, All layers -> the patch's composite)
  sample: Object.freeze({ from: 'view' }),
  view: Object.freeze({ look: 'lit', show: 'layer' }),
  gradient: GRADIENT_DEFAULTS,
  fill: FILL_DEFAULTS,
  file: Object.freeze({ asNewPatch: false }),
  // the Stamp tool (Fred 2026-11-30): its shape, size (the bounding circle's diameter) and rotation
  shapeStamp: STAMP_DEFAULTS,
  // the Text tool (owner 2026-12-26): its font size (inches) and rotation (degrees counter-clockwise)
  text: Object.freeze({ sizeIn: 0.6, rotation: 0 }),
});
/** A group's place in the panel: first (default), `after: true` (at the end) or `follows: <group id>` (right after it). */
export const HEIGHT_TOOL_GROUPS = Object.freeze([
  // slice 5: how the patches draw on the canvas (Lit | Greyscale)
  Object.freeze({ id: 'view', label: 'View' }),
  // the patch / paint-layer ROWS moved to the editor layer stack (Fred 2026-11-24): its rows pick, show / hide, rename, move,
  // delete; this group keeps the selected paint layer's own settings and '+ Paint layer'
  Object.freeze({ id: 'layers', label: 'Layers', note: 'the selected paint layer (pick it in the Features list above)' }),
  // slice 3 (Fred 2026-11-22: "a brush shape tool too, square, circle, bevel brush, angle adjustment")
  // the tip extras show only for a square / chisel tip (a round brush is set by its falloff; slice 3b / 3c)
  Object.freeze({ id: 'move', label: 'Select', note: 'tap a layer: its box (drag inside: move; a corner: scale, Shift frees the ratio; the knob: turn; one undo step each). A selection: drag lifts it -- it floats until Enter / Drop; Esc / Cancel puts it back; Alt+drag: the outline only. The feature row picked: the whole patch. Arrows: 1 px, Shift: 10 px', needsPatch: true, showWhen: (ctx) => ctx.tool === 'move' }),
  Object.freeze({ id: 'tip', label: 'Square / chisel tip', showWhen: (ctx) => usesBrush(ctx.tool) && !isStampTool(ctx.tool) && (ctx.brush.tip || 'round') !== 'round', follows: 'brushShape' }),
  // the Stamp (Fred 2026-11-30): its Shape picker in the side panel (visual: "the brick picker is amazing, reuse it"); its
  // Size and Rotation on the context bar (`inBar`)
  Object.freeze({ id: 'stampShape', label: 'Stamp shape', note: 'click the patch: one shape', showWhen: (ctx) => isStampTool(ctx.tool) }),
  Object.freeze({ id: 'stampBar', label: 'Shape stamp', showWhen: (ctx) => isStampTool(ctx.tool), inBar: true }),
  Object.freeze({ id: 'wand', label: 'Magic wand', note: 'tap a height on the patch', needsPatch: true, showWhen: (ctx) => ctx.tool === 'wand', inBar: true }),
  // slice 5: the eyedropper's note, the shared Sample choice, and the grey palette (the patch's grey mapping + swatches)
  Object.freeze({ id: 'eyedropper', label: 'Eyedropper', note: 'tap the patch: its height becomes the Set target', needsPatch: true, showWhen: (ctx) => ctx.tool === 'eyedropper' }),
  Object.freeze({ id: 'sample', label: 'Sample', needsPatch: true, showWhen: (ctx) => ctx.tool === 'wand' || ctx.tool === 'eyedropper', inBar: true }),
  Object.freeze({ id: 'palette', label: 'Grey palette', note: 'pick a grey: the Set height (mid-grey = no change)', showWhen: (ctx) => ctx.tool === 'brush' || ctx.tool === 'eyedropper' || isStampTool(ctx.tool) }),
  // owner 2026-11-27 ("those extra features are better in a contextual toolbar"): the selection's compact controls are each
  // selection tool's row of the context bar -- no side-panel section (`inBar`)
  Object.freeze({ id: 'select', label: 'Selection', needsPatch: true, inBar: true }),
  // owner 2026-11-27 ("in pixel, profile is something i'd want in the sidebar, because it's visual"): the feather PROFILE (an
  // icon picker) and its custom curve -- the selection tools' section, and with any tool while a selection exists (its free
  // branch, HEIGHT_TREE_FREE_BRANCHES 'feather')
  Object.freeze({ id: 'feather', label: 'Feather profile', note: 'the fade inward from the outline', needsPatch: true,
    showWhen: (ctx) => !!HEIGHT_TOOLS.find((t) => t.id === ctx.tool)?.selectionBar || !!heightSelection() }),
  Object.freeze({ id: 'gradient', label: 'Gradient', note: 'drag on the patch: start stop -> end stop', showWhen: (ctx) => ctx.tool === 'gradient', inBar: true }),
  // the gradient's Curve (an icon picker) and its custom curve: visual, the side panel's (the owner's rule above)
  Object.freeze({ id: 'gradientCurve', label: 'Gradient curve', note: 'start -> end', showWhen: (ctx) => ctx.tool === 'gradient' }),
  Object.freeze({ id: 'fill', label: 'Fill', note: 'the selection, or the whole layer', showWhen: (ctx) => ctx.tool === 'fill', inBar: true }),
  Object.freeze({ id: 'textBar', label: 'Text', note: 'tap the board, type, Enter', showWhen: (ctx) => ctx.tool === 'text', inBar: true }),
  Object.freeze({ id: 'file', label: 'Heightmap file', note: '8 / 16-bit PNG, JPG, WebP, EXR', after: true }),
]);
const BLEND_LABELS = Object.freeze({ normal: ['Normal', 'Covers what is under it by the opacity'], add: ['Add', 'Adds its heights'], max: ['Max', 'Only where it stands higher'], min: ['Min', 'Only where it is lower'], subtract: ['Subtract', 'Takes its heights away'] });
export const HEIGHT_TOOL_CONTROLS = Object.freeze([
  { id: 'layerOpacity', group: 'layers', target: 'layer', kind: 'slider', path: ['opacity'], label: 'Layer opacity', step: 0.01, range: () => [0, 1] },
  { id: 'layerBlend', group: 'layers', target: 'layer', kind: 'choice', path: ['blend'], label: 'Layer blend',
    options: PATCH_LAYER_BLENDS.map((b) => [b, BLEND_LABELS[b][0], BLEND_LABELS[b][1]]) },
  // an IMAGE layer's LIVE mapping (core/height/compose.js mapImageValue): a change re-composites, never re-imports
  { id: 'imageZero', group: 'layers', target: 'layer', kind: 'choice', path: ['mapping', 'zero'], label: 'Grey -> height',
    options: [['black', 'Black = 0', 'Black is transparent; white is the White height'], ['mid', 'Mid-grey = 0', 'Mid-grey is transparent; white raises, black lowers']],
    showWhen: (b, p, ctx) => !!ctx && !!ctx.layer && ctx.layer.kind === 'image' },
  { id: 'imageWhiteIn', group: 'layers', target: 'layer', kind: 'slider', path: ['mapping', 'whiteIn'], label: 'White height (in)', step: 0.005, range: () => [0, 2],
    help: 'The painted height white stands for, from the surface under the patch; Carved flips it.',
    showWhen: (b, p, ctx) => !!ctx && !!ctx.layer && ctx.layer.kind === 'image' },
  { id: 'imageDarkIn', group: 'layers', target: 'layer', kind: 'slider', path: ['mapping', 'darkIn'], label: 'Black depth (in)', step: 0.005, range: () => [0, 2],
    help: 'Mid-grey = 0: the depth black stands for, below the surface under the patch; Carved flips it.',
    showWhen: (b, p, ctx) => !!ctx && !!ctx.layer && ctx.layer.kind === 'image' && ctx.layer.mapping && ctx.layer.mapping.zero === 'mid' },
  { id: 'gradType', short: 'Type', group: 'gradient', target: 'gradient', kind: 'choice', path: ['type'], label: 'Gradient',
    options: [['linear', 'Linear', 'Along the drag'], ['radial', 'Radial', 'Round the start point; the drag length is the radius']] },
  { id: 'gradStartIn', short: 'Start', group: 'gradient', target: 'gradient', kind: 'slider', path: ['startIn'], label: 'Start height (in)', step: 0.001, range: () => [-1, 1.5],
    note: 'exact at the start point; type any value',
    help: 'The painted height at the start stop, from the surface under the patch (0 = no change); Carved flips it.' },
  { id: 'gradEndIn', short: 'End', group: 'gradient', target: 'gradient', kind: 'slider', path: ['endIn'], label: 'End height (in)', step: 0.001, range: () => [-1, 1.5],
    help: 'The painted height at the end stop, from the surface under the patch (0 = no change); Carved flips it.' },
  { id: 'gradFalloff', group: 'gradientCurve', target: 'gradient', kind: 'choice', picker: true, path: ['falloff'], label: 'Curve',
    options: Object.entries(BRUSH_FALLOFFS).map(([k, p]) => [k, p.label, p.title, falloffIcon(k)]),
    alsoSet: (prev, next, st) => (next === 'custom' && prev !== 'custom' && BRUSH_FALLOFFS[prev] && !BRUSH_FALLOFFS[prev].custom && sameCurve(st.customCurve, BRUSH_DEFAULTS.customCurve)
      ? { customCurve: curvePointsFromProfile(prev, 6) } : null) },
  { id: 'gradCurve', group: 'gradientCurve', target: 'gradient', kind: 'curve', path: ['customCurve'], label: 'Custom curve (start -> end)',
    showWhen: (b, p, ctx) => !!ctx && ctx.tools.gradient.falloff === 'custom' },
  { id: 'gradOpacity', short: 'Opacity', group: 'gradient', target: 'gradient', kind: 'slider', path: ['opacity'], label: 'Opacity', step: 0.01, range: () => [0, 1] },
  { id: 'gradMode', short: 'Mode', group: 'gradient', target: 'gradient', kind: 'choice', path: ['mode'], label: 'Mode',
    options: [['normal', 'Normal', 'The gradient covers what is there by the opacity'], ['add', 'Add', 'Adds the gradient'], ['max', 'Max', 'Only where the gradient is higher']] },
  { id: 'fillHeightIn', short: 'Height', group: 'fill', target: 'fill', kind: 'slider', path: ['heightIn'], label: 'Fill height (in)', step: 0.001, range: () => [-1, 1.5],
    note: '0 = transparent (no effect on the board); type any value',
    help: 'The painted height the fill sets, from the surface under the patch (0 = no change); Carved flips it.' },
  { id: 'fillOpacity', short: 'Opacity', group: 'fill', target: 'fill', kind: 'slider', path: ['opacity'], label: 'Opacity', step: 0.01, range: () => [0, 1] },
  { id: 'importAsNew', group: 'file', target: 'file', kind: 'check', path: ['asNewPatch'], label: 'Import as a new patch (sized to the image)' },
  // slice 4 (Fred 2026-11-23): the WAND's settings (TOOL_DEFAULTS.wand)
  { id: 'wandToleranceIn', short: 'Tolerance', group: 'wand', target: 'wand', kind: 'slider', path: ['toleranceIn'], label: 'Tolerance (in)', step: 0.001, range: () => [0, 0.5],
    note: 'heights within this of the tapped one' },
  { id: 'wandContiguous', short: 'Contiguous', group: 'wand', target: 'wand', kind: 'check', path: ['contiguous'], label: 'Contiguous (only the connected area)' },
  // slice 5: ONE Sample setting for the wand and the eyedropper (was the wand's own 'wandSample' in slice 4)
  { id: 'sampleFrom', short: 'Sample', group: 'sample', target: 'sample', kind: 'choice', path: ['from'], label: 'Sample',
    options: [['view', 'As the view', 'The Show choice: this layer, or all the patch\'s layers'], ['layer', 'Active layer', 'The heights of the layer the tools edit'],
      ['patch', 'All layers', 'This patch\'s layers together (its composite)'], ['board', 'Whole board', 'The board as last built (terrain, reliefs, every layer), on this patch']] },
  // slice 5: the canvas look (core/height/shade.js HEIGHT_LOOKS)
  // the greyscale view shows what you paint: the ACTIVE layer, or all the patch's layers (the composite); Lit always the composite
  { id: 'viewShow', group: 'view', target: 'view', kind: 'choice', path: ['show'], label: 'Show', showWhen: (b, p, ctx) => !!ctx && ctx.tools.view.look === 'grey',
    options: [['layer', 'This layer', 'The layer the tools edit (the picked grey matches what you see)'], ['all', 'All layers', 'The patch\'s layers together']] },
  { id: 'viewLook', group: 'view', target: 'view', kind: 'choice', path: ['look'], label: 'Patches',
    options: Object.entries(HEIGHT_LOOKS).map(([k, l]) => [k, l.label, l.title]) },
  // slice 5 (Fred 2026-11-23: "black as carve and white as raise"): the palette's grey mapping is FIXED mid-grey = 0 with
  // ONE Range per patch (record field greyRangeIn, absent = GREY_RANGE_DEFAULT_IN): black = -Range, white = +Range, through
  // core/height/compose.js mapImageValue / heightToGrey (the slice-2 image-layer mapping, one mechanism). It only says how
  // greys translate to inches (and the greyscale view); it never changes a pixel. (The heightmap import keeps its options.)
  { id: 'greyRangeIn', group: 'palette', target: 'greyMap', field: 'greyRangeIn', kind: 'slider', path: ['rangeIn'], label: 'Range (in)', step: 0.005, range: () => [0, 2],
    note: 'mid-grey = no change; black = -Range (carves), white = +Range (raises)' },
  // Fred 2026-11-23: a patch uses either grey system (the image layers' own choice, same labels): Mid-grey = 0 (the default; an absent
  // greyZero reads it, so a saved board is unchanged) or Black = 0 (black = no change, white = +Range). Only this mapping moves:
  // a paint layer stores inches, so no stored height changes.
  { id: 'greyZero', group: 'palette', target: 'greyMap', field: 'greyZero', kind: 'choice', path: ['zero'], label: 'Grey system',
    options: [['black', 'Black = 0', 'Black is no change; white raises by the Range (a height below 0 shows black)'], ['mid', 'Mid-grey = 0', 'Mid-grey is no change; white raises, black lowers by the Range']] },
  // owner 2026-11-27: the Marquee's shape (the rail button's icon follows it)
  { id: 'selShape', short: 'Shape', group: 'select', target: 'select', kind: 'choice', path: ['shape'], label: 'Marquee shape',
    options: [['rect', 'Rectangle', 'Drag a rectangle'], ['ellipse', 'Ellipse', 'Drag an ellipse']],
    showWhen: (b, p, ctx) => !!ctx && ctx.tool === 'marquee' },
  // slice 4: how a new selection meets the current one -- the touch way to Shift (add) / Alt (subtract)
  { id: 'selCombine', short: 'New', group: 'select', target: 'select', kind: 'choice', path: ['combine'], label: 'New selection',
    options: Object.entries(SELECTION_COMBINE).map(([k, s]) => [k, s.label, s.title]) },
  { id: 'featherIn', short: 'Feather', group: 'select', target: 'select', kind: 'slider', path: ['featherIn'], label: 'Feather (in)', step: 0.01, range: () => [0, 1],
    note: 'Feather softens the selection edge by this much' },
  // slice 4 (Fred 2026-11-23): the fade's PROFILE, inward from the outline (Smooth = the slice-2 soft blur, unchanged)
  { id: 'featherProfile', group: 'feather', target: 'select', kind: 'choice', picker: true, path: ['featherProfile'], label: 'Feather profile',
    options: Object.entries(BRUSH_FALLOFFS).map(([k, p]) => [k, p.label, k === 'smooth' ? 'A soft blur across the edge (the slice-2 feather)' : `${p.title}: 0 on the outline, full at the Feather width inside`, falloffIcon(k)]),
    alsoSet: (prev, next, st) => (next === 'custom' && prev !== 'custom' && BRUSH_FALLOFFS[prev] && !BRUSH_FALLOFFS[prev].custom && sameCurve(st.featherCurve, BRUSH_DEFAULTS.customCurve)
      ? { featherCurve: curvePointsFromProfile(prev, 6) } : null) },
  { id: 'featherCurve', group: 'feather', target: 'select', kind: 'curve', path: ['featherCurve'], label: 'Custom feather (outline -> inside)',
    showWhen: (b, p, ctx) => !!ctx && ctx.tools.select.featherProfile === 'custom' },
  // slice 3b: build-up on (default; slice 1: each dab adds to the stroke) / off (the stroke keeps the brush's profile).
  // Only the user switches it (slice 3c: nothing sets it automatically)
  { id: 'buildUp', group: 'brush', target: 'brush', kind: 'check', path: ['buildUp'], label: 'Build up (off: a stroke keeps the brush profile)' },
  // slice 3: the tip extras (core/height/brush.js BRUSH_TIPS) -- the 'tip' group shows them for a square / chisel tip only
  // (each shows for a square / chisel tip only: its own showWhen too, the bar's '⋯' hosts them one by one)
  { id: 'roundness', group: 'tip', target: 'brush', kind: 'slider', path: ['roundness'], label: 'Roundness', step: 0.01, range: () => [0.05, 1],
    note: '1 = a full circle / square; lower = squashed across the tip', showWhen: (b) => (b.tip || 'round') !== 'round' },
  { id: 'angle', group: 'tip', target: 'brush', kind: 'slider', path: ['angle'], label: 'Angle (degrees)', step: 1, range: () => [0, 180],
    note: 'counter-clockwise; with Turn with the stroke, from the drag direction', showWhen: (b) => (b.tip || 'round') !== 'round' },
  { id: 'followStroke', group: 'tip', target: 'brush', kind: 'check', path: ['followStroke'], label: 'Turn with the stroke', showWhen: (b) => (b.tip || 'round') !== 'round' },
  // the STAMP (Fred 2026-11-30): the Shape -- the app's one picker (a chip, tapped open to the icon grid: renderControl's
  // `picker`, main/icon-select.js mountIconGrid), each tile the shape's own outline (BRUSH_TIPS `rings`)
  { id: 'stampShape', group: 'stampShape', target: 'shapeStamp', kind: 'choice', picker: true, path: ['shape'], label: 'Shape',
    options: STAMP_SHAPES.map((k) => [k, BRUSH_TIPS[k].label, BRUSH_TIPS[k].title, stampIcon(k)]) },
  { id: 'stampSizeIn', short: 'Size', group: 'stampBar', target: 'shapeStamp', kind: 'slider', path: ['sizeIn'], label: 'Stamp size (in)', step: 0.01, range: () => [0.02, 4],
    note: 'the diameter of the circle round the shape' },
  { id: 'stampRotation', short: 'Turn', group: 'stampBar', target: 'shapeStamp', kind: 'slider', path: ['rotation'], label: 'Stamp rotation (degrees)', step: 1, range: () => [-180, 180],
    note: 'counter-clockwise on the board' },
  // the Text tool (owner 2026-12-26): its font size and rotation, on the context bar
  { id: 'textSizeIn', short: 'Size', group: 'textBar', target: 'text', kind: 'slider', path: ['sizeIn'], label: 'Text size (in)', step: 0.05, range: () => [0.1, 4],
    note: 'the font size: about the height of a capital' },
  { id: 'textRotation', short: 'Turn', group: 'textBar', target: 'text', kind: 'slider', path: ['rotation'], label: 'Text rotation (degrees)', step: 15, range: () => [-180, 180],
    note: 'counter-clockwise on the board' },
]);
/**
 * The Height tab's OPTIONS BAR (Fred 2026-11-23: "In height this space is dead, use it to display information or input fields"):
 * the first user of the editor's CONTEXT BAR (main/editor-tool-bar.js), whose one table declares its rows: EDITOR_TOOL_BAR.height,
 * one row per HEIGHT_TOOLS id. An item is { control } (a HEIGHT_CONTROLS / HEIGHT_TOOL_CONTROLS id -- read and written through
 * setHeightField; its showWhen still applies) with an optional short `label` and `step`, or { widget } (HEIGHT_BAR_WIDGETS: a
 * read-out or a button, never a setting). HEIGHT_BAR_END (TOOL_BAR_END.height) ends every row (the stock line, from the one
 * function that writes the panel's). This module renders and refreshes its own items (registerToolBarTab, renderHeightPanel).
 */
export const HEIGHT_OPTIONS_BAR = EDITOR_TOOL_BAR.height;
export const HEIGHT_BAR_END = TOOL_BAR_END.height;
/** Both tables, the one list the renderer and the setter read. */
const allControls = () => [...HEIGHT_CONTROLS, ...HEIGHT_TOOL_CONTROLS];

/**
 * The Height panel as ONE collapse tree (owner 2026-11-23: the Height tab uses the Draw tab's frame -- [the pinned tool row]
 * [the branches]; main/drawer-tree.js, the Brick / Draw trees' one mechanism). A TOOL branch per HEIGHT_TOOLS row (armsTool:
 * open while its tool is armed, the only tool branch shown) holds the groups the tool `leads` with, in that order; a group
 * several tools lead with (the Selection, the Sample, the grey palette) follows the armed tool and is otherwise at home in
 * its free branch below. The FREE branches fold on their own (remembered per device). Every HEIGHT_GROUPS /
 * HEIGHT_TOOL_GROUPS group sits in exactly one place at a time. The status and the carve-range lines stay above the tree.
 */
const groupDom = (g) => `heightGroup_${g}`;
/** A control's value as short text: a choice's option name, a slider's number, a check's label when on; '' when unset / hidden. */
function controlText(id, label = '') {
  const c = allControls().find((x) => x.id === id);
  const rec = activeHeightLayer(), src = c ? controlSource(c, rec) : null, v = src ? valueOfControl(c, src) : undefined;
  if (v === undefined || (c.showWhen && !c.showWhen(_brush, rec ? placed(rec) : null, panelCtx()))) return '';
  if (c.kind === 'choice') return String((c.options.find(([k]) => k === v) || [])[1] ?? '');
  if (c.kind === 'check') return v ? (label || c.label) : '';
  if (c.kind === 'slider') return `${label ? `${label} ` : ''}${fmt(v)}`;
  return '';
}
/** A tool branch's summary: the first two settings of its options-bar row (HEIGHT_OPTIONS_BAR), e.g. 'Size 0.5 · Raise'. */
const toolSummary = (toolId) => (HEIGHT_OPTIONS_BAR[toolId] || []).filter((i) => i.control).map((i) => controlText(i.control, i.label || allControls().find((c) => c.id === i.control)?.short)).filter(Boolean).slice(0, 2).join(' · ');
const layerCount = (rec) => { const n = patchLayers(rec).length; return `${n} layer${n === 1 ? '' : 's'}`; };
export const HEIGHT_TREE_FREE_BRANCHES = Object.freeze([
  Object.freeze({ id: 'patch', title: 'Patch & layers', hosts: Object.freeze(['heightPatchActions', groupDom('layers')]),
    summary: () => { const r = activeHeightLayer(); return r ? `${r.name || 'Pixel'} · ${layerCount(r)}` : 'no patch yet'; } }),
  Object.freeze({ id: 'view', title: 'View', hosts: Object.freeze([groupDom('view')]),
    summary: () => [controlText('viewLook'), controlText('viewShow')].filter(Boolean).join(' · ') }),
  Object.freeze({ id: 'stamp', title: 'Stamp', hosts: Object.freeze([groupDom('stamp')]),
    summary: () => [controlText('raise'), controlText('blend')].filter(Boolean).join(' · ') }),
  // the feather profile with ANY tool while a selection exists (a selection tool's own branch holds it then: its `leads`)
  Object.freeze({ id: 'feather', title: 'Feather profile', hosts: Object.freeze([groupDom('feather')]), summary: () => controlText('featherProfile'),
    showWhen: () => !!heightSelection() && !(HEIGHT_TOOLS.find((t) => t.id === _tool)?.leads || []).includes('feather') }),
  Object.freeze({ id: 'place', title: 'Position & size', hosts: Object.freeze([groupDom('patch')]),
    summary: () => { const w = controlText('sizeW'), h = controlText('sizeH'); return w && h ? `${w} × ${h} in` : ''; } }),
  Object.freeze({ id: 'file', title: 'Heightmap file', hosts: Object.freeze([groupDom('file'), 'heightStored']), summary: 'import · export' }),
]);
export const HEIGHT_DRAWER_TREE = Object.freeze([
  ...CANVAS_TOOLS.map((t) => Object.freeze({ id: t.id, title: t.label, armsTool: t.id, hosts: Object.freeze(t.leads.map(groupDom)), summary: () => toolSummary(t.id) })),
  ...HEIGHT_TREE_FREE_BRANCHES,
]);
export const HEIGHT_TREE_DEFAULT_OPEN = Object.freeze(['patch']);
export const HEIGHT_TREE_OPEN_KEY = 'bspline.height.drawerOpen';
export const heightBranchDomId = (id) => `heightBranch_${id}`;
export const HEIGHT_TREE = createDrawerTree({ id: 'heightDrawerTree', branches: HEIGHT_DRAWER_TREE, openKey: HEIGHT_TREE_OPEN_KEY,
  defaultOpen: HEIGHT_TREE_DEFAULT_OPEN, branchDomId: heightBranchDomId, armedOnly: true });

// ── state (UI only; the data is P.heightLayers) ─────────────────────────────────────────────────────────────────────
let _active = null;          // the active record's id
let _brush = { ...BRUSH_DEFAULTS };
let _work = null;            // { id, h, cols, rows, data } the active patch's working heights (the painter's own copy)
let _stroke = null;          // { s, id } the stroke being painted
let _pending = 0;            // commits not finished yet (their encode is async)
let _strokeSeq = 0;
let _chain = Promise.resolve();
let _hooks = { onChange: () => {} };
let _hover = null;           // the last pointer point (editor coordinates)
const _activeLayer = new Map(); // patch id -> the id of the layer the tools edit (session UI state)
/** Each precision tool's settings (UI state), by HEIGHT_TOOL_CONTROLS target, fresh from their declared defaults. */
const freshTools = () => Object.fromEntries(Object.entries(TOOL_DEFAULTS).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
let _tools = freshTools();
let _tool = 'brush';         // the HEIGHT_TOOLS entry the canvas gesture runs
const _selections = new Map(); // patch id -> { cols, rows, mask, path } (session UI state: never saved, never in undo)
let _drag = null;            // a selection being dragged: { kind, id, pts: [[c, r], ...] }
let _float = null;           // the Move tool's floating piece: { id, layerId, lift, sel, dc, dr, drag, frame } (session state)
let _marq = null;            // an Alt+drag of the marquee: { id, c0, r0, dc, dr }
let _patchDrag = null;       // the Select tool's drag with NO selection: the whole patch { id, X0, Y0, dx, dy, frame } (board inches)
let _xf = null;              // the Select tool's LAYER BOX gesture: { id, layerId, kind 'move' | 'scale' | 'rotate', place0, place, ... }
let _boxHidden = false;      // a tap on nothing hid the layer box (the next pick shows it again)
const _extents = new Map();  // `${raster h}|${zero}` -> the layer's content box in patch pixels (LRU 8)
let _cursorDir = 0;          // degrees on the board: the pointer's travel direction (the followStroke cursor)
let _dirFrom = null;         // the point that direction is measured from

const list = () => (Array.isArray(P.heightLayers) ? P.heightLayers : []);
const find = (id) => list().find((l) => l && l.id === id) || null;
export function activeHeightLayer() { return find(_active) || list()[0] || null; }
const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const board = () => ({ widthIn: P.widthIn, heightIn: P.heightIn });
const getPath = (obj, path) => path.reduce((o, k) => (o == null ? o : o[k]), obj);
function withPath(rec, path, v) {
  const [k, ...rest] = path;
  if (!rest.length) return { ...rec, [k]: v };
  const inner = rec[k] != null && typeof rec[k] === 'object' ? rec[k] : {};
  return { ...rec, [k]: withPath(inner, rest, v) };
}
function updateRecord(id, change) { P.heightLayers = list().map((r) => (r && r.id === id ? change(r) : r)); }
/** A record as the editor sees it: its size given (an absent one reads as the board's). */
const placed = (rec) => ({ ...normaliseHeightLayer(rec), sizeIn: rec.sizeIn || { w: P.widthIn, h: P.heightIn } });
/** Editor point (inches, y down) -> board point (inches from the centre, +Y up). */
const toBoard = (pt) => [pt.x - P.widthIn / 2, P.heightIn / 2 - pt.y];
const status = (text, isError = false) => {
  const s = byId('heightStatus');
  if (!s) return;
  s.textContent = text || '';
  s.hidden = !text;
  s.classList.toggle('stl-error', !!isError);
};

/** ONE step: the editor's own undo entry (the 'heightLayers' part rides in it) + its persist; outside the editor the
 *  global history. Then the host's onChange (main.js: the rebuild, which waits for the editor to close -- Fred's "no 3D
 *  while editing", core/in-editor-3d.js). */
function commitStep(what) {
  const ed = editor();
  if (ed && typeof ed.pushState === 'function') commitEdit(ed);
  else scheduleUndoSnapshot(`height:${what}`, 'Pixel');
  scheduleSessionSave();
  _hooks.onChange();
  // the main panel's layer stack (main/layer-stack.js) re-reads the patches: a card's name, its Thicken side
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('layerStackStale'));
}

/** The layer stack's 'Open in the Height tab': patch `id` becomes the one the tools edit (UI state only, nothing written). */
export function pickHeightPatch(id) {
  if (!find(id)) return false;
  dropHeightMove();
  _active = id;
  _boxHidden = false;
  syncHeightPanel();
  syncHeightOverlay();
  selectionChanged();
  return true;
}
/** The editor layer stack (main/layer-stack.js) shows the patch / paint layer the tools edit: tell it the pick changed. */
const selectionChanged = () => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('layerStackStale')); };

// ── the layers of a patch (slice 2; core/height/compose.js) ─────────────────────────────────────────────────────────
/** The layer of patch `rec` the tools edit: the selected one, else the TOP layer (a slice-1 record: its one 'base'). */
function layerOf(rec) {
  const ls = patchLayers(rec);
  if (!ls.length) return null;
  const id = rec && _activeLayer.get(rec.id);
  return ls.find((l) => l.id === id) || ls[ls.length - 1];
}
export function activePatchLayer() { return layerOf(activeHeightLayer()); }
/** A new record for patch `rec` with layer `layerId` changed by `change(layer)`: a slice-1 record's one layer writes its
 *  `raster` back in place (the record keeps its slice-1 shape); any other change makes the record layered (a user action). */
function withLayer(rec, layerId, change) {
  if (!isLayered(rec) && layerId === BASE_LAYER_ID) {
    const next = change(patchLayers(rec)[0]);
    const onlyRaster = Object.keys(next).every((k) => k === 'raster' || next[k] === patchLayers(rec)[0][k]);
    if (onlyRaster) return { ...rec, raster: next.raster };
  }
  const L = layeredRecord(rec);
  return { ...L, layers: L.layers.map((l) => (l && l.id === layerId ? change(l) : l)) };
}
let _layerSeq = 0;
const newLayerId = () => `hl${Date.now().toString(36)}${(_layerSeq++).toString(36)}`;

// ── the working copy + the stroke ───────────────────────────────────────────────────────────────────────────────────
/** The active LAYER's working heights (sync), or null while its raster is being decoded (the decode then redraws). */
function workingCopy(rec) {
  const layer = layerOf(rec);
  if (!layer || !layer.raster) return null;
  if (_work && _work.id === rec.id && _work.layerId === layer.id && (_work.h === layer.raster.h || _pending > 0)) return _work;
  const d = decodedRaster(layer.raster);
  if (!d) {
    ensureRasterDecoded(layer.raster).then(() => syncHeightOverlay(), (e) => status(`Could not read the Pixel layer: ${e && e.message ? e.message : e}`, true));
    return null;
  }
  _work = { id: rec.id, layerId: layer.id, kind: layer.kind, enc: layer.raster.enc, h: layer.raster.h, cols: layer.raster.cols, rows: layer.raster.rows, data: Float32Array.from(d) };
  return _work;
}
/** The working copy for a tool that paints heights: never an image layer (its grey values stay as imported). */
// (a paint tool's note only: the Select tool moves an image layer, owner 2026-12-27 -- a tool switch clears it, setHeightTool)
const IMAGE_LAYER_PAINT_NOTE = 'An image layer keeps its grey values: add a paint layer above it to paint.';
function paintableCopy(rec) {
  const layer = layerOf(rec);
  if (layer && layer.kind === 'image') { status(IMAGE_LAYER_PAINT_NOTE); return null; }
  return workingCopy(rec);
}
// a mouse reports 0.5 while pressed; an outside pressure (core/height/pressure-source.js: the game controller's trigger,
// while it is held) wins over the pen's
export const pressureOf = (e) => externalPressure() ?? (e && e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 1);
function pixelOf(rec, pt) { const [X, Y] = toBoard(pt); return boardToPatchPixel(placed(rec), X, Y); }

function cancelStroke() {
  if (!_stroke) return;
  _stroke.s.cancel();
  _stroke = null;
  syncHeightOverlay();
}
/** The Eraser's scale Q per brush mode (Fred 2026-11-23): the height that mode paints at full coverage. Absent (Smooth) = 0. */
export const ERASE_SCALE = Object.freeze({ raise: (b) => b.amountIn, lower: (b) => b.amountIn, set: (b) => Math.abs(b.targetIn) });
/** The brush mode a HEIGHT_TOOLS row paints in on its own (the Eraser's 'erase', the Blur's 'smooth'), or null (it paints in
 *  the brush's mode: the Brush, the Stamp). Such a tool hides the Mode / Invert / Amount / Set height controls. */
function toolOwnMode(toolId) { const t = HEIGHT_TOOLS.find((x) => x.id === toolId); return (t && t.brush && t.brush.mode) || null; }
/** True for a HEIGHT_TOOLS row that paints with the brush (the Brush, the Eraser, the Blur): they share its picker and settings. */
function usesBrush(toolId) { const t = HEIGHT_TOOLS.find((x) => x.id === toolId); return !!(t && t.brush); }
/** True for a HEIGHT_TOOLS row that lays one shape per click (the Stamp). */
function isStampTool(toolId) { const t = HEIGHT_TOOLS.find((x) => x.id === toolId); return !!(t && t.stamp); }
/** The brush a stroke of tool `toolId` paints with -- the ONE place the sign is applied: the shared brush; the tool's own mode
 *  (the Eraser's 'erase', never inverted); else, when Invert XOR Alt (slice 5), the opposite: BRUSH_ALT_MODE's raise <-> lower,
 *  a Set target T -> -T (Smooth unchanged). The brush's own settings are never rewritten. */
function strokeBrush(toolId, e) {
  const t = HEIGHT_TOOLS.find((x) => x.id === toolId);
  const own = t && t.brush && t.brush.mode;
  // the Eraser subtracts what the brush paints at full coverage in its current mode (core/height/brush.js eraseIn)
  if (own === 'erase') return { ..._brush, mode: own, eraseIn: ERASE_SCALE[_brush.mode] ? ERASE_SCALE[_brush.mode](_brush) : 0 };
  if (own) return own === _brush.mode ? _brush : { ..._brush, mode: own };
  const inverted = !!_brush.invert !== !!(e && e.altKey);
  if (!inverted) return _brush;
  if (BRUSH_ALT_MODE[_brush.mode]) return { ..._brush, mode: BRUSH_ALT_MODE[_brush.mode] };
  if (_brush.mode === 'set') return { ..._brush, targetIn: -_brush.targetIn };
  return _brush;
}
function beginStroke(pt, pressure, brush = _brush) {
  cancelStroke(); // a stroke the editor abandoned (a pinch, a tool switch) is put back, never half-committed
  const rec = activeHeightLayer();
  const work = paintableCopy(rec);
  if (!work) return false;
  const pr = placed(rec), size = pr.sizeIn;
  // rotationDeg: the tip's angle is on the BOARD, the raster turns with the patch
  const s = createStroke(work, brush, { pxPerInX: work.cols / size.w, pxPerInY: work.rows / size.h, mask: maskOf(rec), rotationDeg: pr.rotation });
  _stroke = { s, id: rec.id };
  const q = pixelOf(rec, pt);
  s.addPoint(q.c, q.r, pressure);
  liveRedraw();
  return true;
}
function moveStroke(pt, pressure) {
  trackDir(pt);
  _hover = pt;
  if (!_stroke) return;
  const rec = find(_stroke.id);
  if (!rec) return;
  const q = pixelOf(rec, pt);
  _stroke.s.addPoint(q.c, q.r, pressure);
  liveRedraw();
}
/** The stroke's release: one commit (or nothing, when it touched no pixel). Resolves when it is stored. */
function endStroke() {
  const st = _stroke;
  _stroke = null;
  if (st) st.s.finish(); // a followStroke tap's one dab
  if (!st || !st.s.bbox) return _chain;
  return commitWorking(st.id, 'stroke');
}
// ── the Stamp (Fred 2026-11-30): ONE shape per click, through the stroke above (one dab, one commit = one undo step) ─────
let _stampTap = null; // { pt, alt, pressure } between the press and the release
/** One stamp at editor point `pt`: the shared brush for tool `toolId` (strokeBrush: Invert / Alt) as the stamp's tip, size
 *  and rotation (core/height/brush.js stampBrush), laid as a one-dab stroke -- the same createStroke, selection mask and
 *  commit as a brush tap. Resolves when it is stored (nothing is stored when it touched no pixel). */
function stampAt(pt, e, pressure = 1, toolId = 'shapeStamp') {
  dropHeightMove();
  if (!beginStroke(pt, pressure, stampBrush(strokeBrush(toolId, e), _tools.shapeStamp))) return _chain;
  return endStroke();
}
/** A stamp through the same path as a click: board inches (+Y up), `over` = stamp settings (shape / sizeIn / rotation)
 *  and `brush` = brush settings for this one only. Resolves when it is stored. (Tests, probes.) */
export function stampHeight([X, Y], over = {}, brush = {}) {
  const was = { st: _tools.shapeStamp, b: _brush };
  _tools.shapeStamp = { ...was.st, ...over };
  _brush = { ..._brush, ...brush };
  try { return stampAt({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y }, null); }
  finally { _tools.shapeStamp = was.st; _brush = was.b; }
}
// ── the Text tool (owner 2026-12-26: "keep vector editable and bake pixel"): tap the board, type in a REAL focused input (the
// soft keyboard opens on a phone / iPad), Enter or tap away: the text is drawn in this device's font as a new layer of the
// selected Pixel feature, or a new feature when there is none (owner 2026-12-29; editor/editor-pixel-text.js) -- ONE undo step. Escape drops it. Never touches a Vector text.
let _textTap = null;  // { pt, cx, cy } between the press and the release
const TEXT_FOCUS_GRACE_MS = 400; // see openTextBox
let _textBox = null;  // { input, at: [X, Y] board inches, +Y up, edit } the open input (`edit`: Edit text's { patchId, layerId, words, sizeIn, rotation })
let _lastTextTap = null; // { ms, cx, cy, pt } the Text tool's last tap (a second one close by, soon after, on a text = Edit text)
/** A double-tap with the Text tool (owner 2026-12-27, "Keep words, re-editable"): the second tap within `ms`, `px` CSS px of the first. */
const TEXT_DOUBLE_TAP = Object.freeze({ ms: 450, px: 24 });
const TEXT_BOX_H = 34; // the input's height (CSS px, >= 28 for a finger)
/** Words and / or emoji at board point `at` = [X, Y] (inches from the centre, +Y up) into the selected Pixel feature (else a new
 *  one; addImagePatch), at the Text tool's
 *  size and rotation (`over` = size / rotation for this one only): the same bake the input's commit runs. Resolves { ok, patch }
 *  once it is stored. (Tests, probes.) */
export async function placeHeightText(text, at, over = {}, deps = undefined) {
  dropHeightMove();
  const { bakePixelText, PIXEL_TEXT_DEPS } = await import('../editor/editor-pixel-text.js');
  return bakePixelText(text, at, { ..._tools.text, ...over }, deps || { ...PIXEL_TEXT_DEPS, heightPanel: async () => ({ addImagePatch }) });
}
/** An icon from the icon library (`icon` = { url, name, source }: main/icon-library-sheet.js; `source` kept as layer.iconSource) onto the board -- the emoji burn's path
 *  (editor/editor-emoji-burn.js burnLibraryIcon -> addImagePatch): INTO the selected Pixel feature, centred on it, or a new feature
 *  centred on the board; `over` = { sizeIn } (default LIBRARY_ICON_IN). ONE undo step. Resolves { ok, patch } or { ok: false, reason }. */
export async function placeHeightIcon(icon, over = {}, deps = undefined) {
  dropHeightMove();
  const { burnLibraryIcon, EMOJI_BURN_DEPS } = await import('../editor/editor-emoji-burn.js');
  const into = activeHeightLayer();
  const at = into && patchGrid(into) ? { ...placed(into).position } : { x: 0, y: 0 };
  return burnLibraryIcon(icon, { at, ...over, deps: deps || { ...EMOJI_BURN_DEPS, heightPanel: async () => ({ addImagePatch }) } });
}
/** Layer `layerId` of patch `patchId` (a Pixel Text's, holding its words) re-baked with `text` at the Text tool's size / turn
 *  (`over` = for this one only): INTO THE SAME LAYER, the patch's move / turn / resize kept, ONE undo step -- what the input's
 *  commit runs in Edit text. Resolves { ok, patch }. (Tests, probes.) */
export async function rebakeHeightText(patchId, layerId, text, over = {}, deps = undefined) {
  dropHeightMove();
  const { rebakePixelText, PIXEL_TEXT_DEPS } = await import('../editor/editor-pixel-text.js');
  return rebakePixelText(find(patchId), layerId, text, { ..._tools.text, ...over }, deps || { ...PIXEL_TEXT_DEPS, heightPanel: async () => ({ replaceTextLayer, grownPatchToFit }) });
}
/** Close the open text input; `bake`: place what was typed first (Enter / blur), else drop it (Escape / a reset). An Edit text
 *  input re-bakes its layer only when the words, size or turn changed (Escape or an emptied input: the layer is unchanged). */
function closeTextBox(bake) {
  const box = _textBox;
  if (!box) return _chain;
  _textBox = null;
  const text = box.input.value;
  box.input.remove();
  if (box.edit) {
    const e = box.edit, t = text.replace(/[\r\n]+/g, ' ').trim();
    const changed = t !== e.words || _tools.text.sizeIn !== e.sizeIn || _tools.text.rotation !== e.rotation;
    if (!(bake && t && changed)) return _chain;
    // on the chain: whenHeightIdle (and a stroke after it) waits for the re-bake
    _chain = _chain.then(() => rebakeHeightText(e.patchId, e.layerId, t)).catch((err) => status(`Could not bake the text: ${err && err.message ? err.message : err}`, true));
    return _chain;
  }
  if (!(bake && text.trim())) return _chain;
  // on the chain, like the re-bake above: the bake starts with a dynamic import, so off the chain whenHeightIdle (and a stroke
  // right after the commit) would not wait for it (the text-tool flake: the patch landed after the idle check)
  _chain = _chain.then(() => placeHeightText(text, box.at)).catch((err) => status(`Could not bake the text: ${err && err.message ? err.message : err}`, true));
  return _chain;
}
/** The patch with a Pixel Text layer under editor point `pt` (the top one shown): { patchId, layerId }, or null. A patch holding
 *  several texts (owner 2026-12-29: texts added into a selected feature) gives the one whose words' box holds the point (the
 *  top one), else the one whose anchor is nearest; one text: that text (as before). */
function textLayerAt(pt) {
  const [X, Y] = toBoard(pt), all = list();
  for (let i = all.length - 1; i >= 0; i--) {
    const rec = all[i];
    if (!rec || rec.visible === false || !patchGrid(rec)) continue;
    if (!boardToPatchPixel(rec, X, Y, board()).inside) continue;
    const texts = patchLayers(rec).filter((l) => textSourceOf(l)).reverse(); // top first
    if (!texts.length) continue;
    if (texts.length === 1) return { patchId: rec.id, layerId: texts[0].id };
    let best = null, bestD = Infinity;
    for (const l of texts) {
      const src = textSourceOf(l), now = textPlacementNow(rec, src), a = ((now.rotation + src.turn) * Math.PI) / 180;
      const dx = X - now.at[0], dy = Y - now.at[1], u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(u) <= (src.box.w * now.scale.x) / 2 && Math.abs(v) <= (src.box.h * now.scale.y) / 2) return { patchId: rec.id, layerId: l.id };
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = l; }
    }
    return { patchId: rec.id, layerId: best.id };
  }
  return null;
}
/** The Text tool's tap `t` is the second of a double-tap. */
function isDoubleTap(prev, t) {
  if (!prev || Date.now() - prev.ms > TEXT_DOUBLE_TAP.ms) return false;
  if ([prev.cx, prev.cy, t.cx, t.cy].every(Number.isFinite)) return Math.hypot(t.cx - prev.cx, t.cy - prev.cy) <= TEXT_DOUBLE_TAP.px;
  return Math.hypot(t.pt.x - prev.pt.x, t.pt.y - prev.pt.y) <= TEXT_DOUBLE_TAP.px * cssPx();
}
/** The Text tool's release: a double-tap on a Pixel Text opens Edit text on it; any other tap opens a new input there. */
function textTapEnd(t) {
  const prev = _lastTextTap;
  _lastTextTap = { ms: Date.now(), cx: t.cx, cy: t.cy, pt: t.pt };
  const hit = isDoubleTap(prev, t) ? textLayerAt(t.pt) : null;
  if (hit) {
    _lastTextTap = null;
    closeTextBox(false); // the first tap's empty input
    return editHeightText(hit.patchId, hit.layerId, { clientX: t.cx, clientY: t.cy });
  }
  openTextBox(t);
  return _chain;
}
/** An editor point's client (CSS px) position on the canvas, or null (no canvas on screen). */
function clientOf(pt) {
  const ctm = _g && _g.isConnected !== false && _g.getScreenCTM && _g.getScreenCTM();
  return ctm && ctm.a ? { cx: ctm.a * pt.x + ctm.c * pt.y + ctm.e, cy: ctm.b * pt.x + ctm.d * pt.y + ctm.f } : null;
}
/**
 * 'Edit text' (owner 2026-12-27, "Keep words, re-editable"): the Text tool's input reopened on layer `layerId` of patch
 * `patchId` (absent: its top text layer), prefilled with its words, the Text tool's size / turn set to the bake's. In the editor:
 * the Pixel tab, the Text tool, the input over the words where they now are; elsewhere (the main sidebar's row menu) the input
 * opens at `at` (an element: under it; { clientX, clientY }). Enter re-bakes the SAME layer (rebakeHeightText); Escape leaves it.
 * Resolves true when the input opened, false when the layer holds no words (a Pixel Text baked before this: detection only).
 */
export async function editHeightText(patchId, layerId = null, at = null) {
  const rec = find(patchId);
  const layer = rec ? (layerId != null ? patchLayers(rec).find((l) => l.id === layerId) : textLayerOfPatch(rec)) : null;
  const src = textSourceOf(layer);
  if (!src) return false;
  await closeTextBox(true);
  await _chain;
  const { textPlacementNow } = await import('../editor/editor-pixel-text.js');
  const now = find(patchId);
  if (!now || !textSourceOf(patchLayers(now).find((l) => l.id === layer.id))) return false;
  dropHeightMove();
  const ed = editor(), inEditor = !!ed && typeof document !== 'undefined' && editorShown();
  if (inEditor && getEditorTab() !== 'height') setEditorTab('height');
  _active = patchId;
  _activeLayer.set(patchId, layer.id);
  _tools.text = { ..._tools.text, sizeIn: src.sizeIn, rotation: src.rotation };
  if (inEditor) setHeightTool('text');
  const [X, Y] = textPlacementNow(now, src).at, pt = { x: X + P.widthIn / 2, y: P.heightIn / 2 - Y };
  let spot = inEditor ? clientOf(pt) : null;
  if (!spot && at && typeof at.getBoundingClientRect === 'function') { const r = at.getBoundingClientRect(); spot = { cx: r.left + r.width / 2, cy: r.bottom + 44 }; }
  if (!spot && at && Number.isFinite(at.clientX)) spot = { cx: at.clientX, cy: at.clientY };
  if (!spot && typeof window !== 'undefined') spot = { cx: (window.innerWidth || 390) / 2, cy: (window.innerHeight || 600) / 3 };
  openTextBox({ pt, atClient: spot }, { value: src.words, edit: { patchId, layerId: layer.id, words: src.words, sizeIn: src.sizeIn, rotation: src.rotation } });
  syncHeightPanel();
  syncHeightOverlay();
  selectionChanged();
  return true;
}
function openTextBox(tap, { value = '', edit = null } = {}) {
  closeTextBox(true);
  if (typeof document === 'undefined') return;
  const input = el('input', { type: 'text', id: 'heightTextInput', class: 'height-text-input', enterkeyhint: 'done', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: 'Type text or an emoji, Enter', 'aria-label': edit ? 'Edit the Pixel text' : 'Text to bake into Pixel' });
  if (value) input.value = value;
  // 16 px stops iOS zooming the page on focus; >= 28 px high for a finger
  // the box is CENTRED on the point the words will be centred on (editor-pixel-text.js: the glyphs' centre at the anchor):
  // the tool's aim point -- a finger's is the touch marker, 40 px above it (editor-grid.js applyTouchMarkerOffset), so the
  // finger's own clientX / clientY only stand in when the canvas can't say where the aim point is on screen (owner
  // 2026-12-27: the text landed ~0.8 in above the tap on the iPad -- the box sat at the finger, the bake at the marker)
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 390, w = Math.min(240, vw - 16);
  const spot = tap.atClient || clientOf(tap.pt) || { cx: tap.cx, cy: tap.cy };
  const cx = Number.isFinite(spot.cx) ? spot.cx : 8 + w / 2, cy = Number.isFinite(spot.cy) ? spot.cy : 8 + TEXT_BOX_H / 2;
  const left = Math.max(8, Math.min(cx - w / 2, vw - w - 8)), top = Math.max(8, cy - TEXT_BOX_H / 2);
  input.style.cssText = `position:fixed; z-index:9999; left:${left}px; top:${top}px; width:${w}px; height:${TEXT_BOX_H}px; min-height:34px; font-size:16px; padding:2px 8px; box-sizing:border-box; text-align:center; border:2px solid ${HEIGHT_VIEW.outline}; border-radius:6px; background:#fff; color:#111;`;
  _textBox = { input, at: toBoard(tap.pt), edit };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); closeTextBox(true); } else if (e.key === 'Escape') { e.preventDefault(); closeTextBox(false); }
    e.stopPropagation(); // typing is not a canvas shortcut (the editor's single-key tools)
  });
  // a touch tap is followed by the browser's compatibility mouse events on the canvas, which steal the focus (the Vector text
  // tool's own trap, editor/editor-text-session.js _focusHiddenInput): a blur in the first TEXT_FOCUS_GRACE_MS takes it back
  // instead of committing; a later one (a real tap away) commits
  const born = Date.now();
  input.addEventListener('blur', () => {
    if (!_textBox || _textBox.input !== input) return;
    if (Date.now() - born < TEXT_FOCUS_GRACE_MS) { setTimeout(() => { if (_textBox && _textBox.input === input) input.focus(); }, 0); return; }
    closeTextBox(true);
  });
  document.body.appendChild(input);
  input.focus();
  if (value && typeof input.setSelectionRange === 'function') input.setSelectionRange(value.length, value.length);
}
/** The pointer's travel direction on the board (degrees, +Y up), once it has gone a little way: the followStroke cursor. */
function trackDir(pt) {
  if (!pt) return;
  if (!_dirFrom) { _dirFrom = pt; return; }
  const dx = pt.x - _dirFrom.x, dy = _dirFrom.y - pt.y; // editor y is down
  if (Math.hypot(dx, dy) < 0.02) return;
  _cursorDir = (Math.atan2(dy, dx) * 180) / Math.PI;
  _dirFrom = pt;
}

/** Store the working heights of patch `id` as its working layer's new raster, then the step. Commits run one after the
 *  other. */
function commitWorking(id, what) {
  const work = _work;
  if (!work || work.id !== id) return _chain;
  const snap = Float32Array.from(work.data);
  const seq = ++_strokeSeq;
  _pending++;
  _chain = _chain.then(() => withLoadingStage('heightPatch', async () => {
    const raster = await encodeRaster(snap, work.cols, work.rows, work.enc || RASTER_ENC); // an image layer stays u16
    const rec = find(id);
    if (!rec || !patchLayers(rec).some((l) => l.id === work.layerId)) return; // the patch / layer was deleted meanwhile
    updateRecord(id, (r) => withLayer(r, work.layerId, (l) => ({ ...l, raster })));
    if (_work === work) {
      _work.h = raster.h;
      if (seq === _strokeSeq && !_stroke && !_float) _work.data.set(decodedRaster(raster)); // the painter shows what is stored (a piece lifted meanwhile keeps its preview)
    }
    commitStep(what);
  })).catch((e) => status(`Could not store the stroke: ${e && e.message ? e.message : e}`, true))
    .finally(() => { _pending--; syncHeightPanel(); syncHeightOverlay(); });
  return _chain;
}
/** Resolves once every stroke commit so far is stored. */
export const whenHeightIdle = () => _chain;

/** `editor._heightTool` (editor/editor-height-tool.js): paints only in the Height tab. */
const TOOL = Object.freeze({
  start: (pt, e) => (getEditorTab() === 'height' ? gesture().start(pt, e) : false),
  move: (pt, e) => gesture().move(pt, e),
  end: () => gesture().end(),
  hover: (pt) => { trackDir(pt); _hover = pt; drawCursor(); syncMoveCursor(pt); },
  cancel: () => { for (const g of Object.values(GESTURES)) g.cancel(); },
});
/** The move cursor over the canvas while a selection tool hovers inside the selection. */
function syncMoveCursor(pt) {
  const box = byId('editorCanvasContainer');
  if (!box) return;
  const inSel = SELECT_TOOLS.includes(_tool) && pt && getEditorTab() === 'height' && ((_selMove && _selMove.started) || insideSelection(pt, null));
  // the layer box (Fred 2026-12-29): a grab cursor over a handle, the move cursor inside the box
  const t = !inSel && pt && _tool === 'move' ? boxTarget() : null;
  const onHandle = t && hitTestHandle(boxHandles(t.place).records, pt);
  box.style.cursor = inSel || (t && (_xf || insidePlace(t.place, ...toBoard(pt)))) ? (onHandle && !_xf ? 'grab' : 'move') : onHandle ? 'grab' : '';
}
function ensureTool() { const ed = editor(); if (ed && ed._heightTool !== TOOL) ed._heightTool = TOOL; }

/** The canvas gesture of each HEIGHT_TOOLS entry: start(pt, e) -> true when it began, move, end -> a promise, cancel. */
// owner 2026-11-27: a drag that STARTS inside the selection runs the Move gesture (lift / float / drop, below); anywhere else it
// makes a new selection, and a plain click outside deselects (endSelect). Shift (add) and Alt (subtract) keep selecting; the Select tool's Alt+drag moves the
// outline only (beginMove's marquee). The lift waits for the pointer to travel DRAG_START_PX, so a click inside lifts nothing.
const DRAG_START_PX = 4;
let _selMove = null;        // { pt, e, started }: a press inside the selection (the Move gesture once it has travelled)
function selMoveMove(pt) {
  const m = _selMove;
  _hover = pt;
  if (!m) return;
  if (!m.started) {
    if (Math.hypot(pt.x - m.pt.x, pt.y - m.pt.y) / cssPx() < DRAG_START_PX) return;
    if (!beginMove(m.pt, m.e)) { _selMove = null; return; }
    m.started = true;
  }
  moveMove(pt);
}
/** The release of a press inside the selection: a moved piece stays floating; a click inside does nothing. */
function selMoveEnd() { const m = _selMove; _selMove = null; return m && m.started ? endMove() : Promise.resolve(); }
function selMoveCancel() { const m = _selMove; _selMove = null; if (m && m.started) cancelMoveDrag(); }
const selectGesture = (kind) => ({
  start: (pt, e) => { if (insideSelection(pt, e)) { _selMove = { pt, e, started: false }; return true; } return beginSelect(kind, pt, e); },
  move: (pt) => (_selMove ? selMoveMove(pt) : moveSelect(pt)),
  end: () => (_selMove ? selMoveEnd() : endSelect()),
  cancel: () => { if (_selMove) selMoveCancel(); else cancelSelect(); },
});
/** The stroke gesture of a tool that paints with the shared brush (strokeBrush: its own mode, or the brush's with Invert / Alt). */
const brushGesture = (toolId) => ({ start: (pt, e) => beginStroke(pt, pressureOf(e), strokeBrush(toolId, e)), move: (pt, e) => moveStroke(pt, pressureOf(e)), end: () => endStroke(), cancel: () => cancelStroke() });
const MARQUEE_SHAPES = Object.freeze({ rect: 'selectRect', ellipse: 'selectEllipse' });
let _marqueeId = 'selectRect';   // the gesture the Marquee press chose (a shape change mid-drag cannot split a drag)
const GESTURES = {
  brush: brushGesture('brush'),
  eraser: brushGesture('eraser'),
  blur: brushGesture('blur'), // the Blur (owner 2026-12-24): the brush's stroke in its own mode 'smooth', like the Eraser
  selectRect: selectGesture('rect'),
  selectEllipse: selectGesture('ellipse'),
  // slice 3: the Select tool: a drag moves the floating piece (lifting it first); its cancel puts back the drag in flight, the piece floats on
  // Fred 2026-12-29: no selection, the LAYER row: the layer box (move / scale / turn, beginLayerBox); else the slice-3 gesture
  move: { start: (pt, e) => (usesLayerBox(e) ? beginLayerBox(pt, e) : beginMove(pt, e)), move: (pt, e) => (_xf ? moveLayerBox(pt, e) : moveMove(pt)),
    end: () => (_xf ? endLayerBox() : endMove()), cancel: () => { cancelLayerBox(); cancelMoveDrag(); } },
  marquee: { start: (pt, e) => (_marqueeId = MARQUEE_SHAPES[_tools.select.shape] || 'selectRect', GESTURES[_marqueeId].start(pt, e)), move: (pt, e) => GESTURES[_marqueeId].move(pt, e), end: () => GESTURES[_marqueeId].end(), cancel: () => { GESTURES.selectRect.cancel(); GESTURES.selectEllipse.cancel(); } },
  selectLasso: selectGesture('lasso'),
  gradient: { start: (pt) => beginGradient(pt), move: (pt) => moveGradient(pt), end: () => endGradient(), cancel: () => cancelGradient() },
  fill: { start: (pt) => beginFill(pt), move: () => {}, end: () => endFill(), cancel: () => { _fillTap = false; } },
  // the Stamp (Fred 2026-11-30): ONE shape per click, laid on the release at the PRESS point (a drag adds nothing: one stamp
  // per click), with the press's Alt and pen pressure
  shapeStamp: { start: (pt, e) => { const rec = activeHeightLayer(); _stampTap = rec && patchGrid(rec) ? { pt, alt: !!(e && e.altKey), pressure: pressureOf(e) } : null; return !!_stampTap; },
    move: (pt) => { _hover = pt; drawCursor(); },
    end: () => { const t = _stampTap; _stampTap = null; return t ? stampAt(t.pt, { altKey: t.alt }, t.pressure) : _chain; },
    cancel: () => { _stampTap = null; } },
  // the Text (owner 2026-12-26): a tap opens the input at the press point; the bake runs on its commit (openTextBox)
  text: { start: (pt, e) => { closeTextBox(true); _textTap = { pt, cx: e && e.clientX, cy: e && e.clientY }; return true; },
    move: () => {},
    end: () => { const t = _textTap; _textTap = null; return t ? textTapEnd(t) : _chain; },
    cancel: () => { _textTap = null; } },
  // slice 4: the wand picks on release (a tap), at the press point, with the press's Shift / Alt
  eyedropper: { start: (pt) => { _eyeTap = pt; return true; }, move: () => {}, end: () => { const p = _eyeTap; _eyeTap = null; if (p) eyedropAt(p); return _chain; }, cancel: () => { _eyeTap = null; } },
  // the wand's click is its selection gesture; a press INSIDE the selection that then travels is the Move instead (no wand pick)
  wand: { start: (pt, e) => { _wandTap = { pt, combine: combineOf(e) }; _selMove = insideSelection(pt, e) ? { pt, e, started: false } : null; return true; },
    move: (pt) => { if (_selMove) selMoveMove(pt); },
    end: () => { if (_selMove && _selMove.started) { _wandTap = null; return selMoveEnd(); } _selMove = null; const t = _wandTap; _wandTap = null; if (t) wandAt(t.pt, t.combine); return _chain; },
    cancel: () => { _wandTap = null; selMoveCancel(); } },
};
const gesture = () => GESTURES[_tool] || GESTURES.brush;
/** The canvas tool (HEIGHT_TOOLS). In the Height tab its gesture mode is armed. A floating piece is dropped first. */
export function setHeightTool(id) {
  if (HEIGHT_TOOL_SHAPES[id]) _tools.select.shape = HEIGHT_TOOL_SHAPES[id];
  id = HEIGHT_TOOL_ALIASES[id] || id;
  if (HEIGHT_TOOL_OPENS[id]) { HEIGHT_TOOL_OPENS[id]().catch((e) => status(`Could not open it: ${e && e.message ? e.message : e}`, true)); return false; } // an `opens` row: nothing armed
  if (!HEIGHT_TOOLS.some((t) => t.id === id)) return false;
  if (id !== _tool) { _boxHidden = false; dropHeightMove(); TOOL.cancel(); closeTextBox(true); const st = byId('heightStatus'); if (st && st.textContent === IMAGE_LAYER_PAINT_NOTE) status(''); }
  _tool = id;
  const ed = editor();
  if (ed && typeof ed.setMode === 'function' && getEditorTab() === 'height' && ed._currentMode !== 'heightBrush') ed.setMode('heightBrush');
  syncHeightPanel();
  syncHeightOverlay();
  return true;
}
export const heightTool = () => _tool;

/** A whole stroke through the same path as the pointer: `points` = [[X, Y, pressure?], ...] in board inches (+Y up),
 *  `brush` over the current one for this stroke only, painted as tool `toolId` paints (a brush tool: its own mode, if any).
 *  Resolves when it is stored. (Tests, probes.) */
export function paintHeightStroke(points, brush = {}, toolId = 'brush') {
  const was = _brush;
  _brush = { ..._brush, ...brush };
  try {
    const pt = ([X, Y]) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
    if (!points.length || !beginStroke(pt(points[0]), points[0][2] ?? 1, strokeBrush(toolId, null))) return _chain;
    for (const q of points.slice(1)) moveStroke(pt(q), q[2] ?? 1);
    return endStroke();
  } finally { _brush = was; }
}

// ── the selection (slice 2; core/height/selection.js): per patch, session UI state ─────────────────────────────────
/** The active patch's selection { cols, rows, mask } (its grid), or null = none (the tools work everywhere). */
export function heightSelection() {
  const rec = activeHeightLayer();
  const sel = rec ? _selections.get(rec.id) : null;
  const g = rec ? patchGrid(rec) : null;
  return sel && g && sel.cols === g.cols && sel.rows === g.rows ? sel : null;
}
/** The mask a tool multiplies by on patch `rec` (null = everywhere). */
function maskOf(rec) {
  const sel = rec ? _selections.get(rec.id) : null;
  const g = rec ? patchGrid(rec) : null;
  return sel && g && sel.cols === g.cols && sel.rows === g.rows ? sel.mask : null;
}
/** Set the active patch's selection mask (null / nothing selected = clear), redraw its outline. `combine` (slice 4,
 *  SELECTION_COMBINE): how `mask` meets the current selection -- replace (default), add, subtract. */
function setSelection(mask, combine = 'replace') {
  dropHeightMove(); // another action drops a floating piece first
  const rec = activeHeightLayer();
  if (!rec) return false;
  const g = patchGrid(rec);
  if (mask && combine !== 'replace') mask = combineMasks(maskOf(rec), mask, combine);
  if (!mask || !maskAny(mask)) _selections.delete(rec.id);
  else _selections.set(rec.id, { cols: g.cols, rows: g.rows, mask, path: null });
  syncHeightPanel();
  syncHeightOverlay();
  return true;
}
/** Board inches (+Y up) -> the active patch's raster pixel [c, r]. */
function patchPx(rec, [X, Y]) { const q = boardToPatchPixel(placed(rec), X, Y); return [q.c, q.r]; }
const shapeMask = (rec, kind, pts) => {
  const { cols, rows } = patchGrid(rec);
  if (kind === 'lasso') return lassoMask(cols, rows, pts);
  const [[c0, r0], [c1, r1]] = [pts[0], pts[pts.length - 1]];
  return (kind === 'ellipse' ? ellipseMask : rectMask)(cols, rows, c0, r0, c1, r1);
};
/** A rectangle / ellipse between two board points, or a lasso through board points ([X, Y], inches, +Y up): the new selection. */
/** `combine` (slice 4): replace / add / subtract (SELECTION_COMBINE). */
export function selectHeightRect(p0, p1, combine = 'replace') { const rec = activeHeightLayer(); return !!rec && setSelection(shapeMask(rec, 'rect', [patchPx(rec, p0), patchPx(rec, p1)]), combine); }
export function selectHeightEllipse(p0, p1, combine = 'replace') { const rec = activeHeightLayer(); return !!rec && setSelection(shapeMask(rec, 'ellipse', [patchPx(rec, p0), patchPx(rec, p1)]), combine); }
export function selectHeightLasso(points, combine = 'replace') { const rec = activeHeightLayer(); return !!rec && setSelection(shapeMask(rec, 'lasso', points.map((q) => patchPx(rec, q))), combine); }
/** The combine mode of a selection gesture: Shift = add, Alt = subtract (a keyboard), else the Selection row (touch). */
const combineOf = (e) => (e && e.shiftKey ? 'add' : e && e.altKey ? 'subtract' : _tools.select.combine);
export function invertHeightSelection() { const s = heightSelection(); return !!s && setSelection(invertMask(s.mask)); }
export function clearHeightSelection() { return setSelection(null); }
/** Soften the selection edge by `inches` (a stretched patch by its own pixels per inch on each axis). The profile
 *  (_tools.select.featherProfile, slice 4): 'smooth' = the slice-2 blur across the edge (byte for byte); any other
 *  BRUSH_FALLOFFS profile = a fade running INWARD from the outline (0 on it, full `inches` inside; profileFeatherMask). */
export function featherHeightSelection(inches) {
  const s = heightSelection();
  const rec = activeHeightLayer();
  if (!s || !(inches > 0)) return false;
  const size = placed(rec).sizeIn;
  const profile = _tools.select.featherProfile || 'smooth';
  if (profile === 'smooth') return setSelection(featherMask(s.mask, s.cols, s.rows, (inches * s.cols) / size.w, (inches * s.rows) / size.h));
  const customFn = profile === 'custom' ? curveFromPoints(_tools.select.featherCurve || BRUSH_DEFAULTS.customCurve) : null;
  return setSelection(profileFeatherMask(s.mask, s.cols, s.rows, { pxPerInX: s.cols / size.w, pxPerInY: s.rows / size.h, widthIn: inches, profile, customFn }));
}
/** An editor SVG's shapes (editor coordinates: a Draw-tab layer) as the selection. `opts.render`: the renderer (tests). */
export async function selectHeightFromSvg(svgText, opts = {}) {
  const rec = activeHeightLayer();
  if (!rec || !svgText) return false;
  let mask = null;
  await withLoadingStage('heightPatch', async () => { mask = await maskFromSvg(svgText, placed(rec), board(), opts); });
  if (activeHeightLayer() !== find(rec.id)) return false;
  if (!maskAny(mask)) { status('That shape does not reach this patch.'); return false; }
  return setSelection(mask, opts.combine || _tools.select.combine);
}
/** A Draw-tab layer (its art, as its stamp sees it: getLayerSvg + the layer's own transform) as the selection. */
export function selectHeightFromLayer(layerId) {
  const ed = editor();
  const layer = ed && Array.isArray(ed._layers) ? ed._layers.find((l) => l && String(l.id) === String(layerId)) : null;
  if (!layer) return Promise.resolve(false);
  const t = { tx: layer.tx ?? 0, ty: layer.ty ?? 0, rotation: layer.rotation ?? 0, scale: layer.scale ?? 1, mirrorX: !!layer.mirrorX, mirrorY: !!layer.mirrorY };
  const svg = getLayerSvg(ed, layer.id);
  if (!svg) { status('That layer has no shape to select.'); return Promise.resolve(false); }
  return selectHeightFromSvg(applyLayerTransform(svg, t, P.widthIn, P.heightIn));
}
/** The 'From a Draw-tab shape' list: the editor's layers. */
function syncSelectionSources() {
  const sel = byId('heightSelSource');
  if (!sel) return;
  const ed = editor();
  const layers = ed && Array.isArray(ed._layers) ? ed._layers.filter(Boolean) : [];
  const want = layers.map((l) => `${l.id}|${l.name || `Layer ${l.id}`}`).join('\n');
  if (sel.getAttribute('data-sources') === want) return;
  const was = sel.value;
  sel.innerHTML = '';
  for (const l of layers) { const o = document.createElement('option'); o.value = String(l.id); o.textContent = l.name || `Layer ${l.id}`; sel.appendChild(o); }
  if (layers.some((l) => String(l.id) === was)) sel.value = was;
  sel.setAttribute('data-sources', want);
  const btn = byId('heightSelFromShape'); if (btn) btn.disabled = !layers.length;
}

/** The selection tools (the ones whose inside-drag moves pixels). */
const SELECT_TOOLS = Object.freeze(['marquee', 'selectLasso', 'wand']);
/** Is the pointer on a selected pixel of the active patch (mask > 0; a floating piece's selection rides with it)? Shift (add)
 *  and Alt (subtract) make a selection as ever, so they never count; the Select tool's Alt+drag moves the outline. */
function insideSelection(pt, e) {
  if (e && (e.shiftKey || e.altKey)) return false;
  const rec = activeHeightLayer();
  const g = rec ? patchGrid(rec) : null;
  const f = _float && rec && _float.id === rec.id ? _float : null;
  const mask = f && f.sel ? f.sel : rec ? maskOf(rec) : null;
  if (!g || !mask) return false;
  const q = pixelOf(rec, pt);
  const c = Math.round(q.c) - (f ? f.dc : 0), r = Math.round(q.r) - (f ? f.dr : 0);
  return c >= 0 && r >= 0 && c < g.cols && r < g.rows && mask[r * g.cols + c] > 0;
}
/** Select the whole active layer (then a drag inside moves the whole layer). */
export function selectAllHeight() {
  const rec = activeHeightLayer();
  const g = rec ? patchGrid(rec) : null;
  return !!g && setSelection(new Float32Array(g.cols * g.rows).fill(1));
}

// the selection gestures: drag a rectangle / ellipse, draw a lasso; one selection on release (a tap clears it)
function beginSelect(kind, pt, e) {
  const rec = activeHeightLayer();
  if (!rec || !patchGrid(rec)) return false;
  dropHeightMove(); // a new selection starts: a floating piece is put down first
  const q = pixelOf(rec, pt);
  _drag = { kind, id: rec.id, pts: [[q.c, q.r]], combine: combineOf(e) };
  syncHeightOverlay();
  return true;
}
function moveSelect(pt) {
  _hover = pt;
  const rec = _drag && find(_drag.id);
  if (!rec) return;
  const q = pixelOf(rec, pt);
  if (_drag.kind === 'lasso') _drag.pts.push([q.c, q.r]); else _drag.pts[1] = [q.c, q.r];
  syncHeightOverlay();
}
function endSelect() {
  const d = _drag;
  _drag = null;
  const rec = d && find(d.id);
  if (!rec) return Promise.resolve();
  const moved = d.kind === 'lasso' ? d.pts.length >= 3 : d.pts.length === 2 && Math.hypot(d.pts[1][0] - d.pts[0][0], d.pts[1][1] - d.pts[0][1]) >= 1;
  if (!moved) { if (d.combine === 'replace') setSelection(null); return Promise.resolve(); } // a plain tap clears; Shift / Alt taps keep it
  if (activeHeightLayer() === rec) setSelection(shapeMask(rec, d.kind, d.pts), d.combine);
  return Promise.resolve();
}
function cancelSelect() { if (_drag) { _drag = null; syncHeightOverlay(); } }

// ── the magic wand (slice 4, Fred 2026-11-23; core/height/selection.js wandMask) ─────────────────────────────────────
/** The heights the wand and the eyedropper read on patch `rec` (Sample, _tools.sample.from): the active layer's (an image
 *  layer's through its live mapping), or the board as last built (lastResult, resampled onto the patch), or null (not ready:
 *  a decoding layer). */
function sampleValues(rec) {
  const from = _tools.sample.from === 'view' ? (_tools.view.show === 'all' ? 'patch' : 'layer') : _tools.sample.from;
  if (from === 'patch') return liveComposite(rec);
  if (from === 'board') {
    const lr = lastResult;
    if (lr && lr.heights && lr.nx > 1 && lr.nz > 1) return boardHeightsOnPatch(lr.heights, lr.nx, lr.nz, board(), placed(rec));
    status('The board is not built yet: reading the active layer.');
  }
  const work = workingCopy(rec);
  if (!work) return null;
  const layer = layerOf(rec);
  return layer && layer.kind === 'image' ? layerHeights(layer, work.data) : work.data;
}
let _wandTap = null; // { pt, combine } between the press and the release
/** A wand pick at editor point `pt`: the selection (combined by `combine`). */
function wandAt(pt, combine) {
  const rec = activeHeightLayer();
  const g = rec && patchGrid(rec);
  if (!g) return false;
  const q = pixelOf(rec, pt);
  if (!q.inside) return false;
  const values = sampleValues(rec);
  if (!values) return false;
  const w = _tools.wand;
  return setSelection(wandMask(values, g.cols, g.rows, q.c, q.r, w.toleranceIn, w.contiguous !== false), combine);
}

// ── the grey palette and the eyedropper (slice 5, Fred 2026-11-23: "I thought I selected the value in a palette") ───────
/** The palette's Range when a patch has none (Fred 2026-11-23): 0.25 in each way. */
export const GREY_RANGE_DEFAULT_IN = 0.25;
/** Patch `rec`'s Range (its greyRangeIn; absent = GREY_RANGE_DEFAULT_IN). */
const greyRangeOf = (rec) => (rec && Number.isFinite(rec.greyRangeIn) ? rec.greyRangeIn : GREY_RANGE_DEFAULT_IN);
/** Patch `rec`'s grey mapping: the image-layer mapping fixed at mid-grey = 0, its Range each way. */
/** Patch `rec`'s grey system (its greyZero 'mid' | 'black'; absent = 'mid', so a saved board reads as before). */
const greyZeroOf = (rec) => (rec && rec.greyZero === 'black' ? 'black' : 'mid');
const greyMapOf = (rec) => { const r = greyRangeOf(rec); return { zero: greyZeroOf(rec), whiteIn: r, darkIn: r }; };
/** The palette's swatches (percent grey). */
export const GREY_SWATCHES = Object.freeze([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
/** Pick grey `g` (0..1): the Set target = its height through the active patch's mapping, the mode = Set (and the Brush, when
 *  another tool is armed). */
export function pickHeightGrey(g) {
  const targetIn = mapImageValue(g, greyMapOf(activeHeightLayer()));
  _brush = { ..._brush, targetIn, mode: 'set' };
  if (!usesBrush(_tool) || toolOwnMode(_tool)) setHeightTool('brush');
  syncHeightPanel();
  drawCursor();
  return targetIn;
}
let _eyeTap = null; // the press point, read on the release
/** An eyedropper read at editor point `pt`: the height there (Sample) becomes the Set target; the Brush comes back in Set. */
function eyedropAt(pt) {
  const rec = activeHeightLayer();
  const g = rec && patchGrid(rec);
  if (!g) return false;
  const q = pixelOf(rec, pt);
  if (!q.inside) return false;
  const values = sampleValues(rec);
  if (!values) return false;
  _brush = { ..._brush, targetIn: sampleRaster(values, g.cols, g.rows, q.c, q.r), mode: 'set' };
  setHeightTool('brush');
  return true;
}
/** The palette follows the mapping and the target: each swatch's inches (the one at 0 reads "no effect (erases)"), the
 *  swatch matching the target highlighted, the ramp's marker at the target's grey, the readout. */
function syncGreyPalette() {
  if (typeof document === 'undefined') return;
  const m = greyMapOf(activeHeightLayer()), target = _brush.invert ? -_brush.targetIn : _brush.targetIn, tg = heightToGrey(target, m); // what a Set stroke paints
  for (const b of document.querySelectorAll('[data-height-grey]')) {
    const pct = Number(b.getAttribute('data-height-grey')), hIn = mapImageValue(pct / 100, m);
    const lbl = b.querySelector('.height-grey-in');
    if (lbl) lbl.textContent = Math.abs(hIn) < 1e-9 ? 'no change' : `${hIn.toFixed(3)} in`;
    b.classList.toggle('active', Math.abs(tg - pct / 100) < 0.005);
  }
  const mk = byId('heightGreyMarker');
  if (mk) mk.style.left = `${(100 * Math.min(1, Math.max(0, tg))).toFixed(2)}%`;
  const rd = byId('heightGreyReadout');
  if (rd) rd.textContent = `Set paints ${target.toFixed(3)} in = ${Math.round(100 * tg)} % grey${_brush.invert ? ' (inverted)' : ''}${tg < 0 || tg > 1 ? ' (past the Range)' : ''}`;
}

/** The selection's outline on patch node `node` (image pixel coordinates -> the patch's own box), marching ants. */
function drawSelection(node, rec, p, show) {
  let path = node.querySelector('.height-selection');
  const sel = show ? _selections.get(rec.id) : null;
  const g = patchGrid(rec);
  let d = '';
  if (show && _drag && _drag.id === rec.id) {
    const img = ([c, r]) => [c + 0.5, g.rows - r - 0.5];
    let pts = _drag.pts.map(img);
    if (_drag.kind !== 'lasso' && pts.length === 2) {
      const [[x0, y0], [x1, y1]] = pts;
      if (_drag.kind === 'rect') pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      else { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2; pts = Array.from({ length: 64 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 32), cy + ry * Math.sin((i * Math.PI) / 32)]); }
    }
    d = pts.length > 1 ? `M${pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(' L')} Z` : '';
  } else if (sel && sel.cols === g.cols && sel.rows === g.rows) {
    if (sel.path == null) sel.path = maskOutline(sel.mask, sel.cols, sel.rows).map((q) => `M${fmt(q[0])} ${fmt(q[1])}L${fmt(q[2])} ${fmt(q[3])}`).join('');
    d = sel.path;
  }
  if (!d) { if (path) path.remove(); return; }
  if (!path) { // marching ants: a white line under a dashed one, readable on any shade
    path = svgEl('g', { class: 'height-selection', fill: 'none' }, node);
    svgEl('path', { 'vector-effect': 'non-scaling-stroke', stroke: HEIGHT_VIEW.halo, 'stroke-width': 2.5 }, path);
    const ants = svgEl('path', { 'vector-effect': 'non-scaling-stroke', stroke: HEIGHT_VIEW.outline, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, path);
    svgEl('animate', { attributeName: 'stroke-dashoffset', from: '0', to: '9', dur: '0.6s', repeatCount: 'indefinite' }, ants);
  }
  // the Move tool: the outline rides with a floating piece / a marquee drag (image y is down, raster r is up)
  const off = _float && _float.id === rec.id && _float.sel ? _float : _marq && _marq.id === rec.id ? _marq : null;
  const shift = off && (off.dc || off.dr) ? ` translate(${off.dc} ${-off.dr})` : '';
  path.setAttribute('transform', `translate(${fmt(-p.sizeIn.w / 2)} ${fmt(-p.sizeIn.h / 2)}) scale(${fmt(p.sizeIn.w / g.cols)} ${fmt(p.sizeIn.h / g.rows)})${shift}`);
  for (const q of path.querySelectorAll('path')) q.setAttribute('d', d);
  if (path !== node.lastChild) node.appendChild(path);
}

// ── the gradient tool (slice 2; core/height/gradient.js): drag the start -> end stops, applied ONCE on release ─────────
let _grad = null; // { id, start: [c, r], end: [c, r], base: the layer's heights before the drag, frame }
/** A tool's settings now (a copy). */
export const heightToolSettings = (id) => (_tools[id] ? JSON.parse(JSON.stringify(_tools[id])) : null);
function densityOf(rec) { const size = placed(rec).sizeIn, g = patchGrid(rec); return { pxPerInX: g.cols / size.w, pxPerInY: g.rows / size.h }; }
const gradMoved = (g) => Math.hypot(g.end[0] - g.start[0], g.end[1] - g.start[1]) >= 1;
/** The working layer = its heights before the drag + the gradient to the current end point. */
function gradientOnto(g) {
  const rec = find(g.id);
  if (!rec || !_work || _work.id !== g.id) return;
  _work.data.set(g.base);
  if (gradMoved(g)) applyGradient(_work.data, _work.cols, _work.rows, _tools.gradient, { start: g.start, end: g.end, ...densityOf(rec), mask: maskOf(rec) });
}
function beginGradient(pt) {
  cancelGradient();
  const rec = activeHeightLayer();
  const work = paintableCopy(rec);
  if (!work) return false;
  const q = pixelOf(rec, pt);
  _grad = { id: rec.id, start: [q.c, q.r], end: [q.c, q.r], base: Float32Array.from(work.data), frame: 0 };
  syncHeightOverlay();
  return true;
}
function moveGradient(pt) {
  _hover = pt;
  const g = _grad;
  const rec = g && find(g.id);
  if (!rec) return;
  const q = pixelOf(rec, pt);
  g.end = [q.c, q.r];
  if (g.frame) return; // one preview per animation frame
  const run = () => { if (_grad !== g) return; g.frame = 0; gradientOnto(g); liveRedraw(); syncHeightOverlay(); };
  if (typeof requestAnimationFrame === 'function') g.frame = requestAnimationFrame(run); else run();
}
/** Release: the gradient to the release point, ONE commit (nothing when the drag did not move). */
function endGradient() {
  const g = _grad;
  _grad = null;
  if (!g) return _chain;
  if (g.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(g.frame);
  if (!gradMoved(g)) { if (_work && _work.id === g.id) _work.data.set(g.base); syncHeightOverlay(); return _chain; }
  gradientOnto(g);
  return commitWorking(g.id, 'gradient');
}
function cancelGradient() {
  const g = _grad;
  if (!g) return;
  _grad = null;
  if (g.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(g.frame);
  if (_work && _work.id === g.id) _work.data.set(g.base);
  syncHeightOverlay();
}
/** A whole gradient through the same path as the pointer: board inches (+Y up) start -> end, `over` = settings for this one.
 *  Resolves when it is stored. (Tests, probes.) */
export function applyHeightGradient(p0, p1, over = {}) {
  const was = _tools.gradient;
  _tools.gradient = { ...was, ...over };
  try {
    const pt = ([X, Y]) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
    if (!beginGradient(pt(p0))) return _chain;
    const rec = find(_grad.id), q = pixelOf(rec, pt(p1));
    _grad.end = [q.c, q.r];
    return endGradient();
  } finally { _tools.gradient = was; }
}
/** The gradient's start -> end line on patch node `node` while dragging. */
function drawGradientLine(node, rec, p) {
  let line = node.querySelector('.height-gradient-line');
  if (!_grad || _grad.id !== rec.id) { if (line) line.remove(); return; }
  const g = patchGrid(rec);
  if (!line) line = svgEl('line', { class: 'height-gradient-line', 'vector-effect': 'non-scaling-stroke', stroke: HEIGHT_VIEW.outline, 'stroke-width': 2 }, node);
  const [x1, y1, x2, y2] = [_grad.start[0] + 0.5, g.rows - _grad.start[1] - 0.5, _grad.end[0] + 0.5, g.rows - _grad.end[1] - 0.5];
  for (const [k, v] of [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]]) line.setAttribute(k, fmt(v));
  line.setAttribute('transform', `translate(${fmt(-p.sizeIn.w / 2)} ${fmt(-p.sizeIn.h / 2)}) scale(${fmt(p.sizeIn.w / g.cols)} ${fmt(p.sizeIn.h / g.rows)})`);
  if (line !== node.lastChild) node.appendChild(line);
}

// ── the fill tool (slice 2; core/height/fill.js): one step ──────────────────────────────────────────────────────────
let _fillTap = false;
/** Fill the active layer (inside the selection, else everywhere) to the fill height; `over` = settings for this one.
 *  ONE step. Resolves when it is stored. */
export function fillHeight(over = {}) {
  dropHeightMove();
  const rec = activeHeightLayer();
  const work = paintableCopy(rec);
  if (!work) return _chain;
  const f = { ..._tools.fill, ...over };
  if (!applyFill(work.data, f.heightIn, f.opacity, maskOf(rec))) return _chain;
  return commitWorking(rec.id, 'fill');
}
function beginFill(pt) { const rec = activeHeightLayer(); _fillTap = !!rec && !!patchGrid(rec) && pixelOf(rec, pt).inside; return _fillTap; }
function endFill() { const go = _fillTap; _fillTap = false; return go ? fillHeight() : _chain; }

// ── the move tool (slice 3; core/height/move.js): lift, float, drop -- Photoshop semantics ─────────────────────────────
// A drag LIFTS the selection (none: the picked layer, any kind) into a floating piece (owner 2026-12-27: the FEATURE row picked and no selection: the whole PATCH moves instead, below); the release keeps it floating; Enter, the
// Drop button, a tool switch or another action DROPS it (ONE commit = one undo step); Esc / Cancel puts everything back.
// Offsets are whole patch pixels (no resampling). The selection moves with the piece; Alt+drag moves the marquee only.
/** Arrow keys -> a direction on the screen ([right, up]); the nudge in patch pixels (Shift: the big one). */
const NUDGE_KEYS = Object.freeze({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] });
export const MOVE_NUDGE_PX = Object.freeze({ step: 1, shift: 10 });
/** The editor's own buttons that settle a floating piece: Apply keeps the move (drop), Cancel throws it away. */
const MOVE_SETTLE_BUTTONS = Object.freeze({ editorApply: 'drop', editorCancel: 'cancel' });
/** The grey of "no change" on layer `l`: 0 on a paint layer and a Black = 0 image; mid-grey on a Mid-grey = 0 image. A move
 *  lifts and places values RELATIVE to it, so the hole it leaves and the transparent pixels are that layer's own zero. */
const zeroGreyOf = (l) => (l && l.kind === 'image' && normaliseMapping(l.mapping).zero === 'mid' ? 0.5 : 0);
/** Lift the active layer's selected pixels (or the whole layer) of patch `rec` into the floating piece: any layer kind (owner
 *  2026-12-27: an imported heightmap / a Text bake moves too -- the values move as they are, never repainted). */
function liftHeightMove(rec) {
  const work = workingCopy(rec);
  if (!work) return false;
  const sel = maskOf(rec);
  const zero = zeroGreyOf(layerOf(rec));
  const lift = liftPiece(zero ? work.data.map((v) => v - zero) : work.data, work.cols, work.rows, sel);
  if (!lift.box) return false;
  _float = { id: rec.id, layerId: work.layerId, lift, sel, zero, dc: 0, dr: 0, drag: null, frame: 0 };
  syncMoveBar();
  return true;
}
/** The piece of `f` placed at (dc, dr) into the working layer (back in the layer's own greys). */
function placeFloat(f, dc, dr) {
  placePiece(f.lift, dc, dr, _work.data);
  if (f.zero) for (let k = 0; k < _work.data.length; k++) _work.data[k] += f.zero;
}
/** The working layer = the lifted layer with the piece placed at its offset. */
function floatOnto(f) { if (_work && _work.id === f.id && _work.layerId === f.layerId) placeFloat(f, f.dc, f.dr); }
function setFloatOffset(dc, dr) {
  const f = _float;
  if (!f || (dc === f.dc && dr === f.dr)) return;
  f.dc = dc; f.dr = dr;
  if (f.frame) return; // one preview per animation frame
  const run = () => { f.frame = 0; if (_float !== f) return; floatOnto(f); liveRedraw(); syncHeightOverlay(); };
  if (typeof requestAnimationFrame === 'function') f.frame = requestAnimationFrame(run); else run();
}
function beginMove(pt, e) {
  const rec = activeHeightLayer();
  if (!rec || !patchGrid(rec)) return false;
  const q = pixelOf(rec, pt);
  if (e && e.altKey && maskOf(rec)) { // Alt: the marquee only (a floating piece is dropped first)
    dropHeightMove();
    _marq = { id: rec.id, c0: q.c, r0: q.r, dc: 0, dr: 0 };
    return true;
  }
  if (_float && _float.id !== rec.id) dropHeightMove();
  // owner 2026-12-27: no pixel selection and the FEATURE row picked: the whole patch; a LAYER row picked: that layer's pixels
  if (!_float && !maskOf(rec) && _rowScope() === 'feature') return beginPatchDrag(rec, pt);
  if (!_float && !liftHeightMove(rec)) return false;
  _float.drag = { c0: q.c, r0: q.r, dc0: _float.dc, dr0: _float.dr };
  return true;
}
// ── owner 2026-12-27 ("Can't move height maps in pixel" -> "Whole patch"): the Select drag with NO selection moves the whole
// patch, any layer kind (paint, an imported heightmap, a Pixel Text / emoji bake). The record is untouched while dragging (the
// overlay draws it at the offset); the release writes its position ONCE (one undo step). Whole patch pixels, as the piece's.
const patchDragStep = (v) => Math.round(v * HEIGHT_PX_PER_IN) / HEIGHT_PX_PER_IN;
function beginPatchDrag(rec, pt) {
  const [X0, Y0] = toBoard(pt);
  _patchDrag = { id: rec.id, X0, Y0, dx: 0, dy: 0, frame: 0 };
  return true;
}
function movePatchDrag(pt) {
  const d = _patchDrag;
  const [X, Y] = toBoard(pt);
  const dx = patchDragStep(X - d.X0), dy = patchDragStep(Y - d.Y0);
  if (dx === d.dx && dy === d.dy) return;
  d.dx = dx; d.dy = dy;
  if (d.frame) return; // one redraw per animation frame
  const run = () => { d.frame = 0; if (_patchDrag === d) syncHeightOverlay(); };
  if (typeof requestAnimationFrame === 'function') d.frame = requestAnimationFrame(run); else run();
}
function stopPatchDrag() {
  const d = _patchDrag;
  _patchDrag = null;
  if (d && d.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(d.frame);
  return d;
}
function endPatchDrag() {
  const d = stopPatchDrag();
  const rec = d && find(d.id);
  if (rec && (d.dx || d.dy)) {
    const p = placed(rec).position;
    updateRecord(rec.id, (r) => ({ ...r, position: { x: p.x + d.dx, y: p.y + d.dy } }));
    status(''); // a whole patch moves whole: nothing is cut off
    commitStep('move');
    syncHeightPanel();
  }
  syncHeightOverlay();
  return _chain;
}
/** Which list row is picked, 'feature' or 'layer' -- the editor tree's own state (main/layer-stack.js hands its reader over
 *  with setHeightRowScope; editor/ and core/ never see it). Unset (no tree): 'layer', the tree's own default. */
let _rowScope = () => 'layer';
export function setHeightRowScope(read) { _rowScope = typeof read === 'function' ? () => (read() === 'feature' ? 'feature' : 'layer') : () => 'layer'; }
/** The overlay's offset of patch `id` (board inches, +Y up): a patch being dragged is drawn where the drag has it. */
const patchDragOffset = (id) => (_patchDrag && _patchDrag.id === id ? [_patchDrag.dx, _patchDrag.dy] : [0, 0]);
function moveMove(pt) {
  _hover = pt;
  if (_patchDrag) { movePatchDrag(pt); return; }
  const m = _marq;
  if (m) {
    const rec = find(m.id);
    if (!rec) return;
    const q = pixelOf(rec, pt);
    m.dc = Math.round(q.c - m.c0); m.dr = Math.round(q.r - m.r0);
    syncHeightOverlay();
    return;
  }
  const f = _float;
  const rec = f && f.drag && find(f.id);
  if (!rec) return;
  const q = pixelOf(rec, pt);
  setFloatOffset(f.drag.dc0 + Math.round(q.c - f.drag.c0), f.drag.dr0 + Math.round(q.r - f.drag.r0));
}
/** The release: a marquee drag moves the selection; a piece drag leaves it floating (nothing is stored yet). */
function endMove() {
  if (_patchDrag) return endPatchDrag();
  const m = _marq;
  if (m) {
    _marq = null;
    const sel = _selections.get(m.id);
    if (sel && (m.dc || m.dr)) _selections.set(m.id, { ...sel, mask: shiftMask(sel.mask, sel.cols, sel.rows, m.dc, m.dr), path: null });
    syncHeightPanel();
    syncHeightOverlay();
    return Promise.resolve();
  }
  if (_float) _float.drag = null;
  return _chain;
}
/** A drag the editor abandoned (a pinch): the piece goes back to where that drag started and keeps floating. */
function cancelMoveDrag() {
  if (_patchDrag) { stopPatchDrag(); syncHeightOverlay(); }
  if (_marq) { _marq = null; syncHeightOverlay(); }
  const f = _float;
  if (f && f.drag) { const d = f.drag; f.drag = null; setFloatOffset(d.dc0, d.dr0); }
}
/** DROP the floating piece where it is: normal blend over what is there, the hole it left = 0; the selection follows.
 *  ONE commit (one undo step); a piece dropped where it was lifted changes nothing and stores nothing. */
export function dropHeightMove() {
  const f = _float;
  if (!f) return _chain;
  _float = null;
  if (f.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(f.frame);
  syncMoveBar();
  const ours = !!_work && _work.id === f.id && _work.layerId === f.layerId && !!find(f.id);
  if (!ours) { syncHeightOverlay(); return _chain; }
  if (!f.dc && !f.dr) { placeFloat(f, 0, 0); syncHeightOverlay(); return _chain; }
  placeFloat(f, f.dc, f.dr); // (the clipped preview; a growing drop replaces it on its commit)
  const pad = growthOf(find(f.id), f);
  if (pad) return dropGrown(f, pad);
  // detection only: what still leaves the patch now leaves the BOARD (the patch grows up to it, growthOf); Undo brings it back
  const lost = offGridCount(f.lift, f.dc, f.dr);
  status(lostNote(lost));
  const sel = f.sel && _selections.get(f.id);
  if (sel) _selections.set(f.id, { ...sel, mask: shiftMask(f.sel, sel.cols, sel.rows, f.dc, f.dr), path: null });
  const done = commitWorking(f.id, 'move');
  syncHeightPanel();
  syncHeightOverlay();
  return done;
}
// ── owner 2026-12-27: the patch GROWS to keep a dragged layer whole ─────────────────────────────────────────────────────
// A drop whose content would leave the patch's frame grows the frame by whole pixels on those sides instead: every layer is
// padded with its own "no change" grey (zeroGreyOf) and re-encoded in its own encoding, the patch's size grows by the same
// pixel pitch, and its centre moves (along its own turned axes) so every old pixel stays at the same board point. The growth
// stops at the board's edge (owner: "grow only to the board's extent"); what goes past the board is cut and the note says so.
// ONE step (Undo restores the exact record). The live preview during the drag stays clipped to the old frame.
const lostNote = (lost) => (lost ? `${lost} px went past the board edge and were cut off. Undo brings them back.` : '');
/** The whole pixels { L, R, B, T } patch `rec` must grow so floating piece `f`'s content stays on it, each side capped where
 *  that side's edge would leave the board (capGrowth); null = no growth. */
function growthOf(rec, f) {
  const e = rec && pieceExtent(f.lift);
  if (!e) return null;
  const { cols, rows } = f.lift;
  const want = { L: Math.max(0, -(e.c0 + f.dc)), R: Math.max(0, e.c1 + f.dc - (cols - 1)), B: Math.max(0, -(e.r0 + f.dr)), T: Math.max(0, e.r1 + f.dr - (rows - 1)) };
  return capGrowth(rec, cols, rows, want);
}
/** THE patch growth's cap (owner 2026-12-27, "grow only to the board's extent"): `want` = { L, R, B, T } whole pixels, each side
 *  capped where that side's edge would leave the board (its two corners, moved along the side's outward normal); null = none. */
function capGrowth(rec, cols, rows, want) {
  if (!want.L && !want.R && !want.B && !want.T) return null;
  const p = placed(rec), pitch = { u: p.sizeIn.w / cols, v: p.sizeIn.h / rows };
  const a = (p.rotation * Math.PI) / 180, U = [Math.cos(a), Math.sin(a)], V = [-Math.sin(a), Math.cos(a)];
  const corner = (su, sv) => [0, 1].map((i) => [p.position.x, p.position.y][i] + su * (p.sizeIn.w / 2) * U[i] + sv * (p.sizeIn.h / 2) * V[i]);
  const half = [P.widthIn / 2, P.heightIn / 2];
  const room = (n, ks) => { // how far the side may move along n with both its corners inside the board
    let t = Infinity;
    for (const k of ks) for (const i of [0, 1]) for (const sg of [1, -1]) { const dn = sg * n[i]; if (dn > 1e-12) t = Math.min(t, (half[i] - sg * k[i]) / dn); }
    return Math.max(0, t);
  };
  const neg = (w) => [-w[0], -w[1]];
  const sides = {
    L: [room(neg(U), [corner(-1, -1), corner(-1, 1)]), pitch.u], R: [room(U, [corner(1, -1), corner(1, 1)]), pitch.u],
    B: [room(neg(V), [corner(-1, -1), corner(1, -1)]), pitch.v], T: [room(V, [corner(-1, 1), corner(1, 1)]), pitch.v],
  };
  const pad = {};
  for (const [k, [t, px]] of Object.entries(sides)) pad[k] = Math.min(want[k], Math.floor(t / px + 1e-6));
  return pad.L || pad.R || pad.B || pad.T ? pad : null;
}
/** Patch `rec` grown by whole pixels `pad` (capGrowth's): a NEW record, not stored -- every layer padded with its own "no
 *  change" grey (zeroGreyOf) and re-encoded in its own encoding (`replace` = { layerId, data }: that layer's values given on
 *  the grown grid instead), the size grown by the same pixel pitch, the centre moved along the patch's own axes so every old
 *  pixel stays at the same board point, and each Pixel Text layer's source re-said against the new frame (the words stay where
 *  they are: core/height/compose.js textPlacementNow reads the same anchor and scale). -> { rec, cols, rows }. */
async function grownRecord(rec, pad, replace = null) {
  await ensurePatchDecoded(rec);
  const g = patchGrid(rec), p = placed(rec), C = g.cols + pad.L + pad.R, R = g.rows + pad.B + pad.T;
  const raw = isLayered(rec) ? rec.layers : [{ id: BASE_LAYER_ID, raster: rec.raster }];
  const rasters = await Promise.all(raw.map(async (l) => {
    const vals = replace && l.id === replace.layerId ? replace.data : padGrid(decodedRaster(l.raster) || await ensureRasterDecoded(l.raster), g.cols, g.rows, pad, zeroGreyOf(l));
    return encodeRaster(vals, C, R, l.raster.enc || RASTER_ENC); // each layer in its own encoding (an image stays u16)
  }));
  const pu = p.sizeIn.w / g.cols, pv = p.sizeIn.h / g.rows, a = (p.rotation * Math.PI) / 180;
  const du = ((pad.R - pad.L) / 2) * pu, dv = ((pad.T - pad.B) / 2) * pv; // the centre's move, in the patch's own axes
  const position = { x: p.position.x + du * Math.cos(a) - dv * Math.sin(a), y: p.position.y + du * Math.sin(a) + dv * Math.cos(a) };
  const sizeIn = { w: pu * C, h: pv * R };
  const frame = { position: { ...position }, rotation: p.rotation, sizeIn: { ...sizeIn } };
  const resaid = (l, raster) => { // a Pixel Text layer / a layer with a transform: the same anchor and scale, said against the grown frame
    let out = { ...l, raster };
    const src = textSourceOf(l);
    if (src) { const now = textPlacementNow(rec, src); out = { ...out, textSource: { ...l.textSource, at: { x: now.at[0], y: now.at[1] }, scale: { ...now.scale }, frame } }; }
    const xf = xformOf(l); // read on the OLD raster (still fresh), said again for the padded one (core/height/layer-place.js)
    if (xf) { const now = textPlacementNow(p, xf); out = { ...out, xform: { ...l.xform, at: { x: now.at[0], y: now.at[1] }, scale: { ...now.scale }, frame, rasterH: raster.h } }; }
    return out;
  };
  const next = isLayered(rec) ? { ...rec, sizeIn, position, layers: rec.layers.map((l, i) => resaid(l, rasters[i])) } : { ...rec, sizeIn, position, raster: rasters[0] };
  return { rec: next, cols: C, rows: R };
}
/**
 * Patch `rec` grown (whole pixels, capGrowth: never past the board) so it holds the board points `corners` ([X, Y]: core/height/
 * layer.js pictureCorners): { rec, cols, rows, grown } -- `rec` itself when it holds them already (grown false), else a NEW
 * grown record, not stored (grownRecord: no old pixel moves or is resampled). The picture added into a feature (addImagePatch)
 * and a Pixel Text's re-bake in a patch of several layers (editor/editor-pixel-text.js rebakePixelText) read it.
 */
export async function grownPatchToFit(rec, corners) {
  const g = patchGrid(rec);
  if (!g) return null;
  const map = patchMapper(rec, board()), p = placed(rec);
  let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
  for (const [X, Y] of corners) {
    const q = map(X, Y), c = ((q.u + p.sizeIn.w / 2) * g.cols) / p.sizeIn.w, r = ((q.v + p.sizeIn.h / 2) * g.rows) / p.sizeIn.h;
    c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
  }
  const E = 1e-6, need = (x) => (x > E ? Math.ceil(x - E) : 0);
  const pad = capGrowth(rec, g.cols, g.rows, { L: need(-c0), R: need(c1 - g.cols), B: need(-r0), T: need(r1 - g.rows) });
  if (!pad) return { rec, cols: g.cols, rows: g.rows, grown: false };
  return { ...(await grownRecord(rec, pad)), grown: true };
}
/** The tools' per-patch grid state of patch `id` forgotten (its grid changed: a growth): its selection, the working copy. */
function forgetPatchGrid(id) {
  _selections.delete(id);
  if (_work && _work.id === id) _work = null;
}
/** Drop floating piece `f` onto its patch grown by `pad`: ONE commit (every layer padded, the size and centre moved). */
function dropGrown(f, pad) {
  const big = padLift(f.lift, pad), C = big.cols, R = big.rows;
  const data = placePiece(big, f.dc, f.dr, new Float32Array(C * R));
  if (f.zero) for (let k = 0; k < data.length; k++) data[k] += f.zero;
  status(lostNote(offGridCount(big, f.dc, f.dr)));
  const sel = f.sel && _selections.get(f.id);
  if (sel) _selections.set(f.id, { cols: C, rows: R, mask: shiftMask(padGrid(f.sel, sel.cols, sel.rows, pad, 0), C, R, f.dc, f.dr), path: null });
  else _selections.delete(f.id);
  _pending++;
  _chain = _chain.then(() => withLoadingStage('heightPatch', async () => {
    const rec = find(f.id);
    if (!rec || !patchLayers(rec).some((l) => l.id === f.layerId)) return; // deleted meanwhile
    const grown = await grownRecord(rec, pad, { layerId: f.layerId, data });
    updateRecord(rec.id, () => grown.rec);
    if (_work && _work.id === rec.id) _work = null; // the grid changed: the next tool reads the stored layers again
    commitStep('move');
  })).catch((e) => status(`Could not store the move: ${e && e.message ? e.message : e}`, true))
    .finally(() => { _pending--; syncHeightPanel(); syncHeightOverlay(); });
  syncHeightPanel();
  syncHeightOverlay();
  return _chain;
}
/** CANCEL the floating piece: the layer and the selection exactly as before the lift; nothing stored. */
export function cancelHeightMove() {
  const f = _float;
  if (!f) return false;
  _float = null;
  if (f.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(f.frame);
  if (_work && _work.id === f.id && _work.layerId === f.layerId) placeFloat(f, 0, 0);
  syncMoveBar();
  syncHeightOverlay();
  return true;
}
/** Nudge the floating piece (lifting it first) by `n` patch pixels toward screen direction (sx right, sy up): along the
 *  patch's own axis nearest to it (a turned patch moves along its pixels). */
export function nudgeHeightMove(sx, sy, n = MOVE_NUDGE_PX.step) {
  const rec = activeHeightLayer();
  if (!rec || !patchGrid(rec)) return false;
  if (_float && _float.id !== rec.id) dropHeightMove();
  if (!_float && !liftHeightMove(rec)) return false;
  const a = (placed(rec).rotation * Math.PI) / 180;
  const du = sx * Math.cos(a) + sy * Math.sin(a), dv = sy * Math.cos(a) - sx * Math.sin(a);
  const [dc, dr] = Math.abs(du) >= Math.abs(dv) ? [Math.sign(du) * n, 0] : [0, Math.sign(dv) * n];
  setFloatOffset(_float.dc + dc, _float.dr + dr);
  return true;
}
/** The move tool's state (the panel, tests, probes). */
export const heightMoveState = () => ({ tool: _tool, floating: !!_float, dc: _float ? _float.dc : 0, dr: _float ? _float.dr : 0, marquee: !!_marq, pending: _pending,
  patchDrag: _patchDrag ? { id: _patchDrag.id, dx: _patchDrag.dx, dy: _patchDrag.dy } : null, layerBox: _xf ? { kind: _xf.kind, moved: _xf.moved } : null });
const editorShown = () => { const m = byId('svgEditorModal'); return !m || m.style.display !== 'none'; };
/** The keys of a selection's move (window, capture phase: Esc cancels the piece without also leaving the tool). */
function onMoveKey(e) {
  if (!(_tool === 'move' || SELECT_TOOLS.includes(_tool)) || getEditorTab() !== 'height' || !editorShown()) return;
  if (e.ctrlKey || e.metaKey || e.altKey || _isTypingTarget(e.target) || _isTypingTarget(document.activeElement)) return;
  const dir = NUDGE_KEYS[e.key];
  let used = false;
  if (dir) used = !!(_tool === 'move' || _float || heightSelection()) && nudgeHeightMove(dir[0], dir[1], e.shiftKey ? MOVE_NUDGE_PX.shift : MOVE_NUDGE_PX.step);
  else if (e.key === 'Enter' && _float) { dropHeightMove(); used = true; }
  else if (e.key === 'Escape' && (_float || _marq)) { cancelMoveDrag(); cancelHeightMove(); used = true; }
  if (used) { e.preventDefault(); e.stopPropagation(); }
}
/** The Drop / Cancel pair on the canvas while a piece floats (the touch way to Enter / Esc). */
function ensureMoveBar() {
  const container = byId('editorCanvasContainer');
  if (!container || byId('heightMoveBar')) return;
  const btn = (id, text, title) => el('button', { type: 'button', id, class: 'cad-btn cad-btn-secondary', text, title, style: 'min-height:32px; min-width:84px; padding:4px 12px;' });
  // above the phone drawer and the job strip (the same offsets as #editorStatusHint), and above that hint itself
  const bar = el('div', { id: 'heightMoveBar', hidden: '', style: 'position:absolute; left:50%; bottom:calc(44px + var(--drawer-height, 0px) + var(--job-strip-height, 0px)); transform:translateX(-50%); z-index:11; display:none; gap:8px;' }, [
    btn('heightMoveDrop', '✓ Drop', 'Put the moved piece down here (Enter)'),
    btn('heightMoveCancel', '✕ Cancel', 'Put everything back as it was (Esc)'),
  ]);
  container.appendChild(bar);
  byId('heightMoveDrop').addEventListener('click', () => { dropHeightMove(); });
  byId('heightMoveCancel').addEventListener('click', () => { cancelHeightMove(); });
}
function syncMoveBar() {
  const bar = byId('heightMoveBar');
  if (!bar) return;
  bar.hidden = !_float;
  bar.style.display = _float ? 'flex' : 'none'; // the inline display would beat [hidden]
  syncHeightBar();
}

// ── the LAYER BOX (Fred 2026-12-29: "In Pixel I'd like to transform the text layers with the cursor ... and all the Pixel layers")
// The Select tool with no pixel selection and a LAYER row picked: a tap on a layer's content picks that layer and shows its box
// -- the Vector Select's own handles (editor/editor-transform-handles.js transformHandleLayout: the four corners + the rotate
// knob, its size rule, its hit-test, its scale floor). A drag inside the box MOVES the layer (whole patch pixels), a corner
// SCALES it about the opposite corner (ratio kept; Shift frees it), the knob TURNS it about its centre (Shift: 15 degree steps).
// The release stores ONE step, rendered from the layer's SOURCE (core/height/layer-place.js): a Pixel Text re-bakes its words, a
// vectorSource layer is re-rasterised at its new size, any other layer is rendered from its original pixels (layer.sourceRaster,
// kept from its first scale / turn) -- never from a raster an earlier transform made. Past the patch the patch GROWS
// (grownPatchToFit: no other layer moves or is resampled; never past the board). A drag inside a marquee / lasso selection, an
// Alt+drag and the FEATURE row's whole-patch drag keep their own gestures (above).
const pitchOf = (rec) => { const p = placed(rec), g = patchGrid(rec); return { u: p.sizeIn.w / g.cols, v: p.sizeIn.h / g.rows }; };
/** Layer `layer`'s content box in patch pixels (its decoded raster; cached per raster), or null (empty / still decoding). */
function layerExtent(layer) {
  if (!layer || !layer.raster) return null;
  const zero = zeroGreyOf(layer), key = `${layer.raster.h}|${zero}`;
  if (_extents.has(key)) { const v = _extents.get(key); _extents.delete(key); _extents.set(key, v); return v; }
  const d = decodedRaster(layer.raster);
  if (!d) { ensureRasterDecoded(layer.raster).then(() => syncHeightOverlay(), () => {}); return null; }
  const box = contentExtent(d, layer.raster.cols, layer.raster.rows, zero);
  _extents.set(key, box);
  while (_extents.size > 8) _extents.delete(_extents.keys().next().value);
  return box;
}
/** Where layer `layer` of patch `rec` stands now (core/height/layer-place.js placeOf), or null. */
function placeOfLayer(rec, layer) { return rec && layer && patchGrid(rec) ? placeOf(placed(rec), layer, patchGrid(rec), layerExtent) : null; }
/** The patch / layer the box shows (and its place: the gesture's while one runs), or null: not the Select tool, a selection or a
 *  floating piece, the FEATURE row picked, hidden by a tap on nothing. */
function boxTarget() {
  if (_tool !== 'move' || getEditorTab() !== 'height' || _boxHidden || _rowScope() !== 'layer' || _float || _patchDrag || _marq || _textBox) return null;
  if (_xf) { const rec = find(_xf.id); return rec ? { rec, layer: patchLayers(rec).find((l) => l.id === _xf.layerId), place: _xf.place } : null; }
  const rec = activeHeightLayer();
  if (!rec || !patchGrid(rec) || maskOf(rec) || rec.visible === false) return null;
  const layer = layerOf(rec);
  if (!layer || layer.visible === false) return null;
  const place = placeOfLayer(rec, layer);
  return place ? { rec, layer, place } : null;
}
/** Board [X, Y] -> editor point (inches, y down). */
const toEditor = ([X, Y]) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
/** The box's handles: transformHandleLayout over place `q` (fx left -> right, fy top -> bottom of the picture), corners only. */
function boxHandles(q) {
  const a = ((q.rot + q.turn) * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), w = q.sizeIn.w * q.scale.x, h = q.sizeIn.h * q.scale.y;
  const worldOf = (fx, fy) => { const u = (fx - 0.5) * w, v = (0.5 - fy) * h; return toEditor([q.at[0] + u * cs - v * sn, q.at[1] + u * sn + v * cs]); };
  const sz = transformHandleSize(editor());
  return { sz, ...transformHandleLayout(worldOf, sz, { cornersOnly: true }) };
}
/** The box of the picked layer as the canvas shows it (tests, probes, shots): { patchId, layerId, kind, place, records }, or null. */
export function heightLayerBox() {
  const t = boxTarget();
  return t ? { patchId: t.rec.id, layerId: t.layer.id, kind: t.place.kind, place: t.place, records: boxHandles(t.place).records } : null;
}
/** Draw the box (its outline, the corner squares, the rotate tick and knob) on the canvas, or hide it. */
function drawLayerBox() {
  if (!_g) return;
  let g = _g.querySelector('#heightLayerBox');
  const t = boxTarget();
  if (!t) { if (g) g.setAttribute('display', 'none'); return; }
  if (!g) g = svgEl('g', { id: 'heightLayerBox', 'pointer-events': 'none' }, _g);
  else if (g !== _g.lastChild) _g.appendChild(g);
  g.removeAttribute('display');
  while (g.firstChild) g.firstChild.remove();
  const lay = boxHandles(t.place), sz = lay.sz, sw = sz * (0.0025 / 0.012); // the Vector handles' stroke ratio
  const pts = placeCorners(t.place).map(toEditor).map((q) => `${fmt(q.x)},${fmt(q.y)}`).join(' ');
  svgEl('polygon', { points: pts, fill: 'none', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), 'stroke-dasharray': `${fmt(4 * sw)} ${fmt(3 * sw)}`, class: 'height-layer-box' }, g);
  const r = lay.rotate;
  svgEl('line', { x1: fmt(r.x1), y1: fmt(r.y1), x2: fmt(r.x2), y2: fmt(r.y2), stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw) }, g);
  for (const [i, q] of lay.squares.entries()) svgEl('rect', { x: fmt(q.x - sz), y: fmt(q.y - sz), width: fmt(2 * sz), height: fmt(2 * sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'height-layer-handle', 'data-handle': lay.records[i].id }, g);
  svgEl('circle', { cx: fmt(r.x2), cy: fmt(r.y2), r: fmt(sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'height-layer-handle', 'data-handle': 'rotate' }, g);
}
/** The top layer (of the top shown patch) with content under editor point `pt`: { rec, layer }, or null. */
function layerContentAt(pt) {
  const [X, Y] = toBoard(pt), all = list(), ed = editor();
  let side = null;
  try { side = canvasSide(ed); } catch (_) { side = null; }
  for (let i = all.length - 1; i >= 0; i--) {
    const rec = all[i];
    if (!rec || rec.enabled === false || !isPatchShown(rec.id) || !patchGrid(rec) || (side && recordSide(rec) !== side)) continue;
    const q = boardToPatchPixel(placed(rec), X, Y);
    if (!q.inside) continue;
    const { cols, rows } = patchGrid(rec), c = Math.min(cols - 1, Math.max(0, Math.round(q.c))), r = Math.min(rows - 1, Math.max(0, Math.round(q.r)));
    const ls = patchLayers(rec);
    for (let j = ls.length - 1; j >= 0; j--) {
      const l = ls[j];
      if (!l.visible || !l.raster) continue;
      const d = decodedRaster(l.raster);
      if (!d) { ensureRasterDecoded(l.raster).catch(() => {}); continue; }
      if (isContent(d[r * cols + c], zeroGreyOf(l))) return { rec, layer: l };
    }
  }
  return null;
}
/** True when the Select tool's press runs the layer box (no selection, no floating piece, the LAYER row, no Alt marquee). */
function usesLayerBox(e) {
  const rec = activeHeightLayer();
  return !_float && _rowScope() === 'layer' && !(rec && maskOf(rec)) && !(e && e.altKey && rec && maskOf(rec));
}
/** The Select press with the box: a handle, inside the box, or a layer's content (picked: the box moves to it); nothing = hide. */
function beginLayerBox(pt, e) {
  const ed = editor(), at = (ed && ed._pressFinger) || pt; // an existing thing is grabbed at the FINGER (the editor's rule)
  const t = boxTarget();
  if (t) {
    const h = hitTestHandle(boxHandles(t.place).records, at);
    if (h) return startLayerBox(t, h.kind === 'rotate' ? 'rotate' : 'scale', h, at);
    const [X, Y] = toBoard(at);
    if (insidePlace(t.place, X, Y)) return startLayerBox(t, 'move', null, at);
  }
  const hit = layerContentAt(at);
  if (!hit) { if (!_boxHidden) { _boxHidden = true; syncHeightOverlay(); } return false; }
  _boxHidden = false;
  if (_active !== hit.rec.id || layerOf(hit.rec)?.id !== hit.layer.id) {
    _active = hit.rec.id;
    _activeLayer.set(hit.rec.id, hit.layer.id);
    syncHeightPanel();
    selectionChanged();
  }
  const place = placeOfLayer(hit.rec, hit.layer);
  if (!place) { syncHeightOverlay(); return false; }
  return startLayerBox({ rec: hit.rec, layer: hit.layer, place }, 'move', null, at);
}
function startLayerBox(t, kind, handle, at) {
  const work = workingCopy(t.rec);
  if (!work || work.layerId !== t.layer.id) return false; // still decoding
  const ed = editor();
  if (ed) ed._grabAtFinger = true; // the drag follows the finger, not the aim marker
  _xf = { id: t.rec.id, layerId: t.layer.id, kind, pt0: at, start: toBoard(at), place0: t.place, place: t.place, base: Float32Array.from(work.data), zero: zeroGreyOf(t.layer), moved: false, frame: 0,
    anchor: handle && handle.kind === 'scale' ? toBoard({ x: handle.ax, y: handle.ay }) : null, grip: handle ? toBoard({ x: handle.hx, y: handle.hy }) : null };
  syncHeightOverlay();
  return true;
}
function moveLayerBox(pt, e) {
  const x = _xf;
  _hover = pt;
  if (!x) return;
  if (!x.moved && Math.hypot(pt.x - x.pt0.x, pt.y - x.pt0.y) / cssPx() < DRAG_START_PX) return;
  x.moved = true;
  const rec = find(x.id);
  if (!rec) return;
  const [X, Y] = toBoard(pt), q0 = x.place0;
  if (x.kind === 'move') x.place = movedPlace(q0, X - x.start[0], Y - x.start[1], pitchOf(rec));
  else if (x.kind === 'rotate') {
    const ang = (p) => Math.atan2(p[1] - q0.at[1], p[0] - q0.at[0]);
    let deg = ((ang([X, Y]) - ang(x.grip)) * 180) / Math.PI;
    if (e && e.shiftKey) deg = Math.round(deg / 15) * 15; // the Vector rotate handle's Shift
    x.place = turnedPlace(q0, deg);
  } else {
    // the corner's own axes: the drag from the anchor (the opposite corner), along the picture's turned axes
    const [ou, ov] = inPicture(q0, x.grip[0], x.grip[1]).map((v, i) => v - inPicture(q0, x.anchor[0], x.anchor[1])[i]);
    const [nu, nv] = inPicture(q0, X, Y).map((v, i) => v - inPicture(q0, x.anchor[0], x.anchor[1])[i]);
    const mx = minScaleFactor(q0.sizeIn.w * q0.scale.x), my = minScaleFactor(q0.sizeIn.h * q0.scale.y); // the Vector handles' floor
    let fx, fy;
    if (e && e.shiftKey) { fx = Math.max(mx, Math.abs(ou) > 1e-9 ? nu / ou : 1); fy = Math.max(my, Math.abs(ov) > 1e-9 ? nv / ov : 1); }
    else { fx = fy = Math.max(Math.max(mx, my), cornerScale(ou, ov, nu, nv)); } // ratio kept (the Vector corner's projection)
    x.place = scaledPlace(q0, { x: fx, y: fy }, x.anchor);
  }
  if (x.frame) return; // one preview per animation frame
  const run = () => {
    x.frame = 0;
    if (_xf !== x || !_work || _work.id !== x.id || _work.layerId !== x.layerId) return;
    const r = find(x.id);
    if (!r) return;
    previewPlace(x.base, placed(r), patchGrid(r), x.place0, x.place, x.zero, _work.data);
    liveRedraw();
    drawLayerBox();
    drawCursor();
  };
  if (typeof requestAnimationFrame === 'function') x.frame = requestAnimationFrame(run); else run();
}
function stopLayerBox() {
  const x = _xf;
  _xf = null;
  if (x && x.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(x.frame);
  return x;
}
/** The release: no travel = the pick only (nothing stored); else ONE step at the new place. */
function endLayerBox() {
  const x = stopLayerBox();
  if (!x || !x.moved) { syncHeightOverlay(); return _chain; }
  return commitLayerPlace(x.id, x.layerId, x.place);
}
/** A drag the editor abandoned (a pinch): the layer as it was, nothing stored. */
function cancelLayerBox() {
  const x = stopLayerBox();
  if (!x) return;
  if (_work && _work.id === x.id && _work.layerId === x.layerId) _work.data.set(x.base);
  liveRedraw();
  syncHeightOverlay();
}
/**
 * Layer `layerId` of patch `id` stored at place `q` (core/height/layer-place.js): ONE step, on the commit chain. A text re-bakes
 * its words, a vectorSource layer is re-rasterised, a raster layer is rendered from its source; the patch grows to hold it.
 * `deps`: { text: Pixel Text deps (editor/editor-pixel-text.js PIXEL_TEXT_DEPS), paintVector(vs, w, h) -> grey picture }.
 */
function commitLayerPlace(id, layerId, q, deps = {}) {
  _pending++;
  _chain = _chain.then(() => withLoadingStage('heightPatch', async () => {
    const rec = find(id), layer = rec && patchLayers(rec).find((l) => l.id === layerId);
    if (layer) await storeLayerPlace(rec, layer, q, deps);
  })).catch((e) => status(`Could not store the transform: ${e && e.message ? e.message : e}`, true))
    .finally(() => { _pending--; if (_work && _work.id === id) _work = null; syncHeightPanel(); syncHeightOverlay(); });
  syncHeightOverlay();
  return _chain;
}
const PAST_BOARD_NOTE = 'Part of the layer is past the board edge: it is kept, move it back to see it.';
async function storeLayerPlace(rec, layer, q, deps) {
  const p0 = placed(rec);
  if (q.kind === 'text') { // the words, re-baked at the new place (sharp: PIXEL_TEXT_SHARP), the patch grown or refitted by the bake
    const src = textSourceOf(layer);
    const ts = { ...layer.textSource, at: { x: q.at[0], y: q.at[1] }, scale: { x: q.scale.x, y: q.scale.y }, turn: normTurn(q.turn),
      frame: { position: { ...p0.position }, rotation: p0.rotation, sizeIn: { ...p0.sizeIn } } };
    if (!ts.turn) delete ts.turn; // absent = 0, as a bake writes it
    const mod = withLayer(rec, layer.id, (l) => ({ ...l, textSource: ts }));
    const { rebakePixelText, PIXEL_TEXT_DEPS } = await import('../editor/editor-pixel-text.js');
    const r = await rebakePixelText(mod, layer.id, src.words, { sizeIn: src.sizeIn, rotation: src.rotation }, { ...PIXEL_TEXT_DEPS, ...(deps.text || {}), heightPanel: async () => ({ replaceTextLayer, grownPatchToFit }) });
    return r.ok;
  }
  const g0 = patchGrid(rec), zero = zeroGreyOf(layer), enc = layer.raster.enc || RASTER_ENC, xf = xformOf(layer);
  // the source: a vector picture; the layer's original pixels (sourceRaster, while its transform is fresh); else its content now
  let src = null, keepSrc = null;
  if (q.kind === 'raster') {
    if (xf && layer.sourceRaster) {
      const s = layer.sourceRaster;
      src = { values: decodedRaster(s) || await ensureRasterDecoded(s), cols: s.cols, rows: s.rows };
      keepSrc = s;
    } else {
      const data = decodedRaster(layer.raster) || await ensureRasterDecoded(layer.raster);
      const box = q.box || contentExtent(data, g0.cols, g0.rows, zero);
      if (!box) return false;
      src = cropGrid(data, g0.cols, box);
    }
  }
  // a plain move of a layer with no transform: an exact whole-pixel copy, nothing more stored (the project stays its size)
  const plain = q.kind === 'raster' && !xf && normTurn(q.turn) === 0 && q.scale.x === 1 && q.scale.y === 1;
  const fit = await grownPatchToFit(rec, placeCorners(q));
  const base = fit.grown ? fit.rec : rec, p = placed(base), grid = { cols: fit.cols, rows: fit.rows };
  let values, lost = null;
  if (q.kind === 'vector') {
    const d = Math.max(grid.cols / p.sizeIn.w, grid.rows / p.sizeIn.h), size = { w: q.sizeIn.w * q.scale.x, h: q.sizeIn.h * q.scale.y };
    const burn = await import('../editor/editor-emoji-burn.js');
    const px = burn.vectorRasterSize(size, d);
    const img = await (deps.paintVector || burn.paintVectorSource)(layer.vectorSource, px.w, px.h);
    ({ values } = renderPlace({ values: img.values, cols: img.width, rows: img.height, topFirst: true }, q, p, grid, zero));
  } else ({ values, lost } = renderPlace(src, q, p, grid, zero));
  const raster = await encodeRaster(values, grid.cols, grid.rows, enc);
  const sourceRaster = plain || q.kind !== 'raster' ? null : (keepSrc || await encodeRaster(src.values, src.cols, src.rows, enc));
  const xform = plain ? null : xformRecord(q, p, raster.h);
  if (find(rec.id) !== rec) return false; // the patch changed meanwhile: nothing stored
  if (fit.grown) forgetPatchGrid(rec.id);
  updateRecord(rec.id, () => withLayer(base, layer.id, (l) => {
    const { xform: _x, sourceRaster: _s, ...rest } = l;
    return { ...rest, raster, ...(xform ? { xform } : {}), ...(sourceRaster ? { sourceRaster } : {}) };
  }));
  const half = [P.widthIn / 2, P.heightIn / 2];
  status(lost ? lostNote(lost) : lost === null && placeCorners(q).some(([X, Y]) => Math.abs(X) > half[0] + 1e-6 || Math.abs(Y) > half[1] + 1e-6) ? PAST_BOARD_NOTE : '');
  _active = rec.id;
  _activeLayer.set(rec.id, layer.id);
  commitStep('transform');
  return true;
}
/** Where layer `layerId` (absent: the picked one) of patch `patchId` (absent: the active one) stands now: its place (core/height/
 *  layer-place.js), or null. Decodes first. (Tests, probes.) */
export async function heightLayerPlace(patchId = null, layerId = null) {
  const rec = patchId ? find(patchId) : activeHeightLayer();
  const layer = rec && (layerId ? patchLayers(rec).find((l) => l.id === layerId) : layerOf(rec));
  if (!layer || !layer.raster) return null;
  await ensureRasterDecoded(layer.raster);
  return placeOfLayer(rec, layer);
}
/**
 * The layer box's commit through the same path as a drag: layer `layerId` (absent: the picked one) of patch `patchId` (absent:
 * the active one) scaled by `scale` (a number or { x, y }, about its centre), turned `turn` degrees ccw, then moved by `move` =
 * [dX, dY] board inches (whole patch pixels). ONE step. `deps`: commitLayerPlace's. Resolves true when it was stored.
 */
export async function transformHeightLayer({ patchId = null, layerId = null, scale = null, turn = 0, move = null } = {}, deps = {}) {
  await _chain;
  const rec = patchId ? find(patchId) : activeHeightLayer();
  let q = await heightLayerPlace(rec && rec.id, layerId);
  if (!q) return false;
  const lid = layerId || layerOf(rec).id;
  if (scale) q = scaledPlace(q, typeof scale === 'number' ? { x: scale, y: scale } : scale);
  if (turn) q = turnedPlace(q, turn);
  if (move) q = movedPlace(q, move[0], move[1], pitchOf(rec));
  const before = find(rec.id);
  await commitLayerPlace(rec.id, lid, q, deps);
  return find(rec.id) !== before;
}

// ── heightmap import (slice 2; core/height/import.js): an IMAGE layer, its grey kept, its mapping live ────────────────
/**
 * Import a heightmap file (`file`: a File, or { name, bytes }) as an image layer: into the active patch (resampled to its
 * grid, above its active layer) or, with `asNewPatch` (or no patch yet), as a new patch sized to the image's aspect (the
 * largest that fits the board, 100 px/in). The mapping comes from an exported file's name (name_0-0.5in.png), else the
 * declared default. ONE step. `loaders`: the file readers (tests). Resolves to the new layer, or null.
 */
export async function importHeightmap(file, { asNewPatch = _tools.file.asNewPatch, loaders = HEIGHTMAP_LOADERS } = {}) {
  const name = (file && file.name) || 'heightmap';
  dropHeightMove();
  let made = null, info = null;
  try {
    await withLoadingStage('heightImport', async () => {
      // a File / Blob (its own .bytes is a METHOD in current browsers), or { name, bytes } (tests, probes)
      const bytes = typeof Blob !== 'undefined' && file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : file.bytes;
      const img = await decodeHeightmap(name, bytes, loaders);
      info = img;
      const into = asNewPatch ? null : activeHeightLayer();
      const g = into ? patchGrid(into) : null;
      let sizeIn = null, cols, rows;
      if (g) ({ cols, rows } = g);
      else {
        const k = Math.min(P.widthIn / img.width, P.heightIn / img.height);
        sizeIn = { w: img.width * k, h: img.height * k };
        ({ cols, rows } = gridOfSize(sizeIn));
      }
      const layer = await imageLayerFrom(name, img, cols, rows);
      made = into ? { id: into.id, layer } : { rec: imagePatchRecord(name, layer, sizeIn), layer };
    });
  } catch (e) {
    status(`Could not read the heightmap: ${e && e.message ? e.message : e}`, true);
    return null;
  }
  if (!made) return null;
  if (made.rec) addImagePatchRecord(made.rec, made.layer, 'import');
  else {
    if (!find(made.id)) return null;
    _active = made.id;
    insertLayer(made.layer, 'import');
  }
  status(`${name}: ${info.width} x ${info.height} px, ${info.bits === 32 ? 'float' : `${info.bits}-bit`}. Paint over it on a paint layer above.`);
  return made.layer;
}

/** A patch size's pixel grid at 100 px/in (newHeightLayer's rule), or at `pxPerIn` (the Pixel Text's sharp bake). */
const gridOfSize = (sizeIn, pxPerIn = HEIGHT_PX_PER_IN) => ({ cols: Math.max(1, Math.round(sizeIn.w * pxPerIn)), rows: Math.max(1, Math.round(sizeIn.h * pxPerIn)) });
/** THE image -> Pixel step: a decoded picture (core/height/import.js's shape: { width, height, values grey 0..1, row 0 = the
 *  top, bits }) as an IMAGE layer on a cols x rows grid. Its mapping: an exported file's name's (name_0-0.5in.png), else the
 *  declared default (IMAGE_MAPPING_DEFAULTS: black = 0, white = 0.25 in). */
async function imageLayerFrom(name, img, cols, rows, onGrid = null) {
  const raster = await encodeRaster(onGrid || resampleToGrid(img.values, img.width, img.height, cols, rows), cols, rows, RASTER_ENC_U16); // onGrid: already laid on the grid (addImagePatch into a feature)
  const mapping = mappingFromName(name) || { ...IMAGE_MAPPING_DEFAULTS };
  return { id: newLayerId(), name, kind: 'image', visible: true, opacity: 1, blend: 'normal', raster, mapping, source: { name, width: img.width, height: img.height, bits: img.bits } };
}
/** A patch named after a layer / a file: its name without a file extension (an import, 'Move to new feature'). */
const patchNameOf = (name) => String(name).replace(/\.[a-z0-9]+$/i, '');
/** A new patch record holding that one image layer (`place`: its { position, rotation }, absent = the defaults). */
const imagePatchRecord = (name, layer, sizeIn, place = null) => ({
  ...normaliseHeightLayer({}), ...HEIGHT_NEW_FIELDS, id: newHeightId(), name: patchNameOf(name), sizeIn,
  ...(place ? { position: { x: place.position.x, y: place.position.y }, rotation: place.rotation } : {}), layers: [layer],
});
/** The new patch joins the list, made active: ONE step. */
function addImagePatchRecord(rec, layer, what) {
  P.heightLayers = [...list(), rec];
  _active = rec.id;
  _activeLayer.set(rec.id, layer.id);
  commitStep(what);
  syncHeightPanel();
  syncHeightOverlay();
}
/**
 * A picture already in memory (`img`: the decoded shape above) placed at `place` = { position: {x, y} board inches from the
 * centre, +Y up; rotation: degrees counter-clockwise; sizeIn: { w, h } } -- the emoji burn's 'Convert to Pixel'
 * (editor/editor-emoji-burn.js) and the Pixel Text (editor/editor-pixel-text.js), through the same image layer an imported file
 * makes. WHERE it goes (owner 2026-12-29, "In my head, I create a feature and select it to add the text into it"):
 *  - a Pixel feature is selected (activeHeightLayer: the one the Pixel tools edit, the rule a heightmap import goes "into" by):
 *    INTO it, as a new image layer above its active layer, so the feature's settings (Flat emboss, Strength, Z offset, Cover /
 *    Add, Thicken side) carve it. The picture keeps its spot, turn and size on the board: laid into the feature's grid there
 *    (core/height/import.js layImageIntoGrid), transparent everywhere else. Where it reaches past the feature, the feature
 *    GROWS by whole pixels (grownPatchToFit: its layers padded, never moved or resampled; never past the board, the move's own
 *    rule). A Pixel Text keeps its words and its turn in the feature (textSource.frame / turn), so it re-edits;
 *  - none (the board has no Pixel feature): a NEW patch of that one layer at `place`, made the selected one -- the next text
 *    goes into it. `pxPerIn`: its grid's density (absent = 100 px/in); `textSource`: the Pixel Text's words; `iconSource`: an icon
 *    library pick's source ({ library, id, url, name }, kept on the layer so its picture can be fetched again).
 * `beforeCommit()` runs just before the ONE step is pushed (the burn removes its text there, so one undo puts the text back and
 * takes the picture out). Resolves to the record that holds it (null: the feature changed meanwhile, nothing added).
 */
export async function addImagePatch(name, img, place, { beforeCommit = null, what = 'emoji', pxPerIn = HEIGHT_PX_PER_IN, textSource = null, vectorSource = null, iconSource = null } = {}) {
  dropHeightMove();
  const into = activeHeightLayer();
  if (into && patchGrid(into)) return addImageIntoPatch(into, name, img, place, { beforeCommit, what, textSource, vectorSource, iconSource });
  const sizeIn = { w: place.sizeIn.w, h: place.sizeIn.h };
  const { cols, rows } = gridOfSize(sizeIn, pxPerIn);
  const layer = await imageLayerFrom(name, img, cols, rows);
  if (textSource) layer.textSource = textSource;
  if (iconSource) layer.iconSource = { ...iconSource }; // an icon library pick: where its picture came from (main/icon-library-sheet.js)
  const rec = { ...imagePatchRecord(name, layer, sizeIn, place), pxPerIn }; // the density it was made at (layer.js HEIGHT_LAYER_DEFAULTS)
  if (vectorSource) withVectorSource(layer, vectorSource, { at: [rec.position.x, rec.position.y], sizeIn, scale: { x: 1, y: 1 }, turn: 0, rot: rec.rotation }, placed(rec));
  if (beforeCommit) beforeCommit();
  addImagePatchRecord(rec, layer, what);
  return rec;
}
/** A picture baked from a VECTOR source (owner 2026-12-29: an emoji's Noto burn, the icon library's SVGs): the layer keeps it
 *  (`vectorSource`, core/height/layer.js PIXEL_LAYER_PLACE_DEFAULTS) and its place (`xform`), so the layer box re-rasterises it
 *  sharp at a new size. `q` = its place, `frame` = the placed patch it was laid in. */
function withVectorSource(layer, vectorSource, q, frame) {
  layer.vectorSource = JSON.parse(JSON.stringify(vectorSource));
  layer.xform = xformRecord(q, frame, layer.raster.h);
  return layer;
}
/** addImagePatch INTO the selected feature `into` (see there): grown to hold the picture, the picture laid into its grid, ONE step. */
async function addImageIntoPatch(into, name, img, place, { beforeCommit, what, textSource, vectorSource, iconSource }) {
  let fit = null, layer = null, frame = null, turn = 0;
  await withLoadingStage('heightImport', async () => {
    fit = await grownPatchToFit(into, pictureCorners(place.position, place.rotation, place.sizeIn.w, place.sizeIn.h));
    const p = placed(fit.rec), q = patchMapper(fit.rec, board())(place.position.x, place.position.y);
    turn = (place.rotation || 0) - p.rotation;
    const values = layImageIntoGrid(img, { local: { x: q.u, y: q.v }, w: place.sizeIn.w, h: place.sizeIn.h, turn }, { cols: fit.cols, rows: fit.rows, sizeIn: p.sizeIn });
    layer = await imageLayerFrom(name, img, fit.cols, fit.rows, values);
    frame = { position: { ...p.position }, rotation: p.rotation, sizeIn: { ...p.sizeIn } };
  });
  if (find(into.id) !== into || activeHeightLayer() !== into) return null; // changed meanwhile: nothing added
  // the words said against the feature: the anchor where it is, scale 1, the feature's frame, their turn in it
  if (textSource) layer.textSource = { ...textSource, scale: { x: 1, y: 1 }, frame, ...(Math.abs(turn) > 1e-9 ? { turn } : {}) };
  if (vectorSource) withVectorSource(layer, vectorSource, { at: [place.position.x, place.position.y], sizeIn: { ...place.sizeIn }, scale: { x: 1, y: 1 }, turn, rot: frame.rotation }, frame);
  if (iconSource) layer.iconSource = { ...iconSource }; // an icon library pick: where its picture came from + its credit
  insertLayer(layer, what, { base: fit.grown ? fit.rec : null, beforeCommit });
  return find(into.id);
}
/**
 * The Pixel Text's re-bake (editor/editor-pixel-text.js rebakePixelText): layer `layerId` of patch `patchId` gets the grey
 * `values` (cols x rows, raster rows bottom first) as its new raster and `textSource` as its words -- the SAME layer (id,
 * mapping, blend, opacity kept). `place` = { position, rotation, sizeIn }: the patch refitted to the new words (a patch of
 * that one layer), null = the patch's grid and placement kept. `names` = { patch, layer }: a new name each, null = kept.
 * ONE step. Resolves to the new record, or null (the patch / layer is gone, or the grid would not fit its other layers).
 */
export async function replaceTextLayer(patchId, layerId, { values, cols, rows, place = null, textSource, names = {}, base = null }) {
  dropHeightMove();
  const raster = await encodeRaster(values, cols, rows, RASTER_ENC_U16);
  const rec = find(patchId);
  if (!rec || !patchLayers(rec).some((l) => l.id === layerId)) return null;
  const g = patchGrid(base || rec); // `base`: the patch grown for the new words (grownPatchToFit), stored in this same step
  if (!place && g && (g.cols !== cols || g.rows !== rows)) return null; // every layer of a patch has its grid
  if (place && patchLayers(rec).length > 1) return null;
  if (base) forgetPatchGrid(patchId);
  updateRecord(patchId, (r) => {
    const next = withLayer(base || r, layerId, (l) => ({ ...l, raster, textSource, ...(names.layer ? { name: names.layer } : {}) }));
    return {
      ...next, ...(names.patch ? { name: names.patch } : {}),
      ...(place ? { position: { x: place.position.x, y: place.position.y }, rotation: place.rotation, sizeIn: { w: place.sizeIn.w, h: place.sizeIn.h }, pxPerIn: cols / place.sizeIn.w } : {}),
    };
  });
  _active = patchId;
  _activeLayer.set(patchId, layerId);
  commitStep('text');
  syncHeightPanel();
  syncHeightOverlay();
  return find(patchId);
}

// ── heightmap export (slice 2; core/height/export.js): the composite as a 16-bit grey PNG ─────────────────────────────
/** The browser's download of `bytes` as `fileName`. */
function saveBytes(bytes, fileName, type) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return;
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
/**
 * 'Export heightmap': the active patch's composite (every visible layer) as a 16-bit greyscale PNG named with its range
 * (name_0-0.5in.png). `png16`: the library loader (tests); `download` false: only return it. `patchId`: that patch's instead
 * of the active one (a Pixel feature row's Download, main/download-menu.js FEATURE_DOWNLOADS). Resolves to
 * { bytes, fileName, range } or null (the reason in the panel status).
 */
export async function exportHeightmap({ png16 = null, download = true, patchId = null } = {}) {
  dropHeightMove();
  const rec = patchId != null ? find(patchId) : activeHeightLayer();
  if (!rec || !patchGrid(rec)) return null;
  let out = null;
  try {
    await withLoadingStage('heightExport', async () => {
      const comp = patchComposite(rec) || await ensurePatchDecoded(rec);
      const g = patchGrid(rec);
      out = await exportHeightmapPng(comp, g.cols, g.rows, rec.name || 'height', png16 ? { png16 } : {});
    });
  } catch (e) {
    status(`Could not write the heightmap: ${e && e.message ? e.message : e}`, true);
    return null;
  }
  if (download) {
    const project = (await import('./cloud-project-manager.js')).currentProjectName();
    out.fileName = downloadName(out.fileName.replace(/\.png$/i, ''), 'png', project, out.fileName); // '<project> - <patch>_<range>.png'
    saveBytes(out.bytes, out.fileName, 'image/png');
  }
  status(`${out.fileName}: 16-bit grey, ${out.range.lo === 0 ? 'black = 0' : 'mid-grey = 0'}, ${out.range.lo} to ${out.range.hi} in.`);
  return out;
}

// ── patches ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** 'New height patch': an unpainted patch over the whole board, made active. One step. */
export async function newHeightPatch() {
  dropHeightMove();
  let rec = null;
  await withLoadingStage('heightPatch', async () => { rec = await newHeightLayer(board(), `Pixel ${list().length + 1}`); });
  P.heightLayers = [...list(), rec];
  _active = rec.id;
  commitStep('add');
  syncHeightPanel();
  syncHeightOverlay();
  return rec;
}
/** Rename patch `id` (the editor layer stack's row menu; one step; an unchanged or empty name writes nothing). */
export function renameHeightPatch(id, name) {
  const rec = find(id), next = String(name == null ? '' : name).trim();
  if (!rec || !next || next === rec.name) return false;
  updateRecord(id, (r) => ({ ...r, name: next }));
  commitStep('rename');
  syncHeightPanel();
  return true;
}
export function removeHeightPatch(id) {
  if (!find(id)) return;
  dropHeightMove();
  if (_stroke && _stroke.id === id) cancelStroke();
  P.heightLayers = list().filter((l) => !(l && l.id === id));
  if (_work && _work.id === id) _work = null;
  _activeLayer.delete(id);
  _selections.delete(id);
  if (_active === id) _active = list()[0]?.id ?? null;
  commitStep('remove');
  syncHeightPanel();
  syncHeightOverlay();
}
/** An optional stamp field of patch `id` with no HEIGHT_CONTROLS entry (the layer stack's card rows, main/layer-stack.js
 *  FEATURE_CARD_ROWS, e.g. `strength`): `value` undefined REMOVES the field (absent = its default, the patch as before). One step. */
export function setHeightStampField(id, field, value) {
  return setHeightStampFields(id, { [field]: value });
}
/** Several stamp fields of a patch at once (field -> value, undefined removes it): ONE step (the Organic <-> Flat pair,
 *  core/stamp/pass-fields.js surfaceFollowWrite). */
export function setHeightStampFields(id, fields) {
  if (!find(id)) return false;
  dropHeightMove();
  updateRecord(id, (r) => { const n = { ...r }; for (const [field, value] of Object.entries(fields)) { if (value === undefined) delete n[field]; else n[field] = value; } return n; });
  commitStep(Object.keys(fields).join('+'));
  syncHeightPanel();
  return true;
}
export function setHeightEnabled(id, on) {
  if (!find(id)) return;
  dropHeightMove();
  updateRecord(id, (r) => ({ ...r, enabled: !!on }));
  commitStep('enabled');
  syncHeightPanel();
  syncHeightOverlay();
}

// ── the layers of the active patch (slice 2): each change ONE step ─────────────────────────────────────────────────
/** Insert `layer` (a full layer object) into the active patch just above its active layer, make it active. One step.
 *  `base`: the patch grown to take it (grownPatchToFit's record, its layers padded) stored with it in that step;
 *  `beforeCommit()`: run just before the step is pushed (the emoji burn removes its text there). */
function insertLayer(layer, what, { base = null, beforeCommit = null } = {}) {
  dropHeightMove();
  const rec = activeHeightLayer();
  if (!rec) return null;
  const at = layerOf(rec);
  if (base) forgetPatchGrid(rec.id);
  updateRecord(rec.id, (r) => {
    const L = layeredRecord(base || r);
    const i = at ? L.layers.findIndex((l) => l.id === at.id) : L.layers.length - 1;
    const layers = [...L.layers];
    layers.splice(i + 1, 0, layer);
    return { ...L, layers };
  });
  _activeLayer.set(rec.id, layer.id);
  if (beforeCommit) beforeCommit();
  commitStep(what);
  syncHeightPanel();
  syncHeightOverlay();
  return layer;
}
/** '＋ Paint layer': an unpainted paint layer (the patch's grid) above the active layer. */
export async function addPaintLayer() {
  const rec = activeHeightLayer();
  const g = patchGrid(rec);
  if (!g) return null;
  let raster = null;
  await withLoadingStage('heightPatch', async () => { raster = await encodeRaster(new Float32Array(g.cols * g.rows), g.cols, g.rows); });
  if (!find(rec.id)) return null;
  const n = patchLayers(find(rec.id)).length + 1;
  return insertLayer({ id: newLayerId(), name: `Layer ${n}`, kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster }, 'layer-add');
}
/** Delete a layer of the active patch (never its last one: the patch's own Delete removes that). */
export function removePatchLayer(layerId) {
  dropHeightMove();
  const rec = activeHeightLayer();
  const ls = patchLayers(rec);
  if (!rec || ls.length < 2 || !ls.some((l) => l.id === layerId)) return false;
  if (_stroke && _stroke.id === rec.id) cancelStroke();
  const i = ls.findIndex((l) => l.id === layerId);
  updateRecord(rec.id, (r) => { const L = layeredRecord(r); return { ...L, layers: L.layers.filter((l) => l.id !== layerId) }; });
  if (_work && _work.id === rec.id && _work.layerId === layerId) _work = null;
  if (layerOf(rec).id === layerId) _activeLayer.set(rec.id, (ls[i - 1] || ls[i + 1]).id); // the layer under it becomes active
  commitStep('layer-remove');
  syncHeightPanel();
  syncHeightOverlay();
  return true;
}
/** Move a layer one place up (+1, toward the top) or down (-1). */
export function movePatchLayer(layerId, dir) {
  dropHeightMove();
  const rec = activeHeightLayer();
  const ls = patchLayers(rec);
  const i = ls.findIndex((l) => l.id === layerId), j = i + (dir > 0 ? 1 : -1);
  if (i < 0 || j < 0 || j >= ls.length) return false;
  updateRecord(rec.id, (r) => { const L = layeredRecord(r); const layers = [...L.layers]; [layers[i], layers[j]] = [layers[j], layers[i]]; return { ...L, layers }; });
  commitStep('layer-move');
  syncHeightPanel();
  syncHeightOverlay();
  return true;
}
/** 'Move to new feature' (Fred 2026-12-27, "the height map could be moved to its own pixel feature"; main/layer-stack.js
 *  EDITOR_ROW_MENU 'toFeature'): layer `layerId` of patch `id` leaves it for a NEW patch -- the same layer object (its raster,
 *  kind, blend, opacity, mapping) and a copy of every patch setting (place, size, rotation, Raised / Carved, blend, Z offset,
 *  Thicken side, Strength, softness, ground...), so it lands where it was on the board. Named the layer's name (an imported
 *  file's without its extension, as the import names its patch); next to the patch in the list and the stack order: right
 *  after it (on screen directly above), or right before it when it was the patch's bottom layer (still composited first).
 *  The new patch and its layer become the ones the tools edit. Never the patch's last layer. ONE step. Returns the new
 *  record, or null. */
export function moveLayerToNewPatch(id, layerId) {
  const rec = find(id), ls = patchLayers(rec);
  const i = ls.findIndex((l) => l.id === layerId);
  if (!rec || ls.length < 2 || i < 0) return null;
  dropHeightMove();
  if (_stroke && _stroke.id === id) cancelStroke();
  const L = layeredRecord(rec);
  const layer = L.layers.find((l) => l && l.id === layerId);
  const { id: _from, layers: _all, ...settings } = L;
  const made = { ...settings, id: newHeightId(), name: patchNameOf(layer.name || L.name), layers: [layer] };
  const bottom = i === 0;
  const recs = list().map((r) => (r && r.id === id ? { ...L, layers: L.layers.filter((l) => l.id !== layerId) } : r));
  const at = recs.findIndex((r) => r && r.id === id);
  recs.splice(bottom ? at : at + 1, 0, made);
  P.heightLayers = recs;
  const order = orderAfterSplit(P.layerOrder, heightKey(rec), heightKey(rec), heightKey(made), bottom);
  if (order !== P.layerOrder) P.layerOrder = order;
  if (_work && _work.id === id) _work = null;
  if (layerOf(rec).id === layerId) _activeLayer.set(id, (ls[i - 1] || ls[i + 1]).id);
  _active = made.id;
  _activeLayer.set(made.id, layerId);
  commitStep('layer-to-patch');
  syncHeightPanel();
  syncHeightOverlay();
  return made;
}
/** Detection only (Fred 2026-12-27, via the advisor: "ship it with a detection-only notice, no guard"): would moving layer
 *  `layerId` out of patch `id` (moveLayerToNewPatch) change the carve? Inside one patch the layers combine by their blend
 *  and the patch's Z offset / ground / Max apply once to the result; as two patches they stack. So: does its painted footprint
 *  meet another shown layer's -- within the 1-pixel reach of the board's bilinear sampling, plus the patch's edge softness?
 *  Never blocks anything. Resolves to true / false (a hidden layer, or no other shown layer: false). */
export async function patchLayerOverlaps(id, layerId) {
  const rec = find(id), g = patchGrid(rec), ls = patchLayers(rec);
  const me = ls.find((l) => l.id === layerId);
  const others = ls.filter((l) => l.id !== layerId && l.visible && l.raster);
  if (!g || !me || !me.visible || !me.raster || !others.length) return false;
  const datas = await Promise.all([me, ...others].map((l) => ensureRasterDecoded(l.raster)));
  const { cols, rows } = g, n = cols * rows;
  const hit = (l, d) => { const h = layerHeights(l, d); return (k) => h[k] !== 0 && Number.isFinite(h[k]); };
  const r = 1 + Math.ceil((rec.softness > 0 ? rec.softness : 0) * (rec.pxPerIn || HEIGHT_PX_PER_IN));
  // the others' painted pixels, grown by r (a separable box max: rows, then columns)
  const own = new Uint8Array(n);
  others.forEach((l, i) => { const on = hit(l, datas[i + 1]); for (let k = 0; k < n; k++) if (!own[k] && on(k)) own[k] = 1; });
  const grow = (src, len, count, at) => {
    const out = new Uint8Array(n);
    for (let a = 0; a < count; a++) {
      let run = 0;
      for (let b = -r; b < len + r; b++) {
        if (b + r < len && src[at(a, b + r)]) run++;
        if (b - r - 1 >= 0 && src[at(a, b - r - 1)]) run--;
        if (b >= 0 && b < len && run > 0) out[at(a, b)] = 1;
      }
    }
    return out;
  };
  const near = grow(grow(own, cols, rows, (a, b) => a * cols + b), rows, cols, (a, b) => b * cols + a);
  const mine = hit(me, datas[0]);
  for (let k = 0; k < n; k++) if (near[k] && mine(k)) return true;
  return false;
}
/** The layer the tools edit. */
export function selectPatchLayer(layerId) {
  dropHeightMove();
  const rec = activeHeightLayer();
  if (!rec || !patchLayers(rec).some((l) => l.id === layerId)) return false;
  if (_stroke) cancelStroke();
  _boxHidden = false; // the layer box shows on the picked layer (Select tool)
  _activeLayer.set(rec.id, layerId);
  syncHeightPanel();
  syncHeightOverlay();
  selectionChanged();
  return true;
}
/** One field of a layer of the active patch (`path`: a key or a key path, e.g. ['mapping', 'whiteIn']). `commit` false =
 *  a slider's drag tick (written and drawn; the step comes with its release). */
export function setPatchLayerField(layerId, path, value, { commit = true } = {}) {
  dropHeightMove();
  const rec = activeHeightLayer();
  if (!rec || !patchLayers(rec).some((l) => l.id === layerId)) return false;
  const p = Array.isArray(path) ? path : [path];
  updateRecord(rec.id, (r) => withLayer(r, layerId, (l) => withPath(l, p, p[0] === 'visible' ? !!value : value)));
  if (commit) commitStep(`layer-${p.join('.')}`);
  syncHeightPanel();
  syncHeightOverlay();
  return true;
}

/** One control's value: a brush setting (UI state), or the ACTIVE patch's field (`commit` false: a slider's drag tick --
 *  written and drawn, the step comes with its release). `id`: patch `id`'s field instead of the active one's (the layer
 *  stack writes a card's Thicken side when it crosses the line -- the same write as the patch's own Thicken choice). */
export function setHeightField(controlId, value, { commit = true, id = null } = {}) {
  const c = allControls().find((x) => x.id === controlId);
  if (!c) return false;
  let v = value;
  if (c.kind === 'slider') { v = parseFloat(value); if (!Number.isFinite(v)) return false; }
  if (c.kind === 'choice') v = c.options.find(([k]) => String(k) === String(value))?.[0];
  if (c.kind === 'check') v = !!value;
  if (c.kind === 'curve') {
    const ok = Array.isArray(value) && value.length >= 2 && value.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    v = ok ? value.map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0]) : undefined;
  }
  if (v === undefined) return false;
  if (c.target === 'brush') { _brush = { ..._brush, ...(c.alsoSet ? c.alsoSet(_brush[c.path[0]], v, _brush) : null), [c.path[0]]: v }; syncTipGroup(); syncGreyPalette(); drawCursor(); syncHeightBar(); return true; }
  if (_tools[c.target]) { // a tool's UI state
    const st = _tools[c.target];
    _tools[c.target] = withPath({ ...st, ...(c.alsoSet ? c.alsoSet(getPath(st, c.path), v, st) : null) }, c.path, v);
    syncHeightOverlay();
    syncHeightBar();
    syncToolIcons();
    return true;
  }
  const rec = id != null ? find(id) : activeHeightLayer();
  if (!rec) return false;
  if (id != null && c.target !== 'patch') return false; // only a patch's own field is written by id
  dropHeightMove(); // a patch / layer field is another action
  if (c.target === 'layer') { const l = layerOf(rec); return !!l && setPatchLayerField(l.id, c.path, v, { commit }); }
  if (c.target === 'greyMap') { // slice 5: the patch's grey Range (never a pixel)
    updateRecord(rec.id, (r) => ({ ...r, [c.field]: v }));
    if (commit) commitStep(c.id);
    syncHeightPanel();
    syncHeightOverlay();
    return true;
  }
  if (c.write) { // a derived control (the seat rows): the fields it returns, one step
    const f = c.write(rec, v);
    if (!f) return false;
    updateRecord(rec.id, (r) => ({ ...r, ...f }));
    if (commit) commitStep(c.id);
    syncHeightPanel();
    syncHeightOverlay();
    return true;
  }
  if (c.path[0] === 'sizeIn' && !rec.sizeIn) updateRecord(rec.id, (r) => ({ ...r, sizeIn: placed(r).sizeIn }));
  updateRecord(rec.id, (r) => withPath(r, c.path, v));
  if (commit) commitStep(c.id);
  syncHeightOverlay();
  return true;
}
export const heightBrush = () => ({ ..._brush });
/** The last build against the stock (core/stock.js, set by rebuild.js): the ONE place it shows, one line -- the whole board
 *  (its warning in stlStockMessage's wording, else the room left: deepest above the floor / highest under the top), then the
 *  ACTIVE patch's own warning when it leaves the stock. A warning colour when either does. Detection only. */
/** The stock line's texts, from the ONE report: { text } (the panel's line), { short } (the options bar's: '↓0.06 in floor ·
 *  ↑0.12 in top', a warning mark first and the patch's own mark after when either leaves the stock) and { warn }. */
export function heightStockLines() {
  const rep = getHeightStockReport();
  const rec = activeHeightLayer();
  const board = rep && rep.board;
  const patchWarn = rep && rec && rep.patches ? stockMessage(rep.patches[rec.id], 'This patch') : '';
  const boardWarn = stockMessage(board, 'The board');
  const text = [boardWarn || stockRoomMessage(board), patchWarn].filter(Boolean).join('. ').replace('.. ', '. ');
  const short = text ? [`${boardWarn ? '⚠ ' : ''}${stockRoomShort(board)}`, patchWarn ? '⚠ patch' : ''].filter(Boolean).join(' · ') : '';
  return { text, short, warn: !!(boardWarn || patchWarn) };
}
function syncCarveRange() {
  const box = byId('heightCarveRange');
  if (box) {
    const { text, warn } = heightStockLines();
    box.hidden = !text;
    box.textContent = text;
    box.classList.toggle('stl-error', warn);
  }
  syncHeightBar();
}
/** The tip extras follow the tip at once (a setting written without a full panel sync): the 'tip' group's declared showWhen. */
function syncTipGroup() {
  const tipBox = byId('heightGroup_tip'), g = HEIGHT_TOOL_GROUPS.find((x) => x.id === 'tip');
  if (tipBox && g) tipBox.hidden = !g.showWhen(panelCtx());
}

// ── the canvas overlay (the shared editor canvas) ───────────────────────────────────────────────────────────────────
const NS = 'http://www.w3.org/2000/svg';
let _g = null;
const _images = new Map(); // raster h -> data URL (LRU 16)
const _live = { id: null, canvas: null, frame: 0 };
const svgEl = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
};
function canvas2d(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  let ctx = null;
  try { ctx = c.getContext && c.getContext('2d'); } catch (_) { ctx = null; }
  return ctx && typeof ctx.createImageData === 'function' ? { c, ctx } : null;
}
/** The shaded picture of `data` (a patch's heights) as a data URL, or null where there is no 2D canvas. */
function pictureOf(rec, data, reuse = null) {
  const { cols, rows } = patchGrid(rec);
  const size = placed(rec).sizeIn;
  const { w, h } = shadeSize(cols, rows, HEIGHT_VIEW.maxImagePx);
  const cv = reuse && reuse.c.width === w && reuse.c.height === h ? reuse : canvas2d(w, h);
  if (!cv) return null;
  const img = cv.ctx.createImageData(w, h);
  // slice 5: the View's look (HEIGHT_LOOKS); 'grey' reads the patch's grey mapping
  shadeRaster(data, cols, rows, w, h, cols / size.w, rows / size.h, img.data, undefined, undefined, undefined, undefined, { look: _tools.view.look, mapping: greyMapOf(rec) });
  cv.ctx.putImageData(img, 0, 0);
  return { url: cv.c.toDataURL('image/png'), cv };
}
/** True while the greyscale view shows the ACTIVE layer of each patch (View: Greyscale, Show: This layer). */
const viewsLayer = () => _tools.view.look === 'grey' && _tools.view.show !== 'all';
/** A layer's stored heights (an image layer's through its live mapping), or undefined while it decodes. */
function storedLayerHeights(layer) { const d = layer && layer.raster ? decodedRaster(layer.raster) : undefined; return d && layerHeights(layer, d); }
function stillImageOf(rec) {
  const layer = viewsLayer() ? layerOf(rec) : null;
  const ck = layer ? (layer.raster && `layer:${layer.raster.h}:${layer.kind === 'image' ? JSON.stringify(layer.mapping) : ''}`) : compositeKey(rec); // a slice-1 patch: its raster's h, as before
  // the picture also depends on the View's look (+ the grey mapping when greyscale)
  const h = ck && (_tools.view.look === 'lit' ? ck : `${ck}|${_tools.view.look}|${JSON.stringify(greyMapOf(rec))}`);
  if (!h) return null;
  if (_images.has(h)) { const u = _images.get(h); _images.delete(h); _images.set(h, u); return u; }
  const d = layer ? storedLayerHeights(layer) : patchComposite(rec);
  if (!d) { (layer ? ensureRasterDecoded(layer.raster) : ensurePatchDecoded(rec)).then(() => syncHeightOverlay(), () => {}); return null; }
  const p = pictureOf(rec, d);
  if (!p) return null;
  _images.set(h, p.url);
  while (_images.size > 16) _images.delete(_images.keys().next().value);
  return p.url;
}
/** The composite of `rec` with the working layer's heights in place of its stored ones (what a stroke shows now). A
 *  slice-1 patch: the working heights themselves. Falls back to the working heights while another layer is decoding. */
function liveComposite(rec) {
  if (!_work || _work.id !== rec.id) return patchComposite(rec) || null;
  // an image layer's working values are greys: patchComposite's override maps them (layerHeights) -- the Select move's live view
  const wl = patchLayers(rec).find((l) => l.id === _work.layerId);
  const stored = !_stroke && !_grad && !_float && !_xf && _pending === 0 && wl && wl.raster && wl.raster.h === _work.h;
  if (stored) { const c = patchComposite(rec); if (c) return c; } // nothing in flight: the cached composite
  return patchComposite(rec, { layerId: _work.layerId, data: _work.data }) || _work.data;
}
/** During a stroke: the active patch's picture from the working heights, once per animation frame. */
function liveRedraw() {
  if (_live.frame) return;
  const run = () => {
    _live.frame = 0;
    const rec = _work && find(_work.id);
    if (!rec || !_g) return;
    // the greyscale view of the active layer: the working heights themselves (an image layer's through its mapping)
    const data = viewsLayer() ? (_work.kind === 'image' ? layerHeights(layerOf(rec), _work.data) : _work.data) : liveComposite(rec);
    const p = pictureOf(rec, data, _live.id === rec.id ? _live.canvas : null);
    _live.id = rec.id;
    _live.canvas = p ? p.cv : null;
    const img = _g.querySelector(`[data-height-patch="${rec.id}"] image`);
    if (p && img) img.setAttribute('href', p.url);
    drawCursor();
  };
  if (typeof requestAnimationFrame === 'function') _live.frame = requestAnimationFrame(run); else run();
}
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
/** One CSS pixel in editor inches (the stroke widths), from the canvas's own transform. */
function cssPx() {
  const ctm = _g && _g.getScreenCTM && _g.getScreenCTM();
  return ctm && ctm.a ? 1 / Math.abs(ctm.a) : 0.01;
}

/** Draw every patch on the shared editor canvas, in the editor's coordinates (inches, y down), for the current tab: on top
 *  of the drawing and in full in the Height tab (with the active patch's outline), under it and faded elsewhere. */
/** The Pixel eye (owner 2026-12-23, the editor tree's Pixel row: "an eye like the other rows"): the patch hidden -- off the
 *  canvas and (owner 2026-12-24, "Hidden layers shouldn't be carved") out of the heights, as a hidden paint layer is. Stored
 *  on the record (`visible: false`; shown = no key, as every board saved before), one undo step, the 3D rebuilt. */
export const isPatchShown = (id) => ((find(id) || {}).visible !== false);
export function setPatchShown(id, on) {
  if (!find(id) || isPatchShown(id) === !!on) return;
  setHeightStampField(id, 'visible', on ? undefined : false);
  syncHeightOverlay();
}
// The Pixel tab picks the canvas side (editor/back-view.js): its active patch's -- a patch carved in the back shows the back canvas.
setCanvasSideSource('pixel', () => (getEditorTab() === 'height' ? recordSide(activeHeightLayer()) : null));
/** The canvas follows the side its selection asks for; a change re-reads every layer's side classes (applyLayerState). */
function followCanvasSide(ed) {
  if (!ed || !ed._sketchLayer) return;
  const before = canvasSide(ed);
  syncCanvasSide(ed);
  if (canvasSide(ed) !== before) applyLayerState(ed);
}
export function syncHeightOverlay() {
  ensureTool();
  const ed = editor();
  followCanvasSide(ed);
  const side = canvasSide(ed); // a patch shows on its own side's canvas only (the back's are drawn as the back is seen)
  const sketch = ed && ed._sketchLayer && ed._sketchLayer.node;
  const host = sketch && sketch.parentNode;
  if (!host) return;
  if (!_g) {
    _g = svgEl('g', { id: 'heightPatches', 'pointer-events': 'none' });
  }
  const inTab = getEditorTab() === 'height';
  const anchor = inTab ? sketch.nextSibling : sketch;
  if (_g.parentNode !== host || (inTab ? _g.previousSibling !== sketch : _g.nextSibling !== sketch)) host.insertBefore(_g, anchor);
  // the fade is the focus table's (editor/editor-frame-profile.js EDITOR_TAB_FOCUS heightPatches), never a rule of its own
  const fade = (EDITOR_TAB_FOCUS[getEditorTab()] || EDITOR_TAB_FOCUS.artwork).heightPatches;
  if (fade >= 1) _g.removeAttribute('opacity'); else _g.setAttribute('opacity', String(fade));
  const recs = list().filter((r) => r && r.enabled !== false && patchGrid(r));
  const keep = new Set(recs.map((r) => String(r.id)));
  for (const n of [..._g.querySelectorAll('[data-height-patch]')]) if (!keep.has(n.getAttribute('data-height-patch'))) n.remove();
  const px = cssPx();
  const active = activeHeightLayer();
  for (const rec of recs) {
    const p = placed(rec);
    let node = _g.querySelector(`[data-height-patch="${rec.id}"]`);
    if (!node) {
      node = svgEl('g', { 'data-height-patch': rec.id }, _g);
      svgEl('image', { preserveAspectRatio: 'none' }, node);
      svgEl('rect', { fill: 'none', class: 'height-patch-outline' }, node);
    }
    const [ox, oy] = patchDragOffset(rec.id);
    node.setAttribute('transform', `translate(${fmt(P.widthIn / 2 + p.position.x + ox)} ${fmt(P.heightIn / 2 - p.position.y - oy)}) rotate(${fmt(-p.rotation)})`);
    if (isPatchShown(rec.id) && recordSide(rec) === side) node.removeAttribute('display'); else node.setAttribute('display', 'none'); // the Pixel eye, its side
    const img = node.querySelector('image');
    for (const [k, v] of [['x', -p.sizeIn.w / 2], ['y', -p.sizeIn.h / 2], ['width', p.sizeIn.w], ['height', p.sizeIn.h]]) img.setAttribute(k, fmt(v));
    const wl = _work && _work.id === rec.id ? patchLayers(rec).find((l) => l.id === _work.layerId) : null;
    const live = !!wl && (_stroke || _grad || _float || _xf || _pending > 0 || _work.h !== (wl.raster && wl.raster.h));
    const url = live ? null : stillImageOf(rec);
    if (url) img.setAttribute('href', url);
    else if (live) liveRedraw();
    const box = node.querySelector('rect');
    for (const [k, v] of [['x', -p.sizeIn.w / 2], ['y', -p.sizeIn.h / 2], ['width', p.sizeIn.w], ['height', p.sizeIn.h]]) box.setAttribute(k, fmt(v));
    box.setAttribute('stroke', HEIGHT_VIEW.outline);
    box.setAttribute('stroke-width', fmt(1.5 * px));
    box.setAttribute('stroke-dasharray', `${fmt(4 * px)} ${fmt(3 * px)}`);
    box.style.display = inTab && active && rec.id === active.id ? '' : 'none';
    drawSelection(node, rec, p, inTab && active && rec.id === active.id);
    drawGradientLine(node, rec, p);
  }
  drawLayerBox();
  drawCursor();
}

/** The brush ring under the pointer and the height readout, in the Height tab only. */
function drawCursor() {
  if (!_g) return;
  let ring = _g.querySelector('#heightBrushRing');
  const inTab = getEditorTab() === 'height';
  const readout = byId('heightReadout');
  if (!inTab || !_hover) {
    if (ring) ring.style.display = 'none';
    if (readout) readout.hidden = true;
    return;
  }
  if (!ring) ring = svgEl('path', { id: 'heightBrushRing', fill: 'none' }, _g);
  if (ring !== _g.lastChild) _g.appendChild(ring);
  const px = cssPx();
  // the TIP's real footprint (slice 3, BRUSH_TIPS box): R along the tip, roundness x R across, turned by its board angle
  // (+ the travel direction with followStroke); editor y is down, so a counter-clockwise angle is a negative SVG rotate
  const tip = BRUSH_TIPS[_brush.tip] || BRUSH_TIPS.round;
  const R = _brush.sizeIn / 2, k = Number.isFinite(_brush.roundness) ? _brush.roundness : 1, ry = R * Math.abs(k);
  const deg = (Number.isFinite(_brush.angle) ? _brush.angle : 0) + (_brush.followStroke ? _cursorDir : 0);
  ring.setAttribute('d', tip.box === 'rect'
    ? `M${fmt(-R)} ${fmt(-ry)}H${fmt(R)}V${fmt(ry)}H${fmt(-R)}Z`
    : `M${fmt(-R)} 0A${fmt(R)} ${fmt(ry)} 0 1 0 ${fmt(R)} 0A${fmt(R)} ${fmt(ry)} 0 1 0 ${fmt(-R)} 0Z`);
  ring.setAttribute('transform', `translate(${fmt(_hover.x)} ${fmt(_hover.y)}) rotate(${fmt(-deg)})`);
  // the Stamp (Fred 2026-11-30): the SHAPE's own outline at its Size and Rotation (the stamp's tip, BRUSH_TIPS `rings`)
  if (isStampTool(_tool)) {
    const st = _tools.shapeStamp, sb = stampBrush(_brush, st);
    ring.setAttribute('d', stampPath(sb.tip, sb.sizeIn / 2, 0, 0, sb.angle));
    ring.setAttribute('transform', `translate(${fmt(_hover.x)} ${fmt(_hover.y)})`);
    ring.setAttribute('fill-rule', 'evenodd');
  }
  ring.setAttribute('stroke', HEIGHT_VIEW.ring);
  ring.setAttribute('stroke-width', fmt(1.5 * px));
  ring.style.display = _tool === 'move' || _tool === 'text' || (SELECT_TOOLS.includes(_tool) && insideSelection(_hover, null)) ? 'none' : ''; // inside a selection the pointer moves it: a move cursor, no ring
  if (readout) {
    const rec = activeHeightLayer();
    const work = rec ? workingCopy(rec) : null;
    const comp = rec && work ? liveComposite(rec) : null; // the patch's height there (all its layers)
    let text = '';
    if (rec && comp) {
      const q = pixelOf(rec, _hover);
      if (q.inside) text = `height ${sampleRaster(comp, work.cols, work.rows, q.c, q.r).toFixed(3)} in`;
    }
    readout.textContent = text;
    readout.hidden = !text;
  }
}

// ── the panel ───────────────────────────────────────────────────────────────────────────────────────────────────────
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'style') e.style.cssText = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};
const cad = (text) => el('label', { class: 'cad-label', text });

// ── the 'curve' control: the custom falloff widget (an inline SVG, Pointer Events) ─────────────────────────────────────
// viewBox 160 x 100 (scales uniformly to the panel width). t 0..1 maps to x CURVE_BOX.x0..x1; values 0..CURVE_BOX.vMax = 0..1.
// Fred 2026-11-22 (asked, "Stop at the box (0 to 1)"): a drag or a tap stops at the box's top and bottom, like a slider at
// its ends, so a falloff never passes full strength (opacity stays the most one stroke can do). A stored curve is never
// rewritten on load.
const CURVE_BOX = Object.freeze({ w: 160, h: 100, x0: 14, x1: 150, yZero: 84, yTop: 8, vMax: 1, hitR: 14, dotR: 5, tGap: 0.005, minGap: 0.01, longPressMs: 600, moveSlop: 4 });
const curveX = (t) => CURVE_BOX.x0 + t * (CURVE_BOX.x1 - CURVE_BOX.x0);
// slice 5 (Fred 2026-11-23): a control's valueRange [lo, hi] (the brush's custom curve: -1..1, a zero line through the middle);
// none = 0..1 as before. The box's bottom (yZero) is lo, its top (yTop) hi; a drag or a tap stops there.
const rangeOf = (c) => (c && Array.isArray(c.valueRange) ? c.valueRange : [0, CURVE_BOX.vMax]);
const curveY = (v, [lo, hi] = [0, CURVE_BOX.vMax]) => CURVE_BOX.yZero - ((v - lo) / (hi - lo)) * (CURVE_BOX.yZero - CURVE_BOX.yTop);
const curveT = (x) => (x - CURVE_BOX.x0) / (CURVE_BOX.x1 - CURVE_BOX.x0);
const curveV = (y, [lo, hi] = [0, CURVE_BOX.vMax]) => Math.min(hi, Math.max(lo, lo + ((CURVE_BOX.yZero - y) / (CURVE_BOX.yZero - CURVE_BOX.yTop)) * (hi - lo))); // Fred: the box's range
let _curveLive = null; // { id, pts }: the points of curve control `id` being dragged (drawn live; written once on release)

function paintCurve(svg, pts, rg = [0, CURVE_BOX.vMax]) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const B = CURVE_BOX, ink = HEIGHT_VIEW.outline;
  const Y = (v) => curveY(v, rg);
  const line = (x1, y1, x2, y2, extra = {}) => svgEl('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-opacity': 0.25, 'stroke-width': 1, ...extra }, svg);
  line(B.x0, B.yTop, B.x0, B.yZero); line(B.x1, B.yTop, B.x1, B.yZero);
  line(B.x0, B.yZero, B.x1, B.yZero); line(B.x0, Y(1), B.x1, Y(1), { 'stroke-dasharray': '3 3' });
  if (rg[0] < 0) line(B.x0, Y(0), B.x1, Y(0), { 'stroke-opacity': 0.6 }); // the zero line: below it the brush paints the opposite
  for (const [x, anchor, text] of [[B.x0, 'start', 'hard core'], [B.x1, 'end', 'rim']]) {
    const t = svgEl('text', { x, y: B.h - 3, 'text-anchor': anchor, 'font-size': 8, fill: 'currentColor', 'fill-opacity': 0.6 }, svg);
    t.textContent = text;
  }
  const f = curveFromPoints(pts), N = 48, d = [];
  for (let i = 0; i <= N; i++) { const t = i / N; d.push(`${i ? 'L' : 'M'}${curveX(t).toFixed(2)} ${Y(f(t)).toFixed(2)}`); }
  svgEl('path', { d: d.join(' '), fill: 'none', stroke: ink, 'stroke-width': 2 }, svg);
  pts.forEach(([t, v], i) => {
    const g = svgEl('g', { 'data-curve-handle': i, style: 'cursor:grab' }, svg);
    svgEl('circle', { 'data-curve-hit': '', cx: curveX(t), cy: Y(v), r: B.hitR, fill: 'transparent' }, g); // the touch target: 28 px across
    svgEl('circle', { cx: curveX(t), cy: Y(v), r: B.dotR, fill: '#fff', stroke: ink, 'stroke-width': 2 }, g);
  });
}

/** A 'curve' control's points now: the ones being dragged, else its target's stored ones (the default line when none). */
const curvePointsNow = (c) => {
  if (_curveLive && _curveLive.id === c.id) return _curveLive.pts;
  const v = getPath(controlSource(c, activeHeightLayer()) || {}, c.path);
  return Array.isArray(v) ? v : BRUSH_DEFAULTS.customCurve;
};
function drawCurveControl(c) { const s = byId(`height_${c.id}`)?.querySelector('svg'); if (s) paintCurve(s, curvePointsNow(c), rangeOf(c)); }

function wireCurve(c) {
  const box = byId(`height_${c.id}`), svg = box && box.querySelector('svg');
  if (!svg) return;
  const B = CURVE_BOX;
  const vb = (e) => { const r = svg.getBoundingClientRect(); const k = B.w / (r.width || B.w); return [(e.clientX - r.left) * k, (e.clientY - r.top) * (B.h / (r.height || B.h))]; };
  const write = (pts) => { _curveLive = null; setHeightField(c.id, pts); syncHeightPanel(); };
  let drag = null;
  const clearTimer = () => { if (drag && drag.timer) { clearTimeout(drag.timer); drag.timer = null; } };
  const idxOf = (e) => { const h = e.target.closest && e.target.closest('[data-curve-handle]'); return h ? Number(h.getAttribute('data-curve-handle')) : -1; };
  const removeAt = (i) => { const pts = curvePointsNow(c); if (i > 0 && i < pts.length - 1) write(pts.filter((_, k) => k !== i)); };
  svg.addEventListener('pointerdown', (e) => {
    const [x, y] = vb(e), i = idxOf(e), pts = curvePointsNow(c).map((p) => [p[0], p[1]]);
    if (typeof svg.setPointerCapture === 'function' && e.pointerId != null) { try { svg.setPointerCapture(e.pointerId); } catch (_) { /* not capturable */ } }
    drag = { i, x, y, pts, moved: false, timer: null };
    if (i > 0 && i < pts.length - 1 && e.pointerType === 'touch') {
      drag.timer = setTimeout(() => { drag.timer = null; const k = drag.i; drag = null; _curveLive = null; removeAt(k); }, B.longPressMs); // long-press = remove
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = vb(e);
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < B.moveSlop) return;
    drag.moved = true; clearTimer();
    if (drag.i < 0) return;
    const i = drag.i, pts = drag.pts, last = pts.length - 1;
    let t = pts[i][0];
    if (i > 0 && i < last) t = Math.min(pts[i + 1][0] - B.tGap, Math.max(pts[i - 1][0] + B.tGap, curveT(x))); // keeps the curve a function
    pts[i] = [t, curveV(y, rangeOf(c))];
    _curveLive = { id: c.id, pts };
    paintCurve(svg, pts, rangeOf(c));
  });
  const end = (e, cancelled) => {
    if (!drag) return;
    clearTimer();
    const d = drag; drag = null;
    if (cancelled) { _curveLive = null; paintCurve(svg, curvePointsNow(c), rangeOf(c)); return; }
    if (d.i >= 0) { if (d.moved && _curveLive) write(_curveLive.pts); else _curveLive = null; return; }
    if (d.moved) return; // a swipe over the empty area is not a tap
    const t = curveT(d.x), pts = curvePointsNow(c);
    if (!(t > 0 && t < 1) || pts.some((p) => Math.abs(p[0] - t) < B.minGap)) return;
    write([...pts, [t, curveV(d.y, rangeOf(c))]]);
  };
  svg.addEventListener('pointerup', (e) => end(e, false));
  svg.addEventListener('pointercancel', (e) => end(e, true));
  svg.addEventListener('dblclick', (e) => { const i = idxOf(e); if (i >= 0) removeAt(i); });
}

function renderControl(c) {
  if (c.kind === 'curve') {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${CURVE_BOX.w} ${CURVE_BOX.h}`);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Falloff curve: drag a point, tap to add one, double-click to remove one');
    svg.style.cssText = 'width:100%; height:auto; display:block; touch-action:none; user-select:none; margin-bottom:10px;';
    paintCurve(svg, curvePointsNow(c), rangeOf(c));
    const box = el('div', { id: `height_${c.id}` }, [cad(c.label)]);
    box.appendChild(svg);
    return box;
  }
  if (c.kind === 'choice') {
    const row = el('div', { class: 'relief-toggle', id: `height_${c.id}`, style: 'margin-bottom:10px; flex-wrap:wrap;' },
      c.options.map(([key, text, title, icon]) => {
        const b = el('button', { type: 'button', class: 'relief-toggle-btn', 'data-height-choice': `${c.id}:${key}`, title, text, 'aria-label': String(text) });
        // an option's optional 4th entry: its drawn icon (svg markup made by this module), shown before its name
        // the icon over the name, three to a line (the STL crop falloff row's precedent, layout-app.css #stl_cropFalloffProfile):
        // measured at 390 px, seven icon + name buttons on one line overlapped their names
        if (icon) { b.insertAdjacentHTML('afterbegin', icon); Object.assign(b.style, { flex: '1 0 30%', flexDirection: 'column', gap: '2px', padding: '4px 2px', fontSize: '11px' }); }
        return b;
      }));
    const box = el('div', {}, [cad(c.label), row]);
    // `picker` (owner 2026-11-27, the Brick tab's pattern picker: "this picker is amazing, reuse it"): a VISUAL choice shows as
    // the app's ONE picker -- a chip with the active option's icon + name, tapped open to a grid of icon tiles (main/icon-select.js
    // mountIconGrid over these same buttons: their data-height-choice wiring, active state and ids are unchanged)
    if (c.picker) mountIconGrid(row, { label: c.label, ids: { wrap: `height_${c.id}Picker`, chip: `height_${c.id}Chip` } });
    return box;
  }
  if (c.kind === 'check') {
    // the box itself reaches the touch floor on a coarse pointer (--touch-target-min is declared only there, styles/editor.css;
    // a mouse keeps the platform box)
    return el('label', { class: 'cad-label photo-layer-check' }, [el('input', { type: 'checkbox', id: `height_${c.id}`, style: 'min-width:var(--touch-target-min, 0px); min-height:var(--touch-target-min, 0px);' }), el('span', { text: c.label })]);
  }
  const [min, max] = c.range(P);
  const s = el('input', { type: 'range', id: `height_${c.id}Slider`, class: 'cad-slider', min: String(min), max: String(max), step: String(c.step) });
  const n = el('input', { type: 'number', id: `height_${c.id}`, min: String(min), max: String(max), step: String(c.step) });
  const lab = cad(c.label);
  if (c.help) attachControlHelp(lab, [s, n], c.help, `height:${c.id}`); // what it is measured from (main/control-help.js)
  return el('div', {}, [lab, el('div', { class: 'cad-slider-row', style: 'margin-bottom:10px;' }, [s, el('div', { class: 'cad-stepper', style: 'width:66px;' }, [n])]),
    c.note ? el('div', { class: 'photo-layer-note', text: c.note }) : null]);
}

// ── the options bar (HEIGHT_OPTIONS_BAR): each control rendered compact, bound to the SAME setting as the panel's ──────────
const BAR_LABEL_STYLE = 'color:#666; text-transform:uppercase; font-weight:700; font-size:11px; letter-spacing:0.08em;';
const BAR_TOUCH = 'min-height:var(--touch-target-min, 24px);';
/** One bar control: a stepper (number) for a slider, the segmented buttons for a choice (the panel's own data-height-choice
 *  buttons: one wiring and one active-state sync serve both), a check. `data-height-bar` names its control. */
/** The bar's pictograms for a compact choice declared `picto: true` (main/editor-tool-bar.js pictoButton): option key -> icon.
 *  The brush modes wear their own glyphs (MODE_LABELS), the selection's ones the bar's drawn icons (TOOL_BAR_ICONS). */
const BAR_PICTOS = Object.freeze({
  mode: (k) => (MODE_LABELS[k] ? `<span aria-hidden="true" style="font-size:15px; line-height:1;">${MODE_LABELS[k][0]}</span>` : null),
  selCombine: (k) => ({ replace: TOOL_BAR_ICONS.selReplace, add: TOOL_BAR_ICONS.selAdd, subtract: TOOL_BAR_ICONS.selSubtract })[k] || null,
  selShape: (k) => ({ rect: TOOL_BAR_ICONS.shapeRect, ellipse: TOOL_BAR_ICONS.shapeEllipse })[k] || null,
});
function renderBarControl(c, item, tool) {
  const label = item.label || c.short || c.label; // a control's `short`: its name on the context bar (declared once, on the control)
  // `tool-bar-label`: a phone hides it (styles/editor.css), the control's title / aria-label carry the word
  const wrap = el('div', { class: 'height-bar-item', 'data-height-control-bar': c.id, title: label, style: 'display:flex; align-items:center; gap:5px;' }, [el('span', { class: 'tool-bar-label', text: label, style: BAR_LABEL_STYLE })]);
  if (c.kind === 'slider') {
    const [min, max] = c.range(P), step = item.step || c.step;
    // the app's own number stepper (main/ui-bindings.js attachNumberSteppers adds its - / + around a bare number input; its
    // step is the input's step: the table's `step` for a bar field)
    const n = el('input', { type: 'number', 'data-height-bar': c.id, id: `heightBar_${tool}_${c.id}`, min: String(min), max: String(max), step: String(step), 'aria-label': label });
    wrap.appendChild(el('div', { class: 'cad-stepper', style: 'width:96px;' }, [n]));
  } else if (c.kind === 'check') {
    wrap.appendChild(el('input', { type: 'checkbox', 'data-height-bar': c.id, id: `heightBar_${tool}_${c.id}`, 'aria-label': label, style: 'min-width:var(--touch-target-min, 0px); min-height:var(--touch-target-min, 0px);' }));
  } else if (c.kind === 'choice') {
    const pic = item.picto && BAR_PICTOS[c.id];
    wrap.appendChild(el('div', { class: 'relief-toggle', style: 'flex-wrap:nowrap;' }, c.options.map(([key, text, title]) => {
      const b = el('button', { type: 'button', class: 'relief-toggle-btn', 'data-height-choice': `${c.id}:${key}`, title: `${text}: ${title}`, 'aria-label': String(text), text: String(text), style: `${BAR_TOUCH} padding:0 8px;` });
      if (pic) pictoButton(b, pic(key));
      return b;
    })));
  }
  // what the value is measured from (main/control-help.js): the item's title, and its '?' after the name
  if (c.help) attachControlHelp(wrap, [wrap.querySelector('[data-height-bar]')], c.help, `height:${c.id}`);
  return wrap;
}
/** The bar's non-setting items, by widget id: build(item) makes the node, sync(node) refreshes it (syncHeightBar). */
const HEIGHT_BAR_WIDGETS = Object.freeze({
  // the Set target as its grey and its height ('60% · +0.05 in'); a tap goes to the grey palette
  greyChip: {
    build: (item) => el('div', { class: 'height-bar-item', style: 'display:flex; align-items:center; gap:5px;' }, [
      el('span', { class: 'tool-bar-label', text: item.label, style: BAR_LABEL_STYLE }),
      el('button', { type: 'button', class: 'cad-btn cad-btn-secondary height-bar-chip', 'data-height-bar-action': 'greyChip', title: 'The Set height as a grey: tap for the grey palette', style: `display:inline-flex; align-items:center; gap:6px; padding:0 8px; ${BAR_TOUCH}` }, [
        el('span', { class: 'height-bar-chip-dot', style: 'width:14px; height:14px; border:1px solid #888; border-radius:3px; flex:none;' }), el('span', { class: 'height-bar-chip-text' })]),
    ]),
    sync: (node) => {
      const m = greyMapOf(activeHeightLayer()), t = _brush.invert ? -_brush.targetIn : _brush.targetIn, g = heightToGrey(t, m);
      const dot = node.querySelector('.height-bar-chip-dot'), text = node.querySelector('.height-bar-chip-text');
      const k = Math.round(255 * Math.min(1, Math.max(0, g)));
      if (dot) dot.style.background = `rgb(${k}, ${k}, ${k})`;
      if (text) text.textContent = `${Math.round(100 * g)}% · ${t >= 0 ? '+' : ''}${t.toFixed(2)} in`;
    },
  },
  // the selection tools' move: Drop / Cancel while a piece floats (the canvas bar's own functions), else a one-line hint
  moveActions: {
    build: (item) => el('div', { class: 'height-bar-item', style: 'display:flex; align-items:center; gap:8px;' }, [
      el('span', { class: 'height-bar-move-hint', text: item.hint || 'Drag inside the selection to move its pixels', style: 'font-size:11px; color:#555;' }),
      el('button', { type: 'button', class: 'cad-btn cad-btn-secondary', 'data-height-bar-action': 'moveDrop', text: '✓ Drop', style: `${BAR_TOUCH} display:none;` }),
      el('button', { type: 'button', class: 'cad-btn cad-btn-secondary', 'data-height-bar-action': 'moveCancel', text: '✕ Cancel', style: `${BAR_TOUCH} display:none;` }),
    ]),
    sync: (node) => {
      node.querySelector('.height-bar-move-hint').style.display = _float ? 'none' : '';
      for (const b of node.querySelectorAll('[data-height-bar-action]')) b.style.display = _float ? '' : 'none';
    },
  },
  // the Stamp's '⋯' (Fred 2026-11-30): the edge (Hardness, the Falloff picker) and the Amount / Set height are the brush's
  // panel controls (its Brush section, shown while the Stamp is armed) -- this button takes you there
  falloffLink: {
    build: () => el('div', { class: 'height-bar-item', style: 'display:flex; align-items:center; gap:5px;' }, [
      el('button', { type: 'button', class: 'cad-btn cad-btn-secondary', 'data-height-bar-action': 'falloffLink', text: 'Edge, falloff, amount ▸', title: 'The edge (Hardness, Falloff) and the Amount / Set height: the side panel\'s Brush section', style: `${BAR_TOUCH} padding:0 8px;` })]),
    sync: () => {},
  },
  // the stock range, short, from heightStockLines (the panel's own function)
  stock: {
    build: () => el('div', { class: 'height-bar-item height-bar-stock', role: 'status', title: 'The board against the stock: the deepest point above the carve floor, the highest under the stock top', style: 'font-size:11px; margin-left:auto;' }),
    sync: (node) => { const { short, warn } = heightStockLines(); node.textContent = short; node.hidden = !short; node.style.color = warn ? '#c0392b' : '#555'; node.style.fontWeight = warn ? '700' : ''; node.classList.toggle('stl-error', warn); },
  },
});
/** The selection's buttons (the ids the panel's old Selection section had) and the Draw-tab shape source: built ONCE, in the
 *  context bar's parked home, and hosted by every selection tool's row (EDITOR_TOOL_BAR.height: one node per id). */
function ensureSelectionButtons() {
  if (typeof document === 'undefined' || byId('heightSelClear')) return;
  const home = toolBarParked();
  if (!home) return;
  const b = (id, text, title) => el('button', { type: 'button', id, class: 'cad-btn cad-btn-secondary', text, title, style: `${BAR_TOUCH} padding:0 8px;` });
  home.append(
    b('heightSelFeather', 'Feather', 'Soften the selection edge by the Feather amount'),
    b('heightSelAll', 'Select all', 'The whole layer: then drag inside it to move the layer'),
    b('heightSelInvert', 'Invert', 'Select what is not selected'),
    b('heightSelClear', 'Clear', 'No selection: the tools work everywhere'),
    el('div', { id: 'heightSelShapePick', class: 'height-bar-item', style: 'display:flex; align-items:center; gap:6px;' }, [
      // a plain select in the row (the app's .cad-select is an overlay for a .cad-select-wrap: it would cover the canvas)
      el('select', { id: 'heightSelSource', title: 'The Draw-tab layer whose shapes become the selection', style: `${BAR_TOUCH} min-width:0; max-width:120px; font-size:11px;` }),
      b('heightSelFromShape', 'Select shape', 'The shapes of the chosen Draw-tab layer become the selection'),
    ]));
}
/** This tab's pieces of the context bar (main/editor-tool-bar.js): its rows keyed by the armed HEIGHT_TOOLS id, each item
 *  built here (renderBarControl / HEIGHT_BAR_WIDGETS) and refreshed by syncBarItem. */
const HEIGHT_BAR_HOOKS = Object.freeze({
  tool: () => _tool,
  decorate: (row, tool) => { row.classList.add('height-bar-row'); row.setAttribute('data-height-bar-tool', tool); },
  build: (item, tool) => {
    if (item.widget) { const n = HEIGHT_BAR_WIDGETS[item.widget].build(item); n.setAttribute('data-height-bar-widget', item.widget); return n; }
    const c = allControls().find((x) => x.id === item.control);
    return c ? renderBarControl(c, item, tool) : null;
  },
  sync: (w) => syncBarItem(w),
});
/** One bar item from the SAME state the panel reads: a control's value and showWhen, the chip, the Move actions, the stock. */
function syncBarItem(w) {
  const id = w.getAttribute('data-height-control-bar'), widget = w.getAttribute('data-height-bar-widget');
  if (id) {
    const rec = activeHeightLayer(), n = rec ? placed(rec) : null, ctx = panelCtx();
    const c = allControls().find((x) => x.id === id), src = controlSource(c, rec), v = src ? valueOfControl(c, src) : undefined;
    const hide = !!c.showWhen && !c.showWhen(_brush, n, ctx);
    w.style.display = hide ? 'none' : 'flex';
    const x = w.querySelector('[data-height-bar]');
    if (x && c.kind === 'slider') { const [min, max] = c.range(P); x.min = String(min); x.max = String(max); if (v !== undefined && document.activeElement !== x) x.value = String(Math.round(v * 1e6) / 1e6); x.disabled = !src; }
    else if (x && c.kind === 'check') x.checked = !!v;
    else for (const b of w.querySelectorAll('[data-height-choice]')) b.classList.toggle('active', b.getAttribute('data-height-choice') === `${c.id}:${v}`);
  } else if (widget && HEIGHT_BAR_WIDGETS[widget]) HEIGHT_BAR_WIDGETS[widget].sync(w);
}
/** Refresh the bar (the context bar's one sync: the active tool's row and its items). Safe any time. */
export function syncHeightBar() { syncToolBar(); }
/** The bar's own events (one delegate): a number (typed, or by the app's stepper) or a check writes the setting (setHeightField); the chip goes to the palette; Drop / Cancel are the canvas bar's functions. */
function wireHeightBar(bar) {
  const write = (id, value) => { setHeightField(id, value); syncHeightPanel(); };
  bar.addEventListener('change', (e) => {
    const x = e.target.closest('[data-height-bar]');
    if (x) write(x.getAttribute('data-height-bar'), x.type === 'checkbox' ? x.checked : x.value);
  });
  bar.addEventListener('click', (e) => {
    const a = e.target.closest('[data-height-bar-action]');
    const kind = a && a.getAttribute('data-height-bar-action');
    if (kind === 'greyChip') { const g = byId('heightGroup_palette'); if (g && typeof g.scrollIntoView === 'function') g.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (kind === 'falloffLink') { const f = byId('heightGroup_brushShape'); if (f && typeof f.scrollIntoView === 'function') f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (kind === 'moveDrop') dropHeightMove();
    else if (kind === 'moveCancel') cancelHeightMove();
  });
}

/** The groups in panel order: the slice-2 tool groups first (the layers on top), the slice-1 groups, then the ones
 *  declared `after` (the file buttons). */
const panelGroups = () => {
  const out = [...HEIGHT_TOOL_GROUPS.filter((g) => !g.after && !g.follows), ...HEIGHT_GROUPS, ...HEIGHT_TOOL_GROUPS.filter((g) => g.after && !g.follows)];
  for (const g of HEIGHT_TOOL_GROUPS.filter((x) => x.follows)) { const i = out.findIndex((x) => x.id === g.follows); out.splice(i < 0 ? out.length : i + 1, 0, g); }
  return out;
};
/** What a showWhen reads. */
const panelCtx = () => { const rec = activeHeightLayer(); return { tool: _tool, brush: _brush, patch: rec ? placed(rec) : null, layer: rec ? layerOf(rec) : null, tools: _tools }; };
/** A control's source object (its target's state) for the active patch. */
/** A control's value from its source: its declared `read` (a derived value, the seat rows), else the field at its path. */
const valueOfControl = (c, src) => (c.read ? c.read(src) : getPath(src, c.path));
function controlSource(c, rec) {
  if (c.target === 'brush') return _brush;
  if (_tools[c.target]) return _tools[c.target];
  if (!rec) return null;
  if (c.target === 'greyMap') return { rangeIn: greyRangeOf(rec), zero: greyZeroOf(rec) };
  return c.target === 'layer' ? layerOf(rec) : placed(rec);
}
/** A group's own head (above its controls), by group id. */
const GROUP_HEADS = Object.freeze({
  // slice 5: the GREY PALETTE -- the swatches (their grey, their height through the mapping) and a ramp to tap anywhere
  palette: () => {
    const sw = el('div', { id: 'heightGreySwatches', style: 'display:flex; flex-wrap:wrap; gap:3px; margin-bottom:6px;' }, GREY_SWATCHES.map((pct) => {
      const g = Math.round(2.55 * pct);
      return el('button', { type: 'button', class: 'height-grey-swatch', 'data-height-grey': String(pct), title: `${pct} % grey`,
        style: `flex:1 0 15%; min-height:34px; padding:2px; border:1px solid #888; border-radius:3px; background:rgb(${g}, ${g}, ${g}); color:${pct >= 50 ? '#000' : '#fff'}; font-size:11px; line-height:1.15; cursor:pointer;` },
      [el('span', { text: `${pct} %`, style: 'display:block; font-weight:600;' }), el('span', { class: 'height-grey-in', style: 'display:block;' })]);
    }));
    const ramp = el('div', { id: 'heightGreyRamp', title: 'Tap anywhere: that grey', style: 'position:relative; height:30px; border:1px solid #888; border-radius:3px; background:linear-gradient(to right, #000, #fff); cursor:crosshair; touch-action:none; margin-bottom:4px;' },
      [el('div', { id: 'heightGreyMarker', style: 'position:absolute; top:-3px; bottom:-3px; width:3px; margin-left:-1.5px; background:#7a4fd6; box-shadow:0 0 0 1px #fff; pointer-events:none;' })]);
    return el('div', {}, [sw, ramp, el('div', { id: 'heightGreyReadout', class: 'photo-layer-note' })]);
  },
  file: () => el('div', { class: 'photo-layer-buttons' }, [
    el('input', { type: 'file', id: 'heightImportFile', accept: '.png,.jpg,.jpeg,.webp,.exr,image/png,image/jpeg,image/webp', hidden: '' }),
    el('button', { type: 'button', id: 'heightImportBtn', class: 'cad-btn cad-btn-secondary', text: 'Import heightmap…', title: 'A grey picture as an image layer (its grey values kept; the mapping stays live)' }),
    el('button', { type: 'button', id: 'heightExportBtn', class: 'cad-btn cad-btn-secondary', text: 'Export heightmap', title: 'The patch (all its layers) as a 16-bit grey PNG; its height range is in the file name' }),
  ]),
  fill: () => el('div', { class: 'photo-layer-buttons' }, [
    el('button', { type: 'button', id: 'heightFillApply', class: 'cad-btn cad-btn-secondary', text: '▣ Fill', title: 'The selection (or the whole layer) to the fill height' }),
  ]),
  layers: () => el('div', {}, [
    el('div', { class: 'photo-layer-buttons' }, [
      el('button', { type: 'button', id: 'heightLayerAdd', class: 'cad-btn cad-btn-secondary', text: '＋ Paint layer', title: 'An unpainted layer above the selected one' }),
    ]),
  ]),
});

/** The rail icon of tool `t`: a copy of its Draw button's icon (`iconShapes` = one per value of the Marquee's shape setting) --
 *  its svg, or (a button drawn through core/icons.js UI_ICONS, e.g. #toolErase) the same UI_ICONS icon at that button's size,
 *  painted here if the page has not painted the button's placeholder yet. */
function toolIconSvg(t) {
  const from = t.iconShapes ? t.iconShapes[_tools.select.shape] || t.iconFrom : t.iconFrom;
  const src = from ? byId(from) : null;
  const ui = src && src.querySelector('[data-ui-icon]');
  if (ui) {
    const span = ui.cloneNode(false);
    if (!paintUiIcon(span, ui.dataset.uiIcon)) return null;
    if (t.iconDashed) for (const n of span.querySelector('svg').children) n.setAttribute('stroke-dasharray', '3 2.5');
    return span;
  }
  const svg = src ? src.querySelector('svg')?.cloneNode(true) : null;
  if (svg && t.iconDashed) for (const n of svg.children) n.setAttribute('stroke-dasharray', '3 2.5');
  if (svg) svg.setAttribute('aria-hidden', 'true');
  return svg;
}
/** Re-draw the icons that follow a setting (the Marquee's shape). */
function syncToolIcons() {
  for (const t of HEIGHT_TOOLS.filter((x) => x.iconShapes)) {
    const b = document.querySelector(`[data-height-tool="${t.id}"]`);
    const svg = b && toolIconSvg(t);
    if (!svg) continue;
    const key = t.iconShapes[_tools.select.shape];
    if (b.getAttribute('data-icon-from') === key) continue;
    b.querySelector('svg')?.remove();
    b.appendChild(svg);
    b.setAttribute('data-icon-from', key);
  }
}

/** Build the panel from the declared tables into `body` (its groups in the collapse tree, HEIGHT_DRAWER_TREE), and the tools
 *  into `rail`: the tool row, in the editor's top bar's tools row (main/editor-tool-bar.js TOOL_BAR_TOOLS height). */
export function renderHeightPanel(body, rail = byId('editorToolbarHeight')) {
  ensureSelectionButtons();
  registerToolBarTab('height', HEIGHT_BAR_HOOKS); // the options bar: this tab's rows of the context bar (EDITOR_TOOL_BAR.height)
  if (rail) {
    rail.innerHTML = '';
    // a row's `key` = the editor's own single-key shortcut (editor-interaction.js clicks the modal's [data-key] button)
    for (const t of HEIGHT_TOOLS) {
      // `iconFrom`: a copy of that Draw button's own icon (dashed for a marquee); `iconGlyph`: the shared glyph
      // (editor/tool-icons.js); `uiIcon`: its UI_ICONS picture (the rail's 18 px); its glyph `icon` where none is there
      const svg = toolIconSvg(t);
      const glyph = !svg && t.iconGlyph ? toolGlyphSvg(t.iconGlyph) : null;
      const pic = !svg && !glyph && t.uiIcon && uiIconSvg(t.uiIcon) ? uiIconEl(t.uiIcon, { style: 'font-size:18px;' }) : null;
      const b = el('button', { type: 'button', class: 'tool-btn', 'data-height-tool': t.id, title: `${t.label}${t.key ? ` (${t.key.toUpperCase()})` : ''}: ${t.title}`, 'aria-label': t.label, text: svg || glyph || pic ? '' : t.icon, ...(t.key ? { 'data-key': t.key } : {}) });
      if (svg) b.appendChild(svg);
      if (glyph) b.insertAdjacentHTML('afterbegin', glyph);
      if (pic) b.appendChild(pic);
      rail.appendChild(b);
    }
    for (const c of HEIGHT_CONTROLS.filter((x) => x.rail)) {
      for (const [key, text, title] of c.options) {
        rail.appendChild(el('button', { type: 'button', class: 'tool-btn', 'data-height-choice': `${c.id}:${key}`, title: `${text}: ${title}`, 'aria-label': text, text: MODE_LABELS[key] ? MODE_LABELS[key][0] : text }));
      }
    }
  }
  if (!body) return;
  body.innerHTML = '';
  // the status and carve-range lines, then the collapse tree (HEIGHT_DRAWER_TREE): the groups built below move into it
  body.style.display = 'flex'; body.style.flexDirection = 'column';
  body.appendChild(el('div', { id: 'heightPatchActions', class: 'photo-layer-buttons' }, [
    el('button', { type: 'button', id: 'heightNew', class: 'cad-btn cad-btn-secondary', text: '＋ New Pixel', title: 'An unpainted patch over the whole board (100 pixels per inch)' }),
    el('button', { type: 'button', id: 'heightRemove', class: 'cad-btn cad-btn-secondary', text: '🗑 Delete' }),
  ]));
  body.appendChild(el('div', { id: 'heightStatus', class: 'photo-layer-note', role: 'status', hidden: '' }));
  // slice 5 (Fred 2026-11-23): the last build against the stock (core/stock.js) -- detection only
  body.appendChild(el('div', { id: 'heightCarveRange', class: 'photo-layer-note', role: 'status', hidden: '' }));
  const ctx = panelCtx();
  for (const g of panelGroups()) {
    // a context-bar group lives outside `body` (parked / in the bar): a re-render replaces the earlier one, never twins it
    if (g.inBar) { byId(`heightGroup_${g.id}`)?.remove(); for (const c of allControls().filter((x) => x.group === g.id)) byId(`heightCtl_${c.id}`)?.remove(); }
    const box = el('div', { id: `heightGroup_${g.id}` });
    box.appendChild(el('label', { class: 'cad-label photo-layer-group' }, [el('span', { text: g.label }), g.note ? el('span', { class: 'photo-layer-group-note', text: ` ${g.note}` }) : null]));
    if (GROUP_HEADS[g.id]) box.appendChild(GROUP_HEADS[g.id]());
    for (const c of allControls().filter((x) => x.group === g.id)) {
      // a context-bar group's control: its own id, the bar's rows host it (EDITOR_TOOL_BAR.height)
      const w = el('div', { 'data-height-control': c.id, ...(g.inBar ? { id: `heightCtl_${c.id}` } : {}) }, [renderControl(c)]);
      if (c.showWhen) w.hidden = !c.showWhen(_brush, null, ctx);
      box.appendChild(w);
    }
    if (g.showWhen) box.hidden = !g.showWhen(ctx);
    if (g.inBar) { // no side-panel section: the bar's parked home (an earlier render's twin of any of its ids goes)
      for (const n of box.querySelectorAll('[id]')) byId(n.id)?.remove();
      (toolBarParked() || body).appendChild(box);
    }
    else body.appendChild(box);
  }
  body.appendChild(el('div', { id: 'heightStored', class: 'photo-layer-note' }));
  HEIGHT_TREE.build(body, (toolId) => setHeightTool(toolId));
  syncHeightTree();
  notoEmojify(body); // its glyphs as Noto pictures (core/noto-emoji.js)
  if (rail) notoEmojify(rail);
}
/** The tree for the armed tool: its branch open with its lead groups (main/drawer-tree.js moves them), the summaries fresh;
 *  a group's own label is hidden where the branch header already says it (its note stays). */
function syncHeightTree() {
  if (typeof document === 'undefined' || !byId(HEIGHT_TREE.id)) return;
  HEIGHT_TREE.sync(_tool);
  for (const g of panelGroups()) {
    const name = byId(groupDom(g.id))?.querySelector(':scope > .photo-layer-group > span');
    const title = name && name.closest('.drawer-branch')?.querySelector('.drawer-branch-title');
    if (name) name.hidden = !!title && title.textContent === g.label;
  }
}

const KIB = 1024;
/** Reflect the state on the panel. Safe any time (a load, an undo, a stroke). */
export function syncHeightPanel() {
  const recs = list();
  if (!find(_active)) _active = recs[0]?.id ?? null;
  const rec = activeHeightLayer();
  const n = rec ? placed(rec) : null;
  const ctx = panelCtx();
  for (const c of allControls()) {
    const src = controlSource(c, rec);
    const v = src ? valueOfControl(c, src) : undefined;
    if (c.inertWhen && typeof document !== 'undefined') { // greyed with its sentence while inert (the card rows' requires)
      const why = src ? c.inertWhen(src) : null;
      const els = c.kind === 'choice' ? [...document.querySelectorAll(`[data-height-choice^="${c.id}:"]`)] : [byId(`height_${c.id}Slider`), byId(`height_${c.id}`)];
      for (const x of els) if (x) greyWithWhy(x, !!why, why);
    }
    if (c.kind === 'slider') {
      const [min, max] = c.range(P);
      for (const id of [`height_${c.id}Slider`, `height_${c.id}`]) { const x = byId(id); if (x) { x.min = String(min); x.max = String(max); if (v !== undefined) x.value = String(v); x.disabled = !src; } }
    } else if (c.kind === 'check') {
      const x = byId(`height_${c.id}`); if (x) x.checked = !!v;
    } else if (c.kind === 'curve') {
      drawCurveControl(c);
    } else if (typeof document !== 'undefined') {
      for (const b of document.querySelectorAll(`[data-height-choice^="${c.id}:"]`)) b.classList.toggle('active', b.getAttribute('data-height-choice') === `${c.id}:${v}`);
    }
  }
  if (typeof document !== 'undefined') {
    for (const c of allControls()) if (c.showWhen) { const w = document.querySelector(`[data-height-control="${c.id}"]`); if (w) w.hidden = !c.showWhen(_brush, n, ctx); }
    for (const b of document.querySelectorAll('[data-height-tool]')) b.classList.toggle('active', b.getAttribute('data-height-tool') === _tool);
  }
  for (const g of panelGroups()) {
    const box = byId(`heightGroup_${g.id}`);
    if (!box) continue;
    const needsPatch = g.id === 'patch' || g.id === 'stamp' || g.id === 'layers' || !!g.needsPatch;
    box.hidden = (needsPatch && !rec) || (g.showWhen ? !g.showWhen(ctx) : false);
  }
  const rm = byId('heightRemove'); if (rm) rm.disabled = !rec;
  const add = byId('heightLayerAdd'); if (add) add.disabled = !rec;
  const exp = byId('heightExportBtn'); if (exp) exp.disabled = !rec;
  const hasSel = !!heightSelection();
  for (const id of ['heightSelFeather', 'heightSelInvert', 'heightSelClear']) { const b = byId(id); if (b) b.disabled = !hasSel; }
  syncSelectionSources();
  syncToolIcons();
  syncTipGroup();
  syncGreyPalette();
  syncCarveRange(); // (it syncs the options bar too)
  syncHeightTree();
  const stored = byId('heightStored');
  if (stored) {
    const bytes = recs.reduce((s, r) => s + patchRasters(r).reduce((t, x) => t + ((x && x.data && x.data.length) || 0), 0), 0);
    const g = rec ? patchGrid(rec) : null;
    stored.hidden = !recs.length;
    stored.textContent = g ? `${g.cols} x ${g.rows} pixels (${HEIGHT_PX_PER_IN} per inch when made). Stored in the project: ${(bytes / KIB).toFixed(0)} KB.` : '';
  }
}

function onTabChanged(e) {
  const tab = e && e.detail ? e.detail.tab : getEditorTab();
  ensureTool();
  if (tab !== 'height') { cancelStroke(); dropHeightMove(); }
  const ed = editor();
  // the Height tab's own tool: its brush is armed on entry (global-events.js drops it again on a switch away)
  if (tab === 'height' && ed && typeof ed.setMode === 'function' && ed._currentMode !== 'heightBrush') ed.setMode('heightBrush');
  const readout = byId('heightReadout'); if (readout && tab !== 'height') readout.hidden = true;
  syncHeightOverlay();
}
const onViewChanged = () => syncHeightOverlay();
const _boxRO = { el: null, ro: null }; // the canvas box's ResizeObserver (initHeightPanel)
/** A heights build reported against the stock (core/stock.js heightStockChanged): the line follows it. */
const onBuilt = () => syncCarveRange();

/** Wire the tab (main.js). `hooks.onChange`: a committed change (main.js rebuilds once the editor is closed). */
export function initHeightPanel(hooks = {}) {
  _hooks = { onChange: hooks.onChange || (() => {}) };
  renderHeightPanel(byId('heightPanelBody'));
  { const ob = byId(TOOL_BAR_IDS.bar); if (ob && !ob.dataset.heightBarWired) { ob.dataset.heightBarWired = '1'; wireHeightBar(ob); } }
  registerUndoPart('heightLayers', {
    take: () => P.heightLayers, // the copy-on-write list itself: an entry costs a reference
    // + both layer lists re-read the patches (measured: an Undo of 'Move to new feature' left the editor's list showing the
    // undone patch -- the stack order's part, restored first, redrew it while the patches were still the new ones)
    restore: (v) => { if (v === P.heightLayers) return; cancelStroke(); cancelHeightMove(); P.heightLayers = v; status(''); syncHeightPanel(); syncHeightOverlay(); selectionChanged(); }, // a step's note (a move's cut-off) is stale once undone
  });
  byId('editorTabHeight')?.addEventListener('click', () => setEditorTab('height'));
  byId('heightNew')?.addEventListener('click', () => { newHeightPatch().catch((e) => status(`Could not make the patch: ${e && e.message ? e.message : e}`, true)); });
  byId('heightRemove')?.addEventListener('click', () => { const r = activeHeightLayer(); if (r) removeHeightPatch(r.id); });
  byId('heightFillApply')?.addEventListener('click', () => { fillHeight(); });
  // slice 5: the grey palette's swatches and ramp
  byId('heightGreySwatches')?.addEventListener('click', (e) => { const b = e.target.closest('[data-height-grey]'); if (b) pickHeightGrey(Number(b.getAttribute('data-height-grey')) / 100); });
  byId('heightGreyRamp')?.addEventListener('pointerdown', (e) => { const r = e.currentTarget.getBoundingClientRect(); if (r.width > 0) pickHeightGrey(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); });
  // the editor's own Apply / Cancel settle a floating piece first (pointerdown: before their click handlers run)
  for (const [btnId, how] of Object.entries(MOVE_SETTLE_BUTTONS)) byId(btnId)?.addEventListener('pointerdown', () => (how === 'drop' ? dropHeightMove() : cancelHeightMove()));
  byId('heightImportBtn')?.addEventListener('click', () => byId('heightImportFile')?.click());
  byId('heightExportBtn')?.addEventListener('click', () => { exportHeightmap(); });
  byId('heightImportFile')?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importHeightmap(file);
  });
  byId('heightSelFeather')?.addEventListener('click', () => featherHeightSelection(_tools.select.featherIn));
  byId('heightSelAll')?.addEventListener('click', () => selectAllHeight());
  byId('heightSelInvert')?.addEventListener('click', () => invertHeightSelection());
  byId('heightSelClear')?.addEventListener('click', () => clearHeightSelection());
  byId('heightSelFromShape')?.addEventListener('click', () => {
    const id = byId('heightSelSource')?.value;
    if (id) selectHeightFromLayer(id).catch((e) => status(`Could not read the shape: ${e && e.message ? e.message : e}`, true));
  });
  byId('heightLayerAdd')?.addEventListener('click', () => { addPaintLayer().catch((e) => status(`Could not add the layer: ${e && e.message ? e.message : e}`, true)); });
  if (typeof document !== 'undefined') {
    for (const b of document.querySelectorAll('[data-height-tool]')) b.addEventListener('click', () => setHeightTool(b.getAttribute('data-height-tool')));
  }
  for (const c of allControls()) {
    if (c.kind === 'slider') {
      const s = byId(`height_${c.id}Slider`), n = byId(`height_${c.id}`);
      s?.addEventListener('input', (e) => { if (n) n.value = e.target.value; setHeightField(c.id, e.target.value, { commit: false }); });
      s?.addEventListener('change', (e) => { setHeightField(c.id, e.target.value); syncHeightPanel(); });
      n?.addEventListener('change', (e) => { setHeightField(c.id, e.target.value); syncHeightPanel(); });
    } else if (c.kind === 'curve') {
      wireCurve(c);
    } else if (c.kind === 'check') {
      byId(`height_${c.id}`)?.addEventListener('change', (e) => setHeightField(c.id, e.target.checked));
    } else if (typeof document !== 'undefined') {
      for (const b of document.querySelectorAll(`[data-height-choice^="${c.id}:"]`)) {
        b.addEventListener('click', () => {
          setHeightField(c.id, b.getAttribute('data-height-choice').slice(c.id.length + 1));
          if (c.rail) { setHeightTool('brush'); const ed = editor(); if (ed && typeof ed.setMode === 'function' && getEditorTab() === 'height') ed.setMode('heightBrush'); }
          syncHeightPanel();
        });
      }
    }
  }
  if (typeof document !== 'undefined') {
    const container = byId('editorCanvasContainer');
    if (container && !byId('heightReadout')) {
      container.appendChild(el('div', { id: 'heightReadout', class: 'heights-hud', hidden: '', style: 'position:absolute; top:12px; right:12px; z-index:10; pointer-events:none;' }));
    }
    ensureMoveBar();
    // capture: the Move tool's Esc cancels its piece before main/global-events.js's Esc (back to Select) sees it
    window.addEventListener('keydown', onMoveKey, true);
    document.addEventListener('editorTabChanged', onTabChanged); // the same function: one listener however often init runs
    for (const ev of ['editorBoardResized', 'editorViewChanged', 'editorTopViewUpdated']) document.addEventListener(ev, onViewChanged);
    document.addEventListener('heightStockChanged', onBuilt); // a heights build reported (rebuild.js)
    // the canvas box resizing (the phone drawer raised / lowered) changes the screen scale with no view change: the outline /
    // selection / cursor strokes are cssPx() (one screen px in inches, from the CTM), so they redraw with the box -- drawn
    // while the drawer covered the canvas (a 0-high box reads a CTM scale of 1: 1 px = 1 inch) they stayed 1.5 in wide
    const box = byId('editorSVGContainer');
    if (box && typeof ResizeObserver === 'function' && _boxRO.el !== box) {
      if (_boxRO.ro) _boxRO.ro.disconnect();
      _boxRO.el = box; _boxRO.ro = new ResizeObserver(() => syncHeightOverlay());
      _boxRO.ro.observe(box);
    }
  }
  ensureTool();
  syncHeightPanel();
  syncHeightOverlay();
}

/** A load / a global undo replaced P.heightLayers (main/snapshot-manager.js): an open stroke is dropped, the panel and
 *  the pictures follow the restored records (the working copy reloads from the restored raster on the next use). */
export function syncHeightTab() {
  cancelStroke();
  cancelHeightMove();
  syncHeightPanel();
  syncHeightOverlay();
}

/** Test / host hook. */
export function _resetHeightPanelForTests() {
  if (_boxRO.ro) _boxRO.ro.disconnect(); _boxRO.el = null; _boxRO.ro = null;
  _active = null; _brush = { ...BRUSH_DEFAULTS }; _tools = freshTools(); _tool = 'brush'; _activeLayer.clear(); _selections.clear(); _drag = null; _selMove = null; _grad = null; _float = null; _marq = null; _patchDrag = null; _xf = null; _boxHidden = false; _extents.clear(); _rowScope = () => 'layer'; _stampTap = null; _textTap = null; _lastTextTap = null; closeTextBox(false); _cursorDir = 0; _dirFrom = null; _work = null; _stroke = null; _pending = 0; _chain = Promise.resolve(); _hover = null; _curveLive = null;
  _hooks = { onChange: () => {} };
  if (_g) _g.remove();
  _g = null; _images.clear(); _live.id = null; _live.canvas = null; _live.frame = 0;
}
