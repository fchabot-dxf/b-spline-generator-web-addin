/**
 * Fred 2026-11-23 ("are layers expandable into their full previous panel fields?"): the layer stack's Brick card, opened,
 * holds the old BRICK panel's whole body (#brickPanelBody: Brick editor, the quick settings, the lay notes, Relief, Brick
 * top, Surface, Wear, Max height) -- MOVED from its park, never copied -- and those fields still write the brick settings.
 * The REAL palette markup, the REAL brick panel (initBrickPanel; the lay itself stubbed), the REAL stack.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initLayerStack, openLayerStackItem, refreshLayerStack, _resetLayerStackForTests, SIDEBAR_CARD, cardRowId } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
// (the Bricks regroup, owner 2026-12-28: the board-wide rows in their three hosts, + Finish and Over features below -- every one in
// the Bricks row's five sections, mirrored into its card)
const FIELDS = ['brickBoardSetRow', 'brickBoardColourRow', 'brickBoardGroutRow', 'brickFinishToggle', 'brickBtnCoverCover', 'brickLayWarnings', 'brickBtnReliefRaised', 'brickBtnReliefCarved', 'brickBtnTopOrganic',
  'brickBtnTopFlat', 'brickSurfaceStyleToggle', 'brickSurfaceWear', 'brickReliefHeight', 'brickReliefHeightSlider'];
const card = () => document.querySelector('#layerStackCard [data-card-key="bricks"]'); // the selected row's card, under the list
let saved;

beforeAll(() => {
  saved = JSON.parse(JSON.stringify(P.brickSettings));
  document.body.innerHTML = BODY;
  // a board WITH laid bricks (the sidebar brick fields act on laid bricks: brick-control-requires.js 'bricksLaid')
  const sketch = document.createElement('div');
  sketch.innerHTML = '<svg><polygon data-brick-gen="1" data-brick="wall" data-layer="3" points="0,0 1,0 1,0.5 0,0.5"></polygon></svg>';
  window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 }],
    _activeLayer: '3', _sketchLayer: { node: sketch.firstChild, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  initBrickPanel();
  _resetLayerStackForTests();
  initLayerStack();
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); });

describe('the Brick card holds the old Brick panel\'s fields', () => {
  it('another row selected: the fields are parked out of sight; the Brick panel is gone from the sidebar', () => {
    openLayerStackItem('frame'); // the Wood frame's card holds no brick field
    expect(card()).toBeNull();
    expect(document.querySelector('.panel.panel-brick')).toBeNull();
    expect($('layerStackPark').contains($('brickPanelBody'))).toBe(true);
  });
  it('open: the summary, no editor door, then every field, each id once', () => {
    openLayerStackItem('bricks');
    expect(card().querySelector('.layer-card-summary')).not.toBeNull();
    expect(card().querySelectorAll('.layer-card-door')).toHaveLength(0); // brick regions (Fred 2026-12-25): no "Edit in 2D" door on the Bricks row
    expect($('layerCardDoor_bricks')).toBeNull();
    expect($('btnEditBricks')).toBeNull();
    for (const id of FIELDS) {
      expect(document.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1);
      expect(card().contains($(id)), `${id} in the Brick card`).toBe(true);
    }
  });
  it('the fields still write the brick settings: Carved, Raised, Flat top', () => {
    openLayerStackItem('bricks');
    $('brickBtnReliefCarved').click();
    expect(P.brickSettings.invert).toBe(true);
    expect(card().querySelector('.layer-card-summary').textContent).toMatch(/^Wall — Carved /);
    $('brickBtnReliefRaised').click();
    expect(P.brickSettings.invert).toBe(false);
    $('brickBtnTopFlat').click();
    expect(P.brickSettings.brickTopMode).toBe('flat');
  });
});

// owner 2026-12-27 (the bricks' height model, core/bricks/library.js HEIGHT_MODELS): on a 'stand' board (a new one) the Height IS
// where the bricks stand and 'Wall sits' what they stand on -- the card shows no Lift and no Smooth ground; a saved board
// ('legacy') keeps both rows
describe('Lift and Smooth ground on the Bricks card follow the height model', () => {
  const rowsShown = () => ['zOffset', 'ground'].map((r) => !!$(cardRowId(r, 'bricks')) && card().contains($(cardRowId(r, 'bricks'))));
  it('a stand board: neither row; a legacy board: both', () => {
    P.brickSettings.heightModel = 'stand';
    openLayerStackItem('frame'); openLayerStackItem('bricks');
    expect(rowsShown()).toEqual([false, false]);
    P.brickSettings.heightModel = 'legacy';
    openLayerStackItem('frame'); openLayerStackItem('bricks');
    expect(rowsShown()).toEqual([true, true]);
  });
  it('the open card follows a board change in place (a saved board loaded after a new one): no re-pick needed', () => {
    P.brickSettings.heightModel = 'stand';
    openLayerStackItem('frame'); openLayerStackItem('bricks');
    expect(rowsShown()).toEqual([false, false]);
    P.brickSettings.heightModel = 'legacy';
    refreshLayerStack();
    expect(rowsShown()).toEqual([true, true]);
    P.brickSettings.heightModel = 'stand';
    refreshLayerStack();
    expect(rowsShown()).toEqual([false, false]);
  });
});

// brick polish item 6 (claude 72 audit: the Pixel / Vector card heads carry a Stamp box, the Bricks card's did not): the
// bricks' Stamp is their layers' own carve switch (what the brick masks read) -- the same head control, the same code
describe('item 6: the Bricks row carries the Stamp icon toggle (its card head has no checkbox: Fred 2026-12-26)', () => {
  it('shown pressed while the brick layers stamp; tapped = every brick layer carve:false; tapped again = back on', async () => {
    openLayerStackItem('bricks');
    expect(card()?.querySelector('#layerStackCardStamp')).toBeNull();
    const tog = () => document.querySelector('#layerStackList [data-stack-key="bricks"] > .layer-card-head [data-row-entry="stamp"]');
    expect(tog()).toBeTruthy();
    expect(document.querySelector('#layerStackList [data-stack-key="bricks"] > .layer-card-head [data-row-entry="colour"]')).toBeNull(); // no Colour on Bricks
    expect(tog().getAttribute('aria-pressed')).toBe('true');
    tog().click();
    for (let i = 0; i < 40 && window.svgEditor._layers.some((l) => l.carve !== false); i++) await new Promise((r) => setTimeout(r, 10));
    expect(window.svgEditor._layers.map((l) => l.carve)).toEqual([false]);
    await new Promise((r) => setTimeout(r, 20));
    expect(tog().getAttribute('aria-pressed')).toBe('false');
  });
});
