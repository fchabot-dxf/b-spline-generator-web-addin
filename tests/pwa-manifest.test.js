// The installable app (Fred 2026-12-05, "make the app PWA compatible", then "I don't need offline use"): the web app
// manifest, its icons and the iOS home-screen tags, read from the real files. No service worker ships: current Chrome
// installs without one (Page.getInstallabilityErrors read [] on the built site), and with no worker nothing can serve a
// stale deploy from a cache.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ICONS, ICON_SOURCE, ICON_OPTIONS, OUT_DIR, svgBg } from '../tools/gen_pwa_icons.mjs';

const ROOT = path.resolve(__dirname, '..');
const HTML = path.join(ROOT, 'bspline-frame-builder', 'b-spline-gen', 'html');
const PAGE = path.join(HTML, 'bspline_gen_palette.html');
const MANIFEST = path.join(HTML, 'manifest.webmanifest');

/** width x height from a PNG's IHDR chunk (bytes 16..23), after checking the signature */
function pngSize(file) {
  const b = readFileSync(file);
  expect(b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `${file} is a PNG`).toBe(true);
  expect(b.toString('latin1', 12, 16)).toBe('IHDR');
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}
const head = () => readFileSync(PAGE, 'utf8').split('</head>')[0];
const attr = (tag, name) => (tag.match(new RegExp(`${name}="([^"]*)"`)) || [])[1];
const tags = (html, re) => html.match(re) || [];

describe('PWA manifest', () => {
  const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));

  it('names the app and opens standalone, inside its own scope', () => {
    expect(m.name).toBe('B-Spline Generator');
    expect(m.short_name.length).toBeGreaterThan(0);
    expect(m.short_name.length).toBeLessThanOrEqual(12); // the home-screen label is not truncated
    expect(m.display).toBe('standalone');
    // landscape still works (iPad, phone landscape fallback): no orientation lock
    expect(m.orientation).toBe('any');
    const base = new URL('https://bspline-generator.pages.dev/manifest.webmanifest');
    const start = new URL(m.start_url, base), scope = new URL(m.scope, base);
    expect(start.href.startsWith(scope.href)).toBe(true);
    // the start page is a real page of the built site (the deploy copies html/ to the site root)
    expect(existsSync(path.join(HTML, decodeURIComponent(start.pathname)))).toBe(true);
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('every icon exists at its declared size, with 192 + 512 "any" and a 512 maskable', () => {
    for (const ic of m.icons) {
      const file = path.join(HTML, ic.src);
      expect(existsSync(file), ic.src).toBe(true);
      expect(ic.type).toBe('image/png');
      expect(pngSize(file)).toBe(ic.sizes);
    }
    const has = (sizes, purpose) => m.icons.some((ic) => ic.sizes === sizes && (ic.purpose || 'any').split(' ').includes(purpose));
    expect(has('192x192', 'any')).toBe(true);
    expect(has('512x512', 'any')).toBe(true);
    expect(has('512x512', 'maskable')).toBe(true);
  });

  it('the icons are the ones tools/gen_pwa_icons.mjs renders from the wired source SVG', () => {
    const generated = ICONS.map((ic) => `${OUT_DIR}/${ic.file}`).sort();
    const declared = [...m.icons.map((ic) => ic.src), attr(tags(head(), /<link[^>]*rel="apple-touch-icon"[^>]*>/g)[0] || '', 'href')]
      .map((s) => `bspline-frame-builder/b-spline-gen/html/${s}`).sort();
    expect(declared).toEqual(generated);
    for (const ic of ICONS) expect(pngSize(path.join(ROOT, OUT_DIR, ic.file))).toBe(`${ic.size}x${ic.size}`);
    expect(Object.values(ICON_OPTIONS)).toContain(ICON_SOURCE);
    // the maskable icon's bg = the source's own full-bleed colour, so the safe-zone shrink shows no seam
    expect(svgBg(readFileSync(path.join(ROOT, ICON_SOURCE), 'utf8'))).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});

describe('the page head', () => {
  it('links the manifest and carries the iOS home-screen tags', () => {
    const h = head();
    const man = tags(h, /<link[^>]*rel="manifest"[^>]*>/g);
    expect(man).toHaveLength(1);
    expect(attr(man[0], 'href')).toBe('manifest.webmanifest');
    const meta = (name) => attr(tags(h, new RegExp(`<meta[^>]*name="${name}"[^>]*>`, 'g'))[0] || '', 'content');
    expect(meta('apple-mobile-web-app-capable')).toBe('yes');
    expect(meta('mobile-web-app-capable')).toBe('yes');
    expect(meta('apple-mobile-web-app-status-bar-style')).toBe('default'); // the header is white; content stays below the bar
    expect(meta('apple-mobile-web-app-title')).toBe(JSON.parse(readFileSync(MANIFEST, 'utf8')).short_name);
    expect(meta('theme-color')).toBe(JSON.parse(readFileSync(MANIFEST, 'utf8')).theme_color);
    const touch = tags(h, /<link[^>]*rel="apple-touch-icon"[^>]*>/g);
    expect(touch).toHaveLength(1);
    expect(pngSize(path.join(HTML, attr(touch[0], 'href')))).toBe('180x180');
  });
});

describe('no service worker', () => {
  // Fred 2026-12-05: no offline use, so nothing may cache the app: main deploys several times a day and every load
  // must be the live build. A worker would be the one thing that could serve an old one.
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const shipped = walk(HTML).filter((p) => /\.(js|mjs|html)$/.test(p));

  it('nothing under html/ registers one or touches the Cache Storage API', () => {
    const hits = shipped.filter((p) => /serviceWorker\s*\.\s*register|\bcaches\s*\.\s*(open|match|put|keys|delete)\b|respondWith\s*\(/.test(readFileSync(p, 'utf8')));
    expect(hits.map((p) => path.relative(HTML, p))).toEqual([]);
    expect(existsSync(path.join(HTML, 'sw.js'))).toBe(false);
  });
});
