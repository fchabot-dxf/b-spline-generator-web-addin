/**
 * main/plot-trace-widget.js -- the Plot's TRACING WIDGET (Fred 2026-12-31: "plot should have the option to upload a vector or a
 * raster, and then we could have a tracing widget"; the mockup he approved: .evidence/plot-trace/mockup.png). A PICTURE picked in
 * '+ Add feature' > Plot (main/plot-controller.js openPlotImport) opens this window over the app: the picture, the traced
 * shapes, and the controls core/plot/trace-pens.js TRACE_CONTROLS declares (Colour / Black & white, Pens, Black from, Drop small
 * specks, Smooth the edges, Soften the picture first), then one row per colour found ("Pens to draw": the paper colour starts
 * unticked). "Add to board" resolves with the kept colours' SVG, which the controller hands to the ordinary-SVG import (one pen per
 * colour, outline + fill, holes empty, fitted to the board); Cancel / the close button / Escape resolve with null (nothing added).
 * MERGE (Fred 2027-01-02, "drag colors to merge them", as in Pen Plotter): a colour's round swatch dragged onto another row makes
 * the two one layer, in the colour dropped on; "Separate" takes it apart. A merge is a rule (core/plot/trace-merge.js) put on every
 * trace again, so the settings above stay free to change, and Re-trace opens with it. A TAP on the swatch picks another colour for
 * it, the pen really used (Fred 2027-01-02): `inks`, a rule too. The Traced view draws each line at its width.
 * DELETE (same day): a row's cross gives the colour's area to the closest colours left (`drops`, a rule too); tapped under the list, it is back.
 * TWO STEPS (Fred 2027-01-02, "separation of concerns", "sort of like rest machining"): FILLS, the ticked colours; then SHADING over the
 * whole picture (Off, Stippling: core/plot/trace-dots.js, Ben-Day: trace-benday.js, Cross-hatching: trace-lines.js, the others: trace-organic.js), which adds only what the fills left out. An unticked
 * colour is bare wood to it; the paper colour stays bare. Its pens are My pens, else the picture's colours.
 *
 * Built on the app's own dialog classes (cad-modal-overlay / -window / -header / -body / -footer, as main/stl-library-sheet.js)
 * and controls (cad-label, cad-slider-row, cad-stepper, relief-toggle); its own layout: layout-app.css .plot-trace-*. A desktop
 * shows the picture and the traced shapes side by side; at 600 px or less the window is the whole viewport and a Picture / Traced
 * switch picks the one preview. Every trace runs behind the 'plotTrace' loading card (core/loading-signal.js): the card paints
 * before the work. A slider traces on release (its number box on its own 'change').
 */
import { UI_LABELS } from '../core/frame-labels.js';
import { TRACE_CONTROLS, TRACE_DEFAULTS, TRACE_WORK, traceParam, penList, workScale, tracePens, traceReady, keptSvg, keptBox, colourHex } from '../core/plot/trace-pens.js';
import { mergeColours, separateColours, cleanMerges, cleanDrops, matchInks } from '../core/plot/trace-merge.js';
import { traceLines, lineGap } from '../core/plot/trace-lines.js';
import { traceRounds, roundsGap, traceStrokes, strokesGap, traceBlotches, blotchesGap, traceVeins, veinsGap } from '../core/plot/trace-organic.js';
import { marksOf, markCount, markLines, marksD } from '../core/plot/marks.js';
import { traceBenday, bendayGap } from '../core/plot/trace-benday.js';
import { SHADE_WAYS, shadeWay, traceDots, DOT_GAP, dotGap } from '../core/plot/trace-dots.js';
import { myPens, setMyPens } from './my-pens.js';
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
/** An icon (core/icons.js) and its words, for a button, a label or a heading. */
const said = (icon, text) => [uiIconEl(icon), el('span', { text })];
/** What makes each way of toning, and a pen's own spacing where it has one (stippling: one for all its pens). */
const TONE = Object.freeze({
  dots: { make: traceDots }, benday: { make: traceBenday, gap: bendayGap }, rounds: { make: traceRounds, gap: roundsGap, size: 'plotTraceRoundGap' },
  lines: { make: traceLines, gap: lineGap, size: 'plotTraceLineGap' }, strokes: { make: traceStrokes, gap: strokesGap, size: 'plotTraceStrokeGap' },
  blotches: { make: traceBlotches, gap: blotchesGap, size: 'plotTracePatch' }, veins: { make: traceVeins, gap: veinsGap, size: 'plotTracePatch' },
}); // `size`: what its slider sets (none: the dot spacing)
const TOUCH = 'min-height:var(--touch-target-min, 0px);';
let _open = null; // the one widget up: { close }

/**
 * Open the widget on picture `file` (a file; or, for Re-trace, the data URL a Plot kept). Resolves on "Add to board" with
 * { svg, pens, width, height, dots, trace } (svg: the kept colours' shapes; pens: their hex colours; width x height: the svg's px; dots: null, or the dots, [{ hex, mm, points: [x, y, ...] px }]; trace: { picture, params, off, merges, drops, inks } -- the
 * picture to keep, the settings used, the colours left out, the ones merged and the pen colours chosen (traced hex -> hex): what `start` takes to open it again as it was), or null when it is closed
 * without adding. Rejects when the picture cannot be read (nothing shown). `start`: { params, off, merges, drops, inks, own (the pens it was traced with), name }.
 * `fit(box, width, height)`: the mm a traced pixel is on the board (tracePens), for the line width.
 */
const FIT_DRIFT = 0.03; // the drawing's size on the board changed by more than this (a colour ticked): traced again for the line width
export async function openPlotTrace(file, start = null, fit = null) {
  if (_open) _open.close();
  const pic = await withLoadingStage('plotTrace', () => pictureSource.decode(file));
  const S = { p: { ...TRACE_DEFAULTS }, off: new Set(), touched: false, view: 'traced', res: null, run: 0, merges: cleanMerges(start && start.merges), drops: cleanDrops(start && start.drops), inks: { ...(start && start.inks) },
    dots: { pens: null, gap: 0, ...(start && start.dots), how: shadeWay(start && start.dots) }, dotted: null, dotKey: '' };
  if (!myPens().length && start && penList(start.own).length) setMyPens(start.own); // a board traced on another device brings its pens
  const inkOf = (hex) => S.inks[hex] || hex;
  if (start && start.params) for (const c of TRACE_CONTROLS) if (start.params[c.key] !== undefined) S.p[c.key] = traceParam(c.key, start.params[c.key]);
  let startOff = start && Array.isArray(start.off) ? start.off : null; // the colours left out last time: the first trace's ticks
  let done = null, closed = false;
  const result = new Promise((resolve) => { done = resolve; });

  // ── the window ──
  const title = `${UI_LABELS.plotTraceTitle} · ${(start && start.name) || file.name || ''}`;
  const overlay = el('div', { class: 'cad-modal-overlay plot-trace-overlay', id: PLOT_TRACE_IDS.overlay, style: 'display:flex;' });
  const closeBtn = el('button', { type: 'button', class: 'cad-btn cad-btn-secondary plot-trace-close', 'aria-label': 'Close', title: 'Close' }, [uiIconEl('close')]);
  const tab = (v, key) => el('button', { type: 'button', class: 'relief-toggle-btn', 'data-plot-trace-view': v, style: TOUCH }, said(`trace-${v}`, UI_LABELS[key]));
  const tabs = el('div', { class: 'relief-toggle plot-trace-tabs' }, [tab('picture', 'plotTracePicture'), tab('traced', 'plotTraceTraced')]);
  const view = (v, key, kid) => el('div', { class: 'plot-trace-view', 'data-plot-trace-pane': v }, [
    el('div', { class: 'plot-trace-view-title' }, said(`trace-${v}`, UI_LABELS[key])), el('div', { class: 'plot-trace-canvas' }, [kid])]);
  const picPane = view('picture', 'plotTracePicture', el('img', { src: pic.url, alt: UI_LABELS.plotTracePicture }));
  const tracedPane = view('traced', 'plotTraceTraced', null);
  const side = el('div', { class: 'plot-trace-side' });
  const sum = el('span', { class: 'plot-trace-sum' });
  const cancelBtn = el('button', { type: 'button', class: 'cad-btn', id: PLOT_TRACE_IDS.cancel }, said('close', UI_LABELS.plotTraceCancel));
  const addBtn = el('button', { type: 'button', class: 'cad-btn cad-btn-primary', id: PLOT_TRACE_IDS.add }, said('trace-done', UI_LABELS.plotTraceAdd));
  overlay.appendChild(el('div', { class: 'cad-modal-window plot-trace-window', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('div', { class: 'cad-modal-header plot-trace-header' }, [el('span', { text: title }), closeBtn]),
    el('div', { class: 'cad-modal-body plot-trace-body' }, [el('div', { class: 'plot-trace-views' }, [tabs, picPane, tracedPane]), side]),
    el('div', { class: 'cad-modal-footer plot-trace-footer' }, [sum, cancelBtn, addBtn]),
  ]));

  const kept = () => (S.res ? S.res.palette.filter((e) => !S.off.has(e.hex)) : []);
  const canDot = () => !!(S.res && S.res.grid && S.res.mmPerPx > 0);
  const outSvg = () => (S.res ? keptSvg(S.res.svg, S.off) : '');
  const shading = () => canDot() && S.dots.how !== 'off';
  /** The colours nothing is drawn on: the ones not filled; with shading on, only the paper when it is not filled. */
  const bare = () => new Set(shading() ? [...S.off].filter((h) => h === S.res.paper) : S.off);
  /** The pens that may be dotted with: My pens, or while there are none the picture's colours at the line width. */
  const dotOwn = () => (myPens().length ? myPens() : penList(S.res.palette.map((e) => ({ hex: inkOf(e.hex), mm: e.mm || S.p.tip }))));
  /** What the dots are worked out from ('' = no dots): the same again, nothing to do. */
  const dotState = () => (shading() ? JSON.stringify([S.run, kept().map((e) => [e.hex, inkOf(e.hex)]), dotOwn(), S.dots]) : '');
  const dotsReady = () => S.dotKey === dotState();
  /** Work the dots out again when something they come from changed, behind the loading card; then show them. */
  async function redot() {
    const key = dotState();
    if (key === S.dotKey) return;
    if (!key) { S.dotKey = ''; S.dotted = null; render(); return; }
    const { labels, hexes, picture } = S.res.grid, none = bare();
    const under = hexes.map((h) => (none.has(h) ? undefined : S.off.has(h) ? null : inkOf(h))), own = dotOwn();
    const chosen = S.dots.pens && own.some((q) => S.dots.pens.includes(q.hex)) ? S.dots.pens : null;
    const made = await withLoadingStage('plotTrace', async () => TONE[S.dots.how].make({ picture, labels, under, own, chosen, gapMm: S.dots.gap, mmPerPx: S.res.mmPerPx }));
    if (closed || key !== dotState()) return;
    S.dotKey = key; S.dotted = made;
    render();
  }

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
  async function trace(keepTicks = false) {
    const run = ++S.run;
    const off = startOff || (S.touched && S.res ? [...bare()] : null);
    const res = await withLoadingStage('plotTrace', async () => { await traceReady(S.p); return tracePens({ width: pic.width, height: pic.height, data: Uint8ClampedArray.from(pic.data) }, S.p, { scale: pic.scale, merges: S.merges, drops: S.drops, fit, off, own: myPens() }); });
    if (closed || run !== S.run) return;
    // the paper starts unticked; the ticks are the user's once touched, while the colours stay the same
    const same = S.res && S.res.palette.length === res.palette.length && S.res.palette.every((e, i) => e.hex === res.palette[i].hex);
    if (!keepTicks && (!S.touched || !same)) { S.off = new Set(res.paper ? [res.paper] : []); S.touched = false; }
    if (startOff) { S.off = new Set(startOff); S.touched = true; startOff = null; }
    S.res = res;
    S.inks = matchInks(S.inks, [...res.palette.map((e) => e.hex), ...res.drops]);
    render();
  }
  const again = (keepTicks) => trace(keepTicks).catch((e) => console.warn('[plot] the picture did not trace:', e));
  /** A colour ticked or not: the drawing may now be another size on the board, so its line another width in the picture. */
  function ticked() {
    S.touched = true;
    resized();
  }
  function resized() {
    render();
    const box = S.res && S.res.mmPerPx > 0 && keptBox(S.res.palette, bare());
    if (box && Math.abs(fit(box, pic.width, pic.height) / S.res.mmPerPx - 1) > FIT_DRIFT) again(true);
  }
  /** The merges this trace shows, changed by `change`; the ones it could not show are kept for when their colours come back. */
  function setMerges(change) {
    S.merges = cleanMerges([...change(S.res.merges), ...S.res.lost]);
    S.touched = true;
    again(true);
  }
  /** The deleted colours, changed by `change`, as setMerges. */
  function setDrops(change) {
    S.drops = cleanDrops([...change(S.res.drops), ...S.res.lostDrops]);
    S.touched = true;
    again(true);
  }
  /** The colours deleted: a tap brings one back. */
  function droppedRow() {
    return el('div', { class: 'plot-trace-mine plot-trace-dropped', 'data-plot-trace-dropped': '' }, [...said('trace-undrop', UI_LABELS.plotTraceDropped), ...S.res.drops.map((hex) => {
      const b = el('button', { type: 'button', class: 'plot-trace-mine-pen', 'data-plot-trace-undrop': hex, title: UI_LABELS.plotTraceUndrop, 'aria-label': `${UI_LABELS.plotTraceUndrop} ${inkOf(hex)}` }, [el('i', { style: `background:${inkOf(hex)};` })]);
      b.addEventListener('click', () => setDrops((d) => d.filter((h) => h !== hex)));
      return b;
    })]);
  }
  /** The user's own pens (main/my-pens.js): a tap changes one, its cross removes it, "Add a pen" adds one. */
  function myPensRow() {
    const pens = myPens(), put = (next) => { setMyPens(next); S.touched = false; renderControls(); again(); };
    const picker = (value, label, set, kids) => {
      const input = el('input', { type: 'color', class: 'plot-trace-ink', 'aria-label': label, tabindex: '-1' });
      input.value = value;
      input.addEventListener('change', () => set(input.value));
      const b = el('button', { type: 'button', class: 'plot-trace-mine-pen', title: label, 'aria-label': label }, [...kids, input]);
      b.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
      return b;
    };
    const tip = TRACE_CONTROLS.find((c) => c.key === 'tip'), alter = (i, to) => put(pens.map((q, k) => (k === i ? { ...q, ...to } : q)));
    const chips = pens.map(({ hex, mm }, i) => {
      const x = el('button', { type: 'button', class: 'plot-trace-mine-x', title: UI_LABELS.plotTraceMineRemove, 'aria-label': `${UI_LABELS.plotTraceMineRemove} ${hex}`, 'data-plot-trace-mine-remove': hex }, [uiIconEl('close')]);
      x.addEventListener('click', () => put(pens.filter((q) => q.hex !== hex)));
      const wide = el('input', { type: 'number', class: 'plot-trace-mine-mm', min: String(tip.min), max: String(tip.max), step: String(tip.step), title: UI_LABELS.plotTraceTip, 'aria-label': `${UI_LABELS.plotTraceTip} ${hex}`, 'data-plot-trace-mine-mm': hex });
      wide.value = String(mm);
      wide.addEventListener('change', () => alter(i, { mm: Number(wide.value) }));
      return el('span', { class: 'plot-trace-mine-chip', 'data-plot-trace-mine': hex }, [picker(hex, hex, (v) => alter(i, { hex: v }), [el('i', { style: `background:${hex};` })]), wide, el('span', { text: 'mm' }), x]);
    });
    const add = picker('#808080', UI_LABELS.plotTraceMineAdd, (v) => put([...pens, { hex: v, mm: pens.length ? pens[pens.length - 1].mm : S.p.tip }]), said('trace-add', UI_LABELS.plotTraceMineAdd));
    add.classList.add('add'); add.setAttribute('data-plot-trace-mine-add', '');
    return el('div', { 'data-plot-trace-mine-list': '' }, [el('div', { class: 'plot-trace-mine' }, [...chips, add]),
      el('div', { class: 'photo-layer-note', text: pens.length ? UI_LABELS.plotTraceMineNote : UI_LABELS.plotTraceMineNone })]);
  }
  /** A tap on `swatch`: the colour picker for colour `hex` (its own colour picked again: as traced). */
  function tapToRecolour(swatch, hex) {
    const pick = el('input', { type: 'color', class: 'plot-trace-ink', 'data-plot-trace-ink': hex, 'aria-label': `${UI_LABELS.plotPenColour} ${hex}`, tabindex: '-1' });
    pick.value = inkOf(hex);
    pick.addEventListener('change', () => { if (pick.value === hex) delete S.inks[hex]; else S.inks[hex] = pick.value; render(); });
    swatch.appendChild(pick);
    return pick;
  }
  /** Drag `swatch` (colour `hex`) onto another colour's row: merged into it. */
  function dragToMerge(swatch, hex) {
    swatch.addEventListener('pointerdown', (down) => {
      if (down.button) return;
      down.preventDefault();
      swatch._dragged = false;
      swatch.setPointerCapture?.(down.pointerId);
      const ghost = el('span', { class: 'plot-trace-ghost', style: `background:${inkOf(hex)};` });
      let over = null;
      const move = (e) => {
        if (e.pointerId !== down.pointerId) return;
        if (!ghost.parentNode) { if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return; swatch._dragged = true; overlay.appendChild(ghost); }
        ghost.style.left = `${e.clientX}px`; ghost.style.top = `${e.clientY}px`;
        const b = side.getBoundingClientRect(); // near the list's end: it scrolls
        if (e.clientY > b.bottom - 24) side.scrollTop += 8; else if (e.clientY < b.top + 24) side.scrollTop -= 8;
        const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-plot-trace-colour]');
        over?.classList.remove('drop');
        over = row && row.dataset.plotTraceColour !== hex ? row : null;
        over?.classList.add('drop');
      };
      const stop = (e) => {
        if (e.pointerId !== down.pointerId) return;
        for (const [t, f] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]) window.removeEventListener(t, f, true);
        ghost.remove();
        over?.classList.remove('drop');
        if (over && e.type === 'pointerup') { const into = over.dataset.plotTraceColour; setMerges((m) => mergeColours(m, hex, into)); }
      };
      for (const [t, f] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]) window.addEventListener(t, f, true);
    });
  }
  /** Step 2, the shading: off, dots or lines; its pens (a tap takes one in or out) and their spacing. */
  function shadeRows() {
    const head = [el('div', { class: 'brick-row-head', 'data-plot-trace-shade-head': '' }, said('plot-tone', `2 · ${UI_LABELS.plotTraceTone}`)), shadeWays()];
    return shading() ? [...head, ...dotRows()] : head;
  }
  function shadeWays() {
    return el('div', { class: 'relief-toggle plot-trace-ways', role: 'group', 'aria-label': UI_LABELS.plotTraceTone, style: 'margin-bottom:8px;' }, SHADE_WAYS.map((v) => {
      const b = el('button', { type: 'button', class: `relief-toggle-btn${v.id === S.dots.how ? ' active' : ''}`, 'data-plot-trace-way': v.id, 'aria-pressed': String(v.id === S.dots.how), style: TOUCH }, said(v.icon, UI_LABELS[v.label]));
      b.addEventListener('click', () => { if (v.id !== S.dots.how) { S.dots = { ...S.dots, how: v.id, gap: 0 }; resized(); } }); // (each way has its own spacing)
      return b;
    }));
  }
  function dotRows() {
    const made = S.dotted || { used: [], pens: [] }, used = S.dots.pens || made.used, own = dotOwn(), n = new Map(made.pens.map((q) => [q.hex, markCount({ ...q, dots: q.points })]));
    const widths = [...new Set(own.map((q) => q.mm))].sort((a, b) => b - a); // two widths: a group each, two blacks look the same
    const chip = ({ hex, mm }) => {
      const on = used.includes(hex), b = el('button', { type: 'button', class: `plot-trace-dot-pen${on ? ' on' : ''}`, 'data-plot-trace-dot-pen': hex, 'aria-pressed': String(on), 'aria-label': `${hex} · ${mm} mm`, title: `${hex} · ${mm} mm` },
        [el('i', { style: `background:${hex};` }), on && n.has(hex) ? el('span', { text: n.get(hex).toLocaleString('en-US') }) : null]);
      b.addEventListener('click', () => { const next = own.map((q) => q.hex).filter((h) => (h === hex ? !on : used.includes(h))); if (next.length) { S.dots = { ...S.dots, pens: next }; render(); } });
      return b;
    };
    const chips = widths.flatMap((mm) => [widths.length > 1 ? el('div', { class: 'plot-trace-dot-width', 'data-plot-trace-dot-width': String(mm), text: `${mm} mm` }) : null, ...own.filter((q) => q.mm === mm).map(chip)]);
    const { gap: gapOf, size = 'plotTraceDotGap' } = TONE[S.dots.how];
    const auto = S.dots.pens ? el('button', { type: 'button', class: 'plot-trace-mine-pen add', 'data-plot-trace-dot-auto': '' }, said('trace-auto', UI_LABELS.plotTraceDotAuto)) : null;
    if (auto) auto.addEventListener('click', () => { S.dots = { ...S.dots, pens: null }; render(); });
    const a = { min: String(DOT_GAP.min), max: String(DOT_GAP.max), step: String(DOT_GAP.step), 'aria-label': UI_LABELS[size] }, id = `${PLOT_TRACE_IDS.control}dotGap`;
    const s = el('input', { type: 'range', id: `${id}Slider`, class: 'cad-slider', ...a }), box = el('input', { type: 'number', id, ...a });
    s.value = box.value = String(S.dots.gap || (gapOf ? gapOf(0, { mm: Math.min(...own.filter((q) => used.includes(q.hex)).map((q) => q.mm), DOT_GAP.max) }) : made.gapMm || dotGap(0, own)));
    const set = (v) => { if (Number(v) > 0) S.dots = { ...S.dots, gap: dotGap(Number(v), own) }; render(); };
    s.addEventListener('input', () => { box.value = s.value; });
    s.addEventListener('change', () => set(s.value));
    box.addEventListener('change', () => set(box.value));
    return [el('label', { class: 'cad-label', 'data-plot-trace-dots-head': '' }, said('trace-mine', UI_LABELS.plotTraceDotsHead)), el('div', { class: 'plot-trace-mine' }, [...chips, auto]),
      el('label', { class: 'cad-label' }, said('trace-spacing', UI_LABELS[size])), el('div', { class: 'cad-slider-row', style: 'margin-bottom:8px;' }, [s, el('div', { class: 'cad-stepper', style: 'width:66px;' }, [box])]),
      el('div', { class: 'photo-layer-note', text: UI_LABELS.plotTraceDotNote })];
  }
  function setParam(key, value) {
    const v = traceParam(key, value);
    if (v === S.p[key]) { renderControls(); return; }
    S.p = { ...S.p, [key]: v };
    renderControls();
    again();
  }

  function renderControls() {
    const rows = [];
    for (const c of TRACE_CONTROLS) {
      if (c.when && !c.when(S.p)) continue;
      const id = `${PLOT_TRACE_IDS.control}${c.key}`, lab = c.icon ? el('label', { class: 'cad-label' }, said(c.icon, UI_LABELS[c.label])) : el('label', { class: 'cad-label', text: UI_LABELS[c.label] });
      if (c.kind === 'choice') {
        rows.push(el('div', { 'data-plot-trace-row': c.key }, [lab, el('div', { class: 'relief-toggle', id, style: 'margin-bottom:8px;' }, c.options.map(([value, key, icon]) => {
          const on = S.p[c.key] === value;
          const b = el('button', { type: 'button', class: `relief-toggle-btn${on ? ' active' : ''}`, 'data-plot-trace-choice': `${c.key}:${value}`, 'aria-pressed': String(on), style: TOUCH }, said(icon, UI_LABELS[key]));
          b.addEventListener('click', () => setParam(c.key, value));
          return b;
        }))]));
        if (c.key === 'from' && S.p.from === 'mine') rows.push(myPensRow());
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
    const palette = S.res ? S.res.palette : [], canMerge = S.p.mode === 'colour' && palette.length > 1;
    rows.push(el('div', { class: 'brick-row-head', 'data-plot-trace-pens-head': '' }, said(S.p.mode === 'line' ? 'trace-line' : 'plot-fill', `${canDot() ? `1 · ${UI_LABELS.plotTraceFills}` : UI_LABELS.plotTracePensHead} · ${kept().length} of ${palette.length}`)));
    rows.push(el('div', { class: 'plot-trace-pens' }, palette.map((e) => {
      const on = !S.off.has(e.hex), cb = el('input', { type: 'checkbox', 'data-plot-trace-pen': e.hex, 'aria-label': e.hex });
      cb.checked = on;
      cb.addEventListener('change', () => { if (cb.checked) S.off.delete(e.hex); else S.off.add(e.hex); ticked(); });
      const many = (e.members || []).length > 1, swatch = el('span', { class: `plot-trace-swatch${canMerge ? ' drag' : ''}`, title: canMerge ? UI_LABELS.plotTraceMergeHint : null }, [el('i', { style: `background:${inkOf(e.hex)};` })]);
      const pick = tapToRecolour(swatch, e.hex);
      if (canMerge) dragToMerge(swatch, e.hex);
      swatch.addEventListener('click', (ev) => { // a tap on the swatch: its colour, never the row's tick; the end of a drag: nothing
        if (ev.target === pick) { ev.stopPropagation(); return; }
        ev.preventDefault();
        if (!swatch._dragged) pick.click();
      });
      const row = el('label', { class: `plot-trace-pen${on ? '' : ' off'}` }, [cb, swatch,
        el('span', { class: 'plot-trace-pen-name', text: `${inkOf(e.hex)}${S.res.paper === e.hex ? ` · ${UI_LABELS.plotTracePaper}` : ''}${S.p.mode === 'colour' && S.p.from === 'mine' && e.mm ? ` · ${e.mm} mm` : ''}${many ? ` · ${e.members.length} ${UI_LABELS.plotTraceMerged}` : ''}` }),
        el('span', { class: 'plot-trace-pen-share', text: `${Math.round(e.share)} %` })]);
      const sep = many ? el('button', { type: 'button', class: 'cad-btn plot-trace-separate', 'data-plot-trace-separate': e.hex }, said('trace-separate', UI_LABELS.plotTraceSeparate)) : null;
      if (sep) sep.addEventListener('click', () => setMerges((m) => separateColours(m, e.hex)));
      const drop = canMerge && e.hex !== S.res.paper && palette.filter((q) => q.hex !== S.res.paper).length > 1 // (the last colour stays)
        ? el('button', { type: 'button', class: 'plot-trace-mine-x plot-trace-drop', 'data-plot-trace-drop': e.hex, title: UI_LABELS.plotTraceDrop, 'aria-label': `${UI_LABELS.plotTraceDrop} ${inkOf(e.hex)}` }, [uiIconEl('row-delete')]) : null;
      if (drop) drop.addEventListener('click', () => setDrops((d) => [...d, e.hex]));
      return el('div', { class: 'plot-trace-pen-row', 'data-plot-trace-colour': e.hex }, [row, sep, drop]);
    })));
    if (S.res && S.res.drops.length) rows.push(droppedRow());
    if (canMerge) rows.push(el('div', { class: 'photo-layer-note', 'data-plot-trace-merge-hint': '', text: UI_LABELS.plotTraceMergeHint }));
    if (canDot()) rows.push(...shadeRows());
    rows.push(el('div', { class: 'photo-layer-note', text: S.p.mode === 'line' ? UI_LABELS.plotTraceLineNote : UI_LABELS.plotTraceNote }));
    side.replaceChildren(...rows);
  }
  function render() {
    renderControls();
    const box = tracedPane.querySelector('.plot-trace-canvas'), svg = outSvg();
    box.innerHTML = svg; // core/plot/trace-pens.js shapesSvg's markup: paths of numbers
    const root = box.querySelector('svg');
    if (root) { root.removeAttribute('width'); root.removeAttribute('height'); root.setAttribute('preserveAspectRatio', 'xMidYMid meet'); }
    const traced = root ? [...root.querySelectorAll('path')].map((path) => ({ path, hex: colourHex(path.getAttribute('fill')) || colourHex(path.getAttribute('stroke')) })) : [];
    // in the pen colours chosen
    if (root) for (const q of root.querySelectorAll('path')) for (const k of ['fill', 'stroke']) { const c = colourHex(q.getAttribute(k)); if (c && S.inks[c]) q.setAttribute(k, S.inks[c]); }
    // every line at the width it will be drawn with, so the view is what lands on the board
    const mm = new Map(S.res ? S.res.palette.map((e) => [e.hex, e.mm]) : []), px = S.res && S.res.mmPerPx;
    if (root && px > 0) for (const { path: q, hex } of traced) {
      const wide = (mm.get(hex) || S.p.tip) / px;
      if (q.getAttribute('fill') !== 'none') q.setAttribute('stroke', q.getAttribute('fill'));
      q.setAttribute('stroke-width', wide.toFixed(2)); q.setAttribute('stroke-linejoin', 'round'); q.setAttribute('stroke-linecap', 'round');
    }
    if (root && px > 0 && dotsReady() && S.dotted) for (const q of S.dotted.pens) { // one path a pen: a round cap is the dot
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const d = marksD(markLines({ ...q, dots: q.points }), (v) => v.toFixed(1));
      for (const [k, v] of Object.entries({ d, fill: 'none', stroke: q.hex, 'stroke-width': (q.mm / px).toFixed(2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-plot-trace-dots': q.hex })) path.setAttribute(k, v);
      root.appendChild(path);
    }
    // the pens sit on the paper they were found on while it is skipped (a white pen on dark paper shows); nothing skipped: the pane's own ground
    // (dots are mixed with the light board between them: then that shows)
    box.style.background = shading() ? '#ffffff' : S.res && S.res.paper && S.off.has(S.res.paper) ? S.res.paper : '';
    for (const v of [picPane, tracedPane]) v.classList.toggle('shown', v.dataset.plotTracePane === S.view);
    for (const b of tabs.children) { const on = b.dataset.plotTraceView === S.view; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    const dots = (dotsReady() && S.dotted) || null;
    const n = kept().length + (dots ? dots.pens.length : 0), shapes = (svg.match(/<path\b/g) || []).length;
    sum.textContent = `${n} layer${n === 1 ? '' : 's'} · ${shapes} shape${shapes === 1 ? '' : 's'}${dots ? ` · ${dots.count.toLocaleString('en-US')} ${marksOf({ kind: S.dots.how }).one}s` : ''}`;
    addBtn.disabled = !n || !dotsReady();
    redot().catch((e) => console.warn('[plot] the dots were not worked out:', e));
  }

  for (const b of tabs.children) b.addEventListener('click', () => { S.view = b.dataset.plotTraceView; render(); });
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  addBtn.addEventListener('click', () => { if (!addBtn.disabled) finish({ svg: outSvg(), pens: kept().map((e) => e.hex), width: pic.width, height: pic.height, dots: S.dotted ? S.dotted.pens : null, trace: { picture: pic.keep, params: { ...S.p }, off: [...S.off], merges: S.merges, drops: S.drops, inks: { ...S.inks }, ...(S.dotted ? { dots: { ...S.dots }, own: myPens() } : {}), ...(S.p.from === 'mine' ? { own: myPens(), tips: Object.fromEntries(S.res.palette.map((e) => [e.hex, e.mm])) } : {}) } }); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  _open = { close };
  render();
  try { await trace(); } catch (e) { finish(null); throw e; }
  return result;
}
