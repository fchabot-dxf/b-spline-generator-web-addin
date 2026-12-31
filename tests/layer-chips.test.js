/**
 * THE LAYER ROW PICTURES (owner 2026-12-23 listmock2 "Proposed"; 2026-12-24: "these should be either thumbnails or nothing",
 * "or in the text list its nothing", "for lattice and brick can we also use thumbnails?"): main/layer-stack.js LAYER_CHIPS,
 * one rule per layer kind and list style. Compact: a Lattice kind's / a brick element's library icon in the chip, a Vector /
 * Pixel layer nothing (an empty column). Previews: every layer row's 40 px slot shows its OWN content
 * (main/layer-thumbnails.js), nothing when it has none.
 * Real shapes: the palette's own drawer markup, an editor roster as the app keeps it (a two-layer Vector plus an empty layer,
 * a generated Lattice, a Wall), its sketch layer holding each layer's elements (data-layer, as the canvas draws them), a
 * Pixel patch whose layers hold real stored rasters (encodeRaster).
 */
import { uiIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { _resetLayerThumbnailsForTests, pixelThumbPixels, PIXEL_THUMB_PX } from '../bspline-frame-builder/b-spline-gen/html/main/layer-thumbnails.js';
import { LAYER_LIST_STYLE_KEY } from '../bspline-frame-builder/b-spline-gen/html/core/layer-list-style.js';
import { LIB_ICON_NAMES } from '../bspline-frame-builder/b-spline-gen/html/core/lib-icons.js';
import { BRICK_KIND_LAYERS } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { PATCH_LAYER_KINDS } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import { encodeRaster } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const settle = () => new Promise((r) => setTimeout(r, 0));
const waitFor = async (test) => { for (let i = 0; i < 80 && !test(); i++) await new Promise((r) => setTimeout(r, 10)); };
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};

// jsdom lays nothing out: getBBox from the shapes' own numbers (rect, circle, line), as a browser's would for them
const shapeBox = (e) => {
  const n = (a) => Number(e.getAttribute(a) || 0);
  if (e.tagName === 'rect') return [n('x'), n('y'), n('x') + n('width'), n('y') + n('height')];
  if (e.tagName === 'circle') return [n('cx') - n('r'), n('cy') - n('r'), n('cx') + n('r'), n('cy') + n('r')];
  if (e.tagName === 'line') return [Math.min(n('x1'), n('x2')), Math.min(n('y1'), n('y2')), Math.max(n('x1'), n('x2')), Math.max(n('y1'), n('y2'))];
  return null;
};
beforeAll(() => {
  // (on SVGGraphicsElement too: a stand-in there answers zeros)
  window.SVGElement.prototype.getBBox = window.SVGGraphicsElement.prototype.getBBox = function getBBox() {
    const bs = [this, ...this.querySelectorAll('*')].map(shapeBox).filter(Boolean);
    if (!bs.length) return { x: 0, y: 0, width: 0, height: 0 };
    const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), x1 = Math.max(...bs.map((b) => b[2])), y1 = Math.max(...bs.map((b) => b[3]));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  };
  // jsdom has no 2D canvas: a context that keeps what was put, so a test reads the picture the list shows
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    const c = this;
    return { putImageData(img) { c._put = img; } };
  };
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  }
});

function sketch() {
  const svg = document.createElementNS(NS, 'svg'), g = document.createElementNS(NS, 'g');
  svg.appendChild(g);
  const add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); g.appendChild(e); return e; };
  add('path', { 'data-layer': '0', d: 'M0 0 C 10 10 20 -10 30 0', stroke: '#7b3fb5', fill: 'none', id: 'squiggle', style: 'stroke: #7b3fb5; stroke-width: 0.05' }); // a hairline
  add('line', { 'data-layer': '0', x1: '0', y1: '0', x2: '30', y2: '10', stroke: '#7b3fb5', style: 'stroke: #7b3fb5; stroke-width: 6' }); // a thick band
  add('rect', { 'data-layer': '6', x: '100', y: '50', width: '20', height: '20', fill: '#1e88e5', class: 'inactive-layer svg-selected' });
  add('line', { 'data-layer': '1', x1: '0', y1: '200', x2: '80', y2: '200', stroke: '#c62828' });
  add('line', { 'data-layer': '2', x1: '40', y1: '190', x2: '40', y2: '210', stroke: '#f9c80e' });
  add('rect', { 'data-layer': '3', x: '0', y: '300', width: '12', height: '6', fill: '#b5523b', stroke: '#888' });
  add('rect', { 'data-layer': '3', x: '14', y: '300', width: '12', height: '6', fill: '#b5523b', stroke: '#888' });
  return { svg, g };
}
function mkEditor(g) {
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines Â· Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '9', name: 'Lines Â· Empty', layerName: 'Empty', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
  ];
  const kids = { forEach() {}, toArray: () => [], filter: () => [] };
  return { _layers: layers, _activeLayer: '0', _sketchLayer: { node: g, children: () => kids }, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn() };
}
let painted, blank, picture;
async function mount(style = 'compact') {
  localStorage.setItem(LAYER_LIST_STYLE_KEY, style);
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<div id="editorDrawerBody"'));
  document.body.innerHTML = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><span id="layerStackSummary"></span>'
    + `${drawer}<div id="editorDrawerBody" class="editor-drawer-body"></div></div></div>`;
  const { svg, g } = sketch();
  document.body.appendChild(svg);
  window.svgEditor = mkEditor(g);
  // a 4 x 4 patch: 'a' painted at (1, 2) and (3, 0) carved; 'b' untouched; 'c' an image layer
  const d = new Float32Array(16); d[2 * 4 + 1] = 0.25; d[0 * 4 + 3] = -0.1;
  painted = await encodeRaster(d, 4, 4);
  blank = await encodeRaster(new Float32Array(16), 4, 4);
  picture = await encodeRaster(Float32Array.from({ length: 16 }, (_, k) => k / 15), 4, 4, 'u16-deflate-b64');
  P.stlLayers = [];
  P.heightLayers = [{ id: 'h1', name: 'Pixel 1', enabled: true, layers: [
    { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: painted },
    { id: 'b', name: 'Paint 2', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: blank },
    { id: 'c', name: 'Photo', kind: 'image', visible: true, opacity: 1, blend: 'normal', raster: picture }] }];
  P.layerOrder = null;
  S.initLayerStack();
  S.refreshEditorStack();
  await waitFor(() => !!$('editorLayerStackList').childElementCount);
  await settle();
}
const row = (key, sub) => $(S.edRowId(key, sub)).closest('.ed-stack-sub');
const thumb = (key, sub) => row(key, sub).querySelector('.ed-stack-thumb');
const chip = (key, sub) => row(key, sub).querySelector('.ed-stack-sub-icon');

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; _resetLayerThumbnailsForTests(); });
afterEach(() => { for (const k of KEYS) P[k] = saved[k]; localStorage.removeItem(LAYER_LIST_STYLE_KEY); delete window.svgEditor; document.body.innerHTML = ''; });

describe('the declared table: one rule per layer kind and list style', () => {
  it('covers every layer kind the lists show (each FEATURE_TYPES subRows chip, every Lattice kind, every brick element, every Pixel layer kind)', () => {
    const kinds = ['vector', 'nodes', 'ties', 'rails', 'contour', 'brick', ...PATCH_LAYER_KINDS, 'pen']; // pen: a Plot's pen layer (2026-12-30)
    expect(Object.keys(S.LAYER_CHIPS).sort()).toEqual([...new Set(kinds)].sort());
    for (const [k, r] of Object.entries(S.LAYER_CHIPS)) {
      expect(r.previews, k).toBe('thumbnail'); // Previews: every layer its own content
      if (r.compact && r.compact.lib) expect(LIB_ICON_NAMES, k).toContain(r.compact.lib({ layer: {} })); // a library icon this app backs up
      if (r.compact && r.compact.ui) expect(uiIconSvg(r.compact.ui({ layer: {} })), k).toBeTruthy(); // or an app UI icon that draws
    }
    for (const k of ['vector', 'paint', 'image']) expect(S.LAYER_CHIPS[k].compact, k).toBeNull(); // Compact: nothing
    // Fred 2026-12-25 (Lattice regions: every lattice row its kind's icon): the Contour row too -- an outline in the lattice's
    // contour colour (on origin/main its chip was null: nothing)
    expect(S.LAYER_CHIPS.contour.compact.ui({})).toBe('lattice-contour');
    expect(S.LAYER_CHIPS.contour.compact.style({ chipStyle: '--kind-contour: #123456' })).toContain('var(--kind-contour');
    for (const bk of Object.keys(BRICK_KIND_LAYERS)) expect(LIB_ICON_NAMES).toContain(S.LAYER_CHIPS.brick.compact.lib({ layer: { brickKind: bk } }));
  });
  it('the rows carry their kind: every subRows row of the real roster names a declared chip', async () => {
    await mount();
    const rows = [...document.querySelectorAll('#editorLayerStackList .ed-stack-sub-icon')];
    expect(rows.length).toBeGreaterThanOrEqual(9);
    for (const c of rows) expect(Object.keys(S.LAYER_CHIPS), c.outerHTML).toContain(c.dataset.chipKind);
  });
});

describe('Compact: library icons for Lattice kinds and brick elements, nothing for Vector / Pixel layers', () => {
  it('a Wall layer\'s chip is the brick-wall-fill icon in the Wall\'s row mark; the Vector and Pixel rows show nothing; no thumbnail is made', async () => {
    await mount('compact');
    const wall = chip('bricks', '3');
    expect(wall.querySelector('svg').getAttribute('data-lib-icon')).toBe('brick-wall-fill');
    expect(wall.style.color).toBe(BRICK_KIND_LAYERS.wall.tint); // the Wall's row mark (#c0503a)
    for (const [k, s] of [['layer:0', '0'], ['layer:0', '6'], ['height:h1', 'a'], ['height:h1', 'c']]) {
      expect(chip(k, s).childNodes.length, `${k} ${s}`).toBe(0);
      expect(chip(k, s).classList.contains('ed-stack-chip-empty')).toBe(true);
      expect(thumb(k, s).childElementCount, `${k} ${s}`).toBe(0); // Compact never pays for a thumbnail
    }
    expect(document.querySelectorAll('#editorLayerStackList .layer-thumb').length).toBe(0);
  });
  it('the sidebar (a text list) reads the same Compact rule', async () => {
    await mount('compact');
    const side = document.querySelector('#layerStackList');
    // the Lattice's rows open (the sidebar list's chevron, as the editor's: data-ed-caret): its kind layers show
    const caret = side.querySelector('[data-ed-caret="layer:1"]');
    expect(caret).toBeTruthy();
    if (caret.getAttribute('aria-expanded') === 'false') caret.click();
    await settle();
    const pics = [...side.querySelectorAll('.ed-stack-sub-icon')];
    expect(pics.length).toBeGreaterThan(0);
    expect(side.querySelector('.ed-stack-sub-icon svg[data-lib-icon="lattice-rails"]')).toBeTruthy();
    for (const p of pics) {
      const r = S.LAYER_CHIPS[p.dataset.chipKind].compact;
      expect(!!p.querySelector('svg'), p.dataset.chipKind).toBe(!!r);
    }
  });
});

describe('Previews: each layer row shows its own content, or nothing', () => {
  it('a Vector layer: its OWN shapes in its own colours, fitted (Layer 1 its squiggle, Layer 2 its blue square), never another layer\'s', async () => {
    await mount('previews');
    const one = thumb('layer:0', '0').querySelector('svg.layer-thumb');
    expect(one).toBeTruthy();
    expect(one.querySelector('path').getAttribute('stroke')).toBe('#7b3fb5');
    expect(one.querySelector('path').getAttribute('id')).toBeNull(); // a copy: no duplicate id in the page
    expect(one.querySelectorAll('[data-layer]').length).toBe(2);
    expect([...one.querySelectorAll('[data-layer]')].every((e) => e.getAttribute('data-layer') === '0')).toBe(true);
    // fitted at 40 px over its 30-unit box (+ edge room): the hairline is drawn 1.5 px wide, the thick band keeps its own width
    const scale = 40 / (30 * 1.12);
    expect(Number(one.querySelector('path').style.strokeWidth)).toBeCloseTo(1.5 / scale, 3);
    expect(one.querySelector('line').style.strokeWidth).toBe('6');
    expect(window.svgEditor._sketchLayer.node.querySelector('path').style.strokeWidth).toBe('0.05'); // the canvas's own element untouched
    const two = thumb('layer:0', '6').querySelector('svg.layer-thumb');
    const sq = two.querySelector('rect');
    expect(sq.getAttribute('fill')).toBe('#1e88e5');
    expect(sq.classList.contains('svg-selected') || sq.classList.contains('inactive-layer')).toBe(false); // the canvas's display state dropped
    const [x, y, w, h] = two.getAttribute('viewBox').split(' ').map(Number);
    expect(x).toBeLessThan(100); expect(y).toBeLessThan(50); expect(x + w).toBeGreaterThan(120); expect(y + h).toBeGreaterThan(70);
    expect(w).toBeLessThan(26); // fitted to its square, not the board
  });
  it('an empty layer shows nothing: an empty slot, no checkerboard (CSS), and the chip column is not shown in Previews', async () => {
    await mount('previews');
    const t = thumb('layer:0', '9');
    expect(t.childElementCount).toBe(0);
    expect(t.classList.contains('ed-stack-thumb-layer')).toBe(true);
    expect(CSS).toMatch(/\.ed-stack\[data-list-style="previews"\] \.ed-stack-thumb-layer:empty \{ background: none; box-shadow: none; \}/);
    expect(CSS).toMatch(/\.ed-stack\[data-list-style="previews"\] \.ed-stack-sub \.ed-stack-sub-icon \{ display: none; \}/);
    expect(thumb('height:h1', 'b').childElementCount).toBe(0); // a paint layer with nothing painted
  });
  it('a Lattice kind layer and a brick element layer: their own geometry (rails / ties lines in their colours, the wall\'s bricks at their scale)', async () => {
    await mount('previews');
    const rails = thumb('layer:1', '1').querySelector('svg.layer-thumb');
    expect(rails.querySelector('line').getAttribute('stroke')).toBe('#c62828');
    expect(thumb('layer:1', '2').querySelector('svg.layer-thumb line').getAttribute('stroke')).toBe('#f9c80e');
    const wall = thumb('bricks', '3').querySelector('svg.layer-thumb');
    expect(wall.querySelectorAll('rect').length).toBe(2);
    expect(wall.querySelector('rect').style.strokeWidth).toBe(''); // bricks keep their own outline scale (no thickening)
  });
  it('a Pixel paint layer: its painted area (from its raster: painted pixels show, untouched ones are clear); an image layer its grey picture', async () => {
    await mount('previews');
    const c = thumb('height:h1', 'a').querySelector('canvas.layer-thumb');
    expect(c.getAttribute('data-thumb-raster')).toBe(painted.h);
    const px = c._put.data, at = (i, j) => (Math.floor(j * PIXEL_THUMB_PX / 4) * PIXEL_THUMB_PX + Math.floor(i * PIXEL_THUMB_PX / 4)) * 4;
    expect(px[at(1, 2) + 3]).toBe(255); // the highest paint: opaque
    expect([px[at(1, 2)], px[at(1, 2) + 1], px[at(1, 2) + 2]]).toEqual([43, 52, 69]); // raised: dark slate
    expect([px[at(3, 0)], px[at(3, 0) + 1], px[at(3, 0) + 2]]).toEqual([30, 90, 200]); // carved: blue
    expect(px[at(0, 0) + 3]).toBe(0); // untouched: clear
    const img = thumb('height:h1', 'c').querySelector('canvas.layer-thumb')._put.data;
    expect(img[at(0, 0) + 3]).toBe(255);
    expect(img[at(3, 3)]).toBe(255); // its last pixel white
  });
  it('pixelThumbPixels: a cell keeps the strongest pixel it covers (a one-pixel stroke still shows); nothing painted -> null', () => {
    const d = new Float32Array(100 * 100); d[50 * 100 + 7] = 0.1;
    const out = pixelThumbPixels(d, 100, 100, 'paint', 10);
    expect(out[(5 * 10 + 0) * 4 + 3]).toBe(255);
    expect(pixelThumbPixels(new Float32Array(100), 10, 10, 'paint', 10)).toBeNull();
  });
  it('cheap: an unchanged layer\'s thumbnail is reused by the next refresh; a change to that layer (only) makes a new one', async () => {
    await mount('previews');
    const one = thumb('layer:0', '0').firstElementChild, two = thumb('layer:0', '6').firstElementChild;
    S.refreshEditorStack();
    expect(thumb('layer:0', '0').firstElementChild).toBe(one);
    expect(thumb('layer:0', '6').firstElementChild).toBe(two);
    window.svgEditor._sketchLayer.node.querySelector('[data-layer="6"]').setAttribute('fill', '#ff0000');
    S.refreshEditorStack();
    expect(thumb('layer:0', '0').firstElementChild).toBe(one); // another layer's change leaves it
    expect(thumb('layer:0', '6').firstElementChild).not.toBe(two);
    expect(thumb('layer:0', '6').querySelector('rect').getAttribute('fill')).toBe('#ff0000');
    window.svgEditor._sketchLayer.node.querySelector('[data-layer="6"]').classList.add('svg-hover'); // display state only
    const three = thumb('layer:0', '6').firstElementChild;
    S.refreshEditorStack();
    expect(thumb('layer:0', '6').firstElementChild).toBe(three);
  });
});

// THE FEATURE ROW PICTURE (owner 2026-12-24: "the preview of the whole feature should be additive of all"): a feature row's
// slot = every layer's picture stacked into one (bottom layer first, fitted as a layer's), a layer hidden by its eye left out,
// nothing when nothing draws; Compact never makes one. Mesh / the Wood frame (no layers) keep their slot as before.
const head = (key) => $(S.edRowId(key)).closest('.layer-card-head');
const fthumb = (key) => head(key).querySelector('.ed-stack-thumb');
const at = (i, j) => (Math.floor(j * PIXEL_THUMB_PX / 4) * PIXEL_THUMB_PX + Math.floor(i * PIXEL_THUMB_PX / 4)) * 4;
const rgba = (px, k) => [px[k], px[k + 1], px[k + 2], px[k + 3]];
describe('Previews: a feature row shows all its layers stacked', () => {
  it('declared per feature type: Vector, Lattice, Bricks and Pixel stack their layers; a Mesh (no layers) declares none', () => {
    for (const t of ['draw', 'lattice', 'brick', 'height']) expect(S.FEATURE_TYPES[t].previews, t).toBe('layers');
    expect(S.FEATURE_TYPES.stl.previews).toBeUndefined();
  });
  it('a Vector: one picture holding each visible layer\'s shapes, bottom layer first, fitted over all of them', async () => {
    await mount('previews');
    const pic = fthumb('layer:0').querySelector('svg.layer-thumb');
    expect(pic).toBeTruthy();
    const layers = [...pic.querySelectorAll('[data-layer]')].map((e) => e.getAttribute('data-layer'));
    expect(layers).toEqual(['0', '0', '6']); // Layer 1 (the bottom: its squiggle + band), then Layer 2's square on top
    expect(pic.querySelector('rect').getAttribute('fill')).toBe('#1e88e5');
    expect(pic.querySelector('path').getAttribute('stroke')).toBe('#7b3fb5');
    const [x, y, w, h] = pic.getAttribute('viewBox').split(' ').map(Number);
    expect(x).toBeLessThan(0); expect(x + w).toBeGreaterThan(120); expect(y).toBeLessThan(0); expect(y + h).toBeGreaterThan(70); // both layers' boxes
    expect(pic).not.toBe(thumb('layer:0', '0').firstElementChild); // its own element: the layer rows keep theirs
    expect(thumb('layer:0', '0').querySelector('svg.layer-thumb')).toBeTruthy();
  });
  it('a Lattice and the Bricks: their layers\' geometry in one picture (rails + ties; the wall\'s bricks at their own scale)', async () => {
    await mount('previews');
    const lat = fthumb('layer:1').querySelector('svg.layer-thumb');
    expect([...lat.querySelectorAll('line')].map((l) => l.getAttribute('stroke'))).toEqual(['#c62828', '#f9c80e']); // Rails (bottom), Ties
    const wall = fthumb('bricks').querySelector('svg.layer-thumb');
    expect(wall.querySelectorAll('rect').length).toBe(2);
    expect(wall.querySelector('rect').style.strokeWidth).toBe('');
    expect(wall).not.toBe(thumb('bricks', '3').firstElementChild); // a one-layer feature: its own copy, the layer row keeps its own
    expect(thumb('bricks', '3').querySelector('svg.layer-thumb')).toBeTruthy();
  });
  it('a one-layer feature (the Bricks: the Wall alone) copies its layer\'s picture: the wall is measured once, not twice', async () => {
    const own = window.SVGElement.prototype.getBBox;
    let wallMeasures = 0;
    window.SVGElement.prototype.getBBox = window.SVGGraphicsElement.prototype.getBBox = function getBBox() {
      if (this.querySelector && this.querySelector('[data-layer="3"]')) wallMeasures++;
      return own.call(this);
    };
    try {
      await mount('previews');
      const wall = fthumb('bricks').querySelector('svg.layer-thumb'), layer = thumb('bricks', '3').querySelector('svg.layer-thumb');
      expect(wall).not.toBe(layer);
      expect(wall.isEqualNode(layer)).toBe(true);
      expect(wallMeasures).toBe(1);
    } finally { window.SVGElement.prototype.getBBox = window.SVGGraphicsElement.prototype.getBBox = own; }
  });
  it('a Pixel: its layers\' pictures stacked bottom first (the opaque Photo on top covers the paint)', async () => {
    await mount('previews');
    const c = fthumb('height:h1').querySelector('canvas.layer-thumb');
    expect(c).toBeTruthy();
    const img = thumb('height:h1', 'c').querySelector('canvas')._put.data, px = c._put.data;
    for (const [i, j] of [[0, 0], [1, 2], [3, 0], [3, 3]]) expect(rgba(px, at(i, j)), `${i},${j}`).toEqual(rgba(img, at(i, j)));
  });
  it('a layer hidden by its eye is left out of its feature\'s picture (its own row still shows it)', async () => {
    await mount('previews');
    window.svgEditor._layers.find((l) => l.id === '6').visible = false;
    P.heightLayers[0].layers[2].visible = false; // the Photo
    S.refreshEditorStack();
    const pic = fthumb('layer:0').querySelector('svg.layer-thumb');
    expect([...pic.querySelectorAll('[data-layer]')].map((e) => e.getAttribute('data-layer'))).toEqual(['0', '0']);
    expect(Number(pic.getAttribute('viewBox').split(' ')[2])).toBeLessThan(40); // fitted to Layer 1 alone
    expect(thumb('layer:0', '6').querySelector('rect')).toBeTruthy();
    // the Pixel without its Photo: the paint shows (raised slate, carved blue, untouched clear)
    const px = fthumb('height:h1').querySelector('canvas.layer-thumb')._put.data;
    expect(rgba(px, at(1, 2))).toEqual([43, 52, 69, 255]);
    expect(rgba(px, at(3, 0)).slice(0, 3)).toEqual([30, 90, 200]);
    expect(px[at(0, 0) + 3]).toBe(0);
  });
  it('nothing to draw shows nothing (no checkerboard): an empty Vector, a feature whose every layer is hidden, a hidden Pixel', async () => {
    await mount('previews');
    window.svgEditor._layers.push({ id: '12', name: 'Blank', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 });
    for (const l of window.svgEditor._layers) if (l.id === '1' || l.id === '2') l.visible = false; // the whole Lattice hidden
    P.heightLayers[0] = { ...P.heightLayers[0], visible: false }; // the Pixel's own eye (height-panel.js setPatchShown)
    const hp = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    expect(hp.isPatchShown('h1')).toBe(false);
    await settle();
    S.refreshEditorStack();
    for (const k of ['layer:12', 'layer:1', 'height:h1']) {
      expect(fthumb(k).childElementCount, k).toBe(0);
      expect(fthumb(k).classList.contains('ed-stack-thumb-feature'), k).toBe(true);
    }
    expect(CSS).toMatch(/\.ed-stack\[data-list-style="previews"\] \.ed-stack-thumb-feature:empty[^{]*\{ background: none; box-shadow: none; \}/);
    expect(fthumb('layer:0').querySelector('.layer-thumb')).toBeTruthy(); // the others still draw
  });
  it('Mesh and the Wood frame (no layers) keep their slot as before: no picture, not a feature-picture slot', async () => {
    P.stlLayers = [];
    await mount('previews');
    const frame = document.querySelector('#editorLayerStackList [data-stack-fixed="frame"] .ed-stack-thumb');
    expect(frame.childElementCount).toBe(0);
    expect(frame.classList.contains('ed-stack-thumb-feature')).toBe(false);
  });
  it('Compact makes no feature picture', async () => {
    await mount('compact');
    for (const k of ['layer:0', 'layer:1', 'bricks', 'height:h1']) expect(fthumb(k).childElementCount, k).toBe(0);
    expect(document.querySelectorAll('#editorLayerStackList .layer-thumb').length).toBe(0);
  });
  it('cheap: an unchanged feature\'s picture is reused by the next refresh; a change to one of its layers makes a new one', async () => {
    await mount('previews');
    const vec = fthumb('layer:0').firstElementChild, wall = fthumb('bricks').firstElementChild;
    S.refreshEditorStack();
    expect(fthumb('layer:0').firstElementChild).toBe(vec);
    expect(fthumb('bricks').firstElementChild).toBe(wall);
    window.svgEditor._sketchLayer.node.querySelector('[data-layer="6"]').setAttribute('fill', '#ff0000');
    S.refreshEditorStack();
    expect(fthumb('layer:0').firstElementChild).not.toBe(vec);
    expect(fthumb('layer:0').querySelector('rect').getAttribute('fill')).toBe('#ff0000');
    expect(fthumb('bricks').firstElementChild).toBe(wall); // another feature's change leaves it
  });
  it('display only: building the pictures writes nothing to the board', async () => {
    await mount('compact');
    const before = JSON.stringify({ layers: window.svgEditor._layers, h: P.heightLayers, svg: window.svgEditor._sketchLayer.node.outerHTML });
    localStorage.setItem(LAYER_LIST_STYLE_KEY, 'previews');
    S.refreshEditorStack();
    expect(fthumb('layer:0').querySelector('.layer-thumb')).toBeTruthy();
    expect(JSON.stringify({ layers: window.svgEditor._layers, h: P.heightLayers, svg: window.svgEditor._sketchLayer.node.outerHTML })).toBe(before);
  });
});
