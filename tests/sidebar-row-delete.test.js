/**
 * "Features can't be deleted in easy" (owner 2026-12-27): the main sidebar's row menu (right-click / hold) offers Delete again,
 * through the SAME EDITOR_TREE 'delete' entry the 2D editor uses (STACK_VIEWS.sidebar menuOmit now leaves out only rename /
 * add-layer). A whole feature (the Lattice: owner + its layers) and a single layer row go in ONE undo step and one Undo gives
 * the same roster back; a locked layer and the fixed rows (Thicken) offer none.
 * Real shapes: the real layer-stack + the real VectorEditor.pushState/undo, the sidebar's own right-click path.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { VectorEditor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setLayerLocked } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { globalHistoryLog, globalRedoLog, takeSnapshot, unifiedUndo, unifiedRedo } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));

const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const item = (key) => S.stackItems().find((i) => i.key === key);
const base = { visible: true, carve: true, depth: 0.2, profile: 'vbit', angle: 90 };

function mkEditor() {
  const ed = {
    _layers: [
      { ...base, id: '0', name: 'Lines' },
      { ...base, id: '1', name: 'Rails', pattern: { id: 'lat1', layers: { rails: '1', ties: '2', nodes: '7' } } },
      { ...base, id: '2', name: 'Ties', patternOwner: '1' },
      { ...base, id: '7', name: 'Nodes', patternOwner: '1' },
    ],
    _activeLayer: '0', _sketchLayer: { clear() {}, svg: () => '', children() { const a = []; a.toArray = () => a; a.forEach = () => {}; return a; }, node: {} },
    _undoStack: [], _redoStack: [], _maxUndo: 40, _selectedElement: null, _selectedElements: [], _onChange: null, _onCommit: null, _deselect() {},
    setMode: vi.fn(), open: vi.fn(),
  };
  for (const k of ['pushState', '_snapshotState', 'undo', 'redo', '_restoreState', '_notifyChange']) ed[k] = VectorEditor.prototype[k];
  ed.pushState();
  return ed;
}
function mount() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  window.svgEditor = mkEditor();
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  S.initLayerStack();
  return window.svgEditor;
}
/** The sidebar's own menu on a row (a hold / right-click), the Delete row picked. */
async function sidebarDelete(key, sub = null) {
  await S.openRowMenu(key, sub, { clientX: 10, clientY: 10 }, S.STACK_VIEWS.sidebar);
  const row = [...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r) => /Delete/.test(r.textContent));
  expect(row, 'Delete in the sidebar row menu').toBeTruthy();
  row.click();
  await settle();
}
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove());
  document.body.innerHTML = '';
});

describe('the sidebar row menu deletes (Easy and Full: the same view)', () => {
  it('menuOrderOf(sidebar) includes delete, still not rename / addLayer', () => {
    const ids = S.menuOrderOf(S.STACK_VIEWS.sidebar);
    expect(ids).toContain('delete');
    expect(ids).not.toContain('rename');
    expect(ids).not.toContain('addLayer');
  });

  it('a whole feature (the Lattice) deleted from the sidebar: ONE undo step, one Undo gives the same roster back', async () => {
    const ed = mount();
    const before = JSON.stringify(ed._layers);
    const depth = ed._undoStack.length;
    await sidebarDelete('layer:1');
    expect(ed._layers.map((l) => l.id)).toEqual(['0']);
    expect(ed._undoStack.length).toBe(depth + 1);
    ed.undo();
    expect(JSON.stringify(ed._layers)).toBe(before);
  });

  it('a single layer row deleted from the sidebar, undone', async () => {
    const ed = mount();
    const before = JSON.stringify(ed._layers);
    await sidebarDelete('layer:0');
    expect(ed._layers.map((l) => l.id)).not.toContain('0');
    ed.undo();
    expect(JSON.stringify(ed._layers)).toBe(before);
  });

  it('a locked layer has no Delete, and the Thicken line has no menu', async () => {
    const ed = mount();
    setLayerLocked(ed, '0', true);
    expect(S.rowMenuEntries('layer:0', null, S.STACK_VIEWS.sidebar).map((m) => m.id)).not.toContain('delete');
    expect(S.rowMenuEntries(S.THICKEN_LINE_KEY, null, S.STACK_VIEWS.sidebar)).toEqual([]);
  });

  it('a Mesh feature deleted from the sidebar', async () => {
    mount();
    P.stlLayers = [{ id: 's1', name: 'Mesh 1', enabled: true }];
    S.refreshLayerStack(); S.refreshEditorStack();
    expect(item('stl:s1')).toBeTruthy();
    expect(S.rowMenuEntries('stl:s1', null, S.STACK_VIEWS.sidebar).map((m) => m.id)).toContain('delete');
  });
});

describe('a sidebar Delete is its OWN main-app Undo step (core/history.js recordStep), not part of the 2D session', () => {
  it('after a session of 2D edits, deleting Vector 1 from the sidebar: one main Undo restores the drawing from before the delete only; Redo deletes again', async () => {
    const ed = mount();
    globalHistoryLog.length = 0; globalRedoLog.length = 0; takeSnapshot('Initial');
    const SVG_EDITS = '<svg>session: Lines + Lattice + Vector</svg>';
    P.editorSvg = '<svg>empty</svg>';
    takeSnapshot('2D Edits', { restore: { editorSvg: { before: '<svg>empty</svg>', after: SVG_EDITS } } }); // the session's own step
    P.editorSvg = SVG_EDITS;
    const hashOf = (x) => JSON.stringify(x);
    const stepsBefore = globalHistoryLog.map((x) => x.label);
    await sidebarDelete('layer:0');
    P.editorSvg = '<svg>session minus Lines</svg>'; // the editor's serialize after the delete
    expect(globalHistoryLog.map((x) => x.label)).toEqual([...stepsBefore, 'Delete']);
    const seen = [];
    unifiedUndo((snap, restore) => seen.push(['undo', snap.label, restore]));
    // the step just before the delete is the 2D session's: the drawing comes back as the SESSION left it, not as before the session
    expect(hashOf(seen)).toBe(hashOf([['undo', '2D Edits', { editorSvg: SVG_EDITS }]]));
    expect(globalHistoryLog.map((x) => x.label)).toEqual(stepsBefore);
    unifiedRedo((snap, restore) => seen.push(['redo', snap.label, restore]));
    expect(seen[1][1]).toBe('Delete');
    expect(seen[1][2]).toEqual({ editorSvg: '<svg>session minus Lines</svg>' });
    expect(ed._layers.map((l) => l.id)).not.toContain('0');
  });
});