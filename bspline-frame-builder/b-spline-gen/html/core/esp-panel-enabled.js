/**
 * core/esp-panel-enabled.js -- the Settings "Connect ESP panel" switch: a per-DEVICE preference, the same shape as
 * core/job-timeline-enabled.js (a dedicated localStorage key, never P / the project file). DEFAULT OFF.
 *
 * Off: main/esp-panel-switch.js never imports the panel modules (main/esp-panel*.js, main/esp-panel-vendor/), so
 * nothing listens, nothing renders differently and no link is opened. A saved board never carries this setting.
 */
export const ESP_PANEL_ENABLED_KEY = 'bspline.espPanel.enabled';

export function isEspPanelEnabled() {
  try { return localStorage.getItem(ESP_PANEL_ENABLED_KEY) === '1'; } catch (_) { return false; }
}

export function setEspPanelEnabled(value) {
  try { localStorage.setItem(ESP_PANEL_ENABLED_KEY, value ? '1' : '0'); } catch (_) { /* not remembered */ }
}
