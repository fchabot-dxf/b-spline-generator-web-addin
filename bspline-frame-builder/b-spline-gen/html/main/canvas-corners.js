/**
 * main/canvas-corners.js -- what sits in each corner of the two canvases, declared once (Fred 2026-10-14, desktop: the
 * 2D/3D toggle covered the heights HUD -- both were pinned top-left on their own). A corner listed with several items
 * becomes a STACK (one absolutely placed column, in the declared order), so its items never collide on any screen; an
 * item placed by its own code (`own`: the view cube's renderer, phase 3's Fit corner that follows the phone drawer) is
 * declared too, so nothing else is ever put in its corner.
 */
import { MOBILE_QUERY } from '../editor/breakpoints.js';
import { SIDEBAR_LAYOUT } from './sidebar-layout.js';

export const CANVAS_CORNERS = Object.freeze({
  previewArea: Object.freeze({
    'top-left': Object.freeze(['.view-mode-toggle', '#canvasTotalHeights']), // 2D/3D, then the heights readout
    'top-right': Object.freeze(['.view-cube', '.view-home']), // the view cube (core/preview/view-cube.js), then Home under it
    'bottom-left': Object.freeze(['#heightInspector']),
  }),
  editorCanvasContainer: Object.freeze({
    'top-left': Object.freeze(['#editorCanvasTotalHeights']), // the heights readout (the 2D/3D pill moved to the editor header, owner 2026-12-23)
    'bottom-right': Object.freeze({ own: 'Fit (main/editor-chrome.js CANVAS_CORNER, above the phone drawer)' }),
  }),
});
/** DECLARED: where the sidebar sits BESIDE a host's canvas (main/sidebar-layout.js SIDEBAR_LAYOUT.side; a portrait phone
 *  stacks them, MOBILE_QUERY), these corners trade places, so the view cube and Home stay on the far side from the panel
 *  and the 2D/3D toggle + heights readout take the corner by it (Fred 2026-12-26: every side panel on the right). */
export const SWAP_BESIDE_SIDEBAR = Object.freeze({
  previewArea: Object.freeze({ 'top-left': 'top-right', 'top-right': 'top-left' }),
});
export const CORNER_INSET_PX = 10;
export const CORNER_GAP_PX = 6;

// a bottom corner sits above the job timeline strip along the canvas bottom (main/job-timeline-strip.js sets
// --job-strip-height on its host)
export const cornerPos = (corner) => {
  const [v, h] = corner.split('-');
  const vOff = v === 'bottom' ? `calc(${CORNER_INSET_PX}px + var(--job-strip-height, 0px))` : `${CORNER_INSET_PX}px`;
  return `${v}:${vOff}; ${h}:${CORNER_INSET_PX}px; align-items:${h === 'left' ? 'flex-start' : 'flex-end'};`;
};

/** Whether the sidebar sits beside the canvases now (not a stacked portrait phone) on the side that swaps them. */
export function sidebarBeside(win = typeof window !== 'undefined' ? window : null, side = SIDEBAR_LAYOUT.side) {
  if (side !== 'right') return false;
  return !(win && typeof win.matchMedia === 'function' && win.matchMedia(MOBILE_QUERY).matches);
}
/** The corner a declared corner is shown in now. */
export const cornerNow = (hostId, corner, beside) => (beside && SWAP_BESIDE_SIDEBAR[hostId]?.[corner]) || corner;

const _watching = new WeakSet();
/** Builds each declared stack (once per host) and moves its items in, in order; an item not on the page yet is skipped
 *  (call again once it is). Each stack sits in its corner for the layout now (SWAP_BESIDE_SIDEBAR), and moves when the
 *  layout changes. Returns the selectors not found. */
export function applyCanvasCorners(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return [];
  const missing = [];
  const win = doc.defaultView || null;
  const beside = sidebarBeside(win);
  if (win && typeof win.matchMedia === 'function' && !_watching.has(doc)) {
    _watching.add(doc);
    const mql = win.matchMedia(MOBILE_QUERY);
    const again = () => applyCanvasCorners(doc);
    if (mql.addEventListener) mql.addEventListener('change', again); else if (mql.addListener) mql.addListener(again);
  }
  for (const [hostId, corners] of Object.entries(CANVAS_CORNERS)) {
    const host = doc.getElementById(hostId);
    if (!host) { missing.push(`#${hostId}`); continue; }
    for (const [corner, items] of Object.entries(corners)) {
      if (!Array.isArray(items)) continue; // placed by its own code
      let stack = host.querySelector(`:scope > .canvas-corner-stack[data-corner="${corner}"]`);
      if (!stack) {
        stack = doc.createElement('div');
        stack.className = 'canvas-corner-stack';
        stack.dataset.corner = corner;
        host.appendChild(stack);
      }
      const at = cornerNow(hostId, corner, beside);
      stack.dataset.at = at;
      stack.style.cssText = `position:absolute; ${cornerPos(at)} z-index:120; display:flex; flex-direction:column; gap:${CORNER_GAP_PX}px; pointer-events:none;`;
      for (const sel of items) {
        const el = host.querySelector(`:scope > ${sel}`) || stack.querySelector(`:scope > ${sel}`);
        if (!el) { missing.push(`${hostId} ${sel}`); continue; }
        // its own corner pin goes: the stack places it
        Object.assign(el.style, { position: 'static', top: '', left: '', right: '', bottom: '' });
        // the stack lets clicks through to the canvas; its items take them back, unless they let them through too
        if (el.style.pointerEvents !== 'none') el.style.pointerEvents = 'auto';
        stack.appendChild(el);
      }
    }
  }
  return missing;
}
