/**
 * Owner 2026-12-22 (phone, live site, 2D editor, Lattice tab): "Header is going down before the end of panel is actually
 * at top" / "before the top of panel reached the top". Measured (tools/repro/phone_sheet_sticky_heads.mjs, 390 x 844):
 * the settings panel (#editorLayersPanel) sat in the phone sheet's scroller (#editorDrawerBody) as a flex item that
 * SHRANK to the scroller's height (297 px of a 1348 px content), its content overflowing. Its pinned head
 * (#artTabsHead, a .sticky-actions bar) is sticky only inside that 297 px box, so it scrolled away after ~120 px --
 * while main/sticky-heads.js still parked every card header under it (--sticky-head-top 115 px = the bar's 129 px + its
 * -14 px top). The headers then pinned 115 px below the sheet's top, over their own cards' content.
 * Cause: `#editorDrawerBody > .editor-layers-panel { flex: 1 1 auto }` (styles/editor.css, the editor layer stack,
 * 89210a41) beat the panel's own `flex-shrink: 0` on the phone too. On the phone the panel must keep its content
 * height (the drawer body scrolls it), so its pinned head stays pinned over the whole panel, as on the desktop.
 * These tests resolve the REAL cascade of styles/editor.css for the REAL palette markup: every rule whose selector
 * matches the element (the phone @media block counted only on the phone), ordered by !important, specificity and
 * source order -- the winning flex-shrink.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';

const root = path.resolve(process.cwd(), 'bspline-frame-builder');
const CSS = readFileSync(path.join(root, 'styles/editor.css'), 'utf8');
const HTML = readFileSync(path.join(root, 'b-spline-gen/html/bspline_gen_palette.html'), 'utf8');
const doc = new DOMParser().parseFromString(HTML.replace(/<link[^>]*>/g, '').replace(/<script[\s\S]*?<\/script>/g, ''), 'text/html');

/** the editor's phone breakpoint block (the first query of it: max-width 767px) */
const PHONE_MEDIA = /\(max-width:\s*767px\)/;

/** [ids, classes/attrs/pseudo-classes, elements] of one compound selector list item */
function specificity(sel) {
  let s = sel, a = 0, b = 0, c = 0;
  s = s.replace(/:(not|is|has)\(([^()]*)\)/g, (_, _k, inner) => { const x = specificity(inner); a += x[0]; b += x[1]; c += x[2]; return ''; });
  s = s.replace(/::[\w-]+/g, () => { c++; return ''; });
  s = s.replace(/#[\w-]+/g, () => { a++; return ''; });
  s = s.replace(/\.[\w-]+|\[[^\]]*\]|:[\w-]+/g, () => { b++; return ''; });
  for (const t of s.split(/[\s>+~]+/)) if (/^[a-z][\w-]*$/i.test(t)) c++;
  return [a, b, c];
}
const cmpSpec = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

/** flex-shrink from a `flex` shorthand value (the forms the stylesheet uses) */
function shrinkOfFlex(v) {
  const t = v.trim().split(/\s+/);
  if (t[0] === 'none') return 0;
  if (t[0] === 'auto' || t[0] === 'initial') return 1;
  return t.length >= 2 && /^[\d.]+$/.test(t[1]) ? Number(t[1]) : 1;
}

/** The winning flex-shrink of `el` under editor.css: { value, selector }. `phone`: the phone @media block applies. */
function winningShrink(el, phone) {
  const cands = [];
  let order = 0;
  postcss.parse(CSS).walkRules((rule) => {
    order++;
    const media = rule.parent && rule.parent.type === 'atrule' && rule.parent.name === 'media' ? rule.parent.params : null;
    if (media && !(phone && PHONE_MEDIA.test(media))) return;
    if (rule.parent && rule.parent.type === 'atrule' && rule.parent.name !== 'media') return;
    for (const sel of rule.selectors) {
      let hit = false;
      try { hit = el.matches(sel); } catch { hit = false; }
      if (!hit) continue;
      rule.walkDecls((d) => {
        if (d.prop === 'flex-shrink') cands.push({ value: Number(d.value), important: d.important, spec: specificity(sel), order, selector: sel });
        if (d.prop === 'flex') cands.push({ value: shrinkOfFlex(d.value), important: d.important, spec: specificity(sel), order, selector: sel });
      });
    }
  });
  cands.sort((x, y) => (x.important - y.important) || cmpSpec(x.spec, y.spec) || x.order - y.order);
  const w = cands.at(-1);
  return w ? { value: w.value, selector: w.selector } : { value: 1, selector: '(initial)' };
}

const byId = (id) => doc.getElementById(id);

describe('phone sheet: the settings panel keeps its content height, so its pinned head stays pinned', () => {
  it('the real markup: the panels sit in the drawer body, inside #editorMobileDrawer', () => {
    for (const id of ['editorLayersPanel', 'editorBrickPanel', 'editorHeightPanel']) {
      expect(byId(id), id).toBeTruthy();
      expect(byId(id).closest('#editorDrawerBody'), id).toBeTruthy();
      expect(byId(id).closest('#editorMobileDrawer'), id).toBeTruthy();
    }
    expect(byId('editorLayersPanel').querySelector(':scope > .sticky-actions')?.id).toBe('artTabsHead');
    expect(byId('editorBrickPanel').querySelector(':scope > .sticky-actions')).toBeTruthy();
  });
  it('phone: Vector / Lattice (#editorLayersPanel) and Brick (#editorBrickPanel) never shrink in the scrolling drawer body', () => {
    for (const id of ['editorLayersPanel', 'editorBrickPanel']) {
      const w = winningShrink(byId(id), true);
      expect({ id, shrink: w.value, by: w.selector }).toEqual({ id, shrink: 0, by: w.selector });
    }
  });
  it('phone: a split panel (Pixel, its own scroller under a fixed head) still fills the drawer body and shrinks to it', () => {
    expect(winningShrink(byId('editorHeightPanel'), true).value).toBe(1);
  });
  it('desktop: the panel is its own scroller in the column, so it still shrinks to the column', () => {
    expect(winningShrink(byId('editorLayersPanel'), false).value).toBe(1);
    expect(winningShrink(byId('editorBrickPanel'), false).value).toBe(1);
  });
});
