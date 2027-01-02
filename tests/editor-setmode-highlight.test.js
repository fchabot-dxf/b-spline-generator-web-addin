/**
 * F35: the active-tool highlight -- editor-ui.js's setMode() used to toggle `.active` across EVERY `.tool-btn` in
 * `.editor-sidebar`, not just Artwork's own, so selecting a Brick tool that arms the generic mode
 * system (e.g. Brush -> 'brickBrush') immediately un-highlighted itself.
 */
import { describe, it, expect } from 'vitest';
import { setMode } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-ui.js';

/** A minimal mock editor sufficient to run setMode() end to end -- same proven field set
 *  shape-lattice-handle-hover.test.js already uses to call setMode(editor, 'select') safely. */
function mockEditor() {
  return {
    _mW: 7, _mH: 9, _currentMode: 'select', _selectedElements: [], _selectedElement: null,
    _updateSelectionHighlight() {}, _updateHandles() {}, pushState() {}, _notifyChange() {},
  };
}

describe('setMode\'s own active-highlight toggle is scoped to Artwork\'s wrapper only (the fix)', () => {
  function setupDom() {
    document.body.innerHTML = `
      <aside class="editor-sidebar">
        <div id="editorToolbarArtwork">
          <button class="tool-btn active" id="toolSelect"></button>
          <button class="tool-btn" id="toolDraw"></button>
        </div>
        <div id="editorToolbarBrick">
          <button class="tool-btn active" id="brickTool_brush"></button>
          <button class="tool-btn" id="brickTool_wall"></button>
        </div>
      </aside>`;
  }

  it('switching Artwork to Draw mode highlights toolDraw and does NOT touch Brick\'s own active button', () => {
    setupDom();
    const editor = mockEditor();
    setMode(editor, 'draw');
    expect(document.getElementById('toolDraw').classList.contains('active')).toBe(true);
    expect(document.getElementById('toolSelect').classList.contains('active')).toBe(false);
    // THE regression this fixes: Brick's own highlight must survive an unrelated setMode call.
    expect(document.getElementById('brickTool_brush').classList.contains('active')).toBe(true);
  });

  it('arming a Brick-owned mode (e.g. brickBrush, via Brush) never un-highlights brickTool_brush', () => {
    setupDom();
    const editor = mockEditor();
    // No #toolBrickbrush button exists in Artwork's own wrapper -- the pre-fix blanket query would
    // toggle `active=false` on EVERY .tool-btn it reached, including Brick's own, since none match.
    setMode(editor, 'brickBrush');
    expect(document.getElementById('brickTool_brush').classList.contains('active')).toBe(true);
  });
});
