// The vendored tracing library (core/plot/trace/imagetracer_v1.2.6.js, the upstream UMD, unedited below its header line) sets
// `self.ImageTracer` only when it sees no CommonJS `module`. A browser and Node's own ESM loader have none; vitest's module
// runner does, so there the UMD would write module.exports and core/plot/tracer.js would find no global. Node loads the same
// file here and puts it on the global tracer.js reads: the tests run the real library.
import { createRequire } from 'node:module';

globalThis.ImageTracer ??= createRequire(import.meta.url)('../bspline-frame-builder/b-spline-gen/html/core/plot/trace/imagetracer_v1.2.6.js');
