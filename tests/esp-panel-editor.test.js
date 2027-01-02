/**
 * The ESP panel's EDITOR mode (Palette role, while the 2D editor is open): the board shows the editor's Tools (the tab's
 * real tool buttons + Alt / Shift held), Tool options (the active tool's real context-bar row) and Layers (the editor's
 * feature list) instead of a sidebar section; which page shows when is main/esp-panel-rules.js ESP_PANEL_RULES.
 * The REAL palette body, the brick engine mocked (the brick-tab-sections suite's set-up); the vendored client runs against a
 * fake WebSocket that answers like the device (the board itself is never linked).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { hydrateUiIcons } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js'; // the mock below: the app's own toast

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, brickToolBarKey, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initEditorToolBar, syncToolBar } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab, EDITOR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { initArtTabs } from '../bspline-frame-builder/b-spline-gen/html/main/art-tabs.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { VECTOR_COLORS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-color.js';
import { heldModifiers } from '../bspline-frame-builder/b-spline-gen/html/core/held-modifiers.js';
import {
  CONTROL_WIDGETS, controlsIn, itemsOf, readControl, writeControl, actControl, loadOverrides, saveOverrides, setControlHidden, setControlLabel, moveControl,
  setRuleTarget, ESP_PANEL_OVERRIDES_KEY, ESP_PANEL_OVERRIDES_VERSION, releaseHeldModifiers, ESP_PANEL_OVERRIDES_MIGRATIONS, setPinned, movePin, setHideInApp,
} from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { editorPageItems, editorToolControls, toolOptionControls, editorPath, EDITOR_PAGES } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-editor.js';
import { ESP_PANEL_RULES, ruleTarget } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-rules.js';
import { startEspPanel, stopEspPanel, ESP_PANEL_ROLE_KEY, ESP_PANEL_ROLES, resolveEspPanelRole, PREVIEW_PAGE_ID, PREVIEW_DEBOUNCE_MS, ESP_HIDE_GRACE_MS } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { CANVAS_PAGE_ID, CANVAS_IMAGE_ID, BOARD_POINTER_ID, CANVAS_CROP_MARGIN, fitSize, svgMarkup, canvasCrop } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-canvas.js';
import { MINE_PAGE_ID } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-pins.js';
import { ownItems } from './esp-tab.js';
import { tabOfSection } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { ESP_HIDE_IN_APP } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-hide.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const linked = async (s) => { for (let i = 0; i < 250 && s.status.state !== 'linked'; i++) await tick(20); await tick(0); };
const [TOOLS, OPTIONS, LAYERS] = EDITOR_PAGES.map((p) => p.id);
const HOME_DEFAULT = ['btnRandomSeed', 'btnGlobalUndo', 'btnGlobalRedo']; // the board Home's actions (Fred 2026-12-20)
const flat = (items) => items.flatMap((it) => (it.items ? flat(it.items) : [it]));
const pageOf = (layout, id) => layout.pages.find((p) => p.id === id);
const MENU = 'esp.menu';
/** Walk the board's menu to a section: home > its branch > it (the board's own events). */
const toSection = async (board, key) => {
  board.event({ id: 'esp.menu.root', kind: 'select', row: tabOfSection(key) });
  await tick(60);
  board.event({ id: 'esp.menu.sections', kind: 'select', row: key });
  await tick(60);
};

/** A fake board on a fake WebSocket (the v1 suite's): answers the app's hello like the device, records what it is sent. */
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
  board.event = (ev) => board.socket.onmessage({ data: JSON.stringify({ t: 'event', rev: board.lastLayout().rev, ...ev }) });
  /** Resolves once what the board has received satisfies `pred`, looked at now and on every message after (gate-flakes
   *  2026-12-24): a new layout goes only once the client has hashed its new icons (crypto.subtle.digest, one at a time; the
   *  editor's pages bring dozens) -- under the gate's load past a fixed CHANGE_WAIT (MEASURED: the full suite beside 10
   *  copies of tests/esp-panel-content.test.js; tests/esp-panel-content.test.js board.until, the same wait). */
  board.until = (pred) => new Promise((resolve) => {
    const look = () => { let ok = false; try { ok = !!pred(); } catch { ok = false; } if (ok) resolve(); return ok; };
    if (!look()) board.waiters.push(look);
  });
  return board;
}
/** Waits for the board's pages to be `ids`. */
const pagesAre = (board, ids) => board.until(() => JSON.stringify(board.lastLayout().pages.map((p) => p.id)) === JSON.stringify(ids));
/** A link that drops and stays gone: the retries find nothing, so the hide's grace (ESP_HIDE_GRACE_MS) runs out. */
const dropForGood = async (board) => {
  vi.useFakeTimers();
  const sock = board.socket;
  vi.stubGlobal('WebSocket', class { constructor() { throw new Error('no board'); } });
  sock.onclose();
  await vi.advanceTimersByTimeAsync(ESP_HIDE_GRACE_MS + 1);
  vi.useRealTimers();
};
// happy-dom holds a MutationObserver's callback through a WeakRef to an inline closure, so after a GC its records are
// dropped (the flake tests/brick-tab-sections.test.js notes). The session's own observer is kept, and the helpers below
// deliver what a browser's observer would after the app's own style write.
const OBSERVERS = new Set();
const RealMutationObserver = globalThis.MutationObserver;
class KeptMutationObserver extends RealMutationObserver {
  constructor(cb) { super(cb); this.cb = cb; }
  observe(target, opts) { OBSERVERS.add(this); this.target = target; super.observe(target, opts); }
  disconnect() { OBSERVERS.delete(this); super.disconnect(); }
}
const deliver = (el) => { for (const mo of [...OBSERVERS]) if (mo.target === el) mo.cb([], mo); };
const setModal = (display) => { const m = $('svgEditorModal'); m.style.display = display; deliver(m); }; // what the app does to show / hide the editor modal
const openEditor = () => setModal('flex');
const closeEditor = () => setModal('none');

beforeAll(() => {
  globalThis.MutationObserver = KeptMutationObserver;
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  hydrateUiIcons(document); // main.js paints the UI_ICONS placeholders at start (the rail's Pen / Line / Eraser / Stripe are placeholders)
  window.togglePanel = vi.fn();
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  initArtTabs();
});
afterAll(() => { globalThis.MutationObserver = RealMutationObserver; });
/** The client's "is the board on?" look (the header connect button's hideWhenAway, esp32-lab 76267c2) is a fetch of the
 *  board's /panel: answered here (the board is on), so a test never reaches esp32-lab.local; anything else goes through. */
const realFetch = globalThis.fetch;
const boardLook = (input, init) => (/esp32-lab[.]local/.test(String(input?.url ?? input)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init));
beforeEach(() => { localStorage.clear(); closeEditor(); setEditorTab('artwork'); window.svgEditor.setMode('select'); vi.stubGlobal('fetch', vi.fn(boardLook)); });
afterEach(() => { stopEspPanel(); releaseHeldModifiers(); vi.unstubAllGlobals(); });

describe('the declared table has a row for each new widget', () => {
  it('CONTROL_WIDGETS: the v1 rows plus momentary, thumb (both pickers), color, input, choice, tool, list -- and no curve', () => {
    expect(CONTROL_WIDGETS.map((r) => r.kind)).toEqual(['momentary', 'slider', 'toggle', 'thumb', 'thumbGrid', 'select', 'color', 'number', 'input', 'choice', 'tool', 'list']);
  });
});

describe('Tools: the editor tab\'s REAL tool buttons', () => {
  it('Vector: the tool row\'s shown buttons in page order (its declared tools only), with their icons, then Alt / Shift; the active one is lit', () => {
    const shown = [...$('editorToolbarArtwork').querySelectorAll('button.tool-btn')].filter((b) => b.style.display !== 'none').map((b) => b.id);
    expect(shown.length).toBeGreaterThan(6);
    const grid = editorPageItems('tools', 'artwork', null)[0];
    expect(grid.type).toBe('grid');
    expect(grid.items.map((it) => it.id)).toEqual([...shown, 'hold.alt', 'hold.shift']);
    expect(grid.items.map((it) => it.id).every((id) => id.startsWith('hold.') || EDITOR_TABS.find((t) => t.id === 'artwork').tools.includes(id))).toBe(true);
    const draw = grid.items.find((it) => it.id === 'toolDraw');
    expect(draw).toMatchObject({ type: 'button', toggle: true, label: 'Pen', action: 'control', lit: 'toolDraw' });
    expect(draw.svg).toMatch(/^<svg/);
    // an icon-only button whose markup spans lines (Erase) is named by its title's words, never by its id
    if (shown.includes('toolErase')) expect(grid.items.find((it) => it.id === 'toolErase').label).toBe('Eraser');
    expect(grid.items.filter((it) => it.label === it.id)).toEqual([]);
    expect(grid.items.find((it) => it.id === 'hold.alt')).toMatchObject({ type: 'button', momentary: true, label: 'Alt', action: 'control' });
    $('toolSelect').classList.add('active');
    expect(readControl('toolSelect')).toBe(true);
    expect(readControl('toolDraw')).toBe(false);
  });

  it('Lattice shares the row: only its own declared tools', () => {
    setEditorTab('lattice');
    const ids = editorToolControls('lattice').map((c) => c.key);
    expect(ids).toContain('toolLattice');
    expect(ids).not.toContain('toolDraw');
  });

  it('Brick: its tab strip\'s tools (tabs with role="tab"); a tap is the tool\'s own click and arms it', () => {
    setEditorTab('brick');
    const ids = editorToolControls('brick').map((c) => c.key);
    // the SHOWN tools (Fred 2026-12-28: a region's canvas tools show only while it is selected)
    const strip = () => [...$('editorToolbarBrick').querySelectorAll('button[role="tab"]')].filter((b) => b.style.display !== 'none').map((b) => b.id);
    expect(strip()).toContain('brickTool_brush');
    expect(ids).toEqual([...strip(), 'hold.alt', 'hold.shift']);
    selectBrickRegion('wall');
    expect(editorToolControls('brick').map((c) => c.key)).toEqual([...strip(), 'hold.alt', 'hold.shift']);
    expect(strip()).toContain('brickTool_heights'); // the Wall's tools reach the board's Tools page
    actControl('brickTool_brush', { kind: 'tap' });
    expect(brickToolBarKey()).toBe('brush');
    expect(readControl('brickTool_brush')).toBe(true);
  });
});

describe('Tool options: the active tool\'s real context-bar row', () => {
  it('Brick Brush: Profile / Orientation as choices, Width / pattern as a picker with thumbnails; a pick is the button\'s own click', () => {
    setEditorTab('brick');
    actControl('brickTool_brush', { kind: 'tap' });
    syncToolBar();
    const items = editorPageItems('options', 'brick', null);
    const by = Object.fromEntries(items.map((it) => [it.id, it]));
    // the group prefix the page header already names ("Brush options") is dropped: "Brush: Profile" -> "Profile"
    expect(by.brickBrushProfileToggle).toMatchObject({ type: 'select', bind: 'brickBrushProfileToggle', label: 'Profile' });
    // bricks-ui-cleanup item 11: Orientation shows on a Continuous stroke only (a Striped one lays every stripe stretcher)
    expect(by.brickBrushOrientationToggle).toBeUndefined();
    expect(by.brickBrushPresetList.label).toBe('Pattern'); // (item 2: the 1-wide / 2-wide picks went into Stripes)
    expect(by.brickBrushProfileToggle.options.map((o) => o.id)).toEqual(['brickBtnProfileStripped', 'brickBtnProfileContinuous']);
    const preset = by.brickBrushPresetList;
    expect(preset).toMatchObject({ type: 'select', picker: true });
    expect(preset.options.length).toBeGreaterThan(1);
    expect(preset.options.every((o) => o.label)).toBe(true); // the brush presets are text tiles: their words
    // a picker whose tiles are drawn icons (the Frame preset grid, the engine's framePresetIconSvg) -> svg thumbnails
    const grid = itemsOf(controlsIn($('brickFramePresetList').parentElement, { includeHidden: true })).find((it) => it.id === 'brickFramePresetList');
    expect(grid).toMatchObject({ type: 'select', picker: true });
    expect(grid.options.filter((o) => /^<svg/.test(o.thumb || '')).length).toBe(grid.options.length);
    // write back: the real buttons' own clicks (the app's own handler writes the setting)
    writeControl('brickBrushProfileToggle', 'brickBtnProfileContinuous');
    expect(P.brickSettings.profile).toBe('continuous');
    expect(readControl('brickBrushProfileToggle')).toBe('brickBtnProfileContinuous');
    syncToolBar();
    const cont = Object.fromEntries(editorPageItems('options', 'brick', null).map((it) => [it.id, it]));
    expect(cont.brickBrushOrientationToggle.label).toBe('Orientation');
    expect(cont.brickBrushOrientationToggle.options.map((o) => o.label)).toEqual(['Stretcher', 'Soldier']);
    writeControl('brickBrushProfileToggle', 'brickBtnProfileStripped');
    const other = preset.options.find((o) => o.id !== readControl('brickBrushPresetList'));
    writeControl('brickBrushPresetList', other.id);
    expect(readControl('brickBrushPresetList')).toBe(other.id);
  });

  it('Vector Pen: the stroke width, the colour as swatches of the app\'s palette (written as the colour input\'s change), the Style choice', () => {
    window.svgEditor.setMode('draw');
    syncToolBar();
    const by = Object.fromEntries(editorPageItems('options', 'artwork', null).map((it) => [it.id, it]));
    expect(by.editorStrokeWidth).toMatchObject({ type: 'number', label: 'Stroke' });
    expect(by.editorColor).toMatchObject({ type: 'select', picker: true, label: 'Color' });
    expect(by.editorColor.options).toEqual(VECTOR_COLORS.flat().map((hex) => ({ id: hex, color: hex })));
    expect(by.editorFillModeGroup.options.map((o) => o.id)).toEqual(['editorFillModeStroke', 'editorFillModeFill', 'editorFillModeBoth']);
    const seen = [];
    $('editorColor').addEventListener('change', (e) => seen.push(e.target.value), { once: true });
    writeControl('editorColor', '#1565c0', { final: true });
    expect(seen).toEqual(['#1565c0']);
    expect(readControl('editorColor')).toBe('#1565c0');
  });

  it('Vector Stripe: its text field (the pattern ratio, in the row\'s \'⋯\') is an input; the board\'s edit asks and writes it as typed', async () => {
    window.svgEditor.setMode('stripe');
    syncToolBar();
    const ratio = editorPageItems('options', 'artwork', null).find((it) => it.id === 'stripePatternRatio');
    expect(ratio).toMatchObject({ type: 'input', bind: 'stripePatternRatio', hint: '1' });
    const seen = [];
    for (const t of ['input', 'change']) $('stripePatternRatio').addEventListener(t, () => seen.push(t));
    writeControl('stripePatternRatio', '2:1', { final: true });
    expect($('stripePatternRatio').value).toBe('2:1');
    expect(seen).toEqual(['input', 'change']);
    expect(readControl('stripePatternRatio')).toBe('2:1');
  });

  it('a tool with no context-bar row has no options (Brick Scissors)', () => {
    setEditorTab('brick');
    actControl('brickTool_scissors', { kind: 'tap' });
    syncToolBar();
    expect(toolOptionControls('brick')).toEqual([]);
  });
});

describe('held Alt / Shift: down = the modifier held for the pointer events, up = let go', () => {
  it('the hold reaches every pointer event reader as the keyboard\'s Alt would, and stops at up', () => {
    const seen = [];
    const fn = (e) => seen.push([!!e.altKey, !!e.shiftKey]);
    document.body.addEventListener('pointerdown', fn);
    actControl('hold.alt', { kind: 'down' });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    actControl('hold.shift', { kind: 'down' });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    actControl('hold.alt', { kind: 'up' });
    actControl('hold.shift', { kind: 'up' });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.removeEventListener('pointerdown', fn);
    expect(seen).toEqual([[true, false], [true, true], [false, false]]);
  });
});

describe('Layers: the editor\'s feature list as a list (an inner layer indented, its eye as the row switch)', () => {
  // select = the editor list's own select (layer-stack.js selectEditorRow), never the row's click: on a phone the list is
  // folded and a click there only unfolds it (owner 2026-12-22; tests/esp-panel-content.test.js "on a phone")
  it('rows from the real list markup; select = the list\'s own select (not the row\'s click), toggle = its eye\'s click', () => {
    const list = $('editorLayerStackList');
    // the editor view's own row markup (main/layer-stack.js stackCard + rowControls), as refreshEditorStack builds it
    list.innerHTML = `
      <div class="panel layer-card ed-stack-card is-selected" role="listitem" data-stack-key="draw:1"><div class="panel-header layer-card-head">
        <button type="button" class="layer-card-name ed-stack-name" id="edStackRow_draw_1" data-ed-select="draw:1" aria-pressed="true"><span class="layer-card-title">Vector 1</span></button>
        <button type="button" class="ed-stack-eye" id="edStackEye_draw_1" data-ed-eye="draw:1" aria-pressed="true"></button></div>
        <div class="ed-stack-subs" role="group"><div class="ed-stack-sub" data-ed-sub-row="L2">
          <button type="button" class="ed-stack-sub-pick" id="edStackRow_draw_1__L2" data-ed-select="draw:1" data-ed-sub="L2" aria-pressed="false"><span class="ed-stack-sub-name">Outline</span></button>
          <button type="button" class="ed-stack-eye is-hidden" id="edStackEye_draw_1__L2" data-ed-eye="draw:1" data-ed-sub="L2" aria-pressed="false"></button></div></div></div>`;
    const it0 = editorPageItems('layers', 'artwork', null).find((it) => it.type === 'list');
    expect(it0).toMatchObject({ id: 'editorLayerStackList', bind: 'editorLayerStackList', action: 'control' });
    expect(readControl('editorLayerStackList')).toEqual({
      rows: [{ id: 'edStackRow_draw_1', label: 'Vector 1', toggle: true }, { id: 'edStackRow_draw_1__L2', label: 'Outline', indent: 1, toggle: false }],
      selected: 'edStackRow_draw_1',
    });
    const clicks = [];
    list.addEventListener('click', (e) => clicks.push(e.target.id));
    actControl('editorLayerStackList', { kind: 'select', row: 'edStackRow_draw_1__L2' });
    actControl('editorLayerStackList', { kind: 'toggle', row: 'edStackRow_draw_1__L2', value: true });
    actControl('editorLayerStackList', { kind: 'toggle', row: 'edStackRow_draw_1', value: true }); // already on: no click
    expect(clicks).toEqual(['edStackEye_draw_1__L2']);
  });
});

describe('the board follows the editor (ESP_PANEL_RULES), and leaves it for the menu again', () => {
  it('editor open -> Tools; a tool with settings -> Tool options forward; one without -> Tools; closed -> the menu', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    setEditorTab('brick');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    expect(s.view).toBe('menu');
    openEditor();
    await tick(0);
    await tick(CHANGE_WAIT);
    expect(s.view).toBe('editor');
    const layout = board.lastLayout();
    expect(layout.pages.map((p) => p.id)).toEqual([TOOLS, OPTIONS, LAYERS]); // no pins: 3 tabs (the board's big font)
    expect(pageOf(layout, TOOLS).header).toBe('Brick tools');
    expect(flat(pageOf(layout, TOOLS).items).map((it) => it.id)).toContain('brickTool_brush');
    expect(board.pages()).toContain(TOOLS);
    // a tap on the board's Brush: the real tab's click, the tool armed, Tool options brought forward
    board.event({ id: 'brickTool_brush', kind: 'tap' });
    await tick(CHANGE_WAIT);
    expect(brickToolBarKey()).toBe('brush');
    expect(board.pages().at(-1)).toBe(OPTIONS);
    expect(pageOf(board.lastLayout(), OPTIONS).items.map((it) => it.id)).toContain('brickBrushProfileToggle');
    // the board shows the Brush lit
    expect(board.sent.filter((m) => m.t === 'set').some((m) => m.values.brickTool_brush?.lit === true)).toBe(true);
    // Scissors has no settings: Tools comes forward
    board.event({ id: 'brickTool_scissors', kind: 'tap' });
    await tick(CHANGE_WAIT);
    expect(board.pages().at(-1)).toBe(TOOLS);
    // leaving the editor: the menu again (one page)
    closeEditor();
    await tick(0);
    await tick(CHANGE_WAIT);
    expect(s.view).toBe('menu');
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
  });

  it('the editor\'s set while it is open; closed, the board is back where the user was in the menu (not a section the app focused)', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    await toSection(board, 'panel-band');
    expect(s.menu).toEqual({ level: 'section', branch: 'shape', key: 'panel-band' });
    openEditor();
    await pagesAre(board, [TOOLS, OPTIONS, LAYERS]);
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([TOOLS, OPTIONS, LAYERS]);
    // a sidebar section touched meanwhile (the app focusing it) does not move the remembered place
    $('bandEnabled').dispatchEvent(new Event('focusin', { bubbles: true }));
    document.querySelector('.cad-sidebar .panel.panel-skeleton input').dispatchEvent(new Event('focusin', { bubbles: true }));
    closeEditor();
    await pagesAre(board, [MENU]);
    expect(s.view).toBe('menu');
    expect(s.menu).toEqual({ level: 'section', branch: 'shape', key: 'panel-band' });
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
    expect(pageOf(board.lastLayout(), MENU).header).toBe(s.titleOf(document.querySelector('.cad-sidebar .panel.panel-band')));
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await tick(60);
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await tick(60);
    expect(s.menu.level).toBe('root');
  });

  it('the Tool options header names the active tool on every tool change within a tab (Pen, then Line); its tab title is the short "Options"', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(0);
    await tick(CHANGE_WAIT);
    expect(pageOf(board.lastLayout(), OPTIONS).title).toBe('Options');
    // what the editor does on a tool pick (its click wiring is main.js's, not loaded here): the button lit, the mode set
    const arm = (id, mode) => {
      for (const b of $('editorToolbarArtwork').querySelectorAll('.tool-btn')) b.classList.toggle('active', b.id === id);
      window.svgEditor.setMode(mode);
      syncToolBar();
    };
    arm('toolDraw', 'draw');
    await tick(CHANGE_WAIT);
    expect(pageOf(board.lastLayout(), OPTIONS).header).toBe('Pen options');
    arm('toolLine', 'line');
    await tick(CHANGE_WAIT);
    expect(pageOf(board.lastLayout(), OPTIONS).header).toBe('Line options');
    expect(board.pages().at(-1)).toBe(OPTIONS);
  });

  it('a held Alt is let go when the board leaves the editor', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(CHANGE_WAIT);
    board.event({ id: 'hold.alt', kind: 'down' });
    const seen = [];
    const fn = (e) => seen.push(!!e.altKey);
    document.body.addEventListener('pointerdown', fn);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    closeEditor();
    await tick(CHANGE_WAIT);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.removeEventListener('pointerdown', fn);
    expect(seen).toEqual([true, false]);
  });

  it('a held Alt is let go by the board\'s "up" even when a new layout arrived mid-hold (a tool change brought Tool options forward)', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    setEditorTab('brick');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(CHANGE_WAIT);
    board.event({ id: 'hold.alt', kind: 'down' });
    expect(heldModifiers('esp-panel')).toEqual(['altKey']);
    const revAtDown = board.lastLayout().rev;
    board.event({ id: 'brickTool_brush', kind: 'tap' });
    await tick(CHANGE_WAIT);
    expect(board.pages().at(-1)).toBe(OPTIONS);
    expect(board.lastLayout().rev).toBeGreaterThan(revAtDown); // the layout the finger went down on is gone
    // the board's "up" (Palette 0.30: owed by id, sent from the rev it was pressed on)
    board.socket.onmessage({ data: JSON.stringify({ t: 'event', rev: revAtDown, id: 'hold.alt', kind: 'up' }) });
    expect(heldModifiers('esp-panel')).toEqual([]);
    const seen = [];
    const fn = (e) => seen.push(!!e.altKey);
    document.body.addEventListener('pointerdown', fn);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.removeEventListener('pointerdown', fn);
    expect(seen).toEqual([false]);
  });

  it('a held Alt is let go when the link drops (no "up" can come then)', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(CHANGE_WAIT);
    board.event({ id: 'hold.alt', kind: 'down' });
    expect(heldModifiers('esp-panel')).toEqual(['altKey']);
    board.socket.onclose();
    await tick(0);
    expect(s.status.state).not.toBe('linked');
    expect(heldModifiers('esp-panel')).toEqual([]);
  });

  it('the rules are the user\'s: editor open -> Layers, a tool with settings -> stay', async () => {
    saveOverrides(setRuleTarget(setRuleTarget(loadOverrides(), 'editorOpen', 'layers'), 'toolWithOptions', 'none'));
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    setEditorTab('brick');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(CHANGE_WAIT);
    expect(board.pages().at(-1)).toBe(LAYERS);
    board.event({ id: 'brickTool_brush', kind: 'tap' });
    await tick(CHANGE_WAIT);
    expect(board.pages().at(-1)).toBe(LAYERS);
  });
});

describe('reassignable: the editor pages take the same overrides (per tab, per tool), and Settings lists them', () => {
  it('hidden / order / labels at [editor, tab, tools] and [editor, tab, options, tool]', () => {
    setEditorTab('brick');
    let ov = loadOverrides();
    const keys = itemsOf(editorToolControls('brick')).map((it) => it.id);
    // brick regions (Fred 2026-12-25): the Brick tools are Brush + Scissors only (Wall / Frame are regions), so Scissors moves up
    ov = setControlHidden(ov, editorPath('brick', 'tools'), 'hold.shift', true);
    ov = moveControl(ov, editorPath('brick', 'tools'), keys, 'brickTool_scissors', -1);
    ov = setControlLabel(ov, editorPath('brick', 'tools'), 'hold.alt', 'Opt');
    actControl('brickTool_brush', { kind: 'tap' });
    syncToolBar();
    ov = setControlLabel(ov, editorPath('brick', 'options', 'brush'), 'brickBrushProfileToggle', 'Prof');
    saveOverrides(ov);
    const back = loadOverrides();
    const tools = editorPageItems('tools', 'brick', back)[0].items;
    expect(tools.map((it) => it.id)).not.toContain('hold.shift');
    const i = keys.indexOf('brickTool_scissors');
    expect(tools.findIndex((it) => it.id === 'brickTool_scissors')).toBe(tools.findIndex((it) => it.id === keys[i - 1]) - 1);
    expect(tools.find((it) => it.id === 'hold.alt').label).toBe('Opt');
    expect(editorPageItems('options', 'brick', back).find((it) => it.id === 'brickBrushProfileToggle').label).toBe('Prof');
    // another tool's options and another tab are untouched
    expect(editorPageItems('tools', 'artwork', back)[0].items.find((it) => it.id === 'hold.alt').label).toBe('Alt');
  });

  it('v1 stored data is carried forward by the declared migrations: every section entry kept, the editor, rules and pins areas added', () => {
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify({ v: 1, sections: { 'panel-skeleton': { hidden: ['density'], labels: { peakShape: 'Peak' } } } }));
    const o = loadOverrides();
    expect(ESP_PANEL_OVERRIDES_VERSION).toBe(4);
    expect(o).toEqual({ v: 4, sections: { 'panel-skeleton': { hidden: ['density'], labels: { peakShape: 'Peak' } } }, editor: {}, rules: {}, pins: [], hideInApp: {}, home: HOME_DEFAULT });
  });

  it('v3 stored data (what users have today) loads: every entry kept, Home\'s default actions added by the declared migration; a stored rule pick wins', () => {
    const v3 = {
      v: 3,
      sections: { 'panel-band': { hidden: ['bandEnabled'] } },
      editor: { artwork: { tools: { labels: { 'hold.alt': 'Opt' } } } },
      rules: { sectionTouch: 'section', sidebarHidden: 'menu' },
      pins: ['peakShape'],
      hideInApp: { sidebar: true },
    };
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify(v3));
    expect(ESP_PANEL_OVERRIDES_MIGRATIONS.map((m) => m.from)).toEqual([1, 2, 3]);
    const o = loadOverrides();
    expect(o).toEqual({ ...v3, v: 4, home: HOME_DEFAULT });
    const rule = (id) => ESP_PANEL_RULES.find((r) => r.id === id);
    expect(ruleTarget(rule('sectionTouch'), o)).toBe('section'); // the user's stored pick wins over the new default
    expect(ruleTarget(rule('sidebarHidden'), o)).toBe('menu');
    // nothing stored for the rule (the old default was never stored): the new default, a sidebar touch drives nothing
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify({ ...v3, rules: {} }));
    expect(ruleTarget(rule('sectionTouch'), loadOverrides())).toBe('none');
    // saved at v4 with Home emptied by the user: kept empty
    saveOverrides({ ...loadOverrides(), home: [] });
    expect(loadOverrides().home).toEqual([]);
  });

  it('v2 stored data is carried to v3 by the declared migration: every v2 entry kept, the empty pins list and hide-in-app switches added', () => {
    const v2 = {
      v: 2,
      sections: { 'panel-skeleton': { hidden: ['density'], order: ['symmetry'], as: { peakShape: 'number' }, labels: { peakShape: 'Peak' } } },
      editor: { brick: { tools: { hidden: ['brickTool_wall'] }, options: { brush: { labels: { brickBrushProfileToggle: 'Prof' } } } } },
      rules: { editorOpen: 'layers' },
    };
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify(v2));
    expect(loadOverrides()).toEqual({ ...v2, v: 4, pins: [], hideInApp: {}, home: HOME_DEFAULT });
  });

  it('Settings lists every editor tab with its Tools, Layers and each tool\'s Tool options; a tick hides a tool on the board', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    setEditorTab('brick');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    openEditor();
    await tick(CHANGE_WAIT);
    const details = $('espPanelEditor');
    details.open = true; details.dispatchEvent(new Event('toggle'));
    expect([...document.querySelectorAll('[data-esp-editor-tab]')].map((d) => d.dataset.espEditorTab)).toEqual(EDITOR_TABS.map((t) => t.id));
    expect(document.querySelector('[data-esp-editor="brick/options/brush"]')).not.toBeNull();
    const sec = document.querySelector('[data-esp-editor="brick/tools"]');
    sec.open = true; sec.dispatchEvent(new Event('toggle'));
    const box = sec.querySelector('[data-esp-control="brickTool_scissors"]');
    expect(box.checked).toBe(true);
    expect(sec.querySelector('[data-esp-control="hold.shift"]')).not.toBeNull();
    box.click();
    await tick(CHANGE_WAIT);
    expect(flat(pageOf(board.lastLayout(), TOOLS).items).map((it) => it.id)).not.toContain('brickTool_scissors');
    expect(loadOverrides().editor.brick.tools.hidden).toEqual(['brickTool_scissors']);
  });

  it('Settings shows the rules as readable lines; a pick is stored in the same overrides', async () => {
    startEspPanel({ container: $('espPanelSettings') });
    const r = $('espPanelRules');
    r.open = true; r.dispatchEvent(new Event('toggle'));
    const lines = [...$('espPanelRuleList').children].map((d) => d.textContent);
    expect(lines.length).toBe(ESP_PANEL_RULES.length);
    expect(lines[ESP_PANEL_RULES.findIndex((x) => x.id === 'editorOpen')]).toContain('The 2D editor opens →');
    const sel = document.querySelector('[data-esp-rule="editorOpen"]');
    expect(sel.value).toBe('tools');
    sel.value = 'layers'; sel.dispatchEvent(new Event('change'));
    expect(loadOverrides().rules).toEqual({ editorOpen: 'layers' });
    expect(ruleTarget(ESP_PANEL_RULES.find((x) => x.id === 'editorOpen'), loadOverrides())).toBe('layers');
    expect(document.querySelector('[data-esp-rule="previewRole"]').disabled).toBe(true); // one page only: fixed
  });
});

describe('My controls: pinned controls from any section or editor tool, on the first Palette page', () => {
  const lastValue = (board, id) => board.sent.filter((m) => m.t === 'set' && m.values[id]?.value !== undefined).at(-1)?.values[id].value;
  const mine = (board) => { const p = pageOf(board.lastLayout(), MINE_PAGE_ID); return p && { ...p, items: ownItems(p.items) }; }; // the tab's key widgets left out
  const linkPalette = async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    return { board, s };
  };

  const rootRows = (board) => lastValue(board, 'esp.menu.root').rows.map((r) => r.id);
  const menuItems = (board) => ownItems(pageOf(board.lastLayout(), MENU).items); // the tab's key widgets left out
  const openMine = async (board) => { board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.mine' }); await tick(60); };

  it('no pins: no My controls row on the home (the hint text instead); the editor keeps its 3 tabs', async () => {
    const { board } = await linkPalette();
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
    expect(rootRows(board)).not.toContain('esp.mine');
    expect(flat(menuItems(board)).map((it) => it.id)).toContain('esp.mine.hint');
    expect(lastValue(board, 'esp.mine.hint')).toBe('Pin controls in Settings');
    setEditorTab('brick');
    openEditor();
    await tick(CHANGE_WAIT);
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([TOOLS, OPTIONS, LAYERS]);
  });

  it('one pin on the page: My controls is the home\'s first row and the editor\'s first tab; a pin the page does not have now does not count; no hint then', async () => {
    saveOverrides(setPinned(loadOverrides(), 'retiredControl', true)); // pinned, but not on the page now
    const { board, s } = await linkPalette();
    expect(rootRows(board)).not.toContain('esp.mine');
    saveOverrides(setPinned(loadOverrides(), 'peakShape', true));
    s.overridesChanged();
    await vi.waitFor(() => expect(rootRows(board)[0]).toBe('esp.mine'), { timeout: 5000 }); // was a fixed 60 ms: too short on a busy PC
    expect(flat(menuItems(board)).map((it) => it.id)).not.toContain('esp.mine.hint');
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]); // still one page: no tab strip outside the editor
    await openMine(board);
    expect(pageOf(board.lastLayout(), MENU).header).toBe('My controls');
    expect(menuItems(board).map((it) => it.id)).toEqual(['pin:peakShape']);
    setEditorTab('brick');
    openEditor();
    await vi.waitFor(() => expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MINE_PAGE_ID, TOOLS, OPTIONS, LAYERS]), { timeout: 5000 });
    expect(mine(board).items.map((it) => it.id)).toEqual(['pin:peakShape']); // no Menu row in the editor's set
  });

  it('a pin added in Settings while linked brings the My controls row in; unpinned, it goes', async () => {
    const { board, s } = await linkPalette();
    expect(rootRows(board)).not.toContain('esp.mine');
    saveOverrides(setPinned(loadOverrides(), 'peakShape', true));
    s.overridesChanged();
    await tick(60);
    expect(rootRows(board)).toContain('esp.mine');
    saveOverrides(setPinned(loadOverrides(), 'peakShape', false));
    s.overridesChanged();
    await tick(60);
    expect(rootRows(board)).not.toContain('esp.mine');
  });

  it('pins in their order, as the generator makes them; a pin the page does not have now is skipped, never dropped; values and taps reach the real controls', async () => {
    let ov = loadOverrides();
    for (const k of ['peakShape', 'retiredControl', 'brickBrushProfileToggle', 'hold.alt', 'brickTool_scissors']) ov = setPinned(ov, k, true);
    ov = movePin(ov, 'hold.alt', -1); // ... hold.alt before brickBrushProfileToggle
    saveOverrides(ov);
    expect(loadOverrides().pins).toEqual(['peakShape', 'retiredControl', 'hold.alt', 'brickBrushProfileToggle', 'brickTool_scissors']);
    const { board } = await linkPalette();
    await openMine(board);
    // the sidebar is in view: the editor's controls are not on the page now (the editor is closed)
    let ids = menuItems(board).map((it) => it.id);
    expect(ids).toEqual(['pin:peakShape', 'pin:hold.alt']);
    const peak = menuItems(board)[0];
    const own = itemsOf(controlsIn(document.querySelector('.cad-sidebar .panel.panel-skeleton > .panel-body'))).find((it) => it.id === 'peakShape');
    const { bind, ...widget } = own; // the client keeps a binding to itself: the board gets the widget and its value
    expect(peak).toEqual({ ...widget, id: 'pin:peakShape' }); // the same widget as on its own page
    expect(bind).toBe('peakShape');
    expect(lastValue(board, 'pin:peakShape')).toBe(readControl('peakShape')); // bound to the same control
    expect(loadOverrides().pins).toContain('retiredControl');
    // in the editor, Brick Brush armed: the brush's option and the Scissors tool come in, in the pins' order
    setEditorTab('brick');
    openEditor();
    await tick(CHANGE_WAIT);
    actControl('brickTool_brush', { kind: 'tap' });
    syncToolBar();
    await tick(CHANGE_WAIT * 7); // the client's poll looks again
    ids = mine(board).items.map((it) => it.id);
    expect(ids).toEqual(['pin:peakShape', 'pin:hold.alt', 'pin:brickBrushProfileToggle', 'pin:brickTool_scissors']);
    // a value on a pinned item goes into its control; a tap on a pinned tool is the tool's own click
    board.event({ id: 'pin:brickBrushProfileToggle', kind: 'value', value: 'brickBtnProfileContinuous', final: true });
    expect(P.brickSettings.profile).toBe('continuous');
    writeControl('brickBrushProfileToggle', 'brickBtnProfileStripped');
    board.event({ id: 'pin:brickTool_scissors', kind: 'tap' });
    expect(brickToolBarKey()).toBe('scissors');
  });

  it('Settings: a Pin per control in the lists, and the My controls list reorders and unpins', async () => {
    const { board } = await linkPalette();
    const controls = $('espPanelControls');
    controls.open = true; controls.dispatchEvent(new Event('toggle'));
    const sec = document.querySelector('[data-esp-section="panel-skeleton"]');
    sec.open = true; sec.dispatchEvent(new Event('toggle'));
    sec.querySelector('[data-esp-pin="density"]').click();
    sec.querySelector('[data-esp-pin="peakShape"]').click();
    expect(loadOverrides().pins).toEqual(['density', 'peakShape']);
    expect(sec.querySelector('[data-esp-pin="density"]').getAttribute('aria-pressed')).toBe('true');
    await tick(CHANGE_WAIT);
    await openMine(board);
    expect(menuItems(board).map((it) => it.id)).toEqual(['pin:density', 'pin:peakShape']);
    const box = $('espPanelPins');
    box.open = true; box.dispatchEvent(new Event('toggle'));
    expect([...document.querySelectorAll('[data-esp-pin-row]')].map((r) => r.dataset.espPinRow)).toEqual(['density', 'peakShape']);
    document.querySelector('[data-esp-pin-row="peakShape"] button[title="Up"]').click();
    expect(loadOverrides().pins).toEqual(['peakShape', 'density']);
    await tick(CHANGE_WAIT);
    expect(menuItems(board).map((it) => it.id)).toEqual(['pin:peakShape', 'pin:density']);
    document.querySelector('[data-esp-pin-row="density"] button[title="Unpin"]').click();
    expect(loadOverrides().pins).toEqual(['peakShape']);
  });
});

describe('Home\'s actions on the board (the overrides\' `home` list, the same way as the pins)', () => {
  const homeIds = (board) => flat(pageOf(board.lastLayout(), MENU).items).filter((it) => it.id.startsWith('home:')).map((it) => it.id);
  const lastSet = (board, id, k) => board.sent.filter((m) => m.t === 'set' && m.values[id]?.[k] !== undefined).at(-1)?.values[id][k];
  it('the defaults: Generate (wide), Undo, Redo -- the real buttons, Undo / Redo disabled while there is nothing to undo / redo', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    expect(homeIds(board)).toEqual(['home:btnRandomSeed', 'home:btnGlobalUndo', 'home:btnGlobalRedo']);
    const items = flat(pageOf(board.lastLayout(), MENU).items);
    expect(items.find((it) => it.id === 'home:btnRandomSeed')).toMatchObject({ type: 'button', label: 'Generate New Seed', size: 'wide' });
    expect(items.find((it) => it.id === 'home:btnGlobalRedo')).toMatchObject({ type: 'button', label: 'Redo' });
    expect(lastSet(board, 'home:btnGlobalRedo', 'enabled')).toBe($('btnGlobalRedo').disabled === false);
    expect(lastSet(board, 'home:btnRandomSeed', 'enabled')).toBe(true);
  });

  it('Settings: Home\'s list (order, Remove) and "Add a button" with any header / sidebar button; the board follows', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    const box = $('espPanelHome');
    box.open = true; box.dispatchEvent(new Event('toggle'));
    const rows = () => [...document.querySelectorAll('[data-esp-home-row]')].map((r) => r.dataset.espHomeRow);
    expect(rows()).toEqual(['btnRandomSeed', 'btnGlobalUndo', 'btnGlobalRedo']);
    const add = $('espPanelHomeAdd');
    const offered = [...add.options].map((o) => o.value);
    expect(offered).toContain('settings-btn');                 // a header button
    expect(offered).not.toContain('btnRandomSeed');            // already on Home
    add.value = 'settings-btn'; add.dispatchEvent(new Event('change'));
    expect(loadOverrides().home).toEqual(['btnRandomSeed', 'btnGlobalUndo', 'btnGlobalRedo', 'settings-btn']);
    document.querySelector('[data-esp-home-row="btnGlobalRedo"] button[title="Up"]').click();
    document.querySelector('[data-esp-home-row="btnRandomSeed"] button[title="Remove from Home"]').click();
    expect(loadOverrides().home).toEqual(['btnGlobalRedo', 'btnGlobalUndo', 'settings-btn']);
    expect(rows()).toEqual(['btnGlobalRedo', 'btnGlobalUndo', 'settings-btn']);
    await tick(60);
    expect(homeIds(board)).toEqual(['home:btnGlobalRedo', 'home:btnGlobalUndo', 'home:settings-btn']);
    // a tap on the added one is the real button's click
    let clicked = 0;
    const count = () => { clicked++; };
    $('settings-btn').addEventListener('click', count);
    board.event({ id: 'home:settings-btn', kind: 'tap' });
    $('settings-btn').removeEventListener('click', count);
    expect(clicked).toBe(1);
  });
});

describe('hide in the app while the board shows it (one table, one attribute; off by default but the whole sidebar)', () => {
  const HIDDEN = 'data-esp-hidden-in-app';
  const hiddenNow = () => [...document.querySelectorAll(`[${HIDDEN}]`)];
  // the whole sidebar's switch explicitly off, so a section hide is seen on its own
  const sidebarOff = (o = loadOverrides()) => setHideInApp(o, 'sidebar', false);
  const skeleton = () => document.querySelector('.cad-sidebar .panel.panel-skeleton');
  const linkOn = async (section = 'panel-skeleton') => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    await toSection(board, section); // the board's menu shows that section
    return { board, s };
  };

  it('by default only the WHOLE sidebar hides (Fred 2026-12-20): linked and showing a section, no section hidden, nothing stored', async () => {
    const { s } = await linkOn();
    expect(s.focus).toBe('panel-skeleton');
    expect(hiddenNow()).toEqual([document.querySelector('.cad-main-content')]);
    expect(hiddenNow()[0].getAttribute(HIDDEN)).toBe('sidebar');
    expect(loadOverrides().hideInApp).toEqual({});
  });

  it('a section switched on: hidden (display none) while linked and shown; back on every restore path, nothing else touched', async () => {
    const restore = {
      unlink: (s) => s.disconnect(),
      'link drop (past the grace)': (s, board) => dropForGood(board),
      'role change': (s) => s.setRole('preview'),
      'switch off': (s) => { saveOverrides(setHideInApp(loadOverrides(), 'section:panel-skeleton', false)); s.overridesChanged(); },
      'ESP off': () => stopEspPanel(),
      'Back to its branch': (s, board) => { board.event({ id: 'esp.menu.back', kind: 'tap' }); },
      'Back to the home': (s, board) => { board.event({ id: 'esp.menu.back', kind: 'tap' }); board.event({ id: 'esp.menu.back', kind: 'tap' }); },
    };
    for (const [why, act] of Object.entries(restore)) {
      localStorage.clear();
      saveOverrides(setHideInApp(sidebarOff(), 'section:panel-skeleton', true));
      const style = skeleton().getAttribute('style');
      const pBefore = JSON.stringify(P);
      const { board, s } = await linkOn();
      expect(hiddenNow(), why).toEqual([skeleton()]);
      expect(skeleton().getAttribute(HIDDEN)).toBe('gone');
      expect(getComputedStyle(skeleton()).display, why).toBe('none');
      await act(s, board);
      await tick(0);
      expect(hiddenNow(), why).toEqual([]);
      expect(getComputedStyle(skeleton()).display, why).not.toBe('none');
      expect(skeleton().getAttribute('style'), why).toBe(style); // no inline style written
      expect(JSON.stringify(P), why).toBe(pBefore);               // pure display: no state change
      stopEspPanel();
    }
  });

  it('the editor\'s tool bar and tool options row, switched on: hidden while the board shows the editor, back when it closes', async () => {
    let ov = setHideInApp(sidebarOff(), 'tools', true);
    ov = setHideInApp(ov, 'options', true);
    saveOverrides(ov);
    setEditorTab('brick');
    const { s } = await linkOn();
    expect(hiddenNow()).toEqual([]);
    openEditor();
    await tick(CHANGE_WAIT);
    expect(s.view).toBe('editor');
    expect(new Set(hiddenNow())).toEqual(new Set([$('editorToolBarTools'), $('editorToolBarSettings')])); // the top bar's two rows (owner 2026-12-23: tools, then settings)
    closeEditor();
    await tick(CHANGE_WAIT);
    expect(hiddenNow()).toEqual([]);
  });

  it('Settings lists a switch per page (the whole sidebar ticked by default; every section, the tool bar, the tool options row, the canvas, the content types\' layer list / 3D view / actions off); a tick stores it', async () => {
    const { s } = await linkOn();
    const box = $('espPanelHide');
    box.open = true; box.dispatchEvent(new Event('toggle'));
    const ids = [...document.querySelectorAll('[data-esp-hide]')].map((t) => t.dataset.espHide);
    expect(ids).toEqual(['sidebar', ...s.sectionPanels().map((p) => `section:${[...p.classList].find((c) => c.startsWith('panel-') && c !== 'panel-body' && c !== 'panel-header')}`), 'tools', 'options', 'canvas', 'layers', 'view3d', 'actions']);
    expect([...document.querySelectorAll('[data-esp-hide]')].filter((t) => t.checked).map((t) => t.dataset.espHide)).toEqual(['sidebar']);
    const t = document.querySelector('[data-esp-hide="section:panel-skeleton"]');
    t.checked = true; t.dispatchEvent(new Event('change'));
    expect(loadOverrides().hideInApp).toEqual({ 'section:panel-skeleton': true });
    expect(new Set(hiddenNow())).toEqual(new Set([document.querySelector('.cad-main-content'), skeleton()]));
  });
});

describe('the WHOLE sidebar hides while the board can reach it (linked, Palette role, its switch on; ON by default, Fred 2026-12-20)', () => {
  const HIDDEN = 'data-esp-hidden-in-app';
  const grid = () => document.querySelector('.cad-main-content');
  const sidebarEl = () => document.querySelector('.cad-main-content > .cad-sidebar');
  const css = (el, prop) => getComputedStyle(el).getPropertyValue(prop).replace(/\s+/g, '');
  const sidebarOn = () => saveOverrides(setHideInApp(loadOverrides(), 'sidebar', true));
  const isHidden = () => grid().getAttribute(HIDDEN) === 'sidebar' && getComputedStyle(sidebarEl()).display === 'none';
  // the app's own layout stylesheet (styles/layout-app.css: the desktop grid sidebar | resizer | view), so the layout the
  // hide replaces is the real one
  let layoutCss = null;
  beforeAll(() => {
    layoutCss = document.createElement('style');
    layoutCss.textContent = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    document.head.append(layoutCss);
  });
  afterAll(() => { layoutCss.remove(); });
  const linkIn = async (role = 'palette', { link = true, preview = { setOnGeometry: vi.fn(), fitToBoard: vi.fn() } } = {}) => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, role);
    const s = startEspPanel({ container: $('espPanelSettings'), preview });
    if (link) { s.connectWifi(); await linked(s); }
    return { board, s, preview };
  };

  it('the table: the whole sidebar is the FIRST hide-in-app page, its own switch, hidden through the app\'s main grid', () => {
    expect(ESP_HIDE_IN_APP[0]).toMatchObject({ page: 'sidebar', how: 'sidebar', trigger: 'sidebar.hidden' });
    expect(ESP_HIDE_IN_APP[0].switches()).toEqual([{ id: 'sidebar', label: 'Hide the whole sidebar while the board is linked' }]);
    expect(ESP_HIDE_IN_APP[0].el(null, document)).toBe(grid());
    // the Palette's menu also reaches Home's actions and the 3D view (their content-type switches, off by default)
    expect(ESP_PANEL_ROLES.find((r) => r.id === 'palette').shows).toEqual(['sidebar', 'actions', 'view3d']);
  });

  it('the table: the whole sidebar\'s switch is ON by default (Fred 2026-12-20 "by default I want the sidebar to be hidden when I connect the board"), every other off', () => {
    expect(ESP_HIDE_IN_APP.filter((r) => r.defaultOn === true).map((r) => r.page)).toEqual(['sidebar']);
  });

  it('absent field (an untouched device, a v3 / v4 store from before): linked in Palette hides the sidebar, the store unchanged', async () => {
    // v3 store with other switches, no 'sidebar' field (before 2026-12-20 an untouched switch stored nothing)
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify({ v: 3, sections: {}, editor: {}, rules: {}, pins: [], hideInApp: { tools: true } }));
    const { s } = await linkIn('palette');
    expect(s.status.state).toBe('linked');
    expect(isHidden()).toBe(true);
    expect(loadOverrides().hideInApp).toEqual({ tools: true });
    s.disconnect(); await tick(0);
    expect(grid().hasAttribute(HIDDEN)).toBe(false);           // unlinking gives it back, as before
    expect(getComputedStyle(sidebarEl()).display).not.toBe('none');
  });

  it('an explicit stored "off" is respected: linked in Palette, the sidebar stays; Settings shows the switch unticked', async () => {
    saveOverrides(setHideInApp(loadOverrides(), 'sidebar', false));
    expect(loadOverrides().hideInApp).toEqual({ sidebar: false });
    const { s } = await linkIn('palette');
    expect(s.status.state).toBe('linked');
    expect(grid().hasAttribute(HIDDEN)).toBe(false);
    expect(getComputedStyle(sidebarEl()).display).not.toBe('none');
    const box = $('espPanelHide');
    expect(box.open).toBe(false);
    box.open = true; box.dispatchEvent(new Event('toggle'));
    expect($('espPanelHideList').querySelector('[data-esp-hide="sidebar"]').checked).toBe(false);
  });

  it('hides ONLY when linked + Palette + switch on (on by default): not before the link, not in Preview or Canvas', async () => {
    // default: linked in Palette, hidden with nothing stored
    let { s } = await linkIn('palette');
    expect(isHidden()).toBe(true);
    expect(loadOverrides().hideInApp).toEqual({});
    stopEspPanel();
    sidebarOn();
    // switch on, not linked: shown
    ({ s } = await linkIn('palette', { link: false }));
    expect(s.status.state).not.toBe('linked');
    expect(grid().hasAttribute(HIDDEN)).toBe(false);
    // linked: hidden
    s.connectWifi();
    await linked(s);
    expect(isHidden()).toBe(true);
    stopEspPanel();
    // Preview / Canvas roles have no sidebar on the board: shown, editor open or closed
    for (const role of ['preview', 'canvas']) {
      ({ s } = await linkIn(role));
      expect(s.mode, role).toBe(role);
      expect(grid().hasAttribute(HIDDEN), role).toBe(false);
      openEditor(); await tick(CHANGE_WAIT);
      expect(grid().hasAttribute(HIDDEN), `${role}, editor open`).toBe(false);
      closeEditor(); await tick(CHANGE_WAIT);
      stopEspPanel();
    }
  });

  it('the 3D view is re-framed only when the sidebar goes or comes back: never with the switch off, nor for a section hide', async () => {
    saveOverrides(setHideInApp(setHideInApp(loadOverrides(), 'sidebar', false), 'section:panel-skeleton', true));
    const { board, s, preview } = await linkIn('palette');
    await toSection(board, 'panel-skeleton');
    await tick(CHANGE_WAIT);
    expect(document.querySelector('.cad-sidebar .panel.panel-skeleton').getAttribute(HIDDEN)).toBe('gone');
    s.disconnect(); await tick(0);
    stopEspPanel();
    expect(preview.fitToBoard).not.toHaveBeenCalled();
  });

  it('back on every restore path: unlink (Disconnect), link drop, role change to Preview or Canvas, switch off, ESP off', async () => {
    const restore = {
      'Disconnect (Settings)': () => $('espPanelConnect').querySelector('.esp-connect-button').click(), // the client's control: Disconnect while linked
      'link drop (past the grace)': (s, board) => dropForGood(board),
      'role -> Preview': (s) => s.setRole('preview'),
      'role -> Canvas': (s) => s.setRole('canvas'),
      'switch off': (s) => { saveOverrides(setHideInApp(loadOverrides(), 'sidebar', false)); s.overridesChanged(); },
      'ESP off': () => stopEspPanel(),
    };
    for (const [why, act] of Object.entries(restore)) {
      localStorage.clear();
      sidebarOn();
      const pBefore = JSON.stringify(P);
      const gridStyle = grid().getAttribute('style');
      const { board, s, preview } = await linkIn('palette');
      expect(isHidden(), why).toBe(true);
      const fitted = preview.fitToBoard.mock.calls.length;
      await act(s, board);
      await tick(0);
      expect(preview.fitToBoard.mock.calls.length, why).toBe(fitted + 1);
      expect(grid().hasAttribute(HIDDEN), why).toBe(false);
      expect(getComputedStyle(sidebarEl()).display, why).not.toBe('none');
      expect(grid().getAttribute('style'), why).toBe(gridStyle); // nothing inline written
      expect(JSON.stringify(P), why).toBe(pBefore);              // display only: no state change
      stopEspPanel();
    }
  });

  it('the view gets the space: the main grid becomes one track for the view (beats the phone splitter\'s inline rows), and a resize is sent both ways', async () => {
    sidebarOn();
    grid().style.gridTemplateRows = '200px 12px 1fr'; // what the phone splitter writes (main/mobile-resizer.js applySize)
    const before = { cols: css(grid(), 'grid-template-columns'), rows: css(grid(), 'grid-template-rows') };
    expect(before.cols).not.toBe('minmax(0,1fr)');
    const resizes = vi.fn();
    window.addEventListener('resize', resizes);
    try {
      const { s, preview } = await linkIn('palette');
      expect(preview.fitToBoard).toHaveBeenCalledTimes(1); // the 3D view re-framed in its new box
      expect(css(grid(), 'grid-template-columns')).toBe('minmax(0,1fr)');
      expect(css(grid(), 'grid-template-rows')).toBe('minmax(0,1fr)');
      expect(getComputedStyle(document.querySelector('.cad-main-content > .cad-resizer')).display).toBe('none');
      const view = document.querySelector('.cad-main-content > .cad-viewport');
      expect([css(view, 'grid-column'), css(view, 'grid-row')].map((v) => v.split('/')[0])).toEqual(['1', '1']);
      expect(resizes).toHaveBeenCalledTimes(1);
      s.disconnect();
      await tick(0);
      expect({ cols: css(grid(), 'grid-template-columns'), rows: css(grid(), 'grid-template-rows') }).toEqual(before);
      expect(resizes).toHaveBeenCalledTimes(2);
      expect(preview.fitToBoard).toHaveBeenCalledTimes(2); // and again when it is back
    } finally {
      window.removeEventListener('resize', resizes);
      grid().style.gridTemplateRows = '';
    }
  });

  it('the way back stays reachable: Settings is in the header (outside the hidden grid); its list starts open, the switch first; untick = the sidebar back', async () => {
    sidebarOn();
    const { s } = await linkIn('palette');
    expect(isHidden()).toBe(true);
    for (const id of ['settings-btn', 'settings-panel-overlay', 'espPanelSettings', 'espPanelConnect']) expect(grid().contains($(id)), id).toBe(false);
    expect($('settings-btn').closest('[data-esp-hidden-in-app]')).toBe(null);
    expect($('espPanelHide').open).toBe(true);
    const first = $('espPanelHideList').querySelector('[data-esp-hide]');
    expect(first.dataset.espHide).toBe('sidebar');
    expect(first.checked).toBe(true);
    expect(first.closest('label').textContent).toBe('Hide the whole sidebar while the board is linked');
    first.checked = false; first.dispatchEvent(new Event('change'));
    expect(loadOverrides().hideInApp).toEqual({ sidebar: false }); // the explicit off is stored: a default never overrides it
    expect(grid().hasAttribute(HIDDEN)).toBe(false);
    expect(s.status.state).toBe('linked'); // the board stays linked
  });

  it('another app TAKES the board from us (esp32-lab fd8ccf1): the sidebar comes back, the header says Connect, our toast says who', async () => {
    sidebarOn();
    const { board, s, preview } = await linkIn('palette');
    expect(isHidden()).toBe(true);
    const fitted = preview.fitToBoard.mock.calls.length;
    board.socket.onmessage({ data: JSON.stringify({ t: 'error', code: 'taken', msg: 'taken over by Sketch Studio', by: { app: { id: 'sketch-studio', name: 'Sketch Studio' } } }) });
    await tick(0);
    expect(s.status.state).toBe('taken');
    expect(grid().hasAttribute(HIDDEN)).toBe(false);                    // the sidebar is back
    expect(getComputedStyle(sidebarEl()).display).not.toBe('none');
    expect(preview.fitToBoard.mock.calls.length).toBe(fitted + 1);     // and the 3D view re-framed in its box
    const head = document.querySelector('#espHeaderConnect > .esp-connect');
    expect(head.dataset.state).toBe('taken');
    expect(head.querySelector('.esp-connect-word').textContent).toBe('Connect');
    expect(showToast).toHaveBeenCalledWith('Sketch Studio took the board', 'warn'); // the client's note (kind 'info'), through the app's toast
  });

  describe('a weak link must not flash the sidebar (owner 2026-12-21): linked -> lost keeps it hidden for ESP_HIDE_GRACE_MS', () => {
    // a dropped socket: the client goes 'lost' and retries 1 s later; time is the test's (fake timers from the link on)
    const drop = (board) => board.socket.onclose();
    const advance = async (ms) => { await vi.advanceTimersByTimeAsync(ms); };
    afterEach(() => { vi.useRealTimers(); });

    it('lost then linked again within the grace: hidden the whole time, and the trigger is raised only once', async () => {
      sidebarOn();
      const { board, s } = await linkIn('palette');
      await tick(CHANGE_WAIT);
      await toSection(board, 'panel-skeleton'); // the board's finger moved it off the home page; a second 'sidebar.hidden' would send it home again
      const where = { ...s.menu };
      expect(where.level).toBe('section');
      vi.useFakeTimers();
      drop(board);
      await advance(0);
      expect(s.status.state).toBe('lost');
      expect(isHidden()).toBe(true);
      await advance(5000);
      expect(isHidden()).toBe(true);
      for (let i = 0; i < 20 && s.status.state !== 'linked'; i++) { expect(isHidden()).toBe(true); await advance(500); }
      expect(s.status.state).toBe('linked');
      await advance(CHANGE_WAIT);
      expect(isHidden()).toBe(true);
      expect(s.menu).toEqual(where); // not sent home: 'sidebar.hidden' was not raised again
    });

    it('lost for longer than the grace: the sidebar comes back', async () => {
      sidebarOn();
      const { board, s } = await linkIn('palette');
      vi.useFakeTimers();
      vi.stubGlobal('WebSocket', class { constructor() { throw new Error('no board'); } }); // the retries find nothing
      drop(board);
      await advance(0);
      expect(s.status.state).toBe('lost');
      await advance(9000);
      expect(isHidden()).toBe(true);
      await advance(2500);
      expect(s.status.state).toBe('lost');
      expect(grid().hasAttribute(HIDDEN)).toBe(false);
      expect(getComputedStyle(sidebarEl()).display).not.toBe('none');
    });

    it("'off' (the user disconnects) brings it back at once, grace or not", async () => {
      sidebarOn();
      const { board, s } = await linkIn('palette');
      vi.useFakeTimers();
      drop(board);
      await advance(0);
      expect(isHidden()).toBe(true);
      s.disconnect();
      await advance(0);
      expect(s.status.state).toBe('off');
      expect(grid().hasAttribute(HIDDEN)).toBe(false);
    });

    it("'taken' (another app took the board) brings it back at once", async () => {
      sidebarOn();
      const { board, s } = await linkIn('palette');
      board.socket.onmessage({ data: JSON.stringify({ t: 'error', code: 'taken', msg: 'taken over by Sketch Studio', by: { app: { id: 'sketch-studio', name: 'Sketch Studio' } } }) });
      await tick(0);
      expect(s.status.state).toBe('taken');
      expect(grid().hasAttribute(HIDDEN)).toBe(false);
    });
  });
  it('the rule (ESP_PANEL_RULES sidebar.hidden): the board shows the menu\'s home; My controls when a pin is on the page; "Stay where it is" leaves it', async () => {
    const rule = ESP_PANEL_RULES.find((r) => r.trigger === 'sidebar.hidden');
    expect(rule).toMatchObject({ id: 'sidebarHidden', role: 'palette', brings: 'mine' });
    const touchBand = () => { // a sidebar touch (sectionTouch switched on below): the board's place is that section
      const p = document.querySelector('.cad-sidebar .panel.panel-band');
      p.querySelector(':scope > .panel-header').classList.remove('collapsed'); p.querySelector(':scope > .panel-body').classList.remove('hidden');
      $('bandEnabled').dispatchEvent(new Event('focusin', { bubbles: true }));
    };
    sidebarOn();
    saveOverrides(setRuleTarget(loadOverrides(), 'sectionTouch', 'section'));
    let { board, s } = await linkIn('palette', { link: false });
    touchBand();
    expect(s.menu.level).toBe('section');
    s.connectWifi(); await linked(s);
    await tick(CHANGE_WAIT);
    expect(s.menu).toEqual({ level: 'root', branch: null, key: null }); // the sidebar went: the home
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
    expect(pageOf(board.lastLayout(), MENU).header).toBe('Menu');
    stopEspPanel();
    // a pin on the page: My controls
    saveOverrides(setPinned(loadOverrides(), 'peakShape', true));
    ({ board, s } = await linkIn('palette'));
    await tick(CHANGE_WAIT);
    expect(s.menu.level).toBe('mine');
    expect(pageOf(board.lastLayout(), MENU).header).toBe('My controls');
    stopEspPanel();
    // the user's pick 'none': the board stays where it was (the touched section)
    saveOverrides(setRuleTarget(setPinned(loadOverrides(), 'peakShape', false), 'sidebarHidden', 'none'));
    ({ board, s } = await linkIn('palette', { link: false }));
    touchBand();
    s.connectWifi(); await linked(s);
    await tick(CHANGE_WAIT);
    expect(s.menu).toEqual({ level: 'section', branch: 'shape', key: 'panel-band' });
  });
});

describe('the Canvas role: the editor\'s drawing canvas on the board, a finger stroke on it as a hand\'s pointer events', () => {
  const RECT = { left: 100, top: 50, width: 400, height: 300, right: 500, bottom: 350, x: 100, y: 50 };
  let svg = null;
  beforeEach(() => {
    // the editor's canvas as editor/init.js makes it: an <svg> in #editorSVGContainer, laid out on screen
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 40 30');
    svg.innerHTML = '<rect x="1" y="2" width="10" height="5" fill="#123456"></rect>';
    svg.getBoundingClientRect = () => ({ ...RECT, toJSON() {} });
    $('editorSVGContainer').append(svg);
  });
  afterEach(() => { svg.remove(); });
  const linkCanvas = async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'canvas');
    const shots = [];
    // the capture's shape: a drawable picture of the canvas, at its size on screen (the real one: svgPicture, an <img>)
    const capture = async (el) => { shots.push(el); const c = document.createElement('canvas'); c.width = RECT.width; c.height = RECT.height; return c; };
    const preview = { setOnGeometry: vi.fn() };
    const s = startEspPanel({ container: $('espPanelSettings'), preview, capture });
    s.connectWifi();
    await linked(s);
    return { board, s, shots, preview };
  };

  it('the role list: Auto, Preview, Palette, Canvas, Content types (the role select too); Canvas is kept as chosen', () => {
    expect(ESP_PANEL_ROLES.map((r) => r.id)).toEqual(['auto', 'preview', 'palette', 'canvas', 'types']);
    expect(resolveEspPanelRole('canvas', () => ({ matches: true }))).toBe('canvas');
    startEspPanel({ container: $('espPanelSettings') });
    expect([...$('espPanelRole').options].map((o) => o.value)).toEqual(['auto', 'preview', 'palette', 'canvas', 'types']);
    $('espPanelRole').value = 'canvas'; $('espPanelRole').dispatchEvent(new Event('change'));
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('canvas');
  });

  it('editor closed: the 3D preview; open: the canvas page, its picture fitted at the canvas\'s shape, again after a change; closed: the preview again', async () => {
    const { board, s, shots, preview } = await linkCanvas();
    expect(s.mode).toBe('canvas');
    expect(s.view).toBe('preview');
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([PREVIEW_PAGE_ID]);
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(expect.any(Function));
    const image = vi.spyOn(s.link, 'image');
    openEditor();
    await tick(0);
    expect(s.view).toBe('canvas');
    const page = board.lastLayout().pages;
    expect(page.map((p) => p.id)).toEqual([CANVAS_PAGE_ID]);
    expect(ownItems(page[0].items)).toEqual([{ type: 'image', id: CANVAS_IMAGE_ID, fill: true, draw: true, ink: true }]);
    expect(page[0].header).toBe('Vector canvas');
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(null);
    await tick(PREVIEW_DEBOUNCE_MS + 60);
    expect(shots).toEqual([svg]);
    expect(image).toHaveBeenCalledTimes(1);
    const [id, pic] = image.mock.calls[0];
    expect(id).toBe(CANVAS_IMAGE_ID);
    expect([pic.width, pic.height]).toEqual(fitSize([RECT.width, RECT.height], [240, 320])); // the board's screen (no sizes yet)
    expect([pic.width, pic.height]).toEqual([240, 180]);
    // a change in the editor: one more picture after the quiet time
    document.dispatchEvent(new CustomEvent('editorCommit'));
    document.dispatchEvent(new CustomEvent('editorCommit'));
    await tick(PREVIEW_DEBOUNCE_MS + 60);
    expect(image).toHaveBeenCalledTimes(2);
    closeEditor();
    await tick(0);
    expect(s.view).toBe('preview');
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([PREVIEW_PAGE_ID]);
    await tick(PREVIEW_DEBOUNCE_MS + 60);
    expect(image).toHaveBeenCalledTimes(2); // no canvas pictures while the editor is closed
  });

  // owner 2026-12-22 ("if 2d canvas is on board i need it to show the 2d canvas that match the setting ... lattice bricks
  // vector focus"): a row picked in the editor's list moves the editor to its tab; the board's picture follows (a tab change
  // is one of the canvas feed's events), and its header must name that tab too (measured: it kept "Wood frame canvas")
  it('a tab change (a row picked in the editor\'s list): the board\'s header names the new tab, and a new picture goes', async () => {
    const { board, s } = await linkCanvas();
    setEditorTab('frame');
    openEditor();
    await tick(PREVIEW_DEBOUNCE_MS + 60);
    expect(s.view).toBe('canvas');
    expect(board.lastLayout().pages[0].header).toBe(`${EDITOR_TABS.find((t) => t.id === 'frame').label} canvas`);
    const image = vi.spyOn(s.link, 'image');
    for (const tab of ['brick', 'lattice', 'artwork']) {
      setEditorTab(tab);
      await tick(PREVIEW_DEBOUNCE_MS + 160);
      expect(board.lastLayout().pages[0].header, tab).toBe(`${EDITOR_TABS.find((t) => t.id === tab).label} canvas`);
    }
    expect(image.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('a board stroke becomes pointerdown / move / up (touch) on the editor\'s canvas, at the mapped screen points', async () => {
    const { board, s } = await linkCanvas();
    openEditor();
    await tick(0);
    expect(s.view).toBe('canvas');
    const seen = [];
    const rec = (e) => seen.push([e.type, e.clientX, e.clientY, e.pointerType, e.pointerId, e.target === svg, !!e.altKey]);
    svg.addEventListener('pointerdown', rec);                   // the editor's own listeners: down on the SVG,
    for (const t of ['pointermove', 'pointerup']) window.addEventListener(t, rec); // move / up on the window
    try {
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'down', x: 0.25, y: 0.5 });
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'move', x: 0.75, y: 0.25, pts: [[0.5, 0.5], [0.75, 0.25]] });
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'up', x: 1, y: 1, pts: [[1, 1]], final: true });
    } finally {
      svg.removeEventListener('pointerdown', rec);
      for (const t of ['pointermove', 'pointerup']) window.removeEventListener(t, rec);
    }
    // 0..1 of the picture (the canvas's own shape) -> left + x * width, top + y * height of the canvas on screen
    expect(seen).toEqual([
      ['pointerdown', 200, 200, 'touch', BOARD_POINTER_ID, true, false],
      ['pointermove', 300, 200, 'touch', BOARD_POINTER_ID, true, false],
      ['pointermove', 400, 125, 'touch', BOARD_POINTER_ID, true, false],
      ['pointermove', 500, 350, 'touch', BOARD_POINTER_ID, true, false],
      ['pointerup', 500, 350, 'touch', BOARD_POINTER_ID, true, false],
    ]);
  });

  it('a board tap (down, then up at the same point) is down + up with no move: the Pen\'s tap stays a tap (a dot), not a zero-length drag', async () => {
    const { board } = await linkCanvas();
    openEditor();
    await tick(0);
    const seen = [];
    const rec = (e) => seen.push([e.type, e.clientX, e.clientY]);
    svg.addEventListener('pointerdown', rec);
    for (const t of ['pointermove', 'pointerup']) window.addEventListener(t, rec);
    try {
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'down', x: 0.5, y: 0.5 });
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'up', x: 0.5, y: 0.5, pts: [], final: true });
    } finally {
      svg.removeEventListener('pointerdown', rec);
      for (const t of ['pointermove', 'pointerup']) window.removeEventListener(t, rec);
    }
    expect(seen).toEqual([['pointerdown', 300, 200], ['pointerup', 300, 200]]);
  });

  it('a stroke under way when the link drops: the editor gets a pointercancel (no finger left down)', async () => {
    const { board, s } = await linkCanvas();
    openEditor();
    await tick(0);
    const seen = [];
    const rec = (e) => seen.push(e.type);
    for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(t, rec);
    try {
      board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'down', x: 0.5, y: 0.5 });
      board.socket.onclose();
      await tick(0);
    } finally { for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.removeEventListener(t, rec); }
    expect(s.status.state).not.toBe('linked');
    expect(seen).toEqual(['pointerdown', 'pointercancel']);
  });

  it('the canvas switch on: the canvas is blanked (kept in place) while the board shows it, back when the editor closes', async () => {
    saveOverrides(setHideInApp(loadOverrides(), 'canvas', true));
    await linkCanvas();
    expect($('editorSVGContainer').hasAttribute('data-esp-hidden-in-app')).toBe(false);
    openEditor();
    await tick(0);
    expect($('editorSVGContainer').getAttribute('data-esp-hidden-in-app')).toBe('blank');
    closeEditor();
    await tick(0);
    expect($('editorSVGContainer').hasAttribute('data-esp-hidden-in-app')).toBe(false);
  });

  it('the picture\'s source: the canvas\'s SVG markup at its size on screen, standalone (namespaces), its drawing kept', () => {
    const m = svgMarkup(svg);
    expect([m.w, m.h]).toEqual([400, 300]);
    const back = new DOMParser().parseFromString(m.markup, 'image/svg+xml').documentElement;
    expect(back.getAttribute('width')).toBe('400');
    expect(back.getAttribute('height')).toBe('300');
    expect(back.getAttribute('viewBox')).toBe('0 0 40 30');
    expect(back.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(back.querySelector('rect').getAttribute('fill')).toBe('#123456');
    expect(svg.hasAttribute('width')).toBe(false); // the live canvas is not touched
  });

  // owner 2026-12-22 ("its not a single 2d canvas, it supposed to be lattice bricks vector focus"): the picture is the SVG on
  // its own, without the page's CSS -- the tab's focus fade (EDITOR_TAB_FOCUS: the art faded in the Brick / Pixel / Mesh tabs),
  // a hidden layer, a locked one's look are page rules (styles/editor.css), so the board showed every tab alike (measured:
  // tools/repro/esp_layers_phone_tap.mjs, the same JPEG bytes for the Pixel, Mesh, Lattice, Brick and Vector rows)
  it('the picture carries the page\'s drawing rules (the tab\'s focus fade, a hidden layer), not the box\'s own', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    document.head.append(style);
    try {
      svg.innerHTML = '<g id="sketch-layer" data-focus-art-fade="" style="--focus-art-opacity: 0.35"><path d="M0 0L5 5" class="layer-hidden"></path></g>';
      const back = new DOMParser().parseFromString(svgMarkup(svg).markup, 'image/svg+xml').documentElement;
      const css = back.querySelector('style')?.textContent ?? '';
      expect(css).toMatch(/#sketch-layer\[data-focus-art-fade\]\s*>\s*:not\(\[data-brick\]\):not\(\[data-brick-record\]\)\s*\{[^}]*opacity:\s*var\(--focus-art-opacity,\s*1\)/);
      expect(css).toMatch(/(^|\n)\.layer-hidden\s*\{[^}]*display:\s*none/);
      expect(css).not.toMatch(/editorSVGContainer|cursor/); // the box's own rules (its cursor, its size) stay out
      expect(back.querySelector('#sketch-layer').getAttribute('style')).toMatch(/--focus-art-opacity:\s*0\.35/); // the tab's value
      expect(svg.querySelector('style')).toBeNull(); // the live canvas is not touched
    } finally { style.remove(); }
  });

  describe('the board crop: the picture is the board\'s rectangle (+ a small margin), the strokes map through the same crop', () => {
    const ed = () => window.svgEditor;
    let saved = null;
    let ctm = null;
    beforeEach(() => {
      saved = { mW: ed()._mW, mH: ed()._mH, fp: ed()._frameProfile };
      ed()._mW = 8; ed()._mH = 12; ed()._frameProfile = null; // a portrait board, 8 x 12 model units
      ctm = { a: 20, b: 0, c: 0, d: 20, e: 100, f: 50 };       // the editor's view now: 20 px a unit, the board's corner at 100, 50
      svg.getScreenCTM = () => ctm;
    });
    afterEach(() => { ed()._mW = saved.mW; ed()._mH = saved.mH; ed()._frameProfile = saved.fp; });
    const pad = () => CANVAS_CROP_MARGIN * 12;

    it('the crop is the editor\'s board (0..mW x 0..mH, model units) with the margin; the frame\'s region past it is kept', () => {
      const c = canvasCrop(ed());
      expect([c.x, c.y, c.w, c.h].map((v) => +v.toFixed(9))).toEqual([-pad(), -pad(), 8 + 2 * pad(), 12 + 2 * pad()].map((v) => +v.toFixed(9)));
      ed()._frameProfile = { region: { x: -1, y: 0, w: 10, h: 12 } }; // a frame reaching 1 unit past each side
      const f = canvasCrop(ed());
      expect([f.x, f.w].map((v) => +v.toFixed(9))).toEqual([-1 - pad(), 10 + 2 * pad()].map((v) => +v.toFixed(9)));
      // the picture's markup: the crop as its viewBox, at the size asked
      const m = svgMarkup(svg, c, [200, 300]);
      const back = new DOMParser().parseFromString(m.markup, 'image/svg+xml').documentElement;
      expect([back.getAttribute('width'), back.getAttribute('height')]).toEqual(['200', '300']);
      expect(back.getAttribute('viewBox')).toBe(`${c.x} ${c.y} ${c.w} ${c.h}`);
      expect(svg.getAttribute('viewBox')).toBe('0 0 40 30'); // the live canvas is not touched
    });

    it('the picture is taken of the crop at its own shape; a board stroke lands on the board where the picture shows it, after a zoom / pan too', async () => {
      const board = fakeBoard();
      vi.stubGlobal('WebSocket', board.WS);
      localStorage.setItem(ESP_PANEL_ROLE_KEY, 'canvas');
      const asked = [];
      const capture = async (el, crop, box) => { asked.push({ el, crop, box }); const c = document.createElement('canvas'); [c.width, c.height] = fitSize([crop.w, crop.h], box); return c; };
      const s = startEspPanel({ container: $('espPanelSettings'), preview: { setOnGeometry: vi.fn() }, capture });
      s.connectWifi();
      await linked(s);
      const image = vi.spyOn(s.link, 'image');
      openEditor();
      await tick(PREVIEW_DEBOUNCE_MS + 60);
      expect(asked.length).toBe(1);
      expect(asked[0].el).toBe(svg);
      expect(asked[0].crop).toEqual(canvasCrop(ed()));
      const [, pic] = image.mock.calls[0];
      expect([pic.width, pic.height]).toEqual(fitSize([8 + 2 * pad(), 12 + 2 * pad()], [240, 320])); // portrait: the board fills the screen's height
      expect(pic.height).toBe(320);
      const seen = [];
      const rec = (e) => seen.push([e.type, +e.clientX.toFixed(6), +e.clientY.toFixed(6)]);
      svg.addEventListener('pointerdown', rec);
      for (const t of ['pointermove', 'pointerup']) window.addEventListener(t, rec);
      const at = (u, v) => [+(ctm.a * (-pad() + u * (8 + 2 * pad())) + ctm.e).toFixed(6), +(ctm.d * (-pad() + v * (12 + 2 * pad())) + ctm.f).toFixed(6)];
      try {
        // the picture's corner (0, 0) and far corner (1, 1): the crop's corners on screen; the board's corner (pad / size) at 100, 50
        board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'down', x: 0, y: 0 });
        board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'move', x: 1, y: 1, pts: [[pad() / (8 + 2 * pad()), pad() / (12 + 2 * pad())], [1, 1]] });
        board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'up', x: 1, y: 1, pts: [], final: true });
        expect(seen).toEqual([['pointerdown', ...at(0, 0)], ['pointermove', 100, 50], ['pointermove', ...at(1, 1)], ['pointerup', ...at(1, 1)]]);
        // the user zooms in and pans: the same board point follows the board on screen
        ctm = { a: 40, b: 0, c: 0, d: 40, e: -60, f: 10 };
        seen.length = 0;
        board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'down', x: 0.5, y: 0.5 });
        board.event({ id: CANVAS_IMAGE_ID, kind: 'stroke', phase: 'up', x: 0.5, y: 0.5, pts: [], final: true });
        expect(seen).toEqual([['pointerdown', 40 * 4 - 60, 40 * 6 + 10], ['pointerup', 40 * 4 - 60, 40 * 6 + 10]]); // the board's centre (4, 6)
      } finally {
        svg.removeEventListener('pointerdown', rec);
        for (const t of ['pointermove', 'pointerup']) window.removeEventListener(t, rec);
      }
      // the next picture is of the crop again (the view moved, the crop is the board's: the same model rectangle)
      document.dispatchEvent(new CustomEvent('editorCommit'));
      await tick(PREVIEW_DEBOUNCE_MS + 60);
      expect(asked.at(-1).crop).toEqual(asked[0].crop);
    });
  });
});

/** The client's throttle (main/esp-panel.js CHANGE_THROTTLE_MS) and a margin. */
const CHANGE_WAIT = 160;

describe('the generator walks only what it maps', () => {
  it('a choice\'s buttons are its options, not controls of their own', () => {
    const keys = controlsIn($('brickBrushProfileRow')).map((c) => c.key);
    expect(keys).toEqual(['brickBrushProfileToggle']);
  });
});
