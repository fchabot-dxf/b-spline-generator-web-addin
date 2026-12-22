/**
 * Test helpers for the SHARED ESP TAB (the client's link.boardSettings, mounted by main/esp-panel.js mountTab in
 * Settings' #espBoardSettings): its tiles, boxes and selects driven as a hand does (a click, a change event). The tab
 * draws them from our declared tables (ESP_MODES, ESP_CONTENT_TYPES); it carries no ids of its own, so they are found by
 * the table's order and the client's own aria labels.
 */
import { ESP_MODES, ESP_CONTENT_TYPES } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';

export const tabRoot = () => document.querySelector('#espBoardSettings .esp-settings');
/** A mode's tile (the tab draws one per ESP_MODES entry, in order). */
export const tile = (id) => [...document.querySelectorAll('#espBoardSettings .esp-settings-tile')][ESP_MODES.findIndex((m) => m.id === id)] ?? null;
/** The tile shown as chosen, as a mode id ('custom': none). */
export const modeNow = () => { const i = [...document.querySelectorAll('#espBoardSettings .esp-settings-tile')].findIndex((t) => t.classList.contains('on')); return i < 0 ? 'custom' : ESP_MODES[i].id; };
const labelOf = (id) => ESP_CONTENT_TYPES.find((t) => t.id === id).label;
/** A type's "On the board" box. */
export const boardBox = (id) => document.querySelector(`#espBoardSettings input[aria-label="${labelOf(id)}: on the board"]`);
/** A type's "Off the app" box (our "also on the site", the other way round). */
export const offBox = (id) => document.querySelector(`#espBoardSettings input[aria-label="${labelOf(id)}: off the app"]`);
/** The tab's selects by their row's words: 'Swap with', 'BOOT, short press', 'PWR, short press'. */
export const tabSelect = (words) => [...document.querySelectorAll('#espBoardSettings .esp-settings-row')].find((r) => r.textContent.startsWith(words))?.querySelector('select') ?? null;
/** A box ticked by hand. */
export const tickBox = async (box, on, wait) => { box.checked = on; box.dispatchEvent(new Event('change')); await wait(); };
/** A select picked by hand. */
export const pick = async (sel, value, wait) => { sel.value = value; sel.dispatchEvent(new Event('change')); await wait(); };
/** A page's items without the tab's key widgets (the client adds one per wired key to every page: espPanel.js keys). */
export const ownItems = (items) => (items ?? []).filter((it) => it?.type !== 'key');
