/**
 * Bricks audit bug 2 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f: a stroke re-picked "2-wide (Running bond)" on
 * the Strokes layer carved a heightmap identical to its 1-wide one, both boards). Cause: the Brush presets declare their band
 * WIDTH in inches (core/bricks/library.js BRUSH_PRESETS: 1-wide 0.2 in, 2-wide 0.4 in) and the rows are that width over the
 * scaled course -- at the Brush's default size (1.25 in: a 0.333 in course) both snap to ONE row. The picker's labels say
 * bricks wide: a pick now writes the courses it names into the stroke's Stripes (editor-brick-tool.js BRUSH_STRIPES, the
 * one-band courses override), declared on the picker list. A saved stroke keeps its own settings and lays as before.
 * The REAL palette body and the REAL stroke engine (bricksForStroke); only the lay calls of the Wall / Frame are mocked.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 0, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { bricksForStroke, elementSize, elementSetId, BRUSH_STRIPES, STROKE_LAY } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const STROKE = [{ x: 0, y: 0 }, { x: 4, y: 0 }]; // a straight 4 in stroke
// a stroke frozen from the panel as the Brush tool freezes one (brickBrushHandler.finish: settings + the tool's overrides)
const frozen = () => ({ ...P.brickSettings, setId: elementSetId(P.brickSettings, 'brush'), brickLengthIn: elementSize(P.brickSettings, 'brush'),
  [STROKE_LAY.key]: STROKE_LAY.current });
const rowsOf = (bricks) => new Set(bricks.map((b) => Math.round(b.polygon.reduce((s, p) => s + p.y, 0) / b.polygon.length * 100))).size;

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {}, _layers: [], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
  selectBrickRegion('strokes');
});

describe('the Brush "Width / pattern" picks lay the courses they name (audit bug 2)', () => {
  beforeEach(() => { P.brickSettings.sizeByElement = { ...(P.brickSettings.sizeByElement || {}), brush: null }; }); // the default size
  it('at the Brush\'s default size: 1-wide lays 1 course, 2-wide lays 2', () => {
    expect(elementSize(P.brickSettings, 'brush')).toBe(1.25); // the default the audit measured on
    $('brickBrushPreset_stretcher_1').click();
    expect(rowsOf(bricksForStroke(STROKE, frozen()))).toBe(1);
    $('brickBrushPreset_stretcher_2_running').click();
    expect(P.brickSettings.brushBandPreset).toBe('stretcher_2_running');
    expect(rowsOf(bricksForStroke(STROKE, frozen()))).toBe(2);
    expect($(`brickBrushStripes_2`).classList.contains('active')).toBe(true); // the Stripes row shows the courses laid
  });
  it('1-wide stays one course at a small size too (0.375 in: the 0.2 in band snapped to 2 courses)', () => {
    P.brickSettings.sizeByElement = { ...(P.brickSettings.sizeByElement || {}), brush: 0.375 };
    $('brickBrushPreset_stretcher_1').click();
    expect(rowsOf(bricksForStroke(STROKE, frozen()))).toBe(1);
  });
  it('the 3-band preset sets no Stripes (its bands are its pattern); a saved stroke without Stripes lays as before', () => {
    $('brickBrushPreset_flemish_soldier_flemish_3').click();
    expect(P.brickSettings[BRUSH_STRIPES.key]).toBeUndefined();
    // a saved 2-wide stroke (no Stripes frozen): its preset's own width snap, exactly as laid before this fix -- 1 course at 1.25 in
    const saved = { ...frozen(), brushBandPreset: 'stretcher_2_running' };
    delete saved[BRUSH_STRIPES.key];
    expect(rowsOf(bricksForStroke(STROKE, saved))).toBe(1);
  });
});

// Saved boards must not change (AGENTS.md 3): a stroke drawn before this fix carries no Stripes and lays from its own frozen
// settings, byte-identical. Pins taken on the base (origin/bricks-regroup f4380e22) with the same probe.
import { pascalLike, sha } from './brick-legacy-board-helpers.js';
describe('saved strokes lay exactly as before (hash pins, audit bug 2)', () => {
  const pts = [{ x: 0, y: 0 }, { x: 2, y: 0.6 }, { x: 4, y: 0 }];
  const PINS = [
    ['stretcher_2_running', 2, 5, '1c03daeba346abf1'],
    ['stretcher_2_running', undefined, 4, '1afe6a4abf530aa9'], // a stroke from before the lay versions (lay 1)
    ['stretcher_1', 2, 5, '1c03daeba346abf1'],
    ['flemish_soldier_flemish_3', 2, 22, 'bf959973c5276cd0'],
  ];
  for (const [preset, lay, count, pin] of PINS) {
    it(`${preset}, lay ${lay ?? 'none'}`, () => {
      const s = { ...pascalLike(), brushBandPreset: preset, setId: 1, brickLengthIn: 1.25, seed: 7, ...(lay ? { [STROKE_LAY.key]: lay } : {}) };
      const b = bricksForStroke(pts, s);
      expect(b.length).toBe(count);
      expect(sha(b.map((x) => x.polygon.map((p) => [+p.x.toFixed(6), +p.y.toFixed(6)])))).toBe(pin);
    });
  }
});
