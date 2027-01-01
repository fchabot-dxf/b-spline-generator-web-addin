/**
 * sidebar-layout.js -- F35 item 26: the main sidebar drag-resizes on desktop, and its contents use the room; since owner
 * 2026-12-21 the drag sets its COLUMN COUNT (1 to 4 columns of SIDEBAR_COLUMN_PX, main/multi-column.js).
 *
 * TWO declarations drive all of it:
 *   SIDEBAR_LAYOUT
 *   - the #resizer drag (the shared editor/splitter.js, as the phone splitters in mobile-resizer.js), clamped to
 *     [minPx, maxPx] and always leaving `keepViewportPx` of the 3D view; the width persists per viewer
 *     (localStorage) under `storageKey`;
 *   - button/icon grids gain columns with the width: `cellMinPx` -> --sidebar-cell-min, read by the CSS auto-fill
 *     grids (styles/layout-app.css; .sidebar-desktop scopes them, so phones keep their own layout);
 *   SIDEBAR_COLUMNS (main/multi-column.js reads it)
 *   - the sidebar's sections flow into columns, one more per SIDEBAR_COLUMN_PX of width (up to `maxColumns`); a release
 *     snaps the drag to exactly 1..4 columns (`snap`); the packing keeps the order and a branch (Board, Shape, Texture, Features,
 *     Output) whole in one column when that wastes no room (`groupSlack`). With the 3D view out of the layout (the ESP
 *     'view' hide, main/esp-panel-hide.js) the sidebar takes the whole width: as many columns as fit, the same packing.
 * Desktop only: phones (portrait and landscape) keep mobile-resizer.js's own splitters and one column.
 * A tap on the handle cycles the column counts that fit (1 -> 2 -> ... -> 1), told by `handleTitle`.
 *   EDITOR_SIDE_LAYOUT (Fred 2026-12-25, iPad: "Need a handle for side bar too")
 *   - the 2D editor's right column (#editorDrawerContent) drag-resizes the same way: its own handle (#editorSideSplit, the
 *     list separator's grip turned vertical), the same splitter, the same min / max rule (sidebarBounds), its own
 *     localStorage key; a tap = its own width. Desktop / tablet only: the editor's phone layouts keep their drawer.
 */
import { makeSplitter } from '../editor/splitter.js';
import { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY, EDITOR_MOBILE_QUERY, EDITOR_LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';
import { mountMultiColumn, columnSnaps, settleWidth } from './multi-column.js';
import { sectionKey } from './sidebar-tabs.js';

/** One sidebar column's width: today's (one-column) sidebar. */
export const SIDEBAR_COLUMN_PX = 260;

/** DECLARED: the sidebar's columns (main/multi-column.js). */
export const SIDEBAR_COLUMNS = Object.freeze({
  columnPx: SIDEBAR_COLUMN_PX,
  maxColumns: 4,
  snap: true, // a release settles on whole columns; false = free drag (the owner may prefer it)
  groupSlack: 0.1, // a branch stays whole in one column when the tallest column grows by at most 10% for it, or still fits on screen
  containers: '#sidebarPinned, .sidebar-branch, .sidebar-branch-body, .sidebar-group', // boxes the flow enters
  groups: '#sidebarPinned, .sidebar-branch, .sidebar-group', // a group: its heading + its cards
  heads: '.sidebar-branch-head, .sidebar-group-head', // a heading never ends a column
  busy: '.dragging', // a layer card being dragged: no re-pack until the drop
  keyOf: (el) => el.id || el.dataset.stackKey || el.dataset.stackFixed || el.dataset.branch || sectionKey(el.classList) || el.className,
  // FLOW OFF (Fred 2027-01-01, "make panel take the whole width"): since the one shared UI (2026-12-31) the sidebar shows ONE
  // panel at a time in Easy and Full alike (the tabs: data-tab-open), so a wide sidebar cut into columns left that panel in
  // column 1 (225 px of a 520 px sidebar, measured) and the rest empty. The width still snaps to whole columns (snap above);
  // the one panel fills it. true = the packed columns again.
  flow: false,
});

export const SIDEBAR_LAYOUT = Object.freeze({
  // the side of the 3D view the sidebar sits on wherever the two are side by side (desktop, a phone held sideways; a
  // portrait phone stacks them): Fred 2026-12-26 "right side is good, editor and main and easy and full" -- every side panel
  // on the right, the editor's too. = styles/layout-app.css :root --cad-main-columns / --cad-sidebar-column; the handle is
  // on the sidebar's inner edge (sidebarDragWidth: dragging toward the 3D view widens it); main/canvas-corners.js keeps the
  // view cube on the far side
  side: 'right',
  defaultPx: SIDEBAR_COLUMN_PX, // one column; = styles/layout-app.css :root --cad-sidebar-width
  minPx: 200,
  maxPx: SIDEBAR_COLUMNS.maxColumns * SIDEBAR_COLUMN_PX, // the widest: every column
  keepViewportPx: 300, // the 3D view never gets narrower than this
  cellMinPx: 72, // one grid cell's minimum width: a 4-button group is 2 per row at the default, 4 at 1.5x
  handleTitle: 'Drag to set the sidebar\'s columns (1 to 4). Click: the next column count.',
  storageKey: 'bspline.main.sidebarWidthPx',
});

/** DECLARED: the 2D editor's right column (the layer list + the selected layer's panels). The bounds are the main sidebar's
 *  (sidebarBounds reads minPx / maxPx / keepViewportPx: the canvas keeps its 300 px as the 3D view does). */
export const EDITOR_SIDE_LAYOUT = Object.freeze({
  defaultPx: 270, // = styles/editor.css #editorDrawerContent's var(--ed-side-w, 270px) (the owner's PC mockup, 2026-12-23)
  minPx: SIDEBAR_LAYOUT.minPx,
  maxPx: SIDEBAR_LAYOUT.maxPx,
  keepViewportPx: SIDEBAR_LAYOUT.keepViewportPx,
  handle: 'editorSideSplit', // the separator (role=separator, aria-orientation=vertical) on the column's left edge
  target: 'editorDrawerContent',
  cssVar: '--ed-side-w', // set on the column; the phone drawer's own width:auto wins over it
  handleTitle: 'Drag to resize the side panel. Click: its own width.',
  storageKey: 'bspline.editor.sideWidthPx',
});

/** DECLARED: the Easy sheet's width (main/easy-mode.js, desktop): the same handle drags it, the same way (dragging LEFT
 *  widens it), but it keeps its own remembered width -- Full's sidebar width is untouched (coordinator 2026-12-26). The
 *  minimum keeps the five tabs and their icon rows whole (main/easy-view.js: 4 icons need 62 px of a tab). */
export const EASY_SHEET_LAYOUT = Object.freeze({
  defaultPx: 440, // = styles/layout-app.css :root --easy-sheet-w
  minPx: 380,
  maxPx: SIDEBAR_LAYOUT.maxPx,
  keepViewportPx: SIDEBAR_LAYOUT.keepViewportPx,
  cssVar: '--easy-sheet-w',
  storageKey: 'bspline.main.easySheetWidthPx',
});

/** Pure: the hard bounds at viewport width `vw`. */
export function sidebarBounds(vw, L = SIDEBAR_LAYOUT) {
  const max = Math.max(L.minPx, Math.min(L.maxPx, vw - L.keepViewportPx));
  return { min: L.minPx, max };
}

/** Pure: the sidebar's width while its handle is dragged -- the handle on its inner edge, so dragging toward the 3D view
 *  widens it (side 'right': dragging LEFT widens; 'left': dragging right). Both side-by-side splitters read it
 *  (this file's desktop drag, main/mobile-resizer.js's phone-held-sideways drag). */
export function sidebarDragWidth(clientX, drag, side = SIDEBAR_LAYOUT.side) {
  const dx = clientX - drag.startCoord;
  return drag.startSize + (side === 'right' ? -dx : dx);
}

let _columns = null;
/** The sidebar's column layout (mountMultiColumn's handle), or null before init / without a sidebar. */
export const sidebarColumns = () => _columns;

export function initSidebarLayout() {
  const resizer = document.getElementById('resizer');
  const sidebar = document.querySelector('.cad-sidebar');
  if (!resizer || !sidebar) return null;
  const root = document.documentElement;
  root.style.setProperty('--sidebar-cell-min', `${SIDEBAR_LAYOUT.cellMinPx}px`);
  const mqlMobile = window.matchMedia(MOBILE_QUERY);
  const mqlLandscapePhone = window.matchMedia(LANDSCAPE_PHONE_QUERY);
  const desktop = () => !mqlMobile.matches && !mqlLandscapePhone.matches;
  // the device's mode (main/easy-mode.js writes it on <body>): in Easy the handle drags the Easy sheet, in Full the sidebar
  const easy = () => document.body?.dataset.uiTier === 'easy';
  const sections = sidebar.querySelector('.cad-sidebar-sections');
  const setDesktop = () => {
    sidebar.classList.toggle('sidebar-desktop', desktop());
    if (desktop()) resizer.title = SIDEBAR_LAYOUT.handleTitle; else resizer.removeAttribute('title');
  };
  setDesktop();

  const maxPx = () => sidebarBounds(window.innerWidth).max;
  const splitter = makeSplitter(root, {
    handle: resizer,
    axis: 'width',
    enabled: () => desktop() && !easy(),
    computeRawSize: (clientX, drag) => sidebarDragWidth(clientX, drag),
    applySize: (px) => root.style.setProperty('--cad-sidebar-width', `${px}px`),
    // the width this splitter set (not the box: with the 3D view out of the layout the box is the whole width)
    readSize: () => parseFloat(root.style.getPropertyValue('--cad-sidebar-width')) || sidebar.getBoundingClientRect().width,
    snaps: () => columnSnaps(maxPx(), SIDEBAR_COLUMNS),
    settle: (px) => settleWidth(px, maxPx(), SIDEBAR_COLUMNS),
    initialSnapName: 'columns1',
    min: () => sidebarBounds(window.innerWidth).min,
    max: maxPx,
    storageKey: SIDEBAR_LAYOUT.storageKey,
    storage: 'local',
    onDragStart: () => { resizer.classList.add('resizing'); document.body.style.cursor = 'col-resize'; },
    onDragEnd: () => { resizer.classList.remove('resizing'); document.body.style.cursor = ''; },
    onApply: () => { if (_columns) _columns.refresh(); window.dispatchEvent(new Event('resize')); },
  });
  // the Easy sheet: the same handle, its own width (EASY_SHEET_LAYOUT); a tap goes back to its default
  const E = EASY_SHEET_LAYOUT;
  const easySplitter = makeSplitter(root, {
    handle: resizer,
    axis: 'width',
    enabled: () => desktop() && easy(),
    computeRawSize: (clientX, drag) => sidebarDragWidth(clientX, drag),
    applySize: (px) => root.style.setProperty(E.cssVar, `${px}px`),
    readSize: () => parseFloat(root.style.getPropertyValue(E.cssVar)) || E.defaultPx,
    snaps: () => [{ name: 'default', px: E.defaultPx }],
    initialSnapName: 'default',
    min: () => sidebarBounds(window.innerWidth, E).min,
    max: () => sidebarBounds(window.innerWidth, E).max,
    storageKey: E.storageKey,
    storage: 'local',
    onDragStart: () => { resizer.classList.add('resizing'); document.body.style.cursor = 'col-resize'; },
    onDragEnd: () => { resizer.classList.remove('resizing'); document.body.style.cursor = ''; },
    onApply: () => { if (_columns) _columns.refresh(); window.dispatchEvent(new Event('resize')); },
  });
  // switching mode: the one now in charge puts its remembered width back
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(() => { if (!desktop()) return; if (easy()) easySplitter.reapply(); else splitter.reapply(); })
      .observe(document.body, { attributes: true, attributeFilter: ['data-ui-tier'] });
  }
  // the count reads the sidebar's own box: the dragged width, or the whole width when the 3D view is out of the layout
  // the room: the sidebar's height under the pinned seed bar (where the sections start, scrolled to the top), its bottom padding off
  const roomOf = () => {
    const top = sections.getBoundingClientRect().top - sidebar.getBoundingClientRect().top + sidebar.scrollTop;
    return sidebar.clientHeight - top - (parseFloat(getComputedStyle(sidebar).paddingBottom) || 0);
  };
  _columns = sections ? mountMultiColumn(sections, SIDEBAR_COLUMNS, { enabled: () => SIDEBAR_COLUMNS.flow && desktop(), widthOf: () => sidebar.getBoundingClientRect().width, roomOf }) : null;
  // crossing into a phone layout: one column (mobile-resizer.js owns the width there); back to desktop: the
  // viewer's own width again (the landscape splitter removes --cad-sidebar-width when it lets go)
  const onModeChange = () => {
    setDesktop();
    if (desktop()) { splitter.reapply(); if (easy()) easySplitter.reapply(); }
    if (_columns) _columns.refresh(true);
  };
  mqlMobile.addEventListener('change', onModeChange);
  mqlLandscapePhone.addEventListener('change', onModeChange);
  return splitter;
}

/** The editor's side column handle (EDITOR_SIDE_LAYOUT): drag = its width (dragging LEFT widens it), tap = its own width. */
export function initEditorSideLayout(L = EDITOR_SIDE_LAYOUT) {
  const handle = document.getElementById(L.handle);
  const column = document.getElementById(L.target);
  if (!handle || !column) return null;
  const mqlMobile = window.matchMedia(EDITOR_MOBILE_QUERY);
  const mqlLandscapePhone = window.matchMedia(EDITOR_LANDSCAPE_PHONE_QUERY);
  const desktop = () => !mqlMobile.matches && !mqlLandscapePhone.matches;
  handle.title = L.handleTitle;
  const bounds = () => sidebarBounds(window.innerWidth, L);
  const splitter = makeSplitter(column, {
    handle,
    axis: 'width',
    enabled: desktop,
    computeRawSize: (clientX, drag) => drag.startSize - (clientX - drag.startCoord),
    applySize: (px) => { column.style.setProperty(L.cssVar, `${px}px`); handle.setAttribute('aria-valuenow', String(Math.round(px))); },
    // the width this splitter set (not the box: the editor may be closed, a display:none box reads 0)
    readSize: () => parseFloat(column.style.getPropertyValue(L.cssVar)) || L.defaultPx,
    snaps: () => [{ name: 'own', px: L.defaultPx }],
    snapDistance: 0, // no snap: a release keeps the width it was let go at
    initialSnapName: 'own',
    min: () => bounds().min,
    max: () => bounds().max,
    storageKey: L.storageKey,
    storage: 'local',
    onDragStart: () => { handle.classList.add('resizing'); document.body.style.cursor = 'col-resize'; },
    onDragEnd: () => { handle.classList.remove('resizing'); document.body.style.cursor = ''; },
  });
  const onModeChange = () => { if (desktop()) splitter.reapply(); };
  mqlMobile.addEventListener('change', onModeChange);
  mqlLandscapePhone.addEventListener('change', onModeChange);
  return splitter;
}
