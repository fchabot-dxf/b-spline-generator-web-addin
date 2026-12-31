/**
 * BRICK COLOUR ONLY WHERE THE BRICKS ARE REAL (Fred 2026-12-31: "joints painted only when they're real, same with the actual
 * bricks too"). A Mesh / Pixel feature on Cover over the bricks puts those points back on the terrain (core/engine/
 * apply-stamp-layers.js, the Cover rule), so no brick and no joint is carved there -- the 3D drape must not paint the brick or
 * joint colour there either. The stamp pass reports, per pass, how much of what it stamped still shows (`shown`, the SAME
 * 0..1 weight the Cover rule hides by); the rebuild publishes the brick passes' grids (lastResult.brickShown, by editor layer)
 * and the drape (core/preview/drape-svg.js buildDrapeSvg `cover`) masks that layer's brick + joint elements by it.
 * Carving never changes: the heights of a cover-mesh-over-bricks board are pinned to origin/main 2ce805e8.
 * Real shapes: the real rebuild on the real P, the roster's real _brickMask shape (main/stamp-mask-manager.js), real STL / Pixel
 * records, and a sketch SVG shaped as editor.save() writes it (data-layer + data-brick-gen on every brick and grout node).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights, DRAPE_COVER_CHANGED } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { createStlLayer, stlPass, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { heightPass, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { buildDrapeSvg } from '../bspline-frame-builder/b-spline-gen/html/core/preview/drape-svg.js';
import { decalDrapeSvg } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/decal-png.js';

const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const grid = () => resolveGrid(W, H, SP);
const xyOf = (k) => { const { nx, nz } = grid(); return [-W / 2 + (k % nx) * W / (nx - 1), -H / 2 + Math.floor(k / nx) * H / (nz - 1)]; };
const field = (f) => { const { nx, nz } = grid(); return Float32Array.from({ length: nx * nz }, (_, k) => f(...xyOf(k))); };

/** A wall of two rows of bricks 0.9 x 0.9 in, joints 0.2 in, over |x| <= 2, |y| <= 1 (main/stamp-mask-manager.js's _brickMask). */
const inBrick = (x, y) => { const e = 1e-9; const fx = ((x + 2) % 1.1 + 1.1) % 1.1, fy = ((y + 1) % 1.1 + 1.1) % 1.1;
  return Math.abs(x) <= 2 + e && Math.abs(y) <= 1 + e && fx <= 0.9 + e && fy <= 0.9 + e; };
function wall() {
  const body = field((x, y) => (inBrick(x, y) ? 1 : 0));
  return { id: 'W', name: 'Wall', brickKind: 'wall', visible: true, carve: true, showColor: true, depth: 0.25, suppression: 0, smoothing: 0,
    filletPower: 2.2, _brickMask: { body, fillet: null, isStamped: Uint8Array.from(body, (v) => (v > 0 ? 1 : 0)) }, _brickDepth: 0.15 };
}
const tri = (a, b, c) => [...a, ...b, ...c];
const pyramid = () => { const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()); };
/** A Mesh (createStlLayer's real record) at `scale` of its fitted size (0.5: a 1.25 in square footprint), at (x, 0). */
const mesh = (id, x, blend, scale = 0.5) => ({ ...createStlLayer({ soup: pyramid(), name: id, board: { widthIn: W, heightIn: H } }).record, id, scale,
  position: { x, y: 0, z: 0 }, blend });
const footprint = (rec) => { const { nx, nz } = grid(); return stlPass(rec, { nx, nz, widthIn: W, heightIn: H }).mask.isStamped; };

/** The sketch SVG as editor.save() writes it: the wall's bricks + its joint (grout) on layer W, and one art stroke on W too. */
function sketch() {
  const bricks = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 2; r++) {
    const x = 0.5 + c * 1.1, y = 2 + r * 1.1; // board inches, SVG y down (the wall spans x 0.5..4.5, y 2..4)
    bricks.push(`<rect data-layer="W" data-brick="wall" data-brick-gen="1" data-brick-owner="w1" x="${x}" y="${y}" width="0.9" height="0.9" fill="#a5432e"/>`);
  }
  const grout = '<path data-layer="W" data-brick="grout" data-brick-gen="1" data-brick-owner="w1" d="M0.5,2H4.5V4H0.5Z" fill="#f0f0f0" fill-rule="evenodd"/>';
  const art = '<line data-layer="W" x1="0" y1="0.2" x2="5" y2="0.2" stroke="#1a237e" fill="none"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="576" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grout}${bricks.join('')}${art}</svg>`;
}
const drapeCover = () => (lastResult && lastResult.brickShown ? { shown: lastResult.brickShown, nx: lastResult.nx, nz: lastResult.nz } : null);

/** The mask a drape SVG paints layer W's brick elements through, read back as the GPU would see it: for grid point k, the
 *  mask's grey (0..255) at that point's board position -- or null when the bricks are not masked. */
function maskReader(drapeSvg) {
  const doc = new DOMParser().parseFromString(drapeSvg, 'image/svg+xml');
  const brick = doc.querySelector('[data-brick="wall"]');
  const g = brick && brick.parentNode && brick.parentNode.getAttribute && brick.parentNode.getAttribute('mask');
  if (!g) return null;
  const id = /url\(#([^)]+)\)/.exec(g)[1];
  const img = doc.getElementById(id).querySelector('image');
  const href = img.getAttribute('href');
  const bytes = Buffer.from(href.split(',')[1], 'base64');
  const off = bytes.readUInt32LE(10), w = bytes.readInt32LE(18), h = bytes.readInt32LE(22), bpp = bytes.readUInt16LE(28);
  expect(bpp).toBe(8);
  const stride = Math.ceil(w / 4) * 4;
  const pal = (i) => bytes[54 + i * 4]; // a grey palette: B = G = R
  const ix = +img.getAttribute('x'), iy = +img.getAttribute('y'), iw = +img.getAttribute('width'), ih = +img.getAttribute('height');
  return (k) => {
    const [sx, sy] = xyOf(k); // scene inches, y up -> SVG board inches, y down
    const px = ((sx + W / 2) - ix) / iw * w, py = ((H / 2 - sy) - iy) / ih * h;
    const col = Math.min(w - 1, Math.floor(px)), rowDown = Math.min(h - 1, Math.floor(py));
    return pal(bytes[off + (h - 1 - rowDown) * stride + col]); // BMP rows are stored bottom-up
  };
}

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'layerOrder', 'clipToStockTop', 'seed', 'terrainFit'];
const saved = {};
beforeEach(() => {
  _resetStlCachesForTests(); _resetRasterCacheForTests(); _resetHeightCachesForTests();
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null, clipToStockTop: false, seed: 777, terrainFit: 'legacy' });
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
});
async function build(layers, { stl = [], height = [] } = {}) {
  window.svgEditor = { _layers: layers };
  P.stlLayers = stl; P.heightLayers = height;
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return Float32Array.from(lastResult.heights);
}
const brickPoints = () => { const { nx, nz } = grid(); return [...Array(nx * nz).keys()].filter((k) => inBrick(...xyOf(k))); };

// origin/main 2ce805e8, measured with this file's board before the change: the carving must stay byte for byte
const COVER_MESH_HEIGHTS = '367ff3c182ed3d8b';
const MAX_MESH_HEIGHTS = '50393c64d76f5ea5';

describe('a Cover Mesh over the bricks paints no brick or joint colour where it covers them', () => {
  it('(a) under the Cover Mesh the bricks\' mask is 0 (heights there = the mesh alone); bricks outside it keep 255; the heights are main\'s', async () => {
    const cov = mesh('mc', -0.6, 'cover');
    const under = footprint(cov);
    const alone = await build([], { stl: [cov] });
    const heights = await build([wall()], { stl: [cov] });
    expect(sha(heights)).toBe(COVER_MESH_HEIGHTS);
    const read = maskReader(buildDrapeSvg([wall()], sketch(), { cover: drapeCover() }));
    expect(read, 'the bricks are drawn through a mask').not.toBeNull();
    const coveredBricks = brickPoints().filter((k) => under[k] && heights[k] === alone[k]);
    const openBricks = brickPoints().filter((k) => !under[k] && Math.abs(xyOf(k)[0] + 0.6) > 0.9);
    expect(coveredBricks.length).toBeGreaterThan(20);
    expect(openBricks.length).toBeGreaterThan(20);
    for (const k of coveredBricks) expect(read(k), `covered brick point ${k}`).toBe(0);
    for (const k of openBricks) expect(read(k), `open brick point ${k}`).toBe(255);
  }, 60000);
  it('the joint (grout) is masked with the bricks; the layer\'s own art stroke is not (bricks + joints only)', async () => {
    await build([wall()], { stl: [mesh('mc', -0.6, 'cover')] });
    const out = buildDrapeSvg([wall()], sketch(), { cover: drapeCover() });
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    const masked = (el) => !!(el.parentNode && el.parentNode.getAttribute && el.parentNode.getAttribute('mask'));
    expect(masked(doc.querySelector('[data-brick="grout"]'))).toBe(true);
    expect(masked(doc.querySelector('line'))).toBe(false);
    expect([...doc.querySelectorAll('[data-brick="wall"]')].every(masked)).toBe(true);
  }, 60000);
  it('a Pixel feature on Cover over the bricks: the same -- 0 under it', async () => {
    const cols = 100, rows = 100, data = new Float32Array(cols * rows).fill(0.05);
    const px = { v: 1, id: 'p1', name: 'P', enabled: true, position: { x: 0.6, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 }, pxPerIn: 100,
      raise: true, zOffset: 0, placement: 'withSurface', blend: 'cover', raster: await encodeRaster(data, cols, rows) };
    await build([wall()], { height: [px] });
    const { nx, nz } = grid();
    const under = heightPass(px, { nx, nz, widthIn: W, heightIn: H }).mask.isStamped;
    const read = maskReader(buildDrapeSvg([wall()], sketch(), { cover: drapeCover() }));
    expect(read).not.toBeNull();
    const ks = brickPoints().filter((k) => under[k]);
    expect(ks.length).toBeGreaterThan(10);
    for (const k of ks) expect(read(k)).toBe(0);
  }, 60000);
});

describe('Max / Add Meshes keep the brick colours; a board with no covering layer is byte-identical', () => {
  it('(b) a Max and an Add Mesh over the bricks (beside a Cover one): 255 under them, 0 under the Cover one', async () => {
    const cov = mesh('mc', -1.4, 'cover', 0.35), mx = mesh('mx', 0.2, 'max', 0.35), ad = mesh('ma', 1.5, 'add', 0.35);
    await build([wall()], { stl: [cov, mx, ad] });
    const read = maskReader(buildDrapeSvg([wall()], sketch(), { cover: drapeCover() }));
    expect(read).not.toBeNull();
    const fc = footprint(cov), fm = footprint(mx), fa = footprint(ad);
    const underMax = brickPoints().filter((k) => fm[k] && !fc[k]), underAdd = brickPoints().filter((k) => fa[k] && !fc[k]);
    expect(underMax.length).toBeGreaterThan(10);
    expect(underAdd.length).toBeGreaterThan(10);
    for (const k of [...underMax, ...underAdd]) expect(read(k)).toBe(255);
    for (const k of brickPoints().filter((k) => fc[k])) expect(read(k)).toBe(0);
  }, 60000);
  it('(b) only a Max Mesh over the bricks: nothing hidden, the drape SVG is exactly today\'s; heights are main\'s', async () => {
    const heights = await build([wall()], { stl: [mesh('mx', 0, 'max')] });
    expect(sha(heights)).toBe(MAX_MESH_HEIGHTS);
    expect(lastResult.brickShown).toEqual({});
    expect(buildDrapeSvg([wall()], sketch(), { cover: drapeCover() })).toBe(buildDrapeSvg([wall()], sketch()));
  }, 60000);
  it('(c) no covering layer: the rebuild reports nothing hidden and the drape SVG is byte for byte today\'s', async () => {
    await build([wall()]);
    expect(lastResult.brickShown).toEqual({});
    const today = buildDrapeSvg([wall()], sketch());
    expect(buildDrapeSvg([wall()], sketch(), { cover: drapeCover() })).toBe(today);
    expect(today).not.toContain('mask');
  }, 60000);
});

describe('the drape follows a Cover feature that moves over / off the bricks', () => {
  it('a build that changes where the bricks show sends DRAPE_COVER_CHANGED once; the same build again, none', async () => {
    let sent = 0; const on = () => { sent++; };
    document.addEventListener(DRAPE_COVER_CHANGED, on);
    try {
      await build([wall()]); const plain = sent;
      await build([wall()], { stl: [mesh('mc', -0.6, 'cover')] });
      expect(sent - plain).toBe(1); // the mesh came over the bricks
      await build([wall()], { stl: [mesh('mc', -0.6, 'cover')] });
      expect(sent - plain).toBe(1); // nothing moved
      await build([wall()], { stl: [mesh('mc', 0.9, 'cover')] });
      expect(sent - plain).toBe(2); // it moved
      await build([wall()]);
      expect(sent - plain).toBe(3); // it went
    } finally { document.removeEventListener(DRAPE_COVER_CHANGED, on); }
  }, 60000);
});

describe('the Fusion decal: the same rule (Fred 2026-12-31, "painted only when they\'re real")', () => {
  it('a Cover Mesh over the bricks: the decal\'s brick + grout nodes are masked (0 under it, no palette); no Cover: the decal SVG is byte for byte today\'s', async () => {
    const cov = mesh('mc', -0.6, 'cover');
    const under = footprint(cov);
    const heights = await build([wall()], { stl: [cov] });
    expect(sha(heights)).toBe(COVER_MESH_HEIGHTS);
    const decal = decalDrapeSvg([wall()], sketch());
    expect(decal).not.toContain('<style>'); // still no palette
    const doc = new DOMParser().parseFromString(decal, 'image/svg+xml');
    const masked = (el) => !!(el.parentNode && el.parentNode.getAttribute && el.parentNode.getAttribute('mask'));
    expect([...doc.querySelectorAll('[data-brick-gen="1"]')].every(masked)).toBe(true);
    expect(masked(doc.querySelector('line'))).toBe(false);
    const read = maskReader(decal);
    const ks = brickPoints().filter((k) => under[k]);
    expect(ks.length).toBeGreaterThan(20);
    for (const k of ks) expect(read(k)).toBe(0);
    await build([wall()]); // no Cover feature: exactly today's decal
    expect(decalDrapeSvg([wall()], sketch())).toBe(buildDrapeSvg([wall()], sketch()));
  }, 60000);
});
