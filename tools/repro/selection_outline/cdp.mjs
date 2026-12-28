// Shared CDP plumbing for the selection outline shots (branch selection-outline).
// Starts serve.py on bspline-frame-builder/ and a headless Chrome (windowsHide, logs to a file), blocks *workers.dev*, seeds
// Math.random, and kills only the two PIDs it started.
import { spawn } from 'node:child_process';
import { openSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../../../bspline-frame-builder');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startSession({ out, http = 8971, cdp = 9571 }) {
  const log = openSync(path.join(out, 'children.log'), 'a');
  const server = spawn('python', [path.join(HERE, '../../brick-matrix/serve.py'), String(http)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
  const profile = mkdtempSync(path.join(os.tmpdir(), 'selout-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cdp}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
  console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
  const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
  process.on('exit', stop);

  let ws, id = 0; const pending = new Map(); const errors = [];
  for (let k = 0; k < 60 && !ws; k++) {
    try { const list = await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json(); const page = list.find((t) => t.type === 'page'); if (page) ws = new WebSocket(page.webSocketDebuggerUrl); } catch (_) { /* booting */ }
    if (!ws) await sleep(500);
  }
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') { const d = (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).split('\n')[0]; errors.push(d); console.log('EXC', d); }
    if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  });
  const send = (method, params = {}, ms = 180000) => new Promise((r) => {
    const i = ++id; const t = setTimeout(() => { pending.delete(i); r({ error: `timeout ${method}` }); }, ms);
    pending.set(i, (msg) => { clearTimeout(t); r(msg); }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.error || r.result?.exceptionDetails) { const d = JSON.stringify(r.error || r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 800); console.log('EVAL-ERR', d); return undefined; }
    return r.result?.result?.value;
  };
  const shot = async (file, clip = null) => {
    const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    writeFileSync(file, Buffer.from(r.result.data, 'base64')); console.log('shot', path.basename(file));
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  const app = `http://127.0.0.1:${http}/b-spline-gen/html/bspline_gen_palette.html`;
  const boot = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 1 : 0 });
    await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
    await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${http}`, storageTypes: 'all' });
    await send('Page.navigate', { url: app });
    for (let k = 0; k < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
    await settle();
  };
  const settle = async () => {
    let last = '', same = 0;
    for (let i = 0; i < 120; i++) {
      await sleep(500);
      const k = await ev(`(async()=>{ const m=await import('/b-spline-gen/html/core/state.js'); const h=m.lastResult?.heights; return (m.lastResultGeneration||0)+':'+(h ? h.length + ':' + h[Math.floor(h.length/2)] : 'none'); })()`);
      if (k === last) { if (++same >= 4) return k; } else { same = 0; last = k; }
    }
    return last;
  };
  return { send, ev, shot, boot, settle, errors, stop };
}
