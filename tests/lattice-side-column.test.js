/**
 * editor/lattice-side-column.js -- the ONE Lattice panel's decorator (Fred 2026-12-25, "Lattice = regions, not tools": the
 * box Lattice and Shape Lattice panels merged into one, its sections grouped by REGION, the region's own canvas action in
 * the bar). Driven on the REAL palette markup (bspline_gen_palette.html), never a hand-made copy of it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  initLatticeSideColumn, sectionKindForTitle, SECTION_KIND_BY_TITLE, LATTICE_DRAWER_TREES, TOOL_PANEL_MOUNTS,
  LATTICE_REGION_TOOLS, LATTICE_REGION_EVENT, REGION_TOOL_OFF_CLASS, applyLatticeRegion,
} from '../bspline-frame-builder/b-spline-gen/html/editor/lattice-side-column.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);

function setDesktop(isDesktop) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: !isDesktop, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
}
const tab = (t) => document.dispatchEvent(new CustomEvent('editorTabChanged', { detail: { tab: t } }));
const mkEditor = () => ({ _lattice: { drawKind: 'rail' }, _currentMode: 'select', setMode: vi.fn(function (m) { this._currentMode = m; }) });

describe('sectionKindForTitle / SECTION_KIND_BY_TITLE (the region colours)', () => {
  it('Rails / Ties / Nodes wear their kind; the Contour region\'s Boundary and Outline its green; Lattice and Look stay neutral', () => {
    expect(sectionKindForTitle('Rails')).toBe('rails');
    expect(sectionKindForTitle('Ties')).toBe('ties');
    expect(sectionKindForTitle('Nodes')).toBe('nodes');
    expect(sectionKindForTitle('Boundary')).toBe('contour');
    expect(sectionKindForTitle('Outline')).toBe('contour');
    expect(sectionKindForTitle('Lattice')).toBe('neutral');
    expect(sectionKindForTitle('Look')).toBe('neutral');
    expect(sectionKindForTitle('  Ties  ')).toBe('ties');
  });
  it('every value is one of the real kinds (no typo making a new one)', () => {
    const kinds = new Set(['rails', 'ties', 'nodes', 'contour', 'boundary']);
    for (const k of Object.values(SECTION_KIND_BY_TITLE)) expect(kinds.has(k)).toBe(true);
  });
});

describe('the ONE Lattice panel (real markup)', () => {
  let editor;
  beforeEach(() => {
    tab('lattice');
    document.body.innerHTML = BODY;
    setDesktop(true);
    editor = mkEditor();
  });
  afterEach(() => { tab('artwork'); document.body.innerHTML = ''; });

  it('one panel, one mount: no box Lattice panel, no Shape Lattice tool, no Select / Rail / Tie / Node row', () => {
    expect($('editorLatticePanel')).toBeNull();
    expect($('toolShapeLattice')).toBeNull();
    expect(Object.keys(TOOL_PANEL_MOUNTS)).toEqual(['lattice']);
    expect(TOOL_PANEL_MOUNTS.lattice.panelId).toBe('editorShapeLatticePanel');
    initLatticeSideColumn(editor);
    expect($('editorLatticeKindRow')).toBeNull();
  });

  it('its tree groups the sections by region: Lattice, Look, Rails, Ties, Nodes, Boundary, Outline -- each holding its section', () => {
    initLatticeSideColumn(editor);
    const def = LATTICE_DRAWER_TREES.lattice;
    expect(def.branches.map((b) => b.id)).toEqual(['lattice', 'look', 'rails', 'ties', 'nodes', 'contour', 'outline']);
    for (const b of def.branches) {
      const body = $(`latticeBranch_${b.id}_body`);
      expect(body, b.id).toBeTruthy();
      for (const h of b.hosts) expect(body.contains($(h)), `${b.id} holds ${h}`).toBe(true);
    }
  });

  it('on the Lattice tab the body mounts under Layers with Regenerate pinned; the aside is hidden; another tab puts it back', () => {
    initLatticeSideColumn(editor);
    tab('lattice');
    const layers = $('editorLayersPanel');
    expect(layers.contains($('editorShapeLatticePanelBody'))).toBe(true);
    expect(layers.contains($('shapeLatticeGenerate'))).toBe(true);
    expect($('editorShapeLatticePanel').style.display).toBe('none');
    tab('artwork');
    expect($('editorShapeLatticePanel').contains($('editorShapeLatticePanelBody'))).toBe(true);
  });

  it('sets --kind-rails on the body from the real swatch', () => {
    $('shapeLatticeColorRails').style.background = '#c62828';
    initLatticeSideColumn(editor);
    expect($('editorShapeLatticePanelBody').style.getPropertyValue('--kind-rails')).toMatch(/198,\s*40,\s*40|#c62828/i);
  });
});

describe('the region\'s canvas action (Fred 2026-12-25, mock lattice-mock2)', () => {
  let editor;
  beforeEach(() => {
    document.body.innerHTML = BODY;
    setDesktop(true);
    editor = mkEditor();
    initLatticeSideColumn(editor);
    tab('lattice');
  });
  afterEach(() => { tab('artwork'); document.body.innerHTML = ''; });

  it('declared once: Rails / Ties / Nodes draw their kind, Contour brings its handles, the Lattice row has none', () => {
    expect(LATTICE_REGION_TOOLS.lattice).toBeNull();
    expect([LATTICE_REGION_TOOLS.rails.drawKind, LATTICE_REGION_TOOLS.ties.drawKind, LATTICE_REGION_TOOLS.nodes.drawKind]).toEqual(['rail', 'tie', 'node']);
    expect(LATTICE_REGION_TOOLS.nodes.hint).toBe('Tap to place a node.');
    expect(LATTICE_REGION_TOOLS.contour.mode).toBe('shapeLattice');
  });

  it('the Lattice tool is out of the bar until a Rails / Ties / Nodes row is selected; then it is that row\'s draw action', () => {
    const btn = $('toolLattice');
    expect(btn.classList.contains(REGION_TOOL_OFF_CLASS)).toBe(true);
    document.dispatchEvent(new CustomEvent(LATTICE_REGION_EVENT, { detail: { region: 'ties' } }));
    expect(btn.classList.contains(REGION_TOOL_OFF_CLASS)).toBe(false);
    expect(btn.getAttribute('aria-label')).toBe('Draw a tie');
    expect(editor._lattice.drawKind).toBe('tie');
    applyLatticeRegion(editor, 'lattice');
    expect(btn.classList.contains(REGION_TOOL_OFF_CLASS)).toBe(true);
  });

  it('the Contour row arms its handles (the shapeLattice mode); leaving it goes back to Select', () => {
    applyLatticeRegion(editor, 'contour');
    expect(editor._currentMode).toBe('shapeLattice');
    applyLatticeRegion(editor, 'rails');
    expect(editor._currentMode).toBe('select');
  });

  it('a region\'s draw action armed, then the Lattice row picked: back to Select (no hidden tool left armed)', () => {
    applyLatticeRegion(editor, 'nodes');
    editor._currentMode = 'lattice';
    applyLatticeRegion(editor, 'lattice');
    expect(editor._currentMode).toBe('select');
  });
});
