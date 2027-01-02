/**
 * main/pen-gcode.js -- OUTPUT > Pen G-code (Fred 2027-01-02: not in the board size, not in the Plot's card): the stock read from
 * Fusion (main/fusion-stock.js) and, under it, one .ngc file per pen (core/plot/pen-gcode.js). The section shows while the board
 * holds a Plot. The button asks where to save (Fred 2027-01-02, "ask for the destination"): Fusion's Save window, the browser's
 * where it has one (desktop Chrome / Edge), else a plain download.
 */
import { P, isFusionMode, lastResult } from '../core/state.js';
import { chosenSetup, cutsTop, zeroOnMachine } from '../core/fusion-stock.js';
import { PEN_GCODE, PEN_SAVE, penProgram } from '../core/plot/pen-gcode.js';
import { plotInkOnBoard } from '../core/plot/plot-send.js';
import { plotRecords } from '../core/plot/plot-place.js';
import { plotFills } from '../core/plot/plot-ink.js';
import { downloadName } from '../core/download-name.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { setFusionStatus } from '../core/fusion-bridge.js';
import { AppState } from './app-state.js';
import { withExportResolution } from './export-flow.js';
import { carvedRelief, fillsFor } from './plot-send.js';
import { currentProjectName } from './cloud-project-manager.js';
import { saveFile } from './download-menu.js';
import { setSectionShown } from './easy-view.js';

export const PEN_GCODE_PANEL = 'panel-pen-gcode';
const el = (tag, style, text) => { const n = document.createElement(tag); n.style.cssText = style; if (text !== undefined) n.textContent = text; return n; };

/** The file name of pen `index` labelled `label`: in plotting order; LinuxCNC refuses a second dot in a name. */
function penFileName(index, label) {
  const board = currentProjectName(), kind = `${index + 1} ${label}`.replace(/\./g, ',');
  return downloadName(kind, PEN_GCODE.ext, board && board.replace(/\./g, ','), `B-Spline - ${kind}.${PEN_GCODE.ext}`);
}

/** Pen `index` (plotInkOnBoard's order) as its file: { fileName, text, lines, mm } or null (no such pen, no ink on the panel). */
export async function penGcodeFile(index, preview = AppState.preview) {
  const records = plotRecords(P), setup = chosenSetup(P.fusionStock);
  const fills = await fillsFor(records), pen = plotInkOnBoard(records, fills)[index];
  if (!pen || !setup || !lastResult) return null;
  const board = currentProjectName();
  const out = await withExportResolution(preview, () => withLoadingStage('penGcode', async () => penProgram({
    pen: { ...pen, name: pen.label }, setup, ...carvedRelief(), board: { w: P.widthIn, h: P.heightIn }, title: board || 'B-Spline', zero: zeroOnMachine(setup) || '',
  })));
  if (!out.lines) return null;
  return { ...out, fileName: penFileName(index, pen.label) };
}

const wrote = (name) => setFusionStatus(`Saved ${name}`, 'ok');

/** The add-in's reply to PEN_SAVE. */
export function onPenSaved(raw) {
  let r = null;
  try { r = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { /* said below */ }
  if (r && r.ok) wrote(r.path);
  else if (r && r.cancelled) setFusionStatus('Not saved', 'info');
  else setFusionStatus(`The pen file was not saved${r && r.error ? `: ${r.error}` : ''}`, 'warn');
}

/** Saves pen `index`. The browser's Save window only opens right after the tap, so it comes before the file is worked out. */
export async function savePen(index, label) {
  const inFusion = isFusionMode && typeof adsk !== 'undefined' && !!adsk.fusionSendData;
  let handle = null;
  try {
    if (!inFusion && typeof window.showSaveFilePicker === 'function') {
      try {
        handle = await window.showSaveFilePicker({ id: 'pen-gcode', suggestedName: penFileName(index, label), types: [{ description: 'G-code', accept: { 'text/plain': [`.${PEN_GCODE.ext}`] } }] });
      } catch (e) {
        if (e && e.name === 'AbortError') { setFusionStatus('Not saved', 'info'); return; }
        handle = null; // the browser refuses its window here: a plain download
      }
    }
    const f = await penGcodeFile(index);
    if (!f) { setFusionStatus('This pen draws nothing on the panel', 'info'); return; }
    if (inFusion) { adsk.fusionSendData(PEN_SAVE.action, JSON.stringify({ name: f.fileName, text: f.text })); return; }
    if (handle) { const w = await handle.createWritable(); await w.write(f.text); await w.close(); wrote(handle.name); return; }
    saveFile(f.text, f.fileName, 'text/plain');
    wrote(f.fileName);
  } catch (e) { setFusionStatus(`The pen file was not written: ${e && e.message ? e.message : e}`, 'warn'); }
}

/** Shows the section with a Plot, and lists its pens once a stock that says where the top is has been read. */
export function syncPenGcode(doc = typeof document !== 'undefined' ? document : null) {
  const body = doc && doc.getElementById('penGcodeBody');
  if (!body) return;
  const records = plotRecords(P), setup = chosenSetup(P.fusionStock);
  setSectionShown(PEN_GCODE_PANEL, records.length > 0, doc);
  body.textContent = '';
  const say = (t) => body.append(el('div', 'font-size:10px; opacity:0.65;', t));
  if (!records.length) return;
  if (!setup) { say("The pen files need the stock: its CAM setup in Fusion says where the zero is."); return; }
  if (!cutsTop(setup)) { say('Pick a setup that cuts the top to get the pen files.'); return; }
  plotInkOnBoard(records, plotFills()).forEach((pen, i) => {
    const row = el('div', 'display:flex; align-items:center; gap:8px; padding:3px 0; font-size:11px;');
    const b = el('button', 'min-height:28px; font-size:11px;', `Save .${PEN_GCODE.ext}`);
    b.type = 'button'; b.className = 'cad-btn cad-btn-secondary'; b.dataset.pen = String(i);
    b.setAttribute('aria-label', `Save ${pen.label} G-code`);
    b.addEventListener('click', () => savePen(i, pen.label));
    row.append(el('span', `width:12px; height:12px; border-radius:50%; flex:none; background:${pen.colour};`), el('span', 'flex:1; overflow-wrap:anywhere;', pen.label), b);
    body.append(row);
  });
  say('Draw after the carving, before the board is cut out of its stock.'); // Fred 2027-01-02
  const spot = zeroOnMachine(setup); // as the stock lies on the machine: the board may be turned in it
  say(`Touch the pen tip on ${spot ? `the work zero (on the machine: ${spot.toLowerCase()})` : 'the work zero above'} and set it as ${PEN_GCODE.wcs}. The carving's G54 stays as it is.`);
}
