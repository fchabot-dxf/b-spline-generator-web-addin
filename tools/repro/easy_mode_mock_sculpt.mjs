// Easy-mode design (2026-12-26), the MERGED SCULPT panel mock (from easy_mode_mock_a.mjs). Layout A "same sidebar, the advanced tier hidden, a few relative knobs": DISPLAY-ONLY
// mockups made in the real app. Each panel is shot as it is today, then the rows the proposed tier marks 'advanced' get a
// class that hides them (no setting is read or written), a relative knob row is cloned from a real slider row of the same
// panel, an Easy | Full switch and a "N more settings" line are added, and the panel is shot again. Also writes the frame
// template icons (editor/frame-template-icon.js, the app's own helper) for the layout-B mock page.
// Usage: node tools/repro/easy_mode_mock_a.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9582);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `easy-mode-sculpt-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { x: clip.x, y: clip.y, width: clip.w, height: clip.h, scale: 1 } } : {}) }); if (!r.result) { console.log('SHOT-FAIL', n, JSON.stringify(clip), JSON.stringify(r.error)); return; } writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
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


const openOnly = (keys) => ev(`(()=>{const keys=${JSON.stringify(keys)}; for (const b of document.querySelectorAll('.sidebar-branch-label')) if (b.getAttribute('aria-expanded')!=='true') b.click();
  for (const h of document.querySelectorAll('.cad-sidebar .cad-sidebar-sections > .sidebar-branch .panel > .panel-header')) { const own = keys.some((k)=>h.parentElement.classList.contains(k)); if (own === h.classList.contains('collapsed')) { try { window.togglePanel(h); } catch (_) {} } }
  for (const k of keys) { const p=document.querySelector('.cad-sidebar .panel.'+k); p.querySelectorAll('[data-back-flat-row]').forEach((n)=>{n.hidden=false; n.classList.remove('shape-flat-greyed');}); const b=p.querySelector(':scope > .panel-body'); if (b) b.classList.remove('hidden'); }
  return true;})()`);
const rectOf = (keys) => ev(`(()=>{const ps=${JSON.stringify(keys)}.map((k)=>document.querySelector('.cad-sidebar .panel.'+k)); ps[0].scrollIntoView({block:'start'});
  const rs=ps.map((p)=>p.getBoundingClientRect()); const top=Math.max(0,Math.min(...rs.map(r=>r.top))); const bot=Math.max(...rs.map(r=>r.bottom)); return JSON.stringify({x:rs[0].left,y:top,w:rs[0].width,h:Math.min(bot-top, innerHeight-top)});})()`).then(JSON.parse);
const MERGE = (face) => `(()=>{
  const css = document.getElementById('sculptMockCss') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'sculptMockCss' });
  css.textContent = '.sculpt-face-note{font-size:11px;line-height:1.35;margin:-4px 0 12px;padding:6px 8px;border-radius:6px;background:rgba(10,132,255,.08);color:#1c1c1e}.sculpt-face-note b{color:#0a5fc4}.sculpt-aim{font-size:10px;opacity:.7;margin:-6px 0 12px}';
  const top=document.querySelector('.cad-sidebar .panel.panel-sculpt-top'), bot=document.querySelector('.cad-sidebar .panel.panel-sculpt-bot');
  bot.style.display='none';
  const h=top.querySelector(':scope > .panel-header'); const tn=[...h.childNodes].find((n)=>n.nodeType===3 && /SCULPT TOP/.test(n.textContent)); if (tn) tn.textContent=tn.textContent.replace('SCULPT TOP','SCULPT'); else h.firstChild.textContent='SCULPT';
  const body=top.querySelector(':scope > .panel-body');
  const lab=document.createElement('label'); lab.className='cad-label'; lab.textContent='Face';
  const sw=document.createElement('div'); sw.className='relief-toggle'; sw.style.marginBottom='12px';
  sw.innerHTML='<button type="button" class="relief-toggle-btn ${face==='top'?'active':''}"><span>Top \u00b7 back follows</span></button><button type="button" class="relief-toggle-btn ${face==='bot'?'active':''}"><span>Back only</span></button>';
  const note=document.createElement('div'); note.className='sculpt-face-note';
  note.innerHTML = (${face==='top'} ? '<b>Top:</b> shapes the board. While Thickness is on (Back = Shell) the back follows the top, so the underside moves too.' : '<b>Back only:</b> shapes the underside, the top stays. Needs Thickness on, Back = Shell (Features \u203a Thicken).');
  const aim=document.createElement('div'); aim.className='sculpt-aim'; aim.textContent='In 3D the face is picked where you aim: a stroke from above paints Top, from below paints Back. This switch is used in 2D and side-on.';
  body.insertBefore(aim, body.firstChild); body.insertBefore(note, aim); body.insertBefore(sw, note); body.insertBefore(lab, sw);
  return true;})()`;
for (const [tag, w, h, mobile] of [['phone', 390, 2400, true], ['desktop', 1280, 2400, false]]) {
  await load(w, h, mobile);
  await openOnly(['panel-sculpt-top', 'panel-sculpt-bot']); await sleep(700);
  await shot(`S_${tag}_today`, await rectOf(['panel-sculpt-top', 'panel-sculpt-bot']));
  for (const face of ['top', 'bot']) {
    await load(w, h, mobile);
    await openOnly(['panel-sculpt-top']); await sleep(500);
    await ev(MERGE(face));
    await sleep(300);
    await shot(`S_${tag}_merged_${face}`, await rectOf(['panel-sculpt-top']));
  }
}
ws.close(); chrome.kill();
console.log('done');
