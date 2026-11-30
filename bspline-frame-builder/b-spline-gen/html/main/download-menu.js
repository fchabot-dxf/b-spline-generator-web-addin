/**
 * The website's Download ▾ menu (Fred 2026-11-30: "I'd put all download options in the same button for the web app"):
 * the header's #btnDownload opens one menu of every file the board downloads, declared here. Each entry's action is the
 * one the app already has -- nothing is re-implemented here:
 *   step -- the export dialog (main/export-flow.js onGenerate: Clean / Stamped, surface / solid, SVG sketch), unchanged;
 *   stl  -- the carved piece as one watertight STL (main/export-flow.js exportStl; Export Settings > STL Units);
 *   svg  -- the 2D drawing: every layer, the frame, the bricks one flat grey each (the editor's own Download SVG,
 *           editor/tools/action-tools.js downloadEditorSvg -- its button stays in the editor too).
 * Not here: the Pixel tab's Export heightmap (one height patch, needs that patch active: it stays in its tool), the
 * Fusion add-in installer (not a board file), Copy log (diagnostics). Inside Fusion's palette the header button stays
 * the one Send (its own Send ▾ menu), so this menu is the website's only.
 * The menu itself is the header's one menu mechanism (main/header-controls.js bindHeaderMenu, the Send ▾ menu's).
 */
export const DOWNLOAD_FORMATS = Object.freeze([
  Object.freeze({ id: 'step', label: 'STEP…', title: 'STEP files: pick the bodies in the export dialog' }),
  Object.freeze({ id: 'stl', label: 'STL', title: 'The carved piece as one closed STL (top, back, walls; trimmed to the frame) at the Export resolution, in Export Settings’ STL units' }),
  Object.freeze({ id: 'svg', label: 'SVG (2D drawing)', title: 'The 2D drawing: every layer, the frame and the bricks' }),
]);
/** A format's menu item id (the matrix and the tests tap these). */
export const downloadItemId = (formatId) => `downloadFormat_${formatId}`;
export const DOWNLOAD_MENU_ID = 'downloadFormatMenu';
