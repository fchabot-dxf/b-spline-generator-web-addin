/**
 * EASY MODE (Fred 2026-12-26, "I really like your new UI"; docs/design/EASY-MODE-DESIGN.md sections 4 + 6 B): the declared tier
 * (main/easy-mode.js EASY_TIER + the `tier` of the table rows), the device's Easy | Full mode, and layout B generated from
 * SIDEBAR_TABS (main/easy-view.js). On the palette's own markup (its header + sidebar), with the table-built rows the app
 * builds (Anatomy, Plant, the Edit Filter tweaks).
 */
import { ANATOMY_TYPES } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, DEFAULT, saveLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { NoiseTweaks, NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { bindTweaksUI, renderTweaksPanel } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { populateAnatomySelect, ANATOMY_ROWS, ANATOMY_ROW_SHOWS } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';
import { populatePlantSelect, PLANT_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/plant-ui.js';
import { SIDEBAR_TABS, branchSections, initSidebarTabs, sectionKey } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { mountIconSelect, mountIconGrid } from '../bspline-frame-builder/b-spline-gen/html/main/icon-select.js';
import {
  EASY_TIER, UI_TIERS, UI_TIER_DEFAULT, UI_TIER_STORAGE_KEY, TIER_ATTR, declaredTier, tierOf, controlKey, stampTiers, sectionPanels,
  panelRoot, panelControls, hiddenSettings, initEasyMode, setUiTier, readUiTier, _resetEasyModeForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { initEasyView, openEasySection, easyViewState, EASY_VIEW_STORAGE_KEY, EASY_CHIPS_MIN, _resetEasyViewForTests }
  from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';
/** A branch's sections on offer: a `hidden` panel (Pen G-code, without a Plot) has no tab. */
const offered = (t) => branchSections(t).filter((k) => !document.querySelector(`.cad-sidebar .panel.${k}`)?.hidden);

const PALETTE = 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html';
const HTML = readFileSync(PALETTE, 'utf8');
const cut = (open, close) => { const a = HTML.indexOf(open); return HTML.slice(a, HTML.indexOf(close, a) + close.length); };
const HEADER = cut('<header class="cad-navbar">', '</header>');
const SIDEBAR = cut('<aside class="cad-sidebar">', '</aside>');
const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
const $ = (id) => document.getElementById(id);
const P0 = JSON.parse(JSON.stringify(P));

/** The page as the app has it before the view: header + sidebar, the tables' rows built, the sidebar tree. */
function boot({ filter = 'stone' } = {}) {
  document.body.innerHTML = HEADER + SIDEBAR;
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, JSON.parse(JSON.stringify(P0)));
  P.noiseType = filter;
  window.togglePanel = (h) => { h.classList.toggle('collapsed'); h.nextElementSibling.classList.toggle('hidden'); };
  populateAnatomySelect();
  populatePlantSelect();
  const sel = $('noiseType');
  sel.replaceChildren(...NoiseList.map((n) => Object.assign(document.createElement('option'), { value: n.id, textContent: n.label })));
  sel.value = filter;
  bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'), getActiveFilterId: () => sel.value, onChange: () => {} });
  renderTweaksPanel(filter);
  steppers();
  initSidebarTabs();
}
/** The number boxes' - / + as the app adds them (main/ui-bindings.js attachNumberSteppers: two anonymous buttons around the box,
 *  in its .cad-stepper, a wrapper made when it has none) -- the real shape the tier's row lookup meets. */
function steppers() {
  for (const input of document.querySelectorAll('.cad-sidebar input[type="number"]')) {
    if (input.classList.contains('no-stepper') || input.closest('label')?.classList.contains('no-stepper')) continue;
    let wrap = input.closest('.cad-stepper');
    if (wrap && wrap.querySelector('button')) continue;
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'cad-stepper'; input.parentNode.insertBefore(wrap, input); wrap.appendChild(input); }
    const b = (t) => Object.assign(document.createElement('button'), { type: 'button', textContent: t });
    wrap.insertBefore(b('\u2212'), input); wrap.appendChild(b('+'));
  }
}
const sidebarSections = () => SIDEBAR_TABS.flatMap(branchSections);
const panelOf = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const sorted = (o) => (Array.isArray(o) ? o.map(sorted) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sorted(o[k])])) : o);
const boardHash = () => fnv(JSON.stringify(sorted(P)));
const storageExcept = (...skip) => Object.fromEntries(Object.keys(localStorage).filter((k) => !skip.includes(k)).sort().map((k) => [k, localStorage.getItem(k)]));

beforeEach(() => {
  localStorage.clear();
  delete window.__uiTierDefault;
  _resetEasyModeForTests();
  _resetEasyViewForTests();
});

describe('the tier inventory: every control has a declared tier', () => {
  it('every control of every sidebar section (palette markup + the rows the tables build, every filter\'s tweaks) resolves to easy or full', () => {
    const missing = [];
    for (const filter of NoiseList.map((n) => n.id)) {
      boot({ filter });
      for (const key of sidebarSections()) {
        const panel = panelOf(key);
        expect(panel, key).toBeTruthy();
        for (const c of panelControls(panel)) {
          const t = declaredTier(c, panelRoot(panel));
          if (!UI_TIERS.includes(t)) missing.push(`${filter}/${key}: ${controlKey(c) || c.outerHTML.slice(0, 80)}`);
        }
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it('the table-built rows carry their own tier: every Anatomy and Plant row; a filter tweak carries one or sits in the declared Edit Filter fold', () => {
    for (const r of Object.values(ANATOMY_ROWS)) expect(UI_TIERS, `anatomy ${r.id}`).toContain(r.tier);
    for (const r of Object.values(PLANT_ROWS)) expect(UI_TIERS, `plant ${r.id}`).toContain(r.tier);
    expect(EASY_TIER.filterTweaksPanel).toBe('full');
    for (const [id, rows] of Object.entries(NoiseTweaks)) for (const t of rows) if (t.tier !== undefined) expect(UI_TIERS, `${id}.${t.key}`).toContain(t.tier);
  });

  it('every EASY_TIER entry names an element of a sidebar section, or of a block a Features card moves in (no stale entry), and only easy / full', async () => {
    boot();
    const inSections = (id) => sidebarSections().some((k) => panelOf(k).querySelector(`#${CSS_ESCAPE(id)}`));
    // the editor blocks a Features card hosts or mirrors while it is open (main/layer-stack.js HOSTED, FEATURE_PANEL_REGIONS):
    // in the sidebar section then, in the editor's markup otherwise (owner 2026-12-27: the Vector / Lattice Stamp settings)
    const { HOSTED, FEATURE_PANEL_REGIONS } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const page = new DOMParser().parseFromString(HTML.replace(/<link[^>]*>|<script[\s\S]*?<\/script>/g, ''), 'text/html'); // markup only: nothing fetched
    const blocks = [...HOSTED.map((h) => h.content), ...Object.values(FEATURE_PANEL_REGIONS).flatMap((R) => Object.values(R.groups).map((g) => g.content))]
      .map((id) => page.getElementById(id)).filter(Boolean);
    const inCardBlock = (id) => blocks.some((b) => b.id === id || b.querySelector(`#${CSS_ESCAPE(id)}`));
    // a brick row (one-more-toggle: EASY_TIER is the ONE table of a brick row's tier too): the editor's brick panel, whose
    // sections a Bricks card mirrors (main/brick-tab-sections.js lays them out)
    const brickPanel = page.getElementById('editorBrickPanel');
    const inBrickPanel = (id) => !!brickPanel.querySelector(`#${CSS_ESCAPE(id)}`);
    for (const [id, t] of Object.entries(EASY_TIER)) {
      expect(UI_TIERS, id).toContain(t);
      expect(inSections(id) || inCardBlock(id) || inBrickPanel(id), id).toBe(true);
    }
  });

  it('Fred\'s first picks (2026-12-26): Anatomy and Plant show Style, Amount + 2 each in Easy; Terrain Shape and Texture keep their main rows', () => {
    const easyRows = (rows) => Object.values(rows).filter((r) => r.tier === 'easy').map((r) => r.key);
    expect(easyRows(ANATOMY_ROWS).sort()).toEqual(['anatomyAmount', 'anatomyBodyOffset', 'anatomyRibs', 'anatomySoftTissue', 'anatomySpine']);
    // every body style shows Style + at least 3 easy rows (4 in all); the front styles exactly 4 (Soft Tissue easy, 2026-12-26:
    // Spine is Back only), Back 5 -- read through the app's own show rule
    const shown = (id) => 1 + Object.values(ANATOMY_ROWS).filter((r) => r.tier === 'easy' && ANATOMY_ROW_SHOWS(r, { anatomy: id })).length;
    for (const t of ANATOMY_TYPES.filter((t) => t.id !== 'none')) expect(shown(t.id), t.id).toBe(t.id === 'back' ? 6 : 5);
    expect(easyRows(PLANT_ROWS).sort()).toEqual(['plantAmount', 'plantCellWalls', 'plantOffset', 'plantVeinHeight']);
    // Fred 2026-12-26 "a vertical offset to the plant filter, and anatomical": both Offsets are easy rows
    expect(ANATOMY_ROWS.bodyOffset.tier).toBe('easy');
    const easy = Object.entries(EASY_TIER).filter(([, t]) => t === 'easy').map(([k]) => k);
    expect(easy).toEqual(expect.arrayContaining(['anatomy', 'plant', 'shapeFlat', 'surfaceHeightIn', 'macroScale', 'peakShape', 'symmetry',
      'isolateSkeleton', 'noiseType', 'textureStrength', 'textureReliefGroup', 'scale', 'widthIn', 'heightIn', 'carveZ', 'frameTemplate']));
  });
});
const CSS_ESCAPE = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);

describe('Easy hides exactly the full-tier rows', () => {
  it('after stampTiers, a control sits inside a [data-tier="full"] row exactly when its tier is full -- every section', () => {
    boot({ filter: 'stone' });
    P.anatomy = 'none';
    stampTiers();
    const wrong = [];
    for (const key of sidebarSections()) {
      const panel = panelOf(key), root = panelRoot(panel);
      for (const c of panelControls(panel)) {
        const hidden = !!c.closest(`[${TIER_ATTR}="full"]`);
        const full = tierOf(c, root) === 'full';
        if (hidden !== full) wrong.push(`${key}: ${controlKey(c)} tier ${full ? 'full' : 'easy'} but ${hidden ? 'hidden' : 'shown'}`);
      }
    }
    expect(wrong).toEqual([]);
    // the label above a hidden slider goes with it; an easy slider's label stays
    expect($('mapZoom').closest('[data-job-lock="filter"]').getAttribute(TIER_ATTR)).toBe('full');
    const labelBefore = (id) => { let r = $(id).closest('.cad-slider-row'); return r.previousElementSibling; };
    expect(labelBefore('smoothRadius').getAttribute(TIER_ATTR)).toBe('full');
    expect(labelBefore('scale').getAttribute(TIER_ATTR)).toBeNull();
    // a table row: Rib Prominence shows, Abdomen hides (their own `tier`)
    expect($('anatomyRibs').closest(`[${TIER_ATTR}="full"]`)).toBeNull();
    expect($('anatomyAbdomen').closest(`[${TIER_ATTR}="full"]`)).not.toBeNull();
    // the ONE CSS rule hides them in Easy, never in Full; no panel is ever shown whole on its own (one-more-toggle: the header's
    // switch is the only thing that hides rows), only a changed row's full group is kept (data-easy-reveal)
    expect(CSS).toMatch(/body\[data-ui-tier="easy"\] \.cad-sidebar \.panel \[data-tier="full"\]:not\(\[data-easy-reveal\]\) \{ display: none !important; \}/);
    expect(CSS).not.toMatch(/data-easy-all/);
  });

  it('"N more settings" counts the panel\'s hidden settings once each; a full setting off its default SHOWS in Easy, marked "changed", and leaves the count (one-more-toggle)', () => {
    boot({ filter: 'stone' });
    stampTiers();
    const tex = panelOf('panel-filter');
    const before = hiddenSettings(tex);
    // Detail Coverage, Empty Zone Detail, Texture Symmetry, the 4 Stone tweaks (Detail Respects Symmetry is hidden by the app)
    expect(before.count).toBe(7);
    expect(before.changed).toBe(0);
    P.detailStrength = 0.9;
    P.filterTweaks = { stone: { pitDepth: 0.15 } };
    const after = hiddenSettings(tex);
    expect(after.count).toBe(5);
    expect(after.changed).toBe(2);
    expect(P.detailStrength).toBe(0.9); // nothing reset
    // the changed row shows in Easy (no full-tier mark around it) and carries the orange "changed" mark on its label
    const det = $('detailStrength');
    det.value = '0.9';
    stampTiers(document, tex);
    expect(det.closest(`[${TIER_ATTR}="full"]:not([data-easy-reveal])`)).toBeNull();
    expect(det.closest('[data-easy-changed]')).not.toBeNull();
    expect(tex.querySelectorAll('[data-easy-changed-label]').length).toBeGreaterThan(0);
    expect(CSS).toMatch(/body\[data-ui-tier="easy"\] \.cad-sidebar \[data-easy-changed-label\]::after \{[^}]*content: 'changed'/);
    // back at its default: hidden again, no mark
    P.detailStrength = DEFAULT.detailStrength; det.value = String(DEFAULT.detailStrength);
    stampTiers(document, tex);
    expect(det.closest(`[${TIER_ATTR}="full"]`)).not.toBeNull();
    expect(det.closest('[data-easy-changed]')).toBeNull();
  });
});

describe('the mode: per device, writes nothing to the board', () => {
  it('a new device starts in the declared default; the choice is remembered on the device (localStorage) only', () => {
    boot();
    expect(UI_TIER_DEFAULT).toBe('easy');
    expect(readUiTier()).toBe(UI_TIER_DEFAULT);
    initEasyMode();
    expect(document.body.dataset.uiTier).toBe('easy');
    expect($('uiTierEasy').getAttribute('aria-pressed')).toBe('true');
    $('uiTierFull').click();
    expect(document.body.dataset.uiTier).toBe('full');
    expect(localStorage.getItem(UI_TIER_STORAGE_KEY)).toBe('full');
    // the next start on this device: Full
    _resetEasyModeForTests();
    boot();
    initEasyMode();
    expect(document.body.dataset.uiTier).toBe('full');
    // never in the board
    expect(Object.keys(P).filter((k) => /tier|easy/i.test(k))).toEqual([]);
    expect(Object.keys(DEFAULT).filter((k) => /tier|easy/i.test(k))).toEqual([]);
  });

  it('every device starts in Easy on its first load, a returning one too (its last session saved, no mode yet); then its own pick wins (Fred 2026-12-26)', () => {
    const start = () => { _resetEasyModeForTests(); boot(); initEasyMode(); return document.body.dataset.uiTier; };
    expect(start()).toBe('easy');                                         // fresh storage
    localStorage.clear(); saveLastSession();
    expect(localStorage.getItem('splineGenLastSession')).not.toBeNull(); // the app's own last-session key: a device that ran it
    expect(localStorage.getItem(UI_TIER_STORAGE_KEY)).toBeNull();
    expect(start()).toBe('easy');
    localStorage.setItem(UI_TIER_STORAGE_KEY, 'full');                    // a saved Full wins, with or without the session
    expect(start()).toBe('full');
    localStorage.clear(); localStorage.setItem(UI_TIER_STORAGE_KEY, 'full');
    expect(start()).toBe('full');
  });

  it('blocked storage: the default, and the switch still works for the session', () => {
    boot();
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      expect(readUiTier()).toBe(UI_TIER_DEFAULT);
      initEasyMode();
      expect(setUiTier('full')).toBe(true);
      expect(document.body.dataset.uiTier).toBe('full');
    } finally { get.mockRestore(); set.mockRestore(); }
  });

  it('switching Easy <-> Full, opening every chip and "Show" change no state key and no board hash', () => {
    boot();
    P.noiseType = 'stone';
    const hash0 = boardHash(), store0 = storageExcept();
    initEasyMode();
    initEasyView();
    for (const t of ['full', 'easy', 'full', 'easy']) $(t === 'easy' ? 'uiTierEasy' : 'uiTierFull').click();
    for (const k of sidebarSections()) { openEasySection(k); if ($('easyMoreShow')) $('easyMoreShow').click(); }
    $('uiTierFull').click();
    expect(boardHash()).toBe(hash0);
    expect(storageExcept(UI_TIER_STORAGE_KEY, EASY_VIEW_STORAGE_KEY)).toEqual(store0);
  });
});

describe('layout B, generated from SIDEBAR_TABS', () => {
  it('its tabs are SIDEBAR_TABS (ids, labels, order) and each tab\'s section TABS are that branch\'s sections, in order; a one-panel tab shows its single tab (Fred 2026-12-31)', () => {
    boot();
    initEasyMode();
    initEasyView();
    const tabs = [...$('easyTabs').querySelectorAll('.easy-tab')];
    expect(tabs.map((b) => b.dataset.tab)).toEqual(SIDEBAR_TABS.map((t) => t.id));
    expect(tabs.map((b) => b.querySelector('span').textContent)).toEqual(SIDEBAR_TABS.map((t) => t.label));
    for (const t of SIDEBAR_TABS) {
      $(`easyTab_${t.id}`).click();
      // one section tab per declared section (a tab of ONE panel shows its single tab as the header)
      const chipped = offered(t).length >= EASY_CHIPS_MIN;
      expect(chipped, t.id).toBe(true);
      expect([...$('easyChips').querySelectorAll('.easy-chip')].map((c) => c.dataset.section), t.id).toEqual(offered(t));
      expect($('easyChips').hidden, t.id).toBe(false);
      // the tab's opening panel (its declared `opens`, else its first) opens: the REAL panel, the only one open, in its sidebar home
      const open = [...document.querySelectorAll('.cad-sidebar .panel[data-easy-open]')];
      expect(open.map((p) => sectionKey(p.classList))).toEqual([t.opens || branchSections(t)[0]]);
      expect(open[0].closest('.cad-sidebar-sections')).not.toBeNull();
    }
    // a section tab opens its panel and is the header (the panel's own name); ids stay unique
    $('easyTab_layers').click();
    expect(easyViewState()).toMatchObject({ tab: 'layers', open: 'panel-layers' });
    $('easyTab_board').click();
    expect($('easyChips').hidden).toBe(false);
    $('easyChip_panel-frame').click();
    expect(easyViewState()).toMatchObject({ tab: 'board', open: 'panel-frame' });
    expect($('easyChip_panel-frame').textContent).toContain('Wood frame');
    expect($('easyChip_panel-frame').getAttribute('aria-selected')).toBe('true');
    $('easyTab_shape').click();
    $('easyChip_panel-skeleton').click();
    expect($('easyChip_panel-skeleton').textContent).toContain('Terrain Shape');
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.length).toBe(new Set(ids).size);
    // Full: no panel is marked open, the view's layout class is off
    $('uiTierFull').click();
    expect(document.querySelectorAll('.cad-sidebar .panel[data-easy-open]').length).toBe(0);
    expect(document.body.classList.contains('easy-sheet-open')).toBe(false);
  });

  it('section TABS (Fred 2026-12-31): no pills, no separate header bar; Generate sits above the tab strip, the strip above the sheet; a tab shows its section and hides the others', () => {
    boot();
    initEasyMode();
    initEasyView();
    expect(document.querySelector('.easy-sheet-head, #easySheetHead')).toBeNull();
    const view = $('easyView');
    const order = [...view.children].map((c) => c.id);
    expect(order).toEqual(['easyTabs', 'easyActions', 'easyChips']); // main tabs, Generate, the section tabs
    for (const t of SIDEBAR_TABS) {
      $(`easyTab_${t.id}`).click();
      const strip = $('easyChips');
      expect($('easyActions').compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING, t.id).toBeTruthy();
      expect(strip.compareDocumentPosition($('easyMore')) & Node.DOCUMENT_POSITION_FOLLOWING, t.id).toBeTruthy();
      const secs = offered(t);
      const tabs = [...strip.querySelectorAll('[role="tab"]')];
      expect(tabs.map((b) => b.dataset.section), t.id).toEqual(secs);
      for (const k of secs) {
        $(`easyChip_${k}`).click();
        const shown = [...document.querySelectorAll('.cad-sidebar .panel[data-easy-open]')].map((p) => sectionKey(p.classList));
        expect(shown, `${t.id}/${k}`).toEqual([k]);
        expect([...strip.querySelectorAll('[aria-selected="true"]')].map((b) => b.dataset.section)).toEqual([k]);
      }
    }
  });

  it('under each tab name, one row of its panels\' icons: its SIDEBAR_TABS sections in order, the same icon its chip shows (Fred 2026-12-26)', () => {
    boot();
    initEasyMode();
    initEasyView();
    for (const t of SIDEBAR_TABS) {
      const row = $(`easyTab_${t.id}`).querySelector('.easy-tab-icons');
      expect(row, t.id).not.toBeNull();
      const icons = [...row.children];
      expect(icons.map((i) => i.dataset.section), t.id).toEqual(offered(t));
      expect($(`easyTab_${t.id}`).textContent, t.id).not.toMatch(/panels?\b/);
      $(`easyTab_${t.id}`).click();
      for (const i of icons) {
        const chipIcon = $(`easyChip_${i.dataset.section}`).querySelector('.easy-chip-icon');
        // (an SVG's clip-path ids carry a per-copy counter, so ids stay unique: compare without it)
        const same = (e) => e.innerHTML.replace(/-c\d+\b/g, '-c#');
        expect(same(i), i.dataset.section).toBe(same(chipIcon));
        expect(i.innerHTML.trim(), i.dataset.section).not.toBe('');
      }
    }
  });

  it('a phone header leaves Redo and Full screen out in both modes, so the project name keeps its room (coordinator 2026-12-26, Q1 A)', () => {
    const phone = CSS.slice(CSS.indexOf('EASY MODE'));
    const block = phone.slice(phone.indexOf('@media (pointer: coarse) and (max-width: 900px)'), phone.indexOf('\n}', phone.indexOf('@media (pointer: coarse) and (max-width: 900px)')));
    expect(block).toMatch(/^\s*\.cad-navbar #btnGlobalRedo, \.cad-navbar #btnFullscreen \{ display: none !important; \}/m);
    expect(block).not.toMatch(/data-ui-tier[^{]*#btnGlobalRedo/);
  });

  it('ONE foot, "N more settings in Full  Show all": its button is the header\'s switch (Full, the same panel open), no per-panel Show (one-more-toggle)', () => {
    boot();
    initEasyMode();
    initEasyView();
    openEasySection('panel-skeleton');
    expect($('easyMore').textContent).toBe('11 more settings in FullShow all');
    expect(document.querySelectorAll('.easy-more').length).toBe(1);
    $('easyMoreShow').click();
    expect(document.body.dataset.uiTier).toBe('full');
    expect($('uiTierFull').getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(UI_TIER_STORAGE_KEY)).toBe('full');
    expect(document.querySelector('[data-easy-all]')).toBeNull();
    expect($('easyMore').hidden).toBe(true); // Full shows every row: no foot
    expect(panelOf('panel-skeleton').hasAttribute('data-tab-open')).toBe(true); // the same panel
    expect(JSON.parse(localStorage.getItem(EASY_VIEW_STORAGE_KEY))).toEqual({ tab: 'shape', open: 'panel-skeleton' });
    // back in Easy: the foot again, the same count (nothing was remembered per panel)
    $('uiTierEasy').click();
    expect($('easyMore').textContent).toBe('11 more settings in FullShow all');
  });

  it('Output carries Download and Save: big buttons that press the app\'s own header buttons', () => {
    boot();
    initEasyMode();
    initEasyView();
    $('easyTab_output').click();
    const dl = vi.fn(), sv = vi.fn();
    $('btnDownload').addEventListener('click', dl);
    $('btnQuickSave').addEventListener('click', sv);
    $('easyAction_btnDownload').click();
    $('easyAction_btnQuickSave').click();
    expect(dl).toHaveBeenCalledTimes(1);
    expect(sv).toHaveBeenCalledTimes(1);
  });

  it('Generate new seed is on EVERY Easy tab (owner 2026-12-27, iPad Easy on Texture: "Generate button disappeared"), and presses the real one', () => {
    // Easy hides the pinned sticky Generate New Seed (layout-app.css); its stand-in was declared on the Shape tab only, so on
    // Board / Texture / Features / Output there was no Generate anywhere on screen.
    boot();
    initEasyMode();
    initEasyView();
    const seed = vi.fn();
    $('btnRandomSeed').addEventListener('click', seed);
    const tabs = [...document.querySelectorAll('#easyTabs .easy-tab')].map((b) => b.dataset.tab);
    expect(tabs).toEqual(SIDEBAR_TABS.map((t) => t.id));
    for (const t of tabs) {
      $(`easyTab_${t}`).click();
      const b = $('easyAction_btnRandomSeed');
      expect(b, t).not.toBeNull();
      expect($('easyActions').contains(b), t).toBe(true);
      expect($('easyActions').hidden, t).toBe(false);
      for (let e = b; e && e !== document.body; e = e.parentElement) expect(e.hidden, `${t}: ${e.id || e.className}`).toBe(false);
      expect(b.textContent).toMatch(/Generate new seed/i);
      b.click();
    }
    expect(seed).toHaveBeenCalledTimes(tabs.length);
    // the category's own buttons still follow it (Output: Download + Save)
    $('easyTab_output').click();
    expect([...$('easyActions').querySelectorAll('button')].map((b) => b.id)).toEqual(['easyAction_btnRandomSeed', 'easyAction_btnDownload', 'easyAction_btnQuickSave']);
  });

  it('Easy pickers work as in Full: CLOSED (one chip, the current choice) when the sheet shows; a tap opens, a pick closes', () => {
    // owner 2026-12-26 ("all picker choices show by default"): the sheet once laid every picker's grid open in place
    boot();
    const sel = $('frameTemplate');
    sel.replaceChildren(...['none', 'a', 'b'].map((v) => Object.assign(document.createElement('option'), { value: v, textContent: `T ${v}` })));
    const wrap = mountIconSelect(sel, { iconFor: () => null, label: 'Template' });
    const tiles = document.createElement('div'); // a grid picker over existing option buttons (the brick rows' kind)
    for (const v of ['x', 'y']) { const t = document.createElement('button'); t.dataset.value = v; t.className = v === 'x' ? 'active' : ''; tiles.appendChild(t); }
    document.querySelector('.cad-sidebar .panel.panel-frame').appendChild(tiles);
    const wrap2 = mountIconGrid(tiles, { label: 'Tiles' });
    initEasyMode();
    initEasyView();
    openEasySection('panel-frame');
    const shownOpen = () => [...document.querySelectorAll('.cad-sidebar .icon-select-grid')].filter((g) => g.style.display !== 'none');
    expect(shownOpen()).toEqual([]); // no grid open when the sheet first shows
    for (const w of [wrap, wrap2]) expect(getComputedStyle(w.querySelector('.icon-select-button')).display).not.toBe('none');
    const grid = wrap.querySelector('.icon-select-grid');
    wrap.querySelector('.icon-select-button').click();
    expect(grid.style.display).toBe('grid');
    const changed = vi.fn();
    sel.addEventListener('change', changed);
    grid.querySelector('[data-value="b"]').click();
    expect(sel.value).toBe('b');
    expect(changed).toHaveBeenCalledTimes(1);
    expect(grid.style.display).toBe('none'); // the pick closes it, as in Full
    expect(wrap.querySelector('.icon-select-button').title).toBe('Template: T b');
  });
});

// a NEW panel declared in SIDEBAR_TABS shows in B with no other edit: a fixture copy of main/sidebar-tabs.js whose table
// lists one more section in Board and one more branch, swapped in for the real module
const FIXTURE = 'tests/.easy-mode-fixture-sidebar-tabs.js';
afterAll(() => rmSync(FIXTURE, { force: true }));
describe('a new panel or category in SIDEBAR_TABS appears in B with no other edit (fixture)', () => {
  it('Board gains a chip, a new branch gains a tab; the chip opens the new real panel', async () => {
    let src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js', 'utf8');
    src = src.replace(/from '\.\.\/core\//g, "from '../bspline-frame-builder/b-spline-gen/html/core/").replace(/from '\.\//g, "from '../bspline-frame-builder/b-spline-gen/html/main/");
    const board = "sections: Object.freeze(['panel-stock', 'panel-frame'])";
    expect(src).toContain(board);
    src = src.replace(board, "sections: Object.freeze(['panel-stock', 'panel-frame', 'panel-fixture'])");
    const out = "Object.freeze({ id: 'output', label: 'Output',";
    expect(src).toContain(out);
    src = src.replace(out, "Object.freeze({ id: 'extra', label: 'Extra', sections: Object.freeze(['panel-fixture2']) }),\n  " + out);
    writeFileSync(FIXTURE, src);
    vi.resetModules();
    vi.doMock('../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js', () => import(/* @vite-ignore */ `../${FIXTURE}`));
    const tabsMod = await import('../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js');
    const mode = await import('../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js');
    const view = await import('../bspline-frame-builder/b-spline-gen/html/main/easy-view.js');
    expect(tabsMod.SIDEBAR_TABS.map((t) => t.id)).toContain('extra');
    document.body.innerHTML = HEADER + SIDEBAR;
    const add = (cls, title, input) => document.querySelector('.cad-sidebar-sections').insertAdjacentHTML('beforeend',
      `<div class="panel ${cls}"><div class="panel-header collapsed">${title}</div><div class="panel-body hidden"><input type="checkbox" id="${input}"></div></div>`);
    add('panel-fixture', 'FIXTURE PANEL', 'fixtureBox');
    add('panel-fixture2', 'SECOND FIXTURE', 'fixtureBox2');
    tabsMod.initSidebarTabs();
    mode.initEasyMode();
    view.initEasyView();
    expect([...$('easyTabs').querySelectorAll('.easy-tab')].map((b) => b.dataset.tab)).toEqual(['board', 'shape', 'surface', 'layers', 'extra', 'output']);
    $('easyTab_board').click();
    expect([...$('easyChips').querySelectorAll('.easy-chip')].map((c) => c.dataset.section)).toEqual(['panel-stock', 'panel-frame', 'panel-fixture']);
    $('easyChip_panel-fixture').click();
    expect($('easyChip_panel-fixture').textContent).toContain('Fixture Panel');
    expect(document.querySelector('.panel.panel-fixture').hasAttribute('data-easy-open')).toBe(true);
    $('easyTab_extra').click();
    // a branch of ONE panel: its single tab is the header (Fred 2026-12-31), its panel open with the tab
    expect([...$('easyChips').querySelectorAll('.easy-chip')].map((c) => c.dataset.section)).toEqual(['panel-fixture2']);
    expect($('easyChips').hidden).toBe(false);
    expect(document.querySelector('.panel.panel-fixture2').hasAttribute('data-easy-open')).toBe(true);
    expect($('easyChip_panel-fixture2').textContent).toContain('Second Fixture');
    vi.doUnmock('../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js');
  });
});
