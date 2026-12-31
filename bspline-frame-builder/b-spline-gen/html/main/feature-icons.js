/**
 * main/feature-icons.js -- THE FEATURE ICONS (owner 2026-12-23: the six pictures he approved in his icon library; 2026-12-24:
 * "We can also use the same icon we use for layers for their panels"). ONE table, feature type -> library icon name
 * (core/lib-icons.js draws it: the library's latest, else the app's backup). Everything that shows a feature reads it:
 *   the layer lists' rows      main/layer-stack.js featureIcon (the sidebar's Features list and the editor's list; the
 *                              fixed Wood frame row too)
 *   the '+ Add feature' tiles  main/layer-stack.js renderAddPickers (the sidebar's tiles, the editor title line's menu)
 *   the feature panels' titles paintFeatureHeads below, from the declared links: a sidebar section's `SIDEBAR_SECTION_FEATURES`
 *                              entry (main/sidebar-tabs.js) and an editor tab's `feature` (main/editor-tabs.js EDITOR_TABS:
 *                              its tab button and its panel's own title, #<panelId> > .layers-header)
 * An entry is a library icon's name, or { ui: <core/icons.js UI_ICONS name> } (a Lucide one: the Plot's pen).
 * The type names are the code's (the glossary): draw = Vector, height = Pixel, stl = Mesh, frame = the Wood frame. A panel
 * that is not a feature (Stock, Terrain, Flatten band, Sculpt, View, Export, Resolution ...) keeps its emoji.
 * Sized like the emoji they replaced (1.2em on the text's line, styles/base.css svg.feature-icon); each place's own CSS may
 * size it (the editor list's chip, the + menu's rows).
 */
import { libIcons } from '../core/lib-icons.js';
import { uiIconSvg } from '../core/icons.js';
import { SIDEBAR_SECTION_FEATURES } from './sidebar-tabs.js';
import { EDITOR_TABS } from './editor-tabs.js';
import { SECTION_ICONS } from './section-themes.js';

export const FEATURE_ICONS = Object.freeze({
  frame: 'feature-wood-frame',
  brick: 'feature-bricks',
  draw: 'feature-vector',
  lattice: 'feature-lattice',
  height: 'feature-pixel',
  stl: 'feature-mesh',
  // a PLOT (2026-12-30): a Lucide icon, not one of the library's pictures (core/icons.js UI_ICONS entry)
  plot: Object.freeze({ ui: 'plot-pen' }),
});
/** The class every feature icon's <svg> carries (styles/base.css). */
export const FEATURE_ICON_CLASS = 'feature-icon';

/** The feature's icon as <svg> markup ('' for a type the table does not list). `size`: its width / height (CSS may override). */
export function featureIconSvg(type, { size = '1.2em', title = '' } = {}) {
  const name = Object.prototype.hasOwnProperty.call(FEATURE_ICONS, type) ? FEATURE_ICONS[type] : null;
  if (name && typeof name === 'object' && name.ui) { // a UI icon (Lucide): its <svg>, in the feature icon's box and class
    const svg = uiIconSvg(name.ui);
    if (!svg) return '';
    const label = title ? `role="img" aria-label="${title.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
    return svg.replace('width="24" height="24"', `width="${size}" height="${size}" data-ui-icon="${name.ui}"`).replace(/class="([^"]*)"/, `class="$1 ${FEATURE_ICON_CLASS}"`)
      .replace('aria-hidden="true"', label);
  }
  return name ? libIcons().svg(name, { size, title, className: FEATURE_ICON_CLASS }) : '';
}

/** A panel title gets its feature's icon, first (once: a title that has it keeps it). */
export function headFeatureIcon(head, type) {
  if (!head) return false;
  if (head.querySelector(`:scope > svg.${FEATURE_ICON_CLASS}`)) return true;
  const svg = featureIconSvg(type);
  if (!svg) return false;
  head.insertAdjacentHTML('afterbegin', svg);
  return true;
}

/** A sidebar section whose SECTION_ICONS entry names a library icon (main/section-themes.js lib()) gets it first in its
 *  header (Fred 2026-12-25: Terrain texture, Sculpt top, Sculpt bottom). Same box as the emoji: svg.feature-icon. Idempotent. */
export function paintSectionIcons(doc = document) {
  let n = 0;
  for (const [id, e] of Object.entries(SECTION_ICONS)) {
    if (!e || typeof e !== 'object' || !e.lib) continue;
    const head = doc.querySelector(`.cad-sidebar .panel.panel-${id} > .panel-header`);
    if (!head) continue;
    if (!head.querySelector(`:scope > svg.${FEATURE_ICON_CLASS}`)) head.insertAdjacentHTML('afterbegin', libIcons().svg(e.lib, { size: '1.2em', className: FEATURE_ICON_CLASS }));
    n++;
  }
  return n;
}

/** Every declared feature panel title in `doc`: the sidebar sections, each editor tab's button and its panel's own title.
 *  Returns how many carry the icon. Idempotent. */
export function paintFeatureHeads(doc = document) {
  paintSectionIcons(doc); // (not counted: the count is the feature panels)
  let n = 0;
  for (const [key, type] of Object.entries(SIDEBAR_SECTION_FEATURES)) {
    if (headFeatureIcon(doc.querySelector(`.cad-sidebar .panel.${key} > .panel-header`), type)) n++;
  }
  for (const t of EDITOR_TABS) {
    if (!t.feature) continue;
    if (t.buttonId && headFeatureIcon(doc.getElementById(t.buttonId), t.feature)) n++;
    if (t.panelId && headFeatureIcon(doc.querySelector(`#${t.panelId} > .layers-header`), t.feature)) n++;
  }
  return n;
}
