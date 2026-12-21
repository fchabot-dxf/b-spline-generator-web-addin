/**
 * Pull from Fusion -- the add-in's 'sketch_pulled' reply (b-spline-gen.py _handle_pull_sketch), handled here as a
 * named handler like frame_result's (main.js dispatches the message by its declared name), not inline in main.js's
 * own big dispatcher. Seat A 2026-10-14 (advisor, Fred: "fix now"), ported from the closed pull-fusion-safe branch
 * and made board-aware: the board is resized ONLY by a size THIS BOARD's own Fusion parameters declare (sizeSource
 * 'fusion'); a board without one keeps the palette's board (the curves were placed on it), with a note when the
 * sketch reaches past it; the curve types the pull left out (or failed to read) are said, never dropped in
 * silence; the loading card is held from the request to here.
 *
 * PULL NEVER ADDS LAYERS (Fred 2026-10-14; seat P 2026-10-22 removed the leftover): a pull only modifies the
 * current project -- params -> app settings through the declared PULL_MAP (change-list dialog), Send-tagged curves
 * reshape their own elements (applyChangeList's rail positions); an untagged curve is NOTED (a count in the toast), never
 * added. The old 'Fusion Sketch' carving layer (written before the dialog, kept on Cancel) is retired: a Cancel leaves
 * the project exactly as it was.
 * Board-scoping (the part that matters for this step) already lives entirely on the Python side (b-spline-gen.py's
 * BoardScope) -- this module only sends/reads the board id and applies whatever curves/size come back.
 *
 * STEP (b) (seat D 2026-10-16): board/layer/frame PARAMETERS no longer apply themselves on the reply -- they go
 * through the change-list dialog (core/pull-changelist.js buildChangeList + main/pull-changelist.js
 * showChangeListDialog/applyChangeList), Fred's "nothing changes until Apply" rule: until Apply this module writes
 * NOTHING (no layer, no editor state, no undo step).
 */
import { P } from '../core/state.js';
import { showToast } from '../core/toast.js';
import { setFusionStatus, fusLog } from '../core/fusion-bridge.js';
import { releaseHeldStage } from '../core/loading-signal.js';
import { getFrameRecord, framePayload } from '../core/frame-record.js';
import FRAME_DEFS from '../data/frame-defs.js';
import { fitPulledFrameShape } from '../core/pull-frame-shape.js';
import { buildChangeList, pulledFitBasis } from '../core/pull-changelist.js';
import { showChangeListDialog, hasChanges, applyChangeList, railsSummaryFor } from './pull-changelist.js';
import { requestPullAvailability } from './pull-availability.js';
import { latticeOwnedElementsOnLayer } from '../editor/editor-lattice-pattern.js';

/** The add-in's reply action, and the loading stage held while it walks the sketch. */
export const SKETCH_PULLED = 'sketch_pulled';
export const PULL_SKETCH_STAGE = 'pullSketch';
/** How a skipped / failed curve collection is said (the add-in's PULL_SKETCH_UNSUPPORTED + its own curve kinds). */
export const PULLED_CURVE_WORDS = Object.freeze({
  sketchFixedSplines: 'fixed spline', sketchControlPointSplines: 'control-point spline', sketchEllipses: 'ellipse',
  sketchEllipticalArcs: 'elliptical arc', sketchConicCurves: 'conic', line: 'line', circle: 'circle', arc: 'arc', spline: 'spline',
});
const counted = (byKind) => Object.entries(byKind || {}).filter(([, n]) => n > 0)
  .map(([k, n]) => `${n} ${PULLED_CURVE_WORDS[k] || k}${n > 1 ? 's' : ''}`);

/** The notes a pull leaves (none = the empty list): what it left out, what failed, a sketch past the kept board. */
export function pulledSketchNotes(data, board = { widthIn: P.widthIn, heightIn: P.heightIn }) {
  const notes = [];
  const skipped = counted(data.skipped);
  if (skipped.length) notes.push(`Not imported (not supported yet): ${skipped.join(', ')}.`);
  const failed = counted(data.failed);
  if (failed.length) notes.push(`Could not be read: ${failed.join(', ')}.`);
  const b = data.bounds;
  if (data.sizeSource !== 'fusion' && b && (b.x0 < -1e-3 || b.y0 < -1e-3 || b.x1 > board.widthIn + 1e-3 || b.y1 > board.heightIn + 1e-3)) {
    const w = (b.x1 - b.x0).toFixed(2), h = (b.y1 - b.y0).toFixed(2);
    notes.push(`The sketch spans ${w} x ${h} in, past the ${board.widthIn} x ${board.heightIn} in board -- the board size was kept (this board declares none).`);
  }
  return notes;
}

/** The 'sketch_pulled' reply: a report (toast + status; untagged curves counted, never added), then the
 *  board/layer/frame param changes through the change-list dialog, shown only when there's something to show.
 *  Writes nothing to the project itself -- only Apply does (main/pull-changelist.js applyChangeList). */
export function onSketchPulled(raw) {
  releaseHeldStage(); // the card held since the request (fusion-bridge.js pullSketchFromFusion)
  requestPullAvailability(); // after a pull: ask Fusion again (main/pull-availability.js)
  try {
    const data = JSON.parse(raw || '{}');
    if (!data.ok) {
      const errMsg = data.error || 'Failed to pull sketch from Fusion';
      setFusionStatus(errMsg, 'warn');
      showToast(errMsg, 'warn');
      return;
    }
    // Send-tagged curves (a railId) reshape their own rails on Apply; any other curve is only COUNTED here -- never
    // drawn, never put on a layer (Fred 2026-10-14). Construction lines are not the sketch's geometry.
    const curves = data.curves || [];
    const untagged = curves.filter((c) => c && !c.railId && !c.isConstruction).length;
    const notes = pulledSketchNotes(data);
    if (untagged) notes.unshift(`${untagged} curve${untagged === 1 ? '' : 's'} not made by Send ${untagged === 1 ? 'was' : 'were'} noted, not added.`);
    const editor = window.svgEditor;
    if (!editor) {
      setFusionStatus('Editor not initialized', 'warn');
      return;
    }
    // PULL_MAP's own rows (board size, layer widths, frame settings) -- gated behind the change-list dialog's
    // Apply, Fred's "nothing changes until Apply" rule. "the board follows THIS BOARD's own size only" (never a
    // fallback -- pull-sketch-safe.test.js) still applies: widthIn/heightIn are left out of the diff entirely
    // unless this board's own Fusion parameters declared a size (sizeSource 'fusion').
    const sizedData = data.sizeSource === 'fusion' ? data : { ...data, widthIn: undefined, heightIn: undefined };
    // live Fusion test (seat D 2026-10-16): a bare `.pattern` check isn't enough -- a layer can carry a stale/
    // inherited pattern object with nothing actually drawn from it, and latticeOwnedElementsOnLayer is the already-declared answer to "does
    // this layer actually have real lattice content right now" (export-flow.js's own gate for the same question).
    const layers = (editor._layers || []).filter((l) => l && l.pattern && latticeOwnedElementsOnLayer(editor, l.id, l.pattern).length > 0);
    // the frame as Send sent it: every param at its EFFECTIVE value (the record keeps only overrides -- compared bare,
    // a default read "(none)" and was always a change; live 2026-12-20)
    const frame = framePayload(FRAME_DEFS, getFrameRecord());
    // part 2: the wood frame's sketch shape, fitted back onto the template's own seeded handles -- on the board and
    // frame values Fusion holds (pulledFitBasis), which its frame sketch followed, not the palette's pre-pull ones
    const fitOn = pulledFitBasis(sizedData, { P, frame });
    const frameShape = frame && data.frameShape && Object.keys(data.frameShape).length
      ? fitPulledFrameShape(FRAME_DEFS, fitOn.frame, fitOn.board, data.frameShape) : null;
    const changeList = buildChangeList(sizedData, { P, layers, frame, frameShape, rails: railsSummaryFor(editor, data.curves) });
    const changed = hasChanges(changeList);
    // an all-kept pull opens no dialog: the report itself says so (never a silent no-op)
    const head = changed ? `✓ Pulled from "${data.sketchName}"` : `✓ Nothing changed in Fusion: "${data.sketchName}" matches this board.`;
    setFusionStatus(changed ? `Pulled from "${data.sketchName}" ✓` : 'Nothing changed in Fusion ✓', 'ok');
    showToast([head, ...notes].join(' '), notes.length ? 'warn' : 'ok');
    if (changed) {
      // rails-lock slice: the RAW pulled curves ride along too -- applyChangeList's own rail-position write path
      // (applyPulledRailPositions) matches them by railId, independent of buildChangeList's own rail counts.
      showChangeListDialog(changeList, { onApply: (cl) => applyChangeList(cl, { editor, pulledCurves: data.curves }) });
    }
  } catch (e) {
    fusLog(`sketch_pulled handling failed: ${e.message}`);
    setFusionStatus(`Sketch pull failed: ${e.message}`, 'warn');
  }
}
