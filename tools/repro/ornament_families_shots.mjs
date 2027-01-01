// ornament-families (Fred 2026-12-31, the approved mockup .evidence/ornament-families/approved-mockup.png): shots of the built
// app, a 9 x 12 portrait board --
//   A  an all-around arch (Alternating, all around) with Long & short stones at its curve ends: the Ornaments section at
//      390 px shows Blocks, Curve stones and Bands, each with its laid count
//   B  a plain rectangle with Long & short corners: Blocks + Bands
//   C  B with a fill picked on Blocks: its Fill scale / Fill border rows inline
//   D  A carved with a different fill per family (Blocks: Fish scale, Curve stones: Diaper, Bands: Reeding): the live height
//      mask (what the 3D carves) as a grey image, and the 3D preview
// Usage: node tools/repro/ornament_families_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py, so the CSS loads), headless Chrome (never a visible
// window), fresh storage and profile, Math.random seeded. Kills only the server + Chrome it started.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/ornament-families');
const HP = process.argv[3] || '18781', CDP = Number(process.argv[4] || 19781);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `ornament-families-${CDP}-${Date.now()}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { for (const p of [chrome, server]) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const J = (t) => { try { return JSON.parse(t); } catch { return { error: String(t) }; } };
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
let VW = 1000, VH = 900;
const viewport = async (w, h, mobile) => {
  VW = w; VH = h;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { captureBeyondViewport: true, clip: { scale: 1, ...clip } } : {}) }); if (!r.result?.data) { console.log('SHOT-FAIL', n); return; } const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); await settle(); };
const facts = { cases: {} };

/** the drawn frame's roles (the lines' source) and the section's visible lines / hints / rows */
const sectionFacts = () => ev(`(async()=>{ const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const { P }=${ST};
  const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none';
  const row=document.getElementById('brickFrameOrnamentsRow');
  const lines=[...document.querySelectorAll('#brickFrameOrnamentsList > .brick-ornament-line')].map((c)=>({ id: c.id, visible: vis(c),
    hint: c.querySelector('[id$="Hint"]')?.textContent, chip: c.querySelector('[id$="TriggerName"]')?.textContent,
    fillRows: [...c.querySelectorAll('input[id]')].filter(vis).map((i)=>{ const r=i.getBoundingClientRect(); return { id: i.id, h: Math.round(r.height) }; }) }));
  return JSON.stringify({ roles: T.frameOrnamentRolesFor(window.svgEditor), picks: P.brickSettings.frameOrnaments ?? null, quoin: P.brickSettings.frameQuoin ?? null,
    preset: P.brickSettings.frameBandPreset, rowVisible: vis(row), lines }); })()`).then(J);

/** back in the main app at 390 px: the frame layer's card, its More fold open, the Ornaments section shot whole */
const mainCardShot = async (name) => {
  await clickEl('editorApply', 3000); await settle();
  await viewport(390, 844, true); await sleep(1200);
  const r = await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
    await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,1200));
    const row=document.getElementById('brickFrameOrnamentsRow'); if (!row) return 'no row';
    const g=row.closest('.layer-card-group'); if (g && g.classList.contains('is-folded')) { g.querySelector('.layer-card-group-head')?.click(); await new Promise((r)=>setTimeout(r,900)); }
    row.scrollIntoView({ block: 'start' }); await new Promise((r)=>setTimeout(r,600)); return 'ok'; })`);
  console.log('card', r);
  const f = await sectionFacts();
  // the phone screen as it scrolls to the section (its top just under the card's sticky Feature / Layer heads), then the section
  // whole: a taller phone viewport (the sidebar's scroller grows with it), the same scroll, clipped to the section
  const place = () => ev(`(async()=>{ const row=document.getElementById('brickFrameOrnamentsRow'); let sc=row.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc=sc.parentElement;
    const heads=[...document.querySelectorAll('*')].filter((e)=>getComputedStyle(e).position==='sticky' && sc && sc.contains(e)).map((e)=>e.getBoundingClientRect().bottom);
    const top=sc ? sc.getBoundingClientRect().top : 0, under=Math.max(top, ...heads);
    if (sc) sc.scrollTop += row.getBoundingClientRect().top - under - 8; await new Promise((r)=>setTimeout(r,500));
    const r=row.getBoundingClientRect(), b=sc ? sc.getBoundingClientRect() : { bottom: innerHeight };
    return JSON.stringify({ y: Math.max(0, r.top - 4), h: Math.min(r.bottom, b.bottom) - Math.max(0, r.top - 4) + 4, full: r.bottom <= b.bottom, rowH: r.height }); })()`).then(J);
  await place(); await shot(`${name}_390_screen`);
  await viewport(390, 1600, true); await sleep(1200);
  const b2 = await place();
  console.log('section', JSON.stringify(b2));
  if (!b2.error && b2.h > 20) await shot(`${name}_390_section`, { x: 0, y: b2.y, width: 390, height: b2.h });
  f.sectionWhole = b2.full;
  await viewport(1000, 900, false); await sleep(800);
  return f;
};
const toEditor = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); await frameRegion(); };

// the live height mask of the frame layer (inches, as the 3D carves it) drawn grey (deep = dark), the board's own aspect
const maskShot = async (name) => {
  const r = J(await ev(`(async()=>{ const M=await import('/b-spline-gen/html/editor/editor-brick-height-mask.js'); const { P }=${ST};
    const ed=window.svgEditor, node=ed._sketchLayer.node, el=node.querySelector('[data-brick="frame"]'); if (!el) return JSON.stringify({ error: 'no frame drawn' });
    const layer=(ed._layers||[]).find((l)=>l && l.id===el.getAttribute('data-layer'));
    const W=Number(P.widthIn)||9, H=Number(P.heightIn)||12, px=0.01, NX=Math.round(W/px)+1, NZ=Math.round(H/px)+1;
    const m=await M.rasterizeBrickHeightMask(ed, layer, NX, NZ, W, H, {});
    let lo=Infinity, hi=-Infinity; for (const v of m.body) if (v>0) { lo=Math.min(lo,v); hi=Math.max(hi,v); }
    const c=document.createElement('canvas'); c.width=NX; c.height=NZ; const g=c.getContext('2d'), img=g.createImageData(NX,NZ);
    for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++) { const v=m.body[j*NX+i], t=v>0 ? 40+215*(v-lo)/Math.max(1e-9,hi-lo) : 0, k=4*((NZ-1-j)*NX+i); img.data[k]=img.data[k+1]=img.data[k+2]=t; img.data[k+3]=255; }
    g.putImageData(img,0,0); return JSON.stringify({ png: c.toDataURL('image/png').split(',')[1], lo, hi, NX, NZ }); })()`));
  if (r.error || !r.png) { console.log('MASK-FAIL', r.error); return r; }
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.png, 'base64')); console.log('shot', `${OUT}/${name}.png`);
  return { lo: r.lo, hi: r.hi, NX: r.NX, NZ: r.NZ };
};

// boot: a fresh 9 x 12 portrait board in the Full tier, a Bricks layer, the Frame region
await viewport(1000, 900, false);
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
const templates = J(await ev(`JSON.stringify([...document.getElementById('editorFrameTemplate')?.options || []].map((o)=>[o.value,o.textContent]))`));
facts.templates = templates;
const rect = (templates.find(([v, t]) => /rect/i.test(t) || /rect/i.test(v)) || templates.find(([v]) => v === '') || [null])[0];
console.log('rectangle template', rect);

// A: the all-around arch with Long & short stones at its curve ends
await setValue('editorFrameTemplate', 'template_11', 'change', 2500);
await frameRegion();
await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset('arch_alt_all'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await clickEl('brickFrameQuoin_long_short', 1500);
await clickEl('brickFrameQuoinParam_curveEnds_on', 1500);
await lay();
await shot('A_arch_2d_editor');
facts.cases.A = await mainCardShot('A_arch_curve_ends');

// D: A with a different fill per family, carved
await toEditor();
await ev(`(async()=>{ const B=${BP}; B.setFrameOrnament('blocks', { motif: 'fill_fish_scale' }); B.setFrameOrnament('curve', { motif: 'fill_diaper' }); B.setFrameOrnament('bands', { motif: 'fill_reeding' }); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await lay();
facts.cases.D = { section: await sectionFacts(), mask: await maskShot('D_arch_three_fills_heightmask') };
await shot('D_arch_three_fills_2d_editor');
facts.cases.D.card = await mainCardShot('D_arch_three_fills');
await clickEl('viewMode_3d', 3500); await settle(); await sleep(2500);
await shot('D_arch_three_fills_3d');
const cam = J(await ev(`(async()=>{ const p=window.__preview, o=p?._orbit, T=window.THREE; if (!o || !T) return JSON.stringify({ error: 'no orbit' });
  o._targetOrb.q.setFromEuler(new T.Euler(0.45, 0, 0.25, 'ZXY')); o._targetOrb.r = 7;
  o._targetOrb.target.set(-4.5 + 2.4, 6 - 3.2, o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,3000));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
if (!cam.error) await shot('D_arch_three_fills_3d_close', cam);

// B: a plain rectangle with Long & short corners, no picks
await toEditor();
await ev(`(async()=>{ const B=${BP}; for (const k of ['blocks','curve','bands']) B.setFrameOrnament(k, null); return 1; })()`);
if (rect !== null) await setValue('editorFrameTemplate', rect, 'change', 2500);
await frameRegion();
await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset('three_band'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await clickEl('brickFrameQuoin_long_short', 1500);
await lay();
await shot('B_rectangle_2d_editor');
facts.cases.B = await mainCardShot('B_rectangle_corners');

// C: B with a fill on Blocks (its Fill scale / Fill border rows)
await toEditor();
await clickEl('brickOrnFamily_blocks_fill_diaper', 1500);
await lay();
facts.cases.C = await mainCardShot('C_rectangle_blocks_fill');

facts.errors = errors;
writeFileSync(`${OUT}/facts.json`, JSON.stringify(facts, null, 2));
console.log(JSON.stringify({ A: facts.cases.A?.lines?.map((l) => [l.id, l.hint]), B: facts.cases.B?.lines?.map((l) => [l.id, l.hint]), C: facts.cases.C?.lines?.map((l) => [l.id, l.fillRows?.length]) }));
console.log('errors', errors.length, errors.slice(0, 3));
ws.close(); stop(); process.exit(0);
