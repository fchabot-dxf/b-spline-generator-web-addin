/**
 * Fred 2026-12-29: "The Selection tool should always be at the far left of every feature toolbar." For every feature
 * with a tools row (Vector, Lattice, Pixel, Bricks), the first RENDERED tool button of its row is its Select tool.
 * (The Wood frame and the Mesh have no tools: main/editor-tool-bar.js TOOL_BAR_TOOLS gives them a hint.)
 * The REAL palette body, the real panels.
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

import { initBrickPanel, selectBrickRegion, pickRegionTool } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initHeightPanel } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { initArtTabs } from '../bspline-frame-builder/b-spline-gen/html/main/art-tabs.js';
import { initEditorToolBar, syncToolBarTools, TOOL_BAR_TOOLS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
/** The first tool button the tab's row actually shows (a hidden one or a divider does not count). */
const firstTool = (tab) => {
  syncToolBarTools(tab);
  const host = $(TOOL_BAR_TOOLS[tab].host);
  return [...host.querySelectorAll('button')].find((b) => b.style.display !== 'none' && getComputedStyle(b).display !== 'none') || null;
};

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initArtTabs();
  initBrickPanel();
  initHeightPanel();
});

describe('Select is the first tool of every feature bar', () => {
  it('Vector and Lattice: toolSelect', () => {
    for (const tab of ['artwork', 'lattice']) {
      setEditorTab(tab);
      expect(firstTool(tab)?.id, tab).toBe('toolSelect');
    }
  });
  it('Pixel: the Select tool (id move), not the Brush', () => {
    setEditorTab('height');
    const b = firstTool('height');
    expect(b?.getAttribute('data-height-tool')).toBe('move');
    expect(b.getAttribute('aria-label')).toBe('Select');
  });
  it('Bricks: with a region picked, its Select leads, before the Brick stroke; the divider is not at the far left', () => {
    setEditorTab('brick');
    selectBrickRegion('wall');
    const b = firstTool('brick');
    expect(b?.id).toBe('brickTool_select');
    const kids = [...$('editorToolbarBrick').children];
    expect(kids.indexOf($('brickRegionToolsDivider'))).toBeGreaterThan(kids.indexOf($('brickTool_brush')));
  });
  // Fred 2026-12-29 ("toujours"): Select in EVERY Brick state; off a Wall / Frame it arms the Brick stroke's own Select sub-tool
  it('Bricks: Select leads in every state; off a region it drives the Brick stroke\'s existing Select sub-tool', () => {
    setEditorTab('brick');
    for (const r of ['wall', 'frame', 'strokes', null]) {
      selectBrickRegion(r);
      expect(firstTool('brick')?.id, String(r)).toBe('brickTool_select');
    }
    selectBrickRegion('strokes');
    $('brickTool_brush').click();
    $('brickSubTool_brush_draw').click();
    expect(window.svgEditor._currentMode).toBe('brickBrush');
    expect(firstTool('brick')?.id).toBe('brickTool_select');
    $('brickTool_select').click();
    expect(window.svgEditor._currentMode).toBe('brickElementSelect');
    expect($('brickSubTool_brush_select').classList.contains('active')).toBe(true);
    expect($('brickTool_select').classList.contains('active')).toBe(true);
    $('brickTool_scissors').click();
    expect(firstTool('brick')?.id).toBe('brickTool_select');
    expect(pickRegionTool('select')).toBe(true);
    expect($('brickSubTool_brush_select').classList.contains('active')).toBe(true);
  });
});
