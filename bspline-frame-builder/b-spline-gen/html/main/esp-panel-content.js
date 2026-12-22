/**
 * main/esp-panel-content.js -- WHAT GOES ON THE BOARD, by CONTENT TYPE (Fred 2026-12-21: "the panels are all the same
 * type"; chosen by form, not by meaning), and the MODES: presets of the type boxes. Settings > ESP panel shows these at its
 * top (main/esp-panel-settings.js); everything finer (the role select, the rules, pins, Home's buttons, per-control picks,
 * per-page hide switches) is its Advanced fold, and keeps working as before.
 *
 * Each content type has two boxes:
 *   ON THE BOARD          the board shows it. Several on the board: one TAB each, across the board's top, in this table's
 *                         order (the client's own tab strip: one page per type); one alone: its page fills the board
 *                         (one page, so the board draws no tab strip and reserves no room for one).
 *   ALSO ON THE SITE      off: hidden in the app while the board is linked (main/esp-panel-hide.js, its switches `hide`;
 *                         back after the link-loss grace, ESP_HIDE_GRACE_MS, as every hide-in-app switch).
 * The boxes are NOT stored on their own: they are READ from the settings the Advanced controls write (the role, its board
 * types, the hide-in-app switches) and WRITTEN into them (main/esp-panel.js setContent), so the boxes and Advanced never
 * disagree. The roles each stand for a set of types (main/esp-panel.js ESP_PANEL_ROLES `types`); a set no fixed role
 * stands for is the 'types' role, its set stored per device (ESP_PANEL_BOARD_KEY).
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { ESP_HIDE_IN_APP, hideSwitchOn } from './esp-panel-hide.js';
import { layoutPicture } from './esp-panel-vendor/espPanel.js';
import { uiIconSvg } from '../core/icons.js';

/** Per device: the board's types while the role is 'types' (a JSON array of ESP_CONTENT_TYPES ids). */
export const ESP_PANEL_BOARD_KEY = 'bspline.espPanel.board';

/** DECLARED: where the app's window shows each content type in a layout picture (the client's layoutPicture `site`:
 *  regions in a 100 x 100 frame of the window). A region LEAVES the site (a dashed box) when `leaves` of its types are off
 *  the site: 'all' (the top bar: Tools and Actions both) or 'any' (the view: the canvas or the layer list). */
export const ESP_SITE_REGIONS = Object.freeze({
  top: Object.freeze({ x: 0, y: 0, w: 100, h: 10, leaves: 'all' }),
  sidebar: Object.freeze({ x: 0, y: 18, w: 30, h: 82, leaves: 'all' }),
  view: Object.freeze({ x: 34, y: 18, w: 66, h: 82, fill: '#cfe6f5', leaves: 'any' }),
});

/** DECLARED: the content types, in tab order. `hide`: the hide-in-app switches (main/esp-panel-hide.js ESP_HIDE_IN_APP,
 *  switch id = its page) its "also on the site" box writes (off = every one of them on); `pages`: the hide pages it puts on
 *  the board while it is there; `tab`: the board tab's title (16 characters at most, SPEC); `glyph`: its picture on the
 *  board in a layout picture (core/icons.js UI_ICONS, Lucide); `region`: where it sits in the app's window
 *  (ESP_SITE_REGIONS). */
export const ESP_CONTENT_TYPES = Object.freeze([
  Object.freeze({ id: 'panels', glyph: 'esp-panels', region: 'sidebar', label: 'Panels', tab: 'Panels', title: 'Every panel (the sidebar\'s sections, the 2D editor\'s settings), browsed on the board through its menu',
    hide: Object.freeze(['sidebar']), pages: Object.freeze(['sidebar']) }),
  Object.freeze({ id: 'tools', glyph: 'esp-tools', region: 'top', label: 'Tools', tab: 'Tools', title: 'The 2D editor\'s top bar: its tools and the tool\'s settings row (stroke width, size, colour...), while the editor is open',
    hide: Object.freeze(['tools', 'options']), pages: Object.freeze(['tools', 'options']) }),
  Object.freeze({ id: 'layers', glyph: 'esp-layers', region: 'view', label: 'Layers', tab: 'Layers', title: 'The list of features and their layers (the same list in 2D and 3D); a tap opens the 2D editor on it, selected',
    hide: Object.freeze(['layers']), pages: Object.freeze(['layers']) }),
  Object.freeze({ id: 'view3d', glyph: 'esp-view3d', region: 'view', label: '3D view', tab: '3D view', title: 'The 3D preview\'s picture',
    hide: Object.freeze(['view3d']), pages: Object.freeze(['view3d']) }),
  Object.freeze({ id: 'canvas', glyph: 'esp-canvas', region: 'view', label: '2D canvas', tab: 'Canvas', title: 'The 2D editor\'s drawing canvas: draw on the board with a finger, while the editor is open',
    hide: Object.freeze(['canvas']), pages: Object.freeze(['canvas']) }),
  Object.freeze({ id: 'actions', glyph: 'esp-actions', region: 'top', label: 'Actions', tab: 'Actions', title: 'The header\'s buttons: Undo / Redo, Generate, Download / Send; in the 2D editor its Undo / Redo, Cancel and Apply',
    hide: Object.freeze(['actions']), pages: Object.freeze(['actions']) }),
]);
const TYPE_IDS = ESP_CONTENT_TYPES.map((t) => t.id);
const BOARD_SET = Object.freeze(['panels', 'tools', 'layers', 'actions']);

/** DECLARED: the modes, presets of the boxes (Fred 2026-12-21). `board`: the types on the board; `offSite`: of those, the
 *  ones hidden in the app while linked. A type not on the board leaves its site box as it is. */
export const ESP_MODES = Object.freeze([
  // off the site (owner 2026-12-21: "in that mode the 3D is on the board only"): the board draws the piece itself (its
  // 'model' widget, core/preview boardMesh), so the site's view leaves the layout and the panels take its room
  Object.freeze({ id: 'preview', label: '3D preview', title: 'The 3D view on the board only (turn it with a finger, zoom it): it leaves the site, the panels take its room', board: Object.freeze(['view3d']), offSite: Object.freeze(['view3d']) }),
  Object.freeze({ id: 'remote', label: 'Remote', title: 'Panels, Tools, Layers and Actions on the board, one tab each; everything stays on the site too', board: BOARD_SET, offSite: Object.freeze([]) }),
  Object.freeze({ id: 'fusionCompact', label: 'Fusion compact', title: 'Panels, Tools, Layers and Actions on the board, and off the site: the site keeps only the view', board: BOARD_SET, offSite: BOARD_SET }),
  Object.freeze({ id: 'canvas', label: 'Canvas', title: 'Draw on the board: the 2D editor\'s canvas, off the site (the site keeps its tools and panels)', board: Object.freeze(['canvas']), offSite: Object.freeze(['canvas']) }),
  // off the site (owner 2026-12-21, "anything that we can click can go in the board"): the board's Layers page has every
  // click of the editor's list -- each row's ... menu, + Add feature, Move up / down (main/esp-panel-items.js) -- so the
  // site's list can leave; only the finger drag stays app-only (the board moves rows with Move up / down)
  Object.freeze({ id: 'layers', label: 'Layers', title: 'The layer list on the board (its menus, + Add feature, Move up / down), off the site', board: Object.freeze(['layers']), offSite: Object.freeze(['layers']) }),
]);
/** What the mode line says when no mode matches: the Auto role (today's default, a role of its own), or any other set. */
/** DECLARED (owner 2026-12-21: "Auto is too much"; "I'd go with layers"): the mode an UNTOUCHED device starts in -- no
 *  role, no board set, no hide-in-app switch stored -- on a phone and a computer alike. Read as the default, never written
 *  until the user changes something (main/esp-panel.js keepDefault); a device with stored settings keeps them (Auto stays
 *  the role a stored device without one resolves to, and a role in Advanced). */
export const ESP_DEFAULT_MODE = 'layers';
export const ESP_MODE_AUTO = Object.freeze({ id: 'auto', label: 'Auto (default)', title: 'The default: on a phone-size screen the 3D view, otherwise the Palette menu (Advanced > Board shows)' });
export const ESP_MODE_CUSTOM = Object.freeze({ id: 'custom', label: 'Custom', title: 'Set by hand: the boxes below, or Advanced' });

/** Type ids in table order, unknown ones dropped. */
export const orderTypes = (ids) => TYPE_IDS.filter((id) => (ids || []).includes(id));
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
 *  apart, as the Tools pair can be). */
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
/** The mode line: the matching mode, else Auto when the role is Auto, else Custom. */
export const modeLabelOf = (state, role) => modeOf(state) || (role === 'auto' ? ESP_MODE_AUTO : ESP_MODE_CUSTOM);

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

// ---- the tile pictures: the client's layoutPicture (esp32-lab 0cef26c), fed from the table ----
/** The picture of boxes ({ board, site }): one glyph per type on the board in tab order, the app's window with each
 *  region dashed where its types leave the site (ESP_SITE_REGIONS `leaves`). */
export function layoutOf({ board, site }, width = 64) {
  const off = (t) => board.includes(t.id) && site?.[t.id] === false;
  const regions = Object.entries(ESP_SITE_REGIONS).map(([id, r]) => {
    const ts = ESP_CONTENT_TYPES.filter((t) => t.region === id);
    const leaves = r.leaves === 'all' ? ts.length > 0 && ts.every(off) : ts.some(off);
    const { leaves: _rule, ...box } = r;
    return leaves ? { ...box, leaves: true } : box;
  });
  const glyphOf = (id) => uiIconSvg(ESP_CONTENT_TYPES.find((t) => t.id === id).glyph) || '';
  return layoutPicture({ board: orderTypes(board).map(glyphOf), site: regions, width });
}
/** A mode's small picture (SVG markup). */
export const modePicture = (mode) => layoutOf(modeBoxes(mode));

// ---- the ALTERNATE (owner 2026-12-21: flip between two layouts quickly, e.g. the canvas on the board vs the menus on it) ----
/** Per device, next to ESP_PANEL_BOARD_KEY: the alternate the swap flips to. ABSENT = no alternate (an untouched device
 *  stores nothing and behaves as before: no swap button, no menu row, no key). JSON, one of:
 *    { mode: '<ESP_MODES id>' }          picked in Settings: a swap applies it exactly as that mode's tile does
 *    { set: { role, board, site } }      what the last swap left behind: the whole set as it was (ESP_SWAP_SET)
 * THE SWAP RULE (the simplest that keeps both sides exact, a Custom one included): a swap first takes the set in force
 * (the role, the 'types' role's board set, and every content type's hide-in-app switch as STORED -- true / false / absent,
 * so a 'mixed' Tools pair or a switch never touched comes back as it was), stores it as the new alternate, then applies the
 * old alternate (a mode: its tile; a set: written back as it was taken). Swapping twice is therefore the identity: what
 * the second swap applies is exactly what the first one took. Pins, rules, Home, the per-section switches are not part of
 * a set: they stay as the user left them whichever side is on. */
export const ESP_PANEL_ALT_KEY = 'bspline.espPanel.alt';
/** DECLARED: what a set holds -- the role, the board set, and these hide-in-app switches (every content type's `hide`). */
export const ESP_SWAP_SET = Object.freeze({ switches: Object.freeze([...new Set(ESP_CONTENT_TYPES.flatMap((t) => t.hide))]) });
/** The Settings picker's "no alternate" choice, and the name a stored set that matches no mode shows. */
export const ESP_ALT_NONE = Object.freeze({ id: 'none', label: 'None', title: 'No alternate: no swap button' });
export const ESP_ALT_CUSTOM = Object.freeze({ id: 'custom', label: 'Custom (as it was)', title: 'The set in force before the last swap, kept exactly (a hand-set one too)' });

/** The stored alternate ({ mode } | { set }), or null when none is stored (or it cannot be read). */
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
/** Store the alternate (null: none -- the key goes, as on a device that never had one). */
export function writeAlternate(storage, alt) {
  try { if (alt) storage?.setItem(ESP_PANEL_ALT_KEY, JSON.stringify(alt)); else storage?.removeItem(ESP_PANEL_ALT_KEY); } catch (_) { /* not remembered */ }
}
/** A set's boxes ({ board, site }): `roleTypes(role)` the types a role puts on the board (main/esp-panel.js). */
export const setBoxes = (set, roleTypes) => contentState(set.role === 'types' ? (set.board ?? []) : roleTypes(set.role), set.site || {});
/** What the alternate shows as in Settings: its mode, the mode a stored set matches, else ESP_ALT_CUSTOM (none: ESP_ALT_NONE). */
export function alternateLabel(alt, roleTypes) {
  if (!alt) return ESP_ALT_NONE;
  if (alt.mode) return ESP_MODES.find((m) => m.id === alt.mode);
  return modeOf(setBoxes(alt.set, roleTypes)) || ESP_ALT_CUSTOM;
}
