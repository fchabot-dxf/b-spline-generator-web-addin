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

/** Per device: the board's types while the role is 'types' (a JSON array of ESP_CONTENT_TYPES ids). */
export const ESP_PANEL_BOARD_KEY = 'bspline.espPanel.board';

/** DECLARED: the content types, in tab order. `hide`: the hide-in-app switches (main/esp-panel-hide.js ESP_HIDE_IN_APP,
 *  switch id = its page) its "also on the site" box writes (off = every one of them on); `pages`: the hide pages it puts on
 *  the board while it is there; `tab`: the board tab's title (16 characters at most, SPEC). */
export const ESP_CONTENT_TYPES = Object.freeze([
  Object.freeze({ id: 'panels', label: 'Panels', tab: 'Panels', title: 'Every panel (the sidebar\'s sections, the 2D editor\'s settings), browsed on the board through its menu',
    hide: Object.freeze(['sidebar']), pages: Object.freeze(['sidebar']) }),
  Object.freeze({ id: 'tools', label: 'Tools', tab: 'Tools', title: 'The 2D editor\'s top bar: its tools and the tool\'s settings row (stroke width, size, colour...), while the editor is open',
    hide: Object.freeze(['tools', 'options']), pages: Object.freeze(['tools', 'options']) }),
  Object.freeze({ id: 'layers', label: 'Layers', tab: 'Layers', title: 'The list of features and their layers (the same list in 2D and 3D); a tap selects one and opens its settings',
    hide: Object.freeze(['layers']), pages: Object.freeze(['layers']) }),
  Object.freeze({ id: 'view3d', label: '3D view', tab: '3D view', title: 'The 3D preview\'s picture',
    hide: Object.freeze(['view3d']), pages: Object.freeze(['view3d']) }),
  Object.freeze({ id: 'canvas', label: '2D canvas', tab: 'Canvas', title: 'The 2D editor\'s drawing canvas: draw on the board with a finger, while the editor is open',
    hide: Object.freeze(['canvas']), pages: Object.freeze(['canvas']) }),
  Object.freeze({ id: 'actions', label: 'Actions', tab: 'Actions', title: 'The header\'s buttons: Undo / Redo, Generate, Download / Send; in the 2D editor its Undo / Redo, Cancel and Apply',
    hide: Object.freeze(['actions']), pages: Object.freeze(['actions']) }),
]);
const TYPE_IDS = ESP_CONTENT_TYPES.map((t) => t.id);
const BOARD_SET = Object.freeze(['panels', 'tools', 'layers', 'actions']);

/** DECLARED: the modes, presets of the boxes (Fred 2026-12-21). `board`: the types on the board; `offSite`: of those, the
 *  ones hidden in the app while linked. A type not on the board leaves its site box as it is. */
export const ESP_MODES = Object.freeze([
  Object.freeze({ id: 'preview', label: '3D preview', title: 'The board shows the 3D view; nothing leaves the site', board: Object.freeze(['view3d']), offSite: Object.freeze([]) }),
  Object.freeze({ id: 'remote', label: 'Remote', title: 'Panels, Tools, Layers and Actions on the board, one tab each; everything stays on the site too', board: BOARD_SET, offSite: Object.freeze([]) }),
  Object.freeze({ id: 'fusionCompact', label: 'Fusion compact', title: 'Panels, Tools, Layers and Actions on the board, and off the site: the site keeps only the view', board: BOARD_SET, offSite: BOARD_SET }),
  Object.freeze({ id: 'canvas', label: 'Canvas', title: 'Draw on the board: the 2D editor\'s canvas, off the site (the site keeps its tools and panels)', board: Object.freeze(['canvas']), offSite: Object.freeze(['canvas']) }),
  Object.freeze({ id: 'layers', label: 'Layers', title: 'The layer list on the board, off the site', board: Object.freeze(['layers']), offSite: Object.freeze(['layers']) }),
]);
/** What the mode line says when no mode matches: the Auto role (today's default, a role of its own), or any other set. */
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

// ---- the tile pictures: drawn from the table (the board on the left, the site on the right) ----
const GLYPH = Object.freeze({
  panels: (x, y, w) => `<path d="M${x + 3} ${y + 4}h${w - 6}M${x + 3} ${y + 8}h${w - 6}M${x + 3} ${y + 12}h${w - 9}" stroke="currentColor" stroke-width="1.4"/>`,
  tools: (x, y) => `<rect x="${x + 3}" y="${y + 3}" width="5" height="5" rx="1" fill="currentColor"/><rect x="${x + 10}" y="${y + 3}" width="5" height="5" rx="1" fill="none" stroke="currentColor"/><rect x="${x + 3}" y="${y + 10}" width="5" height="5" rx="1" fill="none" stroke="currentColor"/>`,
  layers: (x, y, w) => `<path d="M${x + w / 2} ${y + 3}l${w / 2 - 3} 4-${w / 2 - 3} 4-${w / 2 - 3}-4z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M${x + 3} ${y + 11}l${w / 2 - 3} 4 ${w / 2 - 3}-4" fill="none" stroke="currentColor" stroke-width="1.2"/>`,
  view3d: (x, y, w) => `<path d="M${x + w / 2} ${y + 3}l6 3.5v7l-6 3.5-6-3.5v-7z M${x + w / 2} ${y + 10}v7 M${x + w / 2} ${y + 10}l6-3.5 M${x + w / 2} ${y + 10}l-6-3.5" fill="none" stroke="currentColor" stroke-width="1.2"/>`,
  canvas: (x, y, w) => `<path d="M${x + 3} ${y + 14}c3-9 6 4 ${w / 2 - 2}-6s4 6 ${w / 2 - 6}-1" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  actions: (x, y, w) => `<rect x="${x + 3}" y="${y + 6}" width="${w - 6}" height="6" rx="2" fill="currentColor"/>`,
});
/** A mode's small picture (SVG markup): the board with its tabs and its first type's glyph; the site with what stays. */
export function modePicture(mode) {
  const n = mode.board.length;
  const tabs = n > 1 ? Array.from({ length: n }, (_, i) => `<rect x="${4 + i * (20 / n)}" y="6" width="${20 / n - 1}" height="3" fill="${i === 0 ? 'currentColor' : '#bbb'}"/>`).join('') : '';
  const glyph = GLYPH[mode.board[0]]?.(4, n > 1 ? 11 : 9, 20) || '';
  const off = new Set(mode.offSite);
  const side = !off.has('panels') ? '<rect x="33" y="12" width="8" height="19" fill="#d6d6d6"/>' : '';
  const bar = !off.has('actions') || !off.has('tools') ? '<rect x="33" y="8.5" width="26" height="2.5" fill="#bdbdbd"/>' : '';
  const viewX = side ? 42 : 33;
  const blank = off.has('canvas') || off.has('layers');
  const view = `<rect x="${viewX}" y="12" width="${59 - viewX}" height="19" fill="${blank ? 'none' : '#cfe6f5'}" stroke="${blank ? '#999' : 'none'}" stroke-dasharray="2 1.5"/>`;
  return `<svg viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">`
    + `<rect x="2" y="3" width="24" height="34" rx="3" fill="#fff" stroke="currentColor" stroke-width="1.5"/>${tabs}${glyph}`
    + `<rect x="31" y="6" width="30" height="27" rx="1.5" fill="#fff" stroke="#888"/>${bar}${side}${view}<path d="M28 37h36" stroke="#888" stroke-width="1.5"/></svg>`;
}
