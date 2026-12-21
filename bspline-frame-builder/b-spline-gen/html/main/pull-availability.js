/**
 * Get Fusion edits -- the one name and the one availability rule for the three buttons that pull a board's sketch and
 * dimensions back from Fusion (Fred 2026-12-20: "a clearer label, of what it does, and greyed if nothing is there to
 * pull"). The header button, the Projects window's twin (main/pm-toolbar.js PM_TOOLBAR) and the layer stack's button are
 * read from PULL_BUTTON_IDS; the label and the titles are declared ONCE here.
 *
 * Owner 2026-12-20, replacing the greying: the buttons are NEVER disabled; the reasons stay as tooltips when there is
 * nothing to get, and a small dot (.needs-attention) shows only when Fusion has REAL changes since the last Send
 * (the add-in's `changed`: a stored fingerprint that differs; an add-in that never sends it = no dot).
 *
 * The add-in answers 'pull_sketch_available' (b-spline-gen.py _handle_pull_available) with 'pull_availability'
 * {available, sketchName, reason, scope, changed}. Until a reply arrives the buttons stay enabled (an add-in that never answers changes
 * nothing). Asked: on load in Fusion, when the project changes, after a Send and after a pull, and when the palette
 * is shown again (focus / visibilitychange); a burst of asks sends one request.
 */
import { P, isFusionMode } from '../core/state.js';

export const PULL_BUTTON = Object.freeze({
  label: 'Get Fusion edits',
  title: "Bring this board's sketch and dimensions, as edited in Fusion, back into the app",
  reasons: Object.freeze({
    no_sketch: 'Nothing to get: no sketch for this board in the open Fusion design (Send it, or draw one)',
    unchanged: 'Nothing to get: nothing changed in Fusion since your last Send',
    no_design: 'Nothing to get: no Fusion design is open',
  }),
});
export const PULL_BUTTON_IDS = Object.freeze(['btnPullFromFusion', 'fmBtnPullFromFusion', 'btnMainLayersPullFusion']);
export const PULL_ASK_DEBOUNCE_MS = 150;

let availability = null; // null = unknown (enabled)
let timer = null;

/** The state to paint on a button: its enabled flag and its title. */
export function pullButtonFace(a = availability) {
  if (!a || a.available !== false) return { disabled: false, attention: a?.changed === true, title: PULL_BUTTON.title };
  return { disabled: false, attention: false, title: PULL_BUTTON.reasons[a.reason] || PULL_BUTTON.reasons.no_sketch };
}

/** Paints the name (a [data-pull-label] span where the button shows text; aria-label everywhere) and the availability. */
export function applyPullAvailability(doc = document) {
  const face = pullButtonFace();
  for (const id of PULL_BUTTON_IDS) {
    const el = doc.getElementById(id);
    if (!el) continue;
    el.disabled = face.disabled;
    el.title = face.title;
    el.classList.toggle('needs-attention', face.attention); // Fusion has REAL changes since the last Send (a dot on the button)
    const lab = el.querySelector('[data-pull-label]');
    if (lab) lab.textContent = PULL_BUTTON.label;
    el.setAttribute('aria-label', PULL_BUTTON.label); // the header's is icon-only: its name is the label
  }
}

/** The add-in's 'pull_availability' reply. */
export function onPullAvailability(raw) {
  let d = null;
  try { d = JSON.parse(raw || '{}'); } catch (e) { return; }
  if (!d || typeof d.available !== 'boolean') return;
  availability = { available: d.available, reason: d.reason || null, changed: d.changed === true, sketchName: d.sketchName || null };
  applyPullAvailability();
}

function sendAsk() {
  timer = null;
  if (!isFusionMode || typeof adsk === 'undefined' || !adsk.fusionSendData) return;
  adsk.fusionSendData('pull_sketch_available', JSON.stringify({ board: { id: P.boardId || '' } }));
}

/** Asks the add-in (debounced: a burst asks once). Outside Fusion it does nothing. */
export function requestPullAvailability() {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(sendAsk, PULL_ASK_DEBOUNCE_MS);
}

let wired = false;
/** Boot: the label on every button, and the palette-shown-again triggers. */
export function initPullAvailability() {
  applyPullAvailability();
  if (wired) return;
  wired = true;
  window.addEventListener('focus', requestPullAvailability);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestPullAvailability(); });
}

/** Test seam. */
export function resetPullAvailability() {
  availability = null;
  if (timer !== null) { clearTimeout(timer); timer = null; }
}
