// icon-loader.js: one place to edit Fred's custom icons (custom-icons/ in the fred-assets repo), every app shows the edit.
//
// An app copies THIS file and a small backup of the icons it uses (tools/icon-backup.mjs writes it), then:
//
//   import { createIcons } from './vendor/icon-loader.js';
//   import { ICON_BACKUP } from './vendor/icon-backup.js';
//   const icons = createIcons({ backup: ICON_BACKUP });
//   button.innerHTML = icons.svg('cnc-tool', { size: '1.2em' });
//
// svg() answers at once: with the last library version this device saw, else the app's backup, so nothing is ever blank or
// waits for the network. The library is then read once per page load (one small file); an icon that changed is redrawn in
// place wherever it is on the page, or as soon as it is put there. Offline, or with the library down, nothing happens.
//
// The library's file comes from another site and goes into the page as markup, so each icon is checked first (checkIcon):
// drawing elements only. An icon that fails is ignored and the backup stays.
// Gradients and clip paths are drawing too (Fred, 2026-12-23): they point at a definition with url(#id), accepted only when
// that id is defined inside the same icon, so no value can point outside it. The publish names each id after its icon
// (tools/icon-bundle.mjs), so two icons on one page never share one.

export const LIBRARY_URL = 'https://fchabot-assets.pages.dev/custom-icons/icons.json';

const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath']);
const ATTRS = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'transform', 'style', 'opacity', 'viewBox',
  'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'vector-effect',
  'id', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'fx', 'fy', 'fr', 'spreadMethod', 'clip-path', 'clipPathUnits']);
const STYLES = new Set([...ATTRS].filter((a) => /^(fill|stroke|clip-|opacity|stop-)/.test(a)));
const REFS = new Set(['fill', 'stroke', 'clip-path', 'style']); // the only places a url(#id) may stand
const VALUE = /^[\w\s.,:;#%()+-]*$/; // no quotes, angle brackets, slashes or backslashes: no link can be written

/** What is wrong with an icon's markup ('' when it is fine): one <svg viewBox> holding drawing elements only. */
export function checkIcon(svg) {
  if (typeof svg !== 'string' || svg.length > 20000) return 'not a text under 20 kB';
  const m = svg.match(/^<svg((?:\s+[\w:-]+="[^"<>]*")*)\s*>([\s\S]*)<\/svg>$/);
  if (!m) return 'not a single <svg> element';
  if (!/\sviewBox="[-\d.\s]+"/.test(m[1])) return 'no viewBox';
  if (/\sid="/.test(m[1])) return 'an id on the svg element';
  const ids = new Set([...m[2].matchAll(/\sid="([^"]*)"/g)].map((x) => x[1]));
  const open = [];
  const attrs = (text) => {
    for (const [, name, raw] of text.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      if (name === 'xmlns' && raw === 'http://www.w3.org/2000/svg') continue;
      if (!ATTRS.has(name)) return `attribute ${name}`;
      if (name === 'id' && !/^[\w-]+$/.test(raw)) return 'the value of id';
      const value = REFS.has(name) ? raw.replace(/url\(#([\w-]+)\)/g, (u, id) => (ids.has(id) ? 'ref' : u)) : raw;
      if (!VALUE.test(value) || /url\s*\(|script|expression/i.test(value)) return `the value of ${name}`;
      if (name === 'style') for (const rule of value.split(';')) if (rule.trim() && !STYLES.has(rule.split(':')[0].trim())) return `style ${rule.split(':')[0].trim()}`;
    }
    return '';
  };
  const bad = attrs(m[1]);
  if (bad) return bad;
  let rest = m[2];
  while ((rest = rest.trimStart())) {
    const t = rest.match(/^<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/);
    if (!t) return 'text or markup that is not a drawing element';
    if (!TAGS.has(t[2])) return `element <${t[2]}>`;
    if (t[1]) { if (open.pop() !== t[2]) return 'elements closed out of order'; } else {
      const why = attrs(t[3]);
      if (why) return why;
      if (!t[4]) open.push(t[2]);
    }
    rest = rest.slice(t[0].length);
  }
  return open.length ? 'an element is not closed' : '';
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Each copy put on the page gets its own ids: a gradient defined in a hidden copy (a closed menu) is not drawn by Chrome for a
// visible copy that points at it.
let copies = 0;
const ownIds = (body) => {
  if (!/\sid="/.test(body)) return body;
  const n = ++copies;
  return body.replace(/(\sid="|url\(#)([\w-]+)/g, `$1$2-c${n}`);
};
const parts = (svg) => { const m = svg.match(/^<svg([^>]*)>([\s\S]*)<\/svg>$/); return { root: m[1].replace(/\s(xmlns|width|height)="[^"]*"/g, ''), body: ownIds(m[2]) }; };

/**
 * The app's icons. `backup`: { name: '<svg ...>' }, also the list of the icons this app uses.
 * `onChange(names)`: called after a library version replaced some of them (they are already redrawn on the page).
 * `url: null` never asks the library (tests, screenshots).
 */
export function createIcons({ backup, url = LIBRARY_URL, onChange = null, storageKey = 'fred-icons', timeoutMs = 8000 } = {}) {
  const now = new Map(Object.entries(backup || {}));
  const names = [...now.keys()];
  const take = (icons) => names.filter((n) => {
    const svg = icons && Object.prototype.hasOwnProperty.call(icons, n) ? icons[n] : null;
    if (!svg || svg === now.get(n)) return false;
    const why = checkIcon(svg);
    if (why) { console.warn(`icons: the library's "${n}" is not used (${why})`); return false; }
    now.set(n, svg);
    return true;
  });
  if (url) try { take(JSON.parse(localStorage.getItem(storageKey) || 'null')); } catch { /* no storage, or damaged: the backup */ }

  function svg(name, { size = '1em', title = '', className = '' } = {}) {
    const src = now.get(name);
    if (!src) return '';
    const { root, body } = parts(src);
    return `<svg xmlns="http://www.w3.org/2000/svg" data-lib-icon="${esc(name)}"${className ? ` class="${esc(className)}"` : ''} width="${esc(size)}" height="${esc(size)}"${root} `
      + `${title ? 'role="img"' : 'aria-hidden="true"'}>${title ? `<title>${esc(title)}</title>` : ''}${body}</svg>`;
  }

  // Redraws changed icons in place, under `at`: the element's own class, size and title stay.
  const replaced = new Set(); // the icons the library replaced since this page opened
  let watcher = null;
  function redraw(at) {
    for (const el of [...(at.matches?.('svg[data-lib-icon]') ? [at] : []), ...at.querySelectorAll('svg[data-lib-icon]')]) {
      const name = el.getAttribute('data-lib-icon');
      if (!replaced.has(name)) continue;
      const { root, body } = parts(now.get(name));
      for (const a of [...el.attributes]) if (ATTRS.has(a.name) && !['width', 'height', 'id'].includes(a.name)) el.removeAttribute(a.name);
      for (const [, k, v] of root.matchAll(/([\w:-]+)="([^"]*)"/g)) el.setAttribute(k, v);
      const title = el.querySelector(':scope > title');
      el.innerHTML = body;
      if (title) el.prepend(title);
    }
  }

  // Markup made before the library answered may be inserted later (a panel built at startup, shown on a click): from the
  // first change on, icons are also redrawn as they are inserted, before they are painted.
  function show(changed) {
    if (typeof document === 'undefined') return;
    for (const n of changed) replaced.add(n);
    redraw(document);
    if (watcher || typeof MutationObserver === 'undefined') return;
    watcher = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected) redraw(n); });
    watcher.observe(document.documentElement, { childList: true, subtree: true });
  }

  async function refresh() {
    if (!url || typeof fetch === 'undefined') return [];
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: stop.signal, credentials: 'omit' });
      if (!r.ok) return [];
      const changed = take((await r.json()).icons);
      try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(now))); } catch { /* full or none */ }
      if (changed.length) { show(changed); if (onChange) onChange(changed); }
      return changed;
    } catch { return []; } finally { clearTimeout(timer); } // offline: what is shown stays
  }

  return { svg, names, refresh, has: (n) => now.has(n), ready: refresh() };
}
