/**
 * The REAL preview's own plot-drawing methods for a stand-in `this` (tests that run TerrainPreview.prototype.update /
 * refreshFrame on a mock object, three.js mocked: no WebGL here). update() and refreshFrame() redraw the plot drawing
 * (Draw on relief, core/preview/plot-overlay.js) through these; the one real preview (main/main.js: new TerrainPreview)
 * always has them, so a stand-in carries the real ones, not a stub. With no plot drawing set they draw nothing.
 */
import { TerrainPreview } from '../../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';

export const PREVIEW_PLOT_METHODS = Object.freeze({
  _rebuildPlotOverlay: TerrainPreview.prototype._rebuildPlotOverlay,
  _clearPlotOverlay: TerrainPreview.prototype._clearPlotOverlay,
  _showSteepMarks: TerrainPreview.prototype._showSteepMarks,
});
