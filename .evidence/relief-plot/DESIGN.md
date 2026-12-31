# Draw on relief: phase 1 design (2026-12-30, mock only, nothing ships)

**What it does.** A spring pen draws a plot file's lines on the carved relief. Fred makes the toolpath in Fusion CAM,
not in this app:
1. The app drapes the plot SVG straight down (plan view) and previews it in 3D.
2. In Fusion, the app sends the draped lines as 3D sketch curves, one sketch per pen.
3. Fred puts a CAM **Trace** on those curves, in the carving's own setup and WCS, and posts with his LinuxCNC post.
On the website, a `.glb` shows the relief with the coloured lines. Direct G-code is optional and later.

**Input format.** The input is Sketch-Studio's plot SVG (packages/core/plot/svg/index.js `renderPlotSvg`):
`<svg width="Wmm" height="Hmm" viewBox="0 0 W H">`, so 1 unit = 1 mm, with Y pointing down.
- Each pen is one `<g data-pen-name="…" stroke="#rrggbb" stroke-width="w" fill="none">`, holding `<polyline points>`.
- `parsePlotSvg` reads the name, the colour and **`stroke-width` as the pen's real line width in mm**. If the
  attribute is missing it uses `PLOT_DRAPE.penWidthMm` = 0.5.
- Today Sketch-Studio writes 0.5 on every pen. Its advisor is changing it to each pen's own width; nothing here
  needs to change for that.
- The 3D ribbons and the 2D overlay draw each pen at that width. In the sample, Blue is 0.5 mm and Green 0.8 mm.
- The sheet maps onto the board in `sheetToBoard`: the top-left corner on the back-left corner, 1:1.

**Height source: the exact B-spline, not the grid.** The STEP uses the heights grid as the *control points* of a
bicubic B-spline (stepWriter.js; step-frame-cut.js `topSurfaceAsWritten`). Fusion carves that surface. The 3D view
draws flat triangles through those control points. `core/plot/relief-drape.js reliefSampler` solves (u, v) at (x, y)
with `solveXY` and evaluates the surface Fusion carves; its difference from `evalBSplineSurface` is under 1e-9 in.
Measured on template_3 7x9, Stepped arch + Rosette, 0.05 in grid, 122,860 points spaced 0.5 mm on the panel
(phone/facts.json). Bilinear interpolation on the grid sits this far from the exact surface: mean 0.054 mm,
median 0.018 mm, p99 0.37 mm, **max 0.76 mm**, at brick edges and grout joints. The triangles give the same.
The exact evaluation costs 2.2 us a point. Rounding to the STEP's 6 decimals changes nothing. **Use the exact
surface.**

**Drape.** Each line is cut into pieces of 1 mm or less. A piece is split again while the surface under its 1/4,
1/2 or 3/4 point is more than 0.02 mm off the chord (smallest piece 0.05 mm). A point steeper than 35 deg is marked
"steep" (detection only). All defaults are in one table, `PLOT_DRAPE`. The sample: 33 lines, 2,474 points, 235 of
them steep (all in joints). The drape takes 11 ms.

**Sending to Fusion: fitted splines, not lines.** Each draped line is split where the plan line turns more than
25 deg, so letter corners stay sharp. Each piece becomes one `sketchFittedSplines.add()` through its draped points,
given as `Point3D`s in cm, with real z. A Fusion sketch keeps 3D curves off its plane.
- The sample makes 44 splines (2,485 fit points). Lines would need 2,441 `sketchLines.addByTwoPoints()` calls.
- I measured a chord-length cubic through the same points. It sits within 0.031 mm of the relief (p99 0.003 mm)
  and within 0.011 mm of the plan line. Fusion's own fit is assumed to behave alike; that is not measured.
- Cost: one API call per spline, with `isComputeDeferred` set as in sketch_manifest_builder.py. Lines would cost
  one call per segment, thousands of calls. Neither cost is measured in Fusion yet: the advisor should time both
  on a scratch doc.
- Use lines only for a piece with fewer than 4 points.
- Send the curves ON the surface. The press is Trace's axial offset (-0.5 mm), so Fred tunes it in CAM without
  sending again. Fusion's Trace links handle pen-up (retract and clearance heights).
- Payload: about 60 KB of JSON for the sample. Large files use the existing 256 KB chunking.

**Who receives it in the add-in.** A new palette action `send_plot`, separate from the Send. Precedent:
`send_frame` / `delete_frame`. A full Send rebuilds bodies and clears the CAM, and the plot is added after carving.
- `b-spline-gen.py _handle_send_plot`: finds the Stamped component (`_find_stamped_component`). It deletes the
  older "Plot · <pen>" sketches there, then makes one sketch per pen. It must never raise.
- The pure rows live in a new `frame-builder/fb_engine/plot_curves.py` (key `plotCurves`, sketch prefix, unique
  names), shaped like `fb_engine/mesh_outlines.py`, with its own fake-adsk tests.
- The curves use the Send's board coordinates (z-up, inches to cm). So they sit in the carving's WCS, with no
  offset maths.

**Mapping onto the Fusion model: one function.** There is no transform on the Python side. The carving body's
coordinates are set entirely in JS:
- `core/coords.js COORD_SYSTEM.transformPoint(x, y, z, P.exportOrientation)` turns a board point into a STEP point.
  stepWriter.js applies it to every control point (`mapPt`). It is the identity for `'z-up'`, the default, and gives
  `[x, z, -y]` for `'y-up'`.
- Origin: the board's CENTRE. Y points up, toward the back edge. The editor's and the plot's Y-down is flipped
  exactly once, in `sheetToBoard` (relief-drape.js), which mirrors the add-in's `_to_svg` in the pull path
  (b-spline-gen.py ~2503).
- Z: height above the carve floor (z = 0). The stock top is z = `P.carveZ`, not 0. There is no prescale:
  board-scale.js changes the content, never the export.
- Units: the STEP declares inches, and Fusion's importer turns them into cm.
- The body is imported with an identity matrix into "B-Spline Set" (`importToTarget`, ~2834). Any board offset
  (`_create_board`, +X) is on the occurrence, so it applies equally to anything in the same component.

Rule for the pen curves:
1. In JS, every draped point goes through that same `COORD_SYSTEM.transformPoint(..., P.exportOrientation)` before
   it is sent.
2. In Python, the curves go into the Stamped component (the body's own), in a sketch on that component's
   `xYConstructionPlane`, so sketch space is model space. The only operation is the in -> cm step, using a named
   constant (`IN_TO_CM` as in sketch_manifest_builder.py). No offsets, no flips.

**Acceptance check (later, in Fusion, by the advisor).**
- Send a test plot of crosses at the board centre and 5 mm inside each corner, plus the sample.
- For N = 200 points per pen sketch, spaced evenly along each curve by length: cast a ray straight down onto the
  Stamped body (`component.findBRepUsingRay`, direction -Z, faces). Record dz = curve z - hit z, and compare the
  point's xy with the app's draped xy.
- Pass when:
  - at fit points, |dz| <= 0.005 mm;
  - between fit points, |dz| <= 0.05 mm;
  - xy off by <= 0.001 mm;
  - the back-left cross lands at (-W/2 + 5 mm, +H/2 - 5 mm) (Y flip and origin).
- With press option B, the expected dz is -press, with the same tolerances. A ray that misses (off the panel) fails
  the check.
- Report max, p99 and the worst point. Save the shot to shots/<seat>.

**Where it lives in the app.** It is not a Feature, because the heights never change. It is an Output step:
- add a `panel-plot` section ("Draw on relief") to the `output` branch of `SIDEBAR_TABS`. It holds: load a plot
  file, steep limit, show in 3D, Send pen lines (Fusion) or Download .glb (web);
- a 3D overlay module, `core/preview/plot-overlay.js`;
- a 2D overlay over the editor board, never saved into the sketch;
- later, the Job timeline gets a last step kind `plot`.
- The 3D view shows the grid triangles, so the preview draws each line at max(true surface, shown mesh) + 0.1 mm.
  The curves sent to Fusion always use the true surface.

**Board data.** One new key, `P.plot`, absent by default: `{ fileId (blob-store, like Meshes), steepDeg, show }`.
Saved boards are unchanged and need no migration.

**The .glb (website).** It is binary glTF 2.0. Load three r128's `GLTFExporter` on first use, through the CDN
table in `core/stl/gltf.js`. The axes follow `GLTF_TO_BOARD` (+Z is the relief height), in metres. Nodes:
- `Relief`: the panel's triangles as the STL cuts them, wood colour, or the colour drape as a texture;
- one node per pen, `Pen · Blue` and so on: ribbons at the pen's own width (its stroke-width), unlit, in the pen colour;
- `Steep`: the red pieces, a node of their own, so a viewer can hide them.
Lines are sent as ribbons (triangles), not glTF LINES, because most viewers draw LINES 1 px wide. The sample is
about 1 MB.

**Open questions for Fred**
1. Press: A) curves on the surface, press set as Trace's axial offset. B) Curves already pushed down by the press.
   Which one?
2. Steep spots: A) draw them and only show them red. B) Leave them out of the curves (the pen lifts). Which one?
3. Placing the plot: A) the sheet is the board, 1:1 (as in the mock). B) Place, scale and turn it in the app.
   Which one?
4. Curves: A) fitted splines, split at corners (44 entities in the sample). B) Plain lines, one per piece (2,441).
   Which one?

## Phase 2: built (branch relief-plot, 2026-12-30)

Fred's answers: import the plot SVG and place it on the board (Q3 = B); the advisor held the resize, so it is **move + turn
only, at 100 % (1 mm = 1 mm)**. A fresh import is centred on the board (the drawing's own box, not the sheet) and never fitted.

- **Board data.** `P.plot = { svg, name, at: [X, Y], turn, scale, show }` (core/plot/plot-place.js). `DEFAULT.plot = null`,
  so a board saved before this loads with no drawing. The heights never read it: tests/plot-saved-board-pin.test.js pins
  'claude 14' byte-identical, with and without a drawing. The file text is kept inline (the phase 1 note said blob-store;
  the blob store is list-based, so inline for now. A big plot file makes the saved board and each undo snapshot bigger).
- **Entry point: NOT decided (WIP, advisor 2026-12-30).** The Output section was unwired after the advisor's note; Fred is
  still choosing (Output section / Vector layer / a Plot feature type in the stack). The work is in main/plot-controller.js
  (import, Show, Remove, the editor's place, the 3D, `onPlotChange` for any UI); the controls are main/plot-controls.js
  `mountPlotControls(container)`, mounted nowhere yet. The phase2/ shots were taken with the first Output-section mount
  (commit beab4936).
- **Editor.** EDITOR_TABS 'plot' (no tab button), gesture mode 'plotPlace' (editor/editor-plot-tool.js). The box is the
  Vector Select's (transformHandleLayout / hitTestHandle) over the place in layer-place terms: drag inside = move, the knob
  = turn (Shift 15 deg). The corner squares stay coded but off (`PLOT_PLACE.scaleHandle = false`). The drawing shows on
  every tab at real pen widths; faded when Show is off, on the plot tab only.
- **3D.** TerrainPreview.setPlotDrawing(pens): draped again at each update / frame change against the 3D view's heights,
  cut at the panel trim, ribbons at pen width, steep runs red, hops dashed (core/preview/plot-overlay.js). Over
  PLOT_DRAPE.syncMaxPathMm (4 m of line) it drapes behind the 'plotDrape' card.
- **Scale to fit.** BOARD_SCALE_TYPES 'plot': the centre follows the board (position only, for now).
- **Not yet.** The Fusion send (phase 3). A move / turn inside the editor has no undo step of its own.

## Phase 2b: Plot is a feature type (2026-12-30, the advisor's brief + Fred's answers)

The section above is superseded where it differs:

- **Board data.** `P.plotLayers = [Plot, ...]` (DEFAULT `[]`; `P.plot` is gone). A Plot: `{ id, name, at, turn, scale, show,
  steep, sheet, source, pens }`; a pen layer: `{ id, name, colour, widthMm, lines (mm, Y down), visible }`, whatever its
  source. The SVG text is no longer kept: the pens are. Placement is the Plot's (one move / turn for all its pens).
  tests/plot-saved-board-pin.test.js now pins 'claude 14' with `plotLayers` absent, and with two Plots on it.
- **Stack.** FEATURE_TYPES.plot (theme hue 232, Lucide `pen` icon, CARD_SCOPES, FEATURE_ADD_TYPES last). Rows keyed
  `plot:<id>`, listed after every stamped item, never written into P.layerOrder; STACK_DROP_RULES `plotAboveThicken`
  refuses a Plot row below the Thicken line. Pen layers are the fold-open rows (`PLOT_PEN_ROWS = 'layers'`; 'folded' puts
  them back into one row), each with an eye, Rename, Move up / down. The Plot row: Rename, Delete, no eye. Its card: Preview
  (On / Off) and Steep spots (Marked / Off), no Stamp box, Edit in 2D.
- **Add.** '+ Add feature' > Plot opens the file picker; each imported file is a NEW Plot (Fred: separate layer per colour,
  a new feature per import). A file without lines says why (toast) and adds nothing.
- **Editor.** The plot tab (feature 'plot') draws every Plot; the box is the active Plot's (the row picked). Every move /
  turn is ONE editor undo step (the 'plotLayers' undo part rides in the editor's entries); outside the editor every change
  is one global step.
- **Not yet.** Sending a Vector / Pixel layer to a Plot; drawing new pen lines inside a Plot; the Fusion send (phase 3).
- Shots: plot-feature/{phone,desktop} (plot-feature/shots.mjs), facts.json beside them.
