// corners-row-curve-ends (Fred 2026-12-31): (1) "why is corner brick check box gone?" -- the Corners row on a portal whose
// only stones are at curve ends (template_5 6 x 9, Twin soldier, Bottom edge off + Sills); (2) "see how sills have the brick
// band show through" -- the Arch preset with Bottom edge off + Sills, the left sill in 2D and 3D close up; (3) "why doesn't it
// do sills" -- template_17 8 x 10 (arc feet), Soldier + Stretcher 0.6 in, Bottom edge off + Sills, in 2D (PART=sills: only this);
// (4) PART=sillsize: the Sill size row at 390 px + the sills at the slider's two ends (template_5 9 x 12, Three band 0.75 in).
// Usage: node tools/repro/corners_row_sills_shots.mjs <outdir> <http port> <cdp port> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Headless Chrome (windowsHide), Math.random seeded.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8994', CDP = Number(process.argv[4] || 9594), TAG = process.argv[5] || 'shot';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `corners-row-sills-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 80 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip, scale = 1) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale, ...clip } } : {}) }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1400, 1000, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 3000); };
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };
const facts = { tag: TAG };
const PART = process.env.PART || 'all';

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 6, 'change', 1500); await setValue('heightIn', 9, 'change', 1500);
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);

// a board's frame: template, preset, size, Bottom edge off + Sills, laid
const setup = async (template, preset) => {
  await setValue('editorFrameTemplate', template, 'change', 2500);
  await frameRegion();
  await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset(${JSON.stringify(preset)}); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await setValue('brickSize', 0.48214, 'change', 1500);
  await clickEl('brickFrameBottomEdge_off', 1200);
  await ev(`(async()=>{ const B=${BP}; B.setFrameSills(true); await new Promise(r=>setTimeout(r,1200)); return 1; })()`);
  await lay();
};
const quoinRow = () => ev(`(async()=>{ const r=document.getElementById('brickFrameQuoinRow'); const S=${ST};
  return JSON.stringify({ shown: !!r && r.style.display !== 'none', rows: [...document.querySelectorAll('#brickFrameQuoinParams .cad-label')].map((l)=>l.textContent),
    tiles: document.querySelectorAll('#brickFrameQuoinList button').length, bottomEdge: S.P.brickSettings.frameBottomEdge, sills: S.P.brickSettings.frameSills,
    preset: S.P.brickSettings.frameBandPreset, template: document.getElementById('editorFrameTemplate')?.value }); })()`);
const toFrameCard = (scrollId) => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.getElementById(${JSON.stringify(scrollId)}); e?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,500)); return e ? 'ok' : 'no row'; })`);

if (PART === 'all') {
// (1) the Corners row: template_5, Twin soldier, portal + sills, a Corners pick with Stones at curve ends on (when the row shows)
await setup('template_5', 'double_soldier');
facts.cornersRow = JSON.parse(await quoinRow());
console.log('corners row', JSON.stringify(facts.cornersRow));
await ev(`(async()=>{ document.activeElement?.blur?.(); return 1; })()`);
await shot('t5_twin_portal_2d');
await clickEl('editorApply', 3000); await settle();
await viewport(390, 844, true); await sleep(1200);
console.log('card', await toFrameCard('brickFrameBottomEdgeRow')); await sleep(800);
facts.cornersRow390 = JSON.parse(await quoinRow());
await shot('t5_twin_portal_frame_card_390');
if (facts.cornersRow390.shown) {
  await clickEl('brickFrameQuoin_long_short', 1500);
  await clickEl('brickFrameQuoinParam_curveEnds_on', 1500); await settle(); await sleep(1500);
  console.log('card', await toFrameCard('brickFrameQuoinRow')); await sleep(800);
  facts.cornersRowPicked = JSON.parse(await quoinRow());
  facts.curveEndStones = await ev(`(async()=>document.querySelectorAll('[data-brick="frame"][data-brick-id^="quoin-curve-end"]').length)()`);
  await shot('t5_twin_portal_corners_curve_ends_390');
}
await viewport(1400, 1000, false); await sleep(1200);

// (2) the sill: Arch, template_2 6 x 9, portal + sills -- the left sill close up in 2D, then 3D
await enter2d();
await setup('template_2', 'arch_keystone');
const sillNodes = () => ev(`(async()=>{ const out=[]; for (const n of document.querySelectorAll('[data-brick="frame"], [data-brick="arch"], [data-brick]')) {
  const id=n.getAttribute('data-brick-id')||''; const pts=(n.getAttribute('points')||'').trim().split(/\\s+/).filter(Boolean).map((q)=>q.split(',').map(Number)); if (pts.length<3) continue;
  const ys=pts.map((p)=>p[1]), xs=pts.map((p)=>p[0]); if (Math.max(...ys) < 8.0 || Math.min(...xs) > 1.8) continue; // the bottom-left foot
  const r=n.getBoundingClientRect(); out.push({ id, kind: n.getAttribute('data-brick'), x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), sx: r.x, sy: r.y, sw: r.width, sh: r.height }); }
  return JSON.stringify(out); })()`);
facts.sillFoot = JSON.parse(await sillNodes());
console.log('foot', JSON.stringify(facts.sillFoot.filter((p) => /sill|stone/.test(p.id))));
const stone = facts.sillFoot.find((p) => /arch-stone-3/.test(p.id)) || facts.sillFoot[0];
if (stone) {
  const box = { x: stone.sx - stone.sw * 0.6, y: stone.sy - stone.sh * 0.9, width: Math.max(stone.sw, stone.sh) * 3.2, height: stone.sh * 2.2 };
  await shot('arch_portal_sill_2d', box, 3);
}
await shot('arch_portal_2d');
await frameRegion();
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
const W = 6, H = 9, cx = 0.9, cy = 8.4;
const c3 = JSON.parse(await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.7, 0, 0.0, 'ZXY')); o._targetOrb.r = 3.2;
  o._targetOrb.target.set(${cx - W / 2}, ${H / 2 - cy}, 0);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:c.x,y:c.y,width:c.width,height:c.height}); })()`));
await shot('arch_portal_sill_3d', c3);
}
// (4) PART=sillsize (Fred 2026-12-31, "the sill simply needs a slider for size"): template_5 9 x 12, Three band, portal + sills --
// the Sill size row on the 390 px Frame card (its one line fits, touch heights), then the sills in 2D at the slider's two ends
if (PART === 'sillsize') {
  await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
  await setup('template_5', 'three_band');
  await setValue('brickSize', 0.75, 'change', 1500); await lay();
  const sill = () => ev(`(async()=>{ const S=${ST}; const row=document.getElementById('brickFrameSillSizeRow'); const line=row?.querySelector('.cad-slider-row');
    const sl=document.getElementById('brickFrameSillSizeSlider'), box=document.getElementById('brickFrameSillSize'), r=(e)=>e?e.getBoundingClientRect():null;
    const rr=r(line), card=r(row?.parentElement), kids=line?[...line.children].map((c)=>{ const b=c.getBoundingClientRect(); return { tag:c.tagName, x0:+b.left.toFixed(1), x1:+b.right.toFixed(1), y0:+b.top.toFixed(1), h:+b.height.toFixed(1) }; }):[];
    const steppers=[...(row?.querySelectorAll('button')||[])].map((b)=>+b.getBoundingClientRect().height.toFixed(1));
    let area=0, n=0; for (const e of (window.svgEditor?._sketchLayer?.node?.querySelectorAll('[data-brick="frame"]')||[])) { if (!/block-sill-/.test(e.getAttribute('data-brick-id')||'')) continue; const b=e.getBBox(); area+=b.width*b.height; n++; }
    return JSON.stringify({ shown: !!row && row.offsetParent!==null, value: S.P.brickSettings.frameSillSizeIn, min: sl?+sl.min:null, max: sl?+sl.max:null, slider: sl?+sl.value:null, box: box?+box.value:null,
      line: rr?{ w:+rr.width.toFixed(1), h:+rr.height.toFixed(1), x1:+rr.right.toFixed(1) }:null, cardX1: card?+card.right.toFixed(1):null, overflow: line?line.scrollWidth>line.clientWidth:null,
      oneLine: kids.length>1 && kids.every((k)=>Math.abs((k.y0+k.h/2)-(kids[0].y0+kids[0].h/2))<4), kids, steppers, sliderH: sl?+r(sl).height.toFixed(1):null, boxH: box?+r(box).height.toFixed(1):null, sills: n, area:+area.toFixed(3), vw: innerWidth }); })()`);
  await ev(`(async()=>{ (${BP}).selectBrickRegion(null); document.activeElement?.blur?.(); return 1; })()`); await sleep(700);
  facts.sill2dDefault = JSON.parse(await sill());
  await shot('t5_three_band_sill_size_default_2d');
  await clickEl('editorApply', 3000); await settle();
  await viewport(390, 844, true); await sleep(1200);
  console.log('card', await toFrameCard('brickFrameSillsRow')); await sleep(800);
  await ev(`(async()=>{ document.getElementById('brickFrameSillSizeRow')?.scrollIntoView({ block: 'center' }); await new Promise((r)=>setTimeout(r,700)); return 1; })()`);
  facts.sillRow390 = JSON.parse(await sill());
  console.log('row 390', JSON.stringify(facts.sillRow390));
  await shot('t5_three_band_sill_size_row_390');
  await viewport(1400, 1000, false); await sleep(1200);
  await enter2d(); await frameRegion();
  for (const end of ['min', 'max']) {
    await setValue('brickFrameSillSizeSlider', facts.sillRow390[end], 'change', 3000); await settle();
    await ev(`(async()=>{ (${BP}).selectBrickRegion(null); document.activeElement?.blur?.(); return 1; })()`); await sleep(700);
    facts['sill2d_' + end] = JSON.parse(await sill());
    console.log(end, JSON.stringify({ value: facts['sill2d_' + end].value, sills: facts['sill2d_' + end].sills, area: facts['sill2d_' + end].area }));
    await shot(`t5_three_band_sill_size_${end}_2d`);
    await frameRegion();
  }
  writeFileSync(`${OUT}/${TAG}_sillsize_facts.json`, JSON.stringify({ facts, errors }, null, 2));
  ws.close(); chrome.kill(); process.exit(0);
}
// (3) the sills on an arc foot: template_17 8 x 10, Soldier + Stretcher at 0.6 in, portal + sills
await viewport(1400, 1000, false); await sleep(800);
await enter2d();
await setValue('widthIn', 8, 'change', 1500); await setValue('heightIn', 10, 'change', 1500);
await setup('template_17', 'soldier_stretcher');
await setValue('brickSize', 0.6, 'change', 1500); await lay();
facts.t17Sills = await ev(`(async()=>[...document.querySelectorAll('[data-brick="frame"]')].filter((n)=>/block-sill-/.test(n.getAttribute('data-brick-id')||'')).length)()`);
console.log('t17 sills', facts.t17Sills);
await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(700);
await shot('t17_soldier_stretcher_portal_sills_2d');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log(JSON.stringify(facts.cornersRow390 || null), JSON.stringify(facts.cornersRowPicked || null), facts.curveEndStones, 't17 sills', facts.t17Sills);
ws.close(); chrome.kill(); process.exit(0);
