/**
 * frame-grout (Fred 2026-12-31: "on the editor's Frame layer, picking Corners = Custom makes the Grout settings -- joint depth,
 * width, colour -- disappear"): the REAL palette body and brick panel (only the engine's canvas draw mocked). A named Corners
 * pick, then the Custom tile, then a Custom parameter: the Frame's Grout section shows (main/brick-tab-sections.js
 * syncBrickSectionVisibility) and holds its three rows -- General's one Grout since general-size (Fred 2027-01-01), the size
 * General's too -- and the Frame's shared rows (Colour, Brick type) stay in the Frame's Bricks section -- a shared row moved into another layer's section would leave the Frame's empty (hidden).
 * (Measured in Chrome on main 904fae36 too, tools/repro/frame_grout_custom.mjs: shown in every case; a guard, see the report.)
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initBrickPanel, selectBrickRegion, setFrameBandPreset } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const sectionOf = (id) => ($(id)?.closest('.brick-sec') || {}).id || null;
/** The first hidden box from `el` up to the brick panel (the editor's closed modal around it is not the panel's doing), or null. */
const off = (el) => { for (let n = el; n && n.id !== 'editorBrickPanel'; n = n.parentElement) if (n.style && n.style.display === 'none') return n.id || n.className; return el ? null : 'missing'; };
let saved;
beforeAll(() => {
  saved = JSON.parse(JSON.stringify(P.brickSettings));
  document.body.innerHTML = BODY;
  window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 },
    { id: '4', name: 'Brick frame', brickKind: 'frame', visible: true, carve: true, depth: 0.125 }], _activeLayer: '4',
  _sketchLayer: { node: document.createElementNS(NS, 'svg'), children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); });

/** The board's Grout section (General's one since general-size, 2027-01-01) and the Frame's shared rows, as the panel shows them. */
function frameRows() {
  const grout = $('brickSec_general_grout');
  return {
    groutHiddenBy: off(grout),
    groutRows: ['brickGroutDepthRow', 'brickGroutWidthRow', 'brickGroutPaintRow'].map((id) => `${sectionOf(id)}:${off($(id)) === null ? 'on' : 'off'}`),
    shared: ['brickSizeBlock', 'brickColourRow', 'brickSharedSet'].map(sectionOf),
  };
}
const WANT = { groutRows: Array(3).fill('brickSec_general_grout:on'), shared: ['brickSec_general_bricks', 'brickSec_frame_bricks', 'brickSec_frame_bricks'] };

describe('the Grout section (General\'s) and the Frame\'s rows stay on screen with Corners = Custom', () => {
  for (const preset of ['plain_soldier_1', 'arch_banded_all']) {
    it(`${preset}: a named pick, the Custom tile, then a Custom parameter`, () => {
      selectBrickRegion('frame');
      setFrameBandPreset(preset);
      P.brickSettings.frameBottomEdge = false;
      $('brickFrameQuoin_long_short').click();
      const named = frameRows();
      expect(named.groutHiddenBy).toBeNull();
      expect(named.groutRows).toEqual(WANT.groutRows);
      expect(named.shared).toEqual(WANT.shared);
      $('brickFrameQuoin_custom').click();
      expect(P.brickSettings.frameQuoin.type).toBe('custom');
      expect($('brickFrameQuoinParam_edge_chamfer')).toBeTruthy(); // the Custom form is up (Fred's shot: Edge, Face...; the Relief row gone, accent-lift-only)
      const custom = frameRows();
      expect(custom.groutHiddenBy).toBeNull();
      expect(custom.groutRows).toEqual(WANT.groutRows);
      expect(custom.shared).toEqual(WANT.shared);
      $('brickFrameQuoinParam_edge_chamfer').click(); // a Custom parameter re-renders the form
      const edited = frameRows();
      expect(edited.groutHiddenBy).toBeNull();
      expect(edited.groutRows).toEqual(WANT.groutRows);
      expect(edited.shared).toEqual(WANT.shared);
    });
  }
});
