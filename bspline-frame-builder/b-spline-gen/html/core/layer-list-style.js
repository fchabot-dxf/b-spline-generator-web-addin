/**
 * core/layer-list-style.js -- the LOOK of the 2D editor's layer list, a per-DEVICE preference (owner 2026-12-23: "the layer
 * list should have a different look than the panels" / "we should be able to change the style of the list too"), like
 * core/job-timeline-enabled.js: a dedicated localStorage key, never P / the project file (a saved board never carries it).
 *
 * ONE structure, two densities (the owner's pick from two mockups): the whole list one white frame, hairline rows, a chevron
 * on a feature with layers, the type icon in a round chip, eye + lock on the right.
 *   compact   text + icons, 36 px rows (the default until the row previews exist)
 *   previews  spacier rows with a 40 px preview before the type icon (main/layer-stack.js rowThumbnail fills it)
 * Each id is one value of #editorLayerStack[data-list-style] and one variables block in styles/editor.css.
 */
export const LAYER_LIST_STYLES = Object.freeze([
  Object.freeze({ id: 'compact', label: 'Compact', title: 'Text and icons' }),
  Object.freeze({ id: 'previews', label: 'Previews', title: 'Taller rows with a preview of each layer' }),
]);
export const LAYER_LIST_STYLE_DEFAULT = 'compact';
export const LAYER_LIST_STYLE_KEY = 'bspline.layerListStyle';
/** Fired on document when the style changes (the list re-reads it; the Settings control re-marks its choice). */
export const LAYER_LIST_STYLE_EVENT = 'layerListStyleChanged';

/** A declared style id, else the default (an unknown or missing value reads as the default). */
export const layerListStyleOf = (id) => (LAYER_LIST_STYLES.some((s) => s.id === id) ? id : LAYER_LIST_STYLE_DEFAULT);

/** The style this device uses. */
export function layerListStyle(storage = globalThis.localStorage) {
  try { return layerListStyleOf(storage.getItem(LAYER_LIST_STYLE_KEY)); } catch (_) { return LAYER_LIST_STYLE_DEFAULT; }
}

/** Remember `id` (a declared one; anything else reads as the default) and tell the page. Returns the style now in use. */
export function setLayerListStyle(id, storage = globalThis.localStorage) {
  const v = layerListStyleOf(id);
  try { storage.setItem(LAYER_LIST_STYLE_KEY, v); } catch (_) { /* not remembered */ }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(LAYER_LIST_STYLE_EVENT, { detail: { style: v } }));
  return v;
}
