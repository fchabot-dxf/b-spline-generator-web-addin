/**
 * control-groups.js -- the table-driven panel body shared by the ANATOMY panel (main/anatomy-ui.js) and the PLANT panel
 * (main/plant-ui.js): folding groups (the sidebar's own sub-section: .panel-sub > .panel-header + .panel-body, folded by
 * togglePanel), one row per declared control, built once before main/ui-bindings.js bindControls binds them by id.
 *   - a number row: the cad-slider pair (label, .cad-slider-row: range + .cad-stepper number), ids <key> / <key>Slider
 *     (core/state.js SLIDER_PAIRS: so the panel's Reset, the undo and the session save cover it);
 *   - a row of type 'toggle': a checkbox (label.ck-toggle.control-toggle > input[type=checkbox] id <key> + its text).
 * Every row is there (so the panel's Reset finds each key); what does not apply is hidden by syncControlGroups.
 * dataRow / dataGroup: the dataset names the panel's rows and groups carry (e.g. 'anatomyControl' -> data-anatomy-control).
 */

// a row's declared easy-mode tier (main/easy-mode.js) rides on its wrapper as data-tier
const tierData = (r) => (r.tier ? { tier: r.tier } : {});
const make = (doc, tag, props = {}, data = {}) => { const e = Object.assign(doc.createElement(tag), props); Object.assign(e.dataset, data); return e; };

function toggleRow(doc, r, P, dataRow) {
  const box = make(doc, 'input', { type: 'checkbox', id: r.key, checked: typeof P[r.key] === 'boolean' ? P[r.key] : !!r.default });
  const lab = make(doc, 'label', { className: 'ck-toggle control-toggle', htmlFor: r.key });
  lab.append(box, doc.createTextNode(r.label));
  const wrap = make(doc, 'div', { title: r.desc || '' }, { [dataRow]: r.key, ...tierData(r) });
  wrap.append(lab);
  return wrap;
}

function sliderRow(doc, r, P, dataRow) {
  const value = String(typeof P[r.key] === 'number' ? P[r.key] : r.default);
  const range = { min: String(r.min), max: String(r.max), step: String(r.step), value };
  const stepper = make(doc, 'div', { className: 'cad-stepper' });
  stepper.style.width = '75px';
  stepper.append(make(doc, 'input', { type: 'number', id: r.key, ...range }));
  const pair = make(doc, 'div', { className: 'cad-slider-row' });
  pair.style.marginBottom = '12px';
  pair.append(make(doc, 'input', { type: 'range', id: `${r.key}Slider`, className: 'cad-slider', ...range }), stepper);
  const wrap = make(doc, 'div', { title: r.desc || '' }, { [dataRow]: r.key, ...tierData(r) });
  wrap.append(make(doc, 'label', { className: 'cad-label', htmlFor: r.key, textContent: r.label }), pair);
  return wrap;
}

/** Fill `box` with the groups ({ id, label, rows: [row ids] }) of rows (rowsById[id] = { key, label, ... }). after(r):
 *  extra nodes placed right after a row (the Anatomy panel's chest-filter hosts), or nothing. */
export function buildControlGroups(doc, box, groups, rowsById, P, { dataRow, dataGroup, after = () => [] }) {
  box.replaceChildren(...groups.map((g) => {
    const head = make(doc, 'div', { className: 'panel-header' });
    head.setAttribute('onclick', 'togglePanel(this)');
    head.append(make(doc, 'span', { textContent: g.label }));
    const body = make(doc, 'div', { className: 'panel-body' });
    body.append(...g.rows.flatMap((id) => {
      const r = rowsById[id];
      return [r.type === 'toggle' ? toggleRow(doc, r, P, dataRow) : sliderRow(doc, r, P, dataRow), ...after(r)];
    }));
    const sub = make(doc, 'div', { className: 'panel-sub' }, { [dataGroup]: g.id });
    sub.append(head, body);
    return sub;
  }));
}

const attr = (name) => 'data-' + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

/** Show / hide the groups and rows: groupShows(g), rowShows(r). */
export function syncControlGroups(doc, groups, rowsById, { dataRow, dataGroup, rowShows, groupShows }) {
  for (const g of groups) for (const n of doc.querySelectorAll(`[${attr(dataGroup)}="${g.id}"]`)) n.hidden = !groupShows(g);
  for (const r of Object.values(rowsById)) {
    const shows = rowShows(r);
    for (const n of doc.querySelectorAll(`[${attr(dataRow)}="${r.key}"]`)) n.hidden = !shows;
  }
}
