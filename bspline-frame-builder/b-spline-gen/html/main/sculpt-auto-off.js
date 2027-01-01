/**
 * sculpt-auto-off.js -- Fred (option 3): Sculpt is only on while you are in its panel. ONE rule: it turns itself off the
 * moment the panel's body is no longer SHOWN to the user, whatever hid it -- the panel's own fold, the Shape section's fold
 * (main/sidebar-tabs.js), Easy's sheet closing / another chip or tab / the Easy | Full switch (main/easy-view.js), a phone
 * sheet. "Shown" is read from the page itself (the body and every ancestor render: no display:none / hidden / visibility:hidden),
 * so a new way of hiding it needs no new hook here; the re-check runs on any attribute change in the sidebar or on <body>
 * (the tier + the sheet flag), on resize (the phone layouts), and on the sections' reveal event.
 *
 * Second rule (Fred, 2026-12-27, "Sculpt is always in the way"): it also turns off the moment you press ANY control outside the Sculpt
 * panel body (another panel or setting, the layer list, the top bar, the 2D/3D toggle, the category tabs) -- one capture-phase
 * pointerdown listener, which never stops or cancels the press, so that control still does its normal action. Presses inside
 * SCULPT_INSIDE (the Sculpt panel bodies, the 3D canvas = strokes + orbit / two-finger turns, the view cube + home button) keep it on.
 */

/** Which panel body each Sculpt layer lives in. */
export const SCULPT_PANEL_BODIES = Object.freeze({ top: '.panel-sculpt-top > .panel-body', bot: '.panel-sculpt-bot > .panel-body' });

/** Where a press keeps Sculpt on: its panel bodies + the 3D canvas and the view-navigation buttons that sit on it. */
export const SCULPT_INSIDE = Object.freeze([...Object.values(SCULPT_PANEL_BODIES), '#previewCanvas', '#previewArea .view-cube', '#previewArea .view-home']);

/** Pure-ish: is `el` rendered for the user (it and every ancestor up to the document)? */
export function isShownToUser(el, win = window) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (e.hidden) return false;
    const cs = win.getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return !!el && el.isConnected;
}

/** Watches the Sculpt panels; `getActive()` is the layer that is on (or null), `off()` turns Sculpt off. Returns the check. */
export function initSculptAutoOff({ doc = document, getActive, off }) {
  const win = doc.defaultView || window;
  const check = () => {
    const layer = getActive();
    if (!layer) return;
    const body = doc.querySelector(SCULPT_PANEL_BODIES[layer]);
    if (body && !isShownToUser(body, win)) off();
  };
  if (typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(check);
    const attrs = ['class', 'style', 'hidden', 'data-easy-open', 'data-tab-open', 'data-ui-tier'];
    if (doc.body) mo.observe(doc.body, { attributes: true, attributeFilter: attrs });
    const sidebar = doc.querySelector('.cad-sidebar');
    if (sidebar) mo.observe(sidebar, { attributes: true, subtree: true, attributeFilter: attrs });
  }
  doc.addEventListener('pointerdown', (e) => {
    if (!getActive()) return;
    const t = e.target;
    if (t && t.closest && !t.closest(SCULPT_INSIDE.join(','))) off();
  }, true); // capture, no preventDefault / stopPropagation: the pressed control still acts
  win.addEventListener('resize', check);
  doc.addEventListener('sidebar-section-reveal', check);
  return check;
}
