/**
 * Fred 2026-12-20 ("UI icons: Lucide only"; he picked Lucide because its lines can be edited and thickened): every Material
 * Symbols icon the app writes becomes a Lucide icon, chosen in ONE table (core/icons.js UI_ICONS, semantic name -> Lucide
 * file), the files copied into assets/lucide/ (lucide-static 1.94.0, ISC) and drawn inline (currentColor) by one helper.
 * The Material names with no clear Lucide match stay on the font until Fred picks (UI_ICONS `material` entries); the
 * hand-drawn icons stay as drawn, listed as `custom` with their source.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { PM_TOOLBAR, renderPmToolbar, syncPmToolbar } from '../bspline-frame-builder/b-spline-gen/html/main/pm-toolbar.js';
import { ICON_BACKUP } from '../bspline-frame-builder/b-spline-gen/html/vendor/icon-backup.js';

const HTML_DIR = path.resolve(__dirname, '../bspline-frame-builder/b-spline-gen/html');
const LUCIDE_DIR = path.join(HTML_DIR, 'assets/lucide');
// loaded lazily so the scans below still run (and fail with their own words) where the module does not exist yet
const ICONS_MOD = '../bspline-frame-builder/b-spline-gen/html/core/icons.js', LUCIDE_MOD = '../bspline-frame-builder/b-spline-gen/html/core/lucide-svg.js',
  GEN_MOD = '../tools/gen_lucide_icons.mjs';
const loadIcons = () => import(/* @vite-ignore */ ICONS_MOD).catch(() => ({ UI_ICONS: {} }));

function sources(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (['fonts', 'assets', 'data', 'node_modules', 'esp-panel-vendor'].includes(n)) continue;
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(html|js)$/.test(n)) out.push(p);
  }
  return out;
}
const rel = (f) => path.relative(HTML_DIR, f).replace(/\\/g, '/');
const SOURCES = sources(HTML_DIR).map((f) => ({ f: rel(f), t: readFileSync(f, 'utf8') }));

/** Every icon name the app writes: PM_TOOLBAR's icon field, a data-ui-icon placeholder, a uiIconHtml / uiIconEl call, and
 *  any Material ligature span still in the markup (its text). name -> where. */
function usedIconNames() {
  const used = new Map();
  const add = (n, f) => { if (!used.has(n)) used.set(n, f); };
  for (const b of PM_TOOLBAR) add(b.icon, 'main/pm-toolbar.js PM_TOOLBAR');
  for (const { f, t } of SOURCES) {
    for (const m of t.matchAll(/data-ui-icon="([a-z][a-z0-9_-]*)"/g)) add(m[1], f);
    for (const m of t.matchAll(/uiIcon(?:Html|El)\(\s*'([a-z][a-z0-9_-]*)'/g)) add(m[1], f);
    for (const m of t.matchAll(/material-symbols-outlined[^>]*>\s*([a-z][a-z0-9_]+)\s*</g)) add(m[1], f);
  }
  return used;
}

describe('every UI icon name resolves', () => {
  it('each semantic icon name the app uses is a Lucide file on disk (or, owner 2026-12-24, a library icon the app\'s backup holds)', async () => {
    const { UI_ICONS } = await loadIcons();
    const used = usedIconNames();
    expect(used.size).toBeGreaterThan(15); // the scan really found the app's icons
    const bad = [...used].filter(([n]) => {
      const e = UI_ICONS[n];
      if (!e) return true;
      if (e.lib) return !ICON_BACKUP[e.lib]; // core/lib-icons.js draws it from vendor/icon-backup.js first, no network
      return !(e.lucide && existsSync(path.join(LUCIDE_DIR, `${e.lucide}.svg`)));
    }).map(([n, f]) => `${n} (${f})`);
    expect(bad).toEqual([]);
  });

  it('each copied file keeps its licence line, is plain SVG (no script, no external reference) and is used', async () => {
    const { UI_ICONS } = await loadIcons();
    const files = readdirSync(LUCIDE_DIR).filter((n) => n.endsWith('.svg'));
    const wanted = new Set(Object.values(UI_ICONS).filter((e) => e.lucide).map((e) => `${e.lucide}.svg`));
    expect(files.sort()).toEqual([...wanted].sort());
    for (const n of files) {
      const t = readFileSync(path.join(LUCIDE_DIR, n), 'utf8');
      const custom = /^<!-- custom icon: based on lucide [a-z0-9-]+, approved by Fred \d{4}-\d{2}-\d{2}, first used in b-spline -->\n/;
      expect(t.startsWith('<!-- @license lucide-static v1.94.0 - ISC -->') || custom.test(t.replace(/\r\n/g, '\n')), n).toBe(true);
      expect(t, n).not.toMatch(/<script|href|url\(|\son[a-z]+=/i);
    }
    expect(existsSync(path.join(LUCIDE_DIR, 'LICENSE'))).toBe(true);
    expect(readFileSync(path.join(LUCIDE_DIR, 'README.md'), 'utf8')).toMatch(/1\.94\.0[\s\S]*ISC/);
  });

  it('core/lucide-svg.js is the copied files, drawing for drawing (tools/gen_lucide_icons.mjs is current)', async () => {
    const { LUCIDE_SVG } = await import(/* @vite-ignore */ LUCIDE_MOD);
    const { lucideBody } = await import(/* @vite-ignore */ GEN_MOD);
    const files = readdirSync(LUCIDE_DIR).filter((n) => n.endsWith('.svg'));
    expect(Object.keys(LUCIDE_SVG).sort()).toEqual(files.map((n) => n.slice(0, -4)).sort());
    for (const n of files) expect(LUCIDE_SVG[n.slice(0, -4)], n).toBe(lucideBody(readFileSync(path.join(LUCIDE_DIR, n), 'utf8')));
  });
});

describe('Fred\'s last icon picks (2026-12-20 / 21)', () => {
  it('no Material Symbols glyph is left: no `material` entry, no font class in any markup or source', async () => {
    const { UI_ICONS } = await loadIcons();
    expect(Object.entries(UI_ICONS).filter(([, e]) => e.material).map(([n]) => n)).toEqual([]);
    const users = SOURCES.filter(({ f, t }) => f !== 'core/noto-emoji.js' && /material-symbols-outlined|Material Symbols Outlined/i.test(t)).map(({ f }) => f);
    expect(users).toEqual([]);
  });

  it('each decided icon resolves to the decided file; folder_off is gone', async () => {
    const { UI_ICONS } = await loadIcons();
    expect({
      texture: UI_ICONS.texture?.lucide, blur_on: UI_ICONS.blur_on?.lucide,
      'tool-select': UI_ICONS['tool-select']?.lucide, 'tool-node': UI_ICONS['tool-node']?.lucide,
    }).toEqual({ texture: 'hatch', blur_on: 'droplet', 'tool-select': 'mouse-pointer', 'tool-node': 'mouse-pointer-2-filled' });
    // (the Shape Lattice tool and the lattice Select kind retired with Fred's Lattice regions, 2026-12-25)
    expect(UI_ICONS['tool-shape-lattice']).toBeUndefined();
    expect(UI_ICONS['lattice-select']).toBeUndefined();
    expect('folder_off' in UI_ICONS).toBe(false);
    for (const n of ['tool-expand', 'brick-wall', 'style-fill', 'style-stroke', 'style-both']) expect(UI_ICONS[n].recommend, n).toBe('keep');
  });

  it('the custom files carry their header line and the drawn paths (hatch, filled pointer); the filled one fills its path', () => {
    const hatch = readFileSync(path.join(LUCIDE_DIR, 'hatch.svg'), 'utf8');
    expect(hatch.split(/\r?\n/)[0]).toBe('<!-- custom icon: based on lucide slash, approved by Fred 2026-12-20, first used in b-spline -->');
    for (const d of ['M3 9 9 3', 'M3 15 15 3', 'M3 21 21 3', 'M9 21 21 9', 'M15 21 21 15']) expect(hatch).toContain(`d="${d}"`);
    const f = readFileSync(path.join(LUCIDE_DIR, 'mouse-pointer-2-filled.svg'), 'utf8');
    expect(f.split(/\r?\n/)[0]).toBe('<!-- custom icon: based on lucide mouse-pointer-2, approved by Fred 2026-12-21, first used in b-spline -->');
    expect(f).toMatch(/<path [^>]*fill="currentColor"/);
  });

  it('the rail buttons and the lattice region\'s draw action draw through UI_ICONS (no hand-built svg)', async () => {
    const { hydrateUiIcons } = await loadIcons();
    const html = readFileSync(path.join(HTML_DIR, 'bspline_gen_palette.html'), 'utf8');
    document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
    hydrateUiIcons(document);
    const cls = (id) => document.querySelector(`#${id} svg`)?.getAttribute('class');
    expect(cls('toolSelect')).toContain('lucide-mouse-pointer');
    expect(cls('toolSelect')).not.toContain('pointer-2');
    expect(cls('toolNode')).toContain('lucide-mouse-pointer-2-filled');
    expect(document.querySelector('#toolNode svg path').getAttribute('fill')).toBe('currentColor');
    const col = readFileSync(path.join(HTML_DIR, 'editor/lattice-side-column.js'), 'utf8');
    // the selected region's draw action (Rails / Ties / Nodes): one UI_ICONS name per region (LATTICE_REGION_TOOLS)
    expect(col).toMatch(/rails: Object\.freeze\(\{ drawKind: 'rail', label: 'Draw a rail', [^}]*icon: 'lattice-rail' \}\)/);
    expect(col).toContain('uiIconHtml(draw.icon');
  });

  it('the Projects empty folder shows text only (no icon); the root empty state keeps its inbox', () => {
    const s = readFileSync(path.join(HTML_DIR, 'main/cloud-project-manager.js'), 'utf8');
    expect(s).not.toContain('folder_off');
    expect(s).toContain("${isRoot ? uiIconHtml('inbox') : ''}");
  });

  it('the custom (hand-drawn) entries name a source that exists and holds that drawing', async () => {
    const { UI_ICONS } = await loadIcons();
    const custom = Object.entries(UI_ICONS).filter(([, e]) => e.custom);
    expect(custom.length).toBeGreaterThan(20);
    for (const [n, e] of custom) {
      const [file, id] = e.source.split(' ');
      const t = readFileSync(path.join(HTML_DIR, file), 'utf8');
      const ident = id.replace(/^#/, '').replace(/\(.*$/, '').split('.')[0];
      expect(t.includes(id.startsWith('#') ? `id="${ident}"` : ident), `${n}: ${e.source}`).toBe(true);
      expect(e.candidates.length, n).toBeGreaterThanOrEqual(2);
      expect(e.recommend === 'keep' || e.candidates.includes(e.recommend), n).toBe(true);
    }
  });
});

describe('the helper draws an inline svg in the text colour', () => {
  it('uiIconSvg: a 24-box Lucide svg, stroke currentColor, no colour or size of its own', async () => {
    const { uiIconSvg } = await loadIcons();
    expect(typeof uiIconSvg).toBe('function');
    const svg = uiIconSvg('save');
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    expect(root.nodeName).toBe('svg');
    expect(root.getAttribute('stroke')).toBe('currentColor');
    expect(root.getAttribute('fill')).toBe('none');
    expect(root.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(root.getAttribute('style')).toBeNull();
    expect(svg).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
    expect(uiIconSvg('blur_on')).toContain('lucide-droplet');
    expect(uiIconSvg('no-such-icon')).toBeNull();
  });

  it('the palette placeholders paint: a Lucide span holds the svg, an unknown name stays empty', async () => {
    const { hydrateUiIcons } = await loadIcons();
    document.body.innerHTML = '<span id="a" data-ui-icon="close" style="font-size:16px"></span><span id="b" data-ui-icon="no-such-icon"></span>';
    expect(hydrateUiIcons(document)).toBe(1);
    const a = document.getElementById('a'), b = document.getElementById('b');
    expect(a.classList.contains('ui-icon')).toBe(true);
    expect(a.querySelector('svg').getAttribute('stroke')).toBe('currentColor');
    expect(a.style.fontSize).toBe('16px'); // the old size stays the box
    expect(b.firstChild).toBeNull();
  });

  it('the sculpt tools and the Projects window carry placeholders, not ligature words', () => {
    const html = readFileSync(path.join(HTML_DIR, 'bspline_gen_palette.html'), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const icon = (sel) => doc.querySelector(`${sel} [data-ui-icon]`)?.getAttribute('data-ui-icon') || null;
    expect([icon('#btnToolTopDraw'), icon('#btnToolTopInflate'), icon('#btnToolTopErase'), icon('#fmViewToggleTiles'), icon('#fmViewToggleList')])
      .toEqual(['brush', 'add_circle', 'ink_eraser', 'grid_view', 'view_list']);
    expect(doc.getElementById('close-settings-btn').getAttribute('data-ui-icon')).toBe('close');
    expect(icon('#btnPullFromFusion')).toBe('sync'); // the header's icon-only Get Fusion edits (fusion-pull-btn)
  });

  it('the Noto emoji pass (core/noto-emoji.js) leaves every painted icon as it is', async () => {
    const { hydrateUiIcons } = await loadIcons();
    const { notoEmojify } = await import('../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js');
    const html = readFileSync(path.join(HTML_DIR, 'bspline_gen_palette.html'), 'utf8');
    document.body.innerHTML = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
    hydrateUiIcons(document); // main.js: at module start, before the Noto pass
    const icons = [...document.querySelectorAll('[data-ui-icon]')];
    const before = icons.map((el) => el.outerHTML);
    expect(notoEmojify(document.body, { base: 'https://example.test/noto/' })).toBeGreaterThan(0); // it did run
    expect(icons.map((el) => el.outerHTML)).toEqual(before);
  });
});

describe('a disabled button still greys its icon', () => {
  it('Rename / Delete disabled: the icon is a currentColor svg with no colour or opacity of its own, under the greying rule', () => {
    document.body.innerHTML = '<div id="fmToolbarActions"></div><div id="fmSelbarActions"></div>';
    renderPmToolbar(document.getElementById('fmToolbarActions'));
    renderPmToolbar(document.getElementById('fmSelbarActions'), 'selbar');
    syncPmToolbar(null);
    for (const id of ['fmBtnRename', 'fmBtnDelete', 'fmBtnLoad']) {
      const btn = document.getElementById(id);
      expect(btn.disabled, id).toBe(true);
      const span = btn.querySelector('.ui-icon');
      expect(span, id).not.toBeNull();
      const svg = span.querySelector('svg');
      expect(svg.getAttribute('stroke'), id).toBe('currentColor');
      for (const el of [span, svg]) { expect(el.style.color, id).toBe(''); expect(el.style.opacity, id).toBe(''); }
    }
    expect(document.getElementById('fmBtnRename').textContent.trim()).toBe('Rename'); // no ligature word in the label
    // the greying rules the icon inherits through currentColor / the button's opacity
    const html = readFileSync(path.join(HTML_DIR, 'bspline_gen_palette.html'), 'utf8');
    expect(html).toMatch(/\.pm-toolbar-btn:disabled\s*\{[^}]*opacity:\s*0\.4/);
    const base = readFileSync(path.resolve(HTML_DIR, '../../styles/base.css'), 'utf8');
    expect(base).toMatch(/\.cad-btn:disabled,?[^{]*\{[^}]*color:\s*#a0a0a0/);
    expect(base).toMatch(/\.ui-icon\s*>\s*svg:not\(\[data-lib-icon\]\)\s*\{[^}]*stroke-width:\s*var\(--ui-icon-stroke/); // a library icon keeps its own
  });
});
