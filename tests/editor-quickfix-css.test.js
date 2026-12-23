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
});
