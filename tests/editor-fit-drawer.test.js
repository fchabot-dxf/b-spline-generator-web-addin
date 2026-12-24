/**
 * Owner 2026-12-23 (phone, Chrome Android, live site): "the reset view button clips the canvas at the bottom" -- after Fit
 * the board's bottom rows sat under the editor's bottom drawer.
 *
 * Measured (tools/repro/editor_fit_drawer_probe.mjs, .evidence/editor-fit-drawer): the editor modal was sized by 100vh,
 * the LARGE viewport on a phone browser (its URL bar retracted) -- with the bar shown (390 x 788 visible, 100vh = 844) the
 * modal ran 56 px past the screen bottom while the fixed drawer sits AT the visible bottom. The canvas stops
 * --drawer-height above the MODAL's bottom, so the svg box (what Fit fits into) ended 56 px under the drawer's top: a
 * height-bound board lost its bottom 56 px (raised drawer: board bottom 396, drawer top 340). The modal is now sized by
 * 100dvh, as the app shell is (tests/ipad-shell-css.test.js). And on a coarse pointer Fit now keeps the board's top /
 * bottom FIT_EDGE_MARGIN_PX inside the visible canvas too (it kept only left / right): the board's bottom edge no longer
 * sits right on the drawer's top.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { edgeMarginZoom, FIT_EDGE_MARGIN_PX, viewboxFor, viewScale, fittedView } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-view.js';

const css = readFileSync(path.resolve(__dirname, '../bspline-frame-builder/styles/editor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every rule body for `sel` (top-level and inside @media blocks), comments stripped. */
const rules = (sel) => [...css.matchAll(new RegExp('(?:^|[}\\s])' + sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'g'))].map((m) => m[1]);

describe('the editor modal is sized by the VISIBLE viewport (100dvh), not the large one', () => {
  for (const sel of ['.cad-modal-overlay', '.cad-modal-window.overhauled']) {
    it(`${sel}: every height: 100vh is followed by height: 100dvh (100vh only as the fallback)`, () => {
      const bodies = rules(sel).filter((b) => /height:\s*100vh/.test(b));
      expect(bodies.length).toBeGreaterThan(0);
      for (const b of bodies) {
        expect(b).toMatch(/(?:^|[;\s])height:\s*100vh\s*!important;\s*height:\s*100dvh\s*!important;/);
        if (/max-height:\s*100vh/.test(b)) expect(b).toMatch(/max-height:\s*100vh\s*!important;\s*max-height:\s*100dvh\s*!important;/);
      }
    });
  }
});

// the screen y of a model y under a view, in an svg box `el` ("meet": uniform scale, centred)
const screenY = (view, mW, mH, el, y) => {
  const vb = viewboxFor(view, mW, mH), s = viewScale(vb, el.width, el.height);
  return el.top + el.height / 2 + (y - view.cy) * s;
};

describe('coarse-pointer Fit keeps the board top / bottom inside the visible canvas (above the drawer)', () => {
  const M = FIT_EDGE_MARGIN_PX.coarse;
  // measured on the phone (390 x 844, the drawer raised to 479 px): the svg box 95..365, the 7 x 9 board fitted to its
  // height -- top 95, bottom 365: the board's bottom edge ON the drawer's top
  const el = { left: 0, top: 95, width: 390, height: 270 }, visible = { left: 0, right: 390, top: 95, bottom: 365 };
  const base = { zoom: 1, cx: 3.5, cy: 4.5 };

  it('the measured raised-drawer case: top and bottom land the margin inside', () => {
    expect(screenY(base, 7, 9, el, 9)).toBeCloseTo(365, 6); // before: the bottom edge on the drawer
    const f = edgeMarginZoom(base, 7, 9, el, visible, M);
    expect(f).toBeLessThan(1);
    const v = { ...base, zoom: base.zoom * f };
    expect(screenY(v, 7, 9, el, 0)).toBeCloseTo(95 + M, 6);
    expect(screenY(v, 7, 9, el, 9)).toBeCloseTo(365 - M, 6);
  });

  it('fittedView reads the svg box and the screen: a height-bound board on a phone is inside on all four sides', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true })); // a coarse pointer
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    const box = { ...el, right: 390, bottom: 365 };
    const ed = { _mW: 7, _mH: 9, _view: null, _draw: { node: { getBoundingClientRect: () => box }, viewbox() {} } };
    const v = fittedView(ed);
    const vb = viewboxFor(v, 7, 9), s = viewScale(vb, el.width, el.height);
    const sx = (x) => el.left + el.width / 2 + (x - v.cx) * s;
    expect(screenY(v, 7, 9, el, 0)).toBeGreaterThanOrEqual(95 + M - 1e-6);
    expect(screenY(v, 7, 9, el, 9)).toBeLessThanOrEqual(365 - M + 1e-6);
    expect(sx(0)).toBeGreaterThanOrEqual(M - 1e-6);
    expect(sx(7)).toBeLessThanOrEqual(390 - M + 1e-6);
    expect(v.cx).toBe(3.5); expect(v.cy).toBe(4.5); // still centred in the visible canvas
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('a mouse (margin 0) keeps the plain fit', () => {
    expect(edgeMarginZoom(base, 7, 9, el, visible, FIT_EDGE_MARGIN_PX.fine)).toBe(1);
  });
});
