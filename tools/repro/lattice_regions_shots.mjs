// Lattice regions (Fred 2026-12-25, "Lattice = regions, not tools"): main app + editor per region row (Lattice / Rails /
// Ties / Nodes / Contour), the + Add result and the bug case (Regenerate on a Shape lattice). Built on brick_regions_shots.mjs.
// Usage: node tools/repro/lattice_regions_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port> (this build, or the base's for "before").
// A fresh board (storage cleared, Math.random seeded): + Lattice in the editor (generated at once), its Boundary set to
// Shape (Contour row), Regenerate (the bug case: stays inside the outline), then each region row in the editor's Layers,
// then Apply and the same rows in the main app's list (its attached card). Facts per step -> <tag>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}x${H}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `lattice-regions-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
// an element brought to the middle of its scroller (the editor panel / the sidebar)
const show = (elId) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.scrollIntoView({ block: 'center' }); await new Promise(r=>setTimeout(r,500)); const b=e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)].join(','); })()`);
// the phone's editor drawer dragged up by its handle (a real touch drag), so the panel's sections are on screen
const drawerUp = async () => {
  const r = await ev(`(()=>{ const h=document.querySelector('.editor-drawer-handle'); if(!h) return null; const b=h.getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2]; })()`);
  if (!r) { console.log('drawer handle MISSING'); return; }
  const [x, y] = r, to = Math.round(H * 0.3);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (to - y) * k / 8 }] }); await sleep(30); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
  console.log('drawer', await ev(`document.querySelector('.editor-drawer')?.getBoundingClientRect().height`));
};
const facts = {};
const note = async (label, expr) => { facts[label] = await ev(`(async()=>{ const $=(i)=>document.getElementById(i); const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'; return JSON.stringify(${expr}); })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } }); console.log(label, JSON.stringify(facts[label])); };



const vis = `(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'`;
const latticeFacts = `{ rails: document.querySelectorAll('[data-lattice="rail"]').length, ties: document.querySelectorAll('[data-lattice="tie"]').length,
  nodes: document.querySelectorAll('[data-lattice="node"]').length, contour: document.querySelectorAll('[data-contour-seg]').length,
  kind: (()=>{ const ed=window.svgEditor; const o=ed._layers.find((l)=>l.pattern && l.pattern.layers); const p=o && o.pattern; return p ? (p.extent && p.extent.mode === 'boundary' ? ((p.contour||{}).fromFrame||{}).on ? 'frame' : 'shape' : 'board') : null; })(),
  carve: window.svgEditor._layers.filter((l)=>l.patternOwner || (l.pattern && l.pattern.layers)).map((l)=>l.name+':'+l.carve) }`;
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
if (phone) await drawerUp();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_lattice', 4000); await settle();
await note('afterAdd', `{ rows: [...document.querySelectorAll('#editorLayerStackList [id^="edStackRow_"]')].map(e=>e.id+':'+e.textContent.trim().slice(0,24)+':icon='+!!(e.closest('.ed-stack-sub, .layer-card-head')||e).querySelector('svg')), lattice: ${latticeFacts}, undo: window.svgEditor._undoStack.length, tab: document.querySelector('.editor-tab.active, [id^="editorTab"].active')?.id || '' }`);
await shot('E0-after-add');
const edRows = async () => JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-stack-type="lattice"] [id^="edStackRow_"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`));
let rows = await edRows(); console.log('rows', JSON.stringify(rows));
const rowOf = (word) => (rows.find((r) => r.t.toLowerCase().includes(word.toLowerCase()) && /__/.test(r.id)) || {}).id;
const featureRow = () => (rows.find((r) => !/__/.test(r.id)) || {}).id;
const edNote = (tag) => note(`ed_${tag}`, `{ branches: [...document.querySelectorAll('#editorDrawerContent .drawer-branch[id^="latticeBranch_"], #editorDrawerContent #drawBranch_stamp')].filter(${vis}).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top).map(b=>b.id+(b.classList.contains('open')?'':':folded')),
  stampTitle: document.querySelector('#drawBranch_stamp_head .drawer-branch-title')?.textContent || '', scope: document.getElementById('editorDrawerContent')?.getAttribute('data-ed-region') || '',
  follow: (()=>{ const f=document.getElementById('stampLatticeFollow'); return f && !f.hidden ? [...f.querySelectorAll('button.active')].map(b=>b.textContent.trim()).join() : 'hidden'; })(),
  hdr: [...document.querySelectorAll('#editorDrawerContent [id^="latticeBranch_"] > .drawer-branch-head')].filter(${vis}).slice(0,2).map(h=>getComputedStyle(h).backgroundColor),
  bar: [...document.querySelectorAll('#editorToolBarGroup button, #editorToolbar .tool-btn')].filter(${vis}).map(b=>b.id||b.title).slice(0,16), toolLattice: (()=>{ const t=document.getElementById('toolLattice'); return t ? (${vis})(t) : 'none'; })(),
  mode: window.svgEditor._currentMode, lattice: ${latticeFacts} }`);
// the first branch ON SCREEN (the CSS order puts a region's own groups above its Stamp: the smallest top, not the DOM's first)
const pick = async (id, tag) => { console.log('pick', tag, id, await clickEl(id, 1500)); await ev(`(()=>{ const s=[...document.querySelectorAll('#editorDrawerContent .drawer-branch[id^="latticeBranch_"], #editorDrawerContent #drawBranch_stamp')].filter(e=>e.getBoundingClientRect().height>0).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top)[0]; if (s) s.scrollIntoView({ block: 'start' }); })()`); await sleep(400); };
// the bug case: a Shape lattice (Contour row > Boundary: Shape), then the ONE Regenerate
const contourId = rowOf('Contour');
if (contourId) await pick(contourId, 'contour'); else { console.log('no Contour row yet (a Board lattice): Boundary from the Lattice row'); await pick(featureRow(), 'lattice'); }
await note('boundaryReachable', `(${vis})(document.getElementById('shapeLatticeKindShape'))`);
await show('shapeLatticeKindShape'); await clickEl('shapeLatticeKindShape', 3000); await settle();
rows = await edRows(); console.log('rows', JSON.stringify(rows));
await note('bug_beforeRegenerate', latticeFacts);
await show('shapeLatticeGenerate'); await clickEl('shapeLatticeGenerate', 3000); await settle();
await note('bug_afterRegenerate', `{ ...${latticeFacts}, railsInsideOutline: (()=>{ const segs=[...document.querySelectorAll('[data-contour-seg]')].map(e=>e.getBBox()); if(!segs.length) return null; const x0=Math.min(...segs.map(b=>b.x)), x1=Math.max(...segs.map(b=>b.x+b.width)), y0=Math.min(...segs.map(b=>b.y)), y1=Math.max(...segs.map(b=>b.y+b.height)); return [...document.querySelectorAll('[data-lattice="rail"]')].every(r=>{ const b=r.getBBox(); return b.x>=x0-0.01 && b.x+b.width<=x1+0.01 && b.y>=y0-0.01 && b.y+b.height<=y1+0.01; }); })() }`);
await shot('E-bug-shape-regenerate');
for (const [word, tag] of [[null, 'lattice'], ['Rails', 'rails'], ['Ties', 'ties'], ['Nodes', 'nodes'], ['Contour', 'contour']]) {
  const id = word ? rowOf(word) : featureRow();
  if (!id) { console.log('no row', word); facts[`ed_${tag}`] = 'NO ROW'; continue; }
  await pick(id, tag); await edNote(tag); await shot(`E-${tag}`);
}
await clickEl('editorApply', 3000); await settle();
const side = async (word, tag) => {
  const id = await ev(`(()=>{ const all=[...document.querySelectorAll('#layerStackList [id^="layerCardName_"], #layerStackList [id^="layerCardSub_"]')]; const e=all.find(x=>${word ? `x.id.startsWith('layerCardSub_') && x.textContent.trim().toLowerCase().includes(${JSON.stringify(word)}.toLowerCase())` : `x.id.startsWith('layerCardName_') && /^Lattice/.test(x.textContent.trim())`}); return e ? e.id : null; })()`);
  console.log('side', word, id, id && await clickEl(id, 1500));
  await ev(`(async()=>{ const e=document.getElementById('layerStackCard'); if (e) e.scrollIntoView({ block: 'start' }); await new Promise(r=>setTimeout(r,500)); })()`);
  await note(`main_${tag}`, `{ head: document.querySelector('#layerStackCard .layer-card-head, #layerStackCard .layer-card-detail-head')?.textContent.trim().slice(0,60) || '',
    groups: [...document.querySelectorAll('#layerStackCard .layer-card-group')].filter(${vis}).map(g=>g.dataset.cardGroup+':'+(g.classList.contains('is-folded')?'folded':'open')+'='+[...g.querySelectorAll(':scope > .layer-card-group-body > [id]')].map(c=>c.id).join('+')),
    door: !!document.querySelector('#layerStackCard .layer-card-edit2d, #layerStackCard .layer-card-door'),
    tools: [...document.querySelectorAll('#layerStackCard .tool-btn, #layerStackCard #toolLattice')].filter(${vis}).map(b=>b.id),
    hdr: [...document.querySelectorAll('#layerStackCard .layer-card-group > .layer-card-group-head')].filter(${vis}).slice(0,3).map(h=>h.textContent.trim()+'|'+getComputedStyle(h).backgroundColor+'|'+getComputedStyle(h.parentElement).borderLeftColor+'|'+getComputedStyle(h.parentElement).backgroundColor),
    stampTitle: document.querySelector('#layerStackCard #drawBranch_stamp_head .drawer-branch-title')?.textContent || '',
    rows: [...document.querySelectorAll('#layerStackList [id^="layerCardSub_"], #layerStackList [id^="layerCardName_"]')].filter(${vis}).map(e=>e.textContent.trim().slice(0,16)+':icon='+!!(e.closest('[data-stack-key]')||e).querySelector('svg')) }`);
  await shot(`M-${tag}`);
};
await side(null, 'lattice'); await side('Rails', 'rails'); await side('Ties', 'ties'); await side('Nodes', 'nodes'); await side('Contour', 'contour');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length); console.log('done');
ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
