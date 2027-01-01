/**
 * Brick frame redo (Fred 2026-12-26): shared by the redo's pins -- a SYNTHETIC board shaped like Pascal 4x6 (never the
 * owner's file): template_2 at 4x6, Grey brick (set 4) on the frame at 0.4 in, Max Height 0.065 in, Crenellated
 * battlement with band 0 on Monk, the frame's edge taper 0.1, Colour look -- laid through the app's own path
 * (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks), as a load re-lays it.
 */
import { createHash } from 'node:crypto';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

/** Brick frame redo (2026-12-26): the core/state.js DEFAULT.brickSettings keys a board saved BEFORE the redo does not hold --
 *  a pin that builds its "saved board" from today's DEFAULT drops them, so main/app-init.js MIGRATIONS ('brick-uniform-legacy',
 *  'relief-share-legacy') write the legacy values exactly as on a real load. */
export const PRE_REDO_ABSENT_KEYS = Object.freeze(['uniformBricks', 'reliefRule']);
export function asSavedBeforeRedo(brickSettings) { for (const k of PRE_REDO_ABSENT_KEYS) delete brickSettings[k]; return brickSettings; }
export const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const r5 = (v) => +(+v || 0).toFixed(5);

/** A saved board's brickSettings shaped like Pascal 4x6's (a fresh object each call). */
export const pascalLike = (over = {}) => ({
  setIds: { wall: 4, frame: 4, brush: 4, raisedBrush: 4 },
  sizeByElement: { wall: null, frame: 0.4, brush: null },
  grout: {}, groutByElement: { wall: null, frame: null, brush: null },
  groutDepthByElement: { wall: null, frame: null, brush: null }, groutProfileByElement: { wall: null, frame: null, brush: null },
  edgeByElement: { wall: null, frame: 0.1, brush: null }, heights: [], frameBlocks: [], lookMode: 'colour',
  reliefIn: 0.065, invert: false, elementLevelIn: { wall: 0, frame: 0 }, accent: { preset: 'none', levelIn: 0.0625, clicks: [] },
  frameBandAccents: [], suppression: 0, clumping: 0.3, seed: 1, frameBandPreset: 'crenellated_battlement', frameCorner: null,
  pattern: 'stretcher', frameBandPatterns: ['monk'], frameBandTileFactor: [], frameBandMeanderCurves: [],
  ...over,
});

const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const rect = (W, H) => [{ type: 'line', p0: { x: 0, y: 0 }, p1: { x: W, y: 0 } }, { type: 'line', p0: { x: W, y: 0 }, p1: { x: W, y: H } },
  { type: 'line', p0: { x: W, y: H }, p1: { x: 0, y: H } }, { type: 'line', p0: { x: 0, y: H }, p1: { x: 0, y: 0 } }];

/** The board's primitives: a template at W x H, or (templateId null) the plain board rectangle. */
export function boardPrimitives(templateId, W, H) {
  return buildRibbonPrimitives(templateId
    ? frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives
    : rect(W, H));
}

/** Lay `settings` (already migrated, or a new board's) on a board: the engine's result. */
export function layBoard(settings, { templateId = 'template_2', W = 4, H = 6 } = {}) {
  return layPrimitives(settings, boardPrimitives(templateId, W, H), { templateId, W, H });
}
/** Lay `settings` on a W x H board whose frame contour is `primitives` (a template's, re-ordered, or an outline of the test's own). */
export function layPrimitives(settings, primitives, { templateId = null, W = 4, H = 6 } = {}) {
  return generateBricks(brickLayInput(editorOf(W, H), settings, { primitives, bands: frameBandsOf(settings), templateId }));
}

/** The frame's (and arch's) pieces and the wall's: polygons, sample, height offset, relief -- one digest each. */
export function layDigest(r) {
  const of = (list) => list.map((b) => [b.polygon.map((p) => [r5(p.x), r5(p.y)]), b.sampleId || null, r5(b.heightOffset), b.relief || null]);
  const frame = [...r.frameBricks, ...(r.archBricks || [])];
  return `${frame.length}/${r.bricks.length}:${sha(of(frame))}:${sha(of(r.bricks))}`;
}
