/**
 * main/row-anchor.js -- WHERE A ROW IS, and keeping the user on it (one-more-toggle, Fred 2027-01-01 option A: "Show all" switches
 * to Full and keeps the user on the same row). One module, two uses: the Easy foot's switch now (main/easy-view.js
 * showAllInFull), the settings search later (a jumpToRow(rowId) built on rowHome: open its tab / card / layer, then scroll it in).
 *
 *   rowAnchor(from)         the first setting row showing at the top of the sidebar's scroller (the scroller around `from`) and
 *                           its distance from the scroller's top
 *   restoreRowAnchor(a)     after a layout change (the Easy -> Full switch adds rows above, resizes the sidebar), scrolls so that
 *                           row sits at the same distance again -- next frame and the one after (the sheet's width and the 3D
 *                           view follow the switch a frame late: main/sidebar-layout.js, main/easy-view.js setLayout)
 *   rowHome(el)             the row's home, read from the page (no second table): its sidebar section (panel-* key) and that
 *                           section's tab (main/sidebar-tabs.js tabOfSection); a brick row's block (brick-tab-sections.js
 *                           data-brick-tab / data-brick-section) and the card group it shows in (layer-stack.js data-card-group)
 */
import { sectionKey, tabOfSection } from './sidebar-tabs.js';
import { CONTROL_SELECTOR } from './easy-mode.js';

const scrollerOf = (el) => {
  for (let a = el && el.parentElement; a; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight + 1) return a;
  }
  return null;
};
const shown = (e) => e.getClientRects().length > 0;

/** The row to keep: the first control of the sidebar shown at (or just under) the scroller's top edge, and its offset. */
export function rowAnchor(from) {
  const doc = from && from.ownerDocument;
  const side = doc && (from.closest('.cad-sidebar') || doc.querySelector('.cad-sidebar'));
  const scroller = scrollerOf(from) || side;
  if (!scroller) return null;
  const top = scroller.getBoundingClientRect().top;
  // below the sticky strip at the scroller's top (the category tabs, #easyView): what the user actually sees first
  const strip = side && side.querySelector('#easyView');
  const seen = strip && shown(strip) ? Math.max(top, strip.getBoundingClientRect().bottom) : top;
  const panels = side ? [...side.querySelectorAll('.cad-sidebar-sections .panel')].filter(shown) : [];
  for (const p of panels) {
    for (const c of p.querySelectorAll(CONTROL_SELECTOR)) {
      if (!shown(c)) continue;
      const r = c.getBoundingClientRect();
      if (r.bottom > seen) return { scroller, el: c, offset: r.top - top };
    }
  }
  return null;
}

/** Puts anchor `a`'s row back at its offset from the scroller's top (no-op when it left the page). */
export function restoreRowAnchor(a, raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => f()) {
  if (!a || !a.el) return;
  const put = () => {
    if (!a.el.isConnected || !shown(a.el)) return;
    const now = a.el.getBoundingClientRect().top - a.scroller.getBoundingClientRect().top;
    a.scroller.scrollTop += now - a.offset;
  };
  put();
  raf(() => { put(); raf(put); });
}

/** The home of the row holding `el`: { section, tab, brickTab, brickSection, cardGroup } (null fields where it has none). */
export function rowHome(el) {
  if (!el || !el.closest) return null;
  const panel = el.closest('.cad-sidebar .panel:not(.panel-sub)');
  let top = panel;
  while (top && top.parentElement && top.parentElement.closest('.cad-sidebar .panel')) top = top.parentElement.closest('.cad-sidebar .panel');
  const section = top ? sectionKey(top.classList) : null;
  const brick = el.closest('.brick-sec');
  const group = el.closest('[data-card-group]');
  return {
    section, tab: section ? tabOfSection(section) : null,
    brickTab: brick ? brick.dataset.brickTab : null, brickSection: brick ? brick.dataset.brickSection : null,
    cardGroup: group ? group.dataset.cardGroup : null,
  };
}
