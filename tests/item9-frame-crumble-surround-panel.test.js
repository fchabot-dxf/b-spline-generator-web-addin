/**
 * Item 9, the Brick editor panel: "Crumble frame too" + its amount and the Window surround block in the FRAME tab
 * (the surround rows only while the frame's inset window is on, else the hint); "Crumble top bias" in the GENERAL tab
 * only (Fred: Suppression, Clumping and Top bias stay in General), absent = 0.8. The REAL palette body, the engine mocked.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setFrameRecord, getFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const shown = (id) => $(id).style.display !== 'none';

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {} };
  initBrickPanel();
  selectBrickRegion('frame');
});

describe('item 9: Crumble frame too and Crumble top bias are gone (bricks-ui-cleanup 2027-01-01, retired 2026-12-28)', () => {
  it('no Crumble frame too, no frame amount, no Crumble top bias in the page or the sections', () => {
    for (const id of ['brickFrameCrumbleRow', 'brickSuppressFrame', 'brickFrameSuppression', 'brickTopBiasRow', 'brickTopBias']) expect($(id), id).toBeNull();
    for (const def of Object.values(BRICK_TAB_SECTIONS)) for (const sec of def.sections) expect(sec.rows).not.toContain('brickTopBiasRow');
  });
});

describe('item 9: the Window surround block (Frame tab)', () => {
  it('while the inset window is off: the hint, no rows', () => {
    setFrameRecord({ insetWindow: { ...getFrameRecord().insetWindow, enabled: false } });
    expect($('brickFrameSection').contains($('brickSurroundHint'))).toBe(true);
    expect($('brickSurroundHint').textContent).toBe(`Turn on the inset window in the ${FRAME_LABELS.wood} panel`);
    expect(shown('brickSurroundHint')).toBe(true);
    expect(shown('brickSurroundRows')).toBe(false);
  });
  it('window on: the rows -- "Same as frame" first, then every listed frame preset once (None = the empty preset), the corners only with a preset', () => {
    P.brickSettings.windowSurround = { preset: 'follow' }; // a new board (core/state.js)
    setFrameRecord({ insetWindow: { enabled: true, cx: 0, cy: 0, w: 2, h: 3 } });
    expect(shown('brickSurroundHint')).toBe(false);
    expect(shown('brickSurroundRows')).toBe(true);
    const ids = [...$('brickSurroundPresetList').querySelectorAll('button')].map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe('brickSurroundPreset_follow');
    for (const id of ids.slice(1)) expect(FRAME_PRESETS[id.replace('brickSurroundPreset_', '')]).toBeDefined();
    // Fred 2026-10-10: a new board's surround follows the Frame -- "Same as frame" active, its corner row shown
    expect($('brickSurroundPreset_follow').classList.contains('active')).toBe(true);
    expect($('brickSurroundPreset_none').classList.contains('active')).toBe(false);
    expect(shown('brickSurroundCornerList')).toBe(true);
    $('brickSurroundPreset_none').click(); // an explicit None
    expect(P.brickSettings.windowSurround.preset).toBe('none');
    expect($('brickSurroundPreset_follow').classList.contains('active')).toBe(false);
    expect(shown('brickSurroundCornerList')).toBe(false);
    $('brickSurroundPreset_single_soldier').click();
    expect(P.brickSettings.windowSurround).toEqual({ preset: 'single_soldier', corner: 'mitre' });
    expect(shown('brickSurroundCornerList')).toBe(true);
    $('brickSurroundCorner_butt').click();
    expect(P.brickSettings.windowSurround).toEqual({ preset: 'single_soldier', corner: 'butt' });
    expect($('brickSurroundCorner_butt').classList.contains('active')).toBe(true);
    $('brickSurroundPreset_none').click();
    expect(P.brickSettings.windowSurround.preset).toBe('none');
    expect(shown('brickSurroundCornerList')).toBe(false);
    $('brickSurroundPreset_follow').click(); // back to following
    expect(P.brickSettings.windowSurround).toEqual({ preset: 'follow' });
    expect($('brickSurroundPreset_follow').classList.contains('active')).toBe(true);
    setFrameRecord({ insetWindow: { ...getFrameRecord().insetWindow, enabled: false } });
  });
});
