// Phone mockups (390 px, Full tier) of the main app's Bricks card -- Wall and Brick frame layer blocks -- with the proposed
// icons injected FOR DISPLAY ONLY (Runtime.evaluate on the live page; nothing is written to the repo).
// A = an icon left of each row label; B = icons on the section heads only.
// Usage: node mock_shots.mjs <worktree root> <outdir> [http port] [cdp port] [probe]
// Serves bspline-frame-builder/ (tools/brick-matrix/serve.py), headless Chrome, fresh storage, seeded Math.random.
// Kills only the server + Chrome it started (by PID, with their trees).
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path'; import os from 'node:os';
const ROOT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]);
const HP = process.argv[4] || '18791', CDP = Number(process.argv[5] || 19791), PROBE = process.argv[6] === 'probe';
const W = 390, H = 844;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `brick-icons-mock-${CDP}-${Date.now()}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { for (const p of [chrome, server]) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const metrics = (h) => send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 2, mobile: true });
await metrics(H); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0) return; } };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
await ev(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise(r=>setTimeout(r,700)); })()`);
const CARD = (kind) => ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
  const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) { await s.addStackFeature('brick'); await new Promise(r=>setTimeout(r,2500)); }
  const l = ${JSON.stringify(kind)} ? (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(kind)}) : null;
  await s.selectSidebarRow('bricks', l ? l.id : null); await new Promise(r=>setTimeout(r,1500)); return l ? l.id : 'bricks'; })()`);
await CARD(null); await settle();

const unfold = () => ev(`(async()=>{ const c=document.getElementById('layerStackCard'); for (const g of c.querySelectorAll('.layer-card-group.is-folded')) { (g.querySelector('.layer-card-group-head, .layer-card-group-title')||g).click(); await new Promise(r=>setTimeout(r,400)); }
  return [...c.querySelectorAll('.layer-card-group')].map(g=>g.dataset.cardGroup+':'+(g.classList.contains('is-folded')?'folded':'open')).join(' '); })()`);
const facts = () => ev(`(()=>{ const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'; const c=document.getElementById('layerStackCard');
  return JSON.stringify([...c.querySelectorAll('.layer-card-group')].filter(vis).map(g=>({ g: g.dataset.cardGroup, title: g.querySelector('.layer-card-group-title')?.textContent.trim(),
    rows: [...g.querySelectorAll('.panel-body > [id], [data-card-row-wrap]')].filter(vis).map(r=>r.id || 'card:'+r.dataset.cardRowWrap) }))); })()`);
const tallShot = async (name) => {
  const box = async () => JSON.parse(await ev(`(()=>{ const e=document.getElementById('layerStackCard'); const r=e.getBoundingClientRect(); const lh=document.getElementById('layerStackCardLayerHead'); const top=lh ? lh.getBoundingClientRect().top : r.top; return JSON.stringify({ x: r.left, y: top + scrollY, w: r.width, h: r.bottom - top }); })()`));
  let b = await box(); await metrics(Math.max(H, Math.ceil(b.y + b.h + 40))); await sleep(500);
  await ev(`(()=>{ const e=document.getElementById('layerStackCard'); for (let p=e; p; p=p.parentElement) { if (p.scrollHeight > p.clientHeight + 2) p.scrollTop = 0; } window.scrollTo(0,0); })()`); await sleep(300);
  b = await box();
  const hidden = await ev(`(()=>{ const e=document.getElementById('layerStackCard'); let worst=0; for (let p=e.parentElement; p; p=p.parentElement) { const s=getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) { const pr=p.getBoundingClientRect(), er=e.getBoundingClientRect(); worst=Math.max(worst, er.bottom - pr.bottom); } } return worst; })()`);
  if (hidden > 2) { await metrics(Math.ceil(b.y + b.h + 40 + hidden)); await sleep(500); b = await box(); }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(W, b.w), height: b.h, scale: 1 } });
  const f = path.join(OUT, `${name}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f, Math.round(b.h));
  await metrics(H); await sleep(300);
};
const out = { errors };
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,900)); })()`);
for (const t of ['easy', 'full']) {
  await tier(t);
  for (const [name, kind] of [['feature', null], ['wall', 'wall'], ['frame', 'frame'], ['strokes', 'brush']]) {
    await CARD(kind); await sleep(800);
    if (kind === 'frame') { await ev(`(async()=>{ const b = await import('/b-spline-gen/html/main/brick-panel.js'); b.setFrameBandPreset('plain_soldier_2'); })()`); await settle(); await CARD(kind); await sleep(1200); }
    await unfold(); await sleep(1200); out[`${t}_${name}_groups`] = await unfold();
    out[`${t}_${name}`] = JSON.parse(await facts());
    out[`${t}_${name}_icons`] = await ev(`document.getElementById('layerStackCard').querySelectorAll('.brick-row-icon').length`);
    await tallShot(`phone390_${t}_${name}`);
  }
}
writeFileSync(path.join(OUT, 'shots_facts.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.errors), Object.entries(out).filter(([k]) => k.endsWith('_icons')).map(([k, v]) => k + '=' + v).join(' '));
ws.close(); stop(); await sleep(800); try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
process.exit(0);
