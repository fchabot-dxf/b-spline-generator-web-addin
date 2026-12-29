import { P, updateP } from '../core/state.js';
import { markDirty } from '../core/dirty.js';
import { syncUItoParam, updateSpacingLabels } from '../core/ui-utils.js';
import { resolveGrid } from '../core/terrain.js';
import { updatePreviewSculptMode } from '../core/sculpt-interaction.js';
import { scheduleRebuild, rebuild } from '../core/engine.js';
import { updateStampMasks, refreshAllStampMasks } from './stamp-mask-manager.js';
import { AppState } from './app-state.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';
import { syncBackFlatUI, BACK_FLAT_KEYS, backModePickOf, runBackModePick } from './back-flat-ui.js';
import { syncFlattenBandUI, BAND_UI_KEYS } from './flatten-band-ui.js';
import { syncShapeFlatUI, SHAPE_FLAT_UI_KEYS } from './terrain-shape-flat.js';
import { syncAnatomyUI, ANATOMY_UI_KEYS } from './anatomy-ui.js';
import { syncPlantUI, PLANT_UI_KEYS } from './plant-ui.js';
import { syncTextureSymmetryUI, TEXTURE_SYMMETRY_UI_KEYS } from './texture-symmetry-ui.js';
import { isRestoring, ensureUndoBaseline } from '../core/history.js';
import { switchFilterShared } from '../core/noise/tweaks-ui.js';

const immediateRebuildParams = [
  'widthIn', 'heightIn', 'spacing', 'seed', 'noiseType',
  'seedType', 'seedOffsetX', 'seedOffsetY', 'seedRotation',
  'symmetry', 'textureSymmetry', 'symOffsetX', 'symOffsetY', 'carveZ', 'clipToStockTop', 'scale', 'macroScale', 'mapZoom', 'warpIntensity',
  'peakShape', 'density', 'clustering', 'shapeAmount',
  'thickenEnabled', 'thickness', 'thickenDir', 'thickenMode', 'backMode', 'flatBaseDropIn', 'rimWidthIn',
  'edgeMarginIn', 'stampDepth', 'stampBlur', 'stampSmoothingRadius',
  'stampEdgeFilletRadius', 'stampFilletPower', 'stampProfile',
  'isolateSkeleton', 'shapeFlat', 'surfaceHeightIn', 'textureRelief', 'anatomy', 'plant', 'anatomyOver', 'plantOver',
  'bandEnabled', 'bandAppliesTo', 'bandHeightIn', 'bandWidthIn', 'bandInnerFeatherIn', 'bandOuterFeatherIn', 'bandStrength', // FLATTEN BAND
];

// Params that change the rasterized mask itself (require re-rasterize).
// stampDepth IS here despite the "depth-independent mask" comment in stamp.js
// — that comment is true only for flat/ballnose. vbit's slope cap is at
// distIn = maxDepth/vSlope, adaptive's outer ramp width = maxDepth/1.3032,
// and the fillet's rampPhysicalHeight clamp uses maxDepth — so changing
// the depth slider actually changes the mask SHAPE for those profiles.
// stampSmoothingRadius is NOT here — it's only consumed by engine.js when
// blending stamped pixels with smoothed terrain; the mask itself is
// independent of it.
const stampMaskParams = [
  'stampBlur',
  'stampEdgeFilletRadius', 'stampFilletPower',
  'stampProfile', 'stampVBitAngle', 'stampDepth'
];

// (Previously had a fast-path "scale stale mask by new layerDepth"
// approach for stampDepth. It produced visible overshoot on vbit and
// adaptive because their body-mask shape is depth-dependent: at
// rasterize-time depth=0.8 a vbit pixel at distIn=0.4 has Z_norm=0.5;
// scaled by new layerDepth=2 that's a 1.0″ contribution, but the
// physically-correct vbit at depth=2 with R_eff=0.4 caps at 0.4″.
// User saw this as "drag to max → stamp briefly grows huge → snaps
// back to default-looking depth", which read like a reset.
// Per-tick re-rasterize is slower but stable.)

export function updateSculptToolButtons() {
  const ids = [
    'btnToolTopDraw', 'btnToolTopSmooth', 'btnToolTopNoise', 'btnToolTopInflate', 'btnToolTopErase',
    'btnToolBotDraw', 'btnToolBotSmooth', 'btnToolBotNoise', 'btnToolBotInflate', 'btnToolBotErase'
  ];
  ids.forEach(id => document.getElementById(id)?.classList.remove('active'));
  if (!P.activeSculptLayer) return;

  const layerName = P.activeSculptLayer.charAt(0).toUpperCase() + P.activeSculptLayer.slice(1);
  const mode = P.activeSculptLayer === 'top' ? P.sculptTopMode : P.sculptBotMode;
  const activeId = `btnTool${layerName}${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
  document.getElementById(activeId)?.classList.add('active');
}

// Hard cap on stock dimensions — matches Ultimate Bee 96"×96" envelope.
// (Lower bound 0.1 prevents degenerate / divide-by-zero rebuilds.)
const STOCK_MIN_IN = 0.1;
const STOCK_MAX_IN = 96;
/** A stock size as applyParam stores it (main/board-scale.js reads the size a change will land on before applying it). */
export const clampStockIn = (value) => (Number.isFinite(value) ? Math.min(STOCK_MAX_IN, Math.max(STOCK_MIN_IN, value)) : value);

/** `opts.rebuild` (default true): false writes + syncs the param but schedules no rebuild -- a caller whose change
 *  builds no 3D right now (core/in-editor-3d.js, e.g. the Photo tab's relief height while the editor is open). */
/** `opts.keepScaleRef`: the board-size control's Scale to fit (main/board-scale.js) -- every other size write (Keep sizes, a
 *  Fusion board sync) drops P.boardScaleRef: the content is 1:1 on the board it is on (core/board-scale.js). */
export function applyParam(key, value, { rebuild: wantRebuild = true, keepScaleRef = false } = {}) {
  console.log(`[DEBUG] applyParam called: key=${key}, value=${value}`);

  // Clamp stock dimensions BEFORE writing P / echoing UI. Doing this
  // here (not in the input handler) lets the user freely type "7." or
  // "0.5" without the clamp ever fighting them mid-keystroke — values
  // greater than 96 only snap back when the user blurs / commits, at
  // which point syncUItoParam writes the clamped value.
  if (key === 'widthIn' || key === 'heightIn') {
    value = clampStockIn(value);
    if (!keepScaleRef && value !== P[key]) P.boardScaleRef = null;
  }

  // Fred 2026-12-26 ("each filter dictates its slider settings"): a USER pick of another filter -- this is the one path
  // every control's pick takes (the Edit Filter select, the ESP panel driving it) -- carries TERRAIN TEXTURE's five shared
  // sliders with it (core/noise/tweaks-ui.js switchFilterShared). Never on a restore (an undo, a load; a section's header
  // Reset writes under the same flag) nor while the app initialises: those write the board as saved.
  const leavingFilter = (key === 'noiseType' && !isRestoring() && !AppState.isInitializing && String(value) !== P.noiseType) ? P.noiseType : null;

  // Fred 2026-12-28: a USER pick of a Back may change the frame too (main/back-flat-ui.js BACK_MODE_PICKS: Rim turns the
  // bars off) -- the board before the pick recorded first, so the pick + its frame change undo as ONE step. Never on a
  // restore nor while the app initialises (a saved Rim board keeps its bars).
  const backPick = (key === 'backMode' && !isRestoring() && !AppState.isInitializing) ? backModePickOf(P.backMode, String(value)) : null;
  if (backPick) ensureUndoBaseline(`Before ${backPick.label}`);

  updateP(key, value);
  markDirty();
  syncUItoParam(key, value);

  if (backPick) runBackModePick(backPick);

  // the five as the new filter has them: written and shown, no rebuild of their own (this pick's rebuild below builds them)
  if (leavingFilter !== null) switchFilterShared(leavingFilter, P.noiseType, (k, v) => applyParam(k, v, { rebuild: false }));

  if (key === 'widthIn' || key === 'heightIn') {
    updateSpacingLabels(P.widthIn, P.heightIn);
    updateSpacingLabels(P.widthIn, P.heightIn, 'exportSpacing');
    // the drawing follows the new board (app-init _resyncEditorToStock) -- it was stretched over it
    if (!AppState.isInitializing && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stockSizeChanged'));
  }

  if (key === 'activeSculptLayer' || key === 'sculptTopMode' || key === 'sculptBotMode') {
    console.log(`[DEBUG] applyParam triggers updatePreviewSculptMode: key=${key}, value=${value}`);
    updatePreviewSculptMode(AppState.preview, scheduleRebuild);
    updateSculptToolButtons();
  }

  // Live-update sculpt mirror axes when symmetry or its offsets change.
  if (key === 'symmetry' || key === 'symOffsetX' || key === 'symOffsetY') {
    updatePreviewSculptMode(AppState.preview, scheduleRebuild);
  }

  if (key === 'showMesh') {
    AppState.preview?.setCurvesVisible(value);
  }

  if (key === 'colourEdges') {
    // Seat D 2026-10-08 (matrix BLIND_BUDGET, tools/brick-matrix/groups/blind.mjs: 390 px, real touch, CPU x4): the toggle re-meshes the 3D frame
    // (setColourEdges -> refreshFrame, ~270 ms) -- 208-292 ms frozen with no card; the 'frame' stage is up first now
    withLoadingStageShownFirst('frame', () => AppState.preview?.setColourEdges(value));
  }

  if (key === 'thickenEnabled') {
    const thickenCon = document.getElementById('thickenOptions');
    if (thickenCon) thickenCon.style.display = value ? 'flex' : 'none';
  }
  if (BACK_FLAT_KEYS.includes(key)) syncBackFlatUI(); // Back: Flat greys what no longer acts; the Thicken line's label
  if (BAND_UI_KEYS.includes(key)) syncFlattenBandUI(); // the Flatten band's rows, its Applies-to, the Flat height's travel
  if (SHAPE_FLAT_UI_KEYS.includes(key)) syncShapeFlatUI(); // Flat (no hills)'s greyed rows, the surface height's travel, the Relief buttons
  if (ANATOMY_UI_KEYS.includes(key)) syncAnatomyUI(); // Edit Filter > Anatomy: the Amount row while a body type is picked
  if (PLANT_UI_KEYS.includes(key)) syncPlantUI(); // the Plant panel: its rows while a plant is picked, Follow Hills' Amount
  if (TEXTURE_SYMMETRY_UI_KEYS.includes(key)) syncTextureSymmetryUI(); // Edit Filter's symmetry-free rows while the texture folds

  if (key === 'thickenWireframe') {
    scheduleRebuild(() => rebuild(AppState.preview, updateStampMasks, updatePreviewSculptMode), 0);
  }

  if (key === 'stampProfile') {
    const vBitExtra = document.getElementById('vBitAngleContainer');
    if (vBitExtra) vBitExtra.style.display = (value === 'vbit' || value === 'adaptive') ? 'block' : 'none';
  }

  // F35 item 16 follow-up: exportSpacing/sameAsDisplayResolution never affect the live Display
  // preview (core/engine/rebuild.js always rebuilds at P.spacing, never P.exportSpacing) -- without
  // this guard, every Export-resolution change would still schedule a real, visible rebuild 200ms
  // later at the UNCHANGED Display resolution for no reason (the grid below is keyed on P.spacing
  // alone, so `gridChanged` is always false for these two keys). The only real work either one
  // triggers is main/export-flow.js's own withExportResolution, bracketing the Send/STEP build.
  if (key === 'exportSpacing' || key === 'sameAsDisplayResolution') return;

  const delay = immediateRebuildParams.includes(key) ? 0 : 200;
  if (wantRebuild && !AppState.isInitializing) {
    const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
    const gridChanged = nx !== AppState.lastNx || nz !== AppState.lastNz;
    if (gridChanged || stampMaskParams.includes(key)) {
      refreshAllStampMasks(nx, nz, AppState.preview, updatePreviewSculptMode);
    } else {
      scheduleRebuild(() => rebuild(AppState.preview, updateStampMasks, updatePreviewSculptMode), delay);
    }
    AppState.lastNx = nx;
    AppState.lastNz = nz;
  }
}
