// The Pixel Text tool (main/height-panel.js 'text'): the rail, then tap the board, type 'Hi' + a dove, Enter -> one Pixel patch; 2D and 3D before / after.
//   node tools/repro/pixel_text_shots.mjs <outDir> <httpPort serving bspline-frame-builder/> <cdpPort> [desktop|mobile]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const [OUT, HP, CDP, MODE = 'desktop'] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DOVE = readFileSync(path.join(HERE, '../../tests/fixtures/noto/emoji_u1f54a.svg'), 'utf8');
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), `pixel-text-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mobile = MODE === 'mobile';
const tag = mobile ? 'phone' : 'desktop';

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) { /* not up */ } }
if (!wsUrl) { console.log('NO CDP'); chrome.kill(); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r, rej) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error(`CDP timeout ${method}`)); } }, 60000); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EXC', (r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails)).split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const shot = async (n) => { await sleep(500); const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, `${tag}_${n}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };

await send('Runtime.enable'); await send('Page.enable');
// seeded Math.random (a cleared storage = a random board per load) + the Noto fetch stand-in
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};
  const DOVE=${JSON.stringify(DOVE)}; const real=window.fetch.bind(window); window.__notoFetches=[];
  window.fetch=async(input,init)=>{const url=typeof input==='string'?input:input.url;
    if(url.startsWith('https://fchabot-assets.pages.dev/noto-emoji/svg/')){window.__notoFetches.push(url);
      return url.endsWith('/emoji_u1f54a.svg')?new Response(DOVE,{status:200,headers:{'Content-Type':'image/svg+xml'}}):new Response('',{status:404});}
    return real(input,init);};})()` });
await send('Emulation.setDeviceMetricsOverride', mobile ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
// a flat board (no hills, no texture), so the carved doves read clearly
await ev(`(async()=>{const S=${ST}; Object.assign(S.P, { shapeFlat: true, textureStrength: 0 }); S.saveLastSession();})()`);
await send('Page.reload'); await sleep(1500); await booted();

const W = 'const W=(ms)=>new Promise(r=>setTimeout(r,ms));';
console.log(await ev(`(async()=>{${W}
  document.getElementById('viewMode_2d').click(); await W(3500);
  const ed = window.svgEditor; const layers = await import('/b-spline-gen/html/editor/layers.js'); layers.ensureActiveLayer(ed);
  const T = await import('/b-spline-gen/html/main/editor-tabs.js'); T.setEditorTab('height'); await W(800);
  ed.fitView && ed.fitView(); await W(500);
  return JSON.stringify({ tab: T.getEditorTab(), rail: !!document.querySelector('[data-height-tool="text"]') });
})()`));
await shot('2d_rail_before');
await ev(`(async()=>{document.getElementById('viewMode_3d_editor').click();})()`); await sleep(4000); await settle(); await sleep(4000); await settle();
await shot('3d_before');
await ev(`(async()=>{document.getElementById('viewMode_2d').click();})()`); await sleep(3500);
await ev(`(async()=>{const T = await import('/b-spline-gen/html/main/editor-tabs.js'); T.setEditorTab('height'); await new Promise(r=>setTimeout(r,800));})()`); await sleep(600);
// arm it as a user does: scroll the rail to the T, then a REAL tap on it
const RAILTOOL = process.env.PTT_TOOL || 'text';
const tap = async (x, y) => {
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
};
const railBtn = JSON.parse(await ev(`(()=>{const b=document.querySelector('[data-height-tool="${RAILTOOL}"]'); b.scrollIntoView({block:'nearest',inline:'center'}); const r=b.getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2, r.width, r.height]);})()`));
await sleep(300);
const rb = JSON.parse(await ev(`(()=>{const r=document.querySelector('[data-height-tool="${RAILTOOL}"]').getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2, r.width, r.height]);})()`));
console.log('rail button', rb, await ev(`(()=>{const e=document.elementFromPoint(${rb[0]},${rb[1]}); return e ? (e.id||e.className||e.tagName)+' / '+(e.closest('[data-height-tool]')?.getAttribute('data-height-tool')) : 'none';})()`));
await tap(rb[0], rb[1]); await sleep(600);
console.log('armed tool:', await ev(`import('/b-spline-gen/html/main/height-panel.js').then((H)=>H.heightTool())`));
if ((await ev(`import('/b-spline-gen/html/main/height-panel.js').then((H)=>H.heightTool())`)) !== RAILTOOL) { console.log('(the rail tap did not arm it in this harness: arming through setHeightTool)'); await ev(`import('/b-spline-gen/html/main/height-panel.js').then((H)=>H.setHeightTool('${RAILTOOL}'))`); }
await shot('2d_text_armed');
// the board centre on screen, then a REAL tap there (a touch on the phone, the mouse on the desktop)
const pt = JSON.parse(await ev(`(async()=>{const { P } = await import('/b-spline-gen/html/core/state.js'); const svg = window.svgEditor._sketchLayer.node.ownerSVGElement; const m = window.svgEditor._sketchLayer.node.getScreenCTM(); const x = m.a*P.widthIn/2 + m.c*P.heightIn/2 + m.e, y = m.b*P.widthIn/2 + m.d*P.heightIn/2 + m.f; return JSON.stringify([x, y]);})()`));
const [x, y] = pt;
await ev("(()=>{window.__ev=[]; for (const t of ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','click']) document.addEventListener(t,(e)=>window.__ev.push(t+':'+(e.target.id||e.target.tagName)),true); const o=HTMLElement.prototype.focus; HTMLElement.prototype.focus=function(){ window.__ev.push('focus:'+(this.id||this.tagName)); return o.apply(this,arguments); }; document.addEventListener('blur',(e)=>window.__ev.push('blur:'+(e.target.id||e.target.tagName)),true); })()");
if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
await sleep(600);
console.log('events:', await ev('JSON.stringify(window.__ev)'), 'tap at', x, y);
console.log('state:', await ev(`(async()=>{const H=await import('/b-spline-gen/html/main/height-panel.js'); const e=window.svgEditor; return JSON.stringify({tool:H.heightTool(), mode:e._currentMode, drawing:e._isDrawing, ptr:e._pointerType, hasTool:!!e._heightTool, locked:e._artworkLocked, active:[...e._activePointers.keys()]});})()`));
console.log('input focused:', await ev(`(()=>{const i=document.getElementById('heightTextInput'); return !!i && document.activeElement===i;})()`));
await send('Input.insertText', { text: 'Hi \u{1F54A}\uFE0F' }); await sleep(300);
await shot('2d_text_typing');
for (const t of ['rawKeyDown', 'char', 'keyUp']) await send('Input.dispatchKeyEvent', { type: t, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(t === 'char' ? { text: '\r' } : {}) });
await sleep(2500);
console.log('after:', await ev(`(async()=>{const { P } = await import('/b-spline-gen/html/core/state.js'); return JSON.stringify({ patches: (P.heightLayers||[]).length, texts: window.svgEditor._sketchLayer.node.querySelectorAll('text').length, undo: window.svgEditor._undoStack.length });})()`));
await shot('2d_after');
await ev(`(async()=>{document.getElementById('viewMode_3d_editor').click();})()`); await sleep(4000); await settle(); await sleep(4000); await settle();
await shot('3d_after');
ws.close(); chrome.kill(); await sleep(300);
process.exit(0);
