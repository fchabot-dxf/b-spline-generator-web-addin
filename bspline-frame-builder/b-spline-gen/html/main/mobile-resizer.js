/**
 * mobile-resizer.js — MOB3 AMEND (Fred: "another option is a draggable
 * handle on the preview panel window"). Makes the SAME #resizer handle
 * that already resizes the sidebar column on desktop (main/sidebar-layout.js since F35 item 26; formerly the
 * classic inline script in bspline_gen_palette.html, "Resizer Compatibility logic") also
 * free-drag the 3D preview row's height on phones — through the shared
 * splitter.js (editor-drawer.js's own bottom-drawer handle is its other
 * caller), not a second hand-rolled drag loop.
 *
 * The inline script's own mobile/vertical branch was removed in the same
 * change — it now cedes #resizer on phones to this module (`enabled`
 * below); its desktop/horizontal branch became main/sidebar-layout.js (F35 item 26).
 */
import { makeSplitter } from '../editor/splitter.js';
// Cross-tree import — same established precedent as main/global-events.js
// importing _isTypingTarget from ../editor/dom.js. Reuses the editor
// drawer's OWN declared canvasMax/half/settingsMax width fractions rather
// than a second copy of the same shape here.
import { LANDSCAPE_SNAP_STATES, landscapeWidthPx } from '../editor/editor-drawer.js';
import { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';

const STORAGE_KEY = 'bspline.main.previewHeightPx';
const MOBILE_BREAKPOINT = MOBILE_QUERY; // audit tidy-up: editor/breakpoints.js (styles/layout-app.css uses the same number)
const MIN_PREVIEW_PX = 120;
const BOTTOM_MARGIN_PX = 120; // keeps this much of the sidebar visible below the preview, matching the resizer's pre-AMEND floor
// MOB4: landscape phone reverses the main grid (styles/layout-app.css —
// viewport first/left, sidebar last/right) and needs its OWN splitter,
// separate from the portrait one above (that one drives the PREVIEW's
// height via grid-template-rows; this one drives the SIDEBAR's width via
// --cad-sidebar-width, and the two conditions are mutually exclusive —
// editor/breakpoints.js: MOBILE_QUERY excludes the one short-landscape
// condition, at any width since Fred 2026-12-19). Reuses the SAME canvasMax/half/settingsMax shape the
// editor's own landscape drawer splitter declares (editor-drawer.js),
// factored out to splitter-landscape-widths.js so BOTH splitters share
// one declared set of fractions instead of two copies drifting apart.
const LANDSCAPE_STORAGE_KEY = 'bspline.main.landscapeSidebarWidthPx';
const LANDSCAPE_MEDIA_QUERY = LANDSCAPE_PHONE_QUERY;

export function initMobilePreviewResizer() {
  const resizer = document.getElementById('resizer');
  const mainContent = document.querySelector('.cad-main-content');
  const viewport = document.querySelector('.cad-viewport');
  if (!resizer || !mainContent || !viewport) return;

  const mqlMobile = window.matchMedia(MOBILE_BREAKPOINT);

  function snaps() {
    const h = mainContent.getBoundingClientRect().height;
    return [
      { name: 'small', px: Math.round(h * 0.25) },
      // Item 12b (Fred: the phone preview was too tall): 30% of the area under the header, was 40% (316px of an
      // 844px phone, 37% of the screen; now ~237px). The CSS default (layout-app.css, 30vh) is close, so a first load doesn't visibly jump.
      { name: 'default', px: Math.round(h * 0.3) },
      { name: 'large', px: Math.round(h * 0.65) },
    ];
  }

  const splitter = makeSplitter(viewport, {
    handle: resizer,
    axis: 'height',
    enabled: () => mqlMobile.matches,
    initialSnapName: 'default',
    computeRawSize: (clientY) => clientY - mainContent.getBoundingClientRect().top,
    applySize: (px) => { mainContent.style.gridTemplateRows = `${px}px 12px 1fr`; },
    snaps,
    min: () => MIN_PREVIEW_PX,
    max: () => mainContent.getBoundingClientRect().height - BOTTOM_MARGIN_PX,
    storageKey: STORAGE_KEY,
    // Same visual feedback the old hand-rolled vertical drag gave —
    // reuses .cad-resizer.resizing (styles/layout-app.css) rather than
    // declaring a second CSS rule for the same affordance.
    onDragStart: () => { resizer.classList.add('resizing'); document.body.style.cursor = 'row-resize'; },
    onDragEnd: () => { resizer.classList.remove('resizing'); document.body.style.cursor = ''; },
    // The Three.js canvas only redraws to its new size on a `resize`
    // event (main.js's own `window.addEventListener('resize', ...)`) —
    // the old vertical-drag code dispatched one on every move for the
    // same reason.
    onApply: () => { if (window.dispatchEvent) window.dispatchEvent(new Event('resize')); },
  });

  // Crossing INTO mobile via a live resize (not a fresh load) restores the
  // persisted/default preview height instead of leaving whatever desktop
  // had computed; crossing OUT clears the inline override so the desktop
  // grid's own CSS (Section 9, layout-app.css) reasserts.
  mqlMobile.addEventListener('change', (e) => {
    if (e.matches) splitter.reapply();
    else mainContent.style.gridTemplateRows = '';
  });

  // MOB4: the landscape-phone splitter — SIDEBAR width, not preview
  // height, and the sidebar sits on the RIGHT now (styles/layout-app.css's
  // own reversed grid-template-columns + order), so a rightward drag must
  // SHRINK it: sidebarWidth = distance from the cursor to the RIGHT edge
  // of the viewport, the mirror image of the desktop drag's own
  // (main/sidebar-layout.js, sidebar-on-the-left) formula.
  const mqlLandscapePhone = window.matchMedia(LANDSCAPE_MEDIA_QUERY);
  function landscapeSnaps() {
    const vw = window.innerWidth;
    return LANDSCAPE_SNAP_STATES.map((name) => ({ name, px: landscapeWidthPx(name, vw) }));
  }
  const landscapeSplitter = makeSplitter(document.documentElement, {
    handle: resizer,
    axis: 'width',
    enabled: () => mqlLandscapePhone.matches,
    initialSnapName: 'canvasMax',
    computeRawSize: (clientX) => window.innerWidth - clientX,
    // --cad-sidebar-width, not this splitter's own inline style — the
    // sidebar's actual width comes from that CSS var (layout-app.css),
    // read back the same way for readSize.
    applySize: (px) => document.documentElement.style.setProperty('--cad-sidebar-width', `${px}px`),
    readSize: () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cad-sidebar-width')) || landscapeWidthPx('canvasMax', window.innerWidth),
    snaps: landscapeSnaps,
    min: () => landscapeWidthPx('canvasMax', window.innerWidth),
    max: () => landscapeWidthPx('settingsMax', window.innerWidth),
    storageKey: LANDSCAPE_STORAGE_KEY,
    onDragStart: () => { resizer.classList.add('resizing'); document.body.style.cursor = 'col-resize'; },
    onDragEnd: () => { resizer.classList.remove('resizing'); document.body.style.cursor = ''; },
    onApply: () => { if (window.dispatchEvent) window.dispatchEvent(new Event('resize')); },
  });
  mqlLandscapePhone.addEventListener('change', (e) => {
    if (e.matches) landscapeSplitter.reapply();
    else document.documentElement.style.removeProperty('--cad-sidebar-width');
  });
}
