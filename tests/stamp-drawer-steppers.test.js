/**
 * Bricks UI review B7 (2026-12-26, headless at 1400 x 900): in the editor's Vector Stamp drawer (#stampLayerSettings) the
 * number boxes' - / + were cut off -- scrollWidth 81 > clientWidth 73 on Height, Blur, Smoothing, Smooth terrain, Fillet,
 * Rotation and Scale: each stepper was an inline 75 px wide, less than its own content (two buttons + the value's floor).
 * Each stepper there is now at least as wide as that content -- the floor read from the palette's own stepper styles.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const EDITOR_CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const px = (css, sel, prop) => Number((css.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*?\\b${prop}:\\s*(\\d+(?:\\.\\d+)?)px`)) || [])[1]);

describe('B7: the Stamp drawer\u2019s steppers fit their - / + (desktop)', () => {
  it('every stepper in #stampLayerSettings is at least as wide as two buttons + the value floor + its border', () => {
    // the palette's own desktop stepper styles (its inline <style>)
    const btn = px(HTML, '.cad-stepper button', 'width'), floor = px(HTML, '.cad-stepper input', 'min-width');
    expect(btn).toBeGreaterThan(0);
    expect(floor).toBeGreaterThan(0);
    const need = 2 * btn + floor + 2; // + the stepper's 1 px border each side
    const wide = px(EDITOR_CSS, '.cad-stepper.cad-stepper-wide', 'width');
    document.body.innerHTML = BODY;
    const steppers = [...document.querySelectorAll('#stampLayerSettings .cad-stepper')];
    expect(steppers.length).toBeGreaterThanOrEqual(7);
    const narrow = steppers.map((s) => {
      const inline = parseFloat(s.style.width) || null;
      const w = s.classList.contains('cad-stepper-wide') ? Math.max(wide, inline || 0) : inline;
      return { id: s.querySelector('input')?.id, w };
    }).filter((x) => x.w != null && x.w < need);
    expect(narrow, `need ${need}px`).toEqual([]);
  });
});
