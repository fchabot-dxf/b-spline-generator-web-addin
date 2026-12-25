/**
 * Fred 2026-12-25: Terrain texture, Sculpt top and Sculpt bottom wear his custom multicolour icons (terrain-texture, sculpt-top,
 * sculpt-bottom) instead of the 🎨 emoji; every other panel keeps its emoji. ONE declaration: main/section-themes.js
 * SECTION_ICONS (an entry may name a library icon), painted by main/feature-icons.js paintSectionIcons, backed up in
 * vendor/icon-backup.js. Real shapes: the palette's own markup + the app's boot call.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { notoEmojify, findEmoji, emojiText } from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { SECTION_ICONS, sectionIconText } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';
import * as FI from '../bspline-frame-builder/b-spline-gen/html/main/feature-icons.js';
import { ICON_BACKUP } from '../bspline-frame-builder/b-spline-gen/html/vendor/icon-backup.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>')).replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link[^>]*>/g, '');
const WANT = { filter: 'terrain-texture', 'sculpt-top': 'sculpt-top', 'sculpt-bot': 'sculpt-bottom' };
const head = (id) => document.querySelector(`.cad-sidebar .panel.panel-${id} > .panel-header`);

function boot() { document.body.innerHTML = BODY; FI.paintFeatureHeads(document); notoEmojify(document.body); }
afterEach(() => { document.body.innerHTML = ''; });

describe('panel header icons from the library', () => {
  it('SECTION_ICONS declares the three, with the emoji as the text fallback; the rest stay emoji strings', () => {
    for (const [id, name] of Object.entries(WANT)) {
      expect(SECTION_ICONS[id], id).toMatchObject({ lib: name });
      expect(sectionIconText(id), id).toBe('🎨');
      expect(ICON_BACKUP[name], `${name} in the offline backup`).toMatch(/^<svg/);
    }
    for (const [id, v] of Object.entries(SECTION_ICONS)) if (!WANT[id]) expect(typeof v, id).toBe('string');
  });
  it('the three headers show the library icon first and no emoji; Flatten band keeps its emoji', () => {
    boot();
    for (const [id, name] of Object.entries(WANT)) {
      const h = head(id);
      const svg = h.firstElementChild;
      expect(svg?.getAttribute('data-lib-icon'), id).toBe(name);
      expect(svg.classList.contains('feature-icon'), id).toBe(true); // the emoji's box (styles/base.css)
      expect(findEmoji(emojiText(h)), id).toEqual([]);
      expect(h.querySelectorAll('img.noto-emoji').length, id).toBe(0);
    }
    expect(head('band').querySelector('svg.feature-icon')).toBeNull();
    expect(findEmoji(emojiText(head('band')))).toEqual(['🔳']);
  });
  it('painting twice leaves one icon per header', () => {
    boot(); FI.paintFeatureHeads(document);
    for (const id of Object.keys(WANT)) expect(head(id).querySelectorAll('svg.feature-icon').length, id).toBe(1);
  });
});
