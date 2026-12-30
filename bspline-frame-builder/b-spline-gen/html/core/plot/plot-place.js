/**
 * core/plot/plot-place.js -- "Draw on relief" phase 2 (Fred 2026-12-30): the imported plot drawing's RECORD (P.plot) and its
 * place on the board. PURE: no DOM, no app state.
 *
 * P.plot = { svg, name, at: [X, Y], turn, scale, show } or null (absent / null = no drawing: a board saved before this feature
 * loads, lays and carves exactly as before -- the drawing never touches the heights).
 *   svg    the plot file's text as imported (Sketch-Studio's plot SVG, core/plot/relief-drape.js parsePlotSvg), kept verbatim
 *   at     where the CENTRE of the drawing's box stands (board inches, +Y up, origin the board's centre)
 *   turn   degrees ccw about that centre
 *   scale  1 = 1 mm is 1 mm (the only value today: PLOT_PLACE.scaleHandle is off; a pen's line width never scales)
 *   show   draw it in the 3D view and on the editor's board
 * The place is said in core/height/layer-place.js's own terms ({ at, sizeIn, scale, turn, rot }), so the editor's box runs
 * through that module's placeCorners / insidePlace / turnedPlace / movedPlace and editor-transform-handles.js -- no second
 * transform of its own.
 */
import { parsePlotSvg, MM_PER_IN } from './relief-drape.js';
import { normTurn } from '../height/layer-place.js';

/** The placement box's switches. scaleHandle: the corner handles that scale the drawing -- HELD OFF (advisor 2026-12-30: Fred is
 *  unsure, a scale spreads or crams the hatch fills Pen Plotter spaced for the pen's width); true puts them back (layer-place.js
 *  scaledPlace runs them, plotScaleNote warns). */
export const PLOT_PLACE = Object.freeze({ scaleHandle: false });

/** The box (mm, as written: Y down) around every line of a parsed drawing, or null (no line). */
export function drawingBox(drawing) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pen of (drawing && drawing.pens) || []) for (const l of pen.lines) for (const [x, y] of l) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < x0 ? null : { x0, y0, x1, y1 };
}

/** A fresh import: the drawing at 100 % (1 mm = 1 mm), its box centred on the board, unturned, shown. Throws when the file holds
 *  no line (nothing to draw). Never fitted to the board. */
export function newPlotRecord(svg, name = '') {
  const d = parsePlotSvg(svg);
  if (!drawingBox(d)) throw new Error('This file has no lines to draw.');
  return { svg: String(svg), name: String(name || ''), at: [0, 0], turn: 0, scale: 1, show: true };
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** A record read safely (a hand-edited / partial one): its numbers or their defaults; null when it holds no svg. */
export function plotRecordOf(rec) {
  if (!rec || typeof rec !== 'object' || typeof rec.svg !== 'string' || !rec.svg) return null;
  const at = Array.isArray(rec.at) ? [num(rec.at[0], 0), num(rec.at[1], 0)] : [0, 0];
  return { ...rec, at, turn: num(rec.turn, 0), scale: num(rec.scale, 1) > 0 ? num(rec.scale, 1) : 1, show: rec.show !== false };
}

/** The drawing's PLACE (core/height/layer-place.js shape) for record `rec` of parsed drawing `drawing`. */
export function plotPlace(rec, drawing) {
  const r = plotRecordOf(rec), b = drawingBox(drawing);
  if (!r || !b) return null;
  return { kind: 'plot', at: [r.at[0], r.at[1]], sizeIn: { w: (b.x1 - b.x0) / MM_PER_IN, h: (b.y1 - b.y0) / MM_PER_IN }, scale: { x: r.scale, y: r.scale }, turn: r.turn, rot: 0 };
}

/** Record `rec` at place `q` (a box gesture's result): its centre, turn and (uniform) scale. */
export function recordAtPlace(rec, q) {
  return { ...rec, at: [q.at[0], q.at[1]], turn: normTurn(q.turn), scale: q.scale.x };
}

/** The pens on the board: [{ name, colour, widthMm, lines: [[[X, Y], ...]] }] in board inches (+Y up). Each point is said
 *  from the drawing box's centre, scaled, turned ccw by `turn`, moved to `at`. A pen's widthMm is its own (never scaled). */
export function plotOnBoard(rec, drawing) {
  const r = plotRecordOf(rec), b = drawingBox(drawing);
  if (!r || !b) return [];
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, k = r.scale / MM_PER_IN;
  const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const to = ([x, y]) => { const u = (x - cx) * k, v = (cy - y) * k; return [r.at[0] + u * cs - v * sn, r.at[1] + u * sn + v * cs]; };
  return drawing.pens.map((pen) => ({ name: pen.name, colour: pen.colour, widthMm: pen.widthMm, lines: pen.lines.map((l) => l.map(to)) }));
}

/** The scale as shown next to the placement: '100 %'. */
export const plotScaleText = (scale) => `${Math.round(num(scale, 1) * 100)} %`;
/** Detection only (advisor 2026-12-30: no clamp, nothing blocked): Pen Plotter spaced its hatch fills for the pen's width, and
 *  the widths stay real, so a scaled drawing spreads or crams them. '' at 100 %. */
export function plotScaleNote(scale) {
  const s = num(scale, 1), pct = Math.round(s * 100);
  if (pct === 100) return '';
  return `Fills were spaced for 100%: at ${pct}% the hatch lines ${s > 1 ? 'are further apart' : 'overlap'}.`;
}
