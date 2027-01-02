/**
 * main/pen-gcode.js -- OUTPUT > Pen G-code (Fred 2027-01-02: not in the board size, not in the Plot's card): the stock read from
 * Fusion (main/fusion-stock.js) and, under it, one .ngc file per pen (core/plot/pen-gcode.js). The section shows while the board
 * holds a Plot.
 */
import { P, lastResult } from '../core/state.js';
import { chosenSetup, cutsTop, stockFacts, zeroWords } from '../core/fusion-stock.js';
import { PEN_GCODE, penProgram } from '../core/plot/pen-gcode.js';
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

/** Pen `index` (plotInkOnBoard's order) as its file: { fileName, text, lines, mm } or null (no such pen, no ink on the panel). */
export async function penGcodeFile(index, preview = AppState.preview) {
  const records = plotRecords(P), setup = chosenSetup(P.fusionStock);
  const fills = await fillsFor(records), pen = plotInkOnBoard(records, fills)[index];
  if (!pen || !setup || !lastResult) return null;
  const board = currentProjectName();
  const out = await withExportResolution(preview, () => withLoadingStage('penGcode', async () => penProgram({
    pen: { ...pen, name: pen.label }, setup, ...carvedRelief(), board: { w: P.widthIn, h: P.heightIn }, title: board || 'B-Spline', zero: zeroWords(stockFacts(setup)) || '',
  })));
  if (!out.lines) return null;
  const kind = `${index + 1} ${pen.label}`.replace(/\./g, ','); // in plotting order; LinuxCNC refuses a second dot in a name
  return { ...out, fileName: downloadName(kind, PEN_GCODE.ext, board && board.replace(/\./g, ','), `B-Spline - ${kind}.${PEN_GCODE.ext}`) };
}

async function download(index) {
  try {
    const f = await penGcodeFile(index);
    if (!f) { setFusionStatus('This pen draws nothing on the panel', 'info'); return; }
    saveFile(f.text, f.fileName, 'text/plain');
    setFusionStatus(`${f.fileName}: ${f.lines} line${f.lines === 1 ? '' : 's'}, ${(f.mm / 1000).toFixed(1)} m of ink`, 'ok');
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
    const b = el('button', 'min-height:28px; font-size:11px;', `Download .${PEN_GCODE.ext}`);
    b.type = 'button'; b.className = 'cad-btn cad-btn-secondary'; b.dataset.pen = String(i);
    b.setAttribute('aria-label', `Download ${pen.label} G-code`);
    b.addEventListener('click', () => download(i));
    row.append(el('span', `width:12px; height:12px; border-radius:50%; flex:none; background:${pen.colour};`), el('span', 'flex:1; overflow-wrap:anywhere;', pen.label), b);
    body.append(row);
  });
  say(`Touch the pen tip on the work zero above and set it as ${PEN_GCODE.wcs}. The carving's G54 stays as it is.`);
}
