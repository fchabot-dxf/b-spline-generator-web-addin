/**
 * core/fusion-stock.js -- the stock and the work zero of this board's CAM setups, as READ from Fusion (Fred 2027-01-02: "the app
 * should pull that from fusion, this is where im used to enter and work it"; "Dim and offsets"). PURE: no DOM, no app state.
 *
 * P.fusionStock = { doc, board: { w, h }, chosen, setups: [{ name, zero, axes, stock, model, mine, carves, checked }] } or null:
 * the add-in's reply (b-spline-gen/cam_stock.py) turned from Fusion's model coordinates into the BOARD's, in inches: x right,
 * y toward the back edge, z up from the carve floor, the origin the board's centre. `zero` and `axes` are in those; `stock` /
 * `model` are the boxes { lo, hi } in the setup's own axes, measured from its zero.
 */
import { COORD_SYSTEM } from './coords.js';

/** `action` / `reply` = cam_stock.py PULL_STOCK / STOCK_PULLED (tests/fusion-stock.test.js). */
export const FUSION_STOCK = Object.freeze({
  action: 'pull_stock',
  reply: 'stock_pulled',
  upDot: 0.99, // a setup whose Z points at least this much along the board's up cuts its top
  atIn: 0.001, // the zero sits on a side of the stock when it is this close to it
});

/** Why nothing was read: the add-in's `reason`, said plainly. */
export const STOCK_REASONS = Object.freeze({
  no_design: 'No Fusion design is open.',
  no_board: 'This board is not in the open Fusion design. Send it first.',
  no_cam: 'This Fusion design has no CAM setup yet.',
  no_setup: 'This Fusion design has no CAM setup yet.',
  error: 'Fusion could not read the stock.',
});

/** The stock's six sides: the board axis, the end of it, the word. */
export const STOCK_SIDES = Object.freeze([
  { id: 'left', axis: 0, end: 0, label: 'Left' }, { id: 'right', axis: 0, end: 1, label: 'Right' },
  { id: 'front', axis: 1, end: 0, label: 'Front' }, { id: 'back', axis: 1, end: 1, label: 'Back' },
  { id: 'top', axis: 2, end: 1, label: 'Top' }, { id: 'bottom', axis: 2, end: 0, label: 'Bottom' },
]);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clean = (v) => Math.round(v * 1e6) / 1e6 + 0;

/** Model coordinates -> board coordinates: transformPoint read backwards (it is a rotation). */
function toBoard(v, orientation) {
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => clean(dot(v, COORD_SYSTEM.transformPoint(...e, orientation))));
}

export const cutsTop = (s) => !!s && s.axes[2][2] >= FUSION_STOCK.upDot;

/** What a setup does to this board, for its name in the list (Fred 2027-01-02: "I have 2 or 3 setup sometimes"). */
export const setupSide = (s) => (!s.carves ? 'other part' : cutsTop(s) ? 'top' : s.axes[2][2] <= -FUSION_STOCK.upDot ? 'back' : 'side');
/** The setups a pen could draw in: they carve this board from the top. More than one = the app's own pick is a guess. */
export const penSetups = (rec) => rec.setups.filter((s) => s.carves && cutsTop(s));

/** The setup to show: the one the user picked before (`previous`), else the last that carves this board from the top, else the last on this board. */
export function pickSetup(setups, previous) {
  if (setups.some((s) => s.name === previous)) return previous;
  const rank = (s) => (s.carves ? 4 : 0) + (s.mine ? 2 : 0) + (cutsTop(s) ? 1 : 0);
  let best = null;
  for (const s of setups) if (!best || rank(s) >= rank(best)) best = s;
  return best ? best.name : null;
}

/** P.fusionStock from the add-in's reply, or null when it holds no setup. */
export function stockRecord(reply, { orientation = 'z-up', widthIn, heightIn, previous = null } = {}) {
  const rows = reply && reply.ok && Array.isArray(reply.setups) ? reply.setups : [];
  if (!rows.length) return null;
  const used = new Set();
  const unique = (name) => { let n = name; for (let k = 2; used.has(n); k++) n = `${name} #${k}`; used.add(n); return n; }; // Fusion allows twins
  const setups = rows.map((r) => ({
    name: unique(String(r.name)), zero: toBoard(r.zero, orientation), axes: r.axes.map((a) => toBoard(a, orientation)),
    stock: r.stock, model: r.model, mine: !!r.mine, carves: !!r.carves, checked: r.checked ?? null,
  }));
  // `picked`: the user chose it. The app's own choice is made afresh at each reading: a top setup added since wins over the back
  const picked = setups.some((s) => s.name === previous);
  return { doc: reply.doc || null, board: { w: widthIn, h: heightIn }, chosen: pickSetup(setups, previous), picked, setups };
}

export const chosenSetup = (rec) => (rec && (rec.setups || []).find((s) => s.name === rec.chosen)) || null;

/** A setup in the board's own words: { dims: [x, y, z], offsets: { left … bottom }, zeroAt: [words] | null }, inches. null = the
 *  setup is turned off the board's axes, so "left" and "front" mean nothing. */
export function stockFacts(s) {
  const dims = [], offsets = {}, at = [];
  const side = (axis, end) => STOCK_SIDES.find((d) => d.axis === axis && d.end === end);
  for (let j = 0; j < 3; j++) {
    const axis = [0, 1, 2].find((k) => Math.abs(s.axes[j][k]) >= FUSION_STOCK.upDot);
    if (axis === undefined) return null;
    const ends = s.axes[j][axis] > 0 ? [0, 1] : [1, 0]; // the board end at the setup axis' low / high side
    const { stock, model } = s;
    dims[axis] = clean(stock.hi[j] - stock.lo[j]);
    offsets[side(axis, ends[0]).id] = clean(model.lo[j] - stock.lo[j]);
    offsets[side(axis, ends[1]).id] = clean(stock.hi[j] - model.hi[j]);
    const near = (v) => Math.abs(v) <= FUSION_STOCK.atIn;
    at[axis] = near(stock.lo[j]) ? side(axis, ends[0]).label : near(stock.hi[j]) ? side(axis, ends[1]).label
      : near(stock.lo[j] + stock.hi[j]) ? 'Middle' : null;
  }
  return { dims, offsets, zeroAt: at.every(Boolean) ? [at[1], at[0], at[2]] : null };
}

/** "Front left, top of the stock"; null = the zero is on no corner, edge or centre of the stock. */
export function zeroWords(facts) {
  if (!facts || !facts.zeroAt) return null;
  return cornerWords(...facts.zeroAt);
}

function cornerWords(y, x, z) {
  const plan = x === 'Middle' && y === 'Middle' ? 'Centre' : y === 'Middle' ? `${x}, middle` : x === 'Middle' ? `${y}, middle` : `${y} ${x.toLowerCase()}`;
  return `${plan}, ${z.toLowerCase()} of the stock`;
}

/** The same spot as it lies on the MACHINE: right is the setup's own X+, back its Y+, whichever way the board is turned in it (the
 *  shop's LinuxCNC session, 2027-01-02: "Front right" of the board is the stock's front left corner there). null as zeroWords. */
export function zeroOnMachine({ stock: { lo, hi } }) {
  const near = (v) => Math.abs(v) <= FUSION_STOCK.atIn;
  const at = [['Left', 'Right'], ['Front', 'Back'], ['Bottom', 'Top']].map(([a, b], k) => (near(lo[k]) ? a : near(hi[k]) ? b : near(lo[k] + hi[k]) ? 'Middle' : null));
  return at.every(Boolean) ? cornerWords(at[1], at[0], at[2]) : null;
}

/** A board point (inches) as the setup's own coordinates (inches from its zero): what its G-code would say. */
export function toSetup(s, p) {
  const d = [p[0] - s.zero[0], p[1] - s.zero[1], p[2] - s.zero[2]];
  return s.axes.map((a) => dot(d, a));
}

/** The stock box drawn round the board (core/preview/stock-outline.js): { edges: 12 [a, b], zero, axes, size: its longest side,
 *  reach: [x, y, z] = how far it goes from the board's centre }, board inches. */
export function stockOutline(s) {
  const at = (bits) => s.zero.map((v, k) => clean(v + s.axes.reduce((sum, a, j) => sum + a[k] * (bits >> j & 1 ? s.stock.hi[j] : s.stock.lo[j]), 0)));
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(at), edges = [];
  for (let c = 0; c < 8; c++) for (let j = 0; j < 3; j++) if (!(c >> j & 1)) edges.push([corners[c], corners[c | 1 << j]]);
  return {
    edges, zero: s.zero, axes: s.axes, size: Math.max(...s.stock.hi.map((v, j) => v - s.stock.lo[j])),
    reach: [0, 1, 2].map((k) => Math.max(...corners.map((c) => Math.abs(c[k])))),
  };
}
