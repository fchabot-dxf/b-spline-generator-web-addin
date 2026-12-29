/**
 * brick-relief-ratio (Fred 2026-12-27, on Claude 64: "the outer band is too high -- a band shouldn't be higher than 1.25x
 * its direct neighbour"; then "Yes, update Claude 64"): a NEW board lays by the 'ratio' rule (core/state.js DEFAULT
 * brickSettings.reliefRule) -- raised / flush / recessed stand at 100% / 80% / 64% of Max Height, one RELIEF_NEIGHBOUR_RATIO
 * step (library.js) apart; a frame that raises nothing keeps its plain pieces at Max Height and its recessed ones one step
 * down. Measured here from the LAID pieces (Max Height + each piece's heightOffset), over every FRAME_PRESETS entry on a
 * new board, never from the table. A saved board keeps its rule (pins: tests/brick-raised-share.test.js).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FRAME_PRESETS, reliefRuleOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const MAX = 0.12;
const LIMIT = 1.25 + 1e-9;
const BOARD = { templateId: 'template_10', W: 10, H: 14 }; // Claude 64's template and size (a synthetic board, never his file)
// a NEW board: DEFAULT's own brickSettings keys over a Set 1 frame at the preset's best size
const fresh = (preset, over = {}) => ({
  ...pascalLike({ frameBandPreset: preset, frameBandPatterns: [], reliefIn: MAX, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, ...over }),
  uniformBricks: DEFAULT.brickSettings.uniformBricks, reliefRule: DEFAULT.brickSettings.reliefRule,
});
const top = (b) => MAX + (b.heightOffset || 0);
const reliefOf = (b) => b.relief || 'flush';
/** Per band (outer -> inner; the arch's hood + rings continue the frame's band numbers, its stones are their own group): the
 *  band's top (its highest piece) and the tops of each relief level inside it. */
function bandsOf(r) {
  const bands = new Map();
  for (const b of [...r.frameBricks, ...(r.archBricks || [])]) {
    const key = Number.isInteger(b.bandIndex) ? b.bandIndex : `stone:${b.part}`;
    const g = bands.get(key) || { top: -Infinity, levels: {} };
    g.top = Math.max(g.top, top(b));
    const lv = reliefOf(b);
    g.levels[lv] = Math.max(g.levels[lv] ?? -Infinity, top(b));
    bands.set(key, g);
  }
  return bands;
}
const ratio = (a, b) => Math.max(a, b) / Math.max(1e-9, Math.min(a, b));
const PRESETS = Object.keys(FRAME_PRESETS).filter((id) => FRAME_PRESETS[id].length || FRAME_PRESETS[id].arch);

describe('a new board lays by the 1.25x rule', () => {
  it('DEFAULT: new boards are on the ratio rule; a saved board opens on it too (MIGRATIONS new-brick-heights, Fred 2026-12-29)', () => {
    expect(DEFAULT.brickSettings.reliefRule).toBe('ratio');
    expect(reliefRuleOf(DEFAULT.brickSettings)).toBe('ratio');
    for (const saved of ['share', 'absolute', 'ratio']) {
      const p = { brickSettings: { ...pascalLike(), uniformBricks: true, reliefRule: saved } };
      runMigrations(p);
      expect(p.brickSettings.reliefRule).toBe('ratio');
      expect(reliefRuleOf(p.brickSettings)).toBe('ratio');
    }
    const legacy = { brickSettings: pascalLike() }; // saved before the redo: no key ('relief-share-legacy' reads 'absolute' first)
    runMigrations(legacy);
    expect(legacy.brickSettings.reliefRule).toBe('ratio');
  });

  it('Claude-64-like arch_keystone: the hood (outer band) 1.25x its ring, the keystone too, nothing above Max Height', () => {
    const r = layBoard(fresh('arch_keystone', { sizeByElement: { wall: 0.75, frame: 1.325, brush: 0.75 }, pattern: 'none' }), BOARD);
    const hood = r.archBricks.filter((b) => b.part === 'hood'), rings = r.archBricks.filter((b) => b.part === 'ring');
    expect(hood.length).toBeGreaterThan(10);
    expect(rings.length).toBeGreaterThan(20);
    for (const b of hood) expect(top(b)).toBeCloseTo(MAX, 9);
    for (const b of rings) expect(top(b)).toBeCloseTo(MAX / 1.25, 9);
    const key = r.archBricks.find((b) => b.part === 'keystone');
    expect(top(key)).toBeCloseTo(MAX, 9);
    for (const b of r.archBricks) expect(top(b)).toBeLessThanOrEqual(MAX + 1e-12);
  });

  it('every frame preset: no band above 1.25x its neighbour, nor a raised cell above 1.25x a flush one', () => {
    const rows = [];
    const rawRecessed = [];
    for (const id of PRESETS) {
      const r = layBoard(fresh(id), BOARD);
      const bands = bandsOf(r);
      const order = [...bands.keys()].filter((k) => typeof k === 'number').sort((a, b) => a - b);
      expect(order.length, `${id}: laid bands`).toBeGreaterThan(0);
      let worst = 1;
      for (let i = 1; i < order.length; i++) worst = Math.max(worst, ratio(bands.get(order[i - 1]).top, bands.get(order[i]).top));
      // the innermost band and the wall inside it (a recessed panel's wall included)
      if (r.bricks.length) worst = Math.max(worst, ratio(bands.get(order[order.length - 1]).top, Math.max(...r.bricks.map(top))));
      for (const [k, g] of bands) {
        const L = g.levels;
        if (L.raised !== undefined && L.flush !== undefined) worst = Math.max(worst, ratio(L.raised, L.flush));
        if (L.flush !== undefined && L.recessed !== undefined) worst = Math.max(worst, ratio(L.flush, L.recessed));
        if (L.raised !== undefined && L.recessed !== undefined) rawRecessed.push(`${id}#${k}:${ratio(L.raised, L.recessed).toFixed(4)}`);
      }
      rows.push([id, +worst.toFixed(4)]);
    }
    const over = rows.filter(([, w]) => w > LIMIT);
    expect(over, JSON.stringify(over)).toEqual([]);
    expect(rows.length).toBe(PRESETS.length);
    // two steps (raised next to recessed in one band: the Cornice dentil's blocks and gaps) are 1.25^2 -- reported,
    // and only where the motif declares it
    for (const x of rawRecessed) expect(x).toMatch(/^dentil_cornice(_quoin)?#\d+:1\.5625$/);
    expect(rawRecessed.length, 'the Cornice dentil band was measured').toBeGreaterThan(0);
    if (process.env.RELIEF_TABLE === '1') console.log('RELIEF_TABLE', JSON.stringify(rows), JSON.stringify(rawRecessed));
  });
});
