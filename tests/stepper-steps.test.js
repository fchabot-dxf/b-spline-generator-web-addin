/**
 * Stepper click size (Fred 2026-12-26: "steppers have too large increments"). Real palette HTML, the real
 * attachNumberSteppers: one [+] / [-] click moves by the input's step, else its paired slider's step, else the declared
 * STEPPER_STEPS entry, else 1. Only the click size: the inputs' own step attributes are untouched.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { attachNumberSteppers, stepperStep, STEPPER_STEPS } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';

const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const btn = (id, which) => { const b = $(id).closest('.cad-stepper').querySelectorAll('button'); return which === '+' ? b[b.length - 1] : b[0]; };
const click = (id, which) => btn(id, which).click();

beforeAll(() => {
  document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  attachNumberSteppers(document);
});

describe('stepper click size', () => {
  it('detailDensity (slider step 0.01, no box step) moves 0.01, not 1', () => {
    $('detailDensity').value = '0.5'; click('detailDensity', '+');
    expect($('detailDensity').value).toBe('0.51');
  });
  it('textureStrength follows its slider step', () => {
    $('textureStrength').value = '1'; click('textureStrength', '+');
    expect($('textureStrength').value).toBe('1.01');
    click('textureStrength', '-'); click('textureStrength', '-');
    expect($('textureStrength').value).toBe('0.99');
  });
  it('scale / smoothRadius follow 0.1', () => {
    $('scale').value = '3.7'; click('scale', '+'); expect($('scale').value).toBe('3.8');
    $('smoothRadius').value = '1.2'; click('smoothRadius', '-'); expect($('smoothRadius').value).toBe('1.1');
  });
  it('widthIn / heightIn / window fields (step any) move 1/8 in', () => {
    for (const id of ['widthIn', 'heightIn', 'frameWindowPosX', 'frameWindowSizeH']) {
      $(id).value = '10'; click(id, '+'); expect($(id).value, id).toBe('10.125');
    }
  });
  it('the editor window fields (inside a <label>, which jsdom re-clicks) resolve to 1/8 in', () => {
    for (const id of ['editorWindowPosX', 'editorWindowPosY', 'editorWindowSizeW', 'editorWindowSizeH']) expect(stepperStep($(id)), id).toBe(0.125);
  });
  it('brickSeed stays whole steps', () => {
    $('brickSeed').value = '5'; click('brickSeed', '+'); expect($('brickSeed').value).toBe('6');
  });
  it('an own numeric step still wins, and the step attribute is not rewritten', () => {
    expect($('frameThickness').getAttribute('step')).toBe('0.0625');
    $('frameThickness').value = '1'; click('frameThickness', '+'); expect($('frameThickness').value).toBe('1.0625');
    expect($('widthIn').getAttribute('step')).toBe('any');
    expect($('detailDensity').hasAttribute('step')).toBe(false);
  });
  it('no stepped number box falls back to a whole unit unless it is an integer field', () => {
    const whole = new Set(['brickSeed', 'undo-limit']);
    const bad = [...document.querySelectorAll('.cad-stepper input[type="number"]')]
      .filter((i) => i.id && stepperStep(i) === 1 && !whole.has(i.id) && !(Number(i.step) === 1)).map((i) => i.id);
    expect(bad).toEqual([]);
    expect(Object.keys(STEPPER_STEPS)).toContain('widthIn');
  });
});