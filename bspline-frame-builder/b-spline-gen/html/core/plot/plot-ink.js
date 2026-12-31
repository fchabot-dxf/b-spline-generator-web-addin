/**
 * core/plot/plot-ink.js -- what a Plot's PEN draws (Fred 2026-12-30, "B: full settings inside bspline"): the pen plotter's
 * toolpaths per pen, run by Sketch Studio's OWN plotting core (core/plot/shared/: the pinned exact copy, tools/sync-sketch-plot.mjs).
 * This file only wraps it: no fill, outline or flattening of its own, and no restated table -- every fill pattern, outline style
 * and their params (names, ranges, defaults) are read from the copy's FILL_PATTERNS / OUTLINE_STYLES.
 *
 * A pen's SHAPES are its lines (an imported plot file's polylines, mm, Y down -- or, by `shapesFrom`, another pen's of the same
 * Plot). Its two toolpaths, as Pen Plotter's (apps/penplotter/src/state.js makeToolpath):
 *   outline { draw, style, ...that style's params }   the shapes' outlines (style 'normal', 1 pass = the lines as they are)
 *   fill    { pattern, ...that pattern's params }     the CLOSED shapes filled ('none' = no fill: a UI word, as in Sketch)
 * Both absent = the lines exactly as imported (every Plot made before these settings draws as before).
 * Fills are made at the Plot's SIZE (Fred 2026-12-30: "resize unlocked"): the shapes are scaled first, then filled, so a hatch's
 * spacing stays in mm at any scale; a pen's width never scales.
 *
 * The fills need Clipper (core/plot/shared/vendor/clipper.js, ~200 KB): loaded on first need (loadPlotFills), never at boot.
 * The outlines and the params helper are small and load with this file.
 */
import { OUTLINE_STYLES, outlineStyle, expandLayerOutline } from './shared/outlines/index.js';
import { coerceParam } from './shared/params.js';
import { shapeToPolyline } from './shared/polylines/index.js';

export { OUTLINE_STYLES };

/** A pen's width: Sketch declares it in its app (apps/penplotter/src/fields.js PEN_WIDTH: 0.05..5 mm, default 0.5), not in the
 *  shared plot/ package, so it is declared ONCE here with the same range (PLAN.md 3g) until Sketch moves it into plot/. */
export const PEN_WIDTH = Object.freeze({ key: 'widthMm', label: 'Pen width', type: 'number', default: 0.5, min: 0.05, max: 5, step: 0.05, unit: 'mm' });
/** Pen Plotter's "Draw outline" switch (tp.drawOutline; on for an outline toolpath): off = only the fill draws. */
export const OUTLINE_DRAW = Object.freeze({ key: 'draw', label: 'Draw outline', default: true });
/** No fill: a UI concern in Sketch ("none" is not a FILL_PATTERNS entry: core/plot/shared/fills/index.js header). */
export const FILL_NONE = Object.freeze({ id: 'none', label: 'None' });
/** The pens a new pen takes its colour from, in turn (Sketch's own plot colours have no default list in plot/). */
export const PEN_COLOURS = Object.freeze(['#1f5fbf', '#c62828', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f', '#202020']);

// ── the fills (lazy: Clipper) ─────────────────────────────────────────────────────────────────────────────────────────
let _fills = null, _loading = null;
/** The shared fills module once loaded ({ FILL_PATTERNS, fillPattern, expandLayerWithFill }), else null. */
export const plotFills = () => _fills;
/** Load the shared fills (once): resolves to that module. */
export function loadPlotFills() {
  if (_fills) return Promise.resolve(_fills);
  if (!_loading) _loading = import('./shared/fills/index.js').then((m) => (_fills = m));
  return _loading;
}

// ── a pen's toolpath settings, read safely ──────────────────────────────────────────────────────────────────────────
/** The pen's outline: { draw, style, ...its style's declared params } (absent = drawn, 'normal', 1 pass). */
export function penOutline(pen) {
  const o = (pen && pen.outline) || {};
  const entry = outlineStyle(o.style) || outlineStyle('normal');
  const out = { draw: o.draw !== false, style: entry.id };
  for (const d of entry.params) out[d.key] = coerceParam(d, o[d.key]);
  return out;
}
/** The pen's fill pattern id ('none' when absent or unknown). */
export const penFillPattern = (pen) => {
  const id = pen && pen.fill && pen.fill.pattern;
  return typeof id === 'string' && id !== FILL_NONE.id ? id : FILL_NONE.id;
};
/** The pen's fill: { pattern, ...its pattern's declared params } -- needs the fills loaded for the params (else the raw record). */
export function penFill(pen, fills = _fills) {
  const f = (pen && pen.fill) || {}, id = penFillPattern(pen);
  const entry = id !== FILL_NONE.id && fills ? fills.fillPattern(id) : null;
  if (id !== FILL_NONE.id && fills && !entry) return { pattern: FILL_NONE.id };
  const out = { pattern: id };
  if (entry) for (const d of entry.params) out[d.key] = coerceParam(d, f[d.key]);
  return out;
}
/** The pen's width (mm), its declared range. */
export const penWidth = (pen) => coerceParam(PEN_WIDTH, pen && pen.widthMm);
/** The pen draws at its real width in the previews (the per-pen "Show pen width", Fred): off = a hairline. */
export const penShowsWidth = (pen) => !(pen && pen.showWidth === false);
/** The pen's lines are the imported lines as they are (no style, no extra pass, no fill): nothing to run. */
export function penIsPlain(pen) {
  const o = penOutline(pen);
  return o.draw && o.style === 'normal' && o.passes === 1 && penFillPattern(pen) === FILL_NONE.id && !(pen && pen.shapesFrom != null && String(pen.shapesFrom) !== String(pen.id));
}
/** The pen needs the shared fills to draw. */
export const penNeedsFills = (pen) => penFillPattern(pen) !== FILL_NONE.id;

/**
 * What pen `pen` draws: polylines in the Plot's LOCAL frame (mm, Y down), each point of its shapes mapped by `toLocal([x, y])`
 * (the Plot's scale applied: core/plot/plot-place.js) BEFORE the toolpaths run -- so a fill is spaced in real mm at the Plot's
 * size. `shapeLines` = the lines its shapes come from (its own, or its `shapesFrom` pen's). Returns { lines, waiting }: waiting =
 * its fill needs the shared fills, not loaded yet (the lines then hold its outline only; loadPlotFills, then draw again).
 */
export function penInk(pen, shapeLines, toLocal, fills = _fills) {
  const shapes = (shapeLines || []).filter((l) => l && l.length >= 2).map((l) => ({ type: 'polyline', points: l.map(toLocal) }));
  const lines = [];
  const o = penOutline(pen);
  if (o.draw) {
    if (o.style === 'normal' && o.passes === 1) for (const s of shapes) lines.push(s.points);
    else for (const s of expandLayerOutline(shapes, o)) { const p = shapeToPolyline(s); if (p && p.length >= 2) lines.push(p); }
  }
  let waiting = false;
  if (penNeedsFills(pen)) {
    if (!fills) waiting = true;
    else {
      const fill = penFill(pen, fills);
      if (fill.pattern !== FILL_NONE.id) {
        for (const s of fills.expandLayerWithFill({ shapes, fill }).slice(shapes.length)) { const p = shapeToPolyline(s); if (p && p.length >= 2) lines.push(p); }
      }
    }
  }
  return { lines, waiting };
}
