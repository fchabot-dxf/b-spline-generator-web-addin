/**
 * card-mirror.js -- Fred 2026-12-25 (bricks = regions; Lattice next, the same model): a feature's attached card in the main
 * app MIRRORS the editor's panels for the selected row -- the SAME panel nodes, moved into the card while the editor is
 * closed (and back to their place in the editor when it opens), folded as the sidebar's groups (.panel-sub). One mechanism
 * for every feature type: a type declares its mirror here (declareCardMirror), main/layer-stack.js mounts it in the card.
 * No tools and no "go to the editor" entries in a mirror: a panel holds only settings that work without the canvas
 * ("if a setting needs the editor it's a tool, or it becomes one").
 *
 * A declaration (per FEATURE_TYPES id):
 *   panels(spec)   the element ids (the editor's panel hosts) the card for `spec` shows, in order -- spec is layer-stack's
 *                  card spec ({ key, sub, item, type, ... }: sub = the selected layer row, null = the feature row)
 *   all()          every panel id the type can mirror (to put each back in its place)
 *   folds(node)    folds the groups inside `node` for where it is now (in a card / home in the editor)
 *   select(spec, isCurrent)  the panel module edits the row the card stands for (a card shown without a pick: a reload,
 *                  the active layer's row) -- may be async: an async one applies only while isCurrent() (a newer card's
 *                  row wins)
 */
const MIRRORS = new Map();
/** Declare feature type `type`'s card mirror (see the header). */
export function declareCardMirror(type, decl) { MIRRORS.set(type, Object.freeze({ ...decl })); }
/** The declared mirror of `type`, or null. */
export const cardMirrorOf = (type) => MIRRORS.get(type) || null;
/** The class a mirrored panel carries while it is in a card (its tools hidden there: styles/layout-app.css). */
export const CARD_MIRROR_CLASS = 'card-mirror';
const homeMarkId = (id) => `${id}__home`;
const _selected = new Map(); // type -> the row (key|sub) its panel was last told to edit by a card

/** Move `spec`'s panels into card body `body` (a marker left at each one's place the first time). Returns the ids moved. */
export function mountCardMirror(spec, body, doc = typeof document !== 'undefined' ? document : null) {
  const m = spec && spec.type ? cardMirrorOf(spec.type) : null;
  if (!m || !doc || !body) return [];
  const moved = [];
  for (const id of m.panels(spec) || []) {
    const c = doc.getElementById(id);
    if (!c) continue;
    if (!doc.getElementById(homeMarkId(id))) { const mark = doc.createElement('span'); mark.id = homeMarkId(id); mark.hidden = true; c.before(mark); }
    body.appendChild(c);
    c.hidden = false;
    c.classList.add(CARD_MIRROR_CLASS);
    if (m.folds) m.folds(c);
    moved.push(id);
  }
  // select once per row shown: a card rebuilt for the SAME row (a refresh) never re-selects -- the panel may have moved on
  // (a region picked elsewhere) and the two would chase each other
  const sig = `${spec.key}|${spec.sub ?? ''}`;
  if (moved.length && m.select && _selected.get(spec.type) !== sig) {
    _selected.set(spec.type, sig);
    // isCurrent: still the row the cards last stood for (an async select that lands after a newer card's skips itself)
    const isCurrent = () => _selected.get(spec.type) === sig;
    try { Promise.resolve(m.select(spec, isCurrent)).catch(() => {}); } catch (_) { /* the panel is not loaded */ }
  }
  return moved;
}

/** Every mirrored panel back to its place in the editor (its editor folds again). */
export function parkCardMirrors(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  _selected.clear(); // the editor edits its own selection now: the next card shown says again which row it stands for
  for (const m of MIRRORS.values()) {
    for (const id of m.all() || []) {
      const c = doc.getElementById(id), mark = doc.getElementById(homeMarkId(id));
      if (!c || !mark || mark.nextSibling === c) continue;
      mark.after(c);
      c.classList.remove(CARD_MIRROR_CLASS);
      if (m.folds) m.folds(c);
    }
  }
}
