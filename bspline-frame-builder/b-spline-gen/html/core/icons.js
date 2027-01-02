/**
 * core/icons.js -- the app's UI icons, declared ONCE (Fred 2026-12-20: "UI icons: Lucide only"; he picked Lucide because its
 * lines can be edited and thickened). UI_ICONS maps the app's SEMANTIC icon name (what a button or a declared table names:
 * main/pm-toolbar.js PM_TOOLBAR `icon`, a static `<span data-ui-icon="...">` in the palette) to what draws it. Changing a
 * button's icon is a one-line edit here. An entry is one of:
 *
 *   { lucide: '<file>' }         a Lucide icon: assets/lucide/<file>.svg (copied from lucide-static, ISC), drawn inline from
 *                                core/lucide-svg.js (tools/gen_lucide_icons.mjs) -- currentColor, sized by the span's
 *                                font-size (1em box), the stroke thickness one CSS variable (--ui-icon-stroke, styles/base.css).
 *                                A CUSTOM icon (a variant of a Lucide one; Fred's rule 2026-12-21: its own file, never a per-use
 *                                style hack) is the same kind of entry: assets/lucide/<name>.svg whose first line is
 *                                `<!-- custom icon: based on lucide <x>, approved by Fred <date>, first used in b-spline -->`.
 *   { lib: '<name>' }            a LIBRARY icon (Fred's own, fred-assets custom-icons): drawn by core/lib-icons.js (the backup in
 *                                vendor/icon-backup.js at once, the library's newer copy when it answers), in the same 1em
 *                                .ui-icon box; its own stroke widths and colours stay (a lattice kind's var(--kind-*)).
 *   (No Material Symbols glyph is left: the self-hosted icon font is gone, Fred's last picks 2026-12-21.)
 *   { custom: true, source, ... } a HAND-DRAWN icon (not a library file), kept exactly as drawn where `source` says until Fred
 *                                decides (keep / a Lucide candidate / an edit); listed here so the custom ones are easy to find.
 *                                `style`: how it differs from Lucide's (24x24, 2px stroke, round caps, no fill); absent = it
 *                                matches. The sheet's "Drawn" section shows each beside its `candidates`.
 *   `recommend`: the candidate the sheet marks (or 'keep').
 */
import { LUCIDE_SVG } from './lucide-svg.js';
import { libIcons } from './lib-icons.js';

export const UI_ICON_CLASS = 'ui-icon';

const L = (lucide) => Object.freeze({ lucide });
const LIB = (lib) => Object.freeze({ lib });
const D = (source, candidates, recommend, style) => Object.freeze({ custom: true, source, candidates: Object.freeze(candidates), recommend,
  ...(style ? { style } : {}) });

const RAIL = 'bspline_gen_palette.html'; // the 2D editor's tool rail (static svgs on the buttons)
const NO_CAPS = 'no round caps / joins';

export const UI_ICONS = Object.freeze({
  // ---- the trace window and the Plot's layers (Fred 2027-01-02, "use icons wherever"; main/plot-trace-widget.js, main/plot-pen-panel.js) ----
  'trace-picture': L('image'), 'trace-traced': L('shapes'), // the two views
  'trace-colour': L('palette'), 'trace-bw': L('eclipse'), 'trace-line': L('pen-line'), // Trace as
  'trace-tip': L('circle-dot'), 'trace-found': L('pipette'), 'trace-mine': L('pen'), 'trace-layers': L('layers'),
  'trace-bright': L('sun'), 'trace-contrast': L('contrast'), 'trace-threshold': L('moon'),
  'trace-specks': L('eraser'), 'trace-smooth': L('spline'), 'trace-soften': L('droplet'),
  'plot-fill': L('paint-bucket'), 'plot-tone': L('blend'), 'plot-tone-off': L('ban'), 'plot-stipple': L('spray-can'), 'plot-benday': L('grip'), 'plot-rounds': L('donut'), 'plot-strokes': L('paintbrush'), 'plot-blotches': L('droplets'), 'plot-veins': L('worm'), // scattered dots; a grid of them
  'plot-crosshatch': L('hash'),
  'trace-auto': L('wand-sparkles'), 'trace-spacing': L('move-horizontal'), 'trace-separate': L('ungroup'), 'trace-undrop': L('undo-2'),
  'trace-add': L('plus'), 'trace-done': L('check'), 'trace-again': L('refresh-cw'),
  'plot-layer-change': L('mouse-pointer-click'), 'plot-layer-copy': L('copy'),

  // ---- Material Symbols -> Lucide (the names the app always wrote) ----
  brush: L('brush'), // Sculpt Top / Bottom: Draw
  add_circle: L('circle-plus'), // Sculpt: Inflate
  ink_eraser: L('eraser'), // Sculpt: Erase / Restore
  close: L('x'), // Settings and Export-wizard close
  search: L('search'), // the settings search box (main/settings-search.js)
  grid_view: L('layout-grid'), // Projects: Tiles view
  view_list: L('list'), // Projects: List view
  hourglass_empty: L('hourglass'), // Projects: loading
  inbox: L('inbox'), // Projects: no projects yet
  folder: L('folder'), // Projects: a folder tile / row
  image: L('image'), // Projects: a tile with no thumbnail
  description: L('file-text'), // Projects: a project row (list view)
  create_new_folder: L('folder-plus'), // PM_TOOLBAR New Folder
  note_add: L('file-plus'), // PM_TOOLBAR New
  save_as: L('save-pen'), // PM_TOOLBAR Save As
  save: L('save'), // PM_TOOLBAR Save
  sync: L('refresh-cw'), // PM_TOOLBAR From Fusion
  folder_open: L('folder-open'), // PM_TOOLBAR Load
  edit: L('pencil'), // PM_TOOLBAR Rename
  delete: L('trash'), // PM_TOOLBAR Delete

  // ---- Bricks: an icon beside every setting row (owner 2026-12-28, option A; the row -> icon table: main/brick-tab-sections.js BRICK_ROW_ICONS) ----
  // one name = one meaning: the same setting wears the same picture on every layer. Custom files are Lucide-look drawings in assets/lucide/.
  'brick-finish': L('swatch-book'), // Finish: New / Weathered / Ruin
  'brick-surface': L('brick-surface'), // Surface: clean / weathered (a face with pits)
  'brick-wear': L('brick-wear'), // Wear: how ragged the top is
  'brick-wear-depth': L('brick-wear-depth'), // Wear depth
  'brick-height': L('brick-height'), // Height: a brick and an up arrow
  'brick-missing': L('brick-missing'), // Missing bricks, and the frame's Crumble frame too (one meaning)
  relief: L('relief'), // Raised | Carved: the Relief row on every feature card
  'wall-sits': L('wall-sits'), // Wall sits: flat tiles / smooth / follow terrain
  'over-features': L('layers'), // Over features below: Cover | Add (every feature card)
  'brick-round': L('brick-round'), // Top rounding, Edge rounding
  clumping: L('magnet'), // Clumping: the missing bricks pull together
  'crumble-top-bias': L('arrow-up-to-line'), // Crumble top bias
  seed: L('dices'), // Seed: the randomness
  'seed-new': L('refresh-cw'), // the Seed row's new-seed button (Easy's Generate new seed wears the same picture)
  'look-2d': L('contrast'), // 2D look: colour vs height grey
  lift: L('move-vertical'), // EVERY Lift row (feature, wall, accent, frame, stroke)
  'brick-type': L('brick-type'), // Brick type: the material
  'brick-size': L('brick-size'), // Brick size
  colours: L('palette'), // Colours (the editor layers' palette picture)
  'joint-depth': L('joint-depth'), // Joint / grout depth
  'joint-width': L('joint-width'), // Grout width
  'grout-colour': L('paint-roller'), // Grout colour (paint-bucket stays Pixel Fill)
  rotation: L('rotate-cw-square'), // Wall rotation (rotate-ccw stays Reset)
  'stones-large': L('stones-large'), // Large stones
  'uneven-lengths': L('bricks-uneven'), // Uneven lengths on the Wall, the Frame and the Strokes
  bands: L('square-square'), // Bands, Edit bands
  'brick-orientation': L('brick-orientation'), // a frame's Style, a stroke's Orientation (stretcher / soldier)
  'quoin-corner': L('quoin-corner'), // Corner size
  'bottom-edge': L('square-dashed-bottom'), // Bottom edge (portal)
  'frame-offset': L('frame-offset'), // Offset from frame
  'fan-centre': L('fan-centre'), // Fan centre
  'window-surround': L('window-surround'), // Window surround
  'ridge-angle': L('ridge-angle'), // Ridge angle (turned bricks; its row arrives with brick-turned-units)
  'stroke-profile': L('stroke-profile'), // a stroke's Profile: striped | continuous
  stripes: L('rows-3'), // a stroke's Stripes

  // ---- Fred's last picks (2026-12-20 / 21) ----
  blur_on: L('droplet'), // the BLUR action: Sculpt Smooth and the Pixel Blur tool (owner 2026-12-24, editor icon audit 2: one picture)
  texture: L('hatch'), // Sculpt: Noise (a custom icon file: based on lucide slash)
  'tool-select': L('mouse-pointer'), // rail #toolSelect: the classic arrow, outline
  'tool-node': L('mouse-pointer-2-filled'), // rail #toolNode: the triangle pointer, filled (a custom file: based on lucide mouse-pointer-2)

  // ---- the 2D editor icon audit 2 (owner 2026-12-24, .evidence/editor-icon-audit-2: the decided rows) ----
  'tool-stripe': LIB('stripe-tool'), // rail #toolStripe (Vector + Lattice): a slanted line, runs alternating thick / thin
  'tool-line': L('slash'), // rail #toolLine (a flat dash read as minus)
  'tool-erase': L('eraser'), // rail #toolErase (Vector + Lattice); the Pixel Eraser wears it too (HEIGHT_TOOLS iconFrom)
  'tool-pen': L('pencil'), // rail #toolDraw (the freehand Pen)
  'tool-fit': L('scan'), // the canvas corner's Fit (#toolFit) and the canvas menu's Fit view: one picture
  'height-stamp': L('stamp'), // Pixel: Shape stamp (main/height-panel.js HEIGHT_TOOLS uiIcon)
  'height-lasso': L('lasso'), // Pixel: Lasso select
  'height-wand': LIB('magic-wand'), // Pixel: Magic wand
  'height-eyedropper': L('pipette'), // Pixel: Eyedropper
  'height-gradient': LIB('gradient-tool'), // Pixel: Gradient (a square ramping solid to empty)
  'height-fill': L('paint-bucket'), // Pixel: Fill
  'height-text': L('type'), // Pixel: Text (bakes typed text / emoji into a patch: editor/editor-pixel-text.js)
  'height-icon-library': L('smile-plus'), // Pixel: Icon library (Fred 2026-12-29: Noto + Fluent emoji into the Pixel feature, main/icon-library-sheet.js)
  'lattice-rail': LIB('lattice-rails'), // the Lattice tools' add row + its options popover: the layer list's Rails chip (LAYER_CHIPS)
  'lattice-tie': LIB('lattice-ties'), // ... the Ties chip
  'lattice-node': LIB('lattice-nodes'), // ... the Nodes chip
  'lattice-contour': L('circle'), // ... the Contour chip (Fred 2026-12-25: every lattice row its kind's icon; drawn in the lattice's contour colour)
  'back-line': L('arrow-left-right'), // the layer lists' Back line row (main/layer-stack.js STACK_LINES): the piece flipped side to side
  'thicken-line': L('unfold-vertical'), // the layer lists' Thicken line row (main/layer-stack.js thickenLine; was the ⛓️ emoji)
  // the Brick REGION tools in the editor's top bar (Fred 2026-12-28, "start editor tools": main/brick-panel.js BRICK_TOOLS `uiIcon`)
  'brick-select': L('mouse-pointer'), // Wall / Frame Select: Vector's Select arrow (same action, same picture)
  'brick-area': L('paint-roller'), // Wall Area: paint an area that fills with the wall
  'brick-heights': L('arrow-up-down'), // Wall / Frame Heights: raise or lower picked bricks
  'brick-pick': L('mouse-pointer-click'), // Wall Pick bricks: a click picks a brick for the Custom accent
  'brick-blocks': L('square-plus'), // Frame Blocks: tap the run to place a square block
  'brick-remove': L('eraser'), // Remove (Fred 2026-12-28): tap a brick to take it out -- the app's erase picture (Vector / Pixel Eraser)

  // ---- the ESP panel (its content types' icons come from the client's PANEL_TYPES, esp32-lab fb5199c, Fred 2026-12-23) ----
  'panel-reset': L('rotate-ccw'), // a sidebar section header's Reset: its settings back to their defaults (main/panel-reset.js, Fred 2026-12-23)
  'esp-swap': L('arrow-left-right'), // the header's swap button (main/esp-panel.js ESP_HEADER_SWAP): the board's main layout <-> its alternate

  // ---- the editor tree's actions (owner 2026-12-23, "these should be 4 small icon button"; main/layer-stack.js EDITOR_ROW_MENU
  //      / PROPS_EXTRA `uiIcon`, the lock's row toggle) ----
  'row-rename': L('pencil'), // the row menu's Rename (a click on the selected row's name)
  'row-add-layer': L('file-plus'), // Add layer to <feature> (owner 2026-12-23: the layer rows' file, with a plus)
  'row-delete': L('trash-2'), // Delete
  'row-move-up': L('arrow-up'), // a Vector / Pixel layer's Move up (its rows do not drag yet)
  'row-move-down': L('arrow-down'), // ... Move down
  'row-locked': L('lock'), // the row's lock toggle: locked
  'row-unlocked': L('lock-open'), // ... unlocked
  'row-pen-width': L('pen-line'), // a Plot pen row's Show pen width toggle (Fred 2026-12-30, "on the layer line"): drawn at its width
  'row-pen-hairline': L('minus'), // ... off: drawn as a hairline
  'row-check': L('check'), // the row menu's list style: the one in use
  'row-download': L('download'), // a feature row's Download (Fred 2026-12-25: its own file, main/download-menu.js FEATURE_DOWNLOADS)
  'row-to-feature': L('ungroup'), // a Vector / Pixel layer's Move to new feature (Fred 2026-12-27: "the height map could be moved to its own pixel feature")
  'row-edit-base': L('box'), // a Mesh row's Edit base model (main/stl-sandbox.js; the card's door too)
  // ---- the Mesh sandbox's tools (main/stl-sandbox.js SANDBOX_TOOLS) and its header ----
  'sandbox-crop': L('crop'), // Crop: the box's six faces
  'sandbox-layflat': L('arrow-down-to-line'), // Lay flat
  'sandbox-turn': L('rotate-cw'), // Turn: +-90 degree turns
  'sandbox-mirror-x': L('flip-horizontal-2'), // Mirror left-right
  'sandbox-mirror-y': L('flip-vertical-2'), // Mirror front-back (up-down the board)
  'sandbox-centre': L('locate-fixed'), // Centre on the board
  'sandbox-undo': L('undo-2'), // the sandbox's own undo (its working copy, before Done)
  'sandbox-done': L('check'), // Done
  // (the feature rows' icons are the owner's library pictures since 2026-12-24: main/feature-icons.js FEATURE_ICONS)
  'list-add-feature': L('plus'), // the layer list's title line + (Add feature; editor.css draws it as a mask of this file)
  'list-open': L('chevron-down'), // the layer list's title line: open (a tap folds it)
  'list-folded': L('chevron-right'), // the layer list's title line: folded (a tap opens it)
  'row-open': L('chevron-down'), // a feature row's chevron, both lists (owner 2026-12-24 "left but big"): open (a tap folds it)
  'row-folded': L('chevron-right'), // ... folded (a tap opens it)

  // ---- hand-drawn (custom), kept as drawn until Fred decides ----
  'header-send': D('core/header-faces.js SEND_ICON (the phone Send to Fusion face)', ['upload', 'send', 'share'], 'upload', 'stroke 2.2'),
  'header-download': D('core/header-faces.js DOWNLOAD_ICON (the phone Download face)', ['download', 'arrow-down-to-line', 'file-down'], 'download', 'stroke 2.2'),
  'fullscreen-enter': D('main/fullscreen-button.js FULLSCREEN_FACES.enter', ['maximize', 'fullscreen', 'expand'], 'maximize', 'stroke 2.2'),
  'fullscreen-exit': D('main/fullscreen-button.js FULLSCREEN_FACES.exit', ['minimize', 'shrink', 'minimize-2'], 'minimize', 'stroke 2.2'),
  'preview-home': D('core/preview/index.js _initUI (the 3D Home view button)', ['house', 'rotate-ccw', 'scan'], 'house', NO_CAPS),
  'layer-visible': D('editor/layers.js _eyeOpenSVG (eyeIconSVG(true))', ['eye', 'scan-eye', 'view'], 'eye'),
  'layer-hidden': D('editor/layers.js _eyeClosedSVG (eyeIconSVG(false))', ['eye-off', 'eye-closed', 'eye'], 'eye-off'),
  'layer-unlocked': D('editor/layers.js _lockOpenSVG', ['lock-open', 'lock-keyhole-open', 'lock'], 'lock-open'),
  'layer-locked': D('editor/layers.js _lockClosedSVG', ['lock', 'lock-keyhole', 'shield'], 'lock', 'filled body'),
  'layer-colour': D('editor/layers.js _paletteSVG (paletteIconSVG; its dots take four colours when on, styles/editor.css .pal-d1..4)',
    ['palette', 'paint-bucket', 'swatch-book'], 'keep', 'filled dots'),
  'layer-stamp': D('editor/layers.js stampIconSVG', ['box', 'package', 'stamp'], 'stamp'),
  undo: D(`${RAIL} #editorUndo`, ['undo-2', 'undo', 'rotate-ccw'], 'undo-2', NO_CAPS),
  redo: D(`${RAIL} #editorRedo`, ['redo-2', 'redo', 'rotate-cw'], 'redo-2', NO_CAPS),
  'tool-lattice': D(`${RAIL} #toolLattice`, ['hash', 'grid-3x3', 'fence'], 'keep', NO_CAPS),
  'tool-cut': D(`${RAIL} #toolCut`, ['scissors', 'scissors-line-dashed', 'slice'], 'scissors', NO_CAPS),
  'tool-text': D(`${RAIL} #toolText`, ['type', 'text-cursor', 'a-large-small'], 'type', NO_CAPS),
  'tool-rect': D(`${RAIL} #toolRect`, ['square', 'rectangle-horizontal', 'square-dashed'], 'square', 'drawn at 16 px'),
  'tool-circle': D(`${RAIL} #toolCircle`, ['circle', 'circle-dashed', 'circle-dot'], 'circle', 'drawn at 16 px'),
  'tool-expand': D(`${RAIL} #toolExpand`, ['expand', 'scaling', 'square-dashed'], 'keep', 'stroke 2.5, no round caps'),
  'tool-delete': D(`${RAIL} #toolDelete`, ['trash', 'circle-x', 'delete'], 'trash', NO_CAPS),
  'tool-reset-transform': D(`${RAIL} #toolResetTransform`, ['rotate-ccw', 'refresh-ccw', 'undo-2'], 'rotate-ccw', NO_CAPS),
  'tool-flatten-transform': D(`${RAIL} #toolFlattenTransform`, ['grid-2x2', 'layers-2', 'stamp'], 'keep', NO_CAPS),
  'brick-general': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.general', ['sliders-horizontal', 'settings-2', 'sliders-vertical'], 'sliders-horizontal', 'filled knobs'),
  'brick-brush': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.brush (glyph + the engine\'s brick miniature)', ['paintbrush', 'brush', 'brick-wall'], 'keep', 'filled miniature'),
  'brick-raised-brush': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.raisedBrush (glyph + miniature)', ['paintbrush', 'brick-wall', 'arrow-up-from-line'], 'keep', 'filled miniature'),
  'brick-wall': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.wall (miniature)', ['brick-wall', 'layout-grid', 'grid-2x2'], 'keep', 'filled miniature'),
  'brick-frame': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.frame (miniature)', ['frame', 'square', 'scan'], 'keep', 'filled miniature'),
  'brick-scissors': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.scissors (glyph + miniature)', ['scissors', 'slice', 'scissors-line-dashed'], 'keep', 'filled miniature'),
  'brick-stripe': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.stripe (miniature)', ['grip-horizontal', 'ellipsis', 'brick-wall'], 'keep', 'filled miniature'),
  'style-stroke': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleStroke', ['square', 'square-dashed', 'pen-line'], 'keep', '16 box, stroke 1.6'),
  'style-fill': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleFill', ['paint-bucket', 'square', 'square-dot'], 'keep', 'filled, 16 box'),
  'style-both': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleBoth', ['square-dot', 'blend', 'paint-bucket'], 'keep', 'tinted fill, 16 box, stroke 1.6'),
  'sel-replace': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selReplace', ['square-dashed', 'scan', 'square'], 'square-dashed', '16 box, stroke 1.6'),
  'sel-add': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selAdd', ['squares-unite', 'square-plus', 'copy-plus'], 'squares-unite', '16 box, stroke 1.6'),
  'sel-subtract': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selSubtract', ['squares-subtract', 'square-minus', 'copy-minus'], 'squares-subtract', '16 box, stroke 1.6'),
  'shape-rect': D('main/editor-tool-bar.js TOOL_BAR_ICONS.shapeRect', ['square-dashed', 'rectangle-horizontal', 'square'], 'square-dashed', '16 box, stroke 1.6'),
  // the quoin system (Fred 2026-12-28): the Frame card's Corners picker -- its Custom tile (the parameter rows) and Generate (a draw)
  // a PLOT feature (Draw on relief, 2026-12-30): its feature icon and its pen layers' chip (in the pen's colour)
  'plot-pen': L('pen'),
  'plot-fit': L('scan'), // the Plot editor's Fit to board (main/plot-controller.js fitPlotToBoard)
  'quoin-custom': L('sliders-horizontal'),
  'quoin-generate': L('dices'),
  'shape-ellipse': D('main/editor-tool-bar.js TOOL_BAR_ICONS.shapeEllipse', ['circle-dashed', 'circle', 'ellipse'], 'circle-dashed', '16 box, stroke 1.6'),
});

/** The icon `name` as an inline <svg> (a Lucide one: currentColor; a library one: its own look; a 1em box through
 *  .ui-icon), or null when `name` is neither (unknown, or a hand-drawn `custom` one). */
export function uiIconSvg(name) {
  const e = UI_ICONS[name];
  if (e && e.lib) return libIcons().svg(e.lib, { size: '1em' }) || null;
  const body = e && e.lucide ? LUCIDE_SVG[e.lucide] : null;
  if (body == null) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lucide lucide-${e.lucide}" width="24" height="24" viewBox="0 0 24 24" fill="none"`
    + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
    + `${body}</svg>`;
}

/** Fills one placeholder element (its data-ui-icon names the icon): a Lucide entry -> the .ui-icon span holding the svg.
 *  Returns false for a name that is not one. */
export function paintUiIcon(el, name = el && el.dataset && el.dataset.uiIcon) {
  if (!el || !name) return false;
  el.dataset.uiIcon = name;
  const svg = uiIconSvg(name);
  if (svg) {
    el.classList.add(UI_ICON_CLASS);
    el.innerHTML = svg;
    el.setAttribute('aria-hidden', 'true');
    return true;
  }
  return false;
}

/** The icon as a new <span> element (`style`: e.g. a font-size, the icon's size). */
export function uiIconEl(name, { doc = document, className = '', style = '' } = {}) {
  const span = doc.createElement('span');
  if (className) span.className = className;
  if (style) span.style.cssText = style;
  paintUiIcon(span, name);
  return span;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** The icon as span markup, for code that builds HTML strings (main/cloud-project-manager.js). */
export function uiIconHtml(name, { className = '', style = '' } = {}) {
  const cls = [UI_ICON_CLASS, className].filter(Boolean).join(' ');
  const attrs = `class="${esc(cls)}" data-ui-icon="${esc(name)}"${style ? ` style="${esc(style)}"` : ''}`;
  return `<span ${attrs} aria-hidden="true">${uiIconSvg(name) || ''}</span>`;
}

/** Paints every [data-ui-icon] placeholder under `root` that is still empty (the palette's static ones, once at start). */
export function hydrateUiIcons(root = document) {
  let n = 0;
  for (const el of root.querySelectorAll('[data-ui-icon]')) if (!el.firstChild && paintUiIcon(el)) n++;
  return n;
}
