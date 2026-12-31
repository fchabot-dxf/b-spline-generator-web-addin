/**
 * main/board-scale.js -- the STOCK DIMENSIONS size control's "When the size changes: Keep sizes | Scale to fit" (Fred
 * 2026-12-27; core/board-scale.js holds the rules). 'keep' (the default; every saved board) = applyParam as always. 'fit'
 * (only when the user picks it) = the size change scales the board's content to fit, centred, as ONE undo step:
 *   - the board before the size edit is the step's baseline (taken at its first keystroke / stepper tap);
 *   - the drawing (editorSvg) and the frame are the step's declared restores (core/history.js UNDO_STEP_RESTORES);
 *   - the step is the size input's own coalesced COMMIT snapshot (scheduleUndoSnapshot), carrying those restores --
 *     one edit = one step, exactly as in 'keep' (a keystroke takes none).
 * A Fusion board sync, an undo and a load never scale (they write the size outside this control).
 */
import { P, preDelta, postDelta, lastNx, lastNz, setPreDelta, setPostDelta, setLastGridSize } from '../core/state.js';
import { resolveGrid } from '../core/terrain.js';
import { applyParam, clampStockIn } from './param-manager.js';
import { fitScaleStep, boardScaleContext, scaleBoardContent, scaleBoardGrid, resizeModeOf, BOARD_RESIZE_MODES, BOARD_SCALE_TYPES, BOARD_GRID_TYPES } from '../core/board-scale.js';
import { elementSize, elementGroutWidth, elementEdgeRadius } from '../editor/editor-brick-tool.js';
import { ensureUndoBaseline, scheduleUndoSnapshot, isRestoring, isEditorOpen, historyEpoch, ensureEditorSessionBaseline } from '../core/history.js';
import { getFrameRecord, setFrameRecord, normalizeFrameRecord } from '../core/frame-record.js';
import { syncUItoParam } from '../core/ui-utils.js';
import { reopenKeepingLocks } from '../editor/layers.js';
import { AppState } from './app-state.js';

/** The brick resolvers the scale makes explicit (an unset size / joint / shoulder = its pattern's or set's default). */
const BRICK_RESOLVE = Object.freeze({ elementSize, elementGroutWidth, elementEdgeRadius });
/** The size keys and the board side each one is. */
export const BOARD_SIZE_KEYS = Object.freeze({ widthIn: 'w', heightIn: 'h' });
export const BOARD_SCALE_STEP_LABEL = 'Board size (scale to fit)';

// One size edit = one burst (its keystrokes / stepper taps): open while the history has not moved since its baseline.
let _burst = null;
const _clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const _burstLive = () => !!_burst && _burst.epoch === historyEpoch(); // the history has not moved since it began
function _openBurst() {
  if (_burstLive()) return;
  ensureUndoBaseline('Before board size');
  _burst = { epoch: historyEpoch(), before: { editorSvg: P.editorSvg, frame: _clone(getFrameRecord()) } };
}

/** What follows the scaled board (lazy: these modules import this module's importers): the editor at once (app-init
 *  resyncEditorToBoardNow -- before the frame's re-lay can run on its old drawing), then the panels that show the records. */
async function _followScaled() {
  const [{ syncStlPanel }, { syncHeightTab }, { syncFramePanel }, appInit, { syncFlattenBandUI }] = await Promise.all([
    import('./stl-panel.js'), import('./height-panel.js'), import('./frame-panel.js'), import('./app-init.js'), import('./flatten-band-ui.js'),
  ]);
  appInit.resyncEditorToBoardNow();
  syncStlPanel(); syncHeightTab(); syncFramePanel(); appInit.announceBrickSettingsRestored(); syncFlattenBandUI();
}

/** Write a scaled board (core/board-scale.js scaleBoardContent's result) into P. The frame is written as its normalized
 *  record here and ANNOUNCED after the size (_announceFrame): its 'frameRecordChanged' re-lays the bricks, and that re-lay
 *  must come after the editor has reloaded the scaled drawing at the new size (_followScaled, at once) -- otherwise the
 *  re-lay ran on the editor's old drawing and saved it over the scaled one (measured, tools/repro/board_scale_shots.mjs:
 *  the star came back unscaled). */
function _writeScaled(patch) {
  for (const t of BOARD_SCALE_TYPES) {
    if (!(t.key in patch)) continue;
    P[t.key] = t.key === 'frame' ? normalizeFrameRecord(patch.frame) : patch[t.key];
    syncUItoParam(t.key, P[t.key]);
  }
  return 'frame' in patch && !!patch.frame;
}
const _announceFrame = () => setFrameRecord({});

/** Where each board grid (core/board-scale.js BOARD_GRID_TYPES) lives: core/state.js, saved with the session and every
 *  undo step (core/history.js takeSnapshot), so the step's baseline already holds the grids as they were. */
export const BOARD_GRID_STATE = Object.freeze({
  preDelta: { read: () => preDelta, write: setPreDelta },
  postDelta: { read: () => postDelta, write: setPostDelta },
});
/** The board grids at the step's scale, on the grid the next rebuild lays (resolveGrid at the new size): sized for it, so
 *  core/engine/rebuild.js reconcileSculptDeltas takes them as they are (its stretch is Keep sizes' own, untouched). */
function _scaleGrids(ctx) {
  const toDims = resolveGrid(ctx.to.w, ctx.to.h, P.spacing);
  let moved = false;
  for (const t of BOARD_GRID_TYPES) {
    const st = BOARD_GRID_STATE[t.key], g = st && st.read();
    if (!g) continue;
    // the grid it is on: the last rebuild's, else the board being left's
    const fromDims = lastNx > 0 && g.length === lastNx * lastNz ? { nx: lastNx, nz: lastNz } : resolveGrid(ctx.from.w, ctx.from.h, P.spacing);
    const out = scaleBoardGrid(g, fromDims, toDims, ctx);
    if (out !== g) { st.write(out); moved = true; }
  }
  if (moved) setLastGridSize(toDims.nx, toDims.nz);
}

/** The size control's apply (main/ui-bindings.js PARAM_APPLIERS): 'keep' = applyParam; 'fit' = the content scaled to the
 *  new size first (s against P.boardScaleRef), then the size itself. Returns applyParam's result. */
export function applyBoardSize(key, value) {
  const side = BOARD_SIZE_KEYS[key];
  if (!side || resizeModeOf(P) !== 'fit' || isRestoring() || AppState.isInitializing || !Number.isFinite(value)) return applyParam(key, value);
  const from = { w: P.widthIn, h: P.heightIn };
  const to = { ...from, [side]: clampStockIn(value) };
  if (to.w === from.w && to.h === from.h) return applyParam(key, value, { keepScaleRef: true });
  // inside the editor the editor's Apply owns the step (as every sidebar step there): the board before this edit is the
  // session's baseline, so Apply's one step puts the size, the bricks, the frame and the drawing back together
  if (!isEditorOpen()) _openBurst(); else { _burst = null; ensureEditorSessionBaseline(); }
  const { s, ref } = fitScaleStep(P.boardScaleRef, from, to);
  const ctx = boardScaleContext(s, from, to);
  const frameChanged = _writeScaled(scaleBoardContent(P, ctx, BRICK_RESOLVE));
  _scaleGrids(ctx);
  P.boardScaleRef = ref;
  const out = applyParam(key, value, { keepScaleRef: true });
  if (frameChanged) _announceFrame();
  // a commit that came before its own apply (the size control's apply waits for the loading card's paint,
  // ui-bindings.js PARAM_STAGES; a stepper tap's 'change' fires at once): its step, now that the burst exists
  if (_commitWaiting && Date.now() - _commitWaiting.at < COMMIT_WAIT_MS && _burst) _scheduleBurstStep(_commitWaiting.id);
  _commitWaiting = null;
  // an OPEN editor only re-meters on a size change (app-init _resyncEditorToStockNow): it shows the scaled drawing now
  const ed = typeof window !== 'undefined' ? window.svgEditor : null;
  if (ed && ed._draw && isEditorOpen() && typeof P.editorSvg === 'string') reopenKeepingLocks(ed, P.editorSvg, P.widthIn, P.heightIn);
  _followScaled();
  return out;
}

/** The burst's step: the size input's own coalesced commit snapshot (the generic binder's request for the same commit
 *  keeps these restores, core/history.js scheduleUndoSnapshot), carrying the drawing and the frame as they were before
 *  the burst (the scaled drawing is read when the step is undone, its afterAt 'undo'). */
function _scheduleBurstStep(id) {
  scheduleUndoSnapshot(id, BOARD_SCALE_STEP_LABEL, { restore: {
    editorSvg: { before: _burst.before.editorSvg },
    frame: { before: _burst.before.frame, after: _clone(getFrameRecord()) }, // afterAt 'step' (UNDO_STEP_RESTORES)
  } });
}
const COMMIT_WAIT_MS = 2000;
let _commitWaiting = null;
/** The size input's commit ('change'): in 'fit', the burst's step -- or, when its apply has not run yet, a note that
 *  the apply schedules it. One edit = one step, as in 'keep' (where the binder's own request is the step). */
export function commitBoardSize(id) {
  if (resizeModeOf(P) !== 'fit') return false;
  if (_burstLive()) { _scheduleBurstStep(id); return true; }
  _commitWaiting = { id, at: Date.now() };
  return false;
}

/** The choice's buttons show P.boardResizeMode. */
export function syncBoardScaleUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  const mode = resizeModeOf(P);
  for (const b of doc.querySelectorAll('#boardResizeModeGroup > button')) {
    const on = b.dataset.value === mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

/** Wire it (main.js, after bindControls): the choice (a pick = one undo step) and the size inputs' commit. */
export function bindBoardScale({ snapshot } = {}, doc = document) {
  for (const b of doc.querySelectorAll('#boardResizeModeGroup > button')) {
    b.addEventListener('click', () => {
      if (!BOARD_RESIZE_MODES.includes(b.dataset.value) || resizeModeOf(P) === b.dataset.value) return;
      applyParam('boardResizeMode', b.dataset.value);
      syncBoardScaleUI(doc);
      if (snapshot) snapshot('boardResizeMode', 'When the size changes');
    });
  }
  for (const id of Object.keys(BOARD_SIZE_KEYS)) doc.getElementById(id)?.addEventListener('change', () => commitBoardSize(id));
  syncBoardScaleUI(doc);
}
