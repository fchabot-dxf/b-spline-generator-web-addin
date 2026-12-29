// Filter Lab page (dev tool). Every number it shows comes from lab-core.js evaluate() = the app's generateHeightmap.
// The canvas on screen IS the export: Export PNG and grid.mjs save exactly what is drawn.
// window.__lab (grid.mjs drives it): ready (Promise), render() -> Promise, png() -> data URL, setRef(url) -> Promise,
// tiles({ grey }) -> [{ label, png }] (each cell of the last render alone), grey(url) -> Promise<greyscale PNG data URL>.
import * as lab from './lab-core.js';
import { PROTOS } from './protos/index.js';

const $ = (id) => document.getElementById(id);
const out = $('out');
let { state, view } = lab.stateFromQuery(location.search);
let refImg = null;
let lastStats = null;
let lastResults = null; // the last render's cells (tiles() exports them one by one)

// ── controls ──────────────────────────────────────────────────────────────────
function sliderRow(host, { key, label, min, max, step, value, desc }, onChange) {
  const row = document.createElement('label');
  row.className = 'row';
  if (desc) row.title = desc;
  row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><input type="number" min="${min}" max="${max}" step="${step}">`;
  const [rng, numb] = row.querySelectorAll('input');
  rng.value = value; numb.value = value;
  rng.dataset.key = key;
  rng.addEventListener('input', () => { numb.value = rng.value; onChange(Number(rng.value)); });
  numb.addEventListener('change', () => { rng.value = numb.value; onChange(Number(numb.value)); });
  host.appendChild(row);
}

function buildModeSelect() {
  const sel = $('mode');
  sel.innerHTML = '';
  const groups = { app: 'App modes (core/noise)', proto: 'Prototypes (tools/filter-lab/protos)' };
  for (const [src, name] of Object.entries(groups)) {
    const og = document.createElement('optgroup'); og.label = name;
    for (const m of lab.labModes().filter((x) => x.source === src)) {
      const o = document.createElement('option'); o.value = m.key; o.textContent = m.label; og.appendChild(o);
    }
    sel.appendChild(og);
  }
  const info = lab.modeInfo(state.mode);
  if (info) state.mode = info.key;
  sel.value = state.mode;
}

function buildGlobals() {
  const host = $('globals'); host.innerHTML = '';
  for (const [k, [, , min, max, step]] of Object.entries(lab.GLOBALS)) {
    sliderRow(host, { key: k, label: k, min, max, step, value: state[k] }, (v) => { state[k] = v; schedule(); });
  }
}

function buildTweaks() {
  const host = $('tweaks'); host.innerHTML = '';
  const info = lab.modeInfo(state.mode);
  $('protoWarn').textContent = '';
  if (!info) { $('protoWarn').textContent = `unknown mode ${state.mode}`; return; }
  if (info.source === 'proto') {
    const probs = lab.protoShapeProblems(PROTOS.find((m) => m.id === info.id));
    if (probs.length) $('protoWarn').textContent = 'Proto shape:\n' + probs.join('\n');
  }
  if (!info.tweaks.length) { host.innerHTML = '<div class="hint">This mode has no tweaks.</div>'; return; }
  const t = lab.tweaksFor(info, state.tweaks);
  for (const s of info.tweaks) {
    // a 'symmetryFree' row (core/noise/tweaks-ui.js: a checkbox in the app) is a 0 / 1 slider here
    const row = s.type === 'symmetryFree' ? { ...s, min: 0, max: 1, step: 1, value: t[s.key] === true || t[s.key] === 1 ? 1 : 0 } : { ...s, value: t[s.key] };
    sliderRow(host, row, (v) => { state.tweaks[s.key] = v; schedule(); });
  }
}

// the relief layers: the pickers' options and rows come from lab-core (= the engine's declared tables)
function fillSelect(sel, options, value) {
  sel.innerHTML = '';
  for (const t of options) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.label; sel.appendChild(o); }
  sel.value = options.some((t) => t.id === value) ? value : options[0].id;
}

function buildLayerPickers() {
  fillSelect($('anatomy'), lab.ANATOMY_OPTIONS, state.anatomy);
  fillSelect($('plant'), lab.PLANT_OPTIONS, state.plant);
  fillSelect($('frame'), lab.FRAME_OPTIONS, state.frame);
}

/** The layer rows that apply to the picked Anatomy / Plant (the app's own rules), at the state's value or the app default. */
function buildLayers() {
  const host = $('layers'); host.innerHTML = '';
  const P = lab.buildParams(state);
  let group = null;
  for (const row of lab.LAYER_ROWS) {
    if (!lab.layerRowApplies(row, P)) continue;
    if (row.layer !== group) {
      group = row.layer;
      const h = document.createElement('div'); h.className = 'hint'; h.style.margin = '8px 0 2px';
      h.textContent = group === 'anatomy' ? `Anatomy: ${lab.axisLabel('anatomy', state.anatomy)}` : `Plant: ${lab.axisLabel('plant', state.plant)}`;
      host.appendChild(h);
    }
    const value = P[row.key] ?? row.default;
    if (row.type === 'toggle') {
      const el = document.createElement('label'); el.className = 'row'; if (row.desc) el.title = row.desc;
      el.innerHTML = `<span>${row.label}</span><input type="checkbox" style="justify-self:start;min-height:28px">`;
      const cb = el.querySelector('input'); cb.checked = value === true;
      cb.addEventListener('change', () => { state.layer[row.key] = cb.checked; buildLayers(); schedule(); });
      host.appendChild(el);
    } else {
      sliderRow(host, { ...row, value }, (v) => { state.layer[row.key] = v; schedule(); });
    }
  }
}

function syncInputs() {
  $('view').value = state.view; $('sym').value = state.symmetry;
  $('size').value = `${state.size[0]}x${state.size[1]}`; $('res').value = state.res;
  $('exag').value = view.exag; $('exagOut').textContent = view.exag;
  $('vary').value = view.vary ? `${view.vary.key}=${view.vary.values.join(',')}` : '';
  $('vary2').value = view.vary2 ? `${view.vary2.key}=${view.vary2.values.join(',')}` : '';
  $('seeds').value = (view.seeds || []).join(','); $('cell').value = view.cell; $('wrap').value = view.wrap || 0;
}

function wire() {
  $('mode').addEventListener('change', () => { state = lab.withMode(state, $('mode').value); state.tweaks = {}; buildGlobals(); buildTweaks(); schedule(); });
  $('view').addEventListener('change', () => { state.view = $('view').value; schedule(); });
  $('sym').addEventListener('change', () => { state.symmetry = $('sym').value; schedule(); });
  $('size').addEventListener('change', () => {
    const m = $('size').value.match(/^\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*$/);
    if (m) { state.size = [Number(m[1]), Number(m[2])]; schedule(); }
  });
  $('res').addEventListener('change', () => { const v = Number($('res').value); if (v > 0) { state.res = v; schedule(); } });
  $('exag').addEventListener('input', () => { view.exag = Number($('exag').value); $('exagOut').textContent = view.exag; schedule(); });
  $('vary').addEventListener('change', () => { view.vary = lab.parseAxis($('vary').value); schedule(); });
  $('vary2').addEventListener('change', () => { view.vary2 = lab.parseAxis($('vary2').value); schedule(); });
  $('seeds').addEventListener('change', () => { view.seeds = $('seeds').value.split(',').map((x) => x.trim()).filter(Boolean).map(Number).filter(Number.isFinite); schedule(); });
  $('cell').addEventListener('change', () => { const v = Number($('cell').value); if (v > 0) { view.cell = v; schedule(); } });
  $('wrap').addEventListener('change', () => { const v = Math.round(Number($('wrap').value)); if (v > 0) view.wrap = v; else delete view.wrap; schedule(); });
  for (const k of ['anatomy', 'plant', 'frame']) $(k).addEventListener('change', () => { state[k] = $(k).value; buildLayers(); schedule(); });
  $('render').addEventListener('click', () => render());
  $('png').addEventListener('click', () => {
    const a = document.createElement('a'); a.href = out.toDataURL('image/png'); a.download = `filter-lab-${lab.modeInfo(state.mode)?.id || 'x'}.png`; a.click();
  });
  $('link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); setStatus('Link copied.'); } catch { setStatus(location.href); } });
  $('reset').addEventListener('click', () => { state.tweaks = {}; buildTweaks(); schedule(); });
  $('refClear').addEventListener('click', () => { refImg = null; view.ref = ''; schedule(); });
  $('refFile').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) readFile(f); });
  const drop = $('main'), dz = $('drop');
  for (const el of [drop, dz]) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
    el.addEventListener('dragleave', () => dz.classList.remove('over'));
    el.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) readFile(f); });
  }
}

function readFile(f) {
  const r = new FileReader();
  r.onload = () => setRef(String(r.result)).then(() => schedule());
  r.readAsDataURL(f);
}

function setRef(url) {
  return new Promise((resolve) => {
    if (!url) { refImg = null; resolve(false); return; }
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) img.crossOrigin = 'anonymous';
    img.onload = () => { refImg = img; view.ref = url; resolve(true); };
    img.onerror = () => { setStatus(`could not load the reference photo ${url.slice(0, 80)}`); resolve(false); };
    img.src = url;
  });
}

// ── rendering ─────────────────────────────────────────────────────────────────
const setStatus = (t) => { $('status').textContent = t; };
let timer = null;
function schedule() { clearTimeout(timer); timer = setTimeout(() => render(), 120); }

function cellCanvas(r) {
  const c = document.createElement('canvas'); c.width = r.nx; c.height = r.nz;
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(r.nx, r.nz);
  id.data.set(lab.shade(r.heights, r.nx, r.nz, r.widthIn, r.heightIn, view.exag));
  ctx.putImageData(id, 0, 0);
  return c;
}

const fmt = (x) => (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 1 ? x.toFixed(3) : x.toFixed(4));

function heightRange(h) { let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }

function drawHistogram(ctx, x, y, w, h, r) {
  const info = r.info, nr = info.nominalRange;
  ctx.fillStyle = '#15171a'; ctx.fillRect(x, y, w, h);
  if (!r.raw) { ctx.fillStyle = '#ccc'; ctx.fillText('no raw values', x + 8, y + 16); return null; }
  const st = lab.rangeStats(r.raw);
  let lo = st.min, hi = st.max;
  if (nr) { lo = Math.min(lo, nr[0]); hi = Math.max(hi, nr[1]); }
  const pad = (hi - lo) * 0.04 || 0.01; lo -= pad; hi += pad;
  const bins = lab.histogram(r.raw, lo, hi, 64), mx = Math.max(...bins);
  const X = (v) => x + (v - lo) / (hi - lo) * w;
  if (nr) { ctx.fillStyle = 'rgba(224,169,92,0.18)'; ctx.fillRect(X(nr[0]), y, X(nr[1]) - X(nr[0]), h - 14); }
  ctx.fillStyle = '#8fb3d9';
  const bw = w / bins.length;
  bins.forEach((c, k) => { const bh = (c / mx) * (h - 18); ctx.fillRect(x + k * bw, y + h - 14 - bh, Math.max(1, bw - 1), bh); });
  for (const [v, col] of [[st.p005, '#fff'], [st.p995, '#fff']]) { ctx.fillStyle = col; ctx.fillRect(X(v), y, 1, h - 14); }
  ctx.fillStyle = '#9aa0a6'; ctx.font = '10px system-ui'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(fmt(lo), x + 2, y + h - 3); const t = fmt(hi); ctx.fillText(t, x + w - ctx.measureText(t).width - 2, y + h - 3);
  return st;
}

function titleOf(st, grid) {
  const info = lab.modeInfo(st.mode);
  const varied = new Set((grid ? [view.vary, view.vary2, view.seeds && view.seeds.length ? { key: 'seed' } : null] : []).filter(Boolean).map((a) => (a.key === 'sym' ? 'symmetry' : a.key)));
  const parts = [
    ['mode', `${info ? info.label : st.mode}${info && info.source === 'proto' ? ' [proto]' : ''}`],
    ['view', st.view === 'hills' ? 'full terrain' : 'texture only'],
    ['size', `${st.size[0]}x${st.size[1]} in`],
    ['seed', `seed ${st.seed}`], ['symmetry', `sym ${st.symmetry}`], ['scale', `scale ${st.scale}`],
    ['strength', `strength ${st.strength}`], ['mapZoom', `zoom ${st.mapZoom}`],
  ];
  if (st.coverage !== lab.DEFAULT_STATE.coverage) parts.push(['coverage', `coverage ${st.coverage}`]);
  for (const k of ['anatomy', 'plant', 'frame']) if (st[k] && st[k] !== 'none') parts.push([k, lab.axisLabel(k, st[k])]);
  for (const [k, v] of Object.entries(st.layer || {})) parts.push([k, `${k} ${v}`]);
  if (view.exag !== 1) parts.push(['exag', `relief x${view.exag}`]);
  return parts.filter(([k]) => !varied.has(k)).map(([, t]) => t).join('  ·  ');
}

async function render() {
  clearTimeout(timer);
  const qs = lab.queryFromState(state, view);
  history.replaceState(null, '', `${location.pathname}?${qs}`);
  setStatus('rendering...');
  await new Promise((r) => setTimeout(r, 0));
  try {
    const grid = lab.gridCells(state, view);
    const results = grid.cells.map((c) => ({ ...c, r: lab.evaluate(c.state) }));
    draw(grid, results);
    lastResults = results;
    const ms = results.reduce((a, c) => a + c.r.ms, 0);
    const r0 = results[0].r;
    setStatus(`${results.length} cell(s), ${r0.nx}x${r0.nz} samples each, ${ms.toFixed(0)} ms`);
  } catch (e) {
    setStatus(`error: ${e.message}`); console.error(e); throw e;
  }
}

function draw(grid, results) {
  const [w, h] = state.size;
  const single = !grid.isGrid;
  const cellW = single ? Math.max(view.cell, 380) : view.cell;
  const cellH = Math.round(cellW * h / w);
  const gap = 10, titleH = 26, labelH = single ? 0 : 30;
  const refW = refImg ? Math.round(cellH * refImg.naturalWidth / refImg.naturalHeight) : 0;
  const statsW = single ? 300 : 0;
  const title = titleOf(state, grid.isGrid);
  const meas = document.createElement('canvas').getContext('2d'); meas.font = '600 13px system-ui';
  const W = Math.max(gap + (refW ? refW + gap : 0) + grid.nCols * (cellW + gap) + (statsW ? statsW + gap : 0), Math.ceil(meas.measureText(title).width) + 2 * gap);
  const H = titleH + gap + grid.nRows * (cellH + labelH + gap);
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#1d1f22'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e0a95c'; ctx.font = '600 13px system-ui'; ctx.textBaseline = 'middle';
  ctx.fillText(title, gap, titleH / 2 + 4);
  const x0 = gap + (refW ? refW + gap : 0);
  if (refImg) {
    ctx.drawImage(refImg, gap, titleH + gap + labelH, refW, cellH);
    ctx.fillStyle = '#9aa0a6'; ctx.font = '11px system-ui';
    if (labelH) ctx.fillText('reference', gap, titleH + gap + labelH / 2);
  }
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  for (const c of results) {
    const x = x0 + c.col * (cellW + gap), y = titleH + gap + c.row * (cellH + labelH + gap);
    if (labelH) {
      const st = c.r.raw ? lab.rangeStats(c.r.raw) : null;
      ctx.fillStyle = '#e6e6e6'; ctx.font = '600 12px system-ui'; ctx.textBaseline = 'middle';
      ctx.fillText(c.label, x, y + 8);
      if (st) { ctx.fillStyle = '#9aa0a6'; ctx.font = '10px system-ui'; ctx.fillText(`raw ${fmt(st.p005)}..${fmt(st.p995)}`, x, y + 22); }
    }
    ctx.drawImage(cellCanvas(c.r), x, y + labelH, cellW, cellH);
  }
  lastStats = null;
  if (single) {
    const r = results[0].r, x = x0 + cellW + gap, y = titleH + gap;
    ctx.fillStyle = '#e6e6e6'; ctx.font = '600 12px system-ui'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('Raw filter value (what nominalRange describes)', x, y + 12);
    const st = drawHistogram(ctx, x, y + 20, statsW, 130, r);
    lastStats = st;
    const nr = r.info.nominalRange;
    const [hlo, hhi] = heightRange(r.heights);
    const lines = [
      st && `min ${fmt(st.min)}   max ${fmt(st.max)}   mean ${fmt(st.mean)}`,
      st && `p0.5 ${fmt(st.p005)}   p99.5 ${fmt(st.p995)}`,
      `nominalRange ${nr ? `[${nr[0]}, ${nr[1]}]` : '(none declared)'}`,
      st && nr && (st.p005 < nr[0] - 1e-9 || st.p995 > nr[1] + 1e-9) ? 'percentiles fall OUTSIDE nominalRange' : st && nr ? 'percentiles inside nominalRange' : '',
      `heights ${fmt(hlo)} .. ${fmt(hhi)} in  (carveZ ${r.params.carveZ})`,
      `grid ${r.nx} x ${r.nz}  (${state.res}/in)  ·  ${r.ms.toFixed(0)} ms`,
      '', 'bars: histogram  ·  band: nominalRange', 'white lines: p0.5 / p99.5',
    ].filter((l) => l !== null && l !== false);
    ctx.font = '12px system-ui'; ctx.fillStyle = '#cfd3d7';
    lines.forEach((l, k) => { ctx.fillStyle = /OUTSIDE/.test(l) ? '#ff8a65' : '#cfd3d7'; ctx.fillText(l, x, y + 170 + k * 17); });
  }
}

// ── tiles for grid.mjs --score (each cell alone, the size it is drawn at; optionally greyscale) ─────────────────────
function toGrey(ctx, w, h) {
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  for (let k = 0; k < d.length; k += 4) { const y = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]; d[k] = d[k + 1] = d[k + 2] = y; }
  ctx.putImageData(id, 0, 0);
}

function tiles({ grey = false } = {}) {
  if (!lastResults) return [];
  const [w, h] = state.size;
  const cellW = lastResults.length === 1 ? Math.max(view.cell, 380) : view.cell, cellH = Math.round(cellW * h / w);
  return lastResults.map((c) => {
    const cv = document.createElement('canvas'); cv.width = cellW; cv.height = cellH;
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cellCanvas(c.r), 0, 0, cellW, cellH);
    if (grey) toGrey(ctx, cellW, cellH);
    return { label: c.label || lab.axisLabel('mode', c.state.mode), png: cv.toDataURL('image/png') };
  });
}

/** An image URL -> its greyscale PNG data URL (null if it does not load). */
function grey(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0); toGrey(ctx, cv.width, cv.height);
      resolve(cv.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ── boot ──────────────────────────────────────────────────────────────────────
let readyResolve;
const ready = new Promise((r) => { readyResolve = r; });
window.__lab = {
  ready,
  render: () => render(),
  png: () => out.toDataURL('image/png'),
  setRef: async (url) => { const ok = await setRef(url); return ok; },
  tiles: (o) => tiles(o),
  grey: (url) => grey(url),
  get state() { return JSON.parse(JSON.stringify({ state, view: { ...view, ref: view.ref && view.ref.slice(0, 64) } })); },
  get stats() { return lastStats; },
};

(async () => {
  buildModeSelect(); buildLayerPickers(); buildLayers(); buildGlobals(); buildTweaks(); syncInputs(); wire();
  if (view.ref) await setRef(view.ref);
  try { await render(); } catch { /* shown in the status line */ }
  readyResolve(true);
})();
