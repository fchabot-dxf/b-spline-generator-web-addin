// Easy layer trim (owner 2026-12-27): the main app's Features card in Easy and Full -- a copy of layer_card_redesign_shots.mjs
// that, in Easy, clips from the sheet's title band to its foot (the blocks' Easy look and their own "N more settings" feet), adds
// Board > Stock Dimensions in Easy (the reference look) and records, per block, the settings Easy shows and its foot.
// Usage: node tools/repro/easy_layer_trim_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag> [changed] [targets,...]
// 'changed': two HIDDEN brick settings moved off their default first (Soften edges 0.05 on the Bricks card, the Wall's Level
// typed 0.0625 through its own box) -- the card blocks' feet should say "N changed". [targets]: only those shots (and Easy only).
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random
// seeded): Bricks, a two-layer Vector and a Lattice added from the editor's '+', back to 3D, then each selection's card.
// Facts per shot (the sections, their heads, the touch sizes of the chevrons) -> <tag>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}`;
const CHANGED = process.argv[8] === 'changed', ONLY = process.argv[9] ? process.argv[9].split(',') : null;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `easy-layer-trim-chrome-${CDP}`);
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
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,800)); return document.body.dataset.uiTier; })()`);
const facts = {};

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
for (const t of ['brick', 'draw', 'lattice']) { await clickEl('editorLayerStackAddBtn', 600); await clickEl(`editorLayerStackAdd_${t}`, 3500); }
// the Vector gets a second inner layer (its feature row then shows its feature-wide rows only)
console.log('vector layer', await ev(`(async()=>{ const S=${LS}; const v=S.stackItems().find(i=>i.type==='draw'); if(!v) return 'no vector'; await S.selectEditorRow(v.key, String(v.ref.id)); const l=await S.addVectorLayer(); await new Promise(r=>setTimeout(r,1500)); return l ? String(l.id||l) : 'none'; })()`));
await clickEl('viewMode_3d', 3000); await settle();
const rows = await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.stackListRows()); })()`);
console.log('rows', rows);
const R = JSON.parse(rows || '[]');
const find = (pred) => R.find(pred) || null;
const bricks = find((r) => r.key === 'bricks' && r.sub == null);
const sub = (key, label) => find((r) => r.key === key && r.sub != null && r.label === label);
const vec = find((r) => r.key.startsWith('layer:') && r.sub == null && /Vector|Layer/.test(r.label) && R.some((x) => x.key === r.key && x.sub != null && /Layer/.test(x.label)));
const lat = find((r) => r.sub == null && /Lattice/.test(r.label));
const vecSub = vec ? R.filter((r) => r.key === vec.key && r.sub != null)[0] : null;
const latSub = lat ? R.find((r) => r.key === lat.key && r.sub != null && /Rails/.test(r.label)) || R.find((r) => r.key === lat.key && r.sub != null) : null;
const TARGETS = [
  ['bricks', bricks], ['wall', bricks && sub('bricks', 'Wall')], ['frame', bricks && sub('bricks', 'Brick frame')], ['strokes', bricks && sub('bricks', 'Strokes')],
  ['vector', vec], ['vector-layer', vecSub], ['lattice', lat], ['lattice-region', latSub],
];
if (CHANGED) console.log('changed', await ev(`(async()=>{ const S=${ST}; S.P.brickSettings.softness = 0.05;
  const e=document.getElementById('brickLevel_wall'); if (e) { e.value='0.0625'; e.dispatchEvent(new Event('change', { bubbles: true })); }
  await new Promise(r=>setTimeout(r,1500)); return JSON.stringify({ softness: S.P.brickSettings.softness, level: S.P.brickSettings.elementLevelIn }); })()`));
for (const t of ONLY ? ['easy'] : ['easy', 'full']) {
  console.log('tier', await tier(t));
  if (t === 'easy' && !ONLY) { // the reference: Board > Stock Dimensions in Easy (the sheet's band, its striped body, its foot)
    const sc = await ev(`(async()=>{ const V=await import('/b-spline-gen/html/main/easy-view.js'); V.openEasySection('panel-stock'); await new Promise(r=>setTimeout(r,800));
      const a=document.getElementById('easySheetHead'), m=document.getElementById('easyMore'); window.__shotUndo=[];
      for (let n=a.parentElement; n && n!==document.documentElement; n=n.parentElement) { window.__shotUndo.push([n, n.style.cssText]); n.style.setProperty('height','auto','important'); n.style.setProperty('max-height','none','important'); n.style.setProperty('overflow','visible','important'); }
      await new Promise(r=>setTimeout(r,400)); const r=a.getBoundingClientRect(), b=m.getBoundingClientRect();
      return JSON.stringify({ x: Math.max(0, r.left - 8), y: r.top + window.scrollY - 8, w: r.width + 16, h: b.bottom - r.top + 16 }); })()`);
    const c0 = JSON.parse(sc);
    const s0 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: c0.x, y: c0.y, width: c0.w, height: c0.h, scale: 1 } });
    writeFileSync(`${OUT}/${TAG}_easy_stock-dimensions.png`, Buffer.from(s0.result.data, 'base64')); console.log('shot stock');
    await ev(`(async()=>{ for (const [n, css] of (window.__shotUndo || []).reverse()) n.style.cssText = css; window.__shotUndo = []; await new Promise(r=>setTimeout(r,300)); return 1; })()`);
  }
  for (const [name, r] of TARGETS) {
    if (ONLY && !ONLY.includes(name)) continue;
    if (!r) { console.log('MISSING target', name); facts[`${t}_${name}`] = 'missing'; continue; }
    const f = await ev(`(async()=>{ const S=${LS};
      ${t === 'easy' ? `const V=await import('/b-spline-gen/html/main/easy-view.js'); V.openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,500));` : ''}
      await S.selectSidebarRow(${JSON.stringify(r.key)}, ${JSON.stringify(r.sub)}); await new Promise(r=>setTimeout(r,1200));
      const pane=document.getElementById('layerStackPane'); pane && pane.scrollIntoView({ block: 'start' }); await new Promise(r=>setTimeout(r,500));
      const card=document.querySelector('#layerStackCard [data-card-key]'); const vis=(e)=>!!e && e.getClientRects().length>0;
      const shown=(sec)=>[...sec.querySelectorAll('input:not([type=hidden]):not([type=file]), select, button, .relief-toggle')].filter(vis).filter(c=>!c.closest('.panel-header, .layer-card-group-head, .easy-more-own, [data-control-help]') && !(c.parentElement && c.parentElement.closest('.relief-toggle')) && !(c.parentElement && c.parentElement.closest('.cad-stepper') && c.tagName==='BUTTON')).map(c=>{ const w=c.closest('[data-card-row-wrap]'); return w?'card:'+w.dataset.cardRowWrap:(c.id||(c.closest('[id]')||{}).id||c.className); }).filter((v,i,a)=>a.indexOf(v)===i);
      const secs=card?[...card.children].map(c=>({ cls:c.className.replace(/\\s+/g,' '), head:(c.querySelector(':scope > .panel-header')?.textContent||'').replace(/\\s+/g,' ').trim(), w:Math.round(c.getBoundingClientRect().width), rows:[...c.querySelectorAll('[data-card-row-wrap]')].filter(vis).map(x=>x.dataset.cardRowWrap), shown: shown(c), foot: vis(c.querySelector('.easy-more-own'))?c.querySelector('.easy-more-own').textContent:null })):null;
      const carets=[...document.querySelectorAll('#layerStackList [data-ed-caret]')].map(b=>{ const q=b.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; });
      const over=card?[...card.querySelectorAll('*')].filter(e=>vis(e) && e.getBoundingClientRect().right > card.getBoundingClientRect().right + 1).map(e=>e.id||e.className).slice(0,5):null;
      const sheetFoot=document.getElementById('easyMore'); return JSON.stringify({ secs, carets, overflowRight: over, pageW: document.documentElement.scrollWidth, sheetFoot: vis(sheetFoot)?sheetFoot.textContent:null }); })()`);
    facts[`${t}_${name}`] = JSON.parse(f || 'null');
    console.log(t, name, f);
    // the whole card: the sidebar's scroller (and its boxes up to the page) let out to their full height for the shot -- the
    // sidebar scrolls on its own, a viewport shot would cut the card -- then a clip from the list's top to the card's bottom
    const clip = await ev(`(async()=>{ const head=document.getElementById('easySheetHead'), easy=document.body.dataset.uiTier==='easy';
      const a=easy && head && !head.hidden ? head : document.getElementById('layerStackPane'), c=easy ? document.getElementById('easyMore') : document.getElementById('layerStackCard'); if(!a) return null;
      window.__shotUndo = [];
      for (let n=a.parentElement; n && n!==document.documentElement; n=n.parentElement) { window.__shotUndo.push([n, n.style.cssText]); n.style.setProperty('height','auto','important'); n.style.setProperty('max-height','none','important'); n.style.setProperty('overflow','visible','important'); }
      await new Promise(r=>setTimeout(r,400));
      const card=document.getElementById('layerStackCard').getBoundingClientRect(), r=a.getBoundingClientRect(), b0=c.getBoundingClientRect(), b={ bottom: Math.max(card.bottom, b0.height ? b0.bottom : 0) }; return JSON.stringify({ x: Math.max(0, r.left - 8), y: r.top + window.scrollY - 8, w: r.width + 16, h: Math.max(b.bottom, r.bottom) - r.top + 16 }); })()`);
    const c = clip ? JSON.parse(clip) : null;
    const shotParams = { format: 'png', captureBeyondViewport: true, ...(c ? { clip: { x: c.x, y: c.y, width: c.w, height: Math.min(c.h, 6000), scale: 1 } } : {}) };
    const s = await send('Page.captureScreenshot', shotParams);
    const file = `${OUT}/${TAG}_${t}_${name}.png`;
    writeFileSync(file, Buffer.from(s.result.data, 'base64')); console.log('shot', file);
    await ev(`(async()=>{ for (const [n, css] of (window.__shotUndo || []).reverse()) n.style.cssText = css; window.__shotUndo = []; await new Promise(r=>setTimeout(r,300)); return 1; })()`);
  }
}
facts.errors = errors;
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
