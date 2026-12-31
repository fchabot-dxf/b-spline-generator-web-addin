/**
 * An icon beside EVERY Bricks setting (owner 2026-12-28, option A; the 21 custom drawings approved): the ONE row -> icon table
 * (main/brick-tab-sections.js BRICK_ROW_ICONS) names an icon, or an explicit `none` with its reason, for every declared brick
 * row; the page's rows are painted from it. The REAL palette body, the engine mocked (as brick-tab-sections.test.js).
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, BRICK_ROW_ICONS, applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { FEATURE_CARD_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { EDITOR_TOOL_BAR } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { UI_ICONS, uiIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
// (an option row's label is the element before its group)
const iconsIn = (id) => [...(id.startsWith('brickFrameOptionGroup_') ? $(id).previousElementSibling : $(id)).querySelectorAll('.brick-row-icon')];
const nameOf = (id) => BRICK_ROW_ICONS[id];

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {} };
  initBrickPanel();
  selectBrickRegion('frame');
  applyBrickTabSections('frame');
});

describe('the row -> icon table', () => {
  const declared = [...new Set(Object.values(BRICK_TAB_SECTIONS).flatMap((d) => d.sections.flatMap((s) => s.rows)))];

  it('every declared brick row has an icon entry, or an explicit none with a reason', () => {
    for (const id of declared) {
      const e = BRICK_ROW_ICONS[id];
      expect(e, `${id} has no entry`).toBeTruthy();
      if (typeof e !== 'string') expect(typeof e.none === 'string' && e.none.length > 8, `${id}: none needs a reason`).toBe(true);
    }
  });

  it('every named icon resolves to a drawing, and a table never names a row twice for different meanings', () => {
    for (const [id, e] of Object.entries(BRICK_ROW_ICONS)) if (typeof e === 'string') {
      expect(UI_ICONS[e], `${id}: ${e} is not in UI_ICONS`).toBeTruthy();
      expect(uiIconSvg(e), `${id}: ${e} has no drawing`).toContain('<svg');
    }
  });

  it('the same meaning wears the same icon on every layer', () => {
    const lifts = ['brickAccentLiftRow', 'brickLevelRow_wall', 'brickLevelRow_frame', 'brickRaisedLevelRow'].map(nameOf);
    expect(new Set(lifts)).toEqual(new Set(['lift']));
    expect(UI_ICONS.lift.lucide).toBe('move-vertical');
    expect(nameOf('brickSuppressionRow')).toBe('brick-missing');
    expect(nameOf('brickFrameCrumbleRow')).toBe('brick-missing');
    expect(new Set(['brickRusticRow_wall', 'brickRusticRow_frame', 'brickRusticRow_brush'].map(nameOf))).toEqual(new Set(['uneven-lengths']));
    expect(nameOf('brickFrameBandCountRow')).toBe(nameOf('brickFrameBandPatternRow')); // the Bands count (Fred 2026-12-31; Plain's Bands option row retired)
    expect(UI_ICONS.bands.lucide).toBe('square-square');
    expect(nameOf('brickFrameOptionGroup_style')).toBe(nameOf('brickBrushOrientationRow'));
    expect(UI_ICONS['seed-new'].lucide).toBe('refresh-cw');
    expect(UI_ICONS['grout-colour'].lucide).not.toBe('paint-bucket');
    expect(UI_ICONS['height-fill'].lucide).toBe('paint-bucket');
    expect(UI_ICONS['panel-reset'].lucide).toBe('rotate-ccw');
  });

  it('every icon file is a Lucide copy or an approved custom drawing, and tracked by git', () => {
    const names = [...new Set(Object.values(UI_ICONS).map((e) => e.lucide).filter(Boolean))];
    const tracked = new Set(execSync('git ls-files bspline-frame-builder/b-spline-gen/html/assets/lucide', { encoding: 'utf8' }).split(/\r?\n/));
    for (const n of names) {
      const f = `bspline-frame-builder/b-spline-gen/html/assets/lucide/${n}.svg`;
      expect(existsSync(f), f).toBe(true);
      expect(tracked.has(f), `${f} is not tracked (.gitignore drops *.svg)`).toBe(true);
    }
  });
});

describe('the page', () => {
  it('paints one icon on every iconed row that is on the page, none on a none row', () => {
    let painted = 0;
    for (const [id, e] of Object.entries(BRICK_ROW_ICONS)) {
      if (!$(id) || !$(id).closest('.brick-sec') || $(id).querySelector('[id^=brickFrameOptionGroup_]')) continue; // (a holder: its option rows carry theirs)
      const n = iconsIn(id).length;
      if (typeof e === 'string') { expect(n, id).toBe(1); painted++; } else expect(n, id).toBe(0);
    }
    expect(painted).toBeGreaterThan(20);
  });

  it('the icon is 16 px class on the label\'s own inline line (the row grows no taller)', () => {
    const ic = iconsIn('brickSizeBlock')[0];
    expect(ic.classList.contains('ui-icon')).toBe(true);
    expect(ic.parentElement.className).toBe('brick-row-line');
    expect(ic.parentElement.parentElement.tagName).toBe('LABEL');
  });

  it('the Colours row gets a small "Colours" heading line to hold its icon', () => {
    const head = $('brickColourRow').querySelector('.brick-row-head');
    expect(head && head.textContent).toBe('Colours');
    expect(head.querySelector('.brick-row-icon')).toBeTruthy();
  });

  it('"Crumble frame too": the icon goes BEFORE the checkbox', () => {
    const label = $('brickSuppressFrame').closest('label');
    expect(label.firstElementChild.classList.contains('brick-row-icon')).toBe(true);
    expect(label.querySelector('.brick-row-icon').compareDocumentPosition($('brickSuppressFrame')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the Seed row\'s dice button is refresh-cw like Easy\'s Generate new seed', () => {
    expect($('brickBtnRandomSeed').querySelector('[data-ui-icon]').dataset.uiIcon).toBe('seed-new');
    expect($('brickBtnRandomSeed').textContent).not.toContain('\u{1F3B2}');
  });

  it('the card\'s own rows (Lift, Relief, Over features below) declare their icon', () => {
    const byId = Object.fromEntries(FEATURE_CARD_ROWS.map((r) => [r.id, r.icon]));
    expect(byId.zOffset).toBe('lift');
    expect(byId.relief).toBe('relief');
    expect(byId.over).toBe('over-features');
  });
});

describe('the Editor\'s Strokes toolbar rows (Fred 2026-12-28: "same style", the same table)', () => {
  const hosts = (items) => items.flatMap((it) => (it.more ? hosts(it.more) : it.host ? [it.host] : []));
  const rows = hosts(EDITOR_TOOL_BAR.brick.brush).filter((id) => !id.startsWith('brickSubTools_'));

  it('every Strokes toolbar row has an icon entry in BRICK_ROW_ICONS (a picker tile is an explicit none)', () => {
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const id of rows) expect(BRICK_ROW_ICONS[id], `${id} has no entry`).toBeTruthy();
    expect(rows.filter((id) => typeof BRICK_ROW_ICONS[id] === 'string').length).toBeGreaterThanOrEqual(5);
  });

  it('each iconed toolbar row is painted with its icon, outside any section', () => {
    for (const id of rows) {
      if (typeof BRICK_ROW_ICONS[id] !== 'string') continue;
      expect($(id).closest('.brick-sec'), id).toBeNull();
      expect(iconsIn(id).length, id).toBe(1);
      const lab = $(id).querySelector('label'); // the word stays in the label (its tooltip on a phone, text beside the icon elsewhere)
      expect(lab.title.length, id).toBeGreaterThan(2);
    }
  });
});
