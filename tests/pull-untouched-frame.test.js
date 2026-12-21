/**
 * Pull from Fusion on an UNTOUCHED wood frame (live Fusion 2026-12-20, origin/main 282feaaa; .evidence/pull-noise):
 * a fresh 7 x 9 board with the Hourglass frame was sent, only widthIn was changed 7 -> 7.5 in Fusion, and "Get Fusion
 * edits" showed, besides the right Width row, three false lines:
 *   - Wood frame / Frame thickness (none) -> 0.75" and Trim offset (none) -> 0.25": the frame record keeps only
 *     OVERRIDES in `params` (core/frame-record.js), so a default-valued param read as "(none)" and always "changed";
 *   - "the sketch was edited beyond what the frame's handles can express (top_edge, ... arc_shoulder_L)": the shape was
 *     fitted on the palette's OLD 7 in board while Fusion's frame had followed the new 7.5 in width.
 * FAIL-BEFORE: all three lines were in the dialog; and a pull where nothing changed opened that same dialog.
 * The reply is the real one's shape (b-spline-gen.py _handle_pull_sketch, boardParams copied from the live dump); the
 * frame shape Fusion returns is what Send seeded, on the board size (and frame values) Fusion now holds.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/param-manager.js', async (orig) => ({ ...(await orig()), applyParam: vi.fn() }));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { getFrameRecord, setFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameCutProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameSeedGeometry } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-handles.js';
import { onSketchPulled } from '../bspline-frame-builder/b-spline-gen/html/main/pull-sketch.js';
import { setPaintScheduler, releaseHeldStage } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const tpl = FRAME_DEFS.templates.find((t) => t.silhouettePreset === 'hourglass' && t.id === 'template_1');

// the live dump's boardParams (pull-payload.json), the board's width param as Fusion holds it
const boardParamsAt = (widthIn, over = {}) => ({
  seed: 65547.0, boundingboxoffset: 0.25, ck_arc_shoulder_weld: 1.0, ck_arc_hip_weld: 1.0, ck_skel_shoulder_equal: 1.0,
  ck_skel_waist_equal: 1.0, frame_thickness: 0.75, frame_height_offset: -1.0, d33: 0.0, d34: 0.0, dim_width: widthIn,
  dim_height: 9.0, d12: 0.25, d19: 0.75, d21: -1.0, d22: 0.0, d23: 0.0, d24: -1.0, d25: 0.0, d26: 0.0, d27: -1.0,
  d28: 0.0, d29: 0.0, d30: -1.0, d31: 0.0, d32: 0.0, ...over,
});
// Fusion's frame seeds, untouched: what Send seeded for this record on the board/frame Fusion now holds
const seededShape = (widthIn, heightIn, params = {}) => {
  const rec = { ...getFrameRecord(), params: { ...getFrameRecord().params, ...params } };
  const g = frameSeedGeometry(tpl, frameCutProfile(FRAME_DEFS, rec, { widthIn, heightIn }), widthIn, heightIn);
  return Object.fromEntries(Object.entries(g).filter(([, v]) => Array.isArray(v.points)));
};
const reply = (widthIn, { boardOver = {}, shapeParams = {} } = {}) => JSON.stringify({
  ok: true, sketchName: 'T1_3_frame_enclosure', widthIn, heightIn: 9.0, sizeSource: 'fusion',
  curves: [
    { type: 'line', d: 'M 0.25 0.25 L 7.25 0.25', x1: 0.25, y1: 0.25, x2: 7.25, y2: 0.25, isConstruction: false, railId: 'proj_top_edge' },
    { type: 'line', d: 'M 1.0 1.0 L 6.5 1.0', x1: 1.0, y1: 1.0, x2: 6.5, y2: 1.0, isConstruction: false, railId: 'inner_proj_top_edge' },
  ],
  skipped: {}, failed: {}, boardParams: boardParamsAt(widthIn, boardOver),
  frameShape: seededShape(widthIn, 9, shapeParams), frameShapeReport: { frames: 1, asked: 12, found: 12, missing: [], failed: [] }, error: null,
});
const editor = () => ({ _layers: [], _sketchLayer: { children: () => ({ toArray: () => [], forEach: () => {} }) }, pushState: vi.fn(), _notifyChange: vi.fn() });
const overlay = () => document.getElementById('pullChangeListOverlay');

let saved;
beforeEach(() => {
  document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
  saved = { w: P.widthIn, h: P.heightIn, seed: P.seed, frame: P.frame };
  P.widthIn = 7; P.heightIn = 9; P.seed = 65547;
  setFrameRecord({ templateId: tpl.id, seeds: {}, params: {} }); // a fresh Hourglass: every frame param at its default
  vi.clearAllMocks(); setPaintScheduler((cb) => cb());
  window.svgEditor = editor();
});
afterEach(() => {
  P.widthIn = saved.w; P.heightIn = saved.h; P.seed = saved.seed; P.frame = saved.frame;
  window.svgEditor = null; overlay()?.remove(); releaseHeldStage(); setPaintScheduler(null);
});

describe('an untouched frame reports no frame changes', () => {
  it('only widthIn changed in Fusion: the dialog shows Width and nothing for the frame', () => {
    expect(getFrameRecord().params).toEqual({}); // the record holds no override: 0.75 / 0.25 are template defaults
    onSketchPulled(reply(7.5));
    const text = overlay().textContent;
    expect(text).toContain('Width');
    expect(text).toContain('7.00" → 7.50"');
    expect(text).not.toContain('Frame thickness');
    expect(text).not.toContain('Trim offset');
    expect(text).not.toContain('beyond');
    expect(text).not.toContain('shape changed');
    expect(text).not.toContain('Wood frame');
  });

  it('Apply writes only the width (no frame override, no seeds) -- what a real width change always wrote', () => {
    onSketchPulled(reply(7.5));
    const before = JSON.stringify(getFrameRecord());
    overlay().querySelector('.cad-btn-primary').click();
    expect(applyParam.mock.calls).toEqual([['widthIn', 7.5]]); // the height did not change
    expect(JSON.stringify(getFrameRecord())).toBe(before);
  });

  it('a real Trim offset change in Fusion is one row with its real "from", and the shape that followed it is no edit', () => {
    onSketchPulled(reply(7, { boardOver: { boundingboxoffset: 0.5 }, shapeParams: { boundingboxoffset: 0.5 } }));
    const text = overlay().textContent;
    expect(text).toContain('Trim offset');
    expect(text).toContain('0.25" → 0.50"');
    expect(text).not.toContain('Frame thickness');
    expect(text).not.toContain('beyond');
    overlay().querySelector('.cad-btn-primary').click();
    expect(getFrameRecord().params).toEqual({ boundingboxoffset: 0.5 }); // the same override a real change always wrote
    expect(getFrameRecord().seeds).toEqual({});
  });
});

describe('nothing changed in Fusion: said, not an empty dialog', () => {
  it('no dialog; the toast says nothing changed', () => {
    onSketchPulled(reply(7));
    expect(overlay()).toBeNull();
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0][0]).toContain('Nothing changed in Fusion');
  });
});
