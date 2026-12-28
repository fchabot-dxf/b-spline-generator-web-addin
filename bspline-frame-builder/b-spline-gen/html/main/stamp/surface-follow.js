/**
 * The 2D editor's ORGANIC <-> FLAT + TEXTURE sliders (Fred 2026-12-27; core/stamp/pass-fields.js surfaceFollowOf), in the Vector /
 * Lattice Stamp settings (#stampLayerSettings). They replace the Surface (Organic | Flat) toggle and "Smooth the terrain under
 * it" (layer.suppression) -- one control per field: an open sidebar card shows its own rows instead (main/layer-stack.js
 * FEATURE_CARD_ROWS 'follow' / 'texture' supersede them).
 * A change writes BOTH fields (surfaceFollowWrite) through the ONE stamp target (core/stamp/target.js: the selected layer; a
 * Lattice's following kind layers), rebuilds, and takes one undo step. A slider writes on release (its 'change'); a drag moves
 * the number only. A layer saved before the fields shows its nearest setting (surfaceFollowView); a sync never writes.
 * The Texture pair is greyed at 100 % Flat (TEXTURE_NEEDS_FOLLOW, the controls' requires form) -- the card row's same rule.
 */
import { scheduleUndoSnapshot } from '../../core/history.js';
import { stampTarget } from '../../core/stamp/target.js';
import { surfaceFollowView, surfaceFollowWrite, surfaceFollowStored, TEXTURE_NEEDS_FOLLOW, TEXTURE_INERT_WHY } from '../../core/stamp/pass-fields.js';
import { requirementMet, greyWithWhy } from '../brick-control-requires.js';

/** The two pairs: the view's key and the number / slider ids. */
const PAIRS = Object.freeze([
  Object.freeze({ key: 'flatPct', num: 'stampSurfaceFlat', sld: 'stampSurfaceFlatSlider' }),
  Object.freeze({ key: 'texturePct', num: 'stampSurfaceTexture', sld: 'stampSurfaceTextureSlider', requires: TEXTURE_NEEDS_FOLLOW, requiresOf: 'stampSurfaceFlat' }),
]);
/** The Stamp block's rows a layer WITH the fields no longer reads (seating review 2026-12-27): hidden on it, shown on a saved
 *  layer without them (its suppression still smooths with that radius). */
export const HIDDEN_WITH_FIELDS = Object.freeze(['stampSmoothingRadiusRow']);

export function initSurfaceFollow(ctx) {
  const byId = (id) => document.getElementById(id);
  const greys = () => {
    for (const p of PAIRS) {
      if (!p.requires) continue;
      const met = requirementMet(p.requires, byId(p.requiresOf));
      for (const x of [byId(p.num), byId(p.sld)]) if (x) greyWithWhy(x, !met, TEXTURE_INERT_WHY);
    }
  };
  const paint = (layer) => {
    const v = surfaceFollowView(layer || null);
    for (const id of HIDDEN_WITH_FIELDS) { const e = byId(id); if (e) e.hidden = surfaceFollowStored(layer || null); }
    for (const p of PAIRS) {
      const num = byId(p.num), sld = byId(p.sld);
      if (num && document.activeElement !== num) num.value = String(v[p.key]);
      if (sld) sld.value = String(v[p.key]);
    }
    greys();
  };
  const write = (change) => {
    const t = stampTarget();
    if (!t.layer) return;
    for (const [k, v] of Object.entries(surfaceFollowWrite(t.layer, change))) t.set(k, v);
    paint(t.layer);
    ctx.requestRebuild(); // the heights only: no mask reads these fields
    scheduleUndoSnapshot('surfaceFollow', 'Organic ↔ Flat');
  };
  const pctOf = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? Math.max(0, Math.min(100, x)) : null; };
  for (const p of PAIRS) {
    const num = byId(p.num), sld = byId(p.sld);
    sld?.addEventListener('input', () => { if (num) num.value = sld.value; greys(); });
    sld?.addEventListener('change', () => { const x = pctOf(sld.value); if (x !== null) write({ [p.key]: x }); });
    num?.addEventListener('change', () => { const x = pctOf(num.value); if (x === null) { paint(stampTarget().layer); return; } if (sld) sld.value = String(x); write({ [p.key]: x }); });
  }
  return ctx.registerSyncs('surfaceFollow', (layer) => paint(layer));
}
