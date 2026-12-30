/**
 * main/icon-library-sheet.js -- the Pixel ICON LIBRARY (Fred 2026-12-29: "In Pixel, is there an icon library we can add directly,
 * with a search, like the STL one?"; then "In the library we should be able to search them together"). A FULL-SCREEN sheet modelled
 * on the Mesh library's (main/stl-library-sheet.js: the same dialog classes, header + close, search row, status line, a grid of
 * PICKER_TILE tiles, "More results" + endless scroll, the credit footer): ONE search box over every source at once, the tabs
 * (core/icon-library.js ICON_FILTERS: All · Noto · Fluent, editor/tab-strip.js) only filter it. In All each card wears its source's
 * badge. A tap on a card closes the sheet and hands it to `onPick` (openPixelIconLibrary: main/height-panel.js placeHeightIcon,
 * into the selected Pixel feature). The search index loads when the sheet first opens (core/icon-library.js loadEmojiIndex) and
 * answers instantly after that; the ONLINE sources (core/icon-library.js ONLINE_SOURCES: Openverse) fill in after the local cards as
 * they answer (debounced, each with its own line: searching / limit reached / unavailable), so the cards never jump while typing. A
 * picture that can't load shows "no picture" on its card and one line names the source -- it never blocks the others. An online card
 * shows its licence and creator. An online source that declares `kinds` (Openverse: All | Drawings | Photos, core/icon-library.js
 * OPENVERSE_KINDS) gets its own small strip under the tabs while it is searched; a tap asks it again for that kind (the local cards
 * stay). A photo's card shows the source's thumbnail, the full picture when that can't load. Nothing here touches the board.
 */
import { ICON_FILTERS, ICON_ALL, ICON_SOURCES, ONLINE_SOURCES, ICON_NAMES_CREDIT, loadEmojiIndex, searchIcons, iconSrc, licenceText, SourceLimitError } from '../core/icon-library.js';
import { PICKER_TILE } from './icon-select.js';
import { renderTabStrip } from '../editor/tab-strip.js';
import { notoEmojify } from '../core/noto-emoji.js';

/** Cards shown per page (more on "More results" / scrolling to the end). */
export const ICON_PAGE = 60;
/** The online sources are asked this long after the last keystroke (Enter asks at once): typing "cat" sends one search, not three. */
export const ONLINE_DEBOUNCE_MS = 600;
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
  // the online source's own kinds (Openverse: All | Drawings | Photos), shown while that source is searched
  const kindSource = ONLINE_SOURCES.find((x) => Array.isArray(x.kinds) && x.kinds.length) || null;
  const kindTabs = el('div', { id: 'iconLibKinds', class: 'icon-lib-kinds' });
  const kindRow = el('div', { class: 'icon-lib-kind-row' }, kindSource ? [el('span', { class: 'icon-lib-kind-label', text: `${kindSource.label}:` }), kindTabs] : []);
  kindRow.hidden = true;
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
    tabs, el('div', { class: 'stl-lib-search' }, [input]), kindRow, statusEl, notesEl,
    el('div', { class: 'stl-lib-results icon-lib-results' }, [grid, sentinel, more]),
  ]);
  const footer = el('div', { id: 'iconLibCredit', class: 'cad-modal-footer stl-lib-credit icon-lib-credit' });
  win.append(header, body, footer);
  overlay.appendChild(win);
  document.body.appendChild(overlay);

  const st = { filter: ICON_FILTERS.some((f) => f.id === filter) ? filter : ICON_ALL.id, rows: null, local: [], online: new Map(), onlineState: new Map(),
    cards: [], shown: 0, limit: ICON_PAGE, failed: new Set(), seq: 0, timer: 0, kind: kindSource ? kindSource.kindDefault : null };
  const doFetch = fetchImpl || ((...a) => globalThis.fetch(...a));
  const syncTabs = renderTabStrip(tabs, ICON_FILTERS, (id) => setFilter(id), { idPrefix: 'iconLibTab_' });
  const sources = () => (st.filter === ICON_ALL.id ? ICON_SOURCES : ICON_SOURCES.filter((s) => s.id === st.filter));
  const syncKinds = kindSource ? renderTabStrip(kindTabs, kindSource.kinds, (id) => setKind(id), { idPrefix: 'iconLibKind_' }) : () => {};
  const showKinds = () => { kindRow.hidden = !kindSource || !sources().includes(kindSource); };
  const setStatus = (text, isError = false) => { statusEl.textContent = text; statusEl.classList.toggle('stl-error', !!isError); };
  const setNotes = () => {
    const shownSources = sources();
    const lines = [];
    for (const src of shownSources.filter((x) => x.online)) {
      const state = st.onlineState.get(src.id);
      if (state === 'loading') lines.push(`${src.label}: searching…`);
      else if (state === 'limit') lines.push(src.limitLine);
      else if (state === 'fail') lines.push(src.failLine);
    }
    for (const id of st.failed) if (shownSources.some((x) => x.id === id)) lines.push(`${ICON_SOURCES.find((x) => x.id === id).label} pictures unavailable (offline, or not reachable).`);
    notesEl.textContent = '';
    for (const l of lines) notesEl.appendChild(el('div', { text: l }));
    notesEl.hidden = !lines.length;
  };
  const paintFooter = () => { footer.textContent = [...sources().map((s) => s.credit), ICON_NAMES_CREDIT].join(' '); };

  function cardEl(card) {
    const url = iconSrc(card);
    const label = `${card.row.name} (${card.source.label})`;
    const c = card.credit;
    const b = el('button', { type: 'button', class: 'stl-lib-tile icon-lib-tile', role: 'listitem', 'data-source': card.source.id, 'data-emoji': card.row.emoji || '',
      ...(card.row.id ? { 'data-id': String(card.row.id) } : {}), ...(card.kind ? { 'data-kind': card.kind } : {}),
      title: c ? `${label}: ${c.attribution || licenceText(c.licence, c.licenceVersion)}` : label, 'aria-label': label });
    // a photo shows its source's thumbnail; if that can't load, the picture itself; then "no picture"
    const img = el('img', { class: 'stl-lib-thumb icon-lib-thumb', loading: 'lazy', src: card.thumb || url, alt: '', draggable: 'false' });
    const onError = () => {
      if (card.thumb && img.getAttribute('src') === card.thumb && url) { img.setAttribute('src', url); return; }
      img.removeEventListener('error', onError);
      img.replaceWith(noPicture());
      b.disabled = true;
      if (!st.failed.has(card.source.id)) { st.failed.add(card.source.id); setNotes(); }
    };
    img.addEventListener('error', onError);
    b.appendChild(img);
    b.appendChild(el('span', { class: 'stl-lib-title icon-lib-name', text: card.row.name }));
    // the source's badge in All; an online card its licence (always) and its creator
    const badge = st.filter === ICON_ALL.id ? el('span', { class: 'stl-lib-badge icon-lib-badge', text: card.source.label }) : null;
    const lic = c ? el('span', { class: 'icon-lib-licence', text: licenceText(c.licence, c.licenceVersion) }) : null;
    if (badge || lic) b.appendChild(el('span', { class: 'stl-lib-meta' }, [badge, lic]));
    if (c && c.creator) b.appendChild(el('span', { class: 'icon-lib-creator', text: `by ${c.creator}` }));
    b.addEventListener('click', () => { close(); if (typeof onPick === 'function') onPick({ ...card, url }); });
    return b;
  }
  const showCount = () => {
    const n = st.cards.length;
    setStatus(n ? `${fmt(st.shown)} of ${fmt(n)} icon${n === 1 ? '' : 's'}` : (input.value.trim() ? `No icons for "${input.value.trim()}"` : 'No icons'));
    more.hidden = st.shown >= n;
  };
  /** The grid filled up to the page limit (cards appended only: a late online answer lands after what is shown). */
  function fill() {
    st.cards = [...st.local, ...ONLINE_SOURCES.flatMap((src) => st.online.get(src.id) || [])];
    while (st.shown < Math.min(st.cards.length, st.limit)) grid.appendChild(cardEl(st.cards[st.shown++]));
    showCount();
  }
  function showMore() { st.limit = st.shown + ICON_PAGE; fill(); }
  /** Ask the online sources under the tab for `q` (each answer appended when it is still the current search). */
  function askOnline(q, my) {
    for (const src of sources().filter((x) => x.online)) {
      st.onlineState.set(src.id, 'loading');
      setNotes();
      src.search(q, doFetch, src === kindSource ? { kind: st.kind } : undefined).then((cards) => {
        if (closed || my !== st.seq) return;
        st.online.set(src.id, cards);
        st.onlineState.delete(src.id);
        setNotes();
        fill();
      }, (e) => {
        if (closed || my !== st.seq) return;
        st.onlineState.set(src.id, e instanceof SourceLimitError ? 'limit' : 'fail');
        setNotes();
      });
    }
  }
  /** The cards for the box's words under the tab: the grid restarts with the local cards at once (stable order, core/icon-library.js
   *  searchIcons); the online sources are asked `ONLINE_DEBOUNCE_MS` later (`now`: at once) and land after them. Returns the local cards. */
  function search(q = input.value, { now = false } = {}) {
    if (!st.rows) return [];
    if (String(q ?? '') !== input.value) input.value = String(q ?? ''); // the box shows the words searched (a call from code too)
    const my = ++st.seq;
    clearTimeout(st.timer);
    st.local = searchIcons(st.rows, q, st.filter);
    st.online.clear();
    st.onlineState.clear();
    st.shown = 0;
    st.limit = ICON_PAGE;
    grid.textContent = '';
    setNotes();
    fill();
    const words = String(q || '').trim();
    if (words && sources().some((x) => x.online)) {
      if (now) askOnline(words, my);
      else st.timer = setTimeout(() => askOnline(words, my), ONLINE_DEBOUNCE_MS);
    }
    return st.local;
  }
  function setFilter(id) {
    if (!ICON_FILTERS.some((f) => f.id === id)) return;
    st.filter = id;
    syncTabs(id);
    showKinds();
    paintFooter();
    setNotes();
    search();
  }
  /** The online source's kind (Openverse: all | drawings | photos): the search runs again at once for it. */
  function setKind(id) {
    if (!kindSource || !kindSource.kinds.some((k) => k.id === id)) return;
    st.kind = id;
    syncKinds(id);
    search(input.value, { now: true });
  }
  let observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting) && !more.hidden) showMore(); }, { root: null });
    observer.observe(sentinel);
  }
  more.addEventListener('click', showMore);
  input.addEventListener('input', () => search());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(input.value, { now: true }); } });

  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(st.timer);
    if (observer) observer.disconnect();
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  }
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);

  syncTabs(st.filter);
  syncKinds(st.kind);
  showKinds();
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
  /** Resolves once every online search of the current words has answered (tests, probes). */
  const onlineSettled = () => new Promise((resolve) => { const tick = () => (closed || ![...st.onlineState.values()].includes('loading') ? resolve() : setTimeout(tick, 20)); tick(); });
  return { overlay, close, ready, search, setFilter, setKind, onlineSettled };
}

/** What a placed icon's layer keeps of where it came from (`layer.iconSource`): the library, the emoji's code points (lowercase
 *  hex joined by '_', FE0F dropped: the Noto file rule), its picture's URL and its CLDR name. An online card: its id, its picture's
 *  URL, its title and its credit (title, creator, licence, source page), so the project keeps the attribution. */
export function iconSourceOf(card) {
  if (card.source.online) return { library: card.source.id, id: String(card.row.id || ''), url: card.url, name: card.row.name, ...(card.credit ? { credit: { ...card.credit } } : {}) };
  const id = [...card.row.emoji].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xfe0f).map((cp) => cp.toString(16).padStart(4, '0')).join('_');
  return { library: card.source.id, id, url: card.url, name: card.row.name };
}

/** What placing `card` hands main/height-panel.js placeHeightIcon: its picture's URL (a photo: the full picture, never the
 *  thumbnail), the layer's name, its source (iconSourceOf) and whether it is a raster (an online photo / PNG: drawn as a picture;
 *  an SVG: re-drawn sharp). */
export function iconPlacement(card) {
  const name = card.source.online ? `${card.row.name} (${card.source.label})` : `${card.row.emoji} ${card.row.name} (${card.source.label})`;
  return { url: card.url, name, source: iconSourceOf(card), raster: card.source.online ? !!card.raster : false };
}

/** The Pixel tools' Icon library (main/height-panel.js HEIGHT_TOOL_OPENS, the layer rows' 'Add an icon' entry): the sheet, then the
 *  picked icon placed into the selected Pixel feature (placeHeightIcon: about 1 in, centred, ONE undo step). */
export function openPixelIconLibrary(opts = {}) {
  return openIconLibrarySheet({
    ...opts,
    onPick: async (card) => {
      const { placeHeightIcon } = await import('./height-panel.js');
      return placeHeightIcon(iconPlacement(card));
    },
  });
}
