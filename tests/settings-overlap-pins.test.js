/**
 * settings-overlap's MIGRATIONS (Fred 2026-12-29, the owner's override of AGENTS.md rule 3: old boards open with the fixes):
 *  - 'one-accent-lift' folds the frame's frameAccentLiftIn and every accent's own levelIn into the ONE Accent lift
 *    (brickSettings.accentLiftIn). The value that wins keeps a typical board closest to how it looked:
 *      1. the frame's own Accent lift, when the user set one;
 *      2. else a board whose laid frame lays relief accents (motifs, arch, raised corners), or whose Wall raises a panel, keeps
 *         it ABSENT (those pieces stay exactly as laid: the rule's step, which follows the Height);
 *      3. else the first accent that is on (the Wall's Raised pattern, each band's, the strokes') keeps the level it carved.
 *  - 'grout-style-memory-retired' drops groutProfileBeforeStyle (Weathered no longer flips the joints, nothing reads it);
 *  - 'carve-follows-height' writes nothing (declared: heights only).
 * Pinned here: each fold case, Fred's real Armor board's numbers, and that none of the three moves a piece's outline,
 * sample or count (rule 3's LAY: only heights change).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { createHash } from 'node:crypto';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { accentLiftOf, frameLaysAccents } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { NEW_BRICK_HEIGHTS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const OURS = new Set(['one-accent-lift', 'grout-style-memory-retired', 'carve-follows-height']);
const clone = (o) => JSON.parse(JSON.stringify(o));
const migrate = (p, keep = () => true) => { for (const m of MIGRATIONS) if (keep(m.id) && m.when(p)) m.apply(p); return p; };
const FIX = JSON.parse(readFileSync('tests/fixtures/photo-removed-boards.json', 'utf8'));
const levelsLeft = (b) => [b.accent, b.brushAccent, ...(b.frameBandAccents || [])].filter((a) => a && typeof a === 'object' && 'levelIn' in a).length;

// a board already on the new heights (NEW_BRICK_HEIGHTS: a board saved since frame-accent-lift -- the only boards that can hold a
// frameAccentLiftIn; an older one opens on them first, 'new-brick-heights' clearing that field)
const NEW_HEIGHTS = Object.fromEntries(NEW_BRICK_HEIGHTS.keys.map((k) => [k, DEFAULT.brickSettings[k]]));
const board = (over, editorSvg) => ({ brickSettings: pascalLike({ ...NEW_HEIGHTS, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPatterns: [], seed: 7, pattern: 'stretcher',
  accent: { preset: 'none', levelIn: 0.0625, clicks: [] }, brushAccent: { preset: 'none', levelIn: 0.0625, clicks: [] }, ...over }), ...(editorSvg === undefined ? {} : { editorSvg }) });
const folded = (p) => { runMigrations(p); return p.brickSettings; };

describe("MIGRATIONS 'one-accent-lift': which value wins", () => {
  it('1. the frame\'s own Accent lift wins over every accent level', () => {
    const b = folded(board({ frameBandPreset: 'arch_banded', frameAccentLiftIn: 0.04, accent: { preset: 'checker', levelIn: 0.1, clicks: [] } }));
    expect(b.accentLiftIn).toBe(0.04);
    expect('frameAccentLiftIn' in b).toBe(false);
    expect(levelsLeft(b)).toBe(0);
  });
  it('2. a laid frame that lays accents keeps it absent: its raised pieces where they stood (the rule\'s step)', () => {
    const p = board({ frameBandPreset: 'dogtooth_band', accent: { preset: 'checker', levelIn: 0.1, clicks: [] } }, '<g data-brick="frame"></g><g data-brick="wall"></g>');
    expect(frameLaysAccents(p.brickSettings)).toBe(true);
    const b = folded(p);
    expect('accentLiftIn' in b).toBe(false);
    expect(levelsLeft(b)).toBe(0);
    expect(accentLiftOf(b).liftIn).toBeCloseTo(0.2 * b.reliefIn, 12); // ratio: the raised step, 0.2 x Height
  });
  it('2. a Wall raising a panel keeps it absent too (its turned units at the rule\'s step), even with a strokes\' level', () => {
    const b = folded(board({ frameBandPreset: null, accent: { preset: 'dogtoothPanel', levelIn: 0.1, clicks: [] }, brushAccent: { preset: 'checker', levelIn: -0.03, clicks: [] } }));
    expect('accentLiftIn' in b).toBe(false);
    expect(levelsLeft(b)).toBe(0);
  });
  it('3. no frame accent laid: the first accent that is on keeps the level it carved (Wall, then bands, then strokes)', () => {
    expect(folded(board({ frameBandPreset: null, accent: { preset: 'checker', levelIn: 0.05, clicks: [] }, brushAccent: { preset: 'checker', levelIn: -0.03, clicks: [] } })).accentLiftIn).toBe(0.05);
    expect(folded(board({ frameBandPreset: null, brushAccent: { preset: 'checker', levelIn: -0.03, clicks: [] } })).accentLiftIn).toBe(-0.03);
    // a frame preset that lays accents but is NOT laid on the board (its drawing has no frame pieces): the Wall's level
    expect(folded(board({ frameBandPreset: 'dogtooth_band', accent: { preset: 'checker', levelIn: 0.05, clicks: [] } }, '<g data-brick="wall"></g>')).accentLiftIn).toBe(0.05);
    // the level the mask carved: clamped to +-0.125 then (ACCENT_LEVEL_RANGE)
    expect(folded(board({ frameBandPreset: null, accent: { preset: 'checker', levelIn: 0.3, clicks: [] } })).accentLiftIn).toBe(0.125);
  });
  it('no accent on: absent, every retired level gone; a board with none of the old fields is left alone', () => {
    const b = folded(board({ frameBandPreset: null }));
    expect('accentLiftIn' in b).toBe(false);
    expect(levelsLeft(b)).toBe(0);
    const fresh = { brickSettings: { accentLiftIn: -0.02, accent: { preset: 'checker', clicks: [] } } };
    const m = MIGRATIONS.find((x) => x.id === 'one-accent-lift');
    expect(m.when(fresh)).toBe(false);
  });
  it('Fred\'s Armor board (zigzag_band, Height 0.165, band 2 sparseDots at the old 0.0625): its band accent takes the frame\'s step, 0.033', () => {
    const p = clone(FIX.Armor.P);
    expect(p.brickSettings.frameBandAccents[1]).toEqual({ preset: 'sparseDots', levelIn: 0.0625, clicks: [] });
    const b = folded(p);
    expect('accentLiftIn' in b).toBe(false);
    expect(levelsLeft(b)).toBe(0);
    const { liftIn, todayIn } = accentLiftOf(b);
    expect(liftIn).toBeCloseTo(0.033, 12); // was 0.0625 on its band-2 accent (the reported conflict: -0.0295 in)
    expect(todayIn).toBeCloseTo(0.2 * 0.165, 12);
  });
});

describe("MIGRATIONS 'grout-style-memory-retired' and 'carve-follows-height'", () => {
  it('the remembered profiles go; each joint keeps the profile it holds', () => {
    const p = board({ groutProfileBeforeStyle: { wall: 'flush', frame: null, brush: null }, groutProfileByElement: { wall: 'recessed', frame: null, brush: null } });
    const b = folded(p);
    expect('groutProfileBeforeStyle' in b).toBe(false);
    expect(b.groutProfileByElement).toEqual({ wall: 'recessed', frame: null, brush: null });
  });
  it('carve-follows-height writes nothing (heights only, on the record)', () => {
    const m = MIGRATIONS.find((x) => x.id === 'carve-follows-height');
    expect(m.when({ brickSettings: {} })).toBe(false);
  });
});

/* LAY unchanged (AGENTS.md rule 3): the boards laid after every other migration vs after these three too -- each piece's
 * outline, sample and count the same (heights are the change). */
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const outlines = (r) => {
  const of = (list) => list.map((b) => [b.polygon.map((q) => [r5(q.x), r5(q.y)]), b.sampleId || null, b.relief || null]);
  const h = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
  return `${r.frameBricks.length}/${(r.archBricks || []).length}/${r.bricks.length}:${h(of(r.frameBricks))}:${h(of(r.archBricks || []))}:${h(of(r.bricks))}`;
};
describe('the three entries move no piece (outline, sample, count)', () => {
  const CASES = [
    ['Armor (Fred\'s, zigzag_band)', () => clone(FIX.Armor.P), { templateId: 'template_3', W: 7, H: 10 }],
    ['Banded arch + Dogtooth band + Long & short corners, Wall Raised pattern', () => board({ frameBandPreset: 'arch_banded',
      frameBandAccents: [{ preset: 'checker', levelIn: 0.05, clicks: [] }], frameQuoin: { type: 'long_short' }, accent: { preset: 'checker', levelIn: 0.1, clicks: [] },
      groutProfileBeforeStyle: { wall: 'flush', frame: null, brush: null } }), { templateId: null, W: 9, H: 12 }],
    ['Dogtooth band, frameAccentLiftIn -0.03, a panel Wall', () => board({ frameBandPreset: 'dogtooth_band', frameAccentLiftIn: -0.03,
      accent: { preset: 'dogtoothPanel', levelIn: 0.0625, clicks: [] } }), { templateId: null, W: 9, H: 12 }],
  ];
  for (const [name, make, size] of CASES) it(name, () => {
    const before = migrate(make(), (id) => !OURS.has(id)).brickSettings;
    const after = migrate(make()).brickSettings;
    expect(after).not.toEqual(before); // (the entries did run)
    expect(outlines(layBoard(after, size))).toBe(outlines(layBoard(before, size)));
  });
});
