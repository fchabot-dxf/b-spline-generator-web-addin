/**
 * Stock in Fusion (Fred 2027-01-02: "the app should pull that from fusion, this is where im used to enter and work it"; "Dim and
 * offsets"): core/fusion-stock.js + main/fusion-stock.js. JEAN = what the add-in's reader answered on Fred's own "jean 4x6" that
 * day: a 12.75 x 5.5 x 1 in stock with the board turned 90 degrees in it, the back setup then the top one.
 * FAIL-BEFORE: neither file existed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { REBUILD_INERT_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { COORD_SYSTEM } from '../bspline-frame-builder/b-spline-gen/html/core/coords.js';
import { FUSION_STOCK, stockRecord, stockFacts, chosenSetup, zeroWords, toSetup, cutsTop } from '../bspline-frame-builder/b-spline-gen/html/core/fusion-stock.js';
import { onStockPulled, syncFusionStock, bindFusionStock } from '../bspline-frame-builder/b-spline-gen/html/main/fusion-stock.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const PY = readFileSync('bspline-frame-builder/b-spline-gen/cam_stock.py', 'utf8');
const box = { stock: { lo: [0, 0, -1], hi: [12.75, 5.5, 0] }, model: { lo: [3.625, 1, -0.93084], hi: [9.125, 4.5, -0.06916] } };
const JEAN = { ok: true, doc: 'jean 4x6', setups: [
  { name: 'Setup2', zero: [-2.75, -6.375, -0.19121], axes: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], ...box, mine: true, carves: true, checked: true },
  { name: 'Setup2 (2)', zero: [2.75, -6.375, 0.80879], axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], ...box, mine: true, carves: true, checked: true },
] };
const OPTS = { widthIn: 3.5, heightIn: 5.5 };
const near = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));

describe('the reading in the board’s own words', () => {
  it('a board turned in its stock: size and offsets by the board’s sides, the zero on its corner', () => {
    const rec = stockRecord(JEAN, OPTS);
    expect(rec.chosen).toBe('Setup2 (2)'); // the one that carves the top
    const f = stockFacts(chosenSetup(rec));
    near(f.dims, [5.5, 12.75, 1]);
    near(['left', 'right', 'front', 'back', 'top', 'bottom'].map((k) => f.offsets[k]), [1, 1, 3.625, 3.625, 0.06916, 0.06916]);
    expect(zeroWords(f)).toBe('Front right, top of the stock');
  });

  it('the back setup reads its own way: its zero is under the board', () => {
    const back = stockRecord(JEAN, OPTS).setups[0];
    expect(cutsTop(back)).toBe(false);
    expect(zeroWords(stockFacts(back))).toBe('Front left, bottom of the stock');
  });

  it('a board point in the setup’s own coordinates: the corners of the model box come back', () => {
    const s = chosenSetup(stockRecord(JEAN, OPTS));
    near(toSetup(s, [1.75, -2.75, 0.73963]), [3.625, 1, -0.06916]);
    near(toSetup(s, [-1.75, 2.75, 0.73963]), [9.125, 4.5, -0.06916]);
  });

  it('a board exported y-up reads the same', () => {
    const turn = (v) => COORD_SYSTEM.transformPoint(...v, 'y-up');
    const yUp = { ...JEAN, setups: JEAN.setups.map((s) => ({ ...s, zero: turn(s.zero), axes: s.axes.map(turn) })) };
    expect(stockRecord(yUp, { ...OPTS, orientation: 'y-up' })).toEqual(stockRecord(JEAN, OPTS));
  });

  it('uneven offsets stay on their side; a zero off the corners and a slanted setup say so', () => {
    const flat = { name: 'A', zero: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], stock: { lo: [-4, -5, -2], hi: [5, 7, 0.3] }, model: { lo: [-3.5, -4, -2], hi: [3, 4.5, -0.5] } };
    const f = stockFacts(flat);
    near(['left', 'right', 'front', 'back', 'top', 'bottom'].map((k) => f.offsets[k]), [0.5, 2, 1, 2.5, 0.8, 0]);
    expect(zeroWords(f)).toBe(null);
    const r = Math.SQRT1_2;
    expect(stockFacts({ ...flat, axes: [[r, r, 0], [-r, r, 0], [0, 0, 1]] })).toBe(null);
  });

  it('the setup picked before stays picked; another board’s setups lose; twins get their own names', () => {
    expect(stockRecord(JEAN, { ...OPTS, previous: 'Setup2' }).chosen).toBe('Setup2');
    const other = { ...JEAN.setups[1], name: 'Other', mine: false, carves: false };
    expect(stockRecord({ ...JEAN, setups: [...JEAN.setups, other] }, OPTS).chosen).toBe('Setup2 (2)');
    expect(stockRecord({ ...JEAN, setups: [other, other] }, OPTS).setups.map((s) => s.name)).toEqual(['Other', 'Other #2']);
  });
});

describe('the panel', () => {
  const snapshot = vi.fn();
  const text = () => document.getElementById('fusionStockBody').textContent;
  beforeEach(() => {
    const at = HTML.indexOf('<div id="fusionStockBlock"');
    document.body.innerHTML = `<div id="fusion-status"></div>${HTML.slice(at, HTML.indexOf('<!-- the Thicken settings', at))}`;
    Object.assign(P, { fusionStock: null, widthIn: 3.5, heightIn: 5.5, exportOrientation: 'z-up' });
    snapshot.mockClear();
    bindFusionStock({ snapshot });
  });

  it('shows the size, the offsets and the zero; the other setup on a pick; each one undo step', () => {
    onStockPulled(JSON.stringify(JEAN));
    expect(text()).toContain('5.5 × 12.75 × 1 in');
    expect(text()).toContain('Offset front / back3.625 / 3.625 in');
    expect(text()).toContain('Front right, top of the stock');
    const sel = document.getElementById('fusionStockSetup');
    sel.value = 'Setup2';
    sel.dispatchEvent(new Event('change'));
    expect(P.fusionStock.chosen).toBe('Setup2');
    expect(text()).toContain('Front left, bottom of the stock');
    expect(snapshot).toHaveBeenCalledTimes(2);
  });

  it('nothing read: the reason is said and the last reading stays', () => {
    onStockPulled(JSON.stringify(JEAN));
    const kept = P.fusionStock;
    expect(onStockPulled(JSON.stringify({ ok: false, reason: 'no_cam', setups: [] }))).toBe(null);
    expect(P.fusionStock).toBe(kept);
    expect(document.getElementById('fusion-status').textContent).toContain('no CAM setup yet');
  });

  it('warns when the board was resized since, and when the numbers do not match the model', () => {
    onStockPulled(JSON.stringify({ ...JEAN, setups: JEAN.setups.map((s) => ({ ...s, checked: false })) }));
    expect(text()).toContain('do not match the model');
    expect(text()).not.toContain('size changed');
    P.widthIn = 4;
    syncFusionStock();
    expect(text()).toContain('size changed');
  });

  it('is hidden on the website until the project holds a reading', () => {
    const block = document.getElementById('fusionStockBlock');
    expect(block.classList.contains('fusion-only')).toBe(true);
    onStockPulled(JSON.stringify(JEAN));
    expect(block.classList.contains('fusion-only')).toBe(false);
  });
});

it('one message name on both sides; never read = null; no build reads it', () => {
  expect(PY).toContain(`PULL_STOCK = '${FUSION_STOCK.action}'`);
  expect(PY).toContain(`STOCK_PULLED = '${FUSION_STOCK.reply}'`);
  expect(DEFAULT.fusionStock).toBe(null);
  expect(REBUILD_INERT_KEYS.has('fusionStock')).toBe(true);
});
