/**
 * main/plot-controls.js -- "Draw on relief" phase 2 (Fred 2026-12-30): the plot drawing's CONTROLS, built into whatever
 * container the entry point gives (advisor 2026-12-30: Fred is weighing its own Output section vs. a Vector layer's Relief
 * "Pen (ink)" -- so nothing mounts them yet; either answer calls mountPlotControls(container) and declares its own place,
 * SIDEBAR_TABS or the Vector card). The state and the work are main/plot-controller.js's.
 *
 * Import plot SVG (the file picker, the 'plotImport' card), each pen with its colour and real width, Show on the relief, the
 * placement readout (X · Y · turned · scale %), the fills note when the scale is not 100 % (detection only), Move / turn on
 * the board (the editor's plot tab), Remove. Phone first: every button a 32 px row, the Show box 28 px on a coarse pointer
 * (styles/layout-app.css .plot-*).
 */
import { withLoadingStage } from '../core/loading-signal.js';
import { UI_LABELS } from '../core/frame-labels.js';
import { drawingBox, plotScaleNote } from '../core/plot/plot-place.js';
import {
  currentPlot, importPlotText, setPlotShown, removePlot, openPlotPlacement, plotPlaceText, onPlotChange,
} from './plot-controller.js';

const el = (tag, attrs = {}, parent = null, text = null) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') e.className = v;
    else if (k === 'hidden') e.hidden = !!v;
    else e.setAttribute(k, String(v));
  }
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};

/** The pen line: 'Blue · 0.5 mm · 14 lines'. */
export const penLine = (pen) => `${pen.name} · ${pen.widthMm} mm · ${pen.lines.length} line${pen.lines.length === 1 ? '' : 's'}`;

/**
 * Builds the controls into `container` (its children replaced) and keeps them in step with the drawing. Returns
 * { root, refresh, unmount }. Element ids are not used (the controls may be mounted more than once); `data-plot` names each
 * part for tests and probes.
 */
export function mountPlotControls(container) {
  container.textContent = '';
  const root = el('div', { className: 'plot-panel', 'data-plot': 'controls' }, container);
  el('div', { className: 'plot-note', 'data-plot': 'intro' }, root, UI_LABELS.plotIntro);
  const imp = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary plot-btn', 'data-plot': 'import' }, root, UI_LABELS.plotImport);
  const file = el('input', { type: 'file', accept: '.svg,image/svg+xml', 'data-plot': 'file' }, root);
  file.style.display = 'none';
  const err = el('div', { className: 'plot-error', 'data-plot': 'error', hidden: true }, root);
  const info = el('div', { className: 'plot-info', 'data-plot': 'info', hidden: true }, root);
  const name = el('div', { className: 'plot-name', 'data-plot': 'name' }, info);
  const pens = el('ul', { className: 'plot-pens', 'data-plot': 'pens' }, info);
  const showRow = el('label', { className: 'cad-label plot-check' }, info);
  const show = el('input', { type: 'checkbox', 'data-plot': 'show' }, showRow);
  el('span', {}, showRow, UI_LABELS.plotShow);
  const place = el('div', { className: 'plot-note', 'data-plot': 'place' }, info);
  const note = el('div', { className: 'plot-warn', 'data-plot': 'scale-note', hidden: true }, info);
  const row = el('div', { className: 'plot-row' }, info);
  const placeBtn = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary plot-btn', 'data-plot': 'place-btn' }, row, UI_LABELS.plotPlace);
  const removeBtn = el('button', { type: 'button', className: 'cad-btn cad-btn-secondary plot-btn', 'data-plot': 'remove' }, row, UI_LABELS.plotRemove);

  const showError = (msg) => { err.textContent = msg || ''; err.hidden = !msg; };
  const refresh = () => {
    const cur = currentPlot();
    imp.textContent = cur ? UI_LABELS.plotReplace : UI_LABELS.plotImport;
    info.hidden = !cur;
    if (!cur) return;
    const { rec, drawing } = cur, b = drawingBox(drawing);
    name.textContent = `${rec.name || 'Plot drawing'} · ${((b.x1 - b.x0) * rec.scale).toFixed(0)} x ${((b.y1 - b.y0) * rec.scale).toFixed(0)} mm`;
    pens.textContent = '';
    for (const pen of drawing.pens) {
      const li = el('li', {}, pens);
      const sw = el('span', { className: 'plot-swatch' }, li);
      sw.style.background = pen.colour || '#202020';
      li.appendChild(document.createTextNode(penLine(pen)));
    }
    show.checked = rec.show;
    place.textContent = plotPlaceText(rec);
    const t = plotScaleNote(rec.scale);
    note.textContent = t;
    note.hidden = !t;
  };

  imp.addEventListener('click', () => { showError(''); file.value = ''; file.click(); });
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    try {
      const text = await withLoadingStage('plotImport', () => f.text());
      importPlotText(text, f.name);
      showError('');
    } catch (e) {
      showError(`Could not read ${f.name}: ${e && e.message ? e.message : e}`);
    }
  });
  show.addEventListener('change', () => setPlotShown(show.checked));
  removeBtn.addEventListener('click', () => removePlot());
  placeBtn.addEventListener('click', () => openPlotPlacement());
  const off = onPlotChange(refresh);
  refresh();
  return { root, refresh, unmount: () => { off(); root.remove(); } };
}
