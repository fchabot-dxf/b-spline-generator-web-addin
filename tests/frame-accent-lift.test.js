/**
 * frame-accent-lift (Fred 2026-12-29: the raised pieces of a brick frame "should be considered accents, and adjustable"):
 * brickSettings.accentLiftIn (settings-overlap: the ONE Accent lift; was frameAccentLiftIn) ABSENT (every saved board, and a new board until the user changes the row) lays exactly
 * as before -- the raised / recessed pieces one relief-rule step from the plain ones, as each rule always put them. Pinned
 * here on the code BEFORE the field existed (tests/fixtures/frame-accent-lift-pins.json; PIN=1 re-pins): the Banded arch,
 * the Bead arch, the Arch (Keystone), the Dogtooth band, an ornament corner (Rosette) and a raised corner (Long & short on
 * the Cornice dentil, raised + recessed pieces), each on the ratio rule (a new board) and the absolute rule (a saved board).
 * Synthetic boards (template_10 at 10 x 14, Set 1), never the owner's file.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { frameReliefLevels, frameLaysAccents, accentLiftOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/frame-accent-lift-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const PIN_BOARD = { templateId: 'template_10', W: 10, H: 14 };
/** A board on `rule` with `preset` (Set 1 at the preset's best size, Max Height 0.125 in, no wall pattern) + `over`. */
const pinBoard = (preset, rule, over = {}) => ({
  ...pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, ...over }),
  uniformBricks: true, reliefRule: rule,
});
const PIN_CASES = Object.freeze([
  ['arch_banded', {}],
  ['arch_bead', {}],
  ['arch_keystone', {}],
  ['dogtooth_band', { pattern: 'stretcher' }], // + the wall (its recessed panel, insideRelief): a wall piece never moves
  ['single_soldier+rosette', { frameBandPreset: 'single_soldier', frameQuoin: { type: 'rosette' } }],
  ['dentil_cornice+long_short', { frameBandPreset: 'dentil_cornice', frameQuoin: { type: 'long_short' } }],
]);
const presetOf = (name, over) => over.frameBandPreset || name;

describe('Accent lift absent: every pinned board lays as before', () => {
  for (const [name, over] of PIN_CASES) {
    for (const rule of ['ratio', 'absolute']) {
      it(`${name} on ${rule}`, () => {
        const s = pinBoard(presetOf(name, over), rule, over);
        expect(s.accentLiftIn).toBeUndefined();
        check(`${name} ${rule}`, layDigest(layBoard(s, PIN_BOARD)));
      });
    }
  }
});

/* ---- the Accent lift itself: measured from the LAID pieces (Max Height + each piece's heightOffset), never the table ---- */
const MAX = 0.125;
const frameOf = (r) => [...r.frameBricks, ...(r.archBricks || [])];
const byId = (list) => new Map(list.map((b) => [String(b.id), b]));
const isAccent = (b) => b.relief === 'raised' || b.relief === 'recessed';
/** Each piece's laid top minus the plain pieces' top, per relief level (one value per level: no jitter on a one-kind board). */
function levelSteps(r) {
  const tops = {};
  for (const b of frameOf(r)) (tops[b.relief || 'flush'] ||= new Set()).add(+(MAX + (b.heightOffset || 0)).toFixed(9));
  const plain = Math.max(...(tops.flush || [MAX]));
  return Object.fromEntries(Object.entries(tops).map(([lv, set]) => [lv, [...set].map((t) => +(t - plain).toFixed(9))]));
}
const RULES = ['ratio', 'absolute', 'share'];

describe('Accent lift: the raised pieces stand that far above the plain ones, nothing else moves', () => {
  for (const [name, over] of PIN_CASES) {
    for (const rule of RULES) {
      it(`${name} on ${rule}`, () => {
        const base = pinBoard(presetOf(name, over), rule, over);
        const today = accentLiftOf(base);
        expect(today.own).toBe(false);
        const r0 = layBoard(base, PIN_BOARD);
        const raised0 = frameOf(r0).filter((b) => b.relief === 'raised');
        if (!raised0.length) { // the Rosette corner is FLUSH (its ornament is a top shape, not a relief level): no accent, no row
          expect(frameLaysAccents(base)).toBe(false);
          expect(layDigest(layBoard({ ...base, accentLiftIn: -0.0625 }, PIN_BOARD))).toBe(layDigest(r0));
          return;
        }
        // the row's value on an untouched board = the step the rule lays today, measured on the laid pieces (a raised corner
        // stone on a raised motif band stands at the band's raised level: MIGRATIONS 'quoin-one-level', one level per piece)
        const raisedToday = levelSteps(r0).raised;
        expect(Math.min(...raisedToday)).toBeCloseTo(today.liftIn, 9);
        // set to today's value: byte-identical (a user who types the shown value changes nothing)
        expect(layDigest(layBoard({ ...base, accentLiftIn: today.liftIn }, PIN_BOARD))).toBe(layDigest(r0));
        const before = byId(frameOf(r0)), recessedToday = levelSteps(r0).recessed;
        for (const L of [0, -0.0625, 0.0625]) {
          const r = layBoard({ ...base, accentLiftIn: L }, PIN_BOARD);
          expect(r.frameBricks.length + (r.archBricks || []).length).toBe(before.size);
          expect(layDigest({ frameBricks: [], bricks: r.bricks })).toBe(layDigest({ frameBricks: [], bricks: r0.bricks })); // the wall never moves
          let moved = 0;
          for (const b of frameOf(r)) {
            const was = before.get(String(b.id));
            expect(b.polygon).toEqual(was.polygon); // a height change only: the lay is the same
            if (!isAccent(b)) { expect(b.heightOffset || 0, `${b.id} plain`).toBe(was.heightOffset || 0); continue; }
            moved++;
          }
          expect(moved).toBeGreaterThan(0);
          const steps = levelSteps(r);
          expect(steps.raised.length).toBe(raisedToday.length);
          expect(Math.min(...steps.raised)).toBeCloseTo(L, 9); // raised = plain + L, on every rule
          steps.raised.forEach((t, i) => expect(t - raisedToday[i]).toBeCloseTo(L - today.liftIn, 9)); // every raised piece moves by the same amount
          // recessed mirror: its step today x L / today's raised step (0 at L = 0; it rises when L sinks the raised)
          if (recessedToday) expect(steps.recessed[0]).toBeCloseTo(recessedToday[0] * L / today.liftIn, 9);
        }
      });
    }
  }
});

describe('the row shows exactly for the frames that lay an accent (declared data held to the laid tags)', () => {
  const quoins = [null, { type: 'long_short' }, { type: 'rosette' }, { type: 'plain' }];
  it('every FRAME_PRESETS entry, with and without a Corners pick: frameReliefLevels = the levels the engine laid', () => {
    const wrong = [];
    let shown = 0, hidden = 0;
    for (const id of Object.keys(FRAME_PRESETS)) {
      for (const q of quoins) {
        const s = pinBoard(id, 'ratio', q ? { frameQuoin: q } : {});
        const r = layBoard(s, PIN_BOARD);
        const laid = new Set(frameOf(r).map((b) => b.relief).filter((lv) => lv === 'raised' || lv === 'recessed'));
        const declared = new Set([...frameReliefLevels(s)].filter((lv) => lv === 'raised' || lv === 'recessed'));
        // a band the fit rule dropped on this board (r.bandsReduced: Florentine architrave's raised soldier) lays less than declared
        // (a frame that lays fewer pieces than it declares -- bands reduced, or since Fred 2026-12-31 kept but crowded (bandsCrowded:
      // its corner stones, sized by the full stack, may not fit) -- lays a subset of its levels)
      const ok = [...laid].sort().join() === [...declared].sort().join() || ((r.bandsReduced || r.bandsCrowded) && [...laid].every((lv) => declared.has(lv)));
        if (!ok) wrong.push(`${id}${q ? `+${q.type}` : ''}: laid ${[...laid]} declared ${[...declared]}`);
        if (frameLaysAccents(s)) shown++; else hidden++;
      }
    }
    expect(wrong).toEqual([]);
    expect(shown).toBeGreaterThan(50);
    expect(hidden).toBeGreaterThan(20);
  });
  it('a RECESSED Corners pick, every FRAME_PRESETS entry: frameReliefLevels = the levels the engine laid (all around: the corner stones take it)', () => {
    // (its own test, not a fifth pick of the loop above: each stays inside the heavy timeout under the full suite's load)
    const q = { type: 'raised', relief: 'recessed' }, wrong = [];
    for (const id of Object.keys(FRAME_PRESETS)) {
      const s = pinBoard(id, 'ratio', { frameQuoin: q });
      const r = layBoard(s, PIN_BOARD);
      const laid = new Set(frameOf(r).map((b) => b.relief).filter((lv) => lv === 'raised' || lv === 'recessed'));
      const declared = new Set([...frameReliefLevels(s)].filter((lv) => lv === 'raised' || lv === 'recessed'));
      // (a frame that lays fewer pieces than it declares -- bands reduced, or since Fred 2026-12-31 kept but crowded (bandsCrowded:
      // its corner stones, sized by the full stack, may not fit) -- lays a subset of its levels)
      const ok = [...laid].sort().join() === [...declared].sort().join() || ((r.bandsReduced || r.bandsCrowded) && [...laid].every((lv) => declared.has(lv)));
      if (!ok) wrong.push(`${id}: laid ${[...laid]} declared ${[...declared]}`);
    }
    expect(wrong).toEqual([]);
  });
  it('the arch frames, the motif bands and a raised corner show it; plain bands, None and the Rosette corner do not', () => {
    for (const id of ['arch_banded', 'arch_bead', 'arch_keystone', 'arch_head', 'dogtooth_band', 'bullnose_band', 'dentil_cornice']) expect(frameLaysAccents(pinBoard(id, 'ratio')), id).toBe(true);
    expect(frameLaysAccents(pinBoard('single_soldier', 'ratio', { frameQuoin: { type: 'raised' } }))).toBe(true);
    for (const id of ['none', 'single_soldier', 'plain_stretcher_1', 'ornamental_band']) expect(frameLaysAccents(pinBoard(id, 'ratio')), id).toBe(false);
    expect(frameLaysAccents(pinBoard('single_soldier', 'ratio', { frameQuoin: { type: 'rosette' } }))).toBe(false);
  });
  it("today's step per rule: ratio 0.2 x Max Height, share 0.5 x, absolute 1/8 in -- the row's value while the field is absent", () => {
    for (const M of [0.01, 0.065, 0.125, 0.25]) {
      expect(accentLiftOf({ ...pinBoard('arch_banded', 'ratio'), reliefIn: M }).liftIn).toBeCloseTo(0.2 * M, 12);
      expect(accentLiftOf({ ...pinBoard('arch_banded', 'share'), reliefIn: M }).liftIn).toBeCloseTo(0.5 * M, 12);
      expect(accentLiftOf({ ...pinBoard('arch_banded', 'absolute'), reliefIn: M }).liftIn).toBeCloseTo(0.125, 12);
    }
    const own = accentLiftOf({ ...pinBoard('arch_banded', 'ratio'), accentLiftIn: -0.03 });
    expect(own.liftIn).toBe(-0.03);
    expect(own.own).toBe(true);
    expect(own.todayIn).toBeCloseTo(0.2 * 0.125, 12);
  });
});

/* MIGRATIONS 'new-brick-heights' (Fred 2026-12-29: "Tout seuls a l'ouverture" + "Oui, tout appliquer" -- the owner's override of
 * AGENTS.md rule 3 for this one change): a board saved on an older height rule OPENS on the new-board set -- relief rule
 * 'ratio', one kind, the stand model, the Accent lift at its default -- and lays exactly as a new board on the same frame. */
const migrated = (brickSettings) => { const p = { brickSettings }; runMigrations(p); return p.brickSettings; };
describe('an older board opens on the new brick heights (MIGRATIONS new-brick-heights)', () => {
  it('saved before the keys (absent: the legacy entries read absolute / jitter / legacy first) -> ratio, one kind, stand', () => {
    const s = migrated(pascalLike({ frameAccentLiftIn: 0.1 }));
    expect([s.reliefRule, s.uniformBricks, s.heightModel]).toEqual(['ratio', true, 'stand']);
    expect('frameAccentLiftIn' in s).toBe(false);
  });
  for (const [name, over] of PIN_CASES) {
    for (const old of [{ reliefRule: 'absolute', uniformBricks: false, heightModel: 'legacy' }, { reliefRule: 'share', uniformBricks: false, heightModel: 'legacy' },
      { reliefRule: 'absolute', uniformBricks: true, heightModel: 'stand' }]) {
      it(`${name}: saved ${old.reliefRule} / ${old.uniformBricks ? 'one kind' : 'jitter'} / ${old.heightModel} -> laid as the new board (the ratio pin)`, () => {
        const s = migrated({ ...pinBoard(presetOf(name, over), old.reliefRule, over), ...old, frameAccentLiftIn: 0.1 });
        expect([s.reliefRule, s.uniformBricks, s.heightModel]).toEqual(['ratio', true, 'stand']);
        expect(layDigest(layBoard(s, PIN_BOARD))).toBe(pinned[`${name} ratio`]);
      });
    }
  }
  it('a new board is untouched: every key as it was, its own Accent lift kept; laid as pinned', () => {
    const fresh = JSON.parse(JSON.stringify(DEFAULT.brickSettings));
    const s = migrated(JSON.parse(JSON.stringify(fresh)));
    expect(s).toEqual(fresh);
    const own = migrated({ ...JSON.parse(JSON.stringify(fresh)), frameAccentLiftIn: -0.03 }); // (a board saved on frame-accent-lift's field)
    expect(own.accentLiftIn).toBe(-0.03); // settings-overlap: folded into the ONE Accent lift (MIGRATIONS 'one-accent-lift')
    expect('frameAccentLiftIn' in own).toBe(false);
    check('new board arch_banded', layDigest(layBoard({ ...JSON.parse(JSON.stringify(fresh)), frameBandPreset: 'arch_banded' }, PIN_BOARD)));
  });
});

/* papa Hourglass's shape (synthetic: template_10, never his file): a board saved before the redo -- no reliefRule /
 * uniformBricks / heightModel keys -- Banded arch on Set 1 at 0.55 in, Height 0.01, Corners Plain, Bottom edge off. It opens
 * on the new heights (re-pinned, the owner's override: its old lay was '443/0:066d262a02b4080b:97d170e1550eee4a'). */
const papaLike = () => migrated(pascalLike({ frameBandPreset: 'arch_banded', frameBandPatterns: [], pattern: 'none', reliefIn: 0.01,
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, sizeByElement: { wall: 0.75, frame: 0.55, brush: 0.75 }, frameQuoin: { type: 'plain', size: 1.25 },
  frameBottomEdge: false, seed: 677458 }));
describe('a saved board shaped like papa Hourglass opens on the new heights', () => {
  it('migrated: ratio rule, one kind, stand model -- laid as pinned', () => {
    const s = papaLike();
    expect([s.reliefRule, s.uniformBricks, s.heightModel]).toEqual(['ratio', true, 'stand']);
    check('papa-like arch_banded new heights', layDigest(layBoard(s, PIN_BOARD)));
  });
});

/* The quoin double-raise (found here 2026-12-29; fixed on quoin-one-level -- Fred 2026-12-29 "one Accent lift for everything",
 * confirmed 2026-12-30, MIGRATIONS 'quoin-one-level'): a raised Corners pick on a raised motif band stood a FURTHER 1/8 in above
 * the band's other raised pieces on every rule (contour-bands.js tagQuoinPieces added its RELIEF_LEVELS lift to the motif's own;
 * the rules take only one off). Measured on origin/main 3a546dbf: Cornice dentil + Long & short, ratio 0.025 / 0.150 above
 * plain. The pick's level now REPLACES the piece's own (the pins above re-pinned for that one case). */
describe('a raised corner on a raised band stands at the raised level', () => {
  it('Cornice dentil + Long & short: every raised piece one top (ratio, absolute)', () => {
    for (const rule of ['ratio', 'absolute']) {
      const r = layBoard(pinBoard('dentil_cornice', rule, { frameQuoin: { type: 'long_short' } }), PIN_BOARD);
      expect(levelSteps(r).raised.length, rule).toBe(1);
    }
  });
});
