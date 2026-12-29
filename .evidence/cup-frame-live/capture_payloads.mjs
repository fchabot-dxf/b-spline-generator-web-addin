// capture T23 frameSendPayload per case from the served cup-frame app (headless)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path'; import os from 'node:os';
const OUT = process.argv[2], HP = process.argv[3], CDP = 9631;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `goblet-cap-${CDP}`); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EXC', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL });
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await sleep(3000);
const CASES = { goblet: [{}, null], tulip: [{ cupRimWidth: 0.8, cupStemTop: 0.174, cupStemWidth: 0.353, cupBowlBulge: 0.073 }, null],
  martini: [{ cupRimWidth: 0.95, cupStemTop: -0.617, cupStemWidth: 0.282, cupBowlBulge: 0.03 }, null],
  toggle: [{}, { stemFlareR: false, stemFlareL: false }] };
const out = {};
for (const [name, [seeds, ov]] of Object.entries(CASES)) {
  out[name] = JSON.parse(await ev(`(async()=>{ const S=await import('/b-spline-gen/html/core/state.js'); S.P.widthIn=9; S.P.heightIn=12;
    const R=await import('/b-spline-gen/html/core/frame-record.js'); const F=await import('/b-spline-gen/html/main/frame-panel.js');
    const prof=await import('/b-spline-gen/html/editor/editor-frame-profile.js'); const defs=(await import('/b-spline-gen/html/data/frame-defs.js')).default;
    R.setFrameRecord({ templateId: 'template_1' }); R.setFrameRecord({ templateId: 'template_23' });
    R.setFrameRecord({ seeds: ${JSON.stringify(seeds)}, ${ov ? `joinOverrides: ${JSON.stringify(ov)}` : 'joinOverrides: undefined'} });
    const rec=R.getFrameRecord(); const o=prof.frameCutProfile(defs, rec, {widthIn:9,heightIn:12}), i=prof.frameInnerProfile(defs, rec, {widthIn:9,heightIn:12});
    const tpl=defs.templates.find(t=>t.id==='template_23');
    const pieces=prof.framePieces(tpl, rec, o.primitives, i.primitives).map(p=>({names:p.names, widthIn:p.widthIn, stockIn:p.stockIn}));
    return JSON.stringify({ payload: F.frameSendPayload(), pieces, record: rec }); })()`));
  console.log(name, out[name].payload.joinedMiters, out[name].pieces.map((p) => p.names.join('+') + ':' + p.widthIn.toFixed(2)).join(' '));
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
