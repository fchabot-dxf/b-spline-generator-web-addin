/**
 * main/esp-panel-hide.js -- "Hide in the app while the board shows it": while the board is LINKED and shows one of these
 * pages, the app hides the matching element. ONE declared table (ESP_HIDE_IN_APP: page -> its element(s) and how) and ONE
 * mechanism (applyHideInApp: the attribute data-esp-hidden-in-app, read by the one rule it injects). Nothing else
 * changes: no inline style, no state, no saved board; the element comes back the moment the page leaves the board (the
 * link drops or is turned off, the role or the page changes, the switch goes off, ESP is turned off).
 *
 * Each page has a per-device switch in the overrides (main/esp-panel-items.js ESP_PANEL_OVERRIDES `hideInApp`:
 * { [switch id]: true }), DEFAULT OFF everywhere, set in Settings.
 *   how 'gone'   display:none (a sidebar section, a bar: the space closes up)
 *   how 'blank'  visibility:hidden (the drawing canvas keeps its place and size, so the board's strokes still map into it)
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { sectionKey } from './sidebar-tabs.js';
import { getEditorTab } from './editor-tabs.js';
import { editorToolsRoot } from './esp-panel-editor.js';
import { TOOL_BAR_IDS } from './editor-tool-bar.js';

export const HIDE_ATTR = 'data-esp-hidden-in-app';
export const EDITOR_CANVAS_BOX_ID = 'editorSVGContainer'; // the editor's drawing canvas (its SVG lives in it)
const STYLE_ID = 'espPanelHideInApp';
const HIDE_CSS = `[${HIDE_ATTR}="gone"]{display:none !important}[${HIDE_ATTR}="blank"]{visibility:hidden !important}`;

const sectionEl = (key, doc) => [...doc.querySelectorAll('.cad-sidebar .panel')].find((p) => sectionKey(p.classList) === key) || null;

/** DECLARED: page -> the element(s) the app hides while the board shows it. `switches(session)`: the Settings rows (a
 *  section page has one per sidebar section); `el(showing, doc)`: the element now. */
export const ESP_HIDE_IN_APP = Object.freeze([
  Object.freeze({ page: 'section', how: 'gone',
    switches: (s) => s.sectionPanels().map((p) => ({ id: `section:${sectionKey(p.classList)}`, label: `Sidebar: ${s.titleOf(p)}` })),
    switchOf: (showing) => `section:${showing.key}`,
    el: (showing, doc) => sectionEl(showing.key, doc) }),
  Object.freeze({ page: 'tools', how: 'gone', switches: () => [{ id: 'tools', label: 'The editor\'s tool bar' }], switchOf: () => 'tools',
    el: (_, doc) => editorToolsRoot(getEditorTab(), doc) }),
  Object.freeze({ page: 'options', how: 'gone', switches: () => [{ id: 'options', label: 'The editor\'s tool options row' }], switchOf: () => 'options',
    el: (_, doc) => doc.getElementById(TOOL_BAR_IDS.bar) }),
  Object.freeze({ page: 'canvas', how: 'blank', switches: () => [{ id: 'canvas', label: 'The editor\'s drawing canvas (Canvas role)' }], switchOf: () => 'canvas',
    el: (_, doc) => doc.getElementById(EDITOR_CANVAS_BOX_ID) }),
]);

/** Every switch Settings lists, in the table's order. */
export const hideSwitches = (session) => ESP_HIDE_IN_APP.flatMap((r) => r.switches(session));

/** The elements to hide for the pages the board shows now (`showing`: [{ page, key? }]) and the user's switches. */
export function hideTargets(showing, switches, doc = document) {
  const out = [];
  for (const sh of showing) {
    const r = ESP_HIDE_IN_APP.find((x) => x.page === sh.page);
    if (!r || !switches || switches[r.switchOf(sh)] !== true) continue;
    const el = r.el(sh, doc);
    if (el) out.push({ el, how: r.how });
  }
  return out;
}

/** THE mechanism: exactly `targets` carry the attribute (every other element that has it lets it go). */
export function applyHideInApp(targets, doc = document) {
  const want = new Map(targets.map((t) => [t.el, t.how]));
  for (const el of [...doc.querySelectorAll(`[${HIDE_ATTR}]`)]) if (!want.has(el)) el.removeAttribute(HIDE_ATTR);
  if (want.size && !doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = HIDE_CSS;
    (doc.head || doc.documentElement).append(st);
  }
  for (const [el, how] of want) if (el.getAttribute(HIDE_ATTR) !== how) el.setAttribute(HIDE_ATTR, how);
}
