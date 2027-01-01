// The vendored tracer (core/plot/trace/imagetracer_v1.2.6.js, a UMD) puts itself on `self`. A browser and a worker have one;
// Node does not. core/plot/tracer.js imports this first, so the library loads the same way everywhere and stays unedited.
globalThis.self ??= globalThis;
