/**
 * Brick frame redo (Fred 2026-12-26: "Share of Max Height"): a RAISED piece (a band motif's, the arch's hood / keystone)
 * stands at the board's Max Height (brickSettings.reliefIn) and the rest of that frame sits RELIEF_SHARE (library.js) of
 * Max Height lower -- raised bricks never stand above Max Height. Before, raised was +1/8 in absolute: 0.065 + 0.125 = 0.19
 * in on Pascal 4x6, about 3x his Max Height. brickSettings.reliefRule (core/state.js DEFAULT 'share', since brick-relief-ratio 'ratio'); a SAVED board has
 * no key: main/app-init.js MIGRATIONS 'relief-share-legacy' writes 'absolute', then 'new-brick-heights' (Fred 2026-12-29,
 * "Tout seuls a l'ouverture": the owner's override of AGENTS.md rule 3) moves it onto the ratio rule, one kind -- its raised
 * pieces at Max Height (tests/fixtures/brick-raised-legacy.json, PIN=1 re-pins -- taken on the code before the redo, the
 * saved boards re-pinned on frame-accent-lift). A board laid on 'share' (below, no load) lays as that rule always did.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { brickFaceHeight } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/brick-raised-legacy.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const MAX = 0.065;
const migrated = (over) => { const p = { brickSettings: pascalLike(over) }; runMigrations(p); return p.brickSettings; };
// a board laid on the SHARE rule (new boards 2026-12-26 .. the 1.25x rule, brick-relief-ratio): one kind, reliefRule 'share'
// stored -- a load keeps it (a load replaces brickSettings whole), so it lays as the share rule always did
const fresh = (over) => ({ ...pascalLike(over), uniformBricks: true, reliefRule: 'share' });
// a Claude-64-like board (synthetic, never his file): template_10 at 10x14, the Rowlock arch + keystone on Set 1 at 1.325 in,
// Max Height 0.12 in, no wall pattern
const C64_BOARD = { templateId: 'template_10', W: 10, H: 14 };
const c64Like = (over) => pascalLike({ frameBandPreset: 'arch_keystone', frameBandPatterns: [], pattern: 'none', reliefIn: 0.12,
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, sizeByElement: { wall: 0.75, frame: 1.325, brush: 0.75 }, ...over });

describe('a saved board opens on the ratio rule: no +1/8 in raise (MIGRATIONS new-brick-heights)', () => {
  for (const [preset, over] of [['crenellated_battlement', {}], ['zigzag_band', { frameBandPatterns: [] }], ['diaper_lattice', { frameBandPatterns: [] }]]) {
    it(`${preset}: laid as pinned, raised pieces at Max Height`, () => {
      const s = migrated({ frameBandPreset: preset, ...over });
      const r = layBoard(s);
      check(`${preset} T2 4x6`, layDigest(r));
      expect(s.reliefRule).toBe('ratio');
      const raised = r.frameBricks.filter((b) => b.relief === 'raised');
      expect(raised.length).toBeGreaterThan(5);
      for (const b of raised) expect(b.heightOffset || 0).toBe(0); // one kind: no jitter; the ratio rule's raised step is 0
    });
  }
});

// brick-relief-ratio (Fred 2026-12-27, "a band no higher than 1.25x its neighbour"): new boards moved to the 'ratio' rule; a
// board saved on 'share' (or 'absolute') keeps its lay byte-identical -- pinned on the code before the change
describe('a board saved on the share rule keeps its lay (pins taken before the 1.25x rule)', () => {
  for (const [preset, over] of [['crenellated_battlement', {}], ['recessed_panel', { frameBandPatterns: [] }], ['dentil_cornice', { frameBandPatterns: [] }],
    ['soldier_string', { frameBandPatterns: [] }], ['zigzag_band', { frameBandPatterns: [] }]]) {
    it(`${preset} (share): byte-identical`, () => check(`${preset} T2 4x6 share`, layDigest(layBoard(fresh({ frameBandPreset: preset, ...over })))));
  }
  it('Claude-64-like arch_keystone (share): byte-identical', () => check('arch_keystone T10 10x14 share', layDigest(layBoard({ ...c64Like(), uniformBricks: true, reliefRule: 'share' }, C64_BOARD))));
  it('Claude-64-like arch_keystone (absolute, as saved): opens on the ratio rule, laid as pinned', () => {
    const s = migrated(c64Like({ uniformBricks: false }));
    expect(s.reliefRule).toBe('ratio');
    check('arch_keystone T10 10x14 absolute', layDigest(layBoard(s, C64_BOARD)));
  });
});

describe('a share-rule board: raised = Max Height, the rest of the frame RELIEF_SHARE lower', () => {
  it('Pascal-like Crenellated battlement: raised at 0, the other frame pieces at -0.5 x Max Height, the wall untouched', () => {
    const r = layBoard(fresh());
    const raised = r.frameBricks.filter((b) => b.relief === 'raised'), rest = r.frameBricks.filter((b) => b.relief !== 'raised');
    expect(raised.length).toBeGreaterThan(5);
    for (const b of raised) expect(b.heightOffset).toBeCloseTo(0, 9);
    for (const b of rest) expect(b.heightOffset).toBeCloseTo(-0.5 * MAX, 9);
    for (const b of r.bricks) expect(b.heightOffset || 0).toBeCloseTo(0, 9);
    // the carved face: a raised piece never above Max Height (Grey brick, Max Height 0.065)
    const set = { ...brickSetById(4), reliefIn: MAX };
    for (const b of raised) expect(brickFaceHeight(b, set)).toBeLessThanOrEqual(MAX + 1e-12);
    expect(Math.max(...rest.map((b) => brickFaceHeight(b, set)))).toBeLessThan(Math.min(...raised.map((b) => brickFaceHeight(b, set))));
  });
  it('a preset that raises nothing is not lowered (Plain: every piece at Max Height)', () => {
    const r = layBoard(fresh({ frameBandPreset: 'english_frame', frameBandPatterns: [] }));
    expect(r.frameBricks.length).toBeGreaterThan(20);
    for (const b of [...r.frameBricks, ...r.bricks]) expect(b.heightOffset || 0).toBeCloseTo(0, 9);
  });
  it('the share follows Max Height (0.125 -> raised still at 0, the rest at -0.0625)', () => {
    const r = layBoard(fresh({ reliefIn: 0.125 }));
    for (const b of r.frameBricks) expect(b.heightOffset).toBeCloseTo(b.relief === 'raised' ? 0 : -0.0625, 9);
  });
});
