/**
 * Board size "Scale to fit" through the REAL size inputs (main/board-scale.js applyBoardSize behind the generic binder,
 * core/ui-utils.js bind: 'input' applies, 'change' schedules the coalesced undo step): 7 x 9 -> 4 x 6 typed as two edits
 * scales the content ONCE by 4/7, centred; Keep sizes (a saved board's) moves nothing; one main-screen Undo puts the size, the
 * Mesh / Pixel records AND the drawing (a declared restore) back. Heavy siblings mocked as tests/clip-stock-top-undo.test.js.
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
import { startHistoryAt, unifiedUndo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { resyncEditorToBoardNow } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 9" preserveAspectRatio="none"><path data-layer="3" d="M 3.5 4.5 L 5 4.5" stroke-width="0.5"/></svg>';
const S = 4 / 7;

function setup(mode, applyDelayMs = 0) {
  vi.useFakeTimers();
  document.body.innerHTML = BODY;
  window.svgEditor = null;
  Object.assign(P, { widthIn: 7, heightIn: 9, boardResizeMode: mode, boardScaleRef: null, editorSvg: SVG,
    stlLayers: [{ id: 'm', position: { x: 1.4, y: -2.1, z: 0 }, scale: 0.5, zScale: 1, unitIn: 1 }],
    heightLayers: [{ id: 'h', position: { x: -1, y: 2 }, sizeIn: { w: 3, h: 2 }, rotation: 0 }] });
  startHistoryAt('Loaded project');
  // applyDelayMs: the app's size apply waits for the loading card's paint (ui-bindings.js PARAM_STAGES), so a stepper
  // tap's commit ('change') reaches the history BEFORE its apply has run
  for (const id of ['widthIn', 'heightIn']) bind(id, 'number', (v) => (applyDelayMs ? setTimeout(() => applyBoardSize(id, v), applyDelayMs) : applyBoardSize(id, v)));
  bindBoardScale({});
}
const keystroke = (id, v) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input')); };
const commit = (id) => document.getElementById(id).dispatchEvent(new Event('change'));
const labels = () => globalHistoryLog.map((s) => s.label);
const type = (id, v) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };

describe('the size control: Scale to fit', () => {
  const saved = { ...P };
  afterEach(() => { vi.useRealTimers(); for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; window.svgEditor = null; });

  it('the choice is on the STOCK DIMENSIONS panel, Keep sizes picked on a board saved on it', () => {
    setup('keep');
    const group = document.querySelector('.panel-stock #boardResizeModeGroup');
    expect([...group.querySelectorAll('button')].map((b) => b.dataset.value)).toEqual(['keep', 'fit']);
    expect(group.querySelector('[data-value="keep"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('Keep sizes: 7 x 9 -> 4 x 6 moves nothing (as always)', () => {
    setup('keep');
    type('widthIn', 4); type('heightIn', 6);
    expect([P.widthIn, P.heightIn]).toEqual([4, 6]);
    expect(P.stlLayers[0].position).toEqual({ x: 1.4, y: -2.1, z: 0 });
    expect(P.editorSvg).toBe(SVG);
  });

  it('Scale to fit: width then height = ONE 4/7 scale, centred; one Undo puts the board and the drawing back', async () => {
    setup('fit');
    type('widthIn', 4);
    type('heightIn', 6);
    vi.advanceTimersByTime(1000); // the undo coalesce window
    expect([P.widthIn, P.heightIn]).toEqual([4, 6]);
    expect(P.stlLayers[0].position.x).toBeCloseTo(1.4 * S, 9);
    expect(P.stlLayers[0].scale).toBeCloseTo(0.5 * S, 9);
    expect(P.stlLayers[0].zScale).toBeCloseTo(1 / S, 9);
    expect(P.heightLayers[0].sizeIn.w).toBeCloseTo(3 * S, 9);
    expect(P.editorSvg).toMatch(/viewBox="0 0 4 6"/);
    expect(P.editorSvg).toMatch(/d="M 2 3 L /); // the old centre is the new centre
    expect(globalHistoryLog.length).toBe(2); // the baseline + ONE step
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect([P.widthIn, P.heightIn]).toEqual([7, 9]);
    expect(P.stlLayers[0].position.x).toBeCloseTo(1.4, 9);
    expect(P.heightLayers[0].sizeIn).toEqual({ w: 3, h: 2 });
    expect(P.editorSvg).toBe(SVG);
    expect(P.boardScaleRef).toBe(null);
  });

  it('a commit (blur) long after the keystroke is still ONE step, and it carries the drawing', async () => {
    setup('fit');
    keystroke('widthIn', 4);
    vi.advanceTimersByTime(1000); // the field still focused, well past the coalesce window
    commit('widthIn');
    vi.advanceTimersByTime(1000);
    expect(labels()).toEqual(['Loaded project', 'Board size (scale to fit)']);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.widthIn).toBe(7);
    expect(P.editorSvg).toBe(SVG);
  });

  it('a stepper tap (its commit before its apply) is ONE step, and it carries the drawing', async () => {
    setup('fit', 50);
    keystroke('widthIn', 4); commit('widthIn');
    vi.advanceTimersByTime(1000);
    expect(P.widthIn).toBe(4);
    expect(labels()).toEqual(['Loaded project', 'Board size (scale to fit)']);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.widthIn).toBe(7);
    expect(P.editorSvg).toBe(SVG);
  });

  it('the editor takes the scaled drawing AT ONCE, before the frame re-lay (350 ms) could lay on its old one', async () => {
    setup('fit');
    resyncEditorToBoardNow.mockClear();
    let seen = null;
    resyncEditorToBoardNow.mockImplementation(() => { seen = { svg: P.editorSvg, w: P.widthIn, h: P.heightIn }; });
    keystroke('widthIn', 4);
    await vi.dynamicImportSettled(); // the lazy imports settle -- no (fake) timer has run, so no re-lay could have
    expect(resyncEditorToBoardNow).toHaveBeenCalledTimes(1);
    expect(seen.w).toBe(4);
    expect(seen.svg).toMatch(/viewBox="0 0 4 9"/);
    resyncEditorToBoardNow.mockReset();
  });
});
