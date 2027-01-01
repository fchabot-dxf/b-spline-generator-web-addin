/**
 * batch-1228c (advisor 2026-12-29): the arch tiles x every Brick type. Grey stone on the Arch head tiles threw (contour-bands.js
 * openWallPrimitives read an arc's p0 when the head's open run left an arc in its gap): every arch tile x every type -- Red
 * brick / White rocks / Grey brick / Grey stone / Grey ashlar -- on three boards (the app's own lay path: brickLayInput ->
 * generateBricks) now lays without a throw, every polygon finite, pieces laid or the lay's own declared reason.
 * And a type that never lays an arch on a tile is not OFFERED there (BRICK_TYPE_FITS' Arch head rows, MEASURED on these boards,
 * each at the type's own brick size, half and 1.5x): every offered type lays arch pieces on the pin boards, every hidden one
 * none. The one measured gap kept offered: Grey ashlar on the Alternating / Banded / Bead heads lays none on the 7x9 board at
 * its own size (it does on 7x10 and 9x12, and at half size on 7x9) -- pinned below, so a change either way shows.
 * batch-1228d: the seven all-around tiles (arch-frame-rule, `<preset>_all`) on the same boards and sizes: every type lays each
 * one's arch (BRICK_TYPE_FITS ANY_TYPE). On template_1 (7x9 and 9x12) the six head ones laid nothing with any type (their
 * jambs' top ends are its top corners: the half-brick springer there left the corner square to both the head and the side
 * course -- fixed, a square corner stone there, and the full-depth side band trimmed where the waist folds it); they lay
 * now with every type but Grey stone, whose fieldstone runs reach past the keystone's face there (the Arch head tiles' own
 * reason for not offering it) -- pinned below as gaps, so a change either way shows. "Arch pieces": pieces ON the curve
 * (ring, hood, keystone, springer, voussoirShort, step), not the all-around band's sides / corner stones.
 * general-size (2027-01-01): the frame lays at the board's ONE Brick size (a new board's 1 1/4 in, was the preset's bestSize
 * 1 in), and the offered types are read at that same size (editor-brick-tool.js brickTypesFor, BRICK_TYPE_FITS maxScale):
 * Grey ashlar lays the Alternating / Banded / Bead heads up to its own 1 in only, so at 1 1/4 in it is not offered there
 * (and the 7x9 gap is gone); at 1 in it is offered and lays on 7x10 and 9x12 again.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { FRAME_PICKER, FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput, brickTypesFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

const ROCKS = 3, ALL_TYPES = [1, 3, 4, 5, 6];
const BOARDS = [['template_10', 7, 10], ['template_1', 7, 9], ['template_1', 9, 12]];
// MEASURED (see the header): the types each arch tile lays an arch with, at a new board's Brick size (1 1/4 in)
const OFFERED = { arch_keystone: ALL_TYPES, arch_head: [1, 3, 4], arch_gauged: [1, 3, 4], arch_stepped: [1, 3, 4],
  arch_alt: [1, 3, 4], arch_banded: [1, 3, 4], arch_bead: [1, 3, 4], // Grey ashlar: up to its own 1 in only (below)
  // batch-1228d (MEASURED, see the header): the all-around tiles
  arch_keystone_all: ALL_TYPES, arch_head_all: ALL_TYPES, arch_alt_all: ALL_TYPES, arch_gauged_all: ALL_TYPES,
  arch_banded_all: ALL_TYPES, arch_stepped_all: ALL_TYPES, arch_bead_all: ALL_TYPES };
const HEADS_ALL = ['arch_head_all', 'arch_alt_all', 'arch_gauged_all', 'arch_banded_all', 'arch_stepped_all', 'arch_bead_all'];
const T1_STONE_GAP = HEADS_ALL.map((id) => `${id} 5`); // Grey stone: the six head all-around tiles on template_1 (see the header)
const ARCH_GAP = { // offered, no arch on that board (see the header)
  'template_1 7x9': [], // general-size: Grey ashlar is not offered on those heads at 1 1/4 in (it laid none there at 1 in either)
  'template_1 9x12': [], // curve-end-wider (advisor OK 2026-12-31): the head all-around tiles on Grey stone lay now (the band-deep curve-end stones)
};
const CURVE_PARTS = new Set(['keystone', 'ring', 'hood', 'springer', 'voussoirShort', 'step']);
const ARCH_PRESETS = FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset)).filter((id) => FRAME_PRESETS[id] && FRAME_PRESETS[id].arch);

/** The board the lay reads: a new board on `preset` (over = e.g. { brickSizeIn }). */
const boardOf = (preset, setId, over = {}) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern: 'stretcher', frameBandPreset: preset,
  setIds: { wall: 1, frame: setId === ROCKS ? 1 : setId, brush: 1, raisedBrush: 1 }, ...over });
function lay(templateId, W, H, preset, setId, over = {}) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const s = boardOf(preset, setId, over);
  if (setId === ROCKS) s.frameBandPatterns = frameBandsOf(s).map(() => 'fieldstone'); // White rocks: the frame turns rock (selectSet)
  const r = generateBricks(brickLayInput(editor, s, { primitives, bands: frameBandsOf(s) }));
  return { pieces: [...r.frameBricks, ...(r.archBricks || [])], arch: (r.archBricks || []).length,
    curve: (r.archBricks || []).filter((b) => CURVE_PARTS.has(b.part)).length, fit: r.archFit || null };
}

describe('every arch tile lays with every Brick type it offers', () => {
  it('each arch tile offers the types MEASURED to lay its arch (BRICK_TYPE_FITS), hidden otherwise', () => {
    expect(ARCH_PRESETS.length).toBeGreaterThanOrEqual(14);
    expect(ARCH_PRESETS).toEqual(expect.arrayContaining(['arch_keystone_all', ...HEADS_ALL]));
    // (read at the Brick size the lay uses: the board's one, a new board's 1 1/4 in)
    for (const preset of ARCH_PRESETS) expect(brickTypesFor('frame', boardOf(preset, 1)), preset).toEqual(OFFERED[preset]);
  });
  it('Grey ashlar on the Alternating / Banded / Bead heads: offered up to its own 1 in, where it lays them (7x10, 9x12)', () => {
    for (const preset of ['arch_alt', 'arch_banded', 'arch_bead']) {
      expect(brickTypesFor('frame', boardOf(preset, 1, { brickSizeIn: 1 })), preset).toEqual([1, 3, 4, 6]);
      expect(brickTypesFor('frame', boardOf(preset, 1, { brickSizeIn: 1.1 })), preset).toEqual([1, 3, 4]);
      for (const [t, W, H] of [['template_10', 7, 10], ['template_1', 9, 12]]) {
        const r = lay(t, W, H, preset, 6, { brickSizeIn: 1 });
        expect(r.arch > 0 && r.curve > 0, `${preset} ${t} ${W}x${H} at 1 in`).toBe(true);
        expect(lay(t, W, H, preset, 6).arch, `${preset} ${t} ${W}x${H} at 1 1/4 in: hidden, lays none`).toBe(0);
      }
    }
  });
  for (const [templateId, W, H] of BOARDS) {
    it(`${templateId} ${W}x${H}: every arch tile x every type: no throw, finite polygons; an offered type lays arch pieces, a hidden one none`, () => {
      const gap = [];
      for (const preset of ARCH_PRESETS) for (const setId of ALL_TYPES) {
        let res;
        expect(() => { res = lay(templateId, W, H, preset, setId); }, `${preset} x ${setId}`).not.toThrow();
        for (const b of res.pieces) for (const p of b.polygon) expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${preset} x ${setId}`).toBe(true);
        if (!res.pieces.length) expect(['archTooNarrow', 'archNoJambs'], `${preset} x ${setId}: nothing laid, no reason`).toContain(res.fit);
        if (!OFFERED[preset].includes(setId)) { expect(res.arch, `${preset} x ${setId}: hidden, lays no arch`).toBe(0); continue; }
        if (!res.arch || !res.curve) gap.push(`${preset} ${setId}`);
      }
      expect(gap).toEqual(ARCH_GAP[`${templateId} ${W}x${H}`] || []);
    }, HEAVY_TEST_MS);
  }
});
