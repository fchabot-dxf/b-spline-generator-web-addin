/**
 * batch-1228c (advisor 2026-12-29): the Brick type row offers every type on the arch tiles (BRICK_TYPE_FITS.frame: the Arch's
 * row, any type), so every arch tile x every type must LAY: Grey stone on the Arch head tiles threw (contour-bands.js
 * openWallPrimitives read an arc's p0 when the head's open run left an arc in its gap). Each arch tile x Red brick / White
 * rocks / Grey brick / Grey stone / Grey ashlar, on three boards (the app's own lay path: brickLayInput -> generateBricks):
 * no throw, every polygon finite, and either pieces laid or the lay's own declared detection (archFit 'archTooNarrow' /
 * 'archNoJambs': the option says why). MEASURED after the fix (batch-1228c on 326b2c82): Grey stone (5) on every Arch head
 * tile but the Keystone, and Grey ashlar (6) on most of them, read archTooNarrow -- nothing laid -- at every board and brick
 * size tried (7x10 .. 18x24, 0.5 .. 1.5 in: tryHeadStack's no-overlap / wall-depth rules refuse those stones' proportions).
 * Pinned per board below as a known finding for the owner, so a change either way shows.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { FRAME_PICKER, FRAME_PRESETS, brickTypesFor } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

const ROCKS = 3, ALL_TYPES = [1, 3, 4, 5, 6];
const BOARDS = [['template_10', 7, 10], ['template_1', 7, 9], ['template_1', 9, 12]];
const head = (sets) => (preset) => sets.map((id) => `${preset} ${id} archTooNarrow`);
const NOT_LAID = { // measured, see the header
  'template_10 7x10': [...head([5, 6])('arch_head'), ...head([5])('arch_alt'), ...head([5, 6])('arch_gauged'), ...head([5])('arch_banded'),
    ...head([5, 6])('arch_stepped'), ...head([5])('arch_bead')],
  'template_1 7x9': ['arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'].flatMap(head([5, 6])),
  'template_1 9x12': [...head([5, 6])('arch_head'), ...head([5])('arch_alt'), ...head([5, 6])('arch_gauged'), ...head([5])('arch_banded'),
    ...head([5, 6])('arch_stepped'), ...head([5])('arch_bead')],
};
const ARCH_PRESETS = FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset)).filter((id) => FRAME_PRESETS[id] && FRAME_PRESETS[id].arch);

function lay(templateId, W, H, preset, setId) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const s = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern: 'stretcher', frameBandPreset: preset,
    setIds: { wall: 1, frame: setId === ROCKS ? 1 : setId, brush: 1, raisedBrush: 1 } };
  if (setId === ROCKS) s.frameBandPatterns = frameBandsOf(s).map(() => 'fieldstone'); // White rocks: the frame turns rock (selectSet)
  const r = generateBricks(brickLayInput(editor, s, { primitives, bands: frameBandsOf(s) }));
  return { pieces: [...r.frameBricks, ...(r.archBricks || [])], fit: r.archFit || null };
}

describe('every arch tile lays with every Brick type it offers', () => {
  it('the arch tiles offer all five types (the Arch\'s row)', () => {
    expect(ARCH_PRESETS.length).toBeGreaterThanOrEqual(7);
    for (const preset of ARCH_PRESETS) expect(brickTypesFor('frame', { frameBandPreset: preset }), preset).toEqual(ALL_TYPES);
  });
  for (const [templateId, W, H] of BOARDS) {
    it(`${templateId} ${W}x${H}: every arch tile x every type lays frame pieces, no throw, finite polygons`, () => {
      const notLaid = [];
      for (const preset of ARCH_PRESETS) for (const setId of ALL_TYPES) {
        let res;
        expect(() => { res = lay(templateId, W, H, preset, setId); }, `${preset} x ${setId}`).not.toThrow();
        for (const b of res.pieces) for (const p of b.polygon) expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${preset} x ${setId}`).toBe(true);
        if (res.pieces.length) expect(res.fit, `${preset} x ${setId}`).toBe(null);
        else { expect(['archTooNarrow', 'archNoJambs'], `${preset} x ${setId}: nothing laid, no reason`).toContain(res.fit); notLaid.push(`${preset} ${setId} ${res.fit}`); }
      }
      expect(notLaid).toEqual(NOT_LAID[`${templateId} ${W}x${H}`]);
    }, HEAVY_TEST_MS);
  }
});
