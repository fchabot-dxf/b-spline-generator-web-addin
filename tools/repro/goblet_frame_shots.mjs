// T23 Goblet (owner 2026-12-27): the 6-piece goblet and the 4-piece tulip on a 9x12 board, 2D (Frame tab: mitre lines
// only at the cut joints, each piece labelled with its stock board, the join markers) and 3D (the cut seams on the bars).
// Usage: node tools/repro/goblet_frame_shots.mjs <outdir> <http port> <cdp port> <viewport W> <viewport H>
// Needs tools/serve_app.py serving bspline-frame-builder/ on <http port>. A fresh board each case (storage cleared,
// Math.random seeded). Facts per shot (pieces line, joined joints, mitre / label counts, 3D seams) -> <W>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8781', CDP = Number(process.argv[4] || 9611);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `goblet-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`,
  'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${W}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const setNum = (idv, v) => ev(`(()=>{const s=document.getElementById('${idv}'); s.value='${v}'; s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value;})()`);
const CASES = {
  goblet: {},
  tulip: { cupRimWidth: 0.8, cupStemTop: 0.174, cupStemWidth: 0.353, cupBowlBulge: 0.073 },
};
const facts = {};
for (const [name, seeds] of Object.entries(CASES)) {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(400);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  await setNum('widthIn', '9'); await setNum('heightIn', '12'); await settle();
  await ev(`(async()=>{ const s=document.getElementById('frameTemplate'); s.value='template_23'; s.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,1500)); return s.value; })()`);
  if (Object.keys(seeds).length) {
    await ev(`(async()=>{ const rec=await import('/b-spline-gen/html/core/frame-record.js'); const panel=await import('/b-spline-gen/html/main/frame-panel.js');
      panel.editFrameNow({ seeds: ${JSON.stringify(seeds)} }, 'shot'); panel.syncFramePanel(); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  }
  await settle();
  const f3 = await ev(`(async()=>{ const S=${ST}; const prof=await import('/b-spline-gen/html/editor/editor-frame-profile.js');
    const defs=(await import('/b-spline-gen/html/data/frame-defs.js')).default; const rec=(await import('/b-spline-gen/html/core/frame-record.js')).getFrameRecord();
    const p=window.__preview; const seams=(p?._frameMeshes||[]).find(m=>m.name==='frame-miter-seams');
    return JSON.stringify({ board:[S.P.widthIn,S.P.heightIn], template: rec.templateId, seeds: rec.seeds,
      joined: prof.effectiveJoinedMiters(defs, rec, { widthIn:S.P.widthIn, heightIn:S.P.heightIn }),
      info: document.getElementById('frameJoinInfo')?.textContent || null,
      frameMeshes:(p?._frameMeshes||[]).map(m=>m.name), seamSegments: seams ? seams.geometry.attributes.position.count/2 : 0 }); })()`);
  facts[`${name}_3d`] = JSON.parse(f3 || 'null'); console.log(name, '3d', f3);
  await ev(`window.__preview._orbit.animateTo(0, 0.0001)`); await sleep(2500); await shot(`${name}_3d_top`);
  await ev(`window.__preview._orbit.animateTo(Math.PI/5, 0.9)`); await sleep(2500); await shot(`${name}_3d_iso`);
  // from BELOW (the bars' own faces, where the cut seams show; frame_3d_shots.mjs's 'below' camera)
  await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=p._THREE; o._targetOrb.q.setFromEuler(new T.Euler(2.6, 0, 0.35, 'ZXY'));
    o._targetOrb.r=26; o._targetOrb.target.set(0, 0, -0.5); p._needsRender=true; await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await shot(`${name}_3d_below`);
  // close-up from below at the right bowl -> stem bend (a seam on the goblet, none on the tulip: joined there)
  await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=p._THREE; o._targetOrb.q.setFromEuler(new T.Euler(2.5, 0, 0.5, 'ZXY'));
    o._targetOrb.r=6; o._targetOrb.target.set(1.9, -0.6, -0.6); p._needsRender=true; await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await shot(`${name}_3d_below_closeup`);
  // 2D, the Frame tab (mitre lines, piece labels, join markers)
  await ev(`document.getElementById('viewMode_2d').click()`);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await sleep(1500);
  await ev(`(async()=>{ const panel=await import('/b-spline-gen/html/main/frame-panel.js'); panel.setEditorTab('frame'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  const f2 = await ev(`(async()=>JSON.stringify({ miters: document.querySelectorAll('.frame-miter').length,
    labels: [...document.querySelectorAll('.frame-piece-label')].map(t=>t.textContent),
    markers: (window.svgEditor?._frameJoinMarkers||[]).map(m=>[m.id, m.joined]),
    info: document.getElementById('frameJoinInfo')?.textContent || null, pageW: document.documentElement.scrollWidth }))()`);
  facts[`${name}_2d`] = JSON.parse(f2 || 'null'); console.log(name, '2d', f2);
  await shot(`${name}_2d`);
}
facts.errors = errors;
writeFileSync(`${OUT}/${W}_facts.json`, JSON.stringify(facts, null, 1));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
