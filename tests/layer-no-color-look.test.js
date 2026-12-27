/**
 * COLOUR OFF KEEPS THE CARVING TOOL'S THICKNESS AND FILL (Fred 2026-12-27, iPad, Vector layer with "Its own colours" off:
 * "Strokes should still show their thickness and fill as they're carving tool, they simply don't have color").
 * The display rule is styles/editor.css `.layer-no-color` (the class layers.js applyLayerState puts on every element of a
 * colour-off layer). Real shapes: the elements the pen/shape tools write (stroke-width attr = the STROKE setting, in the
 * board's units), the real stylesheet, real selector matching. Display only: the rule never rewrites an attribute.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const CSS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bspline-frame-builder/styles/editor.css'), 'utf8');

/** Every rule of the sheet whose selector names .layer-no-color: [{ selector, decls: {prop: value} }] (one entry per selector). */
function noColorRules() {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const stripped = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(stripped))) {
    if (!m[1].includes('layer-no-color')) continue;
    const decls = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).replace('!important', '').trim(); }
    for (const sel of m[1].split(',')) out.push({ selector: sel.trim(), decls });
  }
  return out;
}

/** What the sheet declares for el (the !important declarations of the matching .layer-no-color rules, merged in order). */
function lookOf(el) {
  const look = {};
  for (const r of noColorRules()) { let hit = false; try { hit = el.matches(r.selector); } catch (_) { /* unsupported selector */ } if (hit) Object.assign(look, r.decls); }
  return look;
}

function mount(html) {
  const host = document.createElement('div');
  host.id = 'editorSVGContainer';
  host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${html}</svg>`;
  document.body.appendChild(host);
  return host;
}

describe('colour-off display look (.layer-no-color)', () => {
  let host;
  beforeAll(() => {
    host = mount(`
      <path id="line" class="layer-no-color" d="M0 0L5 5" fill="none" stroke="#e53935" stroke-width="0.4"/>
      <polygon id="shape" class="layer-no-color" points="0,0 4,0 4,4" fill="#43a047" stroke="#1565c0" stroke-width="0.4"/>
      <rect id="fillOnly" class="layer-no-color" width="3" height="3" fill="#43a047" stroke="none"/>
      <text id="txt" class="layer-no-color" fill="#e53935" font-size="3">Hi<tspan id="tsp">x</tspan></text>
      <path id="own" d="M0 0L5 5" fill="#43a047" stroke="#e53935" stroke-width="0.4"/>`);
  });

  it('a stroke keeps its own width: no width or screen-space override is declared for a line or a shape', () => {
    for (const id of ['line', 'shape']) {
      const look = lookOf(host.querySelector('#' + id));
      expect(look['stroke-width'], id + ' stroke-width').toBeUndefined();
      expect(look['vector-effect'], id + ' vector-effect').toBeUndefined();
      expect(look.stroke, id + ' stroke is a neutral grey, not the element colour').toMatch(/^#([0-9a-f]{2})\1\1$/i);
    }
  });

  it('a filled shape keeps a fill (neutral grey, partial opacity); a line (fill none) and a fill-less stroke stay unfilled', () => {
    const shape = lookOf(host.querySelector('#shape'));
    expect(shape.fill).toMatch(/^#([0-9a-f]{2})\1\1$/i);
    expect(Number(shape['fill-opacity'])).toBeGreaterThan(0);
    expect(Number(shape['fill-opacity'])).toBeLessThan(1);
    expect(lookOf(host.querySelector('#line')).fill).toBeUndefined();
    const fillOnly = lookOf(host.querySelector('#fillOnly'));
    expect(fillOnly.fill).toBeDefined();
    expect(fillOnly.stroke, 'a stroke="none" shape gets no stroke added').toBeUndefined();
  });

  it('a text keeps the true-outline look (no fill, a thin screen-width line)', () => {
    for (const id of ['txt', 'tsp']) {
      const look = lookOf(host.querySelector('#' + id));
      expect(look.fill, id).toBe('none');
      expect(look['stroke-width'], id).toBe('1.75px');
    }
  });

  it('colour on (no class) is untouched, and the rule rewrites no attribute', () => {
    expect(lookOf(host.querySelector('#own'))).toEqual({});
    expect(host.querySelector('#shape').getAttribute('stroke-width')).toBe('0.4');
    expect(host.querySelector('#shape').getAttribute('fill')).toBe('#43a047');
  });
});
