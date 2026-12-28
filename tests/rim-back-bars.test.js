/**
 * Fred 2026-12-28 (Main app, Thicken > Back = Rim with the Wood frame's bars ON: the bars sit on the rim's band, zigzag where
 * they meet): picking Rim TURNS THE BARS OFF -- only on the user's own pick of Rim (never a load, an undo, the session
 * restore: saved boards must not change), as ONE undo step with the Back change, with a toast "Bars turned off for Rim".
 * The user can turn the bars back on. Declared: main/back-flat-ui.js BACK_MODE_PICKS (read by main/param-manager.js
 * applyParam, the one path every control's pick takes).
 * Measured on the way: an Undo of Bars Off never turned the bars back on (the restore MERGED the earlier record, whose
 * `bars` is absent = on) -- a restore now replaces the record (core/frame-record.js setFrameRecord opts.restored).
 * On the palette's own markup; applySnapshot's heavy siblings mocked as tests/filter-shared-settings.test.js does.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn(), sculptClear: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { AppState } from '../bspline-frame-builder/b-spline-gen/html/main/app-state.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { takeSnapshot, unifiedUndo, unifiedRedo, globalHistoryLog, globalRedoLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { getFrameRecord, setFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameBarsOn } from '../bspline-frame-builder/b-spline-gen/html/core/frame-bars.js';
import { editFrameNow, undoFrame } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
import * as BACK_UI from '../bspline-frame-builder/b-spline-gen/html/main/back-flat-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** A hand picking a Back in the Thicken line's select (the 'change' bindControls' bind() commits on). */
const pick = (v) => { const s = $('backMode'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
const toastText = () => ($('cpmToastHost')?.textContent || '');
const barsOn = () => frameBarsOn(getFrameRecord());
const undoOnce = async () => { let pending = null; unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); }); await pending; };
const redoOnce = async () => { let pending = null; unifiedRedo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); }); await pending; };

describe('picking Back = Rim turns the Wood frame bars off (one undo step, a toast; never on a load / undo)', () => {
  const saved = JSON.parse(JSON.stringify(P));
  beforeEach(async () => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    Object.assign(AppState, { isInitializing: false, lastNx: 10, lastNz: 10 });
    bind('backMode', 'select', (v) => applyParam('backMode', v)); // main/ui-bindings.js bindControls' own wiring
    P.backMode = 'shell'; P.thickenEnabled = true;
    setFrameRecord({ templateId: 'template_10' }); // a frame, bars on (absent = on)
    await settle(450); // a previous test's coalesced undo step has fired
    globalHistoryLog.length = 0; globalRedoLog.length = 0;
    takeSnapshot('Initial');
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  it('declared: BACK_MODE_PICKS.rim turns the bars off, with its toast', () => {
    expect(BACK_UI.BACK_MODE_PICKS?.rim?.frame).toEqual({ bars: false });
    expect(BACK_UI.BACK_MODE_PICKS.rim.toast).toBe('Bars turned off for Rim');
  });

  it('a pick of Rim: Back = Rim, the bars off, the toast shown -- and ONE Undo puts back both (Redo re-applies both)', async () => {
    expect(barsOn()).toBe(true);
    pick('rim');
    await settle(60); // the frame edit paints the 'frame' stage first
    expect(P.backMode).toBe('rim');
    expect(barsOn()).toBe(false);
    expect(toastText()).toContain('Bars turned off for Rim');
    await settle(450); // the select's own coalesced commit has fired
    await undoOnce();
    expect(P.backMode).toBe('shell');
    expect(barsOn()).toBe(true);
    await redoOnce();
    expect(P.backMode).toBe('rim');
    expect(barsOn()).toBe(false);
  });

  it('the user can turn the bars back on afterwards: Rim stays, the bars stay on', async () => {
    pick('rim');
    await settle(450);
    setFrameRecord({ bars: true });
    expect(P.backMode).toBe('rim');
    expect(barsOn()).toBe(true);
  });

  it('bars already off, or no frame: the pick changes nothing else and shows no toast', async () => {
    setFrameRecord({ bars: false });
    pick('rim');
    await settle(60);
    expect(barsOn()).toBe(false);
    expect(toastText()).not.toContain('Bars turned off for Rim');
  });

  it('loading a saved Rim board with the bars ON keeps them on (saved boards never change)', async () => {
    const board = { ...JSON.parse(JSON.stringify(P)), backMode: 'shell', frame: { templateId: 'template_10' } };
    const rimBoard = { ...board, backMode: 'rim' };
    await applySnapshot({ P: rimBoard }, null, { source: 'load' });
    await settle(60);
    expect(P.backMode).toBe('rim');
    expect(barsOn()).toBe(true);
    expect(toastText()).not.toContain('Bars turned off for Rim');
  });

  it('the Bars switch itself: Off, then Undo (main and the Frame tab\'s) turns the bars back on -- a restore puts back the WHOLE record', async () => {
    editFrameNow({ bars: false }, 'Bars: Off'); // frame-panel.js FRAME_RECORD_SWITCHES' own write
    expect(barsOn()).toBe(false);
    await undoOnce();
    expect(barsOn()).toBe(true);
    editFrameNow({ bars: false }, 'Bars: Off');
    expect(undoFrame()).toBe(true);
    expect(barsOn()).toBe(true);
  });

  it('an undo back onto a Rim step with the bars on keeps them on (only a pick turns them off)', async () => {
    // a Rim board whose user turned the bars back on, then changed something else: undoing that change lands on Rim, bars on
    pick('rim'); await settle(450);
    setFrameRecord({ bars: true });
    applyParam('rimWidthIn', 1); takeSnapshot('rimWidthIn');
    await undoOnce();
    expect(P.backMode).toBe('rim');
    expect(barsOn()).toBe(true);
  });
});
