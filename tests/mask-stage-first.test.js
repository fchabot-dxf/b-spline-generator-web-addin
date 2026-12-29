/**
 * Fred: "3D canvas also has some setting that refresh the geometry without spinner". Seat D's 3D-controls sweep (claude_1,
 * 900 px, CPU x4) found 7 Decor controls (brick Surface wear / Grout depth, the stamp Blur / fillet / Profile) blind
 * 59-261 ms before their 'carving relief' card; the profiler named the work: refreshAllStampMasks -> updateStampMasks ->
 * getLayerSvg / _parseLayerContent / rasterizeSvg, run before any stage painted (from app-init.js's change pipeline and
 * param-manager.js applyParam alike). The whole mask pass is the declared 'heightMask' stage, on screen first.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { refreshAllStampMasks } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { setPaintScheduler, currentLoadingStage, resetLoadingSignal } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

afterEach(() => { setPaintScheduler((cb) => cb()); resetLoadingSignal(); delete window.svgEditor; });

describe('refreshAllStampMasks: the heightMask stage paints before the mask pass starts', () => {
  it('the stage is up and no layer is read until the paint; then the pass runs', async () => {
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    const reads = [];
    Object.defineProperty(window, 'svgEditor', { configurable: true, get: () => { reads.push('editor'); return null; } });
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    const run = refreshAllStampMasks(10, 10, null, () => {});
    await Promise.resolve(); await Promise.resolve();
    expect(currentLoadingStage()?.id).toBe('heightMask');
    expect(reads).toEqual([]); // nothing of the pass ran before the paint
    while (paint) { const p = paint; paint = null; p(); await Promise.resolve(); }
    await run;
    expect(reads.length).toBeGreaterThan(0); // the pass ran (updateStampMasks read the editor's layers)
  });
});

// The brick side: a 3D-only brick setting's release (BRICK_COMMIT.surface: Surface wear, Grout depth ...) saved the
// session, pushed its undo step and ran the change pipeline's serialize before any card (100-125 ms blind, profiled).
describe('a brick surface setting release: the heightMask stage first', () => {
  it('the release (its undo push and re-mask) runs in the paint step, behind the stage', async () => {
    const { commitBrickSetting } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    const pushes = [];
    window.svgEditor = { pushState: () => pushes.push(1), _notifyChange: () => {}, _undoStack: [], _layers: [] };
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    commitBrickSetting('surface', 'onRelease');
    expect(currentLoadingStage()?.id).toBe('heightMask');
    expect(pushes).toEqual([]); // _remaskSurface (commitEdit -> pushState) waits for the paint
    while (paint) { const p = paint; paint = null; p(); await Promise.resolve(); }
    expect(pushes.length).toBeGreaterThan(0);
  });
});

// bricks-speed 2026-12-28 (phone CPU x4, the Bricks card's Wear: 88-117 ms blind before the 'heightMask' card -- the profile
// named the requires sync and the layer stack's stale summary, run in the tap after the stage was only queued): both wait
// for the stage's paint too (BRICK_COMMIT.surface stagesRelease)
describe('a brick surface setting release: the stack summary waits for the stage', () => {
  it('no layerStackStale before the paint; one after it', async () => {
    const { commitBrickSetting } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    window.svgEditor = { pushState: () => {}, _notifyChange: () => {}, _undoStack: [], _layers: [] };
    const stale = [];
    const onStale = () => stale.push(currentLoadingStage()?.id ?? null);
    document.addEventListener('layerStackStale', onStale);
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    try {
      commitBrickSetting('surface', 'onRelease');
      expect(currentLoadingStage()?.id).toBe('heightMask');
      expect(stale).toEqual([]); // the stack's rebuild waits for the paint
      while (paint) { const p = paint; paint = null; p(); await Promise.resolve(); }
      expect(stale).toEqual(['heightMask']); // ran inside the stage, its card still up
    } finally { document.removeEventListener('layerStackStale', onStale); }
  });
});

// bricks-speed 2026-12-28 (phone CPU x4, '+ Brick' on a fresh board: 213-280 ms blind before the 'bricks' card -- the three
// region layers' creation rebuilt the layer stack in the tap): layNewBrickBoard runs the caller's layer creation behind it
describe("'+ Brick': the region layers are made behind the 'bricks' card", () => {
  it('prepare runs after the paint, inside the stage, before the lay', async () => {
    const { layNewBrickBoard } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    const seen = [];
    let paint = null;
    setPaintScheduler((cb) => { paint = cb; });
    const run = layNewBrickBoard(() => seen.push(currentLoadingStage()?.id ?? null));
    expect(currentLoadingStage()?.id).toBe('bricks');
    expect(seen).toEqual([]); // nothing made before the card paints
    while (paint) { const p = paint; paint = null; p(); await Promise.resolve(); }
    await run;
    expect(seen).toEqual(['bricks']);
  });
});

// bricks-speed 2026-12-28 (PROFILED, phone CPU x4, the Bricks card's Height typed: its 'input' tick ran the requires sync and
// the stack's rebuild in the tap, 51-72 ms before the release's 'bricks' card): a drag tick runs neither; the release does
describe('a drag tick defers the requires sync and the stack summary to its release', () => {
  it('no layerStackStale on the tick; one on the release', async () => {
    const { commitBrickSetting } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    window.svgEditor = { pushState: () => {}, _notifyChange: () => {}, _undoStack: [], _layers: [] };
    let stale = 0;
    const onStale = () => { stale++; };
    document.addEventListener('layerStackStale', onStale);
    try {
      commitBrickSetting('surface', 'onDrag');
      commitBrickSetting('surface', 'onDrag');
      expect(stale).toBe(0);
      commitBrickSetting('surface', 'onRelease');
      await Promise.resolve(); await Promise.resolve();
      expect(stale).toBe(1);
    } finally { document.removeEventListener('layerStackStale', onStale); }
  });
});

// review B3 (2026-12-28): a drag that never releases (pointercancel) left the stack summary stale until the next commit;
// the deferred summary also runs once the ticks stop (a trailing timer -- never on pointerdown, which would re-render the
// row under the press)
describe('a drag tick that never releases: the stack summary runs once the ticks stop', () => {
  it('no layerStackStale during the ticks; one 250 ms after the last', async () => {
    const { commitBrickSetting } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    window.svgEditor = { pushState: () => {}, _notifyChange: () => {}, _undoStack: [], _layers: [] };
    let stale = 0;
    const onStale = () => { stale++; };
    document.addEventListener('layerStackStale', onStale);
    vi.useFakeTimers();
    try {
      commitBrickSetting('surface', 'onDrag');
      vi.advanceTimersByTime(200);
      commitBrickSetting('surface', 'onDrag');
      vi.advanceTimersByTime(200);
      expect(stale).toBe(0);
      vi.advanceTimersByTime(60);
      expect(stale).toBe(1);
    } finally { vi.useRealTimers(); document.removeEventListener('layerStackStale', onStale); }
  });

  it('a release just after the last tick: the summary waits for the release\'s own card, never the drag\'s timer', async () => {
    const { commitBrickSetting } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    const { setPaintScheduler } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
    document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>';
    window.svgEditor = { pushState: () => {}, _notifyChange: () => {}, _undoStack: [], _layers: [] };
    let stale = 0;
    const onStale = () => { stale++; };
    document.addEventListener('layerStackStale', onStale);
    const paints = [];
    vi.useFakeTimers();
    try {
      commitBrickSetting('surface', 'onDrag');
      vi.advanceTimersByTime(200);
      setPaintScheduler((cb) => paints.push(cb));
      commitBrickSetting('surface', 'onRelease'); // its 'heightMask' card not painted yet
      vi.advanceTimersByTime(300);
      expect(stale).toBe(0);
      expect(paints.length).toBe(1);
      paints.shift()();
      expect(stale).toBe(1);
    } finally { setPaintScheduler((cb) => cb()); vi.useRealTimers(); document.removeEventListener('layerStackStale', onStale); }
  });
});
