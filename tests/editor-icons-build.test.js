/**
 * The 2D editor icon changes the owner approved on 2026-12-24 (.evidence/editor-icon-audit-2, the decided rows): each listed
 * button wears its new picture, read from the REAL page markup (bspline_gen_palette.html, painted the way main.js paints it)
 * and the real builders (the Pixel tool row, the canvas menu, the drawer trees, the options popover):
 *   Vector / Lattice bar   Stripe = Fred's library stripe-tool, Line = Lucide slash, Eraser = Lucide eraser, Pen = Lucide pencil
 *   Pixel bar              Brush = Lucide brush (the shared glyph; the Brick brushes compose it), Eraser = the Vector's (iconFrom),
 *                          Shape stamp = stamp, Lasso = lasso, Magic wand = library magic-wand, Eyedropper = pipette,
 *                          Gradient = library gradient-tool, Fill = paint-bucket (the Blur: tests/height-blur-tool.test.js)
 *   Sculpt Smooth          Lucide droplet (the blur action's one picture)
 *   Canvas menu            Fit view = the canvas corner's Fit (Lucide scan)
 *   Drawer panels          the section carets = the layer list's chevrons; the brick card caret (.panel-header::before) too
 *   Lattice options popover  the add row's library chips keep the lattice's kind colours
 * (The Lattice add row: tests/lattice-side-column.test.js; the Thicken line: tests/sidebar-list.test.js.)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { hydrateUiIcons, UI_ICONS } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { LUCIDE_SVG } from '../bspline-frame-builder/b-spline-gen/html/core/lucide-svg.js';
import { ICON_BACKUP } from '../bspline-frame-builder/b-spline-gen/html/vendor/icon-backup.js';
import { checkIcon } from '../bspline-frame-builder/b-spline-gen/html/vendor/icon-loader.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { initHeightPanel, _resetHeightPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { openContextMenu } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';
import { createDrawerTree } from '../bspline-frame-builder/b-spline-gen/html/main/drawer-tree.js';
import { openToolOptions } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { BRICK_TOOL_ICONS } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-tool-icons.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const BASE_CSS = readFileSync('bspline-frame-builder/styles/base.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const page = () => { document.body.innerHTML = BODY; hydrateUiIcons(document); }; // main.js paints the placeholders at start
/** What an element's icon is: 'lucide-<file>', 'lib:<name>' (Fred's library) or 'text:<glyph>'. */
function iconOf(el) {
  const s = el && el.querySelector('svg');
  if (!s) return el ? `text:${el.textContent.trim()}` : null;
  if (s.getAttribute('data-lib-icon')) return `lib:${s.getAttribute('data-lib-icon')}`;
  return (s.getAttribute('class') || '').split(/\s+/).find((c) => c.startsWith('lucide-')) || 'svg';
}

describe('the Vector / Lattice tool rail (the buttons both tabs show)', () => {
  beforeEach(page);
  it('Stripe = library stripe-tool, Line = Lucide slash, Eraser = Lucide eraser, Pen = Lucide pencil, at the rail\'s 18 px', () => {
    const want = { toolStripe: 'lib:stripe-tool', toolLine: 'lucide-slash', toolErase: 'lucide-eraser', toolDraw: 'lucide-pencil' };
    for (const [id, icon] of Object.entries(want)) {
      const b = document.getElementById(id);
      expect(iconOf(b), id).toBe(icon);
      expect(b.querySelectorAll('svg'), id).toHaveLength(1); // the old hand-drawn svg is gone
      expect(b.querySelector('.ui-icon').style.fontSize, id).toBe('18px');
    }
  });
  it('the canvas corner Fit and the canvas menu\'s Fit view wear the same picture (Lucide scan)', () => {
    expect(iconOf(document.getElementById('toolFit'))).toBe('lucide-scan');
    const ed = { _selectedElements: [], fitView() {} };
    const menu = openContextMenu(ed, { kind: 'empty', editor: ed }, 10, 10);
    const row = [...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r) => r.textContent.includes('Fit view'));
    expect(row).toBeTruthy();
    const icon = row.querySelector('.context-menu-row-icon');
    expect(iconOf(icon)).toBe('lucide-scan');
    expect(icon.textContent).not.toContain('⤢');
    expect(icon.querySelector('svg').innerHTML).toBe(document.querySelector('#toolFit svg').innerHTML);
    menu?.close?.();
  });
  it('Sculpt Smooth (top and bottom) wears Lucide droplet, the blur action\'s one picture', () => {
    expect(UI_ICONS.blur_on).toEqual({ lucide: 'droplet' });
    expect(iconOf(document.getElementById('btnToolTopSmooth'))).toBe('lucide-droplet');
    expect(iconOf(document.getElementById('btnToolBotSmooth'))).toBe('lucide-droplet');
  });
});

describe('the Pixel tool row', () => {
  const saved = {};
  beforeEach(() => {
    Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
    P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
    page();
    _resetHeightPanelForTests();
    window.svgEditor = { _undoStack: [], _currentMode: 'select', setMode(m) { this._currentMode = m; }, pushState() {}, _notifyChange() {} };
    initHeightPanel({});
  });
  afterEach(() => { P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); });
  const tool = (id) => document.querySelector(`#editorToolbarHeight [data-height-tool="${id}"]`);
  it('each tool wears its decided picture (no text glyph or emoji left)', () => {
    const want = { eraser: 'lucide-eraser', shapeStamp: 'lucide-stamp', selectLasso: 'lucide-lasso', wand: 'lib:magic-wand', eyedropper: 'lucide-pipette',
      gradient: 'lib:gradient-tool', fill: 'lucide-paint-bucket', blur: 'lucide-droplet' };
    for (const [id, icon] of Object.entries(want)) {
      expect(iconOf(tool(id)), id).toBe(icon);
      expect(tool(id).textContent.trim(), id).toBe('');
    }
  });
  it('the Brush wears Lucide brush (editor/tool-icons.js); the Brick brushes keep their own thin corner brush, clear of the miniature', () => {
    const ref = document.createElement('div'); ref.innerHTML = `<svg>${LUCIDE_SVG.brush}</svg>`;
    expect(tool('brush').querySelector('svg').innerHTML).toBe(ref.firstChild.innerHTML);
    expect(BRICK_TOOL_ICONS.brush.glyph).not.toBe(LUCIDE_SVG.brush); // advisor review: Lucide's round head sat on the brick strip
    expect(BRICK_TOOL_ICONS.brush.glyph).toContain('M21.5 2.5 15 9');
    expect(BRICK_TOOL_ICONS.raisedBrush.glyph).toBe(BRICK_TOOL_ICONS.brush.glyph);
  });
  it('the Eraser follows the Vector eraser: the same drawing as #toolErase, at its size', () => {
    expect(tool('eraser').querySelector('svg').innerHTML).toBe(document.querySelector('#toolErase svg').innerHTML);
    expect(tool('eraser').querySelector('.ui-icon').style.fontSize).toBe('18px');
  });
  it('the Eraser follows #toolErase even before the page painted its placeholder (initHeightPanel may run first)', () => {
    document.body.innerHTML = BODY; // not hydrated
    _resetHeightPanelForTests();
    initHeightPanel({});
    expect(iconOf(tool('eraser'))).toBe('lucide-eraser');
  });
  it('the library pictures keep their own stroke width (the wand\'s 1.5): the Lucide stroke knob reaches the Lucide ones only', () => {
    expect(tool('wand').querySelector('svg').getAttribute('stroke-width')).toBe('1.5');
    const rule = BASE_CSS.match(/\.ui-icon\s*>\s*svg[^{]*\{[^}]*stroke-width[^}]*\}/);
    expect(rule && rule[0]).toMatch(/:not\(\[data-lib-icon\]\)/);
  });
});

describe('the vendored library pictures (vendor/icon-backup.js: stripe-tool, gradient-tool, magic-wand)', () => {
  it('each is in the backup and passes the loader\'s own check (drawing elements only; the gradient points inside itself)', () => {
    for (const n of ['stripe-tool', 'gradient-tool', 'magic-wand']) {
      expect(ICON_BACKUP[n], n).toMatch(/^<svg /);
      expect(checkIcon(ICON_BACKUP[n]), n).toBe('');
      expect(ICON_BACKUP[n], n).not.toMatch(/<!--|DRAFT/);
    }
    expect(ICON_BACKUP['magic-wand']).toContain('stroke-width="1.5"');
    expect(ICON_BACKUP['gradient-tool']).toContain('fill="url(#gradient-tool-ramp)"');
  });
});

describe('the drawer panels\' carets: the layer list\'s chevrons', () => {
  it('a section caret is Lucide chevron-down open, chevron-right folded (main/drawer-tree.js), and follows a fold', () => {
    document.body.innerHTML = '<div id="box"></div><div id="hostA">a</div><div id="hostB">b</div>';
    try { localStorage.clear(); } catch (_) { /* none */ }
    const tree = createDrawerTree({ id: 't', branches: [{ id: 'a', title: 'A', hosts: ['hostA'] }, { id: 'b', title: 'B', hosts: ['hostB'] }],
      openKey: 'eib.tree', defaultOpen: ['a'], branchDomId: (x) => `br_${x}` });
    tree.build(document.getElementById('box'), () => {});
    const caret = (x) => document.querySelector(`#br_${x} .drawer-branch-caret`);
    expect(iconOf(caret('a'))).toBe('lucide-chevron-down');
    expect(iconOf(caret('b'))).toBe('lucide-chevron-right');
    caret('a').click();
    expect(iconOf(caret('a'))).toBe('lucide-chevron-right');
    expect(caret('a').textContent).not.toMatch(/[▾▸]/);
  });
  it('the card caret (.panel-header::before, the brick cards and the main panels) is the Lucide chevron-down, turned when folded', () => {
    const rule = BASE_CSS.match(/\.panel-header::before\s*\{([^}]*)\}/);
    expect(rule).toBeTruthy();
    expect(rule[1]).not.toContain('▼');
    expect(rule[1]).toMatch(/content:\s*'\\00a0'/); // a no-break space: the box keeps the ▼'s line height (the heads keep their height)
    expect(rule[1]).toMatch(/mask:\s*url\('\.\.\/b-spline-gen\/html\/assets\/lucide\/chevron-down\.svg'\)/);
    expect(rule[1]).toMatch(/background-color:\s*currentColor/);
    expect(BASE_CSS).toMatch(/\.panel\.collapsed \.panel-header::before,\s*\.panel-header\.collapsed::before\s*\{\s*transform:\s*rotate\(-90deg\)/);
  });
});

describe('the Lattice tool\'s options popover keeps the lattice\'s kind colours', () => {
  it('a tile copies its add-row button\'s library chip with the --kind-* colours the button reads', () => {
    document.body.innerHTML = `<button id="toolLattice" class="tool-btn active"></button>
      <div id="editorLatticeKindRow" style="--kind-rails: rgb(1, 2, 3); --kind-ties: rgb(4, 5, 6); --kind-nodes: rgb(7, 8, 9);">
        <button class="tool-btn" aria-label="Rail">${ICON_BACKUP['lattice-rails']}</button>
        <button class="tool-btn" aria-label="Tie">${ICON_BACKUP['lattice-ties']}</button>
      </div><div><select id="editorToolOptionsSelect"></select></div>`;
    const grid = openToolOptions(document.getElementById('toolLattice'), 'lattice');
    expect(grid).toBeTruthy();
    const svgs = [...grid.querySelectorAll('.tool-options-tile svg')];
    expect(svgs).toHaveLength(2);
    expect(svgs[0].style.getPropertyValue('--kind-rails')).toBe('rgb(1, 2, 3)');
    expect(svgs[1].style.getPropertyValue('--kind-ties')).toBe('rgb(4, 5, 6)');
    expect(svgs[1].style.getPropertyValue('--kind-nodes')).toBe('rgb(7, 8, 9)');
  });
});
