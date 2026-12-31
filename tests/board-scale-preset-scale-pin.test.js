/**
 * Board-scale fix (AGENTS.md rule 3: saved boards must not change): Scale to fit now scales the inches a band preset and an
 * arch declare (library.js FRAME_PRESETS / BRUSH_PRESETS widthIn, arch-surround.js ARCH_SPECS *In) through ONE stored
 * factor, brickSettings.presetScale. A board saved without it (every board before the fix) reads 1: it re-lays exactly as
 * on the base. Digests taken on origin/main 963a1228 (PIN_PRESET_SCALE=1) through the app's own path (runMigrations ->
 * frameBandsOf -> brickLayInput -> generateBricks), as the other saved-board pins do; presetScale 1 written explicitly
 * lays the same.
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { laySurround } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/inset-surround.js';
import { buildRibbonPrimitives, frameBandsOf, brushBandsOf, brickLayInput, elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/board-scale-preset-scale-pin.json';
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const round = (pieces) => pieces.map((b) => [b.part || '', b.setId ?? '', +(b.heightOffset || 0).toFixed(5), b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])]);

/** [label, template, W, H, saved brickSettings] -- every preset inch the fix reads: band widths, keystone / springers /
 *  sill blocks (rowlock_keystone), the gauged keystone, the stepped arch on Fred's board shape and all around */
const BOARDS = [
  ['T3 7x9 stepped arch + rosette 1.25in (Fred)', 'template_3', 7, 9, { frameBandPreset: 'arch_stepped', frameQuoin: 'rosette', brickLengthIn: 1.25 }],
  ['T11 7x9 stepped arch all around + long & short', 'template_11', 7, 9, { frameBandPreset: 'arch_stepped_all', frameQuoin: 'long_short' }],
  // (the Keystone portal + sills row is dropped: its arch sill is one stone now on every board -- Fred 2026-12-31, "saved boards, I don't care"; tests/portal-sill-one-stone.test.js)
  ['T2 9x12 keystone 1in', 'template_2', 9, 12, { frameBandPreset: 'arch_keystone', brickLengthIn: 1 }],
  ['T2 7x9 gauged arch 1in', 'template_2', 7, 9, { frameBandPreset: 'arch_gauged', brickLengthIn: 1 }],
  ['T3 7x9 three band', 'template_3', 7, 9, { frameBandPreset: 'three_band' }],
  ['T3 7x9 three band quoin', 'template_3', 7, 9, { frameBandPreset: 'three_band_quoin' }],
  ['T3 7x9 header band', 'template_3', 7, 9, { frameBandPreset: 'header_band' }],
  ['T1 4x6 single soldier', 'template_1', 4, 6, { frameBandPreset: 'single_soldier' }],
];

const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
function settingsOf(over, extra) {
  const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', ...over } };
  runMigrations(saved);
  return { ...saved.brickSettings, ...extra };
}
function digest(templateId, W, H, over, extra = {}) {
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const settings = settingsOf(over, extra);
  const r = generateBricks(brickLayInput(editorOf(W, H), settings, { primitives, bands: frameBandsOf(settings, templateId), templateId }));
  const frame = round([...r.frameBricks, ...(r.archBricks || [])]);
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(round(r.bricks))}:${r.archStep ?? '-'}:${r.archFit ?? '-'}`;
}
/** the Brush's bands (its stroke's band stack) and an inset window's surround (inset-surround.js), at a preset */
const brushDigest = (preset, extra = {}) => sha(brushBandsOf(settingsOf({ brushBandPreset: preset }, extra)));
function surroundDigest(preset, extra = {}) {
  const settings = settingsOf({}, extra), e = elementSettings(settings, 'frame');
  const res = laySurround({ rect: { x1: 2, y1: 2, x2: 5, y2: 6 }, preset, corner: 'mitre', ...(extra.presetScale ? { presetScale: extra.presetScale } : {}) },
    { set: resolvedSetFor(e), seed: 1, scale: scaleFor(e) });
  return res ? `${res.bricks.length}:${+res.depthIn.toFixed(5)}:${sha(round(res.bricks))}` : 'null';
}

describe('brickSettings.presetScale: a board saved without it lays exactly as on the base', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  const check = (label, value) => {
    got[label] = value;
    if (process.env.PIN_PRESET_SCALE === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], `${label}: pinned on the base`).toBeTruthy();
    expect(value).toBe(pinned[label]);
  };
  it.each(BOARDS)('%s', (label, templateId, W, H, over) => {
    check(label, digest(templateId, W, H, over));
    if (process.env.PIN_PRESET_SCALE !== '1') expect(digest(templateId, W, H, over, { presetScale: 1 })).toBe(pinned[label]);
  });
  it.each(['stretcher_1', 'stretcher_2_running', 'flemish_soldier_flemish_3'])('Brush %s bands', (preset) => {
    check(`brush ${preset}`, brushDigest(preset));
    if (process.env.PIN_PRESET_SCALE !== '1') expect(brushDigest(preset, { presetScale: 1 })).toBe(pinned[`brush ${preset}`]);
  });
  it.each(['three_band', 'single_soldier'])('inset window surround %s', (preset) => {
    check(`surround ${preset}`, surroundDigest(preset));
  });
});
