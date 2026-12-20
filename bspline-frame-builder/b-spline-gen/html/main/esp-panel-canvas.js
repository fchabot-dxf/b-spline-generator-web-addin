/**
 * main/esp-panel-canvas.js -- the ESP panel's CANVAS role: the 2D editor's drawing canvas on the board, and a finger on the
 * board drawing on it.
 *
 * The canvas is the editor's SVG (editor/init.js: SVG().addTo('#editorSVGContainer')): every tab draws there (Vector,
 * Lattice, Brick, the Pixel heightmap as an <image> with a data URL). Its PICTURE is that SVG as the browser renders it
 * on its own (svgPicture: the markup, sized to the canvas on screen, decoded as an image); the board gets it fitted,
 * at the canvas's own shape (fitSize), so a position on the picture is a position on the canvas.
 *
 * A STROKE on the board (an `image` with `draw: true`, esp32-lab SPEC 7 `stroke`: down / move with pts / up, x and y
 * 0..1 of the picture shown) is replayed as REAL pointer events (pointerdown / pointermove / pointerup, pointerType
 * 'touch') on the canvas, at the matching place on screen (strokeToClient): the editor's own pointer path (its pointerdown
 * on the SVG, its pointermove / pointerup on the window) and the active tool take them exactly as a hand's. No second
 * drawing code; undo is the editor's own. A held Alt / Shift from the board marks them as the keyboard's would.
 * Loaded with main/esp-panel.js, only while the "Connect ESP panel" setting is on.
 */
export const CANVAS_PAGE_ID = 'esp.canvas';
export const CANVAS_IMAGE_ID = 'canvas2d';
export const CANVAS_ACTION = 'canvas.stroke';
export const EDITOR_CANVAS_SELECTOR = '#editorSVGContainer > svg';
/** The board's finger as a pointer (one finger only, SPEC 7): an id no mouse / pen / real touch uses. */
export const BOARD_POINTER_ID = 7331;

export const editorCanvasEl = (doc = document) => doc.querySelector(EDITOR_CANVAS_SELECTOR);

/** A source of w x h fitted whole into a box: the size it takes (its own shape kept, so nothing is letterboxed). */
export function fitSize([sw, sh], [bw, bh]) {
  const k = Math.min(bw / (sw || 1), bh / (sh || 1));
  return [Math.max(1, Math.round((sw || 1) * k)), Math.max(1, Math.round((sh || 1) * k))];
}

/** The SVG's markup as a standalone picture of the canvas on screen: its size in px, its namespaces. */
export function svgMarkup(svg) {
  const r = svg.getBoundingClientRect();
  const w = Math.round(r.width), h = Math.round(r.height);
  if (!(w > 0 && h > 0)) return null;
  const c = svg.cloneNode(true);
  c.setAttribute('width', String(w));
  c.setAttribute('height', String(h));
  if (!c.getAttribute('xmlns')) c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!c.getAttribute('xmlns:xlink')) c.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  return { markup: new XMLSerializer().serializeToString(c), w, h };
}

/** The canvas's picture now: an <img> of its SVG (data: images inside it load; the page's own CSS does not apply), or null. */
export async function svgPicture(svg) {
  const m = svg && svgMarkup(svg);
  if (!m) return null;
  const img = new Image(m.w, m.h);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.markup)}`;
  await img.decode();
  return img;
}

/** A board position (0..1 of the picture shown) -> the screen position on the canvas. */
export function strokeToClient(svg, x, y) {
  const r = svg.getBoundingClientRect();
  return { clientX: r.left + x * r.width, clientY: r.top + y * r.height };
}

/** The board's strokes replayed on the canvas as a hand's pointer events. `canvas()`: the canvas element now. */
export function createStrokeReplay(canvas, { doc = document, win = doc.defaultView } = {}) {
  let target = null; // the element the finger went down on (move / up go there and bubble to the window, as captured)
  let last = null;
  const send = (type, at) => {
    const svg = canvas();
    if (!svg || !target) return;
    const { clientX, clientY } = strokeToClient(svg, at[0], at[1]);
    const down = type !== 'pointerup' && type !== 'pointercancel';
    const init = {
      bubbles: true, cancelable: true, composed: true, clientX, clientY, screenX: clientX, screenY: clientY,
      pointerId: BOARD_POINTER_ID, pointerType: 'touch', isPrimary: true, width: 1, height: 1,
      button: type === 'pointermove' ? -1 : 0, buttons: down ? 1 : 0, pressure: down ? 0.5 : 0,
    };
    const Ctor = win?.PointerEvent || globalThis.PointerEvent;
    target.dispatchEvent(new Ctor(type, init));
    last = at;
  };
  const ptsOf = (ev) => (Array.isArray(ev.pts) && ev.pts.length ? ev.pts : (Number.isFinite(ev.x) ? [[ev.x, ev.y]] : []));
  function begin(at) {
    const svg = canvas();
    if (!svg) return;
    const { clientX, clientY } = strokeToClient(svg, at[0], at[1]);
    const hit = doc.elementFromPoint?.(clientX, clientY);
    target = hit && svg.contains(hit) ? hit : svg;
    send('pointerdown', at);
  }
  function end(type = 'pointerup') {
    if (target && last) send(type, last);
    target = null; last = null;
  }
  return {
    /** A board event on the canvas image: a stroke (down / move / up), or a tap (down + up). */
    onEvent(ev) {
      if (ev.kind === 'tap' && Number.isFinite(ev.x)) { end('pointercancel'); begin([ev.x, ev.y]); end(); return; }
      if (ev.kind !== 'stroke') return;
      if (ev.phase === 'down') { end('pointercancel'); begin([ev.x, ev.y]); return; }
      if (!target) return; // a move / up whose down never came (an older layout's)
      // a point the finger is already at is not a move (a tap's up repeats the down's x / y: a move there would turn the
      // tool's tap into a zero-length drag, and the Pen would lay no dot)
      for (const p of ptsOf(ev)) if (!(last && p[0] === last[0] && p[1] === last[1])) send('pointermove', p);
      if (ev.phase === 'up') end();
    },
    /** A stroke under way is let go (the page left the board, the link dropped): the editor gets a pointercancel. */
    cancel() { end('pointercancel'); },
    get active() { return !!target; },
  };
}
