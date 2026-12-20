/**
 * breakpoints.js -- Audit (tidy-up): the ONE definition of the phone breakpoints. The app shell used 700/701 px
 * and the editor 720/721 px for the same two ideas, so a 701-720 px coarse-pointer window was "landscape phone" to
 * one half of the app and "portrait phone" to the other. CSS can't import this: the @media blocks in
 * styles/layout-app.css, styles/editor.css and bspline_gen_palette.html use the same strings and name this file
 * (tests/breakpoints-consistency.test.js keeps every copy equal to the declaration here).
 */
// Fred (2026-10-04): "allow the mobile mode earlier" -- 720 -> 900, so a docked Fusion palette gets the
// drawer layout before the side panel cramps the board. Older comments elsewhere that say 720 describe the
// previous value; tests/breakpoints-consistency.test.js keeps every @media/matchMedia number equal to this.
export const MOBILE_MAX_PX = 900;

/** PHONE LANDSCAPE (Fred 2026-12-19, "do it": a phone held sideways, e.g. in a clip-on game controller; his Pixel 10 Pro is
 *  ~952 x 360 there, an iPhone ~844 x 390): the ONE condition for a short landscape touch screen -- a coarse pointer, at most
 *  SHORT_LANDSCAPE_MAX_H tall, wider than tall. Any width: before this the app shell needed >= 901 px and the editor
 *  >= 768 px, so an 844 px phone stacked the 3D view over the sidebar. Every landscape-phone layout (the app shell and
 *  the editor alike) keys on this; the portrait / narrow layouts below exclude it, so the two never both match. */
export const SHORT_LANDSCAPE_MAX_H = 500;
export const SHORT_LANDSCAPE_QUERY = `(pointer: coarse) and (max-height: ${SHORT_LANDSCAPE_MAX_H}px) and (orientation: landscape)`;

/** `query` AND NOT SHORT_LANDSCAPE_QUERY, in level-3 media-query syntax (a comma list = OR) so every engine parses it (a
 *  nested `not (...)` would fail whole on an old one). Not short landscape = portrait, or taller than the cut-off, or no
 *  coarse pointer (fine / none: the pointer feature has exactly three values). A query that already says
 *  (pointer: coarse) needs only the first two. */
export function notShortLandscape(query) {
  const coarse = query.includes('(pointer: coarse)');
  const outs = ['(orientation: portrait)', `(min-height: ${SHORT_LANDSCAPE_MAX_H + 1}px)`, ...(coarse ? [] : ['(pointer: fine)', '(pointer: none)'])];
  return outs.map((c) => `${query} and ${c}`).join(', ');
}

/** Portrait / narrow phone (and a narrow desktop window, e.g. a docked Fusion palette) -- never a phone held sideways. */
export const MOBILE_QUERY = notShortLandscape(`(max-width: ${MOBILE_MAX_PX}px)`);
/** Landscape phone: the app shell's side-by-side layout (3D left, sidebar right). */
export const LANDSCAPE_PHONE_QUERY = SHORT_LANDSCAPE_QUERY;

/** EDITOR LAYER STACK (Fred 2026-11-24, phase 2): the 2D EDITOR's own breakpoint -- the bottom drawer only on a phone
 *  (below 768 px wide); from 768 px (a tablet, a narrow desktop window) the editor keeps its desktop right-hand column
 *  (the layer stack above the selected layer's settings). The app shell (sidebar, main panel) keeps MOBILE_MAX_PX.
 *  styles/editor.css's drawer @media blocks repeat this number (tests/breakpoints-consistency.test.js). */
export const EDITOR_MOBILE_MAX_PX = 767;
/** The editor's portrait phone (the bottom drawer) -- never a phone held sideways. */
export const EDITOR_MOBILE_QUERY = notShortLandscape(`(max-width: ${EDITOR_MOBILE_MAX_PX}px)`);
/** The editor's landscape phone (the drawer docked on the right, one slim top row): the same one condition. */
export const EDITOR_LANDSCAPE_PHONE_QUERY = SHORT_LANDSCAPE_QUERY;
