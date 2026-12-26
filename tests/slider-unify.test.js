/**
 * Fred 2026-12-25 (iPad, TERRAIN TEXTURE > Edit Filter: "Can we make sliders handle bigger? And I also have 2 types of
 * slider here, should be one only"): ONE slider look app-wide, base.css's .cad-slider. The Edit Filter's tweak rows
 * (core/noise/tweaks-ui.js buildRow) were a bare native range (blue filled track, big white thumb) beside the Anatomy
 * Amount row's .cad-slider; they now carry the class and the Amount row's own row shape (.cad-slider-row, the range,
 * a .cad-stepper box), keeping their reset. The handle: >= 22 px, >= 28 px on a coarse pointer, read from the real
 * stylesheet (the declared size, its custom property resolved, and the coarse override).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildRow } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { populateAnatomySelect } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';
import { ANATOMY_CONTROLS } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';

const BASE_CSS = readFileSync('bspline-frame-builder/styles/base.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');

/** the declarations of the first `selector {` block at the top level of `css` (or inside the given block text) */
function block(css, selector) {
  const at = css.indexOf(selector + ' {');
  if (at < 0) return null;
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}
const decl = (body, prop) => body?.match(new RegExp(`(?:^|[;\\s])${prop.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`))?.[1].trim() ?? null;
/** every `@media (pointer: coarse) { ... }` block's text */
function coarseBlocks(css) {
  const out = [];
  for (let i = css.indexOf('@media (pointer: coarse)'); i >= 0; i = css.indexOf('@media (pointer: coarse)', i + 1)) {
    let depth = 0, j = css.indexOf('{', i);
    const start = j;
    for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) break; }
    out.push(css.slice(start + 1, j));
  }
  return out;
}
/** a px length, a var() resolved against `vars` */
function px(value, vars) {
  const v = value?.match(/^var\((--[\w-]+)\)$/);
  const s = v ? vars[v[1]] : value;
  const m = s?.match(/^(\d+(?:\.\d+)?)px$/);
  return m ? Number(m[1]) : NaN;
}

describe('one slider: the Edit Filter tweak rows are the app\'s .cad-slider rows', () => {
  beforeEach(() => { document.body.innerHTML = ''; P.filterTweaks = {}; });

  it('a tweak row\'s range carries .cad-slider, in a .cad-slider-row with a .cad-stepper box, its reset kept', () => {
    const schema = NoiseTweaks.simplex;
    expect(schema.length).toBeGreaterThan(0); // the default filter has rows (Warp Frequency, Warp Strength)
    for (const t of schema) {
      const row = buildRow('simplex', t);
      const range = row.querySelector('input[type=range]');
      expect(range.classList.contains('cad-slider'), t.key).toBe(true);
      expect(range.parentElement.classList.contains('cad-slider-row'), t.key).toBe(true);
      const num = row.querySelector('input[type=number]');
      expect(num.parentElement.classList.contains('cad-stepper'), t.key).toBe(true);
      expect(num.parentElement.parentElement).toBe(range.parentElement);
      expect(row.querySelector('.tweak-reset')).not.toBeNull();
    }
  });

  it('the same shape as the Anatomy Amount row (range.cad-slider, then a .cad-stepper of the same width)', () => {
    // the Amount row's home since 2026-12-25: the ANATOMY panel's Strength group, built from the palette's panel by
    // main/anatomy-ui.js -- and every other row of that panel (Bones, Flesh, Position) has the same shape
    document.body.innerHTML = HTML.slice(HTML.indexOf('<div class="panel panel-anatomy">'), HTML.indexOf('<!-- FLATTEN BAND'));
    populateAnatomySelect();
    const amount = document.getElementById('anatomyAmountSlider');
    expect(amount.closest('[data-anatomy-group="strength"]')).not.toBeNull();
    const tweak = buildRow('simplex', NoiseTweaks.simplex[0]).querySelector('input[type=range]');
    for (const ref of [amount, ...ANATOMY_CONTROLS.filter((c) => c.type !== 'toggle').map((c) => document.getElementById(`${c.key}Slider`))]) {
      expect(tweak.className, ref.id).toBe(ref.className);
      expect(tweak.parentElement.className, ref.id).toBe(ref.parentElement.className);
      expect(tweak.nextElementSibling.className, ref.id).toBe(ref.nextElementSibling.className);
      expect(tweak.nextElementSibling.style.width, ref.id).toBe(ref.nextElementSibling.style.width);
    }
  });
});

describe('a bigger handle on every .cad-slider (base.css)', () => {
  const base = block(BASE_CSS, 'input[type="range"].cad-slider');
  const vars = { '--cad-slider-thumb': decl(base, '--cad-slider-thumb'), '--cad-slider-track': decl(base, '--cad-slider-track') };
  const coarse = coarseBlocks(BASE_CSS).map((b) => block(b, 'input[type="range"].cad-slider')).find(Boolean);
  const coarseVars = { ...vars, '--cad-slider-thumb': decl(coarse, '--cad-slider-thumb') ?? vars['--cad-slider-thumb'] };

  for (const pseudo of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
    it(`${pseudo}: >= 22 px on a fine pointer, >= 28 px on a coarse one, round, inside its own declared size`, () => {
      const thumb = block(BASE_CSS, `input[type="range"].cad-slider${pseudo}`);
      expect(thumb, pseudo).not.toBeNull();
      expect(px(decl(thumb, 'width'), vars)).toBeGreaterThanOrEqual(22);
      expect(px(decl(thumb, 'height'), vars)).toBeGreaterThanOrEqual(22);
      expect(px(decl(thumb, 'width'), coarseVars)).toBeGreaterThanOrEqual(28);
      expect(px(decl(thumb, 'height'), coarseVars)).toBeGreaterThanOrEqual(28);
      expect(decl(thumb, 'box-sizing')).toBe('border-box'); // the white ring counts inside the size
    });
  }

  it('the input is as tall as its handle (the row is the touch target) and draws a 6 px track', () => {
    expect(px(decl(base, 'height'), vars)).toBe(px(decl(block(BASE_CSS, 'input[type="range"].cad-slider::-webkit-slider-thumb'), 'height'), vars));
    expect(px(decl(base, 'height'), coarseVars)).toBeGreaterThanOrEqual(28);
    expect(px(vars['--cad-slider-track'], {})).toBe(6);
    expect(decl(base, 'background')).toContain('var(--cad-slider-track)');
  });
});
