#!/usr/bin/env node
// Frame stress sweep: the card sheets. Merges the shard results (results-*.json) of one or more folders and writes, into
// --out (default: the first folder):
//   frame-stress-summary.html      the summary card (counts per cause, the axes, what could not be tested) + one card per cause
//   frame-stress-<nn>-<cause>.html one page per cause: its card, then a few example cards
//   frame-stress-odd.json          every odd case (no pictures), for a closer look
// Fred's card rule: one bordered card per case, its title bar on top inside the card, the notes inside above the picture, a
// big gap between cards, nothing loose between cards.
//
//   node tools/frame-stress/sheet.mjs <dir|file> [<dir|file> ...] [--out <dir>] [--examples 6] [--png]
// --png also renders each page to a PNG with a headless Chrome this script starts and stops (CHROME = its path).
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CAUSES, CHECKS, WINDOWS } from './lib.mjs';

const args = process.argv.slice(2), opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const inputs = args.filter((a, i) => !a.startsWith('--') && !['--out', '--examples'].includes(args[i - 1]));
if (!inputs.length) { console.error('usage: sheet.mjs <dir|file> [...] [--out <dir>] [--examples 6] [--png]'); process.exit(2); }
const files = inputs.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => /^results-.*\.json$/.test(f)).map((f) => path.join(p, f)) : [p]));
if (!files.length) { console.error('no results-*.json found'); process.exit(2); }
const OUT = path.resolve(opt('out', statSync(inputs[0]).isDirectory() ? inputs[0] : path.dirname(inputs[0]))), EXAMPLES = Math.max(1, Number(opt('examples', 6)) || 6);
mkdirSync(OUT, { recursive: true });

const runs = files.map((f) => JSON.parse(readFileSync(f, 'utf8'))), metas = runs.map((r) => r.meta), byId = new Map();
for (const run of runs) for (const row of run.rows) if (!byId.has(row.id) || (row.picture && !byId.get(row.id).picture)) byId.set(row.id, row);
const rows = [...byId.values()], odd = rows.filter((r) => r.causes && r.causes.length), m0 = metas[0];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(a / b < 0.1 ? 1 : 0)} %` : '-');

// ── tallies ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const windowOf = (r) => { const m = /window (\w+)/.exec(r.title || ''); return m && WINDOWS[m[1]] ? m[1] : null; };
const DIMS = [['axis', 'Axis', (r) => r.axis], ['preset', 'Frame preset', (r) => r.preset], ['tpl', 'Template', (r) => r.tpl || 'no template'], ['board', 'Board', (r) => (r.board || []).join('x')],
  ['size', 'Brick size', (r) => (r.size == null ? 'own' : String(r.size))], ['window', 'Window', windowOf]];
const perAxis = {};
for (const r of rows) { const a = (perAxis[r.axis] ||= { n: 0, odd: 0 }); a.n++; if (r.causes && r.causes.length) a.odd++; }
const causeRows = Object.fromEntries(Object.keys(CAUSES).map((k) => [k, odd.filter((r) => r.causes.some((x) => x.cause === k))]));
const top = (list, fn, n = 8) => { const t = new Map(); for (const r of list) { const k = fn(r); if (k != null) t.set(k, (t.get(k) || 0) + 1); } return [...t].sort((a, b) => b[1] - a[1]).slice(0, n); };

// ── pictures ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const COL = { f: '#efe9d8', t: '#a8d8a0', n: '#f6dfa0', s: '#bcd4f2', w: '#fafafa' };
const LEGEND = `<span class="k" style="background:${COL.f}"></span>frame brick<span class="k" style="background:${COL.t}"></span>stone<span class="k" style="background:${COL.n}"></span>corner fan slice<span class="k" style="background:${COL.s}"></span>window surround<span class="k" style="background:${COL.w}"></span>wall<span class="k" style="background:#ff40ff"></span>flagged<span class="k" style="background:#fff;border:2px dashed #1565c0"></span>window`;
function svg(pic, cause, box, px, label) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, sw = Math.max(w, h) / 500, flagged = new Set(pic.flags[cause] || []), dp = w > 6 ? 2 : 3;
  const inBox = (q) => q.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1) || (Math.min(...q.map((p) => p[0])) <= x1 && Math.max(...q.map((p) => p[0])) >= x0 && Math.min(...q.map((p) => p[1])) <= y1 && Math.max(...q.map((p) => p[1])) >= y0);
  const poly = (p, i) => `<polygon points="${p.q.map(([x, y]) => `${x.toFixed(dp)},${y.toFixed(dp)}`).join(' ')}" fill="${flagged.has(i) ? '#ff40ff' : COL[p.k]}" stroke="${p.k === 'w' ? '#bbb' : '#333'}" stroke-width="${(p.k === 'w' ? 0.6 : 1) * sw}"/>`;
  const order = pic.pieces.map((p, i) => [p, i]).filter(([p]) => inBox(p.q)).sort((a, b) => (a[0].k === 'w' ? 0 : 1) - (b[0].k === 'w' ? 0 : 1) || (flagged.has(a[1]) ? 1 : 0) - (flagged.has(b[1]) ? 1 : 0));
  const win = pic.window ? `<rect x="${pic.window[0]}" y="${pic.window[1]}" width="${pic.window[2] - pic.window[0]}" height="${pic.window[3] - pic.window[1]}" fill="none" stroke="#1565c0" stroke-width="${2 * sw}" stroke-dasharray="${6 * sw},${4 * sw}"/>` : '';
  const board = `<rect x="0" y="0" width="${pic.W}" height="${pic.H}" fill="none" stroke="#c62828" stroke-width="${1.5 * sw}"/>`;
  return `<figure><figcaption>${esc(label)}</figcaption><svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0.toFixed(3)} ${y0.toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}" width="${Math.round(px * Math.min(1, w / h))}" height="${Math.round(px * Math.min(1, h / w))}">${order.map(([p, i]) => poly(p, i)).join('')}${board}${win}</svg></figure>`;
}
function pictures(row, cause) {
  const pic = row.picture; if (!pic) return '';
  const m = 0.03 * Math.max(pic.W, pic.H), whole = [-m, -m, pic.W + m, pic.H + m], out = [];
  if (!pic.partial) out.push(svg(pic, cause, whole, 340, `the whole board, ${pic.W} x ${pic.H} in (red line: the board's edge)`));
  if (pic.zoom && (pic.flags[cause] || []).length) out.push(svg(pic, cause, pic.zoom, 460, 'zoom on the flagged pieces'));
  else if (pic.zoom && pic.partial) out.push(svg(pic, cause, pic.zoom, 460, 'a part of the board (a big lay: the rest is left out)'));
  return `<div class="pics">${out.join('')}</div>`;
}

// ── cards ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CSS = `body{font:14px Segoe UI,Arial,sans-serif;margin:16px;background:#f2f2f2;width:1180px}.card{background:#fff;border:2px solid #222;border-radius:6px;margin:0 0 64px;overflow:hidden}
.card>h2{margin:0;background:#222;color:#fff;padding:10px 14px;font-size:18px;font-weight:600}.card>h3{margin:0;background:#555;color:#fff;padding:8px 14px;font-size:15px;font-weight:600}.body{padding:10px 14px}
table{border-collapse:collapse;margin:6px 0 10px}td,th{border:1px solid #ccc;padding:3px 8px;text-align:left;vertical-align:top;font-size:13px}th{background:#eee}td.n{text-align:right}
.pics{display:flex;gap:18px;align-items:flex-start;margin-top:8px}figure{margin:0}figcaption{font-size:12px;color:#444;margin-bottom:3px}svg{background:#fff;border:1px solid #ccc}
.k{display:inline-block;width:13px;height:13px;vertical-align:-2px;border:1px solid #333;margin:0 4px 0 12px}p{margin:4px 0}.small{font-size:12px;color:#444}`;
const page = (title, cards) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${cards.join('\n')}</body></html>`;
const card = (title, body, h = 'h2') => `<div class="card"><${h}>${esc(title)}</${h}>${body ? `<div class="body">${body}</div>` : ''}</div>`;
const table = (head, lines) => `<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${lines.map((l) => `<tr>${l.map((c, i) => `<td${typeof c === 'number' || (i && /^[\d.]+ ?%?$/.test(String(c))) ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;

function causeCard(k) {
  const L = causeRows[k];
  if (!L.length) return card(`${CAUSES[k]}: 0 cases`, '');
  const where = DIMS.map(([, label, fn]) => [label, top(L, fn, 8).map(([v, n]) => `${v} ${n}`).join(', ')]).filter(([, v]) => v);
  // the rate per axis: how many of the axis' cases show it
  const rate = top(L, (r) => r.axis, 20).map(([a, n]) => [a, n, perAxis[a].n, pct(n, perAxis[a].n)]);
  return card(`${CAUSES[k]}: ${L.length} cases (${pct(L.length, rows.length)} of all)`, `${table(['Axis', 'Cases with it', 'Cases laid', 'Share'], rate)}${table(['Where it shows most', 'Count of cases (top 8)'], where)}`);
}
function exampleCards(k) {
  const L = causeRows[k].filter((r) => r.picture), picked = [], seen = new Set();
  // one per axis first, then one per preset, the worst (largest count) first
  const score = (r) => (r.causes.find((x) => x.cause === k) || {}).n || 0, sorted = [...L].sort((a, b) => score(b) - score(a));
  for (const keyOf of [(r) => r.axis, (r) => `${r.axis}|${r.preset}`, (r) => r.id]) for (const r of sorted) { if (picked.length >= EXAMPLES) break; const key = keyOf(r); if (seen.has(key) || picked.includes(r)) continue; seen.add(key); picked.push(r); }
  return picked.map((r) => {
    const x = r.causes.find((c) => c.cause === k), others = r.causes.filter((c) => c.cause !== k).map((c) => CAUSES[c.cause].split(':')[0]);
    const f = r.facts || {};
    return card(`${CAUSES[k].split(':')[0]}: ${r.title}`, `<p><b>${esc(x.note)}</b>${x.more ? ` (+ ${x.more} more of the same on this board)` : ''}</p>
<p class="small">Case ${esc(r.id)}. Laid: ${f.frame ?? 0} frame, ${f.arch ?? 0} arch, ${f.surround ?? 0} surround, ${f.wall ?? 0} wall pieces${f.bandsKept ? `; bands kept ${f.bandsKept}` : ''}${f.archFit ? `; arch: ${f.archFit}` : ''}; lay ${r.ms ?? '?'} ms.${others.length ? ` Also on this board: ${esc([...new Set(others)].join(', '))}.` : ''}</p>
<p class="small">Colours:${LEGEND}</p>${pictures(r, k)}`, 'h3');
  });
}

// ── the summary card ──────────────────────────────────────────────────────────────────────────────────────────────────
const shardsSeen = metas.map((m) => `${m.label} ${m.shard[0]}/${m.shard[1]}${m.every > 1 ? ` every ${m.every}` : ''} (${m.casesRun} cases, ${m.jobs} job(s), ${m.seconds} s, ${m.node} ${m.platform})`);
const expected = m0.casesInSweep, partialRun = rows.length < expected;
const ms = rows.map((r) => r.ms).filter((v) => Number.isFinite(v)).sort((a, b) => a - b), slowN = ms.filter((v) => v > CHECKS.slowMs).length;
const slowest = rows.filter((r) => Number.isFinite(r.ms)).sort((a, b) => b.ms - a.ms).slice(0, 5).map((r) => `${r.ms} ms: ${r.title || r.id}`);
const probes = rows.filter((r) => r.facts && r.facts.probe);
const probeLine = probes.length
  ? `Probe (${probes.length} lays: Corners Long &amp; short + stones at curve ends + one ornament pick per family, surround Follow): the frame's pieces took ${esc([...new Set(probes.flatMap((r) => r.facts.probe.framePicks))].join(', ') || 'none')}; the surround's pieces took ${esc([...new Set(probes.flatMap((r) => r.facts.probe.surroundPicks))].join(', ') || 'none of the picks')}. Surround piece tags seen: ${esc([...new Set(probes.flatMap((r) => r.facts.surroundTags || []))].join(', ') || 'none (no corner stone, no chain, no curve-end stone, no ornament)')}.`
  : 'Probe lays not in this run.';
const summary = card(`Frame stress sweep: ${rows.length} boards laid, ${odd.length} odd (${pct(odd.length, rows.length)})`, `
<p>Code: ${esc(m0.sha || '?')}. Runs merged: ${esc(shardsSeen.join('; '))}.${partialRun ? ` <b>Partial: ${rows.length} of the sweep's ${expected} cases.</b>` : ''}</p>
<p>Each board is laid twice through the app's own path (settings to bricks, no browser), then checked. Only odd boards are listed. A board can show several causes.</p>
${table(['Cause', 'Boards', 'Share of all', 'Mostly on (axis)'], Object.keys(CAUSES).map((k) => [CAUSES[k], causeRows[k].length, pct(causeRows[k].length, rows.length), top(causeRows[k], (r) => r.axis, 3).map(([a, n]) => `${a} ${n}`).join(', ')]))}
${table(['Axis', 'What it varies', 'Boards laid', 'Odd', 'Share'], m0.axes.filter((a) => perAxis[a.id]).map((a) => [a.id, a.what, perAxis[a.id].n, perAxis[a.id].odd, pct(perAxis[a.id].odd, perAxis[a.id].n)]).concat(perAxis.projects ? [['projects', 'Saved projects, laid as a load lays them', perAxis.projects.n, perAxis.projects.odd, pct(perAxis.projects.odd, perAxis.projects.n)]] : []))}
<p><b>Lay time.</b> Median ${ms.length ? ms[Math.floor(ms.length / 2)] : '?'} ms; ${slowN} board(s) over ${CHECKS.slowMs} ms (the faster of two lays; other jobs on the PC stretch it). Slowest: ${esc(slowest.join(' | '))}.</p>
<p><b>Window surround.</b> ${probeLine}</p>
<p><b>Not tested, and why.</b> Window shape round / arch / odd and several windows: the app's inset window is one rectangle (core/inset-window.js), so only rectangles are laid (tiny to near the board, tall, wide, off-centre, on an edge, past the board). Stones at curve ends on the surround: a rectangle has no curve end.${m0.projects ? '' : ' Saved "claude N" projects: they live in the cloud only; export them to a folder and pass --projects &lt;folder&gt; to lay them.'}</p>
<p class="small">Rules: needle = a narrow end over ${CHECKS.needleOver} x the short grain (a third of the frame brick's height); sliver = no room for a disc that wide; brick bit = under a quarter of its row's median area; overlap over ${CHECKS.overlapSqIn} sq in; gap = largest bare patch over 5 % of a wall brick face; jump = ${CHECKS.jumpDWIn} in wider moves the piece count over ${100 * CHECKS.jumpCountShare} % or the laid area over ${100 * CHECKS.jumpAreaShare} %. Ranges read from the app: brick size ${m0.ranges.size.min} - ${m0.ranges.size.max} in, offset ${m0.ranges.offset.min} - ${m0.ranges.offset.max} in, joint width 0 - ${m0.ranges.groutWidth.max}, depth 0 - ${m0.ranges.groutDepth.max}.</p>`);

const causesHit = Object.keys(CAUSES).filter((k) => causeRows[k].length), written = [];
const put = (name, html) => { writeFileSync(path.join(OUT, name), html); written.push(name); };
put('frame-stress-summary.html', page('Frame stress sweep: summary', [summary, ...Object.keys(CAUSES).map(causeCard)]));
causesHit.forEach((k, i) => put(`frame-stress-${String(i + 1).padStart(2, '0')}-${k}.html`, page(`Frame stress sweep: ${CAUSES[k]}`, [causeCard(k), ...exampleCards(k)])));
writeFileSync(path.join(OUT, 'frame-stress-odd.json'), JSON.stringify({ metas, cases: rows.length, odd: odd.map(({ picture, ...r }) => r) }));
console.log(`[frame-stress] ${rows.length} cases, ${odd.length} odd; causes: ${causesHit.map((k) => `${k} ${causeRows[k].length}`).join(', ') || 'none'}`);
console.log(`[frame-stress] wrote ${written.length} page(s) + frame-stress-odd.json to ${OUT}`);

// ── PNGs (optional): this script's own headless Chrome, stopped at the end ────────────────────────────────────────────
if (args.includes('--png')) {
  const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (!existsSync(CHROME)) { console.log(`[frame-stress] --png skipped: no Chrome at ${CHROME} (set CHROME)`); process.exit(0); }
  const port = 9700 + Math.floor(Math.random() * 200), profile = mkdtempSync(path.join(os.tmpdir(), 'frame-stress-chrome-')), sleep = (t) => new Promise((r) => setTimeout(r, t));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  try {
    let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ } if (!wsUrl) await sleep(250); }
    if (!wsUrl) throw new Error('Chrome did not start');
    const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map(); ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable');
    for (const name of written) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1230, height: 800, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: 'file:///' + path.join(OUT, name).replace(/\\/g, '/') }); await sleep(1500);
      const m = await send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true }), h = Math.min(16000, m.result.result.value);
      await send('Emulation.setDeviceMetricsOverride', { width: 1230, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(500);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(path.join(OUT, name.replace(/\.html$/, '.png')), Buffer.from(r.result.data, 'base64')); console.log(`[frame-stress] png ${name.replace(/\.html$/, '.png')} (${h} px)`);
    }
    ws.close();
  } finally { try { chrome.kill(); } catch { /* gone */ } await sleep(400); try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome still letting go */ } }
  process.exit(0);
}
