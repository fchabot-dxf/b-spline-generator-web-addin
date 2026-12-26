/**
 * Advisor 2026-12-26 (Fred's Leaf veins review): Follow Frame is an on / off choice, so it draws as a real checkbox row,
 * not a 0..1 slider. One mechanism for any on / off tweak: a filter's tweak schema declares type 'toggle'
 * (core/noise/index.js NoiseTweaks) and core/noise/tweaks-ui.js buildRow draws it from TWEAK_ROW_TYPES. The stored
 * value stays 1 / 0 in P.filterTweaks, so a saved board reads the same.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildRow } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { NoiseTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const schemaOf = (id, key) => NoiseTweaks[id].find(s => s.key === key);

beforeEach(() => {
  document.body.innerHTML = '';
  P.filterTweaks = {};
});

describe('a toggle tweak draws as a checkbox row', () => {
  it('every leaf species declares Follow Frame as a toggle', () => {
    const leafIds = Object.keys(NoiseTweaks).filter(id => id.startsWith('leaf-'));
    expect(leafIds.length).toBe(8);
    for (const id of leafIds) expect(schemaOf(id, 'followFrame')?.type, id).toBe('toggle');
  });

  it('Follow Frame: one checkbox, no slider, off by default', () => {
    const row = buildRow('leaf-maple', schemaOf('leaf-maple', 'followFrame'));
    document.body.appendChild(row);
    const boxes = row.querySelectorAll('input[type=checkbox]');
    expect(boxes.length).toBe(1);
    expect(row.querySelector('input[type=range]')).toBeNull();
    expect(row.querySelector('.cad-stepper')).toBeNull();
    expect(boxes[0].checked).toBe(false);
    expect(row.textContent).toContain('Follow Frame');
    expect(row.classList.contains('tweak-row')).toBe(true);
  });

  it('checking stores 1, unchecking stores 0, reset clears the override', () => {
    const row = buildRow('leaf-oak', schemaOf('leaf-oak', 'followFrame'));
    document.body.appendChild(row);
    const box = row.querySelector('input[type=checkbox]');
    box.click();
    expect(P.filterTweaks['leaf-oak'].followFrame).toBe(1);
    expect(row.classList.contains('tweak-modified')).toBe(true);
    box.click();
    expect(P.filterTweaks['leaf-oak'].followFrame).toBe(0);
    expect(row.classList.contains('tweak-modified')).toBe(false);
    box.click();
    row.querySelector('.tweak-reset').click();
    expect(P.filterTweaks['leaf-oak']?.followFrame).toBeUndefined();
    expect(box.checked).toBe(false);
  });

  it('a saved 1 opens checked', () => {
    P.filterTweaks = { 'leaf-fig': { followFrame: 1 } };
    const row = buildRow('leaf-fig', schemaOf('leaf-fig', 'followFrame'));
    expect(row.querySelector('input[type=checkbox]').checked).toBe(true);
    expect(row.classList.contains('tweak-modified')).toBe(true);
  });

  it('slider tweaks still draw as sliders', () => {
    const row = buildRow('leaf-maple', schemaOf('leaf-maple', 'veinHeight'));
    expect(row.querySelector('input[type=range]')).not.toBeNull();
    expect(row.querySelector('input[type=checkbox]')).toBeNull();
  });

  it('the toggle row is a >= 28 px tap target (phone first)', () => {
    const m = CSS.match(/\.tweak-row\.tweak-toggle\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(parseFloat(m[1].match(/min-height\s*:\s*([\d.]+)px/)?.[1])).toBeGreaterThanOrEqual(28);
  });
});
