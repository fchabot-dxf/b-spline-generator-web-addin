/**
 * GRID-CODEC: a saved project's big Float32 grids (the Sculpt deltas preDelta / postDelta, extraThickenThinMask) were plain
 * JSON number arrays: "Jean 4x6" was 4.33 MB, 3.91 MB of it preDelta (203,319 floats, ~18 characters each). Now ONE codec
 * (core/grid-codec.js) writes them compact and lossless, and reads the old plain arrays exactly as before. Real state.js
 * session save / load, the real codec; the grids are Jean-shaped (a 203,319-float board of smooth brush strokes + untouched zeros).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import {
  P, saveLastSession, loadLastSession, setPreDelta, setPostDelta, setExtraThickenThinMask, preDelta, postDelta, extraThickenThinMask,
} from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { encodeGrid, decodeGrid, isEncodedGrid, GRID_ENC, deflateRaw, inflateRaw } from '../bspline-frame-builder/b-spline-gen/html/core/grid-codec.js';

const KEY = 'splineGenLastSession';
const NX = 261, NZ = 779; // 203,319 floats: the size of Jean's delta grids
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
/** smooth brush strokes (gaussian dabs along paths) over a board that is otherwise untouched (exact 0) */
function jeanDelta(seed) {
  const r = rng(seed), g = new Float32Array(NX * NZ);
  for (let s = 0; s < 14; s++) {
    let x = r() * NX, z = r() * NZ; const rad = 6 + r() * 14, amp = (r() - 0.5) * 0.3, dx = r() * 4 - 2, dz = r() * 4 - 2;
    for (let t = 0; t < 40; t++) {
      x += dx + (r() - 0.5); z += dz + (r() - 0.5);
      for (let j = Math.max(0, Math.floor(z - rad)); j < Math.min(NZ, z + rad); j++) for (let i = Math.max(0, Math.floor(x - rad)); i < Math.min(NX, x + rad); i++) {
        const d2 = ((i - x) ** 2 + (j - z) ** 2) / (rad * rad);
        if (d2 < 1) g[j * NX + i] += amp * Math.exp(-3 * d2) * 0.2;
      }
    }
  }
  return g;
}
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
const plainJson = (a) => JSON.stringify(Array.from(a)); // what the old save wrote per grid

beforeEach(() => { localStorage.clear(); setPreDelta(null); setPostDelta(null); setExtraThickenThinMask(null); });

describe('the codec', () => {
  it('a compact 203k-float delta is under 15 % of its plain JSON, and carries its version tag', () => {
    const d = jeanDelta(7);
    const rec = encodeGrid(d);
    expect(rec.enc).toBe(GRID_ENC);
    expect(rec.n).toBe(NX * NZ);
    expect(JSON.stringify(rec).length / plainJson(d).length).toBeLessThan(0.15);
  });
  it('the round trip is bit-identical (NaN payloads, -0, infinities, denormals included)', () => {
    const d = jeanDelta(3);
    d[0] = -0; d[1] = NaN; d[2] = Infinity; d[3] = -Infinity; d[4] = 1e-42; d[5] = 3.4028234663852886e38;
    const back = decodeGrid(JSON.parse(JSON.stringify(encodeGrid(d)))); // through the JSON a project is stored as
    expect(back).toBeInstanceOf(Float32Array);
    expect(sha(back)).toBe(sha(d));
  });
  it('an all-zero delta encodes tiny', () => {
    const rec = encodeGrid(new Float32Array(NX * NZ));
    expect(JSON.stringify(rec).length).toBeLessThan(80);
    expect(decodeGrid(rec).every((v) => v === 0)).toBe(true);
  });
  it('a legacy plain array (and a typed array) still loads as it always did; falsy is null', () => {
    const d = jeanDelta(5);
    expect(sha(decodeGrid(JSON.parse(plainJson(d))))).toBe(sha(d));
    expect(sha(decodeGrid(d))).toBe(sha(d));
    expect(decodeGrid(null)).toBeNull();
    expect(isEncodedGrid([1, 2])).toBe(false);
    expect(isEncodedGrid(encodeGrid(d))).toBe(true);
  });
  it('empty, one float, random noise (incompressible): all round-trip', () => {
    const r = rng(1), noise = Float32Array.from({ length: 5000 }, () => (r() - 0.5) * 1e6);
    for (const g of [new Float32Array(0), Float32Array.of(0.25), Float32Array.of(1, 2), noise]) expect(sha(decodeGrid(encodeGrid(g)))).toBe(sha(g));
  });
  it('the deflate is standard: node zlib reads ours and ours reads zlib\'s', () => {
    const b = Buffer.from(Float32Array.from({ length: 30000 }, (_, i) => Math.sin(i / 50)).buffer);
    expect(Buffer.compare(zlib.inflateRawSync(deflateRaw(b)), b)).toBe(0);
    for (const level of [0, 1, 9]) expect(Buffer.compare(Buffer.from(inflateRaw(zlib.deflateRawSync(b, { level }), b.length)), b)).toBe(0);
  });
  it('an encoding this build does not know, or damaged data, throws a clear error (never a silent empty grid)', () => {
    expect(() => decodeGrid({ enc: 'f32-future', n: 4, data: 'AAAA' })).toThrow(/does not know/);
    const rec = encodeGrid(jeanDelta(2));
    expect(() => decodeGrid({ ...rec, data: rec.data.slice(0, 200) })).toThrow();
    expect(() => decodeGrid({ ...rec, n: -1 })).toThrow(/damaged/);
  });
});

describe('the session copy (core/state.js saveLastSession / loadLastSession)', () => {
  it('saves the grids compact and loads them back bit-identical', () => {
    const pre = jeanDelta(11), mask = jeanDelta(12);
    setPreDelta(pre); setPostDelta(new Float32Array(NX * NZ)); setExtraThickenThinMask(mask);
    saveLastSession();
    const raw = localStorage.getItem(KEY), sess = JSON.parse(raw);
    expect(sess.preDelta.enc).toBe(GRID_ENC);
    expect(sess.postDelta.enc).toBe(GRID_ENC);
    expect(sess.extraThickenThinMask.enc).toBe(GRID_ENC);
    expect(raw.length).toBeLessThan((plainJson(pre).length + plainJson(mask).length) * 0.2);
    setPreDelta(null); setPostDelta(null); setExtraThickenThinMask(null);
    expect(loadLastSession()).toBe(true);
    expect(sha(preDelta)).toBe(sha(pre));
    expect(sha(extraThickenThinMask)).toBe(sha(mask));
    expect(postDelta.length).toBe(NX * NZ);
  });
  it('a session saved before (plain arrays) loads to the SAME grids a compact one does', () => {
    const pre = jeanDelta(21), post = jeanDelta(22);
    setPreDelta(pre); setPostDelta(post); setExtraThickenThinMask(null);
    saveLastSession();
    const compact = JSON.parse(localStorage.getItem(KEY));
    const legacy = { ...compact, preDelta: Array.from(pre), postDelta: Array.from(post), extraThickenThinMask: null }; // the old writer's shape
    const load = (s) => { localStorage.setItem(KEY, JSON.stringify(s)); setPreDelta(null); setPostDelta(null); expect(loadLastSession()).toBe(true); return [sha(preDelta), sha(postDelta)]; };
    expect(load(legacy)).toEqual(load(compact));
    expect(load(legacy)).toEqual([sha(pre), sha(post)]);
  });
  it('a session whose grid this build cannot read is refused whole (the board is not half-loaded)', () => {
    setPreDelta(jeanDelta(31)); saveLastSession();
    const sess = JSON.parse(localStorage.getItem(KEY)); sess.preDelta = { enc: 'f32-future', n: 1, data: '' };
    localStorage.setItem(KEY, JSON.stringify(sess));
    const keep = jeanDelta(32); setPreDelta(keep);
    expect(loadLastSession()).toBe(false);
    expect(preDelta).toBe(keep);
  });
});
