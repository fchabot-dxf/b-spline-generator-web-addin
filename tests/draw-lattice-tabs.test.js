/**
 * Redesign phase 2 (Fred): the editor's Artwork tab is DRAW, and the lattices have their own top-level LATTICE tab. Both
 * edit the same drawing and share the art panel + its tool row; main/editor-tabs.js EDITOR_TABS `artTabs` says which
 * Art tabs (main/art-tabs.js) each shows. The ids stay: editorTabArtwork / 'artwork' (Draw), artTab_lattice / artTab_shape
 * -- picked from Draw (the matrix's, a shortcut's way in) they switch to the Lattice tab first.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { EDITOR_TABS, setEditorTab, getEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { ART_TABS, setArtTab, initArtTabs, topTabOfArtTab, activeArtTab } from '../bspline-frame-builder/b-spline-gen/html/main/art-tabs.js';
import { TOOL_BAR_TOOLS, syncToolBarTools } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';

const tabOf = (id) => EDITOR_TABS.find((t) => t.id === id);

describe('declared: Draw and Lattice', () => {
  it('the Artwork tab is labelled Vector (its ids kept); Lattice is a top-level tab sharing the art panel and tool row', () => {
    expect(tabOf('artwork')).toMatchObject({ label: 'Vector', buttonId: 'editorTabArtwork', panelId: 'editorLayersPanel' });
    expect(tabOf('lattice')).toMatchObject({ label: 'Lattice', buttonId: 'editorTabLattice', panelId: 'editorLayersPanel' });
    // the tool row they share is declared by the top bar (the editor redesign step 2, owner 2026-12-23)
    expect(TOOL_BAR_TOOLS.artwork.host).toBe('editorToolbarArtwork');
    expect(TOOL_BAR_TOOLS.lattice.host).toBe('editorToolbarArtwork');
    expect(EDITOR_TABS.map((t) => t.id).slice(0, 3)).toEqual(['frame', 'artwork', 'lattice']);
  });
  it('the lattice tools are the Lattice tab\'s; the drawing tools Draw\'s; Select / Cut / Erase / Stripe in both', () => {
    for (const m of ['lattice', 'shapeLattice']) { expect(tabOf('lattice').modes).toContain(m); expect(tabOf('artwork').modes).not.toContain(m); }
    for (const m of ['draw', 'line', 'text', 'node']) expect(tabOf('lattice').modes).not.toContain(m);
    for (const m of ['select', 'cut', 'erase', 'stripe']) { expect(tabOf('lattice').modes).toContain(m); expect(tabOf('artwork').modes).toContain(m); }
  });
  it('every Art tab belongs to exactly one top tab', () => {
    for (const t of ART_TABS) expect(EDITOR_TABS.filter((e) => (e.artTabs || []).includes(t.id)).length, t.id).toBe(1);
    expect(topTabOfArtTab('lattice')).toBe('lattice');
    expect(topTabOfArtTab('shape')).toBe(null); // no Shape tab: the Contour region replaced the Shape Lattice tool (Fred 2026-12-25)
    expect(topTabOfArtTab('edit')).toBe('artwork');
  });
});

describe('the tabs in the page', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="editorTabFrame"></button><button id="editorTabArtwork"></button><button id="editorTabLattice"></button>
      <button id="editorTabBrick"></button>
      <div id="editorFramePanel"></div><div id="editorLayersPanel"></div><div id="editorBrickPanel"></div>
      <div id="editorToolbarFrame"></div><div id="editorToolbarTop"><div id="editorToolBarTools"><span id="editorToolBarHint"></span></div></div>
      <div id="editorToolbarArtwork">${ART_TABS.flatMap((t) => t.tools).map((id) => `<button id="${id}"></button>`).join('')}</div>
      <div id="artTabStrip"></div><div id="artGeneralBody"></div>`;
    initArtTabs();
    setEditorTab('artwork');
  });

  it('Draw and Lattice both show the shared art panel and tool row; Brick hides them', () => {
    setEditorTab('lattice');
    syncToolBarTools('lattice');
    expect(document.getElementById('editorLayersPanel').style.display).toBe('');
    expect(document.getElementById('editorToolbarArtwork').style.display).not.toBe('none');
    expect(document.getElementById('editorToolbarArtwork').parentElement.id).toBe('editorToolBarTools');
    expect(document.getElementById('editorTabLattice').classList.contains('active')).toBe(true);
    expect(document.getElementById('editorTabArtwork').classList.contains('active')).toBe(false);
    setEditorTab('brick');
    syncToolBarTools('brick');
    expect(document.getElementById('editorLayersPanel').style.display).toBe('none');
    expect(document.getElementById('editorToolbarArtwork').style.display).toBe('none');
  });

  // phase 4: the Draw drawer is a collapse tree (main/draw-tree.js) -- its tab shows no strip; owner 2026-12-23 (the editor
  // TREE: its selection picks the panels): the Lattice tab shows none either -- its tool row holds both of its tools
  it('no art tab shows a strip (Draw: its drawer is a tree; Lattice: its tool row holds the region\'s draw action, no Shape Lattice tool)', () => {
    const shown = () => ART_TABS.filter((t) => document.getElementById(`artTab_${t.id}`).style.display !== 'none').map((t) => t.id);
    expect(shown()).toEqual([]);
    setEditorTab('lattice');
    expect(shown()).toEqual([]);
    expect(activeArtTab()).toBe('lattice'); // the Lattice tab's declared default
    expect(document.getElementById('toolLattice').style.display).toBe('');
    expect(document.getElementById('toolShapeLattice')).toBeNull();
  });

  it('the alias: artTab_lattice picked from Draw switches to the Lattice tab, then shows its tools', () => {
    expect(getEditorTab()).toBe('artwork');
    document.getElementById('artTab_lattice').click();
    expect(getEditorTab()).toBe('lattice');
    expect(activeArtTab()).toBe('lattice');
    expect(document.getElementById('toolLattice').style.display).toBe('');
    expect(document.getElementById('toolDraw').style.display).toBe('none');
    setArtTab('edit');
    expect(getEditorTab()).toBe('artwork'); // and back: Edit is Draw's
  });
});
