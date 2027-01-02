/**
 * "SHOW ALL" KEEPS THE USER ON THE SAME ROW (one-more-toggle, Fred 2027-01-01 option A): the Easy foot's "Show all" switches the
 * app to Full, which adds rows above the one the user was looking at; main/row-anchor.js notes the first row showing under the
 * sticky tabs and its distance from the scroller's top, then scrolls it back to that distance (now and over the next frames,
 * while the sheet's width follows). rowHome(el) says where a row lives (its section, tab, brick block, card group) -- the map a
 * settings search will jump by. Layout is stubbed (jsdom lays nothing out): each element's box is given.
 */
import { describe, it, expect, vi } from 'vitest';
import { rowAnchor, restoreRowAnchor, rowHome } from '../bspline-frame-builder/b-spline-gen/html/main/row-anchor.js';

/** A sidebar: a scroller (top 100, 600 tall) with the sticky tabs (#easyView, bottom 160) and one panel of three rows. */
function page() {
  document.body.innerHTML = `<aside class="cad-sidebar" style="overflow-y:auto"><div id="easyView"></div>
    <div class="cad-sidebar-sections"><div class="panel panel-layers"><div class="panel-body">
      <div class="row"><input id="a" type="range"></div><div class="row"><input id="b" type="range"></div><div class="row"><input id="c" type="range"></div>
    </div></div></div></aside>`;
  const side = document.querySelector('.cad-sidebar');
  Object.defineProperty(side, 'scrollHeight', { configurable: true, value: 2000 });
  Object.defineProperty(side, 'clientHeight', { configurable: true, value: 600 });
  const box = (el, top, h) => {
    el.getBoundingClientRect = () => ({ top: top(), bottom: top() + h, left: 0, right: 300, width: 300, height: h });
    el.getClientRects = () => [el.getBoundingClientRect()];
  };
  const tops = { a: 120, b: 200, c: 280 }; // a sits under the sticky tabs: the user sees b first
  box(side, () => 100, 600);
  box(document.getElementById('easyView'), () => 100, 60);
  for (const p of side.querySelectorAll('.panel, .panel-body, .cad-sidebar-sections')) box(p, () => 100, 2000);
  for (const id of Object.keys(tops)) box(document.getElementById(id), () => tops[id] - side.scrollTop, 30);
  return { side, tops };
}

describe('rowAnchor / restoreRowAnchor', () => {
  it('notes the first row showing under the sticky tabs and its offset from the scroller\'s top', () => {
    const { side } = page();
    const a = rowAnchor(document.getElementById('c'));
    expect(a.scroller).toBe(side);
    expect(a.el.id).toBe('b');
    expect(a.offset).toBe(100); // 200 - 100
  });
  it('after rows are added above it (Full), scrolls so the row sits at the same distance again -- now and on the next two frames', () => {
    const { side, tops } = page();
    const a = rowAnchor(side);
    tops.b += 240; // Full: 240 px of rows appear above b
    const frames = [];
    restoreRowAnchor(a, (f) => frames.push(f));
    expect(side.scrollTop).toBe(240);
    expect(document.getElementById('b').getBoundingClientRect().top - 100).toBe(100);
    tops.b += 30; // the sheet's width follows a frame late: 30 px more
    frames.shift()();
    expect(side.scrollTop).toBe(270);
    frames.shift()();
    expect(side.scrollTop).toBe(270);
  });
  it('a row that left the page: nothing moves', () => {
    const { side } = page();
    const a = rowAnchor(side);
    a.el.remove();
    restoreRowAnchor(a, (f) => f());
    expect(side.scrollTop).toBe(0);
    expect(() => restoreRowAnchor(null)).not.toThrow();
  });
});

describe('rowHome: where a row lives (read from the page, no second table)', () => {
  it('a sidebar row: its section key and that section\'s tab; a brick row: its block and its card group', () => {
    document.body.innerHTML = `<aside class="cad-sidebar"><div class="cad-sidebar-sections"><div class="panel panel-layers"><div class="panel-body">
      <div data-card-group="frame_bricks"><div class="brick-sec" data-brick-tab="frame" data-brick-section="bricks"><div id="brickFrameOrnamentsRow"><button id="x"></button></div></div></div>
    </div></div></div></aside>`;
    const h = rowHome(document.getElementById('x'));
    expect(h).toEqual({ section: 'panel-layers', tab: 'layers', brickTab: 'frame', brickSection: 'bricks', cardGroup: 'frame_bricks' });
  });
});
