/**
 * Fred 2026-12-28 ("start editor tools"; his 2026-12-25 rule "if a setting needs the editor it is a tool" and 2026-12-21 "all
 * tools in the top bar"): a selected brick REGION's canvas tools -- Wall: Select / Area / Heights / Pick bricks; Frame: Select /
 * Heights / Blocks -- are TOP-BAR tools, declared in main/brick-panel.js BRICK_TOOLS (`action` + `regions`), each with a Lucide
 * icon (core/icons.js UI_ICONS), shown in the tools row (#editorToolbarBrick) while their region is selected. The panel's text
 * sub-mode row (#brickSubTools_wall / _frame) is gone; arming a tool keeps the region (its panels) and arms the same sub-tool
 * (editor mode, settings row) as before. The REAL palette body, the engine mocked (the editor-tool-bar-brick suite's set-up).
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import * as panel from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initEditorToolBar, EDITOR_TOOL_BAR, toolBarHostIds } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { UI_ICONS } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { LUCIDE_SVG } from '../bspline-frame-builder/b-spline-gen/html/core/lucide-svg.js';

const { initBrickPanel, selectBrickRegion, activeBrickRegion, brickToolBarKey, BRICK_SUB_TOOLS } = panel;
const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const shown = (el) => !!el && el.style.display !== 'none';
/** The tools row's shown buttons after the stroke tools (the region tools), by id. */
const regionToolsShown = () => [...$('editorToolbarBrick').querySelectorAll('.ui-tab')].filter(shown).map((b) => b.id)
  .filter((id) => !['brickTool_brush', 'brickTool_groutCut', 'brickTool_scissors'].includes(id));
// Fred 2026-12-28: + Remove on every region (the Strokes too), last
const WALL = ['brickTool_select', 'brickTool_area', 'brickTool_heights', 'brickTool_pick', 'brickTool_remove'];
const FRAME = ['brickTool_select', 'brickTool_heights', 'brickTool_blocks', 'brickTool_remove'];

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  setEditorTab('brick');
});

describe('declared: one BRICK_TOOLS entry per region tool, a Lucide icon each', () => {
  it('the region tools, their sub-tool and their regions', () => {
    expect(typeof panel.brickRegionTools).toBe('function');
    expect(panel.brickRegionTools().map((t) => [t.buttonId, t.action, t.regions])).toEqual([
      ['brickTool_select', 'select', ['wall', 'frame', 'brush']], // + the Strokes: its Select is the Brick stroke's own (always shown, Fred 2026-12-29)
      ['brickTool_area', 'area', ['wall']],
      ['brickTool_heights', 'heights', ['wall', 'frame']],
      ['brickTool_pick', 'pick', ['wall']],
      ['brickTool_blocks', 'blocks', ['frame']],
      ['brickTool_remove', 'remove', ['wall', 'frame', 'brush']],
    ]);
    for (const t of panel.brickRegionTools()) expect(BRICK_SUB_TOOLS[t.action], t.id).toBeTruthy(); // its behaviour is the sub-tool's
  });
  it('each icon is a copied Lucide file (Select = Vector\'s Select arrow)', () => {
    for (const t of panel.brickRegionTools()) {
      const e = UI_ICONS[t.uiIcon];
      expect(e && e.lucide, t.uiIcon).toBeTruthy();
      expect(LUCIDE_SVG[e.lucide], e.lucide).toBeTruthy();
      expect(existsSync(`bspline-frame-builder/b-spline-gen/html/assets/lucide/${e.lucide}.svg`), e.lucide).toBe(true);
    }
    expect(UI_ICONS['brick-select'].lucide).toBe(UI_ICONS['tool-select'].lucide);
  });
  it('no sub-mode row: neither in the palette nor hosted by the context bar', () => {
    expect(HTML).not.toMatch(/id="brickSubTools_(wall|frame)"/);
    expect(toolBarHostIds().filter((id) => /^brickSubTools_(wall|frame)$/.test(id))).toEqual([]);
    expect(EDITOR_TOOL_BAR.brick.wall).toEqual([]);
    expect(EDITOR_TOOL_BAR.brick.frame).toEqual([]);
  });
});

describe('the tools row follows the selected region', () => {
  it('Wall: Select / Area / Heights / Pick bricks / Remove after a divider; Frame: Select / Heights / Blocks / Remove; Strokes: Remove; the Bricks row: none', () => {
    selectBrickRegion('wall');
    // (Area waits for the engine's wallRegion, its hides-rule in main/brick-control-requires.js; the real engine lists it)
    expect(regionToolsShown()).toEqual(WALL);
    expect(shown($('brickRegionToolsDivider'))).toBe(true);
    expect($('brickRegionToolsDivider').nextElementSibling.id).toBe('brickTool_area'); // Select leads the whole bar (Fred 2026-12-29), the divider follows the stroke tools
    selectBrickRegion('frame');
    expect(regionToolsShown()).toEqual(FRAME);
    selectBrickRegion('strokes');
    expect(regionToolsShown()).toEqual(['brickTool_select', 'brickTool_remove']); // Select is in every state (Fred 2026-12-29)
    expect(shown($('brickRegionToolsDivider'))).toBe(true);
    selectBrickRegion(null);
    expect(regionToolsShown()).toEqual(['brickTool_select']);
    expect(shown($('brickRegionToolsDivider'))).toBe(false);
  });
  it('a region opens on Select, lit; a tool tap arms its sub-tool (mode + settings row), lights it alone and keeps the region', () => {
    selectBrickRegion('frame');
    selectBrickRegion('wall');
    expect($('brickTool_select').classList.contains('active')).toBe(true);
    expect(window.svgEditor._currentMode).toBe('brickElementSelect');
    $('brickTool_heights').click();
    expect(window.svgEditor._currentMode).toBe('brickHeightPick');
    expect(brickToolBarKey()).toBe('wall.heights');
    expect(activeBrickRegion().id).toBe('wall');
    expect(shown($('brickWallSection'))).toBe(true); // the region's panels stay
    expect(regionToolsShown().filter((id) => $(id).classList.contains('active'))).toEqual(['brickTool_heights']);
    $('brickTool_pick').click();
    expect(window.svgEditor._currentMode).toBe('brickAccentClick');
    expect(regionToolsShown().filter((id) => $(id).classList.contains('active'))).toEqual(['brickTool_pick']);
    selectBrickRegion('frame');
    expect(window.svgEditor._currentMode).not.toBe('brickAccentClick'); // another region ends Pick bricks
    $('brickTool_blocks').click();
    expect(window.svgEditor._currentMode).toBe('brickBlocks');
    expect(brickToolBarKey()).toBe('frame.blocks');
    expect(activeBrickRegion().id).toBe('frame');
  });
  it('a tool the selected region does not offer arms nothing', () => {
    selectBrickRegion('frame');
    $('brickTool_select').click();
    expect(panel.pickRegionTool('pick')).toBe(false); // Pick bricks is the Wall's
    expect(panel.pickRegionTool('area')).toBe(false);
    expect(window.svgEditor._currentMode).toBe('brickElementSelect');
    $('brickTool_brush').click();
    expect(panel.pickRegionTool('heights')).toBe(false); // the Strokes offer only Remove
    expect(window.svgEditor._currentMode).toBe('brickBrush');
  });
});
