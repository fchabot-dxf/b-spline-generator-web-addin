/**
 * Fred 2026-12-26: "Frame offset needs to allow a negative value." A negative Offset-from-frame starts the first band OUT
 * past the frame's outer edge (frameContourSilhouette's own +inward / -outward scale), so the outer bricks run off the edge.
 * Real contour -> ribbon -> brickLayInput -> generateBricks. The 0 and 0.25 digests were taken on the code BEFORE the change
 * (saved boards lay byte-identical: the engine needed nothing, only the control's range moved).
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { brickLayInput, buildRibbonPrimitives, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { tess } from './bare-ground.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { asSavedBeforeRedo } from './brick-legacy-board-helpers.js';

const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const W = 7, H = 9, editor = { _mW: W, _mH: H };
const sil = (tpl, d) => frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }), board: { widthIn: W, heightIn: H } }, d, 0);
function lay(tpl, d) {
  let s = JSON.parse(JSON.stringify(P.brickSettings)); s.frameBandPreset = 'single_soldier'; s.seed = 7;
  // a board saved before the frame redo: no uniformBricks / reliefRule, the load's MIGRATIONS write them
  const p = { brickSettings: asSavedBeforeRedo(s) }; runMigrations(p); s = p.brickSettings;
  const geom = { primitives: buildRibbonPrimitives(sil(tpl, d).primitives), bands: frameBandsOf(s) };
  return generateBricks(brickLayInput(editor, s, geom));
}
const bbox = (bricks) => {
  const xs = bricks.flatMap((b) => b.polygon.map((p) => p.x)), ys = bricks.flatMap((b) => b.polygon.map((p) => p.y));
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const digest = (r) => fnv(JSON.stringify([r.bricks, r.frameBricks]));

describe('saved boards: a distance >= 0 lays as pinned (digests pinned before the change; the new brick heights)', () => {
  // (re-pinned on frame-accent-lift, the owner's override: a saved board opens on the new brick heights, MIGRATIONS
  // 'new-brick-heights' -- was eb56fdee / c12e16aa / c3a153ab / 6bc2675)
  const PIN = { 'template_1 0': 'be4fdfb4', 'template_1 0.25': '95283ec7', 'template_9 0': '59c3ea0e', 'template_9 0.25': 'ef50aeac' }; // (template_9 0.25 re-pinned 2026-12-31: every band kept, Fred -- was 41ccf5b)
  for (const k of Object.keys(PIN)) it(`${k}`, () => { const [tpl, d] = k.split(' '); expect(digest(lay(tpl, Number(d)))).toBe(PIN[k]); });
});

describe('a negative Offset from frame lays the bands OUT past the frame edge', () => {
  for (const tpl of ['template_1', 'template_9']) {
    it(`${tpl}: -0.25 / -0.125 contours lie outside the 0 contour`, () => {
      const C0 = tess(buildRibbonPrimitives(sil(tpl, 0).primitives));
      for (const d of [-0.125, -0.25]) {
        const r = sil(tpl, d);
        expect(r.error).toBeUndefined();
        const C = tess(buildRibbonPrimitives(r.primitives));
        const outside = C.filter((p) => !pointInPolygon(p.x, p.y, C0));
        expect(outside.length).toBeGreaterThan(C.length * 0.9); // all but the points right on the edge
      }
    });
    it(`${tpl}: the laid frame bricks reach further out for each step more negative; 0.25 stops short`, () => {
      const b0 = bbox(lay(tpl, 0).frameBricks), b1 = bbox(lay(tpl, -0.125).frameBricks), b2 = bbox(lay(tpl, -0.25).frameBricks), bp = bbox(lay(tpl, 0.25).frameBricks);
      expect(b1.x0).toBeLessThan(b0.x0 - 0.1); expect(b1.y1).toBeGreaterThan(b0.y1 + 0.1);
      expect(b2.x0).toBeLessThan(b1.x0 - 0.1); expect(b2.x1).toBeGreaterThan(b1.x1 + 0.1);
      expect(bp.x0).toBeGreaterThan(b0.x0 + 0.1);
    });
  }
  it('-0.5 (the range floor) still lays: bricks run off the board edge', () => {
    const r = lay('template_1', -0.5);
    expect(r.frameBricks.length).toBeGreaterThan(lay('template_1', 0).frameBricks.length);
    const b = bbox(r.frameBricks);
    expect(b.x0).toBeLessThan(0); expect(b.y0).toBeLessThan(0); expect(b.x1).toBeGreaterThan(W); expect(b.y1).toBeGreaterThan(H);
  });
});

