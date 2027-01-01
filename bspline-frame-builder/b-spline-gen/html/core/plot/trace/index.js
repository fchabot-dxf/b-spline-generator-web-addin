/**
 * packages/core/trace/index.js — Public entry point for shared bitmap-to-SVG tracing and colour grouping.
 *
 * Pure ES modules, zero DOM dependencies, offline (uses vendored imagetracerjs@1.2.6, Unlicense / public domain).
 * Runs identically in Node, browser main threads, and module Web Workers.
 *
 * ── Data Shapes ───────────────────────────────────────────────────────────────────────────────────────────────
 *   ImageDataLike : { data: Uint8ClampedArray | Uint8Array | number[], width: number, height: number }
 *   TraceParams   : { threshold: number, blur: number, colorMode: 'bw' | 'color', colors?: number,
 *                     simplify?: number, smooth?: number, outlineOnly?: boolean }
 *   PaletteEntry  : { hex: '#rrggbb', share: number (0..100), area: number, pathCount: number }
 *   ColorMerge    : { target: '#rrggbb', members: '#rrggbb'[] }
 *   ColorGroup    : { id: '#rrggbb', target: '#rrggbb', members: '#rrggbb'[], share: number,
 *                     area: number, pathCount: number, memberCount: number, merged: boolean }
 *
 * ── Tracing Pipeline API ──────────────────────────────────────────────────────────────────────────────────────
 *   ImageTracer                                 — vendored imagetracerjs@1.2.6 instance
 *   DEFAULT_TRACE_PARAMS                        — default TraceParams ({ threshold:128, blur:0, colorMode:'bw',
 *                                                 colors:16, simplify:0, smooth:0, outlineOnly:true })
 *   traceImageData(imageData, params)           -> { svgStr: string, palette: PaletteEntry[] }
 *                                                 Runs threshold/outlineOnly (in B&W, mutating imageData.data in place
 *                                                 to avoid duplicating large pixel buffers), builds ImageTracer options,
 *                                                 traces to SVG (+ palette in Color mode), and ensures a viewBox.
 *   buildOptions(params)                        -> ImageTracer options object
 *   applyThreshold(imgData, threshold)          -> void (mutates imgData.data in place to 0/255 RGBA)
 *   applyOutlineOnly(imgData)                   -> void (fills interior white holes black in place)
 *   ensureSvgViewBox(svgStr)                    -> string (adds viewBox="0 0 w h" if missing)
 *   tracedPathArea(path)                        -> number (exact closed area of L/Q segments via Green's theorem)
 *   rgbObjToHex({ r, g, b })                    -> '#rrggbb'
 *   extractPaletteFromTracedata(tracedata)      -> PaletteEntry[] (sorted descending by share)
 *
 * ── Colour Groups & Merge API ─────────────────────────────────────────────────────────────────────────────────
 *   COLORS_MIN (2), COLORS_MAX (64), COLORS_DEFAULT (16), MERGE_MATCH_TOLERANCE (24)
 *   clampColors(value)                          -> integer in [2, 64] (default 16)
 *   rgbToHex(r, g, b)                           -> '#rrggbb'
 *   hexToRgb(hex)                               -> { r, g, b } | null
 *   normalizeHex(color)                         -> '#rrggbb' | null (accepts #rgb, #rrggbb, rgb()/rgba())
 *   rgbDistance(hexA, hexB)                     -> Euclidean RGB distance (or Infinity)
 *   normalizeMerges(raw)                        -> ColorMerge[]
 *   mergeManyInto(merges, sourceTargets, dest)  -> ColorMerge[] (keeps destination colour)
 *   mergeGroups(merges, sourceTarget, dest)     -> ColorMerge[]
 *   separateGroup(merges, targetHex)            -> ColorMerge[]
 *   reconcileMerges(palette, savedMerges, tol?) -> ColorMerge[] (matches shifted palette colours within RGB tol)
 *   buildColorGroups(palette, merges)           -> ColorGroup[] (sorted descending by share)
 *   buildColorMap(merges)                       -> Map<fromHex, toHex>
 *   recolorSvg(svgString, merges)               -> string (recolours merged fill/stroke attrs without re-quantizing)
 *   collectSvgColors(svgString)                 -> '#rrggbb'[] (sorted unique path fill colours)
 */

export { default as ImageTracer } from './vendor/imagetracer.js';
export {
  DEFAULT_TRACE_PARAMS,
  buildOptions,
  tracedPathArea,
  rgbObjToHex,
  extractPaletteFromTracedata,
  applyThreshold,
  applyOutlineOnly,
  ensureSvgViewBox,
  traceImageData,
} from './trace-image.js';
export {
  COLORS_MIN,
  COLORS_MAX,
  COLORS_DEFAULT,
  MERGE_MATCH_TOLERANCE,
  clampColors,
  rgbToHex,
  hexToRgb,
  normalizeHex,
  rgbDistance,
  normalizeMerges,
  mergeManyInto,
  mergeGroups,
  separateGroup,
  reconcileMerges,
  buildColorGroups,
  buildColorMap,
  recolorSvg,
  collectSvgColors,
} from './color-groups.js';
