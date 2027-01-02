/**
 * advisor turn 203 (Fred's rule): the frame template picker is an ICON dropdown -- icons drawn by the frame
 * engine from each template's own outline (editor/frame-template-icon.js), icons only in the list, the name
 * as the tooltip (main/icon-select.js over the <select>, which stays the source of truth).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { templateIconSvg } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-template-icon.js';
import { mountIconSelect, refreshIconSelect, mountIconGrid, PICKER_TILE } from '../bspline-frame-builder/b-spline-gen/html/main/icon-select.js';

const offered = FRAME_DEFS.templates.filter((t) => !t.hidden);

describe('templateIconSvg (engine-drawn)', () => {
  it('every offered template gets an icon: one even-odd path from its own outline', () => {
    for (const t of offered) {
      const svg = templateIconSvg(FRAME_DEFS, t.id);
      expect(svg, t.id).toMatch(/^<svg[^>]*viewBox="0 0 7 9"/);
      expect(svg, t.id).toMatch(/<path d="M [^"]+" fill="#b07a4a" fill-rule="evenodd"/);
    }
  });
  it('different templates draw different icons; none/unknown = no icon', () => {
    const paths = new Set(offered.map((t) => templateIconSvg(FRAME_DEFS, t.id)));
    expect(paths.size).toBe(offered.length);
    expect(templateIconSvg(FRAME_DEFS, '')).toBe(null);
    expect(templateIconSvg(FRAME_DEFS, 'no_such_template')).toBe(null);
  });
});

describe('mountIconSelect over a <select>', () => {
  let root, sel, changes;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
    sel = document.createElement('select');
    for (const [v, t] of [['', 'None'], ['template_1', '1. Hourglass'], ['template_2', '2. Something']]) {
      const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o);
    }
    root.appendChild(sel);
    changes = vi.fn();
    sel.addEventListener('change', changes);
    mountIconSelect(sel, { iconFor: (v) => (v ? `<svg data-icon="${v}"></svg>` : null), label: 'Frame template' });
  });
  afterEach(() => root.remove());
  const button = () => root.querySelector('.icon-select-button');
  const options = () => [...root.querySelectorAll('.icon-select-option')];

  it('the select is hidden but kept; the button shows the current option', () => {
    expect(sel.style.display).toBe('none');
    expect(button().textContent).toContain('None');
    sel.value = 'template_1';
    refreshIconSelect(sel);
    expect(button().querySelector('[data-icon="template_1"]')).not.toBeNull();
    expect(button().title).toBe('Frame template: 1. Hourglass');
  });
  it('the list: one button per option, icon only, the NAME as tooltip', () => {
    button().click();
    expect(options().map((b) => b.title)).toEqual(['None', '1. Hourglass', '2. Something']);
    const t1 = options()[1];
    expect(t1.querySelector('[data-icon="template_1"]')).not.toBeNull();
    expect(t1.textContent.trim()).toBe(''); // no visible name text, only the icon
  });
  it('turn 207: the open grid is FIXED under its button (an overflow:hidden parent -- the sidebar -- clipped it); a scroll closes it', () => {
    const btn = button();
    btn.getBoundingClientRect = () => ({ left: 30, right: 70, top: 100, bottom: 140, width: 40, height: 40, x: 30, y: 100 });
    btn.click();
    const grid = root.querySelector('.icon-select-grid');
    expect(grid.style.position).toBe('fixed');
    expect(grid.style.top).toBe('140px');
    expect(grid.style.left).toBe('30px');
    window.dispatchEvent(new Event('scroll'));
    expect(grid.style.display).toBe('none');
  });
  it('a chip low in the window opens its grid ABOVE it when it does not fit below (the + Add feature chip, 2026-12-26)', () => {
    const btn = button();
    const vh = window.innerHeight; // jsdom 768
    btn.getBoundingClientRect = () => ({ left: 30, right: 70, top: vh - 64, bottom: vh - 36, width: 40, height: 28, x: 30, y: vh - 64 });
    const grid = root.querySelector('.icon-select-grid');
    grid.getBoundingClientRect = () => ({ left: 30, right: 387, top: 0, bottom: 120, width: 357, height: 120, x: 30, y: 0 });
    btn.click();
    expect(grid.style.top).toBe(`${vh - 64 - 120}px`);
    expect(parseFloat(grid.style.top) + 120).toBeLessThanOrEqual(vh);
    expect(grid.style.maxHeight).toBe(`${vh - 64 - 8}px`);
  });
  it('a grid that fits below still opens under its chip', () => {
    const btn = button();
    btn.getBoundingClientRect = () => ({ left: 30, right: 70, top: 100, bottom: 140, width: 40, height: 40, x: 30, y: 100 });
    const grid = root.querySelector('.icon-select-grid');
    grid.getBoundingClientRect = () => ({ left: 30, right: 387, top: 0, bottom: 120, width: 357, height: 120, x: 30, y: 0 });
    btn.click();
    expect(grid.style.top).toBe('140px');
  });
  it('a pick sets the select and fires its own change, exactly once', () => {
    button().click();
    options()[2].click();
    expect(sel.value).toBe('template_2');
    expect(changes).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.icon-select-grid').style.display).toBe('none');
    button().click();
    options()[2].click(); // the same value again: no change
    expect(changes).toHaveBeenCalledTimes(1);
  });
});

describe('turn 207: a select inside a .cad-nested-input (the sidebar) mounts its dropdown AFTER that box', () => {
  it('the 24px overflow-hidden box would clip the 40px button: the wrap is its next sibling and the box hides', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="cad-nested-input" style="margin-bottom:12px"><select><option value="a">A</option></select></div>';
    document.body.appendChild(root);
    const host = root.querySelector('.cad-nested-input');
    const wrap = mountIconSelect(root.querySelector('select'), { iconFor: () => null, label: 'X' });
    expect(host.nextElementSibling).toBe(wrap);
    expect(host.contains(wrap)).toBe(false);
    expect(host.style.display).toBe('none');
    expect(wrap.style.marginBottom).toBe('12px');
    root.remove();
  });
});

// Redesign phase 1 (Fred): the sidebar Brick rows reuse THIS picker with three declared options.
describe('mountIconSelect options: optionId, pickSame, tilePx / columns', () => {
  const make = (opts) => {
    document.body.innerHTML = '<select id="s"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select>';
    const sel = document.getElementById('s');
    const picks = [];
    sel.addEventListener('change', () => picks.push(sel.value));
    const wrap = mountIconSelect(sel, { iconFor: () => '<svg></svg>', label: 'L', ...opts });
    return { sel, picks, wrap, grid: wrap.querySelector('.icon-select-grid'), button: wrap.querySelector('.icon-select-button') };
  };
  it('optionId: the grid is built at mount, its items carry the ids, and stay the same elements across opens', () => {
    const { grid, button } = make({ optionId: (v) => 'opt_' + v });
    expect([...grid.children].map((b) => b.id)).toEqual(['opt_a', 'opt_b', 'opt_c']);
    const first = document.getElementById('opt_b');
    button.click(); button.click();
    expect(document.getElementById('opt_b')).toBe(first); // kept, so state set on it by id survives
  });
  it('pickSame: picking the current option still dispatches change (without it, it does not)', () => {
    const a = make({ optionId: (v) => 'opt_' + v, pickSame: true });
    document.getElementById('opt_a').click();
    expect(a.picks).toEqual(['a']);
    const b = make({ optionId: (v) => 'opt_' + v });
    document.getElementById('opt_a').click();
    expect(b.picks).toEqual([]);
  });
  it('tilePx / columns { phone, desktop }: the grid takes the declared size and the column count for the viewport', () => {
    const { grid, button } = make({ tilePx: 80, columns: { phone: 3, desktop: 4 } });
    window.innerWidth = 390; button.click();
    expect(grid.style.gridTemplateColumns).toBe('repeat(3, 80px)');
    expect(parseFloat(grid.children[0].style.width)).toBe(80);
    button.click(); window.innerWidth = 1280; button.click();
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, 80px)');
  });
});

// Fred (the editor's Brick tabs on a phone): the SAME picker over a container of existing option buttons -- the renderers
// keep their buttons (ids, handlers, the sync code's active state); mountIconGrid turns the container into the grid.
describe('mountIconGrid: the picker over existing option buttons', () => {
  const setup = () => {
    document.body.innerHTML = '<div id="row"><div id="list">'
      + '<button id="opt_a" title="Alpha" aria-label="Alpha"><svg width="30" height="30"></svg></button>'
      + '<button id="opt_b" class="active" title="Beta" aria-label="Beta"><svg width="30" height="30"></svg></button>'
      + '<button id="opt_c" title="Gamma" aria-label="Gamma">C</button></div></div>';
    const picks = [];
    for (const id of ['opt_a', 'opt_b', 'opt_c']) document.getElementById(id).addEventListener('click', () => picks.push(id));
    const wrap = mountIconGrid(document.getElementById('list'), { label: 'Thing' });
    return { picks, wrap, grid: document.getElementById('list'), chip: wrap.querySelector('.icon-select-button'), name: wrap.querySelector('.icon-select-name') };
  };
  it('one chip showing the ACTIVE option (its icon) and its name; the options are the closed grid, kept with their ids', () => {
    const { wrap, grid, chip, name } = setup();
    expect(grid.parentElement).toBe(wrap);
    expect(chip.querySelector('svg')).not.toBeNull();
    expect(name.textContent).toBe('Beta');
    expect(chip.title).toBe('Thing: Beta');
    expect(grid.style.display).toBe('none');
    expect(parseFloat(document.getElementById('opt_a').style.width)).toBe(PICKER_TILE.tilePx);
  });
  it('the chip opens the grid; a pick runs the option\'s own handler and closes it', () => {
    const { picks, grid, chip } = setup();
    chip.click();
    expect(grid.style.display).toBe('grid');
    document.getElementById('opt_c').click();
    expect(picks).toEqual(['opt_c']);
    expect(grid.style.display).toBe('none');
  });
  it('the chip follows the active option when the panel\'s sync moves it', async () => {
    const { name } = setup();
    document.getElementById('opt_b').classList.remove('active');
    document.getElementById('opt_c').classList.add('active');
    await new Promise((r) => setTimeout(r, 0));
    expect(name.textContent).toBe('Gamma');
  });

  // the convergence (advisor 2026-10-14): main's hand-rolled popovers folded in -- their ids and behaviours, declared here
  it('ids: the wrap, chip and name take the declared ids of a picker', () => {
    document.body.innerHTML = '<div id="row"><div id="list2"><button id="o1" title="One" class="active">1</button></div></div>';
    mountIconGrid(document.getElementById('list2'), { label: 'X', ids: { wrap: 'xWrap', chip: 'xChip', name: 'xName' } });
    expect(document.getElementById('xWrap').classList.contains('icon-grid-picker')).toBe(true);
    expect(document.getElementById('xChip').classList.contains('icon-select-button')).toBe(true);
    expect(document.getElementById('xName').textContent).toBe('One');
  });
  it('a pick shows on the chip AT ONCE (no observer tick) and closes the grid; the name opens the grid too', () => {
    const { grid, chip, name } = setup();
    name.click();
    expect(grid.style.display).not.toBe('none');
    const c = document.getElementById('opt_c'); // B is active: picking C must show on the chip in the same tick
    c.addEventListener('click', () => { for (const o of grid.querySelectorAll('button')) o.classList.toggle('active', o === c); });
    c.click();
    expect(name.textContent).toBe('Gamma');
    expect(chip.title).toBe('Thing: Gamma');
    expect(grid.style.display).toBe('none');
  });
  it('preferActive: with two options active, the chip shows the preferred one (a saved pattern over its bond)', () => {
    document.body.innerHTML = '<div id="row"><div id="list3"><button id="bond" title="Bond" class="active">b</button>'
      + '<button id="mine" title="Mine" class="active user">m</button></div></div>';
    mountIconGrid(document.getElementById('list3'), { label: 'P', preferActive: '.user', ids: { name: 'pName' } });
    expect(document.getElementById('pName').textContent).toBe('Mine');
  });
  it('nameOf: a picker declares the name its chip shows (default: the aria-label)', () => {
    document.body.innerHTML = '<div id="row"><div id="list4"><button class="active" aria-label="Arch · fits this frame" data-name="Arch">a</button></div></div>';
    mountIconGrid(document.getElementById('list4'), { label: 'F', nameOf: (o) => o.dataset.name, ids: { name: 'fName' } });
    expect(document.getElementById('fName').textContent).toBe('Arch');
  });
});

// Fred's iPad bug (2026-12-26, Chrome = WebKit, portrait 820 px): the settings sheet under the 3D view is a SCROLLER and
// WebKit clips a fixed grid to it. The frame shape grid opened above its chip by the WINDOW's room, so its top row sat
// behind the 3D view, untappable. Measured on main (headless Chrome, 820x1041, chip at 656): the sheet's visible box
// = 361..1041, the 6-row grid = 146..656 -- 215 px of it above the sheet. The grid now fits the scroller's visible box.
describe('a picker inside a scrolling sheet keeps its grid inside the sheet\'s visible box', () => {
  const SHEET = { left: 0, right: 820, top: 361, bottom: 1041 }; // the iPad's settings sheet, measured
  const CHIP = { left: 42, right: 82, top: 656, bottom: 696 };    // the frame shape chip in Fred's shot
  const GRID_H = 508, GRID_W = 342;                               // 23 tiles, 4 x 80 px columns, measured
  let vh, vw;
  beforeEach(() => { vh = window.innerHeight; vw = window.innerWidth; window.innerHeight = 1041; window.innerWidth = 820; });
  afterEach(() => { window.innerHeight = vh; window.innerWidth = vw; document.body.innerHTML = ''; });
  const rect = (o) => ({ ...o, width: o.right - o.left, height: o.bottom - o.top, x: o.left, y: o.top });
  /** the sheet (overflow-y:auto, the iPad's measured box) holding a panel with the picker */
  const sheet = (inner) => {
    document.body.innerHTML = `<aside id="sheet" style="overflow-y:auto"><div class="panel">${inner}</div></aside>`;
    const el = document.getElementById('sheet');
    el.getBoundingClientRect = () => rect(SHEET);
    return el;
  };
  /** the grid's box as the browser lays it: GRID_H tall, capped by its max-height, at its style top / left */
  const layGrid = (grid) => {
    grid.getBoundingClientRect = () => {
      const h = Math.min(GRID_H, parseFloat(grid.style.maxHeight) || Infinity);
      const top = parseFloat(grid.style.top) || 0, left = parseFloat(grid.style.left) || 0;
      return rect({ left, right: left + GRID_W, top, bottom: top + h });
    };
  };
  const expectInside = (grid) => {
    const g = grid.getBoundingClientRect();
    expect(g.top).toBeGreaterThanOrEqual(SHEET.top);
    expect(g.bottom).toBeLessThanOrEqual(SHEET.bottom);
    expect(g.left).toBeGreaterThanOrEqual(SHEET.left);
    expect(g.right).toBeLessThanOrEqual(SHEET.right);
  };

  it('mountIconSelect (the frame shape picker): the grid stays inside the sheet, a long list scrolls inside it', () => {
    sheet('<select id="tpl"><option value="a">A</option><option value="b">B</option></select>');
    const wrap = mountIconSelect(document.getElementById('tpl'), { iconFor: () => '<svg></svg>', label: 'Frame template' });
    const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
    chip.getBoundingClientRect = () => rect(CHIP);
    layGrid(grid);
    chip.click();
    expectInside(grid);
    expect(grid.style.overflowY).toBe('auto');
  });
  it('mountIconGrid: the same placement, inside the sheet', () => {
    sheet('<div id="list"><button class="active" title="One">1</button><button title="Two">2</button></div>');
    const grid = document.getElementById('list');
    const wrap = mountIconGrid(grid, { label: 'Thing' });
    const chip = wrap.querySelector('.icon-select-button');
    chip.getBoundingClientRect = () => rect(CHIP);
    layGrid(grid);
    chip.click();
    expectInside(grid);
  });
  it('a chip low in the sheet opens ABOVE it with the room measured from the sheet\'s top, not the window\'s', () => {
    sheet('<select id="tpl"><option value="a">A</option></select>');
    const wrap = mountIconSelect(document.getElementById('tpl'), { iconFor: () => '<svg></svg>', label: 'Frame template' });
    const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
    chip.getBoundingClientRect = () => rect({ left: 42, right: 82, top: 900, bottom: 940 }); // room above in the sheet: 531
    layGrid(grid);
    chip.click();
    expect(grid.style.maxHeight).toBe(`${900 - SHEET.top - 8}px`);
    expect(grid.style.top).toBe(`${900 - GRID_H}px`);
    expectInside(grid);
  });
  it('a non-scrolling overflow:hidden box (the sidebar\'s .cad-nested-input, turn 207) does not shrink the grid\'s room', () => {
    document.body.innerHTML = '<div id="clip" style="overflow:hidden"><select id="tpl"><option value="a">A</option></select></div>';
    document.getElementById('clip').getBoundingClientRect = () => rect({ left: 0, right: 820, top: 600, bottom: 700 });
    const wrap = mountIconSelect(document.getElementById('tpl'), { iconFor: () => '<svg></svg>', label: 'X' });
    const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
    chip.getBoundingClientRect = () => rect({ left: 42, right: 82, top: 100, bottom: 140 });
    layGrid(grid);
    chip.click();
    expect(grid.style.top).toBe('140px');
    expect(grid.style.maxHeight).toBe(`${1041 - 140 - 8}px`);
  });
});

// Fred's iPad bug (2026-12-26, landscape 1180x682, Chrome = WebKit): "the pickers in brick are almost all clipped by the UI".
// The sidebar is a 260 px SCROLLER (x0 y53 w260 h629, his diagnostics); every Brick card picker's grid is 4 x 80 px tiles,
// 357 px wide, and WebKit clips a position:fixed grid to its scrolling ancestor -- the right-hand columns were cut at x 260.
// In the editor's short panel (a 221 px scroller) the grid opened under a chip low in the window and ran past its bottom.
// Measured headless on batch-1226l: Brick frame preset grid 39..396 x 387..674 vs the sidebar's 0..260; the editor's
// pattern grid 819..1176 x 591..711 in a 682 px window. The grid now opens in the TOP LAYER (the Popover API), where no
// ancestor clips it, placed inside the window.
describe('a picker in a scroller narrower / shorter than its grid opens in the top layer, inside the window (Fred\'s iPad)', () => {
  const WIN = { w: 1180, h: 682 };
  const SIDEBAR = { left: 0, right: 260, top: 53, bottom: 682 };    // .cad-sidebar, Fred's diagnostics
  const CHIP = { left: 39, right: 79, top: 347, bottom: 387 };       // brickFramePresetTrigger in the Brick frame card
  const GRID_W = 357, ROW = 84;                                      // 4 x 80 px columns + gaps + padding + scrollbar, measured
  let vh, vw, saved;
  const rect = (o) => ({ ...o, width: o.right - o.left, height: o.bottom - o.top, x: o.left, y: o.top });
  const proto = HTMLElement.prototype;
  // the browser's Popover API as it behaves: needs the popover attribute and a connected element; :popover-open matches
  // while shown. happy-dom has none, so it is installed here (and taken away after)
  beforeEach(() => {
    vh = window.innerHeight; vw = window.innerWidth; window.innerHeight = WIN.h; window.innerWidth = WIN.w;
    saved = { show: proto.showPopover, hide: proto.hidePopover, matches: Element.prototype.matches };
    proto.showPopover = function () {
      if (!this.hasAttribute('popover') || !this.isConnected || this.__popoverOpen) throw new DOMException('not a closed popover', 'InvalidStateError');
      this.__popoverOpen = true;
    };
    proto.hidePopover = function () { if (!this.__popoverOpen) throw new DOMException('not open', 'InvalidStateError'); this.__popoverOpen = false; };
    Element.prototype.matches = function (sel) { return sel === ':popover-open' ? !!this.__popoverOpen : saved.matches.call(this, sel); };
  });
  afterEach(() => {
    window.innerHeight = vh; window.innerWidth = vw; document.body.innerHTML = '';
    if (saved.show) proto.showPopover = saved.show; else delete proto.showPopover;
    if (saved.hide) proto.hidePopover = saved.hide; else delete proto.hidePopover;
    Element.prototype.matches = saved.matches;
  });
  /** the sidebar scroller (overflow-y:auto, Fred's box) holding a Brick card with the picker */
  const sidebar = (inner, box = SIDEBAR) => {
    document.body.innerHTML = `<aside class="cad-sidebar" id="side" style="overflow-y:auto"><div class="layer-card">${inner}</div></aside>`;
    document.getElementById('side').getBoundingClientRect = () => rect(box);
  };
  /** the grid's box as the browser lays it: `rows` rows of ROW px, capped by its max-height, at its style top / left */
  const layGrid = (grid, rows) => {
    grid.getBoundingClientRect = () => {
      const h = Math.min(rows * ROW + 10, parseFloat(grid.style.maxHeight) || Infinity);
      const top = parseFloat(grid.style.top) || 0, left = parseFloat(grid.style.left) || 0;
      return rect({ left, right: left + GRID_W, top, bottom: top + h });
    };
  };
  /** what can be SEEN of the grid: the window, cut (WebKit) to every scrolling ancestor -- unless it is in the top layer */
  const seen = (grid) => {
    const g = grid.getBoundingClientRect();
    const b = { left: Math.max(0, g.left), top: Math.max(0, g.top), right: Math.min(WIN.w, g.right), bottom: Math.min(WIN.h, g.bottom) };
    if (!grid.matches(':popover-open')) {
      for (let e = grid.parentElement; e && e !== document.documentElement; e = e.parentElement) {
        if (!/(auto|scroll)/.test(e.style.overflowY || '')) continue;
        const r = e.getBoundingClientRect();
        b.left = Math.max(b.left, r.left); b.top = Math.max(b.top, r.top); b.right = Math.min(b.right, r.right); b.bottom = Math.min(b.bottom, r.bottom);
      }
    }
    return { g, b };
  };
  const expectWhollySeen = (grid) => {
    const { g, b } = seen(grid);
    expect([b.left, b.top, b.right, b.bottom]).toEqual([g.left, g.top, g.right, g.bottom]); // nothing of it cut
    expect(g.left).toBeGreaterThanOrEqual(0); expect(g.top).toBeGreaterThanOrEqual(0);
    expect(g.right).toBeLessThanOrEqual(WIN.w); expect(g.bottom).toBeLessThanOrEqual(WIN.h);
  };
  const presets = (n) => Array.from({ length: n }, (_, i) => `<button id="brickFramePreset_p${i}" class="${i ? '' : 'active'}" title="Preset ${i}"><svg></svg></button>`).join('');

  it('mountIconGrid (the Brick frame preset picker, 46 presets): the grid is in the top layer, wholly seen; closing takes it out', () => {
    sidebar(`<div id="brickFramePresetGrid">${presets(46)}</div>`);
    const grid = document.getElementById('brickFramePresetGrid');
    const wrap = mountIconGrid(grid, { label: 'Brick frame preset', ids: { chip: 'brickFramePresetTrigger' } });
    const chip = wrap.querySelector('.icon-select-button');
    chip.getBoundingClientRect = () => rect(CHIP);
    layGrid(grid, 12);
    chip.click();
    expect(grid.matches(':popover-open')).toBe(true);
    expect(grid.getAttribute('popover')).toBe('manual'); // closed by the picker's own listeners, not the browser's light dismiss
    expect([grid.style.right, grid.style.bottom, grid.style.margin]).toEqual(['auto', 'auto', '0px']); // placed by top / left, not centred
    expectWhollySeen(grid);
    chip.click(); // the chip again closes it
    expect(grid.style.display).toBe('none');
    expect(grid.matches(':popover-open')).toBe(false);
  });
  it('mountIconSelect (a select\'s picker in the same card): the same top layer, wholly seen; a pick closes it', () => {
    sidebar('<select id="sel">' + Array.from({ length: 27 }, (_, i) => `<option value="v${i}">V${i}</option>`).join('') + '</select>');
    const wrap = mountIconSelect(document.getElementById('sel'), { iconFor: () => '<svg></svg>', label: 'Wall pattern' });
    const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
    chip.getBoundingClientRect = () => rect(CHIP);
    layGrid(grid, 7);
    chip.click();
    expect(grid.matches(':popover-open')).toBe(true);
    expectWhollySeen(grid);
    grid.querySelector('[data-value="v3"]').click();
    expect(document.getElementById('sel').value).toBe('v3');
    expect(grid.matches(':popover-open')).toBe(false);
  });
  it('the editor\'s short panel (a 221 px scroller): a chip low in the window opens above it by the WINDOW\'s room, not past the bottom', () => {
    sidebar(`<div id="brickPatternGrid">${presets(27)}</div>`, { left: 911, right: 1180, top: 461, bottom: 682 });
    const grid = document.getElementById('brickPatternGrid');
    const wrap = mountIconGrid(grid, { label: 'Wall pattern' });
    const chip = wrap.querySelector('.icon-select-button');
    chip.getBoundingClientRect = () => rect({ left: 950, right: 990, top: 551, bottom: 591 }); // measured, 1180x682
    layGrid(grid, 7);
    chip.click();
    expect(grid.style.maxHeight).toBe(`${551 - 8}px`); // the room above the chip in the window
    expect(grid.getBoundingClientRect().height).toBeGreaterThanOrEqual(5 * ROW); // rows to pick from, not a sliver
    expectWhollySeen(grid);
  });
  // the batch's layout FAIL (desktop 1400x900, the editor's Brick frame Ornaments chip at y 683): the Bands grid opened
  // above it, 8..683, its 8th row cut across by the grid's own bottom edge -- half a row shown. A scrolling grid now ends
  // at the bottom of its last whole row
  it('a grid taller than its room scrolls and ends at a whole row: no option is cut across by its bottom edge', () => {
    window.innerWidth = 1400; window.innerHeight = 900;
    sidebar(`<div id="brickOrnGrid">${presets(46)}</div>`, { left: 1131, right: 1400, top: 360, bottom: 900 });
    const grid = document.getElementById('brickOrnGrid');
    grid.style.boxSizing = 'border-box'; // styles/base.css: every box is border-box (layGrid lays max-height as the border box)
    const wrap = mountIconGrid(grid, { label: 'Ornaments' });
    const chip = wrap.querySelector('.icon-select-button');
    chip.getBoundingClientRect = () => rect({ left: 1170, right: 1250, top: 683, bottom: 723 }); // measured, 1400x900
    layGrid(grid, 12);
    // the tiles as the browser lays them: 4 columns of 80 px + 4 px gaps, inside the 1 px border + 4 px padding, scrolled
    [...grid.children].forEach((t, i) => {
      t.getBoundingClientRect = () => {
        const g = grid.getBoundingClientRect(), top = g.top + 5 + Math.floor(i / 4) * ROW - grid.scrollTop, left = g.left + 5 + (i % 4) * ROW;
        return rect({ left, right: left + 80, top, bottom: top + 80 });
      };
    });
    chip.click();
    const g = grid.getBoundingClientRect(), inner = g.bottom - 5; // the content box's bottom (padding + border under it)
    const cut = [...grid.children].map((t) => t.getBoundingClientRect()).filter((b) => b.top < inner && b.bottom > inner);
    expect(cut).toEqual([]);
    expect(g.bottom).toBe(683); // still above its chip, touching it
    expect(g.top).toBeGreaterThanOrEqual(8);
    expect(g.height).toBeGreaterThan(683 - 8 - ROW); // at most one row shorter than the room
    expect(grid.matches(':popover-open')).toBe(true); // in the top layer, inside the 1400 px window
    expect(g.right).toBeLessThanOrEqual(1400);
  });
  it('without the Popover API the grid stays a fixed box placed inside the scroller (as before)', () => {
    delete proto.showPopover;
    sidebar('<select id="sel"><option value="a">A</option></select>', { left: 0, right: 820, top: 361, bottom: 1041 });
    window.innerHeight = 1041; window.innerWidth = 820;
    const wrap = mountIconSelect(document.getElementById('sel'), { iconFor: () => '<svg></svg>', label: 'X' });
    const chip = wrap.querySelector('.icon-select-button'), grid = wrap.querySelector('.icon-select-grid');
    chip.getBoundingClientRect = () => rect({ left: 42, right: 82, top: 900, bottom: 940 });
    layGrid(grid, 6);
    chip.click();
    expect(grid.hasAttribute('popover')).toBe(false);
    expect(grid.style.maxHeight).toBe(`${900 - 361 - 8}px`);
  });
});
