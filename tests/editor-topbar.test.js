/**
 * The 2D editor redesign STEP 2 (owner 2026-12-23): every tool goes in the TOP BAR (#editorToolbarTop: a tools row, then the
 * armed tool's / the selection's settings row), undo / redo live in the header on every screen (the floating coarse pill is
 * gone), a selected Vector shape shows only its own settings (stroke width, colour, fill style, its size / position numbers;
 * no relief: that is the layer's, in the panels), and a tool with options wears a corner mark -- a tap on the armed tool opens
 * them (main/icon-select.js). The REAL palette body and the REAL stylesheet.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import * as TB from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const $ = (id) => document.getElementById(id);
const parsed = () => new DOMParser().parseFromString(`<!doctype html><html>${BODY}</html>`, 'text/html');
/** Where each editor tab's tool buttons are (the real ids: Vector + Lattice share one row, Pixel, Bricks). */
const TOOL_ROWS = { artwork: 'editorToolbarArtwork', lattice: 'editorToolbarArtwork', height: 'editorToolbarHeight', brick: 'editorToolbarBrick' };
/** The side of the editor that is not the top bar: its panels and the phone's drawer. */
const SIDE = ['editorMobileDrawer', 'editorLayersPanel', 'editorBrickPanel', 'editorHeightPanel', 'editorFramePanel'];
const shown = (el) => !!el && el.style.display !== 'none' && !el.hidden && !el.closest('#editorToolBarParked');

describe('every tool is in the top bar', () => {
  it('each tab\'s tool row sits in #editorToolbarTop -- none in a side panel or the drawer', () => {
    const doc = parsed();
    for (const [tab, id] of Object.entries(TOOL_ROWS)) {
      const row = doc.getElementById(id);
      expect(row, tab).not.toBeNull();
      expect(row.closest('#editorToolbarTop'), tab).not.toBeNull();
      for (const side of SIDE) expect(doc.getElementById(side)?.contains(row) ?? false, `${tab} in ${side}`).toBe(false);
    }
    // the Wood frame panel's own Undo went (the header's Undo runs the same frame stack)
    expect(doc.getElementById('editorFrameUndo')).toBeNull();
  });
  it('in the page: switching tabs shows that tab\'s tool row in the top bar\'s tools row, the others hidden', () => {
    document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    window.svgEditor = { _currentMode: 'select', _lattice: { drawKind: 'select' } };
    try {
      TB.initEditorToolBar();
      for (const [tab, id] of Object.entries(TOOL_ROWS)) {
        setEditorTab(tab);
        expect($(id).closest('#editorToolbarTop'), tab).not.toBeNull();
        expect($(id).style.display, tab).not.toBe('none');
        for (const other of new Set(Object.values(TOOL_ROWS))) if (other !== id) expect($(other).style.display, `${tab}: ${other}`).toBe('none');
      }
    } finally { setEditorTab('artwork'); delete window.svgEditor; }
  });
});

describe('undo / redo in the header on every screen', () => {
  it('Undo and Redo sit in the editor header; no rule floats them (no fixed pill on a coarse pointer); a touch target >= 28 px', () => {
    const doc = parsed();
    for (const id of ['editorUndo', 'editorRedo']) expect(doc.getElementById(id)?.closest('#svgEditorHeader'), id).not.toBeNull();
    const rules = [...CSS.matchAll(/([^{}]*\.editor-history[^{}]*)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    for (const [, sel, body] of rules) expect(/position:\s*fixed|bottom:/.test(body), sel.trim()).toBe(false);
    // sized as the main app's header buttons (owner 2026-12-23, "Use the same as main app"): .cad-nav-btn, whose rules name
    // .editor-history -- 32 px, var(--cad-navbar-touch) (36) on a coarse pointer (tests/editor-undo-look.test.js)
    for (const id of ['editorUndo', 'editorRedo']) expect(doc.getElementById(id).classList.contains('cad-nav-btn'), id).toBe(true);
    const touch = [...HTML.matchAll(/--cad-navbar-touch:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(touch.length).toBeGreaterThan(0);
    for (const px of touch) expect(px).toBeGreaterThanOrEqual(28);
    expect(HTML).toMatch(/:is\(\.cad-navbar, \.editor-history\) \.cad-nav-btn \{\s*width: var\(--cad-navbar-touch\) !important/);
  });
});

describe('a selected shape shows only its own settings', () => {
  beforeEach(() => {
    document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    window.svgEditor = { _currentMode: 'select', _selectedElements: [], _lattice: { drawKind: 'select' } };
    TB.initEditorToolBar();
    setEditorTab('artwork');
  });
  afterEach(() => { setEditorTab('artwork'); delete window.svgEditor; });

  it('Select with a shape selected: stroke width, colour, fill style and its X / Y / W / H in the settings row; no Relief', () => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    window.svgEditor._selectedElements = [{ node: path, type: 'path' }];
    document.dispatchEvent(new CustomEvent('editorSelectionChanged'));
    const row = $('editorToolBarSettings');
    for (const id of ['editorStrokeGroup', 'editorColorGroup', 'editorFillModeGroup', 'editorShapeGeomGroup']) {
      expect(row.contains($(id)), id).toBe(true);
      expect(shown($(id)), id).toBe(true);
    }
    for (const id of ['editorShapeX', 'editorShapeY', 'editorShapeW', 'editorShapeH']) expect($('editorShapeGeomGroup').contains($(id)), id).toBe(true);
    const visible = [...row.querySelectorAll('*')].filter((e) => shown(e) && ![...e.querySelectorAll('*')].length);
    expect(visible.map((e) => e.textContent).join(' ')).not.toMatch(/relief|raised|carved/i);
    // nothing selected: the size numbers leave the row
    window.svgEditor._selectedElements = [];
    document.dispatchEvent(new CustomEvent('editorSelectionChanged'));
    expect(shown($('editorShapeGeomGroup'))).toBe(false);
  });
});

describe('a tool with options', () => {
  beforeEach(() => {
    document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    window.svgEditor = { _currentMode: 'select', _selectedElements: [], _lattice: { drawKind: 'select' } };
    TB.initEditorToolBar();
    setEditorTab('artwork');
  });
  afterEach(() => { setEditorTab('artwork'); delete window.svgEditor; });

  it('wears the corner mark; a tool without options does not; a tap on it ARMED opens its options (the icon-select picker), a pick sets the option', async () => {
    const stripe = $('toolStripe'), sel = $('toolSelect');
    expect(stripe.hasAttribute('data-tool-options')).toBe(true);
    expect(sel.hasAttribute('data-tool-options')).toBe(false);
    expect(CSS).toMatch(/\[data-tool-options\]::after\s*\{/);
    // a tap while it is NOT armed only arms it (the tool's own handler): nothing opens
    stripe.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise((r) => setTimeout(r, 10));
    const grid = () => document.querySelector('#editorToolOptionsPick .icon-select-grid');
    expect(grid() && grid().style.display !== 'none').toBeFalsy();
    // armed, tapped again: its options open, one tile per choice (Stripe by: Count | Length)
    stripe.classList.add('active');
    stripe.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise((r) => setTimeout(r, 10));
    expect(grid()).not.toBeNull();
    expect(grid().style.display).not.toBe('none');
    const tiles = [...grid().querySelectorAll('button')];
    expect(tiles.length).toBe(2);
    expect(tiles.map((t) => t.textContent.replace(/\s+/g, ' ').trim())).toEqual([expect.stringContaining('Count'), expect.stringContaining('Length')]);
    let picked = null;
    $('stripeByLength').addEventListener('click', () => { picked = 'length'; });
    tiles[1].click();
    expect(picked).toBe('length');
  });
});
