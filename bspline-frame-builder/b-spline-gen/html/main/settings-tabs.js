/**
 * settings-tabs.js -- the Settings modal split into tabs (Fred 2026-12-20: "review the setting modal, and separate by
 * tabs"). SETTINGS_TABS declares each tab and the rows (the .cad-panel-section ids in the modal body) that sit in it;
 * mountSettingsTabs() moves every row into its tab's pane and heads the modal with the ONE tab strip
 * (editor/tab-strip.js). A row no tab lists falls into SETTINGS_UNLISTED_TAB, so a new row never vanishes. The last
 * opened tab is remembered per device (first open = General); a tab whose rows are all hidden in this mode has its
 * button hidden (a row is hidden by its own inline display:none / hidden, or .fusion-only / .web-only).
 */
import { renderTabStrip } from '../editor/tab-strip.js';

export const SETTINGS_TAB_KEY = 'bspline.settings.tab';
export const SETTINGS_TABS = Object.freeze([
  Object.freeze({ id: 'general', label: 'General', rows: Object.freeze(['settingsUndoRow', 'settingsHapticRow', 'settingsJobTimelineRow', 'settingsThickenRow']) }),
  Object.freeze({ id: 'devices', label: 'Devices', rows: Object.freeze(['espPanelSection', 'gamepadSection']) }),
  Object.freeze({ id: 'fusion', label: 'Fusion', rows: Object.freeze(['clearFusionSection', 'addinInstallSection', 'settingsSendCentrelinesRow']) }),
  Object.freeze({ id: 'help', label: 'Help', rows: Object.freeze(['settingsShortcutsRow', 'btnCopyLogSection', 'editPasswordSection', 'usageLogSection', 'settingsVersionRow']) }),
]);
export const SETTINGS_UNLISTED_TAB = 'general';
export const SETTINGS_DEFAULT_TAB = 'general';

const tabIds = () => SETTINGS_TABS.map((t) => t.id);

/** Pure-ish: the tab to open (the saved one if it still exists, else General). */
export function savedSettingsTab(storage = globalThis.localStorage) {
  try { const v = storage.getItem(SETTINGS_TAB_KEY); if (tabIds().includes(v)) return v; } catch (_) { /* storage blocked */ }
  return SETTINGS_DEFAULT_TAB;
}

/** Is this row visible in the current mode? (inline display:none / hidden attr / .fusion-only / .web-only) */
export function rowShown(el, fusion) {
  if (!el) return false;
  if (el.hidden || el.style.display === 'none') return false;
  if (el.classList.contains('fusion-only') && !fusion) return false;
  if (el.classList.contains('web-only') && fusion) return false;
  return true;
}

/** Moves every row into its tab's pane, renders the strip, returns { select, refresh }. */
export function mountSettingsTabs(root = document) {
  const win = root.getElementById('settings-panel');
  const body = win?.querySelector('.cad-modal-body');
  if (!win || !body) return null;
  const rows = [...body.children].filter((c) => c.classList.contains('cad-panel-section'));
  const panes = {};
  for (const t of SETTINGS_TABS) {
    const pane = root.createElement('div');
    pane.className = 'settings-pane';
    pane.dataset.settingsPane = t.id;
    pane.setAttribute('role', 'tabpanel');
    panes[t.id] = pane;
  }
  const home = (row) => SETTINGS_TABS.find((t) => t.rows.includes(row.id))?.id || SETTINGS_UNLISTED_TAB;
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const t of SETTINGS_TABS) for (const id of t.rows) if (byId.has(id)) panes[t.id].appendChild(byId.get(id));
  for (const r of rows) if (!r.parentElement || r.parentElement === body) panes[home(r)].appendChild(r);
  body.textContent = '';
  for (const t of SETTINGS_TABS) body.appendChild(panes[t.id]);

  const strip = root.createElement('div');
  strip.id = 'settingsTabs';
  strip.className = 'settings-tabs';
  body.parentElement.insertBefore(strip, body);
  let current = savedSettingsTab();
  const sync = renderTabStrip(strip, SETTINGS_TABS, (id) => select(id), { idPrefix: 'settingsTab_' });

  const fusionNow = () => root.body.classList.contains('fusion-mode');
  const visibleTabs = () => SETTINGS_TABS.filter((t) => t.rows.some((id) => rowShown(root.getElementById(id), fusionNow())));
  function paint() {
    const shown = visibleTabs().map((t) => t.id);
    if (!shown.includes(current)) current = shown.includes(SETTINGS_DEFAULT_TAB) ? SETTINGS_DEFAULT_TAB : shown[0];
    for (const b of strip.querySelectorAll('.ui-tab')) b.hidden = !shown.includes(b.dataset.tab);
    for (const t of SETTINGS_TABS) panes[t.id].hidden = t.id !== current;
    sync(current);
  }
  function select(id) {
    if (!tabIds().includes(id)) return;
    current = id;
    try { localStorage.setItem(SETTINGS_TAB_KEY, id); } catch (_) { /* nothing remembered */ }
    paint();
  }
  paint();
  return { select, refresh: paint, current: () => current };
}
