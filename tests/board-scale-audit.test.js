/**
 * Board size "Scale to fit" AUDIT (Fred 2026-12-30, "verify that the scale after resizing boards works correctly, in detail";
 * core/board-scale.js BOARD_SCALE_TYPES, commit f748f69c). Each test pins a defect MEASURED on main 963a1228 -- it fails there
 * and passes once the scale handles the case. Read back through the app's own readers (the accent picker, the rim reader),
 * never by restating the scaler's arithmetic. Evidence: .evidence/board-scale-audit/ (tools/repro/board_scale_audit.mjs).
 */
import { describe, it, expect } from 'vitest';
import * as BS from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { accentedRunIndices, elementAccents } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { rimWidthOf } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { TOOLING_DEFAULTS } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { computePattern } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-lattice-pattern.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { elementSize, elementGroutWidth, elementEdgeRadius, buildRibbonPrimitives, frameBandsOf, brushBandsOf, brickLayInput, elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { openStackDepth } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import * as ARCH from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
const { ARCH_SPECS, ARCH_INCH_KEYS } = ARCH;

const RESOLVE = { elementSize, elementGroutWidth, elementEdgeRadius };
const B79 = { w: 7, h: 9 }, B3545 = { w: 3.5, h: 4.5 };
const S = 0.5; // 7 x 9 -> 3.5 x 4.5
const ctx = BS.boardScaleContext(S, B79, B3545);
const fresh = () => JSON.parse(JSON.stringify(DEFAULT.brickSettings));

// one Frame band's run down the left side of a 7 x 9 board (editor inches, top-left origin): six bricks, row 0, pieces 0..5
const band = [0, 1, 2, 3, 4, 5].map((i) => ({ row: 0, piece: i,
  polygon: [{ x: 0.1, y: 1 + i * 1.1 }, { x: 0.6, y: 1 + i * 1.1 }, { x: 0.6, y: 2 + i * 1.1 }, { x: 0.1, y: 2 + i * 1.1 }] }));
const scaledBand = band.map((b) => ({ ...b, polygon: b.polygon.map((p) => ctx.editor(p)) })); // the same bricks laid at s

describe('Frame band accents (Click bricks) follow their bricks', () => {
  it('a click on band 0\'s 4th brick picks that brick again after Scale to fit 7 x 9 -> 3.5 x 4.5', () => {
    const bs = { ...fresh(), frameBandAccents: [{ preset: 'custom', clicks: [{ x: 0.35, y: 1 + 3 * 1.1 + 0.5 }] }] };
    expect([...accentedRunIndices(band, elementAccents(bs).frameBands[0])]).toEqual([3]); // the board as laid
    const out = BS.scaleBrickSettings(bs, ctx, RESOLVE);
    // main: the click stays at (0.35, 4.8) -- outside every scaled brick (x 0.05..0.3): the accent is lost
    expect([...accentedRunIndices(scaledBand, elementAccents(out).frameBands[0])]).toEqual([3]);
  });
});

describe('Back = Rim: the rim band (a width in the plane, inside the frame outline) scales like the Flatten band', () => {
  it('rimWidthIn reads s x its value after Scale to fit', () => {
    const p = { ...DEFAULT, backMode: 'rim', rimWidthIn: 0.75, bandWidthIn: 0.5 };
    const after = { ...p, ...BS.scaleBoardContent(p, ctx) };
    expect(after.bandWidthIn).toBeCloseTo(0.5 * S, 9); // the Flatten band's width scales (declared)
    expect(rimWidthOf(after)).toBeCloseTo(0.75 * S, 9); // main: 0.75 -- a 3/4 in rim on a half-size board
  });
});

describe('band presets declared in fixed inches (library.js BRUSH_PRESETS / FRAME_PRESETS widthIn) keep their courses', () => {
  // the laid band stack (contour-bands.js openStackDepth: rows = round(widthIn / course)), read through the app's own resolvers
  const stack = (bs, kind, bandsOf) => { const e = elementSettings(bs, kind); return openStackDepth(bandsOf(bs), { set: resolvedSetFor(e), scale: scaleFor(e) }); };
  it('Brush "2 wide" (stretcher_2_running): the stroke is s x as wide, same courses, after Scale to fit', () => {
    const bs = { ...fresh(), brushBandPreset: 'stretcher_2_running' };
    const a = stack(bs, 'brush', brushBandsOf), b = stack(BS.scaleBrickSettings(bs, ctx, RESOLVE), 'brush', brushBandsOf);
    // main: 1 course 0.333 in -> 2 courses 0.333 in (the band's 0.4 in stays: half-size bricks fit twice)
    expect({ rows: b.rows, depthIn: +b.depthIn.toFixed(4) }).toEqual({ rows: a.rows, depthIn: +(a.depthIn * S).toFixed(4) });
  });
  it('Brick frame "three_band": the band stack is s x as deep after Scale to fit', () => {
    const bs = { ...fresh(), frameBandPreset: 'three_band' };
    const a = stack(bs, 'frame', frameBandsOf), b = stack(BS.scaleBrickSettings(bs, ctx, RESOLVE), 'frame', frameBandsOf);
    // main: 3.167 in -> 1.917 in (x0.61, not x0.5)
    expect(b.depthIn).toBeCloseTo(a.depthIn * S, 4);
  });
});

describe('Lattice: a rail pattern laid "every N rows" keeps its rails', () => {
  it('rails every 2 rows from row 1 still lay after Scale to fit (rails.offset is a ROW index, not inches)', () => {
    const layer = { id: '5', name: 'Lattice 1', pattern: { spacing: 0.25, seed: 7, rails: { mode: 'every', every: 2, offset: 1 }, ties: { mode: 'density', density: 0.4 } } };
    const out = BS.scaleEditorLayer(layer, ctx);
    // the same lattice grid (28 x 36 cells: 7 x 9 at 0.25 in, 3.5 x 4.5 at the scaled 0.125 in)
    const ext = { iMin: 0, jMin: 0, iMax: 28, jMax: 36 };
    const rails = (pattern) => computePattern(pattern, { extent: ext }).segments.filter((g) => (g.kind || g.type) === 'rail').length;
    expect(rails(layer.pattern)).toBe(18);
    // main: LATTICE_LENGTH_PATHS scales 'rails.offset' 1 -> 0.5, and (j - 0.5) % 2 is never 0: every rail is gone
    expect(rails(out.pattern)).toBe(18);
  });
});

// ── detection only (no behaviour change): every inch-valued field is DECLARED -- scaled by the table, or on a declared
// no-scale list in core/board-scale.js (a depth, a tool setting, the terrain). A new inch field fails here until it is
// classified (the same idea as the ENGINE_OPTIONS completeness test). ──────────────────────────────────────────────────
/** P keys holding inches that are not named *In (the codebase's inch convention). */
const INCH_KEYS_NOT_NAMED_IN = ['thickness', 'stampEdgeFilletRadius', 'smoothRadius', 'bottomSmoothRadius', 'sculptTopRadius', 'sculptBotRadius',
  'extraThickenThin', 'extraThickenThinFalloff', 'thickenYellowOffset'];
const BOARD_SIZE = ['widthIn', 'heightIn'];
/** brickSettings fields holding inches or board points, each with a probe value of its real shape. */
const BRICK_INCH_FIELDS = {
  sizeByElement: { wall: 1, frame: 1, brush: 1 }, grout: { widthIn: 0.05, depthIn: 0.05 }, groutByElement: { wall: 0.05, frame: 0.05, brush: 0.05 },
  groutDepthByElement: { wall: 0.05, frame: 0.05, brush: 0.05 }, edgeByElement: { wall: 0.03, frame: 0.03, brush: 0.03 },
  heights: [{ id: 'h', level: 0.05, pick: 'points', points: [{ x: 1, y: 1 }] }], frameBlocks: [{ id: 'b', x: 1, y: 1 }],
  removals: [{ id: 'r', kind: 'wall', pick: 'points', points: [{ x: 1, y: 1 }] }],
  groutPaint: { color: null, paintInsetIn: 0.02 }, groutPaintByElement: { wall: { color: null, paintInsetIn: 0.02 }, frame: null, brush: null },
  reliefIn: 0.125, topRoundIn: 0.01, wearIn: 0.01, raisedLevelIn: 0.0625, elementLevelIn: { wall: 0.1, frame: 0.1 }, accentLiftIn: 0.05,
  accent: { preset: 'custom', clicks: [{ x: 1, y: 1 }] }, brushAccent: { preset: 'custom', clicks: [{ x: 1, y: 1 }] },
  frameBandAccents: [{ preset: 'custom', clicks: [{ x: 1, y: 1 }] }], wallAreaWidthIn: 1,
  frameQuoin: { type: 'custom', size: 1.5, edge: 'chamfer', edgeIn: 0.08 },
};
const declared = (name) => (Array.isArray(BS[name]) ? BS[name] : BS[name] && typeof BS[name] === 'object' ? Object.keys(BS[name]) : []);

describe('completeness: every inch-valued field is classified (scaled, or declared no-scale)', () => {
  it('P: every inch key is in BOARD_SCALE_TYPES or BOARD_NO_SCALE_KEYS', () => {
    const scaled = new Set(BS.BOARD_SCALE_TYPES.map((t) => t.key));
    const noScale = new Set(declared('BOARD_NO_SCALE_KEYS'));
    const inch = Object.keys(DEFAULT).filter((k) => /In$/.test(k) || INCH_KEYS_NOT_NAMED_IN.includes(k)).filter((k) => !BOARD_SIZE.includes(k));
    const unclassified = inch.filter((k) => !scaled.has(k) && !noScale.has(k));
    const both = inch.filter((k) => scaled.has(k) && noScale.has(k));
    expect({ unclassified, both }).toEqual({ unclassified: [], both: [] });
  });
  it('brickSettings: every inch / board-point field is scaled by scaleBrickSettings or in BRICK_NO_SCALE_FIELDS', () => {
    const noScale = new Set(declared('BRICK_NO_SCALE_FIELDS'));
    const unclassified = [], both = [];
    for (const [f, probe] of Object.entries(BRICK_INCH_FIELDS)) {
      const out = BS.scaleBrickSettings({ ...fresh(), [f]: probe }, ctx, RESOLVE);
      const changed = JSON.stringify(out[f]) !== JSON.stringify(probe);
      if (!changed && !noScale.has(f)) unclassified.push(f);
      if (changed && noScale.has(f)) both.push(f);
    }
    expect({ unclassified, both }).toEqual({ unclassified: [], both: [] });
  });
  it('a layer\'s tooling: every number is in LAYER_LENGTH_FIELDS or LAYER_NO_SCALE_FIELDS', () => {
    const noScale = new Set(declared('LAYER_NO_SCALE_FIELDS'));
    const nums = Object.keys(TOOLING_DEFAULTS).filter((k) => typeof TOOLING_DEFAULTS[k] === 'number');
    const unclassified = nums.filter((k) => !BS.LAYER_LENGTH_FIELDS.includes(k) && !noScale.has(k));
    expect(unclassified).toEqual([]);
  });
  it('every brickSettings key named *In is declared (BRICK_SCALE_FIELDS or BRICK_NO_SCALE_FIELDS), each with a one-word reason', () => {
    const scale = BS.BRICK_SCALE_FIELDS || {}, noScale = BS.BRICK_NO_SCALE_FIELDS || {};
    const inch = Object.keys(DEFAULT.brickSettings).filter((k) => /In$/.test(k));
    expect(inch.filter((k) => !(k in scale) && !(k in noScale))).toEqual([]);
    expect(Object.keys(scale).filter((k) => k in noScale)).toEqual([]);
    expect([...Object.values(scale), ...Object.values(noScale)].filter((w) => !/^[a-z]+$/.test(w))).toEqual([]);
  });
  it('every P key the scale table scales says why (one word), and none is also declared no-scale', () => {
    expect(BS.BOARD_SCALE_TYPES.filter((t) => !/^[a-z]+$/.test(t.why || '')).map((t) => t.key)).toEqual([]);
    expect(Object.values(BS.BOARD_NO_SCALE_KEYS || {}).filter((w) => !/^[a-z]+$/.test(w))).toEqual([]);
  });
  it('every *In key of every arch spec is one of ARCH_INCH_KEYS (the inches Scale to fit carries, arch-surround.js archSpecAt)', () => {
    const keys = new Set(ARCH_INCH_KEYS || []);
    const stray = Object.entries(ARCH_SPECS).flatMap(([id, spec]) => Object.keys(spec).filter((k) => /In$/.test(k) && !keys.has(k)).map((k) => `${id}.${k}`));
    expect(stray).toEqual([]);
  });
});

// ── the arch on Fred's board shape (template_3, Stepped arch, Rosette corners), laid by the app's own lay path
// (brickLayInput -> generateBricks) before and after the scaler: every piece should be the same piece at s ─────────────

function layFrame(record, settings, W, H) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record, board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const r = generateBricks(brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings) }));
  return [...r.frameBricks, ...(r.archBricks || [])];
}
const boxW = (pg) => Math.max(...pg.map((p) => p.x)) - Math.min(...pg.map((p) => p.x));

describe('Stepped arch on template_3: the arch\'s own stones scale with the board', () => {
  it('the keystone is s x as wide after Scale to fit 7 x 9 -> 3.5 x 4.5 (as every brick, joint and the frame are)', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_3' });
    const bs = { ...fresh(), frameBandPreset: 'arch_stepped', frameQuoin: 'rosette' };
    const before = layFrame(rec, bs, 7, 9);
    const after = layFrame(normalizeFrameRecord(BS.scaleFrameRecord(rec, ctx)), BS.scaleBrickSettings(bs, ctx, RESOLVE), 3.5, 4.5);
    const kb = before.find((b) => b.part === 'keystone'), ka = after.find((b) => b.part === 'keystone');
    expect(kb).toBeTruthy(); expect(ka).toBeTruthy();
    // main: 0.64 in before (arch-surround.js keystoneHalfIn 0.32, an absolute inch constant) and STILL 0.64 in on the half-size
    // board, where the bricks beside it are half as long
    expect(boxW(ka.polygon) / boxW(kb.polygon)).toBeCloseTo(S, 2);
  });
  it('template_11, Stepped arch all around + Long & short corners: the half-size board lays the same pieces, each at s', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_11' });
    const bs = { ...fresh(), frameBandPreset: 'arch_stepped_all', frameQuoin: 'long_short' };
    const before = layFrame(rec, bs, 7, 9);
    const after = layFrame(normalizeFrameRecord(BS.scaleFrameRecord(rec, ctx)), BS.scaleBrickSettings(bs, ctx, RESOLVE), 3.5, 4.5);
    const parts = (l) => l.reduce((o, b) => { const k = b.part || 'band'; o[k] = (o[k] || 0) + 1; return o; }, {});
    // main: 79 pieces -> 56 (side 54 -> 37, voussoirShort 6 -> 4, step 6 -> 4, voussoirLong 4 -> 2): the frame outline,
    // bricks and joints all scale exactly, the arch's fixed-inch stones (keystone / springers) do not
    expect(parts(after)).toEqual(parts(before));
    const area = (pg) => { let a = 0; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) a += (pg[j].x + pg[i].x) * (pg[j].y - pg[i].y); return Math.abs(a / 2); };
    const total = (l) => l.reduce((t, b) => t + area(b.polygon), 0);
    expect(total(after)).toBeCloseTo(total(before) * S * S, 2);
  });
});

describe('Quoin presets: the 1.1 in quoin block (contour-bands.js QUOIN_BLOCK_IN) scales with the board', () => {
  it.each(['three_band_quoin', 'quoin_corners', 'soldier_stretcher_quoin'])('template_3 %s: same pieces, the biggest stone s^2 as big, after Scale to fit', (preset) => {
    const rec = normalizeFrameRecord({ templateId: 'template_3' });
    const bs = { ...fresh(), frameBandPreset: preset };
    const before = layFrame(rec, bs, 7, 9);
    const after = layFrame(normalizeFrameRecord(BS.scaleFrameRecord(rec, ctx)), BS.scaleBrickSettings(bs, ctx, RESOLVE), 3.5, 4.5);
    const area = (pg) => { let a = 0; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) a += (pg[j].x + pg[i].x) * (pg[j].y - pg[i].y); return Math.abs(a / 2); };
    const biggest = (l) => Math.max(...l.map((b) => area(b.polygon)));
    // before the fix: 68 pieces -> 44 and the biggest stone stayed 1.1 x 1.1 in (1.21 sq in) on the half-size board
    expect(after.length).toBe(before.length);
    expect(biggest(after)).toBeCloseTo(biggest(before) * S * S, 3);
  });
});

describe('Curve-end stones (Corners pick "Stones at curve ends", contour-bands.js CURVE_END_STONE_IN) scale with the board', () => {
  it('template_11 three_band + Long & short with curve ends on: the same curve-end stones, each s^2 as big, after Scale to fit', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_11' });
    const bs = { ...fresh(), frameBandPreset: 'three_band', frameQuoin: { type: 'long_short', size: 1.5, curveEnds: 'on' } };
    const before = layFrame(rec, bs, 7, 9);
    const after = layFrame(normalizeFrameRecord(BS.scaleFrameRecord(rec, ctx)), BS.scaleBrickSettings(bs, ctx, RESOLVE), 3.5, 4.5);
    const area = (pg) => { let a = 0; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) a += (pg[j].x + pg[i].x) * (pg[j].y - pg[i].y); return Math.abs(a / 2); };
    const stones = (l) => l.filter((b) => String(b.id).startsWith('quoin-curve-end-')).map((b) => area(b.polygon)).sort((a, b) => a - b);
    const sb = stones(before), sa = stones(after);
    expect(sb.length).toBeGreaterThan(0);
    // before the fix: the stone stayed 0.768 in along the band (1.2 x the 0.32 in keystone half, an absolute inch constant)
    // while the band's depth halved -- each stone ~s as big, not s^2
    expect(sa.length).toBe(sb.length);
    sa.forEach((a, k) => expect(a / sb[k]).toBeCloseTo(S * S, 2));
  });
});
