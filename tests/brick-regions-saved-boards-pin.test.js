/**
 * Brick regions (Fred 2026-12-25, "bricks = regions, not tools"): a SAVED board lays, carves and looks exactly as before.
 * The regions change is UI (selection drives the panels, Raised merged into the Brush, + Brick makes three layers), so a
 * saved board's lay must not move: a Wall board, Frame boards, a claude-72-style board (Wall pattern None + a frame) and
 * strokes drawn with the old Raised brush (raised bricks + a grout cut) beside a plain Brush stroke. The digests were taken
 * on the code before the change (brick-polish c33cae6c; PIN=1 there writes them), through the app's own lay input
 * (brickLayInput) and the engine; the strokes through the stroke layer (strokeBricksWithCrossings).
 * The panel side (loading such a board and picking every region leaves its settings untouched) is in brick-regions.test.js.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { strokeBricksWithCrossings, elementSettings } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { REGION_PIN_BOARDS, savedBoard, boardDigest, fnv } from './brick-regions-boards.js';

const FIXTURE = 'tests/fixtures/brick-regions-saved-boards.json';

/** Strokes as the old tools froze them: a plain Brush stroke, a Raised-brush stroke (raised bricks, 1/16 in proud) crossing
 *  it, and a Raised-brush grout cut. Their snapshots carry levelIn / strokeMode exactly as the old Raised brush wrote them. */
function savedStrokes() {
  const base = elementSettings(savedBoard('wall'), 'brush');
  return [
    { points: [{ x: 1, y: 2 }, { x: 6, y: 2 }], settings: { ...base } },
    { points: [{ x: 3, y: 0.5 }, { x: 3, y: 6 }], settings: { ...base, levelIn: 0.0625, strokeMode: 'bricks' } },
    { points: [{ x: 1, y: 7 }, { x: 6, y: 8 }], settings: { ...base, levelIn: 0.0625, strokeMode: 'grout' } },
  ];
}
const strokesDigest = () => fnv(JSON.stringify(strokeBricksWithCrossings(savedStrokes())));

describe('brick regions: a saved board lays byte-identical', () => {
  it('Wall / Frame / claude-72 None boards and old Raised-brush strokes: the digests taken before the change', () => {
    const now = {};
    for (const id of Object.keys(REGION_PIN_BOARDS)) now[id] = boardDigest(savedBoard(id));
    now.raisedStrokes = strokesDigest();
    // the strokes really lay: the plain one flat, the Raised-brush one 1/16 in proud, the grout cut no bricks
    const laid = strokeBricksWithCrossings(savedStrokes());
    expect(laid.map((st) => st.bricks.length > 0)).toEqual([true, true, false]);
    expect(laid[1].bricks.every((b) => b.heightOffset > 0.04)).toBe(true); // its bricks' own wobble + 0.0625
    expect(laid[0].bricks.every((b) => Math.abs(b.heightOffset) < 0.02)).toBe(true);
    if (process.env.PIN === '1') { writeFileSync(FIXTURE, JSON.stringify(now, null, 1)); return; }
    const pinned = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    expect(Object.keys(pinned)).toEqual([...Object.keys(REGION_PIN_BOARDS), 'raisedStrokes']);
    expect(now).toEqual(pinned);
  }, HEAVY_TEST_MS);
});
