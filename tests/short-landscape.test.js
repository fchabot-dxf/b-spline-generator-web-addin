/**
 * PHONE LANDSCAPE (Fred 2026-12-19, "do it": a phone held sideways, e.g. in a clip-on game controller). editor/breakpoints.js
 * declares ONE condition for a short landscape touch screen (SHORT_LANDSCAPE_QUERY) and every layout keys on it: the app
 * shell's side-by-side (3D left, sidebar right) and the editor's one slim top row. Before it, an 844 x 390 phone stacked the
 * 3D view into a 120 px strip (the app shell's landscape layout needed >= 901 px). The portrait / desktop queries exclude it
 * and are otherwise unchanged -- checked here by evaluating the declared query STRINGS, the same strings matchMedia and the
 * stylesheets use, at real device sizes.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/editor/breakpoints.js';

const { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY, EDITOR_MOBILE_QUERY, EDITOR_LANDSCAPE_PHONE_QUERY } = BP;
// the condition the layouts use (a build without the one declared name has only the app shell's landscape query)
const SHORT_LANDSCAPE = BP.SHORT_LANDSCAPE_QUERY ?? LANDSCAPE_PHONE_QUERY;

/** A level-3 media query (comma list of `(feature: value)` clauses joined by `and`) at a viewport: w x h CSS px, pointer. */
function mq(query, { w, h, pointer }) {
  return query.split(',').some((clause) => [...clause.matchAll(/\(([a-z-]+):\s*([a-z0-9]+)\)/g)].every(([, f, v]) => {
    const px = parseFloat(v);
    switch (f) {
      case 'max-width': return w <= px;
      case 'min-width': return w >= px;
      case 'max-height': return h <= px;
      case 'min-height': return h >= px;
      case 'pointer': return pointer === v;
      case 'orientation': return v === (w > h ? 'landscape' : 'portrait');
      default: throw new Error(`unknown media feature ${f} in ${query}`);
    }
  }));
}
const coarse = (w, h) => ({ w, h, pointer: 'coarse' });

// Fred's Pixel 10 Pro in Chrome held sideways; an iPhone-class phone; a large phone; a small phone (iPhone SE ~667 x 375)
const PHONES_SIDEWAYS = [coarse(952, 360), coarse(844, 390), coarse(932, 430), coarse(740, 360), coarse(667, 375)];
const NOT_SIDEWAYS = [
  coarse(390, 844), coarse(360, 740), // portrait phones
  coarse(1024, 768), coarse(768, 1024), coarse(1180, 820), // tablets, either way up
  { w: 1280, h: 800, pointer: 'fine' }, { w: 800, h: 450, pointer: 'fine' }, // desktop; a short desktop window / docked palette
  { w: 952, h: 360, pointer: 'none' },
];

describe('phone landscape: one declared condition', () => {
  it('matches every phone held sideways (Pixel 10 Pro 952 x 360, 844 x 390, 932 x 430, small phones)', () => {
    for (const v of PHONES_SIDEWAYS) expect(mq(SHORT_LANDSCAPE, v), `${v.w}x${v.h}`).toBe(true);
  });
  it('the app shell and the editor both use it: side by side at 844 x 390, never the portrait stack / bottom drawer', () => {
    expect(LANDSCAPE_PHONE_QUERY).toBe(SHORT_LANDSCAPE);
    expect(EDITOR_LANDSCAPE_PHONE_QUERY).toBe(SHORT_LANDSCAPE);
    for (const v of PHONES_SIDEWAYS) {
      expect(mq(MOBILE_QUERY, v), `app portrait at ${v.w}x${v.h}`).toBe(false);
      expect(mq(EDITOR_MOBILE_QUERY, v), `editor portrait at ${v.w}x${v.h}`).toBe(false);
    }
  });
  it('does not match portrait phones, tablets or desktops', () => {
    for (const v of NOT_SIDEWAYS) expect(mq(SHORT_LANDSCAPE, v), `${v.w}x${v.h} ${v.pointer}`).toBe(false);
  });
  it('portrait, tablet and desktop layouts are unchanged: outside the condition the queries are the old width-only ones', () => {
    let checked = 0;
    for (const pointer of ['fine', 'coarse', 'none']) for (let w = 300; w <= 1500; w += 20) for (let h = 300; h <= 1100; h += 20) {
      const v = { w, h, pointer };
      const L = mq(SHORT_LANDSCAPE, v);
      expect(mq(MOBILE_QUERY, v) && L, `both at ${w}x${h} ${pointer}`).toBe(false);
      expect(mq(EDITOR_MOBILE_QUERY, v) && L, `editor both at ${w}x${h} ${pointer}`).toBe(false);
      if (L) continue;
      checked++;
      expect(mq(MOBILE_QUERY, v), `app ${w}x${h} ${pointer}`).toBe(w <= BP.MOBILE_MAX_PX);
      expect(mq(EDITOR_MOBILE_QUERY, v), `editor ${w}x${h} ${pointer}`).toBe(w <= BP.EDITOR_MOBILE_MAX_PX);
    }
    expect(checked).toBeGreaterThan(5000);
  });
  it('the stylesheets carry the same condition: the landscape layouts, the slim header and the one-row editor top', () => {
    const app = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    const ed = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    const page = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    const block = (css, startsWith) => { const at = css.indexOf(`@media ${SHORT_LANDSCAPE} {\n${startsWith}`); return at < 0 ? '' : css.slice(at, css.indexOf('\n}', at)); };
    expect(block(app, '    .cad-main-content {')).toMatch(/grid-template-columns: 1fr auto var\(--cad-sidebar-width\)/);
    expect(page).toContain(`@media ${SHORT_LANDSCAPE} {\n      :root {\n        --cad-navbar-touch: 32px;`); // >= 28 px targets
    const top = block(ed, '    /* NOT position:fixed');
    expect(top).toMatch(/#svgEditorModal \.cad-modal-window\.overhauled \{\s*display: grid !important;/);
    expect(top).toMatch(/> #editorToolbarTop \{\s*grid-column: 1;\s*grid-row: 1;/);
    expect(top).toMatch(/> #svgEditorHeader \{\s*grid-column: 2;\s*grid-row: 1;/);
    expect(top).toMatch(/> \.cad-modal-body \{\s*grid-column: 1 \/ -1;\s*grid-row: 2;/);
  });
});
