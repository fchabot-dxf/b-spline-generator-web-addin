/**
 * Owner 2026-12-24 ("lets just make a blur tool instead of inside brush", the editor icon audit 2): the Brush's Smooth mode
 * becomes the Pixel BLUR tool -- a HEIGHT_TOOLS row right after the Eraser (Lucide droplet, key U) that paints the same box
 * blur (core/height/brush.js mode 'smooth') with the shared brush's shape, size and hardness, as the Eraser paints its mode
 * 'erase'. The Brush's Mode row is Raise / Lower / Set. Read from the REAL page markup, the editor's own key handler and its
 * mode handler (the drag a pointer runs), as tests/height-eraser-key.test.js does.
 *
 * The pixels: GOLDEN is the raster the Brush in Smooth mode left, measured on main ec61bc38 (before this change) with the same
 * board, the same seed strokes and the same drag through the editor's mode handler (the `reference` case below, which on main
 * selects Smooth through the Mode control). The Blur's drag must leave exactly those pixels.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import * as HP from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { decodedRaster, ensureRasterDecoded } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { initInteraction, getModeHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';
import { registerModeTools } from '../bspline-frame-builder/b-spline-gen/html/editor/tools/mode-tools.js';
import { hydrateUiIcons } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';

const { initHeightPanel, newHeightPatch, activePatchLayer, _resetHeightPanelForTests, heightTool, heightBrush, paintHeightStroke, whenHeightIdle,
  setHeightField, setHeightTool, HEIGHT_TOOLS, HEIGHT_CONTROLS } = HP;
const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const MODAL = new DOMParser().parseFromString(`<!doctype html><html>${BODY}</html>`, 'text/html').getElementById('svgEditorModal').outerHTML;
const hashOf = (f32) => createHash('sha256').update(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength)).digest('hex').slice(0, 16);
// measured on main ec61bc38: the Brush in Smooth mode, the drag below (see the header)
const GOLDEN = '6fcc3ead5f6f7e7c'; // (the board before the drag: 0917f2474c28094b)

const saved = {};
let ed;
beforeEach(() => {
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
  try { localStorage.clear(); } catch (_) { /* none */ }
  document.body.innerHTML = MODAL; // the real editor modal: Draw's tool rows and the Height panel
  document.getElementById('svgEditorModal').style.display = 'flex';
  hydrateUiIcons(document); // main.js does this at module start
  _resetHeightPanelForTests();
  ed = window.svgEditor = {
    _undoStack: [], _currentMode: 'select', _draw: { node: document.createElement('div') }, _selectedElements: [],
    setMode(m) { this._currentMode = m; }, pushState() { this._undoStack.push({}); }, _notifyChange() {},
  };
  registerModeTools(ed);
  initHeightPanel({});
  initInteraction(ed);
});
afterEach(() => {
  ed._artworkLocked = true; // initInteraction's window listeners outlive the test: leave this editor inert
  P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h;
  delete window.svgEditor;
  setEditorTab('artwork');
});
const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const layerHeights = async () => { await whenHeightIdle(); const l = activePatchLayer(); await ensureRasterDecoded(l.raster); return decodedRaster(l.raster); };
/** A board with something to blur: three hard raised strokes (fixed, no randomness), then the brush the blur uses. */
async function seedBoard() {
  setEditorTab('height');
  await newHeightPatch();
  await paintHeightStroke([[-0.6, 0], [0.6, 0]], { mode: 'raise', amountIn: 0.1, hardness: 1, sizeIn: 0.2 });
  await paintHeightStroke([[0, -0.6], [0, 0.6]], { mode: 'raise', amountIn: 0.05, hardness: 1, sizeIn: 0.15 });
  await paintHeightStroke([[-0.5, -0.5], [0.5, 0.5]], { mode: 'raise', amountIn: 0.08, hardness: 0.8, sizeIn: 0.1 });
  for (const [id, v] of [['sizeIn', 0.4], ['hardness', 0.3], ['opacity', 1], ['flow', 1]]) setHeightField(id, v);
}
/** The drag the editor runs for the armed mode (its own mode handler), across the strokes: editor y = 1 is board y = 0. */
async function drag() {
  const h = getModeHandler(ed._currentMode);
  h.start(ed, { x: 0.5, y: 0.7 }, {});
  for (let k = 1; k <= 20; k++) h.update(ed, { x: 0.5 + k * 0.05, y: 0.7 + k * 0.03 }, {});
  await h.finish(ed);
  return hashOf(await layerHeights());
}

describe('the Blur tool (owner 2026-12-24): a HEIGHT_TOOLS row right after the Eraser', () => {
  it('is declared after the Eraser: the shared brush in its own mode smooth, key U, the blur picture', () => {
    const ids = HEIGHT_TOOLS.map((t) => t.id);
    expect(ids.indexOf('blur')).toBe(ids.indexOf('eraser') + 1);
    expect(HEIGHT_TOOLS.find((t) => t.id === 'blur')).toMatchObject({ label: 'Blur', key: 'u', brush: { mode: 'smooth' }, uiIcon: 'blur_on' });
    // the key is no other tool's in the page (Draw, Lattice, Brick buttons) nor another Pixel tool's
    expect(MODAL.match(/data-key="u"/g)).toBeNull();
    expect(HEIGHT_TOOLS.filter((t) => t.key === 'u')).toHaveLength(1);
  });
  it('the rail button sits after the Eraser and wears Lucide droplet (the Sculpt Smooth picture)', () => {
    const btns = [...document.querySelectorAll('#editorToolbarHeight [data-height-tool]')].map((b) => b.dataset.heightTool);
    expect(btns.slice(0, 4)).toEqual(['move', 'brush', 'eraser', 'blur']); // Select first (Fred 2026-12-29)
    const b = document.querySelector('[data-height-tool="blur"]');
    expect(b.querySelector('svg').getAttribute('class')).toContain('lucide-droplet');
    expect(b.textContent).not.toContain('≈');
    expect(b.getAttribute('aria-label')).toBe('Blur');
    expect(b.dataset.key).toBe('u');
    // Sculpt Smooth (the same blur action) wears the same picture: UI_ICONS blur_on, one entry
    expect(b.querySelector('[data-ui-icon]').dataset.uiIcon).toBe('blur_on');
  });
  it('U arms the Blur, and its drag leaves the pixels the Brush in Smooth mode left on main (GOLDEN)', async () => {
    await seedBoard();
    press('u');
    expect(ed._currentMode).toBe('heightBrush');
    expect(heightTool()).toBe('blur');
    expect(heightBrush().mode).toBe('raise'); // the brush's own settings are not rewritten: the Blur paints in its own mode
    expect(await drag()).toBe(GOLDEN);
  });
  it('the same pixels through the scripted stroke (paintHeightStroke as the Blur) as through the Brush given mode smooth', async () => {
    await seedBoard();
    const pts = [[-0.5, 0.3], [0, 0], [0.5, -0.3]];
    const before = hashOf(await layerHeights());
    await paintHeightStroke(pts, {}, 'blur');
    const blurred = hashOf(await layerHeights());
    expect(blurred).not.toBe(before); // it did blur something
    // a second, identical board through the old route (the Brush with its mode smooth)
    _resetHeightPanelForTests(); document.body.innerHTML = MODAL; initHeightPanel({});
    await seedBoard();
    await paintHeightStroke(pts, { mode: 'smooth' }, 'brush');
    expect(hashOf(await layerHeights())).toBe(blurred);
  });
  it('the Blur uses the brush\'s shape, size and hardness (its Brush section leads), not the Mode / Invert / Amount / Set height', () => {
    setEditorTab('height');
    setHeightTool('blur');
    expect(HEIGHT_TOOLS.find((t) => t.id === 'blur').leads).toEqual(['brushShape', 'tip']);
    const hidden = (id) => { const n = document.querySelector(`#heightPanelBody [data-height-control="${id}"]`); return !n || n.hidden || n.style.display === 'none'; };
    for (const id of ['mode', 'invert', 'amountIn', 'targetIn']) expect(hidden(id), id).toBe(true);
    for (const id of ['hardness', 'tip', 'falloff']) expect(hidden(id), id).toBe(false);
  });
});

describe('the Brush shows no Smooth mode: Raise / Lower / Set', () => {
  it('the Mode control offers raise, lower, set only (smooth is the Blur tool, erase the Eraser)', () => {
    const mode = HEIGHT_CONTROLS.find((c) => c.id === 'mode');
    expect(mode.options.map(([k]) => k)).toEqual(['raise', 'lower', 'set']);
    expect(HP.BRUSH_TOOL_MODES).toEqual({ erase: 'eraser', smooth: 'blur' });
  });
  it('no Smooth button anywhere on the page: the context bar\'s Mode and the panel', () => {
    setEditorTab('height');
    setHeightTool('brush');
    const modes = [...document.querySelectorAll('[data-height-choice^="mode:"]')].map((b) => b.dataset.heightChoice);
    expect(modes.length).toBeGreaterThan(0);
    expect([...new Set(modes)].sort()).toEqual(['mode:lower', 'mode:raise', 'mode:set']);
    expect(document.querySelector('[data-height-choice="mode:smooth"]')).toBeNull();
    expect(setHeightField('mode', 'smooth')).toBe(false); // not a Mode option any more
  });
});
