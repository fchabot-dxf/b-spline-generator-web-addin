// diamond-band (owner 2026-12-28, "Add bands of diamonds as a setting in any wall that can use horizontal bands"): shots of
// the built app, headless, offline (cloud calls blocked). A 9x12 portrait rectangle, Brick 1 (red) at 1 in, no frame, NEW board:
// the Stretcher wall with the Diamond band Wall accent (2 bands), without and with the Centre panel chip, laid through the
// real tiles / chips: 2D + 3D (whole board + a band end close-up), then the accent chips at 390 px (phone).
// Usage: node tools/repro/diamond_band_shots.mjs <outdir> [http port] [cdp port]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8936', CDP = Number(process.argv[4] || 9536), PART = process.argv[5] || 'all';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `diamond-band-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const log = openSync(path.join(os.tmpdir(), `diamond-band-serve-${HP}.log`), 'a');
const server = spawn('python', [path.join(ROOT, 'tools', 'brick-matrix', 'serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: ['ignore', log, log], windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--window-size=1000,1000', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('pids', 'server', server.pid, 'chrome', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} }); // only the two this script started
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: clip.scale || 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*esp32-lab*', '*pages.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
const ST = 'await import(\'/b-spline-gen/html/core/state.js\')';
const BP = 'await import(\'/b-spline-gen/html/main/brick-panel.js\')';
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, wait = 1200) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const region = async (k) => { await ev(`(async()=>{ (${BP}).selectBrickRegion(${JSON.stringify(k)}); return 1; })()`); await sleep(900); };
const lay = () => clickEl('brickGenerate', 3000);
/** the board's on-screen box in the 2D editor (its outline = the frame's outer edge), for close-up clips */
const boardBox = () => ev(`(async()=>{ const f=[...document.querySelectorAll('[data-brick-gen="1"]')].map((n)=>n.getBoundingClientRect());
  if (!f.length) return null; const x0=Math.min(...f.map((r)=>r.left)), y0=Math.min(...f.map((r)=>r.top)), x1=Math.max(...f.map((r)=>r.right)), y1=Math.max(...f.map((r)=>r.bottom));
  return { x0, y0, x1, y1 }; })()`);
const facts = {};
// BTU_ANGLE=<deg>: the Ridge angle set through its own row (the band's / the panel's), the shots suffixed _<deg>
const ANGLE = process.env.BTU_ANGLE ? Number(process.env.BTU_ANGLE) : null;
const SUF = ANGLE ? `_${ANGLE}` : '';
const layFacts = () => ev(`(async()=>{ const { P }=${ST}; const all=[...document.querySelectorAll('[data-brick-gen="1"]')];
  const top=all.filter((n)=>n.hasAttribute('data-brick-top')); const by={}; for (const n of top) { const k=n.getAttribute('data-brick-top'); by[k]=(by[k]||0)+1; }
  const pts=top.flatMap((n)=>n.getAttribute('points').trim().split(/\s+/).map((q)=>q.split(',').map(Number)));
  const ext=pts.length ? [Math.min(...pts.map((q)=>q[0])), Math.min(...pts.map((q)=>q[1])), Math.max(...pts.map((q)=>q[0])), Math.max(...pts.map((q)=>q[1]))].map((v)=>+v.toFixed(3)) : null;
  const vis=top.filter((n)=>n.getBoundingClientRect().width>0).length;
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, accent: P.brickSettings.accent && P.brickSettings.accent.preset, pieces: all.length, profiled: by, profiledExtent: ext, profiledVisible: vis, layers: [...new Set(top.map((n)=>n.getAttribute('data-layer')))], W: P.widthIn ?? null }); })()`);
/** 3D: the whole board from the default view, then a close-up orbit on board point (u, v) (shares of width / height from the top-left) */
const view3d = async (name, closeUps) => {
  await clickEl('editorApply', 3500); await settle();
  await clickEl('viewMode_3d', 4000); await settle();
  await shot(`${name}_3d`);
  facts[`${name} badge`] = await ev(`[...document.querySelectorAll('button, div, span')].filter((e)=>/(thin|through) spot/i.test(e.textContent||'') && e.children.length===0).map((e)=>e.textContent.trim()).join('|')`);
  console.log('badge', name, facts[`${name} badge`]);
  if (process.env.BTU_PROBE) console.log('heights', await ev(`(async()=>{ const m=${ST}; const r=m.lastResult; if(!r) return 'no result';
    const keys=Object.keys(r).filter((k)=>!(r[k] && r[k].length>1000)); const big=Object.keys(r).filter((k)=>r[k] && r[k].length>1000).map((k)=>k+':'+r[k].length);
    const prof=(yb)=>{ const out=[]; for (const jj of [Math.round((1-yb/12)*(r.nz-1)), Math.round((yb/12)*(r.nz-1))]) { const row=[]; for (let i=Math.round(1.5/9*(r.nx-1)); i<=Math.round(4/9*(r.nx-1)); i++) row.push(+(r.heights[jj*r.nx+i]-r.baseHeights[jj*r.nx+i]).toFixed(3)); out.push(row.join(' ')); } return out; };
    return JSON.stringify({ keys, big, meta: keys.reduce((o,k)=>{ const v=r[k]; if (typeof v==='number'||typeof v==='string') o[k]=v; return o; },{}), prof: prof(6.147) }); })()`));
  for (const [tag, u, v, r, tilt = 0.6] of [['top', 0.5, 0.5, 19, 0.35], ...closeUps]) {
    const info = await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=p._THREE; const bb=new T.Box3().setFromObject(p._mesh);
      const x=bb.min.x+(bb.max.x-bb.min.x)*${u}, y=bb.max.y-(bb.max.y-bb.min.y)*${v};
      o._targetOrb.q.setFromEuler(new T.Euler(${tilt}, 0, 0, 'ZXY')); o._targetOrb.r=${r}; o._targetOrb.target.set(x, y, bb.max.z);
      o._orb.q.copy(o._targetOrb.q); o._orb.r=o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
      const pos=new T.Vector3(0,0,o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target,pos); p._camera.quaternion.copy(o._orb.q);
      o.updateFrustum(); p._needsRender=true; await new Promise((r)=>setTimeout(r,1800));
      return JSON.stringify({ bb: [bb.min.x,bb.min.y,bb.min.z,bb.max.x,bb.max.y,bb.max.z].map((n)=>+n.toFixed(3)) }); })()`);
    console.log('3d close-up', tag, info);
    await shot(`${name}_3d_${tag}`);
  }
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
};

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: PAGE }); await sleep(1500); await booted();
await clickEl('uiTierFull', 700);
await setValue('widthIn', 9, 1500); await setValue('heightIn', 12, 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await setValue('editorFrameTemplate', '', 2500);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
for (const k of ['wall', 'frame']) { await region(k); await setValue('brickSize', 1, 1500); }

await region('frame'); await clickEl('brickFramePreset_none', 800);
await region('wall');
await clickEl('brickPattern_stretcher', 2500);
await clickEl('brickAccent_diamondBand', 2500);
const CHIPS_ONLY = process.argv[5] === 'chips'; // the 390 px chips only (the accent picked, the Centre panel on, not laid)
for (const [name, chip] of CHIPS_ONLY ? [] : [['diamond_band_2', null], ['diamond_band_2_panel', 'brickAccentOption_centrePanel_1']]) {
  await region('wall');
  if (chip) await clickEl(chip, 3000);
  await lay();
  facts[name] = JSON.parse(await layFacts()); console.log(name, JSON.stringify(facts[name]));
  facts[`${name} accent`] = await ev(`(async()=>JSON.stringify((${ST}).P.brickSettings.accent))()`);
  await shot(`${name}_2d`);
  const b = await boardBox();
  // a band's left end at the wall edge (the lower band: a third of the way up with no panel, below the panel's tip with it)
  if (b) { const w = b.x1 - b.x0, h = b.y1 - b.y0; const v = chip ? 0.86 : 0.64; await shot(`${name}_2d_end`, { x: b.x0 - 4, y: b.y0 + h * v - w * 0.12, width: w * 0.25, height: w * 0.25, scale: 3 }); }
  await view3d(name, [['end', 0.06, chip ? 0.87 : 0.66, 2.6]]);
}
// the accent chips at 390 px (phone first: touch, coarse pointer), the editor drawer dragged up by its handle (a real drag)
if (CHIPS_ONLY) { await region('wall'); await clickEl('brickAccentOption_centrePanel_1', 2500); }
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
await sleep(2500);
await region('wall');
await sleep(1200);
const at = JSON.parse(await ev(`JSON.stringify((() => { const h = document.getElementById('editorDrawerHandle'), d = document.getElementById('editorMobileDrawer');
  if (!h || !h.getClientRects().length) return null; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`));
console.log('drawer handle', JSON.stringify(at));
if (at) {
  const toY = 90, mv = (type, y, buttons) => send('Input.dispatchMouseEvent', { type, x: at.x, y, button: 'left', buttons, clickCount: 1 });
  await mv('mouseMoved', at.y, 0); await mv('mousePressed', at.y, 1);
  for (let i = 1; i <= 12; i++) { await mv('mouseMoved', at.y + ((toY - at.y) * i) / 12, 1); await sleep(30); }
  await mv('mouseReleased', toY, 0); await sleep(900);
}
const r = await ev(`(async()=>{ const row=document.getElementById('brickAccentOptionsRow'); if(!row) return null; row.scrollIntoView({ block: 'center' }); await new Promise((r)=>setTimeout(r,900));
  const chips=[...row.querySelectorAll('button')].map((c)=>{ const q=c.getBoundingClientRect(); return [c.id, c.textContent, +q.width.toFixed(1), +q.height.toFixed(1), c.classList.contains('active')]; });
  const ridge=document.getElementById('brickAccentRidgeRow'), q=row.getBoundingClientRect();
  return JSON.stringify({ row: [q.left, q.top, q.width, q.height].map((v)=>+v.toFixed(1)), ridge: ridge ? [ridge.style.display, ...['left','top','width','height'].map((k)=>+ridge.getBoundingClientRect()[k].toFixed(1))] : null, chips }); })()`);
console.log('chips 390', r);
facts.chips390 = r && JSON.parse(r);
await shot('accent_chips_390');
writeFileSync(`${OUT}/shots-facts${CHIPS_ONLY ? "-chips" : ""}.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close();
process.exit(0);
