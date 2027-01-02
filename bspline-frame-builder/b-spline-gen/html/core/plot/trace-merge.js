/**
 * core/plot/trace-merge.js -- MERGED COLOURS of a traced picture (Fred 2027-01-02: "I would also want to be able to merge colors,
 * like in original pen plotter", to choose "3 vs 2 dark blacks"). Pure. The rules are Sketch Studio's Trace list's
 * (packages/core/trace/color-groups.js): a merge is { target, members } (hex colours, the target one of them), dropping a colour
 * on another keeps the colour dropped ON, and a merge is a RULE, not an edit: it is matched to the nearest colours again after
 * every trace, so the trace settings stay free to change.
 */
/** How far (RGB distance, 0..441) a colour may drift between two traces and still be the one that was merged. */
export const MERGE_MATCH = 24;

const rgb = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '')); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
/** How far apart two hex colours are (RGB, 0..441; Infinity when one is not a colour). */
export const colourDistance = (a, b) => { const p = rgb(a), q = rgb(b); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : Infinity; };

/** Any value (a saved board's) as a clean merge list: hex colours, each in one merge only, two members or more. */
export function cleanMerges(raw) {
  const out = [], taken = new Set();
  for (const m of Array.isArray(raw) ? raw : []) {
    if (!m || typeof m !== 'object') continue;
    const members = [...new Set([m.target, ...(Array.isArray(m.members) ? m.members : [])].filter(rgb).map((h) => h.toLowerCase()))].filter((h) => !taken.has(h));
    if (members.length < 2 || members[0] !== String(m.target).toLowerCase()) continue;
    members.forEach((h) => taken.add(h));
    out.push({ target: members[0], members });
  }
  return out;
}
/** `from` (a colour or a merged one's target) merged into `into`, which keeps its colour. A new list. */
export function mergeColours(merges, from, into) {
  const now = cleanMerges(merges);
  if (!rgb(from) || !rgb(into) || from === into) return now;
  const of = (h) => (now.find((m) => m.target === h) || { members: [h] }).members;
  return [...now.filter((m) => m.target !== from && m.target !== into), { target: into, members: [...new Set([...of(into), ...of(from)])] }];
}
/** `inks` ({ traced hex: the pen colour chosen for it }) moved onto a fresh trace's colours (`hexes`): each to its nearest free one
 *  within MERGE_MATCH (`ok`: what may be kept for a colour, a pen colour unless said); one with none near stays under its own colour (it may come back when a setting does). A new object. */
export function matchInks(inks, hexes, ok = rgb) {
  const from = Object.entries(inks || {}).filter(([a, b]) => rgb(a) && ok(b)), out = {}, done = new Set();
  const pairs = from.flatMap(([a, ink]) => hexes.map((h) => ({ a, ink, h, d: colourDistance(a, h) }))).filter((p) => p.d <= MERGE_MATCH).sort((p, q) => p.d - q.d);
  for (const p of pairs) if (!done.has(p.a) && !(p.h in out)) { done.add(p.a); out[p.h] = p.ink; }
  for (const [a, ink] of from) if (!done.has(a) && !(a in out)) out[a] = ink;
  return out;
}
/** DELETED COLOURS (Fred 2027-01-02, "add the delete on each row"): a list of hex colours, a rule like a merge; their areas go to the
 *  closest colours left (core/plot/trace-pens.js tracePens). Any value as a clean list. */
export const cleanDrops = (raw) => [...new Set((Array.isArray(raw) ? raw : []).filter(rgb).map((h) => h.toLowerCase()))];
/** Saved `drops` on a fresh trace's colours (`hexes`), each to its nearest free one within MERGE_MATCH -> { drops: the colours deleted now, lost }. */
export function matchDrops(drops, hexes) {
  const all = cleanDrops(drops), held = matchInks(Object.fromEntries(all.map((h) => [h, h])), hexes), now = hexes.filter((h) => h in held);
  return { drops: now, lost: all.filter((h) => !now.some((n) => held[n] === h)) };
}
/** Merge `target` taken apart: its colours are separate again. A new list. */
export const separateColours = (merges, target) => cleanMerges(merges).filter((m) => m.target !== target);
/**
 * Saved `merges` on a fresh trace's colours (`hexes`): each member goes to its nearest free colour within MERGE_MATCH, the closest
 * pairs first -> { merges: what holds now, lost: the saved ones with under two colours left (kept by the caller: they may come
 * back when a setting does) }.
 */
export function matchMerges(merges, hexes) {
  const out = [], lost = [], taken = new Set();
  for (const m of cleanMerges(merges)) {
    const pairs = m.members.flatMap((a) => hexes.filter((h) => !taken.has(h)).map((h) => ({ a, h, d: colourDistance(a, h) }))).filter((p) => p.d <= MERGE_MATCH).sort((p, q) => p.d - q.d);
    const to = new Map(), used = new Set();
    for (const p of pairs) if (!to.has(p.a) && !used.has(p.h)) { to.set(p.a, p.h); used.add(p.h); }
    if (used.size < 2) { lost.push(m); continue; }
    const target = to.get(m.target) || [...used].sort((p, q) => colourDistance(p, m.target) - colourDistance(q, m.target))[0];
    used.forEach((h) => taken.add(h));
    out.push({ target, members: [target, ...[...used].filter((h) => h !== target)] });
  }
  return { merges: out, lost };
}
