/**
 * corners-row-curve-ends (Fred 2026-12-31, "see how sills have the brick band show through", the Arch preset, Bottom edge off,
 * Sills on): the arch laid its own sill stone at each foot (arch-surround.js portalSills) AND passed opts.sills on to its band
 * lay, which placed the frame's 1.1 in sill block too (contour-bands.js sillBlocksOf -> frame-blocks.js placeFrameBlocks) --
 * deeper than the arch's band; the stone cut it into a band piece beside the stone ('arch-block-sill-*~0', a hood / ring
 * piece), so the sill read as one big block with a joint and a brick edge across it. Every board now lays the stone alone: no
 * band piece or joint under or beside it at the foot (Fred 2026-12-31: saved boards take the fix too, no legacy lay). Band
 * presets: their sill block was already one piece with nothing under it -- checked here too. Measured through the app's own
 * path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks), synthetic boards. FAILS on origin/main 904fae36:
 * the remnant pieces are laid beside every arch sill.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { layBoard, pascalLike } from './brick-legacy-board-helpers.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { polygonIntersection, signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

const settingsOf = (preset, size, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], sizeByElement: { wall: null, frame: size, brush: null },
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, seed: 7, frameBottomEdge: false, frameSills: true, ...over });
const overlap = (A, B) => { const x = polygonIntersection(A, B); return x.length >= 3 ? Math.abs(signedArea(x)) : 0; };
const isSill = (b) => b.part === 'sillBlock' || /^sill-/.test(String(b.frameBlock || ''));
const box = (P) => { const xs = P.map((p) => p.x), ys = P.map((p) => p.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
/** each sill, and the frame / arch pieces at its foot: over it; a piece cut from a sill block that is not the sill (a second
 *  sill laid and cut, 'arch-block-sill-*~k'); and -- an arch, whose sill stone spans its band's whole depth -- any band piece
 *  wholly below its top within its x span grown by its depth (a band piece beside the sill). (A band preset's sill block is the
 *  outer band's quoin-unit block: a deeper stack's inner bands run down beside it, as they always did.) */
function sillFoot(r) {
  const all = [...r.frameBricks, ...(r.archBricks || [])], sills = all.filter(isSill), rest = all.filter((b) => !isSill(b));
  const cutSill = rest.filter((b) => /block-sill-/.test(b.id)).map((b) => b.id);
  return sills.map((sl) => {
    const s = box(sl.polygon), d = s.x1 - s.x0;
    const over = rest.filter((b) => overlap(sl.polygon, b.polygon) > 1e-4).map((b) => b.id);
    const beside = sl.part !== 'sillBlock' ? [] : rest.filter((b) => { const q = box(b.polygon); return q.y0 > s.y0 + 0.01 && q.x0 < s.x1 + d && q.x1 > s.x0 - d; }).map((b) => b.id);
    return { over, cutSill, beside };
  });
}

// [label, preset, size, template, W, H]: Fred's Arch portal (his brick size), the arch on more boards, and band presets
const BOARDS = [
  ['Arch T2 6x9 0.48214 (Fred\'s)', 'arch_keystone', 0.48214, 'template_2', 6, 9],
  ['Arch T5 6x9 0.48214', 'arch_keystone', 0.48214, 'template_5', 6, 9],
  ['Arch T11 9x12 0.75', 'arch_keystone', 0.75, 'template_11', 9, 12],
  ['Arch board 9x12 1.25', 'arch_keystone', 1.25, null, 9, 12],
  ['Twin soldier T5 6x9 0.48214', 'double_soldier', 0.48214, 'template_5', 6, 9],
  ['Three band T2 9x12 0.75', 'three_band', 0.75, 'template_2', 9, 12],
  ['Plain 2 T2 9x12 0.75', 'plain_soldier_2', 0.75, 'template_2', 9, 12],
];

describe('a sill is one stone: no band piece or joint under or beside it at the foot', { timeout: HEAVY_TEST_MS }, () => {
  it.each(BOARDS)('%s', (label, preset, size, templateId, W, H) => {
    const p = { brickSettings: settingsOf(preset, size) };
    runMigrations(p); // a board as a load lays it
    const feet = sillFoot(layBoard(p.brickSettings, { templateId, W, H }));
    expect(feet).toHaveLength(2);
    for (const f of feet) {
      expect(f.over, `${label}: over a sill`).toEqual([]);
      expect(f.cutSill, `${label}: a second sill, cut`).toEqual([]);
      expect(f.beside, `${label}: beside an arch sill`).toEqual([]);
    }
  });
});

describe('only the arch portal\'s sill changes', { timeout: HEAVY_TEST_MS }, () => {
  it('the arch stands on its two sill stones and no cut sill block; a band preset keeps its own frame-block sill', () => {
    const board = { templateId: 'template_2', W: 6, H: 9 };
    const arch = layBoard(settingsOf('arch_keystone', 0.48214), board);
    expect(arch.archBricks.filter((b) => b.part === 'sillBlock').length).toBe(2);
    expect(arch.archBricks.some((b) => /block-sill-/.test(b.id))).toBe(false);
    const band = layBoard(settingsOf('double_soldier', 0.48214), board);
    expect(band.frameBricks.filter((b) => /^sill-/.test(String(b.frameBlock || ''))).length).toBe(2);
  });
});

/* sills-portal (Fred 2026-12-31, "why doesn't it do sills", template_17's shape: Soldier + Stretcher at 0.6 in, Bottom edge off,
 * Sills ticked, no sill at either foot): a side that is an ARC meeting the bottom edge at a slant -- the sill's wedge ended on its
 * radial line, short of the end piece cut level on the edge, so the piece lay under 98% inside it and frame-blocks.js skipped
 * both sills 'too near a corner'. The sill now reaches the edge's line and is cut on it (contour-bands.js sillBlocksOf `foot`,
 * frame-blocks.js footBlockPolygon). FAILS on origin/main 904fae36: template_16 / 17 lay no sill. Every template with a bottom
 * edge lays both (template_23 has none: its ring cannot open, so no portal and no sill there). */
describe('ticking Sills lays a sill at each foot of every portal', { timeout: HEAVY_TEST_MS }, () => {
  const WITH_EDGE = Array.from({ length: 22 }, (_, i) => `template_${i + 1}`); // template_23: no bottom edge
  it.each([['template_17', 8, 10], ['template_16', 8, 10], ['template_17', 6, 9]])('%s %sx%s (an arc foot), Soldier + Stretcher 0.6 in: two sills, nothing over them', (templateId, W, H) => {
    const feet = sillFoot(layBoard(settingsOf('soldier_stretcher', 0.6), { templateId, W, H }));
    expect(feet).toHaveLength(2);
    for (const f of feet) { expect(f.over).toEqual([]); expect(f.cutSill).toEqual([]); }
  });
  it('every template with a bottom edge, Soldier + Stretcher 0.6 in on 8 x 10: two sills each', () => {
    const missing = WITH_EDGE.filter((templateId) => sillFoot(layBoard(settingsOf('soldier_stretcher', 0.6), { templateId, W: 8, H: 10 })).length !== 2);
    expect(missing).toEqual([]);
  });
});
