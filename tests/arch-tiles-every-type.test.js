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
// MEASURED (see the header): the types each arch tile lays an arch with
const OFFERED = { arch_keystone: ALL_TYPES, arch_head: [1, 3, 4], arch_gauged: [1, 3, 4], arch_stepped: [1, 3, 4],
  arch_alt: [1, 3, 4, 6], arch_banded: [1, 3, 4, 6], arch_bead: [1, 3, 4, 6],
  // batch-1228d (MEASURED, see the header): the all-around tiles
  arch_keystone_all: ALL_TYPES, arch_head_all: ALL_TYPES, arch_alt_all: ALL_TYPES, arch_gauged_all: ALL_TYPES,
  arch_banded_all: ALL_TYPES, arch_stepped_all: ALL_TYPES, arch_bead_all: ALL_TYPES };
const HEADS_ALL = ['arch_head_all', 'arch_alt_all', 'arch_gauged_all', 'arch_banded_all', 'arch_stepped_all', 'arch_bead_all'];
// Fred 2026-12-31 (keep every band and arch row at any size: layArch keepRows): the six head all-around tiles now lay their
// arch with Grey stone on template_1 too (the full rung kept, its crowding flagged) -- no longer a gap there
const ARCH_GAP = { // offered, no arch on that board (see the header)
  'template_1 7x9': ['arch_alt 6', 'arch_banded 6', 'arch_bead 6'],
};
const CURVE_PARTS = new Set(['keystone', 'ring', 'hood', 'springer', 'voussoirShort', 'step']);
const ARCH_PRESETS = FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset)).filter((id) => FRAME_PRESETS[id] && FRAME_PRESETS[id].arch);

function lay(templateId, W, H, preset, setId) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const s = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern: 'stretcher', frameBandPreset: preset,
    setIds: { wall: 1, frame: setId === ROCKS ? 1 : setId, brush: 1, raisedBrush: 1 } };
  if (setId === ROCKS) s.frameBandPatterns = frameBandsOf(s).map(() => 'fieldstone'); // White rocks: the frame turns rock (selectSet)
  const r = generateBricks(brickLayInput(editor, s, { primitives, bands: frameBandsOf(s) }));
  return { pieces: [...r.frameBricks, ...(r.archBricks || [])], arch: (r.archBricks || []).length,
    curve: (r.archBricks || []).filter((b) => CURVE_PARTS.has(b.part)).length, fit: r.archFit || null, crowded: !!r.archCrowded };
}

describe('every arch tile lays with every Brick type it offers', () => {
  it('each arch tile offers the types MEASURED to lay its arch (BRICK_TYPE_FITS), hidden otherwise', () => {
    expect(ARCH_PRESETS.length).toBeGreaterThanOrEqual(14);
    expect(ARCH_PRESETS).toEqual(expect.arrayContaining(['arch_keystone_all', ...HEADS_ALL]));
    for (const preset of ARCH_PRESETS) expect(brickTypesFor('frame', { frameBandPreset: preset }), preset).toEqual(OFFERED[preset]);
  });
  for (const [templateId, W, H] of BOARDS) {
    it(`${templateId} ${W}x${H}: every arch tile x every type: no throw, finite polygons; an offered type lays arch pieces, a hidden one none`, () => {
      const gap = [];
      for (const preset of ARCH_PRESETS) for (const setId of ALL_TYPES) {
        let res;
        expect(() => { res = lay(templateId, W, H, preset, setId); }, `${preset} x ${setId}`).not.toThrow();
        for (const b of res.pieces) for (const p of b.polygon) expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${preset} x ${setId}`).toBe(true);
        if (!res.pieces.length) expect(['archTooNarrow', 'archNoJambs'], `${preset} x ${setId}: nothing laid, no reason`).toContain(res.fit);
        // a hidden type lays no arch -- or, since every arch row is kept at any size (Fred 2026-12-31), a crowded one the lay
        // says is crowded (archCrowded, detection only): the type stays hidden there (MEASURED: every hidden combination that
        // lays now is crowded -- template_10 7x10 and template_1 9x12 Grey stone / Grey ashlar on the head tiles)
        if (!OFFERED[preset].includes(setId)) { if (res.arch) expect(res.crowded, `${preset} x ${setId}: hidden, lays no arch or a crowded one`).toBe(true); continue; }
        if (!res.arch || !res.curve) gap.push(`${preset} ${setId}`);
      }
      expect(gap).toEqual(ARCH_GAP[`${templateId} ${W}x${H}`] || []);
    }, HEAVY_TEST_MS);
  }
});
