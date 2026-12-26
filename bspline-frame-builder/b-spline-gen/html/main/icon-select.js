/**
 * main/icon-select.js -- an ICON DROPDOWN over an existing <select> (advisor turn 203, Fred's rule: a long
 * visual list shows icons only, the name as a tooltip). The <select> stays the single source of truth (its
 * value, its options, its own 'change' listeners, every test that reads it): the select is hidden and a
 * button showing the current option's icon opens a grid of icon-only buttons; a pick sets the select's
 * value and dispatches 'change' exactly as a native pick would. Options are re-read from the select on every
 * open (so options added later -- e.g. a hidden template's own current record -- appear too).
 *   mountIconSelect(select, { iconFor(value) -> svg markup | null, label, optionId, pickSame })
 *     optionId(value) -> id: each grid item carries that id, and the grid is built at mount and kept (the items exist
 *       for code that addresses them by id -- the sidebar Brick rows' brickQuick_<row>_<choice>; their active /
 *       disabled state stays on them). Without it the grid is rebuilt on every open, as before.
 *     tilePx / columns: the grid's tile size and column count -- by default PICKER_TILE, the ONE declaration every picker
 *       shares; columns may be { phone, desktop } (phone below PHONE_MAX_PX of viewport width), read on every open.
 *   The chosen option's NAME shows with the chip (.icon-select-name: beside it, wrapping BELOW it in a narrow sidebar);
 *   the tooltip stays.
 *     pickSame: a pick of the CURRENT option still dispatches 'change' (a Frame-bands pick lays the frame even when
 *       the preset is already the chosen one).
 *   refreshIconSelect(select) -- after code sets select.value directly (no 'change' event fires then)
 *   pickIconSelect(select, value) -- a pick as the grid's tile makes it (the ESP panel's board too); isIconSelect / isIconGrid
 *     and iconSelectOptions (value, label, icon markup) let another surface show the same picker (main/esp-panel-items.js).
 */
const MOUNTED = new WeakMap(); // select -> { button, iconFor }
/** The OPEN pickers only: ONE document click / scroll listener closes them (seat D, measured: a listener pair per mount
 *  kept every re-rendered picker -- its kept grid of tile icons -- alive; 107 panel re-inits ran a test worker out of
 *  memory). A closed or detached picker is referenced by nothing global. */
const _open = new Set();
let _globalWired = false;
function _wireGlobal() {
  if (_globalWired || typeof document === 'undefined') return;
  _globalWired = true;
  document.addEventListener('click', (e) => { for (const p of [..._open]) if (!p.wrap.contains(e.target)) p.close(); });
  // a fixed grid would float away from its button: any scroll closes it
  window.addEventListener('scroll', (e) => { for (const p of [..._open]) if (!p.grid.contains(e.target)) p.close(); }, true);
}

function _iconHtml(iconFor, value, text) {
  const svg = iconFor(value);
  return svg || `<span style="font-size:10px; padding:0 4px;">${text}</span>`;
}

export function refreshIconSelect(select) {
  const m = select && MOUNTED.get(select);
  if (!m) return;
  const opt = select.options[select.selectedIndex];
  m.button.innerHTML = _iconHtml(m.iconFor, select.value, opt ? opt.textContent : '');
  // the chip shows the pick at the CHIP size (a tile icon is drawn for the grid's bigger tiles; measured live, a 72 px
  // icon overflowed the 40 px chip and covered the row's label)
  const svg = m.button.querySelector('svg');
  if (svg) { svg.setAttribute('width', PICKER_TILE.chipPx - 6); svg.setAttribute('height', PICKER_TILE.chipPx - 6); }
  m.button.title = `${m.label}: ${opt ? opt.textContent : ''}`;
  if (m.name) m.name.textContent = opt ? opt.textContent : '';
  if (m.inline && m.inline()) m.showInline(); // the tiles shown in place follow too (options re-read, the pick outlined)
}

/** A pick of `value` in a mounted picker, as its grid's tile does it: the select takes the value and dispatches 'change'
 *  (not for the current one unless the picker was mounted with pickSame), then the chip follows. Returns whether it picked. */
export function pickIconSelect(select, value) {
  const m = select && MOUNTED.get(select);
  if (!m) return false;
  if (select.value === value && !m.pickSame) return false;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  refreshIconSelect(select);
  return true;
}
/** Is `select` one of these pickers? */
export const isIconSelect = (select) => !!select && MOUNTED.has(select);
/** A mounted picker's options as its grid shows them: { value, label, svg } (svg: its icon markup, or null). */
export function iconSelectOptions(select) {
  const m = select && MOUNTED.get(select);
  if (!m) return [];
  return [...select.options].map((o) => { let svg = null; try { svg = m.iconFor(o.value) || null; } catch (_) { svg = null; } return { value: o.value, label: o.textContent.replace(/\s+/g, ' ').trim(), svg }; });
}

/** Below this viewport width a picker declared with { phone, desktop } columns uses its phone count. */
export const PHONE_MAX_PX = 600;
/** Fred (2026-10-11, the redesign): every picker's grid -- bigger tiles than the first 40 px (the frame preset list may
 *  double with corner variants; the corner, the motif and a template's shape must read), 3 columns on a phone, 4 on a
 *  desktop. Board > Frame's template, the editor Frame tab's, the sidebar Brick rows: all read this. */
export const PICKER_TILE = Object.freeze({ tilePx: 80, columns: Object.freeze({ phone: 3, desktop: 4 }), chipPx: 40 });
/** The pickers that can show IN PLACE (wrap -> setter): easy mode's sheet shows a picker's options as big tiles there. */
const INLINE = new WeakMap();
const _escText = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// z-index:auto -- the pop-up's z-index:10001 still counts on a static grid that is a FLEX item (its wrap is display:flex): the
// tiles painted over the sheet's sticky tabs and title when the sheet scrolled (Easy, Frame card, 2026-12-26)
const _inlineGridCss = (tilePx) => ` display:grid; position:static; z-index:auto; grid-template-columns:repeat(auto-fill, minmax(${tilePx}px, 1fr));`
  + ' width:100%; max-height:none; overflow:visible; box-shadow:none; border:none; background:transparent; padding:0; gap:6px; flex:1 1 100%;';
/** Shows a mounted picker (its .icon-select wrap) in place as tiles (`on`), or back to its chip + pop-up. A MENU grid never
 *  shows in place (false). Writes nothing: a tile's pick is the picker's own. */
export function setIconPickerInline(wrap, on) {
  const set = wrap && INLINE.get(wrap);
  return set ? set(on) : false;
}
export const isIconPickerInline = (wrap) => !!wrap && wrap.classList.contains('icon-select-inline');
export function mountIconSelect(select, { iconFor, label = '', optionId = null, pickSame = false, tilePx = PICKER_TILE.tilePx, columns = PICKER_TILE.columns }) {
  if (!select || MOUNTED.has(select)) return null;
  const wrap = document.createElement('div');
  wrap.className = 'icon-select';
  wrap.style.cssText = 'position:relative; display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px;';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cad-btn icon-select-button';
  button.style.cssText = `display:flex; align-items:center; justify-content:center; min-width:${PICKER_TILE.chipPx}px; height:${PICKER_TILE.chipPx}px; padding:2px; overflow:hidden;`;
  const grid = document.createElement('div');
  grid.className = 'icon-select-grid';
  grid.setAttribute('role', 'listbox');
  // position:fixed, placed under the button on open: the sidebar's picker sits in a .cad-nested-input
  // (overflow:hidden), which CLIPPED an absolutely positioned grid -- the list was invisible there (turn 207)
  grid.style.cssText = 'display:none; position:fixed; z-index:10001; background:#fff; border:1px solid #ccc;'
    + ' border-radius:4px; padding:4px; box-shadow:0 2px 8px rgba(0,0,0,0.15); gap:4px;'
    + ' width:max-content;'; // 4 x 40 px fits the 236 px side panels (measured live: 5 auto columns overflowed it)
  const name = document.createElement('span');
  name.className = 'icon-select-name';
  name.style.cssText = 'flex:1 1 110px; min-width:0; font-size:12px; opacity:0.85;'; // wraps under the chip when narrow
  wrap.append(button, name, grid);
  if (select.id) wrap.dataset.for = select.id; // the select this picker shows (main/easy-mode.js controlKey)
  select.style.display = 'none';
  // a select inside a .cad-nested-input (the sidebar's: a 24 px box, overflow hidden) would clip the 40 px
  // button -- the dropdown goes AFTER that box, which hides with its select (turn 207)
  const host = select.closest('.cad-nested-input') || select;
  if (host !== select) { wrap.style.marginBottom = host.style.marginBottom; host.style.display = 'none'; }
  host.insertAdjacentElement('afterend', wrap);
  let inline = false; // shown IN PLACE as tiles (setIconPickerInline: easy mode's sheet), not as the chip's pop-up
  const popupCss = grid.style.cssText;
  const entry = { wrap, grid, close: () => { if (inline) return; _hideGrid(grid); _open.delete(entry); } };
  const close = entry.close;
  const build = () => {
    grid.innerHTML = '';
    for (const opt of select.options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cad-btn icon-select-option';
      b.dataset.value = opt.value;
      if (optionId) b.id = optionId(opt.value);
      b.title = opt.textContent; // icons only; the NAME is the tooltip
      b.setAttribute('role', 'option');
      b.setAttribute('aria-label', opt.textContent);
      b.style.cssText = `display:flex; align-items:center; justify-content:center; width:${tilePx}px; min-width:0; height:${tilePx}px; padding:2px; box-sizing:border-box;`;
      b.innerHTML = _iconHtml(iconFor, opt.value, opt.textContent);
      if (inline) b.insertAdjacentHTML('beforeend', `<span class="icon-select-caption">${_escText(opt.textContent)}</span>`);
      b.addEventListener('click', () => { close(); pickIconSelect(select, opt.value); });
      grid.appendChild(b);
    }
  };
  const outline = () => { for (const b of grid.children) b.style.outline = b.dataset.value === select.value ? '2px solid #0078d4' : ''; };
  const open = () => {
    if (!optionId) build(); // a kept grid (optionId) is built once, at mount
    outline();
    _placeGrid(grid, button, tilePx, columns);
    _open.add(entry);
  };
  const showInline = () => { build(); outline(); grid.style.cssText = popupCss + _inlineGridCss(tilePx); };
  MOUNTED.set(select, { button, iconFor, label, name, pickSame, inline: () => inline, showInline });
  INLINE.set(wrap, (on) => {
    inline = !!on;
    wrap.classList.toggle('icon-select-inline', inline);
    if (inline) { _open.delete(entry); _hideGrid(grid); showInline(); } else { _hideGrid(grid); grid.style.cssText = popupCss; build(); }
    return true;
  });
  button.addEventListener('click', () => (grid.style.display === 'none' ? open() : close()));
  _wireGlobal();
  if (optionId) build();
  refreshIconSelect(select);
  return wrap;
}

/** THE TOP LAYER (the Popover API: Chrome 114+, Safari / iPadOS 17+, Firefox 125+): an open grid is shown there, drawn above
 *  the whole page, where no ancestor can clip it. Fred's iPad (2026-12-26, landscape 1180x682, Chrome = WebKit, the sidebar a
 *  260 px scroller): every Brick card picker's grid (4 x 80 px tiles, 357 px wide) was cut at the sidebar's right edge --
 *  WebKit clips a position:fixed grid to its scrolling ancestor, so the right-hand columns could not be seen or tapped.
 *  The grid stays where it is in the page (its ids, its click handlers, the 'click outside' test, the CSS that styles it):
 *  only its drawing moves. Returns whether it is shown there; without the API the grid stays a fixed box (_visibleBounds). */
function _showOnTop(grid) {
  if (typeof grid.showPopover !== 'function' || !grid.isConnected) return false;
  try {
    if (!grid.hasAttribute('popover')) grid.setAttribute('popover', 'manual'); // manual: the picker's own listeners close it
    if (!_isOnTop(grid)) grid.showPopover();
  } catch (_) { return false; }
  // a popover's UA box is centred (inset 0, margin auto): the grid is placed by its own top / left
  Object.assign(grid.style, { right: 'auto', bottom: 'auto', margin: '0' });
  return true;
}
function _isOnTop(grid) { try { return grid.matches(':popover-open'); } catch (_) { return false; } }
/** Closes a picker's grid: hidden, and out of the top layer. */
function _hideGrid(grid) {
  grid.style.display = 'none';
  if (_isOnTop(grid)) { try { grid.hidePopover(); } catch (_) { /* already hidden */ } }
}

/** The area a chip's fixed grid can be SEEN in: the viewport cut down to every scrolling ancestor's box (overflow auto /
 *  scroll). Fred's iPad (2026-12-26, Chrome = WebKit, portrait): the settings sheet under the 3D view is such a scroller,
 *  and WebKit clips a position:fixed grid to it -- the frame shape grid opened above its chip by the WINDOW's room, its
 *  top row hidden behind the 3D view and untappable. Non-scrolling overflow:hidden boxes (the sidebar's .cad-nested-input,
 *  turn 207) do not clip a fixed grid, so they do not count. */
function _visibleBounds(el) {
  const b = { left: 0, top: 0, right: window.innerWidth || 1024, bottom: window.innerHeight || 800 };
  for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (!/(auto|scroll|overlay)/.test(`${cs.overflowX} ${cs.overflowY} ${cs.overflow}`)) continue;
    const r = e.getBoundingClientRect();
    b.left = Math.max(b.left, r.left); b.top = Math.max(b.top, r.top);
    b.right = Math.min(b.right, r.right); b.bottom = Math.min(b.bottom, r.bottom);
  }
  return b;
}

/** Shows a picker's grid under its chip: the declared tile size and column count (phone / desktop), kept inside the
 *  area it can be seen in -- the window when it is shown in the top layer (_showOnTop), else _visibleBounds; a long list
 *  (the wood frame's templates) scrolls inside the room beside the chip. */
function _placeGrid(grid, button, tilePx, columns, menu = false) {
  const cols = typeof columns === 'number' ? columns : ((window.innerWidth || 1024) < PHONE_MAX_PX ? columns.phone : columns.desktop);
  grid.style.gridTemplateColumns = menu ? 'max-content' : `repeat(${cols}, ${tilePx}px)`;
  grid.style.display = 'grid';
  grid.style.width = 'max-content'; // (a scrollbar's widening, below, is per open)
  const onTop = _showOnTop(grid);
  const r = button.getBoundingClientRect();
  const B = onTop ? { left: 0, top: 0, right: window.innerWidth || 1024, bottom: window.innerHeight || 800 } : _visibleBounds(button);
  // a chip low in the window (the sidebar's '+ Add feature' under a long Surface tab, measured 2026-12-26: its grid ran
  // 84 px past a 900 px window and the Pixel tile could not be tapped) opens its grid ABOVE it when the grid does not fit
  // below and the room above is larger; otherwise under it, as before. The rooms are measured inside the visible area
  const below = B.bottom - r.bottom - 8, above = r.top - B.top - 8;
  grid.style.maxHeight = '';
  const h = grid.getBoundingClientRect().height;
  if (h > below && above > below) {
    grid.style.maxHeight = `${above}px`;
    grid.style.top = `${r.top - grid.getBoundingClientRect().height}px`; // its height now max-height-capped
  } else {
    grid.style.top = `${r.bottom}px`;
    grid.style.maxHeight = `${Math.max(120, below)}px`;
  }
  // up / down only: overflow-y auto alone computes overflow-x to auto too, and a mouse's classic scrollbar (Chrome adds
  // its width to the max-content box a layout late) left a sideways scrollbar under the last row (measured, desktop
  // 1400x900). An engine that keeps the bar inside the box gets the grid widened by what overflows; a touch screen's
  // overlay scrollbar is 0 wide
  grid.style.overflowY = 'auto';
  grid.style.overflowX = 'hidden';
  const over = grid.scrollWidth - grid.clientWidth;
  if (over > 0) grid.style.width = `${parseFloat(getComputedStyle(grid).width) + over}px`; // its used width, own box-sizing
  // across: inside the visible area when the grid fits its width; a grid wider than a narrow side panel keeps the
  // window's width (its fixed position lets it out of the panel, turn 207; the top layer, of any panel)
  const w = grid.getBoundingClientRect().width;
  const [minX, maxX] = w + 8 <= B.right - B.left ? [B.left + 4, B.right - w - 4] : [4, (window.innerWidth || r.left + w) - w - 4];
  grid.style.left = `${Math.max(minX, Math.min(r.left, maxX))}px`;
}

/** Fred (the editor's Brick tabs on a phone): THE same picker over a container of EXISTING option buttons -- the Brick
 *  frame presets, the band patterns, the accents, the Wall patterns, the Brush presets. Their renderers keep building their
 *  buttons (ids, click handlers, the sync code's active / disabled state, the matrix and the tests all address them); this
 *  turns the container into the picker's grid: one chip showing the ACTIVE option (its icon -- or its text -- and its
 *  name), tapped open to the grid at PICKER_TILE's size. The chip follows the active option on its own (a
 *  MutationObserver), so no renderer or sync function changes. Mounted once per container element. */
const MOUNTED_GRIDS = new WeakMap();
/** The live grids' observers: a renderer that rebuilds its rows (the band patterns, on every lay) leaves old grids
 *  behind -- each mount disconnects the ones that left the page (measured: unbounded, they ran a test worker out of
 *  memory after ~40 panel re-inits). */
const _gridObservers = new Map(); // grid -> MutationObserver
function _sweepGridObservers() {
  for (const [g, o] of _gridObservers) if (!g.isConnected) { o.disconnect(); _gridObservers.delete(g); }
}
/** Is `grid` the option container of an icon grid picker (mountIconGrid)? */
export const isIconGrid = (grid) => !!grid && MOUNTED_GRIDS.has(grid);
/** A grid's MENU form (owner 2026-12-23, the editor list's + "a hover menu with the features to choose"): `menu` = one
 *  column of rows (icon + label), not tiles; `hover` = { openMs, closeMs }: on a mouse (hover + fine pointer) it opens after
 *  `openMs` over the chip and closes `closeMs` after the pointer left both the chip and the menu (a click opens it too; a
 *  finger taps it open). Every grid: Enter / Space on the chip opens it (the first option focused), the arrows move, Escape
 *  closes it back to the chip. */
export const PICKER_HOVER_QUERY = '(hover: hover) and (pointer: fine)';
export function mountIconGrid(grid, { label = '', tilePx = PICKER_TILE.tilePx, columns = PICKER_TILE.columns, optionSelector = 'button', ids = {}, preferActive = null, nameOf = null, menu = false, hover = null } = {}) {
  if (!grid || !grid.parentNode) return null;
  // mounted already (a renderer re-filled it): refresh now -- the chip, the tiles, the headings' span -- not a tick later
  if (MOUNTED_GRIDS.has(grid)) { const m = MOUNTED_GRIDS.get(grid); m.refresh(); return m.wrap; }
  _sweepGridObservers();
  const wrap = document.createElement('div');
  wrap.className = 'icon-select icon-grid-picker';
  wrap.style.cssText = 'position:relative; display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px;';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cad-btn icon-select-button';
  button.style.cssText = `display:flex; align-items:center; justify-content:center; min-width:${PICKER_TILE.chipPx}px; height:${PICKER_TILE.chipPx}px; padding:2px; overflow:hidden; font-size:11px;`;
  const name = document.createElement('span');
  name.className = 'icon-select-name';
  name.style.cssText = 'flex:1 1 110px; min-width:0; font-size:12px; opacity:0.85;';
  // ids: { wrap, chip, name } -- a picker's declared ids, for its callers / tests / matrix rows. preferActive: a selector
  // whose ACTIVE option the chip shows first when two are active (a saved pattern is active with its bond)
  if (ids.wrap) wrap.id = ids.wrap;
  if (ids.chip) button.id = ids.chip;
  if (ids.name) name.id = ids.name;
  grid.parentNode.insertBefore(wrap, grid);
  wrap.append(button, name, grid);
  grid.classList.add('icon-select-grid');
  grid.setAttribute('role', 'listbox');
  Object.assign(grid.style, { display: 'none', position: 'fixed', zIndex: '10001', background: '#fff', border: '1px solid #ccc',
    borderRadius: '4px', padding: '4px', boxShadow: '0 2px 8px rgba(0,0,0,0.15)', gap: '4px', width: 'max-content', flexWrap: '' });
  const opts = () => [...grid.querySelectorAll(optionSelector)];
  const fitSvg = (host, px) => { const svg = host.querySelector('svg'); if (svg) { svg.setAttribute('width', px); svg.setAttribute('height', px); svg.style.maxWidth = '100%'; } };
  let syncing = false;
  const refresh = () => {
    if (syncing) return;
    syncing = true;
    try {
      if (!menu) for (const o of opts()) {
        Object.assign(o.style, { width: `${tilePx}px`, minWidth: '0', height: `${tilePx}px`, padding: '2px', whiteSpace: 'normal', lineHeight: '1.2' });
        fitSvg(o, tilePx - 8);
      }
      for (const h of grid.children) if (!h.matches(optionSelector)) h.style.gridColumn = '1 / -1'; // a family heading spans the row
      const active = opts().filter((o) => o.classList.contains('active'));
      const cur = (preferActive && active.find((o) => o.matches(preferActive))) || active[0];
      // nameOf: a picker's declared name for an option (default: its aria-label / title / text)
      const text = cur ? ((nameOf && nameOf(cur)) || cur.getAttribute('aria-label') || cur.title || cur.textContent.trim()) : '';
      button.innerHTML = cur ? cur.innerHTML : label;
      fitSvg(button, PICKER_TILE.chipPx - 6);
      button.title = `${label}: ${text}`;
      name.textContent = text;
      button.disabled = opts().length > 0 && opts().every((o) => o.disabled);
    } finally { syncing = false; }
  };
  if (menu) { grid.classList.add('icon-grid-menu'); grid.setAttribute('role', 'menu'); for (const o of opts()) o.setAttribute('role', 'menuitem'); }
  const isOpen = () => grid.style.display !== 'none';
  let hoverOpened = false, openT = 0, closeT = 0, inline = false;
  const entry = { wrap, grid, close: () => { if (inline) return; clearTimeout(openT); clearTimeout(closeT); hoverOpened = false; _hideGrid(grid); _open.delete(entry); button.setAttribute('aria-expanded', 'false'); } };
  const open = () => {
    for (const o of opts()) o.style.outline = o.classList.contains('active') ? '2px solid #0078d4' : '';
    _placeGrid(grid, button, tilePx, menu ? 1 : columns, menu);
    _open.add(entry);
    button.setAttribute('aria-expanded', 'true');
  };
  button.setAttribute('aria-haspopup', menu ? 'menu' : 'listbox');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', (e) => {
    // a click on a menu the pointer's hover already opened keeps it open (the click confirms, never toggles it shut)
    if (isOpen()) { if (hoverOpened) { hoverOpened = false; return; } entry.close(); return; }
    open();
    if (e.detail === 0) opts().find((o) => !o.disabled)?.focus(); // Enter / Space: into the options
  });
  if (hover) {
    const canHover = () => { try { return typeof matchMedia === 'function' && matchMedia(PICKER_HOVER_QUERY).matches; } catch (_) { return false; } };
    wrap.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || !canHover()) return;
      clearTimeout(closeT);
      if (!isOpen()) openT = setTimeout(() => { if (!isOpen() && !button.disabled) { open(); hoverOpened = true; } }, hover.openMs);
    });
    wrap.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(openT);
      if (isOpen()) closeT = setTimeout(() => entry.close(), hover.closeMs);
    });
  }
  wrap.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    const list = opts().filter((o) => !o.disabled), at = list.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step && list.length) { e.preventDefault(); list[(at + step + list.length) % list.length].focus(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); entry.close(); button.focus(); }
  });
  // a pick (the option's own handler runs first, its sync marks the new active option) shows on the chip at once and
  // closes the grid; the name opens the grid like the chip
  grid.addEventListener('click', (e) => { if (e.target.closest && e.target.closest(optionSelector)) { refresh(); entry.close(); } });
  name.addEventListener('click', () => button.click());
  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver(refresh);
    obs.observe(grid, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled'] });
    _gridObservers.set(grid, obs);
  }
  _wireGlobal();
  refresh();
  MOUNTED_GRIDS.set(grid, { wrap, refresh });
  if (!menu) {
    const popupCss = grid.style.cssText;
    INLINE.set(wrap, (on) => {
      inline = !!on;
      wrap.classList.toggle('icon-select-inline', inline);
      if (inline) { _open.delete(entry); _hideGrid(grid); grid.style.cssText = popupCss + _inlineGridCss(tilePx); refresh(); for (const o of opts()) o.style.outline = o.classList.contains('active') ? '2px solid #0078d4' : ''; }
      else { _hideGrid(grid); grid.style.cssText = popupCss; }
      return true;
    });
  }
  return wrap;
}
