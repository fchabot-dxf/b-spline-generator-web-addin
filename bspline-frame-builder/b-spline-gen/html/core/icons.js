/**
 * core/icons.js -- the app's UI icons, declared ONCE (Fred 2026-12-20: "UI icons: Lucide only"; he picked Lucide because its
 * lines can be edited and thickened). UI_ICONS maps the app's SEMANTIC icon name (what a button or a declared table names:
 * main/pm-toolbar.js PM_TOOLBAR `icon`, a static `<span data-ui-icon="...">` in the palette) to what draws it. Changing a
 * button's icon is a one-line edit here. An entry is one of:
 *
 *   { lucide: '<file>' }         a Lucide icon: assets/lucide/<file>.svg (copied from lucide-static, ISC), drawn inline from
 *                                core/lucide-svg.js (tools/gen_lucide_icons.mjs) -- currentColor, sized by the span's
 *                                font-size (1em box), the stroke thickness one CSS variable (--ui-icon-stroke, styles/base.css).
 *   { material: true, ... }      STILL a Material Symbols glyph (the self-hosted font): no Lucide icon clearly means the
 *                                same, so Fred picks from `candidates` (.evidence/lucide-icons/unsure.png, "Material" section).
 *   { custom: true, source, ... } a HAND-DRAWN icon (not a library file), kept exactly as drawn where `source` says until Fred
 *                                decides (keep / a Lucide candidate / an edit); listed here so the custom ones are easy to find.
 *                                `style`: how it differs from Lucide's (24x24, 2px stroke, round caps, no fill); absent = it
 *                                matches. The sheet's "Drawn" section shows each beside its `candidates`.
 *   `recommend`: the candidate the sheet marks (or 'keep').
 */
import { LUCIDE_SVG } from './lucide-svg.js';

export const UI_ICON_CLASS = 'ui-icon';
export const MATERIAL_ICON_CLASS = 'material-symbols-outlined';

const L = (lucide) => Object.freeze({ lucide });
const M = (candidates, recommend) => Object.freeze({ material: true, candidates: Object.freeze(candidates), recommend });
const D = (source, candidates, recommend, style) => Object.freeze({ custom: true, source, candidates: Object.freeze(candidates), recommend,
  ...(style ? { style } : {}) });

const RAIL = 'bspline_gen_palette.html'; // the 2D editor's tool rail (static svgs on the buttons)
const NO_CAPS = 'no round caps / joins';

export const UI_ICONS = Object.freeze({
  // ---- Material Symbols -> Lucide (the names the app always wrote) ----
  brush: L('brush'), // Sculpt Top / Bottom: Draw
  add_circle: L('circle-plus'), // Sculpt: Inflate
  ink_eraser: L('eraser'), // Sculpt: Erase / Restore
  close: L('x'), // Settings and Export-wizard close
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

  // ---- still Material: no clear Lucide match, Fred picks ----
  blur_on: M(['blend', 'droplets', 'waves-horizontal'], 'blend'), // Sculpt: Smooth
  texture: M(['audio-waveform', 'grip', 'sparkles'], 'audio-waveform'), // Sculpt: Noise
  folder_off: M(['folder-x', 'folder-open', 'folder-search'], 'folder-open'), // Projects: an empty folder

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
  'layer-stamp': D('editor/layers.js stampIconSVG', ['box', 'package', 'stamp'], 'box'),
  undo: D(`${RAIL} #editorUndo`, ['undo-2', 'undo', 'rotate-ccw'], 'undo-2', NO_CAPS),
  redo: D(`${RAIL} #editorRedo`, ['redo-2', 'redo', 'rotate-cw'], 'redo-2', NO_CAPS),
  'tool-select': D(`${RAIL} #toolSelect`, ['mouse-pointer-2', 'mouse-pointer', 'pointer'], 'mouse-pointer-2', 'filled, 0.5 outline'),
  'tool-node': D(`${RAIL} #toolNode`, ['spline-pointer', 'mouse-pointer', 'pen-tool'], 'spline-pointer', 'white fill, 1.5 stroke'),
  'tool-lattice': D(`${RAIL} #toolLattice`, ['hash', 'grid-3x3', 'fence'], 'keep', NO_CAPS),
  'tool-shape-lattice': D(`${RAIL} #toolShapeLattice`, ['amphora', 'hourglass', 'shapes'], 'keep', NO_CAPS),
  'tool-cut': D(`${RAIL} #toolCut`, ['scissors', 'scissors-line-dashed', 'slice'], 'scissors', NO_CAPS),
  'tool-stripe': D(`${RAIL} #toolStripe`, ['ellipsis', 'grip-horizontal', 'minus'], 'keep', 'stroke 6, faded line'),
  'tool-pen': D(`${RAIL} #toolDraw`, ['pencil', 'pen', 'pen-line'], 'pencil', NO_CAPS),
  'tool-text': D(`${RAIL} #toolText`, ['type', 'text-cursor', 'a-large-small'], 'type', NO_CAPS),
  'tool-line': D(`${RAIL} #toolLine`, ['minus', 'slash', 'pen-line'], 'minus', NO_CAPS),
  'tool-rect': D(`${RAIL} #toolRect`, ['square', 'rectangle-horizontal', 'square-dashed'], 'square', 'drawn at 16 px'),
  'tool-circle': D(`${RAIL} #toolCircle`, ['circle', 'circle-dashed', 'circle-dot'], 'circle', 'drawn at 16 px'),
  'tool-expand': D(`${RAIL} #toolExpand`, ['expand', 'scaling', 'square-dashed'], 'expand', 'stroke 2.5, no round caps'),
  'tool-erase': D(`${RAIL} #toolErase`, ['eraser', 'brush-cleaning', 'delete'], 'eraser', NO_CAPS),
  'tool-fit': D(`${RAIL} #toolFit`, ['scan', 'maximize', 'fullscreen'], 'scan', NO_CAPS),
  'tool-delete': D(`${RAIL} #toolDelete`, ['trash', 'circle-x', 'delete'], 'trash', NO_CAPS),
  'tool-reset-transform': D(`${RAIL} #toolResetTransform`, ['rotate-ccw', 'refresh-ccw', 'undo-2'], 'rotate-ccw', NO_CAPS),
  'tool-flatten-transform': D(`${RAIL} #toolFlattenTransform`, ['grid-2x2', 'layers-2', 'stamp'], 'keep', NO_CAPS),
  'lattice-select': D("editor/lattice-side-column.js _buildLatticeIconSVG('select')", ['mouse-pointer-2', 'mouse-pointer', 'pointer'], 'mouse-pointer-2', 'filled'),
  'lattice-node': D("editor/lattice-side-column.js _buildLatticeIconSVG('node') (the kind's colour)", ['circle-dot', 'dot', 'circle'], 'keep', 'filled dot'),
  'lattice-rail': D("editor/lattice-side-column.js _buildLatticeIconSVG('rail') (the kind's colours)", ['slash', 'hash', 'grip-vertical'], 'keep'),
  'lattice-tie': D("editor/lattice-side-column.js _buildLatticeIconSVG('tie') (the kind's colours)", ['slash', 'hash', 'grip-vertical'], 'keep'),
  paintbrush: D('editor/tool-icons.js TOOL_GLYPHS.paintbrush (the Height Brush; the Brick brushes compose it)', ['paintbrush', 'brush', 'paintbrush-vertical'],
    'paintbrush', 'filled tip, stroke 3.6 ferrule'),
  'brick-general': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.general', ['sliders-horizontal', 'settings-2', 'sliders-vertical'], 'sliders-horizontal', 'filled knobs'),
  'brick-brush': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.brush (glyph + the engine\'s brick miniature)', ['paintbrush', 'brush', 'brick-wall'], 'keep', 'filled miniature'),
  'brick-raised-brush': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.raisedBrush (glyph + miniature)', ['paintbrush', 'brick-wall', 'arrow-up-from-line'], 'keep', 'filled miniature'),
  'brick-wall': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.wall (miniature)', ['brick-wall', 'layout-grid', 'grid-2x2'], 'keep', 'filled miniature'),
  'brick-frame': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.frame (miniature)', ['frame', 'square', 'scan'], 'keep', 'filled miniature'),
  'brick-scissors': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.scissors (glyph + miniature)', ['scissors', 'slice', 'scissors-line-dashed'], 'keep', 'filled miniature'),
  'brick-stripe': D('editor/brick-tool-icons.js BRICK_TOOL_ICONS.stripe (miniature)', ['grip-horizontal', 'ellipsis', 'brick-wall'], 'keep', 'filled miniature'),
  'style-stroke': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleStroke', ['square', 'square-dashed', 'pen-line'], 'square', '16 box, stroke 1.6'),
  'style-fill': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleFill', ['paint-bucket', 'square', 'square-dot'], 'keep', 'filled, 16 box'),
  'style-both': D('main/editor-tool-bar.js TOOL_BAR_ICONS.styleBoth', ['square-dot', 'blend', 'paint-bucket'], 'keep', 'tinted fill, 16 box, stroke 1.6'),
  'sel-replace': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selReplace', ['square-dashed', 'scan', 'square'], 'square-dashed', '16 box, stroke 1.6'),
  'sel-add': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selAdd', ['squares-unite', 'square-plus', 'copy-plus'], 'squares-unite', '16 box, stroke 1.6'),
  'sel-subtract': D('main/editor-tool-bar.js TOOL_BAR_ICONS.selSubtract', ['squares-subtract', 'square-minus', 'copy-minus'], 'squares-subtract', '16 box, stroke 1.6'),
  'shape-rect': D('main/editor-tool-bar.js TOOL_BAR_ICONS.shapeRect', ['square-dashed', 'rectangle-horizontal', 'square'], 'square-dashed', '16 box, stroke 1.6'),
  'shape-ellipse': D('main/editor-tool-bar.js TOOL_BAR_ICONS.shapeEllipse', ['circle-dashed', 'circle', 'ellipse'], 'circle-dashed', '16 box, stroke 1.6'),
});

/** The icon `name` as an inline Lucide <svg> (currentColor, a 1em box through .ui-icon), or null when `name` is not a
 *  Lucide entry (unknown, still Material, or custom). */
export function uiIconSvg(name) {
  const e = UI_ICONS[name];
  const body = e && e.lucide ? LUCIDE_SVG[e.lucide] : null;
  if (body == null) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lucide lucide-${e.lucide}" width="24" height="24" viewBox="0 0 24 24" fill="none"`
    + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
    + `${body}</svg>`;
}

/** Fills one placeholder element (its data-ui-icon names the icon): a Lucide entry -> the .ui-icon span holding the svg; a
 *  Material one -> the font's span (its class and ligature text). Returns false for a name with neither. */
export function paintUiIcon(el, name = el && el.dataset && el.dataset.uiIcon) {
  if (!el || !name) return false;
  el.dataset.uiIcon = name;
  const svg = uiIconSvg(name);
  if (svg) {
    el.classList.remove(MATERIAL_ICON_CLASS);
    el.classList.add(UI_ICON_CLASS);
    el.innerHTML = svg;
    el.setAttribute('aria-hidden', 'true');
    return true;
  }
  if (UI_ICONS[name] && UI_ICONS[name].material) {
    el.classList.remove(UI_ICON_CLASS);
    el.classList.add(MATERIAL_ICON_CLASS);
    el.textContent = name;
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
  const e = UI_ICONS[name];
  const material = !!(e && e.material);
  const cls = [material ? MATERIAL_ICON_CLASS : UI_ICON_CLASS, className].filter(Boolean).join(' ');
  const attrs = `class="${esc(cls)}" data-ui-icon="${esc(name)}"${style ? ` style="${esc(style)}"` : ''}`;
  if (material) return `<span ${attrs}>${esc(name)}</span>`;
  return `<span ${attrs} aria-hidden="true">${uiIconSvg(name) || ''}</span>`;
}

/** Paints every [data-ui-icon] placeholder under `root` that is still empty (the palette's static ones, once at start). */
export function hydrateUiIcons(root = document) {
  let n = 0;
  for (const el of root.querySelectorAll('[data-ui-icon]')) if (!el.firstChild && paintUiIcon(el)) n++;
  return n;
}
