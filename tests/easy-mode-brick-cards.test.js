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
import { tierOf, builderTier, hiddenSettings, CONTROL_SELECTOR, setUiTier, _resetEasyModeForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { initEasyView, openEasySection, _resetEasyViewForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { TOP_BIAS_DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);

// the card region's tab -> the rows that show in Easy (everything else on that card is Full)
// the Bricks regroup (owner 2026-12-28, the audit mock's Easy card, inside the feature / layer split): the feature block shows
// Finish, the all-layer Brick type, the Height, Brick colour, Grout colour and Bricks are; a layer its Brick type, pattern /
// bands, size, colour, Grout depth and grout colour
const EASY_ROWS = Object.freeze({
  general: ['brickFinishRow', 'brickSurfaceWearRow', 'brickReliefHeightRow', 'brickAccentLiftRow', 'brickReliefRow'], // (settings-overlap: the ONE Accent lift, Easy as the frame's was) // (the set and colours: each layer's own, owner 2026-12-28; the Wear: Fred 2026-12-28)
  wall: ['brickSharedSet', 'brickWallPatternRow', 'brickSizeBlock', 'brickSizeSpacingHint', 'brickColourRow', 'brickGroutDepthRow', 'brickGroutPaintRow'],
  frame: ['brickFramePresetRow', 'brickFrameOptionsRow', 'brickFrameBandCountRow', 'brickFrameQuoinRow', 'brickFrameBottomEdgeRow', 'brickSharedSet', 'brickSizeBlock',
    'brickSizeSpacingHint', 'brickColourRow', 'brickGroutDepthRow', 'brickGroutPaintRow'], // + the redo's options, Corners (the quoin picker), Bottom edge (portal); its Accent lift moved to General (settings-overlap)
  brush: ['brickSharedSet', 'brickSizeBlock', 'brickSizeSpacingHint', 'brickColourRow', 'brickGroutDepthRow', 'brickGroutPaintRow'],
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
          // (a part inside the row that declares its own tier keeps it: the grout paint's Edge, 2D / print only, is Full)
          for (const c of row.querySelectorAll(CONTROL_SELECTOR)) if (c.closest('[data-tier]') === row && tierOf(c) !== want) wrong.push(`${tab}/${r}/${c.id || c.className}: ${tierOf(c)}`);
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

  // Easy's "N more settings - N changed" (main/easy-mode.js controlChanged; the review 2026-12-27: the Wall's Level and the Crumble
  // changed, nothing marked): a hidden brick control reads its P.brickSettings path against the declared DEFAULT.brickSettings
  // (the Wall's Level row retired, owner 2026-12-28: the Frame's own Lift stands in)
  it('a hidden brick setting off its default is counted changed, back at its default it is not (the Frame\'s Lift, the Crumble)', () => {
    const saved = JSON.parse(JSON.stringify(P.brickSettings));
    const typed = (id, v) => { const e = $(id); e.value = String(v); e.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      // a new board's brickSettings is its OWN copy (core/state.js deep-copies DEFAULT since fix-default-aliasing): an edit never
      // writes into DEFAULT, and easy-mode compares with its frozen copy of the declared defaults either way
      expect(P.brickSettings).not.toBe(DEFAULT.brickSettings);
      applyBrickTabSections('frame');
      const wall = () => hiddenSettings($('brickFrameSection')), general = () => hiddenSettings($('brickSharedLayout'));
      expect(wall().changed).toBe(0);
      expect(general().changed).toBe(0);
      typed('brickLevel_frame', 0.0625); // the panel's own handler writes it
      expect(P.brickSettings.elementLevelIn.frame).toBe(0.0625);
      expect(wall().keys).toContain('brick:elementLevelIn.frame');
      expect(wall().changed).toBe(1);
      typed('brickSuppression', 0.4);
      expect(general().changed).toBe(1);
      // Top bias is absent on a new board: it reads the engine's declared TOP_BIAS_DEFAULT -- typed back to it, unchanged again
      typed('brickTopBias', 0.5);
      expect(general().changed).toBe(2);
      typed('brickTopBias', TOP_BIAS_DEFAULT);
      expect(general().changed).toBe(1);
      typed('brickLevel_frame', 0);
      expect(wall().changed).toBe(0);
    } finally {
      for (const k of Object.keys(P.brickSettings)) delete P.brickSettings[k];
      Object.assign(P.brickSettings, saved);
    }
  });

  // (the 2D look and Missing bricks retired 2026-12-28: their rows show only on a saved board that uses them -- one here)
  it('the controls of one brick setting count once: Look\'s two buttons, a slider and its number box', () => {
    const saved = JSON.parse(JSON.stringify(P.brickSettings));
    try {
      applyBrickTabSections('wall');
      document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // the panel re-reads the board (the test above wrote it back)
      expect(hiddenSettings($('brickSharedLayout')).keys.filter((k) => /lookMode|suppression/i.test(k))).toEqual([]); // a new board: not there
      $('brickLook_height').click(); // a saved Height grey board ...
      const e = $('brickSuppression'); e.value = '0.2'; e.dispatchEvent(new Event('change', { bubbles: true })); // ... that crumbles
      const { keys } = hiddenSettings($('brickSharedLayout'));
      expect(keys.filter((k) => k === 'brick:lookMode' || /^brickLook_/.test(k))).toEqual(['brick:lookMode']);
      expect(keys.filter((k) => /suppression/i.test(k))).toEqual(['brick:suppression']);
    } finally {
      for (const k of Object.keys(P.brickSettings)) delete P.brickSettings[k];
      Object.assign(P.brickSettings, saved);
    }
  });

  it('the regroup\'s Easy: Finish, Raised | Carved and the Height show; Wall sits and Wear depth are Full', () => {
    expect(tierOf($('brickFinish_new'))).toBe('easy');
    expect(tierOf($('brickBtnReliefCarved'))).toBe('easy');
    expect(tierOf($('brickReliefHeight'))).toBe('easy');
    for (const id of ['brickBtnTopFlat', 'brickWearIn', 'brickBtnCoverAdd', 'brickGroutEdge']) expect(tierOf($(id)), id).toBe('full');
  });

  it('the surface Wear shows in Easy, its whole row (Fred 2026-12-28, using it on his phone; later than the regroup\'s Full)', () => {
    expect(tierOf($('brickSurfaceWear'))).toBe('easy');
    expect(tierOf($('brickSurfaceWearSlider'))).toBe('easy');
  });
});

// the main app's card (main/layer-stack.js): the card rows and the groups mirrored from the sections
const DOM = '<aside class="cad-sidebar"><div class="panel panel-layers"><div class="panel-body">'
  + '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddRow"><div id="layerStackAddGrid"></div></div><div id="layerStackList"></div><div id="layerStackCard"></div>'
  + '<span id="layerStackSummary"></span><div id="layerStackPark" hidden></div><div id="thickenSettingsPark" hidden><div id="thickenSettings"></div></div><div id="stlLayerBody"></div>'
  // two General sections as _build leaves them (the regroup): More (nothing easy: Full as a whole) and Bricks (shown)
  + `<div id="${sectionDomId('general', 'more')}" class="panel brick-sec" data-tier="full"><div class="panel-header">More</div><div class="panel-body"><div><button type="button" id="lookMode">Look</button></div></div></div>`
  + `<div id="${sectionDomId('general', 'bricks')}" class="panel brick-sec"><div class="panel-header">Bricks</div><div class="panel-body"><div><button type="button" id="boardSet">Set</button></div></div></div>`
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
    // a SAVED board's bricks ('legacy' height model): a new board's ('stand', owner 2026-12-27) has no Lift / Smooth ground rows
    P.brickSettings = { ...(saved || {}), heightModel: 'legacy' };
    _resetLayerStackForTests();
    initLayerStack();
  });
  afterEach(() => { P.brickSettings = saved; window.svgEditor = null; _resetLayerStackForTests(); });

  it('the regroup: Lift and Smooth ground sit in the card\'s More group, Full (Soften outline retired 2026-12-28); no card row of its own outside the sections', () => {
    openLayerStackItem('bricks');
    const tierOfRow = (id) => tierOf(document.querySelector(`#layerStackCard [data-card-row-wrap="${id}"]`));
    expect(['zOffset', 'ground'].map(tierOfRow)).toEqual(['full', 'full']);
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="soften"]')).toBeNull();
    // Overall % retired (owner 2026-12-28): no row at 100 % (tests/bricks-regroup.test.js: a saved board's other value keeps it)
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="strength"]')).toBeNull();
    for (const id of ['zOffset', 'ground']) expect(document.querySelector(`#layerStackCard [data-card-row-wrap="${id}"]`).closest('[data-card-group]').dataset.cardGroup, id).toBe('general_more');
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="relief"]')).toBeNull(); // Bricks are: the On-the-surface panel row
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="over"]')).toBeNull();
    // a one-layer Vector card (the owner's "Ok" 2026-12-27: Relief + the hosted Height in Easy, the rest Full -- plus the seating
    // review's Sits on the board chips, coordinator for Fred 2026-12-27); the two sliders behind the chips, Z offset and Soften
    // edges Full; no Strength (it duplicated the Height: only a several-layer Vector's Overall %) and no Ground (Organic <-> Flat
    // + Texture replaced it)
    openLayerStackItem('layer:0');
    expect(['relief', 'seat', 'zOffset', 'soften', 'follow', 'texture'].map(tierOfRow)).toEqual(['easy', 'easy', 'full', 'full', 'full', 'full']);
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="strength"]')).toBeNull();
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="ground"]')).toBeNull();
  });

  it('a card group takes its section\'s tier (head and all); "N more settings" counts settings, never a fold head, once each', () => {
    openLayerStackItem('bricks');
    const look = document.querySelector('[data-card-group="general_more"]'), board = document.querySelector('[data-card-group="general_bricks"]');
    expect(look.getAttribute('data-tier')).toBe('full');
    expect(tierOf(look.querySelector('.layer-card-group-head'))).toBe('full');
    expect(tierOf(board.querySelector('.layer-card-group-head'))).toBe('easy');
    // the two Full card rows in More (a slider, its number box and its help '?' are ONE setting) + More's Look control
    const { count, keys } = hiddenSettings(document.querySelector('.panel-layers'));
    expect(keys.sort()).toEqual(['card:ground', 'card:zOffset', 'lookMode']);
    expect(count).toBe(3);
  });

  it('Lift (a Full row of the Bricks card) reads as changed off its default, not at it; a saved Soften outline has no row to count on', () => {
    openLayerStackItem('bricks');
    const panel = document.querySelector('.panel-layers');
    expect(hiddenSettings(panel).changed).toBe(0);
    P.brickSettings.softness = 0.05; // Soften outline retired (owner 2026-12-28): a saved value still carves, no row shows it
    expect(hiddenSettings(panel).changed).toBe(0);
    P.brickSettings.zOffset = -0.1;
    expect(hiddenSettings(panel).changed).toBe(1);
    delete P.brickSettings.softness; delete P.brickSettings.zOffset; // the rows' writes at default
    expect(hiddenSettings(panel).changed).toBe(0);
  });

  it('a row picked while the Easy sheet is open: the line re-counts the new card and marks its changed setting', async () => {
    _resetEasyModeForTests(); _resetEasyViewForTests();
    const aside = document.querySelector('.cad-sidebar'), sections = document.createElement('div');
    sections.className = 'cad-sidebar-sections';
    sections.appendChild(aside.querySelector('.panel-layers'));
    aside.appendChild(sections);
    setUiTier('easy');
    initEasyView();
    openLayerStackItem('thicken');
    openEasySection('panel-layers');
    const before = $('easyMore').textContent;
    P.brickSettings.zOffset = -0.1;
    openLayerStackItem('bricks'); // the Bricks card fills under the open sheet (a tap on its row: no new sheet render)
    await new Promise((r) => setTimeout(r, 0));
    // the card's blocks carry their own foot (main/easy-view.js mountMoreFoot): Lift counts and is marked in ITS block's foot,
    // and the sheet's line counts the rest of the panel (the same own-foot-adjusted count it compares on a rebuild)
    const panel = document.querySelector('.panel-layers');
    const fold = panel.querySelector('[data-card-row-wrap="zOffset"]').closest('[data-easy-own-foot]');
    const own = hiddenSettings(fold), all = hiddenSettings(panel);
    expect(own.count).toBeGreaterThan(1);
    expect(fold.querySelector('.easy-more-own').textContent).toMatch(new RegExp(`^${own.count} more settings \u2022 1 changed`));
    const rest = all.count - [...panel.querySelectorAll('[data-easy-own-foot]')].reduce((n, f) => n + hiddenSettings(f).count, 0);
    expect($('easyMore').textContent).not.toBe(before);
    expect($('easyMore').textContent).toBe(rest ? `${rest} more setting${rest === 1 ? '' : 's'}Show \u25B8` : '');
    expect($('easyMoreChanged')).toBeNull(); // the changed setting is counted once, in its block's foot
    delete P.brickSettings.zOffset; // a value cleared under the open sheet: the block's foot re-counts on the panel's change
    panel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(fold.querySelector('.easy-more-own').textContent).not.toMatch(/changed/);
    localStorage.clear(); _resetEasyModeForTests(); _resetEasyViewForTests();
  });
});

