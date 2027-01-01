/**
 * One joint setting (owner 2026-12-28: "make the joint depth the single setting"). The Bricks card's Recessed / Flush pair
 * is gone (main app card and editor: one moved DOM node); Joint depth (in) is the only control, 0 = flush (a painted finish:
 * the joints shown by the grout colour). general-size (Fred 2027-01-01): the board's ONE joint depth, brickSettings.groutDepthIn
 * (0 = flush); a saved board's per-element keys (groutDepthByElement / groutProfileByElement) fold in on read, never rewritten
 * on load: a Flush board SHOWS 0; a typed value writes groutDepthIn and drops them. Saved boards lay exactly as before: the mask
 * hashes below were taken on origin/bricks-regroup (before the change); PIN=1 re-pins tests/fixtures/joint-depth-single.json.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContext: vi.fn(() => ({})) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContourSilhouette: vi.fn(() => ({ primitives: [] })) };
});

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_CONTROL_REQUIRES } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { BRICK_GEN_ATTR, boardJointOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { pascalLike } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/joint-depth-single.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');

// ---- the board's 3D height mask, laid through the app's own options (stamp-mask-manager.js brickMaskOptions) ----
const W = 4, H = 6, NX = 81, NZ = 121, DEPTH = 0.125;
const WALL = (() => {
  const set = BRICK_SETS[0];
  return generateBricks({ boardOutline: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], set, seed: 1, suppression: 0 }).bricks;
})();
async function maskOf(settings) {
  const root = document.createElement('div');
  WALL.forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'wall'], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', `w${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  try { return await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L', depth: DEPTH }, NX, NZ, W, H, brickMaskOptions(settings)); } finally { root.remove(); }
}
const hashOf = (m) => createHash('sha256').update(Buffer.from(m.body.buffer)).update(Buffer.from(m.isStamped.buffer)).digest('hex').slice(0, 20);
const allKinds = (v) => ({ wall: v, frame: v, brush: v });

// ---- the panel (the palette's own joint rows, as the editor and the main app card share them) ----
const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><button id="editorDrawerTab-layers">Brick</button>
  <div id="editorToolbarBrick"></div><div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;"></div>
  <div id="brickFramePresetRow"><div id="brickFramePresetList"></div></div><div id="brickBrushPresetList"></div><div id="brickPatternList"></div>
  <div id="brickSetRow"></div>
  <div id="brickSizeBlock"><label id="brickSizeLabel">Brick size (in)</label><input id="brickSize" type="number" value="0.75"></div>
  <div id="brickGroutWidthRow"><label id="brickGroutWidthLabel">Grout width (in)</label><input id="brickGroutWidth"></div>
  <div id="brickGroutDepthRow"><label id="brickGroutDepthLabel">Joint depth (in)</label><input id="brickGroutDepth" type="number" min="0"></div>
  <div id="brickSidebarNoBricks" style="display:none;"></div><div id="brickStartHint" style="display:none;"></div>
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;
const $ = (id) => document.getElementById(id);
let root;
function setup(over = {}) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  P.brickSettings = { ...clone(DEFAULT.brickSettings), pattern: 'stretcher', frameBandPatterns: [], ...clone(over) };
  initBrickPanel();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const typeDepth = (v) => { $('brickGroutDepth').value = String(v); $('brickGroutDepth').dispatchEvent(new Event('change')); };

describe('one joint control: Joint depth, 0 = flush', () => {
  it('the Recessed / Flush pair is gone from the palette (main app card + editor), the depth stepper allows 0 with its hint', () => {
    for (const id of ['brickBtnGroutRecessed', 'brickBtnGroutFlush', 'brickGroutProfileToggle', 'brickGroutProfileRow']) expect(PALETTE.includes(`id="${id}"`), id).toBe(false);
    const depth = PALETTE.match(/<input[^>]*id="brickGroutDepth"[^>]*>/);
    expect(depth && depth[0]).toMatch(/min="0"/);
    expect(UI_LABELS.groutDepth).toBe('Joint depth (in)');
    expect(UI_LABELS.groutDepthHint).toBe('0 = flush (for paint)');
    expect(PALETTE).toMatch(/data-ui-label="groutDepthHint"/);
    // no section still declares the retired row, and the depth is never greyed by the retired button
    expect(JSON.stringify(BRICK_TAB_SECTIONS)).not.toMatch(/brickGroutProfileRow/);
    expect(BRICK_CONTROL_REQUIRES.filter((r) => r.controls.includes('brickGroutDepth'))).toEqual([]);
  });

  it('a typed 0 lays exactly like Flush (the mask hash equal), on a new board and a saved one', async () => {
    for (const over of [{}, { heightModel: 'legacy' }]) {
      setup(over);
      const flush = await maskOf({ ...clone(P.brickSettings), groutProfileByElement: allKinds('flush') }); // a saved Flush board
      typeDepth(0);
      expect(hashOf(await maskOf(P.brickSettings)), JSON.stringify(over)).toBe(hashOf(flush));
      expect(P.brickSettings.groutDepthIn, JSON.stringify(over)).toBe(0);
      expect(boardJointOf(P.brickSettings).profile, JSON.stringify(over)).toBe('flush');
      root.remove();
    }
  });

  it('a saved Flush board shows 0 (and a Recessed one its depth)', () => {
    setup({ groutProfileByElement: allKinds('flush'), groutDepthByElement: allKinds(0.06) });
    expect(Number($('brickGroutDepth').value)).toBe(0);
    expect(boardJointOf(P.brickSettings)).toEqual({ depthIn: 0.06, profile: 'flush' });
    expect(P.brickSettings.groutDepthByElement).toEqual(allKinds(0.06)); // shown 0, the stored keys untouched by the load
    root.remove();
    setup({ groutProfileByElement: allKinds('recessed'), groutDepthByElement: allKinds(0.06) });
    expect(Number($('brickGroutDepth').value)).toBe(0.06);
  });

  it('editing the depth from 0 to 0.05 carves the recessed groove (the joints 0.05 below the brick tops)', async () => {
    setup({ groutProfileByElement: allKinds('flush') });
    expect(Number($('brickGroutDepth').value)).toBe(0);
    const before = await maskOf(P.brickSettings);
    typeDepth(0.05);
    expect(boardJointOf(P.brickSettings)).toEqual({ depthIn: 0.05, profile: 'recessed' });
    expect(P.brickSettings.groutDepthIn).toBe(0.05);
    expect(P.brickSettings.groutProfileByElement).toBeUndefined(); // the user's edit drops the saved per-element keys
    const after = await maskOf(P.brickSettings);
    // stand (a new board): a recessed joint is body (Height - depth) / Height
    const groove = (m) => { let n = 0; for (let k = 0; k < m.body.length; k++) if (m.isStamped[k] && Math.abs(m.body[k] - (DEPTH - 0.05) / DEPTH) < 1e-4) n++; return n; };
    expect(groove(after)).toBeGreaterThan(200);
    expect(groove(before)).toBe(0);
  });
});

describe('saved boards lay exactly as before (hashes taken before the change)', () => {
  const cases = {
    'saved Flush board (legacy)': pascalLike({ groutProfileByElement: allKinds('flush') }),
    'saved Recessed board 0.06 (legacy)': pascalLike({ groutProfileByElement: allKinds('recessed'), groutDepthByElement: allKinds(0.06) }),
    'saved Recessed board, default depth (legacy)': pascalLike(),
    'saved Recessed board at depth 0 (legacy)': pascalLike({ groutProfileByElement: allKinds('recessed'), groutDepthByElement: allKinds(0) }),
    'new board Flush (stand)': { ...clone(DEFAULT.brickSettings), groutProfileByElement: allKinds('flush') },
    'new board Recessed 0.05 (stand)': { ...clone(DEFAULT.brickSettings), groutProfileByElement: allKinds('recessed'), groutDepthByElement: allKinds(0.05) },
  };
  for (const [name, s] of Object.entries(cases)) it(name, async () => check(name, hashOf(await maskOf(s))));
});
