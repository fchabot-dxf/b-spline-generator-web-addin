/**
 * accent-lift-only (Fred 2027-01-01: "should there be a stone lift", "so raised flush recess is only a value of lift",
 * "ok remove the toggle then only keep the accent lift slider"): no accent piece picks Raised / Flush / Recessed any more --
 * the Corners card's Relief row, its presets' relief, the Generate draw's relief and the motifs' third (recessed) level are
 * gone -- and EVERY accent piece (a band motif's accents, the corner stones and their chain, the arch's hood / keystone /
 * springers) stands the board's ONE signed Accent lift (brickSettings.accentLiftIn) from its element's plain pieces:
 * + all rise, 0 all level with them, - all sink. Plain pieces never move. Measured on LAID pieces (heightOffset after the
 * relief rule), a New board's settings (core/state.js DEFAULT: ratio rule, one kind), synthetic template_10 boards.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BAND_MOTIFS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { QUOIN_PARAMS, QUOIN_TYPES, QUOIN_DEFAULTS, QUOIN_GENERATE, quoinParamsOf, generateQuoin } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { motifReliefs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/band-motif.js';
import { layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const LEVEL_WORDS = ['raised', 'flush', 'recessed'];

describe('no Raised / Flush / Recessed choice for an accent piece', () => {
  it('the Corners card (its rows are QUOIN_PARAMS): no Relief row, no parameter offering the levels', () => {
    expect(QUOIN_PARAMS.relief).toBeUndefined();
    for (const [key, d] of Object.entries(QUOIN_PARAMS)) {
      const values = (d.values || []).map(String);
      expect(values.filter((v) => LEVEL_WORDS.includes(v)), key).toEqual([]);
    }
    expect('relief' in QUOIN_DEFAULTS).toBe(false);
    expect('relief' in QUOIN_GENERATE).toBe(false);
  });
  it('no Corners preset picks a level, and a saved bundle\'s relief is ignored: every stone is an accent', () => {
    for (const [id, t] of Object.entries(QUOIN_TYPES)) if (t.params) expect('relief' in t.params, id).toBe(false);
    for (const saved of ['flush', 'recessed', 'raised', undefined]) {
      expect(quoinParamsOf({ type: 'custom', relief: saved }).relief, String(saved)).toBe('raised');
      expect(quoinParamsOf({ type: 'plain', relief: saved }).relief, String(saved)).toBe('raised');
    }
    for (let seed = 1; seed < 40; seed++) expect('relief' in generateQuoin(seed), `seed ${seed}`).toBe(false);
  });
  it('no band motif lays a second accent level (a recessed piece beside raised ones)', () => {
    const mixed = Object.keys(BAND_MOTIFS).filter((id) => motifReliefs(id).has('recessed'));
    expect(mixed).toEqual([]);
  });
});

/* ---- every accent piece takes the same signed lift ---- */
const BOARD = { templateId: 'template_10', W: 10, H: 14 };
const newBoard = (over) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), reliefIn: 0.125, ...over });
const frameOf = (r) => [...r.frameBricks, ...(r.archBricks || [])];
const isAccent = (b) => b.relief === 'raised' || b.relief === 'recessed';
const r9 = (v) => +(v || 0).toFixed(9);
/** The laid frame's plain level (every untagged / flush piece at one height on a one-kind board) and each accent's step from it. */
function steps(r) {
  const f = frameOf(r), plain = [...new Set(f.filter((b) => !isAccent(b)).map((b) => r9(b.heightOffset)))];
  expect(plain.length).toBe(1);
  return { plain: plain[0], accents: f.filter(isAccent).map((b) => ({ id: String(b.id), part: b.part || b.quoinPart || null, relief: b.relief, step: r9(b.heightOffset - plain[0]) })) };
}
const CASES = Object.freeze([
  // a real frame preset with band accents (Cornice dentil: raised dentils + the raised course) and a corner stone (Plain:
  // a stone that was Flush, so no accent, before)
  ['Cornice dentil + Plain corners', { frameBandPreset: 'dentil_cornice', frameQuoin: { type: 'plain' } }],
  // the arch head: the hood, the keystone and the springers (the spec's Plain springer, Flush before)
  ['Arch head', { frameBandPreset: 'arch_head' }],
]);

describe('every accent piece stands the one Accent lift from the plain pieces', () => {
  for (const [name, over] of CASES) {
    it(`${name}: +0.05 all rise, 0 all level, -0.05 all sink; plain pieces and outlines never move`, () => {
      const base = newBoard(over);
      const r0 = layBoard(base, BOARD), s0 = steps(r0);
      const before = new Map(frameOf(r0).map((b) => [String(b.id), b]));
      expect(s0.accents.some((a) => a.part === 'stone' || a.part === 'springer')).toBe(true); // a stone is among the accents
      for (const L of [0.05, 0, -0.05]) {
        const r = layBoard({ ...base, accentLiftIn: L }, BOARD), s = steps(r);
        expect(s.plain, `plain level at ${L}`).toBe(s0.plain);
        const wrong = s.accents.filter((a) => Math.abs(a.step - L) > 1e-9).map((a) => `${a.id} ${a.part} ${a.relief} ${a.step}`);
        expect(wrong, `${name} at ${L}`).toEqual([]);
        expect(s.accents.length).toBe(s0.accents.length);
        for (const b of frameOf(r)) expect(b.polygon, String(b.id)).toEqual(before.get(String(b.id)).polygon);
      }
    });
  }
  it('the same on a board saved on the absolute rule (Cornice dentil + Plain corners)', () => {
    const base = newBoard({ ...CASES[0][1], reliefRule: 'absolute' });
    for (const L of [0.05, 0, -0.05]) {
      const s = steps(layBoard({ ...base, accentLiftIn: L }, BOARD));
      expect(s.accents.filter((a) => Math.abs(a.step - L) > 1e-9).map((a) => `${a.id} ${a.step}`), `at ${L}`).toEqual([]);
    }
  });
});
