/**
 * main/fusion-stock.js -- OUTPUT > Pen G-code > Stock in Fusion (Fred 2027-01-02): "Get stock" asks the add-in for the CAM setups'
 * stock and work zero ('pull_stock' -> 'stock_pulled', b-spline-gen/cam_stock.py) and shows the picked setup's size, its offsets
 * around the board and its zero. Read-only on both sides: Fred types them in Fusion. The last reading is saved with the project
 * (P.fusionStock), so the website shows it too. The maths: core/fusion-stock.js.
 */
import { P, isFusionMode } from '../core/state.js';
import { AppState } from './app-state.js';
import { FUSION_STOCK, STOCK_REASONS, STOCK_SIDES, stockRecord, chosenSetup, stockFacts, zeroWords, stockOutline, setupSide, penSetups } from '../core/fusion-stock.js';
import { setFusionStatus } from '../core/fusion-bridge.js';
import { onPlotChange } from './plot-controller.js';
import { syncPenGcode } from './pen-gcode.js';

let _snapshot = null;
const inches = (v) => String(Math.round(v * 1000) / 1000);

export function pullStock() {
  if (!isFusionMode || typeof adsk === 'undefined' || !adsk.fusionSendData) return false;
  setFusionStatus('Reading the stock from Fusion…', 'busy');
  adsk.fusionSendData(FUSION_STOCK.action, JSON.stringify({ board: { id: P.boardId || '' } }));
  return true;
}

/** The add-in's reply. Nothing read = the last reading stays. */
export function onStockPulled(raw) {
  let r = null;
  try { r = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { /* said below */ }
  const rec = stockRecord(r, { orientation: P.exportOrientation || 'z-up', widthIn: P.widthIn, heightIn: P.heightIn, previous: P.fusionStock?.picked ? P.fusionStock.chosen : null });
  if (!rec) { setFusionStatus(STOCK_REASONS[r && r.reason] || STOCK_REASONS.error, 'warn'); return null; }
  P.fusionStock = rec;
  syncFusionStock();
  syncStockOutline({ reveal: true });
  if (_snapshot) _snapshot('fusionStock', 'Stock from Fusion');
  setFusionStatus(`Stock read from Fusion: ${rec.chosen}`, 'ok');
  return rec;
}

const el = (tag, style, text) => {
  const n = document.createElement(tag);
  if (style) n.style.cssText = style;
  if (text !== undefined) n.textContent = text;
  return n;
};
const ROW = 'display:flex; justify-content:space-between; gap:8px; font-size:11px; padding:3px 0;';
const row = (name, value) => { const d = el('div', ROW); d.append(el('span', 'opacity:0.65;', name), el('span', 'text-align:right;', value)); return d; };
const note = (text) => el('div', 'font-size:10px; margin-top:4px; color:#b45309;', text);

/** The stock's outline in the 3D view (Fred 2027-01-02: "a preview of the stock outline when there is one"): while the board holds
 *  a Plot: the stock is read and picked beside its pen files. */
export function syncStockOutline(opt) {
  const pv = AppState.preview, s = (P.plotLayers || []).length ? chosenSetup(P.fusionStock) : null;
  if (pv && typeof pv.setStockOutline === 'function') pv.setStockOutline(s ? stockOutline(s) : null, opt);
}

/** Paints the block from P.fusionStock. Without a reading: a hint in Fusion, nothing on the website. */
export function syncFusionStock(doc = typeof document !== 'undefined' ? document : null) {
  syncStockOutline();
  syncPenGcode(doc);
  const body = doc && doc.getElementById('fusionStockBody');
  if (!body) return;
  const rec = P.fusionStock, s = chosenSetup(rec);
  doc.getElementById('fusionStockBlock').classList.toggle('fusion-only', !s);
  body.textContent = '';
  if (!s) { body.append(el('div', 'font-size:10px; opacity:0.65;', "Reads the size, offsets and work zero from this board's CAM setup.")); return; }
  if (rec.doc) body.append(row('Fusion file', rec.doc));
  if (rec.setups.length > 1) {
    const sel = el('select', 'width:100%; min-height:28px; font-size:11px; margin-bottom:4px;');
    sel.id = 'fusionStockSetup';
    sel.setAttribute('aria-label', 'CAM setup');
    for (const x of rec.setups) { const o = el('option', '', `${x.name} · ${setupSide(x)}`); o.value = x.name; o.selected = x === s; sel.append(o); }
    sel.addEventListener('change', () => {
      P.fusionStock = { ...P.fusionStock, chosen: sel.value, picked: true };
      syncFusionStock(doc);
      if (_snapshot) _snapshot('fusionStock', 'Stock setup');
    });
    body.append(sel);
  } else body.append(row('Setup', s.name));
  const pens = penSetups(rec);
  if (!pens.includes(s)) body.append(note('This setup does not cut the top of this board, where the pen draws.'));
  else if (!rec.picked && pens.length > 1) body.append(note(`${pens.length} setups cut the top of this board. Check that this is the right one.`));
  const f = stockFacts(s);
  if (f) {
    body.append(row('Size (X × Y × Z)', `${f.dims.map(inches).join(' × ')} in`));
    for (let i = 0; i < STOCK_SIDES.length; i += 2) {
      const [a, b] = [STOCK_SIDES[i], STOCK_SIDES[i + 1]];
      body.append(row(`Offset ${a.label.toLowerCase()} / ${b.label.toLowerCase()}`, `${inches(f.offsets[a.id])} / ${inches(f.offsets[b.id])} in`));
    }
  } else body.append(note('This setup is turned at an angle to the board, so its sides are not listed.'));
  body.append(row('Work zero', zeroWords(f) || 'A point of its own'));
  body.append(row('Zero from the board centre', `${s.zero.map(inches).join(', ')} in`));
  if (s.checked === false) body.append(note('These numbers do not match the model in Fusion. Do not rely on them.'));
  if (rec.board.w !== P.widthIn || rec.board.h !== P.heightIn) body.append(note('The board size changed since this was read. Get the stock again.'));
}

export function bindFusionStock({ snapshot } = {}, doc = document) {
  _snapshot = snapshot || null;
  doc.getElementById('btnPullStock')?.addEventListener('click', pullStock);
  onPlotChange(() => syncFusionStock(doc)); // a Plot added, removed or undone, and the session restored at startup (app-init.js)
  for (const id of ['widthIn', 'heightIn']) doc.getElementById(id)?.addEventListener('change', () => syncFusionStock(doc));
  syncFusionStock(doc);
}
