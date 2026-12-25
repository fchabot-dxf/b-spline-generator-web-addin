/**
 * Fred 2026-12-25, his iPad shot of the 2D editor: "Need a handle for side bar too and where is the new feature button?
 * Not yet deployed?"
 *  (a) the editor title line's + (main/layer-stack.js ADD_PICKERS 'editorLayerStackAddGrid') WAS rendered on the site, a
 *      32 px chip, but drew nothing: its picture is a CSS mask (styles/editor.css, the Lucide plus) whose url() is
 *      '../b-spline-gen/html/assets/...' from styles/ -- right in the repo and the Fusion add-in, wrong on the site, where
 *      deploy_cloudflare.py flattens b-spline-gen/html/ to the root (Pages answered the path with its HTML fallback, the
 *      mask failed). The build now rewrites the stylesheets' url()s (STYLE_URL_REWRITES) as it rewrites the page's hrefs.
 *      Here: the deploy's own rewrites applied to the real stylesheets, every url() resolved in the site's layout.
 *      (bspline-frame-builder/test_deploy_style_urls.py runs the real build.)
 *  (b) the editor's right column gets a vertical separator (main/sidebar-layout.js EDITOR_SIDE_LAYOUT): a drag sets the
 *      column's width (the main sidebar's splitter and bounds), remembered per viewer.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as SL from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-layout.js';

// (a namespace import: on a build without the separator (b) fails on its own, (a) still runs)
const { SIDEBAR_LAYOUT, sidebarBounds } = SL;
const EDITOR_SIDE_LAYOUT = SL.EDITOR_SIDE_LAYOUT || {};
const initEditorSideLayout = (...a) => SL.initEditorSideLayout(...a);

const ROOT = 'bspline-frame-builder/';
const HTML_DIR = path.resolve(ROOT + 'b-spline-gen/html');
const STYLES_DIR = path.resolve(ROOT + 'styles');
const html = readFileSync(ROOT + 'b-spline-gen/html/bspline_gen_palette.html', 'utf-8');
const deployPy = readFileSync(ROOT + 'deploy_cloudflare.py', 'utf-8');

/** deploy_cloudflare.py's declared stylesheet rewrites (none = the build copies the CSS as it is). */
function deployStyleRewrites() {
  const m = deployPy.match(/STYLE_URL_REWRITES\s*=\s*\(([\s\S]*?)\n\)/);
  if (!m) return [];
  return [...m[1].matchAll(/\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/g)].map((p) => [p[1], p[2]]);
}
/** The site's layout (deploy_cloudflare.py): b-spline-gen/html/* at the root, styles/ at /styles. A site path -> a file. */
function siteFile(sitePath) {
  const rel = sitePath.replace(/^\/+/, '');
  if (rel.startsWith('styles/')) return path.join(STYLES_DIR, rel.slice('styles/'.length));
  return path.join(HTML_DIR, rel);
}
const URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

describe('(a) the editor title line\'s + draws on the site', () => {
  const rewrites = deployStyleRewrites();
  const published = readdirSync(STYLES_DIR).filter((f) => f.endsWith('.css')).map((f) => {
    let css = readFileSync(path.join(STYLES_DIR, f), 'utf-8');
    for (const [a, b] of rewrites) css = css.split(a).join(b);
    return { f, css };
  });
  const resolveOnSite = (ref) => new URL(ref, 'https://site.test/styles/x.css').pathname;

  it('the + is the chip\'s CSS mask (the rule this guards)', () => {
    const editor = published.find((p) => p.f === 'editor.css').css;
    const rule = editor.slice(editor.indexOf('.ed-stack-head .icon-select-button::before'));
    const body = rule.slice(0, rule.indexOf('}'));
    const ref = [...body.matchAll(URL_RE)].map((m) => m[2]).find((u) => u.includes('lucide/plus.svg'));
    expect(ref).toBeTruthy();
    const file = siteFile(resolveOnSite(ref));
    expect(existsSync(file), `${ref} -> ${resolveOnSite(ref)} on the site`).toBe(true);
  });

  it('every url() in the published stylesheets names a file the site serves', () => {
    const missing = [];
    for (const { f, css } of published) {
      for (const m of css.matchAll(URL_RE)) {
        const ref = m[2].trim();
        if (/^(data:|https?:|#|\/\/)/.test(ref)) continue;
        const p = resolveOnSite(ref);
        if (!existsSync(siteFile(p))) missing.push(`${f}: ${ref} -> ${p}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('and the same url()s still resolve in the repo / the Fusion add-in (styles/ beside b-spline-gen/)', () => {
    for (const f of readdirSync(STYLES_DIR).filter((x) => x.endsWith('.css'))) {
      for (const m of readFileSync(path.join(STYLES_DIR, f), 'utf-8').matchAll(URL_RE)) {
        const ref = m[2].trim();
        if (/^(data:|https?:|#|\/\/)/.test(ref)) continue;
        expect(existsSync(path.resolve(STYLES_DIR, ref)), `${f}: ${ref}`).toBe(true);
      }
    }
  });
});

describe('(b) the editor right column\'s vertical separator', () => {
  // (no stylesheets / scripts: happy-dom would fetch them)
  const doc = new DOMParser().parseFromString(html.replace(/<link[^>]*>/g, '').replace(/<script[\s\S]*?<\/script>/g, ''), 'text/html');

  it('the page has it: role=separator, aria-orientation=vertical, on the column, with the list separator\'s grip', () => {
    const sep = doc.getElementById(EDITOR_SIDE_LAYOUT.handle);
    expect(sep).toBeTruthy();
    expect(sep.getAttribute('role')).toBe('separator');
    expect(sep.getAttribute('aria-orientation')).toBe('vertical');
    expect(sep.parentElement.id).toBe(EDITOR_SIDE_LAYOUT.target);
    expect(sep.querySelector('.editor-drawer-grip')).toBeTruthy();
  });

  it('the bounds are the main sidebar\'s rule', () => {
    expect(sidebarBounds(1280, EDITOR_SIDE_LAYOUT)).toEqual(sidebarBounds(1280, SIDEBAR_LAYOUT));
    expect(EDITOR_SIDE_LAYOUT.storageKey).not.toBe(SIDEBAR_LAYOUT.storageKey);
  });

  describe('a drag', () => {
    const stubMedia = (phone) => { window.matchMedia = vi.fn(() => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} })); };
    const mount = () => {
      const col = doc.getElementById(EDITOR_SIDE_LAYOUT.target);
      document.body.innerHTML = `<div id="${col.id}">${doc.getElementById(EDITOR_SIDE_LAYOUT.handle).outerHTML}</div>`;
      return initEditorSideLayout();
    };
    const width = () => document.getElementById(EDITOR_SIDE_LAYOUT.target).style.getPropertyValue(EDITOR_SIDE_LAYOUT.cssVar);
    const press = (node, type, x) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 }));
    beforeEach(() => { localStorage.clear(); window.innerWidth = 1280; });

    it('to the left widens the column, and the width persists (a reload gets it back)', () => {
      stubMedia(false);
      mount();
      expect(width()).toBe(`${EDITOR_SIDE_LAYOUT.defaultPx}px`);
      const h = document.getElementById(EDITOR_SIDE_LAYOUT.handle);
      press(h, 'pointerdown', 1010);
      press(window, 'pointermove', 950);
      press(window, 'pointermove', 890);
      press(window, 'pointerup', 890);
      expect(width()).toBe(`${EDITOR_SIDE_LAYOUT.defaultPx + 120}px`);
      expect(localStorage.getItem(EDITOR_SIDE_LAYOUT.storageKey)).toBe(String(EDITOR_SIDE_LAYOUT.defaultPx + 120));
      mount(); // the next load
      expect(width()).toBe(`${EDITOR_SIDE_LAYOUT.defaultPx + 120}px`);
    });

    it('is clamped like the main sidebar (the canvas keeps its room)', () => {
      stubMedia(false);
      mount();
      const h = document.getElementById(EDITOR_SIDE_LAYOUT.handle);
      press(h, 'pointerdown', 1010);
      press(window, 'pointermove', 10);
      press(window, 'pointerup', 10);
      expect(width()).toBe(`${sidebarBounds(1280, EDITOR_SIDE_LAYOUT).max}px`);
    });

    it('phones: the drawer keeps its own size (the separator does nothing)', () => {
      stubMedia(true);
      mount();
      const h = document.getElementById(EDITOR_SIDE_LAYOUT.handle);
      press(h, 'pointerdown', 300);
      press(window, 'pointermove', 200);
      press(window, 'pointerup', 200);
      expect(width()).toBe('');
      expect(localStorage.getItem(EDITOR_SIDE_LAYOUT.storageKey)).toBeNull();
    });
  });
});
