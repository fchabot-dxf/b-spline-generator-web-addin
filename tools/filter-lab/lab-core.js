// Filter Lab core (dev tool, never shipped): evaluates a noise mode -- an app mode from core/noise/index.js or a prototype
// from ./protos -- through the app's OWN terrain path (core/terrain.js generateHeightmap), so what Fred approves here is
// exactly what ships. Pure (no DOM): the page (lab.js) and tests/filter-lab.test.js both import it.
//
// How a mode reaches generateHeightmap: terrain.js picks the filter as NoiseModes[params.noiseType]. The lab puts the
// mode's fn there for the length of ONE call (a probe that records each raw value the filter returns, then hands the same
// value on) and restores the registry right after -- an app mode's own fn is wrapped in place, a proto is added under its
// id (or temporarily replaces the app mode of the same id: re-tuning an existing filter). The board params are the app's
// DEFAULT (core/state.js) plus the lab's settings, assembled as core/engine/rebuild.js terrainParams does (edgeMargin from
// edgeMarginIn, terrainFloorIn = fillFloorIn). The Flatten band stays off (DEFAULT), so bandOutline is not built.
import { generateHeightmap } from '../../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseModes, NoiseMetadata, NoiseList, NoiseTweaks, NoiseShared } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { filterTerrainRow } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/filter-terrain.js';
import { DEFAULT } from '../../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { fillFloorIn } from '../../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { ANATOMY_TYPES, ANATOMY_CONTROLS, ANATOMY_AMOUNT_DEFAULT, ANATOMY_AMOUNT_MAX, controlApplies } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { PLANT_TYPES, PLANT_CONTROLS, plantRowApplies } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { leafOutlineOf } from '../../bspline-frame-builder/b-spline-gen/html/core/flatten-band-outline.js';
import FRAME_DEFS from '../../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { PROTOS } from './protos/index.js';

export const PROTO_PREFIX = 'proto:';
// the views: 'texture' = the filter alone (TERRAIN SHAPE 'Flat (no hills)', surface at 0: height = max(0, fine * 0.22 *
// Texture Strength) * carveZ); 'hills' = the full default terrain (coarse hills + the filter, Terrain Fit 'fill')
export const VIEWS = ['texture', 'hills'];
export const SYMMETRIES = ['none', 'x', 'y', 'radial'];

// The lab's global settings: key -> [params key, default (the app DEFAULT's), min, max, step]. A tweak key of the mode wins
// over a global of the same name only inside the tweak object (they never share a params slot).
export const GLOBALS = {
  seed:       ['seed',            DEFAULT.seed,            0, 9999, 1],
  scale:      ['scale',           DEFAULT.scale,           0.2, 12, 0.1],
  strength:   ['textureStrength', DEFAULT.textureStrength, 0, 4, 0.05],
  warp:       ['warpIntensity',   DEFAULT.warpIntensity,   0, 3, 0.05],
  macroScale: ['macroScale',      DEFAULT.macroScale,      0.1, 2, 0.05],
  shape:      ['shapeAmount',     DEFAULT.shapeAmount,     0, 1, 0.05], // TERRAIN SHAPE > Shape Amount (the hills view)
  mapZoom:    ['mapZoom',         DEFAULT.mapZoom,         0.25, 4, 0.05],
  // TERRAIN TEXTURE's Detail Coverage / Empty Zone Detail (a filter with a smooth zone reads them: core/noise/honeycomb-rock.js)
  coverage:    ['detailDensity',  DEFAULT.detailDensity,   0, 1, 0.05],
  emptyDetail: ['detailStrength', DEFAULT.detailStrength,  0, 1, 0.05],
};

// ── the relief layers stacked on the filter (core/terrain.js makeTerrainSampler: filter -> Anatomy -> Plant) ──────────
// Every list below is READ from the engine's own declared tables (never a copy): the pickers' options, the frame
// templates (Follow Frame) and the layer rows (the app's own rows: key, label, default, range, step, toggle).
export const ANATOMY_OPTIONS = Object.freeze(ANATOMY_TYPES.map((t) => Object.freeze({ id: t.id, label: t.label })));
export const PLANT_OPTIONS = Object.freeze(PLANT_TYPES.map((t) => Object.freeze({ id: t.id, label: t.label })));
const frameNo = (t) => Number((String(t.id).match(/(\d+)$/) || [])[1]) || 0;
/** The wood-frame templates (data/frame-defs.js), template number order; 'none' = no frame (the board rectangle). */
export const FRAME_OPTIONS = Object.freeze([
  Object.freeze({ id: 'none', label: 'No frame' }),
  ...[...(FRAME_DEFS.templates || [])].sort((a, b) => frameNo(a) - frameNo(b))
    .map((t) => Object.freeze({ id: t.id, label: String(t.name || t.id).replace(/^Template (\d+) - /, 'T$1 ') })),
]);
/** The layer rows: the Anatomy Amount (anatomy.js's declared default / max), ANATOMY_CONTROLS, PLANT_CONTROLS. A row's
 *  params key is its `key`; a state's `layer` object holds the lab's overrides (absent = the app DEFAULT's value). */
export const LAYER_ROWS = Object.freeze([
  Object.freeze({ key: 'anatomyAmount', label: 'Amount', default: ANATOMY_AMOUNT_DEFAULT, min: 0, max: ANATOMY_AMOUNT_MAX, step: 0.05, layer: 'anatomy' }),
  ...ANATOMY_CONTROLS.map((c) => Object.freeze({ ...c, layer: 'anatomy' })),
  ...PLANT_CONTROLS.map((c) => Object.freeze({ ...c, layer: 'plant' })),
]);
const LAYER_BY_KEY = Object.fromEntries(LAYER_ROWS.map((r) => [r.key, r]));
export const isLayerKey = (k) => Object.prototype.hasOwnProperty.call(LAYER_BY_KEY, k);
/** Whether a layer row applies to board params `p` (the app's own rules: anatomy.js controlApplies, plantRowApplies). */
export function layerRowApplies(row, p) {
  if (row.layer === 'anatomy') return !!p && p.anatomy !== 'none' && ANATOMY_OPTIONS.some((t) => t.id === p.anatomy) && controlApplies(row, p);
  return plantRowApplies(row, p);
}
const toBool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
/** A layer value as the board stores it: a toggle row -> boolean, else a number (undefined if it is no number). */
export function layerValue(key, v) {
  const row = LAYER_BY_KEY[key];
  if (!row) return undefined;
  if (row.type === 'toggle') return toBool(v);
  return v === '' || v == null || !Number.isFinite(Number(v)) ? undefined : Number(v);
}

export const DEFAULT_STATE = Object.freeze({
  mode: 'mycelium', tweaks: {}, symmetry: 'none', size: [4, 6], res: 40, view: 'texture',
  ...Object.fromEntries(Object.entries(GLOBALS).map(([k, g]) => [k, g[1]])),
  anatomy: DEFAULT.anatomy ?? 'none', plant: DEFAULT.plant ?? 'none', frame: 'none', layer: {},
});

/** Every mode the lab offers: the app's (dropdown order) then the protos. key = the URL / grid id. */
export function labModes() {
  return [
    ...NoiseList.map((m) => ({ key: m.id, id: m.id, label: m.label, source: 'app' })),
    ...PROTOS.map((p) => ({ key: PROTO_PREFIX + p.id, id: p.id, label: `${p.label} [proto]`, source: 'proto' })),
  ];
}

/** Problems with a proto module's shape ([] = fine): the core/noise mode contract. */
export function protoShapeProblems(m) {
  const out = [];
  if (!m || typeof m !== 'object') return ['not a module object'];
  if (typeof m.id !== 'string' || !/^[a-z][a-zA-Z0-9-]*$/.test(m.id)) out.push('id: a lower-camel / kebab string');
  if (typeof m.label !== 'string' || !m.label) out.push('label: a non-empty string');
  if (!(Number(m.cMultiplier) > 0)) out.push('cMultiplier: a number > 0');
  if (m.nominalRange != null && !(Array.isArray(m.nominalRange) && m.nominalRange.length === 2 && m.nominalRange[0] < m.nominalRange[1])) out.push('nominalRange: [lo, hi] with lo < hi');
  if (!Array.isArray(m.tweaks)) out.push('tweaks: an array (may be empty)');
  else for (const t of m.tweaks) {
    if (!t || typeof t.key !== 'string' || typeof t.label !== 'string' || ![t.default, t.min, t.max, t.step].every(Number.isFinite) || !(t.min <= t.default && t.default <= t.max)) {
      out.push(`tweak ${t && t.key}: { key, label, default, min, max, step } with min <= default <= max`);
    }
  }
  if (typeof m.fn !== 'function' || m.fn.length !== 5) out.push('fn: (su, sv, aspect, params, noiseRefs) => number');
  return out;
}

/** The mode behind a lab key: { key, id, label, source, cMultiplier, nominalRange, tweaks, fn }; null if unknown. A bare
 *  proto id that is no app id also resolves. */
export function modeInfo(key) {
  if (typeof key !== 'string') return null;
  const protoId = key.startsWith(PROTO_PREFIX) ? key.slice(PROTO_PREFIX.length) : (NoiseModes[key] ? null : key);
  if (protoId !== null) {
    const p = PROTOS.find((m) => m.id === protoId);
    if (!p) return null;
    return { key: PROTO_PREFIX + p.id, id: p.id, label: p.label, source: 'proto', cMultiplier: p.cMultiplier,
      nominalRange: p.nominalRange || null, tweaks: p.tweaks || [], fn: p.fn, shared: p.shared || {} };
  }
  const meta = NoiseMetadata[key];
  return { key, id: key, label: NoiseList.find((m) => m.id === key)?.label || key, source: 'app', cMultiplier: meta.cMultiplier,
    // (an app filter's rows: its tweaks, then its Filter Terrain row -- core/noise/filter-terrain.js, as the app draws it)
    nominalRange: meta.nominalRange, tweaks: [...(NoiseTweaks[key] || []), filterTerrainRow(key)], fn: NoiseModes[key],
    shared: NoiseShared[key] || {} };
}

// A filter's own SHARED-SLIDER values (core/noise/index.js FILTER_SHARED_KEYS: a mode module's `export const shared`): the
// app applies them when the user picks the filter, and so does the lab: a state's mode is set with withMode (the URL, the
// mode picker, a `mode` axis), which moves every shared slider still at the old mode's value to the new mode's.
const SHARED_LAB_KEY = { textureStrength: 'strength', scale: 'scale', detailDensity: 'coverage', detailStrength: 'emptyDetail' };
/** The lab values of the shared sliders a mode starts from: the lab defaults, with the mode's declared values (on = false:
 *  the lab defaults alone -- URL shared=0). */
export function sharedBase(mode, on = true) {
  const info = on ? modeInfo(mode) : null, out = {};
  for (const [pk, k] of Object.entries(SHARED_LAB_KEY)) {
    const v = info && info.shared ? info.shared[pk] : undefined;
    out[k] = Number.isFinite(v) ? v : DEFAULT_STATE[k];
  }
  return out;
}
/** `state` with another mode picked: a shared slider still at the old mode's own value takes the new mode's (one the user
 *  moved stays). */
export function withMode(state, mode) {
  const on = state.shared !== false, a = sharedBase(state.mode, on), b = sharedBase(mode, on), s = { ...state, mode };
  for (const k of Object.keys(b)) if (state[k] === a[k]) s[k] = b[k];
  return s;
}

/** A tweak object filled with the mode's schema defaults, then `over` (only the mode's own keys). */
export function tweaksFor(info, over = {}) {
  const t = {};
  for (const s of info.tweaks) t[s.key] = Number.isFinite(Number(over[s.key])) && over[s.key] !== '' && over[s.key] != null ? Number(over[s.key]) : s.default;
  return t;
}

/** Grid size for a board at `res` samples per inch (at least 8 x 8). */
export function gridOf(widthIn, heightIn, res) {
  return { nx: Math.max(8, Math.round(widthIn * res) + 1), nz: Math.max(8, Math.round(heightIn * res) + 1) };
}

let _protoRun = 0; // a proto run's params carry a fresh key: terrainFitRange memoises on the params, never on the fn

/** The params generateHeightmap gets for a lab state: the app DEFAULT + the lab settings (as terrainParams builds them). */
export function buildParams(state, info = modeInfo(state.mode)) {
  if (!info) throw new Error(`filter-lab: unknown mode ${state.mode}`);
  const [widthIn, heightIn] = state.size || DEFAULT_STATE.size;
  const { nx, nz } = gridOf(widthIn, heightIn, state.res || DEFAULT_STATE.res);
  const P = { ...DEFAULT, widthIn, heightIn, noiseType: info.id, filterTweaks: { [info.id]: tweaksFor(info, state.tweaks) },
    symmetry: SYMMETRIES.includes(state.symmetry) ? state.symmetry : 'none' };
  for (const [k, [pk]] of Object.entries(GLOBALS)) if (state[k] != null && Number.isFinite(Number(state[k]))) P[pk] = Number(state[k]);
  if (state.shared !== false && info.shared && typeof info.shared.textureRelief === 'string') P.textureRelief = info.shared.textureRelief;
  if ((state.view || 'texture') === 'texture') { P.shapeFlat = true; P.surfaceHeightIn = 0; }
  // the relief layers: the board's P.anatomy / P.plant + the overridden layer rows; a frame template only when picked
  if (state.anatomy != null) P.anatomy = String(state.anatomy);
  if (state.plant != null) P.plant = String(state.plant);
  for (const [k, v] of Object.entries(state.layer || {})) { const x = layerValue(k, v); if (x !== undefined) P[k] = x; }
  if (state.frame && state.frame !== 'none') P.frame = { templateId: String(state.frame) };
  const edgeMargin = (P.edgeMarginIn > 0) ? Math.min(0.49, P.edgeMarginIn / Math.min(P.widthIn, P.heightIn)) : 0; // rebuild.js terrainParams
  const leafOutline = leafOutlineOf(P); // rebuild.js terrainParams: Follow Frame's outline, only while a plant follows it
  const params = { ...P, nx, nz, edgeMargin, terrainFloorIn: fillFloorIn(P), ...(leafOutline ? { leafOutline } : {}) };
  if (info.source === 'proto') params.labProtoRun = ++_protoRun;
  return params;
}

/**
 * Evaluate a lab state through generateHeightmap. -> { heights (Float32Array, inches, row j = board v, j = 0 the front),
 * raw (Float64Array: the filter's own value at each grid point, what nominalRange describes), nx, nz, widthIn, heightIn,
 * params, info, ms }.
 */
export function evaluate(state) {
  const info = modeInfo(state.mode);
  if (!info) throw new Error(`filter-lab: unknown mode ${state.mode}`);
  const params = buildParams(state, info);
  const { nx, nz } = params, N = nx * nz;
  // the probe: a ring of the last N raw values (the grid's own calls are the last N -- a hills board samples its Terrain Fit
  // reference grid first)
  const ring = new Float64Array(N);
  let count = 0;
  const target = info.fn;
  const probe = function (su, sv, aspect, mp, refs) { const v = target(su, sv, aspect, mp, refs); ring[count % N] = v; count++; return v; };
  const id = info.id;
  const hadFn = Object.prototype.hasOwnProperty.call(NoiseModes, id), prevFn = NoiseModes[id];
  const hadMeta = Object.prototype.hasOwnProperty.call(NoiseMetadata, id), prevMeta = NoiseMetadata[id];
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  let out;
  try {
    NoiseModes[id] = probe;
    NoiseMetadata[id] = { cMultiplier: info.cMultiplier, nominalRange: info.nominalRange };
    out = generateHeightmap(params, { mask: null });
  } finally {
    if (hadFn) NoiseModes[id] = prevFn; else delete NoiseModes[id];
    if (hadMeta) NoiseMetadata[id] = prevMeta; else delete NoiseMetadata[id];
  }
  const ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
  let raw = null;
  if (count >= N) { raw = new Float64Array(N); for (let k = 0; k < N; k++) raw[k] = ring[(count - N + k) % N]; }
  return { heights: out.heights, raw, nx, nz, widthIn: params.widthIn, heightIn: params.heightIn, params, info, ms };
}

/** min / max / the 0.5 and 99.5 percentiles (the measure core/noise files declare nominalRange from) of an array. */
export function rangeStats(a) {
  if (!a || !a.length) return null;
  const s = Float64Array.from(a).sort();
  const at = (q) => s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
  return { min: s[0], max: s[s.length - 1], p005: at(0.005), p995: at(0.995), mean: s.reduce((x, y) => x + y, 0) / s.length };
}

/** Histogram counts of `a` over [lo, hi] in `bins` bins. */
export function histogram(a, lo, hi, bins = 60) {
  const c = new Uint32Array(bins);
  const span = hi - lo || 1;
  for (let k = 0; k < a.length; k++) { const b = Math.floor((a[k] - lo) / span * bins); c[Math.min(bins - 1, Math.max(0, b))]++; }
  return c;
}

// wood tint: low = the deeper grain colour, high = the light face
const WOOD_LO = [150, 104, 62], WOOD_HI = [236, 200, 152];

/**
 * Hillshade of a heightmap, wood tinted, as RGBA (Uint8ClampedArray, nx x nz, canvas row 0 = the BACK, j = nz - 1: the
 * app's top view, core/render-topview.js). `exag` multiplies the heights (1 = the real relief); light from the back-left.
 */
export function shade(heights, nx, nz, widthIn, heightIn, exag = 1) {
  const dx = widthIn / (nx - 1), dz = heightIn / (nz - 1);
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < heights.length; k++) { const h = heights[k]; if (h < lo) lo = h; if (h > hi) hi = h; }
  const span = hi - lo || 1;
  // light: azimuth from the back-left (canvas up-left), 40 degrees up
  const alt = 40 * Math.PI / 180, az = 135 * Math.PI / 180; // az measured from +x (right) toward +v (the back)
  const L = [Math.cos(alt) * Math.cos(az), Math.cos(alt) * Math.sin(az), Math.sin(alt)];
  const px = new Uint8ClampedArray(nx * nz * 4);
  const H = (i, j) => heights[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const gx = (H(i + 1, j) - H(i - 1, j)) / (2 * dx) * exag;
      const gv = (H(i, j + 1) - H(i, j - 1)) / (2 * dz) * exag;
      const inv = 1 / Math.sqrt(gx * gx + gv * gv + 1);
      const lam = Math.max(0, (-gx * L[0] - gv * L[1] + L[2]) * inv);
      const t = (heights[j * nx + i] - lo) / span;
      const lit = 0.28 + 0.9 * lam;
      const o = ((nz - 1 - j) * nx + i) * 4;
      for (let c = 0; c < 3; c++) px[o + c] = (WOOD_LO[c] + (WOOD_HI[c] - WOOD_LO[c]) * (0.35 + 0.65 * t)) * lit;
      px[o + 3] = 255;
    }
  }
  return px;
}

// ── URL state ────────────────────────────────────────────────────────────────
// mode, view, sym, size=WxH, res, exag, cell, ref, the GLOBALS keys, t.<tweak>=v, vary=key:a,b,c, vary2=key:a,b, seeds=1,2,
// anatomy, plant, frame, L.<layer row key>=v, wrap=<columns> (a one-axis grid wrapped into rows). An axis value '*' = every
// declared value of that key (axisValues).

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

/** Parse a "key:a,b,c" / "key=a,b,c" axis -> { key, values } (numbers where they parse); null if empty. */
export function parseAxis(s) {
  if (!s) return null;
  const m = String(s).match(/^\s*([A-Za-z0-9_]+)\s*[:=]\s*(.+)$/);
  if (!m) return null;
  const values = m[2].split(',').map((x) => x.trim()).filter(Boolean).map((x) => (num(x) !== undefined ? Number(x) : x));
  return values.length ? { key: m[1], values } : null;
}

/** URLSearchParams (or a query string) -> a lab state + its view options. */
export function stateFromQuery(q) {
  const p = q instanceof URLSearchParams ? q : new URLSearchParams(q || '');
  const st = { ...DEFAULT_STATE, tweaks: {} };
  if (p.get('shared') === '0') st.shared = false;
  if (p.get('mode')) Object.assign(st, withMode(st, p.get('mode')));
  if (VIEWS.includes(p.get('view'))) st.view = p.get('view');
  if (SYMMETRIES.includes(p.get('sym'))) st.symmetry = p.get('sym');
  const sz = (p.get('size') || '').match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
  if (sz) st.size = [Number(sz[1]), Number(sz[2])];
  if (num(p.get('res')) > 0) st.res = num(p.get('res'));
  for (const k of Object.keys(GLOBALS)) if (num(p.get(k)) !== undefined) st[k] = num(p.get(k));
  for (const [k, v] of p) if (k.startsWith('t.') && num(v) !== undefined) st.tweaks[k.slice(2)] = num(v);
  if (p.get('anatomy')) st.anatomy = p.get('anatomy');
  if (p.get('plant')) st.plant = p.get('plant');
  if (p.get('frame')) st.frame = p.get('frame');
  st.layer = {};
  for (const [k, v] of p) if (k.startsWith('L.') && layerValue(k.slice(2), v) !== undefined) st.layer[k.slice(2)] = layerValue(k.slice(2), v);
  const wrap = num(p.get('wrap')) > 0 ? Math.round(num(p.get('wrap'))) : 0;
  const view = {
    exag: num(p.get('exag')) > 0 ? num(p.get('exag')) : 1,
    cell: num(p.get('cell')) > 0 ? num(p.get('cell')) : 220,
    ref: p.get('ref') || '',
    vary: parseAxis(p.get('vary')),
    vary2: parseAxis(p.get('vary2')),
    seeds: (p.get('seeds') || '').split(',').map(num).filter((x) => x !== undefined),
    ...(wrap ? { wrap } : {}),
  };
  return { state: st, view };
}

/** A lab state + view options -> a query string (defaults left out, so links stay short). */
export function queryFromState(st, view = {}) {
  const p = new URLSearchParams();
  p.set('mode', st.mode);
  if (st.view !== DEFAULT_STATE.view) p.set('view', st.view);
  if (st.symmetry !== 'none') p.set('sym', st.symmetry);
  p.set('size', `${st.size[0]}x${st.size[1]}`);
  if (st.res !== DEFAULT_STATE.res) p.set('res', String(st.res));
  if (st.shared === false) p.set('shared', '0');
  const base = { ...DEFAULT_STATE, ...sharedBase(st.mode, st.shared !== false) }; // (a shared slider is written when it is not the mode's own value)
  for (const k of Object.keys(GLOBALS)) if (st[k] !== base[k]) p.set(k, String(st[k]));
  for (const [k, v] of Object.entries(st.tweaks || {})) p.set(`t.${k}`, String(v));
  if (st.anatomy && st.anatomy !== DEFAULT_STATE.anatomy) p.set('anatomy', st.anatomy);
  if (st.plant && st.plant !== DEFAULT_STATE.plant) p.set('plant', st.plant);
  if (st.frame && st.frame !== 'none') p.set('frame', st.frame);
  for (const [k, v] of Object.entries(st.layer || {})) p.set(`L.${k}`, String(v));
  if (view.wrap) p.set('wrap', String(view.wrap));
  if (view.exag && view.exag !== 1) p.set('exag', String(view.exag));
  if (view.cell && view.cell !== 220) p.set('cell', String(view.cell));
  if (view.vary) p.set('vary', `${view.vary.key}:${view.vary.values.join(',')}`);
  if (view.vary2) p.set('vary2', `${view.vary2.key}:${view.vary2.values.join(',')}`);
  if (view.seeds && view.seeds.length) p.set('seeds', view.seeds.join(','));
  if (view.ref && !view.ref.startsWith('data:')) p.set('ref', view.ref);
  return p.toString();
}

/** A state with one axis value applied: a GLOBALS key, 'symmetry' / 'sym', 'view', 'mode', 'res', 'anatomy', 'plant',
 *  'frame', a layer row key (LAYER_ROWS: plantAmount, plantFollowHillsAmount, anatomyRibs, ...), or else a tweak key. */
export function withAxis(st, key, value) {
  const s = { ...st, tweaks: { ...st.tweaks }, layer: { ...(st.layer || {}) } };
  if (key in GLOBALS || key === 'res') s[key] = Number(value);
  else if (key === 'symmetry' || key === 'sym') s.symmetry = String(value);
  else if (key === 'view') s.view = String(value);
  else if (key === 'mode') Object.assign(s, withMode(s, String(value)));
  else if (key === 'anatomy' || key === 'plant' || key === 'frame') s[key] = String(value);
  else if (isLayerKey(key)) s.layer[key] = layerValue(key, value);
  else s.tweaks[key] = Number(value);
  return s;
}

/** Every declared value of an axis key (an axis written `key=*`): mode = every app filter (core/noise NoiseList), anatomy /
 *  plant = their pickers' ids, frame = every frame template (not 'none'), symmetry / view; null for any other key. */
export function axisValues(key) {
  if (key === 'mode') return NoiseList.map((m) => m.id);
  if (key === 'anatomy') return ANATOMY_OPTIONS.map((t) => t.id);
  if (key === 'plant') return PLANT_OPTIONS.map((t) => t.id);
  if (key === 'frame') return FRAME_OPTIONS.filter((t) => t.id !== 'none').map((t) => t.id);
  if (key === 'symmetry' || key === 'sym') return [...SYMMETRIES];
  if (key === 'view') return [...VIEWS];
  return null;
}

/** A grid cell's label for one axis value: the declared label for mode / anatomy / plant / frame, else key=value. */
export function axisLabel(key, value) {
  const find = (list) => (list.find((t) => t.id === String(value)) || {}).label;
  const named = key === 'mode' ? modeInfo(String(value))?.label : key === 'anatomy' ? find(ANATOMY_OPTIONS)
    : key === 'plant' ? find(PLANT_OPTIONS) : key === 'frame' ? find(FRAME_OPTIONS) : null;
  return named || `${key}=${value}`;
}

const expandAxis = (a) => (a && a.values.length === 1 && a.values[0] === '*' && axisValues(a.key) ? { key: a.key, values: axisValues(a.key) } : a);

/** The grid's cells: [{ row, col, state, label }] from vary (columns), vary2 (rows) and seeds (rows, or columns alone). */
//  An axis 'key=*' expands to axisValues(key). view.wrap = N: a grid with one axis only lays its cells N to a row.
export function gridCells(st, view) {
  let cols = expandAxis(view.vary), rows = expandAxis(view.vary2);
  const seedAxis = view.seeds && view.seeds.length ? { key: 'seed', values: view.seeds } : null;
  if (seedAxis) { if (!cols) cols = seedAxis; else if (!rows) rows = seedAxis; }
  const C = cols ? cols.values : [null], R = rows ? rows.values : [null];
  const cells = [];
  R.forEach((rv, r) => C.forEach((cv, c) => {
    let s = st; const lab = [];
    if (rows) { s = withAxis(s, rows.key, rv); lab.push(axisLabel(rows.key, rv)); }
    if (cols) { s = withAxis(s, cols.key, cv); lab.push(axisLabel(cols.key, cv)); }
    cells.push({ row: r, col: c, state: s, label: lab.join('  ') });
  }));
  const wrap = view.wrap > 0 && cols && !rows && C.length > view.wrap ? view.wrap : 0;
  if (wrap) {
    cells.forEach((cell, k) => { cell.row = Math.floor(k / wrap); cell.col = k % wrap; });
    return { cells, nRows: Math.ceil(C.length / wrap), nCols: wrap, isGrid: true };
  }
  return { cells, nRows: R.length, nCols: C.length, isGrid: !!(cols || rows) };
}
