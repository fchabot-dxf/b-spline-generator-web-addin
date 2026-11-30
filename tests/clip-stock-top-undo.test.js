/**
 * STOCK DIMENSIONS > Flatten above the stock top (Fred 2026-11-30, core/clip-stock-top.js): a tick is one global undo step
 * through the generic binder (core/ui-utils.js bind: 'change' -> scheduleUndoSnapshot), and the main screen's Undo / Redo
 * put P.clipToStockTop AND the checkbox back (main/snapshot-manager.js applySnapshot -> syncUItoParam). applySnapshot's
 * heavy siblings are mocked exactly as tests/texture-relief-undo.test.js does; state.js, history.js and ui-utils.js stay
 * real, on the palette's own markup.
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
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { P, updateP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { startHistoryAt, unifiedUndo, unifiedRedo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');

describe('Flatten above the stock top: Undo / Redo', () => {
  const saved = { ...P };
  afterEach(() => { vi.useRealTimers(); for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; window.svgEditor = null; });

  it('tick on (one step), Undo -> off (P and the checkbox), Redo -> on again', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = BODY;
    window.svgEditor = null;
    P.clipToStockTop = false;
    startHistoryAt('Loaded project');
    bind('clipToStockTop', 'checkbox', (v) => updateP('clipToStockTop', v));
    const cb = document.getElementById('clipToStockTop');
    cb.checked = true;
    cb.dispatchEvent(new Event('input'));
    cb.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(1000); // the undo coalesce window
    expect(P.clipToStockTop).toBe(true);
    expect(globalHistoryLog.length).toBe(2);
    let pending = null;
    const undo = (snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); };
    unifiedUndo(undo); await pending;
    expect(P.clipToStockTop).toBe(false);
    expect(cb.checked).toBe(false);
    unifiedRedo(undo); await pending;
    expect(P.clipToStockTop).toBe(true);
    expect(cb.checked).toBe(true);
  });
});
