/**
 * main/easy-view.js -- EASY MODE's view, layout B (Fred 2026-12-26: "I really like your new UI"; docs/design/EASY-MODE-DESIGN.md
 * 6 B / 6.1). A menu, not a wizard: a big preview, the 5 CATEGORY TABS, under them one CHIP per panel of that category, and
 * the open panel in a SHEET (phone: under the preview; desktop: a column on the right) showing its easy-tier rows only
 * (main/easy-mode.js), ending with "N more settings - N changed  Show".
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
 * EASY_TAB_ACTIONS (a category's big buttons: they press the app's own button, e.g. Output's Download / Save).
 * Which tab and panel are open is device UI state (localStorage EASY_VIEW_STORAGE_KEY), never the board.
 */
import { SIDEBAR_TABS, SIDEBAR_SECTION_FEATURES, sectionKey, tabOfSection, declaredSectionOrder } from './sidebar-tabs.js';
import { SECTION_ICONS, themeTokens } from './section-themes.js';
import { featureIconSvg } from './feature-icons.js';
import { libIcons } from '../core/lib-icons.js';
import { uiIconEl } from '../core/icons.js';
import { notoEmojify } from '../core/noto-emoji.js';
import { getUiTier, onUiTierChange, setUiTier, stampTiers, hiddenSettings, sectionPanels } from './easy-mode.js';

/** A panel that should read differently in Easy: section key -> { hidden?: true, label?: string }. Starts empty. */
export const EASY_PANEL_OVERRIDES = Object.freeze({});
/** A category's big buttons, under its chips: each presses the app's own button `target` (its one binding). */
export const EASY_TAB_ACTIONS = Object.freeze({
  shape: Object.freeze([Object.freeze({ target: 'btnRandomSeed', label: 'Generate new seed', icon: 'sync' })]),
  output: Object.freeze([
    Object.freeze({ target: 'btnDownload', label: 'Download', icon: 'header-download' }),
    Object.freeze({ target: 'btnQuickSave', label: 'Save', icon: 'save' }),
  ]),
});
export const EASY_VIEW_STORAGE_KEY = 'bspline.main.easyView';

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
  const keys = declaredSectionOrder([...pageSections(doc).keys()]).filter((k) => !(overrides[k] && overrides[k].hidden));
  return SIDEBAR_TABS.map((t) => ({ id: t.id, label: t.label, sections: keys.filter((k) => tabOfSection(k) === t.id) }));
}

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
function paintTheme(el, key) {
  const t = themeTokens(themeOfSection(key));
  if (!t) return;
  el.style.setProperty('--easy-body', t.body); el.style.setProperty('--easy-header', t.header);
  el.style.setProperty('--easy-stripe', t.stripe); el.style.setProperty('--easy-text', t.text);
}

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
  const chips = mk('div', 'easy-chips', 'easyChips'); chips.setAttribute('role', 'tablist'); chips.setAttribute('aria-label', 'Panels');
  const actions = mk('div', 'easy-actions', 'easyActions');
  const head = mk('div', 'easy-sheet-head', 'easySheetHead');
  view.append(tabs, chips, actions, head);
  sidebar.insertBefore(view, sidebar.firstChild);
  const more = mk('div', 'easy-more', 'easyMore');
  sections.insertAdjacentElement('afterend', more);
  const saved = readState() || {};
  _v = { doc, sidebar, sections, view, tabs, chips, actions, head, more, tab: saved.tab || null, open: saved.open === undefined ? undefined : saved.open, showAll: new Set() };
  onUiTierChange(() => render());
  doc.addEventListener('sidebar-section-reveal', (e) => { if (getUiTier() === 'easy' && e.detail && e.detail.key) openEasySection(e.detail.key); });
  // a value typed in the sheet may change what "N changed" says
  sections.addEventListener('change', () => { if (getUiTier() === 'easy') renderMore(); });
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
  _v.tab = id; _v.open = t.sections[0] || null;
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
export const easyViewState = () => (_v ? { tab: _v.tab, open: _v.open || null, showAll: [..._v.showAll] } : null);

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
  for (const [k, p] of panels) {
    const on = easy && k === v.open;
    p.toggleAttribute('data-easy-open', on);
    p.toggleAttribute('data-easy-all', easy && v.showAll.has(k));
  }
  if (!easy) { v.sidebar.removeAttribute('data-easy-tab'); setLayout(false, false); return; }
  const all = easyTabs(doc);
  if (!all.some((t) => t.id === v.tab)) v.tab = (all.find((t) => t.sections.length) || all[0]).id;
  const tab = all.find((t) => t.id === v.tab);
  if (v.open === undefined) v.open = tab.sections[0] || null; // a device's first look: the first panel open
  if (v.open && !tab.sections.includes(v.open)) v.open = tab.sections[0] || null;
  for (const [k, p] of panels) p.toggleAttribute('data-easy-open', k === v.open);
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
  // the panel chips
  v.chips.replaceChildren(...tab.sections.map((k) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'easy-chip'; b.id = `easyChip_${k}`; b.dataset.section = k;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === v.open ? 'true' : 'false');
    paintTheme(b, k);
    const name = doc.createElement('span'); name.textContent = sectionLabel(k, doc);
    b.append(chipIcon(k, doc), name);
    b.addEventListener('click', () => openEasySection(k));
    return b;
  }));
  // the category's big buttons (the app's own buttons pressed)
  const acts = EASY_TAB_ACTIONS[v.tab] || [];
  v.actions.replaceChildren(...acts.filter((a) => doc.getElementById(a.target)).map((a) => {
    const target = doc.getElementById(a.target);
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'cad-btn cad-btn-secondary easy-action'; b.id = `easyAction_${a.target}`;
    b.append(uiIconEl(a.icon, { doc }), Object.assign(doc.createElement('span'), { textContent: a.label }));
    b.disabled = !!target.disabled;
    b.addEventListener('click', () => { const t = doc.getElementById(a.target); if (t && !t.disabled) t.click(); });
    return b;
  }));
  v.actions.hidden = !acts.length;
  // the sheet's title line: the open panel's icon + name + close
  v.head.hidden = !v.open;
  if (v.open) {
    paintTheme(v.head, v.open);
    const title = doc.createElement('span'); title.className = 'easy-sheet-title'; title.textContent = sectionLabel(v.open, doc);
    const close = doc.createElement('button');
    close.type = 'button'; close.className = 'easy-sheet-close'; close.id = 'easySheetClose'; close.title = 'Close'; close.setAttribute('aria-label', 'Close');
    close.append(uiIconEl('close', { doc }));
    close.addEventListener('click', () => closeEasySheet());
    v.head.replaceChildren(chipIcon(v.open, doc), title, close);
    stampTiers(doc, panels.get(v.open));
  }
  renderMore();
  setLayout(true, !!v.open);
}

/** The open panel's rows re-stamped and its foot re-counted (its content changed under an open sheet). */
function refreshOpenPanel() {
  const v = _v;
  const panel = v && v.open && getUiTier() === 'easy' ? pageSections(v.doc).get(v.open) : null;
  if (!panel) return;
  stampTiers(v.doc, panel);
  const { count, changed } = hiddenSettings(panel);
  if (v.moreSig !== `${v.open}|${v.showAll.has(v.open)}|${count}|${changed}`) renderMore();
}

/** The open panel's foot: "N more settings - N changed  Show" (or "Fewer settings" once shown). */
function renderMore() {
  const v = _v, { doc } = v;
  const panel = v.open && pageSections(doc).get(v.open);
  v.more.replaceChildren();
  v.more.hidden = true;
  v.moreSig = null;
  if (!panel) return;
  const showing = v.showAll.has(v.open);
  const { count, changed } = hiddenSettings(panel);
  v.moreSig = `${v.open}|${showing}|${count}|${changed}`;
  if (!count) return;
  v.more.hidden = false;
  const text = doc.createElement('span');
  text.className = 'easy-more-text';
  text.textContent = showing ? `Showing ${count} more setting${count === 1 ? '' : 's'}` : `${count} more setting${count === 1 ? '' : 's'}`;
  if (changed && !showing) {
    const dot = doc.createElement('span');
    dot.className = 'easy-more-changed'; dot.id = 'easyMoreChanged';
    dot.textContent = ` \u2022 ${changed} changed`;
    dot.title = 'Hidden settings of this panel that differ from their default (nothing was changed for you)';
    text.append(dot);
  }
  const b = doc.createElement('button');
  b.type = 'button'; b.className = 'cad-btn cad-btn-secondary easy-more-btn'; b.id = 'easyMoreShow';
  b.textContent = showing ? 'Fewer \u25B4' : 'Show \u25B8';
  b.addEventListener('click', () => {
    if (v.showAll.has(v.open)) v.showAll.delete(v.open); else v.showAll.add(v.open);
    render();
  });
  v.more.append(text, b);
}

/** Tests only. */
export function _resetEasyViewForTests() { _v = null; }
export { setUiTier };
