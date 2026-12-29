// The Send's question card (main/send-ask.js) at 390 px (touch) and 820 px, with a faked add-in reply.
// Usage: node tools/repro/send_ask_shots.mjs <outdir> <port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <port> (so the page's styles load).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8790';
const CDP = 9377;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
mkdirSync(`${OUT}/chrome-${CDP}`, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${OUT}/chrome-${CDP}`, '--no-first-run', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });

const REPLIES = {
  same: { exists: true, scope: 'board', owner: 'own', name: 'Rose 9x12', toolpaths: 7, reason: null },
  other: { exists: true, scope: 'root', owner: 'other', name: null, toolpaths: 3, reason: null },
  unknown: { exists: true, scope: 'root', owner: 'unknown', name: null, toolpaths: 0, reason: null },
};
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await sleep(1500);
}
async function card(name, reply) {
  // the page's own modules (same URLs = the same instances the app runs); a fake add-in answers the board check
  const res = await ev(`(async () => {
    document.querySelectorAll('.pm-prompt-overlay').forEach((o) => o.remove());
    const st = await import('/b-spline-gen/html/core/state.js');
    const ask = await import('/b-spline-gen/html/main/send-ask.js');
    st.setIsFusionMode(true);
    window.adsk = { fusionSendData: (a) => { if (a === ask.SEND_ASK.request) setTimeout(() => ask.onSendBoardState(${JSON.stringify(JSON.stringify(reply))}), 50); } };
    window.__pick = ask.chooseSendTarget('replace');
    for (let i = 0; i < 100 && !document.querySelector('.send-ask-card'); i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 400));
    const btns = [...document.querySelectorAll('.send-ask-card .pm-prompt-btn')].map((b) => { const r = b.getBoundingClientRect(); return b.textContent + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); });
    const d = document.querySelector('.send-ask-card').getBoundingClientRect();
    return JSON.stringify({ dialog: Math.round(d.width) + 'x' + Math.round(d.height), btns });
  })()`);
  console.log(name, res);
  await shot(name);
}
for (const [w, h, mobile] of [[390, 844, true], [820, 1180, false]]) {
  await load(w, h, mobile);
  for (const [k, r] of Object.entries(REPLIES)) await card(`send-ask-${k}-${w}`, r);
}
ws.close(); process.kill(chrome.pid);
