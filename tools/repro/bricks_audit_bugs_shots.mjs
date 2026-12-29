// Bricks audit bugs (owner 2026-12-28, "Bug, fix them"): the five bugs re-measured on one seeded board at 820 px, touch, with
// shots + facts. Needs a headless Chrome on <cdp> and tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>
// (this build for "after", the base's for "before").
// Usage: node tools/repro/bricks_audit_bugs_shots.mjs <cdp port> <http port> <seed> <tag> <outdir>
import { writeFileSync, mkdirSync } from 'node:fs';
const [cdp, hp, seed, tag, OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const wsUrl = (await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json()).find(t => t.type === 'page').webSocketDebuggerUrl;
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, timeout: 300000 }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text; console.log('EXC', d); return { exc: d }; } return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${tag}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); return f; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${hp}`, storageTypes: 'all' });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=${seed};Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url: `http://127.0.0.1:${hp}/b-spline-gen/html/bspline_gen_palette.html` });
await sleep(1500);
for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
const LIB = `
window.__W=(ms)=>new Promise(r=>setTimeout(r,ms));
window.__S=()=>import('/b-spline-gen/html/core/state.js'); window.__BP=()=>import('/b-spline-gen/html/main/brick-panel.js');
window.__heights=async()=>{ const S=await __S(); const h=S.lastResult?.heights; return h?Float32Array.from(h):null; };
window.__settle=async()=>{ const S=await __S(); let g=-1, same=0; for(let i=0;i<60;i++){ await __W(800); const busy=document.getElementById('brickGenerate')?.classList.contains('pending') || !!document.querySelector('.loading-card:not([hidden]), #loadingCard.show'); if (S.lastResultGeneration===g && !busy) { if (++same>=2) return g; } else same=0; g=S.lastResultGeneration; } return g; };
window.__diff=(a,b)=>{ if(!a||!b||a.length!==b.length) return 'size'; let n=0; for(let i=0;i<a.length;i++) if(Math.abs(a[i]-b[i])>1e-6) n++; return { changed:n, of:a.length, pct:+(100*n/a.length).toFixed(1) }; };
window.__click=async(id,ms=1200)=>{ const b=document.getElementById(id); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.scrollIntoView({block:'center'}); b.click(); await __W(ms); return 'ok'; };
window.__view=async(v)=>{ document.getElementById('viewMode_'+v)?.click(); await __W(2500); if (v==='3d') await __settle(); return 1; };
window.__brush=()=>window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]');
window.__rows=()=>new Set([...__brush()].map(n=>n.getAttribute('data-brick-row'))).size;
window.__edShow=async(rowId)=>{ const r=document.getElementById(rowId); if(!r) return 'MISSING'; const sh=r.closest('[data-brick-section]'); const body=sh&&sh.querySelector(':scope > .panel-body'); if(body&&body.classList.contains('hidden')) sh.querySelector(':scope > .panel-header').click(); await __W(500); r.scrollIntoView({block:'center'}); await __W(500); return 'ok'; };
window.__openFold=(rowId)=>{ const r=document.getElementById(rowId); const g=r&&r.closest('.layer-card-group.is-folded'); if(g) g.querySelector('.layer-card-group-head')?.click(); return !!g; };
'ok'`;
await ev(LIB);
await ev(`__settle()`);
const F = { seed, tag };
F.add = await ev(`(async()=>{ await __click('layerStackAddBtn',800); const r=await __click('layerStackAdd_brick',6000); await __settle(); document.getElementById('uiTierFull')?.click(); await __W(800); document.getElementById('sidebarTab_layers')?.click(); await __W(800);
  return r+' '+JSON.stringify((window.svgEditor?._layers||[]).filter(l=>l.brickKind).map(l=>l.brickKind)); })()`);
await shot('0_added');

// ---- bug 1: Fieldstone accent (Wall layer card)
F.bug1 = await evj(`(async()=>{ const S=await __S(); const BP=await __BP(); const o={};
  o.sub=await __click('layerCardSub_bricks__0',1500); o.region=(BP.activeBrickRegion()||{}).id;
  await __click('brickPatternTrigger',600); o.pat=await __click('brickPattern_fieldstone',1500); await __settle();
  o.pattern=S.P.brickSettings.pattern; const h0=await __heights(); const g0=S.lastResultGeneration;
  o.trigger=await __click('brickWallAccentTrigger',600); o.tap=await __click('brickAccent_fieldstone_large',1500); await __settle();
  o.preset=S.P.brickSettings.accent?.preset; o.chip=document.getElementById('brickWallAccentTriggerName')?.textContent; o.rebuilt=S.lastResultGeneration!==g0; o.diff=__diff(h0, await __heights());
  document.getElementById('brickWallAccentRow')?.scrollIntoView({block:'center'}); await __W(400); return JSON.stringify(o); })()`);
await shot('1_fieldstone_accent_3d');
await ev(`(async()=>{ await __view('2d'); await __click('edStackRow_bricks__0',1500); await __edShow('brickWallAccentRow'); return 1; })()`);
await shot('1_fieldstone_accent_panel');
await ev(`__view('3d')`);
await ev(`(async()=>{ const BP=await __BP(); BP.setAccentPreset('none'); BP.setWallPattern('stretcher'); await __settle(); return 1; })()`);

// ---- bug 2: Width / pattern 2-wide on a drawn stroke (editor, Strokes row = All strokes)
F.bug2 = await evj(`(async()=>{ const S=await __S(); const BP=await __BP(); const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const o={};
  await __view('2d'); for(let i=0;i<20&&!window.svgEditor?._sketchLayer;i++) await __W(500);
  o.row=await __click('edStackRow_bricks__2',1500); o.region=(BP.activeBrickRegion()||{}).id;
  const ed=window.svgEditor; T.brickBrushHandler.start(ed,{x:1.5,y:4.5}); for (const [x,y] of [[2.5,4.7],[3.5,4.5],[4.5,4.3],[5.5,4.5]]) T.brickBrushHandler.update(ed,{x,y}); T.brickBrushHandler.finish(ed); await __W(3000);
  o.bricks1=__brush().length; o.rows1=__rows(); o.preset0=S.P.brickSettings.brushBandPreset;
  await __view('3d'); const h0=await __heights();
  await __view('2d'); await __click('edStackRow_bricks__2',1500); o.region2=(BP.activeBrickRegion()||{}).id;
  o.tap=await __click('brickBrushPreset_stretcher_2_running',2500);
  o.preset1=S.P.brickSettings.brushBandPreset; o.stripes=S.P.brickSettings.brushStripes ?? null; o.bricks2=__brush().length; o.rows2=__rows();
  window.__h0=h0; return JSON.stringify(o); })()`);
await shot('2_two_wide_editor');
F.bug2.diff = await evj(`(async()=>{ await __view('3d'); return JSON.stringify(__diff(window.__h0, await __heights())); })()`);
await shot('2_two_wide_3d');

// ---- bug 3: Rustic 0.5 on the stroke (editor, Strokes row)
F.bug3 = await evj(`(async()=>{ const S=await __S(); const BP=await __BP(); const o={};
  const h0=await __heights();
  await __view('2d'); await __click('edStackRow_bricks__2',1500);
  const e=document.getElementById('brickRustic_brush'); o.row=getComputedStyle(document.getElementById('brickRusticRow_brush')).display; o.disabled=e.disabled; o.title=e.title;
  const note=document.getElementById('brickRusticNote_brush'); o.note=note? (note.style.display==='none'?'(hidden)':note.textContent) : '(none in this build)';
  if (!e.disabled) { e.value='0.5'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); await __W(2500); o.set=S.P.brickSettings.rusticByElement; }
  const TB=await import('/b-spline-gen/html/main/editor-tool-bar.js'); TB.openToolBarMore(); await __W(600); window.__h0=h0; return JSON.stringify(o); })()`);
await shot('3_rustic_row');
F.bug3.diff = await evj(`(async()=>{ await __view('3d'); return JSON.stringify(__diff(window.__h0, await __heights())); })()`);

// ---- bug 4: the Strokes layer's Brick size 0.75 (main app card)
F.bug4 = await evj(`(async()=>{ const S=await __S(); const BP=await __BP(); const o={};
  o.sub=await __click('layerCardSub_bricks__2',1500); o.region=(BP.activeBrickRegion()||{}).id;
  o.laid=[...new Set([...document.querySelectorAll('[data-brick-gen="1"][data-brick]')].map(n=>n.getAttribute('data-brick')))];
  o.relief0=S.P.brickSettings.reliefIn; o.size0=document.getElementById('brickSize')?.value; const h0=await __heights();
  const wall=[...document.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]')].map(n=>n.getAttribute('points')).join('|');
  const e=document.getElementById('brickSize'); e.scrollIntoView({block:'center'}); e.value='0.75'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); await __settle();
  o.relief1=S.P.brickSettings.reliefIn; o.heightBox=document.getElementById('brickReliefHeight')?.value; o.sizeBy=S.P.brickSettings.sizeByElement;
  o.wallLayoutSame = wall === [...document.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]')].map(n=>n.getAttribute('points')).join('|');
  o.diff=__diff(h0, await __heights()); await __W(300); return JSON.stringify(o); })()`);
await shot('4_strokes_size');

// ---- bug 5: Fan centre on Plain / Arch (+ Raised Dentil, which lays corner fans) -- the Frame card, More fold
F.bug5 = {};
for (const [entry, preset] of [['plain', 'plain_soldier_1'], ['arch', 'arch_keystone'], ['raised', 'crenellated_battlement']]) {
  F.bug5[entry] = await evj(`(async()=>{ const S=await __S(); const BP=await __BP(); const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const o={};
    o.sub=await __click('layerCardSub_bricks__1',1500);
    await __click('brickFramePresetTrigger',600); o.tap=await __click('brickFramePreset_${entry}',2000); await __settle();
    o.preset=S.P.brickSettings.frameBandPreset; o.frameBricks=document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"]').length;
    o.fold=__openFold('brickFrameFanCentreRow'); await __W(600);
    const eye=document.getElementById('brickFrameFanCentre_eye'), stone=document.getElementById('brickFrameFanCentre_stone'), needle=document.getElementById('brickFrameFanCentre_needle');
    o.eye=eye?.disabled; o.stone=stone?.disabled; o.needle=needle?.disabled; o.title=eye?.title;
    const n=document.getElementById('brickFrameFanCentreNote'); o.note=n?(n.style.display==='none'?'(hidden)':n.textContent):'(none in this build)';
    document.getElementById('brickFrameFanCentreRow')?.scrollIntoView({block:'center'}); await __W(400); return JSON.stringify(o); })()`);
  await ev(`(async()=>{ await __view('2d'); await __click('edStackRow_bricks__1',1500); await __edShow('brickFrameFanCentreRow'); return 1; })()`);
  await shot(`5_fan_centre_${entry}`);
  await ev(`__view('3d')`);
}
F.errors = errors;
writeFileSync(`${OUT}/${tag}_facts.json`, JSON.stringify(F, null, 1));
console.log(JSON.stringify(F, null, 1));
ws.close(); process.exit(0);
