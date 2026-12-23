/**
 * main/esp-panel-content.js -- WHAT GOES ON THE BOARD, by CONTENT TYPE (Fred 2026-12-21: "the panels are all the same
 * type"; chosen by form, not by meaning), and the MODES: presets of the type boxes. Settings > ESP panel shows these at its
 * top in the SHARED ESP TAB (the client's link.boardSettings, owner 2026-12-22; fed from these tables, below); everything finer (the role select, the rules, pins, Home's buttons, per-control picks,
 * per-page hide switches) is its Advanced fold, and keeps working as before.
 *
 * Each content type has two boxes:
 *   ON THE BOARD          the board shows it. Several on the board: one TAB each, across the board's top, in this table's
 *                         order (the client's own tab strip: one page per type); one alone: its page fills the board
 *                         (one page, so the board draws no tab strip and reserves no room for one).
 *   ALSO ON THE SITE      (the tab's "Off the app", the other way round) off: hidden in the app while the board is linked (main/esp-panel-hide.js, its switches `hide`;
 *                         back after the link-loss grace, ESP_HIDE_GRACE_MS, as every hide-in-app switch).
 * The boxes are NOT stored on their own: they are READ from the settings the Advanced controls write (the role, its board
 * types, the hide-in-app switches) and WRITTEN into them (main/esp-panel.js setContent), so the boxes and Advanced never
 * disagree. The roles each stand for a set of types (main/esp-panel.js ESP_PANEL_ROLES `types`); a set no fixed role
 * stands for is the 'types' role, its set stored per device (ESP_PANEL_BOARD_KEY).
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { ESP_HIDE_IN_APP, hideSwitchOn } from './esp-panel-hide.js';
import { MOBILE_QUERY } from '../editor/breakpoints.js';

/** Per device: the board's types while the role is 'types' (a JSON array of ESP_CONTENT_TYPES ids). */
export const ESP_PANEL_BOARD_KEY = 'bspline.espPanel.board';

/** DECLARED: the app's window in the layout picture, per SCREEN SIZE (owner 2026-12-23: "it should only be screen size phone,
 *  pc, tablet maybe", "Fusion is just a screen size"; the client's boardSettings `window`, esp32-lab 8b0127b). The app has
 *  TWO layouts and the picture draws those two: stacked (the view over the sidebar: a phone, an upright tablet -- measured
 *  2026-12-23 at 820 x 1180 and 768 x 1024: the same stack as a phone) and side by side (a PC, the Fusion palette):
 *  `shape` the client's window ('wide' a PC window, 'phone' upright), then its three regions in a 100 x 100 frame of the
 *  window: the header (`top`), the sidebar, the 3D view (`view`). The regions are what never moves (the window's `parts`,
 *  drawn faint) and where each content type sits (its `site`, its share of its region: typeSite); windowLayout picks the
 *  layout. MEASURED, not guessed (2026-12-22, a fresh page in headless Chrome, getBoundingClientRect / the window):
 *  .cad-navbar, .cad-sidebar, .cad-viewport (the 10 px #resizer between them is the gap) --
 *    pc     a browser, 1280 x 800:     header h 4.5; sidebar x 0 w 20.3; view x 21.1 w 78.9 (both y 4.5 to 100)
 *           (the Fusion palette, 1000 x 850, is the same layout: sidebar w 26, view x 27 w 73; drawn as the pc)
 *    phone  390 x 844 (the sidebar under the view): header h 6.3; view y 6.3 h 28.1; sidebar y 35.8 to 100
 *  The header row is DRAWN 14 high in every layout (measured 4.2 to 6.3: too thin for its two types' icons, Tools and
 *  Actions, to read; 9 until esp32-lab de19612 drew a type's icon in its box, which shows none in a box too thin), the rows
 *  under it starting at 14 (the phone's view keeps its measured bottom, 34.4). The 2D editor is no region: it opens as a
 *  modal over the whole window (#svgEditorModal, 0 0 100 100 at every size), so its types (Tools, Layers, Canvas) keep
 *  the region of the frame they stand for. Literals, not read live from the DOM: the picture shows the app's own layout,
 *  not the moment's (a dragged resizer, a closed sidebar, the editor open), and a test page has no layout. */
export const ESP_SITE_REGIONS = Object.freeze({
  pc: Object.freeze({
    shape: 'wide',
    top: Object.freeze({ x: 0, y: 0, w: 100, h: 14 }),
    sidebar: Object.freeze({ x: 0, y: 14, w: 20.3, h: 86 }),
    view: Object.freeze({ x: 21.1, y: 14, w: 78.9, h: 86, fill: '#cfe6f5' }),
  }),
  phone: Object.freeze({
    shape: 'phone',
    top: Object.freeze({ x: 0, y: 0, w: 100, h: 14 }),
    view: Object.freeze({ x: 0, y: 14, w: 100, h: 20.4, fill: '#cfe6f5' }),
    sidebar: Object.freeze({ x: 0, y: 35.8, w: 100, h: 64.2 }),
  }),
});
const WINDOW_REGIONS = Object.freeze(['top', 'sidebar', 'view']);
/** DECLARED: the screen sizes, smallest first: a size whose `query` matches wins, the last (no query) is the rest. By the
 *  screen only (the app's own stacking query), never by the place (a browser, the Fusion palette). */
export const ESP_WINDOW_SIZES = Object.freeze([
  Object.freeze({ id: 'phone', query: MOBILE_QUERY }), // the app's own stacking rule (editor/breakpoints.js, layout-app.css)
  Object.freeze({ id: 'pc' }),
]);
/** The window's layout: the first ESP_WINDOW_SIZES entry whose query `matches(query)` says true. */
export const windowLayout = (matches = () => false) => (ESP_WINDOW_SIZES.find((z) => !z.query || matches(z.query)) ?? ESP_WINDOW_SIZES.at(-1)).id;
/** The tab's `window` for a layout: { shape, parts }, the parts its regions without their colour. */
export const espWindow = (layout) => { const L = ESP_SITE_REGIONS[layout];
  return { shape: L.shape, parts: WINDOW_REGIONS.map((k) => L[k]).map(({ x, y, w, h }) => ({ x, y, w, h })) }; };

/** DECLARED: the content types, in tab order. `hide`: the hide-in-app switches (main/esp-panel-hide.js ESP_HIDE_IN_APP,
 *  switch id = its page) its "also on the site" box writes (off = every one of them on); `pages`: the hide pages it puts on
 *  the board while it is there; `tab`: the board tab's title (16 characters at most, SPEC); `kind`: its shared panel type
 *  (the client's PANEL_TYPES, esp32-lab fb5199c, Fred 2026-12-23: one name and one icon per kind of panel across apps -- the
 *  icon comes from there; our `label` still wins); `region`: where it sits in the app's window
 *  (ESP_SITE_REGIONS, per layout), or null: nowhere in the main window, so the picture draws no site for it (Layers: the
 *  list it hides is the 2D editor's, and the picture is the main window; owner 2026-12-23 "Is that really layers" -- the
 *  sidebar's Features cards are Panels, not the list). */
export const ESP_CONTENT_TYPES = Object.freeze([
  Object.freeze({ id: 'panels', kind: 'menu', region: 'sidebar', label: 'Panels', tab: 'Panels', title: 'Every panel (the sidebar\'s sections, the 2D editor\'s settings), browsed on the board through its menu',
    hide: Object.freeze(['sidebar']), pages: Object.freeze(['sidebar']) }),
  // the 2D editor's top bar as TWO types (owner 2026-12-23, the editor redesign step 2: "Tools and toolbar can be different
  // things"): its tool buttons (kind 'toolbar') and the armed tool's / the selection's settings row (kind 'settings'). The one
  // type before ('tools') is read as both (ESP_TYPE_SPLITS); their hide switches are the old pair's, one each
  Object.freeze({ id: 'toolbar', kind: 'toolbar', region: 'top', label: 'Tools', tab: 'Tools', title: 'The 2D editor\'s tools: its top bar\'s tool buttons, while the editor is open',
    hide: Object.freeze(['tools']), pages: Object.freeze(['tools']) }),
  Object.freeze({ id: 'toolSettings', kind: 'settings', region: 'top', label: 'Tool settings', tab: 'Tool settings', title: 'The 2D editor\'s tool settings: the armed tool\'s or the selected shape\'s settings row (stroke width, colour, size...), while the editor is open',
    hide: Object.freeze(['options']), pages: Object.freeze(['options']) }),
  Object.freeze({ id: 'layers', kind: 'layers', region: null, label: 'Layers', tab: 'Layers', title: 'The list of features and their layers (the same list in 2D and 3D); a tap opens the 2D editor on it, selected',
    hide: Object.freeze(['layers']), pages: Object.freeze(['layers']) }),
  Object.freeze({ id: 'view3d', kind: 'view3d', region: 'view', label: '3D view', tab: '3D view', title: 'The 3D preview\'s picture',
    hide: Object.freeze(['view3d']), pages: Object.freeze(['view3d']) }),
  Object.freeze({ id: 'canvas', kind: 'canvas', region: 'view', label: '2D canvas', tab: 'Canvas', title: 'The 2D editor\'s drawing canvas: draw on the board with a finger, while the editor is open',
    hide: Object.freeze(['canvas']), pages: Object.freeze(['canvas']) }),
  Object.freeze({ id: 'actions', kind: 'actions', region: 'top', label: 'Actions', tab: 'Actions', title: 'The header\'s buttons: Undo / Redo, Generate, Download / Send; in the 2D editor its Undo / Redo, Cancel and Apply',
    hide: Object.freeze(['actions']), pages: Object.freeze(['actions']) }),
]);
const TYPE_IDS = ESP_CONTENT_TYPES.map((t) => t.id);
/** DECLARED: a type id stored before a type was split, and the types it stands for now. Read in ONE place (expandTypes,
 *  under orderTypes: every stored set, mode, alternate and tab state goes through it), never rewritten in storage: an old
 *  stored set holding 'tools' puts both halves of the editor's top bar on the board. */
export const ESP_TYPE_SPLITS = Object.freeze({ tools: Object.freeze(['toolbar', 'toolSettings']) });
/** Type ids with every split id read as the types it stands for (ESP_TYPE_SPLITS). */
export const expandTypes = (ids) => (Array.isArray(ids) ? ids : []).flatMap((id) => ESP_TYPE_SPLITS[id] ?? [id]);
const BOARD_SET = Object.freeze(['panels', 'toolbar', 'toolSettings', 'layers', 'actions']);

/** DECLARED: the modes, presets of the boxes (Fred 2026-12-21). `board`: the types on the board; `offSite`: of those, the
 *  ones hidden in the app while linked. A type not on the board leaves its site box as it is. */
export const ESP_MODES = Object.freeze([
  // off the site (owner 2026-12-21: "in that mode the 3D is on the board only"): the board draws the piece itself (its
  // 'model' widget, core/preview boardMesh), so the site's view leaves the layout and the panels take its room
  Object.freeze({ id: 'preview', label: '3D preview', title: 'The 3D view on the board only (turn it with a finger, zoom it): it leaves the site, the panels take its room', board: Object.freeze(['view3d']), offSite: Object.freeze(['view3d']) }),
  // owner 2026-12-23 "I want modes to remove the panels they show, unless the board misses important features": Remote
  // takes its four off the site (it kept them before), which made it the old 'Fusion compact' -- that one goes ("Fusion is
  // just a screen size": no mode is named for a place; the picture follows the screen size, windowLayout)
  Object.freeze({ id: 'remote', label: 'Remote', title: 'Panels, Tools, Tool settings, Layers and Actions on the board, one tab each, and off the site: the site keeps only the view', board: BOARD_SET, offSite: BOARD_SET }),
  Object.freeze({ id: 'canvas', label: 'Canvas', title: 'Draw on the board: the 2D editor\'s canvas, off the site (the site keeps its tools and panels)', board: Object.freeze(['canvas']), offSite: Object.freeze(['canvas']) }),
  // off the site (owner 2026-12-21, "anything that we can click can go in the board"): the board's Layers page has every
  // click of the editor's list -- each row's ... menu, + Add feature, Move up / down (main/esp-panel-items.js) -- so the
  // site's list can leave; only the finger drag stays app-only (the board moves rows with Move up / down)
  Object.freeze({ id: 'layers', label: 'Layers', title: 'The layer list on the board (its menus, + Add feature, Move up / down), off the site', board: Object.freeze(['layers']), offSite: Object.freeze(['layers']) }),
]);
/** DECLARED (owner 2026-12-21: "Auto is too much"; "I'd go with layers"): the mode an UNTOUCHED device starts in -- no
 *  role, no board set, no hide-in-app switch stored -- on a phone and a computer alike. Read as the default, never written
 *  until the user changes something (main/esp-panel.js keepDefault); a device with stored settings keeps them (Auto stays
 *  the role a stored device without one resolves to, and a role in Advanced). */
export const ESP_DEFAULT_MODE = 'layers';

/** Type ids in table order, an old split id read as its types (ESP_TYPE_SPLITS), unknown ones dropped. */
export const orderTypes = (ids) => { const all = expandTypes(ids); return TYPE_IDS.filter((id) => all.includes(id)); };
export const sameTypes = (a, b) => { const x = orderTypes(a), y = orderTypes(b); return x.length === y.length && x.every((id, i) => id === y[i]); };

/** The stored board types (the 'types' role's), or null when none is stored. */
export function readBoardTypes(storage) {
  try {
    const raw = storage?.getItem(ESP_PANEL_BOARD_KEY);
    if (raw == null) return null;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? orderTypes(v) : null;
  } catch (_) { return null; }
}
export function writeBoardTypes(storage, ids) { try { storage?.setItem(ESP_PANEL_BOARD_KEY, JSON.stringify(orderTypes(ids))); } catch (_) { /* not remembered */ } }

const switchDefault = (id) => ESP_HIDE_IN_APP.find((r) => r.page === id)?.defaultOn === true;
/** A type's "also on the site" box from the hide switches: true (none on), false (all on), or 'mixed' (Advanced set them
 *  apart). */
export function siteOf(type, hideInApp) {
  const t = typeof type === 'string' ? ESP_CONTENT_TYPES.find((x) => x.id === type) : type;
  const on = t.hide.map((id) => hideSwitchOn(hideInApp, id, switchDefault(id)));
  return on.every((x) => !x) ? true : on.every(Boolean) ? false : 'mixed';
}

/** The 12 boxes now: { board: [type ids], site: { [type id]: true | false | 'mixed' } }. `board`: the role's types (main/
 *  esp-panel.js boardTypesNow). */
export const contentState = (board, hideInApp) => ({ board: orderTypes(board), site: Object.fromEntries(ESP_CONTENT_TYPES.map((t) => [t.id, siteOf(t, hideInApp)])) });

/** The mode the boxes match: the types on the board, and the site box of each of them (a type off the board shows nothing,
 *  so its site box does not count); else null. */
export function modeOf(state) {
  return ESP_MODES.find((m) => sameTypes(m.board, state.board) && m.board.every((id) => state.site[id] === !m.offSite.includes(id))) || null;
}

/** A mode as boxes: its board types, each one's site box. */
export const modeBoxes = (mode) => ({ board: [...mode.board], site: Object.fromEntries(mode.board.map((id) => [id, !mode.offSite.includes(id)])) });

/** The hide-in-app switches the boxes write: for each type on the board, its site box (off = its switches on). Pure. */
export function siteSwitches(board, site) {
  const out = {};
  for (const id of orderTypes(board)) {
    const s = site?.[id];
    if (typeof s !== 'boolean') continue; // 'mixed' / unset: Advanced's own values stay
    for (const sw of ESP_CONTENT_TYPES.find((t) => t.id === id).hide) out[sw] = !s;
  }
  return out;
}


// ---- the SHARED ESP TAB (esp32-lab 1a0f0b2: link.boardSettings, panel/INTEGRATING.md "The shared ESP tab"; owner
// 2026-12-22 "Ok move to shared setting"): the tab every app using the ESP panel shows the same way -- the connect
// control, a tile per mode, per type "On the board" and "Off the app", the mode the swap flips to, what BOOT and PWR do.
// It is fed from the tables above (ESP_MODES are passed as they are: id, label, title, board, offSite). main/esp-panel.js
// mounts it and keeps it in step with the settings Advanced writes.
/** DECLARED (owner 2026-12-22, "Utilise boot button seulement pour l'instant"): the board keys' choices for a device
 *  that has none stored -- BOOT (1) = the swap, PWR (2) = nothing. The user changes them in the tab. */
export const ESP_TAB_KEYS = Object.freeze({ 1: 'swap', 2: 'none' });
/** DECLARED: how a region's types share it in the picture (owner 2026-12-23, the Canvas mode's picture showed the canvas as a
 *  third of the view: "Right i thought so"). 'turns': they take turns in the same place, each gets the whole region (the
 *  3D view and the 2D canvas both fill the view); 'stack': one under the other in table order (the sidebar); 'side': side by side in table order (the header: the editor's tools, the buttons). */
export const ESP_REGION_SHARE = Object.freeze({ top: 'side', sidebar: 'stack', view: 'turns' });
/** A type's rectangle in the app's window (the tab's `site`, layoutPicture regions): its region of ESP_SITE_REGIONS in
 *  `layout`, shared among the region's types as ESP_REGION_SHARE says (one rectangle per type: the tab dashes a type's own). */
export function typeSite(type, layout = 'pc') {
  if (!type.region) return null; // no site in the main window: the client draws none (it skips a type without one)
  const r = ESP_SITE_REGIONS[layout][type.region], same = ESP_CONTENT_TYPES.filter((t) => t.region === type.region);
  const i = same.indexOf(type), fill = r.fill ? { fill: r.fill } : {}, share = ESP_REGION_SHARE[type.region];
  if (share === 'turns') return { x: r.x, y: r.y, w: r.w, h: r.h, ...fill };
  if (share === 'stack') { const h = r.h / same.length; return { x: r.x, y: r.y + i * h, w: r.w, h, ...fill }; }
  const w = r.w / same.length;
  return { x: r.x + i * w, y: r.y, w, h: r.h, ...fill };
}
/** In a region whose types take turns (ESP_REGION_SHARE 'turns': one box for all), the ONE type that draws there now: the
 *  first of them on the board (`board`: the set the tab draws), else the first in table order -- one box, one icon
 *  (esp32-lab de19612 draws a type's icon in its box; two identical boxes would stack darker). Other regions: every type. */
export const drawsSite = (type, board = []) => {
  if (ESP_REGION_SHARE[type.region] !== 'turns') return true;
  const same = ESP_CONTENT_TYPES.filter((t) => t.region === type.region);
  return (same.find((t) => board.includes(t.id)) ?? same[0]) === type;
};
/** The tab's `types`: each content type with its shared `kind` (the client's PANEL_TYPES gives the icon) and its `site`
 *  as a function the client calls on every draw with the set it draws (esp32-lab 9e2e8a0: site({ board, offSite })): its
 *  box in the layout `layout()` gives, or null (no box: drawsSite). */
export const tabTypes = (layout = () => 'pc') => ESP_CONTENT_TYPES.map((t) => ({ id: t.id, kind: t.kind, label: t.label,
  site: ({ board = [] } = {}) => (drawsSite(t, board) ? typeSite(t, layout()) : null) }));
/** Boxes ({ board, site }) as the tab holds them: the types on the board, those of them off the app (site false), and
 *  those only partly off ('mixed': Advanced set a type's switches apart -- the tab's half-ticked box, esp32-lab d22252d). */
export const tabBoxes = (content) => {
  const board = orderTypes(content.board);
  return { board, offSite: board.filter((id) => content.site?.[id] === false), partOff: board.filter((id) => content.site?.[id] === 'mixed') };
};

// ---- the SWAP's sets (owner 2026-12-21; the tab's swap since 2026-12-22): the main side kept EXACTLY ----
/** DECLARED: what a set holds -- the role, the board set, and these hide-in-app switches (every content type's `hide`),
 *  each as STORED (true / false / absent). The tab keeps it with the swap's way back (its snapshot()) and hands it back
 *  (onChange swapped 'back'); a Custom alternate carries one too (swapped 'to'). main/esp-panel.js setNow / applySet.
 *  Pins, rules, Home, the per-section switches are not part of a set: they stay as the user left them. */
export const ESP_SWAP_SET = Object.freeze({ switches: Object.freeze([...new Set(ESP_CONTENT_TYPES.flatMap((t) => t.hide))]) });
/** A set's boxes ({ board, site }): `roleTypes(role)` the types a role puts on the board (main/esp-panel.js). */
export const setBoxes = (set, roleTypes) => contentState(set.role === 'types' ? (set.board ?? []) : roleTypes(set.role), set.site || {});

// ---- LEGACY: the alternate before the shared tab (owner 2026-12-21), carried into the tab once ----
/** Per device, the alternate the swap flipped to, before the shared tab held it. JSON, one of
 *    { mode: '<ESP_MODES id>' }          picked in Settings
 *    { set: { role, board, site } }      what the last swap left behind (ESP_SWAP_SET)
 * Read once by the carry-over (main/esp-panel.js carryOver), which hands it to the tab (tab.set) and then removes it. */
export const ESP_PANEL_ALT_KEY = 'bspline.espPanel.alt';
/** The stored legacy alternate ({ mode } | { set }), or null. */
export function readAlternate(storage) {
  try {
    const raw = storage?.getItem(ESP_PANEL_ALT_KEY);
    if (raw == null) return null;
    const v = JSON.parse(raw);
    if (v && typeof v.mode === 'string' && ESP_MODES.some((m) => m.id === v.mode)) return { mode: v.mode };
    if (v && v.set && typeof v.set === 'object' && typeof v.set.role === 'string') return { set: v.set };
    return null;
  } catch (_) { return null; }
}
/** The legacy alternate as the tab's `alt`: a picked mode -> its id; a set a mode matches -> that mode's id; any other set
 *  -> a Custom alternate { board, offSite, partOff, label: 'Custom', app: the set } (the swap applies the set exactly).
 *  `roleTypes(role)`: the types a role puts on the board. */
export function carryAlternate(old, roleTypes) {
  if (!old) return null;
  if (old.mode) return old.mode;
  const boxes = setBoxes(old.set, roleTypes);
  const m = modeOf(boxes);
  return m ? m.id : { ...tabBoxes(boxes), label: 'Custom', app: old.set };
}
