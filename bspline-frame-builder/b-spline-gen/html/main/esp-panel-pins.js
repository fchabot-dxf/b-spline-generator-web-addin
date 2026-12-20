/**
 * main/esp-panel-pins.js -- "My controls" (Palette role): the controls Fred pinned, from any sidebar section or editor tool:
 * the first row of the board menu's home and the first tab of the editor's set while at least one of them is on the page
 * now (MINE_HAS). The pins are the overrides' `pins` list (control keys, in order:
 * main/esp-panel-items.js ESP_PANEL_OVERRIDES), set in Settings. Each pin is found in the page's markup and becomes a board
 * item through the ONE generator (controlsIn + itemsOf, CONTROL_WIDGETS): the same widget, label, value and events as on
 * its own page. A pin whose control the page does not have now (not in the markup, or hidden where it lives: another
 * editor tool's row, the editor closed, a row its section hides) is skipped, never dropped from the list.
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { controlOf, controlsIn, itemsOf, isShown, CONTROL_WIDGETS } from './esp-panel-items.js';
import { MORE_SHEET } from './esp-panel-editor.js';
import { TOOL_BAR_IDS } from './editor-tool-bar.js';

export const MINE_PAGE_ID = 'esp.mine';
export const MINE_TITLE = 'Mine';            // the editor set's tab: short (its header says the rest)
export const MINE_HEADER = 'My controls';
export const MINE_HINT_ID = 'esp.mine.hint';
export const MINE_HINT = 'Pin controls in Settings';
/** Session key: true while at least one pin is on the page now (My controls is on the board only then; with none, the
 *  hint is a line of the menu's home instead, and the editor's tab strip keeps its 3 tabs in the big font). */
export const MINE_HAS = 'esp.mine.has';
/** A pinned item's widget id: the control's key behind this prefix (ids are unique in a layout, and the control's own
 *  page may be in the same one); its value stays bound to the control's key. */
export const PIN_PREFIX = 'pin:';
/** The control key of a board widget id (a pinned item's id without its prefix). */
export const controlKeyOf = (id) => (String(id).startsWith(PIN_PREFIX) ? String(id).slice(PIN_PREFIX.length) : id);

/** Where a control's label is read (its section, its tool's row, the editor's tool bar / layer list). */
const PLACES = `.panel-body, [data-tool-bar-tool], #${TOOL_BAR_IDS.bar}, [id^="editorToolbar"], #editorLayerStack`;

/** One pinned control as the generator sees it ({ key, kind, el, label }), or null when the page does not have it now. */
export function pinnedControl(key, doc = document) {
  const c = controlOf(key, doc);
  if (!c || !c.rule) return null;
  if (c.rule.dom === false) return { key, kind: c.rule.kind, el: c.el, label: c.el.label }; // a held modifier (Alt / Shift)
  const section = c.el.closest('.panel-body');
  const root = section || c.el.closest(PLACES) || c.el.parentElement || doc.body;
  const found = controlsIn(root, { includeHidden: true, reveal: MORE_SHEET }).find((x) => x.key === key);
  if (!found) return null;
  const rule = CONTROL_WIDGETS.find((r) => r.kind === found.kind);
  const shown = rule?.shownEl ? rule.shownEl(found.el) || found.el : found.el;
  // a sidebar control counts where its section shows it (a folded section still has it); any other where the page does
  return isShown(shown, section || doc.body, MORE_SHEET) ? found : null;
}

/** At least one pin is a control the page has now. */
export const pinsPresent = (pins, doc = document) => (pins || []).some((k) => pinnedControl(k, doc));

/** The hint line (the menu home's, while no pin is on the page now). */
export const mineHintItem = () => ({ type: 'text', id: MINE_HINT_ID, bind: MINE_HINT_ID });

/** My controls' board items, in the pins' order (none: the one-line hint). */
export function pinItems(pins, doc = document) {
  const controls = (pins || []).map((k) => pinnedControl(k, doc)).filter(Boolean);
  if (!controls.length) return [mineHintItem()];
  return itemsOf(controls).map((it) => ({ ...it, id: PIN_PREFIX + it.id }));
}
