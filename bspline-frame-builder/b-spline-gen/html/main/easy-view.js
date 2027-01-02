/**
 * main/easy-view.js -- EASY MODE's view, layout B (Fred 2026-12-26: "I really like your new UI"; docs/design/EASY-MODE-DESIGN.md
 * 6 B / 6.1). A menu, not a wizard: a big preview, the 5 CATEGORY TABS, under them one CHIP per panel of that category, and
 * the open panel in a SHEET (phone: under the preview; desktop: a column on the right) showing its easy-tier rows only
 * (main/easy-mode.js; a changed full-tier row shows too, marked), ending with ONE foot, "N more settings in Full  Show all" --
 * the header's Easy | Full switch is the only thing that hides rows (one-more-toggle, Fred 2027-01-01 option A).
 *
 * EVERYTHING IS GENERATED from what is already declared, so a new panel or category shows here with no edit of this file:
 *   tabs     main/sidebar-tabs.js SIDEBAR_TABS (label, order); a panel no branch lists goes where the sidebar puts it
 *   chips    each branch's sections in the sidebar's declared order (declaredSectionOrder / tabOfSection), present in the page;
 *            label = the panel's own header text; icon = its feature icon (SIDEBAR_SECTION_FEATURES) or SECTION_ICONS;
 *            colours = SECTION_THEMES (themeTokens)
 *   sheet    the REAL panel: it never moves. The sidebar itself is the sheet -- in Easy it shows the open panel only, its
 *            header replaced by the sheet's title line -- so every control keeps its one element, id and binding (and the
 *            many `.cad-sidebar .panel-x` lookups keep finding it)
 *   tiles    a picker of main/icon-select.js inside the sheet shows its options in place, as big PICKER_TILE tiles
 * Two small declared tables: EASY_PANEL_OVERRIDES (a panel that should read differently here; starts empty) and
 * EASY_TAB_ACTIONS (a category's big buttons: they press the app's own button, e.g. Output's Download / Save), after
 * EASY_EVERY_TAB_ACTIONS (the ones every category shows: Generate new seed).
 * Which tab and panel are open is device UI state (localStorage EASY_VIEW_STORAGE_KEY), never the board.
 */
import { SIDEBAR_TABS, SIDEBAR_SECTION_FEATURES, sectionKey, tabOfSection, declaredSectionOrder, setSidebarCurrent } from './sidebar-tabs.js';
import { SECTION_ICONS, themeEasyEl } from './section-themes.js';
import { featureIconSvg } from './feature-icons.js';
import { libIcons } from '../core/lib-icons.js';
import { uiIconEl } from '../core/icons.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { getUiTier, onUiTierChange, setUiTier, stampTiers, hiddenSettings, sectionPanels } from './easy-mode.js';
import { rowAnchor, restoreRowAnchor } from './row-anchor.js';

/** A panel that should read differently in Easy: section key -> { hidden?: true, label?: string }. Starts empty. */
export const EASY_PANEL_OVERRIDES = Object.freeze({});
/** The big buttons EVERY category shows first, under its chips (same shape as EASY_TAB_ACTIONS). Generate new seed stands in
 *  for the pinned green one Easy hides, so it is on screen on every tab as it is in Full (owner 2026-12-27: on Texture there
 *  was no Generate anywhere -- it was declared on Shape only). `primary`: the pinned button's own green. */
export const EASY_EVERY_TAB_ACTIONS = Object.freeze([
  Object.freeze({ target: 'btnRandomSeed', label: 'Generate new seed', icon: 'sync', primary: true }),
]);
/** A category's big buttons, under its chips: each presses the app's own button `target` (its one binding). */
export const EASY_TAB_ACTIONS = Object.freeze({
  output: Object.freeze([
    Object.freeze({ target: 'btnDownload', label: 'Download', icon: 'header-download' }),
    Object.freeze({ target: 'btnQuickSave', label: 'Save', icon: 'save' }),
  ]),
});
export const EASY_VIEW_STORAGE_KEY = 'bspline.main.easyView';
/** A category shows its section TAB strip from this many panels on. Fred 2026-12-31 ("remove the pills and make tabs below the
 *  generate button"): the strip IS the sheet's header now (the pills and the title line are one), so even a one-panel
 *  category shows its single tab (it was 2 while the strip was optional pills, Fred 2026-12-28). */
export const EASY_CHIPS_MIN = 1;

/** Pure: a section key's SECTION_THEMES id (panel-sculpt-top -> sculpt-top). */
export const themeOfSection = (key) => String(key).replace(/^panel-/, '');

/** The sections present in the page, by key. */
export function pageSections(doc = document) {
  const m = new Map();
  for (const p of sectionPanels(doc)) { const k = sectionKey(p.classList); if (k && !m.has(k)) m.set(k, p); }
  return m;
}

/** The tabs and their chips, generated: SIDEBAR_TABS in order, each with the page's sections the sidebar puts in it, in the
 *  sidebar's declared order (a section no branch lists lands where the sidebar puts it). */
export function easyTabs(doc = document, overrides = EASY_PANEL_OVERRIDES) {
  const page = pageSections(doc); // (a panel with the `hidden` attribute is not offered: setSectionShown)
  const keys = declaredSectionOrder([...page.keys()]).filter((k) => !page.get(k).hidden && !(overrides[k] && overrides[k].hidden));
  return SIDEBAR_TABS.map((t) => ({ id: t.id, label: t.label, opens: t.opens, sections: keys.filter((k) => tabOfSection(k) === t.id) }));
}
/** The panel a category opens on: its declared `opens` (SIDEBAR_TABS) when on the page, else its first panel. */
const openingPanel = (t) => (t.opens && t.sections.includes(t.opens) ? t.opens : t.sections[0] || null);

const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : s);
/** A panel's name as its header writes it (its icon, pin, reset and summary left out), else its branch's label. */
export function sectionLabel(key, doc = document, overrides = EASY_PANEL_OVERRIDES) {
  if (overrides[key] && overrides[key].label) return overrides[key].label;
  const head = doc.querySelector(`.cad-sidebar .panel.${key} > .panel-header`);
  if (head) {
    const c = head.cloneNode(true);
    for (const e of c.querySelectorAll('button, svg, img, #frameSummary, .ui-icon')) e.remove();
    const text = c.textContent.replace(/[^\p{L}\p{N}&()'\- ]+/gu, ' ').replace(/\s+/g, ' ').trim();
    if (text) return titleCase(text);
  }
  const t = SIDEBAR_TABS.find((x) => x.id === tabOfSection(key));
  return t ? t.label : key;
}

function chipIcon(key, doc) {
  const span = doc.createElement('span');
  span.className = 'easy-chip-icon';
  const feature = SIDEBAR_SECTION_FEATURES[key];
  const e = SECTION_ICONS[themeOfSection(key)];
  const svg = feature ? featureIconSvg(feature) : (e && typeof e === 'object' && e.lib ? libIcons().svg(e.lib, { size: '1.2em' }) : '');
  if (svg) span.innerHTML = svg;
  else if (e) { span.textContent = typeof e === 'object' ? e.emoji : e; notoEmojify(span); }
  return span;
}
const paintTheme = (el, key) => themeEasyEl(el, themeOfSection(key));

const readState = () => { try { return JSON.parse(localStorage.getItem(EASY_VIEW_STORAGE_KEY) || 'null'); } catch (_) { return null; } };
const writeState = (s) => { try { localStorage.setItem(EASY_VIEW_STORAGE_KEY, JSON.stringify(s)); } catch (_) { /* not remembered */ } };

let _v = null;

/** Builds the view's chrome in the sidebar (hidden in Full by CSS) and follows the mode. */
export function initEasyView(doc = document) {
  const sidebar = doc.querySelector('.cad-sidebar');
  const sections = sidebar && sidebar.querySelector('.cad-sidebar-sections');
  if (!sidebar || !sections) return null;
  const mk = (tag, cls, id) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (id) e.id = id; return e; };
  const view = mk('div', 'easy-view', 'easyView');
  const tabs = mk('div', 'easy-tabs', 'easyTabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Categories');
  // the SECTION TABS (were pills): under the Generate button, joined to the sheet below. The scroller holds the tabs (they
  // scroll sideways when they do not fit); the close stays at the strip's end.
  const chips = mk('div', 'easy-chips', 'easyChips');
  const chipScroll = mk('div', 'easy-chips-scroll'); chipScroll.setAttribute('role', 'tablist'); chipScroll.setAttribute('aria-label', 'Panels');
  const close = mk('button', 'easy-sheet-close', 'easySheetClose');
  close.type = 'button'; close.title = 'Close'; close.setAttribute('aria-label', 'Close');
  close.append(uiIconEl('close', { doc }));
  close.addEventListener('click', () => closeEasySheet());
  chips.append(chipScroll, close);
  const actions = mk('div', 'easy-actions', 'easyActions');
  view.append(tabs, actions, chips);
  sidebar.insertBefore(view, sidebar.firstChild);
  const more = mk('div', 'easy-more', 'easyMore');
  sections.insertAdjacentElement('afterend', more);
  const saved = readState() || {};
  _v = { doc, sidebar, sections, view, tabs, chips, chipScroll, close, actions, more, tab: saved.tab || null, open: saved.open === undefined ? undefined : saved.open };
  onUiTierChange(() => render());
  // ONE sidebar UI for both modes (Fred 2026-12-31: "its only one shared ui"): a section revealed by code, or a branch opened
  // (its hidden label tapped, setSidebarTab), moves the tabs in Easy and in Full alike
  doc.addEventListener('sidebar-section-reveal', (e) => { if (e.detail && e.detail.key) openEasySection(e.detail.key); });
  doc.addEventListener('sidebar-branch-open', (e) => { if (e.detail && e.detail.id && _v && _v.tab !== e.detail.id) openEasyTab(e.detail.id); });
  // a value typed in the sheet may change which rows are "changed" (shown and marked) and what the foot counts
  sections.addEventListener('change', () => { if (getUiTier() === 'easy') refreshOpenPanel(true); });
  // the open panel's content rebuilt while its sheet shows (a row tapped in the Features list fills a new card): its rows get
  // their tiers and the line its new count -- it said "1 more setting" over a Bricks card of ten. Child-list changes only (stampTiers
  // writes attributes, the line sits outside the sections: no loop); re-drawn only when what it says changes.
  if (typeof MutationObserver !== 'undefined') {
    let queued = false;
    new MutationObserver(() => {
      if (queued || getUiTier() !== 'easy' || !_v || !_v.open) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; refreshOpenPanel(); });
    }).observe(sections, { childList: true, subtree: true });
  }
  render();
  return _v;
}

/** A panel that only some boards need (Pen G-code: a Plot on the board) comes and goes: its tab, its icon and the panel. */
export function setSectionShown(key, shown, doc = document) {
  const p = doc.querySelector(`.cad-sidebar .panel.${key}`);
  if (!p || p.hidden === !shown) return;
  p.hidden = !shown;
  render();
}

/** Opens a panel's sheet (its tab follows). */
export function openEasySection(key) {
  if (!_v) return false;
  const t = easyTabs(_v.doc).find((x) => x.sections.includes(key));
  if (!t) return false;
  _v.tab = t.id; _v.open = key;
  writeState({ tab: _v.tab, open: _v.open });
  render();
  return true;
}
/** Picks a category: its first panel opens. */
export function openEasyTab(id) {
  if (!_v) return false;
  const t = easyTabs(_v.doc).find((x) => x.id === id);
  if (!t) return false;
  _v.tab = id; _v.open = openingPanel(t);
  writeState({ tab: _v.tab, open: _v.open });
  render();
  return true;
}
export function closeEasySheet() {
  if (!_v) return;
  _v.open = null;
  writeState({ tab: _v.tab, open: null });
  render();
}
export const easyViewState = () => (_v ? { tab: _v.tab, open: _v.open || null } : null);

function setLayout(easy, sheetOpen) {
  const body = _v.doc.body;
  const was = `${body.dataset.uiTier}|${body.classList.contains('easy-sheet-open')}`;
  body.classList.toggle('easy-sheet-open', easy && sheetOpen);
  if (was !== `${body.dataset.uiTier}|${easy && sheetOpen}` && typeof window !== 'undefined') {
    // the 3D view's box changed: its canvas follows on the next frame (the window's own resize path)
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
}

function render() {
  const v = _v;
  if (!v) return;
  const { doc } = v;
  const panels = pageSections(doc);
  const easy = getUiTier() === 'easy';
  const all = easyTabs(doc);
  if (!all.some((t) => t.id === v.tab)) v.tab = (all.find((t) => t.sections.length) || all[0]).id;
  const tab = all.find((t) => t.id === v.tab);
  if (v.open === undefined) v.open = openingPanel(tab); // a device's first look: the category's opening panel
  if (v.open && !tab.sections.includes(v.open)) v.open = openingPanel(tab);
  // data-tab-open: the panel the tabs show (both modes); data-easy-open: Easy's own simplification of it
  for (const [k, p] of panels) {
    p.toggleAttribute('data-tab-open', k === v.open);
    p.toggleAttribute('data-easy-open', easy && k === v.open);
  }
  setSidebarCurrent(v.tab); // the tree's open branch follows (the brick matrix and code still read it)
  v.sidebar.dataset.easyTab = v.tab;

  // the category tabs
  v.tabs.replaceChildren(...all.map((t) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'easy-tab'; b.id = `easyTab_${t.id}`; b.dataset.tab = t.id;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t.id === v.tab ? 'true' : 'false');
    const name = doc.createElement('span'); name.textContent = t.label;
    // its panels' icons in one row under the name (Fred 2026-12-26), the same icon each chip shows (chipIcon, one source)
    const icons = doc.createElement('small'); icons.className = 'easy-tab-icons'; icons.setAttribute('aria-hidden', 'true');
    icons.append(...t.sections.map((k) => { const i = chipIcon(k, doc); i.dataset.section = k; return i; }));
    b.title = t.sections.map((k) => sectionLabel(k, doc)).join(', ');
    b.append(name, icons);
    b.addEventListener('click', () => openEasyTab(t.id));
    return b;
  }));
  v.tabs.style.setProperty('--easy-tab-count', String(all.length));
  // the section tabs: one per panel of the category, the open one joined to the sheet (a category of ONE panel shows its
  // single tab as the header); the strip wears the open panel's colour for its baseline
  const chipped = tab.sections.length >= EASY_CHIPS_MIN;
  v.chips.hidden = !chipped;
  if (v.open) paintTheme(v.chips, v.open);
  v.close.hidden = !v.open;
  v.chipScroll.replaceChildren(...(chipped ? tab.sections : []).map((k) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'easy-chip'; b.id = `easyChip_${k}`; b.dataset.section = k;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === v.open ? 'true' : 'false');
    paintTheme(b, k);
    const name = doc.createElement('span'); name.textContent = sectionLabel(k, doc);
    b.append(chipIcon(k, doc), name);
    b.addEventListener('click', () => openEasySection(k));
    return b;
  }));
  const on = v.chipScroll.querySelector('[aria-selected="true"]');
  if (on) { const sc = v.chipScroll, l = on.offsetLeft, r = l + on.offsetWidth; if (l < sc.scrollLeft) sc.scrollLeft = l; else if (r > sc.scrollLeft + sc.clientWidth) sc.scrollLeft = r - sc.clientWidth; } // the open tab stays in view (no page scroll)
  // the category's big buttons (the app's own buttons pressed)
  const acts = [...EASY_EVERY_TAB_ACTIONS, ...(EASY_TAB_ACTIONS[v.tab] || [])].filter((a) => doc.getElementById(a.target));
  v.actions.replaceChildren(...acts.map((a) => {
    const target = doc.getElementById(a.target);
    const b = doc.createElement('button');
    b.type = 'button'; b.className = `cad-btn cad-btn-secondary easy-action${a.primary ? ' easy-action-primary' : ''}`; b.id = `easyAction_${a.target}`;
    b.append(uiIconEl(a.icon, { doc }), Object.assign(doc.createElement('span'), { textContent: a.label }));
    b.disabled = !!target.disabled;
    b.addEventListener('click', () => { const t = doc.getElementById(a.target); if (t && !t.disabled) t.click(); });
    return b;
  }));
  v.actions.hidden = !acts.length;
  if (easy && v.open) stampTiers(doc, panels.get(v.open));
  renderMore();
  setLayout(easy, !!v.open);
}

/** THE ONE FOOT (one-more-toggle, Fred 2027-01-01 option A): `box` filled with "N more settings in Full" and a "Show all" button
 *  for `info` ({ count }: main/easy-mode.js hiddenSettings), emptied and hidden when nothing is hidden. "Show all" is the
 *  header's own switch (setUiTier('full')): the row at the top of the sheet stays where it is on screen (main/row-anchor.js), and
 *  since Full then shows every row, nothing stays folded anywhere. `ids`: #easyMoreShow on the button. */
export function fillMoreFoot(box, info, ids = {}, doc = document) {
  box.replaceChildren();
  box.hidden = !info.count;
  if (!info.count) return box;
  const text = doc.createElement('span');
  text.className = 'easy-more-text';
  text.textContent = `${info.count} more setting${info.count === 1 ? '' : 's'} in Full`;
  const b = doc.createElement('button');
  b.type = 'button'; b.className = 'cad-btn cad-btn-primary easy-more-btn'; if (ids.show) b.id = ids.show;
  b.textContent = 'Show all';
  b.title = 'Switch to Full: every setting shows (the Easy | Full switch in the header)';
  b.addEventListener('click', () => showAllInFull(box, doc));
  box.append(text, b);
  return box;
}
/** "Show all": Full, the user kept on the same row (the first row at the top of the scroller keeps its place on screen). */
export function showAllInFull(from, doc = document) {
  const anchor = rowAnchor(from);
  setUiTier('full', doc);
  restoreRowAnchor(anchor);
}

/** The open panel's rows re-stamped (tiers, the changed marks) and its foot re-counted (its content changed under an open sheet,
 *  or a value changed: `force`). */
function refreshOpenPanel(force = false) {
  const v = _v;
  const panel = v && v.open && getUiTier() === 'easy' ? pageSections(v.doc).get(v.open) : null;
  if (!panel) return;
  stampTiers(v.doc, panel);
  if (force || v.moreSig !== moreSig(v, hiddenSettings(panel))) renderMore();
}
const moreSig = (v, info) => `${v.open}|${info.count}`;

/** The open panel's foot: "N more settings in Full  Show all" (Easy only: Full shows every row). */
function renderMore() {
  const v = _v, { doc } = v;
  const panel = v.open && pageSections(doc).get(v.open);
  v.more.replaceChildren();
  v.more.hidden = true;
  v.moreSig = null;
  if (!panel || getUiTier() !== 'easy') return; // Full shows every row: no foot
  const info = hiddenSettings(panel);
  v.moreSig = moreSig(v, info);
  fillMoreFoot(v.more, info, { show: 'easyMoreShow' }, doc);
}
/** The open sheet's foot re-counted (a Features card rebuilt under it: main/layer-stack.js). */
export function refreshEasyMore() { if (_v && getUiTier() === 'easy') renderMore(); }

/** Tests only. */
export function _resetEasyViewForTests() { _v = null; }
export { setUiTier };
