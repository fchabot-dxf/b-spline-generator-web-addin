/**
 * stamp/footprint-store.js -- the SELECTION OUTLINE's own copy of each editor layer's carve footprint (owner 2026-12-27,
 * "A: blue outline" in the 3D): the points its last stamp masks cover, per layer id, on the build grid they were made on.
 *
 * Why a copy: the editor's open / close replaces its layer records, and with them `_mask` / `_brickMask`, until the next
 * remask (measured on the mock: none resident after a 2D round trip with no edit). The outline reads this store instead,
 * so it never rebuilds a carve footprint just to draw itself. Display only: nothing here is saved, carved or exported.
 *
 * Written by main/stamp-mask-manager.js updateStampMasks (the one place the masks are made): each fresh mask pair is
 * noted, a layer that carves nothing now (its eye off, Stamp off, no content) is dropped. The arrays are the masks' OWN
 * `isStamped` (never written by anyone after the mask is set: the store keeps the reference, no copy of the bytes).
 */

const _store = new Map(); // layer id -> { nx, nz, covered: Uint8Array[] }
const _listeners = new Set();
let _rev = 0;

/** Layer `id`'s footprint from its fresh masks (any of them null = that part covers nothing). */
export function noteLayerFootprint(id, nx, nz, masks) {
  const covered = (masks || []).map((m) => m && m.isStamped).filter((a) => a && a.length === nx * nz);
  // bricks speed (2026-12-28): a KEPT mask (main/stamp-mask-manager.js) notes the very arrays already stored -- nothing to
  // redraw, so no new revision (the 3D outline redrew 25-35 ms per refresh for nothing)
  const was = _store.get(String(id));
  if (covered.length && was && was.nx === nx && was.nz === nz && was.covered.length === covered.length && was.covered.every((a, k) => a === covered[k])) return;
  if (!covered.length && !was) return;
  if (covered.length) _store.set(String(id), { nx, nz, covered }); else _store.delete(String(id));
  _rev++;
}
/** Layer `id` covers nothing now (not carved, emptied, removed). */
export function dropLayerFootprint(id) {
  if (_store.delete(String(id))) _rev++;
}
/** Only the layers whose ids are listed stay (the editor's roster after a refresh). */
export function keepLayerFootprints(ids) {
  const keep = new Set([...ids].map(String));
  for (const k of [..._store.keys()]) if (!keep.has(k)) { _store.delete(k); _rev++; }
}
/** Layer `id`'s footprint on an nx x nz grid: its covered arrays, or [] (none, or made on another grid). */
export function layerFootprint(id, nx, nz) {
  const e = _store.get(String(id));
  return e && e.nx === nx && e.nz === nz ? e.covered : [];
}
/** Bumped at every write: a reader caches against it. */
export const footprintRevision = () => _rev;
/** fn() after each mask refresh wrote the store (the outline redraws from it). Returns an unsubscribe. */
export function onFootprintsChanged(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }
export function announceFootprints() { for (const fn of [..._listeners]) { try { fn(); } catch (e) { console.error(e); } } }

export function _resetFootprintStoreForTests() { _store.clear(); _listeners.clear(); _rev = 0; }
