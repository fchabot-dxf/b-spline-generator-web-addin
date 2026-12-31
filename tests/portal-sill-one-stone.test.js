/**
 * corners-row-curve-ends (Fred 2026-12-31, "see how sills have the brick band show through", the Arch preset, Bottom edge off,
 * Sills on): the arch laid its own sill stone at each foot (arch-surround.js portalSills) AND passed opts.sills on to its band
 * lay, which placed the frame's 1.1 in sill block too (contour-bands.js sillBlocksOf -> frame-blocks.js placeFrameBlocks) --
 * deeper than the arch's band; the stone cut it into a band piece beside the stone ('arch-block-sill-*~0', a hood / ring
 * piece), so the sill read as one big block with a joint and a brick edge across it. A NEW board (core/state.js frameSillLay
 * 'stone') lays the stone alone: no band piece or joint under or beside it at the foot. A board saved before (no key: MIGRATIONS
 * portal-sill-one-stone writes 'band-block') lays exactly as before. Band presets: their sill block was already one piece with
 * nothing under it -- checked here too. Measured through the app's own path (runMigrations -> frameBandsOf -> brickLayInput ->
 * generateBricks), synthetic boards. FAILS on origin/main 904fae36: the remnant pieces are laid beside every arch sill.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { layBoard, layDigest, pascalLike } from './brick-legacy-board-helpers.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { runMigrations, MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { frameSillLayOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { polygonIntersection, signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

const settingsOf = (preset, size, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], sizeByElement: { wall: null, frame: size, brush: null },
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, seed: 7, frameBottomEdge: false, frameSills: true, ...over });
const NEW = { frameSillLay: DEFAULT.brickSettings.frameSillLay };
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

describe('a sill is one stone: no band piece or joint under or beside it at the foot (a new board)', { timeout: HEAVY_TEST_MS }, () => {
  it('a new board lays the one-stone sill (DEFAULT frameSillLay \'stone\'); absent reads the saved boards\' lay', () => {
    expect(DEFAULT.brickSettings.frameSillLay).toBe('stone');
    expect(frameSillLayOf({ frameSillLay: 'stone' })).toBe('stone');
    expect(frameSillLayOf({})).toBe('band-block');
  });
  it.each(BOARDS)('%s', (label, preset, size, templateId, W, H) => {
    const feet = sillFoot(layBoard(settingsOf(preset, size, NEW), { templateId, W, H }));
    expect(feet).toHaveLength(2);
    for (const f of feet) {
      expect(f.over, `${label}: over a sill`).toEqual([]);
      expect(f.cutSill, `${label}: a second sill, cut`).toEqual([]);
      expect(f.beside, `${label}: beside an arch sill`).toEqual([]);
    }
  });
});

describe('a board saved before keeps its sill exactly (MIGRATIONS portal-sill-one-stone)', { timeout: HEAVY_TEST_MS }, () => {
  it('the entry is declared and writes the saved lay only when the key is absent', () => {
    expect(MIGRATIONS.some((m) => m.id === 'portal-sill-one-stone')).toBe(true);
    const saved = { brickSettings: settingsOf('arch_keystone', 0.48214) };
    runMigrations(saved);
    expect(saved.brickSettings.frameSillLay).toBe('band-block');
    const fresh = { brickSettings: settingsOf('arch_keystone', 0.48214, NEW) };
    runMigrations(fresh);
    expect(fresh.brickSettings.frameSillLay).toBe('stone');
  });
  it('a saved Arch portal + sills lays its band block beside the stone as before; a band preset or no sills lays the same either way', () => {
    const board = { templateId: 'template_2', W: 6, H: 9 };
    const lay = (preset, over) => { const p = { brickSettings: settingsOf(preset, 0.48214, over) }; runMigrations(p); return layBoard(p.brickSettings, board); };
    const saved = lay('arch_keystone', {});
    expect(saved.archBricks.filter((b) => /^arch-block-sill-/.test(b.id)).length).toBe(2); // the old lay, kept
    expect(layDigest(lay('arch_keystone', NEW))).not.toBe(layDigest(saved));
    expect(layDigest(lay('double_soldier', NEW))).toBe(layDigest(lay('double_soldier', {})));
    expect(layDigest(lay('arch_keystone', { ...NEW, frameSills: false }))).toBe(layDigest(lay('arch_keystone', { frameSills: false })));
  });
});
