// The emoji burn (editor/editor-emoji-burn.js): four dove texts (🕊️) before and after burning, in the 2D editor and in 3D.
//   top-left     Burn in as Vector, Noto            (desktop: a real right-click on it, then the menu's two steps)
//   top-right    Convert to Pixel, Noto
//   bottom-left  Burn in as Vector, as shown on this device (headless Chrome on Windows: its emoji font, Segoe UI Emoji)
//   bottom-right Convert to Pixel, as shown on this device, the text turned -20 degrees (the patch turns with it)
// The Noto picture is served from the test fixture (tests/fixtures/noto/emoji_u1f54a.svg) by a fetch stand-in installed
// before any page script: no network for the burn.
//   node tools/repro/emoji_burn_shots.mjs <outDir> <httpPort serving bspline-frame-builder/> <cdpPort> [desktop|mobile]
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
const PROFILE = path.join(os.tmpdir(), `emoji-burn-chrome-${CDP}`);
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
// open the editor, four doves on the Vector layer, one undo step
console.log(await ev(`(async()=>{${W}
  document.getElementById('viewMode_2d').click(); await W(3500);
  const ed = window.svgEditor; const layers = await import('/b-spline-gen/html/editor/layers.js');
  layers.ensureActiveLayer(ed);
  const S = ${ST}; const Wd = S.P.widthIn, Hd = S.P.heightIn, size = Math.min(Wd, Hd) * 0.3;
  const mk = (x, y, id, transform) => { const t = ed._sketchLayer.text('\u{1F54A}\uFE0F').font({ family: ed._fontFamily, size, anchor: 'start' }).fill('#000000').attr({ 'data-layer': ed._activeLayer, x, y }); if (transform) t.attr('transform', transform); t.node.id = id; return t; };
  mk(Wd * 0.12, Hd * 0.36, 'dove_vec_noto'); mk(Wd * 0.55, Hd * 0.36, 'dove_px_noto');
  mk(Wd * 0.12, Hd * 0.78, 'dove_vec_dev');
  const bx = Wd * 0.55, by = Hd * 0.78, cx = bx + size * 0.6, cy = by - size * 0.35, a = -20 * Math.PI / 180;
  mk(bx, by, 'dove_px_dev', 'matrix(' + [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), cx - Math.cos(a) * cx + Math.sin(a) * cy, cy - Math.sin(a) * cx - Math.cos(a) * cy].join(',') + ')');
  (await import('/b-spline-gen/html/editor/editor-commit.js')).commitEdit(ed); ed.fitView && ed.fitView(); await W(800); // the text tool's own commit
  return JSON.stringify({ layer: ed._activeLayer, board: [Wd, Hd], size, texts: ed._sketchLayer.node.querySelectorAll('text').length });
})()`));
await shot('2d_before');
await ev(`(async()=>{document.getElementById('viewMode_3d_editor').click();})()`); await sleep(4000); await settle(); await sleep(4000); await settle();
await shot('3d_before');
await ev(`(async()=>{document.getElementById('viewMode_2d').click();})()`); await sleep(3500);
// the reopened editor rebuilt the drawing from the board (ids are not kept): name the four again, in drawing order
console.log('reopened:', await ev(`(()=>{const ts=[...window.svgEditor._sketchLayer.node.querySelectorAll('text')]; ['dove_vec_noto','dove_px_noto','dove_vec_dev','dove_px_dev'].forEach((id,i)=>{ if (ts[i]) ts[i].id=id; }); return ts.length;})()`));

// the menu: desktop = a real right-click on the top-left dove (the native contextmenu event dispatched, as the
// context-menu shots do: headless Chrome does not synthesize it); phone = the same menu opened on it (a hold's target)
const pos = JSON.parse(await ev(`(()=>{const r=document.getElementById('dove_vec_noto').getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2]);})()`));
await ev(`(async()=>{document.getElementById('toolSelect')?.click();})()`); await sleep(300);
if (!mobile) {
  const [x, y] = pos;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', clickCount: 1 });
  await ev(`(()=>{const el=document.elementFromPoint(${x},${y}); (el||document.querySelector('#editorSVGContainer svg')).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:${x},clientY:${y}}));})()`);
} else {
  await ev(`(async()=>{const ed=window.svgEditor; const m=await import('/b-spline-gen/html/editor/editor-context-menu.js');
    const el=SVG.adopt(document.getElementById('dove_vec_noto')); ed._select(el);
    m.openContextMenu(ed,{editor:ed,kind:'text',el,selection:[el],point:null,cutIntent:null},${pos[0]},${pos[1]});})()`);
}
await sleep(400);
const labels = await ev(`JSON.stringify([...document.querySelectorAll('.context-menu-row-label')].map(e=>e.textContent))`);
console.log('menu:', labels);
await shot('menu');
await ev(`(()=>{const row=[...document.querySelectorAll('.context-menu-row')].find(b=>b.textContent.includes('Burn in as Vector')); row && row.click();})()`);
await sleep(400);
console.log('look step:', await ev(`JSON.stringify([...document.querySelectorAll('.context-menu-popover')].pop() ? [...[...document.querySelectorAll('.context-menu-popover')].pop().querySelectorAll('.context-menu-row')].map(b=>[b.textContent, b.getAttribute('aria-checked')]) : null)`));
await shot('menu_look');
await ev(`(()=>{const pop=[...document.querySelectorAll('.context-menu-popover')].pop(); const row=[...pop.querySelectorAll('.context-menu-row')].find(b=>b.textContent.startsWith('Noto')); row && row.click();})()`);
await sleep(2500);
// the other three, through the same entry point the menu rows call
console.log('burns:', await ev(`(async()=>{const ed=window.svgEditor; const b=await import('/b-spline-gen/html/editor/editor-emoji-burn.js');
  const go=async(id,target,look)=>{const el=SVG.adopt(document.getElementById(id)); const r=await b.burnEmojiText(ed,el,{target,look}); return {id,ok:r.ok,reason:r.reason,paths:r.paths&&r.paths.length,patch:r.patch&&{position:r.patch.position,rotation:r.patch.rotation,sizeIn:r.patch.sizeIn}};};
  const out=[await go('dove_px_noto','pixel','noto'), await go('dove_vec_dev','vector','device'), await go('dove_px_dev','pixel','device')];
  return JSON.stringify({ out, texts: ed._sketchLayer.node.querySelectorAll('text').length, paths: ed._sketchLayer.node.querySelectorAll('path').length, noto: window.__notoFetches, look: localStorage.getItem(b.EMOJI_LOOK_KEY) });})()`));
await ev(`(async()=>{window.svgEditor._deselect && window.svgEditor._deselect();})()`);
await shot('2d_after');
await ev(`(async()=>{document.getElementById('viewMode_3d_editor').click();})()`); await sleep(4000); await settle(); await sleep(4000); await settle();
await shot('3d_after');
ws.close(); chrome.kill(); await sleep(300);
process.exit(0);
