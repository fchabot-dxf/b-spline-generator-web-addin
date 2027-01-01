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
import { themeBrickSection, themeColorEl } from './section-themes.js';
import { FRAME_LABELS, UI_LABELS } from '../core/frame-labels.js';
import { BRICK_KIND_LAYERS } from '../editor/layers.js';
import { scrollUnderPinned, headIsPinned } from './sticky-heads.js';
import { createDrawerTree } from './drawer-tree.js';
import { TIER_ATTR } from './easy-mode.js';
import { uiIconEl } from '../core/icons.js';
import { P } from '../core/state.js';

const sec = (id, title, kind, rows, extra = {}) => Object.freeze({ id, title, kind, rows: Object.freeze(rows), ...extra });
// EASY MODE (coordinator for Fred 2026-12-26, main/easy-mode.js): a section FULL(...) shows in Full only, except its
// `easyRows`; a section without `tier` shows in Easy too. _build stamps it on the section (nothing easy: its card group folds
// away whole) or on each of its rows. Nothing is deleted: a hidden row keeps its value and keeps building.
const FULL = (easyRows = []) => ({ tier: 'full', easyRows: Object.freeze(easyRows) });
/**
 * THE FIVE SECTIONS (the Bricks regroup, owner 2026-12-28 "Build it": yesterday's audit mock, bricks-ux-audit/mock/full.html;
 * "UX simplification that keeps the essential settings"), read top to bottom like the cross-section drawing, in the editor's
 * panel and, mirrored, in the main app's card (one table, one order):
 *   1 Brick top       the board's ONE Wear (Easy + Full; the Finish row removed 2027-01-01)
 *   2 Bricks          what is laid: the set, the pattern / bands, the ONE size, the ONE Height, colour
 *   3 Grout           the board's ONE joint depth, width and grout colour (general-size 2027-01-01)
 *   4 On the surface  Wall sits, Over features below (Bricks are Raised | Carved went: the Height is signed)
 *   5 More            one fold (folded) for the rarely needed
 * KEPT APART (owner 2026-12-28, "I don't want that" -- the 2026-12-26 split stays): the FEATURE block (the Bricks row, General:
 * "applies to all brick layers") holds only the board-wide values (brickSettings' own fields); a LAYER block (Wall / Brick frame / Strokes) holds only that layer's own (the per-element fields: pattern, its set,
 * edge, colour, Lift...). GENERAL SIZE (Fred 2027-01-01, "I dont want to decide per element"): the brick size, the joint's
 * width / depth, the grout colour and Uneven lengths are the board's ONE each -- General's rows, no layer shows them. The same
 * five sections in both, in the same order; a block with nothing for a section leaves it out (a layer has no Grout and no On the
 * surface). No row is declared by General and a region both: one setting, one
 * place. A row several REGIONS declare (their Brick type, size, joint...) is ONE node moved into the active region's section
 * (SHARED_ROWS). Nothing is deleted: a hidden row keeps its value and builds.
 */
const HEIGHT_ROW = 'brickReliefHeightRow'; // the ONE Height (brickSettings.reliefIn, board-wide): the feature block's Bricks
const SIZE_ROW = 'brickSizeBlock'; // the ONE brick size (brickSettings.brickSizeIn, board-wide, general-size): the feature block's Bricks
// 1 Brick top: the board-wide Wear (the Surface row retired 2026-12-29, the Finish row 2027-01-01). Easy: the Wear's row (Fred
// 2026-12-28, using it in Easy on his phone: main/easy-mode.js EASY_TIER brickSurfaceWear). WEAR GENERAL (Fred 2027-01-01, "a
// general feature slider that applies to everything; remove layer-specific wear"): the Wear is the board's ONE, General's only,
// always shown (the Wear depth row is gone). A layer has no Brick top section: its one row, Edge rounding (edgeByElement), is
// gone (bricks-ui-cleanup 2027-01-01)
const TOP = () => sec('top', 'Brick top', 'brick-top', ['brickSurfaceWearRow']); // (Easy + Full: no tier; the Finish row removed 2027-01-01 -- ONE Wear slider)
// 3 Grout: the board's ONE joint + its grout colour (general-size, Fred 2027-01-01: General's, no layer's).
// Easy: depth and width (Fred 2027-01-01, "grout width should be in easy too"); the grout colour is Full only (Fred 2027-01-01).
const GROUT = () => sec('grout', 'Grout', 'brick-joint', ['brickGroutDepthRow', 'brickGroutWidthRow', 'brickGroutPaintRow'],
  FULL(['brickGroutDepthRow', 'brickGroutWidthRow']));
// 4 On the surface: board-wide (Full only: "Bricks are Raised | Carved", its one Easy row, went 2027-01-01 -- bricks-ui-cleanup
// item 14, the Height is signed)
const SURFACE = () => sec('surface', 'On the surface', 'brick-surface', ['brickTopModeRow', 'brickCoverRow'], FULL());
// 5 More: the rarely needed (owner 2026-12-28 via the coordinator: one More fold rather than several). A section may take
// `cardRows` = the feature card's own rows shown in it (main/layer-stack.js renders them in the card's More group); none now:
// Overall %, Soften outline, Lift and Smooth ground went 2027-01-01 (bricks-ui-cleanup: retired rows a saved board only).
const MORE = (rows, extra = {}) => sec('more', 'More', 'brick-more', rows, { ...FULL(), folded: true, ...extra });

export const BRICK_TAB_SECTIONS = Object.freeze({
  // the FEATURE block (the Bricks row): the board-wide rows only -- Wear, Size, Height, the Grout, the On-the-surface rows,
  // Uneven lengths. The set and the colours are each layer's own, picked in its block only (owner 2026-12-28, "Layer only":
  // the all-layer pickers, main/brick-panel.js BRICK_QUICK_SETTINGS, have no host on the page any more)
  general: Object.freeze({ host: 'brickSharedLayout', after: null, sections: Object.freeze([
    TOP(),
    // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the ONE Accent lift, board-wide (every layer's accents),
    // so General's, under the Height it follows; Easy too, as the frame's Accent lift was
    // general-size (Fred 2027-01-01): the ONE brick size first (Easy, as a layer's was), the Height it scales after it
    // (Missing bricks went 2027-01-01, bricks-ui-cleanup: a retired row, a saved board's only)
    sec('bricks', 'Bricks', 'brick-bricks', [SIZE_ROW, HEIGHT_ROW, 'brickAccentLiftRow'], FULL([SIZE_ROW, HEIGHT_ROW, 'brickAccentLiftRow'])),
    GROUT(), // general-size: the ONE joint and grout colour (their tiers as a layer's were)
    SURFACE(),
    // general-size: the ONE Uneven lengths (Full, in More, as each layer's was); Clumping, Crumble top bias and the 2D look went
    // 2027-01-01 (bricks-ui-cleanup)
    MORE(['brickUnevenRow', 'brickTopRoundRow', 'brickSeedRow']),
  ]) }),
  // a LAYER block: that layer's own rows only
  wall: Object.freeze({ host: 'brickWallSection', after: 'brickWallAreaHint', sections: Object.freeze([
    // brick type everywhere (2026-12-28): the Brick type right after the pattern (its types follow the pattern), as the frame's
    sec('bricks', 'Bricks', 'brick-bricks', ['brickWallPatternRow', 'brickSharedSet', 'brickWallRotationRow', 'brickLargeStonesRow',
      'brickWallAccentRow', 'brickAccentOptionsRow', 'brickAccentActionsRow', 'brickPatternBuilder', 'brickColourRow'],
    FULL(['brickSharedSet', 'brickWallPatternRow', 'brickColourRow'])),
    // (no More: the Wall's Lift went 2027-01-01, bricks-ui-cleanup; its Uneven lengths is General's one, general-size)
  ]) }),
  // `off` (bricks-ui-cleanup item 7, 2027-01-01): while `when(brickSettings)` the layer lays nothing -- its block shows only
  // the `keeps` rows (the picker that turns it on); every other row and section hides (nothing is reset: each keeps its value)
  frame: Object.freeze({ host: 'brickFrameSection', after: 'brickElementLabel_frame',
    off: Object.freeze({ when: (s) => !!s && s.frameBandPreset === 'none', keeps: Object.freeze(['brickFramePresetRow']) }),
    sections: Object.freeze([
    // brick frame redo (Fred 2026-12-26): the preset, its options, Bottom edge (portal) show in Easy; the quoin system (Fred
    // 2026-12-28): the Corners picker under the options (Easy too: a whole-frame look; it replaced the Quoin's Corner size)
    // brick type everywhere (2026-12-28): the Brick type right after the options (its types follow the preset)
    // (its Accent lift moved to General, settings-overlap: one Accent lift for every layer's accents)
    sec('bricks', 'Bricks', 'brick-bricks', ['brickFramePresetRow', 'brickFrameOptionsRow', 'brickSharedSet', 'brickFrameQuoinRow',
      'brickFrameBottomEdgeRow', 'brickFrameBandsNoteRow', 'brickColourRow'],
    FULL(['brickFramePresetRow', 'brickFrameOptionsRow', 'brickFrameQuoinRow', 'brickFrameBottomEdgeRow', 'brickSharedSet', 'brickColourRow'])),
    // (its size, joint and Uneven lengths: General's one each, general-size 2027-01-01; Crumble frame too went, bricks-ui-cleanup)
    // ornament-families (Fred 2026-12-31, the approved mockup): the Ornaments lines right after Edit bands, before the Frame lift
    MORE(['brickFrameOffsetRow', 'brickFrameBandPatternRow', 'brickFrameOrnamentsRow', 'brickFrameFanCentreRow', 'brickWindowSurroundRow', 'brickLevelRow_frame']),
  ]) }),
  // the context bar (owner 2026-11-27): the Brick stroke's next-stroke settings (Profile, Orientation, Width / pattern, Stripes,
  // Rustic, Lift) are the tool's row of the bar (main/editor-tool-bar.js), not sections; its Accent row is too big for the bar
  brush: Object.freeze({ host: 'brickBrushSection', after: 'brickElementLabel_brush', sections: Object.freeze([
    sec('bricks', 'Bricks', 'brick-bricks', ['brickSharedSet', 'brickBrushAccentRow', 'brickColourRow'],
      FULL(['brickSharedSet', 'brickColourRow'])),
    // (no Brick top, no Grout, no More: the joint is General's one -- general-size 2027-01-01)
  ]) }),
  // (the Stripe tool's section is gone with the tool -- Fred 2026-12-27, "Stripe is stupid")
});

/**
 * THE ROW -> ICON TABLE (owner 2026-12-28, "A: an icon beside EVERY Bricks setting label", the 21 custom drawings approved): one
 * entry per declared brick setting row, keyed by the row's element id -- a UI_ICONS name (core/icons.js; one name = one meaning,
 * so the same setting wears the same picture everywhere: every Lift row `lift`,
 * Uneven lengths `uneven-lengths`, Bands + Edit bands `bands`, a frame's Style + a stroke's Orientation
 * `brick-orientation`) -- or `none('why')` for a row that needs none (a picker tile already shows the choice, a notice, a retired
 * row). The page's rows are painted from this table alone (paintBrickRowIcons): never hand-place an icon on a brick row. The
 * feature card's own rows (Lift, Relief, Over features below) take an `icon` field in main/layer-stack.js FEATURE_CARD_ROWS.
 * A key with no row on the page yet (a branch not merged: Corners, Ridge angle) simply paints nothing until its row exists.
 */
const none = (why) => Object.freeze({ none: why });
export const BRICK_ROW_ICONS = Object.freeze({
  // Feature . Bricks (board-wide)
  brickSurfaceWearRow: 'brick-wear',
  brickReliefHeightRow: 'brick-height', brickAccentLiftRow: 'lift',
  brickTopModeRow: 'wall-sits', brickCoverRow: 'over-features',
  brickUnevenRow: 'uneven-lengths', // general-size: the ONE Uneven lengths (General's More)
  brickTopRoundRow: 'brick-round', brickSeedRow: 'seed',
  // General's size and Grout (general-size: the board's one each)
  brickSizeBlock: 'brick-size', brickGroutDepthRow: 'joint-depth', brickGroutWidthRow: 'joint-width', brickGroutPaintRow: 'grout-colour',
  // every layer
  brickSharedSet: 'brick-type', brickColourRow: 'colours',
  // Wall
  brickWallPatternRow: none('its picker tile already shows the pattern'), brickWallRotationRow: 'rotation', brickLargeStonesRow: 'stones-large',
  brickWallAccentRow: none('its picker tile already shows the accent'),
  brickAccentOptionsRow: none('a holder: the active accent preset\'s own options (Wall presets, renderAccentOptions)'), brickAccentActionsRow: none('buttons that say what they do'),
  brickPatternBuilder: none('an editor box, not a row'), // (the Wall's Lift went 2027-01-01, bricks-ui-cleanup)
  // Brick frame
  brickFramePresetRow: none('its picker tile already shows the frame'), brickFrameOptionsRow: none('a holder: its option rows below carry the icons'),
  brickFrameOptionGroup_bands: 'bands', brickFrameOptionGroup_style: 'brick-orientation',
  brickFrameOptionGroup_look: none('each look becomes its own tile (brick-turned-units / quoin-corners)'),
  brickFrameQuoinRow: none('its tiles draw each corner (quoin-corners)'),
  brickFrameBottomEdgeRow: 'bottom-edge', brickFrameBandsNoteRow: none('a notice, not a setting'),
  brickFrameOrnamentsRow: none('a section of its own: each line\'s picker tile shows its motif (ornament-families)'),
  brickFrameOffsetRow: 'frame-offset', brickFrameBandPatternRow: 'bands', brickFrameFanCentreRow: 'fan-centre', brickWindowSurroundRow: 'window-surround',
  brickLevelRow_frame: 'lift', ridgeAngle: 'ridge-angle',
  // Strokes
  brickBrushAccentRow: none('its picker tile already shows the accent (its height: General\'s one Accent lift)'), brickBrushProfileRow: 'stroke-profile',
  brickBrushOrientationRow: 'brick-orientation', brickBrushPresetRow: none('its picker tile already shows it'), brickBrushStripesRow: 'stripes',
  brickRaisedLevelRow: 'lift',
});
const ROW_ICON_CLASS = 'brick-row-icon', ROW_LINE_CLASS = 'brick-row-line';
const _labelIn = (el) => (el && el.matches && el.matches('label, .cad-label') ? el : el && el.querySelector('label.cad-label, .cad-label, label'));
/** The element the icon goes into, per row: the label's text, wrapped in ONE inline line so the icon shares the text's own
 *  line (a label is a flex column: an icon child would stack above it). Declared special cases: the Colours row has no label
 *  (a small "Colours" heading line is added), Rotation's is a bare span, the option rows' label is the row before the group. */
function _paintRowIcon(doc, id, name) {
  const row = doc.getElementById(id);
  if (!row) return; // (on the page: in a section, or a Strokes row hosted in the editor's context bar)
  const own = id.startsWith('brickFrameOptionGroup_') ? row.previousElementSibling : row; // (an option row's label is the element before its group)
  if (!own || own.querySelector(`.${ROW_ICON_CLASS}`)) return;
  const icon = uiIconEl(name, { doc, className: `${ROW_ICON_CLASS} ${ROW_ICON_CLASS}-${name}` });
  if (id === 'brickColourRow') {
    const head = doc.createElement('div');
    head.className = `brick-row-head ${ROW_LINE_CLASS}`;
    head.append(icon, doc.createTextNode('Colours'));
    row.prepend(head); // (renderColourRow rebuilds the row's children, then paints again)
    return;
  }
  const lab = id.startsWith('brickFrameOptionGroup_') ? row.previousElementSibling : (id === 'brickWallRotationRow' ? row : _labelIn(row));
  if (!lab) return;
  let tgt = id === 'brickWallRotationRow' ? row.querySelector(':scope > span') : (lab.tagName === 'SPAN' ? lab : lab.querySelector(':scope > span'));
  if (!tgt) {
    const tn = [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!tn) return;
    tgt = doc.createElement('span'); tgt.className = 'brick-row-text'; // (a span, so the phone bar can hide the word and keep the icon)
    tn.before(tgt); tgt.appendChild(tn);
  }
  if (!lab.title) lab.title = (tgt.textContent || '').trim(); // (the bar shows the icon alone on a phone: the word is its tooltip)
  const line = doc.createElement('span');
  line.className = ROW_LINE_CLASS;
  tgt.before(line);
  line.append(icon, tgt);
}
/** Paints every table row that is on the page and has no icon yet (idempotent: a re-rendered row gets it back on the next call). */
export function paintBrickRowIcons(doc = _state.doc) {
  if (!doc) return;
  for (const [id, e] of Object.entries(BRICK_ROW_ICONS)) if (typeof e === 'string') _paintRowIcon(doc, id, e);
}

/** Brick regions (Fred 2026-12-25, "bricks = regions, not tools"): a brick layer's three REGIONS, each showing ITS tab's
 *  sections above -- in the editor (its row in Layers, or a tap on one of its bricks) and, the same sections moved in, in the
 *  main app's card (main/layer-stack.js FEATURE_PANEL_REGIONS.brick, from brickCardRegionTable below). No region = the Bricks row = General. `layerKind`: the region's layer
 *  (editor/layers.js BRICK_KIND_LAYERS). `layerAdd`: the editor's Add layer (main/layer-stack.js PROPS_EXTRA addLayer: the
 *  bar's file-plus, a row's menu) offers this region's layer on the Bricks rows: `true` while the board has none, 'many' always -- several layers of
 *  the region (Fred 2026-12-27, "Bricks can't add strokes" -- "I want it to"; then "Several" Strokes layers: "Strokes 2",
 *  layers.js newBrickKindLayer; a new stroke lands on the selected one, brickKindLayer). The Wall / Brick frame stay one
 *  each and come back laid through '+ Brick' (layer-stack.js FEATURE_TYPES.brick.add, bricks UI review B4). */
export const BRICK_REGIONS = Object.freeze([
  Object.freeze({ id: 'wall', label: 'Wall', layerKind: 'wall', tab: 'wall' }),
  Object.freeze({ id: 'frame', label: FRAME_LABELS.brick, layerKind: 'frame', tab: 'frame' }),
  Object.freeze({ id: 'strokes', label: 'Strokes', layerKind: 'brush', tab: 'brush', layerAdd: 'many' }),
]);
/** The region a brick layer kind (wall / frame / brush) stands for, or null. */
export const regionOfLayerKind = (kind) => BRICK_REGIONS.find((r) => r.layerKind === kind) || null;
/** The main app's card for a brick row (main/layer-stack.js FEATURE_PANEL_REGIONS.brick, the one mechanism shared with the
 *  Lattice): a region row = that region's sections, the Bricks row = General's, each section one folding group -- the
 *  region's pattern open by default (Fred 2026-12-25: "Pattern/Bands open by default, others folded"). */
// the regroup (owner 2026-12-28, the mock): sections 1-4 open, More folded (its `folded`) -- in the card and the editor alike
export const BRICK_CARD_OPEN_DEFAULT = Object.freeze(['top', 'bricks', 'grout', 'surface']);
/** The card region ids: each BRICK_REGIONS id, 'bricks' = the Bricks row (General). */
export const BRICK_CARD_REGIONS = Object.freeze([...BRICK_REGIONS.map((r) => r.id), 'bricks']);
const tabOfCardRegion = (region) => (region === 'bricks' ? 'general' : BRICK_REGIONS.find((r) => r.id === region).tab);
/** Pure: the brick entry's `regions` (region -> its group ids, BRICK_TAB_SECTIONS order) and `groups` (id -> { title,
 *  content: the section's shell, folded }) -- derived, never typed twice. */
export function brickCardRegionTable() {
  const regions = {}, groups = {};
  for (const region of BRICK_CARD_REGIONS) {
    const tab = tabOfCardRegion(region);
    regions[region] = Object.freeze(BRICK_TAB_SECTIONS[tab].sections.map((s) => {
      const g = `${tab}_${s.id}`;
      groups[g] = Object.freeze({ title: () => s.title, content: sectionDomId(tab, s.id), editorBranch: null,
        folded: !BRICK_CARD_OPEN_DEFAULT.includes(s.id), ...(s.cardRows ? { cardRows: s.cardRows } : {}) });
      return g;
    }));
  }
  return { regions: Object.freeze(regions), groups: Object.freeze(groups) };
}
/** The card region of brick row (item, sub): its layer's region, 'bricks' for the Bricks row. */
export function brickCardRegionOf(item, sub) {
  if (sub == null || !item) return 'bricks';
  const l = (item.ref || []).find((x) => String(x.id) === String(sub));
  const r = l ? regionOfLayerKind(l.brickKind) : null;
  return r ? r.id : 'bricks';
}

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
// the regroup (owner 2026-12-28, "General above + layer"): like the main app's card -- the FEATURE block ("Feature Â· Bricks",
// plain, always there, first) over the selected region's LAYER block ("Layer Â· Wall", tinted in the layer's colour); both heads
// pin while the panel scrolls (styles/editor.css), a region picked scrolls its block up under the feature head, the pinned
// feature head tapped scrolls back up (`onPinnedTap`)
const regionTint = (tab) => { const r = BRICK_REGIONS.find((x) => x.tab === tab); return r ? (BRICK_KIND_LAYERS[r.layerKind] || {}).tint || null : null; };
const layerBranch = (tab, title) => branch(tab, title, UI_LABELS.layerOnly, [`brick${tab[0].toUpperCase()}${tab.slice(1)}Section`],
  { armsTool: tab, flat: true, scope: UI_LABELS.layerScope, tint: regionTint(tab) });
export const BRICK_DRAWER_TREE = Object.freeze([
  branch('general', 'Bricks', 'applies to all brick layers', ['brickSharedLayout'], { headerId: 'brickTab_general', flat: true, scope: UI_LABELS.featureScope,
    onPinnedTap: (head) => { const shell = head.closest('.drawer-tree'); return headIsPinned(head, shell) && scrollUnderPinned(shell); } }),
  layerBranch('wall', 'Wall'),
  layerBranch('frame', FRAME_LABELS.brick),
  layerBranch('brush', 'Strokes'),
  // (the Layers card retired with the editor layer stack, Fred 2026-11-24: the stack above the panel lists the layers)
]);
// the free branches a device starts with: General folded (the Layers card retired: the editor layer stack lists them)
export const BRICK_TREE_DEFAULT_OPEN = Object.freeze(['general']); // (the regroup: the feature block open above the layer's)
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
export const syncBrickDrawerTree = (armedTool) => {
  const picked = armedTool !== _treeArmed;
  _treeArmed = armedTool;
  BRICK_TREE.sync(armedTool);
  measureBrickHeads();
  if (picked) scrollTreeToPick(armedTool);
};
/** The pinned heads' heights on the tree (styles/editor.css: where the layer head and the section heads pin under them). */
function measureBrickHeads() {
  const doc = _state.doc || (typeof document !== 'undefined' ? document : null);
  const tree = doc && doc.getElementById('brickDrawerTree');
  if (!tree) return;
  const fh = doc.getElementById('brickTab_general');
  const lh = [...tree.querySelectorAll(':scope > .drawer-branch-tinted')].find((b) => b.style.display !== 'none')?.querySelector(':scope > .drawer-branch-head');
  const fhPx = Math.round(fh ? fh.getBoundingClientRect().height : 0), lhPx = Math.round(lh ? lh.getBoundingClientRect().height : 0);
  tree.style.setProperty('--brick-feature-head-h', `${fhPx}px`);
  tree.style.setProperty('--brick-layer-head-h', `${lhPx}px`);
  // whatever in the tree is brought into view (a tap's target, a focused field, scrollIntoView) parks BELOW the pinned
  // stack, not behind it: styles/editor.css gives the tree's content a scroll-margin-top of the bar + these heads + a
  // section's head (measured 2026-12-28, iPad landscape 1180x682: the editor's brick panel 221 px tall, 152 px of it
  // pinned; a picker chip centred in it sat under the Wall head, so its tap folded the Wall instead of opening the
  // picker). On the tree's own content only: the phone's drawer scroller is shared with the other panels
  const sec = [...tree.querySelectorAll('.brick-sec > .panel-header')].find((h) => h.getClientRects().length);
  tree.style.setProperty('--brick-sec-head-h', `${Math.round(sec ? sec.getBoundingClientRect().height : 0)}px`);
}
/** A region picked: its LAYER block scrolls up under the pinned feature head (its own settings at once); the Bricks row (no
 *  region): the tree back to its top. UI only (main/sticky-heads.js). */
function scrollTreeToPick(armed) {
  const doc = _state.doc || (typeof document !== 'undefined' ? document : null);
  const tree = doc && doc.getElementById('brickDrawerTree');
  if (!tree || !tree.getBoundingClientRect().height) return; // not laid out (the editor closed): nothing to scroll
  const go = () => {
    const shell = armed && armed !== 'general' ? doc.getElementById(brickBranchDomId(armed)) : null;
    const head = doc.getElementById('brickTab_general');
    if (shell && shell.style.display !== 'none') scrollUnderPinned(shell, head ? head.getBoundingClientRect().height : 0);
    else scrollUnderPinned(tree, 0, { upOnly: true });
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else go();
}

/** Which sections are open is remembered per device -- the SAME store as the main sidebar's sections (the palette's
 *  PANEL_OPEN_KEY), keyed by the section's own `panel-<key>` class. */
export const BRICK_SECTION_OPEN_KEY = 'bspline.sidebar.openPanels';

export const sectionDomId = (tab, id) => `brickSec_${tab}_${id}`;
const panelKey = (tab, id) => `panel-bricksec-${tab}-${id}`;

const _state = { doc: null, active: null, missing: [], observer: null, syncing: false };

function _readOpen() {
  try { return JSON.parse(localStorage.getItem(BRICK_SECTION_OPEN_KEY) || '{}') || {}; } catch (_) { return {}; }
}
function _setOpen(shell, open) {
  shell.querySelector(':scope > .panel-header').classList.toggle('collapsed', !open);
  shell.querySelector(':scope > .panel-body').classList.toggle('hidden', !open);
}
function _toggle(shell) {
  const open = shell.querySelector(':scope > .panel-body').classList.contains('hidden');
  _setOpen(shell, open);
  try {
    const saved = _readOpen();
    saved[panelKey(shell.dataset.brickTab, shell.dataset.brickSection)] = open;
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
      if (def.off) for (const r of s.rows) if (def.off.keeps.includes(r)) doc.getElementById(r)?.setAttribute(OFF_KEEP_ATTR, '');
      if (s.titleOf) doc.getElementById(s.titleOf)?.classList.add('brick-sec-title-label');
      // Easy mode: the section's declared tier (FULL above) -- on the section when none of its rows is easy, else per row
      if (s.tier === 'full' && !s.easyRows.length) shell.setAttribute(TIER_ATTR, 'full');
      else if (s.tier === 'full') for (const r of s.rows) doc.getElementById(r)?.setAttribute(TIER_ATTR, s.easyRows.includes(r) ? 'easy' : 'full');
      // the feature block's sections plain (owner 2026-12-28: plain and neutral); a region's tinted in its layer's colour
      if (tab !== 'general') themeBrickSection(shell, regionTint(tab) || s.kind);
      const key = panelKey(tab, s.id);
      if (typeof saved[key] === 'boolean') _setOpen(shell, saved[key]);
      else if (s.folded) _setOpen(shell, false); // its declared start (More: folded) until the user opens it
    }
  }
  paintBrickRowIcons(doc);
  return missing;
}

/** bricks-ui-cleanup item 7: a layer block that lays nothing (its `off`) -- the section shell holding a kept row is marked
 *  OFF_ATTR (styles/layout-app.css hides its other rows: one rule wherever the shell sits, editor panel or main-app card), a
 *  section with none hides whole. */
export const OFF_ATTR = 'data-layer-off', OFF_KEEP_ATTR = 'data-layer-off-keep';
export const brickLayerOff = (tab, settings = P.brickSettings) => { const def = BRICK_TAB_SECTIONS[tab]; return !!(def && def.off && def.off.when(settings)); };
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
  paintBrickRowIcons(doc); // a row rendered since (Rotation, the frame's options, the colours) gets its icon
  _state.syncing = true;
  try {
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
      const off = brickLayerOff(tab);
      for (const s of def.sections) {
        const shell = doc.getElementById(sectionDomId(tab, s.id));
        if (!shell) continue;
        const body = shell.querySelector(':scope > .panel-body');
        const keeps = off && s.rows.some((r) => def.off.keeps.includes(r));
        if (shell.hasAttribute(OFF_ATTR) !== !!keeps) shell.toggleAttribute(OFF_ATTR, !!keeps);
        // phase 4: General's sections live in the General branch (its fold hides them), shown whatever tool is armed
        const show = (tab === _state.active || tab === 'general') && (!off || keeps) && [...body.children].some(_rowShown) && _controlShown(body);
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
      // (the main app's card holds a region's sections while the editor is closed: FEATURE_PANEL_REGIONS.brick)
      const card = doc.getElementById('layerStackCard');
      if (card) _state.observer.observe(card, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }
  }
  _state.active = tabKey;
  const def = BRICK_TAB_SECTIONS[tabKey];
  if (def) {
    for (const s of def.sections) {
      const body = doc.getElementById(sectionDomId(tabKey, s.id))?.querySelector(':scope > .panel-body');
      if (!body) continue;
      // every declared row in its declared order (a shared row moved in lands in its place, not after the section's own)
      if (s.rows.some((r) => SHARED_ROWS.includes(r))) for (const r of s.rows) { const row = doc.getElementById(r); if (row && (SHARED_ROWS.includes(r) || row.parentNode === body)) body.appendChild(row); }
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
