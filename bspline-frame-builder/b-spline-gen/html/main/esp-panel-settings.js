/**
 * main/esp-panel-settings.js -- what Settings > "Connect ESP panel" shows once the switch is on (the box
 * #espPanelSettings under it, bspline_gen_palette.html). FIRST (Fred 2026-12-21: the picks below were "too many and too
 * specific"): the MODE tiles (main/esp-panel-content.js ESP_MODES, one tile each with its picture: the app's icon grid
 * picker, main/icon-select.js mountIconGrid) and the CONTENT TYPE boxes (ESP_CONTENT_TYPES: "On the board", "Also on the
 * site"), read from and written into the settings below (main/esp-panel.js content / setContent), so a box changed by
 * hand shows the mode as Custom and Advanced always agrees; under the mode, the ALTERNATE (owner 2026-12-21: a compact pick
 * among the same modes, or None: what the swap flips to, main/esp-panel.js session.swap). Everything else is the closed
 * ADVANCED fold, as it was:
 * the client's full connect control (#espPanelConnect:
 * link.connectControl, esp32-lab 9bb1add panel/INTEGRATING.md step 4, the same in every app -- a status dot, the state in
 * words and one button for the state: Connect (the client picks the way: Bluetooth on an https page, Wi-Fi on http), a
 * small Connect (Bluetooth) on http, Stop, Disconnect, and Connect again (it takes the board) when another app holds it; styled to the app's look
 * by the .esp-connect rules in bspline_gen_palette.html; the header's compact connect button follows the same link), the
 * board's ROLE (main/esp-panel.js ESP_PANEL_ROLES), and
 * per sidebar section the list of its controls with a show / hide tick and up / down (the user's overrides,
 * main/esp-panel-items.js ESP_PANEL_OVERRIDES), and a short board label field per control (max 40 characters); the
 * same lists per EDITOR tab (its Tools, its Layers, each tool's Tool options: main/esp-panel-editor.js); and "Board
 * shows ... when": the rules of main/esp-panel-rules.js, one readable line each, the page picked per rule; a Pin per control
 * (My controls, main/esp-panel-pins.js) and the "My controls" list (their order, Unpin); "Board Home's buttons" (the
 * overrides' `home`, main/esp-panel-menu.js ESP_HOME_ACTIONS the default: their order, Remove, and Add any header / sidebar
 * button, the same way as the pins); "Hide in the app while the board
 * shows it": one switch per page of main/esp-panel-hide.js ESP_HIDE_IN_APP (default off), the whole sidebar first. This box
 * lives in the header's Settings, outside the sidebar: with the sidebar hidden it is the way back (Disconnect, or untick;
 * the list starts open while the whole-sidebar switch is on, so the untick is right there).
 * Loaded with main/esp-panel.js, only while the switch is on.
 */
import { sectionControls, itemsOf, applyOverrides, loadOverrides, saveOverrides, setControlHidden, setControlLabel, moveControl, overridesAt, setRuleTarget, setPinned, movePin, setHideInApp, setHome, moveHome } from './esp-panel-items.js';
import { HOME_CANDIDATES, homeLabel } from './esp-panel-menu.js';
import { hideSwitches, hideSwitchOn } from './esp-panel-hide.js';
import { pinnedControl } from './esp-panel-pins.js';
import { EDITOR_TABS } from './editor-tabs.js';
import { editorPageControls, editorPath, toolsWithOptions } from './esp-panel-editor.js';
import { ESP_PANEL_RULES, ESP_PANEL_PAGES, ruleTarget } from './esp-panel-rules.js';
import { modeOf, modeLabelOf, modePicture, layoutOf, setBoxes, alternateLabel, ESP_ALT_NONE, ESP_ALT_CUSTOM } from './esp-panel-content.js';
import { mountIconGrid, mountIconSelect, refreshIconSelect } from './icon-select.js';

const TOUCH = 'min-height:28px;'; // AGENTS.md: touch targets >= 28 px
const NOTE = 'font-size:11px; color:#666; margin-top:6px;';
const WRAP = 'min-width:0; overflow-wrap:anywhere;'; // a long control name wraps onto a second line, never clipped (the panel is 320 px)

export function renderEspPanelSettings(container, session) {
  const doc = container.ownerDocument;
  const el = (tag, props = {}, ...kids) => { const n = doc.createElement(tag); Object.assign(n, props); n.append(...kids); return n; };

  // the client's full connect control (the same in every app): its dot, words and button, redrawn by the client on each state
  const connectBox = el('div', { id: 'espPanelConnect', style: 'margin:6px 0;' });
  const connect = session.connectControl(connectBox);
  const hasBt = !!doc.defaultView?.navigator?.bluetooth;
  const https = doc.defaultView?.location?.protocol === 'https:';
  // Bluetooth's sentence is .web-only (styles/layout-app.css): the Fusion palette's browser has no Bluetooth picker
  const notes = el('div', { style: NOTE },
    el('span', { className: 'web-only', textContent: hasBt ? 'Bluetooth asks you to pick the board each visit, unless Chrome\'s "Experimental Web Platform features" flag is on. ' : 'This browser has no Bluetooth: use Chrome or Edge. ' }),
    `Wi-Fi (${session.wsUrl}) only works from an http:// page${https ? ': this page is https, so use Bluetooth here.' : '.'}`);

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
  /** One list of controls (a section, an editor page): `gen()` its generated items (hidden rows too), `key` where its
   *  overrides live (a section key or an editor path). */
  function drawList(box, gen, key) {
    const ov = loadOverrides(session.storage);
    const so = overridesAt(ov, key) || {};
    const hidden = new Set(so.hidden || []);
    const all = gen();
    const items = applyOverrides(all, { ...so, hidden: [] });
    const generated = new Map(all.map((it) => [it.id, it.label]));
    const keys = items.map((it) => it.id);
    const rows = items.map((it, i) => {
      const tick = el('input', { type: 'checkbox', checked: !hidden.has(it.id), title: 'Show on the board', style: 'width:auto; margin:0; flex:0 0 auto;' });
      tick.dataset.espControl = it.id;
      tick.addEventListener('change', () => { saveOverrides(setControlHidden(loadOverrides(session.storage), key, it.id, !tick.checked), session.storage); session.overridesChanged(); });
      const move = (d, t) => { const b = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary', textContent: t, title: d < 0 ? 'Up' : 'Down', style: 'min-width:28px; min-height:28px; padding:0;' });
        b.disabled = i + d < 0 || i + d >= items.length;
        b.addEventListener('click', () => { saveOverrides(moveControl(loadOverrides(session.storage), key, keys, it.id, d), session.storage); session.overridesChanged(); drawList(box, gen, key); });
        return b; };
      const pin = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary', textContent: 'Pin', title: 'Pin to My controls (the board\'s first page)', style: 'min-width:36px; min-height:28px; padding:0 4px; font-size:11px;' });
      pin.dataset.espPin = it.id;
      const pinned = () => loadOverrides(session.storage).pins.includes(it.id);
      const paintPin = () => { const on = pinned(); pin.setAttribute('aria-pressed', String(on)); pin.classList.toggle('active', on); };
      paintPin();
      pin.addEventListener('click', () => { saveOverrides(setPinned(loadOverrides(session.storage), it.id, !pinned()), session.storage); session.overridesChanged(); paintPin(); if (pinsBox.open) drawPins(); });
      const short = el('input', { type: 'text', maxLength: 40, placeholder: generated.get(it.id), value: (so.labels || {})[it.id] || '', title: 'Short label on the board', style: `${TOUCH} flex:1 1 90px; min-width:60px; width:auto; margin:0; font-size:12px;` });
      short.dataset.espLabel = it.id;
      short.addEventListener('change', () => { saveOverrides(setControlLabel(loadOverrides(session.storage), key, it.id, short.value), session.storage); session.overridesChanged(); });
      return el('div', { style: `display:flex; align-items:center; gap:6px; flex-wrap:wrap; ${TOUCH}` },
        el('label', { style: 'display:flex; flex-direction:row; align-items:center; gap:6px; flex:1 1 90px; min-width:0; margin:0; font-size:12px; font-weight:400;' }, tick, el('span', { textContent: generated.get(it.id), title: it.id, style: WRAP })),
        short, pin, move(-1, '↑'), move(1, '↓'));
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
      const gen = () => itemsOf(sectionControls(panel, { includeHidden: true }));
      d.addEventListener('toggle', () => { if (d.open) { openSections.add(key); drawList(box, gen, key); } else openSections.delete(key); });
      if (d.open) drawList(box, gen, key);
      list.append(d);
    }
  }
  controls.addEventListener('toggle', () => { if (controls.open) drawLists(); });

  // per editor tab: its Tools, its Layers, each tool's Tool options (the same lists)
  const edList = el('div', { id: 'espPanelEditorLists' });
  const editorBox = el('details', { id: 'espPanelEditor', style: 'margin-top:8px;' },
    el('summary', { textContent: 'Palette: editor tools per tab', style: `${TOUCH} cursor:pointer; font-size:12px;` }), edList);
  const openEditor = new Set();
  const sub = (title, gen, key, id) => {
    const box = el('div', { style: 'padding:2px 0 6px 8px;' });
    const d = el('details', { open: openEditor.has(id) }, el('summary', { textContent: title, style: `${TOUCH} cursor:pointer; font-size:12px;` }), box);
    d.dataset.espEditor = id;
    d.addEventListener('toggle', () => { if (d.open) { openEditor.add(id); drawList(box, gen, key); } else openEditor.delete(id); });
    if (d.open) drawList(box, gen, key);
    return d;
  };
  function drawEditorLists() {
    edList.replaceChildren();
    for (const t of EDITOR_TABS) {
      const doc0 = session.doc;
      const gen = (page, tool = null) => () => itemsOf(editorPageControls(page, t.id, { includeHidden: true, doc: doc0, ...(page === 'options' ? { tool } : {}) }));
      const kids = [sub('Tools', gen('tools'), editorPath(t.id, 'tools'), `${t.id}/tools`), sub('Layers', gen('layers'), editorPath(t.id, 'layers'), `${t.id}/layers`),
        ...toolsWithOptions(t.id).map((tool) => sub(`Tool options: ${tool}`, gen('options', tool), editorPath(t.id, 'options', tool), `${t.id}/options/${tool}`))];
      const box = el('div', { style: 'padding:2px 0 6px 8px;' }, ...kids);
      const d = el('details', { open: openEditor.has(t.id) }, el('summary', { textContent: t.label, style: `${TOUCH} cursor:pointer; font-size:12px;` }), box);
      d.dataset.espEditorTab = t.id;
      d.addEventListener('toggle', () => { if (d.open) openEditor.add(t.id); else openEditor.delete(t.id); });
      edList.append(d);
    }
  }
  editorBox.addEventListener('toggle', () => { if (editorBox.open) drawEditorLists(); });

  // My controls: the pins in their board order, each moved up / down or unpinned (a pin the page does not have now is
  // listed, marked, and kept)
  const pinsList = el('div', { id: 'espPanelPinList' });
  const pinsBox = el('details', { id: 'espPanelPins', style: 'margin-top:8px;' },
    el('summary', { textContent: 'My controls (pinned)', style: `${TOUCH} cursor:pointer; font-size:12px;` }), pinsList);
  function drawPins() {
    const pins = loadOverrides(session.storage).pins;
    const change = (o) => { saveOverrides(o, session.storage); session.overridesChanged(); drawPins(); if (controls.open) drawLists(); if (editorBox.open) drawEditorLists(); };
    const rows = pins.map((key, i) => {
      const c = pinnedControl(key, session.doc);
      const b = (t, title, fn, off) => { const x = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary', textContent: t, title, style: 'min-width:28px; min-height:28px; padding:0 4px;' }); x.disabled = !!off; x.addEventListener('click', fn); return x; };
      const row = el('div', { style: `display:flex; align-items:center; gap:6px; font-size:12px; ${TOUCH}` },
        el('span', { textContent: c ? c.label : `${key} (not on the page now)`, title: key, style: `flex:1 1 auto; ${WRAP}` }),
        b('↑', 'Up', () => change(movePin(loadOverrides(session.storage), key, -1)), i === 0),
        b('↓', 'Down', () => change(movePin(loadOverrides(session.storage), key, 1)), i === pins.length - 1),
        b('Unpin', 'Unpin', () => change(setPinned(loadOverrides(session.storage), key, false))));
      row.dataset.espPinRow = key;
      return row;
    });
    pinsList.replaceChildren(...(rows.length ? rows : [el('div', { textContent: 'Nothing pinned: use Pin beside a control below.', style: NOTE })]));
  }
  pinsBox.addEventListener('toggle', () => { if (pinsBox.open) drawPins(); });

  // the board Home's buttons: in their order, each moved up / down or removed; any header / sidebar button added (a button
  // the page does not have now is listed, marked, and kept)
  const homeList = el('div', { id: 'espPanelHomeList' });
  const homeBox = el('details', { id: 'espPanelHome', style: 'margin-top:8px;' },
    el('summary', { textContent: 'Board Home\'s buttons', style: `${TOUCH} cursor:pointer; font-size:12px;` }), homeList);
  function drawHome() {
    const home = loadOverrides(session.storage).home;
    const change = (o) => { saveOverrides(o, session.storage); session.overridesChanged(); drawHome(); };
    const b = (t, title, fn, off) => { const x = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary', textContent: t, title, style: 'min-width:28px; min-height:28px; padding:0 4px;' }); x.disabled = !!off; x.addEventListener('click', fn); return x; };
    const rows = home.map((id, i) => {
      const btn = session.doc.getElementById(id);
      const row = el('div', { style: `display:flex; align-items:center; gap:6px; font-size:12px; ${TOUCH}` },
        el('span', { textContent: btn ? homeLabel(btn) : `${id} (not on the page now)`, title: id, style: `flex:1 1 auto; ${WRAP}` }),
        b('↑', 'Up', () => change(moveHome(loadOverrides(session.storage), id, -1)), i === 0),
        b('↓', 'Down', () => change(moveHome(loadOverrides(session.storage), id, 1)), i === home.length - 1),
        b('Remove', 'Remove from Home', () => change(setHome(loadOverrides(session.storage), id, false))));
      row.dataset.espHomeRow = id;
      return row;
    });
    const pick = el('select', { id: 'espPanelHomeAdd', title: 'A header or sidebar button', style: `${TOUCH} flex:1 1 140px; min-width:0; font-size:12px;` });
    pick.append(el('option', { value: '', textContent: 'Add a button…' }));
    for (const c of session.doc.querySelectorAll(HOME_CANDIDATES)) if (!home.includes(c.id) && !c.closest('#espHeaderConnect')) pick.append(el('option', { value: c.id, textContent: homeLabel(c) }));
    pick.addEventListener('change', () => { if (pick.value) change(setHome(loadOverrides(session.storage), pick.value, true)); });
    homeList.replaceChildren(...(rows.length ? rows : [el('div', { textContent: 'No buttons on Home.', style: NOTE })]),
      el('div', { style: `display:flex; align-items:center; gap:6px; ${TOUCH}` }, pick));
  }
  homeBox.addEventListener('toggle', () => { if (homeBox.open) drawHome(); });

  // hide in the app while the board shows it: a switch per page (ESP_HIDE_IN_APP), each untouched one at its row's defaultOn
  const hideList = el('div', { id: 'espPanelHideList' });
  const hideBox = el('details', { id: 'espPanelHide', style: 'margin-top:8px;', open: hideSwitchOn(session.hideInApp ?? loadOverrides(session.storage).hideInApp, 'sidebar', hideSwitches(session).find((w) => w.id === 'sidebar')?.defaultOn) },
    el('summary', { textContent: 'Hide in the app while the board shows it', style: `${TOUCH} cursor:pointer; font-size:12px;` }), hideList);
  function drawHide() {
    const on = session.hideInApp ?? loadOverrides(session.storage).hideInApp;
    hideList.replaceChildren(...hideSwitches(session).map((sw) => {
      const tick = el('input', { type: 'checkbox', checked: hideSwitchOn(on, sw.id, sw.defaultOn), title: 'Hidden in the app while the board is linked and shows it', style: 'width:auto; margin:0; flex:0 0 auto;' });
      tick.dataset.espHide = sw.id;
      tick.addEventListener('change', () => { saveOverrides(setHideInApp(loadOverrides(session.storage), sw.id, tick.checked), session.storage); session.overridesChanged(); });
      return el('label', { style: `display:flex; flex-direction:row; align-items:center; gap:6px; margin:0; font-size:12px; font-weight:400; ${TOUCH}` }, tick, el('span', { textContent: sw.label }));
    }));
  }
  hideBox.addEventListener('toggle', () => { if (hideBox.open) drawHide(); });
  if (hideBox.open) drawHide();

  // "Board shows ... when": a readable line per rule (ESP_PANEL_RULES), its page picked from the ones it allows
  const rulesList = el('div', { id: 'espPanelRuleList' });
  const rulesBox = el('details', { id: 'espPanelRules', style: 'margin-top:8px;' },
    el('summary', { textContent: 'Board shows ... when', style: `${TOUCH} cursor:pointer; font-size:12px;` }), rulesList);
  function drawRules() {
    const ov = loadOverrides(session.storage);
    rulesList.replaceChildren(...ESP_PANEL_RULES.map((r) => {
      const sel = el('select', { title: r.label, style: `${TOUCH} flex:0 1 auto; font-size:12px;` });
      for (const pg of r.can) sel.append(el('option', { value: pg, textContent: ESP_PANEL_PAGES[pg].label }));
      sel.value = ruleTarget(r, ov);
      sel.disabled = r.can.length < 2;
      sel.dataset.espRule = r.id;
      sel.addEventListener('change', () => { saveOverrides(setRuleTarget(loadOverrides(session.storage), r.id, sel.value === r.brings ? '' : sel.value), session.storage); session.overridesChanged(); });
      return el('div', { style: `display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:12px; ${TOUCH}` }, el('span', { textContent: `${r.label} →`, style: 'flex:1 1 140px;' }), sel);
    }));
  }
  rulesBox.addEventListener('toggle', () => { if (rulesBox.open) drawRules(); });

  // ---- the modes and the content type boxes (main/esp-panel-content.js) ----
  const modeGrid = el('div', { id: 'espModeGrid' });
  for (const m of session.modes) {
    const tile = el('button', { type: 'button', className: 'cad-btn esp-mode-tile', title: m.title });
    tile.dataset.espMode = m.id;
    tile.dataset.name = m.label;
    tile.setAttribute('aria-label', m.label);
    tile.innerHTML = modePicture(m);
    tile.append(el('span', { className: 'esp-mode-name', textContent: m.label }));
    tile.addEventListener('click', () => session.setMode(m.id));
    modeGrid.append(tile);
  }
  const modeNow = el('div', { id: 'espModeNow', style: NOTE });
  // the ALTERNATE (owner 2026-12-21): a second, compact pick among the same modes (the app's icon dropdown over a select,
  // main/icon-select.js), or None; a stored set that matches no mode (what a swap left of a Custom one) shows as Custom.
  // Picked: the header's swap button (while linked), the board menu's Swap row and the BOOT key (key 1) flip main <-> alternate.
  const altSel = el('select', { id: 'espAltMode', title: 'Alternate mode: what the swap button flips to' });
  const altOption = (o) => el('option', { value: o.id, textContent: o.label, title: o.title });
  altSel.append(altOption(ESP_ALT_NONE), ...session.modes.map(altOption));
  altSel.addEventListener('change', () => session.setAlternate(altSel.value));
  const altIcon = (v) => {
    if (v === ESP_ALT_CUSTOM.id) { const a = session.alternate; return a?.set ? layoutOf(setBoxes(a.set, session.roleTypes)) : null; }
    const m = session.modes.find((x) => x.id === v);
    return m ? modePicture(m) : null;
  };
  const altRow = el('div', { id: 'espAltRow', style: `display:flex; align-items:center; gap:8px; margin:8px 0 0; font-size:12px; ${TOUCH}` }, el('span', { textContent: 'Alternate' }), altSel);
  const altNote = el('div', { style: NOTE, textContent: 'The swap button (in the header while the board is linked), the board menu\'s Swap row and the board\'s BOOT button flip between the mode above and this one.' });
  function drawAlt() {
    const a = alternateLabel(session.alternate, session.roleTypes);
    let custom = altSel.querySelector(`option[value="${ESP_ALT_CUSTOM.id}"]`);
    if (a.id === ESP_ALT_CUSTOM.id && !custom) altSel.append(custom = altOption(ESP_ALT_CUSTOM));
    else if (a.id !== ESP_ALT_CUSTOM.id && custom) custom.remove();
    altSel.value = a.id;
    altSel.dataset.espAlt = a.id;
    refreshIconSelect(altSel);
  }
  const modeRow = el('div', { id: 'espModeRow', style: 'display:flex; align-items:center; gap:8px; margin:8px 0 0; font-size:12px;' }, el('span', { textContent: 'Mode' }), modeGrid);
  const boxRows = session.contentTypes.map((t) => {
    const board = el('input', { type: 'checkbox', title: 'On the board', style: 'width:auto; margin:0;' });
    board.dataset.espBoard = t.id;
    const site = el('input', { type: 'checkbox', title: 'Also on the site (off: hidden in the app while the board is linked)', style: 'width:auto; margin:0;' });
    site.dataset.espSite = t.id;
    const cell = (box, label) => el('label', { style: `display:flex; align-items:center; justify-content:center; ${TOUCH} min-width:28px; margin:0; cursor:pointer;`, title: label }, box);
    const row = el('div', { className: 'esp-content-row', style: `display:grid; grid-template-columns:minmax(0,1fr) 64px 64px; align-items:center; gap:4px; font-size:12px; ${TOUCH}` },
      el('span', { textContent: t.label, title: t.title, style: WRAP }), cell(board, `${t.label}: on the board`), cell(site, `${t.label}: also on the site`));
    row.dataset.espType = t.id;
    return { t, board, site, row };
  });
  const boxesNow = () => ({ board: boxRows.filter((b) => b.board.checked).map((b) => b.t.id),
    site: Object.fromEntries(boxRows.map((b) => [b.t.id, b.site.indeterminate ? 'mixed' : b.site.checked])) });
  for (const b of boxRows) for (const box of [b.board, b.site]) box.addEventListener('change', () => { if (box === b.site) b.site.indeterminate = false; session.setContent(boxesNow()); });
  const boxHead = el('div', { style: 'display:grid; grid-template-columns:minmax(0,1fr) 64px 64px; gap:4px; font-size:11px; color:#666; text-align:center; margin-top:6px;' },
    el('span', { textContent: 'Content', style: 'text-align:left;' }), el('span', { textContent: 'On the board' }), el('span', { textContent: 'Also on the site' }));
  const contentBox = el('div', { id: 'espContentBoxes' }, boxHead, ...boxRows.map((b) => b.row));
  const contentNote = el('div', { style: NOTE, textContent: 'Several on the board: one tab each on the board. "Also on the site" off: hidden in the app while the board is linked.' });
  function drawContent() {
    drawAlt();
    const st = session.content;
    const m = modeOf(st), label = modeLabelOf(st, session.role);
    for (const tile of modeGrid.children) tile.classList.toggle('active', !!m && tile.dataset.espMode === m.id);
    modeNow.textContent = `${label.label}: ${label.title}`;
    modeNow.dataset.espModeNow = label.id;
    for (const b of boxRows) {
      const on = st.board.includes(b.t.id), s0 = st.site[b.t.id];
      b.board.checked = on;
      b.site.indeterminate = s0 === 'mixed';
      b.site.checked = s0 === true;
      b.site.parentElement.style.opacity = on ? '' : '0.45'; // no effect while the type is off the board
    }
  }

  const advanced = el('details', { id: 'espPanelAdvanced', style: 'margin-top:10px;' },
    el('summary', { textContent: 'Advanced', style: `${TOUCH} cursor:pointer; font-size:12px; font-weight:600;` }),
    roleRow, rulesBox, homeBox, pinsBox, controls, editorBox, hideBox);
  const root = el('div', { className: 'esp-panel-settings' },
    connectBox,
    notes, modeRow, modeNow, altRow, altNote, contentBox, contentNote, advanced);
  container.replaceChildren(root);
  container.hidden = false;
  mountIconGrid(modeGrid, { label: 'Mode', nameOf: (o) => o.dataset.name, ids: { wrap: 'espModeWrap', chip: 'espModeChip', name: 'espModeName' } });
  mountIconSelect(altSel, { iconFor: altIcon, label: 'Alternate' });

  const api = {
    redrawContent: drawContent,
    redraw() {
      drawContent();
      roleSel.value = session.role;
      roleNow.textContent = session.role === 'auto' && session.mode ? `(now: ${session.roles.find((r) => r.id === session.mode)?.label ?? session.mode})` : '';
      if (controls.open) drawLists();
      if (editorBox.open) drawEditorLists();
      if (rulesBox.open) drawRules();
      if (pinsBox.open) drawPins();
      if (homeBox.open) drawHome();
      if (hideBox.open) drawHide();
    },
    remove() { connect.remove(); container.replaceChildren(); container.hidden = true; },
  };
  api.redraw();
  return api;
}
