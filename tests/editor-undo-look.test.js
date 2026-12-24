/**
 * Owner 2026-12-23 ("Undo redo should be in header" / "Use the same as main app"): the 2D editor's Undo / Redo in its
 * header are the MAIN APP's header buttons -- the same classes, the same glyph and label, sized by the same rules
 * (bspline_gen_palette.html's .cad-nav-btn block), not a separate tool-button look.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HTML = readFileSync(resolve(__dirname, '../bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html'), 'utf8');
const doc = new DOMParser().parseFromString(HTML, 'text/html');
const look = (b) => ({
  classes: [...b.classList].filter((c) => c.startsWith('cad-')).sort(),
  glyph: b.querySelector('span:not(.cad-nav-label)')?.textContent.trim(),
  label: b.querySelector('.cad-nav-label')?.textContent.trim(),
});

describe('editor Undo / Redo = the main app header buttons', () => {
  for (const [main, ed] of [['btnGlobalUndo', 'editorUndo'], ['btnGlobalRedo', 'editorRedo']]) {
    it(`${ed} looks like ${main}`, () => {
      const m = doc.getElementById(main), e = doc.getElementById(ed);
      expect(m && e).toBeTruthy();
      expect(look(e)).toEqual(look(m));
      expect(e.closest('#svgEditorHeader')).not.toBeNull();
    });
  }
  it('the main header button size rules reach the editor header too', () => {
    const css = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const sel = /([^{}]*)\{[^{}]*width:\s*32px !important/.exec(css)?.[1] || '';
    const host = document.createElement('div');
    host.innerHTML = '<div class="editor-history"><button class="cad-btn cad-nav-btn"></button></div>';
    // happy-dom can't parse :is(): expand it by hand into its selector list
    const list = sel.trim().replace(/:is\(([^)]*)\)\s*(.*)$/, (_, a, rest) => a.split(',').map((x) => `${x.trim()} ${rest}`).join(', '));
    expect(host.querySelector('button').matches(list)).toBe(true);
  });
  // owner 2026-12-23 ("Expand tool in 2d editor is blue, why?"): a leftover inline accent colour (2026-04) made Expand look
  // armed while it wasn't; a tool's blue is its ACTIVE state only (the stylesheet's), never its own markup
  // (Delete's red stays: a warning colour, not the armed look)
  it('no editor tool button carries the armed (accent) colour in its own markup', () => {
    const coloured = [...doc.querySelectorAll('#editorToolbarArtwork .tool-btn, #editorToolbarBrick button, #editorToolbarHeight button')]
      .filter((b) => /(^|;)\s*color\s*:\s*var\(--cad-accent/.test(b.getAttribute('style') || '')).map((b) => b.id);
    expect(coloured).toEqual([]);
  });
});

// owner 2026-12-23 ("This stepper button is too big, do we have a standard one?"): the top bar's hand-wired steppers
// (.stepper-container: Stroke, Font size, Expand Detail) take the STANDARD stepper's touch sizes (.cad-stepper's: buttons
// --cad-stepper-btn-width wide, the --cad-stepper-touch height, the 96 px floor) -- one rule for both shapes
describe('the top bar steppers = the standard stepper sizes', () => {
  const CSS = readFileSync(resolve(__dirname, '../bspline-frame-builder/styles/editor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rulesFor = (sel) => [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, s]) => s.split(',').map((x) => x.trim()).includes(sel)).map(([, s, b]) => ({ sels: s.split(',').map((x) => x.trim()), body: b }));
  it('a top bar stepper button is as wide as a standard one', () => {
    const w = rulesFor('.stepper-container button').map((r) => /width:\s*([^;!]+)/.exec(r.body)?.[1].trim()).filter(Boolean);
    expect(w).toEqual(['var(--cad-stepper-btn-width)']);
  });
  it('the container and the standard stepper share one rule (height, floor)', () => {
    const r = rulesFor('.stepper-container');
    expect(r.length).toBe(1);
    expect(r[0].sels).toContain('.cad-stepper');
  });
});
