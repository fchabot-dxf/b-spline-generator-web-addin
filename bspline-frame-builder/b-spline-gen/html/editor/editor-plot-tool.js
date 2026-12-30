/**
 * editor/editor-plot-tool.js -- "Draw on relief" (Fred 2026-12-30): the plot drawing's placement as an editor gesture MODE
 * ('plotPlace', declared in main/editor-tabs.js EDITOR_TABS plot.modes; main/global-events.js drops it on a switch to another
 * tab). `pt` is the editor's own point (board inches, y down) after its pan / zoom.
 *
 * The editor never knows what the plot drawing is (editor/ never imports main/): main/plot-controller.js sets `editor._plotTool` =
 * { start(pt, e) -> true when a move / turn began, move(pt, e), end(), hover(pt), cancel() } -- the same hand-off as
 * editor._heightTool (editor/editor-height-tool.js).
 */
export const plotPlaceHandler = {
  start(editor, pt, e) {
    const t = editor._plotTool;
    editor._isDrawing = !!(t && t.start(pt, e));
  },
  update(editor, pt, e) {
    if (editor._isDrawing && editor._plotTool) editor._plotTool.move(pt, e);
  },
  finish(editor) {
    const was = editor._isDrawing;
    editor._isDrawing = false;
    return was && editor._plotTool ? editor._plotTool.end() : undefined;
  },
  hover(editor, pt) {
    if (editor._plotTool) editor._plotTool.hover(pt);
  },
};
