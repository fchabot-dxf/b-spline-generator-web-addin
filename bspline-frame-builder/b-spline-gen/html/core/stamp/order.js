/**
 * core/stamp/order.js -- the LAYER STACK's stamp order (Fred 2026-11-23, the unified layer stack, step 1). ONE rule, read by
 * the engine (core/engine/rebuild.js _collectStampPasses) and the main panel's stack (main/layer-stack.js):
 *
 *   - every stack item has a KEY: an editor layer `layer:<id>` (Draw / Lattice), ALL the bricks ONE item 'bricks' (their
 *     Thicken placement is the one P.brickSettings.placement, core/stamp/placement.js; Wall / Frame / Brush become its
 *     sub-layers in step 2), an STL record `stl:<id>`, a height patch `height:<id>` (the same strings as their pass ids);
 *   - the DEFAULT order is today's stamp order: the editor roster (each layer's art, then the bricks after the first layer
 *     that holds them), then the STL records, then the height patches -- defaultStackKeys;
 *   - P.layerOrder: absent / null = that default, the passes untouched (a saved board stamps byte-identically: no sort
 *     runs). Written only once the user reorders the stack: an array of keys; every pass of an item takes that item's
 *     rank, a key it does not list (a layer added since) goes after the listed ones in its default order.
 * Top of the stack = stamped first. The Thicken line is not stored: each item's own placement says its side.
 */
export const STACK_BRICKS_KEY = 'bricks';
/** A layer that holds the bricks by declaration (F35 item 22 `holdsBricks`, item 64 `brickKind`). */
export const isBrickLayerRecord = (l) => !!l && (l.holdsBricks === true || !!l.brickKind);
/**
 * A VECTOR feature's INNER LAYERS (Fred 2026-11-30, "the SAME way Pixel has paint layers"): a Vector feature is the editor
 * layer records that share one feature id -- a record's `featureId`, ABSENT = its own id (every saved layer is its own
 * one-layer feature: no field is written, its key `layer:<id>` is what it always was). An inner layer added to a Vector is a
 * new record carrying `featureId` = the feature's id, so the feature keeps its key (and its place in P.layerOrder). Each
 * inner layer stays a full layer record: its own art (`data-layer`), its own stamp settings, its own pass -- the passes of
 * one feature share its key's rank, in roster order (orderPasses is a stable sort), bottom to top.
 */
export const featureIdOf = (l) => String(l.featureId != null ? l.featureId : l.id);
export const editorLayerKey = (l) => (isBrickLayerRecord(l) ? STACK_BRICKS_KEY : `layer:${featureIdOf(l)}`);
/** Pure: the records of `l`'s feature (`l` included), in roster order (bottom first). */
export const featureLayersOf = (layers, l) => (!l || isBrickLayerRecord(l) ? [] : (Array.isArray(layers) ? layers : [])
  .filter((x) => x && !isBrickLayerRecord(x) && featureIdOf(x) === featureIdOf(l)));
export const stlKey = (rec) => `stl:${rec.id}`;
export const heightKey = (rec) => `height:${rec.id}`;

/** Pure: today's stamp order as stack keys. `hasBricks(layer)` = the layer holds laid bricks (its brick pass follows its
 *  art pass); a declared brick layer is the bricks item itself. */
export function defaultStackKeys(editorLayers, stlLayers, heightLayers, hasBricks = () => false) {
  const keys = [];
  const add = (k) => { if (!keys.includes(k)) keys.push(k); };
  for (const l of Array.isArray(editorLayers) ? editorLayers : []) {
    if (!l) continue;
    add(editorLayerKey(l));
    if (!isBrickLayerRecord(l) && hasBricks(l)) add(STACK_BRICKS_KEY);
  }
  for (const r of Array.isArray(stlLayers) ? stlLayers : []) if (r) add(stlKey(r));
  for (const r of Array.isArray(heightLayers) ? heightLayers : []) if (r) add(heightKey(r));
  return keys;
}

/** Pure: the keys in stack order -- the explicit order's keys that still exist, then the rest in default order. */
export function effectiveOrder(defaultKeys, explicit) {
  if (!Array.isArray(explicit)) return [...defaultKeys];
  const listed = explicit.filter((k) => defaultKeys.includes(k));
  return [...listed, ...defaultKeys.filter((k) => !listed.includes(k))];
}

/** Pure: the stack order after a layer left its feature for a NEW one (main/layer-stack.js 'Move to new feature', Fred
 *  2026-12-27): the feature's key `from` read as `rest` (a Vector whose head record left is keyed by its next record), the new
 *  feature's key `made` right after it (stamped after it: on screen directly above) or, `before`, right before it (the layer
 *  was the feature's bottom one: it stays stamped first). Not an array (the default order): the SAME value back -- nothing is
 *  written, the passes keep the roster's / the list's order. A `from` not listed: the new key not listed either. */
export function orderAfterSplit(order, from, rest, made, before = false) {
  if (!Array.isArray(order)) return order;
  const i = order.indexOf(from);
  if (i < 0) return [...order];
  const other = (k) => k !== from && k !== rest && k !== made; // `made` may BE `from` (a Vector's head left: it keeps its id)
  const out = order.filter(other);
  out.splice(order.slice(0, i).filter(other).length, 0, ...(before ? [made, rest] : [rest, made]));
  return out;
}

/** Pure: the passes in stack order (a stable sort by their item's rank). `order` not an array: the SAME array back. */
export function orderPasses(passes, order, keyOf) {
  if (!Array.isArray(order)) return passes;
  const rank = new Map(order.map((k, i) => [k, i]));
  const r = (p) => { const k = keyOf(p); return rank.has(k) ? rank.get(k) : order.length; };
  return passes.map((p, i) => [p, i]).sort((a, b) => r(a[0]) - r(b[0]) || a[1] - b[1]).map(([p]) => p);
}
