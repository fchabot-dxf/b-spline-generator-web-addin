/**
 * core/gamepad-enabled.js -- the Settings "Game controller" switch: a per-DEVICE preference, the same shape as
 * core/job-timeline-enabled.js (a dedicated localStorage key, never P / the project file). DEFAULT OFF.
 *
 * Off: main/gamepad-switch.js never imports the controller modules (main/gamepad-input.js, core/gamepad-map.js), so no
 * listener is added and no frame poll runs. A saved board never carries this setting.
 */
export const GAMEPAD_ENABLED_KEY = 'bspline.gamepad.enabled';

export function isGamepadEnabled() {
  try { return localStorage.getItem(GAMEPAD_ENABLED_KEY) === '1'; } catch (_) { return false; }
}

export function setGamepadEnabled(value) {
  try { localStorage.setItem(GAMEPAD_ENABLED_KEY, value ? '1' : '0'); } catch (_) { /* not remembered */ }
}
