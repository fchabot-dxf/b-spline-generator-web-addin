/**
 * main/esp-panel.js -- the "ESP Panel" (Fred's ESP32-S3 2.8" touch board, 240 x 320) as a second screen. The API is
 * fixed and lives in esp32-lab (panel/INTEGRATING.md, panel/SPEC.md); its two client files are vendored unchanged in
 * main/esp-panel-vendor/. This module is the app's side: the PROFILE (data), the ADAPTER (the only code touching the
 * app) and the board's ROLE. Imported only once the Settings switch "Connect ESP panel" is on
 * (main/esp-panel-switch.js); off, nothing here loads, listens or renders.
 *
 * ROLES (ESP_PANEL_ROLES, per device; Fred: "anything that gets built needs to be reassignable"):
 *   preview  the 3D preview on the board: the board DRAWS THE PIECE ITSELF (esp32-lab 'model' widget, Palette 0.59+,
 *            SPEC 4.9 / 5.2) and a thin zoom row under it. The geometry the preview already built (core/preview
 *            TerrainPreview.boardMesh, core/preview/board-mesh.js: the terrain + the frame's meshes, in the board's
 *            frame) goes with link.model once, then again only after the preview's geometry changes (its own hook,
 *            setOnGeometry: the end of update() and refreshFrame()) and a short quiet time -- never for a pose or a new
 *            layout (the board keeps its mesh), keyed by its content (boardMeshKey, Palette 0.65: a piece the board kept
 *            over a reload, an app switch or a dropped link shows at once, nothing sent), in one colour (boardColour:
 *            the paint covering the most of its top, else the terrain's) -- on a Palette 0.67 board (BOARD_FW_FEATURES
 *            faceColours) in FULL COLOUR instead: a colour a triangle as the 3D draws it (board-mesh.js
 *            boardFaceColours, sent as the client's colors + faceColor, in the key too), so a paint change sends the
 *            piece again. On a Palette 0.72+ board (fineInput) the piece is the FINE input the client cuts its
 *            zoom levels from (boardMeshSteps: the draped triangles refined where a colour edge crosses them, up to
 *            board-mesh.js BOARD_FINE), built BOARD_FINE_SLICE_MS at a time in the background. The board turns it under one finger and zooms / pans with two, by
 *            itself; its 'pose' events are kept for the session (BOARD_START_POSE to start: the piece standing, a
 *            slight 3/4 turn), so Zoom + / - (10 % steps) and Reset (the start pose) build on it through link.set. On a
 *            0.67 board (holdReset) no zoom row: two fingers zoom and a still hold resets ON THE BOARD to the layout
 *            item's pose, so the item carries BOARD_START_POSE and the pose now rides in the client's values. The
 *            app's on-screen camera never follows the board, so the on-screen view may leave the site
 *            (main/esp-panel-hide.js 'view').
 *   palette  THE MENU (main/esp-panel-menu.js, Fred 2026-12-20): the board opens on its HOME -- Home's actions (Generate,
 *            Undo, Redo: the user's `home` list), My controls (while a pin is on the page), the sidebar's branches, the
 *            3D view -- and walks one tree: branch -> its sections -> a section's controls (GENERATED from the markup,
 *            main/esp-panel-items.js), Back one level up, every chain ending at the home. ONE page (the client's own
 *            navigation: its header and items follow the place), so no tab strip outside the editor. Sidebar touches do
 *            not drive it by default (ESP_PANEL_RULES sectionTouch -> none; switched on, a touched section opens INSIDE
 *            the tree). While the 2D editor is open (the full-screen modal: the place the user works), the EDITOR's pages
 *            instead (main/esp-panel-editor.js): Tools (the tab's tool buttons + Alt / Shift held), Tool options (the
 *            active tool's context-bar row), Layers (the feature list), My controls first while a pin is on the page; the
 *            menu's place is remembered, and closing the editor returns there. Board values and taps go into the real
 *            controls with the events a hand causes, so the app's own handlers, undo and rebuild run exactly as for a
 *            hand; a board value / tap is never taken for the user touching the sidebar (byBoard).
 *   canvas   while the 2D editor is open, the editor's drawing canvas as a picture on the board (main/esp-panel-canvas.js:
 *            its SVG drawn fitted, again after each change, one picture in flight); a finger stroke on it is replayed as
 *            touch pointer events on the canvas, so the active tool draws exactly as for a hand. Editor closed: the preview.
 *   auto     phone-size screen (the app's own breakpoints, editor/breakpoints.js) -> preview, otherwise -> palette.
 *   types    the CONTENT TYPES (main/esp-panel-content.js, Fred 2026-12-21): Settings' mode tiles and boxes; each role
 *            stands for a set of types (ESP_PANEL_ROLES `types`), any other set is this role, its set per device. One
 *            page per type on the board (TYPE_PANELS): several = the board's own tab strip, in ESP_CONTENT_TYPES order;
 *            one alone = the whole board (no strip, a picture `fill`). Panels = the menu (no Home, no 3D view; the 2D
 *            editor's settings panel while it is open), Tools (the tab's tools + the tool's settings row) and Canvas only
 *            while the editor is open, Layers = the stack's list (main view: a tap opens that card; the editor: its own
 *            list), 3D view, Actions (main/esp-panel-menu.js ESP_ACTIONS). The editor opening brings the Tools tab.
 * HIDE IN THE APP (main/esp-panel-hide.js ESP_HIDE_IN_APP, switches in the overrides' `hideInApp`; off by default except the whole sidebar, Fred 2026-12-20): a
 * page the board shows can be hidden in the app meanwhile (display only); back on unlink, link drop, role change, switch
 * off and ESP off (syncHide). The WHOLE sidebar is a page the Palette role always shows (its menu reaches every section:
 * ESP_PANEL_ROLES `shows`), so it hides only while linked in that role; going hidden raises 'sidebar.hidden' (the board
 * opens on My controls / the menu's home). The way back stays in the header: Settings (outside the sidebar) holds Disconnect and
 * the switch.
 * CONNECTING is the client's, the same in every app (esp32-lab 7a1ed27, panel/INTEGRATING.md step 4): the header holds its
 * compact connect button (link.connectButton, ESP_HEADER_CONNECT: the state dot and a word -- Connect / Connecting... /
 * Board / Retrying...; busy and taken read Connect -- the full state in its tooltip; a click opens the client's BOARD MENU,
 * esp32-lab 4ec9221: the state, the action it needs (a Connect there takes it), the shared tab's settings, "More settings..."), Settings its full
 * control (link.connectControl, main/esp-panel-settings.js). Both are drawn by the client from its one link state; the
 * header button exists only while the session does (the Settings switch on), so off it is not in the page; on, it shows
 * only while the board is on (hideWhenAway). A user's Connect TAKES the board from another app (Fred 2026-12-20; the
 * client's notes go through the app's toast, core/toast.js, their kind mapped by ESP_TOAST_TYPES); when another app takes it from us the state is 'taken' and
 * syncHide brings every page hidden in the app back (only 'linked' hides), the buttons say Connect again.
 * THE SHARED ESP TAB (owner 2026-12-22, "Ok move to shared setting"; esp32-lab 1a0f0b2 link.boardSettings, the tab every
 * app using the ESP panel shows the same way): Settings' top is the client's tab -- the connect control, the mode tiles,
 * per type "On the board" / "Off the app", "Swap with" (the ALTERNATE, owner 2026-12-21: two layouts flipped quickly) and
 * what the board's BOOT / PWR keys do (wired by the client through link.keys; ESP_TAB_KEYS the default: BOOT = swap, PWR
 * nothing; a key on swap with no alternate keeps the board's own job). ONE SOURCE OF TRUTH: what is on the board and
 * hidden in the app stays in OUR keys (the role, the board set, the hide-in-app switches, which Advanced writes too); the
 * tab's onChange writes them (onTab), and a change made outside the tab is handed to it with tab.set (syncTab: its boxes,
 * a 'mixed' type as its partOff). The swap keeps our main side EXACTLY: the tab's snapshot() is our set (setNow: the
 * role, the board set, the content types' switches as stored) and comes back on the way back (applySet), as a Custom
 * alternate's does on the way out. The alternate, the swap's side and the key choices live only in the tab's store (the
 * client's own; we never write it); our old alternate key is handed to the tab once (carryOver). The header's swap button
 * (ESP_HEADER_SWAP, linked + an alternate) and the board menu's Swap row (main/esp-panel-menu.js MENU_ROOT_ROWS) call
 * the tab's swap(), as BOOT does.
 * WHICH page shows WHEN is main/esp-panel-rules.js ESP_PANEL_RULES (one declared table, the user's picks in the
 * overrides, each rule for one role): this module raises the triggers (role.preview, editor.open / editor.closed, section.touch, sidebar.hidden) and SHOW puts
 * the page a rule brings on the board; the tool-change rules become the editor pages' `front` (the client's own).
 */
import { mountPanelProfile } from './esp-panel-vendor/panelProfile.js';
import { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';
import { sectionKey, tabOfSection, SIDEBAR_TABS } from './sidebar-tabs.js';
import { sectionItems, readControl, writeControl, actControl, loadOverrides, saveOverrides, setHideInApp, releaseHeldModifiers, askText, ESP_CONTROL_ACTION, controlsIn, itemsOf } from './esp-panel-items.js';
import { EDITOR_PAGES, editorPageItems, editorTabLabel, toolOptionsKey, activeToolKey, toolOptionControls, activeToolLabel } from './esp-panel-editor.js';
import { ESP_PANEL_RULES, rulesFor, ruleTarget, pageFor } from './esp-panel-rules.js';
import { getEditorTab } from './editor-tabs.js';
import { isEditorOpen } from '../core/history.js';
import { renderEspPanelSettings } from './esp-panel-settings.js';
import { showToast } from '../core/toast.js';
import { hideTargets, applyHideInApp } from './esp-panel-hide.js';
import { CANVAS_PAGE_ID, CANVAS_IMAGE_ID, CANVAS_ACTION, editorCanvasEl, svgPicture, fitSize, createStrokeReplay, canvasCrop } from './esp-panel-canvas.js';
import { MINE_PAGE_ID, MINE_TITLE, MINE_HEADER, MINE_HINT_ID, MINE_HINT, MINE_HAS, pinItems, pinsPresent, mineHintItem, controlKeyOf } from './esp-panel-pins.js';
import { MENU_PAGE_ID, MENU_ACTION, menuTree, menuStart, sectionPlace, menuItems, menuHeader, menuListValue, menuStep, menuBack, MENU_DEEP, homeItems, runHome, homeValue, HOME_ACTION, actionIds, allActionIds } from './esp-panel-menu.js';
import { ESP_CONTENT_TYPES, ESP_MODES, ESP_DEFAULT_MODE, ESP_PANEL_BOARD_KEY, readBoardTypes, writeBoardTypes, orderTypes, sameTypes, contentState, siteSwitches, modeBoxes,
  ESP_TAB_KEYS, ESP_SWAP_SET, ESP_PANEL_ALT_KEY, tabTypes, tabBoxes, readAlternate, carryAlternate, windowLayout, espWindow, ESP_WINDOW_SIZES } from './esp-panel-content.js';
import { uiIconEl } from '../core/icons.js';
import { stackListRows, openStackRowInEditor, openStackKey } from './layer-stack.js';
import { EDITOR_TABS } from './editor-tabs.js';
import { emojiText } from '../core/noto-emoji.js';
import { boardMeshKey, runStepsSliced } from '../core/preview/board-mesh.js';
import { terrainPointHeight } from '../core/engine/rebuild.js';

export const ESP_PANEL_APP = Object.freeze({ id: 'bspline-generator', name: 'B-spline', version: '1' });
export const ESP_PANEL_WS_URL = 'ws://esp32-lab.local:82/panel';
/** The words asking for the board's cloud code (esp32-lab SPEC 8.4: the 6 digits on the board's waiting screen). */
export const ESP_CLOUD_CODE_PROMPT = 'Cloud code shown on the board (6 digits):';
/** The client's connect options (link.connect / link.connectControl): it picks the way ('auto', esp32-lab 5fbbcab: an
 *  allowed board on the USB cable first, no chooser -- Fred: "Usb first, Wifi then blutooth"; then Wi-Fi on an http / file
 *  page; on an https page the cloud once the site is paired or with no Bluetooth (the iPad), else Bluetooth: Palette
 *  0.64; from 0.77 a Bluetooth link hands itself over to the cloud when the board is on it, esp32-lab d8e3233); our board address; the control's title and our words for its buttons; `askCode`: the cloud code asked the way
 *  the app asks for every text the board needs (esp-panel-items.js askText). */
export const ESP_PANEL_CONNECT = Object.freeze({
  via: 'auto',
  url: ESP_PANEL_WS_URL,
  title: 'ESP panel',
  askCode: () => askText(ESP_CLOUD_CODE_PROMPT),
  labels: Object.freeze({ connect: 'Connect', stop: 'Stop', disconnect: 'Disconnect', takeOver: 'Take over', bluetooth: 'Connect (Bluetooth)', usb: 'Connect (USB)', linked: 'Board' }), // usb: the client's USB button (esp32-lab cc034d5, Palette 0.80; Fred: "je veux android usb"), where the browser reaches USB
});
/** The header's connect button, declared: the client's compact one (link.connectButton) in a slot made before Settings
 *  (the header's last button) while the session runs; size / look are the client's (small | medium | large, outline |
 *  soft | filled | plain), its box takes the header buttons' height and colours from bspline_gen_palette.html
 *  (.esp-header-connect). hideWhenAway: shown only while the board is on (the client's own look, never a hello), so the
 *  header is unchanged while the board is off; Settings' control has no hideWhenAway: the status is always there. On
 *  Fred's live https site the button never showed with the board on (2026-12-20): a quiet reconnect refused on load left
 *  the link retrying ('lost'), which the client always hid; esp32-lab 9bb1add shows it while a retrying link hears the
 *  board (an interim `hideWhenAway: false` here is reverted). */
export const ESP_HEADER_CONNECT = Object.freeze({
  id: 'espHeaderConnect',
  before: 'settings-btn',
  options: Object.freeze({ ...ESP_PANEL_CONNECT, size: 'small', look: 'outline', hideWhenAway: true }),
  // the client's own icon-only button (esp32-lab 7a1ed27 iconOnly: its board icon + the state dot, the word as tooltip and
  // accessible name) where the header is short of room: a portrait phone (the header's icon-only buttons, <= 600 px) and
  // the Fusion palette (body.fusion-mode, main.js onFusionDetected: ~1000 px of header buttons). Either one is enough; the
  // button is made again when one changes. The slot then carries data-icon-only (its CSS square).
  iconOnly: Object.freeze({ query: '(max-width: 600px)', bodyClass: 'fusion-mode' }),
  // THE BOARD MENU (esp32-lab 4ec9221, owner 2026-12-22 "can the setting for the board be in the button"): a click on the
  // button opens the client's menu -- the link's state and the action it needs, then the board's settings: the SAME state
  // as Settings' shared ESP tab (link.boardSettings, mountTab: our modes, boxes, swap and keys; a change in one shows in
  // the other), so no option here. Its "More settings..." line (the client's `more`) opens Settings: a click on `open`,
  // the tab `tab` (main/settings-tabs.js SETTINGS_TABS: its strip button #settingsTab_<tab>), the row `row` brought into
  // view (the switch, the connect notes and Advanced). No spot passes the client's {menu: false} (the old one-action
  // button): this is the app's only connectButton; Settings holds the full connectControl.
  more: Object.freeze({ open: 'settings-btn', tab: 'devices', row: 'espPanelSection' }),
});
/** The Board menu's "More settings...": Settings opened on ESP_HEADER_CONNECT.more's tab, at its row. */
function openMoreSettings(doc) {
  const { open, tab, row } = ESP_HEADER_CONNECT.more;
  doc.getElementById(open)?.click();
  doc.getElementById(`settingsTab_${tab}`)?.click();
  doc.getElementById(row)?.scrollIntoView?.({ block: 'start' });
}
/** The header's SWAP button, declared (owner 2026-12-21: flip the board between two layouts quickly): made just before
 *  the connect button's slot (which stays right before Settings) while the session runs, SHOWN only while the board is linked AND an alternate
 *  is set; a tap = the swap (session.swap: exactly what that mode's tile does, or the set the last swap left). A header
 *  icon button like its neighbours (.cad-nav-btn: 32 px, 36 on a phone), icon only everywhere: `label` is its
 *  accessible name.
 *  `iconOnlyHides`: where the connect button is icon-only (ESP_HEADER_CONNECT.iconOnly: a portrait phone, the Fusion
 *  palette -- the header short of room) there is NO header swap button: the Board button stays, and the swap is the Board
 *  menu's own action (and BOOT). Owner 2026-12-23 "B" (asked: A both buttons, B Swap moves into the Board menu): an eighth
 *  36 px button left the project name 0 px wide at 390 px (measured 2026-12-21), and the swap taking the Board button's
 *  place (the 12-21 rule) hid the Board menu while it showed. Wider headers keep both. */
export const ESP_HEADER_SWAP = Object.freeze({
  id: 'espHeaderSwap',
  before: ESP_HEADER_CONNECT.id, // the connect slot: the order is [swap][connect][Settings]
  icon: 'esp-swap', // core/icons.js UI_ICONS (Lucide arrow-left-right)
  label: 'Swap board layout',
  title: 'Swap the board\'s layout: main <-> alternate (Settings > ESP panel)',
  iconOnlyHides: true,
});
/** The client's toast kinds (esp32-lab 7a1ed27: 'ok' a connect or a take, 'info' another app took the board, 'warn') ->
 *  core/toast.js types: losing the board is worth the orange one. */
export const ESP_TOAST_TYPES = Object.freeze({ ok: 'ok', info: 'warn', warn: 'warn' });
export const ESP_PANEL_ROLE_KEY = 'bspline.espPanel.role';
/** DECLARED: the board's roles. `start`: the trigger fired when the role comes into force; `watch`: the role follows the
 *  sidebar and the 2D editor (its triggers are read in ESP_PANEL_RULES by the role: `role`); `shows`: pages of
 *  main/esp-panel-hide.js the role puts within the board's reach whatever it shows now (Palette: its Menu browses the
 *  whole sidebar, Home's actions and the 3D view). Auto resolves to another.
 *  `types`: the content types (main/esp-panel-content.js) the role puts on the board -- what Settings' boxes show for it;
 *  'types' reads its set from the device (ESP_PANEL_BOARD_KEY). `boxes`: the role the boxes write when they come to its
 *  exact set (every other set is 'types'; the Palette's menu stays a role of Advanced's). */
export const ESP_PANEL_ROLES = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Auto', title: 'Phone-size screen: Preview; otherwise: Palette' }),
  Object.freeze({ id: 'preview', label: 'Preview', title: 'The board shows the 3D preview', start: 'role.preview', types: Object.freeze(['view3d']), boxes: true, shows: Object.freeze(['view3d']) }),
  Object.freeze({ id: 'palette', label: 'Palette', title: 'The board shows its menu (Home, My controls, the sidebar\'s sections, the 3D view); the 2D editor\'s tools while it is open', watch: true,
    shows: Object.freeze(['sidebar', 'actions', 'view3d']), types: Object.freeze(['panels', 'toolbar', 'toolSettings', 'layers', 'view3d', 'actions']) }),
  // `cardOpensEditor` (owner 2026-12-22, "Open the 2D editor"): linked, the editor closed, a feature's card opened in the
  // sidebar opens the 2D editor on that feature's tab, its row selected (layer-stack.js openStackRowInEditor), so the board
  // shows that canvas
  Object.freeze({ id: 'canvas', label: 'Canvas', title: 'While the 2D editor is open the board shows its canvas (draw on it with a finger); otherwise the 3D preview', watch: true, types: Object.freeze(['canvas']), boxes: true,
    cardOpensEditor: true }),
  Object.freeze({ id: 'types', label: 'Content types', title: 'The board shows the content types ticked in Settings, one tab each (one alone fills the board)', watch: true, start: 'role.types' }),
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
/** The board's 3D piece: its 'model' widget's id (SPEC 5.2) and the action its pose events run. */
export const PREVIEW_MODEL_ID = 'piece';
export const PREVIEW_POSE_ACTION = 'preview.pose';
export const PREVIEW_PAGE_ID = 'esp.preview';
/** The content types' own pages (their tabs; Panels is the menu's page, 3D view and Canvas the roles' own). */
export const TYPE_PAGE_IDS = Object.freeze({ panels: MENU_PAGE_ID, toolbar: 'esp.type.tools', toolSettings: 'esp.type.toolSettings', layers: 'esp.type.layers', view3d: PREVIEW_PAGE_ID, canvas: CANVAS_PAGE_ID, actions: 'esp.type.actions' });
/** Session keys: the 2D editor is open (the Tools / Canvas tabs show only then); the main view's layer list. */
export const EDITOR_OPEN = 'esp.editor.open';
export const LAYERS_LIST_ID = 'esp.layers.list';
export const LAYERS_ACTION = 'esp.layers';
/** A row id of the main view's layer list: the stack key, an inner layer's id after LAYER_ROW_SEP. */
const LAYER_ROW_SEP = '|';
/** The board's room round the 3D piece, so its page needs no scroll (esp32-lab libraries/Panel EspPanel.h): the header
 *  bar (HDR 26), the tab strip when several pages share the board (TABS 28), PAD 4 at the top and bottom, GAP 4 after each
 *  line; the zoom row by its size (a button is ZT(D(44)): 'small' 36, ZT's touch minimum there; 'xsmall' 29, Z(44) at
 *  0.66x over its 28 px floor, Palette 0.65) and a 'row' Back's (44). The model widget takes this height, not `fill` (the
 *  board's fill is the whole view: the zoom row would need a scroll) -- except on a Palette 0.67 board, which has no zoom
 *  row: `fill` when nothing else is on the page (view3dItems). */
export const PREVIEW_ROOM = Object.freeze({ header: 26, tabs: 28, pad: 4, gap: 4, zoomRow: Object.freeze({ xsmall: 29, small: 36 }), backRow: 44 });
/** DECLARED (Fred 2026-12-21: the zoom buttons at 28 px): the zoom row's size, the first of these the board's hello
 *  lists in `sizes` (Palette 0.65 adds 'xsmall'); an older board: the last, 'small'. */
export const PREVIEW_ZOOM_SIZES = Object.freeze(['xsmall', 'small']);
/** The zoom row's size on the board whose hello is `device`. */
export const previewZoomSize = (device) => PREVIEW_ZOOM_SIZES.find((z) => Array.isArray(device?.sizes) && device.sizes.includes(z)) ?? PREVIEW_ZOOM_SIZES.at(-1);
/** The 3D piece's height on a screen `screenH` px tall: the view less the zoom row (its size: zoomSize; null: no row, a
 *  Palette 0.67 board) and a 'row' Back, the gaps. */
export function previewImageHeight(screenH, { tabs = false, backRow = false, zoomSize = 'small' } = {}) {
  const R = PREVIEW_ROOM, zoomRow = zoomSize === null ? null : R.zoomRow[zoomSize] ?? R.zoomRow.small;
  return Math.max(60, screenH - R.header - (tabs ? R.tabs : 0) - 2 * R.pad - R.gap - (zoomRow === null ? 0 : zoomRow + R.gap) - (backRow ? R.backRow + R.gap : 0));
}
/** DECLARED (esp32-lab 9f38eff, Palette 0.67): what a board does from which firmware (its hello's device.fw).
 *  faceColours: link.model takes colors + faceColor (an older board refuses the bytes: bad-mesh); holdReset: a still
 *  0.6 s hold on the model puts the LAYOUT item's pose back on the board itself, then a pose (final) and a hold event --
 *  so the zoom row goes (Fred: "the zoom and reset buttons take too much space"; "can reset be just hold anywhere").
 *  fineInput (esp32-lab 9e6d0b4 / 76df515, Palette 0.72-0.73): the client cuts its levels and, zoomed in, a zoom level
 *  out of an input finer than its full level (no fine level by default since esp32-lab 4526cb2: the zoom level shows the close-ups), so the piece goes as the preview's boardMeshSteps makes it (its draped
 *  triangles refined where a colour edge crosses them, board-mesh.js BOARD_FINE), built across frames. */
export const BOARD_FW_FEATURES = Object.freeze({ faceColours: '0.67', holdReset: '0.67', fineInput: '0.72' });
/** DECLARED: the fine piece (fineInput, board-mesh.js BOARD_FINE) is built a slice at a time -- each slice at most this
 *  many ms of work, then the page draws and answers (background work: no loading card, the user waits on nothing). */
export const BOARD_FINE_SLICE_MS = 8;
/** The firmware `fw` is at least `min`, number by number as the client's fwAtLeast compares ('0.7' is not >= '0.67': 7 < 67). */
export function fwAtLeast(fw, min) {
  if (fw === undefined || fw === null || fw === '') return false;
  const a = String(fw).split('.').map(Number), b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}
/** The board whose hello is `device` has `feature` (BOARD_FW_FEATURES). */
export const boardHas = (device, feature) => fwAtLeast(device?.device?.fw, BOARD_FW_FEATURES[feature]);
/** The board's 3D buttons (the zoom row under the piece; the action PREVIEW_ZOOM_ACTION): `zoom` steps of
 *  BOARD_ZOOM_STEP from the last pose, or `reset` to BOARD_START_POSE. Only on a board before Palette 0.67 (Fred
 *  2026-12-21: on 0.67 two fingers zoom and a hold resets on the board itself: BOARD_FW_FEATURES holdReset). */
export const PREVIEW_ZOOM_ACTION = 'preview.zoom';
export const PREVIEW_ZOOM_BUTTONS = Object.freeze([
  Object.freeze({ id: 'preview3d.in', label: 'Zoom +', zoom: 1 }),
  Object.freeze({ id: 'preview3d.out', label: 'Zoom -', zoom: -1 }),
  Object.freeze({ id: 'preview3d.reset', label: 'Reset', reset: true }),
]);
/** DECLARED (owner 2026-12-21, "steps ... like 10 %"): a Zoom + / - press multiplies / divides the zoom by this. */
export const BOARD_ZOOM_STEP = 1.1;
/** DECLARED: the board's start / Reset pose, in the model widget's own terms (SPEC 5.2; esp32-lab Mesh3D.h draw: the
 *  piece turned by yaw about the vertical axis, then by pitch about the horizontal one, degrees; zoom 1 = it fits; x, y
 *  the point at the centre). The standing view the retired picture camera had (yaw 17, pitch 12: the camera a little to
 *  the right and above): the widget turns the PIECE, so yaw -17 shows its right edge and pitch +12 its top. */
export const BOARD_START_POSE = Object.freeze({ yaw: -17, pitch: 12, zoom: 1, x: 0, y: 0 });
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
export const PREVIEW_DEBOUNCE_MS = 250;   // quiet time after the last geometry change before the piece goes to the board
export const CHANGE_THROTTLE_MS = 100;    // the board's values follow the page at most this often
export const ESP_HIDE_GRACE_MS = 10000;  // a dropped link ('lost', the client retrying) keeps the pages hidden this long: a weak link flickered the sidebar (owner's report 2026-12-21)
export const VALUE_POLL_MS = 1000;        // values written by code (undo, a load) fire no event: looked at this often while linked
const PREVIEW_BACKGROUND = '#ffffff';     // the canvas picture's background (drawFitted)

const readRole = (storage) => { try { const r = storage?.getItem(ESP_PANEL_ROLE_KEY); return ESP_PANEL_ROLES.some((x) => x.id === r) ? r : 'auto'; } catch (_) { return 'auto'; } };
const writeRole = (storage, r) => { try { storage?.setItem(ESP_PANEL_ROLE_KEY, r); } catch (_) { /* not remembered */ } };

/** The role in force: 'preview' | 'palette' | 'canvas'. Auto asks the app's phone breakpoints. */
export function resolveEspPanelRole(role, matchMedia = globalThis.matchMedia) {
  if (role !== 'auto' && ESP_PANEL_ROLES.some((r) => r.id === role)) return role;
  let phone = false;
  try { phone = !!matchMedia?.(ESP_PANEL_PHONE_QUERY)?.matches; } catch (_) { phone = false; }
  return phone ? 'preview' : 'palette';
}

/** A source canvas fitted (whole, centred) into a w x h canvas on a white background. */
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

/** The screen: `phone()` ESP_HEADER_CONNECT.iconOnly's query, `fusion()` its body class (the header's icon-only button:
 *  the Fusion header holds more buttons), `matches(query)` any ESP_WINDOW_SIZES query (the picture's layout: by width
 *  only); on(fn) calls fn when any of them changes (the Fusion palette's class lands after the page loads: main.js polls
 *  for Fusion, maybe after the session started). ONE reading for the header's button and the tab's window layout. */
function watchScreen(doc, win) {
  const { query, bodyClass } = ESP_HEADER_CONNECT.iconOnly;
  const queries = [...new Set([query, ...ESP_WINDOW_SIZES.map((z) => z.query).filter(Boolean)])];
  const mqls = new Map(queries.map((q) => { try { return [q, win?.matchMedia?.(q) ?? null]; } catch (_) { return [q, null]; } }));
  const fns = new Set();
  const changed = () => { for (const fn of [...fns]) fn(); };
  for (const m of mqls.values()) m?.addEventListener?.('change', changed);
  const Obs = win?.MutationObserver;
  const bodyObs = Obs && doc.body ? new Obs(changed) : null;
  bodyObs?.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  const matches = (q) => !!mqls.get(q)?.matches;
  return {
    phone: () => matches(query),
    fusion: () => !!doc.body?.classList.contains(bodyClass),
    matches,
    iconOnly() { return this.phone() || this.fusion(); }, // ESP_HEADER_CONNECT.iconOnly: either one
    on(fn) { fns.add(fn); return () => fns.delete(fn); },
    remove() { fns.clear(); for (const m of mqls.values()) m?.removeEventListener?.('change', changed); bodyObs?.disconnect(); },
  };
}

/** The header's connect button (ESP_HEADER_CONNECT): a slot before Settings holding the client's link.connectButton
 *  (icon-only on a portrait phone or in the Fusion palette, ESP_HEADER_CONNECT.iconOnly through `screen` (watchScreen):
 *  made again when that changes; a click opens the client's Board menu, its "More settings..." line Settings' ESP rows:
 *  ESP_HEADER_CONNECT.more); null when the page has no header. remove() takes both out. */
function mountHeaderConnect(link, doc, screen) {
  const before = doc.getElementById(ESP_HEADER_CONNECT.before);
  if (!before?.parentElement) return null;
  doc.getElementById(ESP_HEADER_CONNECT.id)?.remove();
  const slot = doc.createElement('span');
  slot.id = ESP_HEADER_CONNECT.id;
  slot.className = 'esp-header-connect';
  before.parentElement.insertBefore(slot, before);
  const iconOnly = () => screen.iconOnly();
  let button = null;
  let made = null;
  const make = () => {
    const icon = iconOnly();
    if (button && icon === made) return;
    made = icon;
    button?.remove();
    slot.toggleAttribute('data-icon-only', icon);
    button = link.connectButton(slot, { ...ESP_HEADER_CONNECT.options, iconOnly: icon, more: () => openMoreSettings(doc) });
  };
  make();
  const off = screen.on(make);
  return { remove() { off(); button.remove(); slot.remove(); } };
}

/** The header's swap button (ESP_HEADER_SWAP): just before the connect button's slot, hidden until show(true) -- and
 *  hidden where the connect button is icon-only (`iconOnlyHides`, read from `screen`, again when it changes); null when
 *  the page has no header (or no connect slot). */
function mountHeaderSwap(doc, onTap, screen) {
  const before = doc.getElementById(ESP_HEADER_SWAP.before);
  if (!before?.parentElement) return null;
  doc.getElementById(ESP_HEADER_SWAP.id)?.remove();
  const b = doc.createElement('button');
  b.type = 'button';
  b.id = ESP_HEADER_SWAP.id;
  b.className = 'cad-btn cad-btn-secondary cad-nav-btn';
  b.title = ESP_HEADER_SWAP.title;
  b.setAttribute('aria-label', ESP_HEADER_SWAP.label);
  b.append(uiIconEl(ESP_HEADER_SWAP.icon, { doc, style: 'font-size:20px;' }));
  b.style.display = 'none'; // .cad-nav-btn's display: flex beats [hidden]: the header's own way (main.js hides the add-in's so)
  b.addEventListener('click', onTap);
  before.parentElement.insertBefore(b, before);
  let wanted = false;
  const apply = () => { b.style.display = wanted && !(ESP_HEADER_SWAP.iconOnlyHides && screen.iconOnly()) ? '' : 'none'; };
  const off = screen.on(apply);
  return {
    el: b,
    show(on) { wanted = !!on; apply(); },
    remove() { off(); b.remove(); },
  };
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
  // an UNTOUCHED device (nothing stored: no role, no board set, no hide switch) starts in ESP_DEFAULT_MODE, its boxes read
  // as defaults; the first change the user makes writes them first (keepDefault), so the next start finds them stored
  const DEFAULT_BOXES = modeBoxes(ESP_MODES.find((m) => m.id === ESP_DEFAULT_MODE));
  let defaulted = (() => { try { return storage?.getItem(ESP_PANEL_ROLE_KEY) == null && readBoardTypes(storage) == null && !Object.keys(loadOverrides(storage).hideInApp || {}).length; } catch (_) { return false; } })();
  let role = defaulted ? 'types' : readRole(storage);
  let mode = null;          // the role in force
  let view = null;          // what the board shows now: 'preview' | 'menu' | 'editor' | 'canvas' | 'types' | null
  let ctx = null;           // the pushed context (the preview page, the menu's page, the editor's pages, the canvas page)
  let link = null;
  let settings = null;      // the Settings box (main/esp-panel-settings.js), when there is one
  let headerConnect = null; // the header's connect button (ESP_HEADER_CONNECT), when the page has the header
  let headerSwap = null;    // the header's swap button (ESP_HEADER_SWAP), when the page has the header
  let tab = null;           // the shared ESP tab (link.boardSettings), mounted in Settings' box (or none: its state alone, for the Board menu)
  let tabHost = null;       // where it is mounted
  // the tab's window in its layout picture (ESP_SITE_REGIONS): its layout from the screen the header's button reads; the
  // tab and the menu drawn again when the layout changes (the client reads `window` and each site on every draw;
  // its redraw(), esp32-lab c4be9f7)
  const screen = watchScreen(doc, win);
  const layoutNow = () => windowLayout(screen.matches); // by the window's width only (ESP_WINDOW_SIZES)
  let drawnLayout = layoutNow();
  screen.on(() => { const now = layoutNow(); if (now === drawnLayout) return; drawnLayout = now; tab?.redraw?.(); });
  let tabWas = null;        // the boxes the tab shows ({ board, offSite, partOff }), as last set or told
  let fromTab = 0;          // > 0 while the tab's change is written into our settings (nothing handed back meanwhile)
  let mounting = false;     // the tab's first onChange (its stored state, before ours is handed to it): not ours to write
  let changed = null;       // the client's "look again" (set by its subscribe)
  let ovCache = null;       // the overrides, read once per change (overridesChanged)
  let menu = menuStart();   // the menu's place (main/esp-panel-menu.js): level, branch, section; kept while the editor is open
  let live = true;          // false once stopped
  /** The overrides; on an untouched device, its default mode's hide switches under them (read, not written). */
  const withDefault = (o) => (defaulted ? { ...o, hideInApp: { ...siteSwitches(DEFAULT_BOXES.board, DEFAULT_BOXES.site), ...(o.hideInApp || {}) } } : o);
  const ov = () => ovCache || (ovCache = withDefault(loadOverrides(storage)));
  /** The user changes something on an untouched device: its default is written first (the role, the board set, the hide
   *  switches it has not set itself), so what it showed is what it keeps. */
  function keepDefault() {
    if (!defaulted) return;
    defaulted = false;
    writeRole(storage, 'types');
    writeBoardTypes(storage, boardSet);
    let o = loadOverrides(storage);
    for (const [id, on] of Object.entries(siteSwitches(DEFAULT_BOXES.board, DEFAULT_BOXES.site))) if (typeof o.hideInApp?.[id] !== 'boolean') o = setHideInApp(o, id, on);
    saveOverrides(o, storage);
    ovCache = null;
  }
  const nudge = () => changed?.();
  const offs = [];          // undo every listener this session added
  const on = (target, type, fn, opts) => { target?.addEventListener(type, fn, opts); offs.push(() => target?.removeEventListener(type, fn, opts)); };

  // ---- the adapter: the only code touching the app ----
  /** The session's own state keys (the menu's, Home's), else a control's value. */
  const sessionGet = (key) => {
    if (key === MINE_HINT_ID) return MINE_HINT;
    if (key === MINE_HAS) return pinsPresent(ov().pins, doc);
    if (key === MENU_DEEP) return menu.level !== 'root';
    if (key === EDITOR_OPEN) return !!isEditorOpen();
    if (key === LAYERS_LIST_ID) return layerListValue();
    const h = homeValue(key, doc);
    if (h !== undefined) return h;
    const v = menuListValue(key, menu, menuTree(topPanels()), titleOf, menuHas());
    return v !== undefined ? v : readControl(key, doc);
  };
  /** DECLARED: what each item action does (the items carry the action name). */
  const RUN = Object.freeze({
    [PREVIEW_POSE_ACTION]: (ev) => onPose(ev),
    [PREVIEW_ZOOM_ACTION]: (ev) => onZoomButton(ev),
    [ESP_CONTROL_ACTION]: (ev) => onControl(ev), // a pinned item's id names its control
    [MENU_ACTION]: (ev) => onMenu(ev),
    [HOME_ACTION]: (ev) => runHome(ev, doc),
    [CANVAS_ACTION]: (ev) => strokes.onEvent(ev),
    [LAYERS_ACTION]: (ev) => onLayerRow(ev),
  });
  /** DECLARED: the session actions a menu row (main/esp-panel-menu.js MENU_ROOT_ROWS `run`) names. */
  const ESP_SESSION_DO = Object.freeze({ swap: () => session.swap() });
  /** The client's pushContext: THE one way this session puts pages on the board (the tab's keys ride on every page). */
  const pushPages = (c) => link.pushContext(c);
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
  // a short drop must not bring the sidebar back: after linked -> lost the pages stay hidden for ESP_HIDE_GRACE_MS while the client retries
  let graceOn = false, graceTimer = 0;
  function endHideGrace() { graceOn = false; if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; } }
  function startHideGrace() {
    endHideGrace(); graceOn = true;
    graceTimer = win.setTimeout(() => { graceTimer = 0; graceOn = false; syncHide(); }, ESP_HIDE_GRACE_MS);
  }
  const onStatus = (s) => {
    const was = status.state;
    status = { state: s.state ?? status.state, message: s.message ?? '', transport: s.transport ?? null };
    if (was === 'linked' && status.state === 'lost') startHideGrace();
    else if (status.state !== 'lost' && status.state !== 'connecting') endHideGrace(); // linked again, or a real end (off / taken / busy / version): no grace
    if (status.state === 'linked' && was !== 'linked') { boardRev = null; boardKey = null; ON_LINKED[view]?.(); } // a new link: the piece again (keyed: a board that kept it shows it, nothing sent)
    if (status.state !== 'linked') { releaseHeldModifiers(); strokes.cancel(); } // the board can no longer let go of a held Alt / Shift or a finger
    syncHide(); // (Settings' and the header's connect controls are redrawn by the client itself on each state)
    syncSwap();
  };

  // the client's notes ("Board connected", "Took the board from X", "X took the board") go through the app's own toast
  link = mount({ app: ESP_PANEL_APP, skin: ESP_PANEL_SKIN, themeWatch: false, panels: [] }, adapter, { storage, onStatus, askText, toast: (text, kind) => showToast(text, ESP_TOAST_TYPES[kind] ?? 'ok') });
  // nothing moves to the board unless the user chose it (espPanel.js): turning this on with a role is that choice; the
  // pages carry no on-screen element, so nothing on screen is hidden
  for (const id of new Set([PREVIEW_PAGE_ID, MENU_PAGE_ID, MINE_PAGE_ID, CANVAS_PAGE_ID, ...EDITOR_PAGES.map((p) => p.id), ...Object.values(TYPE_PAGE_IDS)])) if (link.placement?.(id) !== 'device') link.setPlacement?.(id, 'device');

  // ---- the preview page: the board draws the piece itself (its 'model' widget) ----
  // the preview's geometry the board holds (its geometryRev; null: none since the link), the piece's `solid` and `color`
  let boardRev = null, meshTimer = 0, pieceSolid = null, pieceColor = null;
  /** The fine piece being built (buildFine): a new sendMesh or the board leaving the 3D moves it on, the old one stops. */
  let fineJob = 0;
  /** The content key of the coloured piece the board holds (a 0.67 board: a paint change is a new key; null: none). */
  let boardKey = null;
  /** The board's pose for this session (its own pose events; Zoom + / - and Reset build on it). Never the app's camera. */
  let boardPose = { ...BOARD_START_POSE };
  /** The preview built new geometry (its hook, set while the board shows the piece): after the quiet time, the piece to
   *  the board once. */
  const onGeometry = () => scheduleMesh();
  function scheduleMesh() {
    win.clearTimeout(meshTimer);
    meshTimer = win.setTimeout(sendMesh, PREVIEW_DEBOUNCE_MS);
  }
  /** The piece to the board (link.model) when the board shows it and does not hold this geometry yet (the preview's
   *  geometryRev: changes made while the board showed something else count too), with its content key (board-mesh.js
   *  boardMeshKey, Palette 0.65: the client asks the board first; a piece it kept over a reload, an app switch or a
   *  dropped link shows at once, nothing sent). Its `solid` (a closed piece: faces turned away skipped) is a layout prop:
   *  a new value goes with a new layout (the board keeps the mesh). Its colour (preview.boardColour: the paint covering the
   *  most of the top, else the terrain's) follows each geometry or drape change through link.set (SPEC 5.2 `set` color)
   *  and rides on every layout; it is not part of the mesh, so a new colour sends no piece. */
  function sendMesh() {
    if (!feeding || link.state !== 'linked') return;
    syncColour();
    const rev = preview?.geometryRev, coloured = boardHas(link.device, 'faceColours');
    if (!coloured && boardRev === rev) return; // full colour: a drape change (same geometry) may be a new piece too
    fineJob++; // a fine piece still being built is for older geometry or paint: dropped
    if (boardHas(link.device, 'fineInput') && typeof preview?.boardMeshSteps === 'function') { buildFine(rev); return; }
    let mesh = null;
    try { mesh = coloured ? preview?.boardMesh?.({ colours: true }) : preview?.boardMesh?.(); } catch (e) { console.warn('[esp-panel] board mesh failed', e); }
    sendPiece(mesh, rev, coloured);
  }
  /** The fine piece (BOARD_FW_FEATURES fineInput): preview.boardMeshSteps run BOARD_FINE_SLICE_MS at a time, a timer
   *  between slices; sent when done unless newer geometry or paint started another (fineJob) or the board left the 3D. */
  function buildFine(rev) {
    const job = fineJob;
    let gen = null;
    try { gen = preview.boardMeshSteps({ colours: true }); } catch (e) { console.warn('[esp-panel] board mesh failed', e); return; }
    const slice = () => {
      if (job !== fineJob || !feeding || link.state !== 'linked') return;
      const t0 = win.performance?.now?.() ?? Date.now();
      let r;
      try { do r = gen.next(); while (!r.done && (win.performance?.now?.() ?? Date.now()) - t0 < BOARD_FINE_SLICE_MS); } catch (e) { console.warn('[esp-panel] board mesh failed', e); return; }
      if (!r.done) { win.setTimeout(slice, 0); return; }
      if (preview?.geometryRev !== rev) return; // the geometry changed meanwhile: its own build follows (onGeometry)
      sendPiece(r.value, rev, true);
    };
    slice();
  }
  /** The piece made (boardMesh / boardMeshSteps) to the board with its key, unless the board holds it already. */
  function sendPiece(mesh, rev, coloured) {
    if (!mesh) return;
    const faces = coloured ? mesh.faces ?? null : null;
    const key = boardMeshKey(mesh.positions, mesh.indices, faces);
    if (coloured && boardRev === rev && boardKey === key) return;
    boardRev = rev; boardKey = key;
    if (mesh.closed !== pieceSolid) { pieceSolid = mesh.closed; link.refresh?.(); }
    const again = () => { if (boardRev === rev) boardRev = null; if (boardKey === key) boardKey = null; };
    // lightMask (esp32-lab 4da8f10): the light level shows the relief's top face only (board-mesh.js boardLightMask)
    const light = mesh.lightMask ? { lightMask: mesh.lightMask } : {};
    // zoomMesh (esp32-lab 5968f83; Fred: "16 is fine, I just want more detail"): the zoomed view made finer than the piece
    // (core/preview/board-zoom.js), the terrain sampled as it is now, built in the background; dropped for a newer piece
    const heightAt = mesh.zoomSteps ? terrainPointHeight() : null;
    const zoom = mesh.zoomSteps ? { zoomMesh: (region) => runStepsSliced(mesh.zoomSteps(region, heightAt), { sliceMs: BOARD_FINE_SLICE_MS, setTimeout: (f) => win.setTimeout(f, 0), now: () => win.performance?.now?.() ?? Date.now(), alive: () => feeding && boardKey === key }) } : {};
    Promise.resolve(link.model(PREVIEW_MODEL_ID, { positions: mesh.positions, indices: mesh.indices }, faces ? { key, colors: faces.colors, faceColor: faces.faceColor, ...light, ...zoom } : { key, ...light, ...zoom }))
      .then((r) => { if (!r) again(); }, (e) => { console.warn('[esp-panel] board mesh send failed', e); again(); });
  }
  /** The piece's colour now: a new one goes to the board's model widget (link.set) and into the next layouts. */
  function syncColour() {
    let c = null;
    try { c = preview?.boardColour?.() ?? null; } catch (e) { console.warn('[esp-panel] board colour failed', e); }
    if (!c || c === pieceColor) return;
    pieceColor = c;
    link.set({ [PREVIEW_MODEL_ID]: { color: c } });
  }
  /** The board moved the piece (a 'pose' event: at most 10 a second, a `final` on release): kept. Never echoed with
   *  link.set: the client keeps a final pose in its values itself (esp32-lab cc0ed35), so a later layout brings the
   *  board's own view back; our echo arrived after the release, behind mesh parts, and snapped the board back mid-turn
   *  (Fred: "when I rotate the view it jumps back before following again"). */
  function onPose(ev) {
    if (ev?.kind === 'hold') { onHoldReset(); return; }
    if (ev?.kind !== 'pose') return;
    const next = {};
    for (const k of Object.keys(BOARD_START_POSE)) next[k] = Number.isFinite(ev[k]) ? ev[k] : boardPose[k];
    boardPose = next;
  }
  /** A hold on the model (a Palette 0.67 board): the board put the layout item's pose -- BOARD_START_POSE -- back by
   *  itself and sent it as a final pose just before; the app's record is the start pose. Sent again only when the record
   *  was not that already (the pose was lost), so the client's values bring the start pose back after a layout too. */
  function onHoldReset() {
    const was = boardPose;
    boardPose = { ...BOARD_START_POSE };
    if (Object.keys(BOARD_START_POSE).some((k) => was[k] !== BOARD_START_POSE[k])) link.set({ [PREVIEW_MODEL_ID]: { ...boardPose } });
  }
  /** The app moves the board's view: the pose kept, and set on the board. */
  function setPose(pose) {
    boardPose = { ...pose };
    link.set({ [PREVIEW_MODEL_ID]: { ...boardPose } });
  }
  function onZoomButton(ev) {
    const b = PREVIEW_ZOOM_BUTTONS.find((x) => x.id === ev?.id);
    if (!b) return;
    if (b.reset) setPose(BOARD_START_POSE);
    else setPose({ ...boardPose, zoom: boardPose.zoom * BOARD_ZOOM_STEP ** b.zoom });
  }
  function showPreview() {
    if (view === 'preview') return;
    leaveView();
    view = 'preview';
    ctx = pushPages({ id: 'preview', panels: [{ id: PREVIEW_PAGE_ID, title: 'Preview', header: 'Preview', items: () => view3dItems(false) }] });
    syncFeed();
  }
  // the piece goes to the board while the board shows it: the Preview role's page, the menu's 3D view, the 3D view type
  let feeding = false;
  const feedWanted = () => view === 'preview' || (view === 'menu' && menu.level === 'view3d') || (view === 'types' && typesNow().includes('view3d'));
  function syncFeed() {
    const want = feedWanted();
    if (want && !feeding) { feeding = true; preview?.setOnGeometry?.(onGeometry); scheduleMesh(); }
    else if (!want && feeding) stopPreview();
  }
  function stopPreview() {
    feeding = false;
    fineJob++;
    preview?.setOnGeometry?.(null);
    win.clearTimeout(meshTimer);
  }
  // ---- the editor's canvas page (Canvas role): its picture after each change, a board stroke as a hand's pointer ----
  const canvasCap = doc.createElement('canvas');
  let canvasTimer = 0, canvasBusy = false, canvasAgain = false, canvasMo = null, canvasOffs = [], canvasFeeding = false;
  /** The canvas picture is wanted: the Canvas role's page, or the content types' Canvas tab while the editor is open. */
  const canvasWanted = () => view === 'canvas' || (view === 'types' && typesNow().includes('canvas') && !!isEditorOpen());
  function scheduleCanvas() {
    win.clearTimeout(canvasTimer);
    canvasTimer = win.setTimeout(sendCanvas, PREVIEW_DEBOUNCE_MS);
  }
  /** One picture of the canvas to the board (one capture at a time; the client sends one picture at a time, latest wins). */
  async function sendCanvas() {
    if (!canvasWanted() || link.state !== 'linked') return;
    if (canvasBusy) { canvasAgain = true; return; }
    canvasBusy = true;
    try {
      const box = link.imageSize(CANVAS_IMAGE_ID) || [link.device?.screen?.w ?? 240, link.device?.screen?.h ?? 320];
      const crop = cropNow(); // the board's rectangle (+ margin), wherever the user zoomed / panned the editor
      const pic = await capture(editorCanvasEl(doc), crop, box);
      if (pic && canvasWanted() && link.state === 'linked') {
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
  const canvasPanel = (title) => ({ id: CANVAS_PAGE_ID, title, header: () => `${editorTabLabel(getEditorTab())} canvas`.slice(0, 40),
    items: [{ type: 'image', id: CANVAS_IMAGE_ID, fill: true, draw: true, ink: true, action: CANVAS_ACTION }] });
  function showCanvas() {
    if (view === 'canvas') return;
    leaveView();
    view = 'canvas';
    ctx = pushPages({ id: 'canvas', panels: [canvasPanel('Canvas')] });
    headsWas = headsNow();
    startCanvasFeed();
  }
  /** The canvas's pictures start: after every change of the drawing (its markup), a tab / tool / layer change, and the strokes' own. */
  function startCanvasFeed() {
    if (canvasFeeding) return;
    canvasFeeding = true;
    const box = doc.getElementById('editorSVGContainer');
    if (box && typeof MutationObserver === 'function') { canvasMo = new MutationObserver(scheduleCanvas); canvasMo.observe(box, { subtree: true, childList: true, attributes: true, characterData: true }); }
    for (const type of EDITOR_EVENTS) { doc.addEventListener(type, scheduleCanvas); canvasOffs.push(() => doc.removeEventListener(type, scheduleCanvas)); }
    scheduleCanvas();
  }
  const syncCanvasFeed = () => { if (canvasWanted()) startCanvasFeed(); else if (canvasFeeding) stopCanvas(); };
  function stopCanvas() {
    canvasFeeding = false;
    strokes.cancel();
    shownCrop = null;
    canvasMo?.disconnect(); canvasMo = null;
    for (const off of canvasOffs) off();
    canvasOffs = [];
    win.clearTimeout(canvasTimer);
    canvasAgain = false;
  }
  /** DECLARED: what a view does when the board links (its first picture), and when it leaves the board. */
  const ON_LINKED = Object.freeze({ preview: () => scheduleMesh(), menu: () => { if (feeding) scheduleMesh(); }, canvas: () => scheduleCanvas(),
    types: () => { if (feeding) scheduleMesh(); if (canvasFeeding) scheduleCanvas(); } });
  const ON_LEAVE = Object.freeze({ preview: () => stopPreview(), menu: () => stopPreview(), canvas: () => stopCanvas(), types: () => { stopPreview(); stopCanvas(); } });

  /** What the board shows goes: its context released, a held modifier let go. */
  function leaveView() {
    ON_LEAVE[view]?.();
    ctx?.release();
    ctx = null;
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
  // a section's header words (its pin and other buttons left out, the leading glyph too); a section with no header (the
  // Features stack) takes its branch's label (SIDEBAR_TABS)
  const titleOf = (p) => {
    const key = sectionKey(p.classList), h = p.querySelector(':scope > .panel-header');
    let t = '';
    if (h) { const c = h.cloneNode(true); c.querySelectorAll('button').forEach((b) => b.remove()); t = emojiText(c); }
    t = t.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
    return t || SIDEBAR_TABS.find((x) => x.id === tabOfSection(key))?.label || key.replace(/^panel-/, '');
  };
  // ---- the menu (main/esp-panel-menu.js): ONE page, its header and items following the place in the tree ----
  const sectionControlsOf = (key) => { const p = panelOf(key); return p ? sectionItems(p, key, ov()) : []; };
  /** The 3D view: the board's own 'model' widget (one finger turns the piece, two zoom it; its pose events) in the pose
   *  kept now, `solid` once the piece is known (absent: the board's default, true), and the zoom row under it, sized so
   *  the page needs no scroll (a 'row' Back above it: `withBack`; the board's tab strip: `tabs`). A Palette 0.67 board
   *  (holdReset): the model alone -- `fill` (the whole page) when nothing else is on it, else the height less the Back --
   *  in BOARD_START_POSE, where its hold puts the view back (the item's pose is the board's reset pose: the pose now goes
   *  as a value, link.set, which the client sends again after each layout). */
  const view3dItems = (withBack, tabs = false) => {
    const holdReset = boardHas(link.device, 'holdReset');
    const model = { type: 'model', id: PREVIEW_MODEL_ID, action: PREVIEW_POSE_ACTION, ...(holdReset ? BOARD_START_POSE : boardPose), ...(pieceSolid === null ? {} : { solid: pieceSolid }),
      ...(pieceColor === null ? {} : { color: pieceColor }),
      ...(holdReset && !withBack ? { fill: true }
        : { height: previewImageHeight(link.device?.screen?.h ?? 320, { tabs, backRow: !!withBack, zoomSize: holdReset ? null : previewZoomSize(link.device) }) }) };
    if (holdReset) return [model];
    return [model, { type: 'row', size: previewZoomSize(link.device), items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label, action: PREVIEW_ZOOM_ACTION })) }];
  };
  /** The 2D editor's settings panel now (EDITOR_TABS panelId of its tab): the content types' Panels tab reaches it. */
  const editorPanelEl = () => doc.getElementById(EDITOR_TABS.find((t) => t.id === getEditorTab())?.panelId);
  /** The menu as the content types' Panels tab: no Home (Actions is a type) and no 3D view (a type too). */
  const asPanelsTab = () => view === 'types';
  /** What the menu's root can list now (main/esp-panel-menu.js MENU_ROW_WHEN). */
  const menuHas = () => ({ pins: pinsPresent(ov().pins, doc), editorPanel: asPanelsTab() && !!isEditorOpen() && !!editorPanelEl(), view3d: !asPanelsTab(), swap: !!altNow() });
  const MENU_PARTS = Object.freeze({
    home: () => (asPanelsTab() ? [] : homeItems(ov().home, doc)),
    hint: () => (asPanelsTab() || pinsPresent(ov().pins, doc) ? [] : [mineHintItem()]), // no pin on the page now: the hint above the list
    mine: () => pinItems(ov().pins, doc),
    controls: sectionControlsOf,
    view3d: view3dItems,
    editorPanel: () => itemsOf(controlsIn(editorPanelEl())),
  });
  const menuPanel = () => ({
    id: MENU_PAGE_ID, title: 'Menu',
    header: () => menuHeader(menu, menuTree(topPanels()), titleOf).slice(0, 40),
    back: menuBack(), // ESP_MENU_BACK 'header': the title bar's plain "‹" below the root (MENU_DEEP)
    items: () => menuItems(menu, MENU_PARTS),
  });
  /** A section's page takes that section's header tint (the Features stack has no header: the app's own). */
  const menuSkin = () => (menu.level === 'section' && menu.key && panelOf(menu.key)?.querySelector(':scope > .panel-header') ? sectionSkin(menu.key) : {});
  /** The menu on the board, at its place now. */
  function showMenu() {
    if (view !== 'menu') {
      leaveView();
      view = 'menu';
      ctx = pushPages({ id: 'menu', panels: [menuPanel()], adapter: { skin: menuSkin } });
    }
    link.refresh?.(); // the header names the place (a new place may keep the same item ids)
    link.update?.();  // and the new place's values go with it
    syncFeed();
  }
  /** Go to a place in the tree: on the board now, or remembered while the editor shows (it comes back there). */
  function goTo(place) {
    menu = place;
    if (view === 'types') relayout();
    else if (view !== 'editor') showMenu();
  }
  /** The board's layout and values again (a new place may keep the same item ids). */
  const relayout = () => { link.refresh?.(); link.update?.(); };
  /** A board event on the menu (Back, a root row, a section). */
  function onMenu(ev) {
    const step = menuStep(menu, ev, menuTree(topPanels()));
    menu = step.state;
    if (step.run) { ESP_SESSION_DO[step.run]?.(); return; } // a row that does something (the swap): the place stays
    if (view === 'menu') showMenu();
    else if (view === 'types') relayout();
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
  // sends the layout again even when the items keep their ids (Pen -> Line: the same Stroke / Colour / Style); the Canvas
  // role's page too (its header names the tab: "<tab> canvas" -- owner 2026-12-22, a row picked in the editor's list moved the
  // picture to its tab while the board's header kept the first tab's name)
  let headsWas = null;
  const headsNow = () => { const tab = getEditorTab(); return `${tab}|${toolLabel(tab)}`; };
  function headersLook() {
    if (view !== 'editor' && view !== 'types' && view !== 'canvas') return;
    const now = headsNow();
    if (now !== headsWas) { headsWas = now; link.refresh?.(); }
  }
  /** My controls, first in the editor's set while a pin is on the page now (MINE_HAS). */
  const minePanel = () => ({ id: MINE_PAGE_ID, title: MINE_TITLE, header: MINE_HEADER, items: () => pinItems(ov().pins, doc), when: MINE_HAS });
  /** The editor's pages on the board, `page` in front. */
  function showEditor(page) {
    const id = EDITOR_PAGES.find((p) => p.page === page)?.id;
    if (view !== 'editor') {
      leaveView();
      view = 'editor';
      ctx = pushPages({
        id: 'editor',
        panels: [minePanel(), ...EDITOR_PAGES.map((p) => ({
          id: p.id, title: p.title,
          header: () => EDITOR_HEADERS[p.page](getEditorTab()).slice(0, 40),
          items: () => editorItems(p.page),
          get front() { return frontOf(p.page); },
        }))],
        adapter: { get: editorGet },
      });
      headsWas = headsNow();
    }
    if (id) link.showPage?.(id);
  }

  // ---- the content types (main/esp-panel-content.js): one tab per type on the board, in ESP_CONTENT_TYPES order ----
  let boardSet = defaulted ? [...DEFAULT_BOXES.board] : readBoardTypes(storage); // the 'types' role's set (null: none stored)
  /** The content types the board shows now: the role's (Auto: the role it resolves to). */
  const roleTypes = (r) => (r === 'types' ? (boardSet ?? []) : (ESP_PANEL_ROLES.find((x) => x.id === r)?.types ?? []));
  const typesNow = () => (mode === 'types' ? (boardSet ?? []) : []);
  const boardTypesNow = () => orderTypes(roleTypes(mode || resolveEspPanelRole(role, win.matchMedia?.bind(win))));
  const typeTab = (id) => ESP_CONTENT_TYPES.find((t) => t.id === id).tab;
  /** A board event into its control (main/esp-panel-items.js actControl); an act done later: the board looks again then. A
   *  list's reorder is always answered with its rows (the board shows its own new order only briefly, then the old one):
   *  rows unchanged (a refused move) go out again with the whole layout (the client resends only what changed). */
  function onControl(ev) {
    const key = controlKeyOf(ev.id), was = ev.kind === 'reorder' ? JSON.stringify(sessionGet(key)) : null;
    const answer = () => { if (was !== null && JSON.stringify(sessionGet(key)) === was) link?.refresh?.(); else nudge(); };
    const r = actControl(key, ev, doc);
    if (r?.then) r.then(answer); else if (was !== null) answer();
    return r;
  }
  /** The main view's layer list (the stack's rows: main/layer-stack.js stackListRows), the open card selected. */
  function layerListValue() {
    const rows = stackListRows().map((r) => ({ id: r.sub == null ? r.key : `${r.key}${LAYER_ROW_SEP}${r.sub}`, label: r.label, ...(r.indent ? { indent: r.indent } : {}) }));
    return { rows, selected: openStackKey() };
  }
  /** A tap on a row of the main view's list (owner 2026-12-21): the 2D editor opens on that row's tab, the row selected
   *  (main/layer-stack.js openStackRowInEditor; a row with no editor tab: its card opens in the sidebar). */
  function onLayerRow(ev) {
    if (ev.kind !== 'select' || ev.row == null) return;
    const row = String(ev.row), at = row.indexOf(LAYER_ROW_SEP);
    Promise.resolve(at < 0 ? openStackRowInEditor(row) : openStackRowInEditor(row.slice(0, at), row.slice(at + 1))).then(nudge, (e) => console.warn('[esp-panel] layer row', e));
  }
  /** The Tools tab: the tab's tools (a grid); the Tool settings tab: the armed tool's / the selection's settings row (the
   *  editor's top bar as two types, owner 2026-12-23). */
  const typeToolbarItems = () => editorItems('tools');
  const typeToolSettingsItems = () => editorPageItems('options', getEditorTab(), ov(), doc);
  /** DECLARED: each content type's tab (a page of the 'types' context). */
  const TYPE_PANELS = Object.freeze({
    panels: () => ({ ...menuPanel(), title: typeTab('panels'),
      header: () => (menu.level === 'root' ? 'Panels' : menuHeader(menu, menuTree(topPanels()), titleOf)).slice(0, 40) }),
    toolbar: () => ({ id: TYPE_PAGE_IDS.toolbar, title: typeTab('toolbar'), header: () => `${editorTabLabel(getEditorTab())} tools`.slice(0, 40), items: typeToolbarItems, when: EDITOR_OPEN }),
    toolSettings: () => ({ id: TYPE_PAGE_IDS.toolSettings, title: typeTab('toolSettings'), header: () => `${editorTabLabel(getEditorTab())} tool settings`.slice(0, 40), items: typeToolSettingsItems, when: EDITOR_OPEN }),
    layers: () => ({ id: TYPE_PAGE_IDS.layers, title: typeTab('layers'), header: 'Layers',
      items: () => (isEditorOpen() ? editorItems('layers') : [{ type: 'list', id: LAYERS_LIST_ID, bind: LAYERS_LIST_ID, action: LAYERS_ACTION }]) }),
    view3d: () => ({ id: TYPE_PAGE_IDS.view3d, title: typeTab('view3d'), header: '3D view', items: () => view3dItems(false, typesNow().length > 1) }),
    canvas: () => ({ ...canvasPanel(typeTab('canvas')), when: EDITOR_OPEN }),
    actions: () => ({ id: TYPE_PAGE_IDS.actions, title: typeTab('actions'), header: 'Actions', items: () => homeItems(actionIds(ov().home, !!isEditorOpen()), doc, 'grid') }),
  });
  /** The content types on the board (one page each: several = the board's tabs, one = the whole board), `focus` in front. */
  function showTypes(focus = null) {
    if (view !== 'types') {
      leaveView();
      view = 'types';
      ctx = pushPages({ id: 'types', panels: typesNow().map((id) => TYPE_PANELS[id]()) });
      headsWas = headsNow();
    }
    syncFeed();
    syncCanvasFeed();
    const on = typesNow();
    const id = focus && on.includes(focus) ? TYPE_PAGE_IDS[focus] : null;
    if (id) link.showPage?.(id);
  }
  /** The board's set changed while it shows the types: its tabs again. */
  function retakeTypes() { if (mode !== 'types') return; leaveView(); menu = menuStart(); trigger('role.types'); }

  /** How each page of main/esp-panel-rules.js ESP_PANEL_PAGES goes on the board (the menu's pages are places in its tree). */
  const SHOW = Object.freeze({
    preview: () => showPreview(),
    section: (info) => { if (info?.key && panelOf(info.key)) goTo(sectionPlace(info.key)); },
    tools: () => showEditor('tools'),
    options: () => showEditor('options'),
    layers: () => showEditor('layers'),
    canvas: () => showCanvas(),
    mine: () => goTo(pinsPresent(ov().pins, doc) ? { ...menuStart(), level: 'mine' } : menuStart()),
    menu: () => goTo(menuStart()),
    menuPlace: () => showMenu(),
    none: () => {},
    types: () => showTypes(),
    typeTools: () => showTypes(['toolbar', 'toolSettings', 'canvas'].find((id) => typesNow().includes(id)) ?? 'canvas'),
    typeLayers: () => showTypes('layers'),
  });
  /** A trigger fired: the page its rule brings in the role in force (the user's pick, else the default). */
  const trigger = (name, info) => { SHOW[pageFor(name, ov(), mode)](info); syncHide(); };

  // ---- hide in the app what the board shows (main/esp-panel-hide.js: the switches are the user's, default off) ----
  /** The section the menu shows now, or null. */
  const shownSection = () => (view === 'menu' && menu.level === 'section' && menu.key ? menu.key : null);
  /** DECLARED: the pages each view puts on the board (the menu: the section it shows, if any). */
  const VIEW_PAGES = Object.freeze({
    menu: () => (shownSection() ? [{ page: 'section', key: shownSection() }] : []),
    editor: () => [{ page: 'tools' }, { page: 'options' }, { page: 'layers' }],
    canvas: () => [{ page: 'canvas' }],
    preview: () => [{ page: 'view3d' }],
  });
  /** A page as the hide table reads it (the Actions page: its buttons, wherever they are). */
  const hidePage = (page) => (page === 'actions' ? { page, ids: allActionIds(ov().home) } : { page });
  /** The role's pages: its `shows`; the content types' role: every page of each type on the board (its tabs are all there). */
  const rolePages = () => (mode === 'types' ? typesNow().flatMap((id) => ESP_CONTENT_TYPES.find((t) => t.id === id).pages)
    : (ESP_PANEL_ROLES.find((r) => r.id === mode)?.shows ?? [])).map(hidePage);
  /** A hide page's content type (ESP_CONTENT_TYPES `pages`; a sidebar section is Panels'); null: none. */
  const typeOfPage = (page) => (page === 'section' ? 'panels' : ESP_CONTENT_TYPES.find((t) => t.pages.includes(page))?.id ?? null);
  /** The pages the board shows now, as the hide reads them: a page hides in the app ONLY while its type is on the board in
   *  the mode or swap in force (advisor 2026-12-22: a page is never gone from both). The board's own fallback is not its
   *  type: the Canvas role shows the 3D preview while the editor is closed (view 'preview'), and the 3D view's box, set by
   *  3D preview earlier, kept the view out of the app. The stored boxes stay as they are: back on 3D preview, it leaves again. */
  const showingNow = () => {
    const on = boardTypesNow();
    return [...rolePages(), ...(VIEW_PAGES[view]?.() ?? [])].filter((p) => { const t = typeOfPage(p.page); return !t || on.includes(t); });
  };
  let hiddenWas = new Set(); // the pages hidden in the app now: a page that goes hidden raises its `trigger` once
  function syncHide() {
    if (!link) return;
    const on = live && (link.state === 'linked' || (graceOn && (link.state === 'lost' || link.state === 'connecting')));
    const targets = on ? hideTargets(showingNow(), ov().hideInApp, doc) : [];
    if (applyHideInApp(targets, doc)) preview?.fitToBoard?.(); // the view box changed size: the whole board in it again
    const was = hiddenWas;
    hiddenWas = new Set(targets.map((t) => t.page));
    for (const t of targets) if (t.trigger && !was.has(t.page)) trigger(t.trigger);
  }

  // the watching roles' watchers (Palette, Canvas): a touch in the sidebar, the editor opening / closing, its own changes
  /** A touch on an open sidebar section: ESP_PANEL_RULES 'section.touch' (off by default; on: that section's place in the
   *  menu). While the board follows the editor, a section touch leaves it where it is (as in the sidebar). */
  function onSidebarTouch(e) {
    followCard();
    if (view === 'editor' || fromBoard) return;
    let panel = null;
    for (let n = e.target; n && n.nodeType === 1; n = n.parentElement) if (n.classList.contains('panel') && sectionKey(n.classList) && n.parentElement?.matches(TOP)) { panel = n; break; }
    if (panel && isOpen(panel)) trigger('section.touch', { key: sectionKey(panel.classList) });
  }
  /** The role's `cardOpensEditor` (ESP_PANEL_ROLES): a feature's card newly opened in the sidebar (layer-stack.js
   *  openStackKey) while linked and the editor closed -> the editor on its row (openStackRowInEditor: its tab, the row
   *  selected, the loading card first). A card that is no feature row (the Thicken line) is left as it is. */
  let cardWas = null;
  function followCard() {
    const key = openStackKey(), was = cardWas;
    cardWas = key;
    if (!key || key === was || fromBoard || link?.state !== 'linked' || isEditorOpen()) return;
    if (!ESP_PANEL_ROLES.find((r) => r.id === mode)?.cardOpensEditor) return;
    if (!stackListRows().some((r) => r.key === key && r.sub == null)) return;
    Promise.resolve(openStackRowInEditor(key)).catch((err) => console.warn('[esp-panel] card -> editor', err));
  }
  let editorWas = null;
  function watchEditor() {
    const open = !!isEditorOpen();
    if (open === editorWas) return;
    editorWas = open;
    cardWas = openStackKey(); // a card opened while the editor was up (a row picked there, a board Layers tap) is not a new one
    if (!open && menu.level === 'editorPanel') menu = menuStart(); // the editor's panel left with it
    trigger(open ? 'editor.open' : 'editor.closed');
    if (view === 'types') { syncCanvasFeed(); relayout(); } // its Tools / Canvas tabs come and go, its Layers list changes place
  }
  let paletteOffs = [];
  function startPalette() {
    const keep = (fn) => paletteOffs.push(fn);
    const sb = sidebar();
    cardWas = openStackKey(); // a card open already is not a new one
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
    syncTab();
  }
  try {
    const mql = win.matchMedia?.(ESP_PANEL_PHONE_QUERY);
    if (mql?.addEventListener) on(mql, 'change', () => { if (role === 'auto') applyRole(); });
  } catch (_) { /* old engines: Auto is read when the role is set */ }

  // ---- the swap (main/esp-panel-content.js ESP_PANEL_ALT_KEY: its rule is written there) ----
  /** The header's swap button shows while the board is linked and an alternate is set. */
  function syncSwap() { headerSwap?.show(status.state === 'linked' && !!altNow()); } // (hoisted: the link's first status may come early)
  /** The alternate the swap flips to (the tab's "Swap with": a mode id), or null. */
  function altNow() { return tab?.state?.alt || null; }

  // ---- the swap's sets (main/esp-panel-content.js ESP_SWAP_SET): our main side, kept exactly by the tab ----
  /** The set in force, as STORED: the role, the board set (null: none stored), each content type's hide-in-app switch
   *  that is stored (an absent one stays absent). An untouched device's default is stored first (it is what it shows). */
  function setNow() {
    keepDefault();
    const h = loadOverrides(storage).hideInApp || {};
    return { role, board: readBoardTypes(storage), site: Object.fromEntries(ESP_SWAP_SET.switches.filter((id) => typeof h[id] === 'boolean').map((id) => [id, h[id]])) };
  }
  /** A set written back exactly as setNow took it, then the board follows (the role's pages, the hides). */
  function applySet(set) {
    const before = mode;
    if (Array.isArray(set.board)) { boardSet = orderTypes(set.board); writeBoardTypes(storage, boardSet); }
    else { boardSet = null; try { storage?.removeItem(ESP_PANEL_BOARD_KEY); } catch (_) { /* not remembered */ } }
    const o = loadOverrides(storage), h = { ...(o.hideInApp || {}) };
    for (const id of ESP_SWAP_SET.switches) { if (typeof set.site?.[id] === 'boolean') h[id] = set.site[id]; else delete h[id]; }
    saveOverrides({ ...o, hideInApp: h }, storage);
    defaulted = false;
    ovCache = null;
    role = ESP_PANEL_ROLES.some((r) => r.id === set.role) ? set.role : 'auto';
    writeRole(storage, role);
    applyRole();
    if (mode === before && mode === 'types') retakeTypes(); // the same role, maybe another board set: its tabs again
    session.overridesChanged();
  }

  // ---- the shared ESP tab (link.boardSettings): our settings are the truth for the boxes; the tab is told with set() ----
  const sameList = (a, b) => sameTypes(a ?? [], b ?? []) && orderTypes(a).length === orderTypes(b).length;
  const sameBoxes = (a, b) => !!a && !!b && sameList(a.board, b.board) && sameList(a.offSite, b.offSite) && sameList(a.partOff, b.partOff);
  /** Our boxes now, as the tab holds them (a 'mixed' type: partOff). */
  const boxesNow = () => tabBoxes(session.content);
  /** Our boxes to the tab when it shows others (tab.set: kept and drawn, no onChange). */
  function tellTab() {
    const want = boxesNow();
    if (tab && !sameBoxes(want, tab.state)) tab.set(want);
    tabWas = want;
  }
  /** Once: our old alternate key (before the shared tab) handed to the tab (a mode, or a Custom alternate holding the set
   *  exactly), then removed: the tab keeps it from now on. */
  function carryOver() {
    const old = readAlternate(storage);
    if (old) tab.set({ alt: carryAlternate(old, session.roleTypes) });
    try { storage?.removeItem(ESP_PANEL_ALT_KEY); } catch (_) { /* not removed: carried again next time, the same */ }
  }
  /** The tab changed (a tile, a box, the swap, BOOT): into our settings.
   *  - the swap back: our main side as the snapshot took it (applySet); out to a Custom alternate: its set, the same way;
   *  - a tile or a swap out to a mode: that mode's boxes whole (exactly as its tile);
   *  - a box ticked by hand ("custom"): the types whose boxes changed; a partly-off type left as it is. */
  function onTab(s) {
    syncSwap();
    link.update?.(); // the menu's Swap row comes and goes with the alternate
    if (mounting) return;
    const was = tabWas;
    // (the tab's state through orderTypes: a state the client kept from before a type was split reads as the split types)
    tabWas = { board: orderTypes(s.board), offSite: orderTypes(s.offSite), partOff: orderTypes(s.partOff ?? []) };
    fromTab++;
    try {
      if (s.swapped && s.app && typeof s.app === 'object' && typeof s.app.role === 'string') applySet(s.app);
      else if (!sameBoxes(was, tabWas)) {
        const site = {};
        for (const id of tabWas.board) {
          if (tabWas.partOff.includes(id)) continue; // half ticked: its switches stay as they are
          const moved = !was || !was.board.includes(id) || was.offSite.includes(id) !== tabWas.offSite.includes(id) || (was.partOff ?? []).includes(id);
          if (s.mode !== 'custom' || moved) site[id] = !tabWas.offSite.includes(id);
        }
        session.setContent({ board: tabWas.board, site });
      }
    } finally { fromTab--; }
    tellTab(); // what we wrote is what the tab shows (a set restored, a type our switches keep apart)
  }
  /** The tab in `host` (Settings' box; null without it: the state alone, so the keys, the swap and the header's Board menu
   *  still work), then told ours. The client keeps ONE state per link: the Board menu shows the same one (esp32-lab 4ec9221). */
  function mountTab(host) {
    tab?.destroy?.();
    tab = null;
    tabHost = host;
    if (typeof link.boardSettings !== 'function') return null;
    mounting = true;
    try { tab = link.boardSettings(host, { types: tabTypes(layoutNow), window: () => espWindow(layoutNow()), modes: ESP_MODES, default: ESP_DEFAULT_MODE, keys: ESP_TAB_KEYS, snapshot: setNow, connect: ESP_PANEL_CONNECT, onChange: onTab }); }
    finally { mounting = false; }
    if (!tab) return null;
    tellTab();
    carryOver();
    syncSwap();
    return tab;
  }
  /** A change made outside the tab (Advanced's role or hide switches, Auto following the screen): told to the tab. */
  function syncTab() {
    if (fromTab || !tab || mounting) return;
    tellTab();
  }

  const session = {
    get link() { return link; },
    get status() { return status; },
    get role() { return role; },
    get mode() { return mode; },
    get view() { return view; },
    get focus() { return shownSection(); }, // the section the board shows now (in the menu), or null
    get menu() { return { ...menu }; },
    roles: ESP_PANEL_ROLES,
    rules: ESP_PANEL_RULES,
    wsUrl: ESP_PANEL_WS_URL,
    setRole(r) {
      if (!ESP_PANEL_ROLES.some((x) => x.id === r)) return;
      // an untouched device: another role chosen leaves the default behind (only that role is stored; its switches stay at
      // their own defaults, as before); 'types' keeps what showed
      if (r === 'types') keepDefault(); else if (defaulted) { defaulted = false; boardSet = null; ovCache = null; }
      if (r === 'types' && boardSet == null) { boardSet = boardTypesNow(); writeBoardTypes(storage, boardSet); } // the boxes as they were
      role = r; writeRole(storage, r); applyRole();
    },
    // ---- the content types (main/esp-panel-content.js): the boxes are read from, and written into, the settings above ----
    contentTypes: ESP_CONTENT_TYPES,
    modes: ESP_MODES,
    /** The 12 boxes now: { board, site }. */
    get content() { return contentState(boardTypesNow(), ov().hideInApp); },
    /** The hide-in-app switches in force (an untouched device: its default mode's under the stored). */
    get hideInApp() { return ov().hideInApp; },
    /** Write boxes: the site boxes of the types on the board into the hide switches; the board set into the role (a fixed
     *  role's exact set: that role; the set the role has now: the role kept; any other: 'types' with that set). */
    setContent(next) {
      keepDefault();
      const types = orderTypes(next.board);
      let o = loadOverrides(storage);
      for (const [id, on] of Object.entries(siteSwitches(types, next.site))) o = setHideInApp(o, id, on);
      saveOverrides(o, storage);
      ovCache = null;
      if (!sameTypes(types, boardTypesNow())) {
        const fixed = ESP_PANEL_ROLES.find((r) => r.boxes && sameTypes(r.types, types));
        if (!fixed) { boardSet = types; writeBoardTypes(storage, types); }
        const next0 = fixed ? fixed.id : 'types';
        if (next0 === 'types' && role === 'types') retakeTypes();
        else { role = next0; writeRole(storage, role); applyRole(); }
      }
      session.overridesChanged();
    },
    /** Pick a mode (ESP_MODES): the tab's tile (no tab -- a link without one: its boxes). */
    setMode(id) { if (tab) tab.setMode(id); else { const m = ESP_MODES.find((x) => x.id === id); if (m) session.setContent(modeBoxes(m)); } },
    /** The alternate the swap flips to (a mode id), or null. */
    get alternate() { return altNow(); },
    /** The shared tab's state ({ mode, board, offSite, alt, onAlt, keys }), or null. */
    get tabState() { return tab?.state ?? null; },
    /** The types a role puts on the board (Auto: the role it resolves to now). */
    roleTypes: (r) => roleTypes(r === 'auto' ? resolveEspPanelRole(r, win.matchMedia?.bind(win)) : r),
    /** THE SWAP: the tab's (its mode <-> the alternate, and back to the set it left), the same as BOOT. Returns whether it
     *  swapped (false: no alternate). */
    swap() {
      if (!tab || !altNow()) return false;
      tab.swap();
      return true;
    },
    /** Settings' box mounts the tab in `host` (main/esp-panel-settings.js). */
    mountTab,
    connectBluetooth: () => link.connectBluetooth(),
    connectWifi: () => link.connectWebSocket(ESP_PANEL_WS_URL),
    disconnect: () => link.disconnect(),
    // refresh: a new label / kind changes no id, so the client sees no new shape
    overridesChanged: () => { keepDefault(); ovCache = null; link.refresh?.(); link.update(); syncHide(); syncTab(); },
    sectionPanels: topPanels,
    titleOf,
    storage,
    doc,
    win,
    renderSettings: () => settings?.redraw(),
    stop() {
      live = false;
      endHideGrace();
      stopPalette();
      leaveView();
      mode = null;
      if (applyHideInApp([], doc)) preview?.fitToBoard?.();
      for (const off of offs) off();
      tab?.destroy?.();
      tab = null;
      settings?.remove();
      headerConnect?.remove(); // the controls first: the link's last 'off' then starts no board check (hideWhenAway)
      screen.remove();
      headerSwap?.remove();
      link.destroy();
    },
  };
  settings = container ? renderEspPanelSettings(container, session) : null;
  if (!tab) mountTab(null); // no Settings box: the tab's state all the same (its keys, the swap, the Board menu's settings), no tab drawn (esp32-lab 4ec9221)
  headerConnect = mountHeaderConnect(link, doc, screen);
  headerSwap = mountHeaderSwap(doc, () => session.swap(), screen);
  syncSwap();
  applyRole();
  Promise.resolve(link.autoConnect?.()).catch((e) => console.warn('[esp-panel] autoConnect', e));
  return session;
}
