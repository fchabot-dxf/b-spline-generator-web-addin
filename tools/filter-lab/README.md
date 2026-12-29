# Filter Lab (dev tool)

Design new texture filters (Noise Types) with the app's REAL noise code: every view goes through
`core/terrain.js` `generateHeightmap` on the app's `DEFAULT` board (core/state.js), so what Fred approves here is
what ships. Never shipped in the app; changes no app file and no saved board.

- `lab-core.js`: the evaluation (no DOM). A mode's fn is put into `NoiseModes` for one `generateHeightmap` call
  (a probe records the raw filter values) and the registry is restored right after.
- Views: **texture** = the filter alone (TERRAIN SHAPE "Flat (no hills)", surface 0), **hills** = the full
  default terrain (coarse hills + filter, Terrain Fit "fill"). Relief x 1 = the real carved relief.
- `tests/filter-lab.test.js` pins "lab = app" (raw values vs the mode fn, heights vs `generateHeightmap`), the
  layers' flags (None = the lab's output before the layers, bit for bit) and the `--score` parser.
- `cli.mjs`: `grid.mjs`'s pure parts (flags -> lab URL, the scorer's command, output parser and ranked table).

## Run the page

From the repo root:

    python tools/brick-matrix/serve.py 8765

then open `http://127.0.0.1:8765/tools/filter-lab/index.html`. Every setting is in the query string (Copy link).
Drop a reference photo on the page (or `?ref=<url>`). Fill **Columns / Rows / Seeds** for a variant grid
(`tubeAmount=0,0.5,1`; keys: any tweak, seed, scale, strength, warp, macroScale, mapZoom, coverage, emptyDetail (Detail Coverage / Empty Zone Detail), symmetry, view,
mode, anatomy, plant, frame, any layer row; `mode=*` = every filter).
**Export PNG** saves exactly the canvas on screen.

A filter's own shared-slider values (its `export const shared`: Texture Strength, Scale, Detail Coverage, Empty Zone
Detail; `core/noise/index.js` `FILTER_SHARED_KEYS`) apply when its mode is picked, as in the app; a value you set
(a slider, the URL, `--set`, an axis) wins, and `shared=0` (`--set shared=0`) shows the mode with the app defaults.

## Make a grid from the CLI

    node tools/filter-lab/grid.mjs --mode mycelium --vary tubeAmount=0,0.5,1,2 --out out.png
    node tools/filter-lab/grid.mjs --mode proto:exampleRidges --seeds 1,2,3,4 --sym x --ref photo.jpg --out out.png

Other options: `--vary2 key=a,b`, `--size 4x6`, `--res 40` (samples/in), `--view hills`, `--exag 2`,
`--cell 260`, `--set key=value` (repeatable), `--page` (screenshot the whole page), `--lock` (shared CPU lock;
taken anyway above 16 cells). It starts its own server + hidden headless Chrome, kills only those PIDs, deletes
its Chrome profile and prints the PNG path.

## Relief layers, all modes / all frames, scoring

The page's **Relief layers** section stacks the app's two layers on the filter, in the app's order (filter ->
Anatomy -> Plant, core/terrain.js): **Anatomy** and **Plant** pickers, **Wood frame** (the outline Plant > Follow
Frame follows) and the rows that apply to the picks (Amount, the body sliders, Plant Amount, Follow Hills / Frame...).
Their options and rows are read from the engine's own tables (`ANATOMY_TYPES`, `ANATOMY_CONTROLS`, `PLANT_TYPES`,
`PLANT_CONTROLS`, `data/frame-defs.js`), so a new species / body / template shows up by itself. The same flags on
the CLI (`grid.mjs`):

- `--anatomy <id>` (`none`, `gaunt`, `back`, `elder` = Old female):

      node tools/filter-lab/grid.mjs --mode mycelium --anatomy gaunt --out out.png

- `--plant <id>` (`none`, `leaf-maple`, `leaf-oak`, `leaf-beech`, `leaf-fig`, `leaf-cells`); `--set` any layer row
  (`plantAmount`, `plantFollowHills`, `anatomyRibs`, ...), and `--vary` sweeps them (also `plant=*`, `anatomy=*`):

      node tools/filter-lab/grid.mjs --mode simplex --view hills --plant leaf-oak --set plantFollowHills=1 --vary plantFollowHillsAmount=0,0.5,1 --out out.png

- `--frame <template id>`: the wood frame whose outline Follow Frame reads (`template_1` .. ; default no frame = the
  board rectangle):

      node tools/filter-lab/grid.mjs --plant leaf-maple --frame template_21 --set plantFollowFrame=1 --out out.png

- `--all-modes`: one tile per app filter (every `NoiseList` entry, labelled), 6 to a row:

      node tools/filter-lab/grid.mjs --plant leaf-maple --all-modes --out maple-all-modes.png

- `--all-frames`: one tile per frame template (labelled T1 .., template number order), Follow Frame turned on (the
  outline reaches the heights only through it, so pick a `--plant`):

      node tools/filter-lab/grid.mjs --plant leaf-maple --all-frames --out maple-all-frames.png

- `--wrap <n>`: a one-axis grid, n tiles to a row (`--all-*` alone default to 6):

      node tools/filter-lab/grid.mjs --mode mycelium --vary plant=* --wrap 3 --out out.png

- `--score <reference image>`: every tile and the reference are converted to GREYSCALE and scored with the advisor's
  local DINOv2 scorer (cosine similarity, 1 = the same look); prints a ranked table (rank, score, tile) and writes
  it next to the PNG as `<name>.scores.json`. The scorer is never installed or shipped by the lab: its script is
  `FILTER_LAB_SCORER` (default `~/.bspline-tools/dino_score.py`), its interpreter `FILTER_LAB_SCORER_PYTHON`
  (default `~/.bspline-tools/dinov2-venv/Scripts/python.exe`); when either is missing the run prints one note and
  skips the scoring. It runs offline (`HF_HUB_OFFLINE=1` unless set) from the scorer's own model cache.

      node tools/filter-lab/grid.mjs --plant leaf-maple --all-modes --score photo.jpg --out maple-all-modes.png

Grid axes: `--all-modes`, `--all-frames`, `--vary`, `--vary2` fill columns then rows (two at most). Any axis value
`*` means every declared value of that key (`mode`, `frame`, `plant`, `anatomy`, `symmetry`, `view`).

## Filter Terrain and Shape Amount

Every app filter has one more row, Filter Terrain (`core/noise/filter-terrain.js`: the filter's own landforms, drawn
from its declaration), and the hills view has the `shape` global (TERRAIN SHAPE > Shape Amount). Both sweep like any
other key:

    node tools/filter-lab/grid.mjs --vary2 mode=dunes,moon,stone --vary filterTerrain=0,0.5,1 --view hills --out sheet.png
    node tools/filter-lab/grid.mjs --mode mycelium --vary filterTerrain=0,0.5,1 --vary2 shape=1,0.5,0 --view hills --out grid.png

A proto has no declaration, so the app gives it the generic terrain at 0. Do not name a proto tweak `filterTerrain`:
the app reads that key for every filter.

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
