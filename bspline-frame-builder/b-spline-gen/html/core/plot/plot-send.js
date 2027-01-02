/**
 * core/plot/plot-send.js -- the Plots' ink OUT of the app (Fred 2026-12-31: "the problem is aligning the two together, which
 * fusion does well"). PURE: no DOM, no app state.
 *
 *  1. plotCurvesPayload: every visible pen's lines draped on the carved relief, as the palette's 'send_plot' message. The add-in
 *     (b-spline-gen.py _handle_send_plot, fb_engine/plot_curves.py) makes ONE sketch per pen in the Stamped component -- the carving
 *     body's own -- with a fitted spline through each curve's points, so Fred puts a CAM Trace on them in the carving's own setup
 *     (same stock, same WCS) and the ink lands on the relief.
 *     - The points are in MODEL coordinates: board inches through COORD_SYSTEM.transformPoint(x, y, z, orientation), the ONE
 *       function core/stepWriter.js maps the carving body's control points with. The add-in only turns inches into cm.
 *     - z is the carved surface itself (core/plot/relief-drape.js reliefSampler: the STEP's top B-spline), NOT the pen's pressed
 *       height: the press is the Trace's axial offset, set in CAM.
 *     - Only the ink: no pen-up travel is computed or sent -- Fusion's Trace links lift the pen.
 *     - Each draped line is cut where its plan direction turns more than PLOT_SEND.cornerDeg, so a letter's corner stays sharp
 *       (a fitted spline would round it); the two pieces share the corner point.
 *  2. plotSvgText: the same ink as a Pen Plotter plot file (core/plot/shared/svg renderPlotSvg, the pinned copy): the sheet is the
 *     BOARD (mm, Y down, its back-left corner at 0,0 -- relief-drape.js sheetToBoard read backwards), each pen's lines as it draws
 *     them (placement, scale, outline and fill applied), so core/plot/plain-svg.js readPlotDrawing reads the same pens back.
 */
import { COORD_SYSTEM } from '../coords.js';
import { MM_PER_IN, drapePens } from './relief-drape.js';
import { plotRecordOf, plotOnBoard, recordForSend, SEND_GROUPS } from './plot-place.js';
import { renderPlotSvg } from './shared/svg/index.js';

/** The Plot send's declared values. `action` / `reply` / `key` / `version` = fb_engine/plot_curves.py's own literals (its test
 *  reads this table). */
export const PLOT_SEND = Object.freeze({
  action: 'send_plot',        // the palette -> add-in message (b-spline-gen.py notify)
  reply: 'send_plot_result',  // the add-in's answer: { ok, pens, curves, check, error }
  key: 'pens',                // the payload's pen rows
  version: 1,
  cornerDeg: 25,              // a plan turn sharper than this starts a new curve (DESIGN.md: letter corners stay sharp)
  decimals: 6,                // inches, the STEP file's own coordinate rounding (2.5e-5 mm)
  minGapIn: 1e-6,             // two fit points closer than this are one (a fitted spline refuses a repeated point)
});

const round = (v) => { const r = Number(v.toFixed(PLOT_SEND.decimals)); return r === 0 ? 0 : r; };

/** Draped points `pts` ([{ x, y, ... }]) cut where the plan direction turns more than `cornerDeg`: [[points]], consecutive
 *  pieces sharing their corner point. Points closer than PLOT_SEND.minGapIn to the one before are dropped first. */
export function splitAtCorners(pts, cornerDeg = PLOT_SEND.cornerDeg) {
  const p = [];
  for (const q of pts || []) {
    const a = p[p.length - 1];
    if (!a || Math.hypot(q.x - a.x, q.y - a.y) > PLOT_SEND.minGapIn) p.push(q);
  }
  if (p.length < 2) return [];
  const limit = (cornerDeg * Math.PI) / 180, out = [];
  let run = [p[0]];
  for (let k = 1; k < p.length; k++) {
    run.push(p[k]);
    if (k === p.length - 1) break;
    const ax = p[k].x - p[k - 1].x, ay = p[k].y - p[k - 1].y, bx = p[k + 1].x - p[k].x, by = p[k + 1].y - p[k].y;
    if (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > limit) { out.push(run); run = [p[k]]; }
  }
  out.push(run);
  return out;
}

/** The pens the Plots `records` draw now, on the board (inches, +Y up): every VISIBLE pen of every Plot, in plotting order --
 *  plotOnBoard's rows plus `plot` (its Plot's name) and `label` (the pen's name; with several Plots, '<Plot> <pen>', so two
 *  Plots' Blue pens stay apart). A Plot's Preview switch only hides it in the app: its pens are still its ink. `waiting` on a
 *  row = its fill needs the shared fills (core/plot/plot-ink.js loadPlotFills) first. */
export function plotInkOnBoard(records, fills, { sketches = false } = {}) {
  // `sketches`: one row per FUSION SKETCH (a Fill + outline layer gives two, each with its group); else one row per layer
  const recs = (records || []).map((r) => plotRecordOf(sketches ? recordForSend(r) : r)).filter(Boolean);
  return recs.flatMap((r) => plotOnBoard(r, fills).map((pen) => ({ ...pen, plot: r.name || '', label: recs.length > 1 && r.name ? `${r.name} ${pen.name}` : pen.name })));
}

/**
 * The 'send_plot' payload: { version, units: 'in', orientation, board, pens: [{ name, plot, pen, colour, widthMm, curves }],
 * stats: { pens, curves, points } }. A curve = [x, y, z, x, y, z, ...] in MODEL inches (header). `sample` = the carved relief
 * (reliefSampler of the grid the carving body was written from); `inside(x, y)` = the panel's trim (null = the whole board): a
 * line is cut where it leaves the panel, as in the 3D view. A pen with no line on the panel is left out, and so is a layer of dots or shading lines (too many short curves for Fusion; core/plot/pen-gcode.js draws them).
 */
export function plotCurvesPayload({ records, fills = null, sample, inside = null, orientation = 'z-up', board = null }) {
  const ink = plotInkOnBoard(records, fills, { sketches: true }).filter((p) => !p.marks);
  const draped = drapePens(ink, sample, { inside });
  const pens = [];
  let curves = 0, points = 0;
  draped.forEach((d, i) => {
    const rows = [];
    for (const line of d.draped) for (const piece of splitAtCorners(line)) {
      const flat = [];
      for (const q of piece) for (const v of COORD_SYSTEM.transformPoint(q.x, q.y, q.surfaceZ, orientation)) flat.push(round(v));
      rows.push(flat); points += piece.length;
    }
    if (!rows.length) return;
    curves += rows.length;
    pens.push({ name: ink[i].label, plot: ink[i].plot, pen: d.name, colour: d.colour, widthMm: d.widthMm, group: ink[i].group || SEND_GROUPS.outline, curves: rows });
  });
  return { version: PLOT_SEND.version, units: 'in', orientation, board: board || { id: '' }, [PLOT_SEND.key]: pens, stats: { pens: pens.length, curves, points } };
}

/** The Plots' ink as a Pen Plotter plot file (header, 2): the sheet = the board `widthIn` x `heightIn`. '' when no pen draws. */
export function plotSvgText(records, fills, widthIn, heightIn) {
  const toSheet = ([X, Y]) => [(X + widthIn / 2) * MM_PER_IN, (heightIn / 2 - Y) * MM_PER_IN];
  const groups = plotInkOnBoard(records, fills).filter((p) => p.lines.length)
    .map((p) => ({ name: p.label, color: p.colour, width: p.widthMm, polylines: p.lines.map((l) => (l.length === 1 ? [l[0], l[0]] : l).map(toSheet)) }));
  return groups.length ? renderPlotSvg({ width: widthIn * MM_PER_IN, height: heightIn * MM_PER_IN, groups }) : '';
}
