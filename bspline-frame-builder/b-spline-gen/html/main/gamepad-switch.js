/**
 * main/gamepad-switch.js -- the Settings switch "Game controller" (#gamepadEnabled) and NOTHING else: the only
 * controller code that loads while it is off. Same shape as the Job timeline switch (main/header-controls.js +
 * core/job-timeline-enabled.js): the checkbox mirrors the per-device preference and writes it back on change.
 * On (now, or at load when it was left on): main/gamepad-input.js is imported (lazily) and started; it fills
 * #gamepadSettings (status, the button list to reassign). Off: it is stopped if it was loaded; if it never was, nothing
 * is imported, listened to or polled.
 */
import { isGamepadEnabled, setGamepadEnabled } from '../core/gamepad-enabled.js';

export const loadGamepadInput = () => import('./gamepad-input.js');

export function bindGamepadSwitch(preview, { doc = document, load = loadGamepadInput } = {}) {
  const cb = doc.getElementById('gamepadEnabled');
  if (!cb) return null;
  const box = doc.getElementById('gamepadSettings');
  let mod = null;
  const start = async () => {
    try {
      mod = mod || await load();
      if (cb.checked) mod.startGamepad({ preview, container: box, doc });
    } catch (e) {
      console.warn('[gamepad] could not load', e);
      if (box) { box.hidden = false; box.textContent = `Game controller could not load: ${e.message}`; }
    }
  };
  cb.checked = isGamepadEnabled();
  cb.addEventListener('change', () => {
    setGamepadEnabled(cb.checked);
    if (cb.checked) start();
    else if (mod) mod.stopGamepad();
    else if (box) { box.replaceChildren(); box.hidden = true; }
  });
  if (cb.checked) start();
  return { get loaded() { return !!mod; } };
}
