// The app on an HTTPS page (self-signed, headless Chrome, hidden): ESP panel on, the header's connect button clicked.
// Expect the client (preferCloud) to ask the cloud code through our askCode (window.prompt) -- dismissed here -- and
// then offer Bluetooth. Every WebSocket / fetch / EventSource to anything but this page's origin is refused and logged:
// nothing reaches the cloud hub or a board.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const [ROOT, OUT, CERT, KEY] = process.argv.slice(2); const HP = 8899, CDP = 9499;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(OUT, 'serve_https.py'), String(HP), ROOT, CERT, KEY], { stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(process.env.TEMP, 'esp-https-' + CDP)}`,
  '--no-first-run', '--ignore-certificate-errors', '--window-size=390,844', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('pids', server.pid, chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { } };
process.on('exit', () => { kill(chrome); kill(server); });
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const dialogs = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { dialogs.push({ type: m.params.type, message: m.params.message }); send('Page.handleJavaScriptDialog', { accept: false }); } });
const T0 = Date.now(); const step = (m) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', m);
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
step('cdp up'); await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); } catch (e) {}
  window.__blocked = []; const here = (u) => { try { return new URL(String(u), location.href).origin === location.origin; } catch (e) { return false; } };
  const W0 = window.WebSocket; window.WebSocket = function (u, p) { window.__blocked.push('ws ' + u); throw new Error('blocked by the check'); };
  const F0 = window.fetch; window.fetch = (i, o) => { const u = typeof i === 'string' ? i : i && i.url; if (!here(u)) { window.__blocked.push('fetch ' + u); return Promise.reject(new Error('blocked by the check')); } return F0(i, o); };
  if (navigator.bluetooth) { navigator.bluetooth.requestDevice = (o) => { window.__blocked.push('bluetooth.requestDevice'); return Promise.reject(new DOMException('blocked by the check', 'NotFoundError')); }; navigator.bluetooth.getDevices = async () => []; }
  if (window.EventSource) window.EventSource = function (u) { window.__blocked.push('sse ' + u); throw new Error('blocked'); };
})();` });
await send('Page.navigate', { url: `https://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html` });
step('navigated'); for (let i = 0; i < 60 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
step('preview ' + (await ev('!!window.__preview'))); await sleep(3000);
const out = { protocol: await ev('location.protocol'), bluetooth: await ev('!!navigator.bluetooth') };
out.enable = await ev(`(async () => { const cb = document.getElementById('espPanelEnabled'); if (!cb) return 'no checkbox'; cb.checked = true; cb.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 1500)); return 'on'; })()`);
const controls = () => ev(`[...document.querySelectorAll('.esp-connect')].map((r) => ({ compact: r.classList.contains('esp-connect-compact'), state: r.dataset.state, visible: !!r.offsetParent, buttons: [...r.querySelectorAll('button')].map((b) => b.className + ': ' + (b.textContent || b.title || b.getAttribute('aria-label'))), msg: r.querySelector('.esp-connect-msg')?.textContent || null, title: r.title || r.querySelector('button')?.title || null }))`);
step('enabled ' + out.enable); out.before = await controls();
out.clicked = await ev(`(() => { const b = [...document.querySelectorAll('.esp-connect-compact button')].find((x) => x.offsetParent) || document.querySelector('.esp-connect button.esp-connect-button'); if (!b) return 'no button'; b.click(); return b.className; })()`);
await sleep(2500);
out.dialogs = dialogs.slice();
out.after = await controls();
out.blocked = await ev('window.__blocked');
await send('Page.captureScreenshot', { format: 'png' }).then((r) => writeFileSync(path.join(OUT, 'https_after_cancel.png'), Buffer.from(r.result.data, 'base64')));
writeFileSync(path.join(OUT, 'https_check.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
process.exit(0);
