// Brick frame redo (Fred 2026-12-26, BRICK-FRAME-SPEC.md "Build it"): shots of the built app.
//  - the Frame card at 390 px (phone, touch) and 1000 px, Easy and Full
//  - every picker entry x option on template_2 4x6 and on a 7x9 rectangle (the 2D editor, all through the real chips/buttons)
//  - Quoin corner size at 3 sizes on both boards
//  - a Pascal-like saved board (template_2 4x6, Grey brick 0.4 in, Max Height 0.065, Crenellated): raised height before (the
//    absolute rule a saved board keeps) and after (share of Max Height, a new board's rule), 3D
// Usage: node tools/repro/brick_frame_redo_shots.mjs <outdir> <http port> <cdp port> [all|boards|card|pascal]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-frame-redo-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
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
const facts = { boards: {}, corner: {}, pascal: {}, card: {} };
const frameFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const bands=new Set(f.map((n)=>n.getAttribute('data-brick-band')));
  const note=document.getElementById('brickFrameOptionsNote'); const unfit=[...document.querySelectorAll('#brickFrameOptionsList .unfit')].map((b)=>b.id);
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, frameBricks: f.length, bands: bands.size,
    note: note && !note.hidden ? note.textContent.trim() : '', unfit, cornerSize: P.brickSettings.frameCornerSize ?? null }); })()`);

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();

const PICKER = JSON.parse(await ev(`(async()=>{ const L=await import('/b-spline-gen/html/core/bricks/library.js'); return JSON.stringify(L.FRAME_PICKER.map((e)=>({ id:e.id, axes:e.axes.map((a)=>a.key), options:e.options }))); })()`));
const BOARDS = [{ tag: 't2-4x6', W: 4, H: 6, tpl: 'template_2', size: 0.5 }, { tag: 'rect-7x9', W: 7, H: 9, tpl: '', size: 0.5 }];
const setBoard = async (b) => {
  await setValue('widthIn', b.W, 'change', 1500); await setValue('heightIn', b.H, 'change', 1500);
  await setValue('editorFrameTemplate', b.tpl, 'change', 2500);
  await frameRegion();
  await setValue('brickSize', b.size, 'change', 1500);
};
const pick = async (entry, option) => {
  const r = await clickEl(`brickFramePreset_${entry.id}`, 600);
  for (const k of entry.axes) await clickEl(`brickFrameOption_${k}_${option[k]}`, 600);
  return r;
};
for (const b of (PART === 'all' || PART === 'boards') ? BOARDS : []) {
  await setBoard(b);
  await setValue('brickFrameCornerSize', '', 'change', 600); // each board's options at the preset's own corner size
  facts.boards[b.tag] = {};
  for (const entry of PICKER) {
    for (const option of entry.options) {
      if (entry.id !== 'none') { await clickEl('brickFramePreset_none', 400); }
      await pick(entry, option);
      await lay();
      const name = [entry.id, ...entry.axes.map((k) => option[k])].join('-');
      facts.boards[b.tag][name] = JSON.parse(await frameFacts());
      console.log(b.tag, name, JSON.stringify(facts.boards[b.tag][name]));
      await shot(`${b.tag}_${name}`);
    }
  }
  // Quoin corner size (x the band stack depth): 1, 1.25 (the preset's own), 2 -- 1 band
  facts.corner[b.tag] = {};
  await clickEl('brickFramePreset_none', 400); await pick(PICKER.find((e) => e.id === 'quoin'), { bands: 1 });
  for (const cs of [1, 1.25, 2]) {
    await setValue('brickFrameCornerSize', cs, 'change', 1500); await lay();
    facts.corner[b.tag][cs] = JSON.parse(await frameFacts());
    console.log('corner', b.tag, cs, JSON.stringify(facts.corner[b.tag][cs]));
    await shot(`${b.tag}_corner-size-${String(cs).replace('.', 'p')}`);
  }
}

// ---- the card in the MAIN app's sidebar (where Easy hides the Full rows: styles/layout-app.css .cad-sidebar), on Quoin 2 bands
// (its corner-size row shows): 390 (phone, touch) and 1000, Easy and Full
if (PART === 'all' || PART === 'card') {
  await setBoard(BOARDS[0]);
  await setValue('brickFrameCornerSize', '', 'change', 600);
  await clickEl('brickFramePreset_none', 400); await pick(PICKER.find((e) => e.id === 'quoin'), { bands: 2 }); await lay();
  await clickEl('editorApply', 3000); await settle();
  const sidebarFrame = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
    await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
    const e=document.querySelector('.cad-sidebar #brickFramePresetRow') || document.getElementById('brickFramePresetRow'); e?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,500)); return 'ok'; })`);
  const cardFacts = () => ev(`(async()=>{ const vis=(id)=>{ const e=document.getElementById(id); return !!e && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden'; };
    const rows=['brickFramePresetRow','brickFrameOptionsRow','brickFrameCornerSizeRow','brickFrameBandPatternRow','brickFrameOffsetRow','brickSizeBlock'];
    const small=[...document.querySelectorAll('#brickFrameOptionsList button, #brickFrameCornerSizeRow button, #brickFramePresetTrigger')].filter((b)=>b.getClientRects().length).map((b)=>({ id:b.id, h:Math.round(b.getBoundingClientRect().height), w:Math.round(b.getBoundingClientRect().width) })).filter((x)=>x.h<28||x.w<28);
    const inSidebar=!!document.getElementById('brickFramePresetRow')?.closest('.cad-sidebar');
    return JSON.stringify({ tier: document.body.dataset.uiTier, inSidebar, shown: rows.filter(vis), small }); })()`);
  for (const [vw, vh, mobile] of [[390, 844, true], [1000, 900, false]]) {
    await viewport(vw, vh, mobile); await sleep(1200);
    for (const t of ['easy', 'full']) {
      console.log('tier', await tier(t));
      console.log('sidebar frame', await sidebarFrame());
      facts.card[`${vw}-${t}`] = JSON.parse(await cardFacts());
      console.log('card', vw, t, JSON.stringify(facts.card[`${vw}-${t}`]));
      await shot(`card_${vw}_${t}`);
    }
  }
  // the picker opened (phone, Easy): the 6 chips
  await viewport(390, 844, true); await sleep(800); await tier('easy'); await sidebarFrame();
  await clickEl('brickFramePresetTrigger', 700); await shot('card_390_easy_picker-open');
  await clickEl('brickFramePresetTrigger', 500);
  await viewport(1000, 900, false); await sleep(1000); await tier('full');
}

// ---- Pascal-like: template_2 4x6, Grey brick (set 4) on the frame at 0.4 in, Max Height 0.065, Crenellated (Raised: Dentil)
if (PART === 'all' || PART === 'pascal') {
  await clickEl('viewMode_2d', 2500); await frameRegion();
  await setBoard({ ...BOARDS[0], size: 0.4 });
  await clickEl('brickSet_4', 1200);
  await setValue('brickReliefHeight', 0.065, 'change', 1200);
  await clickEl('brickFramePreset_none', 400); await pick(PICKER.find((e) => e.id === 'raised'), { look: 'dentil' });
  // the laid frame's own height offsets (data-brick-height-offset, what the height mask adds to each piece's face) + the 3D hash
  const pascalFacts = () => ev(`(async()=>{ const m=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')].map((n)=>Number(n.getAttribute('data-brick-height-offset')||0));
    const by={}; for (const v of f) { const k=v.toFixed(4); by[k]=(by[k]||0)+1; }
    const h=m.lastResult?.heights; let x=2166136261; if (h) for (let i=0;i<h.length;i++){ x^=Math.round(h[i]*1e5); x=Math.imul(x,16777619);} 
    return JSON.stringify({ rule: m.P.brickSettings.reliefRule, reliefIn: m.P.brickSettings.reliefIn, frameBricks: f.length, offsets: by, maxOffset: Math.max(...f), heightsHash: h ? (x>>>0).toString(36) : null }); })()`);
  for (const [tag, rule] of [['before-absolute', 'absolute'], ['after-share', 'share']]) {
    if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); }
    // 'absolute' = what main/app-init.js MIGRATIONS 'relief-share-legacy' writes on a board saved before the redo
    await ev(`(async()=>{ const { P }=${ST}; P.brickSettings.reliefRule=${JSON.stringify(rule)}; return 1; })()`);
    await lay();
    facts.pascal[tag] = JSON.parse(await pascalFacts());
    await shot(`pascal-like_${tag}_2d`);
    await clickEl('editorApply', 3000); await settle();
    await clickEl('viewMode_3d', 3500);
    facts.pascal[tag].heightsHashAfterApply = JSON.parse(await pascalFacts()).heightsHash;
    console.log('pascal', tag, JSON.stringify(facts.pascal[tag]));
    await shot(`pascal-like_${tag}_3d`);
  }
}
writeFileSync(`${OUT}/facts${PART === 'all' ? '' : '-' + PART}.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
