/**
 * core/held-modifiers.js -- a HELD Alt / Shift from something that is not the keyboard (the game controller's L3 / R3, the
 * ESP panel's hold buttons): while it is down, the pointer events read as if that key were held. The app reads a modifier
 * only from its pointer events (e.altKey / e.shiftKey on pointerdown / move / up, click, wheel -- the canvas tools, the
 * Pixel brush, the selection), never from a keydown of Alt or Shift: so this is the path the keyboard's own Alt takes. The
 * flag is set in the window's capture phase, before any handler, and every e.altKey / e.shiftKey reader works unchanged.
 *
 * HELD_MODIFIERS declares the two the app uses (the event key each one sets, its short name, what it does here).
 * Several holders may hold at once (each by its own name); the listeners exist only while something is held.
 * Loaded only by the opt-in inputs (main/gamepad-input.js, main/esp-panel*.js), never by the app at start.
 */
export const HELD_MODIFIERS = Object.freeze([
  Object.freeze({ id: 'alt', key: 'altKey', label: 'Alt', title: 'Hold: Alt (Pixel Raise <-> Lower, snap off, subtract from a selection)' }),
  Object.freeze({ id: 'shift', key: 'shiftKey', label: 'Shift', title: 'Hold: Shift (add to the selection, keep the proportions)' }),
]);

/** The events a held modifier marks (the pointer's, the mouse's, touch, the wheel). */
export const MODIFIER_EVENTS = Object.freeze(['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'wheel']);

const _held = new Map(); // holder -> [event keys]
let _target = null;      // the window the listeners are on

function mark(e) {
  for (const keys of _held.values()) {
    for (const m of keys) {
      if (e[m]) continue;
      try { Object.defineProperty(e, m, { value: true, configurable: true }); } catch (_) { /* a frozen event */ }
    }
  }
}

/** `holder` now holds `keys` (event keys: 'altKey', 'shiftKey'); [] lets go of all its own. */
export function setHeldModifiers(holder, keys, win = typeof window !== 'undefined' ? window : null) {
  const list = (keys || []).filter((k) => HELD_MODIFIERS.some((m) => m.key === k));
  if (list.length) _held.set(holder, list); else _held.delete(holder);
  if (_held.size && !_target && win) {
    _target = win;
    for (const t of MODIFIER_EVENTS) win.addEventListener(t, mark, true);
  } else if (!_held.size && _target) {
    for (const t of MODIFIER_EVENTS) _target.removeEventListener(t, mark, true);
    _target = null;
  }
}

/** The event keys `holder` holds now (every holder's when none is named). */
export const heldModifiers = (holder) => (holder ? [...(_held.get(holder) || [])] : [...new Set([..._held.values()].flat())]);
