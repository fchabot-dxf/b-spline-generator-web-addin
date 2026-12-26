# Filter Lab (dev tool)

Design new texture filters (Noise Types) with the app's REAL noise code: every view goes through
`core/terrain.js` `generateHeightmap` on the app's `DEFAULT` board (core/state.js), so what Fred approves here is
what ships. Never shipped in the app; changes no app file and no saved board.

- `lab-core.js`: the evaluation (no DOM). A mode's fn is put into `NoiseModes` for one `generateHeightmap` call
  (a probe records the raw filter values) and the registry is restored right after.
- Views: **texture** = the filter alone (TERRAIN SHAPE "Flat (no hills)", surface 0), **hills** = the full
  default terrain (coarse hills + filter, Terrain Fit "fill"). Relief x 1 = the real carved relief.
- `tests/filter-lab.test.js` pins "lab = app" (raw values vs the mode fn, heights vs `generateHeightmap`).

## Run the page

From the repo root:

    python tools/brick-matrix/serve.py 8765

then open `http://127.0.0.1:8765/tools/filter-lab/index.html`. Every setting is in the query string (Copy link).
Drop a reference photo on the page (or `?ref=<url>`). Fill **Columns / Rows / Seeds** for a variant grid
(`tendrilStrength=0.1,0.3,0.6`; keys: any tweak, seed, scale, strength, warp, macroScale, mapZoom, symmetry, view).
**Export PNG** saves exactly the canvas on screen.

## Make a grid from the CLI

    node tools/filter-lab/grid.mjs --mode mycelium --vary tendrilStrength=0.1,0.3,0.6,1 --out out.png
    node tools/filter-lab/grid.mjs --mode proto:exampleRidges --seeds 1,2,3,4 --sym x --ref photo.jpg --out out.png

Other options: `--vary2 key=a,b`, `--size 4x6`, `--res 40` (samples/in), `--view hills`, `--exag 2`,
`--cell 260`, `--set key=value` (repeatable), `--page` (screenshot the whole page), `--lock` (shared CPU lock;
taken anyway above 16 cells). It starts its own server + hidden headless Chrome, kills only those PIDs, deletes
its Chrome profile and prints the PNG path.

## Add a prototype

1. Copy `protos/example-ridges.js` to `protos/<name>.js`. Same shape as `core/noise/*.js`: `id` (camelCase, not an
   app id -- unless you mean to re-tune that app filter: a proto with an app id replaces it in the lab only),
   `label`, `cMultiplier`, `nominalRange`, `tweaks` (`{ key, label, default, min, max, step, desc }`),
   `fn(su, sv, aspect, params, noiseRefs)` reading `params.tweaks.<key> ?? default`, `params.scale`,
   `params.warpIntensity` and `noiseRefs.noiseFine / noiseWarp / noiseCoarse` (core/noise.js PerlinNoise).
2. Add one import + one entry in `protos/index.js`.
3. Reload the page; it appears under "Prototypes" (mode key `proto:<id>`).
4. Set `nominalRange` from the page's p0.5 / p99.5 readout over a few seeds and board sizes.

## Graduate a proto into the app

1. Copy the file to `bspline-frame-builder/b-spline-gen/html/core/noise/<id>.js`.
2. Import it in `core/noise/index.js` and add it to `_all` (that order is the dropdown order).
3. Tests: add its golden hash to `tests/heightmap-golden.test.js` (the test lists every mode and fails on a
   missing entry) and any filter-specific test. Saved boards are untouched (a new mode changes no default).
4. Remove it from `protos/` and `protos/index.js`. Normal branch + gate rules apply (AGENTS.md).
