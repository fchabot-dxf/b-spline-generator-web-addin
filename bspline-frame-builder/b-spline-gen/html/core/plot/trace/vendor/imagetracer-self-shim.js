// Alias self -> globalThis before loading the pristine vendored imagetracer_v1.2.6.js UMD.
// Follows packages/core/plot/vendor/clipper-node-shim.js so imagetracer_v1.2.6.js stays byte-identical
// to npm/jsdelivr and loads identically in browsers, module workers, and Node ESM without environment sniffing.
globalThis.self ??= globalThis;
