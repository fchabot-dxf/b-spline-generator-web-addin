/**
 * Fred 2026-11-30 (a shot of the Vector pen's dashed preview): "if i escape on a preview like that it gets persistent".
 * Esc's global "back to Select" (main/global-events.js) runs before the pen's own Esc listener, which then saw a
 * non-draw mode and only unhooked itself, leaving the dashed preview line (and the half path) on the canvas; a tool
 * switch (_cancelDrawing) never removed it either. cancelAnchorPath drops both, and _cancelDrawing calls it.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { cancelAnchorPath } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';

const pen = () => ({
  _currentMode: 'select', _anchorMode: true, _anchorPts: [[0, 0], [1, 1]], _points: [[0, 0]], _isDrawing: true,
  _anchorPreviewLine: { remove: vi.fn() }, _currentPath: { remove: vi.fn() }, _anchorKeyHandler: () => {},
});

describe('the pen tool\'s click-by-click preview never outlives the tool', () => {
  it('cancelAnchorPath removes the dashed preview line and the half path, and unhooks the key listener', () => {
    const ed = pen();
    const line = ed._anchorPreviewLine, path = ed._currentPath;
    const off = vi.spyOn(window, 'removeEventListener');
    cancelAnchorPath(ed);
    expect(line.remove).toHaveBeenCalledTimes(1);
    expect(path.remove).toHaveBeenCalledTimes(1);
    expect(ed._anchorPreviewLine).toBeNull();
    expect(ed._anchorMode).toBe(false);
    expect(ed._anchorKeyHandler).toBeNull();
    expect(ed._isDrawing).toBe(false);
    expect(off).toHaveBeenCalledWith('keydown', expect.any(Function));
    off.mockRestore();
  });
  it('no pen path open: nothing happens', () => {
    const ed = { _currentPath: { remove: vi.fn() } };
    cancelAnchorPath(ed);
    expect(ed._currentPath.remove).not.toHaveBeenCalled();
  });
  it('the editor\'s tool-switch cancel (_cancelDrawing) goes through it', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/editor/editor.js', 'utf-8');
    const body = src.slice(src.indexOf('_cancelDrawing() {'), src.indexOf('}', src.indexOf('_cancelDrawing() {') + 200));
    expect(body).toMatch(/cancelAnchorPath\(this\)/);
  });
});
