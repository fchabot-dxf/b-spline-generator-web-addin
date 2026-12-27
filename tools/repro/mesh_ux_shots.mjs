// Mesh UX shots (2026-12-27): the Easy Mesh card and the "+ Add feature > Mesh" sheet at 390 px, headless.
// Usage: node tools/repro/mesh_ux_shots.mjs <outdir> <http port> <cdp port> <tag>   (tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>)
// *workers.dev* and every library host are blocked / answered 404 (nothing leaves the machine).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9681), TAG = process.argv[5] || 'shot';
const W = 390, H = 844;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `mesh-ux-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(500); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Fetch.requestPaused') ws.send(JSON.stringify({ id: ++id, method: 'Fetch.failRequest', params: { requestId: m.params.requestId, errorReason: 'ConnectionRefused' } }));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Fetch.enable', { patterns: [{ urlPattern: '*3d-api.si.edu*' }, { urlPattern: '*api.smk.dk*' }] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})();' });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const shot = async (name, clipSel = null) => {
  const params = { format: 'png' };
  if (clipSel) { const c = await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(clipSel)}); if(!e) return null; const r=e.getBoundingClientRect(); return JSON.stringify({x:Math.max(0,r.left),y:Math.max(0,r.top),width:Math.min(r.width,innerWidth),height:Math.min(r.height,3000),scale:1}); })()`); if (c) { params.clip = JSON.parse(c); params.captureBeyondViewport = true; } }
  const s = await send('Page.captureScreenshot', params); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f);
};
const unclip = (sel) => ev(`(()=>{ const a=document.querySelector(${JSON.stringify(sel)}); window.__u=[]; if(!a) return 0; for (let n=a.parentElement; n && n!==document.documentElement; n=n.parentElement) { window.__u.push([n,n.style.cssText]); n.style.setProperty('overflow','visible','important'); n.style.setProperty('max-height','none','important'); n.style.setProperty('height','auto','important'); } return 1; })()`);
const reclip = () => ev(`(()=>{ for (const [n,c] of (window.__u||[]).reverse()) n.style.cssText=c; return 1; })()`);
const ST = `await import('/b-spline-gen/html/core/state.js')`, SP = `await import('/b-spline-gen/html/main/stl-panel.js')`, LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
try {
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 160 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await sleep(2500);
  const recId = await ev(`(async()=>{ const P=${SP}; const t=(a,b,c)=>[...a,...b,...c]; const A=[-5,-5,0],B=[5,-5,0],C=[5,5,0],D=[-5,5,0],T=[0,0,4];
    const rec=P.addStlFromSoup(Float32Array.from([t(A,B,T),t(B,C,T),t(C,D,T),t(D,A,T),t(A,C,B),t(A,D,C)].flat()),'Pyramid'); await new Promise(r=>setTimeout(r,2500)); return rec.id; })()`);
  console.log('rec', recId);
  await ev(`(async()=>{ document.getElementById('uiTierEasy')?.click(); await new Promise(r=>setTimeout(r,800)); const V=await import('/b-spline-gen/html/main/easy-view.js'); V.openEasySection && V.openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
  await ev(`(async()=>{ const S=${LS}; await S.selectSidebarRow('stl:'+${JSON.stringify(recId)}, null); await new Promise(r=>setTimeout(r,1000)); const P=${SP}; if (P.openStlId()!==${JSON.stringify(recId)}) P.toggleStlCard(${JSON.stringify(recId)}); await new Promise(r=>setTimeout(r,800));
    for (const g of document.querySelectorAll('#stlActive .stl-group.collapsed')) g.querySelector('.stl-group-head').click(); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
  const facts = JSON.parse(await ev(`(()=>{ const a=document.getElementById('stlActive'); const vis=(e)=>!!e && e.getClientRects().length>0; if(!a) return 'null';
    const ctrls=[...a.querySelectorAll('input,button,select')].filter(vis); const small=ctrls.filter(e=>{ const q=e.getBoundingClientRect(); return e.type!=='range' && (q.height<28||q.width<28); }).map(e=>(e.id||e.type)+':'+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height));
    return JSON.stringify({ tier: document.body.dataset.uiTier, height: Math.round(a.getBoundingClientRect().height), visibleControls: ctrls.length, sliders: [...a.querySelectorAll('input[type=range]')].filter(vis).length, small }); })()`) || 'null');
  console.log('card', JSON.stringify(facts));
  console.log('stock', await ev(`(async()=>{ const g=()=>document.getElementById('stlStock')?.textContent; const a=g(); document.getElementById('stlFit')?.click(); await new Promise(r=>setTimeout(r,3500)); return JSON.stringify({ afterInsert: a, depthAfterInsert: document.getElementById('stl_zScale')?.value, afterFitButton: g() }); })()`));
  await unclip('#stlActive'); await shot('card_easy', '#layerStackCard'); await reclip();
  // the sheet from '+ Add feature > Mesh'
  await ev(`(async()=>{ document.querySelector('.stl-lib-overlay')?.remove(); document.getElementById('layerStackAddBtn')?.click(); await new Promise(r=>setTimeout(r,700)); document.getElementById('layerStackAdd_stl')?.click(); await new Promise(r=>setTimeout(r,3000)); return 1; })()`);
  const sheet = await ev(`(()=>{ const s=document.querySelector('.stl-lib-window'); const d=document.getElementById('stlLibDevice'); const q=d&&d.getBoundingClientRect(); return JSON.stringify({ sheet: !!s, device: !!d, deviceH: q && Math.round(q.height), status: document.getElementById('stlLibStatus')?.textContent, notes: document.getElementById('stlLibNotes')?.textContent }); })()`);
  console.log('sheet', sheet);
  await shot('add_mesh_sheet');
  writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ card: facts, sheet: JSON.parse(sheet) }, null, 1));
} finally { try { process.kill(chrome.pid); } catch {} ws.close(); }
process.exit(0);
