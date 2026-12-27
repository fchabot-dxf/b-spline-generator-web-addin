// brick-relief-ratio, ONE-SHOT recipe (Fred 2026-12-27 on Claude 64: "Keep the hood, lowered"): move a board saved on the
// 'absolute' relief rule onto the 1.25x rule WITHOUT laying its bricks again -- a re-lay of Claude 64 no longer lays its
// arch's hood at all. Not an app feature: it runs headless on the real app, prints per band before / after, and NEVER
// saves (the project is read with one GET, the page cannot reach the cloud). The save is a person's (the owner's yes).
//
// What it does on the loaded board (the console recipe, step 2 below):
//   1. each laid Wall / Frame piece's stored height offset (data-brick-height-offset, what the brick height mask reads,
//      editor/editor-brick-height-mask.js) gives back its relief TAG: on the absolute rule a tagged piece sits exactly
//      RELIEF_LEVELS (+-1/8 in) off its own jitter (+-0.015 in), so round(offset / 0.125) is the tag;
//   2. the app's own rule (core/bricks/band-motif.js ratioRelief -- the one engine.js applies to a new board) turns each
//      element's pieces into the ratio levels: the frame (arch included) raised at Max Height, plain one step down,
//      recessed two; the wall as an element that raises nothing. Each piece keeps its own jitter;
//   3. reliefRule = 'ratio' (P.brickSettings and the Wall / Frame records' laid settings, so the records say what the
//      pieces are), then one editor commit (editor/editor-commit.js commitEdit: P.editorSvg re-serialized, masks redone);
//   4. the check: the board as a save would write it (persistableP) loaded again -- no re-lay, the same pieces and
//      offsets, still 'ratio'.
//
//   node tools/repro/relief_ratio_relevel.mjs ["claude 64"] [--api https://...] [--port 9681]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const NAME = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) || 'claude 64';
const API = opt('--api', 'https://projects-dansemur.dansemur.workers.dev').replace(/\/+$/, '');
const CDP_PORT = Number(opt('--port', 9681));
const HTTP_PORT = CDP_PORT + 1;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const res = await fetch(`${API}/projects/${encodeURIComponent(NAME)}`); // read only
if (!res.ok) { console.log(`GET ${NAME}: HTTP ${res.status}`); process.exit(1); }
const snapText = await res.text();

const PROFILE = join(tmpdir(), `relief-ratio-relevel-${CDP_PORT}`);
mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [join(ROOT, 'tools', 'brick-matrix', 'serve.py'), String(HTTP_PORT)],
  { cwd: join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  'about:blank'], { stdio: 'ignore', windowsHide: true });
const errors = [];
let ws = null;
let exitCode = 0;
try {
  let wsUrl = null;
  for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ } }
  if (!wsUrl) throw new Error('no CDP');
  ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJS = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) errors.push('EVAL: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n')[0]); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] }); // the page can neither read nor write the cloud
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 820, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/b-spline-gen/html/bspline_gen_palette.html` });
  for (let i = 0; i < 60; i++) { await sleep(500); if (await evalJS('!!(window.svgEditor && window.__preview)')) break; }
  await sleep(3000);
  await evalJS(`window.__snap = ${snapText}; 1`);
  await evalJS(`(async () => {
    const { rebuild } = await import('./core/engine.js');
    const W = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__idle = async () => { let quiet = 0; for (let t = 0; t < 600 && quiet < 8; t++) { await W(250); quiet = rebuild.isRebuilding ? 0 : quiet + 1; } };
    // every laid piece as the saved drawing holds it: tag, id, geometry, offset (document order)
    window.__pieces = (svgText) => { const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
      return [...doc.querySelectorAll('[data-brick-gen="1"]')].map((n) => [n.getAttribute('data-brick'), n.getAttribute('data-brick-id'), n.getAttribute('points'), n.getAttribute('data-brick-height-offset')].join('|')); };
    window.__bands = async () => {
      const { P } = await import('./core/state.js');
      const L = (window.svgEditor._layers || []).find((l) => l && l._brickMask);
      const M = L && L._brickMask, depth = L && L._brickDepth, nx = M && M.nx, nz = M && M.nz, Wd = P.widthIn, Hd = P.heightIn;
      const pip = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
      const groups = {};
      for (const el of document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"], [data-brick-gen="1"][data-brick="wall"]')) {
        const part = el.getAttribute('data-brick-arch'), band = el.getAttribute('data-brick-band');
        const key = el.getAttribute('data-brick') === 'wall' ? 'wall' : band != null ? 'band ' + band + (part ? ' (' + part + ')' : '') : (part || 'frame');
        const g = groups[key] || (groups[key] = { off: [], top: [] });
        g.off.push(Number(el.getAttribute('data-brick-height-offset')) || 0);
        if (!M || !el.getAttribute('points')) continue;
        const pts = el.getAttribute('points').trim().split(/\\s+/).map((s) => s.split(',').map(Number));
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const i0 = Math.max(0, Math.floor(Math.min(...xs) / Wd * (nx - 1))), i1 = Math.min(nx - 1, Math.ceil(Math.max(...xs) / Wd * (nx - 1)));
        for (let i = i0; i <= i1; i++) for (let j = 0; j < nz; j++) {
          const x = i / (nx - 1) * Wd, y = Hd * (1 - j / (nz - 1)); // the mask's own grid (editor-brick-height-mask.js)
          if (y < Math.min(...ys) || y > Math.max(...ys) || !pip(x, y, pts)) continue;
          const k = j * nx + i; if (M.isStamped[k]) g.top.push(M.body[k] * depth);
        }
      }
      const q = (a, f) => { if (!a.length) return null; const s = [...a].sort((u, v) => u - v); return +s[Math.min(s.length - 1, Math.floor(f * (s.length - 1)))].toFixed(4); };
      const maxIn = P.brickSettings.reliefIn;
      const rows = Object.entries(groups).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([key, g]) => ({
        band: key, pieces: g.off.length, levelIn: +(maxIn + q(g.off, 0.5)).toFixed(4), lowIn: +(maxIn + q(g.off, 0)).toFixed(4), highIn: +(maxIn + q(g.off, 1)).toFixed(4),
        carvedMedianIn: q(g.top, 0.5), carvedP90In: q(g.top, 0.9) }));
      return { reliefRule: P.brickSettings.reliefRule, maxHeightIn: maxIn, rows };
    };
    return 1;
  })()`);
  await evalJS(`(async () => { const { applySnapshot } = await import('./main/snapshot-manager.js');
    await applySnapshot(window.__snap, window.__preview, { source: 'load' }); await window.__idle(); return 1; })()`);
  const before = await evalJS('window.__bands()');

  // ---- THE RECIPE (steps 1-3) ----
  const recipe = JSON.parse(await evalJS(`(async () => {
    const { P } = await import('./core/state.js');
    const { RELIEF_LEVELS, reliefRuleOf } = await import('./core/bricks/library.js');
    const { ratioRelief, raisesAny } = await import('./core/bricks/band-motif.js');
    const { commitEdit } = await import('./editor/editor-commit.js');
    const editor = window.svgEditor;
    if (reliefRuleOf(P.brickSettings) !== 'absolute') return JSON.stringify({ refused: 'the board is on the ' + reliefRuleOf(P.brickSettings) + ' rule, not absolute' });
    const M = Number(P.brickSettings.reliefIn), LIFT = RELIEF_LEVELS.raised, JITTER_MAX = 0.03;
    const nodes = [...editor._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick-height-offset]')]
      .filter((n) => n.getAttribute('data-brick') === 'frame' || n.getAttribute('data-brick') === 'wall');
    const tagged = nodes.map((n) => { const off = Number(n.getAttribute('data-brick-height-offset')) || 0, k = Math.round(off / LIFT);
      return { n, kind: n.getAttribute('data-brick'), heightOffset: off, relief: k > 0 ? 'raised' : k < 0 ? 'recessed' : null, bad: Math.abs(off - k * LIFT) > JITTER_MAX || Math.abs(k) > 1 }; });
    const bad = tagged.filter((t) => t.bad);
    if (bad.length) return JSON.stringify({ refused: bad.length + ' pieces are not one relief level off their jitter', sample: bad.slice(0, 3).map((t) => t.heightOffset) });
    const counts = {};
    for (const kind of ['frame', 'wall']) {
      const mine = tagged.filter((t) => t.kind === kind);
      const raises = kind === 'frame' && raisesAny(mine);
      const out = ratioRelief(mine.map((t) => ({ relief: t.relief || undefined, heightOffset: t.heightOffset })), M, raises);
      mine.forEach((t, i) => { if (out[i].heightOffset !== t.heightOffset) t.n.setAttribute('data-brick-height-offset', String(out[i].heightOffset)); });
      counts[kind] = { pieces: mine.length, raises, raised: mine.filter((t) => t.relief === 'raised').length, recessed: mine.filter((t) => t.relief === 'recessed').length };
    }
    // the records' laid settings say what the pieces now are (a string swap: the key keeps its exact serialization)
    let records = 0;
    for (const rec of editor._sketchLayer.node.querySelectorAll('[data-brick-record]')) {
      for (const attr of ['data-brick-laid', 'data-brick-settings']) {
        const v = rec.getAttribute(attr);
        if (v && v.includes('"reliefRule":"absolute"')) { rec.setAttribute(attr, v.split('"reliefRule":"absolute"').join('"reliefRule":"ratio"')); records++; }
      }
    }
    P.brickSettings.reliefRule = 'ratio';
    commitEdit(editor);
    await window.__idle();
    return JSON.stringify({ counts, recordAttrsUpdated: records });
  })()`) || '{}');
  console.log('RECIPE', JSON.stringify(recipe));
  if (recipe.refused) { exitCode = 2; throw new Error('refused: ' + recipe.refused); }
  const after = await evalJS('window.__bands()');

  // ---- step 4: load the board as a save would write it -- no re-lay, the same pieces ----
  const check = JSON.parse(await evalJS(`(async () => {
    const { P, persistableP } = await import('./core/state.js');
    const { applySnapshot } = await import('./main/snapshot-manager.js');
    const saved = JSON.parse(JSON.stringify(persistableP()));
    const a = window.__pieces(saved.editorSvg || '');
    await applySnapshot({ P: saved, preDelta: null, postDelta: null, extraThickenThinMask: null }, window.__preview, { source: 'load' });
    await window.__idle();
    const b = window.__pieces(P.editorSvg || '');
    const live = [...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick-gen="1"]')].map((n) => [n.getAttribute('data-brick'), n.getAttribute('data-brick-id'), n.getAttribute('points'), n.getAttribute('data-brick-height-offset')].join('|'));
    const diff = (x, y) => x.length !== y.length ? 'count ' + x.length + ' vs ' + y.length : x.findIndex((v, i) => v !== y[i]);
    return JSON.stringify({ reliefRule: P.brickSettings.reliefRule, savedPieces: a.length, reloadedPieces: b.length, livePieces: live.length,
      sameSavedSvg: a.length > 0 && a.join('\\n') === b.join('\\n'), sameLiveCanvas: a.join('\\n') === live.join('\\n'), firstDiff: diff(a, live) });
  })()`) || '{}');
  const reloaded = await evalJS('window.__bands()');

  const print = (label, r) => {
    if (!r) { console.log(label, 'n/a'); return; }
    console.log(`${label}: reliefRule ${r.reliefRule}, Max Height ${r.maxHeightIn} in`);
    r.rows.forEach((x, i, a) => {
      const nx = a[i + 1] && /^band/.test(a[i + 1].band) && /^band/.test(x.band) ? `  x${(Math.max(x.levelIn, a[i + 1].levelIn) / Math.min(x.levelIn, a[i + 1].levelIn)).toFixed(3)} vs next band` : '';
      console.log(`  ${x.band.padEnd(18)} ${String(x.pieces).padStart(4)} pieces  level ${x.levelIn.toFixed(4)} in (${x.lowIn.toFixed(4)} - ${x.highIn.toFixed(4)})  carved median ${x.carvedMedianIn} / p90 ${x.carvedP90In}${nx}`);
    });
  };
  print('BEFORE', before);
  print('AFTER (re-levelled, not re-laid)', after);
  print('RELOADED (as a save would write it)', reloaded);
  console.log('CHECK', JSON.stringify(check));
  if (!check.sameSavedSvg || !check.sameLiveCanvas || check.reliefRule !== 'ratio') exitCode = 3;
  console.log(exitCode ? 'NOT CLEAN -- do not save' : 'CLEAN: a save now keeps these pieces; nothing was saved');
} catch (e) {
  console.log('STOPPED', e.message);
  exitCode = exitCode || 1;
} finally {
  if (errors.length) console.log('PAGE ERRORS', JSON.stringify(errors.slice(0, 8)));
  try { ws && ws.close(); } catch { /* closed */ }
  chrome.kill(); server.kill(); // only the two processes this script started
}
process.exit(exitCode);
