# LinuxCNC 3D plot preview sample (DRAFT, 2026-12-30)

**Z above the carve floor is NOT a machine height. This file is for the preview only; nothing here may be used to move the machine. The real moves come from Fusion's G-code (Trace).**

- **Board:** Fred's saved project `8.0625x13second` (8.0625 x 13 in = 204.788 x 330.2 mm, stock 1.5 in = 38.1 mm). This is a read-only copy; nothing was re-saved.
- **Frame (both files):** millimetres. The origin (0, 0, 0) is the board centre, on the carve floor. +X points right, +Y toward the back edge, +Z up. The board spans X -102.394..102.394 and Y -165.1..165.1. The floor is Z 0, the highest point is Z 32.375 and the stock top (carveZ) is Z 38.1.
- **relief.stl:** binary STL in mm, z-up, 99,735 triangles. It is the app's own STL export (Download > STL: grid 163 x 261 at 0.05 in, 170,168 triangles), reduced with the app's own `decimate` (core/stl/mesh.js). Compared with the full export, the largest height deviation is 0.524 mm (p95 0.114, median 0.019 mm). The reduced mesh has 26 open edges, so it is not watertight; the full export is.
- **plot3d.json:** `bspline-relief-plot/1`, DRAFT and not frozen. It holds 3 pens in plotting order. Each pen is one Vector layer of the saved drawing: Layer 1 blue, Layer 2 red, Layer 3 green, each 0.5 mm wide (21 polylines in all). The points come from `drapeLine` and lie exactly on the carved top B-spline, the surface the STEP writes, at the same grid as the STL. There is no pen press, no lift, no pen-up moves and no feeds.
- **Line-up:** the STL and the lines share one frame, so no transform is needed.
- **Check point:** pen "Layer 1" at x 13.600, y -128.269, z 28.254. The STL under that point is z 28.259 (reduced) and 28.285 (full export).
- **Ray-cast:** 50 random pen points were cast straight down. The largest gap is 0.375 mm against relief.stl and 0.205 mm against the full export (median about 0.07 mm). The 0.05 mm target is NOT met: the STL's triangles join the grid points, and the B-spline bends between them, most on the carved ridges.
- **Fusion origin:** the STEP body the app sends to Fusion uses this same frame. Where the CAM WCS is set in Fusion is not known here.
- **Rebuild:** `node make_sample.mjs <outdir> <http port> <cdp port> <snapshot.json> <name>` (see its header). check.json holds every measured number.
