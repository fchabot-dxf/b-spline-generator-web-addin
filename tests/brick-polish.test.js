/**
 * Brick polish (the claude 72 audit, .evidence/brick-diag/brick-polish-sheet.png; Fred / advisor 2026-12-25): the REAL
 * palette body (no scripts), only the engine mocked. One describe per item.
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

import { initBrickPanel, setWallPattern } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const shown = (el) => !!el && el.style.display !== 'none';

beforeAll(() => {
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = null;
  initBrickPanel();
});

describe('item 1: Wall Pattern None says the wall is off', () => {
  it('the editor Wall section and the sidebar Bricks card show the note while the pattern is None, and only then', () => {
    setWallPattern('stretcher');
    expect(shown($('brickWallOffNote'))).toBe(false);
    expect($('brickLayWarnings').textContent).not.toMatch(/Wall is off/);
    setWallPattern('none');
    expect(shown($('brickWallOffNote'))).toBe(true);
    expect($('brickWallOffNote').textContent).toBe('Wall is off (Pattern: None) \u2014 pick a pattern to lay it.');
    expect(shown($('brickLayWarnings'))).toBe(true); // the sidebar Bricks card's note (#brickPanelBody)
    expect($('brickLayWarnings').textContent).toContain('Wall is off (Pattern: None)');
    expect($('brickLayWarnings').closest('#brickPanelBody')).not.toBeNull();
    expect($('brickWallOffNote').closest('#brickWallSection')).not.toBeNull();
    // detection only: the wall's controls stay usable
    expect($('brickPattern_stretcher').disabled).toBe(false);
    setWallPattern('stretcher');
    expect(shown($('brickWallOffNote'))).toBe(false);
    expect(shown($('brickLayWarnings'))).toBe(false);
  });
  it('a board loaded with Pattern None says it without any lay', () => {
    P.brickSettings.pattern = 'none';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // a restored board: the panel re-syncs, no lay
    expect(shown($('brickWallOffNote'))).toBe(true);
    P.brickSettings.pattern = 'stretcher';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect(shown($('brickWallOffNote'))).toBe(false);
  });
});
