/**
 * lattice-side-column.js — UI2 (Fred: colour-coded lattice panel
 * sections, Generate pinned, hide Shape Lattice's "Fill seed") + UI2
 * AMEND 2, which REPLACES the original ask's simple "pin Generate in
 * its own panel" mechanism (Fred: "maybe the right hand panel is the
 * only panel then"): on DESKTOP there is ONE right-hand column
 * (#editorLayersPanel). It always holds the Layers list; when a tool
 * with its own settings panel is active (Lattice, Shape Lattice), that
 * panel's content MOUNTS into the SAME column instead of opening a
 * second, separate middle column: [pinned Generate] -> [Layers,
 * scrolls] -> [the tool's settings, scrolls] -> [Unprotect all]. No tool
 * active -> the column shows just Layers, exactly as it always has.
 *
 * HARD CONSTRAINT (stated in both the original dispatch and AMEND 2):
 * no edits to bspline_gen_palette.html — seat B owns that markup in
 * lane-b (T73); a markup change here would be a merge conflict. Every
 * piece of this is CSS (styles/editor.css) plus this ONE runtime
 * module — mounting is a plain DOM move (appendChild/insertBefore) of
 * nodes that already exist in the page, at runtime, never a template
 * change.
 *
 * The Art tabs (Fred's OK on mockup v2, "what's stripe and brick?"): the phone drawer's own tool | panel tab pair is
 * retired, so the mount applies on EVERY viewport -- a phone gets the same one column as desktop: [the panel's pinned
 * head: tab strip, tools, Generate] -> [Layers] -> [the tool's settings]. Artwork's Stripe panel mounts the same way.
 * A body another tab hosts (EDITOR_TABS `modeHosts`: the Brick tab's Stripe) is only ever moved back from THIS column,
 * never pulled out of that host.
 */
import { createDrawerTree, paintCaret } from '../main/drawer-tree.js';
import { el, on } from './dom.js';
import { uiIconHtml } from '../core/icons.js';
import { GUIDE_STROKE } from './editor-guides.js';
import { EDITOR_MOBILE_QUERY as MOBILE_QUERY, EDITOR_LANDSCAPE_PHONE_QUERY as LANDSCAPE_PHONE_QUERY } from './breakpoints.js'; // the editor's own (phone < 768 px)

// =========================================================================
// 1. Section colour-coding (Fred picked option B from the mockup).
// =========================================================================

/** Declared ONCE: section title -> colour KIND. Anything not listed here
 *  falls through to 'neutral' (Add, Colors, Widths, Seed, Fill seed...).
 *  The dispatch's own wording named "Contour/Border/Shape" for the
 *  outer-shape kind; 'Boundary' used to share it too, but T81 item 2
 *  (Fred screenshot: "boundary and contour have the same color code")
 *  gives it its own 'boundary' kind — it's the Size W×H outer EXTENT
 *  (the dashed-black guide, editor-guides.js), a genuinely different
 *  thing from the Contour/Shape/Border section's own drawn silhouette. */
// Fred 2026-12-25 (regions): the Contour region's two groups -- Boundary (what the lattice fills) and Outline -- are the
// contour's green; Lattice and Look stay neutral.
export const SECTION_KIND_BY_TITLE = {
  'Grid & rails': 'rails',
  'Rails': 'rails',
  'Ties': 'ties',
  'Nodes': 'nodes',
  'Contour': 'contour',
  'Border': 'contour',
  'Shape': 'contour',
  'Boundary': 'contour',
  'Outline': 'contour',
};
const DEFAULT_KIND = 'neutral';

export function sectionKindForTitle(title) {
  return SECTION_KIND_BY_TITLE[(title || '').trim()] || DEFAULT_KIND;
}

/** Same bold-span-first-child detection editor-drawer.js's own
 *  _makeSectionsCollapsible already established for "what counts as a
 *  section" — tags every direct child of `bodyEl` that matches with
 *  `data-lattice-section="<kind>"`; CSS (styles/editor.css) does the
 *  actual tint/bar/title-colour look from that attribute alone. */
function _tagSections(bodyEl) {
  for (const section of Array.from(bodyEl.children)) {
    const label = section.firstElementChild;
    if (!label || label.tagName !== 'SPAN') continue;
    if (!/font-weight:\s*600/.test(label.getAttribute('style') || '')) continue;
    section.dataset.latticeSection = sectionKindForTitle(label.textContent);
  }
}

/** The pattern's contour colour has no swatch anywhere in the UI (only
 *  rails/ties/nodes are user-editable, via the Colors row) — it's always
 *  PATTERN_DEFAULTS.colors.contour (editor-lattice-pattern.js). Fixed
 *  here rather than imported, to keep this module's only coupling to the
 *  rest of the editor at the DOM-id level (same reasoning every other
 *  panel-decorator module in this codebase already keeps import-light). */
const CONTOUR_COLOR_RGB = { r: 0x2e, g: 0x7d, b: 0x32 };

/** T81 item 2: the Boundary section's colour is the dashed-black guide's
 *  OWN declared colour (editor-guides.js's `GUIDE_STROKE.color`, "Fred
 *  (L1 ruling): dashed BLACK") — one source, not a second black literal. */
const BOUNDARY_COLOR_RGB = _hexToRgb(GUIDE_STROKE.color) || { r: 0, g: 0, b: 0 };

const SWATCH_IDS_BY_PANEL = {
  editorShapeLatticePanel: { rails: 'shapeLatticeColorRails', ties: 'shapeLatticeColorTies', nodes: 'shapeLatticeColorNodes' },
};

const FALLBACK_RGB = { r: 136, g: 136, b: 136 };

/** properties-lattice.js/properties-shape-lattice.js write the swatch's
 *  colour as `swatchEl.style.background = colors.rails` (a hex string
 *  from PATTERN_DEFAULTS.colors, e.g. "#c62828"). Reads `.style.
 *  backgroundColor` directly (NOT getComputedStyle, which needs a real
 *  layout engine some lightweight DOM environments don't fully provide)
 *  and accepts either hex or rgb()/rgba() — real browsers normalize a
 *  `.style.background =` hex assignment to rgb() when read back via
 *  `.style.backgroundColor`, but that normalization isn't guaranteed in
 *  every environment this module might run test-side, so both forms are
 *  parsed rather than assumed. */
/** `#rrggbb` -> `{r,g,b}`, or null if `hex` isn't that shape. Declared once
 *  (T81 item 2) so BOUNDARY_COLOR_RGB (below) and _readSwatchRgb's own hex
 *  branch share the ONE hex parse rather than two copies. */
function _hexToRgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function _readSwatchRgb(swatchEl) {
  const raw = (swatchEl.style.backgroundColor || swatchEl.style.background || '').trim();
  const hex = _hexToRgb(raw);
  if (hex) return hex;
  const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(raw);
  if (rgbMatch) return { r: +rgbMatch[1], g: +rgbMatch[2], b: +rgbMatch[3] };
  return FALLBACK_RGB;
}

/** Sets BOTH the solid colour (the section's left bar + title text) and
 *  a ~12% tint (the section's own background) as CSS custom properties
 *  on `bodyEl` itself — inherited by every tagged section inside it
 *  regardless of which parent `bodyEl` currently lives under (its own
 *  panel, or mounted into the side column), so colour tracking survives
 *  the AMEND 2 mount/unmount moves for free. */
function _applyKindColor(bodyEl, kind, { r, g, b }) {
  // + the region's draw action in the bar (its icon reads the same properties: the lattice's own kind colours)
  const row = el('toolLattice');
  for (const node of row ? [bodyEl, row] : [bodyEl]) {
    node.style.setProperty(`--kind-${kind}`, `rgb(${r}, ${g}, ${b})`);
    node.style.setProperty(`--kind-${kind}-tint`, `rgba(${r}, ${g}, ${b}, 0.12)`);
  }
}
const _colorSyncs = []; // each swatch's sync (re-run once the icon rows exist)

/** Live sync (Fred: the bar colour "follows the Colors row live") — a
 *  MutationObserver on each swatch's own `style` attribute, since
 *  properties-lattice.js/properties-shape-lattice.js already write
 *  `swatchEl.style.background = colors.rails` on every pattern
 *  read-back (layer switch, Generate, a colour pick) with no event of
 *  its own to listen for instead. Observing the swatch rather than
 *  hooking into those two modules keeps this file's ENTIRE UI2
 *  implementation in one place, per the dispatch's own "one decorator
 *  module" — no edits to either properties-*.js file. */
function _wireLiveColors(panelId, bodyEl) {
  _applyKindColor(bodyEl, 'contour', CONTOUR_COLOR_RGB);
  _applyKindColor(bodyEl, 'boundary', BOUNDARY_COLOR_RGB); // T81 item 2
  const swatchIds = SWATCH_IDS_BY_PANEL[panelId];
  if (!swatchIds) return;
  for (const [kind, id] of Object.entries(swatchIds)) {
    const swatchEl = el(id);
    if (!swatchEl) continue;
    const sync = () => _applyKindColor(bodyEl, kind, _readSwatchRgb(swatchEl));
    sync();
    _colorSyncs.push(sync);
    new MutationObserver(sync).observe(swatchEl, { attributes: true, attributeFilter: ['style'] });
  }
}

// =========================================================================
// 2. Hide Shape Lattice's "Fill seed" section (Generate already rolls a
//    fresh fill seed on every press — see that section's own title bar).
// =========================================================================
function _hideSectionByTitle(bodyEl, title) {
  for (const section of Array.from(bodyEl.children)) {
    const label = section.firstElementChild;
    if (label && label.tagName === 'SPAN' && label.textContent.trim() === title) {
      section.style.display = 'none';
      return;
    }
  }
}

// =========================================================================
// 3. AMEND 2 — mount the active tool's panel content into the ONE
//    right-hand column (#editorLayersPanel) on desktop.
// =========================================================================

/** Declared ONCE — the column's own mount points, and which element of
 *  each tool panel goes into which one. Adding a third tool panel later
 *  (the dispatch's own "any other tool panel that today opens as its
 *  own middle column") is one more entry here, not new mount/unmount
 *  code. */
// `tab`: the editor tab (main/editor-tabs.js EDITOR_TABS id) that OWNS this mount. #editorLayersPanel
// is also shown by other tabs (the Brick tab shows it while no brick tool is picked), and the editor
// mode can stay 'lattice'/'shapeLattice' across a tab switch -- so a mount is scoped by tab too, or
// the lattice Generate sits pinned where the Brick tab's own Generate appears (Fred, 2026-10-04:
// "Generate in the Brick tab makes a lattice").
// Redesign phase 2: `tabs` -- the lattice panels are the LATTICE tab's; Stripe (the shared tool set) is in both art tabs.
// Fred 2026-12-25 ("Lattice = regions, not tools"): ONE panel, mounted whenever its tab shows -- no tool needs arming to
// see a setting or Regenerate. Keyed by the tab (lattice), not by an editor mode any more.
export const TOOL_PANEL_MOUNTS = {
  lattice: {
    tabs: ['lattice'],
    panelId: 'editorShapeLatticePanel',
    bodyId: 'editorShapeLatticePanelBody',
    footerId: 'editorShapeLatticePanelFooter',
    generateId: 'shapeLatticeGenerate',
    unprotectAllId: 'shapeLatticeUnprotectAll',
  },
  // (the Stripe settings' mount retired: they are the Stripe tool's row of the context bar, main/editor-tool-bar.js)
};

// Same shared breakpoint bucket editor-drawer.js's own landscape query
// and MOB5's compact-row CSS already use — "coarse+narrow (portrait) OR
// coarse+short (landscape)" is this app's one declared definition of
// "mobile," checked here rather than re-derived, so a future change to
// either breakpoint can't quietly leave this module disagreeing with
// the drawer about what counts as mobile.
const MOBILE_MEDIA_QUERY = `${MOBILE_QUERY}, ${LANDSCAPE_PHONE_QUERY}`; // audit tidy-up: breakpoints.js
function _isDesktop() {
  return !window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

// UI2-FIX (Fred, live screenshot on the merged AMEND 2: scrolled content
// — the Ties "Cells/Rails" row and controls above it — visibly peeked
// out from behind the pinned Generate bar). The BUTTON's own rounded
// corners (`.cad-btn-primary`'s `border-radius`) don't cover a full
// rectangular band — scrolled content shows through the corner gaps.
// Generate is wrapped in its OWN plain-rectangle slot div so the STICKY
// element is a full-width square backdrop, with the rounded button
// floating inside it, not the button itself. PINNED_SLOT_CLASS is kept
// as an identifying hook (closest() in _unmount, below) — the actual
// visual styling comes from `sticky-actions` (UI4 AMEND 4b: ONE shared
// pinned-action style, also applied to the main sidebar's own "Generate
// New Seed" card in bspline_gen_palette.html, layout-app.css). Its
// negative margins + top:-14px compensate for the `aside` tag rule's own
// 14px padding on THIS column too (#editorLayersPanel is itself an
// `<aside>`) — confirmed live: without it, "Grid & rails"'s own title
// bar peeked through a 14px gap above Generate while scrolled, the exact
// bug Fred reported on the main sidebar's card.
const PINNED_SLOT_CLASS = 'lattice-side-column-pinned-slot';

let _mountedMode = null;

function _unmount(mode) {
  const cfg = TOOL_PANEL_MOUNTS[mode];
  if (!cfg) return;
  const panelEl = el(cfg.panelId);
  const bodyEl = el(cfg.bodyId);
  const footerEl = el(cfg.footerId);
  const generateEl = el(cfg.generateId);
  const unprotectAllEl = el(cfg.unprotectAllId);
  // generateEl is found by id regardless of which parent currently
  // wraps it — closest() unwraps it from the pinned slot before that
  // slot (created fresh on every _mount) is discarded below.
  const pinnedSlot = generateEl ? generateEl.closest('.' + PINNED_SLOT_CLASS) : null;
  // only from this column: a body another tab's modeHosts already took (Brick's Stripe section) stays there
  const column = el('editorLayersPanel');
  if (panelEl && bodyEl && column && column.contains(bodyEl)) panelEl.insertBefore(bodyEl, footerEl || null);
  if (footerEl && generateEl) footerEl.insertBefore(generateEl, footerEl.firstChild);
  if (footerEl && unprotectAllEl) footerEl.appendChild(unprotectAllEl);
  if (pinnedSlot) pinnedSlot.remove();
  // Clears the inline override this module itself added in _mount — the
  // panel goes back to relying purely on editor-ui.js's own
  // TOOLBAR_GROUPS `.hidden` class, same as before this module existed.
  if (panelEl) panelEl.style.display = '';
  _mountedMode = null;
}

function _mount(mode, layersPanelEl) {
  const cfg = TOOL_PANEL_MOUNTS[mode];
  if (!cfg) return;
  const panelEl = el(cfg.panelId);
  const bodyEl = el(cfg.bodyId);
  const generateEl = el(cfg.generateId);
  const unprotectAllEl = el(cfg.unprotectAllId);
  if (!panelEl || !bodyEl) return;
  const layersList = layersPanelEl.querySelector('.layers-list');
  // Order: [pinned Generate, in its own opaque slot or the panel's pinned head] -> [layers-header +
  // layers-list, untouched] -> [this tool's own settings body] -> [Unprotect all].
  // The Art tabs (mockup v2): a panel that declares a pinned head ([data-panel-head]: its tab strip + tools) takes
  // Generate into that head -- one pinned block, never two stacked sticky ones; _unmount's footer move takes it back.
  const head = layersPanelEl.querySelector(':scope > [data-panel-head]');
  if (generateEl && head) head.appendChild(generateEl);
  else if (generateEl) {
    const pinnedSlot = document.createElement('div');
    pinnedSlot.className = PINNED_SLOT_CLASS + ' sticky-actions';
    pinnedSlot.appendChild(generateEl);
    layersPanelEl.insertBefore(pinnedSlot, layersPanelEl.firstChild);
  }
  layersPanelEl.insertBefore(bodyEl, layersList ? layersList.nextSibling : null);
  if (unprotectAllEl) layersPanelEl.appendChild(unprotectAllEl);
  // The original middle column is now an empty shell (its own header +
  // now-vacated footer) — force it out of layout so the canvas reclaims
  // the width, regardless of what TOOLBAR_GROUPS' own `.hidden` class
  // (editor-ui.js) currently says for this mode.
  panelEl.style.display = 'none';
  _mountedMode = mode;
}

// The active editor tab, mirrored from main/editor-tabs.js's 'editorTabChanged' event (editor/ never
// imports main/). Starts at that module's own default tab.
let _activeTab = 'artwork';

/** The mount the active tab owns (the Lattice tab: the Lattice panel), else none -- whatever tool is armed. */
const _mountOfTab = (tab) => Object.keys(TOOL_PANEL_MOUNTS).find((k) => TOOL_PANEL_MOUNTS[k].tabs.includes(tab)) || null;

function _syncMount() {
  const layersPanelEl = el('editorLayersPanel');
  if (!layersPanelEl) return;
  const mode = _mountOfTab(_activeTab);
  const cfg = TOOL_PANEL_MOUNTS[mode];
  const wanted = !!cfg && cfg.tabs.includes(_activeTab); // every viewport (the drawer's tab pair is retired)
  // mounted but its body is elsewhere (a tab switch's modeHosts moved it home): mount it again
  const intact = !!cfg && _mountedMode === mode && layersPanelEl.contains(el(cfg.bodyId));
  if (_mountedMode && (_mountedMode !== mode || !wanted || !intact)) {
    _unmount(_mountedMode);
  }
  if (wanted && _mountedMode !== mode) {
    _mount(mode, layersPanelEl);
  }
  // Outside its own tab a lattice tool panel stays hidden entirely: editor-ui.js shows it by MODE,
  // and the mode can outlive a tab switch. In its tab, an unmounted panel is left to editor-ui.js
  // (cleared inline override); a mounted one stays hidden by _mount.
  for (const [key, c] of Object.entries(TOOL_PANEL_MOUNTS)) {
    const panelEl = el(c.panelId);
    if (!panelEl) continue;
    if (!c.tabs.includes(_activeTab)) panelEl.style.display = 'none';
    else if (_mountedMode !== key) panelEl.style.display = '';
  }
}

// =========================================================================
// 4. UI3 (Fred: "like in main side bar, make lattice section collapsible")
//    — collapsible sections, reusing the EXACT mechanism editor-drawer.js
//    used to own privately (bold-span-first-child sections, a real DOM-
//    node chevron, localStorage persistence keyed by title) — moved HERE
//    and un-gated from mobile-only, since this module already owns every
//    other "what counts as a lattice panel section" concern (_tagSections/
//    _wireLiveColors/_hideSectionByTitle above); collapsing is the SAME
//    declared pattern applied on BOTH desktop and mobile now, not a
//    second one. editor-drawer.js no longer wires this itself.
// =========================================================================
const SECTION_STATE_PREFIX = 'bspline.editor.drawerSection.'; // unchanged key: desktop and mobile share one remembered state per section title.

function _loadSectionOpen(label, defaultOpen) {
  try {
    const raw = localStorage.getItem(SECTION_STATE_PREFIX + label);
    return raw === null ? defaultOpen : raw === '1';
  } catch (_) {
    return defaultOpen;
  }
}
function _saveSectionOpen(label, open) {
  try { localStorage.setItem(SECTION_STATE_PREFIX + label, open ? '1' : '0'); } catch (_) { /* same as above */ }
}

/** Wires one section's label as a click-to-collapse toggle for the rest
 *  of its own children — used by the Shape / Segments sub-blocks and by
 *  `_makeLayersCollapsible` (the sections themselves are a collapse tree since phase 4: LATTICE_DRAWER_TREES) (the Layers
 *  header + list, a different DOM shape but the same behaviour). `title`
 *  is the persistence key; `label` gets the chevron + click handler;
 *  `body` is the list of sibling nodes the toggle shows/hides. */
function _wireCollapse(title, label, body, defaultOpen = true) {
  // Captured BEFORE any toggle ever runs — most of these rows declare
  // their own layout inline (`style="display:flex; ..."`, no CSS class
  // backing it), so `node.style.display = ''` does NOT restore "flex" the
  // way it would for a class-driven display; it just clears the inline
  // override entirely and the element falls back to its TAG's own
  // default (`block` for a bare `<div>`). Restoring the ORIGINAL captured
  // value (not bare '') is what editor-drawer.js's own prior version of
  // this already had to fix (MOB5: the Colors row's 3 swatches silently
  // stacked into a column on the very first render otherwise).
  const bodyOriginalDisplay = body.map((node) => node.style.display);
  const chevron = document.createElement('span');
  chevron.className = 'lattice-section-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  paintCaret(chevron, true); // the drawer's chevron (Lucide chevron-down), turned for folded below
  label.style.cursor = 'pointer';
  label.style.display = 'flex';
  label.style.alignItems = 'center';
  label.style.justifyContent = 'space-between';
  label.appendChild(chevron);

  const applyOpen = (open) => {
    body.forEach((node, i) => {
      node.style.display = open ? bodyOriginalDisplay[i] : 'none';
      // Item 13: a class too, for a row whose phone CSS forces its display with !important
      // (.panel-row-3 {display:grid !important}), which the inline none above can't beat.
      node.classList.toggle('lattice-section-folded', !open);
    });
    chevron.style.transform = open ? 'rotate(0deg)' : 'rotate(-90deg)';
  };
  let open = _loadSectionOpen(title, defaultOpen);
  applyOpen(open);
  on(label, 'click', () => {
    open = !open;
    applyOpen(open);
    _saveSectionOpen(title, open);
  });
}

/** Redesign phase 4 (Fred's mockups shots/seatD/redesign/mock_Lattice_*; advisor 2026-10-15: Colors + Widths are one
 *  "Look" branch): each lattice tool's panel is ONE collapse tree on the shared mechanism (main/drawer-tree.js) --
 *  it replaces UI3's per-section folds (Fred: "like in main side bar, make lattice section collapsible": still
 *  foldable, now as the tree every editor tab uses). A branch holds its declared section(s) (palette ids latticeSec_* /
 *  shapeSec_*); a one-section branch's own bold title is hidden (the branch says it). Not in a tree: the Add icon row
 *  (always shown, `data-no-collapse`) and the hidden Seed / Fill seed. `foldedOnPhone`: Fred, item 13 (the Shape
 *  Lattice panel was ~4 screens tall on a phone) -- the rarely used Boundary starts folded there. */
const sec = (id, title, summary, hosts) => Object.freeze({ id, title, summary, hosts: Object.freeze(hosts) });
/** Fred 2026-12-25 (regions, his mock lattice-mock2): the ONE Lattice panel's tree. Its branches are grouped by REGION --
 *  the selected row shows its own (main/layer-stack.js EDITOR_PANEL_SCOPES lattice.regions): the Lattice row its Lattice +
 *  Look, Rails / Ties / Nodes theirs, Contour its Boundary + Outline. Each branch's summary says what it holds (item 11). */
export const LATTICE_DRAWER_TREES = Object.freeze({
  lattice: Object.freeze({ treeId: 'latticeDrawerTree', prefix: 'latticeBranch_', openKey: 'bspline.lattice.drawerOpen', foldedOnPhone: Object.freeze([]),
    branches: Object.freeze([
      sec('lattice', 'Lattice', 'what each row changes', ['shapeSec_lattice']),
      sec('look', 'Look', 'colours · widths', ['shapeSec_look']),
      sec('rails', 'Rails', 'direction · anchor · spacing', ['shapeSec_rails']),
      sec('ties', 'Ties', 'count or density · span · gap', ['shapeSec_ties']),
      sec('nodes', 'Nodes', 'placement · size', ['shapeSec_nodes']),
      sec('contour', 'Boundary', 'board · shape · frame · area', ['shapeSec_contour']),
      sec('outline', 'Outline', 'show · colour · width · segment', ['shapeSec_outline']),
    ]) }),
});
const _latticeTrees = {};
/** The declared tree of a lattice tool's panel, built once into `bodyEl` (every branch open at first, but the ones
 *  folded on a phone). */
function _buildSectionTree(toolKey, bodyEl) {
  const def = LATTICE_DRAWER_TREES[toolKey];
  if (!def || !bodyEl) return;
  const defaultOpen = () => def.branches.map((b) => b.id).filter((id) => _isDesktop() || !def.foldedOnPhone.includes(id));
  const tree = _latticeTrees[toolKey] || (_latticeTrees[toolKey] = createDrawerTree({ id: def.treeId, branches: def.branches, openKey: def.openKey,
    defaultOpen, branchDomId: (id) => `${def.prefix}${id}` }));
  tree.build(bodyEl, () => {});
  for (const b of def.branches) {
    if (b.hosts.length !== 1) continue;
    const label = document.getElementById(b.hosts[0])?.firstElementChild;
    if (label && label.tagName === 'SPAN') label.classList.add('drawer-host-title');
  }
}

/** The two sub-blocks inside Contour that fold under their own small label: the silhouette's preset +
 *  sliders (Shape) and the per-segment controls (Segments). Folded by default on a phone. While Offset
 *  from frame is on, both blocks are inert (properties-shape-lattice.js), so they stay as they are. */
export const SHAPE_LATTICE_FOLDED_SUBBLOCKS = [
  { blockId: 'shapeLatticeShapeBlock', bodyId: 'shapeLatticeShapeFoldBody', key: 'shapeLattice.Shape' },
  { blockId: 'shapeLatticeSegmentsBlock', bodyId: 'shapeLatticeSegmentsFoldBody', key: 'shapeLattice.Segments' },
];

function _foldShapeLatticeSubBlock({ blockId, bodyId, key }) {
  const block = el(blockId);
  const body = el(bodyId);
  const label = block ? block.firstElementChild : null;
  if (!block || !body || !label || label === body || block.dataset.collapsibleInit) return;
  block.dataset.collapsibleInit = '1';
  label.classList.add('lattice-subsection-label');
  _wireCollapse(key, label, [body], _isDesktop());
}

/** UI3: "the Layers block in the side column is collapsible too" — same
 *  mechanism, applied to #editorLayersPanel's own static header+list
 *  (bspline_gen_palette.html markup — can't be edited) instead of a
 *  bold-span section: the header's own `<span>Layers</span>` becomes the
 *  clickable/chevron-bearing label, collapsing the SIBLING `.layers-list`.
 *  Scoped to the label itself (not the whole `.layers-header`), so
 *  `#editorAddLayer`'s own `+` button, a header SIBLING of the label,
 *  keeps its own click handler completely undisturbed. */
function _makeLayersCollapsible(layersPanelEl) {
  if (!layersPanelEl) return;
  const header = layersPanelEl.querySelector('.layers-header');
  const label = header ? header.querySelector('span') : null;
  const list = layersPanelEl.querySelector('.layers-list');
  if (!header || !label || !list || header.dataset.collapsibleInit) return;
  header.dataset.collapsibleInit = '1';
  _wireCollapse('Layers', label, [list]);
}

// =========================================================================
// 5. THE REGION'S TOOLS (Fred 2026-12-25, his mock lattice-mock2: "the region's tools in green, editor only"; "no # nor
//    hourglass in the bar"): the selected region decides what the canvas does beyond Select / Cut / Eraser / Stripe.
//    Rails / Ties / Nodes: the bar's draw action (the existing #toolLattice button, worn as "Draw a rail" etc. -- one
//    add path, the 'lattice' mode with that region's kind). Contour: its handles and segment taps come with the row (the
//    'shapeLattice' mode, armed while it is selected -- like the brick Wall's Area). The Lattice row: none.
// =========================================================================
export const LATTICE_REGION_TOOLS = Object.freeze({
  lattice: null,
  rails: Object.freeze({ drawKind: 'rail', label: 'Draw a rail', hint: 'Drag along the rail direction.', icon: 'lattice-rail' }),
  ties: Object.freeze({ drawKind: 'tie', label: 'Draw a tie', hint: 'Drag across the rails: it snaps to them.', icon: 'lattice-tie' }),
  nodes: Object.freeze({ drawKind: 'node', label: 'Place a node', hint: 'Tap to place a node.', icon: 'lattice-node' }),
  contour: Object.freeze({ mode: 'shapeLattice' }),
});
/** main/layer-stack.js tells the editor the selected region with this event ({ editor?, region }: null = no lattice row). */
export const LATTICE_REGION_EVENT = 'editorLatticeRegionChanged';
/** The class that takes the draw action out of the bar while its region is not selected (styles/editor.css). */
export const REGION_TOOL_OFF_CLASS = 'lattice-region-tool-off';

/** Carry region `region` out on the editor: the draw action's face / kind / presence, the Contour handles' mode. */
export function applyLatticeRegion(editor, region) {
  if (!editor) return;
  editor._latticeRegion = region || null;
  const onTab = _activeTab === 'lattice';
  const tool = (region && LATTICE_REGION_TOOLS[region]) || null;
  const draw = tool && tool.drawKind ? tool : null;
  const btn = el('toolLattice');
  if (btn) {
    btn.classList.toggle(REGION_TOOL_OFF_CLASS, !draw);
    if (draw) {
      btn.title = `${draw.label}: ${draw.hint}`;
      btn.setAttribute('aria-label', draw.label);
      btn.innerHTML = uiIconHtml(draw.icon, { style: 'font-size:18px' });
      btn.dataset.regionTool = region;
    }
  }
  if (draw && editor._lattice) editor._lattice.drawKind = draw.drawKind;
  const mode = editor._currentMode;
  const setMode = (m) => { if (typeof editor.setMode === 'function') editor.setMode(m); };
  if (onTab && tool && tool.mode && (mode === 'select' || mode === 'lattice')) setMode(tool.mode);
  else if (mode === 'shapeLattice' && !(onTab && tool && tool.mode)) setMode('select');
  else if (mode === 'lattice' && !draw) setMode('select');
}

// =========================================================================
// Init
// =========================================================================
export function initLatticeSideColumn(editor) {
  _colorSyncs.length = 0; // this init's swatches only
  // Hide Fill seed BEFORE any section gets wired collapsible below —
  // _wireCollapse appends a chevron INTO the label, which would corrupt
  // this title-text match (`label.textContent` stops being exactly
  // "Fill seed" once a "▾" child is appended to it).
  const latticeBody = el(TOOL_PANEL_MOUNTS.lattice.bodyId);
  if (latticeBody) _hideSectionByTitle(latticeBody, 'Fill seed');

  for (const cfg of Object.values(TOOL_PANEL_MOUNTS)) {
    const bodyEl = el(cfg.bodyId);
    if (!bodyEl) continue;
    _tagSections(bodyEl);
    _wireLiveColors(cfg.panelId, bodyEl);
    _buildSectionTree(Object.keys(TOOL_PANEL_MOUNTS).find((k) => TOOL_PANEL_MOUNTS[k] === cfg), bodyEl); // phase 4: one collapse tree
  }
  SHAPE_LATTICE_FOLDED_SUBBLOCKS.forEach(_foldShapeLatticeSubBlock);
  _makeLayersCollapsible(el('editorLayersPanel'));

  // the region's draw action starts out of the bar (no region yet); its colours are the lattice's (the chips')
  const toolBtn = el('toolLattice');
  if (toolBtn) toolBtn.classList.add(REGION_TOOL_OFF_CLASS);

  document.addEventListener('editorModeChanged', (e) => {
    if (!e.detail || e.detail.editor !== editor) return;
    _syncMount();
  });
  window.addEventListener('resize', () => _syncMount());
  document.addEventListener('editorTabChanged', (e) => {
    _activeTab = e.detail?.tab || _activeTab;
    _syncMount();
    // the tab's tool row is laid out on this same event (main/art-tabs.js): the region's tools after it
    queueMicrotask(() => applyLatticeRegion(editor, _activeTab === 'lattice' ? editor._latticeRegion : null));
  });
  document.addEventListener(LATTICE_REGION_EVENT, (e) => {
    if (e.detail && e.detail.editor && e.detail.editor !== editor) return;
    applyLatticeRegion(editor, e.detail ? e.detail.region : null);
  });
  _syncMount();
}
