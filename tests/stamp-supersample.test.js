/**
 * Fred 2026-11-30 ("fix it for all boards"): a Vector stamp's mask is rasterised at STAMP_SUPERSAMPLE pixels per grid
 * cell (core/stamp/supersample.js), its distance field built on that buffer from the anti-aliased alpha (core/stamp/
 * sdf.js computeStampSDF) and read back at the grid points. Measured before: Fred's "Tapered Hourglass" V-bit stroke
 * came out terraced (the distance took a few discrete values, one cell wide).
 *
 * The REAL entry point runs here (core/stamp/index.js rasterizeSvg) -- the browser's SVG render is the only stand-in:
 * the canvas paints an analytic shape's area coverage (16x16 samples per edge pixel, like the browser's anti-aliasing)
 * at whatever size rasterizeSvg asks for, so these tests read the same on the code before this change (1 px per grid
 * point) and fail there. Board 7 x 9 in, grid 0.05 in (141 x 181), shapes in board inches, y down (the SVG's frame).
 */
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const paint = vi.hoisted(() => ({ sd: null, alpha: null, sizes: [] }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/stamp/render-svg.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    // the browser's render: the current shape's coverage at the canvas size asked for -- or a captured render (an alpha
    // buffer of a known size: any other size paints nothing)
    renderSvgNative: async (ctx, _svg, w, h) => {
      paint.sizes.push([w, h]);
      if (paint.alpha) {
        const px = new Uint8ClampedArray(w * h * 4);
        if (paint.alpha.w === w && paint.alpha.h === h) for (let i = 0; i < w * h; i++) px[i * 4 + 3] = paint.alpha.a[i];
        ctx._data = px;
      } else ctx._data = coverage(paint.sd, w, h);
      return true;
    },
  };
});

const W = 7, H = 9, SP = 0.05;
const NX = Math.round(W / SP) + 1, NZ = Math.round(H / SP) + 1;

/** RGBA, alpha = the shape's area coverage per pixel (sd: signed distance in inches, + inside). */
function coverage(sd, bw, bh, sub = 16) {
  const px = new Uint8ClampedArray(bw * bh * 4);
  const sx = W / bw, sy = H / bh, r = Math.hypot(sx, sy);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const c = sd((x + 0.5) * sx, (y + 0.5) * sy);
    let a = c > r ? 1 : 0;
    if (Math.abs(c) <= r) {
      let n = 0;
      for (let v = 0; v < sub; v++) for (let u = 0; u < sub; u++) if (sd((x + (u + 0.5) / sub) * sx, (y + (v + 0.5) / sub) * sy) > 0) n++;
      a = n / (sub * sub);
    }
    px[(y * bw + x) * 4 + 3] = Math.round(a * 255);
  }
  return px;
}

const segDist = (px, py, ax, ay, bx, by) => {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - ax - t * vx, py - ay - t * vy);
};
// a 0.5 in V-bit stroke (round caps) on a diagonal, like Fred's hourglass ridge
const VLINE = (x, y) => 0.25 - segDist(x, y, 1.53, 2.11, 5.47, 6.83);
// a flat-endmill square turned 30 deg, spanning most of the board (its edges cross every part of it)
const SQUARE = (x, y) => {
  const c = Math.cos(0.5236), s = Math.sin(0.5236), dx = x - 3.5, dy = y - 4.5;
  const u = dx * c + dy * s, v = -dx * s + dy * c;
  return 2.4 - Math.max(Math.abs(u), Math.abs(v));
};

// grid point (i, j) in board inches, y down: column i -> x; row 0 = the board's BOTTOM (core/coords.js)
const gx = (i, nx = NX) => i * W / (nx - 1);
const gy = (j, nz = NZ) => H * (1 - j / (nz - 1));

let rasterizeSvg;
const fakeCtx = () => ({ _data: null, filter: 'none', clearRect() {}, getImageData(_x, _y, w, h) { return { data: this._data || new Uint8ClampedArray(w * h * 4) }; } });
beforeAll(async () => {
  // happy-dom has no 2D canvas: the stamp's own canvas gets the stand-in context above
  HTMLCanvasElement.prototype.getContext = function () { return this._ctx || (this._ctx = fakeCtx()); };
  ({ rasterizeSvg } = await import('../bspline-frame-builder/b-spline-gen/html/core/stamp/index.js'));
});
afterEach(() => { paint.sizes.length = 0; paint.alpha = null; });

let svgN = 0; // a fresh SVG text per call: the distance cache is keyed on it
const svg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="900" viewBox="0 0 7 9"><path d="M0 0" data-n="${++svgN}"/></svg>`;
async function stamp(sd, tool, nx = NX, nz = NZ) {
  paint.sd = sd;
  return rasterizeSvg(svg(), nx, nz, 0, W, H, tool.profile, tool.depth, tool.angle ?? 90, tool.fillet ?? 0, 2.2);
}

describe('Vector stamp supersample: the V-bit ramp is not terraced', () => {
  it('a 0.5 in V-bit 90 deg stroke on a 0.05 in grid: mean height error < 0.006 in, mean slope error < 2.5 deg vs the exact V', async () => {
    const m = await stamp(VLINE, { profile: 'vbit', depth: 0.5 });
    const h = Array.from(m.body, (b) => b * 0.5);
    const td = new Float64Array(NX * NZ), th = new Float64Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; td[k] = VLINE(gx(i), gy(j)); th[k] = Math.max(0, Math.min(td[k], 0.5)); }
    let e = 0, n = 0;
    for (let k = 0; k < h.length; k++) if (h[k] > 0 || th[k] > 0) { e += Math.abs(h[k] - th[k]); n++; }
    // slope: the angle between the surface normals (central differences), on the ramp away from the crest and the edge
    let se = 0, sn = 0;
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (![k, k - 1, k + 1, k - NX, k + NX].every((q) => td[q] > 0.01 && td[q] < 0.24)) continue;
      const a = [-(h[k + 1] - h[k - 1]) / (2 * SP), -(h[k + NX] - h[k - NX]) / (2 * SP), 1];
      const b = [-(th[k + 1] - th[k - 1]) / (2 * SP), -(th[k + NX] - th[k - NX]) / (2 * SP), 1];
      const cos = (a[0] * b[0] + a[1] * b[1] + 1) / (Math.hypot(...a) * Math.hypot(...b));
      se += Math.acos(Math.min(1, cos)) * 180 / Math.PI; sn++;
    }
    expect(n).toBeGreaterThan(1000);
    expect(sn).toBeGreaterThan(500);
    // measured: 0.0010 in / 0.53 deg (before: 0.0204 in / 5.23 deg)
    expect(e / n).toBeLessThan(0.006);
    expect(se / sn).toBeLessThan(2.5);
  });

  it('a flat-endmill shape with diagonal edges: no grid point is carved more than 0.01 in on the wrong side of its true edge', async () => {
    const m = await stamp(SQUARE, { profile: 'flat', depth: 0.25 });
    let worst = 0, wrong = 0, inside = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const d = SQUARE(gx(i), gy(j)), carved = m.body[j * NX + i] > 0.5;
      if (d > 0) inside++;
      if (carved !== (d > 0)) { wrong++; worst = Math.max(worst, Math.abs(d)); }
    }
    expect(inside).toBeGreaterThan(5000);
    // measured: 0 points wrong (before: 102 points, the farthest 0.0130 in -- each grid point read the pixel beside it)
    expect(worst).toBeLessThan(0.01);
  });
});

describe('ball nose + fillet: no trench at the rim', () => {
  it('every grid point just inside the edge stands at least at the fillet peak (the dome starts at 0 there)', async () => {
    // a 1.5 in disk, ball nose 0.35 raised, fillet 0.12 -> the fillet channel peaks at min(0.12, 0.35) on the edge
    const DISK = (x, y) => 0.75 - Math.hypot(x - 3.51, y - 4.47);
    const m = await stamp(DISK, { profile: 'ballnose', depth: 0.35, fillet: 0.12 });
    const amp = Math.min(m.metrics.effectiveFilletIn, 0.35);
    let n = 0, low = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const d = DISK(gx(i), gy(j)); if (d < 0.002 || d > 0.1) continue;
      const k = j * NX + i; n++;
      if (m.body[k] * 0.35 + m.fillet[k] * amp < amp - 1e-4) low++;
    }
    expect(amp).toBeCloseTo(0.12, 6);
    expect(n).toBeGreaterThan(50);
    expect(low).toBe(0);
  });
});

describe('the pixel budget', () => {
  it('declared: STAMP_SUPERSAMPLE 4, lowered per layer past STAMP_PIXEL_BUDGET, never below 1', async () => {
    // a runtime path: this file still loads (and its other tests run) on the code before core/stamp/supersample.js
    const path = '../bspline-frame-builder/b-spline-gen/html/core/stamp/supersample.js';
    const { STAMP_SUPERSAMPLE, STAMP_PIXEL_BUDGET, stampSupersampleFor } = await import(/* @vite-ignore */ path);
    expect(STAMP_SUPERSAMPLE).toBe(4);
    expect(STAMP_PIXEL_BUDGET).toBe(4_000_000);
    expect(stampSupersampleFor(141, 181)).toBe(4); // 7x9 at 0.05 ('Mega Ultra')
    expect(stampSupersampleFor(351, 451)).toBe(4); // 7x9 at 0.02 ('Extreme'): 2.5 M px
    expect(stampSupersampleFor(467, 601)).toBe(3); // 7x9 at 0.015 ('Masonry')
    expect(stampSupersampleFor(637, 819)).toBe(2); // 7x9 at 0.011 ('Masonry max', the finest RESOLUTIONS entry)
    expect(stampSupersampleFor(881, 1131)).toBe(2); // 7x9 at 0.008 ('Masonry ultra', the finest; resolveGrid gives 881 x 1131): 3.99 M px at 2x, 8.97 M at 3x
    expect(stampSupersampleFor(1500, 2000)).toBe(1); // past the budget even at 2x
    expect(stampSupersampleFor(5000, 5000)).toBe(1); // never below 1
  });

  it('rasterizeSvg renders at nx*s x nz*s: 4x on a 0.05 in grid, 2x on the finest grid', async () => {
    await stamp(VLINE, { profile: 'vbit', depth: 0.5 });
    await stamp(VLINE, { profile: 'vbit', depth: 0.5 }, 637, 819);
    expect(paint.sizes).toEqual([[NX * 4, NZ * 4], [637 * 2, 819 * 2]]);
  });
});

/**
 * AGENTS.md rule 3 -- MIGRATIONS 'stamp-supersample-4x' (main/app-init.js) declares this intended change; these pin the NEW
 * output. Each board's carved layer was rendered by the app itself in headless Chrome (the layer's SVG as
 * main/stamp-mask-manager.js updateStampMasks resolves it, through core/stamp/render-svg.js at nx*s x nz*s) and its
 * alpha captured (tests/fixtures/stamp-supersample-boards.json, gzip). The pinned hashes are the app's OWN layer._mask
 * in that page; replaying the captured alpha through rasterizeSvg here must give the same bytes.
 */
describe("pin: real boards' Vector masks (MIGRATIONS 'stamp-supersample-4x')", () => {
  const BOARDS = JSON.parse(readFileSync('tests/fixtures/stamp-supersample-boards.json', 'utf8'));
  const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
  for (const [name, b] of Object.entries(BOARDS)) {
    it(`${name}: ${b.what}`, async () => {
      paint.alpha = { w: b.bufferW, h: b.bufferH, a: gunzipSync(Buffer.from(b.alphaGzB64, 'base64')) };
      const t = b.tool;
      const m = await rasterizeSvg(svg(), b.nx, b.nz, b.blurIn, b.widthIn, b.heightIn, t.profile, t.depth, t.angle, t.fillet, t.power);
      expect(paint.sizes).toEqual([[b.bufferW, b.bufferH]]);
      expect({ body: fnv(m.body), fillet: fnv(m.fillet), isStamped: fnv(m.isStamped) }).toEqual(b.mask);
    });
  }

  it("declared: MIGRATIONS 'stamp-supersample-4x' once, writing nothing (every saved board takes the new masks)", async () => {
    const { MIGRATIONS } = await import('../bspline-frame-builder/b-spline-gen/html/main/app-init.js');
    const m = MIGRATIONS.filter((x) => x.id === 'stamp-supersample-4x');
    expect(m).toHaveLength(1);
    const board = { editorSvg: '<svg data-editor-layers="[]"><path data-layer="0" d="M0 0"/></svg>', spacing: '0.05' };
    const before = JSON.stringify(board);
    expect(m[0].when(board)).toBe(true);
    m[0].apply(board);
    expect(JSON.stringify(board)).toBe(before);
    expect(m[0].when({ spacing: '0.05' })).toBe(false); // no drawing: no Vector stamp to change
  });
});

describe('a board with no Vector layer builds exactly as before (a non-regression guard: passes before and after)', () => {
  it("Fred's 'claude 14' (no editor layers): heights + back = the digests main pinned (tests/photo-removed-pin.test.js)", async () => {
    const state = await import('../bspline-frame-builder/b-spline-gen/html/core/state.js'); // lastResult: a live binding
    const { P, DEFAULT, NEW_BOARD_ONLY_KEYS } = state;
    const { rebuild, _forgetHeights } = await import('../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js');
    const { runMigrations } = await import('../bspline-frame-builder/b-spline-gen/html/main/app-init.js');
    const BOARDS = JSON.parse(readFileSync('tests/fixtures/photo-removed-boards.json', 'utf8'));
    const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
    const saved = { ...P };
    try {
      const snapP = JSON.parse(JSON.stringify(BOARDS['claude 14'].P));
      for (const k of Object.keys(DEFAULT)) {
        if (k in snapP) continue;
        if (NEW_BOARD_ONLY_KEYS.includes(k)) { delete P[k]; continue; }
        P[k] = JSON.parse(JSON.stringify(DEFAULT[k]));
      }
      Object.assign(P, snapP);
      runMigrations(P);
      window.svgEditor = { _layers: [] };
      _forgetHeights();
      await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
      expect({ heights: fnv(state.lastResult.heights), back: fnv(state.lastResult.thickenData.offsetPts) }).toEqual({ heights: '2aa7192e', back: '47227794' }); // (on Faceted Stone: Hand-Carved removed 2026-12-26, tests/photo-removed-pin.test.js)
    } finally {
      for (const k of Object.keys(P)) delete P[k];
      Object.assign(P, saved);
      window.svgEditor = null;
      _forgetHeights();
    }
  }, 60000);
});
