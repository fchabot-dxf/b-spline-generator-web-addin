/**
 * editor-guides.js — BOUNDARY-GUIDE (Fred 2026-09-26: "in editor show the
 * boundary box but hide it in the 3D preview"): the editor renderer for
 * GUIDE records (`role === GUIDE_ROLE`, declared in editor-lattice-
 * boundary.js). Today the one guide is each generated lattice's boundary
 * box (`latticeBoundaryGuide`); a future guide is one more record, not
 * new renderer code.
 *
 * A guide is drawn into its OWN sibling group, `#guide-layer`, next to
 * `#sketch-layer` — never inside it. Every exporter/3D reader
 * (serializeEditor/save/getLayerSvg, the stamp mask, refreshDrape,
 * pushState's undo snapshot, hit-testing) walks ONLY the sketch layer, so
 * a guide is excluded from all of them by construction — the SAME free
 * exclusion init.js's `outlinePreview` sibling already relies on. The
 * role picks the layer; no 3D/export code checks anything.
 *
 * Always drawn (no toggle — Fred: "it's by default") for every lattice
 * pattern that has actually been GENERATED (owned pieces exist — the same
 * test the Fusion Send uses, export-flow.js `_fusionLayerManifest`) and
 * has at least one visible layer. Redrawn from the three hooks that can
 * change it: a commit (Generate, a Size edit, undo/redo), a board-size
 * change (`setModelMetrics`), and `editorLayersChanged` (visibility).
 */
import { GUIDE_ROLE, latticeBoundaryGuide } from './editor-lattice-boundary.js';
import { boardRegion } from './editor-shape-lattice-interaction.js';
import { _ownedOnLayer } from './editor-lattice-pattern.js';
import { isShown } from './layers.js';
import { onFrameProfileDrawn } from './editor-frame-profile.js';

export const GUIDE_LAYER_ID = 'guide-layer';
/** The DOM mark of a drawn guide (tests and DOM readers key off this). */
export const GUIDE_ATTR = 'data-role';

// Fred (L1 ruling): dashed BLACK. Exported (T81 item 2) so the lattice
// panels' own Boundary section colour (lattice-side-column.js) reads this
// SAME declared colour rather than a second black literal.
export const GUIDE_STROKE = { color: '#000000', width: 0.01, dasharray: '0.1,0.06' };

/** Every guide record the editor should draw right now:
 *  `[{ id, role, rect, layerId }]`. */
export function editorGuides(editor) {
  const layers = Array.isArray(editor && editor._layers) ? editor._layers : [];
  const region = boardRegion(editor);
  const guides = [];
  for (const layer of layers) {
    if (!layer || !layer.pattern) continue;
    // T76: a split pattern lives on its rails layer; its pieces are spread
    // across the kind-layers in `pattern.layers`.
    const ids = [layer.id, ...Object.values(layer.pattern.layers || {})];
    const kindLayers = ids.map((id) => layers.find((l) => l.id === id)).filter(Boolean);
    if (!kindLayers.some(isShown)) continue; // a canvas guide: display, so `visible` (turn 207)
    if (!ids.some((id) => _ownedOnLayer(editor, id).length)) continue;
    guides.push({ ...latticeBoundaryGuide(layer.pattern, region), layerId: layer.id });
  }
  return guides;
}

function _guideLayer(editor) {
  if (editor._guideLayer) return editor._guideLayer;
  if (!editor._draw || !editor._sketchLayer) return null;
  const g = editor._draw.group().id(GUIDE_LAYER_ID).attr('pointer-events', 'none');
  // Above every content layer: the sketch layer AND the Pixel patches group (main/height-panel.js puts it right after
  // the sketch layer), so the guide goes just before the transient preview layers, not straight after the sketch layer.
  const before = editor._outlinePreviewLayer;
  if (before && typeof before.before === 'function') before.before(g);
  else editor._sketchLayer.after(g);
  editor._guideLayer = g;
  return g;
}

/** The wood frame's outline as a guide (Fred 2026-12-27: "I need to see the frame shape all the time"). The paths are
 *  the SAME ones the frame profile draws (editor-frame-profile.js stores them in `editor._frameOutlinePaths`: the cut
 *  outline, the inner edge, the inset window), so a template or board-size change moves it through drawFrameProfile. */
export const FRAME_OUTLINE_ROLE = 'frame-outline';
/** The look: a dark line over a thin light halo, constant on screen at any zoom (editor.css `.frame-outline-guide-*`). */
export const FRAME_OUTLINE_CLASSES = Object.freeze({ halo: 'frame-outline-guide-halo', line: 'frame-outline-guide-line' });

function _drawRectGuide(g, guide) {
  const { x, y, w, h } = guide.rect;
  if (!(w > 0 && h > 0)) return;
  g.rect(w, h).move(x, y).fill('none').stroke(GUIDE_STROKE)
    .attr({ [GUIDE_ATTR]: GUIDE_ROLE, 'data-guide': guide.id, 'data-guide-layer': guide.layerId });
}

function _drawFrameOutlineGuide(g, guide) {
  for (const d of guide.paths) {
    g.path(d).addClass(FRAME_OUTLINE_CLASSES.halo).attr({ [GUIDE_ATTR]: FRAME_OUTLINE_ROLE });
    g.path(d).addClass(FRAME_OUTLINE_CLASSES.line).attr({ [GUIDE_ATTR]: FRAME_OUTLINE_ROLE });
  }
}

/** One draw function per guide role (declared; a new guide is one more entry). */
const GUIDE_DRAW = { [GUIDE_ROLE]: _drawRectGuide, [FRAME_OUTLINE_ROLE]: _drawFrameOutlineGuide };

/** Redraw every guide from scratch (cheap: a handful of shapes). */
export function refreshGuides(editor) {
  const g = editor && _guideLayer(editor);
  if (!g) return;
  g.clear();
  const paths = Array.isArray(editor._frameOutlinePaths) ? editor._frameOutlinePaths.filter(Boolean) : [];
  const all = editorGuides(editor);
  if (paths.length) all.push({ id: 'frame-outline', role: FRAME_OUTLINE_ROLE, paths });
  for (const guide of all) {
    const draw = GUIDE_DRAW[guide.role];
    if (draw) draw(g, guide);
  }
}

/** Keep the guides in sync with the layer roster (visibility toggles and
 *  layer add/remove don't go through a commit). Once per editor. */
export function installGuides(editor) {
  if (!editor || editor._guidesInstalled || typeof document === 'undefined') return;
  editor._guidesInstalled = true;
  document.addEventListener('editorLayersChanged', (e) => {
    if (!e.detail || e.detail.editor === editor) refreshGuides(editor);
  });
}

/** The frame outline follows every frame (re)draw (template, handle, thickness, board size): the frame profile's own hook. */
onFrameProfileDrawn(refreshGuides);
