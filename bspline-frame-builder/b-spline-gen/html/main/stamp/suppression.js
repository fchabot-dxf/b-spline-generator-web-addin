/**
 * Texture Suppression (Smooth the terrain under it) -- blend factor 0..1 between the original terrain and the smoothed
 * terrain inside the stamp footprint. 0 = keep noise, 1 = replace fully with smoothed. Engine reads it directly; no
 * re-rasterize needed.
 *
 * SURFACE (owner 2026-12-26): the Organic | Flat toggle is the same field at its two stops (0 / 1), as the Brick top toggle.
 * A tap writes the number box and fires its input + change, exactly as the slider does (the generic binder: layer write, rebuild,
 * ONE undo step). A stored value between the stops leaves both buttons off; loading never writes (sync only reads).
 */
export const SURFACE_STOPS = Object.freeze({ organic: 0, flat: 1 });
export function initSuppression(ctx) {
  const byId = (id) => document.getElementById(id);
  const btns = { organic: byId('stampBtnSurfaceOrganic'), flat: byId('stampBtnSurfaceFlat') };
  const num = byId('stampTextureSuppression'), sld = byId('stampTextureSuppressionSlider');
  const paint = (s) => {
    for (const [k, b] of Object.entries(btns)) { if (!b) continue; const on = Number(s) === SURFACE_STOPS[k]; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
  };
  for (const [k, b] of Object.entries(btns)) {
    b?.addEventListener('click', () => {
      if (!num || Number(num.value) === SURFACE_STOPS[k]) return;
      num.value = String(SURFACE_STOPS[k]);
      if (sld) sld.value = num.value;
      num.dispatchEvent(new Event('input', { bubbles: true }));
      num.dispatchEvent(new Event('change', { bubbles: true }));
      paint(num.value);
    });
  }
  num?.addEventListener('input', () => paint(num.value));
  sld?.addEventListener('input', () => paint(sld.value));
  return ctx.registerSyncs('suppression',
    ctx.bindNumberSlider('stampTextureSuppression', 'stampTextureSuppressionSlider', 'suppression'),
    (layer) => { if (layer && layer.suppression != null) paint(layer.suppression); },
  );
}