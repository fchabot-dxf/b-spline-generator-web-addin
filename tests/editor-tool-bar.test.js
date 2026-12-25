/**
 * The editor's CONTEXT BAR (owner 2026-11-27: "go over all features and tools and see how to move some of the tool settings
 * over there"): main/editor-tool-bar.js -- ONE declared table (EDITOR_TOOL_BAR, per tab and tool), ONE sync. A TOOL's settings
 * (the next stroke, the selection) show in the strip at the top of the canvas and change with the tool; a LAYER's settings stay
 * in the side panel; a setting shows in ONE place. Owner rule: "5-6 at most per context" -- every row <= 6 items, the rest in
 * its '⋯'. The REAL palette body.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  EDITOR_TOOL_BAR, TOOL_BAR_MAX_ITEMS, toolBarItems, toolBarItemCount, toolBarHostIds, initEditorToolBar, syncToolBar, openToolBarMore, activeToolBarKey,
  syncToolBarScrollHint,
} from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { initLatticeSideColumn } from '../bspline-frame-builder/b-spline-gen/html/editor/lattice-side-column.js';
import { mountSelectedPiecePanel, PIECE_COLOUR_IDS } from '../bspline-frame-builder/b-spline-gen/html/editor/lattice-piece-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const bar = () => $('editorToolBar');
const activeRow = () => [...bar().querySelectorAll('[data-tool-bar-row]')].find((r) => r.style.display !== 'none') || null;
const inBar = (id) => !!activeRow() && activeRow().contains($(id));
const SIDE_PANELS = ['editorLayersPanel', 'editorBrickPanel', 'editorHeightPanel', 'editorFramePanel', 'editorStripePanel', 'editorLatticePanel', 'editorShapeLatticePanel'];
const inSidePanel = (id) => SIDE_PANELS.some((p) => $(p) && $(p).contains($(id)));
const setMode = (m) => { window.svgEditor._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: window.svgEditor } })); };
const flat = (items) => items.flatMap((i) => (i.more ? flat(i.more) : [i]));

describe('the declared table (owner: "5-6 at most per context")', () => {
  it('every declared row shows at most six items on the bar -- a \'⋯\' and the tab\'s end items included', () => {
    for (const [tab, tools] of Object.entries(EDITOR_TOOL_BAR)) {
      for (const tool of Object.keys(tools)) expect(toolBarItemCount(toolBarItems(tab, tool)), `${tab}:${tool}`).toBeLessThanOrEqual(TOOL_BAR_MAX_ITEMS);
    }
    expect(TOOL_BAR_MAX_ITEMS).toBe(6);
  });
  it('a row lists a hosted group once, and a \'⋯\' only at the row\'s top level, never empty', () => {
    for (const [tab, tools] of Object.entries(EDITOR_TOOL_BAR)) {
      for (const [tool, items] of Object.entries(tools)) {
        const ids = flat(items).filter((i) => i.host).map((i) => i.host);
        expect(new Set(ids).size, `${tab}:${tool}`).toBe(ids.length);
        for (const m of items.filter((i) => i.more)) { expect(m.more.length, `${tab}:${tool}`).toBeGreaterThan(0); expect(m.more.some((i) => i.more)).toBe(false); }
        expect(items.filter((i) => i.more).length, `${tab}:${tool}`).toBeLessThanOrEqual(1);
      }
    }
  });
  it('the Draw tab\'s, the Stripe tool\'s and the Brick tab\'s markup hosts are in the real palette', () => {
    const doc = new DOMParser().parseFromString(`<!doctype html><html>${BODY}</html>`, 'text/html');
    const built = /^(editor(Shape)?Lattice(KindRow|PieceColour)|heightCtl_|heightSel|heightFillApply|brickSubTools_|brickHeightPickRow_|brickBlocksRow_|brickWallAreaRow)/;
    for (const id of toolBarHostIds()) if (!built.test(id)) expect(doc.getElementById(id), id).not.toBeNull();
  });
});

describe('the bar in the real editor', () => {
  beforeEach(() => {
    document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    window.svgEditor = { _currentMode: 'select', _lattice: { drawKind: 'select' } };
    initEditorToolBar();
    setEditorTab('artwork');
  });
  afterEach(() => { setEditorTab('artwork'); delete window.svgEditor; });

  it('Draw, Select: Stroke, Colour, Style (and the Font group) are in the bar, none in the side panel', () => {
    expect(activeToolBarKey()).toBe('select');
    for (const id of ['editorStrokeGroup', 'editorColorGroup', 'editorFillModeGroup', 'editorFontGroup']) {
      expect(inBar(id), id).toBe(true);
      expect(inSidePanel(id), id).toBe(false);
    }
    expect($('editorToolBarGroup').hidden).toBe(false);
  });
  it('a tool switch swaps the row: Text -> Font + Colour; Expand -> its group; Eraser -> the stroke width only; Cut -> no bar', () => {
    setMode('text');
    expect(inBar('editorFontGroup')).toBe(true); expect(inBar('editorColorGroup')).toBe(true); expect(inBar('editorStrokeGroup')).toBe(false);
    expect(inBar('editorSymbolKeyboardToggle')).toBe(true);
    setMode('expand');
    expect(inBar('editorExpandGroup')).toBe(true); expect(inBar('editorFontGroup')).toBe(false);
    expect($('editorFontGroup').closest('#editorToolBarParked')).not.toBeNull(); // parked, hidden -- never back in a panel
    setMode('erase');
    expect(inBar('editorStrokeGroup')).toBe(true); expect(inBar('editorColorGroup')).toBe(false);
    setMode('cut');
    expect(activeRow()).toBeNull();
    expect($('editorToolBarGroup').hidden).toBe(true);
  });
  it('a moved control is the same element (its id, its wiring): one #editorStrokeWidth, its value kept', () => {
    $('editorStrokeWidth').value = '0.85';
    setMode('draw'); setMode('text'); setMode('line');
    expect(document.querySelectorAll('#editorStrokeWidth').length).toBe(1);
    expect($('editorStrokeWidth').value).toBe('0.85');
    expect(inBar('editorStrokeWidth')).toBe(true);
  });
  it('Stripe (Draw and Lattice): By Count / Length, the count, the pattern, the colours on the bar; the ratio, Use C, the presets in its \'⋯\'', () => {
    for (const tab of ['artwork', 'lattice']) {
      setEditorTab(tab);
      setMode('stripe');
      for (const id of ['stripeDriveRow', 'stripeCountRow', 'stripePatternPresets', 'stripeColorSwatches']) expect(inBar(id), `${tab} ${id}`).toBe(true);
      const sheet = openToolBarMore();
      for (const id of ['stripePatternRatioRow', 'stripeColoursHead', 'stripeColorPresets']) expect(sheet.contains($(id)), `${tab} ${id}`).toBe(true);
      expect(sheet.hidden).toBe(false);
      expect($('stripeThree').closest('.tool-bar-more-sheet')).toBe(sheet);
      expect($('editorStripePanel').classList.contains('hidden')).toBe(true); // no side column of its own
    }
  });
  it('the \'⋯\' sheet closes on a click outside it, on Esc, and on a tool switch', () => {
    setMode('stripe');
    let sheet = openToolBarMore();
    document.body.click();
    expect(sheet.hidden).toBe(true);
    sheet = openToolBarMore();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(sheet.hidden).toBe(true);
    sheet = openToolBarMore();
    setMode('select');
    expect(sheet.hidden).toBe(true);
  });
  it('Lattice: the region\'s draw action keeps the selected piece\'s Colour / Reset / Delete in the bar; no add-kind row (Fred 2026-12-25); the piece Width stays in the panel', () => {
    const editor = window.svgEditor;
    mountSelectedPiecePanel(editor, $('editorShapeLatticePanelBody'));
    initLatticeSideColumn(editor);
    setEditorTab('lattice');
    setMode('lattice');
    expect($('editorLatticeKindRow')).toBeNull(); // the Select / Rail / Tie / Node row is gone: the region picks the kind
    expect(inBar(PIECE_COLOUR_IDS.editorShapeLatticePanelBody)).toBe(true);
    expect($(PIECE_COLOUR_IDS.editorShapeLatticePanelBody).querySelector('.lattice-piece-delete')).toBeTruthy();
    const width = $('editorShapeLatticePanelBody').querySelector('.lattice-piece-width-row');
    expect(width && !activeRow().contains(width)).toBe(true);
  });
  it('item 7: Select with a lattice piece selected shows the piece\'s actions, not the vector stroke / colour / style', () => {
    const editor = window.svgEditor;
    mountSelectedPiecePanel(editor, $('editorShapeLatticePanelBody'));
    setEditorTab('lattice');
    setMode('select');
    expect(activeToolBarKey()).toBe('select'); // nothing selected: the drawing row
    const tie = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    tie.setAttribute('data-lattice', 'tie');
    editor._selectedElements = [{ node: tie }];
    document.dispatchEvent(new CustomEvent('editorSelectionChanged', { detail: { editor, selected: [] } }));
    expect(activeToolBarKey()).toBe('select.piece');
    expect(inBar(PIECE_COLOUR_IDS.editorShapeLatticePanelBody)).toBe(true);
    expect(inBar('editorStrokeGroup')).toBe(false);
    expect(inBar('editorFillModeGroup')).toBe(false);
    editor._selectedElements = [];
  });
  it('pictograms: Draw\'s Style is icon-only segments in the bar, the word kept as title + aria-label; the wiring unchanged', () => {
    setMode('draw');
    for (const [id, word] of [['editorFillModeStroke', 'STROKE'], ['editorFillModeFill', 'FILL'], ['editorFillModeBoth', 'BOTH']]) {
      const b = $(id);
      expect(b.classList.contains('tool-bar-picto'), id).toBe(true);
      expect(b.querySelector('svg'), id).toBeTruthy();
      expect(b.getAttribute('aria-label'), id).toBe(word);
      expect(b.textContent.trim(), id).toBe('');
    }
  });
  it('the phone: the bar may scroll sideways (overflow-x auto); the edge with more content shows its fade hint, only then', () => {
    const g = $('editorToolBarGroup');
    expect(g.style.overflowX).toBe('auto');
    const box = (scrollWidth, clientWidth, scrollLeft) => {
      Object.defineProperty(g, 'scrollWidth', { configurable: true, value: scrollWidth });
      Object.defineProperty(g, 'clientWidth', { configurable: true, value: clientWidth });
      g.scrollLeft = scrollLeft;
    };
    box(370, 370, 0); expect(syncToolBarScrollHint()).toBe(''); expect(g.hasAttribute('data-scroll-more')).toBe(false);
    box(620, 370, 0); expect(syncToolBarScrollHint()).toBe('right');
    box(620, 370, 120); expect(syncToolBarScrollHint()).toBe('left right');
    box(620, 370, 250); expect(syncToolBarScrollHint()).toBe('left');
    expect(g.getAttribute('data-scroll-more')).toBe('left');
    const css = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    expect(css).toMatch(/#editorToolBarGroup\[data-scroll-more~="right"\]::after/);
    expect(css).toMatch(/@media \(max-width: 767px\), \(pointer: coarse\) and \(max-height: 500px\) and \(orientation: landscape\) \{\s*#editorToolBar \.tool-bar-label/); // no text labels on a phone (held sideways too)
  });
  // the editor redesign step 2 (owner 2026-12-23): Mesh and the Wood frame have no tools, and the bar KEEPS its rows there
  // (its tools row says so) so the canvas never moves on a feature change -- this replaces the 2026-11-27 "no empty band"
  it('a tab without rows (the Wood frame, Mesh) keeps the bar with its hint, shows no settings, and parks every hosted group', () => {
    expect($('editorToolbarTop').style.display).toBe('flex');
    setEditorTab('frame');
    expect($('editorToolBarGroup').hidden).toBe(true);
    expect($('editorToolbarTop').style.display).not.toBe('none');
    expect($('editorToolBarHint').hidden).toBe(false);
    setEditorTab('stl');
    expect($('editorToolbarTop').style.display).not.toBe('none');
    expect($('editorToolBarHint').hidden).toBe(false);
    setEditorTab('artwork');
    expect($('editorToolBarHint').hidden).toBe(true);
    setMode('cut'); // no row, but the Grid (a drawing aid of every Draw tool) keeps the strip
    expect($('editorToolbarTop').style.display).toBe('flex');
    setEditorTab('frame');
    for (const id of ['editorStrokeGroup', 'stripeCountRow']) expect($(id).closest('#editorToolBarParked'), id).not.toBeNull();
    syncToolBar();
    expect(activeRow()).toBeNull();
  });
});
