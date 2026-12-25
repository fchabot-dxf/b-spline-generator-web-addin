/**
 * panel-reset.js -- Fred 2026-12-23 ("We can add a reset per panel, and add it in the panel header"): each main-sidebar
 * section (main/sidebar-tabs.js SIDEBAR_TABS) gets a Reset button in its header, beside its pin, that puts THAT section's
 * settings back to core/state.js DEFAULT.
 *
 * Nothing is declared per section: its reset keys are DERIVED from its own markup (panelResetKeys) --
 *   - every P key whose control lies inside it, found the way main/ui-bindings.js bindControls finds it (the element whose
 *     id is INPUT_PAIRS[key] || key), and
 *   - every [data-param="<key>"] inside it: a control the generic binder does not own (a segmented button group).
 * A section whose settings are not P keys declares its reset instead, in ONE table (PANEL_RESET_HOOKS, keyed by the section
 * key): the Wood frame's record (P.frame) goes back to a fresh pick of its template (main/frame-panel.js resetFrameToTemplate,
 * Fred 2026-12-23 option B). A section with neither gets no button. A control inside it marked
 * [data-reset-with-panel] (TERRAIN TEXTURE's Edit Filter "Reset all", core/noise/tweaks-ui.js) is pressed first: its own
 * reset runs (the active filter's tweaks), never a copy of it.
 *
 * A tap is ONE global undo step (core/history.js recordStep): every key is written through applyParam -- the path a user
 * edit takes, so the fields, the 3D preview and the session save follow -- and a select is then told it changed (the
 * 'change' a pick fires: what listens to it, e.g. the Edit Filter rows of the noise type, follows, as syncUItoParam already
 * does for a checkbox). The writes' own 'change' events take no step of their own (setUndoRestoring, the guard the undo
 * restore uses): the tap is the step. A key with a declared loading stage (ui-bindings PARAM_STAGES: the board size) shows
 * its card first. It never touches the Features stack (its cards are not sections with a header). Only a tap resets:
 * nothing here runs on load.
 *
 * The job timeline's lock (core/job-timeline.js, Fred's spec: a locked section is read-only and inert) holds for the button
 * the way it holds for the pinned Generate New Seed button: the button carries its section body's data-job-lock id (and
 * data-job-lock-banner="false"), so core/ui-utils.js setSectionReadOnly disables it with the section -- no check of its own.
 */
import { P, DEFAULT, INPUT_PAIRS } from '../core/state.js';
import { resetHostedTweaks } from '../core/noise/tweaks-ui.js';
import { ANATOMY_CHEST_FILTER } from '../core/noise/anatomy.js';
import { recordStep, setUndoRestoring } from '../core/history.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';
import { uiIconSvg } from '../core/icons.js';
import { applyParam } from './param-manager.js';
import { PARAM_STAGES } from './ui-bindings.js';
import { sectionKey } from './sidebar-tabs.js';
import { resetFrameToTemplate } from './frame-panel.js';

export const PANEL_RESET_ICON = 'panel-reset'; // core/icons.js UI_ICONS (Lucide rotate-ccw)
export const PANEL_RESET_CLASS = 'panel-reset';
/** A control pressed as part of its section's reset (its own reset runs first). */
export const RESET_WITH_PANEL_ATTR = 'data-reset-with-panel';
export const panelResetTitle = (label) => `Reset ${label} to defaults`;

/** A section whose settings are not P keys: its own reset (`run`, inside the tap's undo step), the core/history.js
 *  UNDO_STEP_RESTORES keys it changes (`restores`: the global undo keeps these, so the step carries them) and its loading
 *  stage (`stage`, shown first). */
export const PANEL_RESET_HOOKS = Object.freeze({
  'panel-frame': Object.freeze({ run: () => resetFrameToTemplate(), restores: Object.freeze(['frame']), stage: 'frame' }),
  // ANATOMY (Fred 2026-12-25): its P keys are found as any section's; the Anatomical filter's own body sliders it hosts
  // (core/noise/tweaks-ui.js tweakHost: P.filterTweaks.chest) go back too while that filter is the board's
  'panel-anatomy': Object.freeze({ run: () => { if (P.noiseType === ANATOMY_CHEST_FILTER) resetHostedTweaks(ANATOMY_CHEST_FILTER); }, restores: Object.freeze([]) }),
});
const hookOf = (panel) => PANEL_RESET_HOOKS[sectionKey(panel.classList)] || null;

const controlOf = (key, doc) => doc.getElementById(INPUT_PAIRS[key] || key);
const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

/** The P keys a section's reset puts back: every DEFAULT key whose control (bindControls' id, or a [data-param]) is in it. */
export function panelResetKeys(panel) {
  const doc = panel.ownerDocument;
  return Object.keys(DEFAULT).filter((k) => {
    const el = controlOf(k, doc);
    return (el && panel.contains(el)) || !!panel.querySelector(`[data-param="${k}"]`);
  });
}

/** A section's name as its header shows it ("📐 STOCK DIMENSIONS" -> "Stock Dimensions"): the header's own text, not its
 *  buttons' nor a live part code rewrites by id (the Wood frame's "— 1. Hourglass" summary, #frameSummary). */
export function panelResetLabel(panel) {
  const header = panel.querySelector(':scope > .panel-header');
  const text = header ? [...header.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && n.tagName === 'SPAN' && !n.id))
    .map((n) => n.textContent).join(' ') : '';
  const words = text.replace(/[^\p{L}\p{N}\s&/-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ') || sectionKey(panel.classList) || 'panel';
}

/** The tap: the section's keys back to DEFAULT as ONE undo step (resolves when the writes are done). */
export function resetPanel(panel) {
  const keys = panelResetKeys(panel), hook = hookOf(panel);
  if (!keys.length && !hook) return Promise.resolve(false);
  const doc = panel.ownerDocument;
  const run = () => recordStep(`Reset ${panelResetLabel(panel)}`, hook ? [...hook.restores] : [], () => {
    if (hook) hook.run(); // before the restore guard: its own write reacts as a user edit's does (core/in-editor-3d.js)
    setUndoRestoring(true);
    try {
      for (const b of panel.querySelectorAll(`[${RESET_WITH_PANEL_ATTR}]`)) b.click();
      for (const k of keys) applyParam(k, clone(DEFAULT[k]));
      for (const k of keys) {
        const el = controlOf(k, doc);
        if (el && el.tagName === 'SELECT') el.dispatchEvent(new Event('change'));
      }
    } finally {
      setUndoRestoring(false);
    }
    return true;
  });
  const stage = (hook && hook.stage) || keys.map((k) => PARAM_STAGES[k]).find(Boolean);
  return stage ? withLoadingStageShownFirst(stage, run) : Promise.resolve(run());
}

/** Wire it (main.js, after the sidebar is built and bound): a Reset button in each section header that has settings,
 *  before its pin. A tap never folds / unfolds the section. */
export function mountPanelResets(doc = document) {
  const panels = [...doc.querySelectorAll('.cad-sidebar .cad-sidebar-sections .panel')].filter((p) => sectionKey(p.classList));
  const out = [];
  for (const panel of panels) {
    const header = panel.querySelector(':scope > .panel-header');
    if (!header || header.querySelector(`:scope > .${PANEL_RESET_CLASS}`) || (!panelResetKeys(panel).length && !hookOf(panel))) continue;
    const label = panelResetLabel(panel);
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = PANEL_RESET_CLASS;
    btn.dataset.section = sectionKey(panel.classList);
    btn.title = panelResetTitle(label);
    btn.setAttribute('aria-label', panelResetTitle(label));
    btn.innerHTML = uiIconSvg(PANEL_RESET_ICON) || '';
    // the section's job-timeline lock reaches the button (setSectionReadOnly disables it with the section)
    const lock = panel.querySelector(':scope > .panel-body[data-job-lock]');
    if (lock) { btn.dataset.jobLock = lock.dataset.jobLock; btn.dataset.jobLockBanner = 'false'; }
    btn.addEventListener('click', (e) => { e.stopPropagation(); resetPanel(panel); });
    header.insertBefore(btn, header.querySelector(':scope > .panel-pin'));
    out.push(btn);
  }
  return out;
}
