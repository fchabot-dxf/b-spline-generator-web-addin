/**
 * The website's Download ▾ menu (Fred 2026-11-30: "I'd put all download options in the same button for the web app"):
 * the header's #btnDownload opens one menu of every file the board downloads, declared here. Each entry's action is the
 * one the app already has -- nothing is re-implemented here:
 *   step / stepAll -- the STEP download with no dialog (main/export-flow.js downloadStep over STEP_VARIANTS): ONE file, the
 *           stamped solid with a stamp else the clean solid; All files: every variant the board can make, named by project;
 *   stepPick -- the export dialog (main/export-flow.js onGenerate: Clean / Stamped, surface / solid, SVG sketch);
 *   stl  -- the carved piece as one watertight STL (main/export-flow.js exportStl; Export Settings > STL Units);
 *   svg  -- the 2D drawing: every layer, the frame, the bricks one flat grey each (the editor's own Download SVG,
 *           editor/tools/action-tools.js downloadEditorSvg -- its button stays in the editor too).
 * Not here: the Pixel tab's Export heightmap (one height patch, needs that patch active: it stays in its tool), the
 * Fusion add-in installer (not a board file), Copy log (diagnostics). Inside Fusion's palette the header button stays
 * the one Send (its own Send ▾ menu), so this menu is the website's only.
 * The menu itself is the header's one menu mechanism (main/header-controls.js bindHeaderMenu, the Send ▾ menu's).
 */
import { downloadName, sanitizeFileName } from '../core/download-name.js';
export const DOWNLOAD_FORMATS = Object.freeze([
  Object.freeze({ id: 'step', label: 'STEP', title: 'One STEP file: the stamped solid when the board has a stamp, else the clean solid' }),
  Object.freeze({ id: 'stepAll', label: 'All files', title: 'Every STEP file the board can make (clean / stamped, solid / surface) and the sketches' }),
  Object.freeze({ id: 'stepPick', label: 'Choose STEP files…', title: 'Pick the bodies in the export dialog' }),
  Object.freeze({ id: 'stl', label: 'STL', title: 'The carved piece as one closed STL (top, back, walls; trimmed to the frame) at the Export resolution, in Export Settings’ STL units' }),
  Object.freeze({ id: 'svg', label: 'SVG (2D drawing)', title: 'The 2D drawing: every layer, the frame and the bricks' }),
]);
/** A format's menu item id (the matrix and the tests tap these). */
export const downloadItemId = (formatId) => `downloadFormat_${formatId}`;
export const DOWNLOAD_MENU_ID = 'downloadFormatMenu';

/**
 * ONE FEATURE's own file (Fred 2026-12-25, "Can we save each feature image file independently" -- "Oui dans chaque
 * feature"): a feature row's menu (both lists: main/layer-stack.js EDITOR_TREE menu, entry 'download') downloads that
 * feature alone, by its type. Each entry REUSES the exporter the app already has; nothing is re-implemented here:
 *   draw     Vector: the SVG download (editor/editor-io.js saveSvgDownload) of that feature's layers only (`layerIds`);
 *   brick    Bricks: the same SVG download of the brick layers only, painted in the Colour look (`look: 'colour'`: each
 *            brick its role colour, core/bricks/palette.js paletteOf; the grout its own colour; the brick face inset by its
 *            element's paint edge) whatever look the board shows -- the brick 2D print;
 *   lattice  Lattice: the same SVG download of its kind layers only (Rails, Ties, Nodes, a Shape Lattice's Contour), each
 *            piece in the colour it is drawn in;
 *   height   Pixel: the patch's 16-bit grey heightmap PNG (main/height-panel.js exportHeightmap, `patchId`; its own card).
 *   plot     Plot: its pens' ink as a Pen Plotter plot file (main/plot-send.js plotFeatureSvg: core/plot/shared/svg renderPlotSvg,
 *            the board as the sheet), which '+ Add feature' > Plot reads back as the same pens.
 * Not here: Mesh (STL) -- the app does not keep the imported file's bytes (only a decimated copy in the record and, this
 * session only, the welded mesh), so there is no original to give back; a type absent here shows no Download entry.
 *   ext / type  the file's extension and MIME type
 *   stage       the loading card shown while it is written (core/loading-signal.js), null = the exporter shows its own
 *   make(f)     resolves to the file's bytes (a string or a Uint8Array) or null (nothing to save); `f` = the feature as
 *               main/layer-stack.js featureOfRow gives it: { type, key, name, layerIds, patchId }
 */
const featureSvg = (opts = {}) => async (f) => {
  const ed = typeof window !== 'undefined' ? window.svgEditor : null;
  return ed && typeof ed.saveSvgDownload === 'function' ? (await ed.saveSvgDownload({ ...opts, layerIds: f.layerIds })) || null : null;
};
const SVG_TYPE = 'image/svg+xml;charset=utf-8';
export const FEATURE_DOWNLOADS = Object.freeze({
  draw: Object.freeze({ ext: 'svg', type: SVG_TYPE, stage: 'featureDownload', make: featureSvg() }),
  brick: Object.freeze({ ext: 'svg', type: SVG_TYPE, stage: 'featureDownload', make: featureSvg({ look: 'colour' }) }),
  lattice: Object.freeze({ ext: 'svg', type: SVG_TYPE, stage: 'featureDownload', make: featureSvg() }),
  height: Object.freeze({ ext: 'png', type: 'image/png', stage: null, async make(f) {
    const hp = await import('./height-panel.js');
    const out = await hp.exportHeightmap({ patchId: f.patchId, download: false });
    return out ? out.bytes : null;
  } }),
  plot: Object.freeze({ ext: 'svg', type: SVG_TYPE, stage: 'featureDownload', async make(f) {
    return (await import('./plot-send.js')).plotFeatureSvg(f.key);
  } }),
});
/** The menu entry's label. */
export const FEATURE_DOWNLOAD_LABEL = 'Download';
/** The file's name: '<board name> - <feature name>.<ext>' (core/download-name.js; no project name: 'B-Spline - <feature>'). */
export function featureFileName(boardName, featureName, ext) {
  const feature = sanitizeFileName(featureName) || 'Feature';
  return downloadName(feature, ext, boardName, `B-Spline - ${feature}.${ext}`);
}
/** Hand `bytes` to the browser as `fileName` (the page's FileSaver saveAs when loaded, else a link's download). */
export function saveFile(bytes, fileName, type) {
  const blob = new Blob([bytes], { type });
  if (typeof saveAs === 'function') { saveAs(blob, fileName); return; }
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
/** Download feature `f` (main/layer-stack.js featureOfRow) as its type's file (FEATURE_DOWNLOADS), behind its loading card.
 *  `boardName` defaults to the open project's. Resolves to { fileName, bytes } or null (no entry for its type, nothing to save). */
export async function downloadFeature(f, { boardName } = {}) {
  const D = f && FEATURE_DOWNLOADS[f.type];
  if (!D) return null;
  let bytes = null;
  const work = async () => { bytes = await D.make(f); };
  if (D.stage) { const { withLoadingStage } = await import('../core/loading-signal.js'); await withLoadingStage(D.stage, work); } else await work();
  if (bytes == null || bytes === '') return null;
  const board = boardName !== undefined ? boardName : (await import('./cloud-project-manager.js')).currentProjectName();
  const fileName = featureFileName(board, f.name, D.ext);
  saveFile(bytes, fileName, D.type);
  return { fileName, bytes };
}
