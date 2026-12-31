// Public surface for the vpype pipeline, relocated to #core/plot (PP-2a). Import from here, not individual files.
// PURE + app-agnostic (north star #6): imports stay within #core/plot; the one DOM touch (fromPath) is guarded.

export { shapeToPolyline } from "./polylines/index.js";
export { linemerge, linesort, linesimplify, optimize } from "./optimize/index.js";
export { renderGcode } from "./gcode/render.js";
export { coerceParam, resolveParams, sanitizeParams } from "./params.js";   // TASK 453: the one validate helper
export { MACHINE_FIELDS, TOLERANCE_FIELD } from "./gcode/params.js";        // TASK 453: declared machine fields
export { DDCS } from "./gcode/profiles.js";   // PP-2a: the declared machine profile (injection-ready for PP-4)
export { buildZip } from "./zip/index.js";
export { renderPlotSvg, PLOT_SVG_FORMAT, NO_PEN_NAME, NO_PEN_COLOR } from "./svg/index.js";  // TASK 1192: plottable per-pen SVG (mm, Y down)
export {
    flattenToolpath,
    optimizePolylines,
    toolpathToPolylines,
    toolpathToGcode,
    toolpathToGcodeSections,
} from "./pipeline.js";
