/**
 * THE FEATURE ICONS ON THE PANELS (owner 2026-12-24: "We can also use the same icon we use for layers for their panels"):
 * each feature panel's title shows the feature's library icon (main/feature-icons.js FEATURE_ICONS) -- the sidebar's Wood frame
 * section (main/sidebar-tabs.js SIDEBAR_SECTION_FEATURES; the Mesh settings section retired 2026-12-28), the 2D editor's tab buttons and the panels'
 * own titles (main/editor-tabs.js EDITOR_TABS `feature`) -- while every other panel keeps its emoji. The icons come from
 * Fred's library through ONE instance (core/lib-icons.js); with no network the app's backup (vendor/icon-backup.js) draws.
 * Real shapes: the palette's own markup, painted by the app's own boot call, the Noto pass after it as at boot.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { notoEmojify, findEmoji, emojiText } from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { EDITOR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>')).replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link[^>]*>/g, '');
// loaded lazily: where a module does not exist yet, the checks still run and fail with their own words
const FI_MOD = '../bspline-frame-builder/b-spline-gen/html/main/feature-icons.js', ST_MOD = '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
const FI = () => import(/* @vite-ignore */ FI_MOD)
  .catch(() => ({ FEATURE_ICONS: {}, paintFeatureHeads: () => 0, featureIconSvg: () => '' }));
const ST = () => import(/* @vite-ignore */ ST_MOD);
const VENDOR = '../bspline-frame-builder/b-spline-gen/html/vendor/';
const BACKUP = () => import(/* @vite-ignore */ `${VENDOR}icon-backup.js`).catch(() => ({ ICON_BACKUP: {} }));
const LOADER = () => import(/* @vite-ignore */ `${VENDOR}icon-loader.js`).catch(() => ({ createIcons: () => ({ svg: () => '', ready: Promise.resolve([]) }), LIBRARY_URL: '' }));

const sectionOf = (h) => [...h.parentElement.classList].find((c) => c.startsWith('panel-') && c !== 'panel-body' && c !== 'panel-header');
const topHeaders = () => [...document.querySelectorAll('.cad-sidebar .cad-sidebar-sections > .panel > .panel-header')];
/** A drawing without the per-copy id suffix the loader gives each copy on the page (icon-loader.js ownIds). */
const drawing = (svg) => String(svg).replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '')
  .replace(/(\sid="|url\(#)([\w-]+?)-c\d+(?=[")])/g, '$1$2');

async function boot() {
  document.body.innerHTML = BODY;
  const { paintFeatureHeads } = await FI();
  const n = paintFeatureHeads(document); // main/main.js: right after applyFrameLabels
  notoEmojify(document.body); // main/main.js: the page's emoji as Noto pictures, after
  return n;
}

afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('the feature panels\' titles show the feature\'s icon (the same as its layer row)', () => {
  it('the sidebar\'s Wood frame header: the feature\'s library icon first, its emoji gone (the Mesh settings section retired 2026-12-28)', async () => {
    await boot();
    const { FEATURE_ICONS } = await FI();
    const { SIDEBAR_SECTION_FEATURES = {} } = await ST();
    expect(SIDEBAR_SECTION_FEATURES).toEqual({ 'panel-frame': 'frame' });
    for (const [key, type] of Object.entries(SIDEBAR_SECTION_FEATURES)) {
      const h = document.querySelector(`.cad-sidebar .panel.${key} > .panel-header`);
      const pics = h.querySelectorAll('svg[data-lib-icon], img.noto-emoji');
      expect(pics.length, key).toBe(1);
      expect(pics[0].getAttribute('data-lib-icon'), key).toBe(FEATURE_ICONS[type] ?? 'a library icon');
      expect(h.firstElementChild, key).toBe(pics[0]); // first, where the emoji stood
      expect(findEmoji(emojiText(h)), key).toEqual([]);
    }
    // their words stay (the frame label + summary, the section name)
    expect(document.getElementById('framePanelHeader').textContent).toMatch(/Wood frame/);
    expect(document.querySelector('.cad-sidebar .panel.panel-stl')).toBeNull(); // its settings are a Mesh card's (layer-stack.js HOSTED)
  });

  it('the panels that are not a feature keep their emoji and get no library icon', async () => {
    await boot();
    const { SIDEBAR_SECTION_FEATURES = {} } = await ST();
    const kept = {};
    for (const h of topHeaders()) {
      const key = sectionOf(h);
      if (SIDEBAR_SECTION_FEATURES[key] || ['panel-filter', 'panel-sculpt-top', 'panel-sculpt-bot'].includes(key)) continue; // (those three: tests/panel-icons.test.js)
      expect(h.querySelector('svg.feature-icon, svg[data-lib-icon]'), key).toBeNull();
      kept[key] = findEmoji(emojiText(h))[0] || null;
    }
    expect(kept).toEqual({ 'panel-stock': '📐', 'panel-skeleton': '⛰️', 'panel-anatomy': '🩻', 'panel-plant': '🌿', 'panel-band': '🔳', 'panel-view': '👁️', 'panel-export': '📩', 'panel-resolution': '⚙️', 'panel-pen-gcode': '🖊️' });
    // the feature ones are the only ones that changed: in the markup they carry no emoji of their own
    expect(HTML).toMatch(/id="framePanelHeader" onclick="togglePanel\(this\)"><span data-frame-label="wood"/);
    expect(HTML).not.toMatch(/MESH SETTINGS/);
  });

  it('the 2D editor: every tab declares its feature; its tab button and its panel\'s own title show that feature\'s icon', async () => {
    const painted = await boot();
    const { FEATURE_ICONS } = await FI();
    expect(Object.fromEntries(EDITOR_TABS.map((t) => [t.id, t.feature]))).toEqual({ frame: 'frame', artwork: 'draw', lattice: 'lattice', brick: 'brick', height: 'height', stl: 'stl', plot: 'plot' }); // plot: a Plot row (2026-12-30)
    // a library icon by its data-lib-icon; a UI (Lucide) one -- the Plot's pen, FEATURE_ICONS { ui } -- by its data-ui-icon
    const nameOf = (e) => (e && typeof e === 'object' ? e.ui : e);
    const iconOf = (el) => [...(el?.querySelectorAll(':scope > svg[data-lib-icon], :scope > svg[data-ui-icon]') || [])].map((s) => s.getAttribute('data-lib-icon') || s.getAttribute('data-ui-icon'));
    for (const t of EDITOR_TABS) {
      if (t.buttonId) expect(iconOf(document.getElementById(t.buttonId)), t.id).toEqual([nameOf(FEATURE_ICONS[t.feature]) ?? 'a library icon']);
      const head = document.querySelector(`#${t.panelId} > .layers-header`);
      if (head) expect(iconOf(head), t.id).toEqual([nameOf(FEATURE_ICONS[t.feature]) ?? 'a library icon']);
    }
    // the three editor panels with a title of their own: the Wood frame, the Mesh and the Plot
    expect(iconOf(document.querySelector('#editorFramePanel > .layers-header'))).toEqual(['feature-wood-frame']);
    expect(iconOf(document.querySelector('#editorStlPanel > .layers-header'))).toEqual(['feature-mesh']);
    expect(iconOf(document.querySelector('#editorPlotPanel > .layers-header'))).toEqual(['plot-pen']);
    expect(painted).toBe(1 + 5 + 3); // 1 sidebar header (Wood frame; Mesh settings retired 2026-12-28), 5 tab buttons, 3 editor titles
    // idempotent: a second pass adds none
    const { paintFeatureHeads } = await FI();
    paintFeatureHeads(document);
    expect(document.querySelectorAll('svg.feature-icon').length).toBe(9 + 3); // + the three panel icons (Terrain texture, Sculpt top, Sculpt bottom: tests/panel-icons.test.js)
    // the title's words follow the icon (editor.css), not pushed to the far side by the header's space-between
    expect(readFileSync('bspline-frame-builder/styles/editor.css', 'utf8')).toContain('.editor-layers-panel .layers-header > svg.feature-icon + span { flex: 1 1 auto; margin-left: 6px; }');
  });
});

describe('no network: the app\'s backup draws every feature icon', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } });
  it('the backup holds the six feature icons and the layer chips; a page whose library read fails draws them from it at once and keeps them', async () => {
    const { ICON_BACKUP } = await BACKUP();
    const { createIcons, LIBRARY_URL } = await LOADER();
    const { FEATURE_ICONS } = await FI();
    // the six feature icons + the layer rows' Compact chips (main/layer-stack.js LAYER_CHIPS: the brick elements, the Lattice kinds)
    // + the sidebar panel icons (owner 2026-12-25: terrain-texture, sculpt-top, sculpt-bottom)
    // + the 2D editor's custom tool drafts (owner 2026-12-24, editor icon audit 2: Stripe, Pixel Gradient, Pixel Magic wand)
    expect(Object.keys(ICON_BACKUP).sort()).toEqual(['brick-brush', 'brick-frame', 'brick-wall-fill', 'feature-bricks', 'feature-lattice', 'feature-mesh', 'feature-pixel',
      'feature-vector', 'feature-wood-frame', 'gradient-tool', 'lattice-nodes', 'lattice-rails', 'lattice-ties', 'magic-wand', 'sculpt-bottom', 'sculpt-top', 'stripe-tool', 'terrain-texture']);
    expect(LIBRARY_URL).toBe('https://fchabot-assets.pages.dev/custom-icons/icons.json');
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetch);
    const icons = createIcons({ backup: ICON_BACKUP, url: LIBRARY_URL, storageKey: 'feature-icons-test' });
    const LIB_FEATURES = Object.values(FEATURE_ICONS).filter((n) => typeof n === 'string'); // (a Plot's is a Lucide one: no library read)
    const first = Object.fromEntries(LIB_FEATURES.map((n) => [n, icons.svg(n)]));
    expect(await icons.ready).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(LIBRARY_URL);
    for (const n of LIB_FEATURES) {
      expect(drawing(first[n]).length, n).toBeGreaterThan(200);
      expect(drawing(first[n]), n).toBe(drawing(ICON_BACKUP[n]));
      expect(drawing(icons.svg(n)), n).toBe(drawing(ICON_BACKUP[n])); // the failed read changed nothing
    }
  });
  it('the app\'s own icons (the panels, the rows) are the backup\'s drawings, and the suite never reads the network', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.stubGlobal('fetch', fetch);
    const { ICON_BACKUP } = await BACKUP();
    const { FEATURE_ICONS, featureIconSvg } = await FI();
    expect(Object.keys(FEATURE_ICONS).length).toBe(7);
    expect(featureIconSvg('plot')).toMatch(/^<svg [^>]*class="lucide lucide-pen feature-icon"[^>]*data-ui-icon="plot-pen"|^<svg [^>]*data-ui-icon="plot-pen"/); // the Lucide pen, drawn inline (no read)
    for (const [type, name] of Object.entries(FEATURE_ICONS).filter(([, n]) => typeof n === 'string')) {
      expect(featureIconSvg(type), type).toMatch(new RegExp(`^<svg [^>]*data-lib-icon="${name}"[^>]*class="feature-icon"`));
      expect(drawing(featureIconSvg(type)), type).toBe(drawing(ICON_BACKUP[name]));
    }
    await boot();
    const h = document.querySelector('.cad-sidebar .panel.panel-frame > .panel-header > svg[data-lib-icon]');
    const parsed = (svg) => { const d = document.createElement('div'); d.innerHTML = svg; return drawing(d.querySelector('svg')?.outerHTML); }; // as the page serialises it
    expect(drawing(h?.outerHTML), 'the Wood frame header').toBe(parsed(ICON_BACKUP[FEATURE_ICONS.frame]));
    expect(featureIconSvg('photo')).toBe(''); // not a feature type
    expect(fetch).not.toHaveBeenCalled(); // tests/setup-lib-icons.js: the backup only
  });
});
