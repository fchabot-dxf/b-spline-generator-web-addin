/**
 * main/multi-column.js -- ONE reusable column layout for a side panel (owner 2026-12-21: "on a computer the sidebar can have
 * several columns, and the bar you drag sets how many"). The main sidebar uses it (main/sidebar-layout.js SIDEBAR_COLUMNS);
 * the 2D editor's right column is meant to reuse it with the editor redesign.
 *
 * A layout is DECLARED (a spec, see SIDEBAR_COLUMNS for the fields); this module is its one mechanism:
 *   - WIDTH -> COLUMNS: each column is about `columnPx` wide, 1 to `maxColumns` (columnCountFor). Dragging the panel's
 *     resizer wider adds a column as soon as there is room for it; narrower folds them back down to 1.
 *   - THE RESIZER SNAP (one place: `snap` in the spec): on release the width settles on exactly 1, 2, 3 or 4 columns (the
 *     nearest that fits), so a column is never half empty; `snap: false` = free drag. columnSnaps / settleWidth feed the
 *     shared editor/splitter.js (its `snaps` and `settle`), no second drag loop.
 *   - PACKING (packColumns): the panel's flow is cut into its "units" (a card, a group's heading) and the columns are the
 *     browser's CSS columns with a forced break where a column starts (`[data-mc-start]`, styles/layout-app.css). Cards
 *     always keep their order; the tallest column is as short as possible; a group (its heading + its cards) stays whole
 *     in one column when that costs at most `groupSlack` (a fraction) of extra height or the columns still fit the panel's
 *     height without scrolling (no room wasted), else it continues at the top of the next column (owner: following the
 *     groups is preferable, not essential; saving space can win). A heading never ends a column (`heads` keep with their
 *     next card).
 *   - WHEN IT RE-PACKS (mountMultiColumn): on a fold / unfold, a width change and a card added or removed -- never on a
 *     value change: the units' signature (which cards, in which order, how folded) must change, so typing in a field or
 *     dragging a slider inside a card never moves a column. While a `busy` element is in the panel (a card being dragged)
 *     nothing is re-packed: each column keeps starting at the same card (the dragged card's own start passes to the card
 *     after it), so only the dragged card moves under the pointer; the re-pack waits for the drop.
 * Nothing here is saved with a board: layout only.
 */

/** Pure: how many columns a panel `widthPx` wide holds (1..maxColumns): one more as soon as it has room for it. */
export function columnCountFor(widthPx, { columnPx, maxColumns }) {
  const n = Math.floor((Number(widthPx) + 0.5) / columnPx); // + 0.5: a box measured at 519.99 for 2 x 260 is 2 columns
  return Math.max(1, Math.min(maxColumns, Number.isFinite(n) ? n : 1));
}

/** Pure: the widths the resizer snaps to -- exactly 1, 2, ... columns, every one that fits under `maxPx` (1 always). */
export function columnSnaps(maxPx, { columnPx, maxColumns }) {
  const fit = Math.max(1, Math.min(maxColumns, Math.floor((maxPx + 0.5) / columnPx)));
  return Array.from({ length: fit }, (_, i) => ({ name: `columns${i + 1}`, px: (i + 1) * columnPx }));
}

/** Pure: THE snap -- the width a release (and a load, a window resize) settles on: the nearest whole column count that fits,
 *  or `px` itself when the spec's `snap` is off (free drag). */
export function settleWidth(px, maxPx, spec) {
  if (!spec.snap) return px;
  let best = null;
  for (const s of columnSnaps(maxPx, spec)) if (!best || Math.abs(s.px - px) < Math.abs(best.px - px)) best = s;
  return best.px;
}

/**
 * Pure: where each column starts. `units`: the flow in order, each { h: its height, group: its group key (or null),
 * keepWithNext: true for a heading }. Returns the indexes where a column starts (always [0, ...], at most `columns` of
 * them). The rule: the tallest column as short as possible (H*); among the cuts whose tallest column is at most
 * H* x (1 + groupSlack) -- or at most `roomPx`, the height the panel shows without scrolling, when that is more (a column
 * that still fits on screen wastes no room) -- the fewest cuts inside a group; then the shortest tallest column; every
 * column used when the flow has the units for it.
 */
export function packColumns(units, columns, { groupSlack = 0, roomPx = 0 } = {}) {
  const n = units.length;
  if (n === 0) return [];
  const sum = [0];
  for (const u of units) sum.push(sum[sum.length - 1] + Math.max(0, Number(u.h) || 0));
  const seg = (a, b) => sum[b] - sum[a]; // units a..b-1
  // a column may start at i (0 < i < n) unless the unit before it is a heading kept with this one
  const canStart = (i) => !(units[i - 1].keepWithNext && units[i - 1].group === units[i].group);
  const inGroup = (i) => units[i].group != null && units[i - 1].group === units[i].group; // a cut inside a group
  const starts = [];
  for (let i = 1; i < n; i++) if (canStart(i)) starts.push(i);
  const k = Math.max(1, Math.min(columns, starts.length + 1));
  if (k === 1) return [0];
  const tails = [...starts, n]; // where a column may end (exclusive)
  // f[j]: Map end -> { mid, tall, prev } = the best first j columns covering units 0..end-1 (prev: where column j begins).
  // Without a bound: the shortest tallest column first, then the fewest cuts in a group; with one (each column at most
  // `bound` tall): the fewest cuts in a group first, then the shortest tallest column. Both orders are monotone in the
  // next column, so the table is exact.
  const run = (bound) => {
    const ok = (h) => bound == null || h <= bound + 1e-6;
    const better = (c, p) => (bound == null
      ? c.tall < p.tall - 1e-6 || (Math.abs(c.tall - p.tall) <= 1e-6 && c.mid < p.mid)
      : c.mid < p.mid || (c.mid === p.mid && c.tall < p.tall - 1e-6));
    const f = [null, new Map()];
    for (const e of tails) { const h = seg(0, e); if (ok(h)) f[1].set(e, { mid: 0, tall: h, prev: 0 }); }
    for (let j = 2; j <= k; j++) {
      f[j] = new Map();
      for (const e of tails) {
        let pick = null;
        for (const [b, st] of f[j - 1]) {
          if (b >= e) continue;
          const h = seg(b, e);
          if (!ok(h)) continue;
          const c = { mid: st.mid + (inGroup(b) ? 1 : 0), tall: Math.max(st.tall, h), prev: b };
          if (!pick || better(c, pick)) pick = c;
        }
        if (pick) f[j].set(e, pick);
      }
    }
    let st = f[k].get(n);
    if (!st) return null;
    const tall = st.tall, out = [];
    for (let j = k; j >= 1; j--) { out.unshift(st.prev); st = j > 1 ? f[j - 1].get(st.prev) : null; }
    return { starts: out, tall };
  };
  const tight = run(null); // the shortest tallest column (H*)
  if (!tight) return [0];
  const kept = run(Math.max(tight.tall * (1 + Math.max(0, groupSlack)), Number(roomPx) || 0)); // within the slack / the room: whole groups first
  return (kept || tight).starts;
}

/** Pure: the flow index a dragged item lands before, for a pointer at (x, y) -- `rects`: the items' boxes in flow order
 *  ({ left, right, top, height }); `skip`: the dragged item's own index (never a target). A column is the run of items that
 *  overlap side by side (flow order = column 1 top to bottom, then column 2 ...); the pointer's column is the one under it
 *  (else the nearest); it lands before the first item of a later column or before the first item of its own column whose
 *  middle is below the pointer. -1 = the end. One column = the plain top-to-bottom rule. */
export function flowIndexAt(rects, x, y, skip = -1) {
  const col = [];
  let c = 0, prev = null;
  rects.forEach((r, i) => {
    if (i === skip) { col.push(-1); return; } // the dragged item moves with the pointer: it says nothing about the columns
    if (prev && prev.right > prev.left && r.left >= prev.right - 0.5) c++; // entirely right of the one before: a new column
    col.push(c); prev = r;
  });
  const spans = new Map();
  rects.forEach((r, i) => { if (col[i] < 0) return; const s = spans.get(col[i]) || { left: Infinity, right: -Infinity }; s.left = Math.min(s.left, r.left); s.right = Math.max(s.right, r.right); spans.set(col[i], s); });
  let pc = 0, best = Infinity;
  for (const [ci, s] of spans) {
    const d = x < s.left ? s.left - x : x > s.right ? x - s.right : 0;
    if (d < best) { best = d; pc = ci; }
  }
  for (let i = 0; i < rects.length; i++) {
    if (i === skip) continue;
    if (col[i] > pc || (col[i] === pc && y < rects[i].top + rects[i].height / 2)) return i;
  }
  return -1;
}

export const MC_COLUMNS_ATTR = 'data-mc-columns'; // on the container: how many columns (CSS: column-count from --mc-columns)
export const MC_START_ATTR = 'data-mc-start'; // on a unit: a column starts here (CSS: break-before: column)

/** The units of `root`'s flow, in order: its displayed children, entering `spec.containers` and `display: contents` boxes;
 *  each with its group (the nearest `spec.groups` ancestor), keepWithNext (a `spec.heads` heading) and height. */
export function collectUnits(root, spec, win = root.ownerDocument.defaultView) {
  const out = [];
  const walk = (box) => {
    for (const el of box.children) {
      if (el.hidden) continue;
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none') continue;
      if (cs.display === 'contents' || (spec.containers && el.matches(spec.containers))) { walk(el); continue; }
      const g = spec.groups ? el.closest(spec.groups) : null;
      const h = el.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      out.push({ el, h, group: g && root.contains(g) && g !== root ? (spec.keyOf ? spec.keyOf(g) : g.id) || 'group' : null,
        keepWithNext: !!(spec.heads && el.matches(spec.heads)) });
    }
  };
  walk(root);
  return out;
}

/** The re-pack key of a flow: which units, in which order, how folded (the `.collapsed` marks in each) -- not their heights,
 *  so a value change inside a card never re-packs. */
export const unitsSignature = (units, spec) => units.map((u) => `${u.group}|${spec.keyOf ? spec.keyOf(u.el) : u.el.id}|${(u.el.classList.contains('collapsed') ? 1 : 0) + u.el.querySelectorAll('.collapsed').length}`).join('\n');

/**
 * Mounts the columns on `container` (the flow's parent). `spec`: columnPx, maxColumns, groupSlack, containers, groups, heads,
 * keyOf, busy (a selector); `enabled()`: false = one column (no CSS columns at all: the layout as it was); `widthOf()`: the
 * width the column count is read from (default: the container's box); `roomOf()`: the height the columns show without
 * scrolling (packColumns' roomPx; default 0). Returns { refresh(force), columns(), plan(), destroy() }.
 */
export function mountMultiColumn(container, spec, { enabled = () => true, widthOf = () => container.getBoundingClientRect().width, roomOf = () => 0 } = {}) {
  const doc = container.ownerDocument, win = doc.defaultView;
  let count = 1, sig = null, plan = [], anchors = [], queued = false; // anchors: each column's first unit + the one after it
  const setCount = (n) => {
    if (n === count && (n > 1) === container.hasAttribute(MC_COLUMNS_ATTR)) return;
    count = n;
    if (n > 1) { container.style.setProperty('--mc-columns', String(n)); container.setAttribute(MC_COLUMNS_ATTR, String(n)); }
    else { container.style.removeProperty('--mc-columns'); container.removeAttribute(MC_COLUMNS_ATTR); }
  };
  const mark = (els) => {
    const want = new Set(count > 1 ? els.filter(Boolean) : []);
    for (const el of [...container.querySelectorAll(`[${MC_START_ATTR}]`)]) if (!want.has(el)) el.removeAttribute(MC_START_ATTR);
    for (const el of want) if (!el.hasAttribute(MC_START_ATTR)) el.setAttribute(MC_START_ATTR, '');
  };
  const refresh = (force = false) => {
    setCount(enabled() ? columnCountFor(widthOf(), spec) : 1);
    const units = collectUnits(container, spec, win);
    if (count > 1 && spec.busy && container.querySelector(spec.busy)) { // a drag: the same cards start the columns
      mark(anchors.map(([el, next]) => (el.closest(spec.busy) ? next : el)));
      return;
    }
    const s = `${count}\n${unitsSignature(units, spec)}`;
    if (!force && s === sig) return;
    sig = s;
    plan = count > 1 ? packColumns(units, count, { groupSlack: spec.groupSlack, roomPx: roomOf() }) : [0];
    anchors = plan.filter((i) => i > 0).map((i) => [units[i].el, units[i + 1] ? units[i + 1].el : null]);
    mark(anchors.map(([el]) => el));
  };
  const later = (force) => {
    if (queued) { if (force) queued = 'force'; return; }
    queued = force ? 'force' : true;
    win.requestAnimationFrame(() => { const f = queued === 'force'; queued = false; refresh(f); });
  };
  let lastW = null;
  const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => {
    const w = Math.round(widthOf());
    if (w !== lastW) { lastW = w; later(true); } // a width change: the heights changed with it, re-measure
  }) : null;
  if (ro) ro.observe(container);
  const mo = typeof win.MutationObserver === 'function' ? new win.MutationObserver(() => later(false)) : null;
  if (mo) mo.observe(container, { childList: true, subtree: true, attributes: true, attributeOldValue: false });
  const onLoad = () => later(true); // pictures and fonts in: the heights are final
  const onResize = (e) => { if (e.isTrusted !== false) later(true); }; // the window's own resize (its height: the room); the app's
  // synthetic ones follow a layout change the ResizeObserver already sees
  win.addEventListener('load', onLoad);
  win.addEventListener('resize', onResize);
  refresh(true);
  return {
    refresh,
    columns: () => count,
    plan: () => [...plan],
    destroy: () => { if (ro) ro.disconnect(); if (mo) mo.disconnect(); win.removeEventListener('load', onLoad); win.removeEventListener('resize', onResize); setCount(1); mark([]); },
  };
}
