/**
 * art-tabs.js -- the Artwork editor's TABS (Fred's OK on mockup v2: "the tabs over the controls"): the strip heads the
 * Artwork panel (#artTabsHead, pinned), then the active tab's tool buttons, then Layers, then the picked tool's own
 * settings (unchanged: lattice-side-column.js / the top bar's mode groups).
 *
 * ART_TABS declares which Artwork tool button sits in which tab. The buttons are the existing ones (#editorToolbarArtwork
 * moved from the left rail into the panel head): their ids, keyboard shortcuts and active highlight are untouched; a tab
 * only shows its own. General is not a tool: it leaves the tool as it is (the shared stroke / colour / style groups it
 * held are the context bar's, main/editor-tool-bar.js).
 *
 * A tab pick arms the tab's first tool unless the current mode already belongs to it; a mode change from anywhere else
 * (a shortcut, Esc = Select) brings its tab up.
 */
import { renderTabStrip } from '../editor/tab-strip.js';
import { EDITOR_TABS, SHARED_ART_TOOLS, getEditorTab, setEditorTab } from './editor-tabs.js';

export const ART_TABS = Object.freeze([
  Object.freeze({ id: 'general', label: 'General', tools: Object.freeze([]) }),
  Object.freeze({ id: 'draw', label: 'Draw', tools: Object.freeze(['toolDraw', 'toolLine', 'toolRect', 'toolCircle', 'toolErase', 'toolExpand']) }),
  // Fred 2026-12-25 (regions, not tools): no Shape tab -- the Contour region replaces the Shape Lattice tool; #toolLattice is
  // the selected region's draw action (editor/lattice-side-column.js applyLatticeRegion), never armed on entering the tab
  Object.freeze({ id: 'lattice', label: 'Lattice', tools: Object.freeze(['toolLattice']) }),
  Object.freeze({ id: 'text', label: 'Text', tools: Object.freeze(['toolText']) }),
  Object.freeze({ id: 'edit', label: 'Edit', tools: Object.freeze(['toolSelect', 'toolNode', 'toolCut', 'toolStripe', 'toolFit', 'toolDelete', 'toolResetTransform', 'toolFlattenTransform']) }),
]);
export const ART_DEFAULT_TAB = 'edit';
// (ART_GENERAL_GROUPS retired: the stroke / colour / style groups are the drawing tools' row of the context bar,
// main/editor-tool-bar.js EDITOR_TOOL_BAR.artwork)

/** Pure: the editor mode a tool button arms (the editor's own `tool<Mode>` id convention, editor-ui.js setMode); the
 *  action buttons (Fit, Delete, the transforms) arm none. */
const ACTION_BUTTONS = new Set(['toolFit', 'toolDelete', 'toolResetTransform', 'toolFlattenTransform']);
export const modeOfToolButton = (id) => (ACTION_BUTTONS.has(id) ? null : id.replace(/^tool/, '').replace(/^./, (c) => c.toLowerCase()));
/** Pure: the tab whose tools arm `mode`, else null (a mode no Artwork tool arms, e.g. a Brick mode). */
export function artTabOfMode(mode) {
  const tab = ART_TABS.find((t) => t.tools.some((b) => modeOfToolButton(b) === mode));
  return tab ? tab.id : null;
}

/** Redesign phase 2: the top-level editor tab (EDITOR_TABS) whose `artTabs` hold an Art tab -- Draw or Lattice. */
export const topTabOfArtTab = (id) => (EDITOR_TABS.find((t) => (t.artTabs || []).includes(id)) || {}).id || null;
/** Redesign phase 3: the tool row is the top tab's PERMANENT set (EDITOR_TABS `tools`: the shared set, a divider, its
 *  own), in the declared order -- not filtered per Art tab any more. Buttons not listed (the actions, moved out by
 *  main/editor-chrome.js; the other tab's tools) are hidden; the button elements are kept, ids and handlers intact. */
function _layoutToolRow(top) {
  const row = document.getElementById('editorToolbarArtwork');
  const own = (EDITOR_TABS.find((t) => t.id === top) || {}).tools;
  if (!row || !own) return;
  let divider = document.getElementById('artToolsSharedDivider');
  if (!divider) { divider = document.createElement('div'); divider.id = 'artToolsSharedDivider'; divider.className = 'tool-divider'; }
  const shared = own.filter((id) => SHARED_ART_TOOLS.includes(id));
  for (const id of shared) { const b = document.getElementById(id); if (b) row.appendChild(b); }
  row.appendChild(divider);
  for (const id of own.filter((x) => !shared.includes(x))) { const b = document.getElementById(id); if (b) row.appendChild(b); }
  for (const el of row.children) if (el !== divider) el.style.display = own.includes(el.id) ? '' : 'none';
  divider.style.display = '';
  // (whether the row shows is the top bar's: main/editor-tool-bar.js syncToolBarTools shows the active tab's host only -- a
  // mode change seen from the Brick tab lays this row out without showing it there)
}
/** The strip is never shown. Phase 4 hid it on the Draw tab (its collapse tree replaced it); the editor TREE (owner
 *  2026-12-23) hides it on the Lattice tab too: the tree's selection is what picks the panels (main/layer-stack.js
 *  EDITOR_PANEL_SCOPES), the tool row holds every tool -- this second tab level only carries a pick out. Its buttons stay in
 *  the page (the brick matrix and the shortcuts still reach them). */
function _showStripFor(top) {
  const def = EDITOR_TABS.find((t) => t.id === top) || {};
  if (!def.artTabs) return;
  for (const t of ART_TABS) { const b = document.getElementById(`artTab_${t.id}`); if (b) b.style.display = 'none'; }
}

let _tab = ART_DEFAULT_TAB;
let _sync = null;
let _switching = false; // setArtTab is switching the top tab itself
export const activeArtTab = () => _tab;

export function setArtTab(id, { arm = true } = {}) {
  const tab = ART_TABS.find((t) => t.id === id);
  if (!tab || typeof document === 'undefined') return;
  // an Art tab of the OTHER top tab (artTab_lattice picked from Draw -- the matrix's and a shortcut's way in): that
  // top tab first, then this Art tab
  const top = topTabOfArtTab(id);
  // (from Draw / Lattice, or an explicit pick; a mode change seen from the Brick or Photo tab leaves the tab alone)
  const onArtTop = EDITOR_TABS.some((t) => t.id === getEditorTab() && t.artTabs);
  if (top && getEditorTab() !== top && (onArtTop || arm)) { _switching = true; try { setEditorTab(top); } finally { _switching = false; } }
  _tab = id;
  _showStripFor(top || getEditorTab());
  _layoutToolRow(top || getEditorTab());
  if (_sync) _sync(id);
  if (!arm) return;
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  const first = tab.tools.find((b) => modeOfToolButton(b));
  if (first && editor && artTabOfMode(editor._currentMode) !== id) document.getElementById(first)?.click();
}

export function initArtTabs() {
  const strip = typeof document !== 'undefined' ? document.getElementById('artTabStrip') : null;
  if (!strip) return;
  _sync = renderTabStrip(strip, ART_TABS, (id) => setArtTab(id), { idPrefix: 'artTab_' });
  // a top tab with Art tabs shows its own; entering one leaves the other's Art tab (its declared default)
  document.addEventListener('editorTabChanged', (e) => {
    const top = EDITOR_TABS.find((t) => t.id === (e.detail && e.detail.tab));
    if (!top || !top.artTabs || _switching) return;
    _showStripFor(top.id);
    _layoutToolRow(top.id);
    if (!top.artTabs.includes(_tab)) setArtTab(top.artDefault || top.artTabs[0], { arm: false });
  });
  document.addEventListener('editorModeChanged', (e) => {
    const mode = e.detail && e.detail.mode;
    const t = artTabOfMode(mode);
    if (!t || t === _tab) return;
    // a mode the CURRENT top tab owns too (EDITOR_TABS `modes`: Select, Cut, Erase, Stripe on Lattice) keeps that tab --
    // measured 2026-11-23: Draw with Line armed, one tap on Lattice, and the switch's own "back to Select"
    // (global-events.js) read Select as Draw's Edit tab and put Draw back up
    const cur = EDITOR_TABS.find((x) => x.id === getEditorTab());
    if (cur && cur.artTabs && !cur.artTabs.includes(t) && (cur.modes || []).includes(mode)) return;
    setArtTab(t, { arm: false });
  });
  setArtTab(ART_DEFAULT_TAB, { arm: false });
}
