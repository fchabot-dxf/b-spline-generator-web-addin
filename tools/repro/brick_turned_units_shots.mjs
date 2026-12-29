// brick-turned-units (Fred 2026-12-28, "Yes, build them"): engine shots of the built app, headless, offline (the page's
// cloud calls are blocked). A 9x12 portrait rectangle, Brick 1 (red) at 1 in on a NEW board (cleared storage), laid through
// the real chips: the Dogtooth band frame, the Bullnose band frame, and the Diamond dogtooth panel Wall accent. For each:
// the 2D editor + the 3D view, plus close-ups (the dogtooth corner, a diamond step, the bullnose corner) in 2D and 3D.
// Usage: node tools/repro/brick_turned_units_shots.mjs <outdir> [http port] [cdp port] [all|frames|panel]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8936', CDP = Number(process.argv[4] || 9536), PART = process.argv[5] || 'all';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-turned-units-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const log = openSync(path.join(os.tmpdir(), `brick-turned-units-serve-${HP}.log`), 'a');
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

const frames = [
  ['dogtooth', 'dogtooth_band', [['corner', 0.09, 0.07, 2.6]]],
  ['bullnose', 'bullnose_band', [['corner', 0.06, 0.05, 1.8]]],
];
// BTU_FRAMES=tile:preset,... = other frames for comparison (e.g. an existing preset's thin-spot badge)
const frameList = process.env.BTU_FRAMES ? process.env.BTU_FRAMES.split(',').map((t) => [...t.split(':'), []]) : frames;
if (PART === 'all' || PART === 'frames') {
  for (const [tile, preset, closeUps] of frameList) {
    await region('frame');
    if (tile === 'set') await ev(`(async()=>{ const { P }=${ST}; P.brickSettings.frameBandPreset=${JSON.stringify(preset)}; return 1; })()`); // an older preset (no tile)
    else await clickEl(`brickFramePreset_${tile}`, 800);
    if (ANGLE && preset === 'dogtooth_band') await setValue('brickFrameBandRidge_1', ANGLE, 2500);
    await lay();
    facts[preset] = JSON.parse(await layFacts()); console.log(preset, JSON.stringify(facts[preset]));
    await shot(`${preset}${SUF}_2d`);
    if (process.env.BTU_FRAMES) { await clickEl('editorApply', 3500); await settle(); await clickEl('viewMode_3d', 4000); await settle();
      console.log('badge', preset, await ev(`[...document.querySelectorAll('button, div, span')].filter((e)=>/thin spot/i.test(e.textContent||'') && e.children.length===0).map((e)=>e.textContent.trim()).join('|')`));
      console.log('spots', preset, await ev(`(async()=>{ const m=${ST}; const t=m.lastResult && m.lastResult.thickenData; if (!t) return 'none';
        return JSON.stringify({ counts: t.counts, minThk: t.minThk, pts: (t.worstPts||[]).slice(0, 12).map((p)=>[+(p.x+4.5).toFixed(2), +(6-p.y).toFixed(2), +(+p.actual).toFixed(4), p.kind||'']) }); })()`));
      await clickEl('viewMode_2d', 3000); continue; }
    const b = await boardBox();
    if (b) { const s = (b.x1 - b.x0) * 0.22; await shot(`${preset}${SUF}_2d_corner`, { x: b.x0 - 4, y: b.y0 - 4, width: s, height: s, scale: 3 }); }
    await view3d(`${preset}${SUF}`, closeUps);
  }
  await region('frame'); await clickEl('brickFramePreset_none', 800);
}
if (PART === 'all' || PART === 'panel') {
  await region('frame'); await clickEl('brickFramePreset_none', 800);
  await region('wall');
  await clickEl('brickAccent_dogtoothPanel', 1500);
  if (ANGLE) await setValue('brickAccentRidge', ANGLE, 2500);
  await lay();
  facts.dogtoothPanel = JSON.parse(await layFacts()); console.log('panel', JSON.stringify(facts.dogtoothPanel));
  await shot(`dogtooth_panel${SUF}_2d`);
  const b = await boardBox();
  // a step: the diamond's left flank a little above its middle (the panel is centred on the wall)
  if (b) { const w = b.x1 - b.x0, h = b.y1 - b.y0; await shot(`dogtooth_panel${SUF}_2d_step`, { x: b.x0 + w * 0.18, y: b.y0 + h * 0.36, width: w * 0.3, height: w * 0.3, scale: 3 }); }
  await view3d(`dogtooth_panel${SUF}`, [['step', 0.34, 0.42, 2.6]]);
}
writeFileSync(`${OUT}/shots-facts${SUF}${PART === 'all' ? '' : '-' + PART}.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close();
process.exit(0);
