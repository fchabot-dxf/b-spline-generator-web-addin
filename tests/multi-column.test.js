/**
 * main/multi-column.js (owner 2026-12-21): the sidebar on a computer flows into 1-4 columns, the resizer sets the count and
 * snaps on release to whole columns; the packing keeps the order, keeps a group whole when that wastes no room, and
 * splits one to balance the columns; it re-packs on a fold, a width change, a card added / removed -- never on a value
 * change. With the 3D view out of the layout (the ESP 'view' hide) the sidebar takes the whole width: as many columns as
 * fit. Phones keep one column.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  columnCountFor, columnSnaps, settleWidth, packColumns, flowIndexAt, mountMultiColumn, collectUnits, MC_COLUMNS_ATTR, MC_START_ATTR,
} from '../bspline-frame-builder/b-spline-gen/html/main/multi-column.js';
import { SIDEBAR_COLUMNS, SIDEBAR_LAYOUT, initSidebarLayout, sidebarColumns } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-layout.js';
import { ESP_HIDE_HOW } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-hide.js';

const C = SIDEBAR_COLUMNS;

describe('the column count follows the width', () => {
  it('one more column as soon as there is room for it, 1 to 4', () => {
    expect(columnCountFor(200, C)).toBe(1);
    expect(columnCountFor(260, C)).toBe(1);
    expect(columnCountFor(519, C)).toBe(1);
    expect(columnCountFor(519.8, C)).toBe(2); // a box measured a hair under 2 x 260
    expect(columnCountFor(520, C)).toBe(2);
    expect(columnCountFor(780, C)).toBe(3);
    expect(columnCountFor(1040, C)).toBe(4);
    expect(columnCountFor(1920, C)).toBe(4); // never more than maxColumns
  });
  it('the ESP 3D-preview mode (the view out of the layout): the whole width holds as many columns as fit', () => {
    expect(columnCountFor(1280, C)).toBe(4);
    expect(columnCountFor(900, C)).toBe(3);
    // the 'view' hide no longer caps the sidebar (it was a centred column of at most 760 px)
    const css = ESP_HIDE_HOW.view.css('X');
    expect(css).toContain('X>.cad-sidebar{grid-column:1 !important;grid-row:1 !important;width:100% !important');
    expect(css).not.toMatch(/max-width/);
  });
});

describe('the resizer snaps on release (one place: the spec\'s snap)', () => {
  it('the snap widths are whole columns that fit beside the 3D view', () => {
    expect(columnSnaps(980, C).map((s) => s.px)).toEqual([260, 520, 780]); // 1280 px window
    expect(columnSnaps(1620, C).map((s) => s.px)).toEqual([260, 520, 780, 1040]); // 1920 px window
    expect(columnSnaps(200, C).map((s) => s.px)).toEqual([260]); // one column always
  });
  it('a release settles on the nearest whole column count; free drag when the snap is off', () => {
    expect(settleWidth(450, 980, C)).toBe(520);
    expect(settleWidth(380, 980, C)).toBe(260);
    expect(settleWidth(1000, 980, C)).toBe(780); // 4 columns do not fit: the most that do
    expect(settleWidth(450, 980, { ...C, snap: false })).toBe(450);
  });
});

describe('packing', () => {
  const head = (group, h = 30) => ({ h, group, keepWithNext: true });
  const card = (group, h) => ({ h, group, keepWithNext: false });
  const heights = (units, starts) => starts.map((s, i) => units.slice(s, starts[i + 1] ?? units.length).reduce((a, u) => a + u.h, 0));

  it('keeps the order: the columns are consecutive runs of the flow, every unit once', () => {
    const units = [head('a'), card('a', 100), card('a', 200), head('b'), card('b', 50), card('b', 300), card('b', 80)];
    const starts = packColumns(units, 3, { groupSlack: 0.1 });
    expect(starts[0]).toBe(0);
    expect([...starts].sort((x, y) => x - y)).toEqual(starts);
    expect(new Set(starts).size).toBe(starts.length);
    expect(heights(units, starts).reduce((a, b) => a + b, 0)).toBe(units.reduce((a, u) => a + u.h, 0));
  });
  it('keeps a group whole in one column when that wastes no room', () => {
    const units = [head('a'), card('a', 100), card('a', 100), head('b'), card('b', 100), card('b', 100)];
    expect(packColumns(units, 2, { groupSlack: 0.1 })).toEqual([0, 3]);
  });
  it('keeps a group whole within the slack even when a split would be a little shorter; without slack the split wins', () => {
    // whole groups: 260 | 210 (tallest 260); cutting group a before its last card: 220 | 250 (tallest 250, 4% shorter)
    const units = [head('a', 20), card('a', 100), card('a', 100), card('a', 40), head('b', 20), card('b', 190)];
    expect(packColumns(units, 2, { groupSlack: 0.1 })).toEqual([0, 4]);
    expect(packColumns(units, 2, { groupSlack: 0 })).toEqual([0, 3]);
  });
  it('splits a group to balance the columns when keeping it whole would waste room', () => {
    // one tall group and a short one: whole groups give 620 | 50; split, the columns come out about the same height
    const units = [head('a', 20), ...Array.from({ length: 6 }, () => card('a', 100)), head('b', 20), card('b', 30)];
    const starts = packColumns(units, 2, { groupSlack: 0.1 });
    const [h1, h2] = heights(units, starts);
    expect(Math.max(h1, h2)).toBeLessThanOrEqual(420);
    expect(starts[1]).toBeGreaterThan(1); // a column starts inside group a
    expect(units[starts[1]].group).toBe('a');
  });
  it('keeps groups whole while the columns still fit the panel\'s height (no scrolling: no room wasted)', () => {
    const units = [head('a', 20), ...Array.from({ length: 6 }, () => card('a', 100)), head('b', 20), card('b', 30)];
    expect(packColumns(units, 2, { groupSlack: 0.1, roomPx: 700 })).toEqual([0, 7]); // 620 | 50: both on screen
    expect(packColumns(units, 2, { groupSlack: 0.1, roomPx: 500 })[1]).toBeLessThan(7); // 620 would scroll: split to balance
  });
  it('a heading never ends a column (it goes with its first card)', () => {
    const units = [head('a', 20), card('a', 300), head('b', 20), card('b', 300)];
    const starts = packColumns(units, 2, { groupSlack: 0 });
    expect(starts).toEqual([0, 2]);
    // even when cutting after the heading would balance better
    const lop = [card('x', 100), head('b', 200), card('b', 100)];
    expect(packColumns(lop, 2)).not.toContain(2);
  });
  it('fewer units than columns: one unit per column, never an empty cut', () => {
    expect(packColumns([card(null, 10), card(null, 20)], 4)).toEqual([0, 1]);
    expect(packColumns([], 3)).toEqual([]);
    expect(packColumns([card(null, 10)], 1)).toEqual([0]);
  });
});

describe('a card dragged across columns (the layer stack): the drop follows the pointer\'s column', () => {
  const r = (left, top, h = 40, w = 240) => ({ left, right: left + w, top, height: h });
  it('one column: the plain top-to-bottom rule', () => {
    const rects = [r(0, 0), r(0, 40), r(0, 80)];
    expect(flowIndexAt(rects, 100, 10)).toBe(0);
    expect(flowIndexAt(rects, 100, 70)).toBe(2);
    expect(flowIndexAt(rects, 100, 200)).toBe(-1);
    expect(flowIndexAt(rects, -30, 70)).toBe(2); // a pointer off to the side stays in the one column
  });
  it('two columns: the pointer at the top of column 2 lands before column 2\'s first card, not before column 1\'s', () => {
    // column 1: cards 0, 1 low on the page; column 2: cards 2, 3 at the top
    const rects = [r(0, 400), r(0, 440), r(270, 0), r(270, 40)];
    expect(flowIndexAt(rects, 300, 10)).toBe(2);
    expect(flowIndexAt(rects, 300, 50)).toBe(3);
    expect(flowIndexAt(rects, 300, 200)).toBe(-1);
    expect(flowIndexAt(rects, 100, 410)).toBe(0);
    expect(flowIndexAt(rects, 100, 470)).toBe(2); // the end of column 1 = before column 2's first
  });
  it('the dragged card itself never splits a column nor is a target', () => {
    const rects = [r(0, 0), { left: 0, right: 0, top: 0, height: 0 }, r(0, 80)];
    expect(flowIndexAt(rects, 100, 10, 1)).toBe(0);
    expect(flowIndexAt(rects, 100, 60, 1)).toBe(2);
  });
});

/** A sidebar-like flow: two branches (head + cards) whose heights the test sets (happy-dom lays nothing out). */
function buildFlow(doc) {
  doc.body.innerHTML = `<div class="sections">
    <div id="sidebarPinned"></div>
    <div class="sidebar-branch" data-branch="a"><div class="sidebar-branch-head">A</div><div class="sidebar-branch-body">
      <div class="panel panel-a1"><div class="panel-header">a1</div><div class="panel-body"><input id="field" type="number" value="1"></div></div>
      <div class="panel panel-a2"><div class="panel-header">a2</div><div class="panel-body"></div></div>
      <div class="panel panel-a3"><div class="panel-header">a3</div><div class="panel-body"></div></div></div></div>
    <div class="sidebar-branch" data-branch="b"><div class="sidebar-branch-head">B</div><div class="sidebar-branch-body">
      <div class="panel panel-b1"><div class="panel-header">b1</div><div class="panel-body"></div></div></div></div>
  </div>`;
  const H = new Map();
  const set = (sel, h) => { const el = doc.querySelector(sel); H.set(el, h); el.getBoundingClientRect = () => ({ height: H.get(el), width: 240, top: 0, left: 0, right: 240, bottom: H.get(el) }); };
  set('.sidebar-branch[data-branch="a"] .sidebar-branch-head', 20);
  set('.panel-a1', 300); set('.panel-a2', 300); set('.panel-a3', 300);
  set('.sidebar-branch[data-branch="b"] .sidebar-branch-head', 20);
  set('.panel-b1', 100);
  return { set, sections: doc.querySelector('.sections') };
}

describe('mountMultiColumn: the columns on the page', () => {
  let width;
  beforeEach(() => { width = 520; });
  const startsAt = (sections) => [...sections.querySelectorAll(`[${MC_START_ATTR}]`)].map((e) => [...e.classList].find((c) => c.startsWith('panel-')) || e.className);

  it('one column: no CSS columns at all (the layout as it was); two: the count + a forced break where column 2 starts', () => {
    const { sections } = buildFlow(document);
    width = 260;
    const mc = mountMultiColumn(sections, C, { widthOf: () => width });
    expect(sections.hasAttribute(MC_COLUMNS_ATTR)).toBe(false);
    expect(sections.querySelector(`[${MC_START_ATTR}]`)).toBeNull();
    width = 520;
    mc.refresh(true);
    expect(sections.getAttribute(MC_COLUMNS_ATTR)).toBe('2');
    expect(sections.style.getPropertyValue('--mc-columns')).toBe('2');
    // 20+300+300+300 | 20+100 is lopsided: group a splits, the columns come out about the same height
    expect(collectUnits(sections, C).length).toBe(6);
    expect(startsAt(sections)).toEqual(['panel-a3']);
    mc.destroy();
  });
  it('re-packs on a fold, NOT on a value change (typing, a slider) even when a card grows', () => {
    const { set, sections } = buildFlow(document);
    const mc = mountMultiColumn(sections, C, { widthOf: () => width });
    const before = startsAt(sections);
    // a value change: the field's value, a readout's text, a card that grew -- the plan stays
    document.getElementById('field').value = '42';
    sections.querySelector('.panel-a1 .panel-body').append('readout 42');
    set('.panel-a1', 900);
    mc.refresh();
    expect(startsAt(sections)).toEqual(before);
    // a fold: the heights are read again and the columns re-packed
    sections.querySelector('.panel-a2 > .panel-header').classList.add('collapsed');
    set('.panel-a2', 30);
    mc.refresh();
    expect(startsAt(sections)).not.toEqual(before);
    expect(startsAt(sections)).toEqual(['panel-a2']); // 20 + 900 | 30 + 300 + 20 + 100
    mc.destroy();
  });
  it('re-packs when a card is added or removed, and on a width change', () => {
    const { sections } = buildFlow(document);
    const mc = mountMultiColumn(sections, C, { widthOf: () => width });
    sections.querySelector('.panel-a3').remove();
    mc.refresh();
    expect(startsAt(sections)).toEqual(['panel-a2']); // 20 + 300 | 300 + 20 + 100
    width = 780;
    mc.refresh(true);
    expect(sections.getAttribute(MC_COLUMNS_ATTR)).toBe('3');
    mc.destroy();
  });
  it('a card being dragged: no re-pack until the drop; each column keeps starting at the same card', () => {
    const { sections } = buildFlow(document);
    const mc = mountMultiColumn(sections, C, { widthOf: () => width });
    expect(startsAt(sections)).toEqual(['panel-a3']);
    const a1 = sections.querySelector('.panel-a1'), a3 = sections.querySelector('.panel-a3');
    a1.classList.add('dragging');
    a1.parentElement.insertBefore(a1, null); // dragged past a3: column 2 still starts at a3, a1 joins it
    mc.refresh();
    expect(startsAt(sections)).toEqual(['panel-a3']);
    expect(mc.plan()).toEqual([0, 3]);
    a1.classList.remove('dragging');
    a1.parentElement.insertBefore(a1, sections.querySelector('.panel-a2'));
    // the column's own first card dragged: its start passes to the card after it (never travels with the dragged card)
    a3.classList.add('dragging');
    a3.parentElement.insertBefore(a3, a1);
    mc.refresh();
    expect(startsAt(sections)).toEqual(['sidebar-branch-head']); // B's heading followed a3
    expect(a3.hasAttribute(MC_START_ATTR)).toBe(false);
    a3.classList.remove('dragging');
    mc.refresh(); // the drop: re-packed in the new order
    expect(startsAt(sections)).toEqual(['panel-a2']); // A, a3, a1 | a2, B, b1
    mc.destroy();
  });
  it('enabled() false (a phone layout): one column whatever the width', () => {
    const { sections } = buildFlow(document);
    width = 1280;
    const mc = mountMultiColumn(sections, C, { widthOf: () => width, enabled: () => false });
    expect(sections.hasAttribute(MC_COLUMNS_ATTR)).toBe(false);
    expect(mc.columns()).toBe(1);
    mc.destroy();
  });
});

describe('the sidebar (initSidebarLayout)', () => {
  const stubMedia = (phone) => { window.matchMedia = vi.fn(() => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} })); };
  let box;
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    document.body.innerHTML = '<main class="cad-main-content"><aside class="cad-sidebar"><div class="cad-sidebar-sections"><div class="panel panel-x"></div><div class="panel panel-y"></div></div></aside><div id="resizer"></div></main>';
    // the module's synthetic 'resize' (it re-fits the 3D view) is swallowed (happy-dom leaves isTrusted unset: see
    // tests/sidebar-layout.test.js); every other event (the pointer) goes through
    const send = window.dispatchEvent.bind(window);
    vi.spyOn(window, 'dispatchEvent').mockImplementation((e) => (e.type === 'resize' ? true : send(e)));
    Object.defineProperty(window, 'innerWidth', { value: 1920, configurable: true });
    box = null; // null: the box is the width the splitter set
    const side = document.querySelector('.cad-sidebar');
    side.getBoundingClientRect = () => { const w = box ?? (parseFloat(document.documentElement.style.getPropertyValue('--cad-sidebar-width')) || 0); return { width: w, height: 600, top: 0, left: 0, right: w, bottom: 600 }; };
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const width = () => document.documentElement.style.getPropertyValue('--cad-sidebar-width');
  const cols = () => document.querySelector('.cad-sidebar-sections').getAttribute(MC_COLUMNS_ATTR);
  const pointer = (type, target, clientX) => target.dispatchEvent(new PointerEvent(type, { clientX, clientY: 300, pointerId: 1, pointerType: 'mouse', bubbles: true }));

  // flow off (Fred 2027-01-01, "make panel take the whole width"): the tabs show one panel at a time, so the sidebar is never
  // cut into columns -- measured on main d0109a39: a 520 px Full sidebar left the Features panel 225 px wide, the rest empty
  it('dragging the resizer still snaps to whole column widths, but the sidebar stays ONE column (the open panel fills it)', () => {
    stubMedia(false);
    initSidebarLayout();
    expect(width()).toBe(`${SIDEBAR_LAYOUT.defaultPx}px`);
    expect(cols()).toBeNull();
    const handle = document.getElementById('resizer');
    // the sidebar is on the RIGHT (Fred 2026-12-26): its handle is its left edge, at (window width - its width), and a drag
    // LEFT widens it
    const at = (w) => window.innerWidth - w;
    pointer('pointerdown', handle, at(260));
    pointer('pointermove', window, at(600)); // 600 px: room for 2 columns -- still one
    expect(width()).toBe('600px');
    expect(cols()).toBeNull();
    pointer('pointermove', window, at(1000));
    expect(cols()).toBeNull();
    pointer('pointermove', window, at(700));
    pointer('pointerup', window, at(700));
    expect(width()).toBe('780px'); // 700 is nearest 3 columns' width
    expect(cols()).toBeNull();
    expect(localStorage.getItem(SIDEBAR_LAYOUT.storageKey)).toBe('780'); // remembered per device, as the width always was
    pointer('pointerdown', handle, at(780));
    pointer('pointermove', window, at(300));
    pointer('pointerup', window, at(300));
    expect(width()).toBe('260px'); // folded back down to one
    expect(cols()).toBeNull();
  });
  it('the 3D view out of the layout (ESP 3D-preview mode): the sidebar\'s whole width, still one column (flow off) -- the user\'s width kept', () => {
    stubMedia(false);
    initSidebarLayout();
    box = 1280; // the 'view' hide: the sidebar takes the grid's one track
    sidebarColumns().refresh(true);
    expect(cols()).toBeNull(); // (was 4: flow off, 2027-01-01)
    expect(width()).toBe('260px'); // the user's choice, back when the view returns
    box = null;
    sidebarColumns().refresh(true);
    expect(cols()).toBeNull();
  });
  it('a phone layout stays one column, even with a wide saved width or a full-width sidebar', () => {
    stubMedia(true);
    localStorage.setItem(SIDEBAR_LAYOUT.storageKey, '1040');
    box = 1280;
    initSidebarLayout();
    expect(cols()).toBeNull();
    sidebarColumns().refresh(true);
    expect(cols()).toBeNull();
  });
});
