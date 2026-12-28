// MESH-SANDBOX (2026-12-27): headless shots of the REAL "Edit base model" (main/stl-sandbox.js) -- the same states as the design
// mock (tools/mocks/mesh_sandbox_shots.mjs on mesh-sandbox-mock): the card's door, opened, dragging the top side, after Lay flat,
// Done on the board, reopened with the box kept (+ Full: a side dragged back out). Real pointer input (CDP) on the real handles.
// Usage: node tools/repro/mesh_sandbox_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag> <easy|full> <fixture url>
// Serve bspline-frame-builder/ (tools/brick-matrix/serve.py) with a GLB fixture copied in (not committed).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3], CDP = Number(process.argv[4]);
const W = Number(process.argv[5]), H = Number(process.argv[6]), TAG = process.argv[7], MODE = process.argv[8] || 'easy', FIX = process.argv[9];
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `mesh-sandbox-real-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errs = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text).slice(0, 300));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('DOM.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const H5 = '/b-spline-gen/html';
const ST = `await import('${H5}/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async (q = 1500) => { const t0 = Date.now(); let last = await gen(), since = Date.now(); while (Date.now() - t0 < 240000) { await sleep(250); const g = await gen(); if (g !== last) { last = g; since = Date.now(); } else if (Date.now() - since > q && g > 0) return; } };
const shot = async (name) => { await sleep(400); const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); };
const bootDone = async () => { for (let i = 0; i < 480; i++) { if (await Promise.race([ev(`(async()=>(${ST}).bootRestore.complete)()`), sleep(8000).then(() => false)]) === true) return true; await sleep(500); } return false; };
const facts = { tag: TAG, W, H, mode: MODE };
const step = async (name, js) => { const r = await ev(`(async()=>{ const wait=(ms)=>new Promise(z=>setTimeout(z,ms)); ${js} })()`); console.log(name, JSON.stringify(r)?.slice(0, 400)); facts[name] = r; return r; };
/** A pointer press / move / release on the page (touch on the phone, mouse on the desktop). */
const pointer = async (type, x, y) => {
  if (phone) {
    const t = { press: 'touchStart', move: 'touchMove', release: 'touchEnd' }[type];
    await send('Input.dispatchTouchEvent', { type: t, touchPoints: type === 'release' ? [] : [{ x, y, id: 1 }] });
  } else {
    const t = { press: 'mousePressed', move: 'mouseMoved', release: 'mouseReleased' }[type];
    await send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: type === 'release' ? 0 : 1, clickCount: 1 });
  }
};
/** Drag face `key`'s handle so the face moves to `frac` of the original's box on its axis (from where it is now); hold it. */
const dragFace = async (key, frac) => {
  const p = await ev(`(async()=>{ const S=await import('${H5}/main/stl-sandbox.js'); const M=await import('${H5}/core/stl/mesh.js'); const c=S.openSandbox();
    const h=document.querySelector('.stl-sandbox-handle[data-face="${key}"]'); const r=h.getBoundingClientRect(); const s=h._screen;
    const b=M.meshBounds(c.base.mesh.positions); const a='xyz'.indexOf('${key}'[0]); const size=b.max[a]-b.min[a];
    const end='${key}'.endsWith('max')?1:0; const now=c.state.box['xyz'[a]][end]; const out=(end?1:-1)*(${frac}-now)*size*s.perUnit;
    return { x:r.left+r.width/2, y:r.top+r.height/2, tx:r.left+r.width/2+s.dx*out, ty:r.top+r.height/2+s.dy*out, side:h.title }; })()`);
  await pointer('press', p.x, p.y);
  for (let k = 1; k <= 8; k++) { await pointer('move', p.x + (p.tx - p.x) * k / 8, p.y + (p.ty - p.y) * k / 8); await sleep(40); }
  return p;
};
const sandboxFacts = () => ev(`(async()=>{ const S=await import('${H5}/main/stl-sandbox.js'); const c=S.openSandbox(); if(!c) return null;
  const rect=(sel)=>{ const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect(); return [r.left,r.top,r.width,r.height].map(Math.round); };
  return { box:c.state.box, rotation:c.state.rotation, mirror:c.state.mirror, sides:c.sides(), kind:c.base.kind, note:(document.getElementById('stlSbNote')||{}).textContent,
    tools:[...document.querySelectorAll('#stlSbBar [data-tool]')].filter(b=>b.offsetParent).map(b=>b.dataset.tool),
    smallest:Math.min(...[...document.querySelectorAll('.stl-sandbox button, .stl-sandbox-handle, .stl-sandbox input')].filter(e=>e.offsetParent).map(e=>Math.min(e.getBoundingClientRect().width,e.getBoundingClientRect().height))),
    panel:rect('.stl-sandbox-panel'), canvas:!!document.querySelector('.stl-sandbox-canvas') }; })()`);
const openCard = `const SP=await import('${H5}/main/stl-panel.js'); const LS=await import('${H5}/main/layer-stack.js');
  const tab=[...document.querySelectorAll('button')].find(b=>/^\\s*Features/.test(b.textContent||'')&&b.offsetParent); if(tab&&tab.className!=='sidebar-branch-label') tab.click(); await wait(600);
  const id=SP.activeStlLayer().id; LS.openLayerStackItem('stl:'+id); await wait(900);
  const sb=await import('${H5}/main/sidebar-tabs.js'); let card=document.querySelector('[data-stl-card="'+id+'"]');
  for(let k=0;k<2&&card&&card.offsetParent===null;k++){ const br=card.closest('[data-branch]'); if(br) sb.toggleSidebarBranch(br.dataset.branch); await wait(700); card=document.querySelector('[data-stl-card="'+id+'"]'); }
  if(card) for(const b of document.querySelectorAll('.sidebar-branch.open')) if(!b.contains(card)) sb.toggleSidebarBranch(b.dataset.branch);
  await wait(500); const door=document.getElementById('stlEditBase'); if(!door) return { door:false };
  door.scrollIntoView({ block:'center', behavior:'instant' }); await wait(300); const r=door.getBoundingClientRect();
  return { door:true, visible:!!door.offsetParent, rect:[r.left,r.top,r.width,r.height].map(Math.round) };`;
try {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  facts.boot = await bootDone(); await settle();
  await step('setup', `const E=await import('${H5}/main/easy-mode.js'); E.setUiTier('${MODE}');
    const G=await import('${H5}/core/stl/gltf.js'); const SP=await import('${H5}/main/stl-panel.js');
    const soup=await G.soupFromGlbBuffer(await (await fetch('${FIX}')).arrayBuffer());
    const s=new Float32Array(soup.length); for(let i=0;i<soup.length;i+=3){ s[i]=soup[i]; s[i+1]=-soup[i+2]; s[i+2]=soup[i+1]; } // stood up, as the mock
    const r=SP.addStlFromSoup(s,'Relief panel'); await wait(1500); return { id:r.id, original:r.original, tris:s.length/9 };`);
  await settle(); await sleep(800);
  await step('entry', openCard);
  await shot('00_card_door');
  await step('open', `document.getElementById('stlEditBase').click(); for(let i=0;i<60&&!document.getElementById('stlSandbox');i++) await wait(100); await wait(600); return !!document.getElementById('stlSandbox');`);
  facts.opened = await sandboxFacts();
  await shot('01_opened');
  facts.drag = await dragFace('zmax', 0.62);
  await shot('02_drag_top_face');
  await pointer('release', facts.drag.tx, facts.drag.ty); await sleep(500);
  facts.afterDrag = await sandboxFacts();
  await step('layflat', `document.querySelector('#stlSbBar [data-tool="layflat"]').click(); await wait(200); document.getElementById('stlSbLayFlat').click(); await wait(600); return true;`);
  facts.afterLayFlat = await sandboxFacts();
  await shot('03_after_lay_flat');
  await step('done', `const P=(await import('${H5}/core/state.js')).P; const before=P.stlLayers[0]; document.getElementById('stlSbDone').click();
    for(let i=0;i<100&&document.getElementById('stlSandbox');i++) await wait(100); const r=P.stlLayers[0];
    return { closed:!document.getElementById('stlSandbox'), changed:r!==before, crop:r.crop&&r.crop.box, rotation:r.rotation, storedTris:r.storedTris };`);
  await shot('04a_done_toast');
  await settle(); await sleep(800);
  await shot('04_done_on_board');
  facts.position = await ev(`(async()=>(${ST}).P.stlLayers[0].position)()`);
  await step('reentry', openCard);
  await step('reopen', `document.getElementById('stlEditBase').click(); for(let i=0;i<60&&!document.getElementById('stlSandbox');i++) await wait(100); await wait(600); return true;`);
  facts.reopened = await sandboxFacts();
  await shot('05_reopened_box_kept');
  if (MODE === 'full') {
    facts.widen = await dragFace('zmax', 0.9);
    await shot('06_reopened_drag_back_out');
    await pointer('release', facts.widen.tx, facts.widen.ty); await sleep(400);
    facts.afterWiden = await sandboxFacts();
    await step('cancel', `const S=await import('${H5}/main/stl-sandbox.js'); S.openSandbox().cancel(); return !document.getElementById('stlSandbox');`);
  }
} catch (e) { console.log('PROBE ERROR', e && e.stack || e); facts.err = String(e); }
finally { facts.errors = errs.slice(0, 12); writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1)); ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0); }
