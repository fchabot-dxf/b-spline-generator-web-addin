// Generate-button reachability probe (owner 2026-12-27, iPad Easy on Texture: "Generate button disappeared").
// Usage: node tools/repro/generate_reach_probe.mjs <repo root> <outdir> [http port] [cdp port]
// Fresh storage, Math.random seeded; 390x844, 695x1000, 820x1180 (touch) and 1400x900: every Easy tab, then Full. "reachable" =
// #btnRandomSeed or its Easy stand-in #easyAction_btnRandomSeed has a box, is displayed, on screen, not clipped, and is the
// element hit at its centre. Then a board with Bricks: #brickGenerate (the editor Brick panel's, not on the main page).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, openSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const ROOT = path.resolve(process.argv[2]);
const OUT = path.resolve(process.argv[3]); const HP = process.argv[4] || '8991', CDP = Number(process.argv[5] || 9601);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `gen-btn-probe-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const log = openSync(path.join(OUT, 'spawn.log'), 'a');
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: ['ignore', log, log], windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await sleep(2500);
}
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const openTab = (t) => ev(`(async()=>{ const b=document.querySelector('#easyTabs .easy-tab[data-tab=${JSON.stringify(t)}]'); if(!b) return 'no tab'; b.click(); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
// every visible button that would generate: the pinned #btnRandomSeed, or an Easy proxy whose target is it
const FIND = `JSON.stringify((()=>{
  const info=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(), cs=getComputedStyle(e);
    let clip=false; for(let p=e.parentElement;p;p=p.parentElement){ const pc=getComputedStyle(p); if(/hidden|auto|scroll|clip/.test(pc.overflowY+pc.overflowX)){ const q=p.getBoundingClientRect(); if(r.bottom<=q.top||r.top>=q.bottom||r.right<=q.left||r.left>=q.right){clip=true;break;} } }
    const onScreen=r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
    const hit=onScreen?document.elementFromPoint(Math.min(innerWidth-1,Math.max(0,r.left+r.width/2)),Math.min(innerHeight-1,Math.max(0,r.top+r.height/2))):null;
    return { id:e.id||e.className, text:e.textContent.trim().replace(/\\s+/g,' ').slice(0,30), x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height), display:cs.display, vis:cs.visibility, clip, onScreen, hitSelf: !!hit && (hit===e||e.contains(hit)) }; };
  const seed=document.getElementById('btnRandomSeed');
  const proxies=[...document.querySelectorAll('#easyAction_btnRandomSeed')];
  const usable=(i)=>i&&i.w>0&&i.h>0&&i.display!=='none'&&i.vis!=='hidden'&&!i.clip&&i.onScreen&&i.hitSelf;
  const s=info(seed), ps=proxies.map(info);
  return { tier: document.body.dataset.uiTier, W: innerWidth, H: innerHeight, tab: document.querySelector('#easyTabs .easy-tab[aria-selected=true], #easyTabs .easy-tab.active')?.dataset.tab||null, seed: s, proxies: ps, reachable: usable(s)||ps.some(usable) };
})())`;
const results = [];
const SIZES = [[390, 844, true], [695, 1000, true], [820, 1180, true], [1400, 900, false]];
for (const [w, h, mobile] of SIZES) {
  await load(w, h, mobile);
  for (const t of ['easy', 'full']) {
    await tier(t);
    if (t === 'easy') {
      const tabs = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#easyTabs .easy-tab')].map(b=>b.dataset.tab))`));
      for (const tab of tabs) { await openTab(tab); const r = JSON.parse(await ev(FIND)); r.tab = tab; results.push(r); console.log(w, t, tab, 'reachable', r.reachable); await shot(`${w}_${t}_${tab}`); }
    } else { const r = JSON.parse(await ev(FIND)); results.push(r); console.log(w, t, 'reachable', r.reachable, JSON.stringify(r.seed)); await shot(`${w}_${t}`); }
  }
}
// a board with Bricks: the brick Generate button, Full then Easy (Features tab > layers)
const BRICK = `JSON.stringify((()=>{ const e=document.getElementById('brickGenerate'); if(!e) return {missing:true}; const r=e.getBoundingClientRect(), cs=getComputedStyle(e);
  return { w:Math.round(r.width), h:Math.round(r.height), x:Math.round(r.left), y:Math.round(r.top), display:cs.display, vis:cs.visibility, disabled:e.disabled, text:e.textContent.trim().slice(0,30) }; })())`;
await load(820, 1180, true); await tier('full');
console.log('add brick', await ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
  const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick');
  await s.selectSidebarRow('bricks', null); await new Promise(r=>setTimeout(r,2500)); return s.stackItems().map(i=>i.type).join(','); })()`));
await ev(`(()=>{ const e=document.getElementById('brickGenerate'); if(e) e.scrollIntoView({block:'center'}); return 1; })()`); await sleep(500);
const bf = JSON.parse(await ev(BRICK)); results.push({ brickFull: bf }); console.log('brick full', JSON.stringify(bf)); await shot('820_full_bricks');
await tier('easy'); await ev(`(async()=>{ (await import('/b-spline-gen/html/main/easy-view.js')).openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,1200)); const e=document.getElementById('brickGenerate'); if(e) e.scrollIntoView({block:'center'}); return 1; })()`); await sleep(500);
const be = JSON.parse(await ev(BRICK)); results.push({ brickEasy: be, seed: JSON.parse(await ev(FIND)) }); console.log('brick easy', JSON.stringify(be)); await shot('820_easy_bricks');
writeFileSync(`${OUT}/facts.json`, JSON.stringify(results, null, 2));
stop(); process.exit(0);
