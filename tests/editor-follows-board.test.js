/**
 * 2026-10-07 (seat A, measured headless): at phone width the sidebar's board size stays reachable WHILE the editor is
 * open, and the editor used to keep the old board (app-init _resyncEditorToStock returned while #svgEditorModal was
 * open): the outline, the grid, the SVG download's size (672 x 864 on a 9 x 12 board), the Shape Lattice's extent and
 * the bricks' board all stayed 7 x 9. Now an OPEN editor follows IN PLACE (setModelMetrics -- no reload, so undo and
 * selection stay), a closed one reloads as before; then the frame profile, one commit and 'editorBoardResized' (the
 * Brick re-lay follows that: brick-element-laid-key-panel.test.js).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, drawFrameProfile: vi.fn() };
});

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import '../bspline-frame-builder/b-spline-gen/html/main/app-init.js'; // installs the stockSizeChanged handler
import { isDirty, markClean } from '../bspline-frame-builder/b-spline-gen/html/core/dirty.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { drawFrameProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';

// the real editor's surface this path touches (VectorEditor: _draw, _mW/_mH, setModelMetrics, open, _notifyChange)
function editor(w = 7, h = 9) {
  const ed = { _mW: w, _mH: h, _undoStack: ['before'], calls: [], _view: { zoom: 1, cx: w / 2, cy: h / 2 } }; // a fitted view
  ed._draw = { viewbox: vi.fn(() => ed.calls.push('viewbox')) };
  // the real setModelMetrics fits on the OLD frame region (the profile is redrawn after it): modelled as a stale fit
  ed.setModelMetrics = vi.fn((nw, nh) => { ed._mW = nw; ed._mH = nh; ed._view = { zoom: 1.4, cx: 3.5, cy: 4.5 }; ed.calls.push('metrics'); });
  ed.fitView = vi.fn(() => { ed._view = { zoom: 1, cx: ed._mW / 2, cy: ed._mH / 2 }; ed.calls.push('fit'); });
  ed.open = vi.fn((svg, nw, nh) => { ed._mW = nw; ed._mH = nh; ed._undoStack = []; ed.calls.push('open'); });
  ed._notifyChange = vi.fn((kind) => ed.calls.push(`notify:${kind}`));
  return ed;
}
let saved;
beforeEach(() => {
  saved = { w: P.widthIn, h: P.heightIn, svg: P.editorSvg };
  document.body.innerHTML = '<div id="svgEditorModal" style="display:none"></div>';
  vi.useFakeTimers();
});
afterEach(() => {
  P.widthIn = saved.w; P.heightIn = saved.h; P.editorSvg = saved.svg;
  window.svgEditor = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

function boardChange(w, h) {
  P.widthIn = w; P.heightIn = h;
  document.dispatchEvent(new CustomEvent('stockSizeChanged'));
  vi.advanceTimersByTime(400);
}

describe('the editor follows a board change', () => {
  it('OPEN editor (phone): follows in place -- the new board, no reload (undo kept), the frame profile, one commit', () => {
    const ed = window.svgEditor = editor();
    document.getElementById('svgEditorModal').style.display = 'flex';
    const resized = [];
    document.addEventListener('editorBoardResized', (e) => resized.push(e.detail), { once: true });
    boardChange(9, 12);
    expect(ed.setModelMetrics).toHaveBeenCalledWith(9, 12);
    expect(ed.open).not.toHaveBeenCalled();
    expect(ed._undoStack).toEqual(['before']);
    expect([ed._mW, ed._mH]).toEqual([9, 12]);
    expect(drawFrameProfile).toHaveBeenCalledWith(ed);
    // the whole new board in view, fitted AFTER the frame profile is redrawn (the stale fit is replaced)
    expect(ed.calls).toEqual(['metrics', 'fit', 'notify:commit']);
    expect(drawFrameProfile.mock.invocationCallOrder[0]).toBeLessThan(ed.fitView.mock.invocationCallOrder[0]);
    expect(ed._view).toEqual({ zoom: 1, cx: 4.5, cy: 6 });
    expect(resized).toEqual([{ w: 9, h: 12, editorOpen: true }]);
  });

  it('OPEN editor the user had zoomed / panned: their view stays (not refitted)', () => {
    const ed = window.svgEditor = editor();
    ed._view = { zoom: 2.5, cx: 2, cy: 3 };
    document.getElementById('svgEditorModal').style.display = 'flex';
    boardChange(9, 12);
    expect(ed.fitView).not.toHaveBeenCalled();
    expect(ed._view).toEqual({ zoom: 2.5, cx: 2, cy: 3 });
    expect(ed._draw.viewbox).toHaveBeenCalled(); // re-applied on the new board
  });

  it('closed editor: reloads at the new board as before, then the same follow-ups', () => {
    const ed = window.svgEditor = editor();
    P.editorSvg = '<svg/>';
    const resized = [];
    document.addEventListener('editorBoardResized', (e) => resized.push(e.detail), { once: true });
    boardChange(9, 12);
    expect(ed.open).toHaveBeenCalledWith(expect.any(String), 9, 12);
    expect(ed.setModelMetrics).not.toHaveBeenCalled();
    expect(resized).toEqual([{ w: 9, h: 12, editorOpen: false }]);
  });

  it('nothing to do when the editor already has the board (a loaded board whose editor size matches is untouched)', () => {
    const ed = window.svgEditor = editor(9, 12);
    boardChange(9, 12);
    expect(ed.calls).toEqual([]);
    const ed2 = window.svgEditor = editor(9, 12);
    P.editorSvg = '<svg/>';
    boardChange(9, 12);
    expect(ed2.calls).toEqual([]);
    expect([P.widthIn, P.heightIn]).toEqual([9, 12]); // the board is never resized by the sync
  });

  // 2026-12-26 (measured): a FRESH board resized from the sidebar, the editor never opened (no P.editorSvg), kept the editor at
  // the old size; '+ Brick' then laid on the old outline
  it('closed editor with NO drawing (fresh board, never opened): follows the board too, in place, no reload', () => {
    const ed = window.svgEditor = editor(7, 9);
    P.editorSvg = '';
    const resized = [];
    document.addEventListener('editorBoardResized', (e) => resized.push(e.detail), { once: true });
    boardChange(4, 6);
    expect([ed._mW, ed._mH]).toEqual([4, 6]);
    expect(ed.setModelMetrics).toHaveBeenCalledWith(4, 6);
    expect(ed.open).not.toHaveBeenCalled(); // nothing to reload
    expect(ed.fitView).not.toHaveBeenCalled(); // hidden view
    expect(drawFrameProfile).toHaveBeenCalledWith(ed);
    expect(resized).toEqual([{ w: 4, h: 6, editorOpen: false }]);
    expect([P.widthIn, P.heightIn]).toEqual([4, 6]);
  });

  // rule 3 pin (advisor check, 2026-12-26; measured in the app: tools/repro/load_saved_board_probe.mjs -- a saved 4x6 board with no
  // drawing loads with editorSvg '' and a clean flag, a saved 5x8 brick board byte-identical, carve hashes equal to the old code):
  // LOADING writes P with no stockSizeChanged (loadLastSession; applyParam skips it while AppState.isInitializing), so the sync
  // never runs and never commits on a load
  it('a load (no stockSizeChanged): an absent-editorSvg 4x6 board keeps editorSvg unchanged and is not dirty', () => {
    markClean();
    const ed = window.svgEditor = editor(7, 9);
    P.editorSvg = '';
    P.widthIn = 4; P.heightIn = 6; // what loadLastSession does: P written, no event
    vi.advanceTimersByTime(1000);
    expect(ed.calls).toEqual([]);
    expect(P.editorSvg).toBe('');
    expect(isDirty()).toBe(false);
    // while an applyParam during init (AppState.isInitializing) stays silent too
    AppState.isInitializing = true;
    const seen = vi.fn();
    document.addEventListener('stockSizeChanged', seen);
    applyParam('widthIn', 5, { rebuild: false });
    document.removeEventListener('stockSizeChanged', seen);
    AppState.isInitializing = false;
    expect(seen).not.toHaveBeenCalled();
  });
});
