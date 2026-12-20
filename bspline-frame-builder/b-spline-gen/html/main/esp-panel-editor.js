/**
 * main/esp-panel-editor.js -- the ESP panel's EDITOR pages (Palette role, while the 2D editor is open): WHERE each page
 * reads its controls; the controls -> items mapping is main/esp-panel-items.js CONTROL_WIDGETS (the one generator).
 *
 *   Tools         the current editor tab's tool buttons (EDITOR_TABS `toolbarId`, else `toolRowId`: Vector / Lattice's
 *                 tool row -- this tab's declared `tools` only, the two tabs share it --, Pixel's rail, Brick's tab
 *                 strip), then the held modifiers Alt / Shift (core/held-modifiers.js HELD_MODIFIERS)
 *   Tool options  the active tool's row of the context bar (main/editor-tool-bar.js EDITOR_TOOL_BAR[tab][tool]: the
 *                 row and every group it hosts, its '⋯' sheet included)
 *   Layers        the editor's feature / layer list (#editorLayerStack, main/layer-stack.js)
 * Each page's items take the user's overrides at ['editor', tab, 'tools' | 'layers'] / ['editor', tab, 'options', tool].
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { EDITOR_TABS } from './editor-tabs.js';
import { TOOL_BAR_IDS, activeToolBarKey, toolBarItems, EDITOR_TOOL_BAR } from './editor-tool-bar.js';
import { controlsIn, itemsOf, applyOverrides, overridesAt, modifierControls } from './esp-panel-items.js';

/** The editor's pages on the board, in tab order (`page`: the ESP_PANEL_PAGES id main/esp-panel-rules.js brings). */
export const EDITOR_PAGES = Object.freeze([
  Object.freeze({ page: 'tools', id: 'esp.editor.tools', title: 'Tools' }),
  Object.freeze({ page: 'options', id: 'esp.editor.options', title: 'Options' }), // short: 0.28 sizes the whole strip by its longest title; "Tool options" (~98 px in FreeSans9pt) does not fit a 3-tab cell (80 - 10 px) in the label font, "Options" (~62 px) does. Its header names the tool
  Object.freeze({ page: 'layers', id: 'esp.editor.layers', title: 'Layers' }),
]);
export const LAYERS_ROOT_ID = 'editorLayerStack';
/** The '⋯' sheet of a context-bar row: folded on screen, its settings still belong to the tool. */
export const MORE_SHEET = '.tool-bar-more-sheet';

const tabDef = (tab) => EDITOR_TABS.find((t) => t.id === tab) || null;
export const editorTabLabel = (tab) => (tabDef(tab) || {}).label || tab;

/** Where a tab's tool buttons are (null: none -- the Wood frame, Mesh). */
export function editorToolsRoot(tab, doc = document) {
  const d = tabDef(tab);
  const id = d && (d.toolbarId || d.toolRowId);
  return id ? doc.getElementById(id) : null;
}
/** The Tools page's controls: the tab's tool buttons (its declared `tools` where a row is shared), then Alt / Shift. */
export function editorToolControls(tab, { includeHidden = false, doc = document } = {}) {
  const d = tabDef(tab), own = d && d.tools;
  const root = editorToolsRoot(tab, doc);
  const list = root ? controlsIn(root, { includeHidden }).filter((c) => !own || own.includes(c.el.id)) : [];
  return [...list, ...modifierControls()];
}

/** The tool the Tool options page is for: the active context-bar row's key (null: the tool has no row). */
export const toolOptionsKey = (tab) => activeToolBarKey(tab);
/** The key of the lit tool button (the Tools page's), or null. */
export function activeToolKey(tab, doc = document) {
  const c = editorToolControls(tab, { doc }).find((x) => x.kind === 'tool' && x.el.classList.contains('active'));
  return c ? c.key : null;
}
/** The words of the lit tool button (its Tools tile's label), else the active row's key: the Tool options header names it. */
export function activeToolLabel(tab, doc = document) {
  const c = editorToolControls(tab, { doc }).find((x) => x.kind === 'tool' && x.el.classList.contains('active'));
  return (c && c.label) || toolOptionsKey(tab) || 'Tool';
}
/** A label's group prefix dropped when it is the tool the page header already names ("Brush: Profile" on "Brush options"
 *  -> "Profile"); any other label kept as it is. */
export function withoutToolPrefix(label, toolLabel) {
  const m = /^([^:]+):\s+(\S.*)$/.exec(String(label || ''));
  return m && toolLabel && m[1].trim().toLowerCase() === String(toolLabel).trim().toLowerCase() ? m[2] : label;
}
const hostsOf = (items) => items.flatMap((it) => (it.more ? hostsOf(it.more) : it.host ? [it.host] : []));
/** The tool's context-bar row (its own built items) and every group it hosts, wherever they sit now. */
export function toolOptionRoots(tab, tool, doc = document) {
  if (tool == null) return [];
  const bar = doc.getElementById(TOOL_BAR_IDS.bar);
  const q = (v) => String(v).replace(/["\\]/g, '\\$&');
  const row = bar ? bar.querySelector(`[data-tool-bar-tab="${q(tab)}"][data-tool-bar-tool="${q(tool)}"]`) : null;
  const hosts = hostsOf(toolBarItems(tab, tool)).map((id) => doc.getElementById(id)).filter((h) => h && !(row && row.contains(h)));
  return [row, ...hosts].filter(Boolean);
}
/** The Tool options page's controls for `tool` (default: the active one). */
export function toolOptionControls(tab, { tool = toolOptionsKey(tab), includeHidden = false, doc = document } = {}) {
  const seen = new Set(), out = [];
  for (const root of toolOptionRoots(tab, tool, doc)) {
    for (const c of controlsIn(root, { includeHidden, reveal: MORE_SHEET })) if (!seen.has(c.key)) { seen.add(c.key); out.push(c); }
  }
  return out;
}
/** The tools of a tab that have a Tool options page (its declared context-bar rows). */
export const toolsWithOptions = (tab) => Object.keys(EDITOR_TOOL_BAR[tab] || {});

/** The Layers page's controls. */
export const layerControls = ({ includeHidden = false, doc = document } = {}) => controlsIn(doc.getElementById(LAYERS_ROOT_ID), { includeHidden });

/** The overrides path of an editor page. */
export const editorPath = (tab, page, tool = null) => (page === 'options' ? ['editor', tab, 'options', String(tool)] : ['editor', tab, page]);

/** A page's generated items (before the overrides), for the board or for Settings (`includeHidden`). */
export function editorPageControls(page, tab, opts = {}) {
  if (page === 'tools') return editorToolControls(tab, opts);
  if (page === 'options') return toolOptionControls(tab, opts);
  return layerControls(opts);
}
/** A page's board items: generated, the user's overrides applied; the Tools page as a grid of tiles. */
export function editorPageItems(page, tab, overrides, doc = document) {
  const tool = page === 'options' ? toolOptionsKey(tab) : null;
  let generated = itemsOf(editorPageControls(page, tab, { doc, tool }));
  if (page === 'options') { const name = activeToolLabel(tab, doc); generated = generated.map((it) => ({ ...it, label: withoutToolPrefix(it.label, name) })); }
  const items = applyOverrides(generated, overridesAt(overrides, editorPath(tab, page, tool))); // the user's labels win
  if (page === 'tools') return items.length ? [{ type: 'grid', items }] : [];
  return items;
}
