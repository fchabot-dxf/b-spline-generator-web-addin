/**
 * main/settings-search.js -- SETTINGS SEARCH (Fred 2027-01-01, after option A: "I kinda like search"; the easy-rethink sheet's
 * card C). ONE box under the category tabs (#easyView), from any tab, Easy or Full: type a few letters ("orn", "grout") and the
 * settings whose label -- or a declared alias -- matches are listed, best first, each with where it lives (tab > panel or card >
 * layer). A tap jumps there (jumpToRow).
 *
 * NO SECOND LIST: the index is read from what is already declared and on the page, every time the box is used --
 *   brick rows     main/brick-tab-sections.js BRICK_TAB_SECTIONS (block > section > row ids), BRICK_REGIONS (which layer a block
 *                  is), brickLayerOff / `off.why` (a block that lays nothing)
 *   sidebar rows   every section's controls, as main/easy-mode.js counts them (sectionPanels / panelControls: the controls EASY_TIER
 *                  tiers), their labels as the page writes them (core/frame-labels.js fills the declared ones), the tab and panel
 *                  names from main/sidebar-tabs.js SIDEBAR_TABS and main/easy-view.js sectionLabel
 *   hosted blocks  main/layer-stack.js HOSTED (a block a feature's card moves in: which cards show it) and FEATURE_PANEL_REGIONS
 *                  (the editor blocks a Lattice's card mirrors: Look, Rails, Ties ...)
 *   hidden rows    a control the app hides for this board's state (an inline display:none) is listed greyed with the reason the
 *                  app declares for what hides it (SEARCH_WHY, reading the panels' own tables where they have one:
 *                  main/brick-control-requires.js BRICK_CONTROL_REQUIRES `why`, main/back-flat-ui.js BACK_FLAT_ROWS `why`);
 *                  SEARCH_HIDDEN_WHY only where nothing is declared
 * Declared HERE, once: SEARCH_ALIASES (the extra words a row answers to), SEARCH_SUGGESTIONS (the hook for the "Your settings" chips:
 * empty until the usage log says what Fred reaches for), SEARCH_UNFOLD (the folds a jump opens) and SEARCH_LIMITS.
 *
 * jumpToRow(id, { brickTab }) -- built on main/row-anchor.js rowHome: the row's card and layer picked (only when the card on
 * screen is not already showing it: a jump never rebuilds the card it is on), its tab and panel opened, Full if the row is
 * Full-only and the app is in Easy (the header's own switch, as the foot's "Show all"), any fold around it opened in place,
 * scrolled in and flashed. A row this board does not have (a Brick frame row with no Brick frame) is listed greyed with the reason
 * and is not a jump. DETECTION ONLY: nothing is blocked, nothing is added for the user.
 */
import { SIDEBAR_TABS, sectionKey, tabOfSection, revealSidebarSection } from './sidebar-tabs.js';
import { sectionPanels, panelRoot, panelControls, tierOf, controlKey, stampTiers, getUiTier, setUiTier, CONTROL_SELECTOR } from './easy-mode.js';
import { sectionLabel } from './easy-view.js';
import { rowHome } from './row-anchor.js';
import { BRICK_TAB_SECTIONS, BRICK_REGIONS, SHARED_ROWS, brickLayerOff } from './brick-tab-sections.js';
import { HOSTED, FEATURE_TYPES, FEATURE_PANEL_REGIONS, STACK_LINES, stackItems, selectSidebarRow, openLayerStackItem } from './layer-stack.js';
import { uiIconEl } from '../core/icons.js';
import { isIconSelect } from './icon-select.js';
import { BRICK_CONTROL_REQUIRES } from './brick-control-requires.js';
import { BACK_FLAT_ROWS } from './back-flat-ui.js';
import { FRAME_LABELS } from '../core/frame-labels.js';

/** The extra words a row (or one control) answers to, keyed by its element id -- a word people use that its label does not
 *  say ("mortar" finds the Grout rows). A key is a row of BRICK_TAB_SECTIONS or a control id of the page. */
export const SEARCH_ALIASES = Object.freeze({
  // Features > Bricks
  brickFrameOrnamentsRow: Object.freeze(['ornament', 'motif', 'rosette', 'decoration']),
  brickGroutWidthRow: Object.freeze(['mortar', 'joint', 'gap']),
  brickGroutDepthRow: Object.freeze(['mortar', 'joint', 'groove']),
  brickGroutPaintRow: Object.freeze(['mortar', 'grout colour', 'grout color']),
  brickFrameQuoinRow: Object.freeze(['quoin', 'corner stone', 'cornerstone']),
  brickSizeBlock: Object.freeze(['scale', 'bigger', 'smaller']),
  brickReliefHeightRow: Object.freeze(['depth', 'relief', 'raise', 'carve']),
  brickSurfaceWearRow: Object.freeze(['worn', 'weathered', 'age', 'rough']),
  brickSeedRow: Object.freeze(['random', 'reroll']),
  brickFrameFanCentreRow: Object.freeze(['fan', 'hub', 'eye']),
  brickColourRow: Object.freeze(['color']),
  brickSharedSet: Object.freeze(['brick set', 'stone', 'material']),
  brickFramePresetRow: Object.freeze(['border', 'bands']),
  // the sidebar
  widthIn: Object.freeze(['board size', 'dimensions']),
  heightIn: Object.freeze(['board size', 'dimensions']),
  carveZ: Object.freeze(['thickness', 'stock', 'depth']),
  spacing: Object.freeze(['resolution', 'detail', 'mesh']),
  noiseType: Object.freeze(['filter', 'texture']),
  stlUnits: Object.freeze(['units', 'mm', 'inches']),
});

/** THE HOOK for the "Your settings" chips (shown under an empty box): each source is (doc) => [index entry ids], best first.
 *  Empty now -- the usage log (main/usage-log.js) will say what Fred reaches for; a source added here shows with no other edit. */
export const SEARCH_SUGGESTIONS = Object.freeze([]);

/** The folds a jump opens around its row (outermost first), each by its own head -- the fold's own in-place toggle. */
export const SEARCH_UNFOLD = Object.freeze([
  // `box`: the fold's box; `head`: its head while FOLDED (found = the fold is shut; a click opens it)
  Object.freeze({ box: '.panel', head: ':scope > .panel-header.collapsed' }), // a palette fold (togglePanel)
  Object.freeze({ box: '.layer-card-detail.collapsed', head: ':scope > .layer-card-detail-head' }), // a card block (toggleCardFold)
  Object.freeze({ box: '[data-card-group].is-folded', head: ':scope > [data-card-group-toggle]' }), // a card group (toggleCardGroup)
]);

export const SEARCH_LIMITS = Object.freeze({ results: 8, labelMax: 60, flashMs: 1800 });
/** Never indexed: the search's own box, the Features list and its card (their brick / hosted rows come from the tables). */
const SKIP = '#settingsSearch, #easyView, #layerStackList, #layerStackCard, [data-search-skip]';
const LABELISH = 'label, .cad-label, .brick-row-head, .layers-header';
const FLASH_ATTR = 'data-search-flash';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** Pure: a text as the search compares it -- lower case, accents and punctuation gone. */
export const normText = (s) => clean(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' '));
const shown = (e) => !!e && e.getClientRects().length > 0;
const tabLabel = (id) => (SIDEBAR_TABS.find((t) => t.id === id) || {}).label || id;
const FEATURES = tabLabel('layers');
const editorLayers = () => { const ed = typeof window !== 'undefined' ? window.svgEditor : null; return ed && Array.isArray(ed._layers) ? ed._layers : []; };

/** A label's OWN words: its text without the controls inside it (a number row's label holding its stepper's '\u2212' / '+' read
 *  "Spacing (in) \u2212+"); a label that is nothing but its control keeps that control's words. */
function labelText(lab) {
  const own = lab.cloneNode(true);
  for (const k of own.querySelectorAll('button, select, textarea')) k.remove();
  return clean(own.textContent) || clean(lab.textContent);
}
/** The words a control is called by on screen (its label; an aria-label / title when it has none). A picker's trigger names its
 *  current value after a colon ("Blocks: None"): the value is left out. */
function labelOf(c, root, fallback = true) {
  if (c.labels && c.labels[0]) return labelText(c.labels[0]);
  const lab = c.closest('label');
  if (lab && root.contains(lab)) return labelText(lab);
  for (let r = c; r && r !== root && r.parentElement; r = r.parentElement) {
    const p = r.previousElementSibling;
    if (p && p.matches(LABELISH)) return labelText(p);
  }
  // (a picker's chip shows its current option: its title names the picker, "Blocks: None")
  const own = c.matches('.icon-select-button') ? c.title : c.textContent;
  const name = fallback ? clean(c.getAttribute('aria-label') || own || c.title).replace(/:\s.*$/, '') : '';
  return /[\p{L}\p{N}]/u.test(name) ? name : ''; // a stepper's '\u2212' / '+' names nothing (it found a '\u2212' result for "grout")
}
/** The row around `c`: its nearest element with an id (the control itself when it has one), not above `root`. */
function rowOf(c, root) {
  let r = c;
  while (r.parentElement && r !== root && !r.id) r = r.parentElement;
  return r.id ? r : c;
}
/** A row's own heading (its first label), '' when the row is the control itself. */
function rowHead(row, c) {
  if (!row || row === c) return '';
  // the row's first heading that is not another control's own label (a label for= / around a different control)
  const h = [...row.querySelectorAll(LABELISH)].find((x) => !(x.htmlFor && x.htmlFor !== c.id && !c.contains(x.ownerDocument.getElementById(x.htmlFor)))
    && !(x.querySelector(CONTROL_SELECTOR) && !x.contains(c)));
  return h ? labelText(h) : '';
}
/** The aliases of a control: its id's, then every id up to its row's. */
function aliasesOf(c, row) {
  const out = [];
  for (let a = c; a; a = a.parentElement) {
    if (a.id && SEARCH_ALIASES[a.id]) out.push(...SEARCH_ALIASES[a.id]);
    if (a === row) break;
  }
  return out;
}

/** Pure-ish: why a brick row cannot be reached on this board (null = it can). */
function brickNeed(tab, rowId) {
  if (!stackItems().some((i) => i.type === 'brick')) return `Add Bricks first (${FEATURES} \u203a Add feature)`;
  const region = BRICK_REGIONS.find((r) => r.tab === tab);
  if (region && !editorLayers().some((l) => l && l.brickKind === region.layerKind)) return `Add a ${region.label} first`;
  const def = BRICK_TAB_SECTIONS[tab];
  if (brickLayerOff(tab) && !def.off.keeps.includes(rowId)) return def.off.why;
  return null;
}
/** The card types / stack keys that show a HOSTED block (one that declares none: its park-mate's -- the Mesh's #stlActive). */
const hostsOf = (h) => h.hosts || (HOSTED.find((o) => o !== h && o.park === h.park && o.hosts) || {}).hosts || [];
const hostName = (k) => (STACK_LINES.find((l) => l.key === k) || {}).title || (FEATURE_TYPES[k] || {}).label || k;
function hostNeed(h) {
  const hosts = hostsOf(h);
  if (!hosts.length || hosts.some((k) => STACK_LINES.some((l) => l.key === k))) return null;
  if (stackItems().some((i) => hosts.includes(i.type))) return null;
  return `Add a ${hosts.map(hostName).join(' or ')} first`;
}
const hostedOf = (c) => HOSTED.find((h) => { const box = c.ownerDocument.getElementById(h.content); return box && box.contains(c); }) || null;
/** The editor blocks a feature's card mirrors (main/layer-stack.js FEATURE_PANEL_REGIONS, a Lattice's Look / Rails / Ties ...;
 *  the Bricks' are BRICK_TAB_SECTIONS, above): [{ type, R, g, G }] */
const regionGroups = () => Object.entries(FEATURE_PANEL_REGIONS).filter(([type]) => type !== 'brick')
  .flatMap(([type, R]) => Object.entries(R.groups).map(([g, G]) => ({ type, R, g, G })));
const regionGroupOf = (c) => regionGroups().find((x) => { const box = c.ownerDocument.getElementById(x.G.content); return box && box.contains(c); }) || null;
const typeNeed = (type) => (stackItems().some((i) => i.type === type) ? null : `Add a ${FEATURE_TYPES[type].label} first`);

/** A control's kind for the jump's target: a field first (a number box before its slider), then a choice group, then a button. */
const KIND_RANK = (c) => (c.matches('input:not([type="range"]), select, textarea') ? 0 : c.matches('input') ? 1 : c.matches('.relief-toggle') ? 2 : 3);
/** The picker trigger an option tile belongs to (main/icon-select.js: .icon-select > .icon-select-button + .icon-select-grid). */
function optionTrigger(c) {
  const grid = c.closest('.icon-select-grid'), wrap = grid && grid.closest('.icon-select');
  return (wrap && wrap.querySelector('.icon-select-button')) || null;
}
/** A row of tile buttons that is one choice (an id'd box of 3+ buttons, each named only by its own aria-label -- the Window
 *  surround's presets): the box, else null. */
function tileList(c) {
  const box = c.parentElement;
  if (!box || !box.id || !c.matches('button') || (c.labels && c.labels.length) || c.closest('label, .relief-toggle, .icon-select')) return null;
  const kids = [...box.children];
  return kids.length >= 3 && kids.every((k) => k.matches('button')) ? box : null;
}
const optionOf = (c) => optionTrigger(c) || tileList(c);
/** The element that hides `c` for this board's state (the innermost inline display:none / [hidden] between the control and
 *  `top`, inclusive), else null -- not the tiers or the folds, which use attributes and classes. */
function appHidden(c, top) {
  for (let a = c; a; a = a.parentElement) {
    if (a.hidden || (a.style && a.style.display === 'none')) return a;
    if (a === top) break;
  }
  return null;
}
/** What a search says beside a hidden setting when nothing declares why (see SEARCH_WHY). */
export const SEARCH_HIDDEN_WHY = 'Not shown with the current settings';
/** "Turn on <the toggle's own label> first" (off: "Turn off"), the words read from the page. */
const toggleWhy = (id, on = true) => (doc) => {
  const t = doc.getElementById(id);
  return `Turn ${on ? 'on' : 'off'} \u201c${(t && labelOf(t, t.closest('.panel') || doc.body)) || id}\u201d first`;
};
/** WHY A ROW IS HIDDEN, one reason per condition, matched on the element that hides it (appHidden): `sel` a selector, `why`
 *  words or (doc, hider) => words. A panel table that declares its own reason is read, not copied: a hider listed in a
 *  BRICK_CONTROL_REQUIRES `hides` rule gives that rule's `why` (after this table: this table wins), a BACK_FLAT_ROWS row its `why`. */
export const SEARCH_WHY = Object.freeze([
  // (the brick panel's own hint says it: #brickSurroundHint, "Turn on the inset window in the Wood frame panel")
  { sel: '#brickSurroundRows, #frameInsetWindowFields', why: () => `Turn on the inset window in ${tabLabel('board')} \u203a ${FRAME_LABELS.wood}` },
  // (brick-panel.js syncLargeStones: the row shows on a fieldstone wall only; its requires rule's why is the engine's, not this)
  { sel: '#brickLargeStonesRow', why: 'Pick the Fieldstone wall pattern first' },
  { sel: '[data-back-flat-row]', why: (doc, h) => (BACK_FLAT_ROWS.find((r) => r.row === h.dataset.backFlatRow) || {}).why },
  { sel: '[data-anatomy-group], [data-anatomy-control]', why: 'Not used by the current Anatomy style' },
  { sel: '[data-plant-group], [data-plant-control]', why: 'Not used by the current Plant style' },
  { sel: '[data-legacy-row]', why: 'A retired setting: shown only on a board saved with it' },
  { sel: '#decalOptions', why: toggleWhy('decalEnabled') },
  { sel: '#thickenOptions', why: toggleWhy('thickenEnabled') },
  { sel: '#exportResolutionOptions', why: toggleWhy('sameAsDisplayResolution', false) },
]);
/** The reason for the element `h` that hides a setting: SEARCH_WHY, then the brick rules' own, else SEARCH_HIDDEN_WHY. */
export function hiddenWhy(h, doc = document) {
  for (const w of SEARCH_WHY) {
    if (!h.matches(w.sel)) continue;
    const why = typeof w.why === 'function' ? w.why(doc, h) : w.why;
    if (why) return why;
  }
  const rule = h.id && BRICK_CONTROL_REQUIRES.find((r) => r.hides && r.why && r.controls.includes(h.id));
  return rule ? rule.why : SEARCH_HIDDEN_WHY;
}

/**
 * THE INDEX: one entry per setting on screen -- { id (the element a jump lands on), brickTab (a brick row's block), title, label,
 * rowLabel, aliases, options (a picker's tile names), where: [tab, panel / card, layer], tier, need (why it cannot be reached here,
 * else null) }. Built from the
 * tables above each time (a board change -- a Brick frame added -- shows at once).
 */
export function searchIndex(doc = document) {
  const out = [], seen = new Set(), byKey = new Map(), byTrigger = new Map();
  // the element a jump lands on: the setting's own (a slider and its number box: the box, controlKey), else the control's id,
  // else its row's
  const targetOf = (c, row) => ((k) => (k && doc.getElementById(k) ? k : null))(controlKey(c)) || c.id || (row && row.id) || null;
  const add = (c, root, base) => {
    if (seen.has(c)) return;
    seen.add(c);
    if (c.closest('#settingsSearch')) return;
    if (isIconSelect(c)) return; // a <select> behind its picker (hidden by it): the picker's chip is the setting's entry
    // a picker's option tile is not a setting of its own: its words go to its picker (a search for "diaper" finds Ornaments);
    // a bare row of tiles (tileList) is one setting, its box the entry
    const trigger = optionTrigger(c), list = !trigger && tileList(c), words = (trigger || list) ? labelOf(c, c.parentElement || root) : '';
    if ((trigger || list) && byTrigger.has(trigger || list)) { if (words) byTrigger.get(trigger || list).options.push(words); return; }
    const tile = c;
    if (list) c = list;
    const label = labelOf(c, root, !list).slice(0, SEARCH_LIMITS.labelMax);
    // a control with no id of its own (a slider): its setting's element (the number box) stands for it
    const keyEl = !c.id && controlKey(c) ? doc.getElementById(controlKey(c)) : null;
    const row = base.rowId ? doc.getElementById(base.rowId) : rowOf(keyEl && root.contains(keyEl) ? keyEl : c, root);
    const rowLabel = rowHead(row, c).slice(0, SEARCH_LIMITS.labelMax);
    if (!label && !rowLabel) return;
    const title = rowLabel && label && normText(rowLabel) !== normText(label) ? `${rowLabel} \u00b7 ${label}` : (label || rowLabel);
    const where = base.where.filter((w, i, a) => w && w !== a[i - 1]);
    const key = `${where.join('>')}|${normText(title)}`;
    const id = targetOf(c, row), had = byKey.get(key);
    // (a shared brick row is one node moved between blocks: what it shows now is the active block's, not this one's)
    const hider = !base.need && !SHARED_ROWS.includes(base.rowId) ? appHidden(tile, base.top || row) : null;
    const need = base.need || (hider ? hiddenWhy(hider, doc) : null);
    if (had) { // one entry per named setting: its field's id before a button's (a Reset, a stepper's - / +)
      if (id && (!had.id || (KIND_RANK(c) < had.rank))) { had.id = id; had.rank = KIND_RANK(c); }
      if (had.need && !base.need && !need) had.need = null; // one of its controls shows: the setting does
      if (c.classList.contains('icon-select-button') || list) byTrigger.set(c, had);
      if (list && words) had.options.push(words);
      return;
    }
    const e = { id, brickTab: base.brickTab || null, title, label, rowLabel, aliases: aliasesOf(c, row), options: list && words ? [words] : [], where,
      tier: tierOf(c), need, rank: KIND_RANK(c) };
    byKey.set(key, e);
    if (c.classList.contains('icon-select-button') || list) byTrigger.set(c, e);
    out.push(e);
  };
  // the pickers' triggers before their option tiles (a tile's words join its picker's entry)
  const addAll = (cs, root, base) => { for (const c of cs) if (!optionOf(c)) add(c, root, base); for (const c of cs) if (optionOf(c)) add(c, root, base); };
  // 1 the brick rows, by their declared blocks (the card a row shows in is picked by the jump)
  for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
    const region = BRICK_REGIONS.find((r) => r.tab === tab);
    for (const s of def.sections) for (const rowId of s.rows) {
      const row = doc.getElementById(rowId);
      if (!row) continue;
      const where = [FEATURES, FEATURE_TYPES.brick.name(), region ? region.label : s.title];
      addAll(panelControls(row), row, { rowId, brickTab: tab, where, need: brickNeed(tab, rowId) });
    }
  }
  // 2 the blocks a feature's card hosts (HOSTED), wherever they are parked
  for (const h of HOSTED) {
    const box = doc.getElementById(h.content);
    if (!box) continue;
    const where = [FEATURES, hostsOf(h).map(hostName).join(' / ')];
    const need = hostNeed(h);
    addAll(panelControls(box), box, { where, need, top: box });
  }
  // 2b the editor blocks a feature's card mirrors (FEATURE_PANEL_REGIONS: a Lattice's Look, Rails, Ties ...)
  for (const { type, R, G } of regionGroups()) {
    const box = doc.getElementById(G.content);
    if (!box) continue;
    const region = Object.keys(R.regions)[0];
    addAll(panelControls(box), box, { where: [FEATURES, FEATURE_TYPES[type].label, G.title(region)], need: typeNeed(type), top: box });
  }
  // 3 every sidebar section's own rows
  for (const p of sectionPanels(doc)) {
    const key = sectionKey(p.classList);
    if (!key) continue;
    const root = panelRoot(p), where = [tabLabel(tabOfSection(key)), sectionLabel(key, doc)];
    addAll(panelControls(p).filter((c) => !c.closest(SKIP) && !hostedOf(c)), root, { where, top: root });
  }
  for (const e of out) { e.options = [...new Set(e.options)]; delete e.rank; }
  return out;
}

/** Pure: how well one text field matches one query word (0 = not at all). */
function fieldScore(text, w) {
  const t = normText(text);
  if (!t || !w) return 0;
  if (t === w) return 100;
  if (t.startsWith(w)) return 80;
  return (' ' + t).includes(' ' + w) ? 60 : 0; // a word's start only ("orn" is not Corners)
}
/** Pure: an entry's score for the query's words -- every word must match its label, its row's heading or an alias (the label
 *  weighs most); 0 = no match. */
export function entryScore(e, words) {
  let total = 0;
  for (const w of words) {
    const best = Math.max(fieldScore(e.label, w), fieldScore(e.rowLabel, w) - 5, fieldScore(e.title, w) - 2,
      ...e.aliases.map((a) => fieldScore(a, w) - 10), ...(e.options || []).map((o) => fieldScore(o, w) - 15),
      ...(e.where || []).map((p) => (w.length >= 3 ? fieldScore(p, w) - 40 : 0))); // its panel / card: a weak match ("grout" > Joint depth)
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}
/** Pure: the entries matching `query`, best first (a reachable one before one this board lacks, then the shorter title). */
export function searchSettings(query, index, limit = SEARCH_LIMITS.results) {
  const words = normText(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  return index.map((e) => ({ e, s: entryScore(e, words) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.e.need ? 1 : 0) - (b.e.need ? 1 : 0) || a.e.title.length - b.e.title.length)
    .slice(0, limit).map((x) => x.e);
}

/** The line to flash for a control: the smallest box holding it and its label, inside its row. */
function lineOf(el, doc) {
  const lab = (el.labels && el.labels[0]) || null;
  if (lab) { let a = lab.parentElement; while (a && !a.contains(el)) a = a.parentElement; if (a) return a; }
  return el.closest('[id$="Row"], .cad-slider-row, .cad-field, .relief-toggle') || el;
}
const tick = () => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

/** Scrolls `line` to the middle of its scroller, and again over the next frames while the layout settles (the Easy -> Full
 *  switch resizes the sheet a frame late, a rebuilt card grows): it stays where the user looks. */
function keepInView(line, ms = 700) {
  const centre = () => { if (line.isConnected && typeof line.scrollIntoView === 'function') line.scrollIntoView({ block: 'center' }); };
  centre();
  if (typeof requestAnimationFrame !== 'function' || typeof performance === 'undefined') return;
  const until = performance.now() + ms;
  let lastTop = null;
  const step = () => {
    if (!line.isConnected || performance.now() > until) return;
    const top = line.getBoundingClientRect().top;
    if (lastTop !== null && Math.abs(top - lastTop) > 1) centre();
    lastTop = line.getBoundingClientRect().top;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** Brings a brick block's card on screen (only if the card is not already showing this row in that block). */
async function showBrickBlock(el, tab) {
  const inCard = () => { const sec = el.closest('#layerStackCard .brick-sec'); return !!sec && sec.dataset.brickTab === tab; };
  if (inCard()) return true;
  const region = BRICK_REGIONS.find((r) => r.tab === tab);
  const layer = region ? editorLayers().find((l) => l && l.brickKind === region.layerKind) : null;
  await selectSidebarRow('bricks', layer ? layer.id : null);
  for (let i = 0; i < 4 && !inCard(); i++) await tick(); // the region's pick lands a frame later (FEATURE_TYPES.brick.pick)
  return inCard();
}
/** Brings a HOSTED block's card on screen (its first feature of a hosting type; a layer section: that feature's first layer). */
async function showHosted(el, h) {
  const inCard = () => !!el.closest('#layerStackCard');
  if (inCard()) return true;
  const hosts = hostsOf(h);
  const line = STACK_LINES.find((l) => hosts.includes(l.key));
  if (line) { openLayerStackItem(line.key); return inCard(); }
  const item = stackItems().find((i) => hosts.includes(i.type));
  if (!item) return false;
  openLayerStackItem(item.key);
  const T = FEATURE_TYPES[item.type];
  if (!inCard() && h.section === 'layer' && T.subRows) { const sub = T.subRows(item)[0]; if (sub) await selectSidebarRow(item.key, sub.id); }
  return inCard();
}

/** Brings a mirrored editor block's card on screen: its feature's row when that row's region holds the block, else the first
 *  layer row whose region does (a Lattice's Rails: a rails layer). */
async function showRegionGroup(el, x) {
  const inCard = () => !!el.closest('#layerStackCard');
  if (inCard()) return true;
  const item = stackItems().find((i) => i.type === x.type);
  if (!item) return false;
  if ((x.R.regions[x.R.regionOf(item, null)] || []).includes(x.g)) { openLayerStackItem(item.key); return inCard(); }
  const T = FEATURE_TYPES[x.type];
  const sub = (T.subRows ? T.subRows(item) : []).find((r) => (x.R.regions[x.R.regionOf(item, r.id)] || []).includes(x.g));
  if (sub) await selectSidebarRow(item.key, sub.id);
  return inCard();
}

/**
 * Jumps to a setting: `id` = an index entry's id (an element id); `brickTab` = its brick block (a row several blocks share, the
 * Brick type, says which). Resolves { ok, el } -- ok false with `why` when the row is not on this board or could not be shown.
 */
export async function jumpToRow(id, { brickTab = null, doc = document } = {}) {
  let el = doc.getElementById(id);
  if (!el) return { ok: false, why: 'not on the page' };
  const h = hostedOf(el);
  const tab = brickTab || Object.keys(BRICK_TAB_SECTIONS).find((t) => BRICK_TAB_SECTIONS[t].sections.some((s) => s.rows.some((r) => { const row = doc.getElementById(r); return row && row.contains(el); })));
  if (tab) {
    const rowId = BRICK_TAB_SECTIONS[tab].sections.flatMap((s) => s.rows).find((r) => { const row = doc.getElementById(r); return row && row.contains(el); });
    const why = brickNeed(tab, rowId);
    if (why) return { ok: false, why };
    await showBrickBlock(el, tab);
  } else if (h) {
    const why = hostNeed(h);
    if (why) return { ok: false, why };
    await showHosted(el, h);
  } else if (regionGroupOf(el)) {
    const x = regionGroupOf(el), why = typeNeed(x.type);
    if (why) return { ok: false, why };
    await showRegionGroup(el, x);
  }
  el = doc.getElementById(id) || el;
  const home = rowHome(el);
  if (!home || !home.section) return { ok: false, why: 'not in the sidebar' };
  revealSidebarSection(home.section, doc);
  // a Full-only row in Easy: the header's own switch, as the foot's "Show all" (a changed Full row already shows: no switch)
  if (getUiTier() === 'easy') {
    const panel = doc.querySelector(`.cad-sidebar .panel.${home.section}`);
    if (panel) stampTiers(doc, panel);
    if (el.closest('[data-tier="full"]:not([data-easy-reveal])')) setUiTier('full', doc);
  }
  // the folds around it, outermost first, each by its own head (in place)
  const folds = [];
  for (let a = el.parentElement; a && !a.matches('.cad-sidebar'); a = a.parentElement) {
    for (const u of SEARCH_UNFOLD) { const head = a.matches(u.box) ? a.querySelector(u.head) : null; if (head) { folds.unshift(head); break; } }
  }
  for (const head of folds) { if (shown(el)) break; head.click(); }
  const line = lineOf(el, doc);
  keepInView(line);
  line.removeAttribute(FLASH_ATTR);
  void line.offsetWidth; // a second jump to the same row flashes again
  line.setAttribute(FLASH_ATTR, '');
  setTimeout(() => line.removeAttribute(FLASH_ATTR), SEARCH_LIMITS.flashMs);
  return { ok: true, el: line };
}

let _s = null;

/** Mounts the box under the category tabs (#easyView; the sidebar's top when there is none). */
export function initSettingsSearch(doc = document) {
  const sidebar = doc.querySelector('.cad-sidebar');
  if (!sidebar || doc.getElementById('settingsSearch')) return null;
  const mk = (tag, cls, id) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (id) e.id = id; return e; };
  const box = mk('div', 'settings-search', 'settingsSearch');
  box.setAttribute('role', 'search');
  const field = mk('div', 'settings-search-field');
  const input = mk('input', 'settings-search-input', 'settingsSearchInput');
  Object.assign(input, { type: 'search', placeholder: 'Find a setting (grout, corners\u2026)', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Find a setting');
  input.setAttribute('aria-controls', 'settingsSearchResults');
  field.append(uiIconEl('search', { doc, className: 'settings-search-icon' }), input);
  field.addEventListener('click', () => input.focus());
  const chips = mk('div', 'settings-search-chips', 'settingsSearchChips'); chips.hidden = true;
  const list = mk('div', 'settings-search-results', 'settingsSearchResults'); list.hidden = true;
  list.setAttribute('role', 'listbox');
  box.append(field, chips, list);
  const view = doc.getElementById('easyView');
  const tabs = view && view.querySelector('#easyTabs');
  if (tabs) tabs.insertAdjacentElement('afterend', box); else sidebar.insertBefore(box, sidebar.firstChild);
  _s = { doc, box, input, list, chips, index: null };

  const index = () => (_s.index || (_s.index = searchIndex(doc)));
  input.addEventListener('focus', () => { _s.index = null; render(); });
  input.addEventListener('input', () => render());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; render(); input.blur(); }
    else if (e.key === 'Enter') { const b = list.querySelector('.settings-search-result:not(:disabled)'); if (b) { e.preventDefault(); b.click(); } }
    else if (e.key === 'ArrowDown') { const b = list.querySelector('.settings-search-result'); if (b) { e.preventDefault(); b.focus(); } }
  });
  function render() {
    const q = input.value;
    const hits = searchSettings(q, index());
    list.replaceChildren(...hits.map((e) => resultButton(e, doc)));
    list.hidden = !normText(q);
    if (!hits.length && normText(q)) list.append(Object.assign(mk('div', 'settings-search-empty'), { textContent: 'No setting by that name' }));
    const ids = normText(q) ? [] : SEARCH_SUGGESTIONS.flatMap((f) => f(doc) || []);
    const sugg = ids.map((id) => index().find((e) => e.id === id)).filter(Boolean);
    chips.replaceChildren(...sugg.map((e) => resultButton(e, doc, 'settings-search-chip')));
    chips.hidden = !sugg.length;
  }
  return _s;
}

function resultButton(e, doc, cls = 'settings-search-result') {
  const b = doc.createElement('button');
  b.type = 'button'; b.className = cls;
  b.setAttribute('role', 'option');
  if (e.id) b.dataset.searchTarget = e.id;
  if (e.brickTab) b.dataset.searchBrickTab = e.brickTab;
  const t = doc.createElement('span'); t.className = 'settings-search-title'; t.textContent = e.title;
  b.append(t);
  if (cls === 'settings-search-result') {
    const w = doc.createElement('span'); w.className = 'settings-search-where'; w.textContent = e.where.join(' \u203a ');
    b.append(w);
  }
  if (e.need || !e.id) {
    b.disabled = true;
    const why = doc.createElement('span'); why.className = 'settings-search-why'; why.textContent = e.need || 'Not on this board';
    b.append(why);
    b.title = e.need || '';
  } else {
    b.addEventListener('click', async () => {
      if (_s) { _s.input.value = ''; _s.list.hidden = true; _s.list.replaceChildren(); _s.input.blur(); }
      await jumpToRow(e.id, { brickTab: e.brickTab, doc });
    });
  }
  return b;
}

/** Tests only. */
export function _resetSettingsSearchForTests() { _s = null; }
