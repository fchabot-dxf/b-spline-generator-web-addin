/**
 * brick-tab-sections.js -- Fred (2026-10-07, Brick-tab mockup v2: "Yes, build it"; "organise the params into actual
 * sections"; "color coded"; "sections are unique"): each Brick-editor tab shows its settings as its OWN foldable,
 * colour-coded sections, declared once here.
 *
 * BRICK_TAB_SECTIONS: per tab (the Brick tab strip's ids: 'general' + the tool ids), the sections in reading order --
 * a title (unique within the tab), a KIND (its colour, section-themes.js BRICK_SECTION_THEMES: one kind = one colour in
 * every tab) and the rows (element ids) it holds. A row lives in exactly one tab, except SHARED_ROWS -- the per-element
 * rows every element tab shows (the set, the joint width): one DOM node, moved into the active tab's section on each
 * tab switch. `titleOf` names the label the section's title replaces (hidden). A section whose rows are all hidden
 * (e.g. Corners on a band-less frame) hides too, so no title ever stands over an empty body.
 */
import { themeBrickSection } from './section-themes.js';
import { FRAME_LABELS } from '../core/frame-labels.js';
import { createDrawerTree } from './drawer-tree.js';
import { declareCardMirror } from './card-mirror.js';

const sec = (id, title, kind, rows, extra = {}) => Object.freeze({ id, title, kind, rows: Object.freeze(rows), ...extra });
// Fred 2026-10-11 (per-pattern defaults): an element's size and joint (width, depth, profile) -- its pattern's defaults
// unless overridden there (main/brick-panel.js ELEMENT_LOOK_RESETS)
const JOINT = ['brickSizeBlock', 'brickGroutWidthRow', 'brickGroutDepthRow', 'brickGroutSpacingHint'];
// Fred 2026-10-15 (colour plan): an element's colours -- its roles (main/brick-panel.js renderColourRow) and its grout
const COLOUR = () => sec('colour', 'Colour', 'brick-colour', ['brickColourRow', 'brickGroutPaintRow']);

export const BRICK_TAB_SECTIONS = Object.freeze({
  general: Object.freeze({ host: 'brickSharedLayout', after: null, sections: Object.freeze([
    sec('look', 'Look · every element', 'brick-look', ['brickLookModeRow']), // Fred 2026-10-15: the grout colour moved to each element's Colour
    // brick regions (Fred 2026-12-25): the board-wide Set, Brick colour and Grout colour (main/brick-panel.js BRICK_QUICK_SETTINGS)
    sec('board', 'Set & colours · every element', 'brick-colour', ['brickBoardLookRow']),
    sec('crumble', 'Crumble', 'brick-crumble', ['brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow']),
    sec('random', 'Randomness', 'brick-random', ['brickSeedRow']),
  ]) }),
  wall: Object.freeze({ host: 'brickWallSection', after: 'brickWallAreaHint', sections: Object.freeze([
    sec('pattern', 'Pattern', 'brick-pattern', ['brickWallPatternRow', 'brickWallRotationRow', 'brickLargeStonesRow'], { titleOf: 'brickWallPatternLabel' }),
    sec('bricks', 'Bricks', 'brick-bricks', ['brickSharedSet']),
    COLOUR(),
    sec('accent', 'Accent relief', 'brick-accent', ['brickWallAccentRow', 'brickAccentActionsRow', 'brickPatternBuilder', 'brickAccentLevelRow'], { titleOf: 'brickWallAccentLabel' }),
    sec('height', 'Height', 'brick-height', ['brickRusticRow_wall', 'brickLevelRow_wall', 'brickEdgeTaperRow']), // + Edge taper (Fred 2026-10-11), shared
    sec('joint', 'Size & joint', 'brick-joint', JOINT),
  ]) }),
  frame: Object.freeze({ host: 'brickFrameSection', after: 'brickElementLabel_frame', sections: Object.freeze([
    sec('bands', 'Bands', 'brick-pattern', ['brickFramePresetRow', 'brickFrameOffsetRow', 'brickFrameBandsNoteRow', 'brickFrameBandPatternRow']), // + Offset from frame (where the bands start)
    sec('bricks', 'Bricks', 'brick-bricks', ['brickSharedSet']),
    COLOUR(),
    // Fred 2026-10-11: the Corners picker is retired (a preset bundles its corner) -- the section holds the fan-centre row alone
    sec('fanCentre', 'Fan centre', 'brick-fan-centre', ['brickFrameFanCentreRow'], { titleOf: 'brickFrameFanCentreLabel' }), // T86 item 16e
    sec('height', 'Height', 'brick-height', ['brickLevelRow_frame', 'brickEdgeTaperRow']),
    // item 9 (Fred: the frame crumbles by the wall's rule; the inset window's brick surround)
    // (titled for what it is: General has the board-wide 'Crumble' -- advisor audit 2026-11-27, two sections one name)
    sec('crumble', 'Frame crumble', 'brick-crumble', ['brickFrameCrumbleRow']),
    sec('surround', 'Window surround', 'brick-surround', ['brickWindowSurroundRow'], { titleOf: 'brickSurroundLabel' }),
    sec('joint', 'Size & joint', 'brick-joint', JOINT),
  ]) }),
  // the context bar (owner 2026-11-27): the Brush's next-stroke settings (Profile, Orientation, Width / pattern, Rustic) and
  // the Raised brush's Mode + Level are the tool's row of the bar (main/editor-tool-bar.js), not sections; the Brush's Accent
  // row (a grid of icons + its level) is too big for the bar ("if it's too big we'll keep them in the sidebar"): its section
  brush: Object.freeze({ host: 'brickBrushSection', after: 'brickElementLabel_brush', sections: Object.freeze([
    sec('bricks', 'Bricks', 'brick-bricks', ['brickSharedSet']),
    COLOUR(),
    sec('accent', 'Accent relief', 'brick-accent', ['brickBrushAccentRow']),
    // brick regions (Fred 2026-12-25): the merged Raised brush's Level + mode (main/brick-panel.js BRUSH_RAISED)
    sec('height', 'Height', 'brick-height', ['brickRaisedLevelRow', 'brickRaisedModeRow', 'brickEdgeTaperRow']),
    sec('joint', 'Size & joint', 'brick-joint', JOINT),
  ]) }),
  // the Stripe tool's brick STYLES for its A / B / C runs (main/brick-panel.js renderStripeBrickStyles): thumbnails, too big
  // for the context bar (its other Stripe settings are there) -- its section in the Stripe tool's panel host
  stripe: Object.freeze({ host: 'brickStripeSection', after: null, sections: Object.freeze([
    sec('styles', 'Brick styles', 'brick-pattern', ['stripeBrickStyles']),
  ]) }),
});

/** Brick regions (Fred 2026-12-25, "bricks = regions, not tools"): a brick layer's three REGIONS, each showing ITS tab's
 *  sections above -- in the editor (its row in Layers, or a tap on one of its bricks) and, the same sections moved in, in the
 *  main app's card (main/layer-stack.js HOSTED). No region = the Bricks row = General. `layerKind`: the region's layer
 *  (editor/layers.js BRICK_KIND_LAYERS). */
export const BRICK_REGIONS = Object.freeze([
  Object.freeze({ id: 'wall', label: 'Wall', layerKind: 'wall', tab: 'wall' }),
  Object.freeze({ id: 'frame', label: FRAME_LABELS.brick, layerKind: 'frame', tab: 'frame' }),
  Object.freeze({ id: 'strokes', label: 'Strokes', layerKind: 'brush', tab: 'brush' }),
]);
/** The region a brick layer kind (wall / frame / brush) stands for, or null. */
export const regionOfLayerKind = (kind) => BRICK_REGIONS.find((r) => r.layerKind === kind) || null;
/** The element holding a region's sections (null: General's) -- what the main app's card shows for that row. */
export const brickRegionHost = (region) => (region ? BRICK_TAB_SECTIONS[region.tab] : BRICK_TAB_SECTIONS.general).host;

/** The region a main-app card stands for (main/layer-stack.js card spec: its layer row's region), null = the Bricks row. */
export function brickRegionOfCard(spec) {
  if (!spec || spec.sub == null || !spec.item) return null;
  const l = (spec.item.ref || []).find((x) => String(x.id) === String(spec.sub));
  return l ? regionOfLayerKind(l.brickKind) : null;
}
// The Bricks card MIRRORS the editor's panels (main/card-mirror.js): a region row = that region's sections, the Bricks row =
// General's; the panel then edits that region (main/brick-panel.js selectBrickRegion)
declareCardMirror('brick', {
  panels: (spec) => [brickRegionHost(brickRegionOfCard(spec))],
  all: () => [...BRICK_REGIONS.map(brickRegionHost), brickRegionHost(null)],
  folds: (node) => syncBrickSectionFolds(node),
  select: (spec, isCurrent = () => true) => import('./brick-panel.js').then((bp) => {
    if (!isCurrent()) return;
    const want = brickRegionOfCard(spec);
    if ((bp.activeBrickRegion() || null) !== want) bp.selectBrickRegion(want ? want.id : null);
  }),
});

/** The rows more than one tab declares (derived, never typed): moved into the active tab's section on a tab switch. */
export const SHARED_ROWS = Object.freeze((() => {
  const seen = new Map();
  for (const def of Object.values(BRICK_TAB_SECTIONS)) for (const s of def.sections) for (const r of s.rows) seen.set(r, (seen.get(r) || 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([r]) => r);
})());

/** Redesign phase 4 (Fred's mockups, shots/seatD/redesign/mock_Brick_*): the Brick drawer is ONE collapse tree. A branch
 *  holds its declared `hosts` (the element's own section host, the colour sections above inside it, unchanged) under a
 *  header: a caret, the title, a short `summary`. `armsTool` (advisor 2026-10-14, pick A): an ELEMENT branch opens by
 *  arming its tool -- an accordion in step with the tool row, because an element's settings (the shared rows above:
 *  Bricks, Joint) follow the ARMED tool; the free branches (General, Layers) fold on their own and are remembered per
 *  device. `headerId`: the header keeps a retired control's id (the General tab's), for the brick matrix.
 *  Fred 2026-11-24 (phone: the tool row and the element headers below it were the same choices twice): `armedOnly` --
 *  below the tool row only the ARMED tool's card shows (its title the row's label), plus General and Layers, like the
 *  Height tab. Scissors (no settings) shows no element card; Stripe keeps Brush's (its tabOf).
 *  Fred 2026-11-24 (editor cards, one style: "no cards inside cards"): the element and General branches are `flat`
 *  (main/drawer-tree.js) -- their coloured sections ARE the cards, one level; the element's sub-tools and label sit above
 *  them under the tool row; General keeps a plain fold heading (brickTab_general). Layers stays a card. */
const branch = (id, title, summary, hosts, extra = {}) => Object.freeze({ id, title, summary, hosts: Object.freeze(hosts), ...extra });
export const BRICK_DRAWER_TREE = Object.freeze([
  branch('wall', 'Wall', 'pattern · stones · accents', ['brickWallSection'], { armsTool: 'wall', flat: true }),
  branch('frame', FRAME_LABELS.brick, 'bands · fan centre · crumble', ['brickFrameSection'], { armsTool: 'frame', flat: true }),
  branch('brush', 'Brush', 'stroke · accents', ['brickBrushSection', 'brickStripeSection'], { armsTool: 'brush', flat: true }),
  // brick regions (Fred 2026-12-25): General is the Bricks row's -- shown while no region is selected (a region shows its own)
  branch('general', 'General', 'brick size · look · crumble', ['brickSharedLayout'], { headerId: 'brickTab_general', flat: true,
    showWhen: () => _treeArmed === 'general' }),
  // (the Layers card retired with the editor layer stack, Fred 2026-11-24: the stack above the panel lists the layers)
]);
// the free branches a device starts with: General folded (the Layers card retired: the editor layer stack lists them)
export const BRICK_TREE_DEFAULT_OPEN = Object.freeze([]);
let _treeArmed = null; // the tab the tree was last synced for (syncBrickDrawerTree): 'general' = no region
export const BRICK_TREE_OPEN_KEY = 'bspline.brick.drawerOpen';
export const brickBranchDomId = (id) => `brickBranch_${id}`;

// the tree itself: main/drawer-tree.js (one mechanism for the Brick, Draw and Lattice trees)
export const BRICK_TREE = createDrawerTree({ id: 'brickDrawerTree', branches: BRICK_DRAWER_TREE, openKey: BRICK_TREE_OPEN_KEY,
  defaultOpen: BRICK_TREE_DEFAULT_OPEN, branchDomId: brickBranchDomId, armedOnly: true });
/** Builds the Brick tree inside `container`; `onArm(toolId)` arms a tool (brick-panel.js selectTool). */
export const buildBrickDrawerTree = (container, onArm, doc) => BRICK_TREE.build(container, onArm, doc);
/** Opens branch `id` (an element branch only when its tool is armed) and scrolls it into view. */
export const openBrickBranch = (id) => BRICK_TREE.open(id);
/** The caret: folds / unfolds branch `id`. */
export const toggleBrickBranch = (id) => BRICK_TREE.toggle(id);
/** Each branch's open state for the armed tool (a tool switch unfolds the new tool's branch). */
export const syncBrickDrawerTree = (armedTool) => { _treeArmed = armedTool; BRICK_TREE.sync(armedTool); };

/** Which sections are open is remembered per device -- the SAME store as the main sidebar's sections (the palette's
 *  PANEL_OPEN_KEY), keyed by the section's own `panel-<key>` class. */
export const BRICK_SECTION_OPEN_KEY = 'bspline.sidebar.openPanels';

export const sectionDomId = (tab, id) => `brickSec_${tab}_${id}`;
const panelKey = (tab, id) => `panel-bricksec-${tab}-${id}`;
/** The main app's card (main/layer-stack.js HOSTED: the region's sections moved in) folds its sections as the sidebar's
 *  groups do (.panel-sub): their open state remembered apart from the editor's, the region's pattern opening by default
 *  (Fred 2026-12-25: "Pattern/Bands open by default, others folded"); in the editor every section starts open. */
export const BRICK_CARD_OPEN_DEFAULT = Object.freeze(['pattern', 'bands']);
const inCard = (shell) => !!(shell.closest && shell.closest('.layer-card'));
const shellKey = (shell) => (inCard(shell) ? `panel-bricksec-card-${shell.dataset.brickTab}-${shell.dataset.brickSection}`
  : panelKey(shell.dataset.brickTab, shell.dataset.brickSection));

const _state = { doc: null, active: null, missing: [], observer: null, syncing: false };

function _readOpen() {
  try { return JSON.parse(localStorage.getItem(BRICK_SECTION_OPEN_KEY) || '{}') || {}; } catch (_) { return {}; }
}
function _setOpen(shell, open) {
  shell.querySelector(':scope > .panel-header').classList.toggle('collapsed', !open);
  shell.querySelector(':scope > .panel-body').classList.toggle('hidden', !open);
  shell.classList.toggle('collapsed', !open && shell.classList.contains('panel-sub'));
}
/** Every section under `root` folded for where it is now (the main app's card: a .panel-sub group, its own remembered
 *  state, else BRICK_CARD_OPEN_DEFAULT; the editor: its own remembered state, else open). */
export function syncBrickSectionFolds(root) {
  if (!root || !root.querySelectorAll) return;
  const saved = _readOpen();
  const shells = root.classList && root.classList.contains('brick-sec') ? [root] : [...root.querySelectorAll('.brick-sec')];
  for (const shell of shells) {
    const card = inCard(shell);
    shell.classList.toggle('panel-sub', card);
    const key = shellKey(shell);
    const open = typeof saved[key] === 'boolean' ? saved[key] : (card ? BRICK_CARD_OPEN_DEFAULT.includes(shell.dataset.brickSection) : true);
    _setOpen(shell, open);
  }
}
function _toggle(shell) {
  const open = shell.querySelector(':scope > .panel-body').classList.contains('hidden');
  _setOpen(shell, open);
  try {
    const saved = _readOpen();
    saved[shellKey(shell)] = open;
    localStorage.setItem(BRICK_SECTION_OPEN_KEY, JSON.stringify(saved));
  } catch (_) { /* storage unavailable: nothing remembered */ }
}

function _build(doc) {
  const missing = [];
  const saved = _readOpen();
  for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
    const host = doc.getElementById(def.host);
    if (!host) { missing.push(def.host); continue; }
    let anchor = def.after ? doc.getElementById(def.after) : null;
    if (anchor && anchor.parentNode !== host) anchor = null;
    for (const s of def.sections) {
      const shell = doc.createElement('div');
      shell.id = sectionDomId(tab, s.id);
      shell.className = `panel brick-sec ${panelKey(tab, s.id)}`;
      shell.dataset.brickTab = tab;
      shell.dataset.brickSection = s.id;
      shell.dataset.kind = s.kind;
      const head = doc.createElement('div');
      head.className = 'panel-header';
      head.textContent = s.title;
      head.addEventListener('click', () => _toggle(shell));
      const body = doc.createElement('div');
      body.className = 'panel-body';
      shell.append(head, body);
      if (anchor) anchor.after(shell); else host.prepend(shell);
      anchor = shell;
      for (const r of s.rows) {
        const row = doc.getElementById(r);
        if (!row) { missing.push(r); continue; }
        if (!row.closest('.brick-sec')) body.appendChild(row); // a shared row parks in the first tab declaring it
      }
      if (s.titleOf) doc.getElementById(s.titleOf)?.classList.add('brick-sec-title-label');
      themeBrickSection(shell, s.kind);
      const key = panelKey(tab, s.id);
      if (typeof saved[key] === 'boolean') _setOpen(shell, saved[key]);
    }
  }
  return missing;
}

const _isHidden = (el) => el.style.display === 'none' || el.classList.contains('hidden') || el.classList.contains('brick-sec-title-label');
/** A row counts as shown when it is not hidden itself and, if it has element children, at least one of them shows. */
function _rowShown(el) {
  if (_isHidden(el)) return false;
  const kids = [...el.children];
  return kids.length === 0 || kids.some((k) => !_isHidden(k));
}

/** A section's body holds at least one control on screen (advisor audit 2026-11-27: Window surround showed with a hint and
 *  no control while the frame has no inset window -- a section with nothing to set hides). */
function _controlShown(body) {
  return [...body.querySelectorAll('button, input:not([type="hidden"]), select, textarea')].some((c) => {
    for (let n = c; n && n !== body; n = n.parentElement) if (n.hidden || _isHidden(n)) return false;
    return true;
  });
}
/** Each section shows only in its own tab (General's always: its own branch), and only while at least one of its rows shows
 *  a control. */
export function syncBrickSectionVisibility(doc = _state.doc) {
  if (!doc) return;
  _state.syncing = true;
  try {
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
      for (const s of def.sections) {
        const shell = doc.getElementById(sectionDomId(tab, s.id));
        if (!shell) continue;
        const body = shell.querySelector(':scope > .panel-body');
        // phase 4: General's sections live in the General branch (its fold hides them), shown whatever tool is armed
        const show = (tab === _state.active || tab === 'general') && [...body.children].some(_rowShown) && _controlShown(body);
        const want = show ? '' : 'none';
        if (shell.style.display !== want) shell.style.display = want;
      }
    }
  } finally {
    _state.syncing = false;
  }
}

/** Show tab `tabKey`'s sections ('general' or a tool id; a tool without sections shows none): builds them once per
 *  document, moves the shared rows into the active tab's sections, then syncs which sections show. Returns the
 *  declared rows/hosts missing from the page (empty when the page matches the declaration). */
export function applyBrickTabSections(tabKey, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return [];
  if (_state.doc !== doc || !doc.querySelector('.brick-sec')) {
    _state.doc = doc;
    _state.missing = _build(doc);
    if (_state.observer) _state.observer.disconnect();
    const root = doc.getElementById('editorBrickPanel');
    if (root && typeof MutationObserver !== 'undefined') {
      // a row shown / hidden by its own sync (Corners, Rustic, Large stones...) re-decides its section
      _state.observer = new MutationObserver(() => { if (!_state.syncing) syncBrickSectionVisibility(doc); });
      _state.observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }
  }
  _state.active = tabKey;
  const def = BRICK_TAB_SECTIONS[tabKey];
  if (def) {
    for (const s of def.sections) {
      const body = doc.getElementById(sectionDomId(tabKey, s.id))?.querySelector(':scope > .panel-body');
      if (!body) continue;
      for (const r of s.rows) if (SHARED_ROWS.includes(r)) { const row = doc.getElementById(r); if (row) body.appendChild(row); }
    }
  }
  syncBrickSectionVisibility(doc);
  return _state.missing;
}

/** The tab a control's section belongs to ('general' / a tool id), or null when the control sits in no section. */
export function brickTabOfControl(el) {
  const shell = el && el.closest ? el.closest('.brick-sec') : null;
  return shell ? shell.dataset.brickTab : null;
}
