/**
 * F35 item 10 follow-up (Fred): an 'auto'-committed brick slider regenerates on RELEASE, not every
 * drag tick -- with a throttled (~10/sec), 2D-only live preview while dragging, falling back to a
 * cheap outline-only draw once a preview tick measures slow. brick-panel.js's own shared mechanism
 * (bindSlider + BRICK_COMMIT.auto -> _scheduleLivePreview/generateBricks), declared once.
 * Fred (2026-10-04): the editor's own Brick-tab sliders are 'generate' bindings now (no preview, no
 * regen -- see brick-discrete-controls-regen.test.js); 'auto' is the main sidebar's quick settings,
 * so these tests bind a fixture slider pair with commit 'auto' (#autoSlider/#autoNumber).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P, saveLastSession, sessionSavePending, flushSessionSave } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/state.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, saveLastSession: vi.fn((...a) => actual.saveLastSession(...a)) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
});

import { initBrickPanel, bindSlider, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, runBricksPreview, runBricksOutlinePreview } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

const FIXTURE = `
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div>
  <div id="brickPatternList"></div>
  <div id="brickFrameBandPatternList"></div>
  <button id="brickSetRed"></button>
  <button id="brickSetWhite"></button>
  <div id="brickSizePresetList"></div>
  <input id="brickSizeSlider" type="range" min="0" max="1000" step="1" value="226"><input id="brickSize" type="number" value="0.75">
  <input id="brickGroutWidth"><input id="brickGroutDepth">
  <button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <button id="brickBtnReliefRaised"></button><button id="brickBtnReliefCarved"></button>
  <input id="brickReliefHeightSlider" type="range"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
  <input id="autoSlider" type="range" min="0" max="20" step="0.01"><input id="autoNumber" type="number">
`;

/** editor-session.test.js's own controllable rAF mock (same convention): requestAnimationFrame
 *  records the callback instead of scheduling a real frame -- nothing fires until runPending(). */
function mockRaf() {
  let nextId = 1;
  const scheduled = new Map();
  return {
    raf: (cb) => { const id = nextId++; scheduled.set(id, cb); return id; },
    caf: (id) => { scheduled.delete(id); },
    runPending: () => { const cbs = [...scheduled.values()]; scheduled.clear(); cbs.forEach((cb) => cb()); },
    pendingCount: () => scheduled.size,
  };
}

const $ = (id) => document.getElementById(id);
const setAndFire = (id, value, eventType) => { $(id).value = String(value); $(id).dispatchEvent(new Event(eventType)); };

// brick-panel.js's own drag state (_liveFrame/_lastLiveAt/_dragSlow) is module-private, persisting
// across every test in this file -- there's no reset hook, and there should not be one added just
// for tests (surgical change). So `t` gets a large, ever-increasing per-test BASE jump (always well
// past whatever _lastLiveAt the PREVIOUS test left behind, clearing the throttle gate on this
// test's very first check) while performance.now() itself does NOT auto-advance on repeated reads
// (t0 and the end-of-call read land on the SAME value unless a test, or a mocked runBricksPreview,
// explicitly advances `t` to simulate real work -- see the slow-fallback test below).
let root, raf, t;
let _timeBase = 0;
beforeEach(() => {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  // frameContext's own module-level provider is unregistered in this test file -> resolveFrameGeom(editor)
  // returns null for ANY editor here, regardless of its own shape. setMode is a no-op stub purely so
  // selecting the Brush tool (one test below) doesn't throw -- this file never arms Brush drawing itself.
  window.svgEditor = { setMode: () => {} };
  P.brickSettings.brickLengthIn = 1;
  // A bigger step than afterEach's own drain advance below, so this test's starting `t` never lands
  // exactly on (or before) the `_lastLiveAt` the PREVIOUS test's drain just set.
  _timeBase += 10_000_000;
  t = _timeBase;
  vi.spyOn(performance, 'now').mockImplementation(() => t);
  raf = mockRaf();
  vi.stubGlobal('requestAnimationFrame', raf.raf);
  vi.stubGlobal('cancelAnimationFrame', raf.caf);
  initBrickPanel();
  bindSlider('autoSlider', 'autoNumber', 'brickLengthIn', parseFloat, 'auto');
  selectBrickRegion('wall'); // Wall tool active for most of these tests
  vi.clearAllMocks(); // the setup click above itself calls the mocked runBricks once -- don't count it
});
afterEach(() => {
  // drain any frame this test left pending, so _liveFrame is back to null for the next test's fresh
  // raf mock; advance `t` first so THIS drain's own gate-check is guaranteed to pass (never re-arms).
  t += 1_000_000;
  raf.runPending();
  root.remove(); window.svgEditor = null; vi.unstubAllGlobals();
});

describe('Brick slider timing: live preview while dragging, full commit on release', () => {
  // #autoNumber/#autoSlider: a plain bindSlider pair on brickLengthIn with commit 'auto' (see header),
  // so assertions stay in plain, readable inches.
  it('dragging (input) never calls the full commit; it schedules exactly one live-preview frame', () => {
    setAndFire('autoNumber', 1.2, 'input');
    expect(runBricks).not.toHaveBeenCalled();
    expect(raf.pendingCount()).toBe(1);
    expect(runBricksPreview).not.toHaveBeenCalled(); // not until the frame actually runs
  });

  it('once the rAF frame elapses, the live preview runs with the CURRENT P.brickSettings', () => {
    setAndFire('autoNumber', 1.4, 'input');
    raf.runPending();
    expect(runBricksPreview).toHaveBeenCalledTimes(1);
    expect(P.brickSettings.brickLengthIn).toBe(1.4);
    expect(runBricksOutlinePreview).not.toHaveBeenCalled();
  });

  it('several raw ticks before the frame fires collapse into ONE preview call, using the LATEST value (latest wins)', () => {
    setAndFire('autoNumber', 1.1, 'input');
    setAndFire('autoNumber', 1.2, 'input');
    setAndFire('autoNumber', 1.3, 'input');
    expect(raf.pendingCount()).toBe(1); // the 2nd/3rd ticks saw a frame already queued, no new one scheduled
    raf.runPending();
    expect(runBricksPreview).toHaveBeenCalledTimes(1);
    expect(P.brickSettings.brickLengthIn).toBe(1.3);
  });

  it('release ("change") cancels any pending live frame and commits via the full runBricks exactly once', () => {
    setAndFire('autoNumber', 1.5, 'input');
    expect(raf.pendingCount()).toBe(1);
    setAndFire('autoNumber', 1.5, 'change');
    expect(raf.pendingCount()).toBe(0); // the pending live frame was cancelled, not left to also fire
    expect(runBricks).toHaveBeenCalledTimes(1);
    raf.runPending(); // even if something were still queued, nothing further should fire
    expect(runBricksPreview).not.toHaveBeenCalled();
  });

  // bricks-speed 2026-12-28 (phone CPU x4, the Bricks card's Height: the release froze 51-72 ms before its 'bricks' card --
  // the drag's last live preview, still queued, laid in the frame before the card's second frame): the release drops it
  // at once, before the card's paint, not only when the staged lay finally runs
  it('release drops the queued live preview BEFORE the staged lay\'s card paints (no preview lay ahead of the card)', async () => {
    const { setPaintScheduler } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    try {
      setAndFire('autoNumber', 1.5, 'input');
      expect(raf.pendingCount()).toBe(1); // the live preview's frame
      setAndFire('autoNumber', 1.5, 'change');
      expect(paint).not.toBe(null); // the staged lay waits for its card's paint
      expect(raf.pendingCount()).toBe(0); // ... and the preview frame is already gone
      raf.runPending();
      expect(runBricksPreview).not.toHaveBeenCalled();
      const p = paint; paint = null; p();
      expect(runBricks).toHaveBeenCalledTimes(1);
    } finally { setPaintScheduler((cb) => cb()); if (paint) paint(); } // a failure never leaves the lay queued for the next test
  });

  // bricks-speed 2026-12-28 (the same Height row: the input tick's session save, 10-60 ms at CPU x4, ran before the card): a
  // drag / typing tick saves nothing; the release saves, inside its staged lay (as BRICK_COMMIT.surface since 2026-10-11)
  it('a drag tick saves no session; the release does (once)', () => {
    saveLastSession.mockClear();
    setAndFire('autoNumber', 1.25, 'input');
    setAndFire('autoNumber', 1.3, 'input');
    expect(saveLastSession).not.toHaveBeenCalled();
    setAndFire('autoNumber', 1.3, 'change');
    expect(saveLastSession).toHaveBeenCalledTimes(1);
  });

  // review B3 (2026-12-28): the tick no longer saved anything, so a drag / typing that never released (pointercancel, an app
  // switch before the release) was lost -- flushSessionSave on hide writes only a PENDING save. The tick schedules one.
  it('a drag tick leaves a session save pending (a trailing timer, not a save in the tap); the release takes it', () => {
    saveLastSession.mockClear();
    setAndFire('autoNumber', 1.35, 'input');
    expect(saveLastSession).not.toHaveBeenCalled(); // nothing written in the tap
    expect(sessionSavePending()).toBe(true); // ... but an app switch now (flushSessionSave) writes it
    setAndFire('autoNumber', 1.35, 'change');
    expect(sessionSavePending()).toBe(false); // the release saved (and dropped the timer)
    flushSessionSave();
  });

  it('a slider drag with no prior release still calls runBricks on its own first "change"', () => {
    setAndFire('autoSlider', 0.2, 'change');
    expect(runBricks).toHaveBeenCalledTimes(1);
  });

  it('while Brush is the active tool, dragging never calls the live preview at all (nothing to preview -- frozen per-element settings)', () => {
    document.getElementById('brickTool_brush').click();
    setAndFire('autoNumber', 1.6, 'input');
    raf.runPending();
    expect(runBricksPreview).not.toHaveBeenCalled();
    expect(runBricksOutlinePreview).not.toHaveBeenCalled();
    setAndFire('autoNumber', 1.6, 'change');
    expect(runBricks).not.toHaveBeenCalled();
  });

  // F35 item 66 inverts this: with NO frame template the bands follow the board rectangle (it is a usable contour now),
  // so the Frame tool previews while dragging and lays on release like the Wall
  it('Frame tool with no frame template (item 66): the bands follow the board rectangle -- live preview + a lay on release', () => {
    window.svgEditor._mW = 7; window.svgEditor._mH = 9; // a real editor always has its board size
    selectBrickRegion('frame');
    vi.clearAllMocks();
    setAndFire('autoNumber', 1.6, 'input');
    raf.runPending();
    expect(runBricksPreview).toHaveBeenCalled();
    setAndFire('autoNumber', 1.7, 'change');
    expect(runBricks).toHaveBeenCalled();
  });

  it('a measured-slow preview tick (>50ms) falls back to outline-only for the REST of that drag; the next commit resets it', () => {
    // runBricksPreview's mock advances the shared `t` itself to simulate real work -- the production
    // code measures (end - t0) around that exact call, so this is a direct simulation of "this tick
    // took 70ms", not a guess at how many performance.now() reads happen or in what order.
    runBricksPreview.mockImplementationOnce(() => { t += 70; });
    setAndFire('autoNumber', 1.1, 'input');
    raf.runPending(); // tick 1: measures 70ms > 50 -> _dragSlow = true
    expect(runBricksPreview).toHaveBeenCalledTimes(1);
    expect(runBricksOutlinePreview).not.toHaveBeenCalled();

    t += 200; // clear the 100ms throttle gate for the next tick
    setAndFire('autoNumber', 1.2, 'input'); // same drag, not yet released
    raf.runPending(); // tick 2: _dragSlow is set -> outline-only, the real preview is not touched
    expect(runBricksOutlinePreview).toHaveBeenCalledTimes(1);
    expect(runBricksPreview).toHaveBeenCalledTimes(1); // unchanged since tick 1

    setAndFire('autoNumber', 1.2, 'change'); // commit: resets the slow flag for the NEXT drag
    runBricksPreview.mockClear();
    runBricksOutlinePreview.mockClear();

    t += 200;
    setAndFire('autoNumber', 1.4, 'input'); // a new drag
    raf.runPending(); // tick 3: fresh drag, runBricksPreview is a plain no-op again (fast) -> stays not-slow
    expect(runBricksPreview).toHaveBeenCalledTimes(1); // back to the real preview, not outline-only
    expect(runBricksOutlinePreview).not.toHaveBeenCalled();
  });
});
