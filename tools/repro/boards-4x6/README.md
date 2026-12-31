# 4x6 one-idea boards (claude 79-104)

The hand-written recipe generator that made the cloud boards "claude 79" to "claude 95" (2026-12-25), ported from a
scratch folder into the repo on 2026-12-31 to remake "claude 96" to "claude 104" (the filter-test boards Fred did not
like) as nine new one-idea boards.

Each board is one written idea (`theme` in `recipes.mjs`): a subject, and why the frame shape, the terrain texture and the
features serve it. The tool builds it in headless Chrome through the app's own UI and exported functions (New board,
4 x 6 in by value, frame template with Bars Off, Terrain, the filter and its Edit Filter rows, + Vector / + Pixel /
+ Bricks features), saves it with the app's own Save As, reloads the saved project in a new browser and shoots it.

Nothing reaches the real cloud: the page is served from loopback, where the app's API URL is a dead address, and an
in-page fake store answers the Save / Projects calls; any request to `*.workers.dev` is also failed by the harness.

## Requirements

- Node 22+ (global `fetch` / `WebSocket`), Python 3 (runs `tools/brick-matrix/serve.py`), Chrome or Edge.
- Run from any checkout: it serves THAT checkout's `bspline-frame-builder/` on a free local port.
- Settings (env, all optional):

| Variable | Default | What |
| --- | --- | --- |
| `BOARDS_OUT` | `tools/repro/boards-4x6/out` (gitignored) | where every output goes |
| `CHROME` | Chrome x64, Chrome x86, then Edge | the browser exe |
| `PYTHON` | `python`, else `py` | the static server's python |
| `BOARDS_STL_CACHE` | none | SMK mesh cache (`index.json` + `*.stl`); only the old mesh boards 85 and 88 need it |

## Run

All commands from the repo root. The run waits by itself while the bspline merge gate runs or with less than 4 GB
free RAM, writes the probe marker (`~/.bspline-status/probes/boards-4x6`), and starts its server and Chrome at
below-normal priority. Take the machine-wide CPU lock around it with `tools/heavy-run.sh` / `.ps1`.

One board (about 5-8 min with its reload check; give the lock 10):

```bash
tools/heavy-run.sh 10 node tools/repro/boards-4x6/build.mjs 99
```

```powershell
powershell -ExecutionPolicy Bypass -File tools\heavy-run.ps1 10 node tools/repro/boards-4x6/build.mjs 99
```

All nine new boards, one after the other in one process (about 60-75 min; give the lock 90):

```bash
tools/heavy-run.sh 90 node tools/repro/boards-4x6/build.mjs new
```

```powershell
powershell -ExecutionPolicy Bypass -File tools\heavy-run.ps1 90 node tools/repro/boards-4x6/build.mjs new
```

If `node` is not on Git Bash's PATH, give its full path (`"/c/Program Files/nodejs/node"`).
`build.mjs` takes numbers, ranges and `new` (= 96-104): `build.mjs 96 98 100-102`. `--no-reload` skips the reload check.
It exits 1 if any board failed; the others still build.

## Outputs (in `BOARDS_OUT`)

Per board, named `claude <N> 4x6 <title>`:

- `.json` - the saved project, exactly what the app's Save sent (load it in the app or upload it as a cloud project)
- `-thumb.jpg` - the app's own Save thumbnail (what the Projects list shows)
- `.png` / `-2d.png` - the reloaded board, 3D view and 2D editor; `.build.png` / `.build-2d.png` the same before saving
- `.top.png` - a shaded top-down heightmap (for judging relief, not a deliverable)
- `.report.json` - every step's result, the height range, the save, and the reload check (`reload.same` = the reloaded
  heights hash equals the built one; `reload.diff` = saved vs reloaded settings)
- `.state.json`, `.reloaded-svg.txt`, `art-<N>-*.svg` - debugging aids; `.error.png` only on a failure
- `pids.txt` - the server / Chrome PIDs this tool started (it kills only those)

## Contact sheet

```bash
python tools/repro/boards-4x6/sheet.py            # 96-104 thumbs + the 3 references -> <BOARDS_OUT>/contact-sheet.png
python tools/repro/boards-4x6/sheet.py --3d       # the reloaded 3D shots instead -> contact-sheet-3d.png
```

`ref/` holds three thumbnails of boards Fred liked from the first round (82 stained glass, 83 owl, 91 daisy meadow),
app renders saved by this same tool, so the new nine can be judged next to them.

## The nine new boards (96-104)

| # | Title | Idea | Content | Filter | Frame |
| --- | --- | --- | --- | --- | --- |
| 96 | shoal | thirteen fish swimming up toward the wave | Pixel | Microscopic | T8 Dipped Top + Left-Only Wave |
| 97 | scallop shells | big ribbed scallops washed up together | Pixel | Coral Reef | T23 Goblet |
| 98 | herringbone path | a brick path winding up in one S | Bricks | Cracked Rock | T4 Offset Hourglass |
| 99 | sundial court | a sundial on a pedestal in a square basketweave court, gate path in | Bricks + Pixel + Vector | Honeycomb Rock | T2 Narrow Neck |
| 100 | snowflake | one big flake on an ice hexagon, three falling | Vector + Pixel | Glacier Ice | T22 Diamond |
| 101 | pine cone | one big cone point up, fallen needles at its foot | Pixel | Mountain Ridges | T21 Spade |
| 102 | celtic plait | a three-strand plait swelling down a bell | Vector | Worn Rock | T7 Diamond-top Hourglass |
| 103 | dragonfly | one dragonfly, wings spread, tail down the board | Pixel | Smooth Hills | T12 Hourglass - Tapered sides |
| 104 | wheat sheaf | seven stalks tied at the waist | Vector + Pixel | Wind Dunes | T1 Hourglass |

Fred's rules they follow: calm terrain (filter strength 0.4-0.55, the texture smoothed under the subject), larger
features and not dense, a 4x6 carves shallow (surface 1 in, the subject 0.1-0.2 in over it), the board is never
resized (a New board set to 4 x 6 by value), no plot features.

## Files

- `build.mjs` - the runner; `lib.mjs` - browser, server, fake cloud, waits; `steps.mjs` - board steps (size, frame,
  terrain, thickness, editor, add feature, upload SVG); `noise.mjs` - filter + Edit Filter rows; `finish.mjs` - save,
  reload check, shots; `topview.mjs` - the shaded heightmap
- `recipes.mjs` - the recipes (79-94 as written then, 96-104 new) and the feature helpers (`pixel`, `vector`, `bricks`,
  `lattice`, `mesh`); `art.mjs` - vector drawings; `plants.mjs` - Pixel stroke builders; `shape.mjs` - a template's
  outline from the app's own frame engine (keeps subjects inside the shape)
- `outlines.mjs` - one PNG per frame template into `<out>/outlines`; `sheet.py` - the contact sheet

The 79-94 recipes are kept as written on 2026-12-25. Several use filters Fred removed on 2026-12-26 (Hand-Carved, Pond
Ripples, Draped Silk, Cracked Earth, Anatomical, Terraced Basalt) or Edit Filter rows renamed by the 2026-12-28 filter
rework (Faceted Stone, Wind Dunes, Mycelial Web), so they no longer rebuild as they looked (a renamed row stops the build
with "MISSING row"). There is no recipe 95 here: it was not in the scratch folder this was ported from.
