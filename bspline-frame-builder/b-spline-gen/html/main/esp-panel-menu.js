/**
 * main/esp-panel-menu.js -- the ESP panel's MENU (Palette role, outside the 2D editor): the board's HOME and the one tree
 * every board page outside the editor lives in (Fred 2026-12-20: "I'd want the home menu to be the root of the menu, not a
 * panel"). ONE page (MENU_PAGE_ID) whose header and items follow the place in the tree, so the board shows no tab strip
 * outside the editor and the whole screen goes to rows; the client's own navigation carries it (items / header as
 * functions, a new layout when the place changes).
 *
 *   root     HOME: the always-there actions (ESP_HOME_ACTIONS, the user's `home` list in the overrides: a board tap is the
 *            real button's click, its enabled state the real button's), then ONE list: "My controls" (while a pin is on
 *            the page; otherwise the hint text "Pin controls in Settings" above the list), the sidebar's branches
 *            (main/sidebar-tabs.js SIDEBAR_TABS, its order, each that has a section on the page now), "3D view"
 *   mine     My controls (main/esp-panel-pins.js pinItems)
 *   branch   that branch's sections, in the sidebar's own order (a section the app hides itself is left out; a folded one
 *            is listed, folding is only how the sidebar is scrolled)
 *   section  that section's controls: main/esp-panel-items.js sectionItems, the one generator, the user's overrides applied
 *   view3d   the 3D preview picture (the Preview role's image, fed while this level shows)
 * Back steps up one level (MENU_LEVELS `up`) and every chain ends at the root; the root has no Back. HOW Back is drawn is
 * ONE switch, ESP_MENU_BACK: 'header' (Fred 2026-12-20: a plain "‹" left of the header text in the board's title bar,
 * esp32-lab 09b6265 Palette 0.33: the page's profile `back` { action, when }, its tap sent as `${page id}.back` =
 * MENU_IDS.back) or 'row' (a Back button first on the page, for a board before 0.33).
 * GENERATED from SIDEBAR_TABS and the live sidebar markup, never a hand list: a section added later is listed by itself
 * (tabOfSection puts an unlisted one in its branch).
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { SIDEBAR_TABS, sectionKey, tabOfSection } from './sidebar-tabs.js';
import { emojiText } from '../core/noto-emoji.js'; // a Noto picture reads as its emoji (Home's words stay plain: the glyph is cut)

export const MENU_PAGE_ID = 'esp.menu';
/** The board's events on the Menu's widgets go to the adapter's run with this. */
export const MENU_ACTION = 'esp.menu';
export const MENU_IDS = Object.freeze({ back: 'esp.menu.back', root: 'esp.menu.root', sections: 'esp.menu.sections' });
export const MENU_HEADER = 'Menu';
/** DECLARED: how Back is drawn ('row' | 'header', see the header). Moving to the title bar's "‹" is this one line (and the
 *  re-vendored client that draws it). */
export const ESP_MENU_BACK = 'header';
export const ESP_MENU_BACK_MODES = Object.freeze({
  row: Object.freeze({ row: true, pageBack: false }),
  header: Object.freeze({ row: false, pageBack: true }),
});
/** Session key: the place is below the root (the title bar's Back shows only then). */
export const MENU_DEEP = 'esp.menu.deep';
const backMode = () => ESP_MENU_BACK_MODES[ESP_MENU_BACK] || ESP_MENU_BACK_MODES.row;

/** DECLARED: the tree's levels: `up` is where Back goes (and what it forgets on the way). */
export const MENU_LEVELS = Object.freeze({
  root: Object.freeze({ up: null }),
  mine: Object.freeze({ up: 'root', header: 'My controls' }),
  view3d: Object.freeze({ up: 'root', header: '3D view' }),
  editorPanel: Object.freeze({ up: 'root', header: '2D editor settings' }), // the 2D editor's settings panel (the Panels tab, MENU_ROOT_ROWS)
  branch: Object.freeze({ up: 'root' }),
  section: Object.freeze({ up: 'branch' }),
});
/** DECLARED: the root list's own rows around the branches (row id -> the level it opens, or `run`: a session action it
 *  runs (MENU_RUN), the place unchanged; `when`: a MENU_ROW_WHEN name -- the row is listed only while it holds). */
export const MENU_ROOT_ROWS = Object.freeze([
  // the swap (owner 2026-12-21: flip the board between the main layout and the alternate, the shared ESP tab's "Swap
  // with"), first, only while an alternate is set; the tab's swap, the same as the header's swap button and BOOT
  Object.freeze({ id: 'esp.swap', label: 'Swap layout', run: 'swap', when: 'swap' }),
  Object.freeze({ id: 'esp.mine', label: 'My controls', opens: 'mine', when: 'pins' }),
  // the 2D editor's settings panel (EDITOR_TABS panelId): the content types' Panels tab, while the editor is open
  Object.freeze({ id: 'esp.editorPanel', label: '2D editor settings', opens: 'editorPanel', when: 'editorPanel' }),
  Object.freeze({ branches: true }),
  Object.freeze({ id: 'esp.view3d', label: '3D view', opens: 'view3d', when: 'view3d' }),
]);
/** DECLARED: when a root row is listed, read from the menu's `has` ({ pins, editorPanel, view3d }: what the board's menu
 *  can show now). The Palette's menu has the 3D view and no editor panel (its editor pages replace the menu); the content
 *  types' Panels tab the editor panel while the editor is open, and no 3D view (that is a type of its own). */
export const MENU_ROW_WHEN = Object.freeze({ pins: (has) => !!has.pins, editorPanel: (has) => !!has.editorPanel, view3d: (has) => has.view3d !== false,
  swap: (has) => !!has.swap });
/** The session actions a root row may run (MENU_ROOT_ROWS `run`): menuStep hands the name back, the session runs it. */
export const MENU_RUN = Object.freeze(['swap']);

/** DECLARED: Home's always-there actions, the defaults of the overrides' `home` list (button ids, in order; Fred
 *  2026-12-20: "On Home there are things we need always, like the Generate button"). `size: 'wide'`: a whole row. Any
 *  header / sidebar button can be added in Settings; a button the page does not have now is skipped, never dropped. */
export const ESP_HOME_ACTIONS = Object.freeze([
  Object.freeze({ id: 'btnRandomSeed', size: 'wide' }), // the sidebar's pinned green "Generate New Seed"
  Object.freeze({ id: 'btnGlobalUndo' }),
  Object.freeze({ id: 'btnGlobalRedo' }),
]);
export const HOME_ACTION = 'esp.home';
export const HOME_PREFIX = 'home:';
/** Session key prefix: the real button is enabled (Undo / Redo with nothing to undo / redo are not). */
export const HOME_ENABLED = 'esp.home.on:';
/** DECLARED: the content types' ACTIONS tab (main/esp-panel-content.js 'actions', Fred 2026-12-21: "undo / redo, Generate,
 *  the editor's Apply / Cancel, Send to Fusion"): outside the 2D editor Home's list (the overrides' `home`, its default
 *  ESP_HOME_ACTIONS) and then these with `where: 'main'`; while the editor is open these with `where: 'editor'` (its own
 *  Undo / Redo act on its stack). Download / Send is ONE button (#btnDownload: STEP on the site, Send inside Fusion). A
 *  button the page does not have now is skipped. */
export const ESP_ACTIONS = Object.freeze([
  Object.freeze({ id: 'btnDownload', where: 'main' }),
  Object.freeze({ id: 'editorUndo', where: 'editor' }),
  Object.freeze({ id: 'editorRedo', where: 'editor' }),
  Object.freeze({ id: 'editorCancel', where: 'editor' }),
  Object.freeze({ id: 'editorApply', where: 'editor', size: 'wide' }),
]);
/** The Actions tab's button ids now (`editorOpen`: the 2D editor is up). */
export const actionIds = (home, editorOpen) => (editorOpen ? [] : [...(home || [])]).concat(ESP_ACTIONS.filter((a) => a.where === (editorOpen ? 'editor' : 'main')).map((a) => a.id));
/** Every button the Actions tab may hold (both places): what its "also on the site" box hides. */
export const allActionIds = (home) => [...new Set([...(home || []), ...ESP_ACTIONS.map((a) => a.id)])];

/** Where Settings finds the buttons Home can hold: the header's and the sidebar's (with an id). */
export const HOME_CANDIDATES = '.cad-navbar button[id], .cad-sidebar button[id]';

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
/** A button's words: its aria-label, else its text (a leading glyph / emoji dropped), else its title before a shortcut. */
export const homeLabel = (b) => clean(b.getAttribute('aria-label'))
  || clean(emojiText(b.querySelector('.cad-nav-label'))) || clean(emojiText(b)).replace(/^[^\p{L}\p{N}]+/u, '')
  || clean(String(b.title || '').replace(/\s*\([^)]*\)\s*$/, '')) || b.id;
/** Home's board items: one row of buttons (a wide one takes its own line), each the real button's click. */
export function homeItems(ids, doc = document, wrap = 'row') {
  const items = (ids || []).map((id) => doc.getElementById(id)).filter((b) => b && b.tagName === 'BUTTON').map((b) => {
    const look = ESP_HOME_ACTIONS.find((a) => a.id === b.id) || ESP_ACTIONS.find((a) => a.id === b.id);
    return { type: 'button', id: HOME_PREFIX + b.id, label: homeLabel(b).slice(0, 40), action: HOME_ACTION, enabled: HOME_ENABLED + b.id, ...(look?.size ? { size: look.size } : {}) };
  });
  return items.length ? [{ type: wrap, items }] : [];
}
/** A Home tap: the real button's own click (a disabled one is left alone, as a hand finds it). */
export function runHome(ev, doc = document) {
  const id = String(ev.id || '');
  if (!id.startsWith(HOME_PREFIX) || (ev.kind && ev.kind !== 'tap')) return;
  const b = doc.getElementById(id.slice(HOME_PREFIX.length));
  if (b && !b.disabled) b.click();
}
/** The session's answer for a HOME_ENABLED key (undefined: not one). */
export function homeValue(key, doc = document) {
  if (!String(key).startsWith(HOME_ENABLED)) return undefined;
  const b = doc.getElementById(String(key).slice(HOME_ENABLED.length));
  return !!b && !b.disabled;
}

/** A section the app shows itself (its own hidden / display, not the sidebar's folding). */
const inApp = (p) => !(p.hidden || p.classList.contains('hidden') || p.style.display === 'none');

/** The branches with a section on the page now: [{ id, label, sections: [{ key, panel }] }], SIDEBAR_TABS order, each
 *  branch's sections in page order. `panels`: the sidebar's sections (main/esp-panel.js sectionPanels). */
export function menuTree(panels) {
  const shown = panels.filter(inApp).map((panel) => ({ key: sectionKey(panel.classList), panel })).filter((s) => s.key);
  return SIDEBAR_TABS.map((t) => ({ id: t.id, label: t.label, sections: shown.filter((s) => tabOfSection(s.key) === t.id) }))
    .filter((b) => b.sections.length);
}

/** The tree's place (the session keeps one; it is remembered while the editor is open). */
export const menuStart = () => ({ level: 'root', branch: null, key: null });
/** The place of a section: root > its branch > it. */
export const sectionPlace = (key) => ({ level: 'section', branch: tabOfSection(key), key });

const back = () => ({ type: 'button', id: MENU_IDS.back, label: 'Back', action: MENU_ACTION });
/** The menu page's profile `back` ('header' mode: the title bar's plain "‹", no label, below the root; its tap is
 *  `${MENU_PAGE_ID}.back` = MENU_IDS.back, run as MENU_ACTION), else undefined. */
export const menuBack = () => (backMode().pageBack ? { action: MENU_ACTION, when: MENU_DEEP } : undefined);

/** The Menu page's items now. `parts`: { home() Home's actions, hint() the no-pin hint (or []), mine() My controls,
 *  controls(key) a section's items, view3d(withBack) the 3D picture }. */
export function menuItems(state, parts) {
  if (state.level === 'root') return [...parts.home(), ...parts.hint(), { type: 'list', id: MENU_IDS.root, bind: MENU_IDS.root, action: MENU_ACTION }];
  const rows = backMode().row ? [back()] : [];
  if (state.level === 'mine') return [...rows, ...parts.mine()];
  if (state.level === 'editorPanel') return [...rows, ...(parts.editorPanel?.() ?? [])];
  if (state.level === 'view3d') return [...rows, ...parts.view3d(backMode().row)];
  if (state.level === 'section' && state.key) return [...rows, ...parts.controls(state.key)];
  return [...rows, { type: 'list', id: MENU_IDS.sections, bind: MENU_IDS.sections, action: MENU_ACTION }];
}

/** The Menu page's header: where the user is (Menu, My controls, 3D view, the branch, the section). */
export function menuHeader(state, tree, titleOf) {
  const lv = MENU_LEVELS[state.level];
  if (lv?.header) return lv.header;
  const b = tree.find((x) => x.id === state.branch);
  if (state.level === 'section' && state.key) { const s = b?.sections.find((x) => x.key === state.key); return s ? titleOf(s.panel) : MENU_HEADER; }
  if (state.level === 'branch' && b) return b.label;
  return MENU_HEADER;
}

/** What a root row's `when` reads: `has` as given, or a bare boolean (a pin is on the page: the Palette's menu). */
const hasOf = (has) => (has && typeof has === 'object' ? has : { pins: !!has });
/** The value of a Menu list (SPEC 5.2 list: { rows, selected }); undefined: not a Menu list. `has`: MENU_ROW_WHEN's
 *  { pins, editorPanel, view3d } (a boolean: pins, the rest as the Palette's menu has them). */
export function menuListValue(id, state, tree, titleOf, has) {
  if (id === MENU_IDS.root) {
    const h = hasOf(has);
    const rows = MENU_ROOT_ROWS.flatMap((r) => {
      if (r.branches) return tree.map((b) => ({ id: b.id, label: b.label, detail: `${b.sections.length} section${b.sections.length === 1 ? '' : 's'}` }));
      return r.when && !MENU_ROW_WHEN[r.when](h) ? [] : [{ id: r.id, label: r.label }];
    });
    return { rows, selected: null };
  }
  if (id === MENU_IDS.sections) {
    const b = tree.find((x) => x.id === state.branch);
    return { rows: (b ? b.sections : []).map((s) => ({ id: s.key, label: titleOf(s.panel) })), selected: state.key };
  }
  return undefined;
}

/** A board event on the Menu -> the next place ({ state }; a `run` row adds `run`: the session action to run). Pure. */
export function menuStep(state, ev, tree) {
  const id = String(ev.id || '');
  if (id === MENU_IDS.back) {
    const up = MENU_LEVELS[state.level]?.up;
    if (!up) return { state };
    return { state: { level: up, branch: up === 'root' ? null : state.branch, key: null } };
  }
  if (id === MENU_IDS.root && ev.kind === 'select') {
    const own = MENU_ROOT_ROWS.find((r) => r.id && r.id === ev.row);
    if (own?.run) return { state, run: own.run }; // a row that does something: the place stays, the session runs it
    if (own) return { state: { level: own.opens, branch: null, key: null } };
    if (tree.some((b) => b.id === ev.row)) return { state: { level: 'branch', branch: ev.row, key: null } };
  }
  if (id === MENU_IDS.sections && ev.kind === 'select') {
    const b = tree.find((x) => x.id === state.branch);
    if (b && b.sections.some((s) => s.key === ev.row)) return { state: { ...state, level: 'section', key: ev.row } };
  }
  return { state };
}
