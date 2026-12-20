/**
 * main/gamepad-input.js -- the game controller (Fred's ROG Ally: its built-in XInput pad = the W3C "standard" Gamepad
 * mapping). Loaded ONLY while Settings > Game controller is on (main/gamepad-switch.js imports it lazily); off, none of
 * this exists: no listener, no frame poll.
 *
 * What a button / stick does is core/gamepad-map.js GAMEPAD_ACTIONS (the one input map; the user's reassignments are
 * its one stored override, edited in #gamepadSettings, rendered here). Each action names a GAMEPAD_COMMANDS entry
 * below, and every command takes a path the app already has: the key a keyboard sends (Ctrl+Z / Ctrl+Y / Escape),
 * a click on the real button (Apply, Settings, the 2D toggle, a tool, a tab), a stepped input with its input + change
 * events (as a user's arrow key), the wheel event the mouse sends (zoom), the drag math the mouse uses (pan / orbit:
 * editor-interaction.js panViewBy, the preview's orbitBy), the brush's one pressure entry (core/height/pressure-source.js).
 *
 * The D-pad is console-style menu navigation (Fred 2026-12-19, "D-pad for menus"): up / down moves the real focus
 * through what is open (GAMEPAD_NAV_SCOPES: an open menu or picker, the Settings dialog, the editor, else the header +
 * sidebar); left / right steps a focused slider / number, else switches tabs; A picks the focused item; B goes one
 * level back. Nothing here is a second menu system: the focus is element.focus() plus a visible ring.
 *
 * Holds with a `modifier` (Alt / Shift) make the pointer events while they are down read as if that key were held
 * (the window's capture phase, before any handler), so every e.altKey / e.shiftKey reader works unchanged -- the shared
 * hold of core/held-modifiers.js (the ESP panel's hold buttons use it too).
 * Pointing stays touch / mouse: no virtual cursor. The pressure trigger modulates a stroke painted by touch / mouse.
 */
import {
  GAMEPAD_ACTIONS, GAMEPAD_TUNING as T, GAMEPAD_RUMBLE, resolveGamepadMap, loadGamepadOverride, saveGamepadBinding,
  resetGamepadBinding, resetGamepadMap, bindingLabel, bindingField, shapeAxis, shapeStick, isButtonDown, captureBinding,
} from '../core/gamepad-map.js';
import { setExternalPressure } from '../core/height/pressure-source.js';
import { setHeldModifiers } from '../core/held-modifiers.js';
import { isHapticEnabled } from '../core/haptics.js';
import { isEditorOpen } from '../core/history.js';
import { _isTypingTarget } from '../editor/dom.js';
import { panViewBy } from '../editor/editor-interaction.js';
import { EDITOR_TABS, getEditorTab } from './editor-tabs.js';
import { SIDEBAR_TABS } from './sidebar-tabs.js';
import { HEIGHT_TOOLS } from './height-panel.js';
import { brickTabs } from './brick-panel.js';

const byId = (id) => document.getElementById(id);

/** Is an element on screen (no hidden / display:none / visibility:hidden on it or above it)? */
function shown(el) {
  if (!el || !el.isConnected) return false;
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.hidden) return false;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return true;
}

/** A key as the keyboard sends it: at the focused element (the body when that is a text field -- the controller is not
 *  typing, and a field would swallow Ctrl+Z), bubbling to document and window, where the app's key handlers listen. */
function sendKey(init) {
  const a = document.activeElement;
  const target = a && a !== document.body && !_isTypingTarget(a) ? a : document.body;
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }));
}

/** A number / range input stepped by its own step. A number with the app's - / + stepper (main/ui-bindings.js
 *  attachNumberSteppers): that button's click. Else the stepper's own arithmetic (value +- step, within the input's
 *  min / max, 10 decimals), then input + change as a user's edit. step="any" has no step: nothing. */
function stepInput(el, dir) {
  const w = el.parentElement;
  const btn = w && w.classList.contains('cad-stepper') ? (dir > 0 ? el.nextElementSibling : el.previousElementSibling) : null;
  if (btn && btn.tagName === 'BUTTON') { btn.click(); return true; }
  if (el.step === 'any') return false;
  const step = Number(el.step) || 1;
  const min = el.min !== '' ? Number(el.min) : -Infinity;
  const max = el.max !== '' ? Number(el.max) : Infinity;
  const cur = Number(el.value);
  const next = Math.min(max, Math.max(min, Number(((Number.isFinite(cur) ? cur : 0) + dir * step).toFixed(10))));
  if (next === cur) return false;
  el.value = String(next);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

// ── focus (the D-pad's menus) ────────────────────────────────────────────────────────────────────────────────────────
export const GAMEPAD_FOCUS_CLASS = 'gamepad-focus';
const FOCUS_STYLE = `.${GAMEPAD_FOCUS_CLASS} { outline: 3px solid #0078d4 !important; outline-offset: 2px !important; }`;
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';

/** Where the D-pad moves, first match wins: `roots()` = the open thing's root elements ([] = not open); `close(root)`
 *  = how B shuts it (a popup / dialog); `tabs()` = the tab buttons left / right switch. */
export const GAMEPAD_NAV_SCOPES = Object.freeze([
  // an open header menu (Download ▾, Send ▾: main/header-controls.js bindHeaderMenu, which closes on Escape)
  Object.freeze({ id: 'menu', roots: () => [...document.querySelectorAll('[role="menu"]')].filter((m) => !m.hidden && shown(m)).slice(-1),
    close: () => sendKey({ key: 'Escape' }) }),
  // an open picker grid (main/icon-select.js): its own chip button toggles it shut
  Object.freeze({ id: 'picker', roots: () => [...document.querySelectorAll('.icon-select-grid[role="listbox"]')].filter(shown).slice(-1),
    close: (root) => root.parentElement?.querySelector(':scope > .icon-select-button')?.click() }),
  Object.freeze({ id: 'settings', roots: () => [byId('settings-panel-overlay')].filter(shown),
    close: () => byId('close-settings-footer-btn')?.click() }),
  Object.freeze({ id: 'editor', roots: () => (isEditorOpen() ? [byId('svgEditorModal')] : []),
    tabs: () => EDITOR_TABS.map((t) => t.buttonId && byId(t.buttonId)).filter(Boolean) }),
  Object.freeze({ id: 'main', roots: () => ['.cad-navbar-actions', '.cad-sidebar'].map((q) => document.querySelector(q)).filter(Boolean),
    tabs: () => SIDEBAR_TABS.map((t) => byId(`sidebarTab_${t.id}`)).filter(Boolean) }),
]);

let _gpFocus = null;   // the element the D-pad focused (A picks only this: a tool a finger tapped is not "focused")
let _opener = null;    // what was focused when the D-pad entered a popup (B / a pick goes back to it)

function currentScope() {
  for (const scope of GAMEPAD_NAV_SCOPES) {
    const roots = scope.roots();
    if (roots.length) return { scope, roots };
  }
  return null;
}
const focusablesIn = (roots) => roots.flatMap((r) => [...r.querySelectorAll(FOCUSABLE)])
  .filter((el) => !el.disabled && el.getAttribute('tabindex') !== '-1' && el.type !== 'hidden' && shown(el));

function focusEl(el) {
  if (_gpFocus && _gpFocus !== el) _gpFocus.classList.remove(GAMEPAD_FOCUS_CLASS);
  _gpFocus = el;
  el.classList.add(GAMEPAD_FOCUS_CLASS);
  try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
}
function clearFocus(blur) {
  if (!_gpFocus) return;
  _gpFocus.classList.remove(GAMEPAD_FOCUS_CLASS);
  if (blur && document.activeElement === _gpFocus) _gpFocus.blur();
  _gpFocus = null;
}

function moveFocus(dir) {
  const cur = currentScope();
  if (!cur) return;
  const items = focusablesIn(cur.roots);
  if (!items.length) return;
  const a = document.activeElement;
  const i = items.indexOf(a);
  if (i < 0 && cur.scope.close && cur.scope.id !== 'settings') _opener = a && a !== document.body ? a : null; // entering a popup
  focusEl(i < 0 ? items[dir > 0 ? 0 : items.length - 1] : items[(i + dir + items.length) % items.length]);
}

function stepOrTab(dir) {
  const a = document.activeElement;
  if (a && a.tagName === 'INPUT' && (a.type === 'range' || a.type === 'number') && !a.disabled) { stepInput(a, dir); return; }
  const cur = currentScope();
  if (!cur) return;
  const list = a && a.closest ? a.closest('[role="tablist"]') : null;
  let tabs, i;
  if (list && cur.roots.some((r) => r.contains(list))) {
    tabs = [...list.querySelectorAll('[role="tab"]')].filter((t) => !t.disabled && shown(t));
    i = tabs.indexOf(a.closest('[role="tab"]'));
  } else if (cur.scope.tabs) {
    tabs = cur.scope.tabs().filter(shown);
    i = tabs.findIndex((t) => t.classList.contains('active') || t.getAttribute('aria-selected') === 'true'
      || (a && t.closest('.sidebar-branch') && t.closest('.sidebar-branch').contains(a)));
  }
  if (!tabs || !tabs.length) return;
  const next = i < 0 ? tabs[dir > 0 ? 0 : tabs.length - 1] : tabs[(i + dir + tabs.length) % tabs.length];
  next.click();
  focusEl(next);
}

// ── the editor's tools and brush size ────────────────────────────────────────────────────────────────────────────────
/** The bumpers' tool order per editor tab: a tab's EDITOR_TABS `tools` (button ids), or its own declared list here. */
export const GAMEPAD_TOOL_LISTS = Object.freeze({
  height: () => HEIGHT_TOOLS.map((t) => document.querySelector(`[data-height-tool="${t.id}"]`)),
  brick: () => brickTabs().map((t) => byId(t.buttonId)),
});
const toolsOf = (tab) => (GAMEPAD_TOOL_LISTS[tab] ? GAMEPAD_TOOL_LISTS[tab]()
  : ((EDITOR_TABS.find((t) => t.id === tab) || {}).tools || []).map(byId));

function cycleTool(dir) {
  if (!isEditorOpen()) return;
  const tools = toolsOf(getEditorTab()).filter((b) => b && !b.disabled && shown(b));
  if (!tools.length) return;
  const i = tools.findIndex((b) => b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true');
  (i < 0 ? tools[dir > 0 ? 0 : tools.length - 1] : tools[(i + dir + tools.length) % tools.length]).click();
}

/** The brush-size control per editor tab: a number input stepped by its step, or the -/+ buttons clicked. */
export const GAMEPAD_BRUSH_SIZE = Object.freeze({
  height: Object.freeze({ input: 'height_sizeIn' }),
  artwork: Object.freeze({ up: 'editorStrokeWidthPlus', down: 'editorStrokeWidthMinus' }),
});
function brushSize(dir) {
  if (!isEditorOpen()) return;
  const c = GAMEPAD_BRUSH_SIZE[getEditorTab()];
  if (!c) return;
  if (c.input) { const el = byId(c.input); if (el && !el.disabled) stepInput(el, dir); return; }
  byId(dir > 0 ? c.up : c.down)?.click();
}

// ── the commands (GAMEPAD_ACTIONS `command`) ─────────────────────────────────────────────────────────────────────────
let _preview = null;
const editorDraw = () => (isEditorOpen() && typeof window !== 'undefined' && window.svgEditor && window.svgEditor._draw ? window.svgEditor : null);

function wheelAt(el, deltaY) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
}

/** Each returns a GAMEPAD_RUMBLE key when it should pulse (Apply, Undo). */
export const GAMEPAD_COMMANDS = Object.freeze({
  panOrOrbit: ({ x, y, dt }) => {
    const ed = editorDraw();
    if (ed) panViewBy(ed, x * T.panPxPerS * dt, y * T.panPxPerS * dt);
    else if (!isEditorOpen() && _preview && typeof _preview.orbitBy === 'function') _preview.orbitBy(x * T.orbitPxPerS * dt, y * T.orbitPxPerS * dt);
  },
  panSide: ({ v, dt }) => {
    const ed = editorDraw();
    if (ed) panViewBy(ed, v * T.panPxPerS * dt, 0);
    else if (!isEditorOpen() && _preview && typeof _preview.panBy === 'function') _preview.panBy(v * T.pan3dPxPerS * dt, 0);
  },
  zoom: ({ v, dt }) => {
    const ed = editorDraw();
    wheelAt(ed ? ed._draw.node : (!isEditorOpen() && _preview ? _preview._canvas : null), v * T.zoomWheelPerS * dt);
  },
  brushSize: ({ dir }) => brushSize(dir),
  pressure: ({ value }) => setExternalPressure(value),
  prevTool: () => cycleTool(-1),
  nextTool: () => cycleTool(1),
  focusPrev: () => moveFocus(-1),
  focusNext: () => moveFocus(1),
  left: () => stepOrTab(-1),
  right: () => stepOrTab(1),
  activate: () => {
    const f = _gpFocus;
    if (f && document.activeElement === f && shown(f)) {
      const popup = GAMEPAD_NAV_SCOPES.filter((s) => s.close).flatMap((s) => s.roots()).find((r) => r.contains(f));
      f.click();
      if (popup && !shown(popup) && _opener && shown(_opener)) { focusEl(_opener); _opener = null; }
      return null;
    }
    if (!isEditorOpen()) return null;
    const apply = byId('editorApply');
    if (!apply || apply.disabled) return null;
    apply.click();
    return 'apply';
  },
  back: () => {
    const cur = currentScope();
    if (cur && cur.scope.close) {
      const opener = _opener;
      _opener = null;
      cur.scope.close(cur.roots[0]);
      if (opener && shown(opener)) focusEl(opener); else clearFocus(false);
      return;
    }
    if (_gpFocus) { clearFocus(true); return; } // one level back: the focus, then Esc
    sendKey({ key: 'Escape', code: 'Escape' });
  },
  undo: () => { sendKey({ key: 'z', code: 'KeyZ', ctrlKey: true }); return 'undo'; },
  redo: () => { sendKey({ key: 'y', code: 'KeyY', ctrlKey: true }); },
  openEditor: () => { byId('viewMode_2d')?.click(); }, // the 2D / 3D toggle's 2D (main/view-mode-toggle.js): opens only
  settings: () => { (shown(byId('settings-panel-overlay')) ? byId('close-settings-footer-btn') : byId('settings-btn'))?.click(); },
});

// ── the poll ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let _running = false;
let _raf = null;
let _lastT = null;
let _primed = false;      // the first frame (and the one after an Assign) only records what is already down
let _map = null;
let _btn = {};            // per button action: { down, since, last }
let _analog = {};         // per analog action: its last value (null = released)
let _stepped = {};        // per stepped axis action: the last step's time
let _capture = null;      // Settings > Assign: { id, kind, baseline }
let _container = null;
let _style = null;

function connectedPads() {
  try {
    const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    return [...(list || [])].filter((p) => p && p.connected !== false);
  } catch (_) { return []; }
}
const pickPad = () => { const ps = connectedPads(); return ps.find((p) => p.mapping === 'standard') || ps[0] || null; };

function schedule() {
  if (_running && _raf == null) _raf = window.requestAnimationFrame(frame);
}

function rumble(pad, key) {
  const fx = GAMEPAD_RUMBLE[key], act = pad && pad.vibrationActuator;
  if (!fx || !act || typeof act.playEffect !== 'function' || !isHapticEnabled()) return;
  try { const p = act.playEffect('dual-rumble', { startDelay: 0, ...fx }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* no rumble */ }
}

function run(action, pad, args = {}) {
  const fn = GAMEPAD_COMMANDS[action.command];
  const r = fn ? fn(args) : null;
  if (r) rumble(pad, r);
}

const snapshot = (pad) => ({ buttons: (pad.buttons || []).map(isButtonDown), axes: [...(pad.axes || [])] });

function runFrame(pad, now, dt) {
  const held = new Set();
  for (const a of GAMEPAD_ACTIONS) if (a.kind === 'hold' && isButtonDown(pad.buttons[_map[a.id].button])) held.add(a.id);
  // the held modifier actions' event keys ('altKey', 'shiftKey'): the shared hold (core/held-modifiers.js)
  setHeldModifiers(GAMEPAD_HOLDER, GAMEPAD_ACTIONS.filter((a) => a.modifier && held.has(a.id)).map((a) => a.modifier));
  // an axis action with a `while` takes its axis from the others while its hold is down
  const claimed = new Set(GAMEPAD_ACTIONS.filter((a) => a.kind === 'axis' && a.while && held.has(a.while)).map((a) => _map[a.id].axis));
  for (const a of GAMEPAD_ACTIONS) {
    const b = _map[a.id];
    if (a.kind === 'button') {
      const down = isButtonDown(pad.buttons[b.button]);
      const st = _btn[a.id] || (_btn[a.id] = { down: false, since: 0, last: 0 });
      if (!_primed) { st.down = down; continue; }
      if (down && !st.down) { st.since = st.last = now; run(a, pad); }
      else if (down && a.repeat && now - st.since >= T.repeatDelayMs && now - st.last >= T.repeatIntervalMs) { st.last = now; run(a, pad); }
      st.down = down;
    } else if (a.kind === 'analog') {
      const v = (pad.buttons[b.button] && pad.buttons[b.button].value) || 0;
      const value = v > T.triggerDeadzone ? v : null;
      if (value !== _analog[a.id]) { _analog[a.id] = value; run(a, pad, { value }); }
    } else if (a.kind === 'axis') {
      if (a.while ? !held.has(a.while) : claimed.has(b.axis)) { delete _stepped[a.id]; continue; }
      const v = shapeAxis(pad.axes[b.axis]);
      if (a.stepped) {
        if (!v) { delete _stepped[a.id]; continue; }
        if (_stepped[a.id] == null || now - _stepped[a.id] >= T.steppedRepeatMs) { _stepped[a.id] = now; run(a, pad, { dir: v < 0 ? 1 : -1 }); } // stick up = more
      } else if (v) run(a, pad, { v, dt });
    } else if (a.kind === 'stick') {
      const { x, y } = shapeStick(pad.axes[2 * b.stick], pad.axes[2 * b.stick + 1]);
      if (x || y) run(a, pad, { x, y, dt });
    }
  }
  _primed = true;
}

function captureFrame(pad) {
  if (!_capture.baseline) { _capture.baseline = snapshot(pad); return; }
  const b = captureBinding(_capture.kind, pad, _capture.baseline);
  if (!b) return;
  saveGamepadBinding(_capture.id, b);
  _map = resolveGamepadMap();
  _capture = null;
  _primed = false; // the button just assigned is still down: it must not also fire
  renderBindings();
}

function frame(now) {
  _raf = null;
  if (!_running) return;
  const pad = pickPad();
  if (!pad) return; // resumes on the next gamepadconnected
  const dt = _lastT == null ? 0 : Math.min(Math.max(0, now - _lastT) / 1000, T.maxFrameS);
  _lastT = now;
  if (_capture) captureFrame(pad); else runFrame(pad, now, dt);
  schedule();
}

// ── listeners (only while started) ───────────────────────────────────────────────────────────────────────────────────
const GAMEPAD_HOLDER = 'gamepad'; // its name among the holders of core/held-modifiers.js
function onPointerDown() { clearFocus(false); _opener = null; } // a finger / mouse took over: the D-pad's focus ends
function onConnected() { renderStatus(); _lastT = null; _primed = false; schedule(); }
function onDisconnected() {
  renderStatus();
  if (!pickPad()) { setExternalPressure(null); _analog = {}; setHeldModifiers(GAMEPAD_HOLDER, []); }
}

export function startGamepad({ preview = null, container = null, doc = document } = {}) {
  if (_running) stopGamepad();
  _running = true;
  _preview = preview;
  _container = container;
  _map = resolveGamepadMap();
  _btn = {}; _analog = {}; _stepped = {}; setHeldModifiers(GAMEPAD_HOLDER, []); _capture = null; _lastT = null; _primed = false;
  window.addEventListener('gamepadconnected', onConnected);
  window.addEventListener('gamepaddisconnected', onDisconnected);
  window.addEventListener('pointerdown', onPointerDown, true);
  _style = doc.createElement('style');
  _style.id = 'gamepadFocusStyle';
  _style.textContent = FOCUS_STYLE;
  doc.head.appendChild(_style);
  renderSettings(doc);
  if (pickPad()) schedule();
}

export function stopGamepad() {
  _running = false;
  if (_raf != null) { window.cancelAnimationFrame(_raf); _raf = null; }
  window.removeEventListener('gamepadconnected', onConnected);
  window.removeEventListener('gamepaddisconnected', onDisconnected);
  window.removeEventListener('pointerdown', onPointerDown, true);
  setExternalPressure(null);
  setHeldModifiers(GAMEPAD_HOLDER, []); _capture = null; _opener = null;
  clearFocus(false);
  if (_style) { _style.remove(); _style = null; }
  if (_container) { _container.replaceChildren(); _container.hidden = true; }
  _container = null;
  _preview = null;
}

// ── Settings > Game controller ───────────────────────────────────────────────────────────────────────────────────────
const NOTE = 'font-size:11px; color:#666; margin:6px 0;';
const BTN = 'font-size:11px; padding:0 8px; min-height:var(--touch-target-min, 24px);';
export const GAMEPAD_HELP = 'Left stick: pan the 2D canvas (outside the editor: turn the 3D view). Right stick up / down: zoom; left / right: pan. '
  + 'Hold LT + right stick: brush size. RT: Pixel brush pressure while you paint with a finger or the mouse (turn on '
  + 'Pen pressure → size / opacity in the brush settings). LB / RB: previous / next tool. D-pad: move through menus '
  + '(left / right: tabs, or step a slider); A picks (in the editor with nothing picked: Apply); B goes back. '
  + 'X / Y: undo / redo. View: the 2D editor. Menu: Settings. L3 / R3 held: Alt / Shift -- on the ROG Ally, set M1 / M2 '
  + 'to L3 / R3 in Armoury Crate to hold them from the back buttons.';

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

function renderStatus() {
  const s = byId('gamepadStatus');
  if (!s) return;
  const pad = pickPad();
  s.textContent = !pad ? 'No controller yet: press a button on it (the browser shows a controller only after a press).'
    : `Connected: ${pad.id}${pad.mapping === 'standard' ? '' : ' (not the standard layout: its buttons may not match the names below)'}`;
}

function renderBindings() {
  const list = byId('gamepadBindings');
  if (!list) return;
  const override = loadGamepadOverride();
  list.replaceChildren(...GAMEPAD_ACTIONS.map((a) => {
    const changed = Object.prototype.hasOwnProperty.call(override, a.id);
    const capturing = _capture && _capture.id === a.id;
    const row = el('div', { role: 'listitem', 'data-gamepad-action': a.id, style: 'display:flex; flex-wrap:wrap; align-items:center; gap:4px 6px; padding:4px 0; border-bottom:1px solid #eee;' });
    const chipText = capturing ? (bindingField(a.kind) === 'button' ? 'Press a button…' : 'Move a stick…') : bindingLabel(_map[a.id]);
    const chip = el('span', { id: `gamepadBinding_${a.id}`, style: `font-size:11px; font-weight:600; min-width:84px;${changed ? ' color:#0078d4;' : ''}` }, chipText);
    const assign = el('button', { type: 'button', id: `gamepadAssign_${a.id}`, class: 'cad-btn cad-btn-secondary', style: BTN }, capturing ? 'Stop' : 'Assign');
    assign.addEventListener('click', () => {
      if (capturing) _capture = null;
      else { const pad = pickPad(); _capture = { id: a.id, kind: a.kind, baseline: pad ? snapshot(pad) : null }; }
      renderBindings();
    });
    const reset = el('button', { type: 'button', id: `gamepadReset_${a.id}`, class: 'cad-btn cad-btn-secondary', style: BTN, title: `Back to ${bindingLabel(a.default)}` }, 'Default');
    reset.disabled = !changed;
    reset.addEventListener('click', () => { resetGamepadBinding(a.id); _map = resolveGamepadMap(); renderBindings(); });
    row.append(el('span', { style: 'flex:1 1 150px; font-size:11px;' }, a.label), chip, assign, reset);
    return row;
  }));
}

function renderSettings(doc) {
  if (!_container) return;
  const all = el('button', { type: 'button', id: 'gamepadResetAll', class: 'cad-btn cad-btn-secondary', style: `${BTN} width:100%; margin-top:8px;` }, 'Reset all to default');
  all.addEventListener('click', () => { resetGamepadMap(); _map = resolveGamepadMap(); _capture = null; renderBindings(); });
  _container.replaceChildren(
    el('div', { id: 'gamepadStatus', style: NOTE }),
    el('div', { style: NOTE }, GAMEPAD_HELP),
    el('div', { id: 'gamepadBindings', role: 'list' }),
    all,
  );
  _container.hidden = false;
  renderStatus();
  renderBindings();
}
