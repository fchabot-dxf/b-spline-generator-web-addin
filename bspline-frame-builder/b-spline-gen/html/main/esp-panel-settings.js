/**
 * main/esp-panel-settings.js -- what Settings > "Connect ESP panel" shows once the switch is on (the box
 * #espPanelSettings under it, bspline_gen_palette.html): the link's status line (onStatus: connected / busy: held by
 * ... / off), Connect over Bluetooth or Wi-Fi, Disconnect, the board's ROLE (main/esp-panel.js ESP_PANEL_ROLES), and
 * per sidebar section the list of its controls with a show / hide tick and up / down (the user's overrides,
 * main/esp-panel-items.js ESP_PANEL_OVERRIDES), and a short board label field per control (max 40 characters). Loaded with main/esp-panel.js, only while the switch is on.
 */
import { sectionControls, itemsOf, applyOverrides, loadOverrides, saveOverrides, setControlHidden, setControlLabel, moveControl } from './esp-panel-items.js';

/** The status line's words for an onStatus state. */
export function statusText(s) {
  const how = s.transport === 'bluetooth' ? 'Bluetooth' : s.transport === 'websocket' ? 'Wi-Fi' : '';
  switch (s.state) {
    case 'linked': return `connected${how ? ` (${how})` : ''}`;
    case 'busy': return `busy: ${s.message || 'held by another app'}`;
    case 'taken': return `taken: ${s.message || 'another app took the board'}`;
    case 'connecting': return `connecting${s.message ? ` (${s.message})` : ''}`;
    case 'lost': return `lost, retrying${s.message ? ` (${s.message})` : ''}`;
    case 'version': return s.message || 'version mismatch';
    default: return `off${s.message ? ` (${s.message})` : ''}`;
  }
}

const TOUCH = 'min-height:28px;'; // AGENTS.md: touch targets >= 28 px
const NOTE = 'font-size:11px; color:#666; margin-top:6px;';

export function renderEspPanelSettings(container, session) {
  const doc = container.ownerDocument;
  const el = (tag, props = {}, ...kids) => { const n = doc.createElement(tag); Object.assign(n, props); n.append(...kids); return n; };
  const btn = (id, text, onclick) => el('button', { type: 'button', id, className: 'cad-btn cad-btn-secondary', textContent: text, onclick, style: `${TOUCH} flex:1 1 auto;` });

  const statusEl = el('div', { id: 'espPanelStatus', style: 'font-size:12px; margin:6px 0;' });
  const hasBt = !!doc.defaultView?.navigator?.bluetooth;
  const https = doc.defaultView?.location?.protocol === 'https:';
  const bt = btn('espPanelConnectBt', 'Connect (Bluetooth)', () => session.connectBluetooth());
  bt.disabled = !hasBt;
  const wifi = btn('espPanelConnectWifi', 'Connect (Wi-Fi)', () => session.connectWifi());
  wifi.disabled = https; // a secure page may not open ws:// (the browser refuses it)
  const off = btn('espPanelDisconnect', 'Disconnect', () => session.disconnect());
  const notes = el('div', { style: NOTE });
  notes.textContent = `${hasBt ? 'Bluetooth: pick the board in the browser\'s list (Chrome / Edge); next visits reconnect by themselves.' : 'This browser has no Bluetooth: use Chrome or Edge.'} `
    + `Wi-Fi (${session.wsUrl}) only works from an http:// page${https ? ': this page is https, so use Bluetooth here.' : '.'}`;

  const roleSel = el('select', { id: 'espPanelRole', style: `${TOUCH} flex:1;` });
  for (const r of session.roles) roleSel.append(el('option', { value: r.id, textContent: r.label, title: r.title }));
  roleSel.addEventListener('change', () => session.setRole(roleSel.value));
  const roleNow = el('span', { style: 'font-size:11px; color:#666;' });
  const roleRow = el('label', { style: 'display:flex; flex-direction:row; align-items:center; gap:8px; margin:8px 0 0; font-size:12px; font-weight:400;' }, el('span', { textContent: 'Board shows' }), roleSel, roleNow);

  // per section: its controls, a tick = shown on the board, up / down = their order there
  const list = el('div', { id: 'espPanelControlLists' });
  const controls = el('details', { id: 'espPanelControls', style: 'margin-top:8px;' },
    el('summary', { textContent: 'Palette: controls per section', style: `${TOUCH} cursor:pointer; font-size:12px;` }), list);
  const openSections = new Set();
  function drawSection(box, panel, key) {
    const ov = loadOverrides(session.storage);
    const so = ov.sections[key] || {};
    const hidden = new Set(so.hidden || []);
    const items = applyOverrides(itemsOf(sectionControls(panel, { includeHidden: true })), { ...so, hidden: [] });
    const generated = new Map(itemsOf(sectionControls(panel, { includeHidden: true })).map((it) => [it.id, it.label]));
    const keys = items.map((it) => it.id);
    const rows = items.map((it, i) => {
      const tick = el('input', { type: 'checkbox', checked: !hidden.has(it.id), title: 'Show on the board', style: 'width:auto; margin:0; flex:0 0 auto;' });
      tick.dataset.espControl = it.id;
      tick.addEventListener('change', () => { saveOverrides(setControlHidden(loadOverrides(session.storage), key, it.id, !tick.checked), session.storage); session.overridesChanged(); });
      const move = (d, t) => { const b = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary', textContent: t, title: d < 0 ? 'Up' : 'Down', style: 'min-width:28px; min-height:28px; padding:0;' });
        b.disabled = i + d < 0 || i + d >= items.length;
        b.addEventListener('click', () => { saveOverrides(moveControl(loadOverrides(session.storage), key, keys, it.id, d), session.storage); session.overridesChanged(); drawSection(box, panel, key); });
        return b; };
      const short = el('input', { type: 'text', maxLength: 40, placeholder: generated.get(it.id), value: (so.labels || {})[it.id] || '', title: 'Short label on the board', style: `${TOUCH} flex:1 1 90px; min-width:60px; width:auto; margin:0; font-size:12px;` });
      short.dataset.espLabel = it.id;
      short.addEventListener('change', () => { saveOverrides(setControlLabel(loadOverrides(session.storage), key, it.id, short.value), session.storage); session.overridesChanged(); });
      return el('div', { style: `display:flex; align-items:center; gap:6px; flex-wrap:wrap; ${TOUCH}` },
        el('label', { style: 'display:flex; flex-direction:row; align-items:center; gap:6px; flex:1 1 90px; min-width:0; margin:0; font-size:12px; font-weight:400;' }, tick, el('span', { textContent: generated.get(it.id), title: it.id, style: 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap;' })),
        short, move(-1, '↑'), move(1, '↓'));
    });
    box.replaceChildren(...(rows.length ? rows : [el('div', { textContent: 'No controls the board can show here yet.', style: NOTE })]));
  }
  function drawLists() {
    list.replaceChildren();
    for (const panel of session.sectionPanels()) {
      const key = [...panel.classList].find((c) => c.startsWith('panel-') && c !== 'panel-body' && c !== 'panel-header');
      const box = el('div', { style: 'padding:2px 0 6px 8px;' });
      const d = el('details', { open: openSections.has(key) }, el('summary', { textContent: session.titleOf(panel), style: `${TOUCH} cursor:pointer; font-size:12px;` }), box);
      d.dataset.espSection = key;
      d.addEventListener('toggle', () => { if (d.open) { openSections.add(key); drawSection(box, panel, key); } else openSections.delete(key); });
      if (d.open) drawSection(box, panel, key);
      list.append(d);
    }
  }
  controls.addEventListener('toggle', () => { if (controls.open) drawLists(); });

  const root = el('div', { className: 'esp-panel-settings' },
    statusEl,
    el('div', { style: 'display:flex; gap:6px; flex-wrap:wrap;' }, bt, wifi, off),
    notes, roleRow, controls);
  container.replaceChildren(root);
  container.hidden = false;

  const api = {
    status(s) { statusEl.textContent = `Status: ${statusText(s)}`; },
    redraw() {
      roleSel.value = session.role;
      roleNow.textContent = session.role === 'auto' && session.mode ? `(now: ${session.mode === 'preview' ? 'Preview' : 'Palette'})` : '';
      api.status(session.status);
      if (controls.open) drawLists();
    },
    remove() { container.replaceChildren(); container.hidden = true; },
  };
  api.redraw();
  return api;
}
