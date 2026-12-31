# Plotting in b-spline with a shared code base: plan (2026-12-30, plan only, nothing built)

Fred asked: "Investigate a plan to add a plotting feature, perhaps using a shared code base."
Branch `plot-shared-plan` (from `relief-plot` 83ca3d8c). Sketch Studio was read and not changed.
- **The commit I read:** Sketch `origin/main` = **627facd56e61064db15eb2c5e90b8c9f87bd3006**, `packages/core/plot`
  tree **553c965a43e31af503956154c8e2c15887a03f7d**. The vitest copy was a `git archive` of that sha. The checkout's
  `packages/core/plot` showed no diff against it (`git diff --stat`), so the sizes and line numbers below are that
  commit's.
- **Pen Plotter is being worked on right now**, so nothing here is done to Sketch Studio now. Every Sketch-side item
  is a request to their advisor for after their current batch.
- **Their churn, per their advisor (2026-12-30):** only task 1203 is in flight inside `plot/`: `svg/index.js` and
  `index.js`, queued in batch-1196-1203. It adds:
  - `PLOT_SVG_FORMAT = "sketch-studio-plot/1"`;
  - `data-format` on the root `<svg>`;
  - each pen's own width as its `<g>` `stroke-width` (No pen = `PEN_WIDTH.default`).

  The other plot modules have no open branches: clip, fills, gcode, geom, optimize, outlines, params, pipeline,
  polylines, zip, vendor.
- **The pin is a placeholder:** `<SKETCH_SHA_AFTER_1196_1203>`, the Sketch commit after that batch merges. Their
  advisor fills it in.

## Decisions first

1. **Share by copying.** b-spline keeps an exact copy of Sketch Studio's `packages/core/plot/` in
   `core/plot/shared/`. A sync script copies it at a named Sketch commit. A vitest pins that commit and every
   file's hash. Sketch Studio stays the only place the copy is edited. The other options are worse for this pair of
   apps (section 2): a submodule doesn't fit the agents' many worktrees, and a live import from the Pen Plotter site
   can change a saved board's ink without b-spline's gate while Pen Plotter is under active work (offline is a lesser
   point: the palette already needs internet for three.js).
2. **Phase 2 (import a plot file, move + turn, drape) keeps going as it is.** Every later step feeds the same
   path: lines in mm on the board, then place, drape, preview, send. b-spline's own fills are just a second
   source of lines into it. The "no resize" rule stays right for imported files, because their spacing is
   fixed in the file. Fills made in b-spline are made at the board's final size, so they never need resizing.
3. **Pen Plotter stays the drawing studio.** It keeps drawing, tracing, colour mixing, paper, flat-paper G-code
   and palettes. b-spline adds ink for its own shapes and hatching spaced on the
   relief. Both call the same fill code.
4. **Where ink lives in b-spline: OPEN, three options, Fred decides (Q0).** Sections 3b-3d are written for
   option P, because it holds the most. Each part maps to the other two as shown here.

   | | P: **Plot, its own feature type** in the layer stack | V: **inside Vector**, an ink setting on each Vector layer | O: **an Output section** only |
   |---|---|---|---|
   | what you see | a "Plot" card beside Vector / Pixel / Mesh / Lattice / Bricks; its layers are the pens | a pen + fill row on the Vector layers you already have | one panel in the Output tab: load file, pens, send |
   | imported plot file | becomes pen layers, moved + turned in the 2D editor | has no Vector layer to sit in, so it needs P's or O's home anyway | placed by numbers or a 2D overlay, kept apart from the stack |
   | ink for your own artwork | bring Vector shapes into a pen layer (copy or linked, Q1) | the shape itself carries the ink, nothing to copy | not offered (imported files only) |
   | never carved | yes, by type | each Vector layer needs a "carve / ink / both" switch | yes |
   | build size beyond phase 2 | largest (a new stack type) | middle (a setting on an existing type, plus a home for files) | smallest (DESIGN.md's `panel-plot`) |
   | shared fill code used | fully | fully | not at all at first |

   Under every option: no Feature type changes the heights, and phase 2's back half (place, drape, preview, send)
   is the same.
5. **Spacing hatch on the relief is optional and comes last, after a test plot.** Measured on template_3 7x9:
   a flat 1 mm hatch spreads to at most **1.47 mm** on the wood. 99 % of the panel stays under 1.23-1.30 mm, and
   only 1.5-4.9 % goes past 1.2 mm (section 3a). Seen from above, the spaced hatch's lines bend at the joints.
   The gain is small on this board. Whether that spread *shows* depends on the pen tip, which isn't measured:
   on a slope, does the mark stay the pen's width, or does it widen with the slope? A 20-minute test ramp
   settles it (question Q3).

## 1. What is in Sketch Studio's `packages/core/plot`, and is it portable?

All 44 files: 299,881 bytes. Without `vendor/`: 69,933 bytes in 1,579 lines. It's a pure package.
- Every import stays inside `plot/` (grep over all `import` lines). There are no `#app`, `#ui` or `#core/<other>`
  imports. The entry point says so (`index.js:2`: "PURE + app-agnostic ... the one DOM touch (fromPath) is guarded").
- The DOM is used in exactly 3 places, all guarded by `typeof document === "undefined"`. They turn an SVG `path`
  into points with the browser's `getPointAtLength`: `polylines/from-path.js:17-29`, `fills/utils.js:59-66` and
  `outlines/utils.js:46-54`. In the browser they work. In vitest (happy-dom) a `path` gives null, so tests use
  rect, ellipse and polyline shapes. b-spline already has the same sampler (`editor/editor-eraser.js:333-356`).
- Module state: two id counters, `fills/utils.js:14` `_fillCounter` and `outlines/utils.js:15` `_id`. Generated
  shapes get ids `fill_N`. The geometry doesn't depend on them, but a hash pin must leave the ids out.
- Imports are relative (`./`, `../`), and only consumers outside the package use `#core/plot/*`. So a copy loads in
  b-spline's page as it is: Pen Plotter loads the same files in the browser.
- **Measured, vitest:** I took a byte-for-byte `git archive` copy at 627facd5 (earcut left out) and imported it
  from b-spline's vitest. **As it is, it fails:** "TypeError: Cannot set property default of [object Module] which
  has only a getter".
  - Cause: `vendor/clipper.js:81` sees vitest's CommonJS `module` object and assigns `module.exports`. Sketch's
    own tests run on plain Node, where `module` doesn't exist, so they never hit this.
  - Fix: one line in b-spline's `vitest.config.js`, with no change to the copy:
    `server.deps.external: [/vendor\/clipper\.js$/]`. Node then loads Clipper itself.
  - With it, all 6 fills ran on a rect + ellipse (shapes made: hatch 85, concentric 27, crosshatch 164, zigzag 43,
    stipple 1943, dots 1964), plus the dashed outline and `optimize`.
  - Sketch's `renderPlotSvg` wrote a plot file and b-spline's `parsePlotSvg` read it back: 155 polylines in,
    155 out, pen "Blue" at 0.5 mm. Test passed in 26 ms. The test and config were temporary and are deleted.

| module | bytes | exports | needs |
|---|---|---|---|
| `fills/` (7 files) | 19,216 | `FILL_PATTERNS` (hatch, concentric, crosshatch, zigzag, stipple, dots; each with its declared params), `fillPattern`, `expandLayerWithFill`, `scanlineHatch`, `closedPolygonFor`, `pointInPolygon`, `rotateForHatch`, `edgeCrossings`, `SPACING` (0.1-100 mm, default 2) | `params.js`, `clip.js` (concentric, offset) |
| `clip.js` | 11,363 | `insetPolygon`, `offsetRings`, `offsetPolygonRound`, `regionsFromRings`, `union/diff/intersectRegions`, `offsetRegions`, `sweepPaths`, `clipOpenPaths`, `regionsArea`, `toClipper`/`fromClipper`, `CLIP_SCALE` | Clipper 6.1.3a (`vendor/clipper.js`, 206,661 B, **Boost licence**) |
| `outlines/` (5) | 10,088 | `OUTLINE_STYLES` (normal, dashed, jagged), `outlineStyle`, `expandLayerOutline`, `DASH_LENGTH`, `DASH_GAP` | `params.js` |
| `optimize/` + `geom/` | 7,284 | `optimize` (merge, sort, simplify), `linemerge`, `linesort`, `linesimplify`, `douglasPeucker`, `dist` | - |
| `gcode/` (6) | 6,630 | `renderGcode`, `renderGcodeSections`, `MACHINE_FIELDS`, `TOLERANCE_FIELD`, `DDCS` profile | flat 2D: one pen-down Z (`gcode/path.js`) |
| `polylines/` (6) | 3,455 | `shapeToPolyline` (line, rect, ellipse, polyline, path) | DOM for `path` only (guarded) |
| `svg/index.js` | 2,675 | `renderPlotSvg`, `NO_PEN_NAME`, `NO_PEN_COLOR` (the plot file phase 2 reads) | - |
| `zip/` | 4,565 | `buildZip` | - |
| `params.js`, `pipeline.js`, `index.js` | 4,657 | `coerceParam`, `resolveParams`, `sanitizeParams`, `toolpathToPolylines`, `toolpathToGcodeSections`, ... | - |
| `vendor/earcut.js` | 21,954 | (ISC licence) | **not used by plot/**: only Sketch's `relief-model.js` uses it, so b-spline can leave it out |

Licences: the package is Sketch Studio's PolyForm Noncommercial 1.0.0 (package.json `license`). Clipper is Boost,
earcut is ISC. b-spline's package.json says MIT. Fred owns both, so the copy keeps its PolyForm `LICENSE` inside
`core/plot/shared/` (question Q5). Fred doesn't sell carvings, so the Noncommercial terms aren't a problem.

Things the plot package does **not** hold, which b-spline would need or would leave:
- The pen record and its width rule are app code at 627facd5: `apps/penplotter/src/fields.js:30`
  `PEN_WIDTH {0.05..5 mm, default 0.5}`. Task 1203's SVG writer uses `PEN_WIDTH.default`, so check after their
  merge whether it now lives in `plot/`. If not, it becomes a request for their advisor after the batch. Until then,
  b-spline declares the same field once.
- Colour mixing (`packages/core/color-mix.js`) sits outside `plot/` and imports `#core/color-match.js`. It stays
  in Pen Plotter.
- The "spacing = pen width / weight" rule is in `apps/penplotter/src/mix-toolpaths.js:3,71`, also app code.
- The G-code is flat: one pen-down Z (`gcode/path.js`). A relief needs Z to follow the surface, and per
  DESIGN.md that goes through Fusion's Trace, so b-spline doesn't use `gcode/`.

Churn: 16 commits since 2026-07-10 touch `plot/`, two of them today (task 1192, the plot file). It changes
little, so a copy that's synced now and then stays cheap.

## 2. How to share: four ways

| | (a) copy + sync script + pinned hash | (b) shared repo (submodule / subtree) | (c) import from sketch-plotter.pages.dev | (d) npm / git package |
|---|---|---|---|---|
| version | the Sketch commit + `plot/` tree hash (553c965a at 627facd5) in `SOURCE.json` | the submodule sha | whatever is live; a preview URL pins one deploy | a git sha |
| breakage risk | none until someone syncs on purpose; the sync runs b-spline's gate | a submodule bump is easy to forget or make by mistake; every worktree needs `git submodule update` (the fleet uses many worktrees and node_modules junctions) | **high**: any Sketch deploy changes b-spline's ink live, outside b-spline's gate, which breaks "saved boards must not change" | b-spline has no bundler, and node_modules isn't served by Pages |
| Sketch's side | nothing required. Two optional requests to their advisor, **after batch-1196-1203, not now**: a test that `plot/` stays import-closed and DOM-free at load, and `PEN_WIDTH` inside `plot/` | move `plot/` to a new repo, and rework its site build (`build-site.cjs` copies `packages/` and checks every reference), its Fusion panel build (`shaper-fusion`) and its gate | a `_headers` CORS rule on the Pen Plotter site, and a promise never to break the module paths | publish a package |
| offline / Fusion palette | works: plain local files that travel with the add-in's `html/` | works once checked out | needs internet. The palette already does for three.js (`bspline_gen_palette.html:26`), so this is a lesser point; it also needs a CORS rule on Sketch's site | n/a |
| tests | vitest imports the copy directly, plus the one-line Clipper `server.deps.external` (measured, section 1); a pin test checks the hashes; a golden test pins fill output | same, but CI and worktrees must fetch the submodule | vitest can't import https modules without extra setup; tests would hit the network | n/a |

**Recommended: (a), pinned and versioned, never live.**
- Pen Plotter's code changes today (task 1203). With (c), those changes would reach b-spline the moment they
  deploy. With (a), b-spline moves only when someone syncs on purpose: to `<SKETCH_SHA_AFTER_1196_1203>` first,
  then to a later sha only when a sync is asked for.
- 1203 changes the plot-file **format**, not the fill code. b-spline's own reader picks it up on b-spline's side:
  `parsePlotSvg` already reads a pen `<g>`'s `stroke-width`. Phase 2 should also read `data-format` and note an
  unknown format (detection only).

Sketch Studio already ships this way: its Fusion panel build copies `packages/` into the folder
the add-in carries offline (`scripts/build-site.cjs` header, "shaper-fusion"). The sync is one way only:
`tools/sync-sketch-plot.mjs <sketch-sha>` runs `git archive` on that commit's `packages/core/plot` (without
earcut and `tests/`) and writes `SOURCE.json` (repo, commit, tree hash, sha-256 per file). A vitest fails if:
- a copied file was edited in b-spline;
- `SOURCE.json` doesn't match the copy;
- a golden fill output changed.

That last check matters for rule 3: a sync that changes hatch output changes a saved board's ink. So a changed
pin needs a declared `MIGRATIONS` entry, or Fred's yes. b-spline's own plotting code lives next to the copy, in
`core/plot/` (relief-drape.js is already there), never inside `shared/`. The copy is about 230 KB (210 KB of it
Clipper). It loads with `import()` the first time the Draw-on-relief panel opens, so the phone's first load
doesn't grow.

## 3. What b-spline adds

### 3a. The stretch: measured
**How it was measured** (`hatch_stretch.mjs`, run headless under the CPU lock's short lane; numbers from
`desktop/facts.json`):
- The board: template_3, 7 x 9 in, Bricks frame Stepped arch + Rosette corners, default relief, nx 141 x nz 181,
  heights 0.335-1.402 in. Built in the real app by the phase-1 mock's own steps.
- At every point of a 0.5 mm grid on the carved panel (122,860 points), I took the **surface length between two
  neighbouring lines of a flat 1 mm hatch**. That's the arc length on the exact B-spline (`reliefSampler`) along
  the hatch's normal, from -0.5 to +0.5 mm, in 0.05 mm steps.
- Measuring took 7.5 s in the page.

| hatch angle | p50 | p90 | p99 | p99.9 | max | area > 1.05 mm | area > 1.2 mm | area > 1.5 mm | worst spot (slope) |
|---|---|---|---|---|---|---|---|---|---|
| 45 deg (Pen Plotter default) | 1.017 | 1.100 | 1.232 | 1.308 | **1.397** | 23.7 % | 1.9 % | 0 % | (-2.39, -1.01) in, 47.2 deg |
| 0 deg | 1.015 | 1.131 | 1.300 | 1.425 | **1.465** | 26.4 % | 4.9 % | 0 % | (-0.40, 0.43) in, 48.5 deg |
| 90 deg | 1.010 | 1.077 | 1.242 | 1.372 | **1.471** | 17.1 % | 1.5 % | 0 % | (-1.74, -3.47) in, 49.2 deg |

**What it says.**
- On this board, a flat 1 mm hatch spreads to **at most 1.47 mm** on the wood, at the joint walls.
- Over 99 % of the panel it stays **under about 1.23-1.30 mm**. Only 1.5-4.9 % of the panel goes past 1.2 mm.
- Spacing on the relief would add 2.7-4.4 % more line length (the mean gap: 1.027-1.044 mm). That's the extra
  ink and pen time.
- The relief's slopes, averaged over one 1 mm gap, top out near 49 degrees here. The steep flags (> 35 degrees)
  are in the joints, as DESIGN.md found.
- **This is one board.** A deeper relief, Sculpt or a Mesh stamp can be much steeper. The same script measures any
  board, so re-run it on Fred's steepest real board before phase 6 (the "varied geometry" rule).

**The picture** (`desktop/hatch_flat_vs_surface.png`): the bottom-left corner (the rosette block + band joints,
box 6-62 x 168-222 mm on the sheet), with a 1 mm hatch at 45 degrees and the pen drawn 0.5 mm wide.
- Left, flat: 77 lines, 2,964 mm of plan length. The gaps on the wood are p50 1.040, p99 1.295, max 1.335 mm.
- Right, spaced on the relief: 82 lines, 3,175 mm (+7 % here). The gaps are 1.000 mm everywhere (a self-check
  of the generator, measured along its own columns).
- Seen at an angle, the two look alike. Seen **from straight above**, the spaced hatch's lines **bend** at each
  joint wall, where the extra lines squeeze in. That waviness is the visible cost of phase 6, against a gain of
  at most 1.47 → 1.00 mm at the walls.
- The ribbons are drawn the pen's width **in plan**. Whether a real pen's mark keeps its width on a slope, or
  widens with it, isn't known (Q3).

**Prototype method** (evidence only, in the script):
- For each column along the hatch direction, every 0.5 mm, step across in 0.05 mm steps and add up the surface
  length. A line goes wherever that sum passes (k + 1/2) x spacing.
- Lines join crossing k of neighbouring columns, then are clipped to the region and the panel.
- It's simple and exact along the normal. It doesn't correct slope *along* a line, which doesn't change spacing.

### 3b. Fills (written for option P; under V the Vector layer holds the fill, under O there are none)
- **Bringing shapes in:** you pick Vector shapes and a pen layer, and they're copied into that pen layer as plain
  outlines. That's question Q1: copy once, or stay linked so the ink follows the artwork.
  - The editor's own sampler (`editor-eraser.js:333`) turns them into `{type:'polyline', points}` shapes in
    **board mm**. The Vector layer is never changed, so its carving stays exactly as it was.
  - A pen layer then holds two kinds of thing: imported plot-file lines (fixed, placed) and its own shapes (filled).
- **Making the fill:** the shared `FILL_PATTERNS` fill a pen layer's shapes, and `expandLayerOutline` draws their
  outlines. `optimize()` (merge, sort, simplify) then runs per pen, as Pen Plotter does it.
- The result goes into the same phase-2 path (`drapeLine`) as an imported file's lines.
- **When fills are made:** at the board's real size, and again whenever a shape or setting changes. They're never
  stored. The pen layer saves only its shapes and settings.
- **Moving vs resizing:** move + turn applies to a whole pen layer. The no-resize rule protects imported lines,
  whose spacing is fixed in the file. A brought-in shape is filled after it's placed, so its spacing is always
  right at the final size.

### 3c. Pens with widths (P: pen layers; V: a pen picked per Vector layer; O: a pens table in the panel)
- A **pen layer** = `{ name, colour, widthMm, place: { x, y, turnDeg }, lines (imported), shapes (brought in),
  fill: { pattern, angle, spacing, offset, spacedOn: 'sheet' | 'relief' }, outline: { style } }`.
  - `widthMm` uses the same declared `PEN_WIDTH` field.
  - The fill params come from the shared `FILL_PATTERNS` declarations.
- It's a new feature type, absent from every saved board, so saved boards are unchanged and need no migration.
- A fill's spacing starts at the pen's width (Pen Plotter's rule, `mix-toolpaths.js:71`).
- Later: list Fred's saved Pen Plotter palettes. The shared worker already stores them (`PENPLOTTER` KV,
  `GET /palettes`, `cloud/preset-worker/src/index.js:21`).

### 3d. Where the controls live (option P; V puts them on the Vector layer's editor panel, O in `panel-plot`)
- **Layer stack:** Plot is a new feature type. It's declared wherever the stack declares its types (the 'draw',
  'lattice' and 'brick' row kinds in `main/layer-stack.js`), not added beside them. Its card summarises its pens.
- **2D editor:** each pen layer's controls, following the 2026-11-22 / 2026-12-21 rule (per-layer settings in
  the editor, tools in the top bar):
  - place (move + turn);
  - bring in Vector shapes;
  - fill pattern and params, "spacing: on the sheet / on the relief";
  - outline.
- **Global settings:** load a plot file, steep limit, show in 3D, and Send pen lines (Fusion) or Download .glb
  (web). They go on the Plot card, or in an Output `panel-plot` section in `SIDEBAR_TABS` (`main/sidebar-tabs.js:43`)
  with a `SECTION_THEMES` entry. Per the UI-placement rule, the card is better: they belong to the Plot feature.
- **Labels:** Plot, pen, fill and "spaced on the relief" go in `core/frame-labels.js` `UI_LABELS`. The glossary
  in AGENTS.md section 6 gains "Plot (code: plot)".
- **Pickers:** the fill-pattern picker is `mountIconSelect` over `FILL_PATTERNS`, and the param inputs are built
  from each entry's declared `params` (min, max, step, unit). Nothing is hand-built and nothing is re-declared.

### 3e. Later: "Convert to Plot", source by source (plan only)
Each source becomes pen layers, one per colour, and goes into the same fill + drape path.
- **Vector shapes:** their outlines become lines, and the closed ones get the shared fills. A whole Vector feature
  vs one of its layers convert differently (Fred's note): a feature gives a Plot feature, a layer gives one pen layer.
- **Pixel library icons, emoji and Openverse SVGs:** `layer.iconSource.url` (`main/icon-library-sheet.js:209`
  `iconSourceOf`) points at the original colour SVG. It's fetched, split by fill colour, and each colour becomes a
  pen. No tracing is needed.
- **Photos:** they need tracing into colour regions first. Sketch's Trace is **app code, not a shared package**
  (read at 627facd5):
  - `apps/trace/src/tracer.js` 1,520 B, a Worker wrapper.
  - `tracer-worker.js` 6,511 B, which loads **imagetracerjs 1.2.6 from the jsdelivr CDN** (`importScripts`,
    line 4). The rest of that file is Sketch's own option building and colour clamping.
  - `color-groups.js` 9,574 B: colour share, area and merging, `COLORS_MIN 2 / MAX 64 / DEFAULT 16`, pure, no DOM
    (tasks 1195/1199).
  - **The tracing engine is the public imagetracerjs library.** It's checked at the CDN: the file header says
    "The Unlicense / PUBLIC DOMAIN", and the file is 47,118 bytes with `Access-Control-Allow-Origin: *`.

  **Fred decided (2026-12-30): tracing is shared.**
  - Sketch's advisor will move Trace's pure logic (`tracer-worker.js`'s own code + `color-groups.js`) into
    **`packages/core/trace/`**, with imagetracerjs copied in (Unlicense). That happens after their current batch,
    not now.
  - b-spline consumes it exactly like plot: an exact copy in `core/trace/shared/`, the same sync script (one more
    path), `SOURCE.json` pinned at **`<SKETCH_SHA_WITH_CORE_TRACE>`**, a hash test and a golden test (a small
    fixture image gives the same colour regions).
  - b-spline's side adds only the Worker wrapper (pattern: `core/stl/import-client.js:17`) and the Convert-to-Plot
    UI.
- **The CDN in the Fusion palette:** the palette already needs internet. It loads three.js r128 from cdnjs
  (`bspline_gen_palette.html:26`), and the glTF loaders come from jsdelivr (`core/stl/gltf.js:20`). So a CDN
  tracer would work there online. Offline, it would fail together with the whole 3D view.
  - Still, keep it local. It's small, and a CDN copy can't be pinned by b-spline's gate the way a file in the repo
    can.
  - The shared `core/trace` copies imagetracerjs in, so b-spline loads it locally. That avoids an unmeasured
    question: whether a Worker started from the palette's local files can `importScripts` a CDN URL.
- **Grey-only Pixel layers:** one pen. Either a density hatch, with spacing from the grey level, or contour lines
  at set heights.
- **Prerequisite: keep the original colour image on Pixel imports.** Today `importHeightmap`
  (`main/height-panel.js:2000`) keeps only the greys.
  - The colour original would go in the blob store, like Meshes do (DESIGN.md), keyed on the layer. It's absent on
    old boards, so saved boards are unchanged.
  - The same record answers "show me the original from time to time": a view toggle on the layer.

### 3f. Resizing a Plot feature recalculates the plot (Fred's expectation)
- **Converted Plot features keep their SOURCE** (Vector shapes, the icon SVG, traced regions) plus each pen's fill
  and outline settings, never the hatch lines.
  - A resize re-runs the shared core: outlines, then fills at the pen-width spacing, then the drape. Same pattern as
    a Pixel layer's `vectorSource` re-rasterising on resize.
  - So spacing stays right at any size.
  - Saved data = source + settings, so a sync of the shared core that changes fills shows up in the golden pin
    (section 2) before any saved board changes.
- **An imported plot SVG is baked lines.** It can't be recalculated: resizing it stretches or crams the hatch,
  hence phase 2's "move + turn, no resize".
- **Importing Pen Plotter's saved document instead: not stable enough to depend on today** (read at 627facd5):
  - It's a sidecar inside a Sketch document (`doc.hosts.penplotter`, `apps/penplotter/src/plotter-doc.js`,
    `DOC_VERSION = 1`): art layers, toolpaths, `plotColors` (pens) and per-shape style records, keyed by shape id.
  - The shapes are mid-migration: `state.js:24-26` "COEXISTS with the art store (UNIFY-7 retires artLayers)".
    A toolpath can target the core sketch store directly.
  - The core document is changing in their current batch (1196: shape paint in `packages/core/document.js`).
  - Reading it would make b-spline re-implement their loader (`sanitizePens`, `sanitizeToolpaths`, the style
    model), and it would break at UNIFY-7.
- **What would work: a declared "plot source" inside the plot file.** A request to Sketch's advisor, **after
  batch-1196-1203**:
  - 1203 now versions the file (`PLOT_SVG_FORMAT = "sketch-studio-plot/1"`).
  - Next to the baked polylines, the SVG would carry a `<metadata>` JSON block, a versioned format of its own
    (e.g. `sketch-studio-plot-source/1`).
  - Per pen it holds: width, colour, closed regions as mm polylines, the `FILL_PATTERNS` id + params, and the
    outline style id + params. That's exactly the input `expandLayerWithFill` / `expandLayerOutline` take.
  - b-spline then re-runs the shared pipeline at any size. Any other reader, the LinuxCNC PLOT page included,
    ignores the metadata and draws the baked lines.
  - One file, one format version, nothing tied to Sketch's internal document. Until then, imported files stay
    "move + turn, no resize".

### 3g. What stays in Pen Plotter, and what is duplicated
- **Stays in Pen Plotter:** freehand drawing and shapes on paper, image tracing (Trace), colour mixing, paper
  sizes and paper fit, flat-paper DDCS G-code, palette editing, the plot file export.
- **Shared, not duplicated:** the fill, outline, optimize and clip code; each pattern's declared params; the
  plot-file format (`renderPlotSvg` on Sketch's side, `parsePlotSvg` on b-spline's).
- **Duplicated, and small:**
  - the fill-settings UI (b-spline's own pickers over the shared table);
  - path flattening (each app has its own browser sampler);
  - `PEN_WIDTH`, until Sketch moves it into `plot/`.

## 4. Phases

Sizes are rough, in agent working days, including tests. The order below puts the Fusion send right after
phase 2: phase 2 plus the send already puts Pen Plotter ink on a real carving.

| # | phase | size | what it gives | stop point |
|---|---|---|---|---|
| 2 | **(in flight)** import a plot file (as Plot pen layers if P is chosen), move + turn in the 2D editor (no resize), drape, 3D preview | - | the back half every later source reuses: lines in board mm, then `drapeLine`, then the overlay | none: it's useful on its own |
| 3 | **Fusion send** (`send_plot`, `fb_engine/plot_curves.py`, fitted splines per DESIGN.md), plus the acceptance check by ray cast | 2-3 d + a Fusion session | Pen Plotter files inked by Trace on the real model | **stop 1**: Fred plots a real board. If imported files cover what he wants, stop here and keep the copy unbuilt |
| 4 | **Shared copy** at `<SKETCH_SHA_AFTER_1196_1203>`: `core/plot/shared/` + `tools/sync-sketch-plot.mjs` + `SOURCE.json` + a vitest for the pins (hashes and golden fills) + the Clipper line in vitest.config.js | 1 d | the same fill code as Pen Plotter, offline, pinned | none (small, no UI) |
| 5 | **Fills** (after Q0): under P, pen layers get shapes + fill/outline and "bring Vector shapes into Plot"; under V, Vector layers get an ink setting; fills from the shared `FILL_PATTERNS` at board size, merged with imported lines into the phase-2 path | 4-6 d | b-spline's own artwork inked without leaving the app | **stop 2**: if Fred prefers drawing ink in Pen Plotter, stop at 4 |
| 6 | **Hatch spaced on the relief** (`core/plot/surface-hatch.js`, a per-fill choice "spacing: on the sheet / on the relief") | 2-3 d | even line spacing measured on the wood | **stop 3**: Fred's test ramp (Q3) shows the flat hatch already looks even; then skip it |
| 7a | later (photos need `core/trace` at `<SKETCH_SHA_WITH_CORE_TRACE>`): **keep Pixel originals** (colour image in the blob store, a view toggle), then **Convert to Plot** per source (3e), each keeping its source so a resize recalculates (3f): Vector, icons/emoji/Openverse SVG, grey Pixel, photos | 1 d + 2-3 d per source | every layer can become ink, at any size | each source is its own stop |
| 7b | later, after Sketch's batch: read the plot file's `plot-source` metadata (3f), so imported files resize too | 1-2 d (b-spline) | resizable imports | needs Sketch's yes |
| 7c | later: `.glb` download (web), Fusion acceptance on more boards, Fred's Pen Plotter palettes from the worker, the Job timeline's `plot` step | 1-2 d each | - | - |

**Risks**
- **A sync changes a saved board's ink.** The golden-fill pin fails, and the sync then ships with a `MIGRATIONS`
  entry, or with Fred's yes to the new look.
- **Clipper weight on phone:** 207 KB. Load it with `import()` when the panel opens, and add a loading card if
  the first fill takes long (rule 5).
- **Surface spacing on steep walls crams lines** (section 3a). On this board it's mild: at most 1.47 lines for
  every flat line. A wall at 70 degrees would need about 2.9, and the 0.5 mm pen would overlap itself. 
  Capping the factor is a guard, so it needs Fred's yes (Q4).
- **The spaced lines bend:** a flat run after a slope keeps a sideways shift. A visual call, shown in the picture.
- **Path flattening differs** between the apps: each has its own browser sampler. Vector fills compare their
  points against an SVG fixture, not against Pen Plotter.
- **Sketch's side moves `plot/` or renames exports.** Nothing breaks until the next sync, and then the pin test
  names the file. The optional Sketch test (`plot/` stays import-closed and DOM-free at load) keeps a sync cheap.
- **Licence mix:** the PolyForm Noncommercial copy sits in an MIT-marked repo. That's fine for Fred, who owns
  both, but the copy must keep its LICENSE (Q5).

## 5. Questions for Fred (one at a time, each A or B)

- **Q0. Where does ink live in b-spline?** Fred leaned toward P in chat (2026-12-30): its own feature, one layer
  per colour, each import or conversion a new Plot feature, converting a Vector layer vs a whole Vector feature
  handled differently. The advisor keeps this open until Fred confirms. Asked as two A-or-B steps:
  - First: A) ink is its own item in the layer list, like Bricks (P), or B) ink is a setting on the Vector layer
    that holds the shape (V)?
  - Then, only if the answer is "not yet": a plain Output panel for imported plot files only (O). Phases 2-3 are
    enough for that.
- **Q1. (Only under P.) When you bring a Vector shape into Plot to ink it, and you later change the shape in the carving:**
  - A) the ink stays as it was (a copy, like pasting into a new layer);
  - B) the ink follows the new shape (linked, like a stamp that updates).
- **Q2. When Pen Plotter's fill code improves, should b-spline pick it up?**
  - A) Only when we copy it over on purpose and check that your saved boards still ink the same (recommended).
  - B) Automatically, the moment Pen Plotter's website updates. That's faster, but a saved board's ink could change
    without warning, and it needs internet, even in Fusion.
- **Q3. Test ramp first.** Plot a 1 mm hatch with one pen on a scrap that has a 45-degree chamfer. Seen from the
  front, does the chamfer look:
  - A) lighter than the flat part (the lines spread, so spacing them on the relief is worth building);
  - B) the same (the pen's mark widens on the slope too; skip phase 6).
- **Q4. On a steep joint wall, a hatch spaced on the relief needs many lines squeezed into a short distance seen
  from above:**
  - A) draw them all (the wall comes out solid ink);
  - B) stop squeezing past a set amount (a limit, so the wall keeps some gaps).
- **Q5. The copied plotting code keeps Sketch Studio's non-commercial licence inside b-spline:**
  - A) OK as it is (you don't sell carvings);
  - B) relicense that folder of your own code as MIT, the same as b-spline.
- **Q6. An imported plot file (baked lines) and resizing:**
  - A) move + turn only, until Pen Plotter also writes the drawing's shapes into the file (then it resizes
    properly);
  - B) allow stretching it anyway, knowing the hatch spreads or crams with the size.
- **Q7. Hatch made in b-spline's Plot feature:**
  - A) spacing starts at the pen's width (Pen Plotter's rule);
  - B) a fixed starting spacing you set once for the board.
