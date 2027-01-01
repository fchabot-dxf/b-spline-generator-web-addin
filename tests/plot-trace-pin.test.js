// The tracing LIBRARY in b-spline (Fred 2027-01-01: "vendor the tracer library itself, not Sketch's wrapper or glue"):
// core/plot/trace/ holds imagetracerjs 1.2.6's own upstream file and licence, nothing else, and the library is reached through
// ONE function, core/plot/tracer.js traceShapes (picture + palette in, coloured shapes out), so it can be swapped there alone.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sync from '../tools/sync-sketch-plot.mjs';
import { traceShapes, TRACER } from '../bspline-frame-builder/b-spline-gen/html/core/plot/tracer.js';

const HTML = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bspline-frame-builder/b-spline-gen/html');
const DIR = path.join(HTML, 'core/plot/trace');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
// npm imagetracerjs@1.2.6: imagetracer_v1.2.6.js and LICENSE, as published
const UPSTREAM = { lib: '1f7e21062196c53f2565120fc0708eac197c8403ec1bea28b381056ea0c3fdb9', licence: '60d2c28d19d2bdf7bbaa59829e7a595234265e8111a01ccb74d25d6c4d2d013a' };
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('core/plot/trace: the vendored library', () => {
  it('holds the upstream file and its licence only (no wrapper, no glue)', () => {
    expect(readdirSync(DIR).sort()).toEqual(['.gitattributes', 'LICENSE', 'VTRACER-LICENSE', 'imagetracer_v1.2.6.js', 'vtracer_wasm.js', 'vtracer_wasm_bg.wasm']);
  });

  it('one header line names the version and the source; everything below it is the upstream file, byte for byte', () => {
    const buf = readFileSync(path.join(DIR, 'imagetracer_v1.2.6.js')), nl = buf.indexOf(10);
    const header = buf.subarray(0, nl).toString('utf8');
    expect(header.startsWith('// imagetracerjs 1.2.6')).toBe(true);
    expect(header).toContain('https://github.com/jankovicsandras/imagetracerjs');
    expect(sha(buf.subarray(nl + 1))).toBe(UPSTREAM.lib);
  });

  it('its licence travels with it (public domain)', () => {
    const buf = readFileSync(path.join(DIR, 'LICENSE'));
    expect(sha(buf)).toBe(UPSTREAM.licence);
    expect(buf.toString('utf8')).toContain('released into the public domain');
  });

  // the line tracer (Fred 2027-01-01, centre lines): npm @visioncortex/vtracer@1.1.0 pkg/vtracer_wasm.js + pkg/vtracer_wasm_bg.wasm, the repo's LICENSE
  it('VTracer 1.1.0: the glue under one header line, the wasm and the licence, byte for byte as upstream', () => {
    const VT = { glue: 'fa94cb27e63092f55ad32726b841f8d4641a0c6c6c533eb8ed1469e68625c3e7', wasm: 'a06abda8376da30413ca19ac59f2317ee2644e2f0ea521b97b3cdffc092c60ee', licence: '81ee739f355765c110fc89feff14ffffce829901f96ba811fd0b65a41a8636c7' };
    const buf = readFileSync(path.join(DIR, 'vtracer_wasm.js')), nl = buf.indexOf(10), header = buf.subarray(0, nl).toString('utf8');
    expect(header.startsWith('// VTracer 1.1.0')).toBe(true);
    expect(header).toContain('https://github.com/visioncortex/vtracer');
    expect(sha(buf.subarray(nl + 1))).toBe(VT.glue);
    expect(sha(readFileSync(path.join(DIR, 'vtracer_wasm_bg.wasm')))).toBe(VT.wasm);
    expect(sha(readFileSync(path.join(DIR, 'VTRACER-LICENSE')))).toBe(VT.licence);
    expect(readFileSync(path.join(DIR, 'VTRACER-LICENSE'), 'utf8')).toContain('Permission is hereby granted, free of charge');
  });

  it('is not a Sketch Studio copy: the sync tool has no trace target', () => {
    expect(sync.SYNC_TARGETS.some((t) => path.resolve(t.dir) === DIR || /[\\/]trace$/.test(String(t.from)))).toBe(false);
  });
});

describe('core/plot/tracer.js: the one seam to the library', () => {
  it('traceShapes: a picture and a palette in, coloured shapes out (plain rings of lines and curves)', () => {
    const w = 40, h = 40, data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) { const o = (y * w + x) * 4; data[o] = 200; data[o + 1] = 0; data[o + 2] = 0; }
    for (let y = 17; y < 23; y++) for (let x = 17; x < 23; x++) data.fill(255, (y * w + x) * 4, (y * w + x) * 4 + 4);
    const out = traceShapes({ data, width: w, height: h }, { palette: [{ r: 255, g: 255, b: 255 }, { r: 200, g: 0, b: 0 }] });
    expect([out.width, out.height]).toEqual([w, h]);
    const red = out.shapes.filter((s) => s.colour === 1);
    expect(red.length).toBe(1);
    expect(red[0].holes.length).toBe(1);
    for (const s of out.shapes) {
      expect(Object.keys(s).sort()).toEqual(['colour', 'holes', 'outline']);
      for (const ring of [s.outline, ...s.holes]) for (const seg of ring) expect(['L', 'Q']).toContain(seg.type);
    }
    expect(TRACER).toEqual({ name: 'imagetracerjs', version: '1.2.6' });
  });

  it('nothing else in the app touches the libraries (ImageTracer, the VTracer wasm)', () => {
    const own = new Set(['tracer.js', 'tracer-self.js'].map((f) => path.join(HTML, 'core/plot', f)));
    const naming = walk(HTML).filter((f) => f.endsWith('.js') && !f.startsWith(DIR + path.sep) && !own.has(f) && /\bImageTracer\b|vectorize_rgba|vtracer_wasm/.test(readFileSync(f, 'utf8')));
    expect(naming.map((f) => path.relative(HTML, f))).toEqual([]);
  });
});
