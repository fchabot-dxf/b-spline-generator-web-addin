import { withLoadingStage } from '../core/loading-signal.js';
import { P, DEFAULT, NEW_BOARD_ONLY_KEYS, setPreDelta, setPostDelta, setExtraThickenThinMask, setStrokeCache, layerToolingChanged, saveLastSession, flushSessionSave } from '../core/state.js';
import { renderLayersPanel, reopenKeepingLocks } from '../editor/layers.js';
import { syncUItoParam } from '../core/ui-utils.js';
import { updateGlobalButtons, restoreLayerTooling, setUndoRestoring, startHistoryAt, UNDO_KEEPS } from '../core/history.js';
import { scheduleRebuild, rebuild } from '../core/engine.js';
import { updateStampMasks, refreshAllStampMasks } from './stamp-mask-manager.js';
import { deferToHold } from '../core/engine/scheduler.js';
import { updatePreviewSculptMode } from '../core/sculpt-interaction.js';
import { resolveGrid } from '../core/terrain.js';
import { decodeGrid } from '../core/grid-codec.js';
import { rehydrateLibraryMeshes, reportLibraryRehydrate } from './stl-panel.js';
import { AppState } from './app-state.js';
import { runMigrations, editorRestoreSvg, refreshDrape, announceBrickSettingsRestored } from './app-init.js';
import { syncFramePanel } from './frame-panel.js';
import { syncStlPanel, noteStlProjectReplaced } from './stl-panel.js';
import { syncHeightTab } from './height-panel.js';
import { setFrameRecord } from '../core/frame-record.js';
import { updateSculptToolButtons } from './param-manager.js';
import { syncBackFlatUI } from './back-flat-ui.js';
import { syncFlattenBandUI } from './flatten-band-ui.js';
import { syncBoardScaleUI } from './board-scale.js';
import { syncFusionStock } from './fusion-stock.js';
import { syncAnatomyUI } from './anatomy-ui.js';
import { syncPlantUI } from './plant-ui.js';
import { syncTextureSymmetryUI } from './texture-symmetry-ui.js';
import { renderTweaksPanel } from '../core/noise/tweaks-ui.js';
import { syncShapeFlatUI } from './terrain-shape-flat.js';
import { requestPullAvailability } from './pull-availability.js';
import { syncPlot } from './plot-controller.js';

/**
 * T45 (Fred: "on open, a loaded project doesn't have the SVG until I open
 * the editor and Apply Stencils"): `source` names WHICH of this
 * function's two meanings a call is — 'undo' (global heightfield
 * undo/redo; the drawing has its OWN undo stack and stays untouched here,
 * SE4c's own ruling) or 'load' (a project load — cloud load today;
 * loading REPLACES the drawing too, not just P.editorSvg). No default:
 * every caller must name itself explicitly, since a silent default here
 * is exactly the shape of bug that shipped originally — one function,
 * one behavior, reused for two meanings that needed to differ.
 */
/** F35 item 41: a restore (a project load, a global undo) is a declared loading stage -- painted before it runs. */
export function applySnapshot(snap, preview, opts = {}) {
  if (!snap) return Promise.resolve();
  flushSessionSave(); // the board being left: its last edit is in the session copy first (state.js SESSION_SAVE)
  return withLoadingStage('restore', () => _applySnapshot(snap, preview, opts));
}

async function _applySnapshot(snap, preview, { source, restore, historyLabel = 'Loaded project' } = {}) {
  const frame = restore ? restore.frame : undefined;
  const restoredSvg = source === 'undo' && restore && typeof restore.editorSvg === 'string' ? restore.editorSvg : null;
  if (source !== 'undo' && source !== 'load') {
    throw new Error(`applySnapshot: source must be 'undo' or 'load' (got ${JSON.stringify(source)})`);
  }
  // the stored grids (core/grid-codec.js: a compact record, or a legacy array / typed array) are read BEFORE anything of the live
  // board changes: one this build cannot read fails the load whole, never half-applied
  const gridPre = decodeGrid(snap.preDelta), gridPost = decodeGrid(snap.postDelta), gridMask = decodeGrid(snap.extraThickenThinMask);
  // STL-REF: a library Mesh saved as a reference gets its mesh back (memory, this device, else a download under the loading card)
  // before anything of the live board changes; a failure only leaves that layer empty and says so
  if (source === 'load' && snap.P && Array.isArray(snap.P.stlLayers)) {
    const r = await rehydrateLibraryMeshes(snap.P.stlLayers);
    if (r.layers !== snap.P.stlLayers) { snap = { ...snap, P: { ...snap.P, stlLayers: r.layers } }; reportLibraryRehydrate(r); }
  }
  AppState.isInitializing = true;
  // UX-UNDO: syncUItoParam deliberately dispatches a real 'change' on
  // checkboxes (see its own comment) so dependent panels re-sync — but
  // that's the SAME event bind() listens on to schedule an undo step.
  // Without this guard, restoring a snapshot would immediately schedule
  // ANOTHER one as a side effect of the restore itself.
  setUndoRestoring(true);
  // Save audit #1: the drawing (editorSvg) and the frame have their OWN undo -- a global (terrain/slider) undo
  // restoring them from an older snapshot wiped the drawing's saved copy (and put back an old frame): core/history.js UNDO_KEEPS
  // Save audit #5: a load REPLACES the project -- a key the saved project lacks (an older save: no editorSvg,
  // no frame, a param added since) reads as its default, never as the current session's value.
  if (source === 'load') {
    for (const k of Object.keys(DEFAULT)) {
      if (k in snap.P) continue;
      // a new-board-only key (core/state.js NEW_BOARD_ONLY_KEYS): absent, never the new board's default -- runMigrations
      // below writes the saved board's own value
      if (NEW_BOARD_ONLY_KEYS.includes(k)) { delete P[k]; continue; }
      P[k] = DEFAULT[k] && typeof DEFAULT[k] === 'object' ? JSON.parse(JSON.stringify(DEFAULT[k])) : DEFAULT[k];
      syncUItoParam(k, P[k]);
    }
  }
  // Fred: the Sculpt tool is never active after opening/loading a project (and an undo never switches it on/off)
  Object.keys(snap.P).forEach(k => {
    if (k === 'activeSculptLayer') return;
    if (source === 'undo' && UNDO_KEEPS.includes(k)) return;
    P[k] = snap.P[k];
    syncUItoParam(k, P[k]);
  });
  if (source === 'load') { P.activeSculptLayer = null; syncUItoParam('activeSculptLayer', null); if (typeof document !== 'undefined') updateSculptToolButtons(); }
  // items 69 / 71: the undone / redone step's own declared restores (core/history.js UNDO_STEP_RESTORES) --
  // restored the way the Frame tab's own undo does (frame-panel.js undoFrame: the bricks' re-lay amends, no new step)
  if (source === 'undo' && frame !== undefined) setFrameRecord(frame, { restored: true });
  syncFramePanel();
  if (source === 'load') noteStlProjectReplaced(); // an STL still being read belongs to the OLD project
  syncStlPanel(); // Surface > STL stamp: a loaded / undone project brings its own STL records
  syncHeightTab(); // HEIGHT-PAINTER: and its own height patches (the panel + their pictures on the editor canvas)
  syncPlot(); // and its Plots (P.plotLayers: the editor's board, the 3D view, the layer stack)
  announceBrickSettingsRestored(); // audit v2 N2: a load / global undo replaced P.brickSettings
  setUndoRestoring(false);
  // a global undo/redo of the stock size: the drawing follows the board (app-init _resyncEditorToStock -- a no-op
  // when the size did not change; a load reopens the editor itself, below)
  if (source === 'undo' && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stockSizeChanged'));
  AppState.isInitializing = false;
  if (source === 'load') requestPullAvailability(); // the project (its board) changed: ask Fusion again

  // SE5c: restore per-layer TOOLING (not content — editorSvg/_mask stay
  // untouched, per SE4c) from editor._layers, then push the restored
  // values out to the stamp panel's own inputs (the same refresh a
  // layer-switch does via ctx.broadcastSyncFromLayer) so e.g. the Plunge
  // Depth field visibly snaps back on undo instead of only the model
  // reverting underneath a stale-looking number.
  const editorForTooling = (typeof window !== 'undefined') ? window.svgEditor : null;
  if (editorForTooling) {
    restoreLayerTooling(editorForTooling._layers, snap.layerTooling);
    // item 69: the layer rows (the carve / eye toggles) show the restored fields, and the restored tooling reaches
    // the saved drawing's roster like any other layer-tooling write (core/state.js layerToolingChanged)
    renderLayersPanel(editorForTooling);
    layerToolingChanged();
  }
  AppState.stampCtx?.broadcastSyncFromLayer?.();

  // SE4c: this is also the cloud-project-load apply step (cloud-project-
  // manager.js's _loadFrom), so a project saved before the migration
  // needs it run here too, not just after loadLastSession(). Idempotent —
  // a no-op once P.editorSvg exists, so re-running it on every undo/redo
  // that also flows through this function costs nothing.
  runMigrations();
  // The UI was synced from the saved values above; a migration can change
  // the filter (removed-noise-type-to-default), so re-sync the dropdown.
  syncUItoParam('noiseType', P.noiseType);
  // the Edit Filter rows follow (a load, an undo / redo: the snapshot's filter and its saved tweak values; app-init.js initApp
  // does the same after a session restore). A render only reads P.filterTweaks.
  renderTweaksPanel(P.noiseType);
  syncBackFlatUI(); // Back: Flat greys what no longer acts; the Thicken line's label (the restore wrote P without events)
  syncFlattenBandUI({ boardLoaded: true }); // the Flatten band panel; the retiring Flat Border's row (shown on a board using it)
  syncFusionStock(); // and the stock last read from Fusion
  syncBoardScaleUI(); // STOCK DIMENSIONS' "When the size changes" shows the restored choice
  syncShapeFlatUI(); // Flat (no hills)'s greyed rows + TERRAIN TEXTURE's Relief buttons (the restore wrote P without events)
  syncAnatomyUI(); // Edit Filter > Anatomy: the Amount row (the restore wrote P without events)
  syncPlantUI(); // the Plant panel's rows (the restore wrote P without events)
  syncTextureSymmetryUI({ boardLoaded: true }); // the symmetry-free rows; the retiring Detail Respects Symmetry row (shown on a board using it)

  // T45: 'load' also replaces the LIVE editor's own document — P.editorSvg
  // was already overwritten above (part of the P-restore loop), but
  // window.svgEditor's own _sketchLayer is a SEPARATE store this function
  // never touched before (that's the whole bug). editor.open()
  // (editor-io.js) also: clears the whole sketch layer and rebuilds the
  // layer roster from THIS document (never a stale mix with the previous
  // project's own layers), resets the editor's own undo stack, and — via
  // its own last step, setActiveLayer() — refreshes the sidebar Layers
  // panel AND the outline preview. One call covers 3 of this task's 4
  // "must refresh on load" items; only stamp masks (below, already
  // unconditional so it just needs fresh content to read) and drape
  // (added below) need an explicit call of their own.
  if (source === 'load') {
    const editorForLoad = (typeof window !== 'undefined') ? window.svgEditor : null;
    if (editorForLoad) editorForLoad.open(editorRestoreSvg(), P.widthIn, P.heightIn);
  }
  // item 71: a step's own drawing (a sidebar board change, core/history.js recordBoardStep) goes back into P and the
  // live editor -- the same open() a load uses; the mask + drape refresh below then read it
  if (restoredSvg !== null) {
    P.editorSvg = restoredSvg;
    const editorForStep = (typeof window !== 'undefined') ? window.svgEditor : null;
    if (editorForStep) reopenKeepingLocks(editorForStep, restoredSvg, P.widthIn, P.heightIn); // Undo / Redo never change a layer lock
    saveLastSession();
  }

  // Always (re)set preDelta and postDelta — including to null when the
  // snapshot doesn't have one. Previously we only assigned when truthy,
  // which let a STALE delta from the previous project leak across loads.
  // If that previous delta's length didn't match the new grid, rebuild's
  // `cleanHeights[k] += preDelta[k]` read past the end and produced NaN
  // heights — the "broken model on first load" symptom. The user "fixed"
  // it by loading again (often masking the issue once the second load
  // got the previous-load-induced state into a consistent shape).
  setPreDelta(gridPre);
  setPostDelta(gridPost);
  setExtraThickenThinMask(gridMask);

  // strokeCache is the in-progress sculpt-stroke fast-path cache. If a
  // stroke ended in a non-clean way before the load, rebuild will short
  // out to the cached `baseStamped` heights from the OLD project and
  // never touch the freshly-loaded P. Clear it on every load.
  setStrokeCache(null);

  updateGlobalButtons();

  // SE4c (product decision): global undo/redo is for the heightfield
  // (sculpt, seed, filters) — the drawing has the editor's OWN undo stack
  // and is intentionally left untouched on 'undo' (T45: 'load' DOES
  // replace it now, above — this mask refresh runs unconditionally for
  // both, so 'load' picks up the freshly-loaded content for free here).
  // Tooling fields (depth/profile/blur/etc.) ARE restored above as part
  // of P.stampLayers, and rasterizeSvg bakes them into the mask at
  // rasterize time, so the mask still needs a refresh regardless.
  const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
  try {
    // 2026-10-10: an undo of the board SIZE holds the 3D (main/app-init.js STOCK_CHANGE_DEFERS) -- its masks wait for the
    // hold's one pass on the final editor, like every other mask pass in it; otherwise they run now, as before
    if (!deferToHold('stamp-masks', () => refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode))) await updateStampMasks(nx, nz);
  } catch (e) {
    console.warn('[applySnapshot] stamp mask regen failed:', e);
  }
  // T45: the drape texture is DERIVED from the editor's own drawing —
  // 'undo' never changes the drawing (see above), so it never needs a
  // drape refresh; 'load' does, same as editor-io.js's open() itself
  // needing a drape refresh wherever it's called (app-init.js's own
  // Apply/Cancel/boot-restore paths already pair every open() with one).
  if (source === 'load' || restoredSvg !== null) {
    try {
      await refreshDrape(preview);
    } catch (e) {
      console.warn('[applySnapshot] drape refresh failed:', e);
    }
  }

  // Sync the param-manager's grid-change tracker so the NEXT slider
  // tweak doesn't see "(nx, nz) differs from last applyParam" and fire
  // a redundant full-mask refresh on top of the load.
  AppState.lastNx = nx;
  AppState.lastNz = nz;

  // a load starts the global history over at the loaded board (core/history.js startHistoryAt): undo never crosses it
  if (source === 'load') startHistoryAt(historyLabel);

  scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode), 0);
}
