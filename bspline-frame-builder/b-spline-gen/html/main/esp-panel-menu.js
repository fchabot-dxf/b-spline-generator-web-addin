/**
 * main/esp-panel-menu.js -- the ESP panel's MENU page (Palette role): browse the sidebar on the board.
 *
 *   level 0  the sidebar's branches (main/sidebar-tabs.js SIDEBAR_TABS, its order), each that has a section on the page now
 *   level 1  that branch's sections, in the sidebar's own order (the sections the page shows now: a section the app hides
 *            itself is left out; a folded one is listed, folding is only how the sidebar is scrolled)
 *   level 2  that section's controls: main/esp-panel-items.js sectionItems, the one generator, the user's overrides applied
 * with Back at each level (Back on level 0 closes the Menu). GENERATED from SIDEBAR_TABS and the live sidebar markup, never
 * a hand list: a section added later is listed by itself (tabOfSection puts an unlisted one in its branch).
 *
 * The client's own navigation carries it: every Palette page starts with a "Menu" row (menuRow); its tap opens the Menu,
 * the Palette context's other pages step aside (`when`) and the Menu page comes to the front (showPage). Picking a
 * section is a touch on that section (main/esp-panel.js touchSection): it becomes the focus and ESP_PANEL_RULES apply.
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { SIDEBAR_TABS, sectionKey, tabOfSection } from './sidebar-tabs.js';

export const MENU_PAGE_ID = 'esp.menu';
/** The board's events on the Menu's widgets (and the Menu rows on the other pages) go to the adapter's run with this. */
export const MENU_ACTION = 'esp.menu';
/** State keys the session's adapter answers: the Menu is open; the rows of the branch / section lists. */
export const MENU_OPEN = 'esp.menu.open';
export const MENU_IDS = Object.freeze({ back: 'esp.menu.back', branches: 'esp.menu.branches', sections: 'esp.menu.sections', row: 'esp.menu.row.' });
export const MENU_HEADER = 'Menu';
export const MENU_ROW_LABEL = 'Menu';

/** A section the app shows itself (its own hidden / display, not the sidebar's folding). */
const inApp = (p) => !(p.hidden || p.classList.contains('hidden') || p.style.display === 'none');

/** The branches with a section on the page now: [{ id, label, sections: [{ key, panel }] }], SIDEBAR_TABS order, each
 *  branch's sections in page order. `panels`: the sidebar's sections (main/esp-panel.js sectionPanels). */
export function menuTree(panels) {
  const shown = panels.filter(inApp).map((panel) => ({ key: sectionKey(panel.classList), panel })).filter((s) => s.key);
  return SIDEBAR_TABS.map((t) => ({ id: t.id, label: t.label, sections: shown.filter((s) => tabOfSection(s.key) === t.id) }))
    .filter((b) => b.sections.length);
}

/** The Menu's state as the board walks it (the session keeps one). */
export const menuStart = () => ({ open: false, level: 0, branch: null, key: null });

/** The "Menu" row a Palette page starts with (its id carries the page's, so ids stay unique in a layout). */
export const menuRow = (pageId) => ({ type: 'button', id: `${MENU_IDS.row}${pageId}`, label: MENU_ROW_LABEL, action: MENU_ACTION });
/** A Palette page's items with its Menu row first. */
export const withMenuRow = (pageId, items) => [menuRow(pageId), ...items];

const back = () => ({ type: 'button', id: MENU_IDS.back, label: 'Back', action: MENU_ACTION });

/** The Menu page's items now. `tree`: menuTree; `controls(key)`: a section's board items (the generator). */
export function menuItems(state, tree, controls, top = []) {
  if (state.level === 2 && state.key) return [back(), ...controls(state.key)];
  if (state.level === 1) return [back(), { type: 'list', id: MENU_IDS.sections, bind: MENU_IDS.sections, action: MENU_ACTION }];
  return [back(), ...top, { type: 'list', id: MENU_IDS.branches, bind: MENU_IDS.branches, action: MENU_ACTION }]; // `top`: rows above the branches (the pins hint)
}

/** The Menu page's header: the level's place (Menu, the branch, the section). */
export function menuHeader(state, tree, titleOf) {
  const b = tree.find((x) => x.id === state.branch);
  if (state.level === 2 && state.key) { const s = b?.sections.find((x) => x.key === state.key); return s ? titleOf(s.panel) : MENU_HEADER; }
  if (state.level === 1 && b) return b.label;
  return MENU_HEADER;
}

/** The value of a Menu list (SPEC 5.2 list: { rows, selected }). */
export function menuListValue(id, state, tree, titleOf, focus) {
  if (id === MENU_IDS.branches) return { rows: tree.map((b) => ({ id: b.id, label: b.label, detail: `${b.sections.length} section${b.sections.length === 1 ? '' : 's'}` })), selected: state.branch };
  if (id === MENU_IDS.sections) {
    const b = tree.find((x) => x.id === state.branch);
    return { rows: (b ? b.sections : []).map((s) => ({ id: s.key, label: titleOf(s.panel) })), selected: focus };
  }
  return undefined;
}

/** A board event on the Menu -> the next state, and the section picked (to touch), if any. Pure. */
export function menuStep(state, ev, tree) {
  const id = String(ev.id || '');
  if (id.startsWith(MENU_IDS.row)) return { state: { ...menuStart(), open: true } };
  if (id === MENU_IDS.back) {
    if (state.level === 0) return { state: menuStart() };
    return { state: { ...state, level: state.level - 1, key: state.level === 2 ? null : state.key, branch: state.level === 1 ? null : state.branch } };
  }
  if (id === MENU_IDS.branches && ev.kind === 'select' && tree.some((b) => b.id === ev.row)) return { state: { ...state, level: 1, branch: ev.row } };
  if (id === MENU_IDS.sections && ev.kind === 'select') {
    const b = tree.find((x) => x.id === state.branch);
    if (b && b.sections.some((s) => s.key === ev.row)) return { state: { ...state, level: 2, key: ev.row }, pick: ev.row };
  }
  return { state };
}
