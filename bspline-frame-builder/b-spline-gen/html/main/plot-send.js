/**
 * main/plot-send.js -- the Plots' ink to Fusion and to a file (Fred 2026-12-31; the pure parts: core/plot/plot-send.js).
 *
 *  - sendPlotsToFusion: the Send ▾ menu's "Send Plot lines" (main/send-targets.js SEND_MENU_ACTIONS; Fusion only, as the whole
 *    Send ▾ menu is). Every visible pen of every Plot is draped on the relief AT THE EXPORT RESOLUTION -- the grid the carving
 *    body in Fusion was written from (main/export-flow.js withExportResolution, the Send's own bracket) -- cut at the panel's trim
 *    (the frame's, as the 3D view and the Send's pre-cut), and sent as 'send_plot'. It is separate from the Send: a Send rebuilds
 *    the bodies, the Plot lines are added on the board already there (this project's board, P.boardId). A long message goes
 *    through the Send's own chunked transfer (core/fusion-bridge.js sendFusionPayloadChunked, `action`).
 *  - onSendPlotResult: the add-in's reply, said on the Fusion status line with the ray-cast check's worst distance between the
 *    curves and the carved body (fb_engine/plot_curves.py check_on_body).
 *  - plotFeatureSvg: a Plot row's Download (main/download-menu.js FEATURE_DOWNLOADS.plot): that Plot's ink as a plot file.
 */
import { P, lastResult, isFusionMode } from '../core/state.js';
import { PLOT_SEND, plotCurvesPayload, plotInkOnBoard, plotSvgText } from '../core/plot/plot-send.js';
import { reliefSampler } from '../core/plot/relief-drape.js';
import { plotRecords, isPlotKey, plotKey } from '../core/plot/plot-place.js';
import { plotFills, loadPlotFills } from '../core/plot/plot-ink.js';
import { frameLoopsWorld, pointInPolygon } from '../core/preview/frame-mesh.js';
import { FUSION_MESSAGE_MAX_CHARS, sendFusionPayloadChunked, setFusionStatus } from '../core/fusion-bridge.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { fusLog } from '../core/fusion-log.js';
import { currentFrameSolidSpec } from './frame-panel.js';
import { withExportResolution } from './export-flow.js';
import { AppState } from './app-state.js';

/** The shared fills, loaded when a pen of `records` fills its shapes (its ink is not whole without them). */
export async function fillsFor(records) {
  if (plotInkOnBoard(records, plotFills()).some((p) => p.waiting)) await loadPlotFills();
  return plotFills();
}

/** The board as built now (`lastResult`: inside withExportResolution, the export grid): its carved surface `sample`, the panel's
 *  trim `inside` (null = the whole board), its highest point `topZ`. */
export function carvedRelief(result = lastResult) {
  const { heights, nx, nz } = result, W = P.widthIn, H = P.heightIn;
  const spec = currentFrameSolidSpec(W, H);
  let trim = null;
  try { trim = spec ? frameLoopsWorld(spec, { W, H, nx, nz }).panel : null; } catch (_) { trim = null; }
  return {
    sample: reliefSampler({ heights, nx, nz, widthIn: W, heightIn: H }),
    inside: trim && trim.length >= 3 ? (x, y) => pointInPolygon(x, y, trim) : null,
    topZ: heights.reduce((a, b) => Math.max(a, b), -Infinity),
  };
}

/** The payload for the board as built now. Pure of the DOM. */
export function currentPlotPayload(records, fills, result = lastResult) {
  const { sample, inside } = carvedRelief(result);
  return plotCurvesPayload({ records, fills, orientation: P.exportOrientation || 'z-up', board: { id: P.boardId || '' }, sample, inside });
}

/** "Send Plot lines": returns the payload sent, or null (not in Fusion, no Plot line, no board built). */
export async function sendPlotsToFusion(preview = AppState.preview) {
  if (!isFusionMode || typeof adsk === 'undefined' || !adsk.fusionSendData) return null;
  const records = plotRecords(P);
  const fills = await fillsFor(records);
  const ink = plotInkOnBoard(records, fills).filter((p) => p.lines.length);
  if (ink.every((p) => p.marks)) { setFusionStatus(ink.length ? 'The tone layers (stippling, hatching, blotches and the others) are not sent to Fusion: save them in Output > Pen G-code' : 'No Plot line to send: add a Plot, or show one of its pens', 'info'); return null; }
  if (!lastResult) { setFusionStatus('Generate the board first, then send its Plot lines', 'info'); return null; }
  setFusionStatus('Sending the Plot lines…', 'busy');
  try {
    const payload = await withExportResolution(preview, () => withLoadingStage('plotSend', async () => currentPlotPayload(records, fills)));
    if (!payload.stats.curves) { setFusionStatus('No Plot line lands on the panel: nothing was sent', 'info'); return null; }
    const text = JSON.stringify(payload);
    fusLog(`[PLOT] send_plot: ${payload.stats.pens} pens, ${payload.stats.curves} curves, ${payload.stats.points} points, ${text.length} chars`);
    if (text.length <= FUSION_MESSAGE_MAX_CHARS) adsk.fusionSendData(PLOT_SEND.action, text);
    else await sendFusionPayloadChunked(text, { action: PLOT_SEND.action });
    return payload;
  } catch (e) {
    setFusionStatus(`The Plot lines were not sent: ${e && e.message ? e.message : e}`, 'warn');
    return null;
  }
}

/** The status line for the add-in's reply { ok, pens: [names], curves, check: { samples, misses, maxMm } | null, error }. */
export function plotSendStatus(r) {
  if (!r || !r.ok) return { text: (r && r.error) || 'The Plot lines were not built in Fusion.', kind: 'warn' };
  const n = (r.pens || []).length;
  const head = `Plot lines in Fusion: ${n} pen${n === 1 ? '' : 's'}, ${r.curves || 0} curve${r.curves === 1 ? '' : 's'}`;
  const c = r.check;
  if (!c || !c.samples) return { text: head, kind: 'ok' };
  if (c.misses) return { text: `${head} · ${c.misses} of ${c.samples} checked points are off the carved body: send the board again, then the Plot lines`, kind: 'warn' };
  return { text: `${head} · on the carved surface within ${Number(c.maxMm).toFixed(3)} mm`, kind: 'ok' };
}

/** The add-in's reply to 'send_plot' (main.js). */
export function onSendPlotResult(data) {
  let r = {};
  try { r = typeof data === 'string' ? JSON.parse(data || '{}') : (data || {}); } catch (_) { r = { ok: false, error: 'Unreadable reply from Fusion.' }; }
  const s = plotSendStatus(r);
  setFusionStatus(s.text, s.kind);
  return r;
}

/** A Plot row's own file: Plot `key` ('plot:<id>')'s ink as a plot file, the board as its sheet; null = no such Plot / no line. */
export async function plotFeatureSvg(key) {
  const records = plotRecords(P).filter((r) => isPlotKey(key) && plotKey(r) === key);
  if (!records.length) return null;
  return plotSvgText(records, await fillsFor(records), P.widthIn, P.heightIn) || null;
}
