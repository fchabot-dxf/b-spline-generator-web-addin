/**
 * Board-scale AUDIT (Fred 2026-12-30: "Verify that the scale after resizing boards works correctly, in detail") --
 * the size edit made WHILE THE 2D EDITOR IS OPEN, then Apply, then the main screen's Undo.
 *
 * Measured live (tools/repro/board_scale_audit.mjs, case 'editor', .evidence/board-scale-audit/fred_facts.json): Fred's
 * board at 3.5 x 4.5, editor open, width typed 1.75 (Scale to fit), Apply, one Undo -> the board stayed 1.75 x 4.5 with
 * every size, joint and the frame at x0.25 (boardScaleRef s 0.25), while the drawing and the laid bricks came back as
 * they were at 3.5 wide (star centre x 1.75 = on the right edge of a 1.75-wide board). A mixed board.
 *
 * Why: main/board-scale.js applyBoardSize takes no step while the editor is open (_burst = null), and the editor's
 * Apply (main/app-init.js ~1485-1492) takes its baseline 'Before 2D edits' from the board AS IT IS NOW (already
 * scaled) and a '2D Edits' step whose only restore is the drawing as it was when the editor opened (unscaled).
 * Undoing that step = the scaled board + the unscaled drawing.
 *
 * Apply itself lives in app-init.js (mocked here as in tests/board-scale-undo.test.js); its two history calls are
 * replayed below with the real core/history.js functions, in the same order and with the same arguments.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
  resyncEditorToBoardNow: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { applyBoardSize, bindBoardScale } from '../bspline-frame-builder/b-spline-gen/html/main/board-scale.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { startHistoryAt, unifiedUndo, ensureUndoBaseline, takeSnapshot } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 9" preserveAspectRatio="none"><path data-layer="3" d="M 3.5 4.5 L 5 4.5" stroke-width="0.5"/></svg>';
const viewBoxOf = (svg) => (String(svg).match(/viewBox="([^"]*)"/) || [])[1];

describe('Scale to fit inside the open 2D editor, then Apply, then the main Undo', () => {
  const saved = { ...P };
  afterEach(() => { vi.useRealTimers(); for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; window.svgEditor = null; });

  it('one Undo after Apply never leaves a mixed board (the drawing at the old size on the new board)', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = BODY;
    window.svgEditor = null;
    Object.assign(P, { widthIn: 7, heightIn: 9, boardResizeMode: 'fit', boardScaleRef: null, editorSvg: SVG, stlLayers: [], heightLayers: [] });
    startHistoryAt('Loaded project');
    for (const id of ['widthIn', 'heightIn']) bind(id, 'number', (v) => applyBoardSize(id, v));
    bindBoardScale({});

    // the editor opens: Apply will compare against the drawing it holds now (app-init SvgEditorSnapshot.editorSvg)
    const modal = document.getElementById('svgEditorModal');
    modal.style.display = 'flex';
    const svgWhenOpened = P.editorSvg;

    // the size typed in the sidebar while the editor is open (the real input: 'input' applies, 'change' commits)
    const w = document.getElementById('widthIn');
    w.value = '3.5'; w.dispatchEvent(new Event('input')); w.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(1000);
    expect(P.widthIn).toBe(3.5);
    expect(viewBoxOf(P.editorSvg)).toBe('0 0 3.5 9'); // the drawing scaled with it (as measured live)

    // Apply (main/app-init.js ~1485-1492): the baseline, then the '2D Edits' step carrying the drawing as opened
    modal.style.display = 'none';
    const applied = P.editorSvg;
    if (svgWhenOpened !== applied) ensureUndoBaseline('Before 2D edits');
    takeSnapshot('2D Edits', { restore: { editorSvg: { before: svgWhenOpened, after: applied } } });

    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;

    // the board and its drawing agree: both back to 7 x 9 (the board before the edit)
    expect({ widthIn: P.widthIn, drawingViewBox: viewBoxOf(P.editorSvg) }).toEqual({ widthIn: 7, drawingViewBox: '0 0 7 9' });
  });
});
