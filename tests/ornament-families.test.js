/**
 * ornament-families (Fred 2026-12-31, the approved mockup .evidence/ornament-families/approved-mockup.png): one motif / fill
 * pick per stone family -- Blocks (corner, chain, springer, sill, block, curve-end stones), Curve stones (keystone, stone
 * voussoirs, a mitred pair's curve stone), Bands (every brick piece: the bands' and the arch's courses). ONE table
 * (core/bricks/ornament-families.js ORNAMENT_ROLES) read by one resolver (ornamentRoleOf) and applied once after the lay
 * (engine.js applyOrnamentFamilies). Measured on REAL lays through the app's own path (layBoard: runMigrations ->
 * frameBandsOf -> brickLayInput -> generateBricks), heights through the app's own rule (height-profile.js brickTopHeight).
 * Fails on stone-fills fcc09265: no ornament-families module, brickSettings.frameOrnaments not read, a curve-end stone of
 * a plain Long & short flat.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';
import { ORNAMENT_ROLES, ORNAMENT_FAMILIES, ornamentRoleOf, ornamentFamilyOf, ornamentRoleCounts, ornamentFamilyMotifs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
import { ARCH_SPECS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { STONE_PARTS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/colour-roles.js';
import { ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { brickTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS * 4 });

const board = (preset, quoin, over = {}) => {
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, frameQuoin: quoin, seed: 7, ...over }) };
  runMigrations(p);
  return p.brickSettings;
};
const LS_ENDS = { type: 'long_short', size: 1.5, curveEnds: 'on' };
const lay = (preset, quoin, { t = null, W = 9, H = 12, over = {} } = {}) => {
  const r = layBoard(board(preset, quoin, over), { templateId: t, W, H });
  return [...r.frameBricks, ...(r.archBricks || [])];
};
const familiesOf = (pieces) => Object.keys(ornamentRoleCounts(pieces).families).sort();

/** The boards the table is measured on: every kind of stone the frame lays (the arches, all-around, curve ends, portal sills). */
const BOARDS = [
  ['three_band', LS_ENDS, { t: 'template_11' }], ['dentil_cornice', LS_ENDS, { t: 'template_11' }], ['three_band', 'long_short', {}],
  ['three_band', 'long_short', { over: { frameBottomEdge: false, frameSills: true } }], ['three_band', { type: 'custom', stones: 2, course: 1, size: 1.5 }, {}],
  ['arch_keystone', LS_ENDS, { t: 'template_11' }], ['arch_head', 'raised', { t: 'template_11' }], ['arch_alt', null, { t: 'template_2' }],
  ['arch_banded', null, { t: 'template_2' }], ['arch_stepped', null, { t: 'template_2' }], ['arch_bead', null, { t: 'template_2' }],
  ['arch_alt_all', LS_ENDS, { t: 'template_11' }], ['arch_head_all', LS_ENDS, { t: 'template_10', W: 7, H: 10 }],
];

describe('the one table: every piece the frame lays has a family', () => {
  it('every part an arch declares (its rows\' roles, its stones) is a role of the table', () => {
    const rowRoles = new Set(Object.values(ARCH_SPECS).flatMap((sp) => (sp.ladder || []).flatMap((rung) => (rung.rows || []).map((r) => r.role))));
    const parts = new Set(Object.values(ORNAMENT_ROLES).flatMap((r) => r.parts || []));
    for (const p of [...rowRoles, 'hood', 'ring', 'side', 'voussoirLong', 'voussoirShort', 'step', ...STONE_PARTS]) expect(parts.has(p), p).toBe(true);
  });
  it('every role has a family of the three and its words in the Frame labels', () => {
    const keys = ORNAMENT_FAMILIES.map((f) => f.key);
    expect(keys).toEqual(['blocks', 'curve', 'bands']);
    for (const [role, r] of Object.entries(ORNAMENT_ROLES)) { expect(keys, role).toContain(r.family); expect(UI_LABELS[r.wordKey], role).toBeTruthy(); }
    for (const f of ORNAMENT_FAMILIES) expect(UI_LABELS[f.labelKey]).toBeTruthy();
  });
  it('on real lays: no piece unmapped; every STONE (a stone part, a quoin stone, a curve-end stone) is Blocks or Curve, never Bands', () => {
    const seen = new Set();
    for (const [preset, q, o] of BOARDS) {
      const pieces = lay(preset, q, o);
      expect(pieces.length, preset).toBeGreaterThan(0);
      for (const b of pieces) {
        const role = ornamentRoleOf(b);
        expect(role, `${preset} ${b.id} ${b.part || ''}`).toBeTruthy();
        expect(ORNAMENT_ROLES[role], role).toBeTruthy();
        seen.add(role);
        const stone = STONE_PARTS.includes(b.part) || b.quoinPart === 'stone' || b.curveEnd || b.quoinChain || b.frameBlock != null;
        if (stone) expect(['blocks', 'curve'], `${preset} ${b.id} (${role})`).toContain(ornamentFamilyOf(b));
        else expect(ornamentFamilyOf(b), `${preset} ${b.id} (${role})`).toBe('bands');
      }
    }
    // the boards reach every role the base lays (curve-end-wider: a tight curve end lays the mitred pair -- its two roles -- in
    // place of the one curve-end stone, which these boards no longer lay)
    for (const r of Object.keys(ORNAMENT_ROLES).filter((k) => !['curveEndStone', 'frameBlock', 'cornerWrap'].includes(k))) expect(seen.has(r), r).toBe(true);
  });
  it('a mitred curve-end pair (curve-end-wider mitreStone): the straight stone is Blocks, the curve stone Curve stones', () => {
    expect(ornamentFamilyOf({ curveEnd: true, quoinPart: 'stone', mitreStone: 'straight' })).toBe('blocks');
    expect(ornamentFamilyOf({ curveEnd: true, quoinPart: 'stone', mitreStone: 'curve' })).toBe('curve');
  });
  it('the pickers: a stone family offers the tiles and the fills; Bands the strips too', () => {
    expect(ornamentFamilyMotifs('blocks')).toEqual(ORNAMENT_TILE_IDS);
    expect(ornamentFamilyMotifs('curve')).toEqual(ORNAMENT_TILE_IDS);
    expect(ornamentFamilyMotifs('bands')).toEqual(Object.keys(ORNAMENT_MOTIFS));
    expect(ornamentFamilyMotifs('blocks').filter((id) => id.startsWith('fill_'))).toHaveLength(20);
  });
});

describe('which families a frame lays (the lines the card shows)', () => {
  it('an arch with stones at its curve ends: all three', () => {
    expect(familiesOf(lay('arch_alt_all', LS_ENDS, { t: 'template_11' }))).toEqual(['bands', 'blocks', 'curve']);
  });
  it('a plain rectangle with corners: Blocks + Bands', () => {
    expect(familiesOf(lay('three_band', 'long_short'))).toEqual(['bands', 'blocks']);
  });
  it('no corners and no arch: Bands only; no bands: none', () => {
    expect(familiesOf(lay('three_band', null))).toEqual(['bands']);
    expect(familiesOf(lay('none', null))).toEqual([]);
  });
});

/* ---- the picks carve their family only ---- */
const SET = { ...brickSetById(1), reliefIn: 0.125, reliefMaxIn: 0.25 };
function grid(P, n = 7) {
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = x0 + ((i + 0.5) / n) * (x1 - x0), y = y0 + ((j + 0.5) / n) * (y1 - y0); if (pointInPolygon(x, y, P)) out.push({ x, y }); }
  return out;
}
const heightsOf = (b) => grid(b.polygon).map((p) => +brickTopHeight(p.x, p.y, b, SET, 7).toFixed(6));
/** Each laid piece's heights by id, grouped by family. */
function carve(preset, quoin, o, frameOrnaments) {
  const pieces = lay(preset, quoin, { ...o, over: { ...(o.over || {}), frameOrnaments } });
  const by = { blocks: new Map(), curve: new Map(), bands: new Map() };
  for (const b of pieces) by[ornamentFamilyOf(b)].set(b.id, heightsOf(b));
  return by;
}
const same = (a, b) => a.size === b.size && [...a].every(([id, h]) => JSON.stringify(b.get(id)) === JSON.stringify(h));
const changedShare = (a, b) => [...a].filter(([id, h]) => JSON.stringify(b.get(id)) !== JSON.stringify(h)).length / a.size;
const ARCH = ['arch_alt_all', LS_ENDS, { t: 'template_11' }];

describe('a pick carves its own family and leaves the others as laid', () => {
  const base = carve(...ARCH, null);
  it('the board has all three families', () => {
    for (const f of ['blocks', 'curve', 'bands']) expect(base[f].size, f).toBeGreaterThan(0);
  });
  it('Blocks: corner stones and springers change; voussoirs, keystone and bands do not', () => {
    const got = carve(...ARCH, { blocks: { motif: 'fill_woven' } });
    expect(changedShare(base.blocks, got.blocks)).toBe(1);
    const pieces = lay(...ARCH.slice(0, 2), { ...ARCH[2], over: { frameOrnaments: { blocks: { motif: 'fill_woven' } } } });
    for (const part of ['cornerStone', 'springer']) expect(pieces.filter((b) => b.part === part && b.mitreStone !== 'curve').every((b) => b.quoinLook && b.quoinLook.motif === 'fill_woven'), part).toBe(true);
    expect(same(base.curve, got.curve)).toBe(true);
    expect(same(base.bands, got.bands)).toBe(true);
  });
  it('Curve stones: keystone and stone voussoirs change; blocks and bands do not', () => {
    const got = carve(...ARCH, { curve: { motif: 'fill_star_lattice' } });
    expect(changedShare(base.curve, got.curve)).toBe(1);
    expect(same(base.blocks, got.blocks)).toBe(true);
    expect(same(base.bands, got.bands)).toBe(true);
  });
  it('Bands: the brick pieces change; every stone does not', () => {
    const got = carve(...ARCH, { bands: { motif: 'fill_diaper' } });
    expect(changedShare(base.bands, got.bands)).toBeGreaterThan(0.9);
    expect(same(base.blocks, got.blocks)).toBe(true);
    expect(same(base.curve, got.curve)).toBe(true);
  });
  it('Bands absent = From preset: every piece exactly as laid with no picks; None takes a preset\'s motifs off', () => {
    const preset = lay('three_band', null), withNone = lay('three_band', null, { over: { frameOrnaments: { bands: { motif: 'none' } } } });
    const asLaid = lay('three_band', null, { over: { frameOrnaments: { bands: { motif: 'preset' } } } });
    expect(asLaid.map((b) => JSON.stringify(b))).toEqual(preset.map((b) => JSON.stringify(b)));
    expect(withNone.some((b) => b.ornament)).toBe(false);
  });
  it('a fill\'s scale and border ride on the pick to every piece of the family', () => {
    const pieces = lay(...ARCH.slice(0, 2), { ...ARCH[2], over: { frameOrnaments: { curve: { motif: 'fill_diaper', scale: 0.5, border: 0 } } } });
    const ks = pieces.find((b) => b.part === 'keystone');
    expect(ks.quoinLook).toMatchObject({ face: 'motif', motif: 'fill_diaper', motifScale: 0.5, motifBorder: 0 });
    const bands = lay('three_band', null, { over: { frameOrnaments: { bands: { motif: 'fill_dots', scale: 1.5 } } } });
    expect(bands.every((b) => b.ornament && b.ornament.id === 'fill_dots' && b.ornament.scale === 1.5)).toBe(true);
  });
});

describe('curve-end stones: a fill carves them (the stone adapts to any outline)', () => {
  it('a plain Long & short\'s curve-end stone is flat; with a fill on Blocks it carves', () => {
    const o = { t: 'template_11' };
    const plain = lay('three_band', LS_ENDS, o).filter((b) => b.curveEnd);
    // (curve-end-wider: each of the 4 tight curve ends lays a mitred pair -- the straight stone Blocks, the curve stone Curve stones)
    const filled = lay('three_band', LS_ENDS, { ...o, over: { frameOrnaments: { blocks: { motif: 'fill_fish_scale' } } } }).filter((b) => b.curveEnd && b.mitreStone !== 'curve');
    expect(plain.length).toBe(8);
    expect(filled.length).toBe(4);
    const spread = (h) => Math.max(...h) - Math.min(...h);
    for (const b of plain) expect(spread(heightsOf(b)), b.id).toBeLessThan(1e-9);
    for (const b of filled) expect(spread(heightsOf(b)), b.id).toBeGreaterThan(0.01);
  });
});
