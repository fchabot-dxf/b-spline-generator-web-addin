/**
 * Fred 2026-12-31, the band-fit ruling. On an "Arch all around" board (template_2 Narrow Neck, portrait 4.75 x 7, Bottom edge
 * on, Corners Long & short) a frame Brick size of 0.6 laid the arch's hood + two rings without the hood and 0.625 one ring only:
 * a whole band came and went with a 1/40 in change. Offered (A) keep every band and shrink them or (B) keep dropping but say so,
 * he answered: "i want neither a or b, i want to keep the band in any size..". THE CAUSE: arch-surround.js layArch's LADDER --
 * tryStack rejected the full rung because the head arch's two springers overlapped the keystone on the short neck (springers the
 * all-around mode then throws away for its own fitted stones), so the next, shallower rung was laid. The band presets had the same
 * rule in contour-bands.js (fitBandStack: a third of the narrowest gap; narrowSingleBand).
 * NOW: a NEW board (core/state.js frameBandFit 'keep') lays every band and every arch row at any size, the crowding detected
 * (bandsCrowded / archCrowded), never fixed. A board saved before reads 'fit' (main/app-init.js MIGRATIONS 'frame-band-fit-legacy')
 * and lays exactly as it did -- pinned below from the base before the change (PIN_BAND_KEEP=1 on 904fae36).
 * And Fred's follow-up ("i also want to decide how many band there are myself, why is that hardcoded"): the Brick frame's Bands
 * count, brickSettings.frameBandCount (absent = the preset's own count, every saved board).
 * Every board is laid through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks).
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations, MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/frame-band-keep-all-pins.json';
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const round = (pieces) => pieces.map((b) => [b.part || '', b.bandIndex ?? '', b.setId ?? '', +(b.heightOffset || 0).toFixed(5), b.relief || '',
  b.quoinLook ? JSON.stringify(b.quoinLook) : '', b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])]);

/** A board's lay: `fresh` = a NEW board (core/state.js DEFAULT's brickSettings), else a SAVED one (only the keys it carries). */
function lay(templateId, W, H, over, fresh = false) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const base = fresh ? structuredClone(DEFAULT.brickSettings) : { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond' };
  const saved = { brickSettings: { ...base, ...over } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings, templateId), templateId }));
  return { r, settings };
}
const digest = (r) => {
  const frame = round([...r.frameBricks, ...(r.archBricks || [])]);
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(round(r.bricks))}:${r.archStep ?? '-'}:${r.archFit ?? '-'}:${r.bandsReduced ? r.bandsReduced.kept : '-'}`;
};
/** the arch's rows laid: its hood / ring pieces' distinct bands */
const archRows = (r) => new Set((r.archBricks || []).filter((b) => b.part === 'hood' || b.part === 'ring').map((b) => b.bandIndex)).size;
const frameBands = (r) => new Set(r.frameBricks.map((b) => b.bandIndex)).size;

/** Fred's board (his shots 34 / 35): Arch all around, Bottom edge on, Corners Long & short, the frame's Brick size */
const FRED = (size) => ({ frameBandPreset: 'arch_keystone_all', frameQuoin: { type: 'long_short' }, frameBottomEdge: true, sizeByElement: { frame: size } });
const FRED_BOARD = ['template_2', 4.75, 7];

describe("Fred's board: a NEW Arch all around board keeps every row at 0.6 and at 0.625", () => {
  it.each([0.6, 0.625])('frame Brick size %s in: the full rung (hood + two rings), nothing reduced', (size) => {
    const { r, settings } = lay(...FRED_BOARD, FRED(size), true);
    expect(settings.frameBandFit).toBe('keep');
    expect(r.archFit).toBeUndefined();
    expect(r.archStep, 'no ladder step down').toBe(0);
    expect(archRows(r), 'hood + two rings').toBe(3);
  });
  it('the same row count at both sizes', () => {
    expect(archRows(lay(...FRED_BOARD, FRED(0.6), true).r)).toBe(archRows(lay(...FRED_BOARD, FRED(0.625), true).r));
  });
});

/** a band preset the fit rule reduces: three_band on template_2 7 x 9 at 1.25 in (T86 item 28's own case), a lone band it narrows */
const THREE = { frameBandPreset: 'three_band', sizeByElement: { frame: 1.25 } };
describe('a NEW band-preset board lays every band as requested (no fit rule), the crowding detected', () => {
  it('three_band, template_2 7x9 at 1.25 in: a saved board drops bands, a new one lays all three', () => {
    const saved = lay('template_2', 7, 9, THREE).r;
    expect(saved.bandsReduced && saved.bandsReduced.kept, 'the saved board keeps the fit rule').toBeLessThan(3);
    const fresh = lay('template_2', 7, 9, THREE, true).r;
    expect(fresh.bandsReduced).toBeUndefined();
    expect(frameBands(fresh)).toBe(3);
  });
  it('at a size truly too big (three_band at 2.5 in on template_2 4x6) every band still lays and the note says they meet', () => {
    const { r } = lay('template_2', 4, 6, { frameBandPreset: 'three_band', sizeByElement: { frame: 2.5 } }, true);
    expect(r.bandsReduced).toBeUndefined();
    expect(frameBands(r)).toBe(3);
    expect(r.bandsCrowded && r.bandsCrowded.depthIn).toBeGreaterThan(r.bandsCrowded.gapIn / 2);
  });
});

describe('saved boards (AGENTS rule 3): laid exactly as before the ruling (digests from the base, 904fae36)', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  const BOARDS = [
    ["saved T2 4.75x7 Arch all around Long & short 0.6 (ladder step 1)", ...FRED_BOARD, FRED(0.6)],
    ["saved T2 4.75x7 Arch all around Long & short 0.625 (ladder step 2)", ...FRED_BOARD, FRED(0.625)],
    ['saved T2 7x9 three_band 1.25 (bands reduced)', 'template_2', 7, 9, THREE],
    ['saved T9 7x9 single_soldier 1.5 (a lone band)', 'template_9', 7, 9, { frameBandPreset: 'single_soldier', sizeByElement: { frame: 1.5 } }],
    ['saved T2 9x12 english_frame 1 (fits: no count)', 'template_2', 9, 12, { frameBandPreset: 'english_frame', sizeByElement: { frame: 1 } }],
    ['saved T2 9x12 arch_head_all 1 (fits: no count)', 'template_2', 9, 12, { frameBandPreset: 'arch_head_all', sizeByElement: { frame: 1 } }],
  ];
  it.each(BOARDS)('%s', (label, templateId, W, H, over) => {
    got[label] = digest(lay(templateId, W, H, over).r);
    if (process.env.PIN_BAND_KEEP === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], 'pinned').toBeTruthy();
    expect(got[label]).toBe(pinned[label]);
  });
  it("MIGRATIONS 'frame-band-fit-legacy': a saved board without the key reads 'fit'; a new board is 'keep'; one that holds a value keeps it", () => {
    expect(MIGRATIONS.some((m) => m.id === 'frame-band-fit-legacy')).toBe(true);
    const saved = { brickSettings: { frameBandPreset: 'three_band' } };
    runMigrations(saved);
    expect(saved.brickSettings.frameBandFit).toBe('fit');
    expect(DEFAULT.brickSettings.frameBandFit).toBe('keep');
    const kept = { brickSettings: { frameBandFit: 'keep' } };
    runMigrations(kept);
    expect(kept.brickSettings.frameBandFit).toBe('keep');
  });
});

describe('the Bands count (brickSettings.frameBandCount): how many bands the frame lays', () => {
  it.each([[1, 1], [3, 3], [5, 5]])('english_frame (3 bands), count %s: lays %s bands', (n, want) => {
    const { r } = lay('template_2', 9, 12, { frameBandPreset: 'english_frame', sizeByElement: { frame: 1 }, frameBandCount: n }, true);
    expect(frameBands(r)).toBe(want);
  });
  it('more bands repeat the preset\'s own sequence inward (english_frame at 5: header, 2-course stretcher, header | header, 2-course stretcher)', () => {
    const { r } = lay('template_2', 9, 12, { frameBandPreset: 'english_frame', sizeByElement: { frame: 1 }, frameBandCount: 5 }, true);
    // each band's courses and its pieces per course (a header course has about L / H times the pieces of a stretcher course)
    const of = (i) => { const ps = r.frameBricks.filter((b) => b.bandIndex === i), rows = new Set(ps.map((b) => b.rowIndex)).size; return { rows, perCourse: ps.length / rows }; };
    const b = [0, 1, 2, 3, 4].map(of);
    expect(b.map((x) => x.rows)).toEqual([1, 2, 1, 1, 2]);
    expect(b[0].perCourse, 'band 1 a header course, band 2 stretcher courses').toBeGreaterThan(1.5 * b[1].perCourse);
    expect(b[3].perCourse, 'band 4 repeats band 1 (header)').toBeGreaterThan(1.5 * b[4].perCourse);
    expect(b[2].perCourse, 'band 3 a header course').toBeGreaterThan(1.5 * b[4].perCourse);
  });
  it.each([[1, 1], [3, 3], [5, 5]])('Arch all around (hood + 2 rings), count %s: lays %s arch rows', (n, want) => {
    const { r } = lay('template_2', 9, 12, { ...FRED(1), frameBandCount: n }, true);
    expect(r.archFit).toBeUndefined();
    expect(archRows(r)).toBe(want);
  });
  it.each([['english_frame', 3], ['arch_keystone_all', 3], ['arch_head_all', 3]])('%s: the preset\'s own count (%s) lays byte-identically to none', (preset, n) => {
    const over = { frameBandPreset: preset, sizeByElement: { frame: 1 } };
    expect(digest(lay('template_2', 9, 12, { ...over, frameBandCount: n }, true).r)).toBe(digest(lay('template_2', 9, 12, over, true).r));
  });
});
