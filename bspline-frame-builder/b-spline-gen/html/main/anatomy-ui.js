/**
 * anatomy-ui.js -- the ANATOMY panel (Fred 2026-12-24 / 25, core/noise/anatomy.js; its own sidebar section since
 * 2026-12-25, main/sidebar-tabs.js). The style select (P.anatomy), the Amount (P.anatomyAmount) and the body sliders
 * (P.anatomySoftTissue .. P.anatomyBellyOffset) are plain P controls, bound by main/ui-bindings.js bindControls like any
 * other (core/state.js SLIDER_PAIRS: so the panel's Reset, the undo and the session save cover them). This file only
 *   - fills the select's options from ANATOMY_TYPES and the panel's folding groups from ANATOMY_GROUPS (main/control-groups.js; the sidebar's own
 *     sub-section: .panel-sub > .panel-header + .panel-body, folded by togglePanel), one row per slider -- the cad-slider
 *     pair (label, .cad-slider-row: range + .cad-stepper number), ids <key> / <key>Slider -- both before bindControls;
 *   - gives each chest-filter row a HOST beside it ([data-tweak-host="chest:<key>"]): on the Anatomical filter its own
 *     Soft Tissue .. Rib Angle render there (core/noise/tweaks-ui.js renderTweaksPanel), not in the Edit Filter -- one set;
 *   - shows what applies (ANATOMY_ROW_SHOWS / ANATOMY_GROUP_SHOWS): the style's rows while it is not None; on the
 *     Anatomical filter its own sliders whatever the style (they shape that filter), the style's copy of them never.
 */
import { P } from '../core/state.js';
import { ANATOMY_TYPES, ANATOMY_CONTROLS, ANATOMY_AMOUNT_DEFAULT, ANATOMY_AMOUNT_MAX, ANATOMY_CHEST_FILTER, anatomyOf, controlApplies }
  from '../core/noise/anatomy.js';
import { TWEAK_HOST_ATTR, renderTweaksPanel } from '../core/noise/tweaks-ui.js';
import { buildControlGroups, syncControlGroups } from './control-groups.js';

/** The Amount, as a row like the others (0..ANATOMY_AMOUNT_MAX: Fred 2026-12-24 "0 to 2x"). */
const AMOUNT_ROW = Object.freeze({ key: 'anatomyAmount', id: 'amount', label: 'Amount', default: ANATOMY_AMOUNT_DEFAULT, min: 0,
  max: ANATOMY_AMOUNT_MAX, step: 0.05, desc: 'How far the filter\'s map takes the body; past 1 the body itself grows' });
const ROWS = Object.freeze(Object.fromEntries([AMOUNT_ROW, ...ANATOMY_CONTROLS].map((r) => [r.id, r])));
/** The panel's groups, in order (Fred 2026-12-25), each a folding sub-section of the rows it names (ANATOMY_CONTROLS ids). */
export const ANATOMY_GROUPS = Object.freeze([
  Object.freeze({ id: 'strength', label: 'Strength', rows: Object.freeze(['amount']) }),
  Object.freeze({ id: 'bones', label: 'Bones', rows: Object.freeze(['ribs', 'ribAngle', 'spine']) }),
  Object.freeze({ id: 'flesh', label: 'Flesh', rows: Object.freeze(['softTissue', 'abdomen', 'skinDetail']) }),
  Object.freeze({ id: 'position', label: 'Position', rows: Object.freeze(['bodyOffset', 'chestOffset', 'bellyOffset']) }),
]);

const styleOn = (p) => anatomyOf(p).sides !== null;
const onChest = (p) => p.noiseType === ANATOMY_CHEST_FILTER;
/** A style's row shows while the style is on and the row applies to it (its `styles`) -- not a chest row on the Anatomical
 *  filter, where that filter's own slider (hosted beside it) is the one set. */
export const ANATOMY_ROW_SHOWS = (r, p) => styleOn(p) && controlApplies(r, p) && !(r.chestKey && onChest(p));
/** A group shows while the style is on -- or, on the Anatomical filter, when it hosts that filter's own sliders. */
export const ANATOMY_GROUP_SHOWS = (g, p) => styleOn(p) || (onChest(p) && g.rows.some((id) => ROWS[id].chestKey));
/** The P keys whose write re-syncs the panel. */
export const ANATOMY_UI_KEYS = Object.freeze(['anatomy', 'noiseType']);

export function populateAnatomySelect(doc = document) {
  const sel = doc.getElementById('anatomy');
  if (!sel) return;
  sel.replaceChildren(...ANATOMY_TYPES.map((t) => {
    const o = doc.createElement('option');
    o.value = t.id; o.textContent = t.label;
    return o;
  }));
  sel.value = anatomyOf(P).id;
  populateAnatomyGroups(doc);
}

/** The groups and their rows, once (every row is there -- so the panel's Reset finds each key -- what does not apply hidden;
 *  main/control-groups.js, shared with the Plant panel). A chest-filter row gets its host right after it. */
function populateAnatomyGroups(doc) {
  const box = doc.querySelector('[data-anatomy-groups]');
  if (!box) return;
  buildControlGroups(doc, box, ANATOMY_GROUPS, ROWS, P, { dataRow: 'anatomyControl', dataGroup: 'anatomyGroup', after: (r) => {
    if (!r.chestKey) return [];
    const host = doc.createElement('div');
    host.setAttribute(TWEAK_HOST_ATTR, `${ANATOMY_CHEST_FILTER}:${r.chestKey}`);
    return [host];
  } });
}

export function syncAnatomyUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  syncControlGroups(doc, ANATOMY_GROUPS, ROWS, { dataRow: 'anatomyControl', dataGroup: 'anatomyGroup',
    groupShows: (g) => ANATOMY_GROUP_SHOWS(g, P), rowShows: (r) => (r === AMOUNT_ROW ? styleOn(P) : ANATOMY_ROW_SHOWS(r, P)) });
  // the Anatomical filter's own rows in their hosts (an undo / a load restored P.filterTweaks; the filter changed)
  renderTweaksPanel(P.noiseType);
}
