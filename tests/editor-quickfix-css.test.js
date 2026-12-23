/**
 * 2D editor quick fixes from the editor audit (REPORT.md "Quick fixes"): rules read from the real stylesheets, each
 * asserted by what the rule DOES on the audited elements (the headless probe measures the rendered result).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = (name) => readFileSync(`bspline-frame-builder/styles/${name}.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const EDITOR = css('editor');
const decls = (sheet, selector) => {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(sheet))) if (m[1].split(',').some((s) => s.trim() === selector)) out.push(m[2]);
  return out.join(';');
};

describe('editor quick fixes: stylesheet rules', () => {
  it('the editor segmented group grows to its cells (item 1: a fixed 24 px cut the 28/32 px cells)', () => {
    const d = decls(EDITOR, '#svgEditorModal .segmented-group');
    expect(d).toMatch(/height:\s*auto/);
    expect(d).toMatch(/min-height:\s*24px/);
  });
  it('a tool button shows a ring on keyboard focus only (item 2: outline:none left none)', () => {
    expect(decls(EDITOR, '.tool-btn')).toMatch(/outline:\s*none/);
    expect(decls(EDITOR, '.tool-btn:focus-visible')).toMatch(/outline:\s*\d+px solid/);
    expect(EDITOR).not.toMatch(/\.tool-btn:focus\s*\{/);
  });

  it('no label or hint in the editor is under 11 px (item 3)', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    const editorMarkup = html.slice(html.indexOf('id="svgEditorModal"'), html.indexOf('id="svgEditorTopView"'));
    expect(editorMarkup.length).toBeGreaterThan(50000);
    expect(editorMarkup.match(/font-size:\s*(?:[0-9]|10)(?:\.\d+)?px/g) || []).toEqual([]);
    // the same labels built in script
    const heightPanel = readFileSync('bspline-frame-builder/b-spline-gen/html/main/height-panel.js', 'utf8');
    expect(heightPanel.match(/BAR_LABEL_STYLE = '[^']*font-size:(\d+)px/)[1] * 1).toBeGreaterThanOrEqual(11);
    // the shared-class sizes, raised for the editor only
    for (const sel of ['.color-toggle-caret', '.color-mosaic-label']) expect(parseFloat(decls(EDITOR, sel).match(/font-size:\s*([\d.]+)px/)[1])).toBeGreaterThanOrEqual(11);
    for (const sel of ['#svgEditorModal .ui-tab-strip--icons .ui-tab', '#svgEditorModal .editor-fillmode-btn', '#svgEditorModal .photo-layer-note', '#svgEditorModal .control-help-note']) {
      expect(parseFloat(decls(EDITOR, sel).match(/font-size:\s*([\d.]+)px/)[1])).toBeGreaterThanOrEqual(11);
    }
  });

  it('on a coarse pointer the branch chevron and a checkbox take a 28 px hit area (item 4)', () => {
    // the @media (pointer: coarse) blocks of the editor sheet, brace-matched
    const blocks = [];
    for (let i = EDITOR.indexOf('@media (pointer: coarse) {'); i >= 0; i = EDITOR.indexOf('@media (pointer: coarse) {', i + 1)) {
      let depth = 0; let j = EDITOR.indexOf('{', i);
      for (let k = j; k < EDITOR.length; k++) { if (EDITOR[k] === '{') depth++; if (EDITOR[k] === '}' && --depth === 0) { blocks.push(EDITOR.slice(j + 1, k)); break; } }
    }
    const coarse = (sel) => blocks.map((b) => decls(b, sel)).join(';');
    // the chevron's pseudo-element reaches 7 px out on every side: 14 + 14 = 28 wide
    const caret = coarse('.drawer-branch-caret::before');
    expect(caret).toMatch(/inset:\s*-7px/);
    expect(coarse('.drawer-branch-caret')).toMatch(/position:\s*relative/);
    // a checkbox: its label is a 28 px row with a strip reaching 8 px left of the box (box centre -> edge >= 14 px)
    expect(coarse('#svgEditorModal label:has(> input[type="checkbox"])')).toMatch(/min-height:\s*28px/);
    const strip = coarse('#svgEditorModal label:has(> input[type="checkbox"])::before');
    expect(strip).toMatch(/left:\s*-8px/);
    expect(strip).toMatch(/width:\s*8px/);
  });

  it('the Brick panel ends in a spacer so folding its last section does not clamp the scroll (item 5)', () => {
    const d = decls(EDITOR, '#editorBrickPanel::after');
    expect(d).toMatch(/content:\s*''/);
    expect(d).toMatch(/height:\s*60vh/);
    expect(d).toMatch(/flex:\s*none/);
  });

  it('in the phone drawer a panel head pins flush, not 14 px above the sheet (item 9: it cut the tab strip)', () => {
    const LAYOUT = css('layout-app');
    expect(decls(LAYOUT, '.sticky-actions')).toMatch(/top:\s*-14px/); // the sidebar's own offset stays
    expect(decls(EDITOR, '#editorMobileDrawer .editor-layers-panel > .sticky-actions')).toMatch(/top:\s*0\b/);
    expect(decls(EDITOR, '#editorMobileDrawer .editor-lattice-panel > .sticky-actions')).toMatch(/top:\s*0\b/);
  });
});
