/**
 * ONE rule for how far a number box's [-] / [+] click moves (Fred 2026-12-26: "steppers have too large increments").
 * Order: the input's own numeric step attribute -> the paired range slider's step (<id>Slider, the same pair
 * core/state.js SLIDER_PAIRS binds) -> the declared STEPPER_STEPS entry -> 1. This only sizes the click: the input's
 * step attribute, its typed values and every saved setting are untouched.
 */

/** Per-id click size for boxes with no numeric step attribute and no paired slider (step="any" inch fields included). */
export const STEPPER_STEPS = Object.freeze({
  widthIn: 0.125, heightIn: 0.125,                                                    // board size, inches
  frameWindowPosX: 0.125, frameWindowPosY: 0.125, frameWindowSizeW: 0.125, frameWindowSizeH: 0.125,
  editorWindowPosX: 0.125, editorWindowPosY: 0.125, editorWindowSizeW: 0.125, editorWindowSizeH: 0.125,
  brickFrameOffsetDistance: 0.125,                                                    // inches in from the frame edge
  macroScale: 0.05,                                                                   // a 0.65-ish ratio, no slider
  brickSeed: 1, 'undo-limit': 1,                                                      // integers
});

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

/** The click size for one number input. */
export function stepperStep(input) {
  const own = num(input.step);
  if (own) return own;
  const slider = input.id && input.ownerDocument.getElementById(input.id + 'Slider');
  const paired = slider && slider.type === 'range' ? num(slider.step) : 0;
  if (paired) return paired;
  return num(STEPPER_STEPS[input.id]) || 1;
}

/** The range slider paired with a number box (<id>Slider, else the range in the same .cad-slider-row), or null. */
function stepperSlider(input) {
  const byId = input.id && input.ownerDocument.getElementById(input.id + 'Slider');
  if (byId && byId.type === 'range') return byId;
  const rangeIn = input.closest('.cad-slider-row')?.querySelector('input[type="range"]');
  return rangeIn || null;
}

/** The end stops of a box's [-] / [+] (owner 2026-12-27: they stop at the slider's min / max like the native spinner).
 *  The paired slider's range, else the box's own min / max, else unbounded. Typing is never clamped. */
export function stepperRange(input) {
  const read = (el, k, d) => (el && el[k] !== '' && Number.isFinite(Number(el[k])) ? Number(el[k]) : d);
  const slider = stepperSlider(input);
  return {
    min: read(slider, 'min', read(input, 'min', -Infinity)),
    max: read(slider, 'max', read(input, 'max', Infinity)),
  };
}

/** Wrap each number input in the [-] [input] [+] stepper (once). `root` (default: the whole document) = only the inputs
 *  inside it -- a row a renderer builds later (the Brick frame's Edit-bands courses). */
export function attachNumberSteppers(doc = document, root = doc) {
  Array.from(root.querySelectorAll('input[type="number"]')).forEach(input => {
    if (!input.isConnected) return;
    if (input.classList.contains('no-stepper')) return;
    if (input.closest('label')?.classList.contains('no-stepper')) return;
    if (input.closest('.stepper-container')) return;
    let wrapper = input.closest('.cad-stepper');
    if (wrapper && wrapper.querySelectorAll('button').length > 0) return;
    if (!wrapper) {
      wrapper = doc.createElement('div');
      wrapper.className = 'cad-stepper';
      input.parentNode.insertBefore(wrapper, input);
      wrapper.appendChild(input);
    }
    const minus = doc.createElement('button');
    minus.type = 'button';
    minus.textContent = '\u2212';
    const plus = doc.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    const adjust = (dir) => {
      const { min, max } = stepperRange(input);
      const current = Number(input.value);
      let next;
      if (!Number.isFinite(current)) next = Math.min(max, Math.max(min, dir * stepperStep(input)));
      else if (dir > 0 && current < min) next = min;                    // typed below the range: + goes to its low end
      else if (dir < 0 && current > max) next = max;                    // typed above the range: - goes to its high end
      else if (dir > 0 && current >= max) return;                       // at the top: + does nothing
      else if (dir < 0 && current <= min) return;                       // at the bottom: - does nothing
      else next = Math.min(max, Math.max(min, current + dir * stepperStep(input)));
      input.value = Number(next.toFixed(10));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      refreshEnds();
    };
    // the end the value sits at greys its button (the shared .disabled look); the click re-reads the range anyway
    const refreshEnds = () => {
      const { min, max } = stepperRange(input);
      const v = Number(input.value);
      const set = (btn, off) => { btn.classList.toggle('disabled', off); btn.setAttribute('aria-disabled', off ? 'true' : 'false'); };
      set(minus, Number.isFinite(v) && v <= min);
      set(plus, Number.isFinite(v) && v >= max);
    };
    ['input', 'change'].forEach(ev => input.addEventListener(ev, refreshEnds));
    const pair = stepperSlider(input);
    if (pair) ['input', 'change'].forEach(ev => pair.addEventListener(ev, refreshEnds));
    [minus, plus].forEach(b => b.addEventListener('pointerdown', refreshEnds));
    minus.addEventListener('click', () => adjust(-1));
    plus.addEventListener('click', () => adjust(1));
    wrapper.insertBefore(minus, input);
    wrapper.appendChild(plus);
    refreshEnds();
  });
}