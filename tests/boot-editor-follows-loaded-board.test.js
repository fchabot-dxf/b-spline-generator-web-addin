/**
 * 2026-12-26 (advisor follow-up to the stale-editor-size fix): a LOADED board with no drawing (4 x 6, editorSvg absent) left the
 * editor model at its 7 x 9 default -- the boot only opened the editor when a drawing was saved -- so '+ Brick' / the Wall
 * lay (editor-brick-tool boardPolygon reads editor._mW/_mH) laid on 7 x 9. The boot now runs the SAME resync as a size
 * change, in its silent mode: the model takes the board size in memory; no commit, no P.editorSvg write, no dirty flag, no
 * 'editorBoardResized'. (Wiring test, the boot-restore-one-build.test.js precedent: the editor is a stand-in with the
 * real surface this path touches.)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({
  rebuild: vi.fn(async () => {}), whenRebuildIdle: vi.fn(async () => {}), scheduleRebuild: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  refreshAllStampMasks: vi.fn(async () => {}), updateStampMasks: vi.fn(async () => true),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), drawFrameProfile: vi.fn() }));
const edLog = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/index.js', () => ({
  VectorEditor: class {
    constructor() { this._mW = 7; this._mH = 9; this._draw = {}; this._view = null; }
    initEditor() {}
    open() { edLog.push('open'); }
    setModelMetrics(w, h) { this._mW = w; this._mH = h; edLog.push('metrics'); }
    fitView() { edLog.push('fit'); }
    _notifyChange(k) { edLog.push(`notify:${k}`); }
  },
}));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { isDirty, markClean } from '../bspline-frame-builder/b-spline-gen/html/core/dirty.js';
import { initApp, initSvgEditor } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('a loaded board with no drawing: the editor model follows the board in memory only', () => {
  beforeEach(() => { edLog.length = 0; window.svgEditor = undefined; markClean(); });

  it('a saved absent-editorSvg 4x6 board: editor _mW/_mH = 4x6 after boot; editorSvg unchanged, not dirty, nothing committed', async () => {
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: { widthIn: 4, heightIn: 6, editorSvg: '' }, dirty: false }));
    P.editorSvg = '';
    initApp(null, () => {});
    initSvgEditor(null);
    for (let i = 0; i < 5; i++) await flush();
    expect([P.widthIn, P.heightIn]).toEqual([4, 6]); // the board is never resized
    expect([window.svgEditor._mW, window.svgEditor._mH]).toEqual([4, 6]);
    expect(edLog).not.toContain('notify:commit');
    expect(edLog).not.toContain('open');
    expect(P.editorSvg).toBe('');
    expect(isDirty()).toBe(false);
  });
});
