/**
 * control-groups.js -- the table-driven panel body shared by the ANATOMY panel (main/anatomy-ui.js) and the PLANT panel
 * (main/plant-ui.js): folding groups (the sidebar's own sub-section: .panel-sub > .panel-header + .panel-body, folded by
 * togglePanel), one row per declared control, built once before main/ui-bindings.js bindControls binds them by id.
 *   - a number row: the cad-slider pair (label, .cad-slider-row: range + .cad-stepper number), ids <key> / <key>Slider
 *     (core/state.js SLIDER_PAIRS: so the panel's Reset, the undo and the session save cover it);
 *   - a row of type 'toggle': a checkbox (label.ck-toggle.control-toggle > input[type=checkbox] id <key> + its text);
 *   - a row of type 'choice' (`options`: [[value, label], ...], the first = absent): the sidebar's segmented buttons (Flat
 *     Border's Applies to: .segmented-group[role=group][data-param=<key>] > button.editor-fillmode-btn[data-value]), so the
 *     panel's Reset finds the key; a pick goes through bindControlChoices, syncControlGroups marks the board's value.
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

const TOUCH_PX = 28; // Fred's phone rule: every touch target >= 28 px (the buttons, inside the group's 1 px border: content-box)
const CHOICE_ATTR = 'data-control-choice';
const choiceValue = (r, p) => (r.options.some(([v]) => v === p[r.key]) ? p[r.key] : r.options[0][0]);

function choiceRow(doc, r, P, dataRow) {
  const group = make(doc, 'div', { className: 'segmented-group' }, { param: r.key });
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', r.label);
  group.setAttribute(CHOICE_ATTR, r.key);
  group.style.cssText = `box-sizing:content-box; height:${TOUCH_PX}px; margin-bottom:12px;`;
  const on = choiceValue(r, P);
  for (const [value, text] of r.options) {
    const b = make(doc, 'button', { type: 'button', className: `editor-fillmode-btn${value === on ? ' active' : ''}`, textContent: text }, { value });
    b.setAttribute('aria-pressed', String(value === on));
    b.style.cssText = 'flex:1; min-width:44px; font-size:11px;';
    group.append(b);
  }
  const wrap = make(doc, 'div', { title: r.desc || '' }, { [dataRow]: r.key, ...tierData(r) });
  wrap.append(make(doc, 'label', { className: 'cad-label', textContent: r.label }), group);
  return wrap;
}
const ROW_BUILDERS = { toggle: toggleRow, choice: choiceRow };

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
      return [(ROW_BUILDERS[r.type] || sliderRow)(doc, r, P, dataRow), ...after(r)];
    }));
    const sub = make(doc, 'div', { className: 'panel-sub' }, { [dataGroup]: g.id });
    sub.append(head, body);
    return sub;
  }));
}

const attr = (name) => 'data-' + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

/** Show / hide the groups and rows: groupShows(g), rowShows(r); a choice row's buttons mark the board's value (`P`). */
export function syncControlGroups(doc, groups, rowsById, { dataRow, dataGroup, rowShows, groupShows, P = {} }) {
  for (const g of groups) for (const n of doc.querySelectorAll(`[${attr(dataGroup)}="${g.id}"]`)) n.hidden = !groupShows(g);
  for (const r of Object.values(rowsById)) {
    const shows = rowShows(r);
    for (const n of doc.querySelectorAll(`[${attr(dataRow)}="${r.key}"]`)) n.hidden = !shows;
    if (r.type !== 'choice') continue;
    const on = choiceValue(r, P);
    for (const b of doc.querySelectorAll(`[${CHOICE_ATTR}="${r.key}"] > button`)) {
      b.classList.toggle('active', b.dataset.value === on);
      b.setAttribute('aria-pressed', String(b.dataset.value === on));
    }
  }
}

/** Wire every choice row built here (main.js, after bindControls): a pick = applyParam(key, value) + one undo step
 *  (`snapshot(key, label)`), the app's own (passed in: no import cycle), like Flat Border's Applies to. */
export function bindControlChoices({ applyParam, snapshot } = {}, doc = document) {
  for (const group of doc.querySelectorAll(`[${CHOICE_ATTR}]`)) {
    const key = group.getAttribute(CHOICE_ATTR);
    for (const b of group.querySelectorAll('button')) {
      b.addEventListener('click', () => {
        if (b.classList.contains('active')) return; // the board's value already (syncControlGroups marks it)
        applyParam(key, b.dataset.value);
        if (snapshot) snapshot(key, `${group.getAttribute('aria-label')}: ${b.textContent}`);
      });
    }
  }
}
