/**
 * The ESP panel by CONTENT TYPE (Fred 2026-12-21): Settings' top is the SHARED ESP TAB (the client's link.boardSettings,
 * owner 2026-12-22): the MODE tiles (presets) and two boxes per content type (On the board, Off the app = our "also on the
 * site" the other way round), fed from our tables; everything finer is the closed Advanced fold. The boxes are READ from and WRITTEN into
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
import { startEspPanel, stopEspPanel, ESP_PANEL_ROLE_KEY, TYPE_PAGE_IDS, PREVIEW_MODEL_ID, PREVIEW_DEBOUNCE_MS, ESP_PANEL_APP } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { ESP_CONTENT_TYPES, ESP_MODES, ESP_PANEL_BOARD_KEY, ESP_SITE_REGIONS, modeOf, contentState, tabTypes, typeSite, drawsSite, espWindow, windowLayout, ESP_WINDOW_SIZES, ESP_TYPE_SPLITS, readBoardTypes, carryAlternate } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';
import { tabRoot, tile, modeNow, boardBox, offBox, tabSelect, tickBox as tickTabBox, ownItems } from './esp-tab.js';
import { MOBILE_QUERY } from '../bspline-frame-builder/b-spline-gen/html/editor/breakpoints.js';
import { PANEL_TYPES } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-vendor/espPanel.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { getEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { editorSelection, initLayerStack, refreshEditorStack, refreshLayerStack, stackSequence, THICKEN_LINE_KEY, BACK_LINE_KEY, openStackRowInEditor, openStackKey, openRowMenu } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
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
  const board = { sent: [], socket: null, waiters: [] };
  class FakeWS {
    constructor(url) { this.url = url; board.socket = this; setTimeout(() => this.onopen?.(), 0); }
    send(data) {
      if (typeof data !== 'string') { board.sent.push({ t: '_binary', bytes: data.length }); return; }
      for (const line of data.split('\n').filter(Boolean)) {
        const m = JSON.parse(line);
        board.sent.push(m);
        board.waiters = board.waiters.filter((w) => !w());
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
  /** Resolves once what the board has received satisfies `pred` -- looked at now and on every message after (gate-flakes
   *  2026-12-24, the merge gate's flakes). A change reaches the board on the client's time, not a fixed one: the session's
   *  push is throttled (CHANGE_THROTTLE_MS) from the END of the app's own async work (a row menu's Rename runs after its
   *  asked text resolves, then rebuilds the lists), and a new layout goes only once the client has hashed every new icon
   *  (crypto.subtle.digest, one at a time: the editor's tool pages bring dozens). Under the gate's load both ran past a fixed
   *  CHANGE_WAIT and the test read the board before the change was sent (MEASURED: the full suite + 10 copies of this file,
   *  Rename 10/10, the editor's Tools pages 3-4/10). A board that never gets it fails on the test's own timeout. */
  board.until = (pred) => new Promise((resolve) => {
    const look = () => { let ok = false; try { ok = !!pred(); } catch { ok = false; } if (ok) resolve(); return ok; };
    if (!look()) board.waiters.push(look);
  });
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
  const preview = { setOnGeometry: vi.fn(), fitToBoard: vi.fn() };
  const s = startEspPanel({ container: $('espPanelSettings'), preview });
  if (link) { s.connectWifi(); await linked(s); }
  return { board, s, preview };
};
/** The tab's boxes: [on the board, off the app] per type. */
const boxes = () => Object.fromEntries(ESP_CONTENT_TYPES.map((t) => [t.id, [boardBox(t.id).checked, offBox(t.id).checked]]));
const pageIds = (board) => board.lastLayout().pages.map((p) => p.id);
/** Waits for the board's pages to be `ids` (board.until: the layout comes on the client's time). */
const pagesAre = (board, ids) => board.until(() => JSON.stringify(pageIds(board)) === JSON.stringify(ids));
const pageOf = (board, id) => board.lastLayout().pages.find((p) => p.id === id);
const hiddenNow = () => [...document.querySelectorAll(`[${HIDDEN}]`)];
const tickBox = (box, on) => tickTabBox(box, on, () => tick(CHANGE_WAIT));

describe('the declared tables (Fred 2026-12-21)', () => {
  // the editor redesign step 2 (owner 2026-12-23): the editor's top bar is two types, its tool buttons and its settings row
  it('seven content types, by form, in tab order; four modes with their board and site sets (each takes off the site what it puts on the board, owner 2026-12-23)', () => {
    expect(ESP_CONTENT_TYPES.map((t) => t.id)).toEqual(['panels', 'toolbar', 'toolSettings', 'layers', 'view3d', 'canvas', 'actions']);
    const four = ['panels', 'toolbar', 'toolSettings', 'layers', 'actions'];
    expect(ESP_MODES.map((m) => [m.id, [...m.board], [...m.offSite]])).toEqual([
      ['preview', ['view3d'], ['view3d']], // owner 2026-12-21: in that mode the 3D is on the board only
      ['remote', four, four], // owner 2026-12-23: a mode takes off the site what it shows; 'Fusion compact' went ("Fusion is just a screen size")
      ['canvas', ['canvas'], ['canvas']],
      ['layers', ['layers'], ['layers']],
    ]);
  });
});

describe('the preview: the shared tab draws the client\'s layoutPicture (esp32-lab 0cef26c; one preview of the set in use since 2aea87d) from ESP_CONTENT_TYPES glyph + region', () => {
  it('each type\'s glyph is its Lucide icon, its site its share of its region; per mode: its board glyphs (a tab strip for several), its off-the-app types dashed', async () => {
    // each type's shared panel kind (the client's PANEL_TYPES, esp32-lab fb5199c, Fred 2026-12-23): its icon comes from there,
    // the same Lucide icons as before (list, wrench, layers, box, pencil, zap)
    expect(ESP_CONTENT_TYPES.map((t) => [t.id, t.kind, PANEL_TYPES[t.kind]?.icon ?? null, t.region])).toEqual([
      ['panels', 'menu', 'list', 'sidebar'], ['toolbar', 'toolbar', 'rectangle-ellipsis', 'top'], ['toolSettings', 'settings', 'sliders-horizontal', 'top'], ['layers', 'layers', 'layers', null],
      ['view3d', 'view3d', 'box', 'view'], ['canvas', 'canvas', 'pencil', 'view'], ['actions', 'actions', 'zap', 'top']]);
    // the tab's types: the glyph's SVG and each type's share of its region (ESP_REGION_SHARE: the header side by side, the
    // view whole for each: they take turns there; Layers none: its list is the 2D editor's, not in this window); a browser by
    // default (the measured 1280 x 800 frame, esp32-lab 8b0127b: ESP_SITE_REGIONS.pc)
    const r1 = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v]));
    expect(tabTypes().map((t) => [t.id, !('glyph' in t) && t.kind === ESP_CONTENT_TYPES.find((x) => x.id === t.id).kind, r1(t.site({ board: [] }))])).toEqual([
      ['panels', true, { x: 0, y: 14, w: 20.3, h: 86 }], ['toolbar', true, { x: 0, y: 0, w: 33.3, h: 14 }], ['toolSettings', true, { x: 33.3, y: 0, w: 33.3, h: 14 }],
      ['layers', true, null], ['view3d', true, { x: 21.1, y: 14, w: 78.9, h: 86, fill: '#cfe6f5' }],
      ['canvas', true, null], ['actions', true, { x: 66.7, y: 0, w: 33.3, h: 14 }]]);
    await start();
    /** The one preview with the mode `id` in force (its tile tapped). */
    const pic = (id) => { tile(id).click(); return document.querySelector('#espBoardSettings .esp-settings-preview').innerHTML; };
    const tabs = (svg) => { const n = (svg.match(/class="esp-pic-page/g) || []).length; return n > 1 ? n : 0; }; // the board's pages (fb5199c: every page drawn, the front one big)
    const dashed = (svg) => (svg.match(/stroke-dasharray/g) || []).length;
    const glyphOf = (kind) => PANEL_TYPES[kind].glyph.match(/ d="([^"]+)"/)[1]; // the shared panel type's icon (fb5199c)
    expect(pic('remote')).toContain(glyphOf('menu')); // the first type's glyph (Panels: list)
    expect(ESP_MODES.map((m) => { const svg = pic(m.id); return [m.id, tabs(svg), dashed(svg)]; }))
      .toEqual([['preview', 0, 1], ['remote', 5, 4], ['canvas', 0, 1], ['layers', 0, 0]]);
    for (const [id, kind] of [['preview', 'view3d'], ['canvas', 'canvas'], ['layers', 'layers']]) expect(pic(id), id).toContain(glyphOf(kind));
  });
});

describe('the preview\'s window (esp32-lab 8b0127b window: { shape, parts }): our measured frame per layout, each type\'s site inside its part', () => {
  const r1 = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v]));
  const inside = (a, b) => a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.h <= b.y + b.h + 1e-9;
  it('the layout: the app\'s own two -- stacked (phone picture: a phone, an upright tablet) or side by side (pc picture: a PC, the Fusion palette); never the place', () => {
    // by the screen only (owner 2026-12-23 "Fusion is just a screen size"): the app's own stacking query picks the phone
    // picture (a phone, an upright tablet), anything else the pc one (a PC, the Fusion palette)
    expect(ESP_WINDOW_SIZES.map((z) => [z.id, z.query ?? null])).toEqual([['phone', MOBILE_QUERY], ['pc', null]]);
    expect([true, false].map((stacked) => windowLayout((q) => stacked && q === MOBILE_QUERY))).toEqual(['phone', 'pc']);
    expect(windowLayout()).toBe('pc');
    expect(Object.keys(ESP_SITE_REGIONS)).toEqual(['pc', 'phone']);
    expect(['pc', 'phone'].map((l) => espWindow(l).shape)).toEqual(['wide', 'phone']);
  });
  it('each layout: header, sidebar, view as its parts, inside 0-100 and apart; every type\'s site inside its region\'s part', () => {
    for (const layout of ['pc', 'phone']) {
      const win = espWindow(layout);
      expect(win.parts.length, layout).toBe(3);
      for (const p of win.parts) {
        expect(Object.keys(p).sort(), layout).toEqual(['h', 'w', 'x', 'y']);
        expect(inside(p, { x: 0, y: 0, w: 100, h: 100 }), `${layout} ${JSON.stringify(p)}`).toBe(true);
        expect(p.w > 0 && p.h > 0, layout).toBe(true);
      }
      for (const [i, a] of win.parts.entries()) for (const b of win.parts.slice(i + 1)) // no two parts overlap
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${layout} overlap`).toBe(true);
      for (const t of ESP_CONTENT_TYPES.filter((x) => x.region)) {
        const { fill, ...r } = ESP_SITE_REGIONS[layout][t.region];
        expect(inside(typeSite(t, layout), r), `${layout} ${t.id}`).toBe(true);
      }
      // the tab's types read the layout on each draw (site is a function the client calls per draw, esp32-lab 9e2e8a0)
      let now = 'pc';
      const types = tabTypes(() => now);
      now = layout;
      expect(types.map((t) => t.site({ board: [] }))).toEqual(ESP_CONTENT_TYPES.map((t) => (t.id === 'canvas' ? null : typeSite(t, layout)))); // the view's one box: the 3D view's (nothing of it on the board)
    }
    // the phone stacks the view over the sidebar (measured at 390 x 844)
    expect(tabTypes(() => 'phone').map((t) => [t.id, r1(t.site({ board: [] }))])).toEqual([
      ['panels', { x: 0, y: 35.8, w: 100, h: 64.2 }], ['toolbar', { x: 0, y: 0, w: 33.3, h: 14 }], ['toolSettings', { x: 33.3, y: 0, w: 33.3, h: 14 }],
      ['layers', null], ['view3d', { x: 0, y: 14, w: 100, h: 20.4, fill: '#cfe6f5' }],
      ['canvas', null], ['actions', { x: 66.7, y: 0, w: 33.3, h: 14 }]]);
  });
  it('one box per view, one icon (esp32-lab de19612 draws a type\'s icon in its box): the view\'s box goes to the one on the board now, else the 3D view', () => {
    const viewOwner = (board) => tabTypes(() => 'pc').filter((t) => t.site({ board, offSite: [] }) && ESP_CONTENT_TYPES.find((x) => x.id === t.id).region === 'view').map((t) => t.id);
    expect([[], ['canvas'], ['view3d'], ['panels', 'tools', 'layers', 'actions'], ['canvas', 'view3d']].map(viewOwner))
      .toEqual([['view3d'], ['canvas'], ['view3d'], ['view3d'], ['view3d']]);
    expect(['top', 'sidebar'].map((r) => ESP_CONTENT_TYPES.filter((t) => t.region === r).every((t) => drawsSite(t, [])))).toEqual([true, true]);
  });
  it('the 3D view and the 2D canvas take turns in the view: each fills the whole view in every layout (owner 2026-12-23: not a third of it); Layers has no site in this window (its list is the 2D editor\'s; owner 2026-12-23 "Is that really layers")', () => {
    for (const layout of ['pc', 'phone']) {
      const { fill, ...view } = ESP_SITE_REGIONS[layout].view, side = ESP_SITE_REGIONS[layout].sidebar;
      for (const id of ['view3d', 'canvas']) {
        const { fill: f, ...r } = typeSite(ESP_CONTENT_TYPES.find((t) => t.id === id), layout);
        expect(r, `${layout} ${id}`).toEqual(view);
      }
      const [panels, layers] = ['panels', 'layers'].map((id) => typeSite(ESP_CONTENT_TYPES.find((t) => t.id === id), layout));
      expect(layers, `${layout} layers`).toBeNull();
      const { fill: pf, ...p } = panels, { fill: sf, ...sd } = side;
      expect(p, `${layout} panels = the whole sidebar`).toEqual(sd);
    }
  });
});

describe('Settings: the shared ESP tab on top (fed from our tables), everything else in a closed Advanced fold', () => {
  it('the tab: its connect control (#espPanelConnect), a tile per ESP_MODES entry over one preview, On the board / Off the app for the six types, Swap with, BOOT / PWR; the notes; Advanced closed holding the role, rules, Home, pins, lists, hide switches', async () => {
    await start();
    expect(tabRoot()).toBeTruthy();
    expect($('espPanelConnect').classList.contains('esp-settings-connect')).toBe(true);
    expect($('espPanelConnect').querySelector('.esp-connect')).toBeTruthy();
    const tiles = [...document.querySelectorAll('#espBoardSettings .esp-settings-tile')];
    expect(tiles.map((b) => [b.textContent, b.title])).toEqual(ESP_MODES.map((m) => [m.label, m.title]));
    expect(document.querySelector('#espBoardSettings .esp-settings-preview svg')).toBeTruthy(); // one preview (2aea87d; the tiles are words)
    expect([...document.querySelectorAll('#espBoardSettings .esp-settings-type')].map((e) => e.textContent)).toEqual(ESP_CONTENT_TYPES.map((t) => t.label));
    for (const t of ESP_CONTENT_TYPES) { expect(boardBox(t.id), t.id).toBeTruthy(); expect(offBox(t.id), t.id).toBeTruthy(); }
    expect([...tabSelect('Swap with').options].map((o) => o.value)).toEqual(['', ...ESP_MODES.map((m) => m.id), '=now']); // '=now': "This set now", a Custom alternate
    expect(tabSelect('BOOT, short press').value).toBe('swap');
    expect(tabSelect('PWR, short press').value).toBe('none');
    const adv = $('espPanelAdvanced');
    expect(adv.tagName).toBe('DETAILS');
    expect(adv.open).toBe(false);
    for (const id of ['espPanelRole', 'espPanelRules', 'espPanelHome', 'espPanelPins', 'espPanelControls', 'espPanelEditor', 'espPanelHide']) expect(adv.contains($(id)), id).toBe(true);
    // the tab comes before the fold, inside the Settings box
    expect($('espPanelSettings').contains(tabRoot())).toBe(true);
    expect(tabRoot().compareDocumentPosition(adv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('what a device shows: an untouched one, and one with stored settings', () => {
  // Owner 2026-12-21 ("Auto is too much"; "I'd go with layers"): an untouched device starts in the LAYERS mode, phone and
  // computer alike; nothing is written until the user changes something
  for (const [name, phone] of [['a computer', false], ['a phone', true]]) {
    it(`untouched, on ${name}: the Layers mode (its tile selected), the layer list full screen, nothing written`, async () => {
      const real = window.matchMedia;
      window.matchMedia = (q) => ({ matches: phone && /max-width/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
      try {
        const { board, s } = await start({ link: true });
        expect(s.mode).toBe('types');
        expect(s.content.board).toEqual(['layers']);
        expect(modeNow()).toBe('layers');
        expect(tile('layers').classList.contains('on')).toBe(true);
        expect(boxes()).toEqual({ panels: [false, false], toolbar: [false, false], toolSettings: [false, false], layers: [true, true], view3d: [false, false], canvas: [false, false], actions: [false, false] });
        expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.layers]); // one page: no tab strip
        expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBeNull();
        expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull();
        expect(localStorage.getItem(ESP_PANEL_OVERRIDES_KEY)).toBeNull();
        expect(localStorage.getItem(`espPanel.${ESP_PANEL_APP.id}.boardSettings`)).toBeNull(); // the tab's own store too
      } finally { window.matchMedia = real; }
    });
  }

  it('untouched and linked: the sidebar stays (the old whole-sidebar default cannot hide it); the 2D editor\'s layer list leaves the site', async () => {
    await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(document.querySelector('.cad-main-content').getAttribute(HIDDEN)).toBeNull();
    openEditor();
    await tick(CHANGE_WAIT);
    expect($('editorLayerStack').getAttribute(HIDDEN)).toBe('gone');
    expect(document.querySelector('.cad-main-content').getAttribute(HIDDEN)).toBeNull();
  });

  it('untouched, then another role chosen in Advanced (Palette): only that role is stored, its switches at their own defaults', async () => {
    const { s } = await start();
    s.setRole('palette');
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('palette');
    expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull();
    expect(loadOverrides().hideInApp).toEqual({});
    expect(s.content.site.layers).toBe(true); // the Layers default's switch left with it
  });

  it('untouched, then a change: the default is written first, so the next start keeps it (a hide switch in Advanced, then Auto)', async () => {
    let { s } = await start();
    const tickCanvas = document.querySelector('[data-esp-hide="canvas"]');
    expect(document.querySelector('[data-esp-hide="layers"]').checked).toBe(true); // Advanced shows the default in force
    tickCanvas.checked = true; tickCanvas.dispatchEvent(new Event('change'));
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('types');
    expect(JSON.parse(localStorage.getItem(ESP_PANEL_BOARD_KEY))).toEqual(['layers']);
    expect(loadOverrides().hideInApp).toEqual({ canvas: true, layers: true });
    stopEspPanel();
    ({ s } = await start());
    expect(s.content.board).toEqual(['layers']);
    s.setRole('auto'); // Auto stays a role of Advanced's
    stopEspPanel();
    ({ s } = await start());
    expect(s.role).toBe('auto');
    expect(s.mode).toBe('palette');
  });

  it('stored Preview role with its 3D view switch: the 3D preview tile; without it: Custom (kept as stored); Canvas alike', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    let { s } = await start();
    expect(modeNow()).toBe('custom'); // the 3D preview mode's preset changed (view3d off the site); the device keeps its own
    expect(loadOverrides().hideInApp?.view3d).toBeUndefined();
    stopEspPanel();
    saveOverrides(setHideInApp(loadOverrides(), 'view3d', true));
    ({ s } = await start());
    expect(modeNow()).toBe('preview');
    expect(tile('preview').classList.contains('on')).toBe(true);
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
  it('Remote: role "types" + its five types stored, their switches ON (off the site); Advanced\'s role select and hide ticks follow', async () => {
    const { s } = await start();
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('types');
    expect(JSON.parse(localStorage.getItem(ESP_PANEL_BOARD_KEY))).toEqual(['panels', 'toolbar', 'toolSettings', 'layers', 'actions']);
    expect(loadOverrides().hideInApp).toEqual({ sidebar: true, tools: true, options: true, layers: true, actions: true }); // owner 2026-12-23: a mode takes its types off the site
    expect(s.mode).toBe('types');
    expect($('espPanelRole').value).toBe('types');
    expect(modeNow()).toBe('remote');
    expect(tile('remote').classList.contains('on')).toBe(true);
    const hide = $('espPanelHide'); hide.open = true; hide.dispatchEvent(new Event('toggle'));
    expect(document.querySelector('[data-esp-hide="sidebar"]').checked).toBe(true);
    // a box by hand: Panels back on the site -> not Remote's set any more: Custom; the switch Advanced shows follows
    await tickBox(offBox('panels'), false);
    expect(loadOverrides().hideInApp.sidebar).toBe(false);
    expect(modeNow()).toBe('custom');
    expect(document.querySelector('#espBoardSettings .esp-settings-tile.on')).toBeNull();
  });

  it('Advanced\'s role select to Preview: the boxes show the 3D view alone; its site box unticked = the 3D preview tile', async () => {
    await start();
    $('espPanelRole').value = 'preview'; $('espPanelRole').dispatchEvent(new Event('change'));
    expect(boxes().view3d).toEqual([true, false]);
    expect(ESP_CONTENT_TYPES.filter((t) => boardBox(t.id).checked).map((t) => t.id)).toEqual(['view3d']);
    expect(modeNow()).toBe('custom');
    await tickBox(offBox('view3d'), true);
    expect(loadOverrides().hideInApp.view3d).toBe(true);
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

  // the editor redesign step 2 (owner 2026-12-23): the old Tools pair (its two switches, which Advanced could set apart: a
  // half-ticked box) is two types now, one switch each -- the pair set apart reads as one type off the app, one on it
  it('the old Tools pair set apart in Advanced: Tools off the app, Tool settings on it (no half tick), the mode Custom; a tap takes Tool settings off too', async () => {
    const { s } = await start();
    s.setMode('remote');
    await tick(CHANGE_WAIT);
    saveOverrides(setHideInApp(loadOverrides(), 'options', false)); // Advanced: the tool bar still hidden, its settings row back on the site
    s.overridesChanged();
    expect(s.content.site.toolbar).toBe(false);
    expect(s.content.site.toolSettings).toBe(true);
    expect(offBox('toolbar').checked).toBe(true);
    expect(offBox('toolSettings').checked).toBe(false);
    expect(offBox('toolSettings').indeterminate).toBe(false);
    expect(s.tabState.partOff).toEqual([]);
    expect(modeNow()).toBe('custom');
    await tickBox(offBox('toolSettings'), true);
    expect(loadOverrides().hideInApp).toMatchObject({ tools: true, options: true });
    expect(s.content.site.toolSettings).toBe(false);
    expect(modeNow()).toBe('remote');
  });

  it('modeOf: a type off the board does not count its site box', () => {
    expect(modeOf(contentState(['view3d'], { view3d: true, sidebar: true, canvas: true }))?.id).toBe('preview');
    expect(modeOf(contentState(['view3d'], { view3d: false }))).toBeNull();
  });
});

describe('the 3D preview mode: the 3D on the board only (owner 2026-12-21)', () => {
  it('linked: the view\'s box leaves the layout (the sidebar takes the grid\'s one track), its camera untouched; the board still gets the piece (its own model) after each geometry change', async () => {
    const { board, s, preview } = await start({ link: true });
    let hook = null;
    preview.setOnGeometry = vi.fn((fn) => { hook = fn; });
    preview.geometryRev = 0;
    preview.boardMesh = vi.fn(() => ({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]), closed: false }));
    const model = vi.spyOn(s.link, 'model');
    s.setMode('preview');
    await tick(CHANGE_WAIT);
    const grid = document.querySelector('.cad-main-content');
    expect(grid.getAttribute(HIDDEN)).toBe('view');
    expect(document.querySelector('.cad-viewport').hasAttribute(HIDDEN)).toBe(false); // not blanked in place: out of the grid
    const css = $('espPanelHideInApp').textContent;
    const sel = `[${HIDDEN}~="view"]`;
    expect(css).toContain(`${sel}{grid-template-columns:minmax(0,1fr) !important;grid-template-rows:minmax(0,1fr) !important}`);
    expect(css).toContain(`${sel}>.cad-viewport,${sel}>.cad-resizer{display:none !important}`);
    // the sidebar alone: the whole height and the WHOLE width (owner 2026-12-21: on a computer its sections flow into as
    // many columns as fit, main/multi-column.js; this replaced a centred column capped at 760 px)
    expect(css).toContain(`${sel}>.cad-sidebar{grid-column:1 !important;grid-row:1 !important;width:100% !important;border-right:none !important;border-left:none !important}`);
    expect(css).not.toMatch(/max-width|justify-self/);
    expect(preview.fitToBoard).not.toHaveBeenCalled(); // the on-screen view's camera is left as the user left it
    // the piece goes to the board's model widget (no picture), and again after a geometry change while the view is out
    await tick(PREVIEW_DEBOUNCE_MS + 40);
    expect(model).toHaveBeenCalledTimes(1);
    expect(model.mock.calls[0][0]).toBe(PREVIEW_MODEL_ID);
    expect(board.sent.some((m) => m.t === 'mesh' && m.id === PREVIEW_MODEL_ID)).toBe(true);
    expect(board.sent.some((m) => m.t === 'image')).toBe(false);
    expect(typeof hook).toBe('function');
    preview.geometryRev++; hook(); // update(): the hook fires while the view is hidden
    await tick(PREVIEW_DEBOUNCE_MS + 40);
    expect(model).toHaveBeenCalledTimes(2);
    // unlinked: the view is back
    stopEspPanel();
    expect(grid.hasAttribute(HIDDEN)).toBe(false);
  });

  it('Panels off the site too (the sidebar hide) and the 3D off it: the grid carries both words', async () => {
    const { s } = await start({ link: true });
    s.setMode('preview');
    await tick(CHANGE_WAIT);
    const grid = document.querySelector('.cad-main-content');
    expect(grid.getAttribute(HIDDEN)).toBe('view');
    await tickBox(boardBox('panels'), true);
    await tickBox(offBox('panels'), true);
    expect(grid.getAttribute(HIDDEN)).toBe('sidebar view');
  });
});

describe('the board: one tab per type on it; one type fills the board', () => {
  // the editor redesign step 2 (owner 2026-12-23): the one Tools type became two (the top bar's tool buttons, its settings
  // row); a set stored before the split names 'tools' -- read as both (ESP_TYPE_SPLITS, one read place), never rewritten
  it('a set stored before the split (the one Tools type) puts BOTH halves of the top bar on the board; the store is not rewritten', async () => {
    expect(ESP_TYPE_SPLITS).toEqual({ tools: ['toolbar', 'toolSettings'] });
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'types');
    localStorage.setItem(ESP_PANEL_BOARD_KEY, JSON.stringify(['tools', 'layers']));
    saveOverrides({ ...loadOverrides(), hideInApp: { sidebar: false, tools: true, options: true } });
    expect(readBoardTypes(localStorage)).toEqual(['toolbar', 'toolSettings', 'layers']);
    const { board, s } = await start({ link: true });
    expect(s.content.board).toEqual(['toolbar', 'toolSettings', 'layers']);
    expect([s.content.site.toolbar, s.content.site.toolSettings]).toEqual([false, false]); // the old pair's switches, one each
    expect([boardBox('toolbar').checked, boardBox('toolSettings').checked]).toEqual([true, true]);
    setEditorTab('brick');
    openEditor();
    await pagesAre(board, [TYPE_PAGE_IDS.toolbar, TYPE_PAGE_IDS.toolSettings, TYPE_PAGE_IDS.layers]);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.toolbar, TYPE_PAGE_IDS.toolSettings, TYPE_PAGE_IDS.layers]);
    expect(flat(pageOf(board, TYPE_PAGE_IDS.toolbar).items).map((it) => it.id)).toContain('brickTool_brush');
    expect($('editorToolBarTools').getAttribute(HIDDEN)).toBe('gone');
    expect($('editorToolBarSettings').getAttribute(HIDDEN)).toBe('gone');
    closeEditor();
    await tick(CHANGE_WAIT);
    expect(JSON.parse(localStorage.getItem(ESP_PANEL_BOARD_KEY))).toEqual(['tools', 'layers']); // read, not rewritten
    // an old Custom alternate naming 'tools' reads the same way
    const alt = carryAlternate({ set: { role: 'types', board: ['tools'], site: { tools: true, options: false } } }, s.roleTypes);
    expect(alt).toMatchObject({ label: 'Custom', board: ['toolbar', 'toolSettings'], offSite: ['toolbar'], partOff: [] });
  });

  it('Remote, editor closed: Panels | Layers | Actions tabs (Tools waits for the editor); Panels is the menu without Home or the 3D view; its Panels and Actions are off the site (owner 2026-12-23)', async () => {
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
    expect(flat(ownItems(pageOf(board, TYPE_PAGE_IDS.actions).items)).map((it) => it.id)).toEqual(['home:btnRandomSeed', 'home:btnGlobalUndo', 'home:btnGlobalRedo', 'home:btnDownload']);
    // owner 2026-12-23: the mode takes its types off the site -- the sidebar (Panels) and the header's four actions (editor closed:
    // no tools / layer list in view); the view stays
    expect(document.querySelector('.cad-main-content').getAttribute(HIDDEN)).toBe('sidebar');
    expect(['btnGlobalUndo', 'btnGlobalRedo', 'btnDownload', 'btnRandomSeed'].map((id) => $(id).getAttribute(HIDDEN))).toEqual(['gone', 'gone', 'gone', 'gone']);
    expect(document.querySelector('.cad-viewport').hasAttribute(HIDDEN)).toBe(false);
  });

  it('Remote, the 2D editor opens: the Tools and Tool settings tabs come and the board goes to Tools; Layers is the editor\'s list; Actions the editor\'s', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('remote');
    await pagesAre(board, [TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    setEditorTab('brick');
    openEditor();
    await pagesAre(board, [TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.toolbar, TYPE_PAGE_IDS.toolSettings, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    await board.until(() => board.pages().at(-1) === TYPE_PAGE_IDS.toolbar); // the front page may come with the next layout
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.toolbar, TYPE_PAGE_IDS.toolSettings, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    expect(board.pages().at(-1)).toBe(TYPE_PAGE_IDS.toolbar);
    expect(flat(pageOf(board, TYPE_PAGE_IDS.toolbar).items).map((it) => it.id)).toContain('brickTool_brush');
    expect(flat(pageOf(board, TYPE_PAGE_IDS.toolSettings).items).map((it) => it.id)).not.toContain('brickTool_brush'); // the settings tab holds no tool button
    expect(flat(pageOf(board, TYPE_PAGE_IDS.layers).items).map((it) => it.id)).toContain('editorLayerStackList');
    expect(flat(ownItems(pageOf(board, TYPE_PAGE_IDS.actions).items)).map((it) => it.id)).toEqual(['home:editorUndo', 'home:editorRedo', 'home:editorCancel', 'home:editorApply']);
    // the Panels tab reaches the editor's own settings panel
    expect(board.value('esp.menu.root').rows.map((r) => r.id)).toContain('esp.editorPanel');
    closeEditor();
    await pagesAre(board, [TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
  });

  it('Remote (owner 2026-12-23: a mode takes off the site what it shows): the sidebar and the header\'s actions leave the site while linked; in the editor its tools, tool row and layer list too', async () => {
    const { s } = await start({ link: true });
    s.setMode('remote');
    await tick(CHANGE_WAIT);
    expect(document.querySelector('.cad-main-content').getAttribute(HIDDEN)).toBe('sidebar');
    for (const id of ['btnGlobalUndo', 'btnGlobalRedo', 'btnDownload', 'btnRandomSeed', 'editorApply', 'editorCancel']) expect($(id).getAttribute(HIDDEN), id).toBe('gone');
    expect($('editorLayerStack').getAttribute(HIDDEN)).toBe('gone');
    expect($('editorToolBarTools').getAttribute(HIDDEN)).toBe('gone'); // the editor's top bar: its tools row
    expect($('editorToolBarSettings').getAttribute(HIDDEN)).toBe('gone'); // and its settings row
    expect(document.querySelector('.cad-viewport').hasAttribute(HIDDEN)).toBe(false); // the site keeps the view
    s.disconnect();
    await tick(CHANGE_WAIT);
    expect(hiddenNow()).toEqual([]);
  });

  // the editor redesign step 2 (owner 2026-12-23): Tools off the site = the top bar's tools row; Tool settings off the site =
  // its settings row with every group in it (context bar, grid, stroke, colour, style, size, font, expand)
  it('Tools off the site = the top bar\'s tools row; Tool settings off the site = its settings row with every group in it', async () => {
    const { s } = await start({ link: true });
    s.setContent({ board: ['toolbar', 'toolSettings'], site: { toolbar: false, toolSettings: false } });
    for (const tab of ['artwork', 'brick', 'height', 'lattice', 'frame']) {
      setEditorTab(tab);
      openEditor();
      await tick(CHANGE_WAIT);
      expect($('editorToolBarTools').getAttribute(HIDDEN), tab).toBe('gone');
      const row = $('editorToolBarSettings');
      expect(row.getAttribute(HIDDEN), tab).toBe('gone');
      for (const id of ['editorToolBar', 'editorStrokeGroup', 'editorColorGroup', 'editorGridGroup', 'editorShapeGeomGroup']) expect(row.contains($(id)), `${tab} ${id}`).toBe(true);
      closeEditor();
      await tick(CHANGE_WAIT);
    }
    s.setContent({ board: ['toolbar', 'toolSettings'], site: { toolbar: false, toolSettings: true } });
    setEditorTab('artwork');
    openEditor();
    await tick(CHANGE_WAIT);
    expect($('editorToolBarTools').getAttribute(HIDDEN)).toBe('gone');
    expect($('editorToolBarSettings').hasAttribute(HIDDEN)).toBe(false);
    closeEditor();
    s.disconnect();
    await tick(CHANGE_WAIT);
    expect($('editorToolBarTools').hasAttribute(HIDDEN)).toBe(false);
  });

  it('one type alone (3D preview, Canvas, Layers): ONE page, so no tab strip; the canvas picture fills it, the 3D piece sits above its zoom row', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('preview');
    await pagesAre(board, [TYPE_PAGE_IDS.view3d]);
    expect(board.lastLayout().pages).toHaveLength(1);
    const [img, row, ...more] = ownItems(board.lastLayout().pages[0].items);
    expect(more).toEqual([]);
    // the piece takes the page less the zoom row: 320 - header 26 - pads 8 - its gap 4 - the row 36 + its gap 4
    expect(img).toEqual(expect.objectContaining({ type: 'model', id: PREVIEW_MODEL_ID, yaw: -17, pitch: 12, zoom: 1, height: 242 }));
    expect(img.fill).toBeUndefined();
    expect(row).toMatchObject({ type: 'row', size: 'small' });
    expect(row.items.map((b) => [b.type, b.label])).toEqual([['button', 'Zoom +'], ['button', 'Zoom -'], ['button', 'Reset']]);
    s.setMode('layers');
    await pagesAre(board, [TYPE_PAGE_IDS.layers]);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.layers]);
    s.setMode('canvas');
    openEditor();
    await pagesAre(board, [TYPE_PAGE_IDS.canvas]);
    expect(board.lastLayout().pages).toHaveLength(1);
    expect(ownItems(board.lastLayout().pages[0].items)).toEqual([expect.objectContaining({ type: 'image', fill: true, draw: true })]);
  });

  it('the board turns the 3D piece: its release is never set back to it (Fred: "when I rotate the view it jumps back"), yet a new layout brings the board\'s own view back', async () => {
    const { board, s } = await start({ link: true });
    s.setMode('preview');
    await pagesAre(board, [TYPE_PAGE_IDS.view3d]);
    const posed = () => board.sent.filter((m) => m.t === 'set' && m.values[PREVIEW_MODEL_ID]?.yaw === 40);
    board.event({ id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 39, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: false });
    board.event({ id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true });
    await tick(CHANGE_WAIT);
    expect(posed()).toEqual([]);
    // another view, then the 3D view again: the layout's values carry the pose the board left it at
    s.setMode('layers');
    await pagesAre(board, [TYPE_PAGE_IDS.layers]);
    s.setMode('preview');
    // the client may send the preview's layout more than once (each refresh queued while one is building); the last one's values
    const poseAfterLast = () => { const at = board.sent.lastIndexOf(board.lastLayout()); return board.sent.slice(at).find((m) => m.t === 'set')?.values[PREVIEW_MODEL_ID]; };
    await board.until(() => pageIds(board)[0] === TYPE_PAGE_IDS.view3d && poseAfterLast()?.yaw === 40);
    const at = board.sent.lastIndexOf(board.lastLayout());
    expect(board.sent.slice(at).find((m) => m.t === 'set')?.values[PREVIEW_MODEL_ID]).toMatchObject({ yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5 });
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
    // the tap opens the editor through frame-panel.js (main/layer-stack.js openEditorTab: a lazy import there), which the app
    // has loaded at boot (main/main.js imports it); this file had not, so the first tap paid that module graph's cold
    // import -- MEASURED under the gate's load past vi.waitFor's 1 s, and the late open then landed in the next test
    beforeAll(async () => { await import('../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js'); });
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
      await board.until(() => board.value('esp.layers.list').rows.some((r) => r.id === row));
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

// Owner 2026-12-21 ("anything that we can click can go in the board"): the board's Layers page (the 2D editor's list) has
// every click of the editor's list: each row's ⋯ menu (the app's own entries), Rename asked on screen, + Add feature, Move up
// / Move down (the drag's own path, never past the fixed Wood frame). Only the finger drag stays in the app.
describe('the board\'s Layers page in 2D: every click of the editor\'s list', () => {
  const LIST = 'editorLayerStackList';
  let savedOrder;
  beforeAll(() => { initLayerStack(); });
  beforeEach(() => {
    savedOrder = P.layerOrder;
    P.layerOrder = undefined;
    Object.assign(window.svgEditor, { _layers: [{ id: '1', name: 'Alpha', visible: true, carve: true }, { id: '2', name: 'Beta', visible: true, carve: true }],
      _activeLayer: '1', pushState: vi.fn(), _notifyChange: vi.fn() });
  });
  afterEach(() => { P.layerOrder = savedOrder; window.svgEditor._layers = []; window.svgEditor._activeLayer = null; document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove()); });
  const onBoard = async () => {
    const { board, s } = await start({ link: true });
    s.setMode('layers');
    openEditor();
    refreshEditorStack();
    document.dispatchEvent(new CustomEvent('editorLayersChanged')); // the editor says so when its layers change
    await tick(CHANGE_WAIT);
    // wait for the list itself, not a fixed time: on a slower PC (ASUS, 2026-12-31) the rows reached the board after 160 ms
    await vi.waitFor(() => { if (!board.value(LIST)?.rows?.some((r) => r.label === 'Alpha')) throw new Error('Layers list not on the board yet'); }, { timeout: 3000, interval: 20 });
    return board;
  };
  const rowNamed = (board, label) => board.value(LIST).rows.find((r) => r.label === label);
  // the app's own entries (EDITOR_ROW_MENU, the old row ⋯ menu: the editor tree's rows carry no ⋯ since owner 2026-12-23 --
  // their entries are the tree's Properties; openRowMenu still draws them as the popover, for a menu drawn elsewhere)
  const appMenuLabels = async (rowId) => {
    const pick = $(rowId);
    await openRowMenu(pick.dataset.edSelect, pick.dataset.edSub ?? null, pick);
    await tick(CHANGE_WAIT);
    return [...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((n) => n.textContent);
  };

  it('each row\'s menu: the app\'s own ⋯ entries (a toggle\'s state in its label); the Wood frame locked; the Thicken line a row', async () => {
    const board = await onBoard();
    const alpha = rowNamed(board, 'Alpha');
    expect(alpha.menu.map((m) => m.label.replace(/: (on|off)$/, ''))).toEqual(await appMenuLabels(alpha.id));
    expect(alpha.menu.map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'addLayer', 'lock', 'download', 'delete']); // the row menu's own (EDITOR_TREE menu; Download: the feature's own file, main/download-menu.js FEATURE_DOWNLOADS)
    expect(alpha.menu.find((m) => m.id === 'stamp').label).toMatch(/: on$/);
    expect(board.value(LIST).rows[0]).toMatchObject({ label: FRAME_LABELS.wood, locked: true });
    expect(board.value(LIST).rows.map((r) => r.label)).toContain('Thicken');
    expect(pageOf(board, TYPE_PAGE_IDS.layers).items.find((it) => it.id === LIST)).toMatchObject({ type: 'list', reorder: true });
  });

  it('a menu tap does the app\'s action (Lock, Stamp); Rename asks on screen and renames', async () => {
    const board = await onBoard();
    const alpha = rowNamed(board, 'Alpha');
    board.event({ id: LIST, kind: 'menu', row: alpha.id, item: 'lock' });
    await board.until(() => rowNamed(board, 'Alpha').menu.find((m) => m.id === 'lock').label === 'Unlock');
    expect(window.svgEditor._layers[0].userLocked).toBe(true);
    expect(rowNamed(board, 'Alpha').menu.find((m) => m.id === 'lock').label).toBe('Unlock');
    board.event({ id: LIST, kind: 'menu', row: alpha.id, item: 'stamp' });
    await tick(CHANGE_WAIT);
    expect(window.svgEditor._layers[0].carve).toBe(false);
    const ask = vi.fn(() => 'Gamma');
    vi.stubGlobal('prompt', ask);
    board.event({ id: LIST, kind: 'menu', row: alpha.id, item: 'rename' });
    await board.until(() => rowNamed(board, 'Gamma')); // the board's push follows the rename's own async end (board.until)
    expect(ask).toHaveBeenCalledWith('Feature name', 'Alpha');
    expect(window.svgEditor._layers[0].name).toBe('Gamma');
    await vi.waitFor(() => expect(rowNamed(board, 'Gamma')).toBeTruthy()); // the board's next value push (throttled; a loaded run took > CHANGE_WAIT)
  });

  // owner 2026-12-22 ("In the layers layout some layers dont go to their setting on phone when i tap them"): on a phone the
  // editor's list folds to its selected row (EDITOR_STACK_LAYOUTS fold), and a tap on the folded list only unfolds it --
  // the board's tap clicked the row, so with the editor open it selected nothing (measured: tools/repro/esp_layers_phone_tap.mjs)
  it('on a phone (the editor\'s list folded): a board tap on a row selects it and shows its tab, every tap', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: /max-width/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
    const board = await onBoard();
    refreshEditorStack();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true);
    board.event({ id: LIST, kind: 'select', row: rowNamed(board, 'Beta').id });
    await tick(CHANGE_WAIT);
    expect(editorSelection().key).toBe('layer:2');
    expect(getEditorTab()).toBe('artwork');
    board.event({ id: LIST, kind: 'select', row: rowNamed(board, FRAME_LABELS.wood).id });
    await tick(CHANGE_WAIT);
    expect(getEditorTab()).toBe('frame');
    expect(editorSelection().key).toBe('frame');
    board.event({ id: LIST, kind: 'select', row: rowNamed(board, 'Alpha').id });
    await tick(CHANGE_WAIT);
    expect(getEditorTab()).toBe('artwork');
    expect(editorSelection().key).toBe('layer:1');
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true); // the phone's list stays folded to the pick
  });

  it('+ Add feature: the editor\'s type picker as a board picker (its tiles, their pictures); a pick = that tile\'s click', async () => {
    const board = await onBoard();
    const add = pageOf(board, TYPE_PAGE_IDS.layers).items.find((it) => it.id === 'editorLayerStackAddGrid');
    expect(add).toMatchObject({ type: 'select', picker: true });
    expect(add.options.map((o) => o.id)).toEqual(['brick', 'draw', 'lattice', 'height', 'stl', 'plot'].map((t) => `editorLayerStackAdd_${t}`)); // Plot last (2026-12-30)
    board.event({ id: 'editorLayerStackAddGrid', kind: 'value', value: 'editorLayerStackAdd_brick', final: true });
    await tick(CHANGE_WAIT);
    expect(window.svgEditor._layers.some((l) => l.brickKind === 'wall')).toBe(true);
    await board.until(() => board.value(LIST).rows.some((r) => r.label === 'Bricks')); // the rows' pictures are drawn first (client 1.05), so the set lands later than CHANGE_WAIT
    expect(board.value(LIST).rows.map((r) => r.label)).toContain('Bricks');
  });

  it('reorder (Move up / down, the finger drag): `to` = the row\'s new index, its inner rows travel with it; the drag\'s own path; never past the Wood frame; always answered', async () => {
    const board = await onBoard();
    const labels = () => board.value(LIST).rows.map((r) => r.label);
    expect(labels()).toEqual([FRAME_LABELS.wood, 'Thicken', 'Beta', 'Layer 1', 'Alpha', 'Layer 1', 'Back']); // the Back line under the body (2026-12-28)
    expect(stackSequence($(LIST))).toEqual([BACK_LINE_KEY, 'layer:1', 'layer:2', THICKEN_LINE_KEY]);
    // Alpha (with its inner row) dragged to index 1: above the Thicken line, its inner row with it
    const alpha = board.value(LIST).rows[4];
    board.event({ id: LIST, kind: 'reorder', row: alpha.id, to: 1 });
    await tick(CHANGE_WAIT);
    expect(labels()).toEqual([FRAME_LABELS.wood, 'Alpha', 'Layer 1', 'Thicken', 'Beta', 'Layer 1', 'Back']);
    // the stamp order a drag of Alpha above the line stores (stackSequence: the display reversed): top-only detail now
    expect(stackSequence($(LIST))).toEqual([BACK_LINE_KEY, 'layer:2', THICKEN_LINE_KEY, 'layer:1']);
    expect(rowNamed(board, 'Alpha')).toBeTruthy();
    // Move up on the top draggable row (Alpha, index 1 -> 0): past the Wood frame -> refused, unchanged, the rows sent again
    const layoutsBefore = board.sent.filter((m) => m.t === 'layout').length;
    board.event({ id: LIST, kind: 'reorder', row: board.value(LIST).rows[1].id, to: 0 });
    await tick(CHANGE_WAIT);
    expect(labels()).toEqual([FRAME_LABELS.wood, 'Alpha', 'Layer 1', 'Thicken', 'Beta', 'Layer 1', 'Back']);
    expect(board.sent.filter((m) => m.t === 'layout').length).toBeGreaterThan(layoutsBefore);
    // the Wood frame itself never moves
    board.event({ id: LIST, kind: 'reorder', row: board.value(LIST).rows[0].id, to: 3 });
    await tick(CHANGE_WAIT);
    expect(stackSequence($(LIST))).toEqual([BACK_LINE_KEY, 'layer:2', THICKEN_LINE_KEY, 'layer:1']);
  });

  // owner 2026-12-22 ("Open the 2D editor"): in the Canvas mode, linked, the editor closed, a feature's card opened in the
  // sidebar opens the 2D editor on that feature's tab with its row selected, so the board shows that canvas; in any other
  // mode, or with no board, a card only opens (as before)
  describe('the Canvas mode: a feature\'s card opened in the sidebar opens the 2D editor on it', () => {
    beforeEach(() => { window.svgEditor.open = () => {}; setEditorTab('frame'); refreshLayerStack(); });
    afterEach(() => { delete window.svgEditor.open; });
    const tapCard = async (key) => {
      const card = [...$('layerStackList').children].find((c) => c.dataset.stackKey === key);
      card.querySelector('.layer-card-title').click(); // the card's name: a tap opens the card (the sidebar's own toggle)
      await tick(CHANGE_WAIT);
    };
    const editorUp = () => $('svgEditorModal').style.display === 'flex';
    it('Canvas, linked, the editor closed: the editor opens on the card\'s tab, its row selected; the board shows its canvas', async () => {
      const { board, s } = await start({ link: true });
      s.setMode('canvas');
      await tick(CHANGE_WAIT);
      expect(editorUp()).toBe(false);
      await tapCard('layer:2');
      await vi.waitFor(() => { // the editor, its row and the board's layout follow one by one: slow on a busy PC
        expect(editorUp()).toBe(true);
        expect(getEditorTab()).toBe('artwork');
        expect(editorSelection().key).toBe('layer:2');
        expect(board.lastLayout().pages[0].header).toBe('Vector canvas');
      }, { timeout: 10000 });
    });
    it('a card opened while the editor was up (a row picked there, a board Layers tap) is not new once the editor closes: a later sidebar tap leaves the editor closed', async () => {
      const { s } = await start({ link: true });
      s.setMode('canvas');
      await tick(CHANGE_WAIT);
      await tapCard('layer:2'); // the editor opens on layer:2 (this role's own move)
      await vi.waitFor(() => expect(editorUp()).toBe(true));
      await tick(CHANGE_WAIT);
      await openStackRowInEditor('layer:1'); // then, the editor up, another row (a board Layers tap): its card opens in the sidebar
      await tick(CHANGE_WAIT);
      expect(openStackKey()).toBe('layer:1');
      closeEditor();
      await tick(CHANGE_WAIT);
      document.querySelector('.cad-sidebar').click(); // any tap in the sidebar (a slider in the open card)
      await tick(CHANGE_WAIT * 4); // the editor's open waits on its loading card: long enough for it to land
      expect(editorUp()).toBe(false);
    });
    it('another mode (Layers, 3D preview), or the board not linked: the card only opens, the editor stays closed', async () => {
      for (const mode of ['layers', 'preview']) {
        const { s } = await start({ link: true });
        s.setMode(mode);
        await tick(CHANGE_WAIT);
        await tapCard('layer:2');
        await tick(CHANGE_WAIT);
        expect(editorUp(), mode).toBe(false);
        await tapCard('layer:2'); // closed again for the next case
        stopEspPanel();
      }
      const { s } = await start({ link: false });
      s.setMode('canvas');
      await tick(CHANGE_WAIT);
      await tapCard('layer:2');
      await tick(CHANGE_WAIT);
      expect(editorUp(), 'not linked').toBe(false);
      expect(getEditorTab()).toBe('frame');
    });
  });
});
