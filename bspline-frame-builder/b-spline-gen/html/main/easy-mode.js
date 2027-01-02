/**
 * main/easy-mode.js -- EASY MODE, the base layer: ONE declared TIER per control (Fred 2026-12-26, "I really like your new UI";
 * docs/design/EASY-MODE-DESIGN.md section 4). Hide-only: a control's tier is 'easy' (shown in Easy) or 'full' (shown in Full
 * only). Nothing here writes a setting: a hidden control keeps its value and keeps building.
 *
 * WHERE A TIER IS DECLARED (the inventory test, tests/easy-mode.test.js, fails on any control with none):
 *   - a control a module BUILDS from its own table: a `tier` field on its row (core/noise/anatomy.js ANATOMY_CONTROLS +
 *     main/anatomy-ui.js AMOUNT_ROW, core/noise/leaf-veins.js PLANT_CONTROLS; a filter tweak may carry one too), stamped as
 *     data-tier on the row by its builder (main/control-groups.js, core/noise/tweaks-ui.js);
 *   - a hand-written palette control: EASY_TIER below, keyed by the control's id (a slider's number box id; a Raised / Carved
 *     group's id). An id of a CONTAINER (a panel area the app fills at run time: the Features list, the Edit Filter fold, the
 *     Mesh settings body) gives every control inside it that tier, unless a row inside declares its own.
 *   - a brick card's rows: EASY_TIER too, keyed by the row's id (one-more-toggle, Fred 2027-01-01 option A: ONE table;
 *     main/brick-tab-sections.js BRICK_TAB_SECTIONS only lays the rows out), and main/layer-stack.js FEATURE_CARD_ROWS (a
 *     row's `tier` per feature type, stamped on the card row); a card group whose rows are all Full hides whole in Easy;
 *   - undeclared reads as 'easy' (shown): a new control can never vanish from Easy.
 *
 * THE MECHANISM (one): stampTiers marks each full-tier control's ROW -- the highest wrapper around it that holds no control of
 * the other tier, plus the label before it and an unnamed hint line after it -- with data-tier="full"; one CSS rule
 * (styles/layout-app.css, body[data-ui-tier="easy"]) hides them in Easy. The mode is per DEVICE (localStorage
 * UI_TIER_STORAGE_KEY), never in the board: switching flips one attribute on <body> and writes no setting.
 * hiddenSettings(panel) counts a panel's applicable hidden controls (DETECTION ONLY: the one "N more settings in Full" foot,
 * main/easy-view.js). A full-tier control whose value differs from its default SHOWS in Easy with a "changed" mark (stampTiers).
 * A BRICK control's default: the P.brickSettings path its builder stamps as BRICK_SETTING_ATTR (main/brick-panel.js
 * BRICK_SETTING_OF + its renderers, main/layer-stack.js BRICK_ROWS `setting`), compared with core/state.js
 * DEFAULT.brickSettings at the same path (brickSettingValue); the controls of one path count as one setting.
 */
import { P, DEFAULT, INPUT_PAIRS, SLIDER_PAIRS } from '../core/state.js';
import { NoiseTweaks, filterSharedBest } from '../core/noise/index.js';
import { FILTER_TERRAIN_KEY, filterTerrainRow } from '../core/noise/filter-terrain.js';

export const UI_TIERS = Object.freeze(['easy', 'full']);
/** A device that never chose starts here (advisor's reading of Fred's "I really like your new UI", 2026-12-26). ONE constant. */
export const UI_TIER_DEFAULT = 'easy';
export const UI_TIER_STORAGE_KEY = 'bspline.main.uiTier';
/** The attribute a row carries (its builder's, or stampTiers'); AUTO marks the rows stampTiers itself marked. */
export const TIER_ATTR = 'data-tier';
const AUTO_ATTR = 'data-tier-auto';
/** A brick control's (or its row's) P.brickSettings path, stamped by its builder; read by controlKey / controlChanged.
 *  Syntax: alternatives split by '|', the first one that reads a value wins; each a dotted path ('*' = the element of the
 *  brick section the control sits in, main/brick-tab-sections.js data-brick-tab) or '=<JSON>' (the engine's declared value
 *  of an absent field, e.g. TOP_BIAS_DEFAULT). Read the same way on P.brickSettings and on DEFAULT.brickSettings (BRICK_DEFAULTS). */
export const BRICK_SETTING_ATTR = 'data-brick-setting';

/** The palette's hand-written controls (and containers) -> tier. First assignment from the design's inventory (section 4.3);
 *  Fred adjusts here. Grouped by sidebar section. */
export const EASY_TIER = Object.freeze({
  // ── Board > Stock Dimensions ──
  widthIn: 'easy', heightIn: 'easy', boardResizeModeGroup: 'easy', carveZ: 'easy', clipToStockTop: 'full',
  // ── Board > Wood frame ──
  btnEditFrameShape: 'easy', frameTemplate: 'easy', frameBarsSwitch: 'easy', frameThickness: 'easy', frameAppearance: 'easy',
  btnDeleteFrame: 'easy',
  frameShapeControls: 'full', frameBottomZ: 'full', frameTrimOffset: 'full', framePanelLip: 'full',
  frameInsetWindowToggle: 'full', frameInsetWindowFields: 'full',
  // ── Shape > Terrain Shape ──
  shapeFlat: 'easy', surfaceHeightIn: 'easy', shapeAmount: 'easy', macroScale: 'easy', peakShape: 'easy', symmetry: 'easy',
  density: 'full', clustering: 'full', mapZoom: 'full', seedOffsetX: 'full', seedOffsetY: 'full', symOffsetX: 'full',
  symOffsetY: 'full', edgeMarginIn: 'full', smoothIntensity: 'full', smoothRadius: 'full', smoothRespectSymmetry: 'full',
  // ── Shape > Flat Border ──
  bandEnabled: 'easy', bandStrength: 'easy', bandWidthIn: 'easy',
  bandAppliesToGroup: 'full', bandHeightIn: 'full', bandInnerFeatherIn: 'full', bandOuterFeatherIn: 'full',
  // ── Shape > Sculpt Top / Sculpt Bottom ──
  btnToolTopDraw: 'easy', btnToolTopSmooth: 'easy', btnToolTopErase: 'easy', sculptTopRadius: 'easy', sculptTopHardness: 'easy',
  btnSculptTopUndo: 'easy', btnSculptTopRedo: 'easy', btnSculptTopClear: 'easy',
  btnToolTopNoise: 'full', btnToolTopInflate: 'full', sculptTopNoiseScale: 'full',
  btnToolBotDraw: 'easy', btnToolBotSmooth: 'easy', btnToolBotErase: 'easy', sculptBotRadius: 'easy', sculptBotHardness: 'easy',
  btnSculptBotUndo: 'easy', btnSculptBotRedo: 'easy', btnSculptBotClear: 'easy',
  btnToolBotNoise: 'full', btnToolBotInflate: 'full', sculptBotNoiseScale: 'full',
  // ── Texture > Terrain Texture (the Edit Filter fold: every tweak, unless a tweak row declares its own) ──
  isolateSkeleton: 'easy', noiseType: 'easy', textureStrength: 'easy', textureReliefGroup: 'easy', scale: 'easy',
  detailDensity: 'full', detailStrength: 'full', textureSymmetry: 'full', detailDensityRespectSymmetry: 'full',
  filterTweaksPanel: 'full',
  // ── Texture > Anatomy / Plant (their rows: the `tier` of each table row) ──
  anatomy: 'easy', plant: 'easy',
  // ── Features: the layer list, its cards and the bodies they host (a brick card's own rows: their tables, see above) ──
  layerStackPane: 'easy', layerStackPark: 'easy', btnMainLayersPullFusion: 'full',
  // the Bricks card's hosted rows (#brickPanelBody): Brick top, Surface and Max Height show; the board's one Wear shows too (Fred
  // 2026-12-28, using it in Easy on his phone: its row whole -- slider, number and - / +)
  brickSurfaceWear: 'easy',
  // ── Features > a brick layer's rows (one-more-toggle, Fred 2027-01-01 option A: this table is the ONE place a brick row's tier
  // is declared -- main/brick-tab-sections.js only lays the rows out). Keyed by the row's element id (every control inside takes
  // it). Fred's asks, Easy: Ornaments, Brick size, Height, Grout width, Corners. An unlisted row shows in Easy. ──
  // the feature block (General, board-wide)
  brickSurfaceWearRow: 'easy', brickSizeBlock: 'easy', brickReliefHeightRow: 'easy', brickAccentLiftRow: 'easy',
  brickGroutDepthRow: 'easy', brickGroutWidthRow: 'easy', brickGroutPaintRow: 'full',
  brickTopModeRow: 'full', brickCoverRow: 'full', brickUnevenRow: 'full', brickTopRoundRow: 'full', brickSeedRow: 'full',
  // every layer
  brickSharedSet: 'easy', brickColourRow: 'easy',
  // Wall
  brickWallPatternRow: 'easy', brickWallRotationRow: 'full', brickLargeStonesRow: 'full', brickWallAccentRow: 'full',
  brickAccentOptionsRow: 'full', brickAccentActionsRow: 'full', brickPatternBuilder: 'full',
  // Brick frame
  brickFramePresetRow: 'easy', brickFrameOptionsRow: 'easy', brickFrameQuoinRow: 'easy', brickFrameBottomEdgeRow: 'easy',
  brickFrameOrnamentsRow: 'easy', brickFrameBandsNoteRow: 'full', brickFrameOffsetRow: 'full', brickFrameBandPatternRow: 'full',
  brickFrameFanCentreRow: 'full', brickWindowSurroundRow: 'full', brickLevelRow_frame: 'full',
  // Strokes
  brickBrushAccentRow: 'full',
  // a Vector / Lattice card's hosted Stamp settings (#stampLayerSettings: its home is the 2D editor's Draw tree, a card moves it
  // in; owner 2026-12-27 "Ok"): Height shows (Relief is the card's own row), the rest is Full; the SVG Blueprint is Full whole
  // (stampProfileRow: Tool profile + V-bit angle, a container -- main/stamp/profile-control.js fills its segments at run time)
  stampHeight: 'easy', stampLatticeFollow: 'full', stampProfileRow: 'full', stampFusionGeometryGroup: 'full',
  stampFusionGeometryHint: 'full', stampBlur: 'full', stampSmoothingRadius: 'full', stampSurfaceFlat: 'full', stampSurfaceTexture: 'full',
  stampEdgeFilletRadius: 'full', stampFilletPower: 'full', stampMetrics: 'full', stampTx: 'full', stampTy: 'full', stampRotation: 'full',
  stampScale: 'full', stampMirrorX: 'full', stampMirrorY: 'full', stampBlueprint: 'full',
  // a Lattice card's mirrored editor blocks (main/layer-stack.js FEATURE_PANEL_REGIONS; Ties / Nodes / Boundary / Outline are
  // Full whole there): Look's colours show, its widths are Full; Rails: the direction and Spacing show, Anchor and Count Full
  shapeLatticeWidthLinked: 'full', shapeLatticeWidthRails: 'full', shapeLatticeWidthTies: 'full', shapeLatticeWidthLinkToggle: 'full',
  shapeLatticeRailsAnchorGroup: 'full', shapeLatticeRailsAnchorWhy: 'full', shapeLatticeRailsSpacingCount: 'full',
  // ── Features > a Mesh card (the Mesh settings section retired 2026-12-28): its parked body; the board-wide block a Mesh card's
  // feature block hosts (#stlGlobal, rendered at run time) reads easy there through the card (layerStackPane), as it did here ──
  stlLayerBody: 'easy', // its rows declare their own tier (main/stl-panel.js STL_GROUPS / STL_CONTROLS / STL_ACTIONS)
  // ── Output > View ──
  showMesh: 'full', colourEdges: 'full', autoRebuild: 'full', decalEnabled: 'full', decalOptions: 'full',
  // ── Output > Pen G-code (there only with a Plot on the board) ──
  fusionStockBlock: 'easy', penGcodeBody: 'easy',
  // ── Output > Export ──
  stlUnits: 'easy', exportOrientation: 'full', carveDirection: 'full',
  // ── Output > Resolution ──
  spacing: 'easy', adaptiveDisplay: 'full', sameAsDisplayResolution: 'full', exportResolutionOptions: 'full',
});

/** What counts as one control on screen (a Raised / Carved group is one; its buttons are its parts). */
export const CONTROL_SELECTOR = 'input:not([type="hidden"]):not([type="file"]), select, textarea, button, .relief-toggle';

// a slider -> its number box (core/state.js SLIDER_PAIRS: macroSlider -> macroScale), else the id without 'Slider'
const SLIDER_TWIN = Object.fromEntries(Object.entries(SLIDER_PAIRS).map(([k, s]) => [s, INPUT_PAIRS[k] || k]));
// a control id -> its P key (INPUT_PAIRS, else the key itself)
const PARAM_OF_ID = Object.fromEntries(Object.keys(DEFAULT).map((k) => [INPUT_PAIRS[k] || k, k]));

/** Pure: the key one control is known by -- its group's id, its picker's select id (main/icon-select.js data-for), a filter
 *  tweak's 'tweak:<key>', a slider's number box id, else its own id (null: anonymous). */
export function controlKey(el) {
  if (!el || !el.closest) return null;
  // a help '?' (main/control-help.js) belongs to the control it explains (its key = that control's key, else the name it gives)
  if (el.hasAttribute && el.hasAttribute('data-control-help')) {
    const named = el.getAttribute('data-control-help'), target = el.ownerDocument && el.ownerDocument.getElementById(named);
    return target && target !== el && !target.hasAttribute('data-control-help') ? controlKey(target) || named : named;
  }
  // a card row's slider and number box (main/layer-stack.js cardRow) are one setting, the key its help '?' names
  const cr = el.closest('[data-card-row]');
  if (cr) return `card:${cr.dataset.cardRow}`;
  // a card row's choice (main/layer-stack.js cardRow, e.g. "Over features below") is one setting with its help '?' (card:<row>)
  const crw = el.closest('[data-card-row-wrap]');
  if (crw && el.closest('.relief-toggle')) return `card:${crw.dataset.cardRowWrap}`;
  // a brick control: its setting's path (the controls writing one path -- a toggle's buttons, a slider and its box -- are one)
  const bp = brickSettingPath(el.closest(`[${BRICK_SETTING_ATTR}]`));
  if (bp) return `brick:${bp}`;
  const grp = el.closest('.relief-toggle, [role="group"][id]');
  if (grp && grp.id) return grp.id;
  const pick = el.closest('.icon-select[data-for]');
  if (pick) return pick.dataset.for;
  const tw = el.closest('[data-tweak-key]');
  if (tw) return `tweak:${tw.dataset.tweakKey}`;
  if (el.type === 'range' && el.id) return SLIDER_TWIN[el.id] || (el.id.endsWith('Slider') ? el.id.slice(0, -6) : el.id);
  if (el.id) return el.id;
  // an anonymous part (a number box's - / + from main/ui-bindings.js attachNumberSteppers): the one named field of its
  // nearest wrapper that holds one
  for (let a = el.parentElement; a; a = a.parentElement) {
    const named = a.querySelectorAll('input[id], select[id], textarea[id]');
    if (named.length === 1) return controlKey(named[0]);
    if (named.length > 1) break;
  }
  return null;
}

/** The tier a BUILDER declared on an element (its table's row, stamped), not stampTiers' own mark; null = none. */
export const builderTier = (el) => (el && el.hasAttribute && el.hasAttribute(TIER_ATTR) && !el.hasAttribute(AUTO_ATTR) ? el.getAttribute(TIER_ATTR) : null);

/** The DECLARED tier of a control (or of an element named in EASY_TIER) inside `root`: its key's entry, else the nearest
 *  wrapper that declares one (a builder's row, an EASY_TIER container). null = undeclared. */
export function declaredTier(el, root = null, table = EASY_TIER) {
  const key = controlKey(el);
  if (key && table[key]) return table[key];
  if (el.id && table[el.id]) return table[el.id];
  // the controls of ONE setting (one key: a brick setting's slider, its number box and the box's - / +) share a tier -- the
  // table may name any one of them by id (bricks audit 2, 2026-12-28: `brickSurfaceWear: 'full'` then hid the number box alone
  // in Easy, leaving the slider and an empty - / + stepper)
  const unit = key && el.closest ? el.closest(`[${BRICK_SETTING_ATTR}], [data-card-row]`) : null;
  if (unit) for (const c of unit.querySelectorAll('[id]')) if (c !== el && table[c.id] && controlKey(c) === key) return table[c.id];
  for (let a = el; a && a !== root; a = a.parentElement) {
    if (builderTier(a)) return builderTier(a);
    if (a !== el && a.id && table[a.id]) return table[a.id];
  }
  return null;
}
/** The tier a control is shown at (undeclared shows: 'easy'). */
export const tierOf = (el, root = null, table = EASY_TIER) => declaredTier(el, root, table) || 'easy';

/** The sidebar's top-level sections and the box their controls sit in (their .panel-body, else the panel). */
export function sectionPanels(doc = document) {
  return [...doc.querySelectorAll('.cad-sidebar .panel:not(.panel-sub)')].filter((p) => !p.parentElement.closest('.panel'));
}
export const panelRoot = (panel) => panel.querySelector(':scope > .panel-body') || panel;
/** A fold's own header: a sub-fold's, a card group's (main/layer-stack.js mirrorRegion) -- part of its fold, not a setting. */
const FOLD_HEAD = '.panel-header, .layer-card-group-head';
const GROUP_HEAD = '.layer-card-group-head';
const CARD_BLOCK_HEAD = '.layer-card-detail-head, .layer-card-summary'; // a Features card block's head and its summary line (main/layer-stack.js cardSection)
/** A section's controls (the folds' own header buttons belong to their fold: not counted apart). */
export function panelControls(panel) {
  const root = panelRoot(panel);
  return [...root.querySelectorAll(CONTROL_SELECTOR)]
    .filter((c) => !c.closest(FOLD_HEAD) && !(c.parentElement && c.parentElement.closest('.relief-toggle')));
}

function stamp(node) {
  if (node.hasAttribute(TIER_ATTR) && !node.hasAttribute(AUTO_ATTR)) return; // a builder's own row: its declaration stays as it is
  node.setAttribute(TIER_ATTR, 'full'); node.setAttribute(AUTO_ATTR, '');
}
const hasControl = (el) => el.matches(CONTROL_SELECTOR) || !!el.querySelector(CONTROL_SELECTOR);

/** CHANGED SHOWS (one-more-toggle, Fred 2027-01-01 option A): a full-tier control whose value is not its default (controlChanged)
 *  is shown in Easy all the same -- its row carries CHANGED_ATTR, its label CHANGED_LABEL_ATTR (styles/layout-app.css draws the
 *  orange "changed" mark there), and a builder's full row or group around it REVEAL_ATTR (shown; its other full rows stamped one
 *  by one). Attributes only: the open sheet's child-list observer (main/easy-view.js) never sees them. */
export const CHANGED_ATTR = 'data-easy-changed', CHANGED_LABEL_ATTR = 'data-easy-changed-label', REVEAL_ATTR = 'data-easy-reveal';
const LABELISH = 'label, .cad-label';
/** Marks the full-tier rows of one section (or of every section). Idempotent: its own earlier marks go first. */
export function stampTiers(doc = document, only = null, table = EASY_TIER) {
  const panels = only ? [only] : sectionPanels(doc);
  let n = 0;
  for (const panel of panels) {
    const root = panelRoot(panel);
    for (const e of root.querySelectorAll(`[${AUTO_ATTR}]`)) { e.removeAttribute(TIER_ATTR); e.removeAttribute(AUTO_ATTR); }
    for (const a of [CHANGED_ATTR, CHANGED_LABEL_ATTR, REVEAL_ATTR]) for (const e of root.querySelectorAll(`[${a}]`)) e.removeAttribute(a);
    // a card group's head is part of its group: a group whose settings are all Full hides whole, head and all (a card block's
    // head stays a control: its Stamp box, its fold -- the block keeps its head and summary in Easy)
    const ctrls = [...root.querySelectorAll(CONTROL_SELECTOR)].filter((c) => !c.closest(GROUP_HEAD));
    const declared = new Map(ctrls.map((c) => [c, tierOf(c, root, table)]));
    const changed = new Set(ctrls.filter((c) => declared.get(c) === 'full' && appliesNow(c, root) && controlChanged(c) === true));
    const tier = new Map(ctrls.map((c) => [c, changed.has(c) ? 'easy' : declared.get(c)]));
    // an element holds only full controls unless one of its controls is not full: those controls' ancestors, marked once (one
    // walk up per control; a fold head's control is not in `ctrls`, so it never counts). It was a querySelectorAll per ancestor
    // per unit -- 2 s on a brick card, every rebuild, Full too (measured 2027-01-01, a fold tap: stampTiers 2.5 s of a 2.6 s tap)
    const holdersOf = (isFull) => {
      const out = new Set();
      for (const c of ctrls) { if (isFull(c)) continue; for (let a = c; a && a !== root && !out.has(a); a = a.parentElement) out.add(a); }
      return out;
    };
    const mixed = holdersOf((c) => tier.get(c) === 'full');
    // a card block's head and its summary line stay in Easy even when every setting of its block is Full
    for (const h of root.querySelectorAll(CARD_BLOCK_HEAD)) for (let a = h; a && a !== root && !mixed.has(a); a = a.parentElement) mixed.add(a);
    const allFull = (el) => !mixed.has(el);
    let _md = null;
    const mixedDeclared = () => _md || (_md = holdersOf((c) => declared.get(c) === 'full'));
    for (const c of changed) {
      // its row as it would be hidden (the highest wrapper holding only full controls, the change ignored) gets the mark
      let row = c;
      while (row.parentElement && row.parentElement !== root && !mixedDeclared().has(row.parentElement)) row = row.parentElement;
      row.setAttribute(CHANGED_ATTR, '');
      const lab = row.matches(LABELISH) ? row : (row.previousElementSibling && row.previousElementSibling.matches(LABELISH) ? row.previousElementSibling : row.querySelector(LABELISH));
      (lab || row).setAttribute(CHANGED_LABEL_ATTR, '');
      for (let a = c.parentElement; a && a !== root; a = a.parentElement) if (builderTier(a) === 'full') a.setAttribute(REVEAL_ATTR, '');
    }
    // every full control, and every element named full (a container the app fills later may hold no control yet)
    const units = [...ctrls.filter((c) => tier.get(c) === 'full'),
      ...[...root.querySelectorAll('[id]')].filter((e) => table[e.id] === 'full' && ![...changed].some((c) => e.contains(c)))];
    for (const u of units) {
      if (u.closest(`[${AUTO_ATTR}]`)) continue;
      let node = u;
      while (node.parentElement && node.parentElement !== root && allFull(node.parentElement)) node = node.parentElement;
      if (node.closest(`[${AUTO_ATTR}]`)) continue;
      stamp(node); n++;
    }
    // a row's label before it, an unnamed hint line after it (no control, no id, no data-*: never a warning or a status box)
    for (const e of root.querySelectorAll('*')) {
      if (e.closest(`[${AUTO_ATTR}]`) || hasControl(e)) continue;
      const next = e.nextElementSibling, prev = e.previousElementSibling;
      const isFull = (s) => !!s && s.getAttribute(TIER_ATTR) === 'full' && !s.hasAttribute(REVEAL_ATTR);
      if (e.tagName === 'LABEL' && isFull(next)) { stamp(e); n++; continue; }
      if (e.tagName === 'DIV' && !e.id && !Object.keys(e.dataset).length && !e.getAttribute('role') && isFull(prev)) { stamp(e); n++; }
    }
  }
  return n;
}

/** A BRICK_SETTING_ATTR host's alternatives, '*' resolved (null: none resolves). */
function brickSettingAlts(host) {
  const spec = host && host.getAttribute ? host.getAttribute(BRICK_SETTING_ATTR) : null;
  if (!spec) return null;
  const sec = host.closest('[data-brick-tab]'), elem = sec ? sec.dataset.brickTab : null;
  const alts = spec.split('|').map((a) => (a[0] === '=' || !a.includes('*') ? a : elem && elem !== 'general' ? a.replace(/\*/g, elem) : null)).filter(Boolean);
  return alts.length ? alts : null;
}
/** The path a brick control is known by (its first alternative that is a path), or null. */
function brickSettingPath(host) {
  const alts = brickSettingAlts(host);
  return alts ? alts.find((a) => a[0] !== '=') || null : null;
}
/** core/state.js DEFAULT.brickSettings as declared, copied when this module loads (before any handler runs): a fresh board's
 *  P is a SHALLOW copy of DEFAULT (P = { ...DEFAULT }), so its brickSettings is DEFAULT's own object and an edit on it writes
 *  through -- read live, DEFAULT.brickSettings would follow every edit and nothing would ever read as changed. */
const BRICK_DEFAULTS = Object.freeze(JSON.parse(JSON.stringify((DEFAULT && DEFAULT.brickSettings) || {})));
const readPath = (obj, path) => path.split('.').reduce((o, k) => (o !== null && typeof o === 'object' ? o[k] : undefined), obj);
/** Pure: a brick setting's value in `settings` (P.brickSettings or the declared defaults) -- the first alternative that reads
 *  one (an absent path falls through; a literal always reads); absent everywhere = null. */
export function brickSettingValue(host, settings) {
  for (const a of brickSettingAlts(host) || []) {
    if (a[0] === '=') { try { return JSON.parse(a.slice(1)); } catch (_) { return null; } }
    const v = readPath(settings, a);
    if (v !== undefined) return v;
  }
  return null;
}
const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)) : JSON.stringify(a) === JSON.stringify(b));
/** Pure on P: is this hidden control's value not its default? (a filter tweak: its filter's own default; a shared Terrain
 *  Texture slider: the filter's declared best). undefined = no known default (never counted). */
export function controlChanged(el, key = controlKey(el)) {
  if (!key) return undefined;
  if (key.startsWith('tweak:')) {
    const k = key.slice(6), row = k === FILTER_TERRAIN_KEY ? filterTerrainRow(P.noiseType) : (NoiseTweaks[P.noiseType] || []).find((t) => t.key === k);
    const cur = P.filterTweaks && P.filterTweaks[P.noiseType] && P.filterTweaks[P.noiseType][k];
    return row && typeof row.default === 'number' ? (typeof cur === 'number' && !near(cur, row.default)) : undefined;
  }
  // a brick control (or a brick card row): its P.brickSettings path against the declared DEFAULT.brickSettings at that path
  const bs = (key.startsWith('brick:') || key.startsWith('card:')) && el && el.closest ? el.closest(`[${BRICK_SETTING_ATTR}]`) : null;
  if (bs && brickSettingAlts(bs)) {
    if (!P.brickSettings || typeof P.brickSettings !== 'object') return undefined;
    return !near(brickSettingValue(bs, P.brickSettings), brickSettingValue(bs, BRICK_DEFAULTS));
  }
  const pkey = PARAM_OF_ID[key] || (el && el.closest && el.closest('[data-param]') ? el.closest('[data-param]').dataset.param : null);
  if (!pkey || !(pkey in DEFAULT)) return undefined;
  const best = filterSharedBest(P.noiseType, DEFAULT);
  return !near(P[pkey], pkey in best ? best[pkey] : DEFAULT[pkey]);
}

// hidden by the app's own rules (not this tier): a [hidden] or an inline display:none between it and the panel
function appliesNow(el, panel) {
  for (let a = el; a && a !== panel; a = a.parentElement) if (a.hidden || (a.style && a.style.display === 'none')) return false;
  return true;
}
/** A section's full-tier settings that apply now: { count, changed, keys } -- `count` / `keys` the ones Easy HIDES (one per control
 *  key; a slider and its box count once), `changed` the ones it shows all the same because their value is not the default
 *  (stampTiers' CHANGED_ATTR). The one foot (main/easy-view.js) says "N more settings in Full". */
export function hiddenSettings(panel, table = EASY_TIER) {
  const root = panelRoot(panel), hidden = new Set(), shown = new Set();
  for (const c of panelControls(panel)) {
    if (c.matches('.tweak-reset, .panel-reset')) continue;
    if (tierOf(c, root, table) !== 'full' || !appliesNow(c, panel)) continue;
    const key = controlKey(c) || c;
    if (hidden.has(key) || shown.has(key)) continue;
    (controlChanged(c, typeof key === 'string' ? key : null) === true ? shown : hidden).add(key);
  }
  return { count: hidden.size, changed: shown.size, keys: [...hidden].filter((k) => typeof k === 'string') };
}

// ── the mode (per device) ──
const _listeners = new Set();
let _tier = null;
/** The device's mode: its saved choice, else the run's declared default (a probe's window.__uiTierDefault, e.g. the brick
 *  matrix running in Full), else UI_TIER_DEFAULT. */
export function readUiTier() {
  try { const v = localStorage.getItem(UI_TIER_STORAGE_KEY); if (UI_TIERS.includes(v)) return v; } catch (_) { /* blocked storage */ }
  const hook = typeof window !== 'undefined' ? window.__uiTierDefault : null;
  return UI_TIERS.includes(hook) ? hook : UI_TIER_DEFAULT;
}
export const getUiTier = () => _tier || readUiTier();
export function onUiTierChange(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }

function applyUiTier(tier, doc) {
  _tier = tier;
  if (doc.body) doc.body.dataset.uiTier = tier;
  for (const b of doc.querySelectorAll('[data-ui-tier-pick]')) b.setAttribute('aria-pressed', b.dataset.uiTierPick === tier ? 'true' : 'false');
  for (const fn of [..._listeners]) { try { fn(tier); } catch (e) { console.error('[easy-mode] listener', e); } }
}
/** The Easy | Full switch: remembered on this device; writes no setting (the board, P, the undo stack are untouched). */
export function setUiTier(tier, doc = document) {
  if (!UI_TIERS.includes(tier)) return false;
  try { localStorage.setItem(UI_TIER_STORAGE_KEY, tier); } catch (_) { /* not remembered */ }
  applyUiTier(tier, doc);
  return true;
}

/** At start, after the panels' tables built their rows: stamp the tiers, wire the header switch, apply the device's mode. */
export function initEasyMode(doc = document) {
  stampTiers(doc);
  for (const b of doc.querySelectorAll('[data-ui-tier-pick]')) {
    if (b.dataset.uiTierWired) continue;
    b.dataset.uiTierWired = '1';
    b.addEventListener('click', () => setUiTier(b.dataset.uiTierPick, doc));
  }
  applyUiTier(readUiTier(), doc);
  return _tier;
}

/** Tests only. */
export function _resetEasyModeForTests() { _listeners.clear(); _tier = null; }
