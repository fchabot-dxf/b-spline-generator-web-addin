/**
 * Fred 2026-12-31 ("make the joint width to be like the depth, on same line as its label"): Grout width (in) is laid out
 * like Joint depth (in) -- one .cad-slider-row holding the label (left) and the compact stepper (right), not a full-width
 * input under its label.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>')).replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '');

const shape = (inputId, labelId) => {
  const input = document.getElementById(inputId);
  const row = input.closest('.cad-slider-row');
  return {
    stepper: !!input.parentElement && input.parentElement.classList.contains('cad-stepper') && input.parentElement.classList.contains('cad-stepper-wide'),
    labelInRow: !!row && row.contains(document.getElementById(labelId)),
    fullWidth: input.style.width === '100%',
  };
};

describe('Grout width row = Joint depth row', () => {
  it('Joint depth: label and compact stepper on one line (the reference)', () => {
    expect(shape('brickGroutDepth', 'brickGroutDepthLabel')).toEqual({ stepper: true, labelInRow: true, fullWidth: false });
  });
  it('Grout width: the same -- label and compact stepper on one line', () => {
    expect(shape('brickGroutWidth', 'brickGroutWidthLabel')).toEqual({ stepper: true, labelInRow: true, fullWidth: false });
  });
});
