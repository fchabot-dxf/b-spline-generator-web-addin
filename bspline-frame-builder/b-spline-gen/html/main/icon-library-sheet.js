/**
 * main/icon-library-sheet.js -- the Pixel ICON LIBRARY (Fred 2026-12-29: "In Pixel, is there an icon library we can add directly,
 * with a search, like the STL one?"; then "In the library we should be able to search them together"). A FULL-SCREEN sheet modelled
 * on the Mesh library's (main/stl-library-sheet.js: the same dialog classes, header + close, search row, status line, a grid of
 * PICKER_TILE tiles, "More results" + endless scroll, the credit footer): ONE search box over every source at once, the tabs
 * (core/icon-library.js ICON_FILTERS: All · Noto · Fluent, editor/tab-strip.js) only filter it. In All each card wears its source's
 * badge. A tap on a card closes the sheet and hands it to `onPick` (openPixelIconLibrary: main/height-panel.js placeHeightIcon,
 * into the selected Pixel feature). The search index loads when the sheet first opens (core/icon-library.js loadEmojiIndex) and
 * answers instantly after that; a picture that can't load (offline, a source not reachable) shows "no picture" on its card and
 * one line names the source -- it never blocks the others. Nothing here touches the board.
 */
import { ICON_FILTERS, ICON_ALL, ICON_SOURCES, ICON_NAMES_CREDIT, loadEmojiIndex, searchIcons, iconSrc } from '../core/icon-library.js';
import { PICKER_TILE } from './icon-select.js';
import { renderTabStrip } from '../editor/tab-strip.js';
import { notoEmojify } from '../core/noto-emoji.js';

/** Cards shown per page (more on "More results" / scrolling to the end). */
export const ICON_PAGE = 60;
/** The sheet's title. */
export const ICON_LIBRARY_TITLE = 'Icon library';

const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'style') e.style.cssText = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};
const noPicture = () => { const d = el('div', { class: 'stl-lib-thumb stl-lib-nopic icon-lib-thumb', role: 'img', 'aria-label': 'no picture' }, [el('span', { class: 'stl-lib-nopic-icon', text: '🖼' }), el('span', { text: 'no picture' })]); notoEmojify(d); return d; };
const fmt = (n) => Number(n).toLocaleString('en-US');

/**
 * Open the sheet. `fetchImpl`: the index's fetch (default the page's); `onPick(card)` gets { row, source, url } after the sheet
 * closed; `filter`: the tab it opens on (default All); `query`: words already typed. Returns { overlay, close, ready, search, setFilter }
 * (`ready`: resolves once the index answered, or failed).
 */
export function openIconLibrarySheet({ fetchImpl, onPick, filter = ICON_ALL.id, query = '' } = {}) {
  let closed = false;
  const overlay = el('div', { class: 'cad-modal-overlay stl-lib-overlay icon-lib-overlay', id: 'iconLibOverlay', style: 'display:flex;' });
  const win = el('div', { class: 'cad-modal-window stl-lib-window icon-lib-window', role: 'dialog', 'aria-label': ICON_LIBRARY_TITLE });
  const closeBtn = el('button', { type: 'button', id: 'iconLibClose', class: 'cad-btn cad-btn-secondary stl-lib-close', 'aria-label': 'Close', title: 'Close', text: '✕' });
  const header = el('div', { class: 'cad-modal-header stl-lib-header' }, [el('span', { text: ICON_LIBRARY_TITLE }), closeBtn]);
  const tabs = el('div', { id: 'iconLibTabs', class: 'icon-lib-tabs' });
  const input = el('input', { type: 'search', id: 'iconLibQuery', class: 'stl-lib-query', placeholder: 'Search: cat, heart, star…', 'aria-label': 'Search the icons', autocomplete: 'off' });
  input.value = query;
  const statusEl = el('div', { id: 'iconLibStatus', class: 'photo-layer-note stl-lib-status', role: 'status' });
  const notesEl = el('div', { id: 'iconLibNotes', class: 'photo-layer-note stl-lib-notes', role: 'status' });
  notesEl.hidden = true;
  const grid = el('div', { id: 'iconLibGrid', class: 'icon-lib-grid', role: 'list', style: `grid-template-columns: repeat(auto-fill, minmax(${PICKER_TILE.tilePx}px, 1fr));` });
  const sentinel = el('div', { class: 'stl-lib-sentinel', 'aria-hidden': 'true' });
  const more = el('button', { type: 'button', id: 'iconLibMore', class: 'cad-btn cad-btn-secondary stl-lib-more', text: 'More results' });
  more.hidden = true;
  const body = el('div', { class: 'cad-modal-body stl-lib-body icon-lib-body' }, [
    tabs, el('div', { class: 'stl-lib-search' }, [input]), statusEl, notesEl,
    el('div', { class: 'stl-lib-results icon-lib-results' }, [grid, sentinel, more]),
  ]);
  const footer = el('div', { id: 'iconLibCredit', class: 'cad-modal-footer stl-lib-credit icon-lib-credit' });
  win.append(header, body, footer);
  overlay.appendChild(win);
  document.body.appendChild(overlay);

  const st = { filter: ICON_FILTERS.some((f) => f.id === filter) ? filter : ICON_ALL.id, rows: null, cards: [], shown: 0, failed: new Set() };
  const syncTabs = renderTabStrip(tabs, ICON_FILTERS, (id) => setFilter(id), { idPrefix: 'iconLibTab_' });
  const sources = () => (st.filter === ICON_ALL.id ? ICON_SOURCES : ICON_SOURCES.filter((s) => s.id === st.filter));
  const setStatus = (text, isError = false) => { statusEl.textContent = text; statusEl.classList.toggle('stl-error', !!isError); };
  const setNotes = () => {
    const lines = [...st.failed].filter((id) => sources().some((s) => s.id === id)).map((id) => `${ICON_SOURCES.find((s) => s.id === id).label} pictures unavailable (offline, or not reachable).`);
    notesEl.textContent = '';
    for (const l of lines) notesEl.appendChild(el('div', { text: l }));
    notesEl.hidden = !lines.length;
  };
  const paintFooter = () => { footer.textContent = [...sources().map((s) => s.credit), ICON_NAMES_CREDIT].join(' '); };

  function cardEl(card) {
    const url = iconSrc(card);
    const label = `${card.row.name} (${card.source.label})`;
    const b = el('button', { type: 'button', class: 'stl-lib-tile icon-lib-tile', role: 'listitem', 'data-source': card.source.id, 'data-emoji': card.row.emoji, title: label, 'aria-label': label });
    const img = el('img', { class: 'stl-lib-thumb icon-lib-thumb', loading: 'lazy', src: url, alt: '', draggable: 'false' });
    img.addEventListener('error', () => {
      img.replaceWith(noPicture());
      b.disabled = true;
      if (!st.failed.has(card.source.id)) { st.failed.add(card.source.id); setNotes(); }
    }, { once: true });
    b.appendChild(img);
    b.appendChild(el('span', { class: 'stl-lib-title icon-lib-name', text: card.row.name }));
    if (st.filter === ICON_ALL.id) b.appendChild(el('span', { class: 'stl-lib-meta' }, [el('span', { class: 'stl-lib-badge icon-lib-badge', text: card.source.label })]));
    b.addEventListener('click', () => { close(); if (typeof onPick === 'function') onPick({ ...card, url }); });
    return b;
  }
  const showCount = () => {
    const n = st.cards.length;
    setStatus(n ? `${fmt(st.shown)} of ${fmt(n)} icon${n === 1 ? '' : 's'}` : (input.value.trim() ? `No icons for "${input.value.trim()}"` : 'No icons'));
    more.hidden = st.shown >= n;
  };
  function showMore() {
    const next = st.cards.slice(st.shown, st.shown + ICON_PAGE);
    for (const c of next) grid.appendChild(cardEl(c));
    st.shown += next.length;
    showCount();
  }
  /** The cards for the box's words under the tab: the grid restarts (the order is stable, core/icon-library.js searchIcons). */
  function search(q = input.value) {
    if (!st.rows) return [];
    st.cards = searchIcons(st.rows, q, st.filter);
    st.shown = 0;
    grid.textContent = '';
    showMore();
    return st.cards;
  }
  function setFilter(id) {
    if (!ICON_FILTERS.some((f) => f.id === id)) return;
    st.filter = id;
    syncTabs(id);
    paintFooter();
    setNotes();
    search();
  }
  let observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting) && !more.hidden) showMore(); }, { root: null });
    observer.observe(sentinel);
  }
  more.addEventListener('click', showMore);
  input.addEventListener('input', () => search());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });

  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  function close() {
    if (closed) return;
    closed = true;
    if (observer) observer.disconnect();
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  }
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);

  syncTabs(st.filter);
  paintFooter();
  setStatus('Loading the icon list…');
  const ready = loadEmojiIndex(fetchImpl).then((rows) => {
    if (closed) return;
    st.rows = rows;
    search();
  }, (e) => {
    if (closed) return;
    setStatus(`${e && e.message ? e.message : e} Check the connection, then open the library again.`, true);
  });
  try { input.focus({ preventScroll: true }); } catch (_) { /* no focus */ }
  return { overlay, close, ready, search, setFilter };
}

/** What a placed icon's layer keeps of where it came from (`layer.iconSource`): the library, the emoji's code points (lowercase
 *  hex joined by '_', FE0F dropped: the Noto file rule), its picture's URL and its CLDR name. */
export function iconSourceOf(card) {
  const id = [...card.row.emoji].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xfe0f).map((cp) => cp.toString(16).padStart(4, '0')).join('_');
  return { library: card.source.id, id, url: card.url, name: card.row.name };
}

/** The Pixel tools' Icon library (main/height-panel.js HEIGHT_TOOL_OPENS, the layer rows' 'Add an icon' entry): the sheet, then the
 *  picked icon placed into the selected Pixel feature (placeHeightIcon: about 1 in, centred, ONE undo step). */
export function openPixelIconLibrary(opts = {}) {
  return openIconLibrarySheet({
    ...opts,
    onPick: async (card) => {
      const { placeHeightIcon } = await import('./height-panel.js');
      return placeHeightIcon({ url: card.url, name: `${card.row.emoji} ${card.row.name} (${card.source.label})`, source: iconSourceOf(card) });
    },
  });
}
