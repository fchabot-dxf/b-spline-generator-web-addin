/**
 * Bricks audit bug 3 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f, 820 px, touch):
 *  the Strokes layer's Rustic 0.5 changed 0 cells on a Striped stroke -- MEASURED: no stroke laid rustic lengths, so the row
 *  did nothing; it was greyed with its reason ON the row, from the engine's own answer (strokeLaysRustic, the frameHasFan
 *  precedent), to go live by itself the day a stroke lays them.
 * Fred 2026-12-28 ("Make it work"): that day -- a stroke drawn from now on (lay 3, editor-brick-tool.js STROKE_LAY_RULES rustic
 *  'uneven') lays its Rustic as uneven lengths on a Striped stroke (tests/strokes-rustic.test.js), so the row is live, with no
 *  note; a Continuous stroke is one band with no joints, so on Continuous the row greys and says so. A picked stroke drawn
 *  before keeps its lay (saved boards never change): with one picked the row greys and says so too (detection only).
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

import { initBrickPanel, selectBrickRegion, setRustic, selectBrickElement } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { bricksForStroke, strokeLaysRustic, STROKE_LAY, BRICK_ATTR, BRICK_ELEMENT_ATTR, BRICK_SETTINGS_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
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

describe('audit bug 3, fixed: the Strokes Rustic row lays uneven lengths on a stroke drawn from now on', () => {
  it('the engine: a new Striped stroke at Rustic 1 lays other bricks than at 0, a saved one (lay 2) the same; Continuous: the same', () => {
    const pts = [{ x: 0, y: 0 }, { x: 6, y: 0 }];
    for (const profile of ['bricks', 'continuous']) {
      const s = { ...P.brickSettings, setId: 1, brickLengthIn: 0.75, seed: 3, profile, [STROKE_LAY.key]: STROKE_LAY.current };
      const key = (rustic, over = {}) => JSON.stringify(bricksForStroke(pts, { ...s, ...over, rustic }).map((b) => b.polygon));
      if (profile === 'bricks') expect(key(1), profile).not.toBe(key(0)); else expect(key(1), profile).toBe(key(0));
      expect(key(1, { [STROKE_LAY.key]: 2 }), profile).toBe(key(0, { [STROKE_LAY.key]: 2 }));
      expect(strokeLaysRustic(profile), profile).toBe(profile === 'bricks');
    }
  });
  it('the Strokes layer: the Rustic box and slider are live, with no note', () => {
    selectBrickRegion('strokes');
    resync();
    expect($('brickRustic_brush').disabled).toBe(false);
    expect($('brickRusticSlider_brush').disabled).toBe(false);
    expect(noteShown('brickRusticNote_brush')).toBe(false);
  });
  it('a Continuous stroke (one band, no joints): the row greys and says why; back to Striped it is live', () => {
    selectBrickRegion('strokes');
    document.getElementById('brickBtnProfileContinuous').click();
    resync();
    expect($('brickRustic_brush').disabled).toBe(true);
    expect(noteShown('brickRusticNote_brush')).toBe(true);
    expect($('brickRusticNote_brush').textContent).toMatch(/Continuous/);
    document.getElementById('brickBtnProfileStripped').click();
    resync();
    expect($('brickRustic_brush').disabled).toBe(false);
    expect(noteShown('brickRusticNote_brush')).toBe(false);
  });
  it('the Wall\'s Rustic (laid by the Wall\'s running bonds) stays live, with no note', () => {
    selectBrickRegion('wall');
    resync();
    expect($('brickRustic_wall').disabled).toBe(false);
    expect($('brickRusticNote_wall')).toBeNull(); // no rule for it: nothing to say
  });
  it('a picked stroke drawn before (lay 2) keeps its lay: the row greys and says why; a new one (lay 3) is live', () => {
    const layer = window.svgEditor._sketchLayer.node;
    const spine = (id, lay) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      el.setAttribute(BRICK_ATTR, 'brush-spine');
      el.setAttribute(BRICK_ELEMENT_ATTR, id);
      el.setAttribute(BRICK_SETTINGS_ATTR, JSON.stringify({ setId: 1, brushBandPreset: 'stretcher_1', profile: 'bricks', rustic: 0.5, [STROKE_LAY.key]: lay }));
      layer.appendChild(el);
    };
    spine('beOld', 2);
    spine('beNew', STROKE_LAY.current);
    selectBrickElement({ id: 'beOld', kind: 'brush' });
    resync();
    expect($('brickRustic_brush').disabled).toBe(true);
    expect(noteShown('brickRusticNote_brush')).toBe(true);
    expect($('brickRusticNote_brush').textContent).toMatch(/drawn before/);
    selectBrickElement({ id: 'beNew', kind: 'brush' });
    resync();
    expect($('brickRustic_brush').disabled).toBe(false);
    expect(noteShown('brickRusticNote_brush')).toBe(false);
    selectBrickElement(null);
  });
  it('detection only: the saved value is kept, never rewritten', () => {
    setRustic('brush', 0.5);
    resync();
    expect(P.brickSettings.rusticByElement.brush).toBe(0.5);
  });
});
