/**
 * Redesign phase 4 (Fred's mockups shots/seatD/redesign/mock_Brick_*; advisor pick A, 2026-10-14): the Brick drawer is
 * ONE collapse tree (main/brick-tab-sections.js BRICK_DRAWER_TREE). An ELEMENT branch opens by arming its tool -- an
 * accordion in step with the tool row (the element settings follow the armed tool); General and Layers fold on their
 * own and are remembered per device. The REAL palette body, the engine mocked.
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

import { initBrickPanel, brickTabs, activeBrickTab, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_REGIONS, BRICK_DRAWER_TREE, BRICK_TREE_DEFAULT_OPEN, BRICK_TREE_OPEN_KEY, brickBranchDomId } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const branch = (id) => $(brickBranchDomId(id));
const open = (id) => branch(id).classList.contains('open');
const caret = (id) => branch(id).querySelector('.drawer-branch-caret');
const head = (id) => branch(id).querySelector('.drawer-branch-head');

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {} };
  initBrickPanel();
});

describe('the declaration', () => {
  it('every host declared is in the real palette and sits in its branch; the strip lists the tools only', () => {
    for (const b of BRICK_DRAWER_TREE) for (const h of b.hosts) expect(branch(b.id).contains($(h)), `${b.id} ${h}`).toBe(true);
    // brick regions (Fred 2026-12-25): Wall / Frame are regions (layer rows), not tool buttons: their branches arm through selectBrickRegion
    const tools = [...brickTabs().map((t) => t.id), ...BRICK_REGIONS.map((r) => r.tab)];
    for (const b of BRICK_DRAWER_TREE) if (b.armsTool) expect(tools, b.id).toContain(b.armsTool);
    expect(tools).not.toContain('general');
  });
  it('General keeps the retired tab\'s id on its header; General OPEN (the feature block, Fred 2026-12-28); no Layers card (the editor layer stack lists them)', () => {
    expect(head('general').id).toBe('brickTab_general');
    expect(BRICK_TREE_DEFAULT_OPEN).toEqual(['general']);
    expect(BRICK_DRAWER_TREE.map((b) => b.id)).not.toContain('layers');
    expect(open('general')).toBe(true);
  });
  it('the Raised brush merged into the Brush: no tree branch of its own (its Lift is the Brick stroke tool\'s bar row)', () => {
    // brick regions (Fred 2026-12-25); Fred 2026-12-27 ("grout cut and stroke should be a tool not a panel"): the Lift left the
    // Brush's Height section for the tool's top-bar row (main/editor-tool-bar.js EDITOR_TOOL_BAR.brick.brush)
    expect(BRICK_DRAWER_TREE.filter((b) => b.id === 'raisedBrush').length).toBe(0);
    expect(branch('brush').contains($('brickRaisedLevelRow'))).toBe(false);
  });
});

describe('an element branch opens by arming its tool: an accordion in step with the tool row', () => {
  it('no tool armed: no element branch open', () => {
    for (const b of BRICK_DRAWER_TREE.filter((x) => x.armsTool)) expect(open(b.id), b.id).toBe(false);
  });
  it('a tool picked in the row opens ITS branch only', () => {
    selectBrickRegion('wall');
    expect(open('wall')).toBe(true);
    selectBrickRegion('frame');
    expect(open('frame')).toBe(true);
    expect(open('wall')).toBe(false);
    expect(branch('frame').classList.contains('armed')).toBe(true);
  });
  it('the row arms Brush: its card opens, Frame\'s closes', () => {
    $('brickTool_brush').click();
    expect(activeBrickTab()).toBe('brush');
    expect($('brickTool_brush').classList.contains('active')).toBe(true);
    expect(open('brush')).toBe(true);
    expect(open('frame')).toBe(false);
  });
  it('the armed branch\'s caret folds it (the tool stays armed); its header opens it again', () => {
    caret('brush').click();
    expect(open('brush')).toBe(false);
    expect(activeBrickTab()).toBe('brush');
    head('brush').click();
    expect(open('brush')).toBe(true);
    head('brush').click(); // armed: the header toggles like the caret
    expect(open('brush')).toBe(false);
    expect(activeBrickTab()).toBe('brush');
    head('brush').click();
    expect(open('brush')).toBe(true);
  });
  it('an unarmed element branch\'s caret does nothing (its settings follow the armed tool)', () => {
    caret('wall').click();
    expect(open('wall')).toBe(false);
    expect(activeBrickTab()).toBe('brush');
  });
});

/** Fred 2026-11-24 (phone, Brick tab: the tool row and the four element headers below it were the same five choices):
 *  below the tool row only the ARMED tool's card shows. Fred 2026-12-28 (the Bricks regroup, "general above + layer"): the
 *  feature block (General) shows ABOVE it always, as the main app's card. */
const shown = (id) => branch(id).style.display !== 'none';
const shownBranches = () => [...$('brickDrawerTree').querySelectorAll(':scope > .drawer-branch')].filter((s) => s.style.display !== 'none').map((s) => s.dataset.branch);
const elementCards = () => BRICK_DRAWER_TREE.filter((b) => b.armsTool && shown(b.id));
const rowTool = () => brickTabs().find((t) => $(t.buttonId).classList.contains('active'))?.id ?? null;
// brick regions: Wall / Frame arm through the region API (no tool button), Brush / Scissors through their buttons
const armTool = (t) => (t.region ? selectBrickRegion(t.id) : $(t.buttonId).click());
describe('one element card: the armed tool\'s, below the tool row', () => {
  const hostNodes = new Map();
  beforeAll(() => { for (const b of BRICK_DRAWER_TREE) for (const h of b.hosts) hostNodes.set(h, $(h)); });
  const withCard = () => [...BRICK_REGIONS.filter((r) => r.id !== 'strokes').map((r) => ({ id: r.tab, label: r.label, region: true })),
    ...brickTabs().filter((x) => BRICK_DRAWER_TREE.some((b) => b.armsTool === x.id))];
  it('the tree shows the feature block (General) then exactly the armed tool\'s card, for each region / tool with settings', () => {
    expect(withCard().map((t) => t.id)).toEqual(['wall', 'frame', 'brush']);
    for (const t of withCard()) {
      armTool(t);
      expect(shownBranches(), t.id).toEqual(['general', BRICK_DRAWER_TREE.find((b) => b.armsTool === t.id).id]);
    }
  });
  it('arming each tool swaps the card: its title is the layer row\'s name, its summary and hosts the tool\'s, open; the host nodes are the same nodes', () => {
    for (const t of withCard()) {
      armTool(t);
      const cards = elementCards();
      expect(cards.length, t.id).toBe(1);
      const [card] = cards;
      expect(branch(card.id).querySelector('.drawer-branch-title').textContent, t.id).toBe(card.title); // (the layer list's name: Wall / Brick frame / Strokes)
      expect(branch(card.id).querySelector('.drawer-branch-summary').textContent, t.id).toBe(card.summary);
      expect(open(card.id), t.id).toBe(true);
      for (const h of card.hosts) {
        expect($(h), h).toBe(hostNodes.get(h));
        expect(branch(card.id).querySelector(':scope > .drawer-branch-body').contains($(h)), h).toBe(true);
      }
    }
  });
  it('Scissors (no settings): no element card; the feature block (General) stays', () => {
    $('brickTool_scissors').click();
    expect(elementCards().map((b) => b.id)).toEqual([]);
    expect(shownBranches()).toEqual(['general']);
    selectBrickRegion(null, { arm: true }); // the Bricks row: no region, General only
    expect(shownBranches()).toEqual(['general']);
  });
  it('the tool row and the card never disagree (Select, Brush\'s sub-tool, keeps the Brush card)', () => {
    for (const t of brickTabs().filter((x) => !x.regionTool)) { // (the region tools: below)
      $(t.buttonId).click();
      const r = brickTabs().find((x) => !x.regionTool && $(x.buttonId).classList.contains('active'))?.id ?? null; // (the always-on Select also lights with the Brick stroke's Select sub-tool: Fred 2026-12-29)
      expect(r, t.id).toBe(t.id);
      expect(elementCards().map((b) => b.armsTool), t.id).toEqual(BRICK_DRAWER_TREE.some((b) => b.armsTool === r) ? [r] : []);
    }
    $('brickTool_brush').click();
    // Fred 2026-12-28: a region's top-bar tool lights itself and keeps its region's card
    for (const region of ['wall', 'frame']) {
      selectBrickRegion(region);
      for (const t of brickTabs().filter((x) => x.regionTool && $(x.buttonId).style.display !== 'none')) {
        $(t.buttonId).click();
        expect(rowTool(), t.id).toBe(t.id);
        expect(elementCards().map((b) => b.armsTool), `${region} ${t.id}`).toEqual([region]);
      }
    }
    $('brickTool_brush').click();
    $('brickSubTool_brush_select').click(); // (Fred 2026-12-27: the Stripe sub-tool is gone)
    expect(activeBrickTab()).toBe('brush');
    expect(brickTabs().find((x) => !x.regionTool && $(x.buttonId).classList.contains('active'))?.id).toBe('brush'); // (Select also lights: Fred 2026-12-29)
    expect(elementCards().map((b) => b.id)).toEqual(['brush']);
  });
});

describe('General and Layers fold on their own, remembered per device', () => {
  it('General (shown while no region is selected) opens; its caret folds it; the open set is stored', () => {
    selectBrickRegion(null, { arm: true }); // brick regions (Fred 2026-12-25): General is the Bricks row's, and the row opens it
    expect(open('general')).toBe(true);
    caret('general').click();
    expect(open('general')).toBe(false);
    expect(JSON.parse(localStorage.getItem(BRICK_TREE_OPEN_KEY))).not.toContain('general');
    head('general').click(); // the title toggles too: closed -> open -> closed
    expect(open('general')).toBe(true);
    head('general').click();
    expect(open('general')).toBe(false);
  });
  it('the Brick start hint keeps its own slot under Generate (no Layers card)', () => {
    expect([...$('brickLayersSlot').children].map((c) => c.id)).toEqual(['brickStartHint']);
    expect(branch('layers')).toBeNull();
  });
});
