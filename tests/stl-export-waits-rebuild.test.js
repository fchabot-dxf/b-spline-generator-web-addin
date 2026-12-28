/**
 * The STL download reads the board as BUILT, never a build still running (brick-matrix stl-export, 2026-12-27: the first
 * STL after a control change came out ~2.5x the volume and 2-3 mm off -- a flat back at z = 0, no Thicken back). A control
 * change (there: a stamp-mask refresh) schedules a rebuild (core/engine/scheduler.js); a tap on Download > STL inside that
 * build read lastResult while rebuild.js had published the new heights (setLastResult) but not yet their thickenData (set
 * one yield later), or the board from before the change. Now rebuild.js publishes heights + back as ONE result, and
 * withExportResolution (main/export-flow.js) waits for whenRebuildIdle first -- nothing blocked, the export simply runs on
 * the finished build. Real rebuild here (no engine mock), Thicken on.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, whenRebuildIdle } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { scheduleRebuild } from '../bspline-frame-builder/b-spline-gen/html/core/engine/scheduler.js';
import { exportStl, buildStlFile } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { parseBinaryStl } from '../bspline-frame-builder/b-spline-gen/html/core/stl-writer.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const noop = () => {};
const build = () => rebuild(null, noop, noop);
const zSpan = (bytes) => {
  const t = parseBinaryStl(bytes).triangles; let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < t.length; i += 3) { lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); }
  return hi - lo;
};

let saved, keep;
beforeEach(async () => {
  keep = { ...P };
  P.widthIn = 7; P.heightIn = 9; P.frame = null; P.spacing = 0.4; P.sameAsDisplayResolution = true;
  P.exportOrientation = 'z-up'; P.stlUnits = 'in'; P.thickenEnabled = true; P.seed = 42;
  saved = [];
  globalThis.saveAs = (blob, name) => saved.push({ blob, name });
  await build(); await whenRebuildIdle();
});
afterEach(async () => {
  await whenRebuildIdle();
  setPaintScheduler((fn) => fn()); // tests/setup-paint.js's immediate paint step
  delete globalThis.saveAs;
  Object.assign(P, keep);
});

describe('Download > STL right after a control change (a rebuild on its timer)', () => {
  it('exports the board the change builds, with its Thicken back -- not the board before it', async () => {
    const before = buildStlFile(lastResult, { projectName: 'x' });
    expect(lastResult.thickenData?.offsetPts).toBeTruthy();
    P.seed = 7; // a control change: its rebuild waits on the scheduler's timer
    scheduleRebuild(build, 50);
    const out = await exportStl(null); // the tap, inside that window
    await whenRebuildIdle();
    const built = buildStlFile(lastResult, { projectName: 'x' }); // the board the change built
    expect(Buffer.from(before.bytes).equals(Buffer.from(built.bytes))).toBe(false); // the change does change the STL
    expect(out).not.toBeNull();
    expect(Buffer.from(out.bytes).equals(Buffer.from(built.bytes))).toBe(true);
    expect(out.volumeIn3).toBeCloseTo(built.volumeIn3, 9);
  });

  it('a tap while the build is running (real paint frames): never the half-published build (heights without their back)', async () => {
    // the browser's two frames before the stage's work: here each frame is a macrotask, so the build in flight interleaves
    setPaintScheduler((fn) => setTimeout(() => setTimeout(fn, 0), 0));
    P.seed = 11;
    const running = build(); // already running when the tap lands
    const out = await exportStl(null);
    await running; await whenRebuildIdle();
    const built = buildStlFile(lastResult, { projectName: 'x' });
    expect(out).not.toBeNull();
    expect(zSpan(out.bytes)).toBeCloseTo(zSpan(built.bytes), 6);
    expect(Buffer.from(out.bytes).equals(Buffer.from(built.bytes))).toBe(true);
  });
});

describe('rebuild.js publishes a build whole', () => {
  it('no moment where lastResult holds the new heights without their Thicken back', async () => {
    P.seed = 5;
    const seen = [];
    let done = false;
    const running = build().then(() => { done = true; });
    // a reader on every macrotask while the build runs (the STL tap's paint frames are macrotasks too)
    // what the reader sees AT that moment (the result object itself may be filled in later)
    while (!done) { seen.push({ result: lastResult, back: !!lastResult?.thickenData }); await new Promise((r) => setTimeout(r, 0)); }
    await running;
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.some((s) => s.result === lastResult)).toBe(true); // the reader did see the new build
    expect(seen.filter((s) => s.result?.heights && !s.back)).toHaveLength(0);
    expect(lastResult.thickenData?.offsetPts).toBeTruthy();
  });
});
