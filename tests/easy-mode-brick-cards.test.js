/**
 * EASY MODE on the brick cards (coordinator for Fred 2026-12-26): each brick card shows a few rows in Easy, the rest in Full
 * ("N more settings - Show" reveals them). Declared in the cards' own tables -- main/brick-tab-sections.js BRICK_TAB_SECTIONS
 * (a section's `tier` + `easyRows`) and main/layer-stack.js FEATURE_CARD_ROWS (a row's `tier` per type) -- and read by the
 * one tier mechanism (main/easy-mode.js tierOf). The spec below is the coordinator's list, by the rows' ids:
 *   Bricks: Set, Brick colour, Grout colour (the board-wide Set & colours row), Seed, Relief, Brick top, Surface, Max Height.
 *   Wall: Pattern, Set, Brick size.   Frame: Preset, Set, Brick size.   Strokes: Set, Size, Raised.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, SHARED_ROWS, sectionDomId, applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { tierOf, builderTier, hiddenSettings, CONTROL_SELECTOR } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);

// the card region's tab -> the rows that show in Easy (everything else on that card is Full)
const EASY_ROWS = Object.freeze({
  general: ['brickBoardLookRow', 'brickSeedRow'],
  wall: ['brickWallPatternRow', 'brickSharedSet', 'brickSizeBlock'],
  frame: ['brickFramePresetRow', 'brickFrameOptionsRow', 'brickFrameCornerSizeRow', 'brickSharedSet', 'brickSizeBlock'], // + the redo's options, corner size
  brush: ['brickSharedSet', 'brickSizeBlock', 'brickRaisedLevelRow'],
});

describe('the brick sections: Easy shows the declared rows of each card, Full the rest', () => {
  beforeAll(() => {
    localStorage.clear();
    document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    window.svgEditor = { setMode: () => {} };
    initBrickPanel();
    selectBrickRegion('wall');
  });

  it('every row of each card region reads its tier: the easy list shows, the rest (and every control inside) is Full', () => {
    const wrong = [];
    for (const [tab, easy] of Object.entries(EASY_ROWS)) {
      applyBrickTabSections(tab); // the shared rows (Set, Size & joint) move into this tab's sections
      for (const s of BRICK_TAB_SECTIONS[tab].sections) {
        for (const r of s.rows) {
          const row = $(r), want = easy.includes(r) ? 'easy' : 'full';
          if (tierOf(row) !== want) wrong.push(`${tab}/${s.id}/${r}: ${tierOf(row)}`);
          for (const c of row.querySelectorAll(CONTROL_SELECTOR)) if (tierOf(c) !== want) wrong.push(`${tab}/${r}/${c.id || c.className}: ${tierOf(c)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('a section with no easy row is Full as a whole (its card group folds away); a mixed one declares its rows', () => {
    for (const tab of Object.keys(EASY_ROWS)) {
      for (const s of BRICK_TAB_SECTIONS[tab].sections) {
        const someEasy = s.rows.some((r) => EASY_ROWS[tab].includes(r));
        expect(builderTier($(sectionDomId(tab, s.id))), `${tab}/${s.id}`).toBe(someEasy ? null : 'full');
      }
    }
  });

  it('a shared row (one node, moved between tabs) has the same tier in every tab that declares it', () => {
    const tierIn = (s, r) => (s.tier === 'full' && !(s.easyRows || []).includes(r) ? 'full' : 'easy');
    for (const r of SHARED_ROWS) {
      const tiers = Object.values(BRICK_TAB_SECTIONS).flatMap((d) => d.sections.filter((s) => s.rows.includes(r)).map((s) => tierIn(s, r)));
      expect(new Set(tiers).size, r).toBe(1);
    }
  });

  it('the Bricks card\'s hosted rows: Brick top, Surface and Max Height show; Wear is Full', () => {
    expect(tierOf($('brickTopModeToggle'))).toBe('easy');
    expect(tierOf($('brickSurfaceStyleToggle'))).toBe('easy');
    expect(tierOf($('brickReliefHeight'))).toBe('easy');
    expect(tierOf($('brickSurfaceWear'))).toBe('full');
  });
});

// the main app's card (main/layer-stack.js): the card rows and the groups mirrored from the sections
const DOM = '<aside class="cad-sidebar"><div class="panel panel-layers"><div class="panel-body">'
  + '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddRow"><div id="layerStackAddGrid"></div></div><div id="layerStackList"></div><div id="layerStackCard"></div>'
  + '<span id="layerStackSummary"></span><div id="layerStackPark" hidden></div><div id="thickenSettingsPark" hidden><div id="thickenSettings"></div></div><div id="stlLayerBody"></div>'
  // two General sections as _build leaves them: Look (nothing easy: Full as a whole) and Set & colours (shown)
  + `<div id="${sectionDomId('general', 'look')}" class="panel brick-sec" data-tier="full"><div class="panel-header">Look</div><div class="panel-body"><div><button type="button" id="lookMode">Look</button></div></div></div>`
  + `<div id="${sectionDomId('general', 'board')}" class="panel brick-sec"><div class="panel-header">Set</div><div class="panel-body"><div><button type="button" id="boardSet">Set</button></div></div></div>`
  + '</div></div></aside>';
describe('the Bricks card in the main app: its rows and groups', () => {
  let saved;
  beforeEach(() => {
    saved = P.brickSettings;
    document.body.innerHTML = DOM;
    window.svgEditor = { _layers: [
      { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90, blur: 0, suppression: 0.15, smoothing: 15 },
      { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall', suppression: 0.15 },
    ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
    P.brickSettings = { ...(saved || {}) };
    _resetLayerStackForTests();
    initLayerStack();
  });
  afterEach(() => { P.brickSettings = saved; window.svgEditor = null; _resetLayerStackForTests(); });

  it('Relief shows; Strength, Z offset, Soften edges and Ground under it are Full -- on the Bricks card only', () => {
    openLayerStackItem('bricks');
    const tierOfRow = (id) => tierOf(document.querySelector(`#layerStackCard [data-card-row-wrap="${id}"]`));
    expect(['relief', 'strength', 'zOffset', 'soften', 'ground'].map(tierOfRow)).toEqual(['easy', 'full', 'full', 'full', 'full']);
    // a one-layer Vector card (seating review, coordinator for Fred 2026-12-27): Relief, Sits on the board, Z offset in Easy; the
    // two sliders behind the chips and Soften edges Full; no Strength (it duplicated the Height: only a several-layer Vector's
    // Overall %) and no Ground (Organic <-> Flat + Texture replaced it)
    openLayerStackItem('layer:0');
    expect(['relief', 'seat', 'zOffset', 'soften', 'follow', 'texture'].map(tierOfRow)).toEqual(['easy', 'easy', 'easy', 'full', 'full', 'full']);
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="strength"]')).toBeNull();
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="ground"]')).toBeNull();
  });

  it('a card group takes its section\'s tier (head and all); "N more settings" counts settings, never a fold head, once each', () => {
    openLayerStackItem('bricks');
    const look = document.querySelector('[data-card-group="general_look"]'), board = document.querySelector('[data-card-group="general_board"]');
    expect(look.getAttribute('data-tier')).toBe('full');
    expect(tierOf(look.querySelector('.layer-card-group-head'))).toBe('full');
    expect(tierOf(board.querySelector('.layer-card-group-head'))).toBe('easy');
    // the five Full card rows (a slider, its number box and its help '?' are ONE setting; a choice row's buttons and its '?'
    // too: Over features below, Fred 2026-12-27) + Look's control
    const { count, keys } = hiddenSettings(document.querySelector('.panel-layers'));
    expect(keys.sort()).toEqual(['card:ground', 'card:over', 'card:soften', 'card:strength', 'card:zOffset', 'lookMode']);
    expect(count).toBe(6);
  });
});
