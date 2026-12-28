/**
 * Bricks audit bug 5 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f, 820 px, touch):
 *  Fan centre Eye / Stone stayed greyed on the Plain and Arch frames -- BY DESIGN (they act on a frame's corner fans only,
 *     and those frames lay none at that size: T86 item 16e's FAN_CENTRE_NO_FAN), but the reason was a tooltip only, which a
 *     touch user never sees. It now shows on the row: a brick-control-requires.js rule declares a `note` host.
 * The REAL palette body; the engine's fan answer stood in (no frame geometry in jsdom).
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

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { FAN_CENTRE_NO_FAN } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';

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

describe('audit bug 5: Fan centre Eye / Stone say why they are greyed, on the row', () => {
  it('a frame with no corner fan: Eye and Stone greyed, the Needle live, the reason shown on the row', () => {
    fan.has = false;
    selectBrickRegion('frame');
    resync();
    expect($('brickFrameFanCentre_eye').disabled).toBe(true);
    expect($('brickFrameFanCentre_stone').disabled).toBe(true);
    expect($('brickFrameFanCentre_needle').disabled).toBe(false);
    expect(noteShown('brickFrameFanCentreNote')).toBe(true);
    expect($('brickFrameFanCentreNote').textContent).toBe(FAN_CENTRE_NO_FAN);
  });
  it('a frame with a corner fan: all live, no note', () => {
    fan.has = true;
    resync();
    expect($('brickFrameFanCentre_eye').disabled).toBe(false);
    expect(noteShown('brickFrameFanCentreNote')).toBe(false);
  });
});
