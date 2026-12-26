/**
 * main/esp-panel-hide.js -- "Hide in the app while the board shows it": while the board is LINKED and shows one of these
 * pages, the app hides the matching element. ONE declared table (ESP_HIDE_IN_APP: page -> its element(s) and how) and ONE
 * mechanism (applyHideInApp: the attribute data-esp-hidden-in-app, read by the one rule it injects). Nothing else
 * changes: no inline style, no state, no saved board; the element comes back the moment the page leaves the board (the
 * link drops or is turned off, the role or the page changes, the switch goes off, ESP is turned off).
 *
 * Each page has a per-device switch in the overrides (main/esp-panel-items.js ESP_PANEL_OVERRIDES `hideInApp`:
 * { [switch id]: true | false }), set in Settings. A switch the user never touched (absent) takes its row's `defaultOn`:
 * ON for the whole sidebar (Fred 2026-12-20: "by default I want the sidebar to be hidden when I connect the board"), off
 * for every other page; a stored true or false (the user's explicit choice) always wins. HOW each one hides is ESP_HIDE_HOW (its CSS, by the
 * attribute's value):
 *   how 'gone'     display:none (a sidebar section, a bar: the space closes up)
 *   how 'blank'    visibility:hidden (the drawing canvas keeps its place and size, so the board's strokes still map into it)
 *   how 'sidebar'  the WHOLE sidebar (Fred 2026-12-20: "the whole sidebar hides, and shows only on the board"): set on the
 *                  app's main grid (.cad-main-content), whose own template then gives the view (.cad-viewport) every
 *                  column and row -- the sidebar and its resizer leave the grid, on desktop, phone and phone landscape
 *                  alike. The 3D preview follows its box by itself (core/preview ResizeObserver); a `resize` is sent too,
 *                  as the app's own sidebar / phone splitters do after a layout change, and applyHideInApp says so
 *                  (main/esp-panel.js then re-frames the board: preview.fitToBoard, the angle kept). Only the Palette role reaches the
 *                  sidebar on the board (main/esp-panel.js ESP_PANEL_ROLES `shows`), so only there does it hide.
 *   how 'view'     the 3D VIEW leaves the layout (owner 2026-12-21: in the 3D preview mode "the 3D is on the board only"),
 *                  set on the same main grid: its template one track holding the sidebar, the view and its resizer out --
 *                  the panels take the whole height on a phone (stacked); on a computer the whole width, in as many
 *                  columns as fit (main/sidebar-layout.js SIDEBAR_COLUMNS, owner 2026-12-21). The board's
 *                  3D does not need the view: the board draws the piece itself (the model widget, fed by
 *                  core/preview/board-mesh.js from the preview's meshes, which still update while the view is gone). `refit: false`:
 *                  the view comes back at the size it left, its camera as the user left it (no re-frame).
 * One element can carry several hows (the main grid: 'sidebar' and 'view'): the attribute holds them as a word list,
 * the CSS matches each word (~=).
 * A page may name a `trigger` (main/esp-panel-rules.js): raised once each time its element goes hidden.
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { sectionKey } from './sidebar-tabs.js';
import { LAYERS_ROOT_ID } from './esp-panel-editor.js';
import { TOOL_BAR_IDS } from './editor-tool-bar.js';

export const HIDE_ATTR = 'data-esp-hidden-in-app';
export const EDITOR_CANVAS_BOX_ID = 'editorSVGContainer'; // the editor's drawing canvas (its SVG lives in it)
const STYLE_ID = 'espPanelHideInApp';
/** The app's main grid (sidebar | resizer | view), whose template the 'sidebar' and 'view' hides replace. */
export const MAIN_GRID_SELECTOR = '.cad-main-content';
/** DECLARED: how each value of the attribute hides (`css(sel)`: its rules for the elements carrying it; `resize`: the
 *  layout changes size, so a window `resize` is sent when an element takes or lets go of it). */
export const ESP_HIDE_HOW = Object.freeze({
  gone: Object.freeze({ css: (sel) => `${sel}{display:none !important}` }),
  blank: Object.freeze({ css: (sel) => `${sel}{visibility:hidden !important}` }),
  // the grid's own template, one track: beats the phone splitter's inline rows (mobile-resizer.js) and the landscape
  // sidebar width while it holds; nothing inline is written, so letting go gives every layout back exactly
  sidebar: Object.freeze({ resize: true,
    css: (sel) => `${sel}{grid-template-columns:minmax(0,1fr) !important;grid-template-rows:minmax(0,1fr) !important}`
      + `${sel}>.cad-sidebar,${sel}>.cad-resizer{display:none !important}`
      + `${sel}>.cad-viewport{grid-column:1 !important;grid-row:1 !important}` }),
  // the same grid, the other way round: the sidebar takes the one track, the view leaves; the sidebar takes the whole
  // width -- on a computer its sections flow into as many columns as fit (main/multi-column.js, owner 2026-12-21: this
  // replaced a centred column of at most 760 px); a phone keeps one column, full width and height
  view: Object.freeze({ resize: true, refit: false,
    css: (sel) => `${sel}{grid-template-columns:minmax(0,1fr) !important;grid-template-rows:minmax(0,1fr) !important}`
      + `${sel}>.cad-viewport,${sel}>.cad-resizer{display:none !important}`
      + `${sel}>.cad-sidebar{grid-column:1 !important;grid-row:1 !important;width:100% !important;border-right:none !important;border-left:none !important}` }),
});
const HIDE_CSS = Object.entries(ESP_HIDE_HOW).map(([how, h]) => h.css(`[${HIDE_ATTR}~="${how}"]`)).join('');

const sectionEl = (key, doc) => [...doc.querySelectorAll('.cad-sidebar .panel')].find((p) => sectionKey(p.classList) === key) || null;

/** DECLARED: page -> the element(s) the app hides while the board shows it. `switches(session)`: the Settings rows (a
 *  section page has one per sidebar section); `el(showing, doc)`: the element now (or `els(showing, doc)`: several). */
export const ESP_HIDE_IN_APP = Object.freeze([
  // first: the one clear choice at the top of Settings' list; the board's Menu opens (ESP_PANEL_RULES 'sidebar.hidden')
  // defaultOn: Fred 2026-12-20 "by default I want the sidebar to be hidden when I connect the board" (web and Fusion
  // palette; before it the switch was off unless ticked, so an untouched device stored nothing: it takes the new default)
  Object.freeze({ page: 'sidebar', how: 'sidebar', trigger: 'sidebar.hidden', defaultOn: true,
    switches: () => [{ id: 'sidebar', label: 'Hide the whole sidebar while the board is linked' }], switchOf: () => 'sidebar',
    el: (_, doc) => doc.querySelector(MAIN_GRID_SELECTOR) }),
  Object.freeze({ page: 'section', how: 'gone',
    switches: (s) => s.sectionPanels().map((p) => ({ id: `section:${sectionKey(p.classList)}`, label: `Sidebar: ${s.titleOf(p)}` })),
    switchOf: (showing) => `section:${showing.key}`,
    el: (showing, doc) => sectionEl(showing.key, doc) }),
  // the editor's top bar is two rows (owner 2026-12-23, the editor redesign step 2), one switch each: the tools row (every
  // tab's tool buttons) and the settings row (the armed tool's / the selection's settings and the groups beside them: grid,
  // stroke, colour, style, size, font, expand). A row hidden takes its room back (the bar is its rows' height)
  Object.freeze({ page: 'tools', how: 'gone', switches: () => [{ id: 'tools', label: 'The editor\'s tools row (its tool buttons)' }], switchOf: () => 'tools',
    el: (_, doc) => doc.getElementById(TOOL_BAR_IDS.tools) }),
  Object.freeze({ page: 'options', how: 'gone', switches: () => [{ id: 'options', label: 'The editor\'s tool settings row (the tool\'s settings, grid, stroke, colour, style, size)' }], switchOf: () => 'options',
    el: (_, doc) => doc.getElementById(TOOL_BAR_IDS.settings) }),
  Object.freeze({ page: 'canvas', how: 'blank', switches: () => [{ id: 'canvas', label: 'The editor\'s drawing canvas (Canvas role)' }], switchOf: () => 'canvas',
    el: (_, doc) => doc.getElementById(EDITOR_CANVAS_BOX_ID) }),
  // the content types (main/esp-panel-content.js, Fred 2026-12-21): the layer list, the 3D view, the header's actions
  // (all off by default: an existing device hides nothing new). The layer list hides in the 2D editor only: in the main
  // view the sidebar's feature cards are Panels, not the list
  Object.freeze({ page: 'layers', how: 'gone', switches: () => [{ id: 'layers', label: 'The 2D editor\'s layer list' }], switchOf: () => 'layers',
    el: (_, doc) => doc.getElementById(LAYERS_ROOT_ID) }),
  // 'view' (was 'blank', which only emptied the view's box): the board renders its own picture, so the view's box leaves
  // the layout and the panels take its room
  Object.freeze({ page: 'view3d', how: 'view', switches: () => [{ id: 'view3d', label: 'The 3D view' }], switchOf: () => 'view3d',
    el: (_, doc) => doc.querySelector(MAIN_GRID_SELECTOR) }),
  // the Actions tab's buttons (`showing.ids`: main/esp-panel-menu.js actionIds), each hidden where it sits
  Object.freeze({ page: 'actions', how: 'gone', switches: () => [{ id: 'actions', label: 'The header\'s action buttons (Undo, Redo, Generate, Download / Send; the editor\'s Cancel / Apply)' }], switchOf: () => 'actions',
    els: (showing, doc) => (showing.ids || []).map((id) => doc.getElementById(id)) }),
]);

/** Every switch Settings lists, in the table's order (each with its row's `defaultOn`). */
export const hideSwitches = (session) => ESP_HIDE_IN_APP.flatMap((r) => r.switches(session).map((sw) => ({ ...sw, defaultOn: r.defaultOn === true })));
/** Is a switch on? The user's stored true / false, else the default (`defaultOn`). */
export const hideSwitchOn = (switches, id, defaultOn = false) => (typeof switches?.[id] === 'boolean' ? switches[id] : defaultOn);

/** The elements to hide for the pages the board shows now (`showing`: [{ page, key? }]) and the user's switches. */
export function hideTargets(showing, switches, doc = document) {
  const out = [];
  for (const sh of showing) {
    const r = ESP_HIDE_IN_APP.find((x) => x.page === sh.page);
    if (!r || !hideSwitchOn(switches, r.switchOf(sh), r.defaultOn === true)) continue;
    for (const el of r.els ? r.els(sh, doc) : [r.el(sh, doc)]) if (el) out.push({ el, how: r.how, page: r.page, trigger: r.trigger });
  }
  return out;
}

/** THE mechanism: exactly `targets` carry the attribute, each element its hows as a word list in ESP_HIDE_HOW's order
 *  (every other element that has it lets it go). A `resize` how that comes or goes sends a window `resize`; returns true
 *  when one of them re-frames the view (`refit`, default = `resize`: the view's box changed size). */
export function applyHideInApp(targets, doc = document) {
  const want = new Map();
  for (const t of targets) want.set(t.el, [...(want.get(t.el) || []), t.how]);
  const valueOf = (hows) => Object.keys(ESP_HIDE_HOW).filter((h) => hows.includes(h)).join(' ');
  let resized = false, refit = false;
  const changed = (was, now) => {
    const a = (was || '').split(/\s+/).filter(Boolean), b = (now || '').split(/\s+/).filter(Boolean);
    for (const how of [...a.filter((h) => !b.includes(h)), ...b.filter((h) => !a.includes(h))]) {
      const h = ESP_HIDE_HOW[how];
      if (h?.resize) { resized = true; if (h.refit !== false) refit = true; }
    }
  };
  for (const el of [...doc.querySelectorAll(`[${HIDE_ATTR}]`)]) if (!want.has(el)) { changed(el.getAttribute(HIDE_ATTR), ''); el.removeAttribute(HIDE_ATTR); }
  if (want.size && !doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = HIDE_CSS;
    (doc.head || doc.documentElement).append(st);
  }
  for (const [el, hows] of want) {
    const v = valueOf(hows);
    if (el.getAttribute(HIDE_ATTR) !== v) { changed(el.getAttribute(HIDE_ATTR), v); el.setAttribute(HIDE_ATTR, v); }
  }
  if (resized) { const win = doc.defaultView; if (win?.dispatchEvent) win.dispatchEvent(new win.Event('resize')); }
  return refit;
}
