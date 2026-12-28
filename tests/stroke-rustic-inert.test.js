/**
 * Bricks audit bug 3 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f, 820 px, touch):
 *  the Strokes layer's Rustic 0.5 changed 0 cells on a Striped stroke -- MEASURED: no stroke lays rustic lengths (a Striped
 *     stroke is laid by the contour bands, a Continuous one as an unbroken band; only the Wall's running bonds read it), so the
 *     row did nothing at all. Detection only: greyed, its reason ON the row, from the engine's own answer (strokeLaysRustic,
 *     the frameHasFan precedent) -- live again by itself the day a stroke lays them.
 *  The reason shows on the row (a brick-control-requires.js rule's `note`, audit bug 5's mechanism).
 * The REAL palette body; the REAL stroke engine.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const fan = vi.hoisted(() => ({ has: false }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 0, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(),
    buildRibbonPrimitives: vi.fn(() => []), frameHasFanFor: vi.fn(() => fan.has) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContext: vi.fn(() => ({ defs: { templates: [] }, record: { templateId: 'template_1' } })) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContourSilhouette: vi.fn(() => ({ primitives: [{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 0 }] })) };
});

import { initBrickPanel, selectBrickRegion, setRustic } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { bricksForStroke, strokeLaysRustic, STROKE_LAY } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const noteShown = (id) => !!$(id) && $(id).style.display !== 'none' && $(id).textContent.trim().length > 0;
const resync = () => document.dispatchEvent(new CustomEvent('bricksGenerated', { detail: {} }));

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {}, _layers: [], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
});

describe('audit bug 3: the Strokes Rustic row says it lays nothing on a stroke', () => {
  it('the engine: a stroke at Rustic 1 lays the very same bricks as at 0, Striped and Continuous', () => {
    const pts = [{ x: 0, y: 0 }, { x: 6, y: 0 }];
    for (const profile of ['bricks', 'continuous']) {
      const s = { ...P.brickSettings, setId: 1, brickLengthIn: 0.75, seed: 3, profile, [STROKE_LAY.key]: STROKE_LAY.current };
      const key = (rustic) => JSON.stringify(bricksForStroke(pts, { ...s, rustic }).map((b) => b.polygon));
      expect(key(1), profile).toBe(key(0));
      expect(strokeLaysRustic(profile), profile).toBe(false);
    }
  });
  it('the Strokes layer: the Rustic box and slider are greyed and the row shows why', () => {
    selectBrickRegion('strokes');
    resync();
    expect($('brickRustic_brush').disabled).toBe(true);
    expect($('brickRusticSlider_brush').disabled).toBe(true);
    expect(noteShown('brickRusticNote_brush')).toBe(true);
  });
  it('the Wall\'s Rustic (laid by the Wall\'s running bonds) stays live, with no note', () => {
    selectBrickRegion('wall');
    resync();
    expect($('brickRustic_wall').disabled).toBe(false);
    expect($('brickRusticNote_wall')).toBeNull(); // no rule for it: nothing to say
  });
  it('detection only: the saved value is kept, never rewritten', () => {
    setRustic('brush', 0.5);
    resync();
    expect(P.brickSettings.rusticByElement.brush).toBe(0.5);
  });
});
