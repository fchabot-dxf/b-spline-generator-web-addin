/**
 * core/gamepad-map.js -- the game controller's ONE input map (Fred 2026-12-19: "anything that gets built needs to be
 * REASSIGNABLE"). Loaded only while Settings > Game controller is on (main/gamepad-switch.js imports
 * main/gamepad-input.js, which imports this).
 *
 * GAMEPAD_ACTIONS declares every action: `id`, `label` (its row in Settings), `kind`, the app `command` it runs
 * (main/gamepad-input.js GAMEPAD_COMMANDS: each one the path a key or a click already takes) and its `default` binding,
 * in the W3C "standard" Gamepad mapping (an XInput pad such as the ROG Ally's built-in one):
 *   kind 'button' -- a press runs the command once (`repeat`: held, it repeats at GAMEPAD_TUNING's repeat rates);
 *   kind 'hold'   -- held down = a state (`modifier`: the key it holds, Alt / Shift; else another action's `while`);
 *   kind 'analog' -- a button's 0..1 value (a trigger);
 *   kind 'axis'   -- one stick axis, -1..1 (`while`: only while that hold is down, and then the actions without a
 *                    `while` on the same axis rest; `stepped`: whole steps at GAMEPAD_TUNING.steppedRepeatMs);
 *   kind 'stick'  -- a stick's two axes (x, y).
 * Bindings: { button: i } (standard buttons 0..16; the triggers are buttons 6 / 7), { axis: i } (0..3),
 * { stick: s } (0 left = axes 0/1, 1 right = axes 2/3).
 *
 * The user's reassignments are ONE stored override (GAMEPAD_MAP_KEY: { [action id]: binding }, localStorage,
 * try/catch), laid over DEFAULT_GAMEPAD_MAP by resolveGamepadMap; resetting an action deletes its entry.
 */

// the standard mapping's names (W3C Gamepad "standard" layout; Xbox / XInput labels)
export const STANDARD_BUTTON_NAMES = Object.freeze([
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3 (left stick click)', 'R3 (right stick click)',
  'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide',
]);
export const STANDARD_AXIS_NAMES = Object.freeze(['Left stick X', 'Left stick Y', 'Right stick X', 'Right stick Y']);
export const STANDARD_STICK_NAMES = Object.freeze(['Left stick', 'Right stick']);

export const GAMEPAD_ACTIONS = Object.freeze([
  Object.freeze({ id: 'pan', label: 'Pan the 2D canvas (outside the editor: turn the 3D view)', kind: 'stick', command: 'panOrOrbit', default: Object.freeze({ stick: 0 }) }),
  Object.freeze({ id: 'zoom', label: 'Zoom', kind: 'axis', command: 'zoom', default: Object.freeze({ axis: 3 }) }),
  // Fred 2026-12-20: "right stick left right should be pan" (the 2D canvas and the 3D view, sideways)
  Object.freeze({ id: 'panSide', label: 'Pan left / right (the 2D canvas and the 3D view)', kind: 'axis', command: 'panSide', default: Object.freeze({ axis: 2 }) }),
  Object.freeze({ id: 'brushSizeHold', label: 'Hold: the zoom stick sets the brush size', kind: 'hold', default: Object.freeze({ button: 6 }) }),
  Object.freeze({ id: 'brushSize', label: 'Brush size (Pixel brush / Vector stroke width)', kind: 'axis', command: 'brushSize', while: 'brushSizeHold', stepped: true, default: Object.freeze({ axis: 3 }) }),
  Object.freeze({ id: 'pressure', label: 'Pixel brush pressure', kind: 'analog', command: 'pressure', default: Object.freeze({ button: 7 }) }),
  Object.freeze({ id: 'prevTool', label: 'Previous tool', kind: 'button', command: 'prevTool', default: Object.freeze({ button: 4 }) }),
  Object.freeze({ id: 'nextTool', label: 'Next tool', kind: 'button', command: 'nextTool', default: Object.freeze({ button: 5 }) }),
  // Fred 2026-12-19 ("D-pad for menus"): console-style menu navigation
  Object.freeze({ id: 'navUp', label: 'Menus: previous item', kind: 'button', command: 'focusPrev', repeat: true, default: Object.freeze({ button: 12 }) }),
  Object.freeze({ id: 'navDown', label: 'Menus: next item', kind: 'button', command: 'focusNext', repeat: true, default: Object.freeze({ button: 13 }) }),
  Object.freeze({ id: 'navLeft', label: 'Menus: previous tab (a slider / number: step down)', kind: 'button', command: 'left', repeat: true, default: Object.freeze({ button: 14 }) }),
  Object.freeze({ id: 'navRight', label: 'Menus: next tab (a slider / number: step up)', kind: 'button', command: 'right', repeat: true, default: Object.freeze({ button: 15 }) }),
  Object.freeze({ id: 'activate', label: 'Pick the focused item (in the editor with nothing focused: Apply)', kind: 'button', command: 'activate', default: Object.freeze({ button: 0 }) }),
  Object.freeze({ id: 'back', label: 'Back: close the menu / dialog (in the editor: Esc)', kind: 'button', command: 'back', default: Object.freeze({ button: 1 }) }),
  Object.freeze({ id: 'undo', label: 'Undo', kind: 'button', command: 'undo', default: Object.freeze({ button: 2 }) }),
  Object.freeze({ id: 'redo', label: 'Redo', kind: 'button', command: 'redo', default: Object.freeze({ button: 3 }) }),
  Object.freeze({ id: 'openEditor', label: 'Open the 2D editor', kind: 'button', command: 'openEditor', default: Object.freeze({ button: 8 }) }),
  Object.freeze({ id: 'settings', label: 'Settings (open / close)', kind: 'button', command: 'settings', default: Object.freeze({ button: 9 }) }),
  Object.freeze({ id: 'alt', label: 'Hold: Alt (Pixel Raise <-> Lower)', kind: 'hold', modifier: 'altKey', default: Object.freeze({ button: 10 }) }),
  Object.freeze({ id: 'shift', label: 'Hold: Shift (add to the selection)', kind: 'hold', modifier: 'shiftKey', default: Object.freeze({ button: 11 }) }),
]);

export const DEFAULT_GAMEPAD_MAP = Object.freeze(Object.fromEntries(GAMEPAD_ACTIONS.map((a) => [a.id, a.default])));

/** Dead zones, repeat rates and speeds -- the only tuning numbers the controller code reads. */
export const GAMEPAD_TUNING = Object.freeze({
  stickDeadzone: 0.18,        // a stick's radial dead zone (its resting drift reads as 0)
  axisDeadzone: 0.18,         // one axis alone (zoom, brush size)
  triggerDeadzone: 0.05,      // an analog trigger below this is released
  buttonPressThreshold: 0.5,  // an analog button counts as pressed past this (when the pad doesn't say `pressed`)
  responseExponent: 2,        // past the dead zone: |v|^2 -- fine control near the centre, full speed at the edge
  repeatDelayMs: 400,         // a held repeating button: first repeat after this ...
  repeatIntervalMs: 110,      // ... then one every this
  steppedRepeatMs: 150,       // a `stepped` axis held off centre: one step every this
  panPxPerS: 900,             // the 2D canvas at full tilt: screen px per second (a drag of that many px)
  orbitPxPerS: 300,           // the 3D view at full tilt: a mouse drag of this many px per second
  pan3dPxPerS: 300,           // the 3D view's sideways pan at full tilt: a mouse pan-drag of this many px per second
  zoomWheelPerS: 750,         // zoom at full tilt: wheel deltaY per second (the same wheel event the mouse sends); Fred 2026-12-20 "a bit faster" (was 500)
  captureThreshold: 0.6,      // Settings > Assign: a stick counts as moved past this
  maxFrameS: 0.05,            // one frame never moves more than this many seconds' worth (a stalled tab resumes calmly)
});

/** The controller rumble (gamepad.vibrationActuator 'dual-rumble'), played only while Settings > Haptic feedback is on. */
export const GAMEPAD_RUMBLE = Object.freeze({
  apply: Object.freeze({ duration: 45, strongMagnitude: 0.5, weakMagnitude: 0.3 }),
  undo: Object.freeze({ duration: 25, strongMagnitude: 0.15, weakMagnitude: 0.4 }),
});

export const GAMEPAD_MAP_KEY = 'bspline.gamepad.map';

const isIndex = (v) => Number.isInteger(v) && v >= 0;
/** The binding field a kind uses: sticks bind a stick, axes an axis, the rest a button. */
export const bindingField = (kind) => (kind === 'stick' ? 'stick' : kind === 'axis' ? 'axis' : 'button');

/** The stored override ({} when none, unreadable or blocked). */
export function loadGamepadOverride() {
  try {
    const raw = JSON.parse(localStorage.getItem(GAMEPAD_MAP_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch (_) { return {}; }
}

function writeOverride(o) {
  try {
    if (Object.keys(o).length) localStorage.setItem(GAMEPAD_MAP_KEY, JSON.stringify(o));
    else localStorage.removeItem(GAMEPAD_MAP_KEY);
  } catch (_) { /* not remembered */ }
}

/** Every action's binding: the override's where it holds a binding of the action's own field, else the default. */
export function resolveGamepadMap(override = loadGamepadOverride()) {
  const out = {};
  for (const a of GAMEPAD_ACTIONS) {
    const b = override && override[a.id];
    const f = bindingField(a.kind);
    out[a.id] = b && isIndex(b[f]) ? Object.freeze({ [f]: b[f] }) : a.default;
  }
  return out;
}

export function saveGamepadBinding(actionId, binding) {
  writeOverride({ ...loadGamepadOverride(), [actionId]: binding });
}

export function resetGamepadBinding(actionId) {
  const o = loadGamepadOverride();
  delete o[actionId];
  writeOverride(o);
}

export function resetGamepadMap() { writeOverride({}); }

/** A binding's name on screen ('RB', 'Right stick Y', 'Left stick'; 'Button 17' past the standard names). */
export function bindingLabel(b) {
  if (!b) return '(none)';
  if (isIndex(b.button)) return STANDARD_BUTTON_NAMES[b.button] || `Button ${b.button}`;
  if (isIndex(b.axis)) return STANDARD_AXIS_NAMES[b.axis] || `Axis ${b.axis}`;
  if (isIndex(b.stick)) return STANDARD_STICK_NAMES[b.stick] || `Stick ${b.stick}`;
  return '(none)';
}

/** One axis past its dead zone, rescaled to 0..1 beyond it and shaped by the response exponent (sign kept). */
export function shapeAxis(v, deadzone = GAMEPAD_TUNING.axisDeadzone) {
  const a = Math.abs(v || 0);
  if (a <= deadzone) return 0;
  return Math.sign(v) * ((a - deadzone) / (1 - deadzone)) ** GAMEPAD_TUNING.responseExponent;
}

/** A stick (x, y) past its RADIAL dead zone, the same shaping on its length. */
export function shapeStick(x, y, deadzone = GAMEPAD_TUNING.stickDeadzone) {
  const len = Math.hypot(x || 0, y || 0);
  if (len <= deadzone) return { x: 0, y: 0 };
  const s = ((Math.min(len, 1) - deadzone) / (1 - deadzone)) ** GAMEPAD_TUNING.responseExponent / len;
  return { x: x * s, y: y * s };
}

/** Is a pad button down (its `pressed`, or its value past the threshold for an analog one)? */
export const isButtonDown = (btn) => !!btn && (btn.pressed || (btn.value || 0) > GAMEPAD_TUNING.buttonPressThreshold);

/** Settings > Assign: the binding a pad offers for an action of `kind`, against the pad as it was when Assign was
 *  tapped (`baseline`: { buttons: [bool], axes: [number] }) -- a button newly down, or the axis / stick pushed furthest
 *  past GAMEPAD_TUNING.captureThreshold. null while nothing new happened. */
export function captureBinding(kind, pad, baseline) {
  const f = bindingField(kind);
  if (f === 'button') {
    const i = (pad.buttons || []).findIndex((b, k) => isButtonDown(b) && !(baseline && baseline.buttons[k]));
    return i >= 0 ? { button: i } : null;
  }
  let best = -1, bestV = GAMEPAD_TUNING.captureThreshold;
  (pad.axes || []).forEach((v, k) => { if (Math.abs(v) > bestV) { best = k; bestV = Math.abs(v); } });
  if (best < 0) return null;
  return f === 'axis' ? { axis: best } : { stick: Math.floor(best / 2) };
}
