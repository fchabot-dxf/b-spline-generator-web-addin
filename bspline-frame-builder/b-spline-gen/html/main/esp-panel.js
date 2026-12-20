/**
 * main/esp-panel.js -- the "ESP Panel" (Fred's ESP32-S3 2.8" touch board, 240 x 320) as a second screen. The API is
 * fixed and lives in esp32-lab (panel/INTEGRATING.md, panel/SPEC.md); its two client files are vendored unchanged in
 * main/esp-panel-vendor/. This module is the app's side: the PROFILE (data), the ADAPTER (the only code touching the
 * app) and the board's ROLE. Imported only once the Settings switch "Connect ESP panel" is on
 * (main/esp-panel-switch.js); off, nothing here loads, listens or renders.
 *
 * ROLES (ESP_PANEL_ROLES, per device; Fred: "anything that gets built needs to be reassignable"):
 *   preview  the 3D preview on the board: one image widget; after each on-screen render that changes the picture (the
 *            preview's loop only renders when something changed) and a short quiet time, one more frame is drawn and
 *            copied right after its render (the drawing buffer is readable then; the renderer is not changed) and
 *            sent with link.image (one picture in flight, latest wins). A tap on the board: onPreviewTap (v1: nothing).
 *   palette  FOLLOW FOCUS: the sidebar section the user is in (the last one tapped / focused that is open, else the
 *            first open one), its controls GENERATED from the markup (main/esp-panel-items.js), one page per section
 *            (pushContext / release as the section changes). While the 2D editor is open (the full-screen modal: the
 *            place the user works), the EDITOR's pages instead (main/esp-panel-editor.js): Tools (the tab's tool buttons
 *            + Alt / Shift held), Tool options (the active tool's context-bar row), Layers (the feature list). Board
 *            values and taps go into the real controls with the events a hand causes, so the app's own handlers, undo and
 *            rebuild run exactly as for a hand.
 *            Every Palette page starts with a "Menu" row: the MENU (main/esp-panel-menu.js) browses the sidebar on the
 *            board (branches -> sections -> a section's controls, Back at each level); a section picked there is a touch
 *            on it (touchSection). A board value / tap is never taken for the user touching the sidebar (byBoard).
 *            A "Mine" page first while a pin is on the page now: the user's pinned controls (main/esp-panel-pins.js; the
 *            overrides' `pins`, set in Settings); with none, no Mine tab and its hint is a row of the Menu page.
 *   canvas   while the 2D editor is open, the editor's drawing canvas as a picture on the board (main/esp-panel-canvas.js:
 *            its SVG drawn fitted, again after each change, one picture in flight); a finger stroke on it is replayed as
 *            touch pointer events on the canvas, so the active tool draws exactly as for a hand. Editor closed: the preview.
 *   auto     phone-size screen (the app's own breakpoints, editor/breakpoints.js) -> preview, otherwise -> palette.
 * HIDE IN THE APP (main/esp-panel-hide.js ESP_HIDE_IN_APP, switches in the overrides' `hideInApp`, all off by default): a
 * page the board shows can be hidden in the app meanwhile (display only); back on unlink, link drop, role change, switch
 * off and ESP off (syncHide). The WHOLE sidebar is a page the Palette role always shows (its Menu reaches every section:
 * ESP_PANEL_ROLES `shows`), so it hides only while linked in that role; going hidden raises 'sidebar.hidden' (the board
 * opens on My controls / the Menu). The way back stays in the header: Settings (outside the sidebar) holds Disconnect and
 * the switch.
 * CONNECTING is the client's, the same in every app (esp32-lab fd8ccf1, panel/INTEGRATING.md step 4): the header holds its
 * compact connect button (link.connectButton, ESP_HEADER_CONNECT: the state dot and a word -- Connect / Connecting... /
 * Board / Retrying...; busy and taken read Connect, a tap takes it -- the full state in its tooltip, a click does what the state needs), Settings its full
 * control (link.connectControl, main/esp-panel-settings.js). Both are drawn by the client from its one link state; the
 * header button exists only while the session does (the Settings switch on), so off it is not in the page; on, it shows
 * only while the board is on (hideWhenAway). A user's Connect TAKES the board from another app (Fred 2026-12-20; the
 * client's notes go through the app's toast, core/toast.js); when another app takes it from us the state is 'taken' and
 * syncHide brings every page hidden in the app back (only 'linked' hides), the buttons say Connect again.
 * WHICH page shows WHEN is main/esp-panel-rules.js ESP_PANEL_RULES (one declared table, the user's picks in the
 * overrides, each rule for one role): this module raises the triggers (role.preview, editor.open / editor.closed, section.touch) and SHOW puts
 * the page a rule brings on the board; the tool-change rules become the editor pages' `front` (the client's own).
 */
import { mountPanelProfile } from './esp-panel-vendor/panelProfile.js';
import { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';
import { sectionKey, tabOfSection, SIDEBAR_TABS } from './sidebar-tabs.js';
import { sectionItems, readControl, writeControl, actControl, loadOverrides, releaseHeldModifiers, ESP_CONTROL_ACTION } from './esp-panel-items.js';
import { EDITOR_PAGES, editorPageItems, editorTabLabel, toolOptionsKey, activeToolKey, toolOptionControls, activeToolLabel } from './esp-panel-editor.js';
import { ESP_PANEL_RULES, rulesFor, ruleTarget, pageFor } from './esp-panel-rules.js';
import { getEditorTab } from './editor-tabs.js';
import { isEditorOpen } from '../core/history.js';
import { renderEspPanelSettings } from './esp-panel-settings.js';
import { showToast } from '../core/toast.js';
import { hideTargets, applyHideInApp } from './esp-panel-hide.js';
import { CANVAS_PAGE_ID, CANVAS_IMAGE_ID, CANVAS_ACTION, editorCanvasEl, svgPicture, fitSize, createStrokeReplay, canvasCrop } from './esp-panel-canvas.js';
import { MINE_PAGE_ID, MINE_TITLE, MINE_HEADER, MINE_HINT_ID, MINE_HINT, MINE_HAS, pinItems, pinsPresent, mineHintItem, controlKeyOf } from './esp-panel-pins.js';
import { MENU_PAGE_ID, MENU_ACTION, MENU_OPEN, MENU_IDS, menuTree, menuStart, menuItems, menuHeader, menuListValue, menuStep, withMenuRow } from './esp-panel-menu.js';
import { emojiText } from '../core/noto-emoji.js';

export const ESP_PANEL_APP = Object.freeze({ id: 'bspline-generator', name: 'B-spline', version: '1' });
export const ESP_PANEL_WS_URL = 'ws://esp32-lab.local:82/panel';
/** The client's connect options (link.connect / link.connectControl): it picks the way ('auto': Bluetooth on an https page,
 *  Wi-Fi on an http / file page); our board address; the control's title and our words for its buttons. */
export const ESP_PANEL_CONNECT = Object.freeze({
  via: 'auto',
  url: ESP_PANEL_WS_URL,
  title: 'ESP panel',
  labels: Object.freeze({ connect: 'Connect', stop: 'Stop', disconnect: 'Disconnect', takeOver: 'Take over', bluetooth: 'Connect (Bluetooth)', linked: 'Board' }),
});
/** The header's connect button, declared: the client's compact one (link.connectButton) in a slot made before Settings
 *  (the header's last button) while the session runs; size / look are the client's (small | medium | large, outline |
 *  soft | filled | plain), its box takes the header buttons' height and colours from bspline_gen_palette.html
 *  (.esp-header-connect). hideWhenAway: shown only while the board is on (the client's own look, never a hello), so the
 *  header is unchanged while the board is off; Settings' control has no hideWhenAway: the status is always there. */
export const ESP_HEADER_CONNECT = Object.freeze({
  id: 'espHeaderConnect',
  before: 'settings-btn',
  options: Object.freeze({ ...ESP_PANEL_CONNECT, size: 'small', look: 'outline', hideWhenAway: true }),
});
export const ESP_PANEL_ROLE_KEY = 'bspline.espPanel.role';
/** DECLARED: the board's roles. `start`: the trigger fired when the role comes into force; `watch`: the role follows the
 *  sidebar and the 2D editor (its triggers are read in ESP_PANEL_RULES by the role: `role`); `shows`: pages of
 *  main/esp-panel-hide.js the role puts within the board's reach whatever it shows now (Palette: its Menu browses the
 *  whole sidebar). Auto resolves to another. */
export const ESP_PANEL_ROLES = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Auto', title: 'Phone-size screen: Preview; otherwise: Palette' }),
  Object.freeze({ id: 'preview', label: 'Preview', title: 'The board shows the 3D preview', start: 'role.preview' }),
  Object.freeze({ id: 'palette', label: 'Palette', title: 'The board shows the sidebar section you are in', watch: true, shows: Object.freeze(['sidebar']) }),
  Object.freeze({ id: 'canvas', label: 'Canvas', title: 'While the 2D editor is open the board shows its canvas (draw on it with a finger); otherwise the 3D preview', watch: true }),
]);
/** "Phone-size": the app shell's own phone layouts (the drawer), the same queries the sidebar and resizer use. */
export const ESP_PANEL_PHONE_QUERY = `${MOBILE_QUERY}, ${LANDSCAPE_PHONE_QUERY}`;
/** The board's SKIN (esp32-lab SPEC 5.3): this app's look, read from what the app really paints (measured in the live
 *  app, 2026-12-19: three blues are declared, the one on an active button is --cad-accent-blue #0696d7; the sidebar's
 *  number / select frames are .cad-stepper: 2 px corners, a 1 px #ddd outline on #eee; section headers are bold
 *  capitals, control labels are not). Real elements first, variables where they are what is painted. */
const ACTIVE_BUTTON = '.cad-btn.active';
export const ESP_PANEL_SKIN = Object.freeze({
  bg: { from: '.cad-sidebar', prop: 'background-color' },
  panel: '--cad-bg-standard',
  raised: { from: '.cad-sidebar .cad-stepper', prop: 'background-color' },
  header: { from: '.cad-navbar', prop: 'background-color' },
  headerInk: '--cad-text-main',
  text: { from: '.cad-sidebar', prop: 'color' },
  dim: '--cad-text-muted',
  // the accent painted on a chosen button; none on the page right now: the variable those buttons use
  accent: () => (document.querySelector(ACTIVE_BUTTON) ? { from: ACTIVE_BUTTON, prop: 'background-color' } : '--cad-accent-blue'),
  onAccent: () => (document.querySelector(ACTIVE_BUTTON) ? { from: ACTIVE_BUTTON, prop: 'color' } : '#ffffff'), // the app writes white on it
  border: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-color' },
  good: '--cad-accent-green',
  warn: '#ffb300',                   // the app's warning ink (the stale-build mark); no variable holds it
  danger: '--cad-accent-red',
  radius: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-left-radius' },
  borderWidth: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-width' },
  density: 'normal',                 // phone first: the board is touched
  labelCase: { from: '.cad-sidebar .cad-label', prop: 'text-transform' },
  labelWeight: { from: '.cad-sidebar .cad-label', prop: 'font-weight' },
  buttons: 'filled',                 // .cad-btn: a filled face with an outline (borderWidth)
  active: 'fill',                    // .cad-btn.active / a registry tool: filled with the accent, white ink
  tabs: 'underline',
});
/** A section's page takes that section's own header tint (main/section-themes.js writes it on the section). */
export const sectionSkin = (key) => ({
  header: { from: `.cad-sidebar .panel.${key} > .panel-header`, prop: 'background-color' },
  headerInk: { from: `.cad-sidebar .panel.${key} > .panel-header`, prop: 'color' },
});
export const PREVIEW_IMAGE_ID = 'preview3d';
export const PREVIEW_PAGE_ID = 'esp.preview';
export const SECTION_PAGE_ID = 'esp.section';
/** The editor context's own state keys (its partial adapter answers them): the tool (a change brings a page forward,
 *  ESP_PANEL_RULES 'tool.change'), whether it has settings, the words an empty Tool options page shows. */
export const EDITOR_TOOL_STATE = 'esp.editor.tool';
export const EDITOR_HAS_OPTIONS = 'esp.editor.hasOptions';
export const EDITOR_NO_OPTIONS = 'esp.editor.noOptions';
/** A tool-change rule's `when` as a client condition. */
const RULE_WHEN = Object.freeze({ hasOptions: EDITOR_HAS_OPTIONS, noOptions: Object.freeze({ not: EDITOR_HAS_OPTIONS }) });
/** The editor's DOM events after which the board looks again (a tool, a tab, the selection, the layers changed). */
const EDITOR_EVENTS = Object.freeze(['editorModeChanged', 'editorTabChanged', 'editorSelectionChanged', 'editorLayersChanged', 'editorCommit']);
const EDITOR_MODAL_ID = 'svgEditorModal';
export const PREVIEW_DEBOUNCE_MS = 250;   // quiet time after the last render before a picture is taken
export const CHANGE_THROTTLE_MS = 100;    // the board's values follow the page at most this often
export const VALUE_POLL_MS = 1000;        // values written by code (undo, a load) fire no event: looked at this often while linked
const PREVIEW_BACKGROUND = '#ffffff';     // the preview's own clear colour (core/preview/index.js setClearColor)

const readRole = (storage) => { try { const r = storage?.getItem(ESP_PANEL_ROLE_KEY); return ESP_PANEL_ROLES.some((x) => x.id === r) ? r : 'auto'; } catch (_) { return 'auto'; } };
const writeRole = (storage, r) => { try { storage?.setItem(ESP_PANEL_ROLE_KEY, r); } catch (_) { /* not remembered */ } };

/** The role in force: 'preview' | 'palette' | 'canvas'. Auto asks the app's phone breakpoints. */
export function resolveEspPanelRole(role, matchMedia = globalThis.matchMedia) {
  if (role !== 'auto' && ESP_PANEL_ROLES.some((r) => r.id === role)) return role;
  let phone = false;
  try { phone = !!matchMedia?.(ESP_PANEL_PHONE_QUERY)?.matches; } catch (_) { phone = false; }
  return phone ? 'preview' : 'palette';
}

/** The hook for a tap on the board's preview picture: ev.x, ev.y in 0..1 of the image BOX (the picture is fitted
 *  inside it, centred). v1 does nothing with it. */
export function onPreviewTap(ev) { void ev; }

/** A source canvas fitted (whole, centred) into a w x h canvas on the preview's background. */
export function drawFitted(target, src, [w, h]) {
  target.width = w; target.height = h;
  const g = target.getContext('2d');
  if (!g) return target;
  g.fillStyle = PREVIEW_BACKGROUND;
  g.fillRect(0, 0, w, h);
  const sw = src.width || 1, sh = src.height || 1, k = Math.min(w / sw, h / sh);
  g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  return target;
}

let S = null;

/** The header's connect button (ESP_HEADER_CONNECT): a slot before Settings holding the client's link.connectButton; null
 *  when the page has no header. remove() takes both out. */
function mountHeaderConnect(link, doc) {
  const before = doc.getElementById(ESP_HEADER_CONNECT.before);
  if (!before?.parentElement) return null;
  doc.getElementById(ESP_HEADER_CONNECT.id)?.remove();
  const slot = doc.createElement('span');
  slot.id = ESP_HEADER_CONNECT.id;
  slot.className = 'esp-header-connect';
  before.parentElement.insertBefore(slot, before);
  const button = link.connectButton(slot, ESP_HEADER_CONNECT.options);
  return { remove() { button.remove(); slot.remove(); } };
}

/** Turn the integration on (the Settings switch). Idempotent: a second call only redraws the settings. */
export function startEspPanel({ preview = null, container = null, doc = document, win = window, storage = win.localStorage, mount = mountPanelProfile, capture = svgPicture } = {}) {
  if (S) { S.renderSettings(); return S; }
  S = createSession({ preview, container, doc, win, storage, mount, capture });
  return S;
}

/** Turn it off: the link closes, every listener and the preview hook go, the settings box empties. */
export function stopEspPanel() {
  const s = S;
  S = null;
  s?.stop();
}

export const espPanelSession = () => S;

function createSession({ preview, container, doc, win, storage, mount, capture }) {
  let status = { state: 'off', message: '' };
  let role = readRole(storage);
  let mode = null;          // the role in force
  let view = null;          // what the board shows now: 'preview' | 'section' | 'editor' | null
  let ctx = null;           // the pushed context (preview page, the focused section's page, or the editor's pages)
  let focus = null;         // the focused section key (palette)
  let link = null;
  let settings = null;      // the Settings box (main/esp-panel-settings.js), when there is one
  let headerConnect = null; // the header's connect button (ESP_HEADER_CONNECT), when the page has the header
  let changed = null;       // the client's "look again" (set by its subscribe)
  let ovCache = null;       // the overrides, read once per change (overridesChanged)
  let menu = menuStart();   // the Menu page's place (main/esp-panel-menu.js): open, level, branch, section
  let viewFront = null;     // the page the view last brought to the front (the Menu gives it back on close)
  let live = true;          // false once stopped
  const ov = () => ovCache || (ovCache = loadOverrides(storage));
  const nudge = () => changed?.();
  const offs = [];          // undo every listener this session added
  const on = (target, type, fn, opts) => { target?.addEventListener(type, fn, opts); offs.push(() => target?.removeEventListener(type, fn, opts)); };

  // ---- the adapter: the only code touching the app ----
  /** The session's own state keys (the Menu's), else a control's value. */
  const sessionGet = (key) => {
    if (key === MENU_OPEN) return menu.open;
    if (key === MINE_HINT_ID) return MINE_HINT;
    if (key === MINE_HAS) return pinsPresent(ov().pins, doc);
    const v = menuListValue(key, menu, menuTree(topPanels()), titleOf, focus);
    return v !== undefined ? v : readControl(key, doc);
  };
  /** DECLARED: what each item action does (the items carry the action name). */
  const RUN = Object.freeze({
    'preview.tap': (ev) => onPreviewTap(ev),
    [ESP_CONTROL_ACTION]: (ev) => actControl(controlKeyOf(ev.id), ev, doc), // a pinned item's id names its control
    [MENU_ACTION]: (ev) => onMenu(ev),
    [CANVAS_ACTION]: (ev) => strokes.onEvent(ev),
  });
  // a board value / tap moves a real control with the events a hand causes; those are not the user touching the sidebar
  let fromBoard = 0;
  const byBoard = (fn) => { fromBoard++; try { fn(); } finally { fromBoard--; } };
  const adapter = {
    get: sessionGet,
    set: (key, value, ev) => byBoard(() => writeControl(key, value, ev, doc)),
    run: (action, ev) => byBoard(() => RUN[action]?.(ev)),
    subscribe(onChangeOnly) {
      let timer = 0;
      const onChange = () => { onChangeOnly(); headersLook(); syncHide(); };
      const soon = () => { if (!timer) timer = win.setTimeout(() => { timer = 0; onChange(); }, CHANGE_THROTTLE_MS); };
      changed = soon;
      doc.addEventListener('input', soon, true);
      doc.addEventListener('change', soon, true);
      const poll = win.setInterval(() => { if (link?.state === 'linked') onChange(); }, VALUE_POLL_MS);
      return () => { changed = null; doc.removeEventListener('input', soon, true); doc.removeEventListener('change', soon, true); win.clearInterval(poll); win.clearTimeout(timer); };
    },
  };

  // the Canvas role's board crop (model units, main/esp-panel-canvas.js canvasCrop): the picture's, which the finger maps through
  let shownCrop = null;
  const cropNow = () => canvasCrop(win.svgEditor);
  const strokes = createStrokeReplay(() => editorCanvasEl(doc), { doc, win, crop: () => shownCrop || cropNow() }); // the Canvas role's board finger
  const onStatus = (s) => {
    const was = status.state;
    status = { state: s.state ?? status.state, message: s.message ?? '', transport: s.transport ?? null };
    if (status.state === 'linked' && was !== 'linked') ON_LINKED[view]?.();
    if (status.state !== 'linked') { releaseHeldModifiers(); strokes.cancel(); } // the board can no longer let go of a held Alt / Shift or a finger
    syncHide(); // (Settings' and the header's connect controls are redrawn by the client itself on each state)
  };

  // the client's notes ("Board connected", "Took the board from X", "X took the board") go through the app's own toast
  link = mount({ app: ESP_PANEL_APP, skin: ESP_PANEL_SKIN, themeWatch: false, panels: [] }, adapter, { storage, onStatus, toast: (text) => showToast(text) });
  // nothing moves to the board unless the user chose it (espPanel.js): turning this on with a role is that choice; the
  // pages carry no on-screen element, so nothing on screen is hidden
  for (const id of [PREVIEW_PAGE_ID, SECTION_PAGE_ID, MENU_PAGE_ID, MINE_PAGE_ID, CANVAS_PAGE_ID, ...EDITOR_PAGES.map((p) => p.id)]) if (link.placement?.(id) !== 'device') link.setPlacement?.(id, 'device');

  // ---- the preview page ----
  const cap = doc.createElement('canvas');
  let wantFrame = false, captureTimer = 0;
  function scheduleCapture() {
    win.clearTimeout(captureTimer);
    captureTimer = win.setTimeout(() => { wantFrame = true; preview?.requestRender?.(); }, PREVIEW_DEBOUNCE_MS);
  }
  function afterRender(src) {
    if (link.state !== 'linked') return;
    if (!wantFrame) { scheduleCapture(); return; } // the picture changed: wait for it to settle
    wantFrame = false;
    try {
      drawFitted(cap, src, link.imageSize(PREVIEW_IMAGE_ID) || [link.device?.screen?.w ?? 240, link.device?.screen?.h ?? 320]);
      link.image(PREVIEW_IMAGE_ID, cap);
    } catch (e) { console.warn('[esp-panel] preview capture failed', e); }
  }
  function showPreview() {
    if (view === 'preview') return;
    leaveView();
    view = 'preview';
    ctx = link.pushContext({ id: 'preview', panels: [{ id: PREVIEW_PAGE_ID, title: 'Preview', header: 'Preview', items: [{ type: 'image', id: PREVIEW_IMAGE_ID, fill: true, action: 'preview.tap' }] }] });
    preview?.setAfterRender?.(afterRender);
    scheduleCapture();
  }
  function stopPreview() {
    preview?.setAfterRender?.(null);
    win.clearTimeout(captureTimer);
    wantFrame = false;
  }
  // ---- the editor's canvas page (Canvas role): its picture after each change, a board stroke as a hand's pointer ----
  const canvasCap = doc.createElement('canvas');
  let canvasTimer = 0, canvasBusy = false, canvasAgain = false, canvasMo = null, canvasOffs = [];
  function scheduleCanvas() {
    win.clearTimeout(canvasTimer);
    canvasTimer = win.setTimeout(sendCanvas, PREVIEW_DEBOUNCE_MS);
  }
  /** One picture of the canvas to the board (one capture at a time; the client sends one picture at a time, latest wins). */
  async function sendCanvas() {
    if (view !== 'canvas' || link.state !== 'linked') return;
    if (canvasBusy) { canvasAgain = true; return; }
    canvasBusy = true;
    try {
      const box = link.imageSize(CANVAS_IMAGE_ID) || [link.device?.screen?.w ?? 240, link.device?.screen?.h ?? 320];
      const crop = cropNow(); // the board's rectangle (+ margin), wherever the user zoomed / panned the editor
      const pic = await capture(editorCanvasEl(doc), crop, box);
      if (pic && view === 'canvas' && link.state === 'linked') {
        drawFitted(canvasCap, pic, fitSize([pic.width, pic.height], box)); // the crop's own shape: a board position is a crop position
        link.image(CANVAS_IMAGE_ID, canvasCap);
        shownCrop = crop;
      }
    } catch (e) { console.warn('[esp-panel] canvas capture failed', e); }
    finally {
      canvasBusy = false;
      if (canvasAgain) { canvasAgain = false; scheduleCanvas(); }
    }
  }
  function showCanvas() {
    if (view === 'canvas') return;
    leaveView();
    view = 'canvas';
    ctx = link.pushContext({ id: 'canvas', panels: [{ id: CANVAS_PAGE_ID, title: 'Canvas', header: () => `${editorTabLabel(getEditorTab())} canvas`.slice(0, 40),
      items: [{ type: 'image', id: CANVAS_IMAGE_ID, fill: true, draw: true, ink: true, action: CANVAS_ACTION }] }] });
    // a picture after every change of the drawing (its markup), a tab / tool / layer change, and the strokes' own
    const box = doc.getElementById('editorSVGContainer');
    if (box && typeof MutationObserver === 'function') { canvasMo = new MutationObserver(scheduleCanvas); canvasMo.observe(box, { subtree: true, childList: true, attributes: true, characterData: true }); }
    for (const type of EDITOR_EVENTS) { doc.addEventListener(type, scheduleCanvas); canvasOffs.push(() => doc.removeEventListener(type, scheduleCanvas)); }
    scheduleCanvas();
  }
  function stopCanvas() {
    strokes.cancel();
    shownCrop = null;
    canvasMo?.disconnect(); canvasMo = null;
    for (const off of canvasOffs) off();
    canvasOffs = [];
    win.clearTimeout(canvasTimer);
    canvasAgain = false;
  }
  /** DECLARED: what a view does when the board links (its first picture), and when it leaves the board. */
  const ON_LINKED = Object.freeze({ preview: () => scheduleCapture(), canvas: () => scheduleCanvas() });
  const ON_LEAVE = Object.freeze({ preview: () => stopPreview(), canvas: () => stopCanvas() });

  /** What the board shows goes: its context released, a held modifier let go. */
  function leaveView() {
    ON_LEAVE[view]?.();
    ctx?.release();
    ctx = null;
    focus = null;
    view = null;
    releaseHeldModifiers();
  }

  // ---- a sidebar section's page ----
  const sidebar = () => doc.querySelector('.cad-sidebar');
  const TOP = '.sidebar-branch-body, #sidebarPinned, .cad-sidebar-sections, .sidebar-group';
  const topPanels = () => [...doc.querySelectorAll('.cad-sidebar .panel')].filter((p) => sectionKey(p.classList) && p.parentElement?.matches(TOP));
  const panelOf = (key) => topPanels().find((p) => sectionKey(p.classList) === key) || null;
  const isOpen = (p) => {
    if (p.closest('.sidebar-branch-body[hidden]')) return false;
    const head = p.querySelector(':scope > .panel-header'), body = p.querySelector(':scope > .panel-body');
    return !(head?.classList.contains('collapsed') || body?.classList.contains('hidden'));
  };
  const firstOpen = () => topPanels().find(isOpen) || null;
  // a section's header words (its pin and other buttons left out, the leading glyph too); a section with no header (the
  // Features stack) takes its branch's label (SIDEBAR_TABS)
  const titleOf = (p) => {
    const key = sectionKey(p.classList), h = p.querySelector(':scope > .panel-header');
    let t = '';
    if (h) { const c = h.cloneNode(true); c.querySelectorAll('button').forEach((b) => b.remove()); t = emojiText(c); }
    t = t.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
    return t || SIDEBAR_TABS.find((x) => x.id === tabOfSection(key))?.label || key.replace(/^panel-/, '');
  };
  /** The section `info.key` (none / not open: the first open one; `info.force`: picked on the board's Menu, folded or
   *  not) on the board. */
  function showSection(info = {}) {
    let key = info.key ?? null;
    if (!key || !panelOf(key) || !(info.force || isOpen(panelOf(key)))) { const f = firstOpen(); key = f ? sectionKey(f.classList) : null; }
    if (view === 'section' && key === focus && ctx) return;
    leaveView();
    view = 'section';
    focus = key;
    const p = key && panelOf(key);
    if (!p) { ctx = link.pushContext({ id: 'section:', panels: palettePanels([]) }); bringView(MINE_PAGE_ID); return; } // nothing open: My controls and the Menu
    const head = p.querySelector(':scope > .panel-header');
    ctx = link.pushContext({
      id: `section:${key}`,
      panels: palettePanels([{ id: SECTION_PAGE_ID, title: titleOf(p), header: titleOf(p), items: () => sectionItems(panelOf(key), key, ov()) }]),
      adapter: head ? { skin: () => sectionSkin(key) } : null, // the Features stack has no header: the app's own
    });
    bringView(SECTION_PAGE_ID);
  }

  // ---- the Palette role's own pages: My controls first, then the view's; each starts with a Menu row and steps aside
  // while the Menu is open ----
  const NOT_MENU = Object.freeze({ not: MENU_OPEN });
  // My controls only while a pin is on the page now (MINE_HAS); with no view page (nothing open) it stays, with its hint,
  // so the board is never left without a page
  const minePanel = (alone) => ({ id: MINE_PAGE_ID, title: MINE_TITLE, header: MINE_HEADER, items: () => pinItems(ov().pins, doc), when: alone ? undefined : MINE_HAS });
  /** My controls + a view's pages (their own keys kept: a `front` getter stays live) + the Menu page. */
  function palettePanels(viewPanels) {
    const out = [minePanel(!viewPanels.length), ...viewPanels].map((p) => {
      const q = Object.create(Object.getPrototypeOf(p), Object.getOwnPropertyDescriptors(p));
      const items = p.items;
      Object.defineProperty(q, 'items', { value: () => withMenuRow(p.id, typeof items === 'function' ? items() : items), enumerable: true });
      Object.defineProperty(q, 'when', { value: p.when ? { all: [NOT_MENU, p.when] } : NOT_MENU, enumerable: true });
      return q;
    });
    return [...out, menuPanel()];
  }
  const menuPanel = () => ({
    id: MENU_PAGE_ID, title: 'Menu', when: MENU_OPEN,
    header: () => menuHeader(menu, menuTree(topPanels()), titleOf).slice(0, 40),
    items: () => menuItems(menu, menuTree(topPanels()), (key) => { const p = panelOf(key); return p ? sectionItems(p, key, ov()) : []; },
      pinsPresent(ov().pins, doc) ? [] : [mineHintItem()]), // no pin on the page now: the hint is the Menu's row
  });
  /** The view's page to the front (not over an open Menu: it comes back when the Menu closes). */
  function bringView(id) {
    viewFront = id;
    if (!menu.open) link.showPage?.(id);
  }
  /** The Menu opened at its top (as its row's tap opens it). */
  const openMenu = () => onMenu({ id: `${MENU_IDS.row}${viewFront ?? ''}` });
  /** My controls to the front while a pin is on the page now (the Menu closed), else the Menu. */
  function showMine() {
    if (!pinsPresent(ov().pins, doc)) { openMenu(); return; }
    if (menu.open) { menu = menuStart(); link.refresh?.(); }
    link.showPage?.(MINE_PAGE_ID);
  }
  /** A board event on the Menu (a Menu row, Back, a branch or a section picked). */
  function onMenu(ev) {
    const was = menu.open;
    const { state, pick } = menuStep(menu, ev, menuTree(topPanels()));
    menu = state;
    if (pick) touchSection(pick, { force: true });
    if (menu.open && !was) link.showPage?.(MENU_PAGE_ID);
    else if (!menu.open && was && viewFront) link.showPage?.(viewFront);
    link.refresh?.(); // the Menu's header names its level
    syncHide();
  }

  // ---- the editor's pages ----
  const editorTool = (tab) => toolOptionsKey(tab) ?? activeToolKey(tab, doc);
  const editorGet = (key) => {
    const tab = getEditorTab();
    if (key === EDITOR_TOOL_STATE) return `${tab}|${editorTool(tab) ?? ''}`;
    if (key === EDITOR_HAS_OPTIONS) return toolOptionControls(tab, { doc }).length > 0;
    if (key === EDITOR_NO_OPTIONS) return 'This tool has no settings';
    return sessionGet(key);
  };
  /** A page's `front` from the tool-change rules that bring it (ESP_PANEL_RULES): the client brings it forward. */
  function frontOf(page) {
    const conds = rulesFor('tool.change', 'palette').filter((r) => ruleTarget(r, ov()) === page).map((r) => RULE_WHEN[r.when]).filter(Boolean);
    return conds.length ? { changes: EDITOR_TOOL_STATE, when: conds.length === 1 ? conds[0] : { any: conds } } : undefined;
  }
  const toolLabel = (tab) => activeToolLabel(tab, doc);
  const EDITOR_HEADERS = Object.freeze({ tools: (tab) => `${editorTabLabel(tab)} tools`, options: (tab) => `${toolLabel(tab)} options`, layers: () => 'Layers' });
  function editorItems(page) {
    const items = editorPageItems(page, getEditorTab(), ov(), doc);
    return items.length || page !== 'options' ? items : [{ type: 'text', id: EDITOR_NO_OPTIONS, bind: EDITOR_NO_OPTIONS }];
  }
  // a page header is read when a layout goes (the client): the editor's name the tab and the tool, so a new tab or tool
  // sends the layout again even when the items keep their ids (Pen -> Line: the same Stroke / Colour / Style)
  let headsWas = null;
  const headsNow = () => { const tab = getEditorTab(); return `${tab}|${toolLabel(tab)}`; };
  function headersLook() {
    if (view !== 'editor') return;
    const now = headsNow();
    if (now !== headsWas) { headsWas = now; link.refresh?.(); }
  }
  /** The editor's pages on the board, `page` in front. */
  function showEditor(page) {
    const id = EDITOR_PAGES.find((p) => p.page === page)?.id;
    if (id) bringView(id); // remembered: the next layout opens on it
    if (view === 'editor') return;
    leaveView();
    view = 'editor';
    ctx = link.pushContext({
      id: 'editor',
      panels: palettePanels(EDITOR_PAGES.map((p) => ({
        id: p.id, title: p.title,
        header: () => EDITOR_HEADERS[p.page](getEditorTab()).slice(0, 40),
        items: () => editorItems(p.page),
        get front() { return frontOf(p.page); },
      }))),
      adapter: { get: editorGet },
    });
    headsWas = headsNow();
    if (id) bringView(id);
  }

  /** How each page of main/esp-panel-rules.js ESP_PANEL_PAGES goes on the board. */
  const SHOW = Object.freeze({
    preview: () => showPreview(),
    section: (info) => showSection(info),
    tools: () => showEditor('tools'),
    options: () => showEditor('options'),
    layers: () => showEditor('layers'),
    canvas: () => showCanvas(),
    mine: () => showMine(),
    menu: () => { if (!menu.open) openMenu(); },
    none: () => {},
  });
  /** A trigger fired: the page its rule brings in the role in force (the user's pick, else the default). */
  const trigger = (name, info) => { SHOW[pageFor(name, ov(), mode)](info); syncHide(); };

  // ---- hide in the app what the board shows (main/esp-panel-hide.js: the switches are the user's, default off) ----
  /** DECLARED: the pages each view puts on the board (an open Menu shows only itself: its level 2 is that section). */
  const VIEW_PAGES = Object.freeze({
    section: () => (focus ? [{ page: 'section', key: focus }] : []),
    editor: () => [{ page: 'tools' }, { page: 'options' }],
    canvas: () => [{ page: 'canvas' }],
  });
  const rolePages = () => (ESP_PANEL_ROLES.find((r) => r.id === mode)?.shows ?? []).map((page) => ({ page }));
  const showingNow = () => [...rolePages(), ...(menu.open ? (menu.level === 2 && menu.key ? [{ page: 'section', key: menu.key }] : []) : VIEW_PAGES[view]?.() ?? [])];
  let hiddenWas = new Set(); // the pages hidden in the app now: a page that goes hidden raises its `trigger` once
  function syncHide() {
    if (!link) return;
    const on = live && link.state === 'linked';
    const targets = on ? hideTargets(showingNow(), ov().hideInApp, doc) : [];
    if (applyHideInApp(targets, doc)) preview?.fitToBoard?.(); // the view box changed size: the whole board in it again
    const was = hiddenWas;
    hiddenWas = new Set(targets.map((t) => t.page));
    for (const t of targets) if (t.trigger && !was.has(t.page)) trigger(t.trigger);
  }

  // the watching roles' watchers (Palette, Canvas): a touch in the sidebar, the editor opening / closing, its own changes
  function onSidebarTouch(e) {
    if (view === 'editor' || fromBoard) return;
    let panel = null;
    for (let n = e.target; n && n.nodeType === 1; n = n.parentElement) if (n.classList.contains('panel') && sectionKey(n.classList) && n.parentElement?.matches(TOP)) { panel = n; break; }
    if (!panel) return;
    const key = sectionKey(panel.classList);
    if (isOpen(panel)) touchSection(key);
    else if (key === focus) touchSection(null); // its header just folded it: the next open one
  }
  /** A touch on a section (in the sidebar, or picked on the board's Menu: `force`, folded or not): ESP_PANEL_RULES
   *  'section.touch'. While the board follows the editor, a section touch leaves it where it is (as in the sidebar). */
  function touchSection(key, { force = false } = {}) {
    if (view === 'editor') return;
    trigger('section.touch', { key, force });
  }
  let editorWas = null;
  function watchEditor() {
    const open = !!isEditorOpen();
    if (open === editorWas) return;
    editorWas = open;
    trigger(open ? 'editor.open' : 'editor.closed');
  }
  let paletteOffs = [];
  function startPalette() {
    const keep = (fn) => paletteOffs.push(fn);
    const sb = sidebar();
    for (const type of ['click', 'focusin']) { sb?.addEventListener(type, onSidebarTouch); keep(() => sb?.removeEventListener(type, onSidebarTouch)); } // bubbling: a header's own togglePanel (its inline onclick) has run first
    const modal = doc.getElementById(EDITOR_MODAL_ID);
    if (modal && typeof MutationObserver === 'function') { const mo = new MutationObserver(watchEditor); mo.observe(modal, { attributes: true, attributeFilter: ['style'] }); keep(() => mo.disconnect()); }
    for (const type of EDITOR_EVENTS) { doc.addEventListener(type, nudge); keep(() => doc.removeEventListener(type, nudge)); }
    for (const type of ['click', 'keyup']) { modal?.addEventListener(type, nudge); keep(() => modal?.removeEventListener(type, nudge)); } // after the tool's own handler
    editorWas = null;
    watchEditor();
  }
  function stopPalette() { for (const off of paletteOffs) off(); paletteOffs = []; editorWas = null; }

  // ---- the role in force ----
  function applyRole() {
    const next = resolveEspPanelRole(role, win.matchMedia?.bind(win));
    if (next === mode) return;
    stopPalette();
    leaveView();
    menu = menuStart();
    mode = next;
    const def = ESP_PANEL_ROLES.find((r) => r.id === mode);
    if (def.watch) startPalette();
    if (def.start) trigger(def.start);
    syncHide();
    settings?.redraw();
  }
  try {
    const mql = win.matchMedia?.(ESP_PANEL_PHONE_QUERY);
    if (mql?.addEventListener) on(mql, 'change', () => { if (role === 'auto') applyRole(); });
  } catch (_) { /* old engines: Auto is read when the role is set */ }

  const session = {
    get link() { return link; },
    get status() { return status; },
    get role() { return role; },
    get mode() { return mode; },
    get view() { return view; },
    get focus() { return focus; },
    get menu() { return { ...menu }; },
    roles: ESP_PANEL_ROLES,
    rules: ESP_PANEL_RULES,
    wsUrl: ESP_PANEL_WS_URL,
    setRole(r) { if (!ESP_PANEL_ROLES.some((x) => x.id === r)) return; role = r; writeRole(storage, r); applyRole(); },
    connectControl: (el) => link.connectControl(el, ESP_PANEL_CONNECT), // Settings: the client's full connect control
    connectBluetooth: () => link.connectBluetooth(),
    connectWifi: () => link.connectWebSocket(ESP_PANEL_WS_URL),
    disconnect: () => link.disconnect(),
    // refresh: a new label / kind changes no id, so the client sees no new shape
    overridesChanged: () => { ovCache = null; link.refresh?.(); link.update(); syncHide(); },
    sectionPanels: topPanels,
    titleOf,
    storage,
    doc,
    win,
    renderSettings: () => settings?.redraw(),
    stop() {
      live = false;
      stopPalette();
      leaveView();
      mode = null;
      if (applyHideInApp([], doc)) preview?.fitToBoard?.();
      for (const off of offs) off();
      settings?.remove();
      headerConnect?.remove(); // the controls first: the link's last 'off' then starts no board check (hideWhenAway)
      link.destroy();
    },
  };
  settings = container ? renderEspPanelSettings(container, session) : null;
  headerConnect = mountHeaderConnect(link, doc);
  applyRole();
  Promise.resolve(link.autoConnect?.()).catch((e) => console.warn('[esp-panel] autoConnect', e));
  return session;
}
