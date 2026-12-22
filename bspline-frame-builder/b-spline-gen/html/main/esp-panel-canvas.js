/**
 * main/esp-panel-canvas.js -- the ESP panel's CANVAS role: the 2D editor's drawing canvas on the board, and a finger on the
 * board drawing on it.
 *
 * The canvas is the editor's SVG (editor/init.js: SVG().addTo('#editorSVGContainer')): every tab draws there (Vector,
 * Lattice, Brick, the Pixel heightmap as an <image> with a data URL). Its PICTURE is that SVG as the browser renders it
 * on its own (svgPicture: the markup decoded as an image), CROPPED to the board's rectangle (boardRegion: the editor's
 * board, 0..mW x 0..mH in model units, with the frame's cut profile region, as the editor's own Fit reads them) plus a
 * small margin (CANVAS_CROP_MARGIN): the crop is set as the picture's viewBox, in model units, so it follows the board
 * when the user zooms or pans the editor and stays sharp at any zoom. The board gets it at the crop's own shape.
 *
 * A STROKE on the board (an `image` with `draw: true`, esp32-lab SPEC 7 `stroke`: down / move with pts / up, x and y
 * 0..1 of the picture shown) is replayed as REAL pointer events (pointerdown / pointermove / pointerup, pointerType
 * 'touch') on the canvas, at the matching place on screen (strokeToClient: 0..1 of the SAME crop the picture shows ->
 * model units -> the screen through the SVG's own screen matrix, the one the editor reads a pointer with): the editor's own pointer path (its pointerdown
 * on the SVG, its pointermove / pointerup on the window) and the active tool take them exactly as a hand's. No second
 * drawing code; undo is the editor's own. A held Alt / Shift from the board marks them as the keyboard's would.
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
import { frameFitRegion } from '../editor/editor-frame-profile.js';

export const CANVAS_PAGE_ID = 'esp.canvas';
export const CANVAS_IMAGE_ID = 'canvas2d';
export const CANVAS_ACTION = 'canvas.stroke';
export const EDITOR_CANVAS_SELECTOR = '#editorSVGContainer > svg';
/** The board's finger as a pointer (one finger only, SPEC 7): an id no mouse / pen / real touch uses. */
export const BOARD_POINTER_ID = 7331;

export const editorCanvasEl = (doc = document) => doc.querySelector(EDITOR_CANVAS_SELECTOR);
/** The canvas's box: its page rules for what is drawn INSIDE it start with this (styles/editor.css). */
export const EDITOR_CANVAS_SCOPE = '#editorSVGContainer';

/** The page's own rules for the drawing (styles/editor.css: every rule `#editorSVGContainer <inside>` -- the tab's focus fade
 *  (editor-frame-profile.js EDITOR_TAB_FOCUS: the art faded in the Brick / Pixel / Mesh tabs), a hidden layer, a locked
 *  layer's pale look, its own colours off, the outline preview), as CSS for the standalone picture: the scope dropped (the
 *  picture's root is the canvas itself). An <img> of the SVG has no page CSS: without these the board showed every tab's
 *  canvas alike (owner 2026-12-22: "its not a single 2d canvas, it supposed to be lattice bricks vector focus"). Rules in
 *  an @media block and rules on the box itself (`#editorSVGContainer > svg`, its cursor) are not the drawing's: left out. */
export function canvasDrawingCss(doc = document) {
  const out = [];
  for (const sheet of [...(doc.styleSheets || [])]) {
    let rules;
    try { rules = sheet.cssRules; } catch (_) { continue; } // another origin's sheet: not ours
    for (const rule of [...(rules || [])]) {
      if (!rule.selectorText || !rule.style) continue;
      const inside = rule.selectorText.split(',').map((x) => x.trim()).filter((x) => x.startsWith(`${EDITOR_CANVAS_SCOPE} `))
        .map((x) => x.slice(EDITOR_CANVAS_SCOPE.length).trim()).filter((x) => x && !/^[>+~]/.test(x));
      if (inside.length) out.push(`${inside.join(', ')} { ${rule.style.cssText} }`);
    }
  }
  return out.join('\n');
}

/** The crop's margin around the board, each side: this share of the board region's longer side. */
export const CANVAS_CROP_MARGIN = 0.03;

/** The board's rectangle in the editor's model units ({x, y, w, h}): the board (0..mW x 0..mH, the editor's own metrics) with
 *  the frame's cut profile region when it reaches past it (as editor/editor-view.js fittedView reads them); null: no editor. */
export function boardRegion(editor) {
  if (!editor || !(editor._mW > 0) || !(editor._mH > 0)) return null;
  const f = frameFitRegion(editor);
  if (!f) return { x: 0, y: 0, w: editor._mW, h: editor._mH };
  const x = Math.min(0, f.x), y = Math.min(0, f.y);
  return { x, y, w: Math.max(editor._mW, f.x + f.w) - x, h: Math.max(editor._mH, f.y + f.h) - y };
}

/** The board's crop in model units: its rectangle and the margin (null: no editor). The ONE transform capture and replay share. */
export function canvasCrop(editor, margin = CANVAS_CROP_MARGIN) {
  const r = boardRegion(editor);
  if (!r) return null;
  const pad = margin * Math.max(r.w, r.h);
  return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
}

/** A source of w x h fitted whole into a box: the size it takes (its own shape kept, so nothing is letterboxed). */
export function fitSize([sw, sh], [bw, bh]) {
  const k = Math.min(bw / (sw || 1), bh / (sh || 1));
  return [Math.max(1, Math.round((sw || 1) * k)), Math.max(1, Math.round((sh || 1) * k))];
}

/** The SVG's markup as a standalone picture: the canvas on screen at its size in px, or with `crop` (model units) that
 *  rectangle as its viewBox, `size` px (its namespaces either way). */
export function svgMarkup(svg, crop = null, size = null) {
  const r = svg.getBoundingClientRect();
  const [w, h] = crop && size ? size : [Math.round(r.width), Math.round(r.height)];
  if (!(w > 0 && h > 0)) return null;
  const c = svg.cloneNode(true);
  c.setAttribute('width', String(w));
  c.setAttribute('height', String(h));
  if (crop) { c.setAttribute('viewBox', `${crop.x} ${crop.y} ${crop.w} ${crop.h}`); c.setAttribute('preserveAspectRatio', 'xMidYMid meet'); }
  if (!c.getAttribute('xmlns')) c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!c.getAttribute('xmlns:xlink')) c.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  const css = canvasDrawingCss(svg.ownerDocument || document); // the page's drawing rules, as the canvas shows them on screen
  if (css) { const st = (svg.ownerDocument || document).createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = css; c.insertBefore(st, c.firstChild); }
  return { markup: new XMLSerializer().serializeToString(c), w, h };
}

/** The canvas's picture now: an <img> of its SVG (data: images inside it load; the page's CSS does not apply there, so its
 *  drawing rules go in with the markup: canvasDrawingCss), or null.
 *  `crop` (model units, canvasCrop): only that rectangle, at its own shape fitted into `box` ([w, h] px). */
export async function svgPicture(svg, crop = null, box = null) {
  const m = svg && svgMarkup(svg, crop, crop && box ? fitSize([crop.w, crop.h], box) : null);
  if (!m) return null;
  const img = new Image(m.w, m.h);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.markup)}`;
  await img.decode();
  return img;
}

/** A board position (0..1 of the picture shown) -> the screen position on the canvas: through `crop` (model units, the one
 *  the picture shows) and the SVG's screen matrix (so it follows a zoom / pan since), else over the canvas on screen. */
export function strokeToClient(svg, x, y, crop = null) {
  const m = crop && svg.getScreenCTM?.();
  if (m) {
    const px = crop.x + x * crop.w, py = crop.y + y * crop.h;
    return { clientX: m.a * px + m.c * py + m.e, clientY: m.b * px + m.d * py + m.f };
  }
  const r = svg.getBoundingClientRect();
  return { clientX: r.left + x * r.width, clientY: r.top + y * r.height };
}

/** THE reading of a board finger on a drawing image (SPEC 7 `stroke`: down / move with pts / up, or cancel when a second
 *  finger turns it into a pinch; a `tap` = down + up):
 *  `down(at)` (returns false when nothing takes the finger: the stroke is ignored until the next down), `move(at, from)`
 *  for each new point (a point the finger is already at is not a move: a tap's up repeats the down's x / y), `up(at)` /
 *  `cancel(at)` at the last point. The Canvas role replays it as pointer events (createStrokeReplay); the 3D view turns
 *  the board's camera with it (main/esp-panel.js). */
export function createStrokeReader({ down, move, up, cancel = up }) {
  let active = false, last = null;
  const ptsOf = (ev) => (Array.isArray(ev.pts) && ev.pts.length ? ev.pts : (Number.isFinite(ev.x) ? [[ev.x, ev.y]] : []));
  const start = (at) => { active = down(at) !== false; last = active ? at : null; };
  const finish = (how) => { if (active && last) (how === 'up' ? up : cancel)(last); active = false; last = null; };
  return {
    onEvent(ev) {
      if (ev.kind === 'tap' && Number.isFinite(ev.x)) { finish('cancel'); start([ev.x, ev.y]); finish('up'); return; }
      if (ev.kind !== 'stroke') return;
      if (ev.phase === 'down') { finish('cancel'); start([ev.x, ev.y]); return; }
      if (ev.phase === 'cancel') { finish('cancel'); return; } // a second finger came (a pinch, Palette 0.55): no up follows
      if (!active) return; // a move / up whose down never came (an older layout's)
      for (const p of ptsOf(ev)) if (!(last && p[0] === last[0] && p[1] === last[1])) { move(p, last); last = p; }
      if (ev.phase === 'up') finish('up');
    },
    /** A stroke under way is let go (the page left the board, the link dropped). */
    cancel() { finish('cancel'); },
    get active() { return active; },
  };
}

/** The board's strokes replayed on the canvas as a hand's pointer events. `canvas()`: the canvas element now. */
export function createStrokeReplay(canvas, { doc = document, win = doc.defaultView, crop = () => null } = {}) {
  let target = null; // the element the finger went down on (move / up go there and bubble to the window, as captured)
  let area = null;
  const send = (type, at) => {
    const svg = canvas();
    if (!svg || !target) return;
    const { clientX, clientY } = strokeToClient(svg, at[0], at[1], area);
    const down = type !== 'pointerup' && type !== 'pointercancel';
    const init = {
      bubbles: true, cancelable: true, composed: true, clientX, clientY, screenX: clientX, screenY: clientY,
      pointerId: BOARD_POINTER_ID, pointerType: 'touch', isPrimary: true, width: 1, height: 1,
      button: type === 'pointermove' ? -1 : 0, buttons: down ? 1 : 0, pressure: down ? 0.5 : 0,
    };
    const Ctor = win?.PointerEvent || globalThis.PointerEvent;
    target.dispatchEvent(new Ctor(type, init));
  };
  const end = (type) => (at) => { send(type, at); target = null; };
  const reader = createStrokeReader({
    down(at) {
      const svg = canvas();
      if (!svg) return false;
      area = crop(); // the crop of the picture the finger is on, kept for the whole stroke
      const { clientX, clientY } = strokeToClient(svg, at[0], at[1], area);
      const hit = doc.elementFromPoint?.(clientX, clientY);
      target = hit && svg.contains(hit) ? hit : svg;
      send('pointerdown', at);
      return true;
    },
    move: (at) => send('pointermove', at),
    up: end('pointerup'),
    cancel: end('pointercancel'),
  });
  return {
    /** A board event on the canvas image: a stroke (down / move / up), or a tap (down + up). */
    onEvent: (ev) => reader.onEvent(ev),
    /** A stroke under way is let go (the page left the board, the link dropped): the editor gets a pointercancel. */
    cancel: () => reader.cancel(),
    get active() { return reader.active; },
  };
}
