// Weekly boards: Fred's SAVED boards as the yardstick (Fred 2026-12-31: "did you look at the 100 other projects in the kv?").
// The contact sheet puts each new board next to the closest saved board of his. The saved boards are read from a folder of
// project files (the app's Save snapshot JSON, e.g. the Ally's copies of the cloud projects: <name>.json), never from the
// cloud here. Closest = the idea's own `closest` name when that board is in the folder, else the most similar settings
// (SIMILARITY: one weight per shared trait). Pure but for readFredBoards / writeThumb (files).
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

/** The weights of the settings two boards share (the closest board = the highest sum). */
export const SIMILARITY = Object.freeze({
  frame: 3,        // the same frame template
  noiseType: 2,    // the same hills filter
  wall: 2,         // the same brick wall pattern (both laying one)
  framePreset: 1,  // the same Brick frame preset (both laying one)
  kind: 1.5,       // each content kind both have (Mesh, Pixel)
  plant: 2,        // the same leaf texture
  anatomy: 2,      // the same body
  sizePerIn: 0.3,  // minus this per inch between the boards' short sides
  word: 3,         // each subject word both name (the idea's title / concept / model vs the board's name / models): "fern", "owl"
  min: 5,          // under this, no saved board is close (Ally 2026-12-31: claude 74 v2 at 3.9 for every Scallop, not a shell board)
});

/** The subject words of a text: lower case, 4+ letters, not the boards' own naming words. */
const NOT_WORDS = new Set(['claude', 'with', 'from', 'that', 'this', 'into', 'over', 'under', 'board', 'boards', 'smooth', 'hills', 'frame', 'their', 'them', 'they', 'what', 'just', 'like', 'each', 'whose', 'runs']);
export const wordsOf = (...texts) => [...new Set(texts.join(' ').toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length >= 4 && !NOT_WORDS.has(w)))];

/** A name as compared ("claude 51" == "claude_51"). */
export const nameKey = (s) => String(s || '').toLowerCase().replace(/\.json$/, '').replace(/[\s_]+/g, ' ').trim();

/** One saved board's traits from its snapshot ({ P, ... }: the app's Save). */
export function boardTraits(name, snap) {
  const P = (snap && snap.P) || {};
  const svg = String(P.editorSvg || '');
  const bricks = /brickKind|data-brick/.test(svg) ? P.brickSettings || {} : null;
  return {
    name, board: { widthIn: Number(P.widthIn), heightIn: Number(P.heightIn) }, carveZ: Number(P.carveZ),
    frame: (P.frame && P.frame.templateId) || null, noiseType: P.noiseType || null,
    wall: bricks && bricks.pattern && bricks.pattern !== 'none' ? bricks.pattern : null,
    framePreset: bricks && bricks.frameBandPreset && bricks.frameBandPreset !== 'none' ? bricks.frameBandPreset : null,
    kinds: [...((P.stlLayers || []).length ? ['mesh'] : []), ...((P.heightLayers || []).length ? ['pixel'] : [])],
    plant: P.plant && P.plant !== 'none' ? P.plant : null, anatomy: P.anatomy && P.anatomy !== 'none' ? P.anatomy : null,
    words: wordsOf(name, ...(P.stlLayers || []).map((l) => l.title || l.name || '')),
    thumbnail: typeof snap.thumbnail === 'string' && /^data:image\//.test(snap.thumbnail) ? snap.thumbnail : null,
  };
}

/** A recipe's traits in the same shape (the board as the recipe lays it). */
export function recipeTraits(r) {
  const p = r.params || {}, b = r.bricks;
  const kinds = [...new Set((r.content || []).map((it) => (it.content || '').startsWith('mesh') ? 'mesh' : (it.content || '').startsWith('pixel') ? 'pixel' : null).filter(Boolean))];
  return { board: r.board || {}, frame: r.frame || null, noiseType: p.noiseType || null, wall: b && b.wall && b.wall !== 'none' ? b.wall : null,
    framePreset: b && b.framePreset && b.framePreset !== 'none' ? b.framePreset : null, kinds, plant: p.plant && p.plant !== 'none' ? p.plant : null,
    anatomy: p.anatomy && p.anatomy !== 'none' ? p.anatomy : null,
    words: wordsOf(r.idea ? `${r.idea.title} ${r.idea.concept}` : '', ...(r.content || []).map((it) => (it.model && it.model.title) || '')) };
}

/** How alike a recipe and a saved board are (SIMILARITY sum). */
export function similarity(r, t) {
  const a = recipeTraits(r), S = SIMILARITY;
  let s = 0;
  for (const k of ['frame', 'noiseType', 'wall', 'framePreset', 'plant', 'anatomy']) if (a[k] && a[k] === t[k]) s += S[k];
  for (const k of a.kinds) if (t.kinds.includes(k)) s += S.kind;
  for (const w of a.words) if ((t.words || []).includes(w)) s += S.word;
  const short = (b) => Math.min(Number(b.widthIn) || 0, Number(b.heightIn) || 0);
  if (short(a.board) && short(t.board)) s -= S.sizePerIn * Math.abs(short(a.board) - short(t.board));
  return +s.toFixed(3);
}

/** The saved board closest to recipe `r`: { board, score, why: 'named' | 'similar' }, or null (no boards, or none reaches
 *  SIMILARITY.min: the sheet then says no saved board is close rather than pairing an unrelated one). */
export function closestBoard(r, boards) {
  if (!boards || !boards.length) return null;
  const named = r.idea && r.idea.closest && boards.find((b) => nameKey(b.name) === nameKey(r.idea.closest));
  if (named) return { board: named, score: similarity(r, named), why: 'named' };
  let best = null;
  for (const b of boards) { const score = similarity(r, b); if (!best || score > best.score) best = { board: b, score, why: 'similar' }; }
  return best && best.score >= SIMILARITY.min ? best : null;
}

/** Fred's saved boards from a folder of snapshot files (<name>.json; a sibling <name>.jpg / .png is its picture when the
 *  snapshot has no thumbnail). Unreadable files are skipped. */
export function readFredBoards(dir) {
  const out = [];
  for (const f of readdirSync(dir).filter((x) => x.toLowerCase().endsWith('.json')).sort()) {
    let snap;
    try { snap = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    if (!snap || !snap.P) continue;
    const t = boardTraits(snap.name || f.replace(/\.json$/i, ''), snap);
    if (!t.thumbnail) for (const ext of ['.jpg', '.jpeg', '.png']) { const p = path.join(dir, f.replace(/\.json$/i, ext)); if (existsSync(p)) { t.picture = p; break; } }
    out.push(t);
  }
  return out;
}

/** The saved board's picture written into `outDir`/fred/ (its thumbnail, or a copy of its sibling picture); the path relative
 *  to outDir, or null when it has none. */
export function writeThumb(board, outDir) {
  const dir = path.join(outDir, 'fred');
  mkdirSync(dir, { recursive: true });
  const stem = nameKey(board.name).replace(/[^a-z0-9]+/g, '_');
  if (board.thumbnail) {
    const m = /^data:image\/(\w+);base64,(.*)$/s.exec(board.thumbnail);
    if (!m) return null;
    const file = `${stem}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    writeFileSync(path.join(dir, file), Buffer.from(m[2], 'base64'));
    return `fred/${file}`;
  }
  if (board.picture) { const file = `${stem}${path.extname(board.picture)}`; writeFileSync(path.join(dir, file), readFileSync(board.picture)); return `fred/${file}`; }
  return null;
}
