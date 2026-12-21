/**
 * The ESP panel by CONTENT TYPE (Fred 2026-12-21): Settings' top is the MODE tiles (presets) and two boxes per content type
 * (On the board, Also on the site); everything finer is the closed Advanced fold. The boxes are READ from and WRITTEN into
 * the settings Advanced writes (the role, the 'types' role's board set, the hide-in-app switches), so they never disagree.
 * On the board: one tab per type (the client's own tab strip, one page per type); one type alone fills the board.
 * The REAL palette body; the vendored client runs against a fake WebSocket that answers like the device (the board itself
 * is never linked).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initEditorToolBar } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { initArtTabs } from '../bspline-frame-builder/b-spline-gen/html/main/art-tabs.js';
import { loadOverrides, saveOverrides, setHideInApp, releaseHeldModifiers, ESP_PANEL_OVERRIDES_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { startEspPanel, stopEspPanel, ESP_PANEL_ROLE_KEY, TYPE_PAGE_IDS, PREVIEW_IMAGE_ID } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { ESP_CONTENT_TYPES, ESP_MODES, ESP_PANEL_BOARD_KEY, modeOf, contentState } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { getEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { editorSelection } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { currentLoadingStage } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const CHANGE_WAIT = 160;
const HIDDEN = 'data-esp-hidden-in-app';
const linked = async (s) => { for (let i = 0; i < 250 && s.status.state !== 'linked'; i++) await tick(20); await tick(0); };
const flat = (items) => items.flatMap((it) => (it.items ? flat(it.items) : [it]));

function fakeBoard() {
  const board = { sent: [], socket: null };
  class FakeWS {
    constructor(url) { this.url = url; board.socket = this; setTimeout(() => this.onopen?.(), 0); }
    send(data) {
      if (typeof data !== 'string') { board.sent.push({ t: '_binary', bytes: data.length }); return; }
      for (const line of data.split('\n').filter(Boolean)) {
        const m = JSON.parse(line);
        board.sent.push(m);
        if (m.t === 'hello') setTimeout(() => this.onmessage?.({ data: JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) }), 0);
      }
    }
    close() { setTimeout(() => this.onclose?.(), 0); }
  }
  board.WS = FakeWS;
  board.lastLayout = () => board.sent.filter((m) => m.t === 'layout').at(-1);
  board.pages = () => board.sent.filter((m) => m.t === 'page').map((m) => m.id);
  /** A widget's value as the board last got it (a set's values: { [id]: { value, ... } }). */
  board.value = (id) => board.sent.filter((m) => m.t === 'set' && m.values[id] && 'value' in m.values[id]).at(-1)?.values[id].value;
  board.event = (ev) => board.socket.onmessage({ data: JSON.stringify({ t: 'event', rev: board.lastLayout().rev, ...ev }) });
  return board;
}
// happy-dom drops a MutationObserver's records after a GC (tests/esp-panel-editor.test.js): the session's observer is kept
const OBSERVERS = new Set();
const RealMutationObserver = globalThis.MutationObserver;
class KeptMutationObserver extends RealMutationObserver {
  constructor(cb) { super(cb); this.cb = cb; }
  observe(target, opts) { OBSERVERS.add(this); this.target = target; super.observe(target, opts); }
  disconnect() { OBSERVERS.delete(this); super.disconnect(); }
}
const deliver = (el) => { for (const mo of [...OBSERVERS]) if (mo.target === el) mo.cb([], mo); };
const setModal = (display) => { const m = $('svgEditorModal'); m.style.display = display; deliver(m); };
const openEditor = () => setModal('flex');
const closeEditor = () => setModal('none');

beforeAll(() => {
  globalThis.MutationObserver = KeptMutationObserver;
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.togglePanel = vi.fn();
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  initArtTabs();
});
afterAll(() => { globalThis.MutationObserver = RealMutationObserver; });
const realFetch = globalThis.fetch;
const boardLook = (input, init) => (/esp32-lab[.]local/.test(String(input?.url ?? input)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init));
beforeEach(() => { localStorage.clear(); closeEditor(); setEditorTab('artwork'); vi.stubGlobal('fetch', vi.fn(boardLook)); });
afterEach(() => { stopEspPanel(); releaseHeldModifiers(); vi.unstubAllGlobals(); });

const start = async ({ link = false } = {}) => {
  const board = fakeBoard();
  vi.stubGlobal('WebSocket', board.WS);
  const preview = { setAfterRender: vi.fn(), requestRender: vi.fn(), fitToBoard: vi.fn() };
  const s = startEspPanel({ container: $('espPanelSettings'), preview });
  if (link) { s.connectWifi(); await linked(s); }
  return { board, s, preview };
};
const tile = (id) => document.querySelector(`[data-esp-mode="${id}"]`);
const boardBox = (id) => document.querySelector(`[data-esp-board="${id}"]`);
const siteBox = (id) => document.querySelector(`[data-esp-site="${id}"]`);
const boxes = () => Object.fromEntries(ESP_CONTENT_TYPES.map((t) => [t.id, [boardBox(t.id).checked, siteBox(t.id).indeterminate ? 'mixed' : siteBox(t.id).checked]]));
const modeNow = () => $('espModeNow').dataset.espModeNow;
const pageIds = (board) => board.lastLayout().pages.map((p) => p.id);
const pageOf = (board, id) => board.lastLayout().pages.find((p) => p.id === id);
const hiddenNow = () => [...document.querySelectorAll(`[${HIDDEN}]`)];
const tickBox = async (box, on) => { box.checked = on; box.dispatchEvent(new Event('change')); await tick(CHANGE_WAIT); };

describe('the declared tables (Fred 2026-12-21)', () => {
  it('six content types, by form, in tab order; five modes with their board and site sets', () => {
    expect(ESP_CONTENT_TYPES.map((t) => t.id)).toEqual(['panels', 'tools', 'layers', 'view3d', 'canvas', 'actions']);
    const four = ['panels', 'tools', 'layers', 'actions'];
    expect(ESP_MODES.map((m) => [m.id, [...m.board], [...m.offSite]])).toEqual([
      ['preview', ['view3d'], []],
      ['remote', four, []],
      ['fusionCompact', four, four],
      ['canvas', ['canvas'], ['canvas']],
      ['layers', ['layers'], ['layers']],
    ]);
  });
});

describe('Settings: the mode tiles and the boxes on top, everything else in a closed Advanced fold', () => {
  it('a picker of five mode tiles (the icon grid, each its picture), six rows of two boxes, Advanced closed holding the role, rules, Home, pins, lists, hide switches', async () => {
    await start();
    expect($('espModeChip')).toBeTruthy(); // main/icon-select.js mountIconGrid's chip
    expect([...$('espModeGrid').querySelectorAll('[data-esp-mode]')].map((b) => b.dataset.espMode)).toEqual(ESP_MODES.map((m) => m.id));
    for (const m of ESP_MODES) expect(tile(m.id).querySelector('svg'), m.id).toBeTruthy();
    expect([...document.querySelectorAll('[data-esp-board]')].map((b) => b.dataset.espBoard)).toEqual(ESP_CONTENT_TYPES.map((t) => t.id));
    expect([...document.querySelectorAll('[data-esp-site]')]).toHaveLength(6);
    const adv = $('espPanelAdvanced');
    expect(adv.tagName).toBe('DETAILS');
    expect(adv.open).toBe(false);
    for (const id of ['espPanelRole', 'espPanelRules', 'espPanelHome', 'espPanelPins', 'espPanelControls', 'espPanelEditor', 'espPanelHide']) expect(adv.contains($(id)), id).toBe(true);
    // the tiles and boxes come before the fold
    expect($('espModeGrid').compareDocumentPosition(adv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('what a device shows: an untouched one, and one with stored settings', () => {
  it('untouched: Auto (today\'s default, its own name), the Palette\'s types on the board, Panels off the site (the sidebar hides by default), nothing written', async () => {
    const { s } = await start();
    expect(s.role).toBe('auto');
    expect(s.mode).toBe('palette'); // a desktop-size window
    expect(modeNow()).toBe('auto');
    expect(document.querySelector('#espModeGrid .active')).toBeNull();
    expect(boxes()).toEqual({ panels: [true, false], tools: [true, true], layers: [true, true], view3d: [true, true], canvas: [false, true], actions: [true, true] });
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBeNull();
    expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull();
    expect(localStorage.getItem(ESP_PANEL_OVERRIDES_KEY)).toBeNull();
  });

  it('stored Preview role: the 3D preview tile; stored Canvas role with its canvas switch: Canvas; without it: Custom', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    let { s } = await start();
    expect(modeNow()).toBe('preview');
    expect(tile('preview').classList.contains('active')).toBe(true);
    stopEspPanel();
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'canvas');
    saveOverrides(setHideInApp(loadOverrides(), 'canvas', true));
    ({ s } = await start());
    expect(s.mode).toBe('canvas');
    expect(modeNow()).toBe('canvas');
    stopEspPanel();
    saveOverrides(setHideInApp(loadOverrides(), 'canvas', false));
    await start();
    expect(modeNow()).toBe('custom');
  });

  it('stored Palette role: Custom (the menu stays a role of Advanced\'s), its board unchanged: the menu with Home', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const { board, s } = await start({ link: true });
    expect(modeNow()).toBe('custom');
    expect(s.view).toBe('menu');
    expect(pageIds(board)).toEqual(['esp.menu']);
    expect(flat(pageOf(board, 'esp.menu').items).map((it) => it.id)).toContain('home:btnGlobalUndo');
  });
});

describe('a mode writes the same settings Advanced writes; a box changed by hand is Custom', () => {
  it('Remote: role "types" + its four types stored, their switches off; Advanced\'s role select and hide ticks follow', async () => {
    const { s } = await start();
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('types');
    expect(JSON.parse(localStorage.getItem(ESP_PANEL_BOARD_KEY))).toEqual(['panels', 'tools', 'layers', 'actions']);
    expect(loadOverrides().hideInApp).toEqual({ sidebar: false, tools: false, options: false, layers: false, actions: false });
    expect(s.mode).toBe('types');
    expect($('espPanelRole').value).toBe('types');
    expect(modeNow()).toBe('remote');
    expect(tile('remote').classList.contains('active')).toBe(true);
    const hide = $('espPanelHide'); hide.open = true; hide.dispatchEvent(new Event('toggle'));
    expect(document.querySelector('[data-esp-hide="sidebar"]').checked).toBe(false);
    // a box by hand: Panels off the site -> Fusion-compact-like but not all: Custom; the switch Advanced shows follows
    await tickBox(siteBox('panels'), false);
    expect(loadOverrides().hideInApp.sidebar).toBe(true);
    expect(modeNow()).toBe('custom');
    expect(document.querySelector('#espModeGrid .active')).toBeNull();
  });

  it('Advanced\'s role select to Preview: the boxes show the 3D view alone and the 3D preview tile', async () => {
    await start();
    $('espPanelRole').value = 'preview'; $('espPanelRole').dispatchEvent(new Event('change'));
    expect(boxes().view3d).toEqual([true, true]);
    expect(ESP_CONTENT_TYPES.filter((t) => boardBox(t.id).checked).map((t) => t.id)).toEqual(['view3d']);
    expect(modeNow()).toBe('preview');
  });

  it('ticking the board boxes to the 2D canvas alone writes the Canvas role (not a second way to show it)', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    const { s } = await start();
    await tickBox(boardBox('canvas'), true);
    expect(s.role).toBe('types'); // 3D view + canvas: a set of its own
    await tickBox(boardBox('view3d'), false);
    expect(s.role).toBe('canvas');
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('canvas');
  });

  it('modeOf: a type off the board does not count its site box', () => {
    expect(modeOf(contentState(['view3d'], { sidebar: true, canvas: true }))?.id).toBe('preview');
    expect(modeOf(contentState(['view3d'], { view3d: true }))).toBeNull();
  });
});

describe('the board: one tab per type on it; one type fills the board', () => {
  it('Remote, editor closed: Panels | Layers | Actions tabs (Tools waits for the editor); Panels is the menu without Home or the 3D view; nothing hidden', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('remote');
    await tick(CHANGE_WAIT);
    expect(s.view).toBe('types');
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    expect(board.lastLayout().pages.map((p) => p.title)).toEqual(['Panels', 'Layers', 'Actions']);
    const panels = flat(pageOf(board, TYPE_PAGE_IDS.panels).items);
    expect(panels.some((it) => String(it.id).startsWith('home:'))).toBe(false);
    const rows = board.value('esp.menu.root').rows.map((r) => r.id);
    expect(rows).not.toContain('esp.view3d');
    expect(rows.length).toBeGreaterThan(0);
    expect(flat(pageOf(board, TYPE_PAGE_IDS.actions).items).map((it) => it.id)).toEqual(['home:btnRandomSeed', 'home:btnGlobalUndo', 'home:btnGlobalRedo', 'home:btnDownload']);
    expect(hiddenNow()).toEqual([]);
  });

  it('Remote, the 2D editor opens: the Tools tab comes (tools + the tool\'s settings) and the board goes to it; Layers is the editor\'s list; Actions the editor\'s', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('remote');
    await tick(CHANGE_WAIT);
    setEditorTab('brick');
    openEditor();
    await tick(CHANGE_WAIT);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.tools, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    expect(board.pages().at(-1)).toBe(TYPE_PAGE_IDS.tools);
    expect(flat(pageOf(board, TYPE_PAGE_IDS.tools).items).map((it) => it.id)).toContain('brickTool_brush');
    expect(flat(pageOf(board, TYPE_PAGE_IDS.layers).items).map((it) => it.id)).toContain('editorLayerStackList');
    expect(flat(pageOf(board, TYPE_PAGE_IDS.actions).items).map((it) => it.id)).toEqual(['home:editorUndo', 'home:editorRedo', 'home:editorCancel', 'home:editorApply']);
    // the Panels tab reaches the editor's own settings panel
    expect(board.value('esp.menu.root').rows.map((r) => r.id)).toContain('esp.editorPanel');
    closeEditor();
    await tick(CHANGE_WAIT);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
  });

  it('Fusion compact: the sidebar and the header\'s actions leave the site while linked; in the editor its tools, tool row and layer list too', async () => {
    const { s } = await start({ link: true });
    s.setMode('fusionCompact');
    await tick(CHANGE_WAIT);
    expect(document.querySelector('.cad-main-content').getAttribute(HIDDEN)).toBe('sidebar');
    for (const id of ['btnGlobalUndo', 'btnGlobalRedo', 'btnDownload', 'btnRandomSeed', 'editorApply', 'editorCancel']) expect($(id).getAttribute(HIDDEN), id).toBe('gone');
    expect($('editorLayerStack').getAttribute(HIDDEN)).toBe('gone');
    expect($('editorToolbarTop').getAttribute(HIDDEN)).toBe('gone'); // the editor's whole top bar
    expect(document.querySelector('.cad-viewport').hasAttribute(HIDDEN)).toBe(false); // the site keeps the view
    s.disconnect();
    await tick(CHANGE_WAIT);
    expect(hiddenNow()).toEqual([]);
  });

  it('Tools off the site = the editor\'s WHOLE top bar (owner: "the 2-3 rows of tools at the top"): its tool row and the top strip with every group in it (context bar, grid, stroke, colour, style, font, expand)', async () => {
    const { s } = await start({ link: true });
    s.setContent({ board: ['tools'], site: { tools: false } });
    for (const tab of ['artwork', 'brick', 'height', 'lattice', 'frame']) {
      setEditorTab(tab);
      openEditor();
      await tick(CHANGE_WAIT);
      const top = $('editorToolbarTop');
      expect(top.getAttribute(HIDDEN), tab).toBe('gone');
      for (const id of ['editorToolBar', 'editorStrokeGroup', 'editorColorGroup', 'editorGridGroup']) expect(top.contains($(id)), `${tab} ${id}`).toBe(true);
      closeEditor();
      await tick(CHANGE_WAIT);
    }
    s.disconnect();
    await tick(CHANGE_WAIT);
    expect($('editorToolbarTop').hasAttribute(HIDDEN)).toBe(false);
  });

  it('one type alone (3D preview, Canvas, Layers): ONE page, so no tab strip; the pictures fill it', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('preview');
    await tick(CHANGE_WAIT);
    expect(board.lastLayout().pages).toHaveLength(1);
    expect(board.lastLayout().pages[0].items).toEqual([expect.objectContaining({ type: 'image', id: PREVIEW_IMAGE_ID, fill: true })]);
    s.setMode('layers');
    await tick(CHANGE_WAIT);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.layers]);
    s.setMode('canvas');
    openEditor();
    await tick(CHANGE_WAIT);
    expect(board.lastLayout().pages).toHaveLength(1);
    expect(board.lastLayout().pages[0].items).toEqual([expect.objectContaining({ type: 'image', fill: true, draw: true })]);
  });

  it('Layers in the main view: the stack\'s rows; Layers off the site hides the EDITOR\'s list only', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('layers');
    await tick(CHANGE_WAIT);
    const list = board.value('esp.layers.list');
    expect(list.rows[0]).toEqual({ id: 'frame', label: FRAME_LABELS.wood });
    expect(list.selected).toBeNull();
    expect(hiddenNow().filter((e) => e.closest('.cad-main-content'))).toEqual([]);
    expect($('editorLayerStack').getAttribute(HIDDEN)).toBe('gone');
  });

  // Owner 2026-12-21 ("if I tap a brick layer, the phone shows the brick view and its settings"): a 3D tap opens the 2D
  // editor on the row's own tab (EDITOR_TABS, through the editor's own door and its loading card), the row selected there
  describe('a tap on a row in 3D opens the 2D editor on that row\'s tab, the row selected', () => {
    let opened;
    beforeEach(() => {
      opened = [];
      window.svgEditor._layers = [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 }];
      window.svgEditor._activeLayer = '3';
      window.svgEditor.open = () => opened.push(currentLoadingStage()?.id ?? null);
    });
    afterEach(() => { delete window.svgEditor.open; window.svgEditor._layers = []; window.svgEditor._activeLayer = null; });
    const tapRow = async (row) => {
      const { board, s } = await start({ link: true });
      s.setMode('layers');
      await tick(CHANGE_WAIT);
      expect(board.value('esp.layers.list').rows.map((r) => r.id)).toContain(row);
      board.event({ id: 'esp.layers.list', kind: 'select', row });
      await vi.waitFor(() => expect($('svgEditorModal').style.display).toBe('flex'));
      await tick(CHANGE_WAIT);
      return board;
    };
    it('Bricks: the editor opens on the Brick tab with Bricks selected, behind the loading card', async () => {
      await tapRow('bricks');
      expect(getEditorTab()).toBe('brick');
      expect(editorSelection().key).toBe('bricks');
      expect(opened).toEqual(['openEditor']);
    });
    it('Wood frame: the editor opens on the Frame tab with the frame selected', async () => {
      await tapRow('frame');
      expect(getEditorTab()).toBe('frame');
      expect(editorSelection().key).toBe('frame');
      expect(opened).toEqual(['openEditor']);
    });
  });
});
