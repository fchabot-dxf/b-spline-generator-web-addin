/**
 * main/fold-toggle.js -- ONE way a fold head opens / closes its body IN PLACE (coordinator for Fred 2027-01-01, "clicks don't
 * take": a Features card's fold tap rebuilt the whole card through refreshLayerStack, ~2 s a tap measured on a brick board).
 * It flips the fold's class on its box, the head's aria-expanded and title, and the caret's icon -- nothing rebuilt, nothing
 * re-read. The caller keeps the fold's state in its own map (main/layer-stack.js _groupFolded / _cardFolded / _layerFolded), so
 * a later rebuild draws the same fold.
 *
 * A fold's look is declared once per kind (FOLD_LOOKS): the builder that draws the fold and this toggle read the same entry.
 */
import { uiIconSvg } from '../core/icons.js';

/** kind -> { cls: the box's folded class, titles?: [folded, open] head titles, icons?: [folded, open] caret icon names } */
export const FOLD_LOOKS = Object.freeze({
  // a Features card's block (its feature block, its layer section, a plain card): styles/layout-app.css .layer-card-detail.collapsed
  cardSection: Object.freeze({ cls: 'collapsed', titles: Object.freeze(['Show the settings', 'Fold the settings']) }),
  // a card group (FEATURE_PANEL_REGIONS mirror): .layer-card-group.is-folded
  cardGroup: Object.freeze({ cls: 'is-folded', icons: Object.freeze(['row-folded', 'row-open']) }),
});

/** The head's title for `kind` folded / open (null: the kind declares none). */
export const foldTitle = (kind, folded) => { const L = FOLD_LOOKS[kind]; return L && L.titles ? L.titles[folded ? 0 : 1] : null; };
/** The caret's SVG for `kind` folded / open ('' when the kind has no caret or the icon is missing). */
export const foldCaretSvg = (kind, folded) => { const L = FOLD_LOOKS[kind]; return (L && L.icons && uiIconSvg(L.icons[folded ? 0 : 1])) || ''; };

/** Shows fold `box` (kind `kind`) folded or open, in place: its class, `head`'s aria-expanded / title, `caret`'s icon. */
export function setFoldInPlace(kind, box, folded, { head = null, caret = null } = {}) {
  const L = FOLD_LOOKS[kind];
  if (!L || !box) return false;
  box.classList.toggle(L.cls, !!folded);
  if (head) {
    head.setAttribute('aria-expanded', String(!folded));
    const t = foldTitle(kind, folded);
    if (t) head.title = t;
  }
  if (caret) { const svg = foldCaretSvg(kind, folded); if (svg) caret.innerHTML = svg; }
  return true;
}
