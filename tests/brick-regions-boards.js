/**
 * Brick regions (Fred 2026-12-25): the saved boards the regions pins lay (tests/brick-regions-saved-boards-pin.test.js) and
 * re-check through the panel (tests/brick-regions.test.js) -- their settings as a save holds them, and the lay digest.
 */
import { brickLayInput, buildRibbonPrimitives, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { asSavedBeforeRedo } from './brick-legacy-board-helpers.js';

const editor = { _mW: 7, _mH: 9 };
/** The saved boards (their brick settings as a save holds them). */
export const REGION_PIN_BOARDS = Object.freeze({
  wall: { pattern: 'stretcher', frameBandPreset: 'none' },
  frame: { pattern: 'stretcher', frameBandPreset: 'single_soldier' },
  frameMixed: { pattern: 'herringbone', frameBandPreset: 'mixed_bands' },
  claude72None: { pattern: 'none', frameBandPreset: 'single_soldier' }, // the Wall off, only the frame laid
});
export function savedBoard(id) {
  const b = asSavedBeforeRedo(JSON.parse(JSON.stringify(P.brickSettings))); // a save from before the frame redo
  Object.assign(b, { seed: 7, suppression: 0.3, frameBandPatterns: [], setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    windowSurround: { preset: 'none' } }, REGION_PIN_BOARDS[id]);
  const p = { brickSettings: b };
  runMigrations(p);
  return p.brickSettings;
}
export const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const geom = (s) => ({ primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: 7, y2: 9 })), bands: frameBandsOf(s) });
export const boardDigest = (s) => {
  const r = generateBricks(brickLayInput(editor, s, geom(s)));
  return fnv(JSON.stringify([r.bricks, r.frameBricks, r.archBricks || null, r.surroundBricks || null]));
};
