// The pinned tracer (core/plot/trace/vendor/imagetracer_v1.2.6.js, an unedited UMD) sets `self.ImageTracer` only when it sees no
// CommonJS `module`; its ES wrapper (vendor/imagetracer.js) then exports that global. A browser and Node's own ESM loader have no
// `module`; vitest's module runner does, so the UMD would write module.exports and the wrapper would export undefined. Node loads
// the same file here and hands the tracer to the global the wrapper reads: the copy stays unedited, the tests run the real tracer.
import { createRequire } from 'node:module';

globalThis.ImageTracer ??= createRequire(import.meta.url)('../bspline-frame-builder/b-spline-gen/html/core/plot/trace/vendor/imagetracer_v1.2.6.js');
