/**
 * STOCK DIMENSIONS > "Flatten above the stock top" (Fred 2026-11-30, thin plates: "make it a checkbox"; an owner-approved hard
 * cutoff): P.clipToStockTop. On, every FINAL top height above Carve Depth (P.carveZ) is cut to it -- one function
 * (core/clip-stock-top.js) applied in core/engine/rebuild.js buildHeights after every stamp / layer pass, before the thicken,
 * the back and the stock reports; also the sculpt stroke's fast path. Off / absent on a saved board = the heights, the back
 * and the colours bit for bit as main 2d8da1e2 (MIGRATIONS 'clip-to-stock-top-off' is a declared no-op).
 * Real shapes: the real rebuild on the real P, the palette's own markup, the real session save / load.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { rebuild, _forgetHeights, heightsInputDigest, HEIGHTS_INERT_KEYS, REBUILD_INERT_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import {
  P, DEFAULT, lastResult, updateP, setPreDelta, setPostDelta, setStrokeCache, saveLastSession, loadLastSession,
} from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { getHeightStockReport, stockOvershoot } from '../bspline-frame-builder/b-spline-gen/html/core/stock.js';
import { clipToStockTop, clipsToStockTop, stockTopIn } from '../bspline-frame-builder/b-spline-gen/html/core/clip-stock-top.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';

const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const range = (h) => { let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } return { lo, hi }; };
const PALETTE = 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html';
const HTML = readFileSync(PALETTE, 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');

// real boards (51 x 61 points); 'bump' = a real sculpt-top delta (preDelta) pushing the hills above the top
const NX = 51, NZ = 61;
const BASE = { widthIn: 5, heightIn: 6, spacing: 0.1, thickenEnabled: true, jobTimeline: null };
const SETS = {
  'plate 0.25, raised x4': { ...BASE, carveZ: 0.25, shapeFlat: true, surfaceHeightIn: 0.25, textureStrength: 4, textureRelief: 'raised' },
  'plate, surface 0.15, raised x4': { ...BASE, carveZ: 0.25, shapeFlat: true, surfaceHeightIn: 0.15, textureStrength: 4, textureRelief: 'raised' },
  'hills defaults': { ...BASE },
  'hills defaults + sculpt bump': { ...BASE, bump: true },
  'hills legacy, carve 0.5, eroded, smoothed': { ...BASE, terrainFit: 'legacy', carveZ: 0.5, smoothIntensity: 0.6, smoothRadius: 0.8, noiseType: 'eroded' },
};
// sha256 (16 hex) of [heights, thickenData.offsetPts, thickenData.meshColours] through the real rebuild, the key ABSENT,
// measured on main 2d8da1e2 (before the setting existed)
const PIN = {
  'plate 0.25, raised x4': ['96dc8dd262d2d732', '9c9308b94b3fea99', 'cb9867a4e382d0e3'],
  'plate, surface 0.15, raised x4': ['e7ca59de78c8b506', 'd8ed0647afcd44fe', 'cb9867a4e382d0e3'],
  'hills defaults': ['9da50b7ad1a10a33', '5af477c42f327b13', 'eeec76e14406d372'],
  'hills defaults + sculpt bump': ['7d230f69d3ddb224', '7a1ac029c90139cf', 'eeec76e14406d372'],
  'hills legacy, carve 0.5, eroded, smoothed': ['651993bad1c490c1', '30fdf829c422d439', 'eeec76e14406d372'],
};
const bump = () => Float32Array.from({ length: NX * NZ }, (_, k) => 1.2 * Math.exp(-(((k % NX) - 25) ** 2 + (Math.floor(k / NX) - 30) ** 2) / 50));

const savedP = { ...P };
afterEach(() => {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, savedP);
  setPreDelta(null); setPostDelta(null); setStrokeCache(null);
  _forgetHeights();
  document.body.innerHTML = '';
});

/** P = a fresh board + `set` (+ `extra`), then the real rebuild; returns copies of what it built. */
async function build(set, extra = {}) {
  for (const k of Object.keys(P)) delete P[k];
  for (const k of Object.keys(DEFAULT)) P[k] = clone(DEFAULT[k]);
  const { bump: withBump, ...params } = { ...set, ...extra };
  Object.assign(P, clone(params));
  if ('clipToStockTop' in extra && extra.clipToStockTop === undefined) delete P.clipToStockTop; // the key ABSENT
  window.svgEditor = null;
  setPreDelta(null); setPostDelta(null); setStrokeCache(null);
  if (withBump) { setPreDelta(bump()); setPostDelta(new Float32Array(NX * NZ)); }
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  expect([lastResult.nx, lastResult.nz]).toEqual([NX, NZ]);
  return {
    heights: Float32Array.from(lastResult.heights),
    offsetPts: Float32Array.from(lastResult.thickenData.offsetPts),
    meshColours: Float32Array.from(lastResult.thickenData.meshColours),
    board: getHeightStockReport().board,
  };
}
const digest = (b) => [sha(b.heights), sha(b.offsetPts), sha(b.meshColours)];

describe('saved boards: absent / off = the build before the setting (pins measured on main 2d8da1e2)', () => {
  it('every board, the key absent and false, hashes as the pin (heights, the back, the colours)', async () => {
    const absent = {}, off = {};
    for (const [name, set] of Object.entries(SETS)) {
      absent[name] = digest(await build(set, { clipToStockTop: undefined }));
      expect('clipToStockTop' in P).toBe(false);
      off[name] = digest(await build(set, { clipToStockTop: false }));
    }
    expect(absent).toEqual(PIN);
    expect(off).toEqual(PIN);
  }, 120000);

  it("declared: DEFAULT false, a boolean param, a heights input; MIGRATIONS 'clip-to-stock-top-off' once, writing nothing", () => {
    expect(DEFAULT.clipToStockTop).toBe(false);
    const keep = P.clipToStockTop;
    updateP('clipToStockTop', 1); expect(P.clipToStockTop).toBe(true); // boolParams: coerced, never parseFloat
    updateP('clipToStockTop', false); expect(P.clipToStockTop).toBe(false);
    P.clipToStockTop = keep;
    expect(HEIGHTS_INERT_KEYS.has('clipToStockTop')).toBe(false);
    expect(REBUILD_INERT_KEYS.has('clipToStockTop')).toBe(false);
    const d0 = heightsInputDigest(NX, NZ);
    P.clipToStockTop = !keep;
    expect(heightsInputDigest(NX, NZ)).not.toBe(d0); // the heights cache never hands back the other state's heights
    P.clipToStockTop = keep;
    const m = MIGRATIONS.filter((x) => x.id === 'clip-to-stock-top-off');
    expect(m).toHaveLength(1);
    const p = { carveZ: 0.25 };
    expect(m[0].when(p)).toBe(true);
    m[0].apply(p);
    expect(p).toEqual({ carveZ: 0.25 });
    expect(m[0].when({ clipToStockTop: false })).toBe(false);
  });
});

describe('on: the final heights are cut at Carve Depth, nothing under it moves', () => {
  for (const name of ['plate 0.25, raised x4', 'plate, surface 0.15, raised x4', 'hills defaults + sculpt bump']) {
    it(`${name}: max == carveZ exactly, every point <= carveZ, the points under it bit for bit`, async () => {
      const off = await build(SETS[name], { clipToStockTop: false });
      const on = await build(SETS[name], { clipToStockTop: true });
      const top = P.carveZ;
      expect(range(off.heights).hi).toBeGreaterThan(top); // the board really rises above the stock top
      expect(range(on.heights).hi).toBe(top);
      let under = 0, cut = 0;
      for (let k = 0; k < on.heights.length; k++) {
        expect(on.heights[k] <= top).toBe(true);
        if (off.heights[k] <= top) { under++; expect(Object.is(on.heights[k], off.heights[k])).toBe(true); }
        else { cut++; expect(on.heights[k]).toBe(top); }
      }
      expect(cut).toBeGreaterThan(0);
      if (name !== 'plate 0.25, raised x4') expect(under).toBeGreaterThan(100); // (the 0.25 plate's grain is all above its surface)
      // the over-the-stock warning reads the same heights: nothing above the top
      expect(off.board.maxOver).toBeGreaterThan(0);
      expect(on.board.count).toBe(0);
      expect(on.board.maxOver).toBe(0);
      expect(on.board.max).toBe(top);
      // the thicken / back is built from the cut heights: the top points it hands the 3D are the cut ones
      expect(sha(on.offsetPts)).not.toBe(sha(off.offsetPts));
    }, 60000);
  }

  it('a board that stays inside the stock is unchanged with the switch on', async () => {
    const name = 'hills legacy, carve 0.5, eroded, smoothed';
    expect(digest(await build(SETS[name], { clipToStockTop: true }))).toEqual(PIN[name]);
  }, 60000);

  it('changing Carve Depth moves the cutoff', async () => {
    const set = SETS['plate, surface 0.15, raised x4'];
    const off = await build(set, { clipToStockTop: false });
    for (const carveZ of [0.22, 0.28]) {
      const offAt = await build(set, { clipToStockTop: false, carveZ }); // the raised grain scales with carveZ: the off build at that depth
      const on = await build(set, { clipToStockTop: true, carveZ });
      expect(range(offAt.heights).hi).toBeGreaterThan(carveZ);
      const hi = range(on.heights).hi;
      expect(hi).toBe(stockTopIn(carveZ));
      expect(hi <= carveZ && carveZ - hi < 1e-7).toBe(true);
      expect(on.board.count).toBe(0);
      for (let k = 0; k < on.heights.length; k++) if (offAt.heights[k] <= carveZ) expect(Object.is(on.heights[k], offAt.heights[k])).toBe(true);
    }
    expect(range(off.heights).hi).toBeGreaterThan(0.28);
  }, 60000);

  it('a Carve Depth float32 cannot hold (0.2): the cut sits on the float32 just under it, so the warning reads nothing', async () => {
    const on = await build(SETS['plate, surface 0.15, raised x4'], { clipToStockTop: true, carveZ: 0.2 });
    expect(Math.fround(0.2)).toBeGreaterThan(0.2);
    const hi = range(on.heights).hi;
    expect(hi).toBe(stockTopIn(0.2));
    expect(hi).toBeLessThanOrEqual(0.2);
    expect(0.2 - hi).toBeLessThan(2e-8); // within one float32 step (~1.5e-8 at 0.2)
    expect(on.board.count).toBe(0);
    expect(stockOvershoot(on.heights, null, 0.2).maxOver).toBe(0);
  }, 60000);

  it('the sculpt stroke fast path (its own top heights) takes the same cutoff', async () => {
    const set = SETS['hills defaults'];
    await build(set, { clipToStockTop: true });
    const n = NX * NZ;
    const pre = bump();
    setPreDelta(pre); setPostDelta(new Float32Array(n));
    setStrokeCache({ layer: 'top', nx: NX, nz: NZ, baseStamped: Float32Array.from(lastResult.heights), baseHeights: null, thickenData: lastResult.thickenData });
    await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
    const h = lastResult.heights;
    expect(range(h).hi).toBe(P.carveZ);
    setStrokeCache(null);
  }, 60000);
});

describe('the function', () => {
  it('in place, only above the top; off / absent / null leave the array alone', () => {
    const a = Float32Array.from([0, 0.1, 0.25, 0.26, 0.4, -0.1]);
    expect(clipToStockTop(a, { clipToStockTop: true, carveZ: 0.25 })).toBe(a);
    expect(Array.from(a)).toEqual(Array.from(Float32Array.from([0, 0.1, 0.25, 0.25, 0.25, -0.1])));
    for (const p of [{ carveZ: 0.25 }, { clipToStockTop: false, carveZ: 0.25 }, { clipToStockTop: 'yes', carveZ: 0.25 }, null]) {
      const b = Float32Array.from([0.3, 0.1]);
      clipToStockTop(b, p);
      expect(Array.from(b)).toEqual(Array.from(Float32Array.from([0.3, 0.1])));
      expect(clipsToStockTop(p)).toBe(false);
    }
    expect(clipToStockTop(null, { clipToStockTop: true, carveZ: 1 })).toBe(null);
    expect(stockTopIn(0.25)).toBe(0.25);
    expect(stockTopIn(1.5)).toBe(1.5);
  });
});

describe('the checkbox: STOCK DIMENSIONS, right under Carve Depth; save -> load keeps it', () => {
  it('the palette markup: #clipToStockTop in .panel-stock (its job lock), the row after Carve Depth\'s', () => {
    document.body.innerHTML = BODY;
    const cb = document.getElementById('clipToStockTop');
    expect(cb).toBeTruthy();
    expect(cb.type).toBe('checkbox');
    expect(cb.closest('.panel-stock')).toBeTruthy();
    expect(cb.closest('[data-job-lock]').getAttribute('data-job-lock')).toBe('stock');
    const carveRow = document.getElementById('carveZ').closest('.cad-slider-row');
    expect(carveRow.nextElementSibling).toBe(cb.closest('label'));
    expect(cb.closest('label').textContent.trim()).toBe('Flatten above the stock top');
    expect(cb.checked).toBe(false); // off until ticked
  });

  it('a tick writes P (the generic binder); save -> load keeps it; a session without the key reads off', () => {
    document.body.innerHTML = BODY;
    bind('clipToStockTop', 'checkbox', (v) => updateP('clipToStockTop', v));
    const cb = document.getElementById('clipToStockTop');
    cb.checked = true; cb.dispatchEvent(new Event('input'));
    expect(P.clipToStockTop).toBe(true);
    saveLastSession();
    P.clipToStockTop = false;
    expect(loadLastSession()).toBe(true);
    expect(P.clipToStockTop).toBe(true);
    // an older session (no key): the load leaves DEFAULT's off
    const sess = JSON.parse(localStorage.getItem('splineGenLastSession'));
    delete sess.P.clipToStockTop;
    localStorage.setItem('splineGenLastSession', JSON.stringify(sess));
    P.clipToStockTop = DEFAULT.clipToStockTop;
    expect(loadLastSession()).toBe(true);
    expect(P.clipToStockTop).toBe(false);
    localStorage.removeItem('splineGenLastSession');
  });
});
