/**
 * main/plot-trace-widget.js -- the Plot's TRACING WIDGET (Fred 2026-12-31: "plot should have the option to upload a vector or a
 * raster, and then we could have a tracing widget"; the mockup he approved: .evidence/plot-trace/mockup.png). A PICTURE picked in
 * '+ Add feature' > Plot (main/plot-controller.js openPlotImport) opens this window over the app: the picture, the traced
 * shapes, and the controls core/plot/trace-pens.js TRACE_CONTROLS declares (Colour / Black & white, Pens, Black from, Drop small
 * specks, Smooth the edges, Soften the picture first), then one row per colour found ("Pens to draw": the paper colour starts
 * unticked). "Add to board" resolves with the kept colours' SVG, which the controller hands to the ordinary-SVG import (one pen per
 * colour, outline + fill, holes empty, fitted to the board); Cancel / the close button / Escape resolve with null (nothing added).
 * The picture itself is never stored in the project.
 *
 * Built on the app's own dialog classes (cad-modal-overlay / -window / -header / -body / -footer, as main/stl-library-sheet.js)
 * and controls (cad-label, cad-slider-row, cad-stepper, relief-toggle); its own layout: layout-app.css .plot-trace-*. A desktop
 * shows the picture and the traced shapes side by side; at 600 px or less the window is the whole viewport and a Picture / Traced
 * switch picks the one preview. Every trace runs behind the 'plotTrace' loading card (core/loading-signal.js): the card paints
 * before the work. A slider traces on release (its number box on its own 'change').
 */
import { UI_LABELS } from '../core/frame-labels.js';
import { TRACE_CONTROLS, TRACE_DEFAULTS, TRACE_WORK, traceParam, workScale, tracePens, traceReady, keptSvg } from '../core/plot/trace-pens.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { uiIconEl } from '../core/icons.js';

/** The pictures the Plot import takes beside an SVG: the picker's `accept`, and the extensions of a file whose type is blank. */
export const PLOT_PICTURE = Object.freeze({ accept: 'image/*', ext: Object.freeze(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']) });
/** `file` is a picture to trace (not an SVG: that is a vector, read as it is). */
export function isPictureFile(file) {
  const name = String((file && file.name) || '').toLowerCase(), type = String((file && file.type) || '').toLowerCase();
  if (type.includes('svg') || name.endsWith('.svg')) return false;
  return type.startsWith('image/') || PLOT_PICTURE.ext.some((e) => name.endsWith(`.${e}`));
}
/** The widget's ids: the overlay, its two buttons, and the prefix of every control (a slider: + 'Slider'). */
export const PLOT_TRACE_IDS = Object.freeze({ overlay: 'plotTraceOverlay', add: 'plotTraceAdd', cancel: 'plotTraceCancel', control: 'plotTrace_' });

/** The picture a Plot KEEPS for "Re-trace" (Fred 2027-01-01: "I'd like to be able to modify the traced image"): at most
 *  TRACE_WORK.maxPx on its long side, as a data URL -- WebP, or JPEG where the browser cannot write WebP -- so a saved board stays small. */
export const PLOT_KEEP = Object.freeze({ maxPx: TRACE_WORK.maxPx, types: Object.freeze(['image/webp', 'image/jpeg']), quality: 0.85 });
function keptPicture(img, nw, nh) {
  const k = Math.min(1, PLOT_KEEP.maxPx / Math.max(nw, nh)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(nw * k)); cv.height = Math.max(1, Math.round(nh * k));
  const g = cv.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  for (const type of PLOT_KEEP.types) { const u = cv.toDataURL(type, PLOT_KEEP.quality); if (u.startsWith(`data:${type}`)) return u; }
  return cv.toDataURL();
}
/** A picture (a file, or the data URL a Plot kept) -> its pixels at the WORK size on white (a transparent PNG's paper), a URL
 *  to show it, and the picture to keep: { width, height, data, scale, url, keep, release() }. */
async function decodePicture(file) {
  const kept = typeof file === 'string', url = kept ? file : URL.createObjectURL(file);
  const free = () => { if (!kept) URL.revokeObjectURL(url); };
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('this picture cannot be opened')); img.src = url; });
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (!(nw > 0 && nh > 0)) throw new Error('this picture has no size');
    const scale = workScale(nw, nh), w = Math.max(1, Math.round(nw * scale)), h = Math.max(1, Math.round(nh * scale));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    return { width: w, height: h, data: g.getImageData(0, 0, w, h).data, scale, url, keep: kept ? file : keptPicture(img, nw, nh), release: free };
  } catch (e) {
    free();
    throw e;
  }
}
/** Where the widget gets a picture's pixels (tests put their own `decode` here: no canvas in the test DOM). */
export const pictureSource = { decode: decodePicture };

const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  for (const c of kids) if (c) e.appendChild(c);
  return e;
};
const TOUCH = 'min-height:var(--touch-target-min, 0px);';
let _open = null; // the one widget up: { close }

/**
 * Open the widget on picture `file` (a file; or, for Re-trace, the data URL a Plot kept). Resolves on "Add to board" with
 * { svg, pens, trace } (svg: the kept colours' shapes; pens: their hex colours; trace: { picture, params, off } -- the picture to
 * keep, the settings used and the colours left out: what `start` takes to open it again as it was), or null when it is closed
 * without adding. Rejects when the picture cannot be read (nothing shown). `start`: { params, off, name }.
 */
export async function openPlotTrace(file, start = null) {
  if (_open) _open.close();
  const pic = await withLoadingStage('plotTrace', () => pictureSource.decode(file));
  const S = { p: { ...TRACE_DEFAULTS }, off: new Set(), touched: false, view: 'traced', res: null, run: 0 };
  if (start && start.params) for (const c of TRACE_CONTROLS) if (start.params[c.key] !== undefined) S.p[c.key] = traceParam(c.key, start.params[c.key]);
  let startOff = start && Array.isArray(start.off) ? start.off : null; // the colours left out last time: the first trace's ticks
  let done = null, closed = false;
  const result = new Promise((resolve) => { done = resolve; });

  // ── the window ──
  const title = `${UI_LABELS.plotTraceTitle} · ${(start && start.name) || file.name || ''}`;
  const overlay = el('div', { class: 'cad-modal-overlay plot-trace-overlay', id: PLOT_TRACE_IDS.overlay, style: 'display:flex;' });
  const closeBtn = el('button', { type: 'button', class: 'cad-btn cad-btn-secondary plot-trace-close', 'aria-label': 'Close', title: 'Close' }, [uiIconEl('close')]);
  const tab = (v, key) => el('button', { type: 'button', class: 'relief-toggle-btn', 'data-plot-trace-view': v, text: UI_LABELS[key], style: TOUCH });
  const tabs = el('div', { class: 'relief-toggle plot-trace-tabs' }, [tab('picture', 'plotTracePicture'), tab('traced', 'plotTraceTraced')]);
  const view = (v, key, kid) => el('div', { class: 'plot-trace-view', 'data-plot-trace-pane': v }, [
    el('div', { class: 'plot-trace-view-title', text: UI_LABELS[key] }), el('div', { class: 'plot-trace-canvas' }, [kid])]);
  const picPane = view('picture', 'plotTracePicture', el('img', { src: pic.url, alt: UI_LABELS.plotTracePicture }));
  const tracedPane = view('traced', 'plotTraceTraced', null);
  const side = el('div', { class: 'plot-trace-side' });
  const sum = el('span', { class: 'plot-trace-sum' });
  const cancelBtn = el('button', { type: 'button', class: 'cad-btn', id: PLOT_TRACE_IDS.cancel, text: UI_LABELS.plotTraceCancel });
  const addBtn = el('button', { type: 'button', class: 'cad-btn cad-btn-primary', id: PLOT_TRACE_IDS.add, text: UI_LABELS.plotTraceAdd });
  overlay.appendChild(el('div', { class: 'cad-modal-window plot-trace-window', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('div', { class: 'cad-modal-header plot-trace-header' }, [el('span', { text: title }), closeBtn]),
    el('div', { class: 'cad-modal-body plot-trace-body' }, [el('div', { class: 'plot-trace-views' }, [tabs, picPane, tracedPane]), side]),
    el('div', { class: 'cad-modal-footer plot-trace-footer' }, [sum, cancelBtn, addBtn]),
  ]));

  const kept = () => (S.res ? S.res.palette.filter((e) => !S.off.has(e.hex)) : []);
  const outSvg = () => (S.res ? keptSvg(S.res.svg, S.off) : '');

  function finish(value) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    pic.release();
    if (_open && _open.close === close) _open = null;
    done(value);
  }
  function close() { finish(null); }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }

  /** Trace the picture with the controls as they stand, behind the loading card; then show it. */
  async function trace() {
    const run = ++S.run;
    const res = await withLoadingStage('plotTrace', async () => { await traceReady(S.p); return tracePens({ width: pic.width, height: pic.height, data: Uint8ClampedArray.from(pic.data) }, S.p, { scale: pic.scale }); });
    if (closed || run !== S.run) return;
    // the paper starts unticked; the ticks are the user's once touched, while the colours stay the same
    const same = S.res && S.res.palette.length === res.palette.length && S.res.palette.every((e, i) => e.hex === res.palette[i].hex);
    if (!S.touched || !same) { S.off = new Set(res.paper ? [res.paper] : []); S.touched = false; }
    if (startOff) { S.off = new Set(startOff); S.touched = true; startOff = null; }
    S.res = res;
    render();
  }
  function setParam(key, value) {
    const v = traceParam(key, value);
    if (v === S.p[key]) { renderControls(); return; }
    S.p = { ...S.p, [key]: v };
    renderControls();
    trace().catch((e) => console.warn('[plot] the picture did not trace:', e));
  }

  function renderControls() {
    const rows = [];
    for (const c of TRACE_CONTROLS) {
      if (c.when && !c.when(S.p)) continue;
      const id = `${PLOT_TRACE_IDS.control}${c.key}`, lab = el('label', { class: 'cad-label', text: UI_LABELS[c.label] });
      if (c.kind === 'choice') {
        rows.push(el('div', { 'data-plot-trace-row': c.key }, [lab, el('div', { class: 'relief-toggle', id, style: 'margin-bottom:8px;' }, c.options.map(([value, key]) => {
          const on = S.p[c.key] === value;
          const b = el('button', { type: 'button', class: `relief-toggle-btn${on ? ' active' : ''}`, 'data-plot-trace-choice': `${c.key}:${value}`, 'aria-pressed': String(on), text: UI_LABELS[key], style: TOUCH });
          b.addEventListener('click', () => setParam(c.key, value));
          return b;
        }))]));
        continue;
      }
      const a = { min: String(c.min), max: String(c.max), step: String(c.step) };
      const s = el('input', { type: 'range', id: `${id}Slider`, class: 'cad-slider', 'aria-label': UI_LABELS[c.label], ...a });
      const n = el('input', { type: 'number', id, 'aria-label': UI_LABELS[c.label], ...a });
      s.value = String(S.p[c.key]); n.value = String(S.p[c.key]);
      s.addEventListener('input', () => { n.value = s.value; });
      s.addEventListener('change', () => setParam(c.key, s.value));
      n.addEventListener('change', () => setParam(c.key, n.value));
      rows.push(el('div', { 'data-plot-trace-row': c.key }, [lab, el('div', { class: 'cad-slider-row', style: 'margin-bottom:8px;' }, [s, el('div', { class: 'cad-stepper', style: 'width:66px;' }, [n])])]));
    }
    const palette = S.res ? S.res.palette : [];
    rows.push(el('div', { class: 'brick-row-head', 'data-plot-trace-pens-head': '', text: `${UI_LABELS.plotTracePensHead} · ${kept().length} of ${palette.length}` }));
    rows.push(el('div', { class: 'plot-trace-pens' }, palette.map((e) => {
      const on = !S.off.has(e.hex), cb = el('input', { type: 'checkbox', 'data-plot-trace-pen': e.hex, 'aria-label': e.hex });
      cb.checked = on;
      cb.addEventListener('change', () => { S.touched = true; if (cb.checked) S.off.delete(e.hex); else S.off.add(e.hex); render(); });
      return el('label', { class: `plot-trace-pen${on ? '' : ' off'}` }, [cb, el('span', { class: 'plot-trace-swatch', style: `background:${e.hex};` }),
        el('span', { class: 'plot-trace-pen-name', text: S.res.paper === e.hex ? `${e.hex} · ${UI_LABELS.plotTracePaper}` : e.hex }),
        el('span', { class: 'plot-trace-pen-share', text: `${Math.round(e.share)} %` })]);
    })));
    rows.push(el('div', { class: 'photo-layer-note', text: S.p.mode === 'line' ? UI_LABELS.plotTraceLineNote : UI_LABELS.plotTraceNote }));
    side.replaceChildren(...rows);
  }
  function render() {
    renderControls();
    const box = tracedPane.querySelector('.plot-trace-canvas'), svg = outSvg();
    box.innerHTML = svg; // core/plot/trace-pens.js shapesSvg's markup: paths of numbers
    const root = box.querySelector('svg');
    if (root) { root.removeAttribute('width'); root.removeAttribute('height'); root.setAttribute('preserveAspectRatio', 'xMidYMid meet'); }
    // the pens sit on the paper they were found on while it is skipped (a white pen on dark paper shows); nothing skipped: the pane's own ground
    box.style.background = S.res && S.res.paper && S.off.has(S.res.paper) ? S.res.paper : '';
    for (const v of [picPane, tracedPane]) v.classList.toggle('shown', v.dataset.plotTracePane === S.view);
    for (const b of tabs.children) { const on = b.dataset.plotTraceView === S.view; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    const n = kept().length, shapes = (svg.match(/<path\b/g) || []).length;
    sum.textContent = `${n} layer${n === 1 ? '' : 's'} · ${shapes} shape${shapes === 1 ? '' : 's'}`;
    addBtn.disabled = !n;
  }

  for (const b of tabs.children) b.addEventListener('click', () => { S.view = b.dataset.plotTraceView; render(); });
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  addBtn.addEventListener('click', () => { if (kept().length) finish({ svg: outSvg(), pens: kept().map((e) => e.hex), trace: { picture: pic.keep, params: { ...S.p }, off: [...S.off] } }); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  _open = { close };
  render();
  try { await trace(); } catch (e) { finish(null); throw e; }
  return result;
}
