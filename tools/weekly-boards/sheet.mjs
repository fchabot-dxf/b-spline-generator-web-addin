// Weekly boards: the review sheet (Fred 2026-12-29) -- ONE HTML page with the week's boards numbered 1..N, each card the
// 3D preview, its number and the general idea in a short phrase ("Hourglass with stone hills and a soldier brick frame");
// the full recipe stays collapsed under the card, so a swap reads "replace #5 with ...". Pure: results in, HTML out.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describeRecipe, recipeSummary } from './recipes.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** results: generate.mjs generateBoards' list ({ ok, facts } | { ok: false, name, recipe, error }). -> HTML string. */
export function reviewSheetHtml(results, { title = 'Weekly boards', quality = 'preview', pairs = null } = {}) {
  const cards = results.map((r, i) => {
    const pair = pairs && pairs[i];
    const recipe = r.ok ? r.facts.recipe : r.recipe;
    const idea = (recipe && recipe.description) || (recipe ? describeRecipe(recipe) : r.name);
    const img = r.ok ? `<img src="${esc(r.facts.files.preview3d)}" alt="${esc(idea)}">` : `<div class="fail">not built: ${esc(r.error)}</div>`;
    const f = r.ok ? r.facts : null;
    const notes = f ? [
      f.thinSpots && f.thinSpots.total ? `${f.thinSpots.total} thin spot${f.thinSpots.total === 1 ? '' : 's'}` : null,
      ...(f.warnings || []).map((w) => w.text || w.id),
      f.roundTrip && !f.roundTrip.ok ? 'round trip differs' : null,
      ...(f.ruleViolations || []).map((v) => `rules: ${v}`),
      // the content tuning (recipes.js tuneRecipe): what it changed, and what is still weak after it (the only thing reported)
      ...(f.tuning || []).flatMap((t) => (t.actions || []).map((a) => `tuned: ${a}`)),
      ...(f.contentReport || []).map((u) => `still: ${u}`),
      // each content item's measure (harness.mjs W.finishMeasure): its height signal against the hills / grain under it
      ...(f.contentMeasures || []).map((m) => (m.error ? `${m.content}: ${m.error}` : `${m.content}${m.seat ? ` (${m.seat})` : ''}: ${m.signalIn} in, x${m.signalOverGrain ?? '-'} grain, x${m.signalOverHills ?? '-'} hills`)),
    ].filter(Boolean) : [];
    return `<figure class="card" id="board-${i + 1}">
  <div class="num">${i + 1}</div>${img}
  <figcaption>${esc(idea)}</figcaption>${pair ? `
  <div class="pair">${pair.file ? `<img src="${esc(pair.file)}" alt="${esc(pair.name)}">` : ''}<span>${pair.name ? `closest of Fred's: ${esc(pair.name)} (${esc(pair.why)})` : "no saved board of Fred's is close"}</span></div>` : ''}
  <details><summary>recipe</summary>${notes.length ? `<div class="notes">${notes.map(esc).join(' · ')}</div>` : ''}<ul>${recipe ? recipeSummary(recipe).map((l) => `<li>${esc(l)}</li>`).join('') : ''}</ul>${f ? `<p>${esc(f.files.preview2d)} · build ${(f.timings.buildMs / 1000).toFixed(1)} s</p>` : ''}<pre>${esc(JSON.stringify(recipe, null, 1))}</pre></details>
</figure>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:16px;background:#f4f1ec;color:#222}
h1{font-size:20px;margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}
.card{position:relative;margin:0;background:#fff;border-radius:8px;padding:8px;box-shadow:0 1px 4px rgba(0,0,0,.12)}
.card img{width:100%;display:block;border-radius:4px;background:#ddd}
.num{position:absolute;top:12px;left:12px;background:#222;color:#fff;font-weight:700;border-radius:14px;min-width:28px;height:28px;line-height:28px;text-align:center}
figcaption{font-weight:600;margin:8px 2px 2px}
.notes{font-size:12px;color:#a60;margin:2px}
details{font-size:12px;color:#555;margin:4px 2px 0}
pre{white-space:pre-wrap;font-size:11px;background:#f7f7f7;padding:6px;border-radius:4px}
.fail{padding:40px 8px;color:#c00}
.pair{display:flex;gap:8px;align-items:center;font-size:12px;color:#555;margin:4px 2px}
.pair img{width:96px;border-radius:3px}
</style></head><body>
<h1>${esc(title)} <small style="font-weight:400;color:#777">(${esc(quality)} previews, ${results.length} boards)</small></h1>
<div class="grid">
${cards}
</div></body></html>
`;
}

/** Writes <dir>/review.html; returns its path. */
export function writeReviewSheet(dir, results, opts = {}) {
  const file = path.join(dir, 'review.html');
  writeFileSync(file, reviewSheetHtml(results, opts));
  return file;
}

/** The contact sheet's manifest in tools/grid_composite.py's shape (rows x cols of the 3D previews, "#n idea" under each),
 *  the built boards in order, `cols` to a row. With `pairs` (per result: Fred's closest saved board { name, file, why } or
 *  null): one row per board, the new board then the closest of Fred's beside it. */
export function contactManifest(results, cols = 3, { pairs = null } = {}) {
  const built = results.map((r, i) => ({ r, n: i + 1 })).filter((x) => x.r.ok);
  if (pairs) {
    const cells = [];
    built.forEach(({ r, n }, k) => {
      cells.push({ row: k, col: 0, file: r.facts.files.preview3d, label: `#${n}  ${r.facts.recipe.description || describeRecipe(r.facts.recipe)}`,
        build: `carve ${r.facts.recipe.params && r.facts.recipe.params.carveZ} in${(r.facts.ruleViolations || []).length ? ', RULES' : ''}` });
      const p = pairs[n - 1];
      if (p && p.file) cells.push({ row: k, col: 1, file: p.file, label: `Fred: ${p.name}`, build: p.why === 'named' ? 'named by the idea' : `most alike (score ${p.score})` });
    });
    return { rows: built.map((_, k) => `row ${k + 1}`), cols: ['new', "Fred's closest"], cells };
  }
  const rows = Math.ceil(built.length / cols);
  return {
    rows: Array.from({ length: rows }, (_, i) => `row ${i + 1}`),
    cols: Array.from({ length: Math.min(cols, built.length) }, (_, i) => `col ${i + 1}`),
    cells: built.map(({ r, n }, k) => ({ row: Math.floor(k / cols), col: k % cols, file: r.facts.files.preview3d,
      label: `#${n}  ${r.facts.recipe.description || describeRecipe(r.facts.recipe)}`,
      build: `${(r.facts.timings.totalMs / 1000).toFixed(0)} s, ${r.facts.thinSpots ? r.facts.thinSpots.total : 0} thin spots${r.facts.roundTrip ? `, round trip ${r.facts.roundTrip.ok ? 'ok' : 'DIFFERS'}` : ''}`
        + (r.facts.contentMeasures || []).map((m) => `, ${m.content} ${m.error ? 'ERROR' : `x${m.signalOverGrain ?? '-'} grain`}`).join('') })),
  };
}
