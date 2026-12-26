// Easy-mode design (2026-12-26): reference shots of today's main app + a per-panel control inventory, measured in the
// real app. Usage: node tools/repro/easy_mode_inventory.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Fresh board (storage cleared, Math.random
// seeded). Phone 390x844 and desktop 1280x800: the first look; every branch + every section + every sub-fold open, with
// Anatomy and Plant styles picked so their rows show (display only, the board is a scratch one); a count per section of
// sliders / number fields / selects / checkboxes / segmented groups / buttons, and their labels; then crops of the
// Terrain Texture, Terrain Shape and Flat Border panels open (the "before" of the mockups).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9581);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `easy-mode-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(800);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
// open every branch, then every section header and sub-fold inside the sidebar
const openAll = () => ev(`(()=>{for (const b of document.querySelectorAll('.sidebar-branch-label')) if (b.getAttribute('aria-expanded')!=='true') b.click();
  for (let pass=0; pass<3; pass++) for (const h of document.querySelectorAll('.cad-sidebar .panel-header.collapsed')) window.togglePanel(h); return true;})()`);
const openOnly = (key) => ev(`(()=>{for (const b of document.querySelectorAll('.sidebar-branch-label')) if (b.getAttribute('aria-expanded')!=='true') b.click();
  for (const h of document.querySelectorAll('.cad-sidebar .cad-sidebar-sections > .sidebar-branch .panel > .panel-header')) { const own = h.parentElement.classList.contains(${JSON.stringify(key)}); if (own === h.classList.contains('collapsed')) { try { window.togglePanel(h); } catch (_) {} } }
  for (const h of document.querySelectorAll('.cad-sidebar .panel.' + ${JSON.stringify(key)} + ' .panel-sub > .panel-header.collapsed')) window.togglePanel(h);
  const p=document.querySelector('.cad-sidebar .panel.'+${JSON.stringify(key)}); if(!p) return JSON.stringify({missing:true}); p.scrollIntoView({block:'start'}); const r=p.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height});})()`).then(s => JSON.parse(s));
const pickStyle = (sel) => ev(`(()=>{const s=document.getElementById(${JSON.stringify(sel)}); if(!s||s.options.length<2) return null; s.value=s.options[1].value; s.dispatchEvent(new Event('change',{bubbles:true})); return s.value;})()`);
// the inventory: per section, the visible controls (a slider + its number box count once, as one setting)
const INVENTORY = `(()=>{try{const vis=(e)=>{if(e.closest('[hidden]'))return false; const cs=getComputedStyle(e); return e.getClientRects().length>0 && cs.visibility!=='hidden';};
  const out={};
  for (const p of document.querySelectorAll('.cad-sidebar .panel')) { const key=[...p.classList].find(c=>c.startsWith('panel-')&&!['panel-body','panel-header','panel-sub'].includes(c)); if(!key||p.classList.contains('panel-sub')) continue;
    const c={sliders:0,numbers:0,selects:0,checks:0,segmented:0,buttons:0,total:0,labels:[]};
    const lab=(e)=>{const row=e.closest('[data-anatomy-control],[data-plant-control],div'); const l=(e.id&&document.querySelector('label[for="'+e.id+'"]'))||e.closest('label')||(row&&row.previousElementSibling&&row.previousElementSibling.tagName==='LABEL'?row.previousElementSibling:null); return (l?l.textContent:e.title||e.id||'').replace(/\\s+/g,' ').trim().slice(0,40);};
    for (const e of p.querySelectorAll('input,select,button,.relief-toggle,.segmented-group')) { if(!vis(e)) continue;
      if (e.matches('.relief-toggle,.segmented-group')) { c.segmented++; c.labels.push('['+(e.getAttribute('aria-label')||e.id)+']'); continue; }
      if (e.closest('.relief-toggle,.segmented-group')) continue;
      if (e.matches('.panel-pin,.panel-reset,.filter-tweaks-reset') || e.closest('.panel-header')) continue;
      if (e.type==='range') { c.sliders++; c.labels.push(lab(e)); continue; }
      if (e.type==='number') { if (e.closest('.cad-slider-row') && e.closest('.cad-slider-row').querySelector('input[type=range]')) continue; c.numbers++; c.labels.push(lab(e)); continue; }
      if (e.tagName==='SELECT') { c.selects++; c.labels.push(lab(e)); continue; }
      if (e.type==='checkbox') { c.checks++; c.labels.push(lab(e)); continue; }
      if (e.type==='file'||e.type==='hidden') continue;
      if (e.tagName==='BUTTON') { c.buttons++; c.labels.push('<'+e.textContent.replace(/\\s+/g,' ').trim().slice(0,24)+'>'); continue; }
    }
    c.total=c.sliders+c.numbers+c.selects+c.checks+c.segmented+c.buttons; out[key]=c; }
  return JSON.stringify(out);}catch(err){return JSON.stringify({err:String(err.stack)});}})()`;
const report = { errors };
for (const [tag, w, h, mobile] of [['phone-390x844', 390, 844, true], ['desktop-1280x800', 1280, 800, false]]) {
  console.log('pass', tag);
  await load(w, h, mobile);
  await shot(`today_${tag}_first-look`);
  // the sidebar's first look on the phone (the drawer): scroll the sidebar into view
  report[tag] = { firstLook: JSON.parse(await ev(INVENTORY)) };
  await pickStyle('anatomy'); await sleep(300); await pickStyle('plant'); await sleep(300); await settle();
  await openAll(); await sleep(800);
  report[tag].allOpen = JSON.parse(await ev(INVENTORY));
  report[tag].sidebarScrollHeight = await ev(`(()=>{const s=document.querySelector('.cad-sidebar .cad-sidebar-sections'); return s? s.scrollHeight : null;})()`);
  for (const key of ['panel-filter', 'panel-skeleton', 'panel-band', 'panel-anatomy', 'panel-frame']) {
    const r = await openOnly(key); await sleep(700);
    await shot(`today_${tag}_${key}`);
    report[tag][key + '_rect'] = r;
  }
}
writeFileSync(`${OUT}/inventory.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
