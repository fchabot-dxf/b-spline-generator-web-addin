// When the merge gate runs the Brick matrix (tools/brick-matrix/run.mjs --only-if-changed <base>): only if
// the merge touches one of these. Declared here so it is data, not anyone's memory (advisor, 2026-10-04:
// the full matrix is too slow for every merge).
// Each entry is a path PREFIX, repo-relative, forward slashes.
export const BRICK_MATRIX_GATE_PATHS = [
  'bspline-frame-builder/b-spline-gen/html/main/brick-panel.js',
  'bspline-frame-builder/b-spline-gen/html/main/brick-frame-panel.js', // its frame controls
  'bspline-frame-builder/b-spline-gen/html/main/brick-accent-panel.js', // its accent controls
  'bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js',
  'bspline-frame-builder/b-spline-gen/html/main/app-init.js',
  'bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js',
  'bspline-frame-builder/b-spline-gen/html/main/global-events.js',
  'bspline-frame-builder/b-spline-gen/html/editor/',           // the whole editor (brick tool, layers, stripe, io)
  'bspline-frame-builder/b-spline-gen/html/core/bricks/',
  'bspline-frame-builder/b-spline-gen/html/core/state.js',
  'bspline-frame-builder/b-spline-gen/html/core/flatten-band', // the Flatten band (groups/flatten-band.mjs), + its outline
  'bspline-frame-builder/b-spline-gen/html/core/terrain.js', // the terrain (groups/texture-relief.mjs, flatten-band.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/texture-relief.js', // Terrain Texture > Relief (groups/texture-relief.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js', // the Plant panel's leaf (groups/texture-relief.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/plant-ui.js', // the Plant panel (groups/texture-relief.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/control-groups.js', // its rows + the Follow checkboxes (groups/texture-relief.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/clip-stock-top.js', // Stock > Flatten above the stock top (groups/clip-stock-top.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/terrain-shape-flat.js', // its buttons + Flat (no hills)'s greyed rows
  'bspline-frame-builder/b-spline-gen/html/main/height-panel.js', // the Pixel tab's tools (groups/pixel.mjs: the Stamp)
  'bspline-frame-builder/b-spline-gen/html/core/height/', // the Pixel dab + the stamp shapes (groups/pixel.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/engine/',
  'bspline-frame-builder/b-spline-gen/html/core/stamp/', // the Vector stamp masks every carved layer's 3D reads
  'bspline-frame-builder/b-spline-gen/html/core/coords.js',
  'bspline-frame-builder/b-spline-gen/html/main/export-flow.js', // Download ▾ > STL (groups/stl-export.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/stl-writer.js', // the STL it saves (groups/stl-export.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/download-menu.js', // the website's Download menu (groups/stl-export.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/header-controls.js', // its one header-menu mechanism (groups/stl-export.mjs)
  'bspline-frame-builder/b-spline-gen/html/core/header-faces.js', // the Download button's face (groups/stl-export.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/esp-panel', // the ESP board link: its Canvas role replays strokes on the editor (groups/esp-canvas.mjs), its sidebar hide (groups/esp-sidebar.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/easy-', // easy mode: its tier + view (groups/easy-mode.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js', // the tabs easy mode's view is generated from (groups/easy-mode.mjs)
  'bspline-frame-builder/b-spline-gen/html/main/icon-select.js', // the one picker: every brick picker's grid in the window (groups/layout.mjs PICKER_FIT)
  'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html',
  'bspline-frame-builder/styles/',
  'tools/brick-matrix/',
];

export const touchesBrickMatrix = (changedPaths) =>
  changedPaths.some((p) => BRICK_MATRIX_GATE_PATHS.some((prefix) => p.replace(/\\/g, '/').startsWith(prefix)));
