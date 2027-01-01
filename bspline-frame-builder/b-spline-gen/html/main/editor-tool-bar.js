/**
 * main/editor-tool-bar.js -- the editor's CONTEXT BAR (owner 2026-11-27: "go over all features and tools and see how to move
 * some of the tool settings over there"): the strip at the top of the 2D canvas (#editorToolBar, inside #editorToolbarTop)
 * shows the settings of the ACTIVE tool -- what configures the next stroke or acts on the current selection -- and changes
 * with the tool. A LAYER's settings (stored on a layer / patch / element: how it carves) stay in the side panel.
 * Generalised from the Height tab's options bar (main/height-panel.js, its first user): ONE bar, ONE table, ONE sync.
 *
 * EDITOR_TOOL_BAR[tab][tool] = the tool's row, in order. An item is
 *   { host: '<element id>' }   an EXISTING control group, MOVED into the bar while its tool is active (its id, wiring and
 *                              tests kept; nothing is rebuilt). A hosted group lives in the bar or PARKED (the hidden
 *                              #editorToolBarParked): it is never in a side panel too (owner: a setting shows in ONE place).
 *                              `counts`: how many controls the group shows (default 1), for the owner's 6-item rule.
 *   { control | widget, ... }  a control the tab's own module renders (registerToolBarTab `build` / `sync`): the Height
 *                              tab's compact controls (main/height-panel.js HEIGHT_CONTROLS ids) and read-outs.
 *   { more: [items] }          the overflow '⋯': a button at that place whose small sheet holds `items` (the same kinds).
 * TOOL_BAR_END[tab] is appended to every row of that tab (the Height stock line).
 * Owner rule (2026-11-27): "5-6 at most per context" -- a row shows at most TOOL_BAR_MAX_ITEMS items, the '⋯' and the end
 * items included (toolBarItemCount; tests/editor-tool-bar.test.js holds every declared row to it). The rest go in the '⋯'.
 *
 * The tool key: the editor's gesture mode (window.svgEditor._currentMode), unless the tab registers its own `tool()` (the
 * Brick tab: its tool + sub-tool; the Height tab: its HEIGHT_TOOLS id); TOOL_BAR_SELECTION_ROWS turns it into the selection's
 * row while something is selected. The bar shows nothing on a tab / tool with no row.
 *
 * EVERY TOOL IN THE TOP BAR (owner 2026-12-23, the 2D editor redesign step 2): #editorToolbarTop is TWO rows on a phone -- the
 * tools (#editorToolBarTools), then the settings (#editorToolBarSettings: this context bar and the aids beside it); one row
 * of both side by side on a wider screen. The rows never come and go (a tab with no tools shows a hint; a tool with no
 * settings leaves its row empty), so the canvas never moves when the feature or the tool changes (advisor, audit Q5).
 *   TOOL_BAR_TOOLS[tab]    the element holding the tab's tool buttons (moved into the tools row once, kept there: ids,
 *                          handlers, shortcuts, active states untouched), or `hint` for a tab with none
 *   TOOL_BAR_OPTIONS[tab]  the tools with OPTIONS: a corner mark on the button; a tap on the ARMED tool opens them, a
 *                          choice popover (main/icon-select.js, the app's one picker) of an existing row's buttons -- a
 *                          pick clicks that button, so the option keeps its one home, its wiring and its tests
 */
import { getEditorTab } from './editor-tabs.js';
import { mountIconSelect, isIconSelect, refreshIconSelect } from './icon-select.js';

export const TOOL_BAR_MAX_ITEMS = 6;
/** `top`: the editor's whole top bar (both rows); `tools`: its tools row (what the ESP panel's Toolbar hides off the site,
 *  main/esp-panel-hide.js 'tools'); `settings`: its settings row, the context bar's parent with every drawing-aid group
 *  beside it (grid, stroke, colour, style, font, expand: the ESP panel's Tool settings, 'options'); `hint`: the tools row's
 *  line on a tab with no tools; `options`: the select behind the tool options popover. */
export const TOOL_BAR_IDS = Object.freeze({ group: 'editorToolBarGroup', bar: 'editorToolBar', parked: 'editorToolBarParked', top: 'editorToolbarTop',
  tools: 'editorToolBarTools', settings: 'editorToolBarSettings', hint: 'editorToolBarHint', options: 'editorToolOptionsSelect' });

const h = (id, counts) => Object.freeze(counts ? { host: id, counts } : { host: id });
const row = (...items) => Object.freeze(items);
const more = (...items) => Object.freeze({ more: Object.freeze(items) });

/** PICTOGRAMS (owner 2026-11-27: "if we are adding picto in the top bar, we might as well convert other ones too, if it fits,
 *  as long as it is not too big"): a small choice in the bar shows icon-only segments, the word in each button's title and
 *  aria-label; an icon stays within the bar's control height (styles/editor.css .tool-bar-picto). A hosted group declares
 *  `pictos: { <button id>: <svg> }`; a tab's own compact choice declares `picto: true` on its bar item (its tab module draws
 *  the icons: main/height-panel.js BAR_PICTOS) -- both through pictoButton. */
const svg16 = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">${body}</svg>`;
export const TOOL_BAR_ICONS = Object.freeze({
  styleStroke: svg16('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/>'),
  styleFill: svg16('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none"/>'),
  styleBoth: svg16('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity="0.35"/>'),
  selReplace: svg16('<rect x="3" y="3" width="10" height="10" stroke-dasharray="2.5 1.5"/>'),
  selAdd: svg16('<rect x="1.5" y="1.5" width="8" height="8" stroke-dasharray="2.5 1.5"/><path d="M12 8v7M8.5 11.5h7"/>'),
  selSubtract: svg16('<rect x="1.5" y="1.5" width="8" height="8" stroke-dasharray="2.5 1.5"/><path d="M8.5 11.5h7"/>'),
  shapeRect: svg16('<rect x="2" y="3.5" width="12" height="9" stroke-dasharray="2.5 1.5"/>'),
  shapeEllipse: svg16('<ellipse cx="8" cy="8" rx="6" ry="4.5" stroke-dasharray="2.5 1.5"/>'),
});
/** One choice button as a pictogram (its word kept as its title and aria-label). */
export function pictoButton(btn, icon) {
  if (!btn || !icon || btn.dataset.picto) return;
  const word = btn.getAttribute('aria-label') || btn.textContent.trim();
  if (word) btn.setAttribute('aria-label', word);
  if (!btn.title) btn.title = word;
  btn.innerHTML = icon;
  btn.dataset.picto = '1';
  btn.classList.add('tool-bar-picto');
}

// ── Draw (artwork) ───────────────────────────────────────────────────────────────────────────────────────────────────
// the drawing tools' look (Stroke width, Colour, Style), on the selection too; the Font group (its family, size and the
// Symbols keyboard) shows in Select while a text is selected (editor-ui.js TOOLBAR_GROUPS hides the stroke for a text)
const STROKE = h('editorStrokeGroup'), COLOUR = h('editorColorGroup'), FONT = h('editorFontGroup', 3);
/** The selection's size and position (X, Y, W, H in inches: editor/properties-shape-geom.js), one group of two pairs. */
const GEOM = h('editorShapeGeomGroup', 2);
const STYLE = Object.freeze({ host: 'editorFillModeGroup',
  pictos: Object.freeze({ editorFillModeStroke: TOOL_BAR_ICONS.styleStroke, editorFillModeFill: TOOL_BAR_ICONS.styleFill, editorFillModeBoth: TOOL_BAR_ICONS.styleBoth }) });
const DRAWING = row(STROKE, COLOUR, STYLE);
// the Stripe tool (shared by Draw, Lattice and Brick; editor/properties-stripe.js): By Count / By Length, the count or the
// length (one shows), the pattern chips, Colours A / B / C; in the '⋯' the ratio, its note, Use C + reset, the colour
// presets. (The Brick tab's Stripe tool is gone -- Fred 2026-12-27, "Stripe is stupid".)
const STRIPE_SIZE = [h('stripeDriveRow'), h('stripeCountRow'), h('stripeLengthRow'), h('stripePatternPresets')];
const STRIPE_MORE = [h('stripePatternRatioRow'), h('stripePatternClampNote'), h('stripeColoursHead')];
export const STRIPE_BAR = row(...STRIPE_SIZE, h('stripeColorSwatches'), more(...STRIPE_MORE, h('stripeColorPresets')));

// the Height tab's selection pieces (main/height-panel.js): compact controls built per row (pictograms where an honest icon
// exists), and the buttons built once
const SEL = Object.freeze({
  combine: Object.freeze({ control: 'selCombine', picto: true }), feather: Object.freeze({ control: 'featherIn', step: 0.01 }),
  shape: Object.freeze({ control: 'selShape', picto: true }), move: Object.freeze({ widget: 'moveActions' }),
});
// the brush's own '⋯' (the Brush and the Eraser): its small, rarely used settings (the panel's controls, hosted). Too big for
// the bar's six (owner 2026-11-27: "if it's too big we'll keep them in the sidebar"): Hardness, Flow, Amount, Set height stay in
// the panel's Brush section, with the VISUAL Tip and Falloff pickers ("profile is something i'd want in the sidebar")
const BRUSH_MORE = Object.freeze(['spacing', 'pressureSize', 'pressureOpacity', 'buildUp'].map((id) => h(`heightCtl_${id}`)));
// a tool that paints with the brush in ITS OWN mode (main/height-panel.js: the Eraser, the Blur): Size and Opacity on the bar
const BRUSH_OWN_MODE_ROW = row({ control: 'sizeIn', step: 0.05 }, { control: 'opacity', step: 0.05 }, more(...BRUSH_MORE));
const SEL_BTN = Object.freeze({ feather: h('heightSelFeather'), all: h('heightSelAll'), invert: h('heightSelInvert'), clear: h('heightSelClear'), fromShape: h('heightSelShapePick') });

export const EDITOR_TOOL_BAR = Object.freeze({
  artwork: Object.freeze({
    select: row(STROKE, COLOUR, STYLE, FONT),
    // a SELECTED shape (owner 2026-12-23, "Only its shape"): ONLY the shape's own settings -- its stroke width, colour, fill
    // style and its size / position (numbers, editor/properties-shape-geom.js); a layer's settings (Relief, Height, Strength,
    // Z offset, the tool profile...) stay in the panels. A text: its colour, font and size / position (TOOL_BAR_SELECTION_ROWS)
    'select.shape': row(STROKE, COLOUR, STYLE, GEOM),
    'select.text': row(COLOUR, FONT, GEOM),
    node: DRAWING,
    draw: DRAWING, line: DRAWING, rect: DRAWING, circle: DRAWING,
    erase: row(STROKE), // the eraser's width is the stroke width
    text: row(COLOUR, FONT), // the colour first: on a phone it stays in view (the font group is wider than the screen's bar)
    expand: row(h('editorExpandGroup', 3)), // Detail, EXPAND, UN-EXPAND
    stripe: STRIPE_BAR,
  }),
  // ── Lattice ──────────────────────────────────────────────────────────────────────────────────────────────────────
  lattice: Object.freeze({
    // the add-kind row (Select / Rail / Tie / Node: editor/lattice-side-column.js) and the selected piece's Colour / Reset
    // (editor/lattice-piece-panel.js); the generator settings and the piece Width (all) -- the lattice's own width -- stay in
    // the panel
    // the region's draw action (Draw a rail / tie / node: no options -- the region picked it) and the selected piece's colour
    lattice: row(h('editorShapeLatticePieceColour')),
    shapeLattice: row(h('editorShapeLatticePieceColour')),
    select: DRAWING,
    // item 7 (Fred 2026-12-25): lattice pieces selected with Select -- the piece's own actions (colour, reset, delete)
    'select.piece': row(h('editorShapeLatticePieceColour')),
    erase: row(STROKE),
    stripe: STRIPE_BAR,
  }),
  // ── Brick (the key: main/brick-panel.js brickToolBarKey -- its tool, or tool.subTool) ───────────────────────────────
  // what the armed sub-tool or the next stroke uses. A region's canvas tools (Select / Area / Heights / Pick bricks / Blocks) are
  // TOOLS in the tools row (Fred 2026-12-28: main/brick-panel.js BRICK_TOOLS `action`), not a row here. The Wall / Frame /
  // General settings (the element's own: how it lays and carves) stay in the panel's sections (main/brick-tab-sections.js);
  // none of the SHARED_ROWS moves.
  brick: Object.freeze({
    wall: row(), // Select and Pick bricks: no settings
    'wall.heights': row(h('brickHeightPickRow_wall', 5)), // the picked chip, Lower / step / Raise, Set to value, Reset height, the count + clear all
    'wall.area': row(h('brickWallAreaRow', 2)), // the Area width chips, Clear areas at its end
    frame: row(),
    'frame.heights': row(h('brickHeightPickRow_frame', 5)),
    'frame.blocks': row(h('brickBlocksRow_frame', 2)),
    // the Remove tool (Fred 2026-12-28), on every region: the removed count, a stale-records note and Clear removals (one row,
    // hosted by each region's key); on the Strokes its Draw / Select stay first, the way back to drawing
    'wall.remove': row(h('brickRemoveRow', 2)),
    'frame.remove': row(h('brickRemoveRow', 2)),
    'brush.remove': row(h('brickSubTools_brush'), h('brickRemoveRow', 2)),
    // the Brick stroke's next stroke (or the selected stroke): Width / pattern (its picker chip), Stripes (Fred 2026-12-27),
    // Lift on the bar; Profile (Striped | Continuous) with its Orientation (Continuous only) in the '⋯' (its Uneven lengths: General's one,
    // general-size 2027-01-01).
    // (batch-1229b: Select first in every tools row made the bar 30 px narrower -- at iPad portrait 820 the row ran 25 px past
    // it, Lift's box cut; the Profile pair went to the '⋯' beside the Orientation it governs.) Its Accent row (a grid of
    // accent icons) is too big for the bar: its panel section stays
    brush: row(h('brickSubTools_brush'), h('brickBrushPresetRow'), h('brickBrushStripesRow'), h('brickRaisedLevelRow'),
      more(h('brickBrushProfileRow'), h('brickBrushOrientationRow'))),
    // the Grout cut tool (Fred 2026-12-27): no settings -- its joint is the strokes' own (Size & joint). Its how-to sits here
    // (bricks audit 2: in the panel it was under the phone's drawer), rendered by main/brick-panel.js (BRICK_BAR_TOOL_HINT)
    groutCut: row(Object.freeze({ widget: 'toolHint' })),
  }),
  // ── Height (the key: main/height-panel.js HEIGHT_TOOLS id; its items rendered by that module) ───────────────────────
  height: Object.freeze({
    // the brush (owner 2026-11-27): Size, Mode (its ▲ ▼ ＝ glyphs; Smooth is the Blur tool since 2026-12-24), the Set grey, Opacity on the bar; Invert, the grey system
    // and the small rarely used ones in its '⋯'; Hardness, Flow, Amount, Set height and the Tip / Falloff pickers: the panel's
    brush: row({ control: 'sizeIn', step: 0.05 }, { control: 'mode', picto: true }, { widget: 'greyChip', label: 'Set' }, { control: 'opacity', step: 0.05 },
      more(h('heightCtl_invert'), ...BRUSH_MORE)),
    eraser: BRUSH_OWN_MODE_ROW,
    blur: BRUSH_OWN_MODE_ROW, // the Blur (owner 2026-12-24): the brush in its own mode, as the Eraser
    // the Stamp (Fred 2026-11-30): its Size and Rotation, the brush's Mode (▲ ▼ ＝) and Opacity on the bar; Invert and a
    // link to the panel's Brush section in its '⋯' -- the edge (Hardness, the Falloff picker), Amount and Set height are the
    // brush's own panel controls, shown there while the Stamp is armed (a setting shows in ONE place). The Shape picker
    // (visual) is the side panel's too (no bar chip: the brush's Tip has none either)
    shapeStamp: row({ control: 'stampSizeIn', step: 0.05 }, { control: 'mode', picto: true }, { control: 'opacity', step: 0.05 }, { control: 'stampRotation', step: 15 },
      more(h('heightCtl_invert'), { widget: 'falloffLink' })),
    // the selection tools (marquee-move, owner 2026-11-27: "those extra features are better in a contextual toolbar"): each
    // tool's row holds the selection's settings and buttons -- the most used on the bar, the rest in its '⋯'. The buttons
    // (Feather, Select all, Invert, Clear, From a Draw shape) are built ONCE (main/height-panel.js) and hosted by every row. The
    // Feather PROFILE (a visual picker) and its curve are the side panel's 'Feather profile' section (owner 2026-11-27)
    marquee: row(SEL.shape, SEL.combine, SEL.feather, SEL_BTN.clear, more(SEL_BTN.invert, SEL_BTN.feather, SEL_BTN.all, SEL_BTN.fromShape, SEL.move)),
    selectLasso: row(SEL.combine, SEL.feather, SEL_BTN.invert, SEL_BTN.clear, more(SEL_BTN.feather, SEL_BTN.all, SEL_BTN.fromShape, SEL.move)),
    wand: row({ control: 'wandToleranceIn', step: 0.005 }, { control: 'wandContiguous' }, SEL.combine, SEL.feather,
      more({ control: 'sampleFrom' }, SEL_BTN.invert, SEL_BTN.clear, SEL_BTN.feather, SEL_BTN.all, SEL_BTN.fromShape, SEL.move)),
    // (the grey system, greyZero, is the PATCH's setting -- the panel's grey palette section, not the bar: advisor audit 2026-11-27)
    eyedropper: row({ control: 'sampleFrom' }, { widget: 'greyChip', label: 'Picked' }),
    // the Select tool (id 'move', marquee-move)
    move: row({ widget: 'moveActions', hint: 'Drag to move the selection, else the picked layer (feature row: the whole patch)' }, SEL_BTN.all, SEL_BTN.invert, SEL_BTN.clear,
      more(SEL.combine, SEL.feather, SEL_BTN.feather, SEL_BTN.fromShape)),
    gradient: row({ control: 'gradStartIn', step: 0.01 }, { control: 'gradEndIn', step: 0.01 }, { control: 'gradType' }, { control: 'gradMode' },
      { control: 'gradOpacity', step: 0.05 }), // its Curve picker (visual) and the custom curve: the side panel's
    text: row({ control: 'textSizeIn', step: 0.05 }, { control: 'textRotation', step: 15 }),
    fill: row({ control: 'fillHeightIn', step: 0.01 }, { control: 'fillOpacity', step: 0.05 }, h('heightFillApply')),
  }),
});
/** The drawing AIDS beside the bar in the top strip (#editorToolbarTop): per tab, which tools show each ('*': every tool).
 *  The Grid (show / snap / size) is the drawing tools' aid -- on the Brick tab only for the brushes that draw strokes
 *  (advisor audit 2026-11-27: it showed for Wall / Frame / Scissors too). (The strip no longer hides when neither has
 *  anything -- the Wood frame, a Mesh: owner 2026-12-23, the rows stay so the canvas never moves.) */
export const TOOL_BAR_AIDS = Object.freeze({
  artwork: Object.freeze({ editorGridGroup: '*' }),
  lattice: Object.freeze({ editorGridGroup: '*' }),
  brick: Object.freeze({ editorGridGroup: Object.freeze(['brush', 'groutCut']) }), // the two stroke tools (Fred 2026-12-27)
});
const aidShows = (tools, tool) => tools === '*' || (tool != null && tools.includes(String(tool).split('.')[0]));
/** Appended to every row of a tab: the Height tab's stock line (main/height-panel.js heightStockLines). */
export const TOOL_BAR_END = Object.freeze({ height: row({ widget: 'stock' }) });

/** The SELECTION's rows (owner 2026-12-23, "Only its shape"): per tab, per tool, `(editor) => row key | null` -- the row
 *  shown while something is selected with that tool (null: the tool's own row). */
const selectedEls = (ed) => (ed && ed._selectedElements) || [];
const isTextEl = (el) => { const n = el && (el.node || el); return !!n && (n.tagName === 'text' || n.nodeName === 'text'); };
/** A generated lattice piece (a rail / tie / node: data-lattice) or a contour segment (data-contour-seg). */
const isLatticePieceEl = (el) => { const n = el && (el.node || el); return !!n && typeof n.hasAttribute === 'function' && (n.hasAttribute('data-lattice') || n.hasAttribute('data-contour-seg')); };
export const TOOL_BAR_SELECTION_ROWS = Object.freeze({
  artwork: Object.freeze({ select: (ed) => (!selectedEls(ed).length ? null : selectedEls(ed).some(isTextEl) ? 'select.text' : 'select.shape') }),
  lattice: Object.freeze({ select: (ed) => (selectedEls(ed).some(isLatticePieceEl) ? 'select.piece' : null) }),
});

/** THE TOOLS ROW (owner 2026-12-23): per editor tab (main/editor-tabs.js EDITOR_TABS id), where its tool buttons are --
 *  `host` (the element moved into #editorToolBarTools; Vector and Lattice share theirs, each showing its declared `tools`,
 *  main/art-tabs.js) -- or the `hint` its tools row shows instead (no tools: the row stays, the canvas never moves). */
export const TOOL_BAR_TOOLS = Object.freeze({
  artwork: Object.freeze({ host: 'editorToolbarArtwork' }),
  lattice: Object.freeze({ host: 'editorToolbarArtwork' }),
  brick: Object.freeze({ host: 'editorToolbarBrick' }),
  height: Object.freeze({ host: 'editorToolbarHeight' }),
  frame: Object.freeze({ hint: 'No tools: drag the frame\'s handles on the canvas' }),
  stl: Object.freeze({ hint: 'No tools yet: a Mesh is placed from its sidebar card' }),
});
/** Every tool host (tests, the ESP panel). */
export const toolBarToolHosts = () => [...new Set(Object.values(TOOL_BAR_TOOLS).map((t) => t.host).filter(Boolean))];
/** The element holding a tab's tool buttons (null: none -- the Wood frame, a Mesh). */
export const toolBarToolsRoot = (tab, doc = typeof document !== 'undefined' ? document : null) => {
  const id = (TOOL_BAR_TOOLS[tab] || {}).host;
  return id && doc ? doc.getElementById(id) : null;
};

/** TOOL OPTIONS (owner 2026-12-23: "a tool with options gets a corner mark; tapping the armed tool again opens its options"):
 *  per tab, the tools that have them -- `button` the tool's button (a selector in the tools row), `from` the existing row
 *  whose buttons ARE the choices (wherever it sits: the settings row, parked), `label` the popover's name. The popover is
 *  main/icon-select.js over #editorToolOptionsSelect; a pick clicks the chosen button (its handler, its active state). */
const opt = (button, from, label) => Object.freeze({ button, from, label });
const STRIPE_OPTIONS = opt('#toolStripe', '#stripeDriveRow', 'Stripe by');
export const TOOL_BAR_OPTIONS = Object.freeze({
  artwork: Object.freeze([STRIPE_OPTIONS]),
  lattice: Object.freeze([STRIPE_OPTIONS]), // (no lattice add options: the selected region is the kind -- Fred 2026-12-25)
  // the Brick stroke's Draw / Select (main/brick-panel.js BRICK_SUB_TOOLS)
  // (brick regions, Fred 2026-12-25: Wall / Frame are regions, not tool buttons -- their canvas tools are top-bar tools, 2026-12-28)
  brick: Object.freeze(['brush'].map((t) => opt(`#brickTool_${t}`, `#brickSubTools_${t}`, 'Mode'))), // (the Raised brush merged into it)
  // the Marquee's shape (Rectangle | Ellipse: main/height-panel.js selShape, its row's chips)
  height: Object.freeze([opt('[data-height-tool="marquee"]', '[data-tool-bar-tab="height"][data-tool-bar-tool="marquee"] [data-height-control-bar="selShape"]', 'Marquee shape')]),
});
/** The choices of a declared option: the `from` row's shown buttons -- { el, label, active }. */
export function toolOptionChoices(o, doc = typeof document !== 'undefined' ? document : null) {
  const box = doc && doc.querySelector(o.from);
  if (!box) return [];
  return [...box.querySelectorAll('button')].filter((b) => b.style.display !== 'none' && !b.hidden)
    // its words: the name it says (aria-label), else its own text, else its title (an icon-only button)
    .map((b) => ({ el: b, label: (b.getAttribute('aria-label') || b.textContent.replace(/\s+/g, ' ').trim() || b.title || '').replace(/\s+/g, ' ').trim(), active: b.classList.contains('active') }));
}
/** The declared option of a tool button in `tab`, or null. */
export const toolOptionOf = (tab, btn) => (btn ? (TOOL_BAR_OPTIONS[tab] || []).find((o) => btn.matches(o.button)) || null : null);

/** A tool's row as shown: its declared items, then its tab's end items. */
export const toolBarItems = (tab, tool) => [...((EDITOR_TOOL_BAR[tab] || {})[tool] || []), ...(TOOL_BAR_END[tab] || [])];
/** How many items a row shows on the bar (the owner's 6-item rule): a hosted group by its `counts`, the '⋯' as one. */
export const toolBarItemCount = (items) => items.reduce((n, it) => n + (it.host ? it.counts || 1 : 1), 0);
/** Every hosted id of `items`, the overflow's included. */
const hostsOf = (items) => items.flatMap((it) => (it.more ? hostsOf(it.more) : it.host ? [it.host] : []));
const ALL_HOSTS = Object.freeze([...new Set(Object.values(EDITOR_TOOL_BAR).flatMap((tools) => Object.values(tools).flatMap((r) => hostsOf(r))))]);
/** Every element the bar hosts somewhere (tests, the brick matrix: none of them may sit in a side panel). */
export const toolBarHostIds = () => [...ALL_HOSTS];

const _tabs = {}; // tab -> { tool, build, sync, decorate } (registerToolBarTab)
const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const editorMode = () => (typeof window !== 'undefined' && window.svgEditor ? window.svgEditor._currentMode : null);
const rowKey = (tab, tool) => `${tab}:${tool}`;

/** The active tab's tool key (null: no row). */
export function activeToolBarKey(tab = getEditorTab()) {
  const t = _tabs[tab];
  let tool = t && t.tool ? t.tool() : editorMode();
  const sel = tool != null ? (TOOL_BAR_SELECTION_ROWS[tab] || {})[tool] : null;
  const selKey = sel ? sel(typeof window !== 'undefined' ? window.svgEditor : null) : null;
  if (selKey && (EDITOR_TOOL_BAR[tab] || {})[selKey]) tool = selKey;
  return tool != null && (EDITOR_TOOL_BAR[tab] || {})[tool] ? tool : null;
}

/** A tab's own pieces: `tool()` its key, `build(item, tool)` a node for its own items, `sync(node, item, tool)` refreshes
 *  one, `decorate(row, tool)` marks its row (the Height tab's data-height-bar-tool). Builds the tab's rows now. */
export function registerToolBarTab(tab, hooks = {}) {
  _tabs[tab] = { ...hooks };
  _wire();
  const bar = $(TOOL_BAR_IDS.bar);
  if (bar) { for (const r of bar.querySelectorAll(`[data-tool-bar-tab="${tab}"]`)) r.remove(); renderTab(bar, tab); }
  syncToolBar();
}

// the nodes a row built for its own items (by row element, then item), and each '⋯''s sheet
const _built = new WeakMap();

function buildItem(item, tab, tool) {
  if (item.host) return null; // moved in at sync
  if (item.more) {
    const wrap = document.createElement('div');
    wrap.className = 'tool-bar-item tool-bar-more';
    wrap.dataset.toolBarMore = '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'editor-fillmode-btn tool-bar-more-btn';
    btn.textContent = '⋯';
    btn.title = 'More settings for this tool';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    const sheet = document.createElement('div');
    sheet.className = 'tool-bar-more-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.hidden = true;
    wrap.append(btn, sheet);
    _built.set(sheet, item.more.map((it) => buildItem(it, tab, tool)));
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggleSheet(wrap); });
    return wrap;
  }
  const t = _tabs[tab];
  const n = t && t.build ? t.build(item, tool) : null;
  return n || null;
}

function renderTab(bar, tab) {
  for (const tool of Object.keys(EDITOR_TOOL_BAR[tab] || {})) {
    const r = document.createElement('div');
    r.className = 'tool-bar-row';
    r.dataset.toolBarRow = '';
    r.dataset.toolBarTab = tab;
    r.dataset.toolBarTool = tool;
    r.style.display = 'none';
    const t = _tabs[tab];
    if (t && t.decorate) t.decorate(r, tool);
    const items = toolBarItems(tab, tool);
    const nodes = items.map((it) => buildItem(it, tab, tool));
    for (const n of nodes) if (n) r.appendChild(n);
    _built.set(r, nodes);
    bar.appendChild(r);
  }
}
const rowOf = (bar, tab, tool) => bar.querySelector(`[data-tool-bar-tab="${tab}"][data-tool-bar-tool="${tool}"]`);

/** Puts `items` into `box` in their declared order (hosts moved in, built nodes kept); moves only what is out of place --
 *  a re-append of a node already there would blur a field being typed in. */
function place(box, items, nodes) {
  for (const it of items) if (it.host && it.pictos) for (const [bid, icon] of Object.entries(it.pictos)) pictoButton($(bid), icon);
  const want = items.map((it, i) => (it.host ? $(it.host) : nodes[i])).filter(Boolean);
  const have = [...box.children];
  if (want.length === have.length && want.every((n, i) => n === have[i])) return want;
  for (const n of want) box.appendChild(n);
  return want;
}

let _open = null; // the '⋯' wrapper whose sheet is open
function closeSheet() {
  if (!_open) return;
  const sheet = _open.querySelector('.tool-bar-more-sheet');
  if (sheet) sheet.hidden = true;
  _open.querySelector('.tool-bar-more-btn')?.setAttribute('aria-expanded', 'false');
  _open = null;
}
/** The sheet floats under its button (position:fixed: the bar scrolls sideways and would clip it), kept on screen. */
function toggleSheet(wrap) {
  if (_open === wrap) { closeSheet(); return; }
  closeSheet();
  const sheet = wrap.querySelector('.tool-bar-more-sheet');
  const btn = wrap.querySelector('.tool-bar-more-btn');
  if (!sheet || !btn) return;
  sheet.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  _open = wrap;
  const r = btn.getBoundingClientRect();
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
  const w = Math.min(sheet.getBoundingClientRect().width || 300, vw - 8);
  sheet.style.left = `${Math.round(Math.max(4, Math.min(r.right - w, vw - w - 4)))}px`;
  sheet.style.top = `${Math.round(r.bottom + 4)}px`;
}
/** Opens the active row's '⋯' sheet (tests, the brick matrix). */
export function openToolBarMore() {
  const bar = $(TOOL_BAR_IDS.bar);
  const tab = getEditorTab(), tool = activeToolBarKey(tab);
  const r = bar && tool != null ? rowOf(bar, tab, tool) : null;
  const wrap = r && r.querySelector(':scope > [data-tool-bar-more]');
  if (wrap && _open !== wrap) toggleSheet(wrap);
  return wrap ? wrap.querySelector('.tool-bar-more-sheet') : null;
}

/** The hidden home of every hosted group (#editorToolBarParked; made beside the bar when a page has none). A tab module
 *  builds a group it hosts in several rows ONCE, here (the Height selection buttons). */
export function toolBarParked() {
  let p = $(TOOL_BAR_IDS.parked);
  if (!p && typeof document !== 'undefined') {
    p = document.createElement('div');
    p.id = TOOL_BAR_IDS.parked;
    p.hidden = true;
    ($(TOOL_BAR_IDS.group)?.parentElement || $(TOOL_BAR_IDS.bar)?.parentElement || document.body).appendChild(p);
  }
  return p;
}

let _lastKey = null;
/** Shows the active tab's tool row: its hosted groups moved in (every other hosted group parked), the tab's own items
 *  refreshed (its `sync`), the bar's group shown only when the row has something. Safe any time. */
export function syncToolBar() {
  const bar = $(TOOL_BAR_IDS.bar);
  if (!bar) return;
  const tab = getEditorTab();
  if (EDITOR_TOOL_BAR[tab] && !bar.querySelector(`[data-tool-bar-tab="${tab}"]`)) renderTab(bar, tab);
  const tool = activeToolBarKey(tab);
  const key = tool == null ? null : rowKey(tab, tool);
  if (key !== _lastKey) { closeSheet(); _lastKey = key; }
  const active = tool == null ? null : rowOf(bar, tab, tool);
  const items = active ? toolBarItems(tab, tool) : [];
  const wanted = new Set(hostsOf(items));
  const parked = toolBarParked();
  if (parked) for (const id of ALL_HOSTS) { const n = $(id); if (n && !wanted.has(id) && n.parentElement !== parked) parked.appendChild(n); }
  for (const r of bar.querySelectorAll('[data-tool-bar-row]')) r.style.display = r === active ? 'flex' : 'none';
  let shown = 0;
  if (active) {
    const nodes = _built.get(active) || [];
    shown = place(active, items, nodes).length;
    items.forEach((it, i) => {
      if (it.more) { const sheet = nodes[i] && nodes[i].querySelector('.tool-bar-more-sheet'); if (sheet) place(sheet, it.more, _built.get(sheet) || []); }
    });
    const t = _tabs[tab];
    if (t && t.sync) {
      const each = (list, ns) => list.forEach((it, i) => {
        if (it.more) { const sheet = ns[i] && ns[i].querySelector('.tool-bar-more-sheet'); if (sheet) each(it.more, _built.get(sheet) || []); }
        else if (!it.host && ns[i]) t.sync(ns[i], it, tool);
      });
      each(items, nodes);
    }
  }
  const group = $(TOOL_BAR_IDS.group);
  if (group) { group.hidden = !shown; group.style.display = shown ? 'flex' : 'none'; }
  // the aids beside the bar, per tool (TOOL_BAR_AIDS; '*' = left to the tab's own rules)
  const tt = _tabs[tab];
  const rawTool = tt && tt.tool ? tt.tool() : editorMode();
  let aids = false;
  for (const [gid, tools] of Object.entries(TOOL_BAR_AIDS[tab] || {})) {
    const on = aidShows(tools, rawTool);
    aids = aids || on;
    const n = $(gid);
    if (n && tools !== '*') n.style.display = on ? 'flex' : 'none';
  }
  // (the strip used to hide when neither the bar nor an aid had anything -- the Wood frame, a Mesh -- and the canvas jumped
  // 38-48 px: owner / advisor 2026-12-23, audit Q5, the rows stay; an empty settings row is an empty band of its fixed height)
  void aids;
  syncToolBarTools(tab);
  syncToolBarScrollHint();
}

/** The tools row (TOOL_BAR_TOOLS): the active tab's tool host moved in (once) and shown, every other host hidden, the hint
 *  for a tab with none; the buttons with options (TOOL_BAR_OPTIONS) marked. Safe any time. */
export function syncToolBarTools(tab = getEditorTab()) {
  const row = $(TOOL_BAR_IDS.tools);
  if (!row) return;
  const def = TOOL_BAR_TOOLS[tab] || {};
  const hint = $(TOOL_BAR_IDS.hint);
  for (const id of toolBarToolHosts()) {
    const n = $(id);
    if (!n) continue;
    if (n.parentElement !== row) row.insertBefore(n, hint && hint.parentElement === row ? hint : null);
    const on = id === def.host;
    if (on) { if (n.style.display === 'none') n.style.display = 'flex'; } else n.style.display = 'none';
  }
  if (hint) { hint.textContent = def.host ? '' : (def.hint || ''); hint.hidden = !!def.host || !def.hint; }
  const marked = new Set();
  for (const o of TOOL_BAR_OPTIONS[tab] || []) for (const b of row.querySelectorAll(o.button)) { b.setAttribute('data-tool-options', o.label); marked.add(b); }
  for (const b of row.querySelectorAll('[data-tool-options]')) if (!marked.has(b)) b.removeAttribute('data-tool-options');
}

// ---- the TOOL OPTIONS popover (TOOL_BAR_OPTIONS): one picker over #editorToolOptionsSelect, its chip parked over the tool ----
let _optNow = null; // { option, choices } while the popover is built for a tool
/** A choice button's icon for its popover tile: a copy of its svg that keeps the colour variables it reads where the button
 *  sits (a lattice kind's var(--kind-rails), set on the Lattice panel and its add row: editor/lattice-side-column.js), so the
 *  tile shows the lattice's own kind colours, as the button does. */
function tileIcon(btn) {
  const svg = btn.querySelector('svg');
  if (!svg) return '';
  const copy = svg.cloneNode(true);
  const names = [...new Set([...svg.outerHTML.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))];
  const cs = names.length && typeof getComputedStyle === 'function' ? getComputedStyle(svg) : null;
  for (const n of names) {
    let v = cs ? cs.getPropertyValue(n).trim() : '';
    for (let e = svg; !v && e && e.style; e = e.parentElement) v = e.style.getPropertyValue(n).trim(); // set inline up the tree
    if (v) copy.style.setProperty(n, v);
  }
  return copy.outerHTML;
}
/** The popover's picker (mounted once): main/icon-select.js over the hidden select; its chip is invisible, placed over the
 *  tool's button when opened, so the grid opens under the tool. A pick clicks the chosen row button. */
function optionsPicker() {
  const select = $(TOOL_BAR_IDS.options);
  if (!select) return null;
  if (!isIconSelect(select)) {
    const tile = (c) => `<span class="tool-options-tile">${tileIcon(c.el)}<span>${c.label.replace(/[<&]/g, (x) => (x === '<' ? '&lt;' : '&amp;'))}</span></span>`;
    const wrap = mountIconSelect(select, {
      label: 'Tool options',
      columns: { phone: 3, desktop: 4 },
      tilePx: 72,
      pickSame: true,
      iconFor: (v) => { const c = _optNow && _optNow.choices[Number(v)]; return c ? tile(c) : ''; },
    });
    if (!wrap) return null;
    wrap.id = 'editorToolOptionsPick';
    wrap.classList.add('tool-options-pick');
    const chip = wrap.querySelector('.icon-select-button');
    if (chip) { chip.id = 'editorToolOptionsChip'; chip.tabIndex = -1; chip.setAttribute('aria-hidden', 'true'); }
    select.addEventListener('change', () => {
      const c = _optNow && _optNow.choices[Number(select.value)];
      if (c && c.el.isConnected) c.el.click();
    });
  }
  return select.nextElementSibling && select.nextElementSibling.classList.contains('icon-select') ? select.nextElementSibling : document.getElementById('editorToolOptionsPick');
}
/** Opens the options of the tool button `btn` (its declared TOOL_BAR_OPTIONS entry) under it. Returns the popover's grid,
 *  or null (no options, no choices). Tests, the matrix and the second tap call it. */
export function openToolOptions(btn, tab = getEditorTab()) {
  const o = toolOptionOf(tab, btn);
  const choices = o ? toolOptionChoices(o) : [];
  const wrap = choices.length ? optionsPicker() : null;
  const select = $(TOOL_BAR_IDS.options);
  if (!wrap || !select) return null;
  _optNow = { option: o, choices };
  select.innerHTML = '';
  choices.forEach((c, i) => { const op = document.createElement('option'); op.value = String(i); op.textContent = c.label; select.appendChild(op); });
  const cur = choices.findIndex((c) => c.active);
  select.selectedIndex = cur;
  refreshIconSelect(select);
  const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
  if (!chip || !grid) return null;
  const r = btn.getBoundingClientRect();
  Object.assign(chip.style, { position: 'fixed', left: `${Math.round(r.left)}px`, top: `${Math.round(r.top)}px`, width: `${Math.round(r.width)}px`, height: `${Math.round(r.height)}px`, minWidth: '0' });
  grid.setAttribute('aria-label', o.label);
  if (grid.style.display === 'none') chip.click();
  return grid;
}
/** The open popover's grid, or null. */
export function toolOptionsGrid() {
  const g = document.querySelector('#editorToolOptionsPick .icon-select-grid');
  return g && g.style.display !== 'none' ? g : null;
}

/** Owner 2026-11-27 (phone: "oh scrolling may work"): the bar may scroll sideways on a narrow screen; an edge that has more
 *  content shows a fade (styles/editor.css #editorToolBarGroup[data-scroll-more]). `data-scroll-more` = 'left' / 'right' /
 *  'left right' / absent. */
export function syncToolBarScrollHint(group = $(TOOL_BAR_IDS.group)) {
  if (!group) return '';
  const left = group.scrollLeft > 1, right = group.scrollLeft + group.clientWidth < group.scrollWidth - 1;
  const v = [left ? 'left' : '', right ? 'right' : ''].filter(Boolean).join(' ');
  if (v) group.setAttribute('data-scroll-more', v); else group.removeAttribute('data-scroll-more');
  return v;
}

let _wired = false;
function _wire() {
  if (_wired || typeof document === 'undefined') return;
  _wired = true;
  for (const ev of ['editorTabChanged', 'editorModeChanged', 'editorSelectionChanged']) document.addEventListener(ev, () => syncToolBar());
  // the '⋯' sheet closes on a click outside it, on Esc
  document.addEventListener('click', (e) => { if (_open && !_open.contains(e.target)) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  // the edge hint follows the scroll and the width
  $(TOOL_BAR_IDS.group)?.addEventListener('scroll', () => syncToolBarScrollHint(), { passive: true });
  if (typeof window !== 'undefined') window.addEventListener('resize', () => syncToolBarScrollHint());
  // a hosted row re-rendering itself (the Brick Heights row) changes the bar's width with no sync of ours
  if (typeof ResizeObserver === 'function' && $(TOOL_BAR_IDS.bar)) new ResizeObserver(() => syncToolBarScrollHint()).observe($(TOOL_BAR_IDS.bar));
  // a tap on the ARMED tool (one with options) opens its options: read before the tool's own handler runs (capture), opened
  // once the tap is done (the picker closes on any click outside itself, this one included). A pointer tap or the keyboard
  // on the focused button -- not a shortcut letter (its click() has no detail and no focus: K twice re-arms, nothing more)
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest(`#${TOOL_BAR_IDS.tools} button`) : null;
    const tab = getEditorTab();
    if (!btn || !toolOptionOf(tab, btn) || !btn.classList.contains('active')) return;
    if (!(e.detail > 0 || document.activeElement === btn)) return;
    setTimeout(() => openToolOptions(btn, tab), 0);
  }, true);
}

/** Wires the bar (main.js, once): its rows follow the tab and the tool from now on. */
export function initEditorToolBar() {
  _wire();
  syncToolBar();
}
/** Tests: forget the registered tabs and the open sheet. */
export function _resetToolBarForTests() { for (const k of Object.keys(_tabs)) delete _tabs[k]; _open = null; _lastKey = null; _optNow = null; }
