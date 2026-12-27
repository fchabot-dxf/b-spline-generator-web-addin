/**
 * Owner 2026-12-27: a number box's [-] / [+] STOP at the paired slider's min / max (like the native spinner); typing
 * outside the range still works (no clamp), and a click from outside the range steps to the nearest end.
 * Real attachNumberSteppers on real palette HTML.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';

const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const btn = (id, w) => { const b = $(id).closest('.cad-stepper').querySelectorAll('button'); return w === '+' ? b[b.length - 1] : b[0]; };

beforeAll(() => {
  document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  attachNumberSteppers(document);
});

describe('stepper end stops (paired slider range)', () => {
  const id = 'textureStrength';
  const lo = () => Number($(id + 'Slider').min), hi = () => Number($(id + 'Slider').max);
  it('the slider carries a real range', () => { expect(hi()).toBeGreaterThan(lo()); });
  it('+ at the slider max stays; - at the slider min stays', () => {
    $(id).value = String(hi()); btn(id, '+').click(); expect(Number($(id).value)).toBe(hi());
    $(id).value = String(lo()); btn(id, '-').click(); expect(Number($(id).value)).toBe(lo());
  });
  it('one step below max still steps, and lands no higher than max', () => {
    $(id).value = String(hi() - 0.005); btn(id, '+').click(); expect(Number($(id).value)).toBe(hi());
  });
  it('typed above max: - goes to max, + stays; typed below min: + goes to min, - stays; typing itself is not clamped', () => {
    $(id).value = String(hi() + 5); $(id).dispatchEvent(new Event('change', { bubbles: true }));
    expect(Number($(id).value)).toBe(hi() + 5);
    btn(id, '+').click(); expect(Number($(id).value)).toBe(hi() + 5);
    btn(id, '-').click(); expect(Number($(id).value)).toBe(hi());
    $(id).value = String(lo() - 5);
    btn(id, '-').click(); expect(Number($(id).value)).toBe(lo() - 5);
    btn(id, '+').click(); expect(Number($(id).value)).toBe(lo());
  });
  it('the button at the end wears the disabled class', () => {
    $(id).value = String(hi()); $(id).dispatchEvent(new Event('input', { bubbles: true }));
    expect(btn(id, '+').classList.contains('disabled')).toBe(true);
    expect(btn(id, '-').classList.contains('disabled')).toBe(false);
  });
});

describe('stepper end stops (box with no slider)', () => {
  it('uses the number input\'s own min / max', () => {
    const inp = document.createElement('input'); inp.type = 'number'; inp.id = 'zzBare'; inp.min = '1'; inp.max = '3'; inp.step = '1';
    const host = document.createElement('div'); host.appendChild(inp); document.body.appendChild(host);
    attachNumberSteppers(document, host);
    const [m, p] = host.querySelectorAll('button');
    inp.value = '3'; p.click(); expect(inp.value).toBe('3');
    inp.value = '1'; m.click(); expect(inp.value).toBe('1');
  });
});
