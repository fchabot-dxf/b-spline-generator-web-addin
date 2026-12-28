/**
 * editor/back-view.js -- the 2D editor's BACK canvas (Fred 2026-12-28: "The canvas needs to be a preview of the back not the
 * front"). While the feature being edited is carved in the back (placement 'onBack', core/stamp/placement.js BACK_VIEW), the
 * canvas shows the BACK of the piece as it is seen flipped over side to side:
 *   - the background (the board's surface, its border, the frame's cut profile) mirrored side to side, the surface image the
 *     BACK points as seen from below (lastResult.thickenData.offsetPts: the Shell, the Flat back, its carved features);
 *   - the front's features hidden, the back's shown (a display-only override of the layer classes, editor/layers.js
 *     _layerStateMaps: never a write to a layer's `visible`);
 *   - a "Back" badge on the canvas.
 * Back features are drawn in their OWN coordinates (as the back is seen): every tool draws on them as on the front -- the
 * engine mirrors them once into board coordinates (core/engine/rebuild.js backStampDelta).
 * Switching is automatic (CANVAS_SIDES `when`): a back feature selected = the back canvas, anything else = the front. A board
 * without back features never leaves the front: nothing here changes how it looks.
 */
import { BACK_VIEW } from '../core/stamp/placement.js';
import { lastResult } from '../core/state.js';
import { computeTopViewPixels } from '../core/render-topview.js';

/** The two canvas sides: the class the canvas box carries and its badge text (none on the front). */
export const CANVAS_SIDES = Object.freeze({
  front: Object.freeze({ id: 'front', cls: null, badge: null }),
  back: Object.freeze({ id: 'back', cls: 'canvas-back-view', badge: 'Back · seen flipped over' }),
});
const BADGE_ID = 'editorCanvasSideBadge';
const CONTAINER_ID = 'editorCanvasContainer';

/** A layer's side: 'back' when it is carved in the back (placement 'onBack'), else 'front'. */
export const layerSide = (l) => (l && l.placement === BACK_VIEW.placement ? 'back' : 'front');

/** A record's side (an editor layer, a Pixel's height record): 'back' when carved in the back. */
export const recordSide = layerSide;
/**
 * What ELSE may pick the canvas side, before the active layer: { id, side(editor) => 'back' | 'front' | null } in order, the
 * first non-null wins (main/height-panel.js registers the Pixel tab's: the active patch's side while that tab is up). Null
 * from every source = the active editor layer's side.
 */
const SIDE_SOURCES = [];
export function setCanvasSideSource(id, side) {
  const at = SIDE_SOURCES.findIndex((s) => s.id === id);
  if (at >= 0) SIDE_SOURCES.splice(at, 1);
  if (typeof side === 'function') SIDE_SOURCES.push(Object.freeze({ id, side }));
}

/** The side the canvas should show: a registered source's (SIDE_SOURCES), else the ACTIVE layer's side. */
export function canvasSideFor(editor) {
  for (const s of SIDE_SOURCES) { let v = null; try { v = s.side(editor); } catch (_) { v = null; } if (v === 'back' || v === 'front') return v; }
  if (!editor || !Array.isArray(editor._layers)) return 'front';
  const id = editor._activeLayer != null ? String(editor._activeLayer) : '0'; // editor/layers.js getActiveLayer's own rule
  const act = editor._layers.find((l) => l && String(l.id) === id) || null;
  return layerSide(act);
}

/** The side the canvas shows now (set by syncCanvasSide). */
export const canvasSide = (editor) => (editor && editor._canvasSide) || 'front';

/** The back canvas's shading (core/render-topview.js computeTopViewPixels options): softer than the top view's -- a Shell back
 *  is the whole relief upside down (1 in and more), which the top view's slope gain turned into black and white patches. */
export const BACK_SHADING = Object.freeze({ slope: 10, cavity: 12 });

/** The back as seen from below, in BOARD coordinates (the background group mirrors it): a canvas, or null (no back yet). */
export function backSurfaceCanvas(doc = typeof document !== 'undefined' ? document : null) {
  const r = lastResult, pts = r && r.thickenData && r.thickenData.offsetPts;
  if (!doc || !pts || !(r.nx > 1) || !(r.nz > 1) || pts.length < r.nx * r.nz * 3) return null;
  const { nx, nz } = r;
  const seen = new Float32Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) seen[k] = -pts[k * 3 + 2]; // seen from below: a pocket carved up into the wood reads low
  const c = doc.createElement('canvas');
  c.width = nx; c.height = nz;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(nx, nz);
  img.data.set(computeTopViewPixels(seen, nx, nz, 'none', BACK_SHADING));
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Bring the canvas to the side its selection asks for (canvasSideFor): the background mirrored or not, the badge, the
 *  class. Returns the side. Cheap when nothing changes. */
export function syncCanvasSide(editor, { force = false } = {}) {
  if (!editor) return 'front';
  const side = canvasSideFor(editor);
  const was = editor._canvasSide || 'front'; // a fresh editor shows the front: a board never on its back is never touched
  editor._canvasSide = side;
  if (!force && side === was) return side;
  const S = CANVAS_SIDES[side];
  if (editor._bgLayer) {
    if (side === 'back') editor._bgLayer.attr('transform', `matrix(-1,0,0,1,${editor._mW},0)`);
    else editor._bgLayer.attr('transform', null);
  }
  if (typeof document !== 'undefined') {
    const box = document.getElementById(CONTAINER_ID);
    if (box) {
      for (const s of Object.values(CANVAS_SIDES)) if (s.cls) box.classList.toggle(s.cls, s === S);
      let badge = document.getElementById(BADGE_ID);
      if (S.badge && !badge) {
        badge = document.createElement('div');
        badge.id = BADGE_ID;
        badge.className = 'canvas-side-badge';
        badge.setAttribute('role', 'status');
        box.appendChild(badge);
      }
      if (badge) { badge.hidden = !S.badge; badge.textContent = S.badge || ''; }
    }
  }
  if (typeof editor.sync3DBackground === 'function') editor.sync3DBackground(); // the surface image of that side
  return side;
}
