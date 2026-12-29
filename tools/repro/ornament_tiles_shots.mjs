// Ornamental tiles phase 1 (Fred 2026-12-28, ornament-mock-evidence/NOTES.md): shots of the built app, 9x12 portrait.
//  - presets: each Ornamental band preset at its best size (2D whole + corner; 3D whole + corner + a close-up as cut at
//             Masonry ultra) and the live height-mask read-back of its data-brick-ornament pieces
//  - quoins:  the Corners picker's Rosette (Bold rosette) and a Custom Fleur cross (Beveled, 1 in+ corner; and under 1 in: the note)
//  - card:    the Frame card at 390 px (phone, touch): the ornament rows + note, the Custom motif grid
// Usage: node tools/repro/ornament_tiles_shots.mjs <outdir> <http port> <cdp port> [all|presets|quoins|card]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `ornament-tiles-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
/** a page answer parsed, or { error } (one bad read never stops the run) */
const J = (t) => { try { return JSON.parse(t); } catch { return { error: String(t) }; } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { if (clip && clip.error) clip = null; const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 2, ...clip } } : {}) }); if (!r.result?.data) { console.log('SHOT-FAIL', n); return; } const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1000, 900, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); };
const facts = { presets: {}, quoins: {}, card: {} };
const ornFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const orn=f.filter((n)=>n.hasAttribute('data-brick-ornament')), ids={};
  for (const n of orn) { const o=JSON.parse(n.getAttribute('data-brick-ornament')); const k=o.id+(o.profile?':'+o.profile:''); ids[k]=(ids[k]||0)+1; }
  const note=document.getElementById('brickFrameOptionsNote'), qn=document.getElementById('brickFrameQuoinNote');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin ?? null, frameBricks: f.length, ornamentPieces: orn.length, ids,
    look: f.filter((n)=>n.hasAttribute('data-brick-quoin-look')).map((n)=>n.getAttribute('data-brick-quoin-look')).slice(0,1),
    note: note && note.style.display!=='none' ? note.textContent : '', quoinNote: qn && qn.style.display!=='none' ? qn.textContent : '' }); })()`);
// the live height mask read back off the drawn pieces (data-brick-ornament): the spread of the mask inside each ornament piece
// vs a plain piece of the same frame (the 3D carves what this returns)
const maskReadBack = () => ev(`(async()=>{ const M=await import('/b-spline-gen/html/editor/editor-brick-height-mask.js');
  const ed=window.svgEditor, node=ed._sketchLayer.node, el=node.querySelector('[data-brick="frame"][data-brick-ornament]') || node.querySelector('[data-brick="frame"][data-brick-quoin-look]');
  if (!el) return JSON.stringify({ error: 'no ornament piece or quoin stone drawn' });
  const layer=(ed._layers||[]).find((l)=>l && l.id===el.getAttribute('data-layer'));
  const { P }=${ST}, W=Number(P.widthIn)||9, H=Number(P.heightIn)||12, NX=Math.round(W/0.02)+1, NZ=Math.round(H/0.02)+1;
  const m=await M.rasterizeBrickHeightMask(ed, layer, NX, NZ, W, H, {});
  const at=(x,y)=>m.body[Math.round((1-y/H)*(NZ-1))*NX+Math.round((x/W)*(NX-1))];
  const pts=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number));
  const spread=(n)=>{ const P2=pts(n), xs=P2.map((p)=>p[0]), ys=P2.map((p)=>p[1]); const v=[]; for(let i=3;i<17;i++) for(let j=3;j<17;j++){ v.push(at(Math.min(...xs)+i/20*(Math.max(...xs)-Math.min(...xs)), Math.min(...ys)+j/20*(Math.max(...ys)-Math.min(...ys)))); } return Math.max(...v)-Math.min(...v); };
  const orn=[...node.querySelectorAll('[data-brick="frame"][data-brick-ornament]')], plain=[...node.querySelectorAll('[data-brick="frame"]:not([data-brick-ornament])')].filter((n)=>pts(n).length===4);
  const s=orn.slice(0,12).map(spread), p=plain.slice(0,12).map(spread), rel=Number(P.brickSettings && P.brickSettings.reliefIn)||0.125; // body = inches / the set's reliefIn (rasterizeBrickHeightMask)
  const stones=[...node.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')].filter((n)=>(n.getAttribute('data-brick-quoin-look')||'').includes('"motif"'));
  return JSON.stringify({ reliefIn: rel, quoinMotifSpreadIn: stones.slice(0,4).map((n)=>+(spread(n)*rel).toFixed(4)), ornamentSpreadIn: s.map((v)=>+(v*rel).toFixed(4)), plainSpreadIn: p.map((v)=>+(v*rel).toFixed(4)) }); })()`);
const resolution = (v) => setValue('spacing', v, 'change', 2500);
const closeCam3d = async (W, H, ySign, x, y, r) => J(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.5, 0, 0.3, 'ZXY')); o._targetOrb.r = ${r};
  o._targetOrb.target.set(${-W / 2} + ${x}, ${ySign} * (${H / 2} - ${y}), o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
const to2d = async () => { if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); } };
const shoot3d = async (name, extra) => {
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  await shot(`${name}_3d`);
  await shot(`${name}_3d_corner`, { ...(await cornerCam3d(9, 12, Y_SIGN)), scale: 1 });
  if (extra) await extra();
  await clickEl('viewMode_2d', 2500); await frameRegion();
};

// the frame's top-left corner on screen (the laid frame bricks' own extent), for the zoomed 2D shot
const cornerClip2d = async () => J(await ev(`(()=>{ const f=[...document.querySelectorAll('[data-brick="frame"]')].map((n)=>n.getBoundingClientRect()).filter((r)=>r.width>0);
  const x0=Math.min(...f.map((r)=>r.left)), y0=Math.min(...f.map((r)=>r.top)), x1=Math.max(...f.map((r)=>r.right));
  const s=(x1-x0)*0.34; return JSON.stringify({ x: Math.max(0, x0-4), y: Math.max(0, y0-4), width: s, height: s }); })()`));
// 3D: the camera brought over the top-left corner (a raking tilt so a raised stone's sides and a cut edge read), the canvas shot
const cornerCam3d = async (W, H, ySign) => J(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.55, 0, 0.35, 'ZXY')); o._targetOrb.r = 9;
  o._targetOrb.target.set(${-W / 2 + 2.2}, ${ySign} * ${H / 2 - 2.2}, o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
const Y_SIGN = Number(process.env.QUOIN_Y_SIGN || 1);
// boot: a fresh 9x12 portrait board in the Full tier, a Bricks layer, the Frame region
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', '', 'change', 2500);
await frameRegion();

if (PART === 'all' || PART === 'presets') {
  for (const [tile, size] of [['ornamental', 1], ['ornamental_bold', 1.25], ['ornamental_beveled', 1]]) {
    await to2d();
    await clickEl('brickFrameQuoin_none', 800);
    await clickEl(`brickFramePreset_${tile}`, 1200);
    await setValue('brickSize', size, 'change', 1500);
    await lay();
    facts.presets[tile] = J(await ornFacts());
    facts.presets[tile].mask = J(await maskReadBack());
    console.log(tile, JSON.stringify(facts.presets[tile]));
    await shot(`preset_${tile}_2d`);
    await shot(`preset_${tile}_2d_corner`, await cornerClip2d());
    await shoot3d(`preset_${tile}`, async () => {
      // the close-up as cut: Masonry ultra (the note's recommendation), raking light over the top band's tiles
      const res0 = await ev(`document.getElementById('spacing')?.value`); await resolution(0.008); await settle();
      await shot(`preset_${tile}_3d_closeup_ultra`, { ...(await closeCam3d(9, 12, Y_SIGN, 4.5, 0.9, 4)), scale: 1 });
      await resolution(res0); await settle(); // back to the app's own value (not a fixed one: the next 3D views carve as the app does)
    });
  }
}

if (PART === 'all' || PART === 'quoins') {
  await to2d();
  await clickEl('brickFramePreset_plain', 800); await clickEl('brickFrameOption_bands_2', 800); await clickEl('brickFrameOption_style_soldier', 800);
  await setValue('brickSize', 0.75, 'change', 1500);
  const BPm = BP;
  const cases = [
    ['rosette', () => clickEl('brickFrameQuoin_rosette', 1500)],
    ['fleur_1in', () => ev(`(async()=>{ const B=${BPm}; const Q=await import('/b-spline-gen/html/core/bricks/quoin-types.js'); B.setFrameQuoin({ ...Q.quoinParamsOf('rosette'), type:'custom', motif:'fleur_cross', size:1.25 }); await new Promise(r=>setTimeout(r,1500)); return 1; })()`)],
    ['fleur_small_note', () => ev(`(async()=>{ const B=${BPm}; const Q=await import('/b-spline-gen/html/core/bricks/quoin-types.js'); B.setFrameQuoin({ ...Q.quoinParamsOf('rosette'), type:'custom', motif:'fleur_cross', size:1 }); await new Promise(r=>setTimeout(r,1500)); return 1; })()`)],
  ];
  for (const [name, pick] of cases) {
    await to2d();
    await pick(); await lay();
    facts.quoins[name] = J(await ornFacts());
    facts.quoins[name].mask = J(await maskReadBack());
    console.log(name, JSON.stringify(facts.quoins[name]));
    await shot(`quoin_${name}_2d`);
    await shot(`quoin_${name}_2d_corner`, await cornerClip2d());
    if (name !== 'fleur_small_note') await shoot3d(`quoin_${name}`, async () => {
      const res0 = await ev(`document.getElementById('spacing')?.value`); await resolution(0.008); await settle();
      await shot(`quoin_${name}_3d_closeup_ultra`, { ...(await closeCam3d(9, 12, Y_SIGN, 0.6, 0.6, 3)), scale: 1 });
      await resolution(res0); await settle(); // back to the app's own value (not a fixed one: the next 3D views carve as the app does)
    });
  }
}

if (PART === 'all' || PART === 'card') {
  await to2d();
  await clickEl('brickFrameQuoin_none', 800);
  await clickEl('brickFramePreset_ornamental_bold', 1200); await setValue('brickSize', 1.25, 'change', 1500);
  await clickEl('brickFrameOrnament_profile_rounded', 1500); await lay(); // Rounded: the egg-and-dart strip is under its minimum
  await clickEl('editorApply', 3000); await settle();
  await viewport(390, 844, true); await sleep(1200);
  const sidebarRow = (rowId) => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
    await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
    const e=document.getElementById(${JSON.stringify(rowId)}); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,500)); return e && e.getClientRects().length ? 'ok' : 'ROW HIDDEN'; })`);
  const touch = (sel) => ev(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].filter((b)=>b.getClientRects().length).map((b)=>({ id:b.id, h:Math.round(b.getBoundingClientRect().height), w:Math.round(b.getBoundingClientRect().width) })).filter((x)=>x.h<28||x.w<28))`);
  for (const t of ['easy', 'full']) {
    console.log('tier', await tier(t));
    console.log('sidebar', await sidebarRow('brickFrameOptionsRow'));
    facts.card[`390-${t}`] = { small: J(await touch('#brickFrameOptionsRow button')), ...J(await ornFacts()) };
    await shot(`card_390_${t}_ornament_rows`);
  }
  await clickEl('brickFramePresetTrigger', 800); await shot('card_390_full_frame-picker-open');
  facts.card.pickerOpen = { small: J(await touch('#brickFramePresetList button')) };
  await clickEl('brickFramePresetTrigger', 600);
  await clickEl('brickFrameQuoin_custom', 1500); await clickEl('brickFrameQuoinParam_face_motif', 1500);
  console.log('sidebar', await sidebarRow('brickFrameQuoinParams'));
  facts.card.customMotif = { small: J(await touch('#brickFrameQuoinParams button')), ...J(await ornFacts()) };
  await shot('card_390_full_corners-custom-motif');
  await clickEl('brickFrameQuoinParam_motifTrigger', 800); await shot('card_390_full_corners-motif-grid-open');
  facts.card.motifGrid = { small: J(await touch('#brickFrameQuoinParam_motif button')) };
  await viewport(1000, 900, false); await sleep(1000);
}
writeFileSync(`${OUT}/facts${PART === 'all' ? '' : '-' + PART}.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length);
ws.close(); process.exit(0);
