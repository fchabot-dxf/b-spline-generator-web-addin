/**
 * main/esp-panel-switch.js -- the Settings switch "Connect ESP panel" (#espPanelEnabled) and NOTHING else: the only
 * ESP-panel code that loads while it is off. Same shape as the Job timeline switch (main/header-controls.js +
 * core/job-timeline-enabled.js): the checkbox mirrors the per-device preference and writes it back on change.
 * On (now, or at load when it was left on): main/esp-panel.js is imported (lazily) and started in #espPanelSettings.
 * Off: it is stopped if it was loaded; if it never was, nothing is imported, listened to or changed.
 */
import { isEspPanelEnabled, setEspPanelEnabled } from '../core/esp-panel-enabled.js';

export const loadEspPanel = () => import('./esp-panel.js');

export function bindEspPanelSwitch(preview, { doc = document, load = loadEspPanel } = {}) {
  const cb = doc.getElementById('espPanelEnabled');
  if (!cb) return null;
  const box = doc.getElementById('espPanelSettings');
  let mod = null;
  const start = async () => {
    try {
      mod = mod || await load();
      if (cb.checked) mod.startEspPanel({ preview, container: box, doc });
    } catch (e) {
      console.warn('[esp-panel] could not load', e);
      if (box) { box.hidden = false; box.textContent = `ESP panel could not load: ${e.message}`; }
    }
  };
  cb.checked = isEspPanelEnabled();
  cb.addEventListener('change', () => {
    setEspPanelEnabled(cb.checked);
    if (cb.checked) start();
    else if (mod) mod.stopEspPanel();
    else if (box) { box.replaceChildren(); box.hidden = true; }
  });
  if (cb.checked) start();
  return { get loaded() { return !!mod; } };
}
