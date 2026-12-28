/**
 * main/drawer-tree.js -- the editor drawer's COLLAPSE TREE (redesign phase 4, Fred's mockups shots/seatD/redesign/;
 * advisor pick A): one per editor tab (Brick, Draw, Lattice), each declared as data -- its branches, where it keeps its
 * fold state -- and built by this one mechanism (the third tree made it a shared one).
 *
 * A branch = { id, title, summary, hosts, armsTool?, headerId?, scope?, tint?, onPinnedTap? }: its body holds the declared `hosts` (existing elements,
 * MOVED in: ids and handlers kept) under a header -- a caret, the title, a short `summary` (text, or a function of the
 * document). `armsTool`: an ELEMENT / TOOL branch opens by arming its tool -- an accordion in step with the tool row
 * (the settings follow the armed tool); a branch without it folds on its own, remembered per device. `headerId`: the
 * header keeps a retired control's id (a tab the tree replaced), for the brick matrix. `showWhen(doc)`: a free branch that
 * shows only while it applies (the Height tree's Feather profile: while a selection exists).
 *
 * A host declared by SEVERAL branches (the Height tree: a group several tools lead with, e.g. the Selection) lives in the
 * armed tool's branch while that branch declares it, else in its HOME: the first free branch declaring it, else the first
 * branch declaring it (derived, never typed). `armedOnly`: a tool branch shows only while its tool is armed (the tool row
 * above the tree is the picker; ten folded tool headers would repeat it).
 * Each card is tinted as main/section-themes.js EDITOR_CARD_THEMES declares for the tree `id` (Fred 2026-11-24, option A).
 * `flat` (Fred 2026-11-24, "no cards inside cards"): a branch whose hosts are already coloured cards (the Brick
 * sections) is a wrapper-less GROUP, not a card -- no tint, no frame; a tool group shows no header at all (the tool row
 * names it), a free group keeps its header as a plain fold heading (same id, caret, open / fold). Its element stays, so
 * every id (brickBranch_*, the headerId) keeps working.
 */
import { themeEditorCard, themeColorEl } from './section-themes.js';
import { uiIconSvg } from '../core/icons.js';

/** A branch's caret (owner 2026-12-24, editor icon audit 2): the Lucide chevrons the layer list's rows wear (core/icons.js
 *  UI_ICONS row-open / row-folded) -- down open, right folded; drawn only when it changes. The text glyph only if the icon
 *  table had no drawing. */
export function paintCaret(caret, open) {
  if (!caret || caret.dataset.open === String(open)) return;
  caret.dataset.open = String(open);
  const svg = uiIconSvg(open ? 'row-open' : 'row-folded');
  if (svg) caret.innerHTML = svg; else caret.textContent = open ? '▾' : '▸';
}

export function createDrawerTree({ id, branches, openKey, defaultOpen = [], branchDomId, armedOnly = false }) {
  const state = { doc: null, open: null, folded: new Set(), armed: null };
  const shared = (() => {
    const n = new Map();
    for (const b of branches) for (const h of b.hosts) n.set(h, (n.get(h) || 0) + 1);
    return new Set([...n].filter(([, k]) => k > 1).map(([h]) => h));
  })();
  const homeOf = (h) => (branches.find((b) => !b.armsTool && b.hosts.includes(h)) || branches.find((b) => b.hosts.includes(h))).id;
  /** The branch a host sits in for the armed tool (a host declared once: its own branch). */
  const placeOf = (h, armed) => {
    const a = armed ? branches.find((b) => b.armsTool === armed && b.hosts.includes(h)) : null;
    return a ? a.id : homeOf(h);
  };
  /** Moves the shared hosts for the armed tool; each branch body keeps its declared order. Moves only what changed (a
   *  re-append of an unchanged node would blur a focused field in it). */
  const placeShared = (doc, armed) => {
    if (!shared.size) return;
    for (const b of branches) {
      const body = doc.getElementById(`${branchDomId(b.id)}_body`);
      if (!body) continue;
      const want = b.hosts.filter((h) => !shared.has(h) || placeOf(h, armed) === b.id).map((h) => doc.getElementById(h)).filter(Boolean);
      const have = [...body.children].filter((c) => want.includes(c));
      if (want.length === have.length && want.every((n, i) => n === have[i])) continue;
      for (const n of want) body.appendChild(n);
    }
  };
  const read = () => {
    try { const v = JSON.parse(localStorage.getItem(openKey)); if (Array.isArray(v)) return v; } catch (_) { /* blocked */ }
    return [...(typeof defaultOpen === 'function' ? defaultOpen() : defaultOpen)]; // a function: read at each build (phone / desktop)
  };
  const write = (ids) => { try { localStorage.setItem(openKey, JSON.stringify(ids)); } catch (_) { /* not remembered */ } };
  const isOpen = (b) => (b.armsTool ? b.armsTool === state.armed && !state.folded.has(b.id) : state.open.includes(b.id));

  const tree = {
    id,
    branches,
    branchDomId,
    /** Builds the tree once per document inside `container` (the hosts move into their branches); `onArm(tool)` arms a
     *  tool. Returns the declared hosts missing from the page. */
    build(container, onArm, doc = container ? container.ownerDocument : null) {
      if (!container || !doc) return [];
      if (state.doc === doc && doc.getElementById(id)) return [];
      state.doc = doc;
      state.open = read();
      const missing = [];
      const root = doc.createElement('div');
      root.id = id;
      root.className = 'drawer-tree';
      container.appendChild(root);
      for (const b of branches) {
        const shell = doc.createElement('div');
        shell.id = branchDomId(b.id);
        shell.className = 'drawer-branch';
        shell.dataset.branch = b.id;
        if (b.flat) shell.classList.add('drawer-branch-flat');
        else themeEditorCard(shell, id, b.id, !!b.armsTool);
        const head = doc.createElement('button');
        head.type = 'button';
        head.id = b.headerId || `${branchDomId(b.id)}_head`;
        head.className = 'drawer-branch-head';
        const caret = doc.createElement('span');
        caret.className = 'drawer-branch-caret';
        const title = doc.createElement('span');
        title.className = 'drawer-branch-title';
        title.textContent = b.title;
        // `scope` (the Brick tree, 2026-12-28): its word as a quiet tag before the name -- "Feature Bricks" / "Layer Wall" (V2 "Stripe")
        const scope = b.scope ? doc.createElement('span') : null;
        if (scope) { scope.className = 'drawer-branch-scope'; scope.textContent = b.scope; }
        const summary = doc.createElement('span');
        summary.className = 'drawer-branch-summary';
        head.append(...[caret, scope, title, summary].filter(Boolean));
        if (b.flat && b.armsTool && !b.scope) head.hidden = true; // a tool group: the tool row is its label (a `scope` one keeps its head)
        if (b.tint) { themeColorEl(shell, b.tint); shell.classList.add('drawer-branch-tinted'); } // `tint`: the head in that colour (a layer's own)
        const body = doc.createElement('div');
        body.className = 'drawer-branch-body';
        body.id = `${branchDomId(b.id)}_body`;
        shell.append(head, body);
        root.appendChild(shell);
        for (const h of b.hosts) { const el = doc.getElementById(h); if (el) body.appendChild(el); else missing.push(h); }
        // the caret and the header both fold / unfold; a tool branch whose tool is not armed is OPENED by arming it
        caret.addEventListener('click', (e) => { e.stopPropagation(); tree.toggle(b.id); });
        head.addEventListener('click', () => {
          if (b.onPinnedTap && b.onPinnedTap(head)) return; // `onPinnedTap`: a pinned head's tap does its own thing (scrolls back up)
          if (b.armsTool && state.armed !== b.armsTool) onArm(b.armsTool); else tree.toggle(b.id);
        });
      }
      tree.sync(state.armed);
      return missing;
    },
    /** Opens branch `bid` (a tool branch only when its tool is armed) and scrolls it into view. */
    open(bid) {
      const b = branches.find((x) => x.id === bid);
      if (!b || !state.doc) return;
      if (b.armsTool) state.folded.delete(bid);
      else if (!state.open.includes(bid)) { state.open = [...state.open, bid]; write(state.open); }
      tree.sync(state.armed);
      state.doc.getElementById(branchDomId(bid))?.scrollIntoView?.({ block: 'nearest' });
    },
    /** The caret: folds / unfolds `bid` (an unarmed tool branch has nothing to unfold: its settings follow the armed tool). */
    toggle(bid) {
      const b = branches.find((x) => x.id === bid);
      if (!b || !state.doc) return;
      if (b.armsTool) { if (b.armsTool !== state.armed) return; if (state.folded.has(bid)) state.folded.delete(bid); else state.folded.add(bid); }
      else { state.open = state.open.includes(bid) ? state.open.filter((x) => x !== bid) : [...state.open, bid]; write(state.open); }
      tree.sync(state.armed);
    },
    /** Each branch's open state, caret and summary for the armed tool (a tool switch unfolds the new tool's branch). */
    sync(armed) {
      const doc = state.doc;
      if (!doc) return;
      if (armed !== state.armed) { state.folded.clear(); state.armed = armed; }
      placeShared(doc, armed);
      for (const b of branches) {
        const shell = doc.getElementById(branchDomId(b.id));
        if (!shell) continue;
        if (armedOnly && b.armsTool) shell.style.display = b.armsTool === armed && b.hosts.length ? '' : 'none'; // a tool with no group of its own has no branch (its row is in the options bar)
        else if (b.showWhen) shell.style.display = b.showWhen(doc) ? '' : 'none'; // a free branch shown only while it applies
        const o = isOpen(b);
        shell.classList.toggle('open', o);
        shell.classList.toggle('armed', !!b.armsTool && b.armsTool === armed);
        shell.querySelector(':scope > .drawer-branch-body').hidden = !o;
        paintCaret(shell.querySelector('.drawer-branch-caret'), o);
        const s = typeof b.summary === 'function' ? b.summary(doc) : b.summary;
        shell.querySelector('.drawer-branch-summary').textContent = s || '';
      }
    },
  };
  return tree;
}
